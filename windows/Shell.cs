// What Explorer does with the files on the desktop: cut, copy, paste, delete to the Recycle Bin, properties, and Windows' own right-click menu.
using System;
using System.Collections.Generic;
using System.Collections.Specialized;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

class Shell : Form {
  [ComImport, Guid("000214E6-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IFolder {
    int a(); int b(); int c(); int d(); int e(); [PreserveSig] int CreateViewObject(IntPtr h, ref Guid id, [MarshalAs(UnmanagedType.IUnknown)] out object o); int f(); [PreserveSig] int GetUIObjectOf(IntPtr h, int n, [MarshalAs(UnmanagedType.LPArray)] IntPtr[] l, ref Guid id, IntPtr r, [MarshalAs(UnmanagedType.IUnknown)] out object o);
  }
  [ComImport, Guid("000214e4-0000-0000-c000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IMenu { [PreserveSig] int Query(IntPtr m, int at, int first, int last, int f); [PreserveSig] int Invoke(ref INFO i); [PreserveSig] int c(IntPtr a, int b, IntPtr r, IntPtr s, int n); }
  [ComImport, Guid("bcfce0a0-ec17-11d0-8d10-00a0c90f2719"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IMenu3 { [PreserveSig] int a(IntPtr m, int at, int first, int last, int f); [PreserveSig] int b(ref INFO i); [PreserveSig] int c(IntPtr a, int b, IntPtr r, IntPtr s, int n); [PreserveSig] int d(int m, IntPtr w, IntPtr l); [PreserveSig] int Msg(int m, IntPtr w, IntPtr l, out IntPtr r); }
  [StructLayout(LayoutKind.Sequential)] struct INFO { public int size, mask; public IntPtr hwnd, verb, args, dir; public int show, key; public IntPtr icon; }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHParseDisplayName(string n, IntPtr b, out IntPtr pidl, int i, IntPtr o);
  [DllImport("shell32.dll")] static extern int SHBindToParent(IntPtr pidl, ref Guid id, [MarshalAs(UnmanagedType.Interface)] out IFolder f, out IntPtr last);
  [DllImport("shell32.dll")] static extern int SHGetDesktopFolder([MarshalAs(UnmanagedType.Interface)] out IFolder f);
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct FILEOP { public IntPtr hwnd; public uint func; public string from, to; public ushort flags; public int stopped; public IntPtr map; public string title; }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] public static extern int SHFileOperation(ref FILEOP o);
  [DllImport("shell32.dll")] static extern int SHBindToObject(IntPtr psf, IntPtr pidl, IntPtr b, ref Guid id, [MarshalAs(UnmanagedType.Interface)] out IFolder f);
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern bool SHObjectProperties(IntPtr h, int kind, string file, string page);
  [DllImport("user32.dll")] static extern IntPtr CreatePopupMenu();
  [DllImport("user32.dll")] static extern bool DestroyMenu(IntPtr m);
  [DllImport("user32.dll")] static extern int TrackPopupMenuEx(IntPtr m, int f, int x, int y, IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr p);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool on);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);

  static Shell me; IMenu3 menu3;
  // One thread of its own, because Windows' menus and property windows need one that keeps running
  static readonly object make = new object();
  public static bool Do(string what, string[] files) {
    lock (make) if (me == null) { var ready = new ManualResetEvent(false); var t = new Thread(() => { me = new Shell(); var h = me.Handle; ready.Set(); Application.Run(); }) { IsBackground = true }; t.SetApartmentState(ApartmentState.STA); t.Start(); ready.WaitOne(5000); }
    if (what == "menu" || what == "dirmenu" || what == "openwith") { me.BeginInvoke((Action)(() => { try { me.Act(what, files); } catch (Exception) { } })); return true; } // these stay open until the user is done
    return (bool)me.Invoke((Func<bool>)(() => { try { return me.Act(what, files); } catch (Exception) { return false; } }));
  }
  Shell() { FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; Bounds = new System.Drawing.Rectangle(-32000, -32000, 1, 1); Text = "NEXUS menu"; }
  protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x80; return p; } }
  bool Act(string what, string[] f) {
    if (what == "cut" || what == "copy") { var l = new StringCollection(); l.AddRange(f); var d = new DataObject(); d.SetFileDropList(l); d.SetData("Preferred DropEffect", new MemoryStream(BitConverter.GetBytes(what == "cut" ? 2 : 5))); Clipboard.SetDataObject(d, true, 10, 50); return true; }
    if (what == "path") { Clipboard.SetDataObject(string.Join("\r\n", f.Select(x => "\"" + x + "\"")), true, 10, 50); return true; }
    // To the Recycle Bin without a question. 0x4000: Windows does ask when something is too big for the bin and would be gone for ever
    if (what == "delete") { var o = new FILEOP { func = 3, from = string.Join("\0", f) + "\0", flags = 0x40 | 0x10 | 0x4000 }; SHFileOperation(ref o); return !f.Any(x => File.Exists(x) || Directory.Exists(x)); }
    if (what == "props") { Front(); return SHObjectProperties(Handle, 2, f[0], null); }
    if (what == "openwith") { Process.Start(new ProcessStartInfo("rundll32.exe", "shell32.dll,OpenAs_RunDLL " + f[0]) { UseShellExecute = false }); return true; }
    if (what == "where") { Process.Start("explorer.exe", "/select,\"" + f[0] + "\""); return true; }
    if (what == "paste") { if (!Clipboard.ContainsFileDropList()) return false; var m = f.Length > 0 ? Inside(f[0]) : Menu(null); return Run(m, Marshal.StringToHGlobalAnsi("paste")); }
    if (what == "menu" || what == "dirmenu") {
      var m = what == "dirmenu" ? Inside(f[0]) : Menu(f.Length > 0 ? f[0] : null); if (m == null) return false; var p = CreatePopupMenu(); menu3 = m as IMenu3;
      try { m.Query(p, 0, 1, 0x7000, f.Length > 0 ? 4 : 0); Front(); var at = Cursor.Position; int c = TrackPopupMenuEx(p, 0x102, at.X, at.Y, Handle, IntPtr.Zero); return c <= 0 || Run(m, (IntPtr)(c - 1)); } finally { DestroyMenu(p); menu3 = null; Hide(); }
    }
    return false;
  }
  new IMenu Menu(string file) {
    IFolder d; object o; var im = typeof(IMenu).GUID;
    if (file == null) { SHGetDesktopFolder(out d); return d.CreateViewObject(Handle, ref im, out o) == 0 ? (IMenu)o : null; }
    IntPtr id, last; var iff = typeof(IFolder).GUID; if (SHParseDisplayName(file, IntPtr.Zero, out id, 0, IntPtr.Zero) != 0) return null;
    try { SHBindToParent(id, ref iff, out d, out last); return d.GetUIObjectOf(Handle, 1, new[] { last }, ref im, IntPtr.Zero, out o) == 0 ? (IMenu)o : null; } finally { Marshal.FreeCoTaskMem(id); }
  }
  // The menu of the free space inside a folder
  IMenu Inside(string dir) {
    IntPtr id; IFolder d; object o; Guid iff = typeof(IFolder).GUID, im = typeof(IMenu).GUID; if (SHParseDisplayName(dir, IntPtr.Zero, out id, 0, IntPtr.Zero) != 0) return null;
    try { return SHBindToObject(IntPtr.Zero, id, IntPtr.Zero, ref iff, out d) == 0 && d.CreateViewObject(Handle, ref im, out o) == 0 ? (IMenu)o : null; } finally { Marshal.FreeCoTaskMem(id); }
  }
  bool Run(IMenu m, IntPtr verb) { var i = new INFO { hwnd = Handle, verb = verb, show = 1 }; i.size = Marshal.SizeOf(i); return m != null && m.Invoke(ref i) == 0; }
  // A menu only closes by itself when its owner is the window in front
  void Front() { Show(); uint a = GetCurrentThreadId(), b = GetWindowThreadProcessId(GetForegroundWindow(), IntPtr.Zero); if (a != b) AttachThreadInput(a, b, true); SetForegroundWindow(Handle); if (a != b) AttachThreadInput(a, b, false); }
  protected override void WndProc(ref Message m) { if (menu3 != null && (m.Msg == 0x117 || m.Msg == 0x2B || m.Msg == 0x2C || m.Msg == 0x120)) { IntPtr r; if (menu3.Msg(m.Msg, m.WParam, m.LParam, out r) == 0) { m.Result = r; return; } } base.WndProc(ref m); }
}
