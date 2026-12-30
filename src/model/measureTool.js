// measureTool.js — tap two things and read the distance and angle between them.
// The worker finds the shortest distance; the rest follows from what we know of the faces.

import { cross, dot, length, sub, unit } from './vec.js';

const mm = (v) => `${Math.round(v * 100) / 100} mm`;

export function measureTool() {
  return {
    title: 'Measure',
    note: 'Tap two things: for example two holes, or two faces.',
    passive: true, // looks only, so there is no step
    values: { what: 'faces' },
    choices: [{ key: 'what', label: 'What a tap chooses', options: [['faces', 'Faces and edges'], ['parts', 'Whole parts']] }],
    fields: [],
    picks: [],
    changed() { Object.assign(this, { picks: [], result: '', line: null }); },
    result: '',
    line: null, // from one point to the other
    step: () => null,
  };
}

/** A hole can be tapped on its wall or on its rim. */
const roundOf = ({ face, edge }, picture) =>
  picture.faces.find((f) => f.kind === 'round' && (f.id === face || f.rims.includes(edge)));

/** The worker's answer as text. one, two: what was tapped; a, b: the pictures of their parts. */
export function inWords({ distance }, one, two, a, b) {
  const lines = [`Shortest distance: ${mm(distance)}`];
  const [r, s] = [roundOf(one, a), roundOf(two, b)];
  if (r && s && length(cross(r.axis, s.axis)) < 1e-3) {
    const between = sub(s.base, r.base);
    const along = dot(between, r.axis);
    lines.push(`Middle to middle: ${mm(Math.sqrt(Math.max(0, dot(between, between) - along * along)))}`);
  }
  const [f, g] = [a.faces.find((x) => x.id === one.face), b.faces.find((x) => x.id === two.face)];
  if (f?.kind === 'flat' && g?.kind === 'flat') {
    const angle = (Math.acos(Math.min(1, Math.abs(dot(unit(f.normal), unit(g.normal))))) * 180) / Math.PI;
    lines.push(angle < 0.01 ? 'The faces are parallel' : `Angle between them: ${Math.round(angle * 10) / 10}°`);
  }
  return lines.join('\n');
}
