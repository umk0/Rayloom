# SPDX-License-Identifier: GPL-2.0-or-later
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$DataDir,
    [Parameter(Mandatory=$true)][string]$AppRoot,
    [string]$InstallDir = ''
)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=New-Object Text.UTF8Encoding($false)
$system = [Environment]::GetFolderPath([Environment+SpecialFolder]::System)
$env:PSModulePath = Join-Path $system 'WindowsPowerShell\v1.0\Modules'
. (Join-Path $PSScriptRoot 'protected-runtime.ps1')
$directory = [IO.Path]::GetFullPath($DataDir).TrimEnd('\','/')
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$name = Get-RayloomTaskName $sid $directory
$task = Find-RayloomTask $name
if ($InstallDir) {
    $legacy = Find-RayloomTask (Get-RayloomTaskName $sid $directory 'LumenRGB')
    $installation = [IO.Path]::GetFullPath($InstallDir).TrimEnd('\','/') + '\'
    foreach ($entry in @($task,$legacy)) {
        if (-not $entry) { continue }
        foreach ($action in $entry.Actions) {
            if ($action.Execute -and [IO.Path]::IsPathRooted($action.Execute) -and
                [IO.Path]::GetFullPath($action.Execute).StartsWith($installation,[StringComparison]::OrdinalIgnoreCase)) {
                throw 'Отключите прежний повышенный автозапуск в настройках Rayloom перед заменой этой установки.'
            }
        }
    }
    @{ready=$false; safeToReplace=$true} | ConvertTo-Json -Compress
    return
}

$ready = $false
if ($task -and $task.State -ne 'Disabled' -and $task.Actions.Count -eq 1 -and $task.Principal.RunLevel -eq 'Highest') {
    $source = Join-Path (Get-RayloomPackageRoot $AppRoot) 'release.json'
    if (Test-Path -LiteralPath $source -PathType Leaf) {
        $digest = (Get-FileHash -LiteralPath $source).Hash.ToLowerInvariant()
        $package = Get-RayloomProtectedPackage $name $digest
        $expected = Get-RayloomProtectedTaskAction $package $source $directory
        $action = $task.Actions[0]
        if ($action.Execute -eq $expected.Execute -and $action.Arguments -ceq $expected.Arguments -and
            $action.WorkingDirectory -eq $expected.WorkingDirectory) {
            try {
                foreach ($item in @((Get-RayloomProtectedRoot),(Split-Path -Parent $package),$package,
                        $expected.WorkingDirectory,(Join-Path $expected.WorkingDirectory 'scripts'),(Split-Path -Parent $expected.Execute))) {
                    Assert-RayloomSecureItem $item $true
                }
                Assert-RayloomSecureItem (Join-Path $expected.WorkingDirectory 'scripts/run-protected-agent.ps1') $false
                Assert-RayloomSecureItem $expected.Execute $false
                $ready = $true
            } catch { $ready = $false }
        }
    }
}
@{ready=$ready; taskName=$name} | ConvertTo-Json -Compress
