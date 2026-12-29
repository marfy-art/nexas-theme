# nexas-theme

NEXUS is a glass desktop theme for Windows 11. This repo holds two things:

- `index.html`: a clickable prototype that shows how the desktop will look and work
- [`share/`](share/README.md): working file sharing between a computer and a phone browser

## Try the prototype

Open `index.html` in Chrome or Edge. The bent glass edges need one of these two browsers. Fonts load from Google Fonts, so the first run needs internet.

Everything in the prototype is simulated. It does not change your files, Wi-Fi, sound or any other setting on your computer.

## What the prototype shows

- **Island:** music, open apps, notifications, transfers and quick controls in one bar you can drag
- **Apps and search:** all apps, files and settings, plus quick sums. Press `/` to open it
- **Windows:** move, resize, snap, minimise and see all open windows
- **One click open:** folders that open a set of apps together
- **Share with phone:** the full flow, from QR code to transfer, with demo data
- **Look:** Dark, Normal and Auto mode, 9 clocks, colour themes, size options, and image, GIF or video wallpaper
- **Colours from wallpaper:** badges, clock hands and switches take their colour from the picture

## Still to build

The real Windows app has not been started. It needs:

1. Tests on a Windows laptop: video wallpaper, notifications, the laptop's own Wi-Fi network, memory use and speed
2. The island, wallpaper and modes as a real app, with safe taskbar recovery
3. File sharing inside the app. It already works on its own in `share/`; the laptop's own Wi-Fi network is still missing
4. Real One click open
5. Installer, updates and a clean uninstall
