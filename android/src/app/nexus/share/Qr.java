package app.nexus.share;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** Reads the QR codes share/qr.mjs makes (byte mode, error level M, versions 2 to 6, a Wi-Fi code is never smaller) from a grey camera picture. No Android classes, so it can be tested on a computer. */
public final class Qr {
  private static final int[][] VER = {null, {16, 10, 1}, {28, 16, 1}, {44, 26, 1}, {32, 18, 2}, {43, 24, 2}, {27, 16, 4}}; // data per block, check bytes per block, blocks
  private static final int[] EXP = new int[510], LOG = new int[256];
  static {
    for (int i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x <<= 1; if (x > 255) x ^= 0x11d; }
  }
  private static int mul(int a, int b) { return a == 0 || b == 0 ? 0 : EXP[LOG[a] + LOG[b]]; }

  private final boolean[] dark;
  private final int w, h;

  private Qr(byte[] y, int w, int h, int stride) {
    this.w = w; this.h = h; dark = new boolean[w * h];
    // Dark means darker than its own neighbourhood, so shadows and glare on the screen do not matter
    int[] sum = new int[(w + 1) * (h + 1)];
    for (int r = 0; r < h; r++) for (int c = 0, line = 0; c < w; c++) { line += y[r * stride + c] & 255; sum[(r + 1) * (w + 1) + c + 1] = sum[r * (w + 1) + c + 1] + line; }
    int k = Math.max(12, Math.min(w, h) / 12);
    for (int r = 0; r < h; r++) for (int c = 0; c < w; c++) {
      int a = Math.max(0, r - k), b = Math.min(h, r + k + 1), l = Math.max(0, c - k), e = Math.min(w, c + k + 1);
      long s = (long) sum[b * (w + 1) + e] - sum[a * (w + 1) + e] - sum[b * (w + 1) + l] + sum[a * (w + 1) + l];
      dark[r * w + c] = (y[r * stride + c] & 255) * 100L * (b - a) * (e - l) < s * 92;
    }
  }
  private boolean at(double x, double y) { int c = (int) x, r = (int) y; return c >= 0 && r >= 0 && c < w && r < h && dark[r * w + c]; }

  /** The text in the picture, or null. */
  public static String read(byte[] y, int w, int h, int stride) {
    Qr q = new Qr(y, w, h, stride);
    List<double[]> f = q.corners();
    f.sort((a, b) -> Double.compare(b[3], a[3]));
    if (f.size() > 8) f = f.subList(0, 8);
    List<double[][]> threes = new ArrayList<>();
    List<Double> marks = new ArrayList<>();
    for (int i = 0; i < f.size(); i++) for (int j = i + 1; j < f.size(); j++) for (int k = j + 1; k < f.size(); k++) {
      double[][] t = order(f.get(i), f.get(j), f.get(k));
      double m = badness(t);
      if (m > 1.2) continue;
      int p = 0; while (p < marks.size() && marks.get(p) < m) p++;
      marks.add(p, m); threes.add(p, t);
    }
    for (int i = 0; i < Math.min(6, threes.size()); i++) { String s = q.decode(threes.get(i)); if (s != null) return s; }
    return null;
  }

  /* ----- the three big corner squares ----- */
  private static boolean ratio(int[] n) { // dark light dark light dark = 1 1 3 1 1
    int t = 0; for (int x : n) { if (x == 0) return false; t += x; }
    if (t < 7) return false;
    double m = t / 7.0, v = m * .62;
    return Math.abs(n[0] - m) < v && Math.abs(n[1] - m) < v && Math.abs(n[2] - 3 * m) < 3 * v && Math.abs(n[3] - m) < v && Math.abs(n[4] - m) < v;
  }
  /** Looks for the same pattern through (x, y) in direction (dx, dy). Gives {middle offset, total length} or null. */
  private double[] through(int x, int y, int dx, int dy, int max) {
    int[] n = new int[5]; int a = 0, b = 1;
    if (!at(x, y)) return null;
    while (a <= max && at(x - a * dx, y - a * dy)) a++;
    int a1 = a; while (a - a1 <= max && in(x - a * dx, y - a * dy) && !at(x - a * dx, y - a * dy)) a++;
    n[1] = a - a1; int a2 = a; while (a - a2 <= max && at(x - a * dx, y - a * dy)) a++;
    n[0] = a - a2;
    while (b <= max && at(x + b * dx, y + b * dy)) b++;
    int b1 = b; while (b - b1 <= max && in(x + b * dx, y + b * dy) && !at(x + b * dx, y + b * dy)) b++;
    n[3] = b - b1; int b2 = b; while (b - b2 <= max && at(x + b * dx, y + b * dy)) b++;
    n[4] = b - b2; n[2] = a1 + b1 - 1;
    return ratio(n) ? new double[] {(b1 - a1) / 2.0, n[0] + n[1] + n[2] + n[3] + n[4]} : null;
  }
  private boolean in(int x, int y) { return x >= 0 && y >= 0 && x < w && y < h; }
  private List<double[]> corners() { // {x, y, module size, times seen}
    List<double[]> out = new ArrayList<>();
    for (int r = 1; r < h; r += 2) {
      int[] n = new int[5]; int s = 0;
      for (int c = 0; c <= w; c++) {
        boolean d = c < w && dark[r * w + c];
        if (d == (s % 2 == 0) && c < w) { n[s]++; continue; }
        if (s == 0 && n[0] == 0) continue; // still light before the first dark run
        if (s < 4) { n[++s] = 1; continue; }
        if (ratio(n)) add(out, c - n[4] - n[3] - n[2] / 2, r, n[0] + n[1] + n[2] + n[3] + n[4]);
        n[0] = n[2]; n[1] = n[3]; n[2] = n[4]; n[3] = 1; n[4] = 0; s = 3;
      }
    }
    return out;
  }
  private void add(List<double[]> out, int x, int y, int len) {
    double[] v = through(x, y, 0, 1, len); if (v == null || v[1] > len * 2.2 || v[1] < len / 2.2) return;
    double cy = y + v[0]; double[] z = through(x, (int) cy, 1, 0, len); if (z == null) return;
    double cx = x + z[0], m = (v[1] + z[1]) / 14;
    for (double[] o : out) if (Math.abs(o[0] - cx) < 2.5 * m && Math.abs(o[1] - cy) < 2.5 * m) { // seen before: average
      double k = o[3]; o[0] = (o[0] * k + cx) / (k + 1); o[1] = (o[1] * k + cy) / (k + 1); o[2] = (o[2] * k + m) / (k + 1); o[3]++; return;
    }
    out.add(new double[] {cx, cy, m, 1});
  }
  private static double far(double[] a, double[] b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
  private static double[][] order(double[] a, double[] b, double[] c) { // top left, top right, bottom left
    double ab = far(a, b), bc = far(b, c), ac = far(a, c); double[] t, p, q;
    if (bc >= ab && bc >= ac) { t = a; p = b; q = c; } else if (ac >= ab) { t = b; p = a; q = c; } else { t = c; p = a; q = b; }
    double cross = (p[0] - t[0]) * (q[1] - t[1]) - (p[1] - t[1]) * (q[0] - t[0]);
    return cross > 0 ? new double[][] {t, p, q} : new double[][] {t, q, p};
  }
  private static double badness(double[][] t) {
    double a = far(t[0], t[1]), b = far(t[0], t[2]), c = far(t[1], t[2]), m = (t[0][2] + t[1][2] + t[2][2]) / 3;
    double big = Math.max(t[0][2], Math.max(t[1][2], t[2][2])), small = Math.min(t[0][2], Math.min(t[1][2], t[2][2]));
    if (a < 10 * m || b < 10 * m) return 9;
    return Math.abs(a - b) / Math.max(a, b) + Math.abs(c * c / (a * a + b * b) - 1) + (big / small - 1) * .6;
  }

  /* ----- from the corners to the text ----- */
  private String decode(double[][] t) {
    // Module size measured along the line between the corners. It is the same direction as the distance, so tilt does not matter.
    double guess = (far(t[0], t[1]) + far(t[0], t[2])) / (2 * (t[0][2] + t[1][2] + t[2][2]) / 3) + 7;
    int v0 = (int) Math.round((guess - 17) / 4);
    for (int d : new int[] {0, 1, -1, 2, -2}) {
      int v = v0 + d; if (v < 2 || v > 6) continue;
      String s = tryVersion(t, v); if (s != null) return s;
    }
    return null;
  }
  private String tryVersion(double[][] t, int v) {
    int n = 17 + 4 * v; double far = n - 3.5;
    double px = t[1][0] + t[2][0] - t[0][0], py = t[1][1] + t[2][1] - t[0][1];
    double[][] from = {{3.5, 3.5}, {far, 3.5}, {3.5, far}, {far, far}};
    double[] flat = map(from, new double[][] {t[0], t[1], t[2], {px, py}});
    // (size 1 has no small square, so it is not read)
    // The small square near the fourth corner shows how the picture is tilted
    double q = n - 6.5; double[] at = go(flat, q, q); double m = (t[0][2] + t[1][2] + t[2][2]) / 3;
    double[][] src = {from[0], from[1], from[2], {q, q}};
    List<double[]> tries = new ArrayList<>();
    for (double dy = -5; dy <= 5; dy += .34) for (double dx = -5; dx <= 5; dx += .34) {
      double[] p = {at[0] + dx * m, at[1] + dy * m}, g = map(src, new double[][] {t[0], t[1], t[2], p}); int ok = 0;
      for (int r = -2; r < 3; r++) for (int c = -2; c < 3; c++) { double[] z = go(g, q + c, q + r); if (at(z[0], z[1]) == (Math.max(Math.abs(r), Math.abs(c)) != 1)) ok++; }
      if (ok >= 22) tries.add(new double[] {ok, Math.hypot(dx, dy), p[0], p[1]});
    }
    int best = 0; for (double[] x : tries) best = Math.max(best, (int) x[0]);
    double sx = 0, sy = 0; int k = 0; // the middle of the best fits that lie together
    double[] near = null; for (double[] x : tries) if (x[0] == best && (near == null || x[1] < near[1])) near = x;
    if (near != null) {
      for (double[] x : tries) if (x[0] == best && Math.hypot(x[2] - near[2], x[3] - near[3]) < 1.6 * m) { sx += x[2]; sy += x[3]; k++; }
      String s = grid(map(src, new double[][] {t[0], t[1], t[2], {sx / k, sy / k}}), v); if (s != null) return s;
    }
    return grid(flat, v);
  }
  private static double[] map(double[][] s, double[][] d) { // perspective from four points to four points
    double[][] a = new double[8][9];
    for (int i = 0; i < 4; i++) {
      double x = s[i][0], y = s[i][1], u = d[i][0], v = d[i][1];
      a[i * 2] = new double[] {x, y, 1, 0, 0, 0, -u * x, -u * y, u}; a[i * 2 + 1] = new double[] {0, 0, 0, x, y, 1, -v * x, -v * y, v};
    }
    for (int i = 0; i < 8; i++) {
      int p = i; for (int r = i + 1; r < 8; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r;
      double[] z = a[i]; a[i] = a[p]; a[p] = z; if (Math.abs(a[i][i]) < 1e-12) return new double[8];
      for (int r = 0; r < 8; r++) if (r != i) { double f = a[r][i] / a[i][i]; for (int c = i; c < 9; c++) a[r][c] -= f * a[i][c]; }
    }
    double[] o = new double[8]; for (int i = 0; i < 8; i++) o[i] = a[i][8] / a[i][i]; return o;
  }
  private static double[] go(double[] m, double x, double y) { double k = m[6] * x + m[7] * y + 1; return new double[] {(m[0] * x + m[1] * y + m[2]) / k, (m[3] * x + m[4] * y + m[5]) / k}; }

  private String grid(double[] m, int v) {
    int n = 17 + 4 * v; boolean[][] g = new boolean[n][n];
    for (int r = 0; r < n; r++) for (int c = 0; c < n; c++) { double[] p = go(m, c + .5, r + .5); g[r][c] = at(p[0], p[1]); }
    int even = 0; for (int i = 8; i < n - 8; i++) { if (g[6][i] == (i % 2 == 0)) even++; if (g[i][6] == (i % 2 == 0)) even++; }
    if (even < 2 * (n - 16) * .7) return null; // the dotted lines are not there: wrong version or no code
    for (int k = 0; k < 8; k++) { String s = text(g, v, k); if (s != null) return s; }
    return null;
  }
  private static boolean fixed(int n, int v, int r, int c) {
    return (r < 9 && c < 9) || (r < 9 && c >= n - 8) || (r >= n - 8 && c < 9) || r == 6 || c == 6 || (v > 1 && Math.abs(r - n + 7) < 3 && Math.abs(c - n + 7) < 3);
  }
  private static boolean mask(int k, int r, int c) {
    switch (k) {
      case 0: return (r + c) % 2 == 0; case 1: return r % 2 == 0; case 2: return c % 3 == 0; case 3: return (r + c) % 3 == 0;
      case 4: return (r / 2 + c / 3) % 2 == 0; case 5: return r * c % 2 + r * c % 3 == 0; case 6: return (r * c % 2 + r * c % 3) % 2 == 0; default: return ((r + c) % 2 + r * c % 3) % 2 == 0;
    }
  }
  private static String text(boolean[][] g, int v, int k) {
    int n = g.length, per = VER[v][0], ec = VER[v][1], blocks = VER[v][2], all = (per + ec) * blocks, i = 0; int[] w = new int[all]; boolean up = true;
    for (int c = n - 1; c > 0; c -= 2) {
      if (c == 6) c--;
      for (int j = 0; j < n; j++) { int r = up ? n - 1 - j : j; for (int x = c; x > c - 2; x--) if (!fixed(n, v, r, x)) { if (i < all * 8 && g[r][x] != mask(k, r, x)) w[i / 8] |= 128 >> i % 8; i++; } }
      up = !up;
    }
    int[] data = new int[per * blocks];
    for (int b = 0; b < blocks; b++) {
      int[] one = new int[per + ec];
      for (int j = 0; j < per; j++) one[j] = w[j * blocks + b];
      for (int j = 0; j < ec; j++) one[per + j] = w[per * blocks + j * blocks + b];
      if (!repair(one, ec)) return null;
      System.arraycopy(one, 0, data, b * per, per);
    }
    if (data[0] >> 4 != 4) return null;
    int len = (data[0] & 15) << 4 | data[1] >> 4; if (len > data.length - 2) return null;
    byte[] s = new byte[len]; for (int j = 0; j < len; j++) s[j] = (byte) ((data[j + 1] & 15) << 4 | data[j + 2] >> 4);
    return new String(s, StandardCharsets.UTF_8);
  }
  /** Reed-Solomon: puts right up to half as many bytes as there are check bytes. */
  private static boolean repair(int[] m, int ec) {
    int n = m.length; int[] syn = new int[ec]; boolean ok = true;
    for (int i = 0; i < ec; i++) { int s = 0; for (int x : m) s = mul(s, EXP[i]) ^ x; syn[i] = s; if (s != 0) ok = false; }
    if (ok) return true;
    int[] c = new int[ec + 1], b = new int[ec + 1]; c[0] = b[0] = 1; int l = 0, gap = 1, last = 1;
    for (int i = 0; i < ec; i++) {
      int d = syn[i]; for (int j = 1; j <= l; j++) d ^= mul(c[j], syn[i - j]);
      if (d == 0) { gap++; continue; }
      int[] old = c.clone(); int f = mul(d, EXP[255 - LOG[last]]);
      for (int j = 0; j + gap <= ec; j++) c[j + gap] ^= mul(f, b[j]);
      if (2 * l <= i) { l = i + 1 - l; b = old; last = d; gap = 1; } else gap++;
    }
    if (l > ec / 2) return false;
    int[] omega = new int[ec]; for (int i = 0; i < ec; i++) for (int j = 0; j <= Math.min(i, l); j++) omega[i] ^= mul(c[j], syn[i - j]);
    int found = 0;
    for (int p = 0; p < n; p++) { // position p counted from the end has the locator a^p
      int inv = (255 - p) % 255, s = 0; for (int j = 0; j <= l; j++) s ^= mul(c[j], EXP[inv * j % 255]);
      if (s != 0) continue;
      int top = 0, low = 0;
      for (int j = 0; j < ec; j++) top ^= mul(omega[j], EXP[inv * j % 255]);
      for (int j = 1; j <= l; j += 2) low ^= mul(c[j], EXP[inv * (j - 1) % 255]);
      if (low == 0) return false;
      m[n - 1 - p] ^= mul(EXP[p], mul(top, EXP[255 - LOG[low]])); found++;
    }
    if (found != l) return false;
    for (int i = 0; i < ec; i++) { int s = 0; for (int x : m) s = mul(s, EXP[i]) ^ x; if (s != 0) return false; }
    return true;
  }

  /** Draws a code, the same way as share/qr.mjs. */
  public static boolean[][] make(String text) {
    byte[] in = text.getBytes(StandardCharsets.UTF_8); int v = 2; while (v < 7 && VER[v][0] * VER[v][2] - 2 < in.length) v++; if (v > 6) throw new IllegalArgumentException("too long");
    int per = VER[v][0], ec = VER[v][1], blocks = VER[v][2], cap = per * blocks, n = 17 + 4 * v; int[] d = new int[cap]; d[0] = 0x40 | in.length >> 4; int k = (in.length & 15) << 4;
    for (int i = 0; i < in.length; i++) { d[i + 1] = k | (in[i] & 255) >> 4; k = (in[i] & 15) << 4; } d[in.length + 1] = k; for (int i = in.length + 2, j = 0; i < cap; i++, j++) d[i] = j % 2 == 1 ? 17 : 236;
    int[] gen = {1}; for (int i = 0; i < ec; i++) { int[] g = new int[gen.length + 1]; for (int j = 0; j < gen.length; j++) { g[j] ^= gen[j]; g[j + 1] ^= mul(gen[j], EXP[i]); } gen = g; }
    int[] all = new int[(per + ec) * blocks]; for (int b = 0; b < blocks; b++) { int[] r = Arrays.copyOf(Arrays.copyOfRange(d, b * per, (b + 1) * per), per + ec); for (int i = 0; i < per; i++) { all[i * blocks + b] = d[b * per + i]; int f = r[i]; if (f != 0) for (int j = 0; j < gen.length; j++) r[i + j] ^= mul(gen[j], f); } for (int i = 0; i < ec; i++) all[(per + i) * blocks + b] = r[per + i]; }
    boolean[][] base = new boolean[n][n], set = new boolean[n][n];
    for (int[] o : new int[][] {{0, 0}, {0, n - 7}, {n - 7, 0}}) for (int r = -1; r < 8; r++) for (int c = -1; c < 8; c++) { int y = o[0] + r, x = o[1] + c; if (y < 0 || x < 0 || y >= n || x >= n) continue; int ring = Math.max(Math.abs(r - 3), Math.abs(c - 3)); set[y][x] = true; base[y][x] = ring != 2 && ring != 4; }
    for (int i = 8; i < n - 8; i++) { base[6][i] = base[i][6] = i % 2 == 0; set[6][i] = set[i][6] = true; }
    for (int r = -2; r < 3; r++) for (int c = -2; c < 3; c++) { base[n - 7 + r][n - 7 + c] = Math.max(Math.abs(r), Math.abs(c)) != 1; set[n - 7 + r][n - 7 + c] = true; }
    format(set, 0, true); boolean[][] best = null; int low = Integer.MAX_VALUE;
    for (int mask = 0; mask < 8; mask++) {
      boolean[][] m = new boolean[n][]; for (int r = 0; r < n; r++) m[r] = base[r].clone(); int i = 0; boolean up = true;
      for (int c = n - 1; c > 0; c -= 2) { if (c == 6) c--; for (int j = 0; j < n; j++) { int r = up ? n - 1 - j : j; for (int x = c; x >= c - 1; x--) if (!set[r][x]) { boolean bit = i < all.length * 8 && (all[i / 8] >> (7 - i % 8) & 1) == 1; i++; m[r][x] = bit != flip(mask, r, x); } } up = !up; }
      format(m, mask, false); int p = ugly(m); if (p < low) { low = p; best = m; }
    }
    return best;
  }
  private static boolean flip(int k, int r, int c) { switch (k) { case 0: return (r + c) % 2 == 0; case 1: return r % 2 == 0; case 2: return c % 3 == 0; case 3: return (r + c) % 3 == 0; case 4: return ((r >> 1) + c / 3) % 2 == 0; case 5: return r * c % 2 + r * c % 3 == 0; case 6: return (r * c % 2 + r * c % 3) % 2 == 0; default: return ((r + c) % 2 + r * c % 3) % 2 == 0; } }
  private static void format(boolean[][] m, int mask, boolean all) {
    int n = m.length, rem = mask; for (int i = 0; i < 10; i++) rem = rem << 1 ^ (rem >> 9) * 0x537; int f = (mask << 10 | rem) ^ 0x5412;
    for (int i = 0; i < 15; i++) { boolean b = all || (f >> i & 1) == 1; if (i < 6) m[i][8] = b; else if (i < 8) m[i + 1][8] = b; else m[n - 15 + i][8] = b; if (i < 8) m[8][n - 1 - i] = b; else if (i == 8) m[8][7] = b; else m[8][14 - i] = b; } m[n - 8][8] = true;
  }
  private static int ugly(boolean[][] m) {
    int n = m.length, p = 0, dark = 0;
    for (int w = 0; w < 2; w++) for (int a = 0; a < n; a++) { int run = 1, last = 0; for (int i = 0; i <= n; i++) { boolean b = i < n && (w == 0 ? m[a][i] : m[i][a]); if (i > 0) { if (i < n && b == (w == 0 ? m[a][i - 1] : m[i - 1][a])) run++; else { if (run >= 5) p += run - 2; run = 1; } } if (i < n) { last = (last << 1 | (b ? 1 : 0)) & 0x7ff; if (i >= 10 && (last == 0x5d0 || last == 0x5d)) p += 40; } } }
    for (int r = 0; r < n; r++) for (int c = 0; c < n; c++) { if (m[r][c]) dark++; if (r > 0 && c > 0 && m[r][c] == m[r - 1][c] && m[r][c] == m[r][c - 1] && m[r][c] == m[r - 1][c - 1]) p += 3; }
    return p + (int) (Math.abs(dark * 100.0 / (n * n) - 50) / 5) * 10;
  }

  /** The code one phone shows to another: like a Wi-Fi code, with the door of NEXUS in it. */
  public static String code(String name, String pass, String more) { return "WIFI:T:WPA;S:" + name.replaceAll("([\\\\;,:\"])", "\\\\$1") + ";P:" + pass.replaceAll("([\\\\;,:\"])", "\\\\$1") + ";N:" + more + ";;"; }
  /** Name and password from "WIFI:T:WPA;S:name;P:password;;", or null when it is another kind of code. The third is empty, or what another phone added: port/token/address. */
  public static String[] wifi(String s) {
    if (s == null || !s.startsWith("WIFI:")) return null;
    String name = null, pass = null, more = ""; StringBuilder b = new StringBuilder(); String key = null;
    for (int i = 5; i < s.length(); i++) {
      char c = s.charAt(i);
      if (c == '\\' && i + 1 < s.length()) b.append(s.charAt(++i));
      else if (c == ':' && key == null) { key = b.toString(); b.setLength(0); }
      else if (c == ';') { if ("S".equals(key)) name = b.toString(); else if ("P".equals(key)) pass = b.toString(); else if ("N".equals(key)) more = b.toString(); key = null; b.setLength(0); }
      else b.append(c);
    }
    if (!more.isEmpty() && !more.matches("\\d{2,5}/[\\w-]{22}(/\\d{1,3}(\\.\\d{1,3}){3})?")) return null;
    return name == null || name.isEmpty() || pass == null ? null : new String[] {name, pass, more};
  }
}
