package app.nexus.share;

import android.app.ActivityOptions;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.util.Arrays;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The notifications of all apps, for the island. Only after the user allows it in Android. Nothing is kept or sent anywhere. */
public class Notes extends NotificationListenerService {
  private static volatile Notes self;
  /** Only the full app has this part. The one from the phone page is built without it, see build.mjs. */
  static boolean has(Context c) { try { c.getPackageManager().getServiceInfo(new ComponentName(c, Notes.class), 0); return true; } catch (android.content.pm.PackageManager.NameNotFoundException e) { return false; } }
  static boolean on(Context c) { return has(c) && c.getSystemService(NotificationManager.class).isNotificationListenerAccessGranted(new ComponentName(c, Notes.class)); }
  @Override public void onListenerConnected() { self = this; change(null); }
  @Override public void onListenerDisconnected() { self = null; change(null); }
  @Override public void onDestroy() { self = null; super.onDestroy(); }
  @Override public void onNotificationPosted(StatusBarNotification n) { boolean loud = false; if (use(this, n)) { Ranking r = new Ranking(); loud = getCurrentRanking().getRanking(n.getKey(), r) && r.getImportance() >= NotificationManager.IMPORTANCE_DEFAULT && r.matchesInterruptionFilter() && (n.getNotification().flags & Notification.FLAG_ONLY_ALERT_ONCE) == 0; } change(loud ? n.getKey() : null); }
  @Override public void onNotificationRemoved(StatusBarNotification n) { change(null); }
  private static void change(String fresh) { Home h = Home.open; if (h != null) h.runOnUiThread(() -> h.notes(fresh)); }
  private static boolean use(Context c, StatusBarNotification n) { return n.isClearable() && (n.getNotification().flags & Notification.FLAG_GROUP_SUMMARY) == 0 && !n.getPackageName().equals(c.getPackageName()) && n.getNotification().extras.getCharSequence(Notification.EXTRA_TITLE) != null; }
  static String list(Context c) {
    JSONArray o = new JSONArray(); Notes s = self;
    if (s != null) try {
      StatusBarNotification[] l = s.getActiveNotifications(); if (l != null) { Arrays.sort(l, (a, b) -> Long.compare(b.getPostTime(), a.getPostTime()));
        for (StatusBarNotification n : l) if (use(c, n)) { Bundle e = n.getNotification().extras; CharSequence t = e.getCharSequence(Notification.EXTRA_TEXT); o.put(new JSONObject().put("key", n.getKey()).put("p", n.getPackageName()).put("t", String.valueOf(e.getCharSequence(Notification.EXTRA_TITLE))).put("s", t == null ? "" : t.toString()).put("at", n.getPostTime())); if (o.length() >= 40) break; } }
    } catch (JSONException | RuntimeException ignored) { }
    return o.toString();
  }
  static void drop(String key) { Notes s = self; if (s == null) return; if (key == null) s.cancelAllNotifications(); else s.cancelNotification(key); }
  static void show(Home h, String key) {
    Notes s = self; if (s == null) return; StatusBarNotification[] l = s.getActiveNotifications(new String[] {key}); if (l == null || l.length == 0) return;
    Notification n = l[0].getNotification(); if (n.contentIntent == null) return;
    try {
      Bundle b = null; if (Build.VERSION.SDK_INT >= 34) b = ActivityOptions.makeBasic().setPendingIntentBackgroundActivityStartMode(ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED).toBundle();
      h.startIntentSender(n.contentIntent.getIntentSender(), null, 0, 0, 0, b); if ((n.flags & Notification.FLAG_AUTO_CANCEL) != 0) s.cancelNotification(key);
    } catch (android.content.IntentSender.SendIntentException ignored) { }
  }
}
