package app.nexus.share;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.zip.CRC32;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The phone that gives its code away plays the part of the laptop: it speaks the same language as share/server.mjs, so the other phone needs nothing new. Only the token in the code opens it, and only for one phone. */
final class Serve {
  /** Where files come from and go to. Kept apart, so this can be tested on a computer. */
  interface Box {
    Slot make(String name, String dir, long size) throws IOException;
    FileChannel open(String id) throws IOException; // a file that is offered to the other phone
    void changed();
  }
  interface Slot { FileChannel channel(); String done() throws IOException; void drop(); }
  static final class In { String id, job, name, dir, key, state = "wait", saved = "", why = ""; long size, offset, live, writ; Slot slot; final List<long[]> have = new ArrayList<>(); final Map<Object, Long> going = new ConcurrentHashMap<>(); boolean fin; }
  static final class Out { final String id, name, dir; final long size; volatile long live; volatile String state = "wait"; Out(String i, String n, long s, String d) { id = i; name = n; size = s; dir = d; } }

  static final int CHUNK = 4 << 20;
  final String token = word(16); private volatile String cookie; private volatile String client; final Box box; final String name; private ServerSocket door; volatile boolean on, joined; volatile long heard; volatile String guest = "", only = ""; // only = the address of our own small Wi-Fi: nobody on another network gets in
  final Map<String, In> ins = new LinkedHashMap<>(); final Map<String, Out> outs = new LinkedHashMap<>(); final List<String[]> texts = new ArrayList<>(); // {id, in or out, text}
  private final Set<Socket> lines = ConcurrentHashMap.newKeySet(); private final Set<OutputStream> feeds = ConcurrentHashMap.newKeySet(); private int bad;

  Serve(Box b, String n) { box = b; name = n; }
  static String word(int n) { byte[] b = new byte[n]; new SecureRandom().nextBytes(b); return java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(b); }
  int start(int port) throws IOException {
    try { door = new ServerSocket(port, 50); } catch (IOException e) { door = new ServerSocket(0, 50); } on = true;
    new Thread(() -> { while (on) try { Socket s = door.accept(); if (!only.isEmpty() && !only.equals(s.getLocalAddress().getHostAddress()) || lines.size() > 40) { s.close(); continue; } lines.add(s); new Thread(() -> talk(s), "serve").start(); } catch (IOException e) { if (!on) return; } }, "door").start();
    new Thread(() -> { while (on) try { Thread.sleep(4000); feed("event: beat\ndata: 1\n\n"); } catch (InterruptedException e) { return; } }, "beat").start(); return door.getLocalPort();
  }
  void stop() {
    if (!on) return; feed("event: bye\ndata: 1\n\n"); on = false; try { Thread.sleep(150); } catch (InterruptedException ignored) { }
    try { door.close(); } catch (IOException ignored) { } for (Socket s : lines) try { s.close(); } catch (IOException ignored) { }
    synchronized (ins) { for (In i : ins.values()) if (!i.fin && live(i)) { i.state = "stopped"; if (i.slot != null) i.slot.drop(); } }
  }
  static boolean live(In i) { return i.state.equals("wait") || i.state.equals("send") || i.state.equals("again"); }
  boolean busy() { synchronized (ins) { for (In i : ins.values()) if (live(i)) return true; } synchronized (outs) { for (Out o : outs.values()) if (o.state.equals("send")) return true; } return false; }
  boolean here() { return joined && System.currentTimeMillis() - heard < 15000; }
  void offer(Out o) { synchronized (outs) { outs.put(o.id, o); } push(); }
  void forget(String id) { Out o; synchronized (outs) { o = outs.get(id); } if (o != null) { o.state = "stopped"; push(); } }
  List<Out> list() { synchronized (outs) { return new ArrayList<>(outs.values()); } }
  void text(String t) { synchronized (texts) { texts.add(new String[] {word(9), "out", t}); } push(); }
  void cancel(String id) { In i; synchronized (ins) { i = ins.get(id); if (i == null || !live(i) || i.fin) return; i.state = "stopped"; if (i.slot != null) i.slot.drop(); } box.changed(); }
  private void push() { feed("data: " + view() + "\n\n"); box.changed(); }
  private void feed(String s) { byte[] b = s.getBytes(StandardCharsets.UTF_8); for (OutputStream o : feeds) try { synchronized (o) { o.write(b); o.flush(); } } catch (IOException e) { feeds.remove(o); } }
  private String view() {
    try {
      JSONArray o = new JSONArray(), t = new JSONArray(); synchronized (outs) { for (Out x : outs.values()) if (!x.state.equals("stopped")) o.put(new JSONObject().put("id", x.id).put("name", x.name).put("dir", x.dir).put("size", x.size)); } synchronized (texts) { for (String[] x : texts) if (x[1].equals("out")) t.put(new JSONObject().put("id", x[0]).put("text", x[2])); }
      return new JSONObject().put("status", "ok").put("code", "").put("laptop", name).put("peer", true).put("box", "").put("out", o).put("texts", t).toString();
    } catch (JSONException e) { return "{}"; }
  }

  /* ----- http ----- */
  private static final class Bad extends IOException { final int code; final JSONObject more; Bad(int c, String m) { this(c, m, null); } Bad(int c, String m, JSONObject x) { super(m); code = c; more = x; } }
  private static String line(InputStream in) throws IOException { StringBuilder b = new StringBuilder(); for (int c; (c = in.read()) != '\n';) { if (c < 0) { if (b.length() == 0) return null; throw new IOException(); } if (c != '\r') b.append((char) c); if (b.length() > 8192) throw new IOException(); } return b.toString(); }
  private void talk(Socket s) {
    try {
      s.setSoTimeout(30000); s.setTcpNoDelay(true); InputStream in = new BufferedInputStream(s.getInputStream(), 64 << 10); OutputStream out = new BufferedOutputStream(s.getOutputStream(), 64 << 10);
      for (String l; on && (l = line(in)) != null;) {
        String[] r = l.split(" "); if (r.length < 3) return; Map<String, String> h = new LinkedHashMap<>(); for (String x; !(x = line(in)).isEmpty();) { int c = x.indexOf(':'); if (c > 0) h.put(x.substring(0, c).trim().toLowerCase(), x.substring(c + 1).trim()); if (h.size() > 60) return; }
        long len; try { len = Long.parseLong(h.getOrDefault("content-length", "0")); } catch (NumberFormatException e) { return; } if (len < 0 || len > CHUNK || h.containsKey("transfer-encoding")) { say(out, 413, new JSONObject().put("error", "That is too long."), ""); return; }
        int[] left = {(int) len}; 
        try { if (!answer(r[0], r[1], h, in, left, out)) return; }
        catch (Bad e) { byte[] b = new byte[8192]; while (left[0] > 0) { int n = in.read(b, 0, Math.min(b.length, left[0])); if (n < 0) return; left[0] -= n; } JSONObject o = e.more == null ? new JSONObject() : e.more; say(out, e.code, o.put("error", e.getMessage()), ""); }
      }
    } catch (IOException | JSONException | RuntimeException ignored) { } finally { lines.remove(s); try { s.close(); } catch (IOException ignored) { } }
  }
  private static void say(OutputStream o, int code, JSONObject j, String head) throws IOException { byte[] b = j.toString().getBytes(StandardCharsets.UTF_8); o.write(("HTTP/1.1 " + code + " X\r\ncontent-type: application/json\r\ncache-control: no-store\r\ncontent-length: " + b.length + "\r\n" + head + "\r\n").getBytes(StandardCharsets.ISO_8859_1)); o.write(b); o.flush(); }
  private static JSONObject ok() throws JSONException { return new JSONObject().put("ok", true); }
  private static byte[] body(InputStream in, int[] left) throws IOException { byte[] b = new byte[left[0]]; for (int n = 0; n < b.length;) { int k = in.read(b, n, b.length - n); if (k < 0) throw new IOException(); n += k; left[0] -= k; } return b; }
  private static JSONObject json(InputStream in, int[] left) throws IOException { if (left[0] > 256 << 10) throw new Bad(413, "That is too long."); try { String s = new String(body(in, left), StandardCharsets.UTF_8); return s.isEmpty() ? new JSONObject() : new JSONObject(s); } catch (JSONException e) { throw new Bad(400, "Bad request."); } }
  private static boolean same(String a, String b) { return b != null && MessageDigest.isEqual(a.getBytes(StandardCharsets.UTF_8), b.getBytes(StandardCharsets.UTF_8)); }
  private static String ask(String q, String k) { for (String p : q.split("&")) if (p.startsWith(k + "=")) return p.substring(k.length() + 1); return ""; }
  private static long num(String s) throws Bad { try { return Long.parseLong(s); } catch (NumberFormatException e) { throw new Bad(400, "Bad piece."); } }

  private boolean answer(String m, String url, Map<String, String> h, InputStream in, int[] left, OutputStream out) throws IOException, JSONException {
    int qm = url.indexOf('?'); String p = qm < 0 ? url : url.substring(0, qm), q = qm < 0 ? "" : url.substring(qm + 1), host = h.getOrDefault("host", ""), from = h.get("origin");
    if (!host.matches("\\d{1,3}(\\.\\d{1,3}){3}(:\\d+)?") || (from != null && !from.equals("http://" + host))) throw new Bad(403, "Wrong address."); // no website can reach this through a browser
    if (p.equals("/api/hello") && m.equals("GET")) { say(out, 200, new JSONObject().put("app", "nexus-phone"), ""); return true; }
    if (p.equals("/api/join") && m.equals("POST")) {
      JSONObject b = json(in, left); String who = b.optString("client");
      if (!same(token, b.optString("token", null)) || bad > 20) { bad++; try { Thread.sleep(600); } catch (InterruptedException e) { throw new IOException(e); } throw new Bad(403, "This code has expired. Scan the new one."); }
      if (client != null && !client.equals(who)) throw new Bad(403, "Another phone is already connected with this code."); client = who; guest = b.optString("name").trim(); if (guest.length() > 40) guest = guest.substring(0, 40); if (cookie == null) cookie = word(32); heard = System.currentTimeMillis(); joined = true;
      say(out, 200, ok(), "set-cookie: nx=" + cookie + "; HttpOnly; SameSite=Lax; Path=/\r\n"); box.changed(); return true;
    }
    String c = null; for (String x : h.getOrDefault("cookie", "").split(";")) if (x.trim().startsWith("nx=")) c = x.trim().substring(3); if (cookie == null || !same(cookie, c)) throw new Bad(401, "Connect this phone first.");
    boolean was = here(); heard = System.currentTimeMillis(); if (!was) box.changed();
    if (p.equals("/api/ping") && m.equals("POST")) { body(in, left); say(out, 200, ok().put("locked", false), ""); return true; }
    if (p.equals("/api/events") && m.equals("GET")) {
      OutputStream o = out; synchronized (o) { o.write("HTTP/1.1 200 X\r\ncontent-type: text/event-stream\r\ncache-control: no-store\r\nconnection: close\r\n\r\n".getBytes()); o.write(("data: " + view() + "\n\n").getBytes(StandardCharsets.UTF_8)); o.flush(); } feeds.add(o);
      try { while (on) { try { if (in.read() < 0) break; } catch (java.net.SocketTimeoutException e) { if (!feeds.contains(o)) break; } } } finally { feeds.remove(o); } return false;
    }
    if (p.equals("/api/text") && m.equals("POST")) { String t = json(in, left).optString("text"); if (t.trim().isEmpty()) throw new Bad(400, "Nothing to send."); synchronized (texts) { texts.add(new String[] {word(9), "in", t.length() > 100000 ? t.substring(0, 100000) : t}); } say(out, 200, ok(), ""); box.changed(); return true; }
    if (p.equals("/api/up") && m.equals("POST")) { say(out, 200, begin(json(in, left)), ""); return true; }
    if (p.matches("/api/up/[\\w-]{1,40}")) {
      In i; synchronized (ins) { i = null; String k = p.substring(8); for (In x : ins.values()) if (k.equals(x.key)) i = x; }
      if (m.equals("DELETE")) { body(in, left); if (i != null) cancel(i.id); say(out, 200, ok(), ""); return true; }
      if (m.equals("PUT")) { if (i == null || !live(i)) throw new Bad(410, "This transfer was stopped on the other phone."); say(out, 200, piece(i, num(ask(q, "at")), num(ask(q, "crc")), in, left), ""); return true; }
    }
    if (p.matches("/f/[\\w-]{1,40}") && m.equals("GET")) return give(p.substring(3), h.get("range"), out);
    throw new Bad(404, "Not found.");
  }

  /* ----- the other phone sends ----- */
  private JSONObject begin(JSONObject b) throws IOException, JSONException {
    String job = b.optString("job"), name = Store.clean(b.optString("name", "file")), dir = Store.cleanDir(b.optString("dir")); long size; try { size = b.getLong("size"); } catch (JSONException e) { size = -1; } if (size < 0 || job.isEmpty() || job.length() > 60) throw new Bad(400, "Bad file size.");
    In i; synchronized (ins) {
      i = ins.get(job); if (i != null && i.fin && i.state.equals("done")) return new JSONObject().put("done", true).put("saved", i.saved); if (i != null && (i.state.equals("stopped") || i.size != size)) throw new Bad(410, "This transfer was stopped on the other phone.");
      if (i == null) { i = new In(); i.id = i.job = job; i.name = name; i.dir = dir; i.size = size; i.key = word(15); ins.put(job, i); }
    }
    synchronized (i) {
      if (i.slot == null) try { i.slot = box.make(name, dir, size); } catch (IOException | RuntimeException e) { i.state = "failed"; i.why = "This phone could not save it."; box.changed(); throw new Bad(507, "The other phone has no room for this file, or cannot save it."); }
      i.state = "send"; if (i.offset == i.size) return finish(i); JSONArray have = new JSONArray(); for (long[] x : i.have) have.put(new JSONArray().put(x[0]).put(x[1])); box.changed();
      return new JSONObject().put("id", i.key).put("offset", i.offset).put("have", have).put("chunk", CHUNK);
    }
  }
  private JSONObject finish(In i) throws IOException, JSONException {
    synchronized (i) { if (!i.fin) { if (!live(i)) throw new Bad(410, "This transfer was stopped on the other phone."); try { i.slot.channel().force(false); i.slot.channel().close(); i.saved = i.slot.done(); } catch (IOException | RuntimeException e) { i.state = "failed"; i.slot.drop(); throw new Bad(507, "The other phone could not save this file."); } i.fin = true; i.state = "done"; i.live = i.size; box.changed(); } return new JSONObject().put("done", true).put("saved", i.saved); }
  }
  private JSONObject piece(In i, long at, long crc, InputStream in, int[] left) throws IOException, JSONException {
    int len = left[0]; long end = at + len; if (at < 0 || len == 0 || end > i.size) throw new Bad(400, "Bad piece."); Object me = new Object(); byte[] b = new byte[len];
    try { // checked in memory first, then written in one go
      for (int n = 0; n < len;) { int k = in.read(b, n, len - n); if (k < 0) throw new IOException(); n += k; left[0] -= k; i.going.put(me, (long) n); count(i); }
      CRC32 c = new CRC32(); c.update(b); if (c.getValue() != crc) throw new Bad(422, "A piece arrived damaged.", new JSONObject().put("offset", i.offset));
      synchronized (i) { boolean twice = at < i.offset; for (long[] x : i.have) twice |= x[0] < end && at < x[1]; if (twice) throw new Bad(409, "Out of step.", new JSONObject().put("offset", i.offset)); if (!live(i)) throw new Bad(410, "This transfer was stopped on the other phone."); i.have.add(new long[] {at, end}); }
      try { ByteBuffer w = ByteBuffer.wrap(b); while (w.hasRemaining()) i.slot.channel().write(w, at + w.position()); } catch (IOException e) { synchronized (i) { i.have.removeIf(x -> x[0] == at); if (!live(i)) throw new Bad(410, "This transfer was stopped on the other phone."); i.state = "failed"; i.why = "This phone is out of space."; i.slot.drop(); } box.changed(); throw new Bad(507, "The other phone is out of space."); }
      i.going.remove(me);
      synchronized (i) { i.writ += len; i.have.sort((x, y) -> Long.compare(x[0], y[0])); if (i.writ == i.size) { i.offset = i.size; i.have.clear(); return finish(i); } count(i); return new JSONObject().put("offset", i.offset); }
    } finally { i.going.remove(me); count(i); }
  }
  private long drawn; private void count(In i) { long n = i.writ; for (long g : i.going.values()) n += g; i.live = Math.min(n, i.size); long t = System.currentTimeMillis(); if (t - drawn > 250) { drawn = t; box.changed(); } }

  /* ----- this phone sends ----- */
  private boolean give(String id, String range, OutputStream out) throws IOException {
    Out o; synchronized (outs) { o = outs.get(id); } if (o == null || o.state.equals("stopped")) throw new Bad(404, "This file is no longer shared.");
    long at = 0; if (range != null && range.matches("bytes=\\d{1,18}-")) { at = Long.parseLong(range.substring(6, range.length() - 1)); if (at >= o.size) at = 0; }
    try (FileChannel f = box.open(id)) {
      out.write(("HTTP/1.1 " + (at > 0 ? 206 : 200) + " X\r\ncontent-type: application/octet-stream\r\ncache-control: no-store\r\ncontent-length: " + (o.size - at) + (at > 0 ? "\r\ncontent-range: bytes " + at + "-" + (o.size - 1) + "/" + o.size : "") + "\r\n\r\n").getBytes(StandardCharsets.ISO_8859_1)); o.state = "send"; o.live = at; box.changed();
      ByteBuffer b = ByteBuffer.allocate(256 << 10); while (at < o.size) { if (o.state.equals("stopped")) return false; b.clear(); int n = f.read(b, at); if (n <= 0) { o.state = "again"; box.changed(); return false; } n = (int) Math.min(n, o.size - at); out.write(b.array(), 0, n); at += n; o.live = at; heard = System.currentTimeMillis(); if (heard - drawn > 250) { drawn = heard; box.changed(); } }
      out.flush(); if (o.state.equals("stopped")) return false; o.state = "done"; box.changed(); return true;
    } catch (IOException e) { if (!o.state.equals("stopped")) o.state = "again"; box.changed(); throw e instanceof Bad ? e : new IOException(e); }
  }
}
