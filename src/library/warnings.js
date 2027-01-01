// warnings.js — what is hard to make or to handle, and why sizes don't fit together.
//
// WHY warnings and not limits: how small or big something is, is your choice. This only says what you
// run into when you really make it. Only what can't exist is refused, and then it says why.

const mm = (v) => `${Number(v.toPrecision(3))} mm`;
export const LEAST = 0.01; // mm: no size of a shape can be less
export const LINE = 0.4; // mm: the nozzle of most 3D printers, so also the thinnest line they can draw

/** What is hard about a sized part that isn't a coil or magnet, see magnetics.js for those. */
export function partWarnings(kind, v) {
  const list = [];
  const say = (when, text) => { if (when) list.push(text); };
  if (['gear', 'rack', 'ring'].includes(kind)) {
    const [teeth, size, width] = v;
    say(size < 0.5, `Teeth of size ${size} are too fine for most 3D printers. From 0.5 on they come out well.`);
    say(kind === 'gear' && teeth < 13, `With only ${teeth} teeth they get thin at the foot, and it runs less evenly.`);
    say(width < 2 * LINE, `Only ${mm(width)} wide: thin to print, and it slips past its neighbour easily.`);
  }
  if (kind === 'ratchet') say(v[0] < 8, `Only ${mm(v[0])} outside: its little springs are too fine for most 3D printers.`);
  if (kind === 'pulley') say(v[1] < 3, `Belts narrower than ${mm(3)} are hard to buy.`);
  if (kind === 'shaft') {
    say(v[0] < 1, `A rod of ${mm(v[0])} is thin like a needle: it bends easily.`);
    say(v[1] > 40 * v[0], 'Very long for how thin it is: it bends and shakes. The Machine page takes it as stiff.');
  }
  if (kind === 'leadscrew' || kind === 'leadnut') say(v[0] < 3, `Threaded rods thinner than ${mm(3)} are hard to buy with a matching nut.`);
  if (kind === 'screw') say(v[1] > 100, 'Screws longer than 100 mm are rare.');
  return list;
}

/** Why a sized part can't exist with these numbers, in one sentence. */
export function whyNot(kind, v) {
  if (kind === 'coil' || kind === 'coilbox') {
    const [length, turns, wire] = v.slice(kind === 'coil' ? 1 : 3);
    if (!Number.isInteger(turns)) return 'This can’t be made: a coil has whole turns.';
    if (wire >= length) return `This can’t be made: the wire (${mm(wire)}) is thicker than the coil is long (${mm(length)}).`;
    return 'This can’t be made: with its coating the wire doesn’t fit, or the coil gets bigger than 2 metres.';
  }
  if (kind === 'magnet' || kind === 'iron') return 'This can’t be made: its hole must be smaller than its diameter.';
  if (kind === 'gear') return v[3] > (v[0] - 2.6) * v[1] ? `This can’t be made: the hole cuts into the teeth. At most ${mm(Math.floor((v[0] - 2.6) * v[1] * 100) / 100)}.` : 'This can’t be made: a gear needs 5 to 400 whole teeth.';
  if (kind === 'ring') return `This can’t be made: outside it must be at least ${mm(Math.ceil((v[0] + 2.7) * v[1] * 100) / 100)}, or nothing is left around the teeth.`;
  if (kind === 'pulley') return 'This can’t be made: the hole cuts into the teeth, or there are fewer than 10.';
  if (kind === 'ratchet') return 'This can’t be made: the hole must be smaller than 0.4 × the outside, or the teeth have no room.';
  if (kind === 'leadscrew' || kind === 'leadnut') return 'This can’t be made: one turn can move the nut at most 3 × the diameter.';
  return 'These sizes don’t fit together, so this can’t be made.';
}

/** For shapes you draw: sizes that are hard to print. */
export function thinWarning(sizes) {
  const least = Math.min(...sizes.filter((s) => s > 0));
  if (!(least < LINE)) return null;
  return `${mm(least)} is thinner than one line of most 3D printers (${LINE} mm). It may come out thicker, or not at all.`;
}
