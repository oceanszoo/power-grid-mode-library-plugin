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
 * Then (rule R2) it clicks every text link, button and click step, and fires
 * every model-click trigger, of every slide: each must run without page
 * errors and change what the page shows (the model, the values, the text).
 * Then (rule R3, when the lecture has diagrams) every diagram must be drawn,
 * show no "NaN", and change when its slider moves.
 * Prints one JSON line with --json: { status, details, screenshots, interactions: { status, details }, diagrams: { status, details } }.
 *
 * A diagram page (pgl_diagram_page, no 3D) gets R3 alone:
 *   node src/agent/render-check.mjs diagrams.html --json
 */
import { readFileSync } from 'node:fs';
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
    // a red check line (station rules, page check) is reported by the other tests; only a start error stops the run
    if (await page.evaluate(() => !!document.querySelector('.pgl-err[data-check]'))) await page.waitForFunction(() => window.__pglOk === true, null, { timeout: 90000 }).catch(() => {});
    const startErr = await page.evaluate(() => document.querySelector('.pgl-err:not([data-check])')?.textContent || (document.querySelector('.pgl-empty') && !window.__pglOk ? 'The file has no station (empty lecture).' : ''));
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
    res.diagrams = await checkDeckDiagrams(page, errors, n);
    res.interactions = await clickEverything(page, errors, n, o.interactionShot !== false ? dir : null, res.screenshots);
    return res;
  } catch (e) {
    fail(`The browser check stopped: ${e.message.split('\n')[0]}`);
    return res;
  } finally {
    await browser.close().catch(() => {});
  }
}

/**
 * R2: on every slide, clicks each link and button (and runs the rest of its
 * sequence at once), runs each click step with → and fires each model-click
 * trigger. Fails on page errors; warns when a click changes nothing.
 */
export async function clickEverything(page, errors, n, shotDir, shots) {
  const out = { status: 'pass', details: [] };
  const t0 = Date.now();
  const c = { links: 0, buttons: 0, diagrams: 0, steps: 0, picks: 0, enters: 0, slides: 0 };
  const errAt = [];
  const still = [];
  let shot = !!shotDir;
  // the slide text is replaced after a short fade: wait until the panel shows slide k
  const open = async (k) => {
    await page.evaluate((x) => window.__pglDeck.go(x, true), k);
    await page.waitForFunction((x) => {
      const d = window.__pglDeck;
      const t = document.querySelector('.pgl-text .pgl-title');
      return !document.querySelector('.pgl-in.out') && t && t.textContent === String(d.slides[x].title);
    }, k, { timeout: 5000 }).catch(() => {});
  };
  for (let i = 0; i < n; i++) {
    const before0 = errors.length;
    await open(i);
    const info = await page.evaluate((k) => {
      const s = window.__pglDeck.slides[k];
      return { steps: (s.steps || []).length, picks: Object.keys(s.on?.pick || {}), enter: s.on?.enter != null };
    }, i);
    const triggers = await page.evaluate(() => window.__pglDeck.interactions.triggers().filter((el) => el.dataset.pglDo != null).map((el) => ({ key: el.dataset.pglDo, label: el.textContent.trim().slice(0, 50), kind: el.classList.contains('pgl-link') ? 'link' : el.closest('svg') ? 'diagram' : 'button' })));
    if (!triggers.length && !info.steps && !info.picks.length && !info.enter) continue;
    c.slides++;
    const unchanged = [];
    const click = async (t) => page.evaluate(({ key, label }) => {
      const d = window.__pglDeck;
      const el = d.interactions.triggers().find((x) => x.dataset.pglDo === key && x.textContent.trim().slice(0, 50) === label);
      if (!el) return { missing: true };
      const a = d.interactions.state();
      if (typeof el.click === 'function') el.click();
      else el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); // a part of a diagram (SVG)
      const b = d.interactions.state();
      d.dispatch(el.dataset.pglDo, { instant: true }); // the rest of a sequence at once: every step must run
      return { changed: a !== b };
    }, t);
    const back = async () => {
      if (await page.evaluate((k) => window.__pglDeck.index !== k, i)) await open(i);
    };
    for (const t of triggers) {
      const r = await click(t);
      c[t.kind === 'link' ? 'links' : t.kind === 'diagram' ? 'diagrams' : 'buttons']++;
      if (r.missing) continue;
      if (!r.changed) unchanged.push(t);
      else if (shot) {
        shot = false;
        await page.waitForTimeout(1300);
        const p = `${shotDir}/interaction-${String(i + 1).padStart(2, '0')}.png`;
        await page.screenshot({ path: p });
        shots.push(p);
      }
      await back();
    }
    // a click that changed nothing may only repeat the state the page was in ("Discharge" on a discharging slide):
    // try it again right after other triggers of the slide
    for (const t of unchanged) {
      let ok = false;
      // the other buttons of the same row first (Front → 3D), then the rest
      const others = triggers.filter((x) => x.key !== t.key).sort((a, b) => (b.kind === t.kind) - (a.kind === t.kind));
      for (const u of others.slice(0, 4)) {
        await click(u);
        await back();
        const r = await click(t);
        await back();
        if (r.missing || r.changed) { ok = true; break; }
      }
      if (!ok) still.push(`slide ${i + 1}: ${t.kind} "${t.label}" (${t.key.startsWith('@') ? 'inline action' : t.key})`);
    }
    if (info.steps) {
      await open(i);
      for (let k = 0; k < info.steps; k++) {
        const r = await page.evaluate(() => { const d = window.__pglDeck; const a = d.interactions.state(); const s0 = d.interactions.step(); d.next(); return { changed: a !== d.interactions.state(), moved: d.interactions.step() === s0 + 1 }; });
        c.steps++;
        if (!r.moved) still.push(`slide ${i + 1}: click step ${k + 1} did not run`);
        else if (!r.changed) still.push(`slide ${i + 1}: click step ${k + 1}`);
      }
      const back1 = await page.evaluate(() => { const d = window.__pglDeck; const s0 = d.interactions.step(); d.prev(); return d.interactions.step() === s0 - 1; });
      if (!back1) still.push(`slide ${i + 1}: ← did not undo the last click step`);
    }
    for (const ref of info.picks) {
      const r = await page.evaluate((x) => { const d = window.__pglDeck; d.station.select(null); const a = d.interactions.state(); d.station.select(x); return { changed: a !== d.interactions.state() }; }, ref);
      c.picks++;
      if (!r.changed) still.push(`slide ${i + 1}: clicking ${ref} in the model`);
    }
    if (info.enter) {
      await open(i);
      await page.evaluate((k) => { const d = window.__pglDeck; return d.dispatch(d.slides[k].on.enter, { instant: true }); }, i);
      c.enters++;
    }
    if (errors.length > before0) errAt.push(`slide ${i + 1}: ${errors[before0].slice(0, 160)}`);
  }
  const total = c.links + c.buttons + c.diagrams + c.steps + c.picks + c.enters;
  if (!total) return { status: 'skip', details: ['The lecture has no links, buttons, click steps or model-click triggers.'] };
  if (errAt.length) { out.status = 'fail'; out.details.push(`Page errors after a click: ${errAt.slice(0, 4).join(' | ')}`); }
  if (still.length && out.status === 'pass') out.status = 'warn';
  if (still.length) out.details.push(`${still.length} trigger${still.length > 1 ? 's' : ''} changed nothing on the page: ${still.slice(0, 8).join('; ')}${still.length > 8 ? ' …' : ''}`);
  out.details.unshift(`${c.links} links, ${c.buttons} buttons, ${c.diagrams ? `${c.diagrams} diagram parts, ` : ''}${c.steps} click steps, ${c.picks} model clicks${c.enters ? `, ${c.enters} slide-open triggers` : ''} on ${c.slides} slides tried in ${((Date.now() - t0) / 1000).toFixed(1)} s${out.status === 'pass' ? ': every one ran without errors and changed the page' : ''}`);
  return out;
}

/**
 * In the page (passed to page.evaluate): inspects the diagram figures under
 * the selector: drawn, no "NaN", a sensible size, and the slider moves the drawing.
 */
function inspectFigures(sel) {
  const out = { figs: 0, sliders: 0, bad: [], still: [] };
  for (const fig of document.querySelectorAll(sel)) {
    if (fig.closest('[hidden]') || !fig.offsetParent) continue;
    out.figs++;
    const name = `"${fig.dataset.dg || fig.querySelector('figcaption')?.textContent?.slice(0, 40) || 'diagram'}"`;
    const plot = fig.querySelector('[data-dg-plot]');
    const svg = plot && plot.querySelector('svg');
    const txt = fig.textContent || '';
    if (!svg || !svg.childElementCount) { out.bad.push(`${name}: nothing is drawn`); continue; }
    if (/could not be drawn/.test(txt)) { out.bad.push(`${name}: ${(txt.match(/could not be drawn[^\n]*/) || [''])[0].slice(0, 140)}`); continue; }
    if (/\bNaN\b|\bundefined\b/.test(txt)) out.bad.push(`${name}: shows "NaN" or "undefined"`);
    const b = svg.getBoundingClientRect();
    if (b.width < 120 || b.height < 60) out.bad.push(`${name}: drawn only ${Math.round(b.width)} × ${Math.round(b.height)} px`);
    const input = fig.querySelector('input[type=range]');
    if (input && !fig.querySelector('[data-follow]')) {
      out.sliders++;
      const look = () => plot.innerHTML + '|' + (fig.querySelector('output')?.textContent || '') + '|' + [...fig.querySelectorAll('[data-dg-ro]')].map((x) => x.textContent).join('|');
      const before = look();
      const v0 = input.value;
      input.value = String(input.value) === String(input.max) ? input.min : input.max;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      if (look() === before) out.still.push(`${name}: moving the slider changes nothing`);
      input.value = v0;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
  return out;
}

function diagramResult(c, bad, still, errAt) {
  const out = { status: 'pass', details: [] };
  if (!c.figs) return { status: 'skip', details: ['No diagrams on the page.'] };
  if (bad.length || errAt.length) out.status = 'fail';
  else if (still.length) out.status = 'warn';
  if (errAt.length) out.details.push(`Page errors while drawing diagrams: ${errAt.slice(0, 4).join(' | ')}`);
  if (bad.length) out.details.push(`${bad.length} diagram${bad.length > 1 ? 's are' : ' is'} not drawn right: ${bad.slice(0, 6).join('; ')}`);
  if (still.length) out.details.push(`${still.slice(0, 6).join('; ')}`);
  out.details.unshift(`${c.figs} diagrams${c.slides ? ` on ${c.slides} slides` : ''} drawn, ${c.sliders} sliders moved${out.status === 'pass' ? ': every diagram is drawn and follows its slider' : ''}`);
  return out;
}

/** R3 for a lecture: every slide with diagram blocks. */
export async function checkDeckDiagrams(page, errors, n) {
  const c = { figs: 0, sliders: 0, slides: 0 };
  const bad = [];
  const still = [];
  const errAt = [];
  for (let i = 0; i < n; i++) {
    const has = await page.evaluate((k) => (window.__pglDeck.slides[k].blocks || []).some((b) => b && b.type === 'diagram'), i);
    if (!has) continue;
    const before = errors.length;
    await page.evaluate((k) => window.__pglDeck.go(k, true), i);
    await page.waitForFunction((x) => {
      const d = window.__pglDeck;
      const t = document.querySelector('.pgl-text .pgl-title');
      return !document.querySelector('.pgl-in.out') && t && t.textContent === String(d.slides[x].title);
    }, i, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(150);
    const r = await page.evaluate(inspectFigures, '.pgl-deck figure.pgl-dg');
    c.slides++;
    c.figs += r.figs;
    c.sliders += r.sliders;
    bad.push(...r.bad.map((x) => `slide ${i + 1}: ${x}`));
    still.push(...r.still.map((x) => `slide ${i + 1}: ${x}`));
    if (errors.length > before) errAt.push(`slide ${i + 1}: ${errors[before].slice(0, 160)}`);
  }
  if (!c.slides) return { status: 'skip', details: ['The lecture has no diagrams.'] };
  return diagramResult(c, bad, still, errAt);
}

/** R3 for a diagram page (no 3D): opens it, checks every figure, screenshots the top. */
export async function runDiagramPageCheck(file, o = {}) {
  const pw = await loadPlaywright();
  if (!pw) return { status: 'skip', details: ['No browser check: Playwright is not installed.'], screenshots: [] };
  let browser;
  try { browser = await launch(pw); } catch (e) { return { status: 'skip', details: [`No browser check: ${e.message}`], screenshots: [] }; }
  try {
    const shots = [];
    const errors = [];
    let first = null;
    for (const [w, h] of [[1280, 900], [390, 844]]) {
      const page = await (await browser.newContext({ viewport: { width: w, height: h } })).newPage();
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
      await page.goto(pathToFileURL(file).href);
      try { await page.waitForFunction(() => window.__pglDiagramOk === true, null, { timeout: 30000 }); } catch { return { status: 'fail', details: [`The diagram page did not start (${errors[0] || 'no error message'}).`], screenshots: shots }; }
      await page.waitForTimeout(200);
      const r = await page.evaluate(inspectFigures, 'figure.pgl-dg');
      // links: each must change a diagram
      const links = await page.evaluate(() => {
        const out = { n: 0, still: [] };
        for (const a of document.querySelectorAll('.pgl-link[data-pgl-do]')) {
          out.n++;
          const before = window.__pglDiagrams.state();
          a.click();
          if (window.__pglDiagrams.state() === before) {
            // it may repeat the starting state: try again after the other links
            const others = [...document.querySelectorAll('.pgl-link[data-pgl-do]')].filter((x) => x !== a);
            let ok = false;
            for (const x of others.slice(0, 4)) { x.click(); const b2 = window.__pglDiagrams.state(); a.click(); if (window.__pglDiagrams.state() !== b2) { ok = true; break; } }
            if (!ok) out.still.push(`link "${a.textContent.slice(0, 40)}" (${a.dataset.pglDo}) changes nothing`);
          }
        }
        return out;
      });
      if (o.out !== null && w === 1280) {
        const dir = o.out || join(dirname(file), basename(file).replace(/\.html?$/i, '') + '.check');
        mkdirSync(dir, { recursive: true });
        const p = join(dir, 'page.png');
        await page.screenshot({ path: p });
        shots.push(p);
      }
      const res = diagramResult({ figs: r.figs, sliders: r.sliders }, r.bad, [...r.still, ...links.still], errors.slice(0, 4));
      if (w === 1280) {
        if (links.n) res.details[0] += `, ${links.n} links clicked`;
        if (res.status === 'fail') return { ...res, screenshots: shots };
        first = res;
      } else if (res.status === 'fail') return { ...res, details: res.details.map((x) => `on a 390 px phone: ${x}`), screenshots: shots };
    }
    return { ...first, details: [...first.details, 'Also drawn on a 390 px wide phone screen without errors.'], screenshots: shots };
  } catch (e) {
    return { status: 'fail', details: [`The browser check stopped: ${e.message.split('\n')[0]}`], screenshots: [] };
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
  const isPage = /id="pgl-diagram-data"/.test(readFileSync(resolve(file), 'utf8'));
  const r = isPage ? await runDiagramPageCheck(resolve(file), { out: opt('--out') }) : await runRenderCheck(resolve(file), { screenshots: opt('--screenshots') != null ? Number(opt('--screenshots')) : undefined, out: opt('--out') });
  if (args.includes('--json')) process.stdout.write(JSON.stringify(r) + '\n');
  else console.log(`${r.status.toUpperCase()}\n${r.details.join('\n')}${r.screenshots.length ? '\n' + r.screenshots.join('\n') : ''}`);
}
