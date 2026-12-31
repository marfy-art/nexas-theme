// What Windows itself says: volume, brightness, Wi-Fi, Bluetooth, the song that plays, open windows. windows/NEXUS-helper.exe does the work.
// It only runs while the theme is asking.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const FAKE = process.env.NEXUS_APPS === 'fake', EXE = process.env.NEXUS_HELPER || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'windows', 'NEXUS-helper.exe')
const NUM = /^\d{1,19}$/, OK = { vol: NUM, bri: NUM, seek: NUM, show: NUM, close: NUM, wifi: /^[01]$/, bt: /^[01]$/, play: /^$/, next: /^$/, prev: /^$/, dismiss: NUM, lock: /^$/, power: /^(sleep|out|restart|off)$/ }
export const done = [] // for the tests
const asks = new Map(); let nr = 0
let run = null, state = {}, asked = 0, failed = 0
function start() {
  asked = Date.now()
  if (run || FAKE || process.platform !== 'win32' || !existsSync(EXE) || Date.now() - failed < 10e3) return
  const p = run = spawn(EXE, [], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }); let rest = ''
  p.stdout.setEncoding('utf8').on('data', d => { const l = (rest + d).split('\n'); rest = l.pop(); for (const x of l) try { const j = JSON.parse(x); if (j.re) { asks.get(j.re)?.(j.a); asks.delete(j.re) } else state = j } catch {} })
  p.stdin.on('error', () => {})
  const end = () => { if (run === p) { run = null; state = {}; failed = Date.now() } }
  p.on('error', end).on('exit', end)
}
setInterval(() => { if (run && Date.now() - asked > 30e3) { const p = run; run = null; state = {}; p.stdin.end() } }, 10e3).unref()
const b64 = s => Buffer.from(String(s)).toString('base64')
function ask(what, args, ms) {
  start(); if (!run) return Promise.resolve(null)
  return new Promise(ok => { const n = String(++nr); asks.set(n, ok); setTimeout(() => { if (asks.delete(n)) ok(null) }, ms); run.stdin.write(what + '\t' + args.map(b64).join(',') + '\t' + n + '\n') })
}
// The Wi-Fi networks around: [{ ssid, bars, lock, known, on }]
export const nets = async scan => FAKE ? [{ ssid: 'Test net', bars: 80, lock: true, known: false, on: false }] : await ask('nets', [scan ? 1 : 0], 12e3) || []
// Bluetooth: what is paired and what is near. "do" gives ok, fail, away (switched off or too far), gone or busy.
const BLUE = { look: 5e3, stop: 5e3, pair: 7e4, yes: 5e3, no: 5e3, remove: 2e4, on: 2e4, off: 2e4 }
export const blue = async () => FAKE ? { devices: [{ id: 'Bluetooth#1', name: 'Test headphones', on: false, kind: 'audio', can: true, power: -1 }, { id: 'Bluetooth#2', name: 'Test mouse', on: true, kind: 'mouse', can: false, power: 80 }], found: [{ id: 'Bluetooth#3', name: 'New speaker', kind: 'audio' }], looking: false, pin: '', pinKind: '' } : await ask('blue', ['list', '', ''], 12e3)
export async function blueDo(what, id = '', text = '') {
  if (!Object.hasOwn(BLUE, what) || typeof id !== 'string' || typeof text !== 'string' || id.length > 300 || text.length > 16 || /[\0-\x1f]/.test(id + text) || (['pair', 'remove', 'on', 'off'].includes(what) && !id.startsWith('Bluetooth'))) return 'bad'
  if (FAKE) { done.push(['blue', what, id]); return 'ok' }
  return await ask('blue', [what, id, text], BLUE[what]) || 'fail'
}
// The password goes to Windows only. It is not kept or written anywhere here.
export async function join(ssid, pass = '') {
  if (typeof ssid !== 'string' || typeof pass !== 'string' || !ssid || Buffer.byteLength(ssid) > 32 || /[\0-\x1f]/.test(ssid + pass) || (pass && (pass.length < 8 || pass.length > 63))) return 'bad'
  if (FAKE) { done.push(['join', ssid]); return 'ok' }
  return await ask('join', [ssid, pass], 25e3) || 'fail'
}
export const fileDo = (what, files) => FAKE ? (done.push([what, ...files]), Promise.resolve(true)) : ask('file', [what, ...files], 60e3)
export const disk = (what, ...a) => FAKE ? (done.push([what, ...a]), Promise.resolve(['restore', 'empty', 'move', 'copy', 'purge', 'zip', 'unzip', 'shortcut', 'eject'].includes(what) ? true : what === 'recent' ? [{ path: path.join(process.env.NEXUS_HOME || '', 'Documents', 'a.txt'), at: 5 }] : what === 'clip' ? { files: [], cut: false } : what === 'bin' ? [{ path: 'C:\\$Recycle.Bin\\x', name: 'old.txt', folder: false, size: 3, at: 1, from: 'Desktop' }] : what === 'drives' ? [{ path: 'C:\\', name: 'Test', total: 100, free: 40, kind: 'fixed' }, { path: 'D:\\', name: 'Test 2', total: 100, free: 40, kind: 'fixed' }] : null)) : ask('disk', [what, ...a], ['move', 'copy', 'purge', 'zip', 'unzip'].includes(what) ? 6 * 3600e3 : 20e3) // Windows shows its own progress and questions
export const thumb = (file, out) => FAKE ? Promise.resolve(false) : ask('thumb', [file, out], 15e3)
export function pc() { start(); return state }
export function pcDo(what, v = '') {
  v = String(v); if (!Object.hasOwn(OK, what) || !OK[what].test(v)) return false
  if (FAKE) { done.push([what, v]); return true }
  start(); if (!run) return false
  run.stdin.write(what + '\t' + v + '\n'); return true
}
