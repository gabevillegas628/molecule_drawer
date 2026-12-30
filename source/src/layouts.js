// Textbook layouts, built from short descriptions: Fischer projections, Haworth rings and nucleotides.
import { L, fromSmiles, centre, turn, neighbours, byId, ringOf } from './chem.js'

function builder() {
  const atoms = [], bonds = []
  let id = 0
  return {
    part: { atoms, bonds },
    atom(x, y, what, extra) {
      const a = { id: ++id, x, y, el: 'C', ...extra }
      if (what === 'OH' || what === 'HO') a.el = 'O'
      else if (what === 'NH3+') { a.el = 'N'; a.q = 1 }
      else if (/^[A-Z][a-z]?$/.test(what) && what !== 'R' && what !== 'X') { a.el = what; if (what === 'C') a.show = true } else if (what) a.label = what
      atoms.push(a)
      return a
    },
    bond(a, b, order = 1, extra) { const k = { id: ++id, a: a.id, b: b.id, order, ...extra }; bonds.push(k); return k },
  }
}

/**
 * Fischer projection, top to bottom, rows split by "|".
 *   COO-      a group          H*OH     a stereocentre with its left and right groups
 *   C=O       a carbonyl       C-X      a carbon with one group on the right
 *   Y=O,X     a top carbon with O and X above it
 *   =CH2      a double bond to the row above
 */
export function fischer(spec) {
  const g = builder(), arm = 31, step = 33
  let last = null, y = 0
  for (let row of spec.split('|')) {
    let order = 1, a
    if (/^=/.test(row)) { order = 2; row = row.slice(1) }
    if (row.includes('*')) {
      const [l, r] = row.split('*')
      a = g.atom(0, y, 'C')
      g.bond(a, g.atom(-arm, y, l)); g.bond(a, g.atom(arm, y, r))
    } else if (row === 'C=O') { a = g.atom(0, y, 'C'); g.bond(a, g.atom(arm, y, 'O'), 2) }
    else if (/^C-/.test(row)) { a = g.atom(0, y, 'C'); g.bond(a, g.atom(arm, y, row.slice(2))) }
    else if (/^Y=O,/.test(row)) {
      a = g.atom(0, y, 'C')
      g.bond(a, g.atom(-22, y - 22, 'O'), 2); g.bond(a, g.atom(22, y - 22, row.slice(4)))
    } else a = g.atom(0, y, row)
    if (last) g.bond(last, a, order)
    last = a; y += step
  }
  return centre(g.part)
}

const RING = {
  // x, y of the ring carbons in order from the anomeric one, then the oxygen; y grows toward the reader.
  p: { at: [[56, 0], [27, 24], [-27, 24], [-56, 0], [-27, -24]], o: [27, -24] },
  f: { at: [[52, 0], [29, 28], [-29, 28], [-52, 0]], o: [0, -25] },
}

function ring(g, kind, subs, dx = 0, dy = 0, skip = {}) {
  const shape = RING[kind], n = shape.at.length
  const cs = shape.at.map(([x, y]) => g.atom(x + dx, y + dy, ''))
  const o = g.atom(shape.o[0] + dx, shape.o[1] + dy, 'O')
  g.bond(cs[0], cs[1], 1, { style: 'front' })
  g.bond(cs[1], cs[2], 1, { style: 'bold' })
  g.bond(cs[3], cs[2], 1, { style: 'front' })
  for (let i = 3; i < n - 1; i++) g.bond(cs[i], cs[i + 1])
  g.bond(cs[n - 1], o); g.bond(o, cs[0])
  subs.forEach((s, i) => {
    if (!s || skip[i]) return
    for (const one of s.split('/')) {
      if (one === '=O') { const e = g.atom(cs[i].x + 27, cs[i].y + 1, 'O'); g.bond(cs[i], e, 2); continue }
      const up = one[0] === '+', text = one.slice(1), left = (i >= n - 2 && !(kind === 'p' && i === n - 1)) || (i === 1 && up)
      const e = g.atom(cs[i].x, cs[i].y + (up ? -29 : 29), text, left ? { flip: true } : {})
      g.bond(cs[i], e)
    }
  })
  return { cs, o }
}

/** Haworth ring: "p" or "f", then the group on each carbon, + for up and - for down. */
export function haworth(spec) {
  const g = builder()
  if (spec.includes('~')) {
    // Two rings joined carbon 1 to carbon 4 through an oxygen: "a" down, "b" up.
    const [left, link, right] = spec.split('~').map(s => s.trim())
    const A = left.split(' '), B = right.split(' '), up = link === 'b'
    const one = ring(g, A[0], A.slice(1)), two = ring(g, B[0], B.slice(1), 160, up ? -46 : 0)
    const o = g.atom(80, up ? -23 : 22, 'O')
    g.bond(one.cs[0], o); g.bond(o, two.cs[3])
  } else { const [kind, ...subs] = spec.split(' '); ring(g, kind, subs) }
  return centre(g.part)
}

/** A nucleotide: base, number of phosphates, and what sits on carbon 2'. */
export function nucleotide(spec) {
  const [base, count, two = 'OH'] = spec.split(' '), g = builder(), H = 26
  let n
  if (base === 'A' || base === 'G') {
    const c4 = g.atom(0, 15), c5 = g.atom(0, -15), n3 = g.atom(-H, 30, 'N'), c2 = g.atom(-2 * H, 15), n1 = g.atom(-2 * H, -15, 'N'), c6 = g.atom(-H, -30)
    n = g.atom(28.5, 24.3, 'N')
    const c8 = g.atom(46.2, 0), n7 = g.atom(28.5, -24.3, 'N')
    g.bond(c4, c5, 2); g.bond(c4, n3); g.bond(c5, c6); g.bond(c4, n); g.bond(n, c8); g.bond(c8, n7, 2); g.bond(n7, c5); g.bond(n3, c2, 2)
    g.bond(c2, n1); g.bond(n1, c6, base === 'A' ? 2 : 1)
    if (base === 'A') g.bond(c6, g.atom(-H, -60, 'N'))
    else { g.bond(c6, g.atom(-H, -60, 'O'), 2); g.bond(c2, g.atom(-3 * H, 30, 'N')) }
  } else {
    n = g.atom(0, 30, 'N')
    const c2 = g.atom(-H, 15), n3 = g.atom(-H, -15, 'N'), c4 = g.atom(0, -30), c5 = g.atom(H, -15), c6 = g.atom(H, 15)
    g.bond(n, c2); g.bond(c2, g.atom(-2 * H, 30, 'O'), 2); g.bond(c2, n3); g.bond(c5, c6, 2); g.bond(c6, n)
    g.bond(n3, c4, base === 'C' ? 2 : 1); g.bond(c4, c5)
    g.bond(c4, g.atom(0, -60, base === 'C' ? 'N' : 'O'), base === 'C' ? 1 : 2)
    if (base === 'T') g.bond(c5, g.atom(2 * H, -30))
  }
  const r = ring(g, 'f', ['', two === 'H' ? '' : '-OH', '-OH', ''], n.x - 52, n.y + (base === 'G' ? 66 : 58))
  g.bond(r.cs[0], n)
  const c5 = g.atom(r.cs[3].x, r.cs[3].y - 31, 'CH2')
  g.bond(r.cs[3], c5)
  let last = c5, x = c5.x
  if (!+count) { last.label = 'CH2OH'; last.flip = true }
  for (let i = 0; i < +count; i++) {
    const o = g.atom(x -= i ? 31 : 37, c5.y, 'O'), p = g.atom(x -= 31, c5.y, 'P')
    g.bond(last, o); g.bond(o, p)
    g.bond(p, g.atom(x, c5.y - 31, 'O'), 2); g.bond(p, g.atom(x, c5.y + 31, 'O', { q: -1 }))
    last = p
  }
  if (+count) g.bond(last, g.atom(x - 31, c5.y, 'O', { q: -1, flip: true }))
  return centre(g.part)
}

/** Flip left to right without changing the molecule: what pointed at the reader now points away. */
export function mirror(part, cx = 0) {
  for (const a of part.atoms) { a.x = 2 * cx - a.x; if (a.flip !== undefined) a.flip = !a.flip }
  for (const b of part.bonds) {
    if (b.style === 'wedge') b.style = 'hash'
    else if (b.style === 'hash') b.style = 'wedge'
    if (b.side === 1 || b.side === 2) b.side = 3 - b.side
  }
  return part
}

/** Put a lone pyranose ring the usual way up: ring oxygen upper right, carbon 1 on the right. */
function sugar(part) {
  const nb = neighbours(part), at = byId(part.atoms), rings = new Map()
  for (const b of part.bonds) { const r = ringOf(nb, b); if (r) rings.set([...r].sort((x, y) => x - y).join(), r) }
  if (rings.size !== 1) return part
  const r = [...rings.values()][0], os = r.filter(id => at.get(id).el === 'O')
  if (r.length !== 6 || os.length !== 1 || r.some(id => !['C', 'O'].includes(at.get(id).el))) return part
  const c1 = nb.get(os[0]).map(n => n.id).find(id => nb.get(id).some(n => at.get(n.id).el === 'O' && n.id !== os[0]))
  if (!c1) return part
  const mid = r.reduce((s, id) => [s[0] + at.get(id).x / 6, s[1] + at.get(id).y / 6], [0, 0])
  const angle = id => Math.atan2(at.get(id).y - mid[1], at.get(id).x - mid[0])
  if (Math.sin(angle(c1) - angle(os[0])) < 0) { mirror(part, mid[0]) }
  turn(part, -Math.PI / 6 - angle(os[0]), ...mid)
  return centre(part)
}

/** Skeletal drawing. [U] and [W] in the SMILES stand for written-out groups such as S-CoA and R. */
export function skeletal(smiles, stands = {}) {
  if (!/\[[UW]\]/.test(smiles)) return sugar(fromSmiles(smiles))
  // Iodine and bromine hold the places while the layout is worked out.
  const part = fromSmiles(smiles.replace('[U]', 'I').replace('[W]', 'Br'))
  for (const a of part.atoms) {
    const text = a.el === 'I' ? stands.U : a.el === 'Br' ? stands.W : null
    if (text) { a.el = 'C'; a.label = text }
  }
  // Read left to right, with CoA at the end.
  const coa = part.atoms.find(a => a.label && a.label === stands.U)
  if (coa && coa.x < 0) mirror(part)
  return part
}

export const FORMS = { hw: 'Haworth', fi: 'Fischer', nu: 'Textbook', sk: 'Skeletal' }
export function build(entry, form) {
  if (form === 'fi') return fischer(entry.fi)
  if (form === 'hw') return haworth(entry.hw)
  if (form === 'nu') return nucleotide(entry.nu)
  return skeletal(entry.sk, entry.stands)
}
/** The form a biochemistry textbook would use. */
export const bookForm = e => ['hw', 'nu', 'fi', 'sk'].find(f => e[f])
