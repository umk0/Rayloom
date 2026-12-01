# Hardware Sync on Windows

Hardware Sync can change lighting based on readings such as GPU temperature and CPU load. Ordinary effects and scenes work independently.

Rayloom includes LibreHardwareMonitor 0.9.6. Hardware Sync reads sensors through `Rayloom-Sensors.exe` and the Rayloom adapter. The Windows package includes the managed dependencies. [LibreHardwareMonitor source and documentation](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/tree/v0.9.6).

## Check for a sensor

Select real hardware in Settings, then open Hardware Sync under Extensions. If the device and sensor appear when you add a rule, they are ready to use. Virtual Studio provides a simulated sensor with a 50% reading so you can test the effect.

Available sensors depend on your hardware, Windows permissions and drivers. Some low-level sensors require elevated access or PawnIO. Rayloom does not install a driver, and you decide whether to approve an elevation request.

## Create a rule

1. Add a rule and select a device and sensor, such as GPU temperature.
2. Set color thresholds and choose the lighting zones that should respond.
3. Enable the rule and save it.

During an update or rollback, Setup switches the application version and its bundled sensor files together. A compatible library manually installed for an older version remains with that version until it is rotated out.
