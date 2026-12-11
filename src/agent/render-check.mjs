#!/usr/bin/env node
/**
 * Browser part of the lecture self-check: opens the lecture in headless
 * Chromium (Playwright), goes through every slide and checks that the page has
 * no errors, the 3D model is drawn and the text fits. Saves a few screenshots
 * next to the lecture (<name>.check/slide-NN.png) for the agent to look at.
 *
 *   node src/agent/render-check.mjs lecture.html [--json] [--screenshots 4] [--out dir]
 *
 * Needs Playwright (npm i -D playwright && npx playwright install chromium) or
 * a global install. PGL_CHROME=/path/to/chrome uses that browser instead.
 * Without a browser the check is skipped, not failed.
 * Prints one JSON line with --json: { status, details, screenshots }.
 */
import { existsSync, mkdirSync } from 'node:fs';
import { resolve, join, dirname, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execSync } from 'node:child_process';

const GL_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const CHROMES = [
  process.env.PGL_CHROME,
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/opt/pw-browsers/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
].filter(Boolean);

export async function loadPlaywright() {
  for (const name of ['playwright', 'playwright-core']) {
    try { return await import(name); } catch { /* next */ }
  }
  try {
    const root = execSync('npm root -g', { encoding: 'utf8', timeout: 8000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    for (const name of ['playwright', 'playwright-core']) {
      const p = join(root, name, 'index.mjs');
      if (existsSync(p)) return await import(pathToFileURL(p).href);
    }
  } catch { /* none */ }
  return null;
}

export async function launch(pw) {
  const errors = [];
  const tries = [];
  if (process.env.PGL_CHROME) tries.push({ executablePath: process.env.PGL_CHROME });
  tries.push({});
  for (const p of CHROMES) if (p !== process.env.PGL_CHROME && existsSync(p)) tries.push({ executablePath: p });
  for (const t of tries) {
    try { return await pw.chromium.launch({ ...t, args: GL_ARGS }); } catch (e) { errors.push(e.message.split('\n')[0]); }
  }
  throw new Error(`no browser could start (${errors.slice(0, 2).join('; ')})`);
}

export async function runRenderCheck(file, o = {}) {
  const res = { status: 'pass', details: [], screenshots: [] };
  const fail = (d) => { res.status = 'fail'; res.details.push(d); };
  const warn = (d) => { if (res.status === 'pass') res.status = 'warn'; res.details.push(d); };
  const pw = await loadPlaywright();
  if (!pw) return { status: 'skip', details: ['No browser check: Playwright is not installed (npm i -D playwright && npx playwright install chromium). Open the file and go through the slides yourself.'], screenshots: [] };
  let browser;
  try { browser = await launch(pw); } catch (e) { return { status: 'skip', details: [`No browser check: ${e.message}`], screenshots: [] }; }
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    const t0 = Date.now();
    await page.goto(pathToFileURL(file).href);
    try {
      await page.waitForFunction(() => window.__pglOk === true || document.querySelector('.pgl-err, .pgl-empty'), null, { timeout: 90000 });
    } catch {
      fail('The lecture did not start within 90 s.');
      return res;
    }
    const startErr = await page.evaluate(() => document.querySelector('.pgl-err')?.textContent || (document.querySelector('.pgl-empty') && !window.__pglOk ? 'The file has no station (empty lecture).' : ''));
    if (startErr) { fail(`The lecture shows an error: ${startErr.slice(0, 200)}`); return res; }
    const n = await page.evaluate(() => window.__pglDeck.slides.length);
    const want = Math.max(0, o.screenshots ?? 4);
    const shotAt = new Set(want ? [0, Math.round((n - 1) / 3), Math.round((2 * (n - 1)) / 3), n - 1].slice(0, want) : []);
    const dir = o.out || join(dirname(file), basename(file).replace(/\.html?$/i, '') + '.check');
    if (shotAt.size) mkdirSync(dir, { recursive: true });
    const noModel = [];
    const overflow = [];
    const errAt = [];
    for (let i = 0; i < n; i++) {
      const before = errors.length;
      await page.evaluate((k) => window.__pglDeck.go(k), i);
      await page.waitForTimeout(shotAt.has(i) ? 1600 : 450);
      const info = await page.evaluate(() => {
        const c = window.__pglDeck;
        const s = c.slides[c.index] || {};
        // the title and the bullets must be visible without scrolling (the live card below them may scroll)
        const box = ['.pgl-text', '.pgl-in'].map((q) => document.querySelector(q)).filter((el) => el && /(auto|scroll)/.test(getComputedStyle(el).overflowY));
        const bottom = Math.min(innerHeight - (document.querySelector('.pgl-bar')?.offsetHeight || 0), ...box.map((el) => el.getBoundingClientRect().bottom));
        const last = [...document.querySelectorAll('.pgl-text .pgl-title, .pgl-text .pgl-bullets li')].pop();
        const over = [last ? Math.round(last.getBoundingClientRect().bottom + (box[0]?.scrollTop || 0) - bottom) : 0];
        return { kind: s.kind, title: s.title, tri: c.viewer?.renderer?.info?.render?.triangles ?? 0, objects: c.station ? 1 : 0, over: Math.max(...over) };
      });
      if (info.kind !== 'text' && !(info.tri > 0 && info.objects > 0)) noModel.push(i + 1);
      if (info.over > 4) overflow.push(`${i + 1} (${info.over} px)`);
      if (errors.length > before) errAt.push(`slide ${i + 1}: ${errors[before].slice(0, 160)}`);
      if (shotAt.has(i)) {
        const p = join(dir, `slide-${String(i + 1).padStart(2, '0')}.png`);
        await page.screenshot({ path: p });
        res.screenshots.push(p);
      }
    }
    if (errors.length) fail(`${errors.length} page error${errors.length > 1 ? 's' : ''}: ${(errAt.length ? errAt : errors).slice(0, 4).join(' | ')}`);
    if (noModel.length) fail(`The 3D model was not drawn on slide${noModel.length > 1 ? 's' : ''} ${noModel.slice(0, 12).join(', ')}`);
    if (overflow.length) warn(`The title and bullets do not fit at 1280 × 720 (the reader must scroll) on slide${overflow.length > 1 ? 's' : ''} ${overflow.slice(0, 10).join(', ')}: shorten the bullets`);
    res.details.unshift(`${n} slides opened in headless Chromium in ${((Date.now() - t0) / 1000).toFixed(1)} s${res.status === 'pass' ? ': no page errors, 3D model drawn on every slide, text fits' : ''}`);
    return res;
  } catch (e) {
    fail(`The browser check stopped: ${e.message.split('\n')[0]}`);
    return res;
  } finally {
    await browser.close().catch(() => {});
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith('--') && !/^\d+$/.test(a));
  const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  if (!file) { console.error('usage: render-check.mjs lecture.html [--json] [--screenshots 4] [--out dir]'); process.exit(2); }
  const r = await runRenderCheck(resolve(file), { screenshots: opt('--screenshots') != null ? Number(opt('--screenshots')) : undefined, out: opt('--out') });
  if (args.includes('--json')) process.stdout.write(JSON.stringify(r) + '\n');
  else console.log(`${r.status.toUpperCase()}\n${r.details.join('\n')}${r.screenshots.length ? '\n' + r.screenshots.join('\n') : ''}`);
}
