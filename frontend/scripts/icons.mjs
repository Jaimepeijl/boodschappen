// Makes public/producten.svg from the icons that the app uses. Run with: npm run icons
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { ICONS } from '../src/app/catalog/icons.ts';

const file = createRequire(import.meta.url).resolve('@iconify-json/fluent-emoji-flat/icons.json');
const { icons } = JSON.parse(readFileSync(file, 'utf8'));
const symbols = Object.keys(ICONS).map((name) => {
  if (!icons[name]) throw new Error(`Onbekend icoon: ${name}`);
  // Names inside one icon may not clash with those of another.
  const body = icons[name].body
    .replaceAll(/id="([^"]+)"/g, `id="${name}-$1"`)
    .replaceAll(/url\(#([^)]+)\)/g, `url(#${name}-$1)`)
    .replaceAll(/href="#([^"]+)"/g, `href="#${name}-$1"`);
  return `<symbol id="${name}" viewBox="0 0 32 32">${body}</symbol>`;
});
const out = new URL('../public/producten.svg', import.meta.url);
writeFileSync(
  out,
  `<svg xmlns="http://www.w3.org/2000/svg">\n<!-- Microsoft Fluent Emoji, MIT: zie licenties.txt -->\n${symbols.join('\n')}\n</svg>\n`,
);
console.log(`${symbols.length} iconen`);
