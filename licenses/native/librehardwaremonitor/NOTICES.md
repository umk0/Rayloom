# Windows sensor provider

The Windows package includes the managed library from the official
[LibreHardwareMonitor 0.9.6 release](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/releases/tag/v0.9.6).
The [source at v0.9.6](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/tree/v0.9.6)
is available under the Mozilla Public License 2.0. See the accompanying
`MPL-2.0.txt` and upstream `THIRD-PARTY-NOTICES.txt`.

- `BlackSharp.Core.dll`, `DiskInfoToolkit.dll`, and `RAMSPDToolkit-NDD.dll`
  by Blacktempel use MPL-2.0. Corresponding sources and versions are available
  from the [BlackSharp.Core](https://www.nuget.org/packages/BlackSharp.Core/1.0.7),
  [DiskInfoToolkit](https://www.nuget.org/packages/DiskInfoToolkit/1.1.2), and
  [RAMSPDToolkit-NDD](https://www.nuget.org/packages/RAMSPDToolkit-NDD/1.4.2)
  package pages and their source repository links.
- `HidSharp.dll` is copyright 2010–2025 James Bellinger under Apache 2.0.
  See `Apache-2.0.txt` and the [HidSharp 2.6.4 package](https://www.nuget.org/packages/HidSharp/2.6.4).
- `System.Buffers.dll`, `System.Memory.dll`, `System.Numerics.Vectors.dll`
  and `System.Runtime.CompilerServices.Unsafe.dll` are Microsoft .NET
  Foundation components under MIT. See `dotnet-MIT.txt` and the
  [.NET source repository](https://github.com/dotnet/runtime).
- The `lhwm-wrapper.dll` in this package is built from Rayloom's
  `plugins/hardware-sync/RayloomSensorAdapter.cs` under GPL-2.0-or-later.

The package contains the listed managed DLLs. It does not redistribute the
LibreHardwareMonitor desktop executable or the PawnIO installer.
