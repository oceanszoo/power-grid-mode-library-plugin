/**
 * The diagram library: ready-made diagrams, like the equipment library holds
 * ready-made equipment. An agent picks one by name and the library fills in the
 * numbers: from a unit of the lecture's station, from parameters it is given, or
 * from the equipment type's defaults.
 *
 *   { "use": "transformer/losses", "of": "MT" }     a main parameter of a unit
 *   { "use": "pcs:igbt" }                           a sub-device's key parameter
 *   { "use": "station/pq" }                         a topic of the whole station
 *
 * Equipment diagrams come from the equipment intro content (src/agent/intro/):
 * one per main parameter ("<type>/<name>") and one per sub-device
 * ("<type>:<part>", the same name a slide uses to focus it). Topic diagrams
 * ("station/…", "grid/…", "ems/…", "protection/…") are defined below.
 * Every ready-made diagram resolves to a plain diagram of one of the kinds,
 * so the engine, the checks (F1–F3) and the browser check (R3) are the same.
 */
import '../equipment/index.js';
import { getEquipmentType, resolveParams } from '../core/registry.js';
import { StationModel } from '../core/model.js';
import { STORAGE_INTRO } from '../agent/intro/storage.js';
import { GRID_INTRO } from '../agent/intro/grid.js';
import { fitRange } from '../agent/intro/kit.js';
import { stationRatings } from './station.js';

const INTRO = { ...STORAGE_INTRO, ...GRID_INTRO };
let index = null; // built on first use: Map name → entry
const toModel = (m) => (m == null ? null : m instanceof StationModel ? m : new StationModel(m));
const clone = (o) => JSON.parse(JSON.stringify(o));

/** Stable names of the main parameters ("<type>/<name>"); decks and pages refer to them. */
export const MAIN_NAMES = Object.freeze({
  'battery-container': { 'Energy and C-rate': 'energy', 'State of charge (SOC) window': 'soc-window' },
  'dc-combiner': { 'Busbar rated current': 'busbar-current', 'Voltage match before connecting': 'voltage-match' },
  pcs: { 'Apparent power S': 'pq', Efficiency: 'efficiency', 'DC voltage window': 'dc-window' },
  'mv-skid': { 'Rating of the skid': 'rating', 'Efficiency PCS + transformer': 'efficiency' },
  transformer: { 'Rated power and load': 'load', 'Short-circuit impedance uk': 'uk', Losses: 'losses' },
  switchgear: { 'Busbar rated current': 'busbar-current', 'Short-circuit rating': 'short-circuit' },
  'hv-bay': { 'Breaking current': 'breaking-current', 'Rated current and CT ratio': 'ct-ratio' },
  gis: { 'Space against an outdoor bay': 'footprint', 'Breaking current': 'breaking-current', 'SF6 gas density': 'gas-density' },
  grid: { 'Grid strength (short-circuit power)': 'strength', 'Connection voltage': 'voltage' },
  svg: { 'Reactive power rating': 'rating', 'Voltage control slope': 'slope' },
  'aux-transformer': { 'Rating against auxiliary load': 'rating', Impedance: 'impedance' },
  'grounding-transformer': { 'Ground-fault current': 'fault-current', 'Rating time': 'rating-time' },
  'protection-panels': { 'Fault clearing time': 'clearing-time', 'Breaker failure backup': 'breaker-failure' },
  'dc-system': { 'Battery capacity': 'capacity', 'End-of-discharge voltage': 'end-voltage' },
  ems: { 'Response time': 'response-time', 'Frequency droop': 'droop' },
  building: { 'Room temperature and current rating': 'temperature', 'Grounding conductor size': 'earthing-conductor' },
});
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Fields a "use" diagram may have next to "use". */
export const USE_FIELDS = Object.freeze({
  use: 'The name of a ready-made diagram (pgl_diagram_library lists them), e.g. "transformer/losses", "pcs:igbt", "station/pq".',
  of: 'Lectures: the unit of the station whose numbers it shows, e.g. "MT" (default: the first unit of that type).',
  params: 'Parameters of the equipment when there is no station (a page), e.g. { "ratedMVA": 50 }; in a lecture they change the unit\'s own.',
  id: 'Name for "set:" and "mark:" (default: the last part of "use", e.g. "losses").',
  title: 'Another title.',
  note: 'Another note under the diagram (default: the rule of thumb).',
  h: 'Height in px.',
  value: 'Where the slider starts.',
  follow: 'Lectures: the slider follows a live value of the station (P, soc, load …).',
  drive: 'Lectures: the slider sets the station\'s power or state of charge (slider 0…100).',
});

/* ---------- topics: diagrams about the whole station and the grid ---------- */

const TOPICS = new Map();
/**
 * Adds a topic diagram to the library.
 * @param {{ id: string, name: string, topic: string, description: string, station?: 'needs'|'uses', build: (ctx: { station: StationModel|null, ratings: object|null, unit: (type: string) => string|null }) => object }} t
 */
export function defineTopicDiagram(t) {
  if (!t || !/^[a-z]+\/[a-z0-9-]+$/.test(t.id || '')) throw new Error(`defineTopicDiagram: "id" must look like "grid/frequency-dip" (got ${JSON.stringify(t?.id)})`);
  if (!t.name || !t.description || typeof t.build !== 'function') throw new Error(`defineTopicDiagram(${t.id}): name, description and build(ctx) are required`);
  TOPICS.set(t.id, Object.freeze({ station: 'uses', ...t }));
  index = null;
  return t;
}

defineTopicDiagram({
  id: 'station/single-line',
  topic: 'station',
  name: 'The station on one line',
  description: 'The single-line diagram of the lecture\'s own station: grid at the top, batteries at the bottom, wires colored by voltage level. Its breakers open and close the breakers of the 3D model; a click on a unit flies the model to it.',
  station: 'needs',
  build: () => ({ kind: 'single-line', title: 'The station on one line', from: 'station', note: 'Gray lines carry no voltage. Squares are breakers: click one to switch it.' }),
});

defineTopicDiagram({
  id: 'station/pq',
  topic: 'station',
  name: 'What the station can give: P and Q',
  description: 'The P-Q capability circle of all the station\'s inverters together, with the reactive power left at the slider\'s active power and, in a lecture, the live operating point.',
  build: ({ ratings }) => {
    const S = ratings ? ratings.S : 2.75;
    const P = ratings ? ratings.P : 2.5;
    const step = S > 20 ? 0.5 : S > 5 ? 0.1 : 0.05;
    return {
      kind: 'pq', title: ratings ? 'What the station can give: P and Q' : 'What one PCS can give: P and Q',
      S: ratings ? 'station' : S, Pmax: ratings ? 'station' : P, live: !!ratings,
      x: { label: 'Active power P', unit: 'MW', min: -+P.toFixed(2), max: +P.toFixed(2), step, value: +(P * 0.8).toFixed(2), d: 2 },
      readouts: [{ l: 'Reactive power left', k: 'Qleft', d: 2, u: 'Mvar' }, ...(ratings ? [{ l: 'Q now', live: 'Q', d: 2, u: 'Mvar' }] : [])],
    };
  },
});

defineTopicDiagram({
  id: 'station/power',
  topic: 'station',
  name: 'Power at the grid, live',
  description: 'A live trend of the power the station gives to the grid (+) or takes from it (−), with the EMS target. Changes as soon as the mode or the power changes.',
  station: 'needs',
  build: () => ({ kind: 'trend', title: 'Power at the grid and the EMS target (live)', series: ['P', 'target'], span: 60 }),
});

defineTopicDiagram({
  id: 'station/duration',
  topic: 'station',
  name: 'Power and how long it lasts',
  description: 'How long a full battery lasts at each power, with a slider that sets the station\'s power and the live power and state of charge under it: drag it and the station follows.',
  station: 'needs',
  build: ({ ratings }) => {
    const hours = ratings && ratings.P > 0 && ratings.E > 0 ? ratings.E / ratings.P : 2;
    const use = +(hours * 0.9).toFixed(3);
    return {
      kind: 'curve', title: 'Power you ask for, and how long a full battery lasts', drive: 'power',
      x: { label: 'Power', unit: '% of rated', min: 5, max: 100, step: 5, value: 50, d: 0 },
      y: { label: 'Hours from full to empty', unit: 'h', min: 0 },
      lines: [{ id: 'h', f: `${use}*100/t`, label: 'hours at this power', color: 'data' }],
      readouts: [{ l: 'Hours at this power', f: `${use}*100/x`, d: 1, u: 'h' }, { l: 'Power at the grid now', live: 'P', d: 2, u: 'MW' }, { l: 'State of charge', live: 'soc', d: 1, u: '%' }],
      note: 'About 90 % of the energy is usable (state of charge window). Drag the slider: the station follows.',
    };
  },
});

defineTopicDiagram({
  id: 'station/losses',
  topic: 'station',
  name: 'Where the losses go',
  description: 'The station\'s losses against power (no-load losses of the transformers and auxiliaries, plus losses that grow with the square of the current); the slider sets the station\'s power in a lecture.',
  build: ({ ratings }) => {
    const P = ratings ? ratings.P : 10;
    const fixed = +(P * 4).toFixed(1);
    const var100 = +(P * 26).toFixed(1);
    return {
      kind: 'curve', title: 'Station losses against power', ...(ratings ? { drive: 'power' } : {}),
      x: { label: 'Power', unit: '% of rated', min: 0, max: 100, step: 5, value: 60, d: 0 },
      y: { label: 'Losses', unit: 'kW', min: 0 },
      lines: [{ id: 'total', f: `${fixed}+${var100}*(t/100)**2`, label: 'all losses', color: 'dc' }, { id: 'fixed', f: `${fixed}`, label: 'no-load and auxiliaries', color: 'mute', dash: true }],
      readouts: [{ l: 'Losses at this power', f: `${fixed}+${var100}*(x/100)**2`, d: 0, u: 'kW' }, { l: 'Efficiency', f: `x>0?100*${P * 1000}*x/100/(${P * 1000}*x/100+${fixed}+${var100}*(x/100)**2):0`, d: 2, u: '%' }],
      note: 'Typical shares (model): about 0.4 % of rated power at no load, 2.6 % more at full power.',
    };
  },
});

defineTopicDiagram({
  id: 'grid/frequency-dip',
  topic: 'grid',
  name: 'When a power plant trips',
  description: 'The grid frequency after the loss of a power plant (swing equation with a governor), with and without storage that answers after the slider\'s delay: the nadir, the load-shedding limit, what fast storage gains.',
  build: () => ({
    kind: 'nadir', title: 'Frequency after an 8 % loss of generation', f0: 60, dP: 0.08, H: 3, D: 1, R: 0.05, Tg: 8, Pb: 0.03, ramp: 0.25, tEnd: 20, ufls: 59.3,
    x: { label: 'Storage answers after', unit: 's', min: 0.1, max: 4, step: 0.1, value: 0.5, d: 1 },
    readouts: [{ l: 'Lowest frequency with storage', k: 'nadirWith', d: 3, u: 'Hz' }, { l: 'Gain from the storage', k: 'gain', d: 0, u: 'mHz' }],
  }),
});

defineTopicDiagram({
  id: 'grid/power-factor',
  topic: 'grid',
  name: 'Voltage and current out of step',
  description: 'Voltage and current phasors at a power factor angle, with the waves they make: what reactive power is.',
  build: () => ({
    kind: 'phasor', title: 'U and I at a power factor angle φ',
    x: { label: 'Angle φ', unit: '°', min: -60, max: 60, step: 1, value: -25, d: 0 },
    vectors: [{ id: 'U', label: 'U', mag: 1, angle: 0, color: 'mv' }, { id: 'I', label: 'I', mag: 0.8, angle: 'x', color: 'dc' }],
    arcs: [{ from: 'U', to: 'I', label: 'φ' }], waves: true,
    readouts: [{ l: 'Power factor', f: 'cosd(x)', d: 3 }, { l: 'Q / S', f: 'sind(x)', d: 2 }],
  }),
});

defineTopicDiagram({
  id: 'grid/time-shift',
  topic: 'grid',
  name: 'A day of time shift',
  description: 'One day of charging when power is cheap and discharging in the evening peak, with the price; the slider moves through the hours.',
  build: ({ ratings }) => {
    const P = ratings ? ratings.P : 10;
    const r = (k) => +(P * k).toFixed(1);
    return {
      kind: 'chart', title: 'Storage power and price over one day',
      axis: { label: 'Hour', categories: ['0', '3', '6', '9', '12', '15', '18', '21'] },
      y: { label: 'Power', unit: 'MW' },
      series: [
        { id: 'p', label: 'Storage power (+ discharge)', type: 'column', values: [r(-0.8), r(-0.8), 0, 0, r(-0.4), 0, r(1), r(1)], color: 'lv' },
        { id: 'price', label: 'Price (scaled)', type: 'line', values: [3, 2, 4, 6, 5, 7, 10, 8].map((v) => +(v * P / 10).toFixed(1)), color: 'dis' },
      ],
      x: { label: 'Hour', value: 6 },
      readouts: [{ l: 'Storage power', f: 's.p[x]', d: 1, u: 'MW' }],
    };
  },
});

defineTopicDiagram({
  id: 'grid/harmonics',
  topic: 'grid',
  name: 'What the fault recorder sees',
  description: 'A 60 Hz current with the 5th and 7th harmonics an inverter adds, sampled at the slider\'s rate: how many samples a recorder needs.',
  build: () => ({
    kind: 'wave', title: 'A 60 Hz current with the 5th and 7th harmonics',
    x: { label: 'Sampling rate', unit: 'samples/s', min: 200, max: 10000, step: 100, value: 1000, d: 0, log: true },
    harm: [[5, 0.12], [7, 0.08]],
    readouts: [{ l: 'Samples per cycle', f: 'x/60', d: 0 }],
  }),
});

defineTopicDiagram({
  id: 'ems/control-loop',
  topic: 'control',
  name: 'Who tells the battery what to do',
  description: 'The control loop from the grid operator through the EMS and the PCS to the battery, with the meter closing the loop. In a lecture each box flies the 3D model to its unit.',
  build: ({ unit }) => {
    const ref = (t) => { const u = unit(t); return u ? { ref: u } : {}; };
    return {
      kind: 'block', title: 'How the EMS follows the grid operator',
      nodes: [
        { id: 'tso', label: 'Grid operator', sub: 'set-point', shape: 'round' },
        { id: 'ems', label: 'EMS', color: 'data', ...ref('ems') },
        { id: 'pcs', label: 'PCS', sub: 'power control', color: 'lv', ...(unit('pcs') ? ref('pcs') : ref('mv-skid')) },
        { id: 'bat', label: 'Battery', color: 'dc', ...ref('battery-container') },
        { id: 'meter', label: 'Meter', sub: 'at the grid point', shape: 'circle', ...(unit('hv-bay') ? ref('hv-bay') : ref('grid')) },
      ],
      links: [
        { from: 'tso', to: 'ems', label: 'P target' }, { from: 'ems', to: 'pcs', label: 'P, Q set-points' },
        { from: 'pcs', to: 'bat', label: 'DC current' }, { from: 'bat', to: 'meter', label: 'power' },
        { from: 'meter', to: 'ems', label: 'measured P', dash: true },
      ],
    };
  },
});

defineTopicDiagram({
  id: 'protection/clearing-budget',
  topic: 'protection',
  name: 'How fast a fault must be cleared',
  description: 'The fault clearing time as a budget: relay, breaker and arc add up and must stay under the critical clearing time.',
  build: () => ({
    kind: 'bars', title: 'Fault clearing time budget', stack: true, unit: 'ms',
    x: { label: 'Relay operating time', unit: 'ms', min: 10, max: 120, step: 1, value: 30, d: 0 },
    items: [{ id: 'relay', label: 'Relay', f: 'x', color: 'data', hi: '1' }, { id: 'cb', label: 'Breaker opens', f: '40', color: 'mv' }, { id: 'arc', label: 'Arc out', f: '10', color: 'dc' }],
    limits: [{ v: 150, label: 'critical clearing time 150 ms' }],
    readouts: [{ l: 'Total', f: 'x+50', d: 0, u: 'ms', warn: 't>150' }],
  }),
});

defineTopicDiagram({
  id: 'protection/power-path',
  topic: 'protection',
  name: 'From cell to grid, step by step',
  description: 'The power path of a storage station as a chain of boxes (battery, DC switch, PCS, transformer, switchgear, main transformer, grid). In a lecture each box flies the 3D model to its unit; click steps can mark one box after the other.',
  build: ({ unit }) => {
    const ref = (t) => { const u = unit(t); return u ? { ref: u } : {}; };
    const steps = [
      ['bat', 'Battery', 'DC', 'dc', 'battery-container'], ['pcs', 'PCS', 'DC → AC', 'lv', 'pcs'], ['tx', 'Transformer', 'LV → MV', 'mv', 'transformer'],
      ['swg', 'Switchgear', 'MV busbar', 'mv', 'switchgear'], ['mt', 'Main transformer', 'MV → HV', 'hv', 'transformer'], ['grid', 'Grid', 'HV', 'hv', 'grid'],
    ];
    return {
      kind: 'block', title: 'The power path of a storage station',
      nodes: steps.map(([id, label, sub, color, type]) => ({ id, label, sub, color, ...ref(type) })),
      links: steps.slice(1).map((s, i) => ({ from: steps[i][0], to: s[0], level: s[3] === 'hv' && steps[i][3] !== 'hv' ? 'mv' : steps[i][3] })),
    };
  },
});

/* ---------- the index: every ready-made diagram by name ---------- */

const introOf = (type, p) => INTRO[type](p, getEquipmentType(type));

/** Every ready-made diagram: Map id → { id, type?, part?, main?, topic }. */
function readyIndex() {
  if (index) return index;
  index = new Map();
  for (const type of Object.keys(INTRO)) {
    const def = getEquipmentType(type);
    if (!def) continue;
    const c = introOf(type, resolveParams(def, {}));
    const names = MAIN_NAMES[type] || {};
    (c.main || []).forEach((e, i) => {
      const id = `${type}/${names[e.param] || slug(e.param)}`;
      index.set(id, { id, type, main: e.param, index: i, topic: def.category || 'equipment' });
    });
    for (const part of Object.keys(c.parts || {})) index.set(`${type}:${part}`, { id: `${type}:${part}`, type, part, topic: def.category || 'equipment' });
  }
  for (const t of TOPICS.values()) index.set(t.id, { id: t.id, topicDiagram: t, topic: t.topic });
  return index;
}

/** The intro entry (param, value, effect, rule, dg) of an equipment diagram for parameters p. */
function entryOf(it, p) {
  const c = introOf(it.type, p);
  if (it.part) return c.parts?.[it.part] || null;
  return (c.main || []).find((e) => e.param === it.main) || (c.main || [])[it.index] || null;
}

/** Parameters and unit of an equipment diagram: from the station's unit, the given params, or the defaults. */
function unitParams(it, d, m) {
  const def = getEquipmentType(it.type);
  if (m) {
    let e = null;
    if (d.of != null) {
      e = m.equipment.get(String(d.of));
      if (!e) throw new Error(`"of": there is no unit "${d.of}" in this station (units of type ${it.type}: ${[...m.equipment.values()].filter((x) => x.type === it.type).map((x) => x.id).join(', ') || 'none'})`);
      if (e.type !== it.type) throw new Error(`"of": ${d.of} is a ${e.type}, but "${it.id}" is a diagram of a ${it.type}`);
    } else e = [...m.equipment.values()].find((x) => x.type === it.type) || null;
    if (e) return { p: resolveParams(def, { ...e.params, ...(d.params || {}) }), unit: e.id };
    if (!d.params) throw new Error(`this station has no ${it.type}: "${it.id}" would show made-up numbers (give "params" to show a ${it.type} that is not in the station)`);
  } else if (d.of != null) throw new Error('"of" names a unit of the lecture\'s station: it needs a lecture with a station (on a page give "params")');
  return { p: resolveParams(def, d.params || {}), unit: null };
}

/**
 * Gives lines, bars, arrows and series without an id one from the first word of their
 * label ("total losses" → "total"), so "mark:<diagram>:<part>" can name them.
 */
function autoIds(spec) {
  const list = { curve: spec.lines, bars: spec.items, phasor: spec.vectors, chart: spec.series }[spec.kind];
  if (!Array.isArray(list)) return;
  const used = new Set(list.map((e) => e && e.id).filter((x) => x != null).map(String));
  for (const e of list) {
    if (!e || e.id != null || !e.label) continue;
    const base = slug(String(e.label).replace(/\(.*?\)/g, ' ')).split('-').filter(Boolean)[0] || 'part';
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    e.id = id;
  }
}

/** The default name of a ready-made diagram for set: and mark: ("transformer/losses" → "losses"). */
export const useName = (use) => String(use).split(/[/:]/).pop();

/**
 * A ready-made diagram resolved to a plain diagram spec of one of the kinds.
 * @param {object} d { use, of?, params?, id?, title?, note?, h?, value?, follow?, drive? }
 * @param {object|null} [station] the lecture's station (StationModel or layout), or null on a page
 * @returns {object} a diagram spec ({ kind, … }); throws a readable error when it cannot be filled in
 */
export function resolveUse(d, station = null) {
  const it = readyIndex().get(String(d.use));
  if (!it) throw new Error(`"${d.use}" is not a diagram of the diagram library (pgl_diagram_library lists them)`);
  const m = toModel(station);
  let spec;
  let rule = null;
  let unit = null;
  if (it.topicDiagram) {
    const t = it.topicDiagram;
    if (t.station === 'needs' && !m) throw new Error(`"${d.use}" shows the lecture's live station: it needs a lecture with a station`);
    if (d.of != null) throw new Error(`"of" is not used by "${d.use}" (it shows the whole station)`);
    const units = m ? [...m.equipment.values()] : [];
    spec = clone(t.build({ station: m, ratings: m ? stationRatings(m) : null, unit: (type) => units.find((e) => e.type === type)?.id ?? null }));
  } else {
    const u = unitParams(it, d, m);
    unit = u.unit;
    const e = entryOf(it, u.p);
    if (!e || !e.dg) throw new Error(`"${d.use}" has no diagram for these parameters`);
    spec = clone(e.dg);
    rule = e.rule || null;
    if (unit && spec.title) spec.title = `${unit}: ${spec.title}`;
  }
  if (spec.kind !== 'chart') {
    fitRange(spec.x);
    if (spec.axis) fitRange(spec.axis);
  }
  autoIds(spec);
  spec.id = d.id ?? spec.id ?? useName(d.use);
  for (const k of ['title', 'note', 'h', 'follow', 'drive']) if (d[k] != null) spec[k] = d[k];
  if (spec.note == null && rule) spec.note = rule.length > 220 ? rule.slice(0, 217) + '…' : rule;
  if (d.value != null && spec.x && typeof spec.x === 'object') {
    spec.x = { ...spec.x, value: d.value };
    fitRange(spec.x);
  }
  return spec;
}

/** Problems with the fields of a "use" diagram (F1), before it is filled in. */
export function checkUseFields(d) {
  const out = [];
  if (typeof d.use !== 'string' || !d.use) return ['"use" must be the name of a ready-made diagram, e.g. "transformer/losses"'];
  if (!readyIndex().has(d.use)) {
    const near = [...readyIndex().keys()].filter((k) => k.startsWith(d.use.split(/[/:]/)[0])).slice(0, 12);
    out.push(`"${d.use}" is not a diagram of the diagram library${near.length ? ` (${d.use.split(/[/:]/)[0]}: ${near.join(', ')})` : ' (pgl_diagram_library lists them)'}`);
  }
  for (const f of Object.keys(d)) if (!USE_FIELDS[f] && !f.startsWith('_')) out.push(`unknown field "${f}" next to "use" (fields: ${Object.keys(USE_FIELDS).join(', ')}; to change more, copy the resolved diagram from pgl_diagram_library and edit it)`);
  if (d.params != null && (typeof d.params !== 'object' || Array.isArray(d.params))) out.push('"params" must be an object');
  if (d.value != null && typeof d.value !== 'number') out.push('"value" must be a number');
  return out;
}

/**
 * The library's entries, for the agents and the docs.
 * @param {{ type?: string, topic?: string, station?: object|null }} [o]
 * @returns {Array<{ id, type?, part?, topic, name, kind, title, description, value?, rule?, station? }>}
 */
export function listReadyDiagrams(o = {}) {
  const out = [];
  const cache = new Map();
  for (const it of readyIndex().values()) {
    if (o.type && it.type !== o.type && !(it.topicDiagram && o.type === it.topic)) continue;
    if (o.topic && it.topic !== o.topic) continue;
    if (it.topicDiagram) {
      const t = it.topicDiagram;
      let kind = null;
      try { kind = t.build({ station: null, ratings: null, unit: () => null }).kind; } catch { /* listed without kind */ }
      out.push({ id: it.id, topic: it.topic, name: t.name, kind, description: t.description, station: t.station === 'needs' ? 'lectures only (live station)' : 'lectures and pages' });
      continue;
    }
    const def = getEquipmentType(it.type);
    if (!cache.has(it.type)) cache.set(it.type, resolveParams(def, {}));
    const e = entryOf(it, cache.get(it.type));
    if (!e) continue;
    out.push({ id: it.id, type: it.type, typeName: def.name, ...(it.part ? { part: it.part } : {}), topic: it.topic, name: `${def.name}: ${e.param}`, param: e.param, kind: e.dg?.kind, title: e.dg?.title, description: e.effect, value: e.value, rule: e.rule });
  }
  return out;
}

/** Ready-made diagram names. */
export const readyDiagramIds = () => [...readyIndex().keys()];
/** Is this the name of a ready-made diagram? */
export const isReadyDiagram = (id) => readyIndex().has(String(id));

/** Markdown of the library for the skill (reference/library.md). */
export function readyDiagramsMarkdown() {
  const all = listReadyDiagrams();
  const L = [];
  L.push('# Diagram library: ready-made diagrams', '');
  L.push('Like the equipment library holds ready-made equipment, the diagram library holds ready-made diagrams. Pick one by name and the library fills in the numbers: from a unit of the lecture\'s station (`"of": "MT"`, default the first unit of that type), from `"params"` on a page, or from the type\'s defaults. Generated from `src/diagrams/library.js`.', '');
  L.push('```json', '{ "type": "diagram", "id": "loss", "diagram": { "use": "transformer/losses", "of": "MT" } }', '{ "type": "diagram", "diagram": { "use": "station/pq" } }', '```', '');
  L.push('| Field | Meaning |', '|---|---|');
  for (const [k, v] of Object.entries(USE_FIELDS)) L.push(`| \`${k}\` | ${v} |`);
  L.push('', 'Each one resolves to a diagram of one of the kinds (`reference/diagrams.md`), so `set:<id>=<value>`, `mark:<id>:<part>`, the checks F1–F3 and the browser check R3 work the same. To change more than the fields above, take the resolved diagram from `pgl_diagram_library({ "id": … })` and edit it.', '');
  const topics = all.filter((x) => !x.type);
  L.push('## The station and the grid', '', '| Name | Kind | Where | What it shows |', '|---|---|---|---|');
  for (const t of topics) L.push(`| \`${t.id}\` | ${t.kind || ''} | ${t.station} | ${t.description} |`);
  const types = [...new Set(all.filter((x) => x.type).map((x) => x.type))];
  for (const type of types) {
    const def = getEquipmentType(type);
    L.push('', `## ${def.name} (\`${type}\`)`, '', '| Name | Kind | Parameter | What it does to the grid |', '|---|---|---|---|');
    for (const x of all.filter((y) => y.type === type)) L.push(`| \`${x.id}\` | ${x.kind} | ${x.name.split(': ').slice(1).join(': ')} | ${String(x.description || '').replace(/\|/g, '/').slice(0, 220)} |`);
  }
  return L.join('\n') + '\n';
}
