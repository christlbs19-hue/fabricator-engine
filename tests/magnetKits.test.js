// "Make an actuator" with two coils: does it fit together, move by itself, and do what it says?
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { partOf } from '../src/library/catalogue.js';
import { learn, specOf } from '../src/library/own.js';
import { HERE } from '../src/library/place.js';
import { MachineSim } from '../src/machine/machineSim.js';
import { crawlerOf } from '../src/machine/crawl.js';
import { searching, trying } from '../src/machine/measure.js';
import { Rhythm } from '../src/machine/rhythm.js';
import { buildKit } from '../src/model/actuatorKits.js';
import { START } from '../src/model/kitTool.js';
import { GOOD_FLAT } from '../src/model/flatKit.js';
import { goodFor } from '../src/model/magnetKits.js';
import { factsAbout, lookInside, makeActuator } from '../src/model/makeActuator.js';
import { loadMujoco } from '../src/physics/loadMujoco.js';
import { Builder } from './machineHelp.js';

const mujoco = await loadMujoco();
const valuesOf = (more) => ({ ...START, kind: 'magnets', ...goodFor({ middle: 'magnet', out: 'none', ...more }), ...more });

function make(more = {}) {
  const b = new Builder();
  const made = buildKit(b, valuesOf(more));
  const found = lookInside(b.record().parts);
  const inside = found.assembled.contacts.filter((c) => c.deep > 0).map((c) => `${c.a.part.name} in ${c.b.part.name}: ${c.deep}`);
  assert.deepEqual(inside, [], 'nothing sits in anything else');
  return { b, made, found, facts: Object.fromEntries(factsAbout(found)) };
}
/** Runs it as it comes, or with another rhythm, until it repeats itself. */
function run({ b }, rhythm = {}) {
  const sim = new MachineSim(mujoco, b.record(), { stand: 'table' });
  Object.assign(sim.settings.rhythm, rhythm);
  const each = trying(sim);
  let step = each.next();
  while (!step.done) step = each.next();
  const { speed, volts } = sim.settings.rhythm;
  const bumps = sim.bumps().filter((x) => x.force > 0.001).length;
  sim.delete();
  return { ...step.value, speed, volts, bumps };
}

test('a magnet on springs goes much further at its own speed, and the page starts there', () => {
  const kit = make({ springs: true });
  assert.match(kit.facts['Swings by itself'], /5\d times/);
  const own = run(kit);
  assert.ok(own.speed > 48 && own.speed < 56, `starts at ${own.speed}`);
  const slow = run(kit, { speed: 25 });
  assert.ok(own.far > 2 * slow.far && own.far > 0.002, `${own.far} and ${slow.far}`);
  assert.ok(own.hot < 1, 'it can stay on');
});

test('an iron rod is pulled into the coils in turns, without getting too hot', () => {
  const m = run(make({ middle: 'iron' }), { speed: 5 });
  assert.ok(m.far > 0.0039 && m.far < 0.0042, `all the way: ${m.far}`);
  assert.ok(m.hot < 1);
});

test('steps: every round of the coils turns the shaft by at least what it promises', () => {
  for (const middle of ['magnet', 'iron']) {
    const kit = make({ middle, out: 'steps' });
    const degrees = Number(kit.made.facts[0][1].match(/\d+/)[0]);
    const m = run(kit, { speed: 5 });
    const each = (Math.abs(m.spin) / 5) * 360;
    assert.ok(each > degrees - 1 && each < degrees + 25, `${middle}: ${each}° for a round, it says ${degrees}°`);
    assert.equal(m.bumps, 0, middle);
  }
});

test('crank: starts by itself, and one round of the coils is one turn', () => {
  for (const middle of ['magnet', 'iron']) {
    const m = run(make({ middle, out: 'crank' }));
    assert.ok(Math.abs(Math.abs(m.spin) - m.speed) < 0.05 * m.speed, `${middle}: ${m.spin} turns for ${m.speed} rounds`);
    assert.ok(m.hot < 1 && !m.bumps);
  }
});

test('the pull it promises is the pull that the simulation finds', () => {
  for (const middle of ['magnet', 'iron']) {
    const kit = make({ middle });
    const said = Number(kit.facts['Pulled by'].match(/[\d.]+/)[0]) / 1000; // mN
    const sim = new MachineSim(mujoco, kit.b.record(), { stand: 'table' });
    const { coil: { spec } } = sim.magnets.coils[0];
    const share = middle === 'iron' ? Math.SQRT2 : 1;
    Object.assign(sim.settings.rhythm, { speed: 1, volts: spec.mostAmps * spec.ohms * share });
    sim.advance(0.002); // the current is there, and it has hardly moved
    const [slider] = sim.magnets.sliders;
    const force = Math.abs(slider.thing.force[0]);
    assert.ok(Math.abs(force - said) < 0.08 * said, `${middle}: ${force} and ${said}`);
    sim.delete();
  }
});

test('saved as an actuator: it keeps its numbers, and everything still moves', () => {
  const { b, found, made } = make({ out: 'steps' });
  const parts = b.record().parts;
  const { spec } = makeActuator({ name: 'My drive', parts, shapes: b.m.pack(parts.map((p) => p.id), HERE), place: HERE, kit: valuesOf({ out: 'steps' }), found, more: made.facts });
  learn([spec]);
  assert.equal(specOf(spec.id).kit.out, 'steps');
  const card = partOf(spec.id);
  assert.ok(card.moves && card.puts.some((p) => p.name === 'Standing') && card.facts.some(([k]) => k === 'One round of the coils'));
  const other = new Builder();
  other.real(spec.id);
  const m = run({ b: other }, { speed: 5 });
  assert.ok(Math.abs(m.spin) > 0.3, `${m.spin} turns per second`);
});

test('what can’t be built says why', () => {
  const no = (more, words) => assert.throws(() => make(more), words);
  no({ out: 'rod', core: true }, /iron core/);
  no({ d: 3, out: 'rod', middle: 'iron' }, /too small for a rod/);
  no({ turns: 20 }, /narrower than C/);
  no({ d: 8, turns: 300, wire: 0.2, gap: 1, out: 'crank' }, /has to move further/);
});

test('any size that can be typed either fits together or says why', () => {
  let seed = 7;
  const any = (list) => { seed = (seed * 16807) % 2147483647; return list[seed % list.length]; };
  let good = 0;
  for (let i = 0; i < 24; i++) {
    const out = any(['none', 'rod', 'crank', 'steps']);
    const more = { middle: any(['magnet', 'iron']), out, d: any([2, 3, 4, 5.5, 7, 12, 20]), gap: any([0.5, 1, 1.5, 2.5, 4, 6]), turns: any([60, 200, 500, 1200]), wire: any([0.08, 0.1, 0.2, 0.4]), springs: ['none', 'rod'].includes(out) && any([true, false]), tempo: any([10, 50, 200]) };
    const what = JSON.stringify(more);
    try {
      const { found } = make(more);
      good++;
      assert.ok(found.outputs.length, `nothing moves: ${what}`);
      assert.equal(found.assembled.stuck.length, 0, what);
    } catch (error) { assert.equal(error.name === 'AssertionError' ? error.message : 'ok', 'ok', what); if (error.constructor.name !== 'ModelError') throw new Error(`${what}: ${error.stack}`); }
  }
  assert.ok(good > 8, `${good} of 24 can be built`);
});

// ---- Flat, and crawling ----

const flat = (more = {}) => make({ kind: 'flat', ...GOOD_FLAT, ...more });
const finish = (each) => { let step = each.next(); while (!step.done) step = each.next(); return step.value; };
/** A machine that stands free, with other numbers for its rhythm. how: the rhythm to change to. */
function loose({ b }, how, more = {}) {
  const sim = new MachineSim(mujoco, b.record(), { stand: 'free' });
  Object.assign(sim.settings.rhythm, Rhythm.change(sim.magnets, sim.settings.rhythm, how), more);
  return sim;
}

test('flat: a thin magnet slides over two coils in its groove, and stays cool', () => {
  for (const more of [{}, { d: 4, turns: 100, wire: 0.1 }, { d: 3, turns: 60, wire: 0.08, gap: 0.5 }, { d: 8, turns: 300, wire: 0.1, gap: 2 }]) {
    const kit = flat(more);
    const gap = more.gap ?? 1;
    const [j, ...others] = kit.found.assembled.joints;
    assert.equal(others.length, 0);
    assert.equal(j.kind, 'slides');
    assert.ok(Math.abs(Math.abs(j.axis[0]) - 1) < 1e-9, 'along the coils');
    for (const [k, sign] of [[0, -1], [1, 1]]) assert.ok(Math.abs(j.range[k] - sign * gap) < 0.1, `${j.range}`);
    const all = kit.b.m.parts.map((p) => kit.b.m.describe(p));
    assert.ok(Math.max(...all.map((p) => p.max[2])) - Math.min(...all.map((p) => p.min[2])) < 6, 'flat');
    if (more.d === 3) continue; // so weak that it needs a machine of its own weight
    const m = run(kit, { speed: 20 });
    assert.ok(m.far > 1.8 * gap / 1000, `d ${more.d}: ${m.far}`);
    assert.ok(m.hot < 1);
  }
});

test('a magnet in a square pocket, or in a groove that is far too wide, does not slide', () => {
  for (const [long, wide] of [[5.4, 5.4], [12, 9]]) {
    const b = new Builder();
    const block = b.plate(20, 14, 5);
    b.m.commit({ type: 'extrude', part: block, frame: { origin: [0, 0, 5], x: [1, 0, 0], y: [0, 1, 0], normal: [0, 0, 1] }, shapes: [{ kind: 'rectangle', x: 0, y: 0, width: long, height: wide, angle: 0 }], distance: -2 });
    b.real('magnet-5x1x0x42x0', { ...HERE, at: [0, 0, 3] });
    assert.equal(lookInside(b.record().parts).assembled.joints.length, 0, `${long} × ${wide}`);
  }
});

test('crawl: uneven pushes bring it over the ground, both ways; even ones and a table don’t', () => {
  const kit = flat();
  const speed = {};
  for (const back of [false, true]) {
    const sim = loose(kit, 'crawl', { back });
    const { crawl, hot } = finish(trying(sim, { crawls: 1.2 }));
    assert.ok(hot < 1);
    speed[back] = crawl;
    sim.delete();
  }
  assert.ok(speed.false * speed.true < 0, 'the other way');
  assert.ok(Math.min(...Object.values(speed).map(Math.abs)) > 0.004, JSON.stringify(speed));
  // Even pushes with a load on it: it only shakes
  const { b } = kit;
  b.name(b.plate(10, 6, 15, { at: [0, 0, b.box(b.m.parts.at(-1).id).max[2]] }), 'Load');
  const even = loose(kit, 'both', { speed: 20 });
  const crawler = crawlerOf(even);
  even.advance(0.3);
  const from = crawler.look();
  even.advance(0.5);
  assert.ok(Math.abs(crawler.look() - from) < 0.0005, 'it stays where it is');
  even.delete();
  const table = new MachineSim(mujoco, b.record(), { stand: 'table' });
  assert.equal(crawlerOf(table), null);
  table.delete();
});

test('crawl: the search finds pushes that are at least as good as those to begin with', () => {
  const sim = loose(flat(), 'crawl');
  const plain = finish(trying(sim));
  const best = finish(searching(mujoco, sim.record, sim.settings, 'crawl'));
  assert.equal(best.rhythm.how, 'crawl');
  assert.ok(Math.abs(best.result.crawl) > 0.9 * Math.abs(plain.crawl), `${best.result.crawl} and ${plain.crawl}`);
  assert.ok(best.result.hot <= 1.02);
  sim.delete();
});

