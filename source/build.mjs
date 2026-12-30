// Packs everything into one HTML file that works offline.
import { build } from 'esbuild'
import { readFileSync, writeFileSync } from 'node:fs'
const js = await build({ entryPoints: ['src/app.js'], bundle: true, minify: true, format: 'iife', write: false, target: 'es2022', loader: { '.json': 'json' }, legalComments: 'inline' })
const css = await build({ entryPoints: ['src/style.css'], minify: true, write: false })
const licence = readFileSync('node_modules/openchemlib/LICENSE', 'utf8')
const html = readFileSync('src/template.html', 'utf8')
  .replace('<html', () => `<!-- Contains OpenChemLib JS:\n${licence}\nLetter outlines from Liberation Sans, SIL Open Font License 1.1. -->\n<html`)
  .replace('/*STYLE*/', () => css.outputFiles[0].text)
  .replace('/*SCRIPT*/', () => js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--'))
writeFileSync('molecule-drawer.html', html)
console.log((html.length / 1e6).toFixed(2), 'MB')
