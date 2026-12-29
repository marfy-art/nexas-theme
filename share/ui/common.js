const $ = s => document.querySelector(s)
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const FOLD = '<svg class="bk" viewBox="0 0 156 128" preserveAspectRatio="none" aria-hidden="true"><path vector-effect="non-scaling-stroke" d="M18 1H58c8 0 11 3 16 8s9 8 17 8h46a18 18 0 0 1 18 18v74a18 18 0 0 1-18 18H18A18 18 0 0 1 1 109V18A17 17 0 0 1 18 1Z"/></svg><i></i><i></i><i></i>'
const folder = (title, text) => `<span class="fx">${FOLD}<span class="fr"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg></span></span><span class="tx"><b>${title}</b><span class="dim">${text}</span></span>`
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
    if (!e) { e = document.createElement('li'); e.className = ul.ready ? 'item new' : 'item'; e.dataset.id = id }
    if (e.src !== html) { e.innerHTML = html; e.src = html }
    if (live) live(e)
    const next = at ? at.nextSibling : ul.firstChild
    if (next !== e) ul.insertBefore(e, next)
    at = e; old.delete(id)
  }
  for (const e of old.values()) e.remove()
  ul.ready = true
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
/* ----- paper animation ----- */
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const TINTS = ['#fff', 'color-mix(in srgb,var(--c3) 55%,#fff)', 'color-mix(in srgb,var(--c2) 60%,#fff)', 'color-mix(in srgb,var(--c1) 50%,#fff)']
const kind = name => (/\.([a-z0-9]{1,5})$/i.exec(name)?.[1] || 'file').toUpperCase()
let sheets = 0
// One sheet flies along a curve inside `box`, from one point to the other.
function fly(box, [x0, y0], [x1, y1], { lift = 90, ms = 1050, small = .45 } = {}) {
  if (calm.matches || document.hidden || box.querySelectorAll('.fly').length > 7) return
  const e = document.createElement('i'), n = sheets++, spin = (n % 2 ? 1 : -1) * (10 + (n * 7) % 14)
  e.className = 'fly'; e.style.background = TINTS[n % 4]; box.append(e)
  const mx = (x0 + x1) / 2 + ((n * 37) % 40) - 20, my = Math.min(y0, y1) - lift - ((n * 23) % 26), K = []
  for (let i = 0; i <= 14; i++) {
    const t = i / 14, a = (1 - t) ** 2, b = 2 * t * (1 - t), c = t * t
    K.push({ transform: `translate(${a * x0 + b * mx + c * x1}px,${a * y0 + b * my + c * y1}px) translate(-50%,-50%) rotate(${spin * Math.sin(t * Math.PI * 1.5)}deg) scale(${small + (1 - small) * Math.sin(Math.PI * Math.min(1, t * .85 + .12))})`, opacity: t < .06 ? t / .06 : t > .93 ? (1 - t) / .07 : 1 })
  }
  e.animate(K, { duration: ms, easing: 'cubic-bezier(.45,.05,.4,1)' }).finished.finally(() => e.remove())
}
// Small dots that jump out when something lands.
function burst(box, x, y) {
  if (calm.matches || document.hidden) return
  for (let i = 0; i < 12; i++) {
    const e = document.createElement('i'), a = -Math.PI * (.08 + .84 * i / 11), d = 58 + (i * 31) % 46
    e.className = 'spark'; e.style.background = `color-mix(in srgb,var(--c${1 + i % 3}) 62%,var(--sp))`; box.append(e)
    const at = (k, s) => `translate(${x + Math.cos(a) * d * k}px,${y + Math.sin(a) * d * k + (k > 1 ? 26 : 0)}px) scale(${s})`
    e.animate([{ transform: at(.1, .3), opacity: 1 }, { transform: at(1, 1), opacity: 1, offset: .5, easing: 'ease-in' }, { transform: at(1.15, .4), opacity: 0 }], { duration: 850 + (i % 4) * 90, easing: 'cubic-bezier(.15,.8,.4,1)' }).finished.finally(() => e.remove())
  }
}
const CRC = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n })
function crc32(buf) { const b = new Uint8Array(buf); let c = -1; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0 }
