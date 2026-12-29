// Small QR encoder: byte mode, error level M, versions 1 to 6 (up to 106 bytes).
const VER = [null, [16, 10, 1], [28, 16, 1], [44, 26, 1], [32, 18, 2], [43, 24, 2], [27, 16, 4]] // data per block, ec per block, blocks
const EXP = [], LOG = []
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x > 255) x ^= 0x11d }
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0)

function ecc(data, n) {
  let gen = [1]
  for (let i = 0; i < n; i++) {
    const next = Array(gen.length + 1).fill(0)
    gen.forEach((g, j) => { next[j] ^= g; next[j + 1] ^= mul(g, EXP[i]) })
    gen = next
  }
  const rem = [...data, ...Array(n).fill(0)]
  for (let i = 0; i < data.length; i++) {
    const f = rem[i]
    if (f) gen.forEach((g, j) => { rem[i + j] ^= mul(g, f) })
  }
  return rem.slice(data.length)
}

const MASKS = [
  (r, c) => (r + c) % 2 === 0, r => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
]

function penalty(m) {
  const n = m.length
  let p = 0, dark = 0
  const lines = [...m, ...m.map((_, c) => m.map(r => r[c]))]
  for (const l of lines) {
    let run = 1
    for (let i = 1; i <= n; i++) {
      if (i < n && l[i] === l[i - 1]) run++
      else { if (run >= 5) p += run - 2; run = 1 }
    }
    const s = l.map(Number).join('')
    for (let i = 0; i + 11 <= n; i++) { const w = s.slice(i, i + 11); if (w === '10111010000' || w === '00001011101') p += 40 }
  }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (m[r][c]) dark++
    if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) p += 3
  }
  return p + Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10
}

export function qr(text) {
  const bytes = [...Buffer.from(text)]
  const v = VER.findIndex(x => x && x[0] * x[2] - 2 >= bytes.length)
  if (v < 0) throw new Error('Text too long for this QR encoder')
  const [per, ec, blocks] = VER[v], cap = per * blocks, n = 17 + 4 * v
  let bits = '0100' + bytes.length.toString(2).padStart(8, '0') + bytes.map(b => b.toString(2).padStart(8, '0')).join('')
  bits += '0'.repeat(Math.min(4, cap * 8 - bits.length))
  bits += '0'.repeat((8 - (bits.length % 8)) % 8)
  const data = bits.match(/.{8}/g).map(b => parseInt(b, 2))
  for (let i = 0; data.length < cap; i++) data.push(i % 2 ? 17 : 236)
  const D = Array.from({ length: blocks }, (_, i) => data.slice(i * per, (i + 1) * per)), E = D.map(d => ecc(d, ec)), out = []
  for (let i = 0; i < per; i++) D.forEach(d => out.push(d[i]))
  for (let i = 0; i < ec; i++) E.forEach(d => out.push(d[i]))
  const stream = out.map(b => b.toString(2).padStart(8, '0')).join('')

  const base = Array.from({ length: n }, () => Array(n).fill(null))
  const finder = (R, C) => {
    for (let r = -1; r < 8; r++) for (let c = -1; c < 8; c++) if (base[R + r] && base[R + r][C + c] !== undefined) {
      const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3))
      base[R + r][C + c] = ring !== 2 && ring !== 4
    }
  }
  finder(0, 0); finder(0, n - 7); finder(n - 7, 0)
  for (let i = 8; i < n - 8; i++) base[6][i] = base[i][6] = i % 2 === 0
  if (v > 1) for (let r = -2; r < 3; r++) for (let c = -2; c < 3; c++) base[n - 7 + r][n - 7 + c] = Math.max(Math.abs(r), Math.abs(c)) !== 1
  const format = (m, mask) => {
    let rem = mask // level M is 00
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537)
    const f = ((mask << 10) | rem) ^ 0x5412, bit = i => ((f >> i) & 1) === 1
    for (let i = 0; i < 15; i++) {
      if (i < 6) m[i][8] = bit(i); else if (i < 8) m[i + 1][8] = bit(i); else m[n - 15 + i][8] = bit(i)
      if (i < 8) m[8][n - 1 - i] = bit(i); else if (i === 8) m[8][7] = bit(i); else m[8][14 - i] = bit(i)
    }
    m[n - 8][8] = true
  }
  format(base, 0)
  let best, low = Infinity
  MASKS.forEach((mask, k) => {
    const m = base.map(r => [...r])
    let i = 0, up = true
    for (let c = n - 1; c > 0; c -= 2) {
      if (c === 6) c--
      for (let j = 0; j < n; j++) {
        const r = up ? n - 1 - j : j
        for (const x of [c, c - 1]) if (base[r][x] === null) m[r][x] = (stream[i++] === '1') !== mask(r, x)
      }
      up = !up
    }
    format(m, k)
    const p = penalty(m)
    if (p < low) { low = p; best = m }
  })
  return best
}

export function qrSvg(text) {
  const m = qr(text), n = m.length
  const d = m.map((r, y) => r.map((on, x) => (on ? `M${x + 4} ${y + 4}h1v1h-1z` : '')).join('')).join('')
  return `<svg viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges" role="img" aria-label="QR code to connect a phone"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#111"/></svg>`
}
