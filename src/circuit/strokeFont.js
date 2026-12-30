// strokeFont.js — letters made of lines, because the machine that prints on boards draws lines.
// Each letter is 4 wide and 6 high: "xyxy…" are points, a space starts a new line. y goes down.

const LETTERS = {
  A: '0602204246 0444', B: '003041423303 334445360600', C: '41301001051636 3645', D: '002042442606 0600', E: '40000646 0333', F: '400006 0333',
  G: '41301001051636454323', H: '0006 4046 0343', I: '1030 2026 1636', J: '404536160504', K: '0006 4003 0346', L: '000646', M: '0600234046', N: '06004640',
  O: '103041453616050110', P: '06003041423303', Q: '103041453616050110 2446', R: '06003041423303 2346', S: '413010010213334445361605', T: '0040 2026', U: '000516364540', V: '002640',
  W: '0016233640', X: '0046 4006', Y: '002340 2326', Z: '00400646',
  0: '103041453616050110 0541', 1: '112026 1636', 2: '01103041420646', 3: '0110304142331323 334445361605', 4: '36300444', 5: '400003334445361605',
  6: '413010010516364544331304', 7: '004016', 8: '103041423313020110 1304051636454433', 9: '423313020110304145361605',
  '+': '2224 1333', '-': '1333', '.': '2526', ',': '2517', '/': '0640', ' ': '',
};

/** Lines for a text with its middle at x, y: [[x, y, x, y, …], …]. size: height of a letter in mm. */
export function textLines(text, x, y, size) {
  const unit = size / 6;
  const step = 5.5 * unit;
  const left = x - ((text.length * 5.5 - 1.5) * unit) / 2;
  return [...text.toUpperCase()].flatMap((letter, i) => (LETTERS[letter] ?? '').split(' ').filter(Boolean)
    .map((line) => [...line].map((n, k) => (k % 2 ? y - size / 2 + n * unit : left + i * step + n * unit))));
}
export const textWidth = (text, size) => ((text.length * 5.5 - 1.5) * size) / 6;
