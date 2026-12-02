# 发布前一致性校验
# 用法：在仓库根目录运行 powershell -ExecutionPolicy Bypass -File scripts/verify-release.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$manifest = Join-Path $root 'android/app/AndroidManifest.xml'
$build = Join-Path $root 'android/build.ps1'
$index = Join-Path $root 'android/app/assets/index.html'
$changelog = Join-Path $root 'CHANGELOG.md'

function Fail($msg) { Write-Host "FAIL: $msg" -ForegroundColor Red; exit 1 }

$manifestText = Get-Content $manifest -Raw -Encoding UTF8
$version = [regex]::Match($manifestText, 'android:versionName="([^"]+)"').Groups[1].Value
$code = [regex]::Match($manifestText, 'android:versionCode="([^"]+)"').Groups[1].Value
if (-not $version) { Fail '无法读取 versionName' }
if (-not $code) { Fail '无法读取 versionCode' }
Write-Host "版本：$version ($code)"

$buildText = Get-Content $build -Raw -Encoding UTF8
if ($buildText -notmatch [regex]::Escape("--version-name $version")) { Fail "build.ps1 的 version-name 不是 $version" }
if ($buildText -notmatch [regex]::Escape("--version-code $code")) { Fail "build.ps1 的 version-code 不是 $code" }

$changelogText = Get-Content $changelog -Raw -Encoding UTF8
if ($changelogText -notmatch [regex]::Escape("## v$version")) { Fail "CHANGELOG.md 缺少 v$version 条目" }

$indexText = Get-Content $index -Raw -Encoding UTF8
if ($indexText -notmatch "const APP_VERSION_FALLBACK = '$([regex]::Escape($version))'") { Fail "index.html 的 APP_VERSION_FALLBACK 不是 $version" }
if ($indexText -notmatch "version:'$([regex]::Escape($version))'") { Fail "index.html 的 APP_CHANGELOG 缺少 $version" }
if ($indexText -notmatch 'id="aboutTerms"' -or $indexText -notmatch 'id="aboutChangelog"') { Fail '设置页缺少用户守则/更新日志入口' }
if ($indexText -notmatch 'id="langGate"') { Fail '缺少首次语言选择弹窗' }
if ($indexText -notmatch 'id="termsChangelog"') { Fail '守则弹窗缺少更新日志区域' }

Write-Host 'PASS: 版本、CHANGELOG、APP_CHANGELOG、设置入口、语言弹窗、守则更新日志一致' -ForegroundColor Green
exit 0
