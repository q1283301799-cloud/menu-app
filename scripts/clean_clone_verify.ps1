# v3.152 干净 clone 重建/校验演练：
#   1) 从本地仓库重新 clone 到临时目录（只含已提交内容）
#   2) 在干净 clone 中运行静态门禁、npm ci + npm run qa、i18n/发布/体积审计
#   3) 用 git archive 重建源码包并与发布暂存目录中的 source.zip 做 SHA-256 对比
#   4) 校对暂存目录 SHA256SUMS.txt 中 APK / EXE / 源码包的哈希与字节数
# 用法：pwsh -NoProfile -File scripts/clean_clone_verify.ps1 -Version 3.152 -StageDir ..\_upload3152
param(
  [Parameter(Mandatory=$true)][string]$Version,
  [string]$StageDir = '',
  [switch]$SkipNpm,
  [switch]$RebuildArtifacts
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$git = 'C:\Program Files\Git\cmd\git.exe'
if (-not (Test-Path $git)) { $git = 'git' }
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('menuapp-clean-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$log = @()
function Step($m) { Write-Host "[clean-clone] $m" }

try {
  Step "clone $root -> $tmp"
  & $git clone --no-hardlinks --quiet $root $tmp
  if ($LASTEXITCODE -ne 0) { throw 'git clone failed' }
  Push-Location $tmp
  try {
    Step 'static / i18n / release / repo-size gates'
    foreach ($cmd in @(
        @('python', 'scripts\ci_check.py'),
        @('python', 'scripts\code_audit.py', '--check'),
        @('python', 'scripts\check_static_gates.py'),
        @('python', 'scripts\i18n_audit.py', '--check'),
        @('python', 'scripts\build_i18n_auto.py', '--from-cache', '--check'),
        @('python', 'scripts\i18n_quality.py'),
        @('python', 'scripts\repo_size_audit.py', '--check'),
        @('python', 'scripts\a11y_audit.py', '--check'),
        @('python', 'scripts\subset_fonts.py', '--check'),
        @('python', 'scripts\release_audit.py')
      )) {
      & $cmd[0] @($cmd | Select-Object -Skip 1)
      if ($LASTEXITCODE -ne 0) { throw "clean-clone gate failed: $($cmd -join ' ')" }
    }
    if (-not $SkipNpm) {
      Step 'npm ci --no-audit --no-fund && npm run qa'
      & npm.cmd ci --no-audit --no-fund
      if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' }
      & npm.cmd run qa
      if ($LASTEXITCODE -ne 0) { throw 'npm run qa failed' }
    }
    if ($RebuildArtifacts) {
      Step 'rebuild APK / portable EXE in clean clone and compare SHA-256 with staged assets'
      if (-not $StageDir) { throw '-RebuildArtifacts 需要同时提供 -StageDir' }
      $stage = (Resolve-Path $StageDir).Path
      if (-not $env:MENU_ANDROID_TOOLS) {
        foreach ($cand in @((Join-Path $root 'android\tools'), 'D:\菜单\android-build\tools')) {
          if (Test-Path (Join-Path $cand 'jdk_tmp\jdk-17.0.2')) { $env:MENU_ANDROID_TOOLS = $cand; break }
        }
      }
      if (-not $env:MENU_ANDROID_TOOLS) { throw '缺少 Android 工具链：请设置 MENU_ANDROID_TOOLS' }
      & pwsh -NoProfile -File (Join-Path $tmp 'android\build.ps1')
      if ($LASTEXITCODE -ne 0) { throw 'clean clone Android build failed' }
      Push-Location (Join-Path $tmp 'desktop')
      try {
        & npm.cmd ci --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw 'clean clone desktop npm ci failed' }
        & npm.cmd run dist
        if ($LASTEXITCODE -ne 0) { throw 'clean clone desktop dist failed' }
      } finally { Pop-Location }
      $exeName = "MenuApp-v$Version.0-portable-x64.exe"
      $pairs = @(
        @((Join-Path $tmp 'android\menu.apk'), 'menu-universal.apk'),
        @((Join-Path $tmp 'android\menu-arm64.apk'), 'menu-arm64.apk'),
        @((Join-Path $tmp 'android\menu-armv7.apk'), 'menu-armv7.apk'),
        @((Join-Path $tmp ("dist-desktop\MenuApp-$Version.0-portable-x64.exe")), ("MenuApp-$Version.0-portable-x64.exe"))
      )
      foreach ($pair in $pairs) {
        $fresh = $pair[0]; $name = $pair[1]
        $stagedFile = Join-Path $stage $name
        if (-not (Test-Path $fresh)) { throw "clean clone 未生成产物: $fresh" }
        if (-not (Test-Path $stagedFile)) { throw "暂存资产缺失: $stagedFile" }
        $h1 = (Get-FileHash -Algorithm SHA256 $fresh).Hash.ToLowerInvariant()
        $h2 = (Get-FileHash -Algorithm SHA256 $stagedFile).Hash.ToLowerInvariant()
        $freshLen = (Get-Item $fresh).Length
        $stagedLen = (Get-Item $stagedFile).Length
        Write-Host "  REBUILD $name bytes=$freshLen/$stagedLen fresh=$h1 staged=$h2"
        if ($h1 -ne $h2 -or $freshLen -ne $stagedLen) {
          $head = (& $git -C $tmp rev-parse HEAD 2>$null | Out-String).Trim()
          $manifestPath = Join-Path $stage 'build-env-manifest.json'
          $manifest = if (Test-Path $manifestPath) { Get-Content $manifestPath -Raw -Encoding UTF8 } else { '(missing build-env-manifest.json)' }
          $diag = [ordered]@{
            when = [DateTime]::UtcNow.ToString('o')
            artifact = $name
            freshPath = $fresh
            stagedPath = $stagedFile
            freshSha256 = $h1
            stagedSha256 = $h2
            freshBytes = $freshLen
            stagedBytes = $stagedLen
            cleanCloneHead = $head
            node = (& node -v 2>$null | Out-String).Trim()
            npm = (& npm.cmd -v 2>$null | Out-String).Trim()
            java = $env:JAVA_HOME
            androidTools = $env:MENU_ANDROID_TOOLS
            manifest = $manifest
          }
          $diagPath = Join-Path ([IO.Path]::GetTempPath()) ("menuapp-rebuild-diff-" + $name + ".json")
          $diag | ConvertTo-Json -Depth 6 | Set-Content -Path $diagPath -Encoding UTF8
          Write-Host "  [DIAG] $diagPath"
          Write-Host "  [DIAG] fresh bytes=$freshLen staged bytes=$stagedLen head=$head"
          if ($name -like '*.apk') {
            $eqOut = & python (Join-Path $root 'scripts\artifact_equiv.py') --apk $fresh $stagedFile 2>&1
          } else {
            $eqOut = & python (Join-Path $root 'scripts\artifact_equiv.py') --exe (Join-Path $tmp 'dist-desktop\win-unpacked') (Join-Path $root 'dist-desktop\win-unpacked') 2>&1
          }
          $eqOk = ($LASTEXITCODE -eq 0)
          Write-Host "  [REBUILD] $name content-equivalence: $eqOut"
          if ($eqOk) {
            Write-Host "  [REBUILD] $name SHA 不同仅来自 ZIP/签名/打包时间戳，内容摘要一致；诊断已保留 $diagPath"
            continue
          }
          throw "干净 clone 重建产物 SHA-256 与发布资产不一致且内容摘要不同: $name（fresh=$h1 staged=$h2；诊断见 $diagPath）"
        }
      }
    }
    if ($StageDir) {
      $stage = (Resolve-Path $StageDir).Path
      Step "rebuild source archive & compare SHA-256 with $stage"
      $freshZip = Join-Path $tmp "menu-app-v$Version-source.zip"
      & $git -c core.quotepath=false archive --format=zip --prefix="menu-app-v$Version/" -o $freshZip HEAD
      if ($LASTEXITCODE -ne 0) { throw 'git archive failed' }
      $stagedZip = Join-Path $stage "menu-app-v$Version-source.zip"
      $h1 = (Get-FileHash -Algorithm SHA256 $freshZip).Hash.ToLowerInvariant()
      $h2 = (Get-FileHash -Algorithm SHA256 $stagedZip).Hash.ToLowerInvariant()
      Step "source zip fresh=$h1 staged=$h2"
      if ($h1 -ne $h2) { throw 'clean clone 重建的 source.zip SHA-256 与发布暂存不一致' }
      $sums = Join-Path $stage 'SHA256SUMS.txt'
      $rows = Get-Content $sums -Encoding UTF8 | Where-Object { $_ -match '^([0-9a-fA-F]{64})\s+\*?(.+)$' }
      foreach ($row in $rows) {
        if ($row -match '^([0-9a-fA-F]{64})\s+\*?(.+)$') {
          $want = $matches[1].ToLowerInvariant(); $name = $matches[2].Trim()
          $p = Join-Path $stage $name
          if (-not (Test-Path $p)) { throw "暂存资产缺失: $name" }
          $got = (Get-FileHash -Algorithm SHA256 $p).Hash.ToLowerInvariant()
          if ($got -ne $want) { throw "SHA256SUMS 不匹配: $name" }
          Write-Host "  OK $name $($got.Substring(0,16))… ($( (Get-Item $p).Length ) bytes)"
        }
      }
    }
  } finally { Pop-Location }
  Write-Host '[clean-clone] PASS clean clone verify'
} finally {
  if (Test-Path $tmp) { Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue }
}

