# NEXUS: ki hoyeche, ki baki

Last update: 29 December 2026

**Ek nojore:** desktop-er prototype ar phone file share kaj kore. Asol Windows app ekhono shuru hoy nai.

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

### Phone file share (`share/`)

Eta asol, namuna na.

- [x] QR ba PIN diye phone-er browser theke connect, app lage na
- [x] Laptop-e Allow na chaple phone dhukte pare na
- [x] File ar text duidikei jay
- [x] Line katle phone theke laptop-er file jekhane chhilo shekhan theke chole
- [x] Durbol line-e choto tukro kore pathay
- [x] File ashar animation
- [x] Desktop prototype-er bhitore asol share

## Ja test hoyeche

- [x] Mac-er browser-e desktop, choto theke boro screen porjonto
- [x] Mac-e 5 GB file, majhkhane line kete, puro thik eshechhe
- [x] Share server-er 11 ta test
- [x] Asol phone diye connect

## Ja test hoy nai

- [ ] Asol phone theke puro boro file pathano
- [ ] Phone-er hotspot diye share
- [ ] Windows-e kono kichu

## Ja baki

### 1. Windows-e age test (Windows laptop lagbe)

- [ ] Desktop icon-er pichone video wallpaper
- [ ] Router chhara laptop-er nijer Wi-Fi
- [ ] Onno app-er notification island-e ana
- [ ] Glass-er speed ar memory, 8 GB RAM-er laptop-e

### 2. Asol Windows app

- [ ] Island, taskbar lukano, ar crash holeo taskbar fire ana
- [ ] Wallpaper ar mode
- [ ] Asol One click open
- [ ] Ekadhik monitor, 125% ar 150% scaling
- [ ] Prothombar kholar setup
- [ ] Installer, update, ar uninstall korle shob ager moto

### 3. File share

- [ ] Puro folder pathano
- [ ] Router chhara laptop-er nijer Wi-Fi diye share
- [ ] File pathe encrypt kora. Ekhon shudhu bishwasto Wi-Fi-te use korun

### 4. Prototype

- [ ] Island-er gaan, battery, Wi-Fi ar side bar-er button alada kore lukano
- [ ] Choto screen-e (700px-er kom) card tene shorano
- [ ] Notun character, example pele

### 5. Pore

- [ ] AI shortcut
- [ ] Android app

## Abar shuru korte

1. `README.md` dekhe prototype chalan
2. Kaj ache `feature/file-share` branch-e. `main`-e ekhono merge hoy nai
3. Share test: `node --test share/test.mjs`
