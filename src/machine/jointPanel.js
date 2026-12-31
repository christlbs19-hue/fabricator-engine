// jointPanel.js — what holds what, as a list that you can change.

import { fillChoice } from '../ui/choice.js';
import { KINDS } from './assemble.js';
import { halfName } from './pieces.js';

const el = (id) => document.getElementById(id);
const WORDS = { ...KINDS, ball: 'Rolls every way' };

export class JointPanel {
  /** onChoose(contact or joint, or null): light it up. onChange(id, setting or null): the person decided. onBelt(id, on). */
  constructor({ onChoose, onChange, onBelt }) {
    Object.assign(this, { onChoose, onChange, onBelt, chosen: null, only: null });
    el('joint-close').addEventListener('click', () => this.choose(null));
    el('joint-auto').addEventListener('click', () => onChange(this.chosen.id, null));
  }

  show(assembled, joins, names) {
    Object.assign(this, { assembled, joins, names });
    const id = this.chosen?.id;
    this.chosen = null;
    this.list();
    const again = id && [...assembled.contacts, ...assembled.joints, ...assembled.belts].find((c) => c.id === id);
    if (again) this.choose(again, false);
    else el('joint').hidden = true;
  }

  /** Only what belongs to this piece, or everything with null. */
  filter(piece) {
    this.only = piece?.part ?? null;
    this.list();
  }

  nameOf(piece, half = true) { return (this.names.get(piece.part.id) ?? piece.name) + (half ? halfName(piece) : ''); }

  list() {
    const { assembled, only } = this;
    const mine = (c) => !only || c.a.part === only || c.b.part === only;
    const contacts = assembled.contacts.filter((c) => mine(c) && !(c.kind === 'loose' && c.rank === 0));
    const own = assembled.joints.concat(assembled.stuck).filter((j) => j.own && mine(j));
    const moves = contacts.filter((c) => c.kind === 'turns' || c.kind === 'slides');
    const row = (c) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.kind = c.kind;
      button.dataset.id = c.id;
      button.setAttribute('aria-pressed', c.id === this.chosen?.id);
      const text = document.createElement('span');
      text.textContent = c.own ? this.nameOf(c.b) : `${this.nameOf(c.a)} – ${this.nameOf(c.b)}`;
      const kind = document.createElement('b');
      kind.textContent = c.belt ? (c.on ? 'Belt' : 'No belt') : c.stuck ? 'Stuck' : c.thread && c.kind === 'slides' && !this.joins[c.id] ? 'Thread' : WORDS[c.kind] + (this.joins[c.id] ? ' ✎' : '');
      button.append(text, kind);
      button.addEventListener('click', () => this.choose(c.id === this.chosen?.id ? null : c));
      return button;
    };
    const nothing = (text) => Object.assign(document.createElement('p'), { className: 'note', textContent: text });
    const fill = (id, list, text) => el(id).replaceChildren(...(list.length ? list.map(row) : [nothing(text)]));
    fill('moving', [...own, ...moves, ...assembled.belts.filter(mine)], 'Nothing yet.');
    const order = { loose: 0, fixed: 1 };
    fill('held', contacts.filter((c) => !moves.includes(c)).sort((a, b) => order[a.kind] - order[b.kind]), 'No parts touch each other.');
    el('held-title').textContent = only ? `What touches: ${this.names.get(only.id) ?? only.name}` : 'What is held together';
  }

  showBelt(belt) {
    el('joint-title').textContent = `Belt: ${this.nameOf(belt.a)} to ${this.nameOf(belt.b)}`;
    el('joint-why').textContent = `They lie in one line, so a toothed belt fits around them: ${belt.length.toFixed(0)} mm long, ${belt.teeth.toFixed(1)} teeth. Shops have whole numbers of teeth: move one pulley until it fits.`;
    el('joint-kind').replaceChildren();
    el('joint-kind').hidden = false;
    el('joint-axis').hidden = el('joint-auto').hidden = true;
    fillChoice(el('joint-kind'), 'joint-belt', [[true, 'Belt'], [false, 'No belt']], belt.on, (on) => this.onBelt(belt.id, on));
  }

  choose(c, tell = true) {
    this.chosen = c;
    for (const b of document.querySelectorAll('.rows > button[data-id]')) b.setAttribute('aria-pressed', b.dataset.id === c?.id);
    el('joint').hidden = !c;
    if (c?.belt) this.showBelt(c);
    else if (c) {
      const own = Boolean(c.own);
      el('joint-title').textContent = own ? this.nameOf(c.b) : `${this.nameOf(c.a)} and ${this.nameOf(c.b)}`;
      const why = own ? (c.stuck ? 'Both halves are fixed to each other by other parts, so it can’t move. Make one of those joints “Not joined”.' : 'This is how the part itself is made.')
        : [c.why, c.deep ? `They are ${c.deep.toFixed(1)} mm inside each other. On the Model page you can make room.` : null, this.joins[c.id] ? null : 'Found by itself.'].filter(Boolean).join(' ');
      el('joint-why').textContent = why;
      el('joint-kind').replaceChildren();
      el('joint-axis').replaceChildren();
      el('joint-kind').hidden = own;
      const setting = this.joins[c.id];
      if (!own) fillChoice(el('joint-kind'), 'joint-kind-choice', Object.entries(KINDS), c.kind, (kind) => this.onChange(c.id, { ...setting, kind }));
      const moving = !own && setting && (c.kind === 'turns' || c.kind === 'slides');
      el('joint-axis').hidden = !moving;
      if (moving) {
        const start = setting.along ?? (c.kind === 'slides' && !c.pin ? 'long' : 'out');
        fillChoice(el('joint-axis'), 'joint-axis-choice', [['out', c.pin ? 'Pin' : 'Straight'], ['long', 'Along'], ['x', 'X'], ['y', 'Y'], ['z', 'Z']], start, (along) => this.onChange(c.id, { ...setting, kind: c.kind, along }));
      }
      el('joint-auto').hidden = !setting;
    }
    if (c && tell) el('joint').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    if (tell) this.onChoose(c);
  }
}
