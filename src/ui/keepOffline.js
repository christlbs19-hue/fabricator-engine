// keepOffline.js — saves this page's files on the device after the first visit.
//
// WHY: the physics engine is almost 2 MB and the CAD engine 7 MB. Saved files open
// at once next time, even without internet. sw.js hands them out.

const STORE = 'fabricator-files';

async function save() {
  await navigator.serviceWorker.register('./sw.js');
  const store = await caches.open(STORE);
  const wanted = performance.getEntriesByType('resource')
    .map((entry) => entry.name.split('#')[0])
    .filter((url) => url.startsWith(location.origin) && url.includes('/assets/'));
  for (const url of new Set(wanted)) {
    if (await store.match(url)) continue;
    await store.add(url);
    // File names end in a code that changes with the content (engine-a1B2c3D4.wasm).
    // Once the new version is saved, older ones only waste space.
    const family = (u) => u.replace(/-[\w-]{8}(\.\w+)$/, '$1');
    for (const { url: old } of await store.keys()) {
      if (old !== url && family(old) === family(url)) await store.delete(old);
    }
  }
}

export function keepOffline() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  // Only a speed-up: if the device refuses, everything still works.
  save().catch((error) => console.info('Not saved for offline use:', error.message));
}
