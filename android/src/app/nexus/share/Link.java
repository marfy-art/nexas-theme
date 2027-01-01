package app.nexus.share;

import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.ConnectivityManager;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.RouteInfo;
import android.net.Uri;
import android.net.wifi.WifiNetworkSpecifier;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.webkit.CookieManager;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.URL;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.CRC32;
import org.json.JSONArray;
import org.json.JSONObject;

/** Joins the laptop's own Wi-Fi and moves the files. Lives as long as the process, so it goes on when the screen is off or the window is closed. */
final class Link {
  enum State { OFF, JOINING, OPENING, MAKING, WAITING, ON, LOST, FAILED } // MAKING and WAITING: this phone shows its own code
  interface Watcher { void state(State s, String why); void file(Job j); void saved(String id, int percent, String error); default void host() { } }

  private static Link one;
  static synchronized Link get(Context c) { if (one == null) one = new Link(c.getApplicationContext()); return one; }

  final Context app;
  private final ConnectivityManager cm;
  private final SharedPreferences store;
  private final Handler ui = new Handler(Looper.getMainLooper());
  private final ExecutorService files = Executors.newSingleThreadExecutor(), gets = Executors.newSingleThreadExecutor();
  private ConnectivityManager.NetworkCallback cb;
  private volatile Network net;
  volatile State state = State.OFF;
  volatile String why = "", page = "", base = "";
  private int tries;
  private int turn; // goes up with every new try, so late answers of an old one are ignored
  Watcher watcher;
  final Map<String, Job> jobs = new LinkedHashMap<>();
  private final Set<String> getting = ConcurrentHashMap.newKeySet(), taken = ConcurrentHashMap.newKeySet(); private final Map<String, Uri> spots = new ConcurrentHashMap<>(); // where a saved file is, to open it
  final Far far; volatile Host host; private String[] goal = {"", "", ""}; // the Wi-Fi to join: name, password, and what a phone adds to its code

  private Link(Context c) { app = c; cm = c.getSystemService(ConnectivityManager.class); store = c.getSharedPreferences("laptop", Context.MODE_PRIVATE); far = new Far(this); }

  String name() { return store.getString("name", ""); }
  boolean peer() { return host != null || !goal[2].isEmpty(); }
  String other() { return host != null || peer() ? "the other phone" : goal[0]; }
  /** A code was seen. One of a laptop is kept for next time, one of a phone is only good once. */
  void use(String[] w) { goal = w; if (w[2].isEmpty()) remember(w[0], w[1]); }
  void useLaptop() { goal = new String[] {name(), store.getString("pass", ""), ""}; }
  private void remember(String name, String pass) { store.edit().putString("name", name).putString("pass", pass).apply(); }

  private void set(State s, String w) { ui.post(() -> { state = s; why = w; if (watcher != null) watcher.state(s, w); if (s == State.ON || s == State.OFF || s == State.LOST || s == State.FAILED) Stay.update(app); }); }
  boolean busy() { synchronized (jobs) { for (Job j : jobs.values()) if (j.live()) return true; } Host h = host; return !getting.isEmpty() || h != null && h.busy(); }
  boolean alive() { return state == State.JOINING || state == State.OPENING || state == State.ON || state == State.LOST || state == State.MAKING || state == State.WAITING; }

  /* ----- Wi-Fi ----- */
  void join() { ui.post(() -> { shut(); tries = 0; ask(); }); }
  private void ask() {
    String name = goal[0], pass = goal[1], more = goal[2]; if (name.isEmpty()) return;
    drop(); final int mine = ++turn;
    WifiNetworkSpecifier.Builder b = new WifiNetworkSpecifier.Builder().setSsid(name);
    try { if (!pass.isEmpty()) b.setWpa2Passphrase(pass); } catch (IllegalArgumentException e) { set(State.FAILED, "This Wi-Fi password does not work on this phone."); return; }
    NetworkRequest r = new NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI).removeCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).setNetworkSpecifier(b.build()).build();
    cb = new ConnectivityManager.NetworkCallback() {
      private boolean opened;
      @Override public void onAvailable(Network n) { if (mine == turn) { net = n; cm.bindProcessToNetwork(n); set(State.OPENING, ""); } }
      @Override public void onLinkPropertiesChanged(Network n, LinkProperties p) { String g = more.indexOf('/') != more.lastIndexOf('/') ? more.substring(more.lastIndexOf('/') + 1) : gateway(p); if (p.getLinkAddresses().stream().noneMatch(a -> a.getAddress() instanceof Inet4Address)) return; if (mine == turn && !opened && g != null) { opened = true; new Thread(() -> open(n, g, more, mine)).start(); } }
      @Override public void onLost(Network n) { if (mine == turn) ui.post(() -> lost(mine)); }
      @Override public void onUnavailable() { if (mine == turn) ui.post(() -> { if (mine != turn) return; if (tries > 0 && busy()) { lost(mine); return; } drop(); set(State.FAILED, more.isEmpty() ? "Could not join " + name + ". Check that sharing is on, on the laptop." : "Could not reach the other phone. Keep its code open and the phones close together."); }); }
    };
    set(tries > 0 ? State.LOST : State.JOINING, "");
    try { cm.requestNetwork(r, cb, ui, 60000); } catch (RuntimeException e) { cb = null; set(State.FAILED, "The phone did not let NEXUS use Wi-Fi."); }
  }
  private void lost(int mine) {
    if (mine != turn) return;
    drop();
    if (++tries > 20) { set(State.FAILED, peer() ? "The other phone is gone." : "The laptop's Wi-Fi is gone."); return; }
    set(State.LOST, ""); final int t = turn;
    ui.postDelayed(() -> { if (t == turn && state == State.LOST) ask(); }, Math.min(1000L * tries, 8000));
  }
  private void drop() {
    if (cb != null) try { cm.unregisterNetworkCallback(cb); } catch (IllegalArgumentException ignored) { }
    cb = null; net = null; cm.bindProcessToNetwork(null);
  }
  void leave() { far.stop(); ui.post(() -> { shut(); taken.clear(); turn++; synchronized (jobs) { for (Job j : jobs.values()) if (j.live()) j.stop("stopped", ""); } drop(); page = base = ""; set(State.OFF, ""); }); }
  /* ----- this phone shows its own code, and another phone joins it ----- */
  void receive() { ui.post(() -> { shut(); turn++; drop(); goal = new String[] {"", "", ""}; page = base = ""; final int mine = ++turn; set(State.MAKING, ""); Host h = host = new Host(this); h.start(new Host.Told() {
    @Override public void ready() { if (mine == turn) set(State.WAITING, ""); }
    @Override public void joined() { ui.post(() -> { if (mine != turn || !page.isEmpty()) return; base = Host.PAGE; page = Host.PAGE + "/#host"; set(State.ON, ""); }); }
    @Override public void failed(String w) { ui.post(() -> { if (mine != turn) return; turn++; shut(); page = base = ""; set(State.FAILED, w); }); }
  }); }); }
  private void shut() { Host h = host; host = null; if (h != null) h.stop(); }
  void post(Runnable r) { ui.post(r); }
  void hosted() { Watcher w = watcher; if (w != null) w.host(); }
  private static String gateway(LinkProperties p) {
    for (RouteInfo r : p.getRoutes()) if (r.isDefaultRoute() && r.getGateway() instanceof Inet4Address && !r.getGateway().isAnyLocalAddress()) return r.getGateway().getHostAddress();
    for (java.net.InetAddress a : p.getDnsServers()) if (a instanceof Inet4Address) return a.getHostAddress();
    return null;
  }
  /** The laptop answers on its own address with the way to the NEXUS page. */
  private void open(Network n, String gate, String more, int mine) {
    final String[] p = more.split("/"); final boolean phone = !more.isEmpty(); final String door = phone ? "http://" + gate + ":" + p[0] : "";
    for (int i = 0; i < 25 && mine == turn; i++) {
      try {
        HttpURLConnection c = (HttpURLConnection) n.openConnection(new URL(phone ? door + "/api/hello" : "http://" + gate + "/"));
        c.setInstanceFollowRedirects(false); c.setConnectTimeout(3000); c.setReadTimeout(3000);
        int code = c.getResponseCode(); String to = phone ? (code == 200 && text(c).contains("nexus-phone") ? door + "/#" + p[1] : null) : code == 302 ? c.getHeaderField("Location") : null; c.disconnect();
        if (to != null && to.matches("http://" + gate.replace(".", "\\.") + ":\\d+/#[\\w-]+")) {
          if (mine != turn) return;
          base = to.substring(0, to.indexOf("/#")); page = to; tries = 0; set(State.ON, ""); return;
        }
      } catch (IOException ignored) { }
      try { Thread.sleep(600); } catch (InterruptedException e) { return; }
    }
    if (mine == turn) ui.post(() -> { if (mine == turn) { turn++; drop(); set(State.FAILED, phone ? "Joined, but the other phone did not answer. Show its code again." : "Joined the Wi-Fi, but NEXUS did not answer on it. Start sharing again on the laptop."); } });
  }
  private HttpURLConnection call(String path, String method) throws IOException {
    Network n = net; if (n == null || base.isEmpty()) throw new IOException("no line");
    HttpURLConnection c = (HttpURLConnection) n.openConnection(new URL(base + path));
    c.setRequestMethod(method); c.setConnectTimeout(6000); c.setReadTimeout(20000); c.setUseCaches(false);
    String cookie = CookieManager.getInstance().getCookie(base); if (cookie != null) c.setRequestProperty("Cookie", cookie);
    return c;
  }
  private static String text(HttpURLConnection c) throws IOException {
    InputStream in = c.getResponseCode() < 400 ? c.getInputStream() : c.getErrorStream(); if (in == null) return "{}";
    try (InputStream i = in) { byte[] b = new byte[8192]; java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream(); for (int n; (n = i.read(b)) > 0;) o.write(b, 0, n); return o.toString("UTF-8"); }
  }
  static final class Refused extends IOException { final int code; Refused(int c, String m) { super(m); code = c; } }
  private static JSONObject answer(HttpURLConnection c) throws IOException {
    int code = c.getResponseCode(); JSONObject o; try { o = new JSONObject(text(c)); } catch (org.json.JSONException e) { o = new JSONObject(); }
    if (code != 200) throw new Refused(code, o.optString("error", "The laptop did not answer.")); return o;
  }
  /** Asks the laptop something outside the page. */
  JSONObject post(String path, JSONObject b, int wait) throws IOException { HttpURLConnection c = call(path, "POST"); c.setReadTimeout(wait); c.setDoOutput(true); try (OutputStream o = c.getOutputStream()) { o.write(b.toString().getBytes(StandardCharsets.UTF_8)); } return answer(c); }
  void tell(String path, byte[] b, String type) throws IOException { HttpURLConnection c = call(path, "POST"); c.setDoOutput(true); c.setRequestProperty("Content-Type", type); c.setFixedLengthStreamingMode(b.length); try (OutputStream o = c.getOutputStream()) { o.write(b); } answer(c); }
  /** The page is open and the other side has said yes. */
  void ready() { if (!peer()) far.start(); }
  /** Keeps this phone "connected" on the laptop while the page sleeps. */
  void ping() { if (state == State.ON && host == null) try { HttpURLConnection c = call("/api/ping", "POST"); c.setDoOutput(true); c.setFixedLengthStreamingMode(0); c.getOutputStream().close(); text(c); } catch (IOException | RuntimeException ignored) { } }

  /* ----- phone to laptop ----- */
  final class Job {
    final String id = UUID.randomUUID().toString().replace("-", ""); final Uri uri; final File file; final String dir, to; String name; long size, time, sent; String state = "wait", why = "", saved = "", up = "";
    private final Set<HttpURLConnection> lines = ConcurrentHashMap.newKeySet(); private File copy; private long told;
    // one round of sending
    private long next, done; private int chunk, lanes; private JSONArray have; private IOException bad; private JSONObject end; private final Map<Long, Integer> going = new ConcurrentHashMap<>();
    Job(Uri u, File f, String d, String t) { uri = u; file = f; dir = d; to = t; if (f != null) { name = f.getName(); size = f.length(); time = f.lastModified(); } }
    boolean live() { return state.equals("wait") || state.equals("send") || state.equals("again"); }
    JSONObject json() { JSONObject o = new JSONObject(); try { o.put("id", id).put("name", name).put("dir", dir).put("size", size).put("sent", sent).put("state", state).put("why", why).put("saved", saved); } catch (org.json.JSONException ignored) { } return o; }
    void tell(boolean now) { long t = System.currentTimeMillis(); if (!now && t - told < 250) return; told = t; ui.post(() -> { if (watcher != null) watcher.file(this); if (now) Stay.update(app); }); }
    synchronized void stop(String s, String w) { state = s; why = w; for (HttpURLConnection c : lines) c.disconnect(); notifyAll(); tell(true); }

    FileChannel openFile() throws IOException {
      if (file != null) return new FileInputStream(file).getChannel();
      if (copy != null) return new FileInputStream(copy).getChannel();
      ParcelFileDescriptor p = app.getContentResolver().openFileDescriptor(uri, "r"); if (p == null) throw new IOException();
      return new ParcelFileDescriptor.AutoCloseInputStream(p).getChannel();
    }
    /** Files from cloud apps cannot be read from the middle, and some do not know their size: those are copied first. */
    private void prepare() throws IOException {
      try (FileChannel c = openFile()) { long n = c.size(); c.position(Math.max(0, n - 1)); if (n > 0 && c.read(ByteBuffer.allocate(1), n - 1) == 1) { size = n; return; } if (n == 0 && size == 0) return; } catch (IOException | SecurityException ignored) { }
      if (file != null) throw new IOException();
      File f = new File(app.getCacheDir(), id); 
      try (InputStream in = app.getContentResolver().openInputStream(uri); OutputStream o = new FileOutputStream(f)) { if (in == null) throw new IOException(); byte[] b = new byte[1 << 18]; for (int n; (n = in.read(b)) > 0;) { if (!live()) throw new IOException(); o.write(b, 0, n); } } catch (IOException | SecurityException e) { f.delete(); throw new IOException(e); }
      copy = f; size = f.length();
    }
    /** Between two phones, the one that shows the code only offers: the other one comes and takes it. */
    private void offer(Host h) {
      try { prepare(); } catch (IOException | SecurityException e) { if (live()) stop("failed", "The phone could not read this file. Pick it again."); return; }
      if (live()) { tell(true); h.offer(this); }
    }
    void clear() { if (copy != null) copy.delete(); }
    void run() {
      if (!live()) return; Host h = host; if (h != null) { offer(h); return; }
      state = "send"; tell(true); long wait = 500; int odd = 0;
      try { prepare(); } catch (IOException | SecurityException e) { if (live()) stop("failed", "The phone could not read this file. Pick it again."); return; }
      try {
        while (live()) try {
          HttpURLConnection c = call("/api/up", "POST"); c.setDoOutput(true); lines.add(c); JSONObject s;
          try { try (OutputStream o = c.getOutputStream()) { o.write(new JSONObject().put("name", name).put("dir", dir).put("to", to).put("size", size).put("mtime", time).put("job", id).toString().getBytes(StandardCharsets.UTF_8)); } s = answer(c); } finally { lines.remove(c); }
          up = s.optString("id"); if (!live()) { gone(); return; }
          state = "send";
          if (!s.optBoolean("done")) { long before = sent; s = pieces(s); if (sent > before) wait = 500; if (s == null) continue; }
          synchronized (this) { if (!live()) return; state = "done"; sent = size; saved = s.optString("saved"); } tell(true); return;
        } catch (IOException | RuntimeException e) {
          if (!live()) return;
          int code = e instanceof Refused ? ((Refused) e).code : 0;
          if ("read".equals(e.getMessage())) { stop("failed", "The phone could not read this file. Pick it again."); return; }
          if (code == 401 || code == 403 || code == 410 || code == 413 || code == 507 || (code == 400 && odd++ >= 5)) { stop("failed", e.getMessage()); return; }
          synchronized (this) { if (!live()) return; state = "again"; tell(true); try { wait(wait); } catch (InterruptedException x) { return; } } wait = Math.min(wait * 2, 4000);
        } catch (org.json.JSONException e) { stop("failed", "Something went wrong."); }
      } finally { if (copy != null) copy.delete(); }
    }
    private synchronized long[] take() throws org.json.JSONException {
      if (bad != null || !live()) return null;
      for (int i = 0; i < have.length(); i++) if (next >= have.getJSONArray(i).getLong(0) && next < have.getJSONArray(i).getLong(1)) next = have.getJSONArray(i).getLong(1);
      if (next >= size) return null;
      long a = next, b = Math.min(size, a + chunk); for (int i = 0; i < have.length(); i++) { long h = have.getJSONArray(i).getLong(0); if (h > a && h < b) b = h; }
      next = b; return new long[] {a, b};
    }
    private synchronized void count() { long n = done; for (int g : going.values()) n += g; sent = Math.min(n, size); }
    /** Sends everything that is missing over three lines at once. null = ask the laptop again. */
    private JSONObject pieces(JSONObject s) throws IOException, org.json.JSONException {
      next = s.getLong("offset"); chunk = Math.min(s.getInt("chunk"), bite); have = s.optJSONArray("have"); if (have == null) have = new JSONArray(); done = next; going.clear(); bad = null; end = null;
      for (int i = 0; i < have.length(); i++) done += have.getJSONArray(i).getLong(1) - have.getJSONArray(i).getLong(0);
      final int most = s.getInt("chunk"); Thread[] t = new Thread[3];
      for (int i = 0; i < 3; i++) { t[i] = new Thread(() -> lane(s.optString("id"), most)); t[i].start(); }
      for (Thread x : t) try { x.join(); } catch (InterruptedException e) { throw new IOException(e); }
      if (bad != null) { if (!(bad instanceof Refused)) bite = Math.max(bite / 2, 128 << 10); throw bad; } return end;
    }
    private void lane(String key, int most) {
      ByteBuffer buf = ByteBuffer.allocate(most);
      try (FileChannel f = openFile()) {
        for (long[] p; (p = take()) != null;) {
          int len = (int) (p[1] - p[0]); buf.clear(); buf.limit(len);
          try { while (buf.hasRemaining()) if (f.read(buf, p[0] + buf.position()) < 0) throw new IOException(); } catch (IOException e) { throw new IOException("read"); }
          CRC32 crc = new CRC32(); crc.update(buf.array(), 0, len); long t0 = System.currentTimeMillis();
          HttpURLConnection c = call("/api/up/" + key + "?at=" + p[0] + "&crc=" + crc.getValue(), "PUT"); lines.add(c); if (!live()) { c.disconnect(); return; }
          try {
            c.setDoOutput(true); c.setFixedLengthStreamingMode(len);
            try (OutputStream o = c.getOutputStream()) { for (int n = 0; n < len;) { int k = Math.min(128 << 10, len - n); o.write(buf.array(), n, k); n += k; going.put(p[0], n); count(); tell(false); } }
            JSONObject a = answer(c); synchronized (this) { done += len; going.remove(p[0]); if (a.optBoolean("done")) end = a; } count(); tell(false);
          } catch (IOException e) { c.disconnect(); throw e; } finally { going.remove(p[0]); lines.remove(c); }
          long ms = System.currentTimeMillis() - t0; synchronized (this) { if (ms < 700) bite = chunk = Math.min(chunk * 2, most); else if (ms > 6000) bite = chunk = Math.max(chunk / 2, 128 << 10); }
        }
      } catch (IOException | org.json.JSONException | RuntimeException e) { // closing a line that is just being used can end in any RuntimeException
        synchronized (this) { if (bad == null) { bad = e instanceof IOException ? (IOException) e : new IOException(e instanceof SecurityException ? "read" : "line"); for (HttpURLConnection c : lines) c.disconnect(); } }
      }
    }
    void gone() { if (up.isEmpty()) return; new Thread(() -> { try { HttpURLConnection c = call("/api/up/" + up, "DELETE"); text(c); } catch (IOException | RuntimeException ignored) { } }).start(); }
  }
  private volatile int bite = 1 << 20; // pieces shrink when the line keeps dropping and grow when it is fast

  /** Reading names can be slow, so this runs away from the screen. */
  void send(List<Uri> uris) { send(uris, ""); }
  void send(List<Uri> uris, String to) { new Thread(() -> { for (Uri u : uris) add(u, "", to); }).start(); }
  /** Files and whole folders the laptop picked on this phone. */
  void sendFiles(List<File> l, String to) { new Thread(() -> { for (File f : l) walk(f, "", to, 0); }).start(); }
  private void walk(File f, String dir, String to, int deep) {
    if (f.isDirectory()) { File[] in = f.listFiles(); if (in != null && deep < 12) for (File x : in) if (!x.getName().startsWith(".")) walk(x, dir.isEmpty() ? f.getName() : dir + "/" + f.getName(), to, deep + 1); }
    else if (f.isFile()) put(new Job(null, f, dir, to));
  }
  private void put(Job j) { synchronized (jobs) { jobs.put(j.id, j); } j.tell(true); files.execute(j::run); }
  private void add(Uri u, String dir, String to) {
        Job j = new Job(u, null, dir, to); ContentResolver r = app.getContentResolver();
        try (Cursor c = r.query(u, null, null, null, null)) {
          if (c != null && c.moveToFirst()) { int n = c.getColumnIndex(OpenableColumns.DISPLAY_NAME), s = c.getColumnIndex(OpenableColumns.SIZE), m = c.getColumnIndex("last_modified"); if (n >= 0) j.name = c.getString(n); if (s >= 0) j.size = c.getLong(s); if (m >= 0) j.time = c.getLong(m); }
        } catch (RuntimeException ignored) { }
        if (j.name == null) j.name = u.getLastPathSegment() == null ? "file" : u.getLastPathSegment();
        put(j);
  }
  /** Everything in a folder, with the folders inside it. */
  void sendTree(Uri tree) { new Thread(() -> { try { walk(tree, DocumentsContract.getTreeDocumentId(tree), "", 0); } catch (RuntimeException ignored) { } }).start(); }
  private void walk(Uri tree, String doc, String dir, int deep) {
    if (deep > 11) return; ContentResolver r = app.getContentResolver(); List<String[]> in = new ArrayList<>();
    if (deep == 0) { String n = "Folder"; try (Cursor c = r.query(DocumentsContract.buildDocumentUriUsingTree(tree, doc), new String[] {DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null)) { if (c != null && c.moveToFirst() && c.getString(0) != null) n = c.getString(0); } dir = n; }
    try (Cursor c = r.query(DocumentsContract.buildChildDocumentsUriUsingTree(tree, doc), new String[] {DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_MIME_TYPE, DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null)) { while (c != null && c.moveToNext()) in.add(new String[] {c.getString(0), c.getString(1), c.getString(2)}); }
    for (String[] f : in) if (DocumentsContract.Document.MIME_TYPE_DIR.equals(f[1])) walk(tree, f[0], dir + "/" + f[2], deep + 1); else add(DocumentsContract.buildDocumentUriUsingTree(tree, f[0]), dir, "");
  }
  void cancel(String id) { Job j; synchronized (jobs) { j = jobs.get(id); } if (j != null && j.live()) { j.stop("stopped", ""); Host h = host; if (h != null) { h.forget(id); j.clear(); } else j.gone(); } }
  /** One that failed is sent once more. What the laptop already has is not sent again. */
  void again(String id) { Job j; synchronized (jobs) { j = jobs.get(id); } if (j == null) return; synchronized (j) { if (!"failed".equals(j.state)) return; j.state = "wait"; j.why = ""; } j.tell(true); files.execute(j::run); }
  /** Takes everything that is finished off the list. */
  void tidy() { synchronized (jobs) { jobs.values().removeIf(j -> !j.live()); } }
  Uri spot(String id) { return spots.get(id); }
  String list() { JSONArray a = new JSONArray(); synchronized (jobs) { for (Job j : jobs.values()) a.put(j.json()); } return a.toString(); }

  /* ----- laptop to phone ----- */
  private void tellSaved(String id, int p, String e) { ui.post(() -> { if (watcher != null) watcher.saved(id, p, e); Stay.update(app); }); }
  void save(String id, String name) { save(id, name, null, ""); }
  /** What another phone sends is taken by itself, but only once. */
  void take(String id, String name, String dir) { if (taken.contains(id)) { tellSaved(id, 100, ""); return; } save(id, name, null, dir); }
  void save(String id, String name, File folder, String dir) {
    if (host != null || !id.matches("[\\w-]{1,40}") || !getting.add(id)) return;
    tellSaved(id, 0, "");
    gets.execute(() -> {
      ContentResolver r = app.getContentResolver(); Store.Spot to = null; String error = ""; boolean ok = false;
      try {
        to = folder == null ? Store.make(app, name, dir) : Store.into(app, folder, name, dir);
        long at = 0, all = -1; int left = 30, was = -1;
        try (ParcelFileDescriptor p = r.openFileDescriptor(to.uri, "w"); FileOutputStream o = new FileOutputStream(p.getFileDescriptor())) {
          while (all < 0 || at < all) try {
            HttpURLConnection c = call("/f/" + id, "GET"); if (at > 0) c.setRequestProperty("Range", "bytes=" + at + "-");
            int code = c.getResponseCode(); if (code != 200 && code != 206) throw new Refused(code, code == 404 ? "This file is no longer shared." : "The laptop did not send this file.");
            if (at > 0 && code == 200) { o.getChannel().truncate(0); at = 0; }
            if (all < 0) all = c.getContentLengthLong();
            try (InputStream in = c.getInputStream()) { byte[] b = new byte[256 << 10]; for (int n; (n = in.read(b)) > 0;) { try { o.write(b, 0, n); } catch (IOException e) { throw new Refused(2, "The phone is out of space."); } at += n; left = 30; int now = all > 0 ? (int) (at * 100 / all) : 100; if (now != was) tellSaved(id, was = Math.min(now, 99), ""); } }
            if (at < all) throw new IOException("cut");
          } catch (Refused e) { throw e; } catch (IOException e) { if (--left < 0 || state == State.OFF || state == State.FAILED) throw new Refused(3, "The connection was lost."); Thread.sleep(1500); }
        }
        to.done(); taken.add(id); if (folder == null) spots.put(id, to.uri); ok = true;
      } catch (Exception e) { error = e instanceof Refused ? e.getMessage() : "The phone could not save this file."; if (to != null) to.drop(); }
      getting.remove(id); tellSaved(id, ok ? 100 : -1, error);
    });
  }

  /** For the notification: percent of everything now being sent, or -1. */
  int percent() { long a = 0, b = 0; synchronized (jobs) { for (Job j : jobs.values()) if (j.live()) { a += j.sent; b += j.size; } } Host h = host; if (h != null) { long[] x = h.coming(); a += x[0]; b += x[1]; } return b > 0 ? (int) (a * 100 / b) : -1; }
}
