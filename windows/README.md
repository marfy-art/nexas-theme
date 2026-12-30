# NEXUS for Windows

Double-click `NEXUS.exe`. NEXUS takes the place of the desktop on the main screen: over the wallpaper and icons, under every window. The taskbar stays.

- Your real desktop files, Start menu apps and phone sharing work in it. Double-click a file to open it.
- The NEXUS icon next to the clock: left-click shows the theme. Right-click has **NEXUS theme on the desktop** (on or off), **Start with Windows** and **Quit**.
- Nothing in Windows is changed. Turn it off, quit, or even crash, and the normal desktop is there again.
- Wi-Fi, Bluetooth, volume and brightness inside the island do not change Windows yet.
- Keep it in this folder: it uses `../share`. It needs Node.js, and Microsoft Edge draws the theme.
- It is not signed, so Windows may ask once: **More info**, then **Run anyway**.
- Build: quit NEXUS, then `node windows/build.mjs`. It uses the C# compiler that is part of Windows.
