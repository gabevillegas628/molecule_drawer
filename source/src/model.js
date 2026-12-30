// Edits to a drawing. Nothing here touches the page.
import { L, byId, neighbours, component, ringOf, turn, toMolecule, fromMolecule, Molecule } from './chem.js'
import { CONFORMERS, conformerRing, conformerSlots } from './conformers.js'

export const KINDS = ['atoms', 'bonds', 'arrows', 'texts', 'shapes']
export const blank = () => ({ atoms: [], bonds: [], arrows: [], texts: [], shapes: [], style: {}, next: 1 })

/** Accept only what the renderer understands, so a damaged or foreign file cannot break the page. */
export function clean(raw) {
  const doc = blank(), num = v => typeof v === 'number' && Number.isFinite(v)
  const colour = v => typeof v === 'string' && /^(#[0-9a-f]{3,8}|none)$/i.test(v)
  const need = { atoms: ['x', 'y'], bonds: ['a', 'b', 'order'], arrows: ['x1', 'y1', 'x2', 'y2'], texts: ['x', 'y'], shapes: ['x', 'y', 'w', 'h'] }
  const ids = new Set()
  for (const k of KINDS) for (const o of Array.isArray(raw?.[k]) ? raw[k] : []) {
    if (!o || !num(o.id) || ids.has(o.id) || need[k].some(f => !num(o[f]))) continue
    const c = {}
    for (const [f, v] of Object.entries(o)) {
      if (['c', 'c2', 'lc', 'tc', 'hl', 'fill'].includes(f)) { if (colour(v)) c[f] = v }
      else if (num(v) || typeof v === 'boolean') c[f] = v
      else if (typeof v === 'string') c[f] = v.slice(0, 2000)
    }
    if (k === 'atoms' && !/^[A-Z][a-z]?$/.test(c.el ?? '')) c.el = 'C'
    ids.add(o.id); doc[k].push(c)
  }
  const at = new Set(doc.atoms.map(a => a.id))
  doc.bonds = doc.bonds.filter(b => at.has(b.a) && at.has(b.b) && b.a !== b.b)
  for (const f of ['colour', 'methyl']) if (typeof raw?.style?.[f] === 'boolean') doc.style[f] = raw.style[f]
  if (raw?.path && typeof raw.path.text === 'string') doc.path = { text: raw.path.text.slice(0, 20000), shape: String(raw.path.shape), form: String(raw.path.form), perRow: Number(raw.path.perRow) || 3, structures: raw.path.structures !== false, names: raw.path.names !== false }
  doc.next = Math.max(0, ...ids) + 1
  return doc
}

/** Copy objects into the drawing with new ids, moved by dx, dy. Returns the new ids. */
export function insert(doc, part, dx = 0, dy = 0) {
  const map = new Map(), out = new Set()
  for (const k of KINDS) for (const o of part[k] ?? []) map.set(o.id, doc.next++)
  for (const k of KINDS) for (const o of part[k] ?? []) {
    const n = { ...o, id: map.get(o.id) }
    if (k === 'bonds') { n.a = map.get(o.a); n.b = map.get(o.b) }
    if (n.mol) { if (map.has(n.mol)) n.mol = map.get(n.mol); else delete n.mol }
    move1(n, dx, dy)
    doc[k].push(n); out.add(n.id)
  }
  return out
}

function move1(o, dx, dy) {
  if ('x1' in o) { o.x1 += dx; o.x2 += dx; o.y1 += dy; o.y2 += dy } else if ('x' in o) { o.x += dx; o.y += dy }
}
export function move(doc, ids, dx, dy) { for (const k of KINDS) for (const o of doc[k]) if (ids.has(o.id)) move1(o, dx, dy) }

export function remove(doc, ids) {
  for (const k of KINDS) doc[k] = doc[k].filter(o => !ids.has(o.id))
  const at = new Set(doc.atoms.map(a => a.id))
  doc.bonds = doc.bonds.filter(b => at.has(b.a) && at.has(b.b))
  // A name whose anchor atom went stays with its molecule if any of it is left.
  for (const t of doc.texts) if (t.mol && !at.has(t.mol)) delete t.mol
}

export const get = (doc, id) => { for (const k of KINDS) { const o = doc[k].find(o => o.id === id); if (o) return { kind: k, o } } return null }

/** Everything that belongs to the molecule an atom is in: atoms, bonds and its name. */
export function molecule(doc, atomId) {
  const atoms = component(neighbours(doc), atomId), ids = new Set(atoms)
  for (const b of doc.bonds) if (atoms.has(b.a)) ids.add(b.id)
  for (const t of doc.texts) if (atoms.has(t.mol)) ids.add(t.id)
  return ids
}

export function atomAt(doc, x, y, near, skip) {
  let best = null, d = near
  for (const a of doc.atoms) { if (skip?.has(a.id)) continue; const e = Math.hypot(a.x - x, a.y - y); if (e < d) { d = e; best = a } }
  return best
}

export function addAtom(doc, x, y, set = {}) { const a = { id: doc.next++, x, y, el: 'C', ...set }; doc.atoms.push(a); return a }
export function addBond(doc, a, b, set = {}) {
  const old = doc.bonds.find(k => (k.a === a.id && k.b === b.id) || (k.a === b.id && k.b === a.id))
  if (old || a === b) return old
  const k = { id: doc.next++, a: a.id, b: b.id, order: 1, ...set }
  doc.bonds.push(k); return k
}

/** The direction in which a new bond looks right. */
export function openAngle(doc, a) {
  const at = byId(doc.atoms), nb = neighbours(doc), links = nb.get(a.id)
  const angles = links.map(n => Math.atan2(at.get(n.id).y - a.y, at.get(n.id).x - a.x))
  if (!angles.length) return -Math.PI / 6
  const crowd = t => { const x = a.x + L * Math.cos(t), y = a.y + L * Math.sin(t); return doc.atoms.reduce((s, o) => s + (o === a ? 0 : 1 / (4 + Math.hypot(o.x - x, o.y - y) ** 2)), 0) }
  if (angles.length === 1) {
    if (links[0].bond.order === 3) return angles[0] + Math.PI
    // Crosses and vertical sticks carry straight on; everything else zigzags away from the crowd.
    const c = [angles[0] + 2 * Math.PI / 3, angles[0] - 2 * Math.PI / 3]
    const [p, q] = c.map(crowd)
    return Math.abs(p - q) < 1e-5 ? c.sort((m, n) => Math.sin(m) - Math.sin(n))[0] : p < q ? c[0] : c[1]
  }
  angles.sort((p, q) => p - q)
  let best = 0, gap = -1
  angles.forEach((t, i) => { const g = (angles[(i + 1) % angles.length] - t + 2 * Math.PI) % (2 * Math.PI) || 2 * Math.PI; if (g > gap + 0.01) { gap = g; best = t + g / 2 } })
  return best
}

/**
 * Haworth, chair and boat rings among some atoms: the carbons in order from the anomeric one, all
 * ring atoms as `inside`, and for chairs and boats which one as `conf`.
 */
export function shapedRings(doc, ids) {
  const at = byId(doc.atoms), nb = neighbours(doc), out = haworthRings(doc, ids), done = new Set()
  for (const a of doc.atoms) {
    if (!a.conf || !ids.has(a.id) || done.has(a.id)) continue
    const ring = conformerRing(at, nb, a.id)
    if (!ring) continue
    ring.forEach(id => done.add(id))
    const os = ring.filter(id => at.get(id).el === 'O'), from = os.length === 1 ? ring.indexOf(os[0]) + 1 : 0
    const cs = ring.map((_, i) => ring[(from + i) % 6]).filter(id => at.get(id).el === 'C' && !at.get(id).label)
    out.push({ cs, ring, sugar: os.length === 1, inside: new Set(ring), conf: a.conf })
  }
  return out.sort((p, q) => at.get(p.cs[0])?.x - at.get(q.cs[0])?.x)
}
/** Whether the upper bond of ring carbon `i` of a chair is the axial one. */
export const axialUp = (doc, ring, i) => CONFORMERS[ring.conf][ring.ring.indexOf(ring.cs[i])].axial === 'up'

function haworthRings(doc, ids) {
  const bold = doc.bonds.filter(b => b.style === 'bold' && ids.has(b.a) && ids.has(b.b))
  if (!bold.length) return []
  const at = byId(doc.atoms), nb = neighbours(doc), out = []
  for (const b of bold) {
    const ring = ringOf(nb, b), os = ring?.filter(id => at.get(id).el === 'O' && !at.get(id).label) ?? []
    if (os.length !== 1 || out.some(r => r.o === os[0])) continue
    const inside = new Set(ring), ends = nb.get(os[0]).map(n => n.id).filter(id => inside.has(id)).sort((p, q) => at.get(q).x - at.get(p).x)
    const cs = [ends[0]]
    while (cs.length < ring.length - 1) { const next = nb.get(cs.at(-1)).map(n => n.id).find(id => inside.has(id) && id !== os[0] && !cs.includes(id)); if (!next) break; cs.push(next) }
    out.push({ cs, o: os[0], sugar: true, inside })
  }
  return out.sort((p, q) => at.get(p.cs[0]).x - at.get(q.cs[0]).x)
}

/** What sits above or below a ring carbon. */
function onCarbon(doc, ring, id, up) {
  const at = byId(doc.atoms), nb = neighbours(doc), c = at.get(id)
  const link = ring.conf ? conformerSlots(at, nb, ring.ring, id)[up ? 'up' : 'down'] : nb.get(id).find(n => !ring.inside.has(n.id) && (up ? at.get(n.id).y < c.y - 2 : at.get(n.id).y > c.y + 2))
  return link ? { atom: at.get(link.id), end: nb.get(link.id).length === 1 && link.bond.order === 1 } : null
}
/** Where a group above or below ring carbon `i` goes, counted from the carbon, and which way its writing runs. */
function ringPlace(ring, i, up, label, reach = 29) {
  if (!ring.conf) return { dx: 0, dy: up ? -reach : reach, flip: i === 3 || (i === 1 && up) || undefined }
  const slot = CONFORMERS[ring.conf][ring.ring.indexOf(ring.cs[i])][up ? 'up' : 'down']
  const [dx, dy] = label?.length > 3 && slot.far ? slot.far : [slot.dx, slot.dy]
  return { dx, dy, flip: slot.flip }
}

export const SUBSTITUENTS = {
  OH: { el: 'O' }, H: { el: 'H' }, 'CH2OH': { label: 'CH2OH' }, 'OPO3^2-': { label: 'OPO3^2-' }, 'CH2OPO3^2-': { label: 'CH2OPO3^2-' },
  'NH3+': { el: 'N', q: 1 }, NHAc: { label: 'NHAc' }, 'COO-': { label: 'COO-' }, CH3: { label: 'CH3' },
}
/** Name of the group above or below ring carbon `i`: '' for nothing, 'other' for anything not in the list. */
export function substituent(doc, ring, i, up) {
  const s = onCarbon(doc, ring, ring.cs[i], up)
  if (!s) return ''
  const a = s.atom
  return (s.end && Object.keys(SUBSTITUENTS).find(k => { const w = SUBSTITUENTS[k]; return w.label ? a.label === w.label : !a.label && a.el === w.el && (a.q ?? 0) === (w.q ?? 0) })) || 'other'
}
export function setSubstituent(doc, ring, i, up, name) {
  const old = onCarbon(doc, ring, ring.cs[i], up)
  if (old) { if (!old.end) return; remove(doc, new Set([old.atom.id])) }
  if (!name) return
  const c = doc.atoms.find(a => a.id === ring.cs[i]), t = ringPlace(ring, i, up, SUBSTITUENTS[name].label)
  addBond(doc, c, addAtom(doc, c.x + t.dx, c.y + t.dy, { ...SUBSTITUENTS[name], ...(t.flip === undefined ? {} : { flip: t.flip }) }))
}

/** On a Haworth, chair or boat carbon new bonds take the upper or lower place: the one asked for, or the free one. */
function ringSide(doc, a, up, label) {
  if (!a.conf && !doc.bonds.some(b => b.style === 'bold')) return null
  const ring = shapedRings(doc, component(neighbours(doc), a.id)).find(r => r.cs.includes(a.id))
  if (!ring) return null
  const free = [up, !up].find(u => !onCarbon(doc, ring, a.id, u))
  if (free === undefined) return null
  return ringPlace(ring, ring.cs.indexOf(a.id), free, label, L)
}

/** New atom bonded to an old one, joining an atom that is already there. */
export function sprout(doc, a, { angle, atom = {}, bond = {}, up = true } = {}) {
  const side = angle === undefined ? ringSide(doc, a, up, atom.label) : null
  angle ??= side ? 0 : openAngle(doc, a)
  if (side?.flip !== undefined) atom = { ...atom, flip: side.flip }
  const x = a.x + (side?.dx ?? L * Math.cos(angle)), y = a.y + (side?.dy ?? L * Math.sin(angle))
  const b = (!atom.label && atomAt(doc, x, y, 6)) || addAtom(doc, x, y, atom)
  addBond(doc, a, b, bond)
  return b
}

export function ring(doc, n, { x, y, atom, bond, aromatic } = {}) {
  const R = L / 2 / Math.sin(Math.PI / n), at = byId(doc.atoms), made = []
  let cx = x, cy = y, start = n % 2 ? -Math.PI / 2 : n === 6 ? -Math.PI / 2 : -Math.PI / 2 + Math.PI / n
  if (bond) {
    const a = at.get(bond.a), b = at.get(bond.b), d = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / d, ny = (b.x - a.x) / d
    const h = R * Math.cos(Math.PI / n), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2
    const near = s => doc.atoms.reduce((t, o) => t + 1 / (10 + Math.hypot(o.x - mx - nx * h * s, o.y - my - ny * h * s) ** 2), 0)
    const s = near(1) <= near(-1) ? 1 : -1
    cx = mx + nx * h * s; cy = my + ny * h * s; start = Math.atan2(a.y - cy, a.x - cx)
  } else if (atom) {
    const t = openAngle(doc, atom)
    cx = atom.x + R * Math.cos(t); cy = atom.y + R * Math.sin(t); start = t + Math.PI
  }
  for (let i = 0; i < n; i++) { const t = start + i * 2 * Math.PI / n, px = cx + R * Math.cos(t), py = cy + R * Math.sin(t); made.push(atomAt(doc, px, py, 5) ?? addAtom(doc, px, py)) }
  const bonds = made.map((a, i) => { const b = made[(i + 1) % n]; return doc.bonds.find(k => (k.a === a.id && k.b === b.id) || (k.a === b.id && k.b === a.id)) ?? addBond(doc, a, b) })
  if (aromatic) {
    // Alternate, starting so that a fused ring's own double bonds are kept.
    const busy = id => doc.bonds.some(b => !bonds.includes(b) && b.order > 1 && (b.a === id || b.b === id))
    const fits = o => bonds.filter((b, i) => i % 2 === o && !busy(b.a) && !busy(b.b)).length + (bonds.some((b, i) => i % 2 === o && b.order === 2) ? 9 : 0)
    const o = fits(0) >= fits(1) ? 0 : 1
    bonds.forEach((b, i) => { if (i % 2 === o && !busy(b.a) && !busy(b.b)) { b.order = 2; delete b.style } })
  }
  return new Set([...made, ...bonds].map(o => o.id))
}

/** Join atoms of `ids` that were dropped on top of others. */
export function fuse(doc, ids) {
  let any = false
  for (const id of ids) {
    const a = doc.atoms.find(o => o.id === id)
    if (!a) continue
    const b = atomAt(doc, a.x, a.y, 5, ids)
    if (!b) continue
    any = true
    // Keep the more specific of the two.
    if (a.el !== 'C' || a.label) Object.assign(b, { ...a, id: b.id, x: b.x, y: b.y })
    for (const k of doc.bonds) { if (k.a === a.id) k.a = b.id; if (k.b === a.id) k.b = b.id }
    for (const t of doc.texts) if (t.mol === a.id) t.mol = b.id
    doc.atoms = doc.atoms.filter(o => o !== a)
    const seen = new Set()
    doc.bonds = doc.bonds.filter(k => { const key = Math.min(k.a, k.b) + ':' + Math.max(k.a, k.b); return k.a !== k.b && !seen.has(key) && seen.add(key) })
  }
  return any
}

export function rotate(doc, ids, angle, cx, cy) {
  turn({ atoms: doc.atoms.filter(a => ids.has(a.id)) }, angle, cx, cy)
  const c = Math.cos(angle), s = Math.sin(angle), p = (x, y) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]
  for (const r of doc.arrows) if (ids.has(r.id)) { [r.x1, r.y1] = p(r.x1, r.y1); [r.x2, r.y2] = p(r.x2, r.y2) }
}

/** Mirror the picture. Wedges are swapped as well, so the molecule itself stays the same. */
export function flip(doc, ids, vertical, cx, cy) {
  for (const a of doc.atoms) if (ids.has(a.id)) { if (vertical) a.y = 2 * cy - a.y; else { a.x = 2 * cx - a.x; if (a.flip !== undefined) a.flip = !a.flip } }
  for (const b of doc.bonds) if (ids.has(b.a) && ids.has(b.b)) {
    if (b.style === 'wedge') b.style = 'hash'; else if (b.style === 'hash') b.style = 'wedge'
    if (b.side === 1 || b.side === 2) b.side = 3 - b.side
  }
  for (const r of doc.arrows) if (ids.has(r.id)) { if (vertical) { r.y1 = 2 * cy - r.y1; r.y2 = 2 * cy - r.y2 } else { r.x1 = 2 * cx - r.x1; r.x2 = 2 * cx - r.x2 } if (r.bend) r.bend = -r.bend; r.swap = !r.swap }
}

/** True when the picture relies on a Fischer, Haworth, chair or boat layout, which a tidy-up would lose. */
export const isProjection = (doc, ids) => doc.bonds.some(b => ids.has(b.id) && (b.style === 'front' || b.style === 'bold')) || doc.atoms.some(a => ids.has(a.id) && (a.conf || (a.el === 'C' && a.show)))

/** Redraw a molecule with even bonds and angles. Labels written as groups are kept. */
export function tidy(doc, ids) {
  const list = doc.atoms.filter(a => ids.has(a.id)), at = byId(doc.atoms)
  const plain = { ...doc, atoms: list.map(a => a.label ? { ...a, label: undefined, el: 'C', q: 0 } : a), bonds: doc.bonds.filter(b => ids.has(b.a)) }
  const { mol } = toMolecule(plain, list.map(a => a.id))
  const map = mol.getAllAtoms() === list.length ? list : null
  if (!map) return false
  // Mark the atoms so they can be found again: tidying may reorder them.
  list.forEach((a, i) => mol.setAtomMapNo(i, i + 1, false))
  mol.ensureHelperArrays(Molecule.cHelperParities ?? 15)
  mol.inventCoordinates({ keepHydrogens: true })
  if (mol.getAllAtoms() !== list.length) return false
  const part = fromMolecule(mol)
  const xs = list.map(a => a.x), ys = list.map(a => a.y), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2
  const real = part.atoms.map((_, i) => list[mol.getAtomMapNo(i) - 1])
  if (real.some(a => !a)) return false
  part.atoms.forEach((p, i) => { real[i].x = p.x + cx; real[i].y = p.y + cy; delete real[i].flip })
  for (const p of part.bonds) {
    const a = real[p.a - 1].id, b = real[p.b - 1].id, k = doc.bonds.find(o => (o.a === a && o.b === b) || (o.a === b && o.b === a))
    if (!k) continue
    if (k.order === 1 && !['wavy', 'dash'].includes(k.style)) { if (p.style) { k.style = p.style; k.a = a; k.b = b } else delete k.style }
    delete k.side
  }
  return true
}
