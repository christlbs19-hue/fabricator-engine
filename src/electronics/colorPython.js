// colorPython.js — splits Python code into coloured pieces for the editor.

const PIECES = new RegExp([
  /(?<comment>#.*)/,
  /(?<string>"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?)/,
  /(?<keyword>\b(?:and|as|assert|async|await|break|class|continue|def|del|elif|else|except|finally|for|from|global|if|import|in|is|lambda|nonlocal|not|or|pass|raise|return|try|while|with|yield|True|False|None)\b)/,
  /(?<number>\b(?:0x[\da-fA-F]+|\d[\d_]*(?:\.\d*)?(?:e[+-]?\d+)?)\b)/,
].map((r) => r.source).join('|'), 'g');

/** Fills `box` with the code. Uses text nodes only, so code can never act as HTML. */
export function colorPython(box, code) {
  const parts = [];
  let done = 0;
  for (const match of code.matchAll(PIECES)) {
    if (match.index > done) parts.push(code.slice(done, match.index));
    const kind = Object.keys(match.groups).find((k) => match.groups[k] !== undefined);
    const span = document.createElement('span');
    span.className = `py-${kind}`;
    span.textContent = match[0];
    parts.push(span);
    done = match.index + match[0].length;
  }
  parts.push(`${code.slice(done)}\n`); // the extra line keeps scrolling in step at the end
  box.replaceChildren(...parts);
}
