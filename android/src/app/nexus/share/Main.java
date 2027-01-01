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
import android.os.Environment;
import android.nfc.NdefMessage;
import android.nfc.NdefRecord;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.nfc.cardemulation.CardEmulation;
import android.nfc.tech.Ndef;
import android.content.ComponentName;
import android.graphics.Bitmap;
import java.nio.charset.StandardCharsets;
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

/** One window: look at the code of the laptop or of another phone, or show our own, then the NEXUS page. */
public class Main extends Activity implements Link.Watcher {
  private Look look; private ImageView back; private View art; private ObjectAnimator beat;
  private Link link; private FrameLayout root, body, frame; private LinearLayout start; private TextView title, text, first, second, third; private ImageView mine; private NfcAdapter nfc; private final List<Uri> gift = new ArrayList<>(); private String words = "", into = ""; private Eye eye; private WebView web; private String shown = ""; private boolean front, scanning;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b); link = Link.get(this); root = new FrameLayout(this); setContentView(root); back = new ImageView(this); back.setScaleType(ImageView.ScaleType.CENTER_CROP); root.addView(back, new FrameLayout.LayoutParams(-1, -1)); body = new FrameLayout(this); root.addView(body, new FrameLayout.LayoutParams(-1, -1)); edges(); look = new Look(this); build(); paint();
    if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED && !link.name().isEmpty()) requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, 2);
    link.watcher = this; nfc = NfcAdapter.getDefaultAdapter(this); boolean given = b == null && take(getIntent()); // turned around or brought back: not taken twice
    if (touched) return; if (link.alive()) state(link.state, link.why); else if (given || link.name().isEmpty()) scan(""); else laptop();
  }

  /* ----- what comes from outside: a touch, or the Share button of another app ----- */
  private boolean touched;
  @SuppressWarnings("deprecation") private boolean take(Intent i) {
    touched = false; if (i == null || i.getAction() == null || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return false;
    if (NfcAdapter.ACTION_NDEF_DISCOVERED.equals(i.getAction())) { android.os.Parcelable[] m = i.getParcelableArrayExtra(NfcAdapter.EXTRA_NDEF_MESSAGES); String[] w = m == null || m.length == 0 ? null : read((NdefMessage) m[0]); if (w != null && !link.busy()) { touched = true; link.use(w); connect(); } return touched; }
    if (Intent.ACTION_SEND.equals(i.getAction())) { Uri u = i.getParcelableExtra(Intent.EXTRA_STREAM); if (u != null) gift.add(u); else if (i.getStringExtra(Intent.EXTRA_TEXT) != null) words = i.getStringExtra(Intent.EXTRA_TEXT); }
    else if (Intent.ACTION_SEND_MULTIPLE.equals(i.getAction())) { List<Uri> l = i.getParcelableArrayListExtra(Intent.EXTRA_STREAM); if (l != null) for (Uri u : l) if (u != null) gift.add(u); }
    else return false;
    gift.removeIf(u -> !"content".equals(u.getScheme()) || u.getAuthority() == null || u.getAuthority().startsWith(getPackageName())); // never one of our own files because another app says so
    return !gift.isEmpty() || !words.isEmpty();
  }
  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); if (!take(i) || touched) return; if (link.state == Link.State.ON && web != null) present(); else if (!link.alive()) scan(""); }
  private void present() { // only after the other side is really there
    if (!gift.isEmpty()) { link.send(new ArrayList<>(gift)); gift.clear(); } if (!words.isEmpty()) { js("nexusText", JSONObject.quote(words)); words = ""; }
  }
  private static String[] read(NdefMessage m) {
    if (m != null) for (NdefRecord r : m.getRecords()) if (r.getTnf() == NdefRecord.TNF_MIME_MEDIA && Card.TYPE.equals(new String(r.getType(), StandardCharsets.US_ASCII))) { String[] w = Qr.wifi(new String(r.getPayload(), StandardCharsets.UTF_8)); if (w != null && !w[2].isEmpty()) return w; }
    return null;
  }
  private boolean touch() { return nfc != null && nfc.isEnabled(); }
  /** Scanning: this phone reads. Showing the code: this phone is the sticker. */
  private void nfc() {
    if (nfc == null || !front) return;
    try {
      if (scanning) nfc.enableReaderMode(this, this::felt, NfcAdapter.FLAG_READER_NFC_A | NfcAdapter.FLAG_READER_NFC_B, null); else nfc.disableReaderMode(this);
      if (getPackageManager().hasSystemFeature(PackageManager.FEATURE_NFC_HOST_CARD_EMULATION)) { CardEmulation e = CardEmulation.getInstance(nfc); if (link.state == Link.State.WAITING) e.setPreferredService(this, new ComponentName(this, Card.class)); else e.unsetPreferredService(this); }
    } catch (RuntimeException ignored) { } // a phone with odd NFC still has the code
  }
  private void felt(Tag t) {
    Ndef n = Ndef.get(t); NdefMessage m = n == null ? null : n.getCachedNdefMessage(); String[] w = read(m); if (w == null) return;
    runOnUiThread(() -> { if (!scanning) return; root.performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS); link.use(w); connect(); });
  }

  /* ----- this phone shows its code ----- */
  private void receive() {
    if (!Host.may(this)) { requestPermissions(Host.asks(), 5); return; }
    if (Host.placeOff(this)) { scan("Turn on Location first. Android needs it to make a connection."); startActivity(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)); return; }
    scanning = false; blind(); wifiOff = false; if (!getSystemService(WifiManager.class).isWifiEnabled()) { needWifi(true); return; } link.receive();
  }
  private void code() {
    boolean[][] m = Qr.make(link.host.code); int n = m.length + 8; Bitmap b = Bitmap.createBitmap(n, n, Bitmap.Config.ARGB_8888); b.eraseColor(Color.WHITE); for (int y = 0; y < m.length; y++) for (int x = 0; x < m.length; x++) if (m[y][x]) b.setPixel(x + 4, y + 4, Color.BLACK);
    android.graphics.drawable.BitmapDrawable d = new android.graphics.drawable.BitmapDrawable(getResources(), b); d.setFilterBitmap(false); d.setAntiAlias(false);
    show("Ready to receive", touch() ? "Hold the two phones back to back, or scan this code with NEXUS on the other phone." : "Scan this code with NEXUS on the other phone.", null, null, "Scan a code instead", this::again); again(false); sight(true); mine.setImageDrawable(d); mine.setVisibility(View.VISIBLE);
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
    for (TextView t : new TextView[] {first, second, third}) { boolean strong = t == first; t.setTextColor(strong ? look.onInk() : look.ink()); t.setBackground(new RippleDrawable(ColorStateList.valueOf(0x33808080), shape(strong ? look.on() : look.pane(), 27, !strong), null)); }
    GradientDrawable g = new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[] {Look.mix(look.c[4], Color.WHITE, .22f), look.c[4], Look.mix(look.c[4], 0xff08131a, .22f)}); g.setCornerRadius(dp(28)); g.setStroke(Math.max(1, dp(1)), 0x57ffffff); art.setBackground(g);
  }
  private void again(boolean busy) { // the laptop sign breathes while the phone is joining
    if (beat != null) { beat.cancel(); beat = null; } art.setScaleX(1); art.setScaleY(1);
    if (busy && ValueAnimator.areAnimatorsEnabled()) { beat = ObjectAnimator.ofPropertyValuesHolder(art, PropertyValuesHolder.ofFloat("scaleX", 1, 1.09f), PropertyValuesHolder.ofFloat("scaleY", 1, 1.09f)); beat.setDuration(800); beat.setRepeatCount(-1); beat.setRepeatMode(ValueAnimator.REVERSE); beat.start(); }
  }
  private void build() {
    start = new LinearLayout(this); start.setOrientation(LinearLayout.VERTICAL); start.setGravity(Gravity.CENTER); start.setPadding(dp(24), dp(40), dp(24), dp(32));
    title = label(25, 0, true); text = label(15.5, 0, false); ImageView a = new ImageView(this); a.setImageResource(R.drawable.laptop); art = a; text.setLineSpacing(0, 1.15f); first = button(true); second = button(false); third = button(false);
    frame = new FrameLayout(this); frame.setClipToOutline(true); frame.setOutlineProvider(new ViewOutlineProvider() { @Override public void getOutline(View v, Outline o) { o.setRoundRect(0, 0, v.getWidth(), v.getHeight(), dp(36)); } });
    mine = new ImageView(this); mine.setVisibility(View.GONE); mine.setContentDescription("Code for the other phone"); frame.addView(mine, new FrameLayout.LayoutParams(-1, -1)); android.util.DisplayMetrics z = getResources().getDisplayMetrics();
    int side = Math.min(Math.min(z.widthPixels - dp(64), dp(340)), (int) (z.heightPixels * .43));
    LinearLayout.LayoutParams s = new LinearLayout.LayoutParams(dp(92), dp(92)); s.bottomMargin = dp(24); start.addView(art, s); start.addView(title); add(text, 10); LinearLayout.LayoutParams f = new LinearLayout.LayoutParams(side, side); f.topMargin = dp(26); start.addView(frame, f); wide(first, 26); wide(second, 12); wide(third, 12); body.addView(start, new FrameLayout.LayoutParams(-1, -1));
  }
  private void wide(View v, int top) { LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(Math.min(getResources().getDisplayMetrics().widthPixels - dp(48), dp(340)), -2); p.topMargin = dp(top); start.addView(v, p); }
  private void add(View v, int top) { LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-2, -2); p.topMargin = dp(top); start.addView(v, p); }
  private void show(String t, String s, String a, Runnable x, String b, Runnable y) {
    closePage(); start.setVisibility(View.VISIBLE); again(a == null && !scanning); title.setText(t); text.setText(s); set(first, a, x); set(second, b, y); set(third, null, null); mine.setVisibility(View.GONE); hold();
  }
  private static void set(TextView v, String s, Runnable r) { v.setVisibility(s == null ? View.GONE : View.VISIBLE); v.setText(s); v.setOnClickListener(r == null ? null : z -> r.run()); }

  /* ----- the code ----- */
  private void scan(String why) {
    scanning = true; boolean may = checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED; String known = link.name();
    int n = gift.size(); String how = "On the laptop: Share with phone. On another phone: Receive from a phone." + (touch() ? " Or just hold the phones back to back." : "");
    show(n > 0 ? "Send " + (n == 1 ? "1 file" : n + " files") : words.isEmpty() ? "Scan the code" : "Send this text", why.isEmpty() ? how : why, may ? null : "Allow camera", this::askCamera, known.isEmpty() ? null : "Connect to " + known, this::laptop);
    set(third, "Receive from a phone", this::receive); sight(may); nfc();
    if (may) look(); else if (!asked) { asked = true; askCamera(); }
  }
  private void sight(boolean on) { frame.setVisibility(on ? View.VISIBLE : View.GONE); art.setVisibility(on ? View.GONE : View.VISIBLE); }
  private boolean asked, refused;
  private void askCamera() {
    if (refused && !shouldShowRequestPermissionRationale(Manifest.permission.CAMERA)) { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))); return; } // Android does not ask a third time
    requestPermissions(new String[] {Manifest.permission.CAMERA}, 1);
  }
  @Override public void onRequestPermissionsResult(int code, String[] p, int[] r) { if (code == 1 && scanning) { refused = r.length == 0 || r[0] != PackageManager.PERMISSION_GRANTED; scan(refused ? "NEXUS needs the camera only to read the code." : ""); }
    if (code == 5) { if (Host.may(this)) receive(); else if (r.length > 0 && !shouldShowRequestPermissionRationale(Host.asks()[0]) && denied++ > 0) startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))); else scan(Build.VERSION.SDK_INT >= 33 ? "Allow nearby devices, so the other phone can find this one." : "Allow location. Android wants it before a phone may make a connection. NEXUS does not look where you are."); }
    if (code == 6) { Far.want(this, Far.may(this)); farNow(); } }
  private int denied;
  private void look() {
    if (!front || !scanning) return;
    blind(); eye = new Eye(this, new Eye.Seen() {
      @Override public void code(String[] w) { root.performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS); link.use(w); connect(); }
      @Override public void other() { text.setText("That is a different code. Scan the one in Share with phone, or the one on the other phone."); }
      @Override public void broken() { runOnUiThread(() -> text.setText("The camera did not open. Close other camera apps and try again.")); }
    });
    int side = frame.getLayoutParams().width; frame.addView(eye, new FrameLayout.LayoutParams(side, side * 16 / 9, Gravity.CENTER)); eye.start();
  }
  private void blind() { if (eye != null) { eye.stop(); frame.removeView(eye); eye = null; } }

  /* ----- joining ----- */
  private void laptop() { link.useLaptop(); connect(); }
  private void connect() {
    scanning = false; blind(); sight(false); nfc(); if (!getSystemService(WifiManager.class).isWifiEnabled()) { needWifi(false); return; } wifiOff = false; link.join();
  }
  private void needWifi(boolean host) { wifiOff = true; hosting = host; sight(false); show("Turn on Wi-Fi", "NEXUS sends files straight from one to the other over Wi-Fi. No internet is used.", "Turn on", () -> startActivity(new Intent(Settings.Panel.ACTION_WIFI)), "Back", () -> { wifiOff = false; scan(""); }); }
  private boolean wifiOff, hosting;
  @Override public void state(Link.State s, String why) {
    switch (s) {
      case JOINING: scanning = false; blind(); sight(false); show("Joining " + link.other(), "Press Connect if Android asks.", null, null, "Scan a new code", this::again); if (!link.peer()) set(third, "Receive from a phone", () -> { link.leave(); receive(); }); break;
      case MAKING: scanning = false; blind(); sight(false); show("Getting ready", "This takes a few seconds.", null, null, "Back", this::again); break;
      case WAITING: scanning = false; blind(); code(); break;
      case OPENING: if (web == null) show("Opening NEXUS", "Almost there.", null, null, "Scan a new code", this::again); break;
      case ON: openPage(); break;
      case LOST: if (web == null) show("Connection lost", "Trying again by itself.", null, null, "Scan a new code", this::again); break; // the page shows it by itself
      case FAILED: scan(why); break;
      case OFF: if (!scanning && !wifiOff) scan(""); break;
    }
    nfc();
  }
  private void again() { link.leave(); scan(""); }

  /* ----- the NEXUS page ----- */
  private final class Bridge { // only the laptop's own page is ever loaded in here
    @JavascriptInterface public void pick() { runOnUiThread(() -> pickFiles(3)); }
    @JavascriptInterface public void pickFolder() { runOnUiThread(() -> open(4)); }
    @JavascriptInterface public void photos() { runOnUiThread(() -> pickFiles(3, "image/*", "video/*")); }
    @JavascriptInterface public void again(String id) { link.again(id); }
    @JavascriptInterface public void tidy() { link.tidy(); }
    @JavascriptInterface public boolean has(String id) { return link.spot(id) != null; }
    @JavascriptInterface public void view(String id, String name) { runOnUiThread(() -> showFile(id, name)); }
    @JavascriptInterface public void browse(String url) { runOnUiThread(() -> { if (url.matches("(?i)https?://\\S+")) try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (RuntimeException ignored) { } }); }
    @JavascriptInterface public void cancel(String id) { link.cancel(id); }
    @JavascriptInterface public String list() { return link.list(); }
    @JavascriptInterface public void save(String id, String name) { link.save(id, name); }
    @JavascriptInterface public void take(String id, String name, String dir) { link.take(id, name, dir); }
    @JavascriptInterface public void ready() { link.ready(); runOnUiThread(Main.this::present); }
    @JavascriptInterface public String name() { return Far.name(Main.this); }
    @JavascriptInterface public String host() { Host h = link.host; return h == null ? "" : h.view(); }
    @JavascriptInterface public void say(String t) { Host h = link.host; if (h != null) h.say(t); }
    @JavascriptInterface public String far() { return Far.state(Main.this); }
    @JavascriptInterface public void setFar(boolean on) { runOnUiThread(() -> allowFar(on)); }
    @JavascriptInterface public String saveIn() { return Store.place(Main.this); }
    @JavascriptInterface public void pickIn() { runOnUiThread(() -> open(7)); }
    @JavascriptInterface public void pickTo(String id) { runOnUiThread(() -> { into = id; pickFiles(8); }); }
    @JavascriptInterface public void scan() { runOnUiThread(Main.this::again); }
    @JavascriptInterface public String look() { return look.json; }
    @JavascriptInterface public void back() { runOnUiThread(() -> moveTaskToBack(true)); }
  }
  private void open(int code) { try { startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), code); } catch (android.content.ActivityNotFoundException ignored) { } }
  /* ----- the files of this phone on the laptop: off until the user turns it on here, and Android asks as well ----- */
  private boolean farAsked;
  private void allowFar(boolean on) {
    if (!on) { Far.want(this, false); link.far.stop(); farNow(); return; } Far.want(this, true); if (Far.may(this)) { farNow(); return; } farAsked = true;
    if (Build.VERSION.SDK_INT < 30) { requestPermissions(new String[] {Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.WRITE_EXTERNAL_STORAGE}, 6); return; }
    try { startActivity(new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:" + getPackageName()))); } catch (android.content.ActivityNotFoundException e) { try { startActivity(new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION)); } catch (android.content.ActivityNotFoundException x) { Far.want(this, false); farNow(); } }
  }
  private void farNow() { if (link.state == Link.State.ON && !link.peer()) link.far.start(); js("nexusFar", ""); }
  // The page itself is packed into the app, so it always fits this version. Everything it asks for after that comes from the laptop
  private WebResourceResponse own(WebResourceRequest r) {
    String u = r.getUrl().toString(), b = link.base; if (b.isEmpty() || !u.startsWith(b + "/") || !r.getMethod().equals("GET")) return null;
    String p = r.getUrl().getPath(), f = "/".equals(p) ? "phone.html" : "/common.js".equals(p) || "/seal.js".equals(p) || "/phone.css".equals(p) ? p.substring(1) : null; if (f == null) return link.host == null ? null : new WebResourceResponse("text/plain", "utf-8", 404, "None", new HashMap<>(), new java.io.ByteArrayInputStream(new byte[0]));
    Map<String, String> h = new HashMap<>(); h.put("Cache-Control", "no-store"); h.put("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    try { return new WebResourceResponse(f.endsWith("html") ? "text/html" : f.endsWith("css") ? "text/css" : "text/javascript", "utf-8", 200, "OK", h, getAssets().open(f)); } catch (IOException e) { return null; }
  }
  @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"}) private void openPage() {
    scanning = false; blind(); again(false); start.setVisibility(View.GONE); hold();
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
  @Override public void host() { Host h = link.host; if (h != null && web != null) js("nexusHost", h.view()); hold(); }
  private void hold() { if (link.state == Link.State.WAITING) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else awake(); }
  private void awake() { if (link.busy()) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); }
  /** A file that was saved here opens in the app the phone uses for it. */
  private void showFile(String id, String name) {
    Uri u = link.spot(id); if (u == null) return; int d = name.lastIndexOf('.'); String t = d < 0 ? null : android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substring(d + 1).toLowerCase(java.util.Locale.ROOT));
    try { startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(u, t == null ? "*/*" : t).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)); } catch (RuntimeException e) { js("nexusNoApp", JSONObject.quote(name)); } // no app for it, or the file was deleted
  }
  private void pickFiles(int code, String... types) {
    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true); if (types.length > 0) i.putExtra(Intent.EXTRA_MIME_TYPES, types);
    try { startActivityForResult(i, code); } catch (android.content.ActivityNotFoundException e) { startActivityForResult(i.setAction(Intent.ACTION_GET_CONTENT), code); }
  }
  @Override protected void onActivityResult(int code, int ok, Intent d) {
    if (ok != RESULT_OK || d == null) return;
    if (code == 4 && d.getData() != null) { try { getContentResolver().takePersistableUriPermission(d.getData(), Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (SecurityException ignored) { } link.sendTree(d.getData()); return; }
    if (code == 7 && d.getData() != null) { try { getContentResolver().takePersistableUriPermission(d.getData(), Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION); Store.pick(this, d.getData()); } catch (SecurityException ignored) { } js("nexusIn", ""); return; }
    if (code != 3 && code != 8) return;
    List<Uri> l = new ArrayList<>(); if (d.getClipData() != null) for (int i = 0; i < d.getClipData().getItemCount(); i++) l.add(d.getClipData().getItemAt(i).getUri()); else if (d.getData() != null) l.add(d.getData());
    // Kept after this window is closed, so a big file can go on
    for (Uri u : l) try { getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (SecurityException ignored) { }
    link.send(l, code == 8 ? into : ""); if (code == 8) js("goTo", "'send'");
  }
  @Override protected void onResume() { super.onResume(); front = true; link.watcher = this; if (Look.age(this) != look.age) { look = new Look(this); paint(); if (web != null) web.evaluateJavascript("window.nexusLook&&nexusLook()", null); } nfc(); if (farAsked) { farAsked = false; if (!Far.may(this)) Far.want(this, false); farNow(); } if (wifiOff) { if (getSystemService(WifiManager.class).isWifiEnabled()) { if (hosting) receive(); else connect(); } } else if (scanning) { if (frame.getVisibility() == View.GONE && checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) scan(""); else if (frame.getVisibility() == View.VISIBLE) look(); } else Stay.update(this); }
  @Override protected void onPause() { if (nfc != null) try { nfc.disableReaderMode(this); CardEmulation.getInstance(nfc).unsetPreferredService(this); } catch (RuntimeException ignored) { } front = false; blind(); super.onPause(); }
  @Override public void onBackPressed() { if (web != null) web.evaluateJavascript("!!(window.nexusBack&&nexusBack())", v -> { if (!"true".equals(v)) moveTaskToBack(true); }); else super.onBackPressed(); }
  @Override protected void onDestroy() { if (link.watcher == this) link.watcher = null; again(false); closePage(); if (isFinishing() && !link.busy()) link.leave(); super.onDestroy(); }
}
