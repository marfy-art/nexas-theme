# NEXUS: ki hoyeche, ki baki

Last update: 1 January 2027

**Ek nojore:** desktop-er prototype, phone file share ar Android app ache. Asol Windows app-er prothom dhap hoyeche (`windows/NEXUS.exe`).

## Ja thik kora ache

- Glass theme shobar age, tarpor phone file share, tarpor One click open
- AI pore, user-er nijer subscription diye. Kono API key na
- Theme store thakbe na
- Shadow na, icon-er pichone gol na, cat ba robot character na
- Side-e Music ba Share card na. Gaan island-e thakbe
- Rong wallpaper theke ashbe

## Ja hoyeche

### Desktop prototype (`index.html`)

Eta browser-e chole. App, file ar setting gulo namuna, asol computer-er kichu bodlay na.

- [x] Glass card, icon, ar paper-shoho folder. Folder-er shape shob screen-e thik thake
- [x] Dark, Normal ar Auto mode
- [x] Nijer image, GIF ba video wallpaper
- [x] Wallpaper theke rong neya
- [x] 9 ta ghori, size choto-boro kora
- [x] Island: gaan, khola app, notification, file transfer, quick control
- [x] App khoja, window move, resize ar snap
- [x] One click open folder
- [x] Card, file, side bar ar island tene shorano
- [x] Drag kore ek shathe select, move ar line up
- [x] Lukano, fire ana, undo ar reset

### Phone launcher (`phone-launcher.html`)

Browser-e namuna, ar Android app-er bhitore asol launcher (`android/`, `Home.java`). Duitai ekta file theke.

- [x] Home, All apps, Controls, Laptop ar Theme app-er design; icon-er rong wallpaper theke ashe
- [x] One click open ar gaan phone-e nei
- [x] Asol launcher: phone-er app, icon, dock, khuja, Controls, notification, Theme, nijer chobi, lock screen-er wallpaper
- [x] App-er bhitorer page (scan, connect, Send, Receive, Text) launcher-er design-e, wallpaper ar rong Theme theke
- [x] UX: prothom-bar "How it works", app dhore tene jayga bodlano, Used most, Controls-e battery ar Settings, Auto mode, reset-er age jiggasha
- [x] Share page UX: Files/Photos/Folder, ja jacche ta upore, Try again, Clear list, Save all, Open, dui diker text, folder-e khoja, PIN nije nije connect
- [x] v2.4: laptop ar date card bad, ekta Share icon; island camera-r charpashe; clock-er 5 ta design, size, motai, rong ar glass; clock chobir manusher pichone; Controls angul diye tana ar bondho; lock screen-er wallpaper nije bodlay; chhoto phone theke tablet porjonto
- [ ] Ei Java kaj gulo (Photos, Open, Try again, link khola, Auto mode, camera-r jayga, mukh khoja, lock screen) asol phone-e dekha (build hoyeche, v2.4)
- [x] Duita APK-r build: phone page-er ta notification chhara, `android/nexus-full.apk` notification shoho, USB diye install (`android/install-usb.bat`)
- [x] Duita notun APK (v2.3) Mac-e build kora. Notun key: purono app age uninstall korte hobe, porer shob build-e ei key lagbe
- [x] v2.7: Android 14 emulator-e test kora (folder, page, widget, lock screen, island notification). Matha upore thakle chobi niche name, setting-wala widget ekhon boshe, tule neya widget-er faka jayga thake na
- [x] v2.6: home-e app-er folder, 9 ta porjonto page, dhore tene app sorano, chhoto phone-e app lukano bondho
- [x] v2.5: manush nije nije alada hoy (chhoto model, phone-er bhitorei), phone-er asol widget (home ar widget page), clock-er 6 ta font, app dhore rakhle tar shortcut
- [x] v2.4 asol phone-e install hoyeche; full APK-ta Play Protect block koreche
- [ ] v2.6 asol phone-e dekha: folder ar page tana, widget jog kora, bodlano, tar upor diye tana
- [ ] Customer-er jonno notification: Play Store, ba Play Protect-e appeal
- [ ] Asol phone-e launcher test: Home button, back, notification, icon, speed

### Phone file share (`share/`)

Eta asol, namuna na.

- [x] QR ba PIN diye phone-er browser theke connect, app lage na
- [x] Laptop-e Allow na chaple phone dhukte pare na
- [x] File ar text duidikei jay
- [x] Line katle phone theke laptop-er file jekhane chhilo shekhan theke chole
- [x] Durbol line-e choto tukro kore pathay
- [x] File ashar animation
- [x] Ekshathe 3 line-e pathano, speed baranor jonno
- [x] Phone theke file kothay save hobe seta choose kora
- [x] Share app kholle shorashori NEXUS desktop khole
- [x] Laptop-er nijer Wi-Fi (5 GHz): ekbar Allow dile share-er shathe nije on ar off hoy
- [x] Ekta QR: phone laptop-e join kore, tarpor "Sign in to Wi-Fi" message chaple NEXUS khole
- [x] Desktop prototype-er bhitore asol share

### Android app (`android/`)

- [x] Ek scan-e Wi-Fi join ar file-er page, porer bar scan chhara
- [x] App nijei file pathay, tai screen off thakleo cholar kotha
- [x] Laptop-er file phone-er Downloads/NEXUS-e save
- [x] App-ta phone-er share page theke namano jay ("Get it")

## Ja test hoyeche

- [x] App-er pathanor code PC-te, line barbar kete: shob file puro eshechhe
- [x] App-er QR pora, banano chhobi diye

- [x] Mac-er browser-e desktop, choto theke boro screen porjonto
- [x] Mac-e 5 GB file, majhkhane line kete, puro thik eshechhe
- [x] Share server-er 25 ta test, Windows-e
- [x] Windows-er browser-e prototype ar 629 MB file
- [x] Asol phone diye connect

## Ja test hoy nai

- [ ] Android app asol phone-e: install, scan, join, screen off kore pathano
- [ ] Asol phone theke puro boro file pathano
- [ ] Phone-er hotspot diye share
- [ ] Pathanor shomoy asol phone-er screen on thake kina
- [ ] Asol phone-e 3 line-er speed, laptop-er nijer Wi-Fi diye
- [ ] Asol phone-e page nije khola, ar oi choto window theke file bacha
- [ ] Laptop-e kono internet ba router na thakle nijer Wi-Fi
- [ ] Windows-e `start.bat` double-click kore

## Ja baki

### 1. Windows-e age test (Windows laptop lagbe)

- [x] Desktop icon-er pichone video wallpaper, window diye dhaka thakle nije thame
- [ ] Router chhara laptop-er nijer Wi-Fi
- [x] Onno app-er notification island-e ana
- [ ] Glass-er speed ar memory, 8 GB RAM-er laptop-e

### 2. Asol Windows app

- [x] Island, taskbar lukano, ar crash holeo taskbar fire ana
- [x] Wallpaper ar mode
- [x] `NEXUS.exe`: terminal chhara chole, ghorir pashe icon, nijer window, chaile Windows-er shathe shuru
- [x] Asol One click open: laptop-er asol app ar website khole
- [x] Theme asol desktop-er jaygay boshe (main screen), asol desktop file ar app shoho. Bondho ba crash hole Windows-er desktop ferot ashe
- [x] Island-er volume, brightness, Wi-Fi, Bluetooth, gaan ar lock asol
- [x] NEXUS-er nijer taskbar, majhkhane: pin kora ar khola app. Windows-er taskbar puro lukano; off, crash ba current gele ferot ashe
- [x] Shob screen-e ekshathe theme ar taskbar
- [x] Desktop-er chobi, video, PSD-r preview
- [x] Island-e gaan ashe na; gaan ar Wi-Fi list Controls-er bhitore
- [x] Nijer chobi ba video wallpaper reload-er poreo thake
- [x] Search theke Claude ba ChatGPT-ke proshno (nijer account, API key lage na)
- [x] Onno app-er notification island-e, ekta dekhay, baki gulo "See more"-e
- [x] Window khola thakleo island ashe, shob screen-e: notification nije ashe, ba mouse upore nile
- [x] Desktop file hide, ar right-click-e cut, copy, paste, rename, delete, properties, shathe Windows-er nijer menu
- [x] Hotspot shudhu Share khulle on hoy, karon eta Bluetooth slow kore
- [x] Installer, update ar uninstall (`node windows/setup.mjs`)
- [x] Ekadhik monitor, 125% ar 150% scaling (nokol 150% diye dekha, asol setting bodle dekha baki)
- [x] Prothombar kholar setup, Settings > About theke abar
- [x] Theme-er nijer File manager: folder, drive, khuja, copy, paste, rename, phone-e pathano, Recycle Bin
- [x] File manager: tab, pashe C/D/E ar tader folder, address lekha, drag kore move, ZIP, undo, pin, recent, details, 6 rokom view
- [x] File manager puro screen niye khole; window tene laptop theke monitor-e neya jay
- [x] Ekta-i taskbar: side bar-er Files, Share, One click open ar Look ekhon taskbar-e, bam pashe
- [x] Bluetooth list island-e: connect, disconnect, battery, notun device pair, remove
- [x] Windows key chaple NEXUS-er Start khole; Win+E, Win+V, Win+arrow ager moto
- [x] Start ar island-e Power: lock, sleep, sign out, restart, shut down (shesh 3 ta abar jiggesh kore)
- [x] Search-e Windows-er nijer setting ar tool (printer, night light, Task Manager, ityadi)
- [x] Taskbar-e app rakha ba namano, notun window, shob window lukano, Task Manager, tray icon dekhano
- [ ] Taskbar-e window-er choto preview, app-er recent file, virtual desktop dekhano: ekhon Alt+Tab ar Win+Tab
- [ ] App-prati volume ar output device bodlano: ekhon Windows-er setting khole
- [ ] Asol device diye Bluetooth connect, pair ar remove dekha
- [ ] Asol mouse diye window ek screen theke onno screen-e tana
- [x] Theme-er nijer Settings, Photos, Notes, Calendar, Calculator
- [ ] File manager-e asol delete, ferot ana (Restore) ar paste nije kore dekha
- [ ] Installer, update, ar uninstall korle shob ager moto

### 3. File share

- [x] Puro folder pathano: phone theke folder hishebe, laptop theke ekta .zip
- [x] Phone theke laptop-er C, D, E drive: laptop-e Allow korar por folder khola, file save kora, khola folder-e file pathano
- [x] Laptop theke phone-er file: Files page-e phone ashe, file jekhane iccha copy, drag ba save kora jay (phone-e on korte hoy, kichu delete hoy na)
- [x] Phone theke phone: ek phone code dekhay, onno ta scan kore ba gaye lagay (NFC). Router ba internet lage na
- [ ] Asol phone diye dekha: NFC, Wi-Fi Direct, All files access
- [x] File pathe encrypt kora: code scan korle. PIN diye router-er moddhe gele encrypt hoy na

### 4. Prototype

- [x] Island-er gaan, battery, Wi-Fi ar side bar-er button alada kore lukano
- [x] Choto screen-e (700px-er kom) card tene shorano
- [ ] Notun character, example pele

### 5. Pore

- [x] AI shortcut: Ctrl+Alt+A, Claude ba ChatGPT

## Abar shuru korte

1. `README.md` dekhe prototype chalan
2. Kaj ache `feature/share-speed-and-folder` branch-e. `main`-e ekhono merge hoy nai
3. Share test: `node --test share/test.mjs`
