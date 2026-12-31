// Puts the NEXUS page where the Windows desktop is: over the wallpaper and icons, under every window, above the taskbar's edge.
// Nothing in Windows is changed, so when NEXUS ends, even by a crash, the normal desktop is simply there again.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

class Theme : Form {
  const int BOTTOM = 1, NOZORDER = 4, HIDEWINDOW = 0x80, NOMOVE = 2, NOSIZE = 1, NOACTIVATE = 16, FRAMECHANGED = 32, SHOWWINDOW = 64;
  [StructLayout(LayoutKind.Sequential)] struct POS { public IntPtr hwnd, after; public int x, y, cx, cy; public int flags; }
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
  delegate bool Each(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, Each f, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string c, string t);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern IntPtr SetParent(IntPtr h, IntPtr p);
  [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] static extern IntPtr GetLong(IntPtr h, int i);
  [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")] static extern IntPtr SetLong(IntPtr h, int i, IntPtr v);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, int f);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr a, string n);
  [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr j, int c, IntPtr p, int n);
  [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr j, IntPtr p);

  [DllImport("kernel32.dll")] static extern bool IsProcessInJob(IntPtr p, IntPtr j, out bool yes);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);

  Process edge; readonly string name; readonly Timer look = new Timer { Interval = 60 }; readonly Stopwatch since = Stopwatch.StartNew(); IntPtr page; int settle;
  public event Action Lost; bool closing;

  public static string Edge() {
    foreach (var d in new[] { Environment.SpecialFolder.ProgramFilesX86, Environment.SpecialFolder.ProgramFiles }) { string e = Path.Combine(Environment.GetFolderPath(d), @"Microsoft\Edge\Application\msedge.exe"); if (File.Exists(e)) return e; }
    return null;
  }
  static readonly HashSet<IntPtr> taken = new HashSet<IntPtr>(); readonly string device;
  // The island can bring the desktop over the windows for a moment
  public string Device { get { return device; } } public bool Up { get; private set; } bool lifting;
  public void Lift(bool yes, bool take = true) { if (Up == yes || closing) return; Up = yes; Place(); if (yes && take) Activate(); }
  // Once it has had the keyboard, Windows may give it the "on top" mark and still leave it under a big window (it puts it behind a hidden helper window of its own).
  // So the place is said outright (WndProc), and looked at again while it is up.
  void Place() { lifting = true; SetWindowPos(Handle, (IntPtr)(Up ? -1 : BOTTOM), 0, 0, 0, 0, NOMOVE | NOSIZE | NOACTIVATE); lifting = false; }
  public void Stay() { if (!Up || closing) return; var a = Bounds; bool under = false; EnumWindows((h, l) => { if (h == Handle) return false; RECT r; if (!GetWindowRect(h, out r) || r.R - r.L < 200 || r.B - r.T < 120 || (GetLong(h, -20).ToInt64() & 8) != 0 || !Wins.Real(h) || Wins.IsIconic(h)) return true; under = Rectangle.FromLTRB(r.L, r.T, r.R, r.B).IntersectsWith(a); return !under; }, IntPtr.Zero); if (under) Place(); }
  // The title says it all: "NEXUS desktop #46545f quiet full front go |files,share,settings-|". A minus: that window is minimised.
  string Title { get { var t = new StringBuilder(300); if (page != IntPtr.Zero) GetWindowText(page, t, 300); return t.ToString(); } }
  bool Says(string s) { var t = Title; int i = t.IndexOf('|'); return (i < 0 ? t : t.Substring(0, i)).Contains(s); }
  public bool Quiet { get { return Says(" quiet"); } } public bool Full { get { return Says(" full"); } } public bool Wants { get { return Says(" front"); } } public bool Tray { get { return Says(" tray"); } } public bool Launching { get { return Says(" go"); } }
  public string[] Open { get { var p = Title.Split('|'); return p.Length > 1 && p[1] != "" ? p[1].Split(',') : new string[0]; } }
  public bool Ready { get { return page != IntPtr.Zero; } }
  // The page puts its colour in its title: "NEXUS desktop #46545f"
  public Color Tint { get { var t = new StringBuilder(120); if (page != IntPtr.Zero) GetWindowText(page, t, 120); int i = t.ToString().IndexOf('#'), c; return i > 0 && t.Length >= i + 7 && int.TryParse(t.ToString(i + 1, 6), System.Globalization.NumberStyles.HexNumber, null, out c) ? Color.FromArgb(255, Color.FromArgb(c)) : global::Dock.Tint; } }
  public Theme(string edgePath, string url, string profile, Screen on) {
    device = on.DeviceName;
    Text = "NEXUS theme"; name = Path.GetFileNameWithoutExtension(edgePath); FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; BackColor = Color.FromArgb(38, 48, 56); AutoScaleMode = AutoScaleMode.None; Bounds = Area();
    // Its own profile: the theme never mixes with, or hangs, the user's own Edge windows
    edge = Process.Start(new ProcessStartInfo(edgePath, "--app=" + url + " --user-data-dir=\"" + profile + "\" --no-first-run --no-default-browser-check --disable-extensions --disable-sync --disable-background-networking --disable-component-update --disable-breakpad --renderer-process-limit=1 --disk-cache-size=16000000 --disable-features=msEdgeSidebarV2,Translate,CalculateNativeWinOcclusion,SpareRendererForSitePerProcess,OptimizationHints,MediaRouter --window-position=-32000,-32000 --window-size=" + Width + "," + Height) { UseShellExecute = false });
    EndWithUs(edge); look.Tick += (s, e) => Tick(); look.Start();
  }
  protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x80; return p; } } // not in Alt+Tab
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); var desk = FindWindow("Progman", null); if (desk != IntPtr.Zero) SetLong(Handle, -8, desk); } // owned by the desktop: always just above it, also after Win+D
  // The page is a guest in this window, and Windows tells only the outer window that it was picked. Without this the keys never reach the page: nothing could be typed.
  [DllImport("user32.dll")] static extern IntPtr SetFocus(IntPtr h);
  public void Type() { if (page == IntPtr.Zero || closing) return; Activate(); Keys(); }
  void Keys() { if (page == IntPtr.Zero || closing || !IsWindow(page)) return; Tell(true); SetFocus(page); }
  // Edge only believes that it was picked, or left, while its window is not marked as a guest (WS_CHILD). So the mark is off for that one message.
  [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr h, int m, IntPtr w, IntPtr l, int f, int ms, out IntPtr r);
  void Tell(bool yes) { IntPtr r; long s = GetLong(page, -16).ToInt64(); SetLong(page, -16, (IntPtr)(s & ~0x40000000L)); try { SendMessageTimeout(page, 6, (IntPtr)(yes ? 1 : 0), IntPtr.Zero, 2, 300, out r); } finally { SetLong(page, -16, (IntPtr)(GetLong(page, -16).ToInt64() | 0x40000000L)); } }
  protected override void OnActivated(EventArgs e) { base.OnActivated(e); if (IsHandleCreated) BeginInvoke((Action)Keys); }
  protected override void OnGotFocus(EventArgs e) { base.OnGotFocus(e); if (IsHandleCreated) BeginInvoke((Action)Keys); }
  protected override void OnDeactivate(EventArgs e) { base.OnDeactivate(e); if (page != IntPtr.Zero && !closing && IsWindow(page)) Tell(false); }
  protected override void WndProc(ref Message m) {
    if (m.Msg == 0x46) { var p = (POS)Marshal.PtrToStructure(m.LParam, typeof(POS)); if (Up) { if (!lifting) p.flags |= NOZORDER; else { p.after = (IntPtr)(-1); p.flags &= ~NOZORDER; } } else { p.after = (IntPtr)BOTTOM; p.flags &= ~NOZORDER; } if (!closing) p.flags &= ~HIDEWINDOW; Marshal.StructureToPtr(p, m.LParam, false); } // a click never lifts it over other windows
    base.WndProc(ref m);
  }
  // One line is left free at the bottom of a full screen: Windows would take the theme for a full-screen game and hold back messages
  Rectangle Area() { var s = Array.Find(Screen.AllScreens, x => x.DeviceName == device) ?? Screen.PrimaryScreen; var a = s.WorkingArea; if (a == s.Bounds) a.Height -= 1; return a; }
  void Tick() {
    if (closing) return;
    if (page == IntPtr.Zero) {
      if (since.ElapsedMilliseconds > 40000) { Gone(); return; }
      EnumWindows((h, l) => { if (!taken.Contains(h) && Ours(h)) { page = h; taken.Add(h); return false; } return true; }, IntPtr.Zero);
      if (page == IntPtr.Zero) return;
      SetLong(page, -16, (IntPtr)((GetLong(page, -16).ToInt64() & ~0x80CF0000L) | 0x40000000L)); SetParent(page, Handle); Fit(); return;
    }
    if (!IsWindow(page) || edge.HasExited) { Gone(); return; }
    if (Bounds != Area()) { Bounds = Area(); settle = 0; look.Interval = 60; }
    if (settle < 40) { settle++; Fit(); } else look.Interval = 1000;
  }
  // Edge draws its own title bar inside the window. The page is measured and moved up, so that bar is outside the screen.
  void Fit() {
    RECT o, i = new RECT(); GetWindowRect(page, out o); bool found = false;
    EnumChildWindows(page, (h, l) => { if (Class(h) == "Chrome_RenderWidgetHostHWND" && IsWindowVisible(h)) { GetWindowRect(h, out i); found = true; return false; } return true; }, IntPtr.Zero);
    int a = 0, b = 0, c = 0, d = 0; if (found && i.R > i.L) { a = i.L - o.L; b = i.T - o.T; c = o.R - i.R; d = o.B - i.B; }
    if (o.R - o.L == Width + a + c && o.B - o.T == Height + b + d && o.L == Left - a && o.T == Top - b) return;
    SetWindowPos(page, IntPtr.Zero, -a, -b, Width + a + c, Height + b + d, NOZORDER | NOACTIVATE | FRAMECHANGED | SHOWWINDOW);
  }
  // Edge often starts itself a second time, so the window can belong to another process than the one started here:
  // any process of our job counts, and so does an Edge window with our page that waits off the screen.
  bool Ours(IntPtr h) {
    if (!IsWindowVisible(h) || Class(h) != "Chrome_WidgetWin_1") return false;
    uint pid; GetWindowThreadProcessId(h, out pid);
    try {
      var p = Process.GetProcessById((int)pid); if (p.ProcessName != name) return false;
      bool yes = false; if (job != IntPtr.Zero) IsProcessInJob(p.Handle, job, out yes);
      if (!yes) { RECT o; GetWindowRect(h, out o); var t = new StringBuilder(120); GetWindowText(h, t, 120); yes = o.L < -20000 && o.R - o.L > 400 && t.ToString().StartsWith("NEXUS desktop"); }
      if (yes) { edge = p; EndWithUs(p); } return yes;
    } catch (Exception e) { if (e is ArgumentException || e is InvalidOperationException || e is System.ComponentModel.Win32Exception) return false; throw; }
  }
  static string Class(IntPtr h) { var s = new StringBuilder(64); GetClassName(h, s, 64); return s.ToString(); }
  void Gone() { taken.Remove(page); closing = true; look.Stop(); if (Lost != null) Lost(); }
  // Closes politely first, so the look the user picked is saved
  // All of them are asked first, then waited for: they are windows of one Edge
  public static void EndAll(List<Theme> l) { foreach (var t in l) { t.closing = true; t.look.Stop(); t.Hide(); taken.Remove(t.page); if (t.page != IntPtr.Zero) PostMessage(t.page, 0x10, IntPtr.Zero, IntPtr.Zero); } foreach (var t in l) t.End(); }
  void End() {
    try { if (!edge.HasExited) { if (!edge.WaitForExit(4000)) edge.Kill(); } } catch (InvalidOperationException) { }
    Dispose();
  }
  // Windows closes everything in the job when NEXUS.exe ends, however it ends
  static IntPtr job;
  static void EndWithUs(Process p) {
    if (job == IntPtr.Zero) { job = CreateJobObject(IntPtr.Zero, null); int n = 144; var m = Marshal.AllocHGlobal(n); for (int i = 0; i < n; i++) Marshal.WriteByte(m, i, 0); Marshal.WriteInt32(m, 16, 0x2000); SetInformationJobObject(job, 9, m, n); Marshal.FreeHGlobal(m); }
    AssignProcessToJobObject(job, p.Handle);
  }
}
