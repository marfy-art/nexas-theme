// Turns any name a phone sends into a safe file name for Windows, macOS and Linux.
export function cleanName(raw) {
  let s = String(raw ?? '').normalize('NFC').split(/[\\/]/).pop()
    .replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069<>:"|?*]/g, '_').replace(/^[.\s]+|[.\s]+$/g, '')
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s)) s = '_' + s
  if (Buffer.byteLength(s) > 180) {
    const e = /\.[^.]{1,12}$/.exec(s)?.[0] || ''
    let b = [...s.slice(0, s.length - e.length)]
    while (Buffer.byteLength(b.join('') + e) > 180) b.pop()
    s = b.join('') + e
  }
  return s || 'file'
}

// The folders a file lies in, each one made safe the same way. 'Trip/../day 1' becomes 'Trip/file/day 1'.
export const cleanDir = raw => String(raw ?? '').split(/[\\/]/).filter(Boolean).slice(0, 12).map(cleanName).join('/')

// Real Wi-Fi and cable addresses first. VPN and virtual machine networks are left out.
export function pickAddresses(nets) {
  const out = []
  for (const [name, list] of Object.entries(nets)) for (const a of list || []) {
    if (a.internal || (a.family !== 'IPv4' && a.family !== 4) || a.address.startsWith('169.254.')) continue
    if (/^(utun|tun|tap|docker|br-|veth|vmnet|zt|tailscale|wg)|vEthernet|VirtualBox|VMware|Hyper-V|WSL|Tailscale|ZeroTier/i.test(name)) continue
    const home = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)
    out.push({ ip: a.address, name, rank: (home ? 0 : 4) + (/^(en0|wl|wi-?fi)/i.test(name) ? 0 : 1) })
  }
  return out.sort((x, y) => x.rank - y.rank).map(({ ip, name }) => ({ ip, name }))
}

// null = send everything, false = impossible range, [from, to] = send this part.
export function parseRange(h, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(h || '')
  if (!m || (!m[1] && !m[2])) return null
  const a = m[1] ? +m[1] : Math.max(0, size - +m[2]), b = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1
  return a > b || a >= size ? false : [a, b]
}

export function phoneName(ua = '') {
  if (/iPhone/.test(ua)) return 'iPhone'
  if (/iPad/.test(ua)) return 'iPad'
  if (/Android/.test(ua)) return /SamsungBrowser|SM-/.test(ua) ? 'Samsung phone' : /Mobile/.test(ua) ? 'Android phone' : 'Android tablet'
  return /Windows/.test(ua) ? 'Windows PC' : /Macintosh/.test(ua) ? 'Mac or iPad' : 'Phone'
}
