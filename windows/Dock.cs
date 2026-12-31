// The NEXUS taskbar, the only one: in the middle of the left side of every screen. First the pages of NEXUS, then pinned and open apps, in the colour of the wallpaper.
// It stays while the desktop is free there, makes room for windows, and comes back when the mouse touches the left edge.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

class Dock : Form {
  [StructLayout(LayoutKind.Sequential)] struct PT { public int x, y; public PT(int a, int b) { x = a; y = b; } }
  [StructLayout(LayoutKind.Sequential, Pack = 1)] struct BLEND { public byte op, flags, alpha, format; }
  [DllImport("user32.dll")] static extern bool UpdateLayeredWindow(IntPtr h, IntPtr dst, ref PT p, ref PT size, IntPtr src, ref PT from, int key, ref BLEND b, int f);
  [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr h);
  [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
  [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
  [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
  [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc, IntPtr o);
  [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr o);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern void keybd_event(byte k, byte s, int f, IntPtr e);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, int f);
  [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr h, int m, IntPtr w, IntPtr l, int f, int ms, out IntPtr r);
  [DllImport("user32.dll", EntryPoint = "GetClassLongPtrW")] static extern IntPtr GetClassLongPtr(IntPtr h, int i);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int a, bool i, uint p);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr p, int f, StringBuilder s, ref int n);

  /* ---------- what is on it, the same on every screen ---------- */
  class Item { public string key, name, exe, link; public IntPtr win; public Bitmap icon; }
  static List<Item> pins, items = new List<Item>(); static string sign = ""; static readonly Dictionary<IntPtr, Item> known = new Dictionary<IntPtr, Item>();
  static readonly List<Dock> all = new List<Dock>(); static Timer read; public static Color Tint = Color.FromArgb(70, 84, 96); public static new ContextMenuStrip Menu; public static Func<Color> Ask; public static Func<string, string, bool> Page; public static Func<string, Theme> Of;
  // The pages of NEXUS: their sign in Windows' own icon font, and their name. The first four are always there, the others while they are open (Start has buttons for them).
  static readonly string[][] Pages = { new[] { "apps", "", "Start" }, new[] { "search", "\uE721", "Search" }, new[] { "files", "\uED41", "Files" }, new[] { "share", "\uE724", "Share with phone" }, new[] { "launch", "\uE945", "One click open" }, new[] { "look", "\uE790", "Colour, wallpaper, clock" }, new[] { "settings", "\uE713", "Settings" }, new[] { "photos", "\uE8B9", "Photos" }, new[] { "notes", "\uE70B", "Notes" }, new[] { "calendar", "\uE787", "Calendar" }, new[] { "calc", "\uE8EF", "Calculator" }, new[] { "hello", "\uE76E", "Welcome" } };
  public static void Start() { keybd_event(0x5B, 0, 0, WinKey.Mine); keybd_event(0x5B, 0, 2, WinKey.Mine); }

  public static void Open(IEnumerable<Screen> screens) {
    if (all.Count > 0) return; pins = Pins(); Read(); foreach (var s in screens) { var d = new Dock(s); all.Add(d); d.Show(); }
    read = new Timer { Interval = 800 }; read.Tick += (a, b) => { Bar.Away(); var t = Ask(); if (t != Tint) { Tint = t; sign = ""; } if (Read()) foreach (var d in all) d.Draw(); }; read.Start();
  }
  public static void CloseAll() { if (read != null) read.Dispose(); read = null; foreach (var d in all) { d.move.Dispose(); d.tip.Dispose(); d.Dispose(); } all.Clear(); sign = ""; }

  // What the user put on the NEXUS taskbar, or took off it. What is pinned in Windows itself stays as it is.
  static string[] Own(string k) { using (var r = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\NEXUS")) return r == null ? new string[0] : r.GetValue(k) as string[] ?? new string[0]; }
  static void Own(string k, string v, bool add) { using (var r = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(@"Software\NEXUS")) r.SetValue(k, Own(k).Where(x => !string.Equals(x, v, StringComparison.OrdinalIgnoreCase)).Concat(add ? new[] { v } : new string[0]).ToArray(), Microsoft.Win32.RegistryValueKind.MultiString); }
  static Item PinOf(Item i) { return pins.Find(p => p == i || (i.exe != "" && string.Equals(p.exe, i.exe, StringComparison.OrdinalIgnoreCase))); }
  static bool CanPin(Item i) { return System.IO.File.Exists(i.exe) && i.exe.IndexOf(@"\WindowsApps\", StringComparison.OrdinalIgnoreCase) < 0 && !i.exe.EndsWith(@"\ApplicationFrameHost.exe", StringComparison.OrdinalIgnoreCase) && !i.exe.EndsWith(@"\explorer.exe", StringComparison.OrdinalIgnoreCase); }
  static void Pin(Item i, bool on) { var p = PinOf(i); if (on) { Own("PinOff", i.exe, false); Own("PinOn", i.exe, true); } else if (p != null) { Own("PinOn", p.exe, false); Own("PinOff", p.exe, true); } pins = Pins(); sign = ""; Read(); foreach (var d in all) d.Draw(); }
  static void PinItem(ContextMenuStrip m, Item i) { bool on = PinOf(i) != null; if (on || CanPin(i)) m.Items.Add(on ? "Remove from the taskbar" : "Keep on the taskbar", null, (s, a) => Pin(i, !on)); }
  static List<Item> Pins() { var l = Windows(); var off = Own("PinOff"); l.RemoveAll(i => off.Contains(i.exe, StringComparer.OrdinalIgnoreCase)); foreach (var x in Own("PinOn")) if (System.IO.File.Exists(x) && !l.Exists(i => string.Equals(i.exe, x, StringComparison.OrdinalIgnoreCase))) { string n = FileVersionInfo.GetVersionInfo(x).FileDescription; l.Add(new Item { key = x, name = string.IsNullOrWhiteSpace(n) ? Path.GetFileNameWithoutExtension(x) : n.Trim(), exe = x, link = x, icon = File(x) }); } return l; }
  static List<Item> Windows() {
    var l = new List<Item>(); string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), @"Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar"); if (!Directory.Exists(dir)) return l;
    dynamic sh = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
    foreach (var f in Directory.GetFiles(dir, "*.lnk")) try { string t = sh.CreateShortcut(f).TargetPath, n = Path.GetFileNameWithoutExtension(f); if (t == "" && n == "File Explorer") t = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"); if (t.EndsWith("\\explorer.exe", StringComparison.OrdinalIgnoreCase)) continue; /* Files is there already */ l.Add(new Item { key = f, name = n, exe = t, link = f, icon = File(t) ?? File(f) }); } catch (Exception e) { if (e is OutOfMemoryException) throw; }
    return l;
  }
  static Bitmap File(string f) { try { if (string.IsNullOrEmpty(f) || !System.IO.File.Exists(f)) return null; using (var i = Icon.ExtractAssociatedIcon(f)) return i.ToBitmap(); } catch (Exception e) { if (e is ArgumentException || e is IOException) return null; throw; } }
  static Item Make(IntPtr h) {
    uint pid; Wins.GetWindowThreadProcessId(h, out pid); string exe = ""; var p = OpenProcess(0x1000, false, pid); if (p != IntPtr.Zero) { int n = 1000; var s = new StringBuilder(n); if (QueryFullProcessImageName(p, 0, s, ref n)) exe = s.ToString(); CloseHandle(p); }
    IntPtr i; Bitmap b = null; SendMessageTimeout(h, 0x7F, (IntPtr)1, IntPtr.Zero, 2, 80, out i); if (i == IntPtr.Zero) i = GetClassLongPtr(h, -14);
    if (i != IntPtr.Zero) try { using (var c = Icon.FromHandle(i)) b = c.ToBitmap(); } catch (ArgumentException) { }
    return new Item { key = h.ToString(), win = h, exe = exe, icon = b ?? (exe.EndsWith("ApplicationFrameHost.exe", StringComparison.OrdinalIgnoreCase) ? null : File(exe)) };
  }
  static bool Read() {
    var now = Wins.All(); foreach (var gone in known.Keys.Where(k => !now.Contains(k)).ToList()) known.Remove(gone);
    var open = new List<Item>(); foreach (var h in now) { Item i; if (!known.TryGetValue(h, out i)) known[h] = i = Make(h); i.name = Wins.Title(h); open.Add(i); }
    var l = new List<Item>(); foreach (var p in pins) { var mine = open.Where(o => string.Equals(o.exe, p.exe, StringComparison.OrdinalIgnoreCase)).ToList(); if (mine.Count == 0) l.Add(p); else { l.AddRange(mine); foreach (var m in mine) open.Remove(m); } }
    l.AddRange(open); items = l; var f = GetForegroundWindow(); string s = string.Join("|", l.Select(i => i.key + (i.win == f))) + Tint; if (s == sign) return false; sign = s; return true;
  }

  /* ---------- one screen ---------- */
  readonly string device; readonly Timer move = new Timer { Interval = 40 }; readonly ToolTip tip = new ToolTip { ShowAlways = true }; readonly float z; double part = 1; int over = -1, wait, slow; bool free = true;
  Rectangle Area { get { var s = Screen.AllScreens.FirstOrDefault(x => x.DeviceName == device) ?? Screen.PrimaryScreen; return s.Bounds; } }
  Dock(Screen s) { device = s.DeviceName; FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; Text = "NEXUS taskbar"; z = Dpi.Of(s); AutoScaleMode = AutoScaleMode.None; Place(); move.Tick += (a, b) => Step(); move.Start(); }
  protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x80 | 0x80000 | 0x8 | 0x08000000; return p; } } // no Alt+Tab, see-through, on top, never takes the keyboard
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override void OnShown(EventArgs e) { base.OnShown(e); Draw(); }
  int Cell { get { return (int)(39 * z); } } int Pad { get { return (int)(6 * z); } }
  string[] open = new string[0]; List<string[]> mine = Pages.Take(Fixed).ToList(); // the pages on this screen
  int Fits { get { return Math.Max(1, (Area.Height - Pad * 8) / Cell - mine.Count - 1); } } 
  // Kept short: open apps first, then pinned ones up to four in all, in their usual order. The last button shows the rest until the mouse leaves.
  const int Fixed = 4, Few = 4; bool wide; int gone;
  List<Item> Pick() { if (items.Count <= Few + 1 || wide) return items.Take(Fits).ToList(); var f = GetForegroundWindow(); var keep = new HashSet<Item>(items.OrderBy(i => i.win == IntPtr.Zero ? 2 : i.win == f ? 0 : 1).Take(Few)); return items.Where(keep.Contains).ToList(); }
  List<Item> show = new List<Item>(); bool More { get { return show.Count < items.Count && !wide; } } int Count { get { return mine.Count + show.Count + (More ? 1 : 0); } }
  Item It(int i) { return i >= mine.Count && i < mine.Count + show.Count ? show[i - mine.Count] : null; }
  Rectangle Rest() { var a = Area; int h = Pad * 2 + Cell * Count, w = (int)(48 * z); return new Rectangle(a.Left + (int)(10 * z), a.Top + (a.Height - h) / 2, w, h); }
  // Another screen on the left: the taskbar only fades there, or it would slide over that one. And that edge is no wall for the mouse, so it is wider.
  bool Inner { get { var a = Area; return Screen.AllScreens.Any(s => s.DeviceName != device && s.Bounds.Right == a.Left && s.Bounds.Top < a.Bottom && s.Bounds.Bottom > a.Top); } }
  Point Spot(Rectangle r) { return part == 0 ? new Point(r.X, -32000) : new Point(r.X - (int)((1 - part) * (Inner ? 8 * z : r.Width + 16 * z)), r.Y); }
  void Place() { var r = Rest(); Bounds = new Rectangle(Spot(r), r.Size); }

  void Step() {
    var m = Cursor.Position; var a = Area; var r = Rest(); bool near = part > 0 && Rectangle.Inflate(new Rectangle(a.Left, r.Y, r.Right - a.Left, r.Height), (int)(12 * z), (int)(24 * z)).Contains(m), edge = a.Contains(m) && m.X < a.Left + (Inner ? 10 * z : 2) && m.Y >= r.Y - 24 * z && m.Y <= r.Bottom + 24 * z;
    var t = Of == null ? null : Of(device); bool up = t != null && t.Up, full = t != null && t.Full;
    if (slow % 3 == 0 && t != null) { var o = t.Open; if (!o.SequenceEqual(open)) { open = o; mine = Pages.Where((p, i) => i < Fixed || o.Any(x => x.TrimEnd('-') == p[0])).ToList(); over = -1; Draw(); r = Rest(); } }
    if (slow++ % 6 == 0) free = !full && (up || !Wins.All().Any(h => { Wins.RECT w; if (Wins.IsIconic(h) || !Wins.GetWindowRect(h, out w)) return false; return Rectangle.FromLTRB(w.L, w.T, w.R, w.B).IntersectsWith(r); }));
    gone = near ? 0 : gone + 1; if (wide && gone > 14 && !(Menu != null && Menu.Visible)) { wide = false; over = -1; Draw(); }
    wait = edge || (near && !free && part > .9) ? Math.Min(wait + 1, 12) : Math.Max(0, wait - 1); // a short touch is not enough, and it does not leave at once
    bool want = free || wait > 3 || (Menu != null && Menu.Visible && part > .5); double to = want ? 1 : 0; if (part == to) return;
    part = Math.Abs(to - part) < .06 ? to : part + (to - part) * .42; if (part == 1) SetWindowPos(Handle, (IntPtr)(-1), 0, 0, 0, 0, 0x13); Draw();
  }
  internal static GraphicsPath Round(RectangleF r, float c) { var p = new GraphicsPath(); c *= 2; p.AddArc(r.X, r.Y, c, c, 180, 90); p.AddArc(r.Right - c, r.Y, c, c, 270, 90); p.AddArc(r.Right - c, r.Bottom - c, c, c, 0, 90); p.AddArc(r.X, r.Bottom - c, c, c, 90, 90); p.CloseFigure(); return p; }
  void Draw() {
    if (!IsHandleCreated || IsDisposed) return; show = Pick(); var r = Rest(); var at = Spot(r); bool light = Tint.GetBrightness() > .6; var ink = light ? Color.FromArgb(24, 34, 42) : Color.White; var front = GetForegroundWindow();
    using (var b = new Bitmap(r.Width, r.Height, PixelFormat.Format32bppPArgb)) {
      using (var g = Graphics.FromImage(b)) using (var box = Round(new RectangleF(.5f, .5f, r.Width - 1.5f, r.Height - 1.5f), 17 * z)) using (var fill = new LinearGradientBrush(new Rectangle(0, 0, r.Width, r.Height), Color.FromArgb(242, ControlPaint.Light(Tint, .25f)), Color.FromArgb(242, Tint), 0f)) using (var line = new Pen(Color.FromArgb(light ? 150 : 74, 255, 255, 255))) using (var soft = new SolidBrush(ink)) {
        g.SmoothingMode = SmoothingMode.AntiAlias; g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.PixelOffsetMode = PixelOffsetMode.HighQuality; g.FillPath(fill, box); g.DrawPath(line, box);
        if (show.Count > 0) using (var cut = new Pen(Color.FromArgb(60, ink))) g.DrawLine(cut, r.Width * .3f, Pad + mine.Count * Cell, r.Width * .7f, Pad + mine.Count * Cell);
        for (int i = 0; i < Count; i++) {
          float y = Pad + i * Cell, c = Cell, x = (r.Width - c) / 2 + 1.5f * z, s = 24 * z, ix = x + (c - s) / 2, iy = y + (c - s) / 2;
          if (i == over) using (var hv = Round(new RectangleF(x + 1, y + 2 * z, c - 2, c - 4 * z), 11 * z)) using (var hb = new SolidBrush(Color.FromArgb(38, ink))) g.FillPath(hb, hv);
          if (i == 0) { float q = 8 * z, o = ix + (s - q * 2 - 3 * z) / 2, v = iy + (s - q * 2 - 3 * z) / 2; for (int k = 0; k < 4; k++) using (var t = Round(new RectangleF(o + (k % 2) * (q + 3 * z), v + (k / 2) * (q + 3 * z), q, q), 3 * z)) g.FillPath(soft, t); continue; }
          if (i < mine.Count) {
            if (mine[i][0] == "files") using (var line2 = new Pen(ink, 1.5f * z) { LineJoin = LineJoin.Round }) using (var q = new GraphicsPath()) { // Windows' folder sign looks like a sheet of paper
              float u = 18 * z, a1 = x + (c - u) / 2, b1 = iy + (s - u * .78f) / 2, e1 = a1 + u, d1 = b1 + u * .78f, k = 5 * z; q.AddArc(a1, b1, k, k, 180, 90); q.AddLine(a1 + u * .36f, b1, a1 + u * .5f, b1 + u * .14f); q.AddArc(e1 - k, b1 + u * .14f, k, k, 270, 90); q.AddArc(e1 - k, d1 - k, k, k, 0, 90); q.AddArc(a1, d1 - k, k, k, 90, 90); q.CloseFigure(); g.DrawPath(line2, q);
            }
            else using (var f = new Font("Segoe MDL2 Assets", 17 * z, GraphicsUnit.Pixel)) using (var sf = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center }) { g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAlias; g.DrawString(mine[i][1], f, soft, new RectangleF(x, iy + z, c, s), sf); }
            bool on = open.Contains(mine[i][0]), away = open.Contains(mine[i][0] + "-"); if (on || away) { float w = (on ? 13 : 5) * z; using (var t = Round(new RectangleF(3 * z, y + (c - w) / 2, 3 * z, w), 1.4f * z)) g.FillPath(soft, t); } continue;
          }
          var it = It(i); if (it == null) { for (int k = -1; k < 2; k++) g.FillEllipse(soft, x + c / 2 + k * 6 * z - 1.6f * z, y + c / 2 - 1.6f * z, 3.2f * z, 3.2f * z); continue; }
          if (it.icon != null) g.DrawImage(it.icon, ix, iy, s, s);
          else using (var t = Round(new RectangleF(ix, iy, s, s), 9 * z)) using (var f = new Font("Segoe UI", 12 * z, FontStyle.Bold, GraphicsUnit.Pixel)) using (var tb = new SolidBrush(Tint)) using (var sf = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center }) { g.FillPath(soft, t); g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAlias; g.DrawString(it.name.Length > 2 ? it.name.Substring(0, 2) : it.name, f, tb, new RectangleF(ix, iy, s, s), sf); }
          if (it.win != IntPtr.Zero) { float w = (it.win == front ? 13 : 5) * z; using (var t = Round(new RectangleF(3 * z, y + (c - w) / 2, 3 * z, w), 1.4f * z)) g.FillPath(soft, t); }
        }
      }
      Put(Handle, b, at, part);
    }
  }
  // Shows a see-through picture as a window
  internal static void Put(IntPtr h, Bitmap b, Point at, double part) {
    IntPtr dc = GetDC(IntPtr.Zero), mem = CreateCompatibleDC(dc), bmp = b.GetHbitmap(Color.FromArgb(0)), old = SelectObject(mem, bmp);
    var p = new PT(at.X, at.Y); var size = new PT(b.Width, b.Height); var zero = new PT(0, 0); var bl = new BLEND { alpha = (byte)(255 * part), format = 1 };
    UpdateLayeredWindow(h, dc, ref p, ref size, mem, ref zero, 0, ref bl, 2); SelectObject(mem, old); DeleteObject(bmp); DeleteDC(mem); ReleaseDC(IntPtr.Zero, dc);
  }
  public static void Raise() { foreach (var d in all) SetWindowPos(d.Handle, (IntPtr)(-1), 0, 0, 0, 0, 0x13); }
  int At(int y) { int i = (y - Pad) / Cell; return y < Pad || i >= Count ? -1 : i; }
  protected override void OnMouseMove(MouseEventArgs e) { int i = At(e.Y); if (i == over) return; over = i; Draw(); if (i < 0) tip.Hide(this); else tip.Show(i < mine.Count ? mine[i][2] : It(i) == null ? "More apps" : It(i).name, this, Width + (int)(8 * z), Pad + i * Cell + (int)(12 * z)); }
  protected override void OnMouseLeave(EventArgs e) { over = -1; tip.Hide(this); Draw(); }
  protected override void OnMouseUp(MouseEventArgs e) {
    int i = At(e.Y); tip.Hide(this); var it = It(i); string own = i >= 0 && i < mine.Count ? mine[i][0] : null;
    if (e.Button == MouseButtons.Right) {
      if (it != null && it.win == IntPtr.Zero && it.link != null) { var o = new ContextMenuStrip(); o.Items.Add("Open", null, (s, a) => { try { Isle.Expect(device); Process.Start(it.link); } catch (System.ComponentModel.Win32Exception) { } }); PinItem(o, it); o.Show(Cursor.Position); return; }
      if (own == "files") { var o = new ContextMenuStrip(); o.Items.Add("Open the Windows File Explorer", null, (s, a) => { Isle.Expect(device); Process.Start("explorer.exe"); }); o.Show(Cursor.Position); return; }
      if (it == null || it.win == IntPtr.Zero) { Menu.Show(Cursor.Position); return; }
      var m = new ContextMenuStrip(); if (it.exe != "" && CanPin(it)) m.Items.Add("New window", null, (s, a) => { try { Isle.Expect(device); Process.Start(it.exe); } catch (System.ComponentModel.Win32Exception) { } }); m.Items.Add("Minimise", null, (s, a) => Wins.Min(it.win)); PinItem(m, it); m.Items.Add("Close window", null, (s, a) => Wins.Close(it.win)); m.Show(Cursor.Position); return;
    }
    if (e.Button != MouseButtons.Left) return;
    if (own != null) { if (Page == null || !Page(device, own)) { if (own == "apps") Start(); else if (own == "files") { Isle.Expect(device); Process.Start("explorer.exe"); } } return; } // the page is not there yet
    if (it == null) { if (i >= 0) { wide = true; gone = 0; over = -1; Draw(); } return; }
    if (it.win == IntPtr.Zero) try { Isle.Expect(device); Process.Start(it.link); } catch (System.ComponentModel.Win32Exception) { }
    else if (it.win == GetForegroundWindow()) Wins.Min(it.win); else { var t = Of == null ? null : Of(device); if (t != null && t.Up) t.Lift(false); Wins.Over(it.win); }
  }
}
