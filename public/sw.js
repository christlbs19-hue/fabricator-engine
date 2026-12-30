// sw.js — a service worker: it sits between the pages and the internet.
//
// Files in /assets/ never change (a new version gets a new name), so a saved copy is
// always right. Pages themselves come from the internet first, so updates show up
// at once, and from the saved copy only when offline.

const STORE = 'fabricator-files';
const NOT_YET = `<!doctype html><meta name="viewport" content="width=device-width"><title>No internet</title>
<body style="font:17px/1.5 system-ui;background:#14171c;color:#eceff3;padding:32px">
<h1 style="font-size:24px">No internet</h1><p>This page has to be opened once with internet. After that it works without.</p>
<p><a href="./index.html" style="color:#f0913a">To the start page</a></p>`;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  if (/\/(library|machines)\//.test(url.pathname)) event.respondWith(savedThenFresh(event));
  else if (url.pathname.includes('/assets/')) event.respondWith(savedFirst(request));
  else if (request.mode === 'navigate') event.respondWith(internetFirst(request));
});

async function savedFirst(request) {
  const store = await caches.open(STORE);
  const saved = await store.match(request.url);
  if (saved) return saved;
  const fresh = await fetch(request);
  if (fresh.ok) await store.put(request.url, fresh.clone());
  return fresh;
}

/** Pictures of parts, and machines to start from: the saved copy at once, and a newer one for next time. */
async function savedThenFresh(event) {
  const store = await caches.open(STORE);
  const { request } = event;
  const saved = await store.match(request.url);
  const fresh = fetch(request).then(async (answer) => {
    if (answer.ok) await store.put(request.url, answer.clone());
    return answer;
  });
  if (!saved) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  return saved;
}

async function internetFirst(request) {
  const store = await caches.open(STORE);
  try {
    const fresh = await fetch(request);
    if (fresh.ok) await store.put(request.url, fresh.clone());
    return fresh;
  } catch {
    // "…/" and "…/index.html" are the same page; a "?" at the end doesn't matter either.
    const plain = request.url.split(/[?#]/)[0];
    const other = plain.endsWith('/') ? `${plain}index.html` : plain.replace(/index\.html$/, '');
    const saved = (await store.match(plain, { ignoreSearch: true })) ?? (await store.match(other, { ignoreSearch: true }));
    return saved ?? new Response(NOT_YET, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
}
