// bus.js — which chips hang on which pins of a Pico, and what they feel now.
//
// An I2C chip answers if it has power and both its wires go to the Pico. A distance sensor with
// sound isn't an I2C chip, but its answer is also too quick for the wires of our circuit.

import { PARTS } from '../parts.js';

const cache = new WeakMap(); // nets → Map pico id → list

/** The numbers of the Pico pins in the same net as this pin. */
function picoPins(nets, picoId, pin) {
  const net = nets.of.get(pin);
  if (net === undefined) return [];
  return nets.list[net].pins.filter((p) => p.startsWith(`${picoId}.GP`)).map((p) => Number(p.slice(picoId.length + 3)));
}

/** Only the wires; this changes when you build. */
function wired(sim, pico) {
  if (!cache.has(sim.nets)) cache.set(sim.nets, new Map());
  const known = cache.get(sim.nets);
  if (!known.has(pico.id)) {
    known.set(pico.id, sim.active.flatMap(({ part }) => {
      const { bus } = PARTS[part.type];
      if (!bus || part.broken) return [];
      const [one, two] = bus.wires.map((pin) => picoPins(sim.nets, pico.id, `${part.id}.${pin}`));
      return one.length && two.length ? [{ id: part.id, kind: bus.kind, part, wires: [one, two] }] : [];
    }));
  }
  return known.get(pico.id);
}

/** What goes to the Pico with every message: [{ id, kind, address, wires, power, feels }]. */
export const attachedTo = (sim, pico) => wired(sim, pico).flatMap(({ id, kind, part, wires }) => {
  const device = sim.devices.get(id); // not kept in the list above: a new one can take its place
  if (!device?.on || part.broken) return [];
  return [{ id, kind, wires, power: device.power, address: PARTS[part.type].bus.address?.(part.values), feels: device.feels() }];
});
