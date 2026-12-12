// Diagram library (src/diagrams): the engine and its formula language, every kind's example (F1–F3),
// station single-line diagrams, set / mark actions in decks (U2), diagram pages (F4), tools, gate,
// CLI, hook, and (PGL_TEST_RENDER=1) the browser run R3 on the diagram demo and a diagram page.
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
  K, diagramKit, DIAGRAM_KIT_JS, listDiagrams, getDiagram, defineDiagram, checkDiagram, checkDeckDiagrams, elementsOf,
  stationSingleLine, stationRatings, stationBreakers, resolveStationDiagram, diagramCatalog, diagramsMarkdown,
  diagramPage, readDiagramPage, checkDiagramPage, checkPageLinks, EXAMPLE_PAGE, DIAGRAM_PAGE_FORMAT,
} from '../src/diagrams/index.js';
import { checkComponents, checkInteractions, interactionCounts, parseShorthand } from '../src/ui/index.js';
import { checkDeck } from '../src/agent/deck.js';
import { createToolbox } from '../src/agent/tools.js';
import { exportDeck, RUNTIME_PATH } from '../src/agent/export.js';
import { selfCheck } from '../src/agent/selfcheck.js';

if (!process.env.PGL_TEST_RENDER) process.env.PGL_RENDER_CHECK = '0';
process.env.PGL_PERMISSION_GATE = 'off';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pgl-dg-'));
const hasRuntime = fs.existsSync(RUNTIME_PATH);
const DEMO = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/decks/diagram-demo.json'), 'utf8'));
const demoLayout = () => designStation(DEMO.spec).layout;
const deckOf = (...slides) => ({ format: 'power-grid-library/deck@1', title: 'T', slides });
const KINDS = ['curve', 'bars', 'pq', 'nadir', 'wave', 'phasor', 'chart', 'trend', 'single-line', 'block'];
const cli = (...args) => spawnSync(process.execPath, [path.join(ROOT, 'bin/power-grid.js'), ...args], { encoding: 'utf8', cwd: tmp, env: { ...process.env, PGL_PERMISSION_GATE: 'off' } });

test('formula language: arithmetic and functions work, code does not run', () => {
  assert.equal(K.evaluate('1+2*3'), 7);
  assert.equal(K.evaluate('2**3**2'), 512);
  assert.equal(K.evaluate('x*2+t', 1, 4), 9);
  assert.equal(K.evaluate('t>1 ? 10 : 20', 2), 10);
  assert.equal(K.evaluate('[5,6,7][x]', 0, 2), 7);
  assert.equal(K.evaluate('s.p[x]', 0, 1, { p: [3, 4] }), 4);
  assert.ok(Math.abs(K.evaluate('sind(30)') - 0.5) < 1e-12);
  assert.equal(K.evaluate('clamp(x, 0, 10)', 0, 15), 10);
  assert.ok(Math.abs(K.evaluate('sqrt(3)') - Math.sqrt(3)) < 1e-12);
  for (const bad of [
    'alert(1)', 'constructor', 'this', 'globalThis.process', '(()=>1)()', 'x.constructor', 's.constructor.constructor("return 1")()',
    'Math.random()', 'eval("1")', 'x;1', 'function(){}', 'new Date()', '`a`', 'a=1', 'x++', '[].map',
  ]) assert.throws(() => K.evaluate(bad, 0, 0, { p: [1] }), Error, bad);
  // the engine is self-contained: the text it puts into pages makes the same engine
  const K2 = new Function(`return (${DIAGRAM_KIT_JS});`)();
  assert.equal(K2.evaluate('sqrt(16)+x', 0, 1), 5);
  assert.deepEqual(K2.KINDS, K.KINDS);
  assert.deepEqual(diagramKit().KINDS.sort(), [...KINDS].sort());
});

test('block diagrams without a direction stack top to bottom when left to right gets too small', () => {
  const d = { kind: 'block', title: 'b', nodes: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, label: `Unit ${id}` })), links: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'd' }, { from: 'd', to: 'e' }] };
  const phone = K.render(d, {}, 390);
  assert.ok(phone.scale >= 0.9 && phone.h > 300, `phone: scale ${phone.scale}, ${phone.h} px`);
  const wide = K.render(d, {}, 1200);
  assert.ok(wide.h < 300, `wide screens keep left to right: ${wide.h} px`);
  assert.ok(K.render({ ...d, direction: 'right' }, {}, 390).h < 200, 'an explicit direction is kept');
});

test('diagram library: every kind is documented and its example passes F1–F3 and draws', () => {
  const kinds = listDiagrams().map((k) => k.kind);
  assert.deepEqual([...kinds].sort(), [...KINDS].sort());
  const station = demoLayout();
  for (const k of listDiagrams()) {
    assert.ok(k.name && k.description.length > 40, `${k.kind}: description`);
    assert.ok(k.example, `${k.kind}: example`);
    const ctx = { station: k.station && k.station(k.example) ? station : null };
    const r = checkDiagram(k.example, ctx);
    assert.deepEqual([...r.f1, ...r.f2], [], `${k.kind}: example passes F1, F2`);
    assert.deepEqual(r.f3, [], `${k.kind}: example passes F3`);
    for (const w of [360, 900]) {
      const out = K.render(resolveStationDiagram(k.example, station), {}, w);
      assert.match(out.svg, /^<svg /, `${k.kind}: svg`);
      assert.ok(!/NaN|undefined/.test(out.svg), `${k.kind} at ${w}px: no NaN`);
    }
  }
  const cat = diagramCatalog();
  assert.ok(cat.kinds.length === KINDS.length && cat.formulas && cat.actions);
  assert.equal(diagramCatalog('pq').kind, 'pq');
  const md = diagramsMarkdown();
  for (const k of KINDS) assert.ok(md.includes(`### \`${k}\``), `markdown: ${k}`);
  assert.throws(() => defineDiagram({ kind: 'x' }), /name|description|fields|example|drawing/);
});

test('F1, F2, F3: unknown kinds and fields, bad formulas, ranges and references fail', () => {
  const f = (d, ctx) => checkDiagram(d, ctx);
  const curve = (o) => ({ kind: 'curve', title: 'c', y: { label: 'y', unit: 'kW' }, x: { label: 'x', min: 0, max: 100, value: 10 }, lines: [{ f: 't', label: 'a' }], ...o });
  assert.deepEqual(f(curve({})), { f1: [], f2: [], f3: [], spec: f(curve({})).spec });
  assert.match(f({ kind: 'pie' }).f1.join(), /pie/);
  assert.match(f(curve({ svg: '<svg/>' })).f1.join(), /svg/);
  assert.match(f(curve({ lines: [{ f: 'alert(1)' }] })).f1.join(), /alert/);
  assert.match(f(curve({ x: { min: 0 } })).f1.join(), /label|value/);
  assert.match(f(curve({ lines: [{ f: 'log(t-200)', label: 'a' }] })).f2.join(), /no points/);
  assert.match(f(curve({ x: { label: 'x', min: 10, max: 0, value: 5 } })).f2.join(), /max/);
  assert.match(f(curve({ x: { label: 'x', min: 0, max: 10, value: 50 } })).f2.join(), /outside/);
  assert.match(f({ kind: 'pq', title: 'p', S: 'station' }).f2.join(), /station/);
  assert.match(f({ kind: 'pq', title: 'p', S: 5, x: { label: 'P', min: -5, max: 5, value: 0 }, readouts: [{ l: 'x', k: 'nope' }] }).f2.join(), /nope/);
  assert.match(f(curve({ drive: 'power' })).f2.join(), /station/);
  assert.match(f(curve({ title: undefined })).f3.join(), /title/);
  assert.match(f(curve({ y: { label: 'y' } })).f3.join(), /unit/);
});

test('station single-line diagram: every unit and breaker of the station, ratings, live state', () => {
  const layout = demoLayout();
  const g = stationSingleLine(layout);
  assert.ok(g.nodes.length >= 8 && g.links.length >= g.nodes.length - 1);
  const symbols = new Set(g.nodes.map((n) => n.symbol));
  for (const s of ['grid', 'transformer', 'battery', 'converter', 'bus']) assert.ok(symbols.has(s), s);
  const brk = stationBreakers(layout);
  assert.ok(brk.size >= 3);
  assert.ok(g.links.some((l) => l.breaker && brk.has(l.breaker)) || g.nodes.some((n) => n.breaker && brk.has(n.breaker)));
  const rt = stationRatings(layout);
  assert.equal(rt.P, 10);
  assert.ok(rt.S >= rt.P);
  const d = resolveStationDiagram({ kind: 'single-line', id: 'sld', from: 'station' }, layout);
  assert.ok(d.nodes.length > 8 && d.links.length > 8);
  assert.deepEqual(checkDiagram({ kind: 'single-line', title: 'S', from: 'station' }, { station: layout }).f2, []);
  assert.match(checkDiagram({ kind: 'single-line', title: 'S', from: 'station' }).f2.join() + checkDiagram({ kind: 'single-line', title: 'S', from: 'station' }).f1.join(), /station/);
  // open breakers grey out what loses voltage
  // (live.breakers: true = closed)
  const closed = K.render(d, { live: { breakers: Object.fromEntries([...brk].map((b) => [b, true])) } }, 900).svg;
  const open = K.render(d, { live: { breakers: Object.fromEntries([...brk].map((b) => [b, false])) } }, 900).svg;
  assert.ok(closed !== open, 'open breakers change the drawing');
  assert.ok((open.match(/class="[^"]*\boff\b/g) || []).length > (closed.match(/class="[^"]*\boff\b/g) || []).length, 'dead parts are greyed');
});

test('decks: the diagram block (U1), set and mark actions (U2), the diagram slide', () => {
  const layout = demoLayout();
  assert.deepEqual(checkComponents(DEMO.deck), []);
  assert.deepEqual(checkInteractions(DEMO.deck, layout), []);
  const dg = checkDeckDiagrams(DEMO.deck, layout);
  assert.deepEqual([...dg.f1, ...dg.f2], []);
  assert.ok(dg.count >= 8);
  assert.ok(Object.keys(dg.kinds).length >= 8, `the demo uses most kinds: ${Object.keys(dg.kinds)}`);
  assert.deepEqual(checkDeck(DEMO.deck, layout).filter((x) => !/warning/i.test(x)), []);
  const c = interactionCounts(DEMO.deck);
  assert.ok(c.diagrams > 0 && c.total > c.links + c.buttons, 'clickable diagram parts count as triggers');
  assert.deepEqual(parseShorthand('set:pq=5'), [{ set: { pq: 5 } }]);
  assert.deepEqual(parseShorthand('mark:sld:MT'), [{ mark: 'sld:MT' }]);
  const pq = { type: 'diagram', id: 'pq', diagram: { kind: 'pq', title: 'PQ', S: 'station', x: { min: -10, max: 10, value: 0 } } };
  const ok = deckOf({ kind: 'diagram', title: 'x', bullets: ['[full](set:pq=10) [circle](mark:pq:circle) [clear](mark:pq)'], blocks: [pq] });
  assert.deepEqual(checkInteractions(ok, layout), []);
  const bad = deckOf({ kind: 'diagram', title: 'x', bullets: ['[a](set:pq=99) [b](set:nope=1) [c](mark:pq:flux) [d](mark:nope:x)'], blocks: [pq] });
  const p = checkInteractions(bad, layout).join('\n');
  assert.match(p, /99/);
  assert.match(p, /nope/);
  assert.match(p, /flux/);
  // a diagram slide needs a diagram
  assert.ok(checkDeck(deckOf({ kind: 'diagram', title: 'x', bullets: ['a'] }), layout).some((x) => /diagram/.test(x)));
  // U1 for the block
  assert.ok(checkComponents(deckOf({ title: 'x', blocks: [{ type: 'diagram', diagram: { kind: 'pie' } }] })).join().includes('pie'));
  assert.ok(checkComponents(deckOf({ title: 'x', blocks: [{ type: 'diagram' }] })).join().includes('diagram'));
  // the pq circle's parts can be marked
  assert.deepEqual(elementsOf({ kind: 'pq', S: 1, x: {}, live: true }).map((e) => e.id), ['circle', 'area', 'p', 'now']);
});

test('diagram page: one file, data and engine only, links move sliders and mark parts (F4)', () => {
  const r = diagramPage(EXAMPLE_PAGE, { version: 'test' });
  assert.ok(r.html.startsWith('<!DOCTYPE html>'));
  assert.equal(r.diagrams, EXAMPLE_PAGE.sections.filter((s) => s.diagram).length);
  assert.equal(readDiagramPage(r.html).page.format, DIAGRAM_PAGE_FORMAT);
  const c = checkDiagramPage(r.html);
  assert.ok(c.ok, c.issues.join(' | '));
  assert.deepEqual(checkPageLinks(EXAMPLE_PAGE), []);
  // a hand edit with a script, a bad link or a broken diagram fails
  assert.equal(checkDiagramPage(r.html.replace('</body>', '<script>alert(1)</script></body>')).ok, false);
  const bad = JSON.parse(JSON.stringify(EXAMPLE_PAGE));
  bad.sections[0].text = 'Click [here](explode:P1) or [there](set:pf=999) or [this](mark:pf:nothing)';
  const links = checkPageLinks(bad).join('\n');
  assert.match(links, /explode/);
  assert.match(links, /999/);
  assert.match(links, /nothing/);
  const broken = JSON.parse(JSON.stringify(EXAMPLE_PAGE));
  broken.sections[0].diagram = { kind: 'curve', title: 'x', y: {}, lines: [{ f: 'alert(1)' }] };
  assert.equal(checkDiagramPage(diagramPage(broken).html).ok, false);
  assert.throws(() => diagramPage({ title: 'x' }), /sections/);
});

test('tools: pgl_diagrams, pgl_check_diagrams, pgl_station_diagram, pgl_diagram_page; the gate blocks only the page', () => {
  const tb = createToolbox({ outDir: path.join(tmp, 'tools'), gate: 'on' });
  const names = tb.definitions().map((t) => t.name);
  for (const n of ['pgl_diagrams', 'pgl_check_diagrams', 'pgl_station_diagram', 'pgl_diagram_page']) assert.ok(names.includes(n), n);
  assert.equal(tb.run('pgl_diagrams', {}).kinds.length, KINDS.length);
  assert.equal(tb.run('pgl_diagrams', { kind: 'phasor' }).kind, 'phasor');
  const d = tb.run('pgl_design_storage_station', DEMO.spec);
  const ok = tb.run('pgl_check_diagrams', { deck: DEMO.deck, layout_id: d.layout_id });
  assert.equal(ok.ok, true, [...ok.f1, ...ok.f2].join(' | '));
  const bad = tb.run('pgl_check_diagrams', { diagrams: [{ kind: 'curve', lines: [] }] });
  assert.equal(bad.ok, false);
  const sld = tb.run('pgl_station_diagram', { layout_id: d.layout_id });
  assert.equal(sld.diagram.kind, 'single-line');
  assert.ok(sld.breakers.length >= 3);
  assert.ok(tb.run('pgl_schema', { name: 'diagram' }));
  assert.ok(tb.run('pgl_schema', { name: 'diagram-page' }));
  const page = tb.run('pgl_diagram_page', { ...EXAMPLE_PAGE, file: 'page.html' });
  assert.equal(page.kind, 'diagram-page');
  assert.ok(fs.existsSync(page.file));
  assert.equal(page.self_check.ok, true, page.self_check.report);
  assert.equal(page.permission.status, 'waiting_for_user');
  // the gate is closed: the page tool is blocked, the reading tools are not
  assert.equal(tb.run('pgl_diagram_page', { ...EXAMPLE_PAGE, file: 'again.html' }).blocked, true);
  assert.ok(tb.run('pgl_diagrams', {}).kinds);
  assert.ok(tb.run('pgl_check_diagrams', { diagrams: [EXAMPLE_PAGE.sections[0].diagram] }).ok);
  assert.ok(tb.run('pgl_station_diagram', { layout_id: d.layout_id }).diagram);
  // the self-check of a page has F1–F4
  const sc = selfCheck({ file: page.file }, { render: false });
  for (const id of ['F1', 'F2', 'F3', 'F4']) assert.equal(sc.tests.find((t) => t.id === id)?.status, 'pass', id);
});

test('self-check of a lecture with diagrams runs F1–F3 next to the station rules', { skip: !hasRuntime && 'run npm run build first' }, () => {
  const file = path.join(tmp, 'diagram-demo.html');
  exportDeck(demoLayout(), DEMO.deck, { file });
  const r = selfCheck({ file }, { render: false });
  for (const id of ['F1', 'F2', 'F3', 'U1', 'U2', 'L5']) assert.equal(r.tests.find((t) => t.id === id)?.status, 'pass', `${id}: ${r.tests.find((t) => t.id === id)?.details?.join(' | ')}`);
  assert.equal(r.ok, true, r.report);
});

test('CLI: diagrams, check-diagrams, station-diagram, diagram-page', { skip: !hasRuntime && 'run npm run build first' }, () => {
  const a = cli('diagrams');
  assert.equal(a.status, 0, a.stderr);
  for (const k of KINDS) assert.ok(a.stdout.includes(k), k);
  assert.match(cli('diagrams', 'pq', '--md').stdout, /P-Q/);
  const deckFile = path.join(ROOT, 'examples/decks/diagram-demo.json');
  const c = cli('check-diagrams', deckFile);
  assert.equal(c.status, 0, c.stdout + c.stderr);
  assert.equal(JSON.parse(c.stdout).ok, true);
  fs.writeFileSync(path.join(tmp, 'bad-diagrams.json'), JSON.stringify([{ kind: 'curve', y: {}, lines: [{ f: 'alert(1)' }] }]));
  const cb = cli('check-diagrams', 'bad-diagrams.json');
  assert.notEqual(cb.status, 0);
  fs.writeFileSync(path.join(tmp, 'layout.json'), JSON.stringify(demoLayout()));
  const s = cli('station-diagram', 'layout.json', '-o', 'sld.json');
  assert.equal(s.status, 0, s.stderr);
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'sld.json'), 'utf8')).kind, 'single-line');
  fs.writeFileSync(path.join(tmp, 'page.json'), JSON.stringify(EXAMPLE_PAGE));
  const p = cli('diagram-page', 'page.json', '-o', 'page-cli.html', '--no-render-check');
  assert.equal(p.status, 0, p.stderr);
  assert.ok(fs.readFileSync(path.join(tmp, 'page-cli.html'), 'utf8').includes('id="pgl-diagram-data"'));
  assert.match(p.stderr, /F4/);
});

test('hook: deck and page JSON with diagrams are checked; a built diagram page closes the gate', { skip: !hasRuntime && 'run npm run build first' }, () => {
  const hook = path.join(ROOT, 'plugin/hooks/agent-hook.mjs');
  const dir = fs.mkdtempSync(path.join(tmp, 'hook-'));
  const session = 'dg-' + process.pid;
  const env = { ...process.env, PGL_PERMISSION_GATE: 'on', PGL_RENDER_CHECK: '0' };
  const run = (event, input) => spawnSync(process.execPath, [hook, 'claude', event], { input: JSON.stringify({ session_id: session, cwd: dir, hook_event_name: event === 'post' ? 'PostToolUse' : 'PreToolUse', ...input }), encoding: 'utf8', env });
  fs.writeFileSync(path.join(dir, 'station.json'), JSON.stringify(demoLayout()));
  fs.writeFileSync(path.join(dir, 'deck.json'), JSON.stringify(DEMO.deck));
  const g = JSON.parse(run('post', { tool_name: 'Write', tool_input: { file_path: path.join(dir, 'deck.json') } }).stdout).hookSpecificOutput.additionalContext;
  assert.match(g, /diagrams \(F1, F2\): OK/);
  const bad = deckOf({ kind: 'diagram', title: 'x', blocks: [{ type: 'diagram', id: 'c', diagram: { kind: 'curve', title: 'c', y: {}, lines: [{ f: 'alert(1)' }] } }] });
  fs.writeFileSync(path.join(dir, 'bad.json'), JSON.stringify(bad));
  assert.match(JSON.parse(run('post', { tool_name: 'Write', tool_input: { file_path: path.join(dir, 'bad.json') } }).stdout).hookSpecificOutput.additionalContext, /alert/);
  fs.writeFileSync(path.join(dir, 'page.json'), JSON.stringify(EXAMPLE_PAGE));
  assert.match(JSON.parse(run('post', { tool_name: 'Write', tool_input: { file_path: path.join(dir, 'page.json') } }).stdout).hookSpecificOutput.additionalContext, /links \(F4\): OK/);
  // reading tools pass while the gate is open or closed
  assert.equal(run('pre', { tool_name: 'mcp__power-grid__pgl_diagrams', tool_input: {} }).stdout, '');
  // a diagram page written by hand is self-checked and closes the gate
  const html = diagramPage(EXAMPLE_PAGE).html;
  fs.writeFileSync(path.join(dir, 'page.html'), html);
  const post = JSON.parse(run('post', { tool_name: 'Write', tool_input: { file_path: path.join(dir, 'page.html') } }).stdout).hookSpecificOutput.additionalContext;
  assert.match(post, /F4/);
  assert.match(post, /blocks every action/);
  const pre = JSON.parse(run('pre', { tool_name: 'mcp__power-grid__pgl_diagram_page', tool_input: {} }).stdout);
  assert.equal(pre.hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(run('pre', { tool_name: 'mcp__power-grid__pgl_check_diagrams', tool_input: {} }).stdout, '');
});

test('R3: a headless browser draws every diagram of the demo lecture and a diagram page, and moves every slider', { skip: (!process.env.PGL_TEST_RENDER || !hasRuntime) && 'set PGL_TEST_RENDER=1 (needs Playwright)' }, () => {
  const file = path.join(tmp, 'diagram-demo-render.html');
  exportDeck(demoLayout(), DEMO.deck, { file });
  const r = selfCheck({ file }, { render: true });
  for (const id of ['R1', 'R2', 'R3']) assert.equal(r.tests.find((t) => t.id === id)?.status, 'pass', `${id}: ${r.tests.find((t) => t.id === id)?.details?.join(' | ')}`);
  // the example page and the gallery page (nine kinds), at desktop and phone width
  const gallery = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/pages/storage-and-grid.json'), 'utf8'));
  for (const [name, src] of [['page-render.html', EXAMPLE_PAGE], ['gallery-render.html', gallery]]) {
    const page = path.join(tmp, name);
    fs.writeFileSync(page, diagramPage(src).html);
    const p = selfCheck({ file: page }, { render: true });
    assert.equal(p.tests.find((t) => t.id === 'R3')?.status, 'pass', `${name}: ${p.report}`);
  }
});
