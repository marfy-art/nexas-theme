// node android/test/near.mjs : phone to phone over a line that keeps breaking, the NFC code, and the files of a phone on the real laptop server.
import { execFileSync, spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { crc32 } from 'node:zlib'
import { build, java } from './fake/build.mjs'
const here = path.dirname(fileURLToPath(import.meta.url)), D = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-near-')), at = (...p) => path.join(D, ...p), wait = ms => new Promise(r => setTimeout(r, ms)), kids = []
let bad = 0; const check = (ok, what) => { console.log((ok ? 'ok      ' : 'FAILED  ') + what); if (!ok) bad++ }, same = (a, b) => fs.existsSync(b) && fs.readFileSync(a).equals(fs.readFileSync(b))
const start = (run, ...a) => { const c = spawn(java('java'), [...run, 'app.nexus.share.NearTest', ...a]); c.out = ''; c.stdout.on('data', x => (c.out += x)); c.stderr.on('data', x => (c.out += x)); c.until = async re => { for (let i = 0; i < 900; i++) { const m = re.exec(c.out); if (m) return m; await wait(50) } throw new Error('no ' + re + ' in: ' + c.out) }; kids.push(c); return c }
const ask = (port, p, o = {}) => new Promise((ok, no) => { const r = http.request({ host: '127.0.0.1', port, path: p, method: o.method || 'GET', headers: { ...o.headers, ...(o.body !== undefined && { 'content-length': Buffer.byteLength(o.body) }) } }, x => { const b = []; x.on('data', d => b.push(d)); x.on('end', () => ok({ s: x.statusCode, h: x.headers, b: Buffer.concat(b) })) }); r.on('error', no); r.end(o.body) })
try {
  const run = build(D, 'NearTest.java', 'CardTest.java'), make = (n, size) => { fs.mkdirSync(path.dirname(at(n)), { recursive: true }); fs.writeFileSync(at(n), crypto.randomBytes(size)); return at(n) }
  console.log(execFileSync(java('java'), [...run, 'app.nexus.share.CardTest'], { encoding: 'utf8' }).trim())

  const phones = async () => {
    const one = make('host/offer-big', 60e6), txt = make('host/offer-small', 9); make('host/offer-none', 10)
    const s = start(run, 'serve', at('host')), [, port, token] = await s.until(/PORT (\d+) (\S+)/), P = +port, post = (p, b, h) => ask(P, p, { method: 'POST', body: typeof b === 'string' ? b : JSON.stringify(b), headers: h })
    check((await post('/api/join', { token: 'x'.repeat(22), client: 'a' })).s === 403, 'a wrong code is refused'); check((await ask(P, '/f/big')).s === 401 && (await post('/api/up', {})).s === 401, 'nothing without joining'); check((await ask(P, '/api/hello', { headers: { host: 'evil.example' } })).s === 403 && (await post('/api/join', { token, client: 'a' }, { origin: 'http://evil.example' })).s === 403, 'websites cannot reach it')
    const j = await post('/api/join', { token, client: 'phone2', name: 'Two' }), cookie = j.h['set-cookie'][0].split(';')[0], h = { cookie }; check(j.s === 200, 'the right code joins'); check((await post('/api/join', { token, client: 'phone3' })).s === 403, 'a second phone cannot use the same code')
    for (const x of ['big photo.bin', 'small a.txt', 'none gone.bin']) s.stdin.write(`offer ${x.replace(' ', ' ').split(' ')[0]} ${x.split(' ').slice(1).join('_')}\n`); s.stdin.write('drop none\nsay\n'); await s.until(/DID say/)
    const ev = await new Promise((ok, no) => { const r = http.get({ host: '127.0.0.1', port: P, path: '/api/events', headers: h }, x => { let b = ''; x.on('data', d => { b += d; if (b.includes('\n\n')) { ok(JSON.parse(b.split('\n\n')[0].slice(6))); r.destroy() } }) }); r.on('error', e => e.code !== 'ECONNRESET' && no(e)) })
    check(ev.peer && ev.laptop === 'Phone "one"' && ev.out.length === 2 && ev.texts[0].text === 'hello & <b>', 'the other phone sees what is offered')
    const b = Buffer.from('1234'), up = JSON.parse((await post('/api/up', { name: '..\\../ev:il.txt', dir: '../../x', size: 4, job: 'j' }, h)).b); check((await ask(P, `/api/up/${up.id}?at=0&crc=1`, { method: 'PUT', body: b, headers: h })).s === 422, 'a damaged piece is refused')
    check(JSON.parse((await ask(P, `/api/up/${up.id}?at=0&crc=${crc32(b)}`, { method: 'PUT', body: b, headers: h })).b).done && fs.readdirSync(D).every(n => !/ev/.test(n)) && !fs.existsSync(at('x')), 'names cannot leave the folder'); await post('/api/text', { text: 'hi' }, h)
    // the line dies every now and then
    let cuts = 0; const socks = new Set(), line = net.createServer(a => { const b = net.connect(P, '127.0.0.1'); socks.add(a); a.pipe(b); b.pipe(a); for (const [x, y] of [[a, b], [b, a]]) { x.on('error', () => {}); x.on('close', () => { y.destroy(); socks.delete(a) }) } }); await new Promise(r => line.listen(0, '127.0.0.1', r)); const cutter = setInterval(() => { if (socks.size && cuts < 8) { cuts++; for (const x of socks) x.destroy() } }, 260)
    const a = make('send/a.bin', 80e6), nil = make('send/nil.txt', 0), c = start(run.map(x => x.replace('nexus.test=' + at('phone'), 'nexus.test=' + at('two'))), 'join', 'http://127.0.0.1:' + line.address().port, cookie, 'big:photo.bin', 'small:a.txt', 'none:gone.bin', '--', a, nil); const r = await c.until(/RESULT.*/); clearInterval(cutter); console.log(r[0]); line.close(); for (const x of socks) x.destroy()
    check(cuts > 2, `the line broke ${cuts} times`); check(same(a, at('host', 'a.bin')) && same(nil, at('host', 'nil.txt')), 'sent files arrived whole'); check(same(one, at('two', 'Download', 'NEXUS', 'photo.bin')) && same(txt, at('two', 'Download', 'NEXUS', 'a.txt')), 'taken files arrived whole, once'); check(/none=-1This file is no longer shared/.test(r[0]) && fs.readdirSync(at('two', 'Download', 'NEXUS')).length === 2, 'a file that was taken back is not saved')
    s.stdin.write('stop\n'); const e = await s.until(/END.*/); check(/photo\.bin=done/.test(e[0]) && /in=hi/.test(e[0]) && /a\.bin=done/.test(e[0]), 'the sender knows what arrived'); await wait(300); check(await ask(P, '/api/hello').then(() => false, () => true), 'closed afterwards')
  }
  const laptop = async () => {
    const PP = 24000 + (process.pid % 4000) * 2, desk = `http://127.0.0.1:${PP + 1}`, H = { 'x-nexus': '1' }, home = at('home'); fs.mkdirSync(path.join(home, 'Documents'), { recursive: true }); make('phone/DCIM/Trip/p.jpg', 3e6); make('phone/DCIM/Trip/q.txt', 20); make('phone/.hidden', 3); make('home/Documents/Set/in/deep.bin', 5e6)
    kids.push(spawn(process.execPath, [path.join(here, '..', '..', 'share', 'server.mjs'), '--no-open'], { env: { ...process.env, NEXUS_DIR: at('in'), NEXUS_HOME: home, NEXUS_APPS: 'fake', NEXUS_HOTSPOT: 'fake', NEXUS_PHONE_PORT: PP, NEXUS_DESK_PORT: PP + 1 }, stdio: 'ignore' })); for (let i = 0; i < 80; i++) try { await fetch(desk + '/api/hello'); break } catch { await wait(100) }
    const get = async u => (await fetch(desk + '/api/' + u)).json(), say = async (u, b) => { const r = await fetch(desk + '/api/' + u, { method: 'POST', headers: H, body: JSON.stringify(b) }); return { s: r.status, ...await r.json() } }, state = async () => { const r = await fetch(desk + '/api/events'), rd = r.body.getReader(); let s = ''; while (!s.includes('\n\n')) s += new TextDecoder().decode((await rd.read()).value); await rd.cancel(); return JSON.parse(s.split('\n\n')[0].slice(6)) }
    const j = await fetch(`http://127.0.0.1:${PP}/api/join`, { method: 'POST', body: JSON.stringify({ pin: (await state()).pin, client: 'far' }) }), cookie = j.headers.get('set-cookie').split(';')[0]; await say('allow', { id: (await state()).devs[0].id })
    const f = start(run, 'far', `http://127.0.0.1:${PP}`, cookie); await f.until(/FAR/); let ph; for (let i = 0; i < 60 && !ph; i++) { ph = (await get('places')).phones[0]; await wait(50) }
    const go = async (id, n) => (await get('dir?id=' + id)).items.find(x => x.name === n), sto = await go(ph.id, 'Phone storage'), root = await get('dir?id=' + sto.id), dcim = root.items.find(x => x.name === 'DCIM'), trip = await go(dcim.id, 'Trip'), l = await get('dir?id=' + trip.id)
    check(ph.name === 'Test phone' && !root.items.some(x => /hidden/.test(x.name)) && l.items.length === 2 && l.crumbs.map(c => c.name).join('/') === 'Test phone/Phone storage/DCIM/Trip', 'the laptop walks through the folders of the phone'); check((await get(`find?id=${sto.id}&q=p.jp`)).items[0]?.in === 'Trip', 'and finds a file in them')
    const until = async t => { for (let i = 0; i < 200; i++) { if (t()) return true; await wait(50) } return false }, docs = path.join(home, 'Documents')
    await say('file', { do: 'drop', ids: [trip.id], dir: 'docs' }); check(await until(() => same(at('phone/DCIM/Trip/p.jpg'), path.join(docs, 'Trip', 'p.jpg')) && same(at('phone/DCIM/Trip/q.txt'), path.join(docs, 'Trip', 'q.txt'))), 'a folder of the phone is saved in the folder that was picked')
    await say('file', { do: 'drop', ids: [(await go('docs', 'Set')).id], dir: dcim.id }); check(await until(() => same(at('home/Documents/Set/in/deep.bin'), at('phone/DCIM/Set/in/deep.bin'))), 'a folder of the laptop is saved in the folder of the phone'); await wait(200); check(!fs.readdirSync(at('phone/DCIM/Set/in')).some(n => n.startsWith('.nexus')), 'no half files stay')
    const nd = await say('file', { do: 'newdir', dir: dcim.id }), rn = await say('file', { do: 'rename', ids: [nd.id], name: 'Mine' }); check(rn.id && fs.existsSync(at('phone/DCIM/Mine')), 'new folder and rename'); check((await say('file', { do: 'rename', ids: [rn.id], name: 'Trip' })).s === 409 && (await say('file', { do: 'rename', ids: [sto.id], name: 'x' })).s === 409 && (await say('file', { do: 'delete', ids: [trip.id] })).s === 409 && fs.existsSync(at('phone/DCIM/Trip/p.jpg')), 'nothing is written over or deleted')
    f.stdin.end(); await wait(700); check(!(await get('places')).phones.length, 'switched off on the phone: gone on the laptop')
  }
  for (const r of await Promise.allSettled([phones(), laptop()])) if (r.status === 'rejected') check(false, r.reason.stack)
} finally { for (const k of kids) k.kill(); await wait(400); fs.rmSync(D, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) }
console.log(bad ? bad + ' FAILED' : 'ALL OK'); process.exit(bad ? 1 : 0)
