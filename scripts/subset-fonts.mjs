// Makes the small everyday font files in frontend/src/fonts from the @fontsource packages: every Arabic-language letter,
// mark and digit, the Persian letters, and ASCII with the usual typographic marks. Anything else (rare letters, Quranic
// marks) still comes from the full @fontsource files, which the browser only downloads for text that needs them.
// Run by hand after a font update; the results are committed. The subsetter is not a project dependency:
//   npm install --prefix <any folder outside the repository> subset-font
//   node scripts/subset-fonts.mjs <that folder>
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const tools = process.argv[2];
if (!tools) throw new Error("usage: node scripts/subset-fonts.mjs <folder where subset-font is installed>");
const loaded = createRequire(path.resolve(tools, "x.js"))("subset-font");
const subsetFont = loaded.default ?? loaded;

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => String.fromCodePoint(a + i)).join("");
// Keep both lists equal to the unicode-range values in frontend/src/fonts/fonts.css.
const ARABIC =
  " \u00a0\u060c\u061b\u061f" + range(0x621, 0x63a) + range(0x640, 0x655) + range(0x660, 0x66d) +
  "\u0670\u0671\u067e\u0686\u0698\u06a4\u06a9\u06af\u06cc\u06be\u06c1\u06d2\u06d4" + range(0x6f0, 0x6f9) + range(0x200c, 0x200e);
const LATIN = range(0x20, 0x7e) + "\u00a0\u00a9\u00ab\u00bb\u00b7\u00d7\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u200b\u200e\u200f\u2212\u2192\u2190";

for (const [pkg, out, weights] of [["ibm-plex-sans-arabic", "plex", [400, 500, 700]], ["noto-naskh-arabic", "naskh", [700]]])
  for (const weight of weights)
    for (const [script, text] of [["arabic", ARABIC], ["latin", LATIN]]) {
      const full = readFileSync(`node_modules/@fontsource/${pkg}/files/${pkg}-${script}-${weight}-normal.woff2`);
      const small = await subsetFont(full, text, { targetFormat: "woff2" });
      writeFileSync(`frontend/src/fonts/${out}-${script}-${weight}.woff2`, small);
      console.log(`${out}-${script}-${weight}: ${full.length} → ${small.length} bytes`);
    }
