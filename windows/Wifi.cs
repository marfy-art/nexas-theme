// The Wi-Fi networks around, and joining one, through Windows' own Wi-Fi service
using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security;
using System.Text;
using System.Threading;

static class Wifi {
  [DllImport("wlanapi.dll")] static extern int WlanOpenHandle(int v, IntPtr r, out int n, out IntPtr h);
  [DllImport("wlanapi.dll")] static extern int WlanCloseHandle(IntPtr h, IntPtr r);
  [DllImport("wlanapi.dll")] static extern int WlanEnumInterfaces(IntPtr h, IntPtr r, out IntPtr l);
  [DllImport("wlanapi.dll")] static extern int WlanScan(IntPtr h, ref Guid g, IntPtr s, IntPtr i, IntPtr r);
  [DllImport("wlanapi.dll")] static extern int WlanGetAvailableNetworkList(IntPtr h, ref Guid g, int f, IntPtr r, out IntPtr l);
  [DllImport("wlanapi.dll", CharSet = CharSet.Unicode)] static extern int WlanSetProfile(IntPtr h, ref Guid g, int f, string xml, string sec, bool over, IntPtr r, out int why);
  [DllImport("wlanapi.dll", CharSet = CharSet.Unicode)] static extern int WlanDeleteProfile(IntPtr h, ref Guid g, string n, IntPtr r);
  [DllImport("wlanapi.dll")] static extern int WlanConnect(IntPtr h, ref Guid g, ref CONNECT c, IntPtr r);
  [DllImport("wlanapi.dll")] static extern void WlanFreeMemory(IntPtr p);
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct CONNECT { public int mode; [MarshalAs(UnmanagedType.LPWStr)] public string profile; public IntPtr ssid, bssids; public int type, flags; }
  class Net { public string ssid, profile; public int bars, auth, flags; public bool locked; }

  static T With<T>(Func<IntPtr, Guid, T> f) {
    int n; IntPtr h, l; if (WlanOpenHandle(2, IntPtr.Zero, out n, out h) != 0) throw new InvalidOperationException();
    try { if (WlanEnumInterfaces(h, IntPtr.Zero, out l) != 0) throw new InvalidOperationException(); Guid g; try { if (Marshal.ReadInt32(l) < 1) throw new InvalidOperationException(); g = (Guid)Marshal.PtrToStructure(l + 8, typeof(Guid)); } finally { WlanFreeMemory(l); } return f(h, g); }
    finally { WlanCloseHandle(h, IntPtr.Zero); }
  }
  static List<Net> Read(IntPtr h, Guid g) {
    IntPtr l; if (WlanGetAvailableNetworkList(h, ref g, 0, IntPtr.Zero, out l) != 0) throw new InvalidOperationException();
    try {
      var r = new List<Net>(); int n = Marshal.ReadInt32(l);
      for (int i = 0; i < n; i++) {
        var p = l + 8 + i * 628; var raw = new byte[Math.Min(32, Marshal.ReadInt32(p + 512))]; Marshal.Copy(p + 516, raw, 0, raw.Length); if (raw.Length == 0) continue; // hidden networks have no name
        r.Add(new Net { profile = Marshal.PtrToStringUni(p), ssid = Encoding.UTF8.GetString(raw), bars = Marshal.ReadInt32(p + 604), locked = Marshal.ReadInt32(p + 608) != 0, auth = Marshal.ReadInt32(p + 612), flags = Marshal.ReadInt32(p + 620) });
      }
      return r;
    } finally { WlanFreeMemory(l); }
  }
  public static object List(bool scan) {
    return With((h, g) => { if (scan) { WlanScan(h, ref g, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero); Thread.Sleep(1500); } // a scan makes Bluetooth stutter on laptops where both share one chip, so only when the list is opened
      return (object)Read(h, g).GroupBy(n => n.ssid).Select(s => new { ssid = s.Key, bars = s.Max(n => n.bars), @lock = s.First().locked, known = s.Any(n => (n.flags & 2) != 0), on = s.Any(n => (n.flags & 1) != 0) }).OrderByDescending(n => n.on).ThenByDescending(n => n.bars).ToList(); });
  }
  public static string Join(string ssid, string pass) {
    return With((h, g) => {
      var all = Read(h, g).Where(n => n.ssid == ssid).ToList(); var net = all.FirstOrDefault(n => (n.flags & 2) != 0) ?? all.FirstOrDefault(); if (net == null) return "fail";
      string name = net.profile; bool made = false;
      if (string.IsNullOrEmpty(name)) {
        if (net.locked && pass == "") return "password"; if (net.locked && net.auth != 7 && net.auth != 9 && net.auth != 4) return "fail"; // company networks with user names
        string x = SecurityElement.Escape(ssid), hex = string.Concat(Encoding.UTF8.GetBytes(ssid).Select(b => b.ToString("X2")));
        string sec = !net.locked ? "<authEncryption><authentication>open</authentication><encryption>none</encryption><useOneX>false</useOneX></authEncryption>" : "<authEncryption><authentication>" + (net.auth == 9 ? "WPA3SAE" : net.auth == 4 ? "WPAPSK" : "WPA2PSK") + "</authentication><encryption>AES</encryption><useOneX>false</useOneX></authEncryption><sharedKey><keyType>passPhrase</keyType><protected>false</protected><keyMaterial>" + SecurityElement.Escape(pass) + "</keyMaterial></sharedKey>";
        int why; if (WlanSetProfile(h, ref g, 0, "<?xml version=\"1.0\"?><WLANProfile xmlns=\"http://www.microsoft.com/networking/WLAN/profile/v1\"><name>" + x + "</name><SSIDConfig><SSID><hex>" + hex + "</hex><name>" + x + "</name></SSID></SSIDConfig><connectionType>ESS</connectionType><connectionMode>auto</connectionMode><MSM><security>" + sec + "</security></MSM></WLANProfile>", null, false, IntPtr.Zero, out why) != 0) return "fail";
        name = ssid; made = true;
      }
      var c = new CONNECT { mode = 0, profile = name, type = 1 }; bool on = false;
      if (WlanConnect(h, ref g, ref c, IntPtr.Zero) == 0) for (int i = 0; i < 30 && !on; i++) { Thread.Sleep(500); on = Read(h, g).Any(n => n.ssid == ssid && (n.flags & 1) != 0); }
      if (!on && made) WlanDeleteProfile(h, ref g, name, IntPtr.Zero); // a wrong password is not remembered
      return on ? "ok" : made && net.locked ? "password" : "fail";
    });
  }
}
