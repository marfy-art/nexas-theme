// Locks what goes between phone and laptop when it travels through a router: ChaCha20-Poly1305 (RFC 8439).
// Browsers only offer their own encryption on https pages, so the phone page needs this. The laptop uses Node's; the tests compare both.
const Seal = (() => {
  const K = [0x61707865, 0x3320646e, 0x79622d32, 0x6b206574], M = 0x3fffff, T = 4194304, U = 1 / T, bytes = s => new TextEncoder().encode(s)
  // One key stream over `w` (32-bit words, changed in place), starting at block `n`
  function stream(key, nonce, n, w) {
    const k = new Uint32Array(key.slice().buffer), v = new Uint32Array(nonce.slice().buffer), [k0, k1, k2, k3, k4, k5, k6, k7] = k, [n0, n1, n2] = v, [c0, c1, c2, c3] = K
    for (let at = 0; at < w.length; at += 16, n++) {
      let a = c0, b = c1, c = c2, d = c3, e = k0, f = k1, g = k2, h = k3, i = k4, j = k5, l = k6, m = k7, o = n, p = n0, q = n1, r = n2
      for (let t = 0; t < 10; t++) {
        a = a + e | 0; o ^= a; o = o << 16 | o >>> 16; i = i + o | 0; e ^= i; e = e << 12 | e >>> 20; a = a + e | 0; o ^= a; o = o << 8 | o >>> 24; i = i + o | 0; e ^= i; e = e << 7 | e >>> 25
        b = b + f | 0; p ^= b; p = p << 16 | p >>> 16; j = j + p | 0; f ^= j; f = f << 12 | f >>> 20; b = b + f | 0; p ^= b; p = p << 8 | p >>> 24; j = j + p | 0; f ^= j; f = f << 7 | f >>> 25
        c = c + g | 0; q ^= c; q = q << 16 | q >>> 16; l = l + q | 0; g ^= l; g = g << 12 | g >>> 20; c = c + g | 0; q ^= c; q = q << 8 | q >>> 24; l = l + q | 0; g ^= l; g = g << 7 | g >>> 25
        d = d + h | 0; r ^= d; r = r << 16 | r >>> 16; m = m + r | 0; h ^= m; h = h << 12 | h >>> 20; d = d + h | 0; r ^= d; r = r << 8 | r >>> 24; m = m + r | 0; h ^= m; h = h << 7 | h >>> 25
        a = a + f | 0; r ^= a; r = r << 16 | r >>> 16; l = l + r | 0; f ^= l; f = f << 12 | f >>> 20; a = a + f | 0; r ^= a; r = r << 8 | r >>> 24; l = l + r | 0; f ^= l; f = f << 7 | f >>> 25
        b = b + g | 0; o ^= b; o = o << 16 | o >>> 16; m = m + o | 0; g ^= m; g = g << 12 | g >>> 20; b = b + g | 0; o ^= b; o = o << 8 | o >>> 24; m = m + o | 0; g ^= m; g = g << 7 | g >>> 25
        c = c + h | 0; p ^= c; p = p << 16 | p >>> 16; i = i + p | 0; h ^= i; h = h << 12 | h >>> 20; c = c + h | 0; p ^= c; p = p << 8 | p >>> 24; i = i + p | 0; h ^= i; h = h << 7 | h >>> 25
        d = d + e | 0; q ^= d; q = q << 16 | q >>> 16; j = j + q | 0; e ^= j; e = e << 12 | e >>> 20; d = d + e | 0; q ^= d; q = q << 8 | q >>> 24; j = j + q | 0; e ^= j; e = e << 7 | e >>> 25
      }
      w[at] ^= a + c0; w[at + 1] ^= b + c1; w[at + 2] ^= c + c2; w[at + 3] ^= d + c3; w[at + 4] ^= e + k0; w[at + 5] ^= f + k1; w[at + 6] ^= g + k2; w[at + 7] ^= h + k3
      w[at + 8] ^= i + k4; w[at + 9] ^= j + k5; w[at + 10] ^= l + k6; w[at + 11] ^= m + k7; w[at + 12] ^= o + n; w[at + 13] ^= p + n0; w[at + 14] ^= q + n1; w[at + 15] ^= r + n2
    }
    return w
  }
  // Poly1305 with numbers of 22 bits: every sum stays below 2^53. 2^132 counts as 20.
  function mac(one, parts) {
    const r = [one[0] & 0x0fffffff, one[1] & 0x0ffffffc, one[2] & 0x0ffffffc, one[3] & 0x0ffffffc], cutUp = (a, b, c, d, hi) => [a & M, (a >>> 22 | b << 10) & M, (b >>> 12 | c << 20) & M, c >>> 2 & M, (c >>> 24 | d << 8) & M, d >>> 14 | hi]
    const [r0, r1, r2, r3, r4, r5] = cutUp(...r, 0), s1 = r1 * 20, s2 = r2 * 20, s3 = r3 * 20, s4 = r4 * 20, s5 = r5 * 20
    let h0 = 0, h1 = 0, h2 = 0, h3 = 0, h4 = 0, h5 = 0
    for (const w of parts) for (let i = 0; i < w.length; i += 4) {
      const a = w[i], b = w[i + 1], c = w[i + 2], d = w[i + 3]
      h0 += a & M; h1 += (a >>> 22 | b << 10) & M; h2 += (b >>> 12 | c << 20) & M; h3 += c >>> 2 & M; h4 += (c >>> 24 | d << 8) & M; h5 += d >>> 14 | 0x40000
      let x0 = h0 * r0 + h1 * s5 + h2 * s4 + h3 * s3 + h4 * s2 + h5 * s1, x1 = h0 * r1 + h1 * r0 + h2 * s5 + h3 * s4 + h4 * s3 + h5 * s2, x2 = h0 * r2 + h1 * r1 + h2 * r0 + h3 * s5 + h4 * s4 + h5 * s3
      let x3 = h0 * r3 + h1 * r2 + h2 * r1 + h3 * r0 + h4 * s5 + h5 * s4, x4 = h0 * r4 + h1 * r3 + h2 * r2 + h3 * r1 + h4 * r0 + h5 * s5, x5 = h0 * r5 + h1 * r4 + h2 * r3 + h3 * r2 + h4 * r1 + h5 * r0, q
      q = Math.floor(x0 * U); x0 -= q * T; x1 += q; q = Math.floor(x1 * U); h1 = x1 - q * T; x2 += q; q = Math.floor(x2 * U); h2 = x2 - q * T; x3 += q; q = Math.floor(x3 * U); h3 = x3 - q * T; x4 += q; q = Math.floor(x4 * U); h4 = x4 - q * T; x5 += q; q = Math.floor(x5 * U); h5 = x5 - q * T
      x0 += q * 20; q = Math.floor(x0 * U); h0 = x0 - q * T; h1 += q
    }
    let n = [h5, h4, h3, h2, h1, h0].reduce((s, x) => (s << 22n) + BigInt(x), 0n) % ((1n << 130n) - 5n)
    n += BigInt(one[4]) | BigInt(one[5]) << 32n | BigInt(one[6]) << 64n | BigInt(one[7]) << 96n
    return Uint8Array.from({ length: 16 }, (_, i) => Number(n >> BigInt(i * 8) & 255n))
  }
  const full = (b, n = 16) => { const x = new Uint8Array(Math.ceil(b.length / n) * n); x.set(b); return x }, words = b => new Uint32Array(b.buffer, b.byteOffset, b.byteLength >> 2)
  function tag(key, nonce, aad, data, len) {
    const a = bytes(aad), sizes = new Uint32Array([a.length, 0, len, 0])
    return mac(stream(key, nonce, 0, new Uint32Array(16)), [words(full(a)), data, sizes])
  }
  // text or bytes in, nonce + locked bytes + tag out. `aad` is what it is for: it cannot be used anywhere else.
  function close(key, data, aad, nonce = crypto.getRandomValues(new Uint8Array(12))) {
    const d = typeof data === 'string' ? bytes(data) : new Uint8Array(data), len = d.length, box = new Uint8Array(12 + Math.ceil(len / 64) * 64 + 16), w = new Uint32Array(box.buffer, 12, Math.ceil(len / 64) * 16)
    box.set(nonce); box.set(d, 12); stream(key, nonce, 1, w); box.fill(0, 12 + len)
    const t = tag(key, nonce, aad, new Uint32Array(box.buffer, 12, Math.ceil(len / 16) * 4), len); box.set(t, 12 + len)
    return box.subarray(0, len + 28)
  }
  function open(key, box, aad) { // null when it was changed on the way or made with another key
    box = new Uint8Array(box); const len = box.length - 28; if (len < 0) return null
    const nonce = box.slice(0, 12), d = full(box.subarray(12, 12 + len), 64), t = tag(key, nonce, aad, new Uint32Array(d.buffer, 0, Math.ceil(len / 16) * 4), len)
    let bad = 0; for (let i = 0; i < 16; i++) bad |= t[i] ^ box[12 + len + i]
    if (bad) return null
    stream(key, nonce, 1, words(d)); return d.subarray(0, len)
  }
  const part = (key, name) => new Uint8Array(stream(key, typeof name === 'string' ? bytes(name) : name, 0, new Uint32Array(16)).buffer, 0, 32) // another key made from this one. The name has 12 bytes
  const b64 = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }
  const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
  return { close, open, part, b64, unb64, text: b => new TextDecoder().decode(b) }
})()
