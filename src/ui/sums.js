// sums.js — reads what people type into a number field: "42", "3,5" or "(80-4)/2".
// WHY not eval(): that would run any code someone types or pastes.

const TOKEN = /\s*(\d+\.?\d*|\.\d+|[-+*/()])/y;

/** Returns the number, or null if this isn't a complete number or sum. */
export function calculate(text) {
  const clean = text.trim().replace(/\s*mm$/, '').replaceAll(',', '.').replace(/[×·x]/gi, '*').replace(/[÷:]/g, '/').replace(/[−–]/g, '-');
  const tokens = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < clean.length) {
    const match = TOKEN.exec(clean); // starts where the last one ended
    if (!match) return null;
    tokens.push(match[1]);
  }
  let at = 0;
  // Each level calls the one that has to be worked out first: brackets, then × ÷, then + −.
  const single = () => {
    const token = tokens[at++];
    if (token === '-') return -single();
    if (token === '+') return single();
    if (token === '(') {
      const inside = sum();
      return tokens[at++] === ')' ? inside : NaN;
    }
    return token === undefined ? NaN : Number(token);
  };
  const chain = (next, signs) => () => {
    let result = next();
    while (signs[tokens[at]]) result = signs[tokens[at++]](result, next());
    return result;
  };
  const product = chain(single, { '*': (a, b) => a * b, '/': (a, b) => a / b });
  const sum = chain(product, { '+': (a, b) => a + b, '-': (a, b) => a - b });
  const result = sum();
  return at === tokens.length && Number.isFinite(result) ? result : null;
}

/** Is there something to work out, so that showing the answer helps? */
export const isSum = (text) => /\d.*[-+*/×÷·x:−–(]/i.test(text.trim()) || text.includes('(');
