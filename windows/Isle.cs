// The island over windows. The page has its own island, but a window on that screen covers it. Then this one takes over:
// a new notification comes out by itself, the rest comes when the mouse touches the middle of the top edge. A click brings the NEXUS desktop to the front.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

class Isle : Form {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, int f);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr p, IntPtr after, string c, string t);
  class Note { public string id, aumid, app, title, text; }

  /* ---------- the same on every screen ---------- */
  static readonly List<Isle> all = new List<Isle>(); static System.Threading.Timer read; static HashSet<string> seen; static int busy; static Note note; static DateTime until;
  public static bool Always { get { using (var k = Registry.CurrentUser.OpenSubKey(@"Software\NEXUS")) return k != null && k.GetValue("IslandOnTop") != null; } set { using (var k = Registry.CurrentUser.CreateSubKey(@"Software\NEXUS")) if (value) k.SetValue("IslandOnTop", 1); else k.DeleteValue("IslandOnTop", false); always = value; } }
  static bool always, popups; static long heard; static System.Windows.Forms.Timer sweep;
  public static bool Popups { get { using (var k = Registry.CurrentUser.OpenSubKey(@"Software\NEXUS")) return k != null && k.GetValue("WindowsPopups") != null; } set { using (var k = Registry.CurrentUser.CreateSubKey(@"Software\NEXUS")) if (value) k.SetValue("WindowsPopups", 1); else k.DeleteValue("WindowsPopups", false); popups = value; } }
  // Windows' own popup in the corner is moved off the screen, because the island shows the same message. Only while messages really arrive here.
  // No Windows setting is changed: Windows puts every new popup back in its corner by itself.
  static void Sweep() {
    if (popups || Environment.TickCount - Interlocked.Read(ref heard) > 8000) return;
    for (var h = IntPtr.Zero; (h = FindWindowEx(IntPtr.Zero, h, "Windows.UI.Core.CoreWindow", "New notification")) != IntPtr.Zero; ) { Wins.RECT r; if (Wins.GetWindowRect(h, out r) && r.L > -20000 && r.R > r.L) SetWindowPos(h, IntPtr.Zero, -30000, r.T, 0, 0, 0x15); }
  }
  public static void Open(IEnumerable<Screen> screens, Func<string, Theme> theme) {
    if (all.Count > 0) return; always = Always; popups = Popups; heard = Environment.TickCount - 60000; seen = null; note = null; foreach (var s in screens) { var i = new Isle(s, theme); all.Add(i); i.Show(); }
    read = new System.Threading.Timer(_ => Read(), null, 1500, 700); sweep = new System.Windows.Forms.Timer { Interval = 15 }; sweep.Tick += (a, b) => Sweep(); sweep.Start();
  }
  public static void CloseAll() { if (read != null) read.Dispose(); read = null; if (sweep != null) sweep.Dispose(); sweep = null; foreach (var i in all) { i.move.Dispose(); i.Dispose(); } all.Clear(); }
  static void Read() {
    if (Interlocked.Exchange(ref busy, 1) == 1) return;
    try {
      object o; var d = new JavaScriptSerializer().DeserializeObject(Nexus.Get("api/pc")) as Dictionary<string, object>; if (d == null || !d.TryGetValue("notes", out o) || !(o is IEnumerable)) return;
      var l = ((IEnumerable)o).OfType<Dictionary<string, object>>().Select(n => new Note { id = S(n, "id"), aumid = S(n, "aumid"), app = S(n, "app"), title = S(n, "title"), text = S(n, "text") }).ToList();
      Interlocked.Exchange(ref heard, Environment.TickCount); var fresh = seen == null ? null : l.FirstOrDefault(n => !seen.Contains(n.id)); seen = new HashSet<string>(l.Select(n => n.id)); if (fresh != null) { note = fresh; until = DateTime.Now.AddSeconds(6); }
    } catch (System.Net.WebException) { } catch (ArgumentException) { } catch (InvalidOperationException) { } finally { busy = 0; }
  }
  static string S(Dictionary<string, object> d, string k) { object o; return d.TryGetValue(k, out o) && o != null ? o.ToString() : ""; }

  /* ---------- one screen ---------- */
  readonly string device; readonly Func<string, Theme> theme; readonly System.Windows.Forms.Timer move = new System.Windows.Forms.Timer { Interval = 40 }; readonly float z; double part; int wait, slow; bool covered, full, mine; IntPtr before; string sign = ""; Rectangle now;
  Isle(Screen s, Func<string, Theme> t) { device = s.DeviceName; theme = t; FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; Text = "NEXUS island"; Bounds = new Rectangle(s.Bounds.X + s.Bounds.Width / 2, s.Bounds.Y - 200, 10, 10); z = Dpi.Of(s); AutoScaleMode = AutoScaleMode.None; move.Tick += (a, b) => Step(); move.Start(); }
  protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x80 | 0x80000 | 0x8 | 0x08000000; return p; } }
  protected override bool ShowWithoutActivation { get { return true; } }
  Rectangle Area { get { var s = Screen.AllScreens.FirstOrDefault(x => x.DeviceName == device) ?? Screen.PrimaryScreen; return s.Bounds; } }

  void Step() {
    var a = Area; var t = theme(device); bool up = t != null && t.Up; var m = Cursor.Position; int mid = a.Left + a.Width / 2;
    if (slow++ % 6 == 0) {
      var spot = new Rectangle(mid - (int)(110 * z), a.Top + (int)(16 * z), (int)(220 * z), (int)(40 * z)); covered = false; full = false; var f = GetForegroundWindow();
      foreach (var h in Wins.All()) { Wins.RECT w; if (Wins.IsIconic(h) || !Wins.GetWindowRect(h, out w)) continue; var r = Rectangle.FromLTRB(w.L, w.T, w.R, w.B); if (r.IntersectsWith(spot)) covered = true; if (h == f && r == a) full = true; } // exactly the screen: a film or a game, which is left alone
      // Another window was picked: the desktop goes back under it
      if (up) { uint p; Wins.GetWindowThreadProcessId(f, out p); bool ours = p == System.Diagnostics.Process.GetCurrentProcess().Id; if (ours) mine = true; else if (f != IntPtr.Zero && (mine || f != before)) { t.Lift(false); up = false; } }
    }
    if (up && had == null && slow % 3 == 0) t.Stay();
    if (t != null && !up && t.Wants) up = Front(device, false); // a window came over from the other screen
    if (t != null) { bool go = t.Launching; if (go && !went) Expect(device); went = go; go = t.Tray; if (go && !tray) Bar.Peek(); tray = go; }
    if (had != null) { Arrive(t); up = t != null && t.Up; }
    if (up && hired) { if (t.Open.Length > 0) { used = true; empty = 0; } else if (used && ++empty > 3) { t.Lift(false); up = hired = false; if (had == null && before != IntPtr.Zero && Wins.All().Contains(before)) Wins.Show(before); } }
    bool news = !up && note != null && DateTime.Now < until && (t == null || !t.Quiet), edge = a.Contains(m) && m.Y <= a.Top + 1 && Math.Abs(m.X - mid) < 200 * z, near = part > .5 && Rectangle.Inflate(now, (int)(20 * z), (int)(20 * z)).Contains(m);
    wait = edge || near ? Math.Min(wait + 1, 12) : Math.Max(0, wait - 1); if (news && near) until = DateTime.Now.AddSeconds(2); // it stays while the mouse is on it
    bool want = up || (covered && !full && (news || wait > 4 || always)); double to = want ? 1 : 0;
    if (part == 0 && !want) return; string s = up ? "back" : news ? "n" + note.id : DateTime.Now.ToShortTimeString() + Power() + global::Dock.Tint;
    if (part == to && (s == sign || !want)) return; if (!want && part > 0) s = sign; // it leaves with what it showed
    if (part == 0) SetWindowPos(Handle, (IntPtr)(-1), 0, 0, 0, 0, 0x13); part = Math.Abs(to - part) < .06 ? to : part + (to - part) * .42; sign = s; Draw(s, a);
  }
  static string Power() { float p = SystemInformation.PowerStatus.BatteryLifePercent; return p >= 0 && p <= 1 ? (int)Math.Round(p * 100) + "%" : ""; }

  void Draw(string s, Rectangle a) {
    var tint = global::Dock.Tint; bool light = tint.GetBrightness() > .6, msg = s[0] == 'n' && note != null, back = s == "back"; var ink = light ? Color.FromArgb(24, 34, 42) : Color.White; string time = DateTime.Now.ToShortTimeString(), pow = Power();
    using (var bold = new Font("Segoe UI Semibold", 14 * z, GraphicsUnit.Pixel)) using (var thin = new Font("Segoe UI", 12.5f * z, GraphicsUnit.Pixel)) using (var one = new StringFormat(StringFormat.GenericTypographic) { Trimming = StringTrimming.EllipsisCharacter, FormatFlags = StringFormatFlags.NoWrap }) {
      Func<string, Font, float> wide = (x, f) => { using (var q = Graphics.FromHwnd(IntPtr.Zero)) return q.MeasureString(x, f, 9999, one).Width + 2 * z; };
      string line = msg ? note.app + (note.text == "" ? "" : ": " + note.text.Replace('\n', ' ')) : ""; float pad = 18 * z, gap = 12 * z, w, h = (msg ? 58 : 40) * z;
      if (msg) w = Math.Min(420 * z, Math.Max(220 * z, Math.Max(wide(note.title, bold), wide(line, thin)) + pad * 2)); else if (back) w = wide("Back to windows", bold) + pad * 2; else w = pad * 2 + wide(time, bold) + (pow == "" ? 0 : gap + wide(pow, thin));
      // "Back to windows" stands at the side, because the page's own island is in the middle then
      var r = new Rectangle(back ? a.Right - (int)(w + 20 * z) : a.Left + (a.Width - (int)w) / 2, a.Top + (int)(16 * z), (int)w, (int)h); now = r;
      using (var b = new Bitmap(r.Width, r.Height, PixelFormat.Format32bppPArgb)) {
        using (var g = Graphics.FromImage(b)) using (var box = global::Dock.Round(new RectangleF(.5f, .5f, r.Width - 1.5f, r.Height - 1.5f), 19.5f * z)) using (var fill = new LinearGradientBrush(new Rectangle(0, 0, r.Width, r.Height), Color.FromArgb(242, ControlPaint.Light(tint, .25f)), Color.FromArgb(242, tint), 90f)) using (var pen = new Pen(Color.FromArgb(light ? 150 : 74, 255, 255, 255))) using (var soft = new SolidBrush(ink)) using (var dim = new SolidBrush(Color.FromArgb(200, ink))) {
          g.SmoothingMode = SmoothingMode.AntiAlias; g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAlias; g.FillPath(fill, box); g.DrawPath(pen, box); one.LineAlignment = StringAlignment.Center; float x = pad;
          if (msg) { g.DrawString(note.title, bold, soft, new RectangleF(pad, 9 * z, r.Width - pad * 2, 20 * z), one); g.DrawString(line, thin, dim, new RectangleF(pad, 29 * z, r.Width - pad * 2, 19 * z), one); }
          else if (back) g.DrawString("Back to windows", bold, soft, new RectangleF(pad, 0, r.Width, h), one);
          else {
            g.DrawString(time, bold, soft, new RectangleF(x, 0, r.Width, h), one); x += wide(time, bold) + gap;
            if (pow != "") g.DrawString(pow, thin, soft, new RectangleF(x, 0, r.Width, h), one);
          }
        }
        global::Dock.Put(Handle, b, new Point(r.X, r.Y - (int)((1 - part) * (r.Height + 18 * z))), part);
      }
    }
  }
  protected override void OnMouseUp(MouseEventArgs e) {
    if (e.Button != MouseButtons.Left) return; var t = theme(device); if (sign == "") return;
    if (sign[0] == 'n' && note != null) { var n = note; until = DateTime.MinValue; var j = new JavaScriptSerializer(); ThreadPool.QueueUserWorkItem(_ => { if (n.aumid != "") Nexus.Post("launch", 4000, j.Serialize(new { id = n.aumid })); Nexus.Post("pc", 4000, "{\"do\":\"dismiss\",\"v\":" + j.Serialize(n.id) + "}"); }); return; }
    if (t == null) return;
    if (t.Up) { t.Lift(false); if (before != IntPtr.Zero) Wins.Show(before); return; }
    Rise(t);
  }
  // An app was started from here. Its window may come up a few seconds later, and Windows puts it under the window that is in use, or under this desktop while that is
  // in front. So the next window that appears is brought over everything, and the windows it opens right after that, unless the user went to another window meanwhile.
  [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int pid);
  HashSet<IntPtr> had, came = new HashSet<IntPtr>(); IntPtr was; DateTime end; bool went, tray; int empty;
  static IEnumerable<IntPtr> Seen() { return Wins.All().Where(h => !Wins.IsIconic(h)); }
  public static void Expect(string device) { var i = all.Find(x => x.device == device); if (i == null) return; AllowSetForegroundWindow(-1); i.had = new HashSet<IntPtr>(Seen()); i.came.Clear(); i.was = GetForegroundWindow(); i.end = DateTime.Now.AddSeconds(20); }
  void Arrive(Theme t) {
    if (slow % 2 != 0) return; var f = GetForegroundWindow(); var fresh = Seen().Where(h => !had.Contains(h)).ToList();
    foreach (var h in fresh) { had.Add(h); came.Add(h); foreach (var i in all) { var o = i.theme(i.device); if (o != null && o.Up) { o.Lift(false); i.hired = false; } } if (h != f) Wins.Over(h); end = DateTime.Now.AddSeconds(5); }
    if (fresh.Count == 0 && f != IntPtr.Zero && f != was && !came.Contains(f) && had.Contains(f)) { if (t != null && t.Up) { t.Lift(false); hired = false; } had = null; } // an app that was open already came forward, or the user picked another window
    else if (DateTime.Now > end) had = null;
  }
  bool hired, used; // hired: brought up for one window, so it goes back down when that is closed
  void Rise(Theme t, bool take = true) { before = GetForegroundWindow(); mine = false; hired = used = false; wait = empty = 0; t.Lift(true, take); global::Dock.Raise(); SetWindowPos(Handle, (IntPtr)(-1), 0, 0, 0, 0, 0x13); }
  // Brings the desktop of one screen over its windows, when there are any
  public static bool Front(string device, bool take = true) {
    var i = all.Find(x => x.device == device); var t = i == null ? null : i.theme(device); if (t == null || t.Up) return false; var a = i.Area;
    if (Wins.All().Any(h => { Wins.RECT w; return !Wins.IsIconic(h) && Wins.GetWindowRect(h, out w) && Rectangle.FromLTRB(w.L, w.T, w.R, w.B).IntersectsWith(a); })) { i.Rise(t, take); i.hired = true; return true; } return false;
  }
}
