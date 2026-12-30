// pictures.cjs — takes the pictures of the machines to start from, from the real page.
// First: npm run build, then npm run preview. Then: node tools/machines/pictures.cjs http://localhost:4173/ [id …]
// WHY .cjs: Playwright comes with the machine that makes them, not with this project.

const { chromium } = require('playwright');
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const OUT = join(__dirname, '../../public/machines');
const [url, ...wanted] = process.argv.slice(2);
const LATER = { lift: 3.4, arm: 2.2, rover: 0.3, liner: 1.2, walker: 1.4, balancer: 1.5 }; // s: when it looks best

(async () => {
  const browser = await chromium.launch();
  for (const { id, name } of JSON.parse(readFileSync(join(OUT, 'list.json')))) {
    if (wanted.length && !wanted.includes(id)) continue;
    const page = await browser.newPage({ viewport: { width: 720, height: 502 } });
    page.on('pageerror', (e) => console.log(id, e.message));
    await page.goto(`${url}index.html`);
    await page.locator('#machine-cards .card-main', { hasText: name }).first().click();
    await page.waitForURL('**/machine.html');
    await page.goto(`${url}machine.html?test=1`);
    await page.addStyleTag({ content: 'main{display:block!important}.stage{height:450px!important;width:720px}.panel{display:none!important}' });
    await page.waitForFunction(() => window.machine?.sim);
    await page.waitForFunction((t) => window.machine.sim.time > t, LATER[id] ?? 1, { timeout: 60_000 });
    const picture = await page.evaluate(() => { const { scene } = window.machine; scene.look(); scene.draw(); return scene.canvas.toDataURL('image/jpeg', 0.82); });
    writeFileSync(join(OUT, `${id}.jpg`), Buffer.from(picture.split(',')[1], 'base64'));
    console.log(id, Math.round(picture.length * 0.00075), 'kB');
    await page.close();
  }
  await browser.close();
})();
