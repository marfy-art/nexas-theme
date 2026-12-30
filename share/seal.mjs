// The laptop's half of ui/seal.js, with Node's own ChaCha20-Poly1305.
import crypto from 'node:crypto'
const NAME = 'chacha20-poly1305', opt = { authTagLength: 16 }
export function close(key, data, aad) {
  const nonce = crypto.randomBytes(12), c = crypto.createCipheriv(NAME, key, nonce, opt); c.setAAD(Buffer.from(aad))
  return Buffer.concat([nonce, c.update(data), c.final(), c.getAuthTag()])
}
export function open(key, box, aad) {
  if (box.length < 28) return null
  const c = crypto.createDecipheriv(NAME, key, box.subarray(0, 12), opt); c.setAAD(Buffer.from(aad)); c.setAuthTag(box.subarray(-16))
  try { const d = c.update(box.subarray(12, -16)); c.final(); return d } catch { return null }
}
export const part = (key, name) => crypto.createCipheriv('chacha20', key, Buffer.concat([Buffer.alloc(4), Buffer.from(name)])).update(Buffer.alloc(32))
export const TOKEN = 'nexus-token!'
