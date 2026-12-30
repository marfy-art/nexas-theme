// The small picture Explorer would show for a file
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

static class Thumb {
  [StructLayout(LayoutKind.Sequential)] struct SIZE { public int w, h; }
  [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IFactory { [PreserveSig] int GetImage(SIZE s, int flags, out IntPtr bmp); }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)] static extern void SHCreateItemFromParsingName(string p, IntPtr bc, ref Guid id, [MarshalAs(UnmanagedType.Interface)] out IFactory f);
  [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr h);
  public static bool Save(string file, string to) {
    IFactory f; var id = typeof(IFactory).GUID; SHCreateItemFromParsingName(file, IntPtr.Zero, ref id, out f);
    IntPtr h; if (f.GetImage(new SIZE { w = 160, h = 160 }, 8, out h) != 0 || h == IntPtr.Zero) return false; // 8: only a real picture, never the file type's icon
    try { using (var b = Image.FromHbitmap(h)) { b.Save(to + ".tmp", ImageFormat.Png); File.Delete(to); File.Move(to + ".tmp", to); } } finally { DeleteObject(h); }
    return true;
  }
}
