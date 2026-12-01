[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$node=(Get-Command node.exe).Source
$locations=& $node (Join-Path $root 'scripts/release-paths.mjs')
if($LASTEXITCODE -ne 0){throw 'Cannot resolve release artifact paths.'}
$locations=$locations | ConvertFrom-Json
$release=$locations.portable
$output=$locations.installer
$makensis='C:\Program Files (x86)\NSIS\makensis.exe'
if(-not (Test-Path -LiteralPath $makensis -PathType Leaf)){throw 'Install NSIS 3 before building the setup executable.'}
& $node (Join-Path $root 'scripts/verify-portable-release.mjs') $release $locations.version
if($LASTEXITCODE -ne 0){throw 'Portable package verification failed.'}
New-Item -ItemType Directory -Path $output -Force|Out-Null
$version=$locations.version
$setup=Join-Path $output "Rayloom-Setup-$version.exe"
$buildDir=(New-Item -ItemType Directory -Force -Path (Join-Path $root 'build-history')).FullName
$uninstallUI=Join-Path $buildDir ('Rayloom-UninstallDialog-{0}.exe' -f [guid]::NewGuid().ToString('N'))
try{
  & $node (Join-Path $root 'scripts/compile-launcher.mjs') (Join-Path $root 'installer/UninstallDialog.cs') $uninstallUI '--uninstall-dialog'
  if($LASTEXITCODE -ne 0){throw 'Could not compile the uninstall dialog.'}
  & $makensis '/V2' '/WX' '/INPUTCHARSET' 'UTF8' "/DRELEASE_ROOT=$release" "/DSOURCE_ROOT=$root" "/DOUTFILE=$setup" "/DUNINSTALL_UI=$uninstallUI" "/DICONFILE=$(Join-Path $root 'public/brand/rayloom.ico')" (Join-Path $root 'installer/rayloom.nsi')
  if($LASTEXITCODE -ne 0){throw "NSIS build failed with code $LASTEXITCODE"}
}finally{
  if(Test-Path -LiteralPath $uninstallUI -PathType Leaf){Remove-Item -LiteralPath $uninstallUI}
}
$check=Start-Process -FilePath $setup -ArgumentList '/CHECKPACKAGE' -PassThru -WindowStyle Hidden
if(-not $check.WaitForExit(90000)){throw "Setup package check timed out (PID $($check.Id))."}
if($check.ExitCode -ne 0){throw "Setup package check failed with code $($check.ExitCode)."}
$checksum=(Get-FileHash -LiteralPath $setup -Algorithm SHA256).Hash.ToLowerInvariant()
[IO.File]::WriteAllText($setup+'.sha256',($checksum+' *'+[IO.Path]::GetFileName($setup)+"`n"),(New-Object Text.UTF8Encoding($false)))
Get-Item -LiteralPath $setup|Select-Object FullName,Length,LastWriteTime
