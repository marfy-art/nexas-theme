// The Files page: folders, drives, search and the Recycle Bin. For the laptop itself. A phone only gets the lists, after a yes on the laptop, and only on a locked line (drives() in server.mjs).
// The page never names a path. It gets a number for everything it was shown, and only these numbers are understood.
import { createHash, randomBytes } from 'node:crypto'
import { promises as fsp } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { disk } from './pc.mjs'

const HOME = process.env.NEXUS_HOME, WIN = process.platform === 'win32', salt = randomBytes(16), MAX = 3000
const seen = new Map(), bins = new Map() // number -> { file, fixed }: fixed ones (drives, Documents and so on) can be opened, not changed
export const hash = s => createHash('sha1').update(s).digest('hex')
export function idOf(file, fixed = false) {
  const id = 'e' + createHash('sha1').update(salt).update(file).digest('hex').slice(0, 16), was = seen.get(id)
  if (!was) { if (seen.size > 2e5) for (const k of [...seen.keys()].slice(0, 1e5)) if (!seen.get(k).fixed) seen.delete(k); seen.set(id, { file, fixed }) } else if (fixed) was.fixed = true
  return id
}
export const known = id => seen.get(id)
const NAMES = { desktop: 'Desktop', docs: 'Documents', down: 'Downloads', pics: 'Pictures', vids: 'Videos', music: 'Music', home: 'Home' }
const EN = { desktop: 'Desktop', docs: 'Documents', down: 'Downloads', pics: 'Pictures', vids: 'Videos', music: 'Music', home: '' }
let spots = null
async function places() {
  if (spots) return spots
  const real = HOME ? null : await disk('places'), base = HOME || os.homedir(), out = {}
  for (const k in EN) out[k] = path.resolve(real?.[k] || path.join(base, EN[k]))
  for (const k in out) idOf(out[k], true)
  if (real || HOME || !WIN) spots = out // asked again when the helper was not ready yet
  return out
}
export const nameOf = f => path.basename(f).replace(/\.(lnk|url)$/i, '') || f
const drives = async () => WIN ? await disk('drives') || [] : []
const root = f => path.parse(f).root
export async function start(inbox, pins = []) {
  const p = await places(), d = await drives(), own = (await Promise.all(pins.map(async f => { const st = await fsp.stat(f).catch(() => null); return st && { ...await row(path.dirname(f), { name: path.basename(f), isDirectory: () => st.isDirectory(), isSymbolicLink: () => false }), in: path.basename(path.dirname(f)) || root(f) } }))).filter(Boolean)
  return { pins: own, places: [...Object.keys(NAMES).filter(k => k !== 'home').map(k => ({ key: k, name: NAMES[k], id: idOf(p[k], true) })), { key: 'phone', name: 'From your phone', id: idOf(path.resolve(inbox), true) }],
    drives: d.map(x => ({ id: idOf(x.path, true), name: x.name, letter: x.path.replace(/\\$/, ''), total: x.total, free: x.free, kind: x.kind })) }
}
async function find(id, inbox) { // the folder behind a number, or behind one of the names above
  if (id === 'phone') return path.resolve(inbox)
  if (Object.hasOwn(NAMES, id)) return (await places())[id]
  return seen.get(id)?.file
}
export const folderOf = find
export const clip = () => disk('clip')
const SYS = /^(desktop\.ini|thumbs\.db|ntuser\..*|\$.*|system volume information|pagefile\.sys|hiberfil\.sys|swapfile\.sys|dumpstack\.log.*)$|^~(\$|nexus-)/i // never shown, also not with "hidden files" on
const SKIP = /^(desktop\.ini|thumbs\.db|ntuser\..*|\$.*|system volume information|pagefile\.sys|hiberfil\.sys|swapfile\.sys|dumpstack\.log.*)$|^[.~]/i
export const PICS = /\.(jpe?g|jfif|png|gif|webp|bmp|tiff?|heic|avif|svg|psd|psb|ai|eps|pdf|mp4|mov|mkv|webm|avi)$/i
async function row(dir, e) {
  const file = path.join(dir, e.name), st = await fsp.stat(file).catch(() => null), folder = st ? st.isDirectory() : e.isDirectory()
  if (!st && e.isSymbolicLink()) return null // old Windows links that nobody may open
  return { id: idOf(file), name: nameOf(file), folder, app: !folder && /\.(lnk|url|exe)$/i.test(e.name), pic: !folder && PICS.test(e.name) ? Math.round(st?.mtimeMs || 1) : 0, size: folder ? 0 : st?.size || 0, at: Math.round(st?.mtimeMs || 0) }
}
export async function list(id, inbox, extra = [], all_ = false) {
  const dir = await find(id, inbox); if (!dir) return { error: 'gone' }
  const spot = await places(), dirs = dir === spot.desktop ? [dir, ...extra.filter(d => path.resolve(d) !== dir)] : [dir]
  let all = []
  for (const d of dirs) {
    const [l, hidden] = await Promise.all([fsp.readdir(d, { withFileTypes: true }).catch(e => e), WIN ? disk('hidden', d) : null])
    if (l instanceof Error) { if (d !== dir) continue; return { error: l.code === 'ENOENT' || l.code === 'ENOTDIR' ? 'gone' : 'closed' } }
    const no = new Set(hidden || []); all.push(...l.filter(e => all_ ? !SYS.test(e.name) : !SKIP.test(e.name) && !no.has(e.name)).map(e => [d, e, SKIP.test(e.name) || no.has(e.name)]))
  }
  const n = all.length; if (n > MAX) all = all.sort(([, a], [, b]) => b.isDirectory() - a.isDirectory() || a.name.localeCompare(b.name, undefined, { numeric: true })).slice(0, MAX)
  const items = (await Promise.all(all.map(async ([d, e, hid]) => { const r = await row(d, e); return r && hid ? { ...r, hid } : r }))).filter(Boolean)
  // Where we are: from the nearest known place down
  const at = Object.entries({ ...spot, phone: path.resolve(inbox) }).filter(([, p]) => dir === p || dir.startsWith(p.endsWith(path.sep) ? p : p + path.sep)).sort((a, b) => b[1].length - a[1].length)[0]
  const crumbs = [], top = at ? at[1] : root(dir)
  for (let p = dir; ; p = path.dirname(p)) { crumbs.unshift({ id: idOf(p), name: p === top ? at ? at[0] === 'phone' ? 'From your phone' : NAMES[at[0]] : p.replace(/\\$/, '') : path.basename(p) }); if (p === top || p === path.dirname(p)) break }
  const up = path.dirname(dir)
  return { id: idOf(dir), key: at && dir === at[1] ? at[0] : '', crumbs, up: up === dir ? '' : idOf(up), items, more: n - all.length }
}
// Only the folders inside, for the tree at the side
export async function subs(id, inbox) {
  const dir = await find(id, inbox); if (!dir) return { error: 'gone' }
  const [l, hidden] = await Promise.all([fsp.readdir(dir, { withFileTypes: true }).catch(() => null), WIN ? disk('hidden', dir) : null]); if (!l) return { error: 'closed' }
  const no = new Set(hidden || [])
  return { items: l.filter(e => e.isDirectory() && !SKIP.test(e.name) && !no.has(e.name)).map(e => ({ id: idOf(path.join(dir, e.name)), name: e.name })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).slice(0, 400) }
}
// The address line. This is the only place where a path is shown or read, and only when the user clicks on it.
export async function where(b, inbox) {
  if (b.id) { const f = await find(b.id, inbox); return f ? { path: f } : null }
  const s = String(b.path || '').trim().replace(/^"|"$/g, '').replace(/%(\w+)%/g, (m, k) => process.env[k] ?? m), name = Object.keys(NAMES).find(k => NAMES[k].toLowerCase() === s.toLowerCase())
  if (name) return { id: name }
  if (s.length > 1000 || !(WIN ? /^[a-z]:([\\/]|$)/i : /^\//).test(s)) return null
  const f = path.resolve(s.length === 2 ? s + '\\' : s), st = await fsp.stat(f).catch(() => null); if (!st) return null
  return st.isDirectory() ? { id: idOf(f) } : { id: idOf(path.dirname(f)), pick: idOf(f) }
}
// The files that were opened last, from Windows' own list
let late = null, lateAt = 0 // reading it takes Windows more than a second, so not more often than every 30 seconds
export function recent() { if (!late || Date.now() - lateAt > 30e3) { lateAt = Date.now(); late = readRecent() } return late }
async function readRecent() {
  const l = HOME ? (await fsp.readdir(path.join(HOME, 'Documents'))).map((n, i) => ({ path: path.join(HOME, 'Documents', n), at: 1e12 + i })) : await disk('recent') || [] // with an example home, the real list stays out
  return { items: (await Promise.all(l.map(async x => { const st = await fsp.stat(x.path).catch(() => null); if (!st?.isFile()) return null; return { ...await row(path.dirname(x.path), { name: path.basename(x.path), isDirectory: () => false, isSymbolicLink: () => false }), at: x.at, in: path.basename(path.dirname(x.path)) || root(x.path) } }))).filter(Boolean).slice(0, 24) }
}
const TEXT = /\.(txt|md|log|csv|json|js|mjs|ts|tsx|jsx|css|html?|xml|ya?ml|ini|cfg|conf|py|cs|c|cpp|h|java|kt|go|rs|php|rb|sh|ps1|bat|cmd|sql|srt|vtt|toml|env|gitignore)$/i
export async function peek(id) { // the first lines of a text file, for the preview
  const f = seen.get(id)?.file; if (!f || !TEXT.test(f)) return { text: '' }
  const h = await fsp.open(f).catch(() => null); if (!h) return { text: '' }
  try { const b = Buffer.alloc(16384), { bytesRead: n } = await h.read(b, 0, b.length, 0), d = b.subarray(0, n), u = n > 1 && d[0] === 0xff && d[1] === 0xfe; const t = d.toString(u ? 'utf16le' : 'utf8').replace(/^\ufeff/, ''); return { text: t.includes('\0') ? '' : t } } catch { return { text: '' } } finally { await h.close() }
}
let turn = 0 // a newer search ends the older one
export async function search(id, q, inbox) {
  const from = await find(id, inbox), mine = ++turn, end = Date.now() + 5000, out = []; q = String(q).trim().toLowerCase()
  if (!from) return { error: 'gone' }; if (q.length < 2) return { items: [], cut: false }
  let todo = [from], left = 60e3
  while (todo.length && out.length < 200 && left > 0 && Date.now() < end && mine === turn) {
    const now = todo.splice(0, 12), got = await Promise.all(now.map(d => fsp.readdir(d, { withFileTypes: true }).then(l => [d, l], () => [d, []])))
    for (const [d, l] of got) for (const e of l) {
      left--; if (SKIP.test(e.name) || /^(appdata|node_modules)$/i.test(e.name) || (d === root(d) && /^(windows|programdata|recovery)$/i.test(e.name))) continue
      if (e.name.toLowerCase().includes(q) && out.length < 200) out.push([d, e])
      if (e.isDirectory()) todo.push(path.join(d, e.name))
    }
  }
  return { items: (await Promise.all(out.map(async ([d, e]) => { const r = await row(d, e); return r && { ...r, in: path.basename(d) || d } }))).filter(Boolean), cut: mine === turn && todo.length > 0 }
}
// Without a Recycle Bin, like on a USB stick, deleting would be for ever. That is left to Windows.
export async function hasBin(file) { if (!WIN) return true; const d = (await drives()).find(d => d.path.toLowerCase() === root(file).toLowerCase()); return !!d && d.kind === 'fixed' }
export const canEject = async id => { const f = seen.get(id)?.file, d = f && (await drives()).find(d => d.path === f); return d?.kind === 'removable' ? d.path : '' }
// Puts back what was deleted last from these places
export async function unbin(files) {
  const l = await disk('bin') || [], want = files.map(f => l.find(x => (x.old || '').toLowerCase() === f.toLowerCase())?.path); if (want.some(x => !x)) return false
  return await disk('restore', ...want)
}
export async function bin() {
  const l = await disk('bin'); if (!l) return { error: 'closed' }
  bins.clear(); return { items: l.map(x => { const id = 'b' + hash(x.path).slice(0, 16); bins.set(id, x.path); return { id, name: x.name, folder: x.folder, size: x.size, at: x.at, in: x.from } }) }
}
export async function binDo(what, ids) {
  if (what === 'empty') return await disk('empty') ? '' : 'Windows did not take that.'
  const l = Array.isArray(ids) ? ids.map(i => bins.get(i)) : []; if (what !== 'restore' || !l.length || l.some(x => !x)) return 'This is no longer in the Recycle Bin.'
  return await disk('restore', ...l) ? '' : 'Windows could not put this back.'
}
