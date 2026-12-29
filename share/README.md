# NEXUS file share

Send files and text between this computer and a phone. The phone only needs its browser: no app, no account, no internet.

## Start

You need [Node.js](https://nodejs.org) 22 or newer. Nothing else to install.

- **Windows:** double-click `start.bat`. If Windows Firewall asks, allow it on **private** networks
- **Mac:** double-click `start.command`
- **Terminal:** `node share/server.mjs`

The laptop page opens at `http://127.0.0.1:8791`. The full NEXUS desktop, with the same sharing inside, is at `http://127.0.0.1:8791/desktop`.

## Use

1. Put the phone and the laptop on the same Wi-Fi. The router does not need internet
2. Scan the QR code with the phone camera, or open the address shown and type the PIN
3. Check that both screens show the same number, then press **Allow** on the laptop
4. Send files or text from either side

Files from the phone go to `Downloads/NEXUS`. A file with the same name is never replaced.

## If the connection drops

- **Phone to laptop:** keep the page open and it goes on from the last good piece (128 KB to 4 MB, smaller on a weak line). If the page was closed, pick the same file again. Unfinished pieces are kept for 7 days
- **Laptop to phone:** the phone's own download manager resumes it, if that browser supports it

## Safety

- Each start makes a new link and PIN. The PIN changes after 5 wrong tries
- No phone gets in until you press Allow. You can remove a phone at any time
- The laptop page works only on the laptop itself
- Sharing stops after 30 quiet minutes
- **Files are not encrypted on the way.** Use it on Wi-Fi you trust, not in a cafe or airport

## Not done yet

- Laptop making its own Wi-Fi network when there is no router
- Sending whole folders
- Files dropped on the laptop page are copied to a temporary folder first, so a 5 GB file needs 5 GB of free space until it is removed. The real app will read them in place
- Tests on real phones and on Windows

## Tests

`node --test share/test.mjs`
