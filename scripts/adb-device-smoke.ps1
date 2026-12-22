# MenuApp v3.148 — 真机 adb 冒烟脚本（需要已开启 USB 调试并连接 adb 的设备；无 adb/无设备时只输出提示并退出 2）
# 用法：pwsh -NoProfile -File scripts\adb-device-smoke.ps1 [-Apk android\menu-arm64.apk] [-Package com.dsh.menu]
param(
  [string]$Apk = '',
  [string]$Package = 'com.dsh.menu',
  [string]$Adb = 'adb'
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
function Fail([string]$msg) { Write-Host "ADB SMOKE FAIL: $msg"; exit 1 }
$adbCmd = Get-Command $Adb -ErrorAction SilentlyContinue
if (-not $adbCmd) { Write-Host "ADB SMOKE SKIP: 未找到 adb（请安装 Android platform-tools 并加入 PATH）"; exit 2 }
$devices = & $Adb devices | Select-Object -Skip 1 | Where-Object { $_ -match "\tdevice$" }
if (-not $devices) { Write-Host "ADB SMOKE SKIP: 没有已授权的在线设备（adb devices 为空或 unauthorized）"; exit 2 }
Write-Host "ADB SMOKE device: $($devices -join ', ')"
if ($Apk) {
  $apkPath = if ([System.IO.Path]::IsPathRooted($Apk)) { $Apk } else { Join-Path $root $Apk }
  if (-not (Test-Path -LiteralPath $apkPath)) { Fail "APK 不存在: $apkPath" }
  Write-Host "安装 $apkPath ..."
  $install = & $Adb install -r $apkPath 2>&1 | Out-String
  Write-Host $install.Trim()
  if ($install -notmatch 'Success') { Fail 'adb install 未返回 Success' }
}
& $Adb shell am force-stop $Package | Out-Null
& $Adb shell monkey -p $Package -c android.intent.category.LAUNCHER 1 2>&1 | Out-Null
Start-Sleep -Seconds 4
$pidText = (& $Adb shell pidof $Package 2>$null | Out-String).Trim()
if (-not $pidText) { Fail "启动后进程不存在: $Package（可能启动崩溃，请查看 logcat）" }
Write-Host "PASS 进程存活 pid=$pidText"
$crash = (& $Adb logcat -d -t 400 2>$null | Select-String -Pattern 'FATAL EXCEPTION|AndroidRuntime: Process: ' + [regex]::Escape($Package) | Out-String).Trim()
if ($crash) {
  Write-Host $crash
  Fail 'logcat 中出现 FATAL EXCEPTION'
}
Write-Host 'PASS logcat 未发现 FATAL EXCEPTION'
$crashFile = (& $Adb shell "run-as $Package cat files/last-crash.txt 2>/dev/null" 2>$null | Out-String).Trim()
if ($crashFile) { Write-Host '发现 last-crash.txt:'; Write-Host $crashFile }
else { Write-Host 'PASS 未发现 last-crash.txt' }
Write-Host 'ADB SMOKE OK（仅覆盖安装/启动/存活/崩溃检查；条码、SAF、备份恢复、桌面端仍见 docs/REAL-DEVICE-CHECKLIST.md）'
exit 0