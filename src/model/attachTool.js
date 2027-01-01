// attachTool.js — "Attach": choose what goes along, and with what. The making is in attach.js.

import { partOf } from '../library/catalogue.js';

const THIN = 1; // mm: a printed rod thinner than this breaks easily

const cardOf = (picture) => (picture.real ? partOf(picture.real) : null);
/** Magnets and iron come first: in an actuator of your own they are what moves. A motor turns its shaft. */
const isCore = (picture) => Boolean(picture.magnet || cardOf(picture)?.magnet || cardOf(picture)?.iron);
const canMove = (picture) => isCore(picture) || Boolean(cardOf(picture)?.motor);

/** parts: [[id, { name, picture }]]. Gives the ids of what something can be attached to, the best ones first. */
export const coresOf = (parts) => [...parts].filter(([, p]) => canMove(p.picture)).sort(([, a], [, b]) => isCore(b.picture) - isCore(a.picture)).map(([id]) => id);

/**
 * parts: of the scene. chosen: ids. If those are a core, or a whole saved actuator, you tap what should go
 * along with it. Otherwise they are what goes along, and the nearest core is filled in already.
 */
export function attachTool(parts, chosen) {
  const inside = coresOf(chosen.map((id) => [id, parts.get(id)]));
  const startsAtCore = inside.length > 0;
  const middle = ({ picture: { min, max } }) => min.map((v, i) => (v + max[i]) / 2);
  const far = (a, b) => Math.hypot(...middle(parts.get(a)).map((v, i) => v - middle(parts.get(b))[i]));
  const cores = coresOf(parts).filter((id) => startsAtCore || !chosen.includes(id));
  const kind = (id) => (isCore(parts.get(id).picture) ? 0 : 1e6);
  const to = startsAtCore ? inside[0] : [...cores].sort((a, b) => kind(a) + far(a, chosen[0]) - kind(b) - far(b, chosen[0]))[0] ?? null;
  const thickness = (id) => {
    if (id === null) return 2;
    const { min, max } = parts.get(id).picture;
    return Number(Math.min(6, Math.max(THIN, 0.35 * Math.min(...max.map((v, i) => v - min[i])))).toFixed(1));
  };
  const nameOf = (id) => parts.get(id)?.name ?? 'part';
  return {
    title: 'Attach',
    wantsPart: true,
    items: startsAtCore ? [] : [...chosen],
    values: { to, how: 'rod', rod: thickness(to) },
    get note() {
      const { to: core, how, rod } = this.values;
      if (!this.items.length) return `Tap what should go along with “${nameOf(core)}”.`;
      if (core === null) return 'Now tap what it should go along with.';
      const what = `${this.items.length > 1 ? `${this.items.length} parts go` : `“${nameOf(this.items[0])}” goes`} along with “${nameOf(core)}”.`;
      if (how === 'none') return `${what} If they don’t touch, nothing holds them together in reality: you have to make that yourself.`;
      return `${what} If they don’t touch, a rod is made between them, with a slot where it goes through a tube.${rod < THIN ? ' This rod is very thin: printed, it breaks easily.' : ''}`;
    },
    get choices() {
      return [{ key: 'how', label: 'How', options: [['rod', 'With a rod'], ['none', 'No rod']] }];
    },
    get fields() {
      const ids = [...new Set([...cores.slice(0, 8), this.values.to])].filter((id) => id !== null && !this.items.includes(id));
      return [
        ...(ids.length > 1 ? [{ key: 'to', label: 'Goes along with', options: ids.map((id) => [id, nameOf(id)]) }] : []),
        ...(this.values.how === 'rod' ? [{ key: 'rod', label: 'Thickness', min: 0.1 }] : []),
      ];
    },
    /** A tap on a part. */
    take(id) {
      if (!startsAtCore) { if (!this.items.includes(id)) this.values.to = id; return; }
      if (id === this.values.to) return;
      this.items = this.items.includes(id) ? this.items.filter((i) => i !== id) : [...this.items, id];
    },
    step() {
      const { to: core, how, rod } = this.values;
      return this.items.length && core !== null ? { type: 'attach', parts: [...this.items], to: core, rod: how === 'rod' ? rod : null } : null;
    },
  };
}
