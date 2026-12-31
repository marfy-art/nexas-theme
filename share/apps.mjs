// The apps in the Windows Start menu: their names, and starting one. Only apps from this list can ever be started.
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { promises as fsp } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { disk, fileDo, thumb } from './pc.mjs'
import { canEject, folderOf, hasBin, idOf, unbin, known as shown, nameOf, PICS } from './disk.mjs'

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
const PLACES = { files: 'shell:MyComputerFolder', settings: 'ms-settings:', desktop: 'shell:Desktop', wifi: 'ms-settings:network-wifi', bt: 'ms-settings:bluetooth', shot: 'ms-screenclip:', display: 'ms-settings:display', personal: 'ms-settings:personalization', sound: 'ms-settings:sound', notify: 'ms-settings:notifications', power: 'ms-settings:powersleep', apps: 'ms-settings:appsfeatures', about: 'ms-settings:about', bin: 'shell:RecycleBinFolder', tasks: path.join(process.env.WINDIR || '', 'System32', 'Taskmgr.exe'),
  night: 'ms-settings:nightlight', print: 'ms-settings:printers', update: 'ms-settings:windowsupdate', storage: 'ms-settings:storagesense', mouse: 'ms-settings:mousetouchpad', typing: 'ms-settings:typing', lang: 'ms-settings:regionlanguage', vpn: 'ms-settings:network-vpn', air: 'ms-settings:network-airplanemode', hotspot: 'ms-settings:network-mobilehotspot', clip: 'ms-settings:clipboard', defaults: 'ms-settings:defaultapps', startup: 'ms-settings:startupapps', time: 'ms-settings:dateandtime', ease: 'ms-settings:easeofaccess', signin: 'ms-settings:signinoptions', project: 'ms-settings:project', focus: 'ms-settings:quiethours', safe: 'ms-settings:windowsdefender', camera: 'ms-settings:privacy-webcam', mic: 'ms-settings:privacy-microphone', tasksview: 'ms-settings:multitasking' }
export function openPlace(p) { if (!Object.hasOwn(PLACES, p)) return false; run(PLACES[p]); return true }
// What is really on the Windows desktop (own and shared). Phones never see this.
const ps = (cmd, env) => new Promise(done => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { windowsHide: true, timeout: 20e3, env: { ...process.env, ...env } }, (_, out) => done(String(out || ''))))
let dirs = null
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
// Something the page was shown: on the desktop (d...) or in the Files page (e...)
const thing = async (id, all) => typeof id !== 'string' ? null : id[0] === 'd' ? (all || await desktopItems()).find(f => f.id === id) : shown(id) && { id, ...shown(id), name: nameOf(shown(id).file) }
export const desktopDirs = async () => { await desktopItems(); return dirs }
export const fileOf = async id => (await thing(id))?.file
export async function openItem(id) {
  const f = await thing(id); if (!f || !await fsp.stat(f.file).catch(() => 0)) return false
  if (FAKE) opened.push(f.file); else ps('Invoke-Item -LiteralPath $env:NEXUS_ITEM', { NEXUS_ITEM: f.file }) // the path is never part of the command
  return true
}
// The right-click menu. Files are named by their id from the list, never by a path. Answers with an error text, or nothing when it worked.
const MANY = ['cut', 'copy', 'path', 'delete'], ONE = ['props', 'openwith', 'where', 'menu'], BAD = /[\\/:*?"<>|\0-\x1f]|[. ]$|^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i
// What can be taken back with Ctrl+Z: a new name, a move, a delete. Newest last.
const past = [], did = x => { past.push(x); if (past.length > 30) past.shift() }
const is = f => fsp.lstat(f).then(() => true, () => false)
async function undo() {
  const u = past.pop(); if (!u) return 'There is nothing to undo.'
  if (u.del) return await unbin(u.del) ? { undid: 'delete' } : 'Windows could not put this back.'
  const l = []; for (const [from, to] of u.moved) if (await is(to) && !await is(from)) l.push([from, to])
  if (!l.length) return 'This can not be undone any more.'
  if (u.name) { try { await fsp.rename(l[0][1], l[0][0]); return { undid: 'rename' } } catch { return 'Windows did not allow this. The file may be open.' } }
  for (const d of new Set(l.map(([f]) => path.dirname(f)))) if (!await disk('move', d, ...l.filter(([f]) => path.dirname(f) === d).map(x => x[1]))) return 'Windows did not move everything back.'
  return { undid: 'move' }
}
// A free name: "Photo.zip", then "Photo (2).zip"
async function free(dir, name, ext = '') { for (let i = 1; ; i++) { const f = path.join(dir, name + (i > 1 ? ` (${i})` : '') + ext); if (!await is(f)) return f } }
const low = f => path.resolve(f).toLowerCase(), within = (f, d) => low(f) === low(d) || low(f).startsWith(low(d).replace(/\\?$/, path.sep))
async function carry(what, f, dir) { // drag and drop. Like Windows: to the same drive is a move, to another one a copy
  if (!dir || !f.length) return 'This is no longer there.'
  if (what === 'drop') what = f.every(x => path.parse(x.file).root.toLowerCase() === path.parse(dir).root.toLowerCase()) ? 'move' : 'copy'
  if (what === 'move') { if (f.some(x => x.fixed)) return 'NEXUS does not move or delete this folder.'; f = f.filter(x => low(path.dirname(x.file)) !== low(dir)); if (!f.length) return { did: '' } }
  if (f.some(x => within(dir, x.file))) return 'A folder can not go into itself.'
  const to = []; for (const x of f) { const t = path.join(dir, path.basename(x.file)); if (what === 'move' && !await is(t)) to.push([x.file, t]) }
  const ok = await disk(what, dir, ...f.map(x => x.file)); if (to.length) did({ moved: to })
  return ok ? { did: what, n: f.length } : 'Windows did not finish this.'
}
// `into` is the open folder of the Files page. Without it, the desktop is meant.
export async function desktopDo(what, ids = [], name = '', into = '', inbox = '') {
  const all = await desktopItems(), f = Array.isArray(ids) ? await Promise.all(ids.map(id => thing(id, all))) : [undefined], dir = into ? await folderOf(into, inbox) : ''
  if (f.some(x => !x) || (into && !dir)) return 'This is no longer there.'
  if (['cut', 'delete', 'rename'].includes(what) && f.some(x => x.fixed)) return 'NEXUS does not move or delete this folder.'
  if (what === 'undo') return undo()
  if (['drop', 'move', 'copyto'].includes(what)) return carry(what === 'copyto' ? 'copy' : what, f, dir)
  if (what === 'purge' && f.length) return f.some(x => x.fixed) ? 'NEXUS does not move or delete this folder.' : (await disk('purge', ...f.map(x => x.file)), {}) // Windows asks "are you sure" itself
  if (what === 'zip' && f.length) { const at = path.dirname(f[0].file), out = await free(at, f.length > 1 ? path.basename(at) || 'Files' : f[0].file.replace(/.*[\\/]/, '').replace(/(.)\.[^.]+$/, '$1'), '.zip'); if (f.some(x => x.fixed)) return 'Open this folder and pick what is inside.'; return await disk('zip', out, ...f.map(x => x.file)) ? { id: idOf(out) } : 'The ZIP could not be made. A file may be open, or the drive is full.' }
  if (what === 'unzip' && f.length === 1) { const out = await free(path.dirname(f[0].file), path.basename(f[0].file).replace(/(\.tar)?\.[^.]+$/i, '')); return await disk('unzip', f[0].file, out) ? { id: idOf(out) } : 'This could not be unpacked. It may be damaged, or Windows does not know this kind.' }
  if (what === 'shortcut' && f.length === 1) { const out = await free(path.dirname(f[0].file) === f[0].file || f[0].fixed ? dirs[0] : path.dirname(f[0].file), nameOf(f[0].file).replace(/[\\/:]/g, '') + ' - Shortcut', '.lnk'); return await disk('shortcut', f[0].file, out) ? { id: idOf(out) } : 'Windows did not allow a shortcut here.' }
  if (what === 'eject' && f.length === 1) { const d = await canEject(ids[0]); return d && await disk('eject', d) ? {} : 'Windows could not eject this. Something on it may be open.' }
  if (what === 'terminal' && dir) { if (FAKE) { opened.push(dir); return '' } execFile('wt.exe', ['-d', '.'], { cwd: dir }, e => { if (e?.code === 'ENOENT') spawn('powershell.exe', [], { cwd: dir, detached: true, stdio: 'ignore' }).on('error', () => {}).unref() }); return '' }
  if (what === 'newtxt') { for (let i = 1; i < 200; i++) try { const to = path.join(dir || dirs[0], i > 1 ? `New text file (${i}).txt` : 'New text file.txt'); await fsp.writeFile(to, '', { flag: 'wx' }); return { id: idOf(to) } } catch (e) { if (e.code !== 'EEXIST') return 'Windows did not allow a new file here.' } return 'There are too many new files.' }
  if (what === 'paste') { const c = await disk('clip'), at = dir || dirs[0]; if (c?.cut) { const to = []; for (const x of c.files) { const t = path.join(at, path.basename(x)); if (low(t) !== low(x) && !await is(t)) to.push([x, t]) } if (to.length) did({ moved: to }) } }
  if (what === 'paste' || (what === 'menu' && !f.length)) return await fileDo(what === 'menu' && dir ? 'dirmenu' : what, dir ? [dir] : []) ? '' : 'There is no copied file to paste.'
  if (what === 'newdir') {
    for (let i = 1; i < 200; i++) try { const to = path.join(dir || dirs[0], i > 1 ? `New folder (${i})` : 'New folder'); await fsp.mkdir(to); return { id: idOf(to) } } catch (e) { if (e.code !== 'EEXIST') return 'Windows did not allow a new folder here.' }
    return 'There are too many new folders.'
  }
  if (what === 'rename' && f.length === 1) {
    name = String(name).trim(); if (!name || name.length > 200 || BAD.test(name)) return 'Windows does not allow this name.'
    const ext = /\.(lnk|url)$/i.exec(f[0].file)?.[0] || '', to = path.join(path.dirname(f[0].file), name + ext); if (to === f[0].file) return ''
    if (to.toLowerCase() !== f[0].file.toLowerCase() && await fsp.stat(to).catch(() => 0)) return 'There is already something with this name.'
    try { await fsp.rename(f[0].file, to); did({ name: true, moved: [[f[0].file, to]] }); return { id: idOf(to) } } catch { return 'Windows did not allow this. The file may be open, or it belongs to all users.' }
  }
  if (!(MANY.includes(what) && f.length || ONE.includes(what) && f.length === 1)) return 'Windows did not take that.'
  if (what === 'delete') for (const x of f) if (!await hasBin(x.file)) return desktopDo('purge', ids, '', '', inbox) // no Recycle Bin there, like on a USB stick: Windows asks first
  const ok = await fileDo(what, f.map(x => x.file)); if (ok && what === 'delete') did({ del: f.map(x => x.file) })
  return ok ? '' : what === 'delete' ? 'Not deleted. The file may be open, or it belongs to all users.' : 'Windows did not take that.'
}
// A small picture of a desktop file, made by Windows itself and kept in the temp folder
const THUMBS = path.join(tmpdir(), 'nexus-thumbs')
export async function picture(id) {
  const f = await thing(id), st = f && PICS.test(f.file) && await fsp.stat(f.file).catch(() => null); if (!st) return null
  const out = path.join(THUMBS, 'd' + createHash('sha1').update(f.file).digest('hex').slice(0, 12) + '-' + Math.round(st.mtimeMs) + '.png'), old = await fsp.readFile(out).catch(() => null); if (old) return old
  await fsp.mkdir(THUMBS, { recursive: true }); return await thumb(f.file, out) ? fsp.readFile(out).catch(() => null) : null
}
// "behance.net/me" opens in the normal browser. Only web addresses, never files or other kinds of links.
export function openSite(s) {
  let u; try { u = new URL('https://' + String(s)) } catch { return false }
  if (u.username || u.password || !/^[^\s/:@]+\.[^\s/.:@]{2,}$/.test(u.hostname) || u.href.length > 1000) return false
  if (FAKE) opened.push(u.href); else execFile('rundll32', ['url.dll,FileProtocolHandler', u.href], () => {})
  return true
}
