// Renders the installable-app icons in public/app, and the GitHub organization's profile picture in
// docs/brand, from public/icon.svg. Run it again after changing the icon: node scripts/app-icons.mjs
import { mkdir, readFile } from 'node:fs/promises';
import sharp from 'sharp';

const svg = await readFile('public/icon.svg', 'utf8');
const glyph = svg.slice(svg.indexOf('<path'), svg.lastIndexOf('</svg>'));
// Launchers crop maskable and Apple icons to their own shape, and GitHub rounds the corners of an
// organization's picture, so these fill the whole square and keep the glyph inside the central safe zone.
const filled = scale => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
  + '<rect width="64" height="64" fill="#059669"/>'
  + `<g transform="translate(32 32) scale(${scale}) translate(-32 -33)">${glyph}</g></svg>`;

await mkdir('public/app', { recursive: true });
await mkdir('docs/brand', { recursive: true });
for (const [file, source, size] of [
  ['public/app/icon-192.png', svg, 192], ['public/app/icon-512.png', svg, 512],
  ['public/app/maskable-512.png', filled(0.78), 512], ['public/app/apple-touch-icon.png', filled(0.9), 180],
  ['docs/brand/avatar.png', filled(0.86), 512],
]) {
  await sharp(Buffer.from(source), { density: (72 * size) / 64 }).resize(size, size)
    .png({ compressionLevel: 9, palette: true }).toFile(file);
  console.log(file);
}
