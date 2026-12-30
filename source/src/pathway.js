// Lays out a whole pathway from a few typed lines.
//
//   Glucose
//   -> Hexokinase ; ATP > ADP ; - glucose 6-phosphate
//   Glucose 6-phosphate
//   <-> Phosphoglucose isomerase
//   Fructose 6-phosphate
//
// A step line starts with -> (one way), <-> (reversible) or --> (several steps). Its parts are split
// by semicolons: the enzyme, "in > out", "+ activators", "- inhibitors", and "(a note)". A compound
// Use " / " to break a long enzyme name over two lines. {a library name or SMILES} after a compound's
// name sets its structure, and "| haworth", "| fischer" or "| skeletal" the way it is drawn. A compound
// line can hold several, joined by " + " or " <-> "; the pathway carries on from the last one.
import { find } from './library.js'
import { build, bookForm, FORMS } from './layouts.js'
import { fromSmiles } from './chem.js'
import { render, arrowParts, block, join } from './render.js'

export function read(text) {
  const nodes = [], steps = [], problems = []
  let pending = null
  for (const raw of text.split('\n')) {
    const row = raw.trim()
    if (!row || row.startsWith('#')) continue
    const m = row.match(/^(-->|<->|<=>|->|⇌|→)\s*(.*)$/)
    if (m) {
      if (!nodes.length) { problems.push('Start with a compound, then the first step.'); continue }
      if (pending) problems.push(`Two steps in a row: add the compound between them, before "${row}".`)
      pending = { kind: /<|⇌/.test(m[1]) ? 'equilibrium' : 'arrow', dash: m[1] === '-->' || undefined }
      const labels = []
      for (const part of m[2].split(';').map(s => s.trim()).filter(Boolean)) {
        if (/^\+\s/.test(part)) pending.plus = part.slice(1).trim()
        else if (/^[-−]\s/.test(part)) pending.minus = part.slice(1).trim()
        else if (/^\(.*\)$/.test(part)) pending.note = part.slice(1, -1)
        else if (/(^|\s)>(\s|$)/.test(part)) { const [i, o] = part.split(/(?:^|\s)>(?:\s|$)/); pending.in = i.trim() || undefined; pending.out = o.trim() || undefined }
        else labels.push(part)
      }
      if (labels.length) pending.label = labels.join('\n').replace(/ \/ /g, '\n')
    } else {
      if (nodes.length && !pending) pending = { kind: 'arrow' }
      if (pending) { steps.push(pending); pending = null }
      const members = [], links = []
      row.split(/\s(\+|<->|<=>|⇌)\s/).forEach((s, i) => i % 2 ? links.push(s === '+' ? '+' : 'equilibrium') : members.push(s.trim()))
      nodes.push({ members, links })
    }
  }
  // A step at the very end leads back to the start when the pathway is drawn as a cycle.
  return { nodes, steps, last: pending, problems }
}

let ids = 1
function compound(name, opts, problems) {
  const out = { atoms: [], bonds: [], arrows: [], texts: [], shapes: [] }
  const given = name.match(/^(.*?)\s*\{(.+)\}$/), shown = (given ? given[1] : name).replace(/\s*\|.*$/, '')
  const want = name.match(/\|\s*(\w+)\s*$/)?.[1]?.toLowerCase()
  let part = null
  if (opts.structures) {
    const e = find(given ? given[2] : shown)
    if (e) {
      const asked = want && Object.keys(FORMS).find(f => FORMS[f].toLowerCase().startsWith(want) && e[f])
      part = build(e, asked || (opts.form === 'sk' ? 'sk' : bookForm(e)))
    } else if (given) { try { part = fromSmiles(given[2]) } catch { problems.push(`Could not read the structure given for ${shown}.`) } }
    else problems.push(`${shown} is not in the library, so it is shown by name only.`)
  }
  if (part) {
    const map = new Map()
    for (const a of part.atoms) { map.set(a.id, ids); out.atoms.push({ ...a, id: ids++ }) }
    for (const b of part.bonds) out.bonds.push({ ...b, id: ids++, a: map.get(b.a), b: map.get(b.b) })
  }
  const box = part ? render(out).box : null
  // Long names break at a space so that a column of structures stays narrow.
  const cap = opts.names || !part ? wrap(shown, Math.max(130, box ? box.x1 - box.x0 : 0)) : ''
  if (cap) out.texts.push({ id: ids++, x: box ? (box.x0 + box.x1) / 2 : 0, y: box ? box.y1 + 11 : 0, text: cap, size: part ? 15 : 17, b: true, ...(part ? { mol: out.atoms[0].id } : {}) })
  return { doc: out, box: render(out).box }
}

function wrap(text, width) {
  const words = text.split(' '), lines = ['']
  for (const w of words) {
    const t = lines.at(-1) ? lines.at(-1) + ' ' + w : w
    if (lines.at(-1) && block(t, { x: 0, y: 0, size: 15, bold: true }).width > width) lines.push(w); else lines[lines.length - 1] = t
  }
  return lines.join('\n')
}

function shift(g, dx, dy) {
  for (const a of g.doc.atoms) { a.x += dx; a.y += dy }
  for (const t of g.doc.texts) { t.x += dx; t.y += dy }
  for (const r of g.doc.arrows) { r.x1 += dx; r.x2 += dx; r.y1 += dy; r.y2 += dy }
  g.box = { x0: g.box.x0 + dx, x1: g.box.x1 + dx, y0: g.box.y0 + dy, y1: g.box.y1 + dy }
  return g
}

const mid = b => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]

/** One stop on the pathway: its compounds side by side. `exit` is the box the next arrow leaves from. */
function stop(node, opts, problems, reversed) {
  let parts = node.members.map(m => compound(m, opts, problems)), links = node.links
  if (reversed) { parts = [...parts].reverse(); links = [...links].reverse() }
  const all = { doc: { atoms: [], bonds: [], arrows: [], texts: [], shapes: [] } }
  let x = 0
  parts.forEach((p, i) => {
    shift(p, x - p.box.x0, -mid(p.box)[1])
    x = p.box.x1
    if (i < links.length) {
      if (links[i] === '+') { all.doc.texts.push({ id: ids++, x: x + 22, y: -9, text: '+', size: 24 }); x += 44 }
      else { all.doc.arrows.push({ id: ids++, x1: x + 12, y1: 0, x2: x + 72, y2: 0, kind: 'equilibrium' }); x += 84 }
    }
  })
  for (const p of parts) for (const k of ['atoms', 'bonds', 'texts']) all.doc[k].push(...p.doc[k])
  all.box = join(parts.map(p => p.box))
  all.first = reversed ? parts.at(-1) : parts[0]
  all.exit = reversed ? parts[0] : parts.at(-1)
  all.parts = parts
  const move = shift
  all.move = (dx, dy) => { move(all, dx, dy); for (const p of parts) p.box = { x0: p.box.x0 + dx, x1: p.box.x1 + dx, y0: p.box.y0 + dy, y1: p.box.y1 + dy } }
  return all
}

/** How much room an arrow's writing needs along and across a direction. */
function room(step, horizontal) {
  const len = 90, r = { ...step, x1: 0, y1: 0, x2: horizontal ? len : 0, y2: horizontal ? 0 : len }, { parts } = arrowParts(r)
  const b = join(parts.map(p => p.box)) ?? { x0: 0, x1: 0, y0: 0, y1: 0 }
  return { along: horizontal ? b.x1 - b.x0 : b.y1 - b.y0, before: Math.max(0, -(horizontal ? b.y0 : b.x0)), after: Math.max(0, horizontal ? b.y1 : b.x1) }
}

export function layout(text, options = {}) {
  const opts = { shape: 'down', structures: true, names: true, form: 'book', perRow: 3, ...options }
  ids = 1
  const { nodes, steps, last, problems } = read(text)
  const doc = { atoms: [], bonds: [], arrows: [], texts: [], shapes: [] }
  const take = g => { for (const k of Object.keys(doc)) doc[k].push(...(g.doc[k] ?? [])) }
  if (!nodes.length) return { doc, problems }
  const arrow = (step, x1, y1, x2, y2, extra) => doc.arrows.push({ id: ids++, ...step, x1, y1, x2, y2, ...extra })
  const GAP = 12

  if (opts.shape === 'cycle' && nodes.length > 2) {
    const n = nodes.length, stops = nodes.map(d => stop(d, opts, problems))
    const w = Math.max(...stops.map(s => s.box.x1 - s.box.x0)), h = Math.max(...stops.map(s => s.box.y1 - s.box.y0))
    const angle = i => -Math.PI / 2 + i * 2 * Math.PI / n
    const labels = steps.concat(last ?? []).map(s => room(s, false))
    const across = Math.max(40, ...labels.map(l => Math.max(l.before, l.after)))
    const outside = (b, x, y) => x < b.x0 - 9 || x > b.x1 + 9 || y < b.y0 - 9 || y > b.y1 + 9
    const arcs = (rx, ry) => stops.map((a, i) => {
      const step = steps[i] ?? (i === n - 1 ? last : null) ?? { kind: 'arrow' }, b = stops[(i + 1) % n], P = t => [Math.cos(t) * rx, Math.sin(t) * ry]
      let t0 = angle(i), t1 = angle(i + 1)
      while (t0 < t1 && !outside(a.box, ...P(t0))) t0 += 0.004
      while (t1 > t0 && !outside(b.box, ...P(t1))) t1 -= 0.004
      const [x1, y1] = P(t0), [x2, y2] = P(t1), [mx, my] = P((t0 + t1) / 2), d = Math.hypot(x2 - x1, y2 - y1) || 1
      const bow = ((mx - (x1 + x2) / 2) * (y2 - y1) - (my - (y1 + y2) / 2) * (x2 - x1)) / d / d
      return { ...step, x1, y1, x2, y2, bend: Math.round(bow * 1000) / 1000 }
    })
    const apart = (p, q) => p.x1 + 4 < q.x0 || q.x1 + 4 < p.x0 || p.y1 + 4 < q.y0 || q.y1 + 4 < p.y0
    // Grow the circle until every arrow has room, and its writing touches nothing else.
    let done = null, limit = 0
    for (let R = Math.max(150, n * 30, across * 1.1 + 60); ; R += 10) {
      const rx = R + w * 0.22, ry = R
      stops.forEach((s, i) => { const [cx, cy] = mid(s.box); s.move(Math.cos(angle(i)) * rx - cx, Math.sin(angle(i)) * ry - cy) })
      const roomy = stops.every((s, i) => { const t = stops[(i + 1) % n], gx = Math.max(s.box.x0, t.box.x0) - Math.min(s.box.x1, t.box.x1), gy = Math.max(s.box.y0, t.box.y0) - Math.min(s.box.y1, t.box.y1); return Math.hypot(Math.max(0, gx), Math.max(0, gy)) > 104 })
      if (!roomy && R < 2500) continue
      limit ||= R * 1.6
      done = arcs(rx, ry)
      const writing = done.map(r => arrowParts(r).parts.map(p => p.box))
      const clash = writing.some((own, i) => own.some(b => stops.some(s => !apart(b, s.box)) || writing.some((o, j) => j > i && o.some(c => !apart(b, c)))))
      if (!clash || R > limit) break
    }
    stops.forEach(take)
    for (const r of done) doc.arrows.push({ id: ids++, ...r })
  } else if (opts.shape === 'across') {
    // Rows that wind back and forth.
    const per = Math.max(1, opts.perRow), rows = []
    nodes.forEach((d, i) => { const r = Math.floor(i / per); (rows[r] ??= []).push(stop(d, opts, problems, r % 2 === 1)) })
    const need = steps.map((s, i) => (i + 1) % per ? Math.max(74, room(s, true).along + 26) : room(s, false))
    let y = 0
    const widths = rows.map((row, r) => row.reduce((s, g, k) => s + g.box.x1 - g.box.x0 + (k ? need[r * per + k - 1] + GAP * 2 : 0), 0)), full = Math.max(...widths)
    let edge = null // where the arrow from the row above comes down
    rows.forEach((row, r) => {
      const back = r % 2 === 1, height = Math.max(...row.map(g => g.box.y1 - g.box.y0))
      // Writing on this row's arrows may stand taller than its compounds.
      const tall = Math.max(height / 2, ...row.slice(1).map((_, k) => Math.max(...Object.values((({ before, after }) => ({ before, after }))(room(steps[r * per + k], true))))))
      const cy = y + tall
      // Spread short rows only if they are full, so the turns line up.
      const spare = row.length > 1 && row.length === per ? (full - widths[r]) / (row.length - 1) : 0
      let x = back ? full : 0
      row.forEach((g, k) => {
        const w = g.box.x1 - g.box.x0
        if (k === 0 && edge !== null) { const c = mid(g.first.box)[0]; x = edge + (back ? g.box.x1 - c : g.box.x0 - c) }
        g.move(back ? x - g.box.x1 : x - g.box.x0, cy - mid(g.box)[1])
        take(g)
        if (k) { const p = row[k - 1], s = steps[r * per + k - 1]; back ? arrow(s, p.box.x0 - GAP, cy, g.box.x1 + GAP, cy, { swap: true }) : arrow(s, p.box.x1 + GAP, cy, g.box.x0 - GAP, cy) }
        x = back ? g.box.x0 - (need[r * per + k] ?? 0) - GAP * 2 - spare : g.box.x1 + (need[r * per + k] ?? 0) + GAP * 2 + spare
      })
      const end = row.at(-1), down = steps[(r + 1) * per - 1]
      y = cy + tall
      if (down && rows[r + 1]) { edge = mid(end.exit.box)[0]; const len = Math.max(74, need[(r + 1) * per - 1].along + 24); down.from = [edge, end.exit.box.y1 + GAP]; down.len = len; y = Math.max(y, end.exit.box.y1) + len + GAP * 2 }
    })
    // Turns: drawn last, once the next row's height is known.
    rows.forEach((row, r) => { const s = steps[(r + 1) * per - 1]; if (rows[r + 1] && s?.from) { const { from, len, ...step } = s, t = rows[r + 1][0].first.box; arrow(step, from[0], from[1], mid(t)[0], t.y0 - GAP, { swap: r % 2 === 0 ? undefined : true }) } })
  } else {
    let y = 0, x = 0
    nodes.forEach((d, i) => {
      const g = stop(d, opts, problems)
      // Line the first compound up under the one it came from.
      g.move(x - mid(g.first.box)[0], y - g.box.y0)
      take(g)
      x = mid(g.exit.box)[0]
      const s = steps[i]
      if (s) { const len = Math.max(66, room(s, false).along + 22); arrow(s, x, g.exit.box.y1 + GAP, x, g.exit.box.y1 + GAP + len, { swap: true }); y = g.exit.box.y1 + GAP * 2 + len }
    })
  }
  return { doc, problems: [...new Set(problems)] }
}

export const EXAMPLES = {
  Glycolysis: { shape: 'down', text: `Glucose
-> Hexokinase ; ATP > ADP ; - glucose 6-phosphate
Glucose 6-phosphate
<-> Phosphoglucose isomerase
Fructose 6-phosphate
-> Phosphofructokinase-1 ; ATP > ADP ; + AMP, fructose 2,6-bisphosphate ; - ATP, citrate
Fructose 1,6-bisphosphate
<-> Aldolase
Dihydroxyacetone phosphate <-> Glyceraldehyde 3-phosphate
<-> Glyceraldehyde 3-phosphate / dehydrogenase ; NAD+ + Pi > NADH + H+
1,3-Bisphosphoglycerate
<-> Phosphoglycerate kinase ; ADP > ATP
3-Phosphoglycerate
<-> Phosphoglycerate mutase
2-Phosphoglycerate
<-> Enolase ;  > H2O
Phosphoenolpyruvate
-> Pyruvate kinase ; ADP > ATP ; + fructose 1,6-bisphosphate ; - ATP, alanine
Pyruvate` },
  'TCA cycle': { shape: 'cycle', text: `Oxaloacetate
-> Citrate synthase ; Acetyl-CoA + H2O > CoA-SH
Citrate
<-> Aconitase
Isocitrate
-> Isocitrate / dehydrogenase ; NAD+ > NADH + CO2
α-Ketoglutarate
-> α-Ketoglutarate / dehydrogenase ; NAD+ + CoA-SH > NADH + CO2
Succinyl-CoA
<-> Succinyl-CoA / synthetase ; GDP + Pi > GTP + CoA-SH
Succinate
<-> Succinate / dehydrogenase ; FAD > FADH2
Fumarate
<-> Fumarase ; H2O >
Malate
<-> Malate / dehydrogenase ; NAD+ > NADH + H+` },
  'Pentose phosphate (oxidative)': { shape: 'across', text: `Glucose 6-phosphate
-> Glucose 6-phosphate / dehydrogenase ; NADP+ > NADPH + H+
6-Phosphogluconolactone
-> Lactonase ; H2O > H+
6-Phosphogluconate
-> 6-Phosphogluconate / dehydrogenase ; NADP+ > NADPH + CO2
Ribulose 5-phosphate
<-> Phosphopentose / isomerase
Ribose 5-phosphate` },
  'Beta oxidation': { shape: 'across', form: 'sk', text: `Fatty acyl-CoA
-> Acyl-CoA / dehydrogenase ; FAD > FADH2
trans-Δ²-Enoyl-CoA
<-> Enoyl-CoA / hydratase ; H2O >
L-3-Hydroxyacyl-CoA
<-> 3-Hydroxyacyl-CoA / dehydrogenase ; NAD+ > NADH + H+
3-Ketoacyl-CoA
-> Thiolase ; CoA-SH >
Fatty acyl-CoA (−2 C) {Fatty acyl-CoA} + Acetyl-CoA` },
  Ketogenesis: { shape: 'across', form: 'sk', text: `Acetyl-CoA + Acetyl-CoA
<-> Thiolase ;  > CoA-SH
Acetoacetyl-CoA
-> HMG-CoA synthase ; Acetyl-CoA + H2O > CoA-SH
HMG-CoA
-> HMG-CoA lyase ;  > Acetyl-CoA
Acetoacetate
<-> β-Hydroxybutyrate / dehydrogenase ; NADH + H+ > NAD+
β-Hydroxybutyrate` },
  'Urea cycle': { shape: 'cycle', text: `Ornithine
-> Ornithine / transcarbamoylase ; Carbamoyl phosphate > Pi
Citrulline
-> Argininosuccinate / synthetase ; Aspartate + ATP > AMP + PPi
Argininosuccinate
-> Argininosuccinase ;  > Fumarate
Arginine
-> Arginase ; H2O > Urea` },
  'Pyruvate to acetyl-CoA': { shape: 'across', text: `Pyruvate
-> Pyruvate dehydrogenase / complex ; NAD+ + CoA-SH > NADH + CO2 ; - NADH, acetyl-CoA, ATP
Acetyl-CoA` },
}
