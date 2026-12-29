// Opens the NEXUS page on a phone by itself when it joins the laptop's own Wi-Fi.
// Every phone asks a few well known addresses "is there internet?" right after joining. While a phone is new here,
// those questions are answered with the NEXUS page, the way a hotel Wi-Fi shows its sign-in page.
// Only those few names are touched, only on the laptop's own Wi-Fi, and only until the phone is done or 10 minutes have passed.
import dgram from 'node:dgram'
import dns from 'node:dns'
import http from 'node:http'

const CHECKS = /^(connectivitycheck\.(gstatic|android|platform\.hicloud)\.com|clients[13]\.google\.com|www\.google\.com|play\.googleapis\.com|captive\.apple\.com|www\.apple\.com|connect\.rom\.miui\.com|conn[12]\.(oppomobile|coloros)\.com|wifi\.vivo\.com\.cn|connectivity\.samsung\.com\.cn|www\.msft(connecttest|ncsi)\.com|detectportal\.firefox\.com)$/i
export const isCheck = name => CHECKS.test(name)
const NEW_MS = 600e3
const log = (...a) => process.env.NEXUS_LOG && console.log(new Date().toTimeString().slice(0, 8), ...a) // to find out why a phone does not open the page

export function question(q) { // the one name a DNS packet asks for
  if (q.length < 17 || q.readUInt16BE(4) !== 1 || q[2] & 0x80) return null
  const parts = []
  let i = 12
  while (i < q.length && q[i]) { if (q[i] > 63 || i + q[i] >= q.length) return null; parts.push(q.toString('latin1', i + 1, i + 1 + q[i])); i += q[i] + 1 }
  return i + 5 <= q.length ? { name: parts.join('.'), type: q.readUInt16BE(i + 1), end: i + 5 } : null
}
export function answer(q, to, ip) { // A = our address, anything else = "nothing here"
  const a = to.type === 1, head = Buffer.from([q[0], q[1], 0x81, 0x80, 0, 1, 0, a ? 1 : 0, 0, 0, 0, 0])
  return Buffer.concat([head, q.subarray(12, to.end), a ? Buffer.from([0xc0, 12, 0, 1, 0, 1, 0, 0, 0, 0, 0, 4, ...ip.split('.').map(Number)]) : Buffer.alloc(0)])
}

// page() = the address to open, busy(client) = that phone has NEXUS open right now
export async function openPortal({ ip, page, busy, dnsPort = 53, webPort = 80 }) {
  const seen = new Map() // client -> { since, free }
  const held = c => {
    if (!seen.has(c)) seen.set(c, { since: Date.now(), free: false })
    const s = seen.get(c)
    if (!s.free && Date.now() - s.since > NEW_MS && !busy(c)) s.free = true
    return !s.free
  }
  const up = dns.getServers().find(s => /^\d+(\.\d+){3}$/.test(s) && s !== ip && !s.startsWith('127.'))
  const d = dgram.createSocket('udp4')
  d.on('message', (q, from) => {
    const to = question(q)
    if (to && (isCheck(to.name) || /connect|captive|portal|ncsi|204|check|dns/i.test(to.name))) log('dns', from.address, to.name, to.type, isCheck(to.name) && held(from.address) ? '-> NEXUS' : '-> normal')
    if (to && isCheck(to.name) && held(from.address)) return d.send(answer(q, to, ip), from.port, from.address)
    if (!up) return
    const f = dgram.createSocket('udp4'), end = () => { clearTimeout(t); try { f.close() } catch {} }, t = setTimeout(end, 4000) // everything else goes to the normal DNS server
    f.on('error', end); f.on('message', r => { d.send(r, from.port, from.address); end() })
    f.send(q, 53, up)
  })
  const w = http.createServer((req, res) => {
    const c = req.socket.remoteAddress; log('web', c, req.headers.host, req.url.slice(0, 60), held(c) ? '-> NEXUS' : '-> normal', req.headers['user-agent'])
    res.setHeader('cache-control', 'no-store'); res.setHeader('connection', 'close')
    if (!held(c) && /^\/(generate|gen)_204/.test(req.url)) { res.writeHead(204); return res.end() }
    const to = page(); res.writeHead(302, { location: to, 'content-type': 'text/html' }); res.end(`<a href="${to}">Open NEXUS</a>`)
  })
  const ready = (s, go) => new Promise((ok, no) => { s.once('error', no); go(ok) })
  const close = () => { try { d.close() } catch {} w.close(); w.closeAllConnections() }
  try { await ready(d, ok => d.bind(dnsPort, ip, ok)); await ready(w, ok => w.listen(webPort, ip, ok)) } catch (e) { close(); throw e }
  d.on('error', () => {}); w.on('error', () => {})
  return { close, free: c => { held(c); seen.get(c).free = true }, forget: () => seen.clear() }
}
