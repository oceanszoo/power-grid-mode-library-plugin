/**
 * designStation(spec): turns a few numbers (power, energy, voltages …) into a
 * complete, valid station layout with positions, wiring and ratings.
 *
 * This is the main entry point for AI agents: the agent reads the user's plain
 * text, fills in a spec, and this function does the engineering and geometry.
 * The result can be checked with StationModel.validate() and drawn by Station.
 *
 *   const { layout, summary, notes } = designStation({ powerMW: 20, energyMWh: 40, gridKV: 138 });
 */
import { getEquipmentType, resolveParams } from './registry.js';
import { resolvePorts } from './ports.js';
import { LAYOUT_FORMAT } from './layout.js';
import { SQRT3, clamp } from './units.js';

/** JSON Schema of the spec, shared by the tools for AI agents. */
export const DESIGN_SPEC_SCHEMA = Object.freeze({
  type: 'object',
  description: 'A battery energy storage station described by a few numbers. Only powerMW is required; every other field has a sensible default.',
  properties: {
    name: { type: 'string', description: 'Station name shown in the page title.' },
    description: { type: 'string', description: 'One or two sentences about the station.' },
    powerMW: { type: 'number', minimum: 0.5, maximum: 2000, description: 'Rated power at the grid connection in MW.' },
    energyMWh: { type: 'number', minimum: 0.25, maximum: 8000, description: 'Usable energy in MWh. If missing, powerMW × durationH.' },
    durationH: { type: 'number', minimum: 0.25, maximum: 12, description: 'Hours at full power (used when energyMWh is missing). Default 2.' },
    gridKV: { type: 'number', minimum: 0.4, maximum: 765, description: 'Grid (point of interconnection) voltage in kV (ANSI C84.1 classes, e.g. 34.5, 69, 115, 138, 230, 345). Default: 34.5 up to 50 MW, 138 up to 200 MW, else 230.' },
    mvKV: { type: 'number', minimum: 4.16, maximum: 40.5, description: 'Medium-voltage collection voltage in kV (e.g. 12.47, 13.8, 24.94, 34.5). Default 34.5 (or gridKV when gridKV is below 34.5).' },
    architecture: {
      type: 'string',
      enum: ['auto', 'mv-skid', 'pcs-string', 'dc-coupled'],
      description: 'mv-skid: power blocks of containers + MV power station (PCS, transformer, MV switchgear on one skid), for large sites. pcs-string: separate PCS cabinets and step-up transformers, for small sites. dc-coupled: several containers on a DC combiner and one central PCS. auto: pcs-string up to 20 MW, else mv-skid.',
    },
    pcsMW: { type: 'number', minimum: 0.5, maximum: 8, description: 'Power of one PCS in MW (default 2.5; 5 for dc-coupled). Adjusted slightly so the total matches powerMW.' },
    pcsPerSkid: { type: 'integer', minimum: 1, maximum: 4, description: 'PCS units per MV power station (mv-skid). Default 2.' },
    containerMWh: { type: 'number', minimum: 0.5, maximum: 12, description: 'Energy of one battery container in MWh. Default 5.016 (20 ft LFP). Adjusted so the total matches energyMWh.' },
    containers: { type: 'integer', minimum: 1, maximum: 2000, description: 'Wanted number of battery containers (optional). Sets the container energy.' },
    chemistry: { type: 'string', enum: ['LFP', 'NMC', 'NaIon'], description: 'Cell chemistry. Default LFP.' },
    blocksPerFeeder: { type: 'integer', minimum: 1, maximum: 10, description: 'Power blocks chained on one MV feeder (mv-skid). Default from the feeder current, at most 5.' },
    svgMvar: { type: 'number', minimum: 0, maximum: 500, description: 'Size of a STATCOM (static synchronous compensator, type "svg") for reactive power in Mvar. 0 = none (default).' },
    auxKVA: { type: 'number', minimum: 0, maximum: 10000, description: 'Auxiliary (station service) transformer in kVA. Default from the number of containers.' },
    frequencyHz: { type: 'number', enum: [60, 50], description: 'Grid frequency. Default 60 (North America); 50 is an option.' },
    ems: { type: 'boolean', description: 'Add an EMS / SCADA cabinet. Default true.' },
    hvBay: { type: 'boolean', description: 'Add HV switchgear (an outdoor switchyard bay, or GIS with hvSwitchgear "gis") between the main transformer and the grid line. Default true when the grid voltage is above 52 kV.' },
    hvSwitchgear: { type: 'string', enum: ['ais', 'gis'], description: 'Kind of HV switchgear. ais (default): an outdoor air-insulated switchyard bay (SF6 breaker, disconnectors, CTs, CVTs, arresters on steel supports). gis: gas-insulated switchgear (busbar, breakers, three-position switches, CTs, VTs, arresters in SF6-filled tubes) in a GIS hall, with SF6/air bushings outside. Use gis for cities, small sites, salty or dusty air, or when the user asks for GIS.' },
    mainSplit: { type: 'boolean', description: 'Main transformer with a double-split MV winding (for example 230/34.5/34.5 kV): each half feeds its own MV switchgear (busbar section A and B) with its own grounding transformer. The halves are loosely coupled, so the MV fault current is lower and a fault on one section hardly disturbs the other. For stations with power blocks (mv-skid, above 20 MW). Default false.' },
    buildings: { type: 'boolean', description: 'Draw see-through buildings around the indoor equipment: the GIS hall, the MV switch room and the control room (EMS, protection panels, DC system). Default true.' },
    grounding: { type: 'string', enum: ['auto', 'neutral', 'resistor', 'none'], description: 'MV system grounding. neutral: the main transformer is a grounded wye-wye with a buried delta tertiary (YNyn0d1) and its MV star point (X0) is grounded through a neutral grounding reactor sized to keep the system effectively grounded (North American practice at storage and renewable plants). resistor: the main transformer MV winding is delta (YNd1) and a grounding (zig-zag) transformer with a 400 A neutral resistor sits on its own switchgear panel. auto (default): neutral when there is a main transformer, resistor with a split main transformer (each half needs its own neutral).' },
    protection: { type: 'boolean', description: 'Add the protection, metering and dispatch panels. Default true.' },
    dcSystem: { type: 'boolean', description: 'Add the station DC power system (chargers, battery, DC feeders) for relays and breaker coils. Default true.' },
    fence: { type: 'boolean', description: 'Draw a fence around the site. Default true from 20 MW.' },
    initialSOC: { type: 'number', minimum: 0, maximum: 1, description: 'State of charge at the start of the animation. Default 0.6.' },
    mode: { type: 'string', enum: ['discharge', 'charge', 'idle'], description: 'Operating mode at the start of the animation. Default discharge.' },
  },
  required: ['powerMW'],
  additionalProperties: false,
});

const NICE_MVA = [0.25, 0.4, 0.63, 1, 1.25, 1.6, 2, 2.5, 3.15, 4, 5, 6.3, 8, 10, 12.5, 16, 20, 25, 31.5, 40, 50, 63, 80, 100, 120, 150, 180, 240, 300, 360, 420, 500, 630, 800, 1000];
const NICE_KVA = [50, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000];
const BUSBAR_A = [630, 1250, 1600, 2000, 2500, 3150, 4000];
const r2 = (x) => Math.round(x * 100) / 100;
const r3 = (x) => Math.round(x * 1000) / 1000;
const up = (list, x) => list.find((v) => v >= x - 1e-9) ?? list[list.length - 1];
const fmtN = (x, d = 1) => String(r2(Number(x.toFixed(d))));

/** Parameters that differ from the type's defaults (keeps the layout short). */
function only(type, params) {
  const def = getEquipmentType(type);
  const out = {};
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined) continue;
    if (!def || !def.params[k] || def.params[k].default !== v) out[k] = v;
  }
  return out;
}

function portsOf(type, params) {
  const def = getEquipmentType(type);
  return resolvePorts(def, resolveParams(def, params));
}

/** Normalises a spec and fills in the defaults. Returns { spec, notes }. */
export function normalizeSpec(input = {}) {
  const notes = [];
  const s = { ...input };
  const P = Number(s.powerMW);
  if (!(P > 0)) throw new Error('designStation: "powerMW" (rated power in MW) is required and must be above 0.');
  s.powerMW = clamp(P, 0.5, 2000);
  if (s.energyMWh > 0) s.energyMWh = clamp(Number(s.energyMWh), 0.25, 8000);
  else if (s.containers > 0 && !(s.durationH > 0)) {
    s.energyMWh = r2(s.containers * (s.containerMWh > 0 ? s.containerMWh : 5.016));
    notes.push(`No energy given: ${s.containers} containers × ${fmtN(s.containerMWh > 0 ? s.containerMWh : 5.016, 3)} MWh = ${fmtN(s.energyMWh)} MWh.`);
  } else {
    const h = s.durationH > 0 ? Number(s.durationH) : 2;
    s.energyMWh = r2(s.powerMW * h);
    if (!(s.durationH > 0)) notes.push(`No energy given: assumed 2 hours, ${fmtN(s.energyMWh)} MWh.`);
  }
  s.durationH = r2(s.energyMWh / s.powerMW);
  if (!(s.gridKV > 0)) {
    s.gridKV = s.powerMW <= 50 ? 34.5 : s.powerMW <= 200 ? 138 : 230;
    notes.push(`No grid voltage given: chose ${s.gridKV} kV for ${fmtN(s.powerMW)} MW.`);
  }
  if (!(s.mvKV > 0)) s.mvKV = s.gridKV <= 40.5 ? Math.max(4.16, s.gridKV) : 34.5; // an MV grid is collected at its own voltage
  s.mvKV = clamp(s.mvKV, 4.16, 40.5);
  if (s.gridKV < s.mvKV) s.mvKV = Math.max(4.16, s.gridKV);
  let arch = s.architecture && s.architecture !== 'auto' ? s.architecture : s.powerMW <= 20 ? 'pcs-string' : 'mv-skid';
  if (!['mv-skid', 'pcs-string', 'dc-coupled'].includes(arch)) {
    notes.push(`Unknown architecture "${s.architecture}": used ${s.powerMW <= 20 ? 'pcs-string' : 'mv-skid'}.`);
    arch = s.powerMW <= 20 ? 'pcs-string' : 'mv-skid';
  }
  s.architecture = arch;
  s.chemistry = ['LFP', 'NMC', 'NaIon'].includes(s.chemistry) ? s.chemistry : 'LFP';
  s.frequencyHz = s.frequencyHz === 50 ? 50 : 60;
  s.ems = s.ems !== false;
  s.fence = typeof s.fence === 'boolean' ? s.fence : s.powerMW >= 20;
  s.initialSOC = s.initialSOC >= 0 && s.initialSOC <= 1 ? s.initialSOC : 0.6;
  s.mode = ['discharge', 'charge', 'idle'].includes(s.mode) ? s.mode : 'discharge';
  s.svgMvar = s.svgMvar > 0 ? r2(Number(s.svgMvar)) : 0;
  const hasMT = s.gridKV !== s.mvKV;
  s.hvBay = hasMT && s.gridKV > 52 ? s.hvBay !== false : false;
  s.hvSwitchgear = s.hvBay && (s.hvSwitchgear === 'gis' || s.gis === true) ? 'gis' : 'ais';
  delete s.gis;
  s.buildings = s.buildings !== false;
  s.mainSplit = hasMT && s.mainSplit === true;
  const askedGnd = s.grounding;
  if (!hasMT) s.grounding = 'none'; // the MV network belongs to the grid, which grounds it
  else if (askedGnd === 'none') s.grounding = 'none';
  else if ((askedGnd === 'resistor' || s.mainSplit) && s.mvKV >= 6) s.grounding = 'resistor'; // each half of a split winding needs its own zig-zag
  else s.grounding = 'neutral';
  if (askedGnd === 'neutral' && s.grounding !== 'neutral') notes.push('A split main transformer has two MV neutrals: each busbar section gets its own grounding transformer (grounding "resistor").');
  s.protection = s.protection !== false;
  s.dcSystem = s.dcSystem !== false;
  return { spec: s, notes };
}

/**
 * Designs a complete station.
 * @param {object} input spec, see DESIGN_SPEC_SCHEMA
 * @returns {{layout: object, summary: object, notes: string[], spec: object}}
 */
export function designStation(input) {
  const { spec: s, notes } = normalizeSpec(input);
  // string PCS need one MV feeder per transformer: switch to power blocks when that gets too big
  if (s.architecture !== 'mv-skid') {
    const pcs = s.pcsMW > 0 ? s.pcsMW : s.architecture === 'dc-coupled' ? 5 : 2.5;
    const groups = Math.ceil(Math.ceil(s.powerMW / pcs - 1e-9) / (s.architecture === 'dc-coupled' ? 1 : 2));
    if (groups > 12) {
      notes.push(`${s.architecture} would need ${groups} transformers and feeders, so the design uses power blocks with MV power stations (mv-skid) instead.`);
      s.architecture = 'mv-skid';
    }
  }
  const out = s.architecture === 'mv-skid' ? designSkid(s, notes) : designString(s, notes);
  if (s.buildings) addBuildings(s, out.equipment);
  out.summary.hvSwitchgear = s.hvBay ? s.hvSwitchgear : 'none';
  out.summary.buildings = out.equipment.filter((e) => e.type === 'building').length;
  const layout = {
    format: LAYOUT_FORMAT,
    name: s.name || `${fmtN(s.powerMW)} MW / ${fmtN(s.energyMWh)} MWh storage station`,
    description: s.description || out.description,
    generator: { tool: 'power-grid-library designStation', spec: { ...s } },
    equipment: out.equipment,
    connections: out.connections,
    control: { strategy: 'manual', mode: s.mode, powerMW: r2(s.powerMW * 0.8), speed: s.powerMW >= 50 ? 120 : 60 },
    site: { yard: true, fence: s.fence, margin: s.powerMW >= 50 ? 7 : 5 },
  };
  return { layout, summary: out.summary, notes, spec: s };
}

/* ------------------------------------------------------------------ */

function batteryPlan(s, nPCS, notes) {
  const pcsMW = s.powerMW / nPCS;
  let k;
  let eC;
  if (s.containers > 0) {
    k = Math.max(1, Math.round(s.containers / nPCS));
    if (k * nPCS !== s.containers) notes.push(`${s.containers} containers do not split evenly over ${nPCS} PCS: used ${k * nPCS} (${k} per PCS).`);
  } else {
    const want = s.containerMWh > 0 ? s.containerMWh : 5.016;
    k = Math.max(1, Math.round(s.energyMWh / (nPCS * want)));
  }
  if (s.architecture === 'dc-coupled') k = Math.max(2, k);
  k = Math.min(12, k);
  eC = clamp(s.energyMWh / (nPCS * k), 0.1, 12);
  const total = eC * nPCS * k;
  if (Math.abs(total - s.energyMWh) > 0.01 * s.energyMWh) notes.push(`Energy limited by container size: ${fmtN(total)} MWh instead of ${fmtN(s.energyMWh)} MWh.`);
  const cRate = clamp(Math.ceil(((pcsMW / k / eC) * 1.05) * 4) / 4, 0.25, 4);
  const length = eC > 6.6 ? 12.19 : 6.06;
  return {
    k,
    eC: r3(eC),
    count: nPCS * k,
    cRate,
    length,
    params: only('battery-container', { energyMWh: r3(eC), chemistry: s.chemistry, cRate, length, soc: s.initialSOC }),
  };
}

function auxSize(s, containers) {
  const loadKW = Math.round(containers * 22 + 40);
  const kva = s.auxKVA > 0 ? s.auxKVA : up(NICE_KVA, (loadKW / 0.9) * 1.2);
  return { loadKW: Math.min(loadKW, kva * 0.9), ratedKVA: kva };
}

function gridParams(s) {
  return only('grid', { voltage: s.gridKV * 1000, frequency: s.frequencyHz, span: s.gridKV > 150 ? 30 : s.gridKV > 52 ? 26 : 19 });
}

function mainTx(s, mva, split = false) {
  const ratedMVA = up(NICE_MVA, mva);
  return only('transformer', {
    ratedMVA,
    hvVoltage: s.gridKV * 1000,
    lvVoltage: s.mvKV * 1000,
    lvWindings: split ? 2 : 1,
    // ANSI C57.12.00: the LV side lags the HV side by 30° (YNd1, Dyn1); YNyn0d1 = grounded wye-wye with a buried delta tertiary
    vectorGroup: s.grounding === 'neutral' && !split ? (s.gridKV > 52 ? 'YNyn0d1' : 'Dyn1') : (s.gridKV > 52 ? 'YNd1' : 'Dyn1') + (split ? 'd1' : ''),
    ...(s.grounding === 'neutral' && !split ? { lvNeutral: 'reactor' } : {}),
    uk: ratedMVA <= 20 ? 0.08 : ratedMVA <= 63 ? 0.105 : ratedMVA <= 180 ? 0.12 : 0.14,
    cooling: ratedMVA <= 40 ? 'ONAN' : 'ONAF',
  });
}

function switchgearLength(feeders, aux, pt, incomers, gnd = false) {
  const def = getEquipmentType('switchgear');
  const p = resolveParams(def, { feeders, aux, pt, incomers, gnd });
  const size = typeof def.size === 'function' ? def.size(p) : def.size;
  return size[2];
}

function lengthOf(type, params, axis = 0) {
  const def = getEquipmentType(type);
  const p = resolveParams(def, params);
  const size = typeof def.size === 'function' ? def.size(p) : def.size;
  return size[axis];
}

/**
 * Main transformer, optional HV bay and grid connection in a line along +x,
 * starting at x0 (the transformer side). Returns the x after the grid.
 */
function hvChain(s, equipment, connections, o) {
  const mt = mainTx(s, o.mva, o.split);
  const mtSize = Math.cbrt(mt.ratedMVA || 5.5) * 1.75 + 2;
  const mtX = o.x0 + mtSize / 2;
  equipment.push({ id: o.mtId, type: 'transformer', label: 'Main transformer' + (o.sfx ? ' ' + o.sfx : ''), at: [r2(mtX), 0, r2(o.z)], params: mt });
  let from = `${o.mtId}.hv`;
  let x = mtX + mtSize / 2;
  const ctPrimary = up([200, 300, 400, 600, 800, 1000, 1250, 1500, 2000, 3000], ((mt.ratedMVA * 1e6) / (SQRT3 * s.gridKV * 1000)) * 1.2);
  if (s.hvBay && s.hvSwitchgear === 'gis') {
    // gas-insulated switchgear: its transformer bushings face the main transformer, its ports line up with the chain
    const gp = only('gis', { voltage: clamp(s.gridKV * 1000, 60000, 550000), ctPrimary });
    const def = getEquipmentType('gis');
    const g = resolveParams(def, gp);
    const [L] = g.box.size;
    const cx = g.box.center[0];
    const gx = x + 2.5 + L / 2 - cx;
    const id = 'GIS' + (o.sfx || '');
    equipment.push({ id, type: 'gis', at: [r2(gx), 0, r2(o.z - g.zf)], ...(Object.keys(gp).length ? { params: gp } : {}) });
    connections.push({ from, to: `${id}.tx`, type: 'overhead' });
    from = `${id}.line`;
    x = gx + cx + L / 2;
  } else if (s.hvBay) {
    const bp = only('hv-bay', { voltage: s.gridKV * 1000, ctPrimary });
    const L = lengthOf('hv-bay', bp);
    const bx = x + 2.5 + L / 2;
    const id = 'HVB' + (o.sfx || '');
    equipment.push({ id, type: 'hv-bay', at: [r2(bx), 0, r2(o.z)], ...(Object.keys(bp).length ? { params: bp } : {}) });
    connections.push({ from, to: `${id}.tx`, type: 'overhead' });
    from = `${id}.line`;
    x = bx + L / 2;
  }
  const gx = x + (s.hvBay ? 6 : 9);
  equipment.push({ id: o.gridId, type: 'grid', at: [r2(gx), 0, r2(o.z)], params: gridParams(s) });
  connections.push({ from, to: `${o.gridId}.line`, ...(s.gridKV > 52 ? { type: 'overhead' } : {}) });
  return { mva: mt.ratedMVA };
}

/** Protection panels and DC system in a row after the EMS (rot 0: along +z; rot 90: along +x). */
function secondaryRow(s, equipment, start, fixed, rot, feeders) {
  const along = (c) => (rot ? [r2(c), 0, r2(fixed)] : [r2(fixed), 0, r2(c)]);
  let c = start;
  if (s.protection) {
    const pp = only('protection-panels', { transformer: s.gridKV !== s.mvKV, lineVoltage: s.gridKV * 1000 });
    const L = lengthOf('protection-panels', pp, 2);
    equipment.push({ id: 'PROT', type: 'protection-panels', at: along(c + L / 2), ...(rot ? { rot } : {}), ...(Object.keys(pp).length ? { params: pp } : {}) });
    c += L + 0.6;
  }
  if (s.dcSystem) {
    const loadA = Math.round(clamp(10 + feeders * 1.5, 10, 60));
    const dp = only('dc-system', { loadA, batteryAh: loadA > 25 ? 300 : 200 });
    const L = lengthOf('dc-system', dp, 2);
    equipment.push({ id: 'DC', type: 'dc-system', at: along(c + L / 2), ...(rot ? { rot } : {}), ...(Object.keys(dp).length ? { params: dp } : {}) });
    c += L + 0.6;
  }
  return c;
}

/* ---------------- power blocks with MV power stations ---------------- */

function designSkid(s, notes) {
  const per = s.pcsPerSkid > 0 ? clamp(Math.round(s.pcsPerSkid), 1, 4) : 2;
  const pcsWant = clamp(s.pcsMW > 0 ? s.pcsMW : 2.5, 0.5, 5);
  const nSk = Math.max(1, Math.ceil(s.powerMW / (per * pcsWant) - 1e-9));
  const pcsMW = r3(clamp(s.powerMW / (nSk * per), 0.5, 5));
  if (Math.abs(pcsMW - pcsWant) > 0.01) notes.push(`PCS power set to ${fmtN(pcsMW, 2)} MW so that ${nSk * per} PCS give ${fmtN(s.powerMW)} MW.`);
  const nPCS = nSk * per;
  const bat = batteryPlan(s, nPCS, notes);
  const V = s.mvKV * 1000;
  const skidParams = only('mv-skid', { pcsCount: per, pcsMW, mvVoltage: V });
  const blockMVA = per * pcsMW * 1.1;
  const feederMVA = (SQRT3 * V * 630) / 1e6;
  const bpf = s.blocksPerFeeder > 0 ? clamp(Math.round(s.blocksPerFeeder), 1, 10) : clamp(Math.floor((feederMVA * 0.9) / blockMVA), 1, 5);
  if (blockMVA * bpf > feederMVA) notes.push(`${bpf} blocks on one feeder exceed 630 A at ${s.mvKV} kV; the check will report it.`);
  const nFeeders = Math.ceil(nSk / bpf);
  const totalMVA = nSk * blockMVA + s.svgMvar;
  const secMax = (SQRT3 * V * 4000 * 0.9) / 1e6;
  const nSec = Math.max(1, Math.ceil(totalMVA / secMax), Math.ceil(nFeeders / 28));
  const rowsPerSec = Math.ceil(nFeeders / nSec);
  if (nSec > 1) notes.push(`Split into ${nSec} sections (each with its own switchgear, main transformer and grid line) because one ${s.mvKV} kV busbar is limited to 4000 A.`);

  // geometry of one block
  const skPorts = portsOf('mv-skid', skidParams).filter((p) => p.kind === 'dc');
  const skLen = getEquipmentType('mv-skid').derive(resolveParams(getEquipmentType('mv-skid'), skidParams)).length + 0.3;
  const nC = per * bat.k;
  const cW = 3.6; // container pitch, side by side (rotated, long side along z)
  const cDepth = bat.length + 0.4;
  const combine = bat.k > 1;
  const cZ = combine ? -(1.5 + 3.4 + cDepth / 2) : -(1.5 + 0.9 + cDepth / 2);
  const step = Math.max(9.5, nC * cW + 2.6, skLen + 2.6);
  const rowStep = Math.ceil((-cZ + cDepth / 2 + 1.5 + 3.4) * 2) / 2;

  const equipment = [];
  const connections = [];
  const swgX = (bpf - 1) * step + Math.max(14, skLen / 2 + 10);
  let blk = 0;
  const secInfo = [];
  let splitUsed = false;
  for (let sec = 0; sec < nSec; sec++) {
    const rows = Math.min(rowsPerSec, nFeeders - sec * rowsPerSec);
    if (rows <= 0) break;
    const z0 = sec * (rowsPerSec * rowStep + 18);
    const sfx = nSec > 1 ? String(sec + 1) : '';
    // a split-winding main transformer feeds two busbar sections: the first rows on A, the rest on B
    const split = s.mainSplit && s.gridKV !== s.mvKV && rows >= 2;
    if (s.mainSplit && !split && sec === 0) notes.push('A split-winding main transformer needs at least two MV feeders: this section keeps one MV winding.');
    splitUsed ||= split;
    const rowsA = split ? Math.ceil(rows / 2) : rows;
    const halves = (split ? [[0, rowsA], [rowsA, rows]] : [[0, rows]]).map(([r0, r1], h) => ({ r0, r1, id: 'SWG' + sfx + (split ? 'AB'[h] : ''), feeder: 0, mva: 0 }));
    for (let r = 0; r < rows; r++) {
      const inRow = Math.min(bpf, nSk - blk);
      if (inRow <= 0) break;
      const hf = halves[split && r >= rowsA ? 1 : 0];
      hf.feeder++;
      const z = z0 + r * rowStep;
      const ids = [];
      for (let c = 0; c < inRow; c++) {
        blk++;
        const id = `BLK${blk}`;
        ids.push(id);
        // blocks of a short row sit next to the switchgear
        const x = (bpf - inRow + c) * step;
        equipment.push({ id: `${id}/SK`, type: 'mv-skid', at: [r2(x), 0, r2(z)], ...(Object.keys(skidParams).length ? { params: skidParams } : {}) });
        for (let i = 0; i < per; i++) {
          // combiners side by side between the containers and the skid
          const px = x + (combine ? (i - (per - 1) / 2) * 2.2 : skPorts[i].position[0]);
          for (let j = 0; j < bat.k; j++) {
            const n = i * bat.k + j;
            const bx = x + (n - (nC - 1) / 2) * cW;
            const bid = `${id}/B${n + 1}`;
            equipment.push({ id: bid, type: 'battery-container', at: [r2(bx), 0, r2(z + cZ)], rot: -90, ...(Object.keys(bat.params).length ? { params: bat.params } : {}) });
            if (combine) connections.push({ from: `${bid}.dc`, to: `${id}/CB${i + 1}.in${j + 1}` });
            else connections.push({ from: `${bid}.dc`, to: `${id}/SK.dc${i + 1}` });
          }
          if (combine) {
            equipment.push({ id: `${id}/CB${i + 1}`, type: 'dc-combiner', at: [r2(px), 0, r2(z - 3.2)], rot: -90, params: only('dc-combiner', { inputs: bat.k }) });
            connections.push({ from: `${id}/CB${i + 1}.out`, to: `${id}/SK.dc${i + 1}` });
          }
        }
        hf.mva += blockMVA;
      }
      for (let c = 0; c < ids.length - 1; c++) connections.push({ from: `${ids[c]}/SK.mvOut`, to: `${ids[c + 1]}/SK.mvIn` });
      connections.push({ from: `${ids[ids.length - 1]}/SK.mvOut`, to: `${hf.id}.f${hf.feeder}` });
    }
    const gnd = s.grounding === 'resistor';
    let top = -Infinity; // the far end of the last switchgear (the EMS stands beyond it)
    let topSvg = false;
    halves.forEach((hf, h) => {
      const hasSvg = sec === 0 && h === 0 && s.svgMvar > 0;
      const hasAux = sec === 0 && h === 0;
      const feeders = hf.feeder + (hasSvg ? 1 : 0);
      hf.mva += hasSvg ? s.svgMvar : 0;
      const busA = up(BUSBAR_A, ((hf.mva * 1e6) / (SQRT3 * V)) * 1.15);
      const swgLen0 = switchgearLength(feeders, hasAux, true, 1);
      const swgLen = switchgearLength(feeders, hasAux, true, 1, gnd);
      const zc = z0 + ((hf.r0 + hf.r1 - 1) * rowStep) / 2;
      hf.zc = zc;
      equipment.push({ id: hf.id, type: 'switchgear', ...(split ? { label: `${fmtN(s.mvKV)} kV switchgear, section ${'AB'[h]}` } : {}), at: [r2(swgX), 0, r2(zc)], params: only('switchgear', { feeders, aux: hasAux, gnd, voltage: V, busbarCurrent: busA }) });
      if (gnd) {
        // every half of a split winding is a separate MV system with its own neutral point
        const gtId = 'GT' + sfx + (split ? 'AB'[h] : '');
        equipment.push({ id: gtId, type: 'grounding-transformer', at: [r2(swgX + 5.5), 0, r2(zc - swgLen / 2 - 5)], params: only('grounding-transformer', { voltage: V }) });
        connections.push({ from: `${hf.id}.gnd`, to: `${gtId}.hv` });
      }
      if (hasSvg) {
        equipment.push({ id: 'SVG', type: 'svg', at: [r2(swgX - 2), 0, r2(zc + swgLen0 / 2 + 6)], params: only('svg', { ratedMvar: s.svgMvar, voltage: V }) });
        connections.push({ from: 'SVG.ac', to: `${hf.id}.f${feeders}` });
      }
      if (hasAux) {
        const a = auxSize(s, bat.count);
        equipment.push({ id: 'AUX', type: 'aux-transformer', at: [r2(swgX), 0, r2(zc - swgLen / 2 - 5)], params: only('aux-transformer', { ratedKVA: a.ratedKVA, loadKW: a.loadKW, hvVoltage: V }) });
        connections.push({ from: `${hf.id}.aux`, to: 'AUX.hv' });
      }
      if (zc + swgLen0 / 2 > top) { top = zc + swgLen0 / 2; topSvg = hasSvg; }
    });
    const gridId = 'GRID' + sfx;
    const zc = z0 + ((rows - 1) * rowStep) / 2;
    if (s.gridKV !== s.mvKV) {
      const mtId = 'MT' + sfx;
      // a split winding: each half is rated half the transformer, so the larger half sets the rating
      const mva = split ? 2 * Math.max(...halves.map((hf) => hf.mva)) : halves[0].mva;
      const hv = hvChain(s, equipment, connections, { mva, x0: swgX + 8, z: zc, mtId, gridId, sfx, split });
      halves.forEach((hf, h) => connections.push({ from: `${hf.id}.line`, to: split ? `${mtId}.lv${h + 1}` : `${mtId}.lv` }));
      secInfo.push({ mva: hv.mva });
    } else {
      equipment.push({ id: gridId, type: 'grid', at: [r2(swgX + 11), 0, r2(zc)], params: gridParams(s) });
      connections.push({ from: `${halves[0].id}.line`, to: `${gridId}.line` });
      secInfo.push({ mva: 0 });
    }
    if (sec === 0) {
      const ez = top + (topSvg ? 11 : 6);
      if (s.ems) equipment.push({ id: 'EMS', type: 'ems', at: [r2(swgX + 7), 0, r2(ez)], rot: 90 });
      secondaryRow(s, equipment, swgX + 7 + (s.ems ? 1.7 : -1), ez, 90, nFeeders);
    }
  }
  const summary = {
    architecture: 'mv-skid',
    powerMW: r2(nPCS * pcsMW),
    energyMWh: r2(bat.count * bat.eC),
    durationH: r2((bat.count * bat.eC) / (nPCS * pcsMW)),
    containers: bat.count,
    containerMWh: bat.eC,
    containersPerPCS: bat.k,
    pcs: nPCS,
    pcsMW,
    mvStations: nSk,
    feeders: nFeeders,
    blocksPerFeeder: bpf,
    sections: nSec,
    mainSplit: splitUsed,
    mvKV: s.mvKV,
    gridKV: s.gridKV,
    mainTransformersMVA: secInfo.map((x) => x.mva).filter(Boolean),
    svgMvar: s.svgMvar,
    hvBay: s.hvBay,
    grounding: s.grounding,
    protection: s.protection,
    dcSystem: s.dcSystem,
  };
  const description = `${nSk} power blocks, each with ${nC} battery containers (${fmtN(bat.eC, 2)} MWh ${s.chemistry}) and one MV power station (${per} × ${fmtN(pcsMW, 2)} MW PCS, transformer, MV switchgear), on ${nFeeders} ${s.mvKV} kV feeders` +
    (s.gridKV !== s.mvKV ? (splitUsed ? `, ${nSec > 1 ? nSec + ' split-winding main transformers' : 'a split-winding main transformer'} ${s.mvKV}/${s.mvKV}/${s.gridKV} kV, each feeding two ${s.mvKV} kV busbar sections` : `, ${nSec > 1 ? nSec + ' main transformers' : 'a main transformer'} ${s.mvKV}/${s.gridKV} kV`) : '') + (s.svgMvar ? `, a STATCOM of ${fmtN(s.svgMvar)} Mvar` : '') + extrasText(s) + `${s.ems ? ', the EMS' : ''} and a ${s.gridKV} kV grid connection${hvText(s)}.`;
  return { equipment, connections, summary, description };
}

function hvText(s) {
  if (!s.hvBay) return '';
  return s.hvSwitchgear === 'gis' ? ' through gas-insulated switchgear (GIS)' + (s.buildings ? ' in a GIS hall' : '') : ' through an HV switchyard bay';
}

/** Footprint [x0, x1, z0, z1] of a placed piece of equipment, in station coordinates. */
function footprint(e) {
  const def = getEquipmentType(e.type);
  const p = resolveParams(def, e.params || {});
  const size = typeof def.size === 'function' ? def.size(p) : def.size;
  const c = !def.center ? [0, size[1] / 2, 0] : typeof def.center === 'function' ? def.center(p) : def.center;
  const a = ((e.rot || 0) * Math.PI) / 180;
  const xs = [];
  const zs = [];
  for (const dx of [-0.5, 0.5]) for (const dz of [-0.5, 0.5]) {
    const lx = c[0] + dx * size[0];
    const lz = c[2] + dz * size[2];
    xs.push(e.at[0] + lx * Math.cos(a) + lz * Math.sin(a));
    zs.push(e.at[2] - lx * Math.sin(a) + lz * Math.cos(a));
  }
  return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
}

/**
 * See-through buildings around the indoor equipment: a GIS hall around each
 * GIS, a switch room around each MV switchgear, a control room around the EMS,
 * protection panels and DC system. Margins: [-x, +x, -z, +z] in meters.
 */
function addBuildings(s, equipment) {
  const room = (id, label, members, margin, params) => {
    if (!members.length) return;
    const f = members.map(footprint);
    const x0 = Math.min(...f.map((q) => q[0])) - margin[0];
    const x1 = Math.max(...f.map((q) => q[1])) + margin[1];
    const z0 = Math.min(...f.map((q) => q[2])) - margin[2];
    const z1 = Math.max(...f.map((q) => q[3])) + margin[3];
    equipment.push({ id, type: 'building', label, at: [r2((x0 + x1) / 2), 0, r2((z0 + z1) / 2)], params: only('building', { length: r2(x1 - x0), width: r2(z1 - z0), ...params }) });
  };
  for (const g of equipment.filter((e) => e.type === 'gis')) {
    const def = getEquipmentType('gis');
    const p = resolveParams(def, g.params || {});
    const [x0, x1, z0, z1, h] = p.hall;
    const sfx = g.id.slice(3);
    equipment.push({ id: 'GH' + sfx, type: 'building', label: 'GIS hall' + (sfx ? ' ' + sfx : ''), at: [r2(g.at[0] + (x0 + x1) / 2), 0, r2(g.at[2] + (z0 + z1) / 2)], params: only('building', { use: 'gis-hall', length: r2(x1 - x0), width: r2(z1 - z0), height: h, faultKA: p.breakingKA }) });
  }
  for (const w of equipment.filter((e) => e.type === 'switchgear')) {
    const sfx = w.id.slice(3);
    const v = w.params?.voltage ?? getEquipmentType('switchgear').params.voltage.default;
    // the panel doors face -x: a wide operating aisle there for pulling out the breaker trucks
    room('SR' + sfx, `${fmtN(v / 1000)} kV switch room${sfx ? ' ' + sfx : ''}`, [w], [2.0, 1.0, 1.0, 1.0], { use: 'switch-room', height: 4.5, faultKA: 31.5 });
  }
  const sec = equipment.filter((e) => ['ems', 'protection-panels', 'dc-system'].includes(e.type));
  room('CR', 'Control room', sec, [1.3, 1.3, 1.3, 1.3], { use: 'control-room', height: 3.6, faultKA: 10 });
}

function extrasText(s) {
  const x = [];
  if (s.grounding === 'resistor') x.push('a grounding transformer with a neutral resistor');
  if (s.grounding === 'neutral') x.push(`a neutral grounding reactor at the main transformer's ${fmtN(s.mvKV)} kV star point`);
  if (s.protection) x.push('protection and metering panels');
  if (s.dcSystem) x.push('a station DC system');
  return x.length ? ', ' + x.join(', ') : '';
}

/* ------------- separate PCS and step-up transformers (small sites) ------------- */

function designString(s, notes) {
  if (s.mainSplit) notes.push('A split-winding main transformer needs power blocks with several MV feeders (architecture "mv-skid"): this small station keeps one MV winding.');
  const dc = s.architecture === 'dc-coupled';
  const pcsWant = clamp(s.pcsMW > 0 ? s.pcsMW : dc ? 5 : 2.5, 0.5, 8);
  const nPCS = Math.max(1, Math.ceil(s.powerMW / pcsWant - 1e-9));
  const pcsMW = r3(clamp(s.powerMW / nPCS, 0.05, 8));
  if (Math.abs(pcsMW - pcsWant) > 0.01) notes.push(`PCS power set to ${fmtN(pcsMW, 2)} MW so that ${nPCS} PCS give ${fmtN(s.powerMW)} MW.`);
  const bat = batteryPlan(s, nPCS, notes);
  const V = s.mvKV * 1000;
  const pcsParams = only('pcs', { pMaxMW: pcsMW, ratedMVA: r3(pcsMW * 1.1) });
  const perTx = dc ? 1 : 2;
  const nTx = Math.ceil(nPCS / perTx);
  const groupPitch = Math.max(14, bat.k > 1 && perTx === 1 ? 4 + bat.k * 3.2 : 14);
  const combine = bat.k > 1;
  const pcsX = -13;
  const cbX = -17.5;
  const equipment = [];
  const connections = [];
  let pi = 0;
  for (let g = 0; g < nTx; g++) {
    const zc = (g - (nTx - 1) / 2) * groupPitch;
    const inGroup = Math.min(perTx, nPCS - pi);
    const tId = `T${g + 1}`;
    const tParams = only('transformer', { ratedMVA: up(NICE_MVA, inGroup * pcsMW * 1.1), hvVoltage: V, lvWindings: inGroup === 2 ? 2 : 1 });
    equipment.push({ id: tId, type: 'transformer', at: [-5, 0, r2(zc)], ...(Object.keys(tParams).length ? { params: tParams } : {}) });
    for (let q = 0; q < inGroup; q++) {
      pi++;
      const pz = inGroup === 2 ? zc + (q === 0 ? -2.5 : 2.5) : zc;
      const pId = `P${pi}`;
      equipment.push({ id: pId, type: 'pcs', at: [pcsX, 0, r2(pz)], ...(Object.keys(pcsParams).length ? { params: pcsParams } : {}) });
      connections.push({ from: `${pId}.ac`, to: inGroup === 2 ? `${tId}.lv${q + 1}` : `${tId}.lv` });
      if (combine) {
        const cbId = `CB${pi}`;
        equipment.push({ id: cbId, type: 'dc-combiner', at: [cbX, 0, r2(pz)], params: only('dc-combiner', { inputs: bat.k }) });
        connections.push({ from: `${cbId}.out`, to: `${pId}.dc` });
        for (let j = 0; j < bat.k; j++) {
          const bId = `B${pi}-${j + 1}`;
          // containers in a row, end to end, left of the combiner
          const bx = cbX - 2.4 - (bat.length + 0.4) / 2 - j * (bat.length + 1.2);
          equipment.push({ id: bId, type: 'battery-container', at: [r2(bx), 0, r2(pz)], ...(Object.keys(bat.params).length ? { params: bat.params } : {}) });
          connections.push({ from: `${bId}.dc`, to: `${cbId}.in${j + 1}` });
        }
      } else {
        const bId = `B${pi}`;
        equipment.push({ id: bId, type: 'battery-container', at: [-22, 0, r2(pz)], ...(Object.keys(bat.params).length ? { params: bat.params } : {}) });
        connections.push({ from: `${bId}.dc`, to: `${pId}.dc` });
      }
    }
  }
  const hasSvg = s.svgMvar > 0;
  const feeders = nTx + (hasSvg ? 1 : 0);
  const totalMVA = nPCS * pcsMW * 1.1 + s.svgMvar;
  const gnd = s.grounding === 'resistor';
  const swgLen = switchgearLength(feeders, true, true, 1, gnd);
  const swgX = 6.2;
  const busA = up(BUSBAR_A, ((totalMVA * 1e6) / (SQRT3 * V)) * 1.15);
  equipment.push({ id: 'SWG', type: 'switchgear', at: [swgX, 0, 0], params: only('switchgear', { feeders, gnd, voltage: V, busbarCurrent: busA }) });
  if (gnd) {
    equipment.push({ id: 'GT', type: 'grounding-transformer', at: [r2(swgX + 5), 0, r2(-(swgLen / 2 + 3.5))], params: only('grounding-transformer', { voltage: V }) });
    connections.push({ from: 'SWG.gnd', to: 'GT.hv' });
  }
  for (let g = 0; g < nTx; g++) connections.push({ from: `T${g + 1}.hv`, to: `SWG.f${g + 1}` });
  const a = auxSize(s, bat.count);
  equipment.push({ id: 'AUX', type: 'aux-transformer', at: [swgX, 0, r2(-(swgLen / 2 + 3.5))], params: only('aux-transformer', { ratedKVA: a.ratedKVA, loadKW: a.loadKW, hvVoltage: V }) });
  connections.push({ from: 'SWG.aux', to: 'AUX.hv' });
  if (s.ems) equipment.push({ id: 'EMS', type: 'ems', at: [swgX, 0, r2(swgLen / 2 + 4)] });
  secondaryRow(s, equipment, swgLen / 2 + (s.ems ? 5.7 : 3), swgX, 0, feeders);
  if (hasSvg) {
    equipment.push({ id: 'SVG', type: 'svg', at: [r2(swgX + 9), 0, r2(swgLen / 2 + 7)], params: only('svg', { ratedMvar: s.svgMvar, voltage: V }) });
    connections.push({ from: 'SVG.ac', to: `SWG.f${feeders}` });
  }
  let mtMVA = 0;
  if (s.gridKV !== s.mvKV) {
    mtMVA = hvChain(s, equipment, connections, { mva: totalMVA, x0: swgX + 8, z: 0, mtId: 'MT', gridId: 'GRID', sfx: '' }).mva;
    connections.push({ from: 'SWG.line', to: 'MT.lv' });
  } else {
    equipment.push({ id: 'GRID', type: 'grid', at: [17, 0, 0], params: gridParams(s) });
    connections.push({ from: 'SWG.line', to: 'GRID.line' });
  }
  const summary = {
    architecture: s.architecture,
    powerMW: r2(nPCS * pcsMW),
    energyMWh: r2(bat.count * bat.eC),
    durationH: r2((bat.count * bat.eC) / (nPCS * pcsMW)),
    containers: bat.count,
    containerMWh: bat.eC,
    containersPerPCS: bat.k,
    pcs: nPCS,
    pcsMW,
    stepUpTransformers: nTx,
    feeders,
    sections: 1,
    mvKV: s.mvKV,
    gridKV: s.gridKV,
    mainTransformersMVA: mtMVA ? [mtMVA] : [],
    svgMvar: s.svgMvar,
    hvBay: s.hvBay,
    grounding: s.grounding,
    protection: s.protection,
    dcSystem: s.dcSystem,
  };
  const description = `${bat.count} battery containers (${fmtN(bat.eC, 2)} MWh ${s.chemistry})${combine ? ` on ${nPCS} DC combiners` : ''}, ${nPCS} PCS of ${fmtN(pcsMW, 2)} MW, ${nTx} step-up transformer${nTx > 1 ? 's' : ''} 0.69/${s.mvKV} kV, a ${s.mvKV} kV switchgear` +
    (s.gridKV !== s.mvKV ? `, a main transformer ${s.mvKV}/${s.gridKV} kV` : '') + (hasSvg ? `, a STATCOM of ${fmtN(s.svgMvar)} Mvar` : '') + `, the auxiliary supply` + extrasText(s) + `${s.ems ? ', the EMS' : ''} and a ${s.gridKV} kV grid connection${hvText(s)}.`;
  return { equipment, connections, summary, description };
}
