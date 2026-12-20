# SPDX-License-Identifier: GPL-2.0-or-later
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$SourceManifest,
    [Parameter(Mandatory=$true)][string]$DataDir
)
$ErrorActionPreference='Stop'
$system = [Environment]::GetFolderPath([Environment+SpecialFolder]::System)
$env:PSModulePath = Join-Path $system 'WindowsPowerShell\v1.0\Modules'
. (Join-Path $PSScriptRoot 'protected-runtime.ps1')
$appRoot = Split-Path -Parent $PSScriptRoot
$package = Split-Path -Parent $appRoot
$profile = Split-Path -Parent $package
$protected = Get-RayloomProtectedPackage (Split-Path -Leaf $profile) (Split-Path -Leaf $package)
if ($package -ne $protected) { throw 'Rayloom startup is outside the protected runtime directory.' }
foreach ($directory in @((Get-RayloomProtectedRoot),$profile,$package,$appRoot,$PSScriptRoot,(Join-Path $appRoot 'runtime'))) {
    Assert-RayloomSecureItem $directory $true
}
$launcher = Join-Path $appRoot 'runtime\Rayloom-Agent.exe'
Assert-RayloomSecureItem $launcher $false
if (-not (Test-Path -LiteralPath $SourceManifest -PathType Leaf) -or
    (Get-FileHash -LiteralPath $SourceManifest).Hash.ToLowerInvariant() -cne (Split-Path -Leaf $package)) {
    # An ordinary update may invalidate approval, but cannot replace the approved copy.
    exit 10
}
Set-RayloomProtectedEnvironment
Sync-RayloomProtectedSensorProvider (Split-Path -Parent $SourceManifest) $package
$env:RAYLOOM_PROTECTED_RUNTIME = '1'
$arguments = '--data "'+$DataDir+'" --mode hardware --silent --require-elevated'
$child = Start-Process -FilePath $launcher -ArgumentList $arguments -WorkingDirectory $appRoot -WindowStyle Hidden -Wait -PassThru
exit $child.ExitCode
