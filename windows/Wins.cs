// The windows Alt+Tab shows. Used by the taskbar (Dock.cs) and the helper.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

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
  public static string Title(IntPtr h) { var t = new StringBuilder(200); GetWindowText(h, t, 200); return t.ToString(); }
  public static void Show(IntPtr h) { if (IsIconic(h)) ShowWindowAsync(h, 9); SwitchToThisWindow(h, true); }
  public static void Min(IntPtr h) { ShowWindowAsync(h, 6); }
  public static void Close(IntPtr h) { PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero); }
}
