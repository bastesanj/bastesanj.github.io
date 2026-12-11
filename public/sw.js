// BasteSanj's service worker keeps the pages a visitor has opened available offline, for example when their
// internet package has just run out. Pages and data come from the network first; only when it fails, or gives
// no answer within a few seconds, is the copy from the visitor's last visit shown (and the fresh one stored for
// next time). Build assets have hashed names, never change and come from the cache.
const PAGES = 'bastesanj-pages-v1';
const ASSETS = 'bastesanj-assets-v1';
const LIMITS = { [PAGES]: 80, [ASSETS]: 150 };
// A line whose package ran out often leaves requests hanging instead of failing.
const SLOW_MS = 6000;

const local = url => url.origin === self.location.origin && url.pathname !== '/sw.js';
const bucket = url => (url.pathname.startsWith('/_astro/') ? ASSETS : PAGES);
// Pages are stored without their query string: /quiz/?gb=20 and /quiz/ are the same file.
const key = url => url.origin + url.pathname;

async function store(url, response) {
  if (!response.ok || response.type !== 'basic' || response.redirected) return;
  const name = bucket(url);
  const cache = await caches.open(name);
  await cache.put(key(url), response);
  const keys = await cache.keys();
  // Old hashed assets pile up after each release; drop the oldest entries.
  await Promise.all(keys.slice(0, Math.max(0, keys.length - LIMITS[name])).map(request => cache.delete(request)));
}

const offline = () => new Response(`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><title>بدون اینترنت | بسته‌سنج</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;box-sizing:border-box;font-family:system-ui,sans-serif;
line-height:1.9;text-align:center;background:#f7f9f5;color:#14241c}a{color:#047956;font-weight:700}
button{margin-top:10px;padding:10px 18px;border-radius:12px;border:1px solid #cfe3d6;background:#fff;color:inherit;font:inherit;cursor:pointer}
@media (prefers-color-scheme:dark){body{background:#101a16;color:#edf7ef}a{color:#6ee7b2}button{background:#16241e;border-color:#2c4537}}
</style></head><body><main><h1>به اینترنت وصل نیستی</h1><p>این صفحه هنوز روی این دستگاه ذخیره نشده است.<br>
صفحه‌هایی که قبلاً باز کرده‌ای، مثل <a href="/quiz/">کوئیز</a>، بدون اینترنت هم باز می‌شوند.</p>
<button type="button" onclick="location.reload()">دوباره امتحان کن</button></main></body></html>`,
{ headers: { 'Content-Type': 'text/html; charset=utf-8' } });

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith('bastesanj-') && !(name in LIMITS)) await caches.delete(name);
  await self.clients.claim();
})()));

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || !local(url)) return;
  // Chrome can send these for devtools; fetching them from a worker fails.
  if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') return;
  event.respondWith((async () => {
    if (bucket(url) === ASSETS) {
      const hit = await caches.match(key(url), { cacheName: ASSETS });
      if (hit) return hit;
    }
    const network = fetch(request);
    // Stores the fresh copy, and keeps the worker alive for it, even when the cached copy was served first.
    event.waitUntil(network.then(response => store(url, response.clone())).catch(() => {}));
    let timer;
    const slow = new Promise(resolve => { timer = setTimeout(resolve, SLOW_MS, 'slow'); });
    const first = await Promise.race([network.catch(() => 'failed'), slow]);
    clearTimeout(timer);
    if (first instanceof Response) return first;
    const hit = await caches.match(key(url));
    if (hit) return hit;
    if (first === 'slow') {
      try { return await network; } catch {}
    }
    return request.mode === 'navigate' ? offline() : Response.error();
  })());
});

// A page that loaded before this worker took over sends the files it used, so it works offline too.
// They usually come straight from the browser's HTTP cache.
self.addEventListener('message', event => {
  if (event.data?.type !== 'cache-loaded' || !Array.isArray(event.data.urls)) return;
  event.waitUntil((async () => {
    for (const href of event.data.urls.slice(0, 80)) {
      let url;
      try { url = new URL(href, self.location.origin); } catch { continue; }
      if (!local(url) || await caches.match(key(url))) continue;
      try { await store(url, await fetch(url.href)); } catch {}
    }
  })());
});
