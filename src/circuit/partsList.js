// partsList.js — the shopping list of a circuit, and advice before you build it for real.

import { PARTS, labelOf } from './parts.js';
import { FOOTPRINTS } from './footprints.js';
import { findNets, splitPin } from './nets.js';

/** Equal parts together: [{ count, ids, name, value, foot }]. */
export function shoppingList(circuit) {
  const rows = new Map();
  for (const part of circuit.parts) {
    if (part.type === 'ground') continue;
    const kind = PARTS[part.type];
    const value = labelOf(part);
    const key = `${part.type}|${value}|${kind.foot}`;
    if (!rows.has(key)) rows.set(key, { count: 0, ids: [], name: kind.name, value, foot: kind.foot });
    const row = rows.get(key);
    row.count++;
    row.ids.push(part.id);
  }
  return [...rows.values()];
}

/** For a spreadsheet, or for the factory if it also puts the parts on. */
export function toCsv(circuit) {
  const cell = (v) => (/[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const rows = shoppingList(circuit).map((r) => [r.count, r.ids.join(' '), r.name, r.value, FOOTPRINTS[r.foot].name, FOOTPRINTS[r.foot].kicad]);
  return `\ufeff${[['Count', 'Names', 'Part', 'Value', 'Shape', 'KiCad footprint'], ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}

/** What someone with experience would say about it: [{ part, text }]. */
export function advice(circuit) {
  const nets = findNets(circuit);
  const net = (part, pin) => nets.of.get(`${part.id}.${pin}`);
  const crowd = (n) => (n === undefined ? [] : nets.list[n].pins);
  const found = [];
  const say = (part, text) => found.push({ part: part?.id, text });
  const has = (...types) => circuit.parts.filter((p) => types.includes(p.type));
  if (!circuit.parts.length) return [];
  const usb = has('pico').filter((p) => p.values.power === 'usb');
  if (!has('battery', 'supply', 'signal').length && !usb.length) say(null, 'There is no battery or other source yet.');
  const sources = has('battery', 'supply');
  const joined = sources.length > 1 && sources.some((s) => sources.some((o) => o !== s && net(s, '+') === net(o, '+')));
  if (joined) say(sources[1], 'Two sources are connected plus to plus. They would push current into each other: use one.');

  for (const part of has('pico')) {
    if (part.values.power === 'pins' && crowd(net(part, 'VSYS')).length < 2) say(part, `${part.id} has no power: connect 1.8 to 5.5 V to VSYS, or choose the USB cable.`);
    if (part.values.power === 'usb' && sources.some((s) => [net(part, 'VBUS'), net(part, '3V3')].includes(net(s, '+')))) say(part, `${part.id} gets power from USB, and a battery is connected to the same place. Connect the battery to VSYS instead, through a Schottky diode.`);
    if (sources.length && !sources.some((s) => net(s, '−') === net(part, 'GND'))) say(part, `Connect GND of ${part.id} to the minus of the battery. Without that they can’t understand each other.`);
  }
  for (const part of circuit.parts) {
    const kind = PARTS[part.type];
    const alone = kind.pins.filter((pin) => crowd(net(part, pin)).length < 2);
    if (kind.pins.length === 2 && alone.length) { say(part, `${part.id} is not connected on ${alone.length === 2 ? 'both sides' : 'one side'}, so it does nothing.`); continue; }
    const open = (kind.inputs ?? []).filter((pin) => alone.includes(pin));
    if (open.length) say(part, `${part.id}: connect the unused input${open.length > 1 ? 's' : ''} ${open.join(', ')} to plus or minus. Loose inputs catch noise and make a real chip act strangely.`);
    if (kind.pins.includes('VCC') && kind.pins.includes('GND')) { // boards have their own capacitors
      const [plus, zero] = [net(part, 'VCC'), net(part, 'GND')];
      if (alone.includes('VCC') || alone.includes('GND')) say(part, `${part.id} needs power: connect VCC to plus and GND to minus.`);
      else if (!kind.board && !has('capacitor').some((c) => [net(c, '1'), net(c, '2')].includes(plus) && [net(c, '1'), net(c, '2')].includes(zero))) say(part, `Put a 100 nF capacitor between VCC and GND of ${part.id}, close to the chip. It isn’t needed in the simulation, but real chips need it.`);
    }
    // A coil that is switched off keeps pushing: that kills transistors
    if (['motor', 'relay', 'inductor', 'solenoid', 'coil'].includes(part.type)) {
      const ends = kind.pins.slice(0, 2).map((p) => net(part, p)); // of a relay: only the coil
      const switched = ends.some((n) => crowd(n).some((pin) => { const [id, name] = splitPin(pin); const t = circuit.parts.find((p) => p.id === id)?.type; return (['npn', 'pnp'].includes(t) && name === 'C') || (['nmos', 'pmos'].includes(t) && name === 'D'); }));
      const saved = has('diode', 'zener').some((d) => PARTS[d.type].pins.every((p) => ends.includes(net(d, p))));
      if (switched && !saved) say(part, `${part.id} is a coil that a transistor switches. Put a diode across it, with its stripe to plus. Without it, a voltage peak can kill the transistor.`);
    }
  }
  return found;
}
