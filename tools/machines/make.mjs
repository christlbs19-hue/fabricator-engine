// make.mjs — builds the machines to start from and writes them to public/machines/.
// Run it after changing a design, the modeller or the library: node tools/machines/make.mjs [id …]
// Pictures: node tools/machines/pictures.cjs, with the page running.

import { mkdirSync, writeFileSync } from 'node:fs';
import { loadMujoco } from '../../src/physics/loadMujoco.js';
import { DESIGNS } from './all.js';
import { finish } from './finish.js';

const OUT = new URL('../../public/machines/', import.meta.url);
const wanted = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const mujoco = await loadMujoco();
for (const design of DESIGNS) {
  if (wanted.length && !wanted.includes(design.id)) continue;
  const { project, notes, sim } = await finish(mujoco, design);
  const text = JSON.stringify(project);
  writeFileSync(new URL(`${design.id}.json`, OUT), text);
  console.log(design.id, Math.round(text.length / 1000), 'kB,', sim.drives.length, 'motors,', project.circuit.parts.length, 'parts in the circuit', notes.length ? notes : '');
}
const list = DESIGNS.map(({ id, name, about }) => ({ id, name, about }));
writeFileSync(new URL('list.json', OUT), JSON.stringify(list, null, 1));
