// storage.js — keeps the model on this device, so closing the page loses nothing.
// WHY IndexedDB and not localStorage: a model can be bigger than localStorage allows.

const open = () => new Promise((resolve, reject) => {
  const request = indexedDB.open('fabricator-model', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('models');
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function use(mode, action) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('models', mode);
      const request = action(transaction.objectStore('models'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export const saveModel = (text) => use('readwrite', (store) => store.put(text, 'current'));
export const loadModel = () => use('readonly', (store) => store.get('current'));

/** The same model for the Machine page: only shapes and places (see machine/record.js). */
export const saveRecord = (record) => use('readwrite', (store) => store.put(record, 'machine'));
export const loadRecord = () => use('readonly', (store) => store.get('machine'));
