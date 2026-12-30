// firstSteps.js — the first time on a page: a few things to try, one by one.
//
// WHY no tour or video: people learn a program by using it. In a study with 70 people, those who
// read a tutorial first did no better (see cad-research-findings.md). So you do the real thing,
// and the next step appears by itself. It can be skipped, and it never comes back.

import { svgOf } from './icons.js';

const KEY = 'fabricator-first-steps';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } };

export class FirstSteps {
  /** page: its name. steps: [{ when: 'event', text }]. end: what to say at last. */
  constructor(page, steps, end) {
    this.page = page;
    this.steps = steps;
    this.end = end;
    this.done = new Set();
    this.over = true;
  }

  /** Show them, unless this person has already had them. Only makes sense with a fresh example. */
  begin() {
    if (read()[this.page]) return;
    this.over = false;
    this.box = document.createElement('section');
    this.box.id = 'first-steps';
    this.box.innerHTML = '<div class="line"><b></b><div class="dots" aria-hidden="true"></div><button type="button">Skip</button></div><p role="status"></p>';
    this.box.querySelector('button').addEventListener('click', () => this.finish());
    document.querySelector('.panel').prepend(this.box);
    this.show();
  }

  /** Out of the way for a moment, while something else needs the room. */
  hide(yes) {
    if (this.box) this.box.hidden = yes;
  }

  /** Tell what the person just did. */
  did(event) {
    const n = this.steps.findIndex((s) => s.when === event);
    if (this.over || n < 0 || this.done.has(event)) return;
    for (const { when } of this.steps.slice(0, n + 1)) this.done.add(when); // whoever skips ahead knows the rest
    this.show();
  }

  show() {
    const now = this.steps.find((s) => !this.done.has(s.when));
    this.box.querySelector('b').textContent = now ? 'Try it' : 'Well done!';
    this.box.querySelector('p').textContent = now ? now.text : this.end;
    this.box.querySelector('button').textContent = now ? 'Skip' : 'Close';
    this.box.querySelector('.dots').innerHTML = this.steps.map((s) => `<i class="${this.done.has(s.when) ? 'done' : s === now ? 'now' : ''}">${this.done.has(s.when) ? svgOf('check') : ''}</i>`).join('');
    if (!now) this.remember();
  }

  remember() {
    try { localStorage.setItem(KEY, JSON.stringify({ ...read(), [this.page]: true })); } catch { /* then it comes back next time */ }
  }

  finish() {
    if (this.over) return;
    this.remember();
    this.over = true;
    this.box.remove();
  }
}
