// Bluetooth: the paired devices, connecting headphones and speakers, and pairing new devices, through Windows' own Bluetooth.
// A mouse, a keyboard or a phone connects by itself; Windows has no way to start that from here, so only sound devices can be connected.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using Windows.Devices.Bluetooth;
using Windows.Devices.Enumeration;
using Windows.Foundation;

static class Blue {
  /* ---------- Windows' sound devices: the only door to "connect" and "disconnect" ---------- */
  [StructLayout(LayoutKind.Sequential, Pack = 4)] struct KEY { public Guid id; public int n; }
  [StructLayout(LayoutKind.Sequential)] struct KS { public Guid set; public int id, flags; }
  [StructLayout(LayoutKind.Sequential)] struct VAR { public short type, a, b, c; public IntPtr p, q; }
  [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ISounds { [PreserveSig] int All(int flow, int mask, out IList l); int NotUsed(); [PreserveSig] int Get([MarshalAs(UnmanagedType.LPWStr)] string id, out ISound d); }
  [Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IList { [PreserveSig] int Count(out int n); [PreserveSig] int Item(int i, out ISound d); }
  [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ISound { [PreserveSig] int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); [PreserveSig] int Props(int mode, out IProps p); }
  [Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IProps { int a(); int b(); [PreserveSig] int Get(ref KEY k, out VAR v); }
  [Guid("2A07407E-6497-4A18-9787-32F79BD0D98F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ITopology { int a(); [PreserveSig] int Connector(int i, out IConnector c); }
  [Guid("9C2C4058-23F5-41DE-877A-DF3AF236A09E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IConnector { int a(); int b(); int c(); int d(); int e(); int f(); int g(); [PreserveSig] int Other([MarshalAs(UnmanagedType.LPWStr)] out string id); }
  [Guid("28F54685-06FD-11D2-B27A-00A0C9223196"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IKs { [PreserveSig] int Property(ref KS p, int len, IntPtr data, int dlen, out int n); }
  [DllImport("ole32.dll")] static extern int PropVariantClear(ref VAR v);

  // Every sound end of a device, by the number Windows gives to the whole device
  static Dictionary<Guid, List<ISound>> Sounds() {
    var r = new Dictionary<Guid, List<ISound>>(); IList l; int n; if (((ISounds)new DeviceEnum()).All(2, 15, out l) != 0 || l.Count(out n) != 0) return r;
    for (int i = 0; i < n; i++) {
      ISound d; IProps p; if (l.Item(i, out d) != 0 || d.Props(0, out p) != 0) continue;
      var k = new KEY { id = new Guid("8C7ED206-3F8A-4827-B3AB-AE9E1FAEFC6C"), n = 2 }; VAR v; if (p.Get(ref k, out v) != 0) continue;
      if (v.type == 72 && v.p != IntPtr.Zero) { var g = (Guid)Marshal.PtrToStructure(v.p, typeof(Guid)); List<ISound> s; if (!r.TryGetValue(g, out s)) r[g] = s = new List<ISound>(); s.Add(d); } PropVariantClear(ref v);
    }
    return r;
  }
  static bool Switch(Guid box, bool on) {
    List<ISound> l; if (!Sounds().TryGetValue(box, out l)) return false; bool any = false; var all = (ISounds)new DeviceEnum();
    foreach (var s in l) {
      var t = typeof(ITopology).GUID; var c = typeof(IKs).GUID; object o; IConnector q; string id; ISound d; int n;
      if (s.Activate(ref t, 23, IntPtr.Zero, out o) != 0 || ((ITopology)o).Connector(0, out q) != 0 || q.Other(out id) != 0 || id == null || all.Get(id, out d) != 0 || d.Activate(ref c, 23, IntPtr.Zero, out o) != 0) continue;
      var p = new KS { set = new Guid("7FA06C40-B8F6-4C7E-8556-E8C33A12E54D"), id = on ? 0 : 1, flags = 1 }; if (((IKs)o).Property(ref p, Marshal.SizeOf(p), IntPtr.Zero, 0, out n) == 0) any = true;
    }
    return any;
  }

  /* ---------- devices ---------- */
  const string ON = "System.Devices.Aep.IsConnected", BOX = "System.Devices.Aep.ContainerId", MAJOR = "System.Devices.Aep.Bluetooth.Cod.Major", MINOR = "System.Devices.Aep.Bluetooth.Cod.Minor", LOOKS = "System.Devices.Aep.Bluetooth.Le.Appearance.Category", POWER = "{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2";
  static readonly string[] ask = { ON, BOX, MAJOR, MINOR, LOOKS };
  static object P(DeviceInformation d, string k) { object o; return d.Properties.TryGetValue(k, out o) ? o : null; }
  static int N(DeviceInformation d, string k) { var o = P(d, k); try { return o == null ? -1 : Convert.ToInt32(o); } catch (InvalidCastException) { return -1; } }
  static Guid Box(DeviceInformation d) { var o = P(d, BOX); return o is Guid ? (Guid)o : Guid.Empty; }
  static string Kind(DeviceInformation d) {
    int a = N(d, MAJOR), b = N(d, MINOR), c = N(d, LOOKS); if (a == 4) return "audio"; if (a == 2) return "phone"; if (a == 1) return "pc"; if (a == 5) return (b & 16) != 0 ? "keys" : (b & 32) != 0 ? "mouse" : "pad";
    if (c == 1) return "phone"; if (c == 2) return "pc"; if (c == 15) return "mouse"; if (c == 37) return "audio"; return "other"; // LE says "input device" without saying which
  }
  static List<DeviceInformation> Find(bool paired) {
    var l = new List<DeviceInformation>(); foreach (var s in new[] { BluetoothDevice.GetDeviceSelectorFromPairingState(paired), BluetoothLEDevice.GetDeviceSelectorFromPairingState(paired) }) try { l.AddRange(Helper.Get(DeviceInformation.FindAllAsync(s, ask, DeviceInformationKind.AssociationEndpoint), 5000)); } catch (Exception) { } return l;
  }
  static readonly Dictionary<Guid, KeyValuePair<DateTime, int>> power = new Dictionary<Guid, KeyValuePair<DateTime, int>>();
  static int Power(Guid box) {
    KeyValuePair<DateTime, int> k; lock (power) if (power.TryGetValue(box, out k) && (DateTime.Now - k.Key).TotalSeconds < 45) return k.Value; int n = -1;
    try { foreach (var d in Helper.Get(DeviceInformation.FindAllAsync("System.Devices.ContainerId:=\"{" + box + "}\"", new[] { POWER }, DeviceInformationKind.Device), 2500)) { int v = N(d, POWER); if (v >= 0 && v <= 100) n = v; } } catch (Exception) { }
    lock (power) power[box] = new KeyValuePair<DateTime, int>(DateTime.Now, n); return n;
  }
  static object List() {
    var snd = Sounds(); var seen = new HashSet<Guid>(); var l = new List<object>();
    foreach (var d in Find(true).OrderByDescending(x => Equals(P(x, ON), true))) { // a device can be there twice, as Bluetooth and as Bluetooth LE
      var box = Box(d); if (string.IsNullOrWhiteSpace(d.Name) || box != Guid.Empty && !seen.Add(box)) continue; bool on = Equals(P(d, ON), true);
      l.Add(new { id = d.Id, name = d.Name, on = on, kind = snd.ContainsKey(box) ? "audio" : Kind(d), can = snd.ContainsKey(box), power = on ? Power(box) : -1 });
    }
    object[] f; lock (found) f = found.Values.Where(d => !string.IsNullOrWhiteSpace(d.Name) && d.Pairing.CanPair && !d.Pairing.IsPaired).GroupBy(d => d.Name).Select(g => (object)new { id = g.First().Id, name = g.Key, kind = Kind(g.First()) }).ToArray();
    return new { devices = l, found = f, looking = watch.Count > 0, pin = pin, pinKind = pinKind };
  }

  /* ---------- looking for new ones: only while the user asked for it, because it makes Bluetooth sound stutter ---------- */
  static readonly Dictionary<string, DeviceInformation> found = new Dictionary<string, DeviceInformation>(); static readonly List<DeviceWatcher> watch = new List<DeviceWatcher>(); static Timer rest;
  static void Look(bool on) {
    lock (watch) {
      foreach (var w in watch) try { w.Stop(); } catch (Exception) { } watch.Clear(); if (rest != null) rest.Dispose(); rest = null; if (!on) return; lock (found) found.Clear();
      foreach (var s in new[] { BluetoothDevice.GetDeviceSelectorFromPairingState(false), BluetoothLEDevice.GetDeviceSelectorFromPairingState(false) }) {
        var w = DeviceInformation.CreateWatcher(s, ask, DeviceInformationKind.AssociationEndpoint);
        w.Added += (o, d) => { lock (found) found[d.Id] = d; }; w.Updated += (o, u) => { lock (found) { DeviceInformation d; if (found.TryGetValue(u.Id, out d)) d.Update(u); } }; w.Removed += (o, u) => { lock (found) found.Remove(u.Id); };
        w.Start(); watch.Add(w);
      }
      rest = new Timer(_ => Look(false), null, 40000, Timeout.Infinite);
    }
  }

  /* ---------- pairing: the number on the other device is shown, and the user says yes ---------- */
  static string pin = "", pinKind = "", typed = ""; static bool yes; static readonly AutoResetEvent said = new AutoResetEvent(false); static readonly object one = new object();
  static string Pair(string id) {
    if (!Monitor.TryEnter(one)) return "busy";
    try {
      DeviceInformation d; lock (found) if (!found.TryGetValue(id, out d)) return "gone"; Look(false); said.Reset(); var c = d.Pairing.Custom;
      TypedEventHandler<DeviceInformationCustomPairing, DevicePairingRequestedEventArgs> asked = (s, e) => {
        var hold = e.GetDeferral();
        try {
          if (e.PairingKind == DevicePairingKinds.ConfirmOnly) { e.Accept(); return; }
          pin = e.Pin ?? ""; pinKind = e.PairingKind == DevicePairingKinds.DisplayPin ? "show" : e.PairingKind == DevicePairingKinds.ProvidePin ? "type" : "match";
          if (pinKind == "show") { e.Accept(); return; } if (!said.WaitOne(40000) || !yes) return; if (pinKind == "type") e.Accept(typed); else e.Accept();
        } finally { hold.Complete(); }
      };
      c.PairingRequested += asked;
      try { var r = Helper.Get(c.PairAsync(DevicePairingKinds.ConfirmOnly | DevicePairingKinds.DisplayPin | DevicePairingKinds.ProvidePin | DevicePairingKinds.ConfirmPinMatch), 60000).Status; return r == DevicePairingResultStatus.Paired || r == DevicePairingResultStatus.AlreadyPaired ? "ok" : "fail"; }
      finally { c.PairingRequested -= asked; pin = pinKind = typed = ""; }
    } finally { Monitor.Exit(one); }
  }
  static DeviceInformation Known(string id) { return Find(true).FirstOrDefault(d => d.Id == id); }

  public static object Do(string what, string id, string text) {
    if (what == "list") return List();
    if (what == "look") { Look(true); return "ok"; } if (what == "stop") { Look(false); return "ok"; }
    if (what == "pair") return Pair(id);
    if (what == "yes" || what == "no") { yes = what == "yes"; typed = text; said.Set(); return "ok"; }
    var d = Known(id); if (d == null) return "gone";
    if (what == "remove") { var r = Helper.Get(d.Pairing.UnpairAsync(), 15000).Status; return r == DeviceUnpairingResultStatus.Unpaired || r == DeviceUnpairingResultStatus.AlreadyUnpaired ? "ok" : "fail"; }
    if (what == "on" || what == "off") {
      bool want = what == "on"; if (!Switch(Box(d), want)) return "fail";
      for (int i = 0; i < 24; i++) { Thread.Sleep(500); d = Known(id); if (d != null && Equals(P(d, ON), true) == want) return "ok"; } return want ? "away" : "fail";
    }
    return "fail";
  }
}
