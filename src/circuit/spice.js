// spice.js — writes a circuit as a SPICE file, the language that professional simulators share.
// Chips are left out: every simulator has its own files for those. The file says so.

import { PARTS, BATTERIES, COLORS, DIODES } from './parts.js';
import { coilNumbers } from './movers.js';
import { findNets, pinsOf } from './nets.js';

const E = (v) => Number(v.toPrecision(8)).toString();

/** Returns { text, missing: [part ids that SPICE needs its own model for] }. */
export function toSpice(circuit, { end = 0.1, step = 1e-4 } = {}) {
  const { of, zero } = findNets(circuit);
  const node = (pin) => (of.get(pin) === zero ? '0' : `n${of.get(pin) + 1}`);
  const lines = [];
  const models = new Set();
  const missing = [];
  const resistor = (id, a, b, ohms) => lines.push(`R${id} ${a} ${b} ${E(ohms)}`);
  for (const part of circuit.parts) {
    const { id, type, values: p } = part;
    const n = pinsOf(part).map(node);
    const inside = `x${id}`;
    if (type === 'ground') continue;
    if (type === 'resistor') resistor(id, n[0], n[1], p.ohms);
    else if (type === 'potentiometer') {
      const turn = Math.min(0.999, Math.max(0.001, p.turn / 100));
      resistor(`${id}a`, n[0], n[1], p.ohms * turn);
      resistor(`${id}b`, n[1], n[2], p.ohms * (1 - turn));
    } else if (type === 'capacitor' || type === 'electrolytic') {
      resistor(`${id}s`, n[0], inside, type === 'capacitor' ? 0.05 : 0.2);
      lines.push(`C${id} ${inside} ${n[1]} ${E(p.farad)} IC=0`);
    } else if (type === 'inductor') {
      resistor(`${id}s`, n[0], inside, 0.05 + 5 * Math.sqrt(p.henry));
      lines.push(`L${id} ${inside} ${n[1]} ${E(p.henry)} IC=0`);
    } else if (type === 'coil') {
      const { ohms, henry } = coilNumbers(p);
      resistor(`${id}s`, n[0], inside, ohms);
      lines.push(`L${id} ${inside} ${n[1]} ${E(henry)} IC=0`);
    } else if (type === 'battery' || type === 'supply') {
      const [volts, ohms] = type === 'battery' ? [BATTERIES[p.kind].volts, BATTERIES[p.kind].ohms] : [p.volts, 0.02];
      lines.push(`V${id} ${inside} ${n[1]} DC ${E(volts)}`);
      resistor(`${id}s`, inside, n[0], ohms);
    } else if (type === 'signal') {
      const t = 1 / p.frequency;
      lines.push(p.wave === 'sine'
        ? `V${id} ${inside} ${n[1]} SIN(${E(p.offset)} ${E(p.amplitude)} ${E(p.frequency)})`
        : `V${id} ${inside} ${n[1]} PULSE(${E(p.offset + p.amplitude)} ${E(p.offset - p.amplitude)} ${E(t / 2)} ${E(t / 1e5)} ${E(t / 1e5)} ${E(t / 2)} ${E(t)})`);
      resistor(`${id}s`, inside, n[0], 1);
    } else if (type === 'led') {
      const { volts } = COLORS[p.color];
      lines.push(`D${id} ${n[0]} ${n[1]} LED_${p.color}`);
      models.add(`.model LED_${p.color} D(IS=${E(0.02 / Math.exp((volts - 0.08) / (2 * 0.0258649)))} N=2 RS=4)`);
    } else if (type === 'diode') {
      const d = DIODES[p.kind];
      lines.push(`D${id} ${n[0]} ${n[1]} D${p.kind}`);
      models.add(`.model D${p.kind} D(IS=${d.leak} N=${d.slope} RS=${d.ohms})`);
    } else if (type === 'zener') {
      lines.push(`D${id} ${n[0]} ${n[1]} Z${p.volts.replace('.', 'V')}`);
      models.add(`.model Z${p.volts.replace('.', 'V')} D(IS=1e-14 N=1 RS=2 BV=${p.volts} IBV=5m)`);
    } else if (type === 'npn' || type === 'pnp') {
      lines.push(`Q${id} ${n.join(' ')} ${type === 'npn' ? 'PN2222A' : 'PN2907A'}`);
      models.add(type === 'npn'
        ? '.model PN2222A NPN(IS=14.34f BF=255.9 VAF=74.03 BR=6.092 CJE=25p CJC=8p)'
        : '.model PN2907A PNP(IS=650.6E-18 BF=231.7 VAF=115.7 BR=3.563 CJE=25p CJC=8p)');
    } else if (type === 'nmos' || type === 'pmos') {
      const [g, d, s] = n;
      lines.push(`M${id} ${d} ${g} ${s} ${s} ${type === 'nmos' ? 'IRLZ44N' : 'IRF9540N'} L=1u W=1u`);
      models.add(type === 'nmos' ? '.model IRLZ44N NMOS(LEVEL=1 VTO=1.8 KP=14 LAMBDA=0.01)' : '.model IRF9540N PMOS(LEVEL=1 VTO=-3 KP=10 LAMBDA=0.01)');
    } else if (type === 'switch' || type === 'button') resistor(id, n[0], n[1], p.on ? 0.02 : 1e9);
    else if (type === 'voltmeter') resistor(id, n[0], n[1], 1e7);
    else if (type === 'ammeter') resistor(id, n[0], n[1], 0.01);
    else if (type === 'lamp') resistor(id, n[0], n[1], 60);
    else if (type === 'buzzer') resistor(id, n[0], n[1], 400);
    else missing.push(id);
  }
  const text = [
    `* ${circuit.name ?? 'Circuit'} - made with Fabricator Engine`,
    ...missing.map((id) => `* ${id} (${PARTS[circuit.parts.find((p) => p.id === id).type].name}) is not in this file`),
    ...lines, ...models, `.tran ${E(step)} ${E(end)} 0 ${E(step)} UIC`, '.end', '',
  ].join('\n');
  return { text, missing, node };
}
