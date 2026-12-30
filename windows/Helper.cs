// Reads and changes a few Windows things for the theme: volume, brightness, Wi-Fi, Bluetooth, the song that plays, open windows.
// The share server starts it. One command per line comes in ("vol<tab>40"), one line of JSON goes out when something changed.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Management;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using Windows.Devices.Radios;
using Windows.Foundation;
using Windows.Media.Control;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class DeviceEnum { }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IDeviceEnum { int NotUsed(); [PreserveSig] int GetDefault(int flow, int role, out IDevice d); }
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IDevice { [PreserveSig] int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IVolume {
  int a(); int b(); int c(); int d(); [PreserveSig] int Set(float v, ref Guid g); int e(); [PreserveSig] int Get(out float v); int f(); int g(); int h(); int i(); [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid g); [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m);
}

static class Helper {
  delegate bool Each(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern void SwitchToThisWindow(IntPtr h, bool alt);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool LockWorkStation();
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int n);

  static readonly object gate = new object(); static readonly JavaScriptSerializer json = new JavaScriptSerializer(); static readonly Dictionary<uint, string> names = new Dictionary<uint, string>();
  static string last = ""; static int bri = -1, turn; static IReadOnlyList<Radio> radios; static GlobalSystemMediaTransportControlsSessionManager media;

  [MTAThread] static void Main() {
    var utf = new UTF8Encoding(false); Console.SetOut(new StreamWriter(Console.OpenStandardOutput(), utf) { AutoFlush = true }); Console.SetIn(new StreamReader(Console.OpenStandardInput(), utf));
    Try(() => { Get(Radio.RequestAccessAsync(), 4000); radios = Get(Radio.GetRadiosAsync(), 4000); }); Try(() => media = Get(GlobalSystemMediaTransportControlsSessionManager.RequestAsync(), 4000));
    using (new Timer(_ => Tell(), null, 0, 1000)) { string l; while ((l = Console.In.ReadLine()) != null) { var p = l.Split('\t'); lock (gate) Try(() => Do(p[0], p.Length > 1 ? p[1] : "")); Tell(); } } // ends together with the server
  }
  static void Try(Action a) { try { a(); } catch (Exception) { } }
  static T Get<T>(IAsyncOperation<T> o, int ms) { for (var i = (IAsyncInfo)o; i.Status == AsyncStatus.Started && ms > 0; ms -= 15) Thread.Sleep(15); return o.GetResults(); } // throws when it was not ready in time
  static void Tell() {
    if (!Monitor.TryEnter(gate, 3000)) return;
    try {
      var s = new Dictionary<string, object>(); Try(() => { var v = Vol(); float f; bool m; v.Get(out f); v.GetMute(out m); s["vol"] = m ? 0 : (int)Math.Round(f * 100); });
      if (turn++ % 5 == 0) Try(() => { bri = -1; using (var q = new ManagementObjectSearcher("root\\wmi", "SELECT CurrentBrightness FROM WmiMonitorBrightness")) foreach (ManagementObject o in q.Get()) bri = Convert.ToInt32(o["CurrentBrightness"]); });
      if (bri >= 0) s["bri"] = bri;
      Try(() => { foreach (var r in radios) if (r.Kind == RadioKind.WiFi) s["wifi"] = r.State == RadioState.On; else if (r.Kind == RadioKind.Bluetooth) s["bt"] = r.State == RadioState.On; });
      Try(() => { var c = media.GetCurrentSession(); if (c == null) return; var i = Get(c.TryGetMediaPropertiesAsync(), 800); if (string.IsNullOrEmpty(i.Title)) return; var t = c.GetTimelineProperties(); bool on = c.GetPlaybackInfo().PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
        var at = t.Position; if (on && t.LastUpdatedTime.Year > 2000) at += DateTimeOffset.Now - t.LastUpdatedTime; s["song"] = new { title = i.Title, artist = i.Artist ?? "", on = on, at = Math.Max(0, (int)Math.Min(at.TotalSeconds, t.EndTime.TotalSeconds)), len = (int)t.EndTime.TotalSeconds }; });
      s["wins"] = Wins(); string now = json.Serialize(s); if (now != last) { last = now; Console.Out.WriteLine(now); }
    } finally { Monitor.Exit(gate); }
  }
  static IVolume Vol() { IDevice d; ((IDeviceEnum)new DeviceEnum()).GetDefault(0, 1, out d); var id = typeof(IVolume).GUID; object o; d.Activate(ref id, 23, IntPtr.Zero, out o); return (IVolume)o; }
  // The same windows Alt+Tab shows
  static bool Real(IntPtr h) { if (!IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero) return false; int x = GetWindowLong(h, -20), cloak; if ((x & 0x80) != 0 || (x & 0x08000000) != 0) return false; DwmGetWindowAttribute(h, 14, out cloak, 4); return cloak == 0; }
  static List<object> Wins() {
    var l = new List<object>(); var seen = new HashSet<uint>();
    EnumWindows((h, _) => { if (!Real(h)) return true; var t = new StringBuilder(200); if (GetWindowText(h, t, 200) == 0) return true; uint p; GetWindowThreadProcessId(h, out p); seen.Add(p); l.Add(new { id = h.ToInt64().ToString(), name = Name(p), title = t.ToString(), min = IsIconic(h) }); return true; }, IntPtr.Zero);
    foreach (var gone in names.Keys.Where(k => !seen.Contains(k)).ToList()) names.Remove(gone);
    return l.OrderBy(w => long.Parse(((dynamic)w).id)).ToList(); // a fixed order, so buttons do not jump around
  }
  static string Name(uint pid) { string n; if (names.TryGetValue(pid, out n)) return n; n = "App"; Try(() => { using (var p = Process.GetProcessById((int)pid)) { n = p.ProcessName; Try(() => { var d = p.MainModule.FileVersionInfo.FileDescription; if (!string.IsNullOrWhiteSpace(d)) n = d.Trim(); }); } }); return names[pid] = n; }
  static void Do(string what, string v) {
    var none = Guid.Empty; int n; int.TryParse(v, out n); n = Math.Max(0, Math.Min(100, n));
    if (what == "vol") { var a = Vol(); a.Set(n / 100f, ref none); a.SetMute(n == 0, ref none); }
    else if (what == "bri") { n = Math.Max(5, n); using (var q = new ManagementObjectSearcher("root\\wmi", "SELECT * FROM WmiMonitorBrightnessMethods")) foreach (ManagementObject o in q.Get()) o.InvokeMethod("WmiSetBrightness", new object[] { (uint)1, (byte)n }); bri = n; }
    else if (what == "wifi" || what == "bt") { foreach (var r in radios) if (r.Kind == (what == "bt" ? RadioKind.Bluetooth : RadioKind.WiFi)) Get(r.SetStateAsync(v == "1" ? RadioState.On : RadioState.Off), 5000); }
    else if (what == "lock") LockWorkStation();
    else if (what == "play" || what == "next" || what == "prev" || what == "seek") { var c = media.GetCurrentSession(); if (c == null) return; var t = what == "play" ? c.TryTogglePlayPauseAsync() : what == "next" ? c.TrySkipNextAsync() : what == "prev" ? c.TrySkipPreviousAsync() : c.TryChangePlaybackPositionAsync(TimeSpan.FromSeconds(int.Parse(v)).Ticks); Get(t, 1500); }
    else if (what == "show" || what == "close") { var h = new IntPtr(long.Parse(v)); if (!Real(h)) return; if (what == "close") PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero); else { if (IsIconic(h)) ShowWindow(h, 9); SwitchToThisWindow(h, true); } }
  }
}
