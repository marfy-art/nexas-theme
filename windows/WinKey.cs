// The Windows key opens the Start of NEXUS while its taskbar is there. Only the key pressed alone: Win+E, Win+L, Win+arrows and all others stay as they are.
// It listens on a thread of its own, so a busy window never makes typing slow. Nothing that is typed is kept.
using System;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

static class WinKey {
  [StructLayout(LayoutKind.Sequential)] struct KEY { public int vk, scan, flags, time; public IntPtr extra; }
  delegate IntPtr Proc(int n, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern IntPtr SetWindowsHookEx(int id, Proc p, IntPtr mod, int thread);
  [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr h, int n, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern void keybd_event(byte k, byte s, int f, IntPtr e);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string n);
  public static readonly IntPtr Mine = (IntPtr)0x4E58; // NEXUS itself pressed it, to open the Start of Windows
  static readonly Proc keep = Hook; static IntPtr hook; static ApplicationContext run; static bool down, alone; static int at; static Action open; static Control ui;

  public static bool Wanted { get { using (var k = Registry.CurrentUser.OpenSubKey(@"Software\NEXUS")) return k == null || !Equals(k.GetValue("WinKey"), 0); } set { using (var k = Registry.CurrentUser.CreateSubKey(@"Software\NEXUS")) k.SetValue("WinKey", value ? 1 : 0); } }
  public static void On(Control c, Action a) {
    if (run != null || !Wanted) return; open = a; ui = c; down = alone = false; var r = run = new ApplicationContext();
    var t = new Thread(() => { hook = SetWindowsHookEx(13, keep, GetModuleHandle(null), 0); Application.Run(r); if (hook != IntPtr.Zero) UnhookWindowsHookEx(hook); hook = IntPtr.Zero; }) { IsBackground = true, Priority = ThreadPriority.Highest }; t.SetApartmentState(ApartmentState.STA); t.Start();
  }
  public static void Off() { if (run != null) run.ExitThread(); run = null; }
  static IntPtr Hook(int n, IntPtr w, IntPtr l) {
    if (n >= 0) {
      var k = (KEY)Marshal.PtrToStructure(l, typeof(KEY)); bool up = (k.flags & 128) != 0;
      if (k.extra != Mine) {
        if (k.vk != 0x5B && k.vk != 0x5C) { if (!up) alone = false; }
        else if (!up) { if (!down || k.time - at > 1500) alone = true; down = true; at = k.time; } // after Win+L the "up" never came: a late press counts as a new one
        else { if (down && alone) { keybd_event(0xE8, 0, 0, Mine); keybd_event(0xE8, 0, 2, Mine); try { ui.BeginInvoke(open); } catch (InvalidOperationException) { } } down = alone = false; } // a key without a meaning in between: Windows keeps its own Start closed
      }
    }
    return CallNextHookEx(hook, n, w, l);
  }
}
