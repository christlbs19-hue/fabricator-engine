// zip.js — packs files into one .zip, without making them smaller. That needs only a few lines.

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const checksum = (bytes) => { let c = 0xffffffff; for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/** files: { name: text or Uint8Array }. Returns a Uint8Array. */
export function zip(files) {
  const encode = new TextEncoder();
  const parts = [];
  const list = [];
  let place = 0;
  const numbers = (...pairs) => {
    const bytes = new Uint8Array(pairs.reduce((s, [size]) => s + size, 0));
    const view = new DataView(bytes.buffer);
    let at = 0;
    for (const [size, value] of pairs) { if (size === 2) view.setUint16(at, value, true); else view.setUint32(at, value, true); at += size; }
    return bytes;
  };
  const put = (...chunks) => { for (const c of chunks) { parts.push(c); place += c.length; } };
  for (const [name, content] of Object.entries(files)) {
    const title = encode.encode(name);
    const data = typeof content === 'string' ? encode.encode(content) : content;
    // version, names are UTF-8, not compressed, time and date (1 January 2025), checksum, sizes
    const facts = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x5a21], [4, checksum(data)], [4, data.length], [4, data.length], [2, title.length], [2, 0]];
    list.push([numbers([4, 0x02014b50], [2, 20], ...facts, [2, 0], [2, 0], [2, 0], [4, 0], [4, place]), title]);
    put(numbers([4, 0x04034b50], ...facts), title, data);
  }
  const start = place;
  for (const entry of list) put(...entry);
  put(numbers([4, 0x06054b50], [2, 0], [2, 0], [2, list.length], [2, list.length], [4, place - start], [4, start], [2, 0]));
  const result = new Uint8Array(place);
  let at = 0;
  for (const p of parts) { result.set(p, at); at += p.length; }
  return result;
}
