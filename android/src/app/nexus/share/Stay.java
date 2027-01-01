package app.nexus.share;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.PowerManager;

/** Keeps the phone awake enough to go on sending with the screen off. Only runs while the laptop is connected. */
public class Stay extends Service {
  private static boolean on; private static Stay self;
  private PowerManager.WakeLock cpu; private WifiManager.WifiLock wifi; private HandlerThread thread; private Handler h; private long idle;

  static void update(Context c) {
    Link l = Link.get(c); boolean want = l.alive() && !l.page.isEmpty();
    if (want && !on) try { c.startForegroundService(new Intent(c, Stay.class)); on = true; } catch (RuntimeException ignored) { } // not allowed from the background: it is tried again on the next change
    else if (!want && self != null) self.stopSelf(); // one that is still starting stops itself in onCreate
  }
  @Override public IBinder onBind(Intent i) { return null; }
  @Override public void onCreate() {
    NotificationManager m = getSystemService(NotificationManager.class); m.createNotificationChannel(new NotificationChannel("link", "Connected", NotificationManager.IMPORTANCE_LOW));
    startForeground(1, note(), ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);
    cpu = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "nexus:send"); cpu.setReferenceCounted(false);
    wifi = getSystemService(WifiManager.class).createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "nexus:send"); wifi.setReferenceCounted(false);
    thread = new HandlerThread("stay"); thread.start(); h = new Handler(thread.getLooper()); idle = System.currentTimeMillis(); h.post(this::tick);
    self = this; Link l = Link.get(this); if (!l.alive() || l.page.isEmpty()) stopSelf();
  }
  private void tick() {
    Link l = Link.get(this); boolean busy = l.busy(); long now = System.currentTimeMillis();
    if (busy) { idle = now; cpu.acquire(60000); if (!wifi.isHeld()) wifi.acquire(); } else { if (cpu.isHeld()) cpu.release(); if (wifi.isHeld()) wifi.release(); }
    l.ping(); getSystemService(NotificationManager.class).notify(1, note());
    if (now - idle > 15 * 60000 && l.watcher == null) { l.leave(); return; } // forgotten in the background
    h.postDelayed(this::tick, busy ? 1500 : 5000);
  }
  private Notification note() {
    Link l = Link.get(this); int p = l.percent(); PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, Main.class), PendingIntent.FLAG_IMMUTABLE);
    Notification.Builder b = new Notification.Builder(this, "link").setSmallIcon(R.drawable.note).setContentTitle(l.state == Link.State.LOST ? "Connection lost. Trying again" : l.peer() ? p >= 0 ? "Sharing with the other phone" : "Connected to the other phone" : p >= 0 ? "Sending to the laptop" : "Connected to the laptop").setContentIntent(open).setOngoing(true).setOnlyAlertOnce(true).setColor(0xff1f5a76);
    if (p >= 0) b.setProgress(100, p, false).setContentText(p + "%"); return b.build();
  }
  @Override public int onStartCommand(Intent i, int f, int id) { return START_NOT_STICKY; }
  @Override public void onDestroy() { on = false; self = null; h.removeCallbacksAndMessages(null); thread.quitSafely(); if (cpu.isHeld()) cpu.release(); if (wifi.isHeld()) wifi.release(); }
}
