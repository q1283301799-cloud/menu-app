param(
    [string]$ToolsRoot = "",
    [switch]$SkipApk
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$src = Join-Path $root 'android'
$release = Join-Path $root 'release'
$results = New-Object System.Collections.ArrayList
function Add-Result($name, $ok, $detail){
    [void]$results.Add([pscustomobject]@{ Check=$name; Result=($(if($ok){'PASS'}else{'FAIL'})); Detail=$detail })
}
function Read-Text($path){ return [System.IO.File]::ReadAllText($path, [System.Text.Encoding]::UTF8) }

$manifest = Read-Text (Join-Path $src 'app\AndroidManifest.xml')
$buildPs1 = Read-Text (Join-Path $src 'build.ps1')
$index = Read-Text (Join-Path $src 'app\assets\index.html')
$mVer = [regex]::Match($manifest, 'android:versionName="([^"]+)"').Groups[1].Value
$mCode = [regex]::Match($manifest, 'android:versionCode="([^"]+)"').Groups[1].Value
$bVer = [regex]::Match($buildPs1, '--version-name\s+([0-9.]+)').Groups[1].Value
$bCode = [regex]::Match($buildPs1, '--version-code\s+(\d+)').Groups[1].Value
$fVer = [regex]::Match($index, "APP_VERSION_FALLBACK\s*=\s*'([^']+)'").Groups[1].Value
$changelog = Read-Text (Join-Path $root 'CHANGELOG.md')
$cVer = [regex]::Match($changelog, '(?m)^##\s*v([0-9.]+)').Groups[1].Value

Add-Result 'Manifest/Build version' ($mVer -eq $bVer) "$mVer / $bVer"
Add-Result 'Manifest/Build code' ($mCode -eq $bCode) "$mCode / $bCode"
Add-Result 'App fallback version' ($fVer -eq $mVer) "$fVer / $mVer"
Add-Result 'CHANGELOG latest' ($cVer -eq $mVer) "$cVer / $mVer"

# JS syntax
$node = Get-Command node -ErrorAction SilentlyContinue
if($node){
    $scripts = [regex]::Matches($index, '(?s)<script>(.*?)</script>') | ForEach-Object { $_.Groups[1].Value }
    $i = 0
    $tmp = Join-Path ([System.IO.Path]::GetTempPath()) ('menu-selfcheck-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $tmp | Out-Null
    $allOk = $true
    foreach($s in $scripts){
        $p = Join-Path $tmp ("inline-$i.js"); [System.IO.File]::WriteAllText($p, $s, (New-Object System.Text.UTF8Encoding($false)))
        & $node --check $p 2>$null
        if($LASTEXITCODE -ne 0){ $allOk = $false }
        $i++
    }
    foreach($js in @('menu-modules.js','potato-game.js')){
        $p = Join-Path $src "app\assets\js\$js"
        if(Test-Path $p){ & $node --check $p 2>$null; if($LASTEXITCODE -ne 0){ $allOk = $false } }
        else { $allOk = $false }
    }
    Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
    Add-Result 'JS syntax' $allOk "inline=$i + 2 modules"
}else{
    Add-Result 'JS syntax' $true 'node not found, skipped'
}

# Asset slim audit
$assets = Join-Path $src 'app\assets'
$vendor = Test-Path (Join-Path $assets 'vendor')
$fonts = @(Get-ChildItem (Join-Path $assets 'fonts') -File -ErrorAction SilentlyContinue | Where-Object { $_.Extension -in '.woff2','.ttf','.otf' })
$heavy = @(Get-ChildItem $assets -Recurse -File | Where-Object { $_.Length -gt 2MB })
Add-Result 'No vendor assets' (-not $vendor) 'vendor/ absent'
Add-Result 'Bundled font count <= 2' ($fonts.Count -le 2) ($fonts.Count.ToString() + ' font files')
Add-Result 'No asset > 2MB' ($heavy.Count -eq 0) (($heavy | ForEach-Object { $_.Name }) -join ', ')

if(-not $SkipApk){
    $apks = @(Get-ChildItem $release -Filter 'menu-v*-arm64.apk' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending)
    if($apks.Count -eq 0){
        Add-Result 'APK present' $false 'no arm64 APK'
    }else{
        $apk = $apks[0]
        $apkPath = if($apk -is [System.IO.FileInfo]){ $apk.FullName } else { Join-Path $release ([string]$apk) }
        $apkName = Split-Path -Leaf $apkPath
        Add-Result 'APK present' $true $apkName
        $apkSize = (Get-Item $apkPath).Length
        Add-Result 'APK <= 10MB' ($apkSize -le 10MB) ("{0:N0} bytes" -f $apkSize)
        $sums = Join-Path $release 'SHA256SUMS.txt'
        if(Test-Path $sums){
            $hash = (Get-FileHash $apkPath -Algorithm SHA256).Hash.ToLower()
            $sumText = Read-Text $sums
            Add-Result 'SHA256 listed' ($sumText.ToLower().Contains($hash)) $hash.Substring(0,16)
        }else{ Add-Result 'SHA256 listed' $false 'SHA256SUMS.txt missing' }
        if($ToolsRoot -and (Test-Path (Join-Path $ToolsRoot 'jdk_tmp'))){
            $jdk = Join-Path $ToolsRoot 'jdk_tmp\jdk-17.0.2'
            $bt = Get-ChildItem (Join-Path $ToolsRoot 'bt_tmp') -Directory -ErrorAction SilentlyContinue | Select-Object -First 1
            if($bt -and (Test-Path (Join-Path $bt.FullName 'apksigner.bat'))){
                $oldJava = $env:JAVA_HOME; $oldPath = $env:Path
                $env:JAVA_HOME = $jdk; $env:Path = (Join-Path $jdk 'bin') + ';' + $env:Path
                & (Join-Path $bt.FullName 'apksigner.bat') verify $apkPath 2>$null
                $okSign = ($LASTEXITCODE -eq 0)
                $env:JAVA_HOME = $oldJava; $env:Path = $oldPath
                Add-Result 'APK signature' $okSign 'apksigner verify'
            }else{ Add-Result 'APK signature' $true 'apksigner not found, skipped' }
        }else{ Add-Result 'APK signature' $true 'ToolsRoot not set, skipped' }
    }
}

$results | Format-Table -AutoSize | Out-String -Width 180
if($results.Result -contains 'FAIL'){ exit 1 }
Write-Host 'SELF-CHECK PASS'
