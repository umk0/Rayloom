// SPDX-License-Identifier: GPL-2.0-or-later
using System;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;

internal static class UninstallDialog {
    private static readonly Color Background = Color.FromArgb(22, 24, 26);
    private static readonly Color TextColor = Color.FromArgb(244, 245, 239);
    private static readonly Color Muted = Color.FromArgb(181, 190, 185);
    private static readonly Color Accent = Color.FromArgb(219, 255, 105);

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);

    [STAThread]
    private static int Main(string[] args) {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        string action = args.Length > 0 ? args[0] : "confirm";
        string install = args.Length > 1 ? args[1] : AppDomain.CurrentDomain.BaseDirectory;
        var labels = NativeLocale.Load(Path.Combine(install, "current", "app"), NativeLocale.Profile(install), AppDomain.CurrentDomain.BaseDirectory);
        bool confirm = action == "confirm";
        using (var form = new Form())
        using (var icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath))
        using (var picture = icon.ToBitmap())
        using (var headingFont = new Font("Segoe UI", 13, FontStyle.Bold)) {
            form.Text = labels.Get("uninstall.window", "Uninstall Rayloom");
            form.Icon = icon;
            form.ClientSize = new Size(404, 180);
            form.StartPosition = FormStartPosition.CenterScreen;
            form.FormBorderStyle = FormBorderStyle.FixedDialog;
            form.MaximizeBox = false;
            form.MinimizeBox = false;
            form.AutoScaleMode = AutoScaleMode.Font;
            form.BackColor = Background;
            form.ForeColor = TextColor;
            form.Font = new Font("Segoe UI", 10);

            var mark = new PictureBox {
                Image = picture, SizeMode = PictureBoxSizeMode.Zoom,
                Bounds = new Rectangle(24, 30, 48, 48), TabStop = false,
            };
            var title = new Label {
                Text = confirm ? labels.Get("uninstall.confirm", "Uninstall Rayloom?") :
                    labels.Get("uninstall.error", "Could not uninstall Rayloom"),
                Bounds = new Rectangle(88, 27, 292, 28), Font = headingFont,
            };
            var explanation = new Label {
                Text = confirm ? labels.Get("uninstall.keepProfile", "Your scenes and settings will be kept.") : ErrorText(labels, action),
                Bounds = new Rectangle(88, 60, 292, 62), ForeColor = Muted,
            };
            form.Controls.AddRange(new Control[] { mark, title, explanation });

            if (confirm) {
                var no = AddButton(form, labels.Get("uninstall.no", "No"), 204, DialogResult.No, false);
                AddButton(form, labels.Get("uninstall.yes", "Yes"), 296, DialogResult.Yes, true);
                form.CancelButton = no;
                form.AcceptButton = no;
                form.ActiveControl = no;
            } else {
                var ok = AddButton(form, "OK", 296, DialogResult.OK, true);
                form.CancelButton = ok;
                form.AcceptButton = ok;
            }
            const int UseImmersiveDarkMode = 20;
            int dark = 1;
            DwmSetWindowAttribute(form.Handle, UseImmersiveDarkMode, ref dark, sizeof(int));
            return form.ShowDialog() == DialogResult.Yes ? 0 : 1;
        }
    }

    private static Button AddButton(Form form, string label, int x, DialogResult result, bool primary) {
        var button = new Button {
            Text = label, DialogResult = result, FlatStyle = FlatStyle.Flat,
            Bounds = new Rectangle(x, 122, 84, 36),
            BackColor = primary ? Accent : Color.FromArgb(42, 48, 45),
            ForeColor = primary ? Color.FromArgb(28, 38, 20) : TextColor,
        };
        button.FlatAppearance.BorderColor = primary ? Accent : Color.FromArgb(77, 89, 82);
        button.FlatAppearance.MouseOverBackColor = primary ? Color.FromArgb(232, 255, 158) : Color.FromArgb(54, 64, 58);
        form.Controls.Add(button);
        return button;
    }

    private static string ErrorText(NativeLocale labels, string error) {
        switch (error) {
            case "busy":
                return labels.Get("uninstall.busy",
                         "Quit Rayloom and its background engine, then try again.");
            case "startup":
                return labels.Get("uninstall.startup",
                         "Could not disable startup. Check the Windows permission prompt and try again.");
            default:
                return labels.Get("uninstall.failed",
                         "Make sure Rayloom is closed. Your profile was kept.");
        }
    }
}
