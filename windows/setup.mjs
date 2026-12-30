// node windows/setup.mjs : makes dist/NEXUS-Setup.exe, one file to give to someone. Node.js is inside, so nothing else is needed on that PC except Microsoft Edge.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateRawSync, crc32 } from 'node:zlib'
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.dirname(here), dist = path.join(root, 'dist')
const list = execFileSync('git', ['ls-files', 'index.html', 'share', 'windows/NEXUS.exe', 'windows/NEXUS-helper.exe'], { cwd: root, encoding: 'utf8' }).split('\n').filter(f => f && !/test\.mjs$|\.bat$/.test(f))
const files = [...list.map(f => [f, path.join(root, f)]), ['windows/node.exe', process.execPath]]
const parts = [], dir = []; let at = 0
for (const [name, file] of files) {
  const data = fs.readFileSync(file), z = deflateRawSync(data, { level: 9 }), n = Buffer.from(name), h = Buffer.alloc(30), c = Buffer.alloc(46)
  h.writeUInt32LE(0x04034b50); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(8, 8); h.writeUInt32LE(0x5a210000, 10); h.writeUInt32LE(crc32(data), 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26)
  c.writeUInt32LE(0x02014b50); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 28); c.writeUInt32LE(at, 42)
  parts.push(h, n, z); dir.push(c, n); at += 30 + n.length + z.length
}
const cd = Buffer.concat(dir), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(at, 16)
fs.mkdirSync(dist, { recursive: true }); const zip = path.join(dist, 'nexus.zip'), out = path.join(dist, 'NEXUS-Setup.exe'); fs.writeFileSync(zip, Buffer.concat([...parts, cd, end]))
execFileSync(path.join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'), ['/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001', '/r:System.Core.dll', '/r:Microsoft.CSharp.dll', '/r:System.Windows.Forms.dll', '/r:System.IO.Compression.dll', '/r:System.IO.Compression.FileSystem.dll', '/resource:' + zip + ',nexus.zip', '/out:' + out, path.join(here, 'Setup.cs')], { stdio: 'inherit' })
fs.rmSync(zip); console.log(`Done: dist/NEXUS-Setup.exe, ${(fs.statSync(out).size / 1048576).toFixed(0)} MB, ${files.length} files`)
