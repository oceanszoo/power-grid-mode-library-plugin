/*! power-grid-library 0.7.0 | MIT License */
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/core/registry.js
var types = /* @__PURE__ */ new Map();
var ROLE_NAMES = Object.freeze([
  "grid",
  // the point of connection to the utility grid (root of the network)
  "bus",
  // joins all its power ports together (switchgear, combiner box, ring main unit)
  "transformer",
  // changes AC voltage, has losses
  "converter",
  // PCS / inverter: DC <-> AC, controlled by the EMS
  "storage",
  // battery: stores energy on its DC port
  "load",
  // consumes power (auxiliary supply)
  "controller",
  // EMS / SCADA: data ports only, sends set-points
  "passive"
  // no electrical behaviour (fence, building, decoration)
]);
var LEVELS = Object.freeze(["high", "medium", "low"]);
function normParam(key, spec) {
  if (spec === null || typeof spec !== "object" || Array.isArray(spec)) return { key, default: spec, label: key };
  if (!("default" in spec)) throw new Error(`Parameter "${key}" needs a default value`);
  return { key, label: key, ...spec };
}
function defineEquipment(def) {
  if (!def || typeof def.type !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(def.type)) {
    throw new Error('defineEquipment: "type" must be a lower-case id like "battery-container"');
  }
  if (!def.name) throw new Error(`defineEquipment(${def.type}): "name" is required`);
  const role = def.role || "passive";
  if (!ROLE_NAMES.includes(role)) throw new Error(`defineEquipment(${def.type}): unknown role "${role}". Use one of ${ROLE_NAMES.join(", ")}`);
  if (typeof def.size !== "function" && !Array.isArray(def.size)) throw new Error(`defineEquipment(${def.type}): "size" is required ([x, y, z] or (params) => [x, y, z])`);
  const build = def.build || {};
  if (!LEVELS.some((l) => typeof build[l] === "function")) throw new Error(`defineEquipment(${def.type}): "build" needs at least one of high / medium / low`);
  const params = {};
  for (const [k2, v] of Object.entries(def.params || {})) params[k2] = Object.freeze(normParam(k2, v));
  const out = Object.freeze({
    category: "other",
    description: "",
    ports: () => [],
    electrical: () => ({}),
    breakers: () => [],
    parts: () => [],
    ...def,
    role,
    params: Object.freeze(params),
    build: Object.freeze({ ...build })
  });
  types.set(def.type, out);
  return out;
}
function getEquipmentType(type) {
  return types.get(type) || null;
}
function hasEquipmentType(type) {
  return types.has(type);
}
function listEquipmentTypes(category) {
  const all = [...types.values()];
  return category ? all.filter((t) => t.category === category) : all;
}
function removeEquipmentType(type) {
  return types.delete(type);
}
function resolveParams(def, given = {}, defaults = {}, problems = []) {
  const p = {};
  for (const [k2, s] of Object.entries(def.params)) {
    let v = k2 in given ? given[k2] : k2 in defaults ? defaults[k2] : s.default;
    if (typeof s.default === "number") {
      if (typeof v !== "number" || !Number.isFinite(v)) {
        problems.push(`${def.type}: parameter "${k2}" must be a number, using ${s.default}`);
        v = s.default;
      }
      if (s.min != null && v < s.min) {
        problems.push(`${def.type}: "${k2}" = ${v} is below the minimum ${s.min}`);
        v = s.min;
      }
      if (s.max != null && v > s.max) {
        problems.push(`${def.type}: "${k2}" = ${v} is above the maximum ${s.max}`);
        v = s.max;
      }
      if (s.integer) v = Math.round(v);
    }
    if (s.options && !s.options.includes(v)) {
      problems.push(`${def.type}: "${k2}" must be one of ${s.options.join(", ")}; using ${s.default}`);
      v = s.default;
    }
    p[k2] = v;
  }
  for (const k2 of Object.keys(given)) {
    if (!(k2 in def.params)) problems.push(`${def.type}: unknown parameter "${k2}" (ignored)`);
  }
  if (typeof def.derive === "function") Object.assign(p, def.derive(p));
  return Object.freeze(p);
}
function typeSize(def, p) {
  return typeof def.size === "function" ? def.size(p) : def.size;
}
function typeCenter(def, p, size = typeSize(def, p)) {
  if (!def.center) return [0, size[1] / 2, 0];
  return typeof def.center === "function" ? def.center(p) : def.center;
}
var PART_GROUPS = Object.freeze(["storage", "conversion", "switching", "protection", "measurement", "control", "cooling", "magnetic", "conductor", "structure", "communication"]);
function resolveParts(def, p) {
  const raw = typeof def.parts === "function" ? def.parts(p) : def.parts || [];
  const seen = /* @__PURE__ */ new Set();
  return raw.map((x) => {
    if (!x || !/^[a-z0-9][a-z0-9-]*$/.test(x.id || "")) throw new Error(`${def.type}: part ids must be lower-case like "dc-link" (got ${JSON.stringify(x && x.id)})`);
    if (seen.has(x.id)) throw new Error(`${def.type}: duplicate part id "${x.id}"`);
    seen.add(x.id);
    const at = Array.isArray(x.at?.[0]) ? x.at : [x.at || [0, 0, 0]];
    const rot = Array.isArray(x.rot) ? x.rot : at.map(() => x.rot || 0);
    return Object.freeze({
      id: x.id,
      name: x.name || x.id,
      group: x.group || "structure",
      description: x.description || "",
      size: x.size || [0.5, 0.5, 0.5],
      copies: at.map((a, i) => ({
        at: a,
        rot: rot[i] || 0,
        label: x.labels?.[i] || (at.length > 1 ? `${x.name || x.id} ${i + 1}` : x.name || x.id),
        breaker: (Array.isArray(x.breaker) ? x.breaker[i] : x.breaker) || null,
        explode: (Array.isArray(x.explode?.[0]) ? x.explode[i] : x.explode) || null
      })),
      explode: x.explode || null,
      view: x.view || null,
      path: x.path || 0,
      breaker: x.breaker || null,
      build: x.build || null,
      live: x.live || null,
      specs: typeof x.specs === "function" ? x.specs : Array.isArray(x.specs) ? () => x.specs : null
    });
  });
}
function parsePartRef(ref) {
  const m = /^(.+):([a-z0-9][a-z0-9-]*)(?:#(\d+))?$/.exec(String(ref || ""));
  return m ? { id: m[1], part: m[2], index: m[3] ? Number(m[3]) - 1 : null } : null;
}
function paramsKey(type, p) {
  const keys = Object.keys(p).sort();
  return type + "|" + keys.map((k2) => k2 + "=" + (typeof p[k2] === "object" ? JSON.stringify(p[k2]) : p[k2])).join("|");
}

// src/core/units.js
var KIND = Object.freeze({ DC: "dc", AC: "ac", DATA: "data" });
var VOLTAGE_CLASS = Object.freeze({
  dc: { id: "dc", name: "DC", color: 16747069, cable: 15233052 },
  lv: { id: "lv", name: "Low voltage AC (up to 1 kV)", color: 3128063, cable: 2765368 },
  mv: { id: "mv", name: "Medium voltage AC (1 to 52 kV)", color: 11570431, cable: 2764595 },
  hv: { id: "hv", name: "High voltage AC (above 52 kV)", color: 16739211, cable: 5922920 },
  data: { id: "data", name: "Data / control", color: 5169290, cable: 3120730 }
});
var STATUS = Object.freeze({
  ok: 2284902,
  limit: 16756782,
  fault: 16724804,
  off: 5662061,
  idle: 3128063
});
function voltageClass(port) {
  if (!port) return "lv";
  if (port.kind === KIND.DATA) return "data";
  if (port.kind === KIND.DC) return "dc";
  const v = port.voltage || 0;
  if (v <= 1e3) return "lv";
  if (v <= 52e3) return "mv";
  return "hv";
}
var SQRT3 = Math.sqrt(3);
function fmt(x, d = 1) {
  if (x == null || !Number.isFinite(x)) return "\u2014";
  const v = Math.abs(x) < 0.5 * 10 ** -d ? 0 : x;
  return v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}
function fmtVoltage(v) {
  if (v == null) return "\u2014";
  if (Math.abs(v) >= 1e3) {
    const kv2 = v / 1e3;
    return (Number.isInteger(kv2) ? kv2 : fmt(kv2, kv2 < 10 ? 2 : 1)) + " kV";
  }
  return Math.round(v) + " V";
}
function fmtPower(mw, unit = "W") {
  if (mw == null || !Number.isFinite(mw)) return "\u2014";
  const a = Math.abs(mw);
  if (a >= 1) return fmt(mw, 2) + " M" + unit;
  if (a >= 1e-3) return fmt(mw * 1e3, 1) + " k" + unit;
  return fmt(mw * 1e6, 0) + " " + unit;
}
var clamp = (x, a, b) => Math.max(a, Math.min(b, x));
var lerp = (a, b, k2) => a + (b - a) * k2;
function stdAmps(x) {
  const r10 = [1, 1.25, 1.6, 2, 2.5, 3.15, 4, 5, 6.3, 8];
  const v = Math.max(1, x);
  let dec = Math.pow(10, Math.floor(Math.log10(v)));
  for (; ; ) {
    for (const k2 of r10) if (k2 * dec >= v - 1e-9) return Math.round(k2 * dec);
    dec *= 10;
  }
}
function umOf(v) {
  const table = [[1e3, 1e3], [1100, 1200], [3300, 3600], [6600, 7200], [10500, 12e3], [11e3, 12e3], [15e3, 17500], [2e4, 24e3], [33e3, 36e3], [35e3, 40500], [66e3, 72500], [11e4, 126e3], [132e3, 145e3], [22e4, 252e3], [33e4, 363e3], [5e5, 55e4], [765e3, 8e5]];
  for (const [n, um] of table) if (v <= n * 1.02) return um;
  return Math.round(v * 1.05);
}
function bilOf(um) {
  const table = [[1200, 0], [3600, 40], [7200, 60], [12e3, 75], [17500, 95], [24e3, 125], [36e3, 170], [40500, 185], [72500, 325], [126e3, 450], [145e3, 550], [252e3, 950], [363e3, 1175], [55e4, 1550], [8e5, 2100]];
  for (const [u, b] of table) if (um <= u) return b;
  return Math.round(um / 1e3 * 2.7);
}

// src/equipment/parts.js
import * as THREE from "three";
var m4 = () => new THREE.Matrix4();
function transformerBody(ctx, o) {
  const s = o.s;
  const y0 = o.padY ?? 0.2;
  const W = 1.4 * s;
  const D = 2.6 * s * (o.depthK ?? 1);
  const H = 1.7 * s;
  const tank = o.tankMat || (ctx.low ? "lowTank" : "tank");
  const top = y0 + H;
  ctx.rbox(W, H, D, tank, 0, y0 + H / 2, 0, { r: 0.04 * s });
  const hvH = 0.35 + o.hvKV * 0.015;
  const lvH = 0.3 * Math.max(0.6, s);
  const hvPos = [];
  const lvPos = [];
  const hvZ = o.hvZ || [-0.6 * s, 0, 0.6 * s];
  const lvZ = [];
  for (const zc of o.lvGroups) for (const dz of [-0.23 * s, 0, 0.23 * s]) lvZ.push(zc + dz);
  if (ctx.low) {
    if (!o.small) for (const sx of [-1, 1]) ctx.box(0.4 * s, 1.25 * H / 1.7, D * 0.88, tank, sx * (W / 2 + 0.22 * s), y0 + H * 0.52, 0);
    for (const z of hvZ) ctx.cyl(0.07, 0.09, hvH, "porcelainBrown", 0.35 * s, top + hvH / 2, z, { seg: 6 });
    if (!o.small) ctx.cyl(0.2 * s, 0.2 * s, 1.2 * s, tank, 0, top + 0.75 * s, D / 2 - 0.15 * s, { rz: Math.PI / 2, seg: 8 });
  } else {
    ctx.rbox(W + 0.1 * s, 0.06 * s, D + 0.1 * s, tank, 0, top + 0.03 * s, 0, { r: 0.02 });
    for (const zz of [-0.35 * D, 0, 0.35 * D]) for (const sx of [-1, 1]) ctx.box(0.04 * s, H * 0.94, 0.08 * s, tank, sx * (W / 2 + 0.01), y0 + H / 2, zz);
    if (!o.small) {
      const nFin = ctx.high ? Math.round(24 * (D / (2.6 * s))) : Math.round(12 * (D / (2.6 * s)));
      const finT = ctx.high ? 0.018 * s : 0.035 * s;
      const fins = [];
      const span = D * 0.88;
      for (const sx of [-1, 1]) for (let j = 0; j < nFin; j++) fins.push(m4().makeTranslation(sx * (W / 2 + 0.25 * s), y0 + H * 0.52, -span / 2 + (j + 0.5) * (span / nFin)));
      ctx.instanced(new THREE.BoxGeometry(0.4 * s, H * 0.72, finT), tank, fins);
      for (const sx of [-1, 1]) for (const yy of [y0 + H * 0.9, y0 + H * 0.15]) ctx.box(0.4 * s, 0.07 * s, span, tank, sx * (W / 2 + 0.25 * s), yy, 0);
      const cy = top + 0.75 * s;
      const cz = D / 2 - 0.15 * s;
      ctx.cyl(0.2 * s, 0.2 * s, 1.2 * s, tank, 0, cy, cz, { rz: Math.PI / 2, seg: 24 });
      for (const dx of [-0.4 * s, 0.4 * s]) ctx.box(0.06 * s, 0.75 * s, 0.06 * s, tank, dx, top + 0.38 * s, cz);
      if (ctx.high) {
        ctx.pipe([[0.3 * s, cy - 0.15 * s, cz], [0.3 * s, top + 0.05, cz - 0.25 * s]], 0.03 * s, tank);
        ctx.box(0.12 * s, 0.1 * s, 0.1 * s, "dark", 0.3 * s, top + 0.35 * s, cz - 0.12 * s);
        ctx.cyl(0.05 * s, 0.05 * s, 0.25 * s, "glass", -0.62 * s, cy - 0.3 * s, cz, { seg: 12 });
      }
    }
    const rk = Math.max(0.6, Math.min(1, s)) * Math.max(1, s * 0.7);
    for (const z of hvZ) {
      ctx.bushing(hvH, 0.06 * rk, 0.12 * rk, Math.max(4, Math.round(hvH * 9)), "porcelainBrown", 0.35 * s, top, z);
      hvPos.push([0.35 * s, top + hvH, z]);
    }
    for (const z of lvZ) {
      ctx.bushing(lvH, 0.06 * rk, 0.1 * rk, 2, "porcelainWhite", -0.3 * s, top, z);
      lvPos.push([-0.3 * s, top + lvH, z]);
    }
    if (ctx.high) {
      ctx.rbox(0.25 * s, 0.3 * s, 0.05, "dark", W / 2 + 0.03, y0 + H * 0.75, -D / 2 + 0.25 * s);
      ctx.rbox(0.2 * s, 0.25 * s, 0.06, "dark", -W / 2 - 0.03, y0 + H * 0.7, D / 2 - 0.3 * s);
      ctx.cyl(0.04, 0.04, 0.12, "steel", -W / 2 - 0.06, y0 + 0.15, -D / 2 + 0.3 * s, { rz: Math.PI / 2, seg: 12 });
      for (const sz of [-1, 1]) ctx.box(0.1, 0.12, 0.04, "copper", sz * W * 0.3, y0 + 0.12, D / 2 + 0.02);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) ctx.box(0.06 * s, 0.12 * s, 0.03 * s, tank, sx * W * 0.4, top + 0.09 * s, sz * (D / 2 + 0.03));
    }
  }
  return { top, hvH, lvH, W, D, H, hvPos, lvPos };
}
function lattice(ctx, x, z, h, b, t, o = {}) {
  const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const P = (s, y) => [x + s[0] * (b + (t - b) * y / h), y, z + s[1] * (b + (t - b) * y / h)];
  const mat = o.mat || "galvanized";
  const sq = { square: true };
  for (const s of legs) ctx.bar(P(s, 0), P(s, h), 0.1 * (o.k || 1), mat, sq);
  const panels = ctx.low ? 0 : Math.max(3, Math.round(h / (ctx.high ? 2 : 3)));
  for (let k2 = 0; k2 < panels; k2++) {
    const y0 = k2 * h / panels;
    const y1 = (k2 + 1) * h / panels;
    for (let j = 0; j < 4; j++) {
      const s1 = legs[j];
      const s2 = legs[(j + 1) % 4];
      ctx.bar(P(s1, y1), P(s2, y1), 0.05, mat, sq);
      ctx.bar(P(s1, y0), P(s2, y1), 0.04, mat, sq);
    }
  }
}
function cabinetDoors(ctx, o) {
  const { fx, dir, y, h, z0, z1, n } = o;
  const w = (z1 - z0) / n;
  const out = [];
  for (let k2 = 0; k2 < n; k2++) {
    const zc = z0 + w * (k2 + 0.5);
    const g = ctx.group(fx, y, zc, dir < 0 ? -Math.PI / 2 : Math.PI / 2);
    ctx.rbox(w - 0.03, h, 0.03, ctx.low ? "lowGrey" : "cabinetDoor", 0, 0, 0.015, { parent: g, r: 8e-3 });
    if (!ctx.low && o.vents !== false) {
      ctx.box(w * 0.6, 0.34, 6e-3, "vent", 0, h * 0.3, 0.033, { parent: g, uv: [1, 3] });
      ctx.box(w * 0.6, 0.34, 6e-3, "vent", 0, -h * 0.32, 0.033, { parent: g, uv: [1, 3] });
    }
    ctx.handle(w / 2 - 0.08, 0, 0.03, { parent: g });
    out.push(g);
  }
  return out;
}

// src/equipment/subparts.js
var subparts_exports = {};
__export(subparts_exports, {
  airBreaker: () => airBreaker,
  airCoreReactor: () => airCoreReactor,
  arresterOnSupport: () => arresterOnSupport,
  batteryCabinet: () => batteryCabinet,
  batteryRack: () => batteryRack,
  breakerDrive: () => breakerDrive,
  busbar3: () => busbar3,
  cableTermination: () => cableTermination,
  capacitorBank: () => capacitorBank,
  conservator: () => conservator,
  core3: () => core3,
  ctHead: () => ctHead,
  ctSet: () => ctSet,
  cvtColumn: () => cvtColumn,
  dcSwitch: () => dcSwitch,
  disconnector: () => disconnector,
  drawParts: () => drawParts,
  electronicsCabinet: () => electronicsCabinet,
  fanUnit: () => fanUnit,
  fuseRow: () => fuseRow,
  gpsAntenna: () => gpsAntenna,
  hvDisconnector: () => hvDisconnector,
  igbtStack: () => igbtStack,
  insulatorDiscString: () => insulatorDiscString,
  insulatorString: () => insulatorString,
  kiosk: () => kiosk,
  networkBox: () => networkBox,
  postInsulator: () => postInsulator,
  radiatorBank: () => radiatorBank,
  reactor3: () => reactor3,
  relayPanel: () => relayPanel,
  relayUnit: () => relayUnit,
  resistorCage: () => resistorCage,
  sf6Pole: () => sf6Pole,
  support: () => support,
  surgeArrester: () => surgeArrester,
  tapChanger: () => tapChanger,
  transformerBushing: () => transformerBushing,
  upsCabinet: () => upsCabinet,
  vcbTruck: () => vcbTruck,
  vtSet: () => vtSet,
  winding: () => winding
});
var T = (ctx) => ctx.THREE;
var PHASE_MATS = ["phaseA", "phaseB", "phaseC"];
var TAU = Math.PI * 2;
function torus(ctx, R, r, mat, x, y, z, o = {}) {
  return ctx.mesh(new (T(ctx)).TorusGeometry(R, r, Math.max(4, ctx.seg(o.rs || 8)), ctx.seg(o.ts || 24)), mat, x, y, z, o);
}
function ratingPlate(ctx, lines, w, h, x, y, z, ry = 0) {
  if (!ctx.high || !lines || !lines.length) return null;
  return ctx.plate(lines, w, h, x, y, z, ry, { bg: "#e9ebe8", fg: "#1d2329" });
}
function batteryRack(ctx, w, h, d, modules = 8, o = {}) {
  const fz = d / 2;
  for (const x of [-w / 2 + 0.025, w / 2 - 0.025]) for (const z of [-d / 2 + 0.025, d / 2 - 0.025]) ctx.box(0.05, h, 0.05, "dark", x, h / 2, z);
  if (!ctx.low) for (const z of [-d / 2 + 0.025, d / 2 - 0.025]) {
    ctx.box(w, 0.05, 0.05, "dark", 0, 0.025, z);
    ctx.box(w, 0.04, 0.05, "dark", 0, h - 0.02, z);
  }
  ctx.mark("Rack frame", -w / 2 + 0.025, h * 0.45, fz);
  const swH = 0.28;
  const bmuH = 0.16;
  const ys = swH / 2 + 0.02;
  ctx.rbox(w - 0.08, swH, d - 0.08, "dark", 0, ys, 0, { r: 0.01 });
  ctx.box(0.06, 0.1, 0.02, "red", w * 0.25, ys, fz - 0.03);
  if (!ctx.low) {
    ctx.cyl(0.022, 0.022, 0.1, "porcelainWhite", -w * 0.3, ys + 0.02, fz - 0.07, { rz: Math.PI / 2, seg: 10 });
    for (const dx of [-0.055, 0.055]) ctx.box(0.02, 0.05, 0.03, "copper", -w * 0.3 + dx, ys + 0.02, fz - 0.07);
    for (const x of [-w * 0.1, w * 0.06]) {
      ctx.box(0.07, 0.11, 0.05, "black", x, ys + 0.01, fz - 0.07);
      ctx.box(0.05, 0.02, 6e-3, "terminal", x, ys + 0.045, fz - 0.044);
    }
    torus(ctx, 0.022, 0.01, "darkSteel", w * 0.37, ys + 0.03, fz - 0.06);
    ctx.cyl(0.022, 0.022, 0.12, "cableDC", w * 0.28, 0.1, -d / 2 - 0.03, { rx: Math.PI / 2, seg: 10 });
    ctx.cyl(0.022, 0.022, 0.12, "black", w * 0.38, 0.1, -d / 2 - 0.03, { rx: Math.PI / 2, seg: 10 });
  }
  ctx.mark("Switch box: fuse, contactors, current sensor", -w * 0.02, ys, fz - 0.04);
  const mh = (h - swH - bmuH - 0.12) / modules;
  const y0 = swH + 0.06;
  const kMid = Math.floor(modules / 2);
  for (let k2 = 0; k2 < modules; k2++) {
    const y = y0 + mh * (k2 + 0.5);
    ctx.rbox(w - 0.1, mh - 0.025, d - 0.1, "module", 0, y, 0, { r: 8e-3 });
    ctx.box(w * 0.5, mh * 0.35, 6e-3, "dark", -w * 0.12, y, fz - 0.047);
    if (!ctx.low) {
      ctx.box(0.025, 0.025, 0.012, "red", w / 2 - 0.12, y + mh * 0.18, fz - 0.045);
      ctx.box(0.025, 0.025, 0.012, "black", w / 2 - 0.12, y - mh * 0.18, fz - 0.045);
      ctx.box(0.018, mh * 0.45, 0.02, "handle", -w / 2 + 0.075, y, fz - 0.04);
      ctx.box(0.03, 0.02, 0.012, "terminal", w * 0.13 + 0.03, y + mh * 0.12, fz - 0.045);
      if (k2 < modules - 1) ctx.box(0.012, mh * 0.64, 6e-3, "copper", w / 2 - 0.12, y + mh * 0.5, fz - 0.036);
    }
    if (ctx.high) {
      ctx.box(w * 0.12, mh * 0.2, 3e-3, "dial", -w * 0.3, y + mh * 0.05, fz - 0.0425);
      ctx.row(4, w * 0.05, 4e-3, 4e-3, "black", -w * 0.18, y - mh * 0.09, fz - 0.042, [w * 0.065, 0, 0]);
    }
    if (k2 === kMid) {
      ctx.mark(o.cells ? `Battery module (${o.cells} cells)` : "Battery module", -w * 0.12, y, fz - 0.04);
      ctx.mark("Module terminals and series link", w / 2 - 0.12, y + mh * 0.5, fz - 0.03);
    }
  }
  if (!ctx.low) ctx.box(8e-3, mh * modules, 8e-3, "black", -w / 2 + 0.1, y0 + mh * modules / 2, fz - 0.034);
  ctx.mark("Daisy-chain BMS cable", -w / 2 + 0.1, y0 + mh * 1.5, fz - 0.03);
  const yb = h - bmuH / 2 - 0.03;
  ctx.rbox(w - 0.08, bmuH, d - 0.08, "dark", 0, yb, 0, { r: 0.01 });
  ctx.box(w * 0.3, bmuH * 0.5, 6e-3, "screenGreen", -w * 0.15, yb, fz - 0.037);
  if (!ctx.low) {
    for (let k2 = 0; k2 < 3; k2++) ctx.box(0.015, 0.015, 8e-3, k2 === 2 ? "ledAmber" : "led", w * 0.12 + k2 * 0.035, yb + bmuH * 0.15, fz - 0.037);
    ctx.row(3, 0.03, 0.025, 0.015, "terminal", w * 0.12, yb - bmuH * 0.22, fz - 0.035, [0.04, 0, 0]);
  }
  ctx.mark("Rack BMS unit (BMU)", -w * 0.15, yb, fz - 0.035);
  if (ctx.high) ctx.box(0.02, h - swH - bmuH - 0.2, 0.03, "copper", w / 2 - 0.06, swH + (h - swH - bmuH) / 2, fz - 0.06);
  ratingPlate(ctx, o.plate, w * 0.32, 0.05, w * 0.15, swH - 0.04, fz - 0.039);
}
function electronicsCabinet(ctx, w, h, d, o = {}) {
  const fz = d / 2;
  ctx.rbox(w, h, 0.03, "dark", 0, h / 2, -d / 2 + 0.015, { r: 5e-3 });
  for (const x of [-w / 2 + 0.015, w / 2 - 0.015]) ctx.box(0.03, h, d, "dark", x, h / 2, 0);
  ctx.box(w, 0.04, d, "dark", 0, h - 0.02, 0);
  ctx.box(w, 0.06, d, "dark", 0, 0.03, 0);
  const rows = o.rows || 6;
  const top = o.screen ? h - 0.42 : h - 0.12;
  const base = ctx.low ? 0.12 : 0.28;
  const rh = (top - base - 0.04) / rows;
  for (let k2 = 0; k2 < rows; k2++) {
    const y = base + rh * (k2 + 0.5);
    ctx.box(w - 0.08, rh * 0.8, d - 0.1, o.moduleMat || "darkSteel", 0, y, -0.02);
    ctx.box(w - 0.1, rh * 0.55, 5e-3, k2 % 3 === 1 ? "pcb" : "black", 0, y, fz - 0.07);
    if (!ctx.low) {
      for (let j = 0; j < 4; j++) ctx.box(0.012, 0.012, 8e-3, j % 2 ? "led" : "screenGreen", -w / 2 + 0.08 + j * 0.03, y + rh * 0.2, fz - 0.065);
      for (const sx of [-1, 1]) ctx.box(0.012, rh * 0.5, 0.02, "handle", sx * (w / 2 - 0.06), y, fz - 0.06);
      ctx.row(3, 0.022, 0.016, 0.01, "black", w * 0.1, y - rh * 0.12, fz - 0.066, [0.03, 0, 0]);
    }
    if (ctx.high && k2 % 3 === 1) ctx.row(4, 0.035, rh * 0.16, 6e-3, "black", -w * 0.22, y - rh * 0.06, fz - 0.064, [0.05, 0, 0]);
    if (o.names && o.names[k2]) ctx.mark(o.names[k2], -w * 0.05, y, fz - 0.06);
  }
  if (!ctx.low) {
    ctx.box(w - 0.1, 0.05, 0.05, "terminal", 0, 0.1, fz - 0.1);
    ctx.box(w - 0.1, 0.035, 0.01, "steel", 0, 0.2, fz - 0.11);
    const nt = Math.max(6, Math.round(w * 0.55 / 0.016));
    ctx.row(nt, 0.012, 0.05, 0.05, "terminal", -w / 2 + 0.07, 0.2, fz - 0.08, [w * 0.55 / nt, 0, 0]);
    ctx.row(3, 0.018, 0.07, 0.05, "porcelainWhite", w * 0.2, 0.2, fz - 0.08, [0.03, 0, 0]);
    if (o.fiber !== false) ctx.box(6e-3, top - 0.12, 6e-3, "fiber", w * 0.36, (top + 0.12) / 2, fz - 0.052);
  }
  ctx.mark("Terminal blocks and breakers", -w * 0.15, 0.2, fz - 0.05);
  if (o.fiber !== false) ctx.mark("Fibre-optic links", w * 0.36, top * 0.6, fz - 0.05);
  if (o.screen) {
    ctx.rbox(w * 0.7, 0.26, 0.03, "dark", 0, h - 0.24, fz - 0.06, { r: 8e-3 });
    ctx.box(w * 0.62, 0.2, 6e-3, "screen", 0, h - 0.24, fz - 0.042);
    ctx.mark(o.screenName || "Touch screen (HMI)", 0, h - 0.24, fz - 0.04);
  }
}
function dcSwitch(ctx, w, h, d, o = {}) {
  const fz = d / 2;
  if (!ctx.low) ctx.box(w, h, 0.012, "darkSteel", 0, h / 2, -d / 2 + 6e-3);
  ctx.rbox(w, h * 0.45, d, "dark", 0, h * 0.55, 0, { r: 0.01 });
  ctx.cyl(0.05, 0.05, 0.03, "black", 0, h * 0.62, fz + 0.015, { rx: Math.PI / 2, seg: 16 });
  ctx.box(0.16, 0.03, 0.03, "red", 0, h * 0.62, fz + 0.04);
  if (!ctx.low) {
    ctx.box(0.03, 0.018, 4e-3, "led", -0.09, h * 0.62 + 0.07, fz + 3e-3);
    ctx.box(0.03, 0.018, 4e-3, "red", 0.09, h * 0.62 + 0.07, fz + 3e-3);
    ctx.row(6, 6e-3, 0.05, d * 0.7, "black", -w * 0.3, h * 0.775 + 0.025, 0, [w * 0.12, 0, 0]);
    ctx.box(0.05, h * 0.2, d * 0.6, "terminal", w / 2 + 0.025, h * 0.6, 0);
  }
  ctx.mark("Rotary handle (ON / OFF)", 0, h * 0.62, fz + 0.04);
  ctx.mark("Arc chutes", -w * 0.15, h * 0.8, 0);
  ctx.mark("Auxiliary contacts", w / 2 + 0.05, h * 0.6, 0);
  for (const x of [-w * 0.25, w * 0.25]) {
    ctx.cyl(0.035, 0.035, h * 0.28, "porcelainWhite", x, h * 0.18, 0, { seg: 12 });
    for (const y of [0.03, h * 0.33]) ctx.box(0.07, 0.025, 0.05, "copper", x, y, 0);
    if (!ctx.low) {
      ctx.box(0.02, 0.02, 0.01, "red", x, h * 0.2, 0.038);
      ctx.box(0.05, 0.03, 0.012, "copper", x, h * 0.045, 0.03);
      ctx.cyl(0.018, 0.018, d * 0.45, x < 0 ? "cableDC" : "black", x, 0.03, -d * 0.25, { rx: Math.PI / 2, seg: 10 });
    }
  }
  ctx.mark("DC fuses (+ and \u2212)", -w * 0.25, h * 0.18, 0.04);
  ctx.mark("Cable lugs", w * 0.25, 0.04, 0.04);
  ctx.box(0.03, h * 0.3, 0.03, "cableDC", -w * 0.25, h * 0.92, -d * 0.2);
  ratingPlate(ctx, o.plate, w * 0.4, 0.06, w * 0.18, h * 0.45, fz + 2e-3);
}
function capacitorBank(ctx, w, h, d, n = 3, o = {}) {
  ctx.box(w, 0.03, d, "darkSteel", 0, 0.015, 0);
  const rows = 2;
  const r = Math.min(w / (n * 2.3), d / (rows * 2.3));
  const ch = h - 0.1;
  for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) {
    const x = -w / 2 + (i + 0.5) * (w / n);
    const z = -d / 2 + (j + 0.5) * (d / rows);
    ctx.cyl(r, r, ch, "capacitor", x, 0.03 + ch / 2, z, { seg: 18 });
    ctx.cyl(r * 0.96, r * 0.96, 0.02, "steel", x, h - 0.06, z, { seg: 18 });
    if (!ctx.low) ctx.cyl(r * 1.01, r * 1.01, ch * 0.22, "module", x, 0.03 + ch * 0.55, z, { seg: 18 });
  }
  const zf = -d / 2 + 1.5 * (d / rows) + r;
  ctx.mark("Film capacitor", -w / 2 + 0.5 * (w / n), 0.03 + ch * 0.35, zf);
  ctx.box(w * 0.96, 0.012, d * 0.9, "copper", 0, h - 0.04, 0);
  ctx.box(w * 0.96, 6e-3, d * 0.9, "black", 0, h - 0.03, 0);
  ctx.box(w * 0.96, 0.012, d * 0.9, "copper", 0, h - 0.02, 0);
  ctx.mark("Laminated busbar (DC+ / DC\u2212, insulated)", 0, h - 0.03, d * 0.45);
  if (!ctx.low) {
    ctx.box(0.06, 0.08, 0.012, "copper", -w * 0.2, h - 0.08, d * 0.45 + 8e-3);
    ctx.box(0.06, 0.08, 0.012, "copper", w * 0.2, h - 0.07, d * 0.45 + 0.02);
    ctx.box(w * 0.96, 0.02, 8e-3, "steel", 0, 0.03 + ch * 0.3, zf + 4e-3);
    for (const sx of [-1, 1]) ctx.box(0.08, 0.02, 0.02, "porcelainWhite", sx * w * 0.3, h - 4e-3, 0);
  }
  ctx.mark("Busbar terminals", w * 0.2, h - 0.08, d * 0.45 + 0.03);
  ctx.mark("Clamp band", w * 0.3, 0.03 + ch * 0.3, zf + 0.01);
  ctx.mark("Discharge resistors", -w * 0.3, h + 0.01, 0);
  ratingPlate(ctx, o.plate, w * 0.4, 0.05, 0, 0.015, d / 2 + 1e-3);
}
function igbtStack(ctx, w, h, d, legs = 3) {
  const lw = w / legs;
  const zm = -d / 2 + 0.29;
  const xs = [];
  for (let i = 0; i < legs; i++) {
    const x = -w / 2 + lw * (i + 0.5);
    xs.push(x);
    ctx.box(lw - 0.03, h * 0.86, 0.03, "heatsink", x, h * 0.45, -d / 2 + 0.25);
    const nf = ctx.high ? 9 : 5;
    ctx.row(nf, 6e-3, h * 0.86, 0.2, "heatsink", x - (lw - 0.06) / 2, h * 0.45, -d / 2 + 0.12, [(lw - 0.06) / (nf - 1), 0, 0]);
    for (const y of [h * 0.68, h * 0.28]) {
      ctx.rbox(lw * 0.62, h * 0.24, 0.05, "dark", x, y, zm, { r: 6e-3 });
      if (!ctx.low) {
        for (const dx of [-0.25, 0, 0.25]) ctx.cyl(0.012, 0.012, 0.025, "copper", x + dx * lw * 0.6, y + h * 0.06, zm + 0.035, { rx: Math.PI / 2, seg: 8 });
        for (const dy of [-0.1, 0.1]) ctx.row(2, 0.012, 0.012, 6e-3, "steel", x - lw * 0.26, y + h * dy, zm + 0.028, [lw * 0.52, 0, 0]);
      }
      ctx.box(lw * 0.5, h * 0.12, 0.012, "pcb", x, y - h * 0.05, zm + 0.04);
      if (ctx.high) {
        ctx.row(3, 0.02, 0.014, 6e-3, "black", x - lw * 0.16, y - h * 0.05, zm + 0.049, [lw * 0.12, 0, 0]);
        ctx.box(0.022, 0.018, 0.01, "yellow", x + lw * 0.19, y - h * 0.05, zm + 0.05);
      }
    }
    ctx.box(0.04, h * 0.16, 0.02, "copper", x, h * 0.92, zm + 0.01);
    if (!ctx.low) {
      ctx.box(0.08, 0.05, 0.05, "dark", x, h * 0.88, zm + 0.01);
      ctx.box(6e-3, h * 0.77, 6e-3, "fiber", x + lw * 0.27, h * 0.615, zm + 0.055);
      ctx.box(lw * 0.4, 0.05, 0.035, "capacitor", x, h * 0.49 + 0.035, -d / 2 + 0.44);
    }
    if (ctx.high) ctx.plate(["UVW"[i] || String(i + 1)], 0.045, 0.035, x + 0.045, h * 0.97, zm + 0.021, 0, { bg: "#1d2329", fg: "#fff", center: true, border: false });
  }
  ctx.box(w - 0.04, 0.012, 0.12, "copper", 0, h * 0.49, -d / 2 + 0.36);
  ctx.box(w - 0.04, 0.012, 0.12, "copper", 0, h * 0.47, -d / 2 + 0.36);
  if (!ctx.low) ctx.box(w - 0.02, 6e-3, 0.13, "black", 0, h * 0.48, -d / 2 + 0.36);
  const x1 = xs[Math.min(1, legs - 1)];
  const x2 = xs[legs - 1];
  ctx.mark("IGBT module (upper switch)", xs[0], h * 0.74, zm + 0.04);
  ctx.mark("IGBT module (lower switch)", xs[0], h * 0.34, zm + 0.04);
  ctx.mark("Gate driver board", x1, h * 0.63, zm + 0.05);
  ctx.mark("Heat sink fins", x2, h * 0.1, -d / 2 + 0.12);
  ctx.mark("Laminated DC busbar", -w * 0.38, h * 0.48, -d / 2 + 0.42);
  ctx.mark("Snubber capacitor", x1, h * 0.53, -d / 2 + 0.46);
  ctx.mark("Current sensor (Hall effect)", x2, h * 0.88, zm + 0.04);
  ctx.mark("Fibre-optic gate signals", xs[0] + lw * 0.27, h * 0.96, zm + 0.06);
}
function reactor3(ctx, w, h, d, o = {}) {
  ctx.box(w, 0.06, d, "darkSteel", 0, 0.03, 0);
  const pitch = w / 3;
  const coreW = pitch * 0.32;
  ctx.box(w * 0.92, h * 0.1, coreW, "laminate", 0, 0.06 + h * 0.05, 0);
  ctx.box(w * 0.92, h * 0.1, coreW, "laminate", 0, h - h * 0.05, 0);
  const r = Math.min(pitch * 0.46, d * 0.46);
  const cy = 0.06 + h * 0.13;
  const chh = h * 0.7;
  const xs = [];
  for (let i = 0; i < 3; i++) {
    const x = -w / 2 + pitch * (i + 0.5);
    xs.push(x);
    ctx.box(coreW, h * 0.8, coreW, "laminate", x, h / 2 + 0.03, 0);
    ctx.lathe([[coreW * 0.75, 0], [r, 0], [r, chh], [coreW * 0.75, chh], [coreW * 0.75, 0]], o.coil || "winding", x, cy, 0, { seg: 24 });
    if (!ctx.low) {
      for (const dx of [-0.4, 0.4]) ctx.box(0.03, 0.08, 0.015, "copper", x + dx * r, cy + chh + 0.03, r * 0.6);
      for (let k2 = 1; k2 < 4; k2++) ctx.lathe([[r * 0.999, 0], [r * 1.008, 0], [r * 1.008, 6e-3], [r * 0.999, 6e-3], [r * 0.999, 0]], "darkSteel", x, cy + chh * k2 / 4, 0, { seg: 24 });
    }
    if (ctx.high) for (let a = 0; a < 8; a++) {
      const t = a / 8 * TAU;
      ctx.box(0.012, chh * 0.96, 0.012, "pressboard", x + Math.cos(t) * r, cy + chh / 2, Math.sin(t) * r);
    }
  }
  if (!ctx.low) {
    for (const y of [0.06 + h * 0.05, h - h * 0.05]) for (const sz of [-1, 1]) ctx.box(w * 0.95, h * 0.09, 0.02, "dark", 0, y, sz * (coreW / 2 + 0.012));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) ctx.cyl(8e-3, 8e-3, h * 0.9, "steel", sx * (w / 2 - 5e-3), h * 0.5, sz * (coreW / 2 + 0.03), { seg: 8 });
    ctx.box(0.02, 0.03, 0.02, "black", xs[1] + r * 0.7, cy + chh * 0.6, r * 0.72);
  }
  ctx.mark("Laminated iron core", xs[1] - pitch * 0.5, h - h * 0.05, coreW / 2 + 0.02);
  ctx.mark("Phase coil", xs[0], cy + chh * 0.5, r);
  ctx.mark("Cooling ducts and spacers", xs[2], cy + chh * 0.25, r);
  ctx.mark("Core clamp and tie rods", w / 2, 0.06 + h * 0.05, coreW / 2 + 0.03);
  ctx.mark("Coil terminals", xs[1] - 0.4 * r, cy + chh + 0.06, r * 0.6);
  ctx.mark("Temperature sensor (PT100)", xs[1] + r * 0.7, cy + chh * 0.6, r * 0.75);
  if (o.caps) {
    for (let i = 0; i < 3; i++) {
      const x = xs[i];
      ctx.cyl(0.05, 0.05, h * 0.35, "capacitor", x, 0.06 + h * 0.175, d / 2 + 0.07, { seg: 14 });
      if (!ctx.low) {
        ctx.cyl(0.012, 0.012, 0.03, "steel", x - 0.02, 0.06 + h * 0.35 + 0.015, d / 2 + 0.07, { seg: 8 });
        ctx.cyl(0.012, 0.012, 0.03, "steel", x + 0.02, 0.06 + h * 0.35 + 0.015, d / 2 + 0.07, { seg: 8 });
      }
    }
    ctx.mark("Filter capacitors", xs[0], 0.06 + h * 0.2, d / 2 + 0.12);
  }
}
function airBreaker(ctx, w, h, d, o = {}) {
  const fz = d * 0.3 + 0.03;
  ctx.rbox(w, h * 0.7, d * 0.8, "dark", 0, h * 0.4, -d * 0.1, { r: 0.012 });
  ctx.rbox(w * 0.8, h * 0.45, 0.03, "black", 0, h * 0.42, d * 0.3 + 0.015, { r: 8e-3 });
  ctx.box(0.06, 0.1, 0.03, "yellow", -w * 0.2, h * 0.5, d * 0.3 + 0.04);
  ctx.box(0.05, 0.05, 0.02, "red", w * 0.2, h * 0.55, d * 0.3 + 0.035);
  ctx.box(0.05, 0.05, 0.02, "screenGreen", w * 0.2, h * 0.4, d * 0.3 + 0.035);
  for (const x of [-w * 0.3, 0, w * 0.3]) for (const y of [h * 0.18, h * 0.66]) ctx.box(0.05, 0.03, d * 0.4, "copper", x, y, -d * 0.55);
  if (!ctx.low) {
    ctx.rbox(w * 0.3, h * 0.13, 0.02, "darkSteel", -w * 0.12, h * 0.28, fz + 0.01, { r: 5e-3 });
    ctx.box(w * 0.13, h * 0.05, 4e-3, "screenGreen", -w * 0.17, h * 0.29, fz + 0.021);
    ctx.row(3, 0.016, 0.016, 6e-3, "dial", -w * 0.06, h * 0.27, fz + 0.021, [0.025, 0, 0]);
    ctx.row(5, w * 0.1, 0.01, d * 0.6, "black", -w * 0.32, h * 0.755, -d * 0.1, [w * 0.16, 0, 0]);
    for (const sx of [-1, 1]) ctx.box(0.02, 0.04, d * 0.9, "steel", sx * (w / 2 + 0.01), h * 0.1, -d * 0.1);
    ctx.cyl(0.015, 0.015, 0.01, "steel", 0, h * 0.12, d * 0.3 + 5e-3, { rx: Math.PI / 2, seg: 10 });
    ctx.box(0.04, 0.02, 4e-3, "dial", w * 0.2, h * 0.62, fz + 2e-3);
  }
  ctx.mark("Electronic trip unit", -w * 0.12, h * 0.28, fz + 0.02);
  ctx.mark("ON / OFF push buttons", w * 0.2, h * 0.47, fz + 0.01);
  ctx.mark("Spring charging handle", -w * 0.2, h * 0.52, fz + 0.03);
  ctx.mark("Arc chutes", 0, h * 0.76, -d * 0.1);
  ctx.mark("Main contacts (to the busbars)", w * 0.3, h * 0.66, -d * 0.6);
  ctx.mark("Withdrawable cradle", w / 2 + 0.01, h * 0.1, d * 0.2);
  ratingPlate(ctx, o.plate, w * 0.3, 0.05, w * 0.2, h * 0.27, fz + 2e-3);
}
function fanUnit(ctx, w, h, d, n = 2) {
  ctx.rbox(w, h, d, "dark", 0, h / 2, 0, { r: 0.01 });
  const r = Math.min(w / n, h) * 0.38;
  const xs = [];
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i + 0.5) * (w / n);
    xs.push(x);
    ctx.cyl(r, r, 0.02, "vent", x, h / 2, d / 2 + 0.01, { rx: Math.PI / 2, seg: 20 });
    ctx.cyl(r * 0.25, r * 0.25, 0.03, "black", x, h / 2, d / 2 + 0.02, { rx: Math.PI / 2, seg: 12 });
    if (!ctx.low) for (let b = 0; b < 5; b++) {
      const a = b / 5 * TAU;
      ctx.box(r * 0.6, r * 0.22, 4e-3, "darkSteel", x + Math.cos(a) * r * 0.55, h / 2 + Math.sin(a) * r * 0.55, d / 2 + 0.024, { rz: a + 0.35 });
    }
    if (ctx.high) for (const k2 of [0.5, 0.78, 1]) torus(ctx, r * k2, 3e-3, "steel", x, h / 2, d / 2 + 0.034, { rs: 4 });
  }
  if (!ctx.low) {
    ctx.box(Math.min(0.14, w * 0.3), 0.03, d * 0.5, "darkSteel", w / 2 - 0.1, h + 0.015, 0);
    ctx.box(w * 0.8, 0.012, 0.012, "black", 0, h + 6e-3, -d * 0.3);
  }
  const xf = xs[Math.min(1, n - 1)];
  ctx.mark("Fan impeller", xs[0] + r * 0.55, h / 2 + r * 0.2, d / 2 + 0.03);
  ctx.mark("Finger guard", xf - r * 0.7, h / 2 - r * 0.7, d / 2 + 0.035);
  ctx.mark("Fan motor (hub)", xf, h / 2, d / 2 + 0.035);
  ctx.mark("Speed controller", w / 2 - 0.1, h + 0.03, 0);
}
function vcbTruck(ctx, w, h, d, o = {}) {
  const fz = d / 2;
  ctx.box(w, 0.06, d, "darkSteel", 0, 0.09, 0);
  for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) for (const z of [-d / 2 + 0.08, d / 2 - 0.08]) ctx.cyl(0.05, 0.05, 0.04, "black", x, 0.05, z, { rz: Math.PI / 2, seg: 14 });
  const ym = 0.12 + h * 0.21;
  ctx.rbox(w, h * 0.42, 0.18, "dark", 0, ym, fz - 0.09, { r: 0.01 });
  ctx.box(0.05, 0.05, 0.02, "screenGreen", -w * 0.25, 0.12 + h * 0.3, fz + 5e-3);
  ctx.box(0.05, 0.05, 0.02, "red", -w * 0.1, 0.12 + h * 0.3, fz + 5e-3);
  ctx.box(w * 0.3, 0.06, 0.01, "porcelainWhite", w * 0.15, 0.12 + h * 0.15, fz + 1e-3);
  if (!ctx.low) {
    ctx.box(0.05, 0.025, 6e-3, "dial", w * 0.3, 0.12 + h * 0.33, fz + 3e-3);
    ctx.box(0.05, 0.03, 6e-3, "yellow", w * 0.3, 0.12 + h * 0.27, fz + 3e-3);
    ctx.cyl(0.018, 0.018, 0.01, "steel", -w * 0.3, 0.12 + h * 0.15, fz + 5e-3, { rx: Math.PI / 2, seg: 12 });
    ctx.cyl(0.012, 0.012, 0.06, "steel", 0, 0.16, fz + 0.03, { rx: Math.PI / 2, seg: 8 });
    ctx.box(0.12, 0.05, 0.06, "black", -w * 0.25, 0.12 + h * 0.42 + 0.025, fz - 0.1);
    ctx.cyl(0.012, 0.012, h * 0.25, "black", -w * 0.25, 0.12 + h * 0.42 + 0.05 + h * 0.125, fz - 0.1, { seg: 8 });
    ctx.cyl(0.04, 0.04, 0.12, "darkSteel", w / 2 - 0.08, ym, fz - 0.24, { rz: Math.PI / 2, seg: 14 });
  }
  if (ctx.high) for (let k2 = 0; k2 < 6; k2++) torus(ctx, 0.03, 5e-3, "steel", -w / 2 + 0.08, 0.16 + k2 * 0.028, fz - 0.24, { rx: Math.PI / 2, rs: 4, ts: 14 });
  ratingPlate(ctx, o.plate, w * 0.3, 0.06, w * 0.15, 0.12 + h * 0.15, fz + 7e-3);
  const xs = [];
  for (let i = 0; i < 3; i++) {
    const x = -w / 2 + (i + 0.5) * (w / 3);
    xs.push(x);
    const py = 0.12 + h * 0.42 + h * 0.275;
    ctx.cyl(0.055, 0.06, h * 0.55, "epoxy", x, py, -0.02, { seg: 16 });
    if (!ctx.low) for (let k2 = 0; k2 < 4; k2++) torus(ctx, 0.062, 8e-3, "epoxy", x, py - h * 0.2 + k2 * h * 0.13, -0.02, { rx: Math.PI / 2, rs: 6, ts: 16 });
    for (const y of [0.12 + h * 0.55, 0.12 + h * 0.88]) {
      ctx.cyl(0.02, 0.02, d * 0.5, "copper", x, y, -d * 0.27, { rx: Math.PI / 2, seg: 10 });
      ctx.cyl(0.035, 0.035, 0.05, "epoxy", x, y, -d / 2 + 0.03, { rx: Math.PI / 2, seg: 12 });
      if (!ctx.low) ctx.cyl(0.03, 0.03, 0.06, "copper", x, y, -d / 2 - 0.02, { rx: Math.PI / 2, seg: 12 });
    }
  }
  ctx.mark("Vacuum interrupter (in epoxy pole)", xs[1], 0.12 + h * 0.7, 0.05);
  ctx.mark("Tulip contacts", xs[0], 0.12 + h * 0.88, -d / 2 - 0.04);
  ctx.mark("Spring operating mechanism", -w * 0.15, ym, fz);
  ctx.mark("Operations counter", w * 0.3, 0.12 + h * 0.33, fz + 0.01);
  ctx.mark("Secondary plug (control wiring)", -w * 0.25, 0.12 + h * 0.42 + 0.06, fz - 0.07);
  ctx.mark("Racking truck", w / 2 - 0.05, 0.08, fz - 0.08);
}
function ctSet(ctx, w, h, d) {
  const g = T(ctx);
  const R = Math.min(w / 8, d / 3);
  const rr = Math.min(w / 18, 0.035);
  const xs = [];
  for (let i = 0; i < 3; i++) {
    const x = -w / 2 + (i + 0.5) * (w / 3);
    xs.push(x);
    ctx.cyl(0.018, 0.018, h, "copper", x, h / 2, 0, { seg: 10 });
    ctx.mesh(new g.TorusGeometry(R, rr, 8, ctx.seg(20)), "epoxy", x, h * 0.55, 0, { rx: Math.PI / 2 });
    if (!ctx.low) {
      ctx.mesh(new g.TorusGeometry(R, rr * 0.8, 8, ctx.seg(20)), "darkSteel", x, h * 0.38, 0, { rx: Math.PI / 2 });
      ctx.box(0.05, 0.04, 0.03, "black", x, h * 0.47, R + rr + 0.012);
    }
    if (ctx.high) ctx.box(6e-3, h * 0.4, 6e-3, "black", x + 0.015, h * 0.25, R + rr + 0.02);
  }
  if (!ctx.low) ctx.box(w, 0.02, d * 0.8, "steel", 0, h * 0.28, 0);
  ctx.mark("Protection core (5P20)", xs[0], h * 0.55, R + rr);
  ctx.mark("Metering core (0.5S)", xs[0], h * 0.38, R + rr);
  ctx.mark("Primary conductor", xs[1], h * 0.9, 0.02);
  ctx.mark("Secondary terminals S1 / S2", xs[2], h * 0.47, R + rr + 0.03);
  ctx.mark("Mounting plate", w * 0.42, h * 0.28, d * 0.4);
}
function relayUnit(ctx, w, h, d, o = {}) {
  const fz = d / 2;
  ctx.rbox(w, h, d, "dark", 0, h / 2, 0, { r: 8e-3 });
  ctx.box(w * 0.6, h * 0.35, 5e-3, "screenGreen", -w * 0.08, h * 0.65, fz + 2e-3);
  if (!ctx.low) for (let k2 = 0; k2 < 6; k2++) ctx.box(0.01, 0.01, 6e-3, k2 < 2 ? "led" : k2 === 2 ? "ledAmber" : "red", w * 0.36, h * 0.85 - k2 * h * 0.11, fz + 3e-3);
  for (let k2 = 0; k2 < 4; k2++) ctx.box(0.025, 0.02, 8e-3, "black", -w * 0.3 + k2 * w * 0.18, h * 0.22, fz + 4e-3);
  if (!ctx.low) {
    ctx.box(w * 0.66, h * 0.41, 3e-3, "black", -w * 0.08, h * 0.65, fz + 5e-4);
    ctx.row(4, 0.025, 0.02, 8e-3, "darkSteel", -w * 0.3, h * 0.34, fz + 4e-3, [w * 0.18, 0, 0]);
    ctx.box(0.02, 0.01, 6e-3, "steel", w * 0.36, h * 0.12, fz + 3e-3);
    for (const y of [h * 0.75, h * 0.35]) ctx.row(5, w * 0.12, h * 0.12, 0.03, "terminal", -w * 0.36, y, -d / 2 - 0.015, [w * 0.18, 0, 0]);
  }
  if (ctx.high) ctx.box(0.035, h * 0.6, 2e-3, "dial", w * 0.29, h * 0.6, fz + 2e-3);
  ctx.mark(o.display || "Display (measured values)", -w * 0.08, h * 0.65, fz + 5e-3);
  ctx.mark(o.leds || "Trip and alarm LEDs", w * 0.36, h * 0.75, fz + 5e-3);
  ctx.mark("Keypad", -w * 0.03, h * 0.22, fz + 8e-3);
  ctx.mark("Front port (USB)", w * 0.36, h * 0.12, fz + 5e-3);
  ctx.mark("Rear terminals (CT, VT, trip)", 0, h * 0.75, -d / 2 - 0.03);
}
function vtSet(ctx, w, h, d, o = {}) {
  const xs = [];
  for (let i = 0; i < 3; i++) {
    const x = -w / 2 + (i + 0.5) * (w / 3);
    xs.push(x);
    ctx.rbox(w / 3 - 0.06, h * 0.6, d, "epoxy", x, h * 0.3, 0, { r: 0.02 });
    ctx.cyl(0.025, 0.025, h * 0.3, "porcelainWhite", x, h * 0.75, 0, { seg: 10 });
    if (!ctx.low) {
      for (const y of [h * 0.6 + 0.012, h * 0.9 - 0.012]) ctx.cyl(0.03, 0.03, 0.024, "copper", x, y, 0, { seg: 10 });
      ctx.box(w / 3 * 0.4, h * 0.12, 0.02, "black", x, h * 0.15, d / 2 + 0.01);
      ctx.box(0.02, 0.02, 0.02, "earthGreen", x + w / 3 * 0.3, h * 0.05, d / 2 + 0.01);
    }
    ratingPlate(ctx, o.plate, w / 3 * 0.5, h * 0.08, x, h * 0.42, d / 2 + 2e-3);
  }
  ctx.mark("Cast-resin voltage transformer", xs[0], h * 0.35, d / 2);
  ctx.mark("HV fuse", xs[1], h * 0.75, 0.03);
  ctx.mark("Primary terminal", xs[2], h * 0.9, 0.03);
  ctx.mark("Secondary terminal box (100 V)", xs[1], h * 0.15, d / 2 + 0.02);
  ctx.mark("Earthing terminal", xs[2] + w / 3 * 0.3, h * 0.05, d / 2 + 0.02);
}
function busbar3(ctx, w, h, L) {
  const xs = [0, 1, 2].map((i) => -w / 2 + (i + 0.5) * (w / 3));
  for (const x of xs) ctx.box(0.012, h * 0.5, L, "copper", x, h * 0.5, 0);
  const n = Math.max(2, Math.round(L / 1.4));
  const z0 = -L / 2 + 0.5 * (L / n);
  for (let k2 = 0; k2 < n; k2++) {
    const z = -L / 2 + (k2 + 0.5) * (L / n);
    ctx.box(w, 0.04, 0.06, "epoxy", 0, h * 0.2, z);
    for (const x of xs) ctx.cyl(0.015, 0.02, h * 0.15, "epoxy", x, h * 0.27, z, { seg: 8 });
  }
  const nj = Math.max(1, Math.round(L / 1.2) - 1);
  const zj = -L / 2 + L / (nj + 1);
  if (!ctx.low) {
    xs.forEach((x, i) => {
      for (const sz of [-1, 1]) ctx.box(0.016, h * 0.5 + 4e-3, 0.08, PHASE_MATS[i], x, h * 0.5, sz * (L / 2 - 0.06));
      for (let j = 0; j < nj; j++) ctx.box(0.028, h * 0.4, 0.07, "copper", x, h * 0.5, -L / 2 + (j + 1) * L / (nj + 1));
    });
  }
  if (ctx.high) xs.forEach((x) => {
    for (let j = 0; j < nj; j++) ctx.row(2, 0.034, 0.014, 0.014, "steel", x, h * 0.42, -L / 2 + (j + 1) * L / (nj + 1) - 0.02, [0, 0.16 * h, 0]);
  });
  ctx.mark("Copper bars (phase A, B, C)", xs[0], h * 0.75, z0 + L / n * 0.5);
  ctx.mark("Epoxy support insulator", xs[1], h * 0.22, z0);
  ctx.mark("Bolted joint", xs[2], h * 0.6, zj);
  ctx.mark("Phase colour marking", xs[0], h * 0.5, L / 2 - 0.06);
}
function core3(ctx, limbW, h, pitch) {
  const yoke = limbW * 1.1;
  const len = pitch * 2 + limbW * 1.6;
  ctx.box(limbW, yoke, len, "laminate", 0, yoke / 2, 0);
  ctx.box(limbW, yoke, len, "laminate", 0, h - yoke / 2, 0);
  for (const z of [-pitch, 0, pitch]) ctx.box(limbW, h - 2 * yoke, limbW, "laminate", 0, h / 2, z);
  if (!ctx.low) {
    for (const y of [yoke / 2, h - yoke / 2]) for (const sx of [-1, 1]) ctx.box(0.03, yoke * 1.1, pitch * 2 + limbW * 1.7, "dark", sx * (limbW / 2 + 0.02), y, 0);
    for (const z of [-pitch, 0, pitch]) for (const sx of [-1, 1]) ctx.box(limbW * 0.08, h - 2 * yoke, limbW * 0.7, "laminate", sx * (limbW / 2 + limbW * 0.04), h / 2, z);
    for (const sx of [-1, 1]) for (const z of [-(pitch + limbW * 0.7), -pitch / 2, pitch / 2, pitch + limbW * 0.7]) ctx.cyl(8e-3, 8e-3, h - yoke, "steel", sx * (limbW / 2 + 0.035), h / 2, z, { seg: 8 });
    ctx.box(4e-3, yoke * 0.9, 0.025, "copper", limbW / 2 + 0.04, h - yoke / 2, pitch * 0.25);
    for (const z of [-pitch, pitch]) ctx.box(0.03, 0.08, 0.06, "dark", 0, h + 0.04, z);
  }
  ctx.mark("Limb (stepped silicon-steel laminations)", limbW / 2 + 0.01, h * 0.45, -pitch);
  ctx.mark("Upper yoke", limbW / 2 + 0.01, h - yoke / 2, -pitch * 0.5);
  ctx.mark("Core clamp", limbW / 2 + 0.035, yoke / 2, pitch * 0.5);
  ctx.mark("Tie rod", limbW / 2 + 0.035, h * 0.4, pitch / 2);
  ctx.mark("Core earthing strap", limbW / 2 + 0.045, h - yoke / 2, pitch * 0.25);
  ctx.mark("Lifting lug", 0, h + 0.08, pitch);
}
function winding(ctx, rIn, rOut, h, mat = "winding", o = {}) {
  ctx.lathe([[rIn, 0], [rOut, 0], [rOut, h], [rIn, h], [rIn, 0]], mat, 0, 0, 0, { seg: 28 });
  if (!ctx.low) for (const y of [0.01, h - 0.01]) ctx.lathe([[rIn * 0.98, 0], [rOut * 1.02, 0], [rOut * 1.02, 0.02], [rIn * 0.98, 0.02], [rIn * 0.98, 0]], "pressboard", 0, y - 0.01, 0, { seg: 28 });
  const cast = mat === "epoxy";
  if (!ctx.low && !cast) {
    const nd = ctx.high ? Math.max(6, Math.round(h / 0.07)) : Math.max(4, Math.round(h / 0.14));
    for (let k2 = 1; k2 < nd; k2++) ctx.lathe([[rOut * 0.999, 0], [rOut * 1.006, 0], [rOut * 1.006, 6e-3], [rOut * 0.999, 6e-3], [rOut * 0.999, 0]], "darkSteel", 0, h * k2 / nd - 3e-3, 0, { seg: 28 });
  }
  if (ctx.high && !cast) for (let a = 0; a < 8; a++) {
    const t = a / 8 * TAU + Math.PI / 8;
    ctx.box(0.012, h * 0.96, 8e-3, "pressboard", Math.cos(t) * (rOut + 4e-3), h / 2, Math.sin(t) * (rOut + 4e-3), { ry: -t });
  }
  if (!ctx.low && o.leads !== false) ctx.box(0.015, 0.1, 0.03, "copper", (rIn + rOut) / 2, h + 0.05, 0);
  if (!ctx.low && o.taps) for (let t = 0; t < o.taps; t++) ctx.box(0.07, 8e-3, 8e-3, "copper", rOut + 0.035, h * 0.42 + t * h * 0.035, 0);
  ctx.mark(o.name || (cast ? "Cast-resin winding" : "Copper conductor (disc coils)"), rOut, h * 0.7, 0);
  if (!cast) {
    ctx.mark("Radial cooling ducts", rOut, h * 0.35, rOut * 0.2);
    ctx.mark("Axial spacers (pressboard)", Math.cos(Math.PI / 8) * rOut, h * 0.52, Math.sin(Math.PI / 8) * rOut);
  }
  ctx.mark("Pressboard end ring", rOut, 0.01, rOut * 0.3);
  if (o.leads !== false) ctx.mark("Winding lead", (rIn + rOut) / 2, h + 0.09, 0);
  if (o.taps) ctx.mark("Tap leads (to the tap changer)", rOut + 0.07, h * 0.45, 0);
}
function radiatorBank(ctx, w, h, L, fins = 16) {
  const n = ctx.high ? fins : Math.max(6, Math.round(fins / 2));
  ctx.row(n, w, h * 0.82, 0.018, "tank", 0, h * 0.5, -L / 2 + L / n / 2, [0, 0, L / n]);
  for (const y of [h * 0.06, h * 0.94]) ctx.box(w * 0.4, 0.07, L, "tank", 0, y, 0);
  if (!ctx.low) {
    for (const y of [h * 0.06, h * 0.94]) for (const z of [-L * 0.3, L * 0.3]) {
      ctx.cyl(0.05, 0.05, 0.05, "steel", -w / 2 - 0.025, y, z, { rz: Math.PI / 2, seg: 14 });
      if (ctx.high) ctx.box(0.02, 0.1, 0.02, "red", -w / 2 - 0.03, y + 0.07, z);
    }
    ctx.cyl(0.015, 0.015, 0.04, "steel", 0, h * 0.06 - 0.055, L / 2 - 0.1, { seg: 8 });
    ctx.cyl(0.015, 0.015, 0.04, "steel", 0, h * 0.94 + 0.055, -L / 2 + 0.1, { seg: 8 });
    for (const z of [-L / 2 + 0.05, L / 2 - 0.05]) ctx.box(w * 0.5, 0.03, 0.03, "tank", 0, h * 0.5, z);
  }
  ctx.mark("Radiator panels (cooling fins)", w / 2, h * 0.55, 0);
  ctx.mark("Top header (hot oil in)", w * 0.2, h * 0.94 + 0.04, -L * 0.15);
  ctx.mark("Bottom header (cooled oil back)", w * 0.2, h * 0.06 - 0.04, L * 0.15);
  ctx.mark("Shut-off valve", -w / 2 - 0.03, h * 0.94, L * 0.3);
  ctx.mark("Drain plug", 0, h * 0.06 - 0.07, L / 2 - 0.1);
}
function conservator(ctx, r, len, lift = 1.5 * r) {
  ctx.cyl(r, r, len, "tank", 0, lift, 0, { rz: Math.PI / 2, seg: 24 });
  const sh = Math.max(0.05, lift - r * 0.9);
  for (const x of [-len * 0.3, len * 0.3]) ctx.box(0.06, sh, 0.06, "tank", x, sh / 2, 0);
  const bx = len * 0.15;
  const by = sh * 0.5;
  ctx.box(r * 0.6, r * 0.5, r * 0.5, "dark", bx, by, r * 0.5);
  ctx.cyl(r * 0.25, r * 0.25, r * 1.2, "glass", -len * 0.42, lift - r * 1.1, r * 0.9, { seg: 12 });
  if (!ctx.low) {
    for (const sx of [-1, 1]) ctx.cyl(r * 1.03, r * 1.03, 0.02, "tank", sx * len / 2, lift, 0, { rz: Math.PI / 2, seg: 24 });
    ctx.cyl(r * 0.35, r * 0.35, 0.02, "dial", len / 2 + 0.02, lift, 0, { rz: Math.PI / 2, seg: 20 });
    ctx.box(4e-3, r * 0.3, 8e-3, "black", len / 2 + 0.032, lift + r * 0.08, 0);
    ctx.pipe([[bx, lift - r * 0.9, 0], [bx, by + r * 0.7, 0], [bx, by + r * 0.25, r * 0.5]], r * 0.12, "tank");
    ctx.pipe([[bx, by - r * 0.25, r * 0.5], [bx, 0.02, r * 0.5]], r * 0.12, "tank");
    ctx.box(r * 0.25, r * 0.2, 0.01, "glass", bx, by, r * 0.755);
    ctx.box(0.02, r * 0.35, 0.02, "red", bx + r * 0.2, by + r * 0.6, 0);
    ctx.cyl(r * 0.26, r * 0.26, r * 0.7, "silica", -len * 0.42, lift - r * 1.1, r * 0.9, { seg: 12 });
    ctx.cyl(r * 0.3, r * 0.3, r * 0.2, "glass", -len * 0.42, lift - r * 1.8, r * 0.9, { seg: 12 });
    ctx.pipe([[-len * 0.42, lift - r * 0.5, r * 0.9], [-len * 0.42, lift, r * 0.9], [-len * 0.42, lift, r * 0.6]], r * 0.08, "tank");
  }
  ctx.mark("Conservator tank (oil expansion)", 0, lift + r * 0.3, r);
  ctx.mark("Oil level gauge", len / 2 + 0.035, lift, 0);
  ctx.mark("Buchholz relay (gas detector)", bx, by, r * 0.76);
  ctx.mark("Silica-gel breather", -len * 0.42, lift - r * 1.1, r * 1.17);
  ctx.mark("Shut-off valve", bx + r * 0.2, by + r * 0.6, 0.01);
  ctx.mark("Pipe to the tank", bx, Math.max(0.03, by * 0.3), r * 0.62);
}
function tapChanger(ctx, w, h, d, o = {}) {
  const fz = d / 2;
  ctx.rbox(w, h * 0.45, d, "dark", 0, h * 0.25, 0, { r: 0.01 });
  ctx.box(w * 0.4, h * 0.08, 6e-3, "porcelainWhite", 0, h * 0.35, fz + 2e-3);
  ctx.cyl(0.02, 0.02, h * 0.5, "steel", 0, h * 0.72, -d * 0.2, { seg: 8 });
  ctx.cyl(d * 0.35, d * 0.35, h * 0.1, "tank", 0, h * 0.95, -d * 0.2, { seg: 16 });
  if (!ctx.low) {
    ctx.cyl(w * 0.12, w * 0.12, 0.01, "dial", -w * 0.2, h * 0.2, fz + 5e-3, { rx: Math.PI / 2, seg: 20 });
    ctx.box(4e-3, w * 0.1, 4e-3, "red", -w * 0.2, h * 0.2 + w * 0.04, fz + 0.012);
    ctx.cyl(0.02, 0.02, 0.02, "steel", w * 0.25, h * 0.14, fz + 0.01, { rx: Math.PI / 2, seg: 12 });
    ctx.cyl(d * 0.18, d * 0.18, w * 0.25, "darkSteel", w / 2 + w * 0.125, h * 0.16, 0, { rz: Math.PI / 2, seg: 14 });
    ctx.box(d * 0.28, d * 0.25, d * 0.28, "dark", 0, h * 0.85, -d * 0.2);
    ctx.box(0.03, 0.03, 0.01, "black", w * 0.25, h * 0.4, fz + 5e-3);
  }
  if (ctx.high) {
    for (let a = 0; a < 8; a++) ctx.box(0.015, 0.01, 0.015, "steel", Math.cos(a / 8 * TAU) * d * 0.3, h + 5e-3, -d * 0.2 + Math.sin(a / 8 * TAU) * d * 0.3);
    ctx.plate([o.position ? "TAP " + o.position : "TAP"], w * 0.38, h * 0.07, 0, h * 0.35, fz + 6e-3, 0, { bg: "#e8e6df", fg: "#1d2329", center: true, border: false });
  }
  ctx.mark("Motor-drive cabinet", 0, h * 0.3, fz + 0.01);
  ctx.mark("Position indicator", -w * 0.2, h * 0.2, fz + 0.012);
  ctx.mark("Hand crank (emergency)", w * 0.25, h * 0.14, fz + 0.02);
  ctx.mark("Drive motor", w / 2 + w * 0.125, h * 0.16, d * 0.18);
  ctx.mark("Drive shaft", 0.02, h * 0.68, -d * 0.2);
  ctx.mark("Bevel gear box", 0, h * 0.85, -d * 0.2 + d * 0.14);
  ctx.mark(o.oltc ? "Diverter switch head (on the tank)" : "Selector head (on the tank)", 0, h, -d * 0.2 + d * 0.35);
}
function fuseRow(ctx, w, h, d, n) {
  ctx.box(w, 0.03, d, "darkSteel", 0, 0.015, 0);
  const xs = [];
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i + 0.5) * (w / n);
    xs.push(x);
    for (const y of [0.05, h - 0.03]) ctx.box(0.05, 0.025, d * 0.7, "copper", x, y, 0);
    ctx.cyl(0.025, 0.025, h - 0.1, "porcelainWhite", x, h / 2, 0, { seg: 12 });
    if (!ctx.low) {
      ctx.box(0.014, 0.014, 6e-3, "red", x, h * 0.6, 0.027);
      ctx.box(0.03, 0.015, 0.012, "steel", x, h * 0.42, 0.027);
      if (i > 0) ctx.box(4e-3, h * 0.9, d * 0.9, "black", x - w / n / 2, h * 0.48, 0);
    }
    if (ctx.high) ctx.plate([n === 2 ? ["DC+", "DC\u2212"][i] : "F" + (i + 1)], Math.min(0.06, w / n * 0.7), 0.025, x, 0.015, d / 2 + 2e-3, 0, { bg: "#e9ebe8", fg: "#1d2329", center: true, border: false });
  }
  ctx.mark("Fuse link (ceramic body)", xs[0], h * 0.5, 0.03);
  ctx.mark("Fuse base and contacts", xs[0], 0.05, d * 0.36);
  ctx.mark("Blown-fuse indicator", xs[n - 1], h * 0.6, 0.03);
  if (n > 1) ctx.mark("Phase barrier", xs[1] - w / n / 2, h * 0.85, d * 0.45);
}
function networkBox(ctx, w, h, d) {
  const fz = d / 2;
  ctx.rbox(w, h, d, "darkSteel", 0, h / 2, 0, { r: 4e-3 });
  const n = ctx.low ? 4 : 6;
  for (let k2 = 0; k2 < n; k2++) ctx.box(0.025, h * 0.4, 6e-3, "black", -w * 0.42 + k2 * w * 0.09, h / 2, fz + 2e-3);
  if (!ctx.low) {
    ctx.row(n, 6e-3, 6e-3, 4e-3, "led", -w * 0.42, h * 0.82, fz + 2e-3, [w * 0.09, 0, 0]);
    ctx.row(4, 0.018, h * 0.3, 6e-3, "steel", w * 0.15, h / 2, fz + 2e-3, [Math.max(0.022, w * 0.06), 0, 0]);
    for (const sx of [-1, 1]) ctx.box(0.02, h, 4e-3, "darkSteel", sx * (w / 2 + 0.01), h / 2, fz - 2e-3);
    ctx.row(2, w * 0.2, h * 0.7, 0.02, "black", -w * 0.2, h / 2, -d / 2 - 0.01, [w * 0.35, 0, 0]);
  }
  if (ctx.high) for (let k2 = 0; k2 < 4; k2++) {
    const x = w * 0.15 + k2 * Math.max(0.022, w * 0.06);
    ctx.pipe([[x, h / 2, fz + 5e-3], [x, h / 2, fz + 0.04], [x, -0.03, fz + 0.05]], 3e-3, "fiber");
  }
  ctx.mark("Copper ports (RJ45)", -w * 0.3, h / 2, fz + 5e-3);
  ctx.mark("Fibre ports (station ring)", w * 0.24, h / 2, fz + 5e-3);
  ctx.mark("Port status LEDs", -w * 0.42, h * 0.82, fz + 4e-3);
  ctx.mark("Dual power supplies", -w * 0.05, h / 2, -d / 2 - 0.02);
}
function upsCabinet(ctx, w, h, d) {
  const fz = d / 2;
  ctx.rbox(w, h, d, "dark", 0, h / 2, 0, { r: 0.01 });
  for (let k2 = 0; k2 < 3; k2++) ctx.box(w - 0.08, h * 0.16, 0.01, "black", 0, h * 0.18 + k2 * h * 0.2, fz + 4e-3);
  ctx.box(w * 0.4, h * 0.08, 6e-3, "screen", 0, h * 0.85, fz + 4e-3);
  if (!ctx.low) {
    const bw = (w - 0.16) / 4;
    for (let k2 = 0; k2 < 2; k2++) {
      ctx.row(4, bw - 0.015, h * 0.12, 0.012, "darkSteel", -w / 2 + 0.08 + bw / 2, h * 0.18 + k2 * h * 0.2, fz + 0.01, [bw, 0, 0]);
      if (ctx.high) ctx.row(4, 0.012, 0.01, 6e-3, "red", -w / 2 + 0.08 + bw * 0.3, h * 0.18 + k2 * h * 0.2 + h * 0.05, fz + 0.019, [bw, 0, 0]);
    }
    ctx.box(w - 0.12, h * 0.12, 8e-3, "vent", 0, h * 0.58, fz + 0.01, { uv: [2, 1] });
    ctx.row(4, 0.02, 0.015, 6e-3, "black", -w * 0.12, h * 0.78, fz + 4e-3, [0.03, 0, 0]);
    ctx.row(3, 0.012, 0.012, 6e-3, "led", w * 0.3, h * 0.88, fz + 4e-3, [0, -0.025, 0]);
    for (let k2 = 0; k2 < 3; k2++) ctx.cyl(0.02, 0.02, 0.015, "black", -w * 0.25 + k2 * w * 0.25, h * 0.71, fz + 8e-3, { rx: Math.PI / 2, seg: 12 });
  }
  ctx.mark("Control display", 0, h * 0.85, fz + 8e-3);
  ctx.mark("Input / output / bypass switches", -w * 0.25, h * 0.71, fz + 0.016);
  ctx.mark("Rectifier and inverter module", 0, h * 0.58, fz + 0.015);
  ctx.mark("Battery blocks (12 V)", 0, h * 0.38, fz + 0.016);
}
function gpsAntenna(ctx, h) {
  ctx.cyl(0.02, 0.025, h, "steel", 0, h / 2, 0, { seg: 8 });
  ctx.lathe([[1e-3, 0], [0.06, 0], [0.06, 0.04], [0.04, 0.08], [1e-3, 0.09]], "porcelainWhite", 0, h, 0, { seg: 16 });
  if (!ctx.low) {
    ctx.box(0.08, 0.02, 0.08, "steel", 0, 0.01, 0);
    ctx.box(8e-3, h, 8e-3, "black", 0.03, h / 2, 0);
    ctx.box(0.05, 0.06, 0.03, "dark", 0.06, 0.05, 0);
  }
  ctx.mark("GNSS antenna (GPS / BeiDou)", 0, h + 0.07, 0.06);
  ctx.mark("Coaxial cable", 0.03, h * 0.55, 8e-3);
  ctx.mark("Lightning protector", 0.06, 0.05, 0.02);
}
function surgeArrester(ctx, h) {
  ctx.box(0.2, 0.05, 0.2, "galvanized", 0, 0.025, 0);
  ctx.bushing(h - 0.1, 0.04, 0.09, Math.max(4, Math.round(h * 6)), "polymer", 0, 0.05, 0);
  ctx.box(0.08, 0.1, 0.05, "dark", 0.12, 0.2, 0);
  if (!ctx.low) {
    ctx.cyl(0.06, 0.07, 0.04, "insulatorGrey", 0, 0.07, 0, { seg: 14 });
    ctx.cyl(0.05, 0.05, 0.02, "galvanized", 0, h - 0.04, 0, { seg: 14 });
    ctx.box(0.1, 0.012, 0.03, "aluminium", 0.05, h - 0.025, 0);
    ctx.cyl(0.03, 0.03, 6e-3, "dial", 0.12, 0.2, 0.028, { rx: Math.PI / 2, seg: 14 });
    ctx.box(0.015, 0.1, 4e-3, "copper", 0.12, 0.1, 0.02);
    if (h > 1.4) torus(ctx, 0.2 + h * 0.03, 0.02, "aluminium", 0, h - 0.15, 0, { rx: Math.PI / 2 });
  }
  ctx.mark("Metal-oxide varistors (inside the housing)", 0, h * 0.55, 0.09);
  ctx.mark("Line terminal", 0.08, h - 0.02, 0.02);
  ctx.mark("Surge counter", 0.12, 0.2, 0.032);
  ctx.mark("Earth connection", 0.12, 0.07, 0.025);
  if (h > 1.4) ctx.mark("Grading ring", 0, h - 0.15, 0.2 + h * 0.03);
}
function disconnector(ctx, span, h) {
  for (const z of [-span / 2, span / 2]) {
    ctx.box(0.25, 0.06, 0.25, "galvanized", 0, 0.03, z);
    ctx.bushing(h * 0.7, 0.04, 0.09, 5, "insulatorGrey", 0, 0.06, z);
  }
  ctx.box(0.04, 0.04, span, "copper", 0, h * 0.78, 0);
  ctx.box(0.15, 0.25, 0.15, "dark", 0, 0.15, 0);
  ctx.box(0.03, h * 0.5, 0.03, "red", 0.2, h * 0.3, span / 2);
  if (!ctx.low) {
    ctx.box(0.12, 0.06, span + 0.3, "galvanized", 0, 0.03, 0);
    ctx.box(0.1, 0.1, 0.08, "copper", 0, h * 0.78, span / 2);
    ctx.box(0.08, 0.08, 0.1, "galvanized", 0, h * 0.78, -span / 2);
    ctx.box(0.02, 0.02, span / 2, "steel", 0.05, 0.2, -span / 4);
    ctx.box(0.05, 0.05, 0.05, "copper", 0.16, h * 0.56, span / 2);
  }
  if (ctx.high) ctx.bar([0, h * 0.78, span / 2], [0.12, h * 0.95, span / 2 + 0.06], 8e-3, "steel");
  ctx.mark("Post insulator", 0.09, h * 0.4, -span / 2);
  ctx.mark("Main blade", 0, h * 0.78 + 0.03, 0);
  ctx.mark("Fixed contact", 0.05, h * 0.78, span / 2);
  ctx.mark("Earthing blade", 0.2, h * 0.3, span / 2);
  ctx.mark("Operating mechanism", 0.075, 0.15, 0.08);
}
function insulatorString(ctx, l, discs) {
  ctx.bushing(l, 0.025, 0.1, discs, "insulatorGrey", 0, 0, 0);
  ctx.box(0.06, 0.06, 0.06, "galvanized", 0, l, 0);
}
function insulatorDiscString(ctx, l, n) {
  if (ctx.low) ctx.bushing(l, 0.03, 0.12, n, "insulatorGrey", 0, 0, 0);
  else {
    const s = l / n;
    for (let k2 = 0; k2 < n; k2++) {
      const y = k2 * s;
      ctx.lathe([[1e-3, s * 0.22], [0.12, s * 0.3], [0.125, s * 0.38], [0.05, s * 0.55], [0.03, s * 0.62], [1e-3, s * 0.62]], "insulatorGrey", 0, y, 0, { seg: 20 });
      ctx.cyl(0.03, 0.035, s * 0.42, "galvanized", 0, y + s * 0.62 + s * 0.17, 0, { seg: 10 });
    }
    ctx.box(0.06, 0.08, 0.06, "galvanized", 0, l + 0.02, 0);
    ctx.box(0.12, 0.05, 0.06, "galvanized", 0, -0.02, 0);
    ctx.cyl(0.015, 0.015, 0.7, "wire", 0, -0.05, 0, { rz: Math.PI / 2, seg: 10 });
  }
  if (ctx.high) {
    ctx.bar([0, l - 0.05, 0], [0.25, l - 0.2, 0], 8e-3, "galvanized");
    ctx.bar([0, 0.02, 0], [0.25, 0.18, 0], 8e-3, "galvanized");
  }
  ctx.mark(`Cap-and-pin insulator discs (${n})`, 0, l * 0.55, 0.13);
  ctx.mark("Arcing horns", 0.25, 0.18, 0);
  ctx.mark("Suspension clamp", 0, -0.02, 0.04);
  ctx.mark("Line conductor", 0.3, -0.05, 0.016);
  ctx.mark("Top fitting (to the gantry)", 0, l + 0.04, 0.04);
}
function transformerBushing(ctx, h, rb, rs, n, mat = "porcelainBrown", o = {}) {
  ctx.bushing(h, rb, rs, n, mat, 0, 0, 0);
  if (!ctx.low) {
    ctx.cyl(rs * 1.25, rs * 1.25, 0.03, "tank", 0, 0.015, 0, { seg: 20 });
    ctx.cyl(rb * 0.45, rb * 0.45, 0.08, "copper", 0, h + 0.04, 0, { seg: 10 });
    ctx.box(rb * 1.8, 0.02, rb * 0.9, "aluminium", rb * 0.6, h + 0.07, 0);
    if (o.oil) {
      ctx.cyl(rb * 1.35, rb * 1.35, 0.1, "steel", 0, h - 0.05, 0, { seg: 16 });
      ctx.box(rb * 0.7, 0.05, 0.01, "glass", 0, h - 0.05, rb * 1.35 + 5e-3);
      ctx.cyl(0.015, 0.015, 0.04, "steel", rs * 1.25 + 0.02, 0.05, 0, { rz: Math.PI / 2, seg: 8 });
    }
  }
  if (ctx.high) for (let a = 0; a < 6; a++) ctx.box(0.015, 0.012, 0.015, "steel", Math.cos(a / 6 * TAU) * rs * 1.1, 0.036, Math.sin(a / 6 * TAU) * rs * 1.1);
  ctx.mark(mat === "polymer" ? "Composite sheds" : "Porcelain sheds", 0, h * 0.5, rs);
  ctx.mark("Mounting flange", 0, 0.02, rs * 1.25);
  ctx.mark("Line terminal (stud and palm)", rb * 0.6, h + 0.08, rb * 0.5);
  if (o.oil) {
    ctx.mark("Oil level window", 0, h - 0.05, rb * 1.35 + 0.01);
    ctx.mark("Test tap", rs * 1.25 + 0.04, 0.05, 0);
  }
}
function postInsulator(ctx, h, rb, rs, n, mat = "insulatorGrey") {
  ctx.bushing(h, rb, rs, n, mat, 0, 0, 0);
  if (!ctx.low) {
    ctx.cyl(rb * 1.4, rb * 1.7, 0.04, "galvanized", 0, 0.02, 0, { seg: 12 });
    ctx.box(rb * 2.5, 0.04, rb * 2.5, "galvanized", 0, h + 0.02, 0);
    ctx.cyl(0.012, 0.012, 0.6, "wire", 0, h + 0.05, 0, { rz: Math.PI / 2, seg: 8 });
  }
  ctx.mark("Insulator sheds", 0, h * 0.5, rs);
  ctx.mark("Conductor clamp", 0, h + 0.03, rb * 1.3);
  ctx.mark("Line conductor", 0.25, h + 0.05, 0.014);
  ctx.mark("Steel pin (to the cross-arm)", 0, 0.02, rb * 1.7);
}
function cableTermination(ctx, h) {
  ctx.bushing(h, 0.025, 0.06, 3, "polymer", 0, 0, 0);
  if (!ctx.low) {
    ctx.cyl(0.03, 0.03, 0.4, "cableMV", 0, -0.2, 0, { seg: 12 });
    ctx.cyl(0.036, 0.03, 0.06, "black", 0, 0.03, 0, { seg: 12 });
    ctx.box(0.05, 0.03, 0.02, "copper", 0, h + 0.015, 0);
    ctx.box(6e-3, 0.12, 6e-3, "copper", 0.034, -0.03, 0);
  }
  ctx.mark("Composite sheds", 0, h * 0.6, 0.06);
  ctx.mark("Stress cone (field control)", 0, 0.04, 0.037);
  ctx.mark("Cable lug", 0, h + 0.02, 0.012);
  ctx.mark("Earth screen connection", 0.035, -0.04, 5e-3);
  ctx.mark("MV cable (from the switchgear)", 0, -0.25, 0.031);
}
function airCoreReactor(ctx) {
  const yc = 0.6;
  const hc = 0.9;
  if (ctx.low) ctx.bushing(0.6, 0.04, 0.09, 5, "insulatorGrey", 0, 0, 0);
  else for (let k2 = 0; k2 < 3; k2++) {
    const a = k2 / 3 * TAU + Math.PI / 6;
    ctx.bushing(0.6, 0.03, 0.07, 5, "insulatorGrey", Math.cos(a) * 0.22, 0, Math.sin(a) * 0.22);
  }
  if (ctx.low) ctx.lathe([[0.2, 0], [0.36, 0], [0.36, hc], [0.2, hc], [0.2, 0]], "winding", 0, yc, 0, { seg: 24 });
  else {
    ctx.lathe([[0.2, 0], [0.27, 0], [0.27, hc], [0.2, hc], [0.2, 0]], "winding", 0, yc, 0, { seg: 24 });
    ctx.lathe([[0.29, 0], [0.36, 0], [0.36, hc], [0.29, hc], [0.29, 0]], "winding", 0, yc, 0, { seg: 24 });
    for (const y of [yc, yc + hc]) for (let k2 = 0; k2 < 6; k2++) {
      const a = k2 / 6 * TAU;
      ctx.box(0.4, 0.035, 0.05, "aluminium", Math.cos(a) * 0.2, y, Math.sin(a) * 0.2, { ry: -a });
    }
    ctx.box(0.12, 0.03, 0.06, "aluminium", 0.43, yc + hc, 0);
    ctx.box(0.12, 0.03, 0.06, "aluminium", -0.43, yc, 0);
  }
  if (ctx.high) for (const f of [0.25, 0.5, 0.75]) torus(ctx, 0.362, 6e-3, "darkSteel", 0, yc + hc * f, 0, { rx: Math.PI / 2, ts: 32 });
  if (ctx.low) for (const y of [yc, yc + hc]) ctx.box(0.78, 0.04, 0.06, "darkSteel", 0, y, 0);
  ctx.mark("Aluminium winding (epoxy-impregnated)", 0, yc + hc * 0.55, 0.36);
  ctx.mark("Cooling duct between layers", 0, yc + hc + 0.02, 0.28);
  ctx.mark("Spider arms", 0.3, yc + hc, 0.17);
  ctx.mark("Support insulators", 0.19, 0.3, 0.11);
  ctx.mark("Terminal", 0.47, yc + hc + 0.02, 0);
}
function support(ctx, h, w = 0.22) {
  ctx.box(w, h, w, "galvanized", 0, h / 2, 0);
  ctx.box(w * 2.2, 0.05, w * 2.2, "galvanized", 0, h - 0.025, 0);
  if (!ctx.low) {
    ctx.box(w * 2.6, 0.12, w * 2.6, "concrete", 0, 0.06, 0);
    ctx.box(w * 1.6, 0.03, w * 1.6, "galvanized", 0, 0.135, 0);
    ctx.box(0.012, h * 0.5, 4e-3, "earthGreen", w / 2 + 3e-3, h * 0.25, w * 0.3);
  }
  if (ctx.high) for (const sx of [-1, 1]) for (const sz of [-1, 1]) ctx.cyl(0.012, 0.012, 0.05, "steel", sx * w * 0.65, 0.17, sz * w * 0.65, { seg: 6 });
  ctx.mark("Steel support column", w / 2, h * 0.4, w / 2);
}
function sf6Pole(ctx, hs, hi) {
  support(ctx, hs, 0.24);
  ctx.box(0.4, 0.32, 0.4, "galvanized", 0, hs + 0.16, 0);
  const h1 = hi * 0.5;
  ctx.bushing(h1, 0.1, 0.17, Math.max(4, Math.round(h1 * 8)), "insulatorGrey", 0, hs + 0.32, 0);
  const y1 = hs + 0.32 + h1;
  ctx.cyl(0.17, 0.17, 0.1, "galvanized", 0, y1 + 0.05, 0, { seg: 16 });
  ctx.box(0.3, 0.05, 0.12, "copper", 0.25, y1 + 0.05, 0);
  const h2 = hi * 0.5;
  ctx.bushing(h2, 0.13, 0.2, Math.max(4, Math.round(h2 * 8)), "insulatorGrey", 0, y1 + 0.1, 0);
  const y2 = y1 + 0.1 + h2;
  ctx.cyl(0.2, 0.2, 0.16, "galvanized", 0, y2 + 0.08, 0, { seg: 16 });
  ctx.box(0.3, 0.05, 0.12, "copper", -0.25, y2 + 0.08, 0);
  if (!ctx.low) {
    ctx.box(0.1, 0.12, 0.06, "dark", 0, hs + 0.2, 0.23);
    ctx.cyl(0.04, 0.04, 0.015, "dial", 0, hs + 0.22, 0.267, { rx: Math.PI / 2, seg: 16 });
    ctx.cyl(0.012, 0.012, 0.05, "copper", 0.13, hs + 0.08, 0.22, { rx: Math.PI / 2, seg: 8 });
    torus(ctx, 0.205, 0.018, "aluminium", 0, y2 + 0.08, 0, { rx: Math.PI / 2 });
  }
  if (ctx.high) for (let a = 0; a < 8; a++) ctx.box(0.02, 0.015, 0.02, "steel", Math.cos(a / 8 * TAU) * 0.15, y1 + 0.1, Math.sin(a / 8 * TAU) * 0.15);
  ctx.mark("Interrupter (SF6 gas chamber)", 0, y1 + 0.1 + h2 * 0.5, 0.2);
  ctx.mark("Support insulator (operating rod inside)", 0, hs + 0.32 + h1 * 0.5, 0.17);
  ctx.mark("Terminal pads", 0.36, y1 + 0.05, 0.06);
  ctx.mark("SF6 density monitor", 0, hs + 0.22, 0.28);
  ctx.mark("Linkage housing", 0.15, hs + 0.3, 0.2);
  return y2 + 0.16;
}
function breakerDrive(ctx, hs, ph) {
  ctx.rbox(0.62, 0.95, 0.45, "cabinet", 0, 1.25, 0.36, { r: 0.02 });
  if (!ctx.low) {
    ctx.box(0.2, 0.08, 0.01, "red", -0.12, 1.5, 0.586);
    ctx.box(0.2, 0.08, 0.01, "screenGreen", 0.12, 1.5, 0.586);
    ctx.handle(0.24, 1.2, 0.585);
    ctx.box(0.1, 0.05, 0.01, "yellow", -0.12, 1.36, 0.588);
    ctx.box(0.08, 0.03, 0.01, "dial", 0.12, 1.36, 0.588);
    ctx.cyl(0.025, 0.025, 0.015, "black", 0, 1.62, 0.59, { rx: Math.PI / 2, seg: 12 });
    ctx.row(3, 0.04, 0.04, 0.04, "black", -0.15, 0.76, 0.36, [0.15, 0, 0]);
    ctx.box(0.12, 0.12, 0.12, "galvanized", 0, hs + 0.16, 0.36);
  }
  ctx.box(0.05, hs - 1.7, 0.05, "steel", 0, (hs + 1.7) / 2 - 0.05, 0.36);
  ctx.box(0.06, 0.06, 2 * ph, "steel", 0, hs + 0.16, 0.24);
  ctx.mark("Spring operating mechanism", 0, 1.1, 0.59);
  ctx.mark("Open / close buttons", 0, 1.5, 0.595);
  ctx.mark("Spring charged indicator", -0.12, 1.36, 0.595);
  ctx.mark("Operations counter", 0.12, 1.36, 0.595);
  ctx.mark("Vertical drive rod", 0.03, (hs + 1.7) / 2, 0.36);
  ctx.mark("Linkage to the three poles", 0, hs + 0.2, 0.24 + ph * 0.5);
}
function ctHead(ctx, hs, hp) {
  support(ctx, hs, 0.22);
  ctx.box(0.5, 0.25, 0.5, "tank", 0, hs + 0.125, 0);
  ctx.bushing(hp, 0.1, 0.18, Math.max(5, Math.round(hp * 8)), "porcelainBrown", 0, hs + 0.25, 0);
  const y = hs + 0.25 + hp;
  ctx.cyl(0.24, 0.24, 0.62, "tank", 0, y + 0.22, 0, { rz: Math.PI / 2, seg: 20 });
  for (const sx of [-1, 1]) ctx.box(0.12, 0.05, 0.1, "copper", sx * 0.37, y + 0.24, 0);
  if (!ctx.low) {
    ctx.cyl(0.06, 0.06, 0.1, "glass", 0, y + 0.5, 0, { seg: 10 });
    ctx.box(0.25, 0.2, 0.06, "dark", 0, hs + 0.125, 0.28);
    ctx.box(0.06, 0.04, 0.02, "copper", 0.2, hs + 0.05, 0.26);
    ctx.cyl(0.2, 0.2, 0.04, "tank", 0, y + 0, 0, { seg: 16 });
  }
  if (ctx.high) for (const sx of [-1, 1]) ctx.plate([sx < 0 ? "P1" : "P2"], 0.08, 0.04, sx * 0.37, y + 0.33, 0.05, 0, { bg: "#e9ebe8", fg: "#1d2329", center: true, border: false });
  ctx.mark("Head tank (secondary cores inside)", 0, y + 0.22, 0.25);
  ctx.mark("Primary terminals P1 / P2", 0.42, y + 0.26, 0.06);
  ctx.mark("Porcelain insulator (oil-filled)", 0, hs + 0.25 + hp * 0.5, 0.18);
  ctx.mark("Oil level window", 0, y + 0.5, 0.07);
  ctx.mark("Secondary terminal box", 0, hs + 0.125, 0.31);
  return y + 0.46;
}
function cvtColumn(ctx, hs, hc) {
  support(ctx, hs, 0.2);
  ctx.rbox(0.55, 0.55, 0.45, "tank", 0, hs + 0.275, 0, { r: 0.03 });
  if (!ctx.low) {
    ctx.box(0.22, 0.22, 0.04, "dark", 0, hs + 0.25, 0.24);
    ctx.box(0.06, 0.1, 0.01, "glass", 0.2, hs + 0.42, 0.23);
    ctx.cyl(0.03, 0.03, 0.12, "porcelainWhite", 0.33, hs + 0.35, 0, { rz: Math.PI / 2, seg: 10 });
  }
  const n = Math.max(4, Math.round(hc * 7));
  ctx.bushing(hc / 2, 0.09, 0.16, Math.round(n / 2), "porcelainBrown", 0, hs + 0.55, 0);
  ctx.cyl(0.14, 0.14, 0.06, "galvanized", 0, hs + 0.55 + hc / 2, 0, { seg: 16 });
  ctx.bushing(hc / 2, 0.09, 0.16, Math.round(n / 2), "porcelainBrown", 0, hs + 0.58 + hc / 2, 0);
  const y = hs + 0.58 + hc;
  ctx.cyl(0.16, 0.16, 0.1, "galvanized", 0, y + 0.05, 0, { seg: 16 });
  ctx.box(0.06, 0.2, 0.06, "copper", 0, y + 0.2, 0);
  if (!ctx.low) torus(ctx, 0.2, 0.018, "aluminium", 0, y + 0.05, 0, { rx: Math.PI / 2 });
  ctx.mark("Upper capacitor stack", 0, hs + 0.58 + hc * 0.75, 0.16);
  ctx.mark("Lower capacitor stack", 0, hs + 0.55 + hc * 0.25, 0.16);
  ctx.mark("Electromagnetic unit (EMU)", -0.15, hs + 0.42, 0.23);
  ctx.mark("Secondary terminal box", 0, hs + 0.25, 0.26);
  ctx.mark("Carrier (HF) terminal", 0.39, hs + 0.35, 0);
  ctx.mark("Line terminal", 0, y + 0.22, 0.03);
  return y + 0.3;
}
function hvDisconnector(ctx, hs, span, hp, o = {}) {
  for (const x of [-span / 2, span / 2]) ctx.within(ctx.group(x, 0, 0), () => support(ctx, hs, 0.18));
  ctx.box(span + 0.5, 0.16, 0.16, "galvanized", 0, hs + 0.08, 0);
  for (const x of [-span / 2, span / 2]) {
    ctx.cyl(0.12, 0.12, 0.1, "galvanized", x, hs + 0.21, 0, { seg: 12 });
    ctx.bushing(hp, 0.06, 0.12, Math.max(4, Math.round(hp * 6)), "insulatorGrey", x, hs + 0.26, 0);
  }
  const yb = hs + 0.26 + hp + 0.05;
  ctx.box(span, 0.05, 0.06, "copper", 0, yb, 0);
  for (const x of [-span / 2, span / 2]) ctx.box(0.16, 0.08, 0.14, "galvanized", x, yb, 0);
  ctx.box(0.3, 0.45, 0.25, "cabinet", 0, 1, 0.25);
  let ex = 0;
  if (o.earth !== false) {
    ex = (o.earth === "left" ? -1 : 1) * span / 2;
    ctx.box(0.05, hp * 0.9, 0.05, "red", ex + Math.sign(ex) * 0.22, hs + 0.26 + hp * 0.45, 0);
  }
  if (!ctx.low) {
    ctx.box(0.12, 0.1, 0.1, "copper", 0, yb, 0);
    ctx.box(span, 0.03, 0.03, "steel", 0, hs + 0.2, 0.12);
    if (hs > 1.3) ctx.box(0.03, hs - 1.07, 0.03, "steel", 0, (hs + 1.385) / 2, 0.2);
    ctx.box(0.02, 0.1, 0.02, "handle", 0.1, 1, 0.385);
    if (o.earth !== false) ctx.box(0.06, 0.08, 0.06, "copper", ex + Math.sign(ex) * 0.16, yb - 0.05, 0);
  }
  if (ctx.high) ctx.row(4, 0.012, 0.08, 0.02, "copper", -0.03, yb + 0.07, 0, [0.02, 0, 0]);
  ctx.mark("Rotating post insulator", -span / 2, hs + 0.26 + hp * 0.5, 0.12);
  ctx.mark("Main blade (centre break)", -span / 4, yb + 0.03, 0.04);
  ctx.mark("Contact jaw", 0, yb + 0.05, 0.06);
  if (o.earth !== false) ctx.mark("Earthing blade", ex + Math.sign(ex) * 0.22, hs + 0.26 + hp * 0.45, 0.03);
  ctx.mark("Motor drive box", 0, 1, 0.38);
  ctx.mark("Base frame", span / 4, hs + 0.08, 0.08);
  return yb + 0.04;
}
function arresterOnSupport(ctx, hs, ha) {
  support(ctx, hs, 0.2);
  ctx.within(ctx.group(0, hs, 0), () => surgeArrester(ctx, ha));
  return hs + ha + 0.05;
}
function kiosk(ctx, w, h, d) {
  const fz = d / 2;
  ctx.box(w + 0.1, 0.15, d + 0.1, "concrete", 0, 0.075, 0);
  ctx.rbox(w, h, d, "cabinet", 0, 0.15 + h / 2, 0, { r: 0.02 });
  if (!ctx.low) {
    ctx.box(w * 0.9, 0.04, d + 0.06, "cabinet", 0, 0.17 + h, 0);
    ctx.handle(w * 0.36, 0.15 + h * 0.5, fz + 1e-3);
    ctx.box(w * 0.3, 0.05, 0.01, "screenGreen", -w * 0.2, 0.15 + h * 0.8, fz + 6e-3);
    ctx.box(w * 0.5, h * 0.2, 6e-3, "dial", -w * 0.12, 0.15 + h * 0.62, fz + 4e-3);
    ctx.box(w * 0.4, 8e-3, 8e-3, "black", -w * 0.12, 0.15 + h * 0.62, fz + 8e-3);
    ctx.row(3, 0.022, 0.022, 0.01, "red", -w * 0.3, 0.15 + h * 0.62, fz + 0.01, [w * 0.18, 0, 0]);
    ctx.cyl(0.025, 0.025, 0.015, "black", -w * 0.25, 0.15 + h * 0.42, fz + 8e-3, { rx: Math.PI / 2, seg: 12 });
    ctx.box(0.03, 0.03, 0.012, "screenGreen", -w * 0.08, 0.15 + h * 0.42, fz + 6e-3);
    ctx.box(0.03, 0.03, 0.012, "red", w * 0.05, 0.15 + h * 0.42, fz + 6e-3);
    ctx.row(3, 0.03, 0.04, 0.04, "black", w / 2 + 0.015, 0.25, -d * 0.25, [0, 0, d * 0.25]);
    ctx.box(w * 0.4, h * 0.08, 6e-3, "vent", 0, 0.15 + h * 0.12, fz + 4e-3, { uv: [2, 1] });
  }
  ctx.mark("Mimic diagram with position lamps", -w * 0.12, 0.15 + h * 0.66, fz + 0.01);
  ctx.mark("Local / remote switch", -w * 0.25, 0.15 + h * 0.42, fz + 0.016);
  ctx.mark("Open / close buttons", 0, 0.15 + h * 0.36, fz + 0.012);
  ctx.mark("Terminals inside (CT / VT wiring)", w * 0.2, 0.15 + h * 0.5, fz);
  ctx.mark("Cable glands", w / 2 + 0.03, 0.25, 0);
  ctx.mark("Heater vent", 0, 0.15 + h * 0.12, fz + 8e-3);
}
function resistorCage(ctx, w, h, d) {
  for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) for (const z of [-d / 2 + 0.05, d / 2 - 0.05]) ctx.box(0.06, 0.45, 0.06, "galvanized", x, 0.225, z);
  ctx.box(w, 0.05, d, "galvanized", 0, 0.475, 0);
  const yc = 0.5 + h / 2;
  if (ctx.low) ctx.box(w, h, d, "vent", 0, yc, 0, { uv: [3, 4] });
  else {
    ctx.box(w, h, 0.01, "vent", 0, yc, -d / 2 + 5e-3, { uv: [3, 4] });
    for (const sx of [-1, 1]) ctx.box(0.01, h, d, "vent", sx * (w / 2 - 5e-3), yc, 0, { uv: [4, 4] });
    ctx.row(9, 8e-3, h, 8e-3, "galvanized", -w / 2 + w / 10, yc, d / 2 - 4e-3, [w / 10, 0, 0]);
    ctx.box(w, 0.03, 0.02, "galvanized", 0, 0.5 + h * 0.5, d / 2 - 6e-3);
  }
  ctx.box(w + 0.06, 0.06, d + 0.06, "galvanized", 0, 0.5 + h + 0.03, 0);
  if (!ctx.low) {
    for (let k2 = 0; k2 < 4; k2++) {
      const y = 0.65 + k2 * (h - 0.3) / 3;
      ctx.box(w * 0.8, 0.05, d * 0.7, "heatsink", 0, y, 0);
      if (ctx.high) ctx.row(7, w * 0.8, 0.012, 0.01, "steel", 0, y + 0.032, -d * 0.3, [0, 0, d * 0.1]);
      for (const sx of [-1, 1]) ctx.cyl(0.02, 0.02, 0.07, "porcelainWhite", sx * w * 0.43, y, 0, { seg: 8 });
    }
    ctx.box(0.02, h - 0.3, 0.02, "steel", w * 0.38, 0.65 + (h - 0.3) / 2, d * 0.3);
    ctx.bushing(0.35, 0.03, 0.07, 3, "insulatorGrey", 0, 0.5 + h + 0.06, 0);
    ctx.box(0.08, 0.015, 0.04, "aluminium", 0, 0.5 + h + 0.42, 0);
    ctx.box(0.06, 0.04, 0.02, "copper", w / 2 - 0.08, 0.5, d / 2 + 0.02);
    ctx.box(0.015, 0.45, 4e-3, "earthGreen", w / 2 - 0.08, 0.25, d / 2 + 0.03);
  }
  ctx.mark("Stainless-steel resistor grids", 0, 0.65 + (h - 0.3) / 3, d * 0.36);
  ctx.mark("Grid insulators", w * 0.43, 0.65, 0.04);
  ctx.mark("Neutral bushing (cable from the transformer)", 0, 0.5 + h + 0.25, 0.07);
  ctx.mark("Earth terminal", w / 2 - 0.08, 0.5, d / 2 + 0.03);
  ctx.mark("Ventilated enclosure", -w / 2, 0.5 + h * 0.7, d * 0.3);
}
function relayPanel(ctx, w, h, d, o = {}) {
  const fz = d / 2;
  ctx.rbox(w, h, d, "cabinet", 0, h / 2, 0, { r: 0.015 });
  if (!ctx.low) ctx.box(w * 0.86, h * 0.86, 0.01, "steel", 0, h * 0.5, fz + 1e-3);
  const devices = o.devices || 4;
  for (let k2 = 0; k2 < devices; k2++) {
    const y = h * 0.82 - k2 * (h * 0.6) / Math.max(1, devices);
    ctx.box(w * 0.7, h * 0.09, 0.02, "dark", 0, y, fz + 5e-3);
    if (!ctx.low) {
      ctx.box(w * 0.18, h * 0.04, 0.01, o.screen === k2 ? "screenGreen" : "screen", -w * 0.18, y, fz + 0.018);
      ctx.row(3, 0.02, 0.02, 0.01, "led", w * 0.08, y + h * 0.015, fz + 0.018, [0.04, 0, 0]);
      ctx.row(4, 0.016, 0.016, 8e-3, "black", w * 0.05, y - h * 0.022, fz + 0.018, [0.025, 0, 0]);
    }
    if (ctx.high) ctx.box(0.012, 0.012, 8e-3, "ledRed", w * 0.28, y + h * 0.015, fz + 0.018);
    if (o.names && o.names[k2]) ctx.mark(o.names[k2], -w * 0.18, y, fz + 0.025);
  }
  if (!ctx.low) {
    doorFrame(ctx, w, h, d);
    ctx.handle(w * 0.4, h * 0.5, fz + 0.035);
    for (let k2 = 0; k2 < 6; k2++) ctx.box(0.05, 0.05, 0.01, k2 % 3 === 0 ? "red" : "black", -w * 0.3 + k2 * 0.1, h * 0.15, fz + 6e-3);
    ctx.row(10, 0.012, 0.05, 0.03, "terminal", -w * 0.38, h * 0.08, fz + 0.016, [0.018, 0, 0]);
    ctx.row(4, 0.02, 0.06, 0.04, "porcelainWhite", w * 0.12, h * 0.08, fz + 0.02, [0.03, 0, 0]);
  }
  ctx.mark("Test switches (isolate the relay for testing)", -w * 0.3 + 0.25, h * 0.15, fz + 0.015);
  ctx.mark("Terminal blocks and MCBs", 0, h * 0.08, fz + 0.035);
}
function batteryCabinet(ctx, w, h, d, shelves = 5) {
  const fz = d / 2;
  ctx.rbox(w, h, d, "cabinet", 0, h / 2, 0, { r: 0.015 });
  const sh = (h - 0.35) / shelves;
  if (!ctx.low) {
    ctx.box(w * 0.86, h * 0.9, 0.01, "steel", 0, h * 0.5, fz + 1e-3);
    for (let k2 = 0; k2 < shelves; k2++) {
      const y = 0.15 + k2 * sh;
      ctx.box(w * 0.84, 0.025, 0.08, "darkSteel", 0, y, fz + 0.04);
      ctx.row(5, w * 0.15, sh * 0.72, 0.07, "black", -w * 0.34, y + 0.0125 + sh * 0.36, fz + 0.04, [w * 0.17, 0, 0]);
      ctx.row(5, 0.025, 0.02, 0.01, "red", -w * 0.37, y + sh * 0.72 + 0.02, fz + 0.08, [w * 0.17, 0, 0]);
      ctx.row(5, 0.025, 0.02, 0.01, "black", -w * 0.31, y + sh * 0.72 + 0.02, fz + 0.08, [w * 0.17, 0, 0]);
      ctx.row(4, w * 0.1, 0.012, 0.012, "copper", -w * 0.255, y + sh * 0.72 + 0.032, fz + 0.085, [w * 0.17, 0, 0]);
      if (ctx.high) ctx.row(5, 0.03, 0.02, 8e-3, "pcb", -w * 0.34, y + sh * 0.5, fz + 0.08, [w * 0.17, 0, 0]);
    }
    ctx.box(w * 0.3, 0.12, 0.05, "dark", 0, h - 0.12, fz + 0.03);
    ctx.box(0.03, 0.06, 0.02, "red", w * 0.08, h - 0.12, fz + 0.06);
    doorFrame(ctx, w, h, d);
  }
  ctx.mark("2 V VRLA cell", -w * 0.34, 0.15 + sh * 0.45, fz + 0.08);
  ctx.mark("Intercell connector", -w * 0.255, 0.15 + sh * 0.72 + 0.04, fz + 0.09);
  ctx.mark("Cell voltage monitor", -w * 0.17, 0.15 + sh * 1.5, fz + 0.085);
  ctx.mark("Battery fuse switch", 0, h - 0.12, fz + 0.06);
}
function doorFrame(ctx, w, h, d) {
  const z = d / 2 + 0.025;
  for (const x of [-w * 0.45, w * 0.45]) ctx.box(0.03, h * 0.9, 0.02, "cabinet", x, h * 0.5, z);
  for (const y of [h * 0.05, h * 0.95]) ctx.box(w * 0.93, 0.03, 0.02, "cabinet", 0, y, z);
}
function drawParts(ctx, p, list) {
  for (const part of list) {
    const ats = Array.isArray(part.at?.[0]) ? part.at : [part.at || [0, 0, 0]];
    ats.forEach((at, i) => {
      const r = Array.isArray(part.rot) ? part.rot[i] || 0 : part.rot || 0;
      ctx.within(ctx.group(at[0], at[1], at[2], r * Math.PI / 180), () => part.build(ctx, p, i));
    });
  }
}

// src/equipment/grid/transformer.js
var transformer_default = defineEquipment({
  type: "transformer",
  name: "Step-up transformer",
  category: "transformation",
  role: "transformer",
  description: "Changes the AC voltage: the PCS output (for example 690 V) goes up to the collection voltage (for example 35 kV). Losses: no-load (iron) losses all the time, load (copper) losses that grow with the square of the load.",
  params: {
    ratedMVA: { default: 5.5, min: 0.05, max: 1e3, unit: "MVA", label: "Rated power" },
    hvVoltage: { default: 35e3, min: 1e3, max: 765e3, unit: "V", label: "HV voltage" },
    lvVoltage: { default: 690, min: 200, max: 4e5, unit: "V", label: "LV voltage" },
    lvWindings: { default: 2, options: [1, 2], label: "LV windings (2 = double split)" },
    uk: { default: 0.07, min: 0.03, max: 0.2, label: "Short-circuit impedance uk" },
    vectorGroup: { default: "Dyn11", label: "Vector group" },
    cooling: { default: "ONAN", options: ["ONAN", "ONAF", "OFAF"], label: "Cooling" },
    noLoadKW: { default: 0, min: 0, max: 500, unit: "kW", label: "No-load loss (0 = typical)" },
    loadLossKW: { default: 0, min: 0, max: 5e3, unit: "kW", label: "Load loss at rated power (0 = typical)" }
  },
  derive: (p) => {
    const s = Math.max(0.45, Math.min(4, Math.cbrt(p.ratedMVA / 5.5)));
    return { s, hvH: 0.35 + p.hvVoltage / 1e3 * 0.015 };
  },
  size: (p) => [3 * p.s, 0.2 + 1.7 * p.s + Math.max(0.75 * p.s + 0.2 * p.s, p.hvH), 3.6 * p.s],
  center: (p) => [0, (0.2 + 1.7 * p.s + Math.max(0.95 * p.s, p.hvH)) / 2, 0],
  ports: (p) => lvGroups(p).map((zc, i, all) => ({
    id: all.length > 1 ? "lv" + (i + 1) : "lv",
    kind: "ac",
    label: all.length > 1 ? `LV winding ${i + 1}` : "LV winding",
    voltage: p.lvVoltage,
    ratedPowerMW: p.ratedMVA / all.length,
    position: [-0.3 * p.s, 0.2 + 1.7 * p.s + 0.3 * Math.max(0.6, p.s), zc],
    normal: [0, 1, 0],
    exit: [-1, 0, 0],
    stub: 0.9 * Math.max(1, p.s)
  })).concat([{
    id: "hv",
    kind: "ac",
    label: "HV winding",
    voltage: p.hvVoltage,
    ratedPowerMW: p.ratedMVA,
    position: [0.35 * p.s, 0.2 + 1.7 * p.s + p.hvH, 0],
    normal: [0, 1, 0],
    exit: [1, 0, 0],
    stub: 0.9 * Math.max(1, p.s)
  }]),
  electrical: (p) => elecOf(p),
  statusLamp: (p) => [0.71 * p.s + 0.02, 0.2 + 1.7 * p.s * 0.9, -0.6 * p.s],
  nameplate: (p) => ({ position: [0.72 * p.s, 0.2 + 1.7 * p.s * 0.72, 0.35 * p.s], rotationY: Math.PI / 2, size: [0.6, 0.14] }),
  summary: (s) => `${fmt(s.loading * 100, 0)} %`,
  live: (s, p) => [
    ["Load", fmt(s.S, 2) + " MVA (" + fmt(s.loading * 100, 0) + " %)"],
    ["HV side P / Q", fmt(s.P, 3) + " MW / " + fmt(s.Q, 3) + " Mvar"],
    ["HV current", fmt(s.S * 1e6 / (SQRT3 * p.hvVoltage), 1) + " A"],
    ["LV current (total)", fmt(s.S * 1e6 / (SQRT3 * p.lvVoltage), 0) + " A"],
    ["Losses", fmt(s.loss, 1) + " kW"]
  ],
  rated: (p) => [
    ["Rating", fmt(p.ratedMVA, 2) + " MVA, " + p.cooling],
    ["Voltages", fmtVoltage(p.hvVoltage) + " / " + fmtVoltage(p.lvVoltage) + (p.lvWindings === 2 ? " (double split)" : "")],
    ["Vector group", p.vectorGroup],
    ["uk", fmt(p.uk * 100, 1) + " %"]
  ],
  parts: (p) => partsOf(p),
  build: {
    high(ctx, p) {
      draw(ctx, p);
    },
    medium(ctx, p) {
      draw(ctx, p);
    },
    low(ctx, p) {
      draw(ctx, p);
    }
  }
});
function elecOf(p) {
  return {
    ratedMVA: p.ratedMVA,
    noLoadKW: p.noLoadKW || p.ratedMVA * 1e3 * 8e-4 * Math.pow(p.ratedMVA / 5.5, -0.15),
    loadLossKW: p.loadLossKW || p.ratedMVA * 1e3 * 75e-4 * Math.pow(p.ratedMVA / 5.5, -0.15),
    uk: p.uk,
    i0: 5e-3
  };
}
function lvGroups(p) {
  return p.lvWindings === 2 ? [-0.62 * p.s, 0.62 * p.s] : [0];
}
function draw(ctx, p) {
  const s = p.s;
  ctx.pad(3 * s, 3.6 * s, 0.2);
  const b = transformerBody(ctx, { s, hvKV: p.hvVoltage / 1e3, lvGroups: lvGroups(p) });
  ctx.plate([`${fmt(p.ratedMVA, p.ratedMVA < 10 ? 1 : 0)} MVA  ${fmtVoltage(p.hvVoltage)}/${fmtVoltage(p.lvVoltage)}`, `${p.vectorGroup}  uk ${fmt(p.uk * 100, 1)} %  ${p.cooling}`], 0.62, 0.2, b.W / 2 + 0.02, 0.2 + b.H * 0.45, 0.3 * s, Math.PI / 2);
  if (ctx.high) ctx.sign(b.W / 2 + 0.02, 0.2 + b.H * 0.45, -0.3 * s, Math.PI / 2, 0.2);
  const n = neutralOf(p);
  if (n) {
    ctx.bushing(n.hb, 0.05, 0.1, Math.max(3, Math.round(n.hb * 8)), "porcelainBrown", ...n.bushing);
    ctx.within(ctx.group(...n.device), () => neutralDevice(ctx));
    if (!ctx.low) ctx.pipe([[n.bushing[0], n.bushing[1] + n.hb, n.bushing[2]], [n.bushing[0] + 0.2, n.bushing[1] + n.hb + 0.1, n.bushing[2] - 0.1], [n.device[0], n.device[1] + 2.05, n.device[2]]], 0.02, "wire");
  }
}
function neutralOf(p) {
  if (!(p.hvVoltage > 52e3 && /^yn/i.test(p.vectorGroup))) return null;
  const s = p.s;
  const top = 0.2 + 1.7 * s;
  return { hb: 0.35 + p.hvVoltage / 1e3 * 5e-3, bushing: [0.35 * s, top, -1 * s], device: [0.7 * s + 0.6 * s, 0.2, -1.3 * s - 0.35 * s] };
}
function neutralDevice(ctx) {
  for (const x of [-0.42, 0.42]) ctx.box(0.08, 1.1, 0.08, "galvanized", x, 0.55, 0);
  ctx.box(1, 0.08, 0.4, "galvanized", 0, 1.14, 0);
  ctx.bushing(0.6, 0.04, 0.08, 4, "insulatorGrey", -0.3, 1.18, 0);
  ctx.box(0.04, 0.5, 0.04, "copper", -0.3, 2, 0.08);
  ctx.box(0.2, 0.3, 0.16, "cabinet", -0.3, 0.75, 0.15);
  ctx.bushing(0.45, 0.03, 0.07, 3, "insulatorGrey", 0.08, 1.18, 0);
  ctx.box(0.25, 0.025, 0.025, "steel", 0.08, 1.7, 0);
  ctx.box(0.025, 0.25, 0.025, "steel", 0.2, 1.82, 0);
  ctx.within(ctx.group(0.36, 1.18, 0), () => ctx.quiet(() => surgeArrester(ctx, 0.75)));
  if (!ctx.low) {
    ctx.pipe([[-0.3, 2.25, 0.08], [-0.3, 2.4, 0.08], [0.36, 2.4, 0]], 0.012, "wire");
    ctx.box(0.03, 1.1, 6e-3, "earthGreen", 0.42, 0.55, 0.05);
    ctx.box(0.02, 0.4, 0.02, "steel", -0.3, 1, 0.15);
    ctx.box(0.08, 0.1, 0.05, "dark", 0.48, 1.38, 0);
  }
  ctx.mark("Neutral disconnector (earths the star point)", -0.3, 1.9, 0.1);
  ctx.mark("Disconnector drive", -0.3, 0.75, 0.23);
  ctx.mark("Rod gap (spark gap)", 0.16, 1.75, 0.03);
  ctx.mark("Neutral surge arrester", 0.36, 1.6, 0.09);
  ctx.mark("Earthing conductor", 0.42, 0.4, 0.06);
  ctx.mark("Steel frame", -0.42, 0.5, 0.05);
}
var PHASES = ["Phase A", "Phase B", "Phase C"];
var k = (s) => Math.max(0, s.loading || 0);
var hvAmps = (s, p) => (s.S || 0) * 1e6 / (SQRT3 * p.hvVoltage);
var lvAmps = (s, p) => (s.S || 0) * 1e6 / (SQRT3 * p.lvVoltage);
var on = (s) => s.energized !== false;
var oilTop = (s) => 25 + 40 * Math.pow(k(s), 1.6);
function tapKind(p) {
  return p.hvVoltage > 52e3 || p.ratedMVA >= 20 ? "oltc" : "detc";
}
function transformerRatings(p) {
  const e = elecOf(p);
  const vg = String(p.vectorGroup || "Dyn11");
  const hvStar = /^y/i.test(vg);
  const lvStar = /^y/.test(vg.replace(/^[A-Z]+/, ""));
  const voltsPerTurn = 0.45 * Math.sqrt(p.ratedMVA * 1e3);
  const hvPhaseV = hvStar ? p.hvVoltage / SQRT3 : p.hvVoltage;
  const lvPhaseV = lvStar ? p.lvVoltage / SQRT3 : p.lvVoltage;
  const Ihv = p.ratedMVA * 1e6 / (SQRT3 * p.hvVoltage);
  const Ilv = p.ratedMVA * 1e6 / (SQRT3 * p.lvVoltage);
  const umHV = umOf(p.hvVoltage);
  const umLV = umOf(p.lvVoltage);
  return {
    e,
    hvStar,
    lvStar,
    voltsPerTurn,
    nHV: Math.round(hvPhaseV / voltsPerTurn),
    nLV: Math.max(1, Math.round(lvPhaseV / voltsPerTurn)),
    Ihv,
    Ilv,
    umHV,
    umLV,
    bilHV: bilOf(umHV),
    bilLV: bilOf(umLV),
    coreKg: e.noLoadKW * 1e3 / 1.3,
    oilT: 0.9 * Math.pow(p.ratedMVA, 0.75) + 0.3
  };
}
function partsOf(p) {
  const s = p.s;
  const y0 = 0.2;
  const W = 1.4 * s;
  const D = 2.6 * s;
  const H = 1.7 * s;
  const top = y0 + H;
  const limbs = [-0.6 * s, 0, 0.6 * s];
  const limbW = 0.2 * s;
  const coreY = y0 + 0.08 * s;
  const coreH = 1.42 * s;
  const yoke = limbW * 1.1;
  const wY = coreY + yoke + 0.03 * s;
  const wH = coreH - 2 * yoke - 0.06 * s;
  const R = transformerRatings(p);
  const e = R.e;
  const rk = Math.max(0.6, Math.min(1, s)) * Math.max(1, s * 0.7);
  const hvH = p.hvH;
  const lvH = 0.3 * Math.max(0.6, s);
  const lvZ = [];
  const lvLabels = [];
  lvGroups(p).forEach((zc, g, all) => [-0.23 * s, 0, 0.23 * s].forEach((dz, j) => {
    lvZ.push(zc + dz);
    lvLabels.push((all.length > 1 ? `LV${g + 1} ` : "LV ") + "abc"[j]);
  }));
  const split = p.lvWindings === 2;
  const oltc = tapKind(p) === "oltc";
  const fans = p.cooling !== "ONAN";
  const condenser = p.hvVoltage > 52e3;
  const nFin = Math.round(24 * s);
  const tapStep = oltc ? 0.0125 : 0.025;
  const wTemp = (st, extra) => oilTop(st) + extra * Math.pow(k(st), 1.6);
  return [
    {
      id: "core",
      view: [1, 0.6, 0.35],
      name: "Magnetic core",
      group: "magnetic",
      description: "Three limbs of thin grain-oriented silicon-steel sheets. The alternating flux in the core links the LV and HV windings. Magnetising the core costs the no-load (iron) losses, all the time the transformer is energised, even with no load.",
      at: [0, coreY, 0],
      size: [limbW, coreH, 1.2 * s + limbW * 1.6],
      explode: [0, 0, 0],
      build: (ctx) => core3(ctx, limbW, coreH, 0.6 * s),
      live: (st) => [
        ["Flux density (model)", on(st) ? "1.7 T peak" : "0 T (not energised)"],
        ["No-load (iron) losses", fmt(on(st) ? e.noLoadKW : 0, 1) + " kW"],
        ["Magnetising current", fmt(on(st) ? e.i0 * 100 : 0, 1) + " % of rated"],
        ["Core temperature (model)", fmt(on(st) ? oilTop(st) + 8 : 20, 0) + " \xB0C"],
        ["Hum (model)", on(st) ? "100 Hz, about 60 dB(A) at 1 m" : "silent"]
      ],
      specs: () => [
        ["Construction", "three-limb core, step-lap mitred joints"],
        ["Steel", "grain-oriented silicon steel, 0.27 mm sheets"],
        ["Flux density at rated voltage", "1.7 T"],
        ["No-load losses", fmt(e.noLoadKW, 1) + " kW"],
        ["Core mass (model)", fmt(R.coreKg / 1e3, 1) + " t"]
      ]
    },
    {
      id: "lv-winding",
      view: [1, 0.6, 0.35],
      name: split ? "LV windings (double split)" : "LV winding",
      group: "magnetic",
      path: 1,
      description: split ? "Inner copper windings on each limb, split in two halves (top and bottom). Each half connects one PCS, so two PCS share one transformer without disturbing each other. Low voltage, high current." : "Inner copper winding on each limb, on the low-voltage side. Few turns of thick conductor: low voltage, high current.",
      at: limbs.map((z) => [0, wY, z]),
      labels: PHASES,
      size: [0.38 * s, wH, 0.38 * s],
      explode: limbs.map(() => [0, 0, 0]),
      build: (ctx) => {
        const name = R.Ilv > 1500 ? "Copper foil winding" : "Copper conductor (disc coils)";
        if (!split) return winding(ctx, 0.13 * s, 0.19 * s, wH, "winding", { name });
        const h = wH * 0.47;
        winding(ctx, 0.13 * s, 0.19 * s, h, "winding", { name: name + " (lower half: PCS 1)" });
        ctx.within(ctx.group(0, wH - h, 0), () => winding(ctx, 0.13 * s, 0.19 * s, h, "winding", { name: "Upper half (PCS 2)" }));
      },
      live: (st, q, inst, station, i) => [
        [PHASES[i] + " current" + (split ? " (each half)" : ""), fmt(lvAmps(st, q) / (split ? 2 : 1), 0) + " A"],
        ["Voltage (line to line)", fmtVoltage(q.lvVoltage)],
        ["Current density (model)", fmt(3 * k(st), 2) + " A/mm\xB2"],
        ["Copper losses, this phase", fmt(e.loadLossKW * k(st) * k(st) / 6, 1) + " kW"],
        ["Winding temperature (model)", fmt(wTemp(st, 18), 0) + " \xB0C"]
      ],
      specs: () => [
        ["Voltage", fmtVoltage(p.lvVoltage) + (R.lvStar ? " (star, " + fmt(p.lvVoltage / SQRT3, 0) + " V per phase)" : " (delta)")],
        ["Rated current", fmt(R.Ilv / (split ? 2 : 1), 0) + " A" + (split ? " per half" : "")],
        ["Turns per phase (model)", String(R.nLV) + " at " + fmt(R.voltsPerTurn, 0) + " V per turn"],
        ["Conductor", R.Ilv > 1500 ? "copper foil, paper insulated" : "paper-insulated copper strip"],
        ["Insulation level", "Um " + fmt(R.umLV / 1e3, 1) + " kV" + (R.bilLV ? ", BIL " + R.bilLV + " kV" : "")]
      ]
    },
    {
      id: "hv-winding",
      view: [1, 0.6, 0.35],
      name: "HV winding",
      group: "magnetic",
      path: 2,
      description: "Outer winding on each limb: many turns of thinner conductor, on the high-voltage side. It has taps that the tap changer selects to adjust the voltage ratio.",
      at: limbs.map((z) => [0, wY, z]),
      labels: PHASES,
      size: [0.58 * s, wH, 0.58 * s],
      explode: limbs.map(() => [0, wH + yoke + 0.15 * s, 0]),
      build: (ctx) => winding(ctx, 0.215 * s, 0.285 * s, wH, "winding", { taps: oltc ? 5 : 3 }),
      live: (st, q, inst, station, i) => [
        [PHASES[i] + " current", fmt(hvAmps(st, q), 1) + " A"],
        ["Voltage (line to line)", fmtVoltage(q.hvVoltage)],
        ["Voltage ratio", fmt(q.hvVoltage / q.lvVoltage, 2) + " : 1 (tap " + (oltc ? "9" : "3") + ")"],
        ["Copper losses, this phase", fmt(e.loadLossKW * k(st) * k(st) / 6, 1) + " kW"],
        ["Hot-spot temperature (model)", fmt(wTemp(st, 23), 0) + " \xB0C (limit 98 \xB0C for normal ageing)"]
      ],
      specs: () => [
        ["Voltage", fmtVoltage(p.hvVoltage) + (R.hvStar ? " (star)" : " (delta)")],
        ["Rated current", fmt(R.Ihv, 1) + " A"],
        ["Turns per phase (model)", String(R.nHV)],
        ["Taps", oltc ? "\xB18 \xD7 1.25 % (17 positions)" : "\xB12 \xD7 2.5 % (5 positions)"],
        ["Insulation level", "Um " + fmt(R.umHV / 1e3, 1) + " kV, BIL " + R.bilHV + " kV"],
        ["Load losses (all three phases)", fmt(e.loadLossKW, 1) + " kW at rated current"]
      ]
    },
    {
      id: "tap-changer",
      name: oltc ? "On-load tap changer (OLTC)" : "Off-circuit tap changer",
      group: "control",
      description: oltc ? "Changes the HV winding taps while the transformer carries load, so the voltage ratio follows the grid voltage. Driven by a motor, controlled by a voltage regulator." : "Selects the HV winding tap (for example 35 kV \xB12\xD72.5 %). It may only be moved when the transformer is switched off, so it is set once for the local grid voltage.",
      at: [W / 2 + 0.12 * s, y0 + H * 0.3, -D / 2 + 0.3 * s],
      rot: 90,
      size: [0.3 * s, H * 0.75, 0.3 * s],
      explode: [0.9 * s, 0, -0.3 * s],
      build: (ctx) => tapChanger(ctx, 0.3 * s, H * 0.75, 0.3 * s, { position: oltc ? "9" : "3", oltc }),
      live: (st) => [
        ["Type", oltc ? "On-load (OLTC), 17 positions" : "Off-circuit, 5 positions"],
        ["Position", oltc ? "9 of 17 (nominal ratio)" : "3 of 5 (nominal ratio)"],
        ["Range", oltc ? "\xB18 \xD7 1.25 %" : "\xB12 \xD7 2.5 %"],
        ["One step changes the HV voltage by", fmt(p.hvVoltage * tapStep / 1e3, 2) + " kV"],
        ["Control", oltc ? on(st) ? "automatic voltage regulator, remote" : "blocked (de-energised)" : "manual, only when switched off"],
        ...oltc ? [["Operations counted (model)", "1 284"]] : []
      ],
      specs: () => [
        ["Type", oltc ? "on-load tap changer, vacuum diverter switch" : "off-circuit tap changer (de-energised)"],
        ["Positions", oltc ? "17 (\xB18 \xD7 1.25 %)" : "5 (\xB12 \xD7 2.5 %)"],
        ["Rated through current", fmt(R.Ihv, 1) + " A"],
        ["Step voltage", fmt(p.hvVoltage * tapStep, 0) + " V"],
        ["Drive", oltc ? "motor drive, hand crank for emergencies" : "hand wheel with padlock"]
      ]
    },
    {
      id: "hv-bushing",
      view: [1, 0.6, 0.35],
      name: "HV bushings",
      group: "conductor",
      path: 3,
      description: "Porcelain or composite insulators that bring the HV conductors out through the grounded tank cover. Longer for higher voltage; the sheds make the creepage path long enough for rain and dirt.",
      at: limbs.map((z) => [0.35 * s, top, z]),
      labels: PHASES,
      size: [0.24 * rk, hvH, 0.24 * rk],
      explode: limbs.map(() => [0, 1.6 * s, 0]),
      build: (ctx) => transformerBushing(ctx, hvH, 0.06 * rk, 0.12 * rk, Math.max(4, Math.round(hvH * 9)), "porcelainBrown", { oil: condenser }),
      live: (st, q) => [
        ["Voltage to earth", fmtVoltage(q.hvVoltage / SQRT3)],
        ["Current", fmt(hvAmps(st, q), 1) + " A"],
        ["Loading", fmt(hvAmps(st, q) / stdAmps(R.Ihv * 1.2) * 100, 0) + " %"],
        ...condenser ? [["Oil level", "normal"], ["Capacitance C1 (model)", "420 pF (no change)"]] : []
      ],
      specs: () => [
        ["Type", condenser ? "oil-impregnated paper (condenser) bushing" : "solid porcelain bushing"],
        ["Rated voltage", "Um " + fmt(R.umHV / 1e3, 1) + " kV"],
        ["Rated current", stdAmps(R.Ihv * 1.2) + " A"],
        ["Lightning impulse (BIL)", R.bilHV + " kV"],
        ["Creepage distance", fmt(25 * R.umHV / 1e3, 0) + " mm (25 mm per kV)"]
      ]
    },
    {
      id: "lv-bushing",
      view: [-1, 0.6, 0.35],
      name: "LV bushings",
      group: "conductor",
      description: "Short bushings for the low-voltage, high-current side. The LV cables or busbars from the PCS connect here.",
      at: lvZ.map((z) => [-0.3 * s, top, z]),
      labels: lvLabels,
      size: [0.2 * rk, lvH, 0.2 * rk],
      explode: lvZ.map(() => [0, 1.6 * s, 0]),
      build: (ctx) => transformerBushing(ctx, lvH, 0.06 * rk, 0.1 * rk, 2, "porcelainWhite"),
      live: (st, q) => [
        ["Current", fmt(lvAmps(st, q) / (split ? 2 : 1), 0) + " A"],
        ["Voltage to earth", fmtVoltage(q.lvVoltage / SQRT3)],
        ["Terminal temperature (model)", fmt(35 + 35 * k(st) * k(st), 0) + " \xB0C"]
      ],
      specs: () => [
        ["Type", "porcelain bushing with copper stem"],
        ["Rated voltage", "Um " + fmt(R.umLV / 1e3, 1) + " kV"],
        ["Rated current", stdAmps(R.Ilv / (split ? 2 : 1) * 1.2) + " A"],
        ["Connection", "cable lugs or flexible busbar from the PCS"]
      ]
    },
    {
      id: "radiators",
      name: fans ? "Radiators with fans" : "Radiators",
      group: "cooling",
      description: (fans ? "Oil flows through the radiator fins and fans blow air through them (" + p.cooling + "). " : "Hot oil rises, flows through the radiator fins, cools in the natural air flow and sinks back into the tank (ONAN: oil natural, air natural). ") + "All the losses leave the transformer here as heat.",
      at: [-1, 1].map((sx) => [sx * (W / 2 + 0.25 * s), y0, 0]),
      rot: [180, 0],
      labels: ["Radiator bank (LV side)", "Radiator bank (HV side)"],
      size: [0.4 * s, H, D * 0.88],
      explode: [[-0.9 * s, 0, 0], [0.9 * s, 0, 0]],
      build: (ctx) => {
        radiatorBank(ctx, 0.4 * s, H, D * 0.88, nFin);
        if (fans) for (const z of [-D * 0.25, D * 0.25]) ctx.within(ctx.group(0, 0.02, z, Math.PI / 2), () => fanUnit(ctx, 0.5 * s, 0.14 * s, 0.4 * s, 1));
      },
      live: (st) => [
        ["Heat removed", fmt(st.loss || 0, 1) + " kW"],
        ["Top-oil temperature (model)", fmt(oilTop(st), 0) + " \xB0C"],
        ["Bottom-oil temperature (model)", fmt(oilTop(st) - 4 - 12 * k(st), 0) + " \xB0C"],
        ["Oil flow", fans && p.cooling === "OFAF" ? "pumped" : "natural (warm oil rises)"],
        ...fans ? [["Fans", k(st) > 0.7 ? "running" : "stopped (start above 70 % load)"]] : []
      ],
      specs: () => [
        ["Cooling", p.cooling + (fans ? " (fans give about 30 % more rating)" : " (oil natural, air natural)")],
        ["Panels", `2 banks \xD7 ${nFin} fins`],
        ["Heat at rated load", fmt(e.noLoadKW + e.loadLossKW, 1) + " kW"],
        ["Top-oil rise limit", "60 K above the air"]
      ]
    },
    {
      id: "conservator",
      view: [1, 0.6, 0.35],
      name: "Conservator and Buchholz relay",
      group: "protection",
      description: "The oil expands when it warms up; the conservator tank above the cover takes the extra oil. The Buchholz relay in the pipe detects gas from an internal fault and trips the breakers. The breather dries the air that enters.",
      at: [0, top, D / 2 - 0.15 * s],
      size: [1.2 * s, 0.95 * s, 0.4 * s],
      explode: [0, 1.2 * s, 0.9 * s],
      build: (ctx) => conservator(ctx, 0.2 * s, 1.2 * s, 0.75 * s),
      live: (st) => [
        ["Oil level (model)", fmt(45 + 30 * Math.min(1, (oilTop(st) - 25) / 60), 0) + " %"],
        ["Buchholz relay", "no gas (normal)"],
        ["Breather silica gel", "orange (dry)"],
        ["Oil expansion now (model)", fmt(R.oilT * 1e3 * 8e-4 * (oilTop(st) - 20), 0) + " litres"]
      ],
      specs: () => [
        ["Oil in the transformer (model)", fmt(R.oilT, 1) + " t mineral oil"],
        ["Conservator volume (model)", fmt(R.oilT * 100, 0) + " litres (about 10 %)"],
        ["Buchholz relay", "two floats: alarm (slow gas), trip (oil surge)"],
        ["Breather", "silica gel, orange when dry, green when wet"]
      ]
    },
    ...neutralOf(p) ? [{
      id: "neutral-device",
      name: "HV neutral grounding device",
      group: "protection",
      description: `The star point of the ${fmtVoltage(p.hvVoltage)} winding (${p.vectorGroup}) comes out through the small bushing on the cover and goes to this device. The disconnector earths the neutral when the grid dispatch asks for it; when it is open, the rod gap and the surge arrester protect the neutral insulation from overvoltage. The MV winding is delta: the MV side needs its own grounding transformer.`,
      at: [neutralOf(p).device],
      size: [1, 2.1, 0.45],
      explode: [0.8, 0, -0.8],
      view: [0.8, 0.5, -1],
      build: (ctx) => neutralDevice(ctx),
      live: (st) => [["Neutral disconnector", "closed (neutral earthed)"], ["Neutral current", on(st) ? "\u2248 0 A (balanced load)" : "0 A"], ["Rod gap", "not sparked"], ["Arrester counter", "0"]],
      specs: () => [
        ["Neutral insulation", p.hvVoltage > 2e5 ? "graded, Um 126 kV" : "graded, Um 72.5 kV"],
        ["Neutral arrester", "Ur " + (p.hvVoltage > 2e5 ? 144 : 72) + " kV"],
        ["Rod gap", fmt(p.hvVoltage > 2e5 ? 285 : 120, 0) + " mm"],
        ["Disconnector", "630 A, motor or manual drive"]
      ]
    }] : []
  ];
}

// src/equipment/grid/switchgear.js
var switchgear_default = defineEquipment({
  type: "switchgear",
  name: "MV switchgear",
  category: "switching",
  role: "bus",
  description: "Collects the storage feeders on the MV busbar and connects the station to the grid line. Each panel has a vacuum circuit breaker, current transformers and protection relays.",
  params: {
    feeders: { default: 2, min: 1, max: 30, integer: true, label: "Storage feeder panels" },
    aux: { default: true, options: [true, false], label: "Auxiliary transformer panel" },
    pt: { default: true, options: [true, false], label: "Voltage transformer (PT) panel" },
    gnd: { default: false, options: [true, false], label: "Grounding transformer panel" },
    incomers: { default: 1, options: [1, 2], label: "Grid line panels" },
    voltage: { default: 35e3, min: 3e3, max: 52e3, unit: "V", label: "Rated voltage" },
    busbarCurrent: { default: 1250, min: 400, max: 4e3, unit: "A", label: "Busbar rated current" },
    feederCurrent: { default: 630, min: 100, max: 2500, unit: "A", label: "Feeder rated current" }
  },
  derive: (p) => {
    const panels = [];
    for (let i = 1; i <= p.feeders; i++) panels.push({ id: "f" + i, name: "F" + i, kind: "feeder" });
    if (p.aux) panels.push({ id: "aux", name: "AUX", kind: "feeder" });
    if (p.gnd) panels.push({ id: "gnd", name: "GND", kind: "feeder" });
    if (p.pt) panels.push({ id: "pt", name: "PT", kind: "pt" });
    for (let i = 1; i <= p.incomers; i++) panels.push({ id: p.incomers > 1 ? "line" + i : "line", name: p.incomers > 1 ? "LINE " + i : "LINE", kind: "line" });
    const w = p.voltage > 24e3 ? 1.4 : 0.9;
    return { panels, panelWidth: w, length: panels.length * w };
  },
  size: (p) => [3.2, 2.95, p.length + 0.4],
  ports: (p) => p.panels.filter((x) => x.kind !== "pt").map((x) => ({
    id: x.id,
    kind: "ac",
    label: x.kind === "line" ? "Grid line panel " + x.name : "Feeder panel " + x.name,
    voltage: p.voltage,
    ratedCurrent: x.kind === "line" ? p.busbarCurrent : p.feederCurrent,
    position: [0.2, 0.3, zOf(p, p.panels.indexOf(x))],
    normal: [0, -1, 0],
    optional: x.id === "aux" || x.id === "gnd"
  })),
  breakers: (p) => p.panels.filter((x) => x.kind !== "pt").map((x) => x.id),
  view: [-1, 0.5, 0.75],
  statusLamp: (p) => [-1.25, 2.55, zOf(p, p.panels.length - 1) + 0.35],
  nameplate: (p) => ({ position: [-1.23, 2.9, 0], rotationY: -Math.PI / 2, size: [Math.min(1.2, p.length * 0.5), 0.14] }),
  summary: (s) => `${fmt(Math.abs(s.P), 2)} MW`,
  live: (s, p, inst, station) => {
    const rows = [["Busbar power (to grid)", fmt(s.P, 3) + " MW"], ["Reactive power", fmt(s.Q, 3) + " Mvar"]];
    for (const x of p.panels) {
      if (x.kind === "pt") continue;
      const f = s.ports?.[x.id];
      const closed2 = station ? station.sim.isBreakerClosed(inst.id, x.id) : true;
      const ef = station?.sim.earthFault;
      const trip = ef && ef.id === inst?.id && ef.port === x.id ? ef.tripped ? " \xB7 tripped (earth fault)" : " \xB7 EARTH FAULT" : "";
      rows.push([`Panel ${x.name}`, (closed2 ? "closed" : "OPEN") + (f ? ` \xB7 ${fmt(Math.abs(f.I), 1)} A` : "") + trip]);
    }
    return rows;
  },
  rated: (p) => [
    ["Rated voltage", fmtVoltage(p.voltage) + " (equipment 40.5 kV class)"],
    ["Busbar", p.busbarCurrent + " A"],
    ["Panels", p.panels.map((x) => x.name).join(", ")]
  ],
  parts: (p) => partsOf2(p),
  build: {
    high(ctx, p) {
      lineup(ctx, p, true);
    },
    medium(ctx, p) {
      lineup(ctx, p, false);
    },
    low(ctx, p) {
      ctx.pad(3.2, p.length + 0.4, 0.16);
      ctx.box(2.4, 2.6, p.length - 0.02, "lowGrey", 0, 1.46, 0);
      ctx.box(0.02, 0.5, p.length - 0.1, "lowDark", -1.21, 2.45, 0);
    }
  }
});
function zOf(p, i) {
  return -p.length / 2 + p.panelWidth * (i + 0.5);
}
function lineup(ctx, p, high) {
  const w = p.panelWidth;
  ctx.pad(3.2, p.length + 0.4, 0.16);
  p.panels.forEach((x, i) => {
    const z = zOf(p, i);
    ctx.rbox(2.4, 2.6, w - 0.02, "cabinet", 0, 1.46, z, { r: 0.02 });
    for (const [y, h] of [[2.45, 0.55], [1.5, 1.2], [0.55, 0.6]]) ctx.rbox(0.03, h - 0.04, w - 0.1, "cabinetDoor", -1.215, y, z, { r: 8e-3 });
    ctx.rbox(0.03, 0.26, w * 0.32, "dark", -1.235, 2.45, z - w * 0.14, { r: 8e-3 });
    ctx.box(0.01, 0.2, w * 0.27, x.kind === "pt" ? "screen" : "screenGreen", -1.252, 2.45, z - w * 0.14);
    ctx.box(0.01, 0.22, w * 0.21, "glass", -1.235, 1.6, z + w * 0.18);
    ctx.plate([x.name], w * 0.22, 0.1, -1.235, 2.82, z, -Math.PI / 2, { bg: "#1d2329", fg: "#fff", center: true, border: false });
    if (high) {
      ctx.plate([x.kind === "pt" ? "VT  " + fmtVoltage(p.voltage) : "VCB  " + (x.kind === "line" ? p.busbarCurrent : p.feederCurrent) + " A"], w * 0.3, 0.07, -1.235, 1.3, z - w * 0.18, -Math.PI / 2, { bg: "#e8e8e8", center: true, border: false });
      ctx.handle(-1.25, 1.5, z + w * 0.38, { ry: -Math.PI / 2 });
      ctx.handle(-1.25, 0.55, z + w * 0.38, { ry: -Math.PI / 2 });
      for (const [dz, m] of [[0.06, "red"], [0.15, "screenGreen"]]) ctx.cyl(0.028, 0.028, 0.03, m, -1.25, 2.3, z + w * dz, { rz: Math.PI / 2, seg: 14 });
      ctx.rbox(1.2, 0.04, w * 0.4, "cabinet", -0.3, 2.78, z, { r: 0.01 });
      ctx.rbox(0.5, 0.2, w - 0.06, "cabinet", 0.7, 2.86, z, { r: 0.01 });
      ctx.sign(-1.236, 2.1, z + w * 0.3, -Math.PI / 2, 0.11);
    }
  });
  for (const s of [-1, 1]) ctx.box(2.42, 2.62, 0.03, "cabinet", 0, 1.47, s * (p.length / 2 + 5e-3));
}
function partsOf2(p) {
  const w = p.panelWidth;
  const power = p.panels.map((x, i) => ({ ...x, i })).filter((x) => x.kind !== "pt");
  const ptPanel = p.panels.findIndex((x) => x.kind === "pt");
  const rated = (x) => x.kind === "line" ? p.busbarCurrent : p.feederCurrent;
  const ctRatio = (x) => {
    const r = rated(x);
    return r <= 630 ? Math.ceil(r / 100) * 100 : Math.ceil(r / 250) * 250;
  };
  const closed2 = (inst, station, x) => station && inst ? station.sim.isBreakerClosed(inst.id, x.id) : true;
  const amps2 = (s, x) => Math.abs(s.ports?.[x.id]?.I || 0);
  const busAmps = (s) => Math.hypot(s.P || 0, s.Q || 0) * 1e6 / (SQRT3 * p.voltage);
  const um = umOf(p.voltage);
  const kv2 = fmt(um / 1e3, 1);
  const bil = bilOf(um);
  const bars = p.busbarCurrent <= 1250 ? "1 \xD7 10 \xD7 100 mm" : p.busbarCurrent <= 2500 ? "2 \xD7 10 \xD7 100 mm" : "3 \xD7 10 \xD7 120 mm";
  const ef = (station) => station?.sim.earthFault || null;
  const out = [
    {
      id: "busbar",
      name: "Main busbar",
      group: "conductor",
      path: 2,
      description: "Three copper bars that run through the top of every panel and join all feeders. All the station power passes through the busbar to the grid line panel.",
      at: [0.55, 2.25, 0],
      size: [0.6, 0.4, p.length - 0.1],
      explode: [0.9, 0.9, 0],
      build: (ctx) => busbar3(ctx, 0.6, 0.4, p.length - 0.1),
      live: (s) => {
        const I = busAmps(s);
        return [
          ["Voltage", s.energized === false ? "0 kV" : fmtVoltage(p.voltage)],
          ["Busbar current", fmt(I, 1) + " A of " + p.busbarCurrent + " A"],
          ["Loading", fmt(I / p.busbarCurrent * 100, 0) + " %"],
          ["Power to grid", fmt(s.P || 0, 3) + " MW"],
          ["Busbar temperature (model)", fmt(30 + 35 * Math.pow(I / p.busbarCurrent, 2), 0) + " \xB0C (limit 105 \xB0C)"]
        ];
      },
      specs: () => [
        ["Rated voltage", "Um " + kv2 + " kV, BIL " + bil + " kV"],
        ["Rated current", p.busbarCurrent + " A"],
        ["Copper per phase", bars],
        ["Short-time withstand", "31.5 kA for 4 s, peak 80 kA"],
        ["Phase colours", "yellow, green, red (A, B, C)"]
      ]
    },
    {
      id: "vcb",
      name: "Vacuum circuit breaker",
      group: "switching",
      path: 1,
      description: "The breaker on its withdrawable truck. Contacts open inside vacuum bottles, so the arc dies at the first current zero. It switches load current and clears short circuits when the relay trips it. The truck rolls out for maintenance.",
      at: power.map((x) => [-0.55, 0.92, zOf(p, x.i)]),
      rot: -90,
      labels: power.map((x) => "Breaker " + x.name),
      breaker: power.map((x) => x.id),
      size: [w * 0.62, 1, 0.8],
      explode: power.map(() => [-1.6, 0, 0]),
      build: (ctx) => vcbTruck(ctx, w * 0.62, 1, 0.8, { plate: [`VCB ${kv2} kV`, "31.5 kA"] }),
      live: (s, q, inst, station, i) => {
        const x = power[i];
        const c = closed2(inst, station, x);
        const I = c ? amps2(s, x) : 0;
        return [
          ["State", c ? "closed" : "OPEN"],
          ["Current", fmt(I, 1) + " A"],
          ["Loading", fmt(I / rated(x) * 100, 0) + " % of " + rated(x) + " A"],
          ["Breaking capacity", "31.5 kA"],
          ["Closing spring", "charged"],
          ["Operations counted (model)", String(120 + i * 37 + (c ? 0 : 1))]
        ];
      },
      specs: (q, i) => {
        const x = power[i] || power[0];
        return [
          ["Rated voltage", "Um " + kv2 + " kV"],
          ["Rated current", rated(x) + " A"],
          ["Breaking current", "31.5 kA (short circuit)"],
          ["Operating sequence", "O \u2013 0.3 s \u2013 CO \u2013 180 s \u2013 CO"],
          ["Opening time", "\u2248 40 ms; arc out at the next current zero"],
          ["Mechanical life", "30 000 operations"]
        ];
      }
    },
    {
      id: "ct",
      name: "Current transformers",
      group: "measurement",
      description: "Ring-shaped transformers around each phase conductor in the cable compartment. They turn the primary current into a small 1 A signal for the relay and the meters.",
      at: power.map((x) => [0.55, 0.3, zOf(p, x.i)]),
      rot: -90,
      labels: power.map((x) => "CTs " + x.name),
      size: [w * 0.5, 0.7, 0.3],
      explode: power.map(() => [0.9, -0.1, 0]),
      build: (ctx) => ctSet(ctx, w * 0.5, 0.7, 0.3),
      live: (s, q, inst, station, i) => {
        const x = power[i];
        const r = ctRatio(x);
        const I = closed2(inst, station, x) ? amps2(s, x) : 0;
        return [["Ratio", r + " / 1 A"], ["Primary current", fmt(I, 1) + " A"], ["Secondary current", fmt(I / r, 3) + " A"], ["Loading", fmt(I / r * 100, 0) + " % of the rated primary"]];
      },
      specs: (q, i) => {
        const x = power[i] || power[0];
        return [
          ["Ratio", ctRatio(x) + " / 1 A"],
          ["Protection core", "5P20, 15 VA (accurate up to 20 \xD7 rated current)"],
          ["Metering core", "0.5S, 10 VA"],
          ["Thermal rating", "31.5 kA for 4 s"],
          ["Type", "cast-resin ring type"]
        ];
      }
    },
    {
      id: "relay",
      name: "Protection relay",
      group: "protection",
      description: "Numerical relay in the low-voltage compartment of each panel. It reads the CTs (and VTs), and trips the breaker on overcurrent (50/51), earth fault (50N/51N) or other faults within tens of milliseconds.",
      at: p.panels.map((x, i) => [-1, 2.32, zOf(p, i) - w * 0.14]),
      rot: -90,
      labels: p.panels.map((x) => "Relay " + x.name),
      size: [Math.min(0.32, w * 0.32), 0.26, 0.18],
      explode: p.panels.map(() => [-1, 0.5, 0]),
      build: (ctx) => relayUnit(ctx, Math.min(0.32, w * 0.32), 0.26, 0.18),
      live: (s, q, inst, station, i) => {
        const x = p.panels[i];
        if (x.kind === "pt") return [["Function", "Bus voltage, under / over voltage (27/59)"], ["Bus voltage", s.energized === false ? "0 kV" : fmtVoltage(p.voltage)], ["Zero-sequence voltage (59N)", ef(station) && !ef(station).tripped ? "PICK-UP: earth fault on the bus" : "\u2248 0 V"]];
        const c = closed2(inst, station, x);
        const e = ef(station);
        const mine = e && inst && e.id === inst.id && e.port === x.id;
        const status = mine ? e.tripped ? "TRIPPED by earth fault (51N)" : `EARTH FAULT: I0 = ${fmt(e.current, 0)} A, trip in ${fmt(Math.max(0, e.tripAfter - e.t), 1)} s` : c ? "healthy, breaker closed" : "breaker OPEN";
        const fn = x.id === "gnd" ? "50/51, neutral overcurrent (51N, backup)" : x.kind === "line" ? "50/51, 50N/51N, 87L (line)" : "50/51, 50N/51N";
        const I = c ? amps2(s, x) : 0;
        return [["Functions", fn], ["Measured current", fmt(I, 1) + " A"], ["Overcurrent pick-up", fmt(rated(x) * 1.2, 0) + " A"], ["Earth-fault pick-up (51N)", "40 A"], ["Status", status]];
      },
      specs: (q, i) => {
        const x = p.panels[i] || p.panels[0];
        return [
          ["Functions", x.kind === "pt" ? "27 / 59 / 59N (voltage)" : x.kind === "line" ? "50/51, 50N/51N, 87L line differential" : "50/51, 50N/51N, 46 (unbalance)"],
          ["Inputs", "4 \xD7 CT (1 A), 4 \xD7 VT (100 V), 16 binary inputs"],
          ["Trip output", "trip coil of the breaker, < 10 ms relay time"],
          ["Communication", "IEC 61850 (GOOSE between panels)"],
          ["Auxiliary supply", "220 V DC from the station battery"]
        ];
      }
    }
  ];
  if (ptPanel >= 0) {
    out.push({
      id: "vt",
      name: "Voltage transformers",
      group: "measurement",
      description: "Three voltage transformers with HV fuses in the PT panel. They step the busbar voltage down to 100 V for the relays, the meters and the EMS.",
      at: [-0.35, 0.92, zOf(p, ptPanel)],
      rot: -90,
      labels: ["VTs PT"],
      size: [w * 0.6, 0.65, 0.3],
      explode: [-1.4, 0, 0],
      build: (ctx) => vtSet(ctx, w * 0.6, 0.65, 0.3, { plate: [`${fmt(p.voltage / 1e3, 0)}/\u221A3 / 0.1/\u221A3 kV`] }),
      live: (s, q, inst, station) => {
        const e = ef(station);
        const efOn = e && !e.tripped;
        return [
          ["Ratio", fmt(p.voltage / 1e3, 0) + "/\u221A3 / 0.1/\u221A3 kV"],
          ["Bus voltage", s.energized === false ? "0 kV" : fmtVoltage(p.voltage)],
          ["Secondary", s.energized === false ? "0 V" : "100 V"],
          ["Open-delta voltage (3U0)", efOn ? "\u2248 100 V: EARTH FAULT" : "\u2248 0 V (healthy)"]
        ];
      },
      specs: () => [
        ["Ratio", fmt(p.voltage / 1e3, 0) + "/\u221A3 / 0.1/\u221A3 / 0.1/3 kV"],
        ["Accuracy", "0.5 (metering), 3P (protection)"],
        ["Burden", "30 VA per winding"],
        ["HV fuses", "0.5 A, current-limiting"],
        ["Open-delta winding", "detects earth faults (3U0)"]
      ]
    });
  }
  return out;
}

// src/equipment/grid/aux-transformer.js
var aux_transformer_default = defineEquipment({
  type: "aux-transformer",
  name: "Auxiliary transformer",
  category: "auxiliary",
  role: "load",
  description: "Supplies the station itself: BMS, PCS control, EMS, battery cooling and lighting. This is why a storage station uses some power even when it is idle.",
  params: {
    ratedKVA: { default: 250, min: 10, max: 5e3, unit: "kVA", label: "Rated power" },
    hvVoltage: { default: 35e3, min: 1e3, max: 52e3, unit: "V", label: "HV voltage" },
    lvVoltage: { default: 400, min: 200, max: 1e3, unit: "V", label: "LV voltage" },
    loadKW: { default: 120, min: 0, max: 5e3, unit: "kW", label: "Auxiliary load" },
    pf: { default: 0.95, min: 0.5, max: 1, label: "Power factor of the load" }
  },
  derive: (p) => ({ s: Math.max(0.45, Math.min(1.2, Math.cbrt(p.ratedKVA / 1e3) * 0.85)) }),
  size: (p) => [Math.max(1.8, 2.2 * p.s), 1.2 + 1.7 * p.s, Math.max(1.8, 2.4 * p.s)],
  ports: (p) => [{ id: "hv", kind: "ac", label: "HV supply", voltage: p.hvVoltage, ratedPowerMW: p.ratedKVA / 1e3, position: [0.35 * p.s, 0.16 + 1.7 * p.s + 0.35 + p.hvVoltage / 1e3 * 0.015, 0], normal: [0, 1, 0], exit: [1, 0, 0], stub: 0.7 }],
  electrical: (p) => ({ pKW: p.loadKW, qKvar: p.loadKW * Math.tan(Math.acos(p.pf)) }),
  statusLamp: (p) => [0.7 * p.s + 0.02, 0.16 + 1.4 * p.s, -0.5 * p.s],
  summary: (s) => `${fmt(s.P * 1e3, 0)} kW`,
  live: (s, p) => [["Auxiliary load", fmt(p.loadKW, 0) + " kW"], ["Reactive power", fmt(s.Q * 1e3, 0) + " kvar"], ["Supply", s.energized ? "On" : "No voltage"]],
  rated: (p) => [["Rating", fmt(p.ratedKVA, 0) + " kVA"], ["Voltages", fmtVoltage(p.hvVoltage) + " / " + fmtVoltage(p.lvVoltage)]],
  parts: (p) => partsOf3(p),
  build: {
    medium(ctx, p) {
      draw2(ctx, p);
    },
    low(ctx, p) {
      draw2(ctx, p);
    }
  }
});
function draw2(ctx, p) {
  const s = p.s;
  ctx.pad(Math.max(1.8, 2.2 * s), Math.max(1.8, 2.4 * s), 0.16);
  const b = transformerBody(ctx, { s, hvKV: p.hvVoltage / 1e3, lvGroups: [0], padY: 0.16, small: true, depthK: 0.6 });
  if (!ctx.low) {
    ctx.rbox(0.18, 0.5 * s, 0.6 * s, "dark", -b.W / 2 - 0.09, 0.16 + b.H * 0.55, 0, { r: 0.015 });
    for (const sx of [-1, 1]) ctx.row(6, 0.25 * s, b.H * 0.7, 0.02, "tank", 0, 0.16 + b.H * 0.5, -b.D * 0.35, [0, 0, b.D * 0.14], { parent: ctx.group(sx * (b.W / 2 + 0.13 * s), 0, 0) });
    ctx.plate([`AUX ${fmt(p.ratedKVA, 0)} kVA`, `${fmtVoltage(p.hvVoltage)}/${fmtVoltage(p.lvVoltage)}`], 0.42, 0.14, 0.02, 0.16 + b.H * 0.45, b.D / 2 + 0.01, 0);
  }
}
function partsOf3(p) {
  const s = p.s;
  const y0 = 0.16;
  const W = 1.4 * s;
  const H = 1.7 * s;
  const top = y0 + H;
  const pitch = 0.45 * s;
  const limbW = 0.17 * s;
  const coreH = 1.42 * s;
  const yoke = limbW * 1.1;
  const wH = coreH - 2 * yoke - 0.06 * s;
  const hvH = 0.35 + p.hvVoltage / 1e3 * 0.015;
  const rk = Math.max(0.6, Math.min(1, s)) * Math.max(1, s * 0.7);
  const kva = Math.hypot(p.loadKW, p.loadKW * Math.tan(Math.acos(p.pf)));
  const iLV = (st) => st.energized === false ? 0 : kva * 1e3 / (Math.sqrt(3) * p.lvVoltage);
  const IlvR = p.ratedKVA * 1e3 / (Math.sqrt(3) * p.lvVoltage);
  const IhvR = p.ratedKVA * 1e3 / (Math.sqrt(3) * p.hvVoltage);
  const load = kva / p.ratedKVA;
  const p0 = p.ratedKVA * 16e-4;
  const pk = p.ratedKVA * 0.011;
  const um = umOf(p.hvVoltage);
  return [
    {
      id: "core-windings",
      view: [1, 0.6, 0.35],
      name: "Core and windings",
      group: "magnetic",
      path: 1,
      description: "A three-limb core with an inner LV winding and an outer HV winding on each limb. It steps the MV busbar voltage down to " + fmtVoltage(p.lvVoltage) + " for the station\u2019s own consumers.",
      at: [0, y0 + 0.08 * s, 0],
      size: [0.44 * s, coreH, 0.9 * s + 0.36 * s],
      explode: [0, 0, 0],
      build: (ctx) => {
        core3(ctx, limbW, coreH, pitch);
        let first = true;
        for (const z of [-pitch, 0, pitch]) {
          ctx.within(ctx.group(0, yoke + 0.03 * s, z), () => {
            winding(ctx, 0.11 * s, 0.155 * s, wH, "winding", { name: "LV winding (inner, copper)", leads: first });
            winding(ctx, 0.175 * s, 0.215 * s, wH, "epoxy", { name: "HV winding (outer, cast resin)", leads: false });
          });
          first = false;
        }
      },
      live: (st) => [
        ["LV current", fmt(iLV(st), 0) + " A"],
        ["HV current", fmt(iLV(st) * p.lvVoltage / p.hvVoltage, 2) + " A"],
        ["Loading", fmt(load * 100, 0) + " %"],
        ["Losses (model)", fmt(st.energized === false ? 0 : p0 + pk * load * load, 2) + " kW"],
        ["Winding temperature (model)", fmt(st.energized === false ? 20 : 40 + 60 * load * load, 0) + " \xB0C"]
      ],
      specs: () => [
        ["Rating", fmt(p.ratedKVA, 0) + " kVA"],
        ["Voltage ratio", fmtVoltage(p.hvVoltage) + " / " + fmtVoltage(p.lvVoltage)],
        ["Vector group", "Dyn11 (neutral for 230 V single-phase loads)"],
        ["Impedance", p.ratedKVA > 630 ? "6 %" : "4 %"],
        ["Losses (model)", "no-load " + fmt(p0, 2) + " kW, load " + fmt(pk, 1) + " kW"]
      ]
    },
    {
      id: "hv-bushing",
      name: "HV bushings",
      group: "conductor",
      description: "Bring the MV supply from the switchgear auxiliary panel into the tank.",
      at: [-0.6 * s, 0, 0.6 * s].map((z) => [0.35 * s, top, z]),
      labels: ["Phase A", "Phase B", "Phase C"],
      size: [0.24 * rk, hvH, 0.24 * rk],
      explode: [0, 0.6 * s, 0],
      build: (ctx) => transformerBushing(ctx, hvH, 0.06 * rk, 0.12 * rk, Math.max(4, Math.round(hvH * 9)), "porcelainBrown"),
      live: (st) => [["Voltage", st.energized === false ? "0 kV" : fmtVoltage(p.hvVoltage)], ["Current", fmt(iLV(st) * p.lvVoltage / p.hvVoltage, 2) + " A"]],
      specs: () => [
        ["Rated voltage", "Um " + fmt(um / 1e3, 1) + " kV, BIL " + bilOf(um) + " kV"],
        ["Rated current", stdAmps(IhvR * 2) + " A"],
        ["HV fuse in the switchgear", stdAmps(IhvR * 2) + " A"]
      ]
    },
    {
      id: "lv-box",
      name: "LV cable box",
      group: "conductor",
      path: 2,
      description: "The LV side ends in a cable box. From here cables go to the auxiliary distribution board: BMS and PCS control, battery cooling, EMS, lighting and sockets.",
      at: [-W / 2 - 0.09, y0 + H * 0.55 - 0.25 * s, 0],
      rot: -90,
      size: [0.6 * s, 0.5 * s, 0.18],
      explode: [-0.7, 0, 0],
      build: (ctx) => {
        const bw = 0.6 * s;
        const bh = 0.5 * s;
        ctx.rbox(bw, bh, 0.18, "dark", 0, bh / 2, 0, { r: 0.015 });
        const xs = [-0.18 * s, 0, 0.18 * s];
        for (const x of xs) ctx.cyl(0.03, 0.03, 0.3 * s, "black", x, -0.15 * s, 0, { seg: 10 });
        if (!ctx.low) {
          ctx.box(bw * 0.9, bh * 0.85, 0.01, "darkSteel", 0, bh / 2, -0.07);
          xs.forEach((x, i) => {
            ctx.cyl(0.02, 0.02, bh * 0.4, "porcelainWhite", x, bh * 0.7, 0, { seg: 10 });
            ctx.box(0.05, 0.06, 0.02, "copper", x, bh * 0.45, 0.03);
            ctx.box(0.03, 0.02, 0.022, ["phaseA", "phaseB", "phaseC"][i], x, bh * 0.3, 0.03);
          });
          ctx.box(bw * 0.7, 0.025, 0.02, "terminalBlue", 0, bh * 0.15, 0.04);
          ctx.row(4, 0.05, 0.03, 0.05, "black", -0.18 * s - 0.03, 0.015, 0, [0.12 * s, 0, 0]);
          ctx.box(0.03, bh * 0.5, 4e-3, "earthGreen", bw / 2 - 0.04, bh * 0.4, 0.085);
        }
        ctx.mark("LV bushings (copper stems)", xs[0], bh * 0.75, 0.03);
        ctx.mark("Cable lugs", xs[1], bh * 0.45, 0.05);
        ctx.mark("Phase marking (L1, L2, L3)", xs[2], bh * 0.3, 0.05);
        ctx.mark("Neutral bar (N)", 0, bh * 0.15, 0.06);
        ctx.mark("Cable glands", xs[0], 0.02, 0.05);
        ctx.mark("LV cables to the auxiliary board", xs[1], -0.25 * s, 0.03);
      },
      live: (st) => [
        ["Auxiliary load", fmt(st.energized === false ? 0 : p.loadKW, 0) + " kW"],
        ["LV current", fmt(iLV(st), 0) + " A"],
        ["Voltage", st.energized === false ? "0 V" : fmtVoltage(p.lvVoltage)],
        ["Power factor", fmt(p.pf, 2)]
      ],
      specs: () => [
        ["Rated current", stdAmps(IlvR) + " A"],
        ["System", "TN-S: L1, L2, L3, N and PE"],
        ["Cables (model)", "4 \xD7 " + (IlvR > 600 ? "2 \xD7 240" : IlvR > 300 ? "240" : "120") + " mm\xB2 copper per phase group"],
        ["Feeds", "battery cooling, PCS fans, BMS / EMS, lighting"]
      ]
    }
  ];
}

// src/sim/strategies.js
var SAMPLE_PRICE = Object.freeze([0.35, 0.3, 0.28, 0.27, 0.28, 0.35, 0.5, 0.7, 0.8, 0.75, 0.65, 0.55, 0.5, 0.52, 0.6, 0.7, 0.85, 0.95, 1, 0.95, 0.85, 0.7, 0.55, 0.42]);
var strategies = /* @__PURE__ */ new Map();
function defineStrategy(id, s) {
  if (typeof s.target !== "function") throw new Error(`Strategy "${id}" needs a target(ctx, control) function`);
  strategies.set(id, { id, description: "", ...s });
}
function getStrategy(id) {
  return strategies.get(id) || strategies.get("manual");
}
function listStrategies() {
  return [...strategies.values()];
}
defineStrategy("manual", {
  name: "Manual",
  description: "You choose Charge, Idle or Discharge and the power. The EMS splits it between all PCS by state of charge.",
  target(ctx, c) {
    const p = Math.abs(c.powerMW ?? ctx.ratedMW);
    if (typeof c.setpointMW === "number") return c.setpointMW;
    return c.mode === "charge" ? -p : c.mode === "discharge" ? p : 0;
  }
});
defineStrategy("time-shift", {
  name: "Time shift (arbitrage)",
  description: "Charge when the price signal is low (night), discharge when it is high (evening peak), inside the SOC window.",
  target(ctx, c) {
    const price = c.price || SAMPLE_PRICE;
    const v = price[Math.floor(ctx.hour) % price.length];
    const p = Math.abs(c.powerMW ?? ctx.ratedMW);
    if (v <= (c.low ?? 0.4)) return -p;
    if (v >= (c.high ?? 0.8)) return p;
    return 0;
  }
});
defineStrategy("schedule", {
  name: "Schedule",
  description: "Follows a 24-hour power schedule (MW for each hour, + is discharge).",
  target(ctx, c) {
    const s = c.schedule || [];
    if (!s.length) return 0;
    return Number(s[Math.floor(ctx.hour) % s.length]) || 0;
  }
});
defineStrategy("frequency", {
  name: "Frequency regulation",
  description: "Power follows the grid frequency (droop). Low frequency \u2192 discharge, high frequency \u2192 charge.",
  target(ctx, c) {
    const db = c.deadbandHz ?? 0.02;
    const droop = c.droopHz ?? 0.2;
    const df = ctx.f - ctx.f0;
    if (Math.abs(df) < db) return 0;
    const p = Math.abs(c.powerMW ?? ctx.ratedMW);
    return -Math.max(-1, Math.min(1, (df - Math.sign(df) * db) / droop)) * p;
  }
});

// src/equipment/grid/ems.js
var ems_default = defineEquipment({
  type: "ems",
  name: "EMS / SCADA",
  category: "control",
  role: "controller",
  description: "The energy management system receives targets from the grid operator, reads every BMS (SOC, limits) and sends P and Q set-points to every PCS. SCADA shows all values and alarms to the operators.",
  params: {
    cabinets: { default: 2, min: 1, max: 6, integer: true, label: "Cabinets" },
    mast: { default: true, options: [true, false], label: "Communication mast" }
  },
  size: (p) => [1.4, p.mast ? 6.7 : 2.4, 0.8 * p.cabinets + 0.6],
  center: (p) => [0, p.mast ? 3.3 : 1.2, 0],
  ports: (p) => [{ id: "net", kind: "data", label: "Station network", maxLinks: Infinity, position: [-0.45, 0.35, -0.4 * p.cabinets + 0.2], normal: [-1, 0, 0] }],
  view: [-1, 0.5, 0.7],
  statusLamp: (p) => [-0.42, 2.25, 0.4 * p.cabinets - 0.15],
  nameplate: () => ({ position: [-0.42, 2.48, 0], rotationY: -Math.PI / 2, size: [0.6, 0.12] }),
  summary: (s, p, inst, station) => station ? getStrategy(station.sim.control.strategy).name.toLowerCase() : "",
  live: (s, p, inst, station) => {
    if (!station) return [];
    const sim = station.sim;
    const sum = sim.summary;
    return [
      ["Strategy", getStrategy(sim.control.strategy).name],
      ["Target at grid connection", fmt(sim.Ptarget, 2) + " MW"],
      ["Measured at grid connection", fmt(sum.P, 2) + " MW"],
      ["Average SOC", fmt(sum.soc * 100, 1) + " %"],
      ["Controlled PCS", String(sim.converters.filter((c) => c.state.controlled).length)]
    ];
  },
  parts: (p) => partsOf4(p),
  build: {
    high(ctx, p) {
      draw3(ctx, p, true);
    },
    medium(ctx, p) {
      draw3(ctx, p, false);
    },
    low(ctx, p) {
      ctx.pad(1.2, 0.8 * p.cabinets + 0.4, 0.16);
      ctx.box(0.8, 2.2, 0.8 * p.cabinets, "lowDark", 0, 1.26, 0);
      if (p.mast) ctx.cyl(0.05, 0.06, 4, "steel", 0, 4.36, 0.4 * p.cabinets + 0.1, { seg: 6 });
    }
  }
});
function draw3(ctx, p, high) {
  const n = p.cabinets;
  ctx.pad(1.2, 0.8 * n + 0.4, 0.16);
  for (let i = 0; i < n; i++) {
    const z = -0.4 * n + 0.4 + i * 0.8;
    ctx.rbox(0.8, 2.2, 0.76, "dark", 0, 1.26, z, { r: 0.02 });
    ctx.box(0.02, 0.45, 0.55, "screenGreen", -0.41, 1.75, z);
    if (high) {
      ctx.box(0.015, 0.7, 0.6, "vent", -0.405, 0.75, z, { uv: [1, 4] });
      ctx.handle(-0.41, 1.25, z + 0.3, { ry: -Math.PI / 2 });
    }
  }
  ctx.plate(["EMS / SCADA"], 0.6, 0.12, -0.415, 2.2, 0, -Math.PI / 2, { bg: "#1d2329", fg: "#fff", center: true, border: false });
  if (p.mast) {
    const z = 0.4 * n + 0.1;
    ctx.cyl(0.04, 0.06, 4, "steel", 0, 4.36, z, { seg: 10 });
    ctx.box(0.3, 0.06, 0.06, "steel", 0.15, 6, z);
    const dish = ctx.lathe([[1e-3, 0], [0.12, 0.01], [0.24, 0.04], [0.34, 0.09], [0.36, 0.11], [1e-3, 0.02]], "frame", 0.32, 6, z, { seg: 24 });
    dish.rotation.z = -Math.PI / 2;
    if (high) {
      ctx.cyl(0.015, 0.015, 1.2, "steel", 0, 6.9, z, { seg: 6 });
      ctx.box(0.08, 0.3, 0.05, "frame", 0.06, 5.6, z);
    }
  }
}
function partsOf4(p) {
  const n = p.cabinets;
  const zc = (i) => -0.4 * n + 0.4 + i * 0.8;
  const W = 0.66;
  const out = [
    {
      id: "ems-controller",
      name: "EMS controller",
      group: "control",
      description: "The computer that runs the control strategy (peak shaving, frequency support, schedule \u2026). Every cycle it reads SOC and limits from each BMS and sends P and Q set-points to each PCS.",
      at: [0, 0.98, zc(0)],
      rot: -90,
      size: [W, 1.05, 0.6],
      explode: [-1, 0.4, 0],
      build: (ctx) => electronicsCabinet(ctx, W, 1.05, 0.6, { rows: 3, screen: true, screenName: "Operator screen", names: ["Redundant power supplies", "EMS controller (main)", "EMS controller (hot standby)"] }),
      live: (s, q, inst, station) => {
        if (!station) return [];
        const sim = station.sim;
        return [
          ["Strategy", getStrategy(sim.control.strategy).name],
          ["Target at grid connection", fmt(sim.Ptarget, 2) + " MW"],
          ["Measured at grid connection", fmt(sim.summary.P, 2) + " MW"],
          ["Error", fmt(sim.Ptarget - sim.summary.P, 3) + " MW"],
          ["Average SOC", fmt(sim.summary.soc * 100, 1) + " %"],
          ["PCS units controlled", String(sim.converters.length)],
          ["Control cycle (model)", "200 ms"]
        ];
      },
      specs: () => [
        ["Hardware", "industrial controller, 1 + 1 redundant"],
        ["Control cycle", "200 ms (fast frequency response: 20 ms)"],
        ["Strategies", "peak shaving, time shift, frequency support, schedule, AGC"],
        ["Interfaces", "IEC 61850 / Modbus TCP to PCS and BMS, IEC 104 to dispatch"]
      ]
    },
    {
      id: "ups",
      name: "UPS",
      group: "control",
      description: "Uninterruptible power supply with its own batteries. It keeps the EMS, the network and the protection running for hours if the auxiliary supply fails, so the station can always be controlled.",
      at: [0, 0.2, zc(0)],
      rot: -90,
      size: [W, 0.7, 0.6],
      explode: [-1, -0.1, 0],
      build: (ctx) => upsCabinet(ctx, W, 0.7, 0.6),
      live: (s) => [
        ["Input", s.energized === false ? "no supply, on battery" : "auxiliary supply OK"],
        ["Load (model)", "3.2 kW"],
        ["Battery charge", s.energized === false ? "discharging" : "100 %"],
        ["Backup time (model)", "2 h"]
      ],
      specs: () => [
        ["Rating", "10 kVA / 9 kW"],
        ["Topology", "online double conversion (no break on a supply failure)"],
        ["Battery", "32 \xD7 12 V, 24 Ah VRLA blocks (9.2 kWh)"],
        ["Backup time", "about 2 h at 3 kW"]
      ]
    }
  ];
  if (n >= 2) {
    out.push({
      id: "scada",
      name: "SCADA server and HMI",
      group: "control",
      description: "Collects every measured value, state and alarm in the station, stores the history and shows it to the operators on the HMI screens. It also talks to the grid operator\u2019s dispatch centre.",
      at: [0, 0.2, zc(1)],
      rot: -90,
      size: [W, 1.8, 0.6],
      explode: [-1, 0, 0.3],
      build: (ctx) => electronicsCabinet(ctx, W, 1.8, 0.6, { rows: 7, names: ["Power distribution", "Storage array (history)", "SCADA server A", "SCADA server B (standby)", "Front-end processor", "KVM switch", "Patch panel"] }),
      live: (s, q, inst, station) => {
        if (!station) return [];
        const sum = station.sim.summary;
        return [["Equipment monitored", String(station.model.equipment.size)], ["Data points (model)", String(station.model.equipment.size * 40)], ["Average SOC", fmt(sum.soc * 100, 1) + " %"], ["Active alarms", station.sim.earthFault ? "1 (earth fault)" : "0"]];
      },
      specs: () => [
        ["Servers", "2, hot standby"],
        ["History", "1 s values kept for 2 years"],
        ["Operator stations", "2 HMI screens in the control room"],
        ["Time stamps", "from the GPS clock, 1 ms resolution"]
      ]
    });
  }
  if (n >= 3) {
    const extra = [];
    for (let i = 2; i < n; i++) extra.push(i);
    out.push({
      id: "rtu",
      name: "Telecontrol and metering",
      group: "communication",
      description: "Remote terminal units, energy meters and protocol gateways (IEC 61850, IEC 104, Modbus) for the grid operator and the plant owner.",
      at: extra.map((i) => [0, 0.2, zc(i)]),
      rot: -90,
      labels: extra.map((i) => "Cabinet " + (i + 1)),
      size: [W, 1.8, 0.6],
      explode: extra.map(() => [-1, 0, 0.6]),
      build: (ctx) => electronicsCabinet(ctx, W, 1.8, 0.6, { rows: 6, moduleMat: "dark", names: ["Power supply", "Remote terminal unit (RTU)", "Protocol gateway (IEC 104)", "Energy meters", "Dispatch data network router", "Encryption device"] }),
      live: (s, q, inst, station) => [["Protocols", "IEC 61850, IEC 104, Modbus TCP"], ["Link to dispatch", station ? "connected" : "\u2014"], ["Messages per second (model)", station ? "420" : "0"]],
      specs: () => [
        ["Protocols", "IEC 61850, IEC 60870-5-104, Modbus TCP"],
        ["Channels", "2 independent links to dispatch (main + backup)"],
        ["Security", "encryption device, one-way zone separation"]
      ]
    });
  }
  out.push({
    id: "network",
    name: "Station network switch",
    group: "communication",
    description: "Ethernet switches and firewall: the data links to every PCS, BMS and relay meet here (often on fibre in a ring, so one broken cable does not stop control).",
    at: [0, 2.06, zc(n - 1)],
    rot: -90,
    size: [0.6, 0.09, 0.4],
    explode: [-1, 0.8, 0],
    build: (ctx) => networkBox(ctx, 0.6, 0.09, 0.4),
    live: (s, q, inst, station) => {
      if (!station) return [];
      const sim = station.sim;
      const dev = sim.converters.length + (sim.storages ? sim.storages.length : 0);
      return [["Devices on the network", String(dev)], ["Traffic (model)", fmt(dev * 0.35, 1) + " Mbit/s"], ["Ring", "closed, redundant"], ["Link state", "all links up"]];
    },
    specs: () => [
      ["Ports", "24 \xD7 copper (RJ45), 4 \xD7 fibre (SFP)"],
      ["Topology", "redundant ring (RSTP / PRP)"],
      ["Standard", "IEC 61850-3 substation grade"],
      ["Firewall", "separates the station from the dispatch network"]
    ]
  });
  out.push({
    id: "gps",
    name: "GPS time clock",
    group: "communication",
    description: "Satellite time receiver. Every device in the station uses this clock, so events and alarms from different devices can be put in the right order.",
    at: [0.2, 2.37, zc(n - 1) - 0.15],
    size: [0.12, 0.4, 0.12],
    explode: [0, 1, 0],
    build: (ctx) => gpsAntenna(ctx, 0.3),
    live: () => [["Time sync", "locked (model)"], ["Satellites in view (model)", "11"], ["Accuracy", "better than 1 \xB5s"]],
    specs: () => [
      ["Receiver", "GPS + BeiDou, dual system"],
      ["Outputs", "IRIG-B, PTP (IEEE 1588), NTP"],
      ["Holdover", "keeps time within 10 \xB5s for 1 h without satellites"]
    ]
  });
  return out;
}

// src/equipment/grid/grid.js
var grid_default = defineEquipment({
  type: "grid",
  name: "Grid connection (POI)",
  category: "grid",
  role: "grid",
  description: "The point of interconnection with the utility grid. The revenue meter and the grid operator measure the station power here.",
  params: {
    voltage: { default: 35e3, min: 400, max: 765e3, unit: "V", label: "Grid voltage" },
    frequency: { default: 50, options: [50, 60], unit: "Hz", label: "Frequency" },
    scMVA: { default: 500, min: 10, max: 1e5, unit: "MVA", label: "Short-circuit power" },
    style: { default: "auto", options: ["auto", "pole", "gantry"], label: "Style" },
    span: { default: 19, min: 0, max: 80, unit: "m", label: "Line span to the next tower (0 = no tower)" }
  },
  derive: (p) => {
    const st = p.style === "auto" ? p.voltage > 52e3 ? "gantry" : "pole" : p.style;
    const kv2 = p.voltage / 1e3;
    return { st, h: st === "pole" ? 8 : Math.max(9, 6 + kv2 * 0.035), phase: st === "pole" ? 1.4 : Math.max(2, 1 + kv2 * 0.012) };
  },
  size: (p) => [p.span + (p.st === "pole" ? 4 : 6), p.h + 5, p.st === "pole" ? 7 : 4 * p.phase + 4],
  center: (p) => [p.span / 2, (p.h + 5) / 2, 0],
  ports: (p) => p.st === "pole" ? [{ id: "line", kind: "ac", label: "Line terminal", voltage: p.voltage, position: [-0.35, p.h - 0.9, 0], normal: [0, -1, 0] }] : [{ id: "line", kind: "ac", label: "Gantry (line entry)", voltage: p.voltage, position: [-0.6, p.h - 0.6, 0], normal: [-1, 0, 0] }],
  electrical: (p) => ({ voltage: p.voltage, frequency: p.frequency, scMVA: p.scMVA }),
  statusLamp: (p) => [-0.35, 1.6, 0.3],
  labelHeight: (p) => p.h + 1.2,
  summary: (s) => `${fmt(s.P, 2)} MW`,
  live: (s, p, inst, station) => [
    ["Active power (+ export)", fmt(s.P, 3) + " MW"],
    ["Reactive power", fmt(s.Q, 3) + " Mvar"],
    ["Line current", fmt(s.I, 1) + " A"],
    ["Frequency", station ? fmt(station.sim.f, 3) + " Hz" : "\u2014"],
    ["Power factor", s.P || s.Q ? fmt(Math.abs(s.P) / Math.max(1e-9, Math.hypot(s.P, s.Q)), 3) : "\u2014"]
  ],
  rated: (p) => [["Voltage", fmtVoltage(p.voltage) + ", " + p.frequency + " Hz"], ["Short-circuit power", fmt(p.scMVA, 0) + " MVA"]],
  parts: (p) => partsOf5(p),
  build: {
    high(ctx, p) {
      draw4(ctx, p);
    },
    medium(ctx, p) {
      draw4(ctx, p);
    },
    low(ctx, p) {
      draw4(ctx, p);
    }
  }
});
function draw4(ctx, p) {
  const ph = p.phase;
  const zs = [-ph, 0, ph];
  if (p.st === "pole") {
    ctx.cyl(0.22, 0.32, p.h, "pole", 0, p.h / 2, 0, { seg: 16 });
    ctx.rbox(0.2, 0.2, 3.4, "steel", 0, p.h - 0.4, 0, { r: 0.02 });
    for (const z of zs) {
      ctx.bushing(0.55, 0.03, 0.09, 6, "insulatorGrey", 0, p.h - 0.3, z);
      if (!ctx.low) {
        ctx.bushing(0.32, 0.025, 0.06, 3, "polymer", -0.35, p.h - 1.25, z * 0.25);
        ctx.pipe([[-0.35, p.h - 0.92, z * 0.25], [-0.2, p.h - 0.55, z * 0.6], [0, p.h + 0.25, z]], 0.02, "wire");
      }
    }
    if (!ctx.low) {
      ctx.box(0.12, 0.6, 0.2, "steel", -0.3, p.h - 1.3, 0);
      ctx.rbox(0.3, 0.45, 0.2, "cabinet", -0.32, 1.6, 0, { r: 0.02 });
      ctx.plate(["POI  METER"], 0.26, 0.07, -0.475, 1.75, 0, -Math.PI / 2, { bg: "#1d2329", fg: "#fff", center: true, border: false });
    }
  } else {
    const W = 2 * ph + 2;
    for (const z of [-W / 2, W / 2]) lattice(ctx, 0, z, p.h, 0.45, 0.3, { k: 1.2 });
    ctx.box(0.6, 0.6, W + 0.6, "galvanized", 0, p.h, 0);
    if (!ctx.low) for (let k2 = 0; k2 <= 8; k2++) ctx.bar([0, p.h - 0.3, -W / 2 + k2 * W / 8], [0, p.h + 0.3, -W / 2 + (k2 + 1) * W / 8], 0.04, "galvanized", { square: true });
    for (const z of zs) {
      const n = Math.max(4, Math.round(p.voltage / 15e3));
      ctx.bushing(n * 0.15, 0.03, 0.12, n, "insulatorGrey", 0, p.h - n * 0.15 - 0.3, z);
    }
    if (!ctx.low) ctx.rbox(0.5, 0.6, 0.35, "cabinet", -0.8, 1.2, -W / 2, { r: 0.02 });
  }
  if (p.span > 0) {
    const tx = p.span;
    const th = p.h + 5;
    const arm = ph * 2 + 1;
    lattice(ctx, tx, 0, th, p.st === "pole" ? 1.6 : 2.2, 0.4);
    for (const y of [th * 0.72, th * 0.88]) ctx.box(0.12, 0.12, arm * 2, "galvanized", tx, y, 0);
    for (const z of zs) {
      const zt = z * 2;
      const ytop = th * 0.88 - 0.1;
      ctx.bushing(0.6, 0.03, 0.09, 6, "insulatorGrey", tx, ytop - 0.6, zt);
      const a = [p.st === "pole" ? 0 : 0, p.st === "pole" ? p.h + 0.25 : p.h - 0.3, z];
      const b = [tx, ytop - 0.55, zt];
      const pts = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 0.9 * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]);
      }
      if (ctx.low) ctx.bar(a, b, 0.03, "wire");
      else ctx.pipe(pts, 0.03, "wire");
    }
  }
}
var PH = ["Phase A", "Phase B", "Phase C"];
function partsOf5(p) {
  const ph = p.phase;
  const zs = [-ph, 0, ph];
  const kv2 = p.voltage / 1e3;
  const ue = fmtVoltage(p.voltage / Math.sqrt(3));
  const amps2 = (s) => fmt(Math.abs(s.I || 0), 1) + " A";
  const um = umOf(p.voltage);
  const umk = fmt(um / 1e3, 1);
  const bil = bilOf(um);
  const creep = fmt(25 * um / 1e3, 0) + " mm (25 mm per kV: heavy pollution, IEC 60815 class d)";
  const Isc = p.scMVA * 1e6 / (Math.sqrt(3) * p.voltage);
  const mark = (s, station) => station?.sim.energy || null;
  const meter = {
    id: "meter",
    name: "Revenue meter",
    group: "measurement",
    path: 3,
    description: "The billing meter of the station, fed by instrument transformers at the connection point. It counts the energy exported and imported, which is what the station is paid for, and sends values to the grid operator.",
    explode: [-1, 0.4, 0],
    live: (s, q, inst, station) => [
      ["Active power (+ export)", fmt(s.P || 0, 3) + " MW"],
      ["Reactive power", fmt(s.Q || 0, 3) + " Mvar"],
      ["Exported / imported", mark(s, station) ? fmt(station.sim.energy.exportedMWh || 0, 3) + " / " + fmt(station.sim.energy.importedMWh || 0, 3) + " MWh" : "\u2014"],
      ["Frequency", station ? fmt(station.sim.f, 3) + " Hz" : "\u2014"],
      ["Accuracy class", "0.2S"]
    ],
    specs: () => [
      ["Accuracy", "class 0.2S (active), 2 (reactive)"],
      ["Inputs", "3 \xD7 CT \u2026/1 A, 3 \xD7 VT \u2026/100 V"],
      ["Registers", "import and export, kWh and kvarh, 15-minute profile"],
      ["Communication", "to the grid operator (IEC 104 / DL/T 645)"]
    ]
  };
  if (p.st === "pole") {
    return [
      {
        id: "cable-termination",
        name: "Cable terminations",
        group: "conductor",
        path: 1,
        description: "The MV cable from the station switchgear climbs the pole and ends here. The termination controls the electric field at the cable end and joins it to the overhead line.",
        at: zs.map((z) => [-0.35, p.h - 1.25, z * 0.25]),
        labels: PH,
        size: [0.12, 0.32, 0.12],
        explode: zs.map((z) => [-0.8, 0, z * 0.3]),
        build: (ctx) => cableTermination(ctx, 0.32),
        live: (s) => [["Current", amps2(s)], ["Voltage to earth", ue], ["Cable loading", fmt(Math.abs(s.I || 0) / 500 * 100, 0) + " % of 500 A"]],
        specs: () => [
          ["Rated voltage", "Um " + umk + " kV, BIL " + bil + " kV"],
          ["Cable (model)", "1 \xD7 300 mm\xB2 XLPE, aluminium, per phase"],
          ["Type", "outdoor, cold-shrink, silicone sheds"],
          ["Creepage distance", creep]
        ]
      },
      {
        id: "surge-arrester",
        name: "Surge arresters",
        group: "protection",
        description: "Metal-oxide arresters between each phase and earth. They do nothing at normal voltage, but conduct a lightning or switching surge to earth before it can damage the cable and the switchgear.",
        at: zs.map((z) => [0.32, p.h - 2, z * 0.3]),
        labels: PH,
        size: [0.25, 0.7, 0.2],
        explode: zs.map((z) => [0.9, 0, z * 0.3]),
        build: (ctx) => {
          ctx.box(0.34, 0.05, 0.05, "steel", -0.17, 0.02, 0);
          surgeArrester(ctx, 0.7);
        },
        live: () => [["Voltage across (phase to earth)", ue], ["Leakage current (model)", "0.3 mA"], ["Surges counted", "0"]],
        specs: () => [
          ["Rated voltage Ur (model)", fmt(kv2 * 1.38 / Math.sqrt(3) * 1.25, 1) + " kV"],
          ["Continuous voltage Uc (model)", fmt(kv2 * 1.1 / Math.sqrt(3) * 1.05, 1) + " kV"],
          ["Nominal discharge current", "10 kA (8/20 \xB5s)"],
          ["Housing", "silicone polymer, with surge counter"]
        ]
      },
      {
        id: "insulators",
        name: "Line insulators",
        group: "conductor",
        path: 2,
        description: "Post insulators on the cross-arm hold the three line conductors and keep them away from the earthed pole.",
        at: zs.map((z) => [0, p.h - 0.3, z]),
        labels: PH,
        size: [0.18, 0.55, 0.18],
        explode: zs.map((z) => [0, 0.8, z * 0.2]),
        build: (ctx) => postInsulator(ctx, 0.55, 0.03, 0.09, 6),
        live: (s) => [["Voltage to earth", ue], ["Line current", amps2(s)], ["Leakage current (model)", "< 0.1 mA (dry)"]],
        specs: () => [
          ["Type", "porcelain post insulator, 6 sheds"],
          ["Rated voltage", "Um " + umk + " kV"],
          ["Creepage distance", creep],
          ["Bending strength", "12.5 kN"]
        ]
      },
      {
        ...meter,
        at: [-0.32, 1.375, 0],
        rot: -90,
        size: [0.2, 0.45, 0.3],
        build: (ctx) => relayUnit(ctx, 0.2, 0.45, 0.3, { display: "Energy display (kWh, kvarh)", leds: "Pulse LEDs" })
      }
    ];
  }
  const W = 2 * ph + 2;
  const n = Math.max(4, Math.round(p.voltage / 15e3));
  const dh = Math.min(4.5, 2.2 + kv2 * 0.01);
  const Ir = stdAmps(Math.max(1250, Isc / 20));
  return [
    {
      id: "disconnector",
      name: "Line disconnectors",
      group: "switching",
      path: 1,
      description: "Open-air disconnectors with earthing blades. They give a visible open gap to isolate the line for maintenance. They are opened only after the breaker has interrupted the current.",
      at: zs.map((z) => [-2.2, 0, z]),
      rot: 90,
      labels: PH,
      size: [0.3, dh, 1.6],
      explode: zs.map((z) => [-1.5, 0, z * 0.2]),
      build: (ctx) => disconnector(ctx, 1.4, dh),
      live: (s) => [["State", "closed"], ["Earthing blade", "open"], ["Current", amps2(s)], ["Rule", "open only without load"]],
      specs: () => [
        ["Rated voltage", "Um " + umk + " kV, BIL " + bil + " kV"],
        ["Rated current", Ir + " A"],
        ["Short-time current", fmt(Math.min(63, Math.ceil(Isc / 1e3)), 0) + " kA for 3 s"],
        ["Earthing switch", "yes, interlocked with the main blade"]
      ]
    },
    {
      id: "surge-arrester",
      name: "Surge arresters",
      group: "protection",
      description: "Metal-oxide arresters between each phase and earth at the line entry. They conduct lightning and switching surges to earth and protect the station equipment.",
      at: zs.map((z) => [-1, 0, z]),
      labels: PH,
      size: [0.3, 2 + 0.05 * n, 0.3],
      explode: zs.map((z) => [-0.6, 0, z * 0.3]),
      build: (ctx) => {
        ctx.box(0.16, 2, 0.16, "galvanized", 0, 1, 0);
        ctx.within(ctx.group(0, 2, 0), () => surgeArrester(ctx, 0.25 * n));
      },
      live: () => [["Voltage across (phase to earth)", ue], ["Leakage current (model)", "0.5 mA"], ["Surges counted", "0"]],
      specs: () => [
        ["Rated voltage Ur (model)", fmt(kv2 * 1.1 / Math.sqrt(3) * 1.25, 0) + " kV"],
        ["Nominal discharge current", "10 kA (8/20 \xB5s)"],
        ["Line discharge class", kv2 > 200 ? "3" : "2"],
        ["Protects", "lightning impulse level " + bil + " kV of the station equipment"]
      ]
    },
    {
      id: "insulators",
      name: "Insulator strings",
      group: "conductor",
      path: 2,
      description: "Strings of " + n + " insulator discs hang the line conductors from the gantry beam. More discs for higher voltage.",
      at: zs.map((z) => [0, p.h - n * 0.15 - 0.3, z]),
      labels: PH,
      size: [0.24, n * 0.15, 0.24],
      explode: zs.map((z) => [0, 0, z * 0.25]),
      build: (ctx) => insulatorDiscString(ctx, n * 0.15, n),
      live: (s) => [["Voltage to earth", ue], ["Voltage per disc (model)", fmt(p.voltage / Math.sqrt(3) / n / 1e3, 1) + " kV"], ["Line current", amps2(s)]],
      specs: () => [
        ["Discs", `${n} \xD7 toughened glass, cap and pin`],
        ["Rated voltage", "Um " + umk + " kV"],
        ["Creepage distance", fmt(n * 320, 0) + " mm (" + n + " \xD7 320 mm)"],
        ["Mechanical rating", "70 kN per disc"]
      ]
    },
    {
      ...meter,
      at: [-0.8, 0.9, -W / 2],
      rot: -90,
      size: [0.35, 0.6, 0.5],
      build: (ctx) => relayUnit(ctx, 0.35, 0.6, 0.5, { display: "Energy display (kWh, kvarh)", leds: "Pulse LEDs" })
    }
  ];
}

// src/equipment/grid/svg.js
var svg_default = defineEquipment({
  type: "svg",
  name: "SVG / STATCOM (reactive power)",
  category: "conversion",
  role: "converter",
  description: "A static var generator: a converter without a battery that gives or absorbs reactive power to support the grid voltage and keep the power factor at the grid connection.",
  params: {
    ratedMvar: { default: 5, min: 0.5, max: 200, unit: "Mvar", label: "Rated reactive power" },
    voltage: { default: 35e3, min: 400, max: 66e3, unit: "V", label: "Connection voltage" },
    eta: { default: 0.99, min: 0.95, max: 0.999, label: "Efficiency" }
  },
  derive: (p) => ({ length: Math.max(4, Math.min(14, 3 + p.ratedMvar * 0.9)) }),
  size: (p) => [p.length + 3, 3.1, 3],
  center: (p) => [1, 1.55, 0],
  ports: (p) => [
    { id: "ac", kind: "ac", label: "AC connection", voltage: p.voltage, ratedPowerMW: p.ratedMvar, position: [p.length / 2 + 2.3, 0.3, 0], normal: [0, -1, 0] },
    { id: "data", kind: "data", label: "Control (EMS)", position: [-p.length / 2 - 0.05, 2.3, 0.6], normal: [-1, 0, 0] }
  ],
  electrical: (p) => ({ ratedMVA: p.ratedMvar, pMaxMW: 0, qMaxMvar: p.ratedMvar, eta: p.eta, needsStorage: false }),
  view: [-0.8, 0.5, 1],
  statusLamp: (p) => [-p.length / 2 - 0.04, 2, -0.4],
  nameplate: (p) => ({ position: [-p.length / 2 - 0.035, 2.4, 0], rotationY: -Math.PI / 2, size: [0.7, 0.16] }),
  summary: (s) => `${fmt(s.Q, 2)} Mvar`,
  live: (s, p) => [["Reactive power Q", fmt(s.Q, 3) + " Mvar (" + fmt(Math.abs(s.Q) / p.ratedMvar * 100, 0) + " %)"], ["Losses", fmt(s.loss, 1) + " kW"], ["State", !s.energized ? "No grid voltage" : s.running ? "Running" : "Standby"]],
  rated: (p) => [["Rating", "\xB1" + fmt(p.ratedMvar, 1) + " Mvar"], ["Voltage", fmtVoltage(p.voltage)]],
  parts: (p) => partsOf6(p),
  build: {
    high(ctx, p) {
      draw5(ctx, p, true);
    },
    medium(ctx, p) {
      draw5(ctx, p, false);
    },
    low(ctx, p) {
      const L = p.length;
      ctx.pad(L + 0.4, 2.8);
      ctx.box(L, 2.6, 2.42, 7309206, 0, 1.6, 0);
      for (const z of [-0.7, 0, 0.7]) ctx.cyl(0.4, 0.4, 1, "lowGrey", L / 2 + 1.6, 1.4, z, { seg: 8 });
    }
  }
});
function draw5(ctx, p, high) {
  const L = p.length;
  ctx.pad(L + 0.4, 2.8);
  ctx.box(L - 0.06, 2.6, 2.36, 7309206, 0, 1.6, 0);
  ctx.box(L + 0.02, 0.1, 2.44, "frame", 0, 2.95, 0);
  for (const x of [-L / 2 + 0.03, L / 2 - 0.03]) for (const z of [-1.16, 1.16]) ctx.rbox(0.14, 2.7, 0.14, "frame", x, 1.6, z, { r: 0.02 });
  for (let k2 = 0; k2 < Math.max(2, Math.round(L / 1.5)); k2++) ctx.box(0.9, 0.9, 0.012, "vent", -L / 2 + 0.9 + k2 * 1.5, 1.9, 1.185, { uv: [1, 5] });
  for (let k2 = 0; k2 < Math.max(1, Math.round(L / 2.5)); k2++) {
    const x = -L / 2 + 1.2 + k2 * 2.5;
    ctx.cyl(0.45, 0.45, 0.3, "dark", x, 3.15, 0, { seg: 20 });
    if (high) ctx.cyl(0.4, 0.4, 0.01, "vent", x, 3.31, 0, { seg: 20 });
  }
  for (const z of [-0.8, 0, 0.8]) {
    const x = L / 2 + 1.6;
    ctx.bushing(0.6, 0.04, 0.09, 5, "insulatorGrey", x, 0.2, z);
    ctx.cyl(0.36, 0.36, 0.9, 7307124, x, 1.25, z, { seg: 24, open: false });
    if (high) ctx.cyl(0.2, 0.2, 0.92, "dark", x, 1.25, z, { seg: 16 });
  }
  ctx.plate(["SVG  \xB1" + fmt(p.ratedMvar, 1) + " Mvar"], 0.7, 0.14, -L / 2 - 0.035, 2, 0.5, -Math.PI / 2, { bg: "#1d2329", fg: "#fff", center: true, border: false });
  ctx.sign(-L / 2 - 0.035, 1.5, 0.5, -Math.PI / 2, 0.2);
}
var PH2 = ["Phase A", "Phase B", "Phase C"];
function partsOf6(p) {
  const L = p.length;
  const x0 = -L / 2 + 1;
  const span = L - 1.4;
  const cw = Math.min(1.4, span / 3 - 0.12);
  const cells = Math.max(4, Math.min(24, Math.round(p.voltage / 1e3 * 0.35)));
  const amps2 = (s) => Math.abs(s.Q || 0) * 1e6 / (SQRT3 * p.voltage);
  const load = (s) => Math.min(1.2, Math.abs(s.Q || 0) / p.ratedMvar);
  const Ir = p.ratedMvar * 1e6 / (SQRT3 * p.voltage);
  const Zb = p.voltage * p.voltage / (p.ratedMvar * 1e6);
  const Lr = 0.15 * Zb / (2 * Math.PI * 50);
  const cellV = Math.round(p.voltage / SQRT3 * Math.SQRT2 * 1.1 / cells);
  const lossKW = p.ratedMvar * 1e3 * (1 - p.eta);
  const nFans = Math.max(2, Math.round(L / 1.5));
  const rows = Math.min(10, cells);
  return [
    {
      id: "controller",
      name: "SVG controller",
      group: "control",
      description: "Measures the grid voltage and current at high speed and decides how much reactive power to give or absorb. It follows the Q set-point or voltage target from the EMS.",
      at: [-L / 2 + 0.5, 0.3, -0.6],
      size: [0.7, 2, 0.7],
      explode: [-1.2, 0, 0],
      build: (ctx) => electronicsCabinet(ctx, 0.7, 2, 0.7, { rows: 5, screen: true, screenName: "Controller screen", names: ["Power supplies", "Measurement board (fast sampling)", "Main controller (DSP + FPGA)", "Cell fibre interface", "Communication (EMS, SCADA)"] }),
      live: (s, q, inst, station) => [
        ["Q set-point", fmt(s.Qcmd || 0, 3) + " Mvar"],
        ["Q measured", fmt(s.Q || 0, 3) + " Mvar"],
        ["Grid voltage", s.energized === false ? "0 kV" : fmtVoltage(p.voltage)],
        ["Grid frequency", station ? fmt(station.sim.f, 3) + " Hz" : "\u2014"],
        ["State", !s.energized ? "No grid voltage" : s.running ? "Running" : "Standby"]
      ],
      specs: () => [
        ["Response time", "< 10 ms from 0 to full output"],
        ["Control modes", "constant Q, voltage control, power factor control"],
        ["Processor", "DSP + FPGA, fibre links to every cell"],
        ["Interfaces", "IEC 61850 / Modbus TCP to the EMS"]
      ]
    },
    {
      id: "power-modules",
      name: "Power module chain",
      group: "conversion",
      path: 1,
      description: "One cabinet per phase. Each holds a chain of H-bridge cells (IGBTs and a DC capacitor) in series, so together they reach the grid voltage without a transformer. Switching them makes a voltage that leads or lags the grid, and so gives or absorbs reactive power.",
      at: PH2.map((_, i) => [x0 + span * ((i + 0.5) / 3), 0.3, -0.55]),
      labels: PH2,
      size: [cw, 2.2, 0.8],
      explode: PH2.map(() => [0, 0, 1.6]),
      build: (ctx) => electronicsCabinet(ctx, cw, 2.2, 0.8, { rows, moduleMat: "module", names: ["H-bridge power cell (4 IGBTs + DC capacitor)", ...Array(Math.max(0, rows - 2)).fill(""), "Cell bypass switch"], fiber: true }),
      live: (s, q, inst, station, i) => [
        [PH2[i] + " current", fmt(amps2(s), 1) + " A"],
        ["H-bridge cells in series (model)", String(cells)],
        ["Cell DC voltage (model)", s.energized === false ? "0 V" : fmt(cellV * 0.95, 0) + " V"],
        ["Mode", !s.running ? "Not switching" : (s.Q || 0) >= 0 ? "Capacitive (gives Q)" : "Inductive (absorbs Q)"],
        ["Losses, this phase", fmt((s.loss || 0) / 3, 1) + " kW"],
        ["Cell temperature (model)", fmt(35 + 35 * load(s) * load(s), 0) + " \xB0C"]
      ],
      specs: () => [
        ["Topology", "cascaded H-bridge, star connected"],
        ["Cells per phase", `${cells} (+1 spare, bypassed when a cell fails)`],
        ["Cell rating (model)", `${cellV <= 1100 ? 1700 : cellV <= 2e3 ? 3300 : cellV <= 3e3 ? 4500 : 6500} V IGBTs, ${cellV} V DC`],
        ["Phase rating", fmt(p.ratedMvar / 3, 2) + " Mvar, " + fmt(Ir, 0) + " A"]
      ]
    },
    {
      id: "cooling",
      name: "Cooling fans",
      group: "cooling",
      description: "Fans under the roof pull air through the power cells. Their speed follows the losses.",
      at: [0.3, 2.45, -0.55],
      size: [L * 0.7, 0.3, 0.6],
      explode: [0, 1.2, 0],
      build: (ctx) => fanUnit(ctx, L * 0.7, 0.3, 0.6, nFans),
      live: (s) => [["Fan speed (model)", fmt(s.running ? 30 + 70 * Math.min(1, load(s)) : 0, 0) + " %"], ["Heat removed", fmt(s.loss || 0, 1) + " kW"], ["Air outlet temperature (model)", fmt(30 + 12 * Math.min(1, load(s)), 0) + " \xB0C"]],
      specs: () => [
        ["Fans", `${nFans} \xD7 axial, speed controlled`],
        ["Heat at rated output", fmt(lossKW, 0) + " kW"],
        ["Air flow at full speed (model)", fmt(lossKW * 1e3 / (1.2 * 1005 * 15) * 3600, 0) + " m\xB3/h"]
      ]
    },
    {
      id: "reactor",
      name: "Connection reactors",
      group: "magnetic",
      path: 2,
      description: "Air-core reactors outside, one per phase, between the converter and the grid. They limit the current ripple and let the converter push reactive current by setting its voltage a little above or below the grid voltage.",
      at: [-0.8, 0, 0.8].map((z) => [L / 2 + 1.6, 0.2, z]),
      labels: PH2,
      size: [0.72, 1.5, 0.72],
      explode: [[0.4, 0, -1], [1.4, 0, 0], [0.4, 0, 1]],
      build: (ctx) => airCoreReactor(ctx),
      live: (s, q, inst, station, i) => [
        [PH2[i] + " current", fmt(amps2(s), 1) + " A"],
        ["Voltage across (model)", fmt(0.15 * load(s) * (p.voltage / SQRT3 / 1e3), 2) + " kV"],
        ["Losses (model)", fmt(lossKW * 0.1 * load(s) * load(s) / 3, 1) + " kW"]
      ],
      specs: () => [
        ["Inductance (model)", fmt(Lr * 1e3, 1) + " mH (0.15 pu)"],
        ["Rated current", fmt(Ir, 0) + " A"],
        ["Type", "dry air-core, aluminium winding, outdoor"],
        ["Safety distance", "magnetic field: keep steel and people 1.5 \xD7 diameter away"]
      ]
    }
  ];
}

// src/equipment/grid/hv-bay.js
var hv_bay_default = defineEquipment({
  type: "hv-bay",
  name: "HV switchyard bay",
  category: "switching",
  role: "bus",
  open: true,
  description: "The outdoor high-voltage bay between the main transformer and the grid line: an SF6 circuit breaker that can switch and clear faults, disconnectors with earthing switches for a visible gap, current and voltage transformers for protection and metering, and surge arresters.",
  params: {
    voltage: { default: 11e4, min: 35e3, max: 55e4, unit: "V", label: "Rated voltage" },
    ratedCurrent: { default: 2e3, options: [1250, 2e3, 3150, 4e3], unit: "A", label: "Breaker rated current" },
    breakingKA: { default: 40, options: [31.5, 40, 50, 63], unit: "kA", label: "Breaking current" },
    ctPrimary: { default: 600, min: 50, max: 5e3, unit: "A", label: "CT primary current" }
  },
  derive: (p) => {
    const kv2 = p.voltage / 1e3;
    const g = {
      kv: kv2,
      ph: Math.max(1.5, 0.5 + kv2 * 0.0155),
      hs: 2.2 + kv2 * 25e-4,
      dx: Math.max(3.2, 1.8 + kv2 * 0.019),
      hp: 0.6 + kv2 * 95e-4,
      hi: 0.9 + kv2 * 0.0115,
      hct: 0.6 + kv2 * 8e-3,
      hcv: 0.6 + kv2 * 0.0125,
      ha: 0.4 + kv2 * 85e-4,
      span: 0.8 + kv2 * 0.011
    };
    g.xs = [0, 1, 2, 3, 4, 5].map((i) => (i - 2.5) * g.dx);
    g.tops = [
      g.hs + g.ha + 0.05,
      // arrester
      g.hs + 0.35 + g.hp,
      // transformer-side disconnector
      g.hs + 0.58 + g.hi,
      // breaker
      g.hs + 0.71 + g.hct,
      // CT
      g.hs + 0.35 + g.hp,
      // line disconnector
      g.hs - 0.3 + 0.88 + g.hcv
      // CVT
    ];
    g.H = Math.max(...g.tops) + 0.4;
    g.L = 5 * g.dx + 2.4;
    return g;
  },
  size: (p) => [p.L, p.H, 2 * p.ph + 2.4],
  center: (p) => [0, p.H / 2, -0.7],
  ports: (p) => [
    { id: "tx", kind: "ac", label: "Transformer side (breaker)", voltage: p.voltage, ratedCurrent: p.ratedCurrent, position: [p.xs[0] - 0.9, p.tops[0] + 0.4, 0], normal: [-1, 0, 0] },
    { id: "line", kind: "ac", label: "Line side", voltage: p.voltage, ratedCurrent: p.ratedCurrent, position: [p.xs[5] + 0.9, p.tops[5] + 0.3, 0], normal: [1, 0, 0] }
  ],
  breakers: () => ["tx"],
  view: [0.4, 0.55, 1],
  statusLamp: (p) => [p.xs[2], 1.55, -(p.ph + 1.4) + 0.31],
  labelHeight: (p) => p.H + 1,
  summary: (s, p) => `${fmt(amps(s, p), 0)} A`,
  live: (s, p, inst, station) => [
    ["Circuit breaker", breakerState(inst, station)],
    ["Current", fmt(amps(s, p), 1) + " A"],
    ["Active power P", fmt(s.P || 0, 3) + " MW"],
    ["Reactive power Q", fmt(s.Q || 0, 3) + " Mvar"],
    ["Voltage", s.energized === false ? "0 kV" : fmtVoltage(p.voltage)]
  ],
  rated: (p) => [["Voltage", fmtVoltage(p.voltage)], ["Breaker", `${p.ratedCurrent} A, ${p.breakingKA} kA, SF6`], ["CT ratio", `${p.ctPrimary}/1 A`]],
  parts: (p) => partsOf7(p),
  build: {
    high(ctx, p) {
      drawParts(ctx, p, partsOf7(p));
    },
    medium(ctx, p) {
      drawParts(ctx, p, partsOf7(p));
    },
    low(ctx, p) {
      drawParts(ctx, p, partsOf7(p));
    }
  }
});
var PH3 = ["Phase A", "Phase B", "Phase C"];
var amps = (s, p) => {
  const port = s.ports?.tx || s.ports?.line;
  if (port && Number.isFinite(port.I)) return Math.abs(port.I);
  return Math.hypot(s.P || 0, s.Q || 0) * 1e6 / (SQRT3 * p.voltage);
};
var closed = (inst, station) => !station || !inst || station.sim.isBreakerClosed(inst.id, "tx");
var breakerState = (inst, station) => closed(inst, station) ? "closed" : "open";
function partsOf7(p) {
  const zs = [-p.ph, 0, p.ph];
  const kv2 = p.kv;
  const ue = fmtVoltage(p.voltage / SQRT3);
  const phaseAt = (x, y = 0) => zs.map((z) => [x, y, z]);
  const cur = (s) => fmt(amps(s, p), 1) + " A";
  const zc = -(p.ph + 1.4);
  const um = umOf(p.voltage);
  const umk = fmt(um / 1e3, 1);
  const bil = bilOf(um);
  const k2 = (s) => Math.min(1.2, amps(s, p) / p.ratedCurrent);
  const disc = () => [
    ["Rated voltage", "Um " + umk + " kV, BIL " + bil + " kV"],
    ["Rated current", p.ratedCurrent + " A"],
    ["Short-time current", p.breakingKA + " kA for 3 s"],
    ["Type", "double-side break (centre break), horizontal"],
    ["Drive", "motor, 220 V DC, with manual crank and interlocks"]
  ];
  return [
    {
      id: "arrester",
      name: "Surge arresters",
      group: "protection",
      description: "Metal-oxide arresters next to the main transformer, one per phase. At normal voltage they are insulators; a lightning or switching surge makes them conduct to earth, so the surge never reaches the transformer windings. The counter at the base records each operation.",
      at: phaseAt(p.xs[0]),
      labels: PH3,
      size: [0.5, p.tops[0], 0.5],
      explode: zs.map((z) => [-1.2, 0, z * 0.2]),
      build: (ctx) => arresterOnSupport(ctx, p.hs, p.ha),
      live: (s) => [["Voltage across (phase to earth)", s.energized === false ? "0 kV" : ue], ["Leakage current (model)", "0.4 mA (resistive 0.08 mA)"], ["Operations counted", "0"]],
      specs: () => [
        ["Rated voltage Ur", fmt(kv2 * 0.93, 0) + " kV"],
        ["Continuous voltage Uc", fmt(kv2 * 0.73, 0) + " kV"],
        ["Nominal discharge current", "10 kA (8/20 \xB5s)"],
        ["Residual voltage at 10 kA (model)", fmt(kv2 * 2.4, 0) + " kV, below the BIL " + bil + " kV"],
        ["Housing", "silicone polymer, metal-oxide varistor column inside"]
      ]
    },
    {
      id: "tx-disconnector",
      name: "Transformer disconnector and earthing switch",
      group: "switching",
      path: 3,
      description: "Two rotating post insulators carry a blade: when they turn, the blade swings open and leaves a visible air gap. It may only move when the breaker is open (interlock). The red earthing blade connects the transformer side to earth for safe maintenance.",
      at: phaseAt(p.xs[1]),
      labels: PH3,
      size: [p.span + 0.5, p.tops[1], 0.5],
      explode: zs.map(() => [0, 0.9, 0]),
      build: (ctx) => hvDisconnector(ctx, p.hs, p.span, p.hp, { earth: "left" }),
      live: (s, q, inst, station) => [["Disconnector", "closed"], ["Earthing switch", "open"], ["Interlock", closed(inst, station) ? "locked: the breaker is closed" : "free: the breaker is open"], ["Current", cur(s)], ["Contact temperature (model)", fmt(30 + 30 * k2(s) * k2(s), 0) + " \xB0C"]],
      specs: disc
    },
    {
      id: "breaker",
      name: "SF6 circuit breaker",
      group: "switching",
      path: 2,
      breaker: "tx",
      description: "The only device in the bay that can interrupt load current and short-circuit current. Each pole has an interrupter filled with SF6 gas: when the contacts part, the gas blows out the arc at the next current zero. Protection relays open it in about 50 ms after a fault.",
      at: phaseAt(p.xs[2]),
      labels: PH3,
      size: [0.6, p.tops[2], 0.6],
      explode: zs.map(() => [0, 1, 0]),
      view: [0.3, 0.45, 1],
      build: (ctx) => sf6Pole(ctx, p.hs, p.hi),
      live: (s, q, inst, station) => [["State", breakerState(inst, station)], ["Current", cur(s)], ["Loading", fmt(k2(s) * 100, 0) + " % of " + p.ratedCurrent + " A"], ["SF6 pressure (20 \xB0C)", "0.60 MPa (alarm 0.55, lock-out 0.50)"], ["Contact wear (model)", "3 % of life"], ["Opening time", "\u2248 30 ms"]],
      specs: () => [
        ["Rated voltage", "Um " + umk + " kV, BIL " + bil + " kV"],
        ["Rated current", p.ratedCurrent + " A"],
        ["Breaking current", p.breakingKA + " kA (short circuit)"],
        ["Interrupter", "self-blast SF6, one break per pole"],
        ["Operating sequence", "O \u2013 0.3 s \u2013 CO \u2013 3 min \u2013 CO"],
        ["Break time", "\u2264 3 cycles (60 ms at 50 Hz)"]
      ]
    },
    {
      id: "mechanism",
      name: "Breaker operating mechanism",
      group: "control",
      description: "A spring mechanism in the cabinet stores the energy for a fast open\u2013close\u2013open sequence. One drive moves all three poles through the linkage rod. A motor recharges the spring after each operation.",
      at: [p.xs[2], 0, 0],
      size: [0.7, p.hs + 0.3, 2 * p.ph],
      explode: [0, 0, 0],
      build: (ctx) => breakerDrive(ctx, p.hs, p.ph),
      live: (s, q, inst, station) => [["Spring", "charged"], ["Position", breakerState(inst, station)], ["Control", "remote (from the protection and SCADA)"], ["Operations counted (model)", "412"], ["Heater", "on (prevents condensation)"]],
      specs: () => [
        ["Type", "spring mechanism, motor charged"],
        ["Spring charging time", "< 15 s"],
        ["Supply", "220 V DC motor and coils"],
        ["Coils", "1 closing, 2 trip coils (separate circuits)"],
        ["Mechanical life", "10 000 operations"]
      ]
    },
    {
      id: "ct",
      name: "Current transformers",
      group: "measurement",
      path: 1,
      description: `Oil-filled current transformers: the line conductor passes through the head on top. Several secondary cores give ${p.ctPrimary}/1 A copies of the current: protection cores (5P30) for the relays and an accurate core (0.2S) for the revenue meter.`,
      at: phaseAt(p.xs[3]),
      labels: PH3,
      size: [0.7, p.tops[3], 0.5],
      explode: zs.map(() => [0.6, 0.9, 0]),
      build: (ctx) => ctHead(ctx, p.hs, p.hct),
      live: (s) => [["Primary current", cur(s)], ["Ratio", `${p.ctPrimary}/1 A`], ["Secondary current", fmt(amps(s, p) / p.ctPrimary, 3) + " A"], ["Loading", fmt(amps(s, p) / p.ctPrimary * 100, 0) + " % of the rated primary"], ["Cores", "5P30 (protection), 0.2S (metering)"]],
      specs: () => [
        ["Ratio", `${p.ctPrimary}/1 A (several secondary cores)`],
        ["Protection cores", "3 \xD7 5P30, 15 VA"],
        ["Metering core", "0.2S, 10 VA (revenue meter)"],
        ["Insulation", "oil and paper, Um " + umk + " kV, BIL " + bil + " kV"],
        ["Short-time current", p.breakingKA + " kA for 3 s"]
      ]
    },
    {
      id: "line-disconnector",
      name: "Line disconnector and earthing switch",
      group: "switching",
      path: 4,
      description: "Isolates the bay from the line with a visible gap. Its earthing switch earths the line side before anyone works on the line; it is interlocked with the breaker and with the voltage on the line.",
      at: phaseAt(p.xs[4]),
      labels: PH3,
      size: [p.span + 0.5, p.tops[4], 0.5],
      explode: zs.map(() => [0, 0.9, 0]),
      build: (ctx) => hvDisconnector(ctx, p.hs, p.span, p.hp, { earth: "right" }),
      live: (s, q, inst, station) => [["Disconnector", "closed"], ["Earthing switch", "open"], ["Line voltage", s.energized === false ? "0 kV" : fmtVoltage(p.voltage)], ["Current", cur(s)], ["Contact temperature (model)", fmt(30 + 30 * k2(s) * k2(s), 0) + " \xB0C"]],
      specs: disc
    },
    {
      id: "cvt",
      name: "Capacitor voltage transformers",
      group: "measurement",
      path: 5,
      description: `A capacitor divider in the porcelain column and an electromagnetic unit in the base turn ${ue} into ${fmt(100 / SQRT3, 1)} V for protection, metering and synchronising. The same capacitor can carry carrier signals on the line.`,
      at: phaseAt(p.xs[5]),
      labels: PH3,
      size: [0.6, p.tops[5], 0.5],
      explode: zs.map(() => [1.2, 0, 0]),
      build: (ctx) => cvtColumn(ctx, p.hs - 0.3, p.hcv),
      live: (s, q, inst, station) => [["Primary (phase to earth)", s.energized === false ? "0 kV" : ue], ["Secondary", fmt(s.energized === false ? 0 : 100 / SQRT3, 1) + " V"], ["Frequency", station ? fmt(station.sim.f, 3) + " Hz" : "\u2014"], ["Accuracy", "0.2 / 3P"]],
      specs: () => [
        ["Ratio", fmt(p.voltage / 1e3, 0) + "/\u221A3 / 0.1/\u221A3 kV"],
        ["Capacitance (model)", fmt(kv2 > 200 ? 5e3 : 1e4, 0) + " pF"],
        ["Accuracy", "0.2 (metering), 3P (protection)"],
        ["Carrier coupling", "yes: line signals 40\u2013500 kHz"]
      ]
    },
    {
      id: "conductors",
      name: "Bay conductors",
      group: "conductor",
      description: "Aluminium conductors join the devices of each phase, high above the ground for safety. The whole bay current flows through them.",
      at: [0, 0, 0],
      size: [p.L - 1.6, 0.4, 2 * p.ph + 0.2],
      explode: [0, 1.6, 0],
      build: (ctx) => {
        for (const z of zs) {
          const pts = [[p.xs[0] - 0.9, p.tops[0] + 0.4, z * 0.4]];
          p.xs.forEach((x, i) => {
            if (i > 0) pts.push([(p.xs[i - 1] + x) / 2, Math.min(p.tops[i - 1], p.tops[i]) + 0.05, z]);
            pts.push([x, p.tops[i] + 0.12, z]);
          });
          pts.push([p.xs[5] + 0.9, p.tops[5] + 0.3, z * 0.4]);
          if (ctx.low) ctx.pipe(pts.filter((_, i) => i % 2 === 0), 0.03, "wire");
          else ctx.tube(pts, 0.03, "wire", { tension: 0.3 });
          if (!ctx.low) p.xs.forEach((x, i) => ctx.box(0.1, 0.05, 0.08, "aluminium", x, p.tops[i] + 0.1, z));
        }
        const zl = zs[0];
        ctx.mark("Aluminium conductor (one per phase)", (p.xs[0] + p.xs[1]) / 2, Math.min(p.tops[0], p.tops[1]) + 0.08, zl);
        ctx.mark("Terminal clamp (bolted)", p.xs[2], p.tops[2] + 0.13, zl);
        ctx.mark("Line entry (from the overhead line)", p.xs[0] - 0.9, p.tops[0] + 0.42, zl * 0.4);
        ctx.mark("Exit to the station busbar", p.xs[5] + 0.9, p.tops[5] + 0.32, zs[zs.length - 1] * 0.4);
        ctx.mark("Phase spacing " + fmt(p.ph, 1) + " m", p.xs[3], p.tops[3] + 0.15, 0);
      },
      live: (s) => [["Current per phase", cur(s)], ["P / Q", fmt(s.P || 0, 2) + " MW / " + fmt(s.Q || 0, 2) + " Mvar"], ["Conductor temperature (model)", fmt(30 + 40 * k2(s) * k2(s), 0) + " \xB0C (limit 80 \xB0C)"]],
      specs: () => [
        ["Conductor", Math.ceil(p.ratedCurrent / 850) > 1 ? `${Math.ceil(p.ratedCurrent / 850)} \xD7 400 mm\xB2 aluminium, steel reinforced (bundle, about 850 A each)` : "1 \xD7 400 mm\xB2 aluminium, steel reinforced (about 850 A)"],
        ["Rated current", p.ratedCurrent + " A"],
        ["Phase spacing", fmt(p.ph, 1) + " m"],
        ["Height above ground", fmt(Math.min(...p.tops), 1) + " m and more (safety clearance)"]
      ]
    },
    {
      id: "control-cabinet",
      name: "Local control cabinet",
      group: "control",
      description: "The bay control cabinet: local / remote switch, position indication, interlocking logic, heaters and the terminals where the CT and VT wires go to the protection panels.",
      at: [p.xs[2], 0, zc],
      size: [0.8, 1.7, 0.5],
      explode: [0, 0, -1],
      build: (ctx) => kiosk(ctx, 0.8, 1.5, 0.5),
      live: (s, q, inst, station) => [["Control", "remote"], ["Breaker", breakerState(inst, station)], ["Disconnectors", "closed, earthing switches open"], ["Interlocks", "healthy"], ["Heater", "auto"]],
      specs: () => [
        ["Functions", "local / remote control, interlocks, position indication"],
        ["Supply", "220 V DC control, 230 V AC heaters and lights"],
        ["Enclosure", "stainless steel, IP55"],
        ["Wiring", "CT and VT terminals with test links"]
      ]
    }
  ];
}

// src/equipment/grid/grounding-transformer.js
var grounding_transformer_default = defineEquipment({
  type: "grounding-transformer",
  name: "Grounding transformer and neutral resistor",
  category: "protection",
  role: "load",
  description: "A zig-zag transformer that makes a neutral point for the MV system (the main transformer MV winding is delta and has none), and a resistor between that neutral and earth. In an earth fault the resistor limits the current to a known value, so the feeder relay trips only the faulty cable and the overvoltage stays low.",
  params: {
    voltage: { default: 35e3, min: 6e3, max: 52e3, unit: "V", label: "System voltage" },
    faultCurrentA: { default: 400, min: 50, max: 2e3, unit: "A", label: "Earth-fault current (resistor)" },
    ratingSeconds: { default: 10, options: [5, 10, 30], unit: "s", label: "Resistor time rating" },
    ratedKVA: { default: 500, min: 50, max: 5e3, unit: "kVA", label: "Continuous rating" }
  },
  derive: (p) => {
    const s = Math.max(0.55, Math.min(0.9, Math.cbrt(p.ratedKVA / 1e3) * 0.85));
    const W = 1.4 * s;
    return { s, W, D: 2.6 * s * 0.75, H: 1.7 * s, hvH: 0.35 + p.voltage / 1e3 * 0.015, ohm: p.voltage / SQRT3 / p.faultCurrentA, rx: -(W / 2 + 1.35) };
  },
  size: (p) => [p.W + 1.35 + 0.6 + 0.5, 0.16 + p.H + p.hvH + 0.1, Math.max(p.D, 1.3) + 0.4],
  center: (p) => [(p.W / 2 + 0.25 + p.rx - 0.75) / 2, (0.26 + p.H + p.hvH) / 2, 0],
  ports: (p) => [{ id: "hv", kind: "ac", label: "MV supply (GND panel)", voltage: p.voltage, ratedPowerMW: p.ratedKVA / 1e3, position: [0.35 * p.s, 0.16 + p.H + p.hvH, 0], normal: [0, 1, 0], exit: [1, 0, 0], stub: 0.7 }],
  electrical: (p) => ({ pKW: Math.max(0.5, p.ratedKVA * 2e-3), qKvar: p.ratedKVA * 5e-3, faultCurrentA: p.faultCurrentA }),
  view: [1, 0.55, 0.75],
  statusLamp: (p) => [p.W / 2 + 0.02, 0.16 + p.H * 0.8, -p.D * 0.3],
  summary: (s, p, inst, station) => `${fmt(neutralA(inst, station), 0)} A`,
  live: (s, p, inst, station) => [
    ["Neutral current", fmt(neutralA(inst, station), 1) + " A"],
    ["State", stateText(inst, station)],
    ["Neutral resistor", fmt(p.ohm, 1) + " \u03A9, " + p.faultCurrentA + " A for " + p.ratingSeconds + " s"],
    ["System grounding", "low-resistance"],
    ["Supply", s.energized === false ? "No voltage" : "On (" + fmtVoltage(p.voltage) + ")"]
  ],
  rated: (p) => [["Voltage", fmtVoltage(p.voltage)], ["Earth-fault current", p.faultCurrentA + " A for " + p.ratingSeconds + " s"], ["Resistor", fmt(p.ohm, 1) + " \u03A9"], ["Winding", "ZN (zig-zag)"]],
  parts: (p) => partsOf8(p),
  build: {
    high(ctx, p) {
      draw6(ctx, p);
    },
    medium(ctx, p) {
      draw6(ctx, p);
    },
    low(ctx, p) {
      draw6(ctx, p);
    }
  }
});
function faultOf(inst, station) {
  const ef = station?.sim.earthFault;
  return ef && inst && ef.gt === inst.id ? ef : null;
}
function neutralA(inst, station) {
  const ef = faultOf(inst, station);
  if (ef && !ef.tripped) return ef.current;
  return inst?.state?.energized === false ? 0 : 0.3;
}
function stateText(inst, station) {
  const ef = faultOf(inst, station);
  if (!ef) return "normal: no earth fault";
  return ef.tripped ? `fault cleared: ${ef.id}.${ef.port} tripped` : `EARTH FAULT on ${ef.id}.${ef.port} (phase ${ef.phase})`;
}
function draw6(ctx, p) {
  const s = p.s;
  ctx.pad(p.W + 0.5, Math.max(p.D, 1.2) + 0.3, 0.16, { x: 0 });
  ctx.pad(1.3, 1.5, 0.12, { x: p.rx });
  const b = transformerBody(ctx, { s, hvKV: p.voltage / 1e3, lvGroups: [], padY: 0.16, small: true, depthK: 0.75 });
  if (!ctx.low) for (const sx of [-1, 1]) ctx.row(5, 0.22 * s, b.H * 0.7, 0.02, "tank", 0, 0.16 + b.H * 0.5, -b.D * 0.32, [0, 0, b.D * 0.16], { parent: ctx.group(sx * (b.W / 2 + 0.12 * s), 0, 0) });
  const nb = neutralBushing(p);
  ctx.bushing(nb.h, 0.04, 0.08, 3, "porcelainBrown", nb.x, nb.y, nb.z);
  const yTop = nb.y + nb.h;
  const xc = ctAt(p)[0];
  ctx.pipe([[nb.x, yTop, nb.z], [xc, yTop, nb.z], [xc, 0.6, nb.z], [p.rx + 0.45, 0.6, 0], [p.rx + 0.45, 1.2, 0]], 0.025, "wire");
  ctx.within(ctx.group(...ctAt(p)), () => neutralCT(ctx));
  ctx.within(ctx.group(p.rx, 0.12, 0), () => resistorCage(ctx, 0.9, 1.25, 1.1));
  if (!ctx.low) {
    ctx.plate([`GROUNDING TRANSFORMER  ${fmtVoltage(p.voltage)}`, `ZN  ${p.faultCurrentA} A / ${p.ratingSeconds} s  ${fmt(p.ohm, 1)} \u03A9`], 0.5, 0.15, b.W / 2 + 0.02, 0.16 + b.H * 0.5, 0.1, Math.PI / 2);
    ctx.sign(p.rx + 0.46, 1.4, 0, Math.PI / 2, 0.18);
  }
}
var neutralBushing = (p) => ({ x: -0.3 * p.s, y: 0.16 + p.H, z: 0, h: 0.35 });
var ctAt = (p) => [-(p.W / 2) - 0.45, 0.85, 0];
function neutralCT(ctx) {
  ctx.box(0.05, 0.5, 0.05, "steel", -0.12, 0.25, 0);
  ctx.cyl(0.11, 0.11, 0.09, "dark", 0, 0.3, 0, { seg: 20 });
  if (!ctx.low) {
    ctx.box(0.06, 0.08, 0.04, "black", 0.12, 0.3, 0);
    ctx.cyl(0.025, 0.025, 0.55, "cableMV", 0, 0.3, 0, { seg: 12 });
    ctx.box(8e-3, 0.25, 8e-3, "black", 0.12, 0.13, 0.01);
    ctx.box(0.06, 0.02, 0.06, "steel", -0.12, 0.01, 0);
  }
  if (ctx.high) ctx.plate(["CT"], 0.06, 0.03, 0, 0.3, 0.112, 0, { bg: "#e9ebe8", fg: "#1d2329", center: true, border: false });
  ctx.mark("Ring-core CT (around the neutral cable)", 0, 0.3, 0.11);
  ctx.mark("Neutral cable", 0, 0.55, 0.026);
  ctx.mark("Secondary terminals (to the 51N relay)", 0.12, 0.3, 0.02);
  ctx.mark("Mounting bracket", -0.12, 0.15, 0.03);
}
var PH4 = ["Phase A", "Phase B", "Phase C"];
function partsOf8(p) {
  const s = p.s;
  const y0 = 0.16;
  const pitch = 0.45 * s;
  const limbW = 0.17 * s;
  const coreH = 1.42 * s;
  const yoke = limbW * 1.1;
  const wH = coreH - 2 * yoke - 0.06 * s;
  const rk = Math.max(0.6, Math.min(1, s));
  const nb = neutralBushing(p);
  const Ue = p.voltage / SQRT3;
  const nice = [50, 75, 100, 150, 200, 300, 400, 600, 800, 1e3, 1500, 2e3, 3e3];
  const ctP = nice.find((x) => x >= p.faultCurrentA * 1.25) || 3e3;
  const fault = (inst, station) => faultOf(inst, station);
  const flowing = (inst, station) => {
    const ef = fault(inst, station);
    return !!ef && !ef.tripped;
  };
  const um = umOf(p.voltage);
  const umk = fmt(um / 1e3, 1);
  const In = p.ratedKVA * 1e3 / (SQRT3 * p.voltage);
  const energyMJ = p.faultCurrentA * p.faultCurrentA * p.ohm * p.ratingSeconds / 1e6;
  return [
    {
      id: "core-windings",
      view: [1, 0.6, 0.35],
      name: "Zig-zag core and windings",
      group: "magnetic",
      path: 1,
      description: "Each limb carries two half-windings of two different phases, wound in opposite directions. Normal three-phase currents cancel in each limb, so only a tiny magnetising current flows. An earth fault current is the same in all three phases (zero sequence): it does not cancel, flows easily and returns to the faulty phase.",
      at: [0, y0 + 0.08 * s, 0],
      size: [0.44 * s, coreH, 0.9 * s + 0.36 * s],
      explode: [0, 0, 0],
      build: (ctx) => {
        core3(ctx, limbW, coreH, pitch);
        for (const z of [-pitch, 0, pitch]) {
          ctx.within(ctx.group(0, yoke + 0.03 * s, z), () => winding(ctx, 0.11 * s, 0.16 * s, wH * 0.48, "winding", { name: "Lower half-winding (one phase)", leads: z === -pitch }));
          ctx.within(ctx.group(0, yoke + 0.03 * s + wH * 0.52, z), () => winding(ctx, 0.11 * s, 0.16 * s, wH * 0.48, "epoxy", { name: "Upper half-winding (next phase, wound the other way)", leads: false }));
        }
      },
      live: (st, q, inst, station) => {
        const I = flowing(inst, station) ? fault(inst, station).current : 0;
        return [["Current in each limb", fmt(I / 3, 1) + " A" + (I ? " (one third of the fault current)" : "")], ["Magnetising current (model)", st.energized === false ? "0 A" : "0.4 A"], ["Zero-sequence impedance", "low: about " + fmt(p.ohm * 0.05, 1) + " \u03A9 per phase"], ["Winding temperature (model)", fmt(I ? 45 + 30 * Math.min(1, (fault(inst, station).t || 0) / p.ratingSeconds) : 35, 0) + " \xB0C"]];
      },
      specs: () => [
        ["Connection", "zig-zag (ZN), star point brought out"],
        ["Continuous rating", fmt(p.ratedKVA, 0) + " kVA, " + fmt(In, 1) + " A"],
        ["Neutral current rating", p.faultCurrentA + " A for " + p.ratingSeconds + " s"],
        ["Zero-sequence impedance (model)", fmt(p.ohm * 0.05, 1) + " \u03A9 per phase"],
        ["Insulation", "Um " + umk + " kV, BIL " + bilOf(um) + " kV"]
      ]
    },
    {
      id: "hv-bushing",
      name: "MV bushings",
      group: "conductor",
      description: "Bring the three phases from the GND panel of the switchgear into the tank.",
      at: [-0.6 * s, 0, 0.6 * s].map((z) => [0.35 * s, y0 + p.H, z]),
      labels: PH4,
      size: [0.24 * rk, p.hvH, 0.24 * rk],
      explode: [0, 0.6 * s, 0],
      build: (ctx) => transformerBushing(ctx, p.hvH, 0.06 * rk, 0.12 * rk, Math.max(4, Math.round(p.hvH * 9)), "porcelainBrown"),
      live: (st, q, inst, station, i) => [["Voltage to earth", st.energized === false ? "0 kV" : fmtVoltage(Ue)], ["Current", fmt(flowing(inst, station) ? fault(inst, station).current / 3 : 0, 1) + " A"]],
      specs: () => [
        ["Rated voltage", "Um " + umk + " kV"],
        ["Rated current", "250 A"],
        ["Type", "porcelain, solid stem"]
      ]
    },
    {
      id: "neutral-bushing",
      name: "Neutral bushing",
      group: "conductor",
      path: 2,
      description: "The star point of the zig-zag winding comes out here. Normally it sits at earth potential; in an earth fault it rises to the phase voltage minus the drop in the winding.",
      at: [nb.x, nb.y, nb.z],
      size: [0.16, nb.h, 0.16],
      explode: [0, 0.6 * s, 0],
      build: (ctx) => transformerBushing(ctx, nb.h, 0.04, 0.08, 3, "porcelainBrown"),
      live: (st, q, inst, station) => [["Neutral voltage", flowing(inst, station) ? fmt(fault(inst, station).current * p.ohm / 1e3, 1) + " kV" : "\u2248 0 kV"], ["Neutral current", fmt(neutralA(inst, station), 1) + " A"], ["State", flowing(inst, station) ? "carrying the earth-fault current" : "at earth potential"]],
      specs: () => [
        ["Rated voltage", "Um " + umk + " kV (the neutral can rise to the phase voltage)"],
        ["Rated current", p.faultCurrentA + " A for " + p.ratingSeconds + " s"],
        ["Connection", "cable to the neutral resistor through the CT"]
      ]
    },
    {
      id: "neutral-ct",
      name: "Neutral current transformer",
      group: "measurement",
      path: 3,
      description: "Measures the current from the neutral to earth. Its relay is the backup: if a feeder relay fails to clear an earth fault, it trips the grounding panel and then the main transformer MV breaker.",
      at: ctAt(p),
      size: [0.3, 0.5, 0.25],
      explode: [-0.4, 0.5, 0.6],
      build: (ctx) => neutralCT(ctx),
      live: (st, q, inst, station) => [["Ratio", ctP + "/1 A"], ["Primary current", fmt(neutralA(inst, station), 1) + " A"], ["Secondary current", fmt(neutralA(inst, station) / ctP, 3) + " A"], ["Backup relay (51N)", neutralA(inst, station) > 0 ? "picked up, trips after 2.0 s" : "no pick-up"], ["Backup trip", "after 2.0 s"]],
      specs: () => [
        ["Ratio", ctP + "/1 A"],
        ["Core", "5P10, 10 VA"],
        ["Relay", "neutral overcurrent 51N, 2.0 s (backup for the feeder relays)"],
        ["Type", "ring core, low-voltage insulated (the cable carries the insulation)"]
      ]
    },
    {
      id: "resistor",
      name: "Neutral resistor (NGR)",
      group: "protection",
      path: 4,
      description: `Stainless-steel resistor grids in a ventilated cage, ${fmt(p.ohm, 1)} \u03A9 between the neutral and earth. They limit the earth-fault current to ${p.faultCurrentA} A: enough for the relays to detect, small enough to keep damage and overvoltage low. The fault energy heats the grids for a few seconds.`,
      at: [p.rx, 0.12, 0],
      size: [0.9, 1.85, 1.1],
      explode: [-1, 0, 0],
      build: (ctx) => resistorCage(ctx, 0.9, 1.25, 1.1),
      live: (st, q, inst, station) => {
        const ef = fault(inst, station);
        const I = flowing(inst, station) ? ef.current : 0;
        const dT = ef ? Math.min(ef.t, ef.tripAfter) * (I || ef.tripped ? 1 : 0) * 18 : 0;
        return [["Resistance", fmt(p.ohm, 1) + " \u03A9"], ["Current", fmt(I, 1) + " A"], ["Power", fmt(I * I * p.ohm / 1e6, 2) + " MW"], ["Energy so far", fmt(ef ? I * I * p.ohm * Math.min(ef.t, ef.tripAfter) / 1e6 : 0, 1) + " MJ"], ["Grid temperature (model)", fmt(25 + dT, 0) + " \xB0C (limit 760 \xB0C)"], ["Rating", p.faultCurrentA + " A for " + p.ratingSeconds + " s"]];
      },
      specs: () => [
        ["Resistance", fmt(p.ohm, 1) + " \u03A9 at 25 \xB0C"],
        ["Rated current and time", p.faultCurrentA + " A for " + p.ratingSeconds + " s"],
        ["Energy rating", fmt(energyMJ, 0) + " MJ"],
        ["Material", "stainless-steel grids (AISI 304)"],
        ["Temperature rise limit", "760 \xB0C (IEEE 32)"]
      ]
    }
  ];
}

// src/equipment/grid/protection-panels.js
var protection_panels_default = defineEquipment({
  type: "protection-panels",
  name: "Protection and metering panels",
  category: "protection",
  role: "passive",
  open: true,
  description: "The secondary equipment: protection relays for the grid line, the main transformer and the MV busbar, a fault recorder, the revenue meters at the grid connection and the dispatch link (AGC / AVC, PMU). They read current and voltage transformers and decide in milliseconds which breaker must open.",
  params: {
    transformer: { default: true, options: [true, false], label: "Main transformer protection panel" },
    lineVoltage: { default: 11e4, min: 400, max: 765e3, unit: "V", label: "Grid line voltage" }
  },
  derive: (p) => {
    const panels = ["line-protection", ...p.transformer ? ["transformer-protection"] : [], "busbar-protection", "fault-recorder", "metering", "dispatch"];
    return { panels, n: panels.length, length: panels.length * 0.8 };
  },
  size: (p) => [1.2, 2.45, p.length + 0.4],
  view: [-1, 0.45, 0.6],
  statusLamp: (p) => [-0.33, 2.3, p.length / 2 - 0.2],
  nameplate: () => ({ position: [-0.33, 2.32, 0], rotationY: -Math.PI / 2, size: [0.9, 0.1] }),
  summary: (s, p, inst, station) => station?.sim.earthFault ? "trip" : "healthy",
  live: (s, p, inst, station) => {
    if (!station) return [["Panels", String(p.n)]];
    const sim = station.sim;
    const ef = sim.earthFault;
    return [
      ["Panels", String(p.n)],
      ["Protection", ef ? ef.tripped ? `tripped ${ef.id}.${ef.port} (earth fault)` : `EARTH FAULT on ${ef.id}.${ef.port}` : "all healthy, no pick-up"],
      ["Fault records", String(sim.faultRecords || 0)],
      ["Energy exported / imported", fmt(sim.energy.exportedMWh, 2) + " / " + fmt(sim.energy.importedMWh, 2) + " MWh"],
      ["Time sync", "GPS, \xB11 \xB5s"]
    ];
  },
  rated: (p) => [["Panels", p.panels.length + " \xD7 800 mm"], ["Auxiliary supply", "220 V DC"]],
  parts: (p) => partsOf9(p),
  build: {
    high(ctx, p) {
      draw7(ctx, p);
    },
    medium(ctx, p) {
      draw7(ctx, p);
    },
    low(ctx, p) {
      ctx.pad(1.2, p.length + 0.4, 0.16);
      ctx.box(0.6, 2.26, p.length, "cabinet", 0, 0.16 + 1.13, 0);
    }
  }
});
var zOf2 = (p, i) => -p.length / 2 + 0.4 + i * 0.8;
function draw7(ctx, p) {
  ctx.pad(1.2, p.length + 0.4, 0.16);
  p.panels.forEach((id, i) => ctx.within(ctx.group(0, 0.16, zOf2(p, i), -Math.PI / 2), () => relayPanel(ctx, 0.78, 2.26, 0.6, { devices: DEVICES[id], screen: 0 })));
  ctx.box(0.62, 0.06, p.length, "cabinet", 0, 0.16 + 2.29, 0);
  if (!ctx.low) ctx.plate(["PROTECTION \xB7 METERING \xB7 DISPATCH"], 0.9, 0.1, -0.335, 2.32, 0, -Math.PI / 2, { bg: "#1d2329", fg: "#fff", center: true, border: false });
}
var DEVICES = { "line-protection": 3, "transformer-protection": 4, "busbar-protection": 3, "fault-recorder": 2, metering: 4, dispatch: 3 };
var DEVICE_NAMES = {
  "line-protection": ["Main 1: distance relay (21)", "Main 2: line differential (87L)", "Auto-reclose and breaker failure (79, 50BF)"],
  "transformer-protection": ["Differential relay (87T)", "Backup overcurrent (50/51, 51N)", "Non-electrical trips (Buchholz, temperature)", "Tap-changer voltage regulator (90)"],
  "busbar-protection": ["Busbar differential (87B)", "Earth-fault selection (51N per feeder)", "Breaker failure (50BF)"],
  "fault-recorder": ["Fault recorder unit (96 channels)", "Hard disk and GPS time input"],
  metering: ["Main meter (0.2S)", "Check meter (0.2S)", "Meter data terminal", "Power quality analyser"],
  dispatch: ["AGC / AVC controller", "PMU (synchrophasors)", "Dispatch data router"]
};
function find(station) {
  const all = station ? [...station.model.equipment.values()] : [];
  const trs = all.filter((e) => e.type === "transformer");
  return {
    grid: all.find((e) => e.role === "grid"),
    mt: trs.find((t) => t.params.lvVoltage >= 1e3) || null,
    bay: all.find((e) => e.type === "hv-bay") || null,
    swg: all.find((e) => e.type === "switchgear") || null
  };
}
function partsOf9(p) {
  const at = (i) => [0, 0.16, zOf2(p, i)];
  const cab = (id) => (ctx) => relayPanel(ctx, 0.78, 2.26, 0.6, { devices: DEVICES[id], screen: 0, names: DEVICE_NAMES[id] });
  const lk = fmtVoltage(p.lineVoltage);
  const common = { rot: -90, size: [0.78, 2.26, 0.6], explode: [-1.2, 0, 0] };
  const info = {
    "line-protection": {
      name: "Line protection",
      group: "protection",
      path: 1,
      description: `Protects the ${fmtVoltage(p.lineVoltage)} line to the grid. Distance protection (21) measures the impedance to a fault and trips fast for faults on this line; line differential (87L) compares the currents at both ends over a fibre link. Auto-reclose closes the breaker again after a short lightning fault.`,
      specs: () => [
        ["Main 1", "distance protection 21, 4 zones"],
        ["Main 2", "line differential 87L over fibre"],
        ["Auto-reclose", "single and three pole, 1 shot"],
        ["Trip time", "< 30 ms in zone 1"],
        ["Line", lk + " to the grid substation"]
      ],
      live: (s, q, inst, station) => {
        const { grid, bay } = find(station);
        const I = grid?.state.I || 0;
        const cb = bay && station ? station.sim.isBreakerClosed(bay.id, "tx") ? "closed" : "open" : "\u2014";
        return [["Line current", fmt(I, 1) + " A"], ["P / Q at the grid", fmt(grid?.state.P || 0, 2) + " MW / " + fmt(grid?.state.Q || 0, 2) + " Mvar"], ["Distance zones 1/2/3", "no pick-up"], ["Line differential (87L)", fmt(I * 4e-3, 1) + " A (trip at " + fmt(Math.max(80, I * 0.3), 0) + " A)"], ["HV breaker", cb]];
      }
    },
    "transformer-protection": {
      name: "Main transformer protection",
      group: "protection",
      path: 2,
      description: "Differential protection (87T) adds the currents that enter and leave the transformer, corrected for the ratio and the vector group. Inside a healthy transformer they balance; a winding fault makes a difference and trips both breakers in about 30 ms. Overcurrent, Buchholz and temperature trips are the backups.",
      specs: () => [
        ["Main", "differential 87T, harmonic restraint for inrush"],
        ["Backup", "overcurrent 50/51 on both sides, neutral 51N"],
        ["Non-electrical", "Buchholz, oil and winding temperature, pressure relief"],
        ["Trip time", "\u2248 30 ms (both breakers)"]
      ],
      live: (s, q, inst, station) => {
        const { mt } = find(station);
        if (!mt) return [["Main transformer", "none in this station"]];
        const S = mt.state.S || 0;
        const ihv = S * 1e6 / (SQRT3 * mt.params.hvVoltage);
        const ilv = S * 1e6 / (SQRT3 * mt.params.lvVoltage);
        return [["HV / MV current", fmt(ihv, 1) + " A / " + fmt(ilv, 0) + " A"], ["Differential current (model)", fmt(5e-3 * 100, 1) + " % of rated (magnetising)"], ["Pick-up", "30 % of rated, biased"], ["Buchholz relay", "no gas"], ["Loading", fmt((mt.state.loading || 0) * 100, 0) + " %"]];
      }
    },
    "busbar-protection": {
      name: "MV busbar and feeder protection",
      group: "protection",
      path: 3,
      description: "Busbar differential (87B): the current into the MV busbar must equal the current out. It also collects the earth-fault (zero-sequence) signals of the feeders, so a cable fault trips only its own feeder breaker.",
      specs: () => [
        ["Main", "busbar differential 87B (low impedance)"],
        ["Earth faults", "selects the faulty feeder (51N per feeder)"],
        ["Breaker failure", "50BF: trips the neighbours after 150 ms"],
        ["Inputs", "CTs of every MV panel"]
      ],
      live: (s, q, inst, station) => {
        const { swg } = find(station);
        const ef = station?.sim.earthFault;
        const I = swg ? Math.hypot(swg.state.P || 0, swg.state.Q || 0) * 1e6 / (SQRT3 * swg.params.voltage) : 0;
        return [["Busbar current", fmt(I, 1) + " A"], ["Differential (in \u2212 out)", "0.0 A"], ["Feeder earth fault (51N)", ef ? ef.tripped ? `tripped ${ef.port.toUpperCase()}` : `pick-up on ${ef.port.toUpperCase()}: ${fmt(ef.current, 0)} A` : "no pick-up"]];
      }
    },
    "fault-recorder": {
      name: "Fault recorder",
      group: "measurement",
      description: "Records every current and voltage thousands of times per second. When a relay picks up it keeps the waveforms from before to after the fault, so engineers can see exactly what happened and which relay acted.",
      specs: () => [
        ["Channels", "96 analog, 256 binary"],
        ["Sampling", "10 kHz"],
        ["Record", "0.5 s before to 5 s after the trigger"],
        ["Time sync", "GPS (IRIG-B), 1 \xB5s"]
      ],
      live: (s, q, inst, station) => {
        const sim = station?.sim;
        const ef = sim?.earthFault;
        return [["Records", String(sim?.faultRecords || 0)], ["Last event", ef ? `earth fault ${ef.id}.${ef.port}, phase ${ef.phase}, ${fmt(ef.current, 0)} A` + (ef.tripped ? ", cleared" : "") : "none"], ["Sampling", "10 kHz, 96 analog channels"], ["Time sync", "GPS"]];
      }
    },
    metering: {
      name: "Revenue metering",
      group: "measurement",
      path: 4,
      description: "The billing meters of the station: a main and a check meter, class 0.2S, fed by the metering cores of the CTs and VTs at the grid connection. They count the energy exported and imported; the station is paid by these numbers.",
      specs: () => [
        ["Meters", "main + check, class 0.2S"],
        ["Inputs", "metering cores of the CTs and VTs at the grid connection"],
        ["Data", "15-minute load profile to the grid operator"],
        ["Seals", "sealed by the grid operator"]
      ],
      live: (s, q, inst, station) => {
        const sim = station?.sim;
        const { grid } = find(station);
        return [["Exported", fmt(sim?.energy.exportedMWh || 0, 3) + " MWh"], ["Imported", fmt(sim?.energy.importedMWh || 0, 3) + " MWh"], ["P / Q now", fmt(grid?.state.P || 0, 3) + " MW / " + fmt(grid?.state.Q || 0, 3) + " Mvar"], ["Accuracy", "class 0.2S, main + check meter"]];
      }
    },
    dispatch: {
      name: "Dispatch: AGC / AVC and PMU",
      group: "communication",
      path: 5,
      description: "The link to the grid dispatch centre. AGC (automatic generation control) sends the power target, AVC (automatic voltage control) sends the reactive power or voltage target, and the PMU reports synchronised voltage and frequency 50 times per second.",
      specs: () => [
        ["AGC", "power target from dispatch, every 4 s"],
        ["AVC", "reactive power / voltage target"],
        ["PMU", "50 synchrophasors per second, GPS time"],
        ["Channels", "dispatch data network, main + backup"]
      ],
      live: (s, q, inst, station) => {
        const sim = station?.sim;
        const { grid } = find(station);
        return [["AGC power target", fmt(sim?.Ptarget || 0, 2) + " MW"], ["Measured at the grid", fmt(grid?.state.P || 0, 2) + " MW"], ["AVC target", "Q = " + fmt(sim?.control.qMvar || 0, 2) + " Mvar"], ["PMU frequency", fmt(sim?.f || 50, 3) + " Hz"]];
      }
    }
  };
  return p.panels.map((id, i) => ({ id, ...common, ...info[id], at: at(i), build: cab(id) }));
}

// src/equipment/grid/dc-system.js
var dc_system_default = defineEquipment({
  type: "dc-system",
  name: "Station DC power system",
  category: "auxiliary",
  role: "passive",
  open: true,
  description: "Chargers, a station battery and DC feeder panels. Relays, breaker coils and control systems run on this DC supply, so the station can still trip a breaker and report alarms when the AC auxiliary supply is lost.",
  params: {
    voltage: { default: 220, options: [110, 220], unit: "V", label: "DC voltage" },
    batteryAh: { default: 200, min: 50, max: 1e3, unit: "Ah", label: "Battery capacity" },
    loadA: { default: 15, min: 1, max: 200, unit: "A", label: "Continuous DC load" },
    chargerModules: { default: 4, min: 2, max: 12, integer: true, label: "Charger modules (N+1)" }
  },
  derive: (p) => ({ cells: p.voltage === 110 ? 52 : 104, length: 4 * 0.8 }),
  size: (p) => [1.2, 2.45, p.length + 0.4],
  view: [-1, 0.45, 0.6],
  statusLamp: (p) => [-0.33, 2.3, p.length / 2 - 0.2],
  nameplate: () => ({ position: [-0.33, 2.32, 0], rotationY: -Math.PI / 2, size: [0.8, 0.1] }),
  summary: (s, p, inst, station) => `${fmt(busV(p, station), 0)} V`,
  live: (s, p, inst, station) => [
    ["DC bus voltage", fmt(busV(p, station), 1) + " V"],
    ["Source", acOn(station) ? "chargers (battery on float)" : "BATTERY (AC supply lost)"],
    ["DC load", fmt(p.loadA, 1) + " A"],
    ["Backup time on battery", fmt(p.batteryAh * 0.8 / p.loadA, 1) + " h"]
  ],
  rated: (p) => [["Voltage", p.voltage + " V DC, " + p.cells + " cells"], ["Battery", p.batteryAh + " Ah VRLA"], ["Chargers", p.chargerModules + " \xD7 " + fmt(Math.ceil((p.loadA + p.batteryAh * 0.1) / (p.chargerModules - 1)), 0) + " A (N+1)"]],
  parts: (p) => partsOf10(p),
  build: {
    high(ctx, p) {
      draw8(ctx, p);
    },
    medium(ctx, p) {
      draw8(ctx, p);
    },
    low(ctx, p) {
      ctx.pad(1.2, p.length + 0.4, 0.16);
      ctx.box(0.6, 2.26, p.length, "cabinet", 0, 0.16 + 1.13, 0);
    }
  }
});
function acOn(station) {
  if (!station) return true;
  const aux = [...station.model.equipment.values()].find((e) => e.type === "aux-transformer");
  return !aux || aux.state.energized !== false;
}
var busV = (p, station) => p.cells * (acOn(station) ? 2.25 : 2.05);
var zOf3 = (p, i) => -p.length / 2 + 0.4 + i * 0.8;
function draw8(ctx, p) {
  ctx.pad(1.2, p.length + 0.4, 0.16);
  const ps = partsOf10(p);
  for (const part of ps) {
    const ats = Array.isArray(part.at[0]) ? part.at : [part.at];
    ats.forEach((at, i) => ctx.within(ctx.group(at[0], at[1], at[2], -Math.PI / 2), () => part.build(ctx, p, i)));
  }
  ctx.box(0.62, 0.06, p.length, "cabinet", 0, 0.16 + 2.29, 0);
  if (!ctx.low) ctx.plate([`DC SYSTEM ${p.voltage} V`], 0.8, 0.1, -0.335, 2.32, 0, -Math.PI / 2, { bg: "#1d2329", fg: "#fff", center: true, border: false });
}
function partsOf10(p) {
  const at = (i) => [0, 0.16, zOf3(p, i)];
  const modA = Math.ceil((p.loadA + p.batteryAh * 0.1) / (p.chargerModules - 1));
  const backup = p.batteryAh * 0.8 / p.loadA;
  const floatA = 2e-3 * p.batteryAh;
  const boostV = p.cells * 2.35;
  const endV = p.cells * 1.8;
  const chargeA = p.batteryAh * 0.1;
  const fuseA = stdAmps(Math.max(p.loadA + chargeA, p.loadA * 1.5) * 1.25);
  const modKW = modA * boostV / 1e3;
  const scA = Math.round(p.batteryAh * 20 / 100) * 100;
  const rows = Math.min(p.chargerModules, 8);
  const names = ["Charger controller", ...Array.from({ length: rows - 1 }, (_, k2) => k2 === rows - 2 ? "Spare module (N+1)" : "Rectifier module (hot-swap)")];
  const ac = (station) => acOn(station);
  return [
    {
      id: "chargers",
      name: "Chargers (rectifier modules)",
      group: "conversion",
      path: 1,
      description: `${p.chargerModules} high-frequency rectifier modules (N+1: one spare) turn the 400 V AC auxiliary supply into ${p.voltage} V DC. They feed the DC loads and keep the battery on float charge.`,
      at: at(0),
      rot: -90,
      size: [0.78, 2.26, 0.6],
      explode: [-1.2, 0, 0],
      build: (ctx) => {
        electronicsCabinet(ctx, 0.78, 2.26, 0.6, { rows, screen: true, moduleMat: "module", screenName: "Charger monitoring unit", names, fiber: false });
        if (!ctx.low) {
          ctx.box(0.08, 0.1, 0.06, "porcelainWhite", -0.22, 0.2, 0.24);
          ctx.box(0.08, 0.1, 0.06, "porcelainWhite", 0.22, 0.2, 0.24);
          ctx.box(0.1, 0.02, 0.03, "copper", 0.08, 0.14, 0.25);
        }
        ctx.mark("AC input breaker (400 V)", -0.22, 0.24, 0.27);
        ctx.mark("DC output breaker", 0.22, 0.24, 0.27);
        ctx.mark("Current shunt", 0.08, 0.14, 0.27);
      },
      live: (s, q, inst, station) => ac(station) ? [["AC input", "400 V from the auxiliary supply"], ["Output", fmt(busV(p, station), 1) + " V (float, 2.25 V per cell)"], ["Output current", fmt(p.loadA + floatA, 1) + " A"], ["Load on each module", fmt((p.loadA + floatA) / (p.chargerModules - 1) / modA * 100, 0) + " %"], ["Modules", `${p.chargerModules} \xD7 ${modA} A, one spare`], ["Mode", "float (boost after a discharge)"]] : [["AC input", "LOST"], ["Output", "0 A (stopped)"], ["Modules", `${p.chargerModules} \xD7 ${modA} A`], ["When AC returns", `boost charge at ${fmt(boostV, 0)} V, max ${fmt(chargeA, 0)} A`]],
      specs: () => [
        ["Input", "3-phase 400 V AC, 50 Hz, power factor > 0.99"],
        ["Output", `${p.voltage} V DC, ${p.chargerModules} \xD7 ${modA} A (N+1)`],
        ["Module power", fmt(modKW, 1) + " kW each, hot-swap"],
        ["Float / boost voltage", `${fmt(busV(p), 0)} V / ${fmt(boostV, 0)} V`],
        ["Ripple", "< 0.5 % (battery disconnected)"],
        ["Efficiency", "> 94 %"]
      ]
    },
    {
      id: "battery",
      name: "Station battery",
      group: "storage",
      path: 2,
      description: `${p.cells} valve-regulated lead-acid cells of 2 V in series, ${p.batteryAh} Ah, in two cabinets. Normally on float charge and doing nothing; when the AC supply fails it carries all DC loads for about ${fmt(backup, 1)} hours without a gap.`,
      at: [at(1), at(2)],
      rot: -90,
      labels: ["Battery cabinet 1", "Battery cabinet 2"],
      size: [0.78, 2.26, 0.6],
      explode: [[-1.2, 0, 0], [-1.2, 0, 0]],
      build: (ctx) => batteryCabinet(ctx, 0.78, 2.26, 0.6, 5),
      live: (s, q, inst, station, i) => ac(station) ? [["Cells (this cabinet)", String(p.cells / 2) + " \xD7 2 V"], ["Cabinet voltage", fmt(p.cells / 2 * 2.25, 1) + " V"], ["State", "float charge, full"], ["Float current", fmt(floatA, 2) + " A"], ["Backup time", fmt(backup, 1) + " h at " + p.loadA + " A"], ["Cell temperature (model)", "25 \xB0C"]] : [["Cells (this cabinet)", String(p.cells / 2) + " \xD7 2 V"], ["Cabinet voltage", fmt(p.cells / 2 * 2.05, 1) + " V"], ["State", "DISCHARGING " + fmt(p.loadA, 1) + " A"], ["Cell voltage", "2.05 V (end of discharge 1.80 V)"], ["Time left", fmt(backup, 1) + " h"]],
      specs: () => [
        ["Type", "VRLA (valve-regulated lead-acid), AGM"],
        ["Capacity", `${p.batteryAh} Ah (C10), ${fmt(p.batteryAh * p.voltage / 1e3, 1)} kWh`],
        ["Cells", `${p.cells} \xD7 2 V in series, ${p.cells / 2} per cabinet`],
        ["Float / end voltage", `2.25 V / 1.80 V per cell (${fmt(busV(p), 0)} V / ${fmt(endV, 0)} V)`],
        ["Short-circuit current", "about " + fmt(scA / 1e3, 1) + " kA"],
        ["Design life", "12 years at 25 \xB0C"]
      ]
    },
    {
      id: "dc-feeders",
      name: "DC feeder panel",
      group: "switching",
      path: 3,
      description: "Miniature circuit breakers for every DC circuit: protection relays, breaker trip and close coils, the EMS and SCADA, communication and emergency lighting. Trip circuits come from two separate feeders, so one blown circuit cannot stop a breaker from tripping.",
      at: at(3),
      rot: -90,
      size: [0.78, 2.26, 0.6],
      explode: [-1.2, 0, 0],
      build: (ctx) => {
        relayPanel(ctx, 0.78, 2.26, 0.6, { devices: 5, screen: 0, names: ["Bus monitor (V, A, earth fault)", "Trip circuit feeders A and B", "Close coil and motor feeders", "EMS, SCADA and telecom feeders", "Emergency lighting feeder"] });
        if (!ctx.low) {
          ctx.box(0.6, 0.03, 0.04, "red", 0, 2.08, 0.32);
          ctx.box(0.6, 0.03, 0.04, "dark", 0, 2.02, 0.32);
        }
        ctx.mark("DC busbars (+ red, \u2212 black)", 0, 2.05, 0.35);
      },
      live: (s, q, inst, station) => [["Bus voltage", fmt(busV(p, station), 1) + " V"], ["Load current", fmt(p.loadA, 1) + " A"], ["Circuits", "relays, trip and close coils, EMS / SCADA, lighting"], ["Feeder breakers", "all closed"], ["Trip supply A / B", "healthy / healthy"], ["Voltage band", `${fmt(p.voltage * 0.8, 0)} \u2026 ${fmt(p.voltage * 1.1, 0)} V allowed`]],
      specs: () => [
        ["Busbar", `${p.voltage} V DC, ${fuseA} A`],
        ["Outgoing circuits", "24 MCBs, 2 \u2026 32 A, DC rated, curve C"],
        ["Battery fuse", `${fuseA} A NH gG, with a fuse monitor`],
        ["Breaking capacity", "10 kA DC at " + p.voltage + " V"],
        ["Trip circuits", "two independent feeders per breaker"]
      ]
    },
    {
      id: "insulation-monitor",
      name: "Insulation monitor",
      group: "measurement",
      description: "The DC system is not earthed. This device measures the insulation of the + and \u2212 poles to earth all the time; a first earth fault only gives an alarm, so it can be found before a second one causes a false trip.",
      at: [-0.37, 0.16 + 1.55, zOf3(p, 3) - 0.2],
      rot: -90,
      size: [0.22, 0.16, 0.06],
      explode: [-0.9, 0.4, 0],
      build: (ctx) => {
        ctx.rbox(0.22, 0.16, 0.05, "dark", 0, 0.08, 0, { r: 6e-3 });
        ctx.box(0.12, 0.05, 0.01, "screenGreen", 0, 0.105, 0.03);
        if (!ctx.low) {
          ctx.row(3, 0.012, 0.012, 8e-3, "led", -0.06, 0.05, 0.028, [0.02, 0, 0]);
          ctx.box(0.012, 0.012, 8e-3, "ledAmber", 0.02, 0.05, 0.028);
          ctx.row(3, 0.018, 0.012, 8e-3, "black", 0.05, 0.035, 0.028, [0.022, 0, 0]);
          ctx.row(6, 0.014, 0.02, 0.02, "terminal", -0.07, 0.165, 0, [0.028, 0, 0]);
          ctx.row(6, 0.014, 0.02, 0.02, "terminalBlue", -0.07, -5e-3, 0, [0.028, 0, 0]);
        }
        ctx.mark("Insulation resistance display", 0, 0.105, 0.035);
        ctx.mark("Alarm LEDs (pre-warning, alarm)", -0.04, 0.05, 0.035);
        ctx.mark("Connections to +, \u2212 and earth", -0.035, 0.17, 0.01);
      },
      live: (s, q, inst, station) => [["R(+) to earth", "> 999 k\u03A9"], ["R(\u2212) to earth", "> 999 k\u03A9"], ["Pre-warning below", "100 k\u03A9"], ["Alarm below", "25 k\u03A9"], ["Bus voltage", fmt(busV(p, station), 1) + " V"], ["State", "healthy"]],
      specs: () => [
        ["Method", "low-frequency test signal between the poles and earth"],
        ["Range", "1 k\u03A9 \u2026 10 M\u03A9"],
        ["Settings", "pre-warning 100 k\u03A9, alarm 25 k\u03A9"],
        ["Fault location", "clip-on sensors on each feeder find the faulty circuit"],
        ["System voltage", `${p.voltage} V DC, IT (unearthed)`]
      ]
    }
  ];
}

// src/equipment/grid/index.js
var gridEquipment = [transformer_default, svg_default, switchgear_default, aux_transformer_default, ems_default, grid_default, hv_bay_default, grounding_transformer_default, protection_panels_default, dc_system_default];

// src/sim/battery.js
var CURVES = {
  // lithium iron phosphate: very flat in the middle
  LFP: { soc: [0, 0.05, 0.1, 0.2, 0.3, 0.5, 0.7, 0.9, 0.95, 1], v: [2.8, 3.15, 3.21, 3.25, 3.28, 3.3, 3.32, 3.34, 3.37, 3.5], vNom: 3.2, vMin: 2.5, vMax: 3.6 },
  // nickel manganese cobalt
  NMC: { soc: [0, 0.05, 0.1, 0.2, 0.3, 0.5, 0.7, 0.9, 0.95, 1], v: [3, 3.35, 3.45, 3.55, 3.6, 3.7, 3.85, 4.05, 4.12, 4.2], vNom: 3.65, vMin: 2.8, vMax: 4.2 },
  // sodium ion
  NaIon: { soc: [0, 0.1, 0.3, 0.5, 0.7, 0.9, 1], v: [2, 2.6, 2.9, 3.05, 3.2, 3.5, 3.9], vNom: 3.1, vMin: 1.5, vMax: 4 }
};
var CHEMISTRIES = Object.keys(CURVES);
function cellData(chem = "LFP") {
  const c = CURVES[chem] || CURVES.LFP;
  return { vNom: c.vNom, vMin: c.vMin, vMax: c.vMax };
}
function cellOCV(soc, chem = "LFP") {
  const c = CURVES[chem] || CURVES.LFP;
  const s = Math.max(0, Math.min(1, soc));
  let i = 1;
  while (i < c.soc.length - 1 && s > c.soc[i]) i++;
  return c.v[i - 1] + (c.v[i] - c.v[i - 1]) * (s - c.soc[i - 1]) / (c.soc[i] - c.soc[i - 1]);
}

// src/equipment/storage/battery-container.js
var battery_container_default = defineEquipment({
  type: "battery-container",
  name: "Battery container",
  category: "storage",
  role: "storage",
  description: "Stores energy as DC. Battery racks work in parallel on one DC bus; the BMS watches every cell and gives the allowed charge and discharge power to the PCS and the EMS.",
  params: {
    energyMWh: { default: 5.016, min: 0.1, max: 12, unit: "MWh", label: "Rated energy" },
    racks: { default: 12, min: 1, max: 24, integer: true, label: "Battery racks in parallel" },
    cellsSeries: { default: 416, min: 50, max: 600, integer: true, label: "Cells in series per rack" },
    chemistry: { default: "LFP", options: CHEMISTRIES, label: "Cell chemistry" },
    cRate: { default: 0.5, min: 0.1, max: 4, unit: "C", label: "Maximum C-rate" },
    length: { default: 6.06, min: 2.5, max: 13, unit: "m", label: "Container length (20 ft = 6.06, 40 ft = 12.19)" },
    soc: { default: 0.6, min: 0, max: 1, label: "Initial state of charge" },
    socMin: { default: 0.05, min: 0, max: 0.5, label: "Lowest allowed SOC" },
    socMax: { default: 0.95, min: 0.5, max: 1, label: "Highest allowed SOC" }
  },
  derive: (p) => {
    const c = cellData(p.chemistry);
    return {
      dcVoltage: p.cellsSeries * c.vNom,
      dcMin: p.cellsSeries * cellOCV(0, p.chemistry),
      dcMax: p.cellsSeries * c.vMax,
      pMaxMW: p.energyMWh * p.cRate
    };
  },
  size: (p) => [p.length + 0.4, 3, 2.8],
  ports: (p) => [
    { id: "dc", kind: "dc", label: "DC output (+/\u2212)", voltage: p.dcVoltage, range: [p.dcMin, p.dcMax], ratedPowerMW: p.pMaxMW, ratedCurrent: p.pMaxMW * 1e6 / p.dcMin, position: [p.length / 2 + 0.08, 1, 0.1], normal: [1, 0, 0] },
    { id: "data", kind: "data", label: "BMS data", position: [p.length / 2 + 0.04, 2.45, 0.7], normal: [1, 0, 0] }
  ],
  electrical: (p) => ({
    energyMWh: p.energyMWh,
    pMaxMW: p.pMaxMW,
    vNom: p.dcVoltage,
    cellsSeries: p.cellsSeries,
    chemistry: p.chemistry,
    rOhm: p.cellsSeries * 28e-5 / p.racks,
    socMin: p.socMin,
    socMax: p.socMax,
    soc0: p.soc
  }),
  statusLamp: (p) => [p.length / 2 + 0.05, 2.05, -0.55],
  nameplate: (p) => ({ position: [p.length / 2 + 0.035, 2.4, -0.05], rotationY: Math.PI / 2, size: [0.75, 0.2] }),
  summary: (s) => `${fmt(s.soc * 100, 0)} %`,
  live: (s, p) => [
    ["State of charge", fmt(s.soc * 100, 1) + " %"],
    ["Energy stored", fmt(s.energyMWh, 2) + " of " + fmt(p.energyMWh, 2) + " MWh"],
    ["DC power", fmt(s.Pdc, 3) + " MW" + (s.Pdc > 1e-3 ? " (discharge)" : s.Pdc < -1e-3 ? " (charge)" : "")],
    ["DC voltage", fmt(s.Vdc, 0) + " V"],
    ["DC current", fmt(s.Idc, 0) + " A"],
    ["C-rate", fmt(s.cRate, 2) + " C"],
    ["Allowed discharge / charge", fmt(s.limD, 2) + " / " + fmt(s.limC, 2) + " MW"],
    ["Cell temperature (model)", fmt(s.tempC, 1) + " \xB0C"]
  ],
  rated: (p) => [
    ["Energy", fmt(p.energyMWh, 3) + " MWh, " + p.chemistry],
    ["Racks", p.racks + " \xD7 " + p.cellsSeries + "S"],
    ["DC voltage", fmtVoltage(p.dcVoltage) + " (" + Math.round(p.dcMin) + "\u2013" + Math.round(p.dcMax) + " V)"],
    ["Max power", fmt(p.pMaxMW, 2) + " MW (" + p.cRate + "C)"]
  ],
  parts: (p) => partsOf11(p),
  build: {
    high(ctx, p) {
      body(ctx, p, true);
    },
    medium(ctx, p) {
      body(ctx, p, false);
    },
    low(ctx, p) {
      const L = p.length;
      ctx.pad(L + 0.4, 2.8);
      ctx.box(L, 2.67, 2.42, "lowWhite", 0, 1.635, 0);
      ctx.box(L + 0.02, 0.12, 2.44, "lowDark", 0, 2.94, 0);
    }
  }
});
function body(ctx, p, high) {
  const L = p.length;
  const W = 2.44;
  const y0 = 0.3;
  const H = 2.67;
  const yc = y0 + H / 2;
  ctx.pad(L + 0.4, 2.8);
  for (const x of [-L / 2 + 0.3, 0, L / 2 - 0.3]) for (const z of [-0.95, 0.95]) ctx.rbox(0.5, 0.12, 0.5, "concrete", x, 0.24, z, { r: 0.02 });
  const k2 = 0.9;
  ctx.box(L - 0.06, H, W - 0.08, "containerWall", 0, yc, 0, { uv: [L * k2, 1] });
  ctx.box(L + 0.02, 0.1, W, "frame", 0, y0 + H + 0.03, 0);
  for (const z of [-W / 2 + 0.05, W / 2 - 0.05]) {
    ctx.rbox(L + 0.02, 0.14, 0.12, "frame", 0, y0 + 0.06, z, { r: 0.02 });
    ctx.rbox(L + 0.02, 0.12, 0.1, "frame", 0, y0 + H - 0.04, z, { r: 0.02 });
  }
  for (const x of [-L / 2 + 0.03, L / 2 - 0.03]) {
    for (const z of [-W / 2 + 0.06, W / 2 - 0.06]) {
      ctx.rbox(0.14, H + 0.08, 0.14, "frame", x, yc, z, { r: 0.02 });
      for (const y of [y0 + 0.02, y0 + H + 0.02]) ctx.rbox(0.18, 0.16, 0.18, "dark", x, y, z, { r: 0.02 });
    }
  }
  const bays = Math.max(2, Math.round((L - 0.6) / 0.85));
  const bw = (L - 0.4) / bays;
  for (let b = 0; b < bays; b++) {
    const x = -L / 2 + 0.2 + bw * (b + 0.5);
    for (const s of [-1, 1]) {
      const z = s * (W / 2 - 0.035);
      ctx.box(0.012, H - 0.3, 0.012, "dark", x - bw / 2, yc, z + s * 4e-3);
      if (high) {
        for (const dx of [-0.3, 0.3]) {
          const rx = x + dx * (bw / 0.85) * 0.75;
          ctx.cyl(0.012, 0.012, H - 0.2, "rod", rx, yc, z + s * 0.04, { seg: 8 });
          for (const y of [y0 + 0.2, y0 + H - 0.2]) ctx.box(0.05, 0.04, 0.04, "rod", rx, y, z + s * 0.035);
        }
        ctx.handle(x + bw * 0.18, yc - 0.2, z + s * 0.01, { ry: s > 0 ? 0 : Math.PI });
      }
    }
  }
  ctx.plate([`BESS ${fmt(p.energyMWh, 1)} MWh  ${p.chemistry}`, `DC ${Math.round(p.dcMin)}\u2013${Math.round(p.dcMax)} V`, `Rated ${fmt(p.pMaxMW, 2)} MW (${p.cRate}C)`], 0.62, 0.3, L / 2 + 0.035, 1.75, 0.5, Math.PI / 2);
  ctx.sign(L / 2 + 0.035, 1.75, -0.35, Math.PI / 2, 0.24);
  ctx.rbox(0.14, 0.5, 0.6, "dark", L / 2 + 0.04, 1, 0.1, { r: 0.02 });
  if (high) {
    for (const z of [0.25, -0.05]) ctx.cyl(0.05, 0.05, 0.08, z > 0 ? "cableDC" : "black", L / 2 + 0.12, 1, z, { rz: Math.PI / 2, seg: 14 });
    ctx.rbox(0.1, 0.18, 0.2, "dark", L / 2 + 0.03, 2.45, 0.7, { r: 0.01 });
    for (const z of [-0.6, 0.6]) ctx.box(0.01, 0.5, 0.7, "vent", -L / 2 - 5e-3, 2.2, z, { uv: [1, 4] });
    ctx.box(0.012, H - 0.3, 0.012, "dark", -L / 2 - 6e-3, yc, 0);
    for (const z of [-0.35, 0.35]) ctx.cyl(0.012, 0.012, H - 0.2, "rod", -L / 2 - 0.04, yc, z, { seg: 8 });
  }
}
function rackLayout(p) {
  const perRow = Math.ceil(p.racks / 2);
  const avail = p.length - 1.45;
  const pitch = avail / perRow;
  const w = Math.min(1, pitch) - 0.05;
  const at = [];
  const rot = [];
  for (let i = 0; i < p.racks; i++) {
    const row = i < perRow ? 0 : 1;
    const k2 = row ? i - perRow : i;
    at.push([-p.length / 2 + 0.25 + pitch * (k2 + 0.5), 0.42, row ? 0.72 : -0.72]);
    rot.push(row ? 180 : 0);
  }
  return { at, rot, w };
}
function partsOf11(p) {
  const r = rackLayout(p);
  const modules = Math.max(4, Math.min(10, Math.round(p.cellsSeries / 52)));
  const xe = p.length / 2 - 0.42;
  const c = cellData(p.chemistry);
  const cellAh = p.energyMWh * 1e6 / (p.racks * p.cellsSeries * c.vNom);
  const rackKWh = p.energyMWh * 1e3 / p.racks;
  const perModule = Math.round(p.cellsSeries / modules);
  const Imax = p.pMaxMW * 1e6 / p.dcMin;
  const fuseA = stdAmps(Imax / p.racks * 1.5);
  const nFuses = Math.min(6, Math.max(2, Math.round(p.racks / 2)));
  const spread = (s) => 4e-3 + 0.012 * Math.abs(s.Idc || 0) / Math.max(1, Imax);
  return [
    {
      id: "rack",
      name: "Battery rack",
      group: "storage",
      description: `${modules} battery modules in series (${p.cellsSeries} cells, ${p.chemistry}) with a rack BMS unit on top and a switch box with fuse and contactor at the bottom. All ${p.racks} racks work in parallel on the DC bus of the container.`,
      at: r.at,
      rot: r.rot,
      labels: r.at.map((_, i) => `Rack ${i + 1}`),
      size: [r.w, 2.3, 0.6],
      path: 1,
      build: (ctx) => batteryRack(ctx, r.w, 2.3, 0.6, modules, { cells: perModule, plate: [`RACK ${fmt(rackKWh, 0)} kWh`, `${fmt(p.dcVoltage, 0)} V  ${p.chemistry}`] }),
      live: (s, q) => {
        const vc = s.Vdc / q.cellsSeries;
        return [
          ["Rack power", fmt(s.Pdc / q.racks, 3) + " MW"],
          ["Rack current", fmt(s.Idc / q.racks, 0) + " A"],
          ["Rack voltage", fmt(s.Vdc, 0) + " V"],
          ["Average cell voltage", fmt(vc, 3) + " V"],
          ["Highest / lowest cell (model)", fmt(vc + spread(s), 3) + " / " + fmt(vc - spread(s), 3) + " V"],
          ["State of charge", fmt(s.soc * 100, 1) + " %"],
          ["Cell temperature (model)", fmt(s.tempC, 1) + " \xB0C"],
          ["Contactors", s.energized === false ? "open" : "closed"]
        ];
      },
      specs: () => [
        ["Modules", `${modules} in series, ${perModule} cells each`],
        ["Cells", `${p.cellsSeries} \xD7 ${fmt(cellAh, 0)} Ah ${p.chemistry}, ${fmt(c.vNom, 2)} V`],
        ["Nominal voltage", fmt(p.dcVoltage, 0) + " V (" + fmt(p.dcMin, 0) + "\u2013" + fmt(p.dcMax, 0) + " V)"],
        ["Energy", fmt(rackKWh, 0) + " kWh"],
        ["Rack fuse", fuseA + " A, two contactors (+ and \u2212)"],
        ["Highest current", fmt(Imax / p.racks, 0) + " A at " + fmt(p.cRate, 2) + " C"]
      ]
    },
    {
      id: "dc-panel",
      name: "DC combiner panel",
      group: "switching",
      description: "Collects the racks on one DC busbar. A fused DC switch-disconnector isolates the container from the PCS for maintenance; current sensors measure the container current.",
      at: [xe, 0.42, 0.62],
      rot: -90,
      size: [0.8, 2, 0.5],
      path: 2,
      build(ctx) {
        ctx.rbox(0.8, 2, 0.04, "dark", 0, 1, -0.23, { r: 6e-3 });
        ctx.within(ctx.group(0, 1.05, 0.02), () => ctx.quiet(() => dcSwitch(ctx, 0.5, 0.75, 0.3, { plate: ["DC 1500 V", stdAmps(Imax * 1.1) + " A"] })));
        ctx.quiet(() => fuseRow(ctx, 0.66, 0.4, 0.2, nFuses));
        ctx.box(0.7, 0.04, 0.06, "copper", 0, 0.55, -0.1);
        ctx.box(0.7, 0.04, 0.06, "copper", 0, 0.65, -0.1);
        if (!ctx.low) {
          ctx.box(0.12, 0.14, 0.1, "dark", 0.22, 0.6, -0.1);
          ctx.row(2, 0.05, 0.1, 0.07, "terminal", -0.33, 0.85, -0.12, [0.06, 0, 0]);
          ctx.box(0.14, 0.12, 0.06, "dark", 0.24, 0.88, -0.14);
          ctx.box(0.1, 0.04, 6e-3, "screenGreen", 0.24, 0.9, -0.107);
          ctx.row(4, 0.06, 0.04, 0.06, "black", -0.27, 0.06, 0, [0.18, 0, 0]);
          ctx.row(nFuses, 0.03, 0.4, 0.02, "cableDC", -0.33 + 0.66 / nFuses / 2, -0.2, 0.05, [0.66 / nFuses, 0, 0]);
        }
        ctx.mark("Fused DC switch-disconnector", 0, 1.35, 0.2);
        ctx.mark("Rack fuses", -0.22, 0.2, 0.05);
        ctx.mark("DC busbars (+ / \u2212)", -0.25, 0.6, -0.06);
        ctx.mark("Current sensor (Hall effect)", 0.22, 0.6, -0.04);
        ctx.mark("Surge protection (SPD)", -0.3, 0.85, -0.08);
        ctx.mark("Insulation monitor", 0.24, 0.9, -0.1);
        ctx.mark("Rack cables in", -0.2, 0, 0.07);
      },
      live: (s) => [
        ["DC voltage", fmt(s.Vdc, 0) + " V"],
        ["DC current", fmt(s.Idc, 0) + " A"],
        ["DC power", fmt(s.Pdc, 3) + " MW"],
        ["Insulation to earth (model)", s.energized === false ? "\u2014" : "> 1 M\u03A9, healthy"],
        ["Busbar temperature (model)", fmt(30 + 25 * Math.pow(Math.abs(s.Idc || 0) / Math.max(1, Imax), 2), 0) + " \xB0C"],
        ["Switch", s.energized === false ? "open" : "closed"]
      ],
      specs: () => [
        ["Rated voltage", "DC 1500 V"],
        ["Rated current", stdAmps(Imax * 1.1) + " A"],
        ["Rack inputs", `${p.racks}, each with a ${fuseA} A fuse`],
        ["Main switch", "load-break switch-disconnector, 2 poles"],
        ["Protection", "surge protection type 2, insulation monitor"]
      ]
    },
    {
      id: "bms",
      name: "Battery management system (BMS)",
      group: "control",
      description: "The master BMS reads every cell voltage and temperature through the rack units, estimates the state of charge, balances the cells, and sends the allowed charge and discharge power to the PCS and the EMS. It opens the contactors when a limit is broken.",
      at: [xe, 0.42, -0.62],
      rot: -90,
      size: [0.7, 2, 0.5],
      build: (ctx) => electronicsCabinet(ctx, 0.7, 2, 0.5, { rows: 5, screen: true, screenName: "BMS screen (SOC, alarms)", names: ["24 V power supply", "Rack BMS gateway (CAN)", "Master BMS controller", "Contactor and fan control", "Communication to PCS and EMS"] }),
      live: (s, q) => [
        ["State of charge", fmt(s.soc * 100, 1) + " %"],
        ["Allowed discharge / charge", fmt(s.limD, 2) + " / " + fmt(s.limC, 2) + " MW"],
        ["SOC window", fmt(q.socMin * 100, 0) + "\u2013" + fmt(q.socMax * 100, 0) + " %"],
        ["Cells watched", String(q.racks * q.cellsSeries)],
        ["Cell voltage spread (model)", fmt(spread(s) * 2e3, 0) + " mV"],
        ["Balancing", s.soc > 0.9 ? "active (passive bleed, top of charge)" : "idle"],
        ["Highest cell temperature (model)", fmt(s.tempC + 1.5, 1) + " \xB0C"],
        ["State", s.status === "limit" ? "At an SOC limit" : s.energized === false ? "Isolated" : "Normal"]
      ],
      specs: () => [
        ["Architecture", "3 levels: module unit \u2192 rack BMS \u2192 master BMS"],
        ["Cells monitored", `${p.racks * p.cellsSeries} voltages, ${p.racks * modules * 4} temperatures`],
        ["Voltage accuracy", "\xB1 2 mV"],
        ["Balancing", "passive, 100 mA per cell"],
        ["Interfaces", "CAN to the racks; Modbus TCP / IEC 104 to the PCS and the EMS"]
      ]
    }
  ];
}

// src/equipment/storage/pcs.js
var pcs_default = defineEquipment({
  type: "pcs",
  name: "PCS (bidirectional inverter)",
  category: "conversion",
  role: "converter",
  description: "Converts battery DC to three-phase AC when discharging, and AC to DC when charging. It follows the P and Q set-points from the EMS and respects the power limits from the BMS.",
  params: {
    pMaxMW: { default: 2.5, min: 0.05, max: 8, unit: "MW", label: "Rated active power" },
    ratedMVA: { default: 2.75, min: 0.05, max: 9, unit: "MVA", label: "Rated apparent power" },
    acVoltage: { default: 690, min: 200, max: 1500, unit: "V", label: "AC voltage" },
    dcMin: { default: 1e3, min: 200, max: 1500, unit: "V", label: "Lowest DC voltage" },
    dcMax: { default: 1500, min: 300, max: 2e3, unit: "V", label: "Highest DC voltage" },
    eta: { default: 0.985, min: 0.9, max: 0.995, label: "Efficiency at rated power" }
  },
  derive: (p) => ({ depth: Math.max(1.4, Math.min(5.5, 1 + p.ratedMVA * 0.72)) }),
  size: (p) => [1.5, 2.55, p.depth + 0.4],
  ports: (p) => [
    { id: "dc", kind: "dc", label: "DC input", voltage: (p.dcMin + p.dcMax) / 2, range: [p.dcMin, p.dcMax], ratedPowerMW: p.pMaxMW, ratedCurrent: p.pMaxMW * 1e6 / p.dcMin, position: [-0.6, 0.45, 0], normal: [-1, 0, 0] },
    { id: "ac", kind: "ac", label: "AC output", voltage: p.acVoltage, ratedPowerMW: p.ratedMVA, position: [0.6, 0.45, 0], normal: [1, 0, 0] },
    { id: "data", kind: "data", label: "Control (EMS)", position: [0.55, 2, -p.depth / 2 + 0.25], normal: [1, 0, 0] }
  ],
  electrical: (p) => ({ ratedMVA: p.ratedMVA, pMaxMW: p.pMaxMW, qMaxMvar: p.ratedMVA, eta: p.eta }),
  view: [-1, 0.55, 0.8],
  statusLamp: (p) => [-0.53, 2.25, p.depth / 2 - 0.2],
  nameplate: () => ({ position: [-0.515, 2.25, 0], rotationY: -Math.PI / 2, size: [0.6, 0.12] }),
  summary: (s) => `${fmt(s.P, 2)} MW`,
  live: (s, p) => [
    ["AC active power P", fmt(s.P, 3) + " MW"],
    ["AC reactive power Q", fmt(s.Q, 3) + " Mvar"],
    ["AC current", fmt(Math.hypot(s.P, s.Q) * 1e6 / (SQRT3 * p.acVoltage), 0) + " A"],
    ["DC power", fmt(s.Pdc, 3) + " MW"],
    ["Losses", fmt(s.loss, 1) + " kW"],
    ["Limits (discharge / charge)", fmt(s.limD, 2) + " / " + fmt(s.limC, 2) + " MW"],
    ["State", !s.energized ? "No grid voltage" : s.limited ? "Limited by battery" : s.running ? "Running" : "Standby"]
  ],
  rated: (p) => [
    ["Rating", fmt(p.pMaxMW, 2) + " MW / " + fmt(p.ratedMVA, 2) + " MVA"],
    ["AC side", fmtVoltage(p.acVoltage) + ", 3 phase"],
    ["DC window", Math.round(p.dcMin) + "\u2013" + Math.round(p.dcMax) + " V"],
    ["Efficiency", fmt(p.eta * 100, 1) + " %"]
  ],
  parts: (p) => partsOf12(p),
  build: {
    high(ctx, p) {
      cabinet(ctx, p, true);
    },
    medium(ctx, p) {
      cabinet(ctx, p, false);
    },
    low(ctx, p) {
      ctx.pad(1.5, p.depth + 0.4, 0.16);
      ctx.box(1, 2.2, p.depth, "lowGrey", 0, 1.28, 0);
      ctx.box(1.06, 0.08, p.depth + 0.06, "lowDark", 0, 2.42, 0);
    }
  }
});
function cabinet(ctx, p, high) {
  const D = p.depth;
  ctx.pad(1.5, D + 0.4, 0.16);
  ctx.rbox(1, 2.2, D, "cabinet", 0, 1.28, 0);
  ctx.rbox(1.08, 0.06, D + 0.08, "dark", 0, 2.41, 0, { r: 0.02 });
  ctx.rbox(1, 0.12, D, "dark", 0, 0.22, 0, { r: 0.01 });
  const n = Math.max(2, Math.round(D / 0.6));
  cabinetDoors(ctx, { fx: -0.5, dir: -1, y: 1.3, h: 2, z0: -D / 2 + 0.02, z1: D / 2 - 0.02, n });
  ctx.plate([`PCS ${fmt(p.pMaxMW, 1)} MW`], 0.6, 0.12, -0.535, 2.25, 0, -Math.PI / 2, { bg: "#1d2329", fg: "#fff", center: true, border: false });
  for (let k2 = 0; k2 < Math.max(1, n - 1); k2++) {
    const z = -D / 2 + (k2 + 1) * D / n;
    ctx.box(0.01, 0.5, 0.4, "vent", 0.505, 1.9, z, { uv: [1, 3] });
  }
  ctx.rbox(0.1, 0.36, 0.5, "dark", -0.55, 0.45, 0, { r: 0.015 });
  ctx.rbox(0.1, 0.36, 0.5, "dark", 0.55, 0.45, 0, { r: 0.015 });
  if (high) {
    ctx.rbox(0.03, 0.28, 0.36, "dark", -0.54, 1.55, -D / 2 + D / n / 2, { r: 0.01 });
    ctx.box(0.01, 0.2, 0.28, "screen", -0.556, 1.55, -D / 2 + D / n / 2);
    ctx.sign(-0.536, 1.95, D / 2 - D / n / 2, -Math.PI / 2, 0.14);
    for (let k2 = 0; k2 < Math.max(1, Math.round(D / 1.2)); k2++) {
      const z = -D / 2 + (k2 + 0.5) * (D / Math.max(1, Math.round(D / 1.2)));
      ctx.cyl(0.22, 0.22, 0.12, "dark", 0.1, 2.5, z, { seg: 20 });
      ctx.cyl(0.18, 0.18, 0.01, "vent", 0.1, 2.565, z, { seg: 20 });
    }
    for (const [x, z, m] of [[-0.62, 0.12, "cableDC"], [-0.62, -0.12, "black"], [0.62, -0.15, "black"], [0.62, 0, "black"], [0.62, 0.15, "black"]]) ctx.cyl(0.045, 0.045, 0.06, m, x, 0.45, z, { rz: Math.PI / 2, seg: 12 });
  }
}
var SECTIONS = [["dc-switch", 0.15], ["dc-link", 0.17], ["igbt", 0.28], ["lcl-filter", 0.24], ["ac-breaker", 0.16]];
function sections(p) {
  const out = {};
  let z = -p.depth / 2;
  for (const [id, f] of SECTIONS) {
    const l = f * p.depth;
    out[id] = { z: z + l / 2, w: Math.max(0.12, l - 0.06) };
    z += l;
  }
  return out;
}
var vdcOf = (s) => (s.storages && s.storages[0] && s.storages[0].state ? s.storages[0].state.Vdc : 0) || 0;
var iac = (s, p) => Math.hypot(s.P || 0, s.Q || 0) * 1e6 / (SQRT3 * p.acVoltage);
var idc = (s) => vdcOf(s) > 1 ? Math.abs(s.Pdc || 0) * 1e6 / vdcOf(s) : 0;
function pcsRatings(p) {
  const Idc = p.pMaxMW * 1e6 / p.dcMin;
  const Iac = p.ratedMVA * 1e6 / (SQRT3 * p.acVoltage);
  const Zb = p.acVoltage * p.acVoltage / (p.ratedMVA * 1e6);
  const w = 2 * Math.PI * 50;
  const L1 = 0.08 * Zb / w;
  const L2 = 0.04 * Zb / w;
  const Cf = 0.05 / (Zb * w);
  const Cdc = 5e-3 * p.pMaxMW;
  const ipk = Iac * Math.SQRT2 * 1.2;
  const par = Math.max(1, Math.ceil(ipk / 3600));
  const modA = stdAmps(ipk / par);
  const lossKW = p.pMaxMW * 1e3 * (1 - p.eta);
  return {
    Idc,
    Iac,
    L1,
    L2,
    Cf,
    Cdc,
    lossKW,
    swA: stdAmps(Idc * 1.1),
    fuseA: stdAmps(Idc * 1.25),
    acbA: stdAmps(Iac * 1.1),
    vces: p.dcMax <= 900 ? 1200 : p.dcMax <= 1200 ? 1700 : 2300,
    modA,
    par,
    fres: 1 / (2 * Math.PI * Math.sqrt(L1 * L2 / (L1 + L2) * Cf)),
    airflow: lossKW * 1e3 / (1.2 * 1005 * 15) * 3600,
    fans: Math.max(2, Math.round(p.depth / 0.8))
  };
}
function partsOf12(p) {
  const S = sections(p);
  const y = 0.32;
  const x = 0.02;
  const Sn = p.ratedMVA;
  const R = pcsRatings(p);
  const load = (s) => Math.min(1.2, Math.hypot(s.P || 0, s.Q || 0) / Sn);
  const ws = S["dc-switch"].w;
  const wc = Math.min(0.5, ws);
  return [
    {
      id: "dc-switch",
      name: "DC switch and fuses",
      group: "protection",
      path: 1,
      description: "Fused DC switch-disconnector at the battery input. The fuses clear a short circuit; the switch isolates the PCS from the battery for maintenance.",
      at: [x, y, S["dc-switch"].z],
      rot: -90,
      size: [ws, 1, 0.5],
      build: (ctx) => dcSwitch(ctx, ws, 1, 0.5, { plate: [`DC ${Math.round(p.dcMax)} V`, `${R.swA} A`] }),
      live: (s) => [
        ["DC voltage", fmt(vdcOf(s), 0) + " V"],
        ["DC current", fmt(idc(s), 0) + " A"],
        ["Fuse loading", fmt(idc(s) / R.fuseA * 100, 0) + " % of " + R.fuseA + " A"],
        ["Switch", s.energized === false ? "open" : "closed"]
      ],
      specs: () => [
        ["Rated voltage", `DC ${Math.round(p.dcMax)} V`],
        ["Rated current", `${R.swA} A`],
        ["Fuses", `2 \xD7 ${R.fuseA} A (DC+ and DC\u2212), class aR`],
        ["Short-circuit rating", "50 kA with the fuses"],
        ["Highest battery current", fmt(R.Idc, 0) + " A at " + Math.round(p.dcMin) + " V"]
      ]
    },
    {
      id: "dc-link",
      name: "DC-link capacitors",
      group: "conversion",
      path: 2,
      description: "Film capacitors that hold the DC voltage steady while the IGBTs switch thousands of times per second. They supply the fast current pulses the battery cables cannot.",
      at: [x, y, S["dc-link"].z],
      rot: -90,
      size: [S["dc-link"].w, 0.75, 0.6],
      build: (ctx) => capacitorBank(ctx, S["dc-link"].w, 0.75, 0.6, 3, { plate: [`${fmt(R.Cdc * 1e3, 1)} mF`, `DC ${Math.round(p.dcMax * 1.1)} V`] }),
      live: (s) => [
        ["DC-link voltage", fmt(vdcOf(s), 0) + " V"],
        ["Energy stored now", fmt(0.5 * R.Cdc * vdcOf(s) * vdcOf(s) / 1e3, 1) + " kJ"],
        ["Voltage ripple (model)", s.running ? fmt(0.4 + 0.5 * load(s), 1) + " %" : "0 %"],
        ["Ripple current (model)", fmt(0.3 * idc(s), 0) + " A"],
        ["DC power through", fmt(s.Pdc || 0, 3) + " MW"]
      ],
      specs: () => [
        ["Capacitance (model)", fmt(R.Cdc * 1e3, 1) + " mF (about 5 mF per MW)"],
        ["Rated voltage", `DC ${Math.round(p.dcMax * 1.1)} V`],
        ["Capacitors", "6 metallised-film cans in parallel"],
        ["Energy at the highest DC voltage", fmt(0.5 * R.Cdc * p.dcMax * p.dcMax / 1e3, 1) + " kJ"],
        ["Life (model)", "100 000 h at 70 \xB0C"]
      ]
    },
    {
      id: "igbt",
      name: "IGBT power modules",
      group: "conversion",
      path: 3,
      description: "Three phase legs of IGBT switches on a heat sink. Switching on and off with pulse-width modulation, they turn DC into three-phase AC (discharge) or AC into DC (charge). Most PCS losses are here.",
      at: [x, y, S.igbt.z],
      rot: -90,
      size: [S.igbt.w, 1.5, 0.7],
      labels: ["IGBT stack"],
      build: (ctx) => igbtStack(ctx, S.igbt.w, 1.5, 0.7, 3),
      live: (s, q) => {
        const k2 = load(s);
        return [
          ["Phase current (peak)", fmt(iac(s, q) * Math.SQRT2, 0) + " A"],
          ["Switching frequency (model)", "3 kHz"],
          ["Losses in the modules (model)", fmt((s.loss || 0) * 0.7, 1) + " kW"],
          ["Junction temperature (model)", fmt(45 + 65 * k2 * k2, 0) + " \xB0C (limit 150 \xB0C)"],
          ["Heat sink temperature (model)", fmt(35 + 30 * k2 * k2, 0) + " \xB0C"],
          ["Mode", !s.running ? "Not switching" : (s.P || 0) >= 0 ? "Inverter (DC \u2192 AC)" : "Rectifier (AC \u2192 DC)"]
        ];
      },
      specs: () => [
        ["Topology", "2-level, 3 phase legs (6 switches)"],
        ["IGBT modules", `${6 * R.par} \xD7 ${R.vces} V / ${R.modA} A`],
        ["Rated AC current", fmt(R.Iac, 0) + " A rms"],
        ["Switching frequency", "3 kHz (PWM)"],
        ["Cooling", "forced air through aluminium heat sinks"]
      ]
    },
    {
      id: "lcl-filter",
      name: "LCL filter",
      group: "conversion",
      path: 4,
      description: "Reactors and capacitors that smooth the switched voltage into a clean sine wave, so the current to the grid has few harmonics.",
      at: [x, y, S["lcl-filter"].z],
      rot: -90,
      size: [S["lcl-filter"].w, 0.9, 0.45],
      build: (ctx) => reactor3(ctx, S["lcl-filter"].w, 0.9, 0.45, { caps: true }),
      live: (s, q) => {
        const k2 = load(s);
        return [
          ["AC current", fmt(iac(s, q), 0) + " A"],
          ["Current distortion THD (model)", s.running ? fmt(1.2 + 1.5 * (1 - Math.min(1, k2)), 1) + " %" : "\u2014"],
          ["Capacitor current", fmt(s.energized === false ? 0 : q.acVoltage / SQRT3 * 2 * Math.PI * 50 * R.Cf, 0) + " A"],
          ["Reactor temperature (model)", fmt(40 + 60 * k2 * k2, 0) + " \xB0C"],
          ["Losses (model)", fmt((s.loss || 0) * 0.15, 1) + " kW"]
        ];
      },
      specs: () => [
        ["Inverter-side reactor (model)", fmt(R.L1 * 1e6, 0) + " \xB5H (0.08 pu)"],
        ["Filter capacitors (model)", fmt(R.Cf * 1e6, 0) + " \xB5F per phase (0.05 pu)"],
        ["Resonance (model)", fmt(R.fres, 0) + " Hz, damped"],
        ["Rated current", fmt(R.Iac, 0) + " A"],
        ["Insulation class", "H (180 \xB0C)"]
      ]
    },
    {
      id: "ac-breaker",
      name: "AC circuit breaker",
      group: "protection",
      path: 5,
      breaker: "ac",
      description: "Connects the PCS to the step-up transformer and trips on overcurrent or a fault inside the PCS.",
      at: [x, 0.95, S["ac-breaker"].z],
      rot: -90,
      size: [S["ac-breaker"].w, 0.8, 0.5],
      build: (ctx) => airBreaker(ctx, S["ac-breaker"].w, 0.8, 0.5, { plate: [`ACB ${Math.round(p.acVoltage)} V`, `${R.acbA} A  65 kA`] }),
      live: (s, q) => [
        ["State", s.energized === false ? "open (no grid voltage)" : "closed"],
        ["AC current", fmt(iac(s, q), 0) + " A"],
        ["Loading", fmt(iac(s, q) / R.acbA * 100, 0) + " % of " + R.acbA + " A"],
        ["Trip unit", iac(s, q) > R.acbA ? "long-time pick-up" : "healthy, no pick-up"]
      ],
      specs: () => [
        ["Rated voltage", fmtVoltage(p.acVoltage) + " AC"],
        ["Rated current", R.acbA + " A (withdrawable air breaker)"],
        ["Breaking capacity", "65 kA"],
        ["Trip unit", "electronic L-S-I (long, short, instantaneous)"],
        ["Settings (model)", "Ir = " + fmt(R.Iac * 1.05, 0) + " A, Isd = " + fmt(R.Iac * 4, 0) + " A"]
      ]
    },
    {
      id: "controller",
      name: "PCS controller",
      group: "control",
      description: "Control boards with a signal processor: they follow the P and Q set-points from the EMS, respect the BMS limits, run the PWM, and watch voltages, currents and temperatures.",
      at: [x, 1.45, S["dc-switch"].z],
      rot: -90,
      size: [wc, 0.75, 0.35],
      build: (ctx) => electronicsCabinet(ctx, wc, 0.75, 0.35, { rows: 3, names: ["Power supply and I/O board", "Control board (DSP + FPGA)", "Communication (EMS, BMS)"] }),
      live: (s, q, inst, station) => [
        ["P set-point", fmt(s.Pcmd || 0, 3) + " MW"],
        ["Q set-point", fmt(s.Qcmd || 0, 3) + " Mvar"],
        ["Limits (discharge / charge)", fmt(s.limD || 0, 2) + " / " + fmt(s.limC || 0, 2) + " MW"],
        ["Grid frequency (PLL)", station ? fmt(station.sim.f, 3) + " Hz" : "\u2014"],
        ["State", !s.energized ? "No grid voltage" : s.limited ? "Limited by battery" : s.running ? "Running" : "Standby"]
      ],
      specs: () => [
        ["Processor", "DSP + FPGA"],
        ["Current loop", "100 \xB5s cycle"],
        ["Grid functions", "P / Q control, frequency droop, ride-through (LVRT / HVRT)"],
        ["Interfaces", "Modbus TCP / IEC 61850 to the EMS, CAN to the BMS"]
      ]
    },
    {
      id: "cooling",
      name: "Cooling fans",
      group: "cooling",
      description: "Fans pull air through the heat sinks and push the heat out of the roof. Their speed follows the losses.",
      at: [x, 2.12, 0],
      rot: -90,
      size: [p.depth * 0.8, 0.2, 0.6],
      build: (ctx) => fanUnit(ctx, p.depth * 0.8, 0.2, 0.6, R.fans),
      live: (s) => {
        const sp = s.running ? 30 + 70 * Math.min(1, load(s)) : 0;
        return [
          ["Fan speed (model)", fmt(sp, 0) + " %"],
          ["Air flow (model)", fmt(R.airflow * sp / 100, 0) + " m\xB3/h"],
          ["Heat removed", fmt(s.loss || 0, 1) + " kW"],
          ["Air outlet temperature (model)", fmt(30 + 15 * Math.min(1, load(s)), 0) + " \xB0C"]
        ];
      },
      specs: () => [
        ["Fans", `${R.fans} \xD7 axial, EC motors`],
        ["Air flow at full speed (model)", fmt(R.airflow, 0) + " m\xB3/h"],
        ["Heat at rated power", fmt(R.lossKW, 1) + " kW"],
        ["Control", "speed follows the heat-sink temperature"]
      ]
    }
  ];
}

// src/equipment/storage/mv-skid.js
var LV = 690;
var mv_skid_default = defineEquipment({
  type: "mv-skid",
  name: "MV power station (PCS + transformer + RMU)",
  category: "conversion",
  role: "converter",
  description: "PCS, step-up transformer and ring main unit on one skid. Battery DC goes in, medium-voltage AC comes out. Skids can be chained on one MV feeder through the RMU (mvIn \u2192 mvOut).",
  params: {
    pcsCount: { default: 2, min: 1, max: 4, integer: true, label: "PCS units" },
    pcsMW: { default: 2.5, min: 0.5, max: 5, unit: "MW", label: "Power per PCS" },
    mvVoltage: { default: 35e3, min: 6e3, max: 40500, unit: "V", label: "MV voltage" },
    dcMin: { default: 1e3, min: 300, max: 1500, unit: "V", label: "Lowest DC voltage" },
    dcMax: { default: 1500, min: 500, max: 2e3, unit: "V", label: "Highest DC voltage" },
    eta: { default: 0.978, min: 0.9, max: 0.995, label: "Efficiency PCS + transformer" },
    rmuCurrent: { default: 630, min: 200, max: 1250, unit: "A", label: "RMU rated current" }
  },
  derive: (p) => {
    const pMax = p.pcsCount * p.pcsMW;
    const s = Math.max(0.6, Math.min(1.3, Math.cbrt(pMax * 1.1 / 5.5)));
    const tx = 2.3 * s;
    return { pMaxMW: pMax, ratedMVA: pMax * 1.1, s, txLen: tx, length: p.pcsCount * 1.25 + tx + 1.3 + 0.4 };
  },
  size: (p) => [p.length + 0.3, 3.4, 3],
  ports: (p) => {
    const out = [];
    for (let i = 0; i < p.pcsCount; i++) {
      out.push({ id: "dc" + (i + 1), kind: "dc", label: `DC input ${i + 1}`, voltage: (p.dcMin + p.dcMax) / 2, range: [p.dcMin, p.dcMax], ratedPowerMW: p.pcsMW, ratedCurrent: p.pcsMW * 1e6 / p.dcMin, position: [pcsX(p, i), 0.4, -1.35], normal: [0, 0, -1] });
    }
    const x = p.length / 2 - 0.35;
    out.push({ id: "mvIn", kind: "ac", label: "RMU incoming (from the next skid)", voltage: p.mvVoltage, ratedCurrent: p.rmuCurrent, position: [x, 0.35, 0.5], normal: [1, 0, 0], optional: true });
    out.push({ id: "mvOut", kind: "ac", label: "RMU outgoing (to the switchgear)", voltage: p.mvVoltage, ratedCurrent: p.rmuCurrent, position: [x, 0.35, -0.5], normal: [1, 0, 0] });
    out.push({ id: "data", kind: "data", label: "Control (EMS)", position: [pcsX(p, 0), 2.2, 0.63], normal: [0, 0, 1] });
    return out;
  },
  breakers: () => ["mvOut", "mvIn"],
  electrical: (p) => ({ ratedMVA: p.ratedMVA, pMaxMW: p.pMaxMW, qMaxMvar: p.ratedMVA, eta: p.eta }),
  view: [0.45, 0.55, -1],
  statusLamp: (p) => [p.length / 2 - 0.7, 2.25, -0.62],
  nameplate: (p) => ({ position: [pcsX(p, 0), 2.38, -0.62], rotationY: Math.PI, size: [0.8, 0.13] }),
  summary: (s) => `${fmt(s.P, 2)} MW`,
  live: (s, p) => [
    ["MV active power P", fmt(s.P, 3) + " MW"],
    ["MV reactive power Q", fmt(s.Q, 3) + " Mvar"],
    ["DC power", fmt(s.Pdc, 3) + " MW"],
    ["Losses (PCS + transformer)", fmt(s.loss, 1) + " kW"],
    ["Limits (discharge / charge)", fmt(s.limD, 2) + " / " + fmt(s.limC, 2) + " MW"],
    ["State", !s.energized ? "No grid voltage" : s.limited ? "Limited by battery" : s.running ? "Running" : "Standby"]
  ],
  rated: (p) => [["Rating", `${p.pcsCount} \xD7 ${fmt(p.pcsMW, 2)} MW = ${fmt(p.pMaxMW, 2)} MW`], ["MV side", fmtVoltage(p.mvVoltage)], ["DC window", `${p.dcMin}\u2013${p.dcMax} V`]],
  parts: (p) => partsOf13(p),
  build: {
    high(ctx, p) {
      draw9(ctx, p, true);
    },
    medium(ctx, p) {
      draw9(ctx, p, false);
    },
    low(ctx, p) {
      ctx.box(p.length, 0.3, 2.6, "lowDark", 0, 0.15, 0);
      const pcsLen = p.pcsCount * 1.25;
      ctx.box(pcsLen, 2.2, 1.2, "lowGrey", -p.length / 2 + 0.2 + pcsLen / 2, 1.4, -0);
      ctx.box(1.4 * p.s, 1.7 * p.s, 2 * p.s, "lowTank", txX(p), 0.3 + 0.85 * p.s, 0);
      ctx.box(1.1, 1.9, 1.4, "lowGrey", p.length / 2 - 0.75, 1.25, 0);
    }
  }
});
function pcsX(p, i) {
  return -p.length / 2 + 0.2 + 1.25 * (i + 0.5);
}
function txX(p) {
  return -p.length / 2 + 0.2 + p.pcsCount * 1.25 + p.txLen / 2;
}
function draw9(ctx, p, high) {
  const L = p.length;
  ctx.rbox(L, 0.3, 2.7, "darkSteel", 0, 0.15, 0, { r: 0.02 });
  if (high) for (const z of [-1.3, 1.3]) for (let k2 = 0; k2 < 6; k2++) ctx.box(0.12, 0.08, 0.1, "yellow", -L / 2 + 0.3 + k2 * (L - 0.6) / 5, 0.32, z);
  const pcsLen = p.pcsCount * 1.25;
  const x0 = -L / 2 + 0.2;
  ctx.rbox(pcsLen, 2.2, 1.2, "cabinet", x0 + pcsLen / 2, 1.4, 0, { r: 0.03 });
  ctx.rbox(pcsLen + 0.06, 0.06, 1.28, "dark", x0 + pcsLen / 2, 2.53, 0, { r: 0.02 });
  for (let i = 0; i < p.pcsCount; i++) {
    const x = pcsX(p, i);
    for (const dx of [-0.3, 0.3]) {
      ctx.rbox(0.58, 2, 0.03, "cabinetDoor", x + dx, 1.42, -0.615, { r: 8e-3 });
      ctx.box(0.36, 0.34, 6e-3, "vent", x + dx, 1.42 + 0.6, -0.633, { uv: [1, 3] });
      ctx.box(0.36, 0.34, 6e-3, "vent", x + dx, 1.42 - 0.62, -0.633, { uv: [1, 3] });
      if (high) ctx.handle(x + dx * 0.25, 1.42, -0.63, { ry: Math.PI });
    }
    ctx.plate([`PCS ${i + 1}  ${fmt(p.pcsMW, 1)} MW`], 0.7, 0.11, x, 2.3, -0.63, Math.PI, { bg: "#1d2329", fg: "#fff", center: true, border: false });
    ctx.rbox(0.5, 0.3, 0.12, "dark", x, 0.45, -1.3 + 0.06, { r: 0.015 });
    ctx.box(0.08, 0.08, 0.7, "cableDC", x, 0.4, -0.95);
  }
  const tg = ctx.group(txX(p), 0.3, 0);
  const s = p.s;
  ctx.within(tg, () => transformerBody(ctx, { s, hvKV: p.mvVoltage / 1e3, lvGroups: [-0.35 * s, 0.35 * s], hvZ: [-0.45 * s, 0, 0.45 * s], padY: 0, depthK: 0.75 }));
  if (!high) ctx.box(0.02, 0.4, 0.6, "dark", txX(p) - 0.71 * s, 1.3, 0);
  const rx = L / 2 - 0.75;
  ctx.rbox(1.1, 1.9, 1.4, "cabinet", rx, 1.25, 0, { r: 0.02 });
  for (let k2 = 0; k2 < 3; k2++) {
    const z = -0.45 + k2 * 0.45;
    ctx.rbox(0.03, 1.2, 0.4, "cabinetDoor", rx + 0.56, 1.1, z, { r: 8e-3 });
    ctx.box(0.01, 0.12, 0.2, k2 === 1 ? "screen" : "screenGreen", rx + 0.575, 1.85, z);
  }
  ctx.plate(["RMU  " + fmtVoltage(p.mvVoltage)], 0.5, 0.1, rx + 0.575, 2.08, 0, Math.PI / 2, { bg: "#1d2329", fg: "#fff", center: true, border: false });
  if (high) {
    ctx.sign(rx + 0.575, 0.55, 0.45, Math.PI / 2, 0.14);
    ctx.handle(rx + 0.58, 1.1, -0.3, { ry: Math.PI / 2 });
    ctx.box(0.5, 0.25, 0.35, "cabinet", x0 + pcsLen + 0.2, 2.25, 0);
  }
}
function skidRatings(p) {
  const pcs = pcsRatings({ pMaxMW: p.pcsMW, ratedMVA: p.pcsMW * 1.1, acVoltage: LV, dcMin: p.dcMin, dcMax: p.dcMax, eta: 1 - (1 - p.eta) * 0.6, depth: 0.9 });
  const umMV = umOf(p.mvVoltage);
  return {
    pcs,
    Imv: p.ratedMVA * 1e6 / (SQRT3 * p.mvVoltage),
    Ilv: p.pcsMW * 1.1 * 1e6 / (SQRT3 * LV),
    umMV,
    bil: bilOf(umMV),
    fuseA: stdAmps(p.ratedMVA * 1e6 / (SQRT3 * p.mvVoltage) * 2),
    kA: p.mvVoltage > 24e3 ? 25 : 20,
    oilT: 0.9 * Math.pow(p.ratedMVA, 0.75) + 0.3
  };
}
function partsOf13(p) {
  const s = p.s;
  const rx = p.length / 2 - 0.75;
  const pitch = 0.45 * s;
  const R = skidRatings(p);
  const ukPct = p.ratedMVA > 4 ? 8 : 7;
  return [
    {
      id: "pcs",
      name: "PCS unit",
      group: "conversion",
      path: 1,
      description: `One of ${p.pcsCount} PCS units (${fmt(p.pcsMW, 2)} MW): DC-link capacitors, IGBT stack and AC filter. Each takes one battery container and feeds one LV winding of the transformer.`,
      at: Array.from({ length: p.pcsCount }, (_, i) => [pcsX(p, i), 0.32, 0.05]),
      rot: 180,
      labels: Array.from({ length: p.pcsCount }, (_, i) => `PCS ${i + 1}`),
      size: [1.1, 2.05, 0.9],
      build(ctx) {
        ctx.quiet(() => {
          ctx.within(ctx.group(0, 0, 0.2), () => capacitorBank(ctx, 0.9, 0.35, 0.35, 3));
          ctx.within(ctx.group(0, 0.4, 0), () => igbtStack(ctx, 1, 1, 0.7, 3));
          ctx.within(ctx.group(0, 1.45, 0), () => reactor3(ctx, 0.9, 0.6, 0.4, { caps: false }));
        });
        if (!ctx.low) {
          ctx.box(0.04, 0.32, 0.015, "red", -0.5, 0.18, -0.3);
          ctx.box(0.04, 0.32, 0.015, "dark", -0.44, 0.18, -0.3);
          ctx.box(0.02, 0.34, 0.26, "pcb", 0.52, 1, 0.05);
          for (let k2 = 0; k2 < 6; k2++) ctx.box(4e-3, 4e-3, 0.2, "fiber", 0.51, 0.88 + k2 * 0.04, 0.05);
          for (let k2 = 0; k2 < 3; k2++) ctx.box(0.04, 0.12, 0.01, ["phaseA", "phaseB", "phaseC"][k2], -0.25 + k2 * 0.25, 2, -0.2);
        }
        ctx.mark("DC-link capacitors", 0, 0.2, 0.38);
        ctx.mark("IGBT stack (3 phase legs)", 0, 0.9, 0.36);
        ctx.mark("Liquid-cooled heat sink", -0.3, 0.6, 0.36);
        ctx.mark("AC filter reactor (LCL)", 0, 1.75, 0.21);
        ctx.mark("DC input (+ / \u2212)", -0.47, 0.25, -0.31);
        ctx.mark("Control board (DSP, gate drivers)", 0.53, 1.1, 0.05);
        ctx.mark("AC output to the LV winding", 0, 2, -0.21);
      },
      live: (st, q, inst, station, i) => {
        const dc = st.ports?.["dc" + ((i ?? 0) + 1)];
        const pac = (st.P || 0) / q.pcsCount;
        const Iac = Math.hypot(pac, (st.Q || 0) / q.pcsCount) * 1e6 / (SQRT3 * LV);
        return [
          ["AC power (share)", fmt(pac, 3) + " MW"],
          ["DC power (share)", fmt((st.Pdc || 0) / q.pcsCount, 3) + " MW"],
          ["DC voltage", dc ? fmt(dc.V, 0) + " V" : `${q.dcMin}\u2013${q.dcMax} V window`],
          ["DC current", dc ? fmt(Math.abs(dc.I), 0) + " A" : "\u2013"],
          ["AC current (690 V side)", fmt(Iac, 0) + " A (" + fmt(Iac / R.Ilv * 100, 0) + " %)"],
          ["Losses (share)", fmt((st.loss || 0) / q.pcsCount, 1) + " kW"],
          ["State", !st.energized ? "No grid voltage" : st.running ? "Running" : "Standby"]
        ];
      },
      specs: () => [
        ["Rated power", `${fmt(p.pcsMW, 2)} MW / ${fmt(p.pcsMW * 1.1, 2)} MVA`],
        ["DC window", `${p.dcMin}\u2013${p.dcMax} V, max ${fmt(R.pcs.Idc, 0)} A`],
        ["AC side", `${LV} V, ${fmt(R.Ilv, 0)} A, 50 Hz`],
        ["IGBT modules", `${R.pcs.vces} V / ${R.pcs.modA} A` + (R.pcs.par > 1 ? `, ${R.pcs.par} in parallel` : "")],
        ["DC-link capacitance", fmt(R.pcs.Cdc * 1e3, 1) + " mF (film)"],
        ["Filter", `LCL, resonance ${fmt(R.pcs.fres, 0)} Hz`]
      ]
    },
    {
      id: "transformer",
      name: "Transformer core and windings",
      group: "magnetic",
      path: 2,
      description: `The active part of the skid transformer: a three-limb core with the LV windings (one per PCS group) inside and the ${fmtVoltage(p.mvVoltage)} winding outside, in an oil tank.`,
      at: [txX(p), 0.36, 0],
      size: [0.5 * s, 1.3 * s, 1.3 * s],
      build(ctx) {
        ctx.quiet(() => {
          core3(ctx, 0.18 * s, 1.3 * s, pitch);
          for (const z of [-pitch, 0, pitch]) {
            ctx.within(ctx.group(0, 0.2 * s, z), () => winding(ctx, 0.11 * s, 0.15 * s, 0.9 * s, "winding"));
            ctx.within(ctx.group(0, 0.17 * s, z), () => winding(ctx, 0.165 * s, 0.21 * s, 0.96 * s, "copper", { taps: 5 }));
          }
        });
        if (!ctx.low) {
          for (const z of [-pitch, 0, pitch]) ctx.lathe([[0.155 * s, 0], [0.162 * s, 0], [0.162 * s, 6e-3], [0.155 * s, 6e-3], [0.155 * s, 0]], "pressboard", 0, 0.2 * s + 0.45 * s, z, { seg: 28 });
        }
        ctx.mark("Three-limb core", 0.09 * s, 1.24 * s, 0);
        ctx.mark(`MV winding (${fmtVoltage(p.mvVoltage)}, outer)`, 0.21 * s, 0.9 * s, -pitch);
        ctx.mark(`LV winding (${LV} V, split, inner)`, 0, 1.12 * s, pitch);
        ctx.mark("Barrier between the two LV halves", 0.162 * s, 0.65 * s, 0);
        ctx.mark("Tap leads (off-circuit tap changer)", 0.24 * s, 0.6 * s, pitch);
      },
      live: (st, q) => {
        const S = Math.hypot(st.P || 0, st.Q || 0);
        const k2 = S / q.ratedMVA;
        return [
          ["Load", fmt(S, 2) + " MVA (" + fmt(k2 * 100, 0) + " %)"],
          ["MV current", fmt(S * 1e6 / (SQRT3 * q.mvVoltage), 1) + " A"],
          ["LV current (total)", fmt(S * 1e6 / (SQRT3 * LV), 0) + " A"],
          ["Copper losses (model)", fmt(k2 * k2 * q.ratedMVA * 9, 1) + " kW"],
          ["Voltage drop (model)", fmt(drop(st.P || 0, st.Q || 0, q.ratedMVA, ukPct), 2) + " %"]
        ];
      },
      specs: () => [
        ["Rating", `${fmt(p.ratedMVA, 2)} MVA, ONAN`],
        ["Voltages", `${fmtVoltage(p.mvVoltage)} \xB12 \xD7 2.5 % / ${LV} V` + (p.pcsCount > 1 ? " \u2013 " + LV + " V" : "")],
        ["Vector group", p.pcsCount > 1 ? "Dy11y11 (split LV)" : "Dyn11"],
        ["Short-circuit impedance", "uk " + ukPct + " %"],
        ["Rated currents", `${fmt(R.Imv, 1)} A MV / ${fmt(R.Ilv, 0)} A per LV winding`],
        ["Oil", "about " + fmt(R.oilT, 1) + " t mineral or ester oil"]
      ]
    },
    {
      id: "rmu",
      name: "Ring main unit (RMU)",
      group: "switching",
      path: 3,
      breaker: "mvOut",
      description: "Gas-insulated MV switchgear of the skid: two load-break switches for the incoming and outgoing feeder cables (daisy chain) and a circuit breaker that protects the transformer.",
      at: [rx, 0.32, 0],
      rot: 90,
      size: [1.2, 1.7, 0.9],
      build: (ctx) => rmu(ctx, p),
      live: (st, q, e, station) => {
        const io = st.ports?.mvOut;
        const ii = st.ports?.mvIn;
        const c = (port) => station ? station.sim.isBreakerClosed(e.id, port) ? "closed" : "OPEN" : "closed";
        const S = Math.hypot(st.P || 0, st.Q || 0);
        return [
          ["Outgoing switch (to switchgear)", c("mvOut") + (io ? ` \xB7 ${fmt(Math.abs(io.I), 1)} A` : "")],
          ["Incoming switch (chain)", c("mvIn") + (ii ? ` \xB7 ${fmt(Math.abs(ii.I), 1)} A` : "")],
          ["Transformer breaker", st.energized === false ? "open" : "closed"],
          ["Transformer current", fmt(S * 1e6 / (SQRT3 * q.mvVoltage), 1) + " A"],
          ["SF6 pressure (model)", "1.4 bar abs, OK"],
          ["Voltage indicators (VPIS)", st.energized === false ? "off (no voltage)" : "lit on all phases"],
          ["Rated current", q.rmuCurrent + " A"]
        ];
      },
      specs: () => [
        ["Configuration", "CCV: 2 cable switches + 1 vacuum breaker"],
        ["Voltage", `${fmtVoltage(p.mvVoltage)} (Um ${fmt(R.umMV / 1e3, 1)} kV, BIL ${R.bil} kV)`],
        ["Rated current", `${p.rmuCurrent} A busbar and cable switches`],
        ["Short-time current", `${R.kA} kA for 3 s`],
        ["Insulation", "SF6 gas at 1.4 bar abs, sealed for life"],
        ["Transformer protection", `self-powered relay, CT ratio ${stdAmps(R.Imv * 1.2)}/1 A`]
      ]
    }
  ];
}
function drop(P, Q, Sr, uk, ur = 0.9) {
  const ux = Math.sqrt(uk * uk - ur * ur);
  const a = (P * ur + Q * ux) / Sr;
  const b = (P * ux - Q * ur) / Sr;
  return Math.abs(a + b * b / 200);
}
function rmu(ctx, p) {
  const W = 1.2;
  const fz = 0.3;
  ctx.rbox(W, 0.75, 0.5, "steel", 0, 1.05, -0.08, { r: 0.03 });
  ctx.rbox(W, 0.6, 0.06, "cabinetDoor", 0, 1.05, fz - 0.06, { r: 0.01 });
  if (ctx.low) ctx.rbox(W, 0.6, 0.6, "cabinet", 0, 0.3, 0, { r: 0.015 });
  else {
    ctx.box(W, 0.6, 0.02, "cabinet", 0, 0.3, -0.29);
    for (const sx of [-1, 1]) ctx.box(0.02, 0.6, 0.6, "cabinet", sx * (W / 2 - 0.01), 0.3, 0);
    ctx.box(W, 0.02, 0.6, "darkSteel", 0, 0.01, 0);
    ctx.box(W - 0.04, 0.03, 0.02, "cabinet", 0, 0.585, 0.29);
  }
  const xs = [-0.4, 0, 0.4];
  const names = ["Cable switch (incoming)", "Vacuum breaker (transformer)", "Cable switch (outgoing)"];
  xs.forEach((x, k2) => {
    ctx.box(0.012, 0.42, 6e-3, "dark", x, 1.05, fz - 0.027);
    ctx.box(0.1, 0.05, 0.01, k2 === 1 ? "red" : "screenGreen", x, 1.12, fz - 0.025);
    ctx.cyl(0.03, 0.03, 0.04, "black", x, 0.94, fz - 0.01, { rx: Math.PI / 2, seg: 12 });
    if (!ctx.low) {
      ctx.cyl(0.018, 0.018, 0.02, "black", x + 0.1, 0.94, fz - 0.015, { rx: Math.PI / 2, seg: 10 });
      ctx.row(3, 0.014, 0.014, 8e-3, "ledAmber", x - 0.03, 1.3, fz - 0.025, [0.03, 0, 0]);
      ctx.box(0.06, 0.012, 6e-3, "black", x, 1.33, fz - 0.026);
    }
    ctx.mark(names[k2], x, 1.12, fz - 0.02);
    if (!ctx.low) for (let j = 0; j < 3; j++) {
      const cx = x - 0.1 + j * 0.1;
      ctx.cyl(0.03, 0.035, 0.12, "epoxy", cx, 0.48, 0.12, { seg: 12 });
      ctx.box(0.06, 0.06, 0.1, "dark", cx, 0.4, 0.16);
      ctx.cyl(0.022, 0.022, 0.34, "cableAC", cx, 0.2, 0.16, { seg: 10 });
      if (ctx.high) ctx.cyl(0.012, 0.012, 0.03, "steel", cx, 0.4, 0.22, { rx: Math.PI / 2, seg: 8 });
    }
  });
  if (!ctx.low) {
    ctx.cyl(0.045, 0.045, 0.02, "dial", 0.5, 1.33, fz - 0.02, { rx: Math.PI / 2, seg: 20 });
    ctx.box(8e-3, 0.03, 4e-3, "red", 0.5, 1.34, fz - 8e-3);
    ctx.box(W - 0.1, 0.02, 0.03, "copper", 0, 0.08, 0.2);
    ctx.box(0.16, 0.1, 0.03, "dark", 0.12, 1.25, fz - 0.025);
    ctx.box(0.08, 0.03, 5e-3, "screen", 0.12, 1.27, fz - 8e-3);
    ctx.box(0.02, 0.25, 0.02, "cableAC", -0.55, 0.62, 0);
  }
  ctx.plate(["SF6  " + fmtVoltage(p.mvVoltage)], 0.26, 0.07, -0.42, 1.38, fz - 0.026, 0, { bg: "#e8e8e8", center: true, border: false });
  ctx.mark("SF6 gas tank (sealed for life)", 0.3, 1.38, -0.08);
  ctx.mark("Gas pressure gauge", 0.5, 1.33, fz - 5e-3);
  ctx.mark("Voltage presence indicators (VPIS)", -0.43, 1.3, fz - 0.015);
  ctx.mark("Self-powered protection relay", 0.12, 1.25, fz - 5e-3);
  ctx.mark("Earthing switch shaft", 0.1, 0.94, fz);
  ctx.mark("T-connector (screened, plug-in)", -0.4, 0.42, 0.2);
  ctx.mark("MV cable", 0, 0.15, 0.18);
  ctx.mark("Earth bar", 0.3, 0.08, 0.22);
}

// src/equipment/storage/dc-combiner.js
var dc_combiner_default = defineEquipment({
  type: "dc-combiner",
  name: "DC combiner cabinet",
  category: "switching",
  role: "bus",
  description: "Joins several battery DC outputs on one DC busbar, with a fuse and a switch-disconnector for each input, so that one PCS can use several battery containers.",
  params: {
    inputs: { default: 4, min: 2, max: 12, integer: true, label: "DC inputs" },
    voltage: { default: 1331, min: 200, max: 2e3, unit: "V", label: "Nominal DC voltage" },
    vMin: { default: 1e3, min: 100, max: 2e3, unit: "V", label: "Lowest DC voltage" },
    vMax: { default: 1500, min: 200, max: 2e3, unit: "V", label: "Highest DC voltage" },
    ratedCurrent: { default: 4e3, min: 100, max: 1e4, unit: "A", label: "Busbar rated current" }
  },
  derive: (p) => ({ width: Math.max(1.2, p.inputs * 0.35 + 0.4) }),
  size: (p) => [1.3, 2.3, p.width + 0.3],
  ports: (p) => {
    const out = [];
    for (let i = 0; i < p.inputs; i++) {
      out.push({ id: "in" + (i + 1), kind: "dc", label: "DC input " + (i + 1), voltage: p.voltage, range: [p.vMin, p.vMax], ratedCurrent: p.ratedCurrent / p.inputs * 1.25, position: [-0.45, 0.35, -p.width / 2 + 0.2 + (i + 0.5) * (p.width - 0.4) / p.inputs], normal: [-1, 0, 0], optional: true });
    }
    out.push({ id: "out", kind: "dc", label: "DC output to PCS", voltage: p.voltage, range: [p.vMin, p.vMax], ratedCurrent: p.ratedCurrent, position: [0.45, 0.35, 0], normal: [1, 0, 0] });
    return out;
  },
  breakers: (p) => Array.from({ length: p.inputs }, (_, i) => "in" + (i + 1)),
  view: [-1, 0.5, 0.7],
  statusLamp: (p) => [-0.42, 1.95, p.width / 2 - 0.15],
  summary: (s) => `${fmt(Math.abs(s.P), 2)} MW`,
  live: (s) => [["DC power (to PCS)", fmt(s.P, 3) + " MW"]],
  rated: (p) => [["Inputs", String(p.inputs)], ["Busbar", p.ratedCurrent + " A, " + p.vMin + "\u2013" + p.vMax + " V"]],
  parts: (p) => partsOf14(p),
  build: {
    medium(ctx, p) {
      const W = p.width;
      ctx.pad(1.3, W + 0.3, 0.16);
      ctx.rbox(0.8, 1.9, W, "cabinet", 0, 1.11, 0, { r: 0.02 });
      ctx.rbox(0.86, 0.05, W + 0.06, "dark", 0, 2.08, 0, { r: 0.01 });
      for (let i = 0; i < p.inputs; i++) {
        const z = -W / 2 + 0.2 + (i + 0.5) * (W - 0.4) / p.inputs;
        ctx.box(0.02, 0.22, 0.12, "dark", -0.41, 1.5, z);
        ctx.box(0.02, 0.06, 0.06, "red", -0.425, 1.5, z);
      }
      ctx.box(0.015, 0.5, W * 0.7, "vent", -0.405, 0.75, 0, { uv: [1, 3] });
      ctx.plate(["DC COMBINER  " + p.inputs + " \xD7 IN"], Math.min(0.8, W * 0.6), 0.1, -0.41, 1.9, 0, -Math.PI / 2, { bg: "#1d2329", fg: "#fff", center: true, border: false });
      ctx.sign(-0.41, 1.15, W / 2 - 0.18, -Math.PI / 2, 0.12);
    },
    low(ctx, p) {
      ctx.pad(1.3, p.width + 0.3, 0.16);
      ctx.box(0.8, 1.9, p.width, "lowGrey", 0, 1.11, 0);
    }
  }
});
function partsOf14(p) {
  const W = p.width;
  const zs = Array.from({ length: p.inputs }, (_, i) => -W / 2 + 0.2 + (i + 0.5) * (W - 0.4) / p.inputs);
  const fw = Math.min(0.3, (W - 0.4) / p.inputs - 0.04);
  const inA = p.ratedCurrent / p.inputs;
  const fuseA = stdAmps(inA * 1.25);
  const swA = stdAmps(p.ratedCurrent);
  const fuseV = p.vMax <= 1e3 ? 1e3 : p.vMax <= 1500 ? 1500 : 2e3;
  const barMM2 = Math.ceil(p.ratedCurrent / 1.6 / 100) * 100;
  const amps2 = (s) => zs.map((_, i) => Math.abs(s.ports?.["in" + (i + 1)]?.I || 0));
  const volts = (s) => s.ports?.out?.V || p.voltage;
  const plate = [`${swA} A  ${fuseV} V DC`, "DC-PV2 / DC-21B"];
  return [
    {
      id: "fuses",
      name: "Input fuses",
      group: "protection",
      path: 1,
      description: "A pair of DC fuses (+ and \u2212) for every battery input. A faulty container is cut off without stopping the others.",
      at: zs.map((z) => [0.05, 1.2, z]),
      rot: -90,
      labels: zs.map((_, i) => `Input ${i + 1}`),
      size: [fw, 0.4, 0.2],
      build: (ctx) => fuseRow(ctx, fw, 0.4, 0.2, 2),
      live: (s, q, e, st, i) => {
        const a = amps2(s)[i];
        return [
          ["Input current", fmt(a, 0) + " A"],
          ["Fuse load", fmt(a / fuseA * 100, 0) + " %"],
          ["Power from this input", fmt(a * volts(s) / 1e6, 3) + " MW"],
          ["Fuse loss (model, 2 fuses)", fmt(2 * 0.1 * fuseA * (a / fuseA) ** 2, 0) + " W"],
          ["Fuse rating", fuseA + " A"]
        ];
      },
      specs: () => [
        ["Fuse type", "gBat (battery protection) to IEC 60269-7"],
        ["Rating", `${fuseA} A, ${fuseV} V DC`],
        ["Breaking capacity", "50 kA DC, time constant up to 15 ms"],
        ["Per input", "one fuse in + and one in \u2212"],
        ["Indicator", "striker with micro-switch, alarm to the EMS"]
      ]
    },
    {
      id: "busbar",
      name: "DC busbar",
      group: "conductor",
      path: 2,
      description: "Positive and negative copper busbars that add up the currents of all inputs.",
      at: [0.15, 0.9, 0],
      size: [0.2, 0.2, W - 0.2],
      build(ctx) {
        ctx.box(0.05, 0.08, W - 0.2, "red", -0.05, 0.1, 0);
        ctx.box(0.05, 0.08, W - 0.2, "copper", 0.05, 0.1, 0);
        for (const z of [-(W - 0.4) / 2, 0, (W - 0.4) / 2]) ctx.box(0.2, 0.04, 0.05, "epoxy", 0, 0.03, z);
        if (!ctx.low) {
          for (const z of zs) {
            for (const x of [-0.05, 0.05]) ctx.box(0.03, 0.1, 0.03, "copper", x, 0.19, z);
            if (ctx.high) for (const x of [-0.05, 0.05]) ctx.cyl(8e-3, 8e-3, 0.06, "steel", x, 0.1, z + 0.02, { rz: Math.PI / 2, seg: 8 });
          }
          ctx.box(0.22, 4e-3, W - 0.2, "perspex", 0, 0.16, 0);
        }
        ctx.mark("Positive busbar (DC+)", -0.05, 0.14, zs[0] * 0.5);
        ctx.mark("Negative busbar (DC\u2212)", 0.05, 0.14, -zs[0] * 0.5);
        ctx.mark("Epoxy busbar support", 0, 0.03, (W - 0.4) / 2);
        ctx.mark("Tap-off link from an input fuse", -0.05, 0.22, zs[zs.length - 1]);
        ctx.mark("Clear protective cover", 0.1, 0.16, 0);
      },
      live: (s) => {
        const I = amps2(s).reduce((a, b) => a + b, 0);
        return [
          ["DC power", fmt(s.P || 0, 3) + " MW"],
          ["Busbar voltage", fmt(volts(s), 0) + " V"],
          ["Total current", fmt(I, 0) + " A"],
          ["Load", fmt(I / p.ratedCurrent * 100, 0) + " %"],
          ["Temperature rise (model)", fmt(30 * (I / p.ratedCurrent) ** 2, 0) + " K"],
          ["Rated current", p.ratedCurrent + " A"]
        ];
      },
      specs: () => [
        ["Rated current", p.ratedCurrent + " A continuous"],
        ["Voltage", `${p.vMin}\u2013${p.vMax} V DC, insulation 2000 V`],
        ["Copper", `2 \xD7 ${barMM2} mm\xB2 (+ and \u2212)`],
        ["Short-time current", "50 kA for 1 s"],
        ["Temperature rise", "\u2264 30 K at rated current"]
      ]
    },
    {
      id: "dc-switch",
      name: "Main DC switch",
      group: "switching",
      path: 3,
      description: "Load-break switch-disconnector on the output to the PCS.",
      at: [0.02, 0.25, 0],
      rot: -90,
      size: [0.5, 0.6, 0.3],
      build: (ctx) => dcSwitch(ctx, 0.5, 0.6, 0.3, { plate }),
      live: (s) => {
        const I = amps2(s).reduce((a, b) => a + b, 0);
        return [
          ["Switch", s.energized === false ? "open" : "closed"],
          ["DC power to PCS", fmt(s.P || 0, 3) + " MW"],
          ["Current", fmt(I, 0) + " A (" + fmt(I / swA * 100, 0) + " %)"],
          ["Voltage across contacts", s.energized === false ? fmt(volts(s), 0) + " V" : "\u2248 0 V (closed)"]
        ];
      },
      specs: () => [
        ["Rating", `${swA} A, ${fuseV} V DC`],
        ["Utilisation category", "DC-21B (switches load current)"],
        ["Making capacity", "2 \xD7 rated current"],
        ["Operation", "rotary handle, padlockable in OFF, with auxiliary contacts"],
        ["Mechanical life", "10 000 operations"]
      ]
    },
    {
      id: "monitor",
      name: "Current monitor and surge protection",
      group: "measurement",
      description: "Measures every input current, compares the containers and reports to the EMS; a surge protection device limits overvoltages.",
      at: [-0.2, 1.7, W / 2 - 0.25],
      rot: -90,
      size: [0.3, 0.22, 0.12],
      build: (ctx) => {
        relayUnit(ctx, 0.3, 0.22, 0.12, { display: "Input currents and imbalance", leds: "Fuse and SPD alarm LEDs" });
        if (!ctx.low) {
          ctx.box(0.05, 0.09, 0.07, "porcelainWhite", 0.22, 0.05, 0);
          ctx.box(0.03, 0.015, 5e-3, "led", 0.22, 0.07, 0.036);
        }
        ctx.mark("Surge protection device (SPD type 2)", 0.22, 0.07, 0.04);
      },
      live: (s) => {
        const a = amps2(s);
        const mx = Math.max(...a);
        const mn = Math.min(...a);
        const avg = a.reduce((x, y) => x + y, 0) / a.length;
        return [
          ["Highest / lowest input", fmt(mx, 0) + " / " + fmt(mn, 0) + " A"],
          ["Average input", fmt(avg, 0) + " A"],
          ["Imbalance", mx > 1 ? fmt((mx - mn) / mx * 100, 1) + " %" : "\u2014"],
          ["Alarm above", "10 % imbalance"],
          ["SPD state", "healthy (green window)"]
        ];
      },
      specs: () => [
        ["Measured", `${p.inputs} input currents (Hall sensors) and busbar voltage`],
        ["Accuracy", "\xB10.5 % of reading"],
        ["Communication", "Modbus RTU / TCP to the EMS"],
        ["Surge protection", `type 2 SPD, Ucpv ${fuseV} V, 40 kA (8/20 \xB5s)`]
      ]
    }
  ];
}

// src/equipment/storage/index.js
var storageEquipment = [battery_container_default, pcs_default, dc_combiner_default, mv_skid_default];

// src/equipment/index.js
var MODULES = Object.freeze({ grid: gridEquipment, storage: storageEquipment });
var builtInEquipment = [...storageEquipment, ...gridEquipment];

// src/core/ports.js
function defaultNormal(pos) {
  const [x, y, z] = pos;
  if (Math.abs(x) < 1e-6 && Math.abs(z) < 1e-6) return [0, -1, 0];
  return Math.abs(x) >= Math.abs(z) ? [Math.sign(x), 0, 0] : [0, 0, Math.sign(z)];
}
function normalizePort(raw, typeName = "?") {
  if (!raw || !raw.id) throw new Error(`${typeName}: every port needs an "id"`);
  if (![KIND.DC, KIND.AC, KIND.DATA].includes(raw.kind)) throw new Error(`${typeName}.${raw.id}: port kind must be "dc", "ac" or "data"`);
  if (raw.kind !== KIND.DATA && !(raw.voltage > 0)) throw new Error(`${typeName}.${raw.id}: power ports need a "voltage" in volts`);
  const position = raw.position ? [...raw.position] : [0, 0.3, 0];
  const port = {
    label: raw.id,
    phases: raw.kind === KIND.AC ? 3 : raw.kind === KIND.DC ? 2 : 0,
    maxLinks: raw.kind === KIND.DATA ? Infinity : 1,
    ...raw,
    position,
    normal: raw.normal ? [...raw.normal] : defaultNormal(position)
  };
  if (port.ratedCurrent == null && port.ratedPowerMW > 0 && port.voltage > 0) {
    port.ratedCurrent = port.kind === KIND.AC ? port.ratedPowerMW * 1e6 / (SQRT3 * port.voltage) : port.ratedPowerMW * 1e6 / port.voltage;
  }
  port.vclass = voltageClass(port);
  return Object.freeze(port);
}
function resolvePorts(def, params) {
  const raw = def.ports(params) || [];
  const seen = /* @__PURE__ */ new Set();
  return raw.map((r) => {
    const p = normalizePort(r, def.type);
    if (seen.has(p.id)) throw new Error(`${def.type}: duplicate port id "${p.id}"`);
    seen.add(p.id);
    return p;
  });
}
function describe(p) {
  if (p.kind === KIND.DATA) return "data";
  if (p.kind === KIND.DC) return p.range ? `DC ${Math.round(p.range[0])}\u2013${Math.round(p.range[1])} V` : `DC ${fmtVoltage(p.voltage)}`;
  return `AC ${fmtVoltage(p.voltage)}`;
}
function checkLink(a, b, an = "A", bn = "B") {
  const out = [];
  if (a.kind !== b.kind) {
    let hint = "";
    if (a.kind === KIND.DATA || b.kind === KIND.DATA) hint = " A data port can only connect to another data port.";
    else hint = " DC and AC cannot be joined directly: put a PCS (inverter) between them.";
    out.push({ level: "error", code: "kind-mismatch", message: `${an} is ${describe(a)} but ${bn} is ${describe(b)}.${hint}` });
    return out;
  }
  if (a.kind === KIND.DATA) return out;
  if (a.kind === KIND.AC) {
    const r = Math.max(a.voltage, b.voltage) / Math.min(a.voltage, b.voltage);
    if (r > 1.1) {
      out.push({ level: "error", code: "voltage-mismatch", message: `Voltage does not match: ${an} is ${describe(a)} and ${bn} is ${describe(b)}. Use a transformer between them.` });
    } else if (r > 1.03) {
      out.push({ level: "warning", code: "voltage-tolerance", message: `${an} (${describe(a)}) and ${bn} (${describe(b)}) differ by ${Math.round((r - 1) * 100)} %. Check the transformer taps.` });
    }
    return out;
  }
  const ra = a.range || [a.voltage * 0.9, a.voltage * 1.1];
  const rb = b.range || [b.voltage * 0.9, b.voltage * 1.1];
  const lo = Math.max(ra[0], rb[0]);
  const hi = Math.min(ra[1], rb[1]);
  if (hi <= lo) {
    out.push({ level: "error", code: "dc-window", message: `DC voltage windows do not overlap: ${an} ${describe(a)}, ${bn} ${describe(b)}. Choose a PCS with a matching DC range, or change the cells in series.` });
  } else {
    const narrow = Math.min(ra[1] - ra[0], rb[1] - rb[0]) || 1;
    const share = (hi - lo) / narrow;
    if (share < 0.97) {
      out.push({ level: "warning", code: "dc-window-partial", message: `DC voltage windows overlap only partly (${Math.round(lo)}\u2013${Math.round(hi)} V): ${an} ${describe(a)}, ${bn} ${describe(b)}. Only ${Math.round(share * 100)} % of the narrower window can be used, so part of the battery capacity may not be usable.` });
    }
  }
  return out;
}

// src/core/expr.js
var FUNCS = {
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  min: Math.min,
  max: Math.max,
  abs: Math.abs,
  pad: (n, w = 2) => String(n).padStart(w, "0")
};
function tokenize(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(c)) {
      let j = i + 1;
      while (j < src.length && /[0-9.eE]/.test(src[j])) j++;
      out.push({ t: "num", v: parseFloat(src.slice(i, j)) });
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
      out.push({ t: "id", v: src.slice(i, j) });
      i = j;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (["**", "<=", ">=", "==", "!="].includes(two)) {
      out.push({ t: "op", v: two });
      i += 2;
      continue;
    }
    if ("+-*/%(),?:<>".includes(c)) {
      out.push({ t: "op", v: c });
      i++;
      continue;
    }
    throw new Error(`Unexpected "${c}" in expression "${src}"`);
  }
  return out;
}
function evaluate(src, vars = {}) {
  const tk = tokenize(src);
  let k2 = 0;
  const peek = () => tk[k2];
  const eat = (v2) => {
    const t = tk[k2];
    if (!t || v2 && t.v !== v2) throw new Error(`Expected "${v2}" in expression "${src}"`);
    k2++;
    return t;
  };
  function primary() {
    const t = peek();
    if (!t) throw new Error(`Unexpected end of expression "${src}"`);
    if (t.t === "num") {
      k2++;
      return t.v;
    }
    if (t.v === "(") {
      k2++;
      const v2 = ternary();
      eat(")");
      return v2;
    }
    if (t.v === "-") {
      k2++;
      return -unary();
    }
    if (t.v === "+") {
      k2++;
      return +unary();
    }
    if (t.t === "id") {
      k2++;
      if (peek() && peek().v === "(") {
        const fn = FUNCS[t.v];
        if (!fn) throw new Error(`Unknown function "${t.v}" in "${src}"`);
        k2++;
        const args = [];
        if (peek() && peek().v !== ")") {
          args.push(ternary());
          while (peek() && peek().v === ",") {
            k2++;
            args.push(ternary());
          }
        }
        eat(")");
        return fn(...args);
      }
      if (!(t.v in vars)) throw new Error(`Unknown variable "${t.v}" in "${src}"`);
      return vars[t.v];
    }
    throw new Error(`Unexpected "${t.v}" in expression "${src}"`);
  }
  function unary() {
    return primary();
  }
  function power() {
    let v2 = unary();
    while (peek() && peek().v === "**") {
      k2++;
      v2 = v2 ** unary();
    }
    return v2;
  }
  function term() {
    let v2 = power();
    while (peek() && ["*", "/", "%"].includes(peek().v)) {
      const op = tk[k2++].v;
      const r = power();
      v2 = op === "*" ? v2 * r : op === "/" ? v2 / r : v2 % r;
    }
    return v2;
  }
  function sum() {
    let v2 = term();
    while (peek() && ["+", "-"].includes(peek().v)) {
      const op = tk[k2++].v;
      const r = term();
      v2 = op === "+" ? v2 + r : v2 - r;
    }
    return v2;
  }
  function compare() {
    let v2 = sum();
    while (peek() && ["<", "<=", ">", ">=", "==", "!="].includes(peek().v)) {
      const op = tk[k2++].v;
      const r = sum();
      v2 = op === "<" ? v2 < r : op === "<=" ? v2 <= r : op === ">" ? v2 > r : op === ">=" ? v2 >= r : op === "==" ? v2 == r : v2 != r;
    }
    return v2;
  }
  function ternary() {
    const c = compare();
    if (peek() && peek().v === "?") {
      k2++;
      const a = ternary();
      eat(":");
      const b = ternary();
      return c ? a : b;
    }
    return c;
  }
  const v = ternary();
  if (k2 < tk.length) throw new Error(`Unexpected "${tk[k2].v}" in expression "${src}"`);
  return v;
}
var ONE = /^\$\{([^}]*)\}$/;
var ANY = /\$\{([^}]*)\}/g;
function interpolate(str, vars) {
  if (typeof str !== "string" || !str.includes("${")) return str;
  const m = str.match(ONE);
  if (m) return evaluate(m[1], vars);
  return str.replace(ANY, (_, e) => String(evaluate(e, vars)));
}
function interpolateDeep(value, vars) {
  if (typeof value === "string") return interpolate(value, vars);
  if (Array.isArray(value)) return value.map((v) => interpolateDeep(v, vars));
  if (value && typeof value === "object") {
    const o = {};
    for (const [k2, v] of Object.entries(value)) o[k2] = interpolateDeep(v, vars);
    return o;
  }
  return value;
}

// src/core/layout.js
var LAYOUT_FORMAT = "power-grid-library/station@1";
var DEG = Math.PI / 180;
function toVec3(at) {
  if (!at) return [0, 0, 0];
  if (at.length === 2) return [Number(at[0]) || 0, 0, Number(at[1]) || 0];
  return [Number(at[0]) || 0, Number(at[1]) || 0, Number(at[2]) || 0];
}
function rotateY([x, y, z], deg) {
  if (!deg) return [x, y, z];
  const a = deg * DEG;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [x * c + z * s, y, -x * s + z * c];
}
function numExpr(x, vars) {
  if (typeof x === "number") return x;
  if (x == null) return NaN;
  const s = String(x);
  if (s.includes("${")) return Number(interpolate(s, vars));
  if (/^\s*-?[0-9.]+\s*$/.test(s)) return Number(s);
  return Number(evaluate(s, vars));
}
function splitRef(ref) {
  const s = String(ref);
  const k2 = s.lastIndexOf(".");
  if (k2 <= 0 || k2 === s.length - 1) return null;
  return { id: s.slice(0, k2), port: s.slice(k2 + 1) };
}
function repeatVars(rep, base) {
  if (!rep) return [base];
  let list = [base];
  const entries = Object.entries(rep);
  for (const [name, range] of entries) {
    let values;
    if (name === "count") values = Array.from({ length: Math.max(0, numExpr(range, base) || 0) }, (_, i) => i + 1);
    else if (Array.isArray(range) && range.length === 2 && range.every((x) => typeof x === "number" || typeof x === "string")) {
      const a = numExpr(range[0], base);
      const b = numExpr(range[1], base);
      values = [];
      for (let v = a; v <= b; v++) values.push(v);
    } else if (Array.isArray(range)) values = range;
    else throw new Error(`repeat "${name}" must be [first, last] or a list`);
    const key = name === "count" ? "i" : name;
    const next = [];
    for (const vars of list) for (const v of values) next.push({ ...vars, [key]: v });
    list = next;
  }
  return list;
}
function expandLayout(json) {
  const problems = [];
  const err = (code, message) => problems.push({ level: "error", code, message });
  const warn = (code, message) => problems.push({ level: "warning", code, message });
  if (!json || typeof json !== "object") {
    err("layout", "The layout must be a JSON object.");
    return { expanded: true, name: "", description: "", equipment: [], connections: [], control: {}, site: {}, defaults: {}, problems };
  }
  if (json.format && json.format !== LAYOUT_FORMAT && json.format !== "three-bess/station@1") warn("format", `Unknown layout format "${json.format}". Expected "${LAYOUT_FORMAT}".`);
  const templates = json.templates || {};
  const gvars = { ...json.vars || {} };
  const equipment = [];
  const connections = [];
  function addConnections(list, vars, scope) {
    for (const c of list || []) {
      let combos;
      try {
        combos = repeatVars(c.repeat, vars);
      } catch (e) {
        err("repeat", `Connection ${c.from} \u2192 ${c.to}: ${e.message}`);
        continue;
      }
      for (const v of combos) {
        try {
          if (c.if != null && !evaluate(String(c.if).replace(/^\$\{|\}$/g, ""), v)) continue;
          const from = splitRef(interpolate(c.from, v));
          const to = splitRef(interpolate(c.to, v));
          if (!from || !to) {
            err("ref", `Connection "${c.from}" \u2192 "${c.to}": use the form "equipmentId.portId".`);
            continue;
          }
          from.id = scopeId(from.id, scope);
          to.id = scopeId(to.id, scope);
          const rest = interpolateDeep({ type: c.type, spec: c.spec, via: c.via, label: c.label, id: c.id }, v);
          connections.push({
            id: rest.id ? scopeId(rest.id, scope) : null,
            from,
            to,
            type: rest.type || null,
            spec: rest.spec || {},
            via: Array.isArray(rest.via) ? rest.via.map((p) => toVec3(p.length === 2 ? [p[0], 0, p[1]] : p)) : null,
            label: rest.label || null
          });
        } catch (e) {
          err("expr", `Connection "${c.from}" \u2192 "${c.to}": ${e.message}`);
        }
      }
    }
  }
  function scopeId(id, scope) {
    if (id.startsWith("/")) return id.slice(1);
    return scope ? scope + "/" + id : id;
  }
  function place(items, origin, rot, vars, scope, depth) {
    if (depth > 8) {
      err("template-depth", "Templates are nested too deeply (more than 8 levels). Is a template using itself?");
      return;
    }
    for (const item of items || []) {
      const rep = item.repeat;
      let count = 1;
      if (rep) {
        try {
          count = Math.max(0, Math.floor(numExpr(rep.count ?? 1, { ...vars, ...item.vars || {} }) || 0));
        } catch (e) {
          err("expr", `Equipment "${item.id}" repeat: ${e.message}`);
          continue;
        }
      }
      let columns = 1;
      if (rep) {
        try {
          const dflt = rep.step || !rep.rowStep ? count : 1;
          columns = Math.max(1, Math.floor(numExpr(rep.columns ?? dflt, { ...vars, ...item.vars || {} }) || dflt || 1));
        } catch (e) {
          err("expr", `Equipment "${item.id}" repeat columns: ${e.message}`);
        }
      }
      const step = toVec3(rep && rep.step);
      const rowStep = toVec3(rep && rep.rowStep);
      for (let i0 = 0; i0 < count; i0++) {
        const col = i0 % columns;
        const row = Math.floor(i0 / columns);
        const v = { ...vars, ...item.vars || {} };
        if (rep) Object.assign(v, { i: i0 + 1, i0, col: col + 1, row: row + 1, n: count });
        let it;
        try {
          it = interpolateDeep({ ...item, repeat: void 0, vars: void 0 }, v);
        } catch (e) {
          err("expr", `Equipment "${item.id}": ${e.message}`);
          continue;
        }
        let id = String(it.id ?? "");
        if (!id) {
          err("id", `Equipment of type "${it.type || it.use}" has no "id".`);
          continue;
        }
        if (rep && !String(item.id).includes("${")) id = id + (i0 + 1);
        const local = toVec3(it.at);
        local[0] += col * step[0] + row * rowStep[0];
        local[1] += col * step[1] + row * rowStep[1];
        local[2] += col * step[2] + row * rowStep[2];
        const r = rotateY(local, rot);
        const at = [origin[0] + r[0], origin[1] + r[1], origin[2] + r[2]];
        const myRot = (rot || 0) + (Number(it.rot) || 0);
        const fullId = scopeId(id, scope);
        if (it.use) {
          const tpl = templates[it.use];
          if (!tpl) {
            err("template", `Equipment "${fullId}" uses template "${it.use}", which is not defined in "templates".`);
            continue;
          }
          const tv = { ...v, ...tpl.vars || {}, ...it.vars || {} };
          place(tpl.equipment, at, myRot, tv, fullId, depth + 1);
          addConnections(tpl.connections, tv, fullId);
        } else {
          if (!it.type) {
            err("type", `Equipment "${fullId}" has no "type".`);
            continue;
          }
          equipment.push({ id: fullId, type: it.type, at, rot: myRot, params: it.params || {}, label: it.label || null, tags: it.tags || [] });
        }
      }
    }
  }
  place(json.equipment, [0, 0, 0], 0, gvars, "", 0);
  addConnections(json.connections, gvars, "");
  let n = 0;
  const used = new Set(connections.filter((c) => c.id).map((c) => c.id));
  for (const c of connections) {
    if (!c.id) {
      do
        n++;
      while (used.has("C" + n));
      c.id = "C" + n;
    }
  }
  return {
    expanded: true,
    name: json.name || "Storage station",
    description: json.description || "",
    equipment,
    connections,
    control: json.control || {},
    site: json.site || {},
    defaults: json.defaults || {},
    problems
  };
}

// src/core/connections.js
var CONNECTION_TYPES = Object.freeze({
  cable: { id: "cable", name: "Power cable", kinds: ["dc", "ac"] },
  busbar: { id: "busbar", name: "Busbar / busduct", kinds: ["dc", "ac"] },
  overhead: { id: "overhead", name: "Overhead line", kinds: ["ac"] },
  data: { id: "data", name: "Data link (fibre or Ethernet)", kinds: ["data"] }
});
var CU_AMPACITY = Object.freeze([
  [16, 100],
  [25, 130],
  [35, 160],
  [50, 190],
  [70, 235],
  [95, 280],
  [120, 320],
  [150, 360],
  [185, 405],
  [240, 470],
  [300, 530],
  [400, 600],
  [500, 670],
  [630, 750]
]);
var MAX_SECTION = { dc: 300, lv: 300, mv: 400, hv: 630 };
var MIN_SECTION = { dc: 16, lv: 16, mv: 50, hv: 95 };
var RHO = { Cu: 22.5, Al: 36 };
function ampacityOf(section, conductor) {
  let a = CU_AMPACITY[CU_AMPACITY.length - 1][1];
  for (const [s, i] of CU_AMPACITY) if (s >= section) {
    a = i;
    break;
  }
  return conductor === "Al" ? a * 0.78 : a;
}
function defaultConnectionType(port) {
  return port.kind === "data" ? "data" : "cable";
}
function sizeConnection(type, vclass, ratedCurrent, spec = {}) {
  if (type === "data") return { conductor: "fibre", crossSection: 0, parallel: 1, ampacity: Infinity, rPerKm: 0, auto: false, text: spec.medium || "Fibre / Ethernet" };
  const need = (ratedCurrent || 0) * (spec.margin ?? 1);
  if (type === "busbar") {
    const perBar = spec.ampacityPerBar || (vclass === "mv" || vclass === "hv" ? 1250 : 1800);
    const bars = spec.parallel || Math.max(1, Math.ceil(need / perBar));
    const ampacity2 = spec.ampacity || bars * perBar;
    return { conductor: "Cu", crossSection: spec.crossSection || 1e3 * bars, parallel: bars, ampacity: ampacity2, rPerKm: RHO.Cu / (1e3 * bars), auto: !spec.parallel, text: `${bars} \xD7 Cu bar 100 \xD7 10 mm` };
  }
  if (type === "overhead") {
    const per = spec.ampacityPerConductor || 645;
    const n = spec.parallel || Math.max(1, Math.ceil(need / per));
    return { conductor: "ACSR", crossSection: 240, parallel: n, ampacity: spec.ampacity || n * per, rPerKm: 0.12 / n, auto: !spec.parallel, text: `${n > 1 ? n + " \xD7 " : ""}ACSR 240/40` };
  }
  const conductor = spec.conductor || "Cu";
  let section = spec.crossSection;
  let parallel = spec.parallel;
  let auto = false;
  if (!section || !parallel) {
    auto = true;
    const max = MAX_SECTION[vclass] || 300;
    const min = MIN_SECTION[vclass] || 16;
    const sizes = CU_AMPACITY.map((r) => r[0]).filter((s) => s <= max && s >= min);
    if (section && !parallel) {
      parallel = Math.max(1, Math.ceil(need / ampacityOf(section, conductor)));
    } else if (!section) {
      outer: for (let n = parallel || 1; n <= (parallel || 24); n++) {
        for (const s of sizes) {
          if (ampacityOf(s, conductor) * n >= need) {
            section = s;
            parallel = n;
            break outer;
          }
        }
      }
      if (!section) {
        section = max;
        parallel = parallel || Math.max(1, Math.ceil(need / ampacityOf(max, conductor)));
      }
    }
  }
  const ampacity = spec.ampacity || ampacityOf(section, conductor) * parallel;
  const cores = vclass === "dc" ? "2 \xD7 " : "3 \xD7 ";
  return {
    conductor,
    crossSection: section,
    parallel,
    ampacity,
    rPerKm: RHO[conductor] / section / parallel,
    auto,
    text: `${parallel > 1 ? parallel + " runs of " : ""}${cores}${section} mm\xB2 ${conductor}`
  };
}

// src/core/routing.js
var add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
var scale = (a, k2) => [a[0] * k2, a[1] * k2, a[2] * k2];
var same = (a, b) => Math.abs(a[0] - b[0]) < 1e-4 && Math.abs(a[1] - b[1]) < 1e-4 && Math.abs(a[2] - b[2]) < 1e-4;
function simplifyPath(pts) {
  const out = [];
  for (const p of pts) if (!out.length || !same(out[out.length - 1], p)) out.push(p);
  for (let i = out.length - 2; i > 0; i--) {
    const a = out[i - 1];
    const b = out[i];
    const c = out[i + 1];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
    const cr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
    if (Math.hypot(...cr) < 1e-6 && dot > 0) out.splice(i, 1);
  }
  return out;
}
function pathLength(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
  return L;
}
function leave(port, toward, y, stub) {
  const p = port.position;
  const n = port.normal;
  const pts = [p];
  if (n[1] < -0.7) {
    pts.push([p[0], y, p[2]]);
  } else if (n[1] > 0.7) {
    const up2 = add(p, [0, stub * 0.6, 0]);
    let h = port.exit;
    if (!h) {
      const dx = toward[0] - p[0];
      const dz = toward[2] - p[2];
      h = Math.abs(dx) >= Math.abs(dz) ? [Math.sign(dx) || 1, 0, 0] : [0, 0, Math.sign(dz) || 1];
    }
    const out = add(up2, scale(h, stub * 2));
    pts.push(up2, out, [out[0], y, out[2]]);
  } else {
    const out = add(p, scale([n[0], 0, n[2]], stub));
    pts.push(out, [out[0], y, out[2]]);
  }
  return pts;
}
function orthogonal(a, b, firstAxis, lane, via) {
  const pts = [a];
  const stops = [...(via || []).map((v) => [v[0], a[1], v[2]]), b];
  let cur = a;
  let axis = firstAxis;
  stops.forEach((s, k2) => {
    const last = k2 === stops.length - 1;
    if (Math.abs(cur[0] - s[0]) < 1e-4 || Math.abs(cur[2] - s[2]) < 1e-4) {
      pts.push(s);
    } else if (last && !via?.length) {
      if (axis === "x") {
        const mx = (cur[0] + s[0]) / 2 + lane;
        pts.push([mx, a[1], cur[2]], [mx, a[1], s[2]], s);
      } else {
        const mz = (cur[2] + s[2]) / 2 + lane;
        pts.push([cur[0], a[1], mz], [s[0], a[1], mz], s);
      }
    } else {
      pts.push(axis === "x" ? [s[0], a[1], cur[2]] : [cur[0], a[1], s[2]], s);
      axis = axis === "x" ? "z" : "x";
    }
    cur = s;
  });
  return pts;
}
function routePorts(pa, pb, o = {}) {
  const type = o.type || "cable";
  const stub = o.stub ?? 0.45;
  if (type === "overhead") {
    const a2 = pa.position;
    const b2 = pb.position;
    const span = Math.hypot(b2[0] - a2[0], b2[2] - a2[2]);
    const sag = o.sag ?? Math.min(3, 0.03 * span);
    const pts = [];
    const N = 16;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      pts.push([a2[0] + (b2[0] - a2[0]) * t, a2[1] + (b2[1] - a2[1]) * t - sag * 4 * t * (1 - t), a2[2] + (b2[2] - a2[2]) * t]);
    }
    return pts;
  }
  if (type === "busbar") {
    const a1 = add(pa.position, scale(pa.normal, Math.min(stub, 0.3)));
    const b1 = add(pb.position, scale(pb.normal, Math.min(stub, 0.3)));
    const mid2 = [b1[0], a1[1], a1[2]];
    const mid22 = [b1[0], b1[1], a1[2]];
    return simplifyPath([pa.position, a1, mid2, mid22, b1, pb.position]);
  }
  const y = o.y ?? 0.3;
  const A = leave(pa, pb.position, y, pa.stub ?? stub);
  const B = leave(pb, pa.position, y, pb.stub ?? stub);
  const a = A[A.length - 1];
  const b = B[B.length - 1];
  const na = pa.normal;
  let axis;
  if (Math.abs(na[1]) < 0.7) axis = Math.abs(na[0]) >= Math.abs(na[2]) ? "x" : "z";
  else axis = Math.abs(b[0] - a[0]) >= Math.abs(b[2] - a[2]) ? "x" : "z";
  const mid = orthogonal(a, b, axis, o.lane || 0, o.via);
  return simplifyPath([...A, ...mid.slice(1, -1), ...B.reverse()]);
}

// src/core/model.js
var POWER_ROLES = /* @__PURE__ */ new Set(["grid", "bus", "transformer", "converter", "storage", "load"]);
var EquipmentInstance = class {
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
    this.links = /* @__PURE__ */ new Map();
    this.electrical = def.electrical(params) || {};
    this.breakers = new Set(def.breakers(params) || []);
    this.role = def.role;
    this.state = null;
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
    const a = this.rot * Math.PI / 180;
    const c = Math.abs(Math.cos(a));
    const s = Math.abs(Math.sin(a));
    const hx = (sx * c + sz * s) / 2;
    const hz = (sx * s + sz * c) / 2;
    const m = this.toWorld(this.center);
    return { min: [m[0] - hx, m[1] - sy / 2, m[2] - hz], max: [m[0] + hx, m[1] + sy / 2, m[2] + hz] };
  }
  /** World centre of the bounding box and the radius of its bounding sphere. */
  sphere() {
    return { center: this.toWorld(this.center), radius: Math.hypot(...this.size) / 2 };
  }
};
var Connection = class {
  constructor(spec) {
    this.id = spec.id;
    this.from = spec.from;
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
    this.resistance = 0;
    this.flow = null;
  }
  get name() {
    return this.label || `${this.from.id}.${this.from.port} \u2192 ${this.to.id}.${this.to.port}`;
  }
};
var StationModel = class {
  constructor(layout, options = {}) {
    const expanded = layout && layout.expanded === true ? layout : expandLayout(layout);
    this.layout = expanded;
    this.name = expanded.name;
    this.description = expanded.description;
    this.control = { ...expanded.control };
    this.site = { ...expanded.site };
    this.options = { cableY: 0.3, dataY: 0.12, ...options };
    this.problems = [...expanded.problems];
    this.equipment = /* @__PURE__ */ new Map();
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
      this.problems.push({ level: "error", code: "unknown-type", message: `Equipment "${e.id}" has unknown type "${e.type}".`, ids: [e.id] });
      return;
    }
    if (this.equipment.has(e.id)) {
      this.problems.push({ level: "error", code: "duplicate-id", message: `Two pieces of equipment have the id "${e.id}". Ids must be unique.`, ids: [e.id] });
      return;
    }
    const msgs = [];
    const params = resolveParams(def, e.params, this.layout.defaults[e.type] || {}, msgs);
    for (const m of msgs) this.problems.push({ level: "warning", code: "param", message: `${e.id}: ${m}`, ids: [e.id] });
    try {
      this.equipment.set(e.id, new EquipmentInstance(e, def, params));
    } catch (err) {
      this.problems.push({ level: "error", code: "type-error", message: `${e.id}: ${err.message}`, ids: [e.id] });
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
        if (!inst) P("error", "unknown-equipment", `Connection ${conn.id} uses "${ref.id}", but there is no equipment with that id.`);
      }
      return;
    }
    const pa = a.ports.get(c.from.port);
    const pb = b.ports.get(c.to.port);
    if (!pa || !pb) {
      for (const [ref, inst, p] of [[c.from, a, pa], [c.to, b, pb]]) {
        if (!p) P("error", "unknown-port", `${inst.id} (${inst.def.name}) has no port "${ref.port}". Its ports are: ${[...inst.ports.keys()].join(", ")}.`);
      }
      return;
    }
    if (a === b) {
      P("error", "self", `Connection ${conn.id} connects ${a.id} to itself.`);
      return;
    }
    const an = `${a.id}.${pa.id}`;
    const bn = `${b.id}.${pb.id}`;
    const issues = checkLink(pa, pb, an, bn);
    for (const i of issues) P(i.level, i.code, i.message);
    if (issues.some((i) => i.level === "error")) return;
    conn.from.inst = a;
    conn.to.inst = b;
    conn.kind = pa.kind;
    conn.vclass = pa.vclass;
    conn.voltage = pa.kind === "dc" ? (pa.voltage + pb.voltage) / 2 : pa.voltage;
    const ratings = [pa.ratedCurrent, pb.ratedCurrent].filter((x) => x > 0);
    conn.ratedCurrent = ratings.length ? Math.min(...ratings) : null;
    conn.type = conn.type || defaultConnectionType(pa);
    const ct = CONNECTION_TYPES[conn.type];
    if (!ct) {
      P("error", "connection-type", `Connection ${conn.id}: unknown type "${conn.type}". Use ${Object.keys(CONNECTION_TYPES).join(", ")}.`);
      return;
    }
    if (!ct.kinds.includes(conn.kind)) {
      P("error", "connection-kind", `Connection ${conn.id}: a ${ct.name.toLowerCase()} cannot carry ${conn.kind.toUpperCase()}.`);
      return;
    }
    for (const [inst, p] of [[a, pa], [b, pb]]) {
      const list = inst.links.get(p.id) || [];
      list.push(conn);
      inst.links.set(p.id, list);
    }
    conn.valid = true;
  }
  /** Adds data links from the EMS to every PCS and battery that has a free data port and no link yet. */
  _autoLinkData() {
    const ctrls = [...this.equipment.values()].filter((e) => e.role === "controller");
    if (ctrls.length !== 1) return;
    const ems = ctrls[0];
    const net = [...ems.ports.values()].find((p) => p.kind === "data");
    if (!net) return;
    const ids = new Set(this.connections.map((c) => c.id));
    let n = 0;
    for (const e of this.equipment.values()) {
      if (!["converter", "storage"].includes(e.role)) continue;
      const dp = [...e.ports.values()].find((p) => p.kind === "data");
      if (!dp || (e.links.get(dp.id) || []).length) continue;
      let id;
      do
        id = `D${++n}`;
      while (ids.has(id));
      this._addConnection({ id, from: { id: ems.id, port: net.id }, to: { id: e.id, port: dp.id }, type: "data", spec: {} });
      this.connections[this.connections.length - 1].auto = true;
    }
  }
  /**
   * Chooses conductors. The design current of a cable is the rating of the
   * equipment behind it (PCS, batteries, loads), limited by the port ratings.
   */
  _sizeConductors() {
    const topo = this.topology();
    const sub = /* @__PURE__ */ new Map();
    for (let k2 = topo.order.length - 1; k2 >= 0; k2--) {
      const n = topo.order[k2];
      const el = n.electrical;
      let own = 0;
      if (n.role === "converter") own = el.ratedMVA || el.pMaxMW || 0;
      else if (n.role === "storage") own = el.pMaxMW || 0;
      else if (n.role === "load") own = Math.hypot(el.pKW || 0, el.qKvar || 0) / 1e3;
      let sum = own;
      for (const c of topo.children.get(n)) {
        if (n.role === "converter" && c.kind === "dc") continue;
        const child = topo.parent.get(c.from.inst) === c ? c.from.inst : c.to.inst;
        sum += sub.get(child) || 0;
      }
      sub.set(n, sum);
    }
    for (const c of this.connections) {
      if (!c.valid) continue;
      if (c.kind !== "data") {
        const child = topo.parent.get(c.from.inst) === c ? c.from.inst : topo.parent.get(c.to.inst) === c ? c.to.inst : null;
        const S = child ? sub.get(child) || 0 : 0;
        if (S > 0) {
          const pa = c.from.inst.ports.get(c.from.port);
          const pb = c.to.inst.ports.get(c.to.port);
          const vmin = c.kind === "dc" ? Math.max(...[pa, pb].map((p) => p.range ? p.range[0] : p.voltage * 0.9)) : c.voltage;
          const I = c.kind === "dc" ? S * 1e6 / vmin : S * 1e6 / (SQRT3 * c.voltage);
          c.designCurrent = I;
          c.ratedCurrent = c.ratedCurrent ? Math.min(c.ratedCurrent, I) : I;
        }
      }
      c.conductor = sizeConnection(c.type, c.vclass, c.ratedCurrent, c.spec);
    }
  }
  /** Computes cable routes and lengths. */
  _route() {
    const lanes = /* @__PURE__ */ new Map();
    for (const c of this.connections) {
      if (!c.valid) continue;
      const a = c.from.inst.worldPort(c.from.port);
      const b = c.to.inst.worldPort(c.to.port);
      const key = c.from.inst.id + ">" + c.to.inst.id;
      const k2 = lanes.get(key) || 0;
      lanes.set(key, k2 + 1);
      const lane = ((c.id.length * 7 + c.id.charCodeAt(c.id.length - 1)) % 5 - 2) * 0.12 + k2 * 0.25;
      c.route = c.spec.route || routePorts(a, b, {
        type: c.type,
        y: c.type === "data" ? this.options.dataY : this.options.cableY,
        lane: c.type === "data" ? lane * 0.5 + 0.3 : lane,
        via: c.via
      });
      c.length = c.spec.length || pathLength(c.route);
      c.resistance = c.conductor.rPerKm * c.length / 1e3;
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
    if (!e) {
      for (const x of this.equipment.values()) if (x.type === r.id) {
        e = x;
        break;
      }
    }
    const part = e?.part(r.part);
    if (!part) return null;
    const index = r.index != null && r.index >= 0 && r.index < part.copies.length ? r.index : null;
    return { equipment: e, part, index, ref: `${e.id}:${part.id}${index != null ? "#" + (index + 1) : ""}` };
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
      for (let k2 = 0; k2 < 3; k2++) {
        min[k2] = Math.min(min[k2], b.min[k2]);
        max[k2] = Math.max(max[k2], b.max[k2]);
      }
    }
    if (!Number.isFinite(min[0])) return { min: [-10, 0, -10], max: [10, 3, 10] };
    return { min, max };
  }
  /**
   * Network topology of the power connections.
   * @param {Set<string>} [openPorts] "equipmentId.portId" of open breakers
   * @returns {{order:EquipmentInstance[], parent:Map, children:Map, root:Map, ties:Connection[], energized:Set, components:object[]}}
   */
  topology(openPorts = /* @__PURE__ */ new Set()) {
    const nodes = [...this.equipment.values()].filter((e) => POWER_ROLES.has(e.role));
    const isOpen = (c) => openPorts.has(`${c.from.id}.${c.from.port}`) || openPorts.has(`${c.to.id}.${c.to.port}`);
    const adj = new Map(nodes.map((n) => [n, []]));
    for (const c of this.connections) {
      if (!c.valid || c.kind === "data") continue;
      if (!adj.has(c.from.inst) || !adj.has(c.to.inst)) continue;
      const open = isOpen(c);
      adj.get(c.from.inst).push({ c, other: c.to.inst, open });
      adj.get(c.to.inst).push({ c, other: c.from.inst, open });
    }
    const parent = /* @__PURE__ */ new Map();
    const children = new Map(nodes.map((n) => [n, []]));
    const root = /* @__PURE__ */ new Map();
    const order = [];
    const ties = [];
    const energized = /* @__PURE__ */ new Set();
    const components = [];
    const seen = /* @__PURE__ */ new Set();
    const tieSet = /* @__PURE__ */ new Set();
    const starts = [...nodes.filter((n) => n.role === "grid"), ...nodes.filter((n) => n.role !== "grid")];
    for (const s of starts) {
      if (seen.has(s)) continue;
      const comp = { root: s, grounded: s.role === "grid", members: [] };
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
            if (parent.get(other) !== c && !tieSet.has(c)) {
              tieSet.add(c);
              ties.push(c);
            }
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
    const add2 = (level, code, message, ids = []) => out.push({ level, code, message, ids });
    const eq = [...this.equipment.values()];
    for (const e of eq) {
      for (const [pid, list] of e.links) {
        const p = e.ports.get(pid);
        if (list.length > p.maxLinks) add2("error", "port-overused", `Port ${e.id}.${pid} has ${list.length} connections but allows ${p.maxLinks}. Use a combiner box, a busbar or switchgear to join several cables.`, [e.id]);
      }
    }
    const pairs = /* @__PURE__ */ new Set();
    for (const c of this.connections) {
      if (!c.valid) continue;
      const k2 = [`${c.from.id}.${c.from.port}`, `${c.to.id}.${c.to.port}`].sort().join("|");
      if (pairs.has(k2)) add2("warning", "duplicate-link", `${c.name} is connected twice.`, [c.from.id, c.to.id]);
      pairs.add(k2);
    }
    const topo = this.topology();
    const grids = eq.filter((e) => e.role === "grid");
    if (!grids.length && eq.some((e) => POWER_ROLES.has(e.role))) add2("warning", "no-grid", 'There is no grid connection (type "grid"). Add one, otherwise no power can flow.');
    for (const comp of topo.components) {
      if (!comp.grounded && comp.members.length) {
        const names = comp.members.slice(0, 6).map((m) => m.id).join(", ") + (comp.members.length > 6 ? ` and ${comp.members.length - 6} more` : "");
        if (grids.length) add2("warning", "island", `Not connected to the grid: ${names}.`, comp.members.map((m) => m.id));
      }
      const g = comp.members.filter((m) => m.role === "grid");
      if (g.length > 1) add2("warning", "multi-grid", `${g.map((x) => x.id).join(" and ")} are in the same network. Only ${g[0].id} is used as the grid.`, g.map((x) => x.id));
    }
    for (const t of topo.ties) add2("warning", "loop", `The network has a loop. The simulation keeps ${t.name} open (a normally-open point).`, [t.from.id, t.to.id]);
    const dcSide = (conv) => {
      const found = [];
      const stack = [...topo.children.get(conv)].filter((c) => c.kind === "dc");
      while (stack.length) {
        const c = stack.pop();
        const child = topo.parent.get(c.from.inst) === c ? c.from.inst : c.to.inst;
        if (child.role === "storage") found.push(child);
        else if (child.role === "bus") stack.push(...topo.children.get(child).filter((x) => x.kind === "dc"));
      }
      return found;
    };
    for (const conv of eq.filter((e) => e.role === "converter")) {
      const st = topo.children.has(conv) ? dcSide(conv) : [];
      const hasDcPort = [...conv.ports.values()].some((p) => p.kind === "dc");
      if (hasDcPort && !st.length && conv.electrical.needsStorage !== false) add2("warning", "no-battery", `${conv.id} (${conv.def.name}) has no battery on its DC side.`, [conv.id]);
      if (st.length) {
        const pBat = st.reduce((a, s) => a + (s.electrical.pMaxMW || 0), 0);
        const pConv = conv.electrical.pMaxMW || conv.electrical.ratedMVA || 0;
        if (pConv && pBat < pConv * 0.8) add2("info", "undersized-battery", `${conv.id} is rated ${fmt(pConv, 2)} MW but its batteries can give only ${fmt(pBat, 2)} MW.`, [conv.id]);
        else if (pConv && pBat > pConv * 1.3) add2("info", "oversized-battery", `The batteries on ${conv.id} can give ${fmt(pBat, 2)} MW but the PCS is rated ${fmt(pConv, 2)} MW.`, [conv.id]);
      }
    }
    for (const s of eq.filter((e) => e.role === "storage")) {
      const dc = [...s.ports.values()].filter((p) => p.kind === "dc");
      if (dc.every((p) => !(s.links.get(p.id) || []).length)) add2("warning", "battery-unconnected", `${s.id} (${s.def.name}) is not connected to a PCS.`, [s.id]);
    }
    for (const t of eq.filter((e) => e.role === "transformer")) {
      if (!topo.children.has(t)) continue;
      let sum = 0;
      const stack = [...topo.children.get(t)];
      while (stack.length) {
        const c = stack.pop();
        const child = topo.parent.get(c.from.inst) === c ? c.from.inst : c.to.inst;
        if (child.role === "converter") sum += child.electrical.ratedMVA || 0;
        if (child.role !== "transformer") stack.push(...topo.children.get(child));
      }
      const r = t.electrical.ratedMVA;
      if (r && sum > r * 1.05) add2("warning", "transformer-overload", `${t.id} is ${fmt(r, 2)} MVA but the PCS below it are ${fmt(sum, 2)} MVA in total (${Math.round(sum / r * 100)} %).`, [t.id]);
    }
    for (const c of this.connections) {
      if (!c.valid || c.kind === "data" || !c.ratedCurrent) continue;
      if (c.conductor.ampacity < c.ratedCurrent * 0.999) add2("warning", "cable-small", `${c.id} (${c.conductor.text}) is rated ${fmt(c.conductor.ampacity, 0)} A, but the equipment can drive ${fmt(c.ratedCurrent, 0)} A through it.`, [c.from.id, c.to.id]);
    }
    const ctrls = eq.filter((e) => e.role === "controller");
    if (!ctrls.length) add2("info", "no-ems", "No EMS in this station: every PCS follows the station set-point directly.");
    if (ctrls.length > 1) add2("warning", "multi-ems", `There are ${ctrls.length} EMS controllers. Only ${ctrls[0].id} is used.`, ctrls.map((c) => c.id));
    if (ctrls.length) {
      const linked = this.controlledBy(ctrls[0]);
      const free = eq.filter((e) => e.role === "converter" && !linked.has(e));
      if (free.length) add2("warning", "not-controlled", `No data link from ${ctrls[0].id} to: ${free.slice(0, 6).map((f) => f.id).join(", ")}${free.length > 6 ? " \u2026" : ""}. They will follow the station set-point.`, free.map((f) => f.id));
    }
    const unused = [];
    for (const e of eq) for (const p of e.ports.values()) if (p.kind !== "data" && !p.optional && !(e.links.get(p.id) || []).length && e.role !== "passive") unused.push(`${e.id}.${p.id}`);
    if (unused.length) add2("info", "unused-ports", `Unused power ports: ${unused.slice(0, 10).join(", ")}${unused.length > 10 ? ` and ${unused.length - 10} more` : ""}.`);
    const rank = { error: 0, warning: 1, info: 2 };
    out.sort((a, b) => rank[a.level] - rank[b.level]);
    this._issues = out;
    return out;
  }
  /** Equipment reachable from a controller through data links. */
  controlledBy(ctrl) {
    const set = /* @__PURE__ */ new Set();
    for (const c of this.connections) {
      if (!c.valid || c.kind !== "data") continue;
      if (c.from.inst === ctrl) set.add(c.to.inst);
      if (c.to.inst === ctrl) set.add(c.from.inst);
    }
    return set;
  }
  /** Short text summary, e.g. "4 × battery container, 4 × PCS …". */
  summary() {
    const counts = /* @__PURE__ */ new Map();
    for (const e of this.equipment.values()) counts.set(e.def.name, (counts.get(e.def.name) || 0) + 1);
    return [...counts].map(([n, k2]) => `${k2} \xD7 ${n}`).join(", ");
  }
  /** Rated totals: energy (MWh) and power (MW). */
  ratings() {
    let energy = 0;
    let power = 0;
    for (const e of this.equipment.values()) {
      if (e.role === "storage") energy += e.electrical.energyMWh || 0;
      if (e.role === "converter") power += e.electrical.pMaxMW ?? e.electrical.ratedMVA ?? 0;
    }
    return { energyMWh: energy, powerMW: power };
  }
  describePort(inst, p) {
    if (p.kind === "data") return "data";
    return `${p.kind.toUpperCase()} ${fmtVoltage(p.voltage)}`;
  }
};

// src/core/design.js
var DESIGN_SPEC_SCHEMA = Object.freeze({
  type: "object",
  description: "A battery energy storage station described by a few numbers. Only powerMW is required; every other field has a sensible default.",
  properties: {
    name: { type: "string", description: "Station name shown in the page title." },
    description: { type: "string", description: "One or two sentences about the station." },
    powerMW: { type: "number", minimum: 0.5, maximum: 2e3, description: "Rated power at the grid connection in MW." },
    energyMWh: { type: "number", minimum: 0.25, maximum: 8e3, description: "Usable energy in MWh. If missing, powerMW \xD7 durationH." },
    durationH: { type: "number", minimum: 0.25, maximum: 12, description: "Hours at full power (used when energyMWh is missing). Default 2." },
    gridKV: { type: "number", minimum: 0.4, maximum: 765, description: "Grid (point of connection) voltage in kV. Default: 35 up to 50 MW, 110 up to 200 MW, else 220." },
    mvKV: { type: "number", minimum: 6, maximum: 40.5, description: "Medium-voltage collection voltage in kV. Default 35 (or gridKV when gridKV is below 35)." },
    architecture: {
      type: "string",
      enum: ["auto", "mv-skid", "pcs-string", "dc-coupled"],
      description: "mv-skid: power blocks of containers + MV power station (PCS, transformer, RMU on one skid), for large sites. pcs-string: separate PCS cabinets and step-up transformers, for small sites. dc-coupled: several containers on a DC combiner and one central PCS. auto: pcs-string up to 20 MW, else mv-skid."
    },
    pcsMW: { type: "number", minimum: 0.5, maximum: 8, description: "Power of one PCS in MW (default 2.5; 5 for dc-coupled). Adjusted slightly so the total matches powerMW." },
    pcsPerSkid: { type: "integer", minimum: 1, maximum: 4, description: "PCS units per MV power station (mv-skid). Default 2." },
    containerMWh: { type: "number", minimum: 0.5, maximum: 12, description: "Energy of one battery container in MWh. Default 5.016 (20 ft LFP). Adjusted so the total matches energyMWh." },
    containers: { type: "integer", minimum: 1, maximum: 2e3, description: "Wanted number of battery containers (optional). Sets the container energy." },
    chemistry: { type: "string", enum: ["LFP", "NMC", "NaIon"], description: "Cell chemistry. Default LFP." },
    blocksPerFeeder: { type: "integer", minimum: 1, maximum: 10, description: "Power blocks chained on one MV feeder (mv-skid). Default from the feeder current, at most 5." },
    svgMvar: { type: "number", minimum: 0, maximum: 500, description: "Size of an SVG/STATCOM for reactive power in Mvar. 0 = none (default)." },
    auxKVA: { type: "number", minimum: 0, maximum: 1e4, description: "Auxiliary (station service) transformer in kVA. Default from the number of containers." },
    frequencyHz: { type: "number", enum: [50, 60], description: "Grid frequency. Default 50." },
    ems: { type: "boolean", description: "Add an EMS / SCADA cabinet. Default true." },
    hvBay: { type: "boolean", description: "Add an outdoor HV switchyard bay (SF6 breaker, disconnectors, CTs, CVTs, arresters) between the main transformer and the grid line. Default true when the grid voltage is above 52 kV." },
    grounding: { type: "string", enum: ["auto", "resistor", "none"], description: "MV system grounding. resistor: a grounding (zig-zag) transformer with a neutral resistor on its own switchgear panel, needed because the main transformer MV winding is delta. auto (default): resistor when there is a main transformer." },
    protection: { type: "boolean", description: "Add the protection, metering and dispatch panels. Default true." },
    dcSystem: { type: "boolean", description: "Add the station DC power system (chargers, battery, DC feeders) for relays and breaker coils. Default true." },
    fence: { type: "boolean", description: "Draw a fence around the site. Default true from 20 MW." },
    initialSOC: { type: "number", minimum: 0, maximum: 1, description: "State of charge at the start of the animation. Default 0.6." },
    mode: { type: "string", enum: ["discharge", "charge", "idle"], description: "Operating mode at the start of the animation. Default discharge." }
  },
  required: ["powerMW"],
  additionalProperties: false
});
var NICE_MVA = [0.25, 0.4, 0.63, 1, 1.25, 1.6, 2, 2.5, 3.15, 4, 5, 6.3, 8, 10, 12.5, 16, 20, 25, 31.5, 40, 50, 63, 80, 100, 120, 150, 180, 240, 300, 360, 420, 500, 630, 800, 1e3];
var NICE_KVA = [50, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1e3, 1250, 1600, 2e3, 2500, 3150, 4e3, 5e3];
var BUSBAR_A = [630, 1250, 1600, 2e3, 2500, 3150, 4e3];
var r2 = (x) => Math.round(x * 100) / 100;
var r3 = (x) => Math.round(x * 1e3) / 1e3;
var up = (list, x) => list.find((v) => v >= x - 1e-9) ?? list[list.length - 1];
var fmtN = (x, d = 1) => String(r2(Number(x.toFixed(d))));
function only(type, params) {
  const def = getEquipmentType(type);
  const out = {};
  for (const [k2, v] of Object.entries(params)) {
    if (v === void 0) continue;
    if (!def || !def.params[k2] || def.params[k2].default !== v) out[k2] = v;
  }
  return out;
}
function portsOf(type, params) {
  const def = getEquipmentType(type);
  return resolvePorts(def, resolveParams(def, params));
}
function normalizeSpec(input = {}) {
  const notes = [];
  const s = { ...input };
  const P = Number(s.powerMW);
  if (!(P > 0)) throw new Error('designStation: "powerMW" (rated power in MW) is required and must be above 0.');
  s.powerMW = clamp(P, 0.5, 2e3);
  if (s.energyMWh > 0) s.energyMWh = clamp(Number(s.energyMWh), 0.25, 8e3);
  else if (s.containers > 0 && !(s.durationH > 0)) {
    s.energyMWh = r2(s.containers * (s.containerMWh > 0 ? s.containerMWh : 5.016));
    notes.push(`No energy given: ${s.containers} containers \xD7 ${fmtN(s.containerMWh > 0 ? s.containerMWh : 5.016, 3)} MWh = ${fmtN(s.energyMWh)} MWh.`);
  } else {
    const h = s.durationH > 0 ? Number(s.durationH) : 2;
    s.energyMWh = r2(s.powerMW * h);
    if (!(s.durationH > 0)) notes.push(`No energy given: assumed 2 hours, ${fmtN(s.energyMWh)} MWh.`);
  }
  s.durationH = r2(s.energyMWh / s.powerMW);
  if (!(s.gridKV > 0)) {
    s.gridKV = s.powerMW <= 50 ? 35 : s.powerMW <= 200 ? 110 : 220;
    notes.push(`No grid voltage given: chose ${s.gridKV} kV for ${fmtN(s.powerMW)} MW.`);
  }
  if (!(s.mvKV > 0)) s.mvKV = s.gridKV < 35 ? Math.max(6, s.gridKV) : 35;
  s.mvKV = clamp(s.mvKV, 6, 40.5);
  if (s.gridKV < s.mvKV) s.mvKV = Math.max(6, s.gridKV);
  let arch = s.architecture && s.architecture !== "auto" ? s.architecture : s.powerMW <= 20 ? "pcs-string" : "mv-skid";
  if (!["mv-skid", "pcs-string", "dc-coupled"].includes(arch)) {
    notes.push(`Unknown architecture "${s.architecture}": used ${s.powerMW <= 20 ? "pcs-string" : "mv-skid"}.`);
    arch = s.powerMW <= 20 ? "pcs-string" : "mv-skid";
  }
  s.architecture = arch;
  s.chemistry = ["LFP", "NMC", "NaIon"].includes(s.chemistry) ? s.chemistry : "LFP";
  s.frequencyHz = s.frequencyHz === 60 ? 60 : 50;
  s.ems = s.ems !== false;
  s.fence = typeof s.fence === "boolean" ? s.fence : s.powerMW >= 20;
  s.initialSOC = s.initialSOC >= 0 && s.initialSOC <= 1 ? s.initialSOC : 0.6;
  s.mode = ["discharge", "charge", "idle"].includes(s.mode) ? s.mode : "discharge";
  s.svgMvar = s.svgMvar > 0 ? r2(Number(s.svgMvar)) : 0;
  const hasMT = s.gridKV !== s.mvKV;
  s.hvBay = hasMT && s.gridKV > 52 ? s.hvBay !== false : false;
  s.grounding = hasMT && s.mvKV >= 6 ? s.grounding === "none" ? "none" : "resistor" : "none";
  s.protection = s.protection !== false;
  s.dcSystem = s.dcSystem !== false;
  return { spec: s, notes };
}
function designStation(input) {
  const { spec: s, notes } = normalizeSpec(input);
  if (s.architecture !== "mv-skid") {
    const pcs = s.pcsMW > 0 ? s.pcsMW : s.architecture === "dc-coupled" ? 5 : 2.5;
    const groups = Math.ceil(Math.ceil(s.powerMW / pcs - 1e-9) / (s.architecture === "dc-coupled" ? 1 : 2));
    if (groups > 12) {
      notes.push(`${s.architecture} would need ${groups} transformers and feeders, so the design uses power blocks with MV power stations (mv-skid) instead.`);
      s.architecture = "mv-skid";
    }
  }
  const out = s.architecture === "mv-skid" ? designSkid(s, notes) : designString(s, notes);
  const layout = {
    format: LAYOUT_FORMAT,
    name: s.name || `${fmtN(s.powerMW)} MW / ${fmtN(s.energyMWh)} MWh storage station`,
    description: s.description || out.description,
    generator: { tool: "power-grid-library designStation", spec: { ...s } },
    equipment: out.equipment,
    connections: out.connections,
    control: { strategy: "manual", mode: s.mode, powerMW: r2(s.powerMW * 0.8), speed: s.powerMW >= 50 ? 120 : 60 },
    site: { yard: true, fence: s.fence, margin: s.powerMW >= 50 ? 7 : 5 }
  };
  return { layout, summary: out.summary, notes, spec: s };
}
function batteryPlan(s, nPCS, notes) {
  const pcsMW = s.powerMW / nPCS;
  let k2;
  let eC;
  if (s.containers > 0) {
    k2 = Math.max(1, Math.round(s.containers / nPCS));
    if (k2 * nPCS !== s.containers) notes.push(`${s.containers} containers do not split evenly over ${nPCS} PCS: used ${k2 * nPCS} (${k2} per PCS).`);
  } else {
    const want = s.containerMWh > 0 ? s.containerMWh : 5.016;
    k2 = Math.max(1, Math.round(s.energyMWh / (nPCS * want)));
  }
  if (s.architecture === "dc-coupled") k2 = Math.max(2, k2);
  k2 = Math.min(12, k2);
  eC = clamp(s.energyMWh / (nPCS * k2), 0.1, 12);
  const total = eC * nPCS * k2;
  if (Math.abs(total - s.energyMWh) > 0.01 * s.energyMWh) notes.push(`Energy limited by container size: ${fmtN(total)} MWh instead of ${fmtN(s.energyMWh)} MWh.`);
  const cRate = clamp(Math.ceil(pcsMW / k2 / eC * 1.05 * 4) / 4, 0.25, 4);
  const length = eC > 6.6 ? 12.19 : 6.06;
  return {
    k: k2,
    eC: r3(eC),
    count: nPCS * k2,
    cRate,
    length,
    params: only("battery-container", { energyMWh: r3(eC), chemistry: s.chemistry, cRate, length, soc: s.initialSOC })
  };
}
function auxSize(s, containers) {
  const loadKW = Math.round(containers * 22 + 40);
  const kva = s.auxKVA > 0 ? s.auxKVA : up(NICE_KVA, loadKW / 0.9 * 1.2);
  return { loadKW: Math.min(loadKW, kva * 0.9), ratedKVA: kva };
}
function gridParams(s) {
  return only("grid", { voltage: s.gridKV * 1e3, frequency: s.frequencyHz, span: s.gridKV > 150 ? 30 : s.gridKV > 52 ? 26 : 19 });
}
function mainTx(s, mva) {
  const ratedMVA = up(NICE_MVA, mva);
  return only("transformer", {
    ratedMVA,
    hvVoltage: s.gridKV * 1e3,
    lvVoltage: s.mvKV * 1e3,
    lvWindings: 1,
    vectorGroup: s.gridKV > 52 ? "YNd11" : "Dyn11",
    uk: ratedMVA <= 20 ? 0.08 : ratedMVA <= 63 ? 0.105 : ratedMVA <= 180 ? 0.12 : 0.14,
    cooling: ratedMVA <= 40 ? "ONAN" : "ONAF"
  });
}
function switchgearLength(feeders, aux, pt, incomers, gnd = false) {
  const def = getEquipmentType("switchgear");
  const p = resolveParams(def, { feeders, aux, pt, incomers, gnd });
  const size = typeof def.size === "function" ? def.size(p) : def.size;
  return size[2];
}
function lengthOf(type, params, axis = 0) {
  const def = getEquipmentType(type);
  const p = resolveParams(def, params);
  const size = typeof def.size === "function" ? def.size(p) : def.size;
  return size[axis];
}
function hvChain(s, equipment, connections, o) {
  const mt = mainTx(s, o.mva);
  const mtSize = Math.cbrt(mt.ratedMVA || 5.5) * 1.75 + 2;
  const mtX = o.x0 + mtSize / 2;
  equipment.push({ id: o.mtId, type: "transformer", label: "Main transformer" + (o.sfx ? " " + o.sfx : ""), at: [r2(mtX), 0, r2(o.z)], params: mt });
  let from = `${o.mtId}.hv`;
  let x = mtX + mtSize / 2;
  if (s.hvBay) {
    const bp = only("hv-bay", { voltage: s.gridKV * 1e3, ctPrimary: up([200, 300, 400, 600, 800, 1e3, 1250, 1500, 2e3, 3e3], mt.ratedMVA * 1e6 / (SQRT3 * s.gridKV * 1e3) * 1.2) });
    const L = lengthOf("hv-bay", bp);
    const bx = x + 2.5 + L / 2;
    const id = "HVB" + (o.sfx || "");
    equipment.push({ id, type: "hv-bay", at: [r2(bx), 0, r2(o.z)], ...Object.keys(bp).length ? { params: bp } : {} });
    connections.push({ from, to: `${id}.tx`, type: "overhead" });
    from = `${id}.line`;
    x = bx + L / 2;
  }
  const gx = x + (s.hvBay ? 6 : 9);
  equipment.push({ id: o.gridId, type: "grid", at: [r2(gx), 0, r2(o.z)], params: gridParams(s) });
  connections.push({ from, to: `${o.gridId}.line`, ...s.gridKV > 52 ? { type: "overhead" } : {} });
  return { mva: mt.ratedMVA };
}
function secondaryRow(s, equipment, start, fixed, rot, feeders) {
  const along = (c2) => rot ? [r2(c2), 0, r2(fixed)] : [r2(fixed), 0, r2(c2)];
  let c = start;
  if (s.protection) {
    const pp = only("protection-panels", { transformer: s.gridKV !== s.mvKV, lineVoltage: s.gridKV * 1e3 });
    const L = lengthOf("protection-panels", pp, 2);
    equipment.push({ id: "PROT", type: "protection-panels", at: along(c + L / 2), ...rot ? { rot } : {}, ...Object.keys(pp).length ? { params: pp } : {} });
    c += L + 0.6;
  }
  if (s.dcSystem) {
    const loadA = Math.round(clamp(10 + feeders * 1.5, 10, 60));
    const dp = only("dc-system", { loadA, batteryAh: loadA > 25 ? 300 : 200 });
    const L = lengthOf("dc-system", dp, 2);
    equipment.push({ id: "DC", type: "dc-system", at: along(c + L / 2), ...rot ? { rot } : {}, ...Object.keys(dp).length ? { params: dp } : {} });
    c += L + 0.6;
  }
  return c;
}
function designSkid(s, notes) {
  const per = s.pcsPerSkid > 0 ? clamp(Math.round(s.pcsPerSkid), 1, 4) : 2;
  const pcsWant = clamp(s.pcsMW > 0 ? s.pcsMW : 2.5, 0.5, 5);
  const nSk = Math.max(1, Math.ceil(s.powerMW / (per * pcsWant) - 1e-9));
  const pcsMW = r3(clamp(s.powerMW / (nSk * per), 0.5, 5));
  if (Math.abs(pcsMW - pcsWant) > 0.01) notes.push(`PCS power set to ${fmtN(pcsMW, 2)} MW so that ${nSk * per} PCS give ${fmtN(s.powerMW)} MW.`);
  const nPCS = nSk * per;
  const bat = batteryPlan(s, nPCS, notes);
  const V = s.mvKV * 1e3;
  const skidParams = only("mv-skid", { pcsCount: per, pcsMW, mvVoltage: V });
  const blockMVA = per * pcsMW * 1.1;
  const feederMVA = SQRT3 * V * 630 / 1e6;
  const bpf = s.blocksPerFeeder > 0 ? clamp(Math.round(s.blocksPerFeeder), 1, 10) : clamp(Math.floor(feederMVA * 0.9 / blockMVA), 1, 5);
  if (blockMVA * bpf > feederMVA) notes.push(`${bpf} blocks on one feeder exceed 630 A at ${s.mvKV} kV; the check will report it.`);
  const nFeeders = Math.ceil(nSk / bpf);
  const totalMVA = nSk * blockMVA + s.svgMvar;
  const secMax = SQRT3 * V * 4e3 * 0.9 / 1e6;
  const nSec = Math.max(1, Math.ceil(totalMVA / secMax), Math.ceil(nFeeders / 28));
  const rowsPerSec = Math.ceil(nFeeders / nSec);
  if (nSec > 1) notes.push(`Split into ${nSec} sections (each with its own switchgear, main transformer and grid line) because one ${s.mvKV} kV busbar is limited to 4000 A.`);
  const skPorts = portsOf("mv-skid", skidParams).filter((p) => p.kind === "dc");
  const skLen = getEquipmentType("mv-skid").derive(resolveParams(getEquipmentType("mv-skid"), skidParams)).length + 0.3;
  const nC = per * bat.k;
  const cW = 3.6;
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
  for (let sec = 0; sec < nSec; sec++) {
    const rows = Math.min(rowsPerSec, nFeeders - sec * rowsPerSec);
    if (rows <= 0) break;
    const z0 = sec * (rowsPerSec * rowStep + 18);
    const sfx = nSec > 1 ? String(sec + 1) : "";
    const swgId = "SWG" + sfx;
    let feeder = 0;
    let secMVA = 0;
    for (let r = 0; r < rows; r++) {
      const inRow = Math.min(bpf, nSk - blk);
      if (inRow <= 0) break;
      feeder++;
      const z = z0 + r * rowStep;
      const ids = [];
      for (let c = 0; c < inRow; c++) {
        blk++;
        const id = `BLK${blk}`;
        ids.push(id);
        const x = (bpf - inRow + c) * step;
        equipment.push({ id: `${id}/SK`, type: "mv-skid", at: [r2(x), 0, r2(z)], ...Object.keys(skidParams).length ? { params: skidParams } : {} });
        for (let i = 0; i < per; i++) {
          const px = x + (combine ? (i - (per - 1) / 2) * 2.2 : skPorts[i].position[0]);
          for (let j = 0; j < bat.k; j++) {
            const n = i * bat.k + j;
            const bx = x + (n - (nC - 1) / 2) * cW;
            const bid = `${id}/B${n + 1}`;
            equipment.push({ id: bid, type: "battery-container", at: [r2(bx), 0, r2(z + cZ)], rot: -90, ...Object.keys(bat.params).length ? { params: bat.params } : {} });
            if (combine) connections.push({ from: `${bid}.dc`, to: `${id}/CB${i + 1}.in${j + 1}` });
            else connections.push({ from: `${bid}.dc`, to: `${id}/SK.dc${i + 1}` });
          }
          if (combine) {
            equipment.push({ id: `${id}/CB${i + 1}`, type: "dc-combiner", at: [r2(px), 0, r2(z - 3.2)], rot: -90, params: only("dc-combiner", { inputs: bat.k }) });
            connections.push({ from: `${id}/CB${i + 1}.out`, to: `${id}/SK.dc${i + 1}` });
          }
        }
        secMVA += blockMVA;
      }
      for (let c = 0; c < ids.length - 1; c++) connections.push({ from: `${ids[c]}/SK.mvOut`, to: `${ids[c + 1]}/SK.mvIn` });
      connections.push({ from: `${ids[ids.length - 1]}/SK.mvOut`, to: `${swgId}.f${feeder}` });
    }
    const hasSvg = sec === 0 && s.svgMvar > 0;
    const hasAux = sec === 0;
    const feeders = feeder + (hasSvg ? 1 : 0);
    const busA = up(BUSBAR_A, (secMVA + (hasSvg ? s.svgMvar : 0)) * 1e6 / (SQRT3 * V) * 1.15);
    const gnd = s.grounding === "resistor";
    const swgLen0 = switchgearLength(feeders, hasAux, true, 1);
    const swgLen = switchgearLength(feeders, hasAux, true, 1, gnd);
    const zc = z0 + (rows - 1) * rowStep / 2;
    equipment.push({ id: swgId, type: "switchgear", at: [r2(swgX), 0, r2(zc)], params: only("switchgear", { feeders, aux: hasAux, gnd, voltage: V, busbarCurrent: busA }) });
    if (gnd) {
      const gtId = "GT" + sfx;
      equipment.push({ id: gtId, type: "grounding-transformer", at: [r2(swgX + 5.5), 0, r2(zc - swgLen / 2 - 5)], params: only("grounding-transformer", { voltage: V }) });
      connections.push({ from: `${swgId}.gnd`, to: `${gtId}.hv` });
    }
    if (hasSvg) {
      equipment.push({ id: "SVG", type: "svg", at: [r2(swgX - 2), 0, r2(zc + swgLen0 / 2 + 6)], params: only("svg", { ratedMvar: s.svgMvar, voltage: V }) });
      connections.push({ from: "SVG.ac", to: `${swgId}.f${feeders}` });
    }
    if (hasAux) {
      const a = auxSize(s, bat.count);
      equipment.push({ id: "AUX", type: "aux-transformer", at: [r2(swgX), 0, r2(zc - swgLen / 2 - 5)], params: only("aux-transformer", { ratedKVA: a.ratedKVA, loadKW: a.loadKW, hvVoltage: V }) });
      connections.push({ from: `${swgId}.aux`, to: "AUX.hv" });
    }
    const gridId = "GRID" + sfx;
    if (s.gridKV !== s.mvKV) {
      const mtId = "MT" + sfx;
      const hv = hvChain(s, equipment, connections, { mva: secMVA + (hasSvg ? s.svgMvar : 0), x0: swgX + 8, z: zc, mtId, gridId, sfx });
      connections.push({ from: `${swgId}.line`, to: `${mtId}.lv` });
      secInfo.push({ mva: hv.mva });
    } else {
      equipment.push({ id: gridId, type: "grid", at: [r2(swgX + 11), 0, r2(zc)], params: gridParams(s) });
      connections.push({ from: `${swgId}.line`, to: `${gridId}.line` });
      secInfo.push({ mva: 0 });
    }
    if (sec === 0) {
      const ez = zc + swgLen0 / 2 + (hasSvg ? 11 : 6);
      if (s.ems) equipment.push({ id: "EMS", type: "ems", at: [r2(swgX + 7), 0, r2(ez)], rot: 90 });
      secondaryRow(s, equipment, swgX + 7 + (s.ems ? 1.7 : -1), ez, 90, nFeeders);
    }
  }
  const summary = {
    architecture: "mv-skid",
    powerMW: r2(nPCS * pcsMW),
    energyMWh: r2(bat.count * bat.eC),
    durationH: r2(bat.count * bat.eC / (nPCS * pcsMW)),
    containers: bat.count,
    containerMWh: bat.eC,
    containersPerPCS: bat.k,
    pcs: nPCS,
    pcsMW,
    mvStations: nSk,
    feeders: nFeeders,
    blocksPerFeeder: bpf,
    sections: nSec,
    mvKV: s.mvKV,
    gridKV: s.gridKV,
    mainTransformersMVA: secInfo.map((x) => x.mva).filter(Boolean),
    svgMvar: s.svgMvar,
    hvBay: s.hvBay,
    grounding: s.grounding,
    protection: s.protection,
    dcSystem: s.dcSystem
  };
  const description = `${nSk} power blocks, each with ${nC} battery containers (${fmtN(bat.eC, 2)} MWh ${s.chemistry}) and one MV power station (${per} \xD7 ${fmtN(pcsMW, 2)} MW PCS, transformer, RMU), on ${nFeeders} ${s.mvKV} kV feeders` + (s.gridKV !== s.mvKV ? `, ${nSec > 1 ? nSec + " main transformers" : "a main transformer"} ${s.mvKV}/${s.gridKV} kV` : "") + (s.svgMvar ? `, an SVG of ${fmtN(s.svgMvar)} Mvar` : "") + extrasText(s) + `${s.ems ? ", the EMS" : ""} and a ${s.gridKV} kV grid connection${s.hvBay ? " through an HV switchyard bay" : ""}.`;
  return { equipment, connections, summary, description };
}
function extrasText(s) {
  const x = [];
  if (s.grounding === "resistor") x.push("a grounding transformer with a neutral resistor");
  if (s.protection) x.push("protection and metering panels");
  if (s.dcSystem) x.push("a station DC system");
  return x.length ? ", " + x.join(", ") : "";
}
function designString(s, notes) {
  const dc = s.architecture === "dc-coupled";
  const pcsWant = clamp(s.pcsMW > 0 ? s.pcsMW : dc ? 5 : 2.5, 0.5, 8);
  const nPCS = Math.max(1, Math.ceil(s.powerMW / pcsWant - 1e-9));
  const pcsMW = r3(clamp(s.powerMW / nPCS, 0.05, 8));
  if (Math.abs(pcsMW - pcsWant) > 0.01) notes.push(`PCS power set to ${fmtN(pcsMW, 2)} MW so that ${nPCS} PCS give ${fmtN(s.powerMW)} MW.`);
  const bat = batteryPlan(s, nPCS, notes);
  const V = s.mvKV * 1e3;
  const pcsParams = only("pcs", { pMaxMW: pcsMW, ratedMVA: r3(pcsMW * 1.1) });
  const perTx = dc ? 1 : 2;
  const nTx = Math.ceil(nPCS / perTx);
  const groupPitch = Math.max(14, bat.k > 1 && perTx === 1 ? 4 + bat.k * 3.2 : 14);
  const combine = bat.k > 1;
  const pcsX2 = -13;
  const cbX = -17.5;
  const equipment = [];
  const connections = [];
  let pi = 0;
  for (let g = 0; g < nTx; g++) {
    const zc = (g - (nTx - 1) / 2) * groupPitch;
    const inGroup = Math.min(perTx, nPCS - pi);
    const tId = `T${g + 1}`;
    const tParams = only("transformer", { ratedMVA: up(NICE_MVA, inGroup * pcsMW * 1.1), hvVoltage: V, lvWindings: inGroup === 2 ? 2 : 1 });
    equipment.push({ id: tId, type: "transformer", at: [-5, 0, r2(zc)], ...Object.keys(tParams).length ? { params: tParams } : {} });
    for (let q = 0; q < inGroup; q++) {
      pi++;
      const pz = inGroup === 2 ? zc + (q === 0 ? -2.5 : 2.5) : zc;
      const pId = `P${pi}`;
      equipment.push({ id: pId, type: "pcs", at: [pcsX2, 0, r2(pz)], ...Object.keys(pcsParams).length ? { params: pcsParams } : {} });
      connections.push({ from: `${pId}.ac`, to: inGroup === 2 ? `${tId}.lv${q + 1}` : `${tId}.lv` });
      if (combine) {
        const cbId = `CB${pi}`;
        equipment.push({ id: cbId, type: "dc-combiner", at: [cbX, 0, r2(pz)], params: only("dc-combiner", { inputs: bat.k }) });
        connections.push({ from: `${cbId}.out`, to: `${pId}.dc` });
        for (let j = 0; j < bat.k; j++) {
          const bId = `B${pi}-${j + 1}`;
          const bx = cbX - 2.4 - (bat.length + 0.4) / 2 - j * (bat.length + 1.2);
          equipment.push({ id: bId, type: "battery-container", at: [r2(bx), 0, r2(pz)], ...Object.keys(bat.params).length ? { params: bat.params } : {} });
          connections.push({ from: `${bId}.dc`, to: `${cbId}.in${j + 1}` });
        }
      } else {
        const bId = `B${pi}`;
        equipment.push({ id: bId, type: "battery-container", at: [-22, 0, r2(pz)], ...Object.keys(bat.params).length ? { params: bat.params } : {} });
        connections.push({ from: `${bId}.dc`, to: `${pId}.dc` });
      }
    }
  }
  const hasSvg = s.svgMvar > 0;
  const feeders = nTx + (hasSvg ? 1 : 0);
  const totalMVA = nPCS * pcsMW * 1.1 + s.svgMvar;
  const gnd = s.grounding === "resistor";
  const swgLen = switchgearLength(feeders, true, true, 1, gnd);
  const swgX = 6.2;
  const busA = up(BUSBAR_A, totalMVA * 1e6 / (SQRT3 * V) * 1.15);
  equipment.push({ id: "SWG", type: "switchgear", at: [swgX, 0, 0], params: only("switchgear", { feeders, gnd, voltage: V, busbarCurrent: busA }) });
  if (gnd) {
    equipment.push({ id: "GT", type: "grounding-transformer", at: [r2(swgX + 5), 0, r2(-(swgLen / 2 + 3.5))], params: only("grounding-transformer", { voltage: V }) });
    connections.push({ from: "SWG.gnd", to: "GT.hv" });
  }
  for (let g = 0; g < nTx; g++) connections.push({ from: `T${g + 1}.hv`, to: `SWG.f${g + 1}` });
  const a = auxSize(s, bat.count);
  equipment.push({ id: "AUX", type: "aux-transformer", at: [swgX, 0, r2(-(swgLen / 2 + 3.5))], params: only("aux-transformer", { ratedKVA: a.ratedKVA, loadKW: a.loadKW, hvVoltage: V }) });
  connections.push({ from: "SWG.aux", to: "AUX.hv" });
  if (s.ems) equipment.push({ id: "EMS", type: "ems", at: [swgX, 0, r2(swgLen / 2 + 4)] });
  secondaryRow(s, equipment, swgLen / 2 + (s.ems ? 5.7 : 3), swgX, 0, feeders);
  if (hasSvg) {
    equipment.push({ id: "SVG", type: "svg", at: [r2(swgX + 9), 0, r2(swgLen / 2 + 7)], params: only("svg", { ratedMvar: s.svgMvar, voltage: V }) });
    connections.push({ from: "SVG.ac", to: `SWG.f${feeders}` });
  }
  let mtMVA = 0;
  if (s.gridKV !== s.mvKV) {
    mtMVA = hvChain(s, equipment, connections, { mva: totalMVA, x0: swgX + 8, z: 0, mtId: "MT", gridId: "GRID", sfx: "" }).mva;
    connections.push({ from: "SWG.line", to: "MT.lv" });
  } else {
    equipment.push({ id: "GRID", type: "grid", at: [17, 0, 0], params: gridParams(s) });
    connections.push({ from: "SWG.line", to: "GRID.line" });
  }
  const summary = {
    architecture: s.architecture,
    powerMW: r2(nPCS * pcsMW),
    energyMWh: r2(bat.count * bat.eC),
    durationH: r2(bat.count * bat.eC / (nPCS * pcsMW)),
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
    dcSystem: s.dcSystem
  };
  const description = `${bat.count} battery containers (${fmtN(bat.eC, 2)} MWh ${s.chemistry})${combine ? ` on ${nPCS} DC combiners` : ""}, ${nPCS} PCS of ${fmtN(pcsMW, 2)} MW, ${nTx} step-up transformer${nTx > 1 ? "s" : ""} 0.69/${s.mvKV} kV, a ${s.mvKV} kV switchgear` + (s.gridKV !== s.mvKV ? `, a main transformer ${s.mvKV}/${s.gridKV} kV` : "") + (hasSvg ? `, an SVG of ${fmtN(s.svgMvar)} Mvar` : "") + `, the auxiliary supply` + extrasText(s) + `${s.ems ? ", the EMS" : ""} and a ${s.gridKV} kV grid connection${s.hvBay ? " through an HV switchyard bay" : ""}.`;
  return { equipment, connections, summary, description };
}

// src/core/rules.js
var RULE_GROUPS = Object.freeze({
  library: "Library: every piece of equipment comes from the library",
  connection: "Connection rules",
  path: "Power path: battery \u2192 PCS \u2192 transformer \u2192 switchgear \u2192 grid",
  control: "Control and grounding"
});
var STATION_RULES = Object.freeze([
  { id: "L1", group: "library", title: "Every equipment type is a type from the library", codes: ["unknown-type", "type-error"], explain: "Only registered types (see the catalogue) may be placed. A type the library does not know has no 3D model, no ports and no electrical model." },
  { id: "L2", group: "library", title: "Every equipment id is unique", codes: ["duplicate-id"], explain: "Connections and slides find equipment by id." },
  { id: "L3", group: "library", title: "Parameters are known to the type and inside their limits", codes: ["param"], level: "warn", explain: "Unknown parameters are ignored and values outside the limits are clipped, so the model may differ from what was asked." },
  { id: "L4", group: "library", title: "The station holds only library data: no unknown fields, no hand-made objects", codes: ["repeat", "expr", "template", "exception", "layout"], explain: "A layout has only the fields of the station format (format, name, description, vars, defaults, templates, equipment, connections, control, site, generator). Geometry is never written by hand: it comes from the equipment type." },
  { id: "C1", group: "connection", title: "Both ends of every connection exist (equipment id and port)", codes: ["unknown-equipment", "unknown-port", "self"], explain: "A connection goes from one port of one piece of equipment to a port of another piece." },
  { id: "C2", group: "connection", title: "Port kinds match: DC to DC, AC to AC, data to data", codes: ["kind-mismatch"], explain: "DC and AC are joined only through a PCS (inverter); data ports only connect to data ports." },
  { id: "C3", group: "connection", title: "Voltages match: AC within 10 % (warning above 3 %), DC voltage windows overlap", codes: ["voltage-mismatch", "dc-window"], warnCodes: ["voltage-tolerance", "dc-window-partial"], explain: "Different AC voltages need a transformer between them. A battery and its PCS need overlapping DC voltage windows." },
  { id: "C4", group: "connection", title: "The connection type fits: cable or busbar for DC and AC, overhead line for AC only, data link for data", codes: ["connection-type", "connection-kind"], explain: "Connection types: cable, busbar, overhead, data." },
  { id: "C5", group: "connection", title: "One cable per power port; several cables meet at a busbar, combiner or switchgear", codes: ["port-overused"], warnCodes: ["duplicate-link"], explain: "A power port takes one connection. Use a DC combiner, switchgear or a busbar to join several cables." },
  { id: "C6", group: "connection", title: "No dangling ports: every required power port is connected", codes: ["unused-ports"], explain: "Ports marked optional (spare panels, auxiliary outputs) may stay free." },
  { id: "C7", group: "connection", title: "Cables are big enough for the current behind them", codes: [], warnCodes: ["cable-small"], explain: "Missing conductor sizes are chosen automatically; a size given by hand must carry the rated current." },
  { id: "P1", group: "path", title: "One grid connection, and every power device is connected to it (no islands)", codes: ["no-grid", "island"], warnCodes: ["multi-grid"], explain: "Equipment that cannot reach the grid carries no power." },
  { id: "P2", group: "path", title: "Every battery is connected to a PCS, and every PCS has a battery", codes: ["battery-unconnected", "no-battery"], explain: "A PCS without a battery (except an SVG) cannot store energy; a battery without a PCS cannot reach the AC side." },
  { id: "P3", group: "path", title: "Order on every power path: battery \u2192 (DC combiner) \u2192 PCS \u2192 transformer \u2192 switchgear \u2192 \u2026 \u2192 grid, DC only before the PCS", codes: [], explain: "Each battery has exactly one PCS on its way to the grid. Everything before the PCS is DC, everything after it is AC." },
  { id: "P4", group: "path", title: "Voltage changes only inside a transformer, and rises toward the grid", codes: [], explain: "A bus or a cable never changes the voltage. On the way from the PCS to the grid the voltage goes up (for example 0.69 kV \u2192 35 kV \u2192 110 kV)." },
  { id: "P5", group: "path", title: "A circuit breaker between every PCS (and SVG) and the grid", codes: [], explain: "Every converter can be switched off and protected: a switchgear panel or a switchyard bay breaker is on its way to the grid." },
  { id: "P6", group: "path", title: "Transformers are not overloaded by the PCS below them", codes: [], warnCodes: ["transformer-overload"], explain: "The rated power of the PCS fed through a transformer should not exceed its MVA rating." },
  { id: "P7", group: "path", title: "No closed loops (a loop needs a normally-open point)", codes: [], warnCodes: ["loop"], explain: "Storage stations are radial networks." },
  { id: "G1", group: "control", title: "One EMS with a data link to every PCS", codes: [], warnCodes: ["no-ems", "multi-ems", "not-controlled"], explain: "The EMS sends the set-points; a PCS without a link only follows the station set-point." },
  { id: "G2", group: "control", title: "The MV network is grounded (a delta MV winding needs a grounding transformer)", codes: [], explain: "When every MV winding is delta (for example YNd11 main transformer and Dyn11 unit transformers), the MV system has no neutral: a grounding transformer with a neutral resistor gives it one." }
]);
var LAYOUT_FIELDS = Object.freeze({
  top: ["$schema", "format", "name", "description", "vars", "defaults", "templates", "equipment", "connections", "control", "site", "generator"],
  equipment: ["id", "type", "use", "at", "rot", "label", "params", "vars", "tags", "repeat", "columns", "if"],
  connection: ["id", "from", "to", "label", "type", "spec", "via", "repeat", "if", "route"]
});
var short = (list, n = 8) => list.length > n ? [...list.slice(0, n), `\u2026 and ${list.length - n} more`] : list;
var kv = (v) => v ? fmtVoltage(v) : "?";
function unknownLayoutFields(layout) {
  const out = [];
  if (!layout || typeof layout !== "object" || Array.isArray(layout)) return ["The station is not a JSON object."];
  for (const k2 of Object.keys(layout)) if (!LAYOUT_FIELDS.top.includes(k2)) out.push(`station field "${k2}" is not part of the station format`);
  const check = (items, allowed, what) => {
    if (items == null) return;
    if (!Array.isArray(items)) {
      out.push(`"${what}" must be a list`);
      return;
    }
    items.forEach((it, i) => {
      if (!it || typeof it !== "object") {
        out.push(`${what}[${i}] is not an object`);
        return;
      }
      for (const k2 of Object.keys(it)) if (!allowed.includes(k2)) out.push(`${what} "${it.id ?? i}" has field "${k2}", which is not part of the station format`);
    });
  };
  check(layout.equipment, LAYOUT_FIELDS.equipment, "equipment");
  check(layout.connections, LAYOUT_FIELDS.connection, "connection");
  for (const [name, t] of Object.entries(layout.templates || {})) {
    check(t?.equipment, LAYOUT_FIELDS.equipment, `template ${name}: equipment`);
    check(t?.connections, LAYOUT_FIELDS.connection, `template ${name}: connection`);
  }
  return out;
}
function pathToGrid(topo, start) {
  const nodes = [start];
  const conns = [];
  let n = start;
  const seen = /* @__PURE__ */ new Set([n]);
  while (topo.parent.has(n)) {
    const c = topo.parent.get(n);
    const other = c.from.inst === n ? c.to.inst : c.from.inst;
    if (seen.has(other)) break;
    conns.push(c);
    nodes.push(other);
    seen.add(other);
    n = other;
  }
  return { nodes, conns, reachesGrid: n.role === "grid" };
}
var conversionIndex = (p) => p.conns.findIndex((c, k2) => k2 > 0 && p.conns[k2 - 1].kind === "dc" && c.kind === "ac");
var passThrough = (p, k2) => p.nodes[k2].role === "converter" && k2 > 0 && k2 < p.conns.length && p.conns[k2 - 1].kind === "ac" && p.conns[k2].kind === "ac";
function checkPath(p) {
  const p3 = [];
  const p4 = [];
  const name = p.nodes.map((n) => n.id).join(" \u2192 ");
  const turns = p.conns.map((c, k2) => k2 > 0 && p.conns[k2 - 1].kind === "dc" && c.kind === "ac" ? k2 : -1).filter((k2) => k2 >= 0);
  if (turns.length !== 1 || p.conns[0]?.kind !== "dc") {
    p3.push(`${name}: ${turns.length ? turns.length + " DC/AC conversions" : "no DC to AC conversion"} on the path (exactly one PCS is needed)`);
    return { p3, p4 };
  }
  const ci = turns[0];
  const conv = p.nodes[ci];
  if (conv.role !== "converter") p3.push(`${name}: DC turns into AC at ${conv.id} (${conv.def.name}), which is not a PCS`);
  p.conns.forEach((c, k2) => {
    if (k2 >= ci && c.kind !== "ac") p3.push(`${name}: ${c.from.id}.${c.from.port} \u2013 ${c.to.id}.${c.to.port} is ${c.kind.toUpperCase()} after the PCS ${conv.id}`);
  });
  for (let k2 = 1; k2 < ci; k2++) {
    if (p.nodes[k2].role !== "bus") p3.push(`${name}: ${p.nodes[k2].id} (${p.nodes[k2].def.name}) sits on the DC side between the battery and the PCS`);
  }
  for (let k2 = ci + 1; k2 < p.nodes.length - 1; k2++) {
    const r = p.nodes[k2].role;
    if (r !== "transformer" && r !== "bus" && !passThrough(p, k2)) p3.push(`${name}: ${p.nodes[k2].id} (${p.nodes[k2].def.name}, role ${r}) cannot carry the station power`);
  }
  for (let k2 = ci + 1; k2 < p.conns.length; k2++) {
    const v0 = p.conns[k2 - 1].voltage;
    const v1 = p.conns[k2].voltage;
    if (!v0 || !v1) continue;
    const ratio = v1 / v0;
    if (Math.abs(ratio - 1) <= 0.03) continue;
    const at = p.nodes[k2];
    if (at.role !== "transformer") p4.push(`${name}: the voltage changes from ${kv(v0)} to ${kv(v1)} at ${at.id} (${at.def.name}), which is not a transformer`);
    else if (ratio < 1) p4.push(`${name}: the voltage falls from ${kv(v0)} to ${kv(v1)} at ${at.id} on the way to the grid`);
  }
  return { p3, p4 };
}
function signature(p) {
  const out = [];
  p.nodes.forEach((n, k2) => {
    const t = passThrough(p, k2) ? `(RMU of other ${n.type})` : n.type;
    if (out[out.length - 1] !== t) out.push(t);
  });
  return out.join(" \u2192 ");
}
function voltageSteps(p) {
  const ci = conversionIndex(p);
  const steps = [];
  let last = null;
  for (let k2 = Math.max(ci, 0); k2 < p.conns.length; k2++) {
    const v = p.conns[k2].voltage;
    if (last == null || Math.abs(v / last - 1) > 0.03) steps.push(k2 === ci ? kv(v) : `${kv(v)} (${p.nodes[k2].id})`);
    last = v;
  }
  return steps.join(" \u2192 ");
}
function mvWindingGrounded(t, mvLo, mvHi) {
  const vg = String(t.params.vectorGroup || "");
  const m = /^([A-Z]+)(?:\s*)([a-z]+)/.exec(vg.replace(/\d+/g, ""));
  if (!m) return false;
  const hvMV = t.params.hvVoltage >= mvLo && t.params.hvVoltage <= mvHi;
  const lvMV = t.params.lvVoltage >= mvLo && t.params.lvVoltage <= mvHi;
  return hvMV && /N/.test(m[1]) || lvMV && /n/.test(m[2]);
}
function runStationRules(model, o = {}) {
  const issues = model.validate();
  const results = new Map(STATION_RULES.map((r) => [r.id, { id: r.id, group: r.group, title: r.title, status: "pass", details: [] }]));
  const hit = (id, status, detail) => {
    const r = results.get(id);
    if (status === "fail" || status === "warn" && r.status === "pass") r.status = status;
    if (detail) r.details.push(detail);
  };
  const byCode = /* @__PURE__ */ new Map();
  for (const rule of STATION_RULES) {
    for (const c of rule.codes) byCode.set(c, [rule.id, rule.level || "fail"]);
    for (const c of rule.warnCodes || []) byCode.set(c, [rule.id, "warn"]);
  }
  for (const i of issues) {
    const m = byCode.get(i.code);
    if (m) hit(m[0], m[1], i.message);
    else if (i.level === "error") hit("L4", "fail", i.message);
  }
  if (o.rawLayout) for (const msg of short(unknownLayoutFields(o.rawLayout), 12)) hit("L4", "fail", msg);
  const eq = [...model.equipment.values()];
  const types2 = new Set(listEquipmentTypes().map((d) => d.type));
  const used = [...new Set(eq.map((e) => e.type))];
  if (results.get("L1").status === "pass") results.get("L1").details.push(`${eq.length} pieces of equipment, ${used.length} library types: ${used.filter((t) => types2.has(t)).join(", ")}`);
  const topo = model.topology();
  const storages = eq.filter((e) => e.role === "storage");
  const signatures = /* @__PURE__ */ new Map();
  const p3 = [];
  const p4 = [];
  const steps = /* @__PURE__ */ new Map();
  for (const s of storages) {
    if (!topo.energized.has(s)) continue;
    const p = pathToGrid(topo, s);
    if (!p.reachesGrid) continue;
    const r = checkPath(p);
    p3.push(...r.p3);
    p4.push(...r.p4);
    const sig = signature(p);
    if (!signatures.has(sig)) signatures.set(sig, { example: p.nodes.map((n) => n.id).join(" \u2192 "), count: 0 });
    signatures.get(sig).count++;
    const st = voltageSteps(p);
    steps.set(st, (steps.get(st) || 0) + 1);
  }
  const checked = [...signatures.values()].reduce((a, v) => a + v.count, 0);
  if (!storages.length || !checked) {
    for (const id of ["P3", "P4"]) {
      results.get(id).status = "skip";
      results.get(id).details.push(storages.length ? "No battery reaches the grid yet (see P1)." : "No battery in this station.");
    }
  }
  for (const d of short(p3)) hit("P3", "fail", d);
  for (const d of short(p4)) hit("P4", "fail", d);
  if (checked && !p3.length) for (const [sig, v] of signatures) results.get("P3").details.push(`${v.count} path${v.count > 1 ? "s" : ""}: ${sig} (for example ${v.example})`);
  if (checked && !p4.length) for (const [st, n] of steps) results.get("P4").details.push(`${n} path${n > 1 ? "s" : ""}: ${st}`);
  const noBreaker = [];
  for (const conv of eq.filter((e) => e.role === "converter")) {
    if (!topo.energized.has(conv)) continue;
    const p = pathToGrid(topo, conv);
    if (!p.reachesGrid) continue;
    const ok = p.conns.some((c) => c.from.inst.breakers.has(c.from.port) || c.to.inst.breakers.has(c.to.port));
    if (!ok) noBreaker.push(`${conv.id} (${conv.def.name}): no breaker on ${p.nodes.map((n) => n.id).join(" \u2192 ")}`);
  }
  for (const d of short(noBreaker)) hit("P5", "fail", d);
  if (!noBreaker.length) {
    const n = eq.filter((e) => e.role === "converter" && topo.energized.has(e)).length;
    if (n) results.get("P5").details.push(`${n} converter${n > 1 ? "s" : ""} switched by a breaker`);
    else {
      results.get("P5").status = "skip";
      results.get("P5").details.push("No converter connected to the grid.");
    }
  }
  const mvLo = 1e3, mvHi = 52e3;
  const tx = eq.filter((e) => e.role === "transformer");
  const main = tx.filter((t) => t.params.hvVoltage > mvHi && t.params.lvVoltage >= mvLo);
  if (!main.length) {
    results.get("G2").status = "skip";
    results.get("G2").details.push("No main transformer: the MV network belongs to the grid, which grounds it.");
  } else {
    const mvTx = tx.filter((t) => t.params.hvVoltage >= mvLo && t.params.hvVoltage <= mvHi || t.params.lvVoltage >= mvLo && t.params.lvVoltage <= mvHi);
    const grounded = mvTx.filter((t) => mvWindingGrounded(t, mvLo, mvHi));
    const gts = eq.filter((e) => e.type === "grounding-transformer" && topo.energized.has(e));
    if (gts.length) results.get("G2").details.push(`Grounding transformer ${gts.map((g) => g.id).join(", ")} with ${gts.map((g) => `${g.params.faultCurrentA} A`).join(", ")} neutral resistor`);
    else if (grounded.length) results.get("G2").details.push(`Grounded star point: ${grounded.map((t) => `${t.id} (${t.params.vectorGroup})`).join(", ")}`);
    else hit("G2", "warn", `Every MV winding is delta (${main.map((t) => `${t.id} ${t.params.vectorGroup}`).join(", ")}) and there is no grounding transformer: an earth fault cannot be found or limited.`);
  }
  const conns = model.connections.filter((c) => c.valid);
  const note = (id, text) => {
    const r = results.get(id);
    if (r.status === "pass" && !r.details.length) r.details.push(text);
  };
  const kinds = { dc: 0, ac: 0, data: 0 };
  for (const c of conns) kinds[c.kind] = (kinds[c.kind] || 0) + 1;
  note("C1", `${conns.length} connections: ${kinds.dc} DC, ${kinds.ac} AC, ${kinds.data} data`);
  const grids = eq.filter((e) => e.role === "grid");
  note("P1", grids.length ? `Grid ${grids[0].id} at ${kv(grids[0].params.voltage)}; all power equipment connected` : "");
  note("P2", `${storages.length} batteries, ${eq.filter((e) => e.role === "converter" && e.electrical.needsStorage !== false && [...e.ports.values()].some((p) => p.kind === "dc")).length} PCS with batteries`);
  return [...results.values()].map((r) => ({ ...r, details: r.details.filter(Boolean) }));
}
function rulesMarkdown() {
  const rows = [];
  for (const [g, gname] of Object.entries(RULE_GROUPS)) {
    rows.push(`
### ${gname}
`, "| Rule | What is checked | Why |", "|---|---|---|");
    for (const r of STATION_RULES.filter((x) => x.group === g)) rows.push(`| ${r.id} | ${r.title}${r.level === "warn" || !r.codes.length && r.warnCodes ? " *(warning)*" : ""} | ${r.explain} |`);
  }
  return rows.join("\n");
}

// src/sim/Simulator.js
var EPS = 1e-6;
var nowMs = () => globalThis.performance?.now ? globalThis.performance.now() : Date.now();
var Simulator = class {
  /**
   * @param {import('../core/model.js').StationModel} model
   * @param {object} [control] initial control settings (see setControl)
   */
  constructor(model, control = {}) {
    this.model = model;
    this.speed = control.speed ?? 60;
    this.hour = control.startHour ?? 12;
    this.control = { strategy: "manual", mode: "idle", ...model.control, ...control };
    this.openPorts = new Set(control.openBreakers || model.control.openBreakers || []);
    this.f0 = 50;
    this.f = 50;
    this._fNoise = 0;
    this._fEvent = -1;
    this._corr = 0;
    this.Ptarget = 0;
    this.Pcmd = 0;
    this.time = 0;
    this.energy = { importedMWh: 0, exportedMWh: 0 };
    this.summary = null;
    this.alarms = [];
    this.earthFault = null;
    this.faultRecords = 0;
    this._initStates();
    this.rebuild();
    this.step(0);
  }
  _initStates() {
    for (const e of this.model.equipment.values()) {
      const el = e.electrical;
      switch (e.role) {
        case "storage":
          e.state = { soc: clamp(el.soc0 ?? this.control.soc ?? 0.6, 0, 1), Pdc: 0, Vdc: 0, Idc: 0, limD: 0, limC: 0, tempC: 25, status: "ok" };
          break;
        case "converter":
          e.state = { P: 0, Q: 0, Pcmd: 0, Qcmd: 0, Pdc: 0, loss: 0, I: 0, limD: 0, limC: 0, limited: false, running: false, storages: [], status: "ok" };
          break;
        case "transformer":
          e.state = { P: 0, Q: 0, S: 0, loss: 0, loading: 0, I: 0, status: "ok" };
          break;
        case "grid":
          this.f0 = el.frequency || 50;
          this.f = this.f0;
          e.state = { P: 0, Q: 0, I: 0, status: "ok" };
          break;
        default:
          e.state = { P: 0, Q: 0, status: "ok" };
      }
      e.state.energized = false;
      e.state.ports = {};
    }
    for (const c of this.model.connections) c.flow = { P: 0, Q: 0, I: 0, V: c.voltage || 0, loss: 0, loading: 0, Ppar: 0, Qpar: 0 };
  }
  /** Recomputes the network after a breaker change. */
  rebuild() {
    this.topo = this.model.topology(this.openPorts);
    const { children, parent, energized } = this.topo;
    for (const e of this.model.equipment.values()) e.state.energized = energized.has(e) || (e.role === "controller" || e.role === "passive");
    for (const c of this.model.connections) {
      if (!c.valid) continue;
      const tree = parent.get(c.from.inst) === c || parent.get(c.to.inst) === c;
      c.flow.inTree = tree;
      c.flow.childIsFrom = parent.get(c.from.inst) === c;
      c.flow.energized = c.kind === "data" ? true : tree && energized.has(c.from.inst);
      if (!c.flow.energized) Object.assign(c.flow, { P: 0, Q: 0, I: 0, loss: 0, loading: 0, Ppar: 0, Qpar: 0 });
    }
    for (const conv of this.model.byRole("converter")) {
      const found = [];
      const stack = [...children.get(conv) || []].filter((c) => c.kind === "dc");
      while (stack.length) {
        const c = stack.pop();
        const child = parent.get(c.from.inst) === c ? c.from.inst : c.to.inst;
        if (child.role === "storage") found.push(child);
        else if (child.role === "bus") stack.push(...children.get(child).filter((x) => x.kind === "dc"));
      }
      conv.state.storages = found;
    }
    for (const s of this.model.byRole("storage")) s.state.owner = null;
    for (const conv of this.model.byRole("converter")) for (const s of conv.state.storages) s.state.owner = conv;
    const ems = this.model.byRole("controller")[0] || null;
    this.ems = ems;
    const linked = ems ? this.model.controlledBy(ems) : null;
    this.converters = this.model.byRole("converter");
    for (const c of this.converters) c.state.controlled = !ems || linked.has(c) || this.model.control.autoLink !== false;
    this.rated = this.converters.reduce((a, c) => a + (c.electrical.pMaxMW ?? c.electrical.ratedMVA ?? 0), 0);
  }
  /** Changes control settings, e.g. { strategy:'manual', mode:'discharge', powerMW: 8 }. */
  setControl(c) {
    Object.assign(this.control, c);
    if ("speed" in c) this.speed = c.speed;
    if ("hour" in c) this.hour = c.hour;
  }
  /** Opens or closes the breaker at a port ("SWG", "f1"). */
  setBreaker(id, port, closed2) {
    const k2 = `${id}.${port}`;
    if (closed2) this.openPorts.delete(k2);
    else this.openPorts.add(k2);
    this.rebuild();
  }
  isBreakerClosed(id, port) {
    return !this.openPorts.has(`${id}.${port}`);
  }
  /** Sets the state of charge of all batteries (0..1) or of one battery. */
  setSOC(soc, id) {
    for (const s of this.model.byRole("storage")) if (!id || s.id === id) s.state.soc = clamp(soc, 0, 1);
  }
  /**
   * Starts a single-phase earth fault on a MV feeder cable. Needs a grounding
   * transformer on the switchgear: the fault current flows back through its
   * neutral resistor, the feeder relay (51N) sees it and trips the feeder
   * breaker after o.tripAfter real seconds (default 3, slowed down to watch).
   * Returns false when the station has no energised grounding transformer.
   */
  triggerEarthFault(o = {}) {
    const gt = [...this.model.equipment.values()].find((g) => g.type === "grounding-transformer" && g.state.energized);
    if (!gt) return false;
    const c = this.model.connections.find((x) => x.valid && x.kind !== "data" && (x.from.inst === gt || x.to.inst === gt));
    if (!c) return false;
    const swg = c.from.inst === gt ? c.to.inst : c.from.inst;
    const feeders = [...swg.ports.keys()].filter((k2) => /^f\d+$/.test(k2) && (swg.links.get(k2) || []).length && this.isBreakerClosed(swg.id, k2));
    const port = o.port && swg.ports.has(o.port) ? o.port : feeders[0];
    if (!port) return false;
    this.clearEarthFault();
    this.faultRecords = (this.faultRecords || 0) + 1;
    this.earthFault = { id: swg.id, port, gt: gt.id, phase: o.phase || "A", t: 0, start: nowMs(), tripAfter: o.tripAfter ?? 3, tripped: false, current: gt.electrical.faultCurrentA || 400 };
    gt.state.status = "fault";
    return true;
  }
  /** Ends an earth fault and closes the feeder breaker it tripped. */
  clearEarthFault() {
    const ef = this.earthFault;
    if (ef && ef.tripped) this.setBreaker(ef.id, ef.port, true);
    if (ef) {
      const gt = this.model.get(ef.gt);
      if (gt) gt.state.status = "ok";
    }
    this.earthFault = null;
  }
  _earthFaultStep(dt) {
    const ef = this.earthFault;
    if (!ef || ef.tripped) return;
    ef.t = dt > 0 ? (nowMs() - ef.start) / 1e3 : ef.t;
    if (ef.t >= ef.tripAfter) {
      ef.tripped = true;
      ef.trippedAt = this.time;
      const gt = this.model.get(ef.gt);
      if (gt) gt.state.status = "ok";
      this.setBreaker(ef.id, ef.port, false);
    }
  }
  /** Starts a grid frequency dip (for the frequency strategy). */
  triggerFrequencyEvent(depthHz = 0.25) {
    this._fEvent = 0;
    this._fDepth = depthHz;
  }
  _frequency(dt) {
    this._fNoise += ((Math.random() - 0.5) * 0.05 - this._fNoise) * Math.min(1, dt * 0.6);
    let fe = 0;
    if (this._fEvent >= 0) {
      const t = this._fEvent += dt;
      const d = this._fDepth || 0.25;
      fe = t < 1.5 ? -d * t / 1.5 : t < 10 ? -d + (d - 0.05) * ((t - 1.5) / 8.5) : t < 20 ? -0.05 * (1 - (t - 10) / 10) : 0;
      if (t >= 20) this._fEvent = -1;
    }
    this.f = this.f0 + this._fNoise + fe;
  }
  /**
   * Advances the simulation.
   * @param {number} dt real seconds since the last step
   */
  step(dt) {
    const dts = dt * this.speed;
    const hours = dts / 3600;
    this.time += dts;
    this.hour = (this.hour + hours) % 24;
    this._frequency(dt);
    this._earthFaultStep(dt);
    const storages = this.model.byRole("storage");
    const socAvg = this._avgSOC(storages);
    const strat = getStrategy(this.control.strategy);
    const ctx = { hour: this.hour, f: this.f, f0: this.f0, ratedMW: this.rated, soc: socAvg };
    const target = strat.target(ctx, this.control) || 0;
    const rate = (this.control.strategy === "frequency" ? 3 : 0.8) * Math.max(this.rated, 0.1);
    this.Ptarget += clamp(target - this.Ptarget, -rate * dt, rate * dt);
    const Qtarget = this.control.qMvar || 0;
    const convs = this.converters.filter((c) => c.state.energized && c.state.controlled);
    for (const c of this.converters) this._convLimits(c);
    const cap = convs.reduce((a, c) => ({ d: a.d + c.state.limD, c: a.c + c.state.limC }), { d: 0, c: 0 });
    let Pcmd = 0;
    if (Math.abs(this.Ptarget) > EPS && this.summary) {
      const lastP = this.summary.P;
      const sat = this.Ptarget > 0 && this.Pcmd >= cap.d - EPS || this.Ptarget < 0 && this.Pcmd <= -cap.c + EPS;
      if (!sat) this._corr += (this.Ptarget - lastP) * Math.min(1, dt * 1.5);
      const lim = 0.15 * Math.max(this.rated, 0.1) + 0.5;
      this._corr = clamp(this._corr, -lim, lim);
      Pcmd = clamp(this.Ptarget + this._corr, -cap.c, cap.d);
    } else {
      this._corr = 0;
    }
    this.Pcmd = Pcmd;
    const qCapable = convs.filter((c) => Math.abs(c.state.P) > 1e-3 || Math.abs(Pcmd) > EPS || c.electrical.needsStorage === false);
    let Qcmd = 0;
    if (qCapable.length && this.summary && this.control.holdQ !== false) {
      this._corrQ = clamp((this._corrQ || 0) + (Qtarget - this.summary.Q) * Math.min(1, dt * 1.5), -(0.4 * this.rated + 1), 0.4 * this.rated + 1);
      Qcmd = Qtarget + this._corrQ;
    } else {
      this._corrQ = 0;
      Qcmd = qCapable.length ? Qtarget : 0;
    }
    this.Qcmd = Qcmd;
    this._dispatch(convs, Pcmd, Qcmd, qCapable);
    for (const c of this.converters) if (!c.state.energized || !c.state.controlled) {
      c.state.Pcmd = 0;
      c.state.Qcmd = 0;
    }
    for (const c of this.converters) this._convStep(c, dt);
    for (const s of storages) this._storageStep(s, dts);
    this._sweep();
    this._summarise(storages, hours);
    return this.summary;
  }
  _avgSOC(storages) {
    let a = 0;
    let w = 0;
    for (const s of storages) {
      a += s.state.soc * (s.electrical.energyMWh || 1);
      w += s.electrical.energyMWh || 1;
    }
    return w ? a / w : 0;
  }
  _convLimits(c) {
    const el = c.electrical;
    const st = c.state;
    const pMax = el.pMaxMW ?? el.ratedMVA ?? 0;
    const eta = el.eta ?? 0.985;
    if (!st.energized) {
      st.limD = st.limC = 0;
      return;
    }
    if (el.needsStorage === false || !st.storages.length) {
      st.limD = el.needsStorage === false ? pMax : 0;
      st.limC = el.needsStorage === false ? pMax : 0;
      return;
    }
    let d = 0;
    let ch = 0;
    for (const s of st.storages) {
      d += s.state.limD;
      ch += s.state.limC;
    }
    st.limD = Math.min(pMax, d * eta);
    st.limC = Math.min(pMax, ch / eta);
  }
  _dispatch(convs, P, Q, qPool = convs) {
    for (const c of convs) {
      c.state.Pcmd = 0;
      c.state.Qcmd = 0;
    }
    if (Math.abs(P) > EPS) {
      const dis = P > 0;
      let left = Math.abs(P);
      let pool = convs.filter((c) => (dis ? c.state.limD : c.state.limC) > EPS && c.state.storages.length);
      for (let pass = 0; pass < 4 && left > EPS && pool.length; pass++) {
        const w = pool.map((c) => {
          const soc = this._avgSOC(c.state.storages);
          return (dis ? c.state.limD : c.state.limC) * ((dis ? soc : 1 - soc) + 0.05);
        });
        const sw = w.reduce((a, b) => a + b, 0) || 1;
        const next = [];
        let used = 0;
        pool.forEach((c, i) => {
          const lim = dis ? c.state.limD : c.state.limC;
          const have = Math.abs(c.state.Pcmd);
          const want = have + left * w[i] / sw;
          const got = Math.min(lim, want);
          used += got - have;
          c.state.Pcmd = dis ? got : -got;
          if (got < lim - EPS) next.push(c);
        });
        left -= used;
        pool = next;
      }
    }
    if (Math.abs(Q) > EPS && qPool.length) {
      const qcap = qPool.map((c) => c.electrical.qMaxMvar ?? c.electrical.ratedMVA ?? 0);
      const sq = qcap.reduce((a, b) => a + b, 0) || 1;
      qPool.forEach((c, i) => {
        c.state.Qcmd = clamp(Q * qcap[i] / sq, -qcap[i], qcap[i]);
      });
    }
  }
  _convStep(c, dt) {
    const el = c.electrical;
    const st = c.state;
    const Sn = el.ratedMVA || el.pMaxMW || 1;
    const rate = Sn * 2.5 * Math.max(dt, 0);
    let Pt = st.energized ? st.Pcmd : 0;
    let Qt = st.energized ? st.Qcmd : 0;
    st.P += clamp(Pt - st.P, -rate, rate);
    st.Q += clamp(Qt - st.Q, -rate, rate);
    if (el.needsStorage !== false) st.P = clamp(st.P, -st.limC, st.limD);
    if (!st.energized) {
      st.P = 0;
      st.Q = 0;
    }
    const qMax = Math.sqrt(Math.max(0, Sn * Sn - st.P * st.P));
    st.Q = clamp(st.Q, -qMax, qMax);
    const S = Math.hypot(st.P, st.Q);
    st.running = st.energized && S > 1e-4;
    st.loss = st.running ? 1e3 * Sn * (1 - (el.eta ?? 0.985)) * (0.1 + 0.9 * (S / Sn) ** 2) : 0;
    st.limited = st.running && (st.Pcmd > 0 && st.Pcmd >= st.limD - 1e-3 && st.limD < (el.pMaxMW ?? Sn) - 1e-3 || st.Pcmd < 0 && -st.Pcmd >= st.limC - 1e-3 && st.limC < (el.pMaxMW ?? Sn) - 1e-3);
    if (el.needsStorage === false || !st.storages.length) {
      st.Pdc = 0;
      st.Pac = st.P - st.loss / 1e3;
    } else {
      st.Pdc = st.P + st.loss / 1e3;
      st.Pac = st.P;
      const dis = st.Pdc > 0;
      const list = st.storages;
      const w = list.map((s) => (dis ? s.state.limD : s.state.limC) + 1e-9);
      const sw = w.reduce((a, b) => a + b, 0);
      list.forEach((s, i) => {
        s.state.Pdc = st.Pdc * w[i] / sw;
      });
    }
    st.status = !st.energized ? "off" : st.limited ? "limit" : "ok";
  }
  _storageStep(s, dts) {
    const el = s.electrical;
    const st = s.state;
    if (!st.owner || !st.energized) st.Pdc = 0;
    const n = el.cellsSeries || 416;
    const Voc = n * (el.ocv ? el.ocv(st.soc) : cellOCV(st.soc, el.chemistry));
    const R = el.rOhm ?? 0.01;
    const Pw = st.Pdc * 1e6;
    let disc = Voc * Voc - 4 * R * Pw;
    if (disc < 0) disc = 0;
    let I = R > 0 ? (Voc - Math.sqrt(disc)) / (2 * R) : Pw / Voc;
    const Ah0 = (el.energyMWh || 1) * 1e6 / (el.vNom || Voc || 1);
    if (dts > 0) {
      const iMax = (st.soc - (el.socMin ?? 0.05) + 1e-3) * Ah0 * 3600 / dts;
      const iMin = -(((el.socMax ?? 0.95) + 1e-3 - st.soc) * Ah0 * 3600) / dts;
      if (I > iMax || I < iMin) {
        I = clamp(I, Math.min(0, iMin), Math.max(0, iMax));
        st.Pdc = (Voc - I * R) * I / 1e6;
      }
    }
    st.Idc = I;
    st.Vdc = Voc - I * R;
    st.Voc = Voc;
    const Ah = (el.energyMWh || 1) * 1e6 / (el.vNom || Voc || 1);
    st.soc = clamp(st.soc - I * dts / 3600 / Ah, 0, 1);
    const pMax = el.pMaxMW || 1;
    const socMin = el.socMin ?? 0.05;
    const socMax = el.socMax ?? 0.95;
    st.limD = pMax * clamp((st.soc - socMin) / 0.02, 0, 1);
    st.limC = pMax * clamp((socMax - st.soc) / 0.02, 0, 1);
    const Irated = pMax * 1e6 / (el.vNom || Voc);
    const Tss = 25 + 10 * (I / Irated) ** 2;
    st.tempC += (Tss - st.tempC) * (1 - Math.exp(-dts / 900));
    st.cRate = Math.abs(st.Pdc) / (el.energyMWh || 1);
    st.energyMWh = st.soc * (el.energyMWh || 0);
    st.status = !st.energized ? "off" : st.soc <= socMin + 2e-3 || st.soc >= socMax - 2e-3 ? "limit" : "ok";
  }
  _sweep() {
    const { order, parent, children } = this.topo;
    const up2 = /* @__PURE__ */ new Map();
    for (let k2 = order.length - 1; k2 >= 0; k2--) {
      const n = order[k2];
      const st = n.state;
      st.ports = {};
      if (!st.energized) {
        up2.set(n, { P: 0, Q: 0, V: 0 });
        continue;
      }
      let P = 0;
      let Q = 0;
      let Pdc = 0;
      let vdc = 0;
      let wdc = 0;
      for (const c of children.get(n)) {
        const f = c.flow;
        const childIsFrom = parent.get(c.from.inst) === c;
        const portHere = childIsFrom ? c.to.port : c.from.port;
        const pin = f.Ppar;
        if (c.kind === "dc") {
          Pdc += pin;
          vdc += f.V * Math.abs(f.I) + 1e-9 * f.V;
          wdc += Math.abs(f.I) + 1e-9;
        } else {
          P += pin;
          Q += f.Qpar;
        }
        st.ports[portHere] = { P: -pin, Q: c.kind === "dc" ? 0 : -f.Qpar, I: f.I, V: f.V };
      }
      let Pu = 0;
      let Qu = 0;
      let V = 0;
      const el = n.electrical;
      switch (n.role) {
        case "storage":
          Pu = st.Pdc;
          Qu = 0;
          V = st.Vdc;
          break;
        case "converter":
          Pu = (st.Pac ?? st.P) + P;
          Qu = st.Q + Q;
          break;
        case "transformer": {
          const Sn = el.ratedMVA || 1;
          const S = Math.hypot(P, Q);
          const loss = ((el.noLoadKW ?? 76e-5 * Sn * 1e3) + (el.loadLossKW ?? 75e-4 * Sn * 1e3) * (S / Sn) ** 2) / 1e3;
          Pu = P - loss;
          Qu = Q - ((el.i0 ?? 5e-3) * Sn + (el.uk ?? 0.07) * S * S / Sn);
          Object.assign(st, { P: Pu, Q: Qu, S: Math.hypot(Pu, Qu), loss: loss * 1e3, loading: S / Sn });
          st.status = st.loading > 1 ? "fault" : st.loading > 0.9 ? "limit" : "ok";
          break;
        }
        case "load":
          Pu = P + Pdc - (el.pKW || 0) / 1e3;
          Qu = Q - (el.qKvar || 0) / 1e3;
          st.P = (el.pKW || 0) / 1e3;
          st.Q = (el.qKvar || 0) / 1e3;
          break;
        case "grid":
          st.P = P + Pdc;
          st.Q = Q;
          break;
        default:
          Pu = P + Pdc;
          Qu = Q;
          if (wdc > 0) V = vdc / wdc;
          st.P = Pu;
          st.Q = Qu;
      }
      up2.set(n, { P: Pu, Q: Qu, V });
      const pc = parent.get(n);
      if (pc) {
        const f = pc.flow;
        const childIsFrom = pc.from.inst === n;
        const portHere = childIsFrom ? pc.from.port : pc.to.port;
        const v = pc.kind === "dc" ? V || pc.voltage : n.ports.get(portHere).voltage;
        const I = pc.kind === "dc" ? Pu * 1e6 / Math.max(v, 1) : Math.hypot(Pu, Qu) * 1e6 / (SQRT3 * v);
        const loss = (pc.kind === "dc" ? 2 : 3) * I * I * pc.resistance / 1e6;
        f.V = v;
        f.I = I;
        f.loss = loss * 1e3;
        f.loading = pc.conductor.ampacity ? Math.abs(I) / pc.conductor.ampacity : 0;
        f.Ppar = Pu - loss;
        f.Qpar = Qu;
        const Pmid = Pu - loss / 2;
        f.P = childIsFrom ? Pmid : -Pmid;
        f.Q = childIsFrom ? Qu : -Qu;
        st.ports[portHere] = { P: Pu, Q: pc.kind === "dc" ? 0 : Qu, I, V: v };
        st.flowUp = { P: Pu, Q: Qu, I, V: v };
      }
    }
  }
  _summarise(storages, hours) {
    const grids = this.model.byRole("grid").filter((g) => g.state.energized);
    const P = grids.reduce((a, g) => a + g.state.P, 0);
    const Q = grids.reduce((a, g) => a + g.state.Q, 0);
    const gv = grids[0]?.electrical.voltage || 35e3;
    const I = Math.hypot(P, Q) * 1e6 / (SQRT3 * gv);
    for (const g of grids) g.state.I = I;
    if (P > 0) this.energy.exportedMWh += P * hours;
    else this.energy.importedMWh -= P * hours;
    const losses = { pcs: 0, transformer: 0, cable: 0, aux: 0 };
    for (const e of this.model.equipment.values()) {
      if (e.role === "converter") losses.pcs += e.state.loss / 1e3;
      if (e.role === "transformer" && e.state.energized) losses.transformer += e.state.loss / 1e3;
      if (e.role === "load" && e.state.energized) losses.aux += (e.electrical.pKW || 0) / 1e3;
    }
    for (const c of this.model.connections) if (c.flow && c.flow.energized && c.kind !== "data") losses.cable += (c.flow.loss || 0) / 1e3;
    losses.total = losses.pcs + losses.transformer + losses.cable + losses.aux;
    const rated = storages.reduce((a, s) => a + (s.electrical.energyMWh || 0), 0);
    const stored = storages.reduce((a, s) => a + s.state.soc * (s.electrical.energyMWh || 0), 0);
    const alarms = [];
    for (const c of this.model.connections) if (c.flow?.loading > 1) alarms.push({ level: "alarm", ids: [c.from.id, c.to.id], message: `Cable ${c.id} overloaded: ${Math.round(c.flow.loading * 100)} %` });
    for (const e of this.model.equipment.values()) {
      if (e.role === "transformer" && e.state.loading > 1) alarms.push({ level: "alarm", ids: [e.id], message: `${e.id} overloaded: ${Math.round(e.state.loading * 100)} %` });
      if (e.role === "storage" && e.state.energized) {
        if (e.state.soc <= (e.electrical.socMin ?? 0.05) + 2e-3) alarms.push({ level: "note", ids: [e.id], message: `${e.id} is empty (SOC at the lower limit)` });
        if (e.state.soc >= (e.electrical.socMax ?? 0.95) - 2e-3) alarms.push({ level: "note", ids: [e.id], message: `${e.id} is full (SOC at the upper limit)` });
      }
    }
    const ef = this.earthFault;
    if (ef) alarms.push({ level: "alarm", ids: [ef.id, ef.gt], message: ef.tripped ? `Earth fault on ${ef.id}.${ef.port} cleared: the feeder breaker tripped` : `Earth fault on ${ef.id}.${ef.port}: ${Math.round(ef.current)} A in the neutral resistor` });
    for (const k2 of this.openPorts) alarms.push({ level: "note", ids: [k2.split(".")[0]], message: `Breaker ${k2} is open` });
    const off = this.model.byRole("converter").filter((c) => !c.state.energized).length;
    if (off) alarms.push({ level: "note", ids: [], message: `${off} PCS without grid voltage` });
    this.alarms = alarms;
    this.summary = {
      P,
      Q,
      S: Math.hypot(P, Q),
      pf: Math.hypot(P, Q) > 0.01 ? Math.abs(P) / Math.hypot(P, Q) : null,
      I,
      f: this.f,
      hour: this.hour,
      target: this.Ptarget,
      soc: this._avgSOC(storages),
      energyMWh: stored,
      energyRatedMWh: rated,
      ratedMW: this.rated,
      losses,
      imported: this.energy.importedMWh,
      exported: this.energy.exportedMWh,
      roundTrip: this.energy.importedMWh > 0.05 && this.energy.exportedMWh > 0.05 ? this.energy.exportedMWh / this.energy.importedMWh : null,
      mode: P > 5e-3 ? "discharge" : P < -5e-3 ? "charge" : "idle",
      alarms
    };
  }
};

// src/three/materials.js
import * as THREE2 from "three";
function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
function noiseTex(n, rgb, amp) {
  const c = canvas(n, n);
  const g = c.getContext("2d");
  const d = g.createImageData(n, n);
  let seed = 12345;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < n * n; i++) {
    const v = (rnd() - 0.5) * amp + (rnd() < 0.02 ? -amp : 0);
    d.data[i * 4] = rgb[0] + v;
    d.data[i * 4 + 1] = rgb[1] + v;
    d.data[i * 4 + 2] = rgb[2] + v;
    d.data[i * 4 + 3] = 255;
  }
  g.putImageData(d, 0, 0);
  const t = new THREE2.CanvasTexture(c);
  t.colorSpace = THREE2.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE2.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
function heightCanvas(w, h, fn) {
  const c = canvas(w, h);
  const g = c.getContext("2d");
  g.fillStyle = "#808080";
  g.fillRect(0, 0, w, h);
  fn(g, w, h);
  return c;
}
function normalFrom(hc, str = 2) {
  const w = hc.width;
  const h = hc.height;
  const src = hc.getContext("2d").getImageData(0, 0, w, h).data;
  const c = canvas(w, h);
  const g = c.getContext("2d");
  const d = g.createImageData(w, h);
  const H = (x, y) => src[((y + h) % h * w + (x + w) % w) * 4] / 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * str;
      const dy = (H(x, y + 1) - H(x, y - 1)) * str;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      d.data[i] = (-dx / l * 0.5 + 0.5) * 255;
      d.data[i + 1] = (dy / l * 0.5 + 0.5) * 255;
      d.data[i + 2] = (1 / l * 0.5 + 0.5) * 255;
      d.data[i + 3] = 255;
    }
  }
  g.putImageData(d, 0, 0);
  const t = new THREE2.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE2.RepeatWrapping;
  return t;
}
var seed2 = 99;
var rnd2 = () => (seed2 = seed2 * 16807 % 2147483647) / 2147483647;
var NORMALS = {
  // corrugated steel wall (4 waves per texture width)
  corr: () => normalFrom(heightCanvas(128, 8, (g, w) => {
    for (let x = 0; x < w; x++) {
      const v = Math.round(128 + 100 * Math.sin(x / w * Math.PI * 2 * 4));
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x, 0, 1, 8);
    }
  }), 3),
  // ventilation louvers (8 blades per texture height)
  louver: () => normalFrom(heightCanvas(8, 128, (g, w, h) => {
    for (let y = 0; y < h; y++) {
      const t = y % 16 / 16;
      const v = Math.round(t < 0.7 ? 60 + 190 * t / 0.7 : 250 - 190 * (t - 0.7) / 0.3);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(0, y, w, 1);
    }
  }), 4),
  // brushed metal
  brush: () => normalFrom(heightCanvas(256, 256, (g, w, h) => {
    for (let i = 0; i < 1400; i++) {
      const v = 110 + rnd2() * 40;
      g.fillStyle = `rgba(${v},${v},${v},.35)`;
      g.fillRect(rnd2() * w, rnd2() * h, 40 + rnd2() * 120, 1);
    }
  }), 1.2),
  // painted steel
  paint: () => normalFrom(heightCanvas(128, 128, (g, w, h) => {
    for (let i = 0; i < 3e3; i++) {
      const v = 118 + rnd2() * 20;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(rnd2() * w, rnd2() * h, 2, 2);
    }
  }), 0.6)
};
var RECIPES = {
  concrete: (L) => ({ map: L.tex("concrete"), roughness: 0.92, metalness: 0 }),
  gravel: (L) => ({ map: L.tex("gravel"), roughness: 1, metalness: 0 }),
  ground: (L) => ({ map: L.tex("ground"), roughness: 1, metalness: 0 }),
  containerWall: (L) => ({ color: 15527660, roughness: 0.42, metalness: 0.35, normalMap: L.normal("corr") }),
  containerEnd: (L) => ({ color: 15133158, roughness: 0.42, metalness: 0.35, normalMap: L.normal("corr") }),
  frame: (L) => ({ color: 14672607, roughness: 0.4, metalness: 0.45, normalMap: L.normal("paint") }),
  cabinet: (L) => ({ color: 13883349, roughness: 0.42, metalness: 0.35, normalMap: L.normal("paint") }),
  cabinetDoor: (L) => ({ color: 14475229, roughness: 0.4, metalness: 0.35, normalMap: L.normal("paint") }),
  vent: (L) => ({ color: 12896711, roughness: 0.45, metalness: 0.4, normalMap: L.normal("louver") }),
  tank: (L) => ({ color: 8227718, roughness: 0.5, metalness: 0.4, normalMap: L.normal("paint") }),
  dark: (L) => ({ color: 2501424, roughness: 0.5, metalness: 0.45, normalMap: L.normal("paint") }),
  darkSteel: () => ({ color: 3159612, roughness: 0.45, metalness: 0.55 }),
  copper: (L) => ({ color: 13666384, roughness: 0.28, metalness: 0.9, normalMap: L.normal("brush") }),
  steel: (L) => ({ color: 10989749, roughness: 0.3, metalness: 0.85, normalMap: L.normal("brush") }),
  rod: () => ({ color: 10134440, roughness: 0.3, metalness: 0.85 }),
  galvanized: (L) => ({ color: 9213595, roughness: 0.4, metalness: 0.75, normalMap: L.normal("brush") }),
  porcelainBrown: () => ({ color: 8010527, roughness: 0.22, metalness: 0.05 }),
  porcelainWhite: () => ({ color: 15263455, roughness: 0.3, metalness: 0.05 }),
  polymer: () => ({ color: 9057572, roughness: 0.4, metalness: 0.05 }),
  insulatorGrey: () => ({ color: 14277846, roughness: 0.3, metalness: 0.05 }),
  handle: () => ({ color: 2237994, roughness: 0.35, metalness: 0.6 }),
  red: () => ({ color: 14165532, roughness: 0.4, metalness: 0.1 }),
  yellow: () => ({ color: 16765471, roughness: 0.45, metalness: 0.1 }),
  black: () => ({ color: 1908514, roughness: 0.5, metalness: 0.1 }),
  cableDC: () => ({ color: 15233052, roughness: 0.45, metalness: 0.05 }),
  cableAC: () => ({ color: 2765368, roughness: 0.5, metalness: 0.05 }),
  cableMV: () => ({ color: 2764595, roughness: 0.5, metalness: 0.05 }),
  wire: () => ({ color: 5922920, roughness: 0.35, metalness: 0.85 }),
  dataLink: () => ({ color: 3120730, roughness: 0.5, metalness: 0.05, emissive: 3120730, emissiveIntensity: 0.4 }),
  glass: () => ({ color: 2240568, roughness: 0.05, metalness: 0.3 }),
  perspex: () => ({ color: 13625072, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.18, depthWrite: false, side: THREE2.DoubleSide }),
  screen: () => ({ color: 993850, roughness: 0.3, metalness: 0.2, emissive: 2789328, emissiveIntensity: 0.6 }),
  screenGreen: () => ({ color: 993850, roughness: 0.3, metalness: 0.2, emissive: 5169290, emissiveIntensity: 0.7 }),
  pole: (L) => ({ map: L.tex("pole"), roughness: 0.85, metalness: 0 }),
  fence: () => ({ color: 10134440, roughness: 0.5, metalness: 0.6, transparent: true, opacity: 0.35, depthWrite: false, side: THREE2.DoubleSide }),
  lowWhite: () => ({ color: 15001572, roughness: 0.55, metalness: 0.2 }),
  lowGrey: () => ({ color: 13225676, roughness: 0.55, metalness: 0.2 }),
  lowTank: () => ({ color: 8227718, roughness: 0.6, metalness: 0.3 }),
  lowDark: () => ({ color: 2896439, roughness: 0.6, metalness: 0.3 }),
  lowConcrete: () => ({ color: 11841962, roughness: 0.95, metalness: 0 }),
  // sub-devices (inside views)
  pcb: () => ({ color: 2059077, roughness: 0.55, metalness: 0.1 }),
  module: (L) => ({ color: 15001834, roughness: 0.45, metalness: 0.3, normalMap: L.normal("paint") }),
  capacitor: () => ({ color: 2972320, roughness: 0.4, metalness: 0.2 }),
  laminate: (L) => ({ color: 5989483, roughness: 0.45, metalness: 0.7, normalMap: L.normal("brush") }),
  pressboard: () => ({ color: 13215595, roughness: 0.8, metalness: 0 }),
  winding: (L) => ({ color: 12085550, roughness: 0.35, metalness: 0.8, normalMap: L.normal("brush") }),
  epoxy: () => ({ color: 9057572, roughness: 0.35, metalness: 0.05 }),
  heatsink: (L) => ({ color: 12174023, roughness: 0.35, metalness: 0.8, normalMap: L.normal("brush") }),
  led: () => ({ color: 993818, roughness: 0.3, metalness: 0.1, emissive: 5169290, emissiveIntensity: 1.2 }),
  ledRed: () => ({ color: 2756367, roughness: 0.3, metalness: 0.1, emissive: 16731486, emissiveIntensity: 1.2 }),
  ledAmber: () => ({ color: 2760463, roughness: 0.3, metalness: 0.1, emissive: 16756782, emissiveIntensity: 1.1 }),
  fiber: () => ({ color: 16747039, roughness: 0.5, metalness: 0.05 }),
  terminal: () => ({ color: 12173508, roughness: 0.6, metalness: 0.05 }),
  terminalBlue: () => ({ color: 3108800, roughness: 0.6, metalness: 0.05 }),
  earthGreen: () => ({ color: 4168250, roughness: 0.5, metalness: 0.05 }),
  phaseA: () => ({ color: 15254042, roughness: 0.45, metalness: 0.05 }),
  phaseB: () => ({ color: 3120708, roughness: 0.45, metalness: 0.05 }),
  phaseC: () => ({ color: 14165532, roughness: 0.45, metalness: 0.05 }),
  silica: () => ({ color: 15237418, roughness: 0.8, metalness: 0 }),
  rubber: () => ({ color: 1382170, roughness: 0.9, metalness: 0 }),
  aluminium: (L) => ({ color: 13159888, roughness: 0.35, metalness: 0.8, normalMap: L.normal("brush") }),
  dial: () => ({ color: 15921902, roughness: 0.4, metalness: 0.05 })
};
var MaterialLibrary = class {
  constructor() {
    this.cache = /* @__PURE__ */ new Map();
    this.textures = /* @__PURE__ */ new Map();
  }
  /** Procedural colour texture by name. */
  tex(name) {
    if (this.textures.has(name)) return this.textures.get(name);
    const recipes = {
      concrete: () => noiseTex(256, [180, 177, 170], 22),
      gravel: () => noiseTex(256, [98, 96, 90], 36),
      ground: () => noiseTex(256, [90, 95, 91], 38),
      pole: () => noiseTex(64, [184, 180, 170], 20)
    };
    const t = recipes[name]();
    this.textures.set(name, t);
    return t;
  }
  /** Procedural normal map by name ('corr', 'louver', 'brush', 'paint'). */
  normal(name) {
    const key = "n:" + name;
    if (this.textures.has(key)) return this.textures.get(key);
    const t = NORMALS[name]();
    this.textures.set(key, t);
    return t;
  }
  /**
   * Returns a shared material by recipe name, or a MeshStandardMaterial for a
   * colour number. Unknown names fall back to a grey material.
   */
  get(name) {
    if (name && name.isMaterial) return name;
    const key = typeof name === "number" ? "c:" + name : name;
    if (this.cache.has(key)) return this.cache.get(key);
    let m;
    if (typeof name === "number") m = new THREE2.MeshStandardMaterial({ color: name, roughness: 0.55, metalness: 0.25 });
    else if (RECIPES[name]) m = new THREE2.MeshStandardMaterial(RECIPES[name](this));
    else m = new THREE2.MeshStandardMaterial({ color: 10134440, roughness: 0.6, metalness: 0.25 });
    m.name = String(key);
    this.cache.set(key, m);
    return m;
  }
  /** Registers your own material under a name, so builders can use it. */
  set(name, material) {
    material.name = name;
    this.cache.set(name, material);
    return material;
  }
  /** Material with text drawn on it (name plates). Cached by text. */
  text(lines, o = {}) {
    const key = "txt:" + JSON.stringify([lines, o]);
    if (this.cache.has(key)) return this.cache.get(key);
    const w = o.w || 512;
    const h = o.h || Math.round(w * (o.aspect || 0.25));
    const c = canvas(w, h);
    const g = c.getContext("2d");
    g.fillStyle = o.bg || "#c9ccc8";
    g.fillRect(0, 0, w, h);
    if (o.border !== false) {
      g.strokeStyle = o.fg || "#222";
      g.lineWidth = Math.max(2, h / 40);
      g.strokeRect(3, 3, w - 6, h - 6);
    }
    g.fillStyle = o.fg || "#1c1c1c";
    const size = o.size || Math.round(h / (lines.length + 1.4));
    lines.forEach((l, i) => {
      g.font = (i === 0 ? "700 " : "500 ") + size + 'px Barlow, "Segoe UI", Arial, sans-serif';
      g.textAlign = o.center ? "center" : "left";
      g.fillText(l, o.center ? w / 2 : w * 0.06, (i + 1) * h / (lines.length + 0.6));
    });
    const t = new THREE2.CanvasTexture(c);
    t.colorSpace = THREE2.SRGBColorSpace;
    t.anisotropy = 4;
    const m = new THREE2.MeshStandardMaterial({ map: t, roughness: 0.45, metalness: 0.3 });
    m.name = key;
    this.cache.set(key, m);
    return m;
  }
  /** The yellow high-voltage warning sign. */
  sign() {
    if (this.cache.has("sign")) return this.cache.get("sign");
    const c = canvas(128, 112);
    const g = c.getContext("2d");
    g.fillStyle = "#ffd21f";
    g.strokeStyle = "#111";
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(64, 8);
    g.lineTo(122, 106);
    g.lineTo(6, 106);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = "#111";
    g.beginPath();
    g.moveTo(70, 34);
    g.lineTo(52, 70);
    g.lineTo(66, 70);
    g.lineTo(56, 96);
    g.lineTo(80, 60);
    g.lineTo(66, 60);
    g.lineTo(76, 34);
    g.closePath();
    g.fill();
    const t = new THREE2.CanvasTexture(c);
    t.colorSpace = THREE2.SRGBColorSpace;
    const m = new THREE2.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.1, roughness: 0.4 });
    m.name = "sign";
    this.cache.set("sign", m);
    return m;
  }
  dispose() {
    for (const m of this.cache.values()) {
      m.map?.dispose();
      m.dispose();
    }
    for (const t of this.textures.values()) t.dispose();
    this.cache.clear();
    this.textures.clear();
  }
};

// src/three/Builder.js
import * as THREE3 from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
var UP = new THREE3.Vector3(0, 1, 0);
function scaleUV(geo, u, v) {
  const uv = geo.attributes.uv;
  if (!uv) return geo;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
  uv.needsUpdate = true;
  return geo;
}
var Builder = class {
  /**
   * @param {import('./materials.js').MaterialLibrary} materials
   * @param {'high'|'medium'|'low'} level
   */
  constructor(materials, level = "medium") {
    this.materials = materials;
    this.level = level;
    this.root = new THREE3.Group();
    this.base = this.root;
    this.THREE = THREE3;
    this._marks = [];
  }
  get high() {
    return this.level === "high";
  }
  get low() {
    return this.level === "low";
  }
  /** Radial segments adapted to the level. */
  seg(n) {
    if (this.level === "high") return n;
    if (this.level === "medium") return Math.max(8, Math.round(n * 0.6));
    return Math.max(6, Math.round(n * 0.35));
  }
  mat(m) {
    return this.materials.get(m);
  }
  /** A sub-group (for moving or rotating a set of parts). */
  group(x = 0, y = 0, z = 0, ry = 0, parent = this.root) {
    const g = new THREE3.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    parent.add(g);
    return g;
  }
  /** Runs fn with a sub-group as the default parent (draw a part in its own frame). */
  within(group, fn) {
    const saved = this.root;
    this.root = group;
    try {
      return fn(this);
    } finally {
      this.root = saved;
    }
  }
  /** Adds any geometry. Options: parent, rx, ry, rz, shadow (default true), name. */
  mesh(geo, mat, x = 0, y = 0, z = 0, o = {}) {
    const m = new THREE3.Mesh(geo, this.mat(mat));
    m.position.set(x, y, z);
    if (o.rx) m.rotation.x = o.rx;
    if (o.ry) m.rotation.y = o.ry;
    if (o.rz) m.rotation.z = o.rz;
    if (o.quaternion) m.quaternion.copy(o.quaternion);
    m.castShadow = o.shadow !== false;
    m.receiveShadow = true;
    if (o.name) m.name = o.name;
    (o.parent || this.root).add(m);
    return m;
  }
  /** Box. o.uv = [u, v] repeats the texture (for corrugated walls, louvers). */
  box(w, h, d, mat, x, y, z, o = {}) {
    const g = new THREE3.BoxGeometry(w, h, d);
    if (o.uv) scaleUV(g, o.uv[0], o.uv[1]);
    return this.mesh(g, mat, x, y, z, o);
  }
  /** Box with rounded edges (plain box at the low level). o.r = radius. */
  rbox(w, h, d, mat, x, y, z, o = {}) {
    if (this.level === "low") return this.box(w, h, d, mat, x, y, z, o);
    const r = Math.min(o.r ?? 0.03, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
    const g = new RoundedBoxGeometry(w, h, d, this.level === "high" ? 3 : 2, Math.max(r, 1e-3));
    if (o.uv) scaleUV(g, o.uv[0], o.uv[1]);
    return this.mesh(g, mat, x, y, z, o);
  }
  /** Cylinder along Y. o.seg = radial segments. Use o.rx / o.rz to lay it down. */
  cyl(rTop, rBot, h, mat, x, y, z, o = {}) {
    return this.mesh(new THREE3.CylinderGeometry(rTop, rBot, h, this.seg(o.seg || 24), 1, !!o.open), mat, x, y, z, o);
  }
  sphere(r, mat, x, y, z, o = {}) {
    return this.mesh(new THREE3.SphereGeometry(r, this.seg(o.seg || 20), Math.max(4, this.seg((o.seg || 20) / 2)), 0, Math.PI * 2, 0, o.thetaLength || Math.PI), mat, x, y, z, o);
  }
  /** Lathe (turned shape) from [[r, y], ...] points. */
  lathe(points, mat, x, y, z, o = {}) {
    return this.mesh(new THREE3.LatheGeometry(points.map((q) => new THREE3.Vector2(q[0], q[1])), this.seg(o.seg || 24)), mat, x, y, z, o);
  }
  /**
   * Insulator or bushing with n sheds.
   * @param {number} h height  @param {number} rb core radius  @param {number} rs shed radius
   */
  bushing(h, rb, rs, n, mat, x, y, z, o = {}) {
    if (this.level === "low") return this.cyl(rs * 0.8, rs * 0.9, h, mat, x, y + h / 2, z, { ...o, seg: 8 });
    const pts = [[1e-3, 0], [rb * 1.8, 0], [rb * 1.8, 0.04], [rb, 0.04]];
    const nn = this.level === "high" ? n : Math.max(2, Math.ceil(n / 2));
    const s = (h - 0.12) / nn;
    for (let k2 = 0; k2 < nn; k2++) {
      const yy = 0.06 + k2 * s;
      pts.push([rb, yy + s * 0.15], [rs, yy + s * 0.4], [rs, yy + s * 0.55], [rb, yy + s * 0.8]);
    }
    pts.push([rb, h], [1e-3, h]);
    return this.lathe(pts, mat, x, y, z, o);
  }
  /** A round bar between two points (cables, pipes). */
  bar(a, b, r, mat, o = {}) {
    const A = new THREE3.Vector3(...a);
    const B = new THREE3.Vector3(...b);
    const L = A.distanceTo(B);
    if (L < 1e-6) return null;
    const q = new THREE3.Quaternion().setFromUnitVectors(UP, B.clone().sub(A).normalize());
    const geo = o.square ? new THREE3.BoxGeometry(r, L, r) : new THREE3.CylinderGeometry(r, r, L + (o.extend ? 2 * r : 0), this.seg(o.seg || 8), 1, true);
    return this.mesh(geo, mat, (A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2, { ...o, quaternion: q });
  }
  /** A polyline of round bars (cheap tube with sharp corners). */
  pipe(points, r, mat, o = {}) {
    const out = [];
    for (let i = 1; i < points.length; i++) out.push(this.bar(points[i - 1], points[i], r, mat, { ...o, extend: true }));
    return out;
  }
  /** A smooth tube through points (more triangles than pipe). */
  tube(points, r, mat, o = {}) {
    const curve = new THREE3.CatmullRomCurve3(points.map((p) => new THREE3.Vector3(...p)), false, "catmullrom", o.tension ?? 0.1);
    return this.mesh(new THREE3.TubeGeometry(curve, o.segments || Math.max(8, points.length * 8), r, this.seg(o.seg || 8)), mat, 0, 0, 0, o);
  }
  /** A flat plate with text, facing +Z (turn it with ry). */
  plate(lines, w, h, x, y, z, ry = 0, o = {}) {
    if (this.level === "low") return null;
    const px = Math.round(Math.min(1024, Math.max(128, w * 900)));
    const m = this.materials.text(lines, { w: px, h: Math.round(px * h / w), ...o });
    return this.mesh(new THREE3.PlaneGeometry(w, h), m, x, y, z, { ry, shadow: false, parent: o.parent });
  }
  /** High-voltage warning sign facing +Z. */
  sign(x, y, z, ry = 0, size = 0.18, o = {}) {
    if (this.level === "low") return null;
    return this.mesh(new THREE3.PlaneGeometry(size, size * 0.875), this.materials.sign(), x, y, z, { ry, shadow: false, parent: o.parent });
  }
  /** Door handle (on a face pointing +Z of its parent). */
  handle(x, y, z, o = {}) {
    if (this.level !== "high") return null;
    const g = this.group(x, y, z, o.ry || 0, o.parent);
    const vert = o.vertical !== false;
    this.box(0.025, vert ? 0.16 : 0.025, 0.025, "handle", 0, 0, 0.02, { parent: g });
    this.box(0.04, 0.04, 0.02, "handle", 0, vert ? 0.07 : 0, 5e-3, { parent: g });
    this.box(0.04, 0.04, 0.02, "handle", 0, vert ? -0.07 : 0, 5e-3, { parent: g });
    return g;
  }
  /** Many copies of one geometry (fins, bolts). matrices: THREE.Matrix4[] */
  instanced(geo, mat, matrices, o = {}) {
    const im = new THREE3.InstancedMesh(geo, this.mat(mat), matrices.length);
    matrices.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = o.shadow !== false;
    im.receiveShadow = true;
    (o.parent || this.root).add(im);
    return im;
  }
  /** A row of n copies of a box, spaced by step [dx, dy, dz] (merged later). */
  row(n, w, h, d, mat, x, y, z, step, o = {}) {
    const geo = new THREE3.BoxGeometry(w, h, d);
    const ms = [];
    for (let i = 0; i < n; i++) ms.push(new THREE3.Matrix4().makeTranslation(x + step[0] * i, y + step[1] * i, z + step[2] * i));
    return this.instanced(geo, mat, ms, o);
  }
  /**
   * Names a point of the model for a callout label ("Gate driver board",
   * "Heat sink"). Draws nothing: sub-device close-ups show these names next
   * to the pieces they point at. Position in the current frame (like box()).
   */
  mark(text, x = 0, y = 0, z = 0, o = {}) {
    if (this._quiet) return null;
    this._marks.push({ text: String(text), p: new THREE3.Vector3(x, y, z), parent: o.parent || this.root });
    return null;
  }
  /** Runs fn without recording marks (a sub-device made of smaller ones names its own pieces). */
  quiet(fn) {
    this._quiet = (this._quiet || 0) + 1;
    try {
      return fn(this);
    } finally {
      this._quiet--;
    }
  }
  /**
   * The points named with mark(), in the frame of the builder's root:
   * [{ text, at: [x, y, z] }], one per name (the first point wins).
   */
  marks() {
    this.base.updateMatrixWorld(true);
    const inv = this.base.matrixWorld.clone().invert();
    const seen = /* @__PURE__ */ new Set();
    const out = [];
    for (const m of this._marks) {
      if (seen.has(m.text)) continue;
      seen.add(m.text);
      m.parent.updateWorldMatrix(true, false);
      const v = m.p.clone().applyMatrix4(m.parent.matrixWorld).applyMatrix4(inv);
      out.push({ text: m.text, at: [v.x, v.y, v.z].map((a) => Math.round(a * 1e3) / 1e3) });
    }
    return out;
  }
  /** Concrete foundation pad. */
  pad(w, d, h = 0.18, o = {}) {
    return this.rbox(w, h, d, o.mat || (this.level === "low" ? "lowConcrete" : "concrete"), o.x || 0, h / 2, o.z || 0, { r: 0.03, parent: o.parent });
  }
};

// src/three/bake.js
import * as THREE4 from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
var KEEP = ["position", "normal", "uv"];
function prepare(geo, matrix) {
  let g = geo.clone();
  for (const name of Object.keys(g.attributes)) if (!KEEP.includes(name)) g.deleteAttribute(name);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute("uv", new THREE4.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (!g.index) {
    const n = g.attributes.position.count;
    const idx = n > 65535 ? new Uint32Array(n) : new Uint16Array(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    g.setIndex(new THREE4.BufferAttribute(idx, 1));
  }
  g.morphAttributes = {};
  g.clearGroups();
  g.applyMatrix4(matrix);
  return g;
}
function bakeObject(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE4.Matrix4().copy(root.matrixWorld).invert();
  const buckets = /* @__PURE__ */ new Map();
  const tmp = new THREE4.Matrix4();
  const im = new THREE4.Matrix4();
  const push = (mat, g, cast) => {
    let b = buckets.get(mat);
    if (!b) buckets.set(mat, b = { material: mat, geos: [], castShadow: false });
    b.geos.push(g);
    b.castShadow || (b.castShadow = cast);
  };
  root.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    if (Array.isArray(o.material)) throw new Error("bakeObject: multi-material meshes are not supported; use one material per mesh");
    const local = new THREE4.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    if (o.isInstancedMesh) {
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, im);
        tmp.multiplyMatrices(local, im);
        push(o.material, prepare(o.geometry, tmp), o.castShadow);
      }
    } else {
      push(o.material, prepare(o.geometry, local), o.castShadow);
    }
  });
  const out = [];
  for (const b of buckets.values()) {
    const geometry = b.geos.length === 1 ? b.geos[0] : mergeGeometries(b.geos, false);
    for (const g of b.geos) if (g !== geometry) g.dispose();
    geometry.computeBoundingSphere();
    out.push({ geometry, material: b.material, castShadow: b.castShadow, triangles: geometry.index.count / 3 });
  }
  return out;
}
function bakedToGroup(parts) {
  const g = new THREE4.Group();
  for (const p of parts) {
    const m = new THREE4.Mesh(p.geometry, p.material);
    m.castShadow = p.castShadow;
    m.receiveShadow = true;
    g.add(m);
  }
  return g;
}

// src/three/render.js
import * as THREE5 from "three";
var DEG2 = Math.PI / 180;
function lodDistances(size, bias = 1) {
  const d = Math.max(size[0], size[2], size[1] * 0.7);
  return { medium: (6 + 4 * d) * bias, low: (30 + 14 * d) * bias };
}
function levelBuilds(def) {
  const out = {};
  for (const l of LEVELS) {
    if (def.build[l]) out[l] = l;
  }
  const order = { high: ["high", "medium", "low"], medium: ["medium", "high", "low"], low: ["low", "medium", "high"] };
  for (const l of LEVELS) if (!out[l]) out[l] = order[l].find((x) => def.build[x]);
  return out;
}
var InstancedGroup = class {
  constructor(renderer, insts, baked, dist) {
    this.renderer = renderer;
    this.insts = insts;
    this.dist = dist;
    this.levels = {};
    this.object = new THREE5.Group();
    this.object.name = "instanced:" + insts[0].type;
    const n = insts.length;
    for (const l of LEVELS) {
      this.levels[l] = baked[l].map((p) => {
        const m = new THREE5.InstancedMesh(p.geometry, p.material, n);
        m.castShadow = p.castShadow && renderer.shadows && l !== "low";
        m.receiveShadow = true;
        m.frustumCulled = false;
        m.count = 0;
        m.userData.ids = [];
        m.userData.level = l;
        m.instanceMatrix.setUsage(THREE5.DynamicDrawUsage);
        this.object.add(m);
        return m;
      });
    }
    this.matrices = insts.map((e) => new THREE5.Matrix4().compose(new THREE5.Vector3(...e.at), new THREE5.Quaternion().setFromAxisAngle(new THREE5.Vector3(0, 1, 0), e.rot * DEG2), new THREE5.Vector3(1, 1, 1)));
    this.spheres = insts.map((e) => {
      const s = e.sphere();
      return new THREE5.Sphere(new THREE5.Vector3(...s.center), s.radius);
    });
    this.current = new Int8Array(n).fill(-1);
  }
  update(camera, frustum, forced, stats) {
    const lists = { high: [], medium: [], low: [] };
    const cp = camera.position;
    const hidden = this.renderer.hidden;
    for (let i = 0; i < this.insts.length; i++) {
      const sp = this.spheres[i];
      if (hidden.size && hidden.has(this.insts[i].id) || !frustum.intersectsSphere(sp)) {
        this.current[i] = -1;
        continue;
      }
      let l;
      if (forced && forced !== "auto") l = forced;
      else {
        const d = cp.distanceTo(sp.center);
        const prev = this.current[i];
        const h = 0.06;
        const dm = this.dist.medium * (prev === 0 ? 1 + h : 1 - h);
        const dl = this.dist.low * (prev <= 1 && prev >= 0 ? 1 + h : 1 - h);
        l = d < dm ? "high" : d < dl ? "medium" : "low";
      }
      this.current[i] = l === "high" ? 0 : l === "medium" ? 1 : 2;
      lists[l].push(i);
    }
    for (const l of LEVELS) {
      const idx = lists[l];
      stats[l] += idx.length;
      for (const m of this.levels[l]) {
        m.count = idx.length;
        const ids = m.userData.ids;
        ids.length = idx.length;
        for (let k2 = 0; k2 < idx.length; k2++) {
          m.setMatrixAt(k2, this.matrices[idx[k2]]);
          ids[k2] = this.insts[idx[k2]].id;
        }
        m.instanceMatrix.needsUpdate = true;
        m.boundingSphere = null;
        m.boundingBox = null;
        m.visible = idx.length > 0;
      }
    }
  }
};
var EquipmentRenderer = class {
  /**
   * @param {import('../core/model.js').StationModel} model
   * @param {import('./materials.js').MaterialLibrary} materials
   * @param {object} o { lod:'auto'|'high'|'medium'|'low', mode:'auto'|'objects'|'instanced', instanceThreshold, lodBias, shadows, nameplates }
   */
  constructor(model, materials, o = {}) {
    this.model = model;
    this.materials = materials;
    this.mode = o.mode || "auto";
    this.lod = o.lod || "auto";
    this.instanceThreshold = o.instanceThreshold ?? 12;
    this.lodBias = o.lodBias ?? 1;
    this.shadows = o.shadows !== false;
    this.nameplates = o.nameplates !== false;
    this.object = new THREE5.Group();
    this.object.name = "equipment";
    this.groups = [];
    this.instanced = [];
    this.objects = /* @__PURE__ */ new Map();
    this.hidden = /* @__PURE__ */ new Set();
    this.stats = { high: 0, medium: 0, low: 0, groups: 0, instancedGroups: 0, trianglesPerLevel: {} };
    this._frustum = new THREE5.Frustum();
    this._pm = new THREE5.Matrix4();
    this.build();
  }
  build() {
    const byKey = /* @__PURE__ */ new Map();
    for (const e of this.model.equipment.values()) {
      const k2 = paramsKey(e.type, e.params);
      if (!byKey.has(k2)) byKey.set(k2, []);
      byKey.get(k2).push(e);
    }
    for (const insts of byKey.values()) {
      const def = insts[0].def;
      const p = insts[0].params;
      const map = levelBuilds(def);
      const baked = {};
      const cache = {};
      for (const l of LEVELS) {
        const src = map[l];
        if (!cache[src]) {
          const b = new Builder(this.materials, src);
          def.build[src](b, p);
          cache[src] = bakeObject(b.root);
          disposeTree(b.root, cache[src]);
        }
        baked[l] = cache[src];
      }
      const dist = def.lodDistances ? def.lodDistances(p) : lodDistances(insts[0].size, this.lodBias);
      const useInstancing = this.mode === "instanced" || this.mode === "auto" && insts.length >= this.instanceThreshold;
      const group = { def, params: p, insts, baked, dist, instanced: useInstancing };
      this.groups.push(group);
      if (useInstancing) {
        const ig = new InstancedGroup(this, insts, baked, dist);
        this.instanced.push(ig);
        group.ig = ig;
        this.object.add(ig.object);
      } else {
        const templates = {};
        for (const l of LEVELS) templates[l] = bakedToGroup(baked[l]);
        for (const e of insts) {
          const lod = new THREE5.LOD();
          lod.name = e.id;
          lod.userData.equipmentId = e.id;
          const lv = {};
          for (const l of LEVELS) {
            lv[l] = templates[l].clone();
            for (const m of lv[l].children) {
              m.castShadow = m.castShadow && this.shadows && l !== "low";
              m.userData.equipmentId = e.id;
            }
          }
          if (this.nameplates && def.nameplate) {
            const np = def.nameplate(p);
            const mat = this.materials.text([e.label || e.id], { w: 512, h: Math.round(512 * np.size[1] / np.size[0]), bg: "#1d2329", fg: "#ffffff", center: true, border: false });
            for (const l of ["high", "medium"]) {
              const m = new THREE5.Mesh(new THREE5.PlaneGeometry(np.size[0], np.size[1]), mat);
              m.position.set(...np.position);
              m.rotation.y = np.rotationY || 0;
              m.userData.equipmentId = e.id;
              lv[l].add(m);
            }
          }
          lod.addLevel(lv.high, 0);
          lod.addLevel(lv.medium, dist.medium);
          lod.addLevel(lv.low, dist.low);
          lod.userData.dist = dist;
          lod.position.set(...e.at);
          lod.rotation.y = e.rot * DEG2;
          this.object.add(lod);
          this.objects.set(e.id, lod);
        }
      }
      for (const l of LEVELS) this.stats.trianglesPerLevel[def.type + ":" + l] = baked[l].reduce((a, b) => a + b.triangles, 0);
    }
    this.stats.groups = this.groups.length;
    this.stats.instancedGroups = this.instanced.length;
    this.setLevel(this.lod);
  }
  /** Forces a level for everything ('high' | 'medium' | 'low') or 'auto'. */
  setLevel(level = "auto") {
    this.lod = level;
    for (const lod of this.objects.values()) {
      const d = lod.userData.dist;
      const L = lod.levels;
      if (level === "auto") {
        L[1].distance = d.medium;
        L[2].distance = d.low;
      } else if (level === "high") {
        L[1].distance = 1e9;
        L[2].distance = 1e9;
      } else if (level === "medium") {
        L[1].distance = 0;
        L[2].distance = 1e9;
      } else {
        L[1].distance = 0;
        L[2].distance = 0;
      }
      for (const lv of L) lv.hysteresis = 0.05;
    }
  }
  /** Hides or shows one piece of equipment (works in both drawing modes). */
  setHidden(id, hidden = true) {
    if (hidden) this.hidden.add(id);
    else this.hidden.delete(id);
    const lod = this.objects.get(id);
    if (lod) lod.visible = !hidden;
  }
  /** Call once per frame (or when the camera moved). */
  update(camera) {
    camera.updateMatrixWorld();
    this._pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this._frustum.setFromProjectionMatrix(this._pm);
    const stats = { high: 0, medium: 0, low: 0 };
    for (const ig of this.instanced) ig.update(camera, this._frustum, this.lod, stats);
    for (const lod of this.objects.values()) {
      if (!lod.visible) continue;
      const k2 = lod.getCurrentLevel();
      stats[LEVELS[k2]]++;
    }
    Object.assign(this.stats, stats);
  }
  /** Meshes to raycast for picking. */
  pickables() {
    const out = [];
    this.object.traverseVisible((o) => {
      if (o.isMesh) out.push(o);
    });
    return out;
  }
  /** Equipment id from a raycast hit. */
  idFromHit(hit) {
    const o = hit.object;
    if (o.isInstancedMesh && o.userData.ids) return o.userData.ids[hit.instanceId] || null;
    let p = o;
    while (p) {
      if (p.userData && p.userData.equipmentId) return p.userData.equipmentId;
      p = p.parent;
    }
    return null;
  }
  dispose() {
    for (const g of this.groups) for (const l of LEVELS) for (const p of g.baked[l]) p.geometry.dispose();
    this.object.removeFromParent();
  }
};
function disposeTree(root, keep) {
  const kept = new Set(keep.map((k2) => k2.geometry));
  root.traverse((o) => {
    if (o.geometry && !kept.has(o.geometry)) o.geometry.dispose();
  });
}

// src/three/cables.js
import * as THREE6 from "three";
import { mergeGeometries as mergeGeometries2 } from "three/addons/utils/BufferGeometryUtils.js";
var UP2 = new THREE6.Vector3(0, 1, 0);
function segmentGeo(a, b, r, radial, square) {
  const A = new THREE6.Vector3(...a);
  const B = new THREE6.Vector3(...b);
  const L = A.distanceTo(B);
  if (L < 1e-5) return null;
  const g = square ? new THREE6.BoxGeometry(r * 2, L + r * 2, r * 0.8) : new THREE6.CylinderGeometry(r, r, L + r * 1.6, radial, 1, true);
  const dir = B.clone().sub(A).normalize();
  const q = new THREE6.Quaternion().setFromUnitVectors(UP2, dir);
  const m = new THREE6.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), q, new THREE6.Vector3(1, 1, 1));
  g.applyMatrix4(m);
  for (const n of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(n)) g.deleteAttribute(n);
  if (!g.index) {
    const idx = [];
    for (let i = 0; i < g.attributes.position.count; i++) idx.push(i);
    g.setIndex(idx);
  }
  return g;
}
function cableRadius(c) {
  if (c.type === "data") return 0.018;
  if (c.type === "overhead") return 0.03;
  if (c.type === "busbar") return 0.05;
  const a = (c.conductor?.crossSection || 95) * (c.conductor?.parallel || 1) * (c.kind === "dc" ? 2 : 3);
  return Math.max(0.035, Math.min(0.11, Math.sqrt(a) * 22e-4));
}
var CableRenderer = class {
  /**
   * @param {import('../core/model.js').StationModel} model
   * @param {import('./materials.js').MaterialLibrary} materials
   * @param {object} o { showData: true|false|'auto', shadows }
   */
  constructor(model, materials, o = {}) {
    this.model = model;
    this.materials = materials;
    this.object = new THREE6.Group();
    this.object.name = "cables";
    this.meshes = {};
    const data = model.connections.filter((c) => c.valid && c.kind === "data");
    this.showData = o.showData === "auto" || o.showData == null ? data.length <= 80 : !!o.showData;
    this.build(o);
  }
  build(o) {
    const buckets = { cableDC: [], cableAC: [], cableMV: [], wire: [], copper: [], dataLink: [] };
    for (const c of this.model.connections) {
      if (!c.valid || !c.route) continue;
      let key;
      if (c.type === "data") key = "dataLink";
      else if (c.type === "busbar") key = "copper";
      else if (c.type === "overhead") key = "wire";
      else key = c.vclass === "dc" ? "cableDC" : c.vclass === "lv" ? "cableAC" : "cableMV";
      const r = cableRadius(c);
      const radial = c.type === "data" ? 4 : 8;
      for (let i = 1; i < c.route.length; i++) {
        const g = segmentGeo(c.route[i - 1], c.route[i], r, radial, c.type === "busbar");
        if (g) buckets[key].push(g);
      }
      if (c.vclass === "dc" && c.type === "cable") {
        const off = r * 2.2;
        const shifted = offsetPath(c.route, off);
        for (let i = 1; i < shifted.length; i++) {
          const g = segmentGeo(shifted[i - 1], shifted[i], r * 0.9, radial, false);
          if (g) (buckets.black || (buckets.black = [])).push(g);
        }
      }
    }
    for (const [key, geos] of Object.entries(buckets)) {
      if (!geos.length) continue;
      const geo = mergeGeometries2(geos, false);
      for (const g of geos) g.dispose();
      const mesh = new THREE6.Mesh(geo, this.materials.get(key));
      mesh.castShadow = o.shadows !== false && key !== "dataLink";
      mesh.receiveShadow = true;
      mesh.name = "cables:" + key;
      mesh.userData.cableKind = key;
      if (key === "dataLink") mesh.visible = this.showData;
      this.meshes[key] = mesh;
      this.object.add(mesh);
    }
  }
  setDataVisible(v) {
    this.showData = v;
    if (this.meshes.dataLink) this.meshes.dataLink.visible = v;
  }
  /** The connection nearest to a world point (for picking cables). */
  nearest(point, maxDist = 0.6) {
    let best = null;
    let bd = maxDist;
    const p = point;
    for (const c of this.model.connections) {
      if (!c.valid || !c.route || c.type === "data" && !this.showData) continue;
      for (let i = 1; i < c.route.length; i++) {
        const d = distToSegment(p, c.route[i - 1], c.route[i]);
        if (d < bd) {
          bd = d;
          best = c;
        }
      }
    }
    return best;
  }
  dispose() {
    for (const m of Object.values(this.meshes)) m.geometry.dispose();
    this.object.removeFromParent();
  }
};
function offsetPath(pts, d) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    let dx = b[0] - a[0];
    let dz = b[2] - a[2];
    const L = Math.hypot(dx, dz);
    if (L < 1e-6) {
      out.push([pts[i][0] + d, pts[i][1], pts[i][2]]);
      continue;
    }
    dx /= L;
    dz /= L;
    out.push([pts[i][0] - dz * d, pts[i][1], pts[i][2] + dx * d]);
  }
  return out;
}
function distToSegment(p, a, b) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ap = [p.x - a[0], p.y - a[1], p.z - a[2]];
  const L2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2 || 1;
  const t = Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / L2));
  return Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t);
}

// src/three/flow.js
import * as THREE7 from "three";
var CLASSES = ["dc", "lv", "mv", "hv", "data"];
var Track = class {
  constructor(conn) {
    this.conn = conn;
    const pts = conn.route;
    this.pts = pts;
    this.cum = [0];
    for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
    this.length = this.cum[this.cum.length - 1];
    const box = new THREE7.Box3();
    for (const p of pts) box.expandByPoint(new THREE7.Vector3(...p));
    this.sphere = box.getBoundingSphere(new THREE7.Sphere());
    this.sphere.radius += 0.5;
    this.phase = Math.random();
  }
  /** Point at distance s along the path, written into v. */
  at(s, v) {
    const c = this.cum;
    let lo = 0;
    let hi = c.length - 1;
    while (hi - lo > 1) {
      const m = lo + hi >> 1;
      if (c[m] <= s) lo = m;
      else hi = m;
    }
    const a = this.pts[lo];
    const b = this.pts[hi];
    const t = (s - c[lo]) / Math.max(1e-9, c[hi] - c[lo]);
    return v.set(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
  }
};
var FlowRenderer = class {
  /**
   * @param {import('../core/model.js').StationModel} model
   * @param {object} o { budget: max particles, maxDistance: m, showData }
   */
  constructor(model, o = {}) {
    this.model = model;
    this.budget = o.budget ?? 6e3;
    this.maxDistance = o.maxDistance ?? 260;
    this.showData = o.showData ?? true;
    this.enabled = true;
    this.speedScale = 1;
    this.object = new THREE7.Group();
    this.object.name = "flow";
    this.tracks = model.connections.filter((c) => c.valid && c.route && c.length > 0.05).map((c) => new Track(c));
    this.meshes = {};
    const geo = new THREE7.SphereGeometry(1, 10, 8);
    for (const k2 of CLASSES) {
      const mat = new THREE7.MeshBasicMaterial({ color: new THREE7.Color(VOLTAGE_CLASS[k2].color).multiplyScalar(1.6), toneMapped: false });
      const m = new THREE7.InstancedMesh(geo, mat, Math.max(16, Math.ceil(this.budget / (k2 === "data" ? 4 : 2))));
      m.frustumCulled = false;
      m.count = 0;
      m.castShadow = false;
      m.instanceMatrix.setUsage(THREE7.DynamicDrawUsage);
      this.meshes[k2] = m;
      this.object.add(m);
    }
    this._v = new THREE7.Vector3();
    this._m = new THREE7.Matrix4();
    this._q = new THREE7.Quaternion();
    this._s = new THREE7.Vector3();
    this._frustum = new THREE7.Frustum();
    this._pm = new THREE7.Matrix4();
    this.count = 0;
  }
  /**
   * @param {number} dt real seconds
   * @param {THREE.Camera} camera
   */
  update(dt, camera) {
    const counts = Object.fromEntries(CLASSES.map((k3) => [k3, 0]));
    if (!this.enabled) {
      for (const m of Object.values(this.meshes)) m.count = 0;
      this.count = 0;
      return;
    }
    this._pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this._frustum.setFromProjectionMatrix(this._pm);
    const cp = camera.position;
    const work = [];
    let want = 0;
    for (const t of this.tracks) {
      const c = t.conn;
      const f = c.flow;
      if (!f || !f.energized) continue;
      const isData = c.kind === "data";
      if (isData && !this.showData) continue;
      let load;
      let dir;
      if (isData) {
        const a = c.from.inst.state;
        const b = c.to.inst.state;
        const active = (a?.energized ?? true) && (b?.energized ?? true);
        if (!active) continue;
        load = 0.35;
        dir = Math.sin(performance.now() / 1e3 / 3 + t.phase * 6) > 0 ? 1 : -1;
      } else {
        const rated = c.ratedCurrent || c.conductor?.ampacity || 1;
        load = Math.min(1.5, Math.abs(f.I) / rated);
        if (load < 0.01 && Math.abs(f.P) < 1e-4) continue;
        dir = Math.sign(f.P) || 1;
      }
      if (!this._frustum.intersectsSphere(t.sphere)) continue;
      const d = Math.max(0, cp.distanceTo(t.sphere.center) - t.sphere.radius);
      if (d > this.maxDistance) continue;
      const near = 1 / (1 + d / 60);
      const spacing = (isData ? 1.6 : 1.1) / (0.35 + load) / Math.max(0.35, near);
      const n = Math.max(2, Math.floor(t.length / spacing));
      want += n;
      work.push({ t, n, load, dir, isData, d });
    }
    const k2 = want > this.budget ? this.budget / want : 1;
    for (const w of work) {
      const { t, load, dir, isData } = w;
      const n = Math.max(1, Math.floor(w.n * k2));
      const speed = (isData ? 2.2 : 0.8 + 3.2 * Math.min(1, load)) * this.speedScale;
      t.phase = (t.phase + dir * speed * dt / Math.max(1, t.length)) % 1;
      if (t.phase < 0) t.phase += 1;
      const cls = isData ? "data" : t.conn.vclass;
      const mesh = this.meshes[cls];
      const size = (isData ? 0.06 : cls === "mv" || cls === "hv" ? 0.13 : 0.11) * (1 + Math.min(1, w.d / 120) * 0.8);
      this._s.setScalar(size);
      for (let i = 0; i < n; i++) {
        if (counts[cls] >= mesh.instanceMatrix.count) break;
        const u = (i / n + t.phase) % 1;
        t.at(u * t.length, this._v);
        this._v.y += 0.02;
        this._m.compose(this._v, this._q, this._s);
        mesh.setMatrixAt(counts[cls]++, this._m);
      }
    }
    let total = 0;
    for (const c of CLASSES) {
      this.meshes[c].count = counts[c];
      this.meshes[c].instanceMatrix.needsUpdate = true;
      total += counts[c];
    }
    this.count = total;
  }
  dispose() {
    for (const m of Object.values(this.meshes)) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.object.removeFromParent();
  }
};

// src/three/labels.js
import * as THREE8 from "three";
var LabelLayer = class {
  /**
   * @param {HTMLElement} container element over the canvas (position: relative / absolute)
   * @param {object} o { max: labels shown at once, maxDistance, onClick(id) }
   */
  constructor(container, o = {}) {
    this.container = container;
    this.max = o.max ?? 40;
    this.maxDistance = o.maxDistance ?? 140;
    this.onClick = o.onClick || null;
    this.filter = o.filter || null;
    this.visible = true;
    this.items = [];
    this.selected = null;
    this.hovered = null;
    this.el = document.createElement("div");
    this.el.className = "pgl-labels";
    Object.assign(this.el.style, { position: "absolute", inset: "0", pointerEvents: "none", overflow: "hidden" });
    container.appendChild(this.el);
    this._v = new THREE8.Vector3();
    this._t = 0;
  }
  /**
   * @param {{id:string, position:number[], title:string, text:()=>string, className?:string}} item
   * @returns the stored item (its "v" vector is the position; set "hidden" to hide it)
   */
  add(item) {
    const d = document.createElement("div");
    d.className = item.className || "pgl-label";
    d.innerHTML = "<b></b> <span></span>";
    d.firstChild.textContent = item.title;
    d.style.position = "absolute";
    d.style.left = "0";
    d.style.top = "0";
    d.style.pointerEvents = "auto";
    d.style.display = "none";
    d.addEventListener("click", () => this.onClick && this.onClick(item.id));
    this.el.appendChild(d);
    const it = { ...item, d, v: new THREE8.Vector3(...item.position), shown: false, hidden: false };
    this.items.push(it);
    return it;
  }
  /** Removes the label with this id. */
  remove(id) {
    const i = this.items.findIndex((x) => x.id === id);
    if (i < 0) return;
    this.items[i].d.remove();
    this.items.splice(i, 1);
  }
  clear() {
    for (const it of this.items) it.d.remove();
    this.items = [];
  }
  /** Call every frame. refresh = also update the text. */
  update(camera, refresh) {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const cp = camera.position;
    const cand = [];
    for (const it of this.items) {
      const pri = it.id === this.selected ? 2 : it.id === this.hovered ? 1 : 0;
      if (it.hidden && !pri) {
        this._hide(it);
        continue;
      }
      if ((!this.visible || this.filter && !this.filter(it)) && !pri) {
        this._hide(it);
        continue;
      }
      const d = cp.distanceTo(it.v);
      if (!pri && d > this.maxDistance) {
        this._hide(it);
        continue;
      }
      this._v.copy(it.v).project(camera);
      if (this._v.z > 1 || Math.abs(this._v.x) > 1.1 || Math.abs(this._v.y) > 1.1) {
        this._hide(it);
        continue;
      }
      cand.push({ it, d, pri, x: (this._v.x * 0.5 + 0.5) * w, y: (-this._v.y * 0.5 + 0.5) * h });
    }
    cand.sort((a, b) => b.pri - a.pri || a.d - b.d);
    const placed = [];
    let n = 0;
    for (const c of cand) {
      const it = c.it;
      if (!c.pri && n >= this.max) {
        this._hide(it);
        continue;
      }
      if (refresh || !it.shown) it.d.lastChild.textContent = it.text ? it.text() : "";
      if (!it.wd || refresh) {
        it.wd = it.d.offsetWidth || 110;
        it.ht = it.d.offsetHeight || 22;
      }
      const r = [c.x - it.wd / 2, c.y - it.ht - 10, c.x + it.wd / 2, c.y - 10];
      if (!c.pri && placed.some((q) => r[0] < q[2] + 4 && r[2] > q[0] - 4 && r[1] < q[3] + 3 && r[3] > q[1] - 3)) {
        this._hide(it);
        continue;
      }
      placed.push(r);
      n++;
      it.d.style.display = "";
      it.shown = true;
      it.d.style.transform = `translate(${c.x}px,${c.y}px) translate(-50%,calc(-100% - 10px))`;
      it.d.classList.toggle("sel", c.pri === 2);
    }
  }
  _hide(it) {
    if (it.shown) {
      it.d.style.display = "none";
      it.shown = false;
    }
  }
  dispose() {
    this.el.remove();
  }
};

// src/three/site.js
import * as THREE9 from "three";
function buildSite(model, materials, o = {}) {
  const site = { yard: true, fence: false, margin: 5, ...model.site, ...o };
  const g = new THREE9.Group();
  g.name = "site";
  const b = model.bounds();
  const m = site.margin;
  const x0 = (site.min ? site.min[0] : b.min[0]) - m;
  const z0 = (site.min ? site.min[1] : b.min[2]) - m;
  const x1 = (site.max ? site.max[0] : b.max[0]) + m;
  const z1 = (site.max ? site.max[1] : b.max[2]) + m;
  const W = x1 - x0;
  const D = z1 - z0;
  if (site.yard) {
    const mat = materials.get("gravel").clone();
    mat.map = mat.map.clone();
    mat.map.needsUpdate = true;
    mat.map.repeat.set(W / 4, D / 4);
    const yard = new THREE9.Mesh(new THREE9.BoxGeometry(W, 0.06, D), mat);
    yard.position.set((x0 + x1) / 2, 0.03, (z0 + z1) / 2);
    yard.receiveShadow = true;
    g.add(yard);
  }
  if (site.fence) {
    const h = 2.4;
    const posts = [];
    const panels = [];
    const sides = [[[x0, z0], [x1, z0]], [[x1, z0], [x1, z1]], [[x1, z1], [x0, z1]], [[x0, z1], [x0, z0]]];
    for (const [a, c] of sides) {
      const L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const n = Math.max(1, Math.round(L / 3));
      for (let i = 0; i < n; i++) posts.push(new THREE9.Matrix4().makeTranslation(a[0] + (c[0] - a[0]) * i / n, h / 2, a[1] + (c[1] - a[1]) * i / n));
      const panel = new THREE9.Mesh(new THREE9.PlaneGeometry(L, h - 0.1), materials.get("fence"));
      panel.position.set((a[0] + c[0]) / 2, h / 2, (a[1] + c[1]) / 2);
      panel.rotation.y = -Math.atan2(c[1] - a[1], c[0] - a[0]);
      panels.push(panel);
      g.add(panel);
    }
    const pm = new THREE9.InstancedMesh(new THREE9.CylinderGeometry(0.04, 0.04, h, 8), materials.get("steel"), posts.length);
    posts.forEach((p, i) => pm.setMatrixAt(i, p));
    pm.castShadow = true;
    g.add(pm);
  }
  g.userData.bounds = { x0, z0, x1, z1 };
  return g;
}

// src/three/Station.js
import * as THREE11 from "three";

// src/three/parts.js
import * as THREE10 from "three";
var DEG3 = Math.PI / 180;
var PART_MODES = Object.freeze(["whole", "inside", "exploded"]);
function buildPartModel(type, partId, params = {}, o = {}) {
  const def = getEquipmentType(type);
  if (!def) return null;
  const p = resolveParams(def, params);
  const part = resolveParts(def, p).find((x) => x.id === partId);
  if (!part || !part.build) return null;
  const b = new Builder(o.materials || new MaterialLibrary(), o.level || "high");
  part.build(b, p, o.index || 0);
  b.root.name = `${type}:${partId}`;
  return b.root;
}
function partRef(id, partId, index = null) {
  return `${id}:${partId}${index != null ? "#" + (index + 1) : ""}`;
}
function rotY(v, deg) {
  const a = deg * DEG3;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
}
var ease = (t) => t * t * (3 - 2 * t);
var PartsView = class {
  /** @param {import('./Station.js').Station} station */
  constructor(station) {
    this.station = station;
    this.object = new THREE10.Group();
    this.object.name = "parts";
    this.views = /* @__PURE__ */ new Map();
    this._cache = /* @__PURE__ */ new Map();
    this._shellCache = /* @__PURE__ */ new Map();
    this.ghostMaterial = new THREE10.MeshStandardMaterial({ color: 13031398, transparent: true, opacity: 0.1, depthWrite: false, roughness: 0.7, metalness: 0 });
    this.edgeMaterial = new THREE10.LineBasicMaterial({ color: 10276863, transparent: true, opacity: 0.28, depthWrite: false });
    this.dimMaterial = new THREE10.MeshStandardMaterial({ color: 6254976, transparent: true, opacity: 0.5, depthWrite: false, roughness: 0.8 });
    this.faintMaterial = new THREE10.MeshStandardMaterial({ color: 13031398, transparent: true, opacity: 0.07, depthWrite: false, roughness: 0.8 });
    this._box = new THREE10.Box3();
  }
  /** Mode of one piece of equipment: 'whole' | 'inside' | 'exploded'. */
  modeOf(id) {
    return this.views.get(id)?.mode || "whole";
  }
  /** Ids of equipment that currently show their sub-devices. */
  get shown() {
    return [...this.views.keys()];
  }
  /**
   * Shows the sub-devices of one piece of equipment.
   * @param {string} id
   * @param {'whole'|'inside'|'exploded'} mode
   * @param {object} [o] { only: part ids to draw, highlight: 'igbt' | 'rack#3' | null, explode: distance factor (default 1), animate: true }
   * @returns {boolean} false when the equipment has no sub-devices
   */
  show(id, mode = "inside", o = {}) {
    const e = this.station.model.get(id);
    if (!e) return false;
    if (mode === "whole" || !PART_MODES.includes(mode)) {
      this.hide(id);
      return true;
    }
    const parts = e.parts;
    if (!parts.length) return false;
    const only2 = o.only && o.only.length ? new Set(o.only) : null;
    let v = this.views.get(id);
    const key = only2 ? [...only2].sort().join(",") : "*";
    if (v && v.key !== key) {
      this._remove(v);
      v = null;
    }
    if (!v) v = this._create(e, parts, only2, key);
    v.mode = mode;
    v.amount = o.explode ?? 1;
    v.target = mode === "exploded" ? 1 : 0;
    if (o.animate === false) v.factor = v.target;
    v.shellGhost.visible = true;
    this.setHighlight(id, o.highlight ?? null);
    this.station.equipment.setHidden(id, true);
    this._place(v);
    return true;
  }
  /** Back to the normal model. */
  hide(id) {
    const v = this.views.get(id);
    if (!v) return;
    this._remove(v);
    if (!this.station._occluded?.has(id)) this.station.equipment.setHidden(id, false);
  }
  hideAll() {
    for (const id of [...this.views.keys()]) this.hide(id);
  }
  /** Highlights one sub-device ('igbt', or 'rack#3' for one copy); the others are dimmed. null clears. */
  setHighlight(id, sel) {
    const v = this.views.get(id);
    if (!v) return;
    let h = null;
    if (sel) {
      const r = typeof sel === "string" ? parsePartRef(sel.includes(":") ? sel : `${id}:${sel}`) : sel;
      if (r && v.items.some((it) => it.part.id === r.part)) h = { part: r.part, index: r.index ?? null };
    }
    v.highlight = h;
    for (const it of v.items) it.on = !h || it.part.id === h.part && (h.index == null || h.index === it.i);
    const local = (it) => it.box.clone().applyMatrix4(new THREE10.Matrix4().compose(this._offset(v, it, v.target), new THREE10.Quaternion().setFromAxisAngle(new THREE10.Vector3(0, 1, 0), it.copy.rot * DEG3), new THREE10.Vector3(1, 1, 1)));
    const hot = h ? v.items.filter((it) => it.on).map(local) : [];
    const vol = (b) => {
      const z = b.getSize(new THREE10.Vector3());
      return Math.max(1e-6, z.x * z.y * z.z);
    };
    for (const it of v.items) {
      let mat = null;
      if (!it.on) {
        const b = local(it);
        mat = hot.some((hb) => {
          const x = b.clone().intersect(hb);
          return !x.isEmpty() && vol(x) > 0.25 * vol(hb);
        }) ? this.faintMaterial : this.dimMaterial;
      }
      for (const m of it.meshes) m.material = mat || m.userData.mat;
    }
    for (const pl of v.partLabels) {
      pl.label.hidden = !!h && pl.part.id !== h.part;
      pl.at = h && pl.part.id === h.part && h.index != null ? pl.items.find((it) => it.i === h.index) || pl.mid : pl.mid;
    }
    this._setMarks(v);
    v.box.visible = !!h;
    this._place(v);
  }
  /**
   * Callouts: when one sub-device is highlighted, its named pieces (the
   * points its build function marked with ctx.mark) get small labels.
   */
  _setMarks(v) {
    const L = this.station.labels;
    if (!L) return;
    for (const m of v.markLabels) L.remove(m.label.id);
    v.markLabels = [];
    if (!v.highlight || this.marksOff) return;
    const pl = v.partLabels.find((x) => x.part.id === v.highlight.part);
    const it = pl?.at;
    if (!it || !it.marks?.length) return;
    it.marks.forEach((m, k2) => {
      const id = `${partRef(v.id, it.part.id, it.part.copies.length > 1 ? it.i : null)}@${k2}`;
      const label = L.add({ id, position: [0, 0, 0], title: m.text, text: () => "", className: "pgl-label pgl-mark-label", mark: true });
      v.markLabels.push({ it, at: new THREE10.Vector3(...m.at), label });
    });
  }
  /** Named pieces (callouts) of one sub-device copy: [{ text, at }] in the copy's own frame. */
  marksOf(id, partId, index = 0) {
    const e = this.station.model.get(id);
    const part = e?.part(partId);
    if (!part || !part.build) return [];
    const level = part.copies.length > 8 ? "medium" : "high";
    return this._baked(e, part, Math.min(index || 0, part.copies.length - 1), level).marks || [];
  }
  /** Turns the callouts of highlighted sub-devices on or off (default on). */
  setMarksVisible(on2) {
    this.marksOff = !on2;
    for (const v of this.views.values()) this._setMarks(v), this._place(v);
  }
  _baked(e, part, i, level) {
    const perCopy = part.build.length >= 3;
    const k2 = paramsKey(e.type, e.params) + "#" + part.id + (perCopy ? "#" + i : "") + "@" + level;
    let b = this._cache.get(k2);
    if (!b) {
      const bl = new Builder(this.station.materials, level);
      part.build(bl, e.params, i);
      const baked = bakeObject(bl.root);
      bl.root.traverse((o) => {
        if (o.geometry && !baked.some((x) => x.geometry === o.geometry)) o.geometry.dispose();
      });
      const box = new THREE10.Box3();
      for (const x of baked) {
        x.geometry.computeBoundingBox();
        box.union(x.geometry.boundingBox);
      }
      b = { baked, box, marks: bl.marks() };
      this._cache.set(k2, b);
    }
    return b;
  }
  _shell(e) {
    const k2 = paramsKey(e.type, e.params);
    let s = this._shellCache.get(k2);
    if (!s) {
      const g = this.station.equipment.groups.find((x) => x.insts.includes(e));
      const baked = g ? g.baked.medium : [];
      const edges = [];
      if (baked.length) {
        let tris = 0;
        for (const x of baked) tris += x.triangles;
        if (tris < 6e4) for (const x of baked) edges.push(new THREE10.EdgesGeometry(x.geometry, 35));
      }
      s = { baked, edges };
      this._shellCache.set(k2, s);
    }
    return s;
  }
  _create(e, parts, only2, key) {
    const group = new THREE10.Group();
    group.name = "parts:" + e.id;
    group.position.set(...e.at);
    group.rotation.y = e.rot * DEG3;
    const shell = this._shell(e);
    const shellGhost = new THREE10.Group();
    for (const x of shell.baked) {
      const m = new THREE10.Mesh(x.geometry, this.ghostMaterial);
      m.renderOrder = 2;
      shellGhost.add(m);
    }
    for (const g of shell.edges) {
      const l = new THREE10.LineSegments(g, this.edgeMaterial);
      l.renderOrder = 2;
      shellGhost.add(l);
    }
    group.add(shellGhost);
    const items = [];
    const c = e.center;
    const maxDim = Math.max(e.size[0], e.size[2]);
    for (const part of parts) {
      if (!part.build || only2 && !only2.has(part.id)) continue;
      const level = part.copies.length > 8 ? "medium" : "high";
      part.copies.forEach((copy, i) => {
        const b = this._baked(e, part, i, level);
        const obj = bakedToGroup(b.baked);
        obj.name = partRef(e.id, part.id, part.copies.length > 1 ? i : null);
        const meshes = [];
        for (const m of obj.children) {
          m.userData.partRef = obj.name;
          m.userData.mat = m.material;
          m.castShadow = m.castShadow && this.station.options.shadows;
          meshes.push(m);
        }
        obj.rotation.y = copy.rot * DEG3;
        group.add(obj);
        let ex = copy.explode;
        if (!ex) {
          const dx = copy.at[0] - c[0];
          const dz = copy.at[2] - c[2];
          const up2 = copy.at[1] + part.size[1] / 2 - c[1];
          const len = Math.hypot(dx, dz);
          ex = len > 0.1 * maxDim || up2 > 0 ? [dx * 0.8, Math.max(0, up2) * 0.8, dz * 0.8] : [0, 0.3 * e.size[1] + 0.3, 0];
        }
        items.push({ part, i, copy, obj, meshes, box: b.box, marks: b.marks, base: new THREE10.Vector3(...copy.at), ex: new THREE10.Vector3(...ex), on: true, ref: obj.name });
      });
    }
    const box = new THREE10.Box3Helper(new THREE10.Box3(), 16765773);
    box.visible = false;
    this.object.add(box);
    this.object.add(group);
    const v = { id: e.id, e, key, group, shellGhost, items, box, mode: "inside", factor: 0, target: 0, amount: 1, highlight: null, labels: [], partLabels: [], markLabels: [] };
    this._addLabels(v);
    this.views.set(e.id, v);
    return v;
  }
  _addLabels(v) {
    const L = this.station.labels;
    if (!L) return;
    const byPart = /* @__PURE__ */ new Map();
    for (const it of v.items) {
      if (!byPart.has(it.part.id)) byPart.set(it.part.id, []);
      byPart.get(it.part.id).push(it);
    }
    for (const list of byPart.values()) {
      const part = list[0].part;
      const mid = list[Math.floor((list.length - 1) / 2)];
      const id = partRef(v.id, part.id);
      const label = L.add({ id, position: [0, 0, 0], title: list.length > 1 ? `${part.name} \xD7${list.length}` : part.name, text: () => "", className: "pgl-label pgl-part-label", part: true });
      v.partLabels.push({ part, items: list, mid, at: mid, label });
      v.labels.push(id);
    }
  }
  _remove(v) {
    if (this.station.labels) for (const id of v.labels) this.station.labels.remove(id);
    if (this.station.labels) for (const m of v.markLabels) this.station.labels.remove(m.label.id);
    v.group.removeFromParent();
    v.box.removeFromParent();
    v.box.geometry.dispose();
    this.views.delete(v.id);
  }
  _offset(v, it, f) {
    return it.base.clone().addScaledVector(it.ex, ease(f) * v.amount);
  }
  _place(v) {
    const hb = new THREE10.Box3();
    v.group.updateMatrixWorld(true);
    for (const it of v.items) {
      it.obj.position.copy(this._offset(v, it, v.factor));
      it.obj.updateMatrixWorld(true);
      if (v.highlight && it.on) hb.union(this._box.copy(it.box).applyMatrix4(it.obj.matrixWorld));
    }
    for (const pl of v.partLabels) {
      const wb = this._box.copy(pl.at.box).applyMatrix4(pl.at.obj.matrixWorld);
      pl.label.v.set((wb.min.x + wb.max.x) / 2, wb.max.y + 0.12, (wb.min.z + wb.max.z) / 2);
    }
    for (const m of v.markLabels) m.label.v.copy(m.at).applyMatrix4(m.it.obj.matrixWorld);
    if (v.highlight && !hb.isEmpty()) v.box.box.copy(hb.expandByScalar(0.04));
    v.shellGhost.visible = true;
  }
  /** Animates the exploded views. Call every frame. */
  update(dt) {
    for (const v of this.views.values()) {
      if (v.factor === v.target) continue;
      const step = Math.min(1, dt * 1.6);
      v.factor = v.target > v.factor ? Math.min(v.target, v.factor + step) : Math.max(v.target, v.factor - step);
      this._place(v);
    }
  }
  /** True while an exploded view is still moving. */
  get moving() {
    for (const v of this.views.values()) if (v.factor !== v.target) return true;
    return false;
  }
  /**
   * World box of the shown sub-devices (and the shell). With final = true the
   * box is for the end of the explode animation, useful to frame a camera.
   */
  boundsOf(id, final = true, only2 = null) {
    const v = this.views.get(id);
    if (!v) return null;
    const out = new THREE10.Box3();
    v.group.updateMatrixWorld(true);
    const m = new THREE10.Matrix4();
    for (const it of v.items) {
      if (only2 && !only2(it)) continue;
      const pos = this._offset(v, it, final ? v.target : v.factor);
      m.compose(pos, new THREE10.Quaternion().setFromAxisAngle(new THREE10.Vector3(0, 1, 0), it.copy.rot * DEG3), new THREE10.Vector3(1, 1, 1));
      m.premultiply(v.group.matrixWorld);
      out.union(this._box.copy(it.box).applyMatrix4(m));
    }
    return out.isEmpty() ? null : out;
  }
  /** World box of one sub-device (all copies, or one with index). */
  boundsOfPart(id, partId, index = null, final = true) {
    return this.boundsOf(id, final, (it) => it.part.id === partId && (index == null || it.i === index));
  }
  /** Front direction (world) of a part copy. */
  frontOf(id, partId, index = 0) {
    const e = this.station.model.get(id);
    const part = e?.part(partId);
    if (!part) return null;
    const c = part.copies[index || 0] || part.copies[0];
    const f = rotY(rotY([0, 0, 1], c.rot), e.rot);
    return new THREE10.Vector3(...f);
  }
  pickables() {
    const out = [];
    for (const v of this.views.values()) for (const it of v.items) for (const m of it.meshes) out.push(m);
    return out;
  }
  dispose() {
    this.hideAll();
    for (const b of this._cache.values()) for (const x of b.baked) x.geometry.dispose();
    for (const s of this._shellCache.values()) for (const g of s.edges) g.dispose();
    this.ghostMaterial.dispose();
    this.edgeMaterial.dispose();
    this.dimMaterial.dispose();
    this.faintMaterial.dispose();
    this.object.removeFromParent();
  }
};

// src/three/Station.js
function copyTitle(part, copy) {
  const l = copy.label.toLowerCase();
  const named = part.name.toLowerCase().split(/[^a-z0-9]+/).some((w) => w.length >= 4 && l.includes(w.slice(0, 5)));
  return named ? copy.label : `${part.name} \xB7 ${copy.label}`;
}
var STATUS_COLOR = { ok: STATUS.ok, limit: STATUS.limit, fault: STATUS.fault, off: STATUS.off, standby: STATUS.idle };
var Station = class _Station extends EventTarget {
  /** Loads a layout file from a URL. */
  static async load(url, options) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Could not load ${url}: ${res.status}`);
    return new _Station(await res.json(), options);
  }
  /**
   * @param {object|StationModel} layout  layout JSON (see README) or a StationModel
   * @param {object} [o]
   * @param {'auto'|'high'|'medium'|'low'} [o.lod='auto']      level of detail
   * @param {'auto'|'objects'|'instanced'} [o.mode='auto']     drawing mode
   * @param {number} [o.instanceThreshold=12]  group size from which instancing is used
   * @param {number} [o.lodBias=1]   >1 keeps detail further away, <1 is faster
   * @param {boolean} [o.shadows=true]
   * @param {boolean} [o.flow=true]  animated power flow
   * @param {number} [o.particleBudget=6000]
   * @param {HTMLElement} [o.labels] element over the canvas for HTML labels
   * @param {number} [o.maxLabels=40]
   * @param {boolean|'auto'} [o.showData='auto'] draw EMS data links
   * @param {boolean|object} [o.site=true] gravel yard / fence
   * @param {object} [o.control] initial control settings (strategy, mode, powerMW, speed …)
   * @param {MaterialLibrary} [o.materials] share materials between stations
   */
  constructor(layout, o = {}) {
    super();
    this.options = { lod: "auto", mode: "auto", instanceThreshold: 12, lodBias: 1, shadows: true, flow: true, particleBudget: 6e3, maxLabels: 40, showData: "auto", site: true, statusLamps: true, ...o };
    this.model = layout instanceof StationModel ? layout : new StationModel(layout);
    this.issues = this.model.validate();
    this.sim = new Simulator(this.model, { ...this.model.control, ...o.control || {} });
    this.materials = o.materials || new MaterialLibrary();
    this.object = new THREE11.Group();
    this.object.name = "station:" + this.model.name;
    this.selected = null;
    this.selectedConnection = null;
    this.selectedPart = null;
    this._acc = 0;
    this.equipment = new EquipmentRenderer(this.model, this.materials, this.options);
    this.object.add(this.equipment.object);
    this.cables = new CableRenderer(this.model, this.materials, { showData: this.options.showData, shadows: this.options.shadows });
    this.object.add(this.cables.object);
    this.flow = new FlowRenderer(this.model, { budget: this.options.particleBudget, showData: this.cables.showData });
    this.flow.enabled = this.options.flow;
    this.object.add(this.flow.object);
    if (this.options.site) {
      this.site = buildSite(this.model, this.materials, typeof this.options.site === "object" ? this.options.site : {});
      this.object.add(this.site);
    }
    this.parts = new PartsView(this);
    this.object.add(this.parts.object);
    this._buildLamps();
    this.selBox = new THREE11.Box3Helper(new THREE11.Box3(), 16765773);
    this.selBox.visible = false;
    this.object.add(this.selBox);
    if (this.options.labels) this._buildLabels(this.options.labels);
  }
  _buildLamps() {
    const list = [...this.model.equipment.values()].filter((e) => e.def.statusLamp);
    this._lampList = list;
    if (!list.length || !this.options.statusLamps) return;
    const m = new THREE11.InstancedMesh(new THREE11.SphereGeometry(1, 12, 8), new THREE11.MeshBasicMaterial({ color: 16777215, toneMapped: false }), list.length);
    m.frustumCulled = false;
    m.castShadow = false;
    m.name = "status-lamps";
    this._lampPos = list.map((e) => new THREE11.Vector3(...e.toWorld(e.def.statusLamp(e.params))));
    this.lamps = m;
    this._c = new THREE11.Color();
    this._mm = new THREE11.Matrix4();
    this._q = new THREE11.Quaternion();
    this._sv = new THREE11.Vector3();
    list.forEach((e, i) => m.setColorAt(i, this._c.setHex(STATUS.ok)));
    this.object.add(m);
  }
  _buildLabels(container) {
    this.labels = new LabelLayer(container, { max: this.options.maxLabels, onClick: (id) => this.select(String(id).replace(/@\d+$/, "")) });
    for (const e of this.model.equipment.values()) {
      const h = e.def.labelHeight ? e.def.labelHeight(e.params) : e.center[1] + e.size[1] / 2 + 0.25;
      const c = e.toWorld([e.center[0], h, e.center[2]]);
      this.labels.add({
        id: e.id,
        position: c,
        title: e.label || e.id,
        text: () => e.def.summary ? e.def.summary(e.state, e.params, e, this) : ""
      });
    }
  }
  /** Status of one piece of equipment: 'ok' | 'limit' | 'fault' | 'off' | 'standby'. */
  statusOf(e) {
    const s = e.state;
    if (!s) return "ok";
    if (e.role === "controller" || e.role === "passive") return "ok";
    if (!s.energized) return "off";
    if (e.role === "converter") return s.limited ? "limit" : s.running ? "ok" : "standby";
    return s.status || "ok";
  }
  /**
   * Advances the simulation and updates the drawing. Call it every frame.
   * @param {number} dt real seconds since the last frame
   * @param {THREE.Camera} camera
   */
  update(dt, camera) {
    this.sim.step(dt);
    this.equipment.update(camera);
    this.parts.update(dt);
    if (this.selectedPart && this.parts.moving) this._partBox();
    this.flow.update(dt, camera);
    this._acc += dt;
    const refresh = this._acc > 0.25;
    if (refresh) this._acc = 0;
    if (this.lamps) {
      const cp = camera.position;
      this._lampList.forEach((e, i) => {
        const p = this._lampPos[i];
        const r = Math.min(0.55, Math.max(0.045, cp.distanceTo(p) * 17e-4));
        this._mm.compose(p, this._q, this._sv.setScalar(r));
        this.lamps.setMatrixAt(i, this._mm);
        if (refresh) this.lamps.setColorAt(i, this._c.setHex(STATUS_COLOR[this.statusOf(e)] ?? STATUS.ok));
      });
      this.lamps.instanceMatrix.needsUpdate = true;
      if (refresh) this.lamps.instanceColor.needsUpdate = true;
    }
    if (this.labels) this.labels.update(camera, refresh);
    if (refresh) this.dispatchEvent(new CustomEvent("update", { detail: this.sim.summary }));
  }
  /**
   * Finds what is under the mouse.
   * @param {THREE.Raycaster} raycaster
   * @returns {{kind:'equipment', id:string}|{kind:'part', id:string, equipment:string, part:string, index:number|null}|{kind:'connection', id:string}|null}
   */
  pick(raycaster) {
    const targets = [...this.parts.pickables(), ...this.equipment.pickables(), ...Object.values(this.cables.meshes).filter((m) => m.visible)];
    const hits = raycaster.intersectObjects(targets, false);
    for (const h of hits) {
      if (h.object.userData.partRef) {
        const r = this.model.resolvePart(h.object.userData.partRef);
        if (r) return { kind: "part", id: r.ref, equipment: r.equipment.id, part: r.part.id, index: r.index };
        continue;
      }
      if (h.object.userData.cableKind) {
        const c = this.cables.nearest(h.point);
        if (c) return { kind: "connection", id: c.id, connection: c };
        continue;
      }
      const id = this.equipment.idFromHit(h);
      if (id) return { kind: "equipment", id };
    }
    return null;
  }
  /** Selects equipment by id, or a sub-device by reference ("P1:igbt"); null clears. Fires a "select" event. */
  select(id) {
    if (id && !this.model.get(id) && String(id).includes(":")) return this.selectPart(id);
    this.selected = id && this.model.get(id) ? id : null;
    this.selectedConnection = null;
    this.selectedPart = null;
    if (this.labels) this.labels.selected = this.selected;
    if (this.selected) {
      const b = this.model.get(id).bounds();
      this.selBox.box.set(new THREE11.Vector3(...b.min), new THREE11.Vector3(...b.max)).expandByScalar(0.08);
    }
    this.selBox.visible = !!this.selected;
    this.dispatchEvent(new CustomEvent("select", { detail: { kind: "equipment", id: this.selected } }));
  }
  /** Selects a connection (cable) by id. */
  selectConnection(id) {
    const c = this.model.connections.find((x) => x.id === id) || null;
    this.selected = null;
    this.selectedPart = null;
    this.selectedConnection = c ? c.id : null;
    if (this.labels) this.labels.selected = null;
    if (c && c.route) {
      const box = new THREE11.Box3();
      for (const p of c.route) box.expandByPoint(new THREE11.Vector3(...p));
      this.selBox.box.copy(box.expandByScalar(0.25));
    }
    this.selBox.visible = !!c;
    this.dispatchEvent(new CustomEvent("select", { detail: { kind: "connection", id: this.selectedConnection } }));
  }
  /**
   * Selects a sub-device ("P1:igbt", "BAT1:rack#3", or "pcs:igbt" = first PCS).
   * If the equipment shows its whole model, it switches to the inside view.
   */
  selectPart(ref) {
    const r = ref ? this.model.resolvePart(ref) : null;
    if (!r) return this.select(null);
    const id = r.equipment.id;
    if (this.parts.modeOf(id) === "whole") this.showParts(id, "inside");
    this.selected = null;
    this.selectedConnection = null;
    this.selectedPart = r.ref;
    if (this.labels) this.labels.selected = `${id}:${r.part.id}`;
    this._partBox();
    this.dispatchEvent(new CustomEvent("select", { detail: { kind: "part", id: r.ref, equipment: id, part: r.part.id, index: r.index } }));
  }
  _partBox() {
    const r = this.model.resolvePart(this.selectedPart);
    const b = r && this.parts.boundsOfPart(r.equipment.id, r.part.id, r.index, false);
    if (b) this.selBox.box.copy(b).expandByScalar(0.05);
    this.selBox.visible = !!b;
  }
  /**
   * Shows the sub-devices of one piece of equipment.
   * @param {string} id equipment id
   * @param {'whole'|'inside'|'exploded'} [mode='inside']
   * @param {object} [o] { only: ['igbt', 'dc-link'], highlight: 'igbt', explode: 1, animate: true }
   * @returns {boolean} false if the equipment has no sub-devices
   */
  showParts(id, mode = "inside", o = {}) {
    const ok = this.parts.show(id, mode, o);
    if (this.selectedPart && this.model.resolvePart(this.selectedPart)?.equipment.id === id) {
      if (mode === "whole") this.select(null);
      else this._partBox();
    }
    return ok;
  }
  /** Back to the whole model (one id, or all equipment without an id). */
  hideParts(id) {
    if (id) this.showParts(id, "whole");
    else {
      this.parts.hideAll();
      if (this.selectedPart) this.select(null);
    }
  }
  /** 'whole' | 'inside' | 'exploded' */
  partsMode(id) {
    return this.parts.modeOf(id);
  }
  /** Readable information about a sub-device, with live values. */
  describePart(ref) {
    const r = this.model.resolvePart(ref);
    if (!r) return null;
    const { equipment: e, part, index } = r;
    let live = [];
    if (part.live) {
      const idx = index ?? 0;
      try {
        live = part.live(e.state || { ports: {} }, e.params, e, this, idx) || [];
      } catch (err) {
        live = [["Live values", "not available"]];
      }
    }
    let specs = [];
    if (part.specs) {
      try {
        specs = part.specs(e.params, index ?? 0) || [];
      } catch (err) {
        specs = [];
      }
    }
    const copy = part.copies[index ?? 0];
    const brk = copy?.breaker;
    return {
      ref: r.ref,
      id: part.id,
      equipment: e.id,
      equipmentTitle: e.label || e.id,
      type: e.type,
      title: index != null || part.copies.length === 1 ? copyTitle(part, copy) : part.name,
      name: part.name,
      group: part.group,
      description: part.description,
      count: part.copies.length,
      index,
      path: part.path,
      breaker: brk ? { port: brk, state: this.sim.isBreakerClosed(e.id, brk) ? "closed" : "open" } : null,
      status: this.statusOf(e),
      live,
      specs,
      marks: this.parts.marksOf(e.id, part.id, index ?? 0).map((m) => m.text),
      mode: this.parts.modeOf(e.id)
    };
  }
  /** Readable information about one piece of equipment, with live values. */
  describe(id) {
    const e = this.model.get(id);
    if (!e) return null;
    const def = e.def;
    const ports = [...e.ports.values()].map((p) => {
      const links = e.links.get(p.id) || [];
      const f = e.state?.ports?.[p.id];
      return {
        id: p.id,
        label: p.label,
        kind: p.kind,
        vclass: p.vclass,
        voltage: p.kind === "data" ? "data" : `${p.kind.toUpperCase()} ${fmtVoltage(p.voltage)}`,
        to: links.map((c) => c.from.inst === e ? `${c.to.id}.${c.to.port}` : `${c.from.id}.${c.from.port}`),
        flow: f && p.kind !== "data" ? `${fmtPower(f.P)} \xB7 ${fmt(Math.abs(f.I), 0)} A` : "",
        breaker: e.breakers.has(p.id) ? this.sim.isBreakerClosed(e.id, p.id) ? "closed" : "open" : null
      };
    });
    return {
      id: e.id,
      title: e.label || e.id,
      type: e.type,
      typeName: def.name,
      category: def.category,
      role: e.role,
      description: def.description,
      status: this.statusOf(e),
      rated: def.rated ? def.rated(e.params) : [],
      live: def.live ? def.live(e.state, e.params, e, this) : [],
      ports,
      parts: e.parts.map((x) => ({ id: x.id, ref: `${e.id}:${x.id}`, name: x.name, group: x.group, count: x.copies.length, path: x.path })),
      partsMode: this.parts.modeOf(e.id),
      open: !!def.open,
      issues: this.issues.filter((i) => (i.ids || []).includes(e.id))
    };
  }
  /** Readable information about a connection. */
  describeConnection(id) {
    const c = this.model.connections.find((x) => x.id === id);
    if (!c) return null;
    const f = c.flow || {};
    const rows = [
      ["From \u2192 to", `${c.from.id}.${c.from.port} \u2192 ${c.to.id}.${c.to.port}`],
      ["Type", c.type + (c.auto ? " (added automatically)" : "")]
    ];
    if (c.kind !== "data") {
      rows.push(
        ["Voltage", `${c.kind.toUpperCase()} ${fmtVoltage(c.voltage)}`],
        ["Conductor", c.conductor.text + (c.conductor.auto ? " (auto-sized)" : "")],
        ["Length", fmt(c.length, 1) + " m"],
        ["Power", fmtPower(Math.abs(f.P || 0)) + (f.P > 1e-4 ? ` (${c.from.id} \u2192 ${c.to.id})` : f.P < -1e-4 ? ` (${c.to.id} \u2192 ${c.from.id})` : "")],
        ["Current", fmt(Math.abs(f.I || 0), 1) + " A of " + fmt(c.conductor.ampacity, 0) + " A (" + fmt((f.loading || 0) * 100, 0) + " %)"],
        ["Losses", fmt(f.loss || 0, 2) + " kW"]
      );
    }
    return { id: c.id, title: c.label || `Connection ${c.id}`, kind: c.kind, vclass: c.vclass, rows };
  }
  setControl(c) {
    this.sim.setControl(c);
  }
  setBreaker(id, port, closed2) {
    this.sim.setBreaker(id, port, closed2);
  }
  setLevel(level) {
    this.equipment.setLevel(level);
  }
  setFlowVisible(v) {
    this.flow.enabled = v;
  }
  setLabelsVisible(v) {
    if (this.labels) this.labels.visible = v;
  }
  setDataVisible(v) {
    this.cables.setDataVisible(v);
    this.flow.showData = v;
  }
  /** Bounds of the whole station as a THREE.Box3. */
  bounds() {
    const b = this.model.bounds();
    return new THREE11.Box3(new THREE11.Vector3(...b.min), new THREE11.Vector3(...b.max));
  }
  /** A camera position and target that show one piece of equipment. */
  viewOf(id) {
    const e = this.model.get(id);
    if (!e) return null;
    const c = new THREE11.Vector3(...e.toWorld(e.center));
    const r = Math.max(2.5, Math.hypot(...e.size) * 0.9);
    const a = e.rot * Math.PI / 180;
    const v = e.def.view || [0.9, 0.55, 0.6];
    const dir = new THREE11.Vector3(v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)).normalize();
    return { target: c, position: c.clone().add(dir.multiplyScalar(r * 1.6)) };
  }
  /** A camera position and target that show one sub-device (from its front, a little above). */
  viewOfPart(ref) {
    const r = this.model.resolvePart(ref);
    if (!r) return null;
    const id = r.equipment.id;
    if (this.parts.modeOf(id) === "whole") return this.viewOf(id);
    const b = this.parts.boundsOfPart(id, r.part.id, r.index, true);
    if (!b) return this.viewOf(id);
    const target = b.getCenter(new THREE11.Vector3());
    const size = b.getSize(new THREE11.Vector3());
    let dir;
    if (r.part.view) {
      const a = r.equipment.rot * Math.PI / 180;
      const w = r.part.view;
      dir = new THREE11.Vector3(w[0] * Math.cos(a) + w[2] * Math.sin(a), w[1], -w[0] * Math.sin(a) + w[2] * Math.cos(a)).normalize();
    } else {
      const front = this.parts.frontOf(id, r.part.id, r.index ?? 0) || new THREE11.Vector3(1, 0, 0);
      const side = new THREE11.Vector3(-front.z, 0, front.x);
      dir = front.clone().multiplyScalar(0.8).add(new THREE11.Vector3(0, 0.75, 0)).addScaledVector(side, 0.4).normalize();
    }
    const rr = Math.max(1.2, size.length() * 0.9);
    return { target, position: target.clone().addScaledVector(dir, rr * 1.7) };
  }
  /**
   * Equipment that stands between a camera position and a target (for
   * close-ups of sub-devices: hide it with setOccluded).
   * @param {{position:THREE.Vector3, target:THREE.Vector3}} view
   * @param {string} [keep] equipment id that is never returned
   * @param {THREE.Box3} [box] the region that must stay visible (default: the target point)
   */
  occluders(view, keep, box) {
    const cam = new THREE11.Vector3().copy(view.position);
    const pts = [new THREE11.Vector3().copy(view.target)];
    if (box) {
      const c = box.getCenter(new THREE11.Vector3());
      const sz = box.getSize(new THREE11.Vector3());
      pts.push(new THREE11.Vector3(c.x, box.max.y, c.z));
      for (const y of [box.min.y + 0.25 * sz.y, c.y]) for (const fx of [-0.4, 0, 0.4]) for (const fz of [-0.4, 0, 0.4]) pts.push(new THREE11.Vector3(c.x + fx * sz.x, y, c.z + fz * sz.z));
    }
    const ray = new THREE11.Ray();
    const hit = new THREE11.Vector3();
    const bb = new THREE11.Box3();
    const out = [];
    for (const e of this.model.equipment.values()) {
      if (e.id === keep) continue;
      const b = e.bounds();
      bb.set(new THREE11.Vector3(...b.min), new THREE11.Vector3(...b.max));
      if (bb.containsPoint(cam)) {
        out.push(e.id);
        continue;
      }
      for (const p of pts) {
        ray.set(cam, p.clone().sub(cam).normalize());
        if (ray.intersectBox(bb, hit) && hit.distanceTo(cam) < p.distanceTo(cam) - 0.3) {
          out.push(e.id);
          break;
        }
      }
    }
    return out;
  }
  /** Hides these pieces of equipment (and their labels); an empty list shows all again. */
  setOccluded(ids = []) {
    const want = new Set(ids);
    for (const id of this._occluded || []) {
      if (want.has(id)) continue;
      if (!this.parts.views.has(id)) this.equipment.setHidden(id, false);
      const it = this.labels?.items.find((x) => x.id === id);
      if (it) it.hidden = false;
    }
    for (const id of want) {
      if (!this.model.get(id)) continue;
      this.equipment.setHidden(id, true);
      const it = this.labels?.items.find((x) => x.id === id);
      if (it) it.hidden = true;
    }
    this._occluded = want;
  }
  /** Counts for a performance panel. */
  stats() {
    return {
      equipment: this.model.equipment.size,
      connections: this.model.connections.filter((c) => c.valid).length,
      particles: this.flow.count,
      levels: { high: this.equipment.stats.high, medium: this.equipment.stats.medium, low: this.equipment.stats.low },
      groups: this.equipment.stats.groups,
      instancedGroups: this.equipment.stats.instancedGroups
    };
  }
  dispose() {
    this.equipment.dispose();
    this.cables.dispose();
    this.flow.dispose();
    this.parts.dispose();
    this.labels?.dispose();
    this.lamps?.geometry.dispose();
    this.object.removeFromParent();
  }
};

// src/three/Viewer.js
import * as THREE12 from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

// src/three/styles.js
var CSS = `
.pgl-label{font:600 12px/1.25 Barlow,"Segoe UI",Arial,sans-serif;color:#e8eef1;background:rgba(16,23,27,.82);border:1px solid rgba(255,255,255,.14);border-radius:6px;padding:3px 7px;white-space:nowrap;cursor:pointer;user-select:none;font-variant-numeric:tabular-nums}
.pgl-label span{font-weight:500;color:#9fd8ff}
.pgl-label.sel{outline:2px solid #ffd34d}
.pgl-label.pgl-part-label{font-size:11px;font-weight:600;background:rgba(10,32,46,.86);border-color:rgba(120,200,255,.35);color:#cfeaff}
.pgl-label.pgl-mark-label{font:600 10.5px/1.2 Barlow,"Segoe UI",Arial,sans-serif;background:rgba(14,18,22,.8);border-color:rgba(255,211,77,.5);color:#ffe9a8;padding:2px 6px;border-radius:4px}
.pgl-label.pgl-mark-label::after{content:"";position:absolute;left:50%;top:100%;width:1px;height:8px;background:rgba(255,211,77,.8)}
.pgl-label.pgl-mark-label::before{content:"";position:absolute;left:calc(50% - 2.5px);top:calc(100% + 7px);width:5px;height:5px;border-radius:50%;background:#ffd34d;box-shadow:0 0 0 1px rgba(0,0,0,.5)}
.pgl-tip{font:500 13px/1.3 Barlow,"Segoe UI",Arial,sans-serif;color:#e8eef1;background:rgba(16,23,27,.9);border-radius:6px;padding:4px 8px;white-space:nowrap;z-index:5}
`;
var done = false;
function injectStyles() {
  if (done || typeof document === "undefined") return;
  done = true;
  const s = document.createElement("style");
  s.dataset.pgl = "";
  s.textContent = CSS;
  document.head.prepend(s);
}

// src/three/Viewer.js
var Viewer = class extends EventTarget {
  /**
   * @param {HTMLElement} container  the viewer fills this element
   * @param {object} [o] { theme: 'auto'|'dark'|'light', shadows: true, pixelRatio, antialias, ground: true }
   */
  constructor(container, o = {}) {
    super();
    this.container = container;
    this.options = { theme: "auto", shadows: true, antialias: true, ground: true, styles: true, ...o };
    if (this.options.styles) injectStyles();
    if (getComputedStyle(container).position === "static") container.style.position = "relative";
    const r = new THREE12.WebGLRenderer({ antialias: this.options.antialias, powerPreference: "high-performance" });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, o.pixelRatio || 2));
    r.shadowMap.enabled = this.options.shadows;
    r.shadowMap.type = THREE12.PCFSoftShadowMap;
    r.toneMapping = THREE12.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.12;
    r.domElement.style.display = "block";
    r.domElement.style.width = "100%";
    r.domElement.style.height = "100%";
    r.domElement.style.touchAction = "none";
    container.prepend(r.domElement);
    this.renderer = r;
    this.overlay = document.createElement("div");
    Object.assign(this.overlay.style, { position: "absolute", inset: "0", pointerEvents: "none" });
    container.appendChild(this.overlay);
    this.tooltip = document.createElement("div");
    this.tooltip.className = "pgl-tip";
    Object.assign(this.tooltip.style, { position: "absolute", display: "none", pointerEvents: "none" });
    container.appendChild(this.tooltip);
    this.scene = new THREE12.Scene();
    const pm = new THREE12.PMREMGenerator(r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.8;
    this.camera = new THREE12.PerspectiveCamera(38, 1, 0.1, 2e3);
    this.camera.position.set(30, 25, 40);
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = 1.5;
    this.controls.minDistance = 2;
    this.controls.maxDistance = 600;
    this.scene.add(new THREE12.HemisphereLight(14675967, 3814184, 0.45));
    const fill = new THREE12.DirectionalLight(12375295, 0.55);
    fill.position.set(-8, 5, -6);
    this.scene.add(fill);
    this.sun = new THREE12.DirectionalLight(16774374, 2.3);
    this.sun.castShadow = this.options.shadows;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.radius = 3;
    this.sun.shadow.normalBias = 0.02;
    this.sun.shadow.bias = -5e-4;
    this.scene.add(this.sun, this.sun.target);
    this.materials = new MaterialLibrary();
    if (this.options.ground) {
      const t = this.materials.tex("ground").clone();
      t.needsUpdate = true;
      t.repeat.set(200, 200);
      this.ground = new THREE12.Mesh(new THREE12.PlaneGeometry(1200, 1200), new THREE12.MeshStandardMaterial({ map: t, roughness: 1, metalness: 0 }));
      this.ground.rotation.x = -Math.PI / 2;
      this.ground.receiveShadow = true;
      this.scene.add(this.ground);
    }
    this.stations = [];
    this._cbs = [];
    this._tween = null;
    this._last = performance.now();
    this._raf = 0;
    this._fps = { n: 0, t: 0, value: 0 };
    this.applyTheme();
    this._mq = matchMedia("(prefers-color-scheme: dark)");
    this._onTheme = () => this.applyTheme();
    this._mq.addEventListener("change", this._onTheme);
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(container);
    this.resize();
    this._bindPicking();
    this.start();
  }
  get isDark() {
    const t = this.options.theme === "auto" ? document.documentElement.dataset.theme : this.options.theme;
    if (t === "dark") return true;
    if (t === "light") return false;
    return matchMedia("(prefers-color-scheme: dark)").matches;
  }
  /** Sets 'auto' | 'dark' | 'light'. */
  setTheme(t) {
    this.options.theme = t;
    this.applyTheme();
  }
  applyTheme() {
    const c = new THREE12.Color(this.isDark ? 1054491 : 14674156);
    this.scene.background = c;
    const f = this._fog || [60, 400];
    this.scene.fog = new THREE12.Fog(c, f[0], f[1]);
  }
  resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  /** Adds a station, fits lights, fog and camera to it. */
  add(station, { fit = true } = {}) {
    this.stations.push(station);
    this.scene.add(station.object);
    const box = station.bounds();
    if (station.site?.userData.bounds) {
      const s = station.site.userData.bounds;
      box.expandByPoint(new THREE12.Vector3(s.x0, 0, s.z0)).expandByPoint(new THREE12.Vector3(s.x1, 0, s.z1));
    }
    const c = box.getCenter(new THREE12.Vector3());
    const size = box.getSize(new THREE12.Vector3());
    const R = Math.max(8, Math.hypot(size.x, size.z) / 2);
    const sh = R + 4;
    Object.assign(this.sun.shadow.camera, { left: -sh, right: sh, top: sh, bottom: -sh, near: 1, far: sh * 5 });
    this.sun.shadow.mapSize.set(R > 150 ? 2048 : 4096, R > 150 ? 2048 : 4096);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.position.set(c.x + sh * 0.75, sh * 1.6, c.z + sh * 0.6);
    this.sun.target.position.copy(c);
    this._fog = [R * 5 + 60, R * 14 + 300];
    this.camera.far = Math.max(2e3, R * 12);
    this.camera.updateProjectionMatrix();
    this.controls.maxDistance = Math.max(60, R * 5);
    this.applyTheme();
    if (fit) this.fit(box, false);
    return station;
  }
  remove(station) {
    this.stations = this.stations.filter((s) => s !== station);
    station.object.removeFromParent();
  }
  /** Moves the camera to show a box. */
  fit(box, animate = true) {
    const c = box.getCenter(new THREE12.Vector3());
    const size = box.getSize(new THREE12.Vector3());
    const R = Math.max(4, size.length() / 2);
    const fov = this.camera.fov * Math.PI / 180;
    const aspect = Math.max(0.6, Math.min(1.6, this.camera.aspect));
    const dist = R / Math.tan(fov / 2) * (0.7 / Math.min(1, aspect));
    const dir = new THREE12.Vector3(0.55, 0.62, 0.95).normalize();
    this.flyTo({ position: c.clone().add(dir.multiplyScalar(dist)), target: c }, animate ? 0.9 : 0);
  }
  /** Animated camera move to { position, target } (Vector3 or arrays). */
  flyTo(view, seconds = 0.9) {
    const p = Array.isArray(view.position) ? new THREE12.Vector3(...view.position) : view.position.clone();
    const t = Array.isArray(view.target) ? new THREE12.Vector3(...view.target) : view.target.clone();
    if (!seconds) {
      this.camera.position.copy(p);
      this.controls.target.copy(t);
      this.controls.update();
      return;
    }
    this._tween = { k: 0, d: seconds, p0: this.camera.position.clone(), t0: this.controls.target.clone(), p1: p, t1: t };
  }
  /** Registers a function called every frame with (dt, viewer). */
  onFrame(cb) {
    this._cbs.push(cb);
    return () => {
      this._cbs = this._cbs.filter((x) => x !== cb);
    };
  }
  start() {
    if (this._raf) return;
    const loop = (now) => {
      this._raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - this._last) / 1e3);
      this._last = now;
      this.frame(dt);
    };
    this._raf = requestAnimationFrame(loop);
  }
  stop() {
    cancelAnimationFrame(this._raf);
    this._raf = 0;
  }
  /** Renders one frame (called by the loop). */
  frame(dt) {
    if (this._tween) {
      const tw = this._tween;
      tw.k = Math.min(1, tw.k + dt / tw.d);
      const k2 = tw.k < 0.5 ? 2 * tw.k * tw.k : 1 - Math.pow(-2 * tw.k + 2, 2) / 2;
      this.camera.position.lerpVectors(tw.p0, tw.p1, k2);
      this.controls.target.lerpVectors(tw.t0, tw.t1, k2);
      if (tw.k >= 1) this._tween = null;
    }
    this.controls.update();
    for (const s of this.stations) s.update(dt, this.camera);
    for (const cb of this._cbs) cb(dt, this);
    this.renderer.render(this.scene, this.camera);
    const f = this._fps;
    f.n++;
    f.t += dt;
    if (f.t >= 0.5) {
      f.value = f.n / f.t;
      f.n = 0;
      f.t = 0;
    }
  }
  /** Frames per second and renderer counters. */
  info() {
    const i = this.renderer.info;
    return { fps: this._fps.value, drawCalls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures };
  }
  _bindPicking() {
    const el = this.renderer.domElement;
    const ray = new THREE12.Raycaster();
    const ndc = new THREE12.Vector2();
    let down = null;
    const hit = (ev) => {
      const r = el.getBoundingClientRect();
      ndc.set((ev.clientX - r.left) / r.width * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, this.camera);
      for (const s of this.stations) {
        const h = s.pick(ray);
        if (h) return { station: s, ...h };
      }
      return null;
    };
    el.addEventListener("pointerdown", (e) => {
      down = [e.clientX, e.clientY];
    });
    el.addEventListener("pointerup", (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) {
        down = null;
        return;
      }
      down = null;
      const h = hit(e);
      for (const s of this.stations) if (!h || h.station !== s) s.select(null);
      if (h) {
        if (h.kind === "equipment" || h.kind === "part") h.station.select(h.id);
        else h.station.selectConnection(h.id);
      }
      this.dispatchEvent(new CustomEvent("pick", { detail: h }));
    });
    let last = 0;
    el.addEventListener("pointermove", (e) => {
      if (e.buttons) return;
      const now = performance.now();
      if (now - last < 50) return;
      last = now;
      const h = hit(e);
      el.style.cursor = h ? "pointer" : "grab";
      for (const s of this.stations) if (s.labels) s.labels.hovered = h && h.station === s && (h.kind === "equipment" || h.kind === "part") ? h.id : null;
      if (h) {
        const r = this.container.getBoundingClientRect();
        let name;
        if (h.kind === "equipment") name = `${h.id} \xB7 ${h.station.model.get(h.id).def.name}`;
        else if (h.kind === "part") {
          name = `${h.equipment} \xB7 ${h.station.describePart(h.id)?.title || h.part}`;
        } else name = `${h.id} \xB7 ${h.connection.name}`;
        this.tooltip.textContent = name;
        this.tooltip.style.display = "block";
        this.tooltip.style.left = e.clientX - r.left + 14 + "px";
        this.tooltip.style.top = e.clientY - r.top + 14 + "px";
      } else this.tooltip.style.display = "none";
    });
    el.addEventListener("pointerleave", () => {
      this.tooltip.style.display = "none";
    });
  }
  dispose() {
    this.stop();
    this._ro.disconnect();
    this._mq.removeEventListener("change", this._onTheme);
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.overlay.remove();
    this.tooltip.remove();
  }
};

// src/three/preview.js
var shared = null;
function buildEquipmentModel(type, params = {}, level = "high", o = {}) {
  const def = getEquipmentType(type);
  if (!def) throw new Error(`Unknown equipment type "${type}"`);
  const p = resolveParams(def, params);
  const lv = def.build[level] ? level : LEVELS.find((l) => def.build[l]);
  const materials = o.materials || (shared || (shared = new MaterialLibrary()));
  const b = new Builder(materials, lv);
  def.build[lv](b, p);
  const g = o.bake === false ? b.root : bakedToGroup(bakeObject(b.root));
  g.name = type;
  g.userData.params = p;
  return g;
}

// src/core/version.js
var VERSION = "0.7.0";
export {
  Builder,
  CHEMISTRIES,
  CONNECTION_TYPES,
  CU_AMPACITY,
  CableRenderer,
  Connection,
  DESIGN_SPEC_SCHEMA,
  EquipmentInstance,
  EquipmentRenderer,
  FlowRenderer,
  KIND,
  LAYOUT_FIELDS,
  LAYOUT_FORMAT,
  LEVELS,
  LabelLayer,
  MaterialLibrary,
  PART_GROUPS,
  PART_MODES,
  PartsView,
  ROLE_NAMES,
  RULE_GROUPS,
  SAMPLE_PRICE,
  SQRT3,
  STATION_RULES,
  STATUS,
  Simulator,
  Station,
  StationModel,
  VERSION,
  VOLTAGE_CLASS,
  Viewer,
  bakeObject,
  bakedToGroup,
  bilOf,
  buildEquipmentModel,
  buildPartModel,
  buildSite,
  builtInEquipment,
  cabinetDoors,
  cableRadius,
  cellData,
  cellOCV,
  checkLink,
  clamp,
  defaultConnectionType,
  defineEquipment,
  defineStrategy,
  designStation,
  evaluate,
  expandLayout,
  fmt,
  fmtPower,
  fmtVoltage,
  getEquipmentType,
  getStrategy,
  hasEquipmentType,
  injectStyles,
  interpolate,
  interpolateDeep,
  lattice,
  lerp,
  listEquipmentTypes,
  listStrategies,
  lodDistances,
  normalizePort,
  normalizeSpec,
  paramsKey,
  parsePartRef,
  partRef,
  pathLength,
  removeEquipmentType,
  resolveParams,
  resolveParts,
  resolvePorts,
  rotateY,
  routePorts,
  rulesMarkdown,
  runStationRules,
  simplifyPath,
  sizeConnection,
  stdAmps,
  subparts_exports as subparts,
  transformerBody,
  typeCenter,
  typeSize,
  umOf,
  unknownLayoutFields,
  voltageClass
};
