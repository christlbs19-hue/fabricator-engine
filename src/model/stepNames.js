// stepNames.js — what a step is called: "Undo: Round 5 mm". Steps are described in modeler.js.

import { partOf } from '../library/catalogue.js';
import { cardOf } from '../parts/materials.js';

const mm = (v) => `${Math.round(Math.abs(v) * 100) / 100} mm`;
const degrees = (v) => `${Math.round(Math.abs(v) * 10) / 10}°`;
const several = (list, one) => (list?.length > 1 ? `${list.length} ${one}s` : one);

const NAMES = {
  box: () => 'New box',
  cylinder: () => 'New cylinder',
  push: ({ distance }) => `${distance > 0 ? 'Pull out' : 'Push in'} ${mm(distance)}`,
  size: ({ scale }) => (scale !== 1 ? `Size ${Math.round(100 * scale)}%` : 'Size'),
  edges: ({ style, size }) => `${style === 'round' ? 'Round' : 'Bevel'} ${mm(size)}`,
  extrude: ({ part, distance, through }) => {
    if (through) return 'Cut through';
    return `${part === null ? 'Height' : distance > 0 ? 'Add' : 'Cut'} ${mm(distance)}`;
  },
  revolve: () => 'Spin',
  path: () => 'Pipe or rail',
  loft: () => 'Blend',
  slope: ({ angle }) => `Slope ${degrees(angle)}`,
  lid: ({ thickness }) => `Close it, lid ${mm(thickness)}`,
  shell: ({ thickness }) => `Hollow out, walls ${mm(thickness)}`,
  inset: ({ kind, inset }) => `${{ pocket: 'Tray', raise: 'Step', rim: 'Rim' }[kind]}, edge ${mm(inset)}`,
  holes: ({ spots, diameter }) => `${spots?.length > 1 ? `${spots.length} holes` : 'Hole'} ⌀ ${mm(diameter)}`,
  rename: ({ name }) => `Name: ${name}`,
  fill: () => 'Remove hole or post',
  split: () => 'Split',
  move: ({ copy }) => (copy ? 'Copy' : 'Move'),
  rotate: ({ angle, turns = [{ angle }] }) => (turns.length > 1 ? 'Turn' : `Turn ${degrees(turns[0].angle)}`),
  mirror: () => 'Mirror',
  symmetric: () => 'Copy one side over',
  pattern: () => 'Repeat',
  join: () => 'Join',
  cut: () => 'Cut',
  overlap: () => 'Overlap',
  real: ({ real }) => `Add ${partOf(real)?.name ?? 'part'}`,
  place: ({ called }) => called ?? 'Put on',
  swap: ({ parts }) => `Change ${several(parts, 'part')}`,
  against: ({ joined = null }) => (joined === null ? 'Put against' : 'Put against and join'),
  group: ({ real }) => `Save “${partOf(real)?.name}”`,
  remake: ({ real }) => `Change to “${partOf(real)?.name ?? 'actuator'}”`,
  loosen: () => 'Open the actuator',
  electronics: () => 'Add the electronics',
  room: () => 'Make room',
  attach: ({ to }) => (to === null ? 'Let go' : 'Attach'),
  material: ({ material }) => `Make it of ${cardOf(material).name}`,
  magnet: ({ magnet, called }) => called ?? ({ magnet: 'Make it a magnet', iron: 'Make it iron' }[magnet?.kind] ?? 'No magnet any more'),
  delete: ({ parts }) => `Delete ${several(parts, 'part')}`,
  open: () => 'Open file',
};

export const nameOf = (step) => NAMES[step.type]?.(step) ?? 'Step';
