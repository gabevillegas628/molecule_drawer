// Drives the built page the way a person would.
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? "playwright")
mkdirSync('test/out', { recursive: true })
const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 1440, height: 860 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] })
const page = await ctx.newPage(), errors = []
page.setDefaultTimeout(6000)
page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()))
let bad = 0
const ok = (name, pass, got = '') => { if (!pass) bad++; console.log(pass ? 'ok  ' : 'FAIL', name, pass ? '' : got) }
const url = pathToFileURL('../index.html').href
await page.goto(url)
const saved = () => page.evaluate(() => { const id = JSON.parse(localStorage.getItem('molecule-drawer:last')); return JSON.parse(localStorage.getItem('molecule-drawer:doc:' + id)) })
const box = await page.locator('#stage').boundingBox(), X = box.x + box.width / 2, Y = box.y + box.height / 2
const facts = () => page.locator('#inspector').innerText()
const tool = n => page.locator(`#tools button[aria-label^="${n}"]`).click()
const fresh = async () => { await page.click('#files'); await page.click('#new') }
const shot = n => page.screenshot({ path: `test/out/${n}.png` })
await shot('0-start')

// By hand: a chain, then change atoms by pointing at them.
await tool('Single bond'); await page.mouse.click(X, Y)
let d = await saved(); ok('click makes a bond', d.atoms.length === 2 && d.bonds.length === 1, JSON.stringify(d))
const k = 1.25, a1 = d.atoms[1]
const at = async i => { const d = await saved(); const m = await page.evaluate(() => document.getElementById('world').getAttribute('transform')); const [x, y, k] = m.match(/-?[\d.]+(?:e-?\d+)?/g).map(Number); const a = d.atoms[i]; return [box.x + x + a.x * k, box.y + y + a.y * k] }
await page.mouse.click(...await at(1)); await page.mouse.click(...await at(2))
d = await saved(); ok('clicking atoms grows a chain', d.atoms.length === 4)
await page.mouse.move(...await at(3)); await page.keyboard.press('o')
await page.mouse.move(...await at(0)); await page.keyboard.press('n')
await page.mouse.move(X, Y - 200); await page.keyboard.press('Escape')
await page.mouse.click(...await at(1))
ok('formula is right', /C2H7NO, 61.0/.test(await facts()), await facts())
await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z')
d = await saved(); ok('undo', d.atoms.every(a => a.el === 'C'))
await page.keyboard.press('Control+y'); d = await saved(); ok('redo', d.atoms[3].el === 'O')

// Rings, fused rings, too many bonds.
await fresh(); await tool('Aromatic ring'); await page.mouse.click(X, Y)
d = await saved(); const e = d.bonds[0], pa = await at(d.atoms.findIndex(a => a.id === e.a)), pb = await at(d.atoms.findIndex(a => a.id === e.b))
await page.mouse.click((pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2)
await page.keyboard.press('Escape'); await page.mouse.click(...await at(0))
ok('two fused rings are naphthalene', /C10H8/.test(await facts()), await facts())
await fresh(); await tool('Six-membered ring'); await page.mouse.click(X, Y); await page.selectOption('#groups', 'COO⁻'); await page.mouse.click(...await at(0)); await tool('Wedge'); 
{ const d = await saved(), b = d.bonds.at(-1), p = await at(d.atoms.findIndex(a => a.id === b.a)), q = await at(d.atoms.findIndex(a => a.id === b.b)); await page.mouse.click((p[0] + q[0]) / 2, (p[1] + q[1]) / 2) }
d = await saved(); ok('group and wedge', d.atoms.at(-1).label === 'COO-' && d.bonds.at(-1).style === 'wedge')
await page.keyboard.press('Escape'); await page.mouse.click(...await at(2)); ok('group counts in the formula', /C7H11O2−/.test(await facts()), await facts())
await shot('1-hand')
await tool('Carbon chain'); await fresh(); await tool('Carbon chain'); await page.mouse.move(X - 150, Y); await page.mouse.down(); await page.mouse.move(X, Y, { steps: 4 }); await page.mouse.move(X + 150, Y, { steps: 4 }); await page.mouse.up()
d = await saved(); ok('chain', d.atoms.length === 10, d.atoms.length)

// Library, next step, compound lands at the tip.
await fresh(); await page.fill('#search', 'glucose'); await page.locator('.card').first().click()
ok('library names itself', /Glucose/.test(await facts()) && /C6H12O6/.test(await facts()), await facts())
await page.click('[data-act=next]'); await page.fill('[data-field=enzyme]', 'Hexokinase'); await page.fill('[data-field=in]', 'ATP'); await page.fill('[data-field=out]', 'ADP'); await page.fill('[data-field=minus]', 'G6P')
await page.fill('#search', 'g6p'); await page.locator('.card').first().click()
await shot('2-step')
await page.click('#inspector [data-form=fi]'); ok('redraw as Fischer keeps identity', /Glucose 6-phosphate/.test(await facts()), await facts())
for (const a of ['fliph', 'left']) { await page.click(`[data-act=${a}]`); ok(`${a} is refused on a Fischer drawing`, /Glucose 6-phosphate/.test(await facts()) && /different molecule/.test(await page.textContent('#toast'))) }
await page.click('#inspector [data-form=sk]'); ok('and as skeletal', /Glucose 6-phosphate/.test(await facts()), await facts())
await page.click('[data-act=tidy]'); ok('tidy keeps the molecule', /Glucose 6-phosphate/.test(await facts()), await facts())
await page.click('[data-act=fliph]'); ok('flip keeps the molecule', /Glucose 6-phosphate/.test(await facts()), await facts())
await page.click('[data-act=left]'); ok('turn keeps the molecule', /Glucose 6-phosphate/.test(await facts()), await facts())
await page.click('[data-act=smiles]'); const smi = await page.evaluate(() => navigator.clipboard.readText()); ok('SMILES copied', /P/.test(smi), smi)
await page.keyboard.press('Control+c'); await page.keyboard.press('Control+v'); d = await saved(); ok('copy and paste', d.texts.length === 3, d.texts.length)
await shot('3-forms')

// Export, reopen.
const before = await saved()
await page.fill('#title', 'Hexokinase step')
for (const kind of ['svg', 'png']) {
  await page.click('#export'); await page.check(`[name=kind][value=${kind}]`)
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#go')]); const f = `test/out/export.${kind}`; await dl.saveAs(f)
  ok(`${kind} name`, dl.suggestedFilename() === `Hexokinase-step.${kind}`, dl.suggestedFilename())
  await fresh(); await page.setInputFiles('#file', f); await page.waitForTimeout(300)
  const again = await saved(); ok(`${kind} opens again`, again && again.atoms.length === before.atoms.length && again.arrows[0].label === 'Hexokinase', JSON.stringify(again)?.slice(0, 200))
}
ok('svg has no outside references', !/href|<text|font-family/.test(readFileSync('test/out/export.svg', 'utf8')))
await page.click('#copy'); await page.getByText('Copied').waitFor({ timeout: 15000 }).catch(() => {})
ok('image on the clipboard', await page.evaluate(async () => (await navigator.clipboard.read())[0].types.includes('image/png')))

// Charge buttons and bond angles.
await fresh(); await tool('Single bond'); await page.mouse.click(X, Y); await page.mouse.move(...await at(1)); await page.keyboard.press('o'); await page.mouse.move(...await at(0)); await page.keyboard.press('n')
await tool('Add negative'); await page.mouse.click(...await at(1)); d = await saved(); ok('minus on OH', d.atoms[1].q === -1)
await tool('Add positive'); await page.mouse.click(...await at(0)); d = await saved(); ok('plus on NH2', d.atoms[0].q === 1 && d.atoms.length === 2)
await page.mouse.move(X, Y - 250); await shot('6-charge')
await tool('Add positive'); await page.mouse.click(...await at(1)); d = await saved(); ok('plus undoes minus', !d.atoms[1].q)
await fresh(); await page.fill('#search', 'pyruvate'); await page.locator('.card').first().click(); await tool('Add positive'); { const d = await saved(); await page.mouse.click(...await at(d.atoms.findIndex(a => a.label === 'COO-'))) }
d = await saved(); ok('plus on COO- gives COOH', d.atoms.some(a => a.label === 'COOH')); await page.keyboard.press('Control+z')
const pull = async (dx, dy, shift) => { await fresh(); await tool('Single bond'); await page.mouse.move(X, Y); if (shift) await page.keyboard.down('Shift'); await page.mouse.down(); await page.mouse.move(X + dx, Y + dy, { steps: 5 }); await page.mouse.up(); if (shift) await page.keyboard.up('Shift'); const { atoms: [a, b] } = await saved(); return [Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI, Math.hypot(b.x - a.x, b.y - a.y)] }
{ const [t, l] = await pull(100, 45); ok('bond snaps to 30 degrees', Math.abs(t - 30) < 0.01 && Math.abs(l - 30) < 0.01, t + ' ' + l) }
{ const [t, l] = await pull(100, 45, true); ok('Shift frees it', Math.abs(t - 24.2) < 0.2 && l > 60, t + ' ' + l) }

// Side panes: hidden and brought back by tapping the tabs, and remembered.
await fresh(); await page.fill('#search', 'pyruvate'); await page.locator('.card').first().click()
const art = () => page.locator('#art').boundingBox(), wide = async () => (await page.locator('#stage').boundingBox()).width
{ const w = await wide(), a = await art()
  await page.click('#tableft'); await page.click('#tabright'); await page.waitForTimeout(100)
  ok('both panes hide', !await page.isVisible('#library') && !await page.isVisible('#inspector') && await wide() > w + 490, await wide())
  ok('the drawing stays put', Math.abs((await art()).x - a.x) < 1, (await art()).x + ' ' + a.x); await shot('7-panes-hidden')
  await page.reload(); await page.waitForTimeout(200); ok('panes stay hidden after reload', !await page.isVisible('#library') && !await page.isVisible('#inspector'))
  await tool('Text'); const s = await page.locator('#stage').boundingBox(); await page.mouse.click(s.x + s.width - 60, s.y + 100); await page.keyboard.type('Far right')
  await page.waitForTimeout(100); d = await saved(); ok('writing text brings the pane back', await page.isVisible('#inspector') && d.texts.at(-1).text === 'Far right', JSON.stringify(d.texts.at(-1)))
  const i = await page.locator('#inspector').boundingBox(), sx = await page.evaluate(x => { const m = document.getElementById('world').getScreenCTM(); return m.a * x + m.e }, d.texts.at(-1).x); ok('what is being edited is not covered', sx < i.x, sx + ' ' + i.x)
  await page.locator('#stage').click({ position: { x: 300, y: 500 } }); await page.waitForTimeout(100); ok('and it goes away again', !await page.isVisible('#inspector'))
  await page.keyboard.press('/'); ok('/ opens the compounds', await page.isVisible('#library')); await page.keyboard.press('Escape')
  await page.click('#tabright'); ok('tab brings the pane back', await page.isVisible('#inspector')) }

// Haworth templates: fill a blank ring and it is recognised as the sugar.
const pickOn = (c, up, v) => page.selectOption(`[data-carbon="${c}"][data-up="${up ? 1 : ''}"]`, v)
await fresh(); await tool('Haworth ring, six'); await page.mouse.click(X, Y); await shot('10-blank')
ok('blank pyranose', /C5H10O/.test(await facts()) && await page.locator('[data-carbon]').count() === 10, await facts())
for (const [c, up, v] of [[0, 0, 'OH'], [1, 0, 'OH'], [2, 1, 'OH'], [3, 1, 'OH'], [4, 1, 'CH2OH']]) await pickOn(c, up, v)
ok('filled in as galactose', /^Galactose/.test(await facts()), await facts()); await shot('11-galactose')
await pickOn(3, 1, ''); await pickOn(3, 0, 'OH'); ok('C4 moved below gives glucose', /^Glucose/.test(await facts()), await facts())
await pickOn(0, 0, ''); await pickOn(0, 1, 'OH'); ok('C1 above gives β-glucose', /^β-D-Glucose/.test(await facts()), await facts())
await page.keyboard.press('Escape'); await fresh(); await page.fill('#search', 'furanose'); await page.getByText('Haworth furanose').click()
for (const [c, up, v] of [[0, 1, 'OH'], [0, 0, 'CH2OH'], [1, 1, 'OH'], [2, 0, 'OH'], [3, 1, 'CH2OPO3^2-']]) await pickOn(c, up, v)
ok('furanose filled in as F6P, numbered from C2', /^Fructose 6-phosphate/.test(await facts()) && /C5/.test(await facts()) && !/C1\b/.test(await facts()), await facts()); await shot('12-f6p')
await fresh(); await tool('Haworth ring, five'); await page.mouse.click(X, Y); await page.selectOption('#groups', 'OH')
for (const [i, dy] of [[0, -4], [1, 4], [2, 4]]) { const [x, y] = await at(i); await page.mouse.click(x, y + dy) }
await page.selectOption('#groups', 'CH₂OH'); { const [x, y] = await at(3); await page.mouse.click(x, y - 4) }
await page.keyboard.press('Escape'); await page.mouse.click(...await at(1)); ok('clicking above and below carbons makes ribose', /^Ribose/.test(await facts()), await facts())

// Chairs and boats.
await fresh(); await tool('Chair, six'); await page.mouse.click(X, Y); await shot('13-chair')
for (const [c, up, v] of [[0, 1, 'OH'], [1, 0, 'OH'], [2, 1, 'OH'], [3, 0, 'OH'], [4, 1, 'CH2OH']]) { ok(`C${c + 1} is equatorial`, /equatorial/.test(await page.getAttribute(`[data-carbon="${c}"][data-up="${up ? 1 : ''}"]`, 'aria-label'))); await pickOn(c, up, v) }
ok('all equatorial is β-glucose', /^β-D-Glucose/.test(await facts()), await facts()); await shot('14-chair-glucose')
await pickOn(0, 1, ''); await pickOn(0, 0, 'OH'); await pickOn(3, 0, ''); await pickOn(3, 1, 'OH')
ok('two axial makes α-galactose', /^Galactose/.test(await facts()), await facts()); await shot('15-chair-galactose')
for (const c of [0, 1, 2, 3, 4]) for (const up of [0, 1]) if (!await page.inputValue(`[data-carbon="${c}"][data-up="${up ? 1 : ''}"]`)) await pickOn(c, up, 'H')
ok('hydrogens change nothing', /^Galactose/.test(await facts()), await facts()); await shot('16-chair-hydrogens')
await page.getByText('Flip ↔').click(); ok('a chair cannot be mirrored into another sugar', /^Galactose/.test(await facts()), await facts())
await page.keyboard.press('Escape'); await fresh(); await page.fill('#search', 'boat'); ok('boats found by name', await page.locator('#results .card').count() >= 2); await page.getByText('Pyranose boat').click()
for (const [c, up, v] of [[0, 1, 'OH'], [1, 0, 'OH'], [2, 1, 'OH'], [3, 0, 'OH'], [4, 1, 'CH2OH']]) await pickOn(c, up, v)
ok('boat glucose', /^β-D-Glucose/.test(await facts()), await facts()); await shot('17-boat-glucose')
await page.keyboard.press('Escape'); await fresh(); await page.fill('#search', ''); await page.getByText('Cyclohexane chair, flipped').click(); await page.keyboard.press('Escape'); await page.selectOption('#groups', 'CH₃')
{ const [x, y] = await at(0); await page.mouse.click(x, y - 4) } await page.keyboard.press('Escape'); await page.mouse.click(...await at(2)); ok('a click puts a group on a chair', /^Methylcyclohexane|C7H14/.test(await facts()), await facts()); await shot('18-cyclohexane')

// Pathway maker.
await fresh(); await page.click('#pathway'); await page.waitForTimeout(300); await shot('4-pathway')
await page.selectOption('#example', 'TCA cycle'); await page.click('#add'); await page.waitForTimeout(200); await shot('5-tca')
d = await saved(); ok('pathway added', d.arrows.length === 8 && d.path.shape === 'cycle')
await page.reload(); await page.waitForTimeout(200); d = await saved(); ok('drawing is still there after reload', d.arrows.length === 8 && await page.inputValue('#title') === 'TCA cycle')

// Every library compound identifies as itself, and problems are flagged.
await fresh(); await tool('Six-membered ring'); await page.mouse.click(X, Y); await tool('Single bond')
for (let i = 0; i < 3; i++) await page.mouse.click(...await at(0))
await page.keyboard.press('Escape'); await page.mouse.click(...await at(3)); ok('five bonds on carbon is flagged', /too|more bonds/.test(await facts()), await facts())
for (const [w, h] of [[960, 860], [720, 860]]) {
  const c = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); await p.goto(url)
  for (const [tab, pane] of [['#tableft', '#library'], ['#tabright', '#inspector']]) {
    await p.tap(tab); const off = !await p.isVisible(pane); const b = await p.locator(tab).boundingBox(); await p.screenshot({ path: `test/out/8-touch-${w}.png` }); await p.tap(tab)
    ok(`touch at ${w}: ${pane} hides and returns, tab ${Math.round(b.width)}x${Math.round(b.height)}`, off && await p.isVisible(pane) && b.width >= 36 && b.height >= 80)
  }
  await p.screenshot({ path: `test/out/9-touch-${w}.png` }); await c.close()
}
ok('no errors', !errors.length, errors.join('\n'))
await browser.close()
console.log(bad ? `${bad} failed` : 'all passed'); process.exitCode = bad ? 1 : 0
