// record.js — what the Machine page gets from the Model page: every part with its shape and place.
//
// WHY not the CAD model itself: to open that, the Machine page would need the whole CAD engine,
// which takes seconds to load. The triangles are ready on the Model page anyway.

/** pictures: what describe() gives for each part. */
export const recordOf = (pictures) => ({
  version: 1,
  saved: Date.now(),
  parts: pictures.map(({ id, name, real, place, volume, min, max, vertices, triangles, normals, lines, faces }) => (real
    ? { id, name, real, place }
    : { id, name, volume, min, max, vertices, triangles, normals, lines, faces: faces.map(({ rims, ...f }) => f) })),
});

// ---- As a text, for the examples that come with the page --------------------------------------

const ARRAYS = { vertices: Float32Array, normals: Float32Array, lines: Float32Array, triangles: Uint32Array };
const bytesToText = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s); };
const textToBytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export const packRecord = (record) => ({
  ...record,
  parts: record.parts.map((part) => ({ ...part, ...Object.fromEntries(Object.keys(ARRAYS).filter((k) => part[k]).map((k) => [k, bytesToText(new Uint8Array(part[k].buffer, part[k].byteOffset, part[k].byteLength))])) })),
});

export const unpackRecord = (packed) => ({
  ...packed,
  parts: packed.parts.map((part) => ({ ...part, ...Object.fromEntries(Object.entries(ARRAYS).filter(([k]) => part[k]).map(([k, Type]) => [k, new Type(textToBytes(part[k]).buffer)])) })),
});
