# Rayloom

Open-source RGB lighting for your PC and the space around it. Arrange your devices in a 2D or 3D workspace, apply effects across zones, and save the result as a scene.

[Русский README](README.ru.md) · [Website](https://umk0.github.io/Rayloom/) · [Releases](https://github.com/umk0/Rayloom/releases) · [Report a bug](https://github.com/umk0/Rayloom/issues/new/choose) · [Contributing](CONTRIBUTING.md)

## Get started

1. Open [GitHub Releases](https://github.com/umk0/Rayloom/releases) and choose a release with a Windows installer. If no installer is attached, build from source using the contributor guide.
2. Run `Rayloom-Setup-<version>.exe`. RGB memory access and Windows startup are separate choices on the first launch.
3. Choose a lighting group and an effect, then select **Apply**. Use **Virtual Studio** in Settings to try the editor without controlling real hardware.

Rayloom checks GitHub Releases at startup and periodically while open. On supported Windows installations, it offers the update, verifies the installer against the published SHA-256 checksum, and asks before installing it.

## What you can do

- Arrange strips, rings and matrices in 2D or 3D, calibrate RGB order, and group specific zones.
- Save layouts and scenes. The background engine can keep lighting active after the editor closes.
- Create Canvas effects and use the built-in effects and extensions for scheduling, hardware monitoring, and network integrations.
- Try changes against a virtual controller before using physical hardware.

## Platform support

| Platform | Status |
| --- | --- |
| Windows 10 and 11, x64 | Current Windows package target. Device support varies by controller and access permissions. |
| Windows ARM64 | Source checks on a native ARM64 runner. The native package is a porting target. |
| Windows x86 (32-bit) | Outside the support range of the current Electron runtime. |
| Linux x64 and ARM64 | Experimental source builds. Virtual controller CI and physical device testing are tracked separately. |
| Windows 7, 8 and 8.1 | Outside the support range of the current Electron runtime. |
| macOS | Community contributions are welcome. |

See the [platform matrix](docs/PLATFORMS.md) and [contributor guide](CONTRIBUTING.md) for build and testing details.

## Contribute

Start with an [issue](https://github.com/umk0/Rayloom/issues), a small pull request, a translation, or a hardware test. English is the working language for the public repository. Russian bug reports are welcome.

Rayloom is licensed under [GPL-2.0-or-later](LICENSE) and builds on OpenRGB and its plugin ecosystem. Bundled components retain their [license notices](licenses/native/NOTICES.md).
