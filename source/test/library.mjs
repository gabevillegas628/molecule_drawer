// Every textbook drawing in the library must mean the same molecule as its reference structure.
import { build as bundle } from 'esbuild'
import { writeFileSync } from 'node:fs'
await bundle({ stdin: { contents: `export * from './src/chem.js'; export * from './src/layouts.js'; export * from './src/library.js'; export * from './src/render.js'; export * from './src/pathway.js'; export { conformer } from './src/conformers.js'; export * as model from './src/model.js'`, resolveDir: process.cwd() }, bundle: true, format: 'esm', platform: 'node', outfile: 'test/.bundle.mjs', loader: { '.json': 'json' }, logLevel: 'error' })
const m = await import('./.bundle.mjs')
const doc = part => ({ ...part, arrows: [], texts: [], shapes: [] })
let bad = 0, checked = 0
const refs = []
for (const e of m.LIBRARY) {
  const ref = doc(m.build(e, 'sk')), d = m.describe(ref, ref.atoms.map(a => a.id))
  const whole = e.stands ? null : m.keyOf(e.sk)
  if (whole && d.key !== whole) { bad++; console.log('SKELETAL', e.name, d.smiles, 'vs', e.sk, d.error ?? '') }
  if (!e.stands) refs.push([e.name, e.sk, e.open ?? ''].join('\t'))
  for (const f of ['fi', 'hw', 'nu']) {
    if (!e[f]) continue
    const p = doc(m.build(e, f)), got = m.describe(p, p.atoms.map(a => a.id)), want = f === 'fi' && e.open ? m.keyOf(e.open) : d.key
    checked++
    if (got.key !== want) { bad++; console.log('MISMATCH', f, e.name, '\n   drawn', got.smiles ?? got, '\n   ref  ', f === 'fi' && e.open || d.smiles) }
    const r = m.render(p); if (r.problems.length) { bad++; console.log('VALENCE', f, e.name) }
  }
}
// Every arrangement of a pyranose, drawn as a chair or boat, must be the molecule its Haworth ring is.
let shaped = 0
const M = m.model, whole = d => m.describe(d, d.atoms.map(a => a.id))
const fill = (part, arrangement, both) => {
  const d = { ...M.blank(), ...part, next: 99 }
  arrangement.forEach((up, i) => {
    const ring = () => M.shapedRings(d, new Set(d.atoms.map(a => a.id)))[0]
    if (both) M.setSubstituent(d, ring(), i, !up, 'H')
    M.setSubstituent(d, ring(), i, up, i === 4 ? 'CH2OH' : 'OH')
  })
  return d
}
for (let n = 0; n < 32; n++) {
  const ups = [0, 1, 2, 3, 4].map(i => !!(n >> i & 1)), want = whole(fill(m.haworth('p'), ups))
  for (const conf of ['chair', 'flipped', 'boat']) for (const both of [false, true]) {
    const d = fill(m.conformer(conf, true), ups, both), got = whole(d); shaped++
    if (got.key !== want.key) { bad++; console.log('MISMATCH', conf, both, ups.join(), got.smiles ?? got, want.smiles) }
  }
}
const glucose = whole(fill(m.conformer('chair', true), [true, false, true, false, true]))
if (glucose.key !== m.keyOf('OC[C@H]1O[C@@H](O)[C@H](O)[C@@H](O)[C@@H]1O')) { bad++; console.log('beta-D-glucose', glucose.smiles) }
for (const conf of ['chair', 'flipped', 'boat']) for (const same of [true, false]) {
  const d = { ...M.blank(), ...m.conformer(conf, false), next: 99 }, ring = () => M.shapedRings(d, new Set(d.atoms.map(a => a.id)))[0]
  M.setSubstituent(d, ring(), 5, true, 'CH3'); M.setSubstituent(d, ring(), 1, same, 'OH'); shaped++
  const got = whole(d).key, cis = [m.keyOf('C[C@H]1CCC[C@@H](O)C1'), m.keyOf('C[C@@H]1CCC[C@H](O)C1')]
  if (cis.includes(got) !== same) { bad++; console.log('cyclohexane', conf, same) }
}
console.log(shaped, 'chairs and boats checked')
writeFileSync('test/refs.tsv', refs.join('\n'))
console.log(m.LIBRARY.length, 'compounds,', checked, 'textbook drawings checked,', bad, 'wrong')
process.exitCode = bad ? 1 : 0
