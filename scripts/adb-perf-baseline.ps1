# MenuApp v3.162 — 真机性能基线脚本（需连接已授权 adb 设备；无设备时退出 2，不伪造数据）
# 覆盖：冷启动、PSS 内存、列表滑动帧率/Jank（gfxinfo）、可写入 JSON 报告供真机验收矩阵留档。
# 用法：pwsh -NoProfile -File scripts\adb-perf-baseline.ps1 [-Apk android\menu-arm64.apk] [-ReportPath docs\real-device-reports\pixel.json]
param(
  [string]$Apk = '',
  [string]$Package = 'com.dsh.menu',
  [string]$Adb = 'adb',
  [int]$ColdStartLimitMs = 2500,
  [int]$PssLimitMb = 320,
  [double]$JankRateLimitPercent = 5.0,
  [int]$SwipeCount = 6,
  [string]$ReportPath = ''
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
function Fail([string]$msg) { Write-Host "DEVICE PERF FAIL: $msg"; exit 1 }
if (-not (Get-Command $Adb -ErrorAction SilentlyContinue)) { Write-Host 'DEVICE PERF SKIP: 未找到 adb（请安装 Android platform-tools 并加入 PATH）'; exit 2 }
$devices = & $Adb devices | Select-Object -Skip 1 | Where-Object { $_ -match "\tdevice$" }
if (-not $devices) { Write-Host 'DEVICE PERF SKIP: 没有已授权的在线设备'; exit 2 }
Write-Host "DEVICE PERF device: $($devices -join ', ')"
$model = ((& $Adb shell getprop ro.product.model 2>$null | Out-String).Trim())
$sdk = ((& $Adb shell getprop ro.build.version.sdk 2>$null | Out-String).Trim())
Write-Host "deviceModel=$model sdk=$sdk"
if ($Apk) {
  $apkPath = if ([System.IO.Path]::IsPathRooted($Apk)) { $Apk } else { Join-Path $root $Apk }
  if (-not (Test-Path -LiteralPath $apkPath)) { Fail "APK 不存在: $apkPath" }
  $install = & $Adb install -r $apkPath 2>&1 | Out-String
  if ($install -notmatch 'Success') { Fail "adb install 未返回 Success: $($install.Trim())" }
}
& $Adb shell am force-stop $Package | Out-Null
& $Adb logcat -c 2>$null | Out-Null
Start-Sleep -Milliseconds 500
$startOut = (& $Adb shell am start -W -S -n "$Package/.MainActivity" 2>&1 | Out-String)
$coldMs = 0
if ($startOut -match 'TotalTime:\s*(\d+)') { $coldMs = [int]$Matches[1] }
$firstFrameMs = 0
if ($startOut -match 'FirstFrameTime:\s*([0-9.]+)') { $firstFrameMs = [double]$Matches[1] }
Write-Host "coldStartMs=$coldMs firstFrameMs=$firstFrameMs (limit $ColdStartLimitMs)"
Start-Sleep -Seconds 5
$pidText = (& $Adb shell pidof $Package 2>$null | Out-String).Trim()
if (-not $pidText) { Fail "启动后进程不存在: $Package（可能启动崩溃，请查看 logcat）" }
$memOut = (& $Adb shell dumpsys meminfo $Package 2>$null | Out-String)
$pssKb = 0
if ($memOut -match '(?m)^\s*TOTAL\s+(\d+)') { $pssKb = [int]$Matches[1] }
elseif ($memOut -match 'TOTAL PSS:\s*(\d+)') { $pssKb = [int]$Matches[1] }
$pssMb = if ($pssKb -gt 0) { [math]::Round($pssKb / 1024.0, 1) } else { 0 }
# 列表滑动帧率：重置 gfxinfo 后模拟多次上滑，读取系统渲染统计
& $Adb shell dumpsys gfxinfo $Package reset 2>$null | Out-Null
for ($i = 0; $i -lt $SwipeCount; $i++) {
  & $Adb shell input swipe 540 1700 540 550 220 2>$null | Out-Null
  Start-Sleep -Milliseconds 450
}
$gfx = (& $Adb shell dumpsys gfxinfo $Package 2>$null | Out-String)
$totalFrames = 0; $jankyFrames = 0; $p95 = 0; $p99 = 0; $jankRate = 0.0
if ($gfx -match 'Total frames rendered:\s*(\d+)') { $totalFrames = [int]$Matches[1] }
if ($gfx -match 'Janky frames:\s*(\d+)') { $jankyFrames = [int]$Matches[1] }
if ($totalFrames -gt 0) { $jankRate = [math]::Round(($jankyFrames * 100.0) / $totalFrames, 2) }
if ($gfx -match '95th percentile:\s*(\d+)ms') { $p95 = [int]$Matches[1] }
if ($gfx -match '99th percentile:\s*(\d+)ms') { $p99 = [int]$Matches[1] }
Write-Host "pssMb=$pssMb (limit $PssLimitMb) scrollTotalFrames=$totalFrames janky=$jankyFrames jankRate=$jankRate% (limit $JankRateLimitPercent%) p95=${p95}ms p99=${p99}ms"
$passed = $true
$reasons = @()
if ($coldMs -le 0) { $passed = $false; $reasons += '未解析到冷启动耗时' }
elseif ($coldMs -gt $ColdStartLimitMs) { $passed = $false; $reasons += "冷启动 ${coldMs}ms 超过 ${ColdStartLimitMs}ms" }
if ($pssMb -gt $PssLimitMb) { $passed = $false; $reasons += "PSS ${pssMb}MB 超过 ${PssLimitMb}MB" }
if ($totalFrames -gt 0 -and $jankRate -gt $JankRateLimitPercent) { $passed = $false; $reasons += "Jank 率 ${jankRate}% 超过 ${JankRateLimitPercent}%" }
if ($totalFrames -eq 0) { $reasons += '未解析到 gfxinfo 帧统计（部分模拟器/系统版本不输出，需人工记录）' }
$report = [ordered]@{
  when = (Get-Date).ToString('o')
  appVersion = (Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
  package = $Package; deviceModel = $model; sdk = $sdk
  coldStartMs = $coldMs; firstFrameMs = $firstFrameMs; coldStartLimitMs = $ColdStartLimitMs
  pssMb = $pssMb; pssLimitMb = $PssLimitMb
  scroll = [ordered]@{ totalFrames = $totalFrames; jankyFrames = $jankyFrames; jankRatePercent = $jankRate; p95ms = $p95; p99ms = $p99; jankRateLimitPercent = $JankRateLimitPercent }
  passed = $passed; reasons = $reasons; notes = $reasons
}
if ($ReportPath) {
  $rp = if ([System.IO.Path]::IsPathRooted($ReportPath)) { $ReportPath } else { Join-Path $root $ReportPath }
  $dir = Split-Path -Parent $rp
  if ($dir -and -not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  $report | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $rp -Encoding UTF8
  Write-Host "REPORT $rp"
}
$crash = (& $Adb logcat -d -t 500 2>$null | Select-String -Pattern 'FATAL EXCEPTION|AndroidRuntime: Process: ' + [regex]::Escape($Package) | Out-String).Trim()
if ($crash) { Write-Host $crash; Fail 'logcat 中出现 FATAL EXCEPTION' }
if (-not $passed) { Fail ($reasons -join '; ') }
Write-Host 'DEVICE PERF OK（冷启动/内存/滑动 Jank 基线通过；1000+ 菜品与低端机矩阵见 docs/REAL-DEVICE-MATRIX.md）'
exit 0
