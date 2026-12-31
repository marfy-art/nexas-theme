// What the Files page needs from Windows: the user's folders, the drives, which files are hidden, and the Recycle Bin.
using System;
using System.Collections.Generic;
using System.IO;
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
    if (what == "restore") return Restore(new HashSet<string>(f, StringComparer.OrdinalIgnoreCase));
    if (what == "empty") { var t = new System.Threading.Thread(() => SHEmptyRecycleBin(IntPtr.Zero, null, 0)) { IsBackground = true }; t.SetApartmentState(System.Threading.ApartmentState.STA); t.Start(); return true; } // Windows asks "are you sure" itself
    return null;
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
        l.Add(Tuple.Create(day, (object)new { path = at, name = Path.GetFileName(old), folder = folder, size = folder ? 0 : size, from = Path.GetFileName(from) == "" ? from : Path.GetFileName(from), at = (long)(DateTime.FromFileTimeUtc(day) - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds }));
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
