// Themes: whatever colours somebody picks, everything can be read.
import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanTheme, contrast, mix, paletteOf, readable, THEMES, USUAL, varsOf } from '../src/ui/themes.js';

const PLACES = ['--surface', '--raised', '--sunken', '--bg', '--pressed'];
function check(theme) {
  const v = varsOf(theme);
  const worst = (name) => Math.min(...PLACES.map((p) => contrast(v[name], v[p])));
  assert.ok(worst('--text') >= 5.5, `${theme.name}: text ${worst('--text').toFixed(1)}`);
  assert.ok(worst('--muted') >= 4.5, `${theme.name}: small text ${worst('--muted').toFixed(1)}`);
  assert.ok(worst('--accent') >= 3.2, `${theme.name}: highlight ${worst('--accent').toFixed(1)}`);
  assert.ok(contrast(v['--on-accent'], v['--accent']) >= 4.5, `${theme.name}: text on the highlight`);
  for (const name of ['--good', '--careful', '--bad', '--data']) assert.ok(worst(name) >= 3.2, `${theme.name}: ${name} ${worst(name).toFixed(1)}`);
}

test('the contrast formula gives the known numbers', () => {
  assert.equal(contrast('#000000', '#ffffff'), 21);
  assert.ok(Math.abs(contrast('#767676', '#ffffff') - 4.54) < 0.01);
  assert.equal(mix('#000000', '#ffffff', 0.5), '#808080');
  assert.equal(readable('#1b2128', '#ffffff'), '#1b2128', 'what can be read stays as it is');
});

test('every ready-made theme can be read, and the usual one changes nothing', () => {
  assert.deepEqual(varsOf(USUAL), {});
  for (const theme of THEMES.slice(1)) check(theme);
});

test('so can any colours, also silly ones', () => {
  let seed = 7;
  const next = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const any = () => `#${Math.floor(next() * 0xffffff).toString(16).padStart(6, '0')}`;
  const bad = [];
  for (let n = 0; n < 400; n++) { const t = cleanTheme({ name: `n${n}`, panel: any(), text: any(), accent: any(), picture: any(), part: any() }); try { check(t); } catch (e) { bad.push(`${t.panel} ${e.message}`); } }
  assert.deepEqual(bad.slice(0, 5), [], `${bad.length} of 400`);
  check(cleanTheme({ panel: '#808080', text: '#808080', accent: '#808080' }));
});

test('nonsense in the storage becomes a theme', () => {
  for (const t of [null, {}, { panel: 'red', round: 'x', name: 5 }, { panel: '#12345', text: 'url(x)' }]) {
    const c = cleanTheme(t);
    assert.equal(c.panel, USUAL.panel);
    assert.ok(c.round >= 0 && c.round <= 16 && typeof c.name === 'string');
  }
  assert.equal(paletteOf(USUAL).usual, true);
});
