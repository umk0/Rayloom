# Move an ordinary HKCU startup entry only when it belongs to the copied profile.
[CmdletBinding()]
param(
 [Parameter(Mandatory=$true)][string]$SourceData,
 [Parameter(Mandatory=$true)][string]$DestData,
 [switch]$CheckOnly
)
$ErrorActionPreference='Stop'
$SourceData=[IO.Path]::GetFullPath($SourceData).TrimEnd('\','/')
$DestData=[IO.Path]::GetFullPath($DestData).TrimEnd('\','/')
if($SourceData -eq $DestData){throw 'Source and destination profiles must differ.'}
$sourceFile=Join-Path $SourceData 'app-settings.json'
$destinationFile=Join-Path $DestData 'app-settings.json'
$profileFile=Join-Path $DestData '.rayloom-profile.json'
$source=Get-Content -LiteralPath $sourceFile -Raw|ConvertFrom-Json
$destination=Get-Content -LiteralPath $destinationFile -Raw|ConvertFrom-Json
$profile=Get-Content -LiteralPath $profileFile -Raw|ConvertFrom-Json
if($source.autoStart -ne $true -or $source.elevatedStartup -eq $true -or $source.startupTaskName){throw 'Source profile does not use ordinary startup.'}
if($profile.product -ne 'Rayloom' -or $profile.source -ne $SourceData){throw 'Destination was not copied from this profile.'}
$registry='HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$entries=Get-ItemProperty -LiteralPath $registry -ErrorAction Stop
$old=@()
foreach($name in @('Rayloom','LumenRGB')){
 $property=$entries.PSObject.Properties[$name]
 if(-not $property){continue}
 $match=[regex]::Match([string]$property.Value,'^"([^\"]+\\(?:Rayloom|LumenRGB)-Agent\.exe)" --data "([^\"]+)"$',[Text.RegularExpressions.RegexOptions]::IgnoreCase)
 if(-not $match.Success -or [IO.Path]::GetFullPath($match.Groups[2].Value).TrimEnd('\','/') -ne $SourceData){throw "Startup entry $name belongs to another profile."}
 $old+=@([pscustomobject]@{name=$name;value=[string]$property.Value})
}
if($old.Count -ne 1){throw 'Expected one ordinary startup entry for the source profile.'}
$launcher=Join-Path (Split-Path -Parent $PSScriptRoot) 'runtime\Rayloom-Agent.exe'
if(-not(Test-Path -LiteralPath $launcher -PathType Leaf)){throw 'Destination agent is missing.'}
$newValue='"'+$launcher+'" --data "'+$DestData+'"'
if($CheckOnly){[pscustomobject]@{ok=$true;checkOnly=$true;sourceEntry=$old[0].name;destinationEntry='Rayloom';writesPerformed=$false}|ConvertTo-Json -Compress;return}
$sourceBytes=[IO.File]::ReadAllBytes($sourceFile)
$destinationBytes=[IO.File]::ReadAllBytes($destinationFile)
function Write-Atomic([string]$file,[byte[]]$bytes){
 $temporary=$file+'.migration-'+[guid]::NewGuid().ToString('N')
 try{
  [IO.File]::WriteAllBytes($temporary,$bytes)
  [IO.File]::Replace($temporary,$file,[NullString]::Value)
 }finally{if(Test-Path -LiteralPath $temporary){Remove-Item -LiteralPath $temporary -Force}}
}
function Set-JsonValue($object,[string]$key,$value){$object|Add-Member -NotePropertyName $key -NotePropertyValue $value -Force}
$changed=$false
try{
 Set-JsonValue $destination 'autoStart' $true
 Set-JsonValue $destination 'elevatedStartup' $false
 Set-JsonValue $destination 'startupTaskName' $null
 $destinationJson=$destination|ConvertTo-Json -Depth 16
 Write-Atomic $destinationFile ([Text.Encoding]::UTF8.GetBytes($destinationJson))
 $changed=$true
 New-ItemProperty -LiteralPath $registry -Name 'Rayloom' -PropertyType String -Value $newValue -Force|Out-Null
 if($old[0].name -eq 'LumenRGB'){Remove-ItemProperty -LiteralPath $registry -Name 'LumenRGB'}
 Set-JsonValue $source 'autoStart' $false
 Set-JsonValue $source 'elevatedStartup' $false
 Set-JsonValue $source 'startupTaskName' $null
 Write-Atomic $sourceFile ([Text.Encoding]::UTF8.GetBytes(($source|ConvertTo-Json -Depth 16)))
 [pscustomobject]@{ok=$true;needed=$true;entry='Rayloom'}|ConvertTo-Json -Compress
}catch{
 $failure=$_
 if($changed){
  try{
   Write-Atomic $destinationFile $destinationBytes
   Write-Atomic $sourceFile $sourceBytes
   if($old[0].name -eq 'LumenRGB'){
    Remove-ItemProperty -LiteralPath $registry -Name 'Rayloom' -ErrorAction SilentlyContinue
    New-ItemProperty -LiteralPath $registry -Name 'LumenRGB' -PropertyType String -Value $old[0].value -Force|Out-Null
   }else{New-ItemProperty -LiteralPath $registry -Name 'Rayloom' -PropertyType String -Value $old[0].value -Force|Out-Null}
  }catch{throw ($failure.Exception.Message+'; rollback also failed: '+$_.Exception.Message)}
 }
 throw $failure
}
