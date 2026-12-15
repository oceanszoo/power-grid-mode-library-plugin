import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as THREE from 'three';
import '../src/equipment/index.js';
import { listEquipmentTypes, getEquipmentType, resolveParams, resolveParts, parsePartRef, StationModel, Simulator, designStation, PART_GROUPS } from '../src/core/index.js';
import { Builder } from '../src/three/Builder.js';
import { buildPartModel } from '../src/three/parts.js';
import { splitImpedances } from '../src/equipment/grid/transformer.js';
import { runStationRules } from '../src/core/rules.js';
import { stationSingleLine } from '../src/diagrams/station.js';
import { defaultDeck, checkDeck, equipmentDeck, partsOfType } from '../src/agent/deck.js';
import { catalog, catalogMarkdown } from '../src/agent/catalog.js';
import { createToolbox, stationFor } from '../src/agent/tools.js';
import { RUNTIME_PATH } from '../src/agent/export.js';

// the browser part of the self-check is tested on its own (PGL_TEST_RENDER=1); keep the suite fast
if (!process.env.PGL_TEST_RENDER) process.env.PGL_RENDER_CHECK = '0';
// these tests build several files in a row; the permission gate has its own tests (permission.test.js)
process.env.PGL_PERMISSION_GATE = 'off';

// materials without textures (no canvas in Node)
const mats = { get: (m) => (m && typeof m === 'object' ? m : new THREE.MeshBasicMaterial({ name: String(m) })), text: () => new THREE.MeshBasicMaterial() };
const run = (sim, seconds, dt = 1 / 30) => { for (let t = 0; t < seconds; t += dt) sim.step(dt); return sim.summary; };
const okRow = (row) => Array.isArray(row) && row.length === 2 && row.every((v) => typeof v === 'string' && !/NaN|undefined|Infinity/.test(v));

test('every equipment type has sub-devices that build at all levels', () => {
  const variants = { transformer: [{ lvWindings: 1 }, { ratedMVA: 100, hvVoltage: 110000, lvVoltage: 35000, cooling: 'ONAF' }, { ratedMVA: 150, hvVoltage: 220000, lvVoltage: 35000, lvWindings: 2, vectorGroup: 'YNd11d11', uk: 0.12, splitFactor: 4 }, { splitFactor: 1 }, { ratedMVA: 100, hvVoltage: 138000, lvVoltage: 34500, lvWindings: 1, vectorGroup: 'YNyn0d1', uk: 0.12, lvNeutral: 'reactor' }, { ratedMVA: 40, hvVoltage: 69000, lvVoltage: 34500, lvWindings: 1, vectorGroup: 'YNyn0d1', uk: 0.1, lvNeutral: 'resistor' }], switchgear: [{ pt: false, aux: false, feeders: 1 }, { feeders: 12, incomers: 2 }], grid: [{ voltage: 220000 }], ems: [{ cabinets: 1 }, { cabinets: 5 }], 'battery-container': [{ racks: 4 }], gis: [{ outlet: 'cable' }, { busbars: 'double', transformerBays: 2, lineBays: 2 }, { voltage: 220000, busbars: 'double' }, { voltage: 500000, outlet: 'cable' }], building: [{ use: 'gis-hall' }, { use: 'control-room', crane: true }, { length: 3, width: 3, height: 2.8 }] };
  for (const def of listEquipmentTypes()) {
    for (const given of [{}, ...(variants[def.type] || [])]) {
      const p = resolveParams(def, given);
      const parts = resolveParts(def, p);
      assert.ok(parts.length >= 3, `${def.type} should have sub-devices`);
      for (const part of parts) {
        assert.match(part.id, /^[a-z0-9][a-z0-9-]*$/);
        assert.ok(PART_GROUPS.includes(part.group), `${def.type}:${part.id} group ${part.group}`);
        assert.ok(part.description.length > 30, `${def.type}:${part.id} needs a description`);
        assert.ok(part.copies.length >= 1);
        assert.equal(typeof part.build, 'function');
        for (const level of ['high', 'medium', 'low']) {
          const b = new Builder(mats, level);
          part.copies.forEach((c, i) => part.build(b, p, i));
          assert.ok(b.root.children.length > 0, `${def.type}:${part.id} draws nothing at ${level}`);
        }
        for (const c of part.copies) assert.ok(c.at.length === 3 && c.at.every(Number.isFinite));
      }
    }
  }
  // copies follow the parameters
  const bat = listEquipmentTypes().find((d) => d.type === 'battery-container');
  assert.equal(resolveParts(bat, resolveParams(bat, { racks: 4 })).find((x) => x.id === 'rack').copies.length, 4);
  const swg = listEquipmentTypes().find((d) => d.type === 'switchgear');
  const sp = resolveParts(swg, resolveParams(swg, { feeders: 3 }));
  assert.deepEqual(sp.find((x) => x.id === 'vcb').copies.map((c) => c.breaker), ['f1', 'f2', 'f3', 'aux', 'line']);
});

test('every sub-device has a rating plate, callouts and more live values', () => {
  const variants = { transformer: [{ ratedMVA: 100, hvVoltage: 110000, lvVoltage: 35000, cooling: 'ONAF' }], 'mv-skid': [{ pcsCount: 1 }, { pcsCount: 4, mvVoltage: 10000 }], 'dc-combiner': [{ inputs: 12 }], 'dc-system': [{ voltage: 110, chargerModules: 12 }], ems: [{ cabinets: 5 }] };
  let plates = 0;
  for (const def of listEquipmentTypes()) {
    for (const given of [{}, ...(variants[def.type] || [])]) {
      const p = resolveParams(def, given);
      for (const part of resolveParts(def, p)) {
        const ref = `${def.type}:${part.id}`;
        assert.equal(typeof part.specs, 'function', `${ref} needs a rating plate (specs)`);
        part.copies.forEach((c, i) => {
          const rows = part.specs(p, i);
          assert.ok(Array.isArray(rows) && rows.length >= 3, `${ref} rating plate needs 3 or more rows`);
          for (const r of rows) assert.ok(okRow(r), `${ref} spec ${JSON.stringify(r)}`);
          plates++;
        });
        // callouts: at least 3 named points at the high level, none at the low level is fine
        const b = new Builder(mats, 'high');
        part.build(b, p, 0);
        const marks = b.marks();
        assert.ok(marks.length >= 3, `${ref} needs 3 or more callouts, has ${marks.length}`);
        for (const m of marks) {
          assert.ok(typeof m.text === 'string' && m.text.length > 2, `${ref} callout text`);
          assert.ok(m.at.length === 3 && m.at.every(Number.isFinite), `${ref} callout "${m.text}" position`);
        }
        assert.equal(new Set(marks.map((m) => m.text)).size, marks.length, `${ref} callouts are unique`);
        // live values also work without a running station (library preview)
        const rows = part.live({ P: 0, Q: 0, energized: true, ports: {} }, p, null, null, 0);
        assert.ok(Array.isArray(rows), ref);
        for (const r of rows) assert.ok(okRow(r), `${ref} ${JSON.stringify(r)}`);
      }
    }
  }
  assert.ok(plates > 60);
  // quiet() hides the callouts of the parts inside a composite sub-device
  const b = new Builder(mats, 'high');
  b.quiet(() => b.mark('hidden', 0, 0, 0));
  b.mark('shown', 0, 1, 0);
  assert.deepEqual(b.marks().map((m) => m.text), ['shown']);
  // the catalog carries the rating plate
  const pcs = catalog('pcs');
  assert.ok(pcs.parts.every((x) => Array.isArray(x.specs) && x.specs.length >= 3));
});

test('part references', () => {
  assert.deepEqual(parsePartRef('P1:igbt'), { id: 'P1', part: 'igbt', index: null });
  assert.deepEqual(parsePartRef('BLK2/SK:transformer'), { id: 'BLK2/SK', part: 'transformer', index: null });
  assert.deepEqual(parsePartRef('SWG:vcb#3'), { id: 'SWG', part: 'vcb', index: 2 });
  assert.equal(parsePartRef('P1'), null);
  assert.equal(parsePartRef('P1:IGBT'), null);
  const m = new StationModel(designStation({ powerMW: 10, energyMWh: 20 }).layout);
  assert.equal(m.resolvePart('pcs:igbt').ref, 'P1:igbt');
  assert.equal(m.resolvePart('SWG:vcb#2').index, 1);
  assert.equal(m.resolvePart('SWG:vcb#99').index, null);
  assert.equal(m.resolvePart('P1:nope'), null);
  assert.equal(m.resolvePart('XX:igbt'), null);
});

test('sub-device live values work with a running simulation', () => {
  for (const spec of [{ powerMW: 10, energyMWh: 20, svgMvar: 2 }, { powerMW: 30, energyMWh: 60, gridKV: 110, svgMvar: 5 }, { powerMW: 5, energyMWh: 20, architecture: 'dc-coupled' }]) {
    const m = new StationModel(designStation(spec).layout);
    const sim = new Simulator(m, { mode: 'discharge', powerMW: spec.powerMW * 0.8 });
    run(sim, 3);
    const station = { sim, model: m };
    let n = 0;
    for (const e of m.equipment.values()) {
      for (const part of e.parts) {
        part.copies.forEach((c, i) => {
          const rows = part.live(e.state, e.params, e, station, i);
          assert.ok(Array.isArray(rows) && rows.length > 0, `${e.id}:${part.id}`);
          for (const r of rows) assert.ok(okRow(r), `${e.id}:${part.id} ${JSON.stringify(r)}`);
          n++;
        });
      }
    }
    assert.ok(n > 40);
  }
  // values follow the simulation: rack current and IGBT mode change with charge / discharge
  const m = new StationModel(designStation({ powerMW: 10, energyMWh: 20 }).layout);
  const sim = new Simulator(m, { mode: 'discharge', powerMW: 8 });
  run(sim, 3);
  const pcs = m.get('P1');
  const mode = () => pcs.part('igbt').live(pcs.state, pcs.params, pcs, { sim, model: m }, 0).find((r) => r[0] === 'Mode')[1];
  assert.match(mode(), /Inverter/);
  sim.setControl({ mode: 'charge' });
  run(sim, 3);
  assert.match(mode(), /Rectifier/);
});

test('buildPartModel gives one sub-device as a group', () => {
  const g = buildPartModel('pcs', 'igbt', {}, { materials: mats });
  assert.ok(g instanceof THREE.Group);
  const box = new THREE.Box3().setFromObject(g);
  assert.ok(box.max.y > 1 && box.min.y > -0.01);
  assert.equal(buildPartModel('pcs', 'nope', {}, { materials: mats }), null);
  assert.equal(buildPartModel('nope', 'igbt', {}, { materials: mats }), null);
});

test('decks: sub-device slides are checked', () => {
  const layout = designStation({ powerMW: 10, energyMWh: 20 }).layout;
  const deck = defaultDeck(layout);
  assert.deepEqual(checkDeck(deck, layout), []);
  assert.ok(deck.slides.some((s) => s.parts === 'exploded'));
  assert.ok(deck.slides.some((s) => s.focus === 'P1:igbt' && s.live === 'part'));
  const bad = { slides: [
    { title: 'a', focus: 'P1:nope' },
    { title: 'b', focus: 'overview', parts: 'inside' },
    { title: 'c', focus: 'P1', live: 'part' },
    { title: 'd', focus: 'P1', parts: 'exploded', onlyParts: ['igbt', 'x'] },
    { title: 'e', focus: 'P1:igbt', parts: 'sideways' },
    { title: 'f', focus: 'pcs:igbt', parts: 'exploded', onlyParts: ['igbt'] },
  ] };
  const issues = checkDeck(bad, layout);
  assert.equal(issues.length, 5, issues.join('\n'));
  assert.match(issues[0], /no sub-device "nope".*igbt/);
  assert.match(issues.join('\n'), /needs a focus on one piece of equipment/);
  assert.match(issues.join('\n'), /live "part" needs a sub-device focus/);
  assert.match(issues.join('\n'), /no sub-device "x"/);
  // MV power station deck
  const big = designStation({ powerMW: 40, energyMWh: 80, gridKV: 110 }).layout;
  assert.deepEqual(checkDeck(defaultDeck(big), big), []);
});

test('equipment lectures for every type', () => {
  for (const def of listEquipmentTypes()) {
    const d = stationFor(def.type);
    const deck = equipmentDeck(d.layout, d.focus);
    assert.deepEqual(checkDeck(deck, d.layout), [], def.type);
    const parts = partsOfType(def.type, d.layout.equipment.find((x) => x.id === d.focus).params);
    assert.ok(deck.slides.filter((s) => s.live === 'part').length === Math.min(8, parts.length), def.type);
  }
  const hv = stationFor('transformer', { ratedMVA: 50, hvVoltage: 110000, lvVoltage: 35000 });
  assert.equal(hv.layout.equipment.find((x) => x.id === hv.focus).params.hvVoltage, 110000);
  assert.throws(() => stationFor('nope'), /Unknown equipment type/);
});

test('catalog lists sub-devices', () => {
  const pcs = catalog('pcs');
  assert.deepEqual(pcs.parts.map((p) => p.id), ['dc-switch', 'dc-link', 'igbt', 'lcl-filter', 'ac-breaker', 'controller', 'cooling']);
  assert.equal(pcs.parts.find((p) => p.id === 'igbt').path, 3);
  assert.match(catalogMarkdown(), /Sub-devices .*`igbt`/);
});

test('tool pgl_equipment_lecture', { skip: !fs.existsSync(RUNTIME_PATH) && 'run npm run build first' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pgl-parts-'));
  const tb = createToolbox({ outDir: dir });
  const r = tb.run('pgl_equipment_lecture', { type: 'switchgear', params: { feeders: 3 }, author: 'Test' });
  assert.ok(fs.existsSync(r.file));
  assert.equal(r.check.ok, true);
  assert.deepEqual(r.deck_issues, []);
  assert.ok(r.parts.find((p) => p.id === 'vcb').count >= 4);
  assert.ok(tb.run('pgl_catalog', {}).every((t) => t.parts.length >= 3));
  const c = tb.run('pgl_check_deck', { layout_id: r.layout_id, deck: { slides: [{ title: 'x', focus: 'SWG:relay#2', live: 'part' }] } });
  assert.equal(c.ok, true);
});

test('split-winding transformers: impedances, each half loaded on its own, split main transformer', () => {
  const def = getEquipmentType('transformer');
  // equivalent star on the full rating: HV to one half uk(1 + Kf/4), between the halves Kf·uk
  const z = splitImpedances(resolveParams(def, { uk: 0.08, splitFactor: 3.5 }));
  assert.ok(Math.abs(z.half - 0.08 * 1.875) < 1e-12 && Math.abs(z.between - 0.28) < 1e-12 && Math.abs(z.x1 + z.x2 - z.half) < 1e-12);
  assert.ok(Math.abs(z.healthy - 1.75 / 1.875) < 1e-12, 'a fault on one half leaves 93 % on the other');
  assert.equal(splitImpedances(resolveParams(def, { lvWindings: 1 })).kf, 0);
  assert.ok(def.rated(resolveParams(def, {})).some(([k, v]) => k === 'Split windings' && /Kf 3.5/.test(v)));
  // a small station: two PCS on each double-split step-up transformer
  const small = designStation({ powerMW: 10, energyMWh: 20, gridKV: 110 }).layout;
  const m = new StationModel(small);
  const sim = new Simulator(m);
  sim.Ptarget = 0.8;
  run(sim, 5);
  const t1 = m.get('T1');
  assert.equal(t1.params.lvWindings, 2);
  const [h1, h2] = t1.state.halves;
  assert.ok(Math.abs(h1.loading - h2.loading) < 0.02 && Math.abs(t1.state.loading - h1.loading) < 0.02, 'balanced halves: same loading as the whole');
  const pcs = small.connections.find((c) => c.to === 'T1.lv2').from.split('.')[0];
  sim.setBreaker(pcs, 'ac', false);
  run(sim, 5);
  const [g1, g2] = t1.state.halves;
  assert.ok(g2.loading < 0.01 && g1.loading > 0.5, `one half carries the load: ${g1.loading} / ${g2.loading}`);
  assert.ok(Math.abs(t1.state.loading - g1.loading) < 1e-9, 'the loading of the transformer is the loading of its fuller half');
  assert.ok(okRow(def.live(t1.state, t1.params).find(([k]) => k === 'LV half 1 / half 2')));
  // a large station: the main transformer has a split MV winding, one switchgear and grounding transformer per half
  const big = designStation({ powerMW: 100, energyMWh: 200, gridKV: 220, svgMvar: 20, mainSplit: true });
  assert.equal(big.summary.mainSplit, true);
  const L = big.layout;
  const bm = new StationModel(L);
  assert.equal(bm.get('MT').params.lvWindings, 2);
  assert.equal(bm.get('MT').params.vectorGroup, 'YNd1d1');
  for (const [h, sw] of [['lv1', 'SWGA'], ['lv2', 'SWGB']]) assert.ok(L.connections.some((c) => c.from === `${sw}.line` && c.to === `MT.${h}`), `${sw} → MT.${h}`);
  for (const id of ['GTA', 'GTB', 'SRA', 'SRB']) assert.ok(L.equipment.some((e) => e.id === id), id);
  const bs = new Simulator(bm);
  bs.Ptarget = 0.8;
  run(bs, 5);
  assert.ok(Math.abs(bs.summary.P - 80) < 1, `${bs.summary.P} MW`);
  assert.ok(bm.get('MT').state.halves.every((x) => x.loading > 0.3 && x.loading < 1));
  const deck = defaultDeck(L);
  assert.ok(deck.slides.some((x) => x.focus === 'MT:lv-winding' && x.live === 'part'));
  assert.deepEqual(checkDeck(deck, L), []);
  assert.ok(designStation({ powerMW: 10, energyMWh: 20, gridKV: 110, mainSplit: true }).notes.some((n) => /split-winding/.test(n)));
});

test('GIS instead of an outdoor bay, and see-through buildings around indoor equipment', () => {
  const { layout, summary } = designStation({ powerMW: 20, energyMWh: 40, gridKV: 110, hvSwitchgear: 'gis' });
  const types = layout.equipment.map((e) => e.type);
  assert.ok(types.includes('gis') && !types.includes('hv-bay'), 'GIS replaces the outdoor bay');
  assert.equal(summary.hvSwitchgear, 'gis');
  const gis = layout.equipment.find((e) => e.type === 'gis');
  const rooms = layout.equipment.filter((e) => e.type === 'building');
  const m = new StationModel(layout);
  assert.deepEqual(rooms.map((r) => m.get(r.id).params.use).sort(), ['control-room', 'gis-hall', 'switch-room']);
  // every building stands around the equipment it is made for
  const inside = (room, id) => {
    const r = m.get(room.id).bounds();
    const b = m.get(id).bounds();
    return [0, 2].every((k) => b.min[k] >= r.min[k] - 0.05 && b.max[k] <= r.max[k] + 0.05);
  };
  const hall = rooms.find((r) => m.get(r.id).params.use === 'gis-hall');
  assert.ok(m.get(hall.id).bounds().max[1] > m.get(gis.id).bounds().max[1] - 0.05, 'the hall is higher than the GIS');
  const gb = m.get(gis.id).bounds();
  const hb = m.get(hall.id).bounds();
  assert.ok(gb.min[2] >= hb.min[2] - 0.05, 'the GIS starts inside the hall');
  const ctrl = rooms.find((r) => m.get(r.id).params.use === 'control-room');
  for (const t of ['ems', 'protection-panels', 'dc-system']) assert.ok(inside(ctrl, layout.equipment.find((e) => e.type === t).id), `${t} in the control room`);
  const sr = rooms.find((r) => m.get(r.id).params.use === 'switch-room');
  assert.ok(inside(sr, layout.equipment.find((e) => e.type === 'switchgear').id), 'switchgear in the switch room');
  // buildings have no ports and pass the station check; the GIS carries the power
  assert.ok(rooms.every((r) => m.get(r.id).ports.size === 0 && m.get(r.id).def.enclosure));
  const sim = new Simulator(m);
  sim.Ptarget = 0.8;
  const s = run(sim, 5);
  assert.ok(Math.abs(s.P - 16) < 0.5, `grid ${s.P} MW through the GIS`);
  assert.ok(sim.isBreakerClosed(gis.id, 'line'));
  // the GIS line breaker opens and the power stops
  sim.setBreaker(gis.id, 'line', false);
  run(sim, 2);
  assert.ok(Math.abs(sim.summary.P) < 0.2, `breaker open: ${sim.summary.P} MW`);
  // buildings can be left out; 220 kV GIS has one tube per phase
  const none = designStation({ powerMW: 20, energyMWh: 40, gridKV: 110, hvSwitchgear: 'gis', buildings: false }).layout;
  assert.ok(!none.equipment.some((e) => e.type === 'building'));
  const big = designStation({ powerMW: 100, energyMWh: 200, gridKV: 220, hvSwitchgear: 'gis' }).layout.equipment.find((e) => e.type === 'gis');
  assert.equal(resolveParams(getEquipmentType('gis'), big.params).nPh, 3);
  // ports and breakers follow the bays
  const p2 = resolveParams(getEquipmentType('gis'), { transformerBays: 2, lineBays: 2, busbars: 'double' });
  assert.deepEqual(p2.bays.map((b) => b.name), ['TX1', 'TX2', 'BC', 'PT1', 'PT2', 'LINE1', 'LINE2'].filter((n) => p2.bays.some((b) => b.name === n)));
  const def = getEquipmentType('gis');
  assert.deepEqual(def.breakers(p2), ['tx1', 'tx2', 'line1', 'line2']);
  assert.deepEqual(def.ports(p2).filter((x) => !x.optional).map((x) => x.id), ['tx1', 'line1']);
  // the deck of a GIS station shows the GIS and the inside of its breaker
  const deck = defaultDeck(layout);
  assert.ok(deck.slides.some((x) => x.focus === gis.id));
  assert.ok(deck.slides.some((x) => x.focus === `${gis.id}:breaker#1` && x.live === 'part'));
  assert.deepEqual(checkDeck(deck, layout), []);
});

test('switchyard bay, grounding, protection and DC system are designed and work', () => {
  const { layout } = designStation({ powerMW: 20, energyMWh: 40, gridKV: 138, svgMvar: 5, architecture: 'pcs-string', grounding: 'resistor' });
  const types = new Set(layout.equipment.map((e) => e.type));
  for (const t of ['hv-bay', 'grounding-transformer', 'protection-panels', 'dc-system']) assert.ok(types.has(t), `designed station has ${t}`);
  const mt = layout.equipment.find((e) => e.type === 'transformer' && e.params?.hvVoltage === 138000);
  assert.equal(mt?.params?.vectorGroup, 'YNd1');
  for (const gridKV of [34.5, 35, 13.8]) {
    const small = designStation({ powerMW: 5, energyMWh: 10, gridKV }).layout;
    assert.ok(!small.equipment.some((e) => e.type === 'hv-bay' || e.type === 'grounding-transformer' || e.params?.hvVoltage > 40500), `no HV bay, GT or main transformer on a ${gridKV} kV grid`);
  }
  const off = designStation({ powerMW: 20, gridKV: 138, hvBay: false, grounding: 'none', protection: false, dcSystem: false }).layout;
  assert.ok(!off.equipment.some((e) => ['hv-bay', 'grounding-transformer', 'protection-panels', 'dc-system'].includes(e.type)), 'extras can be turned off');

  const sim = new Simulator(new StationModel(layout));
  sim.Ptarget = 0.8;
  run(sim, 5);
  sim.triggerEarthFault({ tripAfter: 0 });
  const ef = sim.earthFault;
  assert.ok(ef && ef.gt && ef.current === 400, 'ground fault limited to 400 A by the resistor');
  run(sim, 0.2);
  assert.ok(ef.tripped, 'feeder relay trips');
  assert.equal(sim.isBreakerClosed(ef.id, ef.port), false);
  sim.clearEarthFault();
  assert.equal(sim.earthFault, null);
  assert.equal(sim.isBreakerClosed(ef.id, ef.port), true, 'the breaker closes again');

  const deck = defaultDeck(layout);
  assert.ok(deck.slides.some((s) => s.event === 'earth-fault'), 'the lecture has a ground-fault slide');
  assert.deepEqual(checkDeck(deck, layout), []);
  const bad = { ...deck, slides: [{ title: 'x', event: 'earth-fault' }] };
  assert.ok(checkDeck(bad, off).some((m) => /ground/i.test(m)), 'ground-fault needs a grounded MV neutral');
});

test('US default: the main transformer MV neutral is grounded through a reactor, and a ground fault works', () => {
  const { layout, spec } = designStation({ powerMW: 20, energyMWh: 40, gridKV: 138, architecture: 'pcs-string' });
  assert.equal(spec.grounding, 'neutral');
  assert.ok(!layout.equipment.some((e) => e.type === 'grounding-transformer'), 'no zig-zag grounding transformer');
  assert.ok(!layout.equipment.find((e) => e.type === 'switchgear').params?.gnd, 'no grounding panel on the switchgear');
  const mt = layout.equipment.find((e) => e.id === 'MT');
  assert.equal(mt.params.vectorGroup, 'YNyn0d1');
  assert.equal(mt.params.lvNeutral, 'reactor');
  const model = new StationModel(layout);
  assert.deepEqual(model.mvNeutrals().map((e) => e.id), ['MT']);
  const n = model.get('MT').electrical.mvNeutral;
  assert.ok(n.effective && Math.abs(n.x0x1 - 2.5) < 1e-9, 'sized to stay effectively grounded');
  assert.ok(n.ohms > 0.3 && n.ohms < 6, `reactor in the usual 0.5–3.5 Ω range (${n.ohms.toFixed(2)} Ω)`);
  assert.ok(Math.abs(n.If / n.I3 - 2 / 3) < 1e-9, 'ground-fault current is 2/3 of the three-phase current');
  assert.ok(n.factor > 1.15 && n.factor < 1.39, 'healthy phases below 1.39 pu');
  const parts = model.get('MT').parts.map((x) => x.id);
  assert.ok(parts.includes('mv-neutral') && parts.includes('neutral-device'));
  const g2 = runStationRules(model).find((r) => r.id === 'G2');
  assert.equal(g2.status, 'pass');
  assert.ok(g2.details.some((d) => /MT \(YNyn0d1\): MV neutral grounded through a [\d.]+ Ω reactor.*effectively grounded/.test(d)), g2.details.join(' | '));

  const sim = new Simulator(model);
  sim.Ptarget = 0.8;
  run(sim, 5);
  assert.ok(sim.triggerEarthFault({ tripAfter: 1000 }));
  const ef = sim.earthFault;
  assert.equal(ef.gt, 'MT');
  assert.equal(ef.id, 'SWG');
  assert.ok(Math.abs(ef.current - n.If) < 1e-6);
  run(sim, 0.2);
  assert.ok(sim.alarms.some((a) => /neutral reactor of MT/.test(a.message)), 'the alarm names the neutral reactor');
  const live = model.get('MT').parts.find((x) => x.id === 'mv-neutral').live(model.get('MT').state, model.get('MT').params, model.get('MT'), { sim });
  assert.match(live[0][1], /A \(ground fault\)/);
  ef.tripAfter = 0;
  run(sim, 0.2);
  assert.ok(ef.tripped, 'feeder relay trips');
  sim.clearEarthFault();
  assert.equal(sim.isBreakerClosed(ef.id, ef.port), true);

  const deck = defaultDeck(layout);
  assert.ok(deck.slides.some((s) => s.focus === 'MT:mv-neutral' && s.event === 'earth-fault'), 'the lecture shows a ground fault at the reactor');
  assert.deepEqual(checkDeck(deck, layout), []);

  // the one-line diagram shows the reactor under the main transformer
  const sl = stationSingleLine(layout);
  const x0 = sl.nodes.find((x) => x.id === 'MT.X0');
  assert.equal(x0?.symbol, 'reactor');
  assert.equal(x0.ref, 'MT:mv-neutral');
  assert.ok(sl.links.some((l) => l.from === 'MT' && l.to === 'MT.X0'));

  // a resistor at X0 limits the fault to 400 A but is not effectively grounded
  const r = new StationModel({ ...layout, equipment: layout.equipment.map((e) => (e.id === 'MT' ? { ...e, params: { ...e.params, lvNeutral: 'resistor' } } : e)) }).get('MT').electrical.mvNeutral;
  assert.ok(Math.abs(r.If - 400) < 2 && !r.effective && r.factor > 1.6);
  // a split main transformer keeps a zig-zag grounding transformer on each section
  const big = designStation({ powerMW: 300, energyMWh: 1200, mainSplit: true });
  assert.equal(big.spec.grounding, 'resistor');
  assert.ok(big.layout.equipment.filter((e) => e.type === 'grounding-transformer').length >= 2);
});
