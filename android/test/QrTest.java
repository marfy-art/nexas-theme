import app.nexus.share.Qr;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;

/** Draws codes from qr.mjs the way a camera sees them: turned, tilted, blurred, noisy, unevenly lit. Then reads them back. */
public class QrTest {
  static int fails = 0;
  public static void main(String[] a) throws Exception {
    List<String> lines = Files.readAllLines(Paths.get(a[0]), StandardCharsets.UTF_8); int part = a.length > 1 ? Integer.parseInt(a[1]) : 0; Random rnd = new Random(7 + part); // several parts can run at the same time
    int total = 0, read = 0; StringBuilder each = new StringBuilder(); long ms = 0, worst = 0;
    for (String l : lines) {
      String[] p = l.split("\t"); String want = new String(Base64.getDecoder().decode(p[0]), StandardCharsets.UTF_8); String[] rows = p[1].split(",");
      int was = read; for (int k = 0; k < 9; k++) {
        byte[] y = shot(rows, 1280, 720, rnd, k); long t = System.nanoTime(); String got = Qr.read(y, 1280, 720, 1280); long d = (System.nanoTime() - t) / 1000000; ms += d; worst = Math.max(worst, d); total++;
        if (want.equals(got)) read++; else if (got != null) { fails++; System.out.println("WRONG text: " + got); }
      }
      each.append(" v" + (rows.length - 17) / 4 + ":" + (read - was));
    }
    System.out.println("read " + read + " of " + total + ", average " + ms / total + " ms, slowest " + worst + " ms, of 9 each:" + each);
    if (read < total * .97) fails++;
    byte[] none = new byte[1280 * 720]; rnd.nextBytes(none); check(Qr.read(none, 1280, 720, 1280) == null, "noise is not a code"); check(Qr.read(new byte[1280 * 720], 1280, 720, 1280) == null, "black is not a code");
    check(Arrays.equals(Qr.wifi("WIFI:T:WPA;S:Test\\; Wi-Fi;P:secret\\:12;;"), new String[] {"Test; Wi-Fi", "secret:12", ""}), "Wi-Fi text");
    String two = Qr.code("DIRECT-ab;NEXUS", "k7:ab\\cdefgh23", "8790/abcdefghijklmnopqrstuv/192.168.49.1"); check(Arrays.equals(Qr.wifi(two), new String[] {"DIRECT-ab;NEXUS", "k7:ab\\cdefgh23", "8790/abcdefghijklmnopqrstuv/192.168.49.1"}), "code of a phone"); check(Qr.wifi("WIFI:S:a;P:b;N:80/evil;;") == null, "a broken code of a phone is refused");
    for (String l : lines) { String[] p = l.split("\t"), w = p[1].split(","); if (w.length < 25) continue; StringBuilder b = new StringBuilder(); for (boolean[] r : Qr.make(new String(Base64.getDecoder().decode(p[0]), StandardCharsets.UTF_8))) { if (b.length() > 0) b.append(','); for (boolean x : r) b.append(x ? 1 : 0); } check(b.toString().equals(p[1]), "drawn like qr.mjs, size " + w.length); } check(Qr.wifi("http://x") == null, "web address is not Wi-Fi");
    System.out.println(fails == 0 ? "ALL OK" : fails + " FAILED"); System.exit(fails == 0 ? 0 : 1);
  }
  static void check(boolean ok, String what) { if (!ok) { fails++; System.out.println("FAILED: " + what); } }
  static byte[] shot(String[] rows, int w, int h, Random r, int k) {
    int n = rows.length + 8; double turn = r.nextDouble() * Math.PI * 2, size = 260 + r.nextDouble() * 330, tx = (r.nextDouble() - .5) * .5, ty = (r.nextDouble() - .5) * .5; // up to about 25 degrees of tilt
    double cx = w / 2 + (r.nextDouble() - .5) * 200, cy = h / 2 + (r.nextDouble() - .5) * 40, light = 120 + r.nextDouble() * 120, slope = (r.nextDouble() - .5) * .5, noise = r.nextDouble() * 14; double[] img = new double[w * h];
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
      double s = 0;
      for (int q = 0; q < 4; q++) { // inverse of the tilt
        double u = (x + (q & 1) * .5 - cx) / size, v = (y + (q >> 1) * .5 - cy) / size, z = 1 / (1 - tx * u - ty * v); u *= z; v *= z;
        double a = u * Math.cos(turn) + v * Math.sin(turn), b = -u * Math.sin(turn) + v * Math.cos(turn); int c = (int) Math.floor((a + .5) * n), d = (int) Math.floor((b + .5) * n);
        boolean in = c >= 0 && d >= 0 && c < n && d < n, on = in && c > 3 && d > 3 && c < n - 4 && d < n - 4 && rows[d - 4].charAt(c - 4) == '1'; s += in ? (on ? .12 : 1) : .45 + .1 * Math.sin(x * .05 + y * .03);
      }
      img[y * w + x] = s / 4 * light * (1 + slope * (x - w / 2.0) / w);
    }
    int blur = k % 3; byte[] out = new byte[w * h];
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { double s = 0; int c = 0; for (int j = -blur; j <= blur; j++) for (int i = -blur; i <= blur; i++) { int yy = y + j, xx = x + i; if (yy >= 0 && xx >= 0 && yy < h && xx < w) { s += img[yy * w + xx]; c++; } } out[y * w + x] = (byte) Math.max(0, Math.min(255, s / c + r.nextGaussian() * noise)); }
    return out;
  }
}
