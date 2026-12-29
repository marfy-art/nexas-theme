# nexas-theme

NEXUS is a glass desktop theme for Windows 11. This repo holds two things:

- `index.html`: a clickable prototype that shows how the desktop will look and work
- [`share/`](share/README.md): working file sharing between a computer and a phone browser

What is done and what is left is in [`PROGRESS.md`](PROGRESS.md).

## Try the prototype

Open `index.html` in Chrome or Edge. The bent glass edges need one of these two browsers. Fonts load from Google Fonts, so the first run needs internet.

Opened this way, everything is simulated. It does not change your files, Wi-Fi, sound or any other setting on your computer.

### With real phone sharing

1. Start the share app: double-click `share/start.bat` (Windows) or `share/start.command` (Mac). It needs [Node.js](https://nodejs.org) 22 or newer
2. Open `http://127.0.0.1:8791/desktop`

The Share window, the island and the Files app now work with a real phone. Received files are saved in `Downloads/NEXUS`. Everything else stays simulated.

## What the prototype shows

- **Island:** music, open apps, notifications, transfers and quick controls in one bar you can drag
- **Apps and search:** all apps, files and settings, plus quick sums. Press `/` to open it
- **Arrange:** drag any card, desktop file or bar to where you want it. Drag on empty space to select several and move them together. Right-click to hide something, or to bring it back
- **Windows:** move, resize, snap, minimise and see all open windows
- **One click open:** folders that open a set of apps together
- **Share with phone:** real transfers in both directions, when opened from the share app
- **Look:** Dark, Normal and Auto mode, 9 clocks, colour themes, size options, and image, GIF or video wallpaper
- **Colours from wallpaper:** badges, clock hands and switches take their colour from the picture

## Still to build

The real Windows app has not been started. It needs:

1. Tests on a Windows laptop: video wallpaper, notifications, the laptop's own Wi-Fi network, memory use and speed
2. The island, wallpaper and modes as a real app, with safe taskbar recovery
3. The laptop's own Wi-Fi network for sharing without a router
4. Real One click open
5. Installer, updates and a clean uninstall
