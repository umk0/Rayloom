// SPDX-License-Identifier: GPL-2.0-or-later
using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Pipes;
using System.Reflection;
using System.Text;
using System.Web.Script.Serialization;

internal static class RayloomSensorHost
{
    public static int Main(string[] args)
    {
        if (args.Length != 1 || !args[0].StartsWith("rayloom-sensors-", StringComparison.Ordinal)) return 2;
        try
        {
            using (var pipe = new NamedPipeClientStream(".", args[0], PipeDirection.InOut))
            {
                pipe.Connect(3000);
                return Serve(pipe);
            }
        }
        catch (IOException) { return 1; }
        catch (TimeoutException) { return 1; }
    }

    private static int Serve(Stream pipe)
    {
        var encoding = new UTF8Encoding(false, true);
        var input = new StreamReader(pipe, encoding, false);
        var output = new StreamWriter(pipe, encoding) { AutoFlush = true };
        var json = new JavaScriptSerializer { MaxJsonLength = 1024 * 1024 };
        object provider = null;
        MethodInfo listSensors = null;
        MethodInfo readSensor = null;

        string request;
        while ((request = input.ReadLine()) != null)
        {
            try
            {
                if (provider == null)
                {
                    var file = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "lhwm-wrapper.dll");
                    var type = Assembly.LoadFrom(file).GetType("LHWMWrapperNameSpace.LHWMWrapper", true);
                    listSensors = type.GetMethod("GetHardwareSensorMap", Type.EmptyTypes);
                    readSensor = type.GetMethod("GetSensorValue", new[] { typeof(string) });
                    if (listSensors == null || readSensor == null)
                        throw new MissingMethodException("Unsupported sensor library.");
                    provider = type.GetMethod("GetInstance", Type.EmptyTypes).Invoke(null, null);
                }

                if (request == "list")
                {
                    var devices = (Dictionary<string, List<Tuple<string, string, string>>>)listSensors.Invoke(provider, null);
                    var rows = new List<string[]>();
                    foreach (var device in devices)
                        foreach (var sensor in device.Value)
                            rows.Add(new[] { device.Key, sensor.Item1, sensor.Item2, sensor.Item3 });
                    output.WriteLine(json.Serialize(new { sensors = rows }));
                }
                else if (request.StartsWith("read ", StringComparison.Ordinal))
                {
                    var reading = (float)readSensor.Invoke(provider, new object[] { request.Substring(5) });
                    double? value = float.IsNaN(reading) || float.IsInfinity(reading) ? (double?)null : reading;
                    output.WriteLine(json.Serialize(new { value = value }));
                }
                else
                    output.WriteLine(json.Serialize(new { error = "Unknown sensor request." }));
            }
            catch (Exception error)
            {
                output.WriteLine(json.Serialize(new { error = error.GetBaseException().Message }));
                if (provider == null) return 1;
            }
        }
        return 0;
    }
}
