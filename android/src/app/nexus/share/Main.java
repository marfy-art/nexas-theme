package app.nexus.share;

import android.Manifest;
import android.animation.ObjectAnimator;
import android.animation.PropertyValuesHolder;
import android.animation.ValueAnimator;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Outline;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.content.res.ColorStateList;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewOutlineProvider;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONObject;

/** One window: look at the laptop's code, then the NEXUS page. */
public class Main extends Activity implements Link.Watcher {
  private Look look; private ImageView back; private View art; private ObjectAnimator beat;
  private Link link; private FrameLayout root, body, frame; private LinearLayout start; private TextView title, text, first, second; private Eye eye; private WebView web; private String shown = ""; private boolean front, scanning;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b); link = Link.get(this); root = new FrameLayout(this); setContentView(root); back = new ImageView(this); back.setScaleType(ImageView.ScaleType.CENTER_CROP); root.addView(back, new FrameLayout.LayoutParams(-1, -1)); body = new FrameLayout(this); root.addView(body, new FrameLayout.LayoutParams(-1, -1)); edges(); look = new Look(this); build(); paint();
    if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED && !link.name().isEmpty()) requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, 2);
    link.watcher = this;
    if (link.alive()) state(link.state, link.why); else if (link.name().isEmpty()) scan(""); else connect();
  }
  private int dp(double n) { return (int) (n * getResources().getDisplayMetrics().density + .5); }
  private TextView label(double size, int color, boolean bold) { TextView t = new TextView(this); t.setTextSize((float) size); t.setTextColor(color); t.setGravity(Gravity.CENTER); if (bold) t.setTypeface(android.graphics.Typeface.create("sans-serif-medium", 0)); return t; }
  private TextView button(boolean strong) {
    TextView t = label(16, 0, true); t.setPadding(dp(28), 0, dp(28), 0); t.setMinHeight(dp(54)); t.setClickable(true); t.setFocusable(true);
    return t;
  }
  private GradientDrawable shape(int color, double r, boolean rim) { GradientDrawable g = new GradientDrawable(); g.setCornerRadius(dp(r)); g.setColor(color); if (rim) g.setStroke(Math.max(1, dp(1.2)), look.rim()); return g; }

  /* ----- the look of the home screen: its wallpaper goes behind everything, also behind the bars of the phone ----- */
  @SuppressWarnings("deprecation") private void edges() {
    if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
    root.setOnApplyWindowInsetsListener((v, i) -> {
      if (Build.VERSION.SDK_INT >= 30) { android.graphics.Insets e = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime()); body.setPadding(e.left, e.top, e.right, e.bottom); }
      else body.setPadding(i.getSystemWindowInsetLeft(), i.getSystemWindowInsetTop(), i.getSystemWindowInsetRight(), i.getSystemWindowInsetBottom());
      return i.consumeSystemWindowInsets(); });
  }
  @SuppressWarnings("deprecation") private void paint() {
    if (look.wall != null) back.setImageBitmap(look.wall); else back.setImageDrawable(null); back.setBackground(look.plain());
    int bars = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
    if (Build.VERSION.SDK_INT >= 30) { WindowInsetsController c = root.getWindowInsetsController(); if (c != null) c.setSystemBarsAppearance(look.dark ? 0 : bars, bars); }
    else root.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | (look.dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR));
    title.setTextColor(look.ink()); text.setTextColor(look.soft()); frame.setBackground(shape(look.pane(), 36, true)); frame.setForeground(shape(Color.TRANSPARENT, 36, true));
    for (TextView t : new TextView[] {first, second}) { boolean strong = t == first; t.setTextColor(strong ? look.onInk() : look.ink()); t.setBackground(new RippleDrawable(ColorStateList.valueOf(0x33808080), shape(strong ? look.on() : look.pane(), 27, !strong), null)); }
    GradientDrawable g = new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[] {Look.mix(look.c[4], Color.WHITE, .22f), look.c[4], Look.mix(look.c[4], 0xff08131a, .22f)}); g.setCornerRadius(dp(28)); g.setStroke(Math.max(1, dp(1)), 0x57ffffff); art.setBackground(g);
  }
  private void again(boolean busy) { // the laptop sign breathes while the phone is joining
    if (beat != null) { beat.cancel(); beat = null; } art.setScaleX(1); art.setScaleY(1);
    if (busy && ValueAnimator.areAnimatorsEnabled()) { beat = ObjectAnimator.ofPropertyValuesHolder(art, PropertyValuesHolder.ofFloat("scaleX", 1, 1.09f), PropertyValuesHolder.ofFloat("scaleY", 1, 1.09f)); beat.setDuration(800); beat.setRepeatCount(-1); beat.setRepeatMode(ValueAnimator.REVERSE); beat.start(); }
  }
  private void build() {
    start = new LinearLayout(this); start.setOrientation(LinearLayout.VERTICAL); start.setGravity(Gravity.CENTER); start.setPadding(dp(24), dp(40), dp(24), dp(32));
    title = label(25, 0, true); text = label(15.5, 0, false); ImageView a = new ImageView(this); a.setImageResource(R.drawable.laptop); art = a; text.setLineSpacing(0, 1.15f); first = button(true); second = button(false);
    frame = new FrameLayout(this); frame.setClipToOutline(true); frame.setOutlineProvider(new ViewOutlineProvider() { @Override public void getOutline(View v, Outline o) { o.setRoundRect(0, 0, v.getWidth(), v.getHeight(), dp(36)); } });
    int side = Math.min(getResources().getDisplayMetrics().widthPixels - dp(64), dp(340));
    LinearLayout.LayoutParams s = new LinearLayout.LayoutParams(dp(92), dp(92)); s.bottomMargin = dp(24); start.addView(art, s); start.addView(title); add(text, 10); LinearLayout.LayoutParams f = new LinearLayout.LayoutParams(side, side); f.topMargin = dp(26); start.addView(frame, f); wide(first, 26); wide(second, 12); body.addView(start, new FrameLayout.LayoutParams(-1, -1));
  }
  private void wide(View v, int top) { LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(Math.min(getResources().getDisplayMetrics().widthPixels - dp(48), dp(340)), -2); p.topMargin = dp(top); start.addView(v, p); }
  private void add(View v, int top) { LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-2, -2); p.topMargin = dp(top); start.addView(v, p); }
  private void show(String t, String s, String a, Runnable x, String b, Runnable y) {
    closePage(); start.setVisibility(View.VISIBLE); again(a == null && !scanning); title.setText(t); text.setText(s); set(first, a, x); set(second, b, y);
  }
  private static void set(TextView v, String s, Runnable r) { v.setVisibility(s == null ? View.GONE : View.VISIBLE); v.setText(s); v.setOnClickListener(r == null ? null : z -> r.run()); }

  /* ----- the code ----- */
  private void scan(String why) {
    scanning = true; boolean may = checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED; String known = link.name();
    show("Scan the code on the laptop", why.isEmpty() ? "Open Share with phone on the laptop and point the camera at the code." : why, may ? null : "Allow camera", this::askCamera, known.isEmpty() ? null : "Connect to " + known, this::connect);
    sight(may);
    if (may) look(); else if (!asked) { asked = true; askCamera(); }
  }
  private void sight(boolean on) { frame.setVisibility(on ? View.VISIBLE : View.GONE); art.setVisibility(on ? View.GONE : View.VISIBLE); }
  private boolean asked, refused;
  private void askCamera() {
    if (refused && !shouldShowRequestPermissionRationale(Manifest.permission.CAMERA)) { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))); return; } // Android does not ask a third time
    requestPermissions(new String[] {Manifest.permission.CAMERA}, 1);
  }
  @Override public void onRequestPermissionsResult(int code, String[] p, int[] r) { if (code == 1 && scanning) { refused = r.length == 0 || r[0] != PackageManager.PERMISSION_GRANTED; scan(refused ? "NEXUS needs the camera only to read the code." : ""); } }
  private void look() {
    if (!front || !scanning) return;
    blind(); eye = new Eye(this, new Eye.Seen() {
      @Override public void code(String[] w) { root.performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS); link.remember(w[0], w[1]); connect(); }
      @Override public void other() { text.setText("That is a different code. Scan the one in Share with phone."); }
      @Override public void broken() { runOnUiThread(() -> text.setText("The camera did not open. Close other camera apps and try again.")); }
    });
    int side = frame.getLayoutParams().width; frame.addView(eye, new FrameLayout.LayoutParams(side, side * 16 / 9, Gravity.CENTER)); eye.start();
  }
  private void blind() { if (eye != null) { eye.stop(); frame.removeView(eye); eye = null; } }

  /* ----- joining ----- */
  private void connect() {
    scanning = false; blind(); sight(false);
    if (!getSystemService(WifiManager.class).isWifiEnabled()) { wifiOff = true; show("Turn on Wi-Fi", "NEXUS sends files straight to the laptop over Wi-Fi. No internet is used.", "Turn on", () -> startActivity(new Intent(Settings.Panel.ACTION_WIFI)), null, null); return; }
    wifiOff = false; link.join();
  }
  private boolean wifiOff;
  @Override public void state(Link.State s, String why) {
    switch (s) {
      case JOINING: scanning = false; blind(); sight(false); show("Joining " + link.name(), "Press Connect if Android asks.", null, null, "Scan a new code", this::again); break;
      case OPENING: if (web == null) show("Opening NEXUS", "Almost there.", null, null, "Scan a new code", this::again); break;
      case ON: openPage(); break;
      case LOST: if (web == null) show("Connection lost", "Trying again by itself.", null, null, "Scan a new code", this::again); break; // the page shows it by itself
      case FAILED: scan(why); break;
      case OFF: if (!scanning && !wifiOff) scan(""); break;
    }
  }
  private void again() { link.leave(); scan(""); }

  /* ----- the NEXUS page ----- */
  private final class Bridge { // only the laptop's own page is ever loaded in here
    @JavascriptInterface public void pick() { runOnUiThread(Main.this::pickFiles); }
    @JavascriptInterface public void pickFolder() { runOnUiThread(() -> { try { startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), 4); } catch (android.content.ActivityNotFoundException ignored) { } }); }
    @JavascriptInterface public void cancel(String id) { link.cancel(id); }
    @JavascriptInterface public String list() { return link.list(); }
    @JavascriptInterface public void save(String id, String name) { link.save(id, name); }
    @JavascriptInterface public void scan() { runOnUiThread(Main.this::again); }
    @JavascriptInterface public String look() { return look.json; }
    @JavascriptInterface public void back() { runOnUiThread(() -> moveTaskToBack(true)); }
  }
  // The page itself is packed into the app, so it always fits this version. Everything it asks for after that comes from the laptop
  private WebResourceResponse own(WebResourceRequest r) {
    String u = r.getUrl().toString(), b = link.base; if (b.isEmpty() || !u.startsWith(b + "/") || !r.getMethod().equals("GET")) return null;
    String p = r.getUrl().getPath(), f = "/".equals(p) ? "phone.html" : "/common.js".equals(p) || "/seal.js".equals(p) ? p.substring(1) : null; if (f == null) return null;
    Map<String, String> h = new HashMap<>(); h.put("Cache-Control", "no-store"); h.put("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    try { return new WebResourceResponse(f.endsWith("html") ? "text/html" : "text/javascript", "utf-8", 200, "OK", h, getAssets().open(f)); } catch (IOException e) { return null; }
  }
  @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"}) private void openPage() {
    scanning = false; blind(); again(false); start.setVisibility(View.GONE);
    if (web == null) {
      web = new WebView(this); web.setBackgroundColor(Color.TRANSPARENT); WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setCacheMode(WebSettings.LOAD_NO_CACHE); web.setVerticalScrollBarEnabled(false); web.setOverScrollMode(View.OVER_SCROLL_NEVER);
      s.setUserAgentString(s.getUserAgentString().replace("; wv", "") + " NexusApp/1"); web.addJavascriptInterface(new Bridge(), "NexusApp"); // "wv" would look like the sign-in window of the phone
      web.setWebViewClient(new WebViewClient() {
        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return own(r); }
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !r.getUrl().toString().startsWith(link.base + "/"); }
        @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) { if (r.isForMainFrame()) { shown = ""; v.loadUrl("about:blank"); v.postDelayed(() -> { if (web == v && link.state == Link.State.ON) openPage(); }, 1500); } }
      });
      body.addView(web, new FrameLayout.LayoutParams(-1, -1));
    }
    if (!shown.equals(link.page)) { shown = link.page; web.loadUrl("about:blank"); web.loadUrl(shown); } // same address after a short break: the page goes on by itself
  }
  private void closePage() { if (web != null) { body.removeView(web); web.destroy(); web = null; shown = ""; } }
  private void js(String f, Object o) { if (web != null) web.evaluateJavascript("window." + f + "&&" + f + "(" + o + ")", null); }
  @Override public void file(Link.Job j) { js("nexusFile", j.json()); awake(); }
  @Override public void saved(String id, int p, String error) { try { js("nexusSaved", new JSONObject().put("id", id).put("p", p).put("error", error)); } catch (org.json.JSONException ignored) { } }
  private void awake() { if (link.busy()) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); }
  private void pickFiles() {
    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
    try { startActivityForResult(i, 3); } catch (android.content.ActivityNotFoundException e) { startActivityForResult(i.setAction(Intent.ACTION_GET_CONTENT), 3); }
  }
  @Override protected void onActivityResult(int code, int ok, Intent d) {
    if (ok != RESULT_OK || d == null) return;
    if (code == 4 && d.getData() != null) { try { getContentResolver().takePersistableUriPermission(d.getData(), Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (SecurityException ignored) { } link.sendTree(d.getData()); return; }
    if (code != 3) return;
    List<Uri> l = new ArrayList<>(); if (d.getClipData() != null) for (int i = 0; i < d.getClipData().getItemCount(); i++) l.add(d.getClipData().getItemAt(i).getUri()); else if (d.getData() != null) l.add(d.getData());
    // Kept after this window is closed, so a big file can go on
    for (Uri u : l) try { getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (SecurityException ignored) { }
    link.send(l);
  }
  @Override protected void onResume() { super.onResume(); front = true; link.watcher = this; if (Look.age(this) != look.age) { look = new Look(this); paint(); if (web != null) web.evaluateJavascript("window.nexusLook&&nexusLook()", null); } if (wifiOff) { if (getSystemService(WifiManager.class).isWifiEnabled()) connect(); } else if (scanning) { if (frame.getVisibility() == View.GONE && checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) scan(""); else if (frame.getVisibility() == View.VISIBLE) look(); } else Stay.update(this); }
  @Override protected void onPause() { front = false; blind(); super.onPause(); }
  @Override public void onBackPressed() { if (web != null) web.evaluateJavascript("!!(window.nexusBack&&nexusBack())", v -> { if (!"true".equals(v)) moveTaskToBack(true); }); else super.onBackPressed(); }
  @Override protected void onDestroy() { if (link.watcher == this) link.watcher = null; again(false); closePage(); if (isFinishing() && !link.busy()) link.leave(); super.onDestroy(); }
}
