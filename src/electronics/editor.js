// editor.js — a small code editor: line numbers, and help with Python's indentation.

const LINE_HEIGHT = 20; // px, must match style.css

export function setupEditor(onChange) {
  const code = document.getElementById('code');
  const numbers = document.getElementById('line-numbers');
  let count = 0;

  const showNumbers = () => {
    const lines = code.value.split('\n').length;
    if (lines !== count) {
      count = lines;
      numbers.textContent = Array.from({ length: lines }, (_, i) => i + 1).join('\n');
    }
    numbers.scrollTop = code.scrollTop;
  };
  const insert = (text) => {
    code.setRangeText(text, code.selectionStart, code.selectionEnd, 'end');
    showNumbers();
    onChange(code.value);
  };

  code.addEventListener('scroll', () => { numbers.scrollTop = code.scrollTop; });
  code.addEventListener('input', (event) => {
    // After Enter, start the new line as far in as the one above; further after a ":".
    if (event.inputType === 'insertLineBreak' || event.inputType === 'insertParagraph') {
      const above = code.value.slice(0, code.selectionStart).split('\n').at(-2) ?? '';
      const indent = above.match(/^ */)[0] + (/:\s*(#.*)?$/.test(above) ? '    ' : '');
      if (indent) return insert(indent);
    }
    showNumbers();
    onChange(code.value);
  });
  document.getElementById('indent').addEventListener('click', () => {
    insert('    ');
    code.focus();
  });

  return {
    get value() { return code.value; },
    set(text) {
      code.value = text;
      code.scrollTop = 0;
      showNumbers();
    },
    /** Select a line and scroll to it, without popping up the keyboard. */
    showLine(line) {
      const lines = code.value.split('\n');
      const start = lines.slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0);
      code.setSelectionRange(start, start + (lines[line - 1] ?? '').length);
      code.scrollTop = Math.max(0, (line - 4) * LINE_HEIGHT);
    },
  };
}
