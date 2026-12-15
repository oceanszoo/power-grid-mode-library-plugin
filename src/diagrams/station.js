/**
 * Diagrams that come from the station itself: the single-line diagram of a
 * layout (from: "station") and the ratings a P-Q diagram can take from it
 * (S: "station"). Pure functions of a StationModel, used by the lecture
 * runtime (live diagrams), the self-check and the tools. No DOM.
 */
import { StationModel } from '../core/model.js';
import { resolveUse } from './library.js';

/** Symbol, voltage levels and a short name of each equipment type in a single-line diagram. */
const LOOK = {
  grid: { symbol: 'grid', name: 'Grid' },
  'hv-bay': { symbol: 'disconnector', name: 'HV bay' },
  gis: { symbol: 'bus', name: 'GIS' },
  transformer: { symbol: 'transformer', name: 'Transformer' },
  switchgear: { symbol: 'bus', name: 'MV switchgear' },
  pcs: { symbol: 'converter', name: 'PCS' },
  'mv-skid': { symbol: 'converter', name: 'MV skid' },
  'battery-container': { symbol: 'battery', name: 'Battery' },
  'dc-combiner': { symbol: 'bus', name: 'DC combiner' },
  svg: { symbol: 'svg', name: 'STATCOM' },
  'aux-transformer': { symbol: 'transformer', name: 'Auxiliary' },
  'grounding-transformer': { symbol: 'grounding', name: 'Grounding' },
  ems: { symbol: 'relay', name: 'EMS' },
  'protection-panels': { symbol: 'relay', name: 'Protection' },
  'dc-system': { symbol: 'relay', name: 'Station DC' },
};
const CONTROL = new Set(['ems', 'protection-panels', 'dc-system']);

const toModel = (m) => (m instanceof StationModel ? m : new StationModel(m));
const vclass = (v) => (v == null ? 'mv' : v <= 1000 ? 'lv' : v <= 52000 ? 'mv' : 'hv');
const levelOf = (c) => (c.kind === 'data' ? 'data' : c.kind === 'dc' ? 'dc' : c.vclass || vclass(c.voltage));

function rating(e) {
  try {
    const r = e.def.rated ? e.def.rated(e.params) : [];
    let v = String(r[0]?.[1] || '');
    if (v.includes('=')) v = v.slice(v.lastIndexOf('=') + 1);
    return v.split(/,| \(/)[0].trim();
  } catch {
    return '';
  }
}

/**
 * The single-line diagram of a station, from the grid down to the batteries,
 * as nodes and links of a "single-line" diagram. Identical units are folded:
 * leaf siblings of one type become one node ("2 × Battery"), a chain of units
 * of one type and more than `max` like branches become "+N more" nodes.
 * @param {object} station StationModel or layout
 * @param {{ max?: number, data?: boolean }} [o] max: like branches shown per bus (default 2); data: add EMS and protection with data links
 * @returns {{ nodes: object[], links: object[] }}
 */
export function stationSingleLine(station, o = {}) {
  const m = toModel(station);
  const max = Math.max(1, o.max ?? 2);
  const all = [...m.equipment.values()];
  const power = m.connections.filter((c) => c.kind !== 'data' && c.valid !== false && m.get(c.from.id) && m.get(c.to.id));
  const nb = new Map(all.map((e) => [e.id, []]));
  for (const c of power) {
    nb.get(c.from.id).push({ id: c.to.id, c });
    nb.get(c.to.id).push({ id: c.from.id, c });
  }
  // a tree from the grid
  const root = all.find((e) => e.type === 'grid') || all.find((e) => e.role === 'bus') || all.find((e) => !CONTROL.has(e.type));
  if (!root) return { nodes: [], links: [] };
  const parent = new Map([[root.id, null]]);
  const kids = new Map(all.map((e) => [e.id, []]));
  const q = [root.id];
  while (q.length) {
    const u = q.shift();
    for (const { id, c } of nb.get(u) || []) {
      if (parent.has(id)) continue;
      parent.set(id, { id: u, c });
      kids.get(u).push(id);
      q.push(id);
    }
  }
  const sig = (id) => `${m.get(id).type}(${kids.get(id).map(sig).sort().join(',')})`;
  const count = (id) => 1 + kids.get(id).reduce((a, k) => a + count(k), 0);
  const nodes = [];
  const links = [];
  const breakerOf = (c, pid) => {
    // the breaker at the upstream end first (the switchgear feeder, not the unit's own switch)
    for (const end of c.from.id === pid ? [c.from, c.to] : [c.to, c.from]) {
      const e = m.get(end.id);
      if (e && e.breakers.has(end.port)) return `${e.id}.${end.port}`;
    }
    return undefined;
  };
  const nodeOf = (e, extra = {}) => {
    const look = LOOK[e.type] || { symbol: 'box', name: e.def?.name || e.type };
    const up = parent.get(e.id)?.c;
    const down = kids.get(e.id).map((k) => parent.get(k).c);
    const lvUp = up ? levelOf(up) : e.type === 'grid' ? vclass(e.params.voltage) : 'mv';
    const lvDown = down.length ? levelOf(down[0]) : lvUp;
    const r = rating(e);
    const n = { id: e.id, symbol: look.symbol, label: e.id, sub: [look.name, r].filter(Boolean).join(' · ').replace(/^(.{26}).+$/, '$1…'), level: lvUp, ref: e.id };
    if (look.symbol === 'transformer' || look.symbol === 'converter') n.level2 = lvDown;
    if (look.symbol === 'transformer' && e.params.hvVoltage && e.params.lvVoltage) { n.level = vclass(e.params.hvVoltage); n.level2 = vclass(e.params.lvVoltage); }
    if (e.type === 'battery-container' || e.type === 'dc-combiner') n.level = 'dc';
    if (e.type === 'pcs' || e.type === 'mv-skid') { n.level = 'dc'; n.level2 = lvUp; }
    if (e.type === 'switchgear') n.level = lvUp;
    if (e.type === 'grid') { n.label = 'Grid'; n.sub = r || e.id; }
    return { ...n, ...extra };
  };
  const linkOf = (pid, id, c) => {
    const l = { id: c.id, from: pid, to: id, level: levelOf(c) };
    const b = breakerOf(c, pid);
    if (b) l.breaker = b;
    return l;
  };
  const nameOf = (e) => (LOOK[e.type] || {}).name || e.def?.name || e.type;
  const place = (id) => {
    const e = m.get(id);
    nodes.push(nodeOf(e));
    const ngr = e.type === 'transformer' ? e.electrical.mvNeutral : null;
    if (ngr) {
      // the MV star point (X0) grounded through a neutral reactor or resistor: a branch of its own
      const nid = `${e.id}.X0`;
      nodes.push({ id: nid, symbol: ngr.kind, label: 'NGR', sub: `${ngr.kind === 'reactor' ? 'Neutral reactor' : 'Neutral resistor'} · ${ngr.ohms < 10 ? ngr.ohms.toFixed(2) : ngr.ohms.toFixed(1)} Ω`, level: vclass(e.params.lvVoltage), ref: `${e.id}:mv-neutral` });
      links.push({ id: nid, from: e.id, to: nid, level: vclass(e.params.lvVoltage) });
    }
    // children grouped by what hangs below them
    const groups = new Map();
    for (const k of kids.get(id)) {
      const s = sig(k);
      if (!groups.has(s)) groups.set(s, []);
      groups.get(s).push(k);
    }
    for (const g of groups.values()) {
      const first = m.get(g[0]);
      const c0 = parent.get(g[0]).c;
      if (first.type === e.type) {
        // a chain of one type (MV skids in series on a feeder): show the first, fold the rest
        let n = 0;
        const stack = [...g];
        while (stack.length) { const u = stack.pop(); if (m.get(u).type === e.type) n++; stack.push(...kids.get(u)); }
        const mid = `+${g[0]}`;
        nodes.push({ id: mid, symbol: 'box', label: `+${n} more`, sub: `${nameOf(e)} in series`, level: levelOf(c0), ref: g[0] });
        links.push(linkOf(id, mid, c0));
        continue;
      }
      if (!kids.get(g[0]).length && g.length > 1) {
        // identical end units: one node for all of them
        const mid = `${g[0]}…`;
        nodes.push(nodeOf(first, { id: mid, label: `${g[0]} … ${g[g.length - 1]}`, sub: `${g.length} × ${nameOf(first)}`, ref: g[0] }));
        links.push(linkOf(id, mid, c0));
        continue;
      }
      const show = g.length > max ? g.slice(0, max) : g;
      for (const k of show) { links.push(linkOf(id, k, parent.get(k).c)); place(k); }
      if (g.length > show.length) {
        const rest = g.slice(show.length);
        const n = rest.reduce((a, k) => a + count(k), 0);
        const mid = `+${rest[0]}`;
        nodes.push({ id: mid, symbol: 'box', label: `+${rest.length} more`, sub: `like these (${n} units)`, level: levelOf(parent.get(rest[0]).c), ref: rest[0] });
        links.push(linkOf(id, mid, parent.get(rest[0]).c));
      }
    }
  };
  place(root.id);
  if (o.data) {
    const shown = new Set(nodes.map((n) => n.ref).filter(Boolean));
    for (const e of all.filter((x) => CONTROL.has(x.type))) {
      nodes.push(nodeOf(e, { level: 'data' }));
      const seen = new Set();
      for (const c of m.connections.filter((x) => x.kind === 'data' && (x.from.id === e.id || x.to.id === e.id))) {
        const other = c.from.id === e.id ? c.to.id : c.from.id;
        const target = shown.has(other) ? nodes.find((n) => n.ref === other && n.id === other)?.id || nodes.find((n) => n.ref === other)?.id : null;
        if (!target || seen.has(target)) continue;
        seen.add(target);
        links.push({ id: c.id, from: e.id, to: target, level: 'data' });
      }
    }
  }
  return { nodes, links };
}

/** Rated apparent power S (MVA) and active power P (MW) of the converters of a station (for a P-Q diagram), and the energy E (MWh) of its batteries. */
export function stationRatings(station) {
  const m = toModel(station);
  let S = 0;
  let P = 0;
  let E = 0;
  for (const e of m.equipment.values()) {
    if (e.type === 'battery-container') E += +e.params?.energyMWh || 0;
    if (e.role !== 'converter') continue;
    S += e.electrical?.ratedMVA || 0;
    P += e.electrical?.pMaxMW || 0;
  }
  return { S: +S.toFixed(4), P: +P.toFixed(4), E: +E.toFixed(4) };
}

/**
 * A diagram with its station parts filled in: a ready-made diagram ("use")
 * becomes a diagram of its kind (works without a station too); a single-line diagram with
 * from: "station" gets the nodes and links of the station; a P-Q diagram with
 * S: "station" gets the converters' ratings. Other diagrams come back as they are.
 * @param {object} d diagram spec
 * @param {object|null} station StationModel or layout (null: nothing to fill in)
 */
export function resolveStationDiagram(d, station) {
  if (!d || typeof d !== 'object') return d;
  // a ready-made diagram of the diagram library ("use"): filled in from the station's unit, params or defaults
  if (d.use != null) d = resolveUse(d, station || null);
  if (!station) return d;
  if (d.kind === 'single-line' && d.from === 'station') {
    const g = stationSingleLine(station, { max: d.max, data: d.data });
    return { ...d, nodes: g.nodes, links: g.links };
  }
  if (d.kind === 'pq' && (d.S === 'station' || d.Pmax === 'station')) {
    const r = stationRatings(station);
    return { ...d, S: d.S === 'station' ? r.S : d.S, Pmax: d.Pmax === 'station' || d.Pmax == null ? r.P : d.Pmax };
  }
  return d;
}

/** Breakers of a station as "ID.port" strings. */
export function stationBreakers(station) {
  const m = toModel(station);
  const out = new Set();
  for (const e of m.equipment.values()) for (const p of e.breakers) out.add(`${e.id}.${p}`);
  return out;
}
