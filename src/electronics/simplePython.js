// simplePython.js — lets ordinary Pico programs, with "while True:" and "time.sleep()", run here.
//
// WHY: on a real Pico, sleep() simply stops everything. Here the robot or circuit goes on meanwhile,
// so the program must hand over the turn while it waits. Python has a word for that: await.
// This file puts it in, at the right places:
//   time.sleep(1)      → (await _c.sleep(1))
//   while True:        → while (not _c.due() or await _c.rest()) and (True):
//   def blink():       → async def blink():      if blink waits somewhere inside
//   blink()            → (await blink())
// Lines stay on their place, so the line numbers in error messages are right.

const WAITS = ['sleep', 'sleep_ms', 'sleep_us'];

/** Cut a program into pieces: names, numbers, strings, comments, line ends, spaces, signs. */
export function pieces(code) {
  const list = [];
  const rule = /(?<string>[rRbBfFuU]{0,2}(?:"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\[\s\S]|[^"\\\n])*(?:"|$|(?=\n))|'(?:\\[\s\S]|[^'\\\n])*(?:'|$|(?=\n))))|(?<comment>#[^\n]*)|(?<name>[\p{L}_][\p{L}\p{N}_]*)|(?<number>\d[\w.]*)|(?<line>\n)|(?<space>[ \t\r\f]+|\\\n)|(?<sign>[\s\S])/gu;
  for (const m of code.matchAll(rule)) {
    const [kind, text] = Object.entries(m.groups).find(([, v]) => v !== undefined);
    list.push({ kind, text });
  }
  return list;
}

export function awaitEverywhere(code) {
  const all = pieces(code);
  const words = all.map((p, i) => ({ ...p, i })).filter((p) => !['space', 'comment'].includes(p.kind)); // without the line breaks inside brackets, see below
  const { heads, functionAt, functions } = structure(all);

  // What do sleep and time have been called in this program?
  const modules = new Set();
  const direct = new Map();
  for (const { from, to } of heads) {
    const text = all.slice(from, to).map((p) => p.text).join('');
    let m = text.match(/^\s*import\s+(.*)$/s);
    if (m) for (const part of m[1].split(',')) { const [, name, , alias] = part.match(/^\s*([\w.]+)(\s+as\s+(\w+))?/) ?? []; if (['time', 'utime'].includes(name)) modules.add(alias ?? name); }
    m = text.match(/^\s*from\s+(?:u?time)\s+import\s+(.*)$/s);
    if (m) for (const part of m[1].replace(/[()]/g, '').split(',')) { const [, name, , alias] = part.match(/^\s*([\w*]+)(\s+as\s+(\w+))?/) ?? []; if (name === '*') WAITS.forEach((w) => direct.set(w, w)); else if (WAITS.includes(name)) direct.set(alias ?? name, name); }
  }

  // Calls: the first piece of "a.b.c(", its last name, and the bracket
  const calls = [];
  words.forEach((w, k) => {
    if (w.kind !== 'name' || words[k + 1]?.text !== '(') return;
    // Back to where the expression starts: robots[2].arm().wave( starts at "robots"
    let first = k;
    while (words[first - 1]?.text === '.') {
      let i = first - 2;
      for (; ')]'.includes(words[i]?.text ?? '-'); i--) {
        let d = 0;
        for (; i >= 0; i--) { if (')]}'.includes(words[i].text)) d++; if ('([{'.includes(words[i].text) && --d === 0) break; }
      }
      if (!['name', 'string'].includes(words[i]?.kind)) return;
      first = i;
    }
    const before = words[first - 1]?.text;
    if (['def', 'class', 'await', 'lambda'].includes(before)) return;
    let deep = 0;
    let end = k + 1;
    for (; end < words.length; end++) { if ('([{'.includes(words[end].text)) deep++; if (')]}'.includes(words[end].text) && --deep === 0) break; }
    if (deep) return;
    const path = words.slice(first, k + 1).filter((x) => x.kind === 'name').map((x) => x.text); // time.sleep → time, sleep
    calls.push({ start: words[first].i, bracket: words[k + 1].i, end: words[end].i, name: w.text, path, inside: functionAt(w.i) });
  });
  const waitOf = ({ path, name }) => (path.length === 2 && modules.has(path[0]) && WAITS.includes(name) ? name : path.length === 1 ? direct.get(name) : undefined);

  // Which functions wait? Those with a sleep or a while in them, and those that call such a one.
  const loops = heads.filter((h) => h.word === 'while');
  const can = functions.filter((f) => !f.async && !f.fixed);
  const slow = new Set();
  const mark = (f) => { if (f && can.includes(f) && !slow.has(f)) { slow.add(f); return true; } return false; };
  for (const c of calls) if (waitOf(c)) mark(c.inside);
  for (const l of loops) mark(functionAt(l.from));
  const targetOf = (c) => {
    const found = [...slow].filter((f) => f.name === c.name);
    return found.find((f) => (c.path.length === 1 ? !f.method : f.method)) ?? null;
  };
  for (let again = true; again;) { again = false; for (const c of calls) if (targetOf(c) && mark(c.inside)) again = true; }

  // Now write it down. before/after: text to add around a piece; swap: another text for it.
  const before = new Map();
  const after = new Map();
  const swap = new Map();
  const add = (map, i, text, front) => map.set(i, front ? text + (map.get(i) ?? '') : (map.get(i) ?? '') + text);
  const waits = (f) => !f || f.async || slow.has(f); // may there be an "await" in this function?
  for (const f of slow) add(before, f.def, 'async ', true);
  for (const c of calls) {
    const wait = waitOf(c);
    const target = targetOf(c);
    if (!wait && !target) continue;
    const free = waits(c.inside) && !inLambda(all, c.start);
    if (wait) {
      for (let i = c.start; i < c.bracket; i++) swap.set(i, '');
      add(before, c.start, free ? `(await _c.${wait}` : `(_c.skip_${wait}`);
      add(after, c.end, ')');
    } else if (free) {
      add(before, c.start, target.method ? '(await _c.maybe(' : '(await ');
      add(after, c.end, target.method ? '))' : ')');
    }
  }
  for (const l of loops) {
    if (!waits(functionAt(l.from))) { add(after, l.at, ' _c.turn() and ('); add(before, l.colon, ')', true); continue; }
    add(after, l.at, ' (not _c.due() or await _c.rest()) and (');
    add(before, l.colon, ')', true);
  }
  return all.map((p, i) => (before.get(i) ?? '') + (swap.get(i) ?? p.text) + (after.get(i) ?? '')).join('');
}

function inLambda(all, i) {
  for (let k = i - 1; k >= 0 && all[k].kind !== 'line'; k--) if (all[k].text === 'lambda') return true;
  return false;
}

/** Finds the statements, and which function each piece belongs to. */
function structure(all) {
  const heads = []; // every statement: { from, to, indent, word, at, colon }
  let deep = 0;
  let from = 0;
  const close = (to) => {
    let first = from;
    while (first < to && ['space', 'comment', 'line'].includes(all[first].kind)) first++;
    if (first < to) {
      const space = all.slice(from, first).filter((p) => p.kind === 'space').map((p) => p.text).join('');
      const head = { from: first, to, indent: space.replace(/\t/g, '        ').length, word: all[first].text, at: first };
      if (head.word === 'async') { head.async = true; for (head.at++; all[head.at]?.kind === 'space';) head.at++; head.word = all[head.at]?.text; }
      let d = 0;
      for (let i = first; i < to; i++) { if ('([{'.includes(all[i].text)) d++; if (')]}'.includes(all[i].text)) d--; if (all[i].text === ':' && !d && !inLambda(all, i)) { head.colon = i; break; } }
      heads.push(head);
    }
    from = to + 1;
  };
  all.forEach((p, i) => {
    if (p.kind === 'sign' && '([{'.includes(p.text)) deep++;
    if (p.kind === 'sign' && ')]}'.includes(p.text)) deep = Math.max(0, deep - 1);
    if ((p.kind === 'line' && !deep) || (p.text === ';' && !deep)) close(i);
  });
  close(all.length);

  const functions = [];
  const stack = [];
  heads.forEach((h, k) => {
    const sameLine = k && all.slice(heads[k - 1].to, h.from).every((p) => p.kind !== 'line'); // after a ";"
    if (!sameLine) while (stack.length && stack.at(-1).indent >= h.indent) stack.at(-1).end = h.from, stack.pop();
    if (h.word === 'class') stack.push({ kind: 'class', indent: h.indent });
    if (h.word === 'def') {
      const name = all.slice(h.at + 1).find((p) => p.kind === 'name')?.text ?? '';
      const f = { kind: 'def', name, indent: h.indent, def: h.at, start: h.from, end: all.length, async: h.async, method: stack.at(-1)?.kind === 'class' };
      // These can't become "async": Python itself calls them
      const above = heads[k - 1];
      f.fixed = /^__\w+__$/.test(name) || (above && all[above.from].text === '@');
      functions.push(f);
      stack.push(f);
    }
  });
  const functionAt = (i) => functions.filter((f) => i > f.start && i < f.end).at(-1) ?? null;
  for (const f of functions) if (all.slice(f.start, f.end).some((p, k) => p.text === 'yield' && functionAt(f.start + k) === f)) f.fixed = true;
  return { heads: heads.filter((h) => h.word !== 'while' || h.colon !== undefined), functions, functionAt };
}
