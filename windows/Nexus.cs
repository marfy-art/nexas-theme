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
  static NotifyIcon tray; static Process server; static bool leaving; static readonly System.Collections.Generic.List<Theme> themes = new System.Collections.Generic.List<Theme>(); static bool on; static string screens; static DateTime shown; static string root, last = "";
  [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr h);

  [STAThread] static void Main(string[] args) {
    if (args.Length > 1 && args[0] == "--guard") { Bar.Guard(int.Parse(args[1]), Once); return; }
    if (args.Length > 0 && args[0] == "--restore") { Bar.Guard(0, Once); return; }
    bool first; using (new Mutex(true, Once, out first)) using (var call = new EventWaitHandle(false, EventResetMode.AutoReset, Once + "-show")) {
      if (!first) { call.Set(); return; } // already running: that one shows the theme
      Dpi.Aware(); Application.EnableVisualStyles();
      root = Path.GetDirectoryName(Application.ExecutablePath);
      string app = Path.Combine(root, "..", "share", "server.mjs"); if (!File.Exists(app)) app = Path.Combine(root, "share", "server.mjs");
      if (!File.Exists(app)) { Say("The share folder is missing next to NEXUS.exe."); return; }
      if (!Hello() && !Start(Path.GetFullPath(app))) return;
      tray = new NotifyIcon { Icon = Draw(), Text = "NEXUS", Visible = true, ContextMenuStrip = Menu() };
      tray.MouseClick += (s, e) => { if (e.Button == MouseButtons.Left) Show(); };
      ui = new Control(); ui.CreateControl(); var h = ui.Handle; ThreadPool.RegisterWaitForSingleObject(call, (o, t) => ui.BeginInvoke((Action)Show), null, -1, false);
      if (Array.IndexOf(args, "--quiet") < 0) Show();
      var see = new System.Windows.Forms.Timer { Interval = 2500 }; see.Tick += (s, e) => Watch(); see.Start();
      Ask.Listen(); Application.Run(); Ask.Stop(); tray.Visible = false;
    }
  }
  static Control ui; static void StartKey() { if (Dock.Page == null || !Dock.Page(Screen.FromPoint(Cursor.Position).DeviceName, "apps")) Dock.Start(); }
  static ContextMenuStrip Menu() {
    var m = new ContextMenuStrip(); m.Items.Add("Show or hide all windows", null, (s, e) => Wins.Desktop()); m.Items.Add("Task Manager", null, (s, e) => { try { Process.Start("taskmgr.exe"); } catch (System.ComponentModel.Win32Exception) { } }); m.Items.Add(new ToolStripSeparator()); var show = new ToolStripMenuItem("NEXUS theme on the desktop"); show.Click += (s, e) => { if (!on) Show(); else Off(); }; m.Items.Add(show); var bar = new ToolStripMenuItem("Use the NEXUS taskbar"); bar.Click += (s, e) => { Bar.Wanted = !Bar.Wanted; if (on) { Off(); Show(); } }; m.Items.Add(bar); var win = new ToolStripMenuItem("Windows key opens the NEXUS Start"); win.Click += (s, e) => { WinKey.Wanted = !WinKey.Wanted; if (!WinKey.Wanted) WinKey.Off(); else if (on && Bar.Wanted) WinKey.On(ui, StartKey); }; m.Items.Add(win); var peek = new ToolStripMenuItem("Show the Windows taskbar for 15 seconds"); peek.Click += (s, e) => Bar.Peek(); m.Items.Add(peek); var top = new ToolStripMenuItem("Always show the island over windows"); top.Click += (s, e) => Isle.Always = !Isle.Always; m.Items.Add(top); var pop = new ToolStripMenuItem("Also show the Windows popups in the corner"); pop.Click += (s, e) => Isle.Popups = !Isle.Popups; m.Items.Add(pop); m.Items.Add("Open the Windows Start menu", null, (s, e) => Dock.Start()); m.Items.Add("Ask Claude or ChatGPT (Ctrl+Alt+A)", null, (s, e) => global::Ask.Open()); m.Items.Add("Open NEXUS in a window", null, (s, e) => Window()); m.Items.Add("Open the folder with received files", null, (s, e) => Post("folder", 4000)); m.Items.Add(new ToolStripSeparator());
    var auto = new ToolStripMenuItem("Start with Windows") { CheckOnClick = true };
    auto.Click += (s, e) => { using (var k = Registry.CurrentUser.CreateSubKey(RunKey)) if (auto.Checked) k.SetValue("NEXUS", "\"" + Application.ExecutablePath + "\""); else k.DeleteValue("NEXUS", false); };
    m.Opening += (s, e) => { show.Checked = on; top.Checked = Isle.Always; pop.Checked = Isle.Popups; peek.Enabled = on && Bar.Wanted; bar.Checked = Bar.Wanted; win.Checked = WinKey.Wanted; win.Enabled = Bar.Wanted; using (var k = Registry.CurrentUser.OpenSubKey(RunKey)) auto.Checked = k != null && k.GetValue("NEXUS") != null; };
    m.Items.Add(auto); m.Items.Add(new ToolStripSeparator()); m.Items.Add("Quit", null, (s, e) => Quit()); return m;
  }
  static bool Start(string app) {
    var p = new ProcessStartInfo(File.Exists(Path.Combine(root, "node.exe")) ? Path.Combine(root, "node.exe") : "node.exe", "\"" + app + "\" --no-open --wait") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardError = true, WorkingDirectory = Path.GetDirectoryName(app) };
    try { server = Process.Start(p); } catch (System.ComponentModel.Win32Exception) { Say("NEXUS needs Node.js. Install it from nodejs.org, then open NEXUS again."); return false; }
    server.EnableRaisingEvents = true; server.ErrorDataReceived += (s, e) => { if (!string.IsNullOrEmpty(e.Data)) last = e.Data; }; server.BeginErrorReadLine();
    server.Exited += (s, e) => { if (!leaving && tray != null) tray.ShowBalloonTip(8000, "NEXUS stopped", "Quit NEXUS here and open it again.", ToolTipIcon.Warning); };
    for (int i = 0; i < 60; i++) { if (Hello()) return true; if (server.HasExited) break; Thread.Sleep(250); }
    Say("NEXUS did not start." + (last == "" ? "" : "\n\n" + last)); try { if (!server.HasExited) server.Kill(); } catch (InvalidOperationException) { } return false;
  }
  static HttpWebRequest Req(string p, int ms) { var r = (HttpWebRequest)WebRequest.Create(Desk + p); r.Timeout = ms; r.Proxy = null; return r; }
  static bool Hello() { try { using (var a = Req("api/hello", 900).GetResponse()) using (var t = new StreamReader(a.GetResponseStream())) return t.ReadToEnd().Contains("nexus-share"); } catch (WebException) { return false; } }
  internal static string Get(string p) { using (var a = Req(p, 3000).GetResponse()) using (var t = new StreamReader(a.GetResponseStream())) return t.ReadToEnd(); }
  internal static void Post(string what, int ms, string body = "{}") { try { var r = Req("api/" + what, ms); r.Method = "POST"; r.Headers["x-nexus"] = "1"; var b = System.Text.Encoding.UTF8.GetBytes(body); r.ContentLength = b.Length; using (var s = r.GetRequestStream()) s.Write(b, 0, b.Length); r.GetResponse().Close(); } catch (WebException) { } }
  static string Screens() { return string.Join("|", Array.ConvertAll(Screen.AllScreens, s => s.DeviceName + s.Bounds + Dpi.Of(s))); }
  static void Show() {
    if (on) return;
    if (Theme.Edge() == null) { Window(); return; } // the theme is drawn by Edge
    on = true; shown = DateTime.Now; screens = Screens(); var l = Wins.Screens(); Next(l, 0);
    Bar.Hide(); if (Bar.Wanted) { Dock.Menu = tray.ContextMenuStrip; Dock.Ask = () => themes.Count > 0 ? themes[0].Tint : Dock.Tint; Dock.Of = d => themes.Find(t => t.Device == d); Dock.Page = (d, id) => { int i = themes.FindIndex(t => t.Device == d); if (i < 0 || !themes[i].Ready) return false; bool show = Isle.Front(d); themes[i].Type(); ThreadPool.QueueUserWorkItem(_ => Post("page", 4000, "{\"open\":\"" + id + "\",\"show\":" + (show ? "true" : "false") + ",\"n\":" + (i + 1) + "}")); return true; }; Dock.Open(l); WinKey.On(ui, StartKey); }
    Isle.Open(l, d => themes.Find(t => t.Device == d));
  }
  // One screen after the other: the first one starts Edge, the others are more windows of it
  static void Next(System.Collections.Generic.List<Screen> l, int i) {
    if (i >= l.Count) return;
    var t = new Theme(Theme.Edge(), Desk + "desktop?" + (i + 1) + "#theme" + (Bar.Wanted ? ";bar" : "") + string.Concat(l.ConvertAll(s => ";" + s.Bounds.X + "," + s.Bounds.Y + "," + s.Bounds.Width + "," + s.Bounds.Height)), Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), Once), l[i]); themes.Add(t);
    t.Lost += () => { bool soon = (DateTime.Now - shown).TotalSeconds < 60; Off(); if (!soon) Show(); else tray.ShowBalloonTip(8000, "The NEXUS theme closed", "Click the NEXUS icon to put it back.", ToolTipIcon.Info); };
    t.Show(); var w = new System.Windows.Forms.Timer { Interval = 200 }; w.Tick += (s, e) => { if (t.IsDisposed || !themes.Contains(t)) w.Dispose(); else if (t.Ready) { w.Dispose(); Next(l, i + 1); } }; w.Start();
  }
  // A monitor was plugged in or out
  static void Watch() { if (on && screens != Screens()) { Off(); Show(); } }
  static void Off() { on = false; WinKey.Off(); Isle.CloseAll(); Dock.CloseAll(); var l = new System.Collections.Generic.List<Theme>(themes); themes.Clear(); Theme.EndAll(l); Bar.Restore(); }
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
