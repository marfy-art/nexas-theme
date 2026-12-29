// Tiny stand-ins for the few Android classes Link.java touches, so its sending code can run on a computer. node make.mjs <folder>
import fs from 'node:fs'
import path from 'node:path'
const F = {
  'android.os.Looper': 'public class Looper { public static Looper getMainLooper() { return null; } }',
  'android.os.Handler': 'public class Handler { public Handler(Looper l) {} public boolean post(Runnable r) { synchronized (Handler.class) { r.run(); } return true; } public boolean postDelayed(Runnable r, long ms) { return true; } }',
  'android.os.Environment': 'public class Environment { public static String DIRECTORY_DOWNLOADS = "Download"; }',
  'android.os.ParcelFileDescriptor': 'public class ParcelFileDescriptor { final java.io.File f; public ParcelFileDescriptor(java.io.File f) { this.f = f; } public static class AutoCloseInputStream extends java.io.FileInputStream { public AutoCloseInputStream(ParcelFileDescriptor p) throws java.io.IOException { super(p.f); } } }',
  'android.net.Uri': 'public class Uri { public final String s; public Uri(String s) { this.s = s; } public String getLastPathSegment() { return new java.io.File(s).getName(); } }',
  'android.net.Network': 'public class Network { public java.net.URLConnection openConnection(java.net.URL u) throws java.io.IOException { return u.openConnection(); } }',
  'android.net.ConnectivityManager': 'public class ConnectivityManager { public static class NetworkCallback {} public boolean bindProcessToNetwork(Network n) { return true; } }',
  'android.content.SharedPreferences': 'public interface SharedPreferences { String getString(String a, String b); }',
  'android.content.Intent': 'public class Intent {}',
  'android.content.ContentResolver': 'public class ContentResolver { public android.os.ParcelFileDescriptor openFileDescriptor(android.net.Uri u, String m) throws java.io.FileNotFoundException { if (u.s.endsWith(".cloud")) throw new java.io.FileNotFoundException(); return new android.os.ParcelFileDescriptor(new java.io.File(u.s)); } public java.io.InputStream openInputStream(android.net.Uri u) throws java.io.FileNotFoundException { return new java.io.FileInputStream(u.s); } public android.database.Cursor query(android.net.Uri u, String[] a, String b, String[] c, String d) { return null; } }',
  'android.database.Cursor': 'public interface Cursor extends java.io.Closeable { void close(); }',
  'android.content.Context': 'public class Context { public static int MODE_PRIVATE = 0; public Context getApplicationContext() { return this; } public <T> T getSystemService(Class<T> c) { return (T) (Object) new android.net.ConnectivityManager(); } public SharedPreferences getSharedPreferences(String s, int m) { return (a, b) -> b; } public ContentResolver getContentResolver() { return new ContentResolver(); } public java.io.File getCacheDir() { return new java.io.File(System.getProperty("java.io.tmpdir")); } }',
  'android.webkit.CookieManager': 'public class CookieManager { public static String cookie; public static CookieManager getInstance() { return new CookieManager(); } public String getCookie(String u) { return cookie; } }',
  'app.nexus.share.Stay': 'public class Stay { static void update(android.content.Context c) {} }',
  'org.json.JSONException': 'public class JSONException extends Exception { public JSONException(String s) { super(s); } }',
  'org.json.JSONArray': 'import java.util.*; public class JSONArray { final List<Object> l = new ArrayList<>(); public int length() { return l.size(); } public JSONArray getJSONArray(int i) throws JSONException { return (JSONArray) l.get(i); } public long getLong(int i) throws JSONException { return ((Number) l.get(i)).longValue(); } public JSONArray put(Object o) { l.add(o); return this; } public String toString() { StringBuilder b = new StringBuilder("["); for (Object o : l) { if (b.length() > 1) b.append(","); b.append(JSONObject.text(o)); } return b + "]"; } }',
  'org.json.JSONObject': `import java.util.*; public class JSONObject { final Map<String, Object> m = new LinkedHashMap<>(); private String s; private int i;
    public JSONObject() {} public JSONObject(String t) throws JSONException { s = t; try { m.putAll(((JSONObject) val()).m); } catch (RuntimeException e) { throw new JSONException("bad"); } }
    private JSONObject(String t, int at) { s = t; i = at; }
    private void sp() { while (s.charAt(i) <= ' ') i++; }
    private Object val() { sp(); char c = s.charAt(i);
      if (c == '{') { i++; JSONObject o = new JSONObject(); sp(); while (s.charAt(i) != '}') { sp(); String k = str(); sp(); i++; o.m.put(k, val()); sp(); if (s.charAt(i) == ',') i++; sp(); } i++; return o; }
      if (c == '[') { i++; JSONArray a = new JSONArray(); sp(); while (s.charAt(i) != ']') { a.put(val()); sp(); if (s.charAt(i) == ',') i++; sp(); } i++; return a; }
      if (c == '"') return str(); int b = i; while (i < s.length() && ",]} \\n".indexOf(s.charAt(i)) < 0) i++; String w = s.substring(b, i); if (w.equals("true")) return true; if (w.equals("false")) return false; if (w.equals("null")) return null; return Double.valueOf(w); }
    private String str() { StringBuilder b = new StringBuilder(); i++; while (s.charAt(i) != '"') { char c = s.charAt(i++); if (c == '\\\\') { c = s.charAt(i++); if (c == 'u') { b.append((char) Integer.parseInt(s.substring(i, i + 4), 16)); i += 4; } else b.append(c == 'n' ? '\\n' : c == 't' ? '\\t' : c); } else b.append(c); } i++; return b.toString(); }
    static String text(Object o) { return o instanceof String ? "\\"" + ((String) o).replace("\\\\", "\\\\\\\\").replace("\\"", "\\\\\\"").replace("\\n", "\\\\n") + "\\"" : String.valueOf(o); }
    public JSONObject put(String k, Object v) throws JSONException { m.put(k, v); return this; } public JSONObject put(String k, long v) throws JSONException { m.put(k, v); return this; }
    public String optString(String k) { return optString(k, ""); } public String optString(String k, String d) { Object o = m.get(k); return o == null ? d : o.toString(); } public boolean optBoolean(String k) { return Boolean.TRUE.equals(m.get(k)); }
    public long getLong(String k) throws JSONException { if (!m.containsKey(k)) throw new JSONException(k); return ((Number) m.get(k)).longValue(); } public int getInt(String k) throws JSONException { return (int) getLong(k); } public JSONArray optJSONArray(String k) { return (JSONArray) m.get(k); }
    public String toString() { StringBuilder b = new StringBuilder("{"); for (Map.Entry<String, Object> e : m.entrySet()) { if (b.length() > 1) b.append(","); b.append(text(e.getKey())).append(":").append(text(e.getValue())); } return b + "}"; } }`,
}
for (const [n, body] of Object.entries(F)) { const p = path.join(process.argv[2], ...n.split('.')) + '.java'; fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, `package ${n.slice(0, n.lastIndexOf('.'))};\n${body}\n`) }
