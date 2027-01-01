// Run: node --test share/test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { cleanDir, cleanName, parseRange, pickAddresses } from './util.mjs'
import { wifiText } from './hotspot.mjs'
import dns from 'node:dns/promises'
import { isCheck, openPortal } from './portal.mjs'
import { zip } from './ui/zip.js'

const here = path.dirname(fileURLToPath(import.meta.url)), DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-test-'))
const PICK = path.join(DIR, 'ছবি folder')
const PP = 20000 + (process.pid % 12000) * 2, DP = PP + 1, P = `http://127.0.0.1:${PP}`, D = `http://127.0.0.1:${DP}`
const wait = ms => new Promise(r => setTimeout(r, ms))
const MASTER = crypto.randomBytes(32)
let child
async function boot() {
  child = spawn(process.execPath, [path.join(here, 'server.mjs'), '--no-open'], { env: { ...process.env, NEXUS_DIR: DIR, NEXUS_KEY: MASTER.toString('base64url'), NEXUS_PICK: PICK, NEXUS_HOTSPOT: 'fake', NEXUS_APPS: 'fake', NEXUS_HOME: path.join(DIR, 'home'), NEXUS_DESKTOP: path.join(path.dirname(fileURLToPath(import.meta.url)), 'ui'), NEXUS_PHONE_PORT: PP, NEXUS_DESK_PORT: DP }, stdio: ['ignore', 'pipe', 'inherit'] })
  for (let i = 0; i < 50; i++) { try { await fetch(D + '/api/hello'); return } catch { await wait(100) } }
  throw new Error('server did not start')
}
const halt = sig => new Promise(r => { child.once('exit', r); child.kill(sig) })
async function state() { // first message of the laptop's live feed
  const r = await fetch(D + '/api/events'), rd = r.body.getReader(); let s = ''
  while (!s.includes('\n\n')) s += new TextDecoder().decode((await rd.read()).value)
  await rd.cancel(); return JSON.parse(s.split('\n\n')[0].slice(6))
}
const desk = (p, b = {}) => fetch(D + '/api/' + p, { method: 'POST', headers: { 'x-nexus': '1' }, body: JSON.stringify(b) })
let cookie = ''
const ph = (p, o = {}) => fetch(P + p, { ...o, headers: { cookie, ...o.headers } })
async function pair(client = 'c1', allow = true) {
  const { pin } = await state()
  const r = await fetch(P + '/api/join', { method: 'POST', body: JSON.stringify({ pin, client }) }); assert.equal(r.status, 200)
  cookie = r.headers.get('set-cookie').split(';')[0]
  if (allow) for (const d of (await state()).devs) if (d.status === 'wait') await desk('allow', { id: d.id })
}
const begin = (name, size, job, mtime = 1) => ph('/api/up', { method: 'POST', body: JSON.stringify({ name, size, mtime, job }) }).then(async r => ({ code: r.status, ...(await r.json()) }))
const piece = (id, at, buf, crc = zlib.crc32(buf)) => ph(`/api/up/${id}?at=${at}&crc=${crc}`, { method: 'PUT', body: buf }).then(async r => ({ code: r.status, ...(await r.json()) }))
async function sendAll(name, buf, job, s) {
  s ??= await begin(name, buf.length, job)
  while (!s.done) { const b = buf.subarray(s.offset, s.offset + (4 << 20)); s = { id: s.id, ...(await piece(s.id, s.offset, b)) }; assert.equal(s.code, 200) }
  return s
}
const cut = (id, at, buf, send) => new Promise(r => { // sends part of a piece, then the line dies
  const q = http.request(`${P}/api/up/${id}?at=${at}&crc=1`, { method: 'PUT', headers: { cookie, 'content-length': buf.length } }); q.on('error', () => {})
  q.write(buf.subarray(0, send), () => setTimeout(() => { q.destroy(); setTimeout(r, 150) }, 100))
})
const raw = (port, p, headers, method = 'GET') => new Promise((ok, no) => { const q = http.request({ host: '127.0.0.1', port, path: p, method, headers }, r => { r.resume(); ok(r.statusCode) }); q.on('error', no); q.end() })

test.before(boot)
test.after(async () => { await halt('SIGTERM'); fs.rmSync(DIR, { recursive: true, force: true }) })

test('file names are made safe', () => {
  assert.equal(cleanName('../../etc/passwd'), 'passwd'); assert.equal(cleanName('..\\..\\a.exe'), 'a.exe'); assert.equal(cleanName('..'), 'file'); assert.equal(cleanName(''), 'file')
  assert.equal(cleanName('.bashrc'), 'bashrc'); assert.equal(cleanName('CON.txt'), '_CON.txt'); assert.equal(cleanName('a:b?.txt. '), 'a_b_.txt'); assert.equal(cleanName('photo\u202Egpj.exe'), 'photo_gpj.exe')
  assert.equal(cleanName('ছবি ১.jpg'), 'ছবি ১.jpg'.normalize('NFC'))
  const long = cleanName('ক'.repeat(300) + '.jpg'); assert.ok(Buffer.byteLength(long) <= 180 && long.endsWith('.jpg'))
})
test('ranges and addresses', () => {
  assert.deepEqual(parseRange('bytes=5-', 10), [5, 9]); assert.deepEqual(parseRange('bytes=-3', 10), [7, 9]); assert.equal(parseRange('bytes=10-', 10), false); assert.equal(parseRange('x', 10), null)
  const a = (address, internal = false) => [{ family: 'IPv4', address, internal }]
  assert.deepEqual(pickAddresses({ lo: a('127.0.0.1', true), 'vEthernet (WSL)': a('172.20.0.1'), Ethernet: a('10.0.0.2'), 'Wi-Fi': a('192.168.0.5'), utun3: a('100.64.0.1') }).map(x => x.ip), ['192.168.0.5', '10.0.0.2'])
})
test('strangers are kept out', async () => {
  assert.equal((await fetch(P + '/api/up', { method: 'POST', body: '{}' })).status, 401)
  assert.equal(await raw(PP, '/', { host: 'evil.example' }), 403)
  assert.equal(await raw(DP, '/api/events', { host: 'evil.example' }), 403)
  assert.equal(await raw(DP, '/api/stop', { origin: 'http://evil.example' }, 'POST'), 403)
  assert.equal((await fetch(D + '/api/allow', { method: 'POST', body: '{}' })).status, 403)
  assert.equal((await fetch(P + '/../server.mjs')).status, 401)
  assert.equal((await fetch(P + '/api/join', { method: 'POST', body: '{"token":"nope"}' })).status, 403)
  await pair('c0', false)
  assert.equal((await begin('a.txt', 3, 'x')).code, 403, 'not allowed yet')
  await desk('deny', { id: (await state()).devs[0].id }); assert.equal((await begin('a.txt', 3, 'x')).code, 403)
})
test('PIN changes after 5 wrong tries', async () => {
  const { pin } = await state(), wrong = pin === '000000' ? '111111' : '000000'
  for (let i = 0; i < 5; i++) assert.equal((await fetch(P + '/api/join', { method: 'POST', body: JSON.stringify({ pin: wrong }) })).status, 403)
  assert.notEqual((await state()).pin, pin)
})
const big = crypto.randomBytes(11 << 20)
test('phone to laptop: cut line, damaged piece, second line, then complete', async () => {
  await pair()
  const s = await begin('../ছবি.bin', big.length, 'j1'); assert.equal(s.offset, 0)
  let r = await piece(s.id, 0, big.subarray(0, 4 << 20)); assert.equal(r.offset, 4 << 20)
  await cut(s.id, 4 << 20, big.subarray(4 << 20, 8 << 20), 1 << 20)
  assert.equal((await state()).items.at(-1).state, 'paused')
  assert.equal((await begin('../ছবি.bin', big.length, 'j1')).offset, 4 << 20, 'goes on from the last good piece')
  assert.equal((await piece(s.id, 4 << 20, big.subarray(4 << 20, 8 << 20), 7)).code, 422, 'damaged piece refused')
  r = await piece(s.id, 0, big.subarray(0, 4 << 20)); assert.equal(r.code, 409); assert.equal(r.offset, 4 << 20)
  // a half-open old line must not block a new one
  const q = http.request(`${P}/api/up/${s.id}?at=${4 << 20}&crc=1`, { method: 'PUT', headers: { cookie, 'content-length': 4 << 20 } }); q.on('error', () => {}); q.write(Buffer.alloc(9999)); await wait(100)
  const e = await sendAll('', big, 'j1', { id: s.id, offset: 4 << 20 })
  assert.equal(e.saved, 'ছবি.bin'.normalize('NFC')); assert.ok(fs.readFileSync(path.join(DIR, e.saved)).equals(big))
  assert.deepEqual(await begin('../ছবি.bin', big.length, 'j1'), { code: 200, done: true, saved: e.saved }, 'lost answer does not make a copy')
  assert.equal((await sendAll('../ছবি.bin', big, 'j2')).saved, 'ছবি (1).bin'.normalize('NFC'), 'never overwrites')
})
test('pieces over several lines, in any order', async () => {
  const M = 1 << 20, p = (a, b) => big.subarray(a * M, b * M)
  const s = await begin('lanes.bin', big.length, 'l1')
  const r = await Promise.all([piece(s.id, 8 * M, p(8, 11)), piece(s.id, 4 * M, p(4, 8))])
  assert.deepEqual(r.map(x => [x.code, x.offset]), [[200, 0], [200, 0]])
  const again = await begin('lanes.bin', big.length, 'l1'); assert.equal(again.offset, 0); assert.deepEqual(again.have, [[4 * M, 8 * M], [8 * M, 11 * M]])
  assert.equal((await state()).items.at(-1).live, 7 * M)
  assert.equal((await piece(s.id, 5 * M, p(5, 6))).code, 409, 'a saved piece is not taken twice')
  const [a, b] = await Promise.all([piece(s.id, 0, p(0, 2)), piece(s.id, 2 * M, p(2, 4))])
  assert.ok(a.done || b.done); assert.ok(fs.readFileSync(path.join(DIR, 'lanes.bin')).equals(big))
})
test('whole folders', async () => {
  assert.equal(cleanDir('../../Trip//day 1/..\\x'), 'file/file/Trip/day 1/file/x'); assert.equal(cleanDir('/C:/a'), 'C_/a'); assert.equal(cleanDir(undefined), '')
  const put = async (dir, name, text, job) => { const b = Buffer.from(text), r = await ph('/api/up', { method: 'POST', body: JSON.stringify({ name, dir, size: b.length, mtime: 1, job }) }), s = await r.json(); return r.status === 200 && !s.done ? piece(s.id, 0, b) : { code: r.status, ...s } }
  assert.equal((await put('ভ্রমণ/day 1', 'a.txt', 'one', 'd1')).saved, 'a.txt'); assert.equal((await put('ভ্রমণ/day 2', 'a.txt', 'two', 'd2')).saved, 'a.txt', 'same name in another folder'); assert.equal((await put('../../out', 'b.txt', 'three', 'd3')).code, 200)
  const T = 'ভ্রমণ'.normalize('NFC'); assert.equal(fs.readFileSync(path.join(DIR, T, 'day 1', 'a.txt'), 'utf8'), 'one'); assert.equal(fs.readFileSync(path.join(DIR, T, 'day 2', 'a.txt'), 'utf8'), 'two')
  assert.ok(fs.existsSync(path.join(DIR, 'file', 'file', 'out', 'b.txt')), 'never outside the chosen folder'); assert.equal((await state()).items.at(-1).name, 'file/file/out/b.txt')
})
test('a folder as one zip', async () => {
  const f = (path, data) => ({ path, file: new File([data], 'x', { lastModified: Date.UTC(2026, 5, 1) }) }), z = Buffer.from(await (await zip([f('Trip/ছবি.txt', 'hello'), f('Trip/in/empty', ''), f('Trip/big.bin', big)])).arrayBuffer())
  let p = z.length - 22, n = z.readUInt16LE(p + 10); p = z.readUInt32LE(p + 16); assert.equal(n, 3); const got = {}
  for (; n--;) { assert.equal(z.readUInt32LE(p), 0x02014b50); const size = z.readUInt32LE(p + 24), l = z.readUInt16LE(p + 28), at = z.readUInt32LE(p + 42), b = at + 30 + z.readUInt16LE(at + 26) + z.readUInt16LE(at + 28), d = z.subarray(b, b + size); assert.equal(zlib.crc32(d), z.readUInt32LE(p + 16)); got[z.toString('utf8', p + 46, p + 46 + l)] = d; p += 46 + l + z.readUInt16LE(p + 30) }
  assert.deepEqual(Object.keys(got), ['Trip/ছবি.txt', 'Trip/in/empty', 'Trip/big.bin']); assert.ok(got['Trip/big.bin'].equals(big))
})
test('empty file, huge file, cancel', async () => {
  assert.equal((await begin('empty.txt', 0, 'j3')).saved, 'empty.txt'); assert.equal(fs.statSync(path.join(DIR, 'empty.txt')).size, 0)
  assert.equal((await begin('huge', 9e15, 'j4')).code, 507)
  const s = await begin('c.bin', big.length, 'j5'); await piece(s.id, 0, big.subarray(0, 4 << 20))
  await desk('cancel', { id: (await state()).items.at(-1).id })
  assert.equal((await piece(s.id, 4 << 20, big.subarray(4 << 20, 8 << 20))).code, 410)
  assert.equal((await begin('c.bin', big.length, 'j5')).code, 410, 'a phone that missed the answer cannot restart it')
  assert.deepEqual(fs.readdirSync(path.join(DIR, '.nexus-parts')), [])
  assert.equal((await begin('c.bin', big.length, 'j6')).offset, 0, 'picking the file again starts fresh')
})
test('laptop to phone: full, resumed, removed', async () => {
  const name = 'রিপোর্ট "1".pdf'
  assert.equal((await fetch(D + '/api/out?name=' + encodeURIComponent(name), { method: 'POST', headers: { 'x-nexus': '1' }, body: big })).status, 200)
  const f = (await state()).out[0], u = '/f/' + f.id
  let r = await ph(u); assert.match(r.headers.get('content-disposition'), /^attachment;/); assert.ok(Buffer.from(await r.arrayBuffer()).equals(big))
  for (let i = 0; i < 40 && (await state()).items.at(-1).state !== 'done'; i++) await wait(50) // the phone has the last byte a moment before the laptop notes it
  assert.equal((await state()).items.at(-1).state, 'done')
  r = await ph(u, { headers: { range: 'bytes=5000000-', 'if-range': r.headers.get('etag') } }); assert.equal(r.status, 206); assert.ok(Buffer.from(await r.arrayBuffer()).equals(big.subarray(5e6)))
  assert.equal((await fetch(P + u)).status, 401)
  await desk('unshare', { id: f.id }); assert.equal((await ph(u)).status, 404)
})
test('desktop page, and sending a received file back', async () => {
  const page = await fetch(D + '/desktop'); assert.equal(page.status, 200); assert.match(await page.text(), /NEXUS desktop prototype/)
  assert.equal((await fetch(P + '/desktop')).status, 401, 'phones cannot open the desktop')
  await sendAll('back.png', big.subarray(0, 5000), 'b1')
  const i = (await state()).items.at(-1); assert.equal(i.pic, true)
  assert.equal((await fetch(D + '/api/pic?id=' + i.id)).headers.get('content-type'), 'image/png')
  await desk('reshare', { id: i.id }); await desk('reshare', { id: i.id })
  const out = (await state()).out; assert.equal(out.length, 1)
  assert.equal((await (await ph('/f/' + out[0].id)).arrayBuffer()).byteLength, 5000)
  await desk('unshare', { id: out[0].id }); assert.ok(fs.existsSync(path.join(DIR, 'back.png')), 'the real file is never deleted')
  assert.equal((await desk('reshare', { id: 'nope' })).status, 404)
})
test('text both ways', async () => {
  await ph('/api/text', { method: 'POST', body: '{"text":"<b>hi</b>"}' }); assert.equal((await state()).items.at(-1).text, '<b>hi</b>')
  assert.equal((await desk('text', { text: 'link' })).status, 200)
})
test('goes on after the laptop app crashed', async () => {
  const s = await begin('crash.bin', big.length, 'k1'); await piece(s.id, 0, big.subarray(0, 4 << 20))
  await halt('SIGKILL'); await boot()
  assert.equal((await begin('crash.bin', big.length, 'k1')).code, 401, 'old phones must connect again')
  await pair()
  const t = await begin('crash.bin', big.length, 'k2'); assert.equal(t.offset, 4 << 20)
  await sendAll('', big, 'k2', t); assert.ok(fs.readFileSync(path.join(DIR, 'crash.bin')).equals(big))
})
test('files go to the folder the user picks', async () => {
  for (const i of (await state()).items) if (/active|paused/.test(i.state)) await desk('cancel', { id: i.id })
  const s = await begin('wait.bin', big.length, 'f1'); await piece(s.id, 0, big.subarray(0, 4 << 20))
  assert.equal((await desk('pickdir')).status, 409, 'not in the middle of a transfer'); await desk('cancel', { id: (await state()).items.at(-1).id })
  const was = (await state()).folder
  assert.equal((await desk('pickdir')).status, 200); assert.equal((await state()).folder, PICK); assert.equal(was, DIR)
  const e = await sendAll('picked.bin', big, 'f2'); assert.ok(fs.readFileSync(path.join(PICK, e.saved)).equals(big)); assert.ok(!fs.existsSync(path.join(DIR, 'picked.bin')))
  assert.equal((await fetch(P + '/api/pickdir', { method: 'POST', body: '{}' })).status, 401, 'phones cannot change it')
})
test('page opens by itself on a phone that joins', async () => {
  assert.ok(isCheck('connectivitycheck.gstatic.com') && isCheck('captive.apple.com')); assert.ok(!isCheck('mail.google.com') && !isCheck('example.com') && !isCheck('www.google.com.evil.example'))
  let busy = true
  const p = await openPortal({ ip: '127.0.0.1', page: () => 'http://127.0.0.1:1/#t', busy: () => busy, dnsPort: PP + 7, webPort: PP + 9 })
  try {
    const r = new dns.Resolver({ timeout: 2000, tries: 1 }); r.setServers(['127.0.0.1:' + (PP + 7)])
    assert.deepEqual(await r.resolve4('connectivitycheck.gstatic.com'), ['127.0.0.1']); await assert.rejects(r.resolve6('connectivitycheck.gstatic.com'), { code: 'ENODATA' })
    const ask = () => fetch(`http://127.0.0.1:${PP + 9}/generate_204`, { redirect: 'manual' })
    let a = await ask(); assert.equal(a.status, 302); assert.equal(a.headers.get('location'), 'http://127.0.0.1:1/#t')
    p.free('127.0.0.1'); assert.equal((await ask()).status, 204, 'then the phone has normal internet')
    p.forget(); assert.equal((await ask()).status, 302, 'and again after it joins anew')
  } finally { p.close() }
})
test('own Wi-Fi: only after a yes, off together with sharing', async () => {
  assert.equal(wifiText('Test; Wi-Fi', 'secret:12'), 'WIFI:T:WPA;S:Test\\; Wi-Fi;P:secret\\:12;;')
  const until = async want => { for (let i = 0; i < 60; i++) { const h = (await state()).hotspot; if (h.state === want) return h; await wait(100) } assert.fail('never became ' + want) }
  let h = (await state()).hotspot; assert.equal(h.can, true); assert.equal(h.allow, null); assert.equal(h.state, 'off'); assert.equal(h.pass, undefined)
  assert.equal((await fetch(P + '/api/hotspot', { method: 'POST', body: '{"allow":true}' })).status, 401, 'phones cannot switch it')
  assert.equal((await desk('hotspot', {})).status, 400)
  if (!(await state()).ips.length) return // this computer has no network to pretend with
  await desk('hotspot', { allow: true }); h = await until('on'); assert.equal(h.ssid, 'Test; Wi-Fi'); assert.match(h.qr, /^<svg/)
  await desk('stop'); await until('off'); await desk('start'); await until('on')
  await desk('hotspot', { allow: false }); await until('off')
})
test('real apps: only from the list, only from the laptop page', async () => {
  const l = await (await fetch(D + '/api/apps')).json(); assert.equal(l.can, true); assert.equal(l.apps[1].name, 'আমার tool')
  assert.equal((await desk('launch', { id: l.apps[1].id })).status, 200); assert.equal((await desk('launch', { id: 'C:\\Windows\\System32\\cmd.exe' })).status, 404); assert.equal((await desk('launch', {})).status, 404)
  assert.equal((await desk('launch', { site: 'behance.net/me' })).status, 200); for (const site of ['file:///c:/x', 'a b.com', 'localhost', 'me@evil.com', '../x']) assert.equal((await desk('launch', { site })).status, 404, site)
  assert.equal((await fetch(D + '/api/launch', { method: 'POST', body: JSON.stringify({ id: l.apps[0].id }) })).status, 403, 'other websites cannot'); assert.equal((await fetch(P + '/api/launch', { method: 'POST', body: '{}' })).status, 401, 'phones cannot'); assert.equal((await fetch(P + '/api/apps')).status, 401)
})
test('the real desktop: listed without paths, opened only from the list', async () => {
  const { items } = await (await fetch(D + '/api/desktop')).json(), f = items.find(i => i.name === 'phone.html'); assert.ok(f); assert.equal(f.file, undefined)
  assert.equal((await desk('launch', { item: f.id })).status, 200); for (const item of ['../server.mjs', 'd000000000000', 'C:\\Windows']) assert.equal((await desk('launch', { item })).status, 404, item)
  assert.equal((await desk('launch', { place: 'files' })).status, 200); for (const place of ['cmd.exe', 'constructor']) assert.equal((await desk('launch', { place })).status, 404, place)
  assert.equal((await fetch(P + '/api/desktop')).status, 401, 'phones cannot')
})
test('Windows controls: only known ones, only from the laptop page', async () => {
  assert.equal((await fetch(D + '/api/pc')).status, 200); assert.equal((await fetch(P + '/api/pc')).status, 401, 'phones cannot')
  for (const b of [{ do: 'vol', v: 40 }, { do: 'play' }, { do: 'show', v: '123' }]) assert.equal((await desk('pc', b)).status, 200, b.do)
  assert.equal((await (await fetch(D + '/api/nets')).json()).nets[0].ssid, 'Test net'); assert.equal((await fetch(P + '/api/nets')).status, 401); assert.equal((await fetch(D + '/api/thumb?id=../x')).status, 404)
  assert.equal((await desk('pc', { do: 'join', v: 'Test net', pass: 'long enough' })).status, 200); for (const b of [{ v: 'Test net', pass: 'short' }, { v: 'a\tb' }, { v: 'x'.repeat(33) }, {}]) assert.equal((await desk('pc', { do: 'join', ...b })).status, 400, JSON.stringify(b))
  for (const b of [{ do: 'vol', v: '4\nlock\t' }, { do: 'vol', v: -1 }, { do: 'format' }, { do: 'constructor' }, { do: 'wifi', v: 'x' }, {}]) assert.equal((await desk('pc', b)).status, 404, JSON.stringify(b))
  assert.equal((await fetch(D + '/api/pc', { method: 'POST', body: '{"do":"lock"}' })).status, 403, 'other websites cannot')
  const pw = v => fetch(D + '/api/pc', { method: 'POST', headers: { 'x-nexus': '1' }, body: JSON.stringify({ do: 'power', v }) }).then(r => r.status); assert.equal(await pw('sleep'), 200); assert.equal(await pw('off /f'), 404)
  // every Windows page that search offers is one the server knows
  const page = fs.readFileSync(path.join(here, '..', 'index.html'), 'utf8'), l = new Function('return ' + /const WSET=(\[\[.*\]\]);/.exec(page)[1])(); assert.ok(l.length > 30)
  for (const [k] of l) assert.equal((await fetch(D + '/api/launch', { method: 'POST', headers: { 'x-nexus': '1' }, body: JSON.stringify({ place: k }) })).status, 200, k)
})
test('right-click on the desktop: ids only, safe names, only from the laptop page', async () => {
  const { items } = await (await fetch(D + '/api/desktop')).json(), id = items.find(i => i.name === 'phone.html').id, other = items.find(i => i.name === 'desk.html').name
  for (const b of [{ do: 'copy', ids: [id] }, { do: 'props', ids: [id] }, { do: 'paste' }, { do: 'rename', ids: [id], name: 'phone.html' }]) assert.equal((await desk('file', b)).status, 200, b.do)
  for (const b of [{ do: 'delete', ids: [] }, { do: 'delete', ids: ['C:\\Windows'] }, { do: 'delete', ids: 'x' }, { do: 'format', ids: [id] }, { do: 'rename', ids: [id], name: '..\\x' }, { do: 'rename', ids: [id], name: 'a/b' }, { do: 'rename', ids: [id], name: 'nul.txt' }, { do: 'rename', ids: [id], name: other }]) assert.equal((await desk('file', b)).status, 409, JSON.stringify(b))
  assert.equal((await fetch(D + '/api/file', { method: 'POST', body: '{"do":"paste"}' })).status, 403, 'other websites cannot'); assert.equal((await fetch(P + '/api/file', { method: 'POST', body: '{}' })).status, 401, 'phones cannot')
})
test('Files page: folders by number only, fixed folders stay, phones cannot', async () => {
  const docs = path.join(DIR, 'home', 'Documents'); fs.mkdirSync(path.join(docs, 'Deep', 'er'), { recursive: true }); fs.writeFileSync(path.join(docs, 'a.txt'), 'hello'); fs.writeFileSync(path.join(docs, 'Deep', 'er', 'My Plan.txt'), 'x'); fs.writeFileSync(path.join(docs, 'p.png'), 'png'); fs.writeFileSync(path.join(docs, 'desktop.ini'), 'x')
  const get = async u => (await fetch(D + '/api/' + u)).json(), l = await get('dir?id=docs'), by = n => l.items.find(i => i.name === n), file = (b, s) => desk('file', b).then(r => (assert.equal(r.status, s, JSON.stringify(b)), r.json()))
  assert.deepEqual(l.items.map(i => i.name).sort(), ['Deep', 'a.txt', 'p.png']); assert.equal(by('a.txt').size, 5); assert.deepEqual(l.crumbs.map(c => c.name), ['Documents'])
  const home = await get('places'); assert.ok(!JSON.stringify([l, home]).includes('nexus-test-'), 'no path is ever told')
  assert.deepEqual((await get('dir?id=' + by('Deep').id)).crumbs.map(c => c.name), ['Documents', 'Deep']); assert.equal((await get('find?id=docs&q=plan')).items[0].in, 'er')
  for (const id of ['C:%5CWindows', '..', '', 'constructor', 'e0000000000000000']) assert.equal((await get('dir?id=' + id)).error, 'gone', id)
  const made = await file({ do: 'newdir', dir: 'docs' }, 200), moved = await file({ do: 'rename', ids: [made.id], name: 'Mine' }, 200); assert.ok(fs.existsSync(path.join(docs, 'Mine'))); assert.ok(moved.id)
  await file({ do: 'rename', ids: [moved.id], name: '..\\x' }, 409); await file({ do: 'newdir', dir: 'C:\\' }, 409); await file({ do: 'paste', dir: 'docs' }, 200); await file({ do: 'copy', ids: [by('a.txt').id] }, 200)
  for (const what of ['delete', 'cut', 'rename']) await file({ do: what, ids: [home.places.find(p => p.key === 'docs').id], name: 'x' }, 409) // Documents itself is never moved or deleted
  assert.equal((await fetch(D + '/api/view?id=' + by('p.png').id)).headers.get('content-type'), 'image/png'); assert.equal((await fetch(D + '/api/view?id=' + by('a.txt').id)).status, 404, 'only pictures')
  assert.equal((await desk('send', { ids: [by('a.txt').id] })).status, 200); const o = (await state()).out.find(o => o.name === 'a.txt'); assert.ok(o); await desk('unshare', { id: o.id }); assert.ok(fs.existsSync(path.join(docs, 'a.txt')), 'the real file stays'); assert.equal((await desk('send', { ids: [by('Deep').id] })).status, 409)
  const b = await get('bin'); assert.equal(b.items[0].path, undefined); assert.equal((await desk('bin', { do: 'restore', ids: [b.items[0].id] })).status, 200); assert.equal((await desk('bin', { do: 'restore', ids: ['x'] })).status, 409); assert.equal((await desk('bin', { do: 'wipe' })).status, 409)
  for (const u of ['places', 'dir?id=docs', 'find?id=docs&q=plan', 'bin', 'view?id=' + by('p.png').id]) assert.equal((await fetch(P + '/api/' + u)).status, 401, 'phones cannot: ' + u)
  for (const u of ['send', 'bin', 'page']) assert.equal((await fetch(D + '/api/' + u, { method: 'POST', body: '{}' })).status, 403, 'other websites cannot: ' + u)
})
test('Files page: undo, address, pins, ZIP and drag keep to the rules', async () => {
  const docs = path.join(DIR, 'home', 'Documents'); fs.mkdirSync(path.join(docs, 'In'), { recursive: true }); fs.writeFileSync(path.join(docs, 'u.txt'), 'text here'); fs.writeFileSync(path.join(docs, 'keep.txt'), 'mine'); fs.writeFileSync(path.join(docs, '.secret'), 'x')
  const get = async u => (await fetch(D + '/api/' + u)).json(), by = async n => (await get('dir?id=docs')).items.find(i => i.name === n), file = (b, s) => desk('file', b).then(r => (assert.equal(r.status, s, JSON.stringify(b)), r.json())), u = await by('u.txt'), into = await by('In')
  const n = await file({ do: 'rename', ids: [u.id], name: 'v.txt' }, 200); assert.equal((await file({ do: 'undo' }, 200)).undid, 'rename'); assert.ok(fs.existsSync(path.join(docs, 'u.txt')))
  await file({ do: 'rename', ids: [u.id], name: 'w.txt' }, 200); fs.writeFileSync(path.join(docs, 'u.txt'), 'new one'); await file({ do: 'undo' }, 409); assert.equal(fs.readFileSync(path.join(docs, 'u.txt'), 'utf8'), 'new one', 'undo never writes over a file')
  assert.equal((await file({ do: 'drop', ids: [u.id], dir: into.id }, 200)).did, 'move'); await file({ do: 'move', ids: [into.id], dir: into.id }, 409); await file({ do: 'drop', ids: [u.id], dir: 'C:\\' }, 409); await file({ do: 'drop', ids: [], dir: 'docs' }, 409)
  const fixed = (await get('places')).places.find(p => p.key === 'docs').id; for (const what of ['move', 'purge', 'zip']) await file({ do: what, ids: [fixed], dir: 'down' }, 409)
  assert.ok((await file({ do: 'newtxt', dir: 'docs' }, 200)).id); assert.ok((await file({ do: 'zip', ids: [u.id] }, 200)).id); await file({ do: 'eject', ids: [u.id] }, 409)
  assert.equal((await get('dir?id=docs')).items.some(i => i.name === '.secret'), false); assert.equal((await get('dir?id=docs&hid=1')).items.find(i => i.name === '.secret').hid, true); assert.equal((await get('dir?id=docs&hid=1')).items.some(i => i.name === 'desktop.ini'), false)
  const go = async b => { const r = await desk('goto', b); return { s: r.status, ...await r.json() } }, w = await go({ id: 'docs' }); assert.equal(w.path, docs); assert.equal((await go({ path: docs })).id, fixed); const f = await go({ path: '"' + path.join(docs, 'keep.txt') + '"' }); assert.equal(f.id, fixed); assert.equal(f.pick, (await by('keep.txt')).id)
  for (const x of ['\\\\server\\share', 'nothing', '', path.join(docs, 'none')]) assert.equal((await go({ path: x })).s, 404, x)
  assert.equal((await get('peek?id=' + (await by('keep.txt')).id)).text, 'mine'); assert.equal((await get('peek?id=' + (await by('p.png')).id)).text, '')
  assert.equal((await desk('pin', { v: into.id, on: true })).status, 200); assert.deepEqual((await get('places')).pins.map(p => p.name), ['In']); await desk('pin', { v: into.id, on: false }); assert.deepEqual((await get('places')).pins, []); assert.equal((await desk('pin', { v: 'x', on: true })).status, 404)
  assert.ok((await get('tree?id=docs')).items.every(i => i.id && i.name && !i.path)); assert.ok((await get('recent')).items.length)
  for (const x of ['tree?id=docs', 'recent', 'peek?id=' + u.id]) assert.equal((await fetch(P + '/api/' + x)).status, 401, x)
  for (const x of ['goto', 'pin', 'file']) { assert.equal((await fetch(D + '/api/' + x, { method: 'POST', body: '{}' })).status, 403, x); assert.notEqual((await fetch(P + '/api/' + x, { method: 'POST', headers: { 'x-nexus': '1' }, body: '{}' })).status, 200, x) }
})
test('Bluetooth list and taskbar buttons: only known things, only from the laptop page', async () => {
  const say = b => fetch(D + '/api/pc', { method: 'POST', headers: { 'x-nexus': '1' }, body: JSON.stringify({ do: 'blue', ...b }) }).then(r => r.status)
  const l = await (await fetch(D + '/api/blue')).json(); assert.equal(l.devices.length, 2); assert.equal(await say({ v: 'on', id: l.devices[0].id }), 200); assert.equal(await say({ v: 'look' }), 200)
  assert.equal(await say({ v: 'on', id: 'USB#1' }), 400); assert.equal(await say({ v: 'format', id: 'Bluetooth#1' }), 400); assert.equal(await say({ v: 'pair', id: 'Bluetooth\n1' }), 400); assert.equal(await say({ v: 'pair' }), 400)
  assert.notEqual((await fetch(P + '/api/blue')).status, 200, 'phones cannot see it')
  const page = async open => { await fetch(D + '/api/page', { method: 'POST', headers: { 'x-nexus': '1' }, body: JSON.stringify({ open, n: 2, show: true }) }); return (await state()).page }
  let p = await page('share'); assert.equal(p.open, 'share'); assert.equal(p.n, '2'); assert.equal(p.show, true); p = await page('search'); assert.equal(p.open, 'search'); p = await page('javascript:x'); assert.equal(p.open, '')
})
test('through a router: locked with the key from the code', async () => {
  const seal = await import('./seal.mjs'), Seal = new Function(fs.readFileSync(path.join(here, 'ui', 'seal.js'), 'utf8') + ';return Seal')()
  for (const n of [0, 1, 15, 16, 63, 64, 65, 5000]) { const k = crypto.randomBytes(32), d = crypto.randomBytes(n); assert.deepEqual(seal.open(k, Buffer.from(Seal.close(new Uint8Array(k), d, 'x')), 'x'), d); assert.deepEqual(Buffer.from(Seal.open(new Uint8Array(k), seal.close(k, d, 'x'), 'x')), d); assert.equal(seal.open(k, seal.close(k, d, 'x'), 'y'), null) }
  const salt = crypto.randomBytes(12), key = seal.part(MASTER, salt), proof = seal.part(MASTER, seal.TOKEN).subarray(0, 16).toString('base64url')
  const r = await fetch(P + '/api/join', { method: 'POST', body: JSON.stringify({ token: proof, salt: salt.toString('base64url'), client: 'locked' }) }); assert.equal(r.status, 200); const nx = r.headers.get('set-cookie').split(';')[0]
  for (const d of (await state()).devs) if (d.status === 'wait') await desk('allow', { id: d.id })
  assert.ok((await state()).devs.some(d => d.safe))
  const send = (url, method, data, extra = {}) => { const aad = method + ' ' + url, box = extra.box || seal.close(key, data, aad); return fetch(P + url, { method, headers: { cookie: nx }, body: box }) }
  const read = async (r, aad) => JSON.parse(seal.open(key, Buffer.from((await r.json()).x, 'base64url'), 'answer ' + aad))
  assert.equal((await fetch(P + '/api/up', { method: 'POST', headers: { cookie: nx }, body: '{"name":"x","size":1}' })).status, 403, 'a stolen cookie is not enough')
  const buf = crypto.randomBytes(5 << 20), up = await read(await send('/api/up', 'POST', JSON.stringify({ name: 'locked.bin', size: buf.length, mtime: 1, job: 'l1' })), 'POST /api/up'); let end
  for (const at of [0, 4 << 20]) { const u = `/api/up/${up.id}?at=${at}&crc=0`, a = await send(u, 'PUT', buf.subarray(at, at + (4 << 20))); assert.equal(a.status, 200); end = await read(a, 'PUT ' + u) }
  assert.ok(end.done && fs.readFileSync(path.join((await state()).folder, end.saved)).equals(buf))
  const box = seal.close(key, JSON.stringify({ text: 'only once' }), 'POST /api/text'); assert.equal((await send('/api/text', 'POST', '', { box })).status, 200); assert.equal((await send('/api/text', 'POST', '', { box })).status, 403, 'sent again by someone else')
  await fetch(D + '/api/out?name=back.bin', { method: 'POST', headers: { 'x-nexus': '1' }, body: buf }); const f = (await state()).out.find(o => o.name === 'back.bin'), got = []
  for (const at of [0, 4 << 20]) { const u = `/f/${f.id}?at=${at}`; got.push(seal.open(key, Buffer.from(await (await fetch(P + u, { headers: { cookie: nx } })).arrayBuffer()), 'answer GET ' + u)) }
  assert.ok(Buffer.concat(got).equals(buf)); await desk('unshare', { id: f.id })
})
test('the drives on the phone: only after a yes, only on a locked line, files into any folder', async () => {
  const seal = await import('./seal.mjs'), docs = path.join(DIR, 'home', 'Documents'), salt = crypto.randomBytes(12), key = seal.part(MASTER, salt), proof = seal.part(MASTER, seal.TOKEN).subarray(0, 16).toString('base64url')
  await pair('plain'); assert.equal((await ph('/api/box', { method: 'POST', body: '{"do":"ask"}' })).status, 403, 'not with a PIN')
  const nx = (await fetch(P + '/api/join', { method: 'POST', body: JSON.stringify({ token: proof, salt: salt.toString('base64url'), client: 'drives' }) })).headers.get('set-cookie').split(';')[0]; for (const d of (await state()).devs) if (d.status === 'wait') await desk('allow', { id: d.id })
  const call = async (url, method, data) => { const aad = method + ' ' + url, r = await fetch(P + url, { method, headers: { cookie: nx }, body: seal.close(key, Buffer.isBuffer(data) ? data : JSON.stringify(data), aad) }), j = await r.json(); return j.x ? JSON.parse(seal.open(key, Buffer.from(j.x, 'base64url'), 'answer ' + aad)) : { code: r.status, ...j } }, box = b => call('/api/box', 'POST', b)
  assert.equal((await box({ do: 'home' })).code, 403); assert.equal((await box({ do: 'ask' })).box, 'wait'); const dev = (await state()).devs.find(d => d.box === 'wait'); assert.ok(dev)
  await desk('box', { id: dev.id, ok: false }); assert.equal((await box({ do: 'home' })).code, 403); await box({ do: 'ask' }); await desk('box', { id: dev.id, ok: true })
  const home = await box({ do: 'home' }); assert.equal(home.drives.length, 2); const d = home.places.find(p => p.key === 'docs'); fs.mkdirSync(path.join(docs, 'Put'), { recursive: true }); fs.writeFileSync(path.join(docs, 'take.txt'), 'take me')
  for (const id of ['docs', 'e0000000000000000', '..', '']) assert.equal((await box({ do: 'dir', id })).code, 404, id)
  const l = await box({ do: 'dir', id: d.id }), f = l.items.find(i => i.name === 'take.txt'), put = l.items.find(i => i.name === 'Put'); assert.ok(!JSON.stringify([home, l]).includes('nexus-test-'), 'no path is told')
  const u = `/f/${f.id}?at=0`, r = await fetch(P + u, { headers: { cookie: nx } }); assert.equal(seal.open(key, Buffer.from(await r.arrayBuffer()), 'answer GET ' + u).toString(), 'take me'); assert.equal((await ph('/f/' + f.id)).status, 404, 'another phone cannot')
  const up = await call('/api/up', 'POST', { name: 'mine.txt', size: 4, mtime: 1, job: 'd1', to: put.id }); assert.ok((await call(`/api/up/${up.id}?at=0&crc=0`, 'PUT', Buffer.from('mine'))).done); assert.equal(fs.readFileSync(path.join(docs, 'Put', 'mine.txt'), 'utf8'), 'mine')
  assert.equal((await call('/api/up', 'POST', { name: 'x', size: 1, job: 'd2', to: 'e0000000000000000' })).code, 410)
  await desk('box', { id: dev.id, ok: false }); assert.equal((await fetch(P + u, { headers: { cookie: nx } })).status, 404, 'closed again')
})
test('the files of a phone on the laptop', async () => {
  await pair('far'); const post = (p, b) => ph(p, { method: 'POST', body: JSON.stringify(b || {}) }), get = async u => (await fetch(D + '/api/' + u)).json(), file = async b => { const r = await desk('file', b); return { code: r.status, ...await r.json() } }, docs = path.join(DIR, 'home', 'Documents'); let on = true, orders = []
  assert.equal((await get('places')).phones.length, 0); await post('/api/far', { on: true, name: 'My <b>phone</b>' })
  const disk = { '': { crumbs: [], items: [{ id: 's0', name: 'Phone storage', folder: true }] }, s0: { crumbs: [{ id: 's0', name: 'Phone storage' }], items: [{ id: 'a1', name: 'DCIM', folder: true }, { id: 'a2', name: 'x.jpg', size: 3, at: 5 }] } }
  const phone = (async () => { while (on) { const q = await (await post('/api/far/next')).json(); if (!q.do) continue
    if (q.do === 'pic') { await ph('/api/far/tell?n=' + q.n, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: Buffer.from([255, 216, 1]) }); continue }
    if (q.do === 'send' || q.do === 'fetch') orders.push(q); await post('/api/far/tell?n=' + q.n, q.do === 'list' ? disk[q.id] || { error: 'gone' } : q.do === 'mkdir' ? { id: 'n1', name: 'New folder' } : q.do === 'rename' ? { error: 'name' } : {}) } })()
  const p = (await get('places')).phones[0], top = await get('dir?id=' + p.id), s0 = top.items[0], l = await get('dir?id=' + s0.id), pic = l.items.find(i => i.name === 'x.jpg'); assert.equal(top.root, true); assert.deepEqual(l.crumbs.map(c => c.name), ['My <b>phone</b>', 'Phone storage']); assert.equal(l.up, p.id); assert.ok(!JSON.stringify(l).includes('"a2"'))
  assert.equal((await fetch(D + '/api/thumb?id=' + pic.id)).headers.get('content-type'), 'image/jpeg'); assert.equal((await get('dir?id=q0000000000000000')).error, 'gone')
  assert.ok((await file({ do: 'drop', ids: [pic.id], dir: 'docs' })).far); const o = orders.pop(); assert.deepEqual(o.ids, ['a2'])
  const up = await (await post('/api/up', { name: 'x.jpg', size: 3, mtime: 1, job: 'f1', to: o.to })).json(), b = Buffer.from('abc'); assert.equal((await ph(`/api/up/${up.id}?at=0&crc=${zlib.crc32(b)}`, { method: 'PUT', body: b })).status, 200); assert.equal(fs.readFileSync(path.join(docs, 'x.jpg'), 'utf8'), 'abc', 'saved in the folder that was picked')
  await file({ do: 'copy', ids: [pic.id] }); assert.ok((await file({ do: 'paste', dir: 'pics' })).far); assert.notEqual(orders.pop().to, o.to)
  fs.mkdirSync(path.join(docs, 'Trip', 'in'), { recursive: true }); fs.writeFileSync(path.join(docs, 'Trip', 'in', 'z.txt'), 'zzz'); const trip = (await get('dir?id=docs')).items.find(i => i.name === 'Trip'); assert.ok((await file({ do: 'drop', ids: [trip.id], dir: s0.id })).far)
  const g = orders.pop(); assert.equal(g.to, 's0'); assert.equal(g.files[0].dir, 'Trip/in'); assert.equal(await (await ph('/f/' + g.files[0].id)).text(), 'zzz')
  for (const what of ['delete', 'purge', 'cut', 'zip', 'path']) assert.equal((await file({ do: what, ids: [pic.id] })).code, 409, what); assert.equal((await file({ do: 'drop', ids: [trip.id], dir: p.id })).code, 409); assert.equal((await file({ do: 'drop', ids: [trip.id, pic.id], dir: 'docs' })).code, 409)
  assert.ok((await file({ do: 'newdir', dir: s0.id })).id); assert.equal((await file({ do: 'rename', ids: [pic.id], name: 'y.jpg' })).code, 409); assert.equal((await file({ do: 'rename', ids: [pic.id], name: '../y' })).code, 409)
  on = false; await post('/api/far', { on: false }); await phone; assert.equal((await get('dir?id=' + s0.id)).error, 'gone'); assert.equal((await get('places')).phones.length, 0)
})
test('stop closes the phone side', async () => {
  await desk('stop'); await assert.rejects(fetch(P + '/')); assert.equal((await state()).on, false)
  await desk('start'); assert.equal((await fetch(P + '/')).status, 200); assert.equal((await ph('/api/ping', { method: 'POST' })).status, 401)
})
