package app.nexus.share;

import android.app.Activity;
import android.app.ActivityOptions;
import android.appwidget.AppWidgetHost;
import android.appwidget.AppWidgetHostView;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.os.Build;
import android.os.Bundle;
import android.view.HapticFeedbackConstants;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.ViewGroup;
import android.widget.AdapterView;
import android.widget.FrameLayout;
import android.widget.ScrollView;
import java.io.ByteArrayOutputStream;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The widgets of the other apps. Android and those apps draw them; the page tells where each one goes. They lie on top of the page. */
@SuppressWarnings("deprecation") final class Widgets extends FrameLayout {
  private static final int HOST = 0x4e58, BIND = 21, SETUP = 22;
  private final Home home; private final AppWidgetManager all; private final AppWidgetHost host; private final Map<Integer, Card> on = new HashMap<>(); private final SharedPreferences keep;

  Widgets(Home h) {
    super(h); home = h; all = AppWidgetManager.getInstance(h); keep = h.getSharedPreferences("widgets", Context.MODE_PRIVATE);
    host = new AppWidgetHost(h.getApplicationContext(), HOST) { @Override protected AppWidgetHostView onCreateView(Context c, int id, AppWidgetProviderInfo i) { return new Card(h, id); } };
  }
  void start() { try { host.startListening(); } catch (RuntimeException ignored) { } } // a very full widget may be too big for one message; the next update brings it
  void stop() { try { host.stopListening(); } catch (RuntimeException ignored) { } }

  /* ----- where they are: [[id, x, y, width, height], ...] in the page's own units. One that is not named is hidden ----- */
  void place(String json) {
    Set<Integer> seen = new HashSet<>(); float d = getResources().getDisplayMetrics().density;
    try {
      JSONArray l = new JSONArray(json);
      for (int k = 0; k < l.length(); k++) {
        JSONArray r = l.getJSONArray(k); int id = r.getInt(0), w = r.getInt(3), h = r.getInt(4); Card v = on.get(id);
        if (v == null) { AppWidgetProviderInfo i = all.getAppWidgetInfo(id); if (i == null) { boolean mine = false; for (int a : host.getAppWidgetIds()) mine |= a == id; if (!mine) home.js("nexusWidgetGone(" + id + ")"); continue; } v = (Card) host.createView(home, id, i); on.put(id, v); addView(v); }
        seen.add(id); LayoutParams p = new LayoutParams(Math.round(w * d), Math.round(h * d)); p.leftMargin = Math.round(r.getInt(1) * d); p.topMargin = Math.round(r.getInt(2) * d); v.setLayoutParams(p);
        if (v.w != w || v.h != h) { v.w = w; v.h = h; v.updateAppWidgetSize(new Bundle(), w, h, w, h); }
        if (v.getVisibility() != VISIBLE || v.getAlpha() == 0) { v.setVisibility(VISIBLE); v.animate().cancel(); v.setAlpha(0); v.animate().alpha(1).setDuration(160).start(); }
      }
    } catch (JSONException | RuntimeException ignored) { }
    for (Map.Entry<Integer, Card> e : on.entrySet()) if (!seen.contains(e.getKey())) { e.getValue().animate().cancel(); e.getValue().setVisibility(INVISIBLE); }
  }
  void remove(int id) { host.deleteAppWidgetId(id); Card v = on.remove(id); if (v != null) removeView(v); }
  void only(String json) { // what the page does not know any more is given back to Android
    try { Set<Integer> l = new HashSet<>(); JSONArray a = new JSONArray(json); for (int i = 0; i < a.length(); i++) l.add(a.getInt(i)); int w = keep.getInt("asked", 0); for (int id : host.getAppWidgetIds()) if (!l.contains(id) && id != w) remove(id); } catch (JSONException | RuntimeException ignored) { }
  }

  /* ----- adding one: Android asks the user once, then the widget's own app may ask its questions ----- */
  private AppWidgetProviderInfo find(String c) { ComponentName n = ComponentName.unflattenFromString(c == null ? "" : c); for (AppWidgetProviderInfo i : all.getInstalledProviders()) if (i.provider.equals(n)) return i; return null; }
  void add(String c) {
    AppWidgetProviderInfo i = find(c); if (i == null) { home.js("say(P,'This widget is gone')"); return; }
    int id = host.allocateAppWidgetId(); keep.edit().putInt("asked", id).apply();
    if (all.bindAppWidgetIdIfAllowed(id, i.getProfile(), i.provider, null)) { setup(id); return; }
    try { home.startActivityForResult(new Intent(AppWidgetManager.ACTION_APPWIDGET_BIND).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id).putExtra(AppWidgetManager.EXTRA_APPWIDGET_PROVIDER, i.provider).putExtra(AppWidgetManager.EXTRA_APPWIDGET_PROVIDER_PROFILE, i.getProfile()), BIND); } catch (ActivityNotFoundException e) { drop(id); home.js("say(P,'This phone does not allow widgets here')"); }
  }
  private void setup(int id) {
    AppWidgetProviderInfo i = all.getAppWidgetInfo(id); if (i == null) { drop(id); return; }
    int later = AppWidgetProviderInfo.WIDGET_FEATURE_RECONFIGURABLE | AppWidgetProviderInfo.WIDGET_FEATURE_CONFIGURATION_OPTIONAL;
    if (i.configure != null && (i.widgetFeatures & later) != later) try { // Android 14 blocks the widget's own page unless the home screen says that it may open
      Bundle o = Build.VERSION.SDK_INT >= 34 ? ActivityOptions.makeBasic().setPendingIntentBackgroundActivityStartMode(ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED).toBundle() : null;
      host.startAppWidgetConfigureActivityForResult(home, id, 0, SETUP, o); return; } catch (ActivityNotFoundException | SecurityException ignored) { }
    done(id);
  }
  private void done(int id) {
    AppWidgetProviderInfo i = all.getAppWidgetInfo(id); if (i == null) { drop(id); return; } keep.edit().remove("asked").apply(); float d = getResources().getDisplayMetrics().density;
    try { home.js("nexusWidgetAdded(" + new JSONObject().put("id", id).put("n", i.loadLabel(home.getPackageManager())).put("w", Math.round(i.minWidth / d)).put("h", Math.round(i.minHeight / d)) + ")"); } catch (JSONException ignored) { }
  }
  private void drop(int id) { keep.edit().remove("asked").apply(); host.deleteAppWidgetId(id); }
  boolean result(int code, int ok) { if (code != BIND && code != SETUP) return false; int id = keep.getInt("asked", 0); if (id == 0) return true; if (ok != Activity.RESULT_OK) drop(id); else if (code == BIND) setup(id); else done(id); return true; }

  /* ----- the list to choose from, with the pictures the apps bring for it ----- */
  String list() {
    JSONArray l = new JSONArray(); PackageManager m = home.getPackageManager(); float d = getResources().getDisplayMetrics().density; List<AppWidgetProviderInfo> a = all.getInstalledProviders();
    for (AppWidgetProviderInfo i : a) try { if ((i.widgetFeatures & AppWidgetProviderInfo.WIDGET_FEATURE_HIDE_FROM_PICKER) != 0 || (i.widgetCategory & AppWidgetProviderInfo.WIDGET_CATEGORY_HOME_SCREEN) == 0) continue; String p = i.provider.getPackageName(); l.put(new JSONObject().put("c", i.provider.flattenToString()).put("n", i.loadLabel(m)).put("a", String.valueOf(m.getApplicationLabel(m.getApplicationInfo(p, 0)))).put("w", Math.round(i.minWidth / d)).put("h", Math.round(i.minHeight / d))); } catch (JSONException | PackageManager.NameNotFoundException | RuntimeException ignored) { }
    return l.toString();
  }
  byte[] picture(String c) {
    AppWidgetProviderInfo i = find(c); if (i == null) return null; Drawable p = null; try { p = i.loadPreviewImage(home, 0); } catch (RuntimeException ignored) { } if (p == null) try { p = i.loadIcon(home, 0); } catch (RuntimeException ignored) { } if (p == null) return null;
    int w = p.getIntrinsicWidth() > 0 ? p.getIntrinsicWidth() : 200, h = p.getIntrinsicHeight() > 0 ? p.getIntrinsicHeight() : 200; float k = Math.min(1, 480f / Math.max(w, h)); w = Math.max(1, Math.round(w * k)); h = Math.max(1, Math.round(h * k));
    Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888); p.setBounds(0, 0, w, h); p.draw(new Canvas(b)); ByteArrayOutputStream o = new ByteArrayOutputStream(); b.compress(Bitmap.CompressFormat.PNG, 100, o); b.recycle(); return o.toByteArray();
  }

  /** One widget. A tap is the widget's own; a press that stays opens its menu; a swipe goes on to the page below, unless the widget has a list to scroll. */
  private final class Card extends AppWidgetHostView {
    private final int id, slop; int w, h; private float x, y; private boolean held, away, still; private long t; private final Runnable stay;
    Card(Context c, int id) { super(c); this.id = id; slop = ViewConfiguration.get(c).getScaledTouchSlop(); stay = () -> { held = true; quiet(); performHapticFeedback(HapticFeedbackConstants.LONG_PRESS); home.js("nexusWidget(" + id + ")"); }; }
    private void quiet() { MotionEvent c = MotionEvent.obtain(t, android.os.SystemClock.uptimeMillis(), MotionEvent.ACTION_CANCEL, x, y, 0); super.dispatchTouchEvent(c); c.recycle(); }
    @Override public boolean dispatchTouchEvent(MotionEvent e) {
      float ox = getLeft(), oy = getTop();
      switch (e.getActionMasked()) {
        case MotionEvent.ACTION_DOWN: x = e.getX(); y = e.getY(); t = e.getDownTime(); held = away = false; still = true; postDelayed(stay, 480); super.dispatchTouchEvent(e); return true;
        case MotionEvent.ACTION_MOVE: {
          if (held) return true; float dx = e.getX() - x, dy = e.getY() - y;
          if (still && Math.hypot(dx, dy) > slop) { still = false; removeCallbacks(stay); if (!(Math.abs(dy) > Math.abs(dx) && scrolls(this, x, y, dy < 0 ? 1 : -1))) { away = true; quiet(); home.pass(MotionEvent.ACTION_DOWN, t, e.getEventTime(), x + ox, y + oy); } }
          if (away) { home.pass(MotionEvent.ACTION_MOVE, t, e.getEventTime(), e.getX() + ox, e.getY() + oy); return true; } break; }
        case MotionEvent.ACTION_UP: case MotionEvent.ACTION_CANCEL: removeCallbacks(stay); if (held) return true; if (away) { home.pass(e.getActionMasked(), t, e.getEventTime(), e.getX() + ox, e.getY() + oy); return true; } break;
        default: if (held || away) return true;
      }
      super.dispatchTouchEvent(e); return true;
    }
    private boolean scrolls(View v, float x, float y, int way) {
      if ((v instanceof AdapterView || v instanceof ScrollView) && v.canScrollVertically(way)) return true;
      if (v instanceof ViewGroup) { ViewGroup g = (ViewGroup) v; for (int i = 0; i < g.getChildCount(); i++) { View c = g.getChildAt(i); if (c.getVisibility() == VISIBLE && x >= c.getLeft() && x < c.getRight() && y >= c.getTop() && y < c.getBottom() && scrolls(c, x - c.getLeft(), y - c.getTop(), way)) return true; } }
      return false;
    }
    @Override protected void onDetachedFromWindow() { removeCallbacks(stay); super.onDetachedFromWindow(); }
  }
}
