import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";
import pngToIco from "png-to-ico";

const here = import.meta.dirname;
const out = path.resolve(here, "..", "public");

const SQUARE = path.join(here, "icon-square.svg");
const MASKABLE = path.join(here, "icon-maskable.svg");
const OG = path.join(here, "og-card.svg");
const FAVICON = path.resolve(out, "favicon.svg");

const BRAND = { "brand-600": "#c6481c", "brand-700": "#a33b14" };

const BRAND_USERS = [
  [FAVICON, ["brand-600"]],
  [SQUARE, ["brand-600"]],
  [MASKABLE, ["brand-600"]],
  [OG, ["brand-600", "brand-700"]],
];

async function assertBrand() {
  const drifted = [];
  for (const [file, tokens] of BRAND_USERS) {
    const text = await readFile(file, "utf8");
    for (const token of tokens) {
      if (!text.includes(BRAND[token])) {
        drifted.push(
          `  ${path.relative(here, file)} no longer contains ${BRAND[token]} (${token})`,
        );
      }
    }
  }
  if (drifted.length) {
    console.error(
      `Brand colors have drifted:\n${drifted.join("\n")}\n\n` +
        "Either the ramp in styles/index.css moved and these sources were not " +
        "all updated, or BRAND in this file is stale. Nothing else checks this.",
    );
    process.exit(1);
  }
}

const render = (src, width, height = width, { density = 384, ...png } = {}) =>
  sharp(src, { density })
    .resize(width, height)
    .png({ compressionLevel: 9, ...png })
    .toBuffer();

const icon = (src, size) => render(src, size, size, { palette: true });

await assertBrand();
await mkdir(out, { recursive: true });

const targets = [
  ["apple-touch-icon.png", SQUARE, 180],
  ["icon-192.png", SQUARE, 192],
  ["icon-512.png", SQUARE, 512],
  ["icon-512-maskable.png", MASKABLE, 512],
];

for (const [name, src, size] of targets) {
  await writeFile(path.join(out, name), await icon(src, size));
  console.log(`${name} (${size}x${size})`);
}

await writeFile(path.join(out, "og-card.png"), await render(OG, 1200, 630, { density: 72 }));
console.log("og-card.png (1200x630)");

const ico = await pngToIco(await Promise.all([16, 32].map((s) => icon(FAVICON, s))));
await writeFile(path.join(out, "favicon.ico"), ico);
console.log("favicon.ico (16/32)");
