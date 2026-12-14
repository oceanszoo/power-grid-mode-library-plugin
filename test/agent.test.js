import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { designStation, parseDescription, checkLayout, planSVG, defaultDeck, checkDeck, createToolbox, deckShell, scriptJSON, openAITools, anthropicTools, mcpTools, catalog, RUNTIME_PATH } from '../src/agent/index.js';
import { StationModel } from '../src/core/index.js';
import { createMcpHandler } from '../src/agent/mcp.js';

// the browser part of the self-check is tested on its own (PGL_TEST_RENDER=1); keep the suite fast
if (!process.env.PGL_TEST_RENDER) process.env.PGL_RENDER_CHECK = '0';
// these tests build several files in a row; the permission gate has its own tests (permission.test.js)
process.env.PGL_PERMISSION_GATE = 'off';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pgl-'));
const hasRuntime = fs.existsSync(RUNTIME_PATH);

/** Equipment that overlaps; a building (enclosure) may only hold equipment that stands wholly inside its walls. */
function overlaps(layout) {
  const m = new StationModel(layout);
  const boxes = [...m.equipment.values()].map((e) => ({ id: e.id, b: e.bounds(), room: !!e.def.enclosure, type: e.type, use: e.params.use }));
  const out = [];
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i].b;
      const b = boxes[j].b;
      const ov = (k) => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]);
      if (!(ov(0) > 0.05 && ov(2) > 0.05 && ov(1) > 0.05)) continue;
      if (boxes[i].room !== boxes[j].room) {
        const [rb, eb] = boxes[i].room ? [boxes[i], boxes[j]] : [boxes[j], boxes[i]];
        if (eb.type === 'gis' && rb.use === 'gis-hall') continue; // its bushings stand outside the hall
        const [r, e] = [rb.b, eb.b];
        // inside the walls (a mast may go through the roof)
        if ([0, 2].every((k) => e.min[k] >= r.min[k] - 0.05 && e.max[k] <= r.max[k] + 0.05)) continue;
      }
      out.push(boxes[i].id + ' × ' + boxes[j].id);
    }
  return out;
}

const SPECS = [
  { powerMW: 2.5, energyMWh: 5 },
  { powerMW: 10, energyMWh: 20 },
  { powerMW: 5, energyMWh: 20, gridKV: 13.8 },
  { powerMW: 5, energyMWh: 20, gridKV: 12.47 },
  { powerMW: 12, energyMWh: 48, architecture: 'dc-coupled' },
  { powerMW: 20, energyMWh: 40, gridKV: 138, svgMvar: 5 },
  { powerMW: 50, energyMWh: 100, gridKV: 115 },
  { powerMW: 50, energyMWh: 100, gridKV: 69 },
  { powerMW: 100, energyMWh: 400, gridKV: 138, svgMvar: 25 },
  { powerMW: 300, energyMWh: 600 },
  { powerMW: 15, energyMWh: 60, containers: 12 },
  { powerMW: 20, energyMWh: 40, gridKV: 138, hvSwitchgear: 'gis' },
  { powerMW: 100, energyMWh: 200, gridKV: 230, svgMvar: 20, hvSwitchgear: 'gis' },
  { powerMW: 10, energyMWh: 20, buildings: false },
  { powerMW: 100, energyMWh: 200, gridKV: 230, svgMvar: 20, mainSplit: true },
  { powerMW: 30, energyMWh: 60, gridKV: 138, mainSplit: true, hvSwitchgear: 'gis' },
  { powerMW: 400, energyMWh: 1600, gridKV: 345 },
  // the 50 Hz / IEC voltages stay possible as options
  { powerMW: 50, energyMWh: 100, gridKV: 110, mvKV: 35, frequencyHz: 50 },
];

test('designStation: valid, simulated, no overlaps, exact ratings', () => {
  for (const spec of SPECS) {
    const d = designStation(spec);
    const r = checkLayout(d.layout);
    assert.equal(r.errors, 0, `${spec.powerMW} MW: ${JSON.stringify(r.issues)}`);
    assert.equal(r.warnings, 0, `${spec.powerMW} MW: ${JSON.stringify(r.issues)}`);
    assert.ok(Math.abs(r.station.ratedPowerMW - spec.powerMW) < 0.05, `${spec.powerMW} MW rated ${r.station.ratedPowerMW}`);
    assert.ok(Math.abs(r.station.energyMWh - spec.energyMWh) < 0.1, `${spec.energyMWh} MWh got ${r.station.energyMWh}`);
    assert.ok(Math.abs(r.simulation.gridMW - 0.8 * spec.powerMW) < 0.02 * spec.powerMW, `${spec.powerMW} MW grid ${r.simulation.gridMW}`);
    assert.deepEqual(overlaps(d.layout), [], `${spec.powerMW} MW overlaps`);
  }
});

test('designStation: input errors are readable', () => {
  assert.throws(() => designStation({}), /powerMW/);
});

test('parseDescription: English text, US voltage classes', () => {
  let p = parseDescription('20 MW / 40 MWh storage station, 138 kV grid, with a 5 Mvar SVG');
  assert.equal(p.spec.powerMW, 20);
  assert.equal(p.spec.energyMWh, 40);
  assert.equal(p.spec.gridKV, 138);
  assert.equal(p.spec.svgMvar, 5);
  assert.equal(p.spec.frequencyHz, undefined); // the designer's default (60 Hz) applies
  p = parseDescription('100MW/200MWh 34.5/230kV LFP power blocks');
  assert.equal(p.spec.powerMW, 100);
  assert.equal(p.spec.energyMWh, 200);
  assert.equal(p.spec.gridKV, 230);
  assert.equal(p.spec.mvKV, 34.5);
  assert.equal(p.spec.chemistry, 'LFP');
  assert.equal(p.spec.architecture, 'mv-skid');
  p = parseDescription('20 MW / 40 MWh, 138 kV grid with GIS');
  assert.equal(p.spec.hvSwitchgear, 'gis');
  assert.equal(parseDescription('100 MW / 200 MWh, 230 kV, gas-insulated switchgear').spec.hvSwitchgear, 'gis');
  assert.equal(parseDescription('10 MW 20 MWh without buildings').spec.buildings, false);
  assert.equal(parseDescription('100 MW / 200 MWh, 230 kV, split-winding main transformer').spec.mainSplit, true);
  assert.equal(parseDescription('20 MW / 40 MWh, 13.8 kV, 50 Hz').spec.frequencyHz, 50);
  assert.equal(parseDescription('20 MW / 40 MWh, 69/12.47 kV').spec.mvKV, 12.47);
  // Chinese terms are no longer read
  assert.equal(parseDescription('100 MW / 200 MWh 230 kV 分裂变压器').spec.mainSplit, undefined);
  p = parseDescription("5MW 4 hour dc-coupled 13.8 kV named 'Campus BESS'");
  assert.equal(p.spec.durationH, 4);
  assert.equal(p.spec.architecture, 'dc-coupled');
  assert.equal(p.spec.name, 'Campus BESS');
});

test('defaultDeck covers the station and passes checkDeck', () => {
  const lecture = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/layouts/lecture-10mw-20mwh.json'), 'utf8'));
  for (const layout of [lecture, designStation({ powerMW: 100, energyMWh: 200 }).layout, designStation({ powerMW: 12, energyMWh: 48, architecture: 'dc-coupled' }).layout]) {
    const deck = defaultDeck(layout, { author: 'A' });
    assert.ok(deck.slides.length >= 12);
    assert.equal(deck.slides[0].kind, 'title');
    assert.deepEqual(checkDeck(deck, layout), []);
  }
  const bad = { slides: [{ title: 'x', focus: 'NOPE', openBreakers: ['SWG.zz'] }, { kind: 'weird' }] };
  assert.equal(checkDeck(bad, lecture).length, 4);
});

test('planSVG and catalog', () => {
  const svg = planSVG(designStation({ powerMW: 20, energyMWh: 40 }).layout);
  assert.match(svg, /^<svg[\s\S]*<\/svg>\s*$/);
  const types = catalog().map((t) => t.type);
  for (const t of ['battery-container', 'pcs', 'mv-skid', 'dc-combiner', 'transformer', 'switchgear', 'aux-transformer', 'svg', 'ems', 'grid']) assert.ok(types.includes(t), t);
  assert.throws(() => catalog('nope'), /Known types/);
});

test('deckShell escapes data safely', () => {
  const html = deckShell({ data: { layout: { name: '</script><b>' }, deck: { slides: [] } }, runtimeSrc: 'x.js' });
  assert.ok(!html.includes('</script><b>'));
  assert.equal(JSON.parse(scriptJSON({ a: '</script> ' })).a, '</script> ');
});

test('tool definitions are valid for OpenAI, Claude and MCP', () => {
  const names = new Set();
  for (const t of anthropicTools()) {
    assert.match(t.name, /^[a-zA-Z0-9_-]{1,64}$/);
    assert.ok(!names.has(t.name));
    names.add(t.name);
    assert.equal(t.input_schema.type, 'object');
    assert.ok(t.description.length > 20 && t.description.length < 1024);
  }
  assert.equal(openAITools()[0].type, 'function');
  assert.equal(mcpTools()[0].inputSchema.type, 'object');
});

test('toolbox: plain text to lecture', { skip: !hasRuntime && 'run npm run build first' }, () => {
  const tb = createToolbox({ outDir: tmp });
  const r = tb.run('pgl_build_lecture', { text: '20 MW / 40 MWh, 110 kV, SVG 5 Mvar', author: 'Test', file: 'l.html' });
  assert.equal(r.check.ok, true);
  assert.deepEqual(r.deck_issues, []);
  assert.ok(fs.statSync(r.file).size > 500000);
  const html = fs.readFileSync(r.file, 'utf8');
  assert.match(html, /id="pgl-data"/);
  assert.match(html, /PowerGridDeck/);
  // custom path: design → deck → edit → export
  const d = tb.run('pgl_design_storage_station', { powerMW: 50, energyMWh: 100, gridKV: 138 });
  const deck = tb.run('pgl_default_deck', { layout_id: d.layout_id }).deck;
  deck.slides = deck.slides.slice(0, 3);
  deck.slides[1].title = 'Resumen';
  const e = tb.run('pgl_export_html', { layout_id: d.layout_id, deck, file: 'custom.html' });
  assert.equal(e.slides, 3);
  // a file name with folders stays in outDir
  const v = tb.run('pgl_export_html', { layout_id: d.layout_id, format: 'viewer', file: '../../x.html', mode: 'cdn' });
  assert.equal(path.dirname(v.file), tmp);
  // reading back an exported html
  const c = tb.run('pgl_check_layout', { layout_path: e.file });
  assert.equal(c.ok, true);
  assert.throws(() => tb.run('pgl_get_layout', { layout_id: 'L99' }), /Unknown layout_id/);
});

test('MCP handler', async () => {
  const h = createMcpHandler({ outDir: tmp });
  const init = await h({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.equal(await h({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  const list = await h({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.ok(list.result.tools.some((t) => t.name === 'pgl_build_lecture'));
  const call = await h({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'pgl_design_storage_station', arguments: { powerMW: 10 } } });
  assert.equal(call.result.isError, false);
  assert.equal(JSON.parse(call.result.content[0].text).check.ok, true);
  const bad = await h({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'pgl_design_storage_station', arguments: {} } });
  assert.equal(bad.result.isError, true);
  const res = await h({ jsonrpc: '2.0', id: 5, method: 'resources/read', params: { uri: 'pgl://catalog' } });
  assert.match(res.result.contents[0].text, /battery-container/);
  const nf = await h({ jsonrpc: '2.0', id: 6, method: 'nope' });
  assert.equal(nf.error.code, -32601);
});

test('MCP server over stdio', async () => {
  const p = spawn(process.execPath, [path.join(ROOT, 'bin/power-grid-mcp.js')], { env: { ...process.env, PGL_OUT: tmp } });
  const lines = [];
  let buf = '';
  p.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { lines.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); }
  });
  p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } }) + '\n');
  p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) + '\n');
  const t0 = Date.now();
  while (lines.length < 2 && Date.now() - t0 < 10000) await new Promise((r) => setTimeout(r, 50));
  p.kill();
  assert.equal(lines[0].result.serverInfo.name, 'power-grid-library');
  assert.ok(lines[1].result.tools.length >= 10);
});

test('CLI', { skip: !hasRuntime && 'run npm run build first' }, () => {
  const out = execFileSync(process.execPath, [path.join(ROOT, 'bin/power-grid.js'), 'lecture', '10 MW / 20 MWh at 34.5 kV', '-o', path.join(tmp, 'cli.html')], { encoding: 'utf8' });
  const r = JSON.parse(out);
  assert.equal(r.check.ok, true);
  assert.ok(fs.existsSync(r.file));
  const help = execFileSync(process.execPath, [path.join(ROOT, 'bin/power-grid.js'), 'help'], { encoding: 'utf8' });
  assert.match(help, /power-grid lecture/);
});
