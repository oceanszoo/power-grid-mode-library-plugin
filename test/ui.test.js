// Page component library (src/ui) and the dispatching engine data: components, links, actions,
// checks U1 / U2, auto links, tools, CLI, hook, and (PGL_TEST_RENDER=1) the browser click-through R2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import '../src/equipment/index.js';
import { designStation } from '../src/core/index.js';
import {
  listComponents, getComponent, defineComponent, checkComponents, componentCSS, componentCatalog, componentsMarkdown,
  parseLinks, plainText, parseShorthand, resolveAction, checkInteractions, interactionCounts, slideTriggers, autoLink, LAYOUTS,
} from '../src/ui/index.js';
import { checkDeck, defaultDeck, equipmentDeck } from '../src/agent/deck.js';
import { createToolbox } from '../src/agent/tools.js';
import { exportDeck, RUNTIME_PATH } from '../src/agent/export.js';
import { selfCheck } from '../src/agent/selfcheck.js';

if (!process.env.PGL_TEST_RENDER) process.env.PGL_RENDER_CHECK = '0';
process.env.PGL_PERMISSION_GATE = 'off';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pgl-ui-'));
const hasRuntime = fs.existsSync(RUNTIME_PATH);
const DEMO = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/decks/interactive-demo.json'), 'utf8'));
const demoLayout = () => designStation(DEMO.spec).layout;
const small = () => designStation({ powerMW: 10, energyMWh: 20, gridKV: 110 }).layout;
const deckOf = (...slides) => ({ format: 'power-grid-library/deck@1', title: 'T', slides });

test('component library: every component is documented, has an example that passes U1, and CSS', () => {
  const all = listComponents();
  const types = all.map((c) => c.type);
  for (const t of ['model', 'title', 'live', 'text', 'list', 'buttons', 'caption', 'value', 'steps']) assert.ok(types.includes(t), t);
  for (const c of all) {
    assert.ok(c.name && c.description.length > 20, `${c.type}: name and description`);
    assert.ok(c.example, `${c.type}: example`);
    if (c.placement !== 'block') continue;
    const slide = { title: 'x', blocks: [c.example], ...(c.type === 'steps' ? { steps: [{ label: 'a', do: 'charge' }] } : {}) };
    assert.deepEqual(checkComponents(deckOf(slide)), [], `${c.type}: its example passes U1`);
    assert.ok(c.css.includes(`.pgl-u-${c.type}`) || c.css.includes('.pgl-u'), `${c.type}: css`);
  }
  assert.ok(componentCSS().length > 200);
  assert.deepEqual(Object.keys(LAYOUTS).sort(), ['diagram', 'explore', 'full', 'split', 'text', 'title']);
  // the catalogue the agents read
  const cat = componentCatalog();
  assert.equal(cat.components.length, all.length);
  assert.ok(cat.actions.shorthands.length >= 10);
  assert.ok(cat.actions.stepFields.focus && cat.actions.stepFields.say);
  assert.equal(componentCatalog('buttons').type, 'buttons');
  assert.throws(() => componentCatalog('slider'), /Unknown component "slider"/);
  const md = componentsMarkdown();
  assert.match(md, /# Page component library/);
  for (const t of types) assert.match(md, new RegExp('`' + t + '`'));
});

test('defineComponent refuses components that are not complete', () => {
  assert.throws(() => defineComponent({ type: 'Bad Type', name: 'x', description: 'x', placement: 'block', render: () => '' }), /type/);
  assert.throws(() => defineComponent({ type: 'no-render', name: 'x', description: 'a block without render', placement: 'block' }), /render/);
  assert.throws(() => defineComponent({ type: 'no-place', name: 'x', description: 'x', placement: 'side', render: () => '' }), /placement/);
});

test('U1: unknown components, unknown or wrong fields, duplicate ids, placement', () => {
  const p = checkComponents(deckOf({
    title: 'x',
    blocks: [
      { type: 'slider', min: 0 },
      { type: 'text' },
      { type: 'text', text: 'a', colour: 'red' },
      { type: 'text', text: 'a', tone: 'loud' },
      { type: 'buttons', items: [{ label: 'a' }] },
      { type: 'value', key: 'voltage' },
      { type: 'caption', id: 'c' },
      { type: 'caption', id: 'c' },
      { type: 'model' },
      { type: 'steps' },
      { type: 'list', items: ['a'], at: 'sidebar' },
    ],
  })).join('\n');
  assert.match(p, /"slider" is not a component/);
  assert.match(p, /block 2 \(text\): needs "text" or "title"/);
  assert.match(p, /"colour"/);
  assert.match(p, /"loud"/);
  assert.match(p, /button 1 "a": "do" is required/);
  assert.match(p, /"voltage"/);
  assert.match(p, /two blocks have the id "c"/);
  assert.match(p, /"model" is made by the slide itself/);
  assert.match(p, /\(steps\): the slide has no "steps"/);
  assert.match(p, /"sidebar"/);
});

test('links and shorthand actions', () => {
  assert.deepEqual(parseLinks('A [b c](P1:igbt) d'), [{ text: 'A ' }, { text: 'b c', act: 'P1:igbt' }, { text: ' d' }]);
  assert.equal(plainText('The [IGBT bridge](P1:igbt) and [more](explode:P1)'), 'The IGBT bridge and more');
  assert.deepEqual(parseShorthand('explode:P1; charge;power:50;open:SWG.f1;wait:2;go:5;reset;angle:top;P1:igbt;labels:off;soc:20'), [
    { focus: 'P1', parts: 'exploded' }, { mode: 'charge' }, { powerPct: 50 }, { open: 'SWG.f1' }, { wait: 2 }, { go: 5 },
    { reset: true }, { angle: 'top' }, { focus: 'P1:igbt' }, { labels: false }, { soc: 20 },
  ]);
  // named actions: slide first, then the deck; "do" runs other actions; loops are found
  const deck = { actions: { home: 'overview', tour: ['P1:igbt', { do: 'home' }] }, slides: [] };
  const slide = { actions: { home: 'T1', a: { do: 'b' }, b: { do: 'a' } } };
  assert.deepEqual(resolveAction('tour', slide, deck).steps, [{ focus: 'P1:igbt' }, { focus: 'T1' }]);
  assert.deepEqual(resolveAction('home', {}, deck).steps, [{ focus: 'overview' }]);
  assert.deepEqual(resolveAction({ focus: 'B1', say: 'hi', do: 'charge' }, {}, deck).steps, [{ focus: 'B1', say: 'hi' }, { mode: 'charge' }]);
  assert.match(resolveAction('a', slide, deck).problems.join(' '), /runs itself/);
  assert.match(resolveAction('', slide, deck).problems.join(' '), /empty/);
});

test('U2: every binding points at something real', () => {
  const layout = small();
  const p = checkInteractions(deckOf(
    {
      title: 'Broken', focus: 'P1', parts: 'inside',
      bullets: ['A [link](P9:igbt)', 'An [explode](explode:SWG.f9)', 'A [part](P1:igbtx)', '[Fault](event:volcano)', '[Power](power:150)'],
      blocks: [
        { type: 'buttons', items: [{ label: 'Open', do: 'open:SWG.f9' }, { label: 'Show', do: 'show:nope' }, { label: 'Loop', do: 'a' }, { label: 'SOC', do: 'soc:120' }] },
        { type: 'caption', id: 'cap' },
      ],
      actions: { a: { do: 'b' }, b: { do: 'a' }, say: { say: 'x', box: 'nope' } },
      steps: [{ label: 'go', do: 'go:99' }],
      on: { pick: { 'P1:igbtx': 'charge' }, enter: 'wait:99' },
    },
  ), layout).join('\n');
  for (const re of [/P9/, /SWG\.f9.*not a breaker/, /igbtx/, /volcano/, /150/, /"nope"/, /runs itself/, /120/, /99/]) assert.match(p, re);
  // a good slide has no problems, and refs may be types ("pcs:igbt") as well as ids
  const ok = checkInteractions(deckOf({
    title: 'OK', focus: 'pcs', parts: 'inside', bullets: ['The [IGBT bridge](pcs:igbt) when [charging](charge)'],
    blocks: [{ type: 'buttons', items: [{ label: 'Feeder', do: 'toggle:SWG.f1' }, { label: 'Explode', do: 'explode:pcs;power:50' }] }, { type: 'caption', id: 'c' }],
    steps: ['T1', { label: 'Back', do: 'reset' }], on: { pick: { 'P1:igbt': { say: 'IGBT', box: 'c' } } },
  }), layout);
  assert.deepEqual(ok, []);
  // without a station only the form is checked
  assert.deepEqual(checkInteractions(deckOf({ title: 'x', bullets: ['[a](P1:igbt)'] }), null), []);
});

test('interactive demo deck: every unit and binding resolves, all trigger kinds are used', () => {
  const layout = demoLayout();
  assert.deepEqual(checkDeck(DEMO.deck, layout), []);
  const c = interactionCounts(DEMO.deck);
  for (const k of ['links', 'buttons', 'steps', 'picks', 'blocks']) assert.ok(c[k] > 0, k);
  assert.ok(c.total >= 60, `total ${c.total}`);
  const kinds = new Set(DEMO.deck.slides.flatMap((s) => (s.blocks || []).map((b) => b.type)));
  for (const t of ['text', 'list', 'buttons', 'caption', 'value', 'steps']) assert.ok(kinds.has(t), t);
  // links written by "say" are triggers too
  assert.ok(DEMO.deck.slides.some((s) => slideTriggers(s, DEMO.deck).some((t) => t.where.startsWith('text said by'))));
});

test('autoLink: plain decks get valid links and tour buttons, existing links stay', () => {
  const layout = small();
  for (const deck of [defaultDeck(layout), equipmentDeck(layout, 'pcs'), equipmentDeck(layout, 'transformer').deck || equipmentDeck(layout, 'transformer')]) {
    const r = autoLink(deck.deck || deck, layout);
    assert.ok(r.added.links > 3, `links added: ${r.added.links}`);
    assert.deepEqual(checkDeck(r.deck, layout), []);
    // twice gives the same deck (no links inside links)
    assert.deepEqual(autoLink(r.deck, layout).deck, r.deck);
  }
  const pcs = autoLink(equipmentDeck(layout, 'pcs').deck || equipmentDeck(layout, 'pcs'), layout).deck;
  assert.ok(pcs.slides.some((s) => (s.blocks || []).some((b) => b.type === 'buttons' && JSON.stringify(b).includes('power'))), 'a power path tour button');
  const mine = deckOf({ title: 'Mine', focus: 'P1', bullets: ['My [own link](T1) about the IGBT bridge'] });
  assert.match(autoLink(mine, layout).deck.slides[0].bullets[0], /\[own link\]\(T1\)/);
  assert.equal(autoLink(defaultDeck(layout), layout, { max: 0, buttons: false }).added.links, 0);
});

test('tools: pgl_components, pgl_link_deck, pgl_check_deck, links on by default', () => {
  const tb = createToolbox({ outDir: tmp });
  const names = tb.definitions().map((t) => t.name);
  assert.ok(names.includes('pgl_components') && names.includes('pgl_link_deck'));
  assert.ok(tb.run('pgl_components', {}).components.length >= 9);
  assert.equal(tb.run('pgl_components', { type: 'value' }).type, 'value');
  const d = tb.run('pgl_design_storage_station', { powerMW: 10, energyMWh: 20, gridKV: 110 });
  const linked = tb.run('pgl_default_deck', { layout_id: d.layout_id });
  const plain = tb.run('pgl_default_deck', { layout_id: d.layout_id, links: false });
  assert.ok(linked.interactions.links > 0);
  assert.equal(JSON.stringify(plain.deck).includes(']('), false);
  const l = tb.run('pgl_link_deck', { layout_id: d.layout_id, deck: plain.deck });
  assert.equal(l.ok, true, l.issues.join(' '));
  assert.ok(l.added.links > 0 && l.interactions.links === l.deck.slides.reduce((n, s) => n + [...(s.bullets || []), s.body || ''].join(' ').split('](').length - 1, 0));
  const bad = tb.run('pgl_check_deck', { layout_id: d.layout_id, deck: deckOf({ title: 'x', bullets: ['[a](P9)'], blocks: [{ type: 'slider' }] }) });
  assert.equal(bad.ok, false);
  assert.equal(bad.issues.length, 2);
  for (const s of ['block', 'action']) assert.ok(tb.run('pgl_schema', { name: s }), s);
});

test('self-check: U1 and U2 pass on the demo, fail on a broken deck', () => {
  const layout = demoLayout();
  const good = selfCheck({ layout, deck: DEMO.deck }, { render: false });
  const t = Object.fromEntries(good.tests.map((x) => [x.id, x]));
  assert.equal(t.U1.status, 'pass', t.U1.details.join(' '));
  assert.equal(t.U2.status, 'pass', t.U2.details.join(' '));
  assert.equal(t.D1.status, 'pass', t.D1.details.join(' '));
  assert.equal(good.ok, true, good.report);
  assert.match(good.report, /Page components and their links to the model/);
  const broken = JSON.parse(JSON.stringify(DEMO.deck));
  broken.slides[1].blocks.push({ type: 'slider' });
  broken.slides[2].bullets.push('A [ghost](P1:flux-capacitor)');
  const bad = selfCheck({ layout, deck: broken }, { render: false });
  const b = Object.fromEntries(bad.tests.map((x) => [x.id, x]));
  assert.equal(b.U1.status, 'fail');
  assert.match(b.U1.details.join(' '), /slider/);
  assert.equal(b.U2.status, 'fail');
  assert.match(b.U2.details.join(' '), /flux-capacitor/);
  assert.equal(bad.ok, false);
  // a deck without any trigger skips U2
  const none = selfCheck({ layout, deck: deckOf({ title: 'Plain', focus: 'overview', bullets: ['a', 'b'] }) }, { render: false });
  assert.equal(none.tests.find((x) => x.id === 'U2').status, 'skip');
});

test('the lecture file links the standard lecture it builds from pasted JSON (chat-only path)', async () => {
  const { normalizeInput } = await import('../src/agent/deck-runtime.js');
  const d = normalizeInput('{"powerMW": 10, "energyMWh": 20, "gridKV": 110}');
  assert.ok(interactionCounts(d.deck).links > 0);
  assert.deepEqual(checkDeck(d.deck, d.layout), []);
  const own = normalizeInput({ spec: { powerMW: 5 }, deck: deckOf({ title: 'Mine' }) });
  assert.equal(own.deck.slides[0].title, 'Mine');
});

test('CLI: components and link', { skip: !hasRuntime && 'run npm run build first' }, () => {
  const cli = (...a) => spawnSync(process.execPath, [path.join(ROOT, 'bin/power-grid.js'), ...a], { encoding: 'utf8', cwd: tmp });
  const c = cli('components');
  assert.equal(c.status, 0, c.stderr);
  assert.equal(JSON.parse(c.stdout).components.length, listComponents().length);
  assert.match(cli('components', '--md').stdout, /# Page component library/);
  assert.equal(JSON.parse(cli('components', 'steps').stdout).type, 'steps');
  const lf = path.join(tmp, 'station.json');
  fs.writeFileSync(lf, JSON.stringify(small()));
  const df = path.join(tmp, 'deck.json');
  const dk = cli('deck', lf, '-o', df, '--no-links');
  assert.equal(dk.status, 0, dk.stderr);
  assert.equal(fs.readFileSync(df, 'utf8').includes(']('), false);
  const l = cli('link', lf, '--deck', df);
  assert.equal(l.status, 0, l.stderr);
  const out = path.join(tmp, 'deck.linked.json');
  assert.ok(fs.existsSync(out));
  assert.ok(interactionCounts(JSON.parse(fs.readFileSync(out, 'utf8'))).links > 0);
});

test('hook: a deck JSON the agent writes is checked (U1, U2) without closing the gate', { skip: !hasRuntime && 'run npm run build first' }, () => {
  const hook = path.join(ROOT, 'plugin/hooks/agent-hook.mjs');
  const dir = fs.mkdtempSync(path.join(tmp, 'hook-'));
  fs.writeFileSync(path.join(dir, 'station.json'), JSON.stringify(demoLayout()));
  const run = (input) => spawnSync(process.execPath, [hook, 'claude', 'post'], { input: JSON.stringify({ session_id: 'ui-' + process.pid, cwd: dir, hook_event_name: 'PostToolUse', ...input }), encoding: 'utf8', env: { ...process.env, PGL_PERMISSION_GATE: 'on' } });
  const good = path.join(dir, 'deck.json');
  fs.writeFileSync(good, JSON.stringify(DEMO.deck));
  const g = run({ tool_name: 'Write', tool_input: { file_path: good } });
  assert.equal(g.status, 0, g.stderr);
  assert.match(JSON.parse(g.stdout).hookSpecificOutput.additionalContext, /OK, \d+ links/);
  const bad = path.join(dir, 'bad.json');
  fs.writeFileSync(bad, JSON.stringify(deckOf({ title: 'x', bullets: ['[a](P1:flux)'], blocks: [{ type: 'slider' }] })));
  const b = JSON.parse(run({ tool_name: 'Edit', tool_input: { file_path: bad } }).stdout).hookSpecificOutput.additionalContext;
  assert.match(b, /2 problems/);
  assert.match(b, /flux/);
  assert.match(b, /slider/);
  // the gate stays open: a deck is not a build
  const pre = spawnSync(process.execPath, [hook, 'claude', 'pre'], { input: JSON.stringify({ session_id: 'ui-' + process.pid, cwd: dir, tool_name: 'Write', tool_input: { file_path: 'x' } }), encoding: 'utf8', env: { ...process.env, PGL_PERMISSION_GATE: 'on' } });
  assert.equal(pre.stdout, '');
});

test('R2: a headless browser clicks every link, button, step and model click of the demo', { skip: (!process.env.PGL_TEST_RENDER || !hasRuntime) && 'set PGL_TEST_RENDER=1 (needs Playwright)' }, () => {
  const file = path.join(tmp, 'interactive.html');
  exportDeck(demoLayout(), DEMO.deck, { file });
  const r = selfCheck({ file }, { render: true });
  const r2 = r.tests.find((x) => x.id === 'R2');
  assert.equal(r2.status, 'pass', r2.details.join(' | '));
  assert.equal(r.tests.find((x) => x.id === 'R1').status, 'pass');
});
