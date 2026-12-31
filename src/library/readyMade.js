// readyMade.js — actuators to start from. Only their numbers are here: "Make an actuator"
// (model/actuatorKits.js) builds them when you choose one, so every number can still be changed.
// They are our own designs. The motors in them are those of the library.

export const READY_MADE = [
  { id: 'ready-hip', name: 'Strong joint 5:1', words: 'planetary gearbox joint hip shoulder leg arm stepper', kit: { kind: 'planetary', motor: 'stepper-17', times: 5, closed: false } },
  { id: 'ready-heavy', name: 'Heavy joint 6:1', words: 'planetary gearbox joint big robot arm base stepper strong', kit: { kind: 'planetary', motor: 'stepper-23', times: 6, width: 10 } },
  { id: 'ready-small', name: 'Small joint 4:1', words: 'planetary gearbox joint small micro wrist dc', kit: { kind: 'planetary', motor: 'motor-micro', times: 4 } },
  { id: 'ready-pair', name: 'Two gears 3:1', words: 'gears pair spur simple stepper', kit: { kind: 'pair', motor: 'stepper-17', times: 3 } },
  { id: 'ready-lift', name: 'Lift 100 mm', words: 'linear actuator lift push pull screw lead threaded rod slide table', kit: { kind: 'screw', motor: 'stepper-17', lead: 8, travel: 100 } },
  { id: 'ready-press', name: 'Slow strong pusher', words: 'linear actuator press push pull screw lead threaded rod holds without power', kit: { kind: 'screw', motor: 'motor-micro', lead: 2, travel: 60 } },
];

/** Those that fit all words. */
export const findReady = (text) => {
  const wanted = text.toLowerCase().split(/\s+/).filter(Boolean);
  return READY_MADE.filter(({ name, words }) => wanted.every((w) => `${name} ${words} actuator ready made`.toLowerCase().includes(w)));
};
