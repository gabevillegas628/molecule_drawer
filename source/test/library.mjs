// Every textbook drawing in the library must mean the same molecule as its reference structure.
import { build as bundle } from 'esbuild'
import { writeFileSync } from 'node:fs'
await bundle({ stdin: { contents: `export * from './src/chem.js'; export * from './src/layouts.js'; export * from './src/library.js'; export * from './src/render.js'; export * from './src/pathway.js'; export * as model from './src/model.js'`, resolveDir: process.cwd() }, bundle: true, format: 'esm', platform: 'node', outfile: 'test/.bundle.mjs', loader: { '.json': 'json' }, logLevel: 'error' })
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
writeFileSync('test/refs.tsv', refs.join('\n'))
console.log(m.LIBRARY.length, 'compounds,', checked, 'textbook drawings checked,', bad, 'wrong')
process.exitCode = bad ? 1 : 0
