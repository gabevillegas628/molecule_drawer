import { L, NUMBER, byId, neighbours, describe, physiological, fromSmiles, fromMolfile, component } from './chem.js'
import { render, toSvg, boundsOf, curve, join, ELEMENT_COLOUR } from './render.js'
import { escapeXml as esc } from './text.js'
import { LIBRARY, search, find, identify } from './library.js'
import { build, bookForm, haworth, FORMS } from './layouts.js'
import { conformer } from './conformers.js'
import { layout, EXAMPLES } from './pathway.js'
import { svgFile, pngFile, openFile } from './files.js'
import * as M from './model.js'

const $ = id => document.getElementById(id), stage = $('stage'), world = $('world'), art = $('art'), over = $('over')
let doc = M.blank(), sel = new Set(), shot = render(doc), docId = newId(), hover = null, guides = []
let view = { x: 0, y: 0, k: 1.25 }
const tool = { name: 'select' }
const mac = /Mac|iPhone|iPad/.test(navigator.platform)
function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6) }

// ---------- saving on this device

const STORE = 'molecule-drawer'
const read = (k, or) => { try { return JSON.parse(localStorage.getItem(`${STORE}:${k}`)) ?? or } catch { return or } }
const write = (k, v) => { try { localStorage.setItem(`${STORE}:${k}`, JSON.stringify(v)); return true } catch { return false } }
let warned = false
function keep() {
  const list = read('list', []).filter(d => d.id !== docId), empty = !M.KINDS.some(k => doc[k].length)
  if (!empty) {
    list.unshift({ id: docId, title: $('title').value, at: Date.now() })
    if (!write('doc:' + docId, doc) && !warned) { warned = true; toast('This browser is not letting the page save drawings. Export your work before you close it.') }
  } else localStorage.removeItem(`${STORE}:doc:${docId}`)
  write('list', list); write('last', docId)
}

// ---------- history

let past = [], future = [], lastKey = null, lastAt = 0
/** Run an edit as one undo step. Edits with the same key in quick succession share a step. */
function change(fn, key = null) {
  const before = JSON.stringify(doc), now = Date.now()
  const out = fn(doc)
  if (JSON.stringify(doc) === before) { draw(); return out }
  if (!key || key !== lastKey || now - lastAt > 1500) { past.push(before); if (past.length > 200) past.shift() }
  lastKey = key; lastAt = now; future = []
  settle(key)
  return out
}
function settle(key) {
  const ids = new Set(M.KINDS.flatMap(k => doc[k].map(o => o.id)))
  for (const id of sel) if (!ids.has(id)) sel.delete(id)
  draw(); inspect(key); keep(); buttons()
}
function step(from, to) {
  if (!from.length) return
  to.push(JSON.stringify(doc)); doc = JSON.parse(from.pop()); lastKey = null; hover = null
  settle()
}
const undo = () => step(past, future), redo = () => step(future, past)
function buttons() { $('undo').disabled = !past.length; $('redo').disabled = !future.length }

function load(next, { title = '', id = newId() } = {}) {
  doc = M.clean(next); docId = id; past = []; future = []; sel = new Set(); hover = null
  $('title').value = title
  settle(); fit()
}

// ---------- drawing the screen

const line = (x1, y1, x2, y2, c, w = 1) => `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${c}" stroke-width="${w / view.k}" fill="none"/>`
const PICK = '#2563eb'

function draw(light) {
  if (!light) { shot = render(doc); art.innerHTML = shot.svg }
  world.setAttribute('transform', `translate(${view.x} ${view.y}) scale(${view.k})`)
  const at = byId(doc.atoms), k = view.k
  let s = ''
  const mark = (o, kind, c, soft) => {
    if (kind === 'atoms') return `<circle cx="${o.x}" cy="${o.y}" r="9" fill="${c}" opacity="${soft}"/>`
    if (kind === 'bonds') { const a = at.get(o.a), b = at.get(o.b); return a && b ? `<path d="M${a.x} ${a.y}L${b.x} ${b.y}" stroke="${c}" stroke-width="10" stroke-linecap="round" opacity="${soft}"/>` : '' }
    const b = shot.boxes.get(o.id)
    return b ? `<rect x="${b.x0 - 3}" y="${b.y0 - 3}" width="${b.x1 - b.x0 + 6}" height="${b.y1 - b.y0 + 6}" rx="4" fill="${kind === 'shapes' ? 'none' : c}" fill-opacity="${soft * 0.6}" stroke="${c}" stroke-opacity=".6" stroke-width="${1 / k}"/>` : ''
  }
  for (const kind of M.KINDS) for (const o of doc[kind]) if (sel.has(o.id)) s += mark(o, kind, PICK, 0.17)
  if (hover && !drag) { const h = M.get(doc, hover.id); if (h) s += mark(h.o, h.kind, tool.name === 'erase' ? '#dc2626' : PICK, 0.26) }
  for (const id of shot.problems) { const a = at.get(id); if (a) s += `<circle cx="${a.x}" cy="${a.y}" r="12" fill="none" stroke="#dc2626" stroke-width="${1.6 / k}" stroke-dasharray="${4 / k} ${3 / k}"/>` }
  for (const h of handles()) s += h.kind === 'turn'
    ? line(h.x, h.y, h.x, h.y + 20 / k, PICK) + `<circle cx="${h.x}" cy="${h.y}" r="${6 / k}" fill="#fff" stroke="${PICK}" stroke-width="${1.6 / k}"/>`
    : `<circle cx="${h.x}" cy="${h.y}" r="${5 / k}" fill="${h.kind === 'bend' ? '#fff' : PICK}" stroke="${PICK}" stroke-width="${1.6 / k}"/>`
  for (const g of guides) s += line(...g, '#db2777')
  s += drag?.preview ?? ''
  over.innerHTML = s
  $('zoom').textContent = Math.round(k * 80) + '%'
  const empty = !M.KINDS.some(kind => doc[kind].length)
  if (empty !== !!$('empty').firstChild) {
    $('empty').innerHTML = empty ? 'Pick a compound on the left, draw with the tools above, or have a whole pathway laid out for you.<br><button id="emptypath">Open the pathway maker</button>' : ''
    $('emptypath')?.addEventListener('click', openPathway)
  }
}

function handles() {
  if (tool.name !== 'select' || !sel.size) return []
  const one = sel.size === 1 ? M.get(doc, [...sel][0]) : null
  if (one?.kind === 'arrows') { const m = curve(one.o).at(0.5); return [{ kind: 'x1', x: one.o.x1, y: one.o.y1 }, { kind: 'x2', x: one.o.x2, y: one.o.y2 }, { kind: 'bend', x: m.x, y: m.y }] }
  if (one?.kind === 'shapes') { const { x, y, w, h } = one.o; return [{ kind: 'nw', x, y }, { kind: 'ne', x: x + w, y }, { kind: 'sw', x, y: y + h }, { kind: 'se', x: x + w, y: y + h }] }
  if (doc.atoms.filter(a => sel.has(a.id)).length > 1) { const b = boundsOf(shot, sel); return b ? [{ kind: 'turn', x: (b.x0 + b.x1) / 2, y: b.y0 - 28 / view.k }] : [] }
  return []
}

function fit() {
  const r = $('canvas').getBoundingClientRect(), b = shot.box
  if (!b || !r.width) { view = { x: r.width / 2, y: r.height / 2, k: 1.25 }; draw(true); return }
  const k = Math.max(0.08, Math.min(1.6, (r.width - 70) / (b.x1 - b.x0 || 1), (r.height - 80) / (b.y1 - b.y0 || 1)))
  view = { k, x: r.width / 2 - (b.x0 + b.x1) / 2 * k, y: r.height / 2 - (b.y0 + b.y1) / 2 * k }
  draw(true)
}
function zoomBy(f, px, py) {
  const r = stage.getBoundingClientRect(), x = px ?? r.width / 2, y = py ?? r.height / 2, k = Math.max(0.08, Math.min(8, view.k * f))
  view = { k, x: x - (x - view.x) * k / view.k, y: y - (y - view.y) * k / view.k }
  draw(true)
}

let toastTimer
function toast(text) { const t = $('toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 4200) }

// ---------- finding things under the pointer

const within = (b, x, y, p = 0) => b && x > b.x0 - p && x < b.x1 + p && y > b.y0 - p && y < b.y1 + p
function segment(x, y, a, b) { const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(a.x + dx * t - x, a.y + dy * t - y) }

function hit(x, y) {
  const slack = Math.max(1, 1 / view.k), at = byId(doc.atoms)
  const a = M.atomAt(doc, x, y, 9 * slack)
  if (a) return { id: a.id, kind: 'atoms' }
  const lab = doc.atoms.find(a => (a.label || a.el !== 'C') && within(shot.boxes.get(a.id), x, y, 1))
  if (lab) return { id: lab.id, kind: 'atoms' }
  for (const t of [...doc.texts].reverse()) if (within(shot.boxes.get(t.id), x, y, 3)) return { id: t.id, kind: 'texts' }
  let best = null, d = 6 * slack
  for (const b of doc.bonds) { const e = segment(x, y, at.get(b.a), at.get(b.b)); if (e < d) { d = e; best = b } }
  if (best) return { id: best.id, kind: 'bonds' }
  for (const r of [...doc.arrows].reverse()) {
    const c = curve(r)
    for (let i = 0; i < 24; i++) if (segment(x, y, c.at(i / 24), c.at((i + 1) / 24)) < 7 * slack) return { id: r.id, kind: 'arrows' }
    if (shot.parts.get(r.id)?.parts.some(p => within(p.box, x, y, 2))) return { id: r.id, kind: 'arrows' }
  }
  for (const s of [...doc.shapes].reverse()) {
    const edge = within(s2(s), x, y, 5) && !(s.kind !== 'membrane' && within(s2(s), x, y, -7))
    if (edge || (sel.has(s.id) && within(s2(s), x, y)) || (s.fill && s.fill !== 'none' && within(s2(s), x, y))) return { id: s.id, kind: 'shapes' }
  }
  return null
}
const s2 = s => ({ x0: s.x, y0: s.y, x1: s.x + s.w, y1: s.y + s.h })

// ---------- pointer

let drag = null, pan = false
const pointers = new Map()
const spot = e => { const r = stage.getBoundingClientRect(); return { x: (e.clientX - r.left - view.x) / view.k, y: (e.clientY - r.top - view.y) / view.k } }
/** Where a dragged bond ends: standard length, in 30 degree steps, or wherever the pointer is when free. */
const snapTo = (p, q, free) => {
  if (free && Math.hypot(q.x - p.x, q.y - p.y) > 6) return { x: q.x, y: q.y }
  const t = Math.round(Math.atan2(q.y - p.y, q.x - p.x) / (Math.PI / 6)) * Math.PI / 6
  return { x: p.x + L * Math.cos(t), y: p.y + L * Math.sin(t) }
}
const sketch = (p, q) => line(p.x, p.y, q.x, q.y, PICK, 2.2 * view.k)

stage.addEventListener('pointerdown', e => {
  document.activeElement?.blur?.(); stage.focus({ preventScroll: true })
  try { stage.setPointerCapture(e.pointerId) } catch { /* the pointer has already gone */ }
  pointers.set(e.pointerId, e)
  if (pointers.size === 2) { cancelDrag(); const [a, b] = [...pointers.values()]; drag = { type: 'pinch', d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) }; return }
  const p = spot(e)
  if (e.button === 1 || pan || (e.button === 0 && e.altKey && tool.name === 'select' && !hit(p.x, p.y))) { drag = { type: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y }; e.preventDefault(); return }
  if (e.button) return
  const h = hit(p.x, p.y), base = { p, before: JSON.stringify(doc), moved: false, sx: e.clientX, sy: e.clientY }
  hover = null
  if (tool.name === 'select') {
    const g = handles().find(g => Math.hypot(g.x - p.x, g.y - p.y) < 10 / view.k)
    if (g?.kind === 'turn') { const b = boundsOf(shot, sel); drag = { ...base, type: 'turn', cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2 }; return }
    if (g) { drag = { ...base, type: 'handle', part: g.kind, id: [...sel][0], from: { ...M.get(doc, [...sel][0]).o } }; return }
    if (!h) { drag = { ...base, type: 'box', keep: e.shiftKey ? new Set(sel) : new Set() }; if (!e.shiftKey) choose([]); return }
    const group = whole(h)
    let narrow = null
    if (e.shiftKey) { const on = [...group].every(id => sel.has(id)); choose(on ? [...sel].filter(id => !group.has(id)) : [...sel, ...group]); if (on) return }
    else if (!sel.has(h.id)) choose(group)
    else if (h.kind === 'atoms' || h.kind === 'bonds') narrow = h.id
    drag = { ...base, type: 'move', narrow, ids: new Set(sel), box: boundsOf(shot, sel), others: neighboursOf(sel) }
  } else if (tool.name === 'erase') { drag = { ...base, type: 'erase' }; eraseAt(p) }
  else if (tool.name === 'draw' || tool.name === 'group') {
    const a = h?.kind === 'atoms' ? doc.atoms.find(o => o.id === h.id) : null
    if (h?.kind === 'bonds') { bondClick(h.id); return }
    drag = { ...base, type: 'bond', atom: a, origin: a ?? p }
  } else if (tool.name === 'chain') {
    const a = h?.kind === 'atoms' ? doc.atoms.find(o => o.id === h.id) : null
    drag = { ...base, type: 'chain', atom: a, origin: a ?? p }
  } else if (tool.name === 'haworth') {
    placeRing(tool.kind, p)
  } else if (tool.name === 'ring') {
    const ids = change(d => M.ring(d, tool.size, { ...p, aromatic: tool.aromatic, atom: h?.kind === 'atoms' ? d.atoms.find(o => o.id === h.id) : null, bond: h?.kind === 'bonds' ? d.bonds.find(o => o.id === h.id) : null }))
    void ids
  } else if (tool.name === 'charge') {
    const a = h?.kind === 'atoms' ? h : M.atomAt(doc, p.x, p.y, 15)
    if (a) chargeAtom(a.id, tool.by)
  } else if (tool.name === 'arrow') drag = { ...base, type: 'arrow', origin: p }
  else if (tool.name === 'shape') drag = { ...base, type: 'shape', origin: p }
  else if (tool.name === 'text') {
    if (h?.kind === 'texts') { choose([h.id]); setTool({ name: 'select' }); focusField('text'); return }
    const id = change(d => { const t = { id: d.next++, x: p.x, y: p.y - 6, text: 'Text', size: 16 }; d.texts.push(t); return t.id })
    setTool({ name: 'select' }); choose([id]); focusField('text', true)
  }
})

// The press sets the focus itself; the browser would otherwise take it back from a text box it just opened.
stage.addEventListener('mousedown', e => e.preventDefault())

stage.addEventListener('pointermove', e => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, e)
  const p = spot(e)
  if (!drag) {
    const h = hit(p.x, p.y)
    if (h?.id !== hover?.id) { hover = h; draw(true) }
    stage.style.cursor = tool.name === 'select' && !pan ? (handles().some(g => Math.hypot(g.x - p.x, g.y - p.y) < 10 / view.k) ? 'pointer' : h ? 'move' : '') : ''
    return
  }
  if (drag.type === 'pinch') {
    const [a, b] = [...pointers.values()]; if (!b) return
    const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), r = stage.getBoundingClientRect()
    zoomBy(d / drag.d, (a.clientX + b.clientX) / 2 - r.left, (a.clientY + b.clientY) / 2 - r.top); drag.d = d; return
  }
  if (drag.type === 'pan') { view.x = drag.vx + e.clientX - drag.sx; view.y = drag.vy + e.clientY - drag.sy; draw(true); return }
  if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 4) return
  drag.moved = true; drag.now = p
  const free = e.shiftKey || e.altKey
  if (drag.type === 'move') {
    if (drag.narrow && sel.size > 1 && e.ctrlKey) { choose([drag.narrow]); drag.ids = new Set(sel) }
    doc = JSON.parse(drag.before)
    let dx = p.x - drag.p.x, dy = p.y - drag.p.y
    guides = []
    if (!free && drag.box) {
      // Line up with the middles of other things.
      const cx = (drag.box.x0 + drag.box.x1) / 2, cy = (drag.box.y0 + drag.box.y1) / 2, near = 6 / view.k
      const X = nearest(drag.others.map(b => (b.x0 + b.x1) / 2), cx + dx, near), Y = nearest(drag.others.map(b => (b.y0 + b.y1) / 2), cy + dy, near), big = 4000
      if (X !== null) { dx = X - cx; guides.push([X, cy + dy - big, X, cy + dy + big]) }
      if (Y !== null) { dy = Y - cy; guides.push([cx + dx - big, Y, cx + dx + big, Y]) }
    }
    M.move(doc, drag.ids, dx, dy); draw()
  } else if (drag.type === 'turn') {
    doc = JSON.parse(drag.before)
    let t = Math.atan2(p.y - drag.cy, p.x - drag.cx) + Math.PI / 2
    if (!free) t = Math.round(t / (Math.PI / 12)) * Math.PI / 12
    drag.t = t; M.rotate(doc, sel, t, drag.cx, drag.cy); draw()
    $('hint').textContent = `${Math.round(((t * 180 / Math.PI + 540) % 360) - 180)}°, hold Shift to turn freely`
  } else if (drag.type === 'handle') {
    const o = M.get(doc, drag.id).o, f = drag.from
    if (drag.part === 'x1' || drag.part === 'x2') { const q = drag.part === 'x1' ? { x: f.x2, y: f.y2 } : { x: f.x1, y: f.y1 }, s = level(q, p, free); if (drag.part === 'x1') { o.x1 = s.x; o.y1 = s.y } else { o.x2 = s.x; o.y2 = s.y } }
    else if (drag.part === 'bend') { const dx = o.x2 - o.x1, dy = o.y2 - o.y1, d = Math.hypot(dx, dy) || 1; let b = ((p.x - (o.x1 + o.x2) / 2) * dy - (p.y - (o.y1 + o.y2) / 2) * dx) / d / d; b = Math.max(-1.5, Math.min(1.5, b)); if (Math.abs(b) < 0.04) b = 0; o.bend = b }
    else { const x0 = drag.part[1] === 'w' ? p.x : f.x, x1 = drag.part[1] === 'e' ? p.x : f.x + f.w, y0 = drag.part[0] === 'n' ? p.y : f.y, y1 = drag.part[0] === 's' ? p.y : f.y + f.h; Object.assign(o, { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.max(12, Math.abs(x1 - x0)), h: Math.max(8, Math.abs(y1 - y0)) }) }
    draw()
  } else if (drag.type === 'box') {
    const b = { x0: Math.min(p.x, drag.p.x), x1: Math.max(p.x, drag.p.x), y0: Math.min(p.y, drag.p.y), y1: Math.max(p.y, drag.p.y) }, got = new Set(drag.keep), at = byId(doc.atoms)
    for (const a of doc.atoms) if (within(b, a.x, a.y)) got.add(a.id)
    for (const k of doc.bonds) if (within(b, at.get(k.a).x, at.get(k.a).y) && within(b, at.get(k.b).x, at.get(k.b).y)) got.add(k.id)
    for (const r of doc.arrows) { const m = curve(r).at(0.5); if (within(b, m.x, m.y)) got.add(r.id) }
    for (const t of [...doc.texts, ...doc.shapes]) { const c = shot.boxes.get(t.id); if (within(b, c.x0, c.y0) && within(b, c.x1, c.y1)) got.add(t.id) }
    sel = got
    drag.preview = `<rect x="${b.x0}" y="${b.y0}" width="${b.x1 - b.x0}" height="${b.y1 - b.y0}" fill="${PICK}" fill-opacity=".06" stroke="${PICK}" stroke-width="${1 / view.k}"/>`
    draw(true)
  } else if (drag.type === 'erase') eraseAt(p)
  else if (drag.type === 'bond') {
    const other = M.atomAt(doc, p.x, p.y, 10)
    drag.end = other && other !== drag.atom ? other : snapTo(drag.origin, p, free)
    drag.preview = sketch(drag.origin, drag.end); draw(true)
  } else if (drag.type === 'chain') {
    drag.points = zigzag(drag, p)
    drag.preview = drag.points.map((q, i) => sketch(i ? drag.points[i - 1] : drag.origin, q)).join(''); draw(true)
    $('hint').textContent = `${drag.points.length + (drag.atom ? 0 : 1)} carbons`
  } else if (drag.type === 'arrow') { drag.end = level(drag.origin, p, free); drag.preview = sketch(drag.origin, drag.end); draw(true) }
  else if (drag.type === 'shape') { const o = drag.origin; drag.preview = `<rect x="${Math.min(o.x, p.x)}" y="${Math.min(o.y, p.y)}" width="${Math.abs(p.x - o.x)}" height="${Math.abs(p.y - o.y)}" fill="none" stroke="${PICK}" stroke-width="${1.5 / view.k}"/>`; draw(true) }
})

const nearest = (list, v, d) => list.reduce((b, x) => Math.abs(x - v) < (b === null ? d : Math.abs(b - v)) ? x : b, null)
/** Ends of arrows settle on level, upright and 45 degree lines when close to them. */
function level(q, p, free) {
  if (free) return p
  const t = Math.atan2(p.y - q.y, p.x - q.x), d = Math.hypot(p.x - q.x, p.y - q.y), s = Math.round(t / (Math.PI / 4)) * Math.PI / 4
  return Math.abs(t - s) < 0.09 ? { x: q.x + d * Math.cos(s), y: q.y + d * Math.sin(s) } : p
}
function zigzag(d, p) {
  const len = Math.hypot(p.x - d.origin.x, p.y - d.origin.y), run = L * Math.cos(Math.PI / 6), n = Math.max(1, Math.round(len / run)), t = Math.round(Math.atan2(p.y - d.origin.y, p.x - d.origin.x) / (Math.PI / 6)) * Math.PI / 6
  // Start on the side that keeps clear of what the atom is already bonded to.
  let sign = -1
  if (d.atom) { const at = byId(doc.atoms), o = neighbours(doc).get(d.atom.id)[0]; if (o) { const q = at.get(o.id); sign = (q.x - d.atom.x) * -Math.sin(t) + (q.y - d.atom.y) * Math.cos(t) >= 0 ? -1 : 1; sign *= Math.cos(Math.atan2(q.y - d.atom.y, q.x - d.atom.x) - t) < 0 ? 1 : -1; if (Math.cos(Math.atan2(q.y - d.atom.y, q.x - d.atom.x) - t) < 0) sign = -sign * -1 } }
  let x = d.origin.x, y = d.origin.y
  return Array.from({ length: n }, (_, i) => { const a = t + (i % 2 ? -sign : sign) * Math.PI / 6; x += L * Math.cos(a); y += L * Math.sin(a); return { x, y } })
}
function neighboursOf(ids) {
  const done = new Set(ids), out = []
  for (const a of doc.atoms) if (!done.has(a.id)) { const m = M.molecule(doc, a.id); m.forEach(i => done.add(i)); const b = boundsOf(shot, new Set(doc.atoms.filter(o => m.has(o.id)).map(o => o.id))); if (b) out.push(b) }
  for (const r of doc.arrows) if (!ids.has(r.id)) out.push({ x0: Math.min(r.x1, r.x2), x1: Math.max(r.x1, r.x2), y0: Math.min(r.y1, r.y2), y1: Math.max(r.y1, r.y2) })
  return out
}
function cancelDrag() { if (drag?.before) doc = JSON.parse(drag.before); drag = null; guides = []; draw() }
function commit(before) { if (JSON.stringify(doc) !== before) { past.push(before); future = []; lastKey = null } settle() }

function finish(e) {
  pointers.delete(e.pointerId)
  const d = drag
  if (!d) return
  drag = null; guides = []; $('hint').textContent = HINTS[tool.name] ?? ''
  if (d.type === 'pinch' || d.type === 'pan') return
  if (d.type === 'move') {
    if (!d.moved) { if (d.narrow) choose([d.narrow]); else draw(true); return }
    M.fuse(doc, new Set([...d.ids].filter(id => doc.atoms.some(a => a.id === id)))); commit(d.before)
  } else if (d.type === 'turn') {
    const now = JSON.stringify(doc), after = meaning(), ring = hasRing()
    doc = JSON.parse(d.before)
    if (now !== d.before && (ring || after !== meaning())) { settle(); toast(REFUSED) } else { doc = JSON.parse(now); commit(d.before) }
  } else if (['handle', 'erase'].includes(d.type)) commit(d.before)
  else if (d.type === 'box') { draw(true); inspect() }
  else if (d.type === 'bond') {
    const set = tool.name === 'group' ? tool.atom : tool.el === 'C' ? {} : { el: tool.el }
    change(doc => {
      const bond = tool.name === 'group' ? tool.bond ?? {} : bondOf(tool.bond)
      if (d.moved && d.end) {
        const from = d.atom ? doc.atoms.find(a => a.id === d.atom.id) : M.addAtom(doc, d.origin.x, d.origin.y)
        const to = d.end.id ? doc.atoms.find(a => a.id === d.end.id) : M.atomAt(doc, d.end.x, d.end.y, 5) ?? M.addAtom(doc, d.end.x, d.end.y, set)
        const old = M.addBond(doc, from, to, bond)
        if (old && d.end.id) Object.assign(old, bond)
      } else if (d.atom) {
        const a = doc.atoms.find(a => a.id === d.atom.id)
        if (tool.name === 'draw' && tool.el !== 'C') { if (a.el !== tool.el || a.label) { a.el = tool.el; delete a.label; delete a.show; delete a.q } else M.sprout(doc, a, { bond, atom: set, up: d.p.y <= a.y }) }
        else M.sprout(doc, a, { atom: set, bond, up: d.p.y <= a.y })
      } else {
        const a = M.addAtom(doc, d.origin.x, d.origin.y, set)
        if (tool.name === 'draw' && tool.el === 'C') M.sprout(doc, a, { bond })
      }
    })
  } else if (d.type === 'chain' && d.points) change(doc => { let a = d.atom ? doc.atoms.find(a => a.id === d.atom.id) : M.addAtom(doc, d.origin.x, d.origin.y); for (const q of d.points) { const b = M.atomAt(doc, q.x, q.y, 5) ?? M.addAtom(doc, q.x, q.y); M.addBond(doc, a, b); a = b } })
  else if (d.type === 'arrow') {
    const end = d.end ?? { x: d.origin.x + 90, y: d.origin.y }
    const id = change(doc => { const r = { id: doc.next++, x1: d.origin.x, y1: d.origin.y, x2: end.x, y2: end.y, ...tool.set }; doc.arrows.push(r); return r.id })
    setTool({ name: 'select' }); choose([id])
  } else if (d.type === 'shape') {
    const q = d.now ?? { x: d.origin.x + 160, y: d.origin.y + (tool.kind === 'membrane' ? 40 : 100) }
    const id = change(doc => { const s = { id: doc.next++, kind: tool.kind, x: Math.min(d.origin.x, q.x), y: Math.min(d.origin.y, q.y), w: Math.max(20, Math.abs(q.x - d.origin.x)), h: Math.max(16, Math.abs(q.y - d.origin.y)), ...tool.set }; doc.shapes.push(s); return s.id })
    setTool({ name: 'select' }); choose([id])
  }
}
stage.addEventListener('pointerup', finish)
stage.addEventListener('pointercancel', e => { pointers.delete(e.pointerId); if (drag) cancelDrag() })
stage.addEventListener('pointerleave', () => { if (!drag && hover) { hover = null; draw(true) } })
stage.addEventListener('dblclick', e => {
  if (tool.name !== 'select') return
  const p = spot(e), h = hit(p.x, p.y)
  if (!h) return
  choose([h.id]); focusField({ atoms: 'label', texts: 'text', arrows: 'enzyme', shapes: 'text' }[h.kind], true)
})
stage.addEventListener('contextmenu', e => e.preventDefault())
stage.addEventListener('wheel', e => {
  e.preventDefault()
  const r = stage.getBoundingClientRect()
  if (e.ctrlKey || e.metaKey || (!e.shiftKey && Math.abs(e.deltaY) >= 100 && !e.deltaX && e.deltaMode === 0 && Number.isInteger(e.deltaY))) zoomBy(Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * (e.ctrlKey && Math.abs(e.deltaY) < 50 ? 0.01 : 0.0016)), e.clientX - r.left, e.clientY - r.top)
  else { view.x -= e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX; view.y -= e.shiftKey && !e.deltaX ? 0 : e.deltaY; draw(true) }
}, { passive: false })

const whole = h => h.kind === 'atoms' ? M.molecule(doc, h.id) : h.kind === 'bonds' ? M.molecule(doc, doc.bonds.find(b => b.id === h.id).a) : new Set([h.id])
function choose(ids) { sel = new Set(ids); draw(true); inspect() }
function eraseAt(p) { const h = hit(p.x, p.y); if (h) { M.remove(doc, new Set([h.id])); draw() } }
const bondOf = b => ({ order: 1, ...(b === 2 || b === 3 ? { order: b } : b && b !== 1 ? { style: b } : {}) })
function bondClick(id) {
  change(d => {
    const b = d.bonds.find(o => o.id === id), want = tool.name === 'draw' ? tool.bond : 1
    if (want === 1 || want === undefined) { if (b.style) delete b.style; else b.order = b.order % 3 + 1; delete b.side }
    else if (want === 2 && b.order === 2) b.side = ((b.side ?? 0) % 3) + 1
    else setBond(b, want)
  })
}
// Written-out groups that have a charged and an uncharged spelling.
const PROTON = [['COOH', 'COO-'], ['CO2H', 'CO2-'], ['OPO3H-', 'OPO3^2-']]
function chargeAtom(id, by) {
  const now = doc.atoms.find(a => a.id === id), label = now.label?.replace(/−/g, '-')
  if (label) {
    const to = PROTON.map(([h, o]) => by < 0 && label === h ? o : by > 0 && label === o ? h : null).find(Boolean)
    if (!to) { toast(`${now.label} is a written-out group. Double-click it to type its charge.`); return }
    change(d => { d.atoms.find(a => a.id === id).label = to }); return
  }
  change(d => { const a = d.atoms.find(a => a.id === id); fresh(a, 'q', Math.max(-4, Math.min(4, (a.q ?? 0) + by))) })
}
function setBond(b, want) {
  if (want === 1 || want === 2 || want === 3) { b.order = want; delete b.style; delete b.side; return }
  if (b.style === want && b.order === 1 && ['wedge', 'hash', 'front'].includes(want)) [b.a, b.b] = [b.b, b.a]
  b.order = 1; b.style = want; delete b.side
}

// ---------- tools

const ICON = {
  select: '<path d="M6 3l12 9-5.5 1L16 20l-2.6 1.2L10 14.4 6 18z"/>', erase: '<path d="M8 19h12M4.5 14.5l9-9 6 6-7.5 7.5H8.5z"/>', plus: '<circle cx="12" cy="12" r="8.500"/><path d="M8 12h8M12 8v8"/>', minus: '<circle cx="12" cy="12" r="8.500"/><path d="M8 12h8"/>', text: '<path d="M5 6V4.5h14V6M12 4.5V20M9 20h6"/>',
  1: '<path d="M4 17L20 7"/>', 2: '<path d="M3.5 15.500L18.500 6M5.500 19L20.500 9.500"/>', 3: '<path d="M3 14L17.500 5M4.800 17L19.300 8M6.600 20L21 11"/>',
  wedge: '<path d="M4 18L18 4.500 21 9z" fill="currentColor"/>', hash: '<path d="M6 16l1.500 2M9 13l2.300 3.200M12.200 10l3 4M15.300 7l3.700 5"/>', wavy: '<path d="M3 15q2-5 4.500-2t4.500-2 4.500-2 4.500-2"/>', dash: '<path d="M4 17L20 7" stroke-dasharray="1.500 4"/>', front: '<path d="M4 9L9 15.500 20 15.500" stroke-width="4"/>',
  chain: '<path d="M2.500 15l5-6 5 6 5-6 4 5"/>', benzene: '<path d="M12 3l7.800 4.500v9L12 21l-7.800-4.500v-9zM12 6.300l5 2.900M17 14.800l-5 2.900M7 9.200v5.600"/>',
  6: '<path d="M12 3l7.800 4.500v9L12 21l-7.800-4.500v-9z"/>', 5: '<path d="M12 3l9 6.500L17.500 20h-11L3 9.500z"/>',
  pyranose: '<path d="M2 12L7.500 6.500H15"/><path d="M19 8.300L22 12"/><path d="M2 12L7 17.500h10L22 12" stroke-width="3"/><circle cx="17" cy="6.500" r="1.700"/>', furanose: '<path d="M2.500 11.500L10 6.700M14 6.700l7.500 4.800"/><path d="M2.500 11.500L7 18h10l4.500-6.500" stroke-width="3"/><circle cx="12" cy="5.500" r="1.700"/>',
  chair: '<path d="M19.500 9.200L22.500 16.300L16.200 12.800L5.600 16.300L1.500 7.800L7.900 11.300L16.800 8.500"/><circle cx="18.400" cy="7.800" r="1.700"/>', boat: '<path d="M19.600 11L22.500 8L16.500 17H6.900L1.500 8L8.800 12H16.500"/><circle cx="18.200" cy="12" r="1.700"/>',
  arrow: '<path d="M3 12h17M14.500 7l5.500 5-5.500 5"/>', equilibrium: '<path d="M3 9.500h18l-5-4M21 14.500H3l5 4"/>', curved: '<path d="M4 18C5 8 12 5 19 8M14 4l5.500 4-5 4.500"/>', both: '<path d="M3 12h18M8 7l-5 5 5 5M16 7l5 5-5 5"/>', inhibit: '<path d="M3 12h16M19 6v12"/>',
  electrons: '<path d="M4 17C4 6 16 3 19 13M15 10l4.300 4 2.200-5.500"/>', shape: '<path d="M4 6h16v12H4z"/>',
}
const icon = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`
const TOOLS = [
  [['select', 'Select and move (V)', { name: 'select' }], ['erase', 'Erase (E)', { name: 'erase' }]],
  [['1', 'Single bond (D). Click a bond to change it.', { name: 'draw', bond: 1 }], ['2', 'Double bond', { name: 'draw', bond: 2 }], ['3', 'Triple bond', { name: 'draw', bond: 3 }], ['wedge', 'Wedge: toward you. Click again to reverse.', { name: 'draw', bond: 'wedge' }], ['hash', 'Hash: away from you. Click again to reverse.', { name: 'draw', bond: 'hash' }], ['wavy', 'Wavy bond', { name: 'draw', bond: 'wavy' }], ['dash', 'Dotted bond, for hydrogen bonds', { name: 'draw', bond: 'dash' }]],
  ['C', 'N', 'O', 'P', 'S', 'H'].map(e => [null, `Draw with ${e}`, { name: 'draw', el: e }, e]),
  [['plus', 'Add positive charge: click an atom', { name: 'charge', by: 1 }], ['minus', 'Add negative charge: click an atom', { name: 'charge', by: -1 }]],
  [['chain', 'Carbon chain: drag to set the length', { name: 'chain' }], ['6', 'Six-membered ring', { name: 'ring', size: 6 }], ['5', 'Five-membered ring', { name: 'ring', size: 5 }], ['benzene', 'Aromatic ring', { name: 'ring', size: 6, aromatic: true }], ['pyranose', 'Haworth ring, six-membered (pyranose)', { name: 'haworth', kind: 'p' }], ['furanose', 'Haworth ring, five-membered (furanose)', { name: 'haworth', kind: 'f' }], ['chair', 'Chair, six-membered sugar ring', { name: 'haworth', kind: 'chair' }], ['boat', 'Boat, six-membered sugar ring', { name: 'haworth', kind: 'boat' }]],
  [['arrow', 'Reaction arrow (A)', { name: 'arrow', set: { kind: 'arrow' } }], ['equilibrium', 'Reversible reaction', { name: 'arrow', set: { kind: 'equilibrium' } }], ['curved', 'Curved arrow, for cycles', { name: 'arrow', set: { kind: 'arrow', bend: 0.25 } }], ['electrons', 'Electron-pushing arrow', { name: 'arrow', set: { kind: 'arrow', bend: 0.45, c: '#b91c1c', w: 1.7 } }], ['inhibit', 'Inhibition', { name: 'arrow', set: { kind: 'inhibit', c: '#c81e1e' } }]],
  [['text', 'Text (T)', { name: 'text' }]],
]
const GROUP_TOOLS = { OH: { atom: { el: 'O' } }, 'COO⁻': { atom: { label: 'COO-' } }, 'NH₃⁺': { atom: { el: 'N', q: 1 } }, 'OPO₃²⁻': { atom: { label: 'OPO3^2-' } }, 'CH₂OPO₃²⁻': { atom: { label: 'CH2OPO3^2-' } }, 'CH₂OH': { atom: { label: 'CH2OH' } }, 'CH₃': { atom: { label: 'CH3' } }, CHO: { atom: { label: 'CHO' } }, '=O': { atom: { el: 'O' }, bond: { order: 2 } }, 'S-CoA': { atom: { label: 'S-CoA' } }, R: { atom: { label: 'R' } } }
const SHAPES = { Box: { kind: 'rect' }, 'Rounded box': { kind: 'round', set: { fill: '#eef4fb', c: '#7d98b8', at: 'corner', b: true } }, 'Oval (protein)': { kind: 'ellipse', set: { fill: '#e5edf8', c: '#5b7fae' } }, Membrane: { kind: 'membrane' }, Brackets: { kind: 'bracket' } }
const HINTS = {
  select: '', erase: 'Click or drag over what should go',
  draw: 'Click an atom to add a bond, drag to aim it (Shift: any angle), click a bond to change it. Point at an atom and press N, O, S, P or C.', group: 'Click an atom to attach the group', chain: 'Drag to draw the chain', haworth: 'Click where the ring goes, then choose the group on each carbon on the right', ring: 'Click an empty spot, an atom or a bond',
  charge: 'Click an atom. The hydrogens adjust, so − turns OH into O⁻ and + turns NH₂ into NH₃⁺.',
  arrow: 'Drag from start to end, then add the enzyme and cofactors on the right', shape: 'Drag out the shape', text: 'Click where the text goes',
}
function setTool(t) {
  if (t.name === 'draw') { t = { el: tool.el ?? 'C', bond: tool.bond ?? 1, ...t }; if (t.el === undefined) t.el = 'C' }
  for (const k of Object.keys(tool)) if (!(['el', 'bond'].includes(k) && t.name !== 'draw')) delete tool[k]
  if (t.name === 'group') { delete tool.el; delete tool.bond }
  Object.assign(tool, t)
  if (t.name !== 'select' && sel.size) choose([])
  stage.classList.toggle('draw', t.name !== 'select')
  $('hint').textContent = HINTS[t.name] ?? ''
  showTools(); draw(true)
}
function showTools() {
  for (const b of $('tools').querySelectorAll('button')) {
    const t = b.tool
    b.setAttribute('aria-pressed', String(t.name === tool.name && (t.name !== 'draw' || (t.el ? t.el === tool.el : t.bond === tool.bond)) && (t.name !== 'haworth' || t.kind === tool.kind) && (t.name !== 'charge' || t.by === tool.by) && (t.name !== 'ring' || (t.size === tool.size && !!t.aromatic === !!tool.aromatic)) && (t.name !== 'arrow' || JSON.stringify(t.set) === JSON.stringify(tool.set))))
  }
  if (tool.name !== 'group') $('groups').value = ''
  if (tool.name !== 'shape') $('shapes').value = ''
}
for (const set of TOOLS) {
  const box = document.createElement('div'); box.className = 'set'
  for (const [ic, title, t, text] of set) {
    const b = document.createElement('button')
    b.tool = t; b.title = title; b.setAttribute('aria-label', title)
    if (text) { b.textContent = text; b.className = 'el'; if (ELEMENT_COLOUR[text]) b.style.color = ELEMENT_COLOUR[text] } else b.innerHTML = icon(ic)
    b.onclick = () => setTool({ ...t })
    box.append(b)
  }
  $('tools').append(box)
}
function picker(id, first, names, pick, where) {
  const s = document.createElement('select')
  s.id = id; s.setAttribute('aria-label', first)
  s.innerHTML = `<option value="" hidden>${first}</option>` + names.map(n => `<option>${n}</option>`).join('')
  s.onchange = () => { pick(s.value); s.blur() }
  $('tools').insertBefore(s, where)
}
picker('groups', 'Add a group', Object.keys(GROUP_TOOLS), n => setTool({ name: 'group', ...GROUP_TOOLS[n] }), $('tools').children[4])
picker('shapes', 'Shapes', Object.keys(SHAPES), n => setTool({ name: 'shape', ...SHAPES[n] }), null)

// ---------- library

let form = read('form', 'book')
const pictures = new Map()
const full = e => pictures.get('k' + e.name) ?? (pictures.set('k' + e.name, (() => { const p = { ...M.blank(), ...build(e, 'sk') }; return describe(p, p.atoms.map(a => a.id)).smiles })()), pictures.get('k' + e.name))
const formOf = e => form !== 'book' && e[form] ? form : bookForm(e)
function picture(e, f) {
  const key = e.name + f
  if (!pictures.has(key)) pictures.set(key, toSvg({ ...M.blank(), ...build(e, f) }, { margin: 4 }).svg)
  return pictures.get(key)
}
const watcher = new IntersectionObserver(list => { for (const { isIntersecting, target } of list) if (isIntersecting) { target.innerHTML = picture(target.entry, target.form); const s = target.firstChild, w = +s.getAttribute('width'), h = +s.getAttribute('height'), k = Math.min(1, 74 / h, 205 / w); s.setAttribute('width', w * k); s.setAttribute('height', h * k); watcher.unobserve(target) } }, { rootMargin: '300px' })

const BLANKS = [
  ['p', 'Haworth pyranose', 'haworth'], ['f', 'Haworth furanose', 'haworth'],
  ['chair', 'Pyranose chair (⁴C₁)', 'chair'], ['flipped', 'Pyranose chair (¹C₄)', 'chair flipped'], ['boat', 'Pyranose boat', 'boat'],
  ['chair-c', 'Cyclohexane chair', 'chair'], ['flipped-c', 'Cyclohexane chair, flipped', 'chair'], ['boat-c', 'Cyclohexane boat', 'boat'],
]
const ringPart = kind => kind.length === 1 ? haworth(kind) : conformer(kind.replace('-c', ''), !kind.endsWith('-c'))
const blankRing = kind => ({ ...M.blank(), ...ringPart(kind) })
/** Put down an empty Haworth, chair or boat ring, selected so that its groups can be picked straight away. */
function placeRing(kind, where) {
  if (!where) { place(ringPart(kind)); return }
  const ids = change(d => M.insert(d, blankRing(kind), where.x, where.y))
  setTool({ name: 'select' }); choose(ids)
}

function showLibrary() {
  const q = $('search').value.trim(), found = search(q), box = $('results')
  box.replaceChildren(); box.scrollTop = 0
  let last = ''
  const wanted = q.toLowerCase().split(/\s+/), blanks = BLANKS.filter(([, name, more]) => !q || (q.length > 2 && wanted.every(w => `${name} ${more} blank template ring sugar conformation`.toLowerCase().split(/[\s,]+/).some(o => o.startsWith(w)))))
  if (blanks.length) {
    const h = document.createElement('h3'); h.textContent = 'Blank rings'; box.append(h)
    const pair = document.createElement('div'); pair.className = 'pair'; box.append(pair)
    for (const [kind, name] of blanks) {
      const b = document.createElement('button'); b.className = 'card'; b.innerHTML = `<span class="pic">${toSvg(blankRing(kind), { margin: 4 }).svg}</span><span class="name">${name}</span>`
      dragOut(b, () => ({ part: ringPart(kind) })); pair.append(b)
    }
  }
  for (const e of found.slice(0, q ? 40 : 999)) {
    if (!q && e.group !== last) { const h = document.createElement('h3'); h.textContent = last = e.group; box.append(h) }
    const b = document.createElement('button'); b.className = 'card'
    const pic = document.createElement('span'); pic.className = 'pic'; pic.entry = e; pic.form = formOf(e)
    const name = document.createElement('span'); name.className = 'name'; name.textContent = e.name
    b.append(pic, name); box.append(b); watcher.observe(pic)
    dragOut(b, () => ({ part: build(e, formOf(e)), name: e.name }))
  }
  if (!q) return
  const extra = document.createElement('div')
  if (/^[A-Za-z0-9@+\-[\]()=#$\\/%.:*]+$/.test(q) && /[()=#[\]]|^[CNOPScnops]{2,}\d*/.test(q) && !find(q)) {
    try {
      const part = fromSmiles(q)
      const b = document.createElement('button'); b.className = 'card'; b.innerHTML = `<span class="pic">${toSvg({ ...M.blank(), ...part }, { margin: 4 }).svg}</span><span class="name">Draw this SMILES</span>`
      dragOut(b, () => ({ part: fromSmiles(q) })); extra.append(b)
    } catch { /* not a structure */ }
  }
  const b = document.createElement('button'); b.style.cssText = 'width:100%;margin-top:6px;overflow:hidden;text-overflow:ellipsis'; b.textContent = `Look up “${q}” in PubChem`
  b.onclick = () => lookUp(q, b); extra.append(b)
  if (!found.length && !box.children.length) { const p = document.createElement('p'); p.style.color = '#64748b'; p.textContent = 'Not in the built-in library.'; box.append(p) }
  box.append(extra)
}

async function lookUp(name, button) {
  button.disabled = true; button.textContent = 'Looking…'
  try {
    const ask = () => fetch(`https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(name)}/property/Title,IsomericSMILES/JSON`)
    let r = await ask()
    // PubChem turns requests away when it is busy; it often answers a moment later.
    for (let i = 0; i < 2 && r.status === 503; i++) { await new Promise(go => setTimeout(go, 1500 * (i + 1))); r = await ask() }
    if (r.status === 503) { toast('PubChem is too busy to answer. Try again in a minute.'); return }
    if (r.status === 404) { toast(`PubChem has no compound called “${name}”.`); return }
    if (!r.ok) throw new Error(r.status)
    const p = (await r.json()).PropertyTable.Properties[0], smiles = p.SMILES ?? p.IsomericSMILES ?? p.ConnectivitySMILES
    const part = { ...M.blank(), ...fromSmiles(smiles) }
    physiological(part, part.atoms.map(a => a.id))
    place(part, p.Title ?? name)
    toast(`${p.Title ?? name} added from PubChem, with charges as at pH 7.`)
  } catch { toast('PubChem could not be reached. This one feature needs an internet connection.') } finally { button.disabled = false; button.textContent = `Look up “${name}” in PubChem` }
}

/** A click adds; a drag drops it where it is let go. */
function dragOut(b, make) {
  let ghost = null, from = null
  b.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && !e.button) from = e })
  b.addEventListener('pointermove', e => {
    if (!from) return
    if (!ghost && Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) > 6) { ghost = b.querySelector('.pic').cloneNode(true); ghost.style.cssText = 'position:fixed;pointer-events:none;opacity:.7;z-index:30;transform:translate(-50%,-50%)'; document.body.append(ghost); b.setPointerCapture(e.pointerId) }
    if (ghost) { ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px' }
  })
  b.addEventListener('pointerup', e => {
    from = null
    if (!ghost) return
    ghost.remove(); ghost = null; b.dropped = true; setTimeout(() => { b.dropped = false }, 50)
    const r = stage.getBoundingClientRect()
    if (e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom) { const m = make(); place(m.part, m.name, spot(e)) }
  })
  b.addEventListener('click', () => { if (!b.dropped) { const m = make(); place(m.part, m.name) } })
}

const captions = () => read('captions', true)
/** Add a molecule: at a point, at the end of the selected arrow, or in free space. */
function place(part, name, where) {
  const p = { ...M.blank(), atoms: part.atoms, bonds: part.bonds }
  if (name && captions()) p.texts = [caption(p, name)]
  const r = render(p), b = r.box, w = b.x1 - b.x0, h = b.y1 - b.y0, mid = boundsOf(r, new Set(p.atoms.map(a => a.id)))
  let x, y
  const only = sel.size === 1 ? doc.arrows.find(o => sel.has(o.id)) : null
  if (where) { x = where.x; y = where.y }
  else if (only) {
    const e = curve(only).at(1), gap = 14
    // Far enough past the tip that the box just clears it.
    const reach = Math.min(Math.abs(e.tx) > 0.01 ? w / 2 / Math.abs(e.tx) : 1e9, Math.abs(e.ty) > 0.01 ? h / 2 / Math.abs(e.ty) : 1e9) + gap
    x = e.x + e.tx * reach; y = e.y + e.ty * reach
    // Keep the structure level with a sideways arrow; the name hangs below it.
    if (Math.abs(e.ty) < 0.3) y += (b.y1 - mid.y1) / 2; else if (Math.abs(e.tx) < 0.3) y += 0
  } else if (!shot.box) { const c = $('canvas').getBoundingClientRect(); x = (c.width / 2 - view.x) / view.k; y = (c.height / 2 - view.y) / view.k }
  else { const near = sel.size ? boundsOf(shot, sel) : shot.box; x = shot.box.x1 + 50 + w / 2; y = (near.y0 + near.y1) / 2 }
  const ids = change(d => M.insert(d, p, x - (b.x0 + b.x1) / 2, y - (b.y0 + b.y1) / 2))
  setTool({ name: 'select' }); choose(ids); reveal(ids)
}
function caption(p, name) { const b = render(p).box; return { id: 1e6, x: (b.x0 + b.x1) / 2, y: b.y1 + 11, text: name, size: 15, b: true, mol: p.atoms[0].id } }
function reveal(ids) {
  const b = boundsOf(shot, ids), r = $('canvas').getBoundingClientRect(), m = 30
  if (b && (b.x0 * view.k + view.x < m || b.x1 * view.k + view.x > r.width - m || b.y0 * view.k + view.y < m || b.y1 * view.k + view.y > r.height - m)) fit()
}
$('search').addEventListener('input', showLibrary)
$('search').addEventListener('keydown', e => { if (e.key === 'Enter') $('results').querySelector('.card, div button')?.click() })
for (const [k, name] of [['book', 'Textbook'], ['sk', 'Skeletal']]) {
  const b = document.createElement('button'); b.textContent = name; b.dataset.form = k
  b.title = k === 'book' ? 'Haworth rings and Fischer projections where a textbook would use them' : 'Line drawings with wedges'
  b.onclick = () => { form = k; write('form', k); showForms(); showLibrary() }
  $('forms').append(b)
}
const showForms = () => { for (const b of $('forms').children) b.setAttribute('aria-pressed', String(b.dataset.form === form)) }

// ---------- inspector

const COLOURS = ['', '#111827', '#c81e1e', '#c2570c', '#15803d', '#1d4ed8', '#7e22ce', '#6b7280'], GLOWS = ['', '#fde68a', '#fecaca', '#bbf7d0', '#bfdbfe', '#e9d5ff']
const swatches = (list, now, field) => `<div class="row swatches">${list.map(c => `<button data-set="${field}" data-value="${c}" aria-label="${c || 'Default'}" aria-pressed="${(now ?? '') === c}" ${c ? `style="background:${c}"` : 'class="none-swatch"'}></button>`).join('')}</div>`
const field = (name, label, value, opts = '') => `<label class="field"><span>${label}</span><input data-field="${name}" value="${esc(String(value ?? ''))}" ${opts}></label>`
const area = (name, label, value, rows = 2, opts = '') => `<label class="field"><span>${label}</span><textarea data-field="${name}" rows="${rows}" ${opts}>${esc(String(value ?? ''))}</textarea></label>`
const check = (name, label, on) => `<label class="check"><input type="checkbox" data-check="${name}" ${on ? 'checked' : ''}>${label}</label>`
const choice = (field, list, now) => `<div class="row">${list.map(([v, n, t]) => `<button data-set="${field}" data-value="${v}" ${t ? `title="${t}"` : ''} aria-pressed="${String(now ?? '') === String(v)}">${n}</button>`).join('')}</div>`
const act = (name, label, title = '') => `<button data-act="${name}" ${title ? `title="${title}"` : ''}>${label}</button>`

// ---------- hiding the side panes

const PANES = { left: { pane: $('library'), tab: $('tableft'), name: 'compounds' }, right: { pane: $('inspector'), tab: $('tabright'), name: 'details' } }
let peek = false // the right pane is only open for the thing being edited
function showPane(side, on, remember = true) {
  const { pane, tab, name } = PANES[side]
  pane.hidden = !on
  tab.classList.toggle('off', !on)
  tab.title = `${on ? 'Hide' : 'Show'} the ${name} (${side === 'left' ? '[' : ']'})`
  tab.setAttribute('aria-label', `${on ? 'Hide' : 'Show'} the ${name}`); tab.setAttribute('aria-expanded', String(on))
  if (side === 'right') peek = on && !remember
  if (remember) write('pane:' + side, on)
}
const togglePane = side => showPane(side, PANES[side].pane.hidden)
for (const side of ['left', 'right']) { PANES[side].tab.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10.500 2.500L5 8l5.500 5.500"/></svg>'; PANES[side].tab.onclick = () => togglePane(side); showPane(side, read('pane:' + side, true)) }

function focusField(name, all) { if ($('inspector').hidden) showPane('right', true, false); const f = $('inspector').querySelector(`[data-field="${name}"]`); if (f) { f.focus(); if (all) f.select() } }

function selection() {
  const items = {}
  for (const k of M.KINDS) items[k] = doc[k].filter(o => sel.has(o.id))
  const kinds = M.KINDS.filter(k => items[k].length)
  let mol = null
  if (items.atoms.length && !items.arrows.length && !items.shapes.length) {
    const c = component(neighbours(doc), items.atoms[0].id)
    if (items.atoms.every(a => c.has(a.id)) && c.size === items.atoms.length) mol = c
  }
  return { items, kinds, mol, one: sel.size === 1 ? { kind: kinds[0], o: items[kinds[0]]?.[0] } : null }
}

/** `key` names the field being typed in, so that it is not redrawn under the cursor. */
function inspect(key) {
  const box = $('inspector'), active = document.activeElement
  if (key?.startsWith?.('field') && box.contains(active) && active.dataset.field) { refreshFacts(); return }
  const { items, kinds, mol, one } = selection()
  let h = ''
  if (!sel.size && peek) showPane('right', false, false)
  if (!sel.size) {
    const s = doc.style
    h = `<h2>Drawing</h2>${check('colour', 'Colour atoms by element', s.colour !== false)}${check('methyl', 'Write CH₃ at chain ends', !!s.methyl)}${check('captions', 'Add names under compounds', captions())}
      <h3>Tips</h3><p>Click a molecule to move it. Click again on one atom to pick just that atom.</p><p>Point at an atom and press N, O, S, P or C to change it, + or − for charge.</p><p>Select an arrow, then pick a compound: it lands at the arrow's tip.</p>`
  } else if (one?.kind === 'atoms') {
    const a = one.o
    h = `<h2>Atom</h2>${field('label', 'Element or group', a.label ?? a.el, 'spellcheck="false" autocomplete="off"')}<p>Groups can be typed: COO-, NH3+, OPO3^2-, S-CoA, R1</p>
      <h3>Charge</h3><div class="row">${act('minus', '−')}${act('plus', '+')}${act('neutral', '0')}</div>
      <h3>Lone pairs</h3>${choice('lp', [['0', '0'], ['1', '1'], ['2', '2'], ['3', '3']], a.lp ?? 0)}
      ${check('rad', 'Unpaired electron', !!a.rad)}${a.el === 'C' && !a.label ? check('show', 'Write the C', !!a.show) : ''}${check('flip', 'Write it leftward', !!a.flip)}
      <h3>Colour</h3>${swatches(COLOURS, a.c, 'c')}<h3>Highlight</h3>${swatches(GLOWS, a.hl, 'hl')}<div class="row" style="margin-top:14px">${act('delete', 'Delete')}</div>`
  } else if (one?.kind === 'bonds') {
    const b = one.o
    h = `<h2>Bond</h2>${choice('bond', [['1', 'Single'], ['2', 'Double'], ['3', 'Triple'], ['wedge', 'Wedge', 'Click again to reverse'], ['hash', 'Hash', 'Click again to reverse'], ['wavy', 'Wavy'], ['dash', 'Dotted'], ['bold', 'Bold'], ['front', 'Haworth edge', 'Click again to reverse']], b.order > 1 ? b.order : b.style ?? 1)}
      ${b.order === 2 ? `<h3>Second line</h3>${choice('side', [['0', 'Auto'], ['1', 'One side'], ['2', 'Other side'], ['3', 'Centred']], b.side ?? 0)}` : ''}
      <h3>Colour</h3>${swatches(COLOURS, b.c, 'c')}<h3>Highlight</h3>${swatches(GLOWS, b.hl, 'hl')}<div class="row" style="margin-top:14px">${act('delete', 'Delete')}</div>`
  } else if (one?.kind === 'arrows') {
    const r = one.o
    h = `<h2>Arrow</h2>${choice('kind', [['arrow', '→', 'One way'], ['equilibrium', '⇌', 'Reversible'], ['both', '↔', 'Resonance'], ['line', '—', 'Line'], ['inhibit', '⊣', 'Inhibition'], ['half', '⇀', 'One electron']], r.kind ?? 'arrow')}
      ${area('enzyme', 'Enzyme or label', r.label)}${field('in', 'Goes in', r.in, 'placeholder="ATP"')}${field('out', 'Comes out', r.out, 'placeholder="ADP"')}
      ${field('plus', 'Activated by', r.plus)}${field('minus', 'Inhibited by', r.minus)}${field('note', 'Note, such as ΔG', r.note)}
      <div class="row" style="margin-top:10px">${act('swap', 'Swap sides')}${act('straight', 'Straighten')}${act('reverse', 'Reverse')}</div>${check('dash', 'Dashed (several steps)', !!r.dash)}
      <h3>Colour</h3>${swatches(COLOURS, r.c, 'c')}<p>Pick a compound on the left to put it at the tip.</p><div class="row" style="margin-top:10px">${act('delete', 'Delete')}</div>`
  } else if (one?.kind === 'texts') {
    const t = one.o
    h = `<h2>Text</h2>${area('text', '', t.text, 3)}<p>H2O, NAD+ and Pi set themselves. Otherwise: <code>_2</code> lowers, <code>^2+</code> raises, <code>*slanted*</code>, <code>**bold**</code></p><div class="row">${['α', 'β', 'γ', 'Δ', '°', '′', '→', '⇌', '±', '·'].map(c => `<button data-type="${c}">${c}</button>`).join('')}</div>
      <h3>Size</h3>${choice('size', [['12', 'Small'], ['15', 'Name'], ['16', 'Normal'], ['20', 'Large'], ['28', 'Title']], t.size ?? 16)}${check('b', 'Bold', !!t.b)}${check('i', 'Italic', !!t.i)}
      <h3>Align</h3>${choice('align', [['start', 'Left'], ['middle', 'Centre'], ['end', 'Right']], t.align ?? 'middle')}<h3>Colour</h3>${swatches(COLOURS, t.c, 'c')}<div class="row" style="margin-top:14px">${act('delete', 'Delete')}</div>`
  } else if (one?.kind === 'shapes') {
    const s = one.o
    h = `<h2>Shape</h2>${area('text', 'Label', s.text)}${choice('at', [['', 'Centred label'], ['corner', 'Corner label']], s.at ?? '')}
      <h3>Fill</h3>${swatches(['', '#ffffff', '#eef4fb', '#e5edf8', '#fdf3dc', '#e8f5ec', '#fbe9e9', '#f1ebfa', '#eef0f3'], s.fill, 'fill')}<h3>Outline</h3>${swatches(COLOURS, s.c, 'c')}${check('dash', 'Dashed outline', !!s.dash)}${check('b', 'Bold label', !!s.b)}
      <div class="row" style="margin-top:14px">${act('back', 'Send to back')}${act('delete', 'Delete')}</div>`
  } else {
    const title = mol ? 'Molecule' : kinds.length === 1 && kinds[0] === 'atoms' ? 'Atoms' : `${units().length} items`
    h = `<h2 id="factname">${title}</h2><div id="facts"></div>`
    if (mol) h += `${ringPickers(mol)}<div id="formrow"></div><div class="row" style="margin-top:10px">${act('next', 'Add next step →')}${act('nextdown', '↓')}</div>`
    if (items.atoms.length) h += `<h3>Arrange</h3><div class="row">${act('left', '⟲ 30°')}${act('right', '⟳ 30°')}${act('fliph', 'Flip ↔')}${act('flipv', 'Flip ↕')}${mol ? act('tidy', 'Tidy up', 'Even bonds and angles') + act('ph', 'pH 7 charges') : ''}</div>`
    if (units().length > 1) h += `<h3>Line up</h3><div class="row">${act('alignrow', 'In a row')}${act('aligncol', 'In a column')}${units().length > 2 ? act('spreadx', 'Space across') + act('spready', 'Space down') : ''}</div>`
    h += `<h3>Colour</h3>${swatches(COLOURS, items.atoms[0]?.c ?? items.arrows[0]?.c, 'c')}`
    if (items.atoms.length) h += `<h3>Highlight</h3>${swatches(GLOWS, items.atoms[0]?.hl, 'hl')}`
    h += `<div class="row" style="margin-top:14px">${mol ? act('name', items.texts.length ? 'Edit name' : 'Add name') + act('smiles', 'Copy SMILES') : ''}${act('duplicate', 'Duplicate')}${act('delete', 'Delete')}</div>`
  }
  box.innerHTML = h
  refreshFacts()
}

const SHOWN = { OH: 'OH', H: 'H', CH2OH: 'CH₂OH', 'OPO3^2-': 'OPO₃²⁻', 'CH2OPO3^2-': 'CH₂OPO₃²⁻', 'NH3+': 'NH₃⁺', NHAc: 'NHAc', 'COO-': 'COO⁻', CH3: 'CH₃' }
/** For each Haworth, chair or boat ring, what sits in the two places on every carbon. */
function ringPickers(mol) {
  const rings = M.shapedRings(doc, mol)
  return rings.map((ring, r) => {
    const now = ring.cs.map((_, i) => [true, false].map(up => M.substituent(doc, ring, i, up)))
    // A carbon group on the anomeric carbon makes it a ketose, which counts from 2.
    const first = ring.sugar && now[0].some(s => /^C/.test(s)) && now[0].every(Boolean) ? 2 : 1
    const chair = ring.conf && ring.conf !== 'boat', where = (i, up) => (chair ? (up === M.axialUp(doc, ring, i) ? 'axial, ' : 'equatorial, ') : '') + (up ? 'above' : 'below')
    const pick = (i, up) => { const s = now[i][up ? 0 : 1]; return `${chair ? `<i>${up ? '↑' : '↓'}</i>` : ''}<select data-ring="${r}" data-carbon="${i}" data-up="${up ? 1 : ''}" aria-label="Carbon ${i + first}, ${where(i, up)}" ${s === 'other' ? 'disabled' : ''}>${s === 'other' ? '<option>bonded</option>' : ''}<option value="">–</option>${Object.keys(SHOWN).map(k => `<option value="${k}" ${k === s ? 'selected' : ''}>${SHOWN[k]}</option>`).join('')}</select>` }
    return `<h3>${rings.length > 1 ? `Ring ${r + 1} groups` : 'Groups on the ring'}</h3><div class="ringpick${chair ? ' chair' : ''}"><span></span><span>${chair ? 'Axial' : 'Above'}</span><span>${chair ? 'Equatorial' : 'Below'}</span>${ring.cs.map((_, i) => { const up = !chair || M.axialUp(doc, ring, i); return `<b>C${i + first}</b>${pick(i, up)}${pick(i, !up)}` }).join('')}</div>`
  }).join('')
}

/** Formula, mass and what the molecule is, worked out from the drawing itself. */
function refreshFacts() {
  const facts = $('facts')
  if (!facts) return
  const { mol } = selection()
  if (!mol) { facts.innerHTML = ''; return }
  const bad = shot.problems.some(id => mol.has(id)), d = describe(doc, mol)
  if (bad) { facts.innerHTML = '<p class="bad">An atom ringed in red has more bonds than it can hold.</p>'; return }
  if (!d.formula) { facts.innerHTML = d.unknown ? `<p>Contains ${esc(d.unknown.join(', '))}, so no formula.</p>` : ''; return }
  const q = d.charge ? `<sup>${Math.abs(d.charge) > 1 ? Math.abs(d.charge) : ''}${d.charge > 0 ? '+' : '−'}</sup>` : ''
  const e = identify(d.key, full)
  if (e) $('factname').textContent = e.name
  facts.innerHTML = `<p>${esc(d.formula).replace(/(\d+)/g, '<sub>$1</sub>')}${q}, ${d.mass.toFixed(2)} g/mol</p>`
  const forms = e ? Object.keys(FORMS).filter(f => e[f]) : []
  if (forms.length > 1) { $('formrow').innerHTML = `<h3>Draw it as</h3><div class="row">${forms.map(f => `<button data-form="${f}">${FORMS[f]}</button>`).join('')}</div>`; $('formrow').entry = e }
}

/** Separate things in the selection: each molecule, arrow, text or shape. */
function units() {
  const out = [], done = new Set()
  for (const a of doc.atoms) if (sel.has(a.id) && !done.has(a.id)) { const m = new Set([...M.molecule(doc, a.id)].filter(id => sel.has(id))); m.forEach(id => done.add(id)); out.push(m) }
  for (const k of ['arrows', 'texts', 'shapes']) for (const o of doc[k]) if (sel.has(o.id) && !done.has(o.id)) out.push(new Set([o.id]))
  return out
}
const middle = ids => { const at = doc.atoms.filter(a => ids.has(a.id)).map(a => a.id), r = ids.size === 1 && doc.arrows.find(o => ids.has(o.id)), b = r ? { x0: Math.min(r.x1, r.x2), x1: Math.max(r.x1, r.x2), y0: Math.min(r.y1, r.y2), y1: Math.max(r.y1, r.y2) } : boundsOf(shot, new Set(at.length ? at : ids)); return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, b } }

const fresh = (o, k, v) => { if (v === '' || v === undefined || v === false || v === 0) delete o[k]; else o[k] = v }
$('inspector').addEventListener('input', e => {
  const f = e.target.dataset.field
  if (!f) return
  const { one } = selection(), v = e.target.value
  if (!one) return
  change(() => {
    if (one.kind === 'atoms') {
      const t = v.trim().replace(/−/g, '-')
      if (!t) return
      if (NUMBER[t] && !['Me'].includes(t)) { one.o.el = t; delete one.o.label } else { one.o.label = t; one.o.el = 'C'; delete one.o.q; delete one.o.show }
    } else fresh(one.o, f === 'enzyme' ? 'label' : f, v)
  }, 'field' + f + one.o.id)
})
$('inspector').addEventListener('change', e => {
  if (e.target.dataset.ring) {
    const { ring: r, carbon, up } = e.target.dataset, ring = M.shapedRings(doc, selection().mol)[r], name = [...selection().items.texts].map(t => t.id)
    change(d => M.setSubstituent(d, ring, +carbon, !!up, e.target.value))
    choose([...M.molecule(doc, ring.cs[0]), ...name])
    $('inspector').querySelector(`[data-ring="${r}"][data-carbon="${carbon}"][data-up="${up}"]`)?.focus()
    return
  }
  const c = e.target.dataset.check
  if (!c) return
  const on = e.target.checked
  if (c === 'captions') { write('captions', on); return }
  if (c === 'colour' || c === 'methyl') change(d => { d.style[c] = on })
  else change(d => { for (const k of M.KINDS) for (const o of d[k]) if (sel.has(o.id)) fresh(o, c, on) })
})
$('inspector').addEventListener('click', e => {
  const b = e.target.closest('button')
  if (!b) return
  if (b.dataset.type) {
    const t = $('inspector').querySelector('textarea'); t.focus(); t.setRangeText(b.dataset.type, t.selectionStart, t.selectionEnd, 'end'); t.dispatchEvent(new Event('input', { bubbles: true })); return
  }
  if (b.dataset.form) { redrawAs($('formrow').entry, b.dataset.form); return }
  if (b.dataset.set) {
    const { set: k, value: v } = b.dataset
    change(d => {
      for (const kind of M.KINDS) for (const o of d[kind]) {
        if (!sel.has(o.id)) continue
        if (k === 'bond') { if (kind === 'bonds') setBond(o, /^\d$/.test(v) ? +v : v) }
        else if (k === 'hl') { if (kind === 'atoms' || kind === 'bonds') fresh(o, k, v) }
        else if (k === 'lp' || k === 'side' || k === 'size') fresh(o, k, +v)
        else if (k === 'c' && kind === 'texts' && sel.size > 1 && o.mol) continue
        else fresh(o, k, v)
      }
    }); return
  }
  if (b.dataset.act) ACTIONS[b.dataset.act]?.()
})

function redrawAs(entry, f) {
  const { mol, items } = selection()
  if (!mol) return
  const was = boundsOf(shot, mol), part = { ...M.blank(), ...build(entry, f) }
  const name = items.texts[0]
  const ids = change(d => {
    M.remove(d, new Set([...sel].filter(id => id !== name?.id)))
    const ids = M.insert(d, part, (was.x0 + was.x1) / 2, (was.y0 + was.y1) / 2)
    if (name) {
      const t = d.texts.find(t => t.id === name.id), r = render(d), b = boundsOf(r, ids)
      t.mol = [...ids].find(id => d.atoms.some(a => a.id === id)); t.x = (b.x0 + b.x1) / 2; t.y = b.y1 + 11; ids.add(t.id)
    }
    return ids
  })
  choose(ids)
}

function nextStep(down) {
  const b = boundsOf(shot, sel), m = middle(sel), len = 100
  const id = change(d => { const r = down ? { x1: m.x, y1: b.y1 + 12, x2: m.x, y2: b.y1 + 12 + len, swap: true } : { x1: b.x1 + 14, y1: m.y, x2: b.x1 + 14 + len, y2: m.y }; const o = { id: d.next++, kind: 'arrow', ...r }; d.arrows.push(o); return o.id })
  choose([id]); reveal(sel); focusField('enzyme')
}
/** What the selected molecules are. Fischer and Haworth drawings, chairs and boats mean something else once turned or mirrored. */
const meaning = () => M.isProjection(doc, sel) ? units().filter(u => doc.atoms.some(a => u.has(a.id))).map(u => describe(doc, doc.atoms.filter(a => u.has(a.id)).map(a => a.id)).key).join() : ''
const hasRing = () => doc.bonds.some(b => sel.has(b.id) && (b.style === 'front' || b.style === 'bold')) || doc.atoms.some(a => sel.has(a.id) && a.conf)
const REFUSED = 'Turning or flipping a Fischer, Haworth, chair or boat drawing would make it a different molecule. If it has a Skeletal button, use that first.'
const aroundMiddle = fn => {
  const before = JSON.stringify(doc), was = meaning()
  if (was && hasRing()) { toast(REFUSED); return }
  turnAll(fn)
  if (was !== meaning()) { doc = JSON.parse(before); past.pop(); settle(); toast(REFUSED) }
}
const turnAll = fn => change(d => { const b = boundsOf(shot, new Set(doc.atoms.filter(a => sel.has(a.id)).map(a => a.id))) ?? boundsOf(shot, sel); fn(d, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2) })
const charge = by => change(d => { for (const a of d.atoms) if (sel.has(a.id)) fresh(a, 'q', by === null ? 0 : (a.q ?? 0) + by) })
function alignTo(axis) { change(d => { const u = units(), c = u.map(middle), mean = c.reduce((s, m) => s + m[axis], 0) / c.length; u.forEach((ids, i) => M.move(d, ids, axis === 'x' ? mean - c[i].x : 0, axis === 'y' ? mean - c[i].y : 0)) }) }
function spread(axis) {
  change(d => {
    const lo = axis + '0', hi = axis + '1', u = units().map(ids => ({ ids, b: boundsOf(shot, ids) })).sort((p, q) => p.b[lo] + p.b[hi] - q.b[lo] - q.b[hi])
    const room = u.at(-1).b[lo] - u[0].b[hi] - u.slice(1, -1).reduce((s, i) => s + i.b[hi] - i.b[lo], 0), gap = Math.max(12, room / (u.length - 1))
    let p = u[0].b[hi] + gap
    for (const i of u.slice(1)) { const by = p - i.b[lo]; M.move(d, i.ids, axis === 'x' ? by : 0, axis === 'y' ? by : 0); p += i.b[hi] - i.b[lo] + gap }
  })
}
const taken = () => { const p = {}; for (const k of M.KINDS) p[k] = doc[k].filter(o => sel.has(o.id)); const at = new Set(p.atoms.map(a => a.id)); p.bonds = doc.bonds.filter(b => at.has(b.a) && at.has(b.b)); return p }
const ACTIONS = {
  delete: () => change(d => M.remove(d, sel)),
  duplicate: () => choose(change(d => M.insert(d, taken(), 34, 34))),
  minus: () => charge(-1), plus: () => charge(1), neutral: () => charge(null),
  swap: () => change(d => { for (const r of d.arrows) if (sel.has(r.id)) fresh(r, 'swap', !r.swap) }),
  straight: () => change(d => { for (const r of d.arrows) if (sel.has(r.id)) { delete r.bend; if (Math.abs(r.x2 - r.x1) > Math.abs(r.y2 - r.y1) * 3) r.y2 = r.y1; else if (Math.abs(r.y2 - r.y1) > Math.abs(r.x2 - r.x1) * 3) r.x2 = r.x1 } }),
  reverse: () => change(d => { for (const r of d.arrows) if (sel.has(r.id)) { [r.x1, r.y1, r.x2, r.y2] = [r.x2, r.y2, r.x1, r.y1]; if (r.bend) r.bend = -r.bend; r.swap = !r.swap } }),
  back: () => change(d => { d.shapes = [...d.shapes.filter(s => sel.has(s.id)), ...d.shapes.filter(s => !sel.has(s.id))] }),
  left: () => aroundMiddle((d, x, y) => M.rotate(d, sel, -Math.PI / 6, x, y)), right: () => aroundMiddle((d, x, y) => M.rotate(d, sel, Math.PI / 6, x, y)),
  fliph: () => aroundMiddle((d, x, y) => M.flip(d, sel, false, x, y)), flipv: () => aroundMiddle((d, x, y) => M.flip(d, sel, true, x, y)),
  tidy: () => { if (M.isProjection(doc, sel)) { toast('This is a Fischer, Haworth, chair or boat drawing, which tidying would undo. Use "Draw it as" to change the style.'); return } if (!change(d => M.tidy(d, sel))) toast('This one could not be tidied.') },
  ph: () => change(d => physiological(d, selection().mol)),
  alignrow: () => alignTo('y'), aligncol: () => alignTo('x'), spreadx: () => spread('x'), spready: () => spread('y'),
  next: () => nextStep(false), nextdown: () => nextStep(true),
  name: () => {
    const t = selection().items.texts[0]
    if (t) { choose([t.id]); focusField('text', true); return }
    const b = boundsOf(shot, sel), mol = doc.atoms.find(a => sel.has(a.id)).id, text = $('factname').textContent
    const id = change(d => { const t = { id: d.next++, x: (b.x0 + b.x1) / 2, y: b.y1 + 11, text: text === 'Molecule' ? 'Name' : text, size: 15, b: true, mol }; d.texts.push(t); return t.id })
    choose([id]); focusField('text', true)
  },
  smiles: async () => { const d = describe(doc, selection().mol); if (!d.smiles) { toast('This has a group with no known structure, so there is no SMILES for it.'); return } await navigator.clipboard.writeText(d.smiles).then(() => toast('SMILES copied.'), () => toast(d.smiles)) },
}

// ---------- keyboard and clipboard

const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || $('dialog').open
const ELEMENT_KEYS = { c: 'C', n: 'N', o: 'O', s: 'S', p: 'P', h: 'H', f: 'F', l: 'Cl', b: 'Br', i: 'I' }
addEventListener('keydown', e => {
  if (e.key === ' ' && !typing() && !/^BUTTON$/.test(document.activeElement?.tagName)) { pan = true; stage.classList.add('pan'); e.preventDefault(); return }
  if (typing()) { if (e.key === 'Escape' && !$('dialog').open) document.activeElement.blur(); return }
  const k = e.key.toLowerCase()
  if (e.ctrlKey || e.metaKey) {
    if (k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo() }
    else if (k === 'y') { e.preventDefault(); redo() }
    else if (k === 'a') { e.preventDefault(); setTool({ name: 'select' }); choose(M.KINDS.flatMap(k => doc[k].map(o => o.id))) }
    else if (k === 'd') { e.preventDefault(); if (sel.size) ACTIONS.duplicate() }
    else if (k === 's') { e.preventDefault(); openExport() }
    else if (k === '0') { e.preventDefault(); fit() }
    return
  }
  if (e.altKey) return
  const h = hover && M.get(doc, hover.id), one = sel.size === 1 ? M.get(doc, [...sel][0]) : null, on = h ?? one
  if (k === 'escape') { if (drag) cancelDrag(); else if (tool.name !== 'select') setTool({ name: 'select' }); else choose([]); return }
  if (k === 'delete' || k === 'backspace') { e.preventDefault(); if (h && tool.name !== 'select') change(d => M.remove(d, new Set([hover.id]))); else if (sel.size) ACTIONS.delete(); return }
  if (k.startsWith('arrow') && sel.size) { e.preventDefault(); const n = e.shiftKey ? 10 : 1; change(d => M.move(d, sel, k === 'arrowleft' ? -n : k === 'arrowright' ? n : 0, k === 'arrowup' ? -n : k === 'arrowdown' ? n : 0), 'nudge'); return }
  if (on?.kind === 'atoms') {
    if (ELEMENT_KEYS[k] && !e.shiftKey) { change(d => { const a = d.atoms.find(a => a.id === on.o.id); a.el = ELEMENT_KEYS[k]; delete a.label; delete a.show; delete a.q }); return }
    if (k === '+' || k === '=' || k === '-') { change(d => { const a = d.atoms.find(a => a.id === on.o.id); fresh(a, 'q', (a.q ?? 0) + (k === '-' ? -1 : 1)) }); return }
    if (k === '.') { change(d => { const a = d.atoms.find(a => a.id === on.o.id); fresh(a, 'lp', ((a.lp ?? 0) + 1) % 4) }); return }
    if (k === 'enter') { e.preventDefault(); setTool({ name: 'select' }); choose([on.o.id]); focusField('label', true); return }
  }
  if (on?.kind === 'bonds') { const want = { 1: 1, 2: 2, 3: 3, w: 'wedge', h: 'hash' }[k]; if (want) { change(d => setBond(d.bonds.find(b => b.id === on.o.id), want)); return } }
  const t = { v: { name: 'select' }, d: { name: 'draw', el: 'C', bond: 1 }, e: { name: 'erase' }, a: { name: 'arrow', set: { kind: 'arrow' } }, t: { name: 'text' } }[k]
  if (t) setTool(t)
  if (k === '[' || k === ']') togglePane(k === '[' ? 'left' : 'right')
  if (k === '/') { e.preventDefault(); if ($('library').hidden) showPane('left', true); $('search').focus() }
})
addEventListener('keyup', e => { if (e.key === ' ') { pan = false; stage.classList.remove('pan') } })
addEventListener('blur', () => { pan = false; stage.classList.remove('pan') })

const TAG = 'molecule-drawer:'
addEventListener('copy', e => { if (typing() || !sel.size || String(getSelection())) return; e.clipboardData.setData('text/plain', TAG + JSON.stringify(taken())); e.preventDefault() })
addEventListener('cut', e => { if (typing() || !sel.size) return; e.clipboardData.setData('text/plain', TAG + JSON.stringify(taken())); e.preventDefault(); ACTIONS.delete() })
addEventListener('paste', e => {
  if (typing()) return
  const t = e.clipboardData.getData('text/plain')
  if (t.startsWith(TAG)) { try { const p = M.clean(JSON.parse(t.slice(TAG.length))); setTool({ name: 'select' }); choose(change(d => M.insert(d, p, 30, 30))); reveal(sel) } catch { toast('That could not be pasted.') } return }
  const s = t.trim()
  if (/M {2}END/.test(t)) { try { place(fromMolfile(t)) } catch { toast('That molecule could not be read.') } return }
  if (!s || s.length > 1000) return
  const entry = find(s)
  if (entry) { place(build(entry, formOf(entry)), entry.name); return }
  if (!/\s/.test(s)) try { place(fromSmiles(s)) } catch { toast('Paste a compound name, SMILES or something copied here.') }
})

// ---------- files and export

const dialog = $('dialog')
function show(html) { dialog.innerHTML = html; dialog.showModal(); return id => dialog.querySelector('#' + id) }
dialog.addEventListener('click', e => { if (e.target === dialog || e.target.closest('[data-close]')) dialog.close() })
const fileName = () => ($('title').value.trim() || 'molecule').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'molecule'
function save(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000) }

/** The drawing, or only what is selected. */
const subject = only => only && sel.size ? { ...taken(), style: doc.style, next: doc.next } : doc
const isEmpty = () => !M.KINDS.some(k => doc[k].length)

function openExport() {
  if (isEmpty()) { toast('There is nothing to export yet.'); return }
  const q = show(`<h2>Export</h2>
    <label class="check"><input type="radio" name="kind" value="svg" checked><span><b>SVG</b>, best for the book: sharp at any size, small file</span></label>
    <label class="check"><input type="radio" name="kind" value="png"><span><b>PNG</b>, for slides, Word and exams</span></label>
    <label class="check" id="widthrow" hidden>Width <select id="width"><option value="1200">1200 pixels</option><option value="2000" selected>2000 pixels</option><option value="4000">4000 pixels (print)</option></select></label>
    <label class="check"><input type="checkbox" id="clear"> See-through background</label>
    <label class="check" ${sel.size ? '' : 'hidden'}><input type="checkbox" id="only"> Only what is selected</label>
    <p style="color:#64748b;max-width:420px">Either file can be opened here again and edited, so you don't need to save the drawing separately.</p>
    <div class="foot"><button data-close>Cancel</button><button id="go" class="primary">Download</button></div>`)
  const kind = () => dialog.querySelector('[name=kind]:checked').value
  dialog.querySelectorAll('[name=kind]').forEach(r => { r.onchange = () => { q('widthrow').hidden = kind() !== 'png' } })
  q('go').onclick = async () => {
    const opts = { background: q('clear').checked ? undefined : '#ffffff', title: $('title').value.trim() || undefined }, what = subject(q('only').checked)
    try {
      if (kind() === 'svg') save(new Blob([svgFile(what, opts).svg], { type: 'image/svg+xml' }), fileName() + '.svg')
      else save(await pngFile(what, { ...opts, width: +q('width').value }), fileName() + '.png')
      dialog.close()
    } catch (e) { toast(e.message) }
  }
}
async function copyImage() {
  if (isEmpty()) { toast('There is nothing to copy yet.'); return }
  toast('Copying…')
  const what = subject(sel.size > 0), { width } = toSvg(what), some = sel.size > 0
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngFile(what, { background: '#ffffff', width: Math.min(2000, width * 2) }) })])
    toast(some ? 'Copied the selection as an image. Paste it anywhere.' : 'Copied as an image. Paste it anywhere.')
  } catch { toast('This browser did not allow copying. Use Export instead.') }
}

function openDrawings() {
  keep()
  const q = show(`<h2>Drawings</h2><div class="row"><button id="new">New drawing</button><button id="open">Open a file…</button></div><p style="color:#64748b">Kept in this browser. Export the ones you want to keep for good.</p><div class="list"></div><div class="foot"><button data-close>Close</button></div>`)
  q('new').onclick = () => { dialog.close(); load(M.blank()) }
  q('open').onclick = () => { dialog.close(); $('file').click() }
  const list = dialog.querySelector('.list')
  const rows = read('list', [])
  if (!rows.length) list.innerHTML = '<p style="color:#64748b">Nothing here yet.</p>'
  for (const d of rows) {
    const r = document.createElement('div'), b = document.createElement('button'), t = document.createElement('small'), x = document.createElement('button')
    b.textContent = d.title || 'Untitled drawing'; t.textContent = d.id === docId ? 'open now' : new Date(d.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); x.textContent = 'Delete'
    b.onclick = () => { const saved = read('doc:' + d.id); dialog.close(); if (saved) load(saved, { title: d.title, id: d.id }) }
    x.onclick = () => { if (x.textContent === 'Delete') { x.textContent = 'Really delete?'; return } localStorage.removeItem(`${STORE}:doc:${d.id}`); write('list', read('list', []).filter(o => o.id !== d.id)); r.remove(); if (d.id === docId) load(M.blank()) }
    r.append(b, t, x); list.append(r)
  }
}
async function take(file) {
  try {
    const got = await openFile(file)
    if (got.molfile) { place(fromMolfile(got.molfile)); return }
    keep(); load(got.doc, { title: got.title ?? file.name.replace(/\.[^.]*$/, '').replace(/-/g, ' ') })
  } catch (e) { toast(e.message?.length > 200 ? 'That file could not be read.' : e.message) }
}
$('file').onchange = () => { const f = $('file').files[0]; if (f) take(f); $('file').value = '' }
addEventListener('dragover', e => e.preventDefault())
addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) take(f) })

// ---------- pathway maker

function openPathway() {
  const p = { shape: 'down', form: 'book', perRow: 3, structures: true, names: true, text: EXAMPLES.Glycolysis.text, ...doc.path }
  const q = show(`<h2>Pathway maker</h2><div id="pathbox"><div>
    <div class="row" style="align-items:center;margin-bottom:8px"><select id="example" aria-label="Start from an example"><option value="">Start from an example</option>${Object.keys(EXAMPLES).map(n => `<option>${n}</option>`).join('')}</select><button id="clearpath">Clear</button></div>
    <textarea id="pathtext" spellcheck="false" aria-label="Pathway steps"></textarea>
    <p class="syntax">One compound per line, with a step between: <code>-&gt; Enzyme ; ATP &gt; ADP</code><br><code>&lt;-&gt;</code> reversible, <code>+ AMP</code> activator, <code>- ATP</code> inhibitor, <code>(ΔG = −17)</code> note, <code> / </code> line break. Add <code>| fischer</code> or <code>| skeletal</code> after a compound to choose its style.</p>
    <ul class="notes" id="notes"></ul></div>
    <div><div id="pathview"></div>
    <div class="options"><label>Layout <select id="shape"><option value="down">Down the page</option><option value="across">Across, in rows</option><option value="cycle">Cycle</option></select></label><label id="perrow">Per row <select id="per"><option>2</option><option>3</option><option>4</option><option>5</option></select></label><label>Structures <select id="style"><option value="book">Textbook</option><option value="sk">Skeletal</option><option value="none">Names only</option></select></label><label class="check" style="margin:0"><input type="checkbox" id="names"> Names</label></div></div></div>
    <div class="foot"><span class="spring">Everything stays editable afterwards.</span><button data-close>Cancel</button><button id="add" class="primary">Add to drawing</button></div>`)
  q('pathtext').value = p.text; q('shape').value = p.shape; q('per').value = p.perRow; q('style').value = p.structures ? p.form : 'none'; q('names').checked = p.names
  const now = () => ({ text: q('pathtext').value, shape: q('shape').value, perRow: +q('per').value, form: q('style').value === 'sk' ? 'sk' : 'book', structures: q('style').value !== 'none', names: q('names').checked })
  let result
  const preview = () => {
    const o = now()
    q('perrow').hidden = o.shape !== 'across'
    try { result = layout(o.text, o) } catch (e) { console.error(e); result = { doc: M.blank(), problems: ['This could not be laid out. Check the last line you typed.'] } }
    q('pathview').innerHTML = result.doc.texts.length || result.doc.atoms.length ? toSvg(result.doc).svg : ''
    // Long pathways scroll rather than shrink until they cannot be read.
    const pic = q('pathview').firstChild
    if (pic) { const w = +pic.getAttribute('width'), h = +pic.getAttribute('height'), v = q('pathview'), k = Math.min(1, (v.clientWidth - 30) / w, Math.max(0.6, (v.clientHeight - 30) / h)); pic.setAttribute('width', w * k); pic.setAttribute('height', h * k) }
    q('notes').replaceChildren(...result.problems.map(t => { const li = document.createElement('li'); li.textContent = t; return li }))
  }
  let timer
  q('pathtext').oninput = () => { clearTimeout(timer); timer = setTimeout(preview, 200) }
  for (const id of ['shape', 'per', 'style', 'names']) q(id).onchange = preview
  q('example').onchange = () => { const e = EXAMPLES[q('example').value]; if (!e) return; q('pathtext').value = e.text; q('shape').value = e.shape; q('style').value = e.form ?? 'book'; preview() }
  q('clearpath').onclick = () => { q('pathtext').value = ''; q('example').value = ''; preview(); q('pathtext').focus() }
  q('add').onclick = () => {
    clearTimeout(timer); preview()
    if (!result.doc.atoms.length && !result.doc.texts.length) { toast('Type a pathway first.'); return }
    const o = now(), b = render(result.doc).box, dx = shot.box ? shot.box.x1 + 90 - b.x0 : 0, dy = shot.box ? shot.box.y0 - b.y0 : 0
    const name = q('example').value
    if (!shot.box && !$('title').value && name && o.text === EXAMPLES[name].text) $('title').value = name
    const ids = change(d => { d.path = o; return M.insert(d, result.doc, dx, dy) })
    dialog.close(); setTool({ name: 'select' }); choose(shot.box && past.length > 1 ? ids : []); fit()
  }
  preview()
}

function openHelp() {
  const c = mac ? '⌘' : 'Ctrl+'
  show(`<div class="helptext"><h2>How it works</h2>
    <h3>Molecules</h3><ul><li>Type a name or abbreviation on the left (G6P, PEP, NAD+) and click it. A SMILES works too, and anything else can be looked up in PubChem.</li><li>Change the drawing style of a molecule with “Draw it as” on the right.</li><li>For a sugar that isn't listed, place a blank Haworth ring, chair or boat from the toolbar or the top of the compound list, then pick what goes on each carbon. Clicking just above or below a ring carbon with a drawing tool works too.</li><li>To draw by hand, choose a bond, then click atoms to grow the molecule or drag to aim. Bonds snap to the usual 30° directions; hold Shift for any angle and length.</li><li>The ⊕ and ⊖ buttons change the charge of whatever atom you click, so ⊖ turns OH into O⁻.</li><li>Point at an atom and press <b>C N O S P H F</b>, <b>L</b> for Cl, <b>B</b> for Br, <b>I</b>; <b>+</b> or <b>−</b> for charge; <b>.</b> for lone pairs; <b>Enter</b> to type a group.</li><li>Point at a bond and press <b>1 2 3</b>, <b>W</b> for wedge or <b>H</b> for hash.</li></ul>
    <h3>Reactions</h3><ul><li>Select a molecule and choose “Add next step”. Fill in the enzyme and cofactors, then click the product: it lands at the arrow's tip.</li><li>Drag the hollow dot on an arrow to curve it.</li><li>The pathway maker lays out a whole pathway or cycle from typed lines.</li></ul>
    <h3>Moving around</h3><ul><li>Mouse wheel zooms; hold Space and drag to pan.</li><li>Click selects a molecule, a second click selects one atom, Shift adds. Drag the round handle to turn it. Hold Shift while dragging to stop snapping.</li><li><b>${c}Z</b> undo, <b>${c}C ${c}V</b> copy and paste, <b>${c}D</b> duplicate, <b>${c}A</b> all, <b>${c}S</b> export, <b>V D E A T</b> tools, <b>/</b> search.</li><li>The tabs on the left and right edges of the drawing area hide the side panes and bring them back (<b>[</b> and <b>]</b>).</li></ul>
    <h3>Credits</h3><p>Chemistry by OpenChemLib (BSD licence). Lettering from Liberation Sans (SIL Open Font License). Everything runs on this device; only a PubChem lookup goes online, and it sends just the name you typed.</p></div><div class="foot"><button data-close class="primary">Close</button></div>`)
}

$('files').onclick = openDrawings; $('export').onclick = openExport; $('copy').onclick = copyImage; $('pathway').onclick = openPathway; $('help').onclick = openHelp
$('undo').onclick = undo; $('redo').onclick = redo; $('zoomin').onclick = () => zoomBy(1.25); $('zoomout').onclick = () => zoomBy(0.8); $('zoom').onclick = fit
$('title').oninput = keep
let size = null
new ResizeObserver(() => {
  const r = $('canvas').getBoundingClientRect(), now = { left: r.left, width: r.width, height: r.height, window: innerWidth }
  if (size && size.window === now.window) {
    // A pane came or went: the drawing stays where it is on the screen, unless that covers what is selected.
    view.x += size.left - r.left; view.y += (r.height - size.height) / 2
    const b = r.width < size.width && sel.size ? boundsOf(shot, sel) : null
    if (b) { const over = b.x1 * view.k + view.x - (r.width - 50), under = 50 - (b.x0 * view.k + view.x); if (over > 0) view.x -= over; else if (under > 0) view.x += under }
    draw(true)
  } else if (size) { view.x += (r.width - size.width) / 2; view.y += (r.height - size.height) / 2; draw(true) }
  size = now
}).observe($('canvas'))

showForms(); showLibrary(); setTool({ name: 'select' })
{
  const last = read('last'), saved = last && read('doc:' + last)
  if (saved) load(saved, { title: read('list', []).find(d => d.id === last)?.title ?? '', id: last })
  else { settle(); fit() }
}
