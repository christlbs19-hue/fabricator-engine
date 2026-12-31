// make_light.mjs — makes the light copies of the parts, and their preview pictures.
//
// Only used by us, to prepare the library; the app loads the result. Needs Playwright (a browser
// to draw with) and meshoptimizer (npm install meshoptimizer, somewhere outside this project).
//
//   node make_light.mjs <folder with .raw files> <folder of meshoptimizer> [--sheet picture.png] [id ...]
//   node make_light.mjs <any folder> <folder of meshoptimizer> --own [id ...]   previews of the parts we drew ourselves
//
// 1. Look at the part from 60 sides. What you can never see (gears inside a servo) goes away.
// 2. Fewer triangles, as long as the surface moves less than about 0.1 mm.
// 3. Save it small: public/library/<id>.part, and a picture <id>.webp.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

const { chromium } = createRequire('/')('playwright');
const root = path.resolve(import.meta.dirname, '../..');
const target = path.join(root, 'public/library');
const [raw, optimizer, ...rest] = process.argv.slice(2);
const sheetAt = rest.indexOf('--sheet');
const sheet = sheetAt >= 0 ? rest.splice(sheetAt, 2)[1] : null;
const own = rest[0] === '--own';
const poses = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'poses.json')));
const paint = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'paint.json'))); // colours for files without any
const ids = own ? [] : rest.length ? rest : fs.readdirSync(raw).filter((f) => f.endsWith('.raw')).map((f) => f.slice(0, -4));

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('page:', e.message));
page.on('console', (m) => m.type() === 'error' && console.log('page:', m.text()));
const files = {
  '/three.js': path.join(root, 'node_modules/three/build/three.module.js'),
  '/three.core.js': path.join(root, 'node_modules/three/build/three.core.js'),
  '/studio.js': path.join(import.meta.dirname, 'lightStudioPage.js'),
  '/meshopt.js': path.join(optimizer, 'meshopt_simplifier.js'),
};
await page.route('**/*', (route) => {
  const { pathname } = new URL(route.request().url());
  if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><script type="importmap">{"imports":{"three":"/three.js"}}</script><script type="module" src="/studio.js"></script>' });
  if (pathname.startsWith('/raw/')) return route.fulfill({ body: fs.readFileSync(path.join(raw, pathname.slice(5))) });
  if (/^\/src\/[\w/]+\.js$/i.test(pathname)) return route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(root, pathname)) });
  return files[pathname] ? route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(files[pathname]) }) : route.fulfill({ status: 404 });
});
await page.goto('http://library.local/');
await page.waitForFunction(() => window.ready);

const save = (id, picture) => fs.writeFileSync(path.join(target, `${id}.webp`), Buffer.from(picture.split(',')[1], 'base64'));

if (own) {
  const { PARTS, SIZED_CHOICES, hasPicture } = await import('../../src/library/catalogue.js');
  const wanted = (id) => rest.length === 1 || rest.includes(id);
  for (const { id } of PARTS.filter((p) => !hasPicture(p) && wanted(p.id))) save(id, await page.evaluate((i) => window.drawOwn(i), id));
  for (const [kind, { fields, write }] of Object.entries(SIZED_CHOICES).filter(([k]) => wanted(k))) save(kind, await page.evaluate((i) => window.drawOwn(i), write(...fields.map((f) => f.value))));
} else if (sheet) {
  const data = await page.evaluate((list) => window.drawSheet(list), ids);
  fs.writeFileSync(sheet, Buffer.from(data.split(',')[1], 'base64'));
} else {
  fs.mkdirSync(target, { recursive: true });
  for (const id of ids) {
    const { head, points, corners, picture, before } = await page.evaluate(([a, b]) => window.lighten(a, b), [id, { ...poses[id], paint: paint[id] }]);
    const h = Buffer.from(JSON.stringify(head));
    const start = Buffer.alloc(4);
    start.writeUInt32LE(h.length + ((4 - (h.length % 4)) % 4));
    const body = Buffer.concat([start, h, Buffer.alloc((4 - (h.length % 4)) % 4, 32), Buffer.from(points, 'base64'), Buffer.from(corners, 'base64')]);
    const small = zlib.gzipSync(body, { level: 9 });
    fs.writeFileSync(path.join(target, `${id}.part`), small);
    save(id, picture);
    console.log(id.padEnd(18), before, '→', head.triangles, 'triangles', (small.length / 1024).toFixed(0), 'KB');
  }
}
await browser.close();
