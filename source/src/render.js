// Turns a drawing into SVG. The same code draws the screen, the thumbnails and the exported image.
import { parse, set, svg, shorthand, num } from './text.js'
import { L, byId, neighbours, hydrogens, ringOf } from './chem.js'

export const STYLE = { colour: true, methyl: false, size: 16.5, line: 1.7 }
export const ELEMENT_COLOUR = { O: '#c81e1e', N: '#1d4ed8', P: '#c2570c', S: '#a16207', F: '#15803d', Cl: '#15803d', Br: '#9a3412', I: '#7e22ce', Fe: '#b45309', Mg: '#15803d', Zn: '#475569', Cu: '#b45309' }
const INK = '#111827', CAP = 0.7

const box = (x0, y0, x1, y1) => ({ x0, y0, x1, y1 })
export const join = boxes => boxes.length ? box(Math.min(...boxes.map(b => b.x0)), Math.min(...boxes.map(b => b.y0)), Math.max(...boxes.map(b => b.x1)), Math.max(...boxes.map(b => b.y1))) : null
const pad = (b, p) => box(b.x0 - p, b.y0 - p, b.x1 + p, b.y1 + p)
const inside = (b, x, y) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1

// ---------- atom labels

const FLIPPED = { CH2OH: ['HO', '*C', 'H_2'], 'CH2OPO3^2-': ['^{2−}', 'O_3', 'P', 'O', '*C', 'H_2'], CH3: ['H_3', '*C'] }

function pieces(label) {
  const t = label.replace(/−/g, '-').match(/CoA|\^\{?\d*[+-]\}?|[A-Z][a-z]*\d*|[+-]$|.[′']?/g) ?? []
  return t.map(p => {
    if (/^\^/.test(p)) return '^{' + p.replace(/[\^{}]/g, '') + '}'
    if (/^[+-]$/.test(p) && p === t[t.length - 1] && t.length > 1) return '^' + p
    return p.replace(/^([A-Za-z]+)(\d+)$/, '$1_{$2}')
  })
}

/** Letters, boxes and svg for an atom, or null when it is a plain corner. */
export function atomLabel(a, links, at, style) {
  const h = hydrogens(a, links), size = style.size, q = a.q ?? 0
  const charge = q ? '^{' + (Math.abs(q) > 1 ? Math.abs(q) : '') + (q > 0 ? '+' : '−') + '}' : ''
  if (!a.label && a.el === 'C' && !a.show && !q && !a.rad && links.length && !(links.length === 1 && style.methyl)) return null
  const dirs = links.map(n => { const o = at.get(n.id), d = Math.hypot(o.x - a.x, o.y - a.y) || 1; return [(o.x - a.x) / d, (o.y - a.y) / d] })
  const sx = dirs.reduce((s, d) => s + d[0], 0), sy = dirs.reduce((s, d) => s + d[1], 0)
  const east = dirs.some(d => d[0] > 0.7), west = dirs.some(d => d[0] < -0.7)
  let list, anchor = 0, stack = null
  if (a.label) {
    list = pieces(a.label)
    const upright = dirs.length && Math.abs(sx) < 0.3
    const left = a.flip ?? sx > 0.3
    if (left && upright && FLIPPED[a.label]) { list = FLIPPED[a.label].map((p, i) => p[0] === '*' ? (anchor = i, p.slice(1)) : p) }
    else if (left) { list = pieces(a.label).reverse(); anchor = list.length - 1 }
  } else {
    const hs = h ? 'H' + (h > 1 ? '_' + h : '') : ''
    if (!links.length && hs && ['O', 'S', 'F', 'Cl', 'Br', 'I'].includes(a.el) && !q) { list = [hs, a.el]; anchor = 1 }
    else if (hs && east && west) { list = [a.el, charge].filter(Boolean); stack = { text: hs, up: sy > 0 } }
    else if (hs && (a.flip ?? sx > 0.3)) { list = [charge, hs, a.el].filter(Boolean); anchor = list.length - 1 }
    else list = [a.el, hs, charge].filter(Boolean)
  }
  const runs = list.map(p => parse(p, { bold: a.b }))
  const line = set(runs.flat(), size)
  // Which letters belong to which piece, so bonds can stop short of each one.
  let gi = 0
  const parts = runs.map(r => { const n = r.reduce((s, x) => s + [...x.t].length, 0), g = line.glyphs.slice(gi, gi + n); gi += n; return g })
  const first = parts[anchor][0]
  const ox = a.x - (first.x + first.w / 2), oy = a.y + size * CAP / 2
  const colour = a.c ?? (style.colour && !a.label ? ELEMENT_COLOUR[a.el] : null) ?? INK
  const boxOf = (gs, y) => gs.map(g => { const f = g.k * 1000; return box(ox + g.x, y + g.dy - f * 0.74, ox + g.x + g.w, y + g.dy + f * 0.03) })
  const boxes = boxOf(line.glyphs, oy)
  let out = svg(line, ox, oy, colour)
  if (stack) {
    const s = set(parse(stack.text), size), y = stack.up ? oy - size * 0.86 : oy + size * 0.9, x = a.x - s.glyphs[0].w / 2
    out += svg(s, x, y, colour)
    for (const g of s.glyphs) { const f = g.k * 1000; boxes.push(box(x + g.x, y + g.dy - f * 0.74, x + g.x + g.w, y + g.dy)) }
  }
  return { svg: out, boxes, colour }
}

function dots(a, links, at, label, style) {
  const n = (a.lp ?? 0), out = [], used = links.map(k => Math.atan2(at.get(k.id).y - a.y, at.get(k.id).x - a.x))
  const own = label ? pad(box(a.x - style.size * 0.38, a.y - style.size * 0.36, a.x + style.size * 0.38, a.y + style.size * 0.36), 0) : null
  const others = label ? label.boxes.filter(b => !inside(b, a.x, a.y)) : []
  let svgOut = ''
  const boxes = []
  for (let k = 0; k < n + (a.rad ? 1 : 0); k++) {
    let best = null
    for (let i = 0; i < 24; i++) {
      const t = i * Math.PI / 12, reach = own ? Math.min(Math.abs((own.x1 - a.x + 3.4) / (Math.cos(t) || 1e-9)), Math.abs((own.y1 - a.y + 3.4) / (Math.sin(t) || 1e-9))) : 7
      const x = a.x + Math.cos(t) * reach, y = a.y + Math.sin(t) * reach
      const gap = Math.min(3, ...used.concat(out.map(o => o.t)).map(u => Math.abs(Math.atan2(Math.sin(t - u), Math.cos(t - u)))))
      const score = gap - (others.some(b => inside(pad(b, 3), x, y)) ? 5 : 0) + (i % 6 === 0 ? 0.12 : 0)
      if (!best || score > best.score + 1e-6) best = { score, t, x, y }
    }
    out.push(best)
    const px = -Math.sin(best.t) * 2.9, py = Math.cos(best.t) * 2.9
    for (const s of k < n ? [-1, 1] : [0]) svgOut += `<circle cx="${num(best.x + px * s)}" cy="${num(best.y + py * s)}" r="1.45" fill="${a.c ?? INK}"/>`
    boxes.push(box(best.x - 4, best.y - 4, best.x + 4, best.y + 4))
  }
  return { svg: svgOut, boxes }
}

// ---------- bonds

/** Move from (x, y) toward (tx, ty) until clear of the label boxes. */
function clear(x, y, tx, ty, boxes) {
  if (!boxes) return [x, y]
  const d = Math.hypot(tx - x, ty - y) || 1, ux = (tx - x) / d, uy = (ty - y) / d
  let last = 0
  for (let s = 0; s < d * 0.8; s += 0.5) if (boxes.some(b => inside(pad(b, 1.9), x + ux * s, y + uy * s))) last = s + 0.5
  return [x + ux * last, y + uy * last]
}

const line = (x1, y1, x2, y2, c, w, extra = '') => `<path d="M${num(x1)} ${num(y1)}L${num(x2)} ${num(y2)}" stroke="${c}" stroke-width="${num(w)}" stroke-linecap="round" fill="none"${extra}/>`

function drawBond(b, a1, a2, l1, l2, nb, at, style) {
  const c = b.c ?? INK, w = style.line
  const ends = (ox = 0, oy = 0) => {
    const p = clear(a1.x + ox, a1.y + oy, a2.x + ox, a2.y + oy, l1?.boxes), q = clear(a2.x + ox, a2.y + oy, a1.x + ox, a1.y + oy, l2?.boxes)
    return [...p, ...q]
  }
  const [x1, y1, x2, y2] = ends(), d = Math.hypot(a2.x - a1.x, a2.y - a1.y) || 1
  const ux = (a2.x - a1.x) / d, uy = (a2.y - a1.y) / d, nx = -uy, ny = ux
  if (b.order === 1) {
    const wide = 3
    if (b.style === 'wedge' || b.style === 'front') return `<path d="M${num(x1 + nx * w / 2)} ${num(y1 + ny * w / 2)}L${num(x2 + nx * wide)} ${num(y2 + ny * wide)}L${num(x2 - nx * wide)} ${num(y2 - ny * wide)}L${num(x1 - nx * w / 2)} ${num(y1 - ny * w / 2)}Z" fill="${c}" stroke="${c}" stroke-width=".4" stroke-linejoin="round"/>`
    if (b.style === 'hash') {
      const len = Math.hypot(x2 - x1, y2 - y1), n = Math.max(4, Math.round(len / 3.5))
      let out = ''
      for (let i = 0; i <= n; i++) { const t = i / n, h = 0.6 + (wide + 0.2) * t, x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t; out += `M${num(x + nx * h)} ${num(y + ny * h)}L${num(x - nx * h)} ${num(y - ny * h)}` }
      return `<path d="${out}" stroke="${c}" stroke-width="${num(w * 0.85)}" fill="none"/>`
    }
    if (b.style === 'bold') return line(x1, y1, x2, y2, c, 6)
    if (b.style === 'dash') return line(x1, y1, x2, y2, c, w, ' stroke-dasharray="1.5 4.2"')
    if (b.style === 'wavy') {
      const len = Math.hypot(x2 - x1, y2 - y1), n = Math.max(3, Math.round(len / 5))
      let out = `M${num(x1)} ${num(y1)}`
      for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1, m = (i + 0.5) / n, e = (i + 1) / n; out += `Q${num(x1 + (x2 - x1) * m + nx * 4 * s)} ${num(y1 + (y2 - y1) * m + ny * 4 * s)} ${num(x1 + (x2 - x1) * e)} ${num(y1 + (y2 - y1) * e)}` }
      return `<path d="${out}" stroke="${c}" stroke-width="${num(w)}" fill="none"/>`
    }
    return line(x1, y1, x2, y2, c, w)
  }
  const gap = L * 0.17
  if (b.order === 3) return line(x1, y1, x2, y2, c, w) + [1, -1].map(s => { const e = ends(nx * gap * s * 0.85, ny * gap * s * 0.85); return line(...e, c, w) }).join('')
  // Double: which side the second line goes.
  let side = b.side ?? 0
  const o1 = nb.get(b.a).filter(n => n.bond !== b), o2 = nb.get(b.b).filter(n => n.bond !== b)
  if (!side) {
    const ring = ringOf(nb, b)
    if (ring && ring.length < 9) {
      let s = 0
      for (const id of ring) s += (at.get(id).x - a1.x) * nx + (at.get(id).y - a1.y) * ny
      side = s > 0 ? 1 : 2
    } else if (!o1.length || !o2.length) side = 3
    else {
      const tilt = [...o1, ...o2].reduce((s, n) => s + Math.sign(Math.round(((at.get(n.id).x - a1.x) * nx + (at.get(n.id).y - a1.y) * ny))), 0)
      side = tilt > 0 ? 1 : tilt < 0 ? 2 : (l1 && l2 ? 3 : 1)
    }
  }
  if (side === 3) return [1, -1].map(s => line(...ends(nx * gap * s / 2, ny * gap * s / 2), c, w)).join('')
  const s = side === 1 ? 1 : -1
  const e = ends(nx * gap * s, ny * gap * s)
  // Pull the inner line in where the chain or ring turns toward it.
  const cut = (links, from) => links.some(n => { const p = at.get(n.id); return ((p.x - from.x) * nx + (p.y - from.y) * ny) * s > 2 }) ? gap * 0.65 : 0
  if (!l1) { const k = cut(o1, a1); e[0] += ux * k; e[1] += uy * k }
  if (!l2) { const k = cut(o2, a2); e[2] -= ux * k; e[3] -= uy * k }
  return line(x1, y1, x2, y2, c, w) + line(...e, c, w)
}

// ---------- text blocks

/** Lines of text. y is the top; x is the left, middle or right by `align`. */
export function block(text, { x, y, size = 15, align = 'middle', bold, italic, colour = INK, lead = 1.25, plain }) {
  const lines = String(text).split('\n').map(t => set(parse(plain ? t : shorthand(t), { bold, italic }), size))
  const width = Math.max(0, ...lines.map(l => l.width)), height = size * (CAP + 0.12) + (lines.length - 1) * size * lead
  const left = align === 'middle' ? x - width / 2 : align === 'end' ? x - width : x
  let out = ''
  lines.forEach((l, i) => { out += svg(l, align === 'middle' ? x - l.width / 2 : align === 'end' ? x - l.width : x, y + size * CAP + i * size * lead, colour) })
  return { svg: out, box: box(left, y, left + width, y + height), width, height }
}

// ---------- arrows

/** Point and direction along an arrow; `bend` is how far the middle bows, as a share of its length. */
export function curve(r) {
  const dx = r.x2 - r.x1, dy = r.y2 - r.y1, d = Math.hypot(dx, dy) || 1, bend = r.bend ?? 0
  const nx = dy / d, ny = -dx / d
  if (Math.abs(bend) < 0.01) return { len: d, at: t => ({ x: r.x1 + dx * t, y: r.y1 + dy * t, tx: dx / d, ty: dy / d }) }
  // An arc of a circle through both ends.
  const h = bend * d, R = (d * d / 4 + h * h) / (2 * h), cx = r.x1 + dx / 2 + nx * (h - R), cy = r.y1 + dy / 2 + ny * (h - R)
  const a0 = Math.atan2(r.y1 - cy, r.x1 - cx), half = 2 * Math.atan(2 * h / d), sweep = half * 2
  return { len: Math.abs(R * sweep), R: Math.abs(R), sweep, at: t => { const a = a0 + sweep * t, s = Math.sign(sweep); return { x: cx + Math.abs(R) * Math.cos(a), y: cy + Math.abs(R) * Math.sin(a), tx: -Math.sin(a) * s, ty: Math.cos(a) * s } } }
}

function stroke(c, t0, t1, shift, colour, w, extra = '') {
  const p = c.at(t0), q = c.at(t1), n = v => [v.x + v.ty * shift, v.y - v.tx * shift]
  const [x1, y1] = n(p), [x2, y2] = n(q)
  if (!c.R) return `<path d="M${num(x1)} ${num(y1)}L${num(x2)} ${num(y2)}" stroke="${colour}" stroke-width="${num(w)}" fill="none"${extra}/>`
  const R = c.R + shift * Math.sign(c.sweep)
  return `<path d="M${num(x1)} ${num(y1)}A${num(R)} ${num(R)} 0 ${Math.abs(c.sweep * (t1 - t0)) > Math.PI ? 1 : 0} ${c.sweep * (t1 - t0) > 0 ? 1 : 0} ${num(x2)} ${num(y2)}" stroke="${colour}" stroke-width="${num(w)}" fill="none"${extra}/>`
}

/** Arrowhead with its tip at p, pointing along (tx, ty). side: 0 both barbs, 1 or -1 one of them. */
function head(x, y, tx, ty, colour, size = 9, side = 0) {
  const nx = ty, ny = -tx, w = size * 0.42, b = (f, s) => `${num(x - tx * size * f + nx * w * s)} ${num(y - ty * size * f + ny * w * s)}`
  const tip = `${num(x)} ${num(y)}`, notch = b(0.78, 0)
  return `<path d="M${tip}L${side < 0 ? notch : b(1, 1)}L${notch}L${side > 0 ? notch : b(1, -1)}Z" fill="${colour}"/>`
}

const list = s => String(s ?? '').trim()

/** Where an arrow's writing goes. Side +1 is above a left-to-right arrow; cofactors go on `side`, the enzyme opposite. */
export function arrowParts(r) {
  const c = curve(r), m = c.at(0.5), side = r.swap ? -1 : 1, size = r.size ?? 14
  const nx = m.ty * side, ny = -m.tx * side
  const inn = list(r.in), out = list(r.out), hasSide = inn || out
  const parts = [], arcs = []
  const onLine = Array.from({ length: 41 }, (_, i) => c.at(i / 40)), lineRoom = r.kind === 'equilibrium' ? 6 : 4
  const crosses = (b, p = lineRoom) => onLine.some(q => inside(pad(b, p), q.x, q.y))
  const meets = (b, o, p = 4) => b.x0 < o.x1 + p && b.x1 > o.x0 - p && b.y0 < o.y1 + p && b.y1 > o.y0 - p
  /** Slide a box in steps along (dx, dy) until nothing is in its way; returns how far. */
  const slide = (b, dx, dy, blocked) => {
    for (let s = 0; s < 160; s += 2) if (!blocked({ x0: b.x0 + dx * s, x1: b.x1 + dx * s, y0: b.y0 + dy * s, y1: b.y1 + dy * s })) return s
    return 0
  }
  const place = (text, px, py, dx, dy, along, opts = {}) => {
    const align = dx > 0.45 ? 'start' : dx < -0.45 ? 'end' : 'middle'
    const probe = block(text, { x: 0, y: 0, size, align, ...opts })
    const y = py - probe.height / 2 + dy * probe.height / 2
    const first = block(text, { x: px, y, size, align, ...opts }).box
    // Off the arrow first, then along it, away from the other cofactor.
    const s1 = slide(first, dx, dy, b => crosses(b)), at = { x0: first.x0 + dx * s1, x1: first.x1 + dx * s1, y0: first.y0 + dy * s1, y1: first.y1 + dy * s1 }
    const s2 = slide(at, m.tx * along, m.ty * along, b => crosses(b) || parts.some(o => meets(b, o.box)))
    return block(text, { x: px + dx * s1 + m.tx * along * s2, y: y + dy * s1 + m.ty * along * s2, size, align, ...opts })
  }
  let arcReach = 0
  if (hasSide) {
    const flat = Math.abs(m.tx) > 0.7, depth = Math.min(20, Math.max(14, c.len * 0.2))
    const w = t => t ? block(t, { x: 0, y: 0, size }).width : 0
    const h = t => t ? block(t, { x: 0, y: 0, size }).height : 0
    const need = inn && out ? (flat ? (w(inn) + w(out)) / 4 + 6 : (h(inn) + h(out)) / 4 + 5) : 16
    const half = Math.max(16, need)
    arcReach = depth
    const A = [m.x - m.tx * half + nx * depth, m.y - m.ty * half + ny * depth], B = [m.x + m.tx * half + nx * depth, m.y + m.ty * half + ny * depth]
    arcs.push({ A, B, k: depth * 4 / 3, inn, out, nx, ny, m })
    if (inn) parts.push({ kind: 'in', ...place(inn, A[0] + nx * 4, A[1] + ny * 4, nx, ny, -1, { colour: r.c2 }) })
    if (out) parts.push({ kind: 'out', ...place(out, B[0] + nx * 5, B[1] + ny * 5, nx, ny, 1, { colour: r.c2 }) })
  }
  const gap = r.kind === 'equilibrium' ? 9 : 7
  // Enzyme and regulators, on the other side.
  const other = []
  if (list(r.label)) other.push({ text: list(r.label), colour: r.lc, italic: r.li })
  for (const t of list(r.plus).split('\n').filter(Boolean)) other.push({ text: t, sign: '+', colour: '#15803d' })
  for (const t of list(r.minus).split('\n').filter(Boolean)) other.push({ text: t, sign: '−', colour: '#c81e1e' })
  if (list(r.note)) other.push({ text: list(r.note), colour: '#4b5563', small: true })
  if (other.length) {
    const dx = -nx, dy = -ny, align = dx > 0.45 ? 'start' : dx < -0.45 ? 'end' : 'middle', mark = size * 0.95
    const built = other.map(o => {
      const s = o.small ? size * 0.88 : size
      return { ...o, s, b: block(o.text, { x: 0, y: 0, size: s, align: 'start', italic: o.italic, colour: o.colour }) }
    })
    const height = built.reduce((s, o) => s + o.b.height + 4, -4)
    // A curved arrow bows toward its label on one side; clear the bow.
    const wide = Math.max(...built.map(o => o.b.width + (o.sign ? mark + 3 : 0)))
    const left0 = m.x + dx * gap - (align === 'end' ? wide : align === 'middle' ? wide / 2 : 0), top0 = m.y + dy * gap - height / 2 + dy * height / 2
    const off = slide({ x0: left0, x1: left0 + wide, y0: top0, y1: top0 + height }, dx, dy, b => crosses(b, lineRoom - 1))
    const px = m.x + dx * (gap + off), py = m.y + dy * (gap + off)
    let y = py - height / 2 + dy * height / 2
    for (const o of built) {
      const w = o.b.width + (o.sign ? mark + 3 : 0)
      const left = align === 'start' ? px : align === 'end' ? px - w : px - w / 2
      const b = block(o.text, { x: left + (o.sign ? mark + 3 : 0) + (align === 'end' ? o.b.width : align === 'middle' ? o.b.width / 2 : 0), y, size: o.s, align, italic: o.italic, colour: o.colour })
      let s = b.svg, bb = b.box
      if (o.sign) {
        const cx = left + mark / 2, cy = y + size * CAP / 2, q = mark * 0.26
        s += `<circle cx="${num(cx)}" cy="${num(cy)}" r="${num(mark / 2)}" fill="${o.colour}"/><path d="M${num(cx - q)} ${num(cy)}H${num(cx + q)}${o.sign === '+' ? `M${num(cx)} ${num(cy - q)}V${num(cy + q)}` : ''}" stroke="#fff" stroke-width="1.6"/>`
        bb = join([bb, box(left, cy - mark / 2, left + mark, cy + mark / 2)])
      }
      parts.push({ kind: o.sign ? 'reg' : 'label', svg: s, box: bb })
      y += o.b.height + 4
    }
  }
  return { c, m, parts, arcs, arcReach }
}

function drawArrow(r) {
  const { c, parts, arcs } = arrowParts(r), colour = r.c ?? INK, w = r.w ?? 1.9
  const kind = r.kind ?? 'arrow', h = 10, back = Math.min(0.4, h * 0.7 / c.len), e = c.at(1), s = c.at(0)
  let out = ''
  const dashed = r.dash ? ' stroke-dasharray="6 5"' : ''
  if (kind === 'equilibrium') {
    const g = 2.6, t1 = c.at(1), t0 = c.at(0)
    out += stroke(c, 0, 1 - back / 2, g, colour, w * 0.85) + head(t1.x + t1.ty * g, t1.y - t1.tx * g, t1.tx, t1.ty, colour, h, 1)
    out += stroke(c, 1, back / 2, -g, colour, w * 0.85) + head(t0.x - t0.ty * g, t0.y + t0.tx * g, -t0.tx, -t0.ty, colour, h, 1)
  } else if (kind === 'line') out += stroke(c, 0, 1, 0, colour, w, dashed)
  else if (kind === 'inhibit') out += stroke(c, 0, 1, 0, colour, w, dashed) + line(e.x + e.ty * 7, e.y - e.tx * 7, e.x - e.ty * 7, e.y + e.tx * 7, colour, w * 1.3)
  else {
    const two = kind === 'both', fish = kind === 'half' ? ((r.bend ?? 0) >= 0 ? 1 : -1) : 0
    // On a tight curve the head follows the chord it covers, so it does not look twisted.
    const aim = (tip, from) => { const d = Math.hypot(tip.x - from.x, tip.y - from.y) || 1; return [(tip.x - from.x) / d, (tip.y - from.y) / d] }
    out += stroke(c, two ? back : 0, 1 - back, 0, colour, w, dashed) + head(e.x, e.y, ...aim(e, c.at(1 - back)), colour, h, fish)
    if (two) out += head(s.x, s.y, ...aim(s, c.at(back)), colour, h)
  }
  for (const { A, B, k, inn, out: o, nx, ny, m } of arcs) {
    const c1 = [A[0] - nx * k, A[1] - ny * k], c2 = [B[0] - nx * k, B[1] - ny * k], mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]
    const p01 = mid(A, c1), p12 = mid(c1, c2), p23 = mid(c2, B), l = mid(p01, p12), r2 = mid(p12, p23), f = p => `${num(p[0])} ${num(p[1])}`
    let d = ''
    const tip = B, stop = [B[0] - nx * 5, B[1] - ny * 5]
    if (inn) d += `M${f(A)}C${f(p01)} ${f(l)} ${f([m.x, m.y])}`
    if (o) d += `M${f([m.x, m.y])}C${f(r2)} ${f(p23)} ${f(stop)}`
    out += `<path d="${d}" stroke="${r.c2 ?? colour}" stroke-width="1.5" fill="none"/>`
    if (o) { const v = [tip[0] - p23[0], tip[1] - p23[1]], q = Math.hypot(...v) || 1; out += head(tip[0], tip[1], v[0] / q, v[1] / q, r.c2 ?? colour, 8) }
  }
  const pts = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1].map(t => c.at(t))
  const own = pad(join(pts.map(p => box(p.x, p.y, p.x, p.y))), 5)
  const arcBoxes = arcs.map(({ A, B }) => join([box(...A, ...A), box(...B, ...B)]))
  return { svg: out + parts.map(p => p.svg).join(''), box: join([own, ...arcBoxes, ...parts.map(p => p.box)]), parts, line: own }
}

// ---------- shapes

function drawShape(s) {
  const { x, y, w, h } = s, c = s.c ?? '#64748b', fill = s.fill ?? 'none', dash = s.dash ? ' stroke-dasharray="7 5"' : ''
  const sw = s.stroke === false ? 0 : s.w2 ?? 1.6, paint = `fill="${fill}" stroke="${sw ? c : 'none'}" stroke-width="${sw}"${dash}`
  let out = '', text
  if (s.kind === 'ellipse') out = `<ellipse cx="${num(x + w / 2)}" cy="${num(y + h / 2)}" rx="${num(w / 2)}" ry="${num(h / 2)}" ${paint}/>`
  else if (s.kind === 'bracket') out = `<path d="M${num(x + 7)} ${num(y)}H${num(x)}V${num(y + h)}H${num(x + 7)}M${num(x + w - 7)} ${num(y)}H${num(x + w)}V${num(y + h)}H${num(x + w - 7)}" fill="none" stroke="${s.c ?? INK}" stroke-width="1.8"/>`
  else if (s.kind === 'membrane') {
    const long = w >= h, len = long ? w : h, thick = long ? h : w, n = Math.max(2, Math.round(len / 11)), r = Math.min(5, len / n / 2 - 0.3), tail = thick / 2 - r * 2 - 1.5
    let tails = '', heads = ''
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) * len / n
      for (const near of [true, false]) {
        const v = near ? r : thick - r, to = near ? r * 2 + tail : thick - r * 2 - tail
        const P = (a, b) => long ? `${num(x + a)} ${num(y + b)}` : `${num(x + b)} ${num(y + a)}`
        tails += `M${P(u - 1.8, v)}L${P(u - 1.8, to)}M${P(u + 1.8, v)}L${P(u + 1.8, to)}`
        const [cx, cy] = P(u, v).split(' ')
        heads += `<circle cx="${cx}" cy="${cy}" r="${num(r)}"/>`
      }
    }
    out = `<path d="${tails}" stroke="${s.c ?? '#b08d57'}" stroke-width="1.1" fill="none"/><g fill="${s.fill ?? '#e8c98f'}" stroke="${s.c ?? '#b08d57'}" stroke-width="1">${heads}</g>`
  } else out = `<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" rx="${s.kind === 'round' ? num(Math.min(14, w / 4, h / 4)) : 0}" ${paint}/>`
  let bb = pad(box(x, y, x + w, y + h), sw / 2)
  if (list(s.text)) {
    const size = s.size ?? 15, probe = block(s.text, { x: 0, y: 0, size, bold: s.b })
    const corner = s.at === 'corner'
    if (s.kind === 'bracket') text = block(s.text, { x: x + w + 5, y: y + h - size * 0.5, size: size * 0.9, align: 'start' })
    else if (corner) text = block(s.text, { x: x + 11, y: y + 10, size, align: 'start', bold: s.b, colour: s.tc ?? INK })
    else if (s.kind === 'membrane') text = block(s.text, { x: x + w / 2, y: y + h + 7, size, bold: s.b, colour: s.tc ?? INK })
    else text = block(s.text, { x: x + w / 2, y: y + h / 2 - probe.height / 2, size, bold: s.b, colour: s.tc ?? INK })
    out += text.svg; bb = join([bb, text.box])
  }
  return { svg: out, box: bb }
}

// ---------- the whole drawing

/**
 * Draws a document. Returns the SVG body, its bounds, and the box of every object by id.
 * `problems` lists atoms with more bonds than they can have.
 */
export function render(doc) {
  const style = { ...STYLE, ...doc.style }, at = byId(doc.atoms), nb = neighbours(doc)
  const boxes = new Map(), labels = new Map(), problems = [], parts = new Map()
  let shapes = '', glow = '', bonds = '', atoms = '', arrows = '', texts = ''
  for (const s of doc.shapes) { const r = drawShape(s); shapes += r.svg; boxes.set(s.id, r.box) }
  for (const a of doc.atoms) {
    const links = nb.get(a.id), l = atomLabel(a, links, at, style), d = a.lp || a.rad ? dots(a, links, at, l, style) : null
    if (l) labels.set(a.id, l)
    if (hydrogens(a, links) === null) problems.push(a.id)
    atoms += (l?.svg ?? '') + (d?.svg ?? '')
    boxes.set(a.id, join([...(l?.boxes ?? [box(a.x - 1.5, a.y - 1.5, a.x + 1.5, a.y + 1.5)]), ...(d?.boxes ?? [])]))
    if (a.hl) glow += (l?.boxes ?? []).map(b => { const p = pad(b, 4); return `<rect x="${num(p.x0)}" y="${num(p.y0)}" width="${num(p.x1 - p.x0)}" height="${num(p.y1 - p.y0)}" rx="6" fill="${a.hl}"/>` }).join('') + `<circle cx="${num(a.x)}" cy="${num(a.y)}" r="11" fill="${a.hl}"/>`
    if (a.hl) boxes.set(a.id, join([boxes.get(a.id), box(a.x - 11, a.y - 11, a.x + 11, a.y + 11)]))
  }
  for (const b of doc.bonds) {
    const a1 = at.get(b.a), a2 = at.get(b.b)
    if (!a1 || !a2) continue
    if (b.hl || (a1.hl && a1.hl === a2.hl)) glow += line(a1.x, a1.y, a2.x, a2.y, b.hl ?? a1.hl, 20)
    bonds += drawBond(b, a1, a2, labels.get(b.a), labels.get(b.b), nb, at, style)
  }
  for (const r of doc.arrows) { const d = drawArrow(r); arrows += d.svg; boxes.set(r.id, d.box); parts.set(r.id, d) }
  for (const t of doc.texts) {
    const r = block(t.text || ' ', { x: t.x, y: t.y, size: t.size ?? 16, align: t.align ?? 'middle', bold: t.b, italic: t.i, colour: t.c ?? INK })
    texts += r.svg; boxes.set(t.id, r.box)
  }
  return { svg: shapes + glow + bonds + atoms + arrows + texts, box: join([...boxes.values()]), boxes, problems, parts }
}

/** Box around some objects, from a finished render. */
export const boundsOf = (r, ids) => join([...ids].map(id => r.boxes.get(id)).filter(Boolean))

export function toSvg(doc, { margin = 14, background, source, title } = {}) {
  const r = render(doc), b = r.box ?? box(0, 0, 100, 60)
  const w = Math.ceil(b.x1 - b.x0 + margin * 2), h = Math.ceil(b.y1 - b.y0 + margin * 2), x = Math.floor(b.x0 - margin), y = Math.floor(b.y0 - margin)
  const e = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])
  return { width: w, height: h, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}">${title ? `<title>${e(title)}</title>` : ''}${source ? `<metadata id="molecule-drawer">${e(source)}</metadata>` : ''}${background ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${background}"/>` : ''}${r.svg}</svg>` }
}
