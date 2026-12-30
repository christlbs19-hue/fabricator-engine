// powerPanel.js — the "Power" tab: settings, live numbers and the graph.

import {
  BATTERIES, WIRING, FUSES, CHARGE_RANGE, SLOPE_RANGE, POWER_START,
} from '../parts/power.js';
import { SLIDER_RANGES } from '../parts/parts.js';
import { setupSlider } from '../ui/slider.js';
import { setupChoice } from '../ui/choice.js';
import { LiveGraph } from '../ui/liveGraph.js';
import { Recent, steadyNumber, writeSteady } from '../ui/steady.js';

const el = (id) => document.getElementById(id);
const WIRING_NOTES = {
  shared: 'One thin wire for everything. When the motors pull hard, the voltage dips for the Pico too. Below 6.2 V it restarts.',
  separate: 'Thick wires for the motors, and an own supply for the Pico. A dip doesn’t reach it.',
};
const LOW_CHARGE = 0.1;

const [volts, amps, motors] = [new Recent(), new Recent(), new Recent()];
const motorVolts = steadyNumber(2);

export function setupPowerPanel(robot, { onReplaceFuse }) {
  const { power } = robot;
  const names = (parts) => Object.entries(parts).map(([id, { name }]) => [id, name]);

  setupChoice('battery', names(BATTERIES), POWER_START.battery, (id) => { power.battery = id; });
  const charge = setupSlider('charge', CHARGE_RANGE, { unit: '%', scale: 100 }, power.charge,
    (value) => { power.charge = value; });
  const explainWiring = (id) => { el('wiring-note').textContent = WIRING_NOTES[id]; };
  setupChoice('wiring', names(WIRING), POWER_START.wiring, (id) => {
    power.wiring = id;
    explainWiring(id);
  });
  explainWiring(POWER_START.wiring);
  setupChoice('fuse', FUSES.map((a) => [a, `${a} A`]), POWER_START.fuse, (amps) => { power.fuse = amps; });
  setupSlider('strength', SLIDER_RANGES.torque, { unit: 'N·m', digits: 2 }, robot.ratedTorque,
    (nm) => robot.setRatedTorque(nm));
  setupSlider('slope', SLOPE_RANGE, { unit: '°' }, 0, (degrees) => robot.setSlope(degrees));
  el('replace-fuse').addEventListener('click', onReplaceFuse);

  const graph = new LiveGraph(el('current-graph'), { unit: 'A', smallestTop: 5 });

  return {
    /** Every frame. */
    draw(seconds) {
      if (seconds > 0) graph.add(power.takePeakAmps(), seconds);
      graph.draw({ value: power.fuse, label: `Fuse ${power.fuse} A` });
    },
    /** A few times per second. */
    showNumbers({ power: p }) {
      // The graph shows every peak; the numbers show the average of the last second.
      writeSteady('volts', volts.add(p.batteryVolts).average(), 2, ' V');
      writeSteady('amps', amps.add(p.amps).average(), 1, ' A');
      el('charge-left').textContent = `${Math.ceil(p.charge * 100)}%`;
      el('charge-left').dataset.state = p.charge < LOW_CHARGE ? 'careful' : '';
      el('motor-volts').textContent = p.fuseBlown || p.flat ? 'No power' : `${motorVolts(motors.add(p.motorVolts).average())} V`;
      el('pico').textContent = p.picoOn ? 'On' : 'No power';
      el('pico').dataset.state = p.picoOn ? '' : 'bad';
      el('replace-fuse').hidden = !p.fuseBlown;
      if (Math.abs(charge.value - p.charge) >= CHARGE_RANGE.step) charge.set(p.charge);
    },
  };
}
