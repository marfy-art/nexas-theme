# NEXUS phone app (Android 10 or newer)

One scan joins the laptop's own Wi-Fi and opens the share page. The app moves the files itself, so sending goes on with the screen off.
Next time it joins the same laptop without a scan.

- **Get it:** open the share page in the phone's browser and press **Get it** under "NEXUS app". Android asks once if this browser may install apps.
- **Build:** `node android/build.mjs` makes `share/ui/nexus.apk`. It needs Java 17 and the Android build tools 34, in `~/.nexus-tools` or at `JAVA_HOME` and `ANDROID_HOME`. No Gradle, no other libraries.
- **Signing key:** made on the first build in `~/.nexus-android`. It is not in the project. Keep a copy: without it, people must uninstall the app before a new version.
- **Tests:** `node android/test/send.mjs` runs the real sending code against a real server over a line that keeps breaking. `QrTest` reads codes from simulated camera pictures.

Files: `Main` is the window, `Eye` the camera, `Qr` reads the code, `Link` joins the Wi-Fi and moves files, `Stay` keeps it running with the screen off.
