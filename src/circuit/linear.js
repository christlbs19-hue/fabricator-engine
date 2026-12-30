// linear.js — solves many equations at once: the heart of the circuit simulation.
//
// In a circuit most connections have nothing to do with each other, so nearly all numbers in the
// table are 0. Equations keeps a plan of which ones aren't, and leaves out the rest. For a Pico
// with two motors that is about 50 times less work than doing all of it.

//
// Between two guesses only a few curved parts, such as diodes, change. So the equations are worked
// off in two halves: first the connections that no curved part touches. That is needed only once.
//   clear, add … , settle      what stays the same for this step
//   again, add … , finish      for every guess: only the rest
//   clear, add … , solve       everything at once, for when the quick way has no answer

const TOO_LARGE = 1e4; // a factor larger than this loses digits: then the careful way

export class Equations {
  /** late: for each connection, whether a curved part touches it. */
  constructor(n, late = new Uint8Array(n)) {
    this.n = n;
    this.late = late;
    this.table = new Float64Array(n * n);
    this.right = new Float64Array(n);
    this.work = new Float64Array(n * n);
    this.answer = new Float64Array(n);
    this.kept = new Float64Array(n * n);
    this.keptRight = new Float64Array(n);
    this.used = new Uint8Array(n * n); // where numbers can be
    this.plan = null;
    this.target = this.table; // what add() writes to
  }

  clear(diagonal) {
    const { table, n, plan } = this;
    if (plan) for (let i = 0; i < plan.places.length; i++) table[plan.places[i]] = 0;
    else table.fill(0);
    for (let i = 0; i < n; i++) table[i * (n + 1)] = diagonal;
    this.right.fill(0);
    this.target = table;
  }

  /** Add to one place of the table. */
  add(place, value) {
    this.target[place] += value;
    if (this.used[place] === 0) { this.used[place] = 1; this.plan = null; }
  }

  /** Work off everything that stays the same during this step. False: the quick way isn't possible. */
  settle() {
    this.plan ??= makePlan(this.used, this.n, this.late);
    const { table, work, kept, right, keptRight, plan: { places, latePlaces, half } } = this;
    for (let i = 0; i < places.length; i++) work[places[i]] = table[places[i]];
    if (!this.forward(right, 0, half)) return false;
    for (let i = 0; i < latePlaces.length; i++) kept[latePlaces[i]] = work[latePlaces[i]];
    keptRight.set(right);
    return true;
  }

  /** Back to after settle(), for the next guess. */
  again() {
    const { work, kept, plan: { latePlaces } } = this;
    for (let i = 0; i < latePlaces.length; i++) work[latePlaces[i]] = kept[latePlaces[i]];
    this.right.set(this.keptRight);
    this.target = work;
  }

  /** The answer, or null: then solve() has to do it. */
  finish() {
    if (!this.plan) return null; // a number appeared where there never was one
    this.answer.set(this.right);
    return this.forward(this.answer, this.plan.half, this.n) ? this.backward(this.answer) : null;
  }

  /** The answer, or null if there is none. It is the same array every time. */
  solve() {
    this.plan ??= makePlan(this.used, this.n, this.late);
    const { table, work, plan: { places } } = this;
    for (let i = 0; i < places.length; i++) work[places[i]] = table[places[i]];
    this.answer.set(this.right);
    return this.forward(this.answer, 0, this.n) ? this.backward(this.answer) : this.careful();
  }

  /** Take the connections "from" to "to" of the plan out of all later equations. */
  forward(values, from, to) {
    const { work, n, plan: { order, near, nearFrom } } = this;
    for (let k = from; k < to; k++) {
      const p = order[k];
      const line = p * n;
      const pivot = work[line + p];
      if (!(Math.abs(pivot) > 1e-30)) return false;
      const [first, last] = [nearFrom[k], nearFrom[k + 1]];
      for (let i = first; i < last; i++) {
        const row = near[i] * n;
        if (work[row + p] === 0) continue;
        const f = work[row + p] / pivot;
        if (f > TOO_LARGE || f < -TOO_LARGE) return false;
        for (let j = first; j < last; j++) work[row + near[j]] -= f * work[line + near[j]];
        values[near[i]] -= f * values[p];
      }
    }
    return true;
  }

  backward(values) {
    const { work, n, plan: { order, near, nearFrom } } = this;
    for (let k = n - 1; k >= 0; k--) {
      const p = order[k];
      let sum = values[p];
      for (let j = nearFrom[k]; j < nearFrom[k + 1]; j++) sum -= work[p * n + near[j]] * values[near[j]];
      values[p] = sum / work[p * n + p];
    }
    return values;
  }

  /** All numbers, and always the largest one first. */
  careful() {
    const { table, right, answer, n } = this;
    const rows = Array.from({ length: n }, (_, i) => table.slice(i * n, i * n + n));
    answer.set(right);
    return solveLinear(rows, answer, n);
  }
}

/**
 * In which order to go, so that as few new numbers as possible appear: the emptiest row first.
 * The late ones always come after all others. near: the later connections that each one is linked with.
 */
function makePlan(used, n, late) {
  const linked = Array.from({ length: n }, (_, i) => new Set(Array.from({ length: n }, (_, j) => j).filter((j) => j !== i && (used[i * n + j] || used[j * n + i]))));
  const left = new Set(linked.keys());
  const [order, near, nearFrom] = [[], [], [0]];
  const places = new Set(linked.keys().map((i) => i * (n + 1)));
  while (left.size) {
    let p = -1;
    for (const i of left) if (p < 0 || late[i] < late[p] || (late[i] === late[p] && linked[i].size < linked[p].size)) p = i;
    left.delete(p);
    order.push(p);
    const beside = [...linked[p]];
    for (const a of beside) {
      linked[a].delete(p);
      places.add(a * n + p).add(p * n + a);
      for (const b of beside) if (a !== b) { linked[a].add(b); places.add(a * n + b); }
    }
    near.push(...beside);
    nearFrom.push(near.length);
  }
  const all = Int32Array.from(places);
  return {
    order: Int32Array.from(order), near: Int32Array.from(near), nearFrom: Int32Array.from(nearFrom), places: all,
    half: late.reduce((sum, l) => sum - (l ? 1 : 0), n),
    latePlaces: all.filter((at) => late[Math.floor(at / n)] && late[at % n]),
  };
}

/** Gauss elimination. Changes both arguments; the answer is in "right". */
export function solveLinear(matrix, right, n) {
  for (let k = 0; k < n; k++) {
    let best = k;
    for (let r = k + 1; r < n; r++) if (Math.abs(matrix[r][k]) > Math.abs(matrix[best][k])) best = r;
    const pivotRow = matrix[best];
    const pivot = pivotRow[k];
    if (!(Math.abs(pivot) > 1e-30)) return null;
    if (best !== k) {
      matrix[best] = matrix[k];
      matrix[k] = pivotRow;
      [right[best], right[k]] = [right[k], right[best]];
    }
    for (let r = k + 1; r < n; r++) {
      const row = matrix[r];
      if (row[k] === 0) continue;
      const f = row[k] / pivot;
      for (let c = k + 1; c < n; c++) row[c] -= f * pivotRow[c];
      right[r] -= f * right[k];
    }
  }
  for (let k = n - 1; k >= 0; k--) {
    const row = matrix[k];
    let sum = right[k];
    for (let c = k + 1; c < n; c++) sum -= row[c] * right[c];
    right[k] = sum / row[k];
  }
  return right;
}
