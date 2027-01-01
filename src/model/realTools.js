// realTools.js — the tools for real parts: add one, put it on something, make room for it.
// Same form as the tools in tools.js.

import { partOf, SIZED_CHOICES, sizedKind } from '../library/catalogue.js';
import { goalFrame, putOn } from '../library/place.js';
import { whyNot } from '../library/warnings.js';
import { add, dot, flatFrame, fromFrame, length, sub, toFrame } from './vec.js';
import { wantsRoom } from '../library/fits.js';
import { goalFor, otherSide } from './goals.js';
import { sizesToFit } from './teeth.js';

/** id: "screw" or "screw-m3x10". What can be chosen about its size, or undefined. */
const choicesOf = (id) => SIZED_CHOICES[sizedKind(id)?.kind ?? id];

/**
 * Add a real part, or put one that is there somewhere else.
 * id: in the library, or the kind of a sized part ("screw"). part: which one to put, or null for a new one.
 * free: { point, normal }: where a new one lies as long as nothing was tapped.
 * along: parts that sit on it and come along, see riders.js.
 * own: { name, puts } if it is one of your own parts, see againstTool.
 */
export function placeTool({ id, part = null, free, own, along = [] }) {
  const sized = own ? undefined : choicesOf(id);
  const start = (own ? null : sizedKind(id))?.values ?? sized?.fields.map((f) => f.value);
  const values = { put: 0, across: 0, up: 0, turn: 0, distance: 0, room: false, joined: false, side: 'this', along: true };
  start?.forEach((v, i) => { values[`size${i}`] = v; });
  const tool = {
    part,
    along,
    hidesChoice: true,
    fit: true,
    goal: null, // where it was put with a tap
    values,
    onto: null, // the own part it was put on, or null
    host: null, // the part it was put on, own or real, or null
    teeth: null, // the tapped spot, if it is put on the teeth of another gear
    spots: null, // { this, other }: the tapped side of a plate and its back
    get card() { return own ?? partOf(sized ? sized.write(...start.map((_, i) => this.values[`size${i}`])) : id); },
    /** What is hard about these sizes, or why they can't be. */
    get warnings() { return !sized ? [] : this.card ? this.card.warnings ?? [] : [whyNot(sizedKind(sized.write(...this.numbers)).kind, this.numbers)]; },
    get numbers() { return start.map((_, i) => this.values[`size${i}`]); },
    get title() { return own ? 'Put against' : part === null ? sized?.name ?? this.card?.name : `Put on: ${partOf(id).name}`; },
    get note() {
      if (this.teeth) return 'Its teeth fit into those of the other one. Tap another side of that one to bring it there. It still needs a shaft.';
      if (this.goal) return 'Drag the arrows, or tap another place.';
      return part === null ? 'Tap where it goes: a face, a hole or a shaft.' : 'Tap where it goes: a face, a hole or a shaft.';
    },
    get choices() {
      const { puts } = this.card ?? { puts: [] };
      return [
        ...(sized?.fields ?? []).flatMap((f, i) => (f.options && !f.named ? [{ key: `size${i}`, label: f.label, options: f.options }] : [])),
        ...(this.goal && puts.length > 1 ? [{ key: 'put', label: 'How', options: puts.map((p, i) => [i, p.name]) }] : []),
        ...(this.spots?.other ? [{ key: 'side', label: 'Which side', options: [['this', 'On this side'], ['other', 'On the other side']] }] : []),
        ...(this.onto === null ? [] : own ? [{ key: 'joined', label: 'One part or two', options: [[false, 'Stays two parts'], [true, 'Join as one']] }]
          : [{ key: 'room', label: 'Room in the part below', options: [[true, 'Cut room for it'], [false, 'Leave as it is']] }]),
        ...(along.length ? [{ key: 'along', label: 'What sits on it', options: [[true, along.length > 1 ? `${along.length} parts on it too` : 'The part on it too'], [false, 'Only this']] }] : []),
      ];
    },
    get fields() {
      const sizes = (sized?.fields ?? []).flatMap((f, i) => (f.named ? [{ key: `size${i}`, label: f.label, options: f.options }] : f.options ? [] : [{ key: `size${i}`, label: f.label, unit: f.unit ?? 'mm', min: f.min, step: f.step }]));
      if (!this.goal) return sizes;
      return [...sizes, { key: 'across', label: 'Sideways' }, { key: 'up', label: Math.abs(this.goal.normal[2]) > 0.9 ? 'Back' : 'Up' },
        { key: 'distance', label: 'Away from it' }, { key: 'turn', label: 'Turn', unit: 'degrees', step: 15 }];
    },
    get place() {
      const goal = this.goal ?? free;
      if (!this.card || !goal) return null;
      const { puts } = this.card;
      // On the ground: the way in which it stands by itself (not sunk in), else its underside.
      const put = this.goal ? puts[this.values.put] : puts.filter((p) => p.dir[2] < -0.9 && !p.into).sort((a, b) => a.at[2] - b.at[2])[0] ?? { at: [0, 0, 0], dir: [0, 0, -1] };
      return putOn({ ...put, gap: this.goal ? put.gap : 0 }, goal, this.values);
    },
    arrows() {
      if (!this.goal) return [];
      const frame = goalFrame(this.goal);
      const at = () => add(add(add(frame.origin, frame.x, this.values.across), frame.y, this.values.up), frame.normal, this.values.distance);
      return [['across', frame.x, 'x'], ['up', frame.y, 'y'], ['distance', frame.normal, 'main']].map(([key, direction, color]) => ({
        at, direction, color, value: () => this.values[key], onDrag: (mm) => ({ [key]: mm }),
      }));
    },
    changed(key) {
      if (this.teeth && key.startsWith('size')) this.sitOn(this.teeth); // more teeth: further away
      if (key === 'side') this.sitOn(this.spots[this.values.side]);
      if (key === 'put' && this.onto !== null && !own) this.values.room = wantsRoom(this.card, this.card.puts[this.values.put]);
    },
    /** What it takes to make room, see do_room, or null. */
    get room() {
      if (!this.values.room || this.onto === null) return null;
      return { space: this.card.bearing ? 0.1 : 0.2, screws: 'through', wires: true };
    },
    /** A tap on the model or on the ground. Returns false if that is no place for it. */
    useSpot(spot, snap) {
      const other = spot.picture?.real || part !== null && part === spot.part ? null : otherSide(spot);
      this.spots = { this: { ...spot, snap }, other: other && { ...other, snap } };
      // A caster rolls on the floor, so tapping the top of a plate means under it.
      this.values.side = this.spots.other && this.card?.moves?.ball && spot.face.normal[2] > 0.9 ? 'other' : 'this';
      return this.sitOn(this.spots[this.values.side]);
    },
    sitOn(spot) {
      const other = spot.picture?.real ? partOf(spot.picture.real) : null;
      if (sized && this.card && other) {
        const fits = sizesToFit(this.card, start.map((_, i) => this.values[`size${i}`]), other, spot.picture.place, spot.hit.point);
        if (fits && partOf(sized.write(...fits))) fits.forEach((v, i) => { this.values[`size${i}`] = v; });
      }
      const found = this.card && goalFor(this.card, spot);
      if (!found) return false;
      this.goal = found.goal;
      this.teeth = found.teeth ? spot : null;
      this.onto = spot.picture && !spot.picture.real && !spot.whole ? spot.part : null; // no holes in a saved actuator
      this.host = spot.picture ? spot.part ?? null : null;
      Object.assign(this.values, { put: found.put, across: found.across, up: found.up, turn: found.turn ?? 0, distance: 0 });
      // A shaft goes through the hole, not only up to it
      const { shaft, puts } = own ? { puts: [] } : this.card;
      if (shaft && found.deep && puts[found.put].slides) this.values.distance = -Math.min(found.deep, partOf(this.card.id).solid[0].length);
      this.values.room = !own && this.onto !== null && (wantsRoom(this.card, this.card.puts[found.put]) || Boolean(this.card.screw && spot.face?.kind === 'flat'));
      if (this.onto === null) this.values.joined = false;
      return true;
    },
    step() {
      const { card, place, room, host } = this;
      const on = { ...(this.goal && host !== null && host !== part && { on: host }), ...(along.length && this.values.along && { along }) };
      if (own) return this.goal && { type: 'against', part, place, joined: this.values.joined ? this.onto : null, ...on };
      if (part === null) return card && { type: 'real', real: card.id, place, ...(room && { room }), ...on };
      return this.goal && place && { type: 'place', part, place, ...(sized && { real: card.id }), ...(room && { room }), ...on };
    },
  };
  return tool;
}

/** The point of a flat face that a finger means: on a middle line if that is near, else on whole mm. */
function meant(face, touched) {
  const frame = flatFrame(face.centre, face.normal);
  const spot = toFrame(frame, touched).slice(0, 2).map((v, i) => (Math.abs(v) < 0.15 * face.size[i] ? 0 : Math.round(v)));
  return fromFrame(frame, spot);
}

/**
 * Put an own part against something else: this side of it, or its hole or post, goes to where you
 * tap. face: which side, see describe.js. touched: the point of it that was tapped, or null: of a flat
 * side, that point lands on the place. Close to a middle line it means that line. Returns a tool, or null if this side can't be used.
 */
export function againstTool(part, name, face, picture, along = [], touched = null) {
  const back = (v) => v.map((x) => -x);
  let puts;
  if (face.kind === 'flat') puts = [{ name: 'This side', at: touched ? meant(face, touched) : face.centre, dir: face.normal }];
  else if (face.kind === 'round') {
    const ends = [{ at: face.base, dir: back(face.axis) }, { at: add(face.base, face.axis, face.height), dir: face.axis }];
    if (face.hole) puts = ends.map((e, i) => ({ ...e, kind: 'axis', name: i ? 'Other way round' : 'This way round' }));
    else {
      // A post that grows out of the part has only one free end.
      const free = ends.filter(({ at, dir }) => picture.faces.some((f) => f.kind === 'flat' && length(sub(f.centre, at)) < 0.05 && dot(f.normal, dir) > 0.999));
      puts = (free.length ? free : ends).flatMap((tip) => {
        const root = ends.find((e) => e.dir !== tip.dir);
        return [{ ...tip, name: 'On its end' }, { at: root.at, dir: tip.dir, kind: 'axis', into: true, name: 'Pushed in' }];
      });
    }
  } else return null;
  return placeTool({ part, along, own: { name, puts, holes: [] } });
}

/** Another size for a screw, gear or shaft that is there already. It stays where it is. */
export function sizeTool(part, id, place) {
  const tool = placeTool({ id, part });
  Object.defineProperties(tool, {
    title: { value: choicesOf(id).name }, note: { value: 'Its place stays the same.' }, useSpot: { value: undefined }, hidesChoice: { value: false },
  });
  tool.step = () => (tool.card && tool.card.id !== id ? { type: 'place', part, place, real: tool.card.id, called: 'Other size' } : null);
  return tool;
}

/** Cut the room for real parts out of the own parts around them. */
export function roomTool(parts, ids) {
  const cards = ids.map(partOf);
  const screws = cards.some((c) => c.screw || c.holes.length);
  return {
    title: 'Make room for it',
    get note() {
      const what = 'Cuts exactly what is in the way out of your own parts. ';
      if (!screws || this.values.screws === 'none') return `${what}Printed parts need about 0.2 mm of air.`;
      return what + (this.values.screws === 'bite' ? 'The screw cuts its own thread into the plastic: 2.5 mm for an M3 screw.' : 'The screws slide through, for example 3.4 mm for M3. Then they need a nut or a thread behind.');
    },
    values: { space: cards.some((c) => c.bearing) ? 0.1 : 0.2, screws: 'through', wires: true },
    choices: [
      ...(screws ? [{ key: 'screws', label: 'Screw holes', options: [['through', 'Slide through'], ['bite', 'Screws bite'], ['none', 'No holes']] }] : []),
      ...(cards.some((c) => c.passage) ? [{ key: 'wires', label: 'Wires', options: [[true, 'Room for wires'], [false, 'No']] }] : []),
    ],
    fields: [{ key: 'space', label: 'Air around it', min: 0, step: 0.05 }],
    step() { return { type: 'room', parts, ...this.values }; },
  };
}
