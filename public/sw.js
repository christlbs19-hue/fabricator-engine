// sw.js — a service worker: it sits between the pages and the internet.
//
// Files in /assets/ never change (a new version gets a new name), so a saved copy is
// always right. Pages themselves come from the internet first, so updates show up
// at once, and from the saved copy only when offline.

const STORE = 'fabricator-files';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.includes('/assets/')) event.respondWith(savedFirst(request));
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

async function internetFirst(request) {
  const store = await caches.open(STORE);
  try {
    const fresh = await fetch(request);
    if (fresh.ok) await store.put(request.url, fresh.clone());
    return fresh;
  } catch (error) {
    const saved = await store.match(request.url);
    if (saved) return saved;
    throw error;
  }
}
