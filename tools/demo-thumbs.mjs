// Pictures for the demo gallery (headless Chrome, like tools/deck-shot.mjs).
// Usage: node tools/demo-thumbs.mjs --all      (--intro: only demos/intro.jpg, --interactive: only demos/interactive-demo.jpg,
//        --diagrams: only demos/diagram-demo.jpg, diagram-page.jpg and diagram-library.jpg)
//    or: node tools/demo-thumbs.mjs <page> <slide[@zoom]> <out.jpg> [...]   (paths in the repository)
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import path from 'node:path';
import fs from 'node:fs';
const root = path.resolve(new URL('..', import.meta.url).pathname);
let rest = ['--intro', '--interactive', '--diagrams'].includes(process.argv[2]) ? [] : process.argv.slice(2);
if (rest[0] === '--all') {
  rest = [];
  for (const f of fs.readdirSync(path.join(root, 'demos'))) if (f.endsWith('.html') && f !== 'index.html' && !['interactive-demo.html', 'diagram-demo.html', 'diagram-page.html', 'diagram-library.html'].includes(f) && !f.includes('one-file')) rest.push(`demos/${f}`, '1@0.7', `demos/${f.replace('.html', '.jpg')}`);
  for (const f of fs.readdirSync(path.join(root, 'demos/equipment'))) if (f.endsWith('.html')) rest.push(`demos/equipment/${f}`, '1', `demos/equipment/${f.replace('.html', '.jpg')}`);
}
const jobs = [];
for (let i = 0; i < rest.length; i += 3) { const [sl, z] = rest[i + 1].split('@'); jobs.push({ page: rest[i], slide: +sl, zoom: z ? +z : 0, out: rest[i + 2] }); }
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 880, height: 495 } });
await ctx.route('**/*', async (route) => {
  const url = route.request().url();
  if (url.startsWith('http://bess.local/')) {
    const f = path.join(root, decodeURIComponent(new URL(url).pathname));
    if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
    return route.fulfill({ path: f, contentType: f.endsWith('.js') ? 'application/javascript' : 'text/html' });
  }
  return route.abort();
});
for (const j of jobs) {
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  const t0 = Date.now();
  await page.goto('http://bess.local/' + j.page + '#slide-' + j.slide);
  await page.waitForFunction(() => window.__pglOk === true, null, { timeout: 90000 });
  await page.evaluate((i) => window.__pglDeck.go(i - 1), j.slide);
  await page.addStyleTag({ content: '.pgl-text,.pgl-bar,.pgl-legend,.pgl-hint,.pgl-side,.pgl-cards,.pgl-msg,.pgl-boxes{display:none!important} .pgl-stage{inset:0!important;width:100%!important;height:100%!important}' });
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  await page.waitForTimeout(2500);
  if (j.zoom) await page.evaluate((z) => {
    const c = window.__pglDeck, v = c.viewer, cam = v.camera;
    v.controls.autoRotate = false;
    cam.clearViewOffset(); cam.updateProjectionMatrix();
    v.fit(c.station.bounds(), false);
    const t = v.controls.target;
    cam.position.sub(t).multiplyScalar(z).add(t);
    v.controls.update();
  }, j.zoom);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(root, j.out), type: 'jpeg', quality: 72 });
  console.log(j.page, j.slide, Date.now() - t0, 'ms', errs.join(' | '));
  await page.close();
}
// the card of the intro pages: the frequency diagram of the EMS page (no 3D)
if (['--all', '--intro'].includes(process.argv[2]) && fs.existsSync(path.join(root, 'demos/intro/ems.html'))) {
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 1100, height: 619 });
  await page.goto('http://bess.local/demos/intro/ems.html');
  await page.waitForFunction(() => window.__pglIntroOk === true, null, { timeout: 30000 });
  await page.evaluate(() => { document.querySelector('.top')?.remove(); [...document.querySelectorAll('figure.dg')].find((f) => /frequency/i.test(f.textContent))?.closest('.card').scrollIntoView({ block: 'center' }); });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(root, 'demos/intro.jpg'), type: 'jpeg', quality: 76 });
  console.log('demos/intro/ems.html → demos/intro.jpg');
  await page.close();
}
// the card of the interactive page: the whole page (text, buttons, model) after a button was pressed
if (['--all', '--interactive'].includes(process.argv[2]) && fs.existsSync(path.join(root, 'demos/interactive-demo.html'))) {
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 1100, height: 619 });
  await page.goto('http://bess.local/demos/interactive-demo.html#slide-3');
  await page.waitForFunction(() => window.__pglOk === true, null, { timeout: 90000 });
  await page.evaluate(() => window.__pglDeck.go(2, true));
  await page.waitForTimeout(1500);
  await page.evaluate(() => [...document.querySelectorAll('.pgl-ubtn')].find((b) => b.textContent.trim() === 'Exploded')?.click());
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(root, 'demos/interactive-demo.jpg'), type: 'jpeg', quality: 76 });
  console.log('demos/interactive-demo.html → demos/interactive-demo.jpg');
  await page.close();
}
// the cards of the diagrams: a diagram slide (board, model window, text) and the diagram page
if (['--all', '--diagrams'].includes(process.argv[2]) && fs.existsSync(path.join(root, 'demos/diagram-demo.html'))) {
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 1100, height: 619 });
  await page.goto('http://bess.local/demos/diagram-demo.html#slide-2');
  await page.waitForFunction(() => window.__pglOk === true, null, { timeout: 90000 });
  await page.evaluate(() => window.__pglDeck.go(1, true));
  await page.waitForTimeout(3500);
  await page.screenshot({ path: path.join(root, 'demos/diagram-demo.jpg'), type: 'jpeg', quality: 76 });
  console.log('demos/diagram-demo.html → demos/diagram-demo.jpg');
  await page.close();
}
if (['--all', '--diagrams'].includes(process.argv[2]) && fs.existsSync(path.join(root, 'demos/diagram-page.html'))) {
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 1100, height: 619 });
  await page.goto('http://bess.local/demos/diagram-page.html');
  await page.waitForFunction(() => window.__pglDiagramOk === true, null, { timeout: 30000 });
  await page.evaluate(() => document.querySelector('#pq')?.scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(root, 'demos/diagram-page.jpg'), type: 'jpeg', quality: 76 });
  console.log('demos/diagram-page.html → demos/diagram-page.jpg');
  await page.close();
}
if (['--all', '--diagrams'].includes(process.argv[2]) && fs.existsSync(path.join(root, 'demos/diagram-library.html'))) {
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 1100, height: 619 });
  await page.goto('http://bess.local/demos/diagram-library.html');
  await page.waitForFunction(() => window.__pglDiagramOk === true, null, { timeout: 30000 });
  await page.evaluate(() => document.querySelector('#transformer-losses')?.scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(root, 'demos/diagram-library.jpg'), type: 'jpeg', quality: 76 });
  console.log('demos/diagram-library.html → demos/diagram-library.jpg');
  await page.close();
}
await browser.close();
