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
if ($env:MENU_ANDROID_TOOLS -and (Test-Path (Join-Path $env:MENU_ANDROID_TOOLS 'jdk_tmp\jdk-17.0.2'))) { $tools = $env:MENU_ANDROID_TOOLS }
elseif (-not (Test-Path (Join-Path $tools 'jdk_tmp\jdk-17.0.2'))) {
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

function Assert-ApkAssets($path) {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $assetRoot = (Resolve-Path "$app\assets").Path
    $z = [System.IO.Compression.ZipFile]::OpenRead($path)
    try {
        $bad = @($z.Entries | Where-Object { $_.FullName -like 'assets/*' -and $_.FullName.Contains('\') })
        $missing = @()
        foreach ($f in (Get-ChildItem "$app\assets" -Recurse -File)) {
            $rel = "assets/" + ($f.FullName.Substring($assetRoot.Length + 1).Replace('\', '/'))
            if (-not $z.GetEntry($rel)) { $missing += $rel }
        }
        if ($bad.Count -gt 0 -or $missing.Count -gt 0) {
            throw "APK 静态资源路径校验失败：反斜杠条目 $($bad.Count) 个，缺失条目 $($missing.Count) 个（$($missing | Select-Object -First 3 -Join ', ')）"
        }
        $arsc = $z.GetEntry('resources.arsc')
        if (-not $arsc -or $arsc.CompressedLength -ne $arsc.Length) {
            throw "APK resources.arsc 必须未压缩存储（Android R+ 安装要求），当前被压缩或缺失"
        }
    } finally {
        $z.Dispose()
    }
}

if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory -Path $out | Out-Null

$ver = ([regex]::Match((Get-Content "$app\AndroidManifest.xml" -Raw), 'android:versionName="([^"]+)"')).Groups[1].Value
$verCode = ([regex]::Match((Get-Content "$app\AndroidManifest.xml" -Raw), 'android:versionCode="([^"]+)"')).Groups[1].Value
$idxPath = "$app\assets\index.html"
$idxHtml = Get-Content $idxPath -Raw -Encoding UTF8
$scriptVerEvaluator = [System.Text.RegularExpressions.MatchEvaluator]{ param($m) $m.Groups[1].Value + '?v=' + $ver + '"' }
$idxHtml = [regex]::Replace($idxHtml, '(<script src="/js/[^"?]+\.js)\?v=[0-9.]+"', $scriptVerEvaluator)
$scriptRefs = @([regex]::Matches($idxHtml, '<script src="/js/([^"?]+)\?v=([^"]+)"'))
$badScriptRefs = @($scriptRefs | Where-Object { $_.Groups[2].Value -ne $ver -or -not (Test-Path (Join-Path "$app\assets\js" $_.Groups[1].Value)) })
if (-not (Test-Path "$app\assets\css\app.css")) { throw '缺失 css/app.css' }
if ($scriptRefs.Count -lt 10 -or $badScriptRefs.Count -gt 0) {
    throw "前端脚本版本或文件校验失败：期望全部为 ?v=$ver，且 js 文件存在（匹配 $($scriptRefs.Count) 个，异常 $($badScriptRefs.Count) 个）"
}
[System.IO.File]::WriteAllText($idxPath, $idxHtml, (New-Object System.Text.UTF8Encoding($false)))

Step '1/8 aapt2 compile resources'
& "$bt\aapt2.exe" compile --dir "$app\res" -o "$out\res.zip"
Check $LASTEXITCODE 'aapt2 compile'

Step '2/8 aapt2 link'
New-Item -ItemType Directory -Force -Path "$out\gen" | Out-Null
& "$bt\aapt2.exe" link `
    -o "$out\unsigned.apk" `
    -I $jar `
    --manifest "$app\AndroidManifest.xml" `
    -A "$app\assets" `
    --java "$out\gen" `
    --min-sdk-version 24 `
    --target-sdk-version 35 `
    --version-code $verCode `
    --version-name $ver `
    "$out\res.zip"
Check $LASTEXITCODE 'aapt2 link'

Step '3/8 javac'
New-Item -ItemType Directory -Path "$out\classes" | Out-Null
$javaFiles = @(Get-ChildItem "$app\src", "$out\gen" -Recurse -Filter *.java | ForEach-Object { $_.FullName })
& "$jdk\bin\javac.exe" -encoding UTF-8 --release 11 -nowarn -cp "$jar;$libs\libtorrent4j-2.1.0-39.jar;$libs\zxing-core-3.5.3.jar" -d "$out\classes" $javaFiles
Check $LASTEXITCODE 'javac'

Step '4/8 r8/d8 -> classes.dex'
New-Item -ItemType Directory -Path "$out\dex" | Out-Null
$classFiles = Get-ChildItem "$out\classes" -Recurse -Filter *.class | Sort-Object FullName | ForEach-Object { $_.FullName }
$d8args = "$out\d8args.txt"
$d8inputs = @()
$d8inputs += $classFiles
$d8inputs += (Join-Path $libs 'libtorrent4j-2.1.0-39.jar')
$zxingJar = Join-Path $libs 'zxing-core-3.5.3.jar'
if (-not (Test-Path $zxingJar)) { throw "missing $zxingJar" }
$d8inputs += $zxingJar
$d8inputs | Set-Content -Path $d8args -Encoding ASCII
# v3.175：优先使用 build-tools 自带的 R8 收缩未使用类（保留应用/原生桥接/行号）；不含 R8 时回退 d8。
$r8ok = $false
try {
    & "$jdk\bin\java.exe" -cp "$bt\lib\d8.jar" com.android.tools.r8.R8 --version *> $null
    $r8ok = ($LASTEXITCODE -eq 0)
} catch { $r8ok = $false }
if ($r8ok) {
    & "$jdk\bin\java.exe" -Xmx2g -cp "$bt\lib\d8.jar" com.android.tools.r8.R8 `
        --lib $jar --min-api 24 --release --no-data-resources `
        --pg-conf "$root\r8.pro" --output "$out\dex" "@$d8args"
    Check $LASTEXITCODE 'r8'
} else {
    & "$bt\d8.bat" --lib $jar --min-api 24 --output "$out\dex" "@$d8args"
    Check $LASTEXITCODE 'd8'
}
if (-not (Test-Path "$out\dex\classes.dex")) { throw 'classes.dex not produced' }

Step '5/9 normalize asset paths + add dex + native libs to apk'
Add-Type -AssemblyName System.IO.Compression.FileSystem
# v3.138: Windows 上 aapt2 link -A 会把嵌套资源条目写成 assets/js\xxx.js（目录/文件间为反斜杠）。
# Python zipfile 会把它伪装成正常路径，但 Android AssetManager / Java ZipFile 按原始名查找会 404/FileNotFoundException，
# 导致所有 /js/*.js 在真机/模拟器加载失败（日记、成果墙按钮无响应，字体等嵌套资源也失效）。
# 这里先把 aapt2 输出的 unsigned.apk 重打包为统一正斜杠路径，再追加 dex 与 native 库。
$normApk = "$out\unsigned-normalized.apk"
if (Test-Path $normApk) { Remove-Item $normApk -Force }
$zin = [System.IO.Compression.ZipFile]::OpenRead("$out\unsigned.apk")
$zout = [System.IO.Compression.ZipFile]::Open($normApk, 'Create')
try {
    foreach ($e in $zin.Entries) {
        $name = $e.FullName.Replace('\', '/')
        if (-not $name -or $name.EndsWith('/')) { continue }
        $level = if ($e.CompressedLength -eq $e.Length) { [System.IO.Compression.CompressionLevel]::NoCompression } else { [System.IO.Compression.CompressionLevel]::Optimal }
        $ne = $zout.CreateEntry($name, $level)
        $si = $e.Open(); $so = $ne.Open()
        try { $si.CopyTo($so) } finally { $so.Dispose(); $si.Dispose() }
    }
} finally {
    $zout.Dispose(); $zin.Dispose()
}
Remove-Item "$out\unsigned.apk" -Force
Move-Item $normApk "$out\unsigned.apk"
Assert-ApkAssets "$out\unsigned.apk"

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

Step '6/8 zipalign'
& "$bt\zipalign.exe" -f -P 16 4 "$out\unsigned.apk" "$out\aligned.apk"
Check $LASTEXITCODE 'zipalign'

Step '7/8 keystore'
# 固定签名密钥：缺失即报错，绝不自动生成新密钥。
# 新密钥的证书与历史版本不同，用户会覆盖安装失败（INSTALL_FAILED_UPDATE_INCOMPATIBLE）。
$propsFile = Join-Path $root 'keystore.properties'
if (-not (Test-Path $propsFile)) { throw "缺少 $propsFile，无法确定签名配置" }
$propMap = @{}
foreach ($line in Get-Content $propsFile -Encoding UTF8) {
    if ($line -match '^\s*([A-Za-z0-9_.]+)\s*=\s*(.*)$') { $propMap[$Matches[1]] = $Matches[2].Trim() }
}
$ksRel = $propMap['storeFile']
$ksAlias = $propMap['keyAlias']
$expectedSha = ($propMap['certSha256'] -replace '\s', '').ToUpper()
$storePass = if ($env:MENU_KEYSTORE_PASS) { $env:MENU_KEYSTORE_PASS } else { 'android' }
$keyPass = if ($env:MENU_KEY_PASS) { $env:MENU_KEY_PASS } else { $storePass }
$ks = if ($env:MENU_KEYSTORE) { $env:MENU_KEYSTORE } else { Join-Path $root $ksRel }
if (-not (Test-Path $ks)) {
    throw "找不到签名密钥 $ks 。这是发布版唯一签名身份，不能自动生成新密钥，请从备份恢复或用 MENU_KEYSTORE 指定。期望证书 SHA-256：$expectedSha"
}
$actualSha = (& "$jdk\bin\keytool.exe" -list -v -keystore $ks -storepass $storePass -alias $ksAlias 2>$null |
    Select-String -Pattern 'SHA256: ' | Select-Object -First 1).ToString()
$actualSha = (($actualSha -replace '.*SHA256:\s*', '') -replace '\s', '').ToUpper()
if ($actualSha -ne $expectedSha) {
    throw "签名密钥证书不一致，已中止：实际 $actualSha / 期望 $expectedSha 。用这个密钥签出的包无法覆盖安装历史版本。"
}
Write-Host "签名证书：$actualSha" -ForegroundColor Green

Step '8/8 apksigner'
if (Test-Path $apk) { Remove-Item $apk -Force }
& "$bt\apksigner.bat" sign --v1-signing-enabled false `
    --ks $ks --ks-pass "pass:$storePass" --key-pass "pass:$keyPass" `
    --ks-key-alias $ksAlias `
    --out $apk "$out\aligned.apk"
Check $LASTEXITCODE 'apksigner sign'
Assert-ApkAssets $apk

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
    & "$bt\zipalign.exe" -f -P 16 4 $tmp "$out\abi-$abi-aligned.apk"
    Check $LASTEXITCODE 'zipalign abi'
    & "$bt\apksigner.bat" sign --v1-signing-enabled false `
        --ks $ks --ks-pass "pass:$storePass" --key-pass "pass:$keyPass" `
        --ks-key-alias $ksAlias `
        --out "$root\$fileName" "$out\abi-$abi-aligned.apk"
    Check $LASTEXITCODE 'apksigner abi'
    Assert-ApkAssets "$root\$fileName"
    Get-Item "$root\$fileName" | Select-Object Name, Length | Format-Table -AutoSize
}
BuildAbiApk 'arm64-v8a' 'armeabi-v7a' 'menu-arm64.apk'
BuildAbiApk 'armeabi-v7a' 'arm64-v8a' 'menu-armv7.apk'

Step 'verify signature'
# 产物自检：三个 APK 的证书都必须是锁定的那一张
$allGood = $true
foreach ($f in @($apk, "$root\menu-arm64.apk", "$root\menu-armv7.apk")) {
    $line = (& "$bt\apksigner.bat" verify --print-certs $f 2>$null |
        Select-String -Pattern 'Signer #1 certificate SHA-256 digest:' | Select-Object -First 1).ToString()
    $got = (($line -replace '.*digest:\s*', '') -replace '[\s:]', '').ToUpper()
    if ($got -ne ($expectedSha -replace ':', '')) {
        Write-Host "签名不一致：$f -> $got" -ForegroundColor Red
        $allGood = $false
    } else {
        Write-Host "签名一致：$([System.IO.Path]::GetFileName($f))" -ForegroundColor Green
    }
}
if (-not $allGood) { throw 'APK 签名与锁定证书不一致，请勿发布' }

if ($substDrive) { & subst "$substDrive" /D 2>$null | Out-Null }

