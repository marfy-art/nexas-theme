# NEXUS file share

Send files and text between this computer and a phone. The phone only needs its browser: no app, no account, no internet.

## Start

You need [Node.js](https://nodejs.org) 22 or newer. Nothing else to install.

- **Windows:** double-click `start.bat`. If Windows Firewall asks, allow it on **private** networks
- **Mac:** double-click `start.command`
- **Terminal:** `node share/server.mjs`

The NEXUS desktop opens at `http://127.0.0.1:8791/desktop` with the Share window ready. A plain page without the desktop is at `http://127.0.0.1:8791/simple`.

## Use

0. **Windows:** press **Allow** once if NEXUS may turn on the laptop's own Wi-Fi together with sharing. Then there is one QR: the phone joins the laptop, and shows a "Sign in to Wi-Fi" message, the way a hotel Wi-Fi does. Tapping it opens NEXUS. Some phones open it without the tap, but Android decides that, not NEXUS. If there is no message, turn off mobile data and scan the code that then shows on the laptop. The router is only the spare way. NEXUS uses the hotspot name and password already set in Windows, sets it to 5 GHz while sharing and puts the old band back afterwards. If the app is closed by force the hotspot can stay on; Windows turns it off after a few minutes without a phone
1. Otherwise put the phone and the laptop on the same Wi-Fi. The router does not need internet
2. Scan the QR code with the phone camera, or open the address shown and type the PIN
3. Check that both screens show the same number, then press **Allow** on the laptop
4. Send files or text from either side

Files from the phone go to `Downloads/NEXUS`. Press **Change** in the Share window to pick another folder; it is remembered in `.nexus-share.json` in your home folder. A file with the same name is never replaced.

## Speed and screen

- The phone sends pieces over 3 lines at once. The real limit is the Wi-Fi: use 5 GHz on both devices, stay near the router, or connect the laptop to the router by cable
- The page keeps the phone screen on while it sends. Pressing the power button or leaving the page can still pause it; it goes on when you come back

## If the connection drops

- **Phone to laptop:** keep the page open and it goes on from the last good piece (128 KB to 4 MB, smaller on a weak line). If the page was closed, pick the same file again. Unfinished pieces are kept for 7 days
- **Laptop to phone:** the phone's own download manager resumes it, if that browser supports it

## Safety

- Each start makes a new link and PIN. The PIN changes after 5 wrong tries
- No phone gets in until you press Allow. You can remove a phone at any time
- **The drives:** a phone sees C, D, E only after a second Allow on the laptop, and only when the line is locked (code scanned, or the laptop's own Wi-Fi). It can look, take and put files. It cannot change or delete them. Settings of one connection are gone when sharing stops
- The laptop page works only on the laptop itself
- Sharing stops after 30 quiet minutes
- **Encrypted when you scan the code.** On the laptop's own Wi-Fi the Wi-Fi password does it. Through a router the code carries a key, and files, names and texts are locked with it (ChaCha20-Poly1305)
- **Not encrypted:** connecting with the PIN through a router. The page itself also comes over plain http, so someone who controls the router could change it. Do not use the router way in a cafe or airport

## Not done yet

- The laptop's own Wi-Fi is not tested yet when the laptop itself has no connection at all
- Sending whole folders
- Files dropped on the laptop page are copied to a temporary folder first, so a 5 GB file needs 5 GB of free space until it is removed. The real app will read them in place
- Tests on real phones and on Windows

## Tests

`node --test share/test.mjs`

## Phone app

The web page needs one scan and one tap. The Android app needs only the scan and goes on with the screen off. See [android/README.md](../android/README.md).

## Whole folders

From the phone, **Send a whole folder** keeps the folders inside it. From the laptop, a dropped folder arrives on the phone as one .zip.
