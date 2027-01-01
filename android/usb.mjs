// Puts the full app (with notifications) on a phone over a USB cable: node android/usb.mjs
// It goes over the app from the phone page and keeps its settings. Needs adb, from Google's "SDK Platform-Tools".
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url)), apk = process.env.NEXUS_APK || path.join(here, 'nexus-full.apk'), exe = process.platform === 'win32' ? 'adb.exe' : 'adb'
const stop = t => { console.log(t); process.exit(1) }
const places = [process.env.ANDROID_HOME, path.join(os.homedir(), '.nexus-tools', 'sdk'), process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk'), path.join(os.homedir(), 'Library', 'Android', 'sdk')]
const adb = places.filter(Boolean).map(p => path.join(p, 'platform-tools', exe)).find(f => fs.existsSync(f)) || exe
const run = (...a) => { const r = spawnSync(adb, a, { encoding: 'utf8', timeout: 180e3, windowsHide: true }); if (r.error?.code === 'ENOENT') stop('adb is missing. Get "SDK Platform-Tools" from https://developer.android.com/tools/releases/platform-tools and unpack it into ' + path.join(os.homedir(), '.nexus-tools', 'sdk')); return { ok: r.status === 0, text: (r.stdout || '') + (r.stderr || '') } }

if (!fs.existsSync(apk)) stop('android/nexus-full.apk is not there yet. Make it first: node android/build.mjs')
const all = run('devices').text.split(/\r?\n/).map(l => /^(\S+)\s+(device|unauthorized|offline|no permissions)\b/.exec(l)).filter(Boolean).map(m => ({ id: m[1], state: m[2] })), ready = all.filter(d => d.state === 'device')
if (!all.length) stop('No phone found. On the phone: Settings, About phone, tap "Build number" 7 times. Then Developer options, turn on "USB debugging" and connect the cable.')
if (!ready.length) stop('The phone has not allowed this computer yet. Unlock it, press Allow, then run this again.')
if (ready.length > 1) stop('More than one phone is connected. Leave only one.')
console.log('Installing NEXUS with notifications...')
const r = run('-s', ready[0].id, 'install', '-r', apk), why = [
  ['INSTALL_FAILED_UPDATE_INCOMPATIBLE', 'The NEXUS on the phone was signed with another key. Uninstall it there first. Its settings are lost.'],
  ['INSTALL_FAILED_VERSION_DOWNGRADE', 'The phone has a newer NEXUS. Build this one again from the newest code.'],
  ['INSTALL_FAILED_USER_RESTRICTED', 'The phone did not allow it. Some phones, like Xiaomi, need "Install via USB" in Developer options too. Then press Install on the phone.'],
  ['INSTALL_FAILED_VERIFICATION_FAILURE', 'Play Protect on the phone refused it. Nothing was changed.'],
  ['INSTALL_FAILED_OLDER_SDK', 'This phone is too old. NEXUS needs Android 10 or newer.'],
  ['INSTALL_FAILED_INSUFFICIENT_STORAGE', 'The phone is full.'],
]
if (!r.ok || !/^Success/m.test(r.text)) stop(why.find(([k]) => r.text.includes(k))?.[1] || 'It did not work. The phone says:\n' + r.text.trim())
console.log('Done. On the phone: open NEXUS, open Controls and press "Allow notifications".\nIf Android says the setting is restricted: App info of NEXUS, the three dots, "Allow restricted settings".\nYou can turn "USB debugging" off again.')
