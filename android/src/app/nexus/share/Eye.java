package app.nexus.share;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.ImageFormat;
import android.graphics.SurfaceTexture;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.media.Image;
import android.media.ImageReader;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.util.Size;
import android.view.Surface;
import android.view.TextureView;
import java.nio.ByteBuffer;
import java.util.Arrays;

/** Camera picture that calls back with the name and password when it sees the laptop's code. */
@SuppressLint({"ViewConstructor", "MissingPermission"})
final class Eye extends TextureView implements TextureView.SurfaceTextureListener {
  interface Seen { void code(String[] wifi); void other(); void broken(); }
  private final Seen seen; private final Handler ui = new Handler(Looper.getMainLooper());
  private HandlerThread thread; private Handler h; private CameraDevice cam; private ImageReader reader; private Size size = new Size(1280, 720); private byte[] grey; private boolean found, wanted;

  Eye(Context c, Seen s) { super(c); seen = s; setSurfaceTextureListener(this); }
  void start() { wanted = true; found = false; if (isAvailable()) open(); }
  void stop() { wanted = false; if (cam != null) cam.close(); cam = null; if (reader != null) reader.close(); reader = null; if (thread != null) thread.quitSafely(); thread = null; }
  @Override public void onSurfaceTextureAvailable(SurfaceTexture t, int w, int h) { if (wanted) open(); }
  @Override public void onSurfaceTextureSizeChanged(SurfaceTexture t, int w, int h) { }
  @Override public boolean onSurfaceTextureDestroyed(SurfaceTexture t) { stop(); return true; }
  @Override public void onSurfaceTextureUpdated(SurfaceTexture t) { }

  private void open() {
    if (thread != null) return;
    thread = new HandlerThread("eye"); thread.start(); h = new Handler(thread.getLooper());
    CameraManager m = getContext().getSystemService(CameraManager.class);
    try {
      String back = null; for (String id : m.getCameraIdList()) { Integer f = m.getCameraCharacteristics(id).get(CameraCharacteristics.LENS_FACING); if (f != null && f == CameraCharacteristics.LENS_FACING_BACK) { back = id; break; } }
      if (back == null) { seen.broken(); return; }
      StreamConfigurationMap map = m.getCameraCharacteristics(back).get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP); int best = Integer.MAX_VALUE;
      for (Size s : map.getOutputSizes(ImageFormat.YUV_420_888)) { if (Math.abs(s.getWidth() * 9 - s.getHeight() * 16) > 40 || !Arrays.asList(map.getOutputSizes(SurfaceTexture.class)).contains(s)) continue; int d = Math.abs(s.getWidth() - 1280); if (d < best) { best = d; size = s; } }
      reader = ImageReader.newInstance(size.getWidth(), size.getHeight(), ImageFormat.YUV_420_888, 2); reader.setOnImageAvailableListener(this::look, h);
      m.openCamera(back, new CameraDevice.StateCallback() {
        @Override public void onOpened(CameraDevice c) { if (!wanted) { c.close(); return; } cam = c; preview(); }
        @Override public void onDisconnected(CameraDevice c) { c.close(); }
        @Override public void onError(CameraDevice c, int e) { c.close(); seen.broken(); }
      }, ui);
    } catch (CameraAccessException | RuntimeException e) { seen.broken(); }
  }
  private void preview() {
    try {
      SurfaceTexture t = getSurfaceTexture(); if (t == null || reader == null) return; t.setDefaultBufferSize(size.getWidth(), size.getHeight()); Surface s = new Surface(t), r = reader.getSurface(); final CameraDevice c = cam;
      CaptureRequest.Builder b = c.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW); b.addTarget(s); b.addTarget(r); b.set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE);
      c.createCaptureSession(Arrays.asList(s, r), new CameraCaptureSession.StateCallback() {
        @Override public void onConfigured(CameraCaptureSession x) { try { if (cam == c) x.setRepeatingRequest(b.build(), null, h); } catch (CameraAccessException | IllegalStateException ignored) { } }
        @Override public void onConfigureFailed(CameraCaptureSession x) { seen.broken(); }
      }, ui);
    } catch (CameraAccessException | RuntimeException e) { seen.broken(); }
  }
  private void look(ImageReader r) {
    try (Image i = r.acquireLatestImage()) {
      if (i == null || found) return;
      Image.Plane p = i.getPlanes()[0]; ByteBuffer b = p.getBuffer(); int n = b.remaining(), stride = p.getRowStride(); if (n < stride * (i.getHeight() - 1) + i.getWidth()) return;
      if (grey == null || grey.length < n) grey = new byte[n]; b.get(grey, 0, n);
      String s = Qr.read(grey, i.getWidth(), i.getHeight(), stride); if (s == null) return;
      String[] w = Qr.wifi(s); if (w != null) { found = true; ui.post(() -> { if (wanted) seen.code(w); }); } else ui.post(seen::other);
    } catch (IllegalStateException ignored) { }
  }
}
