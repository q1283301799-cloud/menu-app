# v3.139: one-shot release staging/verification/upload helper.
# Usage (after build.ps1 and desktop `npm run dist`, and after committing):
#   pwsh -NoProfile -File scripts/release.ps1 -Version 3.139 -SkipUpload
#   pwsh -NoProfile -File scripts/release.ps1 -Version 3.139
param(
  [Parameter(Mandatory=$true)][string]$Version,
  [switch]$SkipUpload
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$env:PATH = 'C:\Windows\System32;C:\Windows;C:\Windows\System32\WindowsPowerShell\v1.0;' + $env:PATH
$git = 'C:\Program Files\Git\cmd\git.exe'
$gh = 'C:\Program Files\GitHub CLI\gh.exe'
$repo = 'q1283301799-cloud/menu-app'
Set-Location $root

$code = [int]($Version.Split('.')[1])
Write-Host "[1/6] source checks"
python scripts\ci_check.py
if ($LASTEXITCODE -ne 0) { throw 'ci_check failed' }
python scripts\code_audit.py --check
if ($LASTEXITCODE -ne 0) { throw 'code_audit failed' }
node tests\v3139-platform-test.mjs
if ($LASTEXITCODE -ne 0) { throw 'platform contract failed' }

Write-Host "[2/6] APK checks"
node tests\verify-apk-raw-assets.mjs android\menu.apk android\menu-arm64.apk android\menu-armv7.apk
if ($LASTEXITCODE -ne 0) { throw 'APK raw asset check failed' }
$zipalign = Join-Path $root 'android\tools\bt_tmp\android-14\zipalign.exe'
if (Test-Path $zipalign) {
  & $zipalign -c -P 16 4 android\menu.apk | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'APK 16KB zipalign check failed' }
}

Write-Host "[3/6] stage artifacts"
$stage = Join-Path (Split-Path -Parent $root) ("_upload" + $Version.Replace('.',''))
New-Item -ItemType Directory -Force -Path $stage | Out-Null
$exe = "MenuApp-$Version.0-portable-x64.exe"
$copies = @(
  @('android\menu.apk', 'menu-universal.apk'),
  @('android\menu-arm64.apk', 'menu-arm64.apk'),
  @('android\menu-armv7.apk', 'menu-armv7.apk'),
  @("dist-desktop\$exe", $exe)
)
foreach ($pair in $copies) {
  $src = Join-Path $root $pair[0]
  if (-not (Test-Path $src)) { throw "missing artifact: $src" }
  Copy-Item -Force $src (Join-Path $stage $pair[1])
}

Write-Host "[4/6] source archive"
$zip = Join-Path $stage "menu-app-v$Version-source.zip"
if (Test-Path $zip) { Remove-Item -Force $zip }
& $git -c core.quotepath=false archive --format=zip --prefix="menu-app-v$Version/" -o $zip HEAD
if ($LASTEXITCODE -ne 0) { throw 'git archive failed' }

Write-Host "[5/6] SHA-256"
$assets = @('menu-universal.apk','menu-arm64.apk','menu-armv7.apk',$exe,"menu-app-v$Version-source.zip")
$lines = foreach ($name in $assets) {
  $h = (Get-FileHash -Algorithm SHA256 (Join-Path $stage $name)).Hash.ToLowerInvariant()
  "$h  $name"
}
$sums = Join-Path $stage 'SHA256SUMS.txt'
[IO.File]::WriteAllText($sums, (($lines -join "`n") + "`n"), [Text.UTF8Encoding]::new($false))
$lines | ForEach-Object { Write-Host $_ }

Write-Host "[6/6] github release"
if ($SkipUpload) { Write-Host "staged at $stage (upload skipped)"; return }
$tag = "v$Version"
& $gh release view $tag --repo $repo *> $null
if ($LASTEXITCODE -ne 0) {
  & $gh release create $tag --repo $repo --title "MenuApp v$Version" --notes-file (Join-Path $stage 'release-notes.md')
  if ($LASTEXITCODE -ne 0) { throw 'gh release create failed' }
}
$upload = @($assets + 'SHA256SUMS.txt') | ForEach-Object { Join-Path $stage $_ }
& $gh release upload $tag @upload --repo $repo --clobber
if ($LASTEXITCODE -ne 0) { throw 'gh release upload failed' }
Write-Host "release uploaded: https://github.com/$repo/releases/tag/$tag"