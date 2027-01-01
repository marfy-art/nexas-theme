package app.nexus.share;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.WallpaperManager;
import android.app.role.RoleManager;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ActivityInfo;
import android.content.pm.ApplicationInfo;
import android.content.pm.LauncherApps;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.pm.ShortcutInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.ImageDecoder;
import android.graphics.Path;
import android.graphics.PointF;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.drawable.AdaptiveIconDrawable;
import android.graphics.drawable.Drawable;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.media.AudioManager;
import android.media.FaceDetector;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;
import android.provider.AlarmClock;
import android.provider.MediaStore;
import android.provider.Settings;
import android.provider.Telephony;
import android.util.Base64;
import android.view.DisplayCutout;
import android.view.HapticFeedbackConstants;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The home screen. The look is phone-launcher.html, packed into the app; this class gives it the real apps, buttons and notifications. */
public class Home extends Activity {
  private static final String SITE = "https://home.nexus.invalid/"; // never leaves the phone: every request is answered in answer()
  static Home open; // the window that is there now, for Notes
  private final Handler ui = new Handler(Looper.getMainLooper()); private final ExecutorService work = Executors.newSingleThreadExecutor();
  private FrameLayout root; private WebView web; private Widgets cards; private boolean ready, front, torch; private String lamp; private int top, bottom; private Rect camera;

  /* ----- the window ----- */
  @Override protected void onCreate(Bundle b) {
    super.onCreate(b); open = this; root = new FrameLayout(this); root.setBackgroundColor(0xff1d3a48); setContentView(root);
    getWindow().getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
    root.setOnApplyWindowInsetsListener((v, i) -> { insets(i); return i.consumeSystemWindowInsets(); });
    cards = new Widgets(this); page(); root.addView(cards, new FrameLayout.LayoutParams(-1, -1)); bar();
    IntentFilter p = new IntentFilter(Intent.ACTION_PACKAGE_ADDED); p.addAction(Intent.ACTION_PACKAGE_REMOVED); p.addAction(Intent.ACTION_PACKAGE_CHANGED); p.addDataScheme("package"); registerReceiver(packs, p);
    registerReceiver(power, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
    getSystemService(ConnectivityManager.class).registerDefaultNetworkCallback(net, ui);
    try { getSystemService(CameraManager.class).registerTorchCallback(light, ui); } catch (RuntimeException ignored) { }
  }
  private final BroadcastReceiver packs = new BroadcastReceiver() { @Override public void onReceive(Context c, Intent i) { ui.removeCallbacks(again); ui.postDelayed(again, 700); } };
  private final Runnable again = this::apps;
  private final BroadcastReceiver power = new BroadcastReceiver() { @Override public void onReceive(Context c, Intent i) { tell(); } };
  private final ConnectivityManager.NetworkCallback net = new ConnectivityManager.NetworkCallback() { @Override public void onCapabilitiesChanged(Network n, NetworkCapabilities c) { tell(); } @Override public void onLost(Network n) { tell(); } };
  private final CameraManager.TorchCallback light = new CameraManager.TorchCallback() { @Override public void onTorchModeChanged(String id, boolean on) { if (id.equals(lamp())) { torch = on; tell(); } } };

  @SuppressWarnings("deprecation") private void bar() { // the island takes the place of the status bar; a pull from the top edge still brings that
    if (Build.VERSION.SDK_INT >= 30) { getWindow().setDecorFitsSystemWindows(false); WindowInsetsController c = root.getWindowInsetsController(); if (c != null) { c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); c.hide(WindowInsets.Type.statusBars()); } }
    else root.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
  }
  @SuppressWarnings("deprecation") private void insets(WindowInsets i) {
    int key, nav; DisplayCutout k = i.getDisplayCutout(); top = k == null ? 0 : k.getSafeInsetTop(); camera = camera(k);
    if (Build.VERSION.SDK_INT >= 30) { key = i.getInsets(WindowInsets.Type.ime()).bottom; nav = i.getInsets(WindowInsets.Type.navigationBars()).bottom; } else { nav = i.getStableInsetBottom(); key = i.getSystemWindowInsetBottom() > nav ? i.getSystemWindowInsetBottom() : 0; }
    bottom = key > nav ? 0 : nav; root.setPadding(0, 0, 0, key > nav ? key : 0); edges();
  }
  // where the front camera is, so the island can go around it. The path is exact; the box around it often reaches up to the edge of the screen
  private static Rect camera(DisplayCutout k) {
    if (k == null) return null; Rect r = new Rect(k.getBoundingRectTop());
    if (Build.VERSION.SDK_INT >= 31) { Path p = k.getCutoutPath(); if (p != null) { RectF f = new RectF(); p.computeBounds(f, true); Rect x = new Rect(); f.roundOut(x); if (!x.isEmpty() && (r.isEmpty() || Rect.intersects(r, x)) && x.height() < 4 * Math.max(1, r.height())) r = x; } }
    if (r.isEmpty()) return null; if (r.height() > r.width()) r.top = r.bottom - r.width(); return r;
  }
  private void edges() { float d = getResources().getDisplayMetrics().density; Rect c = camera; js("nexusEdges(" + Math.round(top / d) + "," + Math.round(bottom / d) + "," + (c == null ? "null" : "[" + c.left / d + "," + c.top / d + "," + c.width() / d + "," + c.height() / d + "]") + ")"); }

  @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"}) private void page() {
    ready = false; web = new WebView(this); web.setBackgroundColor(0); WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setTextZoom(100); s.setSupportZoom(false);
    web.setVerticalScrollBarEnabled(false); web.setHorizontalScrollBarEnabled(false); web.setOverScrollMode(View.OVER_SCROLL_NEVER); web.setHapticFeedbackEnabled(false);
    web.addJavascriptInterface(new Bridge(), "NexusHome");
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return answer(r.getUrl()); }
      @Override public void onPageFinished(WebView v, String u) { if (v != web) return; ready = true; edges(); apps(); tell(); notes(null); }
      @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { if (v == web) { cards.place("[]"); root.removeView(v); v.destroy(); web = null; ready = false; if (front) page(); } return true; } // a home screen must always come back
    });
    root.addView(web, 0, new FrameLayout.LayoutParams(-1, -1)); web.loadUrl(SITE);
  }
  // a swipe that began on a widget goes on here
  void pass(int what, long down, long now, float x, float y) { if (web == null) return; MotionEvent e = MotionEvent.obtain(down, now, what, x, y, 0); web.dispatchTouchEvent(e); e.recycle(); }
  void js(String s) { ui.post(() -> { if (web != null && ready) web.evaluateJavascript(s, null); }); }

  /* ----- what the page asks for: itself, icons, the user's photo. Nothing goes to the internet ----- */
  private WebResourceResponse answer(Uri u) {
    try {
      if (u.toString().startsWith(SITE)) {
        String p = u.getPath() == null ? "/" : u.getPath();
        if (p.equals("/")) return give("text/html", getAssets().open("home.html"), false);
        if (p.equals("/own.jpg") && own().exists()) return give("image/jpeg", new FileInputStream(own()), false);
        if (p.equals("/own.json") && faces().exists()) return give("application/json", new FileInputStream(faces()), false);
        if (p.equals("/person.bin")) return give("application/octet-stream", getAssets().open("person.bin"), true);
        if (p.equals("/widget")) { byte[] b = cards.picture(u.getQueryParameter("c")); if (b != null) return give("image/png", new ByteArrayInputStream(b), false); }
        if (p.equals("/icon")) { byte[] b = icon(u.getQueryParameter("a"), u.getQueryParameter("l")); if (b != null) return give("image/png", new ByteArrayInputStream(b), true); }
      }
    } catch (IOException | RuntimeException ignored) { }
    return new WebResourceResponse("text/plain", "utf-8", 404, "Not here", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
  }
  private static WebResourceResponse give(String type, InputStream in, boolean keep) { Map<String, String> h = new HashMap<>(); h.put("Cache-Control", keep ? "max-age=2592000" : "no-store"); return new WebResourceResponse(type, type.startsWith("text") ? "utf-8" : null, 200, "OK", h, in); }
  private File faces() { return new File(getFilesDir(), "own.json"); }
  // Android's own face finder, on the phone: a person in the photo stands in front of the clock. Each face is [x, y, size], as parts of the picture
  private static String faces(Bitmap b) {
    JSONArray l = new JSONArray();
    try { int w = Math.max(2, Math.min(600, b.getWidth()) / 2 * 2), h = Math.max(2, Math.round((float) b.getHeight() * w / b.getWidth())); Bitmap s = Bitmap.createScaledBitmap(b, w, h, true), t = s.copy(Bitmap.Config.RGB_565, false); FaceDetector.Face[] f = new FaceDetector.Face[4]; int n = new FaceDetector(w, h, 4).findFaces(t, f);
      for (int i = 0; i < n; i++) if (f[i].confidence() > .42f) { PointF p = new PointF(); f[i].getMidPoint(p); float e = f[i].eyesDistance(); l.put(new JSONArray().put(p.x / w).put((p.y + e * .3) / h).put(e * 2.3 / w)); }
    } catch (JSONException | RuntimeException ignored) { }
    return l.toString();
  }
  private File own() { return new File(getFilesDir(), "own.jpg"); }
  // layer "all": the app's own icon as a full square, the page rounds it. "mono": its one-colour shape. "front": without its background
  private byte[] icon(String id, String layer) {
    ComponentName c = id == null ? null : ComponentName.unflattenFromString(id); if (c == null) return null;
    Drawable d; try { d = getPackageManager().getActivityIcon(c); } catch (PackageManager.NameNotFoundException e) { return null; }
    int s = 168, m = s / 4; Bitmap b = Bitmap.createBitmap(s, s, Bitmap.Config.ARGB_8888); Canvas x = new Canvas(b);
    if (d instanceof AdaptiveIconDrawable) {
      AdaptiveIconDrawable a = (AdaptiveIconDrawable) d; Drawable[] l;
      if ("mono".equals(layer)) l = new Drawable[] {Build.VERSION.SDK_INT >= 33 ? a.getMonochrome() : null}; else if ("front".equals(layer)) l = new Drawable[] {a.getForeground()}; else l = new Drawable[] {a.getBackground(), a.getForeground()};
      for (Drawable z : l) if (z != null) { z = z.mutate(); z.setBounds(-m, -m, s + m, s + m); z.draw(x); }
    } else { if (!"front".equals(layer)) x.drawColor(0xfff3f6f7); int e = (int) (s * .13); d.setBounds(e, e, s - e, s - e); d.draw(x); }
    ByteArrayOutputStream o = new ByteArrayOutputStream(); b.compress(Bitmap.CompressFormat.PNG, 100, o); b.recycle(); return o.toByteArray();
  }

  /* ----- the apps on this phone ----- */
  private void apps() {
    if (ready) work.execute(() -> {
      PackageManager m = getPackageManager(); Map<String, String> kinds = kinds(m); Set<String> used = new HashSet<>(); JSONArray l = new JSONArray();
      for (ResolveInfo r : m.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)) try {
        ActivityInfo a = r.activityInfo; if (a.packageName.equals(getPackageName())) continue;
        String k = kinds.get(a.packageName); if (k != null && !used.add(k)) k = null; // one app for each NEXUS sign
        boolean mono = false; if (Build.VERSION.SDK_INT >= 33) { Drawable d = a.loadIcon(m); mono = d instanceof AdaptiveIconDrawable && ((AdaptiveIconDrawable) d).getMonochrome() != null; }
        l.put(new JSONObject().put("id", new ComponentName(a.packageName, a.name).flattenToShortString()).put("p", a.packageName).put("n", String.valueOf(r.loadLabel(m)).trim()).put("k", k == null ? "" : k).put("m", mono).put("v", m.getPackageInfo(a.packageName, 0).lastUpdateTime).put("s", (a.applicationInfo.flags & ApplicationInfo.FLAG_SYSTEM) != 0));
      } catch (JSONException | PackageManager.NameNotFoundException | RuntimeException ignored) { }
      js("nexusApps(" + l + ")");
    });
  }
  // Which app of this phone is the camera, the browser and so on: those get a NEXUS icon
  private Map<String, String> kinds(PackageManager m) {
    Map<String, String> o = new HashMap<>(); String sms = null; try { sms = Telephony.Sms.getDefaultSmsPackage(this); } catch (RuntimeException ignored) { }
    kind(m, o, "Phone", new Intent(Intent.ACTION_DIAL)); if (sms != null) o.putIfAbsent(sms, "Messages");
    kind(m, o, "Browser", new Intent(Intent.ACTION_VIEW, Uri.parse("https://example.com")).addCategory(Intent.CATEGORY_BROWSABLE)); kind(m, o, "Camera", new Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA));
    kind(m, o, "Settings", new Intent(Settings.ACTION_SETTINGS)); kind(m, o, "Clock", new Intent(AlarmClock.ACTION_SHOW_ALARMS));
    String[][] c = {{"Photos", "GALLERY"}, {"Files", "FILES"}, {"Calendar", "CALENDAR"}, {"Calculator", "CALCULATOR"}, {"Music", "MUSIC"}, {"Maps", "MAPS"}, {"Mail", "EMAIL"}, {"Weather", "WEATHER"}};
    for (String[] k : c) kind(m, o, k[0], new Intent(Intent.ACTION_MAIN).addCategory("android.intent.category.APP_" + k[1]));
    String[][] w = {{"Photos", "gallery", "photos"}, {"Files", "documentsui", "filemanager", "myfiles", "fileexplorer", "nbu.files"}, {"Calculator", "calculator"}, {"Weather", "weather"}, {"Notes", "notes", "keep", "memo"}, {"Clock", "deskclock", "clockpackage"}, {"Calendar", "calendar"}, {"Video", "videoplayer", ".video"}};
    for (ResolveInfo r : m.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)) { String p = r.activityInfo.packageName; if (!o.containsKey(p)) for (String[] k : w) if (!o.containsValue(k[0])) for (int i = 1; i < k.length; i++) if (p.toLowerCase().contains(k[i])) { o.putIfAbsent(p, k[0]); break; } }
    return o;
  }
  private static void kind(PackageManager m, Map<String, String> o, String k, Intent i) {
    ResolveInfo r = m.resolveActivity(i, PackageManager.MATCH_DEFAULT_ONLY); String p = r == null ? null : r.activityInfo.packageName;
    if (p == null || p.equals("android") || m.getLaunchIntentForPackage(p) == null) { p = null; List<ResolveInfo> l = m.queryIntentActivities(i, 0); for (ResolveInfo x : l) if (m.getLaunchIntentForPackage(x.activityInfo.packageName) != null && (p == null || (x.activityInfo.applicationInfo.flags & ApplicationInfo.FLAG_SYSTEM) != 0)) { p = x.activityInfo.packageName; if ((x.activityInfo.applicationInfo.flags & ApplicationInfo.FLAG_SYSTEM) != 0) break; } }
    if (p != null) o.putIfAbsent(p, k);
  }

  /* ----- time, battery, buttons ----- */
  void tell() { if (ready && front) js("nexusState(" + state() + ")"); }
  private String state() {
    JSONObject o = new JSONObject();
    try {
      Intent b = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED)); if (b != null) { o.put("bat", b.getIntExtra(BatteryManager.EXTRA_LEVEL, 0) * 100 / Math.max(1, b.getIntExtra(BatteryManager.EXTRA_SCALE, 100))); o.put("plug", b.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0); }
      ConnectivityManager c = getSystemService(ConnectivityManager.class); NetworkCapabilities n = c.getNetworkCapabilities(c.getActiveNetwork());
      o.put("wifi", getSystemService(WifiManager.class).isWifiEnabled()); o.put("net", n == null ? "" : n.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ? "wifi" : n.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) ? "cell" : "other");
      o.put("bt", Settings.Global.getInt(getContentResolver(), Settings.Global.BLUETOOTH_ON, 0) == 1); NotificationManager m = getSystemService(NotificationManager.class); o.put("quiet", m.getCurrentInterruptionFilter() > NotificationManager.INTERRUPTION_FILTER_ALL); o.put("torch", torch); o.put("lamp", lamp() != null);
      AudioManager a = getSystemService(AudioManager.class); o.put("vol", a.getStreamVolume(AudioManager.STREAM_MUSIC) * 100 / Math.max(1, a.getStreamMaxVolume(AudioManager.STREAM_MUSIC)));
      o.put("sun", Settings.System.getInt(getContentResolver(), Settings.System.SCREEN_BRIGHTNESS, 128) * 100 / 255); o.put("sunOk", Settings.System.canWrite(this));
      AlarmManager.AlarmClockInfo k = getSystemService(AlarmManager.class).getNextAlarmClock(); o.put("alarm", k == null ? 0 : k.getTriggerTime()); o.put("h24", android.text.format.DateFormat.is24HourFormat(this));
      Link l = Link.get(this); o.put("laptop", l.name()); o.put("link", l.state == Link.State.ON ? "on" : l.alive() ? "wait" : "off"); o.put("send", l.percent()); o.put("home", isHome()); o.put("night", (getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK) == android.content.res.Configuration.UI_MODE_NIGHT_YES); o.put("canNotes", Notes.has(this)); o.put("notes", Notes.on(this));
    } catch (JSONException | RuntimeException ignored) { }
    return o.toString();
  }
  private boolean isHome() { ResolveInfo r = getPackageManager().resolveActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), PackageManager.MATCH_DEFAULT_ONLY); return r != null && r.activityInfo.packageName.equals(getPackageName()); }
  private String lamp() {
    if (lamp == null) try { CameraManager c = getSystemService(CameraManager.class); for (String i : c.getCameraIdList()) { CameraCharacteristics x = c.getCameraCharacteristics(i); Integer f = x.get(CameraCharacteristics.LENS_FACING); if (Boolean.TRUE.equals(x.get(CameraCharacteristics.FLASH_INFO_AVAILABLE)) && f != null && f == CameraCharacteristics.LENS_FACING_BACK) { lamp = i; break; } } } catch (CameraAccessException | RuntimeException ignored) { }
    return lamp;
  }
  void notes(String fresh) { if (ready) js("nexusNotes(" + Notes.list(this) + "," + (fresh == null ? "null" : JSONObject.quote(fresh)) + ")"); }

  private boolean go(Intent i) { try { startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return true; } catch (ActivityNotFoundException | SecurityException e) { return false; } }
  private Uri me() { return Uri.parse("package:" + getPackageName()); }
  private final class Bridge { // only the page inside the app can call these
    private void run(Runnable r) { ui.post(() -> { try { r.run(); } catch (RuntimeException e) { js("say(P,'That did not work on this phone')"); } }); }
    @JavascriptInterface public void open(String id) { run(() -> { ComponentName c = ComponentName.unflattenFromString(id); if (c == null || !go(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setComponent(c).addFlags(Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED))) { js("say(P,'This app did not open')"); apps(); } }); }
    @JavascriptInterface public void laptop() { run(() -> go(new Intent(Home.this, Main.class))); }
    @JavascriptInterface public void info(String pkg) { run(() -> go(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", pkg, null)))); }
    @JavascriptInterface public void remove(String pkg) { run(() -> go(new Intent(Intent.ACTION_DELETE, Uri.fromParts("package", pkg, null)))); } // Android asks the user
    @JavascriptInterface public void widgets(String json) { run(() -> cards.place(json)); }
    @JavascriptInterface public void widgetList() { work.execute(() -> { try { js("nexusWidgetList(" + cards.list() + ")"); } catch (RuntimeException ignored) { } }); }
    @JavascriptInterface public void widgetAdd(String c) { run(() -> cards.add(c)); }
    @JavascriptInterface public void widgetRemove(int id) { run(() -> cards.remove(id)); }
    @JavascriptInterface public void widgetKeep(String json) { run(() -> cards.only(json)); }
    @JavascriptInterface public void shortcuts(String pkg) { work.execute(() -> { try { // Android gives these only to the home app
      LauncherApps a = getSystemService(LauncherApps.class); if (!a.hasShortcutHostPermission()) return; JSONArray l = new JSONArray(); List<ShortcutInfo> s = a.getShortcuts(new LauncherApps.ShortcutQuery().setPackage(pkg).setQueryFlags(LauncherApps.ShortcutQuery.FLAG_MATCH_MANIFEST | LauncherApps.ShortcutQuery.FLAG_MATCH_DYNAMIC), Process.myUserHandle());
      if (s != null) for (ShortcutInfo i : s) if (i.isEnabled() && l.length() < 4) l.put(new JSONObject().put("id", i.getId()).put("n", String.valueOf(i.getShortLabel()))); js("nexusShortcuts(" + JSONObject.quote(pkg) + "," + l + ")");
    } catch (JSONException | RuntimeException ignored) { } }); }
    @JavascriptInterface public void shortcut(String pkg, String id) { run(() -> getSystemService(LauncherApps.class).startShortcut(pkg, id, null, null, Process.myUserHandle())); }
    @JavascriptInterface public void state() { run(Home.this::tell); }
    @JavascriptInterface public void buzz() { run(() -> root.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)); }
    @JavascriptInterface public void wifi() { run(() -> go(new Intent(Settings.Panel.ACTION_WIFI))); }
    @JavascriptInterface public void bt() { run(() -> go(new Intent(Settings.ACTION_BLUETOOTH_SETTINGS))); }
    @JavascriptInterface public void torch() { run(() -> { try { if (lamp() != null) getSystemService(CameraManager.class).setTorchMode(lamp(), !torch); } catch (CameraAccessException e) { js("say(P,'The camera is using the light')"); } }); }
    @JavascriptInterface public void quiet() { run(() -> { NotificationManager m = getSystemService(NotificationManager.class); if (!m.isNotificationPolicyAccessGranted()) go(new Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS)); else { m.setInterruptionFilter(m.getCurrentInterruptionFilter() > NotificationManager.INTERRUPTION_FILTER_ALL ? NotificationManager.INTERRUPTION_FILTER_ALL : NotificationManager.INTERRUPTION_FILTER_PRIORITY); ui.postDelayed(Home.this::tell, 250); } }); }
    @JavascriptInterface public void vol(int p) { run(() -> { AudioManager a = getSystemService(AudioManager.class); a.setStreamVolume(AudioManager.STREAM_MUSIC, Math.round(a.getStreamMaxVolume(AudioManager.STREAM_MUSIC) * Math.max(0, Math.min(100, p)) / 100f), 0); }); }
    @JavascriptInterface public void sun(int p) { run(() -> { if (!Settings.System.canWrite(Home.this)) return; Settings.System.putInt(getContentResolver(), Settings.System.SCREEN_BRIGHTNESS_MODE, Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL); Settings.System.putInt(getContentResolver(), Settings.System.SCREEN_BRIGHTNESS, Math.max(8, Math.min(255, p * 255 / 100))); }); }
    @JavascriptInterface public void askSun() { run(() -> go(new Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS, me()))); }
    @JavascriptInterface public void askNotes() { run(() -> { if (Build.VERSION.SDK_INT < 30 || !go(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS).putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, new ComponentName(Home.this, Notes.class).flattenToString()))) go(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)); }); }
    @JavascriptInterface public void note(String key, boolean show) { run(() -> { if (show) Notes.show(Home.this, key); else Notes.drop(key); }); }
    @JavascriptInterface public void clear() { run(() -> Notes.drop(null)); }
    @JavascriptInterface public void home() { run(() -> { // asked by Android itself, with its list of home apps
      RoleManager r = getSystemService(RoleManager.class); if (!isHome() && r.isRoleAvailable(RoleManager.ROLE_HOME)) try { startActivityForResult(r.createRequestRoleIntent(RoleManager.ROLE_HOME), 7); return; } catch (ActivityNotFoundException ignored) { }
      go(new Intent(Settings.ACTION_HOME_SETTINGS)); }); }
    @JavascriptInterface public void photo() { run(() -> { Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*"); try { startActivityForResult(i, 8); } catch (ActivityNotFoundException e) { startActivityForResult(i.setAction(Intent.ACTION_GET_CONTENT), 8); } }); }
    @JavascriptInterface public void look(String json, String jpeg) { work.execute(() -> { try { Look.keep(Home.this, json, jpeg); } catch (IOException | RuntimeException ignored) { } }); }
    @JavascriptInterface public void paper(String jpeg) { work.execute(() -> { boolean ok = false; try { byte[] b = Base64.decode(jpeg.substring(jpeg.indexOf(',') + 1), Base64.DEFAULT); Bitmap m = BitmapFactory.decodeByteArray(b, 0, b.length); if (m != null) { WallpaperManager.getInstance(Home.this).setBitmap(m, null, true, WallpaperManager.FLAG_SYSTEM | WallpaperManager.FLAG_LOCK); ok = true; } } catch (IOException | RuntimeException ignored) { } if (!ok) js("delete localStorage.nexusPaper"); }); }
  }
  @Override protected void onActivityResult(int code, int ok, Intent d) {
    if (cards.result(code, ok)) return;
    if (code == 7) { if (!isHome() && ok != RESULT_OK) go(new Intent(Settings.ACTION_HOME_SETTINGS)); tell(); return; } // some phones do not show the question
    if (code != 8 || ok != RESULT_OK || d == null || d.getData() == null) return; Uri u = d.getData();
    work.execute(() -> { File t = new File(getFilesDir(), "own.tmp"); try {
      Bitmap b = ImageDecoder.decodeBitmap(ImageDecoder.createSource(getContentResolver(), u), (x, i, s) -> { x.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE); double f = 2400.0 / Math.max(i.getSize().getWidth(), i.getSize().getHeight()); if (f < 1) x.setTargetSize(Math.max(1, (int) (i.getSize().getWidth() * f)), Math.max(1, (int) (i.getSize().getHeight() * f))); });
      try (FileOutputStream o = new FileOutputStream(t)) { b.compress(Bitmap.CompressFormat.JPEG, 90, o); } try (FileOutputStream o = new FileOutputStream(faces())) { o.write(faces(b).getBytes()); } if (!t.renameTo(own())) throw new IOException(); js("nexusPhoto(true)");
    } catch (IOException | RuntimeException e) { js("say(P,'That picture could not be opened')"); } });
  }
  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); js("nexusBack(true)"); }
  @Override public void onConfigurationChanged(android.content.res.Configuration c) { super.onConfigurationChanged(c); tell(); } // the phone went to dark or back
  @Override protected void onStart() { super.onStart(); cards.start(); }
  @Override protected void onStop() { cards.stop(); super.onStop(); }
  @Override protected void onResume() { super.onResume(); front = true; open = this; if (web == null) page(); else web.onResume(); bar(); tell(); notes(null); }
  @Override protected void onPause() { front = false; if (web != null) web.onPause(); super.onPause(); }
  @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) bar(); }
  @Override public void onBackPressed() { if (web == null || !ready) return; boolean h = isHome(); web.evaluateJavascript("nexusBack()", v -> { if ("false".equals(v) && !h) finish(); }); }
  @Override protected void onDestroy() {
    if (open == this) open = null; unregisterReceiver(packs); unregisterReceiver(power); getSystemService(ConnectivityManager.class).unregisterNetworkCallback(net); try { getSystemService(CameraManager.class).unregisterTorchCallback(light); } catch (RuntimeException ignored) { }
    ui.removeCallbacksAndMessages(null); work.shutdown(); if (web != null) { root.removeView(web); web.destroy(); web = null; } super.onDestroy();
  }
}
