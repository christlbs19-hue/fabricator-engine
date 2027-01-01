// record.js — what the Machine page gets from the Model page: every part with its shape and place.
//
// WHY not the CAD model itself: to open that, the Machine page would need the whole CAD engine,
// which takes seconds to load. The triangles are ready on the Model page anyway.

import { learn, specsOf } from '../library/own.js';

/** pictures: what describe() gives for each part. */
export const recordOf = (pictures) => ({
  version: 1,
  saved: Date.now(),
  own: specsOf(pictures.map((p) => p.real)), // the recipes of your own motors
  parts: pictures.map(({ id, name: called, of, real, place, volume, min, max, vertices, triangles, normals, lines, faces, magnet, holds, material }) => {
    const name = of ? `${of.name} · ${called}` : called;
    const also = holds?.length && { holds }; // attached to these parts, see model/attach.js
    const inside = of && { of: { copy: of.copy, key: of.key, ...(of.joins && { joins: of.joins }) } };
    return real
    ? { id, name, real, place, ...inside, ...also }
    : { id, name, ...inside, ...also, volume, min, max, vertices, triangles, normals, lines, faces: faces.map(({ rims, ...f }) => f), ...(magnet && { magnet }), ...(material && { material }) };
  }),
});

// ---- As a text, for files: machines that come with the page, and projects you save ------------
//
// Rounded, because a third of the size loads faster: places to 1/65,000 of the part's own size
// (0.002 mm for a part of 130 mm), directions of the light to half a degree.

const bytesToText = (array) => {
  const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
};
const textToBytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer;
const sizeOf = (min, max, i) => max[i % 3] - min[i % 3] || 1;

export const packRecord = (record) => ({
  ...record,
  parts: record.parts.map((part) => {
    if (part.real) return part;
    const places = (list) => bytesToText(Uint16Array.from(list, (v, i) => Math.min(65535, Math.max(0, Math.round(((v - part.min[i % 3]) / sizeOf(part.min, part.max, i)) * 65535)))));
    const Count = part.vertices.length / 3 > 65535 ? Uint32Array : Uint16Array;
    return { ...part, vertices: places(part.vertices), lines: places(part.lines), normals: bytesToText(Int8Array.from(part.normals, (v) => Math.round(v * 127))), triangles: bytesToText(Count.from(part.triangles)), wide: Count === Uint32Array };
  }),
});

export function unpackRecord(packed) {
  learn(packed.own);
  return { ...packed, parts: packed.parts.map(unpackPart) };
}

function unpackPart(part) {
  if (part.real) return part;
  const places = (text) => Float32Array.from(new Uint16Array(textToBytes(text)), (v, i) => part.min[i % 3] + (v / 65535) * sizeOf(part.min, part.max, i));
  const { wide, ...rest } = part;
  return { ...rest, vertices: places(part.vertices), lines: places(part.lines), normals: Float32Array.from(new Int8Array(textToBytes(part.normals)), (v) => v / 127), triangles: Uint32Array.from(new (wide ? Uint32Array : Uint16Array)(textToBytes(part.triangles))) };
}
