// NEXUS-Setup.exe: puts NEXUS on a PC for one user, without administrator rights, and takes it away again.
// Run it again with a newer version to update.   --to <folder> --quiet : only copies the files, for tests
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Win32;

static class Setup {
  const string Un = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\NEXUS", List = "files.txt";
  static string Home { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "NEXUS"); } }
  static string Link { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "NEXUS.lnk"); } }
  static bool Ask(string t) { return MessageBox.Show(t, "NEXUS", MessageBoxButtons.OKCancel, MessageBoxIcon.Information) == DialogResult.OK; }
  static bool Running(string dir) { return Process.GetProcesses().Any(p => { try { return p.ProcessName.StartsWith("NEXUS", StringComparison.OrdinalIgnoreCase) && p.Id != Process.GetCurrentProcess().Id && p.MainModule.FileName.StartsWith(dir + "\\", StringComparison.OrdinalIgnoreCase); } catch (Exception) { return false; } }); }

  [STAThread] static int Main(string[] a) {
    Application.EnableVisualStyles(); int to = Array.IndexOf(a, "--to"); bool quiet = Array.IndexOf(a, "--quiet") >= 0; string dir = to >= 0 ? Path.GetFullPath(a[to + 1]) : Home;
    try {
      if (Array.IndexOf(a, "--uninstall") >= 0) return Remove(dir, quiet);
      if (!quiet && !Ask(Directory.Exists(dir) ? "Update NEXUS on this PC?" : "Install NEXUS on this PC?\n\nIt replaces the look of your desktop and taskbar. You can turn it off or uninstall it at any time.")) return 1;
      while (Running(dir)) if (quiet || !Ask("NEXUS is still open. Right-click its icon or taskbar, choose Quit, then press OK.")) return 1;
      Copy(dir); if (to >= 0) return 0;
      dynamic sh = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell")); var l = sh.CreateShortcut(Link); l.TargetPath = Path.Combine(dir, "windows", "NEXUS.exe"); l.WorkingDirectory = dir; l.Save();
      string me = Path.Combine(dir, "NEXUS-Setup.exe"); if (!string.Equals(me, Application.ExecutablePath, StringComparison.OrdinalIgnoreCase)) File.Copy(Application.ExecutablePath, me, true);
      using (var k = Registry.CurrentUser.CreateSubKey(Un)) { k.SetValue("DisplayName", "NEXUS"); k.SetValue("DisplayIcon", Path.Combine(dir, "windows", "NEXUS.exe")); k.SetValue("InstallLocation", dir); k.SetValue("UninstallString", "\"" + me + "\" --uninstall"); k.SetValue("NoModify", 1); k.SetValue("NoRepair", 1); }
      Process.Start(Path.Combine(dir, "windows", "NEXUS.exe")); return 0;
    } catch (Exception e) { if (!(e is IOException || e is UnauthorizedAccessException || e is InvalidDataException)) throw; if (!quiet) MessageBox.Show("That did not work.\n\n" + e.Message, "NEXUS", MessageBoxButtons.OK, MessageBoxIcon.Warning); return 2; }
  }
  static void Copy(string dir) {
    var names = new List<string>();
    using (var z = new ZipArchive(Assembly.GetExecutingAssembly().GetManifestResourceStream("nexus.zip"))) foreach (var e in z.Entries) {
      string f = Path.GetFullPath(Path.Combine(dir, e.FullName)); if (!f.StartsWith(dir + "\\")) throw new InvalidDataException("Wrong file in the setup."); if (e.Name == "") continue;
      Directory.CreateDirectory(Path.GetDirectoryName(f)); e.ExtractToFile(f, true); names.Add(e.FullName);
    }
    string list = Path.Combine(dir, List); if (File.Exists(list)) foreach (var old in File.ReadAllLines(list).Except(names)) Drop(dir, old); // files an older version had
    File.WriteAllLines(list, names);
  }
  // Only what the setup itself put there
  static void Drop(string dir, string name) { string f = Path.GetFullPath(Path.Combine(dir, name)); if (f.StartsWith(dir + "\\") && File.Exists(f)) File.Delete(f); for (string d = Path.GetDirectoryName(f); d.Length > dir.Length && Directory.Exists(d) && !Directory.EnumerateFileSystemEntries(d).Any(); d = Path.GetDirectoryName(d)) Directory.Delete(d); }
  static int Remove(string dir, bool quiet) {
    if (!quiet && !Ask("Remove NEXUS from this PC?\n\nFiles you received from your phone stay where they are.")) return 1;
    while (Running(dir)) if (quiet || !Ask("NEXUS is still open. Right-click its icon or taskbar, choose Quit, then press OK.")) return 1;
    string list = Path.Combine(dir, List); if (File.Exists(list)) { foreach (var f in File.ReadAllLines(list)) Drop(dir, f); File.Delete(list); }
    if (dir == Home) {
      if (File.Exists(Link)) File.Delete(Link); Registry.CurrentUser.DeleteSubKeyTree(Un, false); using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", true)) if (k != null) k.DeleteValue("NEXUS", false);
      if (!quiet) MessageBox.Show("NEXUS is removed.", "NEXUS", MessageBoxButtons.OK, MessageBoxIcon.Information);
      Process.Start(new ProcessStartInfo("cmd.exe", "/c ping -n 3 127.0.0.1 >nul & del \"" + Path.Combine(dir, "NEXUS-Setup.exe") + "\" & rmdir \"" + dir + "\"") { CreateNoWindow = true, UseShellExecute = false }); // this program cannot delete itself while it runs; rmdir only takes an empty folder
    } else if (Directory.Exists(dir) && !Directory.EnumerateFileSystemEntries(dir).Any()) Directory.Delete(dir);
    return 0;
  }
}
