[CmdletBinding()]
param(
    [string]$AndroidSdk = $env:ANDROID_HOME,
    [string]$JdkHome = $env:JAVA_HOME,
    [string]$BuildTools = "",
    [string]$Platform = "",
    [int]$VersionCode = 68,
    [string]$VersionName = "3.47",
    [string]$Keystore = "",
    [string]$KeyAlias = "menu",
    [string]$StorePass = $env:MENU_STORE_PASS,
    [string]$KeyPass = $env:MENU_KEY_PASS
)

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$app = Join-Path $root "app"
$out = Join-Path $root "build"
$apk = Join-Path $root "menu.apk"
$libs = Join-Path $root "libs"

if (-not (Test-Path $app)) { throw "app directory not found: $app" }

function Step([string]$name) {
    Write-Host ""
    Write-Host "== $name" -ForegroundColor Cyan
}
function Check([int]$code, [string]$what) {
    if ($code -ne 0) { throw "$what failed (exit $code)" }
}
function Find-LatestDir([string]$path, [string]$filter) {
    if (-not (Test-Path $path)) { return $null }
    $dirs = Get-ChildItem $path -Directory | Where-Object { $_.Name -like $filter }
    if (-not $dirs) { return $null }
    return ($dirs | Sort-Object Name -Descending | Select-Object -First 1).FullName
}

if (-not $AndroidSdk) { $AndroidSdk = $env:ANDROID_SDK_ROOT }
if (-not $AndroidSdk -or -not (Test-Path $AndroidSdk)) {
    throw "Android SDK not found. Set ANDROID_HOME or pass -AndroidSdk."
}
if (-not $JdkHome -or -not (Test-Path (Join-Path $JdkHome "bin\javac.exe"))) {
    throw "JDK 17 not found. Set JAVA_HOME or pass -JdkHome."
}

$buildToolsRoot = Join-Path $AndroidSdk "build-tools"
$btRoot = if ($BuildTools) { Join-Path $buildToolsRoot $BuildTools } else { Find-LatestDir $buildToolsRoot "*" }
$platformRoot = Join-Path $AndroidSdk "platforms"
$platformDir = if ($Platform) { Join-Path $platformRoot $Platform } else { Find-LatestDir $platformRoot "android-*" }
if (-not $btRoot -or -not (Test-Path (Join-Path $btRoot "aapt2.exe"))) {
    throw "Android build-tools not found under $buildToolsRoot."
}
if (-not $platformDir -or -not (Test-Path (Join-Path $platformDir "android.jar"))) {
    throw "Android platform android.jar not found under $platformRoot."
}
$jar = Join-Path $platformDir "android.jar"

$env:JAVA_HOME = $JdkHome
$env:PATH = "$JdkHome\bin;$btRoot;$env:PATH"

if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory -Path $out | Out-Null

Step "1/8 aapt2 compile resources"
& (Join-Path $btRoot "aapt2.exe") compile --dir (Join-Path $app "res") -o (Join-Path $out "res.zip")
Check $LASTEXITCODE "aapt2 compile"

Step "2/8 aapt2 link"
& (Join-Path $btRoot "aapt2.exe") link `
    -o (Join-Path $out "unsigned.apk") `
    -I $jar `
    --manifest (Join-Path $app "AndroidManifest.xml") `
    -A (Join-Path $app "assets") `
    --min-sdk-version 24 `
    --target-sdk-version 34 `
    --version-code $VersionCode `
    --version-name $VersionName `
    (Join-Path $out "res.zip")
Check $LASTEXITCODE "aapt2 link"

Step "3/8 javac"
New-Item -ItemType Directory -Path (Join-Path $out "classes") | Out-Null
$javaFiles = Get-ChildItem (Join-Path $app "src") -Recurse -Filter *.java | ForEach-Object { $_.FullName }
& (Join-Path $JdkHome "bin\javac.exe") -encoding UTF-8 --release 11 -nowarn -cp "$jar;$libs\libtorrent4j-2.1.0-39.jar" -d (Join-Path $out "classes") $javaFiles
Check $LASTEXITCODE "javac"

Step "4/8 d8 -> classes.dex"
New-Item -ItemType Directory -Path (Join-Path $out "dex") | Out-Null
$classFiles = Get-ChildItem (Join-Path $out "classes") -Recurse -Filter *.class | ForEach-Object { $_.FullName }
$d8args = Join-Path $out "d8args.txt"
$d8inputs = @()
$d8inputs += $classFiles
$d8inputs += (Join-Path $libs "libtorrent4j-2.1.0-39.jar")
$d8inputs | Set-Content -Path $d8args -Encoding ASCII
& (Join-Path $btRoot "d8.bat") --lib $jar --min-api 24 --output (Join-Path $out "dex") "@$d8args"
Check $LASTEXITCODE "d8"
if (-not (Test-Path (Join-Path $out "dex\classes.dex"))) { throw "classes.dex not produced" }

Step "5/9 add dex + native libs to apk"
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open((Join-Path $out "unsigned.apk"), "Update")
try {
    Get-ChildItem (Join-Path $out "dex") -Filter *.dex | ForEach-Object {
        $entryName = $_.Name
        $existing = $zip.GetEntry($entryName)
        if ($existing) { $existing.Delete() }
        [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
            $zip, $_.FullName, $entryName,
            [System.IO.Compression.CompressionLevel]::Optimal)
    }
    $native = @{
        "arm64-v8a" = (Join-Path $libs "libtorrent4j-android-arm64-2.1.0-39.jar")
        "armeabi-v7a" = (Join-Path $libs "libtorrent4j-android-arm-2.1.0-39.jar")
    }
    foreach ($abi in $native.Keys) {
        $nativeJar = $native[$abi]
        if (-not (Test-Path $nativeJar)) { throw "missing native jar $nativeJar" }
        $zin = [System.IO.Compression.ZipFile]::OpenRead($nativeJar)
        try {
            $nativeEntry = $zin.GetEntry("lib/$abi/libtorrent4j.so")
            if (-not $nativeEntry) { throw "missing $abi/libtorrent4j.so" }
            $tmpSo = Join-Path $out ("libtorrent4j-$abi.so")
            [System.IO.Compression.ZipFileExtensions]::ExtractToFile($nativeEntry, $tmpSo, $true)
            $apkEntry = $zip.GetEntry("lib/$abi/libtorrent4j.so")
            if ($apkEntry) { $apkEntry.Delete() }
            [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                $zip, $tmpSo, "lib/$abi/libtorrent4j.so",
                [System.IO.Compression.CompressionLevel]::Optimal)
        } finally {
            $zin.Dispose()
        }
    }
} finally {
    $zip.Dispose()
}

Step "6/9 zipalign"
& (Join-Path $btRoot "zipalign.exe") -f -p 4 (Join-Path $out "unsigned.apk") (Join-Path $out "aligned.apk")
Check $LASTEXITCODE "zipalign"

Step "7/8 keystore"
if ([string]::IsNullOrWhiteSpace($Keystore)) { $Keystore = Join-Path $root "keystore\menu.jks" }
if ([string]::IsNullOrWhiteSpace($StorePass)) { $StorePass = "android" }
if ([string]::IsNullOrWhiteSpace($KeyPass)) { $KeyPass = $StorePass }
if (-not (Test-Path $Keystore)) {
    New-Item -ItemType Directory -Force -Path (Split-Path $Keystore) | Out-Null
    Write-Warning "No keystore found. Generating a local debug keystore at $Keystore. Do NOT commit it."
    & (Join-Path $JdkHome "bin\keytool.exe") -genkeypair `
        -keystore $Keystore -storepass $StorePass -keypass $KeyPass `
        -alias $KeyAlias -keyalg RSA -keysize 2048 -validity 10000 `
        -dname "CN=Menu App, OU=Menu, O=Menu, L=CN, ST=CN, C=CN"
    Check $LASTEXITCODE "keytool"
}
if (-not (Test-Path $Keystore)) { throw "Keystore not found: $Keystore" }

Step "8/8 apksigner"
if (Test-Path $apk) { Remove-Item $apk -Force }
& (Join-Path $btRoot "apksigner.bat") sign `
    --ks $Keystore `
    --ks-pass "pass:$StorePass" `
    --key-pass "pass:$KeyPass" `
    --ks-key-alias $KeyAlias `
    --out $apk (Join-Path $out "aligned.apk")
Check $LASTEXITCODE "apksigner sign"

Write-Host ""
Write-Host "APK: $apk" -ForegroundColor Green
Get-Item $apk | Select-Object Length, LastWriteTime | Format-List

function Build-AbiApk([string]$abi, [string]$otherAbi, [string]$fileName) {
    $tmp = Join-Path $out "abi-$abi.apk"
    Copy-Item (Join-Path $out "unsigned.apk") $tmp -Force
    $zip = [System.IO.Compression.ZipFile]::Open($tmp, "Update")
    try {
        $entry = $zip.GetEntry("lib/$otherAbi/libtorrent4j.so")
        if ($entry) { $entry.Delete() }
    } finally {
        $zip.Dispose()
    }
    & (Join-Path $btRoot "zipalign.exe") -f -p 4 $tmp (Join-Path $out "abi-$abi-aligned.apk")
    Check $LASTEXITCODE "zipalign abi"
    & (Join-Path $btRoot "apksigner.bat") sign `
        --ks $Keystore --ks-pass "pass:$StorePass" --key-pass "pass:$KeyPass" `
        --ks-key-alias $KeyAlias `
        --out (Join-Path $root $fileName) (Join-Path $out "abi-$abi-aligned.apk")
    Check $LASTEXITCODE "apksigner abi"
    Get-Item (Join-Path $root $fileName) | Select-Object Name, Length | Format-Table -AutoSize
}
Build-AbiApk "arm64-v8a" "armeabi-v7a" "menu-arm64.apk"
Build-AbiApk "armeabi-v7a" "arm64-v8a" "menu-armv7.apk"






















































