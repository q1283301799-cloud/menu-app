# Menu App v3.150 - Windows EXE code signing script
# Usage:
#   pwsh -NoProfile -File scripts/sign_windows_exe.ps1 -ExePath <exe> -PfxPath <pfx> -PfxPassword <pwd>
#   pwsh -NoProfile -File scripts/sign_windows_exe.ps1 -ExePath <exe> -CreateSelfSigned
# Note: Self-signed certificate is only for local fingerprint verification; it does NOT make SmartScreen trust the EXE.
#       See docs/CODE-SIGNING.md for details.
param(
  [Parameter(Mandatory = $true)][string]$ExePath,
  [string]$Subject = 'CN=MenuApp Local Build (q1283301799-cloud), O=MenuApp',
  [string]$PfxPath = '',
  [string]$PfxPassword = '',
  [string]$PfxOut = '',
  [switch]$CreateSelfSigned,
  [string]$PublicCertOut = ''
)

$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $ExePath)) { throw "EXE not found: $ExePath" }
$ExePath = (Resolve-Path -LiteralPath $ExePath).Path
$repoRoot = Split-Path -Parent $PSScriptRoot
if (-not $PublicCertOut) { $PublicCertOut = Join-Path $repoRoot 'docs\menuapp-codesign-public.cer' }

$cert = $null
if ($PfxPath) {
  if (-not (Test-Path -LiteralPath $PfxPath)) { throw "PFX not found: $PfxPath" }
  $cert = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new($PfxPath, $PfxPassword)
} else {
  $cert = Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert -ErrorAction SilentlyContinue |
    Where-Object { $_.Subject -eq $Subject } |
    Sort-Object NotAfter -Descending |
    Select-Object -First 1
}

if (-not $cert -and $CreateSelfSigned) {
  Write-Host '[sign] No code-signing certificate found; generating a local self-signed certificate with .NET...'
  $rsa = [System.Security.Cryptography.RSA]::Create(2048)
  $req = [System.Security.Cryptography.X509Certificates.CertificateRequest]::new(
    $Subject, $rsa,
    [System.Security.Cryptography.HashAlgorithmName]::SHA256,
    [System.Security.Cryptography.RSASignaturePadding]::Pkcs1)
  $req.CertificateExtensions.Add([System.Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new($false, $false, 0, $false))
  $req.CertificateExtensions.Add([System.Security.Cryptography.X509Certificates.X509KeyUsageExtension]::new(
    [System.Security.Cryptography.X509Certificates.X509KeyUsageFlags]::DigitalSignature, $true))
  $oids = [System.Security.Cryptography.OidCollection]::new()
  $oids.Add([System.Security.Cryptography.Oid]::new('1.3.6.1.5.5.7.3.3')) | Out-Null
  $req.CertificateExtensions.Add([System.Security.Cryptography.X509Certificates.X509EnhancedKeyUsageExtension]::new($oids, $false))
  $cert = $req.CreateSelfSigned([DateTimeOffset]::Now.AddDays(-1), [DateTimeOffset]::Now.AddYears(3))
  if ($PfxOut) {
    $pwd = if ($PfxPassword) { $PfxPassword } else { 'MenuAppSign2026' }
    [IO.File]::WriteAllBytes($PfxOut, $cert.Export([System.Security.Cryptography.X509Certificates.X509ContentType]::Pfx, $pwd))
    Write-Host "[sign] PFX saved (local only, never commit): $PfxOut"
  }
}
if (-not $cert) {
  throw "No code-signing certificate found for '$Subject'. Pass -PfxPath/-PfxPassword for a commercial certificate, or -CreateSelfSigned for a local self-signed certificate."
}

Write-Host "[sign] Using certificate: $($cert.Subject)"
Write-Host "[sign] Thumbprint (SHA1): $($cert.Thumbprint)"

try {
  $sig = Set-AuthenticodeSignature -LiteralPath $ExePath -Certificate $cert -HashAlgorithm SHA256 -TimestampServer 'http://timestamp.digicert.com' -ErrorAction Stop
} catch {
  Write-Host "[sign] Timestamp server unavailable ($($_.Exception.Message)); signing without timestamp."
  $sig = Set-AuthenticodeSignature -LiteralPath $ExePath -Certificate $cert -HashAlgorithm SHA256 -ErrorAction Stop
}
if (-not $sig -or -not $sig.SignerCertificate) { throw 'Set-AuthenticodeSignature failed: no signer certificate attached.' }

$pubDir = Split-Path -Parent $PublicCertOut
if (-not (Test-Path -LiteralPath $pubDir)) { New-Item -ItemType Directory -Force -Path $pubDir | Out-Null }
[IO.File]::WriteAllBytes($PublicCertOut, $cert.Export([System.Security.Cryptography.X509Certificates.X509ContentType]::Cert))

$verify = Get-AuthenticodeSignature -LiteralPath $ExePath
$sha256 = (Get-FileHash -LiteralPath $ExePath -Algorithm SHA256).Hash
$certSha256 = (Get-FileHash -LiteralPath $PublicCertOut -Algorithm SHA256).Hash
Write-Host "[sign] Signature status: $($verify.Status) ($($verify.StatusMessage))"
Write-Host "[sign] Signer subject: $($verify.SignerCertificate.Subject)"
Write-Host "[sign] Signer thumbprint: $($verify.SignerCertificate.Thumbprint)"
Write-Host "[sign] EXE SHA-256: $sha256"
Write-Host "[sign] Public cert saved: $PublicCertOut"
Write-Host "[sign] Public cert SHA-256: $certSha256"
Write-Host '[sign] NOTE: a self-signed certificate is NOT trusted by Windows SmartScreen/other PCs; see docs/CODE-SIGNING.md.'
if ($verify.SignerCertificate.Thumbprint -ne $cert.Thumbprint) { throw 'Signature verification failed: signer thumbprint mismatch.' }
exit 0