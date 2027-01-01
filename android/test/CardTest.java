package app.nexus.share;

import java.nio.charset.StandardCharsets;
import java.util.*;

/** Reads the "sticker" the way another Android phone does. */
public class CardTest {
  static byte[] hex(String s) { s = s.replace(" ", ""); byte[] b = new byte[s.length() / 2]; for (int i = 0; i < b.length; i++) b[i] = (byte) Integer.parseInt(s.substring(i * 2, i * 2 + 2), 16); return b; }
  static boolean ok(byte[] r) { return r.length > 1 && r[r.length - 2] == (byte) 0x90 && r[r.length - 1] == 0; }
  static void need(boolean b, String w) { if (!b) { System.out.println("FAILED  card: " + w); System.exit(1); } }
  public static void main(String[] a) {
    Card c = new Card(); byte[] app = hex("00A4040007D276000085010100"); need(!ok(c.answer(app)), "empty while no code is shown");
    String code = Qr.code("DIRECT-ab-NEXUS", "abcdefghjkmn", "8790/abcdefghijklmnopqrstuv/192.168.49.1"); Card.give(code);
    need(ok(c.answer(app)), "app"); need(ok(c.answer(hex("00A4000C02E103"))), "about"); byte[] cc = c.answer(hex("00B000000F")); need(ok(cc) && cc.length == 17 && cc[7] == 4 && cc[9] == (byte) 0xe1 && cc[10] == 4, "about text");
    need(ok(c.answer(hex("00A4000C02E104"))), "file"); byte[] n = c.answer(hex("00B0000002")); int len = (n[0] & 255) << 8 | n[1] & 255; byte[] m = new byte[len]; for (int at = 0; at < len;) { int k = Math.min(59, len - at); byte[] r = c.answer(new byte[] {0, (byte) 0xb0, 0, (byte) (at + 2), (byte) k}); need(ok(r) && r.length == k + 2, "part"); System.arraycopy(r, 0, m, at, k); at += k; }
    int t = m[1] & 255; need((m[0] & 255) == 0xd2 && new String(m, 3, t, StandardCharsets.US_ASCII).equals(Card.TYPE) && (m[2] & 255) == len - 3 - t && new String(m, 3 + t, len - 3 - t, StandardCharsets.UTF_8).equals(code), "code");
    need(!ok(c.answer(hex("00D6000001AA"))) && !ok(c.answer(new byte[] {0})), "nothing can be written"); Card.give(null); need(!ok(c.answer(hex("00B0000002"))), "gone when closed"); System.out.println("ok      NFC: the code is read by touch, and only while it is shown");
  }
}
