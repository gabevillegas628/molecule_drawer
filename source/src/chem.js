// Chemistry: what a drawing means. Drawings convert to and from OpenChemLib molecules, which
// supply formulas, SMILES, clean layouts and the check that a picture has the right stereochemistry.
import { Molecule } from 'openchemlib'
import { CONFORMERS, conformerRing, conformerSlots } from './conformers.js'
export { Molecule }

export const L = 30 // length of a bond in drawing units
export const NUMBER = { H: 1, B: 5, C: 6, N: 7, O: 8, F: 9, Na: 11, Mg: 12, Si: 14, P: 15, S: 16, Cl: 17, K: 19, Ca: 20, Mn: 25, Fe: 26, Co: 27, Cu: 29, Zn: 30, Se: 34, Br: 35, Mo: 42, I: 53 }
export const SYMBOL = Object.fromEntries(Object.entries(NUMBER).map(([s, n]) => [n, s]))
const VALENCE = { H: [1], B: [3], C: [4], N: [3, 5], O: [2], F: [1], Si: [4], P: [3, 5], S: [2, 4, 6], Cl: [1], Se: [2, 4, 6], Br: [1], I: [1] }

const COA = 'CC(C)(COP(=O)([O-])OP(=O)([O-])OC[C@H]1O[C@H]([C@H](O)[C@@H]1OP(=O)([O-])[O-])n1cnc2c(N)ncnc12)[C@@H](O)C(=O)NCCC(=O)NCC'
/** Written-out groups, as SMILES that starts at the attached atom. */
export const GROUPS = {
  'COO-': 'C(=O)[O-]', COOH: 'C(=O)O', CO2H: 'C(=O)O', 'CO2-': 'C(=O)[O-]', CHO: 'C=O', CH2OH: 'CO', CH3: 'C', Me: 'C', Et: 'CC', OMe: 'OC', OAc: 'OC(=O)C', Ac: 'C(=O)C', Ph: 'c1ccccc1',
  'OPO3^2-': 'OP(=O)([O-])[O-]', 'OPO3H-': 'OP(=O)(O)[O-]', 'PO3^2-': 'P(=O)([O-])[O-]', 'CH2OPO3^2-': 'COP(=O)([O-])[O-]', 'CH2-COO-': 'CC(=O)[O-]', 'OSO3-': 'OS(=O)(=O)[O-]', 'SO3-': 'S(=O)(=O)[O-]',
  CONH2: 'C(=O)N', NHAc: 'NC(=O)C',
}
// CoA is written from its far end, so its attached atom is the last one.
export const TAIL = { 'S-CoA': COA + 'S', SCoA: COA + 'S', CoA: COA, 'CoA-SH': COA + 'S', CoASH: COA + 'S' }

export const byId = list => new Map(list.map(o => [o.id, o]))

export function neighbours(doc) {
  const out = new Map(doc.atoms.map(a => [a.id, []]))
  for (const b of doc.bonds) { out.get(b.a)?.push({ id: b.b, bond: b }); out.get(b.b)?.push({ id: b.a, bond: b }) }
  return out
}

/** Atom ids of the molecule that contains the given atom. */
export function component(nb, start) {
  const seen = new Set([start]), todo = [start]
  while (todo.length) for (const n of nb.get(todo.pop()) ?? []) if (!seen.has(n.id)) { seen.add(n.id); todo.push(n.id) }
  return seen
}

/** Hydrogens a plain element symbol stands for, or null when it has too many bonds. */
export function hydrogens(atom, links) {
  if (atom.label || atom.bare) return 0
  const v = VALENCE[atom.el]
  if (!v) return 0
  const used = links.reduce((s, n) => s + n.bond.order, 0), q = atom.q ?? 0
  let limits = v
  if (q) {
    if (atom.el === 'C' || atom.el === 'Si') limits = [v[0] - Math.abs(q)]
    else if (atom.el === 'B') limits = [v[0] - q]
    else if (atom.el === 'H') limits = [0]
    else limits = v.map(x => x + q)
  }
  const room = limits.find(x => x >= used)
  return room === undefined ? null : Math.max(0, room - used - (atom.rad ? 1 : 0))
}

/** Smallest ring through a bond, as atom ids, or null. */
export function ringOf(nb, bond) {
  const from = new Map([[bond.a, null]]), todo = [bond.a]
  while (todo.length) {
    const at = todo.shift()
    for (const n of nb.get(at)) {
      if (n.bond === bond || from.has(n.id)) continue
      from.set(n.id, at)
      if (n.id === bond.b) { const ring = []; for (let p = n.id; p != null; p = from.get(p)) ring.push(p); return ring }
      todo.push(n.id)
    }
  }
  return null
}

const det = (a, b, c) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])
const minus = (a, b) => a.map((v, i) => v - b[i])
const handed = v => v.length === 4 ? det(minus(v[0], v[3]), minus(v[1], v[3]), minus(v[2], v[3])) : det(v[0], v[1], v[2])

/**
 * Fischer crosses, Haworth rings, chairs and boats carry their stereochemistry in how they are laid out, not
 * in wedges. Work out the real arrangement and name the wedge that says the same thing.
 */
function impliedWedges(doc, atoms, nb) {
  const out = new Map() // bond -> { from, up }
  const at = byId(doc.atoms)
  const haworth = new Set()
  for (const b of doc.bonds) if ((b.style === 'front' || b.style === 'bold') && atoms.has(b.a)) ringOf(nb, b)?.forEach(id => haworth.add(id))
  for (const id of atoms) {
    const a = at.get(id), links = nb.get(id)
    if (a.label ? !/^C$/.test(a.label) : a.el !== 'C') continue
    if (links.length < 3 || links.some(n => n.bond.order !== 1)) continue
    if (links.some(n => ['wedge', 'hash'].includes(n.bond.style) && n.bond.a === id)) continue
    const flat = links.map(n => [at.get(n.id).x - a.x, a.y - at.get(n.id).y])
    let real, pick
    const ring = conformerRing(at, nb, id)
    if (ring) {
      const here = CONFORMERS[a.conf][a.k], { up, down } = conformerSlots(at, nb, ring, id)
      if (!up && !down) continue
      real = links.map(n => n === up ? here.up.real : n === down ? here.down.real : at.get(n.id).k === (a.k + 1) % 6 ? here.next : here.last)
      pick = links.indexOf(up ?? down)
    } else if (haworth.has(id)) {
      real = links.map((n, i) => haworth.has(n.id) && ringOf(nb, n.bond) ? [flat[i][0], 0, -flat[i][1] * 2] : [flat[i][0], flat[i][1], 0])
      pick = links.findIndex(n => !ringOf(nb, n.bond))
    } else if (links.length === 4) {
      const side = flat.map(([x, y]) => Math.abs(y) < Math.abs(x) * 0.1 ? 1 : Math.abs(x) < Math.abs(y) * 0.1 ? -1 : 0)
      if (side.filter(s => s === 1).length !== 2 || side.filter(s => s === -1).length !== 2) continue
      real = flat.map(([x, y], i) => [x, y, side[i] * 20])
      pick = side.indexOf(1)
    } else continue
    if (pick < 0) continue
    const want = handed(real)
    // Directions only: with even lengths, the order around the atom is all that counts.
    const sign = z => handed(flat.map(([x, y], i) => { const d = Math.hypot(x, y) || 1; return [x / d, y / d, i === pick ? z : 0] }))
    if (Math.abs(want) < 1e-6 || Math.abs(sign(10)) < 1e-6) continue
    out.set(links[pick].bond, { from: id, up: sign(10) > 0 === want > 0 })
  }
  return out
}

/** OpenChemLib molecule for some atoms of a drawing. `unknown` lists labels with no known structure. */
export function toMolecule(doc, ids) {
  const atoms = new Set(ids)
  const nb = neighbours(doc), at = byId(doc.atoms), mol = new Molecule(64, 64), index = new Map(), unknown = []
  const T = Molecule
  for (const id of atoms) {
    const a = at.get(id)
    let el = a.el, q = a.q ?? 0, group
    if (a.label) {
      const text = a.label.replace(/−/g, '-')
      const tail = TAIL[text]
      group = tail ?? GROUPS[text]
      const plain = text.match(/^([A-Z][a-z]?)(H\d*)?(\^?\d*[+-])?$/)
      if (group) {
        const g = Molecule.fromSmiles(group)
        const base = mol.getAllAtoms(), root = tail ? g.getAllAtoms() - 1 : 0
        const link = nb.get(id)[0], dir = link ? Math.atan2(a.y - at.get(link.id).y, a.x - at.get(link.id).x) : 0
        // Point the group's own bonds away from the molecule it hangs on.
        let sx = 0, sy = 0
        for (let i = 0; i < g.getAllAtoms(); i++) { sx += g.getAtomX(i) - g.getAtomX(root); sy += g.getAtomY(i) - g.getAtomY(root) }
        const turn = dir - Math.atan2(sy, sx), k = L / (g.getAllBonds() ? g.getBondLength(0) : 1)
        for (let i = 0; i < g.getAllAtoms(); i++) {
          const n = mol.addAtom(g.getAtomicNo(i)), dx = (g.getAtomX(i) - g.getAtomX(root)) * k, dy = (g.getAtomY(i) - g.getAtomY(root)) * k
          mol.setAtomX(n, a.x + dx * Math.cos(turn) - dy * Math.sin(turn))
          mol.setAtomY(n, a.y + dx * Math.sin(turn) + dy * Math.cos(turn))
          mol.setAtomCharge(n, g.getAtomCharge(i))
        }
        for (let i = 0; i < g.getAllBonds(); i++) {
          const n = mol.addBond(base + g.getBondAtom(0, i), base + g.getBondAtom(1, i))
          mol.setBondType(n, g.getBondType(i))
        }
        index.set(id, base + root)
        continue
      }
      if (plain && NUMBER[plain[1]]) {
        el = plain[1]
        if (plain[3]) { const m = plain[3].match(/(\d*)([+-])/); q = (m[2] === '+' ? 1 : -1) * (Number(m[1]) || 1) }
      } else { el = null; unknown.push(a.label) }
    }
    const n = mol.addAtom(el ? NUMBER[el] ?? 6 : 0)
    mol.setAtomX(n, a.x); mol.setAtomY(n, a.y)
    if (q) mol.setAtomCharge(n, q)
    index.set(id, n)
  }
  const implied = impliedWedges(doc, atoms, nb)
  for (const b of doc.bonds) {
    if (!index.has(b.a) || !index.has(b.b)) continue
    let from = b.a, to = b.b, type = b.order === 2 ? T.cBondTypeDouble : b.order === 3 ? T.cBondTypeTriple : T.cBondTypeSingle
    const w = implied.get(b)
    if (w) { from = w.from; to = from === b.a ? b.b : b.a; type = w.up ? T.cBondTypeUp : T.cBondTypeDown }
    else if (b.order === 1 && b.style === 'wedge') type = T.cBondTypeUp
    else if (b.order === 1 && b.style === 'hash') type = T.cBondTypeDown
    const n = mol.addBond(index.get(from), index.get(to))
    mol.setBondType(n, type)
  }
  return { mol, unknown }
}

/** Formula, SMILES and a comparison key for a molecule in the drawing. */
export function describe(doc, atoms) {
  try {
    const { mol, unknown } = toMolecule(doc, atoms)
    if (unknown.length) return { unknown }
    mol.ensureHelperArrays(Molecule.cHelperCIP ?? 31)
    const f = mol.getMolecularFormula()
    let q = 0
    for (let i = 0; i < mol.getAllAtoms(); i++) q += mol.getAtomCharge(i)
    const smiles = mol.toIsomericSmiles()
    return { formula: f.formula, mass: f.relativeWeight, charge: q, smiles, key: keyOf(smiles) }
  } catch (e) { return { error: String(e) } }
}

const keys = new Map()
export function keyOf(smiles) {
  if (!keys.has(smiles)) keys.set(smiles, Molecule.fromSmiles(smiles).getIDCode())
  return keys.get(smiles)
}

/** Drawing atoms and bonds from an OpenChemLib molecule, centred on 0, 0. */
export function fromMolecule(mol, { tidy = true } = {}) {
  const atoms = [], bonds = []
  const n = mol.getAllAtoms()
  let sum = 0
  for (let i = 0; i < mol.getAllBonds(); i++) sum += Math.hypot(mol.getAtomX(mol.getBondAtom(0, i)) - mol.getAtomX(mol.getBondAtom(1, i)), mol.getAtomY(mol.getBondAtom(0, i)) - mol.getAtomY(mol.getBondAtom(1, i)))
  const k = mol.getAllBonds() && sum ? L * mol.getAllBonds() / sum : 1
  for (let i = 0; i < n; i++) {
    const a = { id: i + 1, x: mol.getAtomX(i) * k, y: mol.getAtomY(i) * k, el: SYMBOL[mol.getAtomicNo(i)] ?? 'C' }
    if (!SYMBOL[mol.getAtomicNo(i)]) a.label = mol.getAtomicNo(i) ? mol.getAtomLabel(i) : 'R'
    if (mol.getAtomCharge(i)) a.q = mol.getAtomCharge(i)
    atoms.push(a)
  }
  for (let i = 0; i < mol.getAllBonds(); i++) {
    const t = mol.getBondType(i), b = { id: n + i + 1, a: mol.getBondAtom(0, i) + 1, b: mol.getBondAtom(1, i) + 1, order: Math.min(3, mol.getBondOrder(i) || 1) }
    if (t === Molecule.cBondTypeUp) b.style = 'wedge'
    if (t === Molecule.cBondTypeDown) b.style = 'hash'
    bonds.push(b)
  }
  const part = { atoms, bonds }
  if (tidy) level(part)
  return centre(part)
}

export function centre(part) {
  if (!part.atoms.length) return part
  const xs = part.atoms.map(a => a.x), ys = part.atoms.map(a => a.y)
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2
  for (const a of part.atoms) { a.x -= cx; a.y -= cy }
  return part
}

/** Turn a molecule in 30 degree steps until it lies flat, with its bonds on the usual angles. */
function level(part) {
  if (part.atoms.length < 3) { if (part.atoms.length === 2) turn(part, -Math.atan2(part.atoms[1].y - part.atoms[0].y, part.atoms[1].x - part.atoms[0].x)); return }
  let sx = 0, cx = 0
  const at = byId(part.atoms)
  // Average direction of all bonds, folded to a 60 degree period.
  for (const b of part.bonds) { const t = 6 * Math.atan2(at.get(b.b).y - at.get(b.a).y, at.get(b.b).x - at.get(b.a).x); sx += Math.sin(t); cx += Math.cos(t) }
  const base = -Math.atan2(sx, cx) / 6
  let best = null
  for (let i = 0; i < 12; i++) {
    const t = base + i * Math.PI / 6, c = Math.cos(t), s = Math.sin(t)
    const xs = part.atoms.map(a => a.x * c - a.y * s), ys = part.atoms.map(a => a.x * s + a.y * c)
    const h = Math.max(...ys) - Math.min(...ys), w = Math.max(...xs) - Math.min(...xs)
    const upright = part.bonds.filter(b => { const d = Math.abs(Math.sin(Math.atan2(at.get(b.b).y - at.get(b.a).y, at.get(b.b).x - at.get(b.a).x) + t)); return d < 0.1 }).length
    const score = h - w * 0.25 + upright * 6
    if (!best || score < best.score - 0.5) best = { score, t }
  }
  turn(part, best.t)
}

export function turn(part, t, cx = 0, cy = 0) {
  const c = Math.cos(t), s = Math.sin(t)
  for (const a of part.atoms) { const x = a.x - cx, y = a.y - cy; a.x = cx + x * c - y * s; a.y = cy + x * s + y * c }
}

export const fromSmiles = s => fromMolecule(Molecule.fromSmiles(s.trim()))
export const fromMolfile = s => fromMolecule(Molecule.fromMolfile(s), { tidy: false })

/** Charges as they are near pH 7: acids and phosphates lose a proton, aliphatic amines gain one. */
export function physiological(doc, atoms) {
  const nb = neighbours(doc), at = byId(doc.atoms)
  const dbl = (id, el) => nb.get(id).some(n => n.bond.order === 2 && at.get(n.id).el === el)
  for (const id of atoms) {
    const a = at.get(id), links = nb.get(id)
    if (a.label || a.q) continue
    if (a.el === 'O' && links.length === 1 && links[0].bond.order === 1) {
      const c = at.get(links[0].id)
      if (!c.label && (['C', 'P', 'S'].includes(c.el)) && dbl(c.id, 'O')) a.q = -1
    }
    if (a.el === 'N' && links.length && links.every(n => n.bond.order === 1)) {
      const saturated = links.every(n => { const c = at.get(n.id); return c.el === 'C' && !c.label && nb.get(c.id).every(m => m.bond.order === 1) })
      if (saturated && links.length < 4) a.q = 1
    }
    // Guanidinium and amidinium: the C=N nitrogen carries the proton.
    if (a.el === 'N' && links.length === 1 && links[0].bond.order === 2) {
      const c = nb.get(links[0].id).filter(n => at.get(n.id).el === 'N')
      if (c.length >= 2) a.q = 1
    }
  }
}
