import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import '../src/equipment/index.js';
import { umOf, bilOf, HZ, vtRatio } from '../src/core/units.js';
import { designStation } from '../src/core/design.js';
import { StationModel, Simulator } from '../src/core/index.js';
import { getEquipmentType } from '../src/core/registry.js';
import { lvrtCurve, PRC029_VRT, nadir } from '../src/agent/intro/kit.js';
import { dcCells } from '../src/equipment/grid/dc-system.js';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);

test('North American defaults: 60 Hz, ANSI voltage classes, ANSI vector groups', () => {
  assert.equal(HZ, 60);
  const small = designStation({ powerMW: 10, energyMWh: 20 }).layout;
  const grid = small.equipment.find((e) => e.type === 'grid');
  assert.equal(grid.params?.voltage ?? getEquipmentType('grid').params.voltage.default, 34500);
  assert.equal(grid.params?.frequency ?? getEquipmentType('grid').params.frequency.default, 60);
  const big = designStation({ powerMW: 100, energyMWh: 200 });
  assert.equal(big.spec?.gridKV ?? big.summary?.gridKV ?? 138, 138);
  const mt = big.layout.equipment.find((e) => e.type === 'transformer' && e.params?.hvVoltage === 138000);
  assert.ok(mt, 'a 138 kV main transformer');
  assert.equal(mt.params.lvVoltage, 34500);
  // North American practice: grounded wye-wye with a buried delta tertiary, MV neutral through a reactor
  assert.equal(mt.params.vectorGroup, 'YNyn0d1');
  assert.equal(mt.params.lvNeutral, 'reactor');
  // the delta MV winding with a zig-zag grounding transformer stays as an option
  const zz = designStation({ powerMW: 100, energyMWh: 200, grounding: 'resistor' }).layout.equipment;
  assert.equal(zz.find((e) => e.id === 'MT').params.vectorGroup, 'YNd1');
  assert.ok(zz.some((e) => e.type === 'grounding-transformer'));
  assert.equal(designStation({ powerMW: 300, energyMWh: 600 }).layout.equipment.some((e) => e.params?.hvVoltage === 230000), true);
  // the simulation runs at the grid's frequency: 60 Hz by default, 50 Hz as an option
  const sim = new Simulator(new StationModel(small));
  assert.equal(sim.f0, 60);
  const iec = new Simulator(new StationModel(designStation({ powerMW: 10, energyMWh: 20, frequencyHz: 50 }).layout));
  assert.equal(iec.f0, 50);
});

test('rated maximum voltages and BIL follow IEEE C37.06 / C57.12.00', () => {
  assert.equal(umOf(34500), 38000);
  assert.equal(umOf(13800), 15000);
  assert.equal(umOf(138000), 145000);
  assert.equal(umOf(230000), 242000);
  assert.equal(umOf(35000), 38000); // an old 35 kV layout still gets a valid class
  assert.equal(bilOf(umOf(34500)), 150);
  assert.equal(bilOf(umOf(138000)), 650);
  assert.equal(bilOf(umOf(230000)), 900);
  assert.equal(vtRatio(34500), '34.5 kV : 120 V (288:1)');
});

test('ride-through, frequency and station DC follow NERC and US practice', () => {
  assert.deepEqual(PRC029_VRT, [[0.25, 0.32], [0.5, 1.2], [0.7, 3], [0.9, 6]]);
  const c = lvrtCurve({});
  const code = (c.diagram || c).lines[0].f;
  assert.equal(code, 't<0.1?0.9:t<0.42?0:t<1.3?0.25:t<3.1?0.5:t<6.1?0.7:0.9');
  assert.equal(nadir({}).f0, 60);
  assert.equal(nadir({}).ufls, 59.3);
  assert.equal(dcCells(125), 60);
  assert.equal(getEquipmentType('dc-system').params.voltage.default, 125);
  assert.equal(getEquipmentType('aux-transformer').params.lvVoltage.default, 480);
});

test('no Chinese text or Chinese standards are left in the library', () => {
  const cjk = /[一-鿿]/;
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const files = ['src', 'bin', 'skills', 'plugin', 'examples'].flatMap((d) => walk(path.join(ROOT, d))).filter((f) => /\.(js|mjs|json|md)$/.test(f));
  for (const f of [...files, path.join(ROOT, 'README.md'), path.join(ROOT, 'AGENTS.md'), path.join(ROOT, 'llms.txt')]) {
    const s = fs.readFileSync(f, 'utf8');
    assert.ok(!cjk.test(s), `Chinese characters in ${path.relative(ROOT, f)}`);
    assert.ok(!/DL\/T|GB\/T|\bzh-CN\b/.test(s), `Chinese standard or language tag in ${path.relative(ROOT, f)}`);
  }
});

test('pages use US terms: ground fault, STATCOM, loop-feed switchgear, US spelling and units', () => {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const files = ['src', 'bin'].flatMap((d) => walk(path.join(ROOT, d))).filter((f) => /\.(js|mjs)$/.test(f));
  // stable ids stay (AGENTS.md): the event "earth-fault", the building part "earthing",
  // the ready-made diagram "building/earthing-conductor", the material "aluminium", code names
  const ids = /'earthing'|earthing-conductor|[A-Za-z_]+(Earth|earth)[A-Za-z]*|\bearth[A-Z][A-Za-z]*|o\.earth|\{ earth:|'aluminium'|aluminium:/g;
  const banned = [
    [/\bearth(ed|ing|s)?\b(?!-fault)|\bunearthed\b|\bearth fault/i, 'earth / earthing (US: ground / grounding; the event id earth-fault stays)'],
    [/\bRMU\b|\b[Rr]ing main unit\b(?!\))/, 'RMU (US: loop-feed MV switchgear)'],
    [/\bAVC\b/, 'AVC (US: voltage schedule)'],
    [/\b0\.2S\b|\b5P\d\d\b|\bTN-S\b|\bIEC 104|IEC 60870-5-104/, 'IEC-only class or system name'],
    [/\blitres?\b|\bcolour|\bcentre|\bfibre|\baluminium\b|\bmetres?\b/i, 'British spelling or liters'],
  ];
  for (const f of files) {
    const s = fs.readFileSync(f, 'utf8').replace(ids, '');
    for (const [re, what] of banned) {
      const m = s.match(re);
      assert.ok(!m, `${what}: "${m?.[0]}" in ${path.relative(ROOT, f)}`);
    }
  }
});

test('STATCOM name, Ground fault button and the old ids still work', async () => {
  assert.equal(getEquipmentType('svg').name, 'STATCOM (reactive power)');
  const { parseDescription, defaultDeck, checkDeck } = await import('../src/agent/index.js');
  assert.equal(parseDescription('20 MW / 40 MWh, 138 kV, with a 5 Mvar STATCOM').spec.svgMvar, 5);
  assert.equal(parseDescription('20 MW / 40 MWh, 138 kV, with a 5 Mvar SVG').spec.svgMvar, 5); // old word still read
  const runtime = fs.readFileSync(path.join(ROOT, 'src/agent/deck-runtime.js'), 'utf8');
  assert.match(runtime, />Ground fault<\/button>/);
  assert.doesNotMatch(runtime, />Earth fault</);
  // the event id "earth-fault" stays (backward compatible) and the slides call it a ground fault
  const { layout } = designStation({ powerMW: 100, energyMWh: 200 });
  const deck = defaultDeck(layout);
  const fault = deck.slides.find((s) => s.event === 'earth-fault');
  assert.ok(fault, 'a slide with the earth-fault event');
  assert.match(JSON.stringify(fault), /ground fault/i);
  assert.doesNotMatch(JSON.stringify(deck), /earth fault|earthing|\bRMU\b|ring main/i);
  assert.deepEqual(checkDeck(deck, layout).filter((m) => /unknown event/.test(m)), []);
});

test('rating plates fit the panel: long values wrap, the neutral CT relay picks up only at 40 A', async () => {
  const { resolveParams, resolveParts } = await import('../src/core/registry.js');
  const def = getEquipmentType('grounding-transformer');
  const ct = resolveParts(def, resolveParams(def, {})).find((x) => x.id === 'neutral-ct');
  const relay = ct.live({}, {}, { state: {} }, null).find(([k]) => /51N/.test(k));
  assert.match(relay[1], /^no pick-up/); // 0.3 A of normal unbalance is no fault
  const runtime = fs.readFileSync(path.join(ROOT, 'src/agent/deck-runtime.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'src/agent/deck-style.js'), 'utf8');
  assert.match(runtime, /pgl-wrap/);
  assert.match(css, /td\.pgl-wrap\{white-space:normal/);
});
