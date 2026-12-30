// Text set from letter outlines. Everything drawn is a path, so sizes are exact and an
// exported SVG does not depend on the fonts of whoever opens it.
import faces from './glyphs.json'

const SUB = 0.7

// Common biochemistry shorthand, typed plainly and set properly: NAD+, H2O, Pi, Ca2+ ...
const AUTO = {
  H2O: 'H_2O', CO2: 'CO_2', O2: 'O_2', H2: 'H_2', N2: 'N_2', H2O2: 'H_2O_2', 'O2-': 'O_2^−', 'NAD+': 'NAD^+', 'NADP+': 'NADP^+', FADH2: 'FADH_2',
  FMNH2: 'FMNH_2', QH2: 'QH_2', 'CoQH2': 'CoQH_2', 'NH4+': 'NH_4^+', NH3: 'NH_3', 'HCO3-': 'HCO_3^−', 'H3O+': 'H_3O^+', 'OH-': 'OH^−', 'H+': 'H^+', Pi: 'P_i', PPi: 'PP_i',
  'Ca2+': 'Ca^{2+}', 'Mg2+': 'Mg^{2+}', 'Mn2+': 'Mn^{2+}', 'Zn2+': 'Zn^{2+}', 'Fe2+': 'Fe^{2+}', 'Fe3+': 'Fe^{3+}', 'Cu+': 'Cu^+', 'Cu2+': 'Cu^{2+}',
  'Na+': 'Na^+', 'K+': 'K^+', 'Cl-': 'Cl^−', 'e-': 'e^−', 'HPO4^2-': 'HPO_4^{2−}', H2S: 'H_2S', H2CO3: 'H_2CO_3', H3PO4: 'H_3PO_4', B12: 'B_{12}', THF: 'THF',
}
const AUTO_RE = new RegExp('(^|[\\s(,/+;~])(' + Object.keys(AUTO).sort((a, b) => b.length - a.length)
  .map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')(?=$|[\\s),./:;])', 'g')

export function shorthand(s) {
  // Twice, because neighbouring words share the space between them.
  for (let i = 0; i < 2; i++) s = s.replace(AUTO_RE, (_, before, word) => before + AUTO[word])
  return s.replace(/<->|<=>/g, '↔').replace(/->/g, '→').replace(/(?<=[ΔG])°'/g, '°′')
}

const RAISED = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻', LOWERED = '₀₁₂₃₄₅₆₇₈₉₊₋', DIGITS = '0123456789+−'
const typed = s => s.replace(/[⁰¹²³⁴-⁹⁺⁻]+/g, t => '^{' + [...t].map(c => DIGITS[RAISED.indexOf(c)]).join('') + '}').replace(/[₀-₉₊₋]+/g, t => '_{' + [...t].map(c => DIGITS[LOWERED.indexOf(c)]).join('') + '}')

/** Split marked-up text into runs: _sub ^super *italic* **bold**, braces for more than one character. */
export function parse(s, { bold = false, italic = false } = {}) {
  s = typed(s)
  const runs = []
  let b = bold, i = italic, buf = ''
  const push = (t, pos = 0) => { if (t) runs.push({ t, pos, b, i }) }
  const flush = () => { push(buf); buf = '' }
  for (let p = 0; p < s.length; p++) {
    const c = s[p]
    if (c === '\\' && p + 1 < s.length) buf += s[++p]
    else if (c === '*' && s[p + 1] === '*') { flush(); b = !b; p++ }
    else if (c === '*') { flush(); i = !i }
    else if ((c === '_' || c === '^') && p + 1 < s.length && s[p + 1] !== ' ') {
      flush()
      let t
      if (s[p + 1] === '{' && s.indexOf('}', p) > 0) { const e = s.indexOf('}', p); t = s.slice(p + 2, e); p = e }
      else if (c === '^') { t = s.slice(p + 1).match(/^(\d*[+−-]|.)/)[0]; p += t.length }
      else { t = s.slice(p + 1).match(/^(\d+|.)/)[0]; p += t.length }
      push(t.replace(/-/g, c === '^' ? '−' : '-'), c === '_' ? -1 : 1)
    } else buf += c
  }
  flush()
  return runs
}

const faceOf = r => faces[(r.b ? 'b' : '') + (r.i ? 'i' : '') || 'r']

/** Lay runs out from x = 0 on a baseline at y = 0. Returns placed letters, and the total width. */
export function set(runs, size) {
  const glyphs = []
  let x = 0, lastPos = 0, beforeX = 0
  for (const r of runs) {
    const f = faceOf(r), k = size * (r.pos ? SUB : 1) / 1000
    // A superscript straight after a subscript stacks over it, as in PO4 2-.
    const stack = r.pos === 1 && lastPos === -1
    const after = x
    if (stack) x = beforeX
    else if (r.pos) beforeX = x
    const dy = r.pos < 0 ? size * 0.17 : r.pos > 0 ? -size * 0.36 : 0
    let prev = ''
    for (const ch of r.t) {
      x += (f.k[prev + ch] ?? 0) * k
      const w = f.w[ch]
      glyphs.push({ ch, x, dy, k, f, w: (w ?? 600) * k, known: w !== undefined, r })
      x += (w ?? 600) * k
      prev = ch
    }
    if (stack) x = Math.max(x, after)
    lastPos = r.pos
  }
  return { glyphs, width: x }
}

const num = v => String(Math.round(v * 100) / 100)

function outline(d, k, x, y) {
  // Outlines are absolute M L H V Q Z commands.
  return d.replace(/([MLQHVZ])([^MLQHVZ]*)/g, (_, c, args) => {
    if (c === 'Z') return 'Z'
    const v = args.match(/-?\d+/g).map(Number)
    if (c === 'H') return 'H' + num(v[0] * k + x)
    if (c === 'V') return 'V' + num(v[0] * k + y)
    return c + v.map((n, i) => num(n * k + (i % 2 ? y : x))).join(' ')
  })
}

const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

/** SVG for laid-out letters with the baseline starting at x, y. */
export function svg(line, x, y, fill) {
  let d = '', extra = ''
  for (const g of line.glyphs) {
    const path = g.f.d[g.ch]
    if (path) d += outline(path, g.k, x + g.x, y + g.dy)
    else if (!g.known) extra += `<text x="${num(x + g.x)}" y="${num(y + g.dy)}" font-family="Arial, Helvetica, sans-serif" font-size="${num(g.k * 1000)}" fill="${fill}">${esc(g.ch)}</text>`
  }
  return (d ? `<path fill="${fill}" d="${d}"/>` : '') + extra
}

export const escapeXml = esc
export { num }
