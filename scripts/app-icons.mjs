// Renders the installable-app icons in public/app from public/icon.svg.
// Run it again after changing the icon: node scripts/app-icons.mjs
import { mkdir, readFile } from 'node:fs/promises';
import sharp from 'sharp';

const svg = await readFile('public/icon.svg', 'utf8');
const glyph = svg.slice(svg.indexOf('<path'), svg.lastIndexOf('</svg>'));
// Launchers crop maskable and Apple icons to their own shape, so these fill the whole square and keep
// the glyph inside the central safe zone.
const filled = scale => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
  + '<rect width="64" height="64" fill="#059669"/>'
  + `<g transform="translate(32 32) scale(${scale}) translate(-32 -33)">${glyph}</g></svg>`;

await mkdir('public/app', { recursive: true });
for (const [name, source, size] of [
  ['icon-192.png', svg, 192], ['icon-512.png', svg, 512],
  ['maskable-512.png', filled(0.78), 512], ['apple-touch-icon.png', filled(0.9), 180],
]) {
  await sharp(Buffer.from(source), { density: (72 * size) / 64 }).resize(size, size)
    .png({ compressionLevel: 9, palette: true }).toFile(`public/app/${name}`);
  console.log(`public/app/${name}`);
}
