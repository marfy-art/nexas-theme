// NEXUS for Windows: runs the share app without a black window, shows the desktop in a window of its own, and sits next to the clock.
using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

static class Nexus {
  const string Desk = "http://127.0.0.1:8791/", RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
  static NotifyIcon tray; static Process server; static bool leaving; static string root, last = "";
  [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr h);

  [STAThread] static void Main(string[] args) {
    bool first; using (new Mutex(true, "NEXUS-share-tray", out first)) {
      if (!first) { Show(); return; } // already next to the clock
      Application.EnableVisualStyles();
      root = Path.GetDirectoryName(Application.ExecutablePath);
      string app = Path.Combine(root, "..", "share", "server.mjs"); if (!File.Exists(app)) app = Path.Combine(root, "share", "server.mjs");
      if (!File.Exists(app)) { Say("The share folder is missing next to NEXUS.exe."); return; }
      if (!Hello() && !Start(Path.GetFullPath(app))) return;
      tray = new NotifyIcon { Icon = Draw(), Text = "NEXUS", Visible = true, ContextMenuStrip = Menu() };
      tray.MouseClick += (s, e) => { if (e.Button == MouseButtons.Left) Show(); };
      if (Array.IndexOf(args, "--quiet") < 0) Show();
      Application.Run(); tray.Visible = false;
    }
  }
  static ContextMenuStrip Menu() {
    var m = new ContextMenuStrip(); m.Items.Add("Open NEXUS", null, (s, e) => Show()); m.Items.Add("Open the folder with received files", null, (s, e) => Post("folder", 4000)); m.Items.Add(new ToolStripSeparator());
    var auto = new ToolStripMenuItem("Start with Windows") { CheckOnClick = true };
    auto.Click += (s, e) => { using (var k = Registry.CurrentUser.CreateSubKey(RunKey)) if (auto.Checked) k.SetValue("NEXUS", "\"" + Application.ExecutablePath + "\" --quiet"); else k.DeleteValue("NEXUS", false); };
    m.Opening += (s, e) => { using (var k = Registry.CurrentUser.OpenSubKey(RunKey)) auto.Checked = k != null && k.GetValue("NEXUS") != null; };
    m.Items.Add(auto); m.Items.Add(new ToolStripSeparator()); m.Items.Add("Quit", null, (s, e) => Quit()); return m;
  }
  static bool Start(string app) {
    var p = new ProcessStartInfo("node.exe", "\"" + app + "\" --no-open") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardError = true, WorkingDirectory = Path.GetDirectoryName(app) };
    try { server = Process.Start(p); } catch (System.ComponentModel.Win32Exception) { Say("NEXUS needs Node.js. Install it from nodejs.org, then open NEXUS again."); return false; }
    server.EnableRaisingEvents = true; server.ErrorDataReceived += (s, e) => { if (!string.IsNullOrEmpty(e.Data)) last = e.Data; }; server.BeginErrorReadLine();
    server.Exited += (s, e) => { if (!leaving && tray != null) tray.ShowBalloonTip(8000, "NEXUS stopped", "Quit NEXUS here and open it again.", ToolTipIcon.Warning); };
    for (int i = 0; i < 60; i++) { if (Hello()) return true; if (server.HasExited) break; Thread.Sleep(250); }
    Say("NEXUS did not start." + (last == "" ? "" : "\n\n" + last)); try { if (!server.HasExited) server.Kill(); } catch (InvalidOperationException) { } return false;
  }
  static HttpWebRequest Ask(string p, int ms) { var r = (HttpWebRequest)WebRequest.Create(Desk + p); r.Timeout = ms; r.Proxy = null; return r; }
  static bool Hello() { try { using (var a = Ask("api/hello", 900).GetResponse()) using (var t = new StreamReader(a.GetResponseStream())) return t.ReadToEnd().Contains("nexus-share"); } catch (WebException) { return false; } }
  static void Post(string what, int ms) { try { var r = Ask("api/" + what, ms); r.Method = "POST"; r.Headers["x-nexus"] = "1"; var b = new byte[] { 123, 125 }; r.ContentLength = 2; using (var s = r.GetRequestStream()) s.Write(b, 0, 2); r.GetResponse().Close(); } catch (WebException) { } }
  // Edge can show a page as a plain window without tabs. Without Edge the normal browser is used.
  static void Show() {
    string url = Desk + "desktop#share";
    foreach (var d in new[] { Environment.SpecialFolder.ProgramFilesX86, Environment.SpecialFolder.ProgramFiles }) {
      string edge = Path.Combine(Environment.GetFolderPath(d), @"Microsoft\Edge\Application\msedge.exe"); if (File.Exists(edge)) { Process.Start(edge, "--app=" + url + " --window-size=1280,820"); return; }
    }
    Process.Start(url);
  }
  // Asks the share app to end by itself, so the laptop's own Wi-Fi is switched off and set back first
  static void Quit() {
    leaving = true; tray.Text = "NEXUS is closing"; Post("quit", 4000);
    for (int i = 0; i < 120 && Hello(); i++) Thread.Sleep(250);
    try { if (server != null && !server.WaitForExit(3000)) server.Kill(); } catch (InvalidOperationException) { }
    Application.Exit();
  }
  static void Say(string t) { MessageBox.Show(t, "NEXUS", MessageBoxButtons.OK, MessageBoxIcon.Information); }
  static Icon Draw() {
    using (var b = new Bitmap(32, 32)) {
      using (var g = Graphics.FromImage(b)) using (var fill = new LinearGradientBrush(new Rectangle(0, 0, 32, 32), Color.FromArgb(127, 176, 196), Color.FromArgb(43, 111, 143), 45f)) using (var pen = new Pen(Color.White, 3.4f) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round }) using (var p = new GraphicsPath()) {
        g.SmoothingMode = SmoothingMode.AntiAlias; p.AddArc(1, 1, 14, 14, 180, 90); p.AddArc(17, 1, 14, 14, 270, 90); p.AddArc(17, 17, 14, 14, 0, 90); p.AddArc(1, 17, 14, 14, 90, 90); p.CloseFigure(); g.FillPath(fill, p); g.DrawLine(pen, 16, 24, 16, 9); g.DrawLines(pen, new[] { new Point(10, 15), new Point(16, 9), new Point(22, 15) });
      }
      IntPtr h = b.GetHicon(); var i = (Icon)Icon.FromHandle(h).Clone(); DestroyIcon(h); return i;
    }
  }
}
