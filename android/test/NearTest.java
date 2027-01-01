package app.nexus.share;

import android.net.Uri;
import java.io.*;
import java.lang.reflect.Field;
import java.nio.channels.FileChannel;
import java.nio.file.*;
import java.util.*;

/** NearTest serve <folder> : the phone that shows its code. NearTest join <base> <cookie> <offered id:name>... -- <file>... : the phone that reads it. NearTest far <base> <cookie> : shows its files to the laptop until the input is closed. */
public class NearTest {
  static Link link(String base, String cookie) throws Exception { android.webkit.CookieManager.cookie = cookie; Link l = Link.get(new android.content.Context()); l.base = base; l.state = Link.State.ON; Field n = Link.class.getDeclaredField("net"); n.setAccessible(true); n.set(l, new android.net.Network()); return l; }
  public static void main(String[] a) throws Exception {
    if (a[0].equals("serve")) {
      File dir = new File(a[1]); dir.mkdirs(); Serve[] s = {null};
      s[0] = new Serve(new Serve.Box() {
        public Serve.Slot make(String name, String d, long size) throws IOException {
          File at = d.isEmpty() ? dir : new File(dir, d); at.mkdirs(); File f = Store.free(at, name); RandomAccessFile r = new RandomAccessFile(f, "rw");
          return new Serve.Slot() { public FileChannel channel() { return r.getChannel(); } public String done() throws IOException { r.close(); return f.getName(); } public void drop() { try { r.close(); } catch (IOException e) { } f.delete(); } };
        }
        public FileChannel open(String id) throws IOException { return new FileInputStream(new File(dir, "offer-" + id)).getChannel(); }
        public void changed() { }
      }, "Phone \"one\"");
      int port = s[0].start(0); System.out.println("PORT " + port + " " + s[0].token); BufferedReader in = new BufferedReader(new InputStreamReader(System.in));
      for (String l; (l = in.readLine()) != null;) { String[] w = l.split(" "); if (w[0].equals("offer")) s[0].offer(new Serve.Out(w[1], w[2], new File(dir, "offer-" + w[1]).length(), "")); if (w[0].equals("drop")) s[0].forget(w[1]); if (w[0].equals("say")) s[0].text("hello & <b>"); if (w[0].equals("stop")) break; System.out.println("DID " + l); }
      StringBuilder b = new StringBuilder("END"); for (Serve.In i : s[0].ins.values()) b.append(' ').append(i.name).append('=').append(i.state); for (Serve.Out o : s[0].list()) b.append(' ').append(o.name).append('=').append(o.state); for (String[] t : s[0].texts) b.append(' ').append(t[1]).append('=').append(t[2]); System.out.println(b); s[0].stop(); System.exit(0);
    }
    Link l = link(a[1], a[2]);
    if (a[0].equals("far")) { Far.want(l.app, true); l.ready(); System.out.println("FAR"); while (System.in.read() >= 0) { } l.far.stop(); Thread.sleep(300); System.exit(0); }
    Map<String, String> saved = new TreeMap<>(); List<Uri> u = new ArrayList<>(); int i = 3, want = 0; l.watcher = new Link.Watcher() { public void state(Link.State s, String w) { } public void file(Link.Job j) { } public void saved(String id, int p, String e) { synchronized (saved) { saved.put(id, p + e); } } };
    for (; !a[i].equals("--"); i++) { String[] w = a[i].split(":"); l.take(w[0], w[1], ""); l.take(w[0], w[1], ""); want++; } for (i++; i < a.length; i++) u.add(new Uri(a[i])); if (!u.isEmpty()) l.send(u);
    long t = System.currentTimeMillis(); Thread.sleep(300); while ((l.busy() || l.jobs.size() < u.size()) && System.currentTimeMillis() - t < 40000) Thread.sleep(40);
    StringBuilder b = new StringBuilder("RESULT " + (System.currentTimeMillis() - t) + " ms " + saved); for (Link.Job j : l.jobs.values()) b.append(' ').append(j.name).append('=').append(j.state).append(j.why); System.out.println(b); System.exit(0);
  }
}
