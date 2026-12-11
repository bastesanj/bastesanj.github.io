import { readFileSync } from 'node:fs';
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwind from '@tailwindcss/vite';

const catalog = JSON.parse(readFileSync(new URL('./data/catalog.json', import.meta.url), 'utf8'));
const checkedAt = Object.values(catalog.operators).map(state => state.lastSuccess).filter(Boolean).sort().at(-1);
// Pages built from the price data change whenever a check succeeds; the guides and other pages do not.
const dataPage = /^\/(?:packages\/|compare\/|history\/|api\/|operator\/[a-z]+\/)?$/;

export default defineConfig({
  site: 'https://bastesanj.github.io',
  output: 'static',
  trailingSlash: 'always',
  integrations: [react(), sitemap({
    serialize: item => (checkedAt && dataPage.test(new URL(item.url).pathname) ? { ...item, lastmod: checkedAt } : item),
  })],
  vite: { plugins: [tailwind()] },
});
