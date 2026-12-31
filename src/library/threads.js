// threads.js — a nut on a threaded rod: turning becomes pushing.
//
// The sums are those of every book on machine parts: a thread is a slope wound around a rod, and
// the nut is a block that slides on it. d: outside, lead: how far one turn brings the nut, in mm.

/** How hard brass slides on steel with a little grease. An estimate: 0.1 (oiled) to 0.2 (dry). */
const GRIP = 0.15;
const LEAN = Math.cos((15 * Math.PI) / 180); // the sides of a trapezoid thread lean by 15°: they press harder

/** From groove to groove, as usual for this size. A rod with a large lead has several threads side by side. */
const usualPitch = (d) => (d < 8 ? 0.2 * d : d < 12 ? 2 : d < 16 ? 3 : 4);

export function threadOf({ d, lead }) {
  const pitch = lead / Math.max(1, Math.ceil(lead / usualPitch(d) - 1e-9));
  const mean = d - pitch / 2;
  return {
    pitch, mean, starts: Math.round(lead / pitch),
    core: Math.max(0.5 * d, d - 1.25 * pitch), // what is left inside the grooves
    slope: Math.atan(lead / (Math.PI * mean)),
    grip: GRIP / LEAN,
  };
}

/** N·mm at the rod to push 1 N forwards, and to let it come back (less than 0: it comes back by itself). */
export function turnFor(thread) {
  const { slope, mean, grip } = threadOf(thread);
  const s = Math.tan(slope);
  return { push: ((mean / 2) * (s + grip)) / (1 - grip * s), back: ((mean / 2) * (grip - s)) / (1 + grip * s) };
}

/** Which share of the work of the motor arrives. */
export const goodOf = (thread) => thread.lead / (2 * Math.PI * turnFor(thread).push);
export const staysPut = (thread) => turnFor(thread).back > 0;
