// SPDX-License-Identifier: GPL-2.0-or-later
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

internal sealed class NativeLocale {
    private readonly List<Dictionary<string, object>> catalogs;

    private NativeLocale(List<Dictionary<string, object>> catalogs) { this.catalogs = catalogs; }

    private static Dictionary<string, object> Read(string file) {
        try {
            if (new FileInfo(file).Length <= 1024 * 1024)
                return new JavaScriptSerializer { MaxJsonLength = 1024 * 1024 }
                    .Deserialize<Dictionary<string, object>>(File.ReadAllText(file, Encoding.UTF8));
        } catch (IOException) { } catch (UnauthorizedAccessException) { }
          catch (ArgumentException) { } catch (InvalidOperationException) { }
        return null;
    }

    private static void AddCatalog(List<Dictionary<string, object>> catalogs, string directory, string code) {
        if (String.IsNullOrEmpty(directory)) return;
        var catalog = Read(Path.Combine(directory, code + ".json"));
        object name, translations;
        if (catalog != null && catalog.TryGetValue("name", out name) && !String.IsNullOrWhiteSpace(name as string) &&
            catalog.TryGetValue("messages", out translations) && translations is Dictionary<string, object>)
            catalogs.Add((Dictionary<string, object>)translations);
    }

    public static string Profile(string installRoot) {
        if (!String.IsNullOrEmpty(installRoot)) {
            try {
                string marker = Path.Combine(installRoot, "profile-path.txt");
                if (new FileInfo(marker).Length <= 32768) {
                    string selected = File.ReadAllText(marker, Encoding.UTF8).Trim();
                    if (Path.IsPathRooted(selected) && !selected.StartsWith(@"\\", StringComparison.Ordinal)) return selected;
                }
            } catch (IOException) { } catch (UnauthorizedAccessException) { } catch (ArgumentException) { }
        }
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Rayloom");
    }

    public static NativeLocale Load(string appRoot, string profile, string packagedFallback = null) {
        string bundled = Path.Combine(appRoot, "shared", "locales"), user = Path.Combine(profile, "locales");
        var preferences = Read(Path.Combine(profile, "locale.json"));
        object value;
        string code = preferences != null && preferences.TryGetValue("choice", out value) ? value as string : null;
        if (String.IsNullOrEmpty(code) || !Regex.IsMatch(code, @"\A[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*\z"))
            code = CultureInfo.CurrentUICulture.Name;
        var available = new List<Dictionary<string, object>>();
        var tags = new List<string>();
        if (!String.IsNullOrEmpty(code)) {
            tags.Add(code);
            var split = code.Split('-');
            if (split.Length > 2 && split[1].Length == 4) tags.Add(split[0] + "-" + split[1]);
            if (split.Length > 1) tags.Add(split[0]);
        }
        if (!tags.Contains("en")) tags.Add("en");
        foreach (string tag in tags) {
            AddCatalog(available, user, tag);
            AddCatalog(available, bundled, tag);
            AddCatalog(available, packagedFallback, tag);
        }
        return new NativeLocale(available);
    }

    public string Get(string key, string fallback = "Rayloom") {
        object value;
        foreach (var catalog in catalogs)
            if (catalog.TryGetValue(key, out value) && !String.IsNullOrWhiteSpace(value as string)) return (string)value;
        return fallback;
    }
}
