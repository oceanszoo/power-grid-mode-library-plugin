/**
 * StationModel: the equipment, ports and connections of one station, plus
 * validation and network topology. No three.js here.
 */
import { getEquipmentType, resolveParams, typeSize, typeCenter, resolveParts, parsePartRef } from './registry.js';
import { resolvePorts, checkLink } from './ports.js';
import { expandLayout, rotateY } from './layout.js';
import { CONNECTION_TYPES, defaultConnectionType, sizeConnection } from './connections.js';
import { routePorts, pathLength } from './routing.js';
import { fmt, fmtVoltage, SQRT3 } from './units.js';

const POWER_ROLES = new Set(['grid', 'bus', 'transformer', 'converter', 'storage', 'load']);

/** One piece of equipment placed in a station. */
export class EquipmentInstance {
  constructor(spec, def, params) {
    this.id = spec.id;
    this.type = spec.type;
    this.def = def;
    this.label = spec.label || null;
    this.tags = spec.tags || [];
    this.at = spec.at;
    this.rot = spec.rot || 0;
    this.params = params;
    this.size = typeSize(def, params);
    this.center = typeCenter(def, params, this.size);
    this.ports = new Map(resolvePorts(def, params).map((p) => [p.id, p]));
    this.links = new Map(); // portId -> Connection[]
    this.electrical = def.electrical(params) || {};
    this.breakers = new Set(def.breakers(params) || []);
    this.role = def.role;
    this.state = null; // filled by the simulator
  }

  get name() {
    return this.label || this.id;
  }

  /** Sub-devices of this equipment (see resolveParts), computed once. */
  get parts() {
    if (!this._parts) this._parts = resolveParts(this.def, this.params);
    return this._parts;
  }

  /** One sub-device by id, or null. */
  part(id) {
    return this.parts.find((x) => x.id === id) || null;
  }

  /** World position and direction of a port. */
  worldPort(portId) {
    const p = this.ports.get(portId);
    if (!p) return null;
    const r = rotateY(p.position, this.rot);
    const n = rotateY(p.normal, this.rot);
    const out = { ...p, position: [this.at[0] + r[0], this.at[1] + r[1], this.at[2] + r[2]], normal: n };
    if (p.exit) out.exit = rotateY(p.exit, this.rot);
    return out;
  }

  /** World position of a local point. */
  toWorld(local) {
    const r = rotateY(local, this.rot);
    return [this.at[0] + r[0], this.at[1] + r[1], this.at[2] + r[2]];
  }

  /** Axis-aligned world bounds {min:[x,y,z], max:[x,y,z]}. */
  bounds() {
    const [sx, sy, sz] = this.size;
    const a = (this.rot * Math.PI) / 180;
    const c = Math.abs(Math.cos(a));
    const s = Math.abs(Math.sin(a));
    const hx = (sx * c + sz * s) / 2;
    const hz = (sx * s + sz * c) / 2;
    const m = this.toWorld(this.center);
    return { min: [m[0] - hx, m[1] - sy / 2, m[2] - hz], max: [m[0] + hx, m[1] + sy / 2, m[2] + hz] };
  }

  /** World center of the bounding box and the radius of its bounding sphere. */
  sphere() {
    return { center: this.toWorld(this.center), radius: Math.hypot(...this.size) / 2 };
  }
}

/** A cable, busbar, overhead line or data link between two ports. */
export class Connection {
  constructor(spec) {
    this.id = spec.id;
    this.from = spec.from; // {id, port, inst?}
    this.to = spec.to;
    this.type = spec.type;
    this.spec = spec.spec || {};
    this.via = spec.via || null;
    this.label = spec.label || null;
    this.valid = false;
    this.kind = null;
    this.vclass = null;
    this.voltage = null;
    this.ratedCurrent = null;
    this.conductor = null;
    this.route = null;
    this.length = 0;
    this.resistance = 0; // Ω per conductor (all parallel runs together)
    this.flow = null; // filled by the simulator
  }

  get name() {
    return this.label || `${this.from.id}.${this.from.port} → ${this.to.id}.${this.to.port}`;
  }
}

/**
 * Builds a station model from a layout JSON object (or an already expanded layout).
 * @param {object} layout
 * @param {object} [options] { cableY, dataY, autoLinkData }
 */
export class StationModel {
  /**
   * Equipment that grounds the MV system: grounding transformers, and transformers whose MV
   * star point (X0) is grounded through a neutral reactor or resistor. A ground fault needs one.
   */
  mvNeutrals() {
    return [...this.equipment.values()].filter((e) => e.type === 'grounding-transformer' || (e.type === 'transformer' && e.electrical.mvNeutral));
  }

  constructor(layout, options = {}) {
    const expanded = layout && layout.expanded === true ? layout : expandLayout(layout);
    this.layout = expanded;
    this.name = expanded.name;
    this.description = expanded.description;
    this.control = { ...expanded.control };
    this.site = { ...expanded.site };
    this.options = { cableY: 0.3, dataY: 0.12, ...options };
    this.problems = [...expanded.problems];
    this.equipment = new Map();
    this.connections = [];
    this._issues = null;

    for (const e of expanded.equipment) this._addEquipment(e);
    for (const c of expanded.connections) this._addConnection(c);
    if (this.control.autoLink !== false) this._autoLinkData();
    this._sizeConductors();
    this._route();
  }

  _addEquipment(e) {
    const def = getEquipmentType(e.type);
    if (!def) {
      this.problems.push({ level: 'error', code: 'unknown-type', message: `Equipment "${e.id}" has unknown type "${e.type}".`, ids: [e.id] });
      return;
    }
    if (this.equipment.has(e.id)) {
      this.problems.push({ level: 'error', code: 'duplicate-id', message: `Two pieces of equipment have the id "${e.id}". Ids must be unique.`, ids: [e.id] });
      return;
    }
    const msgs = [];
    const params = resolveParams(def, e.params, this.layout.defaults[e.type] || {}, msgs);
    for (const m of msgs) this.problems.push({ level: 'warning', code: 'param', message: `${e.id}: ${m}`, ids: [e.id] });
    try {
      this.equipment.set(e.id, new EquipmentInstance(e, def, params));
    } catch (err) {
      this.problems.push({ level: 'error', code: 'type-error', message: `${e.id}: ${err.message}`, ids: [e.id] });
    }
  }

  _addConnection(c) {
    const conn = new Connection(c);
    this.connections.push(conn);
    const a = this.equipment.get(c.from.id);
    const b = this.equipment.get(c.to.id);
    const P = (lvl, code, message) => this.problems.push({ level: lvl, code, message, ids: [c.from.id, c.to.id], conn: conn.id });
    if (!a || !b) {
      for (const [ref, inst] of [[c.from, a], [c.to, b]]) {
        if (!inst) P('error', 'unknown-equipment', `Connection ${conn.id} uses "${ref.id}", but there is no equipment with that id.`);
      }
      return;
    }
    const pa = a.ports.get(c.from.port);
    const pb = b.ports.get(c.to.port);
    if (!pa || !pb) {
      for (const [ref, inst, p] of [[c.from, a, pa], [c.to, b, pb]]) {
        if (!p) P('error', 'unknown-port', `${inst.id} (${inst.def.name}) has no port "${ref.port}". Its ports are: ${[...inst.ports.keys()].join(', ')}.`);
      }
      return;
    }
    if (a === b) { P('error', 'self', `Connection ${conn.id} connects ${a.id} to itself.`); return; }
    const an = `${a.id}.${pa.id}`;
    const bn = `${b.id}.${pb.id}`;
    const issues = checkLink(pa, pb, an, bn);
    for (const i of issues) P(i.level, i.code, i.message);
    if (issues.some((i) => i.level === 'error')) return;
    conn.from.inst = a;
    conn.to.inst = b;
    conn.kind = pa.kind;
    conn.vclass = pa.vclass;
    conn.voltage = pa.kind === 'dc' ? (pa.voltage + pb.voltage) / 2 : pa.voltage;
    const ratings = [pa.ratedCurrent, pb.ratedCurrent].filter((x) => x > 0);
    conn.ratedCurrent = ratings.length ? Math.min(...ratings) : null;
    conn.type = conn.type || defaultConnectionType(pa);
    const ct = CONNECTION_TYPES[conn.type];
    if (!ct) { P('error', 'connection-type', `Connection ${conn.id}: unknown type "${conn.type}". Use ${Object.keys(CONNECTION_TYPES).join(', ')}.`); return; }
    if (!ct.kinds.includes(conn.kind)) { P('error', 'connection-kind', `Connection ${conn.id}: a ${ct.name.toLowerCase()} cannot carry ${conn.kind.toUpperCase()}.`); return; }
    for (const [inst, p] of [[a, pa], [b, pb]]) {
      const list = inst.links.get(p.id) || [];
      list.push(conn);
      inst.links.set(p.id, list);
    }
    conn.valid = true;
  }

  /** Adds data links from the EMS to every PCS and battery that has a free data port and no link yet. */
  _autoLinkData() {
    const ctrls = [...this.equipment.values()].filter((e) => e.role === 'controller');
    if (ctrls.length !== 1) return;
    const ems = ctrls[0];
    const net = [...ems.ports.values()].find((p) => p.kind === 'data');
    if (!net) return;
    const ids = new Set(this.connections.map((c) => c.id));
    let n = 0;
    for (const e of this.equipment.values()) {
      if (!['converter', 'storage'].includes(e.role)) continue;
      const dp = [...e.ports.values()].find((p) => p.kind === 'data');
      if (!dp || (e.links.get(dp.id) || []).length) continue;
      let id;
      do id = `D${++n}`; while (ids.has(id));
      this._addConnection({ id, from: { id: ems.id, port: net.id }, to: { id: e.id, port: dp.id }, type: 'data', spec: {} });
      this.connections[this.connections.length - 1].auto = true;
    }
  }

  /**
   * Chooses conductors. The design current of a cable is the rating of the
   * equipment behind it (PCS, batteries, loads), limited by the port ratings.
   */
  _sizeConductors() {
    const topo = this.topology();
    const sub = new Map();
    for (let k = topo.order.length - 1; k >= 0; k--) {
      const n = topo.order[k];
      const el = n.electrical;
      let own = 0;
      if (n.role === 'converter') own = el.ratedMVA || el.pMaxMW || 0;
      else if (n.role === 'storage') own = el.pMaxMW || 0;
      else if (n.role === 'load') own = Math.hypot(el.pKW || 0, el.qKvar || 0) / 1000;
      let sum = own;
      for (const c of topo.children.get(n)) {
        if (n.role === 'converter' && c.kind === 'dc') continue;
        const child = topo.parent.get(c.from.inst) === c ? c.from.inst : c.to.inst;
        sum += sub.get(child) || 0;
      }
      sub.set(n, sum);
    }
    for (const c of this.connections) {
      if (!c.valid) continue;
      if (c.kind !== 'data') {
        const child = topo.parent.get(c.from.inst) === c ? c.from.inst : topo.parent.get(c.to.inst) === c ? c.to.inst : null;
        const S = child ? sub.get(child) || 0 : 0;
        if (S > 0) {
          const pa = c.from.inst.ports.get(c.from.port);
          const pb = c.to.inst.ports.get(c.to.port);
          const vmin = c.kind === 'dc' ? Math.max(...[pa, pb].map((p) => (p.range ? p.range[0] : p.voltage * 0.9))) : c.voltage;
          const I = c.kind === 'dc' ? (S * 1e6) / vmin : (S * 1e6) / (SQRT3 * c.voltage);
          c.designCurrent = I;
          c.ratedCurrent = c.ratedCurrent ? Math.min(c.ratedCurrent, I) : I;
        }
      }
      c.conductor = sizeConnection(c.type, c.vclass, c.ratedCurrent, c.spec);
    }
  }

  /** Computes cable routes and lengths. */
  _route() {
    const lanes = new Map();
    for (const c of this.connections) {
      if (!c.valid) continue;
      const a = c.from.inst.worldPort(c.from.port);
      const b = c.to.inst.worldPort(c.to.port);
      const key = c.from.inst.id + '>' + c.to.inst.id;
      const k = lanes.get(key) || 0;
      lanes.set(key, k + 1);
      const lane = (((c.id.length * 7 + c.id.charCodeAt(c.id.length - 1)) % 5) - 2) * 0.12 + k * 0.25;
      c.route = c.spec.route || routePorts(a, b, {
        type: c.type,
        y: c.type === 'data' ? this.options.dataY : this.options.cableY,
        lane: c.type === 'data' ? lane * 0.5 + 0.3 : lane,
        via: c.via,
      });
      c.length = c.spec.length || pathLength(c.route);
      c.resistance = (c.conductor.rPerKm * c.length) / 1000;
    }
  }

  /**
   * Resolves a part reference ("P1:igbt", "pcs:igbt" = first PCS, "SWG:vcb#2").
   * Returns { equipment, part, index, ref } or null.
   */
  resolvePart(ref) {
    const r = parsePartRef(ref);
    if (!r) return null;
    let e = this.get(r.id);
    if (!e) for (const x of this.equipment.values()) if (x.type === r.id) { e = x; break; }
    const part = e?.part(r.part);
    if (!part) return null;
    const index = r.index != null && r.index >= 0 && r.index < part.copies.length ? r.index : null;
    return { equipment: e, part, index, ref: `${e.id}:${part.id}${index != null ? '#' + (index + 1) : ''}` };
  }

  get(id) {
    return this.equipment.get(id) || null;
  }

  /** Equipment that plays a role, e.g. model.byRole('storage'). */
  byRole(role) {
    return [...this.equipment.values()].filter((e) => e.role === role);
  }

  /** Station bounds {min, max} over all equipment. */
  bounds() {
    const min = [Infinity, 0, Infinity];
    const max = [-Infinity, 0, -Infinity];
    for (const e of this.equipment.values()) {
      const b = e.bounds();
      for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], b.min[k]); max[k] = Math.max(max[k], b.max[k]); }
    }
    if (!Number.isFinite(min[0])) return { min: [-10, 0, -10], max: [10, 3, 10] };
    return { min, max };
  }

  /**
   * Network topology of the power connections.
   * @param {Set<string>} [openPorts] "equipmentId.portId" of open breakers
   * @returns {{order:EquipmentInstance[], parent:Map, children:Map, root:Map, ties:Connection[], energized:Set, components:object[]}}
   */
  topology(openPorts = new Set()) {
    const nodes = [...this.equipment.values()].filter((e) => POWER_ROLES.has(e.role));
    const isOpen = (c) => openPorts.has(`${c.from.id}.${c.from.port}`) || openPorts.has(`${c.to.id}.${c.to.port}`);
    const adj = new Map(nodes.map((n) => [n, []]));
    for (const c of this.connections) {
      if (!c.valid || c.kind === 'data') continue;
      if (!adj.has(c.from.inst) || !adj.has(c.to.inst)) continue;
      const open = isOpen(c);
      adj.get(c.from.inst).push({ c, other: c.to.inst, open });
      adj.get(c.to.inst).push({ c, other: c.from.inst, open });
    }
    const parent = new Map();
    const children = new Map(nodes.map((n) => [n, []]));
    const root = new Map();
    const order = [];
    const ties = [];
    const energized = new Set();
    const components = [];
    const seen = new Set();
    const tieSet = new Set();
    // grids first, so each grid becomes the root of its network
    const starts = [...nodes.filter((n) => n.role === 'grid'), ...nodes.filter((n) => n.role !== 'grid')];
    for (const s of starts) {
      if (seen.has(s)) continue;
      const comp = { root: s, grounded: s.role === 'grid', members: [] };
      components.push(comp);
      const queue = [s];
      seen.add(s);
      while (queue.length) {
        const n = queue.shift();
        order.push(n);
        comp.members.push(n);
        root.set(n, s);
        if (comp.grounded) energized.add(n);
        for (const { c, other, open } of adj.get(n)) {
          if (open || c === parent.get(n)) continue;
          if (seen.has(other)) {
            if (parent.get(other) !== c && !tieSet.has(c)) { tieSet.add(c); ties.push(c); }
            continue;
          }
          seen.add(other);
          parent.set(other, c);
          children.get(n).push(c);
          queue.push(other);
        }
      }
    }
    return { order, parent, children, root, ties, energized, components };
  }

  /**
   * Checks the station and returns a list of issues, most serious first.
   * Each issue: {level:'error'|'warning'|'info', code, message, ids?:string[]}
   */
  validate() {
    if (this._issues) return this._issues;
    const out = [...this.problems];
    const add = (level, code, message, ids = []) => out.push({ level, code, message, ids });
    const eq = [...this.equipment.values()];

    // ports used too often
    for (const e of eq) {
      for (const [pid, list] of e.links) {
        const p = e.ports.get(pid);
        if (list.length > p.maxLinks) add('error', 'port-overused', `Port ${e.id}.${pid} has ${list.length} connections but allows ${p.maxLinks}. Use a combiner box, a busbar or switchgear to join several cables.`, [e.id]);
      }
    }
    // duplicated links
    const pairs = new Set();
    for (const c of this.connections) {
      if (!c.valid) continue;
      const k = [`${c.from.id}.${c.from.port}`, `${c.to.id}.${c.to.port}`].sort().join('|');
      if (pairs.has(k)) add('warning', 'duplicate-link', `${c.name} is connected twice.`, [c.from.id, c.to.id]);
      pairs.add(k);
    }

    const topo = this.topology();
    const grids = eq.filter((e) => e.role === 'grid');
    if (!grids.length && eq.some((e) => POWER_ROLES.has(e.role))) add('warning', 'no-grid', 'There is no grid connection (type "grid"). Add one, otherwise no power can flow.');
    for (const comp of topo.components) {
      if (!comp.grounded && comp.members.length) {
        const names = comp.members.slice(0, 6).map((m) => m.id).join(', ') + (comp.members.length > 6 ? ` and ${comp.members.length - 6} more` : '');
        if (grids.length) add('warning', 'island', `Not connected to the grid: ${names}.`, comp.members.map((m) => m.id));
      }
      const g = comp.members.filter((m) => m.role === 'grid');
      if (g.length > 1) add('warning', 'multi-grid', `${g.map((x) => x.id).join(' and ')} are in the same network. Only ${g[0].id} is used as the grid.`, g.map((x) => x.id));
    }
    for (const t of topo.ties) add('warning', 'loop', `The network has a loop. The simulation keeps ${t.name} open (a normally-open point).`, [t.from.id, t.to.id]);

    // converters and storage
    const dcSide = (conv) => {
      const found = [];
      const stack = [...topo.children.get(conv)].filter((c) => c.kind === 'dc');
      while (stack.length) {
        const c = stack.pop();
        const child = topo.parent.get(c.from.inst) === c ? c.from.inst : c.to.inst;
        if (child.role === 'storage') found.push(child);
        else if (child.role === 'bus') stack.push(...topo.children.get(child).filter((x) => x.kind === 'dc'));
      }
      return found;
    };
    for (const conv of eq.filter((e) => e.role === 'converter')) {
      const st = topo.children.has(conv) ? dcSide(conv) : [];
      const hasDcPort = [...conv.ports.values()].some((p) => p.kind === 'dc');
      if (hasDcPort && !st.length && conv.electrical.needsStorage !== false) add('warning', 'no-battery', `${conv.id} (${conv.def.name}) has no battery on its DC side.`, [conv.id]);
      if (st.length) {
        const pBat = st.reduce((a, s) => a + (s.electrical.pMaxMW || 0), 0);
        const pConv = conv.electrical.pMaxMW || conv.electrical.ratedMVA || 0;
        if (pConv && pBat < pConv * 0.8) add('info', 'undersized-battery', `${conv.id} is rated ${fmt(pConv, 2)} MW but its batteries can give only ${fmt(pBat, 2)} MW.`, [conv.id]);
        else if (pConv && pBat > pConv * 1.3) add('info', 'oversized-battery', `The batteries on ${conv.id} can give ${fmt(pBat, 2)} MW but the PCS is rated ${fmt(pConv, 2)} MW.`, [conv.id]);
      }
    }
    for (const s of eq.filter((e) => e.role === 'storage')) {
      const dc = [...s.ports.values()].filter((p) => p.kind === 'dc');
      if (dc.every((p) => !(s.links.get(p.id) || []).length)) add('warning', 'battery-unconnected', `${s.id} (${s.def.name}) is not connected to a PCS.`, [s.id]);
    }
    // transformer loading at rated converter power
    for (const t of eq.filter((e) => e.role === 'transformer')) {
      if (!topo.children.has(t)) continue;
      let sum = 0;
      const stack = [...topo.children.get(t)];
      while (stack.length) {
        const c = stack.pop();
        const child = topo.parent.get(c.from.inst) === c ? c.from.inst : c.to.inst;
        if (child.role === 'converter') sum += child.electrical.ratedMVA || 0;
        if (child.role !== 'transformer') stack.push(...topo.children.get(child));
      }
      const r = t.electrical.ratedMVA;
      if (r && sum > r * 1.05) add('warning', 'transformer-overload', `${t.id} is ${fmt(r, 2)} MVA but the PCS below it are ${fmt(sum, 2)} MVA in total (${Math.round((sum / r) * 100)} %).`, [t.id]);
    }
    // cables
    for (const c of this.connections) {
      if (!c.valid || c.kind === 'data' || !c.ratedCurrent) continue;
      if (c.conductor.ampacity < c.ratedCurrent * 0.999) add('warning', 'cable-small', `${c.id} (${c.conductor.text}) is rated ${fmt(c.conductor.ampacity, 0)} A, but the equipment can drive ${fmt(c.ratedCurrent, 0)} A through it.`, [c.from.id, c.to.id]);
    }
    // control
    const ctrls = eq.filter((e) => e.role === 'controller');
    if (!ctrls.length) add('info', 'no-ems', 'No EMS in this station: every PCS follows the station set-point directly.');
    if (ctrls.length > 1) add('warning', 'multi-ems', `There are ${ctrls.length} EMS controllers. Only ${ctrls[0].id} is used.`, ctrls.map((c) => c.id));
    if (ctrls.length) {
      const linked = this.controlledBy(ctrls[0]);
      const free = eq.filter((e) => e.role === 'converter' && !linked.has(e));
      if (free.length) add('warning', 'not-controlled', `No data link from ${ctrls[0].id} to: ${free.slice(0, 6).map((f) => f.id).join(', ')}${free.length > 6 ? ' …' : ''}. They will follow the station set-point.`, free.map((f) => f.id));
    }
    // unused power ports
    const unused = [];
    for (const e of eq) for (const p of e.ports.values()) if (p.kind !== 'data' && !p.optional && !(e.links.get(p.id) || []).length && e.role !== 'passive') unused.push(`${e.id}.${p.id}`);
    if (unused.length) add('info', 'unused-ports', `Unused power ports: ${unused.slice(0, 10).join(', ')}${unused.length > 10 ? ` and ${unused.length - 10} more` : ''}.`);

    const rank = { error: 0, warning: 1, info: 2 };
    out.sort((a, b) => rank[a.level] - rank[b.level]);
    this._issues = out;
    return out;
  }

  /** Equipment reachable from a controller through data links. */
  controlledBy(ctrl) {
    const set = new Set();
    for (const c of this.connections) {
      if (!c.valid || c.kind !== 'data') continue;
      if (c.from.inst === ctrl) set.add(c.to.inst);
      if (c.to.inst === ctrl) set.add(c.from.inst);
    }
    return set;
  }

  /** Short text summary, e.g. "4 × battery container, 4 × PCS …". */
  summary() {
    const counts = new Map();
    for (const e of this.equipment.values()) counts.set(e.def.name, (counts.get(e.def.name) || 0) + 1);
    return [...counts].map(([n, k]) => `${k} × ${n}`).join(', ');
  }

  /** Rated totals: energy (MWh) and power (MW). */
  ratings() {
    let energy = 0;
    let power = 0;
    for (const e of this.equipment.values()) {
      if (e.role === 'storage') energy += e.electrical.energyMWh || 0;
      if (e.role === 'converter') power += e.electrical.pMaxMW ?? e.electrical.ratedMVA ?? 0;
    }
    return { energyMWh: energy, powerMW: power };
  }

  describePort(inst, p) {
    if (p.kind === 'data') return 'data';
    return `${p.kind.toUpperCase()} ${fmtVoltage(p.voltage)}`;
  }
}
