// NEXUS file share. Two servers in one process:
//   phone side  : every network address, needs link or PIN, then "Allow" on the laptop
//   laptop side : 127.0.0.1 only
import http from 'node:http'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import crypto from 'node:crypto'
import { execFile } from 'node:child_process'
import { pipeline } from 'node:stream/promises'
import { Transform } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { qrSvg } from './qr.mjs'
import { openPortal } from './portal.mjs'
import * as disk from './disk.mjs'
import { apps, canApps, desktopDirs, desktopDo, desktopItems, fileOf, openApp, openItem, openPlace, openSite, picture } from './apps.mjs'
import { blue, blueDo, join, nets, pc, pcDo } from './pc.mjs'
import { hotspot, joined, wifiText, WHY } from './hotspot.mjs'
import * as far from './far.mjs'
import * as seal from './seal.mjs'
import { cleanDir, cleanName, pickAddresses, parseRange, phoneName } from './util.mjs'

if (!zlib.crc32) { console.error('NEXUS share needs Node.js 20.15 or newer (22.2 or newer on version 22).'); process.exit(1) }

const UI = path.join(path.dirname(fileURLToPath(import.meta.url)), 'ui')
const HOME_BOX = path.join(os.homedir(), 'Downloads', 'NEXUS'), CONFIG = path.join(os.homedir(), '.nexus-share.json')
let INBOX = process.env.NEXUS_DIR || HOME_BOX // where files from the phone go, the user can change it
let PARTS = path.join(INBOX, '.nexus-parts')
const PHONE_PORT = +(process.env.NEXUS_PHONE_PORT || 8790), DESK_PORT = +(process.env.NEXUS_DESK_PORT || 8791)
const CHUNK = 4 << 20, SPARE = 200 << 20, IDLE_STOP = 30 * 60e3, ALONE_STOP = 6 * 60e3, PART_DAYS = 7
const PIC = /\.(jpe?g|png|webp|gif)$/i, VIEW = /\.(jpe?g|jfif|png|webp|gif|bmp|avif)$/i
const OUTBOX = path.join(os.tmpdir(), 'nexus-share-out-' + process.pid)

const id = (n = 16) => crypto.randomBytes(n).toString('base64url')
const digits = n => String(crypto.randomInt(10 ** n)).padStart(n, '0')
const same = (a, b) => { const h = x => crypto.createHash('sha256').update(String(x)).digest(); return crypto.timingSafeEqual(h(a), h(b)) }

const S = { on: false, token: '', key: null, proof: '', pin: '', bad: 0, port: 0, ip: '', pick: '', ips: [], devs: new Map(), items: [], out: [], used: Date.now(), note: '' }
// The laptop's own Wi-Fi. allow: null = not asked yet, true = switch it on together with sharing
const H = { can: false, allow: null, state: 'off', ssid: '', pass: '', qr: '', ip: '', why: '', ours: false, since: 0, joined: false }
const ups = new Map()   // partial uploads by key
const doneJobs = new Map(), stoppedJobs = new Set()
const desks = new Set()
let phoneServer = null

/* ---------- state sent to the pages ---------- */
const online = d => Date.now() - d.seen < 14e3
const link = () => (S.on && S.ip ? `http://${S.ip}:${S.port}` : '')
// Through a router the code also carries a key, and everything is locked with it. The laptop's own Wi-Fi is already locked by its password, so there it stays at full speed.
const onOwn = ip => !!H.ip && String(ip).replace('::ffff:', '').startsWith(H.ip.replace(/\d+$/, ''))
const safe = d => !!d.key || onOwn(d.addr) // locked with a key, or on the laptop's own Wi-Fi: only then the drives can be opened
const secret = () => (S.ip === H.ip ? S.token : S.key.toString('base64url'))
const deskView = () => ({
  page: S.page, on: S.on, ip: S.ip, ips: S.ips, port: S.port, pin: S.pin, folder: INBOX, note: S.note,
  hotspot: { can: H.can, allow: H.allow, state: H.state, ip: H.ip, why: H.why, joined: H.joined, ...(H.state === 'on' && { ssid: H.ssid, pass: H.pass, qr: H.qr }) }, qr: S.on && S.ip ? qrSvg(`${link()}/#${secret()}`) : '',
  devs: [...S.devs.values()].filter(d => d.status === 'ok' || (d.status === 'wait' && online(d))).map(d => ({ id: d.id, name: d.name, status: d.status, code: d.code, online: online(d), safe: safe(d), box: d.box || '', far: !!d.far })),
  out: S.out.map(({ id, name, size }) => ({ id, name, size })),
  items: S.items.slice(-60).map(({ id, dir, kind, name, text, size, live, speed, state, dev, quiet, saved }) => ({ pic: !!saved && PIC.test(name) && size < 40e6, id, dir, kind, name, text, size, live, speed, dev, state: state === 'active' && quiet >= 5 ? 'paused' : state })),
})
const phoneView = d => ({
  status: d.status, code: d.code, laptop: d.status === 'ok' ? os.hostname().replace(/\.(local|lan|home)$/i, '') : '',
  out: d.status === 'ok' ? S.out.map(({ id, name, size }) => ({ id, name, size })) : [],
  box: d.status !== 'ok' ? '' : safe(d) ? d.box || 'ask' : 'open',
  texts: d.status === 'ok' ? S.items.filter(i => i.kind === 'text' && i.dir === 'out').map(({ id, text }) => ({ id, text })) : [],
})
const put = (res, data) => res.write(`data: ${JSON.stringify(data)}\n\n`)
const lock = (d, data, aad) => (d.key ? { x: seal.close(d.key, JSON.stringify(data), aad).toString('base64url') } : data)
const phoneFeed = d => lock(d, phoneView(d), 'events')
let due = null
function push() {
  due ??= setTimeout(() => {
    due = null
    const v = deskView()
    for (const r of desks) put(r, v)
    for (const d of S.devs.values()) for (const r of d.sse) put(r, phoneFeed(d))
  }, 120)
}
function events(req, res, set, first) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' })
  set.add(res); put(res, first)
  res.on('close', () => set.delete(res))
}
setInterval(() => {
  const now = Date.now()
  let busy = false
  for (const i of S.items) if (i.state === 'active') {
    const v = Math.max(0, i.live - (i.last ?? 0)) * 2
    i.last = i.live; i.speed = i.speed ? i.speed * .6 + v * .4 : v; busy = true
    i.quiet = v ? 0 : (i.quiet || 0) + 1
    if (i.quiet >= 5) i.speed = 0 // no bytes for 2.5 seconds: the line is probably down
  }
  if (busy) S.used = now
  // The laptop's own Wi-Fi slows Bluetooth down on many laptops, so it is not left on without a phone
  const had = [...S.devs.values()].some(d => d.status === 'ok')
  if (S.on && now - S.used > (had ? IDLE_STOP : ALONE_STOP)) stop(had ? 'Sharing stopped by itself after 30 quiet minutes.' : 'Sharing stopped by itself, because no phone joined.')
  if (busy || [...S.devs.values()].some(d => d.was !== (d.was = online(d)))) push()
}, 500).unref()
setInterval(() => { for (const r of [...desks, ...[...S.devs.values()].flatMap(d => [...d.sse])]) r.write('event: beat\ndata: 1\n\n') }, 4000).unref()
setInterval(() => { if (S.on) addresses() }, 4000).unref()

function addresses() {
  const next = pickAddresses(os.networkInterfaces())
  if (JSON.stringify(next) === JSON.stringify(S.ips)) return
  S.ips = next
  choose(); push()
}
// The laptop's own Wi-Fi comes first: straight from phone to laptop is faster than through the router.
function choose() {
  const has = ip => ip && S.ips.some(a => a.ip === ip), router = S.ips.find(a => a.ip !== H.ip)?.ip
  if (!has(S.pick)) S.pick = ''
  S.ip = S.pick || (has(H.ip) ? H.ip : router || S.ips[0]?.ip || '')
}

/* ---------- the laptop's own Wi-Fi ---------- */
let hotTurn = Promise.resolve()
const hotQueued = f => () => (hotTurn = hotTurn.then(f).catch(e => { console.error(e); H.state = 'failed'; H.why = 'The Wi-Fi of the laptop could not be changed.' }).then(push))
const hotOn = hotQueued(async () => {
  if (!H.can || !H.allow || !S.on || H.state === 'on') return
  H.state = 'starting'; H.why = ''; push()
  const before = pickAddresses(os.networkInterfaces()).map(a => a.ip), r = await hotspot('on')
  if (!r.ok) { H.state = 'failed'; H.why = WHY[r.why] || 'Windows could not start it.'; return }
  H.ours = r.was !== 'On' || !!config.hotspotOurs // one the user had already started is left alone afterwards
  await remember({ hotspotOurs: H.ours }) // still known after a crash
  let ip = ''
  for (let i = 0; i < 24 && !ip; i++) {
    const now = pickAddresses(os.networkInterfaces()).map(a => a.ip)
    ip = now.find(a => a === '192.168.137.1') || now.find(a => !before.includes(a)) || (process.env.NEXUS_HOTSPOT && now[0]) || ''
    if (!ip) await new Promise(r => setTimeout(r, 500))
  }
  if (!ip) { H.state = 'failed'; H.why = 'It started, but got no address.'; if (H.ours) await hotspot('off'); H.ours = false; return }
  Object.assign(H, { state: 'on', ssid: r.ssid, pass: r.pass, ip, since: Date.now(), joined: false, qr: '' })
  try { H.qr = qrSvg(wifiText(r.ssid, r.pass)) } catch {} // a very long name or password does not fit: the text is shown
  if (r.band != null) await remember({ hotspotBand: r.band })
  if (r.rest) await remember({ hotspotRest: true })
  addresses(); choose()
  if (!process.env.NEXUS_HOTSPOT) greet(ip)
})
// Windows needs a few seconds before the new address can be used, so this tries again until it works.
async function greet(ip) {
  for (let i = 0, p; i < 20 && H.ip === ip && !portal; i++) {
    try {
      p = await openPortal({ ip, page: () => `http://${ip}:${S.port}/#${S.token}`, busy: c => [...S.devs.values()].some(d => d.addr === c && d.window && online(d)) })
      if (H.ip === ip && !portal) portal = p; else p.close()
      return
    } catch (e) { if (i === 19) console.error('The page cannot open by itself on phones:', e.code || e.message) }
    await new Promise(r => setTimeout(r, 700))
  }
}
let portal = null
const hotOff = hotQueued(async () => {
  const mine = H.ours && H.state === 'on'
  portal?.close(); portal = null
  Object.assign(H, { state: 'off', ssid: '', pass: '', qr: '', ip: '', why: '', ours: false, joined: false })
  if (mine) { await hotspot('off', config.hotspotBand, config.hotspotRest); await remember({ hotspotOurs: false, hotspotBand: undefined, hotspotRest: undefined }) }
  addresses(); choose()
})
let missed = 0, looking = false
setInterval(async () => {
  if (H.state !== 'on') return
  if (!pickAddresses(os.networkInterfaces()).some(a => a.ip === H.ip)) {
    // Windows switches it off after about 5 minutes without a phone: start it again. Earlier than that, the user did it: leave it off.
    const slept = Date.now() - H.since > 280e3
    portal?.close(); portal = null
    Object.assign(H, { state: 'off', ip: '', ours: false, joined: false }); push()
    if (slept) hotOn()
    return
  }
  if (looking) return // a sleeping phone answers slowly
  looking = true
  const ip = H.ip, j = await joined(ip).catch(() => false)
  looking = false
  if (H.ip !== ip) return
  missed = j ? 0 : missed + 1 // a sleeping phone may skip an answer
  if (j !== H.joined && (j || missed > 3)) { H.joined = j; S.pick = ''; if (!j) portal?.forget(); choose(); push() }
}, 3000).unref()

/* ---------- settings that are remembered ---------- */
let config = {}
const pins = () => Array.isArray(config.pins) ? config.pins.filter(f => typeof f === 'string') : []
async function remember(x) { Object.assign(config, x); if (!process.env.NEXUS_DIR) await fsp.writeFile(CONFIG, JSON.stringify(config)).catch(() => {}) }

/* ---------- small http helpers ---------- */
class Bad extends Error { constructor(code, msg, extra) { super(msg); this.code = code; this.extra = extra } }
const json = (res, data, code = 200, head = {}) => { if (!res.headersSent && !res.destroyed) { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', ...head }); res.end(JSON.stringify(data)) } }
async function body(req, max = 256 << 10) {
  let s = [], n = 0
  for await (const c of req) { n += c.length; if (n > max) throw new Bad(413, 'That is too long.'); s.push(c) }
  let o
  try { o = JSON.parse(Buffer.concat(s).toString() || '{}') } catch {}
  if (!o || typeof o !== 'object') throw new Bad(400, 'Bad request.')
  return o
}
const PAGES = { 'seal.js': 'text/javascript', 'phone.html': 'text/html', 'desk.html': 'text/html', 'look.css': 'text/css', 'phone.css': 'text/css', 'common.js': 'text/javascript', 'zip.js': 'text/javascript' }
async function page(res, f) {
  const data = await fsp.readFile(path.join(UI, f))
  res.writeHead(200, { 'content-type': PAGES[f] + '; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" })
  res.end(data)
}
const DESKTOP = path.join(UI, '..', '..', 'index.html')
async function desktop(res) { // the prototype, with real sharing inside
  const data = await fsp.readFile(DESKTOP).catch(() => { throw new Bad(404, 'index.html is missing next to the share folder.') })
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; media-src blob: data:; connect-src 'self' blob: data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" })
  res.end(data)
}
function serve(handler) {
  const s = http.createServer(async (req, res) => {
    res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'no-referrer')
    res.on('error', () => {})
    try {
      // Only plain addresses are accepted, so another website cannot point its own name at this server.
      const host = req.headers.host || ''
      if (!/^(\d{1,3}(\.\d{1,3}){3}|localhost)(:\d+)?$/.test(host)) throw new Bad(403, 'Wrong address.')
      if (req.headers.origin && req.headers.origin !== 'http://' + host) throw new Bad(403, 'Wrong origin.')
      await handler(req, res, new URL(req.url, 'http://x'))
    } catch (e) {
      if (!(e instanceof Bad) && !['ECONNRESET', 'ERR_STREAM_PREMATURE_CLOSE', 'ABORT_ERR'].includes(e.code)) console.error(e)
      const full = e.code === 'ENOSPC'
      // Take in the rest of a refused piece first. Otherwise the line resets and the phone never sees the answer.
      if (!req.complete && !req.destroyed && +req.headers['content-length'] <= CHUNK) {
        req.setTimeout(20e3, () => req.destroy())
        await new Promise(r => { req.once('end', r); req.once('close', r); req.resume() })
      }
      json(res, { error: e instanceof Bad ? e.message : full ? 'The laptop is out of space.' : 'Something went wrong on the laptop.', ...e.extra }, e instanceof Bad ? e.code : full ? 507 : 500, { connection: 'close' })
    }
  })
  s.requestTimeout = 0 // big files take longer than the default five minutes
  return s
}
function listen(s, port, host) {
  return new Promise((ok, no) => {
    let p = port
    s.on('error', e => (e.code === 'EADDRINUSE' && port && ++p < port + 10 ? s.listen(p, host) : no(e)))
    s.once('listening', () => ok(s.address().port))
    s.listen(p, host)
  })
}

/* ---------- files ---------- */
async function room(need, dir = INBOX) {
  const f = await fsp.statfs(dir)
  let held = 0
  for (const u of ups.values()) if (u.item && (dir === INBOX || u.to === dir)) held += u.size - u.offset
  const free = f.bavail * f.bsize - SPARE - held
  if (need > free) throw new Bad(507, `The laptop does not have enough free space for this file.`)
}
async function finalPath(name, dir = '', base = INBOX) {
  const to = path.join(base, dir)
  if (dir) await fsp.mkdir(to, { recursive: true }).catch(e => { throw ['EEXIST', 'ENOTDIR'].includes(e.code) ? new Bad(400, 'A file on the laptop has the same name as this folder.') : e })
  const e = path.extname(name), b = name.slice(0, name.length - e.length)
  for (let i = 0; ; i++) {
    const p = path.join(to, i ? `${b} (${i})${e}` : name)
    try { await (await fsp.open(p, 'wx')).close(); return p } catch (x) { if (x.code !== 'EEXIST') throw x } // reserve it, never overwrite
  }
}
const partFile = k => path.join(PARTS, k + '.part'), metaFile = k => path.join(PARTS, k + '.json')
async function useFolder(dir) { // makes sure files can really be saved there
  const parts = path.join(dir, '.nexus-parts'), probe = path.join(parts, 'probe-' + id(6))
  await fsp.mkdir(parts, { recursive: true })
  await fsp.writeFile(probe, ''); await fsp.rm(probe, { force: true })
  if (ups.size) throw new Bad(409, 'Wait for the transfer to finish, or cancel it. Then change the folder.')
  INBOX = dir; PARTS = parts
  if (process.platform === 'win32') execFile('attrib', ['+h', parts], () => {})
}
async function saveMeta(u) {
  const t = metaFile(u.key) + '.tmp'
  await fsp.writeFile(t, JSON.stringify({ name: u.name, size: u.size, offset: u.offset }))
  await fsp.rename(t, metaFile(u.key))
}
async function dropUpload(u, files = true) {
  ups.delete(u.key)
  u.gone = true
  for (const r of [...u.reqs]) { r.req.destroy(); await r.idle }
  await u.fh?.close().catch(() => {}); u.fh = null
  if (files) await Promise.all([partFile(u.key), metaFile(u.key)].map(f => fsp.rm(f, { force: true })))
}
// Where a file goes that is not for the usual folder: one the laptop asked for, or a folder the phone opened in the drives
const target = (d, to) => d.drops.get(to)?.dir || (d.box === 'ok' && d.shown.has(to) && disk.known(to)?.file)
async function openUpload(d, b) {
  const name = cleanName(b.name), dir = cleanDir(b.dir), size = b.size, to = b.to ? target(d, String(b.to)) : ''
  if (b.to && !(to && (await fsp.stat(to).catch(() => null))?.isDirectory())) throw new Bad(410, 'This folder on the laptop is no longer open.')
  if (!Number.isSafeInteger(size) || size < 0) throw new Bad(400, 'Bad file size.')
  const job = d.id + ':' + String(b.job).slice(0, 60)
  if (doneJobs.has(job)) return { done: true, saved: doneJobs.get(job) }
  if (stoppedJobs.has(job)) throw new Bad(410, 'This transfer was stopped on the laptop.')
  const key = crypto.createHash('sha256').update(JSON.stringify([d.client, String(b.name), size, b.mtime, ...(dir ? [dir] : []), ...(to ? ['to', to] : [])])).digest('hex').slice(0, 40)
  let u = ups.get(key)
  if (u?.gone) throw new Bad(409, 'Busy, try again.')
  if (u?.item && u.job !== job) { u.item.state = 'paused'; u.item = null }
  if (!u) {
    let offset = 0
    try { const m = JSON.parse(await fsp.readFile(metaFile(key), 'utf8')); if (m.size === size && (await fsp.stat(partFile(key))).size >= m.offset) offset = m.offset } catch {}
    u = ups.get(key)
    if (!u) { u = { key, name, dir, to, size, offset, have: [], reqs: new Set(), saving: Promise.resolve() }; ups.set(key, u) }
  }
  if (!u.item) {
    try { await room(size - u.offset); if (to) await room(size, to) } catch (e) { if (!u.fh) ups.delete(key); throw e }
    u.job = job; u.dev = d.id; u.look = !!d.drops.get(b.to)?.look
    u.item = S.items.find(i => i.job === job) || add({ dir: 'in', kind: 'file', name: dir ? dir + '/' + name : name, size, dev: d.name, job })
    u.item.last = u.item.live = liveOf(u)
  }
  u.item.state = 'active'
  u.opening ??= fsp.open(partFile(key), fs.constants.O_RDWR | fs.constants.O_CREAT, 0o600).then(h => { u.fh = h })
  try { await u.opening } catch (e) { ups.delete(key); u.item.state = 'failed'; throw e }
  push()
  if (u.offset === size) return { done: true, saved: await finish(u) }
  return { id: key, offset: u.offset, have: u.have, chunk: CHUNK }
}
// Pieces come over several lines at once. `offset` = everything before it is saved, `have` = saved pieces after it.
const liveOf = u => u.offset + u.have.reduce((n, [a, b]) => n + b - a, 0) + [...u.reqs].reduce((n, r) => n + r.got, 0)
const finish = u => (u.fin ??= (async () => {
  await u.saving
  await u.fh.sync(); await u.fh.close(); u.fh = null
  const p = await finalPath(u.name, u.dir, u.to || INBOX)
  try { await fsp.rename(partFile(u.key), p) } catch (e) { // another drive
    if (e.code !== 'EXDEV') { await fsp.rm(p, { force: true }); throw e }
    try { await fsp.copyFile(partFile(u.key), p) } catch (x) { await fsp.rm(p, { force: true }); throw x }
    await fsp.rm(partFile(u.key), { force: true })
  }
  if (u.look && SHOW.test(p)) process.env.NEXUS_APPS ? opened.push(p) : openPath(p); await fsp.chmod(p, 0o644).catch(() => {})
  await fsp.rm(metaFile(u.key), { force: true })
  ups.delete(u.key)
  const saved = path.basename(p)
  doneJobs.set(u.job, saved)
  Object.assign(u.item, { state: 'done', saved: p, live: u.size, name: u.dir ? u.dir + '/' + saved : saved, speed: 0 }); push()
  return saved
})())
const SHOW = /\.(jpe?g|png|gif|webp|heic|bmp|pdf|txt|csv|docx?|xlsx?|pptx?|odt|ods|epub|mp4|mov|mkv|webm|avi|3gp|mp3|m4a|wav|flac|ogg|opus|aac)$/i, opened = [] // things that cannot run by themselves
async function writeChunk(req, d, key, q, aad) {
  let u = ups.get(key)
  if (!u || u.dev !== d.id || !u.item) throw new Bad(410, 'This transfer was stopped on the laptop.')
  const at = +q.get('at'), crc = +q.get('crc'), wire = +req.headers['content-length'], len = d.key ? wire - 28 : wire, end = at + len
  if (!(at >= 0 && len > 0 && len <= CHUNK && end <= u.size)) throw new Bad(400, 'Bad piece.')
  for (let old; (old = [...u.reqs].find(r => r.at < end && at < r.end));) { old.req.destroy(); await old.idle } // the old line is dead, the new one wins
  if (u.gone) throw new Bad(410, 'This transfer was stopped on the laptop.')
  if (at < u.offset || u.have.some(([a, b]) => a < end && at < b)) throw new Bad(409, 'Out of step.', { offset: u.offset, have: u.have })
  let free
  const r = { req, at, end, got: 0, idle: new Promise(r => (free = r)) }
  u.reqs.add(r)
  req.setTimeout(20e3, () => req.destroy())
  u.item.state = 'active'
  try {
    let n = 0, buf = Buffer.allocUnsafe(wire) // checked in memory first, then written in one go
    for await (const c of req) {
      if (n + c.length > wire) throw new Bad(400, 'Bad piece.')
      c.copy(buf, n); n += c.length; r.got = Math.min(n, len); u.item.live = liveOf(u)
    }
    if (u.gone) throw new Bad(410, 'This transfer was stopped on the laptop.')
    if (n !== wire) throw new Bad(400, 'The piece was cut short.')
    if (d.key) { buf = seal.open(d.key, buf, aad); if (!buf) throw new Bad(422, 'A piece arrived damaged.', { offset: u.offset }) }
    else if (zlib.crc32(buf) !== crc) throw new Bad(422, 'A piece arrived damaged.', { offset: u.offset })
    for (let o = 0; o < len;) o += (await u.fh.write(buf, o, len - o, at + o)).bytesWritten
    if (u.gone) throw new Bad(410, 'This transfer was stopped on the laptop.')
    r.got = 0; u.have.push([at, end]); u.have.sort((a, b) => a[0] - b[0])
    const was = u.offset
    while (u.have[0]?.[0] === u.offset) u.offset = u.have.shift()[1]
    if (u.offset === u.size) return { done: true, saved: await finish(u) }
    if (u.offset > was) await (u.saving = u.saving.then(() => (u.fin || u.gone ? null : saveMeta(u))).catch(() => {})) // a missed note only means a little is sent again
    return { offset: u.offset }
  } catch (e) {
    u.reqs.delete(r)
    if (u.item && u.item.state === 'active') {
      u.item.live = liveOf(u)
      if (e.code === 'ENOSPC') u.item.state = 'failed'; else if (!u.reqs.size) u.item.state = 'paused'
      if (u.item.state !== 'active') u.item.speed = 0
    }
    push()
    if (u.gone && !(e instanceof Bad)) throw new Bad(410, 'This transfer was stopped on the laptop.')
    throw e
  } finally { u.reqs.delete(r); free() }
}
function add(i) { const o = { id: id(9), live: 0, speed: 0, state: 'active', ...i }; S.items.push(o); if (S.items.length > 300) S.items.splice(0, 100); return o }

async function sendFile(req, res, d, f) {
  const st = await fsp.stat(f.path).catch(() => { throw new Bad(404, 'This file is no longer shared.') })
  const etag = `"${f.id}"`, range = req.headers['if-range'] && req.headers['if-range'] !== etag ? null : parseRange(req.headers.range, st.size)
  if (range === false) { res.writeHead(416, { 'content-range': `bytes */${st.size}` }); return res.end() }
  const [a, b] = range || [0, st.size - 1]
  const enc = encodeURIComponent(f.name).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())
  res.writeHead(range ? 206 : 200, {
    'content-type': 'application/octet-stream', 'content-length': b - a + 1, 'accept-ranges': 'bytes', etag, 'cache-control': 'private, no-store',
    'content-disposition': `attachment; filename="${f.name.replace(/[^\x20-\x7e]|["\\%]/g, '_')}"; filename*=UTF-8''${enc}`,
    ...(range && { 'content-range': `bytes ${a}-${b}/${st.size}` }),
  })
  if (req.method === 'HEAD' || !st.size) {
    if (req.method !== 'HEAD') add({ dir: 'out', kind: 'file', name: f.name, size: 0, dev: d.name, state: 'done' }), push()
    return res.end()
  }
  const tag = d.id + f.id
  let it = S.items.findLast(i => i.tag === tag && i.state !== 'done')
  if (!it) it = add({ dir: 'out', kind: 'file', name: f.name, size: st.size, dev: d.name, tag })
  it.live = it.last = a; it.state = 'active'; it.run = res; push()
  try {
    await pipeline(fs.createReadStream(f.path, { start: a, end: b, highWaterMark: 256 << 10 }), new Transform({ transform(c, _, cb) { if (it.run === res) it.live += c.length; cb(null, c) } }), res)
    if (it.run === res) it.state = b === st.size - 1 ? 'done' : 'paused'
  } catch (e) { if (it.run === res) it.state = 'paused'; if (e.code !== 'ERR_STREAM_PREMATURE_CLOSE') throw e } finally { if (it.run === res) it.speed = 0; push() }
}

// The same for a locked line: the page asks for one piece at a time and puts them together.
async function sendPiece(req, res, d, f, at, aad) {
  const st = await fsp.stat(f.path).catch(() => { throw new Bad(404, 'This file is no longer shared.') })
  if (!Number.isSafeInteger(at) || at < 0 || at > st.size) throw new Bad(400, 'Bad piece.')
  const h = await fsp.open(f.path), buf = Buffer.alloc(Math.min(CHUNK, st.size - at)); let n = 0
  try { for (let r; n < buf.length && (r = (await h.read(buf, n, buf.length - n, at + n)).bytesRead); ) n += r } finally { await h.close() }
  if (n !== buf.length) throw new Bad(409, 'This file changed on the laptop. Try again.')
  const tag = d.id + f.id; let it = S.items.findLast(i => i.tag === tag && i.state !== 'done')
  if (!it) it = add({ dir: 'out', kind: 'file', name: f.name, size: st.size, dev: d.name, tag, last: at })
  it.live = Math.max(at ? it.live : 0, at + n); it.state = it.live >= st.size ? 'done' : 'active'; it.speed = it.state === 'done' ? 0 : it.speed; push()
  const box = seal.close(d.key, buf, 'answer ' + aad)
  res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': box.length, 'cache-control': 'no-store' }); res.end(box)
}

/* ---------- phone side ---------- */
const cookieDev = req => { const c = /(?:^|;\s*)nx=([\w-]{20,60})/.exec(req.headers.cookie || ''); return c && S.devs.get(c[1]) }
// The small sign-in window phones open after joining a Wi-Fi. A real browser needs that Wi-Fi to count as working, so it is let go.
const inWindow = req => { const ua = req.headers['user-agent'] || ''; return /; wv\)|CaptiveNetworkSupport/.test(ua) || (/iPhone|iPad/.test(ua) && !/Safari\//.test(ua)) }
async function phone(req, res, url) {
  const p = url.pathname, m = req.method
  if (process.env.NEXUS_LOG && !/ping|\/up\//.test(p)) console.log(new Date().toTimeString().slice(0, 8), 'phone', m, p, req.socket.remoteAddress, p === '/' ? req.headers['user-agent'] : '')
  if (p === '/' && !inWindow(req)) portal?.free(req.socket.remoteAddress)
  if (p === '/api/browser' && m === 'POST') { // this window cannot pick files: the phone's browser takes over
    portal?.free(req.socket.remoteAddress)
    const c = /(?:^|;\s*)nx=([\w-]{20,60})/.exec(req.headers.cookie || ''); if (c) { S.devs.get(c[1])?.sse.forEach(r => r.end()); S.devs.delete(c[1]); push() }
    return json(res, { ok: true })
  }
  if (m === 'GET' && (p === '/' || p === '/phone.html')) return page(res, 'phone.html')
  if (m === 'GET' && (p === '/phone.css' || p === '/common.js' || p === '/seal.js')) return page(res, p.slice(1))
  if (m === 'GET' && p === '/nexus.apk') { // the phone app, made by android/build.mjs
    const data = await fsp.readFile(path.join(UI, 'nexus.apk')).catch(() => { throw new Bad(404, 'The app is not on this laptop.') })
    res.writeHead(200, { 'content-type': 'application/vnd.android.package-archive', 'content-length': data.length, 'content-disposition': 'attachment; filename="nexus.apk"' })
    return res.end(data)
  }
  if (p === '/api/join' && m === 'POST') {
    const b = await body(req), old = cookieDev(req), locked = !!b.token && same(b.token, S.proof), salt = locked && typeof b.salt === 'string' ? Buffer.from(b.salt, 'base64url') : null
    if (locked && salt?.length !== 12) throw new Bad(400, 'Bad request.')
    const key = locked ? seal.part(S.key, salt) : null
    if (old?.status === 'ok' && (locked || !old.key)) { old.seen = Date.now(); if (key) { old.key = key; old.used = new Set(); for (const r of old.sse) r.end() } return json(res, { ok: true }) }
    if (!locked && (b.token ? !same(b.token, S.token) : !same(b.pin, S.pin))) {
      if (!b.token && ++S.bad >= 5) { S.bad = 0; S.pin = digits(6); push() }
      await new Promise(r => setTimeout(r, 600))
      throw new Bad(403, b.token ? 'This link has expired. Scan the new code on the laptop.' : 'That PIN is not right. Check the laptop screen.')
    }
    const client = String(b.client || id()).slice(0, 60)
    for (const [k, d] of S.devs) if (d.client === client && d.status !== 'ok') S.devs.delete(k)
    if ([...S.devs.values()].filter(d => d.status === 'wait' && online(d)).length >= 5) throw new Bad(429, 'Too many phones are waiting. Try again in a moment.')
    const secret = id(32), d = { id: id(6), client, name: phoneName(req.headers['user-agent']), status: 'wait', addr: req.socket.remoteAddress, window: inWindow(req), code: digits(2), sse: new Set(), seen: Date.now(), key, used: new Set(), shown: new Set(), drops: new Map(), give: new Map(), box: '', far: null }
    S.devs.set(secret, d); S.used = Date.now(); push()
    return json(res, { ok: true }, 200, { 'set-cookie': `nx=${secret}; HttpOnly; SameSite=Lax; Path=/` })
  }
  const d = cookieDev(req)
  if (!d) throw new Bad(401, 'Connect this phone first.')
  d.seen = Date.now()
  if (p === '/api/events' && m === 'GET') return events(req, res, d.sse, phoneFeed(d))
  if (p === '/api/ping' && m === 'POST') return json(res, { ok: true, locked: !!d.key })
  if (d.status !== 'ok') throw new Bad(403, 'The laptop has not allowed this phone.')
  S.used = Date.now()
  const aad = m + ' ' + p + url.search, say = data => json(res, lock(d, data, 'answer ' + aad))
  const ask = async () => { // on a locked line only what was locked with the key counts, and only once
    if (!d.key) return body(req)
    const c = []; let n = 0; for await (const x of req) { n += x.length; if (n > 512 << 10) throw new Bad(413, 'That is too long.'); c.push(x) }
    const box = Buffer.concat(c), id = box.subarray(0, 12).toString('base64'), b = d.used.has(id) ? null : seal.open(d.key, box, aad)
    if (!b) throw new Bad(403, 'This did not come from the connected phone.')
    d.used.add(id); return JSON.parse(b.toString() || '{}')
  }
  if (p === '/api/up' && m === 'POST') return say(await openUpload(d, await ask()))
  const up = /^\/api\/up\/([0-9a-f]{40})$/.exec(p)
  if (up && m === 'PUT') return say(await writeChunk(req, d, up[1], url.searchParams, aad))
  if (up && m === 'DELETE') { if (d.key) await ask(); const u = ups.get(up[1]); if (u?.dev === d.id && !u.fin) { if (u.item) u.item.state = 'stopped'; await dropUpload(u); push() } return json(res, { ok: true }) }
  if (p === '/api/text' && m === 'POST') { const t = String((await ask()).text || '').slice(0, 1e5); if (!t.trim()) throw new Bad(400, 'Nothing to send.'); add({ dir: 'in', kind: 'text', text: t, dev: d.name, state: 'done' }); push(); return json(res, { ok: true }) }
  if (p === '/api/box' && m === 'POST') return say(await drives(d, await ask()))
  if (p === '/api/box/pic' && m === 'GET' && !d.key) {
    const i = url.searchParams.get('id'), big = url.searchParams.has('big'), f = d.box === 'ok' && d.shown.has(i) && disk.known(i)?.file, t = f && VIEW.exec(f), st = big && t && await fsp.stat(f).catch(() => null)
    if (st && st.size < 60e6) { res.writeHead(200, { 'content-type': 'image/' + t[1].toLowerCase().replace(/^(jpg|jfif)$/, 'jpeg'), 'content-length': st.size, 'cache-control': 'private, max-age=600' }); return void await pipeline(fs.createReadStream(f, { end: Math.max(0, st.size - 1) }), res) }
    const b = f && await picture(i); if (!b) throw new Bad(404, 'No picture.')
    res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'private, max-age=600' }); return res.end(b)
  }
  if (p.startsWith('/api/far') && !d.key) { // the phone app shows its files to the laptop
    if (p === '/api/far' && m === 'POST') { const b = await ask(); if (b.name) d.name = String(b.name).slice(0, 40); b.on ? far.open(d) : far.close(d); push(); return json(res, { ok: true }) }
    if (p === '/api/far/next' && m === 'POST') { await ask(); return json(res, await far.next(d, res)) }
    if (p === '/api/far/tell' && m === 'POST') {
      const c = []; let n = 0; for await (const x of req) { n += x.length; if (n > 12 << 20) throw new Bad(413, 'That is too long.'); c.push(x) }
      let b = Buffer.concat(c); if (!/^image\/(jpeg|png)$/.test(req.headers['content-type'])) try { b = JSON.parse(b.toString()) || {} } catch { b = { error: 'bad' } }
      far.tell(d, +url.searchParams.get('n'), b); return json(res, { ok: true })
    }
  }
  const f = /^\/f\/([\w-]+)$/.exec(p), file = f && (S.out.find(o => o.id === f[1]) || d.give.get(f[1]) || await fromDrive(d, f[1]))
  if (file && d.key && m === 'GET') return sendPiece(req, res, d, file, +url.searchParams.get('at'), aad)
  if (file && !d.key && (m === 'GET' || m === 'HEAD')) return sendFile(req, res, d, file)
  throw new Bad(404, 'Not found.')
}

/* ---------- the drives of the laptop, on the phone. Only looking, taking and putting: nothing is changed or deleted ---------- */
async function drives(d, b) {
  if (!safe(d)) throw new Bad(403, 'Scan the code on the laptop first. The PIN way is not locked well enough for this.')
  if (b.do === 'ask') { if (d.box !== 'ok') { d.box = 'wait'; push() } return { box: d.box } }
  if (d.box !== 'ok') throw new Bad(403, 'The laptop has not allowed this.')
  const saw = l => { for (const f of l) d.shown.add(f.id); return l }
  if (b.do === 'home') { const h = await disk.start(INBOX); saw(h.places); saw(h.drives); return { places: h.places, drives: h.drives } }
  if (b.do === 'dir') {
    if (!d.shown.has(b.id)) throw new Bad(404, 'This folder is no longer there.')
    const r = await disk.list(b.id, INBOX, await desktopDirs()); if (r.error) throw new Bad(404, r.error === 'closed' ? 'Windows does not let NEXUS open this.' : 'This folder is no longer there.')
    saw(r.items); saw(r.crumbs); return { id: r.id, crumbs: r.crumbs, items: r.items.map(({ id, name, folder, pic, size, at }) => ({ id, name, folder, pic, size, at })), more: r.more }
  }
  throw new Bad(400, 'Bad request.')
}
async function fromDrive(d, i) { const f = d.box === 'ok' && d.shown.has(i) && disk.known(i)?.file, st = f && await fsp.stat(f).catch(() => null); return st && st.isFile() ? { id: i, name: path.basename(f), size: st.size, path: f } : null }

/* ---------- the files of a phone, on the laptop ---------- */
let clip = null // copied on a phone, waiting for Paste
const NO = 'NEXUS looks, copies and saves on the phone. For this, use the phone itself.'
async function farDo(b) { // null = this is not about a phone
  const ids = Array.isArray(b.ids) ? b.ids : [], fars = ids.filter(far.isFar), to = far.isFar(b.dir), what = b.do
  if (['cut', 'copy'].includes(what) && !fars.length) clip = null
  if (what === 'paste' && !to && clip) {
    if (JSON.stringify(await disk.clip()) !== clip.was) clip = null // something newer was copied in Windows
    else return take(clip.ids, b.dir || 'desktop')
  }
  if (!fars.length && !to) return null
  if (fars.length && fars.length !== ids.length) return 'Pick things from the phone or from the laptop, not both.'
  if (what === 'copy') { if (ids.some(i => !far.far(i))) return far.WHY.gone; clip = { ids, was: JSON.stringify(await disk.clip()) }; return {} }
  if (['drop', 'move', 'copyto'].includes(what)) return to ? (fars.length ? 'Things on the phone stay in their folder. Copy them to the laptop first.' : give(await Promise.all(ids.map(fileOf)), b.dir)) : take(ids, b.dir || 'desktop')
  if (what === 'paste') return clip ? 'Things on the phone stay in their folder. Copy them to the laptop first.' : give((await disk.clip())?.files || [], b.dir)
  if (what === 'newdir' && to) return far.make(b.dir)
  if (what === 'rename' && ids.length === 1) return far.rename(ids[0], b.name)
  return NO
}
async function take(ids, dir, look = false) { // phone to laptop: the phone sends them like any other file, only into this folder
  const l = ids.map(far.far), into = dir ? await disk.folderOf(dir, INBOX) : INBOX; if (!into) return 'This is no longer there.'
  if (!l.length || l.some(x => !x)) return far.WHY.gone; if (l.some(x => !x.id || x.d !== l[0].d)) return 'Open the storage of the phone and pick what is inside.'
  const d = l[0].d, tok = 'd' + id(9); if (d.drops.size > 500) d.drops.delete(d.drops.keys().next().value); d.drops.set(tok, { dir: into, look })
  S.used = Date.now(); const r = await far.order(d, 'send', { ids: l.map(x => x.id), to: tok }); return typeof r === 'string' ? r : { did: 'copy', n: l.length, far: 'Coming from the phone' }
}
async function give(files, dir) { // laptop to phone, into the folder that is open there
  const t = far.far(dir); if (!t) return far.WHY.gone; if (!t.id) return 'Open the storage of the phone first.'
  if (!files.length) return 'There is no copied file to paste.'; if (files.some(f => !f)) return 'This is no longer there.'
  const out = []
  const walk = async (f, sub, deep) => {
    const st = await fsp.stat(f).catch(() => null); if (!st || out.length > 5000) return
    if (st.isFile()) out.push({ id: 'g' + id(9), name: cleanName(path.basename(f)), size: st.size, path: f, dir: sub })
    else if (st.isDirectory() && deep < 12) for (const n of await fsp.readdir(f).catch(() => [])) if (!/^(desktop\.ini|thumbs\.db)$/i.test(n)) await walk(path.join(f, n), cleanDir((sub ? sub + '/' : '') + (path.basename(f) || 'Drive')), deep + 1)
  }
  for (const f of files) await walk(f, '', 0)
  if (!out.length) return 'There is nothing to copy in it.'; if (out.length > 5000) return 'That is more than 5000 files. Copy smaller folders.'
  for (const o of out) t.d.give.set(o.id, o); S.used = Date.now()
  const r = await far.order(t.d, 'fetch', { to: t.id, files: out.map(({ id, name, dir }) => ({ id, name, dir })) }); return typeof r === 'string' ? r : { did: 'copy', n: files.length, far: 'On the way to the phone' }
}

/* ---------- laptop side ---------- */
async function desk(req, res, url) {
  const p = url.pathname, m = req.method
  if (m === 'GET') {
    if (p === '/') { res.writeHead(302, { location: '/desktop#share' }); return res.end() }
    if (p === '/simple') return page(res, 'desk.html')
    if (p === '/desktop' || p === '/desktop/') return desktop(res)
    if (p === '/look.css' || p === '/common.js' || p === '/zip.js') return page(res, p.slice(1))
    if (p === '/api/events') return events(req, res, desks, deskView())
    if (p === '/api/pic') { // preview of a picture that just arrived
      const i = S.items.find(i => i.id === url.searchParams.get('id') && i.saved && PIC.test(i.name)), f = i && await fsp.readFile(i.saved).catch(() => null)
      if (!f) throw new Bad(404, 'Not found.')
      res.writeHead(200, { 'content-type': 'image/' + PIC.exec(i.name)[1].toLowerCase().replace('jpg', 'jpeg'), 'cache-control': 'private, max-age=600' })
      return res.end(f)
    }
    if (p === '/api/apps') return json(res, { can: canApps(), apps: await apps() })
    if (p === '/api/desktop') return json(res, { items: (await desktopItems()).map(({ file, ...f }) => f) })
    if (p === '/api/pc') return json(res, pc())
    if (p === '/api/places') return json(res, { ...await disk.start(INBOX, pins()), phones: [...S.devs.values()].filter(d => d.far && d.status === 'ok' && online(d)).map(d => ({ id: far.top(d), name: d.name })) })
    if (far.isFar(url.searchParams.get('id')) && /^\/api\/(dir|tree|find|view|thumb|peek)$/.test(p)) {
      const i = url.searchParams.get('id'); if (p === '/api/dir') return json(res, await far.list(i)); if (p === '/api/tree') return json(res, await far.subs(i)); if (p === '/api/find') return json(res, await far.find(i, url.searchParams.get('q') || '')); if (p === '/api/peek') return json(res, { text: '' })
      const b = await far.picture(i, p === '/api/view'); if (!b) throw new Bad(404, 'No picture.')
      res.writeHead(200, { 'content-type': b[0] === 0x89 ? 'image/png' : 'image/jpeg', 'cache-control': 'private, max-age=600' }); return res.end(b)
    }
    if (p === '/api/dir') return json(res, await disk.list(url.searchParams.get('id') || '', INBOX, await desktopDirs(), url.searchParams.has('hid')))
    if (p === '/api/tree') return json(res, await disk.subs(url.searchParams.get('id') || '', INBOX))
    if (p === '/api/recent') return json(res, await disk.recent())
    if (p === '/api/peek') return json(res, await disk.peek(url.searchParams.get('id')))
    if (p === '/api/find') return json(res, await disk.search(url.searchParams.get('id') || '', url.searchParams.get('q') || '', INBOX))
    if (p === '/api/bin') return json(res, await disk.bin())
    if (p === '/api/view') { // a picture in full size, for the Photos page
      const f = await fileOf(url.searchParams.get('id')), t = f && VIEW.exec(f), st = t && await fsp.stat(f).catch(() => null)
      if (!st?.isFile()) throw new Bad(404, 'Not found.')
      res.writeHead(200, { 'content-type': 'image/' + t[1].toLowerCase().replace(/^(jpg|jfif)$/, 'jpeg'), 'content-length': st.size, 'cache-control': 'no-store', 'cross-origin-resource-policy': 'same-origin' })
      return await pipeline(fs.createReadStream(f, { end: Math.max(0, st.size - 1) }), res)
    }
    if (p === '/api/blue') return json(res, await blue() || { devices: [], found: [] })
    if (p === '/api/nets') return json(res, { nets: await nets(url.searchParams.has('scan')) })
    if (p === '/api/thumb') {
      const f = await picture(url.searchParams.get('id')); if (!f) throw new Bad(404, 'No picture.')
      res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'private, max-age=604800' }); return res.end(f)
    }
    if (p === '/api/hello') return json(res, { app: 'nexus-share' })
    throw new Bad(404, 'Not found.')
  }
  if (req.headers['x-nexus'] !== '1') throw new Bad(403, 'Wrong page.') // other websites cannot set this header
  if (p === '/api/out' && m === 'POST') {
    if (!S.on) throw new Bad(409, 'Start sharing first.')
    const o = { id: id(9), name: cleanName(url.searchParams.get('name')), size: 0 }
    o.path = path.join(OUTBOX, o.id)
    await room(+req.headers['content-length'] || 0)
    await fsp.mkdir(OUTBOX, { recursive: true, mode: 0o700 })
    try { await pipeline(req, fs.createWriteStream(o.path, { mode: 0o600 })) } catch (e) { await fsp.rm(o.path, { force: true }); throw e }
    if (!S.on) { await fsp.rm(o.path, { force: true }); throw new Bad(409, 'Sharing was stopped.') }
    o.size = (await fsp.stat(o.path)).size
    S.out.push(o); S.used = Date.now(); push()
    return json(res, { ok: true })
  }
  const b = await body(req), dev = [...S.devs.entries()].find(([, d]) => d.id === b.id)
  if (p === '/api/launch' && far.isFar(b.item)) { const r = await take([b.item], '', true); if (typeof r === 'string') throw new Bad(409, r); return json(res, { ok: true }) } // comes to the usual folder, then opens
  if (p === '/api/launch') { if (!(b.site ? openSite(b.site) : b.place ? openPlace(b.place) : b.item ? await openItem(b.item) : await openApp(b.id))) throw new Bad(404, b.site ? 'That is not a web address.' : b.item ? 'This is no longer on the desktop.' : 'This app is no longer on the laptop.'); return json(res, { ok: true }) }
  if (p === '/api/pc') {
    if ((b.do === 'join' || b.do === 'wifi' && String(b.v) === '0') && [...S.devs.values()].some(d => d.status === 'ok' && online(d))) throw new Bad(409, 'A phone is connected through this Wi-Fi. Disconnect it first.')
    if (b.do === 'join') { const r = await join(b.v, b.pass); if (r !== 'ok') throw new Bad(r === 'bad' ? 400 : 409, r === 'bad' ? 'A Wi-Fi password has 8 to 63 characters.' : r === 'password' ? 'That password did not work.' : 'Could not connect to this Wi-Fi.'); return json(res, { ok: true }) }
    if (b.do === 'blue') { const r = await blueDo(b.v, b.id, b.text); if (r !== 'ok') throw new Bad(r === 'bad' ? 400 : 409, { bad: 'That is not a Bluetooth device.', away: 'It did not answer. Is it switched on and near?', gone: 'This device is no longer there.', busy: 'Another device is being paired.' }[r] || (b.v === 'pair' ? 'Pairing did not work. Is it still in pairing mode?' : 'Windows could not do that.')); return json(res, { ok: true }) }
    if (!pcDo(b.do, b.v)) throw new Bad(404, 'Windows did not take that.')
    return json(res, { ok: true })
  }
  if (p === '/api/file') { const e = await farDo(b) ?? await desktopDo(b.do, b.ids, b.name, b.dir, INBOX); if (typeof e === 'string' && e) throw new Bad(409, e); return json(res, { ok: true, ...e }) }
  if (p === '/api/goto') { const r = await disk.where(b, INBOX); if (!r) throw new Bad(404, 'There is no folder with that address.'); return json(res, r) }
  if (p === '/api/pin') { const f = await fileOf(b.v) || await disk.folderOf(b.v, INBOX); if (!f) throw new Bad(404, 'This is no longer there.'); await remember({ pins: [...pins().filter(x => x !== f), ...(b.on ? [f] : [])].slice(-40) }); return json(res, { ok: true }) }
  if (p === '/api/bin') { const e = await disk.binDo(b.do, b.ids); if (e) throw new Bad(409, e); return json(res, { ok: true }) }
  if (p === '/api/page') { S.page = { open: /^(apps|search|files|share|launch|look|hello|photos|notes|calendar|calc|settings)$/.test(b.open) ? b.open : '', show: !!b.show, n: String(b.n || 1), at: Date.now() }; push(); return json(res, { ok: true }) } // the taskbar opens a page of the theme
  if (p === '/api/send') { // files picked in the Files page, for the phone
    if (!S.on) throw new Bad(409, 'Start sharing first.')
    const l = Array.isArray(b.ids) ? await Promise.all(b.ids.slice(0, 200).map(async i => { const f = await fileOf(i), st = f && await fsp.stat(f).catch(() => null); return st?.isFile() && { f, st } })) : []
    if (!l.length || l.some(x => !x)) throw new Bad(409, 'Only files can be sent from here. For a folder, use Folder in Share.')
    for (const { f, st } of l) if (!S.out.some(o => o.path === f)) S.out.push({ id: id(9), name: cleanName(path.basename(f)), size: st.size, path: f, kept: true })
    S.used = Date.now(); push(); return json(res, { ok: true })
  }
  if (p === '/api/quit') { json(res, { ok: true }); await stop(); await hotTurn; process.exit() }
  if (p === '/api/start') { S.note = ''; await start() }
  else if (p === '/api/stop') await stop()
  else if (p === '/api/ip') { if (S.ips.some(a => a.ip === b.ip)) { S.pick = b.ip; choose() } }
  else if (p === '/api/allow') { if (dev && dev[1].status === 'wait') { dev[1].status = 'ok'; S.used = Date.now() } }
  else if (p === '/api/box') { if (dev?.[1].status === 'ok') { dev[1].box = b.ok ? 'ok' : 'no'; if (!b.ok) dev[1].shown.clear() } }
  else if (p === '/api/deny') {
    if (dev) {
      const d = dev[1]; far.close(d)
      d.status = 'no'; for (const r of d.sse) put(r, phoneFeed(d))
      for (const u of [...ups.values()]) if (u.dev === d.id && !u.fin) { if (u.item) u.item.state = 'stopped'; await dropUpload(u, false) }
      for (const i of S.items) if (i.dir === 'out' && i.tag?.startsWith(d.id)) i.run?.destroy()
      setTimeout(() => S.devs.delete(dev[0]), 60e3).unref()
    }
  } else if (p === '/api/text') { const t = String(b.text || '').slice(0, 1e5); if (!t.trim()) throw new Bad(400, 'Nothing to send.'); add({ dir: 'out', kind: 'text', text: t, dev: 'Phone', state: 'done' }) }
  else if (p === '/api/unshare') { const o = S.out.find(o => o.id === b.id); if (o) { S.out = S.out.filter(x => x !== o); for (const i of S.items) if (i.tag?.endsWith(o.id) && i.state !== 'done') { i.state = 'stopped'; i.run?.destroy() } if (!o.kept) await fsp.rm(o.path, { force: true }) } }
  else if (p === '/api/cancel') { const u = [...ups.values()].find(u => u.item?.id === b.id); if (u && !u.fin) { u.item.state = 'stopped'; stoppedJobs.add(u.job); await dropUpload(u) } }
  else if (p === '/api/clear') S.items = S.items.filter(i => i.state === 'active' || i.state === 'paused')
  else if (p === '/api/folder') openPath(INBOX)
  else if (p === '/api/pickdir') await pickFolder()
  else if (p === '/api/hotspot') {
    if (typeof b.allow !== 'boolean') throw new Bad(400, 'Bad request.')
    H.allow = b.allow; await remember({ hotspot: b.allow }); b.allow ? hotOn() : hotOff()
  }
  else if (p === '/api/show' || p === '/api/reshare') { // a file that came from a phone
    const i = S.items.find(i => i.id === b.id && i.saved), st = i && await fsp.stat(i.saved).catch(() => null)
    if (p === '/api/show') st ? revealPath(i.saved) : openPath(INBOX)
    else if (!st) throw new Bad(404, 'This file came in an earlier session. Pick it with Browse files.')
    else if (!S.on) throw new Bad(409, 'Start sharing first.')
    else if (!S.out.some(o => o.path === i.saved)) S.out.push({ id: id(9), name: i.name, size: st.size, path: i.saved, kept: true }) // kept: never delete the real file
  }
  else throw new Bad(404, 'Not found.')
  push(); json(res, { ok: true })
}
/* the normal "choose a folder" window of the computer */
let picking = false
function askFolder() {
  if (process.env.NEXUS_PICK !== undefined) return Promise.resolve(process.env.NEXUS_PICK) // for the tests
  const win = `[Console]::OutputEncoding=[Text.Encoding]::UTF8;Add-Type -AssemblyName System.Windows.Forms;$o=New-Object System.Windows.Forms.Form -Property @{TopMost=$true;ShowInTaskbar=$false;Opacity=0;StartPosition='CenterScreen'};$o.Show();$o.Activate();$d=New-Object System.Windows.Forms.FolderBrowserDialog;$d.Description='Save files from the phone in this folder';$d.SelectedPath=$env:NEXUS_NOW;if($d.ShowDialog($o) -eq 'OK'){[Console]::Write($d.SelectedPath)};$o.Close()`
  const [cmd, args] = process.platform === 'win32' ? ['powershell.exe', ['-NoProfile', '-STA', '-WindowStyle', 'Hidden', '-Command', win]]
    : process.platform === 'darwin' ? ['osascript', ['-e', 'POSIX path of (choose folder with prompt "Save files from the phone in this folder")']]
    : ['zenity', ['--file-selection', '--directory']]
  return new Promise((ok, no) => execFile(cmd, args, { env: { ...process.env, NEXUS_NOW: INBOX } }, (e, out) => (e?.code === 'ENOENT' ? no(new Bad(500, 'The folder window could not be opened.')) : ok(out.trim()))))
}
async function pickFolder() {
  if (picking) throw new Bad(409, 'The folder window is already open. Look behind the browser.')
  if (ups.size) throw new Bad(409, 'Wait for the transfer to finish, or cancel it. Then change the folder.')
  picking = true
  try {
    const dir = await askFolder()
    if (!dir) return // closed without choosing
    try { await useFolder(path.resolve(dir)) } catch (e) { throw e instanceof Bad ? e : new Bad(400, 'Files cannot be saved in that folder. Pick another one.') }
    await remember({ folder: INBOX })
  } finally { picking = false }
}
const openPath = x => execFile(...(process.platform === 'darwin' ? ['open', [x]] : process.platform === 'win32' ? ['explorer.exe', [x]] : ['xdg-open', [x]]), () => {})
const revealPath = x => process.platform === 'darwin' ? execFile('open', ['-R', x], () => {}) : process.platform === 'win32' ? execFile('explorer.exe', ['/select,' + x], () => {}) : openPath(path.dirname(x))

/* ---------- start and stop ---------- */
let turn = Promise.resolve()
const queued = f => (...a) => (turn = turn.catch(() => {}).then(() => f(...a)))
const start = queued(async () => {
  if (S.on) return
  await fsp.mkdir(PARTS, { recursive: true })
  const key = process.env.NEXUS_KEY ? Buffer.from(process.env.NEXUS_KEY, 'base64url') : crypto.randomBytes(32) // a fixed one only for the tests
  Object.assign(S, { token: id(), key, proof: seal.part(key, seal.TOKEN).subarray(0, 16).toString('base64url'), pin: digits(6), bad: 0, used: Date.now(), ips: [], items: [] })
  phoneServer = serve(phone)
  S.port = await listen(phoneServer, PHONE_PORT, '0.0.0.0')
  S.on = true; addresses(); push(); hotOn()
})
const stop = queued(async (note = '') => {
  if (!S.on) return
  S.on = false; S.note = note; hotOff()
  clip = null; for (const d of S.devs.values()) far.close(d)
  for (const d of S.devs.values()) for (const r of d.sse) r.write('event: bye\ndata: 1\n\n')
  for (const u of [...ups.values()]) { if (u.item?.state === 'active') u.item.state = 'paused'; if (!u.fin) await dropUpload(u, false) } // unfinished pieces stay for later
  await new Promise(r => setTimeout(r, 100))
  phoneServer.close(); phoneServer.closeAllConnections()
  S.devs.clear(); S.out = []; doneJobs.clear(); stoppedJobs.clear()
  await fsp.rm(OUTBOX, { recursive: true, force: true }); push()
})
async function sweep() {
  for (const f of await fsp.readdir(PARTS).catch(() => [])) {
    const x = path.join(PARTS, f), st = await fsp.stat(x).catch(() => 0)
    if (st && Date.now() - st.mtimeMs > PART_DAYS * 864e5) await fsp.rm(x, { force: true })
  }
  for (const f of await fsp.readdir(os.tmpdir()).catch(() => [])) {
    const n = /^nexus-share-out-(\d+)$/.exec(f)
    if (n) try { process.kill(+n[1], 0) } catch (e) { if (e.code === 'ESRCH') await fsp.rm(path.join(os.tmpdir(), f), { recursive: true, force: true }) }
  }
}

const show = u => { if (!process.argv.includes('--no-open')) process.platform === 'win32' ? execFile('rundll32', ['url.dll,FileProtocolHandler', u], () => {}) : openPath(u) }
const running = await fetch(`http://127.0.0.1:${DESK_PORT}/api/hello`, { signal: AbortSignal.timeout(800) }).then(r => r.json()).catch(() => 0)
if (running?.app === 'nexus-share') { console.log('NEXUS share is already running.'); show(`http://127.0.0.1:${DESK_PORT}/desktop#share`); setTimeout(() => process.exit(), 500) } else {
  if (!process.env.NEXUS_DIR) try { config = JSON.parse(await fsp.readFile(CONFIG, 'utf8')) || {} } catch {}
  if (typeof config.hotspot === 'boolean') H.allow = config.hotspot
  hotspot('can').then(r => { H.can = r.ok || ['NoProfile', 'WiFiDeviceOff'].includes(r.why); push(); hotOn() })
  if (config.folder) try { await fsp.access(config.folder); await useFolder(config.folder) } catch {} // folder gone, like an unplugged drive: Downloads/NEXUS is used
  await sweep(); if (!process.argv.includes('--wait')) await start() // the theme waits until sharing is opened
  const at = `http://127.0.0.1:${await listen(serve(desk), DESK_PORT, '127.0.0.1')}/`
  console.log(`NEXUS share is running.\n  Desktop     : ${at}desktop\n  Simple page : ${at}simple\n  Files go to : ${INBOX}\n  Stop        : Ctrl+C`)
  show(at + 'desktop#share')
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, async () => { await stop(); await hotTurn; process.exit() })
}
