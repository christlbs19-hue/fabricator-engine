// panel.js — the program of the chosen Pico: editor, Run, Stop and messages.

import { setupEditor } from '../../electronics/editor.js';
import { saveFile } from '../../ui/saveFile.js';
import { zip } from '../zip.js';
import { filesFor } from './libraries.js';
import { PROGRAMS } from './programs.js';

const el = (id) => document.getElementById(id);
const STATES = {
  off: ['careful', 'No power'], starting: ['', 'Starting…'], running: ['good', 'Running'], finished: ['', 'Finished: the program reached its last line'],
  stopped: ['', 'Stopped'], error: ['bad', 'Error'], stuck: ['bad', 'Stuck: it calculates without a break. Press Stop.'],
};

/** An error of MicroPython, with a hint for the ones that say little. */
function explain({ line, text }) {
  const last = text.split('\n').at(-1);
  const hint = /Errno 5|EIO/.test(last) ? ' No board answered: check its VCC, GND, SDA and SCL.' : /bad (SCL|SDA) pin/.test(last) ? ' This pin can’t do that on a Pico. I2C(0): SDA on 0, 4, 8, 12, 16 or 20, SCL on the next one.' : '';
  return `Error${line ? ` in line ${line}` : ''}: ${last}.${hint}`.replace(/\.\.$/, '.');
}

/** page: { change(part, code), runner, power() }. The list of ready programs may be missing. */
export function setupPicoPanel(page) {
  let part = null;
  let known = null; // the text the buttons and the editor agree on
  const editor = setupEditor((code) => { known = code; page.change(part, code); show(); });
  const pick = el('pico-program');
  pick?.append(new Option('My own', ''), ...Object.entries(PROGRAMS).map(([key, { name }]) => new Option(name, key)));

  const run = () => { page.power(); page.runner.restart(part.id); };
  pick?.addEventListener('change', () => {
    if (!pick.value) return show();
    page.change(part, PROGRAMS[pick.value].code, true);
    choose(part);
    run();
  });
  el('pico-run').addEventListener('click', run);
  el('pico-stop').addEventListener('click', () => page.runner.halt(part.id));

  el('pico-files').addEventListener('click', () => {
    const files = filesFor(part.values.code);
    if (Object.keys(files).length === 1) saveFile(new Blob([files['main.py']], { type: 'text/x-python' }), 'main.py');
    else saveFile(new Blob([zip(files)], { type: 'application/zip' }), 'pico-files.zip');
  });

  /** Status and messages. */
  function show() {
    if (!part) return;
    const { state, error, lines, code } = page.runner.of(part.id);
    const [tone, text] = STATES[state];
    const changed = code !== undefined && code !== part.values.code;
    el('pico-state').textContent = changed ? 'You changed the program. Press Run to try it.' : error && state === 'error' ? explain(error) : text;
    el('pico-state').dataset.state = changed ? 'careful' : tone;
    el('pico-stop').disabled = !['starting', 'running', 'stuck'].includes(state);
    if (pick) pick.value = Object.keys(PROGRAMS).find((key) => PROGRAMS[key].code === part.values.code) ?? '';
    const box = el('pico-messages');
    const atBottom = box.scrollTop + box.clientHeight > box.scrollHeight - 30;
    const all = lines.join('\n');
    if (box.textContent !== all) { box.textContent = all; if (atBottom) box.scrollTop = box.scrollHeight; } // don't pull you away from older lines
    box.hidden = !all;
  }

  /** Show this Pico, or nothing. */
  function choose(next) {
    const same = next === part;
    part = next;
    el('pico').hidden = !part;
    if (!part) return;
    if (!same || known !== part.values.code) { known = part.values.code; editor.set(known); }
    show();
  }
  return {
    choose,
    /** Something happened to a Pico. */
    update(id) {
      if (part?.id !== id) return;
      show();
      const { state, error } = page.runner.of(id);
      if (state === 'error' && error.line && error !== shown) { shown = error; if (document.activeElement !== el('code')) editor.showLine(error.line); }
    },
  };
}
let shown = null; // jump to an error once, not all the time
