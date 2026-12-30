# Molecule drawer

`molecule-drawer.html` is the whole tool in one offline file. Open it in a browser.

    npm install
    npm run build                       # rewrites molecule-drawer.html
    npm test                            # every Fischer, Haworth and nucleotide drawing against its reference
    node test/page.mjs                  # drives the page (needs Playwright; set PLAYWRIGHT to its path if it is global)

- `src/library.js`  built-in compounds. A new compound is one line: name, SMILES, and optionally
  a Fischer (`fi`) or Haworth (`hw`) description. `npm test` catches wrong stereochemistry.
- `src/layouts.js`  builds the Fischer, Haworth and nucleotide pictures from those descriptions.
- `src/pathway.js`  the typed pathway format, its layouts and the examples.
- `src/render.js`   drawing to SVG, used for the screen and for export alike.
- `src/chem.js`     meaning of a drawing (OpenChemLib): formula, SMILES, identity.
- `src/files.js`    export; SVG and PNG files carry the drawing inside so they reopen for editing.
- `glyphs.py`       makes `src/glyphs.json`, letter outlines, so text looks the same everywhere.
