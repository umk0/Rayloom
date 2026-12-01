# Platform support

| Platform | Build path | Acceptance required |
| --- | --- | --- |
| Windows x64 | Windows Setup and portable ZIP | Clean install, upgrade, rollback, virtual controller and representative real RGB devices. |
| Windows ARM64 | Source checks on Windows 11 ARM64 | Native Qt, compiler/runtime, HID and USB inputs, memory access, Setup and update assets on ARM64. Test x64 emulation separately. |
| Windows x86 (32-bit) | Outside the current Electron support range | [Electron 45 release notes](https://releases.electronjs.org/release/v45.0.0). |
| Linux x64 and ARM64 | Experimental Ubuntu 24.04 source build | Virtual smoke test on each runner. Physical device access, distribution packaging and desktop integration need separate acceptance. |
| Windows 7, 8, 8.1 | Outside the current Electron support range | [Electron platform notice](https://www.electronjs.org/blog/windows-7-to-8-1-deprecation-notice). |
| macOS | Community contribution | Platform-specific maintenance and a contributor with test hardware. |

CI runner support is not the same as equivalent device support. On Linux, run as a regular user and use the appropriate upstream OpenRGB udev rules and device-group permissions. Avoid running the desktop application as root.

## Windows ARM64 port

Source CI runs on a native Windows 11 ARM64 runner. A release needs matching ARM64 builds of the Qt libraries, RGB core, plugins, standalone Node binary and Windows launchers. The Windows bootstrap and artifact manifest currently pin x64 dependencies. Extend the lock with ARM64-specific inputs and checksums before adding a packaging lane. Verify each USB, HID and low-level memory dependency against its upstream ARM64 support and test x64 emulation separately.

Once a native package is available, add architecture-specific installer assets and have the updater select them by platform and architecture. The existing x64 asset name remains the compatibility contract for installed x64 copies.

## Linux build

On Ubuntu 24.04 install:

```sh
sudo apt-get install build-essential cmake ninja-build curl pkg-config qmake6 qt6-base-dev qt6-tools-dev-tools qt6-tools-dev qt6-5compat-dev qt6-multimedia-dev qt6-svg-dev libusb-1.0-0-dev libhidapi-dev libgl-dev libglib2.0-dev libgtop2-dev libsensors-dev libpulse-dev libopenal-dev libpipewire-0.3-dev xvfb
npm ci
bash scripts/build-linux.sh
xvfb-run -a node scripts/test-linux-native.mjs
RAYLOOM_MODE=virtual npm start
```

The experimental package uses system Qt and a system Node.js 24 executable for the background process. Windows-only sensor and startup helpers are outside this Linux build.
