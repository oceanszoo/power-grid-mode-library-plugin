/**
 * The station rules, written down as tests.
 *
 * Every rule has an id, a group and a one-line text. runStationRules(model)
 * runs them all on a StationModel and returns one result per rule:
 *   { id, group, title, status: 'pass'|'fail'|'warn'|'skip', details: string[] }
 * 'fail' breaks a rule. 'warn' is legal but worth a look.
 *
 * The same list is printed in skills/power-grid-library/reference/rules.md
 * (rulesMarkdown()). No DOM, no three.js.
 */
import { listEquipmentTypes } from './registry.js';
import { fmtVoltage } from './units.js';

export const RULE_GROUPS = Object.freeze({
  library: 'Library: every piece of equipment comes from the library',
  connection: 'Connection rules',
  path: 'Power path: battery → PCS → transformer → switchgear → grid',
  control: 'Control and grounding',
});

/** The rules. `codes` are the model.validate() issue codes that break a rule. */
export const STATION_RULES = Object.freeze([
  { id: 'L1', group: 'library', title: 'Every equipment type is a type from the library', codes: ['unknown-type', 'type-error'], explain: 'Only registered types (see the catalog) may be placed. A type the library does not know has no 3D model, no ports and no electrical model.' },
  { id: 'L2', group: 'library', title: 'Every equipment id is unique', codes: ['duplicate-id'], explain: 'Connections and slides find equipment by id.' },
  { id: 'L3', group: 'library', title: 'Parameters are known to the type and inside their limits', codes: ['param'], level: 'warn', explain: 'Unknown parameters are ignored and values outside the limits are clipped, so the model may differ from what was asked.' },
  { id: 'L4', group: 'library', title: 'The station holds only library data: no unknown fields, no hand-made objects', codes: ['repeat', 'expr', 'template', 'exception', 'layout'], explain: 'A layout has only the fields of the station format (format, name, description, vars, defaults, templates, equipment, connections, control, site, generator). Geometry is never written by hand: it comes from the equipment type.' },
  { id: 'C1', group: 'connection', title: 'Both ends of every connection exist (equipment id and port)', codes: ['unknown-equipment', 'unknown-port', 'self'], explain: 'A connection goes from one port of one piece of equipment to a port of another piece.' },
  { id: 'C2', group: 'connection', title: 'Port kinds match: DC to DC, AC to AC, data to data', codes: ['kind-mismatch'], explain: 'DC and AC are joined only through a PCS (inverter); data ports only connect to data ports.' },
  { id: 'C3', group: 'connection', title: 'Voltages match: AC within 10 % (warning above 3 %), DC voltage windows overlap', codes: ['voltage-mismatch', 'dc-window'], warnCodes: ['voltage-tolerance', 'dc-window-partial'], explain: 'Different AC voltages need a transformer between them. A battery and its PCS need overlapping DC voltage windows.' },
  { id: 'C4', group: 'connection', title: 'The connection type fits: cable or busbar for DC and AC, overhead line for AC only, data link for data', codes: ['connection-type', 'connection-kind'], explain: 'Connection types: cable, busbar, overhead, data.' },
  { id: 'C5', group: 'connection', title: 'One cable per power port; several cables meet at a busbar, combiner or switchgear', codes: ['port-overused'], warnCodes: ['duplicate-link'], explain: 'A power port takes one connection. Use a DC combiner, switchgear or a busbar to join several cables.' },
  { id: 'C6', group: 'connection', title: 'No dangling ports: every required power port is connected', codes: ['unused-ports'], explain: 'Ports marked optional (spare panels, auxiliary outputs) may stay free.' },
  { id: 'C7', group: 'connection', title: 'Cables are big enough for the current behind them', codes: [], warnCodes: ['cable-small'], explain: 'Missing conductor sizes are chosen automatically; a size given by hand must carry the rated current.' },
  { id: 'P1', group: 'path', title: 'One grid connection, and every power device is connected to it (no islands)', codes: ['no-grid', 'island'], warnCodes: ['multi-grid'], explain: 'Equipment that cannot reach the grid carries no power.' },
  { id: 'P2', group: 'path', title: 'Every battery is connected to a PCS, and every PCS has a battery', codes: ['battery-unconnected', 'no-battery'], explain: 'A PCS without a battery (except a STATCOM) cannot store energy; a battery without a PCS cannot reach the AC side.' },
  { id: 'P3', group: 'path', title: 'Order on every power path: battery → (DC combiner) → PCS → transformer → switchgear → … → grid, DC only before the PCS', codes: [], explain: 'Each battery has exactly one PCS on its way to the grid. Everything before the PCS is DC, everything after it is AC.' },
  { id: 'P4', group: 'path', title: 'Voltage changes only inside a transformer, and rises toward the grid', codes: [], explain: 'A bus or a cable never changes the voltage. On the way from the PCS to the grid the voltage goes up (for example 0.69 kV → 34.5 kV → 138 kV).' },
  { id: 'P5', group: 'path', title: 'A circuit breaker between every PCS (and STATCOM) and the grid', codes: [], explain: 'Every converter can be switched off and protected: a switchgear panel or a switchyard bay breaker is on its way to the grid.' },
  { id: 'P6', group: 'path', title: 'Transformers are not overloaded by the PCS below them', codes: [], warnCodes: ['transformer-overload'], explain: 'The rated power of the PCS fed through a transformer should not exceed its MVA rating.' },
  { id: 'P7', group: 'path', title: 'No closed loops (a loop needs a normally-open point)', codes: [], warnCodes: ['loop'], explain: 'Storage stations are radial networks.' },
  { id: 'G1', group: 'control', title: 'One EMS with a data link to every PCS', codes: [], warnCodes: ['no-ems', 'multi-ems', 'not-controlled'], explain: 'The EMS sends the set-points; a PCS without a link only follows the station set-point.' },
  { id: 'G2', group: 'control', title: 'The MV network is grounded (a neutral reactor at the main transformer, or a grounding transformer)', codes: [], explain: 'The MV collection system needs a grounded neutral; the PCS cannot provide one. US practice: a grounded wye-wye main transformer with a buried delta tertiary (YNyn0d1) and a neutral grounding reactor at its MV star point (X0), sized to keep the system effectively grounded. When every MV winding is delta (for example a YNd1 main transformer and Dyn1 unit transformers), a grounding (zig-zag) transformer with a neutral resistor gives the system a neutral.' },
]);

/** Allowed fields of the station format (schema/station.schema.json). */
export const LAYOUT_FIELDS = Object.freeze({
  top: ['$schema', 'format', 'name', 'description', 'vars', 'defaults', 'templates', 'equipment', 'connections', 'control', 'site', 'generator'],
  equipment: ['id', 'type', 'use', 'at', 'rot', 'label', 'params', 'vars', 'tags', 'repeat', 'columns', 'if'],
  connection: ['id', 'from', 'to', 'label', 'type', 'spec', 'via', 'repeat', 'if', 'route'],
});

const short = (list, n = 8) => (list.length > n ? [...list.slice(0, n), `… and ${list.length - n} more`] : list);
const kv = (v) => (v ? fmtVoltage(v) : '?');

/** Raw layout fields that the station format does not have (hand-made objects, typos). */
export function unknownLayoutFields(layout) {
  const out = [];
  if (!layout || typeof layout !== 'object' || Array.isArray(layout)) return ['The station is not a JSON object.'];
  for (const k of Object.keys(layout)) if (!LAYOUT_FIELDS.top.includes(k)) out.push(`station field "${k}" is not part of the station format`);
  const check = (items, allowed, what) => {
    if (items == null) return;
    if (!Array.isArray(items)) { out.push(`"${what}" must be a list`); return; }
    items.forEach((it, i) => {
      if (!it || typeof it !== 'object') { out.push(`${what}[${i}] is not an object`); return; }
      for (const k of Object.keys(it)) if (!allowed.includes(k)) out.push(`${what} "${it.id ?? i}" has field "${k}", which is not part of the station format`);
    });
  };
  check(layout.equipment, LAYOUT_FIELDS.equipment, 'equipment');
  check(layout.connections, LAYOUT_FIELDS.connection, 'connection');
  for (const [name, t] of Object.entries(layout.templates || {})) {
    check(t?.equipment, LAYOUT_FIELDS.equipment, `template ${name}: equipment`);
    check(t?.connections, LAYOUT_FIELDS.connection, `template ${name}: connection`);
  }
  return out;
}

/** The power path of one piece of equipment up to the grid: nodes and the connections between them. */
function pathToGrid(topo, start) {
  const nodes = [start];
  const conns = [];
  let n = start;
  const seen = new Set([n]);
  while (topo.parent.has(n)) {
    const c = topo.parent.get(n);
    const other = c.from.inst === n ? c.to.inst : c.from.inst;
    if (seen.has(other)) break;
    conns.push(c);
    nodes.push(other);
    seen.add(other);
    n = other;
  }
  return { nodes, conns, reachesGrid: n.role === 'grid' };
}

const portOn = (c, inst) => (c.from.inst === inst ? c.from.port : c.to.port);

/** Where the path turns DC into AC (index into nodes), -1 when it never does. */
const conversionIndex = (p) => p.conns.findIndex((c, k) => k > 0 && p.conns[k - 1].kind === 'dc' && c.kind === 'ac');
/** A converter that power only passes through on the AC side (the loop-feed MV switchgear of an MV skid). */
const passThrough = (p, k) => p.nodes[k].role === 'converter' && k > 0 && k < p.conns.length && p.conns[k - 1].kind === 'ac' && p.conns[k].kind === 'ac';

/** Checks one storage path: order, DC/AC sides, voltage steps. Returns problems for P3 and P4. */
function checkPath(p) {
  const p3 = [];
  const p4 = [];
  const name = p.nodes.map((n) => n.id).join(' → ');
  const turns = p.conns.map((c, k) => (k > 0 && p.conns[k - 1].kind === 'dc' && c.kind === 'ac' ? k : -1)).filter((k) => k >= 0);
  if (turns.length !== 1 || p.conns[0]?.kind !== 'dc') {
    p3.push(`${name}: ${turns.length ? turns.length + ' DC/AC conversions' : 'no DC to AC conversion'} on the path (exactly one PCS is needed)`);
    return { p3, p4 };
  }
  const ci = turns[0];
  const conv = p.nodes[ci];
  if (conv.role !== 'converter') p3.push(`${name}: DC turns into AC at ${conv.id} (${conv.def.name}), which is not a PCS`);
  p.conns.forEach((c, k) => {
    if (k >= ci && c.kind !== 'ac') p3.push(`${name}: ${c.from.id}.${c.from.port} – ${c.to.id}.${c.to.port} is ${c.kind.toUpperCase()} after the PCS ${conv.id}`);
  });
  for (let k = 1; k < ci; k++) {
    if (p.nodes[k].role !== 'bus') p3.push(`${name}: ${p.nodes[k].id} (${p.nodes[k].def.name}) sits on the DC side between the battery and the PCS`);
  }
  for (let k = ci + 1; k < p.nodes.length - 1; k++) {
    const r = p.nodes[k].role;
    if (r !== 'transformer' && r !== 'bus' && !passThrough(p, k)) p3.push(`${name}: ${p.nodes[k].id} (${p.nodes[k].def.name}, role ${r}) cannot carry the station power`);
  }
  // voltage steps on the AC side
  for (let k = ci + 1; k < p.conns.length; k++) {
    const v0 = p.conns[k - 1].voltage;
    const v1 = p.conns[k].voltage;
    if (!v0 || !v1) continue;
    const ratio = v1 / v0;
    if (Math.abs(ratio - 1) <= 0.03) continue;
    const at = p.nodes[k];
    if (at.role !== 'transformer') p4.push(`${name}: the voltage changes from ${kv(v0)} to ${kv(v1)} at ${at.id} (${at.def.name}), which is not a transformer`);
    else if (ratio < 1) p4.push(`${name}: the voltage falls from ${kv(v0)} to ${kv(v1)} at ${at.id} on the way to the grid`);
  }
  return { p3, p4 };
}

/** Readable kind of path, e.g. "battery-container → pcs → transformer → switchgear → grid". */
function signature(p) {
  const out = [];
  p.nodes.forEach((n, k) => {
    const t = passThrough(p, k) ? `(MV switch of other ${n.type})` : n.type;
    if (out[out.length - 1] !== t) out.push(t);
  });
  return out.join(' → ');
}

function voltageSteps(p) {
  const ci = conversionIndex(p);
  const steps = [];
  let last = null;
  for (let k = Math.max(ci, 0); k < p.conns.length; k++) {
    const v = p.conns[k].voltage;
    if (last == null || Math.abs(v / last - 1) > 0.03) steps.push(k === ci ? kv(v) : `${kv(v)} (${p.nodes[k].id})`);
    last = v;
  }
  return steps.join(' → ');
}

/** Lowercase or uppercase winding letter of a vector group for the MV side. */
function mvWindingGrounded(t, mvLo, mvHi) {
  const vg = String(t.params.vectorGroup || '');
  const m = /^([A-Z]+)(?:\s*)([a-z]+)/.exec(vg.replace(/\d+/g, ''));
  if (!m) return false;
  const hvMV = t.params.hvVoltage >= mvLo && t.params.hvVoltage <= mvHi;
  const lvMV = t.params.lvVoltage >= mvLo && t.params.lvVoltage <= mvHi;
  return (hvMV && /N/.test(m[1])) || (lvMV && /n/.test(m[2]));
}

/**
 * Runs every station rule on a StationModel.
 * @returns {{id:string, group:string, title:string, status:'pass'|'fail'|'warn'|'skip', details:string[]}[]}
 */
export function runStationRules(model, o = {}) {
  const issues = model.validate();
  const results = new Map(STATION_RULES.map((r) => [r.id, { id: r.id, group: r.group, title: r.title, status: 'pass', details: [] }]));
  const hit = (id, status, detail) => {
    const r = results.get(id);
    if (status === 'fail' || (status === 'warn' && r.status === 'pass')) r.status = status;
    if (detail) r.details.push(detail);
  };
  const byCode = new Map();
  for (const rule of STATION_RULES) {
    for (const c of rule.codes) byCode.set(c, [rule.id, rule.level || 'fail']);
    for (const c of rule.warnCodes || []) byCode.set(c, [rule.id, 'warn']);
  }
  for (const i of issues) {
    const m = byCode.get(i.code);
    if (m) hit(m[0], m[1], i.message);
    else if (i.level === 'error') hit('L4', 'fail', i.message);
  }
  // L4: raw layout fields
  if (o.rawLayout) for (const msg of short(unknownLayoutFields(o.rawLayout), 12)) hit('L4', 'fail', msg);

  const eq = [...model.equipment.values()];
  const types = new Set(listEquipmentTypes().map((d) => d.type));
  const used = [...new Set(eq.map((e) => e.type))];
  if (results.get('L1').status === 'pass') results.get('L1').details.push(`${eq.length} pieces of equipment, ${used.length} library types: ${used.filter((t) => types.has(t)).join(', ')}`);

  // power paths
  const topo = model.topology();
  const storages = eq.filter((e) => e.role === 'storage');
  const signatures = new Map();
  const p3 = [];
  const p4 = [];
  const steps = new Map();
  for (const s of storages) {
    if (!topo.energized.has(s)) continue;
    const p = pathToGrid(topo, s);
    if (!p.reachesGrid) continue;
    const r = checkPath(p);
    p3.push(...r.p3);
    p4.push(...r.p4);
    const sig = signature(p);
    if (!signatures.has(sig)) signatures.set(sig, { example: p.nodes.map((n) => n.id).join(' → '), count: 0 });
    signatures.get(sig).count++;
    const st = voltageSteps(p);
    steps.set(st, (steps.get(st) || 0) + 1);
  }
  const checked = [...signatures.values()].reduce((a, v) => a + v.count, 0);
  if (!storages.length || !checked) {
    for (const id of ['P3', 'P4']) { results.get(id).status = 'skip'; results.get(id).details.push(storages.length ? 'No battery reaches the grid yet (see P1).' : 'No battery in this station.'); }
  }
  for (const d of short(p3)) hit('P3', 'fail', d);
  for (const d of short(p4)) hit('P4', 'fail', d);
  if (checked && !p3.length) for (const [sig, v] of signatures) results.get('P3').details.push(`${v.count} path${v.count > 1 ? 's' : ''}: ${sig} (for example ${v.example})`);
  if (checked && !p4.length) for (const [st, n] of steps) results.get('P4').details.push(`${n} path${n > 1 ? 's' : ''}: ${st}`);

  // P5: a breaker between every converter and the grid
  const noBreaker = [];
  for (const conv of eq.filter((e) => e.role === 'converter')) {
    if (!topo.energized.has(conv)) continue;
    const p = pathToGrid(topo, conv);
    if (!p.reachesGrid) continue;
    const ok = p.conns.some((c) => c.from.inst.breakers.has(c.from.port) || c.to.inst.breakers.has(c.to.port));
    if (!ok) noBreaker.push(`${conv.id} (${conv.def.name}): no breaker on ${p.nodes.map((n) => n.id).join(' → ')}`);
  }
  for (const d of short(noBreaker)) hit('P5', 'fail', d);
  if (!noBreaker.length) {
    const n = eq.filter((e) => e.role === 'converter' && topo.energized.has(e)).length;
    if (n) results.get('P5').details.push(`${n} converter${n > 1 ? 's' : ''} switched by a breaker`);
    else { results.get('P5').status = 'skip'; results.get('P5').details.push('No converter connected to the grid.'); }
  }

  // G2: MV grounding when there is a main transformer to a grid above 52 kV
  const mvLo = 1000, mvHi = 52000;
  const tx = eq.filter((e) => e.role === 'transformer');
  const main = tx.filter((t) => t.params.hvVoltage > mvHi && t.params.lvVoltage >= mvLo);
  if (!main.length) {
    results.get('G2').status = 'skip';
    results.get('G2').details.push('No main transformer: the MV network belongs to the grid, which grounds it.');
  } else {
    const mvTx = tx.filter((t) => (t.params.hvVoltage >= mvLo && t.params.hvVoltage <= mvHi) || (t.params.lvVoltage >= mvLo && t.params.lvVoltage <= mvHi));
    const grounded = mvTx.filter((t) => mvWindingGrounded(t, mvLo, mvHi));
    const gts = eq.filter((e) => e.type === 'grounding-transformer' && topo.energized.has(e));
    const ngr = main.filter((t) => t.electrical.mvNeutral && topo.energized.has(t));
    if (gts.length) results.get('G2').details.push(`Grounding transformer ${gts.map((g) => g.id).join(', ')} with ${gts.map((g) => `${g.params.faultCurrentA} A`).join(', ')} neutral resistor`);
    if (ngr.length) {
      results.get('G2').details.push(...ngr.map((t) => {
        const n = t.electrical.mvNeutral;
        const If = n.If >= 1000 ? `${(n.If / 1000).toFixed(1)} kA` : `${Math.round(n.If)} A`;
        return `${t.id} (${t.params.vectorGroup}): MV neutral grounded through a ${n.ohms.toFixed(2)} Ω ${n.kind}, ground fault ${If}, X0/X1 ${n.x0x1.toFixed(1)}: ${n.effective ? 'effectively grounded' : 'not effectively grounded, healthy phases up to ' + n.factor.toFixed(2) + ' pu'}`;
      }));
    }
    if (!gts.length && !ngr.length && grounded.length) results.get('G2').details.push(`Grounded star point: ${grounded.map((t) => `${t.id} (${t.params.vectorGroup})`).join(', ')}`);
    else if (!gts.length && !ngr.length) hit('G2', 'warn', `Every MV winding is delta (${main.map((t) => `${t.id} ${t.params.vectorGroup}`).join(', ')}) and there is no grounding transformer: a ground fault cannot be found or limited.`);
  }

  // short "pass" notes
  const conns = model.connections.filter((c) => c.valid);
  const note = (id, text) => { const r = results.get(id); if (r.status === 'pass' && !r.details.length) r.details.push(text); };
  const kinds = { dc: 0, ac: 0, data: 0 };
  for (const c of conns) kinds[c.kind] = (kinds[c.kind] || 0) + 1;
  note('C1', `${conns.length} connections: ${kinds.dc} DC, ${kinds.ac} AC, ${kinds.data} data`);
  const grids = eq.filter((e) => e.role === 'grid');
  note('P1', grids.length ? `Grid ${grids[0].id} at ${kv(grids[0].params.voltage)}; all power equipment connected` : '');
  note('P2', `${storages.length} batteries, ${eq.filter((e) => e.role === 'converter' && e.electrical.needsStorage !== false && [...e.ports.values()].some((p) => p.kind === 'dc')).length} PCS with batteries`);
  return [...results.values()].map((r) => ({ ...r, details: r.details.filter(Boolean) }));
}

/** The rules as a Markdown table (for the skill reference). */
export function rulesMarkdown() {
  const rows = [];
  for (const [g, gname] of Object.entries(RULE_GROUPS)) {
    rows.push(`\n### ${gname}\n`, '| Rule | What is checked | Why |', '|---|---|---|');
    for (const r of STATION_RULES.filter((x) => x.group === g)) rows.push(`| ${r.id} | ${r.title}${r.level === 'warn' || (!r.codes.length && r.warnCodes) ? ' *(warning)*' : ''} | ${r.explain} |`);
  }
  return rows.join('\n');
}
