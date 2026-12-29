// solver.js — finds how every corner moves, so that all bricks are in balance.
//
// That is one big set of equations (thousands). We rewrite them once as a triangle
// ("Cholesky"). After that, every direction of force is quick to solve.
// WHY the renumbering: each corner only touches its neighbours. If neighbours get
// numbers close together, most of the triangle is empty and we can skip it.

const PAUSE_EVERY = 400; // equations

/**
 * stiffness(e) gives the 24 × 24 numbers of brick e. pause() is awaited now and then; if
 * it returns true we give up (null). Otherwise returns solve(force) → movement.
 */
export async function prepare(nodeCount, bricks, stiffness, fixedNodes, pause = async () => false) {
  const order = numberNodes(nodeCount, bricks, fixedNodes); // held corners get -1: they can't move
  const size = 3 * order.reduce((count, n) => count + (n >= 0), 0);

  // Row i of the triangle only stores columns first[i] … i.
  const first = Int32Array.from({ length: size }, (_, i) => i);
  for (const brick of bricks) {
    const free = brick.map((n) => order[n]).filter((n) => n >= 0);
    const lowest = 3 * Math.min(...free);
    for (const n of free) for (let i = 3 * n; i < 3 * n + 3; i++) first[i] = Math.min(first[i], lowest);
  }
  const start = new Int32Array(size + 1);
  for (let i = 0; i < size; i++) start[i + 1] = start[i] + i - first[i] + 1;
  const L = new Float64Array(start[size]);

  bricks.forEach((brick, e) => {
    const K = stiffness(e);
    for (let a = 0; a < 24; a++) {
      const nodeA = order[brick[Math.floor(a / 3)]];
      if (nodeA < 0) continue;
      const i = 3 * nodeA + (a % 3);
      for (let b = 0; b < 24; b++) {
        const nodeB = order[brick[Math.floor(b / 3)]];
        const j = 3 * nodeB + (b % 3);
        if (nodeB >= 0 && j <= i) L[start[i] + j - first[i]] += K[a * 24 + b];
      }
    }
  });

  for (let i = 0; i < size; i++) {
    const rowI = start[i] - first[i];
    for (let j = first[i]; j < i; j++) {
      const rowJ = start[j] - first[j];
      let sum = L[rowI + j];
      for (let k = Math.max(first[i], first[j]); k < j; k++) sum -= L[rowI + k] * L[rowJ + k];
      L[rowI + j] = sum / L[rowJ + j];
    }
    let left = L[rowI + i];
    for (let k = first[i]; k < i; k++) left -= L[rowI + k] ** 2;
    if (!(left > 0)) throw new Error('part of the shape is not held by anything');
    L[rowI + i] = Math.sqrt(left);
    if (i % PAUSE_EVERY === 0 && await pause()) return null;
  }

  return (force) => {
    const x = new Float64Array(size);
    order.forEach((n, node) => { if (n >= 0) for (let d = 0; d < 3; d++) x[3 * n + d] = force[3 * node + d]; });
    for (let i = 0; i < size; i++) {
      const row = start[i] - first[i];
      for (let k = first[i]; k < i; k++) x[i] -= L[row + k] * x[k];
      x[i] /= L[row + i];
    }
    for (let i = size - 1; i >= 0; i--) {
      const row = start[i] - first[i];
      x[i] /= L[row + i];
      for (let k = first[i]; k < i; k++) x[k] -= L[row + k] * x[i];
    }
    const movement = new Float64Array(3 * nodeCount);
    order.forEach((n, node) => { if (n >= 0) for (let d = 0; d < 3; d++) movement[3 * node + d] = x[3 * n + d]; });
    return movement;
  };
}

/** Number the free corners like a wave that starts at one end ("reverse Cuthill–McKee"). */
function numberNodes(nodeCount, bricks, fixedNodes) {
  const order = new Int32Array(nodeCount).fill(-1);
  const held = new Set(fixedNodes);
  const neighbours = Array.from({ length: nodeCount }, () => new Set());
  for (const brick of bricks) {
    for (const a of brick) for (const b of brick) if (!held.has(a) && !held.has(b)) neighbours[a].add(b);
  }
  const wave = (from) => {
    const seen = new Set([from]);
    for (const n of seen) { // a Set also visits what is added on the way
      [...neighbours[n]].sort((a, b) => neighbours[a].size - neighbours[b].size).forEach((m) => seen.add(m));
    }
    return [...seen];
  };
  let from = 0;
  while (held.has(from)) from++;
  let nodes = wave(from);
  for (let i = 0; i < 2; i++) nodes = wave(nodes.at(-1)); // find an end of the shape
  if (nodes.length + held.size !== nodeCount) throw new Error('the shape is in loose pieces');
  nodes.reverse().forEach((node, i) => { order[node] = i; });
  return order;
}
