package app.nexus.share;

import android.net.Uri;
import java.io.File;
import java.lang.reflect.Field;
import java.util.*;

/** Sends real files with the real sending code of the app. SendTest <base address> <cookie> <file>... A file name ending in .cancel is cancelled half way. */
public class SendTest {
  public static void main(String[] a) throws Exception {
    android.webkit.CookieManager.cookie = a[1]; Link l = Link.get(new android.content.Context()); l.base = a[0]; l.state = Link.State.ON; Field n = Link.class.getDeclaredField("net"); n.setAccessible(true); n.set(l, new android.net.Network());
    long max[] = {0}; Set<String> seen = Collections.synchronizedSet(new TreeSet<>());
    l.watcher = new Link.Watcher() { public void state(Link.State s, String w) { } public void saved(String i, int p, String e) { } public void file(Link.Job j) { seen.add(j.state); if (j.sent > j.size && j.size > 0) max[0]++; if (j.name.endsWith(".cancel") && j.sent > j.size / 3 && j.live()) new Thread(() -> l.cancel(j.id)).start(); } };
    List<Uri> u = new ArrayList<>(); long size = 0; for (int i = 2; i < a.length; i++) { u.add(new Uri(a[i])); size += new File(a[i]).length(); }
    long t = System.nanoTime(); l.send(u); Thread.sleep(300); while (l.busy() || l.jobs.size() < u.size()) { Thread.sleep(50); if (System.nanoTime() - t > 45e9) { System.out.println("TOO SLOW"); break; } }
    double s = (System.nanoTime() - t) / 1e9; StringBuilder b = new StringBuilder(); for (Link.Job j : l.jobs.values()) b.append(j.state).append(j.why.isEmpty() ? "" : "(" + j.why + ")").append(" ");
    System.out.println(String.format(Locale.ROOT, "RESULT %s| states %s| over 100%%: %d | %.0f MB in %.1f s", b, seen, max[0], size / 1e6, s)); System.exit(0);
  }
}
