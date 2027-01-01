// node android/test/send.mjs : builds the app's sending code with the stand-ins, then sends real files to a real NEXUS server through a line that keeps breaking.
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, java } from './fake/build.mjs'
const here = path.dirname(fileURLToPath(import.meta.url))
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-send-')), at = (...p) => path.join(D, ...p), wait = ms => new Promise(r => setTimeout(r, ms))
const PP = 24000 + (process.pid % 4000) * 2, desk = `http://127.0.0.1:${PP + 1}`; let child, bad = 0
const check = (ok, what) => { console.log((ok ? 'ok      ' : 'FAILED  ') + what); if (!ok) bad++ }
try {
  const run = build(D, 'SendTest.java')
  child = spawn(process.execPath, [path.join(here, '..', '..', 'share', 'server.mjs'), '--no-open'], { env: { ...process.env, NEXUS_DIR: at('in'), NEXUS_HOTSPOT: 'fake', NEXUS_PHONE_PORT: PP, NEXUS_DESK_PORT: PP + 1 }, stdio: 'ignore' })
  for (let i = 0; i < 50; i++) try { await fetch(desk + '/api/hello'); break } catch { await wait(100) }
  const state = async () => { const r = await fetch(desk + '/api/events'), rd = r.body.getReader(); let s = ''; while (!s.includes('\n\n')) s += new TextDecoder().decode((await rd.read()).value); await rd.cancel(); return JSON.parse(s.split('\n\n')[0].slice(6)) }
  const j = await fetch(`http://127.0.0.1:${PP}/api/join`, { method: 'POST', body: JSON.stringify({ pin: (await state()).pin, client: 'app' }) }), cookie = j.headers.get('set-cookie').split(';')[0]
  await fetch(desk + '/api/allow', { method: 'POST', headers: { 'x-nexus': '1' }, body: JSON.stringify({ id: (await state()).devs[0].id }) })
  // a line that dies every now and then
  let cuts = 0, breaking = true; const socks = new Set(), line = net.createServer(a => { const b = net.connect(PP, '127.0.0.1'); socks.add(a); a.pipe(b); b.pipe(a); for (const [x, y] of [[a, b], [b, a]]) { x.on('error', () => {}); x.on('close', () => { y.destroy(); socks.delete(a) }) } })
  await new Promise(r => line.listen(0, '127.0.0.1', r)); const cutter = setInterval(() => { if (breaking && socks.size && cuts < 12) { cuts++; for (const s of socks) s.destroy() } }, 250)
  const make = (n, size) => { fs.writeFileSync(at(n), crypto.randomBytes(size)); return at(n) }
  const send = (base, ...f) => new Promise(r => { const c = spawn(java('java'), [...run, 'app.nexus.share.SendTest', base, cookie, ...f]); let o = ''; c.stdout.on('data', x => (o += x)); c.stderr.on('data', x => (o += x)); c.on('close', () => r(o.trim())) })
  const same = (a, b) => fs.existsSync(b) && fs.readFileSync(a).equals(fs.readFileSync(b))
  const one = make('one.bin', 90e6), two = make('small.txt', 5), nil = make('empty.txt', 0), cloud = make('from.cloud', 7e6)
  let o = await send(`http://127.0.0.1:${line.address().port}`, one, two, nil, cloud); clearInterval(cutter); console.log(o)
  check(cuts > 2, `the line broke ${cuts} times`); for (const f of [one, two, nil, cloud]) check(same(f, at('in', path.basename(f))), path.basename(f) + ' arrived whole'); check(/over 100%: 0/.test(o), 'progress never above 100%')
  const fast = make('fast.bin', 200e6), stop = make('x.cancel', 120e6); breaking = false; o = await send(`http://127.0.0.1:${PP}`, fast, stop); console.log(o); check(same(fast, at('in', 'fast.bin')), 'fast.bin arrived whole'); check(/done stopped/.test(o) && !fs.existsSync(at('in', 'x.cancel')), 'a cancelled file is not saved')
  await wait(500); check(!(await fs.promises.readdir(at('in', '.nexus-parts'))).length, 'nothing left behind'); line.close(); for (const s of socks) s.destroy()
} finally { child?.kill(); await wait(400); fs.rmSync(D, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) }
console.log(bad ? bad + ' FAILED' : 'ALL OK'); process.exit(bad ? 1 : 0)
