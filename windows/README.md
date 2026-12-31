# NEXUS for Windows

Double-click `NEXUS.exe`. NEXUS takes the place of the desktop on every screen: over the wallpaper and icons, under every window. Its own taskbar stands at the left side, with your pinned and open apps. It makes room for windows and comes back when the mouse touches the left edge.

- Your real desktop files, Start menu apps and phone sharing work in it. Double-click a file to open it.
- **Files** is the theme's own file manager. It has tabs, the drives (C:, D:, E:) and their folders at the side, an address line you can type in, search, six ways to view, sort and group, a details side with a preview, drag and drop, ZIP, undo, pinned and recent files, hidden files, send to phone, and the Recycle Bin. It opens over the whole screen. Right-click the Files button on the NEXUS taskbar for the Windows one.
- **Settings, Photos, Notes, Calendar and Calculator** are also pages of the theme. Settings has a button to Windows' own page where Windows has more. Notes and calendar are kept inside NEXUS on this laptop only.
- There is one taskbar, at the left side of every screen: Start, Search, Files and Share first, then your open and pinned apps. The dots at the end show all of them. One click open and Look are in Start. Press a button again to put that page away. Right-click an app: **Keep on the taskbar** or **Remove from the taskbar**.
- The **Windows key** opens the NEXUS Start. Shortcuts such as Win+E, Win+V and Win+arrows stay as they are. The menu of the taskbar can turn this off.
- **Power** (lock, sleep, sign out, restart, shut down) is in Start and in the island. Restart, shut down and sign out ask once more.
- Search also finds Windows' own settings and tools, for example "printer", "night light" or "task manager".
- Drag a NEXUS window over the edge to another screen, or right-click its title bar, **Move to the other screen**.
- **Bluetooth** in the island opens a list: connect or disconnect headphones and speakers, see the battery, pair a new device, remove one. A mouse, keyboard or phone connects by itself.
- Right-click an empty part or a pinned app of the NEXUS taskbar for the menu: **NEXUS theme on the desktop** (on or off), **Use the NEXUS taskbar**, **Show the Windows taskbar for 15 seconds** (for the icons next to its clock; also **Tray icons** in the island), **Show or hide all windows**, **Task Manager**, **Start with Windows** and **Quit**.
- It hides the Windows taskbar and changes one setting, "automatically hide the taskbar". Turn the theme off, quit, or even crash, and it is set back. After a power cut that happens at the next sign-in.
- The island changes the real volume, brightness, Wi-Fi and Bluetooth, and controls the song that plays.
- Right-click a desktop file or the empty desktop for the usual things: cut, copy, paste, rename, delete, properties. **All Windows options** opens Windows' own menu. **Hide desktop files** hides them all.
- Notifications from all apps come out of the island. Dismissing one there also removes it in Windows.
- When a window covers the island, a new notification still comes out over the window. Touch the middle of the top edge with the mouse to see the island; click it to bring the desktop to the front. **Always show the island over windows** is in the menu of the NEXUS icon.
- While the theme is on, Windows' own popup in the corner is moved off the screen, because the island shows the same message. **Also show the Windows popups in the corner** in the menu of the NEXUS icon brings it back. This works when Windows is in English.
- **Ctrl+Alt+A** opens a field for a question to Claude or ChatGPT. Tab changes who answers. The answer opens in your browser.
- When a window covers a whole screen, the wallpaper video and the animations on that screen stop.
- Phone sharing, and the laptop's own Wi-Fi with it, starts when you open Share. It stops after 6 minutes if no phone joins, because it can slow Bluetooth down.
- `NEXUS-helper.exe` does that part. It runs only while the theme is shown.
- Keep it in this folder: it uses `../share`. It needs Node.js, and Microsoft Edge draws the theme.
- It is not signed, so Windows may ask once: **More info**, then **Run anyway**.
- Build: quit NEXUS, then `node windows/build.mjs`. It uses the C# compiler that is part of Windows.
- Installer: `node windows/setup.mjs` makes `dist/NEXUS-Setup.exe`, with Node.js inside. Run a newer one to update. Uninstall it from Windows Settings, Apps.
