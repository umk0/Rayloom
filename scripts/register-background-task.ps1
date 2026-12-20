# Elevated worker. Normally invoked by start-elevated-agent.ps1 after UAC.
# No kernel driver installation, security-policy changes or process termination.
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$DataDir,
    [ValidateSet('StartOnce','Register','Remove')][string]$Operation = 'StartOnce',
    [ValidateSet('','hardware','virtual')][string]$Mode = '',
    [string]$UserSid = '',
    [string]$RequestPath = '',
    [string]$ResultPath = '',
    [string]$SourceRoot = '',
    [string]$ReleaseHash = '',
    [scriptblock]$ProtectionScript,
    [switch]$NoStart,
    [switch]$Restart,
    [switch]$CheckOnly
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding($false)
$lumenRoot = if($SourceRoot) { [IO.Path]::GetFullPath($SourceRoot) } else { Split-Path -Parent $PSScriptRoot }
if ($ProtectionScript) { . $ProtectionScript }
else { . (Join-Path $PSScriptRoot 'protected-runtime.ps1') }
$lumenIdentity = [Security.Principal.WindowsIdentity]::GetCurrent()
$lumenResultPathValidated = $false
if (-not $UserSid) { $UserSid = $lumenIdentity.User.Value }

function ConvertTo-LumenArgument([string]$Value) {
    # The accepted local paths contain no quotes and cannot end in a root slash.
    return '"' + $Value + '"'
}
function Assert-LumenRequest {
    if (-not $RequestPath) { return }
    if (-not (Test-Path -LiteralPath $RequestPath -PathType Leaf)) { throw 'Запрос повышения отменён или истёк. Ничего не изменено.' }
    $lumenRequest = [IO.File]::ReadAllText($RequestPath) | ConvertFrom-Json
    if ($lumenRequest.cancelled -or [DateTimeOffset]::Parse($lumenRequest.expiresAt) -le [DateTimeOffset]::UtcNow -or
        $lumenRequest.userSid -ne $UserSid -or $lumenRequest.operation -ne $Operation -or $lumenRequest.dataDir -ne $DataDir -or
        $lumenRequest.restart -isnot [bool] -or $lumenRequest.restart -ne [bool]$Restart -or [string]$lumenRequest.mode -cne $Mode) {
        throw 'Запрос повышения отменён, истёк или не соответствует операции.'
    }
}
function Write-LumenSettings([byte[]]$Bytes) {
    $lumenTemporary = $lumenSettingsPath + '.' + [Guid]::NewGuid().ToString('N') + '.tmp'
    try {
        [IO.File]::WriteAllBytes($lumenTemporary,$Bytes)
        # Windows PowerShell 5.1 binds $null to String.Empty for this overload.
        # NullString passes an actual null backup path to System.IO.File.Replace.
        if (Test-Path -LiteralPath $lumenSettingsPath) { [IO.File]::Replace($lumenTemporary,$lumenSettingsPath,[NullString]::Value) }
        else { [IO.File]::Move($lumenTemporary,$lumenSettingsPath) }
    } finally { if (Test-Path -LiteralPath $lumenTemporary) { Remove-Item -LiteralPath $lumenTemporary -Force } }
}
function Write-LumenResult($Value) {
    $lumenJson = $Value | ConvertTo-Json -Depth 8 -Compress
    if ($ResultPath -and $lumenResultPathValidated) {
        $lumenTempResult = $ResultPath + '.tmp'
        [IO.File]::WriteAllText($lumenTempResult,$lumenJson,(New-Object Text.UTF8Encoding($false)))
        if (Test-Path -LiteralPath $ResultPath) { [IO.File]::Replace($lumenTempResult,$ResultPath,[NullString]::Value) }
        else { [IO.File]::Move($lumenTempResult,$ResultPath) }
    }
    Write-Output $lumenJson
}

$lumenTaskName = $null
try {
    if ($NoStart -and $Operation -eq 'StartOnce') { throw '-NoStart применим только к Register и Remove.' }
    if ($Restart -and $Operation -ne 'StartOnce') { throw '-Restart применим только к StartOnce.' }
    if ($DataDir -notmatch '^[A-Za-z]:[\\/]' -or $DataDir.IndexOf('"') -ge 0) { throw 'DataDir должен быть абсолютным локальным путём Windows.' }
    $DataDir = [IO.Path]::GetFullPath($DataDir).TrimEnd('\','/')
    if ($DataDir.Length -lt 4) { throw 'Корень диска нельзя использовать как каталог данных.' }
    $lumenTaskName = Get-RayloomTaskName $UserSid $DataDir
    $lumenLegacyTaskName = Get-RayloomTaskName $UserSid $DataDir 'LumenRGB'
    $lumenLegacyLauncher = Join-Path $lumenRoot 'runtime/LumenRGB-Agent.exe'
    $lumenRelease = $null
    $lumenActionPlan = $null
    $lumenLauncher = $null
    if ($Operation -ne 'Remove') {
        $lumenPackage = Get-RayloomPackageRoot $lumenRoot
        $lumenRelease = Read-RayloomRelease $lumenPackage $ReleaseHash
        $lumenProtected = Get-RayloomProtectedPackage $lumenTaskName $lumenRelease.Digest
        $lumenProtectedApp = Join-Path $lumenProtected 'app'
        $lumenLauncher = Join-Path $lumenProtectedApp 'runtime/Rayloom-Agent.exe'
        $lumenActionPlan = Get-RayloomProtectedTaskAction $lumenProtected (Join-Path $lumenPackage 'release.json') $DataDir
    }
    if ($ResultPath -or $RequestPath) {
        $lumenRequestDirectory = [IO.Path]::GetFullPath((Join-Path $DataDir 'launch-requests')) + [IO.Path]::DirectorySeparatorChar
        foreach ($lumenRequestFile in @($ResultPath,$RequestPath)) {
            if ($lumenRequestFile -and -not [IO.Path]::GetFullPath($lumenRequestFile).StartsWith($lumenRequestDirectory,[StringComparison]::OrdinalIgnoreCase)) {
                throw 'Файлы результата и запроса должны находиться в launch-requests данного профиля.'
            }
        }
        $lumenResultPathValidated = $true
    }
    if ($UserSid -ne $lumenIdentity.User.Value) { throw 'Подтвердите UAC от той же учётной записи Windows, в которой открыт Rayloom.' }
    $lumenArguments = '--data ' + (ConvertTo-LumenArgument $DataDir) + ' --silent --require-elevated'
    $lumenDescription = 'Rayloom background agent; user=' + $UserSid + '; data=' + $lumenTaskName
    $lumenLegacyDescription = 'LumenRGB background agent; user=' + $UserSid + '; data=' + $lumenLegacyTaskName
    if ($CheckOnly) {
        Write-LumenResult ([ordered]@{ok=$true;checkOnly=$true;operation=$Operation;restart=[bool]$Restart;taskName=$lumenTaskName;legacyTaskName=$lumenLegacyTaskName;userSid=$UserSid;dataDir=$DataDir;executable=$(if($Operation -eq 'Register'){$lumenActionPlan.Execute}else{$lumenLauncher});arguments=$(if($Operation -eq 'Register'){$lumenActionPlan.Arguments}else{$lumenArguments});protectedLauncher=$lumenLauncher;releaseHash=$(if($lumenRelease){$lumenRelease.Digest});trigger=$(if($Operation -eq 'Register'){'AtLogOn'}else{$null});runLevel='Highest';writesPerformed=$false})
        return
    }
    if (-not (New-Object Security.Principal.WindowsPrincipal($lumenIdentity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        throw 'Операция требует стандартного подтверждения Windows UAC.'
    }
    Assert-LumenRequest
    if (-not (Test-Path -LiteralPath $DataDir -PathType Container)) { [IO.Directory]::CreateDirectory($DataDir) | Out-Null }
    Set-RayloomProtectedEnvironment
    if ($lumenRelease) {
        $null = Publish-RayloomProtectedPackage $lumenPackage $lumenRelease $lumenTaskName
        Sync-RayloomProtectedSensorProvider $lumenPackage $lumenProtected
        Assert-LumenRequest
    }

    if ($Operation -eq 'StartOnce') {
        if ($Mode) { $lumenArguments += ' --mode ' + $Mode }
        Assert-LumenRequest
        if ($Restart) {
            $lumenStopHelper = Join-Path $lumenProtectedApp 'scripts/stop-background-runtime.mjs'
            $lumenNode = Join-Path $lumenProtectedApp 'runtime/node/node.exe'
            $lumenStopArguments = (ConvertTo-LumenArgument $lumenStopHelper) + ' --data ' + (ConvertTo-LumenArgument $DataDir)
            $lumenStopProcess = Start-Process -FilePath $lumenNode -ArgumentList $lumenStopArguments -WorkingDirectory $lumenProtectedApp -WindowStyle Hidden -PassThru
            if (-not $lumenStopProcess.WaitForExit(35000)) { throw 'Помощник штатного завершения не ответил. Принудительное завершение и новый запуск не выполнялись.' }
            if ($lumenStopProcess.ExitCode -ne 0) { throw 'Не удалось штатно завершить старый агент. Новый агент не запущен; проверьте artifacts/elevated-discovery-before-restart.json.' }
            Assert-LumenRequest
        }
        $env:RAYLOOM_PROTECTED_RUNTIME = '1'
        $lumenBootstrap = Start-Process -FilePath $lumenLauncher -ArgumentList $lumenArguments -WorkingDirectory $lumenProtectedApp -WindowStyle Hidden -PassThru
        if (-not $lumenBootstrap.WaitForExit(15000)) { throw 'Фоновый запуск не завершился за 15 секунд; проверьте состояние агента.' }
        if ($lumenBootstrap.ExitCode -ne 0) { throw ('Не удалось запустить агент, код ' + $lumenBootstrap.ExitCode + '. Подробности в launcher.log.') }
        Write-LumenResult ([ordered]@{ok=$true;cancelled=$false;operation=$Operation;restart=[bool]$Restart;taskName=$lumenTaskName;launched=$true;startupChanged=$false})
        return
    }

    Import-Module ScheduledTasks
    $lumenExistingTask = Get-ScheduledTask -TaskPath '\' -TaskName $lumenTaskName -ErrorAction SilentlyContinue
    if ($lumenExistingTask -and $lumenExistingTask.Description -ne $lumenDescription) { throw 'Найдено чужое задание с таким именем; оно не изменено.' }
    $lumenExistingXml = if ($lumenExistingTask) { Export-ScheduledTask -TaskPath '\' -TaskName $lumenTaskName } else { $null }
    $lumenLegacyTask = Get-ScheduledTask -TaskPath '\' -TaskName $lumenLegacyTaskName -ErrorAction SilentlyContinue
    if ($lumenLegacyTask -and ($lumenLegacyTask.Description -ne $lumenLegacyDescription -or
        $lumenLegacyTask.Actions.Count -ne 1 -or $lumenLegacyTask.Actions[0].Execute -ne $lumenLegacyLauncher -or
        $lumenLegacyTask.Actions[0].Arguments -ne $lumenArguments)) {
        throw 'Найдена задача прежней версии с несовпадающими параметрами; она не изменена.'
    }
    $lumenLegacyXml = if ($lumenLegacyTask) { Export-ScheduledTask -TaskPath '\' -TaskName $lumenLegacyTaskName } else { $null }
    $lumenSettingsPath = Join-Path $DataDir 'app-settings.json'
    $lumenOriginalSettings = if (Test-Path -LiteralPath $lumenSettingsPath) { [IO.File]::ReadAllBytes($lumenSettingsPath) } else { $null }
    $lumenSettings = [ordered]@{}
    if ($null -ne $lumenOriginalSettings) {
        $lumenOldSettings = [Text.Encoding]::UTF8.GetString($lumenOriginalSettings).TrimStart([char]0xFEFF) | ConvertFrom-Json
        foreach ($lumenProperty in $lumenOldSettings.PSObject.Properties) { $lumenSettings[$lumenProperty.Name] = $lumenProperty.Value }
    }
    $lumenRegistryPath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
    $lumenRunProperties = Get-ItemProperty -LiteralPath $lumenRegistryPath -ErrorAction SilentlyContinue
    $lumenOwnedRun = @{}
    foreach ($name in @('Rayloom','LumenRGB')) {
        if (-not $lumenRunProperties) { break }
        $launcher = Join-Path $lumenRoot ('runtime/' + $name + '-Agent.exe')
        $expected = '"' + $launcher + '" --data "' + $DataDir + '"'
        $property = $lumenRunProperties.PSObject.Properties[$name]
        if ($property -and $property.Value -eq $expected) { $lumenOwnedRun[$name] = $property.Value }
    }
    $lumenRemovedRun = @()
    $lumenTaskChanged=$false;$lumenSettingsChanged=$false;$lumenLegacyTaskChanged=$false;$lumenAddedRun=$false
    try {
        Assert-LumenRequest
        if ($Operation -eq 'Register') {
            if ($lumenRunProperties -and $lumenRunProperties.PSObject.Properties['Rayloom'] -and -not $lumenOwnedRun.ContainsKey('Rayloom')) {
                throw 'Обычный автозапуск Rayloom уже принадлежит другой установке или профилю.'
            }
            $lumenAction = New-ScheduledTaskAction -Execute $lumenActionPlan.Execute -Argument $lumenActionPlan.Arguments -WorkingDirectory $lumenActionPlan.WorkingDirectory
            $lumenTrigger = New-ScheduledTaskTrigger -AtLogOn -User $UserSid
            $lumenPrincipal = New-ScheduledTaskPrincipal -UserId $UserSid -LogonType Interactive -RunLevel Highest
            $lumenTaskSettings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
            $lumenTaskChanged=$true
            Register-ScheduledTask -TaskPath '\' -TaskName $lumenTaskName -Action $lumenAction -Trigger $lumenTrigger -Principal $lumenPrincipal -Settings $lumenTaskSettings -Description $lumenDescription -Force | Out-Null
            if ($lumenLegacyTask) { $lumenLegacyTaskChanged=$true;Unregister-ScheduledTask -TaskPath '\' -TaskName $lumenLegacyTaskName -Confirm:$false }
            $lumenSettings.autoStart=$true;$lumenSettings.elevatedStartup=$true;$lumenSettings.startupTaskName=$lumenTaskName
            $lumenSettings.approvedRuntimeRelease=$lumenRelease.Digest
            if (-not $lumenOwnedRun.ContainsKey('Rayloom')) {
                $ordinaryLauncher = Join-Path $lumenRoot 'runtime\Rayloom-Agent.exe'
                $ordinaryCommand = (ConvertTo-LumenArgument $ordinaryLauncher) + ' --data ' + (ConvertTo-LumenArgument $DataDir)
                New-ItemProperty -LiteralPath $lumenRegistryPath -Name 'Rayloom' -PropertyType String -Value $ordinaryCommand -Force | Out-Null
                $lumenAddedRun=$true
            }
        } else {
            if ($lumenExistingTask) { $lumenTaskChanged=$true;Unregister-ScheduledTask -TaskPath '\' -TaskName $lumenTaskName -Confirm:$false }
            if ($lumenLegacyTask) { $lumenLegacyTaskChanged=$true;Unregister-ScheduledTask -TaskPath '\' -TaskName $lumenLegacyTaskName -Confirm:$false }
            $lumenSettings.autoStart=$false;$lumenSettings.elevatedStartup=$false;$lumenSettings.startupTaskName=$null
            $lumenSettings.approvedRuntimeRelease=$null
        }
        foreach ($name in $lumenOwnedRun.Keys) {
            if ($Operation -eq 'Register' -and $name -eq 'Rayloom') { continue }
            Remove-ItemProperty -LiteralPath $lumenRegistryPath -Name $name
            $lumenRemovedRun += $name
        }
        $lumenSettingsChanged=$true
        Write-LumenSettings ([Text.Encoding]::UTF8.GetBytes(($lumenSettings | ConvertTo-Json -Depth 16)))
        if ($Operation -eq 'Register' -and -not $NoStart) { Start-ScheduledTask -TaskPath '\' -TaskName $lumenTaskName }
    } catch {
        $lumenOriginalError=$_;$lumenRollbackErrors=@()
        if ($lumenTaskChanged) { try { if ($lumenExistingXml) { Register-ScheduledTask -TaskPath '\' -TaskName $lumenTaskName -Xml $lumenExistingXml -Force | Out-Null } else { Unregister-ScheduledTask -TaskPath '\' -TaskName $lumenTaskName -Confirm:$false -ErrorAction SilentlyContinue } } catch { $lumenRollbackErrors += $_.Exception.Message } }
        if ($lumenLegacyTaskChanged) { try { Register-ScheduledTask -TaskPath '\' -TaskName $lumenLegacyTaskName -Xml $lumenLegacyXml -Force | Out-Null } catch { $lumenRollbackErrors += $_.Exception.Message } }
        if ($lumenSettingsChanged) { try { if ($null -ne $lumenOriginalSettings) { Write-LumenSettings $lumenOriginalSettings } else { Remove-Item -LiteralPath $lumenSettingsPath -Force } } catch { $lumenRollbackErrors += $_.Exception.Message } }
        if ($lumenAddedRun) { try { Remove-ItemProperty -LiteralPath $lumenRegistryPath -Name 'Rayloom' } catch { $lumenRollbackErrors += $_.Exception.Message } }
        foreach ($name in $lumenRemovedRun) {
            try { Set-ItemProperty -LiteralPath $lumenRegistryPath -Name $name -Value $lumenOwnedRun[$name] }
            catch { $lumenRollbackErrors += $_.Exception.Message }
        }
        if ($lumenRollbackErrors.Count) { throw ($lumenOriginalError.Exception.Message + '; Не удалось полностью откатить: ' + ($lumenRollbackErrors -join '; ')) }
        throw $lumenOriginalError
    }
    Write-LumenResult ([ordered]@{ok=$true;cancelled=$false;operation=$Operation;taskName=$lumenTaskName;launched=($Operation -eq 'Register' -and -not $NoStart);autoStart=($Operation -eq 'Register');elevatedStartup=($Operation -eq 'Register');startupChanged=$true})
} catch {
    Write-LumenResult ([ordered]@{ok=$false;cancelled=$false;operation=$Operation;taskName=$lumenTaskName;error=$_.Exception.Message})
    exit 1
}
