// The apps in the Windows Start menu: their names, and starting one. Only apps from this list can ever be started.
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { promises as fsp } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileDo, thumb } from './pc.mjs'

const FAKE = process.env.NEXUS_APPS === 'fake' // for the tests: nothing is really opened
export const opened = []
let known = null, at = 0, asking = null
export const canApps = () => FAKE || process.platform === 'win32'
export function apps() {
  if (FAKE) return Promise.resolve([{ id: 'Test.App!1', name: 'Test app' }, { id: '{1AC}\\my tool.exe', name: 'আমার tool' }])
  if (process.platform !== 'win32') return Promise.resolve([])
  if (known && Date.now() - at < 60e3) return Promise.resolve(known)
  return (asking ??= new Promise(done => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8;ConvertTo-Json -Compress @(Get-StartApps|Select-Object Name,AppID)'], { windowsHide: true, timeout: 20e3, maxBuffer: 8 << 20 }, (_, out) => {
    try { known = JSON.parse(out).filter(a => a.Name && a.AppID && !/^https?:|uninstall/i.test(a.AppID + ' ' + a.Name)).map(a => ({ id: a.AppID, name: a.Name })).sort((a, b) => a.name.localeCompare(b.name)); at = Date.now() } catch { known ??= [] }
    asking = null; done(known)
  })))
}
// explorer.exe always ends with code 1, even when the app opened, so its answer says nothing
const run = x => { if (FAKE) opened.push(x); else execFile('explorer.exe', [x], { windowsHide: true }, () => {}) }
export async function openApp(id) { const a = (await apps()).find(a => a.id === id); if (!a) return false; run('shell:AppsFolder\\' + a.id); return true }
// The few Windows places the theme has buttons for
const PLACES = { files: 'shell:MyComputerFolder', settings: 'ms-settings:', desktop: 'shell:Desktop', wifi: 'ms-settings:network-wifi', bt: 'ms-settings:bluetooth', shot: 'ms-screenclip:', display: 'ms-settings:display', personal: 'ms-settings:personalization' }
export function openPlace(p) { if (!Object.hasOwn(PLACES, p)) return false; run(PLACES[p]); return true }
// What is really on the Windows desktop (own and shared). Phones never see this.
const ps = (cmd, env) => new Promise(done => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { windowsHide: true, timeout: 20e3, env: { ...process.env, ...env } }, (_, out) => done(String(out || ''))))
let dirs = null
const PICS = /\.(jpe?g|jfif|png|gif|webp|bmp|tiff?|heic|avif|svg|psd|psb|ai|eps|pdf|mp4|mov|mkv|webm|avi)$/i
export async function desktopItems() {
  dirs ??= process.env.NEXUS_DESKTOP ? [process.env.NEXUS_DESKTOP] : process.platform !== 'win32' ? [] : (await ps("[Console]::OutputEncoding=[Text.Encoding]::UTF8;[Environment]::GetFolderPath('Desktop');[Environment]::GetFolderPath('CommonDesktopDirectory')")).split(/\r?\n/).filter(Boolean)
  const all = []
  for (const d of dirs) for (const e of await fsp.readdir(d, { withFileTypes: true }).catch(() => [])) {
    if (/^(desktop\.ini|thumbs\.db)$|^[.~]/i.test(e.name)) continue
    const file = path.join(d, e.name)
    all.push({ id: 'd' + createHash('sha1').update(file).digest('hex').slice(0, 12), name: e.name.replace(/\.(lnk|url)$/i, ''), folder: e.isDirectory(), app: /\.(lnk|url|exe)$/i.test(e.name), pic: !e.isDirectory() && PICS.test(e.name) ? Math.round((await fsp.stat(file).catch(() => null))?.mtimeMs || 0) : 0, file })
  }
  return all.sort((a, b) => b.folder - a.folder || b.app - a.app || a.name.localeCompare(b.name, undefined, { numeric: true }))
}
export async function openItem(id) {
  const f = (await desktopItems()).find(f => f.id === id); if (!f) return false
  if (FAKE) opened.push(f.file); else ps('Invoke-Item -LiteralPath $env:NEXUS_ITEM', { NEXUS_ITEM: f.file }) // the path is never part of the command
  return true
}
// The right-click menu. Files are named by their id from the list, never by a path. Answers with an error text, or nothing when it worked.
const MANY = ['cut', 'copy', 'path', 'delete'], ONE = ['props', 'openwith', 'where', 'menu'], BAD = /[\\/:*?"<>|\0-\x1f]|[. ]$|^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i
export async function desktopDo(what, ids = [], name = '') {
  const all = await desktopItems(), f = Array.isArray(ids) ? ids.map(id => all.find(f => f.id === id)) : [undefined]
  if (f.some(x => !x)) return 'This is no longer on the desktop.'
  if (what === 'paste' || (what === 'menu' && !f.length)) return await fileDo(what, []) ? '' : 'There is no copied file to paste.'
  if (what === 'newdir') {
    for (let i = 1; i < 200; i++) try { await fsp.mkdir(path.join(dirs[0], i > 1 ? `New folder (${i})` : 'New folder')); return '' } catch (e) { if (e.code !== 'EEXIST') return 'Windows did not allow a new folder here.' }
    return 'There are too many new folders.'
  }
  if (what === 'rename' && f.length === 1) {
    name = String(name).trim(); if (!name || name.length > 200 || BAD.test(name)) return 'Windows does not allow this name.'
    const ext = /\.(lnk|url)$/i.exec(f[0].file)?.[0] || '', to = path.join(path.dirname(f[0].file), name + ext); if (to === f[0].file) return ''
    if (to.toLowerCase() !== f[0].file.toLowerCase() && await fsp.stat(to).catch(() => 0)) return 'There is already something with this name.'
    try { await fsp.rename(f[0].file, to); return '' } catch { return 'Windows did not allow this. The file may be open, or it belongs to all users.' }
  }
  if (!(MANY.includes(what) && f.length || ONE.includes(what) && f.length === 1)) return 'Windows did not take that.'
  return await fileDo(what, f.map(x => x.file)) ? '' : what === 'delete' ? 'Not deleted. The file may be open, or it belongs to all users.' : 'Windows did not take that.'
}
// A small picture of a desktop file, made by Windows itself and kept in the temp folder
const THUMBS = path.join(tmpdir(), 'nexus-thumbs')
export async function picture(id) {
  const f = (await desktopItems()).find(f => f.id === id && f.pic); if (!f) return null
  const out = path.join(THUMBS, f.id + '-' + f.pic + '.png'), old = await fsp.readFile(out).catch(() => null); if (old) return old
  await fsp.mkdir(THUMBS, { recursive: true }); return await thumb(f.file, out) ? fsp.readFile(out).catch(() => null) : null
}
// "behance.net/me" opens in the normal browser. Only web addresses, never files or other kinds of links.
export function openSite(s) {
  let u; try { u = new URL('https://' + String(s)) } catch { return false }
  if (u.username || u.password || !/^[^\s/:@]+\.[^\s/.:@]{2,}$/.test(u.hostname) || u.href.length > 1000) return false
  if (FAKE) opened.push(u.href); else execFile('rundll32', ['url.dll,FileProtocolHandler', u.href], () => {})
  return true
}
