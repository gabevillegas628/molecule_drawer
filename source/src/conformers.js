// Chair and boat rings, drawn as in textbooks, with the real tetrahedral directions kept beside the drawing.
// A ring atom remembers which template it came from (`conf`) and its place in it (`k`), so the
// drawing keeps its meaning in space. Place 0 is a sugar's C1 and place 5 its ring oxygen.

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = a => { const d = Math.hypot(...a); return a.map(v => v / d) }
const sum = (a, b, k = 1) => a.map((v, i) => v + b[i] * k)

/** Directions in space at each place: the two ring neighbours, and the bonds above and below. */
function space(right, left) {
  const X = 0.765, Y = 1.25, E = 1.275, H = 0.72
  // x to the right, y away from the reader, z up; the ends of the ring are raised or lowered.
  const at = [[E, 0, right * H], [X, -Y, 0], [-X, -Y, 0], [-E, 0, left * H], [-X, Y, 0], [X, Y, 0]]
  // As the reader sees it: x right, y up, z toward the reader.
  const view = ([x, y, z]) => [x, z, -y]
  return at.map((p, k) => {
    const next = unit(sum(at[(k + 1) % 6], p, -1)), last = unit(sum(at[(k + 5) % 6], p, -1))
    const out = unit(sum(next, last)).map(v => -v), n = unit(cross(next, last))
    const [up, down] = [1, -1].map(s => sum(out.map(v => v * 0.577), n, s * 0.816)).sort((a, b) => b[2] - a[2])
    return { next: view(next), last: view(last), up: view(up), down: view(down) }
  })
}

/**
 * How each ring is drawn, place by place: where the atom is, then where the bonds above and below
 * end, counted from it. These are set by hand, as in textbooks, so that writing stays clear of its
 * neighbours. "left" makes the writing run leftward; `far` is where a long group such as CH2OH goes.
 */
const LOOK = {
  chair: [
    [66, 17, [26, -6], [0, 27]], [26, 3, [0, -36], [16, 21, 'left']], [-40, 17, [-25, -9, 'left'], [0, 27, 'left']],
    [-66, -17, [0, -27, 'left'], [-26, 6, 'left']], [-26, -3, [-14, -28], [0, 38]], [40, -17, [0, -27], [25, 9]],
  ],
  flipped: [
    [66, -17, [0, -27], [26, 6]], [40, 17, [25, -9], [0, 27]], [-26, 3, [0, -36], [-16, 21]],
    [-66, 17, [-26, -6, 'left'], [0, 27, 'left']], [-40, -17, [0, -27], [-25, 9, 'left']], [26, -3, [14, -28], [0, 38]],
  ],
  boat: [
    [72, -16, [-6, -27], [27, -3]], [28, 20, [27, 3], [6, 27, 'left']], [-32, 20, [-26, -4, 'left'], [-6, 27, 'left']],
    [-66, -16, [6, -27, 'left'], [-27, -3, 'left']], [-20, 0, [-12, -32], [-4, 38]], [40, 0, [8, -30], [12, 36]],
  ],
}
const FAR = { chair: { '4up': [-17, -44] }, flipped: { '4up': [0, -40] }, boat: {} }

const make = (conf, right, left) => space(right, left).map((real, k) => {
  const [x, y, up, down] = LOOK[conf][k], axial = conf === 'boat' ? null : Math.abs(up[0]) < 1 && up[1] < 0 && (k % 2 === 1) === (conf === 'chair') ? 'up' : 'down'
  const slot = ([dx, dy, left], name) => ({ dx, dy, flip: left === 'left', real: real[name], far: FAR[conf][k + name] })
  return { x, y, next: real.next, last: real.last, up: slot(up, 'up'), down: slot(down, 'down'), axial }
})
export const CONFORMERS = { chair: make('chair', -1, 1), flipped: make('flipped', 1, -1), boat: make('boat', 1, 1) }

/** An empty ring: cyclohexane, or a pyranose when `sugar` is set. */
export function conformer(conf, sugar) {
  const atoms = CONFORMERS[conf].map((p, k) => ({ id: k + 1, x: p.x, y: p.y, el: sugar && k === 5 ? 'O' : 'C', conf, k }))
  return { atoms, bonds: atoms.map((a, k) => ({ id: k + 7, a: a.id, b: atoms[(k + 1) % 6].id, order: 1 })) }
}

/** The six ring atoms in order when `id` is in an unbroken chair or boat, or null. */
export function conformerRing(at, nb, id) {
  const { conf } = at.get(id)
  if (!conf || !Object.hasOwn(CONFORMERS, conf)) return null
  const ring = []
  let a = at.get(id)
  for (let i = 0; i < 6; i++) {
    ring[a.k] = a.id
    const next = nb.get(a.id).map(n => at.get(n.id)).find(o => o.conf === conf && o.k === (a.k + 1) % 6)
    if (!next) return null
    a = next
  }
  return a.id === id && ring.length === 6 ? ring : null
}

/** Which bond at a chair or boat atom is the upper and which the lower one, by where they point. */
export function conformerSlots(at, nb, ring, id) {
  const a = at.get(id), place = CONFORMERS[a.conf][a.k]
  const links = nb.get(id).filter(n => !ring.includes(n.id))
  const fit = (n, s) => { const o = at.get(n.id), d = Math.hypot(o.x - a.x, o.y - a.y) || 1; return ((o.x - a.x) * place[s].dx + (o.y - a.y) * place[s].dy) / d / Math.hypot(place[s].dx, place[s].dy) }
  const [p, q] = links
  if (!p || links.length > 2) return {}
  if (!q) return fit(p, 'up') >= fit(p, 'down') ? { up: p } : { down: p }
  return fit(p, 'up') + fit(q, 'down') >= fit(p, 'down') + fit(q, 'up') ? { up: p, down: q } : { up: q, down: p }
}
