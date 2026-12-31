# NEXUS phone app (Android 10 or newer)

One scan joins the laptop's own Wi-Fi and opens the share page. The app moves the files itself, so sending goes on with the screen off.
Next time it joins the same laptop without a scan.

- **Get it:** open the share page in the phone's browser and press **Get it** under "NEXUS app". Android asks once if this browser may install apps.
- **Build:** `node android/build.mjs` makes `share/ui/nexus.apk`. It needs Java 17 and the Android build tools 34, in `~/.nexus-tools` or at `JAVA_HOME` and `ANDROID_HOME`. No Gradle, no other libraries.
- **Signing key:** made on the first build in `~/.nexus-android`. It is not in the project. Keep a copy: without it, people must uninstall the app before a new version.
- **Tests:** `node android/test/send.mjs` runs the real sending code against a real server over a line that keeps breaking. `QrTest` reads codes from simulated camera pictures.

## Home screen

The same app is also a home screen (launcher): open **NEXUS**, press **Use NEXUS**, and Android asks which home app to use. **NEXUS Share** opens file sharing directly.

- Its look is `phone-launcher.html`. The build packs that page into the app, so the design and the real thing are one file. In a browser it stays a design with sample apps.
- `Home` gives the page the real apps, icons, battery, Wi-Fi state, volume, brightness, torch and quiet mode. The page never uses the internet.
- `Notes` reads notifications for the island, only after the user allows it in Android. On Android 13 or newer an app that did not come from the Play Store needs one more step first: App info, the three dots, **Allow restricted settings**.
- Hold an app to move it, change it, take it off, or uninstall it. Hold an empty place for Theme.
- Android does not let any launcher change the status bar panel, the lock screen (only its picture), Settings, or the inside of other apps. Wi-Fi and Bluetooth open Android's own panel.

The other pages (scan, joining, Send, From laptop, Text) take their look from the home screen: `Home` hands it to `Look`, which keeps the colours and a small soft picture of the wallpaper. The page for files is `share/ui/phone.html`; the build packs it into the app, so the app does not wait for a newer laptop version to look right. Phones without the app get the same page from the laptop.

Files: `Main` is the window, `Eye` the camera, `Qr` reads the code, `Link` joins the Wi-Fi and moves files, `Stay` keeps it running with the screen off.
