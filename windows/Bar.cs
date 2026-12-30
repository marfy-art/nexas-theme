// Takes the Windows taskbar away while the theme is on, on every screen: Dock.cs is there instead.
// It uses Windows' own "automatically hide" setting, so apps get the room, and hides what is left of it. What the user had before is written down first and put back:
// when the theme goes off, when NEXUS crashes (a second NEXUS.exe watches for that), and at the next sign-in after a power cut.
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

static class Bar {
  [StructLayout(LayoutKind.Sequential)] struct DATA { public int size; public IntPtr hwnd; public int msg, edge, l, t, r, b; public IntPtr state; }
  [DllImport("shell32.dll")] static extern IntPtr SHAppBarMessage(int m, ref DATA d);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string c, string t);
  const string Key = @"Software\NEXUS", Once = @"Software\Microsoft\Windows\CurrentVersion\RunOnce";

  public static bool Wanted { get { using (var k = Registry.CurrentUser.OpenSubKey(Key)) return k == null || !Equals(k.GetValue("HideBar"), 0); } set { using (var k = Registry.CurrentUser.CreateSubKey(Key)) k.SetValue("HideBar", value ? 1 : 0); } }
  static int State { get { var d = New(); return (int)SHAppBarMessage(4, ref d); } set { var d = New(); d.state = (IntPtr)value; SHAppBarMessage(10, ref d); } }
  static DATA New() { var d = new DATA { hwnd = FindWindow("Shell_TrayWnd", null) }; d.size = Marshal.SizeOf(d); return d; }

  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr p, IntPtr after, string c, string t);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  static void Each(int how) { foreach (var c in new[] { "Shell_TrayWnd", "Shell_SecondaryTrayWnd" }) for (var h = IntPtr.Zero; (h = FindWindowEx(IntPtr.Zero, h, c, null)) != IntPtr.Zero;) if (IsWindowVisible(h) == (how == 0)) ShowWindow(h, how); }
  static DateTime peek; static bool hidden;
  public static void Away() { if (hidden && DateTime.Now > peek) Each(0); } // Windows sometimes brings it back by itself
  public static void Peek() { peek = DateTime.Now.AddSeconds(15); Each(8); }
  public static void Hide() {
    if (!Wanted || FindWindow("Shell_TrayWnd", null) == IntPtr.Zero) return;
    using (var k = Registry.CurrentUser.CreateSubKey(Key)) if (k.GetValue("BarBefore") == null) k.SetValue("BarBefore", State);
    using (var k = Registry.CurrentUser.CreateSubKey(Once)) k.SetValue("NEXUS-taskbar", "\"" + Application.ExecutablePath + "\" --restore");
    if (guard == null || guard.HasExited) guard = Process.Start(new ProcessStartInfo(Application.ExecutablePath, "--guard " + Process.GetCurrentProcess().Id) { UseShellExecute = false });
    State = State | 1; hidden = true; Away();
  }
  static Process guard;
  public static void Restore() {
    hidden = false;
    using (var k = Registry.CurrentUser.OpenSubKey(Key, true)) {
      var was = k == null ? null : k.GetValue("BarBefore"); if (was == null) return;
      for (int i = 0; i < 60 && FindWindow("Shell_TrayWnd", null) == IntPtr.Zero; i++) Thread.Sleep(500); // Windows is still starting
      State = (int)was; Each(8); k.DeleteValue("BarBefore", false);
    }
    using (var k = Registry.CurrentUser.OpenSubKey(Once, true)) if (k != null) k.DeleteValue("NEXUS-taskbar", false);
  }
  // Runs as its own small process. "once" is the name a running NEXUS holds: if one is there, the taskbar is its business.
  public static void Guard(int pid, string once) {
    if (pid > 0) try { using (var p = Process.GetProcessById(pid)) p.WaitForExit(); } catch (ArgumentException) { }
    Thread.Sleep(1500); Mutex m; if (Mutex.TryOpenExisting(once, out m)) { m.Dispose(); return; }
    Restore();
  }
}
