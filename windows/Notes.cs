// The notifications Windows holds, from every app. Only read; they stay in Windows until they are dismissed here or there.
using System;
using System.Collections.Generic;
using System.Linq;
using Windows.UI.Notifications;
using Windows.UI.Notifications.Management;

static class Notes {
  static UserNotificationListener l; static readonly Dictionary<uint, object> known = new Dictionary<uint, object>();
  public static List<object> Read() {
    if (l == null) { l = UserNotificationListener.Current; if (Helper.Get(l.RequestAccessAsync(), 4000) != UserNotificationListenerAccessStatus.Allowed) { l = null; return new List<object>(); } }
    var now = Helper.Get(l.GetNotificationsAsync(NotificationKinds.Toast), 1500); foreach (var gone in known.Keys.Where(k => !now.Any(n => n.Id == k)).ToList()) known.Remove(gone);
    return now.OrderByDescending(n => n.CreationTime).Take(12).Select(n => { object o; if (!known.TryGetValue(n.Id, out o)) known[n.Id] = o = Make(n); return o; }).Where(o => o != null).ToList();
  }
  static object Make(UserNotification n) {
    string app = "App", aumid = ""; try { app = n.AppInfo.DisplayInfo.DisplayName; aumid = n.AppInfo.AppUserModelId; } catch (Exception) { }
    var b = n.Notification.Visual.GetBinding(KnownNotificationBindings.ToastGeneric); var t = b == null ? new List<string>() : b.GetTextElements().Select(x => x.Text).Where(x => !string.IsNullOrWhiteSpace(x)).ToList(); if (t.Count == 0) return null;
    return new { id = n.Id.ToString(), app = app, aumid = aumid, title = Cut(t[0], 120), text = Cut(string.Join(" ", t.Skip(1)), 240), at = n.CreationTime.ToUnixTimeMilliseconds() };
  }
  static string Cut(string s, int n) { return s.Length > n ? s.Substring(0, n) : s; }
  public static void Dismiss(uint id) { if (l != null) l.RemoveNotification(id); }
}
