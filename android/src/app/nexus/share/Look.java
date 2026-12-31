package app.nexus.share;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.util.Base64;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The look chosen on the home screen, kept for the other windows of the app: colours, light or dark, and a small soft picture of the wallpaper. */
final class Look {
  final String json; final boolean dark; final int[] c = {0xff8fb8c9, 0xffc3d39c, 0xffe2b6c6, 0xff4a87a6, 0xff2f6a88}; final Bitmap wall; final long age;

  Look(Context x) {
    File j = new File(x.getFilesDir(), "look.json"), p = new File(x.getFilesDir(), "look.jpg"); String s = "{}"; boolean d = true; age = j.lastModified();
    try {
      if (j.exists()) { String t = new String(Files.readAllBytes(j.toPath()), StandardCharsets.UTF_8); JSONObject o = new JSONObject(t); d = !"normal".equals(o.optString("mode")); JSONArray a = o.optJSONArray("c"); if (a != null) for (int i = 0; i < c.length && i < a.length(); i++) c[i] = Color.parseColor(a.getString(i)); s = t; }
    } catch (IOException | JSONException | IllegalArgumentException ignored) { }
    json = s; dark = d; wall = p.exists() ? BitmapFactory.decodeFile(p.getPath()) : null;
  }
  static long age(Context x) { return new File(x.getFilesDir(), "look.json").lastModified(); }
  static void keep(Context x, String json, String jpeg) throws IOException {
    put(x, "look.jpg", Base64.decode(jpeg.substring(jpeg.indexOf(',') + 1), Base64.DEFAULT)); put(x, "look.json", json.getBytes(StandardCharsets.UTF_8));
  }
  private static void put(Context x, String n, byte[] b) throws IOException { File t = new File(x.getFilesDir(), n + ".tmp"); try (FileOutputStream o = new FileOutputStream(t)) { o.write(b); } if (!t.renameTo(new File(x.getFilesDir(), n))) throw new IOException(n); }

  int ink() { return dark ? Color.WHITE : 0xff1f2427; }
  int soft() { return dark ? 0xd9ffffff : 0xcc1f2427; }
  int on() { return dark ? Color.WHITE : c[4]; }
  int onInk() { return dark ? 0xff1f2f38 : Color.WHITE; }
  int pane() { return dark ? 0x24ffffff : 0x99ffffff; }
  int rim() { return dark ? 0x59ffffff : 0xffffffff; }
  static int mix(int a, int b, float t) { return Color.rgb((int) (Color.red(a) + (Color.red(b) - Color.red(a)) * t), (int) (Color.green(a) + (Color.green(b) - Color.green(a)) * t), (int) (Color.blue(a) + (Color.blue(b) - Color.blue(a)) * t)); }
  GradientDrawable plain() { int k = dark ? 0xff11181c : Color.WHITE; float t = dark ? .6f : .55f; return new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[] {mix(c[2], k, t), mix(c[0], k, t), mix(c[3], k, t)}); } // before the home screen was ever opened
}
