$ErrorActionPreference = 'Stop'
$lumenRoot = $PSScriptRoot
$lumenExecutable = Join-Path $lumenRoot 'node_modules\electron\dist\electron.exe'
if (-not (Test-Path -LiteralPath $lumenExecutable)) { throw 'Run npm ci and npx install-electron before launching Rayloom.' }
Start-Process -FilePath $lumenExecutable -ArgumentList ('"' + $lumenRoot + '"') -WorkingDirectory $lumenRoot -WindowStyle Normal
