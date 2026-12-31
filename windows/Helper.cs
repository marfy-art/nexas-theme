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
  [DllImport("user32.dll")] static extern bool LockWorkStation();

  static readonly object gate = new object(); static readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue }; static readonly Dictionary<uint, string> names = new Dictionary<uint, string>();
  static string last = ""; static int bri = -1, turn; static List<object> notes; static IReadOnlyList<Radio> radios; static GlobalSystemMediaTransportControlsSessionManager media;

  [MTAThread] static void Main() {
    Dpi.Aware();
    var utf = new UTF8Encoding(false); Console.SetOut(new StreamWriter(Console.OpenStandardOutput(), utf) { AutoFlush = true }); Console.SetIn(new StreamReader(Console.OpenStandardInput(), utf));
    Try(() => { Get(Radio.RequestAccessAsync(), 4000); radios = Get(Radio.GetRadiosAsync(), 4000); }); Try(() => media = Get(GlobalSystemMediaTransportControlsSessionManager.RequestAsync(), 4000));
    using (new Timer(_ => Tell(), null, 0, 1000)) { string l; while ((l = Console.In.ReadLine()) != null) { var p = l.Split('\t'); if (p.Length > 2) { var q = p; var t = new Thread(() => Reply(q)) { IsBackground = true }; t.SetApartmentState(ApartmentState.STA); t.Start(); continue; } lock (gate) Try(() => Do(p[0], p.Length > 1 ? p[1] : "")); Tell(); } } // ends together with the server
  }
  static void Try(Action a) { try { a(); } catch (Exception) { } }
  static readonly object pen = new object(); static void Out(string s) { lock (pen) Console.Out.WriteLine(s); }
  // Questions with an answer: "nets", "join" and "thumb". The third part is a number that goes back with the answer.
  static readonly object wlan = new object(); static readonly SemaphoreSlim pics = new SemaphoreSlim(3);
  static void Reply(string[] p) {
    object a = null;
    Try(() => {
      if (p[0] == "nets") lock (wlan) a = Wifi.List(Text(p[1]) == "1");
      else if (p[0] == "file") { var v = p[1].Split(',').Select(Text).ToArray(); a = Shell.Do(v[0], v.Skip(1).ToArray()); }
      else if (p[0] == "disk") { var v = p[1].Split(',').Select(Text).ToArray(); a = Disk.Do(v[0], v.Skip(1).ToArray()); }
      else if (p[0] == "blue") { var v = p[1].Split(',').Select(Text).ToArray(); a = Blue.Do(v[0], v[1], v[2]); }
      else if (p[0] == "join") { var v = p[1].Split(','); lock (wlan) a = Wifi.Join(Text(v[0]), Text(v[1])); }
      else if (p[0] == "thumb") { var v = p[1].Split(','); pics.Wait(); try { a = Thumb.Save(Text(v[0]), Text(v[1])); } finally { pics.Release(); } }
    });
    Out(json.Serialize(new { re = p[2], a = a }));
  }
  static string Text(string b) { return Encoding.UTF8.GetString(Convert.FromBase64String(b)); }
  public static T Get<T>(IAsyncOperation<T> o, int ms) { for (var i = (IAsyncInfo)o; i.Status == AsyncStatus.Started && ms > 0; ms -= 15) Thread.Sleep(15); return o.GetResults(); } // throws when it was not ready in time
  static void Tell() {
    if (!Monitor.TryEnter(gate, 3000)) return;
    try {
      var s = new Dictionary<string, object>(); Try(() => { var v = Vol(); float f; bool m; v.Get(out f); v.GetMute(out m); s["vol"] = m ? 0 : (int)Math.Round(f * 100); });
      if (turn++ % 5 == 0) Try(() => { bri = -1; using (var q = new ManagementObjectSearcher("root\\wmi", "SELECT CurrentBrightness FROM WmiMonitorBrightness")) foreach (ManagementObject o in q.Get()) bri = Convert.ToInt32(o["CurrentBrightness"]); });
      if (bri >= 0) s["bri"] = bri;
      Try(() => { foreach (var r in radios) if (r.Kind == RadioKind.WiFi) s["wifi"] = r.State == RadioState.On; else if (r.Kind == RadioKind.Bluetooth) s["bt"] = r.State == RadioState.On; });
      Try(() => { var c = media.GetCurrentSession(); if (c == null) return; var i = Get(c.TryGetMediaPropertiesAsync(), 800); if (string.IsNullOrEmpty(i.Title)) return; var t = c.GetTimelineProperties(); bool on = c.GetPlaybackInfo().PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
        var at = t.Position; if (on && t.LastUpdatedTime.Year > 2000) at += DateTimeOffset.Now - t.LastUpdatedTime; s["song"] = new { title = i.Title, artist = i.Artist ?? "", on = on, at = Math.Max(0, (int)Math.Min(at.TotalSeconds, t.EndTime.TotalSeconds)), len = (int)t.EndTime.TotalSeconds }; });
      Try(() => notes = Notes.Read()); if (notes != null) s["notes"] = notes; s["wins"] = Open(); s["cover"] = Wins.Covered(); string now = json.Serialize(s); if (now != last) { last = now; Out(now); }
    } finally { Monitor.Exit(gate); }
  }
  static IVolume Vol() { IDevice d; ((IDeviceEnum)new DeviceEnum()).GetDefault(0, 1, out d); var id = typeof(IVolume).GUID; object o; d.Activate(ref id, 23, IntPtr.Zero, out o); return (IVolume)o; }
  static List<object> Open() {
    var l = new List<object>(); var seen = new HashSet<uint>();
    foreach (var h in Wins.All()) { uint p; Wins.GetWindowThreadProcessId(h, out p); seen.Add(p); l.Add(new { id = h.ToInt64().ToString(), name = Name(p), title = Wins.Title(h), min = Wins.IsIconic(h) }); }
    foreach (var gone in names.Keys.Where(k => !seen.Contains(k)).ToList()) names.Remove(gone);
    return l;
  }
  static string Name(uint pid) { string n; if (names.TryGetValue(pid, out n)) return n; n = "App"; Try(() => { using (var p = Process.GetProcessById((int)pid)) { n = p.ProcessName; Try(() => { var d = p.MainModule.FileVersionInfo.FileDescription; if (!string.IsNullOrWhiteSpace(d)) n = d.Trim(); }); } }); return names[pid] = n; }
  static void Do(string what, string v) {
    var none = Guid.Empty; int n; int.TryParse(v, out n); n = Math.Max(0, Math.Min(100, n));
    if (what == "vol") { var a = Vol(); a.Set(n / 100f, ref none); a.SetMute(n == 0, ref none); }
    else if (what == "bri") { n = Math.Max(5, n); using (var q = new ManagementObjectSearcher("root\\wmi", "SELECT * FROM WmiMonitorBrightnessMethods")) foreach (ManagementObject o in q.Get()) o.InvokeMethod("WmiSetBrightness", new object[] { (uint)1, (byte)n }); bri = n; }
    else if (what == "wifi" || what == "bt") { foreach (var r in radios) if (r.Kind == (what == "bt" ? RadioKind.Bluetooth : RadioKind.WiFi)) Get(r.SetStateAsync(v == "1" ? RadioState.On : RadioState.Off), 5000); }
    else if (what == "dismiss") Notes.Dismiss(uint.Parse(v));
    else if (what == "lock") LockWorkStation();
    // Without "/f": an app with unsaved work may still ask, as with Windows' own button
    else if (what == "power") { if (v == "sleep") System.Windows.Forms.Application.SetSuspendState(System.Windows.Forms.PowerState.Suspend, false, false); else Process.Start(new ProcessStartInfo("shutdown.exe", v == "restart" ? "/r /t 0" : v == "off" ? "/s /hybrid /t 0" : "/l") { UseShellExecute = false, CreateNoWindow = true }); }
    else if (what == "play" || what == "next" || what == "prev" || what == "seek") { var c = media.GetCurrentSession(); if (c == null) return; var t = what == "play" ? c.TryTogglePlayPauseAsync() : what == "next" ? c.TrySkipNextAsync() : what == "prev" ? c.TrySkipPreviousAsync() : c.TryChangePlaybackPositionAsync(TimeSpan.FromSeconds(int.Parse(v)).Ticks); Get(t, 1500); }
    else if (what == "show" || what == "close") { var h = new IntPtr(long.Parse(v)); if (!Wins.Real(h)) return; if (what == "close") Wins.Close(h); else Wins.Show(h); }
  }
}
