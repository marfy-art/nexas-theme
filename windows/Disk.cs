// What the Files page needs from Windows: the user's folders, the drives, which files are hidden, and the Recycle Bin.
using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Runtime.InteropServices;
using Microsoft.Win32;

static class Disk {
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHEmptyRecycleBin(IntPtr h, string root, int flags);

  public static object Do(string what, string[] f) {
    if (what == "places") return Places();
    if (what == "drives") return DriveInfo.GetDrives().Where(d => d.IsReady).Select(d => new { path = d.Name, name = d.VolumeLabel, total = d.TotalSize, free = d.AvailableFreeSpace, kind = d.DriveType.ToString().ToLowerInvariant() }).ToArray();
    if (what == "hidden") return new DirectoryInfo(f[0]).EnumerateFileSystemInfos().Where(x => (x.Attributes & FileAttributes.Hidden) != 0).Select(x => x.Name).ToArray();
    if (what == "bin") return Bin();
    if (what == "recent") return Recent();
    if (what == "clip") return Clip();
    if (what == "move" || what == "copy") return Carry(what == "move" ? 1u : 2u, f[0], f.Skip(1).ToArray());
    if (what == "purge") { var o = new Shell.FILEOP { func = 3, from = string.Join("\0", f) + "\0" }; Shell.SHFileOperation(ref o); return !f.Any(There); } // no flags: Windows asks "are you sure"
    if (what == "zip") return Zip(f[0], f.Skip(1).ToArray());
    if (what == "unzip") return Unzip(f[0], f[1]);
    if (what == "shortcut") { dynamic ws = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell")); dynamic k = ws.CreateShortcut(f[1]); k.TargetPath = f[0]; k.WorkingDirectory = Path.GetDirectoryName(f[0]) ?? f[0]; k.Save(); return File.Exists(f[1]); }
    if (what == "eject") { dynamic sh = Activator.CreateInstance(Type.GetTypeFromProgID("Shell.Application")); sh.NameSpace(17).ParseName(f[0]).InvokeVerb("Eject"); for (int i = 0; i < 60; i++) { if (!DriveInfo.GetDrives().Any(d => d.Name == f[0] && d.IsReady)) return true; System.Threading.Thread.Sleep(100); System.Windows.Forms.Application.DoEvents(); } return false; }
    if (what == "restore") return Restore(new HashSet<string>(f, StringComparer.OrdinalIgnoreCase));
    if (what == "empty") { var t = new System.Threading.Thread(() => SHEmptyRecycleBin(IntPtr.Zero, null, 0)) { IsBackground = true }; t.SetApartmentState(System.Threading.ApartmentState.STA); t.Start(); return true; } // Windows asks "are you sure" itself
    return null;
  }
  static bool There(string p) { return File.Exists(p) || Directory.Exists(p); }
  static object Clip() {
    if (!System.Windows.Forms.Clipboard.ContainsFileDropList()) return new { files = new string[0], cut = false };
    var d = System.Windows.Forms.Clipboard.GetDataObject(); var m = d.GetData("Preferred DropEffect") as MemoryStream; int e = m == null ? 5 : m.ReadByte();
    return new { files = System.Windows.Forms.Clipboard.GetFileDropList().Cast<string>().ToArray(), cut = (e & 2) != 0 && (e & 1) == 0 };
  }
  // Windows shows the progress, and asks what to do when a name is already taken. A copy into the same folder gets a new name.
  static bool Carry(uint func, string dir, string[] f) {
    bool same = func == 2 && f.All(x => string.Equals(Path.GetDirectoryName(x), dir.Length > 3 ? dir.TrimEnd('\\') : dir, StringComparison.OrdinalIgnoreCase));
    var o = new Shell.FILEOP { func = func, from = string.Join("\0", f) + "\0", to = dir + "\0", flags = (ushort)(0x40 | 0x200 | (same ? 8 : 0)) }; return Shell.SHFileOperation(ref o) == 0 && o.stopped == 0;
  }
  static bool Zip(string to, string[] f) {
    string part = Path.Combine(Path.GetDirectoryName(to), "~nexus-" + Guid.NewGuid().ToString("N") + ".zip"); // not shown until it is complete
    try {
      using (var z = ZipFile.Open(part, ZipArchiveMode.Create)) foreach (var x in f) if (Directory.Exists(x)) Add(z, new DirectoryInfo(x), Path.GetFileName(x)); else One(z, x, Path.GetFileName(x));
      File.Move(part, to); return true;
    } finally { if (File.Exists(part)) File.Delete(part); }
  }
  static void One(ZipArchive z, string file, string name) { using (var r = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) { var e = z.CreateEntry(name, CompressionLevel.Fastest); var t = File.GetLastWriteTime(file); if (t.Year >= 1980 && t.Year < 2107) e.LastWriteTime = t; using (var w = e.Open()) r.CopyTo(w, 1 << 20); } }
  static void Add(ZipArchive z, DirectoryInfo d, string name) {
    var l = d.GetFileSystemInfos(); if (l.Length == 0) z.CreateEntry(name + "/");
    foreach (var x in l) { if ((x.Attributes & FileAttributes.ReparsePoint) != 0 && x is DirectoryInfo) continue; if (x is DirectoryInfo) Add(z, (DirectoryInfo)x, name + "/" + x.Name); else One(z, x.FullName, name + "/" + x.Name); }
  }
  // Windows unpacks it itself, so its warnings for files from the internet and its password question stay
  static bool Unzip(string file, string to) {
    dynamic sh = Activator.CreateInstance(Type.GetTypeFromProgID("Shell.Application")), z = sh.NameSpace(file); if (z == null) return false; int n = z.Items().Count; if (n == 0) return false;
    Directory.CreateDirectory(to); sh.NameSpace(to).CopyHere(z.Items(), 0);
    for (int i = 0; i < 100 && Directory.GetFileSystemEntries(to).Length < n; i++) { System.Threading.Thread.Sleep(100); System.Windows.Forms.Application.DoEvents(); }
    int got = Directory.GetFileSystemEntries(to).Length; if (got == 0) Directory.Delete(to); return got >= n; // Delete only takes an empty folder
  }
  static object Recent() {
    dynamic ws = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell")); var l = new List<object>(); var had = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    foreach (var x in new DirectoryInfo(Environment.GetFolderPath(Environment.SpecialFolder.Recent)).GetFiles("*.lnk").OrderByDescending(x => x.LastWriteTimeUtc).Take(70)) try {
      string t = ws.CreateShortcut(x.FullName).TargetPath; if (string.IsNullOrEmpty(t) || t.StartsWith("\\\\") || !had.Add(t) || !File.Exists(t)) continue; // other computers are not asked, that can take very long
      l.Add(new { path = t, at = (long)(x.LastWriteTimeUtc - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds }); if (l.Count == 24) break;
    } catch (Exception) { }
    return l.ToArray();
  }
  static object Places() {
    Func<Environment.SpecialFolder, string> at = x => Environment.GetFolderPath(x); string down = null;
    using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders")) if (k != null) down = k.GetValue("{374DE290-123F-4565-9164-39C4925E467B}") as string;
    return new { desktop = at(Environment.SpecialFolder.DesktopDirectory), docs = at(Environment.SpecialFolder.MyDocuments), down = down, pics = at(Environment.SpecialFolder.MyPictures), vids = at(Environment.SpecialFolder.MyVideos), music = at(Environment.SpecialFolder.MyMusic), home = at(Environment.SpecialFolder.UserProfile) };
  }
  // Every deleted thing has a small note next to it ($I...) with its size, day and old place. Reading these is much faster than asking Explorer.
  static object Bin() {
    var l = new List<Tuple<long, object>>(); string sid = System.Security.Principal.WindowsIdentity.GetCurrent().User.Value;
    foreach (var d in DriveInfo.GetDrives().Where(d => d.IsReady)) {
      string dir = Path.Combine(d.Name, "$Recycle.Bin", sid); string[] notes; try { if (!Directory.Exists(dir)) continue; notes = Directory.GetFiles(dir, "$I*"); } catch (UnauthorizedAccessException) { continue; } catch (IOException) { continue; }
      foreach (var n in notes) try {
        string at = Path.Combine(dir, "$R" + Path.GetFileName(n).Substring(2)); bool folder = Directory.Exists(at); if (!folder && !File.Exists(at)) continue;
        var b = File.ReadAllBytes(n); if (b.Length < 28) continue; long v = BitConverter.ToInt64(b, 0), size = BitConverter.ToInt64(b, 8), day = BitConverter.ToInt64(b, 16);
        string old = (v == 2 ? System.Text.Encoding.Unicode.GetString(b, 28, Math.Min(b.Length - 28, BitConverter.ToInt32(b, 24) * 2)) : System.Text.Encoding.Unicode.GetString(b, 24, b.Length - 24)).Split('\0')[0], from = Path.GetDirectoryName(old) ?? "";
        l.Add(Tuple.Create(day, (object)new { path = at, old = old, name = Path.GetFileName(old), folder = folder, size = folder ? 0 : size, from = Path.GetFileName(from) == "" ? from : Path.GetFileName(from), at = (long)(DateTime.FromFileTimeUtc(day) - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds }));
      } catch (IOException) { } catch (ArgumentException) { } catch (UnauthorizedAccessException) { }
    }
    return l.OrderByDescending(x => x.Item1).Take(1000).Select(x => x.Item2).ToArray();
  }
  static dynamic Items() { dynamic sh = Activator.CreateInstance(Type.GetTypeFromProgID("Shell.Application")); return sh.NameSpace(10).Items(); }
  static bool Restore(HashSet<string> want) {
    int n = 0; var l = new List<dynamic>(); foreach (dynamic i in Items()) if (want.Contains((string)i.Path)) l.Add(i);
    foreach (var i in l) { i.InvokeVerb("undelete"); n++; }
    for (int k = 0; k < 50 && want.Any(p => File.Exists(p) || Directory.Exists(p)); k++) { System.Threading.Thread.Sleep(100); System.Windows.Forms.Application.DoEvents(); }
    return n == want.Count && !want.Any(p => File.Exists(p) || Directory.Exists(p));
  }
}
