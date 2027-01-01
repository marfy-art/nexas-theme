// Builds the phone app without Gradle: node android/build.mjs
// Needs Java 17 and the Android build tools. They are looked for in ~/.nexus-tools, or set JAVA_HOME and ANDROID_HOME.
// Two files come out, both the same app with the same key and version:
//   share/ui/nexus.apk      the phone page offers this one. It cannot read notifications, because Play Protect may block a downloaded app that asks for that.
//   android/nexus-full.apk  with notifications, put over the first one with a USB cable: node android/usb.mjs
// The key that signs the app stays in ~/.nexus-android and is never part of the project. Keep a copy: an update needs the same key.
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url)), home = os.homedir(), T = path.join(home, '.nexus-tools'), win = process.platform === 'win32' ? '.exe' : ''
const jdk = process.env.JAVA_HOME || path.join(T, 'jdk', fs.readdirSync(path.join(T, 'jdk'))[0]), sdk = process.env.ANDROID_HOME || path.join(T, 'sdk')
const tools = path.join(sdk, 'build-tools', '34.0.0'), jar = path.join(sdk, 'platforms', 'android-34', 'android.jar')
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-apk-')), at = (...p) => path.join(out, ...p)
const run = (cmd, args, env) => execFileSync(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, ...env } })
const java = x => path.join(jdk, 'bin', x + win), files = (d, e) => fs.readdirSync(d, { recursive: true }).map(f => path.join(d, f)).filter(f => f.endsWith(e))
try {
  run(path.join(tools, 'aapt2' + win), ['compile', '--dir', path.join(here, 'res'), '-o', at('res.zip')])
  fs.mkdirSync(at('assets')); fs.writeFileSync(at('assets', 'home.html'), fs.readFileSync(path.join(here, '..', 'phone-launcher.html'), 'utf8').replace(/<link rel="stylesheet"[^>]*>\r?\n/, '')) // the home screen; it never asks the internet for anything
  fs.copyFileSync(path.join(here, 'person.bin'), at('assets', 'person.bin')) // finds people in a photo, on the phone
  for (const f of ['phone.html', 'phone.css', 'common.js', 'seal.js']) fs.copyFileSync(path.join(here, '..', 'share', 'ui', f), at('assets', f)) // the page for files, in the same look
  const whole = fs.readFileSync(path.join(here, 'AndroidManifest.xml'), 'utf8'), light = whole.replace(/\s*<service android:name="\.Notes"[\s\S]*?<\/service>/, '')
  if (light === whole || light.includes('NOTIFICATION_LISTENER') || !light.includes('".Stay"')) throw new Error('The notification part was not found in AndroidManifest.xml.')
  const kinds = [['light', light, path.join(here, '..', 'share', 'ui', 'nexus.apk')], ['full', whole, path.join(here, 'nexus-full.apk')]]
  for (const [kind, text] of kinds) { fs.writeFileSync(at(kind + '.xml'), text); run(path.join(tools, 'aapt2' + win), ['link', at('res.zip'), '-I', jar, '--manifest', at(kind + '.xml'), '-A', at('assets'), '--java', at('gen'), '-o', at(kind + '.apk')]) }
  run(java('javac'), ['-encoding', 'UTF-8', '-source', '11', '-target', '11', '-Xlint:-options', '-nowarn', '-classpath', jar, '-d', at('cls'), ...files(path.join(here, 'src'), '.java'), ...files(at('gen'), '.java')])
  run(java('java'), ['-cp', path.join(tools, 'lib', 'd8.jar'), 'com.android.tools.r8.D8', '--release', '--min-api', '29', '--lib', jar, '--output', out, ...files(at('cls'), '.class')])
  const keys = path.join(home, '.nexus-android'), store = path.join(keys, 'key.p12'), word = path.join(keys, 'password.txt')
  if (!fs.existsSync(store)) {
    fs.mkdirSync(keys, { recursive: true }); fs.writeFileSync(word, crypto.randomBytes(24).toString('hex'), { mode: 0o600 })
    run(java('keytool'), ['-genkeypair', '-keystore', store, '-storetype', 'PKCS12', '-alias', 'nexus', '-keyalg', 'RSA', '-keysize', '3072', '-validity', '12000', '-dname', 'CN=NEXUS', '-storepass:env', 'NX_WORD'], { NX_WORD: fs.readFileSync(word, 'utf8') })
  }
  const sign = path.join(tools, 'lib', 'apksigner.jar')
  for (const [kind, , app] of kinds) {
    run(java('jar'), ['--update', '--file', at(kind + '.apk'), '--no-manifest', '-C', out, 'classes.dex'])
    run(path.join(tools, 'zipalign' + win), ['-f', '4', at(kind + '.apk'), at('even.apk')])
    run(java('java'), ['-jar', sign, 'sign', '--ks', store, '--ks-key-alias', 'nexus', '--ks-pass', 'env:NX_WORD', '--out', app, at('even.apk')], { NX_WORD: fs.readFileSync(word, 'utf8') })
    run(java('java'), ['-jar', sign, 'verify', '--min-sdk-version', '29', app]); fs.rmSync(app + '.idsig', { force: true })
    console.log(`Done: ${app} (${Math.round(fs.statSync(app).size / 1000)} KB)`)
  }
} finally { fs.rmSync(out, { recursive: true, force: true }) }
