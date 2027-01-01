package app.nexus.share;

import android.nfc.cardemulation.HostApduService;
import android.os.Bundle;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/** While this phone shows its code, it also acts like a small NFC sticker with the same code on it. Another phone that touches it reads the code. Empty at all other times. */
public class Card extends HostApduService {
  static final String TYPE = "application/vnd.nexus.share";
  private static volatile byte[] file; private int open; // 1 = about the sticker, 2 = the code
  private static final byte[] OK = {(byte) 0x90, 0}, NONE = {0x6a, (byte) 0x82}, BAD = {0x6d, 0}, APP = {(byte) 0xd2, 0x76, 0, 0, (byte) 0x85, 1, 1}, ABOUT = {0, 15, 0x20, 0, (byte) 0xf0, 0, (byte) 0xf0, 4, 6, (byte) 0xe1, 4, 4, 0, 0, (byte) 0xff};

  static void give(String code) { file = code == null ? null : note(code); }
  /** One record with our own type, so Android opens NEXUS for it. */
  static byte[] note(String code) {
    byte[] t = TYPE.getBytes(StandardCharsets.US_ASCII), c = code.getBytes(StandardCharsets.UTF_8); int n = 3 + t.length + c.length; if (c.length > 255) return null;
    byte[] b = new byte[n + 2]; b[0] = (byte) (n >> 8); b[1] = (byte) n; b[2] = (byte) 0xd2; b[3] = (byte) t.length; b[4] = (byte) c.length; System.arraycopy(t, 0, b, 5, t.length); System.arraycopy(c, 0, b, 5 + t.length, c.length); return b;
  }
  @Override public byte[] processCommandApdu(byte[] a, Bundle x) { return answer(a); }
  byte[] answer(byte[] a) {
    byte[] f = file; if (f == null) return NONE; if (a == null || a.length < 4 || a[0] != 0) return BAD;
    if (a[1] == (byte) 0xa4) {
      int n = a.length > 4 ? a[4] & 255 : 0; if (a.length < 5 + n) return BAD; byte[] id = Arrays.copyOfRange(a, 5, 5 + n);
      if (a[2] == 4) { open = 0; return Arrays.equals(id, APP) ? OK : NONE; }
      open = n == 2 && id[0] == (byte) 0xe1 ? id[1] == 3 ? 1 : id[1] == 4 ? 2 : 0 : 0; return open == 0 ? NONE : OK;
    }
    if (a[1] == (byte) 0xb0) {
      byte[] b = open == 1 ? ABOUT : open == 2 ? f : null; if (b == null) return NONE; int at = (a[2] & 255) << 8 | a[3] & 255, n = a.length > 4 ? a[4] & 255 : 0; if (n == 0) n = 240; if (at > b.length) return new byte[] {0x6b, 0};
      byte[] r = Arrays.copyOfRange(b, at, Math.min(b.length, at + n)), out = Arrays.copyOf(r, r.length + 2); out[r.length] = (byte) 0x90; out[r.length + 1] = 0; return out;
    }
    return BAD;
  }
  @Override public void onDeactivated(int why) { open = 0; }
}
