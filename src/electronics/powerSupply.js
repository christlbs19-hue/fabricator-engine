// powerSupply.js — battery, wires, fuse and the Pico's regulator. No graphics, no physics
// engine: give it the current the motors draw, and it works out the voltages.

import {
  BATTERIES, VOLTAGE_CURVE, WIRING, SERVO_POWER, PICO_AMPS, POWER_START,
} from '../parts/power.js';

const CAPACITOR_TIME = 0.006; // s. Capacitors on the boards smooth out very short dips
const FUSE_TIME = 2;          // s, how slowly a fuse warms up
const FUSE_MELTS_AT = 1.3;    // × its rating, if the current stays there
const BOOT_TIME = 0.8;        // s, from power back to your program starting

/** Battery voltage without load, read from the curve in parts/power.js. */
export function restingVolts(charge) {
  const i = Math.max(1, VOLTAGE_CURVE.findIndex(([c]) => c >= charge));
  const [c0, v0] = VOLTAGE_CURVE[i - 1];
  const [c1, v1] = VOLTAGE_CURVE[i];
  return v0 + ((charge - c0) / (c1 - c0)) * (v1 - v0);
}

export class PowerSupply {
  constructor() {
    Object.assign(this, POWER_START); // battery, charge, wiring, fuse
    this.reset();
  }

  /** New fuse, everything switched on. The battery keeps its charge. */
  reset() {
    this.amps = 0;
    this.peakAmps = 0;
    this.batteryVolts = restingVolts(this.charge);
    this.motorVolts = this.batteryVolts;
    this.fuseBlown = false;
    this.fuseHeat = 0;     // 1 = as warm as it gets at its rated current
    this.picoOn = true;
    this.bootLeft = 0;
    this.picoDiedAt = null; // volts at the moment the Pico last lost power
  }

  get flat() { return this.charge <= 0; }
  get motorsPowered() { return !this.fuseBlown && !this.flat; }

  /** Motors get weaker with less voltage. 1 = full strength at the rated voltage. */
  get strength() {
    return this.motorsPowered ? Math.max(0, this.motorVolts) / SERVO_POWER.ratedVolts : 0;
  }

  replaceFuse() {
    this.fuseBlown = false;
    this.fuseHeat = 0;
  }

  /** The highest current since the last time someone asked. */
  takePeakAmps() {
    const peak = this.peakAmps;
    this.peakAmps = this.amps;
    return peak;
  }

  step(dt, motorAmps) {
    const battery = BATTERIES[this.battery];
    const wiring = WIRING[this.wiring];
    const shared = this.wiring === 'shared';
    const motors = this.motorsPowered ? motorAmps : 0;
    // With shared wiring the fuse also cuts off the Pico.
    const picoConnected = !this.flat && !(shared && this.fuseBlown);
    const pico = picoConnected ? PICO_AMPS : 0;
    this.amps = motors + pico;
    this.peakAmps = Math.max(this.peakAmps, this.amps);
    this.charge = Math.max(0, this.charge - (this.amps * dt) / 3600 / battery.ampHours);

    // A fuse is a thin wire: heat grows with the SQUARE of the current, then leaks away.
    // WHY that is useful: a short peak is fine, but a lasting overload melts it.
    const fuseAmps = shared ? this.amps : motors;
    this.fuseHeat += (((fuseAmps / this.fuse) ** 2 - this.fuseHeat) * dt) / FUSE_TIME;
    if (this.fuseHeat > FUSE_MELTS_AT ** 2) this.fuseBlown = true;

    // Ohm's law: volts lost = amps × ohms, first inside the battery, then in the wire.
    const blend = 1 - Math.exp(-dt / CAPACITOR_TIME);
    const batteryVolts = restingVolts(this.charge) - this.amps * battery.resistance;
    const motorVolts = batteryVolts - this.amps * wiring.wireResistance;
    this.batteryVolts += (batteryVolts - this.batteryVolts) * blend;
    this.motorVolts += (motorVolts - this.motorVolts) * blend;

    const picoVolts = shared ? this.motorVolts : this.batteryVolts;
    if (!picoConnected || picoVolts < wiring.picoNeeds) {
      if (this.picoOn) this.picoDiedAt = picoVolts;
      this.picoOn = false;
      this.bootLeft = BOOT_TIME;
    } else if (!this.picoOn) {
      this.bootLeft -= dt;
      if (this.bootLeft <= 0) this.picoOn = true;
    }
  }
}
