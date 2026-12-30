// panel.js — the program of the chosen Pico: editor, Run, Stop and messages.

import { setupEditor } from '../../electronics/editor.js';
import { PROGRAMS } from './programs.js';

const el = (id) => document.getElementById(id);
const STATES = {
  off: ['careful', 'No power'], starting: ['', 'Starting…'], running: ['good', 'Running'], finished: ['', 'Finished: the program reached its last line'],
  stopped: ['', 'Stopped'], error: ['bad', 'Error'], stuck: ['bad', 'Stuck: it calculates without a break. Press Stop.'],
};

/** page: { change(part, code), runner, power() } */
export function setupPicoPanel(page) {
  let part = null;
  let known = null; // the text the buttons and the editor agree on
  const editor = setupEditor((code) => { known = code; page.change(part, code); show(); });
  const pick = el('pico-program');
  pick.append(new Option('My own', ''), ...Object.entries(PROGRAMS).map(([key, { name }]) => new Option(name, key)));

  const run = () => { page.power(); page.runner.restart(part.id); };
  pick.addEventListener('change', () => {
    if (!pick.value) return show();
    page.change(part, PROGRAMS[pick.value].code, true);
    choose(part);
    run();
  });
  el('pico-run').addEventListener('click', run);
  el('pico-stop').addEventListener('click', () => page.runner.halt(part.id));

  /** Status and messages. */
  function show() {
    if (!part) return;
    const { state, error, lines, code } = page.runner.of(part.id);
    const [tone, text] = STATES[state];
    const changed = code !== undefined && code !== part.values.code;
    el('pico-state').textContent = changed ? 'You changed the program. Press Run to try it.' : error && state === 'error' ? `Error${error.line ? ` in line ${error.line}` : ''}: ${error.text.split('\n').at(-1)}` : text;
    el('pico-state').dataset.state = changed ? 'careful' : tone;
    el('pico-stop').disabled = !['starting', 'running', 'stuck'].includes(state);
    pick.value = Object.keys(PROGRAMS).find((key) => PROGRAMS[key].code === part.values.code) ?? '';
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
