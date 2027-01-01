// riders.js — which parts sit on which. Every part that was put on something remembers it
// (part.on), so a wheel comes along when you move, turn, copy or mirror its motor.
//
// parts: Map of id → { on }. "on" is the id of another part, or nothing.

const copiesIn = (parts, ids) => new Set([...ids].map((id) => parts.get(id)?.of?.copy).filter((c) => c !== undefined));
/** The same ids, but of a saved actuator always all parts. */
export function wholes(parts, ids) {
  const copies = copiesIn(parts, ids);
  return copies.size ? [...new Set([...ids, ...[...parts].filter(([, { of }]) => copies.has(of?.copy)).map(([id]) => id)])] : ids;
}

/** Everything that sits on these parts, and what sits on that, without the parts themselves. */
export function ridersOf(parts, ids) {
  const found = new Set(ids);
  let before;
  do {
    before = found.size;
    const copies = copiesIn(parts, found);
    for (const [id, { on, of }] of parts) if (found.has(on) || copies.has(of?.copy)) found.add(id);
  } while (found.size > before);
  return [...found].filter((id) => !ids.includes(id));
}

/** The part at the bottom: a wheel sits on a motor, the motor on the plate → the plate. Null if it sits on nothing. */
export function bottomOf(parts, id) {
  const seen = new Set([id]);
  let at = id;
  while (parts.has(parts.get(at)?.on) && !seen.has(parts.get(at).on)) {
    at = parts.get(at).on;
    seen.add(at);
  }
  return at === id ? null : at;
}

/** The real parts that carry this one: the motor of a wheel. Not your own part below them. */
export function carriersOf(parts, id, isReal) {
  const found = [];
  let { on } = parts.get(id);
  while (parts.has(on) && isReal(on) && on !== id && !found.includes(on)) {
    found.push(on);
    ({ on } = parts.get(on));
  }
  return found;
}

/** Copies sit on the copy of what the first one sat on, or else on the same thing. copies: [[part, copy]] */
export function hung(copies) {
  const now = new Map(copies.map(([part, copy]) => [part.id, copy.id]));
  // What was attached to a part (see attach.js) is attached to the copy of it, but never to the first one too
  return copies.map(([part, copy]) => ({ ...copy, ...(part.on !== undefined && { on: now.get(part.on) ?? part.on }), ...(part.holds && { holds: part.holds.filter((id) => now.has(id)).map((id) => now.get(id)) }) }));
}

/**
 * The same tool, but what sits on the parts comes along. It says so, and you can switch it off.
 * along: ids of what sits on them. room: is there a real part that had room cut for it?
 * carried: "along" also has what they sit on themselves.
 */
export function withRiders(tool, along, room = false, carried = false) {
  if (!along.length && !room) return tool;
  const own = Object.getOwnPropertyDescriptor(tool, 'choices');
  const many = carried ? 'With what it sits on' : along.length > 1 ? `${along.length} parts on it too` : 'The part on it too';
  Object.assign(tool.values, { along: true, room: true });
  Object.defineProperty(tool, 'choices', {
    get() {
      return [
        ...(own?.get ? own.get.call(tool) : own?.value ?? []),
        ...(along.length ? [{ key: 'along', label: 'What sits on it', options: [[true, many], [false, 'Only this']] }] : []),
        ...(room ? [{ key: 'room', label: 'Room in the part below', options: [[true, 'Cut room for it'], [false, 'Leave as it is']] }] : []),
      ];
    },
  });
  const { step } = tool;
  tool.step = () => {
    const done = step.call(tool);
    if (!done) return done;
    const { along: a, room: r, ...rest } = done; // some tools hand on all their values
    return { ...rest, ...(tool.values.along && along.length && { along }), ...(room && tool.values.room && { room: true }) };
  };
  return tool;
}
