const $ = s => document.querySelector(s)
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const FOLD = '<svg class="bk" viewBox="0 0 156 128" preserveAspectRatio="none" aria-hidden="true"><path vector-effect="non-scaling-stroke" d="M18 1H58c8 0 11 3 16 8s9 8 17 8h46a18 18 0 0 1 18 18v74a18 18 0 0 1-18 18H18A18 18 0 0 1 1 109V18A17 17 0 0 1 18 1Z"/></svg><i></i><i></i><i></i>'
function size(n) {
  if (n < 1000) return n + ' B'
  let u = -1
  do { n /= 1000; u++ } while (n >= 999.5 && u < 3)
  return (n < 10 && u ? n.toFixed(1) : Math.round(n)) + ' ' + ['KB', 'MB', 'GB', 'TB'][u]
}
function left(s) { return !isFinite(s) ? '' : s < 60 ? Math.max(1, Math.round(s)) + ' s left' : s < 3600 ? Math.round(s / 60) + ' min left' : (s / 3600).toFixed(1) + ' h left' }
// Changes the page only where something changed, so focus, selection and scroll stay put.
function list(ul, rows) {
  const old = new Map([...ul.children].map(e => [e.dataset.id, e]))
  let at = null
  for (const [id, html, live] of rows) {
    let e = old.get(id)
    if (!e) { e = document.createElement('li'); e.className = 'item'; e.dataset.id = id }
    if (e.src !== html) { e.innerHTML = html; e.src = html }
    if (live) live(e)
    const next = at ? at.nextSibling : ul.firstChild
    if (next !== e) ul.insertBefore(e, next)
    at = e; old.delete(id)
  }
  for (const e of old.values()) e.remove()
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true } catch {}
  const t = document.createElement('textarea'), was = document.activeElement // phones block the clipboard API on plain http
  t.value = text; t.style.cssText = 'position:fixed;top:0;opacity:0'; document.body.append(t); t.select(); t.setSelectionRange(0, text.length)
  const ok = document.execCommand('copy'); t.remove(); was?.focus?.(); return ok
}
// Live updates. Rebuilds the line by itself when nothing arrives for 11 seconds.
function live(url, { data, bye, line }) {
  let es, last, dead = false
  const open = () => {
    es?.close(); last = Date.now(); es = new EventSource(url)
    es.onmessage = e => { last = Date.now(); line(true); data(JSON.parse(e.data)) }
    es.addEventListener('beat', () => { last = Date.now(); line(true) })
    es.addEventListener('bye', () => { bye?.() })
    es.onerror = () => line(false)
  }
  const t = setInterval(() => { if (!dead && (Date.now() - last > 11e3 || es.readyState === 2)) { line(false); open() } }, 3000)
  document.addEventListener('visibilitychange', () => { if (!dead && !document.hidden && Date.now() - last > 5e3) open() })
  open()
  return () => { dead = true; clearInterval(t); es.close() }
}
const CRC = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n })
function crc32(buf) { const b = new Uint8Array(buf); let c = -1; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0 }
