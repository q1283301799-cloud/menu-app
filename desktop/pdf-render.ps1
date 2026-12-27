param(
  [Parameter(Mandatory=$true)][string]$PdfPath,
  [Parameter(Mandatory=$true)][string]$OutDir,
  [int]$MaxPages = 1000,
  [int]$MaxWidth = 1600,
  [int]$MaxHeight = 3200
)
# v3.171 桌面端 PDF 图片化：使用 Windows 10/11 内置 Windows.Data.Pdf（PDFium 同源能力）逐页渲染为 JPEG。
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }
Add-Type -AssemblyName System.Runtime.WindowsRuntime
Add-Type -AssemblyName System.Drawing
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime]
$null = [Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType=WindowsRuntime]
$null = [Windows.Data.Pdf.PdfPageRenderOptions, Windows.Data.Pdf, ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapEncoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType=WindowsRuntime]

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
function Await($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  return $netTask.Result
}
$asTaskAction = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction'
})[0]
function AwaitAction($WinRtAction) {
  $netTask = $asTaskAction.Invoke($null, @($WinRtAction))
  $netTask.Wait(-1) | Out-Null
}
function Write-Placeholder([string]$path, [int]$pageNo) {
  $bmp = New-Object System.Drawing.Bitmap 1000, 1400
  try {
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    try {
      $g.Clear([System.Drawing.Color]::White)
      $font = New-Object System.Drawing.Font 'Microsoft YaHei', 32
      try {
        $g.DrawString(("第 {0} 页渲染失败" -f $pageNo), $font, [System.Drawing.Brushes]::Gray, 90, 620)
        $g.DrawString('可尝试重新导入 PDF', $font, [System.Drawing.Brushes]::Gray, 90, 700)
      } finally { $font.Dispose() }
    } finally { $g.Dispose() }
    $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Jpeg)
  } finally { $bmp.Dispose() }
}

try {
  $out = [System.IO.Directory]::CreateDirectory($OutDir).FullName
  $fullPdf = [System.IO.Path]::GetFullPath($PdfPath)
  $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($fullPdf)) ([Windows.Storage.StorageFile])
  $pdf = Await ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])
  $total = [Math]::Min([int]$pdf.PageCount, $MaxPages)
  if ($total -le 0) { throw 'PDF has no pages' }
  $failed = 0
  for ($i = 0; $i -lt $total; $i++) {
    $pagePath = Join-Path $out ("page_{0:D4}.jpg" -f ($i + 1))
    try {
      $page = $pdf.GetPage($i)
      try {
        $w = [double]$page.Size.Width
        $h = [double]$page.Size.Height
        if ($w -le 0 -or $h -le 0) { throw 'invalid page size' }
        $scale = [Math]::Min(1.0, [double]$MaxWidth / $w)
        if (($h * $scale) -gt [double]$MaxHeight) { $scale = [double]$MaxHeight / $h }
        $opts = New-Object Windows.Data.Pdf.PdfPageRenderOptions
        $opts.DestinationWidth = [uint32][Math]::Max(1, [Math]::Round($w * $scale))
        $opts.DestinationHeight = [uint32][Math]::Max(1, [Math]::Round($h * $scale))
        $mem = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
        try {
          AwaitAction ($page.RenderToStreamAsync($mem, $opts))
          $mem.Seek(0)
          $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($mem)) ([Windows.Graphics.Imaging.BitmapDecoder])
          $bmp = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
          try {
            $outMem = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
            try {
              $encoder = Await ([Windows.Graphics.Imaging.BitmapEncoder]::CreateAsync([Windows.Graphics.Imaging.BitmapEncoder]::JpegEncoderId, $outMem)) ([Windows.Graphics.Imaging.BitmapEncoder])
              $encoder.SetSoftwareBitmap($bmp)
              AwaitAction ($encoder.FlushAsync())
              $outMem.Seek(0)
              $netIn = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($outMem)
              $fs = [System.IO.File]::Create($pagePath)
              try { $netIn.CopyTo($fs) } finally { $fs.Dispose(); $netIn.Dispose() }
            } finally { try { $outMem.Dispose() } catch { } }
          } finally { try { $bmp.Dispose() } catch { } }
        } finally { try { $mem.Dispose() } catch { } }
      } finally { try { $page.Dispose() } catch { } }
    } catch {
      $failed++
      try { Write-Placeholder $pagePath ($i + 1) } catch { }
    }
    [Console]::Out.WriteLine("PAGE $($i + 1) $total")
  }
  [Console]::Out.WriteLine("DONE $total $failed")
  exit 0
} catch {
  [Console]::Error.WriteLine('ERROR ' + $_.Exception.Message)
  exit 1
}
