// gerber.js — the files a board factory needs: one Gerber file for each layer, and the drill files.
// Written after the public "Gerber Layer Format Specification" (Ucamco) and the XNC drill format.
// In these files y counts upwards, on our boards downwards.

import { RULES, holesOf } from './board.js';
import { INK, silkOf } from './silk.js';

const MASK = 0.05; // mm: the green lacquer stays this far away from the copper

/** One Gerber file. draw(pen) gets { line(points, width), pad(x, y, wide, high, square) }. */
function gerber(board, kind, draw) {
  const sizes = new Map();
  const body = [];
  let now = null;
  const n = (v) => Math.round(v * 1e6);
  const at = (x, y) => `X${n(x)}Y${n(board.height - y)}`;
  const use = (shape) => {
    if (!sizes.has(shape)) sizes.set(shape, 10 + sizes.size);
    if (now !== shape) body.push(`D${sizes.get(shape)}*`);
    now = shape;
  };
  draw({
    line(points, width) {
      use(`C,${width.toFixed(4)}`);
      body.push(`${at(points[0], points[1])}D02*`);
      for (let i = 2; i < points.length; i += 2) body.push(`${at(points[i], points[i + 1])}D01*`);
    },
    pad(x, y, wide, high, square) {
      use(square ? `R,${wide.toFixed(4)}X${high.toFixed(4)}` : Math.abs(wide - high) < 1e-6 ? `C,${wide.toFixed(4)}` : `O,${wide.toFixed(4)}X${high.toFixed(4)}`);
      body.push(`${at(x, y)}D03*`);
    },
  });
  return [
    '%TF.GenerationSoftware,Fabricator Engine,Circuit,1*%', `%TF.FileFunction,${kind}*%`, `%TF.FilePolarity,${kind.startsWith('Soldermask') ? 'Negative' : 'Positive'}*%`,
    '%FSLAX46Y46*%', '%MOMM*%', '%LPD*%', 'G01*',
    ...[...sizes].map(([shape, code]) => `%ADD${code}${shape}*%`), ...body, 'M02*', '',
  ].join('\n');
}

/** holes: [{ x, y, drill }] */
function drillFile(board, holes, plated) {
  const sizes = [...new Set(holes.map((h) => h.drill))].sort((a, b) => a - b);
  return [
    'M48', `; #@! TF.FileFunction,${plated ? 'Plated,1,2,PTH' : 'NonPlated,1,2,NPTH'}`, 'METRIC,TZ', ...sizes.map((s, i) => `T${i + 1}C${s.toFixed(3)}`), '%', 'G90', 'G05',
    ...sizes.flatMap((s, i) => [`T${i + 1}`, ...holes.filter((h) => h.drill === s).map((h) => `X${h.x.toFixed(4)}Y${(board.height - h.y).toFixed(4)}`)]), 'M30', '',
  ].join('\n');
}

/** Returns { 'name.gbr': text }. */
export function factoryFiles(board, name = 'board') {
  const holes = board.places.flatMap(holesOf);
  const copper = (layer) => (pen) => {
    for (const t of board.tracks) if (t.layer === layer) pen.line(t.line, t.width);
    for (const h of holes) pen.pad(h.x, h.y, h.wide, h.high, h.square);
    for (const v of board.vias) pen.pad(v.x, v.y, RULES.via, RULES.via);
  };
  const mask = (pen) => {
    for (const h of holes) pen.pad(h.x, h.y, h.wide + 2 * MASK, h.high + 2 * MASK, h.square);
    for (const [x, y] of board.screws) pen.pad(x, y, RULES.screw + 2 * MASK, RULES.screw + 2 * MASK);
  };
  const { width: w, height: h } = board;
  const files = {
    [`${name}-top.gtl`]: gerber(board, 'Copper,L1,Top', copper(0)),
    [`${name}-bottom.gbl`]: gerber(board, 'Copper,L2,Bot', copper(1)),
    [`${name}-top-mask.gts`]: gerber(board, 'Soldermask,Top', mask),
    [`${name}-bottom-mask.gbs`]: gerber(board, 'Soldermask,Bot', mask),
    [`${name}-print.gto`]: gerber(board, 'Legend,Top', (pen) => { for (const l of silkOf(board, board.title).lines) pen.line(l, INK); }),
    [`${name}-edge.gko`]: gerber(board, 'Profile,NP', (pen) => pen.line([0, 0, w, 0, w, h, 0, h, 0, 0], 0.1)),
    [`${name}.drl`]: drillFile(board, [...holes, ...board.vias.map((v) => ({ ...v, drill: RULES.viaDrill }))], true),
  };
  if (board.screws.length) files[`${name}-screws.drl`] = drillFile(board, board.screws.map(([x, y]) => ({ x, y, drill: RULES.screw })), false);
  return files;
}
