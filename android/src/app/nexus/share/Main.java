package app.nexus.share;

import android.Manifest;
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
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;

/** One window: look at the laptop's code, then the NEXUS page. */
public class Main extends Activity implements Link.Watcher {
  private static final int INK = 0xff1f2529, SOFT = 0xc2191f23, MAIN = 0xff1f5a76;
  private Link link; private FrameLayout root, frame; private LinearLayout start; private TextView title, text, first, second; private Eye eye; private WebView web; private String shown = ""; private boolean front, scanning;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b); link = Link.get(this); root = new FrameLayout(this); setContentView(root); build();
    if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED && !link.name().isEmpty()) requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, 2);
    link.watcher = this;
    if (link.alive()) state(link.state, link.why); else if (link.name().isEmpty()) scan(""); else connect();
  }
  private int dp(double n) { return (int) (n * getResources().getDisplayMetrics().density + .5); }
  private TextView label(double size, int color, boolean bold) { TextView t = new TextView(this); t.setTextSize((float) size); t.setTextColor(color); t.setGravity(Gravity.CENTER); if (bold) t.setTypeface(android.graphics.Typeface.create("sans-serif-medium", 0)); return t; }
  private TextView button(boolean strong) {
    TextView t = label(16, strong ? Color.WHITE : INK, true); t.setPadding(dp(28), 0, dp(28), 0); t.setMinHeight(dp(54)); t.setClickable(true); t.setFocusable(true);
    GradientDrawable g = new GradientDrawable(); g.setCornerRadius(dp(27)); g.setColor(strong ? MAIN : 0xd9ffffff); t.setBackground(new RippleDrawable(ColorStateList.valueOf(0x33000000), g, null)); return t;
  }
  private void build() {
    start = new LinearLayout(this); start.setOrientation(LinearLayout.VERTICAL); start.setGravity(Gravity.CENTER); start.setPadding(dp(24), dp(40), dp(24), dp(32));
    title = label(26, INK, false); text = label(15.5, SOFT, false); text.setLineSpacing(0, 1.15f); first = button(true); second = button(false);
    frame = new FrameLayout(this); frame.setBackgroundColor(0x55ffffff); frame.setClipToOutline(true); frame.setOutlineProvider(new ViewOutlineProvider() { @Override public void getOutline(View v, Outline o) { o.setRoundRect(0, 0, v.getWidth(), v.getHeight(), dp(36)); } });
    int side = Math.min(getResources().getDisplayMetrics().widthPixels - dp(64), dp(340));
    start.addView(title); add(text, 10); LinearLayout.LayoutParams f = new LinearLayout.LayoutParams(side, side); f.topMargin = dp(26); start.addView(frame, f); add(first, 26); add(second, 12); root.addView(start, new FrameLayout.LayoutParams(-1, -1));
  }
  private void add(View v, int top) { LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-2, -2); p.topMargin = dp(top); start.addView(v, p); }
  private void show(String t, String s, String a, Runnable x, String b, Runnable y) {
    closePage(); start.setVisibility(View.VISIBLE); title.setText(t); text.setText(s); set(first, a, x); set(second, b, y);
  }
  private static void set(TextView v, String s, Runnable r) { v.setVisibility(s == null ? View.GONE : View.VISIBLE); v.setText(s); v.setOnClickListener(r == null ? null : z -> r.run()); }

  /* ----- the code ----- */
  private void scan(String why) {
    scanning = true; boolean may = checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED; String known = link.name();
    show("Scan the code on the laptop", why.isEmpty() ? "Open Share with phone on the laptop and point the camera at the code." : why, may ? null : "Allow camera", this::askCamera, known.isEmpty() ? null : "Connect to " + known, this::connect);
    frame.setVisibility(may ? View.VISIBLE : View.GONE);
    if (may) look(); else if (!asked) { asked = true; askCamera(); }
  }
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
    scanning = false; blind(); frame.setVisibility(View.GONE);
    if (!getSystemService(WifiManager.class).isWifiEnabled()) { wifiOff = true; show("Turn on Wi-Fi", "NEXUS sends files straight to the laptop over Wi-Fi. No internet is used.", "Turn on", () -> startActivity(new Intent(Settings.Panel.ACTION_WIFI)), null, null); return; }
    wifiOff = false; link.join();
  }
  private boolean wifiOff;
  @Override public void state(Link.State s, String why) {
    switch (s) {
      case JOINING: scanning = false; blind(); frame.setVisibility(View.GONE); show("Joining " + link.name(), "Press Connect if Android asks.", null, null, "Scan a new code", this::again); break;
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
  }
  @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"}) private void openPage() {
    scanning = false; blind(); start.setVisibility(View.GONE);
    if (web == null) {
      web = new WebView(this); web.setBackgroundColor(Color.TRANSPARENT); WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setCacheMode(WebSettings.LOAD_NO_CACHE);
      s.setUserAgentString(s.getUserAgentString().replace("; wv", "") + " NexusApp/1"); web.addJavascriptInterface(new Bridge(), "NexusApp"); // "wv" would look like the sign-in window of the phone
      web.setWebViewClient(new WebViewClient() {
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !r.getUrl().toString().startsWith(link.base + "/"); }
        @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) { if (r.isForMainFrame()) { shown = ""; v.loadUrl("about:blank"); v.postDelayed(() -> { if (web == v && link.state == Link.State.ON) openPage(); }, 1500); } }
      });
      root.addView(web, new FrameLayout.LayoutParams(-1, -1));
    }
    if (!shown.equals(link.page)) { shown = link.page; web.loadUrl("about:blank"); web.loadUrl(shown); } // same address after a short break: the page goes on by itself
  }
  private void closePage() { if (web != null) { root.removeView(web); web.destroy(); web = null; shown = ""; } }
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
  @Override protected void onResume() { super.onResume(); front = true; link.watcher = this; if (wifiOff) { if (getSystemService(WifiManager.class).isWifiEnabled()) connect(); } else if (scanning) { if (frame.getVisibility() == View.GONE && checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) scan(""); else if (frame.getVisibility() == View.VISIBLE) look(); } else Stay.update(this); }
  @Override protected void onPause() { front = false; blind(); super.onPause(); }
  @Override public void onBackPressed() { if (web != null) moveTaskToBack(true); else super.onBackPressed(); }
  @Override protected void onDestroy() { if (link.watcher == this) link.watcher = null; closePage(); if (isFinishing() && !link.busy()) link.leave(); super.onDestroy(); }
}
