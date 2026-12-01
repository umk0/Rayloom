# SPDX-License-Identifier: GPL-2.0-or-later
# Functions shared by the read-only startup check and the elevated worker.
function Get-RayloomProtectedRoot {
    Join-Path ([Environment]::GetFolderPath([Environment+SpecialFolder]::ProgramFiles)) 'Rayloom Runtime'
}

function Get-RayloomPackageRoot([string]$AppRoot) {
    if (Test-Path -LiteralPath (Join-Path $AppRoot 'portable-release.json') -PathType Leaf) {
        return Split-Path -Parent $AppRoot
    }
    $config = Join-Path $AppRoot '.rayloom-artifacts.local.json'
    if (Test-Path -LiteralPath $config -PathType Leaf) {
        $artifacts = (Get-Content -LiteralPath $config -Raw -Encoding UTF8 | ConvertFrom-Json).artifactsRoot
        $version = (Get-Content -LiteralPath (Join-Path $AppRoot 'package.json') -Raw | ConvertFrom-Json).version
        if ($artifacts -isnot [string] -or $version -isnot [string] -or $artifacts -notmatch '^[a-z]:[\\/]' -or $version -notmatch '^\d+\.\d+\.\d+(?:-[0-9A-Za-z]+(?:[.-][0-9A-Za-z]+)*)?(?:\+[0-9A-Za-z]+(?:[.-][0-9A-Za-z]+)*)?$') {
            throw 'Invalid release artifact paths.'
        }
        return Join-Path (Join-Path ([IO.Path]::GetFullPath($artifacts)) $version) 'release-history\current'
    }
    return Join-Path $AppRoot 'release-history\current'
}

function Get-RayloomSha256([byte[]]$Bytes) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($sha.ComputeHash($Bytes)).Replace('-','').ToLowerInvariant() }
    finally { $sha.Dispose() }
}

function Get-RayloomTaskName([string]$Sid, [string]$Directory, [string]$Prefix = 'Rayloom') {
    $digest = Get-RayloomSha256 ([Text.Encoding]::UTF8.GetBytes($Sid + '|' + $Directory.ToLowerInvariant()))
    return $Prefix + '-Agent-' + $digest.Substring(0,24)
}

function Find-RayloomTask([string]$Name) {
    $queryError = @()
    $task = Get-ScheduledTask -TaskPath '\' -TaskName $Name -ErrorAction SilentlyContinue -ErrorVariable queryError
    foreach ($problem in $queryError) {
        if ($problem.CategoryInfo.Category -ne [Management.Automation.ErrorCategory]::ObjectNotFound) { throw $problem }
    }
    return $task
}

function Get-RayloomSecureAcl([bool]$Directory) {
    if ($Directory) {
        $acl = New-Object Security.AccessControl.DirectorySecurity
        $acl.SetSecurityDescriptorSddlForm('O:BAG:BAD:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;0x1200a9;;;AU)')
    } else {
        $acl = New-Object Security.AccessControl.FileSecurity
        $acl.SetSecurityDescriptorSddlForm('O:BAG:BAD:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;0x1200a9;;;AU)')
    }
    return $acl
}

function Assert-RayloomSecureItem([string]$Path, [bool]$Directory) {
    $item = Get-Item -LiteralPath $Path -Force
    if ($item.PSIsContainer -ne $Directory -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Protected Rayloom path has the wrong file type.'
    }
    $acl = $item.GetAccessControl()
    $bits = [Security.AccessControl.AccessControlSections]::Access -bor [Security.AccessControl.AccessControlSections]::Owner
    if ($acl.GetSecurityDescriptorSddlForm($bits) -cne (Get-RayloomSecureAcl $Directory).GetSecurityDescriptorSddlForm($bits)) {
        throw 'Protected Rayloom path has unexpected permissions or ownership.'
    }
}

function New-RayloomSecureDirectory([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path)) {
        [IO.Directory]::CreateDirectory($Path,(Get-RayloomSecureAcl $true)) | Out-Null
    }
    Assert-RayloomSecureItem $Path $true
}

function Read-RayloomRelease([string]$PackageRoot, [string]$ExpectedDigest) {
    $manifestPath = Join-Path $PackageRoot 'release.json'
    if (-not (Test-Path -LiteralPath $manifestPath -PathType Leaf)) {
        throw 'Соберите или установите Rayloom перед включением повышенного режима.'
    }
    $manifestBytes = [IO.File]::ReadAllBytes($manifestPath)
    $digest = Get-RayloomSha256 $manifestBytes
    if ($ExpectedDigest -and $ExpectedDigest -cne $digest) { throw 'Rayloom package changed after the UAC request.' }
    $release = [Text.Encoding]::UTF8.GetString($manifestBytes).TrimStart([char]0xFEFF) | ConvertFrom-Json
    if ($release.product -cne 'Rayloom' -or $release.platform -cne 'win32' -or $release.arch -cne 'x64' -or $release.schemaVersion -ne 1 -or
        $release.files.Count -lt 1 -or $release.files.Count -gt 1600) {
        throw 'Invalid Rayloom package manifest.'
    }
    $seen = @{}
    foreach ($file in $release.files) {
        if ($file.path -isnot [string] -or ($file.path -notmatch '^(?:app|electron)/' -and $file.path -cnotin @('Rayloom.exe','HARDWARE-SYNC-WINDOWS.md')) -or
            $file.sha256 -cnotmatch '^[a-f0-9]{64}$' -or $file.size -lt 0 -or
            $file.path -match '[\\:\x00-\x1f<>?"|*]' -or $seen.ContainsKey($file.path)) {
            throw 'Invalid file in the Rayloom package manifest.'
        }
        foreach ($part in $file.path.Split('/')) {
            if (-not $part -or $part.EndsWith('.') -or $part.EndsWith(' ') -or
                $part -match '^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)') {
                throw 'Unsafe filename in the Rayloom package manifest.'
            }
        }
        $seen.Add($file.path,$true)
    }
    foreach ($name in @('app/runtime/Rayloom-Agent.exe','app/runtime/node/node.exe','app/desktop/runtime-agent.mjs',
            'app/core/release/Rayloom-Core.exe','app/scripts/run-protected-agent.ps1','app/scripts/stop-background-runtime.mjs',
            'app/scripts/protected-runtime.ps1','electron/electron.exe')) {
        if (-not $seen.ContainsKey($name)) { throw ('Incomplete protected Rayloom runtime: ' + $name) }
    }
    return [pscustomobject]@{Digest=$digest;Manifest=$manifestBytes;Files=$release.files}
}

function Get-RayloomProtectedPackage([string]$TaskName, [string]$Digest) {
    if ($TaskName -cnotmatch '^Rayloom-Agent-[a-f0-9]{24}$' -or $Digest -cnotmatch '^[a-f0-9]{64}$') {
        throw 'Invalid protected Rayloom runtime identifier.'
    }
    return Join-Path (Get-RayloomProtectedRoot) (Join-Path $TaskName $Digest)
}

function New-RayloomProtectedFile([string]$Target, [System.IO.Stream]$InputStream) {
    $stream = [IO.FileStream]::new($Target,[IO.FileMode]::CreateNew,[Security.AccessControl.FileSystemRights]::Write,
        [IO.FileShare]::None,65536,[IO.FileOptions]::SequentialScan,(Get-RayloomSecureAcl $false))
    try { $InputStream.CopyTo($stream) } finally { $stream.Dispose() }
}

function Read-RayloomPinnedSensorProvider([string]$SourceFile) {
    $size = 3489280
    try {
        $item = Get-Item -LiteralPath $SourceFile -Force -ErrorAction Stop
        if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $item.Length -ne $size) { return }
        $stream = [IO.File]::Open($SourceFile,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
        try {
            $reader = [IO.BinaryReader]::new($stream)
            $bytes = $reader.ReadBytes($size)
            if ($bytes.Length -ne $size -or $stream.ReadByte() -ne -1) { return }
            if ((Get-RayloomSha256 $bytes) -cne 'b54c24aff0188b774acf41c82312a6749557836b10d99f9a4fb4cd9b332516cc') { return }
            return ,$bytes
        } finally { $stream.Dispose() }
    } catch { return }
}

function Sync-RayloomProtectedSensorProvider([string]$SourcePackage, [string]$ProtectedPackage) {
    $relative = 'app\core\release\lhwm-wrapper.dll'
    $bytes = Read-RayloomPinnedSensorProvider (Join-Path $SourcePackage $relative)
    if ($null -eq $bytes) { return }
    foreach ($directory in @($ProtectedPackage,(Join-Path $ProtectedPackage 'app'),(Join-Path $ProtectedPackage 'app\core'),
            (Join-Path $ProtectedPackage 'app\core\release'))) {
        Assert-RayloomSecureItem $directory $true
    }
    $target = Join-Path $ProtectedPackage $relative
    if (Test-Path -LiteralPath $target) {
        Assert-RayloomSecureItem $target $false
        $saved = Read-RayloomPinnedSensorProvider $target
        if ($null -eq $saved) { throw 'Проверенная библиотека датчиков в защищённом движке повреждена.' }
        return
    }
    $temp = Join-Path (Split-Path -Parent $target) ('.lhwm-' + [Guid]::NewGuid().ToString('N') + '.tmp')
    $input = [IO.MemoryStream]::new([byte[]]$bytes,$false)
    try {
        New-RayloomProtectedFile $temp $input
        Assert-RayloomSecureItem $temp $false
        try { [IO.File]::Move($temp,$target) }
        catch [IO.IOException] {
            # A simultaneous approved launch can publish the same file first.
            Assert-RayloomSecureItem $target $false
            $saved = Read-RayloomPinnedSensorProvider $target
            if ($null -eq $saved) { throw }
        }
    } finally {
        $input.Dispose()
        if (Test-Path -LiteralPath $temp) { [IO.File]::Delete($temp) }
    }
}

function Publish-RayloomProtectedPackage([string]$Source, $Release, [string]$TaskName) {
    $target = Get-RayloomProtectedPackage $TaskName $Release.Digest
    $protectedRoot = Get-RayloomProtectedRoot
    $profileRoot = Split-Path -Parent $target
    New-RayloomSecureDirectory $protectedRoot
    New-RayloomSecureDirectory $profileRoot
    if (Test-Path -LiteralPath $target) {
        Assert-RayloomSecureItem $target $true
        Assert-RayloomSecureItem (Join-Path $target 'release.json') $false
        if ((Get-FileHash -LiteralPath (Join-Path $target 'release.json')).Hash.ToLowerInvariant() -cne $Release.Digest) {
            throw 'Protected Rayloom manifest changed.'
        }
        return $target
    }

    $stage = Join-Path $profileRoot ('.next-' + [Guid]::NewGuid().ToString('N'))
    New-RayloomSecureDirectory $stage
    $directories = @{ $stage = $true }
    try {
        foreach ($file in $Release.Files) {
            $sourceFile = Join-Path $Source $file.path
            $output = Join-Path $stage $file.path
            $cursor = $stage
            foreach ($part in $file.path.Split('/') | Select-Object -SkipLast 1) {
                $cursor = Join-Path $cursor $part
                if (-not $directories.ContainsKey($cursor)) {
                    New-RayloomSecureDirectory $cursor
                    $directories.Add($cursor,$true)
                }
            }
            $entry = Get-Item -LiteralPath $sourceFile -Force
            if ($entry.PSIsContainer -or ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $entry.Length -ne $file.size) {
                throw ('Invalid approved package file: ' + $file.path)
            }
            $reader = [IO.File]::Open($sourceFile,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
            try { New-RayloomProtectedFile $output $reader } finally { $reader.Dispose() }
            Assert-RayloomSecureItem $output $false
            if ((Get-Item -LiteralPath $output).Length -ne $file.size -or (Get-FileHash -LiteralPath $output).Hash.ToLowerInvariant() -cne $file.sha256) {
                throw ('Approved package file changed: ' + $file.path)
            }
        }
        $manifest = [IO.MemoryStream]::new($Release.Manifest)
        try { New-RayloomProtectedFile (Join-Path $stage 'release.json') $manifest } finally { $manifest.Dispose() }
        [IO.Directory]::Move($stage,$target)
        return $target
    } finally {
        if (Test-Path -LiteralPath $stage) {
            Assert-RayloomSecureItem $stage $true
            [IO.Directory]::Delete($stage,$true)
        }
    }
}

function Get-RayloomProtectedTaskAction([string]$Package, [string]$SourceManifest, [string]$DataDir) {
    $appRoot = Join-Path $Package 'app'
    $runner = Join-Path $appRoot 'scripts\run-protected-agent.ps1'
    $literalPaths = foreach ($value in @($runner,$SourceManifest,$DataDir)) {
        if ($value -match '["\r\n]' -or -not [IO.Path]::IsPathRooted($value)) { throw 'Invalid Rayloom startup paths.' }
        "'" + $value.Replace("'","''") + "'"
    }
    $command = '& { param($runner,$manifest,$profile) & $runner -SourceManifest $manifest -DataDir $profile } ' + ($literalPaths -join ' ')
    $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($command))
    return [pscustomobject]@{
        Execute = Join-Path ([Environment]::GetFolderPath([Environment+SpecialFolder]::System)) 'WindowsPowerShell\v1.0\powershell.exe'
        Arguments = '-NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand ' + $encoded
        WorkingDirectory = $appRoot
    }
}

function Set-RayloomProtectedEnvironment {
    $system = [Environment]::GetFolderPath([Environment+SpecialFolder]::System)
    $env:Path = $system + ';' + (Split-Path -Parent $system)
    $env:PSModulePath = Join-Path $system 'WindowsPowerShell\v1.0\Modules'
    foreach ($variable in [Environment]::GetEnvironmentVariables().Keys) {
        if ($variable -match '^(?:NODE_|ELECTRON_|QT_|QML|OPENSSL_|SSL_CERT_|RAYLOOM_|LUMEN_)') {
            [Environment]::SetEnvironmentVariable([string]$variable,$null)
        }
    }
}
