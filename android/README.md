# NEXUS phone app (Android 10 or newer)

One scan joins the laptop's own Wi-Fi and opens the share page. The app moves the files itself, so sending goes on with the screen off.
Next time it joins the same laptop without a scan.

- **Get it:** open the share page in the phone's browser and press **Get it** under "NEXUS app". Android asks once if this browser may install apps.
- **Build:** `node android/build.mjs` makes two files of the same app, see **Notifications** below. It needs Java 17 and the Android build tools 34, in `~/.nexus-tools` or at `JAVA_HOME` and `ANDROID_HOME`. No Gradle, no other libraries.
- **Signing key:** made on the first build in `~/.nexus-android`. It is not in the project. Keep a copy: without it, people must uninstall the app before a new version.
- **Tests:** `node android/test/send.mjs` runs the real sending code against a real server over a line that keeps breaking. `QrTest` reads codes from simulated camera pictures.

`node android/test/near.mjs` runs phone to phone over a breaking line, the NFC code, and the files of a phone against the real laptop server. The Wi-Fi itself, NFC and the questions Android asks need real phones.

## Notifications

Google Play Protect can block an app that is downloaded in a browser, a messaging app or a file manager when it may read notifications ("App blocked to protect your device"). Google says this is on in some countries. So there are two files, with the same key and version:

- `share/ui/nexus.apk` is the one behind **Get it**. It has everything except reading notifications.
- `android/nexus-full.apk` has notifications too. Connect the phone with a USB cable and double-click `android/install-usb.bat`, or run `node android/usb.mjs`. It goes over the first one and keeps its settings. It needs `adb` from Google's [SDK Platform-Tools](https://developer.android.com/tools/releases/platform-tools).
- Update the full app by cable too. An update from the phone page takes the notifications away again.
- For customers, the lasting way is the Play Store, or an [appeal to Play Protect](https://support.google.com/googleplay/android-developer/contact/protectappeals). Google's [rules](https://developers.google.com/android/play-protect/warning-dev-guidance) name home screens as an allowed use when the user agrees first.

## Phone to phone

One phone presses **Receive from a phone** and shows a code. The other scans it, or the two are held back to back (NFC). Both can then send. No laptop, router or internet is used.

- `Host` makes a small Wi-Fi of its own: Wi-Fi Direct on 5 GHz, then any band, then Android's local hotspot. `Serve` answers on it with the same language as `share/server.mjs`, so `Link` and the page work unchanged. The code is good for one phone, and only while sharing is open.
- `Card` makes the phone act like an NFC sticker with that code while it is shown. Phones without NFC use the code.
- Files can also come from the Share button of any app: pick NEXUS Share, then scan or touch.
- Android asks for "Nearby devices", or Location on Android 12 and older, because it wants that before a phone makes a Wi-Fi.

## Files of the phone on the laptop

Off until the user turns on **This phone on the laptop** under Drives. Android then asks for access to all files. `Far` keeps asking the laptop what it wants to see, so the phone opens no door. It lists, shows pictures, sends, saves, makes folders and renames. It never deletes. `Store` decides where files are saved: Download/NEXUS, a folder the user picked, or the folder open on the laptop.

## Home screen

The same app is also a home screen (launcher): open **NEXUS**, press **Use NEXUS**, and Android asks which home app to use. **NEXUS Share** opens file sharing directly.

- Its look is `phone-launcher.html`. The build packs that page into the app, so the design and the real thing are one file. In a browser it stays a design with sample apps.
- `Home` gives the page the real apps, icons, battery, Wi-Fi state, volume, brightness, torch and quiet mode. The page never uses the internet.
- **Clock:** hold it for its design, size, weight, colour and glass. With the user's own photo the clock goes behind the person in it. `person()` in the page finds people with a small model (`person.bin`, see [THIRD-PARTY.md](THIRD-PARTY.md)), `cutOut()` tries by colour for other things, and `sharp()` cleans the edge. All of it runs on the phone. **Choose** lets the user correct it with a finger. When the head is so high that the clock would cover the face, `lower()` moves the photo down and fills the top with its own soft colours.
- **Pages and folders:** hold an app and drag it. On the middle of another app it makes a folder, beside one it takes that place, at the edge of the screen it goes to the next page. Apps can also be dragged from the list of all apps. What does not fit on a small phone goes on to the next page.
- **Widgets:** `Widgets.java` shows the widgets of other apps on top of the page, where the page has left room. Hold the wallpaper to add one, hold a widget to change it, swipe right for the widget page. Android asks the user once before the first one.
- **Island:** `Home.camera()` tells the page where the front camera is. In the middle, the island goes around it; in a corner, it sits beside it; a wide notch stays above it.
- **Lock screen:** the picture follows the theme (switch in Theme). Android draws the lock screen clock and the recent apps screen itself; an app cannot change those.
- `Notes` reads notifications for the island, only after the user allows it in Android. On Android 13 or newer an app that did not come from the Play Store needs one more step first: App info, the three dots, **Allow restricted settings**.
- Hold an app and drag it to another place, or let go for a menu: change it, take it off, or uninstall it. Touch the clock to open the Clock app. Hold an empty place for Theme.
- Android does not let any launcher change the status bar panel, the lock screen (only its picture), Settings, or the inside of other apps. Wi-Fi and Bluetooth open Android's own panel.

The other pages (scan, joining, Send, Receive, Text) take their look from the home screen: `Home` hands it to `Look`, which keeps the colours and a small soft picture of the wallpaper. The page for files is `share/ui/phone.html`; the build packs it into the app, so the app does not wait for a newer laptop version to look right. Phones without the app get the same page from the laptop.

Files: `Main` is the window, `Eye` the camera, `Qr` reads the code, `Link` joins the Wi-Fi and moves files, `Stay` keeps it running with the screen off.
