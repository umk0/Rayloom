# Installing and updating Rayloom on Windows

Run `Rayloom-Setup-X.Y.Z.exe` after fully exiting Rayloom and its background engine. Setup installs per user, creates a Start menu shortcut and adds Rayloom to Windows Installed Apps. It opens Rayloom after a successful install.

A fresh installation uses `%LOCALAPPDATA%\Programs\Rayloom` for the application and `%LOCALAPPDATA%\Rayloom` for the profile. Setup reuses the saved paths for an existing registered installation. The setup window follows the first supported preferred Windows language. On a new profile, you can separately choose RGB memory access and startup with Windows.

## Update from the app

Open **Settings → Updates**. Rayloom checks published stable releases on GitHub at startup and every six hours. On an installed Windows x64 copy, selecting **Update and restart** downloads the installer, verifies its size and SHA-256, stops the background engine and starts Setup. Portable and other platform copies offer to open the release page.

Windows Setup keeps the current and previous application versions in separate version directories. It checks the package manifest before switching versions. Profile files, scene layouts and diagnostic logs live outside the version directories. An interrupted download can be retried without stopping the editor or engine.

## Transfer settings to another Windows installation

1. Save your changes. Open **Settings → Transfer settings → Export settings** and choose a shared drive or a USB drive.
2. On the other Windows installation, run Setup, select **Import settings folder** and choose the full `Rayloom-profile-…` folder created by Rayloom.
3. On first launch, choose whether Rayloom should start with Windows. If you use RGB memory, approve access on that Windows installation.

The export includes saved layouts, scenes, LED templates and calibrations, remembered devices, localization and plugin settings. It omits caches, logs, Windows permissions and runtime credentials. The import option is offered during a fresh installation with an empty destination profile.

## Migrate a portable profile or roll back

Fully exit the editor and its background engine before migrating a live portable profile. On the first installation, you can also pass an absolute path to a profile folder. Use `/ROLLBACK` with Setup to restore the previous installed version.

```powershell
Start-Process -FilePath .\Rayloom-Setup-X.Y.Z.exe -ArgumentList '/PROFILE="C:\Path to old profile"'
& .\Rayloom-Setup-X.Y.Z.exe /ROLLBACK
```

Backup your profile before trying a preview build if it contains scenes you rely on.

## Uninstall

Open **Installed Apps → Rayloom → Uninstall**. Choose **Yes** to remove Rayloom and its startup registration, or **No** to cancel. Scenes, layouts and settings remain in the profile. If Windows requests permission to remove an elevated startup task, review the prompt before accepting.

## RGB memory and hardware sensors

Some Windows SMBus controllers require PawnIO and Windows approval. Install PawnIO from its official site if your hardware needs it. In Rayloom, open the background settings, allow RGB memory access and confirm the Windows prompt. Rescan devices to check for supported modules. Technical diagnostics show the runtime's access and detected buses. [Official PawnIO installer](https://pawnio.eu/).

For temperature and load-driven effects, see [Hardware Sync on Windows](HARDWARE-SYNC-WINDOWS.md).

## Build and verification

Follow the [contributor guide](../CONTRIBUTING.md) to build the installer. The [release guide](RELEASING.md) documents the asset names and checksum contract. The CI package check verifies the embedded manifest, installer interface and presence of the uninstaller. Check clean installation, upgrade, uninstallation and rollback on a Windows machine before publishing a release.
