$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$repo = Resolve-Path (Join-Path $here '..\..')
$assets = if ($env:APP_ASSETS) { $env:APP_ASSETS } else { Join-Path $repo 'android\app\assets' }
$node = if ($env:NODE_EXE) { $env:NODE_EXE } else { 'node' }
$python = if ($env:PYTHON_EXE) { $env:PYTHON_EXE } else { 'python' }
$edge = if ($env:EDGE_EXE) { $env:EDGE_EXE } else { 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' }
$port = if ($env:CDP_PORT) { [int]$env:CDP_PORT } else { 9532 }
$httpPort = if ($env:HTTP_PORT) { [int]$env:HTTP_PORT } else { 18765 }
$artifacts = Join-Path $here 'artifacts'
New-Item -ItemType Directory -Force $artifacts | Out-Null

if (-not (Test-Path $assets)) { throw "App assets not found: $assets" }
if (-not (Test-Path $edge)) { throw "Edge not found: $edge" }

$server = Start-Process -FilePath $python -ArgumentList @('-m','http.server',"$httpPort",'--bind','127.0.0.1','--directory',$assets) -WindowStyle Hidden -PassThru
$userData = Join-Path $env:TEMP ("menu-sim-edge-" + [guid]::NewGuid().ToString('N'))
$browser = Start-Process -FilePath $edge -ArgumentList @('--headless=new','--disable-gpu','--hide-scrollbars','--no-first-run','--no-default-browser-check','--disable-extensions',"--remote-debugging-port=$port","--user-data-dir=$userData",'--window-size=390,844','about:blank') -PassThru
try {
  Start-Sleep -Seconds 3
  & $node (Join-Path $here 'sim-test.mjs') $port "http://127.0.0.1:$httpPort" $artifacts
  if ($LASTEXITCODE -ne 0) { throw "Simulated device test failed with exit code $LASTEXITCODE" }
  & $node (Join-Path $here 'bugfix-regression.mjs') $port "http://127.0.0.1:$httpPort"
  if ($LASTEXITCODE -ne 0) { throw "Bugfix regression test failed with exit code $LASTEXITCODE" }
  & $node (Join-Path $here 'stress-test.mjs') $port "http://127.0.0.1:$httpPort" $artifacts
  if ($LASTEXITCODE -ne 0) { throw "Stress test failed with exit code $LASTEXITCODE" }
  & $node (Join-Path $here 'migration-test.mjs') $port "http://127.0.0.1:$httpPort" $artifacts
  if ($LASTEXITCODE -ne 0) { throw "Migration test failed with exit code $LASTEXITCODE" }
} finally {
  try { Stop-Process -Id $browser.Id -Force -ErrorAction SilentlyContinue } catch {}
  try { Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue } catch {}
}
