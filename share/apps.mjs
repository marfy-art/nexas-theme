// The apps in the Windows Start menu: their names, and starting one. Only apps from this list can ever be started.
import { execFile } from 'node:child_process'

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
// "behance.net/me" opens in the normal browser. Only web addresses, never files or other kinds of links.
export function openSite(s) {
  let u; try { u = new URL('https://' + String(s)) } catch { return false }
  if (u.username || u.password || !/^[^\s/:@]+\.[^\s/.:@]{2,}$/.test(u.hostname) || u.href.length > 1000) return false
  if (FAKE) opened.push(u.href); else execFile('rundll32', ['url.dll,FileProtocolHandler', u.href], () => {})
  return true
}
