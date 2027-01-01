package app.nexus.share;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.net.wifi.WifiManager;
import android.net.wifi.p2p.WifiP2pConfig;
import android.net.wifi.p2p.WifiP2pGroup;
import android.net.wifi.p2p.WifiP2pManager;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.os.StatFs;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.nio.channels.FileChannel;
import java.security.SecureRandom;
import java.util.Collections;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Lets another phone come straight to this one: makes a small Wi-Fi of its own, and answers on it like the laptop does. No router, no internet. */
@SuppressLint("MissingPermission") final class Host implements Serve.Box {
  interface Told { void ready(); void joined(); void failed(String why); }
  static final String PAGE = "http://nexus.phone"; // never leaves the phone: the page is packed into the app
  private final Link link; private final Context app; private final Handler ui = new Handler(Looper.getMainLooper()); private final Serve serve; private Told told; private volatile boolean over, was;
  private WifiP2pManager p2p; private WifiP2pManager.Channel line; private WifiManager.LocalOnlyHotspotReservation spot; private final Map<String, Link.Job> jobs = new ConcurrentHashMap<>();
  volatile String code = "";
  Host(Link l) { link = l; app = l.app; serve = new Serve(this, Far.name(app)); }

  /* ----- what Android wants to be asked ----- */
  static String[] asks() { return Build.VERSION.SDK_INT >= 33 ? new String[] {Manifest.permission.NEARBY_WIFI_DEVICES} : new String[] {Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}; }
  static boolean may(Context c) { return c.checkSelfPermission(asks()[0]) == PackageManager.PERMISSION_GRANTED; }
  static boolean placeOff(Context c) { LocationManager m = c.getSystemService(LocationManager.class); return Build.VERSION.SDK_INT < 33 && m != null && !m.isLocationEnabled(); } // older Android makes no Wi-Fi while Location is off

  /* ----- the Wi-Fi ----- */
  void start(Told t) {
    told = t; p2p = app.getSystemService(WifiP2pManager.class); line = p2p == null ? null : p2p.initialize(app, Looper.getMainLooper(), null);
    if (line == null) { spot(); return; }
    p2p.removeGroup(line, done(() -> make(0))); // an old one that was left behind
  }
  private WifiP2pManager.ActionListener done(Runnable r) { return new WifiP2pManager.ActionListener() { @Override public void onSuccess() { r.run(); } @Override public void onFailure(int e) { r.run(); } }; }
  private static String word(int n) { String s = "abcdefghjkmnpqrstuvwxyz23456789"; SecureRandom r = new SecureRandom(); StringBuilder b = new StringBuilder(); while (n-- > 0) b.append(s.charAt(r.nextInt(s.length()))); return b.toString(); }
  private void make(int turn) { // 5 GHz first: it is several times faster
    if (over) return; if (turn > 1) { spot(); return; }
    String name = "DIRECT-" + word(2) + "-NEXUS", pass = word(12); AtomicBoolean once = new AtomicBoolean(); Runnable next = () -> { if (once.compareAndSet(false, true)) p2p.removeGroup(line, done(() -> make(turn + 1))); };
    try {
      WifiP2pConfig c = new WifiP2pConfig.Builder().setNetworkName(name).setPassphrase(pass).setGroupOperatingBand(turn == 0 ? WifiP2pConfig.GROUP_OWNER_BAND_5GHZ : WifiP2pConfig.GROUP_OWNER_BAND_AUTO).enablePersistentMode(false).build();
      p2p.createGroup(line, c, new WifiP2pManager.ActionListener() { @Override public void onSuccess() { look(name, pass, once, next, 0); } @Override public void onFailure(int e) { next.run(); } });
    } catch (RuntimeException e) { next.run(); return; }
    ui.postDelayed(next, 9000);
  }
  private void look(String name, String pass, AtomicBoolean once, Runnable next, int n) { // it is really there only when Android can tell about it
    if (over || once.get()) return;
    p2p.requestGroupInfo(line, (WifiP2pGroup g) -> {
      if (over || once.get()) return; String ip = g == null || g.getInterface() == null ? "" : ip(g.getInterface());
      if (g != null && g.isGroupOwner() && !ip.isEmpty()) { if (once.compareAndSet(false, true)) up(g.getNetworkName() == null ? name : g.getNetworkName(), g.getPassphrase() == null ? pass : g.getPassphrase(), ip); return; }
      if (n < 25) ui.postDelayed(() -> look(name, pass, once, next, n + 1), 300); else next.run();
    });
  }
  private static String ip(String face) { try { NetworkInterface f = NetworkInterface.getByName(face); if (f != null) for (InetAddress a : Collections.list(f.getInetAddresses())) if (a instanceof Inet4Address) return a.getHostAddress(); } catch (IOException | RuntimeException ignored) { } return ""; }
  private static Set<String> ips() { Set<String> s = new HashSet<>(); try { for (NetworkInterface f : Collections.list(NetworkInterface.getNetworkInterfaces())) for (InetAddress a : Collections.list(f.getInetAddresses())) if (a instanceof Inet4Address && a.isSiteLocalAddress()) s.add(a.getHostAddress()); } catch (IOException | RuntimeException ignored) { } return s; }
  @SuppressWarnings("deprecation") private void spot() { // phones without Wi-Fi Direct
    if (over) return; Set<String> before = ips();
    try {
      app.getSystemService(WifiManager.class).startLocalOnlyHotspot(new WifiManager.LocalOnlyHotspotCallback() {
        @Override public void onStarted(WifiManager.LocalOnlyHotspotReservation r) {
          if (over) { r.close(); return; } spot = r; String n, p;
          if (Build.VERSION.SDK_INT >= 30) { n = r.getSoftApConfiguration().getSsid(); p = r.getSoftApConfiguration().getPassphrase(); } else { n = r.getWifiConfiguration().SSID; p = r.getWifiConfiguration().preSharedKey; }
          if (n == null || p == null) { fail(); return; } Set<String> now = ips(); now.removeAll(before); up(n, p, now.size() == 1 ? now.iterator().next() : "");
        }
        @Override public void onStopped() { if (!over) told.failed("Android closed the connection. Try again."); }
        @Override public void onFailed(int e) { fail(); }
      }, ui);
    } catch (RuntimeException e) { fail(); }
  }
  private void fail() { if (!over) told.failed("This phone could not make a connection. Turn off its hotspot, turn Wi-Fi on, and try again. Or let the other phone show its code."); }
  private void up(String name, String pass, String ip) {
    new Thread(() -> { try { serve.only = ip; int port = serve.start(8790); code = Qr.code(name, pass, port + "/" + serve.token + (ip.isEmpty() ? "" : "/" + ip)); if (over) { serve.stop(); return; } Card.give(code); ui.post(() -> { if (!over) told.ready(); }); } catch (IOException | IllegalArgumentException e) { ui.post(this::fail); } }).start();
  }
  void stop() {
    over = true; Card.give(null); new Thread(serve::stop).start(); if (spot != null) spot.close(); // the server says goodbye first
    if (p2p != null && line != null) { WifiP2pManager.Channel l = line; ui.postDelayed(() -> p2p.removeGroup(l, done(() -> { if (Build.VERSION.SDK_INT >= 27) l.close(); })), 400); }
  }

  /* ----- files ----- */
  boolean busy() { return serve.busy(); }
  void offer(Link.Job j) { jobs.put(j.id, j); serve.offer(new Serve.Out(j.id, j.name, j.size, j.dir)); }
  void forget(String id) { serve.forget(id); }
  void say(String t) { serve.text(t); }
  long[] coming() { long a = 0, b = 0; synchronized (serve.ins) { for (Serve.In i : serve.ins.values()) if (Serve.live(i)) { a += i.live; b += i.size; } } return new long[] {a, b}; }
  @Override public Serve.Slot make(String name, String dir, long size) throws IOException {
    if (new StatFs(Environment.getExternalStorageDirectory().getPath()).getAvailableBytes() < size + (20 << 20)) throw new IOException("full");
    Store.Spot s = Store.make(app, name, dir); ParcelFileDescriptor p = app.getContentResolver().openFileDescriptor(s.uri, "rw"); if (p == null) { s.drop(); throw new IOException(); } FileChannel c = new FileOutputStream(p.getFileDescriptor()).getChannel();
    return new Serve.Slot() {
      @Override public FileChannel channel() { return c; }
      @Override public String done() throws IOException { p.close(); s.done(); return Store.clean(name); }
      @Override public void drop() { try { c.close(); p.close(); } catch (IOException ignored) { } s.drop(); }
    };
  }
  @Override public FileChannel open(String id) throws IOException { Link.Job j = jobs.get(id); if (j == null) throw new IOException(); return j.openFile(); }
  private final AtomicBoolean soon = new AtomicBoolean();
  @Override public void changed() {
    if (serve.joined && !was) { was = true; told.joined(); }
    if (soon.compareAndSet(false, true)) ui.postDelayed(() -> { soon.set(false); if (over) return;
      for (Serve.Out o : serve.list()) { Link.Job j = jobs.get(o.id); if (j == null || !j.live()) continue; boolean turn = !j.state.equals(o.state); j.sent = o.live; if (turn) { j.state = o.state; if (o.state.equals("done")) { j.saved = j.name; j.sent = j.size; j.clear(); } } j.tell(turn); }
      link.hosted(); }, 200);
  }
  /** What the page of this phone shows. */
  String view() {
    JSONObject v = new JSONObject();
    try {
      JSONArray in = new JSONArray(), t = new JSONArray();
      synchronized (serve.ins) { for (Serve.In i : serve.ins.values()) if (!i.state.equals("stopped")) in.put(new JSONObject().put("id", i.id).put("name", i.saved.isEmpty() ? i.name : i.saved).put("size", i.size).put("p", i.state.equals("done") ? 100 : i.state.equals("failed") ? -1 : i.size > 0 ? Math.min(99, i.live * 100 / i.size) : 0).put("error", i.why)); }
      synchronized (serve.texts) { for (String[] x : serve.texts) if (x[1].equals("in")) t.put(new JSONObject().put("id", x[0]).put("text", x[2])); }
      v.put("status", "ok").put("peer", true).put("host", true).put("online", serve.here()).put("laptop", serve.guest.isEmpty() ? "Other phone" : serve.guest).put("box", "").put("out", in).put("texts", t);
    } catch (JSONException ignored) { }
    return v.toString();
  }
}
