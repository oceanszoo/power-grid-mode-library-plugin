// Screenshots of several slides of an exported deck (headless Chrome).
// Usage: node tools/deck-shot.mjs <html path in repo> <out prefix> <slides, e.g. 1,2,5> [width] [height]
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import path from 'node:path';
import fs from 'node:fs';
const [page_, prefix, list = '1', W = '1280', H = '720'] = process.argv.slice(2);
const root = path.resolve(new URL('..', import.meta.url).pathname);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: +W, height: +H } })).newPage();
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
await page.route('**/*', async (route) => {
  const url = route.request().url();
  if (url.startsWith('http://bess.local/')) {
    const f = path.join(root, decodeURIComponent(new URL(url).pathname));
    if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
    return route.fulfill({ path: f, contentType: f.endsWith('.js') ? 'application/javascript' : 'text/html' });
  }
  return route.abort();
});
const t0 = Date.now();
await page.goto('http://bess.local/' + page_);
await page.waitForFunction(() => window.__pglOk === true, null, { timeout: 60000 });
console.log('ready in', Date.now() - t0, 'ms');
for (const n of list.split(',').map(Number)) {
  await page.evaluate((i) => window.__pglDeck.go(i - 1), n);
  await page.waitForTimeout(2600);
  const info = await page.evaluate(() => ({ kind: document.querySelector('.pgl-deck').dataset.kind, count: document.querySelector('.pgl-count').textContent, title: document.querySelector('.pgl-title')?.textContent, live: document.querySelector('.pgl-live')?.innerText.slice(0, 160).replace(/\n/g, ' | ') }));
  console.log(n, JSON.stringify(info));
  await page.screenshot({ path: `${prefix}-${String(n).padStart(2, '0')}.png` });
}
console.log(logs.slice(0, 30).join('\n'));
await browser.close();
