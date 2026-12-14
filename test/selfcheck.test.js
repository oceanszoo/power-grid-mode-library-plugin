import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import '../src/equipment/index.js';
import { designStation, StationModel, runStationRules, STATION_RULES, unknownLayoutFields } from '../src/core/index.js';
import { selfCheck, readLectureHTML } from '../src/agent/selfcheck.js';
import { createToolbox } from '../src/agent/tools.js';
import { exportDeck, RUNTIME_PATH } from '../src/agent/export.js';
import { defaultDeck } from '../src/agent/deck.js';

// the browser part (R1) runs only with PGL_TEST_RENDER=1 (it takes about 15 s)
if (!process.env.PGL_TEST_RENDER) process.env.PGL_RENDER_CHECK = '0';
// these tests build several files in a row; the permission gate has its own tests (permission.test.js)
process.env.PGL_PERMISSION_GATE = 'off';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pgl-selfcheck-'));
const hasRuntime = fs.existsSync(RUNTIME_PATH);
const rules = (layout) => Object.fromEntries(runStationRules(new StationModel(layout), { rawLayout: layout }).map((r) => [r.id, r]));
const clone = (x) => JSON.parse(JSON.stringify(x));
const small = () => clone(designStation({ powerMW: 5, energyMWh: 10 }).layout);

/** A hand-written station: battery → PCS → transformer(s) → grid, with no switchgear. */
function chain(extra = {}) {
  return {
    format: 'power-grid-library/station@1',
    name: 'Hand-made chain',
    equipment: [
      { id: 'B1', type: 'battery-container', at: [0, 0, 0] },
      { id: 'P1', type: 'pcs', at: [8, 0, 0] },
      { id: 'T1', type: 'transformer', at: [16, 0, 0], params: { lvWindings: 1, ratedMVA: 3.15 } },
      ...(extra.equipment || [{ id: 'GRID', type: 'grid', at: [30, 0, 0] }]),
    ],
    connections: [
      { from: 'B1.dc', to: 'P1.dc' },
      { from: 'P1.ac', to: 'T1.lv' },
      ...(extra.connections || [{ from: 'T1.hv', to: 'GRID.line' }]),
    ],
  };
}

test('every rule passes on designed stations of all kinds', () => {
  for (const spec of [{ powerMW: 5, energyMWh: 10 }, { powerMW: 20, energyMWh: 40, gridKV: 110, svgMvar: 5 }, { powerMW: 10, energyMWh: 20, gridKV: 110, architecture: 'dc-coupled' }, { powerMW: 100, energyMWh: 200, gridKV: 220, svgMvar: 20 }, { powerMW: 60, energyMWh: 120, gridKV: 110, mvKV: 10 }]) {
    const r = rules(designStation(spec).layout);
    for (const t of Object.values(r)) assert.ok(t.status === 'pass' || t.status === 'skip', `${JSON.stringify(spec)} ${t.id}: ${t.status} ${t.details.join(' | ')}`);
    assert.equal(r.P3.status, 'pass');
    assert.match(r.P3.details.join(' '), /battery-container → (pcs|mv-skid|dc-combiner)/);
  }
  assert.equal(new Set(STATION_RULES.map((r) => r.id)).size, STATION_RULES.length);
});

test('L1 / L4: equipment must come from the library, no hand-made fields', () => {
  const a = small();
  a.equipment.push({ id: 'X1', type: 'my-own-box', at: [0, 0, 40] });
  assert.equal(rules(a).L1.status, 'fail');
  const b = small();
  b.equipment[0].mesh = { geometry: 'box' };
  b.meshes = [];
  const r = rules(b);
  assert.equal(r.L4.status, 'fail');
  assert.match(r.L4.details.join(' '), /mesh/);
  assert.deepEqual(unknownLayoutFields(designStation({ powerMW: 5 }).layout), []);
});

test('C2 / C3 / C6: kinds, voltages and dangling ports', () => {
  const a = small();
  a.connections.find((c) => c.from === 'B1.dc').to = 'T1.lv1'; // DC battery straight onto the AC transformer
  assert.equal(rules(a).C2.status, 'fail');
  const b = small();
  b.connections.find((c) => c.from === 'P1.ac').to = 'SWG.f1'; // 690 V PCS straight onto the 34.5 kV switchgear
  b.connections = b.connections.filter((c) => c.from !== 'T1.hv');
  const rb = rules(b);
  assert.equal(rb.C3.status, 'fail');
  assert.match(rb.C3.details.join(' '), /transformer/);
  const c = small();
  c.connections = c.connections.filter((x) => x.from !== 'P2.ac');
  const rc = rules(c);
  assert.equal(rc.C6.status, 'fail');
  assert.match(rc.C6.details.join(' '), /P2\.ac|T1\.lv2/);
});

test('the lecture file runs the same station rules (stationCheck) and a layout alone skips the slide tests', async () => {
  const { stationCheck } = await import('../src/agent/deck-runtime.js');
  const good = small();
  const g = stationCheck(new StationModel(good), good);
  assert.equal(g.ok, true);
  assert.equal(g.failed, 0);
  const bad = small();
  bad.connections.find((c) => c.from === 'B1.dc').to = 'T1.lv1';
  const b = stationCheck(new StationModel(bad), bad);
  assert.equal(b.ok, false);
  assert.match(b.short, /C2/);
  const r = selfCheck({ layout: small() }, { render: false });
  assert.equal(r.ok, true);
  assert.equal(r.tests.find((t) => t.id === 'D1').status, 'skip');
});

test('P5: a PCS needs a breaker on its way to the grid', () => {
  const r = rules(chain());
  assert.equal(r.P3.status, 'pass');
  assert.equal(r.P5.status, 'fail');
  assert.match(r.P5.details.join(' '), /P1/);
});

test('P4: the voltage must not fall on the way to the grid', () => {
  const l = chain({
    equipment: [
      { id: 'T2', type: 'transformer', at: [24, 0, 0], params: { lvWindings: 1, hvVoltage: 34500, lvVoltage: 13800, ratedMVA: 3.15 } },
      { id: 'GRID', type: 'grid', at: [34, 0, 0], params: { voltage: 13800 } },
    ],
    connections: [{ from: 'T1.hv', to: 'T2.hv' }, { from: 'T2.lv', to: 'GRID.line' }],
  });
  const r = rules(l);
  assert.equal(r.C3.status, 'pass', r.C3.details.join(' | '));
  assert.equal(r.P4.status, 'fail');
  assert.match(r.P4.details.join(' '), /falls from 34\.5 kV to 13\.8 kV/);
});

test('G2: an ungrounded MV network is reported', () => {
  const l = clone(designStation({ powerMW: 20, energyMWh: 40, gridKV: 110, grounding: 'none' }).layout);
  const r = rules(l);
  assert.equal(r.G2.status, 'warn');
  assert.match(r.G2.details.join(' '), /delta/);
});

test('build tools return the self-check and the stop-and-ask rule', { skip: !hasRuntime && 'run npm run build first' }, () => {
  const tb = createToolbox({ outDir: tmp });
  const r = tb.run('pgl_build_lecture', { text: '5 MW / 10 MWh', file: 'a.html' });
  assert.equal(r.self_check.ok, true, r.self_check.report);
  assert.equal(r.self_check.failed, 0);
  assert.equal(r.next_step_needs_permission, true);
  assert.match(r.ask_user, /STOP/);
  assert.match(r.self_check.report, /L1 Every equipment type/);
  assert.match(r.self_check.report, /NEXT STEP NEEDS THE USER'S PERMISSION/);
  const e = tb.run('pgl_equipment_lecture', { type: 'hv-bay', file: 'b.html' });
  assert.equal(e.self_check.ok, true, e.self_check.report);
  const x = tb.run('pgl_export_html', { layout_id: r.layout_id, file: 'c.html' });
  assert.equal(x.self_check.ok, true);
  const s = tb.run('pgl_self_check', { file: path.join(tmp, 'a.html') });
  assert.equal(s.ok, true);
  assert.equal(s.tests.find((t) => t.id === 'R1').status, process.env.PGL_TEST_RENDER ? 'pass' : 'skip');
  const bad = tb.run('pgl_self_check', { layout: chain() });
  assert.equal(bad.ok, false);
  assert.match(bad.report, /✗ P5/);
  assert.match(bad.ask_user, /FAILED/);
});

test('L5: only the library runtime and data may be in the lecture HTML', { skip: !hasRuntime && 'run npm run build first' }, () => {
  const layout = designStation({ powerMW: 5 }).layout;
  const file = path.join(tmp, 'pure.html');
  exportDeck(layout, defaultDeck(layout), { file });
  const html = fs.readFileSync(file, 'utf8');
  assert.equal(readLectureHTML(html).extras.length, 0);
  assert.equal(selfCheck({ file }).tests.find((t) => t.id === 'L5').status, 'pass');
  const hacked = path.join(tmp, 'hacked.html');
  const at = html.lastIndexOf('</body>');
  fs.writeFileSync(hacked, html.slice(0, at) + '<script>const m = new THREE.Mesh();</script><canvas></canvas>' + html.slice(at));
  const r = selfCheck({ file: hacked });
  const l5 = r.tests.find((t) => t.id === 'L5');
  assert.equal(l5.status, 'fail');
  assert.match(l5.details.join(' '), /other script/);
  assert.equal(r.ok, false);
  assert.equal(selfCheck({ file: path.join(tmp, 'missing.html') }).ok, false);
});

test('CLI self-check: report, exit code 1 on failure', { skip: !hasRuntime && 'run npm run build first' }, () => {
  const lf = path.join(tmp, 'chain.json');
  fs.writeFileSync(lf, JSON.stringify(chain()));
  const r = spawnSync(process.execPath, [path.join(ROOT, 'bin/power-grid.js'), 'self-check', lf], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /✗ P5 A circuit breaker/);
  assert.match(r.stdout, /FAIL/);
  const ok = spawnSync(process.execPath, [path.join(ROOT, 'bin/power-grid.js'), 'lecture', '5 MW / 10 MWh', '-o', path.join(tmp, 'cli.html')], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(JSON.parse(ok.stdout).self_check.ok, true);
  assert.match(ok.stderr, /Result: \d+ passed, 0 failed/);
  const rulesOut = spawnSync(process.execPath, [path.join(ROOT, 'bin/power-grid.js'), 'rules'], { encoding: 'utf8' });
  assert.match(rulesOut.stdout, /\| P3 \|/);
});

test('Claude Code hook: self-check after a build, then only reading and asking until the user answers', { skip: !hasRuntime && 'run npm run build first' }, () => {
  const hook = path.join(ROOT, 'plugin/claude-code/self-check-hook.mjs');
  const layout = designStation({ powerMW: 5 }).layout;
  const file = path.join(tmp, 'hook.html');
  exportDeck(layout, defaultDeck(layout), { file });
  const session = 'test-' + process.pid;
  const run = (m, input, env = {}) => spawnSync(process.execPath, [hook, m], { input: JSON.stringify({ session_id: session, cwd: tmp, ...input }), encoding: 'utf8', env: { ...process.env, PGL_PERMISSION_GATE: 'on', ...env } });
  const toolResponse = [{ type: 'text', text: JSON.stringify({ file, slides: 20 }) }];
  const post = run('post', { hook_event_name: 'PostToolUse', tool_name: 'mcp__power-grid__pgl_export_html', tool_input: {}, tool_response: toolResponse });
  assert.equal(post.status, 0, post.stderr);
  const out = JSON.parse(post.stdout);
  assert.match(out.systemMessage, /power-grid self-check: \d+ passed, 0 failed/);
  assert.match(out.hookSpecificOutput.additionalContext, /NEXT STEP NEEDS THE USER'S PERMISSION/);
  const deny = JSON.parse(run('pre', { tool_name: 'Write', tool_input: { file_path: 'x' } }).stdout);
  assert.equal(deny.hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(run('pre', { tool_name: 'Read', tool_input: {} }).stdout, '');
  assert.equal(run('pre', { tool_name: 'AskUserQuestion', tool_input: {} }).stdout, '');
  assert.equal(run('pre', { tool_name: 'Bash', tool_input: { command: 'node bin/power-grid.js self-check hook.html' } }).stdout, '');
  run('prompt', { prompt: 'yes, open it' });
  assert.equal(run('pre', { tool_name: 'Write', tool_input: { file_path: 'x' } }).stdout, '');
  // not a lecture: nothing happens
  assert.equal(run('post', { tool_name: 'Bash', tool_input: { command: 'ls' }, tool_response: { stdout: 'a b' } }).stdout, '');
  // gate off: report only
  const off = run('post', { tool_name: 'mcp__power-grid__pgl_export_html', tool_response: toolResponse }, { PGL_PERMISSION_GATE: 'off' });
  assert.match(JSON.parse(off.stdout).hookSpecificOutput.additionalContext, /ask for permission/);
  assert.equal(run('pre', { tool_name: 'Write', tool_input: {} }).stdout, '');
});

test('R1: every slide renders in a headless browser', { skip: (!process.env.PGL_TEST_RENDER || !hasRuntime) && 'set PGL_TEST_RENDER=1 (needs Playwright)' }, () => {
  const tb = createToolbox({ outDir: tmp });
  const e = tb.run('pgl_equipment_lecture', { type: 'pcs', file: 'render.html', render_check: true });
  const r1 = selfCheck({ file: e.file }, { render: true });
  const t = r1.tests.find((x) => x.id === 'R1');
  assert.equal(t.status, 'pass', t.details.join(' | '));
  assert.ok(r1.screenshots.length >= 1 && r1.screenshots.every((p) => fs.existsSync(p)));
});
