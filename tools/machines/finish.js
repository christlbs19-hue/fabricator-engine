// finish.js — makes a whole project out of a design: the model, its triangles, a circuit with a
// program, and the settings of the Machine page. Used by make.mjs and by the tests.

import { existsSync, readFileSync } from 'node:fs';
import { arranger } from '../../src/circuit/arranger.js';
import { tidy } from '../../src/circuit/tidy.js';
import { MachineSim } from '../../src/machine/machineSim.js';
import { makeCircuit, setPlaces } from '../../src/machine/makeCircuit.js';
import { packRecord } from '../../src/machine/record.js';
import { wheelsOf } from '../../src/machine/wheels.js';

/** The starter program of makeCircuit.js knows every motor and sensor. programs/<id>.py replaces its last part. */
function withProgram(code, id) {
  const file = new URL(`./programs/${id}.py`, import.meta.url);
  return existsSync(file) ? `${code.slice(0, code.indexOf('start = time.ticks_ms()'))}${readFileSync(file, 'utf8')}` : code;
}

export async function finish(mujoco, design) {
  const { b, parts } = design.make();
  const record = b.record();
  const settings = { stand: 'auto', things: [], slope: 0, grip: 1, ...structuredClone(design.settings) };
  const sim = new MachineSim(mujoco, record, settings);
  const wheels = wheelsOf(sim);
  const nameOf = (id) => record.parts.find((p) => p.id === id).name;
  const { circuit, links, notes } = makeCircuit(sim, wheels, nameOf);
  const pico = circuit.parts.find((p) => p.type === 'pico');
  pico.values.code = withProgram(pico.values.code, design.id);
  setPlaces(circuit, await tidy(circuit, await arranger()));
  Object.assign(circuit, { name: design.name });
  Object.assign(settings, { circuit: circuit.name, links });
  return { sim, record, wheels, parts, notes, project: { name: design.name, about: design.about, tryThis: design.tryThis, model: b.text(), record: packRecord({ ...record, saved: 1 }), settings, circuit } };
}
