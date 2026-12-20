# Background startup on Windows

`runtime/Rayloom-Agent.exe` is a short-lived Windows launcher. It starts the
local standalone Node runtime and exits. The CLR is not a resident lighting
service. `runtime-agent.mjs` binds a deterministic per-profile pipe before
starting OpenRGB, so a competing launcher cannot create a second core through
the normal agent startup path. The last saved playback belongs to that agent.

Build with `scripts/build-launcher.ps1`. Use `-SkipNodeCopy` while a bundled
Node process is running to rebuild only the bootstrap. The executable accepts
`--data <absolute local path>`, optional `--mode hardware|virtual`, `--silent`,
`--require-elevated` and `--check-only`. The last flag validates files/arguments
without starting Node. Background tasks use `--silent --require-elevated`.

The local default is `<repository>/runtime/user-data`, shared with Electron and
the Node agent. `LUMEN_USER_DATA` overrides it and explicit `--data` takes
priority. Use the same absolute directory for registration and later editor
launches. This portable location avoids MSIX AppData virtualization; migration
and backup requirements are described in [Data directory](BACKGROUND-RUNTIME.md#data-directory).

## UI/host integration

Invoke `scripts/start-elevated-agent.ps1 -DataDir <path>` with one operation:

- `-Operation StartOnce` (default): standard UAC confirmation, then launch the
  elevated agent once. Does not change startup preferences.
  Add `-Restart` to gracefully replace an existing elevated agent during an
  upgrade. The switch is rejected for Register/Remove.
- `-Operation Register`: UAC, register this user's AtLogOn / Highest task,
  persist `autoStart:true`, `elevatedStartup:true` and `startupTaskName`, then
  start that task. `-NoStart` registers without starting it.
- `-Operation Remove`: UAC if required by Windows, remove only this profile's
  task and persist `autoStart:false`, `elevatedStartup:false`. It does not stop
  the currently running lighting agent.
- `-CheckOnly`: read-only validation/plan; no UAC, files, tasks or registry
  mutations. `-NoStart` is invalid with StartOnce.

The caller gracefully stops and awaits the existing ordinary agent before
StartOnce (or Register without NoStart), keeps the editor open, then reconnects
its runtime client/event handlers. On confirmed UAC cancellation, it reconnects
or restarts the ordinary agent. No script kills RGB processes. On timeout or an
unknown outcome, inspect runtime and saved settings before choosing recovery;
elapsed time is not approval or proof of failure.

The wrapper prints one UTF-8 JSON result with `ok`, `cancelled`, `operation` and
`taskName`. Failures exit with code 1; callers should parse `stdout` even then.
`outcomeUnknown:true` means a completed mutation has not been ruled out. A
successful launch result means the bootstrap started, not that hardware
detection or profile replay finished; use the authenticated runtime connection
and native `hardware.status` for that proof.

The wrapper waits at most 120 seconds (`-TimeoutSeconds 5..120`) for an elevated
worker result file. Cancelling UAC is detected as Win32 error 1223. A deadline
and removable request file prevent a late UAC confirmation from executing an
expired request. Request/result files stay under the selected profile's
`launch-requests` directory and are cleaned after completed operations.

For `StartOnce -Restart`, the elevated worker first runs
`scripts/stop-background-runtime.mjs --data <path>` with the bundled Node. This
helper connects directly to the existing runtime descriptor (legacy pipe or
authenticated loopback TCP), reads its existing hardware status and snapshot,
then writes `artifacts/elevated-discovery-before-restart.json`. The artifact
omits authentication tokens, device serials, USB paths and saved profiles.
It sends one `shutdown` command and waits up to 15 seconds for the owner to
remove its descriptor; it never removes the descriptor itself or forcibly
kills a process. Failure, timeout or replacement by another owner prevents the
worker from launching a new agent. The request binds restart/mode flags, and
the worker checks expiry again before launching the replacement. The old
agent's own shutdown implementation remains responsible for native-core exit.

The task name is derived from the current Windows SID and canonical profile
path. It runs as the same interactive user at Highest. The worker validates
the approved package manifest and copies its listed files to
`%ProgramFiles%\Rayloom Runtime\<task>\<manifest hash>`. Only Administrators
and SYSTEM have write access. The task starts the GUI-subsystem Rayloom agent
from that directory. The agent runs the protected startup checks without a
console window. The ordinary startup entry then opens the native tray once the
background owner is ready. After updating a previously approved version, use
**Confirm memory access** in Settings to replace the older logon action.
Keep the original package accessible at the same path. If an update replaces
its manifest, Rayloom Settings asks for approval for the new build. Opening
the editor still starts the ordinary agent when the approval is out of date.
Turning off startup in Settings removes the scheduled task.

Before replacing an installed version, Setup checks whether an older
elevated task still points at its writable installation directory. Turn off
that startup option in the existing editor before rerunning Setup. The
profile and scenes can then be carried forward by Setup. Re-enable memory
access from the updated editor if needed.

Registration/removal preserves other settings, uses atomic replacement, and
attempts to roll back the previous task/settings if a step fails. Only the old
HKCU `LumenRGB` Run entry whose command exactly matches this launcher and data
directory is removed to avoid duplicate startup. Unrelated entries/tasks remain
untouched. No driver installation, firmware operation or persistent security
policy change is part of this flow.

## Verification scope

`node --test tests/background-startup.test.mjs` covers read-only planning,
Windows task arguments with Cyrillic, apostrophes and percent signs, task
identities, invalid paths, and mocked UAC cancellation and timeout. The
protected copy and its AtLogOn action still need an end-to-end test with real
UAC approval on a clean Windows installation.

On 2026-10-27 the user explicitly authorized elevated logon startup and confirmed
Windows UAC. The current-user AtLogOn / Highest task was registered and its
local action was inspected. Manual execution of that existing task from the
standard client successfully started an elevated native core. This verifies
registration and task execution, not an actual Windows reboot/logon. During
the verified profile-path migration the old task was removed and replaced by
one task pointing at the portable profile. PowerShell 5.1 atomic replacement
was also exercised against existing files after fixing null-string marshalling. See
0.5 verification for hardware and lifecycle results.
# Windows PowerShell 5.1 atomic writes

Both settings and result-file replacement pass `[NullString]::Value` as the
`System.IO.File.Replace` backup argument. PowerShell 5.1 can bind plain `$null`
to an empty string for that overload, which produces an invalid-path error
when an existing settings file is replaced. The regression test extracts only
the two write functions from the worker AST and replaces temporary existing
files under Windows PowerShell 5.1; it does not execute UAC or Task Scheduler
operations.
