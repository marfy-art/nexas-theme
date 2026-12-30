// Windows scaling (125%, 150%), which can differ from screen to screen.
using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;

static class Dpi {
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr c);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(Point p, int f);
  [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr m, int kind, out int x, out int y);
  // Every screen in its own real pixels, like Edge does it
  public static void Aware() { try { if (SetProcessDpiAwarenessContext((IntPtr)(-4))) return; } catch (EntryPointNotFoundException) { } SetProcessDPIAware(); }
  public static float Of(Screen s) {
#if TEST
    string f = System.IO.Path.Combine(Application.StartupPath, "NEXUS-test.scale"); if (System.IO.File.Exists(f)) return float.Parse(System.IO.File.ReadAllText(f), System.Globalization.CultureInfo.InvariantCulture);
#endif
    int x, y; return GetDpiForMonitor(MonitorFromPoint(new Point(s.Bounds.X + s.Bounds.Width / 2, s.Bounds.Y + s.Bounds.Height / 2), 2), 0, out x, out y) == 0 ? x / 96f : 1;
  }
}
