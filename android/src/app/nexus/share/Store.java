package app.nexus.share;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.os.Environment;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import java.io.File;
import java.io.IOException;

/** Where files that arrive are saved: Download/NEXUS, a folder the user picked, or a folder the laptop opened. */
final class Store {
  /** One file that is being written. done() makes it visible, drop() takes it away again. */
  static final class Spot {
    final Context c; final Uri uri; private final int kind; final File file;
    Spot(Context c, Uri u, int kind, File f) { this.c = c; uri = u; this.kind = kind; file = f; }
    void done() throws IOException {
      if (kind == 0) { ContentValues v = new ContentValues(); v.put(MediaStore.Downloads.IS_PENDING, 0); c.getContentResolver().update(uri, v, null, null); }
      if (kind == 2) { File to = free(file.getParentFile(), file.getName().substring(7, file.getName().length() - 5)); if (!file.renameTo(to)) throw new IOException(); android.media.MediaScannerConnection.scanFile(c, new String[] {to.getPath()}, null, null); } // shows up in Gallery at once
    }
    void drop() { try { if (kind == 1) DocumentsContract.deleteDocument(c.getContentResolver(), uri); else if (kind == 2) file.delete(); else c.getContentResolver().delete(uri, null, null); } catch (IOException | RuntimeException ignored) { } }
  }
  private static SharedPreferences pref(Context c) { return c.getSharedPreferences("store", Context.MODE_PRIVATE); }
  static String clean(String n) { n = n.replaceAll("[\\x00-\\x1f\\x7f/\\\\:*?\"<>|]", "_").replaceAll("^[.\\s]+|[.\\s]+$", ""); if (n.length() > 120) { int d = n.lastIndexOf('.'); String e = d > 0 && n.length() - d < 12 ? n.substring(d) : ""; n = n.substring(0, 120 - e.length()) + e; } return n.isEmpty() ? "file" : n; }
  static String cleanDir(String d) { StringBuilder b = new StringBuilder(); int n = 0; for (String p : d.split("[/\\\\]")) if (!p.isEmpty() && n++ < 12) b.append(b.length() > 0 ? "/" : "").append(clean(p)); return b.toString(); }
  static File free(File dir, String name) { int d = name.lastIndexOf('.'); String b = d > 0 ? name.substring(0, d) : name, e = d > 0 ? name.substring(d) : ""; File f = new File(dir, name); for (int i = 1; f.exists(); i++) f = new File(dir, b + " (" + i + ")" + e); return f; }

  static String place(Context c) { String u = pref(c).getString("tree", ""); if (u.isEmpty()) return "Download/NEXUS"; String id = DocumentsContract.getTreeDocumentId(Uri.parse(u)); int i = id.indexOf(':'); return i < 0 ? "The folder you picked" : i == id.length() - 1 ? "Phone storage" : id.substring(i + 1); }
  static void pick(Context c, Uri tree) { pref(c).edit().putString("tree", tree.toString()).apply(); }

  static Spot make(Context c, String name, String dir) throws IOException {
    ContentResolver r = c.getContentResolver(); name = clean(name); dir = cleanDir(dir); String t = pref(c).getString("tree", "");
    if (!t.isEmpty()) try {
      Uri tree = Uri.parse(t), at = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
      for (String p : dir.split("/")) if (!p.isEmpty()) { Uri in = child(r, tree, at, p); at = in != null ? in : DocumentsContract.createDocument(r, at, DocumentsContract.Document.MIME_TYPE_DIR, p); }
      Uri u = DocumentsContract.createDocument(r, at, "application/octet-stream", name); if (u != null) return new Spot(c, u, 1, null);
    } catch (IOException | RuntimeException ignored) { } // that folder is gone, like a memory card that was taken out: the usual one is used
    ContentValues v = new ContentValues(); v.put(MediaStore.Downloads.DISPLAY_NAME, name); v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/NEXUS" + (dir.isEmpty() ? "" : "/" + dir)); v.put(MediaStore.Downloads.IS_PENDING, 1);
    Uri u = r.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v); if (u == null) throw new IOException(); return new Spot(c, u, 0, null);
  }
  /** Into a folder the laptop opened. Written next to it under another name first, so a half file never looks finished. */
  static Spot into(Context c, File folder, String name, String dir) throws IOException {
    File d = cleanDir(dir).isEmpty() ? folder : new File(folder, cleanDir(dir)); if (!d.isDirectory() && !d.mkdirs() && !d.isDirectory()) throw new IOException(); // another file may have made it in the same moment
    File f = free(d, ".nexus-" + clean(name) + ".part"); if (!f.createNewFile()) throw new IOException(); return new Spot(c, Uri.fromFile(f), 2, f);
  }
  private static Uri child(ContentResolver r, Uri tree, Uri at, String name) {
    try (Cursor c = r.query(DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getDocumentId(at)), new String[] {DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_MIME_TYPE, DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null)) {
      while (c != null && c.moveToNext()) if (name.equals(c.getString(2)) && DocumentsContract.Document.MIME_TYPE_DIR.equals(c.getString(1))) return DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0));
    } return null;
  }
}
