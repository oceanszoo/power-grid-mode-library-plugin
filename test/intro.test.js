import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import '../src/equipment/index.js';
import { getEquipmentType, listEquipmentTypes, resolveParams, resolveParts } from '../src/core/index.js';
import { INTRO, INTRO_TYPES, introData, equipmentIntro, introIndex, checkIntro, evalFormula, simNadir } from '../src/agent/intro/page.js';
import { createToolbox, toolDefinitions } from '../src/agent/tools.js';

process.env.PGL_PERMISSION_GATE = 'off'; // several builds in a row; the gate has its own tests

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);

test('every equipment type has an intro page, and every sub-device (variants too) has content', () => {
  assert.deepEqual([...INTRO_TYPES].sort(), listEquipmentTypes().map((d) => d.type).sort());
  // parts that only appear with some parameters
  const variants = { transformer: [{ lvWindings: 1 }, { ratedMVA: 100, hvVoltage: 110000, lvVoltage: 35000, cooling: 'ONAF' }, { ratedMVA: 150, hvVoltage: 220000, lvVoltage: 35000, lvWindings: 2, vectorGroup: 'YNd11d11', uk: 0.12, splitFactor: 4 }, { splitFactor: 1 }, { ratedMVA: 100, hvVoltage: 138000, lvVoltage: 34500, lvWindings: 1, vectorGroup: 'YNyn0d1', uk: 0.12, lvNeutral: 'reactor' }, { ratedMVA: 40, hvVoltage: 69000, lvVoltage: 34500, lvWindings: 1, vectorGroup: 'YNyn0d1', uk: 0.1, lvNeutral: 'resistor' }], switchgear: [{ pt: false, aux: false, feeders: 1 }, { feeders: 12, incomers: 2 }], grid: [{ voltage: 220000 }], ems: [{ cabinets: 1 }, { cabinets: 5 }], 'battery-container': [{ racks: 4 }], gis: [{ outlet: 'cable' }, { busbars: 'double', transformerBays: 2, lineBays: 2 }, { voltage: 220000, busbars: 'double' }, { voltage: 500000, outlet: 'cable' }], building: [{ use: 'gis-hall' }, { use: 'control-room', crane: true }, { length: 3, width: 3, height: 2.8 }] };
  for (const type of INTRO_TYPES) {
    const def = getEquipmentType(type);
    for (const given of [{}, ...(variants[type] || [])]) {
      const p = resolveParams(def, given);
      const c = INTRO[type](p, def);
      for (const part of resolveParts(def, p)) assert.ok(c.parts[part.id], `${type}:${part.id} needs intro content`);
      const D = introData(type, given);
      assert.ok(D.main.length >= 2, `${type}: at least 2 main parameters`);
      for (const e of [...D.main, ...D.parts]) {
        for (const k of ['param', 'value', 'effect', 'rule']) assert.ok(typeof e[k] === 'string' && e[k].length > 2 && !/NaN|undefined|Infinity/.test(e[k]), `${type} ${e.param}: ${k} = ${e[k]}`);
        assert.ok(e.dg && e.dg.kind && e.dg.title, `${type} ${e.param}: diagram`);
      }
    }
  }
});

test('every diagram formula gives a number over the slider range (defaults and parameter extremes)', () => {
  let pages = 0;
  for (const type of INTRO_TYPES) {
    const def = getEquipmentType(type);
    const nums = Object.entries(def.params || {}).filter(([, s]) => typeof s.default === 'number' && s.min != null && s.max != null);
    const cases = [{}, Object.fromEntries(nums.map(([k, s]) => [k, s.min])), Object.fromEntries(nums.map(([k, s]) => [k, s.max]))];
    for (const [k, s] of nums) cases.push({ [k]: s.min }, { [k]: s.max });
    for (const given of cases) {
      const r = equipmentIntro(type, given);
      const c = checkIntro(r.html);
      assert.ok(c.ok, `${type} ${JSON.stringify(given)}: ${c.issues.join(' | ')}`);
      assert.equal(c.diagrams, r.diagrams);
      pages++;
    }
  }
  assert.ok(pages > 150);
});

test('the formula evaluator and the frequency model', () => {
  assert.equal(evalFormula('2*x+t', 1, 3), 7);
  assert.equal(evalFormula('sqrt(x)', 0, 16), 4);
  assert.equal(evalFormula(5, 0, 0), 5);
  const d = { f0: 50, dP: 0.08, H: 3, D: 1, R: 0.05, Tg: 8, Pb: 0.03, ramp: 0.25, tEnd: 20 };
  const without = simNadir(d, null)[1];
  const fast = simNadir(d, 0.7)[1];
  const slow = simNadir(d, 2.5)[1];
  assert.ok(without < 49.5 && without > 48.5, `nadir without storage ${without}`);
  assert.ok(fast > slow && slow >= without, 'a faster storage answer keeps the frequency higher');
});

test('intro pages: self-contained HTML, search meta, no 3D runtime, one figure per diagram', () => {
  const r = equipmentIntro('pcs', {}, { nav: true, indexHref: 'index.html', lectureHref: 'pcs.html' });
  assert.match(r.html, /^<!DOCTYPE html>/);
  assert.match(r.html, /<meta name="claude:search" content="[^"]{80,}">/);
  assert.match(r.html, /id="pgl-intro-data"/);
  assert.match(r.html, /href="pcs.html">Open the 3D lecture/);
  assert.match(r.html, /<select aria-label="Go to another equipment"/);
  assert.doesNotMatch(r.html, /three(\.module)?\.js|importmap/);
  assert.equal((r.html.match(/<figure class="dg"/g) || []).length, r.diagrams);
  assert.equal((r.html.match(/class="card part"/g) || []).length, r.parts);
  assert.ok(r.html.length < 200_000, `${r.html.length} bytes`);
  const idx = introIndex({ images: { pcs: 'img/pcs.jpg' } });
  for (const t of INTRO_TYPES) assert.ok(idx.includes(`href="${t}.html"`), `index links ${t}`);
  assert.ok(idx.includes('src="img/pcs.jpg"'));
  // a broken page is caught
  const broken = r.html.replace(/"f":"[^"]+"/, '"f":"x.nope()"');
  assert.equal(checkIntro(broken).ok, false);
  assert.equal(checkIntro('<html></html>').ok, false);
});

test('the numbers follow the parameters', () => {
  const small = introData('transformer', { ratedMVA: 2.5 });
  const big = introData('transformer', { ratedMVA: 50, hvVoltage: 110000, lvVoltage: 35000 });
  assert.notEqual(small.main[0].value, big.main[0].value);
  assert.equal(big.node, 'main-tx');
  const pcs = introData('pcs', { pMaxMW: 5, ratedMVA: 5.5 });
  assert.match(pcs.main[0].value, /5\.50 MVA/);
});

test('pgl_equipment_intro tool: one page, all pages, and the CLI', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pgl-intro-'));
  const tb = createToolbox({ outDir: dir });
  assert.ok(toolDefinitions().some((t) => t.name === 'pgl_equipment_intro'));
  const one = tb.run('pgl_equipment_intro', { type: 'switchgear', params: { voltage: 10000 } });
  assert.ok(fs.existsSync(one.file));
  assert.equal(one.check.ok, true, one.check.issues.join(' | '));
  assert.equal(one.next_step_needs_permission, true);
  assert.ok(one.main.length >= 2 && one.parts.length >= 3);
  const all = tb.run('pgl_equipment_intro', { type: 'all', file: 'pages' });
  assert.equal(all.check.ok, true, all.check.issues.join(' | '));
  assert.equal(all.pages.length, INTRO_TYPES.length);
  for (const t of INTRO_TYPES) assert.ok(fs.existsSync(path.join(dir, 'pages', `${t}.html`)));
  assert.ok(fs.existsSync(path.join(dir, 'pages', 'index.html')));
  assert.throws(() => tb.run('pgl_equipment_intro', { type: 'nope' }), /No intro page/);
  const out = execFileSync(process.execPath, [path.join(ROOT, 'bin/power-grid.js'), 'intro', 'ems', '-o', path.join(dir, 'ems.html')], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  assert.equal(JSON.parse(out).check.ok, true);
  assert.ok(fs.existsSync(path.join(dir, 'ems.html')));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('intro page draws in a headless browser (PGL_TEST_RENDER=1)', { skip: !process.env.PGL_TEST_RENDER }, async () => {
  const { loadPlaywright, launch } = await import('../src/agent/render-check.mjs');
  const pw = await loadPlaywright();
  assert.ok(pw, 'Playwright is needed for PGL_TEST_RENDER=1');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pgl-intro-r-'));
  const browser = await launch(pw);
  try {
    for (const [type, W] of [['pcs', 1280], ['ems', 390], ['protection-panels', 1280]]) {
      const file = path.join(dir, `${type}.html`);
      fs.writeFileSync(file, equipmentIntro(type).html);
      const page = await browser.newPage({ viewport: { width: W, height: 900 } });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/*', (r) => (r.request().url().startsWith('file:') ? r.continue() : r.abort()));
      await page.goto('file://' + file);
      await page.waitForFunction(() => window.__pglIntroOk === true, null, { timeout: 15000 });
      const info = await page.evaluate(() => ({
        svgs: document.querySelectorAll('figure.dg .plot svg').length,
        figs: document.querySelectorAll('figure.dg').length,
        bad: [...document.querySelectorAll('figure.dg')].filter((f) => /could not be drawn|NaN|undefined/.test(f.textContent)).length,
        wide: document.documentElement.scrollWidth > innerWidth + 1,
      }));
      assert.deepEqual(errors, [], type);
      assert.equal(info.svgs, info.figs, `${type}: every diagram drawn`);
      assert.equal(info.bad, 0, type);
      assert.equal(info.wide, false, `${type} at ${W}px: no sideways scrolling`);
      // the slider moves the numbers
      const before = await page.textContent('figure.dg .ro b');
      await page.$eval('figure.dg input', (i) => { i.value = i.max; i.dispatchEvent(new Event('input')); });
      assert.notEqual(await page.textContent('figure.dg .ro b'), before, `${type}: slider updates the readout`);
      await page.close();
    }
  } finally {
    await browser.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
