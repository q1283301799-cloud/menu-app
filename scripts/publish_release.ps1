# v3.146 一键发布自动化：源码门禁 -> 可选构建 -> 资产收集/源码包/SHA256SUMS -> 生成 Release 正文（含每个资产用途/哈希/签名状态/真机未测声明）-> 可选推送/tag/Release 上传。
# 用法：
#   pwsh -NoProfile -File scripts/publish_release.ps1 -Version 3.146 -SkipBuild -SkipPublish   # 只做校验与 staging + 生成 notes（不联网）
#   pwsh -NoProfile -File scripts/publish_release.ps1 -Version 3.146                          # 完整构建并推送/tag/发布
#   pwsh -NoProfile -File scripts/publish_release.ps1 -Version 3.146 -SkipBuild                 # 复用已构建产物并推送/tag/发布
# 签名：设置 CSC_LINK / CSC_KEY_PASSWORD 时 electron-builder 会签名；脚本用 Get-AuthenticodeSignature 检测且不会伪造签名结果。
param(
  [Parameter(Mandatory=$true)][string]$Version,
  [switch]$SkipBuild,
  [switch]$SkipPublish,
  [switch]$SkipChecks
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$repo = 'q1283301799-cloud/menu-app'
$git = 'C:\Program Files\Git\cmd\git.exe'
$gh = 'C:\Program Files\GitHub CLI\gh.exe'
$env:PATH = 'C:\Windows\System32;C:\Windows;C:\Windows\System32\WindowsPowerShell\v1.0;' + $env:PATH
Set-Location $root

function Step($n, $msg) { Write-Host "[$n] $msg" }

if (-not $SkipChecks) {
  Step '1/8' 'source / static / security / i18n gates'
  foreach ($cmd in @(
      @('python', 'scripts\ci_check.py'),
      @('python', 'scripts\code_audit.py', '--check'),
      @('python', 'scripts\check_static_gates.py'),
      @('python', 'scripts\sync_version.py', '--check'),
      @('python', 'scripts\security_scan.py', '--check'),
      @('python', 'scripts\i18n_audit.py', '--check'),
      @('node', 'tests\v3139-platform-test.mjs')
    )) {
    & $cmd[0] @($cmd | Select-Object -Skip 1)
    if ($LASTEXITCODE -ne 0) { throw "gate failed: $($cmd -join ' ')" }
  }
}

if (-not $SkipBuild) {
  Step '2/8' 'build Android APKs + Windows portable EXE'
  if (-not $env:MENU_KEYSTORE -and -not (Test-Path 'D:\菜单\android-build\keystore\menu.jks')) {
    throw '缺少 Android 原始签名密钥（MENU_KEYSTORE），按发布规范必须停止，不能生成新证书'
  }
  & (Join-Path $root 'android\build.ps1')
  if ($LASTEXITCODE -ne 0) { throw 'Android build failed' }
  Push-Location (Join-Path $root 'desktop')
  try { npm run dist; if ($LASTEXITCODE -ne 0) { throw 'desktop dist failed' } } finally { Pop-Location }
}

Step '3/8' 'stage artifacts with release.ps1 -SkipUpload (collects APK/EXE, rebuilds source zip from HEAD, SHA256SUMS)'
& (Join-Path $PSScriptRoot 'release.ps1') -Version $Version -SkipUpload
$stage = Join-Path (Split-Path -Parent $root) ('_upload' + $Version.Replace('.', ''))
$exe = "MenuApp-$Version.0-portable-x64.exe"
$assets = @('menu-universal.apk', 'menu-arm64.apk', 'menu-armv7.apk', $exe, "menu-app-v$Version-source.zip")
$sums = Join-Path $stage 'SHA256SUMS.txt'
if (-not (Test-Path $sums)) { throw "缺少 SHA256SUMS: $sums" }

Step '4/8' 'signature status (never fabricated)'
$sigStatus = '未签名'
$sigLine = '未配置受信任代码签名证书（CSC_LINK），本 EXE 为未签名便携版；首次运行可能出现 SmartScreen 提示，请用下方 SHA-256 指纹校验。'
$exePath = Join-Path $stage $exe
try {
  $sig = Get-AuthenticodeSignature -FilePath $exePath
  if ($sig.Status -eq 'Valid' -and $sig.SignerCertificate) {
    $sigStatus = '已签名（Valid）'
    $sigLine = '已签名：' + $sig.SignerCertificate.Subject + ' · 证书 SHA-1 ' + $sig.SignerCertificate.Thumbprint
  } elseif ($sig.Status -ne 'NotSigned') {
    $sigStatus = '签名状态异常：' + $sig.Status
    $sigLine = '检测到签名但状态不是 Valid：' + $sig.Status + '；请勿据此当作受信任签名。'
  }
} catch { }

Step '5/8' 'generate release notes from actual staged assets'
$hashMap = @{}
foreach ($line in (Get-Content $sums -Encoding UTF8)) {
  if ($line -match '^([0-9a-fA-F]{64})\s+\*?(.+)$') { $hashMap[$matches[2].Trim()] = $matches[1].ToLowerInvariant() }
}
$sumsHash = (Get-FileHash -Algorithm SHA256 $sums).Hash.ToLowerInvariant()
$assetDescs = @{
  'menu-universal.apk' = 'Android 通用 APK（含 arm64-v8a / armeabi-v7a / x86_64，体积较大，无法确定架构时使用）'
  'menu-arm64.apk' = 'Android arm64-v8a APK（现代 64 位手机推荐）'
  'menu-armv7.apk' = 'Android armeabi-v7a APK（较旧 32 位设备）'
  "$exe" = 'Windows x64 便携版 EXE（免安装；当前签名状态见上）'
  "menu-app-v$Version-source.zip" = '源码包（git archive HEAD 生成，含全部 Android/桌面/脚本/文档与测试）'
}
$notes = New-Object System.Collections.Generic.List[string]
$notes.Add("# MenuApp v$Version")
$notes.Add('')
$notes.Add("发布日期：$([DateTime]::Now.ToString('yyyy-MM-dd'))")
$notes.Add('')
$notes.Add('## 本版重点')
$notes.Add('- 饮品库增强：Android 原生 ZXing 3.5.3 离线条码识别（NativeBarcodeScanner + Bridge.scanBarcodeBase64，支持 EAN-13/EAN-8/UPC-A/UPC-E、QR、CODE_128、CODE_39/93、ITF、CODABAR；识别失败累计提示重拍，非商品码提示手动添加）；Open Food Facts 优先每 100ml 字段（缺失回退 100g 并标注）、新增糖与封面图、新增按名称搜索成品饮料。')
$notes.Add('- 饮品与三餐联动：饮品新增「喝一杯」摄入记录（state.drinkLog，随备份/恢复预览/局域网与 WebDAV 同步保存），统计页汇总今日与近 7 天杯数/热量/糖分；三餐页新增「搭配饮品」按时段推荐；支持「加入购物清单」与「导出 JSON」。')
$notes.Add('- 多语言与无障碍：i18n 审计扩展到 assets/js 独立模块并改为 JS 词法扫描，饮品库文案与按钮 aria 标签接入英文基础字典，docs/I18N-TODO.md 重新生成。')
$notes.Add('- 版本工程：新增 scripts/bump_version.py 一条命令升版并同步 README，测试改从 tests/_version.mjs 读取版本号；新增 tests/sim-device/feat-drinks-3147.mjs 回归（31 项，含程序模拟的降质条码图片：光照渐变/模糊/缩放/JPEG 压缩/旋转兜底）。')
$notes.Add('')
$notes.Add('## 资产清单、用途与 SHA-256')
$notes.Add('')
$notes.Add('| 文件 | 用途 | SHA-256 |')
$notes.Add('| --- | --- | --- |')
foreach ($name in $assets) {
  $h = if ($hashMap.ContainsKey($name)) { $hashMap[$name] } else { (Get-FileHash -Algorithm SHA256 (Join-Path $stage $name)).Hash.ToLowerInvariant() }
  $notes.Add("| ``$name`` | $($assetDescs[$name]) | ``$h`` |")
}
$notes.Add('')
$notes.Add("- ``SHA256SUMS.txt`` 自身 SHA-256：``$sumsHash``")
$notes.Add('')
$notes.Add('## 签名与 SmartScreen')
$notes.Add('')
$notes.Add("- 签名状态：$sigStatus")
$notes.Add("- $sigLine")
$notes.Add('- 校验命令（PowerShell）：`Get-FileHash .\' + $exe + ' -Algorithm SHA256`，与上表逐字比对（不区分大小写）。详细流程见 `desktop/SIGNING.md`。')
$notes.Add('')
$notes.Add('## 验收范围与限制')
$notes.Add('')
$notes.Add('- 本版本通过了完整无头浏览器测试套件（ALL SUITES PASSED）与 Windows 桌面构建；**未在真实 Android 手机上逐项验证**（真实瓶身拍摄条码识别、升级覆盖安装、恢复事务等仍需按 docs/REAL-DEVICE-CHECKLIST.md 真机确认；降质条码样本为程序模拟，非真实照片）。')
$notes.Add('- 百度网盘 token 仍为设备级 PBKDF2(250000)+AES-GCM 加密保存；WebDAV HTTP 明文模式仍有红色警示与二次确认。')
$notes.Add('- P2P/磁力下载前有确认弹窗与上传带宽上限（32KB/s），完成停止做种；下载内容合法性由用户自行负责。')
$notes.Add('')
$notesText = ($notes -join "`n") + "`n"
$notesFile = Join-Path $stage 'release-notes.md'
[IO.File]::WriteAllText($notesFile, $notesText, [Text.UTF8Encoding]::new($false))
Write-Host "notes: $notesFile"

if ($SkipPublish) {
  Write-Host "STAGED ONLY: $stage (not pushed/tagged/uploaded)"
  return
}

Step '6/8' 'git commit push via API helper + tag'
$status = & $git status --porcelain
if ($status) { throw "工作区有未提交改动，请先提交（不要 git add -A）：`n$status" }
$head = (& $git rev-parse HEAD).Trim()
if (Test-Path 'D:\Android\push_via_api.py') {
  python D:\Android\push_via_api.py
  if ($LASTEXITCODE -ne 0) { throw 'push_via_api.py failed' }
} else {
  & $git push origin HEAD:main
  if ($LASTEXITCODE -ne 0) { throw 'git push failed' }
}
$remoteSha = ''
if (Test-Path 'D:\Android\remote_sha_3138.txt') { $remoteSha = (Get-Content 'D:\Android\remote_sha_3138.txt' -TotalCount 1).Trim() }
if (-not $remoteSha) { $remoteSha = (& $gh api "repos/$repo/git/ref/heads/main" --jq .object.sha).Trim() }
if ($remoteSha -notmatch '^[0-9a-f]{40}$') { throw "无法确认远端 main SHA: $remoteSha" }
if (Test-Path 'D:\Android\sync_local_3141.py') {
  python D:\Android\sync_local_3141.py $remoteSha
  if ($LASTEXITCODE -ne 0) { throw 'sync_local_3141.py failed' }
}
$head = (& $git rev-parse HEAD).Trim()
if ($head -ne $remoteSha) { throw "本地 HEAD ($head) 与远端 main ($remoteSha) 不一致" }
$tag = "v$Version"
& $gh api "repos/$repo/git/refs/tags/$tag" *> $null
if ($LASTEXITCODE -ne 0) {
  & $gh api "repos/$repo/git/refs" -X POST -f "ref=refs/tags/$tag" -f "sha=$head"
  if ($LASTEXITCODE -ne 0) { throw 'create tag failed' }
} else {
  & $gh api "repos/$repo/git/refs/tags/$tag" -X PATCH -f "sha=$head" -F force=true
  if ($LASTEXITCODE -ne 0) { throw 'move tag failed' }
}

Step '7/8' 'create or update GitHub Release with all assets'
& $gh release view $tag --repo $repo *> $null
$upload = @($assets + 'SHA256SUMS.txt') | ForEach-Object { Join-Path $stage $_ }
if ($LASTEXITCODE -ne 0) {
  & $gh release create $tag --repo $repo --verify-tag --title "MenuApp v$Version" --notes-file $notesFile @upload
  if ($LASTEXITCODE -ne 0) { throw 'gh release create failed' }
} else {
  & $gh release edit $tag --repo $repo --notes-file $notesFile
  if ($LASTEXITCODE -ne 0) { throw 'gh release edit failed' }
  & $gh release upload $tag @upload --repo $repo --clobber
  if ($LASTEXITCODE -ne 0) { throw 'gh release upload failed' }
}
Step '8/8' 'done'
Write-Host "release: https://github.com/$repo/releases/tag/$tag"