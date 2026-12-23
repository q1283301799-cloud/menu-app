# v3.152 干净 clone 重建/校验演练：
#   1) 从本地仓库重新 clone 到临时目录（只含已提交内容）
#   2) 在干净 clone 中运行静态门禁、npm ci + npm run qa、i18n/发布/体积审计
#   3) 用 git archive 重建源码包并与发布暂存目录中的 source.zip 做 SHA-256 对比
#   4) 校对暂存目录 SHA256SUMS.txt 中 APK / EXE / 源码包的哈希与字节数
# 用法：pwsh -NoProfile -File scripts/clean_clone_verify.ps1 -Version 3.152 -StageDir ..\_upload3152
param(
  [Parameter(Mandatory=$true)][string]$Version,
  [string]$StageDir = '',
  [switch]$SkipNpm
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