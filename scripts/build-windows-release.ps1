[CmdletBinding()]
param(
  [string]$Distribution='artifacts/distribution',
  [ValidateSet('All','Prepare','Tls','Core','Plugins','Package')][string]$Phase='All'
)
$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).ProviderPath

function Invoke-Step([string]$Program,[string[]]$Arguments){
  & $Program @Arguments
  if ($LASTEXITCODE -ne 0){throw "$Program exited with code $LASTEXITCODE"}
}

Push-Location -LiteralPath $root
try {
  if ($root -match '[^\x20-\x7e]'){throw 'Use an ASCII checkout path for Qt and jom.'}
  $vswhere=Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
  $visualStudio=& $vswhere -latest -products '*' -version '[17.0,18.0)' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
  if (!$visualStudio){throw 'Visual Studio 2022 with the C++ x64 workload is required.'}
  $env:RAYLOOM_VS_ROOT=$visualStudio.Trim()
  $redist=Join-Path $env:RAYLOOM_VS_ROOT 'VC\Redist\MSVC'
  $sources=Get-Content -Raw docs/sources.lock.json | ConvertFrom-Json
  $locked=$sources.windowsCrt.directory
  if (!(Test-Path -LiteralPath (Join-Path $redist $locked))){throw "The pinned VC runtime is missing from $redist ($locked)."}
  $env:RAYLOOM_VC_REDIST=$redist
  if (!$env:SOURCE_DATE_EPOCH) {
    $env:SOURCE_DATE_EPOCH=Invoke-Step node @('-p',"Date.parse(require('./docs/sources.lock.json').snapshotDate) / 1000")
    if ($env:SOURCE_DATE_EPOCH -notmatch '^\d+$') { throw 'The source snapshot date is invalid.' }
  }
  if ($Phase -in @('All','Prepare')) {
    Invoke-Step npm.cmd @('ci')
    Invoke-Step node @('node_modules/electron/install.js')
    if (!(Test-Path -LiteralPath 'node_modules/electron/dist/electron.exe' -PathType Leaf)) { throw 'The packaged Electron binary is missing.' }
    Invoke-Step node @('scripts/bootstrap.mjs')
  }
  if ($Phase -eq 'Tls') {
    Invoke-Step $env:ComSpec @('/d','/c','scripts\build-core.cmd --tls-only')
  }
  if ($Phase -in @('All','Core')) {
    if (!(Test-Path -LiteralPath 'core/qt/resources.qrc' -PathType Leaf)) { throw 'Missing tracked Qt resource: core/qt/resources.qrc' }
    Invoke-Step $env:ComSpec @('/d','/c','scripts\build-netfx-import.cmd')
    Invoke-Step $env:ComSpec @('/d','/c','scripts\build-core.cmd')
  }
  if ($Phase -in @('All','Plugins')) {
    Invoke-Step $env:ComSpec @('/d','/c','scripts\build-effects.cmd')
    foreach ($plugin in 'e131','hardware-sync','http-hook','scheduler','skin','visual-map'){
      Invoke-Step $env:ComSpec @('/d','/c',"scripts\build-plugin.cmd $plugin")
    }
    & ./scripts/build-launcher.ps1
  }
  if ($Phase -in @('All','Package')) {
    Invoke-Step npm.cmd @('run','build:portable')
    Invoke-Step npm.cmd @('run','test:portable')
    & ./scripts/build-installer.ps1
    Invoke-Step npm.cmd @('run','test:setup-payload')
    $paths=(& node scripts/release-paths.mjs | ConvertFrom-Json)
    $destination=(New-Item -ItemType Directory -Force -Path $Distribution).FullName
    $setup=Join-Path $paths.installer "Rayloom-Setup-$($paths.version).exe"
    Copy-Item -LiteralPath $setup,($setup+'.sha256') -Destination $destination
    $portable=Join-Path $destination "Rayloom-$($paths.version)-Windows-x64-portable.zip"
    Compress-Archive -LiteralPath $paths.portable -DestinationPath $portable -Force
    $source=(& node scripts/export-public-source.mjs | ConvertFrom-Json).output
    if ($LASTEXITCODE -ne 0 -or !$source){throw 'Corresponding source export failed.'}
    $archive=Join-Path $destination "Rayloom-$($paths.version)-src.zip"
    Compress-Archive -LiteralPath $source -DestinationPath $archive -Force
    foreach ($file in $portable,$archive){
      $hash=(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
      [IO.File]::WriteAllText($file+'.sha256',"$hash *$([IO.Path]::GetFileName($file))"+[char]10)
    }
  }
} finally {
  Pop-Location
}
