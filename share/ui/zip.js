// Packs a folder into one .zip in the browser. Nothing is compressed and the files are not copied: the zip only points at them, so big folders are fine.
const T = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n })
async function crcOf(file, tick) {
  let c = -1
  for (let at = 0; at < file.size; at += 4 << 20) { const b = new Uint8Array(await file.slice(at, at + (4 << 20)).arrayBuffer()); for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); tick(b.length) }
  return (c ^ -1) >>> 0
}
const pack = fields => { // [bytes, value] pairs, small end first
  const v = new DataView(new ArrayBuffer(fields.reduce((n, [s]) => n + s, 0))); let o = 0
  for (const [s, x] of fields) { if (s === 2) v.setUint16(o, x, true); else if (s === 4) v.setUint32(o, x, true); else v.setBigUint64(o, BigInt(x), true); o += s }
  return new Uint8Array(v.buffer)
}
const BIG = 0xffffffff
// list: [{ path: 'Trip/day 1/a.jpg', file }], tick(bytes read)
export async function zip(list, tick = () => {}) {
  const parts = [], index = [], enc = new TextEncoder(); let at = 0
  for (const { path, file } of list) {
    const name = enc.encode(path), size = file.size, crc = await crcOf(file, tick), d = new Date(file.lastModified || Date.now()), y = Math.min(Math.max(d.getFullYear(), 1980), 2107)
    const when = [[2, (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)], [2, ((y - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()]], big = size >= BIG, far = at >= BIG
    const local = big ? pack([[2, 1], [2, 16], [8, size], [8, size]]) : new Uint8Array(), s = big ? BIG : size
    parts.push(pack([[4, 0x04034b50], [2, big ? 45 : 20], [2, 0x800], [2, 0], ...when, [4, crc], [4, s], [4, s], [2, name.length], [2, local.length]]), name, local, file)
    const more = [...(big ? [[8, size], [8, size]] : []), ...(far ? [[8, at]] : [])], extra = more.length ? pack([[2, 1], [2, more.length * 8], ...more]) : new Uint8Array()
    index.push(pack([[4, 0x02014b50], [2, 45], [2, big || far ? 45 : 20], [2, 0x800], [2, 0], ...when, [4, crc], [4, s], [4, s], [2, name.length], [2, extra.length], [2, 0], [2, 0], [2, 0], [4, 0], [4, far ? BIG : at]]), name, extra)
    at += 30 + name.length + local.length + size
  }
  const len = index.reduce((n, p) => n + p.length, 0), n = list.length
  if (n > 65534 || at >= BIG || len >= BIG) index.push(pack([[4, 0x06064b50], [8, 44], [2, 45], [2, 45], [4, 0], [4, 0], [8, n], [8, n], [8, len], [8, at]]), pack([[4, 0x07064b50], [4, 0], [8, at + len], [4, 1]]))
  index.push(pack([[4, 0x06054b50], [2, 0], [2, 0], [2, Math.min(n, 65535)], [2, Math.min(n, 65535)], [4, Math.min(len, BIG)], [4, Math.min(at, BIG)], [2, 0]]))
  return new Blob([...parts, ...index])
}
// What was dropped, sorted into single files and folders. Must be called straight from the drop, before anything is awaited.
export async function dropped(entries) {
  const files = [], folders = [], file = e => new Promise((ok, no) => e.file(ok, no))
  const walk = async (e, path, out) => {
    if (e.isFile) return out.push({ path, file: await file(e) })
    const r = e.createReader(); for (let l; (l = await new Promise((ok, no) => r.readEntries(ok, no))).length;) for (const x of l) await walk(x, path + '/' + x.name, out)
  }
  for (const e of entries) if (e.isFile) files.push(await file(e)); else { const list = []; await walk(e, e.name, list); folders.push({ name: e.name, list }) }
  return { files, folders }
}
// The same from a "choose a folder" button
export const chosen = list => { const f = [...list]; return f.length ? [{ name: f[0].webkitRelativePath.split('/')[0] || 'Folder', list: f.map(file => ({ path: file.webkitRelativePath || file.name, file })) }] : [] }
