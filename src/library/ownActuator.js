// ownActuator.js — an actuator you built and saved: several parts that count as one in the library.
//
// Its recipe holds all parts with their places, seen from the actuator's own middle. When you use it,
// all of them go into the model, so physics, load, circuit and shopping list stay exact: a saved
// gearbox isn't replaced by a number for "how strong". They only stay together (see part.of in
// model/modeler.js).
//
//   { id, name, parts: [{ key, name, real, place } or { key, name, shape }], on?, joins?, card, facts, picture }
//   shape: the exact shape as text. key: which part it is, the same after you changed the actuator.
//   on: key of the part it sits on. joins: what you set by hand on the Joints tab, with keys.
//   kit: the numbers it was made with, if "Make an actuator" built it.
//   card: its rough shape and ways to put it down, like any part of the library (see catalogue.js)

import { cleanMagnet } from './ownMagnet.js';
import { cleanMaterial } from '../parts/materials.js';

const LEAST = 1;
const MOST = 400; // parts: more than anyone can build here, but no file can stop the page
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e5;
const whole = (v) => { need(Number.isInteger(v) && v >= 0); return v; };
const spot = (v) => Array.isArray(v) && v.length === 3 && v.every(isNumber) && v.map(Number);
const need = (v) => { if (!v) throw new Error('not an actuator'); return v; };
const words = (v, most = 60) => String(v ?? '').replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim().slice(0, most); // eslint-disable-line no-control-regex
const placeOf = (p) => ({ at: need(spot(p?.at)), x: need(spot(p.x)), y: need(spot(p.y)), z: need(spot(p.z)) });

const solid = (s) => {
  const color = /^#[0-9a-f]{6}$/i.test(s.color) ? { color: s.color } : {};
  if (s.kind === 'box') return { kind: 'box', min: need(spot(s.min)), max: need(spot(s.max)), ...color };
  if (s.kind === 'ball') return { kind: 'ball', at: need(spot(s.at)), d: need(isNumber(s.d) && s.d), ...color };
  need(s.kind === 'rod' && isNumber(s.d) && isNumber(s.length) && s.d > 0 && s.length > 0);
  return { kind: 'rod', from: need(spot(s.from)), axis: need(spot(s.axis)), d: s.d, length: s.length, bore: 0, ...color };
};
const list = (v) => need(Array.isArray(v) && v.length <= MOST && v);
const put = (p) => ({ name: words(p.name, 40), at: need(spot(p.at)), dir: need(spot(p.dir)), ...(p.into && { into: true }) });
const hole = (h) => ({ at: need(spot(h.at)), dir: need(spot(h.dir)), d: need(isNumber(h.d) && h.d), length: need(isNumber(h.length) && h.length), screw: need([2, 2.5, 3, 4, 5].includes(h.screw) && h.screw) });

/** What "Make an actuator" was told, see model/kitTool.js: so its numbers can be changed later. */
const NUMBERS = ['times', 'size', 'width', 'lead', 'travel', 'd', 'gap', 'turns', 'wire', 'tempo', 'coils', 'magnets'];
const numbers = (kit) => {
  need(['planetary', 'pair', 'screw', 'magnets', 'flat', 'circle'].includes(kit.kind));
  const given = (keys, read) => Object.fromEntries(keys.filter((k) => kit[k] !== undefined).map((k) => [k, read(kit[k])]));
  if (kit.kind === 'magnets') need(['magnet', 'iron'].includes(kit.middle) && ['none', 'rod', 'crank', 'steps'].includes(kit.out));
  return {
    kind: kit.kind, ...given(['motor'], (v) => words(v, 80)), ...given(NUMBERS, (v) => need(isNumber(v) && v > 0 && v <= 5000 && v)),
    ...given(['disc', 'closed', 'core', 'springs'], Boolean), ...given(['middle', 'out'], (v) => words(v, 10)),
  };
};

/** Only what belongs in a recipe, checked: it may come from a file of somebody else. */
export function cleanActuator({ name, parts, joins, card, facts, picture, kit }) {
  need(Array.isArray(parts) && parts.length >= LEAST && parts.length <= MOST);
  const { moves } = card;
  return {
    name: words(name, 50) || 'My actuator',
    parts: parts.map(({ key, name: called, real, place, shape, on, room, magnet, holds, material }) => ({
      key: whole(key), name: words(called) || 'Part',
      ...(real ? { real: words(real, 80), place: placeOf(place) } : { shape: need(typeof shape === 'string' && shape), ...(cleanMagnet(magnet) && { magnet: cleanMagnet(magnet) }), ...(material && cleanMaterial(material) && { material: cleanMaterial(material) }) }),
      ...(Number.isInteger(on) && { on }), ...(Array.isArray(holds) && holds.length && { holds: holds.filter(Number.isInteger).slice(0, MOST) }), ...(room && { room: { space: Math.min(5, Math.max(0, Number(room.space) || 0)), screws: ['through', 'bite', 'none'].includes(room.screws) ? room.screws : 'none', wires: Boolean(room.wires) } }),
    })),
    ...(joins && Object.keys(joins).length && { joins: Object.fromEntries(Object.entries(joins).slice(0, MOST).filter(([id, j]) => /^\d+( moves| twin)?\|\d+( moves| twin)?$/.test(id) && ['fixed', 'turns', 'slides', 'loose'].includes(j?.kind)).map(([id, { kind, along }]) => [id, { kind, ...(['out', 'long', 'x', 'y', 'z'].includes(along) && { along }) }])) }),
    card: {
      solid: list(card.solid).map(solid), holes: list(card.holes ?? []).map(hole), puts: list(card.puts).map(put), mass: need(isNumber(card.mass) && card.mass),
      ...(moves && { moves: { solid: list(moves.solid).map(solid), at: need(spot(moves.at)), axis: need(spot(moves.axis)), ...(moves.slides && { slides: need(moves.slides.every(isNumber) && moves.slides.slice(0, 2)) }) } }),
    },
    ...(kit && { kit: numbers(kit) }),
    facts: list(facts ?? []).map(([a, b]) => [words(a), words(b, 200)]),
    ...(typeof picture === 'string' && /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(picture) && picture.length < 60000 && { picture }),
  };
}

/** The card of a saved actuator, so the library, "Put on" and "Make room" treat it like any part. */
export function ownActuatorCard({ id, name, parts, joins, card, facts, picture }) {
  const real = parts.filter((p) => p.real).length;
  return {
    bores: [], id, name, group: 'motors', mine: true, made: parts, from: 'own', facts, picture, joins, ...card,
    words: 'my own actuator saved gearbox joint',
    about: `Your own actuator, ${parts.length} ${parts.length > 1 ? 'parts' : 'part'}: ${real} from the library and ${parts.length - real} of your own. On the Machine page all of them move and carry load.`,
  };
}
