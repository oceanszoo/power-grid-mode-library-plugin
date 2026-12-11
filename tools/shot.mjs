// Usage: node tools/shot.mjs <page path> <out.png> [waitMs] [width] [height] [script]
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import path from 'node:path';
import fs from 'node:fs';
const [page_, out, wait = '2500', W = '1280', H = '800', script = ''] = process.argv.slice(2);
const root = path.resolve(new URL('..', import.meta.url).pathname);
const three = path.join(root, 'node_modules/three');
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: +W, height: +H } });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}\n${e.stack}`));
await page.route('**/*', async (route) => {
  const url = route.request().url();
  const m = url.match(/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/(.*)$/);
  if (m) {
    const f = path.join(three, m[1]);
    if (fs.existsSync(f)) return route.fulfill({ path: f, contentType: 'application/javascript' });
    return route.abort();
  }
  if (url.startsWith('http://bess.local/')) {
    const f = path.join(root, decodeURIComponent(new URL(url).pathname));
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: 'not found' });
    const ext = path.extname(f);
    const type = { '.js': 'application/javascript', '.html': 'text/html', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png' }[ext] || 'application/octet-stream';
    return route.fulfill({ path: f, contentType: type });
  }
  if (/fonts\.(googleapis|gstatic)/.test(url)) return route.abort();
  return route.continue();
});
await page.goto('http://bess.local/' + page_);
await page.waitForTimeout(+wait);
if (script) {
  const r = await page.evaluate(script);
  if (r !== undefined) console.log('script result:', typeof r === 'string' ? r : JSON.stringify(r, null, 1));
  await page.waitForTimeout(1200);
}
await page.screenshot({ path: out, fullPage: !!process.env.FULL });
console.log(logs.slice(0, 40).join('\n'));
await browser.close();
