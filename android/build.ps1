$ErrorActionPreference = 'Continue'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
# aapt2 on Windows cannot open non-ASCII directories; map the project to a temporary drive letter.
$substDrive = $null
foreach ($line in @(& subst 2>$null)) {
    if ($line -match '^([A-Za-z]):\\: => (.+)$' -and $Matches[2].Trim().TrimEnd('\') -ieq $here.TrimEnd('\')) {
        & subst "$($Matches[1]):" /D 2>$null | Out-Null
    }
}
trap {
    if ($substDrive) { & subst "$substDrive" /D 2>$null | Out-Null }
    Write-Host "构建失败: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
$root = $here
if ($here -match '[^\x00-\x7F]') {
    $used = @((Get-PSDrive -PSProvider FileSystem).Name)
    $letter = (70..90 | ForEach-Object { [char]$_ } | Where-Object { $used -notcontains $_.ToString() } | Select-Object -First 1)
    if ($letter) {
        & subst "${letter}:" $here
        if ($LASTEXITCODE -eq 0) { $substDrive = "${letter}:"; $root = $substDrive }
    }
}
$tools = Join-Path $root 'tools'
if (-not (Test-Path (Join-Path $tools 'jdk_tmp\jdk-17.0.2'))) {
    $fallbackTools = Join-Path (Split-Path -Parent (Split-Path -Parent $here)) 'android-build\tools'
    if (Test-Path (Join-Path $fallbackTools 'jdk_tmp\jdk-17.0.2')) { $tools = $fallbackTools }
}
$jdk   = Join-Path $tools 'jdk_tmp\jdk-17.0.2'
$bt    = Join-Path $tools 'bt_tmp\android-14'
$jar   = Join-Path $tools 'pf_tmp\android-35\android.jar'
$app   = Join-Path $root 'app'
$out   = Join-Path $root 'build'
$apk   = Join-Path $root 'menu.apk'
$libs  = Join-Path $root 'libs'

$env:JAVA_HOME = $jdk
$env:PATH = "$jdk\bin;$bt;$env:PATH"

function Step($name) { Write-Host "" ; Write-Host "== $name" -ForegroundColor Cyan }
function Check($code, $what) { if ($code -ne 0) { throw "$what failed (exit $code)" } }

if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory -Path $out | Out-Null

$ver = ([regex]::Match((Get-Content "$app\AndroidManifest.xml" -Raw), 'android:versionName="([^"]+)"')).Groups[1].Value
$idxPath = "$app\assets\index.html"
$idxHtml = Get-Content $idxPath -Raw -Encoding UTF8
$idxHtml = [regex]::Replace($idxHtml, 'menu-modules\.js\?v=[0-9.]+', "menu-modules.js?v=$ver")
$idxHtml = [regex]::Replace($idxHtml, 'api-center\.js\?v=[0-9.]+', "api-center.js?v=$ver")
[System.IO.File]::WriteAllText($idxPath, $idxHtml, (New-Object System.Text.UTF8Encoding($false)))

Step '1/8 aapt2 compile resources'
& "$bt\aapt2.exe" compile --dir "$app\res" -o "$out\res.zip"
Check $LASTEXITCODE 'aapt2 compile'

Step '2/8 aapt2 link'
& "$bt\aapt2.exe" link `
    -o "$out\unsigned.apk" `
    -I $jar `
    --manifest "$app\AndroidManifest.xml" `
    -A "$app\assets" `
    --min-sdk-version 24 `
    --target-sdk-version 34 `
    --version-code 133 `
    --version-name 3.112 `
    "$out\res.zip"
Check $LASTEXITCODE 'aapt2 link'

Step '3/8 javac'
New-Item -ItemType Directory -Path "$out\classes" | Out-Null
$javaFiles = Get-ChildItem "$app\src" -Recurse -Filter *.java | ForEach-Object { $_.FullName }
& "$jdk\bin\javac.exe" -encoding UTF-8 --release 11 -nowarn -cp "$jar;$libs\libtorrent4j-2.1.0-39.jar" -d "$out\classes" $javaFiles
Check $LASTEXITCODE 'javac'

Step '4/8 d8 -> classes.dex'
New-Item -ItemType Directory -Path "$out\dex" | Out-Null
$classFiles = Get-ChildItem "$out\classes" -Recurse -Filter *.class | ForEach-Object { $_.FullName }
$d8args = "$out\d8args.txt"
$d8inputs = @()
$d8inputs += $classFiles
$d8inputs += (Join-Path $libs 'libtorrent4j-2.1.0-39.jar')
$d8inputs | Set-Content -Path $d8args -Encoding ASCII
& "$bt\d8.bat" --lib $jar --min-api 24 --output "$out\dex" "@$d8args"
Check $LASTEXITCODE 'd8'
if (-not (Test-Path "$out\dex\classes.dex")) { throw 'classes.dex not produced' }

Step '5/9 add dex + native libs to apk'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open("$out\unsigned.apk", 'Update')
try {
    Get-ChildItem "$out\dex" -Filter *.dex | ForEach-Object {
        $entryName = $_.Name
        $existing = $zip.GetEntry($entryName)
        if ($existing) { $existing.Delete() }
        [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
            $zip, $_.FullName, $entryName, [System.IO.Compression.CompressionLevel]::Optimal)
    }
    $native = @{
        'arm64-v8a' = (Join-Path $libs 'libtorrent4j-android-arm64-2.1.0-39.jar')
        'armeabi-v7a' = (Join-Path $libs 'libtorrent4j-android-arm-2.1.0-39.jar')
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
                $zip, $tmpSo, "lib/$abi/libtorrent4j.so", [System.IO.Compression.CompressionLevel]::Optimal)
        } finally {
            $zin.Dispose()
        }
    }
} finally {
    $zip.Dispose()
}

Step '6/9 zipalign'
& "$bt\zipalign.exe" -f -p 4 "$out\unsigned.apk" "$out\aligned.apk"
Check $LASTEXITCODE 'zipalign'

Step '7/8 keystore'
# 固定签名密钥，保证新 APK 能直接覆盖安装旧版本；不要每次构建都重新生成。
$ks = 'C:\Users\Administrator\Documents\deepseek-harness\default-workspace\android-build\keystore\menu.jks'
if (-not (Test-Path $ks)) {
    New-Item -ItemType Directory -Force -Path (Split-Path $ks) | Out-Null
    & "$jdk\bin\keytool.exe" -genkeypair `
        -keystore $ks -storepass android -keypass android `
        -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 `
        -dname "CN=Menu, OU=DSH, O=DSH, L=CN, ST=CN, C=CN" 2>$null | Out-Null
    Check $LASTEXITCODE 'keytool'
}

Step '8/8 apksigner'
if (Test-Path $apk) { Remove-Item $apk -Force }
& "$bt\apksigner.bat" sign `
    --ks $ks --ks-pass pass:android --key-pass pass:android `
    --ks-key-alias androiddebugkey `
    --out $apk "$out\aligned.apk"
Check $LASTEXITCODE 'apksigner sign'

Write-Host ""
Write-Host "APK: $apk" -ForegroundColor Green
Get-Item $apk | Select-Object Length, LastWriteTime | Format-List

function BuildAbiApk($abi, $otherAbi, $fileName) {
    $tmp = "$out\abi-$abi.apk"
    Copy-Item "$out\unsigned.apk" $tmp -Force
    $zip = [System.IO.Compression.ZipFile]::Open($tmp, 'Update')
    try {
        $entry = $zip.GetEntry("lib/$otherAbi/libtorrent4j.so")
        if ($entry) { $entry.Delete() }
    } finally {
        $zip.Dispose()
    }
    & "$bt\zipalign.exe" -f -p 4 $tmp "$out\abi-$abi-aligned.apk"
    Check $LASTEXITCODE 'zipalign abi'
    & "$bt\apksigner.bat" sign `
        --ks $ks --ks-pass pass:android --key-pass pass:android `
        --ks-key-alias androiddebugkey `
        --out "$root\$fileName" "$out\abi-$abi-aligned.apk"
    Check $LASTEXITCODE 'apksigner abi'
    Get-Item "$root\$fileName" | Select-Object Name, Length | Format-Table -AutoSize
}
BuildAbiApk 'arm64-v8a' 'armeabi-v7a' 'menu-arm64.apk'
BuildAbiApk 'armeabi-v7a' 'arm64-v8a' 'menu-armv7.apk'
if ($substDrive) { & subst "$substDrive" /D 2>$null | Out-Null }
