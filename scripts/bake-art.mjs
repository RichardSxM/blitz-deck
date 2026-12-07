#!/usr/bin/env node
/**
 * Bakes the unlock art (spec 0015 AC-15): every SVG in `assets/art/src/` becomes a PNG at 1x,
 * 2x and 3x. The file name picks the kind and the id: `back-<id>.svg` writes
 * `assets/art/backs/<id>.png` (120 by 168 at 1x, the `lg` card), and `table-<id>.svg` writes
 * `assets/art/tables/<id>.png` (390 by 844 at 1x, the design screen).
 *
 * Text renders in Chakra Petch from `@expo-google-fonts/chakra-petch`, and no system fonts load,
 * so the output is the same on every machine. The bake exits non zero on a parse error, a missing
 * font file, a font family other than Chakra Petch, or a file name it does not understand.
 *
 * Edit an SVG, run `pnpm bake:art`, and commit the SVG with its PNGs.
 */
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Resvg } from '@resvg/resvg-js';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(root, 'assets/art/src');

const KINDS = {
  back: { dir: 'backs', width: 120 },
  table: { dir: 'tables', width: 390 },
};
const DENSITIES = [1, 2, 3];
const FAMILY = 'Chakra Petch';

function fail(message) {
  console.error(`bake:art: ${message}`);
  process.exit(1);
}

const fontDir = dirname(require.resolve('@expo-google-fonts/chakra-petch'));
const fontFiles = [
  '600SemiBold/ChakraPetch_600SemiBold.ttf',
  '700Bold/ChakraPetch_700Bold.ttf',
].map((file) => join(fontDir, file));
for (const file of fontFiles) {
  if (!existsSync(file)) fail(`missing font ${file}`);
}

const sources = readdirSync(srcDir)
  .filter((file) => file.endsWith('.svg'))
  .sort();
if (sources.length === 0) fail(`no SVG sources in ${srcDir}`);

let written = 0;
for (const file of sources) {
  const match = /^(back|table)-([A-Za-z0-9]+)\.svg$/.exec(file);
  if (!match) fail(`${file}: name it back-<id>.svg or table-<id>.svg`);
  const [, kind, id] = match;
  const { dir, width } = KINDS[kind];
  const svg = readFileSync(join(srcDir, file), 'utf8');

  for (const [, family] of svg.matchAll(/font-family="([^"]*)"/g)) {
    const names = family.split(',').map((name) => name.trim().replace(/^['"]|['"]$/g, ''));
    if (names.some((name) => name !== FAMILY)) {
      fail(`${file}: font-family "${family}" is not ${FAMILY} (the only font the bake loads)`);
    }
  }

  const outDir = join(root, 'assets/art', dir);
  mkdirSync(outDir, { recursive: true });
  for (const density of DENSITIES) {
    let png;
    try {
      const resvg = new Resvg(svg, {
        fitTo: { mode: 'width', value: width * density },
        font: { fontFiles, loadSystemFonts: false, defaultFontFamily: FAMILY },
        shapeRendering: 2,
        textRendering: 1,
        imageRendering: 0,
      });
      png = resvg.render().asPng();
    } catch (error) {
      fail(`${file}: ${error instanceof Error ? error.message : String(error)}`);
    }
    const suffix = density === 1 ? '' : `@${density}x`;
    writeFileSync(join(outDir, `${id}${suffix}.png`), png);
    written += 1;
  }
  console.log(`baked ${kind} ${id}`);
}
console.log(`bake:art: ${written} images from ${sources.length} sources`);
