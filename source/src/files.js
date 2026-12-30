// Exported images carry the drawing inside them, so any figure can be opened and edited again.
import { toSvg } from './render.js'

const pack = doc => { const bytes = new TextEncoder().encode(JSON.stringify(doc)); let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s) }
const unpack = s => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.trim()), c => c.charCodeAt(0))))

export function svgFile(doc, { background, title } = {}) { return toSvg(doc, { background, title, source: pack(doc) }) }

const crcTable = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0 })
const crc = b => { let c = ~0; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0 }
const KEY = 'molecule-drawer'

export async function pngFile(doc, { background, width, title } = {}) {
  const { svg, width: w, height: h } = toSvg(doc, { background, title })
  // Phones and older browsers refuse very large canvases.
  const k = Math.min(width / w, 12000 / Math.max(w, h), Math.sqrt(6e7 / (w * h)))
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('The browser could not draw this image.')); img.src = url })
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(w * k); canvas.height = Math.round(h * k)
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise(r => canvas.toBlob(r, 'image/png'))
    if (!blob) throw new Error('The browser could not make an image this large.')
    return new Blob([tag(new Uint8Array(await blob.arrayBuffer()), pack(doc))], { type: 'image/png' })
  } finally { URL.revokeObjectURL(url) }
}

function tag(png, text) {
  const body = new TextEncoder().encode('tEXt' + KEY + '\0' + text), chunk = new Uint8Array(body.length + 8), v = new DataView(chunk.buffer)
  v.setUint32(0, body.length - 4); chunk.set(body, 4); v.setUint32(body.length + 4, crc(body))
  const out = new Uint8Array(png.length + chunk.length) // straight after the header chunk
  out.set(png.subarray(0, 33)); out.set(chunk, 33); out.set(png.subarray(33), 33 + chunk.length)
  return out
}

/** The drawing inside a file, or a molfile's text. Throws a readable message otherwise. */
export async function openFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (bytes[0] === 0x89 && bytes[1] === 0x50) {
    const v = new DataView(bytes.buffer)
    for (let p = 8; p + 8 < bytes.length;) {
      const n = v.getUint32(p), type = String.fromCharCode(...bytes.subarray(p + 4, p + 8))
      if (type === 'tEXt') { const s = new TextDecoder('latin1').decode(bytes.subarray(p + 8, p + 8 + n)); if (s.startsWith(KEY + '\0')) return { doc: unpack(s.slice(KEY.length + 1)) } }
      p += n + 12
    }
    throw new Error('That PNG was not made here, or another program re-saved it without the drawing inside.')
  }
  const text = new TextDecoder().decode(bytes)
  if (/<svg/i.test(text.slice(0, 2000))) {
    const m = new DOMParser().parseFromString(text, 'image/svg+xml').querySelector('#molecule-drawer')
    if (m) return { doc: unpack(m.textContent), title: new DOMParser().parseFromString(text, 'image/svg+xml').querySelector('title')?.textContent }
    throw new Error('That SVG was not made here, so it cannot be edited.')
  }
  if (/V[23]000|M {2}END/.test(text)) return { molfile: text }
  throw new Error('This opens SVG and PNG images saved from this page, and .mol files (ChemDraw can save those).')
}
