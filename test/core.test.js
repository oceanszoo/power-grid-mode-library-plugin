import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../src/equipment/index.js';
import { evaluate, interpolate, expandLayout, StationModel, Simulator, checkLink, normalizePort, defineEquipment, getEquipmentType, removeEquipmentType } from '../src/core/index.js';

const load = (f) => JSON.parse(fs.readFileSync(new URL('../examples/layouts/' + f, import.meta.url), 'utf8'));
const run = (sim, seconds, dt = 1 / 30) => { for (let t = 0; t < seconds; t += dt) sim.step(dt); return sim.summary; };

test('expressions', () => {
  assert.equal(evaluate('1 + 2 * 3'), 7);
  assert.equal(evaluate('ceil(i / 2)', { i: 3 }), 2);
  assert.equal(evaluate('i <= 2 ? 10 : 20', { i: 3 }), 20);
  assert.equal(interpolate('B${i}', { i: 4 }), 'B4');
  assert.equal(interpolate('${i * 2.5}', { i: 2 }), 5);
  assert.equal(interpolate('T${pad(i, 3)}', { i: 7 }), 'T007');
  assert.throws(() => evaluate('process.exit()'));
  assert.throws(() => evaluate('x', {}));
});

test('layout templates, repeat and scoped ids', () => {
  const l = expandLayout({
    templates: { blk: { equipment: [{ id: 'B', type: 'battery-container', at: [0, 0, 0] }, { id: 'P', type: 'pcs', at: [5, 0, 0] }], connections: [{ from: 'B.dc', to: 'P.dc' }, { from: 'P.ac', to: '/T.lv' }] } },
    equipment: [{ id: 'K', use: 'blk', at: [10, 0, 0], repeat: { count: 3, step: [0, 0, 6] } }, { id: 'T', type: 'transformer', params: { lvWindings: 1 } }],
    connections: [{ from: 'K${i}/P.data', to: 'X.net', repeat: { i: [1, 2] } }],
  });
  assert.equal(l.problems.length, 0);
  assert.deepEqual(l.equipment.map((e) => e.id), ['K1/B', 'K1/P', 'K2/B', 'K2/P', 'K3/B', 'K3/P', 'T']);
  assert.deepEqual(l.equipment[2].at, [10, 0, 6]);
  assert.equal(l.connections[0].from.id, 'K1/B');
  assert.equal(l.connections[1].to.id, 'T');
  assert.equal(l.connections.length, 8);
});

test('port rules: kinds, voltages and DC windows', () => {
  const dc = normalizePort({ id: 'dc', kind: 'dc', voltage: 1331, range: [1165, 1498] });
  const ac = normalizePort({ id: 'ac', kind: 'ac', voltage: 690 });
  const mv = normalizePort({ id: 'hv', kind: 'ac', voltage: 35000 });
  const pcs = normalizePort({ id: 'dc', kind: 'dc', voltage: 1250, range: [1000, 1500] });
  const low = normalizePort({ id: 'dc', kind: 'dc', voltage: 800, range: [600, 950] });
  assert.equal(checkLink(dc, ac)[0].code, 'kind-mismatch');
  assert.equal(checkLink(ac, mv)[0].code, 'voltage-mismatch');
  assert.equal(checkLink(dc, pcs).length, 0);
  assert.equal(checkLink(dc, low)[0].code, 'dc-window');
});

test('the lecture station is valid and runs', () => {
  const m = new StationModel(load('lecture-10mw-20mwh.json'));
  const errors = m.validate().filter((i) => i.level !== 'info');
  assert.deepEqual(errors, []);
  assert.equal(m.ratings().powerMW, 10);
  const sim = new Simulator(m, { mode: 'discharge', powerMW: 8 });
  const s = run(sim, 20);
  assert.ok(Math.abs(s.P - 8) < 0.05, 'POI follows the 8 MW target, got ' + s.P);
  assert.ok(Math.abs(s.Q) < 0.05, 'unity power factor at POI');
  // energy balance: DC power = POI power + losses
  const dc = m.byRole('storage').reduce((a, b) => a + b.state.Pdc, 0);
  assert.ok(Math.abs(dc - (s.P + s.losses.total)) < 0.01, `balance ${dc} vs ${s.P + s.losses.total}`);
  sim.setControl({ mode: 'charge' });
  const c = run(sim, 20);
  assert.ok(c.P < -7.9, 'charging imports power');
  assert.ok(m.byRole('storage').every((b) => b.state.Pdc < 0), 'all batteries charge');
});

test('opening a feeder breaker stops the PCS behind it', () => {
  const m = new StationModel(load('lecture-10mw-20mwh.json'));
  const sim = new Simulator(m, { mode: 'discharge', powerMW: 10 });
  run(sim, 10);
  sim.setBreaker('SWG', 'f1', false);
  const s = run(sim, 10);
  assert.equal(m.get('P1').state.energized, false);
  assert.equal(m.get('P1').state.P, 0);
  assert.ok(s.P < 5.2 && s.P > 4.5, 'only half the station can export: ' + s.P);
});

test('state of charge limits stop the discharge', () => {
  const m = new StationModel(load('lecture-10mw-20mwh.json'));
  const sim = new Simulator(m, { mode: 'discharge', powerMW: 10, speed: 3600 });
  sim.setSOC(0.1);
  run(sim, 40, 0.05);
  for (const b of m.byRole('storage')) assert.ok(b.state.soc >= 0.049 && b.state.soc < 0.08, 'soc ' + b.state.soc);
  assert.ok(sim.summary.P < 0.2);
});

test('validation finds wiring mistakes', () => {
  const m = new StationModel({
    equipment: [
      { id: 'B1', type: 'battery-container' },
      { id: 'T1', type: 'transformer' },
      { id: 'P1', type: 'pcs' },
      { id: 'G', type: 'grid' },
    ],
    connections: [
      { from: 'B1.dc', to: 'T1.lv1' },
      { from: 'P1.ac', to: 'G.line' },
      { from: 'P1.zz', to: 'B1.dc' },
      { from: 'X.dc', to: 'B1.dc' },
    ],
  });
  const codes = m.validate().map((i) => i.code);
  for (const c of ['kind-mismatch', 'voltage-mismatch', 'unknown-port', 'unknown-equipment', 'no-battery', 'battery-unconnected']) assert.ok(codes.includes(c), 'missing ' + c);
});

test('custom equipment types plug in', () => {
  defineEquipment({
    type: 'test-flywheel',
    name: 'Flywheel',
    role: 'storage',
    size: [2, 2, 2],
    ports: () => [{ id: 'dc', kind: 'dc', voltage: 1200, range: [1000, 1400] }],
    electrical: () => ({ energyMWh: 0.5, pMaxMW: 2, vNom: 1200, cellsSeries: 1, ocv: (soc) => 1100 + 200 * soc, rOhm: 0.01 }),
    build: { low: (ctx) => ctx.box(2, 2, 2, 'steel', 0, 1, 0) },
  });
  assert.ok(getEquipmentType('test-flywheel'));
  const m = new StationModel({
    equipment: [{ id: 'F', type: 'test-flywheel' }, { id: 'P', type: 'pcs', params: { pMaxMW: 2, ratedMVA: 2.2 } }, { id: 'T', type: 'transformer', params: { lvWindings: 1, ratedMVA: 2.5 } }, { id: 'G', type: 'grid' }],
    connections: [{ from: 'F.dc', to: 'P.dc' }, { from: 'P.ac', to: 'T.lv' }, { from: 'T.hv', to: 'G.line' }],
  });
  assert.equal(m.validate().filter((i) => i.level === 'error').length, 0);
  const sim = new Simulator(m, { mode: 'discharge', powerMW: 1.5 });
  const s = run(sim, 10);
  assert.ok(Math.abs(s.P - 1.5) < 0.05);
  removeEquipmentType('test-flywheel');
});

test('all example layouts load without errors', () => {
  const dir = new URL('../examples/layouts/', import.meta.url);
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json')) continue;
    const m = new StationModel(load(f));
    const errs = m.validate().filter((i) => i.level === 'error');
    assert.deepEqual(errs, [], f);
    const sim = new Simulator(m, { mode: 'discharge' });
    const s = run(sim, 10);
    assert.ok(s.P > 0, f + ' exports power');
  }
});
