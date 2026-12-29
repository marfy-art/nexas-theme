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
import { cleanName, pickAddresses, parseRange, phoneName } from './util.mjs'

if (!zlib.crc32) { console.error('NEXUS share needs Node.js 20.15 or newer (22.2 or newer on version 22).'); process.exit(1) }

const UI = path.join(path.dirname(fileURLToPath(import.meta.url)), 'ui')
const INBOX = process.env.NEXUS_DIR || path.join(os.homedir(), 'Downloads', 'NEXUS')
const PARTS = path.join(INBOX, '.nexus-parts')
const PHONE_PORT = +(process.env.NEXUS_PHONE_PORT || 8790), DESK_PORT = +(process.env.NEXUS_DESK_PORT || 8791)
const CHUNK = 4 << 20, SPARE = 200 << 20, IDLE_STOP = 30 * 60e3, PART_DAYS = 7
const PIC = /\.(jpe?g|png|webp|gif)$/i
const OUTBOX = path.join(os.tmpdir(), 'nexus-share-out-' + process.pid)

const id = (n = 16) => crypto.randomBytes(n).toString('base64url')
const digits = n => String(crypto.randomInt(10 ** n)).padStart(n, '0')
const same = (a, b) => { const h = x => crypto.createHash('sha256').update(String(x)).digest(); return crypto.timingSafeEqual(h(a), h(b)) }

const S = { on: false, token: '', pin: '', bad: 0, port: 0, ip: '', ips: [], devs: new Map(), items: [], out: [], used: Date.now(), note: '' }
const ups = new Map()   // partial uploads by key
const doneJobs = new Map(), stoppedJobs = new Set()
const desks = new Set()
let phoneServer = null

/* ---------- state sent to the pages ---------- */
const online = d => Date.now() - d.seen < 14e3
const link = () => (S.on && S.ip ? `http://${S.ip}:${S.port}` : '')
const deskView = () => ({
  on: S.on, ip: S.ip, ips: S.ips, port: S.port, pin: S.pin, folder: INBOX, note: S.note, qr: S.on && S.ip ? qrSvg(`${link()}/#${S.token}`) : '',
  devs: [...S.devs.values()].filter(d => d.status !== 'no').map(d => ({ id: d.id, name: d.name, status: d.status, code: d.code, online: online(d) })),
  out: S.out.map(({ id, name, size }) => ({ id, name, size })),
  items: S.items.slice(-60).map(({ id, dir, kind, name, text, size, live, speed, state, dev, quiet, saved }) => ({ pic: !!saved && PIC.test(name) && size < 40e6, id, dir, kind, name, text, size, live, speed, dev, state: state === 'active' && quiet >= 5 ? 'paused' : state })),
})
const phoneView = d => ({
  status: d.status, code: d.code, laptop: d.status === 'ok' ? os.hostname().replace(/\.(local|lan|home)$/i, '') : '',
  out: d.status === 'ok' ? S.out.map(({ id, name, size }) => ({ id, name, size })) : [],
  texts: d.status === 'ok' ? S.items.filter(i => i.kind === 'text' && i.dir === 'out').map(({ id, text }) => ({ id, text })) : [],
})
const put = (res, data) => res.write(`data: ${JSON.stringify(data)}\n\n`)
let due = null
function push() {
  due ??= setTimeout(() => {
    due = null
    const v = deskView()
    for (const r of desks) put(r, v)
    for (const d of S.devs.values()) for (const r of d.sse) put(r, phoneView(d))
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
  if (S.on && now - S.used > IDLE_STOP) stop('Sharing stopped by itself after 30 quiet minutes.')
  if (busy || [...S.devs.values()].some(d => d.was !== (d.was = online(d)))) push()
}, 500).unref()
setInterval(() => { for (const r of [...desks, ...[...S.devs.values()].flatMap(d => [...d.sse])]) r.write('event: beat\ndata: 1\n\n') }, 4000).unref()
setInterval(() => { if (S.on) addresses() }, 4000).unref()

function addresses() {
  const next = pickAddresses(os.networkInterfaces())
  if (JSON.stringify(next) === JSON.stringify(S.ips)) return
  S.ips = next
  if (!next.some(a => a.ip === S.ip)) S.ip = next[0]?.ip || ''
  push()
}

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
const PAGES = { 'phone.html': 'text/html', 'desk.html': 'text/html', 'look.css': 'text/css', 'common.js': 'text/javascript' }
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
async function room(need) {
  const f = await fsp.statfs(INBOX)
  let held = 0
  for (const u of ups.values()) if (u.item) held += u.size - u.offset
  const free = f.bavail * f.bsize - SPARE - held
  if (need > free) throw new Bad(507, `The laptop does not have enough free space for this file.`)
}
async function finalPath(name) {
  const e = path.extname(name), b = name.slice(0, name.length - e.length)
  for (let i = 0; ; i++) {
    const p = path.join(INBOX, i ? `${b} (${i})${e}` : name)
    try { await (await fsp.open(p, 'wx')).close(); return p } catch (x) { if (x.code !== 'EEXIST') throw x } // reserve it, never overwrite
  }
}
const partFile = k => path.join(PARTS, k + '.part'), metaFile = k => path.join(PARTS, k + '.json')
async function saveMeta(u) {
  const t = metaFile(u.key) + '.tmp'
  await fsp.writeFile(t, JSON.stringify({ name: u.name, size: u.size, offset: u.offset }))
  await fsp.rename(t, metaFile(u.key))
}
async function dropUpload(u, files = true) {
  ups.delete(u.key)
  u.gone = true; u.req?.destroy(); await u.idle
  await u.fh?.close().catch(() => {}); u.fh = null
  if (files) await Promise.all([partFile(u.key), metaFile(u.key)].map(f => fsp.rm(f, { force: true })))
}
async function openUpload(d, b) {
  const name = cleanName(b.name), size = b.size
  if (!Number.isSafeInteger(size) || size < 0) throw new Bad(400, 'Bad file size.')
  const job = d.id + ':' + String(b.job).slice(0, 60)
  if (doneJobs.has(job)) return { done: true, saved: doneJobs.get(job) }
  if (stoppedJobs.has(job)) throw new Bad(410, 'This transfer was stopped on the laptop.')
  const key = crypto.createHash('sha256').update(JSON.stringify([d.client, String(b.name), size, b.mtime])).digest('hex').slice(0, 40)
  let u = ups.get(key)
  if (u?.gone) throw new Bad(409, 'Busy, try again.')
  if (u?.item && u.job !== job) { u.item.state = 'paused'; u.item = null }
  if (!u) {
    let offset = 0
    try { const m = JSON.parse(await fsp.readFile(metaFile(key), 'utf8')); if (m.size === size && (await fsp.stat(partFile(key))).size >= m.offset) offset = m.offset } catch {}
    u = ups.get(key)
    if (!u) { u = { key, name, size, offset, idle: Promise.resolve() }; ups.set(key, u) }
  }
  if (!u.item) {
    try { await room(size - u.offset) } catch (e) { if (!u.fh) ups.delete(key); throw e }
    u.job = job; u.dev = d.id
    u.item = S.items.find(i => i.job === job) || add({ dir: 'in', kind: 'file', name, size, dev: d.name, job })
    u.item.last = u.item.live = u.offset
  }
  u.item.state = 'active'
  u.opening ??= fsp.open(partFile(key), fs.constants.O_RDWR | fs.constants.O_CREAT, 0o600).then(h => { u.fh = h })
  try { await u.opening } catch (e) { ups.delete(key); u.item.state = 'failed'; throw e }
  push()
  if (u.offset === size) return { done: true, saved: await finish(u) }
  return { id: key, offset: u.offset, chunk: CHUNK }
}
const finish = u => (u.fin ??= (async () => {
  await u.fh.sync(); await u.fh.close(); u.fh = null
  const p = await finalPath(u.name)
  await fsp.rename(partFile(u.key), p); await fsp.chmod(p, 0o644).catch(() => {})
  await fsp.rm(metaFile(u.key), { force: true })
  ups.delete(u.key)
  const saved = path.basename(p)
  doneJobs.set(u.job, saved)
  Object.assign(u.item, { state: 'done', saved: p, live: u.size, name: saved, speed: 0 }); push()
  return saved
})())
async function writeChunk(req, d, key, q) {
  let u = ups.get(key)
  if (!u || u.dev !== d.id || !u.item) throw new Bad(410, 'This transfer was stopped on the laptop.')
  while (u.req) { u.req.destroy(); await u.idle } // the old line is dead, the new one wins
  const at = +q.get('at'), crc = +q.get('crc'), len = +req.headers['content-length']
  if (u.gone) throw new Bad(410, 'This transfer was stopped on the laptop.')
  if (at !== u.offset) throw new Bad(409, 'Out of step.', { offset: u.offset })
  if (!(len > 0 && len <= CHUNK && at + len <= u.size)) throw new Bad(400, 'Bad piece.')
  let free
  u.idle = new Promise(r => (free = r)); u.req = req
  req.setTimeout(20e3, () => req.destroy())
  u.item.state = 'active'
  try {
    let got = 0, sum = 0
    for await (const c of req) {
      if (got + c.length > len) throw new Bad(400, 'Bad piece.')
      for (let o = 0; o < c.length;) o += (await u.fh.write(c, o, c.length - o, at + got + o)).bytesWritten
      sum = zlib.crc32(c, sum); got += c.length; u.item.live = at + got
    }
    if (u.gone) throw new Bad(410, 'This transfer was stopped on the laptop.')
    if (got !== len) throw new Bad(400, 'The piece was cut short.')
    if (sum !== crc) throw new Bad(422, 'A piece arrived damaged.', { offset: u.offset })
    u.offset += len
    if (u.offset === u.size) return { done: true, saved: await finish(u) }
    await saveMeta(u)
    return { offset: u.offset }
  } catch (e) {
    if (u.item && u.item.state === 'active') { u.item.live = u.offset; u.item.state = e.code === 'ENOSPC' ? 'failed' : 'paused'; u.item.speed = 0 }
    push()
    if (u.gone && !(e instanceof Bad)) throw new Bad(410, 'This transfer was stopped on the laptop.')
    throw e
  } finally { u.req = null; free() }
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

/* ---------- phone side ---------- */
const cookieDev = req => { const c = /(?:^|;\s*)nx=([\w-]{20,60})/.exec(req.headers.cookie || ''); return c && S.devs.get(c[1]) }
async function phone(req, res, url) {
  const p = url.pathname, m = req.method
  if (m === 'GET' && (p === '/' || p === '/phone.html')) return page(res, 'phone.html')
  if (m === 'GET' && (p === '/look.css' || p === '/common.js')) return page(res, p.slice(1))
  if (p === '/api/join' && m === 'POST') {
    const b = await body(req), old = cookieDev(req)
    if (old && old.status === 'ok') { old.seen = Date.now(); return json(res, { ok: true }) }
    if (b.token ? !same(b.token, S.token) : !same(b.pin, S.pin)) {
      if (!b.token && ++S.bad >= 5) { S.bad = 0; S.pin = digits(6); push() }
      await new Promise(r => setTimeout(r, 600))
      throw new Bad(403, b.token ? 'This link has expired. Scan the new code on the laptop.' : 'That PIN is not right. Check the laptop screen.')
    }
    const client = String(b.client || id()).slice(0, 60)
    for (const [k, d] of S.devs) if (d.client === client && d.status !== 'ok') S.devs.delete(k)
    if ([...S.devs.values()].filter(d => d.status === 'wait').length >= 5) throw new Bad(429, 'Too many phones are waiting. Try again in a moment.')
    const secret = id(32), d = { id: id(6), client, name: phoneName(req.headers['user-agent']), status: 'wait', code: digits(2), sse: new Set(), seen: Date.now() }
    S.devs.set(secret, d); S.used = Date.now(); push()
    return json(res, { ok: true }, 200, { 'set-cookie': `nx=${secret}; HttpOnly; SameSite=Lax; Path=/` })
  }
  const d = cookieDev(req)
  if (!d) throw new Bad(401, 'Connect this phone first.')
  d.seen = Date.now()
  if (p === '/api/events' && m === 'GET') return events(req, res, d.sse, phoneView(d))
  if (p === '/api/ping' && m === 'POST') return json(res, { ok: true })
  if (d.status !== 'ok') throw new Bad(403, 'The laptop has not allowed this phone.')
  S.used = Date.now()
  if (p === '/api/up' && m === 'POST') return json(res, await openUpload(d, await body(req)))
  const up = /^\/api\/up\/([0-9a-f]{40})$/.exec(p)
  if (up && m === 'PUT') return json(res, await writeChunk(req, d, up[1], url.searchParams))
  if (up && m === 'DELETE') { const u = ups.get(up[1]); if (u?.dev === d.id && !u.fin) { if (u.item) u.item.state = 'stopped'; await dropUpload(u); push() } return json(res, { ok: true }) }
  if (p === '/api/text' && m === 'POST') { const t = String((await body(req)).text || '').slice(0, 1e5); if (!t.trim()) throw new Bad(400, 'Nothing to send.'); add({ dir: 'in', kind: 'text', text: t, dev: d.name, state: 'done' }); push(); return json(res, { ok: true }) }
  const f = /^\/f\/([\w-]+)$/.exec(p), file = f && S.out.find(o => o.id === f[1])
  if (file && (m === 'GET' || m === 'HEAD')) return sendFile(req, res, d, file)
  throw new Bad(404, 'Not found.')
}

/* ---------- laptop side ---------- */
async function desk(req, res, url) {
  const p = url.pathname, m = req.method
  if (m === 'GET') {
    if (p === '/') return page(res, 'desk.html')
    if (p === '/desktop' || p === '/desktop/') return desktop(res)
    if (p === '/look.css' || p === '/common.js') return page(res, p.slice(1))
    if (p === '/api/events') return events(req, res, desks, deskView())
    if (p === '/api/pic') { // preview of a picture that just arrived
      const i = S.items.find(i => i.id === url.searchParams.get('id') && i.saved && PIC.test(i.name)), f = i && await fsp.readFile(i.saved).catch(() => null)
      if (!f) throw new Bad(404, 'Not found.')
      res.writeHead(200, { 'content-type': 'image/' + PIC.exec(i.name)[1].toLowerCase().replace('jpg', 'jpeg'), 'cache-control': 'private, max-age=600' })
      return res.end(f)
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
  if (p === '/api/start') { S.note = ''; await start() }
  else if (p === '/api/stop') await stop()
  else if (p === '/api/ip') { if (S.ips.some(a => a.ip === b.ip)) S.ip = b.ip }
  else if (p === '/api/allow') { if (dev && dev[1].status === 'wait') { dev[1].status = 'ok'; S.used = Date.now() } }
  else if (p === '/api/deny') {
    if (dev) {
      const d = dev[1]
      d.status = 'no'; for (const r of d.sse) put(r, phoneView(d))
      for (const u of [...ups.values()]) if (u.dev === d.id && !u.fin) { if (u.item) u.item.state = 'stopped'; await dropUpload(u, false) }
      for (const i of S.items) if (i.dir === 'out' && i.tag?.startsWith(d.id)) i.run?.destroy()
      setTimeout(() => S.devs.delete(dev[0]), 60e3).unref()
    }
  } else if (p === '/api/text') { const t = String(b.text || '').slice(0, 1e5); if (!t.trim()) throw new Bad(400, 'Nothing to send.'); add({ dir: 'out', kind: 'text', text: t, dev: 'Phone', state: 'done' }) }
  else if (p === '/api/unshare') { const o = S.out.find(o => o.id === b.id); if (o) { S.out = S.out.filter(x => x !== o); for (const i of S.items) if (i.tag?.endsWith(o.id) && i.state !== 'done') { i.state = 'stopped'; i.run?.destroy() } if (!o.kept) await fsp.rm(o.path, { force: true }) } }
  else if (p === '/api/cancel') { const u = [...ups.values()].find(u => u.item?.id === b.id); if (u && !u.fin) { u.item.state = 'stopped'; stoppedJobs.add(u.job); await dropUpload(u) } }
  else if (p === '/api/clear') S.items = S.items.filter(i => i.state === 'active' || i.state === 'paused')
  else if (p === '/api/folder') openPath(INBOX)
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
const openPath = x => execFile(...(process.platform === 'darwin' ? ['open', [x]] : process.platform === 'win32' ? ['explorer.exe', [x]] : ['xdg-open', [x]]), () => {})
const revealPath = x => process.platform === 'darwin' ? execFile('open', ['-R', x], () => {}) : process.platform === 'win32' ? execFile('explorer.exe', ['/select,' + x], () => {}) : openPath(path.dirname(x))

/* ---------- start and stop ---------- */
let turn = Promise.resolve()
const queued = f => (...a) => (turn = turn.catch(() => {}).then(() => f(...a)))
const start = queued(async () => {
  if (S.on) return
  await fsp.mkdir(PARTS, { recursive: true })
  Object.assign(S, { token: id(), pin: digits(6), bad: 0, used: Date.now(), ips: [], items: [] })
  phoneServer = serve(phone)
  S.port = await listen(phoneServer, PHONE_PORT, '0.0.0.0')
  S.on = true; addresses(); push()
})
const stop = queued(async (note = '') => {
  if (!S.on) return
  S.on = false; S.note = note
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
if (running?.app === 'nexus-share') { console.log('NEXUS share is already running.'); show(`http://127.0.0.1:${DESK_PORT}/`); setTimeout(() => process.exit(), 500) } else {
  await sweep(); await start()
  const at = `http://127.0.0.1:${await listen(serve(desk), DESK_PORT, '127.0.0.1')}/`
  console.log(`NEXUS share is running.\n  Laptop page : ${at}\n  Desktop     : ${at}desktop\n  Files go to : ${INBOX}\n  Stop        : Ctrl+C`)
  show(at)
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, async () => { await stop(); process.exit() })
}
