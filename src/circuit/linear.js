// linear.js — solves many equations at once: the heart of the circuit simulation.
//
// In a circuit most connections have nothing to do with each other, so nearly all numbers in the
// table are 0. Equations keeps a plan of which ones aren't, and leaves out the rest. For a Pico
// with two motors that is about 50 times less work than doing all of it.

const TOO_LARGE = 1e4; // a factor larger than this loses digits: then the careful way

export class Equations {
  constructor(n) {
    this.n = n;
    this.table = new Float64Array(n * n);
    this.right = new Float64Array(n);
    this.work = new Float64Array(n * n);
    this.answer = new Float64Array(n);
    this.kept = new Float64Array(n * n);
    this.keptRight = new Float64Array(n);
    this.used = new Uint8Array(n * n); // where numbers can be
    this.plan = null;
  }

  clear(diagonal) {
    const { table, n, plan } = this;
    if (plan) for (let i = 0; i < plan.places.length; i++) table[plan.places[i]] = 0;
    else table.fill(0);
    for (let i = 0; i < n; i++) table[i * (n + 1)] = diagonal;
    this.right.fill(0);
  }

  /** Remember the equations as they are now, and go back to that. */
  keep() { this.kept.set(this.table); this.keptRight.set(this.right); }
  back() { this.table.set(this.kept); this.right.set(this.keptRight); }

  /** Add to one place of the table. */
  add(place, value) {
    this.table[place] += value;
    if (this.used[place] === 0) { this.used[place] = 1; this.plan = null; }
  }

  /** The answer, or null if there is none. It is the same array every time. */
  solve() {
    this.plan ??= makePlan(this.used, this.n);
    return this.quick() ?? this.careful();
  }

  quick() {
    const { table, work, right, answer, n, plan: { order, rows, rowsFrom, columns, columnsFrom, places } } = this;
    for (let i = 0; i < places.length; i++) work[places[i]] = table[places[i]];
    answer.set(right);
    for (let k = 0; k < n; k++) {
      const p = order[k];
      const line = p * n;
      const pivot = work[line + p];
      if (!(Math.abs(pivot) > 1e-30)) return null;
      const [from, to] = [columnsFrom[k], columnsFrom[k + 1]];
      for (let i = rowsFrom[k]; i < rowsFrom[k + 1]; i++) {
        const row = rows[i] * n;
        if (work[row + p] === 0) continue;
        const f = work[row + p] / pivot;
        if (f > TOO_LARGE || f < -TOO_LARGE) return null;
        for (let j = from; j < to; j++) work[row + columns[j]] -= f * work[line + columns[j]];
        answer[rows[i]] -= f * answer[p];
      }
    }
    for (let k = n - 1; k >= 0; k--) {
      const p = order[k];
      let sum = answer[p];
      for (let j = columnsFrom[k]; j < columnsFrom[k + 1]; j++) sum -= work[p * n + columns[j]] * answer[columns[j]];
      answer[p] = sum / work[p * n + p];
    }
    return answer;
  }

  /** All numbers, and always the largest one first. */
  careful() {
    const { table, right, answer, n } = this;
    const rows = Array.from({ length: n }, (_, i) => table.slice(i * n, i * n + n));
    answer.set(right);
    return solveLinear(rows, answer, n);
  }
}

/** In which order to go, so that as few new numbers as possible appear: the emptiest row first. */
function makePlan(used, n) {
  const linked = Array.from({ length: n }, (_, i) => new Set(Array.from({ length: n }, (_, j) => j).filter((j) => j !== i && (used[i * n + j] || used[j * n + i]))));
  const left = new Set(linked.keys());
  const [order, rows, rowsFrom] = [[], [], [0]];
  const places = new Set(linked.keys().map((i) => i * (n + 1)));
  while (left.size) {
    let p = -1;
    for (const i of left) if (p < 0 || linked[i].size < linked[p].size) p = i;
    left.delete(p);
    order.push(p);
    const near = [...linked[p]];
    for (const a of near) {
      linked[a].delete(p);
      places.add(a * n + p).add(p * n + a);
      for (const b of near) if (a !== b) { linked[a].add(b); places.add(a * n + b); }
    }
    rows.push(...near);
    rowsFrom.push(rows.length);
  }
  // Rows and columns have the same places here, so one list is enough.
  return { order: Int32Array.from(order), rows: Int32Array.from(rows), rowsFrom: Int32Array.from(rowsFrom), columns: Int32Array.from(rows), columnsFrom: Int32Array.from(rowsFrom), places: Int32Array.from(places) };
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
