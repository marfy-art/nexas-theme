// What Windows itself says: volume, brightness, Wi-Fi, Bluetooth, the song that plays, open windows. windows/NEXUS-helper.exe does the work.
// It only runs while the theme is asking.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const FAKE = process.env.NEXUS_APPS === 'fake', EXE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'windows', 'NEXUS-helper.exe')
const NUM = /^\d{1,19}$/, OK = { vol: NUM, bri: NUM, seek: NUM, show: NUM, close: NUM, wifi: /^[01]$/, bt: /^[01]$/, play: /^$/, next: /^$/, prev: /^$/, lock: /^$/ }
export const done = [] // for the tests
let run = null, state = {}, asked = 0, failed = 0
function start() {
  asked = Date.now()
  if (run || FAKE || process.platform !== 'win32' || !existsSync(EXE) || Date.now() - failed < 10e3) return
  const p = run = spawn(EXE, [], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }); let rest = ''
  p.stdout.setEncoding('utf8').on('data', d => { const l = (rest + d).split('\n'); rest = l.pop(); for (const x of l) try { state = JSON.parse(x) } catch {} })
  p.stdin.on('error', () => {})
  const end = () => { if (run === p) { run = null; state = {}; failed = Date.now() } }
  p.on('error', end).on('exit', end)
}
setInterval(() => { if (run && Date.now() - asked > 30e3) { const p = run; run = null; state = {}; p.stdin.end() } }, 10e3).unref()
export function pc() { start(); return state }
export function pcDo(what, v = '') {
  v = String(v); if (!Object.hasOwn(OK, what) || !OK[what].test(v)) return false
  if (FAKE) { done.push([what, v]); return true }
  start(); if (!run) return false
  run.stdin.write(what + '\t' + v + '\n'); return true
}
