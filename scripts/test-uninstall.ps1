# SPDX-License-Identifier: GPL-2.0-or-later
[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][string]$Release,
  [Parameter(Mandatory=$true)][string]$Evidence
)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Drawing,WindowsBase
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class RayloomTestWindow {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr window, uint message, IntPtr wparam, IntPtr lparam);
}
'@
$repo=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).ProviderPath
$Release=(Resolve-Path -LiteralPath $Release).ProviderPath
$Evidence=(New-Item -ItemType Directory -Force -Path $Evidence).FullName
$scratch=(New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ('rayloom-native-uninstall-'+[guid]::NewGuid().ToString('N')))).FullName
$install=(New-Item -ItemType Directory -Path (Join-Path $scratch 'Application')).FullName
$data=Join-Path $scratch 'User profile'
$nativeUI=Join-Path $scratch 'UninstallDialog.exe'
$generator=Join-Path $install 'Generate-uninstaller.exe'
$uninstaller=Join-Path $install 'Uninstall.exe'
$settings=Join-Path $data 'app-settings.json'
$runtime=Join-Path $data 'runtime.json'
$report=[ordered]@{Version='';Language='';Checks=@();Passed=$false}
$nsis='C:\Program Files (x86)\NSIS\makensis.exe'
$nativeBuildArgs=@('/V2','/INPUTCHARSET','UTF8','/DUNINSTALL_FIXTURE',"/DRELEASE_ROOT=$Release","/DSOURCE_ROOT=$repo",
  "/DOUTFILE=$generator","/DUNINSTALL_UI=$nativeUI","/DICONFILE=$(Join-Path $repo 'public/brand/rayloom.ico')",
  (Join-Path $repo 'installer/rayloom.nsi'))
$utf8=[Text.UTF8Encoding]::new($false)
$env:TEMP=$scratch
$env:TMP=$scratch

function Wait-Until($description,[scriptblock]$condition){
  $deadline=[DateTime]::UtcNow.AddSeconds(25)
  do {
    $value=& $condition
    if($value){return $value}
    Start-Sleep -Milliseconds 100
  } while([DateTime]::UtcNow -lt $deadline)
  throw "Timed out waiting for $description"
}
function Get-Dialog {
  $prefix=$scratch+[IO.Path]::DirectorySeparatorChar
  foreach($candidate in Get-Process -Name UninstallDialog -ErrorAction SilentlyContinue){
    if(!$candidate.Path -or !$candidate.Path.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase)){continue}
    $handle=$candidate.MainWindowHandle
    if($handle -eq [IntPtr]::Zero){continue}
    return [Windows.Automation.AutomationElement]::FromHandle($handle)
  }
}
function Find-Control($window,[string[]]$names){
  foreach($name in $names){
    $condition=[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::NameProperty,$name)
    $found=$window.FindFirst([Windows.Automation.TreeScope]::Descendants,$condition)
    if($found){return $found}
  }
}
function Click-Control($window,[string[]]$names){
  $control=Find-Control $window $names
  if(!$control){throw ('Missing dialog control '+($names -join '/'))}
  $handle=[IntPtr]$control.Current.NativeWindowHandle
  if($handle -eq [IntPtr]::Zero){throw 'The button has no native handle.'}
  $null=[RayloomTestWindow]::SetForegroundWindow([IntPtr]$window.Current.NativeWindowHandle)
  if(![RayloomTestWindow]::PostMessage($handle,0xF5,[IntPtr]::Zero,[IntPtr]::Zero)){throw 'Could not click the button.'}
}
function Report-Check($message){
  $report.Checks+=@($message)
  Write-Output "PASS $message"
}
function Open-Dialog {
  $null=Start-Process -FilePath $uninstaller -WorkingDirectory $scratch -PassThru
  Wait-Until 'the native uninstall dialog' { Get-Dialog }
}
function Save-Dialog($window,[string]$path){
  $rect=$window.Current.BoundingRectangle
  $bitmap=[Drawing.Bitmap]::new([int]$rect.Width,[int]$rect.Height)
  $graphics=[Drawing.Graphics]::FromImage($bitmap)
  try {
    $graphics.CopyFromScreen([int]$rect.Left,[int]$rect.Top,0,0,$bitmap.Size)
    $bitmap.Save($path,[Drawing.Imaging.ImageFormat]::Png)
  } finally { $graphics.Dispose(); $bitmap.Dispose() }
}

try {
  Push-Location -LiteralPath $repo
  try {
    & node scripts/compile-launcher.mjs installer/UninstallDialog.cs $nativeUI '--uninstall-dialog'
    if($LASTEXITCODE -ne 0){throw 'Could not compile the uninstall dialog.'}
    & node --input-type=module --eval "import {installRelease} from './shared/install-release.mjs';const [packageDir,installDir,dataDir]=process.argv.slice(1);installRelease({packageDir,installDir,dataDir});" $Release $install $data
    if($LASTEXITCODE -ne 0){throw 'Could not install the verified fixture.'}
    & $nsis @nativeBuildArgs
    if($LASTEXITCODE -ne 0){throw 'Could not compile the uninstaller fixture.'}
  } finally { Pop-Location }
  $launch=Start-Process -FilePath $generator -PassThru -WindowStyle Hidden
  if(!$launch.WaitForExit(12000) -or $launch.ExitCode -ne 0 -or !(Test-Path -LiteralPath $uninstaller)){throw 'Could not generate the native uninstaller.'}
  Remove-Item -LiteralPath $generator
  $manifest=Join-Path $install 'current\release.json'
  $report.Version=(Get-Content -Raw -LiteralPath $manifest | ConvertFrom-Json).version
  $before=(Get-FileHash -LiteralPath $manifest).Hash
  $profile=Join-Path $data 'scene.json'
  [IO.File]::WriteAllText($profile,'{"scene":"acceptance"}',$utf8)
  [IO.File]::WriteAllText($settings,'{"autoStart":false,"elevatedStartup":false}',$utf8)
  [IO.File]::WriteAllText((Join-Path $install 'current\electron\debug.log'),'legacy Crashpad log',$utf8)

  $dialog=Open-Dialog
  $report.Language=if($dialog.Current.Name -eq 'Удаление Rayloom'){'ru'}else{'en'}
  if(!(Find-Control $dialog @('Удалить Rayloom?','Uninstall Rayloom?')) -or !(Find-Control $dialog @('Да','Yes'))){throw 'The confirmation content is not readable.'}
  Save-Dialog $dialog (Join-Path $Evidence 'uninstall.png')
  Click-Control $dialog @('Нет','No')
  $null=Wait-Until 'confirmation to close on No' { !(Get-Dialog) }
  if((Get-FileHash -LiteralPath $manifest).Hash -ne $before -or !(Test-Path -LiteralPath $uninstaller)){throw 'Cancellation changed the installation.'}
  Report-Check 'No closes the native dialog and keeps the installation'

  [IO.File]::WriteAllText($runtime,'{"pid":'+$PID+'}',$utf8)
  $dialog=Open-Dialog
  Click-Control $dialog @('Да','Yes')
  $busy=Wait-Until 'localized failure for a running engine' {
    $window=Get-Dialog
    if($window -and (Find-Control $window @('Не удалось удалить Rayloom','Could not uninstall Rayloom'))){$window}
  }
  if(!(Find-Control $busy @('Закройте Rayloom и фоновый движок, затем запустите удаление снова.',
    'Quit Rayloom and its background engine, then try again.'))){throw 'The busy message is missing or unlocalized.'}
  Click-Control $busy @('OK')
  $null=Wait-Until 'the failure message to close' { !(Get-Dialog) }
  if((Get-FileHash -LiteralPath $manifest).Hash -ne $before){throw 'A running engine did not protect the installation.'}
  Remove-Item -LiteralPath $runtime
  Report-Check 'A running engine is reported in the branded dialog and the application files are kept'

  $dialog=Open-Dialog
  Click-Control $dialog @('Да','Yes')
  $null=Wait-Until 'the application to be removed' { !(Test-Path -LiteralPath $install) }
  if([IO.File]::ReadAllText($profile) -ne '{"scene":"acceptance"}' -or !(Test-Path -LiteralPath (Join-Path $data '.rayloom-profile.json'))){throw 'Uninstall did not preserve the profile.'}
  Report-Check 'Yes removes the application with a legacy debug.log and preserves the profile'
  $report.Passed=$true
} finally {
  $dialog=Get-Dialog
  if($dialog){
    $close=Find-Control $dialog @('Нет','No','OK')
    if($close){try{Click-Control $dialog @('Нет','No','OK')}catch{Write-Warning $_}}
  }
  $report | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $Evidence 'uninstall-report.json') -Encoding utf8
  # The caller removes the owned temporary parent after all installer tests.
}

