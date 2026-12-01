// SPDX-License-Identifier: GPL-2.0-or-later
using System;
using System.Collections.Generic;
using LibreHardwareMonitor.Hardware;

// Keep the ABI used by Rayloom-Sensors.exe and the identifiers used by saved rules.
namespace LHWMWrapperNameSpace
{
    public sealed class LHWMWrapper : IDisposable
    {
        private readonly Computer computer;
        private readonly Dictionary<string, ISensor> sensors = new Dictionary<string, ISensor>(StringComparer.Ordinal);

        private LHWMWrapper()
        {
            computer = new Computer
            {
                IsCpuEnabled = true, IsGpuEnabled = true, IsMemoryEnabled = true,
                IsMotherboardEnabled = true, IsControllerEnabled = true,
                IsNetworkEnabled = true, IsStorageEnabled = true
            };
            computer.Open();
        }

        public static LHWMWrapper GetInstance() { return new LHWMWrapper(); }

        public Dictionary<string, List<Tuple<string, string, string>>> GetHardwareSensorMap()
        {
            sensors.Clear();
            var groups = new Dictionary<string, List<Tuple<string, string, string>>>(StringComparer.Ordinal);
            foreach (var hardware in computer.Hardware) Collect(hardware, groups);
            return groups;
        }

        private void Collect(IHardware hardware, Dictionary<string, List<Tuple<string, string, string>>> groups)
        {
            hardware.Update();
            var rows = new List<Tuple<string, string, string>>();
            foreach (var sensor in hardware.Sensors)
            {
                var id = sensor.Identifier.ToString();
                if (sensors.ContainsKey(id)) continue;
                sensors.Add(id, sensor);
                rows.Add(Tuple.Create(sensor.Name, sensor.SensorType.ToString(), id));
            }
            if (rows.Count > 0) groups.Add(hardware.Name + " : " + hardware.Identifier, rows);
            foreach (var child in hardware.SubHardware) Collect(child, groups);
        }

        public float GetSensorValue(string identifier)
        {
            ISensor sensor;
            if (!sensors.TryGetValue(identifier, out sensor)) return float.NaN;
            sensor.Hardware.Update();
            return sensor.Value ?? float.NaN;
        }

        public void Dispose() { computer.Close(); }
    }
}
