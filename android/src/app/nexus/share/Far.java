package app.nexus.share;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.ImageDecoder;
import android.media.ThumbnailUtils;
import android.os.Build;
import android.os.Environment;
import android.os.storage.StorageManager;
import android.os.storage.StorageVolume;
import android.util.Size;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Shows the files of this phone to the laptop, only while the user has switched it on. The phone asks the laptop what it wants to see, so no door is opened on the phone. Nothing is ever deleted. */
final class Far {
  private final Link link; private final Context app; private volatile Thread ear; private final byte[] salt = new byte[16]; private final Map<String, File> seen = new ConcurrentHashMap<>();
  private final ExecutorService hands = Executors.newFixedThreadPool(3);
  Far(Link l) { link = l; app = l.app; new SecureRandom().nextBytes(salt); }

  /* ----- what the user allows ----- */
  static boolean may(Context c) { return Build.VERSION.SDK_INT >= 30 ? Environment.isExternalStorageManager() : c.checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED; }
  static boolean wanted(Context c) { return c.getSharedPreferences("far", Context.MODE_PRIVATE).getBoolean("on", false); }
  static void want(Context c, boolean on) { c.getSharedPreferences("far", Context.MODE_PRIVATE).edit().putBoolean("on", on).apply(); }
  static String state(Context c) { return !wanted(c) ? "off" : may(c) ? "on" : "ask"; }

  /* ----- the line to the laptop ----- */
  synchronized void start() {
    if (ear != null && ear.isAlive() || !"on".equals(state(app))) return;
    Thread t = ear = new Thread(() -> listen(), "far"); t.start();
  }
  synchronized void stop() { Thread t = ear; ear = null; if (t == null) return; t.interrupt(); seen.clear(); new Thread(() -> { try { link.post("/api/far", new JSONObject().put("on", false), 6000); } catch (IOException | JSONException | RuntimeException ignored) { } }).start(); }
  private void listen() {
    Thread me = Thread.currentThread(); boolean told = false;
    while (ear == me && link.alive()) try {
      if (link.state != Link.State.ON) { told = false; Thread.sleep(700); continue; }
      if (!told) { link.post("/api/far", new JSONObject().put("on", true).put("name", name(app)), 8000); told = true; }
      JSONObject q = link.post("/api/far/next", new JSONObject(), 25000); if (q.optBoolean("off")) { told = false; Thread.sleep(500); continue; }
      if (ear == me && !q.optString("do").isEmpty()) hands.execute(() -> answer(q));
    } catch (InterruptedException e) { return; }
    catch (Link.Refused e) { if (e.code == 401 || e.code == 403 || e.code == 404) { synchronized (this) { if (ear == me) ear = null; } return; } nap(1000); } // the laptop ended it, or it has an older NEXUS
    catch (IOException | JSONException | RuntimeException e) { told = false; nap(900); }
  }
  private static void nap(long ms) { try { Thread.sleep(ms); } catch (InterruptedException e) { Thread.currentThread().interrupt(); } }
  static String name(Context c) { String n = android.provider.Settings.Global.getString(c.getContentResolver(), "device_name"); return n == null || n.trim().isEmpty() ? Build.MODEL : n.trim(); }
  private void answer(JSONObject q) {
    byte[] pic = null; JSONObject a;
    try { String w = q.optString("do"); if (w.equals("pic")) { pic = picture(file(q.optString("id")), q.optBoolean("big")); a = pic == null ? no("closed") : null; } else a = work(w, q); }
    catch (Gone e) { a = no("gone"); } catch (IOException | JSONException | RuntimeException | OutOfMemoryError e) { a = no("closed"); }
    try { link.tell("/api/far/tell?n=" + q.optString("n").replaceAll("\\D.*", ""), pic != null ? pic : a.toString().getBytes("UTF-8"), pic != null ? "image/jpeg" : "application/json"); } catch (IOException | RuntimeException ignored) { }
  }
  private static JSONObject no(String why) { try { return new JSONObject().put("error", why); } catch (JSONException e) { return new JSONObject(); } }
  private static final class Gone extends IOException { }

  /* ----- files have numbers, and only what was shown can be asked for ----- */
  private String id(File f) {
    try { MessageDigest m = MessageDigest.getInstance("SHA-256"); m.update(salt); byte[] d = m.digest(f.getPath().getBytes("UTF-8")); StringBuilder b = new StringBuilder("p"); for (int i = 0; i < 9; i++) b.append(String.format("%02x", d[i])); if (seen.size() > 100000) seen.clear(); seen.put(b.toString(), f); return b.toString(); } catch (java.security.GeneralSecurityException | java.io.UnsupportedEncodingException e) { throw new IllegalStateException(e); }
  }
  private File file(String id) throws Gone { File f = seen.get(id); if (f == null || !f.exists()) throw new Gone(); return f; }
  List<File> roots() {
    List<File> l = new ArrayList<>(); File main = Environment.getExternalStorageDirectory(); l.add(main);
    if (Build.VERSION.SDK_INT >= 30) for (StorageVolume v : app.getSystemService(StorageManager.class).getStorageVolumes()) { File d = v.getDirectory(); if (d != null && !d.equals(main) && d.canRead()) l.add(d); } // memory cards
    return l;
  }
  private JSONObject row(File f, String name) throws JSONException { boolean d = f.isDirectory(); return new JSONObject().put("id", id(f)).put("name", name == null ? f.getName() : name).put("folder", d).put("size", d ? 0 : f.length()).put("at", f.lastModified()); }
  private static String called(int i) { return i == 0 ? "Phone storage" : i == 1 ? "Memory card" : "Memory card " + i; }
  private JSONObject work(String what, JSONObject q) throws IOException, JSONException {
    if (!"on".equals(state(app))) return no("closed");
    String id = q.optString("id"); List<File> roots = roots(); JSONArray items = new JSONArray(), crumbs = new JSONArray();
    if (what.equals("list")) {
      if (id.isEmpty()) { for (int i = 0; i < roots.size(); i++) items.put(row(roots.get(i), called(i))); return new JSONObject().put("items", items).put("crumbs", crumbs); }
      File f = file(id); File[] l = f.listFiles(); if (l == null) return no("closed"); int n = 0;
      java.util.Arrays.sort(l, (a, b) -> { boolean x = a.isDirectory(), y = b.isDirectory(); return x != y ? (x ? -1 : 1) : a.getName().compareToIgnoreCase(b.getName()); });
      for (File x : l) if (!x.getName().startsWith(".")) { if (n++ < 3000) items.put(row(x, null)); }
      ArrayDeque<JSONObject> c = new ArrayDeque<>(); for (File p = f; p != null; p = p.getParentFile()) { int r = roots.indexOf(p); c.push(new JSONObject().put("id", id(p)).put("name", r < 0 ? p.getName() : called(r))); if (r >= 0) break; }
      for (JSONObject x : c) crumbs.put(x); return new JSONObject().put("items", items).put("crumbs", crumbs).put("more", Math.max(0, n - 3000));
    }
    if (what.equals("find")) {
      String s = q.optString("q").toLowerCase(); ArrayDeque<File> todo = new ArrayDeque<>(); if (id.isEmpty()) todo.addAll(roots); else todo.add(file(id)); long end = System.currentTimeMillis() + 6000; int n = 0;
      while (!todo.isEmpty() && n < 200 && System.currentTimeMillis() < end) { File d = todo.poll(); File[] l = d.listFiles(); if (l != null) for (File x : l) { if (x.getName().startsWith(".")) continue; if (n < 200 && x.getName().toLowerCase().contains(s)) { items.put(row(x, null).put("in", d.getName())); n++; } if (x.isDirectory()) todo.add(x); } }
      return new JSONObject().put("items", items).put("cut", !todo.isEmpty());
    }
    if (what.equals("send")) { // the laptop picked these: they go like any other file, into the folder it chose
      JSONArray a = q.optJSONArray("ids"); List<File> l = new ArrayList<>(); for (int i = 0; a != null && i < a.length(); i++) l.add(file(a.getString(i)));
      for (File f : roots) if (l.contains(f)) return no("closed"); // the whole phone at once is never meant
      link.sendFiles(l, q.optString("to")); return new JSONObject();
    }
    if (what.equals("fetch")) { File f = file(q.optString("to")); if (!f.isDirectory() || !f.canWrite()) return no("closed"); JSONArray a = q.optJSONArray("files"); for (int i = 0; a != null && i < a.length(); i++) { JSONObject x = a.getJSONObject(i); link.save(x.optString("id"), x.optString("name"), f, x.optString("dir")); } return new JSONObject(); }
    if (what.equals("mkdir")) { File d = Store.free(file(id), "New folder"); if (!d.mkdir()) return no("closed"); return new JSONObject().put("id", id(d)).put("name", d.getName()); }
    if (what.equals("rename")) { File f = file(id), to = new File(f.getParentFile(), Store.clean(q.optString("name"))); if (roots.contains(f)) return no("closed"); if (to.exists() && !to.getPath().equalsIgnoreCase(f.getPath())) return no("name"); if (!f.renameTo(to)) return no("closed"); android.media.MediaScannerConnection.scanFile(app, new String[] {f.getPath(), to.getPath()}, null, null); return new JSONObject().put("id", id(to)); }
    return no("closed");
  }
  private static byte[] picture(File f, boolean big) throws IOException {
    String n = f.getName().toLowerCase(); int most = big ? 1900 : 256; Bitmap b;
    if (n.matches(".*\\.(mp4|mov|mkv|webm|3gp)")) b = ThumbnailUtils.createVideoThumbnail(f, new Size(most, most), null);
    else if (!n.matches(".*\\.(jpe?g|png|gif|webp|bmp|heic|avif)")) return null;
    else if (!big) b = ThumbnailUtils.createImageThumbnail(f, new Size(most, most), null);
    else b = ImageDecoder.decodeBitmap(ImageDecoder.createSource(f), (d, i, s) -> { d.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE); double k = (double) most / Math.max(i.getSize().getWidth(), i.getSize().getHeight()); if (k < 1) d.setTargetSize(Math.max(1, (int) (i.getSize().getWidth() * k)), Math.max(1, (int) (i.getSize().getHeight() * k))); });
    ByteArrayOutputStream o = new ByteArrayOutputStream(); b.compress(Bitmap.CompressFormat.JPEG, big ? 88 : 80, o); b.recycle(); return o.toByteArray();
  }
}
