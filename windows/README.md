# NEXUS for Windows, first step

Double-click `NEXUS.exe`. It runs the share app without a black window, opens the NEXUS desktop in a window of its own and stays next to the clock. Right-click the icon there to open the folder, start NEXUS with Windows, or quit. Quitting also turns the laptop's own Wi-Fi off.

- Keep it in this folder: it uses `../share`. It needs Node.js.
- It is not signed, so Windows may ask once: **More info**, then **Run anyway**.
- Build: `node windows/build.mjs`. It uses the C# compiler that is part of Windows.

It does not touch the taskbar or the wallpaper yet.
