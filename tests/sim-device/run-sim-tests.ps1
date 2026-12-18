$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$repo = Resolve-Path (Join-Path $here '..\..')
$assets = if ($env:APP_ASSETS) { $env:APP_ASSETS } else { Join-Path $repo 'android\app\assets' }
$node = if ($env:NODE_EXE) { $env:NODE_EXE } else { 'node' }
$python = if ($env:PYTHON_EXE) { $env:PYTHON_EXE } else { 'python' }
$edge = if ($env:BROWSER_EXE) { $env:BROWSER_EXE } elseif ($env:EDGE_EXE) { $env:EDGE_EXE } else { 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' }

if (-not (Test-Path $assets)) { throw "App assets not found: $assets" }
if (-not (Test-Path $edge)) { throw "Browser not found: $edge" }

$env:APP_ASSETS = $assets
$env:BROWSER_EXE = $edge
$env:PYTHON_EXE = $python
& $node (Join-Path $repo 'tests\run-headless-tests.mjs')
if ($LASTEXITCODE -ne 0) { throw "Headless test suite failed with exit code $LASTEXITCODE" }