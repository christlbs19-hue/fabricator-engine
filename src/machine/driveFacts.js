// driveFacts.js — what a magnet drive that you built can do: what its coils move, how far and how hard.
//
// Same idea as actuatorFacts.js for motors: no physics engine, so the Model page can say it at once.
// It looks at one moment only, when nothing has moved yet. How far it really swings, and how well a
// crank turns, only the Machine page can tell.

import { spotOf } from '../library/place.js';
import { dot } from '../model/vec.js';
import { nameOf } from './actuatorFacts.js';
import { massOfPiece } from './machineModel.js';
import { Magnetic, Magnets } from './magnets.js';

const number = (v, digits = 2) => String(Number(v.toPrecision(digits)));
const newton = (f) => (f < 0.1 ? `${number(f * 1000)} mN` : `${number(f)} N`);

/** How hard the coils pull the piece that slides, along its way, when each gets what it can take for long: N. */
function pullOn(moving, axis, pieces, stiff) {
  const cores = [];
  const things = pieces.flatMap((piece) => {
    const { coil, magnet, iron, round } = piece.card ?? {};
    const place = (spec) => Object.assign(new Magnetic(spec), { piece, at: spotOf(piece.place, [0, 0, round.length / 2]).map((v) => v / 1000), axis: piece.place.z });
    if (magnet) return [place({ kind: 'magnet', ...magnet })];
    if (iron) return [place({ kind: 'iron', ...iron })];
    if (!coil) return [];
    const winding = place({ kind: 'coil', ...coil });
    if (!coil.core) return [winding];
    const core = place({ kind: 'iron', d: coil.hole, length: coil.length, hole: 0 });
    cores.push([winding, core]);
    return [winding, core];
  });
  const fields = new Magnets(things, { cores, together: (a, b) => stiff(a.piece) === stiff(b.piece) });
  const mine = things.filter((t) => moving.has(t.piece) && t.kind !== 'coil');
  if (!mine.length || !fields.coils.length) return 0;
  const force = () => { fields.magnetise(30); fields.pull(); return mine.reduce((s, t) => s + dot(t.force, axis), 0); };
  fields.reset();
  const rest = force();
  const both = mine.some((t) => t.kind === 'magnet'); // else only one coil at a time can help, but it rests in between
  const each = fields.coils.map((c) => {
    c.strength[0] = c.spec.mostAmps * (both ? 1 : Math.sqrt(fields.coils.length));
    const f = Math.abs(force() - rest);
    c.strength[0] = 0;
    return f;
  });
  return both ? each.reduce((a, b) => a + b, 0) : Math.max(...each);
}

/** made: from analyse(). Gives { base, outputs: [{ out, name, facts }] } like those of motors, or null without coils. */
export function driveOf({ assembled, ways, joints }) {
  const { pieces, tree, springs } = assembled;
  const coils = pieces.filter((p) => p.card?.coil);
  if (!coils.length) return null;
  const base = ways.root(coils[0]);
  const { mostAmps, ohms } = coils[0].card.coil;
  const coil = ['Each coil', `${number(ohms)} Ω, for long at most ${number(mostAmps)} A (${number(mostAmps * ohms)} V)`];
  const roots = [...new Set(tree.map((t) => ways.root(t.piece)))].filter((r) => r !== base && ways.between(base, r));
  const outputs = roots.flatMap((root) => {
    const moves = ways.moves(base, root);
    if (moves.length !== 1 || moves[0].kind === 'ball') return []; // a link that swings on something that moves too
    const [{ name: joint, kind, axis, at }] = moves;
    const mine = tree.filter((t) => ways.root(t.piece) === root).map((t) => t.piece);
    if (mine.every((p) => p.card?.spring)) return [];
    const out = { piece: root, pieces: mine, kind, axis, at, moves };
    const mass = mine.reduce((sum, p) => sum + massOfPiece(p).mass / 1000, 0); // kg
    const stiff = springs.reduce((k, { a, b, own }) => k + (mine.includes(a) || mine.includes(b) ? own.spring.strength * 1000 : 0), 0);
    const range = joints.find((j) => j.name === joint)?.joint.range;
    const pull = kind === 'slides' ? pullOn(new Set(mine), axis, pieces, (p) => ways.root(p)) : 0;
    const facts = [
      ['What moves', nameOf(out)],
      ...(range && kind === 'slides' ? [['Way', `${number(range[1] - range[0])} mm at most`]] : []),
      ...(pull ? [['Pulled by', `about ${newton(pull)}, as long as you like`]] : []),
      ...(stiff ? [['Swings by itself', `about ${number(Math.sqrt(stiff / mass) / 2 / Math.PI)} times per second`]] : []),
      coil,
    ];
    return [{ out, name: nameOf(out), facts }];
  });
  // What turns is what the shaking was made for; then what is called an output, or carries the most
  const rank = ({ out, name }) => (/^Output/.test(name) ? 4 : 0) + (out.kind === 'turns' ? 2 : 0) + (out.pieces.some((p) => p.card?.magnet || p.card?.iron) ? 1 : 0);
  return { base, outputs: outputs.sort((a, b) => rank(b) - rank(a)) };
}
