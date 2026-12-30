"""Letter outlines from Liberation Sans (SIL OFL), so drawings look the same on every device."""
import json
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

DIR = '/usr/share/fonts/truetype/liberation/LiberationSans-'
CHARS = [chr(c) for c in range(32, 127)] + list('ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩαβγδεζηθικλμνξοπρςστυφχψω°′″·•±×÷−–—‘’“”…→←↔↑↓≈≠≤≥µÅéèöüäñç®™')
out = {'chars': '', 'faces': {}}
for key, name in {'r': 'Regular', 'b': 'Bold', 'i': 'Italic', 'bi': 'BoldItalic'}.items():
    font = TTFont(DIR + name + '.ttf')
    glyphs, cmap, scale = font.getGlyphSet(), font.getBestCmap(), 1000 / font['head'].unitsPerEm
    face = {'w': {}, 'd': {}, 'k': {}}
    names = {}
    for ch in CHARS:
        g = cmap.get(ord(ch))
        if not g:
            print('missing', key, ch); continue
        names[g] = ch
        pen = SVGPathPen(glyphs, ntos=lambda v: str(round(v)))
        glyphs[g].draw(TransformPen(pen, (scale, 0, 0, -scale, 0, 0)))
        face['w'][ch] = round(glyphs[g].width * scale)
        if pen.getCommands(): face['d'][ch] = pen.getCommands()
    if 'kern' in font:
        for (a, b), v in font['kern'].kernTables[0].kernTable.items():
            if a in names and b in names and names[a].isalpha() and names[b].isascii() and abs(v * scale) >= 15:
                face['k'][names[a] + names[b]] = round(v * scale)
    out['faces'][key] = face
del out['chars']
json.dump(out['faces'], open('src/glyphs.json', 'w'), ensure_ascii=False, separators=(',', ':'))
