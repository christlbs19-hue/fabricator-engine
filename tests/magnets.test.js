// Checks coils, magnets and iron: the parts, the forces between them, and machines that use them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { partOf } from '../src/library/catalogue.js';
import { coated, otherKinds, windingOf } from '../src/library/magnetics.js';
import { MU0 } from '../src/machine/magnetField.js';
import { Magnetic, Magnets } from '../src/machine/magnets.js';

const near = (a, b, share, what = 'value') => assert.ok(Math.abs(a - b) <= share * Math.abs(b), `${what}: ${a} instead of ${b}`);

test('coils: resistance and weight are those of so much wire', () => {
  // Wire tables (AWG 38 is 0.101 mm): about 2.16 Ω for a metre at 20 °C
  const coil = windingOf({ hole: 4, length: 6, turns: 200, wire: 0.1 });
  near(coil.ohms / (coil.wound / 1000), 2.19, 0.02, 'Ω per metre');
  assert.equal(coil.layers, Math.ceil(200 / Math.floor(6 / coated(0.1))));
  near(coil.wound, 200 * Math.PI * (4 + coil.outside) / 2, 1e-9, 'length of wire');
  near(partOf('coil-4x6x200x0.1x0').mass, coil.wound * (Math.PI / 4) * 0.01 * 8.96e-3, 1e-9, 'weight');
  // The coat of enamelled wire, IEC 60317-0-1 grade 1: 0.5 mm is at most 0.544, 0.1 mm at most 0.117
  near(coated(0.5), 0.54, 0.01); near(coated(0.1), 0.117, 0.03);
  for (const bad of ['coil-4x6x200.5x0.1x0', 'coil-4x6x200x0.1x2', 'coil-4x1x5x1.5x0', 'coil-4x6x0x0.1x0', 'coilbox-4x4x1x0.1x5x0.1x0', 'coilbox-4x4x1x6x200x0.1', 'coil-4x6x200x0.1', 'magnet-4x4x4x42x0', 'magnet-4x4x0x43x0', 'magnet-4x4x4x42x0', 'iron-0.001x4x0']) assert.equal(partOf(bad), null, bad);
});

test('iron and magnet: one tap makes one out of the other, or turns the poles', () => {
  const iron = partOf('iron-4x4x0');
  const { swap } = otherKinds(iron);
  const magnet = partOf(swap.id);
  assert.deepEqual(magnet.round, iron.round);
  assert.equal(otherKinds(magnet).swap.id, 'iron-4x4x0');
  const other = partOf(otherKinds(magnet).flip.id);
  assert.equal(other.magnet.flip, true);
  assert.equal(otherKinds(other).flip.id, swap.id);
  near(magnet.mass, 7.5e-3 * Math.PI * 4 * 4, 1e-9, 'weight');
  assert.deepEqual(otherKinds(partOf('gear-20x1x6x5')), {});
});

// ---- Forces ------------------------------------------------------------------------------------

const magnet = (more) => new Magnetic({ kind: 'magnet', d: 4, length: 4, hole: 0, tesla: 1.3, flip: false, ...more });
const iron = (d = 4, length = 4, hole = 0) => new Magnetic({ kind: 'iron', d, length, hole });
const coil = (more) => new Magnetic({ kind: 'coil', ...windingOf({ hole: 4, length: 6, turns: 200, wire: 0.1, ...more }) });
const put = (thing, at, axis = [0, 0, 1]) => Object.assign(thing, { at: at.map((v) => v / 1000), axis });
const still = (list, more) => { const m = new Magnets(list, more); m.reset(); m.pull(); return m; };

test('field: right on the axis it is the one of the school book', () => {
  const c = put(coil({ turns: 5, length: 10, hole: 20 }), [0, 0, 0]);
  const m = new Magnets([c, magnet()]);
  for (const z of [0, 3, 5, 20]) {
    const [, , h] = m.fieldOf(c, 0, 0, z / 1000);
    const end = (x) => x / Math.hypot(x, 10.05); // the mean radius of one layer of wire, mm
    near(h, (5 / 0.01) * 0.5 * (end(z + 5) - end(z - 5)), 0.005, `at ${z} mm`);
  }
});

test('force: two magnets far apart are two dipoles, close together as others calculated', () => {
  const moment = (1.3 / MU0) * Math.PI * 4e-6 * 4e-3;
  const b = put(magnet(), [0, 0, 80]);
  still([put(magnet(), [0, 0, 0]), b]);
  near(b.force[2], (-3 * MU0 * moment ** 2) / (2 * Math.PI * 0.08 ** 4), 0.005, 'far');
  // Akoun and Yonnet's way for discs, added up by brute force: 600 × 600 little pieces of charge
  const force = (gap) => {
    const discs = []; // charge on rings, each cut in 1 piece here and 48 there
    for (let i = 0; i < 24; i++) discs.push([0.002 * Math.sqrt((i + 0.5) / 24), (Math.PI * 4e-6 * 1.3) / MU0 / 24]);
    let f = 0;
    for (const [z, sign] of [[gap, -1], [gap + 0.004, 1], [gap + 0.004, 1], [gap + 0.008, -1]]) for (const [r, q] of discs) for (const [s, p] of discs) for (let k = 0; k < 48; k++) {
      const a = (2 * Math.PI * (k + 0.5)) / 48;
      f += (sign * MU0 * q * p * z) / (4 * Math.PI) / 48 / (r * r + s * s - 2 * r * s * Math.cos(a) + z * z) ** 1.5;
    }
    return f;
  };
  for (const gap of [1, 3]) { put(b, [0, 0, 4 + gap]); still([put(magnet(), [0, 0, 0]), b]); near(b.force[2], force(gap / 1000), 0.01, `${gap} mm`); }
  put(b, [0, 0, 5], [0, 0, -1]);
  still([put(magnet(), [0, 0, 0]), b]);
  assert.ok(b.force[2] > 0, 'the same poles push each other away');
});

test('force: iron is pulled as an exact calculation of its surface says', () => {
  // With 160 rings of charge (tools of our own, apart from this code): N, magnet 4 × 4 mm with 1.3 T
  for (const [d, length, gap, right] of [[4, 4, 0.3, -2.471], [4, 4, 2, -0.2155], [4, 1, 1, -0.4817], [4, 8, 1, -0.9595], [8, 4, 1, -1.142], [2, 4, 1, -0.5242], [2, 4, 5, -0.0063]]) {
    const i = put(iron(d, length), [0, 0, 2 + gap + length / 2]);
    still([put(magnet(), [0, 0, 0]), i]);
    near(i.force[2], right, 0.05, `${d} × ${length} mm, ${gap} mm away`);
  }
  const both = [false, true].map((flip) => { const i = put(iron(), [0, 0, 5]); still([put(magnet({ flip }), [0, 0, 0]), i]); return i.force[2]; });
  near(both[0], both[1], 1e-9, 'whichever pole is near');
});

test('force: push and counter-push are equal, wherever they lie', () => {
  const list = [put(magnet(), [0, 0, 0]), put(iron(), [3, 1, 6], [Math.sin(0.3), 0, Math.cos(0.3)]), put(coil(), [-6, 2, 1], [0, 1, 0]), put(magnet({ hole: 2 }), [2, -7, 3])];
  const m = new Magnets(list);
  m.reset();
  m.coils[0].driven = 0.4;
  m.update(1e-4);
  const sum = [0, 0, 0, 0, 0, 0];
  for (const { at, force, torque } of list) force.forEach((f, i) => {
    const [j, k] = [(i + 1) % 3, (i + 2) % 3];
    sum[i] += f;
    sum[i + 3] += torque[i] + at[j] * force[k] - at[k] * force[j];
  });
  for (const s of sum.slice(0, 3)) assert.ok(Math.abs(s) < 1e-12, `left over: ${sum}`);
  for (const s of sum.slice(3)) assert.ok(Math.abs(s) < 0.02 * list.reduce((most, { torque }) => Math.max(most, Math.hypot(...torque)), 0), `turning, left over: ${sum}`);
  assert.ok(Math.hypot(...list[1].force) > 0.001);
});

test('force on iron is what its energy says, beside a magnet too, and between two pieces of iron', () => {
  const c = coil();
  const energy = (list, x, z) => {
    put(list.at(-1), [x, 0, z]);
    const m = new Magnets(list, { cores: list.length > 2 ? [[list[0], list[1]]] : [] });
    m.reset();
    if (list[0] === c) c.strength[0] = 1.5;
    m.magnetise(60);
    m.pull();
    return m.iron.reduce((u, i) => u + i.strength.reduce((s, q, k) => s + 0.5 * MU0 * q * outside(m, i)[k], 0) - (0.5 * MU0 * Math.PI * i.radius ** 2 * i.length * (i.side[0] ** 2 + i.side[1] ** 2)) / i.sideways, 0);
  };
  /** The potential of coils and magnets alone on the rings of a piece of iron. */
  const outside = (m, i) => m.pairs.flatMap((p) => p.near).filter((n) => n.iron === i && n.by.kind !== 'iron').reduce((sum, n) => sum.map((v, k) => v + n.lift[0][k] * n.by.strength[0]), i.strength.map(() => 0));
  for (const [list, x, z, share] of [[[put(magnet(), [0, 0, 0]), iron()], 0, 5.5, 0.03], [[put(magnet(), [0, 0, 0]), iron()], 1, 5.5, 0.06], [[put(c, [0, 0, 0]), put(iron(4, 6), [0, 0, 0]), iron()], 0, 6, 0.06]]) {
    const [up, down] = [energy(list, x, z + 0.02), energy(list, x, z - 0.02)];
    energy(list, x, z);
    near(list.at(-1).force[2], -(up - down) / 0.04e-3, share, `${list.length} things, ${x} mm beside`);
  }
});

test('coils: what goes in as electricity comes out as heat, movement and nothing else', () => {
  for (const core of [false, true]) for (const middle of [magnet(), iron()]) {
    const [a, c] = [put(coil(), [0, 0, 0]), put(middle, [0, 0, 7])];
    const list = core ? [a, c, put(iron(4, 6), [0, 0, 0])] : [a, c];
    const m = new Magnets(list, { cores: core ? [[a, list[2]]] : [] });
    m.reset();
    let [into, heat, work] = [0, 0, 0];
    const dt = 2e-5;
    const round = 0.01; // s: goes to and fro, pushed by hand, while the coil is switched to and fro as well
    for (let t = 0; t < 3 * round; t += dt) {
      const w = (2 * Math.PI) / round;
      c.at[2] = 0.007 + 0.0015 * Math.sin(w * t);
      c.speed[2] = 0.0015 * w * Math.cos(w * t);
      a.volts = 3 * Math.sign(Math.sin(w * t + 1)) + (middle.kind === 'iron' ? 1 : 0);
      m.update(dt);
      if (t < 2 * round) continue; // first until every round is like the last one
      into += a.volts * a.amps * dt;
      heat += a.heat * dt;
      work += c.force[2] * c.speed[2] * dt;
    }
    const least = middle.kind === 'iron' ? 0.02 * heat : 0.05 * Math.abs(work) + 0.002 * heat;
    assert.ok(Math.abs(into - heat - work) < least, `${core ? 'core, ' : ''}${middle.kind}: ${into} J in, ${heat} heat, ${work} work`);
  }
});

test('iron gets full: ten times the current is then far less than ten times the flux', () => {
  const flux = (amps) => {
    const [c, i] = [put(coil({ turns: 400, wire: 0.2, length: 20 }), [0, 0, 0]), put(iron(4, 20), [0, 0, 0])];
    const m = new Magnets([c, i], { cores: [[c, i]] });
    m.reset();
    c.strength[0] = amps;
    m.magnetise();
    return c.linked;
  };
  near(flux(1) / flux(0.1), 10, 0.001, 'far from full');
  assert.ok(flux(100) / flux(10) < 1.3, `full: ${flux(100) / flux(10)}`);
  const most = 2.0106 * Math.PI * 4e-6 * 400; // 2 T through all turns
  assert.ok(flux(100) < most && flux(100) > 0.8 * most, `${flux(100)} of ${most}`);
});
