// The windows Alt+Tab shows. Used by the taskbar (Dock.cs) and the helper.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Linq;
using System.Windows.Forms;

static class Wins {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  delegate bool Each(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr h, int c);
  [DllImport("user32.dll")] static extern void SwitchToThisWindow(IntPtr h, bool alt);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int n);

  public static bool Real(IntPtr h) { if (!IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero) return false; int x = GetWindowLong(h, -20), cloak; if ((x & 0x80) != 0 || (x & 0x08000000) != 0) return false; DwmGetWindowAttribute(h, 14, out cloak, 4); return cloak == 0; }
  public static List<IntPtr> All() { var l = new List<IntPtr>(); EnumWindows((h, _) => { if (Real(h) && Title(h) != "") l.Add(h); return true; }, IntPtr.Zero); l.Sort((a, b) => a.ToInt64().CompareTo(b.ToInt64())); return l; } // a fixed order, so buttons do not jump around
  // The main screen first, then the others: the page of screen 1 is "desktop?1"
  public static List<Screen> Screens() { return Screen.AllScreens.OrderByDescending(s => s.Primary).ToList(); }
  // The numbers of the screens that a window hides completely
  public static List<int> Covered() {
    var all = Screens(); var l = new List<int>(); foreach (var h in All()) { RECT r; if (IsIconic(h) || !GetWindowRect(h, out r)) continue; for (int i = 0; i < all.Count; i++) { var b = all[i].WorkingArea; if (r.L <= b.Left + 2 && r.T <= b.Top + 2 && r.R >= b.Right - 2 && r.B >= b.Bottom - 2 && !l.Contains(i + 1)) l.Add(i + 1); } }
    l.Sort(); return l;
  }
  public static string Title(IntPtr h) { var t = new StringBuilder(200); GetWindowText(h, t, 200); return t.ToString(); }
  public static void Show(IntPtr h) { if (IsIconic(h)) ShowWindowAsync(h, 9); SwitchToThisWindow(h, true); }
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, int f);
  // Over all other windows, also when Windows would rather only let its button blink
  public static void Over(IntPtr h) { if ((GetWindowLong(h, -20) & 8) == 0) { SetWindowPos(h, (IntPtr)(-1), 0, 0, 0, 0, 0x4013); SetWindowPos(h, (IntPtr)(-2), 0, 0, 0, 0, 0x4013); } Show(h); }
  public static void Min(IntPtr h) { ShowWindowAsync(h, 6); }
  static List<IntPtr> put = new List<IntPtr>();
  // Puts all windows away. Again: brings the same ones back
  public static void Desktop() { var l = All().Where(h => !IsIconic(h)).ToList(); if (l.Count > 0) { put = l; foreach (var h in l) Min(h); } else { foreach (var h in put.Where(h => IsIconic(h))) ShowWindowAsync(h, 9); put.Clear(); } }
  public static void Close(IntPtr h) { PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero); }
}
