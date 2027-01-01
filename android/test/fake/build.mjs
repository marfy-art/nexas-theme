// Builds the parts of the app that work without a screen, with the stand-ins from make.mjs. Only the Wi-Fi itself (Host) and the notification (Stay) are left out.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url)), T = path.join(os.homedir(), '.nexus-tools'), jdk = process.env.JAVA_HOME || path.join(T, 'jdk', fs.readdirSync(path.join(T, 'jdk'))[0]), sdk = process.env.ANDROID_HOME || path.join(T, 'sdk')
export const java = x => path.join(jdk, 'bin', x)
const all = d => fs.readdirSync(d, { recursive: true }).map(f => path.join(d, f)).filter(f => f.endsWith('.java'))
export function build(D, ...tests) {
  const at = (...p) => path.join(D, ...p), src = path.join(here, '..', '..', 'src', 'app', 'nexus', 'share'), quiet = { stdio: ['ignore', 'ignore', 'pipe'] }, droid = path.join(sdk, 'platforms', 'android-34', 'android.jar')
  execFileSync(process.execPath, [path.join(here, 'make.mjs'), at('fake')]); for (const d of ['real', 'stub', 'left']) fs.mkdirSync(at(d))
  fs.writeFileSync(at('left', 'Stay.java'), 'package app.nexus.share; class Stay { static void update(android.content.Context c) {} }')
  fs.writeFileSync(at('left', 'Host.java'), 'package app.nexus.share; class Host { interface Told { void ready(); void joined(); void failed(String w); } static final String PAGE = ""; Host(Link l) {} void start(Told t) {} void stop() {} boolean busy() { return false; } void offer(Link.Job j) {} void forget(String i) {} long[] coming() { return new long[2]; } }')
  execFileSync(java('javac'), ['-nowarn', '-Xlint:-options', '-d', at('stub'), ...all(at('fake'))], quiet)
  execFileSync(java('javac'), ['-encoding', 'UTF-8', '-nowarn', '-Xlint:-options', '-classpath', droid, '-d', at('real'), ...['Link', 'Far', 'Store', 'Serve', 'Card', 'Qr'].map(n => path.join(src, n + '.java')), ...all(at('left'))], quiet)
  const cp = [at('stub'), at('real')].join(path.delimiter); execFileSync(java('javac'), ['-encoding', 'UTF-8', '-nowarn', '-classpath', cp, '-d', at('stub'), ...tests.map(t => path.join(here, '..', t))], quiet)
  return ['-XX:+UnlockDiagnosticVMOptions', '-XX:-BytecodeVerificationRemote', '-Dnexus.test=' + at('phone'), '-cp', cp]
}
