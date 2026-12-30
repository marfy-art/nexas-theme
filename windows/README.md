# NEXUS for Windows

Double-click `NEXUS.exe`. NEXUS takes the place of the desktop on the main screen: over the wallpaper and icons, under every window. The Windows taskbar slides away and comes up when the mouse touches the bottom edge.

- Your real desktop files, Start menu apps and phone sharing work in it. Double-click a file to open it.
- The NEXUS icon next to the clock: left-click shows the theme. Right-click has **NEXUS theme on the desktop** (on or off), **Hide the Windows taskbar**, **Start with Windows** and **Quit**.
- The only Windows setting it changes is "automatically hide the taskbar". Turn the theme off, quit, or even crash, and it is set back. After a power cut that happens at the next sign-in.
- The island changes the real volume, brightness, Wi-Fi and Bluetooth, and controls the song that plays. Open apps are listed at the bottom.
- `NEXUS-helper.exe` does that part. It runs only while the theme is shown.
- Keep it in this folder: it uses `../share`. It needs Node.js, and Microsoft Edge draws the theme.
- It is not signed, so Windows may ask once: **More info**, then **Run anyway**.
- Build: quit NEXUS, then `node windows/build.mjs`. It uses the C# compiler that is part of Windows.
