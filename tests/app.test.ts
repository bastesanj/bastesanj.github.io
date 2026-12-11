import { readFileSync } from 'node:fs';
import { Script } from 'node:vm';
import { describe, expect, it } from 'vitest';

const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));

describe('installable web app', () => {
  it('has the manifest fields browsers need to offer installation', () => {
    expect(manifest).toMatchObject({ short_name: 'بسته‌سنج', start_url: '/', scope: '/', display: 'standalone', lang: 'fa-IR', dir: 'rtl' });
    expect(manifest.name.length).toBeGreaterThan(manifest.short_name.length);
    for (const color of [manifest.theme_color, manifest.background_color]) expect(color).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('ships every icon at the size it declares', () => {
    const sizes = new Set<string>();
    for (const icon of manifest.icons as { src: string; sizes: string; type: string; purpose: string }[]) {
      const file = readFileSync(`public${icon.src}`);
      if (icon.type === 'image/svg+xml') {
        expect(file.toString('utf8')).toMatch(/^<svg[^>]+viewBox="0 0 64 64"/);
        continue;
      }
      // A PNG's width and height sit in its IHDR chunk, right after the 8-byte signature and the chunk header.
      expect(file.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      expect(`${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`).toBe(icon.sizes);
      sizes.add(`${icon.sizes} ${icon.purpose}`);
    }
    expect([...sizes].sort()).toEqual(['192x192 any', '512x512 any', '512x512 maskable']);
    for (const shortcut of manifest.shortcuts) expect(shortcut.url).toMatch(/^\/[a-z]+\/$/);
  });

  it('has a service worker that parses and only clears its own caches', () => {
    const source = readFileSync('public/sw.js', 'utf8');
    expect(() => new Script(source)).not.toThrow();
    expect(source).toContain("name.startsWith('bastesanj-')");
  });
});
