// The files on a phone, seen from the laptop. The phone app keeps one request open and gets a question back on it, so nothing has to be let in on the phone.
// Like in disk.mjs, the page of the laptop only ever sees numbers. A number starting with q is something on a phone.
import { createHash, randomBytes } from 'node:crypto'
import { cleanName } from './util.mjs'

const salt = randomBytes(16), seen = new Map(), PIC = /\.(jpe?g|png|gif|webp|bmp|heic|avif|mp4|mov|mkv|webm|3gp)$/i
export const isFar = id => typeof id === 'string' && id[0] === 'q'
const idOf = (d, f) => {
  const id = 'q' + createHash('sha1').update(salt).update(d.id + ':' + f.id).digest('hex').slice(0, 16)
  if (seen.size > 1e5) for (const k of [...seen.keys()].slice(0, 5e4)) seen.delete(k)
  seen.set(id, { ...f, d }); return id
}
export const far = id => { const f = isFar(id) && seen.get(id); return f && f.d.far && f.d.status === 'ok' ? f : null }
export function open(d) { close(d); d.far = { todo: [], open: new Map(), wait: null, n: 0 } }
export function close(d) { const f = d.far; if (!f) return; d.far = null; f.wait?.({}); for (const q of f.open.values()) q({ error: 'gone' }) }
/** The phone waits here for the next question. */
export function next(d, res) {
  const f = d.far; if (!f) return Promise.resolve({ off: true })
  f.wait?.({}); if (f.todo.length) return Promise.resolve(f.todo.shift())
  return new Promise(ok => { const end = v => { clearTimeout(t); if (f.wait === end) f.wait = null; ok(v) }, t = setTimeout(end, 12e3, {}); f.wait = end; res.once('close', end) })
}
export function tell(d, n, data) { const q = d.far?.open.get(n); if (!q) return false; q(data); return true }
function ask(d, what, data = {}, ms = 15e3) {
  const f = d.far; if (!f) return Promise.resolve({ error: 'gone' })
  const n = ++f.n, q = { n, do: what, ...data }
  return new Promise(ok => {
    const t = setTimeout(() => end({ error: 'slow' }), ms), end = v => { clearTimeout(t); f.open.delete(n); ok(v) }
    f.open.set(n, end); f.wait ? f.wait(q) : f.todo.push(q)
  })
}
const num = x => Number.isFinite(x) && x > 0 ? Math.round(x) : 0
const row = (d, f) => { const name = String(f?.name ?? '').slice(0, 255), folder = !!f?.folder; return { id: idOf(d, { id: String(f?.id), name, folder, size: num(f?.size) }), name, folder, app: false, pic: !folder && PIC.test(name) ? num(f.at) || 1 : 0, size: folder ? 0 : num(f?.size), at: num(f?.at), ...(f?.in && { in: String(f.in).slice(0, 255) }) } }
const rows = (d, l) => (Array.isArray(l) ? l.slice(0, 3000) : []).map(f => row(d, f))
export const top = d => idOf(d, { id: '', name: d.name, folder: true, size: 0 })
export async function list(id) {
  const f = far(id); if (!f) return { error: 'gone' }
  const r = await ask(f.d, 'list', { id: f.id }); if (r.error) return { error: r.error === 'closed' ? 'closed' : 'gone' }
  const crumbs = [{ id: top(f.d), name: f.d.name }, ...(Array.isArray(r.crumbs) ? r.crumbs : []).slice(0, 40).map(c => ({ id: idOf(f.d, { id: String(c.id), name: String(c.name), folder: true, size: 0 }), name: String(c.name) }))]
  return { id: crumbs.at(-1).id, key: '', crumbs, up: crumbs.length > 1 ? crumbs.at(-2).id : '', items: rows(f.d, r.items), more: num(r.more), far: true, root: !f.id }
}
export async function subs(id) { const r = await list(id); return r.error ? r : { items: r.items.filter(f => f.folder).map(({ id, name }) => ({ id, name })).slice(0, 400) } }
export async function find(id, q) { const f = far(id); if (!f) return { error: 'gone' }; q = String(q).trim().slice(0, 100); if (q.length < 2) return { items: [], cut: false }; const r = await ask(f.d, 'find', { id: f.id, q }, 2e4); return { items: rows(f.d, r.items), cut: !!r.cut } }
export async function picture(id, big) { const f = far(id); if (!f || f.folder) return null; const r = await ask(f.d, 'pic', { id: f.id, big: !!big }); return Buffer.isBuffer(r) ? r : null }
export const WHY = { gone: 'The phone is no longer connected.', slow: 'The phone did not answer. Unlock it and try again.', closed: 'Android does not let NEXUS do this here.', name: 'There is already something with this name.' }
/** Asks the phone to do something with these things. Gives an error text or the answer back. */
export async function order(d, what, data) { const r = await ask(d, what, data, 2e4); return r.error ? WHY[r.error] || 'The phone could not do that.' : r }
export async function make(id) { const f = far(id); if (!f) return WHY.gone; if (!f.id) return 'Open the storage of the phone first.'; const r = await order(f.d, 'mkdir', { id: f.id }); return typeof r === 'string' ? r : { id: idOf(f.d, { id: String(r.id), name: String(r.name), folder: true, size: 0 }) } }
export async function rename(id, name) { const f = far(id); if (!f?.id) return WHY.gone; name = String(name).trim(); if (!name || cleanName(name) !== name) return 'This name does not work.'; const r = await order(f.d, 'rename', { id: f.id, name }); return typeof r === 'string' ? r : { id: idOf(f.d, { ...f, id: String(r.id), name }) } }
