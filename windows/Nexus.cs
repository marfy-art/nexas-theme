// NEXUS for Windows: runs the share app without a black window, puts the NEXUS desktop where the Windows one is (Theme.cs), and sits next to the clock.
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
#if TEST
  const string Desk = "http://127.0.0.1:18791/", Once = "NEXUS-theme-test",
#else
  const string Desk = "http://127.0.0.1:8791/", Once = "NEXUS-theme",
#endif
    RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
  static NotifyIcon tray; static Process server; static bool leaving; static Theme theme; static DateTime shown; static string root, last = "";
  [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr h);

  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

  [STAThread] static void Main(string[] args) {
    if (args.Length > 1 && args[0] == "--guard") { Bar.Guard(int.Parse(args[1]), Once); return; }
    if (args.Length > 0 && args[0] == "--restore") { Bar.Guard(0, Once); return; }
    bool first; using (new Mutex(true, Once, out first)) using (var call = new EventWaitHandle(false, EventResetMode.AutoReset, Once + "-show")) {
      if (!first) { call.Set(); return; } // already running: that one shows the theme
      SetProcessDPIAware(); Application.EnableVisualStyles();
      root = Path.GetDirectoryName(Application.ExecutablePath);
      string app = Path.Combine(root, "..", "share", "server.mjs"); if (!File.Exists(app)) app = Path.Combine(root, "share", "server.mjs");
      if (!File.Exists(app)) { Say("The share folder is missing next to NEXUS.exe."); return; }
      if (!Hello() && !Start(Path.GetFullPath(app))) return;
      tray = new NotifyIcon { Icon = Draw(), Text = "NEXUS", Visible = true, ContextMenuStrip = Menu() };
      tray.MouseClick += (s, e) => { if (e.Button == MouseButtons.Left) Show(); };
      var ui = new Control(); ui.CreateControl(); var h = ui.Handle; ThreadPool.RegisterWaitForSingleObject(call, (o, t) => ui.BeginInvoke((Action)Show), null, -1, false);
      if (Array.IndexOf(args, "--quiet") < 0) Show();
      Application.Run(); tray.Visible = false;
    }
  }
  static ContextMenuStrip Menu() {
    var m = new ContextMenuStrip(); var on = new ToolStripMenuItem("NEXUS theme on the desktop"); on.Click += (s, e) => { if (theme == null) Show(); else Off(); }; m.Items.Add(on); var bar = new ToolStripMenuItem("Hide the Windows taskbar"); bar.Click += (s, e) => { Bar.Wanted = !Bar.Wanted; if (!Bar.Wanted) Bar.Restore(); else if (theme != null) Bar.Hide(); }; m.Items.Add(bar); m.Items.Add("Open NEXUS in a window", null, (s, e) => Window()); m.Items.Add("Open the folder with received files", null, (s, e) => Post("folder", 4000)); m.Items.Add(new ToolStripSeparator());
    var auto = new ToolStripMenuItem("Start with Windows") { CheckOnClick = true };
    auto.Click += (s, e) => { using (var k = Registry.CurrentUser.CreateSubKey(RunKey)) if (auto.Checked) k.SetValue("NEXUS", "\"" + Application.ExecutablePath + "\""); else k.DeleteValue("NEXUS", false); };
    m.Opening += (s, e) => { on.Checked = theme != null; bar.Checked = Bar.Wanted; using (var k = Registry.CurrentUser.OpenSubKey(RunKey)) auto.Checked = k != null && k.GetValue("NEXUS") != null; };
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
  static void Show() {
    if (theme != null) return;
    string edge = Theme.Edge(); if (edge == null) { Window(); return; } // the theme is drawn by Edge
    shown = DateTime.Now; theme = new Theme(edge, Desk + "desktop#theme", Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), Once));
    theme.Lost += () => { bool soon = (DateTime.Now - shown).TotalSeconds < 60; Off(); if (!soon) Show(); else tray.ShowBalloonTip(8000, "The NEXUS theme closed", "Click the NEXUS icon to put it back.", ToolTipIcon.Info); };
    theme.Show(); Bar.Hide();
  }
  static void Off() { var t = theme; theme = null; if (t != null) t.End(); Bar.Restore(); }
  static void Window() { string edge = Theme.Edge(), url = Desk + "desktop#share"; if (edge == null) Process.Start(url); else Process.Start(edge, "--app=" + url + " --window-size=1280,820"); }
  // Asks the share app to end by itself, so the laptop's own Wi-Fi is switched off and set back first
  static void Quit() {
    leaving = true; tray.Text = "NEXUS is closing"; Off(); Post("quit", 4000);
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
