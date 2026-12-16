/*! power-grid-library 0.13.3 | MIT License */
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
  // joins all its power ports together (switchgear, combiner box, loop-feed MV switchgear)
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
  // no electrical behavior (fence, building, decoration)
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
var HZ = 60;
var GAL = 0.264172;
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
var VT_SECONDARY = 120;
function vtRatio(v) {
  return `${fmtVoltage(v)} : ${VT_SECONDARY} V (${Math.round(v / VT_SECONDARY)}:1)`;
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
  const table = [[1e3, 1e3], [1100, 1200], [4160, 4760], [7200, 8250], [13800, 15e3], [24940, 27e3], [34500, 38e3], [46e3, 48300], [69e3, 72500], [115e3, 121e3], [138e3, 145e3], [161e3, 169e3], [23e4, 242e3], [345e3, 362e3], [5e5, 55e4], [765e3, 8e5]];
  for (const [n2, um] of table) if (v <= n2 * 1.02) return um;
  return Math.round(v * 1.05);
}
function bilOf(um) {
  const table = [[1200, 0], [4760, 60], [8250, 95], [15e3, 95], [27e3, 125], [38e3, 150], [48300, 250], [72500, 350], [121e3, 550], [145e3, 650], [169e3, 750], [242e3, 900], [362e3, 1300], [55e4, 1800], [8e5, 2050]];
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
  const { fx, dir, y, h, z0, z1, n: n2 } = o;
  const w = (z1 - z0) / n2;
  const out = [];
  for (let k2 = 0; k2 < n2; k2++) {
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
  cylAB: () => cylAB,
  dcSwitch: () => dcSwitch,
  densityMonitor: () => densityMonitor,
  disconnector: () => disconnector,
  drawParts: () => drawParts,
  electronicsCabinet: () => electronicsCabinet,
  fanUnit: () => fanUnit,
  fuseRow: () => fuseRow,
  gisCover: () => gisCover,
  gisDrive: () => gisDrive,
  gisJoint: () => gisJoint,
  gisModule: () => gisModule,
  gisRun: () => gisRun,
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
  sf6AirBushing: () => sf6AirBushing,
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
  if (o.fiber !== false) ctx.mark("Fiber-optic links", w * 0.36, top * 0.6, fz - 0.05);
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
function capacitorBank(ctx, w, h, d, n2 = 3, o = {}) {
  ctx.box(w, 0.03, d, "darkSteel", 0, 0.015, 0);
  const rows = 2;
  const r = Math.min(w / (n2 * 2.3), d / (rows * 2.3));
  const ch = h - 0.1;
  for (let i = 0; i < n2; i++) for (let j = 0; j < rows; j++) {
    const x = -w / 2 + (i + 0.5) * (w / n2);
    const z = -d / 2 + (j + 0.5) * (d / rows);
    ctx.cyl(r, r, ch, "capacitor", x, 0.03 + ch / 2, z, { seg: 18 });
    ctx.cyl(r * 0.96, r * 0.96, 0.02, "steel", x, h - 0.06, z, { seg: 18 });
    if (!ctx.low) ctx.cyl(r * 1.01, r * 1.01, ch * 0.22, "module", x, 0.03 + ch * 0.55, z, { seg: 18 });
  }
  const zf = -d / 2 + 1.5 * (d / rows) + r;
  ctx.mark("Film capacitor", -w / 2 + 0.5 * (w / n2), 0.03 + ch * 0.35, zf);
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
  ctx.mark("Fiber-optic gate signals", xs[0] + lw * 0.27, h * 0.96, zm + 0.06);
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
function fanUnit(ctx, w, h, d, n2 = 2) {
  ctx.rbox(w, h, d, "dark", 0, h / 2, 0, { r: 0.01 });
  const r = Math.min(w / n2, h) * 0.38;
  const xs = [];
  for (let i = 0; i < n2; i++) {
    const x = -w / 2 + (i + 0.5) * (w / n2);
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
  const xf = xs[Math.min(1, n2 - 1)];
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
  ctx.mark("Protection core (C400)", xs[0], h * 0.55, R + rr);
  ctx.mark("Metering core (0.3B-0.5)", xs[0], h * 0.38, R + rr);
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
  ctx.mark("Secondary terminal box (120 V)", xs[1], h * 0.15, d / 2 + 0.02);
  ctx.mark("Grounding terminal", xs[2] + w / 3 * 0.3, h * 0.05, d / 2 + 0.02);
}
function busbar3(ctx, w, h, L) {
  const xs = [0, 1, 2].map((i) => -w / 2 + (i + 0.5) * (w / 3));
  for (const x of xs) ctx.box(0.012, h * 0.5, L, "copper", x, h * 0.5, 0);
  const n2 = Math.max(2, Math.round(L / 1.4));
  const z0 = -L / 2 + 0.5 * (L / n2);
  for (let k2 = 0; k2 < n2; k2++) {
    const z = -L / 2 + (k2 + 0.5) * (L / n2);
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
  ctx.mark("Copper bars (phase A, B, C)", xs[0], h * 0.75, z0 + L / n2 * 0.5);
  ctx.mark("Epoxy support insulator", xs[1], h * 0.22, z0);
  ctx.mark("Bolted joint", xs[2], h * 0.6, zj);
  ctx.mark("Phase marking (A, B, C)", xs[0], h * 0.5, L / 2 - 0.06);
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
  ctx.mark("Core grounding strap", limbW / 2 + 0.045, h - yoke / 2, pitch * 0.25);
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
  const n2 = ctx.high ? fins : Math.max(6, Math.round(fins / 2));
  ctx.row(n2, w, h * 0.82, 0.018, "tank", 0, h * 0.5, -L / 2 + L / n2 / 2, [0, 0, L / n2]);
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
function fuseRow(ctx, w, h, d, n2) {
  ctx.box(w, 0.03, d, "darkSteel", 0, 0.015, 0);
  const xs = [];
  for (let i = 0; i < n2; i++) {
    const x = -w / 2 + (i + 0.5) * (w / n2);
    xs.push(x);
    for (const y of [0.05, h - 0.03]) ctx.box(0.05, 0.025, d * 0.7, "copper", x, y, 0);
    ctx.cyl(0.025, 0.025, h - 0.1, "porcelainWhite", x, h / 2, 0, { seg: 12 });
    if (!ctx.low) {
      ctx.box(0.014, 0.014, 6e-3, "red", x, h * 0.6, 0.027);
      ctx.box(0.03, 0.015, 0.012, "steel", x, h * 0.42, 0.027);
      if (i > 0) ctx.box(4e-3, h * 0.9, d * 0.9, "black", x - w / n2 / 2, h * 0.48, 0);
    }
    if (ctx.high) ctx.plate([n2 === 2 ? ["DC+", "DC\u2212"][i] : "F" + (i + 1)], Math.min(0.06, w / n2 * 0.7), 0.025, x, 0.015, d / 2 + 2e-3, 0, { bg: "#e9ebe8", fg: "#1d2329", center: true, border: false });
  }
  ctx.mark("Fuse link (ceramic body)", xs[0], h * 0.5, 0.03);
  ctx.mark("Fuse base and contacts", xs[0], 0.05, d * 0.36);
  ctx.mark("Blown-fuse indicator", xs[n2 - 1], h * 0.6, 0.03);
  if (n2 > 1) ctx.mark("Phase barrier", xs[1] - w / n2 / 2, h * 0.85, d * 0.45);
}
function networkBox(ctx, w, h, d) {
  const fz = d / 2;
  ctx.rbox(w, h, d, "darkSteel", 0, h / 2, 0, { r: 4e-3 });
  const n2 = ctx.low ? 4 : 6;
  for (let k2 = 0; k2 < n2; k2++) ctx.box(0.025, h * 0.4, 6e-3, "black", -w * 0.42 + k2 * w * 0.09, h / 2, fz + 2e-3);
  if (!ctx.low) {
    ctx.row(n2, 6e-3, 6e-3, 4e-3, "led", -w * 0.42, h * 0.82, fz + 2e-3, [w * 0.09, 0, 0]);
    ctx.row(4, 0.018, h * 0.3, 6e-3, "steel", w * 0.15, h / 2, fz + 2e-3, [Math.max(0.022, w * 0.06), 0, 0]);
    for (const sx of [-1, 1]) ctx.box(0.02, h, 4e-3, "darkSteel", sx * (w / 2 + 0.01), h / 2, fz - 2e-3);
    ctx.row(2, w * 0.2, h * 0.7, 0.02, "black", -w * 0.2, h / 2, -d / 2 - 0.01, [w * 0.35, 0, 0]);
  }
  if (ctx.high) for (let k2 = 0; k2 < 4; k2++) {
    const x = w * 0.15 + k2 * Math.max(0.022, w * 0.06);
    ctx.pipe([[x, h / 2, fz + 5e-3], [x, h / 2, fz + 0.04], [x, -0.03, fz + 0.05]], 3e-3, "fiber");
  }
  ctx.mark("Copper ports (RJ45)", -w * 0.3, h / 2, fz + 5e-3);
  ctx.mark("Fiber ports (station ring)", w * 0.24, h / 2, fz + 5e-3);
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
  ctx.mark("Ground connection", 0.12, 0.07, 0.025);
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
  ctx.mark("Grounding blade", 0.2, h * 0.3, span / 2);
  ctx.mark("Operating mechanism", 0.075, 0.15, 0.08);
}
function insulatorString(ctx, l, discs) {
  ctx.bushing(l, 0.025, 0.1, discs, "insulatorGrey", 0, 0, 0);
  ctx.box(0.06, 0.06, 0.06, "galvanized", 0, l, 0);
}
function insulatorDiscString(ctx, l, n2) {
  if (ctx.low) ctx.bushing(l, 0.03, 0.12, n2, "insulatorGrey", 0, 0, 0);
  else {
    const s = l / n2;
    for (let k2 = 0; k2 < n2; k2++) {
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
  ctx.mark(`Cap-and-pin insulator discs (${n2})`, 0, l * 0.55, 0.13);
  ctx.mark("Arcing horns", 0.25, 0.18, 0);
  ctx.mark("Suspension clamp", 0, -0.02, 0.04);
  ctx.mark("Line conductor", 0.3, -0.05, 0.016);
  ctx.mark("Top fitting (to the gantry)", 0, l + 0.04, 0.04);
}
function transformerBushing(ctx, h, rb, rs, n2, mat = "porcelainBrown", o = {}) {
  ctx.bushing(h, rb, rs, n2, mat, 0, 0, 0);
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
function postInsulator(ctx, h, rb, rs, n2, mat = "insulatorGrey") {
  ctx.bushing(h, rb, rs, n2, mat, 0, 0, 0);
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
  ctx.mark("Grounded shield connection", 0.035, -0.04, 5e-3);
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
  ctx.mark("Aluminum winding (epoxy-impregnated)", 0, yc + hc * 0.55, 0.36);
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
  const n2 = Math.max(4, Math.round(hc * 7));
  ctx.bushing(hc / 2, 0.09, 0.16, Math.round(n2 / 2), "porcelainBrown", 0, hs + 0.55, 0);
  ctx.cyl(0.14, 0.14, 0.06, "galvanized", 0, hs + 0.55 + hc / 2, 0, { seg: 16 });
  ctx.bushing(hc / 2, 0.09, 0.16, Math.round(n2 / 2), "porcelainBrown", 0, hs + 0.58 + hc / 2, 0);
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
  ctx.mark("Main blade (center break)", -span / 4, yb + 0.03, 0.04);
  ctx.mark("Contact jaw", 0, yb + 0.05, 0.06);
  if (o.earth !== false) ctx.mark("Grounding blade", ex + Math.sign(ex) * 0.22, hs + 0.26 + hp * 0.45, 0.03);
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
  ctx.mark("Ground terminal", w / 2 - 0.08, 0.5, d / 2 + 0.03);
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
var vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
var vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
var vmul = (a, k2) => [a[0] * k2, a[1] * k2, a[2] * k2];
var vlen = (a) => Math.hypot(a[0], a[1], a[2]);
var vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
var vnorm = (a) => vmul(a, 1 / (vlen(a) || 1));
function across(d) {
  const u = vnorm(vcross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  return [u, vcross(d, u)];
}
function cylAB(ctx, a, b, r, mat, o = {}) {
  const THREE13 = T(ctx);
  const d = vsub(b, a);
  const L = vlen(d);
  if (L < 1e-6) return null;
  const q = new THREE13.Quaternion().setFromUnitVectors(new THREE13.Vector3(0, 1, 0), new THREE13.Vector3(...vnorm(d)));
  return ctx.mesh(new THREE13.CylinderGeometry(o.r2 ?? r, r, L, ctx.seg(o.seg || 24), 1, !!o.open), mat, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, { ...o, quaternion: q });
}
function gisModule(ctx, a, b, r, o = {}) {
  const d = vsub(b, a);
  const L = vlen(d);
  if (L < 1e-6) return;
  const n2 = vmul(d, 1 / L);
  const see = !!o.see;
  cylAB(ctx, a, b, r, see ? "gisGhost" : "gisEnclosure", { open: see, shadow: !see, seg: o.seg || 28 });
  const fl = Math.min(0.05, L * 0.12);
  const bar = o.barrier || [];
  if (!ctx.low && o.flanges !== false) {
    [[a, 1, bar[0]], [b, -1, bar[1]]].forEach(([p, s, barrier]) => {
      cylAB(ctx, p, vadd(p, vmul(n2, s * fl)), r * 1.13, see ? "gisGhost" : "gisFlange", { seg: o.seg || 28, open: see });
      if (barrier) cylAB(ctx, vadd(p, vmul(n2, -s * 0.012)), vadd(p, vmul(n2, s * 0.012)), r * 1.1, "resinGreen", { seg: o.seg || 28 });
    });
  }
  if (!see) return;
  const ph = o.phases || 1;
  const rc = o.conductor || (ph === 3 ? r * 0.1 : r * 0.24);
  const ends = o.inset ? [vadd(a, vmul(n2, o.inset[0] || 0)), vsub(b, vmul(n2, o.inset[1] || 0))] : [a, b];
  if (ph === 3) {
    const [u, w] = across(n2);
    for (let k2 = 0; k2 < 3; k2++) {
      const ang = k2 / 3 * TAU + Math.PI / 2;
      const off = vadd(vmul(u, Math.cos(ang) * r * 0.42), vmul(w, Math.sin(ang) * r * 0.42));
      cylAB(ctx, vadd(ends[0], off), vadd(ends[1], off), rc, PHASE_MATS[k2], { seg: 12 });
    }
  } else cylAB(ctx, ends[0], ends[1], rc, "aluminium", { seg: 16 });
  if (o.spacers !== false && !ctx.low) {
    [[a, 1], [b, -1]].forEach(([p, s], k2) => {
      if (o.spacers && o.spacers[k2] === false) return;
      cylAB(ctx, vadd(p, vmul(n2, s * 0.03)), vadd(p, vmul(n2, s * (0.03 + r * 0.45))), r * 0.97, bar[k2] ? "resinGreen" : "resin", { r2: r * 0.42, seg: 24 });
    });
  }
}
function gisRun(ctx, pts, r, o = {}) {
  for (let i = 1; i < pts.length; i++) gisModule(ctx, pts[i - 1], pts[i], r, { ...o, barrier: [i === 1 && o.barrier?.[0], i === pts.length - 1 && o.barrier?.[1]], spacers: [i === 1, i === pts.length - 1] });
  for (let i = 1; i < pts.length - 1; i++) gisJoint(ctx, pts[i], r, o);
}
function gisJoint(ctx, p, r, o = {}) {
  ctx.sphere(r * 1.04, o.see ? "gisGhost" : "gisEnclosure", p[0], p[1], p[2], { seg: 24, shadow: !o.see });
  if (o.see) ctx.sphere(o.phases === 3 ? r * 0.2 : r * 0.3, "aluminium", p[0], p[1], p[2], { seg: 12 });
}
function gisCover(ctx, p, dir, r, o = {}) {
  const n2 = vnorm(dir);
  cylAB(ctx, p, vadd(p, vmul(n2, 0.06)), r * 1.13, o.see ? "gisGhost" : "gisFlange", { seg: 28 });
  if (ctx.high && !o.see) cylAB(ctx, vadd(p, vmul(n2, 0.06)), vadd(p, vmul(n2, 0.08)), r * 0.35, "gisEnclosure", { seg: 16 });
}
function densityMonitor(ctx, p, dir = [0, 0, 1]) {
  if (ctx.low) return;
  const n2 = vnorm(dir);
  const q = vadd(p, vmul(n2, 0.09));
  cylAB(ctx, p, q, 0.012, "steel", { seg: 8 });
  cylAB(ctx, q, vadd(q, vmul(n2, 0.035)), 0.055, "darkSteel", { seg: 18 });
  cylAB(ctx, vadd(q, vmul(n2, 0.035)), vadd(q, vmul(n2, 0.04)), 0.047, "dial", { seg: 18 });
  if (ctx.high) cylAB(ctx, vadd(q, vmul(n2, 0.04)), vadd(q, vmul(n2, 0.044)), 0.03, "screenGreen", { seg: 12, r2: 3e-3 });
}
function gisDrive(ctx, p, dir, w = 0.22, h = 0.28) {
  const n2 = vnorm(dir);
  const c = vadd(p, vmul(n2, 0.1));
  const ry = Math.atan2(n2[0], n2[2]);
  ctx.rbox(w, h, 0.2, "cabinet", c[0], c[1], c[2], { r: 0.015, ry });
  if (ctx.low) return c;
  const f = vadd(p, vmul(n2, 0.205));
  ctx.box(w * 0.5, w * 0.3, 0.01, "dial", f[0], f[1] + h * 0.15, f[2], { ry });
  ctx.box(w * 0.36, 0.02, 0.012, "black", f[0], f[1] + h * 0.15, f[2] + n2[2] * 4e-3 + n2[0] * 4e-3, { ry, rz: Math.PI / 5 });
  ctx.cyl(0.02, 0.02, 0.03, "black", f[0], f[1] - h * 0.22, f[2], { rx: Math.abs(n2[2]) > 0.5 ? Math.PI / 2 : 0, rz: Math.abs(n2[0]) > 0.5 ? Math.PI / 2 : 0, seg: 10 });
  return c;
}
function sf6AirBushing(ctx, h, r) {
  const rs = r * 1.75;
  ctx.cyl(r * 1.25, r * 1.25, 0.08, "gisFlange", 0, 0.04, 0, { seg: 24 });
  ctx.bushing(h, r, rs, Math.max(6, Math.round(h * 7)), "insulatorGrey", 0, 0.08, 0);
  ctx.cyl(r * 0.8, r * 0.8, 0.12, "aluminium", 0, h + 0.14, 0, { seg: 16 });
  ctx.box(r * 2.2, 0.03, r * 0.9, "aluminium", r * 0.9, h + 0.21, 0);
  if (!ctx.low && h > 2) torus(ctx, rs * 1.25, 0.025, "aluminium", 0, h - 0.05, 0, { rx: Math.PI / 2, ts: 28 });
  return h + 0.22;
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
  description: "Changes the AC voltage: the PCS output (for example 690 V) goes up to the collection voltage (for example 34.5 kV). Losses: no-load (iron) losses all the time, load (copper) losses that grow with the square of the load.",
  params: {
    ratedMVA: { default: 5.5, min: 0.05, max: 1e3, unit: "MVA", label: "Rated power" },
    hvVoltage: { default: 34500, min: 1e3, max: 765e3, unit: "V", label: "HV voltage" },
    lvVoltage: { default: 690, min: 200, max: 4e5, unit: "V", label: "LV voltage" },
    lvWindings: { default: 2, options: [1, 2], label: "LV windings (2 = double split)" },
    uk: { default: 0.07, min: 0.03, max: 0.2, label: "Short-circuit impedance uk (HV to both LV halves together)" },
    splitFactor: { default: 3.5, min: 1, max: 4, label: "Split factor Kf (double split: impedance between the LV halves \xF7 uk; 3.5 for halves one above the other)" },
    vectorGroup: { default: "Dyn1", label: "Vector group (ANSI: the LV side lags the HV side by 30\xB0, Dyn1 / YNd1; YNyn0d1 = grounded wye-wye with a buried delta tertiary)" },
    lvNeutral: { default: "none", options: ["none", "reactor", "resistor"], label: "MV neutral (X0) grounding of a grounded-wye LV winding: neutral grounding reactor (US practice at storage and renewable plants) or resistor" },
    ngrOhms: { default: 0, min: 0, max: 500, unit: "\u03A9", label: "Neutral reactor or resistor (0 = auto: a reactor keeps the MV system effectively grounded, X0/X1 = 2.5; a resistor limits a ground fault to 400 A)" },
    cooling: { default: "ONAN", options: ["ONAN", "ONAF", "OFAF"], label: "Cooling" },
    noLoadKW: { default: 0, min: 0, max: 500, unit: "kW", label: "No-load loss (0 = typical)" },
    loadLossKW: { default: 0, min: 0, max: 5e3, unit: "kW", label: "Load loss at rated power (0 = typical)" }
  },
  derive: (p) => {
    const s = Math.max(0.45, Math.min(4, Math.cbrt(p.ratedMVA / 5.5)));
    return { s, hvH: 0.35 + p.hvVoltage / 1e3 * 0.015 };
  },
  size: (p) => [3 * p.s, 0.2 + 1.7 * p.s + Math.max(0.75 * p.s + 0.2 * p.s, p.hvH), padDepth(p)],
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
    ...p.lvWindings === 2 ? [["LV half 1 / half 2", halvesText(s, p)]] : [],
    ["Losses", fmt(s.loss, 1) + " kW"]
  ],
  rated: (p) => [
    ["Rating", fmt(p.ratedMVA, 2) + " MVA, " + p.cooling],
    ["Voltages", fmtVoltage(p.hvVoltage) + " / " + fmtVoltage(p.lvVoltage) + (p.lvWindings === 2 ? " (double split)" : "")],
    ["Vector group", p.vectorGroup],
    ["uk", fmt(p.uk * 100, 1) + " %"],
    ...p.lvWindings === 2 ? [["Split windings", splitText(p)]] : [],
    ...windingsOf(p).tertiary ? [["Tertiary", "buried delta (stabilizing, not brought out)"]] : [],
    ...mvNeutral(p) ? [["MV neutral (X0)", neutralText(mvNeutral(p))]] : []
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
    i0: 5e-3,
    split: p.lvWindings === 2 ? splitImpedances(p) : null,
    mvNeutral: mvNeutral(p)
  };
}
function windingsOf(p) {
  const g = String(p.vectorGroup || "Dyn1").match(/[A-Z]+|[a-z]+/g) || ["D", "yn"];
  const lv = g[1] || "yn";
  return { hv: g[0], lv, lvGrounded: /^yn/.test(lv), tertiary: p.lvWindings !== 2 && g.length >= 3 && g[2] === "d" };
}
function mvNeutral(p) {
  const kind = p.lvNeutral;
  const w = windingsOf(p);
  if (!(kind === "reactor" || kind === "resistor") || p.lvWindings === 2 || !(p.lvVoltage >= 1e3) || !w.lvGrounded) return null;
  const Vph = p.lvVoltage / SQRT3;
  const X1 = p.uk * p.lvVoltage * p.lvVoltage / (p.ratedMVA * 1e6);
  const X0 = (w.tertiary ? 0.85 : 1) * X1;
  const auto = kind === "reactor" ? (2.5 * X1 - X0) / 3 : Vph / 400;
  const ohms = p.ngrOhms > 0 ? p.ngrOhms : auto;
  const R0 = kind === "resistor" ? 3 * ohms : 0;
  const X0t = X0 + (kind === "reactor" ? 3 * ohms : 0);
  const den = Math.hypot(R0, 2 * X1 + X0t);
  const re = -1.5 * R0 + 0.866 * X0t + 1.732 * X1;
  const im = -0.866 * R0 - 1.5 * X0t;
  return {
    kind,
    tertiary: w.tertiary,
    ohms,
    X1,
    X0,
    Vph,
    If: 3 * Vph / den,
    I3: Vph / X1,
    x0x1: X0t / X1,
    r0x1: R0 / X1,
    factor: Math.hypot(re, im) / den,
    effective: X0t / X1 <= 3 && R0 / X1 <= 1,
    seconds: 10
  };
}
function neutralText(n2) {
  return `${n2.kind} ${fmt(n2.ohms, n2.ohms < 10 ? 2 : 1)} \u03A9, ${n2.If >= 1e3 ? fmt(n2.If / 1e3, 1) + " kA" : fmt(n2.If, 0) + " A"} for ${n2.seconds} s, ${n2.effective ? "effectively grounded" : "not effectively grounded"}`;
}
function splitImpedances(p) {
  const kf = p.lvWindings === 2 ? p.splitFactor ?? 3.5 : 0;
  const x1 = p.uk * (1 - kf / 4);
  const x2 = p.uk * kf / 2;
  return { kf, through: p.uk, half: x1 + x2, between: 2 * x2, x1, x2, healthy: kf ? x2 / (x1 + x2) : 0 };
}
var splitText = (p) => {
  const z = splitImpedances(p);
  return `Kf ${fmt(z.kf, 1)}: HV to one half ${fmt(z.half * 100, 1)} %, between the halves ${fmt(z.between * 100, 1)} %`;
};
function halvesText(s, p) {
  const h = s.halves || [{ S: (s.S || 0) / 2 }, { S: (s.S || 0) / 2 }];
  return h.map((x) => fmt(x.S, 2)).join(" / ") + " MVA (" + h.map((x) => fmt(x.S / (p.ratedMVA / 2) * 100, 0)).join(" / ") + " %)";
}
function padDepth(p) {
  return mvNeutral(p) ? Math.max(3.6 * p.s, 2.6 * p.s + 2.9) : 3.6 * p.s;
}
function lvGroups(p) {
  return p.lvWindings === 2 ? [-0.62 * p.s, 0.62 * p.s] : [0];
}
function draw(ctx, p) {
  const s = p.s;
  ctx.pad(3 * s, padDepth(p), 0.2);
  const b = transformerBody(ctx, { s, hvKV: p.hvVoltage / 1e3, lvGroups: lvGroups(p) });
  ctx.plate([`${fmt(p.ratedMVA, p.ratedMVA < 10 ? 1 : 0)} MVA  ${fmtVoltage(p.hvVoltage)}/${fmtVoltage(p.lvVoltage)}`, `${p.vectorGroup}  uk ${fmt(p.uk * 100, 1)} %  ${p.cooling}`], 0.62, 0.2, b.W / 2 + 0.02, 0.2 + b.H * 0.45, 0.3 * s, Math.PI / 2);
  if (ctx.high) ctx.sign(b.W / 2 + 0.02, 0.2 + b.H * 0.45, -0.3 * s, Math.PI / 2, 0.2);
  const n2 = neutralOf(p);
  if (n2) {
    ctx.bushing(n2.hb, 0.05, 0.1, Math.max(3, Math.round(n2.hb * 8)), "porcelainBrown", ...n2.bushing);
    ctx.within(ctx.group(...n2.device), () => neutralGround(ctx));
    if (!ctx.low) ctx.pipe([[n2.bushing[0], n2.bushing[1] + n2.hb, n2.bushing[2]], [n2.bushing[0] + 0.2, n2.bushing[1] + n2.hb + 0.1, n2.bushing[2] - 0.1], [n2.device[0], n2.device[1] + NG_TOP, n2.device[2]]], 0.02, "wire");
  }
  const m = mvNeutralOf(p);
  if (m) {
    ctx.bushing(m.hb, 0.04, 0.08, 3, "porcelainBrown", ...m.bushing);
    ctx.within(ctx.group(...m.device), () => m.kind === "reactor" ? groundingReactor(ctx) : resistorCage(ctx, 0.9, 1.25, 1.1));
    if (!ctx.low) ctx.pipe([[m.bushing[0], m.bushing[1] + m.hb, m.bushing[2]], [m.bushing[0], m.bushing[1] + m.hb + 0.15, m.device[2] + 0.3], [m.device[0], m.device[1] + m.top + 0.15, m.device[2] + 0.3], [m.device[0], m.device[1] + m.top, m.device[2]]], 0.025, "wire");
  }
}
function neutralOf(p) {
  if (!(p.hvVoltage > 52e3 && /^yn/i.test(p.vectorGroup))) return null;
  const s = p.s;
  const top = 0.2 + 1.7 * s;
  return { hb: 0.35 + p.hvVoltage / 1e3 * 5e-3, bushing: [0.35 * s, top, -1 * s], device: [0.7 * s + 0.6 * s, 0.2, -1.3 * s - 0.35 * s] };
}
function mvNeutralOf(p) {
  const n2 = mvNeutral(p);
  if (!n2) return null;
  const s = p.s;
  return { kind: n2.kind, hb: 0.3, bushing: [-0.3 * s, 0.2 + 1.7 * s, -0.55 * s], device: [-0.75 * s - 0.55, 0.2, -1.3 * s - 0.75], top: n2.kind === "reactor" ? GR_TOP : 2.2 };
}
var NG_TOP = 1.55;
var GR_TOP = 1.95;
function neutralGround(ctx) {
  ctx.box(0.5, 0.06, 0.4, "galvanized", 0, 0.03, 0);
  ctx.box(0.1, NG_TOP - 0.1, 0.1, "galvanized", -0.12, (NG_TOP - 0.1) / 2 + 0.06, 0);
  ctx.box(0.03, NG_TOP - 0.05, 0.03, "copper", 0.05, (NG_TOP - 0.05) / 2 + 0.06, 0);
  ctx.cyl(0.11, 0.11, 0.1, "dark", 0.05, 1.1, 0, { seg: 20 });
  ctx.box(0.26, 0.32, 0.16, "cabinet", -0.12, 0.7, 0.13);
  if (!ctx.low) {
    ctx.box(8e-3, 0.36, 8e-3, "black", -0.02, 0.92, 0.06);
    ctx.box(0.16, 0.04, 0.1, "copper", 0.12, 0.08, 0);
    ctx.box(0.03, 6e-3, 0.6, "earthGreen", 0.12, 4e-3, 0.3);
  }
  ctx.mark("Neutral conductor (H0 to the ground grid)", 0.05, 1.4, 0.02);
  ctx.mark("Neutral CT (51N and 87N relays)", 0.05, 1.1, 0.11);
  ctx.mark("CT terminal box", -0.12, 0.7, 0.21);
  ctx.mark("Ground grid connection", 0.12, 0.08, 0.05);
  ctx.mark("Steel support", -0.12, 0.4, 0.05);
}
function groundingReactor(ctx) {
  ctx.box(1, 0.08, 1, "galvanized", 0, 0.36, 0);
  for (const [x, z] of [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]]) ctx.box(0.08, 0.36, 0.08, "galvanized", x, 0.18, z);
  for (const [x, z] of [[-0.3, 0], [0.15, -0.26], [0.15, 0.26]]) ctx.bushing(0.5, 0.04, 0.08, 4, "insulatorGrey", x, 0.4, z);
  ctx.cyl(0.45, 0.45, 0.95, "dark", 0, 1.38, 0, { seg: 32 });
  if (!ctx.low) {
    for (const y of [1.08, 1.38, 1.68]) ctx.cyl(0.455, 0.455, 0.03, "epoxy", 0, y, 0, { seg: 32 });
    for (const a of [0, Math.PI / 3, 2 * Math.PI / 3]) {
      ctx.box(0.95, 0.04, 0.06, "aluminium", 0, 1.88, 0, { ry: a });
      ctx.box(0.95, 0.04, 0.06, "aluminium", 0, 0.9, 0, { ry: a });
    }
    ctx.box(0.12, 0.05, 0.08, "aluminium", 0, GR_TOP - 0.02, 0.3);
    ctx.box(0.12, 0.05, 0.08, "aluminium", 0.48, 0.92, 0);
    ctx.pipe([[0.52, 0.92, 0], [0.62, 0.92, 0], [0.62, 0.06, 0]], 0.018, "copper");
    ctx.cyl(0.08, 0.08, 0.07, "black", 0.62, 0.6, 0, { seg: 16 });
    ctx.box(0.03, 6e-3, 0.5, "earthGreen", 0.62, 4e-3, 0.25);
  }
  ctx.mark("Air-core reactor coil (aluminum conductor in epoxy)", 0, 1.38, 0.46);
  ctx.mark("Post insulators", -0.3, 0.6, 0.06);
  ctx.mark("Top terminal (cable from the X0 bushing)", 0, GR_TOP, 0.3);
  ctx.mark("Ring CT on the ground lead (51N)", 0.62, 0.6, 0.08);
  ctx.mark("Ground connection to the station grid", 0.62, 0.06, 0.1);
  ctx.mark("Steel frame", 0.42, 0.18, 0.46);
}
var ctOf = (a) => [100, 150, 200, 300, 400, 600, 800, 1e3, 1200, 1500, 2e3, 3e3, 4e3, 5e3].find((x) => x >= a) || 5e3;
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
  const vg = String(p.vectorGroup || "Dyn1");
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
  const mvN = mvNeutral(p);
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
        ["Hum (model)", on(st) ? `${2 * HZ} Hz, about 60 dB(A) at 1 m` : "silent"]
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
      description: split ? `Inner copper windings on each limb, split in two halves (one above the other), each with its own leads and its own ${p.hvVoltage > 52e3 ? "busbar section" : "PCS"}. Both halves face the same HV winding, but they are only loosely coupled to each other (split factor Kf ${fmt(splitImpedances(p).kf, 1)}): a short circuit on one half draws limited current and leaves about ${fmt(splitImpedances(p).healthy * 100, 0)} % voltage on the other half, so its ${p.hvVoltage > 52e3 ? "feeders keep" : "PCS keeps"} running. Low voltage, high current.` : "Inner copper winding on each limb, on the low-voltage side. Few turns of thick conductor: low voltage, high current.",
      at: limbs.map((z) => [0, wY, z]),
      labels: PHASES,
      size: [0.38 * s, wH, 0.38 * s],
      explode: limbs.map(() => [0, 0, 0]),
      build: (ctx) => {
        const name = R.Ilv > 1500 ? "Copper foil winding" : "Copper conductor (disc coils)";
        if (!split) return winding(ctx, 0.13 * s, 0.19 * s, wH, "winding", { name });
        const h = wH * 0.47;
        const [a, b] = p.hvVoltage > 52e3 ? ["busbar section A", "busbar section B"] : ["PCS 1", "PCS 2"];
        winding(ctx, 0.13 * s, 0.19 * s, h, "winding", { name: `${name} (lower half: ${a})` });
        ctx.within(ctx.group(0, wH - h, 0), () => winding(ctx, 0.13 * s, 0.19 * s, h, "winding", { name: `Upper half (${b})` }));
      },
      live: (st, q, inst, station, i) => [
        ...split ? [
          [PHASES[i] + " current, half 1 / half 2", (st.halves || [{ S: (st.S || 0) / 2 }, { S: (st.S || 0) / 2 }]).map((h) => fmt(h.S * 1e6 / (SQRT3 * q.lvVoltage), 0)).join(" / ") + " A"],
          ["If one half has a short circuit", "the other keeps " + fmt(splitImpedances(q).healthy * 100, 0) + " % voltage"]
        ] : [[PHASES[i] + " current", fmt(lvAmps(st, q), 0) + " A"]],
        ["Voltage (line to line)", fmtVoltage(q.lvVoltage)],
        ["Current density (model)", fmt(3 * k(st), 2) + " A/mm\xB2"],
        ["Copper losses, this phase", fmt(e.loadLossKW * k(st) * k(st) / 6, 1) + " kW"],
        ["Winding temperature (model)", fmt(wTemp(st, 18), 0) + " \xB0C"]
      ],
      specs: () => [
        ["Voltage", fmtVoltage(p.lvVoltage) + (R.lvStar ? " (star, " + fmt(p.lvVoltage / SQRT3, 0) + " V per phase)" : " (delta)")],
        ["Rated current", fmt(R.Ilv / (split ? 2 : 1), 0) + " A" + (split ? " per half" : "")],
        ...split ? [["Split factor", `Kf ${fmt(splitImpedances(p).kf, 1)} (impedance between the halves \xF7 uk)`], ["Impedance HV to one half", fmt(splitImpedances(p).half * 100, 1) + " % (on the full rating)"]] : [],
        ["Turns per phase (model)", String(R.nLV) + " at " + fmt(R.voltsPerTurn, 0) + " V per turn"],
        ["Conductor", R.Ilv > 1500 ? "copper foil, paper insulated" : "paper-insulated copper strip"],
        ["Insulation level", "max. " + fmt(R.umLV / 1e3, 1) + " kV" + (R.bilLV ? ", BIL " + R.bilLV + " kV" : "")]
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
        ["Insulation level", "max. " + fmt(R.umHV / 1e3, 1) + " kV, BIL " + R.bilHV + " kV"],
        ["Load losses (all three phases)", fmt(e.loadLossKW, 1) + " kW at rated current"]
      ]
    },
    {
      id: "tap-changer",
      name: oltc ? "On-load tap changer (OLTC)" : "Off-circuit tap changer",
      group: "control",
      description: oltc ? "Changes the HV winding taps while the transformer carries load, so the voltage ratio follows the grid voltage. Driven by a motor, controlled by a voltage regulator." : "Selects the HV winding tap (for example 34.5 kV \xB12\xD72.5 %). It may only be moved when the transformer is switched off, so it is set once for the local grid voltage.",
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
        ["Voltage to ground", fmtVoltage(q.hvVoltage / SQRT3)],
        ["Current", fmt(hvAmps(st, q), 1) + " A"],
        ["Loading", fmt(hvAmps(st, q) / stdAmps(R.Ihv * 1.2) * 100, 0) + " %"],
        ...condenser ? [["Oil level", "normal"], ["Capacitance C1 (model)", "420 pF (no change)"]] : []
      ],
      specs: () => [
        ["Type", condenser ? "oil-impregnated paper (condenser) bushing" : "solid porcelain bushing"],
        ["Rated voltage", "max. " + fmt(R.umHV / 1e3, 1) + " kV"],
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
      live: (st, q, inst, station, i) => [
        ["Current", fmt(split && st.halves ? st.halves[i < 3 ? 0 : 1].S * 1e6 / (SQRT3 * q.lvVoltage) : lvAmps(st, q) / (split ? 2 : 1), 0) + " A" + (split ? ` (half ${i < 3 ? 1 : 2})` : "")],
        ["Voltage to ground", fmtVoltage(q.lvVoltage / SQRT3)],
        ["Terminal temperature (model)", fmt(35 + 35 * k(st) * k(st), 0) + " \xB0C"]
      ],
      specs: () => [
        ["Type", "porcelain bushing with copper stem"],
        ["Rated voltage", "max. " + fmt(R.umLV / 1e3, 1) + " kV"],
        ["Rated current", stdAmps(R.Ilv / (split ? 2 : 1) * 1.2) + " A"],
        ["Connection", p.hvVoltage > 52e3 ? "cable or busbar to the MV switchgear" : "cable lugs or flexible busbar from the PCS"]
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
        ["Oil expansion now (model)", fmt(R.oilT * 1e3 / 0.88 * 75e-5 * (oilTop(st) - 20) * GAL, 0) + " gal"]
      ],
      specs: () => [
        ["Oil in the transformer (model)", fmt(R.oilT, 1) + " t mineral oil (" + fmt(R.oilT * 1e3 / 0.88 * GAL, 0) + " gal)"],
        ["Conservator volume (model)", fmt(R.oilT * 1e3 / 0.88 * 0.1 * GAL, 0) + " gal (about 10 %)"],
        ["Buchholz relay", "two floats: alarm (slow gas), trip (oil surge)"],
        ["Breather", "silica gel, orange when dry, green when wet"]
      ]
    },
    ...neutralOf(p) ? [{
      id: "neutral-device",
      name: "HV neutral ground (H0)",
      group: "protection",
      description: `The star point of the ${fmtVoltage(p.hvVoltage)} winding (${p.vectorGroup}) comes out through the H0 bushing on the cover and is solidly grounded: a copper conductor runs through a neutral CT to the station ground grid. US transmission systems are effectively grounded, so the healthy phases stay below about 1.4 times normal voltage during a ground fault and the insulation and arresters can be smaller. The neutral CT feeds the ground overcurrent (51N) and restricted ground-fault (87N) relays.` + (mvN ? ` The ${fmtVoltage(p.lvVoltage)} winding is a grounded wye too: its X0 neutral goes to the neutral grounding ${mvN.kind} on the other side of the tank${mvN.tertiary ? ", and a buried delta tertiary inside the tank gives the zero-sequence currents a path" : ""}.` : R.lvStar ? "" : ` The ${fmtVoltage(p.lvVoltage)} winding is delta and has no neutral: the MV side needs its own grounding transformer.`),
      at: [neutralOf(p).device],
      size: [0.5, NG_TOP, 0.4],
      explode: [0.8, 0, -0.8],
      view: [0.8, 0.5, -1],
      build: (ctx) => neutralGround(ctx),
      live: (st) => [["Neutral connection", "solidly grounded"], ["Neutral current", on(st) ? "\u2248 0 A (balanced load)" : "0 A"], ["Neutral voltage", "\u2248 0 V"], ["51N / 87N relays", "no pick-up"]],
      specs: () => [
        ["Grounding", "solid (effectively grounded transmission system)"],
        ["H0 bushing (model)", p.hvVoltage > 2e5 ? "34.5 kV class, BIL 200 kV (reduced neutral insulation)" : "25 kV class, BIL 150 kV (reduced neutral insulation)"],
        ["Neutral CT", ctOf(R.Ihv) + "/5 A, C400 (IEEE C57.13)"],
        ["Ground conductors", "2 \xD7 4/0 AWG copper to the ground grid"]
      ]
    }] : [],
    ...mvN ? [{
      id: "mv-neutral",
      name: mvN.kind === "reactor" ? "MV neutral grounding reactor (NGR)" : "MV neutral grounding resistor (NGR)",
      group: "protection",
      path: 4,
      description: `The star point (X0) of the ${fmtVoltage(p.lvVoltage)} winding comes out through a small bushing on the cover and goes to the ground grid through this ${mvN.kind}, ${fmt(mvN.ohms, mvN.ohms < 10 ? 2 : 1)} \u03A9. ` + (mvN.kind === "reactor" ? `This is the usual North American design for storage and renewable plants: the main transformer is a grounded wye-wye${mvN.tertiary ? " with a buried delta tertiary" : ""}, and the reactor limits a ground fault on the collection cables to about ${fmt(mvN.If / 1e3, 1)} kA while the system stays effectively grounded (X0/X1 ${fmt(mvN.x0x1, 1)} \u2264 3): the healthy phases rise only to ${fmt(mvN.factor, 2)} times normal, below the 1.39 limit, so the cables, arresters and PCS see a small overvoltage. The inverters cannot ground the system themselves.` : `The resistor limits a ground fault to ${fmt(mvN.If, 0)} A: little damage at the fault, but the system is no longer effectively grounded and the healthy phases rise to ${fmt(mvN.factor, 2)} times normal, so the arresters and cables must be rated for the full line-to-line voltage.`),
      at: [mvNeutralOf(p).device],
      size: mvN.kind === "reactor" ? [1.3, GR_TOP + 0.1, 1] : [0.9, 2.2, 1.1],
      explode: [-0.8, 0, -0.8],
      view: [-0.8, 0.5, -1],
      build: (ctx) => mvN.kind === "reactor" ? groundingReactor(ctx) : resistorCage(ctx, 0.9, 1.25, 1.1),
      live: (st, q, inst, station) => {
        const ef = station?.sim.earthFault;
        const I = ef && inst && ef.gt === inst.id && !ef.tripped ? ef.current : 0;
        return [
          ["Neutral current", I ? fmt(I, 0) + " A (ground fault)" : on(st) ? "\u2248 0 A (balanced system)" : "0 A"],
          ["Neutral voltage", I ? fmt(I * mvN.ohms / 1e3, 1) + " kV" : "\u2248 0 kV"],
          ["State", ef && inst && ef.gt === inst.id ? ef.tripped ? `fault cleared: ${ef.id}.${ef.port} tripped` : `GROUND FAULT on ${ef.id}.${ef.port} (phase ${ef.phase})` : "normal: no ground fault"],
          ["Healthy phases in a fault", fmt(mvN.factor, 2) + " \xD7 normal (" + (mvN.effective ? "effectively grounded" : "not effectively grounded") + ")"]
        ];
      },
      specs: () => [
        ["Type", mvN.kind === "reactor" ? "dry-type air-core reactor, outdoor" : "stainless-steel grid resistor, outdoor cage"],
        ["Impedance", fmt(mvN.ohms, mvN.ohms < 10 ? 2 : 1) + " \u03A9" + (p.ngrOhms > 0 ? "" : mvN.kind === "reactor" ? " (sized for X0/X1 = 2.5)" : " (sized for 400 A)")],
        ["Ground-fault current (strong grid)", (mvN.If >= 1e3 ? fmt(mvN.If / 1e3, 1) + " kA" : fmt(mvN.If, 0) + " A") + " for " + mvN.seconds + " s"],
        ["System grounding", `X0/X1 ${fmt(mvN.x0x1, 1)}, R0/X1 ${fmt(mvN.r0x1, 1)}: ${mvN.effective ? "effectively grounded (IEEE C62.92.1)" : "not effectively grounded"}`],
        ["Ground-lead CT", ctOf(Math.max(200, mvN.If / 10)) + "/5 A, " + (mvN.If > 2e3 ? "C400" : "C200") + " (51N backup for the feeder relays)"]
      ]
    }] : []
  ];
}

// src/core/relay.js
var RELAY_CURVES = Object.freeze({
  U1: { name: "U1 moderately inverse", A: 0.0104, B: 0.0226, p: 0.02 },
  U2: { name: "U2 inverse", A: 5.95, B: 0.18, p: 2 },
  U3: { name: "U3 very inverse", A: 3.88, B: 0.0963, p: 2 },
  U4: { name: "U4 extremely inverse", A: 5.64, B: 0.02434, p: 2 },
  U5: { name: "U5 short-time inverse", A: 342e-5, B: 262e-5, p: 0.02 },
  MI: { name: "IEEE moderately inverse", A: 0.0515, B: 0.114, p: 0.02 },
  VI: { name: "IEEE very inverse", A: 19.61, B: 0.491, p: 2 },
  EI: { name: "IEEE extremely inverse", A: 28.2, B: 0.1217, p: 2 },
  "IEC-SI": { name: "IEC standard inverse (option)", A: 0.14, B: 0, p: 0.02 }
});
var RELAY_MIN_M = 1.05;
var CTI = 0.2;
var RELAY_SETTINGS = Object.freeze({
  curve: "U3",
  feederTD: 2,
  incomerTD: 4
});
function relayTime(curve2, td, m) {
  const c = RELAY_CURVES[curve2];
  if (!c) throw new Error(`Unknown relay curve "${curve2}". Use ${Object.keys(RELAY_CURVES).join(", ")}.`);
  if (!(m > RELAY_MIN_M)) return Infinity;
  return td * (c.A / (m ** c.p - 1) + c.B);
}
function relayFormula(curve2, td, m) {
  const c = RELAY_CURVES[curve2];
  if (!c) throw new Error(`Unknown relay curve "${curve2}".`);
  const n2 = (v) => String(+v.toPrecision(6));
  return `(${m})>${RELAY_MIN_M}?${n2(td)}*(${n2(c.A)}/((${m})**${n2(c.p)}-1)+${n2(c.B)}):1/0`;
}
function relayText(curve2, td) {
  const c = RELAY_CURVES[curve2];
  return `${c.name}${curve2 === "IEC-SI" ? "" : " (IEEE C37.112)"}, TD ${td}`;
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
    voltage: { default: 34500, min: 3e3, max: 52e3, unit: "V", label: "Rated voltage" },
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
      const trip = ef && ef.id === inst?.id && ef.port === x.id ? ef.tripped ? " \xB7 tripped (ground fault)" : " \xB7 GROUND FAULT" : "";
      rows.push([`Panel ${x.name}`, (closed2 ? "closed" : "OPEN") + (f ? ` \xB7 ${fmt(Math.abs(f.I), 1)} A` : "") + trip]);
    }
    return rows;
  },
  rated: (p) => [
    ["Rated voltage", fmtVoltage(p.voltage) + ` (${fmt(umOf(p.voltage) / 1e3, 1)} kV class)`],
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
  const busAmps2 = (s) => Math.hypot(s.P || 0, s.Q || 0) * 1e6 / (SQRT3 * p.voltage);
  const um = umOf(p.voltage);
  const kv2 = fmt(um / 1e3, 1);
  const bil = bilOf(um);
  const bars2 = p.busbarCurrent <= 1250 ? "1 \xD7 10 \xD7 100 mm" : p.busbarCurrent <= 2500 ? "2 \xD7 10 \xD7 100 mm" : "3 \xD7 10 \xD7 120 mm";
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
        const I = busAmps2(s);
        return [
          ["Voltage", s.energized === false ? "0 kV" : fmtVoltage(p.voltage)],
          ["Busbar current", fmt(I, 1) + " A of " + p.busbarCurrent + " A"],
          ["Loading", fmt(I / p.busbarCurrent * 100, 0) + " %"],
          ["Power to grid", fmt(s.P || 0, 3) + " MW"],
          ["Busbar temperature (model)", fmt(30 + 35 * Math.pow(I / p.busbarCurrent, 2), 0) + " \xB0C (limit 105 \xB0C)"]
        ];
      },
      specs: () => [
        ["Rated voltage", "max. " + kv2 + " kV, BIL " + bil + " kV"],
        ["Rated current", p.busbarCurrent + " A"],
        ["Copper per phase", bars2],
        ["Short-time withstand", "31.5 kA for 4 s, peak 80 kA"],
        ["Phase marking", "A, B, C tags: brown, orange, yellow"]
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
          ["Rated voltage", "max. " + kv2 + " kV"],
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
        return [["Ratio", r + " / 5 A"], ["Primary current", fmt(I, 1) + " A"], ["Secondary current", fmt(5 * I / r, 3) + " A"], ["Loading", fmt(I / r * 100, 0) + " % of the rated primary"]];
      },
      specs: (q, i) => {
        const x = power[i] || power[0];
        return [
          ["Ratio", ctRatio(x) + " / 5 A"],
          ["Protection core", "C400 (IEEE C57.13: within 10 % up to 20 \xD7 rated current)"],
          ["Metering core", "0.3B-0.5 (IEEE C57.13 metering class)"],
          ["Thermal rating", "31.5 kA for 4 s"],
          ["Type", "cast-resin ring type"]
        ];
      }
    },
    {
      id: "relay",
      name: "Protection relay",
      group: "protection",
      description: "Numerical relay in the low-voltage compartment of each panel. It reads the CTs (and VTs), and trips the breaker on overcurrent (50/51), ground fault (50N/51N) or other faults within tens of milliseconds.",
      at: p.panels.map((x, i) => [-1, 2.32, zOf(p, i) - w * 0.14]),
      rot: -90,
      labels: p.panels.map((x) => "Relay " + x.name),
      size: [Math.min(0.32, w * 0.32), 0.26, 0.18],
      explode: p.panels.map(() => [-1, 0.5, 0]),
      build: (ctx) => relayUnit(ctx, Math.min(0.32, w * 0.32), 0.26, 0.18),
      live: (s, q, inst, station, i) => {
        const x = p.panels[i];
        if (x.kind === "pt") return [["Function", "Bus voltage, under / over voltage (27/59)"], ["Bus voltage", s.energized === false ? "0 kV" : fmtVoltage(p.voltage)], ["Zero-sequence voltage (59N)", ef(station) && !ef(station).tripped ? "PICK-UP: ground fault on the bus" : "\u2248 0 V"]];
        const c = closed2(inst, station, x);
        const e = ef(station);
        const mine = e && inst && e.id === inst.id && e.port === x.id;
        const status = mine ? e.tripped ? "TRIPPED by ground fault (51N)" : `GROUND FAULT: I0 = ${fmt(e.current, 0)} A, trip in ${fmt(Math.max(0, e.tripAfter - e.t), 1)} s` : c ? "healthy, breaker closed" : "breaker OPEN";
        const fn = x.id === "gnd" ? "50/51, neutral overcurrent (51N, backup)" : x.kind === "line" ? "50/51, 50N/51N, 87L (line)" : "50/51, 50N/51N";
        const I = c ? amps2(s, x) : 0;
        return [["Functions", fn], ["Measured current", fmt(I, 1) + " A"], ["Overcurrent pick-up", fmt(rated(x) * 1.2, 0) + " A"], ["Ground-fault pick-up (51N)", "40 A"], ["Status", status]];
      },
      specs: (q, i) => {
        const x = p.panels[i] || p.panels[0];
        return [
          ["Functions", x.kind === "pt" ? "27 / 59 / 59N (voltage)" : x.kind === "line" ? "50/51, 50N/51N, 87L line differential" : "50/51, 50N/51N, 46 (unbalance)"],
          ...x.kind === "pt" ? [] : [["Overcurrent curve (51)", relayText(RELAY_SETTINGS.curve, x.kind === "line" ? RELAY_SETTINGS.incomerTD : RELAY_SETTINGS.feederTD)]],
          ["Inputs", "4 \xD7 CT (5 A), 4 \xD7 VT (120 V), 16 binary inputs"],
          ["Trip output", "trip coil of the breaker, < 10 ms relay time"],
          ["Communication", "IEC 61850 (GOOSE between panels)"],
          ["Auxiliary supply", "125 V DC from the station battery"]
        ];
      }
    }
  ];
  if (ptPanel >= 0) {
    out.push({
      id: "vt",
      name: "Voltage transformers",
      group: "measurement",
      description: "Three voltage transformers with HV fuses in the PT panel. They step the busbar voltage down to 120 V for the relays, the meters and the EMS.",
      at: [-0.35, 0.92, zOf(p, ptPanel)],
      rot: -90,
      labels: ["VTs PT"],
      size: [w * 0.6, 0.65, 0.3],
      explode: [-1.4, 0, 0],
      build: (ctx) => vtSet(ctx, w * 0.6, 0.65, 0.3, { plate: [vtRatio(p.voltage)] }),
      live: (s, q, inst, station) => {
        const e = ef(station);
        const efOn = e && !e.tripped;
        return [
          ["Ratio", vtRatio(p.voltage)],
          ["Bus voltage", s.energized === false ? "0 kV" : fmtVoltage(p.voltage)],
          ["Secondary", s.energized === false ? "0 V" : "120 V"],
          ["Broken-delta voltage (3V0)", efOn ? "\u2248 208 V: GROUND FAULT" : "\u2248 0 V (healthy)"]
        ];
      },
      specs: () => [
        ["Ratio", vtRatio(p.voltage) + ", broken-delta winding 3 \xD7 69.3 V"],
        ["Accuracy", "0.3 (metering), 1.2 (protection), IEEE C57.13"],
        ["Burden", "30 VA per winding"],
        ["HV fuses", "0.5 A, current-limiting"],
        ["Open-delta winding", "detects ground faults (3U0)"]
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
    hvVoltage: { default: 34500, min: 1e3, max: 52e3, unit: "V", label: "HV voltage" },
    lvVoltage: { default: 480, min: 200, max: 1e3, unit: "V", label: "LV voltage (480Y/277 V)" },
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
        ["Vector group", `Dyn1 (${Math.round(p.lvVoltage)}Y/${Math.round(p.lvVoltage / Math.sqrt(3))} V: neutral for single-phase lighting loads)`],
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
        ["Rated voltage", "max. " + fmt(um / 1e3, 1) + " kV, BIL " + bilOf(um) + " kV"],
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
        ctx.mark("Phase marking (A, B, C)", xs[2], bh * 0.3, 0.05);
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
        ["System", "solidly grounded wye: A, B, C, N, ground"],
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
    const db = c.deadbandHz ?? 0.036;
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
  const n2 = p.cabinets;
  ctx.pad(1.2, 0.8 * n2 + 0.4, 0.16);
  for (let i = 0; i < n2; i++) {
    const z = -0.4 * n2 + 0.4 + i * 0.8;
    ctx.rbox(0.8, 2.2, 0.76, "dark", 0, 1.26, z, { r: 0.02 });
    ctx.box(0.02, 0.45, 0.55, "screenGreen", -0.41, 1.75, z);
    if (high) {
      ctx.box(0.015, 0.7, 0.6, "vent", -0.405, 0.75, z, { uv: [1, 4] });
      ctx.handle(-0.41, 1.25, z + 0.3, { ry: -Math.PI / 2 });
    }
  }
  ctx.plate(["EMS / SCADA"], 0.6, 0.12, -0.415, 2.2, 0, -Math.PI / 2, { bg: "#1d2329", fg: "#fff", center: true, border: false });
  if (p.mast) {
    const z = 0.4 * n2 + 0.1;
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
  const n2 = p.cabinets;
  const zc = (i) => -0.4 * n2 + 0.4 + i * 0.8;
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
        ["Interfaces", "Modbus TCP to PCS and BMS, DNP3 to the grid operator"]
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
  if (n2 >= 2) {
    out.push({
      id: "scada",
      name: "SCADA server and HMI",
      group: "control",
      description: "Collects every measured value, state and alarm in the station, stores the history and shows it to the operators on the HMI screens. It also talks to the grid operator\u2019s dispatch center.",
      at: [0, 0.2, zc(1)],
      rot: -90,
      size: [W, 1.8, 0.6],
      explode: [-1, 0, 0.3],
      build: (ctx) => electronicsCabinet(ctx, W, 1.8, 0.6, { rows: 7, names: ["Power distribution", "Storage array (history)", "SCADA server A", "SCADA server B (standby)", "Front-end processor", "KVM switch", "Patch panel"] }),
      live: (s, q, inst, station) => {
        if (!station) return [];
        const sum = station.sim.summary;
        return [["Equipment monitored", String(station.model.equipment.size)], ["Data points (model)", String(station.model.equipment.size * 40)], ["Average SOC", fmt(sum.soc * 100, 1) + " %"], ["Active alarms", station.sim.earthFault ? "1 (ground fault)" : "0"]];
      },
      specs: () => [
        ["Servers", "2, hot standby"],
        ["History", "1 s values kept for 2 years"],
        ["Operator stations", "2 HMI screens in the control room"],
        ["Time stamps", "from the GPS clock, 1 ms resolution"]
      ]
    });
  }
  if (n2 >= 3) {
    const extra = [];
    for (let i = 2; i < n2; i++) extra.push(i);
    out.push({
      id: "rtu",
      name: "Telecontrol and metering",
      group: "communication",
      description: "Remote terminal units, energy meters and protocol gateways (DNP3, IEC 61850, Modbus) for the grid operator and the plant owner.",
      at: extra.map((i) => [0, 0.2, zc(i)]),
      rot: -90,
      labels: extra.map((i) => "Cabinet " + (i + 1)),
      size: [W, 1.8, 0.6],
      explode: extra.map(() => [-1, 0, 0.6]),
      build: (ctx) => electronicsCabinet(ctx, W, 1.8, 0.6, { rows: 6, moduleMat: "dark", names: ["Power supply", "Remote terminal unit (RTU)", "Protocol gateway (DNP3)", "Energy meters", "Dispatch data network router", "Firewall (NERC CIP perimeter)"] }),
      live: (s, q, inst, station) => [["Protocols", "DNP3, IEC 61850, Modbus TCP"], ["Link to dispatch", station ? "connected" : "\u2014"], ["Messages per second (model)", station ? "420" : "0"]],
      specs: () => [
        ["Protocols", "DNP3 (IEEE 1815), IEC 61850, Modbus TCP"],
        ["Channels", "2 independent links to dispatch (main + backup)"],
        ["Security", "encryption device, one-way zone separation"]
      ]
    });
  }
  out.push({
    id: "network",
    name: "Station network switch",
    group: "communication",
    description: "Ethernet switches and firewall: the data links to every PCS, BMS and relay meet here (often on fiber in a ring, so one broken cable does not stop control).",
    at: [0, 2.06, zc(n2 - 1)],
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
      ["Ports", "24 \xD7 copper (RJ45), 4 \xD7 fiber (SFP)"],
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
    at: [0.2, 2.37, zc(n2 - 1) - 0.15],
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
    voltage: { default: 34500, min: 400, max: 765e3, unit: "V", label: "Grid voltage" },
    frequency: { default: 60, options: [60, 50], unit: "Hz", label: "Frequency" },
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
      const n2 = Math.max(4, Math.round(p.voltage / 15e3));
      ctx.bushing(n2 * 0.15, 0.03, 0.12, n2, "insulatorGrey", 0, p.h - n2 * 0.15 - 0.3, z);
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
      ["Accuracy class", "0.2 (ANSI C12.20)"]
    ],
    specs: () => [
      ["Accuracy", "ANSI C12.20 class 0.2 (active and reactive)"],
      ["Inputs", "3 \xD7 CT \u2026/5 A, 3 \xD7 VT \u2026/120 V"],
      ["Registers", "import and export, kWh and kvarh, 15-minute profile"],
      ["Communication", "to the grid operator and the ISO (DNP3)"]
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
        live: (s) => [["Current", amps2(s)], ["Voltage to ground", ue], ["Cable loading", fmt(Math.abs(s.I || 0) / 500 * 100, 0) + " % of 500 A"]],
        specs: () => [
          ["Rated voltage", "max. " + umk + " kV, BIL " + bil + " kV"],
          ["Cable (model)", "1 \xD7 300 mm\xB2 XLPE, aluminum, per phase"],
          ["Type", "outdoor, cold-shrink, silicone sheds"],
          ["Creepage distance", creep]
        ]
      },
      {
        id: "surge-arrester",
        name: "Surge arresters",
        group: "protection",
        description: "Metal-oxide arresters between each phase and ground. They do nothing at normal voltage, but conduct a lightning or switching surge to ground before it can damage the cable and the switchgear.",
        at: zs.map((z) => [0.32, p.h - 2, z * 0.3]),
        labels: PH,
        size: [0.25, 0.7, 0.2],
        explode: zs.map((z) => [0.9, 0, z * 0.3]),
        build: (ctx) => {
          ctx.box(0.34, 0.05, 0.05, "steel", -0.17, 0.02, 0);
          surgeArrester(ctx, 0.7);
        },
        live: () => [["Voltage across (phase to ground)", ue], ["Leakage current (model)", "0.3 mA"], ["Surges counted", "0"]],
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
        description: "Post insulators on the cross-arm hold the three line conductors and keep them away from the grounded pole.",
        at: zs.map((z) => [0, p.h - 0.3, z]),
        labels: PH,
        size: [0.18, 0.55, 0.18],
        explode: zs.map((z) => [0, 0.8, z * 0.2]),
        build: (ctx) => postInsulator(ctx, 0.55, 0.03, 0.09, 6),
        live: (s) => [["Voltage to ground", ue], ["Line current", amps2(s)], ["Leakage current (model)", "< 0.1 mA (dry)"]],
        specs: () => [
          ["Type", "porcelain post insulator, 6 sheds"],
          ["Rated voltage", "max. " + umk + " kV"],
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
  const n2 = Math.max(4, Math.round(p.voltage / 15e3));
  const dh = Math.min(4.5, 2.2 + kv2 * 0.01);
  const Ir = stdAmps(Math.max(1250, Isc / 20));
  return [
    {
      id: "disconnector",
      name: "Line disconnectors",
      group: "switching",
      path: 1,
      description: "Open-air disconnectors with grounding blades. They give a visible open gap to isolate the line for maintenance. They are opened only after the breaker has interrupted the current.",
      at: zs.map((z) => [-2.2, 0, z]),
      rot: 90,
      labels: PH,
      size: [0.3, dh, 1.6],
      explode: zs.map((z) => [-1.5, 0, z * 0.2]),
      build: (ctx) => disconnector(ctx, 1.4, dh),
      live: (s) => [["State", "closed"], ["Grounding blade", "open"], ["Current", amps2(s)], ["Rule", "open only without load"]],
      specs: () => [
        ["Rated voltage", "max. " + umk + " kV, BIL " + bil + " kV"],
        ["Rated current", Ir + " A"],
        ["Short-time current", fmt(Math.min(63, Math.ceil(Isc / 1e3)), 0) + " kA for 3 s"],
        ["Grounding switch", "yes, interlocked with the main blade"]
      ]
    },
    {
      id: "surge-arrester",
      name: "Surge arresters",
      group: "protection",
      description: "Metal-oxide arresters between each phase and ground at the line entry. They conduct lightning and switching surges to ground and protect the station equipment.",
      at: zs.map((z) => [-1, 0, z]),
      labels: PH,
      size: [0.3, 2 + 0.05 * n2, 0.3],
      explode: zs.map((z) => [-0.6, 0, z * 0.3]),
      build: (ctx) => {
        ctx.box(0.16, 2, 0.16, "galvanized", 0, 1, 0);
        ctx.within(ctx.group(0, 2, 0), () => surgeArrester(ctx, 0.25 * n2));
      },
      live: () => [["Voltage across (phase to ground)", ue], ["Leakage current (model)", "0.5 mA"], ["Surges counted", "0"]],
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
      description: "Strings of " + n2 + " insulator discs hang the line conductors from the gantry beam. More discs for higher voltage.",
      at: zs.map((z) => [0, p.h - n2 * 0.15 - 0.3, z]),
      labels: PH,
      size: [0.24, n2 * 0.15, 0.24],
      explode: zs.map((z) => [0, 0, z * 0.25]),
      build: (ctx) => insulatorDiscString(ctx, n2 * 0.15, n2),
      live: (s) => [["Voltage to ground", ue], ["Voltage per disc (model)", fmt(p.voltage / Math.sqrt(3) / n2 / 1e3, 1) + " kV"], ["Line current", amps2(s)]],
      specs: () => [
        ["Discs", `${n2} \xD7 toughened glass, cap and pin`],
        ["Rated voltage", "max. " + umk + " kV"],
        ["Creepage distance", fmt(n2 * 320, 0) + " mm (" + n2 + " \xD7 320 mm)"],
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
  name: "STATCOM (reactive power)",
  category: "conversion",
  role: "converter",
  description: "A STATCOM (static synchronous compensator): a converter without a battery that gives or absorbs reactive power to support the grid voltage and keep the power factor at the grid connection.",
  params: {
    ratedMvar: { default: 5, min: 0.5, max: 200, unit: "Mvar", label: "Rated reactive power" },
    voltage: { default: 34500, min: 400, max: 66e3, unit: "V", label: "Connection voltage" },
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
  ctx.plate(["STATCOM  \xB1" + fmt(p.ratedMvar, 1) + " Mvar"], 0.7, 0.14, -L / 2 - 0.035, 2, 0.5, -Math.PI / 2, { bg: "#1d2329", fg: "#fff", center: true, border: false });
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
  const Lr = 0.15 * Zb / (2 * Math.PI * HZ);
  const cellV = Math.round(p.voltage / SQRT3 * Math.SQRT2 * 1.1 / cells);
  const lossKW = p.ratedMvar * 1e3 * (1 - p.eta);
  const nFans = Math.max(2, Math.round(L / 1.5));
  const rows = Math.min(10, cells);
  return [
    {
      id: "controller",
      name: "STATCOM controller",
      group: "control",
      description: "Measures the grid voltage and current at high speed and decides how much reactive power to give or absorb. It follows the Q set-point or voltage target from the EMS.",
      at: [-L / 2 + 0.5, 0.3, -0.6],
      size: [0.7, 2, 0.7],
      explode: [-1.2, 0, 0],
      build: (ctx) => electronicsCabinet(ctx, 0.7, 2, 0.7, { rows: 5, screen: true, screenName: "Controller screen", names: ["Power supplies", "Measurement board (fast sampling)", "Main controller (DSP + FPGA)", "Cell fiber interface", "Communication (EMS, SCADA)"] }),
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
        ["Processor", "DSP + FPGA, fiber links to every cell"],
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
        ["Type", "dry air-core, aluminum winding, outdoor"],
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
  description: "The outdoor high-voltage bay between the main transformer and the grid line: an SF6 circuit breaker that can switch and clear faults, disconnectors with grounding switches for a visible gap, current and voltage transformers for protection and metering, and surge arresters.",
  params: {
    voltage: { default: 138e3, min: 34500, max: 55e4, unit: "V", label: "Rated voltage" },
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
  rated: (p) => [["Voltage", fmtVoltage(p.voltage)], ["Breaker", `${p.ratedCurrent} A, ${p.breakingKA} kA, SF6`], ["CT ratio", `${p.ctPrimary}/5 A`]],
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
    ["Rated voltage", "max. " + umk + " kV, BIL " + bil + " kV"],
    ["Rated current", p.ratedCurrent + " A"],
    ["Short-time current", p.breakingKA + " kA for 3 s"],
    ["Type", "double-side break (center break), horizontal"],
    ["Drive", "motor, 125 V DC, with manual crank and interlocks"]
  ];
  return [
    {
      id: "arrester",
      name: "Surge arresters",
      group: "protection",
      description: "Metal-oxide arresters next to the main transformer, one per phase. At normal voltage they are insulators; a lightning or switching surge makes them conduct to ground, so the surge never reaches the transformer windings. The counter at the base records each operation.",
      at: phaseAt(p.xs[0]),
      labels: PH3,
      size: [0.5, p.tops[0], 0.5],
      explode: zs.map((z) => [-1.2, 0, z * 0.2]),
      build: (ctx) => arresterOnSupport(ctx, p.hs, p.ha),
      live: (s) => [["Voltage across (phase to ground)", s.energized === false ? "0 kV" : ue], ["Leakage current (model)", "0.4 mA (resistive 0.08 mA)"], ["Operations counted", "0"]],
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
      name: "Transformer disconnector and grounding switch",
      group: "switching",
      path: 3,
      description: "Two rotating post insulators carry a blade: when they turn, the blade swings open and leaves a visible air gap. It may only move when the breaker is open (interlock). The red grounding blade connects the transformer side to ground for safe maintenance.",
      at: phaseAt(p.xs[1]),
      labels: PH3,
      size: [p.span + 0.5, p.tops[1], 0.5],
      explode: zs.map(() => [0, 0.9, 0]),
      build: (ctx) => hvDisconnector(ctx, p.hs, p.span, p.hp, { earth: "left" }),
      live: (s, q, inst, station) => [["Disconnector", "closed"], ["Grounding switch", "open"], ["Interlock", closed(inst, station) ? "locked: the breaker is closed" : "free: the breaker is open"], ["Current", cur(s)], ["Contact temperature (model)", fmt(30 + 30 * k2(s) * k2(s), 0) + " \xB0C"]],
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
        ["Rated voltage", "max. " + umk + " kV, BIL " + bil + " kV"],
        ["Rated current", p.ratedCurrent + " A"],
        ["Breaking current", p.breakingKA + " kA (short circuit)"],
        ["Interrupter", "self-blast SF6, one break per pole"],
        ["Operating sequence", "O \u2013 0.3 s \u2013 CO \u2013 3 min \u2013 CO"],
        ["Break time", "\u2264 3 cycles (50 ms at 60 Hz)"]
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
        ["Supply", "125 V DC motor and coils"],
        ["Coils", "1 closing, 2 trip coils (separate circuits)"],
        ["Mechanical life", "10 000 operations"]
      ]
    },
    {
      id: "ct",
      name: "Current transformers",
      group: "measurement",
      path: 1,
      description: `Oil-filled current transformers: the line conductor passes through the head on top. Several secondary cores give ${p.ctPrimary}/5 A copies of the current: protection cores (C800) for the relays and an accurate core (IEEE C57.13 metering class 0.3B-1.8) for the revenue meter.`,
      at: phaseAt(p.xs[3]),
      labels: PH3,
      size: [0.7, p.tops[3], 0.5],
      explode: zs.map(() => [0.6, 0.9, 0]),
      build: (ctx) => ctHead(ctx, p.hs, p.hct),
      live: (s) => [["Primary current", cur(s)], ["Ratio", `${p.ctPrimary}/5 A`], ["Secondary current", fmt(5 * amps(s, p) / p.ctPrimary, 3) + " A"], ["Loading", fmt(amps(s, p) / p.ctPrimary * 100, 0) + " % of the rated primary"], ["Cores", "C800 (protection), 0.3B-1.8 (metering)"]],
      specs: () => [
        ["Ratio", `${p.ctPrimary}/5 A (several secondary cores)`],
        ["Protection cores", "3 \xD7 C800 (IEEE C57.13)"],
        ["Metering core", "0.3 B-0.5 (revenue meter)"],
        ["Insulation", "oil and paper, Um " + umk + " kV, BIL " + bil + " kV"],
        ["Short-time current", p.breakingKA + " kA for 3 s"]
      ]
    },
    {
      id: "line-disconnector",
      name: "Line disconnector and grounding switch",
      group: "switching",
      path: 4,
      description: "Isolates the bay from the line with a visible gap. Its grounding switch grounds the line side before anyone works on the line; it is interlocked with the breaker and with the voltage on the line.",
      at: phaseAt(p.xs[4]),
      labels: PH3,
      size: [p.span + 0.5, p.tops[4], 0.5],
      explode: zs.map(() => [0, 0.9, 0]),
      build: (ctx) => hvDisconnector(ctx, p.hs, p.span, p.hp, { earth: "right" }),
      live: (s, q, inst, station) => [["Disconnector", "closed"], ["Grounding switch", "open"], ["Line voltage", s.energized === false ? "0 kV" : fmtVoltage(p.voltage)], ["Current", cur(s)], ["Contact temperature (model)", fmt(30 + 30 * k2(s) * k2(s), 0) + " \xB0C"]],
      specs: disc
    },
    {
      id: "cvt",
      name: "Capacitor voltage transformers",
      group: "measurement",
      path: 5,
      description: `A capacitor divider in the porcelain column and an electromagnetic unit in the base turn ${ue} into ${fmt(120 / SQRT3, 1)} V for protection, metering and synchronising. The same capacitor can carry carrier signals on the line.`,
      at: phaseAt(p.xs[5]),
      labels: PH3,
      size: [0.6, p.tops[5], 0.5],
      explode: zs.map(() => [1.2, 0, 0]),
      build: (ctx) => cvtColumn(ctx, p.hs - 0.3, p.hcv),
      live: (s, q, inst, station) => [["Primary (phase to ground)", s.energized === false ? "0 kV" : ue], ["Secondary", fmt(s.energized === false ? 0 : 120 / SQRT3, 1) + " V"], ["Frequency", station ? fmt(station.sim.f, 3) + " Hz" : "\u2014"], ["Accuracy", "0.2 / 3P"]],
      specs: () => [
        ["Ratio", vtRatio(p.voltage)],
        ["Capacitance (model)", fmt(kv2 > 200 ? 5e3 : 1e4, 0) + " pF"],
        ["Accuracy", "0.3 (metering), 1.2 (protection), IEEE C57.13"],
        ["Carrier coupling", "yes: line signals 40\u2013500 kHz"]
      ]
    },
    {
      id: "conductors",
      name: "Bay conductors",
      group: "conductor",
      description: "Aluminum conductors join the devices of each phase, high above the ground for safety. The whole bay current flows through them.",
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
        ctx.mark("Aluminum conductor (one per phase)", (p.xs[0] + p.xs[1]) / 2, Math.min(p.tops[0], p.tops[1]) + 0.08, zl);
        ctx.mark("Terminal clamp (bolted)", p.xs[2], p.tops[2] + 0.13, zl);
        ctx.mark("Line entry (from the overhead line)", p.xs[0] - 0.9, p.tops[0] + 0.42, zl * 0.4);
        ctx.mark("Exit to the station busbar", p.xs[5] + 0.9, p.tops[5] + 0.32, zs[zs.length - 1] * 0.4);
        ctx.mark("Phase spacing " + fmt(p.ph, 1) + " m", p.xs[3], p.tops[3] + 0.15, 0);
      },
      live: (s) => [["Current per phase", cur(s)], ["P / Q", fmt(s.P || 0, 2) + " MW / " + fmt(s.Q || 0, 2) + " Mvar"], ["Conductor temperature (model)", fmt(30 + 40 * k2(s) * k2(s), 0) + " \xB0C (limit 80 \xB0C)"]],
      specs: () => [
        ["Conductor", Math.ceil(p.ratedCurrent / 850) > 1 ? `${Math.ceil(p.ratedCurrent / 850)} \xD7 400 mm\xB2 aluminum, steel reinforced (bundle, about 850 A each)` : "1 \xD7 400 mm\xB2 aluminum, steel reinforced (about 850 A)"],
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
      live: (s, q, inst, station) => [["Control", "remote"], ["Breaker", breakerState(inst, station)], ["Disconnectors", "closed, grounding switches open"], ["Interlocks", "healthy"], ["Heater", "auto"]],
      specs: () => [
        ["Functions", "local / remote control, interlocks, position indication"],
        ["Supply", "125 V DC control, 120 V AC heaters and lights"],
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
  description: "A zig-zag transformer that makes a neutral point for the MV system (the main transformer MV winding is delta and has none), and a resistor between that neutral and ground. In a ground fault the resistor limits the current to a known value, so the feeder relay trips only the faulty cable and the overvoltage stays low.",
  params: {
    voltage: { default: 34500, min: 6e3, max: 52e3, unit: "V", label: "System voltage" },
    faultCurrentA: { default: 400, min: 50, max: 2e3, unit: "A", label: "Ground-fault current (resistor)" },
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
  rated: (p) => [["Voltage", fmtVoltage(p.voltage)], ["Ground-fault current", p.faultCurrentA + " A for " + p.ratingSeconds + " s"], ["Resistor", fmt(p.ohm, 1) + " \u03A9"], ["Winding", "ZN (zig-zag)"]],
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
  if (!ef) return "normal: no ground fault";
  return ef.tripped ? `fault cleared: ${ef.id}.${ef.port} tripped` : `GROUND FAULT on ${ef.id}.${ef.port} (phase ${ef.phase})`;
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
      description: "Each limb carries two half-windings of two different phases, wound in opposite directions. Normal three-phase currents cancel in each limb, so only a tiny magnetising current flows. A ground fault current is the same in all three phases (zero sequence): it does not cancel, flows easily and returns to the faulty phase.",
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
        ["Insulation", "max. " + umk + " kV, BIL " + bilOf(um) + " kV"]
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
      live: (st, q, inst, station, i) => [["Voltage to ground", st.energized === false ? "0 kV" : fmtVoltage(Ue)], ["Current", fmt(flowing(inst, station) ? fault(inst, station).current / 3 : 0, 1) + " A"]],
      specs: () => [
        ["Rated voltage", "max. " + umk + " kV"],
        ["Rated current", "250 A"],
        ["Type", "porcelain, solid stem"]
      ]
    },
    {
      id: "neutral-bushing",
      name: "Neutral bushing",
      group: "conductor",
      path: 2,
      description: "The star point of the zig-zag winding comes out here. Normally it sits at ground potential; in a ground fault it rises to the phase voltage minus the drop in the winding.",
      at: [nb.x, nb.y, nb.z],
      size: [0.16, nb.h, 0.16],
      explode: [0, 0.6 * s, 0],
      build: (ctx) => transformerBushing(ctx, nb.h, 0.04, 0.08, 3, "porcelainBrown"),
      live: (st, q, inst, station) => [["Neutral voltage", flowing(inst, station) ? fmt(fault(inst, station).current * p.ohm / 1e3, 1) + " kV" : "\u2248 0 kV"], ["Neutral current", fmt(neutralA(inst, station), 1) + " A"], ["State", flowing(inst, station) ? "carrying the ground-fault current" : "at ground potential"]],
      specs: () => [
        ["Rated voltage", "max. " + umk + " kV (the neutral can rise to the phase voltage)"],
        ["Rated current", p.faultCurrentA + " A for " + p.ratingSeconds + " s"],
        ["Connection", "cable to the neutral resistor through the CT"]
      ]
    },
    {
      id: "neutral-ct",
      name: "Neutral current transformer",
      group: "measurement",
      path: 3,
      description: "Measures the current from the neutral to ground. Its relay is the backup: if a feeder relay fails to clear a ground fault, it trips the grounding panel and then the main transformer MV breaker.",
      at: ctAt(p),
      size: [0.3, 0.5, 0.25],
      explode: [-0.4, 0.5, 0.6],
      build: (ctx) => neutralCT(ctx),
      live: (st, q, inst, station) => [["Ratio", ctP + "/5 A"], ["Primary current", fmt(neutralA(inst, station), 1) + " A"], ["Secondary current", fmt(5 * neutralA(inst, station) / ctP, 3) + " A"], ["Backup relay (51N)", neutralA(inst, station) >= 40 ? "picked up, trips after 2.0 s" : "no pick-up (pick-up 40 A)"], ["Backup trip", "after 2.0 s"]],
      specs: () => [
        ["Ratio", ctP + "/5 A"],
        ["Core", "C200 (IEEE C57.13)"],
        ["Relay", "neutral overcurrent 51N, 2.0 s (backup for the feeder relays)"],
        ["Type", "ring core, low-voltage insulated (the cable carries the insulation)"]
      ]
    },
    {
      id: "resistor",
      name: "Neutral resistor (NGR)",
      group: "protection",
      path: 4,
      description: `Stainless-steel resistor grids in a ventilated cage, ${fmt(p.ohm, 1)} \u03A9 between the neutral and ground. They limit the ground-fault current to ${p.faultCurrentA} A: enough for the relays to detect, small enough to keep damage and overvoltage low. The fault energy heats the grids for a few seconds.`,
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
  description: "The secondary equipment: protection relays for the grid line, the main transformer and the MV busbar, a fault recorder, the revenue meters at the grid connection and the link to the grid operator (AGC, voltage schedule, PMU). They read current and voltage transformers and decide in milliseconds which breaker must open.",
  params: {
    transformer: { default: true, options: [true, false], label: "Main transformer protection panel" },
    lineVoltage: { default: 138e3, min: 400, max: 765e3, unit: "V", label: "Grid line voltage" }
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
      ["Protection", ef ? ef.tripped ? `tripped ${ef.id}.${ef.port} (ground fault)` : `GROUND FAULT on ${ef.id}.${ef.port}` : "all healthy, no pick-up"],
      ["Fault records", String(sim.faultRecords || 0)],
      ["Energy exported / imported", fmt(sim.energy.exportedMWh, 2) + " / " + fmt(sim.energy.importedMWh, 2) + " MWh"],
      ["Time sync", "GPS, \xB11 \xB5s"]
    ];
  },
  rated: (p) => [["Panels", p.panels.length + " \xD7 800 mm"], ["Auxiliary supply", "125 V DC"]],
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
  "busbar-protection": ["Busbar differential (87B)", "Ground-fault selection (51N per feeder)", "Breaker failure (50BF)"],
  "fault-recorder": ["Fault recorder unit (96 channels)", "Hard disk and GPS time input"],
  metering: ["Main meter (class 0.2)", "Check meter (class 0.2)", "Meter data terminal", "Power quality analyzer"],
  dispatch: ["AGC and voltage schedule controller", "PMU (synchrophasors)", "Dispatch data router"]
};
function find(station) {
  const all = station ? [...station.model.equipment.values()] : [];
  const trs = all.filter((e) => e.type === "transformer");
  return {
    grid: all.find((e) => e.role === "grid"),
    mt: trs.find((t) => t.params.lvVoltage >= 1e3) || null,
    bay: all.find((e) => e.type === "hv-bay" || e.type === "gis") || null,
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
      description: `Protects the ${fmtVoltage(p.lineVoltage)} line to the grid. Distance protection (21) measures the impedance to a fault and trips fast for faults on this line; line differential (87L) compares the currents at both ends over a fiber link. Auto-reclose closes the breaker again after a short lightning fault.`,
      specs: () => [
        ["Main 1", "distance protection 21, 4 zones"],
        ["Main 2", "line differential 87L over fiber"],
        ["Auto-reclose", "single and three pole, 1 shot"],
        ["Trip time", "< 30 ms in zone 1"],
        ["Line", lk + " to the grid substation"]
      ],
      live: (s, q, inst, station) => {
        const { grid, bay } = find(station);
        const I = grid?.state.I || 0;
        const port = bay ? [...bay.breakers].find((b) => /^line/.test(b)) || [...bay.breakers][0] : null;
        const cb = bay && station && port ? station.sim.isBreakerClosed(bay.id, port) ? "closed" : "open" : "\u2014";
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
        ["Backup", "overcurrent 50/51 on both sides (U3 very inverse, above the MV incomer), neutral 51N"],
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
      description: "Busbar differential (87B): the current into the MV busbar must equal the current out. It also collects the ground-fault (zero-sequence) signals of the feeders, so a cable fault trips only its own feeder breaker.",
      specs: () => [
        ["Main", "busbar differential 87B (low impedance)"],
        ["Ground faults", "selects the faulty feeder (51N per feeder)"],
        ["Breaker failure", "50BF: trips the neighbors after 150 ms"],
        ["Inputs", "CTs of every MV panel"]
      ],
      live: (s, q, inst, station) => {
        const { swg } = find(station);
        const ef = station?.sim.earthFault;
        const I = swg ? Math.hypot(swg.state.P || 0, swg.state.Q || 0) * 1e6 / (SQRT3 * swg.params.voltage) : 0;
        return [["Busbar current", fmt(I, 1) + " A"], ["Differential (in \u2212 out)", "0.0 A"], ["Feeder ground fault (51N)", ef ? ef.tripped ? `tripped ${ef.port.toUpperCase()}` : `pick-up on ${ef.port.toUpperCase()}: ${fmt(ef.current, 0)} A` : "no pick-up"]];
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
        return [["Records", String(sim?.faultRecords || 0)], ["Last event", ef ? `ground fault ${ef.id}.${ef.port}, phase ${ef.phase}, ${fmt(ef.current, 0)} A` + (ef.tripped ? ", cleared" : "") : "none"], ["Sampling", "10 kHz, 96 analog channels"], ["Time sync", "GPS"]];
      }
    },
    metering: {
      name: "Revenue metering",
      group: "measurement",
      path: 4,
      description: "The billing meters of the station: a main and a check meter, ANSI C12.20 class 0.2, fed by the metering cores of the CTs and VTs at the grid connection. They count the energy exported and imported; the station is paid by these numbers.",
      specs: () => [
        ["Meters", "main + check, ANSI C12.20 class 0.2"],
        ["Inputs", "metering cores of the CTs and VTs at the grid connection"],
        ["Data", "15-minute load profile to the grid operator"],
        ["Seals", "sealed by the grid operator"]
      ],
      live: (s, q, inst, station) => {
        const sim = station?.sim;
        const { grid } = find(station);
        return [["Exported", fmt(sim?.energy.exportedMWh || 0, 3) + " MWh"], ["Imported", fmt(sim?.energy.importedMWh || 0, 3) + " MWh"], ["P / Q now", fmt(grid?.state.P || 0, 3) + " MW / " + fmt(grid?.state.Q || 0, 3) + " Mvar"], ["Accuracy", "ANSI C12.20 class 0.2, main + check meter"]];
      }
    },
    dispatch: {
      name: "Dispatch: AGC, voltage schedule and PMU",
      group: "communication",
      path: 5,
      description: "The link to the grid operator (the ISO / RTO and the transmission operator). AGC (automatic generation control) sends the power target every few seconds, the voltage schedule sets the voltage (or the reactive power) the plant holds at the point of interconnection, and the PMU reports synchronized voltage and frequency 30 or 60 times per second (IEEE C37.118).",
      specs: () => [
        ["AGC", "power target from the ISO / RTO, every 2\u20134 s"],
        ["Voltage schedule", "POI voltage (or Q) from the transmission operator"],
        ["PMU", "30 or 60 phasors/s (IEEE C37.118), GPS time"],
        ["Channels", "dispatch data network, main + backup"]
      ],
      live: (s, q, inst, station) => {
        const sim = station?.sim;
        const { grid } = find(station);
        return [["AGC power target", fmt(sim?.Ptarget || 0, 2) + " MW"], ["Measured at the grid", fmt(grid?.state.P || 0, 2) + " MW"], ["Reactive power target", "Q = " + fmt(sim?.control.qMvar || 0, 2) + " Mvar"], ["PMU frequency", fmt(sim?.f || HZ, 3) + " Hz"]];
      }
    }
  };
  return p.panels.map((id, i) => ({ id, ...common, ...info[id], at: at(i), build: cab(id) }));
}

// src/equipment/grid/dc-system.js
function dcCells(v) {
  return { 125: 60, 250: 120, 110: 52, 220: 104 }[v] || Math.round(v / 2.08);
}
var dc_system_default = defineEquipment({
  type: "dc-system",
  name: "Station DC power system",
  category: "auxiliary",
  role: "passive",
  open: true,
  description: "Chargers, a station battery and DC feeder panels. Relays, breaker coils and control systems run on this DC supply, so the station can still trip a breaker and report alarms when the AC auxiliary supply is lost.",
  params: {
    voltage: { default: 125, options: [125, 250, 110, 220], unit: "V", label: "DC voltage" },
    batteryAh: { default: 200, min: 50, max: 1e3, unit: "Ah", label: "Battery capacity" },
    loadA: { default: 15, min: 1, max: 200, unit: "A", label: "Continuous DC load" },
    chargerModules: { default: 4, min: 2, max: 12, integer: true, label: "Charger modules (N+1)" }
  },
  derive: (p) => ({ cells: dcCells(p.voltage), length: 4 * 0.8 }),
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
      description: `${p.chargerModules} high-frequency rectifier modules (N+1: one spare) turn the 480 V AC auxiliary supply into ${p.voltage} V DC. They feed the DC loads and keep the battery on float charge.`,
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
        ctx.mark("AC input breaker (480 V)", -0.22, 0.24, 0.27);
        ctx.mark("DC output breaker", 0.22, 0.24, 0.27);
        ctx.mark("Current shunt", 0.08, 0.14, 0.27);
      },
      live: (s, q, inst, station) => ac(station) ? [["AC input", "480 V from the auxiliary supply"], ["Output", fmt(busV(p, station), 1) + " V (float, 2.25 V per cell)"], ["Output current", fmt(p.loadA + floatA, 1) + " A"], ["Load on each module", fmt((p.loadA + floatA) / (p.chargerModules - 1) / modA * 100, 0) + " %"], ["Modules", `${p.chargerModules} \xD7 ${modA} A, one spare`], ["Mode", "float (boost after a discharge)"]] : [["AC input", "LOST"], ["Output", "0 A (stopped)"], ["Modules", `${p.chargerModules} \xD7 ${modA} A`], ["When AC returns", `boost charge at ${fmt(boostV, 0)} V, max ${fmt(chargeA, 0)} A`]],
      specs: () => [
        ["Input", "3-phase 480 V AC, 60 Hz, power factor > 0.99"],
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
        relayPanel(ctx, 0.78, 2.26, 0.6, { devices: 5, screen: 0, names: ["Bus monitor (V, A, ground fault)", "Trip circuit feeders A and B", "Close coil and motor feeders", "EMS, SCADA and telecom feeders", "Emergency lighting feeder"] });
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
      description: "The DC system is not grounded. This device measures the insulation of the + and \u2212 poles to ground all the time; a first ground fault only gives an alarm, so it can be found before a second one causes a false trip.",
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
        ctx.mark("Connections to +, \u2212 and ground", -0.035, 0.17, 0.01);
      },
      live: (s, q, inst, station) => [["R(+) to ground", "> 999 k\u03A9"], ["R(\u2212) to ground", "> 999 k\u03A9"], ["Pre-warning below", "100 k\u03A9"], ["Alarm below", "25 k\u03A9"], ["Bus voltage", fmt(busV(p, station), 1) + " V"], ["State", "healthy"]],
      specs: () => [
        ["Method", "low-frequency test signal between the poles and ground"],
        ["Range", "1 k\u03A9 \u2026 10 M\u03A9"],
        ["Settings", "pre-warning 100 k\u03A9, alarm 25 k\u03A9"],
        ["Fault location", "clip-on sensors on each feeder find the faulty circuit"],
        ["System voltage", `${p.voltage} V DC, IT (ungrounded)`]
      ]
    }
  ];
}

// src/equipment/grid/gis.js
var gis_default = defineEquipment({
  type: "gis",
  name: "Gas-insulated switchgear (GIS)",
  category: "switching",
  role: "bus",
  description: "The high-voltage switchyard packed into grounded metal tubes filled with SF6 gas: busbar, circuit breakers, three-position disconnector and grounding switches, current and voltage transformers and surge arresters sit in sealed gas compartments, in about a tenth of the space of an outdoor bay. It stands indoors in a GIS hall; SF6-to-air bushings or cables connect it to the main transformer and the grid line.",
  params: {
    voltage: { default: 138e3, min: 6e4, max: 55e4, unit: "V", label: "Rated voltage" },
    busbars: { default: "single", options: ["single", "double"], label: "Busbars (double adds a bus coupler bay)" },
    transformerBays: { default: 1, options: [1, 2], label: "Transformer bays" },
    lineBays: { default: 1, options: [1, 2], label: "Line bays" },
    ratedCurrent: { default: 2e3, options: [1250, 2e3, 3150, 4e3], unit: "A", label: "Rated current" },
    breakingKA: { default: 40, options: [31.5, 40, 50, 63], unit: "kA", label: "Breaking current" },
    ctPrimary: { default: 600, min: 50, max: 5e3, unit: "A", label: "CT primary current" },
    outlet: { default: "bushing", options: ["bushing", "cable"], label: "Connection to the transformer and the line" }
  },
  derive: (p) => geometry(p),
  size: (p) => p.box.size,
  center: (p) => p.box.center,
  ports: (p) => p.bays.filter((b) => b.port).map((b) => ({
    id: b.port,
    kind: "ac",
    label: (b.kind === "tx" ? "Transformer bay " : "Line bay ") + b.name,
    voltage: p.voltage,
    ratedCurrent: p.ratedCurrent,
    position: b.portAt,
    normal: p.outlet === "cable" ? [0, -1, 0] : [b.side, 0, 0],
    optional: !["tx", "tx1", "line", "line1"].includes(b.port)
  })),
  breakers: (p) => p.bays.filter((b) => b.port).map((b) => b.port),
  view: [0.45, 0.55, 1],
  statusLamp: (p) => [p.bays[p.bays.length - 1].x, 2.25, p.zl - 0.27],
  labelHeight: (p) => p.box.size[1] + 0.8,
  summary: (s, p) => `${fmt(busAmps(s, p), 0)} A`,
  live: (s, p, inst, station) => [
    ...p.bays.filter((b) => b.port).map((b) => [`Bay ${b.name}`, `${state(inst, station, b.port)} \xB7 ${fmt(bayAmps(s, p, b.port), 1)} A`]),
    ["Active power P", fmt(s.P || 0, 3) + " MW"],
    ["Reactive power Q", fmt(s.Q || 0, 3) + " Mvar"],
    ["Busbar voltage", s.energized === false ? "0 kV" : fmtVoltage(p.voltage)],
    ["SF6 (breakers)", "0.60 MPa at 20 \xB0C, healthy"]
  ],
  rated: (p) => [
    ["Voltage", fmtVoltage(p.voltage) + ` (max. ${fmt(umOf(p.voltage) / 1e3, 1)} kV)`],
    ["Breakers", `${p.ratedCurrent} A, ${p.breakingKA} kA, SF6`],
    ["Bays", p.bays.map((b) => b.name).join(", ")],
    ["Busbar", (p.busbars === "double" ? "double busbar" : "single busbar") + (p.single ? ", one tube per phase" : ", three phases in one tube")]
  ],
  parts: (p) => partsOf11(p, true),
  build: {
    high(ctx, p) {
      drawParts(ctx, p, partsOf11(p, false));
    },
    medium(ctx, p) {
      drawParts(ctx, p, partsOf11(p, false));
    },
    low(ctx, p) {
      drawParts(ctx, p, partsOf11(p, false));
    }
  }
});
function geometry(p) {
  const kv2 = p.voltage / 1e3;
  const single = kv2 > 170;
  const nPh = single ? 3 : 1;
  const bw = single ? 1 + kv2 * 9e-3 : Math.max(1.25, 0.55 + kv2 * 85e-4);
  const dp = single ? bw / 3 : 0;
  const dxs = single ? [-dp, 0, dp] : [0];
  const rb = single ? 0.1 + kv2 * 6e-4 : 0.16 + kv2 * 13e-4;
  const rc = single ? Math.min(dp * 0.42, 0.16 + kv2 * 7e-4) : 0.22 + kv2 * 19e-4;
  const rd = single ? Math.min(dp * 0.36, 0.08 + kv2 * 5e-4) : 0.13 + kv2 * 11e-4;
  const rv = single ? Math.min(dp * 0.4, 0.1 + kv2 * 5e-4) : 0.17 + kv2 * 9e-4;
  const ra = single ? Math.min(dp * 0.36, 0.09 + kv2 * 4e-4) : 0.15 + kv2 * 7e-4;
  const hc = 1.2 + kv2 * 85e-4;
  const hv = 0.9 + kv2 * 45e-4;
  const ha = 1 + kv2 * 6e-3;
  const y0 = 0.9 + kv2 * 1e-3;
  const yLo = y0 + 0.25 + rd;
  const yT = y0 + hc;
  const yUp = yT - rd - 0.12;
  const yBus = yUp + rd + 0.35 + rb;
  const Lm = 0.45 + kv2 * 2e-3;
  const Lct = 0.3 + kv2 * 12e-4;
  const nBus = p.busbars === "double" ? 2 : 1;
  const sb = 2 * rb + 0.25;
  const sysStep = single ? 3 * sb + 0.1 : 2 * rb + 0.35;
  const zb1 = -(rc + 0.3 + rd);
  const zBus = [0, 1].map((k2) => [0, 1, 2].map((j) => zb1 - k2 * sysStep - (single ? j * sb : 0)));
  const zf = rc + Lct + Lm + rd;
  const bays = [];
  for (let i = 1; i <= p.transformerBays; i++) bays.push({ kind: "tx", port: p.transformerBays > 1 ? "tx" + i : "tx", name: p.transformerBays > 1 ? "TX" + i : "TX", idx: i - 1 });
  if (nBus === 2) bays.push({ kind: "coupler", name: "BC" });
  for (let k2 = 0; k2 < nBus; k2++) bays.push({ kind: "pt", bus: k2, name: nBus > 1 ? "PT" + (k2 + 1) : "PT" });
  for (let i = 1; i <= p.lineBays; i++) bays.push({ kind: "line", port: p.lineBays > 1 ? "line" + i : "line", name: p.lineBays > 1 ? "LINE" + i : "LINE", idx: i - 1 });
  const W = bays.length * bw;
  bays.forEach((b, i) => {
    b.i = i;
    b.x = -W / 2 + bw * (i + 0.5);
  });
  let zFront = zf + rd;
  for (const b of bays) {
    if (b.kind !== "tx" && b.kind !== "line") continue;
    b.front = [];
    let z = zf + rd + 0.25;
    if (b.kind === "line") {
      b.front.push({ kind: "vt", z: z + rv, r: rv });
      z += 2 * rv + 0.2;
    }
    b.front.push({ kind: "arrester", z: z + ra, r: ra });
    z += 2 * ra;
    zFront = Math.max(zFront, z);
  }
  const zl = zFront + 1.2 + 0.25;
  const zBack = zBus[nBus - 1][nPh - 1] - rb - 0.3;
  const rg = rd;
  const yG = Math.max(yT, yBus + rb) + 0.3 + rg;
  const dG = 2 * rg + 0.25;
  const ph = Math.max(1.5, 0.5 + kv2 * 0.0155);
  const hb = 1.2 + kv2 * 0.012;
  const rbu = 0.1 + kv2 * 4e-4;
  const outX = 2.2 + kv2 * 0.012;
  const setPitch = single ? 2 * ph + 1.6 : 2 + kv2 * 0.01;
  let yRunMax = yG;
  for (const b of bays) {
    if (!b.port) continue;
    const side = b.kind === "tx" ? -1 : 1;
    const nSame = b.kind === "tx" ? p.transformerBays : p.lineBays;
    const rank = b.kind === "tx" ? b.idx : nSame - 1 - b.idx;
    b.side = side;
    b.rank = rank;
    b.xb = side * (W / 2 + outX + (nSame - 1 - rank) * setPitch);
    b.runs = dxs.map((dx, j) => {
      const pr = side < 0 ? j : nPh - 1 - j;
      const y = yG + (rank * nPh + pr) * dG;
      yRunMax = Math.max(yRunMax, y);
      return { dx, j, pr, y };
    });
  }
  const yBase = yRunMax + 0.55;
  const top = p.outlet === "cable" ? Math.max(yBus + rb, yT + 0.1) : yBase + hb + 0.3;
  for (const b of bays) {
    if (!b.port) continue;
    if (p.outlet === "cable") b.portAt = [b.x, 0.3, zf];
    else {
      b.bushings = single ? b.runs.map((r) => ({ x: b.xb + b.side * (nPh - 1 - r.pr) * ph, z: zf, run: r })) : [-1, 0, 1].map((k2) => ({ x: b.xb, z: zf + k2 * ph }));
      const mid = single ? b.bushings[1] : b.bushings[1];
      b.portAt = [mid.x, yBase + hb + 0.3, mid.z];
    }
  }
  let x0 = -W / 2 - 0.4;
  let x1 = W / 2 + 0.4;
  let z0 = zBack;
  let z1 = zl + 0.3;
  for (const b of bays) for (const u of b.bushings || []) {
    x0 = Math.min(x0, u.x - 0.6);
    x1 = Math.max(x1, u.x + 0.6);
    z0 = Math.min(z0, u.z - 0.6);
    z1 = Math.max(z1, u.z + 0.6);
  }
  const box = { size: [x1 - x0, top, z1 - z0], center: [(x0 + x1) / 2, top / 2, (z0 + z1) / 2] };
  const hallTop = (p.outlet === "cable" ? top : yRunMax + rg) + 2.8;
  const hall = [-W / 2 - 1.6, W / 2 + 1.6, zBack - 0.8, zl + 0.3 + 0.9, Math.ceil(hallTop * 2) / 2];
  return { kv: kv2, single, nPh, bw, dp, dxs, rb, rc, rd, rv, ra, rg, hc, hv, ha, y0, yLo, yT, yUp, yBus, Lm, Lct, nBus, zBus, zf, zl, zBack, yG, dG, ph, hb, rbu, yBase, W, bays, box, hall };
}
var bayAmps = (s, p, port) => Math.abs(s.ports?.[port]?.I || 0);
var busAmps = (s, p) => Math.hypot(s.P || 0, s.Q || 0) * 1e6 / (SQRT3 * p.voltage);
var closedAt = (inst, station, port) => !station || !inst || !port || station.sim.isBreakerClosed(inst.id, port);
var state = (inst, station, port) => closedAt(inst, station, port) ? "closed" : "OPEN";
function partsOf11(p, see) {
  const o = { see, phases: p.single ? 1 : 3 };
  const um = umOf(p.voltage);
  const umk = fmt(um / 1e3, 1);
  const bil = bilOf(um);
  const ue = fmtVoltage(p.voltage / SQRT3);
  const kvs = (s) => s.energized === false ? "0 kV" : fmtVoltage(p.voltage);
  const power = p.bays.filter((b) => b.port);
  const breakerBays = p.bays.filter((b) => b.port || b.kind === "coupler");
  const at = (list) => list.map((b) => [b.x, 0, 0]);
  const fill = (s, b) => Math.min(1.3, (b.port ? bayAmps(s, p, b.port) : 0) / p.ratedCurrent);
  const sf6 = (breaker) => breaker ? "0.60 MPa abs. at 20 \xB0C (alarm 0.55, lock-out 0.50)" : "0.45 MPa abs. at 20 \xB0C (alarm 0.40)";
  const poles = (fn) => p.dxs.forEach((dx, j) => fn(dx, j));
  const enclosure = p.single ? "one tube per phase" : "three phases in one tube";
  const dsCopies = [];
  for (const b of p.bays) {
    if (b.kind === "pt") dsCopies.push({ b, k: b.bus });
    else for (let k2 = 0; k2 < p.nBus; k2++) dsCopies.push({ b, k: k2 });
  }
  const frontOf = (kind) => power.filter((b) => b.front.some((f) => f.kind === kind)).map((b) => ({ b, f: b.front.find((f) => f.kind === kind) }));
  const vts = [...p.bays.filter((b) => b.kind === "pt").map((b) => ({ b, bus: b.bus })), ...frontOf("vt")];
  const arresters = frontOf("arrester");
  const swSpecs = (fes) => [
    ["Rated voltage", "max. " + umk + " kV, BIL " + bil + " kV"],
    ["Rated current", p.ratedCurrent + " A"],
    ["Short-time current", p.breakingKA + " kA for 3 s"],
    ["Type", "three-position switch: closed / open / grounded"],
    ...fes ? [["Fast grounding switch", "make-proof, closes onto " + p.breakingKA + " kA peak-rated"]] : [],
    ["Drive", "motor 125 V DC, interlocked with the breaker"]
  ];
  return [
    {
      id: "busbar",
      name: p.nBus > 1 ? "Busbars" : "Busbar",
      group: "conductor",
      path: 6,
      description: `The main busbar runs along all bays at the back of the GIS (${enclosure}). Aluminum conductors sit on cast-resin cone spacers in the middle of a grounded aluminum tube filled with SF6, so the live parts cannot be touched and dirt or rain never reach them. Gas-tight barrier insulators split the busbar into one gas compartment per bay.` + (p.nBus > 1 ? " With two busbars every bay can be switched to either one, and the bus coupler joins them." : ""),
      at: Array.from({ length: p.nBus }, () => [0, 0, 0]),
      labels: p.nBus > 1 ? ["Busbar 1", "Busbar 2"] : ["Busbar"],
      size: [p.W, 2 * p.rb, 2 * p.rb],
      view: [0.3, 0.6, -1],
      explode: Array.from({ length: p.nBus }, (_, k2) => [0, 1.3 + 0.5 * k2, -0.6 - 0.5 * k2]),
      build: (ctx, q, k2) => {
        poles((dx, j) => {
          const z2 = p.zBus[k2][j];
          const xs = p.bays.map((b) => b.x - p.bw / 2).concat([p.W / 2]);
          xs[0] += 0.05;
          xs[xs.length - 1] -= 0.05;
          for (let i = 1; i < xs.length; i++) gisModule(ctx, [xs[i - 1], p.yBus, z2], [xs[i], p.yBus, z2], p.rb, { ...o, barrier: [i > 1, false], spacers: [true, i === xs.length - 1] });
          gisCover(ctx, [xs[0], p.yBus, z2], [-1, 0, 0], p.rb, o);
          gisCover(ctx, [xs[xs.length - 1], p.yBus, z2], [1, 0, 0], p.rb, o);
          for (const x of [xs[0] + 0.25, xs[xs.length - 1] - 0.25]) ctx.box(0.12, p.yBus - p.rb, 0.12, "galvanized", x, (p.yBus - p.rb) / 2, z2);
        });
        const z = p.zBus[k2][0];
        const xm = p.bays.length > 1 ? p.bays[0].x + p.bw / 2 : 0;
        ctx.mark(p.single ? "Busbar tube (one phase)" : "Busbar enclosure (grounded aluminum)", p.bays[0].x, p.yBus + p.rb, z);
        ctx.mark(see ? p.single ? "Conductor on cone spacers" : "Three conductors in one tube" : "Flanged joint", p.bays[0].x, p.yBus, z + p.rb * 0.4);
        ctx.mark("Barrier insulator between bays", xm, p.yBus + p.rb * 1.05, z);
        ctx.mark("End cover", -p.W / 2 + 0.05, p.yBus, z);
      },
      live: (s) => [["Voltage", kvs(s)], ["Current (through the busbar)", fmt(busAmps(s, p), 1) + " A"], ["Loading", fmt(busAmps(s, p) / p.ratedCurrent * 100, 0) + " % of " + p.ratedCurrent + " A"], ["SF6", sf6(false)], ["Enclosure temperature (model)", fmt(25 + 15 * (busAmps(s, p) / p.ratedCurrent) ** 2, 0) + " \xB0C"]],
      specs: () => [
        ["Rated voltage", "max. " + umk + " kV, BIL " + bil + " kV"],
        ["Rated current", p.ratedCurrent + " A"],
        ["Short-time current", p.breakingKA + " kA for 3 s"],
        ["Enclosure", enclosure + ", aluminum, grounded"],
        ["Insulation", "SF6 at 0.45 MPa abs., cast-resin spacers"]
      ]
    },
    {
      id: "bus-disconnector",
      name: "Busbar disconnector and grounding switch",
      group: "switching",
      path: 5,
      description: "A three-position switch in its own gas compartment between the busbar and the bay: one moving contact is either closed onto the busbar, open (a safe isolating gap in SF6), or closed onto the grounded housing. One contact for both jobs means the disconnector and the grounding switch can never be closed at the same time. It moves only when the bay breaker is open.",
      at: dsCopies.map(({ b }) => [b.x, 0, 0]),
      labels: dsCopies.map(({ b, k: k2 }) => `${b.name} \xB7 busbar ${k2 + 1}`),
      size: [2 * p.rd, p.yBus - p.yUp, 2 * p.rd],
      explode: dsCopies.map(({ k: k2 }) => [0, 0.7, -0.4 - 0.3 * k2]),
      view: [1, 0.35, -0.7],
      build: (ctx, q, i) => {
        const { b, k: k2 } = dsCopies[i];
        const low = b.kind === "coupler" && k2 === 1;
        const y = low ? p.yLo : p.yUp;
        poles((dx, j) => {
          const zStart = b.kind === "pt" ? 0 : low ? -(p.rc + 0.04 + p.Lct) : k2 === 0 ? -p.rc - 0.04 : p.zBus[0][j];
          const zb = p.zBus[k2][j];
          gisModule(ctx, [dx, y, zStart], [dx, y, zb], p.rd, { ...o, spacers: [b.kind === "pt", false] });
          gisJoint(ctx, [dx, y, zb], p.rd, o);
          const top = p.yBus - p.rb * 0.92;
          gisModule(ctx, [dx, y + p.rd * 0.9, zb], [dx, top, zb], p.rd, { ...o, barrier: [true, true] });
          if (see && !ctx.low) {
            const ym = (y + top) / 2;
            cylAB(ctx, [dx, top - 0.06, zb], [dx, top - 0.16, zb], p.rd * 0.38, "copper", { seg: 14 });
            cylAB(ctx, [dx, y + p.rd, zb], [dx, ym + 0.05, zb], p.rd * 0.16, "copper", { seg: 12 });
            cylAB(ctx, [dx + p.rd * 0.55, ym, zb], [dx + p.rd * 0.95, ym, zb], p.rd * 0.12, "copper", { seg: 10 });
          }
          const drv = gisDrive(ctx, [dx + p.rd, (y + top) / 2, zb], [1, 0, 0], Math.min(0.22, p.rd * 1.1), 0.26);
          if (j === 0) {
            ctx.mark("Three-position switch (closed / open / grounded)", dx, (y + top) / 2, zb + p.rd);
            ctx.mark("Motor drive and position indicator", drv[0] + 0.1, drv[1], drv[2]);
            ctx.mark(see ? "Moving contact (SF6 gap when open)" : "Gas compartment of the switch", dx, y + p.rd + 0.1, zb - p.rd * 0.5);
            ctx.mark(b.kind === "pt" ? "Duct to the voltage transformer" : "Duct from the breaker", dx, y + p.rd, (zStart + zb) / 2);
          }
        });
      },
      live: (s, q, inst, station, i) => {
        const { b, k: k2 } = dsCopies[i];
        const on2 = b.kind === "pt" || k2 === 0;
        return [
          ["Disconnector", on2 ? "closed" : "open (bay on busbar 1)"],
          ["Grounding switch", "open"],
          ["Interlock", b.port ? closedAt(inst, station, b.port) ? "locked: the bay breaker is closed" : "free: the bay breaker is open" : "free"],
          ["Current", on2 && b.port ? fmt(bayAmps(s, p, b.port), 1) + " A" : "0 A"],
          ["SF6", sf6(false)]
        ];
      },
      specs: () => swSpecs(false)
    },
    {
      id: "breaker",
      name: "SF6 circuit breaker",
      group: "switching",
      path: 4,
      breaker: breakerBays.map((b) => b.port || null),
      description: `The only device of the bay that can switch load and clear a short circuit (${p.breakingKA} kA). The interrupter stands in a vertical tank of SF6 at 0.6 MPa: when the contacts part, the arc heats gas in a closed volume and the pressure blows it through the PTFE nozzle, so the arc dies at the next current zero. The spring mechanism below opens it in about 30 ms after the protection trips.` + (p.single ? " Above 170 kV every phase has its own tank and mechanism, so one pole can open alone for single-phase auto-reclosing." : ""),
      at: at(breakerBays),
      labels: breakerBays.map((b) => b.kind === "coupler" ? "Bus coupler" : "Bay " + b.name),
      size: [p.single ? p.bw : 2 * p.rc, p.hc, 2 * p.rc + 0.3],
      explode: breakerBays.map(() => [0, 0.5, 0]),
      view: [0.4, 0.35, 1],
      build: (ctx, q, i) => {
        const b = breakerBays[i];
        poles((dx, j) => {
          const y0 = p.y0;
          const y1 = p.yT;
          cylAB(ctx, [dx, y0, 0], [dx, y1 - p.rc * 0.25, 0], p.rc, see ? "gisGhost" : "gisEnclosure", { seg: 32, open: see, shadow: !see });
          ctx.sphere(p.rc, see ? "gisGhost" : "gisEnclosure", dx, y1 - p.rc * 0.25, 0, { seg: 28, thetaLength: Math.PI / 2, shadow: !see });
          if (!ctx.low) for (const y of [y0, y0 + p.hc * 0.42]) cylAB(ctx, [dx, y, 0], [dx, y + 0.06, 0], p.rc * 1.1, see ? "gisGhost" : "gisFlange", { seg: 32, open: see });
          const fwd = b.kind === "coupler" ? -1 : 1;
          gisModule(ctx, [dx, p.yUp, -p.rc * 0.7], [dx, p.yUp, -p.rc - 0.04], p.rd, { ...o, spacers: false });
          gisModule(ctx, [dx, p.yLo, fwd * p.rc * 0.7], [dx, p.yLo, fwd * (p.rc + 0.04)], p.rd, { ...o, spacers: false });
          if (see && !ctx.low) {
            const yi = y0 + p.hc * 0.42;
            const hi = p.hc * 0.42;
            cylAB(ctx, [dx, y0 + 0.08, 0], [dx, yi, 0], p.rc * 0.22, "resin", { seg: 16 });
            cylAB(ctx, [dx, yi, 0], [dx, yi + hi * 0.45, 0], p.rc * 0.32, "steel", { seg: 18 });
            cylAB(ctx, [dx, yi + hi * 0.45, 0], [dx, yi + hi * 0.62, 0], p.rc * 0.3, "porcelainWhite", { r2: p.rc * 0.12, seg: 18 });
            cylAB(ctx, [dx, yi + hi * 0.66, 0], [dx, yi + hi * 0.9, 0], p.rc * 0.2, "copper", { seg: 16 });
            cylAB(ctx, [dx, yi + hi * 0.9, 0], [dx, p.yUp, 0], p.rc * 0.26, "aluminium", { seg: 16 });
            cylAB(ctx, [dx, p.yUp, 0], [dx, p.yUp, -p.rc], p.rd * 0.24, "aluminium", { seg: 12 });
            cylAB(ctx, [dx, p.yLo, 0], [dx, p.yLo, fwd * p.rc], p.rd * 0.24, "aluminium", { seg: 12 });
          }
          if (!ctx.low) cylAB(ctx, [dx, y1 + p.rc * 0.7, 0], [dx, y1 + p.rc * 0.78, 0], p.rc * 0.3, see ? "gisGhost" : "gisFlange", { seg: 18 });
          if (j === p.dxs.length - 1 || p.single === false) {
            ctx.mark(see ? "Interrupter: arcing contacts in a PTFE nozzle" : "Breaker tank (SF6 at 0.6 MPa)", dx, y0 + p.hc * 0.66, p.rc);
            ctx.mark(see ? "Self-blast heating volume" : "Tank flange", dx, y0 + p.hc * 0.52, -p.rc);
            ctx.mark(see ? "Insulating operating rod (to the mechanism)" : "Lower flange", dx, y0 + p.hc * 0.2, p.rc);
            ctx.mark("Outlet to the busbar side", dx, p.yUp, -p.rc - 0.05);
            ctx.mark(b.kind === "coupler" ? "Outlet to busbar 2" : "Outlet to the feeder (CT side)", dx, p.yLo, fwd * (p.rc + 0.05));
            ctx.mark("Rupture disc (pressure relief)", dx, y1 + p.rc * 0.76, 0);
          }
        });
      },
      live: (s, q, inst, station, i) => {
        const b = breakerBays[i];
        if (!b.port) return [["State", "closed (couples the busbars)"], ["Current (model)", fmt(busAmps(s, p) * 0.1, 1) + " A"], ["SF6", sf6(true)], ["Opening time", "\u2248 30 ms"]];
        return [["State", state(inst, station, b.port)], ["Current", fmt(bayAmps(s, p, b.port), 1) + " A"], ["Loading", fmt(fill(s, b) * 100, 0) + " % of " + p.ratedCurrent + " A"], ["SF6", sf6(true)], ["Contact wear (model)", "2 % of life"], ["Opening time", "\u2248 30 ms"]];
      },
      specs: () => [
        ["Rated voltage", "max. " + umk + " kV, BIL " + bil + " kV"],
        ["Rated current", p.ratedCurrent + " A"],
        ["Breaking current", p.breakingKA + " kA (short circuit)"],
        ["Interrupter", "self-blast SF6, one break per pole" + (p.single ? ", one tank per phase" : ", three poles in one tank")],
        ["Operating sequence", "O \u2013 0.3 s \u2013 CO \u2013 3 min \u2013 CO"],
        ["Break time", "\u2264 3 cycles (50 ms at 60 Hz)"]
      ]
    },
    {
      id: "mechanism",
      name: "Breaker operating mechanism",
      group: "control",
      description: "The spring mechanism under the breaker tank stores the energy for a fast open \u2013 close \u2013 open sequence; a motor recharges the spring in about 15 s. Two separate trip coils open the breaker; the position indicator and the operations counter are on the front." + (p.single ? " Every pole has its own mechanism." : " One mechanism drives all three poles through the operating rod."),
      at: at(breakerBays),
      labels: breakerBays.map((b) => b.kind === "coupler" ? "Bus coupler" : "Bay " + b.name),
      size: [p.single ? p.bw : 2 * p.rc, p.y0, 2 * p.rc],
      explode: breakerBays.map(() => [0, 0, 1.1]),
      build: (ctx, q, i) => {
        const w = Math.min(p.rc * 1.7, p.single ? p.dp * 0.85 : 2);
        const h = p.y0 - 0.12;
        const d = p.rc * 1.6;
        ctx.box(p.single ? p.bw - 0.2 : w + 0.2, 0.08, d + 0.3, "galvanized", 0, 0.04, 0);
        poles((dx, j) => {
          ctx.rbox(w, h, d, "cabinet", dx, 0.08 + h / 2, 0, { r: 0.02 });
          const fz = d / 2 + 5e-3;
          if (!ctx.low) {
            ctx.box(w * 0.32, 0.07, 0.01, "red", dx - w * 0.2, 0.08 + h * 0.78, fz);
            ctx.box(w * 0.32, 0.07, 0.01, "screenGreen", dx + w * 0.2, 0.08 + h * 0.78, fz);
            ctx.box(w * 0.22, 0.05, 0.01, "yellow", dx - w * 0.2, 0.08 + h * 0.6, fz);
            ctx.box(w * 0.2, 0.04, 0.01, "dial", dx + w * 0.2, 0.08 + h * 0.6, fz);
            ctx.cyl(0.025, 0.025, 0.02, "black", dx, 0.08 + h * 0.4, fz, { rx: Math.PI / 2, seg: 12 });
            ctx.handle(dx + w * 0.38, 0.08 + h * 0.5, fz);
            ctx.box(w * 0.6, h * 0.14, 6e-3, "vent", dx, 0.08 + h * 0.16, fz, { uv: [2, 1] });
            ctx.cyl(p.rc * 0.15, p.rc * 0.15, 0.12, "steel", dx, p.y0 - 0.02, 0, { seg: 12 });
          }
          if (j === 0) {
            ctx.mark("Spring operating mechanism", dx, 0.08 + h * 0.5, fz);
            ctx.mark("Open / closed indicator", dx, 0.08 + h * 0.78, fz + 0.01);
            ctx.mark("Spring charged indicator", dx - w * 0.2, 0.08 + h * 0.6, fz + 0.01);
            ctx.mark("Operations counter", dx + w * 0.2, 0.08 + h * 0.6, fz + 0.01);
            ctx.mark("Drive shaft into the tank", dx, p.y0 - 0.02, p.rc * 0.15);
          }
        });
      },
      live: (s, q, inst, station, i) => {
        const b = breakerBays[i];
        return [["Spring", "charged"], ["Position", b.port ? state(inst, station, b.port) : "closed"], ["Control", "remote (protection and SCADA)"], ["Trip circuits", "2 healthy (supervised)"], ["Operations counted (model)", "186"]];
      },
      specs: () => [
        ["Type", "spring mechanism, motor charged"],
        ["Spring charging time", "< 15 s"],
        ["Supply", "125 V DC motor and coils"],
        ["Coils", "1 closing, 2 trip coils (separate circuits)"],
        ["Mechanical life", "10 000 operations (class M2)"]
      ]
    },
    {
      id: "ct",
      name: "Current transformers",
      group: "measurement",
      description: `Ring-core current transformers around the conductor next to the breaker: the conductor is the one-turn primary, each ring core has its own secondary winding. They give ${p.ctPrimary}/5 A copies of the bay current to the protection relays (C800 cores) and to the meter (metering class 0.3B-1.8 core). The cores sit outside the gas, so they never need SF6 work.`,
      at: at(breakerBays),
      labels: breakerBays.map((b) => b.kind === "coupler" ? "Bus coupler" : "Bay " + b.name),
      size: [2 * p.rd * 1.3, 2 * p.rd * 1.3, p.Lct],
      view: [1, 0.4, 0.45],
      explode: breakerBays.map((b) => [0, 0.5, b.kind === "coupler" ? -0.8 : 0.9]),
      build: (ctx, q, i) => {
        const b = breakerBays[i];
        const fwd = b.kind === "coupler" ? -1 : 1;
        const z0 = fwd * (p.rc + 0.04);
        const z1 = fwd * (p.rc + 0.04 + p.Lct);
        const r = p.rd * 1.28;
        poles((dx, j) => {
          gisModule(ctx, [dx, p.yLo, z0], [dx, p.yLo, z1], r, { ...o, phases: o.phases, conductor: p.single ? r * 0.18 : r * 0.08 });
          if (see && !ctx.low) {
            for (let k2 = 0; k2 < 3; k2++) {
              const z = z0 + fwd * p.Lct * (0.25 + k2 * 0.25);
              cylAB(ctx, [dx, p.yLo, z - fwd * 0.04], [dx, p.yLo, z + fwd * 0.04], r * 0.88, k2 === 2 ? "winding" : "laminate", { seg: 24 });
            }
          }
          if (!ctx.low) ctx.box(0.16, 0.14, 0.12, "dark", dx + r + 0.06, p.yLo, (z0 + z1) / 2);
          if (j === 0) {
            ctx.mark(see ? "Ring cores (one per protection or metering circuit)" : "CT housing", dx, p.yLo + r, (z0 + z1) / 2);
            ctx.mark("Secondary terminal box", dx + r + 0.12, p.yLo, (z0 + z1) / 2);
            ctx.mark(see ? "Primary conductor (one turn)" : "Flange to the breaker", dx, p.yLo, z0);
          }
        });
      },
      live: (s, q, inst, station, i) => {
        const b = breakerBays[i];
        const I = b.port ? bayAmps(s, p, b.port) : 0;
        return [["Primary current", fmt(I, 1) + " A"], ["Ratio", `${p.ctPrimary}/5 A`], ["Secondary current", fmt(5 * I / p.ctPrimary, 3) + " A"], ["Loading", fmt(I / p.ctPrimary * 100, 0) + " % of the rated primary"], ["Cores", "3 \xD7 C800 (protection), 1 \xD7 0.3B-1.8 (metering)"]];
      },
      specs: () => [
        ["Ratio", `${p.ctPrimary}/5 A, ring cores outside the gas`],
        ["Protection cores", "3 \xD7 C800 (IEEE C57.13)"],
        ["Metering core", "0.3 B-0.5 (revenue meter)"],
        ["Short-time current", p.breakingKA + " kA for 3 s"]
      ]
    },
    {
      id: "feeder-disconnector",
      name: "Feeder disconnector and grounding switches",
      group: "switching",
      path: 2,
      description: "A second three-position switch isolates the bay from the line or the transformer, and a make-proof fast grounding switch on the outgoing side can be closed even if the line is still live (for example by mistake): it survives the short circuit it makes. The line is grounded this way before anyone works on it.",
      at: at(power),
      labels: power.map((b) => "Bay " + b.name),
      size: [2 * p.rd, 2 * p.rd + 0.4, p.Lm + p.rd],
      explode: power.map(() => [0, 0.6, 1.5]),
      view: [1, 0.45, 0.35],
      build: (ctx, q, i) => {
        const z0 = p.rc + 0.04 + p.Lct;
        poles((dx, j) => {
          gisModule(ctx, [dx, p.yLo, z0], [dx, p.yLo, p.zf], p.rd, { ...o, barrier: [true, false] });
          gisJoint(ctx, [dx, p.yLo, p.zf], p.rd, o);
          const ye = p.yLo + p.rd * 0.9;
          cylAB(ctx, [dx, ye, p.zf], [dx, ye + 0.22, p.zf], p.rd * 0.45, see ? "gisGhost" : "gisEnclosure", { seg: 18, open: see });
          gisDrive(ctx, [dx, ye + 0.11, p.zf + p.rd * 0.45], [0, 0, 1], 0.16, 0.18);
          const drv = gisDrive(ctx, [dx + p.rd, p.yLo, (z0 + p.zf) / 2], [1, 0, 0], Math.min(0.22, p.rd * 1.1), 0.26);
          if (see && !ctx.low) {
            const zm = (z0 + p.zf) / 2;
            cylAB(ctx, [dx, p.yLo, zm + 0.06], [dx, p.yLo, zm + 0.18], p.rd * 0.38, "copper", { seg: 14 });
            cylAB(ctx, [dx, p.yLo, z0 + 0.05], [dx, p.yLo, zm + 0.02], p.rd * 0.16, "copper", { seg: 12 });
            cylAB(ctx, [dx, ye + 0.2, p.zf], [dx, p.yLo + 0.04, p.zf], p.rd * 0.12, "copper", { seg: 10 });
          }
          ctx.box(0.1, p.yLo - p.rd, 0.1, "galvanized", dx, (p.yLo - p.rd) / 2, p.zf);
          if (j === 0) {
            ctx.mark("Three-position switch (closed / open / grounded)", dx, p.yLo + p.rd, (z0 + p.zf) / 2);
            ctx.mark("Fast grounding switch (make-proof)", dx, ye + 0.22, p.zf);
            ctx.mark("Motor drive and position indicator", drv[0] + 0.1, drv[1], drv[2]);
            ctx.mark("Outgoing junction", dx, p.yLo - p.rd, p.zf + p.rd * 0.5);
          }
        });
      },
      live: (s, q, inst, station, i) => {
        const b = power[i];
        return [["Disconnector", "closed"], ["Grounding switches", "open"], ["Interlock", closedAt(inst, station, b.port) ? "locked: the bay breaker is closed" : "free: the bay breaker is open"], ["Current", fmt(bayAmps(s, p, b.port), 1) + " A"], ["Outgoing side", b.kind === "line" ? "line live: grounding blocked" : "transformer side"]];
      },
      specs: () => swSpecs(true)
    },
    {
      id: "vt",
      name: "Voltage transformers",
      group: "measurement",
      description: `Inductive voltage transformers in their own SF6 canisters, on the line side of every line bay and on ${p.nBus > 1 ? "each busbar" : "the busbar"}: they turn ${ue} into ${fmt(100 / SQRT3, 1)} V for the distance protection, the synchronising check before the breaker closes and the revenue meter. A disconnecting link lets the high-voltage test of the GIS skip the VT.`,
      at: vts.map(({ b }) => [b.x, 0, 0]),
      labels: vts.map(({ b }) => b.kind === "pt" ? "Busbar " + (b.bus + 1) : "Line bay " + b.name),
      size: [2 * p.rv, p.hv, 2 * p.rv],
      explode: vts.map(({ b }) => b.kind === "pt" ? [0, -0, 1.4] : [0, 0, 2.2]),
      build: (ctx, q, i) => {
        const v = vts[i];
        poles((dx, j) => {
          let y0 = 0.3;
          let z = 0;
          if (v.b.kind === "pt") {
            y0 = p.yUp - p.rd - 0.08 - p.hv;
            ctx.box(Math.min(0.5, p.rv * 1.6), y0, 0.12, "galvanized", dx, y0 / 2, 0);
            gisModule(ctx, [dx, y0 + p.hv, 0], [dx, p.yUp, 0], p.rd * 0.8, { ...o, barrier: [true, false], spacers: [false, false] });
            gisJoint(ctx, [dx, p.yUp, 0], p.rd, o);
          } else {
            z = v.f.z;
            gisModule(ctx, [dx, p.yLo, p.zf + p.rd * 0.85], [dx, p.yLo, z - p.rv * 0.9], p.rd * 0.7, { ...o, barrier: [false, true] });
          }
          const y1 = y0 + p.hv;
          cylAB(ctx, [dx, y0, z], [dx, y1, z], p.rv, see ? "gisGhost" : "gisEnclosure", { seg: 28, open: see, shadow: !see });
          gisCover(ctx, [dx, y1, z], [0, 1, 0], p.rv, o);
          gisCover(ctx, [dx, y0, z], [0, -1, 0], p.rv, o);
          if (see && !ctx.low) {
            ctx.box(p.rv * 0.9, p.hv * 0.5, p.rv * 0.5, "laminate", dx, y0 + p.hv * 0.35, z);
            cylAB(ctx, [dx, y0 + p.hv * 0.15, z], [dx, y0 + p.hv * 0.62, z], p.rv * 0.55, "winding", { seg: 20 });
            cylAB(ctx, [dx, y0 + p.hv * 0.62, z], [dx, y1, z], p.rv * 0.1, "aluminium", { seg: 10 });
          }
          if (!ctx.low) ctx.box(0.2, 0.18, 0.1, "dark", dx, y0 + 0.2, z + p.rv + 0.05);
          if (j === 0) {
            ctx.mark(see ? "Primary and secondary windings on the core" : "VT canister (own gas compartment)", dx, y0 + p.hv * 0.45, z + p.rv);
            ctx.mark("Secondary terminal box", dx, y0 + 0.2, z + p.rv + 0.1);
            ctx.mark(v.b.kind === "pt" ? "Connection to the busbar duct" : "Connection to the line side", dx, v.b.kind === "pt" ? p.yUp - p.rd : p.yLo, v.b.kind === "pt" ? 0 : z - p.rv);
          }
        });
      },
      live: (s, q, inst, station, i) => {
        const v = vts[i];
        const on2 = s.energized !== false;
        return [["Primary (phase to ground)", on2 ? ue : "0 kV"], ["Secondary", fmt(on2 ? 120 / SQRT3 : 0, 1) + " V"], ["Frequency", station ? fmt(station.sim.f, 3) + " Hz" : "\u2014"], ["Used by", v.b.kind === "pt" ? "busbar protection, synchronising" : "distance protection, meter"], ["Accuracy", "0.2 / 3P"]];
      },
      specs: () => [
        ["Ratio", vtRatio(p.voltage)],
        ["Accuracy", "0.3 (metering), 1.2 (protection), IEEE C57.13"],
        ["Rated burden", "30 VA per winding"],
        ["Insulation", "SF6, own gas compartment"]
      ]
    },
    {
      id: "arrester",
      name: "Surge arresters",
      group: "protection",
      description: `Metal-oxide surge arresters in SF6 canisters at the outgoing side of the transformer and line bays. Lightning on the line or switching surges travel into the GIS; the arresters clip them to about ${fmt(p.voltage / 1e3 * 2.3, 0)} kV, well below the ${bil} kV the gas insulation withstands. A surge counter outside records every operation.`,
      at: arresters.map(({ b }) => [b.x, 0, 0]),
      labels: arresters.map(({ b }) => "Bay " + b.name),
      size: [2 * p.ra, p.ha, 2 * p.ra],
      explode: arresters.map(() => [0, 0, 2.8]),
      build: (ctx, q, i) => {
        const { b, f } = arresters[i];
        const prev = b.front.indexOf(f) > 0 ? b.front[b.front.indexOf(f) - 1] : null;
        poles((dx, j) => {
          const za = prev ? prev.z + prev.r * 0.9 : p.zf + p.rd * 0.85;
          gisModule(ctx, [dx, p.yLo, za], [dx, p.yLo, f.z - p.ra * 0.9], p.rd * 0.6, { ...o, barrier: [false, true] });
          const y0 = 0.3;
          const y1 = y0 + p.ha;
          cylAB(ctx, [dx, y0, f.z], [dx, y1, f.z], p.ra, see ? "gisGhost" : "gisEnclosure", { seg: 28, open: see, shadow: !see });
          gisCover(ctx, [dx, y1, f.z], [0, 1, 0], p.ra, o);
          gisCover(ctx, [dx, y0, f.z], [0, -1, 0], p.ra, o);
          ctx.box(Math.min(0.4, p.ra * 1.6), y0, 0.1, "galvanized", dx, y0 / 2, f.z);
          if (see && !ctx.low) {
            const n2 = 7;
            for (let k2 = 0; k2 < n2; k2++) cylAB(ctx, [dx, y0 + 0.12 + k2 * (p.ha * 0.7 / n2), f.z], [dx, y0 + 0.12 + (k2 + 0.85) * (p.ha * 0.7 / n2), f.z], p.ra * 0.32, "dark", { seg: 16 });
            cylAB(ctx, [dx, y0 + 0.12 + p.ha * 0.7, f.z], [dx, p.yLo, f.z], p.ra * 0.1, "aluminium", { seg: 10 });
          }
          if (!ctx.low) {
            ctx.box(0.12, 0.16, 0.06, "dark", dx, y0 + 0.25, f.z + p.ra + 0.03);
            ctx.cyl(0.04, 0.04, 0.01, "dial", dx, y0 + 0.28, f.z + p.ra + 0.065, { rx: Math.PI / 2, seg: 14 });
          }
          if (j === 0) {
            ctx.mark(see ? "Metal-oxide varistor blocks" : "Arrester canister (SF6)", dx, y0 + p.ha * 0.45, f.z + p.ra);
            ctx.mark("Surge counter and leakage meter", dx, y0 + 0.28, f.z + p.ra + 0.07);
            ctx.mark("Connection to the outgoing side", dx, p.yLo, (za + f.z) / 2);
          }
        });
      },
      live: (s) => [["Voltage across (phase to ground)", s.energized === false ? "0 kV" : ue], ["Leakage current (model)", "0.3 mA (resistive 0.06 mA)"], ["Operations counted", "0"]],
      specs: () => [
        ["Rated voltage Ur", fmt(p.voltage / 1e3 * 0.93, 0) + " kV"],
        ["Continuous voltage Uc", fmt(p.voltage / 1e3 * 0.73, 0) + " kV"],
        ["Nominal discharge current", "10 kA (8/20 \xB5s)"],
        ["Residual voltage at 10 kA (model)", fmt(p.voltage / 1e3 * 2.3, 0) + " kV, below the BIL " + bil + " kV"],
        ["Housing", "metal-enclosed, SF6-insulated"]
      ]
    },
    p.outlet === "cable" ? {
      id: "outlet",
      name: "Cable sealing ends",
      group: "conductor",
      path: 1,
      description: "The transformer and line cables enter the GIS from below through plug-in cable sealing ends: a cast-resin socket in the gas compartment takes the cable plug, so the cable can be pulled and tested without opening the gas. The cable screens are grounded to the enclosure.",
      at: at(power),
      labels: power.map((b) => "Bay " + b.name),
      size: [2 * p.rd, p.yLo, 2 * p.rd],
      explode: power.map(() => [0, -0.2, 1.4]),
      build: (ctx, q, i) => {
        poles((dx, j) => {
          const yb = 0.55;
          gisModule(ctx, [dx, p.yLo - p.rd * 0.9, p.zf], [dx, yb, p.zf], p.rd * 1.05, { ...o, barrier: [true, false] });
          gisCover(ctx, [dx, yb, p.zf], [0, -1, 0], p.rd * 1.05, o);
          const nc = p.single ? 1 : 3;
          for (let k2 = 0; k2 < nc; k2++) {
            const ox = nc > 1 ? (k2 - 1) * p.rd * 0.55 : 0;
            cylAB(ctx, [dx + ox, yb - 0.06, p.zf], [dx + ox, -0.4, p.zf], 0.045 + p.kv * 1e-4, "cableMV", { seg: 12 });
            if (see && !ctx.low) cylAB(ctx, [dx + ox, yb + 0.05, p.zf], [dx + ox, yb + (p.yLo - yb) * 0.6, p.zf], p.rd * (nc > 1 ? 0.22 : 0.45), "resin", { r2: 0.04, seg: 16 });
          }
          if (!ctx.low) ctx.box(0.25, 0.03, 0.05, "copper", dx, yb - 0.1, p.zf + p.rd * 0.9);
          if (j === 0) {
            ctx.mark(see ? "Plug-in cable termination (cast-resin socket)" : "Cable connection compartment", dx, (p.yLo + yb) / 2, p.zf + p.rd);
            ctx.mark("High-voltage cable (to the transformer or line)", dx, 0.1, p.zf + 0.05);
            ctx.mark("Grounding of the cable screen", dx, yb - 0.1, p.zf + p.rd);
          }
        });
      },
      live: (s, q, inst, station, i) => [["Current", fmt(bayAmps(s, p, power[i].port), 1) + " A"], ["Cable", power[i].kind === "tx" ? "to the main transformer" : "to the grid line"], ["Partial discharge (model)", "< 5 pC"], ["Cable temperature (model)", fmt(30 + 30 * (bayAmps(s, p, power[i].port) / p.ratedCurrent) ** 2, 0) + " \xB0C"]],
      specs: () => [
        ["Type", "plug-in (dry) cable termination, IEC 62271-209"],
        ["Rated voltage", "max. " + umk + " kV"],
        ["Cable", "XLPE, " + (p.ratedCurrent >= 2e3 ? "1200" : "800") + " mm\xB2 copper"],
        ["Screen", "grounded to the GIS enclosure"]
      ]
    } : {
      id: "outlet",
      name: "SF6/air bushings and gas ducts",
      group: "conductor",
      path: 1,
      description: "Gas-insulated bus ducts (GIB) carry each outgoing bay through the wall of the GIS hall to SF6-to-air bushings outside. There the conductor leaves the gas: the composite bushing is long enough that rain and dirt cannot cause a flashover, and the overhead conductor to the transformer or the line is clamped to its top.",
      at: at(power),
      labels: power.map((b) => "Bay " + b.name),
      size: [Math.abs(power[0].xb - power[0].x), p.yBase + p.hb, 2 * p.ph],
      explode: power.map((b) => [b.side * 1.2, 1.2, 0.4]),
      view: [0.2, 0.45, 1],
      build: (ctx, q, i) => {
        const b = power[i];
        const X = (x) => x - b.x;
        const steel = (x, z, h) => ctx.box(0.16, h, 0.16, "galvanized", x, h / 2, z);
        if (p.single) {
          for (const r of b.runs) {
            const u2 = b.bushings.find((w) => w.run === r);
            const pts = [[r.dx, p.yLo + p.rd * 0.9, p.zf], [r.dx, r.y, p.zf], [X(u2.x), r.y, p.zf], [X(u2.x), p.yBase, p.zf]];
            for (let k2 = 1; k2 < pts.length; k2++) gisModule(ctx, pts[k2 - 1], pts[k2], p.rg, { ...o, barrier: [k2 === 1, false], spacers: [k2 === 1, k2 === pts.length - 1] });
            gisJoint(ctx, pts[1], p.rg, o);
            gisJoint(ctx, pts[2], p.rg, o);
            ctx.within(ctx.group(X(u2.x), p.yBase, p.zf), () => sf6AirBushing(ctx, p.hb, p.rbu));
            steel(X(u2.x), p.zf + p.rg + 0.22, p.yBase);
          }
        } else {
          const r = b.runs[0];
          const xe = X(b.xb);
          gisModule(ctx, [0, p.yLo + p.rd * 0.9, p.zf], [0, r.y, p.zf], p.rg, { ...o, barrier: [true, false], spacers: [true, false] });
          gisJoint(ctx, [0, r.y, p.zf], p.rg, o);
          gisModule(ctx, [0, r.y, p.zf], [xe, r.y, p.zf], p.rg, { ...o, spacers: [false, true] });
          gisJoint(ctx, [xe, r.y, p.zf], p.rg * 1.2, o);
          for (const u2 of b.bushings) {
            const rr = p.rg * 0.62;
            if (Math.abs(u2.z - p.zf) > 0.01) {
              gisModule(ctx, [xe, r.y, p.zf], [xe, r.y, u2.z], rr, { ...o, phases: 1, spacers: [false, false] });
              gisJoint(ctx, [xe, r.y, u2.z], rr, { ...o, phases: 1 });
            }
            gisModule(ctx, [xe, r.y, u2.z], [xe, p.yBase, u2.z], rr, { ...o, phases: 1, spacers: [false, true] });
            ctx.within(ctx.group(xe, p.yBase, u2.z), () => sf6AirBushing(ctx, p.hb, p.rbu));
            steel(xe, u2.z + p.rg + 0.22, p.yBase);
          }
          steel(X(b.side * (p.W / 2 + 0.9)), p.zf + p.rg + 0.12, r.y - p.rg);
        }
        const u = b.bushings[1];
        ctx.mark("SF6-to-air bushing (composite sheds)", X(u.x), p.yBase + p.hb * 0.5, u.z + p.rbu * 1.7);
        ctx.mark("Line terminal (to the overhead conductor)", X(u.x), p.yBase + p.hb + 0.22, u.z);
        ctx.mark(p.single ? "Gas-insulated bus duct (one per phase)" : "Gas-insulated bus duct (GIB)", X(b.side * (p.W / 2 + 1)), b.runs[0].y + p.rg, p.zf);
        ctx.mark("Riser from the bay", 0, (p.yLo + b.runs[0].y) / 2, p.zf + p.rg);
        ctx.mark("Steel support", X(u.x), p.yBase * 0.4, u.z + 0.1);
      },
      live: (s, q, inst, station, i) => [["Current", fmt(bayAmps(s, p, power[i].port), 1) + " A"], ["Connected to", power[i].kind === "tx" ? "the main transformer" : "the grid line"], ["Voltage", kvs(s)], ["SF6 in the duct", sf6(false)]],
      specs: () => [
        ["Bushing", "composite (silicone sheds), SF6 inside"],
        ["Creepage distance", fmt(25 * um / 1e3, 0) + " mm (25 mm/kV, pollution class III)"],
        ["Rated current", p.ratedCurrent + " A"],
        ["Rated voltage", "max. " + umk + " kV, BIL " + bil + " kV"]
      ]
    },
    {
      id: "gas-monitoring",
      name: "Gas compartments and density monitors",
      group: "measurement",
      description: "Barrier insulators split the GIS into sealed gas compartments (the green bands): a fault or a repair in one compartment never empties the others. Each compartment has a temperature-compensated SF6 density monitor: a slow leak gives an alarm long before the insulation is weakened, and a low breaker density blocks the breaker. Rupture discs let the gas out safely if an internal arc raises the pressure.",
      at: [0, 0, 0],
      size: [p.W, p.yBus, p.zf - p.zBack],
      explode: [0, 0.4, 0.6],
      build: (ctx) => {
        for (const b of p.bays) {
          const dx = p.dxs[0];
          const x = b.x + dx;
          if (b.port || b.kind === "coupler") {
            densityMonitor(ctx, [x, p.y0 + p.hc * 0.3, p.rc], [0, 0, 1]);
            densityMonitor(ctx, [x + p.rd, p.yLo + p.rd * 0.6, p.zf - p.rd * 1.6], [1, 0, 0]);
          }
          if (b.port) for (const f of b.front) densityMonitor(ctx, [x, 0.5, f.z + f.r], [0, 0, 1]);
          if (b.kind === "pt") densityMonitor(ctx, [x, p.yUp - p.rd - 0.3, p.rv], [0, 0, 1]);
          densityMonitor(ctx, [x - p.rd, p.yUp + p.rd + 0.15, p.zBus[0][0]], [-1, 0, 0]);
          if (!ctx.low) {
            ctx.cyl(0.02, 0.02, 0.06, "steel", x, p.y0 + 0.05, p.rc + 0.02, { rx: Math.PI / 2, seg: 8 });
            cylAB(ctx, [x, p.y0 + 0.05, p.rc], [x, p.y0 + p.hc * 0.3, p.rc + 0.02], 8e-3, "copper", { seg: 6 });
          }
          if (see) for (const zb of [p.zf - p.Lm + 0]) cylAB(ctx, [x, p.yLo, zb - 0.015], [x, p.yLo, zb + 0.015], p.rd * 1.12, "resinGreen", { seg: 24 });
        }
        if (!ctx.low) ctx.plate(["SF6 gas compartments", "green band = barrier insulator", "breaker 0.60 MPa \xB7 others 0.45 MPa"], Math.min(0.7, p.bw * 0.8), 0.24, p.bays[0].x, 0.75, p.zl - 0.262, Math.PI, { bg: "#e9ebe8", fg: "#1d2329" });
        const b0 = p.bays.find((b) => b.port) || p.bays[0];
        ctx.mark("SF6 density monitor (temperature compensated)", b0.x, p.y0 + p.hc * 0.3, p.rc + 0.14);
        ctx.mark("Barrier insulator (gas-tight)", b0.x, p.yLo + p.rd, p.zf - p.Lm);
        ctx.mark("Gas filling valve", b0.x, p.y0 + 0.05, p.rc + 0.06);
        ctx.mark("Gas compartment diagram", p.bays[0].x, 0.75, p.zl - 0.27);
      },
      live: () => [["Breaker compartments", "0.60 MPa (alarm 0.55, lock-out 0.50)"], ["Other compartments", "0.45 MPa (alarm 0.40)"], ["Leak rate (model)", "< 0.1 % per year"], ["Moisture (model)", "< 150 ppmv"], ["Compartments", String(p.bays.length * 4 + p.nBus * p.bays.length)]],
      specs: () => [
        ["Gas", "SF6, " + fmt(gasKg(p), 0) + " kg in the whole GIS (model)"],
        ["Leakage rate", "< 0.1 % per year per compartment (IEC 62271-203)"],
        ["Monitors", "temperature-compensated density, 2 alarm stages"],
        ["Pressure relief", "rupture disc in every compartment"]
      ]
    },
    {
      id: "lcc",
      name: "Local control cubicles",
      group: "control",
      description: "One local control cubicle per bay, across the operating aisle: the mimic diagram with position lamps of the breaker and switches, the local / remote selector, the bay controller with the interlocking logic, the gas alarms, and the terminals where the CT and VT wires go to the protection panels.",
      at: p.bays.map((b) => [b.x, 0, p.zl]),
      rot: p.bays.map(() => 180),
      labels: p.bays.map((b) => "Bay " + b.name),
      size: [Math.min(0.8, p.bw * 0.85), 2.1, 0.5],
      explode: p.bays.map(() => [0, 0, 1.6]),
      build: (ctx, q, i) => {
        const w = Math.min(0.8, p.bw * 0.85);
        const h = 1.95;
        const d = 0.5;
        const fz = d / 2;
        ctx.rbox(w, h, d, "cabinet", 0, 0.08 + h / 2, 0, { r: 0.02 });
        ctx.box(w + 0.04, 0.08, d + 0.04, "dark", 0, 0.04, 0);
        if (!ctx.low) {
          ctx.box(w * 0.82, h * 0.34, 8e-3, "dial", 0, 0.08 + h * 0.72, fz + 4e-3);
          ctx.box(0.012, h * 0.26, 4e-3, "black", 0, 0.08 + h * 0.72, fz + 0.01);
          ctx.box(w * 0.6, 0.012, 4e-3, "black", 0, 0.08 + h * 0.8, fz + 0.01);
          ctx.row(4, 0.04, 0.04, 0.012, "screenGreen", -w * 0.25, 0.08 + h * 0.66, fz + 0.01, [w * 0.17, 0, 0]);
          ctx.box(w * 0.36, h * 0.09, 0.01, "screen", -w * 0.18, 0.08 + h * 0.47, fz + 6e-3);
          ctx.cyl(0.028, 0.028, 0.02, "black", w * 0.22, 0.08 + h * 0.47, fz + 0.01, { rx: Math.PI / 2, seg: 12 });
          ctx.row(3, 0.03, 0.03, 0.012, "ledAmber", -w * 0.25, 0.08 + h * 0.38, fz + 6e-3, [w * 0.25, 0, 0]);
          ctx.handle(w * 0.4, 0.08 + h * 0.45, fz);
          ctx.plate(["BAY " + p.bays[i].name], w * 0.5, 0.08, 0, 0.08 + h * 0.93, fz + 6e-3, 0, { bg: "#1d2329", fg: "#fff", center: true, border: false });
        }
        ctx.mark("Mimic diagram with position lamps", 0, 0.08 + h * 0.72, fz + 0.01);
        ctx.mark("Bay controller and interlocking", -w * 0.18, 0.08 + h * 0.47, fz + 0.01);
        ctx.mark("Local / remote selector", w * 0.22, 0.08 + h * 0.47, fz + 0.02);
        ctx.mark("Gas alarm lamps", 0, 0.08 + h * 0.38, fz + 0.01);
      },
      live: (s, q, inst, station, i) => {
        const b = p.bays[i];
        return [["Control", "remote"], ["Breaker", b.port ? state(inst, station, b.port) : b.kind === "coupler" ? "closed" : "none (VT bay)"], ["Disconnectors", "closed, grounding switches open"], ["Gas alarms", "none"], ["Interlocks", "healthy"]];
      },
      specs: () => [
        ["Functions", "local control, interlocking, position indication, gas alarms"],
        ["Supply", "125 V DC control, 120 V AC heaters and lights"],
        ["Wiring", "CT and VT terminals with test links, fiber to the protection"],
        ["Enclosure", "steel, IP42, indoor"]
      ]
    }
  ];
}
function gasKg(p) {
  const vol = (r, L) => Math.PI * r * r * L;
  const nB = p.bays.filter((b) => b.port || b.kind === "coupler").length;
  const v = p.nBus * p.nPh * vol(p.rb, p.W) + nB * p.nPh * (vol(p.rc, p.hc) * 1 + vol(p.rd, p.Lm + p.Lct + 1.5)) + p.bays.length * p.nPh * vol(p.rd, 1.2);
  return v * 37;
}

// src/equipment/grid/building.js
var USES = {
  "gis-hall": { name: "GIS hall", crane: true, text: "GIS HALL" },
  "switch-room": { name: "MV switch room", crane: false, text: "SWITCH ROOM" },
  "control-room": { name: "Control room", crane: false, text: "CONTROL ROOM" }
};
var building_default = defineEquipment({
  type: "building",
  name: "Equipment building (see-through)",
  category: "structure",
  role: "passive",
  open: true,
  enclosure: true,
  description: "A transparent house around indoor equipment: the GIS hall, the MV switch room or the control room with the protection panels, the DC system and the EMS. Indoors the equipment is safe from rain, dust, salt and sun; the building has a grounding ring for every metal part, cable trenches and trays, and in a GIS hall a crane to lift the gas compartments. The glass walls are a drawing aid: the equipment inside stays visible.",
  params: {
    use: { default: "switch-room", options: ["gis-hall", "switch-room", "control-room"], label: "Use" },
    length: { default: 12, min: 3, max: 150, unit: "m", label: "Length (x)" },
    width: { default: 8, min: 3, max: 80, unit: "m", label: "Width (z)" },
    height: { default: 5, min: 2.8, max: 25, unit: "m", label: "Height" },
    crane: { default: "auto", options: ["auto", true, false], label: "Overhead crane (auto: in a GIS hall)" },
    faultKA: { default: 31.5, min: 5, max: 80, unit: "kA", label: "Ground-fault current of the equipment inside" }
  },
  derive: (p) => {
    const u = USES[p.use];
    const nx = Math.max(1, Math.ceil(p.length / 6));
    const nz = Math.max(1, Math.ceil(p.width / 7.5));
    const crane = p.crane === "auto" ? u.crane : !!p.crane;
    const S = p.faultKA * 1e3 / 143;
    const bar = [[25, 4], [30, 4], [40, 4], [40, 5], [50, 5], [60, 6], [80, 6], [100, 8], [2 * 80, 8]].find(([w, t]) => w * t >= S) || [2 * 100, 10];
    return { u, nx, nz, crane, bar, barMM2: bar[0] * bar[1], volume: p.length * p.width * p.height };
  },
  size: (p) => [p.length, p.height, p.width],
  center: (p) => [0, p.height / 2, 0],
  view: [0.55, 0.6, 1],
  labelHeight: (p) => p.height + 0.7,
  nameplate: (p) => ({ position: [0, p.height - 0.45, p.width / 2 + 0.03], rotationY: 0, size: [Math.min(4, p.length * 0.4), 0.45] }),
  lodDistances: (p) => ({ medium: 30 + 3 * Math.max(p.length, p.width), low: 90 + 8 * Math.max(p.length, p.width) }),
  live: (s, p, inst, station) => [
    ["Use", p.u.name],
    ["Equipment inside", insideOf(inst, station).join(", ") || "\u2014"],
    ["Floor area", fmt(p.length * p.width, 0) + " m\xB2"],
    ["Room temperature (model)", "24 \xB0C (equipment rated for 40 \xB0C)"],
    ["Grounding ring", `copper ${p.bar[0]} \xD7 ${p.bar[1]} mm, bonded to the ground grid`]
  ],
  rated: (p) => [["Use", p.u.name], ["Size", `${fmt(p.length, 1)} \xD7 ${fmt(p.width, 1)} m, ${fmt(p.height, 1)} m high`], ["Crane", p.crane ? `${craneT(p)} t overhead crane` : "none"]],
  parts: (p) => partsOf12(p),
  build: {
    high(ctx, p) {
      drawParts(ctx, p, partsOf12(p));
    },
    medium(ctx, p) {
      drawParts(ctx, p, partsOf12(p));
    },
    low(ctx, p) {
      shell(ctx, p);
    }
  }
});
function insideOf(inst, station) {
  if (!inst || !station) return [];
  const b = inst.bounds();
  const out = [];
  for (const e of station.model.equipment.values()) {
    if (e === inst || e.def.enclosure) continue;
    const c = e.toWorld(e.center);
    if (c[0] > b.min[0] && c[0] < b.max[0] && c[2] > b.min[2] && c[2] < b.max[2]) out.push(e.id);
  }
  return out;
}
var craneT = (p) => p.u === USES["gis-hall"] ? p.height > 9 ? 10 : 5 : 3.2;
function shell(ctx, p) {
  const L = p.length;
  const W = p.width;
  const H = p.height;
  const c = ctx.low ? 0.2 : 0.24;
  ctx.box(L, 0.04, W, ctx.low ? "lowConcrete" : "epoxyFloor", 0, 0, 0, { shadow: false });
  const xs = Array.from({ length: p.nx + 1 }, (_, i) => -L / 2 + L * i / p.nx);
  const zs = Array.from({ length: p.nz + 1 }, (_, i) => -W / 2 + W * i / p.nz);
  for (const x of xs) for (const z of [-W / 2, W / 2]) ctx.box(c, H, c, "steelFrame", x, H / 2, z);
  for (const z of zs.slice(1, -1)) for (const x of [-L / 2, L / 2]) ctx.box(c, H, c, "steelFrame", x, H / 2, z);
  for (const z of [-W / 2, W / 2]) ctx.box(L + c, 0.3, c, "steelFrame", 0, H - 0.15, z);
  for (const x of xs) ctx.box(c, 0.36, W + c, "steelFrame", x, H - 0.18, 0);
  if (!ctx.low) {
    for (const z of [-W / 2, W / 2]) ctx.box(L, 0.12, 0.08, "steelFrame", 0, 0.06, z);
    for (const x of [-L / 2, L / 2]) ctx.box(0.08, 0.12, W, "steelFrame", x, 0.06, 0);
    for (const z of zs.slice(1, -1)) ctx.box(L, 0.16, 0.1, "steelFrame", 0, H - 0.08, z);
    for (let i = 0; i < p.nx; i++) {
      const xm = (xs[i] + xs[i + 1]) / 2;
      for (const z of [-W / 2, W / 2]) ctx.box(0.06, H - 0.3, 0.06, "steelFrame", xm, (H - 0.3) / 2, z);
    }
    const dw = Math.min(1.6, L * 0.2);
    const dx = xs.length > 2 ? (xs[0] + xs[1]) / 2 : 0;
    ctx.box(dw + 0.12, 0.1, 0.12, "steelFrame", dx, 2.3, W / 2);
    for (const s of [-1, 1]) ctx.box(0.1, 2.3, 0.12, "steelFrame", dx + s * dw / 2, 1.15, W / 2);
    const ew = Math.min(W * 0.4, p.u === USES["gis-hall"] ? 4 : 2.4);
    const eh = Math.min(H - 0.6, p.u === USES["gis-hall"] ? 4.5 : 2.6);
    ctx.box(0.12, 0.12, ew + 0.12, "steelFrame", -L / 2, eh, 0);
    for (const s of [-1, 1]) ctx.box(0.12, eh, 0.1, "steelFrame", -L / 2, eh / 2, s * ew / 2);
  }
  for (const z of [-W / 2, W / 2]) ctx.box(L, H, 0.02, "glassWall", 0, H / 2, z, { shadow: false });
  for (const x of [-L / 2, L / 2]) ctx.box(0.02, H, W, "glassWall", x, H / 2, 0, { shadow: false });
  ctx.box(L, 0.02, W, "glassRoof", 0, H + 0.01, 0, { shadow: false });
  return { xs, zs };
}
function partsOf12(p) {
  const L = p.length;
  const W = p.width;
  const H = p.height;
  const zt = W / 2 - Math.min(1.8, W * 0.22);
  const ring = (y) => [[-L / 2 + 0.2, y, -W / 2 + 0.2], [L / 2 - 0.2, y, -W / 2 + 0.2], [L / 2 - 0.2, y, W / 2 - 0.2], [-L / 2 + 0.2, y, W / 2 - 0.2], [-L / 2 + 0.2, y, -W / 2 + 0.2]];
  const list = [
    {
      id: "structure",
      name: "Steel frame, glass walls and roof",
      group: "structure",
      description: `The ${p.u.name.toLowerCase()} is a steel frame with walls and a roof, here drawn as glass so the equipment inside can be seen. A real building keeps out rain, dust and salt, holds the room between about 5 and 40 \xB0C (the equipment ratings assume at most 40 \xB0C), and has a wide door at one end to bring the equipment in.`,
      at: [0, 0, 0],
      size: [L, H, W],
      explode: [0, 0, 0],
      build: (ctx) => {
        shell(ctx, p);
        ctx.mark("Steel column", -L / 2, H * 0.5, W / 2 + 0.12);
        ctx.mark("Roof beam", 0, H - 0.18, W / 2);
        ctx.mark("Wall (drawn as glass)", L * 0.25, H * 0.6, W / 2);
        ctx.mark("Door to the operating aisle", -L / 2 + Math.min(3, L / 4), 1.4, W / 2);
        ctx.mark("Equipment door (end wall)", -L / 2, H * 0.35, 0);
      },
      live: () => [["Room temperature (model)", "24 \xB0C"], ["Humidity (model)", "45 %"], ["Doors", "closed"], ["Lighting", "on"]],
      specs: () => [
        ["Size", `${fmt(L, 1)} \xD7 ${fmt(W, 1)} m, ${fmt(H, 1)} m high`],
        ["Frame", `steel, ${p.nx} bays of ${fmt(L / p.nx, 1)} m`],
        ["Volume", fmt(p.volume, 0) + " m\xB3"],
        ["Room temperature", "5 \u2026 40 \xB0C (equipment rating)"]
      ]
    },
    {
      id: "earthing",
      name: "Grounding ring and bonding",
      group: "protection",
      description: `A copper flat bar (${p.bar[0]} \xD7 ${p.bar[1]} mm) runs around the room just above the floor and goes down to the station ground grid at every corner. Every enclosure, cabinet, cable screen and the steel frame is bonded to it, so a fault inside a device cannot raise any metal part to a dangerous touch voltage, and the ${fmt(p.faultKA, 1)} kA fault current has a short way back to its source.`,
      at: [0, 0, 0],
      size: [L - 0.3, 0.5, W - 0.3],
      explode: [0, 0.8, 0],
      build: (ctx) => {
        const y = 0.3;
        const pts = ring(y);
        const t = p.bar[1] / 1e3;
        const w = p.bar[0] / 1e3;
        for (let i = 1; i < pts.length; i++) {
          const [a, b] = [pts[i - 1], pts[i]];
          const along = Math.abs(b[0] - a[0]) > 0.01;
          ctx.box(along ? Math.abs(b[0] - a[0]) : t * 3, w * 2, along ? t * 3 : Math.abs(b[2] - a[2]), "copper", (a[0] + b[0]) / 2, y, (a[2] + b[2]) / 2);
        }
        for (const [x, , z] of pts.slice(0, 4)) {
          ctx.box(0.03, y + 0.4, 0.03, "copper", x, (y - 0.4) / 2, z);
          if (!ctx.low) ctx.box(0.12, 0.08, 0.06, "earthGreen", x, y + 0.1, z);
        }
        if (!ctx.low) {
          for (let x = -L / 2 + 1; x < L / 2 - 0.5; x += 1.5) for (const z of [-W / 2 + 0.12, W / 2 - 0.12]) ctx.box(0.04, 0.12, 0.1, "steel", x, y, z);
          for (let x = -L / 2 + 2; x < L / 2 - 1; x += 3) ctx.box(0.03, 0.12, 0.25, "copper", x, 0.08, -W / 2 + 0.32);
        }
        ctx.mark("Grounding ring (copper flat bar)", 0, y + 0.05, -W / 2 + 0.2);
        ctx.mark("Test link at the corner", -L / 2 + 0.2, y + 0.1, -W / 2 + 0.2);
        ctx.mark("Down conductor to the station ground grid", L / 2 - 0.2, 0.05, W / 2 - 0.2);
        ctx.mark("Bonding tail to the equipment", -L / 2 + 2, 0.12, -W / 2 + 0.4);
      },
      live: () => [["Ring", `copper ${p.bar[0]} \xD7 ${p.bar[1]} mm (${p.barMM2} mm\xB2)`], ["Connections to the ground grid", "4 (one per corner)"], ["Ground resistance (model)", "0.3 \u03A9"], ["Touch voltage at a fault (model)", "< 100 V"]],
      specs: () => [
        ["Conductor", `copper flat bar ${p.bar[0]} \xD7 ${p.bar[1]} mm = ${p.barMM2} mm\xB2`],
        ["Fault current", `${fmt(p.faultKA, 1)} kA for 1 s`],
        ["Needed (adiabatic, copper)", fmt(p.faultKA * 1e3 / 143, 0) + " mm\xB2"],
        ["Bonding", "every enclosure, frame, cable screen and door"]
      ]
    },
    {
      id: "cable-trench",
      name: "Cable trench and cable trays",
      group: "conductor",
      description: "Power and control cables reach the equipment through a covered trench in the floor and along trays on the wall: the high-voltage cables, the CT and VT circuits to the protection panels, trip and close circuits from the DC system, and fibers to the EMS. Fire stops seal every wall passage.",
      at: [0, 0, 0],
      size: [L - 0.4, H * 0.6, 1.2],
      explode: [0, 0.6, 0.8],
      build: (ctx) => {
        const tw = 0.8;
        const n2 = Math.max(2, Math.floor((L - 0.6) / 1));
        const cw = (L - 0.6) / n2;
        for (let k2 = 0; k2 < n2; k2++) {
          const x = -L / 2 + 0.3 + cw * (k2 + 0.5);
          if (k2 === 1 && !ctx.low) {
            ctx.box(cw - 0.04, 0.01, tw, "galvanized", x, 0.35, zt + tw / 2 + 0.2, { rx: -1.1 });
            ctx.box(cw - 0.04, 0.04, tw, "dark", x, 0, zt);
            for (const y of [-0.02]) for (let j = 0; j < 5; j++) ctx.cyl(0.025, 0.025, cw - 0.06, j < 2 ? "cableMV" : "cableAC", x, y + 0.03, zt - 0.25 + j * 0.12, { rz: Math.PI / 2, seg: 8 });
          } else ctx.box(cw - 0.04, 0.03, tw, "galvanized", x, 0.03, zt);
        }
        const yl = Math.min(H - 0.8, 2.6);
        const zl = -W / 2 + 0.35;
        for (const dz of [-0.2, 0.2]) ctx.box(L - 0.6, 0.06, 0.03, "galvanized", 0, yl, zl + dz);
        if (!ctx.low) {
          for (let x = -L / 2 + 0.5; x < L / 2 - 0.3; x += 0.6) ctx.box(0.03, 0.02, 0.4, "galvanized", x, yl - 0.02, zl);
          for (let j = 0; j < 4; j++) ctx.cyl(0.018, 0.018, L - 0.7, j % 2 ? "cableAC" : "fiber", 0, yl + 0.03, zl - 0.12 + j * 0.08, { rz: Math.PI / 2, seg: 8 });
          for (let x = -L / 2 + 1.5; x < L / 2 - 0.3; x += 3) ctx.box(0.05, 0.3, 0.3, "steel", x, yl - 0.15, -W / 2 + 0.15);
          ctx.box(0.08, 0.5, 0.6, "red", -L / 2 + 0.04, yl, zl);
        }
        ctx.mark("Cable trench (chequer-plate covers)", -L / 2 + 0.3 + cw * 2.5, 0.05, zt);
        ctx.mark("Cables in the trench", -L / 2 + 0.3 + cw * 1.5, 0.04, zt);
        ctx.mark("Cable ladder on the wall", 0, yl + 0.05, zl);
        ctx.mark("Fire stop at the wall passage", -L / 2 + 0.05, yl, zl);
      },
      live: () => [["Cables", "power, CT / VT, trip circuits, fibers"], ["Trench", "covered, dry"], ["Fire stops", "intact"]],
      specs: () => [
        ["Trench", "0.8 m wide, chequer-plate covers"],
        ["Trays", "hot-dip galvanized ladder, 400 mm"],
        ["Separation", "power and control cables on separate trays"],
        ["Fire stops", "every wall and floor passage"]
      ]
    }
  ];
  if (p.crane) {
    list.push({
      id: "crane",
      name: "Overhead traveling crane",
      group: "structure",
      description: `A ${craneT(p)} t crane runs on rails along the hall. GIS modules are delivered filled with gas and bolted together in the hall; the crane lifts a breaker or a busbar module out for repair without touching the neighboring bays. The hall height is set by the hook height the crane needs above the GIS.`,
      at: [0, 0, 0],
      size: [L, 1.2, W],
      explode: [0, 1.2, 0],
      build: (ctx) => {
        const yr = H - 1;
        const xb = -L / 2 + 1;
        for (const z of [-W / 2 + 0.4, W / 2 - 0.4]) {
          ctx.box(L - 0.2, 0.3, 0.2, "steelFrame", 0, yr, z);
          ctx.box(L - 0.2, 0.05, 0.06, "steel", 0, yr + 0.17, z);
        }
        ctx.box(0.45, 0.55, W - 0.7, "yellow", xb, yr + 0.45, 0);
        for (const z of [-W / 2 + 0.4, W / 2 - 0.4]) ctx.box(1.4, 0.35, 0.3, "yellow", xb, yr + 0.3, z);
        const zh = W * 0.15;
        ctx.box(0.8, 0.4, 0.7, "dark", xb, yr + 0.85, zh);
        const yh = Math.max(1, yr - 1.2);
        if (!ctx.low) {
          for (const dz of [-0.06, 0.06]) ctx.box(0.015, yr + 0.6 - yh, 0.015, "steel", xb, (yr + 0.6 + yh) / 2, zh + dz);
          ctx.box(0.22, 0.3, 0.16, "yellow", xb, yh, zh);
          ctx.box(0.05, 0.18, 0.05, "steel", xb, yh - 0.25, zh);
          ctx.box(0.12, 0.04, 0.05, "steel", xb + 0.04, yh - 0.34, zh);
          ctx.box(0.12, 0.2, 0.08, "yellow", xb + 0.3, 1.3, W / 2 - 1.2);
          ctx.box(8e-3, yr - 1.4, 8e-3, "black", xb + 0.3, (yr + 1.4) / 2, W / 2 - 1.2);
        }
        ctx.mark("Bridge girder", xb, yr + 0.72, -W * 0.25);
        ctx.mark("Hoist trolley", xb, yr + 1.05, zh);
        ctx.mark("Hook block", xb, yh, zh + 0.08);
        ctx.mark("Runway rail", L * 0.3, yr + 0.2, -W / 2 + 0.4);
        ctx.mark("Pendant control", xb + 0.3, 1.3, W / 2 - 1.14);
      },
      live: () => [["Crane", "parked, power off"], ["Hook height", fmt(H - 1 - 0.7, 1) + " m"], ["Last inspection (model)", "6 months ago"]],
      specs: () => [
        ["Capacity", `${craneT(p)} t`],
        ["Span", fmt(W - 0.8, 1) + " m"],
        ["Hook height", fmt(H - 1.7, 1) + " m"],
        ["Drive", "electric hoist, pendant or radio control"]
      ]
    });
  }
  return list;
}

// src/equipment/grid/index.js
var gridEquipment = [transformer_default, svg_default, switchgear_default, aux_transformer_default, ems_default, grid_default, hv_bay_default, gis_default, grounding_transformer_default, protection_panels_default, dc_system_default, building_default];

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
  parts: (p) => partsOf13(p),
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
function partsOf13(p) {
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
        ["Insulation to ground (model)", s.energized === false ? "\u2014" : "> 1 M\u03A9, healthy"],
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
        ["Interfaces", "CAN to the racks; Modbus TCP to the PCS and the EMS"]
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
  parts: (p) => partsOf14(p),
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
  const n2 = Math.max(2, Math.round(D / 0.6));
  cabinetDoors(ctx, { fx: -0.5, dir: -1, y: 1.3, h: 2, z0: -D / 2 + 0.02, z1: D / 2 - 0.02, n: n2 });
  ctx.plate([`PCS ${fmt(p.pMaxMW, 1)} MW`], 0.6, 0.12, -0.535, 2.25, 0, -Math.PI / 2, { bg: "#1d2329", fg: "#fff", center: true, border: false });
  for (let k2 = 0; k2 < Math.max(1, n2 - 1); k2++) {
    const z = -D / 2 + (k2 + 1) * D / n2;
    ctx.box(0.01, 0.5, 0.4, "vent", 0.505, 1.9, z, { uv: [1, 3] });
  }
  ctx.rbox(0.1, 0.36, 0.5, "dark", -0.55, 0.45, 0, { r: 0.015 });
  ctx.rbox(0.1, 0.36, 0.5, "dark", 0.55, 0.45, 0, { r: 0.015 });
  if (high) {
    ctx.rbox(0.03, 0.28, 0.36, "dark", -0.54, 1.55, -D / 2 + D / n2 / 2, { r: 0.01 });
    ctx.box(0.01, 0.2, 0.28, "screen", -0.556, 1.55, -D / 2 + D / n2 / 2);
    ctx.sign(-0.536, 1.95, D / 2 - D / n2 / 2, -Math.PI / 2, 0.14);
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
  const w = 2 * Math.PI * HZ;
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
function partsOf14(p) {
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
        ["Cooling", "forced air through aluminum heat sinks"]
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
          ["Capacitor current", fmt(s.energized === false ? 0 : q.acVoltage / SQRT3 * 2 * Math.PI * HZ * R.Cf, 0) + " A"],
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
  name: "MV power station (PCS + transformer + MV switchgear)",
  category: "conversion",
  role: "converter",
  description: "PCS, step-up transformer and loop-feed MV switchgear on one skid. Battery DC goes in, medium-voltage AC comes out. Skids can be chained on one MV feeder through the MV switchgear (mvIn \u2192 mvOut).",
  params: {
    pcsCount: { default: 2, min: 1, max: 4, integer: true, label: "PCS units" },
    pcsMW: { default: 2.5, min: 0.5, max: 5, unit: "MW", label: "Power per PCS" },
    mvVoltage: { default: 34500, min: 4160, max: 40500, unit: "V", label: "MV voltage" },
    dcMin: { default: 1e3, min: 300, max: 1500, unit: "V", label: "Lowest DC voltage" },
    dcMax: { default: 1500, min: 500, max: 2e3, unit: "V", label: "Highest DC voltage" },
    eta: { default: 0.978, min: 0.9, max: 0.995, label: "Efficiency PCS + transformer" },
    rmuCurrent: { default: 630, min: 200, max: 1250, unit: "A", label: "MV switch rated current" }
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
    out.push({ id: "mvIn", kind: "ac", label: "MV switch incoming (from the next skid)", voltage: p.mvVoltage, ratedCurrent: p.rmuCurrent, position: [x, 0.35, 0.5], normal: [1, 0, 0], optional: true });
    out.push({ id: "mvOut", kind: "ac", label: "MV switch outgoing (to the switchgear)", voltage: p.mvVoltage, ratedCurrent: p.rmuCurrent, position: [x, 0.35, -0.5], normal: [1, 0, 0] });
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
  parts: (p) => partsOf15(p),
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
  ctx.plate(["MV SWITCH  " + fmtVoltage(p.mvVoltage)], 0.5, 0.1, rx + 0.575, 2.08, 0, Math.PI / 2, { bg: "#1d2329", fg: "#fff", center: true, border: false });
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
function partsOf15(p) {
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
        ["AC side", `${LV} V, ${fmt(R.Ilv, 0)} A, ${HZ} Hz`],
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
        ["Vector group", p.pcsCount > 1 ? "Dy1y1 (split LV)" : "Dyn1"],
        ["Short-circuit impedance", "uk " + ukPct + " %"],
        ["Rated currents", `${fmt(R.Imv, 1)} A MV / ${fmt(R.Ilv, 0)} A per LV winding`],
        ["Oil", "about " + fmt(R.oilT, 1) + " t mineral or ester oil"]
      ]
    },
    {
      id: "rmu",
      name: "Loop-feed MV switchgear",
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
        ["Voltage", `${fmtVoltage(p.mvVoltage)} (max. ${fmt(R.umMV / 1e3, 1)} kV, BIL ${R.bil} kV)`],
        ["Rated current", `${p.rmuCurrent} A busbar and cable switches`],
        ["Short-time current", `${R.kA} kA for 3 s`],
        ["Insulation", "SF6 gas at 1.4 bar abs, sealed for life"],
        ["Transformer protection", `self-powered relay, CT ratio ${stdAmps(R.Imv * 1.2)}/5 A`]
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
  ctx.mark("Grounding switch shaft", 0.1, 0.94, fz);
  ctx.mark("T-connector (screened, plug-in)", -0.4, 0.42, 0.2);
  ctx.mark("MV cable", 0, 0.15, 0.18);
  ctx.mark("Ground bar", 0.3, 0.08, 0.22);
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
  parts: (p) => partsOf16(p),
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
function partsOf16(p) {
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
        ["Utilization category", "DC-21B (switches load current)"],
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
  pad: (n2, w = 2) => String(n2).padStart(w, "0")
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
  let n2 = 0;
  const used = new Set(connections.filter((c) => c.id).map((c) => c.id));
  for (const c of connections) {
    if (!c.id) {
      do
        n2++;
      while (used.has("C" + n2));
      c.id = "C" + n2;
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
  data: { id: "data", name: "Data link (fiber or Ethernet)", kinds: ["data"] }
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
function sizeConnection(type, vclass2, ratedCurrent, spec = {}) {
  if (type === "data") return { conductor: "fiber", crossSection: 0, parallel: 1, ampacity: Infinity, rPerKm: 0, auto: false, text: spec.medium || "Fiber / Ethernet" };
  const need = (ratedCurrent || 0) * (spec.margin ?? 1);
  if (type === "busbar") {
    const perBar = spec.ampacityPerBar || (vclass2 === "mv" || vclass2 === "hv" ? 1250 : 1800);
    const bars2 = spec.parallel || Math.max(1, Math.ceil(need / perBar));
    const ampacity2 = spec.ampacity || bars2 * perBar;
    return { conductor: "Cu", crossSection: spec.crossSection || 1e3 * bars2, parallel: bars2, ampacity: ampacity2, rPerKm: RHO.Cu / (1e3 * bars2), auto: !spec.parallel, text: `${bars2} \xD7 Cu bar 100 \xD7 10 mm` };
  }
  if (type === "overhead") {
    const per = spec.ampacityPerConductor || 645;
    const n2 = spec.parallel || Math.max(1, Math.ceil(need / per));
    return { conductor: "ACSR", crossSection: 240, parallel: n2, ampacity: spec.ampacity || n2 * per, rPerKm: 0.12 / n2, auto: !spec.parallel, text: `${n2 > 1 ? n2 + " \xD7 " : ""}ACSR 240/40` };
  }
  const conductor = spec.conductor || "Cu";
  let section = spec.crossSection;
  let parallel = spec.parallel;
  let auto = false;
  if (!section || !parallel) {
    auto = true;
    const max = MAX_SECTION[vclass2] || 300;
    const min = MIN_SECTION[vclass2] || 16;
    const sizes = CU_AMPACITY.map((r) => r[0]).filter((s) => s <= max && s >= min);
    if (section && !parallel) {
      parallel = Math.max(1, Math.ceil(need / ampacityOf(section, conductor)));
    } else if (!section) {
      outer: for (let n2 = parallel || 1; n2 <= (parallel || 24); n2++) {
        for (const s of sizes) {
          if (ampacityOf(s, conductor) * n2 >= need) {
            section = s;
            parallel = n2;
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
  const cores = vclass2 === "dc" ? "2 \xD7 " : "3 \xD7 ";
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
  const n2 = port.normal;
  const pts = [p];
  if (n2[1] < -0.7) {
    pts.push([p[0], y, p[2]]);
  } else if (n2[1] > 0.7) {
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
    const out = add(p, scale([n2[0], 0, n2[2]], stub));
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
    const N2 = 16;
    for (let i = 0; i <= N2; i++) {
      const t = i / N2;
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
    const n2 = rotateY(p.normal, this.rot);
    const out = { ...p, position: [this.at[0] + r[0], this.at[1] + r[1], this.at[2] + r[2]], normal: n2 };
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
  /** World center of the bounding box and the radius of its bounding sphere. */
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
  /**
   * Equipment that grounds the MV system: grounding transformers, and transformers whose MV
   * star point (X0) is grounded through a neutral reactor or resistor. A ground fault needs one.
   */
  mvNeutrals() {
    return [...this.equipment.values()].filter((e) => e.type === "grounding-transformer" || e.type === "transformer" && e.electrical.mvNeutral);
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
    let n2 = 0;
    for (const e of this.equipment.values()) {
      if (!["converter", "storage"].includes(e.role)) continue;
      const dp = [...e.ports.values()].find((p) => p.kind === "data");
      if (!dp || (e.links.get(dp.id) || []).length) continue;
      let id;
      do
        id = `D${++n2}`;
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
      const n2 = topo.order[k2];
      const el = n2.electrical;
      let own = 0;
      if (n2.role === "converter") own = el.ratedMVA || el.pMaxMW || 0;
      else if (n2.role === "storage") own = el.pMaxMW || 0;
      else if (n2.role === "load") own = Math.hypot(el.pKW || 0, el.qKvar || 0) / 1e3;
      let sum = own;
      for (const c of topo.children.get(n2)) {
        if (n2.role === "converter" && c.kind === "dc") continue;
        const child = topo.parent.get(c.from.inst) === c ? c.from.inst : c.to.inst;
        sum += sub.get(child) || 0;
      }
      sub.set(n2, sum);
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
    const index2 = r.index != null && r.index >= 0 && r.index < part.copies.length ? r.index : null;
    return { equipment: e, part, index: index2, ref: `${e.id}:${part.id}${index2 != null ? "#" + (index2 + 1) : ""}` };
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
    const adj = new Map(nodes.map((n2) => [n2, []]));
    for (const c of this.connections) {
      if (!c.valid || c.kind === "data") continue;
      if (!adj.has(c.from.inst) || !adj.has(c.to.inst)) continue;
      const open = isOpen(c);
      adj.get(c.from.inst).push({ c, other: c.to.inst, open });
      adj.get(c.to.inst).push({ c, other: c.from.inst, open });
    }
    const parent = /* @__PURE__ */ new Map();
    const children = new Map(nodes.map((n2) => [n2, []]));
    const root = /* @__PURE__ */ new Map();
    const order = [];
    const ties = [];
    const energized = /* @__PURE__ */ new Set();
    const components = [];
    const seen = /* @__PURE__ */ new Set();
    const tieSet = /* @__PURE__ */ new Set();
    const starts = [...nodes.filter((n2) => n2.role === "grid"), ...nodes.filter((n2) => n2.role !== "grid")];
    for (const s of starts) {
      if (seen.has(s)) continue;
      const comp = { root: s, grounded: s.role === "grid", members: [] };
      components.push(comp);
      const queue = [s];
      seen.add(s);
      while (queue.length) {
        const n2 = queue.shift();
        order.push(n2);
        comp.members.push(n2);
        root.set(n2, s);
        if (comp.grounded) energized.add(n2);
        for (const { c, other, open } of adj.get(n2)) {
          if (open || c === parent.get(n2)) continue;
          if (seen.has(other)) {
            if (parent.get(other) !== c && !tieSet.has(c)) {
              tieSet.add(c);
              ties.push(c);
            }
            continue;
          }
          seen.add(other);
          parent.set(other, c);
          children.get(n2).push(c);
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
    return [...counts].map(([n2, k2]) => `${k2} \xD7 ${n2}`).join(", ");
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
    gridKV: { type: "number", minimum: 0.4, maximum: 765, description: "Grid (point of interconnection) voltage in kV (ANSI C84.1 classes, e.g. 34.5, 69, 115, 138, 230, 345). Default: 34.5 up to 50 MW, 138 up to 200 MW, else 230." },
    mvKV: { type: "number", minimum: 4.16, maximum: 40.5, description: "Medium-voltage collection voltage in kV (e.g. 12.47, 13.8, 24.94, 34.5). Default 34.5 (or gridKV when gridKV is below 34.5)." },
    architecture: {
      type: "string",
      enum: ["auto", "mv-skid", "pcs-string", "dc-coupled"],
      description: "mv-skid: power blocks of containers + MV power station (PCS, transformer, MV switchgear on one skid), for large sites. pcs-string: separate PCS cabinets and step-up transformers, for small sites. dc-coupled: several containers on a DC combiner and one central PCS. auto: pcs-string up to 20 MW, else mv-skid."
    },
    pcsMW: { type: "number", minimum: 0.5, maximum: 8, description: "Power of one PCS in MW (default 2.5; 5 for dc-coupled). Adjusted slightly so the total matches powerMW." },
    pcsPerSkid: { type: "integer", minimum: 1, maximum: 4, description: "PCS units per MV power station (mv-skid). Default 2." },
    containerMWh: { type: "number", minimum: 0.5, maximum: 12, description: "Energy of one battery container in MWh. Default 5.016 (20 ft LFP). Adjusted so the total matches energyMWh." },
    containers: { type: "integer", minimum: 1, maximum: 2e3, description: "Wanted number of battery containers (optional). Sets the container energy." },
    chemistry: { type: "string", enum: ["LFP", "NMC", "NaIon"], description: "Cell chemistry. Default LFP." },
    blocksPerFeeder: { type: "integer", minimum: 1, maximum: 10, description: "Power blocks chained on one MV feeder (mv-skid). Default from the feeder current, at most 5." },
    svgMvar: { type: "number", minimum: 0, maximum: 500, description: 'Size of a STATCOM (static synchronous compensator, type "svg") for reactive power in Mvar. 0 = none (default).' },
    auxKVA: { type: "number", minimum: 0, maximum: 1e4, description: "Auxiliary (station service) transformer in kVA. Default from the number of containers." },
    frequencyHz: { type: "number", enum: [60, 50], description: "Grid frequency. Default 60 (North America); 50 is an option." },
    ems: { type: "boolean", description: "Add an EMS / SCADA cabinet. Default true." },
    hvBay: { type: "boolean", description: 'Add HV switchgear (an outdoor switchyard bay, or GIS with hvSwitchgear "gis") between the main transformer and the grid line. Default true when the grid voltage is above 52 kV.' },
    hvSwitchgear: { type: "string", enum: ["ais", "gis"], description: "Kind of HV switchgear. ais (default): an outdoor air-insulated switchyard bay (SF6 breaker, disconnectors, CTs, CVTs, arresters on steel supports). gis: gas-insulated switchgear (busbar, breakers, three-position switches, CTs, VTs, arresters in SF6-filled tubes) in a GIS hall, with SF6/air bushings outside. Use gis for cities, small sites, salty or dusty air, or when the user asks for GIS." },
    mainSplit: { type: "boolean", description: "Main transformer with a double-split MV winding (for example 230/34.5/34.5 kV): each half feeds its own MV switchgear (busbar section A and B) with its own grounding transformer. The halves are loosely coupled, so the MV fault current is lower and a fault on one section hardly disturbs the other. For stations with power blocks (mv-skid, above 20 MW). Default false." },
    buildings: { type: "boolean", description: "Draw see-through buildings around the indoor equipment: the GIS hall, the MV switch room and the control room (EMS, protection panels, DC system). Default true." },
    grounding: { type: "string", enum: ["auto", "neutral", "resistor", "none"], description: "MV system grounding. neutral: the main transformer is a grounded wye-wye with a buried delta tertiary (YNyn0d1) and its MV star point (X0) is grounded through a neutral grounding reactor sized to keep the system effectively grounded (North American practice at storage and renewable plants). resistor: the main transformer MV winding is delta (YNd1) and a grounding (zig-zag) transformer with a 400 A neutral resistor sits on its own switchgear panel. auto (default): neutral when there is a main transformer, resistor with a split main transformer (each half needs its own neutral)." },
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
    s.gridKV = s.powerMW <= 50 ? 34.5 : s.powerMW <= 200 ? 138 : 230;
    notes.push(`No grid voltage given: chose ${s.gridKV} kV for ${fmtN(s.powerMW)} MW.`);
  }
  if (!(s.mvKV > 0)) s.mvKV = s.gridKV <= 40.5 ? Math.max(4.16, s.gridKV) : 34.5;
  s.mvKV = clamp(s.mvKV, 4.16, 40.5);
  if (s.gridKV < s.mvKV) s.mvKV = Math.max(4.16, s.gridKV);
  let arch = s.architecture && s.architecture !== "auto" ? s.architecture : s.powerMW <= 20 ? "pcs-string" : "mv-skid";
  if (!["mv-skid", "pcs-string", "dc-coupled"].includes(arch)) {
    notes.push(`Unknown architecture "${s.architecture}": used ${s.powerMW <= 20 ? "pcs-string" : "mv-skid"}.`);
    arch = s.powerMW <= 20 ? "pcs-string" : "mv-skid";
  }
  s.architecture = arch;
  s.chemistry = ["LFP", "NMC", "NaIon"].includes(s.chemistry) ? s.chemistry : "LFP";
  s.frequencyHz = s.frequencyHz === 50 ? 50 : 60;
  s.ems = s.ems !== false;
  s.fence = typeof s.fence === "boolean" ? s.fence : s.powerMW >= 20;
  s.initialSOC = s.initialSOC >= 0 && s.initialSOC <= 1 ? s.initialSOC : 0.6;
  s.mode = ["discharge", "charge", "idle"].includes(s.mode) ? s.mode : "discharge";
  s.svgMvar = s.svgMvar > 0 ? r2(Number(s.svgMvar)) : 0;
  const hasMT = s.gridKV !== s.mvKV;
  s.hvBay = hasMT && s.gridKV > 52 ? s.hvBay !== false : false;
  s.hvSwitchgear = s.hvBay && (s.hvSwitchgear === "gis" || s.gis === true) ? "gis" : "ais";
  delete s.gis;
  s.buildings = s.buildings !== false;
  s.mainSplit = hasMT && s.mainSplit === true;
  const askedGnd = s.grounding;
  if (!hasMT) s.grounding = "none";
  else if (askedGnd === "none") s.grounding = "none";
  else if ((askedGnd === "resistor" || s.mainSplit) && s.mvKV >= 6) s.grounding = "resistor";
  else s.grounding = "neutral";
  if (askedGnd === "neutral" && s.grounding !== "neutral") notes.push('A split main transformer has two MV neutrals: each busbar section gets its own grounding transformer (grounding "resistor").');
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
  if (s.buildings) addBuildings(s, out.equipment);
  out.summary.hvSwitchgear = s.hvBay ? s.hvSwitchgear : "none";
  out.summary.buildings = out.equipment.filter((e) => e.type === "building").length;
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
function mainTx(s, mva, split = false) {
  const ratedMVA = up(NICE_MVA, mva);
  return only("transformer", {
    ratedMVA,
    hvVoltage: s.gridKV * 1e3,
    lvVoltage: s.mvKV * 1e3,
    lvWindings: split ? 2 : 1,
    // ANSI C57.12.00: the LV side lags the HV side by 30° (YNd1, Dyn1); YNyn0d1 = grounded wye-wye with a buried delta tertiary
    vectorGroup: s.grounding === "neutral" && !split ? s.gridKV > 52 ? "YNyn0d1" : "Dyn1" : (s.gridKV > 52 ? "YNd1" : "Dyn1") + (split ? "d1" : ""),
    ...s.grounding === "neutral" && !split ? { lvNeutral: "reactor" } : {},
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
  const mt = mainTx(s, o.mva, o.split);
  const mtSize = Math.cbrt(mt.ratedMVA || 5.5) * 1.75 + 2;
  const mtX = o.x0 + mtSize / 2;
  equipment.push({ id: o.mtId, type: "transformer", label: "Main transformer" + (o.sfx ? " " + o.sfx : ""), at: [r2(mtX), 0, r2(o.z)], params: mt });
  let from = `${o.mtId}.hv`;
  let x = mtX + mtSize / 2;
  const ctPrimary = up([200, 300, 400, 600, 800, 1e3, 1250, 1500, 2e3, 3e3], mt.ratedMVA * 1e6 / (SQRT3 * s.gridKV * 1e3) * 1.2);
  if (s.hvBay && s.hvSwitchgear === "gis") {
    const gp = only("gis", { voltage: clamp(s.gridKV * 1e3, 6e4, 55e4), ctPrimary });
    const def = getEquipmentType("gis");
    const g = resolveParams(def, gp);
    const [L] = g.box.size;
    const cx = g.box.center[0];
    const gx2 = x + 2.5 + L / 2 - cx;
    const id = "GIS" + (o.sfx || "");
    equipment.push({ id, type: "gis", at: [r2(gx2), 0, r2(o.z - g.zf)], ...Object.keys(gp).length ? { params: gp } : {} });
    connections.push({ from, to: `${id}.tx`, type: "overhead" });
    from = `${id}.line`;
    x = gx2 + cx + L / 2;
  } else if (s.hvBay) {
    const bp = only("hv-bay", { voltage: s.gridKV * 1e3, ctPrimary });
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
  let splitUsed = false;
  for (let sec = 0; sec < nSec; sec++) {
    const rows = Math.min(rowsPerSec, nFeeders - sec * rowsPerSec);
    if (rows <= 0) break;
    const z0 = sec * (rowsPerSec * rowStep + 18);
    const sfx = nSec > 1 ? String(sec + 1) : "";
    const split = s.mainSplit && s.gridKV !== s.mvKV && rows >= 2;
    if (s.mainSplit && !split && sec === 0) notes.push("A split-winding main transformer needs at least two MV feeders: this section keeps one MV winding.");
    splitUsed || (splitUsed = split);
    const rowsA = split ? Math.ceil(rows / 2) : rows;
    const halves = (split ? [[0, rowsA], [rowsA, rows]] : [[0, rows]]).map(([r0, r1], h) => ({ r0, r1, id: "SWG" + sfx + (split ? "AB"[h] : ""), feeder: 0, mva: 0 }));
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
        const x = (bpf - inRow + c) * step;
        equipment.push({ id: `${id}/SK`, type: "mv-skid", at: [r2(x), 0, r2(z)], ...Object.keys(skidParams).length ? { params: skidParams } : {} });
        for (let i = 0; i < per; i++) {
          const px = x + (combine ? (i - (per - 1) / 2) * 2.2 : skPorts[i].position[0]);
          for (let j = 0; j < bat.k; j++) {
            const n2 = i * bat.k + j;
            const bx = x + (n2 - (nC - 1) / 2) * cW;
            const bid = `${id}/B${n2 + 1}`;
            equipment.push({ id: bid, type: "battery-container", at: [r2(bx), 0, r2(z + cZ)], rot: -90, ...Object.keys(bat.params).length ? { params: bat.params } : {} });
            if (combine) connections.push({ from: `${bid}.dc`, to: `${id}/CB${i + 1}.in${j + 1}` });
            else connections.push({ from: `${bid}.dc`, to: `${id}/SK.dc${i + 1}` });
          }
          if (combine) {
            equipment.push({ id: `${id}/CB${i + 1}`, type: "dc-combiner", at: [r2(px), 0, r2(z - 3.2)], rot: -90, params: only("dc-combiner", { inputs: bat.k }) });
            connections.push({ from: `${id}/CB${i + 1}.out`, to: `${id}/SK.dc${i + 1}` });
          }
        }
        hf.mva += blockMVA;
      }
      for (let c = 0; c < ids.length - 1; c++) connections.push({ from: `${ids[c]}/SK.mvOut`, to: `${ids[c + 1]}/SK.mvIn` });
      connections.push({ from: `${ids[ids.length - 1]}/SK.mvOut`, to: `${hf.id}.f${hf.feeder}` });
    }
    const gnd = s.grounding === "resistor";
    let top = -Infinity;
    let topSvg = false;
    halves.forEach((hf, h) => {
      const hasSvg = sec === 0 && h === 0 && s.svgMvar > 0;
      const hasAux = sec === 0 && h === 0;
      const feeders = hf.feeder + (hasSvg ? 1 : 0);
      hf.mva += hasSvg ? s.svgMvar : 0;
      const busA = up(BUSBAR_A, hf.mva * 1e6 / (SQRT3 * V) * 1.15);
      const swgLen0 = switchgearLength(feeders, hasAux, true, 1);
      const swgLen = switchgearLength(feeders, hasAux, true, 1, gnd);
      const zc2 = z0 + (hf.r0 + hf.r1 - 1) * rowStep / 2;
      hf.zc = zc2;
      equipment.push({ id: hf.id, type: "switchgear", ...split ? { label: `${fmtN(s.mvKV)} kV switchgear, section ${"AB"[h]}` } : {}, at: [r2(swgX), 0, r2(zc2)], params: only("switchgear", { feeders, aux: hasAux, gnd, voltage: V, busbarCurrent: busA }) });
      if (gnd) {
        const gtId = "GT" + sfx + (split ? "AB"[h] : "");
        equipment.push({ id: gtId, type: "grounding-transformer", at: [r2(swgX + 5.5), 0, r2(zc2 - swgLen / 2 - 5)], params: only("grounding-transformer", { voltage: V }) });
        connections.push({ from: `${hf.id}.gnd`, to: `${gtId}.hv` });
      }
      if (hasSvg) {
        equipment.push({ id: "SVG", type: "svg", at: [r2(swgX - 2), 0, r2(zc2 + swgLen0 / 2 + 6)], params: only("svg", { ratedMvar: s.svgMvar, voltage: V }) });
        connections.push({ from: "SVG.ac", to: `${hf.id}.f${feeders}` });
      }
      if (hasAux) {
        const a = auxSize(s, bat.count);
        equipment.push({ id: "AUX", type: "aux-transformer", at: [r2(swgX), 0, r2(zc2 - swgLen / 2 - 5)], params: only("aux-transformer", { ratedKVA: a.ratedKVA, loadKW: a.loadKW, hvVoltage: V }) });
        connections.push({ from: `${hf.id}.aux`, to: "AUX.hv" });
      }
      if (zc2 + swgLen0 / 2 > top) {
        top = zc2 + swgLen0 / 2;
        topSvg = hasSvg;
      }
    });
    const gridId = "GRID" + sfx;
    const zc = z0 + (rows - 1) * rowStep / 2;
    if (s.gridKV !== s.mvKV) {
      const mtId = "MT" + sfx;
      const mva = split ? 2 * Math.max(...halves.map((hf) => hf.mva)) : halves[0].mva;
      const hv = hvChain(s, equipment, connections, { mva, x0: swgX + 8, z: zc, mtId, gridId, sfx, split });
      halves.forEach((hf, h) => connections.push({ from: `${hf.id}.line`, to: split ? `${mtId}.lv${h + 1}` : `${mtId}.lv` }));
      secInfo.push({ mva: hv.mva });
    } else {
      equipment.push({ id: gridId, type: "grid", at: [r2(swgX + 11), 0, r2(zc)], params: gridParams(s) });
      connections.push({ from: `${halves[0].id}.line`, to: `${gridId}.line` });
      secInfo.push({ mva: 0 });
    }
    if (sec === 0) {
      const ez = top + (topSvg ? 11 : 6);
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
    mainSplit: splitUsed,
    mvKV: s.mvKV,
    gridKV: s.gridKV,
    mainTransformersMVA: secInfo.map((x) => x.mva).filter(Boolean),
    svgMvar: s.svgMvar,
    hvBay: s.hvBay,
    grounding: s.grounding,
    protection: s.protection,
    dcSystem: s.dcSystem
  };
  const description = `${nSk} power blocks, each with ${nC} battery containers (${fmtN(bat.eC, 2)} MWh ${s.chemistry}) and one MV power station (${per} \xD7 ${fmtN(pcsMW, 2)} MW PCS, transformer, MV switchgear), on ${nFeeders} ${s.mvKV} kV feeders` + (s.gridKV !== s.mvKV ? splitUsed ? `, ${nSec > 1 ? nSec + " split-winding main transformers" : "a split-winding main transformer"} ${s.mvKV}/${s.mvKV}/${s.gridKV} kV, each feeding two ${s.mvKV} kV busbar sections` : `, ${nSec > 1 ? nSec + " main transformers" : "a main transformer"} ${s.mvKV}/${s.gridKV} kV` : "") + (s.svgMvar ? `, a STATCOM of ${fmtN(s.svgMvar)} Mvar` : "") + extrasText(s) + `${s.ems ? ", the EMS" : ""} and a ${s.gridKV} kV grid connection${hvText(s)}.`;
  return { equipment, connections, summary, description };
}
function hvText(s) {
  if (!s.hvBay) return "";
  return s.hvSwitchgear === "gis" ? " through gas-insulated switchgear (GIS)" + (s.buildings ? " in a GIS hall" : "") : " through an HV switchyard bay";
}
function footprint(e) {
  const def = getEquipmentType(e.type);
  const p = resolveParams(def, e.params || {});
  const size = typeof def.size === "function" ? def.size(p) : def.size;
  const c = !def.center ? [0, size[1] / 2, 0] : typeof def.center === "function" ? def.center(p) : def.center;
  const a = (e.rot || 0) * Math.PI / 180;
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
function addBuildings(s, equipment) {
  const room = (id, label, members, margin, params) => {
    if (!members.length) return;
    const f = members.map(footprint);
    const x0 = Math.min(...f.map((q) => q[0])) - margin[0];
    const x1 = Math.max(...f.map((q) => q[1])) + margin[1];
    const z0 = Math.min(...f.map((q) => q[2])) - margin[2];
    const z1 = Math.max(...f.map((q) => q[3])) + margin[3];
    equipment.push({ id, type: "building", label, at: [r2((x0 + x1) / 2), 0, r2((z0 + z1) / 2)], params: only("building", { length: r2(x1 - x0), width: r2(z1 - z0), ...params }) });
  };
  for (const g of equipment.filter((e) => e.type === "gis")) {
    const def = getEquipmentType("gis");
    const p = resolveParams(def, g.params || {});
    const [x0, x1, z0, z1, h] = p.hall;
    const sfx = g.id.slice(3);
    equipment.push({ id: "GH" + sfx, type: "building", label: "GIS hall" + (sfx ? " " + sfx : ""), at: [r2(g.at[0] + (x0 + x1) / 2), 0, r2(g.at[2] + (z0 + z1) / 2)], params: only("building", { use: "gis-hall", length: r2(x1 - x0), width: r2(z1 - z0), height: h, faultKA: p.breakingKA }) });
  }
  for (const w of equipment.filter((e) => e.type === "switchgear")) {
    const sfx = w.id.slice(3);
    const v = w.params?.voltage ?? getEquipmentType("switchgear").params.voltage.default;
    room("SR" + sfx, `${fmtN(v / 1e3)} kV switch room${sfx ? " " + sfx : ""}`, [w], [2, 1, 1, 1], { use: "switch-room", height: 4.5, faultKA: 31.5 });
  }
  const sec = equipment.filter((e) => ["ems", "protection-panels", "dc-system"].includes(e.type));
  room("CR", "Control room", sec, [1.3, 1.3, 1.3, 1.3], { use: "control-room", height: 3.6, faultKA: 10 });
}
function extrasText(s) {
  const x = [];
  if (s.grounding === "resistor") x.push("a grounding transformer with a neutral resistor");
  if (s.grounding === "neutral") x.push(`a neutral grounding reactor at the main transformer's ${fmtN(s.mvKV)} kV star point`);
  if (s.protection) x.push("protection and metering panels");
  if (s.dcSystem) x.push("a station DC system");
  return x.length ? ", " + x.join(", ") : "";
}
function designString(s, notes) {
  if (s.mainSplit) notes.push('A split-winding main transformer needs power blocks with several MV feeders (architecture "mv-skid"): this small station keeps one MV winding.');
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
  const description = `${bat.count} battery containers (${fmtN(bat.eC, 2)} MWh ${s.chemistry})${combine ? ` on ${nPCS} DC combiners` : ""}, ${nPCS} PCS of ${fmtN(pcsMW, 2)} MW, ${nTx} step-up transformer${nTx > 1 ? "s" : ""} 0.69/${s.mvKV} kV, a ${s.mvKV} kV switchgear` + (s.gridKV !== s.mvKV ? `, a main transformer ${s.mvKV}/${s.gridKV} kV` : "") + (hasSvg ? `, a STATCOM of ${fmtN(s.svgMvar)} Mvar` : "") + `, the auxiliary supply` + extrasText(s) + `${s.ems ? ", the EMS" : ""} and a ${s.gridKV} kV grid connection${hvText(s)}.`;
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
  { id: "L1", group: "library", title: "Every equipment type is a type from the library", codes: ["unknown-type", "type-error"], explain: "Only registered types (see the catalog) may be placed. A type the library does not know has no 3D model, no ports and no electrical model." },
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
  { id: "P2", group: "path", title: "Every battery is connected to a PCS, and every PCS has a battery", codes: ["battery-unconnected", "no-battery"], explain: "A PCS without a battery (except a STATCOM) cannot store energy; a battery without a PCS cannot reach the AC side." },
  { id: "P3", group: "path", title: "Order on every power path: battery \u2192 (DC combiner) \u2192 PCS \u2192 transformer \u2192 switchgear \u2192 \u2026 \u2192 grid, DC only before the PCS", codes: [], explain: "Each battery has exactly one PCS on its way to the grid. Everything before the PCS is DC, everything after it is AC." },
  { id: "P4", group: "path", title: "Voltage changes only inside a transformer, and rises toward the grid", codes: [], explain: "A bus or a cable never changes the voltage. On the way from the PCS to the grid the voltage goes up (for example 0.69 kV \u2192 34.5 kV \u2192 138 kV)." },
  { id: "P5", group: "path", title: "A circuit breaker between every PCS (and STATCOM) and the grid", codes: [], explain: "Every converter can be switched off and protected: a switchgear panel or a switchyard bay breaker is on its way to the grid." },
  { id: "P6", group: "path", title: "Transformers are not overloaded by the PCS below them", codes: [], warnCodes: ["transformer-overload"], explain: "The rated power of the PCS fed through a transformer should not exceed its MVA rating." },
  { id: "P7", group: "path", title: "No closed loops (a loop needs a normally-open point)", codes: [], warnCodes: ["loop"], explain: "Storage stations are radial networks." },
  { id: "G1", group: "control", title: "One EMS with a data link to every PCS", codes: [], warnCodes: ["no-ems", "multi-ems", "not-controlled"], explain: "The EMS sends the set-points; a PCS without a link only follows the station set-point." },
  { id: "G2", group: "control", title: "The MV network is grounded (a neutral reactor at the main transformer, or a grounding transformer)", codes: [], explain: "The MV collection system needs a grounded neutral; the PCS cannot provide one. US practice: a grounded wye-wye main transformer with a buried delta tertiary (YNyn0d1) and a neutral grounding reactor at its MV star point (X0), sized to keep the system effectively grounded. When every MV winding is delta (for example a YNd1 main transformer and Dyn1 unit transformers), a grounding (zig-zag) transformer with a neutral resistor gives the system a neutral." }
]);
var LAYOUT_FIELDS = Object.freeze({
  top: ["$schema", "format", "name", "description", "vars", "defaults", "templates", "equipment", "connections", "control", "site", "generator"],
  equipment: ["id", "type", "use", "at", "rot", "label", "params", "vars", "tags", "repeat", "columns", "if"],
  connection: ["id", "from", "to", "label", "type", "spec", "via", "repeat", "if", "route"]
});
var short = (list, n2 = 8) => list.length > n2 ? [...list.slice(0, n2), `\u2026 and ${list.length - n2} more`] : list;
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
  let n2 = start;
  const seen = /* @__PURE__ */ new Set([n2]);
  while (topo.parent.has(n2)) {
    const c = topo.parent.get(n2);
    const other = c.from.inst === n2 ? c.to.inst : c.from.inst;
    if (seen.has(other)) break;
    conns.push(c);
    nodes.push(other);
    seen.add(other);
    n2 = other;
  }
  return { nodes, conns, reachesGrid: n2.role === "grid" };
}
var conversionIndex = (p) => p.conns.findIndex((c, k2) => k2 > 0 && p.conns[k2 - 1].kind === "dc" && c.kind === "ac");
var passThrough = (p, k2) => p.nodes[k2].role === "converter" && k2 > 0 && k2 < p.conns.length && p.conns[k2 - 1].kind === "ac" && p.conns[k2].kind === "ac";
function checkPath(p) {
  const p3 = [];
  const p4 = [];
  const name = p.nodes.map((n2) => n2.id).join(" \u2192 ");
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
  p.nodes.forEach((n2, k2) => {
    const t = passThrough(p, k2) ? `(MV switch of other ${n2.type})` : n2.type;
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
    if (!signatures.has(sig)) signatures.set(sig, { example: p.nodes.map((n2) => n2.id).join(" \u2192 "), count: 0 });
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
  if (checked && !p4.length) for (const [st, n2] of steps) results.get("P4").details.push(`${n2} path${n2 > 1 ? "s" : ""}: ${st}`);
  const noBreaker = [];
  for (const conv of eq.filter((e) => e.role === "converter")) {
    if (!topo.energized.has(conv)) continue;
    const p = pathToGrid(topo, conv);
    if (!p.reachesGrid) continue;
    const ok = p.conns.some((c) => c.from.inst.breakers.has(c.from.port) || c.to.inst.breakers.has(c.to.port));
    if (!ok) noBreaker.push(`${conv.id} (${conv.def.name}): no breaker on ${p.nodes.map((n2) => n2.id).join(" \u2192 ")}`);
  }
  for (const d of short(noBreaker)) hit("P5", "fail", d);
  if (!noBreaker.length) {
    const n2 = eq.filter((e) => e.role === "converter" && topo.energized.has(e)).length;
    if (n2) results.get("P5").details.push(`${n2} converter${n2 > 1 ? "s" : ""} switched by a breaker`);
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
    const ngr = main.filter((t) => t.electrical.mvNeutral && topo.energized.has(t));
    if (gts.length) results.get("G2").details.push(`Grounding transformer ${gts.map((g) => g.id).join(", ")} with ${gts.map((g) => `${g.params.faultCurrentA} A`).join(", ")} neutral resistor`);
    if (ngr.length) {
      results.get("G2").details.push(...ngr.map((t) => {
        const n2 = t.electrical.mvNeutral;
        const If = n2.If >= 1e3 ? `${(n2.If / 1e3).toFixed(1)} kA` : `${Math.round(n2.If)} A`;
        return `${t.id} (${t.params.vectorGroup}): MV neutral grounded through a ${n2.ohms.toFixed(2)} \u03A9 ${n2.kind}, ground fault ${If}, X0/X1 ${n2.x0x1.toFixed(1)}: ${n2.effective ? "effectively grounded" : "not effectively grounded, healthy phases up to " + n2.factor.toFixed(2) + " pu"}`;
      }));
    }
    if (!gts.length && !ngr.length && grounded.length) results.get("G2").details.push(`Grounded star point: ${grounded.map((t) => `${t.id} (${t.params.vectorGroup})`).join(", ")}`);
    else if (!gts.length && !ngr.length) hit("G2", "warn", `Every MV winding is delta (${main.map((t) => `${t.id} ${t.params.vectorGroup}`).join(", ")}) and there is no grounding transformer: a ground fault cannot be found or limited.`);
  }
  const conns = model.connections.filter((c) => c.valid);
  const note = (id, text) => {
    const r = results.get(id);
    if (r.status === "pass" && !r.details.length) r.details.push(text);
  };
  const kinds2 = { dc: 0, ac: 0, data: 0 };
  for (const c of conns) kinds2[c.kind] = (kinds2[c.kind] || 0) + 1;
  note("C1", `${conns.length} connections: ${kinds2.dc} DC, ${kinds2.ac} AC, ${kinds2.data} data`);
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
    this.f0 = HZ;
    this.f = HZ;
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
          this.f0 = el.frequency || HZ;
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
   * The equipment that grounds the MV system and the switchgear it feeds: a grounding
   * transformer on its switchgear panel, or a main transformer whose MV star point (X0)
   * is grounded through a neutral reactor or resistor (transformer param lvNeutral).
   * @returns {null|{gt: object, swg: object, current: number, where: string}}
   */
  neutralSource() {
    const eq = [...this.model.equipment.values()];
    const other = (inst, c) => c.from.inst === inst ? c.to.inst : c.from.inst;
    for (const g of eq) {
      if (g.type !== "grounding-transformer" || !g.state.energized) continue;
      const c = this.model.connections.find((x) => x.valid && x.kind !== "data" && (x.from.inst === g || x.to.inst === g));
      if (c) return { gt: g, swg: other(g, c), current: g.electrical.faultCurrentA || 400, where: "the neutral resistor" };
    }
    for (const t of eq) {
      const n2 = t.type === "transformer" && t.state.energized ? t.electrical.mvNeutral : null;
      if (!n2) continue;
      const c = (t.links.get("lv") || []).find((x) => x.valid);
      const swg = c ? other(t, c) : null;
      if (swg && swg.type === "switchgear") return { gt: t, swg, current: n2.If, where: `the neutral ${n2.kind} of ${t.id}` };
    }
    return null;
  }
  /**
   * Starts a single-phase ground fault on a MV feeder cable. Needs a grounded MV
   * neutral (see neutralSource): the fault current flows back through the neutral
   * resistor or reactor, the feeder relay (51N) sees it and trips the feeder
   * breaker after o.tripAfter real seconds (default 3, slowed down to watch).
   * Returns false when the MV system has no energised neutral to ground.
   */
  triggerEarthFault(o = {}) {
    const src = this.neutralSource();
    if (!src) return false;
    const { gt, swg } = src;
    const feeders = [...swg.ports.keys()].filter((k2) => /^f\d+$/.test(k2) && (swg.links.get(k2) || []).length && this.isBreakerClosed(swg.id, k2));
    const port = o.port && swg.ports.has(o.port) ? o.port : feeders[0];
    if (!port) return false;
    this.clearEarthFault();
    this.faultRecords = (this.faultRecords || 0) + 1;
    this.earthFault = { id: swg.id, port, gt: gt.id, phase: o.phase || "A", t: 0, start: nowMs(), tripAfter: o.tripAfter ?? 3, tripped: false, current: src.current, where: src.where };
    if (gt.type === "grounding-transformer") gt.state.status = "fault";
    return true;
  }
  /** Ends a ground fault and closes the feeder breaker it tripped. */
  clearEarthFault() {
    const ef = this.earthFault;
    if (ef && ef.tripped) this.setBreaker(ef.id, ef.port, true);
    if (ef) {
      const gt = this.model.get(ef.gt);
      if (gt && gt.type === "grounding-transformer") gt.state.status = "ok";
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
      if (gt && gt.type === "grounding-transformer") gt.state.status = "ok";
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
    const n2 = el.cellsSeries || 416;
    const Voc = n2 * (el.ocv ? el.ocv(st.soc) : cellOCV(st.soc, el.chemistry));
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
      const n2 = order[k2];
      const st = n2.state;
      st.ports = {};
      if (!st.energized) {
        up2.set(n2, { P: 0, Q: 0, V: 0 });
        continue;
      }
      let P = 0;
      let Q = 0;
      let Pdc = 0;
      let vdc = 0;
      let wdc = 0;
      for (const c of children.get(n2)) {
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
      const el = n2.electrical;
      switch (n2.role) {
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
          let cu = (S / Sn) ** 2;
          let qx = (el.uk ?? 0.07) * S * S / Sn;
          let halves = null;
          if (el.split) {
            halves = ["lv1", "lv2"].map((k3) => {
              const f = st.ports[k3];
              const s = f ? Math.hypot(f.P, f.Q) : 0;
              return { S: s, loading: s / (Sn / 2) };
            });
            cu = 0.5 * (S / Sn) ** 2 + 0.25 * (halves[0].loading ** 2 + halves[1].loading ** 2);
            qx = (el.split.x1 * S * S + el.split.x2 * (halves[0].S ** 2 + halves[1].S ** 2)) / Sn;
          }
          const loss = ((el.noLoadKW ?? 76e-5 * Sn * 1e3) + (el.loadLossKW ?? 75e-4 * Sn * 1e3) * cu) / 1e3;
          Pu = P - loss;
          Qu = Q - ((el.i0 ?? 5e-3) * Sn + qx);
          const loading = Math.max(S / Sn, ...halves ? halves.map((h) => h.loading) : []);
          Object.assign(st, { P: Pu, Q: Qu, S: Math.hypot(Pu, Qu), loss: loss * 1e3, loading, halves });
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
      up2.set(n2, { P: Pu, Q: Qu, V });
      const pc = parent.get(n2);
      if (pc) {
        const f = pc.flow;
        const childIsFrom = pc.from.inst === n2;
        const portHere = childIsFrom ? pc.from.port : pc.to.port;
        const v = pc.kind === "dc" ? V || pc.voltage : n2.ports.get(portHere).voltage;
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
    const gv = grids[0]?.electrical.voltage || 34500;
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
      if (e.role === "transformer" && e.state.loading > 1) {
        const h = e.state.halves ? e.state.halves.findIndex((x) => x.loading >= e.state.loading - 1e-9) : -1;
        alarms.push({ level: "alarm", ids: [e.id], message: `${e.id} overloaded: ${Math.round(e.state.loading * 100)} %${h >= 0 ? ` (LV half ${h + 1})` : ""}` });
      }
      if (e.role === "storage" && e.state.energized) {
        if (e.state.soc <= (e.electrical.socMin ?? 0.05) + 2e-3) alarms.push({ level: "note", ids: [e.id], message: `${e.id} is empty (SOC at the lower limit)` });
        if (e.state.soc >= (e.electrical.socMax ?? 0.95) - 2e-3) alarms.push({ level: "note", ids: [e.id], message: `${e.id} is full (SOC at the upper limit)` });
      }
    }
    const ef = this.earthFault;
    if (ef) alarms.push({ level: "alarm", ids: [ef.id, ef.gt], message: ef.tripped ? `Ground fault on ${ef.id}.${ef.port} cleared: the feeder breaker tripped` : `Ground fault on ${ef.id}.${ef.port}: ${Math.round(ef.current)} A in ${ef.where || "the neutral resistor"}` });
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
function noiseTex(n2, rgb, amp) {
  const c = canvas(n2, n2);
  const g = c.getContext("2d");
  const d = g.createImageData(n2, n2);
  let seed = 12345;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < n2 * n2; i++) {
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
  // phase tags in the common US code: A brown, B orange, C yellow
  phaseA: () => ({ color: 8014372, roughness: 0.45, metalness: 0.05 }),
  phaseB: () => ({ color: 15759898, roughness: 0.45, metalness: 0.05 }),
  phaseC: () => ({ color: 15254042, roughness: 0.45, metalness: 0.05 }),
  silica: () => ({ color: 15237418, roughness: 0.8, metalness: 0 }),
  rubber: () => ({ color: 1382170, roughness: 0.9, metalness: 0 }),
  aluminium: (L) => ({ color: 13159888, roughness: 0.35, metalness: 0.8, normalMap: L.normal("brush") }),
  dial: () => ({ color: 15921902, roughness: 0.4, metalness: 0.05 }),
  // gas-insulated switchgear: cast aluminum enclosures, cast-resin spacers (barrier insulators)
  gisEnclosure: (L) => ({ color: 12042694, roughness: 0.38, metalness: 0.6, normalMap: L.normal("paint") }),
  gisFlange: () => ({ color: 9345439, roughness: 0.35, metalness: 0.7 }),
  resin: () => ({ color: 14205838, roughness: 0.45, metalness: 0.05 }),
  resinGreen: () => ({ color: 6270570, roughness: 0.45, metalness: 0.05 }),
  // see-through shell of a sub-device: shows the conductor and the contacts inside the enclosure
  gisGhost: () => ({ color: 13229030, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.22, depthWrite: false, side: THREE2.DoubleSide }),
  // transparent buildings around indoor equipment
  glassWall: () => ({ color: 12575733, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.13, depthWrite: false, side: THREE2.DoubleSide }),
  glassRoof: () => ({ color: 14085367, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.08, depthWrite: false, side: THREE2.DoubleSide }),
  steelFrame: () => ({ color: 7306630, roughness: 0.45, metalness: 0.6 }),
  epoxyFloor: () => ({ color: 9411222, roughness: 0.7, metalness: 0.05 })
};
var MaterialLibrary = class {
  constructor() {
    this.cache = /* @__PURE__ */ new Map();
    this.textures = /* @__PURE__ */ new Map();
  }
  /** Procedural color texture by name. */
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
   * color number. Unknown names fall back to a gray material.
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
  seg(n2) {
    if (this.level === "high") return n2;
    if (this.level === "medium") return Math.max(8, Math.round(n2 * 0.6));
    return Math.max(6, Math.round(n2 * 0.35));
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
  bushing(h, rb, rs, n2, mat, x, y, z, o = {}) {
    if (this.level === "low") return this.cyl(rs * 0.8, rs * 0.9, h, mat, x, y + h / 2, z, { ...o, seg: 8 });
    const pts = [[1e-3, 0], [rb * 1.8, 0], [rb * 1.8, 0.04], [rb, 0.04]];
    const nn = this.level === "high" ? n2 : Math.max(2, Math.ceil(n2 / 2));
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
    const curve2 = new THREE3.CatmullRomCurve3(points.map((p) => new THREE3.Vector3(...p)), false, "catmullrom", o.tension ?? 0.1);
    return this.mesh(new THREE3.TubeGeometry(curve2, o.segments || Math.max(8, points.length * 8), r, this.seg(o.seg || 8)), mat, 0, 0, 0, o);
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
  row(n2, w, h, d, mat, x, y, z, step, o = {}) {
    const geo = new THREE3.BoxGeometry(w, h, d);
    const ms = [];
    for (let i = 0; i < n2; i++) ms.push(new THREE3.Matrix4().makeTranslation(x + step[0] * i, y + step[1] * i, z + step[2] * i));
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
    const n2 = g.attributes.position.count;
    const idx = n2 > 65535 ? new Uint32Array(n2) : new Uint16Array(n2);
    for (let i = 0; i < n2; i++) idx[i] = i;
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
    const geometry2 = b.geos.length === 1 ? b.geos[0] : mergeGeometries(b.geos, false);
    for (const g of b.geos) if (g !== geometry2) g.dispose();
    geometry2.computeBoundingSphere();
    out.push({ geometry: geometry2, material: b.material, castShadow: b.castShadow, triangles: geometry2.index.count / 3 });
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
    const n2 = insts.length;
    for (const l of LEVELS) {
      this.levels[l] = baked[l].map((p) => {
        const m = new THREE5.InstancedMesh(p.geometry, p.material, n2);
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
    this.current = new Int8Array(n2).fill(-1);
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
  for (const n2 of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(n2)) g.deleteAttribute(n2);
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
      const n2 = Math.max(2, Math.floor(t.length / spacing));
      want += n2;
      work.push({ t, n: n2, load, dir, isData, d });
    }
    const k2 = want > this.budget ? this.budget / want : 1;
    for (const w of work) {
      const { t, load, dir, isData } = w;
      const n2 = Math.max(1, Math.floor(w.n * k2));
      const speed = (isData ? 2.2 : 0.8 + 3.2 * Math.min(1, load)) * this.speedScale;
      t.phase = (t.phase + dir * speed * dt / Math.max(1, t.length)) % 1;
      if (t.phase < 0) t.phase += 1;
      const cls = isData ? "data" : t.conn.vclass;
      const mesh = this.meshes[cls];
      const size = (isData ? 0.06 : cls === "mv" || cls === "hv" ? 0.13 : 0.11) * (1 + Math.min(1, w.d / 120) * 0.8);
      this._s.setScalar(size);
      for (let i = 0; i < n2; i++) {
        if (counts[cls] >= mesh.instanceMatrix.count) break;
        const u = (i / n2 + t.phase) % 1;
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
    let n2 = 0;
    for (const c of cand) {
      const it = c.it;
      if (!c.pri && n2 >= this.max) {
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
      n2++;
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
      const n2 = Math.max(1, Math.round(L / 3));
      for (let i = 0; i < n2; i++) posts.push(new THREE9.Matrix4().makeTranslation(a[0] + (c[0] - a[0]) * i / n2, h / 2, a[1] + (c[1] - a[1]) * i / n2));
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
function partRef(id, partId, index2 = null) {
  return `${id}:${partId}${index2 != null ? "#" + (index2 + 1) : ""}`;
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
  marksOf(id, partId, index2 = 0) {
    const e = this.station.model.get(id);
    const part = e?.part(partId);
    if (!part || !part.build) return [];
    const level = part.copies.length > 8 ? "medium" : "high";
    return this._baked(e, part, Math.min(index2 || 0, part.copies.length - 1), level).marks || [];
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
    const shell2 = this._shell(e);
    const shellGhost = new THREE10.Group();
    for (const x of shell2.baked) {
      const m = new THREE10.Mesh(x.geometry, this.ghostMaterial);
      m.renderOrder = 2;
      shellGhost.add(m);
    }
    for (const g of shell2.edges) {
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
  boundsOfPart(id, partId, index2 = null, final = true) {
    return this.boundsOf(id, final, (it) => it.part.id === partId && (index2 == null || it.i === index2));
  }
  /** Front direction (world) of a part copy. */
  frontOf(id, partId, index2 = 0) {
    const e = this.station.model.get(id);
    const part = e?.part(partId);
    if (!part) return null;
    const c = part.copies[index2 || 0] || part.copies[0];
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
    let around = null;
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
      if (id && this.model.get(id)?.def.enclosure) {
        around || (around = id);
        continue;
      }
      if (id) return { kind: "equipment", id };
    }
    return around ? { kind: "equipment", id: around } : null;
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
    const { equipment: e, part, index: index2 } = r;
    let live = [];
    if (part.live) {
      const idx = index2 ?? 0;
      try {
        live = part.live(e.state || { ports: {} }, e.params, e, this, idx) || [];
      } catch (err) {
        live = [["Live values", "not available"]];
      }
    }
    let specs = [];
    if (part.specs) {
      try {
        specs = part.specs(e.params, index2 ?? 0) || [];
      } catch (err) {
        specs = [];
      }
    }
    const copy = part.copies[index2 ?? 0];
    const brk = copy?.breaker;
    return {
      ref: r.ref,
      id: part.id,
      equipment: e.id,
      equipmentTitle: e.label || e.id,
      type: e.type,
      title: index2 != null || part.copies.length === 1 ? copyTitle(part, copy) : part.name,
      name: part.name,
      group: part.group,
      description: part.description,
      count: part.copies.length,
      index: index2,
      path: part.path,
      breaker: brk ? { port: brk, state: this.sim.isBreakerClosed(e.id, brk) ? "closed" : "open" } : null,
      status: this.statusOf(e),
      live,
      specs,
      marks: this.parts.marksOf(e.id, part.id, index2 ?? 0).map((m) => m.text),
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

// src/diagrams/index.js
var diagrams_exports = {};
__export(diagrams_exports, {
  COMMON_FIELDS: () => COMMON_FIELDS,
  DIAGRAM_ACTIONS: () => DIAGRAM_ACTIONS,
  DIAGRAM_CSS: () => DIAGRAM_CSS,
  DIAGRAM_KIT_JS: () => DIAGRAM_KIT_JS,
  DIAGRAM_PAGE_FORMAT: () => DIAGRAM_PAGE_FORMAT,
  DIAGRAM_PAGE_JS: () => DIAGRAM_PAGE_JS,
  DIAGRAM_PAGE_SCHEMA: () => DIAGRAM_PAGE_SCHEMA,
  EXAMPLE_PAGE: () => EXAMPLE_PAGE,
  K: () => K,
  MAIN_NAMES: () => MAIN_NAMES,
  USE_FIELDS: () => USE_FIELDS,
  barsDiagram: () => barsDiagram,
  blockDiagram: () => blockDiagram,
  chartDiagram: () => chartDiagram,
  checkDeckDiagrams: () => checkDeckDiagrams,
  checkDiagram: () => checkDiagram,
  checkDiagramFields: () => checkDiagramFields,
  checkDiagramList: () => checkDiagramList,
  checkDiagramPage: () => checkDiagramPage,
  checkPageLinks: () => checkPageLinks,
  checkUseFields: () => checkUseFields,
  curveDiagram: () => curveDiagram,
  deckDiagrams: () => deckDiagrams,
  defineDiagram: () => defineDiagram,
  defineTopicDiagram: () => defineTopicDiagram,
  diagramCatalog: () => diagramCatalog,
  diagramKit: () => diagramKit,
  diagramOfBlock: () => diagramOfBlock,
  diagramPage: () => diagramPage,
  diagramSchema: () => diagramSchema,
  diagramTriggers: () => diagramTriggers,
  diagramsMarkdown: () => diagramsMarkdown,
  elementsOf: () => elementsOf,
  getDiagram: () => getDiagram,
  impliedAction: () => impliedAction,
  isReadyDiagram: () => isReadyDiagram,
  listDiagrams: () => listDiagrams,
  listReadyDiagrams: () => listReadyDiagrams,
  nadirDiagram: () => nadirDiagram,
  pageDiagrams: () => pageDiagrams,
  phasorDiagram: () => phasorDiagram,
  pqDiagram: () => pqDiagram,
  readDiagramPage: () => readDiagramPage,
  readyDiagramIds: () => readyDiagramIds,
  readyDiagramsMarkdown: () => readyDiagramsMarkdown,
  readyDiagramsPage: () => readyDiagramsPage,
  resolveStationDiagram: () => resolveStationDiagram,
  resolveUse: () => resolveUse,
  singleLineDiagram: () => singleLineDiagram,
  stationBreakers: () => stationBreakers,
  stationRatings: () => stationRatings,
  stationSingleLine: () => stationSingleLine,
  trendDiagram: () => trendDiagram,
  useName: () => useName,
  waveDiagram: () => waveDiagram
});

// src/diagrams/kit.js
function diagramKit() {
  "use strict";
  const M = Math;
  const SQ32 = M.sqrt(3);
  const FUNCS2 = {
    sqrt: M.sqrt,
    cbrt: M.cbrt,
    exp: M.exp,
    log: M.log,
    ln: M.log,
    log10: M.log10,
    log2: M.log2,
    pow: M.pow,
    min: M.min,
    max: M.max,
    abs: M.abs,
    sign: M.sign,
    round: M.round,
    floor: M.floor,
    ceil: M.ceil,
    trunc: M.trunc,
    sin: M.sin,
    cos: M.cos,
    tan: M.tan,
    asin: M.asin,
    acos: M.acos,
    atan: M.atan,
    atan2: M.atan2,
    sinh: M.sinh,
    cosh: M.cosh,
    tanh: M.tanh,
    hypot: M.hypot,
    clamp: (v, a, b) => M.min(b, M.max(a, v)),
    rad: (d) => d * M.PI / 180,
    deg: (r) => r * 180 / M.PI,
    sind: (d) => M.sin(d * M.PI / 180),
    cosd: (d) => M.cos(d * M.PI / 180)
  };
  const CONSTS = { PI: M.PI, E: M.E, SQRT2: M.SQRT2, SQRT3: SQ32, Infinity: Infinity, true: true, false: false };
  const NAMES = ["t", "x", "s"];
  const own = (o, k2) => Object.prototype.hasOwnProperty.call(o, k2);
  function tokens(src) {
    const out = [];
    const re = /\s+|((?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")|(===|!==|\*\*|<=|>=|==|!=|&&|\|\||[-+*/%<>!?:()[\],.])/y;
    let i = 0;
    while (i < src.length) {
      re.lastIndex = i;
      const m = re.exec(src);
      if (!m) throw new Error(`"${src[i]}" is not allowed in a formula`);
      if (m[1] != null) out.push({ k: "num", v: parseFloat(m[1]) });
      else if (m[2] != null) out.push({ k: "id", v: m[2] });
      else if (m[3] != null) out.push({ k: "str", v: m[3].slice(1, -1).replace(/\\(.)/g, "$1") });
      else if (m[4] != null) out.push({ k: "op", v: m[4] });
      i = re.lastIndex;
    }
    return out;
  }
  const cache = /* @__PURE__ */ new Map();
  function compile(src) {
    if (typeof src === "number") return () => src;
    if (typeof src === "boolean") return () => src;
    if (typeof src !== "string" || !src.trim()) throw new Error("empty formula");
    if (cache.has(src)) return cache.get(src);
    const tk = tokens(src);
    let p = 0;
    const fail = (msg) => new Error(`${msg} (in "${src.length > 80 ? src.slice(0, 77) + "\u2026" : src}")`);
    const isOp = (v) => p < tk.length && tk[p].k === "op" && tk[p].v === v;
    const eat = (v) => {
      if (!isOp(v)) throw fail(`"${v}" expected`);
      p++;
    };
    const BIN = {
      "+": (a, b) => a + b,
      "-": (a, b) => a - b,
      "*": (a, b) => a * b,
      "/": (a, b) => a / b,
      "%": (a, b) => a % b,
      "<": (a, b) => a < b,
      "<=": (a, b) => a <= b,
      ">": (a, b) => a > b,
      ">=": (a, b) => a >= b,
      "==": (a, b) => a === b,
      "===": (a, b) => a === b,
      "!=": (a, b) => a !== b,
      "!==": (a, b) => a !== b
    };
    const level = (next, ops) => () => {
      let l = next();
      while (p < tk.length && tk[p].k === "op" && ops.includes(tk[p].v)) {
        const f2 = BIN[tk[p].v];
        p++;
        const r = next();
        const L = l;
        l = (t, x, s) => f2(L(t, x, s), r(t, x, s));
      }
      return l;
    };
    function expr() {
      const c = or();
      if (!isOp("?")) return c;
      p++;
      const a = expr();
      eat(":");
      const b = expr();
      return (t, x, s) => c(t, x, s) ? a(t, x, s) : b(t, x, s);
    }
    function or() {
      let l = and();
      while (isOp("||")) {
        p++;
        const r = and();
        const L = l;
        l = (t, x, s) => L(t, x, s) || r(t, x, s);
      }
      return l;
    }
    function and() {
      let l = cmp();
      while (isOp("&&")) {
        p++;
        const r = cmp();
        const L = l;
        l = (t, x, s) => L(t, x, s) && r(t, x, s);
      }
      return l;
    }
    const cmp = level(() => add2(), ["<", "<=", ">", ">=", "==", "===", "!=", "!=="]);
    const add2 = level(() => mul(), ["+", "-"]);
    const mul = level(() => unary(), ["*", "/", "%"]);
    function unary() {
      if (isOp("-")) {
        p++;
        const a = unary();
        return (t, x, s) => -a(t, x, s);
      }
      if (isOp("+")) {
        p++;
        const a = unary();
        return (t, x, s) => +a(t, x, s);
      }
      if (isOp("!")) {
        p++;
        const a = unary();
        return (t, x, s) => !a(t, x, s);
      }
      return pow();
    }
    function pow() {
      const b = post();
      if (!isOp("**")) return b;
      p++;
      const e = unary();
      return (t, x, s) => b(t, x, s) ** e(t, x, s);
    }
    function post() {
      let v = prim();
      for (; ; ) {
        if (isOp("[")) {
          p++;
          const k2 = expr();
          eat("]");
          const V = v;
          v = (t, x, s) => {
            const a = V(t, x, s);
            const i = k2(t, x, s);
            if (Array.isArray(a) || typeof a === "string") return Number.isInteger(i) ? a[i] : void 0;
            return a && typeof a === "object" && typeof i === "string" && own(a, i) ? a[i] : void 0;
          };
        } else if (isOp(".")) {
          p++;
          const id = tk[p];
          if (!id || id.k !== "id") throw fail('a name is expected after "."');
          p++;
          const V = v;
          const name = id.v;
          if (name === "length") v = (t, x, s) => {
            const a = V(t, x, s);
            return Array.isArray(a) || typeof a === "string" ? a.length : void 0;
          };
          else if (V._series) v = (t, x, s) => {
            const a = V(t, x, s);
            return a && own(a, name) ? a[name] : void 0;
          };
          else throw fail(`".${name}" can only follow s (a data series: s.price) or end in .length`);
        } else if (isOp("(")) throw fail("only the listed functions can be called");
        else return v;
      }
    }
    function prim() {
      const k2 = tk[p];
      if (!k2) throw fail("the formula ends too early");
      if (k2.k === "num" || k2.k === "str") {
        p++;
        const val = k2.v;
        return () => val;
      }
      if (k2.k === "op" && k2.v === "(") {
        p++;
        const e = expr();
        eat(")");
        return e;
      }
      if (k2.k === "op" && k2.v === "[") {
        p++;
        const items = [];
        if (!isOp("]")) for (; ; ) {
          items.push(expr());
          if (isOp(",")) {
            p++;
            continue;
          }
          break;
        }
        eat("]");
        return (t, x, s) => items.map((f2) => f2(t, x, s));
      }
      if (k2.k === "id") {
        p++;
        if (isOp("(")) {
          if (!own(FUNCS2, k2.v)) throw fail(`"${k2.v}" is not a function of the formula language (${Object.keys(FUNCS2).join(", ")})`);
          const f2 = FUNCS2[k2.v];
          p++;
          const args = [];
          if (!isOp(")")) for (; ; ) {
            args.push(expr());
            if (isOp(",")) {
              p++;
              continue;
            }
            break;
          }
          eat(")");
          const [a0, a1, a2] = args;
          if (args.length === 1) return (t, x, s) => f2(a0(t, x, s));
          if (args.length === 2) return (t, x, s) => f2(a0(t, x, s), a1(t, x, s));
          if (args.length === 3) return (t, x, s) => f2(a0(t, x, s), a1(t, x, s), a2(t, x, s));
          return (t, x, s) => f2(...args.map((a) => a(t, x, s)));
        }
        if (k2.v === "t") return (t) => t;
        if (k2.v === "x") return (t, x) => x;
        if (k2.v === "s") {
          const g = (t, x, s) => s || {};
          g._series = true;
          return g;
        }
        if (own(CONSTS, k2.v)) {
          const val = CONSTS[k2.v];
          return () => val;
        }
        throw fail(`unknown name "${k2.v}" (names: ${NAMES.join(", ")}, ${Object.keys(CONSTS).join(", ")}; functions: ${Object.keys(FUNCS2).join(", ")})`);
      }
      throw fail(`"${k2.v}" is not expected here`);
    }
    const f = expr();
    if (p < tk.length) throw fail(`"${tk[p].v}" is not expected here`);
    if (cache.size > 4e3) cache.clear();
    cache.set(src, f);
    return f;
  }
  const evaluate2 = (src, t = 0, x = 0, s = null) => compile(src)(t, x, s);
  const fn = compile;
  const COLORS = ["lv", "mv", "hv", "dc", "data", "dis", "chg", "bad", "ok", "mute", "ink", "acc"];
  const ORDER = ["lv", "dc", "mv", "data", "hv"];
  const nf = (v, d = 1) => typeof v === "string" ? v : typeof v === "boolean" ? v ? "yes" : "no" : !Number.isFinite(v) ? "\u2013" : (M.abs(v) < 0.5 * M.pow(10, -d) ? 0 : Number(v)).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const esc2 = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const C = (c) => !c ? "var(--lv)" : c[0] === "#" ? c : `var(--${c})`;
  const f1 = (v) => Number.isFinite(v) ? v.toFixed(1) : "0";
  const nice = (r) => {
    const e = M.pow(10, M.floor(M.log10(r)));
    const f = r / e;
    return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * e;
  };
  const tickLabel = (v) => {
    const a = M.abs(v);
    if (a === 0) return "0";
    if (a >= 1e4) return nf(v, 0);
    if (a >= 1) return String(+v.toFixed(2));
    return String(+v.toPrecision(2));
  };
  function tickTexts(vals) {
    let out = vals.map(tickLabel);
    for (let d = 1; d <= 6 && new Set(out).size < out.length; d++) out = vals.map((v) => v === 0 ? "0" : String(+v.toFixed(d)));
    return out;
  }
  function ticks(a, b, log, n2) {
    const out = [];
    if (log) {
      for (let e = M.floor(M.log10(a)); e <= M.ceil(M.log10(b)); e++) {
        for (const m of [1, 2, 5]) {
          const v = m * M.pow(10, e);
          if (v >= a * 0.999 && v <= b * 1.001) out.push(v);
        }
      }
      return out.length > 9 ? out.filter((v) => /^1/.test(v.toExponential())) : out;
    }
    if (!(b > a)) return [a];
    const step = nice((b - a) / n2);
    for (let v = M.ceil(a / step) * step; v <= b + step * 1e-9; v += step) out.push(+v.toPrecision(12));
    return out;
  }
  function scale2(a, b, r0, r1, log) {
    if (log) {
      const la = M.log10(a);
      const lb = M.log10(b);
      return (v) => r0 + (M.log10(M.max(v, a * 1e-3)) - la) / (lb - la) * (r1 - r0);
    }
    return (v) => r0 + (v - a) / (b - a || 1) * (r1 - r0);
  }
  const samples = (a, b, log, n2) => Array.from({ length: n2 + 1 }, (_, i) => log ? a * M.pow(b / a, i / n2) : a + (b - a) * i / n2);
  function sliderOf(d) {
    if (!d || !d.x || typeof d.x !== "object") {
      if (d && d.kind === "chart" && d.x === true) return { label: "Point", min: 0, max: M.max(1, chartLength(d) - 1), step: 1, value: 0, d: 0, index: true };
      return null;
    }
    if (d.kind === "chart") {
      const n2 = chartLength(d);
      return { label: "Point", ...d.x, min: 0, max: M.max(1, n2 - 1), step: 1, value: M.min(n2 - 1, M.max(0, M.round(d.x.value ?? 0))), d: 0, index: true };
    }
    return d.x;
  }
  const sliderValues = (s) => s ? samples(s.min, s.max, s.log, 6) : [0];
  let mctx;
  const tw = (str, px = 14, wt = 400) => {
    if (mctx === void 0) {
      try {
        mctx = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
      } catch (e) {
        mctx = null;
      }
    }
    if (!mctx) return String(str).length * px * (wt >= 600 ? 0.56 : 0.52);
    mctx.font = `${wt} ${px}px Barlow,"Segoe UI",system-ui,sans-serif`;
    return mctx.measureText(String(str)).width;
  };
  const text = (x, y, s, o = {}) => `<text x="${f1(x)}" y="${f1(y)}"${o.anchor ? ` text-anchor="${o.anchor}"` : ""} class="${o.cls || "tl"}"${o.color ? ` style="fill:${C(o.color)}"` : ""}>${esc2(s)}</text>`;
  const keyLabel = (x, y, s, color, o = {}) => {
    const w = tw(s, 14, 700);
    const x0 = o.anchor === "end" ? x - w - 20 : x;
    return `<line x1="${f1(x0)}" x2="${f1(x0 + 14)}" y1="${f1(y - 5)}" y2="${f1(y - 5)}" class="key" style="stroke:${C(color)}"${o.dash ? ' stroke-dasharray="4 3"' : ""}/>` + text(x0 + 18, y, s, { cls: "tlab" });
  };
  const hit = (env, el, inner, label, extra = "") => {
    const key = env && env.key ? env.key(el) : null;
    if (key == null && !extra) return inner;
    return `<g class="hit${extra ? " " + extra : ""}"${key != null ? ` data-pgl-do="${esc2(key)}"` : ""} role="button" tabindex="0" aria-label="${esc2(label || "")}">${inner}</g>`;
  };
  const markOf = (st, el, k2) => !!(st.mark != null && el && (el.id != null && String(el.id) === String(st.mark) || String(k2) === String(st.mark)));
  const anyMark = (st, list) => st.mark != null && (list || []).some((el, k2) => markOf(st, el, k2));
  const num = (v) => typeof v === "number" ? v : Number(v);
  const memos = /* @__PURE__ */ new WeakMap();
  const memo = (d) => {
    let m = memos.get(d);
    if (!m) memos.set(d, m = {});
    return m;
  };
  function yRange(d, ax) {
    const c = memo(d);
    if (c.yr) return c.yr;
    const ys = [];
    for (const x of sliderValues(sliderOf(d))) {
      for (const l of d.lines || []) for (const t of samples(ax.min, ax.max, ax.log, 40)) ys.push(fn(l.f)(t, x));
    }
    for (const m of d.hmarks || []) ys.push(m.v);
    const ok = ys.filter((v) => Number.isFinite(v) && (!d.y.log || v > 0));
    if (!ok.length) ok.push(0, 1);
    let lo = d.y.min ?? M.min(0, ...ok);
    let hi = d.y.max ?? M.max(...ok) * (d.y.log ? 2 : 1.08);
    if (d.y.log) lo = d.y.min ?? M.max(M.min(...ok), hi / 1e4);
    if (!(hi > lo)) hi = lo + 1;
    c.yr = [lo, hi];
    return c.yr;
  }
  function axes(P, W, H, sx, sy, xr, yr, xl, yl, yLog, xLog) {
    let s = "";
    const yt = ticks(yr[0], yr[1], yLog, M.max(3, M.round(H / 60)));
    const yl0 = tickTexts(yt);
    yt.forEach((v, i) => {
      const y = sy(v);
      s += `<line x1="${P.l}" x2="${W - P.r}" y1="${f1(y)}" y2="${f1(y)}" class="grid"/>` + text(P.l - 6, y + 4, yl0[i], { anchor: "end" });
    });
    const xt = ticks(xr[0], xr[1], xLog, M.max(3, M.round(W / 90)));
    const xl0 = tickTexts(xt);
    xt.forEach((v, i) => {
      const xx = sx(v);
      s += `<line x1="${f1(xx)}" x2="${f1(xx)}" y1="${P.t}" y2="${H - P.b}" class="grid"/>` + text(xx, H - P.b + 16, xl0[i], { anchor: "middle" });
    });
    s += text((P.l + W - P.r) / 2, H - 4, xl, { anchor: "middle", cls: "ta" });
    s += `<text transform="translate(12 ${f1((P.t + H - P.b) / 2)}) rotate(-90)" text-anchor="middle" class="ta">${esc2(yl)}</text>`;
    return s;
  }
  const axisLabel = (a) => a ? a.label + (a.unit ? ` (${a.unit})` : "") : "";
  function curve2(d, st, W, H, env) {
    const x = st.x;
    const ax = d.axis || d.x;
    const P = { l: 52, r: 12, t: 12, b: 38 };
    const [y0, y1] = yRange(d, ax);
    const sx = scale2(ax.min, ax.max, P.l, W - P.r, ax.log);
    const sy = scale2(y0, y1, H - P.b, P.t, d.y.log);
    let s = "";
    for (const z of d.zones || []) {
      const ya = sy(M.min(y1, z.y1 ?? y1));
      const yb = sy(M.max(y0, z.y0 ?? y0));
      s += `<rect x="${P.l}" y="${f1(ya)}" width="${W - P.l - P.r}" height="${f1(M.max(0, yb - ya))}" style="fill:${C(z.color || "bad")}" opacity=".1"/>`;
      if (z.label) s += text(W - P.r - 4, ya + 13, z.label, { anchor: "end", cls: "tz" });
    }
    s += axes(P, W, H, sx, sy, [ax.min, ax.max], [y0, y1], axisLabel(ax), axisLabel(d.y), d.y.log, ax.log);
    for (const m of d.hmarks || []) {
      if (m.v < y0 || m.v > y1) continue;
      const y = sy(m.v);
      s += `<line x1="${P.l}" x2="${W - P.r}" y1="${f1(y)}" y2="${f1(y)}" class="lim" style="stroke:${C(m.color || "bad")}"/>` + text(W - P.r - 4, y - 5, m.label, { anchor: "end", cls: "tm" });
    }
    for (const m of d.vmarks || []) {
      const v = fn(m.v)(0, x);
      if (!(v >= ax.min && v <= ax.max)) continue;
      const xx = sx(v);
      s += `<line x1="${f1(xx)}" x2="${f1(xx)}" y1="${P.t}" y2="${H - P.b}" class="lim" style="stroke:${C(m.color || "mute")}"/>` + text(xx + 4, P.t + 12, m.label, { cls: "tm", anchor: xx > W * 0.7 ? "end" : "start" });
    }
    const ts = samples(ax.min, ax.max, ax.log, M.min(400, M.max(120, M.round(W / 2))));
    const marked = anyMark(st, d.lines);
    (d.lines || []).forEach((l, k2) => {
      const f = fn(l.f);
      const color = l.color || ORDER[k2 % 5];
      let path = "";
      let pen = false;
      let last = null;
      for (const t of ts) {
        const v = f(t, x);
        if (!Number.isFinite(v) || d.y.log && (v < y0 / 1.2 || v > y1 * 1.2)) {
          pen = false;
          continue;
        }
        const yy = M.max(P.t - 2, M.min(H - P.b + 2, sy(v)));
        path += (pen ? "L" : "M") + f1(sx(t)) + " " + f1(yy);
        pen = true;
        last = [sx(t), yy];
      }
      const on2 = markOf(st, l, k2);
      let g = `<path d="${path}" class="ln${l.dash ? " dash" : ""}${on2 ? " on" : marked ? " dim" : ""}" style="stroke:${C(color)}"/>`;
      if (env && env.key && env.key(l) != null) g += `<path d="${path}" class="hitline"/>`;
      if (l.label) {
        const t = l.at != null ? l.at : ax.log ? ax.min * M.pow(ax.max / ax.min, 0.62 + 0.08 * k2) : ax.min + (ax.max - ax.min) * (0.62 + 0.08 * k2);
        const v = f(t, x);
        if (Number.isFinite(v) && v >= y0 && v <= y1) g += keyLabel(sx(t) + 4, sy(v) - 7, l.label, color, { anchor: sx(t) > W * 0.78 ? "end" : "start", dash: l.dash });
        else if (last) g += keyLabel(last[0] - 4, last[1] - 7, l.label, color, { anchor: "end", dash: l.dash });
      }
      s += hit(env, l, g, l.label);
    });
    const mt = d.axis ? d.at != null ? fn(d.at)(0, x) : null : x;
    if (mt != null && mt >= ax.min && mt <= ax.max) {
      const xx = sx(mt);
      s += `<line x1="${f1(xx)}" x2="${f1(xx)}" y1="${P.t}" y2="${H - P.b}" class="mark"/>`;
      (d.lines || []).forEach((l, k2) => {
        if (l.dot === false) return;
        const v = fn(l.f)(mt, x);
        if (Number.isFinite(v) && v >= y0 && v <= y1) s += `<circle cx="${f1(xx)}" cy="${f1(sy(v))}" r="5" class="dot" style="fill:${C(l.color || ORDER[k2 % 5])}"/>`;
      });
    }
    return { svg: s, h: H };
  }
  function barMax(d) {
    const c = memo(d);
    if (c.max) return c.max;
    let m = d.max ?? 0;
    if (d.max == null) {
      for (const x of sliderValues(sliderOf(d))) {
        const vals = (d.items || []).map((it) => fn(it.f)(0, x)).filter(Number.isFinite);
        if (vals.length) m = M.max(m, d.stack ? vals.reduce((a, b) => a + b, 0) : M.max(...vals));
      }
      for (const l of d.limits || []) m = M.max(m, fn(l.v)(0, d.x ? d.x.value : 0));
      m *= 1.08;
    }
    c.max = m || 1;
    return c.max;
  }
  function bars2(d, st, W, H, env) {
    const x = st.x;
    const max = barMax(d);
    const items = d.items || [];
    const marked = anyMark(st, items);
    let s = "";
    const limitsSVG = (h2) => {
      let o = "";
      for (const l of d.limits || []) {
        const v = fn(l.v)(0, x);
        if (!(v <= max)) continue;
        const xx = sxG(v);
        o += `<line x1="${f1(xx)}" x2="${f1(xx)}" y1="14" y2="${h2 - 8}" class="lim" style="stroke:${C(l.color || "bad")}"/>` + text(xx + 4, 12, l.label, { cls: "tm", anchor: xx > W * 0.7 ? "end" : "start" });
      }
      return o;
    };
    let sxG;
    if (d.stack) {
      const need2 = M.max(tw("Total", 14, 700), ...items.map((it) => tw(it.label, 14, 700))) + 6;
      const side2 = need2 <= W * 0.42;
      const lw2 = side2 ? M.max(60, need2) : 0;
      const L2 = side2 ? lw2 + 10 : 4;
      const R2 = W - 78;
      const sx2 = scale2(0, max, L2, R2);
      sxG = sx2;
      const rowH2 = side2 ? 30 : 46;
      const off2 = side2 ? 0 : 16;
      const h2 = (items.length + 1) * rowH2 + 34;
      const label = (y, str, cls) => side2 ? text(lw2, y + 15, str, { anchor: "end", cls }) : text(L2, y + 12, str, { cls });
      let acc = 0;
      items.forEach((it, k2) => {
        const v = M.max(0, fn(it.f)(0, x));
        const y = 24 + k2 * rowH2;
        const a = sx2(acc);
        const b = M.max(a + 3, sx2(M.min(max, acc + v)));
        const hi = it.hi ? fn(it.hi)(0, x) : false;
        const on2 = markOf(st, it, k2);
        const g = label(y, it.label, hi || on2 ? "tb hi" : "tb") + `<rect x="${f1(a)}" y="${y + 3 + off2}" width="${f1(b - a)}" height="18" rx="3" class="bar${on2 ? " on" : marked ? " dim" : ""}" style="fill:${C(it.color || ["lv", "mv", "dc", "data", "hv"][k2 % 5])}"/>` + text(b + 6, y + 17 + off2, `${nf(v, d.d ?? 0)} ${d.unit || ""}`, { cls: "tv" });
        s += hit(env, it, g, it.label);
        acc += v;
      });
      const yt = 24 + items.length * rowH2;
      s += `<line x1="${L2}" x2="${R2}" y1="${yt - 3}" y2="${yt - 3}" class="grid"/>`;
      s += label(yt + 1, "Total", "tb hi");
      s += `<rect x="${L2}" y="${yt + 3 + off2}" width="${f1(M.max(3, sx2(M.min(max, acc)) - L2))}" height="18" rx="3" style="fill:var(--ink)" opacity=".85"/>`;
      s += text(sx2(M.min(max, acc)) + 6, yt + 18 + off2, `${nf(acc, d.d ?? 0)} ${d.unit || ""}`, { cls: "tv" });
      s += limitsSVG(h2);
      return { svg: s, h: h2 };
    }
    const need = M.max(0, ...items.map((it) => tw(it.label, 14, 700))) + 6;
    const side = need <= W * 0.42;
    const lw = side ? M.max(60, need) : 0;
    const L = side ? lw + 8 : 4;
    const R = W - 74;
    const sx = scale2(0, max, L, R);
    sxG = sx;
    const rowH = side ? 34 : 50;
    const off = side ? 0 : 16;
    const h = items.length * rowH + 30;
    items.forEach((it, k2) => {
      const v = fn(it.f)(0, x);
      const y = 22 + k2 * rowH;
      const hi = it.hi ? fn(it.hi)(0, x) : false;
      const on2 = markOf(st, it, k2);
      const dim = on2 ? false : marked || items.some((q) => q.hi) && !hi;
      const g = (side ? text(lw, y + 15, it.label, { anchor: "end", cls: hi || on2 ? "tb hi" : "tb" }) : text(L, y + 12, it.label, { cls: hi || on2 ? "tb hi" : "tb" })) + `<rect x="${L}" y="${y + 3 + off}" width="${f1(M.max(0, sx(M.max(0, M.min(v, max))) - L))}" height="20" rx="3" class="bar${on2 ? " on" : ""}" style="fill:${C(it.color || "lv")}" opacity="${dim ? 0.45 : 1}"/>` + text(sx(M.max(0, M.min(v, max))) + 6, y + 18 + off, `${nf(v, d.d ?? 0)} ${d.unit || ""}`, { cls: "tv" });
      s += hit(env, it, g, it.label);
    });
    s += limitsSVG(h);
    return { svg: s, h };
  }
  function pq2(d, st, W, H) {
    const x = st.x;
    const S = num(d.S);
    const pm = d.Pmax ?? S;
    const r = M.max(40, M.min(W - 120, H - 70) / 2);
    const cx = W / 2;
    const cy = H / 2 - 4;
    const k2 = r / S;
    const mk = (id) => st.mark == null ? "" : String(st.mark) === id ? " on" : " dim";
    let s = `<line x1="${f1(cx - r - 30)}" x2="${f1(cx + r + 30)}" y1="${f1(cy)}" y2="${f1(cy)}" class="axis"/><line x1="${f1(cx)}" x2="${f1(cx)}" y1="${f1(cy - r - 22)}" y2="${f1(cy + r + 22)}" class="axis"/>`;
    s += `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(r)}" class="pqc${mk("circle")}"/>`;
    const a = M.min(1, pm / S);
    const yq = M.sqrt(1 - a * a) * r;
    s += `<path d="M${f1(cx - a * r)} ${f1(cy - yq)} A${f1(r)} ${f1(r)} 0 0 1 ${f1(cx + a * r)} ${f1(cy - yq)} L${f1(cx + a * r)} ${f1(cy + yq)} A${f1(r)} ${f1(r)} 0 0 1 ${f1(cx - a * r)} ${f1(cy + yq)} Z" class="pqa${mk("area")}"/>`;
    if (pm < S) for (const sg of [-1, 1]) s += `<line x1="${f1(cx + sg * a * r)}" x2="${f1(cx + sg * a * r)}" y1="${f1(cy - yq)}" y2="${f1(cy + yq)}" class="lim${mk("area")}" style="stroke:var(--dis)"/>`;
    if (d.x) {
      const qx = M.sqrt(M.max(0, S * S - x * x));
      const px = cx + x * k2;
      s += `<g class="pqp${mk("p")}"><line x1="${f1(px)}" x2="${f1(px)}" y1="${f1(cy - qx * k2)}" y2="${f1(cy + qx * k2)}" class="pqline"/>`;
      s += `<circle cx="${f1(px)}" cy="${f1(cy - qx * k2)}" r="5" class="dot" style="fill:var(--mv)"/><circle cx="${f1(px)}" cy="${f1(cy + qx * k2)}" r="5" class="dot" style="fill:var(--mv)"/><circle cx="${f1(px)}" cy="${f1(cy)}" r="6" class="dot" style="fill:var(--dc)"/></g>`;
    }
    const lv = st.live;
    if (d.live && lv && Number.isFinite(lv.P) && Number.isFinite(lv.Q)) {
      const lx = cx + M.max(-1.2, M.min(1.2, lv.P / S)) * r;
      const ly = cy - M.max(-1.2, M.min(1.2, lv.Q / S)) * r;
      s += `<g class="pqn${mk("now")}"><line x1="${f1(cx)}" y1="${f1(cy)}" x2="${f1(lx)}" y2="${f1(ly)}" class="pqlive"/><circle cx="${f1(lx)}" cy="${f1(ly)}" r="7" class="dot live" style="fill:var(--data)"/>`;
      s += text(lx + 10, ly - 10, `now ${nf(lv.P, 2)} MW, ${nf(lv.Q, 2)} Mvar`, { cls: "tm" }) + "</g>";
    }
    s += text(cx + r + 30, cy + 18, "discharge P \u2192", { anchor: "end", cls: "ta" }) + text(cx - r - 30, cy + 18, "\u2190 charge P", { cls: "ta" });
    const narrow = W < 480;
    s += text(cx + 8, cy - r - 10, narrow ? "+Q gives" : "+Q gives reactive power", { cls: "ta" }) + text(cx + 8, cy + r + 20, narrow ? "\u2212Q absorbs" : "\u2212Q absorbs reactive power", { cls: "ta" });
    s += text(cx + r * 0.72 + 6, cy - r * 0.72 - 6, `S = ${nf(S, 2)} ${d.unit || "MVA"}`, { cls: "tm" });
    return { svg: s, h: H, vals: { S, Pmax: pm, Qleft: d.x ? M.sqrt(M.max(0, S * S - x * x)) : NaN } };
  }
  const NADIR = { f0: 60, dP: 0.08, H: 3, D: 1, R: 0.05, Tg: 8, Pb: 0.03, ramp: 0.25, tEnd: 20, ufls: 59.3 };
  function simNadir(d0, delay) {
    const d = { ...NADIR, ...d0 };
    const dt = 0.01;
    let f = 0;
    let pg = 0;
    const out = [];
    for (let t = 0; t <= d.tEnd + 1e-9; t += dt) {
      const pb = delay == null || t < delay ? 0 : d.Pb * M.min(1, (t - delay) / d.ramp);
      out.push([t, d.f0 * (1 + f)]);
      const dP = t >= 0.5 ? d.dP : 0;
      pg += ((t >= 0.5 ? -f / d.R : 0) - pg) * (dt / d.Tg);
      f += (-dP + pg + pb - d.D * f) / (2 * d.H) * dt;
    }
    return out;
  }
  function nadir2(d0, st, W, H) {
    const d = { ...NADIR, ...d0 };
    const a = simNadir(d, null);
    const b = simNadir(d, 0.5 + st.x);
    const lo = M.min(...a.map((p) => p[1]), d.ufls ?? Infinity) - 0.05;
    const hi = M.max(d.f0 + 0.05, ...a.map((p) => p[1] + 0.03), ...b.map((p) => p[1] + 0.03));
    const P = { l: 52, r: 12, t: 12, b: 38 };
    const sx = scale2(0, d.tEnd, P.l, W - P.r);
    const sy = scale2(lo, hi, H - P.b, P.t);
    let s = "";
    for (const v of ticks(lo, hi, false, 4)) s += `<line x1="${P.l}" x2="${W - P.r}" y1="${f1(sy(v))}" y2="${f1(sy(v))}" class="grid"/>` + text(P.l - 6, sy(v) + 4, v.toFixed(2), { anchor: "end" });
    for (const v of ticks(0, d.tEnd, false, 5)) s += text(sx(v), H - P.b + 16, tickLabel(v), { anchor: "middle" });
    s += text((P.l + W - P.r) / 2, H - 4, "Time after the loss of a power plant (s)", { anchor: "middle", cls: "ta" });
    s += `<text transform="translate(12 ${f1((P.t + H - P.b) / 2)}) rotate(-90)" text-anchor="middle" class="ta">Frequency (Hz)</text>`;
    if (d.ufls) s += `<line x1="${P.l}" x2="${W - P.r}" y1="${f1(sy(d.ufls))}" y2="${f1(sy(d.ufls))}" class="lim" style="stroke:var(--bad)"/>` + text(W - P.r - 4, sy(d.ufls) - 5, `${d.ufls} Hz: first load shedding stage`, { anchor: "end", cls: "tm" });
    const path = (pts) => pts.filter((_, i) => i % 3 === 0).map((p, i) => (i ? "L" : "M") + f1(sx(p[0])) + " " + f1(sy(p[1]))).join("");
    s += `<path d="${path(a)}" class="ln dash" style="stroke:var(--mute)"/><path d="${path(b)}" class="ln" style="stroke:var(--data)"/>`;
    const na = a.reduce((m, p) => p[1] < m[1] ? p : m);
    const nb = b.reduce((m, p) => p[1] < m[1] ? p : m);
    s += `<circle cx="${f1(sx(na[0]))}" cy="${f1(sy(na[1]))}" r="5" class="dot" style="fill:var(--mute)"/><circle cx="${f1(sx(nb[0]))}" cy="${f1(sy(nb[1]))}" r="5" class="dot" style="fill:var(--data)"/>`;
    s += keyLabel(sx(na[0]) + 8, sy(na[1]) + 16, "without storage", "mute", { dash: true }) + keyLabel(sx(nb[0]) + 8, sy(nb[1]) - 8, "with storage", "data");
    return { svg: s, h: H, vals: { nadirWith: nb[1], nadirWithout: na[1], gain: (nb[1] - na[1]) * 1e3, rocof: (a[60][1] - a[51][1]) / 0.09 } };
  }
  function wave2(d, st, W, H0) {
    const x = st.x;
    const H = d.h || st.fill || 220;
    const P = { l: 40, r: 10, t: 10, b: 34 };
    const T2 = d.ms || 40;
    const sig = (ms) => {
      const w = 2 * M.PI * (d.hz || 60) * ms / 1e3;
      let v = M.sin(w);
      for (const [n2, a] of d.harm || []) v += a * M.sin(n2 * w);
      if (d.spike && ms > d.spike[0]) v += d.spike[1] * M.exp(-(ms - d.spike[0]) / 0.6) * M.sin(2 * M.PI * 2.2 * (ms - d.spike[0]));
      return v;
    };
    const sx = scale2(0, T2, P.l, W - P.r);
    const sy = scale2(-1.8, 1.8, H - P.b, P.t);
    let s = `<line x1="${P.l}" x2="${W - P.r}" y1="${f1(sy(0))}" y2="${f1(sy(0))}" class="axis"/>`;
    for (const v of ticks(0, T2, false, 4)) s += text(sx(v), H - P.b + 16, tickLabel(v), { anchor: "middle" });
    s += text((P.l + W - P.r) / 2, H - 4, "Time (ms)", { anchor: "middle", cls: "ta" });
    let p = "";
    for (let i2 = 0; i2 <= 600; i2++) {
      const ms = T2 * i2 / 600;
      p += (i2 ? "L" : "M") + f1(sx(ms)) + " " + f1(sy(sig(ms)));
    }
    s += `<path d="${p}" class="ln thin" style="stroke:var(--mute)"/>`;
    const step = 1e3 / M.max(1e-6, x);
    let q = "";
    let dots = "";
    let i = 0;
    for (let ms = 0; ms <= T2 + 1e-9 && i < 5e3; ms += step, i++) {
      q += (i ? "L" : "M") + f1(sx(ms)) + " " + f1(sy(sig(ms)));
      if (step * (W / T2) > 5) dots += `<circle cx="${f1(sx(ms))}" cy="${f1(sy(sig(ms)))}" r="3" class="dot" style="fill:var(--lv)"/>`;
    }
    s += `<path d="${q}" class="ln" style="stroke:var(--lv)"/>` + dots;
    s += text(W - P.r - 4, P.t + 12, "gray: the real wave \xB7 blue: what the recorder stores", { anchor: "end", cls: "tm" });
    return { svg: s, h: H };
  }
  function vectors(d, x) {
    const out = [];
    const by = {};
    const list = d.vectors || [];
    const done2 = /* @__PURE__ */ new Set();
    for (let pass = 0; pass < 4 && done2.size < list.length; pass++) {
      list.forEach((v, k2) => {
        if (done2.has(k2)) return;
        const base = v.from != null ? by[v.from] : null;
        if (v.from != null && !base) return;
        const m = num(fn(v.mag)(0, x));
        const a = num(fn(v.angle ?? 0)(0, x)) * M.PI / 180;
        const ox = base ? base.ex : 0;
        const oy = base ? base.ey : 0;
        const r = { v, k: k2, m, a, ox, oy, ex: ox + m * M.cos(a), ey: oy + m * M.sin(a) };
        out[k2] = r;
        if (v.id != null) by[v.id] = r;
        done2.add(k2);
      });
    }
    return out.filter(Boolean);
  }
  function phasorExtent(d) {
    const c = memo(d);
    if (c.R) return c.R;
    let R = 0;
    for (const x of sliderValues(sliderOf(d))) {
      for (const r of vectors(d, x)) R = M.max(R, M.hypot(r.ex, r.ey), M.hypot(r.ox, r.oy), M.abs(r.m));
    }
    c.R = d.max || (R > 0 && Number.isFinite(R) ? R * 1.12 : 1);
    return c.R;
  }
  const arrow = (x1, y1, x2, y2, color, cls = "", dash = false) => {
    const a = M.atan2(y2 - y1, x2 - x1);
    const L = M.hypot(x2 - x1, y2 - y1);
    const h = M.min(12, L * 0.45);
    const bx = x2 - h * M.cos(a);
    const by = y2 - h * M.sin(a);
    const w = h * 0.45;
    return `<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(bx)}" y2="${f1(by)}" class="ph${cls}"${dash ? ' stroke-dasharray="6 4"' : ""} style="stroke:${C(color)}"/><path d="M${f1(x2)} ${f1(y2)}L${f1(bx - w * M.sin(a))} ${f1(by + w * M.cos(a))}L${f1(bx + w * M.sin(a))} ${f1(by - w * M.cos(a))}Z" class="phh${cls}" style="fill:${C(color)}"/>`;
  };
  function phasor(d, st, W, H0, env) {
    const x = st.x;
    const withWaves = !!d.waves && W >= 460;
    const H = d.h || st.fill || M.max(260, M.min(400, (withWaves ? W * 0.5 : W) * 0.72));
    const side = withWaves ? M.min(H, W * 0.5) : M.min(W, H);
    const cx = withWaves ? side / 2 + 4 : W / 2;
    const cy = H / 2;
    const R = phasorExtent(d);
    const r = side / 2 - 34;
    const k2 = r / R;
    const vs = vectors(d, x);
    const marked = anyMark(st, d.vectors);
    let s = "";
    for (const g of ticks(0, R, false, 3).filter((v) => v > 0 && v <= R)) s += `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(g * k2)}" class="grid" fill="none"/>`;
    s += `<line x1="${f1(cx - r - 14)}" x2="${f1(cx + r + 14)}" y1="${f1(cy)}" y2="${f1(cy)}" class="axis"/><line x1="${f1(cx)}" x2="${f1(cx)}" y1="${f1(cy - r - 14)}" y2="${f1(cy + r + 14)}" class="axis"/>`;
    s += text(cx + r + 14, cy + 17, d.re || "Re", { anchor: "end", cls: "ta" }) + text(cx + 6, cy - r - 4, d.im || "Im (+j)", { cls: "ta" });
    for (const a of d.arcs || []) {
      const A = vs.find((q) => q.v.id === a.from);
      const B = vs.find((q) => q.v.id === a.to);
      if (!A || !B) continue;
      const rr = 30 + d.arcs.indexOf(a) * 14;
      let a0 = -A.a;
      let a1 = -B.a;
      const sweep = ((a1 - a0) % (2 * M.PI) + 3 * M.PI) % (2 * M.PI) - M.PI;
      a1 = a0 + sweep;
      const p0 = [cx + rr * M.cos(a0), cy + rr * M.sin(a0)];
      const p1 = [cx + rr * M.cos(a1), cy + rr * M.sin(a1)];
      s += `<path d="M${f1(p0[0])} ${f1(p0[1])}A${rr} ${rr} 0 0 ${sweep > 0 ? 1 : 0} ${f1(p1[0])} ${f1(p1[1])}" class="arc"/>`;
      const am = (a0 + a1) / 2;
      if (a.label) s += text(cx + (rr + 12) * M.cos(am), cy + (rr + 12) * M.sin(am) + 4, a.label, { anchor: "middle", cls: "tm" });
    }
    for (const q of vs) {
      const v = q.v;
      const color = v.color || ORDER[q.k % 5];
      const on2 = markOf(st, v, q.k);
      const x1 = cx + q.ox * k2;
      const y1 = cy - q.oy * k2;
      const x2 = cx + q.ex * k2;
      const y2 = cy - q.ey * k2;
      let g = M.hypot(x2 - x1, y2 - y1) > 2 ? arrow(x1, y1, x2, y2, color, on2 ? " on" : marked ? " dim" : "", v.dash) : `<circle cx="${f1(x1)}" cy="${f1(y1)}" r="3" style="fill:${C(color)}"/>`;
      if (v.label) {
        const ang = M.atan2(y2 - y1, x2 - x1);
        const lx = x2 + 10 * M.cos(ang);
        const ly = y2 + 10 * M.sin(ang) + 5;
        g += keyLabel(lx + (M.cos(ang) < -0.2 ? -4 : 2), ly, v.label, color, { anchor: M.cos(ang) < -0.2 ? "end" : "start", dash: v.dash });
      }
      if (env && env.key && env.key(v) != null) g += `<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}" class="hitline"/>`;
      s += hit(env, v, g, v.label);
    }
    if (withWaves) {
      const L = side + 30;
      const Rr = W - 12;
      const sx = scale2(0, 360, L, Rr);
      const sy = scale2(-R, R, cy + r, cy - r);
      s += `<line x1="${L}" x2="${Rr}" y1="${f1(cy)}" y2="${f1(cy)}" class="axis"/>`;
      for (const v of [0, 90, 180, 270, 360]) s += `<line x1="${f1(sx(v))}" x2="${f1(sx(v))}" y1="${f1(cy - r)}" y2="${f1(cy + r)}" class="grid"/>` + text(sx(v), cy + r + 16, `${v}\xB0`, { anchor: "middle" });
      s += text((L + Rr) / 2, cy + r + 32, d.waveLabel || "Angle \u03C9t (one cycle)", { anchor: "middle", cls: "ta" });
      for (const q of vs) {
        if (q.v.wave === false || q.v.from != null) continue;
        const color = q.v.color || ORDER[q.k % 5];
        let p = "";
        for (let i = 0; i <= 120; i++) {
          const wt = i / 120 * 360;
          p += (i ? "L" : "M") + f1(sx(wt)) + " " + f1(sy(q.m * M.cos(wt * M.PI / 180 + q.a)));
        }
        s += `<path d="${p}" class="ln${markOf(st, q.v, q.k) ? " on" : marked ? " dim" : ""}" style="stroke:${C(color)}"${q.v.dash ? ' stroke-dasharray="6 4"' : ""}/>`;
      }
    }
    return { svg: s, h: H };
  }
  function chartLength(d) {
    const a = d.axis || {};
    if (Array.isArray(a.categories)) return a.categories.length;
    if (Array.isArray(a.values)) return a.values.length;
    return M.max(0, ...(d.series || []).map((s) => Array.isArray(s.values) ? s.values.length : 0));
  }
  const seriesMap = (d) => Object.fromEntries((d.series || []).filter((s) => s.id != null).map((s) => [s.id, s.values || []]));
  function chart(d, st, W, H, env) {
    const n2 = chartLength(d);
    const a = d.axis || {};
    const cats = Array.isArray(a.categories) ? a.categories : null;
    const xv = cats ? null : Array.isArray(a.values) ? a.values : Array.from({ length: n2 }, (_, i) => i);
    const series = d.series || [];
    const hasCol = series.some((s2) => s2.type === "column");
    const legend = series.length >= 2;
    const P = { l: 52, r: 14, t: legend ? 34 : 12, b: 40 };
    const vals = [];
    for (const s2 of series) for (const v of s2.values || []) if (Number.isFinite(v)) vals.push(v);
    for (const m of d.hmarks || []) vals.push(m.v);
    if (!vals.length) vals.push(0, 1);
    let y0 = d.y?.min ?? M.min(0, ...vals);
    let y1 = d.y?.max ?? M.max(0, ...vals) * 1.08;
    if (y1 <= y0) y1 = y0 + 1;
    if (d.y?.min == null && y0 < 0) y0 *= 1.08;
    const band = cats || hasCol;
    const xs = band ? (i) => P.l + (i + 0.5) * (W - P.l - P.r) / M.max(1, n2) : (() => {
      const lo = M.min(...xv);
      const hi = M.max(...xv);
      const f = scale2(lo, hi > lo ? hi : lo + 1, P.l, W - P.r);
      return (i) => f(xv[i]);
    })();
    const sy = scale2(y0, y1, H - P.b, P.t);
    let s = "";
    for (const z of d.zones || []) {
      const ya = sy(M.min(y1, z.y1 ?? y1));
      const yb = sy(M.max(y0, z.y0 ?? y0));
      s += `<rect x="${P.l}" y="${f1(ya)}" width="${W - P.l - P.r}" height="${f1(M.max(0, yb - ya))}" style="fill:${C(z.color || "bad")}" opacity=".1"/>`;
      if (z.label) s += text(W - P.r - 4, ya + 13, z.label, { anchor: "end", cls: "tz" });
    }
    const ct = ticks(y0, y1, false, M.max(3, M.round(H / 60)));
    const cl = tickTexts(ct);
    for (const [i, v] of ct.entries()) {
      s += `<line x1="${P.l}" x2="${W - P.r}" y1="${f1(sy(v))}" y2="${f1(sy(v))}" class="grid${v === 0 ? " zero" : ""}"/>` + text(P.l - 6, sy(v) + 4, cl[i], { anchor: "end" });
    }
    const lab = (i) => cats ? String(cats[i]) : tickLabel(xv[i]);
    const wMax = M.max(1, ...Array.from({ length: n2 }, (_, i) => tw(lab(i), 13)));
    const every = M.max(1, M.ceil((wMax + 10) / M.max(1, (W - P.l - P.r) / M.max(1, n2))));
    for (let i = 0; i < n2; i += every) s += text(xs(i), H - P.b + 16, lab(i), { anchor: "middle" });
    if (a.label) s += text((P.l + W - P.r) / 2, H - 4, axisLabel(a), { anchor: "middle", cls: "ta" });
    if (d.y?.label) s += `<text transform="translate(12 ${f1((P.t + H - P.b) / 2)}) rotate(-90)" text-anchor="middle" class="ta">${esc2(axisLabel(d.y))}</text>`;
    const marked = anyMark(st, series);
    const cols = series.filter((q) => q.type === "column");
    const slot = (W - P.l - P.r) / M.max(1, n2);
    const bw = M.max(2, M.min(24, slot * 0.72 / M.max(1, cols.length)));
    series.forEach((q, k2) => {
      const color = q.color || ORDER[k2 % 5];
      const on2 = markOf(st, q, k2);
      const cls = on2 ? " on" : marked ? " dim" : "";
      const v = q.values || [];
      let g = "";
      if (q.type === "column") {
        const ci = cols.indexOf(q);
        v.forEach((val, i) => {
          if (!Number.isFinite(val)) return;
          const cx = xs(i) - cols.length * bw / 2 + ci * bw + 1;
          const top = sy(M.max(0, val));
          const bot = sy(M.min(0, val));
          const h = M.max(1, bot - top);
          const rr = M.min(4, h / 2, (bw - 2) / 2);
          g += val >= 0 ? `<path d="M${f1(cx)} ${f1(bot)}V${f1(top + rr)}Q${f1(cx)} ${f1(top)} ${f1(cx + rr)} ${f1(top)}H${f1(cx + bw - 2 - rr)}Q${f1(cx + bw - 2)} ${f1(top)} ${f1(cx + bw - 2)} ${f1(top + rr)}V${f1(bot)}Z" class="col${cls}" style="fill:${C(color)}"/>` : `<path d="M${f1(cx)} ${f1(top)}V${f1(bot - rr)}Q${f1(cx)} ${f1(bot)} ${f1(cx + rr)} ${f1(bot)}H${f1(cx + bw - 2 - rr)}Q${f1(cx + bw - 2)} ${f1(bot)} ${f1(cx + bw - 2)} ${f1(bot - rr)}V${f1(top)}Z" class="col${cls}" style="fill:${C(color)}"/>`;
        });
      } else {
        let p = "";
        let pen = false;
        let first = null;
        let lastX = 0;
        v.forEach((val, i) => {
          if (!Number.isFinite(val)) {
            pen = false;
            return;
          }
          const X = xs(i);
          const Y = sy(val);
          if (q.type === "step" && pen) p += `H${f1(X)}V${f1(Y)}`;
          else p += (pen ? "L" : "M") + f1(X) + " " + f1(Y);
          if (!pen && first == null) first = X;
          pen = true;
          lastX = X;
        });
        if (q.type === "area" && first != null) g += `<path d="${p}L${f1(lastX)} ${f1(sy(M.max(y0, 0)))}L${f1(first)} ${f1(sy(M.max(y0, 0)))}Z" class="area${cls}" style="fill:${C(color)}"/>`;
        g += `<path d="${p}" class="ln${q.dash ? " dash" : ""}${cls}" style="stroke:${C(color)}"/>`;
        if (v.length <= 16) v.forEach((val, i) => {
          if (Number.isFinite(val)) g += `<circle cx="${f1(xs(i))}" cy="${f1(sy(val))}" r="4" class="dot" style="fill:${C(color)}"/>`;
        });
        if (env && env.key && env.key(q) != null) g += `<path d="${p}" class="hitline"/>`;
      }
      s += hit(env, q, g, q.label);
    });
    for (const m of d.hmarks || []) {
      if (m.v < y0 || m.v > y1) continue;
      const y = sy(m.v);
      s += `<line x1="${P.l}" x2="${W - P.r}" y1="${f1(y)}" y2="${f1(y)}" class="lim" style="stroke:${C(m.color || "mute")}"/>` + text(W - P.r - 4, y - 5, m.label, { anchor: "end", cls: "tm" });
    }
    if (legend) {
      let lx = P.l;
      series.forEach((q, k2) => {
        const color = q.color || ORDER[k2 % 5];
        const w = tw(q.label || q.id || "", 13, 600) + 30;
        if (lx + w > W - P.r && lx > P.l) return;
        s += q.type === "column" ? `<rect x="${f1(lx)}" y="10" width="12" height="12" rx="3" style="fill:${C(color)}"/>` : `<line x1="${f1(lx)}" x2="${f1(lx + 14)}" y1="16" y2="16" class="key" style="stroke:${C(color)}"${q.dash ? ' stroke-dasharray="4 3"' : ""}/>`;
        s += text(lx + 18, 21, q.label || q.id || "", { cls: "tleg" });
        lx += w;
      });
    }
    const sl = sliderOf(d);
    if (sl) {
      const i = M.max(0, M.min(n2 - 1, M.round(st.x)));
      const X = xs(i);
      s += `<line x1="${f1(X)}" x2="${f1(X)}" y1="${P.t}" y2="${H - P.b}" class="mark"/>`;
      series.forEach((q, k2) => {
        if (q.type === "column") return;
        const val = (q.values || [])[i];
        if (Number.isFinite(val)) s += `<circle cx="${f1(X)}" cy="${f1(sy(val))}" r="5" class="dot" style="fill:${C(q.color || ORDER[k2 % 5])}"/>`;
      });
    }
    return { svg: s, h: H };
  }
  const LIVE = {
    P: ["Power at the grid", "MW", "lv"],
    Q: ["Reactive power", "Mvar", "mv"],
    S: ["Apparent power", "MVA", "hv"],
    pf: ["Power factor", "", "mute"],
    soc: ["State of charge", "%", "data"],
    energy: ["Stored energy", "MWh", "data"],
    frequency: ["Grid frequency", "Hz", "hv"],
    target: ["Target from the EMS", "MW", "mute"],
    losses: ["All losses", "kW", "dc"],
    load: ["Load", "% of rated power", "dis"],
    hour: ["Simulated clock", "h", "mute"]
  };
  function trend(d, st, W, H) {
    const span = d.span || 60;
    const hist = st.hist || [];
    const keys = (d.series || []).map((q) => typeof q === "string" ? { key: q } : q);
    const P = { l: 52, r: 14, t: keys.length >= 2 ? 34 : 12, b: 38 };
    const now = hist.length ? hist[hist.length - 1].t : 0;
    const pts = hist.filter((h) => h.t >= now - span);
    const vals = [];
    for (const h of pts) for (const q of keys) if (Number.isFinite(h.v[q.key])) vals.push(h.v[q.key]);
    let y0 = d.y?.min ?? (vals.length ? M.min(...vals) : 0);
    let y1 = d.y?.max ?? (vals.length ? M.max(...vals) : 1);
    if (d.y?.min == null && d.y?.max == null) {
      if (vals.length && y0 > 0 && y0 < (y1 - y0) * 2) y0 = 0;
      const least = M.abs((y0 + y1) / 2) * 0.01;
      if (y1 - y0 < least) {
        const m = (y0 + y1) / 2;
        y0 = m - least / 2;
        y1 = m + least / 2;
      }
      const pad = (y1 - y0) * 0.1 || M.max(0.5, M.abs(y1) * 0.05);
      y0 = d.y?.min ?? y0 - (y0 === 0 ? 0 : pad);
      y1 = y1 + pad;
    }
    if (!(y1 > y0)) y1 = y0 + 1;
    const sx = scale2(-span, 0, P.l, W - P.r);
    const sy = scale2(y0, y1, H - P.b, P.t);
    const unit = d.y?.unit ?? (keys[0] ? LIVE[keys[0].key]?.[1] : "");
    let s = axes(P, W, H, sx, sy, [-span, 0], [y0, y1], "Seconds ago (live)", `${d.y?.label || (keys.length === 1 ? LIVE[keys[0].key]?.[0] : "Value") || "Value"}${unit ? ` (${unit})` : ""}`, false, false);
    if (!pts.length) s += text((P.l + W - P.r) / 2, (P.t + H - P.b) / 2, "Live values appear here while the lecture runs", { anchor: "middle", cls: "ta" });
    keys.forEach((q, k2) => {
      const color = q.color || LIVE[q.key]?.[2] || ORDER[k2 % 5];
      let p = "";
      let pen = false;
      let last = null;
      for (const h of pts) {
        const v = h.v[q.key];
        if (!Number.isFinite(v)) {
          pen = false;
          continue;
        }
        const X = sx(h.t - now);
        const Y = M.max(P.t, M.min(H - P.b, sy(v)));
        p += (pen ? "L" : "M") + f1(X) + " " + f1(Y);
        pen = true;
        last = [X, Y, v];
      }
      if (p) s += `<path d="${p}" class="ln" style="stroke:${C(color)}"/>`;
      if (last) s += `<circle cx="${f1(last[0])}" cy="${f1(last[1])}" r="5" class="dot" style="fill:${C(color)}"/>` + text(last[0] - 8, last[1] - 9, nf(last[2], q.d ?? 2), { anchor: "end", cls: "tv" });
    });
    if (keys.length >= 2) {
      let lx = P.l;
      keys.forEach((q, k2) => {
        const color = q.color || LIVE[q.key]?.[2] || ORDER[k2 % 5];
        const label = q.label || LIVE[q.key]?.[0] || q.key;
        s += `<line x1="${f1(lx)}" x2="${f1(lx + 14)}" y1="16" y2="16" class="key" style="stroke:${C(color)}"/>` + text(lx + 18, 21, label, { cls: "tleg" });
        lx += tw(label, 13, 600) + 30;
      });
    }
    for (const m of d.hmarks || []) {
      if (m.v < y0 || m.v > y1) continue;
      const y = sy(m.v);
      s += `<line x1="${P.l}" x2="${W - P.r}" y1="${f1(y)}" y2="${f1(y)}" class="lim" style="stroke:${C(m.color || "mute")}"/>` + text(W - P.r - 4, y - 5, m.label, { anchor: "end", cls: "tm" });
    }
    return { svg: s, h: H };
  }
  function layoutGraph(nodes, links) {
    var _a;
    const ids = nodes.map((n2) => String(n2.id));
    const has = new Set(ids);
    const out = new Map(ids.map((id) => [id, []]));
    const inc = new Map(ids.map((id) => [id, []]));
    const back = /* @__PURE__ */ new Set();
    links.forEach((l, i) => {
      const a = String(l.from);
      const b = String(l.to);
      if (!has.has(a) || !has.has(b) || a === b) return;
      out.get(a).push([b, i]);
      inc.get(b).push([a, i]);
    });
    const state2 = /* @__PURE__ */ new Map();
    const order = [];
    const visit = (u) => {
      state2.set(u, 1);
      order.push(u);
      for (const [v, i] of out.get(u)) {
        if (state2.get(v) === 1) back.add(i);
        else if (!state2.get(v)) visit(v);
      }
      state2.set(u, 2);
    };
    const roots = ids.filter((id) => !inc.get(id).length);
    for (const r of roots.length ? roots : [ids[0]]) if (r != null && !state2.get(r)) visit(r);
    for (const id of ids) if (!state2.get(id)) visit(id);
    const pos = /* @__PURE__ */ new Map();
    const given = nodes.filter((n2) => Array.isArray(n2.at));
    if (given.length === nodes.length && nodes.length) {
      for (const n2 of nodes) pos.set(String(n2.id), [num(n2.at[0]), num(n2.at[1])]);
    } else {
      const rank = /* @__PURE__ */ new Map();
      const rk = (u, seen = /* @__PURE__ */ new Set()) => {
        if (rank.has(u)) return rank.get(u);
        if (seen.has(u)) return 0;
        seen.add(u);
        let r = 0;
        for (const [v, i] of inc.get(u)) if (!back.has(i)) r = M.max(r, rk(v, seen) + 1);
        rank.set(u, r);
        return r;
      };
      ids.forEach((id) => rk(id));
      const parents = (u) => inc.get(u).filter(([, i]) => !back.has(i));
      const tree = ids.every((id) => parents(id).length <= 1);
      if (tree) {
        let leaf = 0;
        const kids = (u) => out.get(u).filter(([v, i]) => !back.has(i) && parents(v)[0]?.[0] === u).map(([v]) => v);
        const place = (u) => {
          const k2 = kids(u);
          if (!k2.length) {
            pos.set(u, [leaf++, rank.get(u)]);
            return;
          }
          k2.forEach(place);
          const xs = k2.map((v) => pos.get(v)[0]);
          pos.set(u, [(M.min(...xs) + M.max(...xs)) / 2, rank.get(u)]);
        };
        for (const id of order) if (!parents(id).length && !pos.has(id)) place(id);
        for (const id of ids) if (!pos.has(id)) place(id);
      } else {
        const layers = [];
        for (const id of order) (layers[_a = rank.get(id)] || (layers[_a] = [])).push(id);
        const idx = /* @__PURE__ */ new Map();
        const setIdx = () => layers.forEach((L) => (L || []).forEach((id, i) => idx.set(id, i)));
        setIdx();
        for (let sweep = 0; sweep < 4; sweep++) {
          const down = sweep % 2 === 0;
          for (let r = down ? 1 : layers.length - 2; down ? r < layers.length : r >= 0; r += down ? 1 : -1) {
            const L = layers[r];
            if (!L) continue;
            const bc = (id) => {
              const nb = down ? parents(id).map(([v]) => v) : out.get(id).filter(([, i]) => !back.has(i)).map(([v]) => v);
              return nb.length ? nb.reduce((a, v) => a + idx.get(v), 0) / nb.length : idx.get(id);
            };
            L.sort((a, b) => bc(a) - bc(b));
            setIdx();
          }
        }
        const wide = M.max(...layers.map((L) => L ? L.length : 0));
        layers.forEach((L, r) => (L || []).forEach((id, i) => pos.set(id, [i + (wide - L.length) / 2, r])));
      }
      for (const n2 of given) pos.set(String(n2.id), [num(n2.at[0]), num(n2.at[1])]);
    }
    const vals = [...pos.values()];
    const minC = M.min(0, ...vals.map((p) => p[0]));
    const minR = M.min(0, ...vals.map((p) => p[1]));
    for (const [k2, p] of pos) pos.set(k2, [p[0] - minC, p[1] - minR]);
    return { pos, cols: M.max(1, ...[...pos.values()].map((p) => p[0] + 1)), rows: M.max(1, ...[...pos.values()].map((p) => p[1] + 1)), back };
  }
  const LEVELS2 = ["dc", "lv", "mv", "hv", "data"];
  const SOURCE = /* @__PURE__ */ new Set(["grid", "generator"]);
  function energize(d, st) {
    const nodes = d.nodes || [];
    const links = d.links || [];
    const isOpen = (el, k2, kind) => {
      const bound = el.breaker && typeof el.breaker === "string" && st.live && st.live.breakers && el.breaker in st.live.breakers;
      if (bound) return !st.live.breakers[el.breaker];
      const id = el.id != null ? String(el.id) : `${kind}${k2}`;
      if (st.open && id in st.open) return st.open[id];
      return el.state === "open";
    };
    const openNode = new Set(nodes.filter((n2, k2) => ["breaker", "disconnector", "switch"].includes(n2.symbol) && isOpen(n2, k2, "n")).map((n2) => String(n2.id)));
    const openLink = new Set(links.map((l, k2) => l.breaker || l.state ? isOpen(l, k2, "l") ? k2 : -1 : -1).filter((k2) => k2 >= 0));
    const adj = new Map(nodes.map((n2) => [String(n2.id), []]));
    links.forEach((l, k2) => {
      if ((l.level || "mv") === "data" || openLink.has(k2)) return;
      if (!adj.has(String(l.from)) || !adj.has(String(l.to))) return;
      adj.get(String(l.from)).push([String(l.to), k2]);
      adj.get(String(l.to)).push([String(l.from), k2]);
    });
    const reach = (starts, dist2) => {
      const seen = /* @__PURE__ */ new Set();
      const q = starts.map((u) => [u, 0]);
      while (q.length) {
        const [u, n2] = q.shift();
        if (seen.has(u)) continue;
        seen.add(u);
        if (dist2) dist2.set(u, n2);
        if (openNode.has(u)) continue;
        for (const [v] of adj.get(u) || []) if (!seen.has(v)) q.push([v, n2 + 1]);
      }
      return seen;
    };
    const grids = nodes.filter((n2) => SOURCE.has(n2.symbol) || n2.source === true).map((n2) => String(n2.id));
    const bats = nodes.filter((n2) => n2.symbol === "battery").map((n2) => String(n2.id));
    const dist = /* @__PURE__ */ new Map();
    const G = reach(grids, dist);
    const B = reach(bats);
    const live = /* @__PURE__ */ new Set([...G, ...B]);
    return { openNode, openLink, G, B, live, dist, isOpen };
  }
  const SYM = {
    grid: (c) => `<rect x="-26" y="-13" width="52" height="26" rx="3" class="sym" style="stroke:${c}"/><path d="M-20 9L-6 -9M-8 9L6 -9M4 9L18 -9" class="sym thin" style="stroke:${c}"/>`,
    generator: (c) => `<circle r="17" class="sym" style="stroke:${c}"/><path d="M-9 0q4.5 -9 9 0t9 0" class="sym thin" style="stroke:${c}"/>`,
    transformer: (c, c2) => `<circle cy="-8" r="13" class="sym" style="stroke:${c}"/><circle cy="8" r="13" class="sym" style="stroke:${c2 || c}"/>`,
    breaker: (c, c2, open) => open ? `<rect x="-9" y="-9" width="18" height="18" rx="2" class="sym" style="stroke:${c}"/><path d="M-12 12L12 -12" class="sym thin" style="stroke:var(--bad)"/>` : `<rect x="-9" y="-9" width="18" height="18" rx="2" class="sym fill" style="stroke:${c};fill:${c}"/>`,
    disconnector: (c, c2, open) => `<path d="M0 -14V-8M0 8V14" class="sym" style="stroke:${c}"/><path d="${open ? "M0 8L-10 -9" : "M0 8V-8"}" class="sym" style="stroke:${c}"/><circle cy="8" r="2.5" style="fill:${c}"/>`,
    switch: (c, c2, open) => SYM.disconnector(c, c2, open),
    battery: (c) => `<rect x="-20" y="-14" width="40" height="28" rx="4" class="sym" style="stroke:${c}"/><path d="M-10 -6V6M-4 -3V3M4 -6V6M10 -3V3" class="sym thin" style="stroke:${c}"/>`,
    converter: (c, c2) => `<rect x="-17" y="-17" width="34" height="34" rx="3" class="sym" style="stroke:${c}"/><path d="M-17 17L17 -17" class="sym thin" style="stroke:${c}"/><path d="M-12 -9H-3M-12 -5H-3" class="sym thin" style="stroke:${c}"/><path d="M3 7q2.5 -5 5 0t5 0" class="sym thin" style="stroke:${c2 || c}"/>`,
    svg: (c) => `<rect x="-17" y="-17" width="34" height="34" rx="3" class="sym" style="stroke:${c}"/><path d="M-10 0q5 -10 10 0t10 0" class="sym thin" style="stroke:${c}"/><path d="M-10 11H10" class="sym thin" style="stroke:${c}"/>`,
    load: (c) => `<path d="M0 -14V2M-9 2L0 14L9 2Z" class="sym" style="stroke:${c}"/>`,
    grounding: (c) => `<circle cy="-4" r="13" class="sym" style="stroke:${c}"/><path d="M-6 -10H6L-6 2H6" class="sym thin" style="stroke:${c}"/><path d="M0 9V14M-9 14H9M-5 18H5M-2 22H2" class="sym thin" style="stroke:${c}"/>`,
    reactor: (c) => `<path d="M0 -17V-12" class="sym thin" style="stroke:${c}"/><path d="M0 -12a4.5 4.5 0 0 1 0 9a4.5 4.5 0 0 1 0 9a4.5 4.5 0 0 1 0 9" class="sym" style="stroke:${c}"/><path d="M0 15V17M-9 17H9M-5 21H5M-2 25H2" class="sym thin" style="stroke:${c}"/>`,
    resistor: (c) => `<path d="M0 -17V-12L6 -9L-6 -3L6 3L-6 9L0 12V17M-9 17H9M-5 21H5M-2 25H2" class="sym thin" style="stroke:${c}"/>`,
    ct: (c) => `<circle r="8" class="sym" style="stroke:${c}"/><path d="M0 -14V14" class="sym thin" style="stroke:${c}"/>`,
    meter: (c) => `<circle r="12" class="sym" style="stroke:${c}"/><path d="M-5 4L0 -5L5 4" class="sym thin" style="stroke:${c}"/>`,
    relay: (c) => `<rect x="-17" y="-12" width="34" height="24" rx="5" class="sym" style="stroke:${c};stroke-dasharray:4 3"/>`,
    box: (c) => `<rect x="-22" y="-15" width="44" height="30" rx="6" class="sym" style="stroke:${c}"/>`
  };
  const SYMBOLS = Object.keys(SYM).concat("bus");
  const levelColor = (lv) => LEVELS2.includes(lv) ? `var(--${lv})` : C(lv || "mv");
  function singleLine(d, st, W, H0, env) {
    const nodes = (d.nodes || []).filter((n2) => n2 && n2.id != null);
    const links = (d.links || []).filter((l) => l && l.from != null && l.to != null);
    const right = d.direction === "right";
    const lay = layoutGraph(nodes, links);
    const en = energize({ nodes, links }, st);
    const byId = new Map(nodes.map((n2) => [String(n2.id), n2]));
    const ux = right ? 170 : 132;
    const uy = right ? 96 : 104;
    const pad = { l: 26, r: 26, t: 30, b: 34 };
    const vw = (right ? lay.rows : lay.cols) * ux + pad.l + pad.r;
    const vh = (right ? lay.cols : lay.rows) * uy + pad.t + pad.b;
    const P = (id) => {
      const p = lay.pos.get(String(id)) || [0, 0];
      return right ? [pad.l + ux * (p[1] + 0.5) - 30, pad.t + uy * (p[0] + 0.5)] : [pad.l + ux * (p[0] + 0.5), pad.t + uy * (p[1] + 0.5)];
    };
    const half = (n2) => n2.symbol === "bus" ? 0 : n2.symbol === "breaker" || n2.symbol === "ct" ? 9 : n2.symbol === "disconnector" || n2.symbol === "switch" || n2.symbol === "load" ? 14 : n2.symbol === "transformer" ? 21 : n2.symbol === "grounding" ? 17 : n2.symbol === "grid" ? 13 : 17;
    const halfW = (n2) => n2.symbol === "grid" ? 26 : half(n2);
    const span = /* @__PURE__ */ new Map();
    for (const n2 of nodes) {
      if (n2.symbol !== "bus") continue;
      const [x0, y0] = P(n2.id);
      const nb = links.filter((l) => String(l.from) === String(n2.id) || String(l.to) === String(n2.id)).map((l) => P(String(l.from) === String(n2.id) ? l.to : l.from));
      const along = nb.map((q) => right ? q[1] : q[0]).concat(right ? y0 : x0);
      span.set(String(n2.id), [M.min(...along) - 30, M.max(...along) + 30]);
    }
    const mode = st.live && Number.isFinite(st.live.P) ? st.live.P > 0.02 ? "discharge" : st.live.P < -0.02 ? "charge" : "idle" : d.flow || "idle";
    let wires = "";
    let flows = "";
    let brk = "";
    links.forEach((l, k2) => {
      const a = byId.get(String(l.from));
      const b = byId.get(String(l.to));
      if (!a || !b) return;
      let [x1, y1] = P(a.id);
      let [x2, y2] = P(b.id);
      const lv = l.level || (a.level === b.level ? a.level : null) || "mv";
      const data = lv === "data";
      const live = data || en.live.has(String(a.id)) && !en.openNode.has(String(a.id)) && en.live.has(String(b.id)) && !en.openLink.has(k2);
      let path;
      if (right) {
        x1 = a.symbol === "bus" ? x1 : x1 + half(a);
        x2 = b.symbol === "bus" ? x2 : x2 - half(b);
        if (a.symbol === "bus") {
          path = `M${f1(x1)} ${f1(y2)}H${f1(x2)}`;
          y1 = y2;
        } else if (b.symbol === "bus") path = `M${f1(x1)} ${f1(y1)}H${f1(x2)}`;
        else path = M.abs(y1 - y2) < 1 ? `M${f1(x1)} ${f1(y1)}H${f1(x2)}` : `M${f1(x1)} ${f1(y1)}H${f1((x1 + x2) / 2)}V${f1(y2)}H${f1(x2)}`;
      } else {
        y1 = a.symbol === "bus" ? y1 : y1 + half(a);
        y2 = b.symbol === "bus" ? y2 : y2 - half(b);
        if (a.symbol === "bus") {
          path = `M${f1(x2)} ${f1(y1)}V${f1(y2)}`;
          x1 = x2;
        } else if (b.symbol === "bus") path = `M${f1(x1)} ${f1(y1)}V${f1(y2)}`;
        else path = M.abs(x1 - x2) < 1 ? `M${f1(x1)} ${f1(y1)}V${f1(y2)}` : `M${f1(x1)} ${f1(y1)}V${f1((y1 + y2) / 2)}H${f1(x2)}V${f1(y2)}`;
      }
      const on2 = markOf(st, l, `link${k2}`);
      wires += `<path d="${path}" class="wire${data ? " data" : ""}${live ? "" : " off"}${on2 ? " on" : ""}" style="stroke:${levelColor(lv)}"/>`;
      if (!data && live && mode !== "idle" && en.G.has(String(a.id)) && en.G.has(String(b.id))) {
        const gridIsA = (en.dist.get(String(a.id)) ?? Infinity) <= (en.dist.get(String(b.id)) ?? Infinity);
        const loads = nodeSubtreeLoad(gridIsA ? b : a, gridIsA ? a : b);
        const towardGrid = !loads && mode === "discharge";
        const toA = towardGrid ? gridIsA : !gridIsA;
        flows += `<path d="${path}" class="flow${toA ? " rev" : ""}"/>`;
      }
      if (l.breaker) {
        const open = en.openLink.has(k2);
        const mx = right ? (x1 + x2) / 2 : x2;
        const my = right ? y2 : (y1 + y2) / 2 + (a.symbol === "bus" ? 6 : 0);
        const label = typeof l.breaker === "string" ? l.breaker : l.id || `breaker ${k2 + 1}`;
        const local = !(env && env.key && env.key(l) != null);
        const g = `<g transform="translate(${f1(mx)} ${f1(my)})"><rect x="-13" y="-13" width="26" height="26" class="hbox"/>${SYM.breaker(levelColor(lv), null, open)}</g>` + (d.labels !== false && typeof l.breaker === "string" ? text(mx + (right ? 0 : 14), my + (right ? -15 : 4), l.label || label, { cls: "tsub", anchor: right ? "middle" : "start" }) : "");
        brk += hit(env, l, g, `${label}: ${open ? "open" : "closed"}`, local ? `local brk" data-brk="l${k2}` : "brk");
      }
    });
    function nodeSubtreeLoad(b, a) {
      const seen = /* @__PURE__ */ new Set([String(a.id)]);
      const q = [String(b.id)];
      while (q.length) {
        const u = q.shift();
        if (seen.has(u)) continue;
        seen.add(u);
        const n2 = byId.get(u);
        if (n2 && (n2.symbol === "battery" || SOURCE.has(n2.symbol) || n2.source === true)) return false;
        for (const l of links) {
          if ((l.level || "mv") === "data") continue;
          if (String(l.from) === u && !seen.has(String(l.to))) q.push(String(l.to));
          if (String(l.to) === u && !seen.has(String(l.from))) q.push(String(l.from));
        }
      }
      return true;
    }
    let body2 = "";
    const marked = st.mark != null;
    const roomOf = (n2, x, y) => {
      if (right) return Infinity;
      let r = Infinity;
      for (const m of nodes) {
        if (m === n2 || m.symbol === "bus") continue;
        const [mx, my] = P(m.id);
        if (M.abs(my - y) < 30 && mx > x) r = M.min(r, mx - halfW(m) - 6 - (x + halfW(n2) + 8));
      }
      return r;
    };
    const clip = (str, px, wt, room) => {
      const s0 = String(str);
      if (!(room < Infinity) || tw(s0, px, wt) <= room) return s0;
      let t = s0;
      while (t.length > 3 && tw(t + "\u2026", px, wt) > room) t = t.slice(0, -1);
      return t.trimEnd() + "\u2026";
    };
    nodes.forEach((n2, k2) => {
      const [x, y] = P(n2.id);
      const c = levelColor(n2.level || "mv");
      const c2 = n2.level2 ? levelColor(n2.level2) : null;
      const isLive2 = en.live.has(String(n2.id));
      const open = en.openNode.has(String(n2.id));
      const on2 = markOf(st, n2, k2);
      let g = "";
      if (n2.symbol === "bus") {
        const [a, b] = span.get(String(n2.id)) || [x - 40, x + 40];
        g += right ? `<path d="M${f1(x)} ${f1(a)}V${f1(b)}" class="bus${isLive2 ? "" : " off"}" style="stroke:${c}"/>` : `<path d="M${f1(a)} ${f1(y)}H${f1(b)}" class="bus${isLive2 ? "" : " off"}" style="stroke:${c}"/>`;
        if (on2) g += right ? `<rect x="${f1(x - 8)}" y="${f1(a - 6)}" width="16" height="${f1(b - a + 12)}" rx="6" class="hl"/>` : `<rect x="${f1(a - 6)}" y="${f1(y - 8)}" width="${f1(b - a + 12)}" height="16" rx="6" class="hl"/>`;
        g += text(right ? x + 8 : a, right ? a - 8 : y - 9, n2.label || n2.id, { cls: "tnode" });
        if (n2.sub) g += text(right ? x + 8 : a, right ? a + 6 : y + 20, n2.sub, { cls: "tsub" });
      } else {
        const sym = SYM[n2.symbol] || SYM.box;
        if (on2) g += `<rect x="${f1(x - 30)}" y="${f1(y - 28)}" width="60" height="56" rx="10" class="hl"/>`;
        g += `<rect x="${f1(x - 26)}" y="${f1(y - 24)}" width="52" height="48" class="hbox"/>`;
        g += `<g transform="translate(${f1(x)} ${f1(y)})" class="${isLive2 ? "" : "off"}${marked && !on2 ? " dim" : ""}">${sym(c, c2, open)}</g>`;
        const lx2 = right ? x : x + halfW(n2) + 8;
        const ly = right ? y + half(n2) + 16 : y - 2;
        const anc = right ? "middle" : "start";
        if (d.labels !== false) {
          const room = roomOf(n2, x, y);
          g += text(lx2, ly, clip(n2.label || n2.id, 13.5, 700, room), { cls: "tnode", anchor: anc });
          if (n2.sub) g += text(lx2, ly + 15, clip(n2.sub, 12, 400, room), { cls: "tsub", anchor: anc });
        }
      }
      const local = ["breaker", "disconnector", "switch"].includes(n2.symbol) && !(env && env.key && env.key(n2) != null);
      body2 += hit(env, n2, g, `${n2.label || n2.id}${open ? " (open)" : ""}`, local ? `local brk" data-brk="n${k2}` : "");
    });
    const used = LEVELS2.filter((lv) => links.some((l) => (l.level || "mv") === lv) || nodes.some((n2) => n2.level === lv));
    const LEG = { dc: "DC", lv: "AC \u2264 1 kV", mv: "AC 1\u201352 kV", hv: "AC > 52 kV", data: "control / data" };
    let leg = "";
    let lx = 8;
    for (const lv of used) {
      leg += `<line x1="${lx}" x2="${lx + 18}" y1="${vh - 12}" y2="${vh - 12}" class="wire${lv === "data" ? " data" : ""}" style="stroke:var(--${lv})"/>` + text(lx + 24, vh - 7, LEG[lv], { cls: "tsub" });
      lx += 34 + tw(LEG[lv], 12) + 12;
    }
    const svg = `<g class="sld">${wires}${flows}${brk}${body2}${leg}</g>`;
    return { svg, h: 0, vw: M.max(vw, lx + 10), vh };
  }
  function block(d, st, W, H0, env, uid) {
    const nodes = (d.nodes || []).filter((n2) => n2 && n2.id != null);
    const links = (d.links || []).filter((l) => l && l.from != null && l.to != null);
    const down = d.direction === "down";
    const lay = layoutGraph(nodes, links);
    const bw = (n2) => M.min(220, M.max(n2.shape === "circle" ? 44 : 100, tw(n2.label || n2.id, 15, 600) + 28, n2.sub ? tw(n2.sub, 13) + 24 : 0));
    const wMax = M.max(100, ...nodes.map(bw));
    const ux = down ? wMax + 40 : wMax + 70;
    const uy = down ? 104 : 92;
    const backs = [...lay.back];
    const backLab = down ? M.max(0, ...backs.map((k2) => links[k2] && links[k2].label ? tw(links[k2].label, 12, 600) + 12 : 0)) : 0;
    const pad = { l: 16, r: 16 + (down && backs.length ? 34 + backLab : 0), t: 18, b: down ? 18 : 40 };
    const vw = (down ? lay.cols : lay.rows) * ux + pad.l + pad.r;
    const vh = (down ? lay.rows : lay.cols) * uy + pad.t + pad.b + (backs.length && !down ? 26 : 0);
    const P = (id) => {
      const p = lay.pos.get(String(id)) || [0, 0];
      return down ? [pad.l + ux * (p[0] + 0.5), pad.t + uy * (p[1] + 0.5)] : [pad.l + ux * (p[1] + 0.5), pad.t + uy * (p[0] + 0.5)];
    };
    const byId = new Map(nodes.map((n2) => [String(n2.id), n2]));
    const size = (n2) => n2.shape === "circle" ? [44, 44] : n2.shape === "diamond" ? [bw(n2) + 20, 58] : [bw(n2), n2.sub ? 52 : 40];
    const marked = st.mark != null;
    let s = `<defs><marker id="ar-${uid}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" class="arh"/></marker></defs>`;
    let lab = "";
    links.forEach((l, k2) => {
      const a = byId.get(String(l.from));
      const b = byId.get(String(l.to));
      if (!a || !b) return;
      const [x1, y1] = P(a.id);
      const [x2, y2] = P(b.id);
      const [wa, ha] = size(a);
      const [wb, hb] = size(b);
      const color = l.color ? C(l.color) : l.level ? levelColor(l.level) : "var(--mute)";
      const on2 = markOf(st, l, `link${k2}`);
      let path;
      let mx;
      let my;
      if (lay.back.has(k2)) {
        const yb = down ? null : M.max(y1 + ha / 2, y2 + hb / 2) + 22 + backs.indexOf(k2) * 10;
        if (down) {
          const xb = M.max(x1 + wa / 2, x2 + wb / 2) + 24 + backs.indexOf(k2) * 10;
          path = `M${f1(x1 + wa / 2)} ${f1(y1)}H${f1(xb)}V${f1(y2)}H${f1(x2 + wb / 2 + 2)}`;
          mx = xb + 4;
          my = (y1 + y2) / 2;
        } else {
          path = `M${f1(x1)} ${f1(y1 + ha / 2)}V${f1(yb)}H${f1(x2)}V${f1(y2 + hb / 2 + 2)}`;
          mx = (x1 + x2) / 2;
          my = yb + 14;
        }
      } else if (down) {
        const ya = y1 + ha / 2;
        const yb2 = y2 - hb / 2 - 2;
        path = M.abs(x1 - x2) < 1 ? `M${f1(x1)} ${f1(ya)}V${f1(yb2)}` : `M${f1(x1)} ${f1(ya)}V${f1((ya + yb2) / 2)}H${f1(x2)}V${f1(yb2)}`;
        mx = x2 + 6;
        my = (ya + yb2) / 2 - 4;
      } else {
        const xa = x1 + wa / 2;
        const xb = x2 - wb / 2 - 2;
        path = M.abs(y1 - y2) < 1 ? `M${f1(xa)} ${f1(y1)}H${f1(xb)}` : `M${f1(xa)} ${f1(y1)}H${f1((xa + xb) / 2)}V${f1(y2)}H${f1(xb)}`;
        mx = (xa + xb) / 2;
        my = (M.abs(y1 - y2) < 1 ? y1 : M.min(y1, y2)) - 7;
      }
      const g = `<path d="${path}" class="edge${l.dash || l.level === "data" ? " dash" : ""}${on2 ? " on" : marked ? " dim" : ""}" style="stroke:${color}" marker-end="url(#ar-${uid})"/>` + (env && env.key && env.key(l) != null ? `<path d="${path}" class="hitline"/>` : "");
      s += hit(env, l, g, l.label || `${a.label || a.id} \u2192 ${b.label || b.id}`);
      if (l.label) lab += text(mx + (down && lay.back.has(k2) ? 4 : 0), my, l.label, { anchor: down ? "start" : "middle", cls: "tedge" });
    });
    nodes.forEach((n2, k2) => {
      const [x, y] = P(n2.id);
      const [w, h] = size(n2);
      const on2 = markOf(st, n2, k2);
      const color = n2.color ? C(n2.color) : "var(--line)";
      let shape;
      if (n2.shape === "circle") shape = `<circle cx="${f1(x)}" cy="${f1(y)}" r="22" class="box${on2 ? " on" : ""}" style="stroke:${color}"/>`;
      else if (n2.shape === "diamond") shape = `<path d="M${f1(x - w / 2)} ${f1(y)}L${f1(x)} ${f1(y - h / 2)}L${f1(x + w / 2)} ${f1(y)}L${f1(x)} ${f1(y + h / 2)}Z" class="box${on2 ? " on" : ""}" style="stroke:${color}"/>`;
      else shape = `<rect x="${f1(x - w / 2)}" y="${f1(y - h / 2)}" width="${f1(w)}" height="${f1(h)}" rx="${n2.shape === "round" ? h / 2 : 9}" class="box${on2 ? " on" : ""}" style="stroke:${color}"/>`;
      if (n2.color && n2.shape !== "circle" && n2.shape !== "diamond") shape += `<rect x="${f1(x - w / 2)}" y="${f1(y - h / 2)}" width="5" height="${f1(h)}" rx="2" style="fill:${color}"/>`;
      let g = `<g class="${marked && !on2 ? "dim" : ""}">${shape}`;
      g += text(x, n2.sub ? y - 3 : y + 5, n2.label || n2.id, { anchor: "middle", cls: "tnode" });
      if (n2.sub) g += text(x, y + 14, n2.sub, { anchor: "middle", cls: "tsub" });
      g += "</g>";
      s += hit(env, n2, g, n2.label || n2.id);
    });
    return { svg: `<g class="blk">${s}${lab}</g>`, h: 0, vw, vh };
  }
  const KINDS = { curve: curve2, bars: bars2, pq: pq2, nadir: nadir2, wave: wave2, phasor, chart, trend, "single-line": singleLine, block };
  const GRAPH = /* @__PURE__ */ new Set(["single-line", "block"]);
  let uidN = 0;
  function render(d, st0 = {}, W = 640, env = null, box = null) {
    const k2 = KINDS[d && d.kind];
    if (!k2) throw new Error(`unknown diagram kind "${d && d.kind}"`);
    const s = sliderOf(d);
    const st = { x: s ? s.value : 0, mark: null, ...st0, fill: box && box.h > 120 ? box.h : 0 };
    if (st.x == null) st.x = s ? s.value : 0;
    const H = d.h || st.fill || (d.kind === "pq" ? M.min(380, M.max(280, W * 0.62)) : W < 520 ? 240 : 280);
    const m = memo(d);
    const uid = m.uid || (m.uid = `d${++uidN}`);
    let r = k2(d, st, W, H, env, uid);
    if (GRAPH.has(d.kind)) {
      const most = st.fill ? 1.5 : 1.25;
      const fitOf = (q) => M.min(most, W / q.vw, st.fill ? st.fill / q.vh : Infinity);
      if (d.kind === "block" && d.direction == null && (st.fill || fitOf(r) < 0.8)) {
        const r22 = k2({ ...d, direction: "down" }, st, W, H, env, uid);
        const s2 = fitOf(r22);
        if (s2 > fitOf(r) * 1.15 && (st.fill || fitOf(r) < 0.5 || r22.vh * s2 <= M.max(720, W * 1.4))) r = r22;
      }
      const sc = fitOf(r);
      const h = st.fill ? M.max(M.round(r.vh * sc), M.floor(st.fill)) : M.round(r.vh * sc);
      const ox = W / sc > r.vw + 1 ? (W / sc - r.vw) / 2 : 0;
      const oy = h / sc > r.vh + 1 ? (h / sc - r.vh) / 2 : 0;
      return { svg: `<svg width="${W}" height="${h}" viewBox="${f1(-ox)} ${f1(-oy)} ${f1(W / sc)} ${f1(h / sc)}" role="img" aria-label="${esc2(d.title || d.kind)}">${r.svg}</svg>`, h, vals: r.vals || {}, scale: sc };
    }
    return { svg: `<svg width="${W}" height="${r.h}" viewBox="0 0 ${W} ${r.h}" role="img" aria-label="${esc2(d.title || d.kind)}">${r.svg}</svg>`, h: r.h, vals: r.vals || {}, scale: 1 };
  }
  function readouts(d, st) {
    const s = sliderOf(d);
    const x0 = st.x != null ? st.x : s ? s.value : 0;
    const x = s && s.index ? M.round(x0) : x0;
    const ser = d.kind === "chart" ? seriesMap(d) : null;
    return (d.readouts || []).map((r) => {
      let v;
      try {
        if (r.k) v = st.vals ? st.vals[r.k] : NaN;
        else if (r.live) v = st.live ? st.live[r.live] : NaN;
        else v = fn(r.f)(0, x, ser);
      } catch (e) {
        v = NaN;
      }
      const txt = typeof v === "number" && M.abs(v) === Infinity && r.inf ? r.inf : `${nf(v, r.d ?? 1)}${r.u ? " " + r.u : ""}`;
      let warn = false;
      try {
        warn = r.warn ? !!fn(r.warn)(v, x, ser) : false;
      } catch (e) {
        warn = false;
      }
      return { text: txt, warn, value: v };
    });
  }
  function sliderText(d, x) {
    const s = sliderOf(d);
    if (!s) return "";
    if (d.kind === "chart") {
      const a = d.axis || {};
      const i = M.max(0, M.min(chartLength(d) - 1, M.round(x)));
      return Array.isArray(a.categories) ? String(a.categories[i]) : Array.isArray(a.values) ? `${tickLabel(a.values[i])} ${a.unit || ""}`.trim() : String(i);
    }
    return `${nf(x, s.d ?? 1)} ${s.unit || ""}`.trim();
  }
  function figureHTML(d, o = {}) {
    const p = o.cls || "pgl-dg";
    const s = sliderOf(d);
    let sl = "";
    if (s) {
      const v = s.log ? M.round(1e3 * M.log(s.value / s.min) / M.log(s.max / s.min)) : s.value;
      const attrs = s.log ? `min="0" max="1000" step="1" value="${v}"` : `min="${s.min}" max="${s.max}" step="${s.step || (s.max - s.min) / 100}" value="${s.value}"`;
      const id = o.id || `${p}-sl-${++uidN}`;
      const lock = d.follow ? ' data-follow="1"' : "";
      sl = `<label class="${p}-sl" for="${esc2(id)}"${lock}><span>${esc2(s.label || "Value")}${d.follow ? " <i>live</i>" : ""}</span><input id="${esc2(id)}" type="range" ${attrs}><output>${esc2(sliderText(d, s.value))}</output></label>`;
    }
    const ro = readouts(d, { x: s ? s.value : 0 });
    const roHTML = ro.length ? `<div class="${p}-ro">${ro.map((r, i) => `<div${r.warn ? ' class="warn"' : ""}><b data-dg-ro>${esc2(d.readouts[i].k || d.readouts[i].live ? "\u2013" : r.text)}</b><span>${esc2(d.readouts[i].l || "")}</span></div>`).join("")}</div>` : "";
    return `${d.title && o.title !== false ? `<figcaption>${esc2(d.title)}</figcaption>` : ""}<div class="${p}-plot" data-dg-plot></div>${sl}${roHTML}${d.note ? `<p class="${p}-note">${esc2(d.note)}</p>` : ""}`;
  }
  function fit(svg, W, H) {
    if (!svg || !svg.querySelectorAll) return;
    const vb = svg.viewBox && svg.viewBox.baseVal;
    const sc = vb && vb.width ? W / vb.width : 1;
    const x0 = vb ? vb.x : 0;
    const vW = vb && vb.width ? vb.width : W;
    for (const t of svg.querySelectorAll("text")) {
      let b;
      try {
        b = t.getBBox();
      } catch (e) {
        continue;
      }
      if (!b.width) continue;
      const rot = t.hasAttribute("transform");
      const room = (rot ? H / sc : vW) - 6;
      if (b.width > room) {
        const fs = parseFloat(getComputedStyle(t).fontSize) || 13;
        t.style.fontSize = (fs * room / b.width).toFixed(2) + "px";
        b = t.getBBox();
      }
      if (rot) continue;
      const dx = b.x < x0 + 2 ? x0 + 2 - b.x : b.x + b.width > x0 + vW - 2 ? x0 + vW - 2 - (b.x + b.width) : 0;
      if (dx) t.setAttribute("x", (+t.getAttribute("x") + dx).toFixed(1));
    }
  }
  const isLive = (d) => !!d && (d.kind === "trend" || d.kind === "pq" && d.live || d.kind === "single-line" || !!d.follow || (d.readouts || []).some((r) => r.live));
  function mount(fig, d, o = {}) {
    const plot = fig.querySelector("[data-dg-plot]");
    const input = fig.querySelector("input[type=range]");
    const out = fig.querySelector("output");
    const roEls = [...fig.querySelectorAll("[data-dg-ro]")];
    const s = sliderOf(d);
    const toX = (v) => s && s.log ? s.min * M.pow(s.max / s.min, v / 1e3) : +v;
    const fromX = (x) => s && s.log ? M.round(1e3 * M.log(x / s.min) / M.log(s.max / s.min)) : x;
    const st = { x: s ? s.value : 0, mark: null, live: null, hist: [], open: {}, vals: {} };
    const keys = /* @__PURE__ */ new Map();
    const env = { key: (el) => {
      if (!o.key) return null;
      if (!keys.has(el)) keys.set(el, o.key(el, d));
      return keys.get(el);
    } };
    let lastW = 0;
    let lastSvg = "";
    let dead = false;
    const draw10 = () => {
      if (dead) return;
      const W = M.max(240, M.floor(plot.clientWidth || 600));
      lastW = W;
      const fillH = fig.hasAttribute("data-fill") ? M.floor(plot.clientHeight || 0) : 0;
      let r;
      try {
        r = render(d, st, W, env, fillH ? { h: fillH } : null);
      } catch (e) {
        r = { svg: `<svg width="${W}" height="40">${text(10, 24, "This diagram could not be drawn: " + e.message)}</svg>`, h: 40, vals: {} };
      }
      const same2 = r.svg === lastSvg && plot.firstChild;
      if (!same2) {
        plot.innerHTML = r.svg;
        lastSvg = r.svg;
        fit(plot.firstChild, W, r.h);
      }
      st.vals = r.vals || {};
      if (out && s) out.textContent = sliderText(d, st.x);
      readouts(d, st).forEach((x, i) => {
        if (!roEls[i]) return;
        roEls[i].textContent = x.text;
        roEls[i].parentElement.classList.toggle("warn", x.warn);
      });
      if (o.onDraw && !same2) o.onDraw(fig);
    };
    const setX = (v) => {
      if (!s || !Number.isFinite(+v)) return;
      st.x = M.max(s.min, M.min(s.max, s.index ? M.round(+v) : +v));
      if (input) input.value = fromX(st.x);
    };
    if (input) {
      input.addEventListener("input", () => {
        st.x = toX(input.value);
        if (o.drive && d.drive) o.drive(d.drive, st.x, d);
        draw10();
      });
    }
    plot.addEventListener("click", (e) => {
      const g = e.target.closest && e.target.closest(".local[data-brk]");
      if (!g) return;
      const k2 = g.getAttribute("data-brk");
      const el = k2[0] === "n" ? (d.nodes || [])[+k2.slice(1)] : (d.links || [])[+k2.slice(1)];
      if (!el) return;
      const id = el.id != null ? String(el.id) : `${k2[0]}${k2.slice(1)}`;
      const cur = id in st.open ? st.open[id] : el.state === "open";
      st.open[id] = !cur;
      draw10();
    });
    plot.addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === " ") && e.target.closest && e.target.closest(".local[data-brk]")) {
        e.preventDefault();
        e.target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      }
    });
    let ro = null;
    if (typeof ResizeObserver !== "undefined") {
      let lastH = 0;
      ro = new ResizeObserver(() => {
        const h = fig.hasAttribute("data-fill") ? M.floor(plot.clientHeight || 0) : 0;
        if (M.floor(plot.clientWidth || 0) !== lastW || h !== lastH) {
          lastH = h;
          draw10();
        }
      });
      ro.observe(plot);
    }
    draw10();
    return {
      spec: d,
      el: fig,
      /** Moves the slider. */
      set(v) {
        setX(v);
        draw10();
      },
      /** Highlights an element (node, line, bar, vector, series) by id; null clears. */
      mark(id) {
        st.mark = id == null || id === "" ? null : String(id);
        draw10();
      },
      /** New live values of the running station ({ P, Q, soc, frequency, breakers, … }). */
      live(v) {
        st.live = v;
        if (d.kind === "trend" && v) {
          st.hist.push({ t: v.time != null ? v.time : Date.now() / 1e3, v });
          const keep = (d.span || 60) + 5;
          while (st.hist.length > 2 && st.hist[st.hist.length - 1].t - st.hist[0].t > keep) st.hist.shift();
        }
        if (d.follow && v && Number.isFinite(v[d.follow])) setX(v[d.follow]);
        if (isLive(d)) draw10();
      },
      state: () => ({ x: s ? +st.x.toFixed(6) : null, mark: st.mark, open: { ...st.open } }),
      reset() {
        st.mark = null;
        st.open = {};
        st.hist = [];
        setX(s ? s.value : 0);
        draw10();
      },
      /** Draws again from scratch (after a web font arrived). */
      redraw() {
        lastSvg = "";
        draw10();
      },
      destroy() {
        dead = true;
        if (ro) ro.disconnect();
      }
    };
  }
  return { compile, evaluate: evaluate2, render, readouts, sliderOf, sliderText, figureHTML, mount, fit, layoutGraph, energize, simNadir, isLive, chartLength, KINDS: Object.keys(KINDS), COLORS, SYMBOLS, LEVELS: LEVELS2, LIVE, FUNCS: Object.keys(FUNCS2), CONSTS: Object.keys(CONSTS) };
}
var DIAGRAM_KIT_JS = `(${diagramKit.toString()})()`;

// src/diagrams/registry.js
var K = diagramKit();
var kinds = /* @__PURE__ */ new Map();
var FORMULA = (description) => ({ type: "formula", description: `${description} A number, or a formula of x (slider value) and t (horizontal value) such as "0.5*x**2+3" (functions: sqrt, exp, log, log10, min, max, abs, sin, cos, sind, cosd, round, clamp \u2026; no other code).` });
var COLOR = { type: "string", description: `A color: ${K.COLORS.join(", ")} (voltage levels dc / lv / mv / hv, data green, dis amber, bad red \u2026) or "#rrggbb".` };
var ACTION = { type: "any", description: 'In a lecture: the action a click on this element runs (a shorthand such as "P1:igbt", "explode:P1", "set:pq=2", "mark:sld:T1", a step object or a list), like a button.' };
var SLIDER = {
  type: "object",
  description: "The slider under the diagram: what the viewer changes. Formulas read its value as x.",
  properties: {
    label: { type: "string", description: 'What the slider sets, e.g. "Load".' },
    unit: { type: "string", description: "Unit shown after the value." },
    min: { type: "number" },
    max: { type: "number" },
    step: { type: "number", description: "Step (default 1/100 of the range)." },
    value: { type: "number", description: "Starting value (inside min\u2026max)." },
    d: { type: "number", description: "Decimals shown (default 1)." },
    log: { type: "boolean", description: "Logarithmic slider (min > 0)." }
  },
  required: ["label", "min", "max", "value"]
};
var AXIS = {
  type: "object",
  description: "An axis: { label, unit, min, max, log }.",
  properties: { label: { type: "string" }, unit: { type: "string" }, min: { type: "number" }, max: { type: "number" }, log: { type: "boolean", description: "Logarithmic (min > 0)." } },
  required: ["label"]
};
var READOUT = {
  type: "object",
  description: "A live number under the diagram.",
  properties: {
    l: { type: "string", description: 'Label, e.g. "Losses at this load".' },
    f: FORMULA("The value."),
    d: { type: "number", description: "Decimals (default 1)." },
    u: { type: "string", description: "Unit." },
    warn: { type: "formula", description: 'Formula of t (= this value) and x: the number turns red when it is true, e.g. "t>100".' },
    inf: { type: "string", description: 'Text shown when the value is infinite (e.g. "never trips").' },
    k: { type: "string", description: "A value the diagram computes itself (nadir: nadirWith, nadirWithout, gain, rocof)." },
    live: { type: "string", enum: Object.keys(K.LIVE), description: "Lectures: a live value of the running station instead of a formula." }
  },
  required: ["l"]
};
var HMARK = { type: "object", description: "A horizontal reference line (limit, target).", properties: { v: { type: "number" }, label: { type: "string" }, color: COLOR }, required: ["v", "label"] };
var VMARK = { type: "object", description: "A vertical reference line.", properties: { v: FORMULA("Where."), label: { type: "string" }, color: COLOR }, required: ["v", "label"] };
var ZONE = { type: "object", description: "A shaded band of the vertical axis.", properties: { y0: { type: "number" }, y1: { type: "number" }, label: { type: "string" }, color: COLOR } };
var COMMON_FIELDS = Object.freeze({
  kind: { type: "string", description: "Which diagram (pgl_diagrams lists them)." },
  id: { type: "string", description: 'Name of the diagram, so actions can move its slider ("set:<id>=<value>") or highlight an element ("mark:<id>:<element>").' },
  title: { type: "string", description: "Title above the diagram (one line, under 90 characters)." },
  note: { type: "string", description: "Small note under the diagram (source, simplification)." },
  h: { type: "number", description: "Height in px (default: fits the box)." },
  readouts: { type: "array", items: READOUT, maxItems: 6, description: "Live numbers under the diagram." },
  follow: { type: "string", enum: Object.keys(K.LIVE), description: "Lectures: the slider follows this live value of the station (P in MW, soc in %, frequency in Hz, load in % \u2026)." },
  drive: { type: "string", enum: ["power", "soc"], description: "Lectures: moving the slider sets the station: power (% of rated power) or soc (state of charge in %). The slider must run within 0\u2026100." }
});
function defineDiagram(def) {
  if (!def || typeof def.kind !== "string" || !/^[a-z][a-z0-9-]*$/.test(def.kind)) throw new Error('defineDiagram: "kind" must be a lower-case id like "curve"');
  if (!K.KINDS.includes(def.kind)) throw new Error(`defineDiagram(${def.kind}): the engine (kit.js) has no drawing for this kind`);
  if (!def.name || !def.description) throw new Error(`defineDiagram(${def.kind}): "name" and "description" are required`);
  if (!def.example || def.example.kind !== def.kind) throw new Error(`defineDiagram(${def.kind}): an example of this kind is required`);
  const out = Object.freeze({
    category: "chart",
    required: [],
    elements: () => [],
    check: () => [],
    station: () => false,
    ...def,
    fields: Object.freeze({ ...COMMON_FIELDS, ...def.fields || {} })
  });
  kinds.set(def.kind, out);
  return out;
}
var getDiagram = (kind) => kinds.get(kind) || null;
var listDiagrams = () => [...kinds.values()];
var typeOf = (v) => Array.isArray(v) ? "array" : v === null ? "null" : typeof v;
var short2 = (v) => {
  const s = JSON.stringify(v);
  return s && s.length > 40 ? s.slice(0, 37) + "\u2026" : s;
};
function checkValue(v, spec, path, out) {
  if (v == null || !spec) return;
  const t = typeOf(v);
  const want = [].concat(spec.type || "any");
  const ok = want.some((w) => w === "any" || w === t || w === "formula" && (t === "string" || t === "number") || w === "number" && t === "number" && Number.isFinite(v));
  if (!ok) {
    out.push(`${path} must be ${want.map((w) => w === "formula" ? "a formula (text or number)" : w === "array" ? "a list" : w === "object" ? "an object" : `a ${w}`).join(" or ")} (got ${short2(v)})`);
    return;
  }
  if (spec.enum && !spec.enum.includes(v)) out.push(`${path} must be one of ${spec.enum.join(", ")} (got ${short2(v)})`);
  if (t === "string" && spec.type === "formula") {
    try {
      K.compile(v);
    } catch (e) {
      out.push(`${path}: ${e.message}`);
    }
  }
  if (t === "array" && spec.items) {
    if (spec.minItems && v.length < spec.minItems) out.push(`${path} needs at least ${spec.minItems} item${spec.minItems > 1 ? "s" : ""}`);
    v.forEach((x, i) => checkValue(x, spec.items, `${path}[${i + 1}]`, out));
  }
  if (t === "object" && spec.properties) {
    for (const k2 of Object.keys(v)) if (!spec.properties[k2] && !(spec.extra && spec.extra.test(k2))) out.push(`${path}: unknown field "${k2}" (fields: ${Object.keys(spec.properties).join(", ")})`);
    for (const k2 of spec.required || []) if (v[k2] == null || v[k2] === "") out.push(`${path}: "${k2}" is required`);
    for (const [k2, s] of Object.entries(spec.properties)) if (v[k2] != null) checkValue(v[k2], s, `${path}.${k2}`, out);
  }
}
function checkDiagramFields(d) {
  const out = [];
  if (!d || typeof d !== "object" || Array.isArray(d)) return ['must be an object { "kind": \u2026 }'];
  const k2 = getDiagram(d.kind);
  if (!k2) return [d.kind == null ? '"kind" is required (kinds: ' + listDiagrams().map((x) => x.kind).join(", ") + ")" : `"${d.kind}" is not a diagram kind of the library (kinds: ${listDiagrams().map((x) => x.kind).join(", ")})`];
  for (const f of Object.keys(d)) if (!k2.fields[f] && !f.startsWith("_")) out.push(`unknown field "${f}" (fields of ${d.kind}: ${Object.keys(k2.fields).join(", ")})`);
  for (const f of k2.required) if (d[f] == null || d[f] === "") out.push(`"${f}" is required`);
  for (const [f, spec] of Object.entries(k2.fields)) if (d[f] != null && f !== "kind") checkValue(d[f], spec, f, out);
  return out;
}
function impliedAction(el, o = {}) {
  if (!el || typeof el !== "object") return null;
  if (el.do != null) return el.do;
  if (typeof el.breaker === "string" && (!o.breakers || o.breakers.has(el.breaker))) return `toggle:${el.breaker}`;
  if (o.refs && el.ref != null) return String(el.ref);
  return null;
}
function elementsOf(d) {
  const k2 = getDiagram(d?.kind);
  if (!k2) return [];
  try {
    return k2.elements(d) || [];
  } catch {
    return [];
  }
}
function diagramTriggers(d, o = {}) {
  const out = [];
  for (const e of elementsOf(d)) {
    const a = impliedAction(e.el, o);
    if (a == null) continue;
    out.push({ where: `${e.kind} ${e.id != null ? `"${e.id}"` : e.label ? `"${e.label}"` : ""}`.trim(), label: e.label || e.id || e.kind, action: a });
  }
  return out;
}
function diagramSchema() {
  const toJSON = (s) => {
    if (!s || typeof s !== "object") return {};
    const o = {};
    if (s.description) o.description = s.description;
    const types2 = [].concat(s.type || "any").filter((t) => t !== "any").map((t) => t === "formula" ? ["string", "number"] : t).flat();
    if (types2.length) o.type = types2.length === 1 ? types2[0] : types2;
    if (s.enum) o.enum = s.enum;
    if (s.items) o.items = toJSON(s.items);
    if (s.properties) {
      o.properties = Object.fromEntries(Object.entries(s.properties).map(([k2, v]) => [k2, toJSON(v)]));
      o.additionalProperties = false;
    }
    if (s.required?.length) o.required = s.required;
    return o;
  };
  return {
    description: 'A diagram from the diagram library (pgl_diagrams): "kind" picks it, the other fields are its numbers, labels and formulas.',
    anyOf: listDiagrams().map((k2) => ({ ...toJSON({ type: "object", properties: { ...k2.fields, kind: { type: "string", enum: [k2.kind] } }, required: ["kind", ...k2.required] }), description: `${k2.name}: ${k2.description}` }))
  };
}

// src/diagrams/kinds/curve.js
var curveDiagram = defineDiagram({
  kind: "curve",
  name: "Curve (formula plot)",
  category: "chart",
  description: 'Lines y = f(t, x) over a horizontal axis t; the slider sets x and a marker follows it. For how one quantity depends on another: losses against load, fault current against impedance, voltage against state of charge, trip time against current (log axes), efficiency curves. Without "axis" the slider moves along the horizontal axis; with "axis" the slider changes the lines (a fault lasting x seconds, a time series).',
  fields: {
    x: { ...SLIDER, description: 'The slider (x in the formulas). Without "axis" it also is the horizontal axis.' },
    axis: { ...AXIS, required: ["label", "min", "max"], description: "Horizontal axis when it is not the slider (t in the formulas), e.g. time in seconds." },
    y: { ...AXIS, description: "Vertical axis: { label, unit, min, max, log }." },
    lines: {
      type: "array",
      minItems: 1,
      description: "The lines, 1 to 6.",
      items: {
        type: "object",
        properties: {
          id: { type: "string", description: 'Name, for "mark" and clicks.' },
          f: FORMULA("y at t."),
          label: { type: "string", description: "Short label at the line." },
          color: COLOR,
          dash: { type: "boolean", description: "Dashed (a limit, an ideal or a reference)." },
          dot: { type: "boolean", description: "false: no dot at the marker." },
          at: { type: "number", description: "Where along the axis the label sits." },
          do: ACTION
        },
        required: ["f"]
      }
    },
    hmarks: { type: "array", items: HMARK, description: "Horizontal reference lines (limits)." },
    vmarks: { type: "array", items: VMARK, description: "Vertical reference lines (rated value)." },
    zones: { type: "array", items: ZONE, description: "Shaded bands (a forbidden zone)." },
    at: FORMULA('With "axis": where the marker stands on the axis, as a formula of x.')
  },
  required: ["y", "lines"],
  example: {
    kind: "curve",
    id: "loss",
    title: "Transformer losses against load",
    x: { label: "Load", unit: "% of rating", min: 0, max: 130, step: 1, value: 60, d: 0 },
    y: { label: "Losses", unit: "kW", min: 0 },
    lines: [
      { id: "total", f: "8.8+82.9*(t/100)**2", label: "total losses", color: "dc" },
      { id: "iron", f: "8.8", label: "iron losses", color: "mute", dash: true, dot: false }
    ],
    vmarks: [{ v: 100, label: "rated load" }],
    readouts: [{ l: "Losses at this load", f: "8.8+82.9*(x/100)**2", d: 1, u: "kW" }, { l: "Efficiency", f: "100*125*x/(125*x+8.8+82.9*(x/100)**2)", d: 2, u: "%" }]
  },
  elements: (d) => (d.lines || []).map((l, k2) => ({ kind: "line", id: l.id ?? null, label: l.label, index: k2, el: l })),
  check(d) {
    const p = [];
    if (!d.x && !d.axis) p.push('needs a slider "x" or an "axis"');
    if (d.lines?.length > 6) p.push(`${d.lines.length} lines (at most 6: split it in two diagrams)`);
    return p;
  }
});

// src/diagrams/kinds/bars.js
var barsDiagram = defineDiagram({
  kind: "bars",
  name: "Bars",
  category: "chart",
  description: 'Horizontal bars whose lengths are formulas of the slider x: compare a few quantities (surge voltage against insulation strength, energy that can be given and taken at a state of charge). With "stack": true the bars follow each other like a time budget (relay + breaker + arc = fault clearing time) with a total and limits.',
  fields: {
    x: { ...SLIDER, description: "The slider (x in the formulas). Optional." },
    unit: { type: "string", description: "Unit after each value." },
    d: { type: "number", description: "Decimals of the values." },
    max: { type: "number", description: "Fixed end of the scale (default: the largest value over the slider range)." },
    stack: { type: "boolean", description: "A time budget: each bar starts where the one before ended, with a total." },
    items: {
      type: "array",
      minItems: 1,
      description: "The bars, 1 to 12.",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          label: { type: "string", description: "Name of the bar." },
          f: FORMULA("Its length."),
          color: COLOR,
          hi: FORMULA("Highlighted when true (formula of x)."),
          do: ACTION
        },
        required: ["label", "f"]
      }
    },
    limits: { type: "array", items: { type: "object", properties: { v: FORMULA("Where."), label: { type: "string" }, color: COLOR }, required: ["v", "label"] }, description: "Vertical limit lines." }
  },
  required: ["items"],
  example: {
    kind: "bars",
    title: "Fault clearing time budget",
    stack: true,
    unit: "ms",
    x: { label: "Relay operating time", unit: "ms", min: 10, max: 120, step: 1, value: 30, d: 0 },
    items: [{ label: "Relay", f: "x", color: "data", hi: "1" }, { label: "Breaker opens", f: "40", color: "mv" }, { label: "Arc out", f: "10", color: "dc" }],
    limits: [{ v: 150, label: "critical clearing time 150 ms" }],
    readouts: [{ l: "Total", f: "x+50", d: 0, u: "ms", warn: "t>150" }]
  },
  elements: (d) => (d.items || []).map((it, k2) => ({ kind: "bar", id: it.id ?? null, label: it.label, index: k2, el: it })),
  check: (d) => (d.items || []).length > 12 ? [`${d.items.length} bars (at most 12)`] : []
});

// src/diagrams/kinds/pq.js
var pqDiagram = defineDiagram({
  kind: "pq",
  name: "P-Q capability circle",
  category: "electrical",
  description: `The active and reactive power a converter (or the whole station) can give: a circle of radius S, cut at \xB1Pmax. The slider sets P and shows the reactive power left at that P. In a lecture S: "station" takes the converters' ratings, and "live": true puts the station's operating point on it (it moves when the mode or power changes). Readouts can show the values S, Pmax and Qleft (reactive power left at the slider's P) with "k". "mark:<id>:circle", ":area", ":p" (the slider's P) and ":now" (the live point) highlight its parts.`,
  fields: {
    S: { type: ["number", "string"], description: 'Rated apparent power (MVA), or "station" in a lecture.' },
    Pmax: { type: ["number", "string"], description: 'Active power limit (MW), default S; "station" in a lecture.' },
    unit: { type: "string", description: "Unit of S (default MVA)." },
    x: { ...SLIDER, description: "The slider: active power P (\u2212S \u2026 S)." },
    live: { type: "boolean", description: "Lectures: show the station's live operating point (P, Q)." }
  },
  required: ["S"],
  example: {
    kind: "pq",
    title: "What the PCS can give: P and Q",
    S: 2.75,
    Pmax: 2.5,
    x: { label: "Active power P", unit: "MW", min: -2.75, max: 2.75, step: 0.05, value: 2, d: 2 },
    readouts: [{ l: "Reactive power left", f: "sqrt(max(0,2.75**2-x**2))", d: 2, u: "Mvar" }]
  },
  // fixed parts for "mark:<id>:<part>": the S circle, the area within Pmax, the slider's P, the live point
  elements: (d) => [
    { kind: "part", id: "circle", label: "S circle", el: { id: "circle" } },
    { kind: "part", id: "area", label: "area within Pmax", el: { id: "area" } },
    ...d.x ? [{ kind: "part", id: "p", label: "P of the slider", el: { id: "p" } }] : [],
    ...d.live ? [{ kind: "part", id: "now", label: "live operating point", el: { id: "now" } }] : []
  ],
  station: (d) => d.S === "station" || d.Pmax === "station" || !!d.live,
  check(d, ctx) {
    const p = [];
    if (typeof d.S === "string" && d.S !== "station") p.push('"S" must be a number or "station"');
    if (typeof d.S === "number" && !(d.S > 0)) p.push('"S" must be above 0');
    if ((d.S === "station" || d.live) && !ctx.station) p.push(`${d.live ? '"live": true' : '"S": "station"'} needs a lecture with a station`);
    return p;
  }
});

// src/diagrams/kinds/nadir.js
var n = (description) => ({ type: "number", description });
var nadirDiagram = defineDiagram({
  kind: "nadir",
  name: "Frequency dip after a power plant trips",
  category: "electrical",
  description: `The grid frequency after the loss of a power plant (swing equation with a governor), with and without storage that answers after the slider's delay. Shows the nadir, the load-shedding limit and what fast storage gains. Readouts can show nadirWith, nadirWithout, gain (mHz) and rocof (Hz/s) with "k".`,
  fields: {
    x: { ...SLIDER, description: "The slider: how many seconds the storage needs to answer." },
    f0: n("Nominal frequency (60 or 50 Hz, default 60)."),
    dP: n("Lost generation in per unit of the system (0.08 = 8 %)."),
    H: n("Inertia constant of the system in s (2\u20136)."),
    D: n("Load damping in pu."),
    R: n("Governor droop (0.05 = 5 %)."),
    Tg: n("Governor time constant in s."),
    Pb: n("Storage power in per unit of the system."),
    ramp: n("Seconds the storage needs to reach full power."),
    tEnd: n("End of the time axis in s."),
    ufls: n("Frequency of the first load shedding stage (Hz; 59.3 Hz in most of North America, NERC PRC-006).")
  },
  required: ["x"],
  example: {
    kind: "nadir",
    title: "Frequency after a 8 % loss of generation",
    x: { label: "Storage answers after", unit: "s", min: 0.1, max: 4, step: 0.1, value: 0.5, d: 1 },
    readouts: [{ l: "Lowest frequency with storage", k: "nadirWith", d: 3, u: "Hz" }, { l: "Gain from the storage", k: "gain", d: 0, u: "mHz" }]
  },
  check: (d) => d.dP != null && !(d.dP > 0 && d.dP < 0.5) ? ['"dP" must be between 0 and 0.5 (per unit)'] : []
});

// src/diagrams/kinds/wave.js
var waveDiagram = defineDiagram({
  kind: "wave",
  name: "Sampled wave",
  category: "electrical",
  description: "A 60 / 50 Hz wave with harmonics and an optional switching spike (gray), and the samples a recorder or a relay stores of it at the slider's sampling rate (blue). For sampling, aliasing, harmonics and fault recorders.",
  fields: {
    x: { ...SLIDER, description: "The slider: samples per second." },
    ms: { type: "number", description: "Time shown in ms (default 40)." },
    hz: { type: "number", description: "Fundamental frequency (default 60)." },
    harm: { type: "array", items: { type: "array", items: { type: "number" } }, description: "Harmonics [[order, amplitude], \u2026], e.g. [[5, 0.12], [7, 0.08]]." },
    spike: { type: "array", items: { type: "number" }, description: "A switching transient [time in ms, amplitude]." }
  },
  required: ["x"],
  example: {
    kind: "wave",
    title: "What the fault recorder stores",
    x: { label: "Sampling rate", unit: "samples/s", min: 200, max: 1e4, step: 100, value: 1e3, d: 0, log: true },
    harm: [[5, 0.12], [7, 0.08]],
    readouts: [{ l: "Samples per cycle", f: "x/60", d: 0 }]
  },
  check: (d) => d.x && !(d.x.min > 0) ? ["the sampling rate must be above 0"] : []
});

// src/diagrams/kinds/phasor.js
var phasorDiagram = defineDiagram({
  kind: "phasor",
  name: "Phasor diagram",
  category: "electrical",
  description: 'Voltages and currents as arrows (magnitude and angle as formulas of the slider x). An arrow can start at the tip of another ("from") to add them, like U_grid + jX\xB7I = U_converter; arcs mark angles (\u03C6, \u03B4); "waves": true draws the time waves of the arrows next to it. For power factor, reactive power, how a converter sets P and Q with angle and voltage, voltage drop on a line.',
  fields: {
    x: { ...SLIDER, description: "The slider (x in the formulas). Optional." },
    vectors: {
      type: "array",
      minItems: 1,
      description: "The arrows, 1 to 8, drawn in this order.",
      items: {
        type: "object",
        properties: {
          id: { type: "string", description: 'Name (for "from", arcs, mark).' },
          label: { type: "string", description: 'Label at the tip, e.g. "U grid".' },
          mag: FORMULA("Length (per unit or real units)."),
          angle: FORMULA("Angle in degrees, counter-clockwise from the real axis (lagging current: negative)."),
          from: { type: "string", description: "Start at the tip of this arrow (tip-to-tail)." },
          color: COLOR,
          dash: { type: "boolean" },
          wave: { type: "boolean", description: "false: no time wave for this arrow." },
          do: { ...ACTION }
        },
        required: ["mag"]
      }
    },
    arcs: { type: "array", items: { type: "object", properties: { from: { type: "string" }, to: { type: "string" }, label: { type: "string" } }, required: ["from", "to"] }, description: 'Angle arcs between two arrows (ids), e.g. { "from": "U", "to": "I", "label": "\u03C6" }.' },
    waves: { type: "boolean", description: "Draw the time waves of the arrows beside the diagram (wide boxes)." },
    max: { type: "number", description: "Radius of the drawing in the arrows' unit (default: fits all slider values)." },
    re: { type: "string", description: 'Label of the horizontal axis (default "Re").' },
    im: { type: "string", description: 'Label of the vertical axis (default "Im (+j)").' },
    waveLabel: { type: "string" }
  },
  required: ["vectors"],
  example: {
    kind: "phasor",
    id: "pf",
    title: "Voltage and current at a power factor",
    x: { label: "Power factor angle \u03C6", unit: "\xB0", min: -60, max: 60, step: 1, value: -25, d: 0 },
    vectors: [{ id: "U", label: "U", mag: 1, angle: 0, color: "mv" }, { id: "I", label: "I", mag: 0.8, angle: "x", color: "dc" }],
    arcs: [{ from: "U", to: "I", label: "\u03C6" }],
    waves: true,
    readouts: [{ l: "Power factor", f: "cosd(x)", d: 3 }, { l: "Q / S", f: "sind(x)", d: 2 }]
  },
  elements: (d) => (d.vectors || []).map((v, k2) => ({ kind: "vector", id: v.id ?? null, label: v.label, index: k2, el: v })),
  check(d) {
    const p = [];
    const ids = new Set((d.vectors || []).map((v) => v.id).filter((x) => x != null));
    for (const v of d.vectors || []) if (v.from != null && !ids.has(v.from)) p.push(`arrow ${v.id || v.label || ""}: "from" names no arrow ("${v.from}")`);
    const by = Object.fromEntries((d.vectors || []).filter((v) => v.id != null).map((v) => [v.id, v]));
    for (const v of d.vectors || []) {
      let cur = v;
      const seen = /* @__PURE__ */ new Set();
      while (cur && cur.from != null) {
        if (seen.has(cur.id)) {
          p.push(`arrows start at each other's tips in a loop (${[...seen].join(" \u2192 ")})`);
          break;
        }
        seen.add(cur.id);
        cur = by[cur.from];
      }
    }
    for (const a of d.arcs || []) if (!ids.has(a.from) || !ids.has(a.to)) p.push(`arc ${a.label || ""}: "${!ids.has(a.from) ? a.from : a.to}" is not an arrow id`);
    if ((d.vectors || []).length > 8) p.push(`${d.vectors.length} arrows (at most 8)`);
    return [...new Set(p)];
  }
});

// src/diagrams/kinds/chart.js
var chartDiagram = defineDiagram({
  kind: "chart",
  name: "Data chart",
  category: "chart",
  description: 'Numbers you have (not formulas): series over categories (hours of a day, months, equipment) or over numbers, drawn as line, area, column or step. For a daily price and charge / discharge schedule, a load profile, monthly energy, test results. "x": true adds a slider that walks along the points; readouts read the series there as s.<id>[x].',
  fields: {
    axis: {
      type: "object",
      description: 'The horizontal axis: { label, unit, categories: ["00:00", \u2026] } or { label, unit, values: [0, 1, \u2026] }.',
      properties: { label: { type: "string" }, unit: { type: "string" }, categories: { type: "array", items: { type: ["string", "number"] } }, values: { type: "array", items: { type: "number" } } }
    },
    y: { type: "object", description: "Vertical axis { label, unit, min, max }. One axis only: put quantities of another unit in a second chart.", properties: { label: { type: "string" }, unit: { type: "string" }, min: { type: "number" }, max: { type: "number" } } },
    series: {
      type: "array",
      minItems: 1,
      description: "The series, 1 to 6, each with one value per point.",
      items: {
        type: "object",
        properties: {
          id: { type: "string", description: "Name; readouts read it as s.<id>." },
          label: { type: "string" },
          values: { type: "array", items: { type: ["number", "null"] } },
          type: { type: "string", enum: ["line", "area", "column", "step"], description: "line (default), area, column or step." },
          color: COLOR,
          dash: { type: "boolean" },
          do: ACTION
        },
        required: ["values"]
      }
    },
    hmarks: { type: "array", items: HMARK },
    zones: { type: "array", items: ZONE },
    x: { type: ["boolean", "object"], description: "true or { label, value }: a slider that walks along the points (x = the point's index).", properties: { label: { type: "string" }, value: { type: "number" } } }
  },
  required: ["series"],
  example: {
    kind: "chart",
    id: "day",
    title: "One day of time shift",
    axis: { label: "Hour", categories: ["0", "3", "6", "9", "12", "15", "18", "21"] },
    y: { label: "Power", unit: "MW" },
    series: [
      { id: "p", label: "Storage power (+ discharge)", type: "column", values: [-8, -8, 0, 0, -4, 0, 10, 10], color: "lv" },
      { id: "price", label: "Price (scaled)", type: "line", values: [3, 2, 4, 6, 5, 7, 10, 8], color: "dis" }
    ],
    x: { label: "Hour", value: 6 },
    readouts: [{ l: "Storage power", f: "s.p[x]", d: 0, u: "MW" }]
  },
  elements: (d) => (d.series || []).map((q, k2) => ({ kind: "series", id: q.id ?? null, label: q.label, index: k2, el: q })),
  check(d) {
    const p = [];
    const a = d.axis || {};
    const n2 = Array.isArray(a.categories) ? a.categories.length : Array.isArray(a.values) ? a.values.length : null;
    if (Array.isArray(a.categories) && Array.isArray(a.values)) p.push('the axis has "categories" or "values", not both');
    for (const q of d.series || []) {
      const len = Array.isArray(q.values) ? q.values.length : 0;
      if (n2 != null && len !== n2) p.push(`series ${q.id || q.label || ""}: ${len} values but the axis has ${n2} points`);
      if (!len) p.push(`series ${q.id || q.label || ""}: no values`);
    }
    if ((d.series || []).length > 6) p.push(`${d.series.length} series (at most 6)`);
    const ids = (d.series || []).map((q) => q.id).filter((x) => x != null);
    if (new Set(ids).size !== ids.length) p.push("two series have the same id");
    return p;
  }
});

// src/diagrams/kinds/trend.js
var KEYS = Object.keys(K.LIVE);
var trendDiagram = defineDiagram({
  kind: "trend",
  name: "Live trend",
  category: "live",
  description: `Lectures only: the live values of the running station over the last seconds, like a SCADA trend: press Discharge or start a frequency dip and the line moves. Values: ${KEYS.map((k2) => `${k2} (${K.LIVE[k2][0]}${K.LIVE[k2][1] ? ", " + K.LIVE[k2][1] : ""})`).join(", ")}. Put values of one unit in one trend.`,
  fields: {
    series: {
      type: "array",
      minItems: 1,
      description: 'Live values to draw: ["P", "Q"] or [{ "key": "P", "label": "\u2026", "color": "lv" }].',
      items: { type: ["string", "object"], properties: { key: { type: "string", enum: KEYS }, label: { type: "string" }, color: COLOR, d: { type: "number" } }, required: ["key"] }
    },
    span: { type: "number", description: "Seconds shown (10\u2013600, default 60)." },
    y: { type: "object", description: "Vertical axis { label, unit, min, max } (default: fits the values).", properties: { label: { type: "string" }, unit: { type: "string" }, min: { type: "number" }, max: { type: "number" } } },
    hmarks: { type: "array", items: HMARK }
  },
  required: ["series"],
  example: { kind: "trend", title: "Power at the grid, live", series: ["P", "target"], span: 60 },
  station: () => true,
  check(d, ctx) {
    const p = [];
    if (!ctx.station) p.push("a trend shows live values: it needs a lecture with a station");
    for (const q of d.series || []) {
      const k2 = typeof q === "string" ? q : q?.key;
      if (!KEYS.includes(k2)) p.push(`"${k2}" is not a live value (${KEYS.join(", ")})`);
    }
    const units = new Set((d.series || []).map((q) => K.LIVE[typeof q === "string" ? q : q?.key]?.[1]).filter((u) => u != null));
    if (units.size > 1) p.push(`values of different units in one trend (${[...units].join(", ")}): one axis only, put them in two trends`);
    if (d.span != null && !(d.span >= 10 && d.span <= 600)) p.push('"span" must be 10 to 600 seconds');
    return p;
  }
});

// src/diagrams/kinds/single-line.js
var LEVEL = { type: "string", enum: K.LEVELS, description: "Voltage level and color: dc, lv (AC \u2264 1 kV), mv (1\u201352 kV), hv (> 52 kV), data (control)." };
var STATE = { type: "string", enum: ["open", "closed"], description: "Starting state of a breaker or switch (default closed)." };
var singleLineDiagram = defineDiagram({
  kind: "single-line",
  name: "Single-line diagram",
  category: "electrical",
  description: `The electrical connections with standard symbols (${K.SYMBOLS.join(", ")}), wires colored by voltage level, breakers that open and close, the parts that lose voltage greyed out, and moving dashes where power flows. In a lecture "from": "station" draws the lecture's own station (grid at the top, batteries at the bottom); a click on a unit flies the 3D model to it, a click on a breaker opens it in the model, and the model's state (open breakers, charge / discharge) shows in the diagram. Or give "nodes" and "links" for any scheme (a double busbar, a ring main, a protection zone): the layout is automatic (a tree from the first node), "at": [column, row] places a node by hand.`,
  fields: {
    from: { type: "string", enum: ["station"], description: "Lectures: draw the station of the lecture (no nodes or links needed)." },
    max: { type: "number", description: 'With from: "station": like branches shown per busbar before "+N more" (default 2).' },
    data: { type: "boolean", description: 'With from: "station": add the EMS and protection with their data links.' },
    nodes: {
      type: "array",
      description: "The units.",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          symbol: { type: "string", enum: K.SYMBOLS, description: "grid, generator, transformer, breaker, disconnector, switch, battery, converter (PCS, inverter), svg, load, grounding (zig-zag grounding transformer), reactor and resistor (a neutral grounding reactor or resistor to ground), ct, meter, relay, box, bus (a busbar spanning its branches)." },
          label: { type: "string", description: 'Short name, e.g. "T1".' },
          sub: { type: "string", description: 'Second line, e.g. "34.5/0.69 kV \xB7 6.3 MVA".' },
          level: LEVEL,
          level2: { ...LEVEL, description: "Second side of a transformer or converter." },
          state: STATE,
          breaker: { type: "string", description: 'Lectures: the station breaker this switch shows ("SWG.f1"): its state follows the model and a click opens / closes it there.' },
          ref: { type: "string", description: 'Lectures: equipment or sub-device it stands for ("T1", "P1:igbt"): a click focuses it, and it lights up when the model selects it.' },
          source: { type: "boolean", description: "Feeds voltage like a grid." },
          at: { type: "array", items: { type: "number" }, description: "[column, row] by hand." },
          do: ACTION
        },
        required: ["id"]
      }
    },
    links: {
      type: "array",
      description: "The connections between nodes.",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          from: { type: "string" },
          to: { type: "string" },
          level: LEVEL,
          breaker: { type: ["boolean", "string"], description: `A breaker on this connection: true (the diagram's own; a click opens it), or a station breaker "SWG.f1" in a lecture.` },
          state: STATE,
          label: { type: "string" },
          do: ACTION
        },
        required: ["from", "to"]
      }
    },
    direction: { type: "string", enum: ["down", "right"], description: "down (default): grid at the top; right: from left to right." },
    labels: { type: "boolean", description: "false: no labels." },
    flow: { type: "string", enum: ["idle", "charge", "discharge"], description: "Pages: which way power flows (lectures follow the live station)." }
  },
  example: {
    kind: "single-line",
    id: "sld",
    title: "A feeder with its breaker",
    nodes: [
      { id: "G", symbol: "grid", label: "Grid", sub: "138 kV", level: "hv" },
      { id: "T", symbol: "transformer", label: "Main transformer", sub: "138/34.5 kV", level: "hv", level2: "mv" },
      { id: "BUS", symbol: "bus", label: "34.5 kV busbar", level: "mv" },
      { id: "TX", symbol: "transformer", label: "T1", sub: "34.5/0.69 kV", level: "mv", level2: "lv" },
      { id: "PCS", symbol: "converter", label: "PCS", level: "dc", level2: "lv" },
      { id: "BAT", symbol: "battery", label: "Battery", level: "dc" }
    ],
    links: [
      { from: "G", to: "T", level: "hv" },
      { from: "T", to: "BUS", level: "mv", breaker: true },
      { id: "f1", from: "BUS", to: "TX", level: "mv", breaker: true },
      { from: "TX", to: "PCS", level: "lv" },
      { from: "PCS", to: "BAT", level: "dc" }
    ],
    flow: "discharge"
  },
  elements: (d) => [
    ...(d.nodes || []).map((n2, k2) => ({ kind: "node", id: n2.id ?? null, label: n2.label || n2.id, index: k2, el: n2 })),
    ...(d.links || []).map((l, k2) => ({ kind: "link", id: l.id ?? null, label: l.label || (typeof l.breaker === "string" ? l.breaker : `${l.from} \u2192 ${l.to}`), index: k2, el: l }))
  ],
  station: (d) => d.from === "station" || (d.nodes || []).some((n2) => n2.ref != null || n2.breaker != null) || (d.links || []).some((l) => typeof l.breaker === "string"),
  check(d, ctx, given = d) {
    const p = [];
    if (d.from === "station") {
      if (!ctx.station) p.push('"from": "station" needs a lecture with a station (or give nodes and links)');
      if (given.nodes?.length || given.links?.length) p.push('"from": "station" draws the station itself: leave out "nodes" and "links"');
      return p;
    }
    const nodes = d.nodes || [];
    if (!nodes.length) p.push('needs "nodes" (or "from": "station" in a lecture)');
    return p.concat(graphProblems(d, ctx));
  }
});
function graphProblems(d, ctx) {
  const p = [];
  const ids = (d.nodes || []).map((n2) => String(n2.id));
  const seen = /* @__PURE__ */ new Set();
  for (const id of ids) {
    if (seen.has(id)) p.push(`two nodes have the id "${id}"`);
    seen.add(id);
  }
  (d.links || []).forEach((l, k2) => {
    for (const end of ["from", "to"]) if (l[end] != null && !seen.has(String(l[end]))) p.push(`link ${k2 + 1}: "${end}": "${l[end]}" is not a node id (${ids.slice(0, 12).join(", ")})`);
    if (String(l.from) === String(l.to)) p.push(`link ${k2 + 1} goes from "${l.from}" to itself`);
  });
  for (const n2 of d.nodes || []) if (n2.at != null && !(Array.isArray(n2.at) && n2.at.length === 2 && n2.at.every(Number.isFinite))) p.push(`node ${n2.id}: "at" must be [column, row]`);
  const st = ctx.station;
  for (const n2 of d.nodes || []) {
    if (n2.ref != null) {
      if (!st) p.push(`node ${n2.id}: "ref" names a unit of the lecture's station; a page has none (use "do" or leave it out)`);
      else if (!refExists(st, n2.ref)) p.push(`node ${n2.id}: "ref": "${n2.ref}" is not equipment or a sub-device of this station`);
    }
  }
  const brk = (where, b) => {
    if (typeof b !== "string") return;
    if (!st) {
      p.push(`${where}: "${b}" names a breaker of the lecture's station; on a page use "breaker": true`);
      return;
    }
    const [id, port] = b.split(".");
    const e = st.get(id);
    if (!e || !e.breakers.has(port)) p.push(`${where}: "${b}" is not a breaker of this station${e ? ` (${e.id} has ${[...e.breakers].map((x) => `${e.id}.${x}`).join(", ") || "none"})` : ""}`);
  };
  for (const n2 of d.nodes || []) brk(`node ${n2.id}`, n2.breaker);
  (d.links || []).forEach((l, k2) => brk(`link ${k2 + 1}`, l.breaker));
  return p;
}
function refExists(m, ref) {
  const r = String(ref);
  if (m.get(r)) return true;
  if ([...m.equipment.values()].some((e) => e.type === r)) return true;
  return r.includes(":") && !!m.resolvePart(r);
}

// src/diagrams/kinds/block.js
var blockDiagram = defineDiagram({
  kind: "block",
  name: "Block diagram",
  category: "flow",
  description: 'Boxes and arrows laid out automatically from left to right (or top to bottom): control loops (EMS \u2192 PCS \u2192 battery, with the measurement fed back), protection chains (CT \u2192 relay \u2192 breaker trip), data flows (SCADA, dispatch), process steps and decisions. Arrows back to an earlier box are drawn as feedback loops under the boxes. Step through it with click steps that "mark" one box after the other.',
  fields: {
    nodes: {
      type: "array",
      minItems: 1,
      description: "The boxes, 1 to 16.",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          label: { type: "string", description: "Text in the box (short)." },
          sub: { type: "string", description: "Second line." },
          shape: { type: "string", enum: ["box", "round", "diamond", "circle"], description: "box (default), round (start / end), diamond (a decision), circle (a summing point, a small node)." },
          color: COLOR,
          ref: { type: "string", description: "Lectures: equipment or sub-device it stands for: a click focuses it." },
          at: { type: "array", items: { type: "number" }, description: "[column, row] by hand." },
          do: ACTION
        },
        required: ["id"]
      }
    },
    links: {
      type: "array",
      description: "The arrows.",
      items: {
        type: "object",
        properties: { id: { type: "string" }, from: { type: "string" }, to: { type: "string" }, label: { type: "string", description: 'Text on the arrow (a signal: "P set-point").' }, color: COLOR, level: { type: "string", enum: K.LEVELS }, dash: { type: "boolean", description: "Dashed (a measurement, data)." }, do: ACTION },
        required: ["from", "to"]
      }
    },
    direction: { type: "string", enum: ["right", "down"], description: "right (default) or down." }
  },
  required: ["nodes"],
  example: {
    kind: "block",
    id: "loop",
    title: "How the EMS follows the grid operator",
    nodes: [
      { id: "tso", label: "Grid operator", sub: "set-point", shape: "round" },
      { id: "ems", label: "EMS", color: "data" },
      { id: "pcs", label: "PCS", sub: "power control", color: "lv" },
      { id: "bat", label: "Battery", color: "dc" },
      { id: "meter", label: "Meter", sub: "at the grid point", shape: "circle" }
    ],
    links: [
      { from: "tso", to: "ems", label: "P target" },
      { from: "ems", to: "pcs", label: "P, Q set-points" },
      { from: "pcs", to: "bat", label: "DC current" },
      { from: "bat", to: "meter", label: "power" },
      { from: "meter", to: "ems", label: "measured P", dash: true }
    ]
  },
  elements: (d) => [
    ...(d.nodes || []).map((n2, k2) => ({ kind: "node", id: n2.id ?? null, label: n2.label || n2.id, index: k2, el: n2 })),
    ...(d.links || []).map((l, k2) => ({ kind: "link", id: l.id ?? null, label: l.label || `${l.from} \u2192 ${l.to}`, index: k2, el: l }))
  ],
  station: (d) => (d.nodes || []).some((n2) => n2.ref != null),
  check(d, ctx) {
    const p = graphProblems(d, ctx);
    if ((d.nodes || []).length > 16) p.push(`${d.nodes.length} boxes (at most 16: split it)`);
    return p;
  }
});

// src/agent/intro/kit.js
var SQ3 = Math.sqrt(3);
var N = (v) => String(+(+v).toPrecision(6));
var entry = (param, value, effect, rule, dg) => ({ param, value, effect, rule, dg });
var curve = (o) => ({ kind: "curve", ...o });
var bars = (o) => ({ kind: "bars", ...o });
var pq = (o) => ({ kind: "pq", ...o });
var wave = (o) => ({ kind: "wave", ...o });
var nadir = (o) => ({ kind: "nadir", f0: 60, dP: 0.08, H: 3, D: 1, R: 0.05, Tg: 8, Pb: 0.03, ramp: 0.25, tEnd: 20, ufls: 59.3, ...o });
function lossCurve({ title = "Losses and efficiency against load", P0, Pk, S, value = 60 }) {
  return curve({
    title,
    x: { label: "Load", unit: "% of rating", min: 0, max: 130, step: 1, value, d: 0 },
    y: { label: "Losses", unit: "kW", min: 0 },
    lines: [
      { f: `${N(P0)}+${N(Pk)}*(t/100)**2`, label: "total losses", color: "dc" },
      { f: N(P0), label: "iron (no-load) losses", color: "mute", dash: true, dot: false }
    ],
    vmarks: [{ v: 100, label: "rated load", color: "mute" }],
    readouts: [
      { l: "Losses at this load", f: `${N(P0)}+${N(Pk)}*(x/100)**2`, d: 1, u: "kW" },
      { l: "Efficiency (power factor 1)", f: `x<=0?0:100*(${N(S * 1e3)}*x/100)/(${N(S * 1e3)}*x/100+${N(P0)}+${N(Pk)}*(x/100)**2)`, d: 2, u: "%" },
      { l: "Best efficiency at", f: N(100 * Math.sqrt(P0 / Pk)), d: 0, u: "% load" }
    ]
  });
}
function faultCurve({ title, S, U, uk, limit, limitLabel, side = "" }) {
  const k2 = N(S / (SQ3 * U));
  return curve({
    title: title || `Short-circuit current on the ${side || fmtKV(U)} side against uk`,
    x: { label: "Short-circuit impedance uk", unit: "%", min: 3, max: 16, step: 0.1, value: uk, d: 1 },
    y: { label: "Fault current", unit: "kA", min: 0 },
    lines: [{ f: `${k2}/(t/100)`, label: "fault current", color: "bad" }],
    hmarks: limit ? [{ v: limit, label: limitLabel, color: "dis" }] : [],
    readouts: [
      { l: "Fault current", f: `${k2}/(x/100)`, d: 1, u: "kA", warn: limit ? `t>${N(limit)}` : void 0 },
      { l: "Fault level", f: `${N(S)}/(x/100)`, d: 0, u: "MVA" },
      { l: "Reactive power taken at full load", f: `${N(S)}*x/100`, d: 2, u: "Mvar" }
    ]
  });
}
function fmtKV(u) {
  return u >= 1 ? `${+u.toFixed(2)} kV` : `${Math.round(u * 1e3)} V`;
}
function withstandCurve({ title = "How long it can carry a fault current", Ik, tk, value }) {
  const c = N(Ik * Ik * tk);
  return curve({
    title,
    x: { label: "Fault current", unit: "kA", min: Math.max(1, Ik / 8), max: Ik * 2, step: 0.5, value: value ?? Ik * 0.6, d: 1 },
    y: { label: "Allowed duration", unit: "s", log: true, min: 0.1, max: 200 },
    lines: [{ f: `${c}/t**2`, label: "withstand limit", color: "dc" }],
    hmarks: [{ v: 1, label: "backup protection clears in about 1 s", color: "data" }],
    vmarks: [{ v: Ik, label: `rated ${N(Ik)} kA`, color: "mute" }],
    readouts: [
      { l: "Allowed duration", f: `${c}/x**2`, d: 2, u: "s", warn: "t<1" },
      { l: "Heat (I\xB2t)", f: "x*x", d: 0, u: "kA\xB2s per s" }
    ]
  });
}
function thermalCurve({ title, In, rise, amb = 30, limit, unit = "A", label = "Current", value, limitLabel }) {
  return curve({
    title: title || "Temperature against current",
    x: { label, unit, min: 0, max: In * 1.4, step: In > 100 ? 10 : 1, value: value ?? In * 0.8, d: 0 },
    y: { label: "Temperature", unit: "\xB0C", min: amb - 5 },
    lines: [{ f: `${N(amb)}+${N(rise)}*(t/${N(In)})**2`, label: "hottest spot", color: "dc" }],
    hmarks: [{ v: limit, label: limitLabel || `limit ${limit} \xB0C`, color: "bad" }],
    vmarks: [{ v: In, label: "rated", color: "mute" }],
    readouts: [
      { l: "Temperature", f: `${N(amb)}+${N(rise)}*(x/${N(In)})**2`, d: 0, u: "\xB0C", warn: `t>${N(limit)}` },
      { l: "Load", f: `100*x/${N(In)}`, d: 0, u: "%" },
      { l: "Losses compared with rated", f: `100*(x/${N(In)})**2`, d: 0, u: "%" }
    ]
  });
}
function insulationBars({ title = "Surge voltage against insulation strength", Um, bil, ures, value = 10 }) {
  const ph = Um * Math.SQRT2 / SQ3;
  const res = `${N(ures)}*(x/10)**0.06`;
  return bars({
    title,
    x: { label: "Lightning surge current in the arrester", unit: "kA", min: 1, max: 40, step: 0.5, value, d: 1 },
    unit: "kV",
    items: [
      { label: "Normal phase voltage (peak)", f: N(ph), color: "mv" },
      { label: "Arrester protection level", f: res, color: "dc" },
      { label: "Insulation withstand (BIL)", f: N(bil), color: "data" }
    ],
    readouts: [
      { l: "Voltage left by the arrester", f: res, d: 0, u: "kV" },
      { l: "Safety margin to the BIL", f: `100*(${N(bil)}/(${res})-1)`, d: 0, u: "%", warn: "t<20" }
    ]
  });
}
function creepageBars({ title = "Creepage distance needed against pollution", Um, have, value = 3 }) {
  const need = `${N(Um)}*[12.7,16,20,25,31][round(x)]`;
  return bars({
    title,
    x: { label: "Site pollution class", unit: "", min: 0, max: 4, step: 1, value, d: 0 },
    unit: "mm",
    items: [
      { label: "Needed at this site", f: need, color: "dc" },
      { label: "Creepage of this insulator", f: N(have), color: "data" }
    ],
    readouts: [
      { l: "Pollution class", f: "['a: very light (desert, mountains)','b: light (farmland)','c: medium (industry, roads)','d: heavy (coast, heavy industry)','e: very heavy (salt spray)'][round(x)]" },
      { l: "Needed", f: need, d: 0, u: "mm", warn: `t>${N(have)}` }
    ]
  });
}
function ctCurve({ title = "What the relay sees: secondary current against primary current", ratio, alf, rated, sec = 5, limitPct = 10 }) {
  const real = `${N(sec)}*t/(1+(t/${N(1.3 * alf)})**6)**(1/6)`;
  return curve({
    title,
    x: { label: "Primary current", unit: `\xD7 ${ratio}`, min: 0, max: alf * 2, step: 0.5, value: alf * 0.5, d: 1 },
    y: { label: "Secondary current", unit: "A", min: 0 },
    lines: [
      { f: `${N(sec)}*t`, label: "ideal", color: "mute", dash: true },
      { f: real, label: "real CT", color: "lv" }
    ],
    vmarks: [{ v: alf, label: `accuracy limit ${alf} \xD7`, color: "dis" }],
    readouts: [
      { l: "Primary current", f: `x*${N(rated)}`, d: 0, u: "A" },
      { l: "Secondary current", f: real.replace(/t/g, "x"), d: 2, u: "A" },
      { l: "Error", f: `100*(1-(${real.replace(/t/g, "x")})/max(${N(sec)}*x,1e-9))`, d: 1, u: "%", warn: `t>${N(limitPct)}` }
    ]
  });
}
function backupCurve({ title = "Backup time against load", usable, unit = "kW", min, max, value, need, needLabel }) {
  return curve({
    title,
    x: { label: "Load", unit, min, max, step: (max - min) / 100, value, d: unit === "A" ? 0 : 1 },
    y: { label: "Backup time", unit: "h", min: 0 },
    lines: [{ f: `${N(usable)}/t`, label: "backup time", color: "data" }],
    hmarks: need ? [{ v: need, label: needLabel || `required ${need} h`, color: "dis" }] : [],
    readouts: [
      { l: "Backup time", f: `${N(usable)}/x`, d: 1, u: "h", warn: need ? `t<${N(need)}` : void 0 },
      { l: "Energy used per hour", f: unit === "A" ? "x" : "x", d: 1, u: unit === "A" ? "Ah" : "kWh" }
    ]
  });
}
function timeline({ title, steps, adj, x, limit, limitLabel, unit = "ms", d = 0 }) {
  return bars({
    title,
    stack: true,
    x,
    unit,
    d,
    items: steps.map((s, i) => ({ label: s[0], f: i === adj ? "x" : N(s[1]), color: s[2], hi: i === adj ? "1" : void 0 })),
    limits: limit ? [{ v: N(limit), label: limitLabel }] : [],
    readouts: [{ l: "Total", f: `x+${N(steps.reduce((a, s, i) => a + (i === adj ? 0 : s[1]), 0))}`, d, u: unit, warn: limit ? `t>${N(limit)}` : void 0 }]
  });
}
var PRC029_VRT = [[0.25, 0.32], [0.5, 1.2], [0.7, 3], [0.9, 6]];
function lvrtCurve({ title = "Voltage dip during a fault and the ride-through rule (NERC PRC-029)", residual = 0.2, value = 0.15, where = "the storage PCS" }) {
  let code = "0.9";
  for (let i = PRC029_VRT.length - 1; i >= 0; i--) code = `t<${N(0.1 + PRC029_VRT[i][1])}?${N(i ? PRC029_VRT[i - 1][0] : 0)}:${code}`;
  code = `t<0.1?0.9:${code}`;
  const band = PRC029_VRT.find(([v]) => residual < v);
  const cross = band ? band[1] : 1e9;
  return curve({
    title,
    x: { label: "Fault clearing time (relay + breaker)", unit: "s", min: 0.05, max: 1.2, step: 0.01, value, d: 2 },
    axis: { label: "Time", unit: "s", min: 0, max: 3.5 },
    y: { label: "Voltage", unit: "pu", min: 0, max: 1.15 },
    lines: [
      { f: code, label: "must ride through above this", color: "dis", dash: true, dot: false, at: 2.2 },
      { f: `t<0.1?1:t<0.1+x?${N(residual)}:min(1,${N(residual)}+(1-${N(residual)})*(t-0.1-x)/0.3)`, label: "voltage at the station", color: "lv", dot: false, at: 3 }
    ],
    readouts: [
      { l: "Fault lasts", f: "x*1000", d: 0, u: "ms" },
      { l: `Does ${where} stay on?`, f: `x<${N(cross)}?'yes, it rides through':'no: it may trip'`, warn: `x>=${N(cross)}` }
    ]
  });
}
function stairs({ title, period, axisMax, ramp, y, unit }) {
  return curve({
    title,
    x: period,
    axis: { label: "Time", unit: "s", min: 0, max: axisMax },
    y: { label: y, unit, min: 0 },
    lines: [
      { f: `min(${N(ramp[1])},max(0,(t-1)*${N(ramp[0])}))`, label: "target", color: "mute", dash: true, dot: false, at: axisMax * 0.75 },
      { f: `min(${N(ramp[1])},max(0,(floor(t/x)*x-1)*${N(ramp[0])}))`, label: "what the plant does", color: "data", dot: false, at: axisMax * 0.2 }
    ],
    readouts: [
      { l: "Largest gap to the target", f: `min(${N(ramp[1])},${N(ramp[0])}*x)`, d: 2, u: unit },
      { l: "Updates per minute", f: "60/x", d: 0 }
    ]
  });
}
function tcc({ title, x, axis, lines, readouts, vmarks, hmarks, ymin = 1e-3, ymax = 1e3 }) {
  return curve({ title, x, axis, y: { label: "Time to open", unit: "s", log: true, min: ymin, max: ymax }, lines, readouts, vmarks, hmarks, at: axis ? "x" : void 0 });
}
var relayCurve = (curve2, td, m) => relayFormula(curve2, td, m);
var fuseT = (ia, k2, i, n2 = 4) => `(${i})>${N(ia * 0.9)}?${N(k2)}*(${N(ia)}/(${i}))**${n2}:1/0`;
function fitRange(s) {
  if (!s) return;
  const step = s.step || 0;
  const snap = (v, up2) => step ? (up2 ? Math.ceil(v / step - 1e-9) : Math.floor(v / step + 1e-9)) * step : v;
  if (s.log && !(s.min > 0)) s.min = (s.max > 0 ? s.max : 1) / 1e3;
  if (!(s.max > s.min)) s.max = s.log ? s.min * 10 : s.min + (Math.abs(s.min) || 1);
  if (s.value == null) return;
  if (!Number.isFinite(s.value)) {
    s.value = s.log ? Math.sqrt(s.min * s.max) : (s.min + s.max) / 2;
    return;
  }
  if (s.value < s.min) s.min = s.log ? s.value / 1.5 : snap(Math.max(s.min >= 0 && s.value >= 0 ? 0 : -Infinity, s.value - (s.max - s.value) * 0.1), false);
  if (s.value > s.max) s.max = s.log ? s.value * 1.5 : snap(s.value + (s.value - s.min) * 0.15, true);
  if (s.log && !(s.min > 0)) s.min = s.value / 10;
  if (!(s.max > s.min)) s.max = s.min + (step || 1);
}

// src/agent/intro/storage.js
var ocv = (s) => `(3.2+0.18*(${s}-0.5)-0.65*exp(-(${s})/0.015)+0.25*exp(-(1-(${s}))/0.02))`;
function pcsLoss(P, eta) {
  const total = P * 1e3 * (1 - eta);
  return { a0: total * 0.11, a1: total * 0.4, a2: total * 0.49 };
}
var STORAGE_INTRO = {
  "battery-container": (p) => {
    const P = p.energyMWh * p.cRate;
    const dod = p.socMax - p.socMin;
    const vNom = p.cellsSeries * 3.2;
    const rackA = P * 1e6 / vNom / p.racks;
    return {
      node: "battery",
      role: `Stores the energy. ${fmt(p.energyMWh, 2)} MWh in ${p.racks} racks of LFP cells; it can give or take about ${fmt(P, 2)} MW (${p.cRate} C). How long the station can hold a power, and how much reserve it can promise the grid operator, both start here.`,
      main: [
        entry(
          "Energy and C-rate",
          `${fmt(p.energyMWh, 2)} MWh at ${p.cRate} C`,
          "Energy sets how long the station can keep up a power; the C-rate sets how much power the cells allow. A grid service is sold as power for a time (for example 2 MW for 2 hours), so both numbers go into every contract with the grid operator.",
          `Hours at a power = usable energy \xF7 power. Here ${fmt(p.energyMWh * dod, 2)} MWh are usable (SOC ${Math.round(p.socMin * 100)}\u2013${Math.round(p.socMax * 100)} %).`,
          curve({
            title: "How long the container can hold a power",
            x: { label: "Power", unit: "MW", min: P * 0.1, max: P * 2, step: 0.01, value: P, d: 2 },
            y: { label: "Time", unit: "h", min: 0 },
            lines: [{ f: `${N(p.energyMWh * dod)}/t`, label: "hours at this power", color: "data" }],
            vmarks: [{ v: P, label: `rated ${p.cRate} C`, color: "mute" }],
            readouts: [
              { l: "Time at this power", f: `${N(p.energyMWh * dod)}/x`, d: 2, u: "h" },
              { l: "C-rate", f: `x/${N(p.energyMWh)}`, d: 2, u: "C", warn: `t>${N(p.cRate)}` },
              { l: "Current per rack", f: `x*1e6/${N(vNom)}/${p.racks}`, d: 0, u: "A" }
            ]
          })
        ),
        entry(
          "State of charge (SOC) window",
          `${Math.round(p.socMin * 100)} \u2026 ${Math.round(p.socMax * 100)} %`,
          "The battery can only give energy it has and take energy it has room for. A station that sells frequency response must be ready to go both ways, so the EMS keeps the SOC near the middle. Near the limits the BMS lowers the allowed power and the station stops following the grid operator.",
          "For services in both directions keep the SOC near 50 %; for peak shaving charge full before the peak.",
          bars({
            title: "Energy ready to give and room to take, at this SOC",
            x: { label: "State of charge", unit: "%", min: 0, max: 100, step: 1, value: Math.round(p.soc * 100), d: 0 },
            unit: "MWh",
            d: 2,
            max: p.energyMWh,
            items: [
              { label: "Can discharge (give to the grid)", f: `max(0,${N(p.energyMWh)}*(x/100-${N(p.socMin)}))`, color: "dis" },
              { label: "Can charge (take from the grid)", f: `max(0,${N(p.energyMWh)}*(${N(p.socMax)}-x/100))`, color: "lv" }
            ],
            readouts: [
              { l: "Hours of discharge at rated power", f: `max(0,${N(p.energyMWh)}*(x/100-${N(p.socMin)}))/${N(P)}`, d: 2, u: "h" },
              { l: "Hours of charge at rated power", f: `max(0,${N(p.energyMWh)}*(${N(p.socMax)}-x/100))/${N(P)}`, d: 2, u: "h" }
            ]
          })
        )
      ],
      parts: {
        rack: entry(
          "Rack voltage against SOC",
          `${fmt(vNom, 0)} V nominal (${p.cellsSeries} cells in series)`,
          "The racks set the DC voltage of the PCS. LFP voltage is flat in the middle and drops fast when the battery is nearly empty. Lower DC voltage means more current for the same power, more losses, and below about 1,000 V the PCS can no longer make full AC voltage, so the station must reduce power.",
          `Rack current = rack power \xF7 rack voltage: about ${fmt(rackA, 0)} A at rated power and nominal voltage.`,
          curve({
            title: "Rack voltage against state of charge (LFP, model)",
            x: { label: "State of charge", unit: "%", min: 0, max: 100, step: 1, value: Math.round(p.soc * 100), d: 0 },
            y: { label: "Rack voltage", unit: "V" },
            lines: [{ f: `${p.cellsSeries}*${ocv("t/100")}`, label: "open-circuit voltage", color: "dc" }],
            hmarks: [{ v: 1e3, label: "lowest PCS DC voltage 1,000 V", color: "bad" }],
            readouts: [
              { l: "Rack voltage", f: `${p.cellsSeries}*${ocv("x/100")}`, d: 0, u: "V" },
              { l: "Cell voltage", f: ocv("x/100"), d: 3, u: "V" },
              { l: "Rack current at rated power", f: `${N(P * 1e6 / p.racks)}/(${p.cellsSeries}*${ocv("x/100")})`, d: 0, u: "A" }
            ]
          })
        ),
        "dc-panel": entry(
          "Current sharing between racks",
          `${p.racks} racks in parallel, ${stdAmps(rackA * 1.6)} A fuse each`,
          "All racks hang on one DC bus. A rack with a lower resistance or a higher SOC carries more current, heats up more and ages faster. If one rack reaches its current limit, the whole container must reduce power, and the grid gets less than the EMS promised.",
          "Racks should be within a few % of each other in SOC and resistance; the BMS balances them when the container is idle.",
          bars({
            title: "Rack currents when the racks are not equal",
            x: { label: "Resistance difference between racks", unit: "%", min: 0, max: 30, step: 1, value: 5, d: 0 },
            unit: "A",
            items: [
              { label: "Strongest rack", f: `${N(rackA)}*(1+x/200)/(1-x/200)`, color: "dc" },
              { label: "Average rack", f: N(rackA), color: "lv" },
              { label: "Weakest rack", f: `${N(rackA)}*(1-x/200)/(1+x/200)`, color: "mv" }
            ],
            limits: [{ v: N(stdAmps(rackA * 1.6)), label: "rack fuse" }, { v: N(rackA * 1.15), label: "rack current limit (BMS)", color: "dis" }],
            readouts: [
              { l: "Imbalance", f: `100*(1-((1-x/200)/(1+x/200))**2)`, d: 0, u: "%" },
              { l: "Container power possible", f: `${N(P)}*min(1,1.15/((1+x/200)/(1-x/200)))`, d: 2, u: "MW", warn: `t<${N(P * 0.999)}` }
            ]
          })
        ),
        bms: entry(
          "Cell voltage accuracy",
          "\xB1 2 mV",
          "The BMS tells the EMS the state of charge, and the EMS tells the grid operator how much reserve is there. LFP voltage hardly changes in the middle (about 0.6 mV per % SOC), so a small voltage error becomes a large SOC error: the station may promise energy it does not have, or keep unused energy in the battery.",
          "In the flat part of the LFP curve, 1 mV of error \u2248 1.7 % of SOC; the BMS corrects it with current counting and full charges.",
          curve({
            title: "SOC error caused by a voltage error (flat LFP region)",
            x: { label: "Voltage measurement error", unit: "mV", min: 0.5, max: 20, step: 0.5, value: 2, d: 1 },
            y: { label: "SOC error", unit: "%", min: 0 },
            lines: [{ f: "t/0.6", label: "SOC error", color: "dis" }],
            hmarks: [{ v: 5, label: "typical EMS reserve margin 5 %", color: "mute" }],
            readouts: [
              { l: "SOC error", f: "x/0.6", d: 1, u: "%", warn: "t>5" },
              { l: "Energy uncertainty", f: `${N(p.energyMWh * 1e3)}*x/0.6/100`, d: 0, u: "kWh" }
            ]
          })
        )
      }
    };
  },
  pcs: (p) => {
    const R = pcsRatings(p);
    const L = pcsLoss(p.pMaxMW, p.eta);
    const vMinNeeded = p.acVoltage * 1.1 * Math.SQRT2 / 0.98;
    return {
      node: "pcs",
      role: `Turns battery DC into grid AC and back: ${fmt(p.pMaxMW, 2)} MW, ${fmt(p.ratedMVA, 2)} MVA at ${p.acVoltage} V. It decides how fast the station reacts, how much reactive power it can give, and how it behaves during grid faults.`,
      main: [
        entry(
          "Apparent power S",
          `${fmt(p.ratedMVA, 2)} MVA (${fmt(p.pMaxMW, 2)} MW active)`,
          "The PCS current limit sets a circle: active power P and reactive power Q together cannot pass S. At full active power there is little room left for reactive power, so a PCS sized a bit above its MW rating can still support the grid voltage while it charges or discharges.",
          "Reactive power still available = \u221A(S\xB2 \u2212 P\xB2).",
          pq({
            title: "P-Q capability: what the PCS can do at the same time",
            S: p.ratedMVA,
            Pmax: p.pMaxMW,
            unit: "MVA",
            x: { label: "Active power (\u2212 charge, + discharge)", unit: "MW", min: -p.pMaxMW, max: p.pMaxMW, step: 0.01, value: p.pMaxMW * 0.6, d: 2 },
            readouts: [
              { l: "Reactive power still available", f: `sqrt(max(0,${N(p.ratedMVA ** 2)}-x*x))`, d: 2, u: "Mvar" },
              { l: "AC current", f: `${N(p.ratedMVA * 1e6)}/(${N(SQ3 * p.acVoltage)})`, d: 0, u: "A at the circle" }
            ]
          })
        ),
        entry(
          "Efficiency",
          `${fmt(p.eta * 100, 1)} % at rated power`,
          `The PCS loses about ${fmt(R.lossKW, 1)} kW at full power, and it pays this twice per cycle: once when charging and once when discharging. At low power the fixed losses (fans, control, magnetising the filter) weigh more, so the EMS should not run many PCS units at very low power.`,
          "Round-trip efficiency of the PCS alone \u2248 efficiency\xB2, about " + fmt(p.eta * p.eta * 100, 1) + " % here.",
          curve({
            title: "PCS losses and efficiency against power",
            x: { label: "Power", unit: "% of rated", min: 2, max: 100, step: 1, value: 50, d: 0 },
            y: { label: "Losses", unit: "kW", min: 0 },
            lines: [{ f: `${N(L.a0)}+${N(L.a1)}*t/100+${N(L.a2)}*(t/100)**2`, label: "losses", color: "dc" }],
            readouts: [
              { l: "Losses", f: `${N(L.a0)}+${N(L.a1)}*x/100+${N(L.a2)}*(x/100)**2`, d: 1, u: "kW" },
              { l: "Efficiency", f: `100*(1-(${N(L.a0)}+${N(L.a1)}*x/100+${N(L.a2)}*(x/100)**2)/(${N(p.pMaxMW * 1e3)}*x/100))`, d: 2, u: "%", warn: "t<96" }
            ]
          })
        ),
        entry(
          "DC voltage window",
          `${p.dcMin} \u2026 ${p.dcMax} V`,
          "To make a sine wave of a given AC voltage the inverter needs a high enough DC voltage. When the battery is low or the grid voltage is high, the PCS runs out of voltage: it must reduce power or stop. This is why the battery voltage window and the transformer ratio are chosen together.",
          `Needed DC \u2248 \u221A2 \xD7 AC line voltage (with space-vector modulation): about ${fmt(vMinNeeded, 0)} V for ${p.acVoltage} V + 10 %.`,
          curve({
            title: "Highest AC voltage the PCS can make from the DC voltage",
            x: { label: "DC voltage", unit: "V", min: Math.round(p.dcMin * 0.8), max: Math.round(p.dcMax * 1.05), step: 5, value: Math.round((p.dcMin + p.dcMax) / 2), d: 0 },
            y: { label: "AC line voltage", unit: "V" },
            lines: [{ f: "t*0.98/sqrt(2)", label: "highest AC voltage", color: "lv" }],
            hmarks: [{ v: p.acVoltage * 1.1, label: `grid voltage + 10 % (${fmt(p.acVoltage * 1.1, 0)} V)`, color: "bad" }, { v: p.acVoltage, label: `rated ${p.acVoltage} V`, color: "mute" }],
            readouts: [
              { l: "Highest AC voltage", f: "x*0.98/sqrt(2)", d: 0, u: "V", warn: `t<${N(p.acVoltage * 1.1)}` },
              { l: "Battery current at full power", f: `${N(p.pMaxMW * 1e6)}/x`, d: 0, u: "A" }
            ]
          })
        )
      ],
      parts: {
        "dc-switch": entry(
          "DC fuses",
          `2 \xD7 ${R.fuseA} A, class aR`,
          "A short circuit on the DC side is fed by the whole battery and has no current zero to stop it. The aR fuses must melt within a few milliseconds, before the IGBTs and the cables are damaged, but they must never blow at the highest normal battery current.",
          "aR fuses protect semiconductors: they are fast at high currents and slow near their rating.",
          tcc({
            title: "How fast the DC fuse melts",
            x: { label: "DC current", unit: "kA", min: R.fuseA / 1e3, max: 80, step: 0.1, log: true, value: 20, d: 1 },
            axis: { label: "DC current", unit: "kA", min: R.fuseA / 1e3, max: 80, log: true },
            lines: [{ f: fuseT(R.fuseA * 1.6 / 1e3, 10, "t", 6), label: "fuse melting time", color: "dc" }],
            vmarks: [{ v: R.Idc / 1e3, label: "highest normal current", color: "data" }],
            readouts: [{ l: "Melting time", f: `1000*(${fuseT(R.fuseA * 1.6 / 1e3, 10, "x", 6)})`, d: 1, u: "ms", inf: "does not melt" }]
          })
        ),
        "dc-link": entry(
          "DC-link capacitance",
          `${fmt(R.Cdc * 1e3, 1)} mF`,
          "The capacitors hold the DC voltage steady while the IGBTs switch thousands of times per second. Too little capacitance gives a wavy DC voltage, which shows up as distorted AC current in the grid; the capacitors also store the energy that carries the PCS through the first milliseconds of a grid fault.",
          "Voltage ripple \u2248 ripple current \xF7 (2\u03C0 \xD7 switching frequency \xD7 C).",
          curve({
            title: "DC voltage ripple against capacitance",
            x: { label: "DC-link capacitance", unit: "mF", min: 2, max: 30, step: 0.5, value: +(R.Cdc * 1e3).toFixed(1), d: 1 },
            y: { label: "Voltage ripple", unit: "V", min: 0 },
            lines: [{ f: `${N(R.Idc * 0.6)}/(2*PI*3000*t/1000)`, label: "ripple", color: "dc" }],
            hmarks: [{ v: p.dcMin * 0.01, label: "1 % of the DC voltage", color: "dis" }],
            readouts: [
              { l: "Ripple", f: `${N(R.Idc * 0.6)}/(2*PI*3000*x/1000)`, d: 1, u: "V", warn: `t>${N(p.dcMin * 0.01)}` },
              { l: "Stored energy", f: `0.5*x/1000*${N(p.dcMax ** 2)}/1000`, d: 1, u: "kJ" }
            ]
          })
        ),
        igbt: entry(
          "Switching frequency",
          "3 kHz",
          "Faster switching makes the AC current smoother (fewer harmonics into the grid, smaller filter), but every switching costs energy, so losses and heat grow. Slower switching saves losses but puts more distortion into the grid and needs a bigger filter.",
          "Switching losses grow about in proportion to the frequency; ripple current falls about in inverse proportion.",
          curve({
            title: "IGBT losses against switching frequency",
            x: { label: "Switching frequency", unit: "kHz", min: 1, max: 10, step: 0.1, value: 3, d: 1 },
            y: { label: "IGBT losses", unit: "kW", min: 0 },
            lines: [
              { f: `${N(R.lossKW * 0.3)}+${N(R.lossKW * 0.25)}*t/3`, label: "total IGBT losses", color: "dc" },
              { f: N(R.lossKW * 0.3), label: "conduction losses", color: "mute", dash: true, dot: false }
            ],
            readouts: [
              { l: "IGBT losses", f: `${N(R.lossKW * 0.3)}+${N(R.lossKW * 0.25)}*x/3`, d: 1, u: "kW" },
              { l: "Current ripple (before the filter)", f: "9/x", d: 1, u: "%" }
            ]
          })
        ),
        "lcl-filter": entry(
          "Filter resonance",
          `${fmt(R.fres, 0)} Hz`,
          "The LCL filter stops the switching frequency from reaching the grid. Above its resonance it blocks harmonics strongly; at the resonance itself it would amplify them, so it is damped and placed well below the switching frequency and well above the harmonics of the grid.",
          "Put the resonance between 10 \xD7 grid frequency and half the switching frequency.",
          curve({
            title: "How much the filter lets through (harmonic current per volt)",
            x: { label: "Switching frequency", unit: "Hz", min: 1e3, max: 1e4, step: 50, value: 3e3, d: 0 },
            axis: { label: "Frequency", unit: "Hz", min: 100, max: 2e4, log: true },
            at: "x",
            y: { label: "Gain", unit: "dB", min: -80, max: 30 },
            lines: [{ f: `-20*log10(t/${N(R.fres)})-20*log10(sqrt((1-(t/${N(R.fres)})**2)**2+(0.3*t/${N(R.fres)})**2))`, label: "filter gain", color: "lv" }],
            hmarks: [{ v: 0, label: "0 dB: passes unchanged", color: "mute" }],
            vmarks: [{ v: R.fres, label: "resonance", color: "dis" }],
            readouts: [{ l: "Damping at the switching frequency", f: `-(-20*log10(x/${N(R.fres)})-20*log10(sqrt((1-(x/${N(R.fres)})**2)**2+(0.3*x/${N(R.fres)})**2)))`, d: 0, u: "dB" }]
          })
        ),
        "ac-breaker": entry(
          "Trip settings",
          `Ir = ${fmt(R.Iac * 1.05, 0)} A, short-time ${fmt(R.Iac * 4, 0)} A`,
          "The AC breaker separates the PCS from the transformer. Its long-time setting lets the PCS run at full current; the short-time and instantaneous settings clear an internal fault fast so the transformer and the other PCS units stay in service.",
          "Long time for overload (seconds to minutes), short time for faults (0.1\u20130.4 s), instantaneous for very large currents.",
          tcc({
            title: "Trip curve of the AC breaker",
            x: { label: "Current", unit: "\xD7 Ir", min: 1.1, max: 30, step: 0.1, log: true, value: 6, d: 1 },
            axis: { label: "Current", unit: "\xD7 Ir", min: 1, max: 30, log: true },
            lines: [{ f: "t<4?120/((t)**2-1):t<12?0.2:0.02", label: "L-S-I trip curve", color: "dc" }],
            readouts: [
              { l: "Current", f: `x*${N(R.Iac * 1.05)}`, d: 0, u: "A" },
              { l: "Time to trip", f: "x<4?120/(x*x-1):x<12?0.2:0.02", d: 2, u: "s" }
            ]
          })
        ),
        controller: entry(
          "Reactive current during a voltage dip",
          "K = 1.5 (grid code setting)",
          "When a fault makes the grid voltage dip, the controller must stay connected and inject reactive current to hold the voltage up. The factor K sets how much reactive current per volt of dip; a higher K helps the grid more but leaves less current for active power.",
          "Reactive current (pu) = K \xD7 (0.9 \u2212 U), limited to about 1.05 pu.",
          curve({
            title: "Reactive current the PCS injects during a dip",
            x: { label: "Factor K", unit: "", min: 1, max: 3, step: 0.1, value: 1.5, d: 1 },
            axis: { label: "Grid voltage", unit: "pu", min: 0, max: 1.1 },
            y: { label: "Reactive current", unit: "pu", min: 0, max: 1.2 },
            lines: [{ f: "t<0.9?min(1.05,x*(0.9-t)):0", label: "reactive current", color: "mv", dot: false }],
            vmarks: [{ v: 0.9, label: "dip starts below 0.9 pu", color: "mute" }],
            readouts: [
              { l: "At a dip to 0.5 pu", f: "min(1.05,x*0.4)", d: 2, u: "pu" },
              { l: "Reactive current", f: `min(1.05,x*0.4)*${N(R.Iac)}`, d: 0, u: "A" }
            ]
          })
        ),
        cooling: entry(
          "Cooling and ambient temperature",
          `${fmt(R.lossKW, 1)} kW of heat at full power`,
          "All PCS losses become heat that the fans must carry away. On a hot day the air is warmer, so the PCS must reduce its current to protect the IGBTs: the station can then give less power to the grid exactly when demand for air conditioning is highest.",
          "Typical derating: full power up to 45 \xB0C, then about 2 % less per \xB0C.",
          curve({
            title: "Power the PCS can give against air temperature",
            x: { label: "Ambient temperature", unit: "\xB0C", min: 0, max: 60, step: 1, value: 35, d: 0 },
            y: { label: "Available power", unit: "MW", min: 0 },
            lines: [{ f: `${N(p.pMaxMW)}*min(1,max(0,1-0.02*(t-45)))`, label: "available power", color: "dc" }],
            readouts: [
              { l: "Available power", f: `${N(p.pMaxMW)}*min(1,max(0,1-0.02*(x-45)))`, d: 2, u: "MW", warn: `t<${N(p.pMaxMW * 0.999)}` },
              { l: "Air flow needed at full power", f: N(R.airflow), d: 0, u: "m\xB3/h" }
            ]
          })
        )
      }
    };
  },
  "mv-skid": (p) => {
    const R = pcsRatings({ pMaxMW: p.pcsMW, ratedMVA: p.pcsMW * 1.1, acVoltage: 690, dcMin: p.dcMin, dcMax: p.dcMax, eta: p.eta, depth: 0.9 });
    const Imv = p.ratedMVA * 1e6 / (SQ3 * p.mvVoltage);
    const uk = p.ratedMVA > 4 ? 8 : 7;
    const P0 = p.ratedMVA * 1e3 * 8e-4;
    const Pk = p.pMaxMW * 1e3 * (1 - p.eta) - P0;
    const maxChain = Math.floor(p.rmuCurrent / Imv);
    return {
      node: ["pcs", "transformer"],
      role: `${p.pcsCount} PCS units, a ${fmt(p.ratedMVA, 2)} MVA transformer and loop-feed MV switchgear on one skid: battery DC in, ${N(p.mvVoltage / 1e3)} kV AC out. Several skids are chained on one cable through their RMUs.`,
      main: [
        entry(
          "Rating of the skid",
          `${fmt(p.pMaxMW, 2)} MW / ${fmt(p.ratedMVA, 2)} MVA`,
          "Like one big PCS, the skid can give active and reactive power inside a circle. The transformer is sized a bit above the MW rating so the station can still support the grid voltage at full power.",
          "Reactive power still available = \u221A(S\xB2 \u2212 P\xB2).",
          pq({
            title: "P-Q capability of the skid",
            S: p.ratedMVA,
            Pmax: p.pMaxMW,
            unit: "MVA",
            x: { label: "Active power (\u2212 charge, + discharge)", unit: "MW", min: -p.pMaxMW, max: p.pMaxMW, step: 0.01, value: p.pMaxMW * 0.8, d: 2 },
            readouts: [
              { l: "Reactive power still available", f: `sqrt(max(0,${N(p.ratedMVA ** 2)}-x*x))`, d: 2, u: "Mvar" },
              { l: "MV current", f: `abs(x)*1e6/${N(SQ3 * p.mvVoltage)}`, d: 1, u: "A" }
            ]
          })
        ),
        entry(
          "Efficiency PCS + transformer",
          `${fmt(p.eta * 100, 1)} %`,
          "Every MWh that goes into the battery and comes back passes the PCS and the transformer twice. The transformer iron losses are there 24 hours a day, even when the station idles.",
          "Round trip of the skid alone \u2248 efficiency\xB2 = " + fmt(p.eta * p.eta * 100, 1) + " %.",
          lossCurve({ P0: P0 + p.pMaxMW * 1e3 * (1 - p.eta) * 0.1, Pk: Pk * 0.9, S: p.pMaxMW, title: "Skid losses and efficiency against load" })
        )
      ],
      parts: {
        pcs: entry(
          "DC voltage window",
          `${p.dcMin} \u2026 ${p.dcMax} V`,
          "Each PCS must make 690 V AC from the battery voltage. When the battery is nearly empty its voltage is low, so the PCS needs more current for the same power and may have to limit power.",
          "Battery current = power \xF7 DC voltage: lowest voltage, highest current.",
          curve({
            title: "Battery current of one PCS against DC voltage",
            x: { label: "DC voltage", unit: "V", min: p.dcMin, max: p.dcMax, step: 5, value: Math.round((p.dcMin + p.dcMax) / 2), d: 0 },
            y: { label: "DC current at full power", unit: "A", min: 0 },
            lines: [{ f: `${N(p.pcsMW * 1e6)}/t`, label: "DC current", color: "dc" }],
            readouts: [
              { l: "DC current", f: `${N(p.pcsMW * 1e6)}/x`, d: 0, u: "A" },
              { l: "Highest AC voltage possible", f: "x*0.98/sqrt(2)", d: 0, u: "V", warn: "t<759" }
            ]
          })
        ),
        transformer: entry(
          "Short-circuit impedance uk",
          `${uk} %`,
          `The skid transformer limits the fault current that the ${N(p.mvVoltage / 1e3)} kV network can push into a PCS fault (and the PCS into a cable fault). A higher uk lowers the fault current but costs voltage drop and reactive power at full load.`,
          "Fault current \u2248 rated current \xF7 uk.",
          faultCurve({ S: p.ratedMVA / p.pcsCount, U: 0.69, uk, limit: 65, limitLabel: "AC breaker 65 kA", side: "690 V (one LV winding)" })
        ),
        rmu: entry(
          "MV switch rated current and the cable chain",
          `${p.rmuCurrent} A`,
          `Skids are chained: the MV switchgear of the first skid carries the current of every skid behind it. With ${fmt(Imv, 1)} A per skid, up to ${maxChain} skids could share one cable by the MV switch rating, but the cable usually sets a lower limit.`,
          "Current in the first MV switch = number of skids \xD7 current per skid.",
          bars({
            title: "Current through the first MV switch of a chain",
            x: { label: "Skids on one cable", unit: "", min: 1, max: Math.max(8, maxChain + 2), step: 1, value: 4, d: 0 },
            unit: "A",
            items: [{ label: "Current in the first MV switch", f: `x*${N(Imv)}`, color: "mv" }, { label: "Current of one skid", f: N(Imv), color: "lv" }],
            limits: [{ v: N(p.rmuCurrent), label: `MV switch rating ${p.rmuCurrent} A` }],
            readouts: [
              { l: "Power on this cable", f: `x*${N(p.pMaxMW)}`, d: 1, u: "MW" },
              { l: "Load of the first MV switch", f: `100*x*${N(Imv)}/${p.rmuCurrent}`, d: 0, u: "%", warn: "t>100" }
            ]
          })
        )
      }
    };
  },
  "dc-combiner": (p) => {
    const fuseA = stdAmps(p.ratedCurrent / p.inputs * 1.25);
    const Pmax = p.ratedCurrent * p.vMin / 1e6;
    return {
      node: "combiner",
      role: `Joins ${p.inputs} battery outputs on one DC busbar (${p.ratedCurrent} A) so one PCS can use several containers. It decides how much DC power can be collected and keeps a faulty container from pulling down the others.`,
      main: [
        entry(
          "Busbar rated current",
          `${p.ratedCurrent} A`,
          "The power the PCS can take from the batteries is current \xD7 voltage. At a low battery voltage the same power needs more current, so the busbar rating limits the power exactly when the batteries are nearly empty.",
          `At the lowest voltage (${p.vMin} V) the busbar allows ${fmt(Pmax, 2)} MW.`,
          bars({
            title: "Busbar current for a DC power",
            x: { label: "DC power", unit: "MW", min: 0.2, max: Pmax * 1.6, step: 0.05, value: Pmax * 0.8, d: 2 },
            unit: "A",
            items: [
              { label: `At the highest voltage (${p.vMax} V)`, f: `x*1e6/${p.vMax}`, color: "lv" },
              { label: `At nominal voltage (${p.voltage} V)`, f: `x*1e6/${p.voltage}`, color: "dc" },
              { label: `At the lowest voltage (${p.vMin} V)`, f: `x*1e6/${p.vMin}`, color: "bad" }
            ],
            limits: [{ v: N(p.ratedCurrent), label: `rating ${p.ratedCurrent} A` }],
            readouts: [{ l: "Load at the lowest voltage", f: `100*x*1e6/${p.vMin}/${p.ratedCurrent}`, d: 0, u: "%", warn: "t>100" }]
          })
        ),
        entry(
          "Voltage match before connecting",
          `${p.inputs} containers in parallel`,
          "Containers at different SOC have different voltages. Closing an input switch connects them through very small resistances, so a large current flows from the fuller to the emptier container until the voltages meet. Too large a difference blows the fuse or stresses the cells.",
          "Inrush current \u2248 voltage difference \xF7 (resistance of both containers); keep the difference within a few volts.",
          curve({
            title: "Current between two containers when they are connected",
            x: { label: "Voltage difference", unit: "V", min: 0, max: 60, step: 0.5, value: 8, d: 1 },
            y: { label: "Current", unit: "A", min: 0 },
            lines: [{ f: "t/0.02", label: "current between containers", color: "dc" }],
            hmarks: [{ v: fuseA, label: `input fuse ${fuseA} A`, color: "bad" }],
            readouts: [{ l: "Current between containers", f: "x/0.02", d: 0, u: "A", warn: `t>${N(fuseA)}` }]
          })
        )
      ],
      parts: {
        fuses: entry(
          "Fuse rating",
          `${fuseA} A gBat`,
          "If one container has an internal short circuit, all the others feed into it. The fuse of that input must open fast enough to save the healthy containers and the busbar, while it lets the normal current pass all day.",
          "gBat fuses are made for the high, fast-rising currents of batteries.",
          tcc({
            title: "Melting time of one input fuse",
            x: { label: "Fault current", unit: "kA", min: fuseA / 1e3, max: 60, step: 0.1, log: true, value: 10, d: 1 },
            axis: { label: "Current", unit: "kA", min: fuseA / 1e3, max: 60, log: true },
            lines: [{ f: fuseT(fuseA * 2 / 1e3, 10, "t"), label: "melting time", color: "dc" }],
            vmarks: [{ v: p.ratedCurrent / p.inputs / 1e3, label: "normal input current", color: "data" }],
            readouts: [{ l: "Melting time", f: fuseT(fuseA * 2 / 1e3, 10, "x"), d: 3, u: "s", inf: "does not melt" }]
          })
        ),
        busbar: entry(
          "Temperature rise of the busbar",
          `\u2264 30 K at ${p.ratedCurrent} A`,
          "Busbar losses grow with the square of the current. A busbar that runs hot ages its supports and joints; a loose joint gets hotter still, which is the most common cause of fires in DC cabinets.",
          "Twice the current gives four times the heat.",
          thermalCurve({ title: "Busbar temperature against current", In: p.ratedCurrent, rise: 30, amb: 40, limit: 70, limitLabel: "temperature limit 70 \xB0C (40 \xB0C + 30 K)" })
        ),
        "dc-switch": entry(
          "Short-time withstand",
          "50 kA for 1 s",
          "Before the fuses open, the fault current also flows through the main switch. It must survive the forces and the heat of that current without welding shut, so the container can be isolated afterwards.",
          "Allowed time = rated current\xB2 \xD7 rated time \xF7 fault current\xB2.",
          withstandCurve({ Ik: 50, tk: 1, value: 30 })
        ),
        monitor: entry(
          "Imbalance alarm",
          "10 %",
          "The monitor compares the currents of the inputs. A container that carries much less current than the others is getting weak or has a blown fuse; one that carries much more ages faster. The EMS lowers the power or plans maintenance before the station loses capacity.",
          "Alarm when (highest \u2212 lowest) \xF7 highest exceeds 10 %.",
          bars({
            title: "Input currents with a resistance difference",
            x: { label: "Resistance difference between containers", unit: "%", min: 0, max: 40, step: 1, value: 6, d: 0 },
            unit: "A",
            items: [
              { label: "Highest input", f: `${N(p.ratedCurrent / p.inputs * 0.75)}*(1+x/200)/(1-x/200)`, color: "dc" },
              { label: "Lowest input", f: `${N(p.ratedCurrent / p.inputs * 0.75)}*(1-x/200)/(1+x/200)`, color: "mv" }
            ],
            readouts: [{ l: "Imbalance", f: "100*(1-((1-x/200)/(1+x/200))**2)", d: 1, u: "%", warn: "t>10" }]
          })
        )
      }
    };
  }
};

// src/agent/intro/grid.js
var topOil = (K2, R, n2 = 0.8, rise = 55) => `${N(rise)}*((1+${N(R)}*(${K2})**2)/(1+${N(R)}))**${n2}`;
var hotSpot = (K2, R, n2, rise) => `(30+${topOil(K2, R, n2, rise)}+23*(${K2})**1.6)`;
function ngrEntry(n2, lvKV) {
  const X1 = N(n2.X1);
  const X0 = N(n2.X0);
  const V = N(n2.Vph / 1e3);
  const reactor = n2.kind === "reactor";
  const den = (v) => reactor ? `(${N(2 * n2.X1 + n2.X0)}+3*${v})` : `sqrt(9*${v}*${v}+${N((2 * n2.X1 + n2.X0) ** 2)})`;
  const factor = (v) => reactor ? `sqrt(3)*sqrt(((${X0}+3*${v})/${X1})**2+(${X0}+3*${v})/${X1}+1)/((${X0}+3*${v})/${X1}+2)` : `sqrt((-4.5*${v}+${N(0.866 * n2.X0 + 1.732 * n2.X1)})**2+(-2.598*${v}-${N(1.5 * n2.X0)})**2)/${den(v)}`;
  const max = reactor ? Math.max(2, Math.ceil(n2.X1 * 4)) : Math.ceil(n2.Vph / 150 / 10) * 10;
  const If = n2.If >= 1e3 ? `${fmt(n2.If / 1e3, 1)} kA` : `${fmt(n2.If, 0)} A`;
  return entry(
    reactor ? "Neutral grounding reactor" : "Neutral grounding resistor",
    `${fmt(n2.ohms, n2.ohms < 10 ? 2 : 1)} \u03A9: ${If}, healthy phases ${fmt(n2.factor, 2)} \xD7 normal`,
    reactor ? `The ${fmt(lvKV, 1)} kV collection system is grounded at the main transformer's star point (X0) through a reactor: the usual North American design for storage and renewable plants, because the PCS cannot ground the system. A larger reactor lowers the ground-fault current (smaller cable shields, less damage), but the healthy phases rise higher; above X0/X1 = 3 the system is no longer effectively grounded and the arresters and PCS see a large overvoltage.` : `A resistor at the star point (X0) limits a ground fault to a few hundred amperes: little damage at the fault, but the healthy phases rise almost to the line-to-line voltage, so the arresters and cables must be rated for it.`,
    "Effectively grounded (IEEE C62.92.1) when X0/X1 \u2264 3 and R0/X1 \u2264 1: the healthy phases stay below about 1.39 \xD7 normal.",
    curve({
      title: `Healthy-phase voltage during a ground fault against the neutral ${n2.kind}`,
      x: { label: reactor ? "Neutral reactor" : "Neutral resistor", unit: "\u03A9", min: 0, max, step: reactor ? 0.01 : 0.5, value: Number(n2.ohms.toFixed(2)), d: 2 },
      y: { label: "Healthy-phase voltage", unit: "\xD7 normal", min: 1, max: 1.8 },
      lines: [{ f: factor("t"), label: "healthy phases", color: "mv" }],
      hmarks: [{ v: 1.39, label: "1.39: effectively grounded limit", color: "dis" }],
      readouts: [
        { l: "Ground-fault current", f: `3*${V}/${den("x")}`, d: 2, u: "kA" },
        ...reactor ? [{ l: "X0/X1", f: `(${X0}+3*x)/${X1}`, d: 2, warn: "t>3" }] : [{ l: "R0/X1", f: `3*x/${X1}`, d: 1, warn: "t>1" }],
        { l: "Healthy phases", f: factor("x"), d: 2, u: "\xD7 normal", warn: "t>1.39" },
        { l: "Healthy-phase voltage", f: `${factor("x")}*${V}`, d: 1, u: "kV" }
      ]
    })
  );
}
var GRID_INTRO = {
  transformer: (p) => {
    const T2 = transformerRatings(p);
    const e = T2.e;
    const R = e.loadLossKW / e.noLoadKW;
    const lvKV = p.lvVoltage / 1e3;
    const hvKV = p.hvVoltage / 1e3;
    const big = p.hvVoltage > 52e3;
    const tapOn = big || p.ratedMVA >= 20;
    const n2 = /^ON/.test(p.cooling) ? 0.8 : 0.9;
    const split = p.lvWindings === 2;
    const Z = splitImpedances(p);
    const ukF = split ? Z.half : p.uk;
    const ikLV = p.ratedMVA / (SQ3 * lvKV * ukF);
    const halfWhat = big ? "busbar section" : "PCS";
    const MN = mvNeutral(p) || mvNeutral({ ...p, ratedMVA: 100, hvVoltage: 138e3, lvVoltage: 34500, lvWindings: 1, uk: 0.12, vectorGroup: "YNyn0d1", lvNeutral: "reactor", ngrOhms: 0 });
    return {
      node: big ? "main-tx" : "transformer",
      role: `Steps the voltage from ${fmtV(p.lvVoltage)} to ${fmtV(p.hvVoltage)} (${fmt(p.ratedMVA, 1)} MVA). Higher voltage means less current for the same power, so the cables and the network carry the station's power with small losses. Its impedance also sets how much fault current flows and how much the voltage drops.`,
      main: [
        entry(
          "Rated power and load",
          `${fmt(p.ratedMVA, 1)} MVA, ${p.cooling}`,
          "The rating is set by temperature: losses heat the windings, and paper insulation ages twice as fast for every 6 K above 98 \xB0C at the hottest spot. The station can overload the transformer for a short time (a peak), but a long overload shortens its life.",
          "Relative ageing = 2^((hot spot \u2212 98 \xB0C) \xF7 6). Ageing 1 = normal life.",
          curve({
            title: "Hot-spot temperature against load (30 \xB0C air)",
            x: { label: "Load", unit: "% of rating", min: 0, max: 150, step: 1, value: 100, d: 0 },
            y: { label: "Temperature", unit: "\xB0C", min: 20 },
            lines: [
              { f: hotSpot("t/100", R, n2, 55), label: "winding hot spot", color: "dc" },
              { f: `30+${topOil("t/100", R, n2, 55)}`, label: "top oil", color: "dis", dash: true }
            ],
            hmarks: [{ v: 98, label: "98 \xB0C: normal ageing", color: "data" }, { v: 140, label: "140 \xB0C: emergency limit", color: "bad" }],
            readouts: [
              { l: "Hot spot", f: hotSpot("x/100", R, n2, 55), d: 0, u: "\xB0C", warn: "t>98" },
              { l: "Relative ageing", f: `2**((${hotSpot("x/100", R, n2, 55)}-98)/6)`, d: 2, u: "\xD7 normal", warn: "t>1" }
            ]
          })
        ),
        entry(
          "Short-circuit impedance uk",
          `${fmt(p.uk * 100, 1)} %`,
          "uk is the voltage, in % of rated, that drives rated current through the transformer when its other side is shorted. It limits the fault current that the breakers must interrupt, but it also causes voltage drop and reactive power demand at full load.",
          split ? `Fault on one LV half: current \u2248 full-rating current \xF7 (uk \xD7 (1 + Kf/4)) = ${fmt(T2.Ilv, 0)} A \xF7 ${fmt(Z.half, 3)} \u2248 ${fmt(ikLV, 1)} kA on the ${fmtV(p.lvVoltage)} side.` : `Fault current \u2248 rated current \xF7 uk: ${fmt(T2.Ilv, 0)} A \xF7 ${fmt(p.uk, 2)} \u2248 ${fmt(T2.Ilv / p.uk / 1e3, 1)} kA on the ${fmtV(p.lvVoltage)} side.`,
          faultCurve({ S: split ? p.ratedMVA / 2 : p.ratedMVA, U: lvKV, uk: split ? Z.half / 2 * 100 : p.uk * 100, limit: lvKV < 1 ? 65 : lvKV <= 40.5 ? 31.5 : 40, limitLabel: lvKV < 1 ? "LV breaker 65 kA" : `switchgear ${lvKV <= 40.5 ? 31.5 : 40} kA`, side: fmtV(p.lvVoltage) + (split ? " (one LV half)" : "") })
        ),
        entry(
          "Losses",
          `no-load ${fmt(e.noLoadKW, 1)} kW, load ${fmt(e.loadLossKW, 1)} kW`,
          "Iron losses are there all day, even when the battery idles; copper losses grow with the square of the load. For a storage station that idles many hours, low no-load losses save more energy than low load losses.",
          `No-load losses over a year: ${fmt(e.noLoadKW * 8760 / 1e3, 0)} MWh, paid even if the station never runs.`,
          lossCurve({ P0: e.noLoadKW, Pk: e.loadLossKW, S: p.ratedMVA })
        )
      ],
      parts: {
        core: entry(
          "Flux density",
          "1.7 T at rated voltage",
          "The core carries the magnetic flux, which follows the voltage. If the grid voltage rises (or the frequency falls), the core nears saturation: the magnetising current rises steeply, is full of harmonics, and the core heats up. When the transformer is switched on it can draw an inrush current of 8\u201312 \xD7 rated current for a few hundred milliseconds.",
          "Flux \u221D voltage \xF7 frequency. Keep U/f below about 1.1 pu for a long time.",
          curve({
            title: "Magnetising current against voltage (overexcitation)",
            x: { label: "Voltage", unit: "pu", min: 0.85, max: 1.3, step: 0.01, value: 1, d: 2 },
            y: { label: "Magnetising current", unit: "% of rated current", min: 0 },
            lines: [{ f: "0.3*exp(9*(t-1))*t", label: "magnetising current", color: "mv" }],
            vmarks: [{ v: 2 / 1.7, label: "core near saturation (2.0 T)", color: "bad" }],
            readouts: [
              { l: "Flux density", f: "1.7*x", d: 2, u: "T", warn: "t>1.9" },
              { l: "Magnetising current", f: "0.3*exp(9*(x-1))*x", d: 2, u: "%" },
              { l: "No-load losses", f: `${N(e.noLoadKW)}*x*x`, d: 1, u: "kW" }
            ]
          })
        ),
        "lv-winding": split ? entry(
          "Split factor Kf",
          `Kf ${fmt(Z.kf, 1)}: ${fmt(Z.half * 100, 1)} % to one half, ${fmt(Z.between * 100, 1)} % between the halves`,
          `The LV winding is split into two halves, one above the other, each with its own ${halfWhat}. Both halves face the same HV winding, so each one sees the grid through a normal impedance, but they are only loosely coupled to each other. A short circuit on one half draws less current than on a common winding, and the voltage of the other half hardly drops, so its ${halfWhat} keeps running. The split factor Kf (impedance between the halves \xF7 uk) measures this: 0 would be one common winding, 4 two fully separate transformers.`,
          "HV to one half: uk \xD7 (1 + Kf/4); between the halves: Kf \xD7 uk; voltage left on the healthy half: (Kf/2) \xF7 (1 + Kf/4).",
          curve({
            title: "A short circuit on one LV half: what the other half sees",
            x: { label: "Split factor Kf", unit: "", min: 1, max: 4, step: 0.1, value: Z.kf, d: 1 },
            y: { label: "Per cent", unit: "%", min: 0, max: 105 },
            lines: [
              { f: "100*(t/2)/(1+t/4)", label: "voltage left on the healthy half", color: "lv" },
              { f: "100/(1+t/4)", label: "fault current, % of a common winding", color: "bad" }
            ],
            hmarks: [{ v: 90, label: `the ${halfWhat} keeps running above 90 %`, color: "dis" }],
            vmarks: [{ v: Z.kf, label: "this transformer", color: "mute" }],
            readouts: [
              { l: "Voltage left on the healthy half", f: "100*(x/2)/(1+x/4)", d: 0, u: "%", warn: "t<90" },
              { l: "Fault current at one half", f: `${N(p.ratedMVA / (SQ3 * lvKV * p.uk))}/(1+x/4)`, d: 1, u: "kA" },
              { l: "Impedance HV to one half", f: `${N(p.uk * 100)}*(1+x/4)`, d: 1, u: "%" },
              { l: "Impedance between the halves", f: `${N(p.uk * 100)}*x`, d: 1, u: "%" }
            ]
          })
        ) : entry(
          "Rated current",
          `${fmt(T2.Ilv, 0)} A`,
          "The LV winding carries the PCS current. Its temperature sets how long the transformer can carry an overload.",
          "Copper losses \u221D current\xB2: 20 % more current means 44 % more heat.",
          curve({
            title: "Winding hot spot against current",
            x: { label: "Current", unit: "A", min: 0, max: Math.round(T2.Ilv / (p.lvWindings || 1) * 1.5), step: 10, value: Math.round(T2.Ilv / (p.lvWindings || 1)), d: 0 },
            y: { label: "Temperature", unit: "\xB0C", min: 20 },
            lines: [{ f: hotSpot(`t/${N(T2.Ilv / (p.lvWindings || 1))}`, R, n2, 55), label: "hot spot", color: "dc" }],
            hmarks: [{ v: 98, label: "normal ageing", color: "data" }, { v: 140, label: "emergency limit", color: "bad" }],
            readouts: [
              { l: "Hot spot", f: hotSpot(`x/${N(T2.Ilv / (p.lvWindings || 1))}`, R, n2, 55), d: 0, u: "\xB0C", warn: "t>98" },
              { l: "Load", f: `100*x/${N(T2.Ilv / (p.lvWindings || 1))}`, d: 0, u: "%" }
            ]
          })
        ),
        "hv-winding": entry(
          "Load losses",
          `${fmt(e.loadLossKW, 1)} kW at ${fmt(T2.Ihv, 1)} A`,
          `The HV winding links the station to the ${fmtV(p.hvVoltage)} network. Its turns ratio to the LV winding fixes the voltage ratio, its insulation (BIL ${T2.bilHV} kV) must survive lightning surges from the network, and its resistance gives about half of the load losses.`,
          "Load losses at part load = rated load losses \xD7 (current \xF7 rated current)\xB2.",
          curve({
            title: "Load losses against HV current",
            x: { label: "HV current", unit: "A", min: 0, max: +(T2.Ihv * 1.4).toFixed(1), step: 0.5, value: +(T2.Ihv * 0.7).toFixed(1), d: 1 },
            y: { label: "Load losses", unit: "kW", min: 0 },
            lines: [{ f: `${N(e.loadLossKW)}*(t/${N(T2.Ihv)})**2`, label: "load losses (all phases)", color: "dc" }],
            vmarks: [{ v: T2.Ihv, label: "rated", color: "mute" }],
            readouts: [
              { l: "Load losses", f: `${N(e.loadLossKW)}*(x/${N(T2.Ihv)})**2`, d: 1, u: "kW" },
              { l: "Power through", f: `${N(SQ3 * hvKV)}*x/1000`, d: 2, u: "MVA" }
            ]
          })
        ),
        "tap-changer": entry(
          "Tap range",
          "\xB12 \xD7 2.5 %",
          `The grid voltage is not always the same. The tap changer adds or removes HV turns so the PCS side stays near ${fmtV(p.lvVoltage)}. ${tapOn ? "This on-load tap changer moves while the transformer carries current." : "This off-circuit tap changer may only be moved with the transformer switched off, so its position is chosen for the usual grid voltage."}`,
          "One tap = 2.5 % of voltage. Raising the HV turns lowers the LV voltage.",
          bars({
            title: `${fmtV(p.lvVoltage)} side voltage at each tap, for the grid voltage you set`,
            x: { label: "Grid voltage", unit: "kV", min: +(hvKV * 0.9).toFixed(1), max: +(hvKV * 1.1).toFixed(1), step: +(hvKV / 200).toFixed(2), value: hvKV, d: 1 },
            unit: lvKV < 1 ? "V" : "kV",
            d: lvKV < 1 ? 0 : 2,
            max: (lvKV < 1 ? p.lvVoltage : lvKV) * 1.25,
            items: [-2, -1, 0, 1, 2].map((k2) => ({
              label: `Tap ${k2 + 3} (${k2 > 0 ? "+" : ""}${(k2 * 2.5).toFixed(1)} %)`,
              f: `${N(lvKV < 1 ? p.lvVoltage : lvKV)}*x/(${N(hvKV)}*(1+${N(k2 * 0.025)}))`,
              color: "lv",
              hi: `abs(x/(${N(hvKV)}*(1+${N(k2 * 0.025)}))-1)<=0.0126`
            })),
            limits: [{ v: N((lvKV < 1 ? p.lvVoltage : lvKV) * 1.1), label: "+10 %" }, { v: N((lvKV < 1 ? p.lvVoltage : lvKV) * 0.9), label: "\u221210 %", color: "dis" }],
            readouts: [{ l: "Best tap", f: `'tap '+(min(5,max(1,round((x/${N(hvKV)}-1)/0.025)+3)))`, d: 0 }]
          })
        ),
        "hv-bushing": entry(
          "Insulation level",
          `Um ${fmt(T2.umHV / 1e3, 1)} kV, BIL ${T2.bilHV} kV`,
          "The bushing takes the HV conductor through the grounded tank lid. Lightning surges on the line can reach many times the normal voltage; the surge arresters cut them down, and the bushing insulation (BIL) must withstand what is left with a safety margin.",
          "Keep the BIL at least 20 % above the arrester protection level.",
          insulationBars({ Um: T2.umHV / 1e3, bil: T2.bilHV, ures: big ? hvKV * 2.4 : 1.38 * hvKV * 1.25 / SQ3 * 2.6 })
        ),
        "lv-bushing": entry(
          "Rated current",
          `${stdAmps(T2.Ilv * 1.25)} A`,
          "The LV bushings carry the full PCS current. Every bolted joint has a small contact resistance; at thousands of amperes even a few micro-ohms make real heat, and a loose joint can overheat and fail.",
          "Heat in a joint = current\xB2 \xD7 contact resistance.",
          curve({
            title: "Heat in one bolted joint against current",
            x: { label: "Current", unit: "A", min: 0, max: Math.round(T2.Ilv * 1.3), step: 10, value: Math.round(T2.Ilv * 0.8), d: 0 },
            y: { label: "Heat in the joint", unit: "W", min: 0 },
            lines: [
              { f: "t*t*10e-6", label: "good joint (10 \xB5\u03A9)", color: "data" },
              { f: "t*t*50e-6", label: "loose joint (50 \xB5\u03A9)", color: "bad" }
            ],
            readouts: [
              { l: "Good joint", f: "x*x*10e-6", d: 0, u: "W" },
              { l: "Loose joint", f: "x*x*50e-6", d: 0, u: "W", warn: "t>150" }
            ]
          })
        ),
        radiators: entry(
          "Cooling",
          `${p.cooling}: ${fmt(e.loadLossKW + e.noLoadKW, 1)} kW of heat at rated load`,
          "Radiators carry the heat of the losses to the air. With fans (ONAF) the same transformer can carry about 25\u201330 % more power, because the heat leaves faster. A hot day or blocked radiators means less power for the grid.",
          "Fans switch on at a set oil temperature, so the transformer runs quietly at low load.",
          curve({
            title: "Top-oil temperature with and without fans (30 \xB0C air)",
            x: { label: "Load", unit: "% of ONAN rating", min: 0, max: 140, step: 1, value: 100, d: 0 },
            y: { label: "Top-oil temperature", unit: "\xB0C", min: 20 },
            lines: [
              { f: `30+${topOil("t/100", R, 0.8, 55)}`, label: "natural air (ONAN)", color: "dc" },
              { f: `30+${topOil("t/130", R, 0.9, 55)}`, label: "fans on (ONAF)", color: "lv" }
            ],
            hmarks: [{ v: 90, label: "top-oil alarm 90 \xB0C", color: "bad" }],
            readouts: [
              { l: "Top oil, natural air", f: `30+${topOil("x/100", R, 0.8, 55)}`, d: 0, u: "\xB0C", warn: "t>90" },
              { l: "Top oil, fans on", f: `30+${topOil("x/130", R, 0.9, 55)}`, d: 0, u: "\xB0C", warn: "t>90" }
            ]
          })
        ),
        conservator: entry(
          "Oil volume",
          `${fmt(T2.oilT, 1)} t of oil (${fmt(T2.oilT * 1e3 / 0.88 * GAL, 0)} gal)`,
          "Oil expands when it warms up. The conservator gives it room, so the tank stays full at all temperatures. Its Buchholz relay catches gas from an internal fault and trips the transformer within about 0.1 s, before an arc can burst the tank; the station then leaves the grid.",
          "Mineral oil expands about 0.075 % per \xB0C.",
          curve({
            title: "Oil level in the conservator against oil temperature",
            x: { label: "Average oil temperature", unit: "\xB0C", min: -25, max: 105, step: 1, value: 50, d: 0 },
            y: { label: "Conservator level", unit: "%", min: -10, max: 110 },
            lines: [{ f: `40+100*${N(T2.oilT * 1e3 / 0.88)}*0.00075*(t-20)/${N(T2.oilT * 1e3 / 0.88 * 0.1)}`, label: "oil level", color: "dis" }],
            hmarks: [{ v: 100, label: "high level", color: "bad" }, { v: 0, label: "low level alarm", color: "bad" }],
            readouts: [
              { l: "Oil volume change from 20 \xB0C", f: `${N(T2.oilT * 1e3 / 0.88 * GAL)}*0.00075*(x-20)`, d: 0, u: "gal" },
              { l: "Conservator level", f: `40+100*${N(T2.oilT * 1e3 / 0.88)}*0.00075*(x-20)/${N(T2.oilT * 1e3 / 0.88 * 0.1)}`, d: 0, u: "%", warn: "t>100||t<0" }
            ]
          })
        ),
        "neutral-device": entry(
          "Neutral grounding",
          `${fmtV(p.hvVoltage)} star point (H0) solidly grounded`,
          'Grounding the HV star point keeps the healthy phases close to normal voltage during a ground fault (an "effectively grounded" network, the rule on US transmission systems), so the insulation and arresters can be smaller and the protection sees a clear fault current. The ratio X0/X1 of the network decides how high the healthy phases rise.',
          "Effectively grounded when X0/X1 \u2264 3 (IEEE C62.92.1): healthy phases stay below about 1.4 \xD7 normal.",
          curve({
            title: "Voltage of the healthy phases during a ground fault",
            x: { label: "Network ratio X0/X1", unit: "", min: 0.5, max: 20, step: 0.1, value: 2, d: 1 },
            y: { label: "Ground-fault factor", unit: "\xD7 normal", min: 0.9, max: 1.8 },
            lines: [{ f: "sqrt(3)*sqrt(t*t+t+1)/(t+2)", label: "ground-fault factor", color: "hv" }],
            hmarks: [{ v: 1.4, label: "1.4: effectively grounded limit", color: "dis" }],
            readouts: [
              { l: "Ground-fault factor", f: "sqrt(3)*sqrt(x*x+x+1)/(x+2)", d: 2, warn: "t>1.4" },
              { l: "Healthy-phase voltage", f: `sqrt(3)*sqrt(x*x+x+1)/(x+2)*${N(hvKV / SQ3)}`, d: 1, u: "kV" }
            ]
          })
        ),
        "mv-neutral": ngrEntry(MN, MN.Vph * SQ3 / 1e3)
      }
    };
  },
  switchgear: (p) => {
    const kv2 = p.voltage / 1e3;
    const { curve: RC, feederTD: FTD, incomerTD: ITD } = RELAY_SETTINGS;
    const um = umOf(p.voltage);
    const ka = 31.5;
    const Smax = SQ3 * kv2 * p.busbarCurrent / 1e3;
    const Rn = p.voltage / SQ3 / 400;
    return {
      node: "switchgear",
      role: `Collects the feeders of the storage blocks on one ${fmtV(p.voltage)} busbar and connects them to the grid line. Its breakers clear faults so that one faulty cable or block does not take the whole station, or the grid, down with it.`,
      main: [
        entry(
          "Busbar rated current",
          `${p.busbarCurrent} A (${fmt(Smax, 0)} MVA)`,
          `All feeder currents add up on the busbar. Its rating limits the station power that can reach the grid through this switchgear; each feeder panel (${p.feederCurrent} A) limits one storage block.`,
          "Power = \u221A3 \xD7 voltage \xD7 current.",
          bars({
            title: "Currents for a station power",
            x: { label: "Station power", unit: "MW", min: 1, max: Math.round(Smax * 1.2), step: 0.5, value: Math.round(Smax * 0.3), d: 1 },
            unit: "A",
            items: [
              { label: "Busbar current", f: `x*1e3/${N(SQ3 * kv2)}`, color: "mv" },
              { label: `One of ${p.feeders} feeders`, f: `x*1e3/${N(SQ3 * kv2)}/${p.feeders}`, color: "lv" }
            ],
            limits: [{ v: N(p.busbarCurrent), label: `busbar ${p.busbarCurrent} A` }, { v: N(p.feederCurrent), label: `feeder ${p.feederCurrent} A`, color: "dis" }],
            readouts: [{ l: "Busbar load", f: `100*x*1e3/${N(SQ3 * kv2)}/${p.busbarCurrent}`, d: 0, u: "%", warn: "t>100" }]
          })
        ),
        entry(
          "Short-circuit rating",
          `${ka} kA`,
          "The breakers must interrupt, and the busbar must survive, the largest fault current: the grid contribution plus what the PCS units add. A stronger grid (or a new power plant nearby) raises the fault current; if it passes the rating, the switchgear must be replaced.",
          "Fault current \u2248 grid short-circuit power \xF7 (\u221A3 \xD7 voltage).",
          curve({
            title: "Fault current at the busbar against grid strength",
            x: { label: "Grid short-circuit power", unit: "MVA", min: 100, max: 4e3, step: 10, log: true, value: 500, d: 0 },
            y: { label: "Fault current", unit: "kA", min: 0 },
            lines: [{ f: `t/${N(SQ3 * kv2)}*1.05`, label: "fault current (grid + PCS)", color: "bad" }],
            hmarks: [{ v: ka, label: `rating ${ka} kA`, color: "dis" }],
            readouts: [
              { l: "Fault current", f: `x/${N(SQ3 * kv2)}*1.05`, d: 1, u: "kA", warn: `t>${ka}` },
              { l: "Margin to the rating", f: `100*(1-x/${N(SQ3 * kv2)}*1.05/${ka})`, d: 0, u: "%" }
            ]
          })
        )
      ],
      parts: {
        busbar: entry(
          "Short-time withstand",
          `${ka} kA for 4 s`,
          "Until a breaker opens, the fault current heats the busbar and pushes the bars apart with large forces. The withstand rating says how long it survives; the protection must clear the fault well within that time.",
          "Allowed time = rated current\xB2 \xD7 rated time \xF7 fault current\xB2.",
          withstandCurve({ Ik: ka, tk: 4, value: 20 })
        ),
        vcb: entry(
          "Fault clearing time",
          "relay ~20 ms + breaker ~50 ms (3 cycles)",
          "Until the breaker opens, everyone near the fault sees a deep voltage dip. Storage units and wind or solar plants must ride through it; if the fault lasts longer than the grid code curve allows, they trip and the grid loses their power too.",
          "Fast clearing keeps the dip short, so neighboring units stay connected.",
          lvrtCurve({ value: 0.12 })
        ),
        ct: entry(
          "Accuracy limit",
          `${stdAmps(p.feederCurrent)}/5 A, C400`,
          "Relays see the grid only through current transformers. A protection CT must stay accurate up to its accuracy limit (here 20 \xD7 rated); above that the core saturates, the secondary current is too small, and a relay may trip late or not at all.",
          "C400 (IEEE C57.13): at most 10 % error up to 20 \xD7 rated current (100 A secondary) into a burden that needs up to 400 V.",
          ctCurve({ ratio: `${stdAmps(p.feederCurrent)} A`, alf: 20, rated: stdAmps(p.feederCurrent) })
        ),
        relay: entry(
          "Time grading",
          `${RELAY_CURVES[RC].name}: feeder TD ${FTD}, incomer TD ${ITD}`,
          "Only the breaker nearest the fault should open. The feeder relay is set faster than the incomer relay, so a cable fault takes out one storage block and the rest of the station keeps working. The time gap between the two curves is the coordination time interval (CTI).",
          `Trip time = TD \xD7 (A \xF7 (M^p \u2212 1) + B), M = current \xF7 pickup (IEEE C37.112; ${RC}: A = ${RELAY_CURVES[RC].A}, B = ${RELAY_CURVES[RC].B}, p = ${RELAY_CURVES[RC].p}). Keep at least ${CTI} s between neighboring relays at every fault current (IEEE 242).`,
          tcc({
            title: `Feeder and incomer relays (${RELAY_CURVES[RC].name}, IEEE C37.112)`,
            ymin: 0.1,
            ymax: 30,
            // a short time axis: the two curves (a factor 2 apart) and their labels stay apart
            x: { label: "Fault current", unit: "\xD7 pickup", min: 1.2, max: 30, step: 0.1, log: true, value: 8, d: 1 },
            axis: { label: "Current", unit: "\xD7 pickup", min: 1.1, max: 30, log: true },
            lines: [
              { f: relayCurve(RC, FTD, "t"), label: `feeder relay (TD ${FTD})`, color: "lv", at: 25 },
              { f: relayCurve(RC, ITD, "t"), label: `incomer relay (TD ${ITD})`, color: "mv", at: 1.6 }
            ],
            readouts: [
              { l: "Feeder trips after", f: relayCurve(RC, FTD, "x"), d: 2, u: "s", inf: "no trip" },
              { l: "Incomer trips after", f: relayCurve(RC, ITD, "x"), d: 2, u: "s", inf: "no trip" },
              { l: "Coordination time interval", f: `(${relayCurve(RC, ITD, "x")})-(${relayCurve(RC, FTD, "x")})`, d: 2, u: "s", warn: `t<${CTI}` }
            ]
          })
        ),
        vt: entry(
          "Ground-fault detection (broken delta)",
          "3V0 setting 20 V",
          "In a resistance-grounded network a ground fault shifts the neutral voltage. The broken-delta winding of the VTs (three 69.3 V windings in series) measures it (3V0): about 208 V for a solid fault, less when the fault has resistance. This tells the station a ground fault exists even when the fault current is small.",
          `Neutral shift \u2248 phase voltage \xD7 R_N \xF7 (R_N + fault resistance), with R_N \u2248 ${fmt(Rn, 0)} \u03A9.`,
          curve({
            title: "Broken-delta voltage against fault resistance",
            x: { label: "Fault resistance", unit: "\u03A9", min: 1, max: 5e3, step: 1, log: true, value: 100, d: 0 },
            y: { label: "3V0 at the VT", unit: "V", min: 0, max: 230 },
            lines: [{ f: `208*${N(Rn)}/(${N(Rn)}+t)`, label: "3V0", color: "mv" }],
            hmarks: [{ v: 20, label: "relay setting 20 V", color: "dis" }],
            readouts: [
              { l: "3V0", f: `208*${N(Rn)}/(${N(Rn)}+x)`, d: 1, u: "V" },
              { l: "Ground fault detected?", f: `208*${N(Rn)}/(${N(Rn)}+x)>=20?'yes':'no'`, warn: `208*${N(Rn)}/(${N(Rn)}+x)<20` }
            ]
          })
        )
      }
    };
  },
  "aux-transformer": (p) => {
    const S = p.ratedKVA;
    const Ilv = S * 1e3 / (SQ3 * p.lvVoltage);
    const P0 = S * 16e-4;
    const Pk = S * 0.0112;
    return {
      node: "aux",
      role: `Takes ${fmtV(p.hvVoltage)} from the station busbar and makes ${p.lvVoltage} V for the station's own needs: battery cooling, PCS fans, BMS, EMS and lighting. This power is bought from the grid and lowers the station's round-trip efficiency.`,
      main: [
        entry(
          "Rating against auxiliary load",
          `${S} kVA for ${p.loadKW} kW`,
          "Storage stations use a few % of their power for cooling and control, all day. The auxiliary transformer must carry the peak (hot day, full charging), and every kWh it delivers is energy the station does not sell.",
          "Auxiliary energy per day = auxiliary power \xD7 24 h.",
          bars({
            title: "Auxiliary load against the transformer rating",
            x: { label: "Auxiliary load", unit: "kW", min: 10, max: Math.round(S * 1.2), step: 5, value: p.loadKW, d: 0 },
            unit: "kVA",
            items: [{ label: "Load", f: `x/${N(p.pf)}`, color: "lv" }, { label: "Rating", f: N(S), color: "data" }],
            readouts: [
              { l: "Loading", f: `100*x/${N(p.pf)}/${S}`, d: 0, u: "%", warn: "t>100" },
              { l: "Energy per day", f: "x*24/1000", d: 2, u: "MWh" }
            ]
          })
        ),
        entry(
          "Impedance",
          "4 %",
          `The impedance limits the fault current on the ${p.lvVoltage} V side. Low impedance gives a stiff voltage when big fans start, but a high fault current for the LV breakers.`,
          "Fault current \u2248 rated current \xF7 uk.",
          faultCurve({ S: S / 1e3, U: p.lvVoltage / 1e3, uk: 4, limit: 50, limitLabel: "LV breakers 50 kA", side: `${p.lvVoltage} V` })
        )
      ],
      parts: {
        "core-windings": entry(
          "Losses",
          `no-load ${fmt(P0, 2)} kW, load ${fmt(Pk, 1)} kW`,
          "Small transformers lose a larger share of their power. The no-load losses run 8,760 hours a year whether the station works or not.",
          "Choose a low-loss core: no-load losses are paid every hour.",
          lossCurve({ P0, Pk, S: S / 1e3 })
        ),
        "hv-bushing": entry(
          "HV fuse",
          `${stdAmps(S / (SQ3 * p.hvVoltage / 1e3) * 2.5)} A current-limiting`,
          `A fault inside this small transformer must be cleared without tripping the whole ${N(p.hvVoltage / 1e3)} kV busbar. The HV fuse melts within milliseconds at fault current, but it must survive the inrush when the transformer is switched on (about 12 \xD7 rated for 0.1 s).`,
          "Fuse rating \u2248 2\u20133 \xD7 transformer current, checked against the inrush point.",
          tcc({
            title: "HV fuse melting time against current",
            x: { label: "Current", unit: "A", min: 5, max: 2e3, step: 1, log: true, value: 200, d: 0 },
            axis: { label: "Current", unit: "A", min: 5, max: 2e3, log: true },
            lines: [{ f: fuseT(stdAmps(S / (SQ3 * p.hvVoltage / 1e3) * 2.5) * 2, 10, "t"), label: "fuse melting time", color: "dc" }],
            vmarks: [{ v: 12 * S / (SQ3 * p.hvVoltage / 1e3), label: "inrush 12 \xD7 rated", color: "dis" }],
            readouts: [{ l: "Melting time", f: fuseT(stdAmps(S / (SQ3 * p.hvVoltage / 1e3) * 2.5) * 2, 10, "x"), d: 3, u: "s", inf: "does not melt" }]
          })
        ),
        "lv-box": entry(
          "LV cable voltage drop",
          `${fmt(Ilv, 0)} A rated`,
          `The ${p.lvVoltage} V cables to the cooling units and the PCS fans drop some voltage. Too much drop and big motors fail to start on a hot day, exactly when cooling is needed most.`,
          "Keep the voltage drop under 4 % at full load.",
          curve({
            title: "Voltage drop in a 50 m, 240 mm\xB2 copper cable",
            x: { label: "Current", unit: "A", min: 0, max: Math.round(Ilv * 1.3), step: 5, value: Math.round(Ilv * 0.6), d: 0 },
            y: { label: "Voltage drop", unit: "%", min: 0 },
            lines: [{ f: `sqrt(3)*t*0.05*(0.0754*0.95+0.08*0.31)/${p.lvVoltage}*100*4`, label: "one cable per phase", color: "lv" }],
            hmarks: [{ v: 4, label: "4 % limit", color: "bad" }],
            readouts: [{ l: "Voltage drop", f: `sqrt(3)*x*0.05*(0.0754*0.95+0.08*0.31)/${p.lvVoltage}*100*4`, d: 2, u: "%", warn: "t>4" }]
          })
        )
      }
    };
  },
  ems: (p) => {
    const Pst = 10;
    return {
      node: "ems",
      role: "The brain of the station. It reads every battery and PCS, follows the grid operator's orders (power targets, frequency and voltage support) and sends a power set-point to every PCS several times per second. How fast and how well it does this decides how much the station really helps the grid.",
      main: [
        entry(
          "Response time",
          "about 200 ms from frequency change to full power",
          "When a big power plant trips, the grid frequency falls. A storage station that answers within a fraction of a second catches the fall early and keeps the lowest frequency higher, before slow power plants can react. The later the station answers, the less it helps.",
          "Fast frequency response is worth most in the first 1\u20132 seconds.",
          nadir({
            title: "Frequency after the loss of a large power plant",
            x: { label: "Storage response delay", unit: "s", min: 0.05, max: 5, step: 0.05, value: 0.2, d: 2 },
            readouts: [
              { l: "Lowest frequency with storage", k: "nadirWith", d: 3, u: "Hz" },
              { l: "Lowest frequency without", k: "nadirWithout", d: 3, u: "Hz" },
              { l: "Storage keeps it higher by", k: "gain", d: 0, u: "mHz" }
            ]
          })
        ),
        entry(
          "Frequency droop",
          "5 % (deadband \xB10.036 Hz, IEEE 2800)",
          "Droop says how much power the station gives for a frequency change. A smaller droop gives more power for the same deviation: the station supports the grid harder but uses its energy faster.",
          `Power change = \u2212(\u0394f \xF7 ${HZ} Hz) \xF7 droop \xD7 rated power. Example: a ${Pst} MW station.`,
          curve({
            title: `Power against grid frequency (${Pst} MW station)`,
            x: { label: "Droop", unit: "%", min: 1, max: 10, step: 0.5, value: 5, d: 1 },
            axis: { label: "Grid frequency", unit: "Hz", min: HZ - 1.2, max: HZ + 1.2 },
            y: { label: "Station power (+ discharge)", unit: "MW", min: -Pst * 1.1, max: Pst * 1.1 },
            lines: [{ f: `abs(t-${HZ})<0.036?0:max(-${Pst},min(${Pst},-((t-${HZ}-sign(t-${HZ})*0.036)/${HZ})/(x/100)*${Pst}))`, label: "power set-point", color: "data", dot: false }],
            readouts: [
              { l: `Power at ${HZ - 0.2} Hz`, f: `max(-${Pst},min(${Pst},((0.2-0.036)/${HZ})/(x/100)*${Pst}))`, d: 2, u: "MW" },
              { l: "Full power reached at", f: `${HZ}-0.036-x/100*${HZ}`, d: 2, u: "Hz" }
            ]
          })
        )
      ],
      parts: {
        "ems-controller": entry(
          "Control cycle",
          "200 ms",
          "The EMS sends new set-points once per cycle. Between updates the station keeps the old value, so while the target ramps the output lags behind as a staircase. A slow cycle makes tracking of the grid operator's signal poor and costs payments in services that are paid by accuracy.",
          "Tracking error \u2248 ramp rate \xD7 cycle time.",
          stairs({ title: "Following a power ramp of 2 MW per second", period: { label: "Control cycle", unit: "s", min: 0.05, max: 2, step: 0.05, value: 0.2, d: 2 }, axisMax: 6, ramp: [2, 8], y: "Power", unit: "MW" })
        ),
        ups: entry(
          "Backup time",
          "about 2 h at 3 kW",
          "If the auxiliary supply is lost (for example in a blackout), the UPS keeps the EMS, the network and the protection running, so the station stays controllable and can help restart the grid (black start).",
          "Backup time = usable battery energy \xF7 load.",
          backupCurve({ usable: 6.8, min: 0.5, max: 9, value: 3, need: 2, needLabel: "required 2 h" })
        ),
        scada: entry(
          "Scan time",
          "1 s",
          "SCADA shows the operators what happens and stores the history. If it scans too slowly, short events (a frequency dip, a power swing) are missed or look smaller than they were, and the grid operator gets a wrong picture.",
          "To see an event, scan at least several times during it.",
          curve({
            title: "A 3-second power swing seen by SCADA",
            x: { label: "Scan time", unit: "s", min: 0.1, max: 6, step: 0.1, value: 1, d: 1 },
            axis: { label: "Time", unit: "s", min: 0, max: 20 },
            y: { label: "Power", unit: "MW", min: 0, max: 12 },
            lines: [
              { f: "6+(t>8&&t<11?4*sin(PI*(t-8)/3):0)", label: "real power", color: "mute", dash: true, dot: false, at: 13 },
              { f: "6+(floor(t/x)*x>8&&floor(t/x)*x<11?4*sin(PI*(floor(t/x)*x-8)/3):0)", label: "what SCADA stores", color: "data", dot: false, at: 3 }
            ],
            readouts: [{ l: "Samples during the swing", f: "floor(3/x)", d: 0, warn: "t<3" }]
          })
        ),
        rtu: entry(
          "Telecontrol latency",
          "DNP3 (IEEE 1815)",
          "The RTU sends measurements to the grid operator and receives orders (AGC set-points, voltage schedule). Every step adds delay; with a long delay the operator controls the station on old values.",
          "Dispatch usually wants measurements in less than 1\u20132 s.",
          timeline({ title: "From measurement to the dispatch screen", steps: [["measure", 20, "lv"], ["RTU", 50, "mv"], ["network", 300, "dis"], ["dispatch", 200, "data"]], adj: 2, x: { label: "Network delay", unit: "ms", min: 20, max: 2e3, step: 10, value: 300, d: 0 }, limit: 1e3, limitLabel: "1 s target" })
        ),
        network: entry(
          "Network delay",
          "IEC 61850 GOOSE, a few ms",
          "Protection relays send trip and blocking signals to each other over the station network (GOOSE). The network delay adds to the fault clearing time; with a slow or overloaded network the breakers open later and the voltage dip lasts longer.",
          "The whole chain, fault to open breaker, should stay under about 100 ms.",
          timeline({ title: "Time from fault to breaker open", steps: [["relay detects", 15, "lv"], ["GOOSE message", 4, "dis"], ["trip coil", 8, "mv"], ["breaker opens", 45, "dc"], ["arc out", 10, "bad"]], adj: 1, x: { label: "Network delay", unit: "ms", min: 1, max: 60, step: 1, value: 4, d: 0 }, limit: 100, limitLabel: "100 ms target" })
        ),
        gps: entry(
          "Time accuracy",
          "within 1 \xB5s",
          `Events, fault records and phasor measurements carry a time stamp. A time error of 1 ms equals ${fmt(0.36 * HZ, 1)}\xB0 of a ${HZ} Hz wave, so phasor measurements (PMU) and fault analysis between stations need microsecond accuracy.`,
          `Angle error = 360\xB0 \xD7 ${HZ} Hz \xD7 time error.`,
          curve({
            title: "Phase angle error caused by a time error",
            x: { label: "Time error", unit: "\xB5s", min: 0.1, max: 1e4, step: 0.1, log: true, value: 1, d: 1 },
            y: { label: "Angle error", unit: "\xB0", log: true, min: 1e-4, max: 300 },
            lines: [{ f: `360*${HZ}*t*1e-6`, label: "angle error", color: "mv" }],
            hmarks: [{ v: 0.57, label: "PMU limit (1 % vector error)", color: "bad" }],
            readouts: [{ l: "Angle error", f: `360*${HZ}*x*1e-6`, d: 4, u: "\xB0", warn: "t>0.57" }]
          })
        )
      }
    };
  },
  grid: (p) => {
    const kv2 = p.voltage / 1e3;
    const um = umOf(p.voltage);
    const bil = bilOf(um);
    const ur = 1.38 * kv2 * 1.25 / SQ3;
    const Isc = p.scMVA / (SQ3 * kv2);
    const cos = 0.196;
    const sin = 0.981;
    return {
      node: "grid",
      role: `The point of interconnection: where the station meets the ${fmtV(p.voltage)} network. The strength of the grid here (${fmt(p.scMVA, 0)} MVA short-circuit power) decides how much the station's power moves the voltage, and the meter here decides what the station is paid.`,
      main: [
        entry(
          "Grid strength (short-circuit power)",
          `${fmt(p.scMVA, 0)} MVA`,
          "A strong grid barely notices the station; a weak grid sees its voltage move when the station changes power. Reactive power moves the voltage about five times more than active power, which is why storage and STATCOMs control voltage with Q.",
          "Short-circuit ratio SCR = grid short-circuit power \xF7 station power. Below 3 the grid is weak.",
          curve({
            title: "Voltage change caused by a 10 MW or 10 Mvar step",
            x: { label: "Grid short-circuit power", unit: "MVA", min: 30, max: 5e3, step: 1, log: true, value: p.scMVA, d: 0 },
            y: { label: "Voltage change", unit: "%", log: true, min: 0.01, max: 50 },
            lines: [
              { f: `10*${cos}/t*100`, label: "10 MW active power", color: "dc" },
              { f: `10*${sin}/t*100`, label: "10 Mvar reactive power", color: "mv" }
            ],
            hmarks: [{ v: 3, label: "3 %: typical limit for a step", color: "bad" }],
            readouts: [
              { l: "Change from 10 MW", f: `10*${cos}/x*100`, d: 2, u: "%" },
              { l: "Change from 10 Mvar", f: `10*${sin}/x*100`, d: 2, u: "%", warn: "t>3" },
              { l: "SCR for a 10 MW station", f: "x/10", d: 0, warn: "t<3" }
            ]
          })
        ),
        entry(
          "Connection voltage",
          fmtV(p.voltage),
          "For the same power, a higher voltage means a smaller current, so cables are thinner and losses smaller (losses grow with current\xB2). This is why large stations connect at 138 or 230 kV and small ones at 13.8 or 34.5 kV.",
          "Current = power \xF7 (\u221A3 \xD7 voltage); line losses = 3 \xD7 current\xB2 \xD7 resistance.",
          curve({
            title: "Current for a power at three connection voltages",
            x: { label: "Station power", unit: "MW", min: 1, max: 100, step: 1, value: 20, d: 0 },
            y: { label: "Current", unit: "A", min: 0, max: 3500 },
            lines: [
              { f: "t*1e3/(sqrt(3)*13.8)", label: "13.8 kV", color: "lv" },
              { f: "t*1e3/(sqrt(3)*34.5)", label: "34.5 kV", color: "mv" },
              { f: "t*1e3/(sqrt(3)*138)", label: "138 kV", color: "hv" }
            ],
            readouts: [
              { l: `Current at ${fmtV(p.voltage)}`, f: `x*1e3/(sqrt(3)*${N(kv2)})`, d: 0, u: "A" },
              { l: "Losses in 10 km of 300 mm\xB2 Al", f: `3*(x*1e3/(sqrt(3)*${N(kv2)}))**2*1.0/1000`, d: 0, u: "kW" }
            ]
          })
        )
      ],
      parts: {
        "cable-termination": entry(
          "Cable current rating",
          "300 mm\xB2 XLPE aluminum",
          "The cable from the station to the grid heats up with current. XLPE insulation may run at 90 \xB0C; above that it ages fast. The cable rating, not only the transformer, can limit the power the station exports.",
          "Conductor temperature \u2248 ground + rise \xD7 (current \xF7 rated)\xB2.",
          thermalCurve({ title: "Cable conductor temperature against current", In: 480, rise: 65, amb: 25, limit: 90, label: "Current", limitLabel: "XLPE limit 90 \xB0C" })
        ),
        "surge-arrester": entry(
          "Protection level",
          `Ur ${fmt(ur, 1)} kV`,
          "Lightning on the overhead line sends a steep voltage wave into the station. The arrester conducts it to ground and limits the voltage to its residual voltage, so cables, transformers and switchgear survive.",
          "BIL margin above the arrester residual voltage \u2265 20 %.",
          insulationBars({ Um: um / 1e3, bil, ures: ur * 2.6 })
        ),
        insulators: entry(
          "Creepage distance",
          `${fmt(25 * um / 1e3, 0)} mm`,
          "Dust, salt and rain make a conducting film on insulators. If the leakage path is too short, small discharges grow into a flashover and the line trips. The creepage needed depends on the pollution at the site.",
          "Creepage = Um \xD7 specific creepage of the pollution class (IEC 60815).",
          creepageBars({ Um: um / 1e3, have: 25 * um / 1e3 })
        ),
        disconnector: entry(
          "Short-time withstand",
          `${fmt(Isc, 1)} kA grid fault current`,
          "The disconnector gives a visible open point for safe work. It never breaks load current, but it must survive the full fault current until the breaker clears it.",
          "Allowed time = rated current\xB2 \xD7 rated time \xF7 fault current\xB2.",
          withstandCurve({ Ik: 31.5, tk: 3, value: Math.min(50, Isc) })
        ),
        meter: entry(
          "Accuracy class",
          "ANSI C12.20 class 0.2",
          "The meter counts every MWh the station exports and imports, and that is what the station is paid for. A small error over a year is a lot of energy.",
          "Possible error = class % \xD7 energy.",
          curve({
            title: "Possible billing error per year",
            x: { label: "Energy exported per year", unit: "GWh", min: 1, max: 200, step: 1, value: 15, d: 0 },
            y: { label: "Possible error", unit: "MWh", min: 0 },
            lines: [
              { f: "t*1000*0.002", label: "class 0.2", color: "data" },
              { f: "t*1000*0.005", label: "class 0.5", color: "dis" }
            ],
            readouts: [
              { l: "Class 0.2", f: "x*1000*0.002", d: 0, u: "MWh" },
              { l: "Class 0.5", f: "x*1000*0.005", d: 0, u: "MWh" }
            ]
          })
        )
      }
    };
  },
  svg: (p) => {
    const kv2 = p.voltage / 1e3;
    const Ssc = 500;
    const X = kv2 * kv2 / (p.ratedMvar / 0.15);
    const cells = Math.max(4, Math.min(24, Math.round(kv2 * 0.35)));
    const cellV = Math.round(p.voltage / SQ3 * Math.SQRT2 * 1.1 / cells);
    const need = p.voltage / SQ3 * Math.SQRT2;
    return {
      node: "svg",
      role: `Gives or absorbs reactive power (\xB1${fmt(p.ratedMvar, 1)} Mvar) within milliseconds to hold the grid voltage, and makes the station meet the power factor and voltage rules at the connection point.`,
      main: [
        entry(
          "Reactive power rating",
          `\xB1${fmt(p.ratedMvar, 1)} Mvar`,
          "Reactive power moves the voltage: giving Q raises it, absorbing Q lowers it. The rating sets how far the STATCOM can push the voltage, and the grid strength sets how much one Mvar moves it.",
          `Voltage change \u2248 Q \xF7 grid short-circuit power (here ${Ssc} MVA as an example).`,
          curve({
            title: `Voltage change against reactive power (grid ${Ssc} MVA)`,
            x: { label: "Reactive power (+ gives, \u2212 absorbs)", unit: "Mvar", min: -p.ratedMvar, max: p.ratedMvar, step: 0.1, value: p.ratedMvar * 0.6, d: 1 },
            y: { label: "Voltage change", unit: "%" },
            lines: [{ f: `t*0.98/${Ssc}*100`, label: "voltage change", color: "mv" }],
            readouts: [
              { l: "Voltage change", f: `x*0.98/${Ssc}*100`, d: 2, u: "%" },
              { l: "In kV", f: `x*0.98/${Ssc}*${N(kv2)}`, d: 3, u: "kV" }
            ]
          })
        ),
        entry(
          "Voltage control slope",
          "3 %",
          "In voltage control the STATCOM gives more Q the lower the voltage is. The slope says how much: a small slope holds the voltage tightly but the STATCOM reaches its limit early; a larger slope shares the work with other plants.",
          "Q = \u2212(U \u2212 U_ref) \xF7 slope \xD7 Q_rated, limited to \xB1Q_rated.",
          curve({
            title: "Reactive power against grid voltage",
            x: { label: "Slope", unit: "%", min: 1, max: 10, step: 0.5, value: 3, d: 1 },
            axis: { label: "Grid voltage", unit: "pu", min: 0.9, max: 1.1 },
            y: { label: "Reactive power", unit: "Mvar", min: -p.ratedMvar * 1.1, max: p.ratedMvar * 1.1 },
            lines: [{ f: `max(-${N(p.ratedMvar)},min(${N(p.ratedMvar)},-(t-1)/(x/100)*${N(p.ratedMvar)}))`, label: "Q set-point", color: "mv", dot: false }],
            readouts: [
              { l: "Q at 0.98 pu", f: `max(-${N(p.ratedMvar)},min(${N(p.ratedMvar)},0.02/(x/100)*${N(p.ratedMvar)}))`, d: 2, u: "Mvar" },
              { l: "Full output reached at", f: "1-x/100", d: 3, u: "pu" }
            ]
          })
        )
      ],
      parts: {
        controller: entry(
          "Response time",
          "< 10 ms",
          "The controller measures the voltage and changes the reactive current within one cycle. After a fault, a fast STATCOM pulls the voltage back up before motors stall and before other converters trip.",
          "Time to 90 % \u2248 2.3 \xD7 time constant.",
          curve({
            title: "Reactive power after a voltage step",
            x: { label: "Time constant", unit: "ms", min: 2, max: 100, step: 1, value: 4, d: 0 },
            axis: { label: "Time", unit: "ms", min: 0, max: 200 },
            y: { label: "Reactive power", unit: "Mvar", min: 0, max: p.ratedMvar * 1.1 },
            lines: [{ f: `t<2?0:${N(p.ratedMvar)}*(1-exp(-(t-2)/x))`, label: "reactive power", color: "mv", dot: false }],
            readouts: [{ l: "Time to 90 %", f: "2+2.3*x", d: 0, u: "ms", warn: "t>30" }]
          })
        ),
        "power-modules": entry(
          "Cells per phase",
          `${cells} + 1 spare (${cellV} V each)`,
          "Each phase is a chain of H-bridge cells in series: together they reach the grid voltage. If a cell fails it is bypassed; the spare keeps enough voltage for full output, so the STATCOM stays in service.",
          "Chain voltage = working cells \xD7 cell voltage; it must stay above the grid peak voltage.",
          bars({
            title: "Chain voltage against failed cells",
            x: { label: "Failed cells in one phase", unit: "", min: 0, max: 4, step: 1, value: 0, d: 0 },
            unit: "kV",
            d: 1,
            items: [
              { label: "Chain voltage", f: `(${cells + 1}-x)*${N(cellV / 1e3)}`, color: "mv" },
              { label: "Needed (grid peak + 5 %)", f: N(need * 1.05 / 1e3), color: "mute" }
            ],
            readouts: [{ l: "Full output still possible?", f: `(${cells + 1}-x)*${N(cellV)}>=${N(need * 1.05)}?'yes':'no: reduced output'`, warn: `(${cells + 1}-x)*${N(cellV)}<${N(need * 1.05)}` }]
          })
        ),
        cooling: entry(
          "Air flow",
          `${fmt(p.ratedMvar * 10, 0)} kW of heat at full output`,
          "The cells lose about 1 % of the reactive power as heat. The fans must carry it away; on a hot day or with a failed fan the STATCOM must reduce its output.",
          "Air temperature rise = heat \xF7 (air density \xD7 heat capacity \xD7 air flow).",
          curve({
            title: "Air temperature rise against fan speed",
            x: { label: "Fan speed", unit: "%", min: 20, max: 100, step: 1, value: 80, d: 0 },
            y: { label: "Air temperature rise", unit: "K", min: 0, max: 80 },
            lines: [{ f: `${N(p.ratedMvar * 1e4)}/(1.2*1005*${N(p.ratedMvar * 10 * 199 / 3600)}*t/100)`, label: "air temperature rise", color: "dc" }],
            hmarks: [{ v: 20, label: "20 K design limit", color: "bad" }],
            readouts: [{ l: "Air temperature rise", f: `${N(p.ratedMvar * 1e4)}/(1.2*1005*${N(p.ratedMvar * 10 * 199 / 3600)}*x/100)`, d: 1, u: "K", warn: "t>20" }]
          })
        ),
        reactor: entry(
          "Reactor impedance",
          `${fmt(X * 1e3 / (2 * Math.PI * HZ), 1)} mH (0.15 pu)`,
          "The STATCOM makes reactive power by pushing its own voltage above or below the grid voltage across the reactor. The reactor turns that voltage difference into reactive current and smooths the switching ripple.",
          "Q = U_grid \xD7 (U_svg \u2212 U_grid) \xF7 X.",
          curve({
            title: "Reactive power against the STATCOM output voltage",
            x: { label: "STATCOM voltage", unit: "pu of grid", min: 0.84, max: 1.16, step: 5e-3, value: 1.08, d: 3 },
            y: { label: "Reactive power", unit: "Mvar" },
            lines: [{ f: `${N(kv2 * kv2 / X)}*(t-1)`, label: "reactive power", color: "mv" }],
            readouts: [
              { l: "Reactive power", f: `${N(kv2 * kv2 / X)}*(x-1)`, d: 2, u: "Mvar", warn: `abs(t)>${N(p.ratedMvar)}` },
              { l: "Current", f: `abs(${N(kv2 * kv2 / X)}*(x-1))*1e3/${N(SQ3 * kv2)}`, d: 0, u: "A" }
            ]
          })
        )
      }
    };
  },
  "hv-bay": (p) => {
    const kv2 = p.voltage / 1e3;
    const um = umOf(p.voltage);
    const bil = bilOf(um);
    return {
      node: "hv-bay",
      role: `The ${fmtV(p.voltage)} switchyard bay between the main transformer and the grid line: disconnectors for safe work, a circuit breaker that clears faults, and the instrument transformers that the protection and the billing meter use.`,
      main: [
        entry(
          "Breaking current",
          `${p.breakingKA} kA`,
          "The breaker must interrupt the largest fault current the grid can push at this point. As the grid grows (new lines, new plants), the fault level rises; a breaker that is too small cannot clear a fault, and a wider area must be switched off.",
          "Fault current = grid short-circuit power \xF7 (\u221A3 \xD7 voltage).",
          curve({
            title: "Fault current against grid strength at this bay",
            x: { label: "Grid short-circuit power", unit: "MVA", min: 500, max: 12e3, step: 10, log: true, value: 4e3, d: 0 },
            y: { label: "Fault current", unit: "kA", min: 0 },
            lines: [{ f: `t/${N(SQ3 * kv2)}`, label: "fault current", color: "bad" }],
            hmarks: [{ v: p.breakingKA, label: `breaker ${p.breakingKA} kA`, color: "dis" }],
            readouts: [{ l: "Fault current", f: `x/${N(SQ3 * kv2)}`, d: 1, u: "kA", warn: `t>${p.breakingKA}` }]
          })
        ),
        entry(
          "Rated current and CT ratio",
          `${p.ratedCurrent} A, CT ${p.ctPrimary}/5 A`,
          `The bay can carry ${fmt(SQ3 * kv2 * p.ratedCurrent / 1e3, 0)} MVA, far more than most storage stations. In practice the current transformers (${p.ctPrimary} A) set the useful range: metering is accurate up to about 120 % of the CT rating.`,
          "Choose the CT ratio for the real station current, not for the bay rating, or the meter loses accuracy.",
          bars({
            title: "Bay current for a station power",
            x: { label: "Station power", unit: "MW", min: 5, max: 200, step: 1, value: 50, d: 0 },
            unit: "A",
            items: [{ label: "Bay current", f: `x*1e3/${N(SQ3 * kv2)}`, color: "hv" }],
            limits: [{ v: N(p.ctPrimary * 1.2), label: `CT ${p.ctPrimary} A + 20 %`, color: "dis" }],
            readouts: [
              { l: "CT loading", f: `100*x*1e3/${N(SQ3 * kv2)}/${p.ctPrimary}`, d: 0, u: "%", warn: "t>120" },
              { l: "Bay loading", f: `100*x*1e3/${N(SQ3 * kv2)}/${p.ratedCurrent}`, d: 0, u: "%" }
            ]
          })
        )
      ],
      parts: {
        arrester: entry(
          "Protection level",
          `residual ${fmt(kv2 * 2.4, 0)} kV at 10 kA`,
          "Arresters next to the transformer limit lightning and switching surges. The closer they are, the better they protect, because the wave reflects and grows along the conductor.",
          "BIL margin above the arrester residual voltage \u2265 20 %.",
          insulationBars({ Um: um / 1e3, bil, ures: kv2 * 2.4 })
        ),
        "tx-disconnector": entry(
          "Short-time withstand",
          `${p.breakingKA} kA for 3 s`,
          "The disconnector gives a visible gap for safe work on the transformer. It does not break current, but it must carry the fault current until the breaker opens, without the contacts welding or the blade jumping open.",
          "Allowed time = rated current\xB2 \xD7 rated time \xF7 fault current\xB2.",
          withstandCurve({ Ik: p.breakingKA, tk: 3, value: p.breakingKA * 0.6 })
        ),
        breaker: entry(
          "DC component at contact parting",
          "break time \u2264 50 ms (3 cycles)",
          "A fault current starts with a DC offset that dies away with the network time constant (about 45 ms). The earlier the contacts part, the larger the offset the breaker must interrupt, and the harder its job. This is why breakers are tested for a stated DC component.",
          "DC component = e^(\u2212t \xF7 \u03C4); \u03C4 = 45 ms is the standard value.",
          curve({
            title: "Fault current with DC offset (40 kA example)",
            x: { label: "Contact parting time", unit: "ms", min: 10, max: 80, step: 1, value: 35, d: 0 },
            axis: { label: "Time after fault", unit: "ms", min: 0, max: 100 },
            at: "x",
            y: { label: "Current", unit: "kA", min: -70, max: 110 },
            lines: [{ f: `${N(p.breakingKA * Math.SQRT2)}*(sin(2*PI*${HZ}*t/1000-PI/2)+exp(-t/45))`, label: "fault current", color: "bad" }],
            readouts: [
              { l: "DC component at parting", f: "100*exp(-x/45)", d: 0, u: "%" },
              { l: "Highest peak", f: N(p.breakingKA * Math.SQRT2 * (1 + Math.exp(-10 / 45))), d: 0, u: "kA" }
            ]
          })
        ),
        mechanism: entry(
          "Auto-reclose dead time",
          "O \u2013 0.3 s \u2013 CO",
          "Most faults on overhead lines are brief (lightning, a bird). The breaker opens, waits, and closes again; if the fault is gone, the line is back in a fraction of a second. The air in the arc path needs time to recover, so the dead time cannot be too short.",
          `Shortest dead time \u2248 (10.5 + kV \xF7 34.5) cycles = ${fmt((10.5 + kv2 / 34.5) / HZ * 1e3, 0)} ms at ${fmtV(p.voltage)}.`,
          timeline({
            title: "A transient line fault: open, wait, reclose",
            steps: [["relay", 25, "lv"], ["breaker opens", 50, "dc"], ["dead time", 300, "dis"], ["breaker closes", 80, "data"]],
            adj: 2,
            x: { label: "Dead time", unit: "ms", min: 100, max: 2e3, step: 10, value: 300, d: 0 },
            readouts: []
          })
        ),
        ct: entry(
          "Accuracy limit",
          `${p.ctPrimary}/5 A, C800`,
          "High-voltage faults carry large currents with a long DC offset, which pushes CT cores into saturation. Protection cores are chosen with a high C rating (here C800, the highest) so that distance and differential relays see the true current.",
          "C800 (IEEE C57.13): at most 10 % error up to 20 \xD7 rated current with up to 800 V at the terminals, so long CT leads and relay burdens do not saturate it.",
          ctCurve({ ratio: `${p.ctPrimary} A`, alf: 20, rated: p.ctPrimary })
        ),
        "line-disconnector": entry(
          "Creepage distance",
          `${fmt(25 * um / 1e3, 0)} mm`,
          "Outdoor insulators of the disconnector are wet and dirty for much of the year. Enough creepage stops surface discharges from growing into a flashover that trips the line.",
          "Creepage = Um \xD7 specific creepage of the pollution class.",
          creepageBars({ Um: um / 1e3, have: 25 * um / 1e3 })
        ),
        cvt: entry(
          "Transient response",
          "C = 10,000 pF",
          "A capacitor voltage transformer measures the line voltage with a capacitor divider. After a close-in fault its output does not drop at once but rings for a few cycles; a bigger capacitance rings less. Fast distance relays must not be fooled by this ringing.",
          "Higher capacitance and good damping give a cleaner output after a fault.",
          curve({
            title: "CVT output when the line voltage collapses at 20 ms",
            x: { label: "CVT capacitance", unit: "pF", min: 4e3, max: 2e4, step: 100, value: 1e4, d: 0 },
            axis: { label: "Time", unit: "ms", min: 0, max: 60 },
            y: { label: "Secondary voltage", unit: "pu", min: -1.2, max: 1.2 },
            lines: [
              { f: `t<20?cos(2*PI*${HZ}*t/1000):0`, label: "true voltage", color: "mute", dash: true, dot: false, at: 45 },
              { f: `t<20?cos(2*PI*${HZ}*t/1000):0.6*(5000/x)*exp(-(t-20)/8)*cos(2*PI*18*(t-20)/1000*10)`, label: "CVT output", color: "hv", dot: false, at: 8 }
            ],
            readouts: [{ l: "Error 10 ms after the fault", f: "100*0.6*(5000/x)*exp(-10/8)", d: 0, u: "%", warn: "t>10" }]
          })
        ),
        conductors: entry(
          "Conductor temperature",
          `${Math.ceil(p.ratedCurrent / 850)} \xD7 400 mm\xB2 ACSR`,
          "The bay conductors heat up with current. Hot aluminum sags and loses strength; above about 80 \xB0C clearances to the ground shrink and the conductor ages.",
          "Rise \u221D current\xB2; sun and still air make it worse.",
          thermalCurve({ title: "Conductor temperature against current", In: p.ratedCurrent, rise: 45, amb: 35, limit: 80, limitLabel: "limit 80 \xB0C" })
        ),
        "control-cabinet": entry(
          "Switching sequence",
          "interlocked",
          "To take the bay out for work the operator follows a fixed order: breaker, then disconnectors, then grounding switches. Interlocks block any wrong step (a disconnector cannot open under load). Motor drive times decide how fast the bay can be isolated or put back.",
          "Breaker first, disconnectors next, grounding last; back in the reverse order.",
          timeline({
            title: "Taking the bay out of service",
            steps: [["open breaker", 0.1, "dc"], ["open line disconnector", 12, "hv"], ["open transformer disconnector", 12, "hv"], ["close grounding switches", 10, "data"]],
            adj: 1,
            unit: "s",
            d: 1,
            x: { label: "Disconnector motor time", unit: "s", min: 4, max: 30, step: 1, value: 12, d: 0 }
          })
        )
      }
    };
  },
  "grounding-transformer": (p) => {
    const Uph = p.voltage / SQ3;
    const R = Uph / p.faultCurrentA;
    const Ic = 30;
    const mc = p.faultCurrentA ** 2 * R * p.ratingSeconds / 760;
    return {
      node: "grounding",
      role: `Gives the ${fmtV(p.voltage)} network a neutral point (the step-up transformers are delta on this side) and grounds it through a ${fmt(R, 1)} \u03A9 resistor. A ground fault then gives a controlled ${p.faultCurrentA} A that the relays can find, with no dangerous overvoltages.`,
      main: [
        entry(
          "Ground-fault current",
          `${p.faultCurrentA} A (${fmt(R, 1)} \u03A9)`,
          "A small resistor gives a large fault current: easy to detect, but more damage at the fault. A large resistor limits damage but must still give more current than the cable capacitance (here about 30 A) or arcing faults can cause high overvoltages.",
          "Resistor current should be at least the capacitive current of the network, usually 1\u20132 \xD7 more.",
          curve({
            title: "Ground-fault current against resistor value",
            x: { label: "Neutral resistor", unit: "\u03A9", min: 5, max: 1e3, step: 1, log: true, value: Math.round(R), d: 0 },
            y: { label: "Fault current", unit: "A", log: true, min: 10, max: 5e3 },
            lines: [
              { f: `sqrt((${N(Uph)}/t)**2+${Ic}**2)`, label: "fault current", color: "bad" },
              { f: `${N(Uph)}/t`, label: "resistor part", color: "dc", dash: true }
            ],
            hmarks: [{ v: Ic, label: `cable capacitance \u2248 ${Ic} A`, color: "mv" }],
            readouts: [
              { l: "Fault current", f: `sqrt((${N(Uph)}/x)**2+${Ic}**2)`, d: 0, u: "A" },
              { l: "Heat in the resistor", f: `(${N(Uph)}/x)**2*x/1e6`, d: 2, u: "MW" },
              { l: "Resistor \u2265 capacitive current?", f: `${N(Uph)}/x>=${Ic}?'yes':'no: overvoltage risk'`, warn: `${N(Uph)}/x<${Ic}` }
            ]
          })
        ),
        entry(
          "Rating time",
          `${p.ratingSeconds} s`,
          "The resistor only has to carry the fault current until the protection clears the fault. The feeder relay should act first; the neutral relay is the backup. The rating time leaves room for both, with margin.",
          "Feeder relay < neutral backup relay < resistor rating time.",
          timeline({
            title: "Who clears a ground fault, and when",
            steps: [["feeder relay + breaker", 0.5, "lv"], ["grading margin", 0.4, "mute"], ["backup 51N + breaker", 0.1, "dis"]],
            adj: 0,
            unit: "s",
            d: 1,
            x: { label: "Feeder relay time", unit: "s", min: 0.1, max: 3, step: 0.1, value: 0.5, d: 1 },
            limit: p.ratingSeconds,
            limitLabel: `resistor rating ${p.ratingSeconds} s`
          })
        )
      ],
      parts: {
        "core-windings": entry(
          "Zig-zag winding",
          `${p.ratedKVA} kVA`,
          "The zig-zag winding has a high impedance for normal (balanced) currents, so it takes almost no current in service. For a ground fault (zero-sequence current) its impedance is low, and the fault current splits equally into its three phases.",
          "Each phase carries one third of the ground-fault current.",
          bars({
            title: "Current in each winding phase during a ground fault",
            x: { label: "Ground-fault current", unit: "A", min: 50, max: 1500, step: 10, value: p.faultCurrentA, d: 0 },
            unit: "A",
            items: ["A", "B", "C"].map((ph) => ({ label: `Phase ${ph}`, f: "x/3", color: "mv" })),
            limits: [{ v: N(p.faultCurrentA / 3), label: "short-time rating", color: "dis" }],
            readouts: [{ l: "Per phase", f: "x/3", d: 0, u: "A", warn: `t>${N(p.faultCurrentA / 3)}` }]
          })
        ),
        "hv-bushing": entry(
          "Creepage distance",
          `${fmt(25 * umOf(p.voltage) / 1e3, 0)} mm`,
          "During a ground fault the healthy phases rise to line voltage, so the bushings are stressed more than in normal service. Clean, long creepage paths keep them from flashing over.",
          "Creepage = Um \xD7 specific creepage of the pollution class.",
          creepageBars({ Um: umOf(p.voltage) / 1e3, have: 25 * umOf(p.voltage) / 1e3 })
        ),
        "neutral-bushing": entry(
          "Neutral voltage during a fault",
          `up to ${fmt(Uph / 1e3, 1)} kV`,
          "In normal service the neutral is near ground potential. During a ground fault the neutral point rises toward the phase voltage; how far depends on the fault resistance. The neutral bushing and cable are insulated for the full phase voltage.",
          "Neutral voltage \u2248 phase voltage \xD7 R_N \xF7 (R_N + R_fault).",
          curve({
            title: "Neutral voltage against fault resistance",
            x: { label: "Fault resistance", unit: "\u03A9", min: 0.1, max: 2e3, step: 0.1, log: true, value: 10, d: 1 },
            y: { label: "Neutral voltage", unit: "kV", min: 0 },
            lines: [{ f: `${N(Uph / 1e3)}*${N(R)}/(${N(R)}+t)`, label: "neutral voltage", color: "mv" }],
            readouts: [
              { l: "Neutral voltage", f: `${N(Uph / 1e3)}*${N(R)}/(${N(R)}+x)`, d: 2, u: "kV" },
              { l: "Fault current", f: `${N(Uph)}/(${N(R)}+x)`, d: 0, u: "A" }
            ]
          })
        ),
        "neutral-ct": entry(
          "Relay sensitivity",
          `${stdAmps(p.faultCurrentA * 1.25)}/5 A, setting 0.5 A`,
          "Faults through high resistance (a tree, dry soil) give a small current. The neutral CT and relay must still see it; the setting decides the highest fault resistance that is still detected.",
          "Detected while the secondary current is above the relay setting.",
          curve({
            title: "Relay current against fault resistance",
            x: { label: "Fault resistance", unit: "\u03A9", min: 1, max: 5e3, step: 1, log: true, value: 100, d: 0 },
            y: { label: "Relay current", unit: "A", log: true, min: 5e-3, max: 2 },
            lines: [{ f: `5*${N(Uph)}/(${N(R)}+t)/${stdAmps(p.faultCurrentA * 1.25)}`, label: "secondary current", color: "lv" }],
            hmarks: [{ v: 0.5, label: "relay setting 0.5 A", color: "dis" }],
            readouts: [
              { l: "Secondary current", f: `5*${N(Uph)}/(${N(R)}+x)/${stdAmps(p.faultCurrentA * 1.25)}`, d: 3, u: "A" },
              { l: "Detected?", f: `${N(Uph)}/(${N(R)}+x)/${stdAmps(p.faultCurrentA * 1.25)}>=0.1?'yes':'no'`, warn: `${N(Uph)}/(${N(R)}+x)/${stdAmps(p.faultCurrentA * 1.25)}<0.1` }
            ]
          })
        ),
        resistor: entry(
          "Energy rating",
          `${fmt(p.faultCurrentA ** 2 * R * p.ratingSeconds / 1e6, 0)} MJ`,
          "All the fault energy goes into the resistor grids as heat. The longer the fault lasts, the hotter they get; stainless steel may reach 760 \xB0C rise, after which the resistor needs time to cool before the next fault.",
          "Temperature rise = current\xB2 \xD7 resistance \xD7 time \xF7 heat capacity.",
          curve({
            title: "Resistor temperature rise against fault duration",
            x: { label: "Fault duration", unit: "s", min: 0.2, max: p.ratingSeconds * 1.5, step: 0.1, value: 2, d: 1 },
            y: { label: "Temperature rise", unit: "K", min: 0 },
            lines: [{ f: `${N(p.faultCurrentA ** 2 * R)}*t/${N(mc)}`, label: "temperature rise", color: "dc" }],
            hmarks: [{ v: 760, label: "760 K limit (IEEE 32)", color: "bad" }],
            readouts: [
              { l: "Temperature rise", f: `${N(p.faultCurrentA ** 2 * R)}*x/${N(mc)}`, d: 0, u: "K", warn: "t>760" },
              { l: "Energy", f: `${N(p.faultCurrentA ** 2 * R)}*x/1e6`, d: 1, u: "MJ" }
            ]
          })
        )
      }
    };
  },
  "protection-panels": (p) => {
    const kv2 = p.lineVoltage / 1e3;
    return {
      node: "protection",
      role: `The protection, metering and dispatch panels. They find faults in milliseconds, open only the breakers that must open, record what happened, count the energy for billing and take orders from the grid operator over the ${fmtV(p.lineVoltage)} line.`,
      main: [
        entry(
          "Fault clearing time",
          "main protection < 30 ms + breaker 50 ms (3 cycles)",
          "The faster a fault is cleared, the shorter the voltage dip that every customer and every power plant nearby sees, and the less damage at the fault. Fast clearing keeps generators in step and inverter plants connected.",
          "Total clearing time = relay time + breaker time.",
          lvrtCurve({ value: 0.09, where: "neighboring storage and wind plants" })
        ),
        entry(
          "Breaker failure backup",
          "50BF after 150 ms",
          "If a breaker fails to open, the breaker-failure function trips all the neighboring breakers. The delay must be long enough to be sure the breaker has failed, but short enough to clear the fault before the system loses stability.",
          "Total = relay + breaker failure delay + neighbor breakers.",
          timeline({
            title: "Clearing a fault when the breaker fails to open",
            steps: [["relay", 20, "lv"], ["breaker should open", 60, "dc"], ["50BF delay", 150, "dis"], ["neighbors open", 60, "bad"]],
            adj: 2,
            x: { label: "Breaker failure delay", unit: "ms", min: 80, max: 400, step: 5, value: 150, d: 0 },
            limit: 300,
            limitLabel: "stability limit (example 300 ms)"
          })
        )
      ],
      parts: {
        "line-protection": entry(
          "Distance zones",
          "zone 1 = 80 % of the line, instantaneous",
          "The distance relay measures the impedance to the fault and so knows roughly where the fault is. Faults close to this end are cleared at once (zone 1); faults near the far end, or beyond it, wait a little so the relay at the other end can act first.",
          "Zone 1: 80 % instant; zone 2: 120 % after 0.3 s; zone 3: backup after 1 s.",
          curve({
            title: "Trip time against fault location (20 km line)",
            x: { label: "Fault distance", unit: "km", min: 0, max: 40, step: 0.5, value: 10, d: 1 },
            y: { label: "Trip time", unit: "s", min: 0, max: 1.3 },
            lines: [{ f: "t<=16?0.03:t<=24?0.33:t<=36?1.03:1/0", label: "trip time", color: "hv" }],
            vmarks: [{ v: 20, label: "far end of the line", color: "mute" }],
            readouts: [
              { l: "Zone", f: "x<=16?'zone 1':x<=24?'zone 2':x<=36?'zone 3':'out of reach'" },
              { l: "Trip time", f: "x<=16?0.03:x<=24?0.33:x<=36?1.03:1/0", d: 2, u: "s" }
            ]
          })
        ),
        "transformer-protection": entry(
          "Differential stability",
          "slope 30 %",
          "The differential relay compares the current into and out of the transformer. Inside faults give a difference and trip at once; for outside faults the two currents should match, but tap position and CT errors make a small difference. The slope keeps the relay stable for these.",
          "Trip only when the difference is above the slope line.",
          curve({
            title: "Differential current for an outside fault at 4 \xD7 rated",
            x: { label: "Mismatch (taps + CT error)", unit: "%", min: 0, max: 50, step: 1, value: 10, d: 0 },
            axis: { label: "Through (bias) current", unit: "pu", min: 0, max: 6 },
            y: { label: "Differential current", unit: "pu", min: 0, max: 3 },
            lines: [
              { f: "max(0.2,t<2?0.3*t:0.6+0.6*(t-2))", label: "trip above this line", color: "bad", dot: false },
              { f: "t*x/100", label: "measured difference", color: "lv", dot: false }
            ],
            readouts: [
              { l: "Difference at 4 pu", f: "4*x/100", d: 2, u: "pu" },
              { l: "Relay stays stable?", f: "4*x/100<1.8?'yes':'no: false trip'", warn: "4*x/100>=1.8" }
            ]
          })
        ),
        "busbar-protection": entry(
          "Breaker failure delay",
          "150 ms",
          "The busbar protection trips every breaker on a faulty bus section at once, and backs up any breaker that fails. A good setting clears the bus fault before the voltage dip spreads.",
          "Bus faults are rare but severe: clear them in one step.",
          timeline({
            title: "Bus fault cleared with one breaker failing",
            steps: [["87B detects", 15, "lv"], ["breakers open", 60, "dc"], ["50BF delay", 150, "dis"], ["backup breakers", 60, "bad"]],
            adj: 2,
            x: { label: "Breaker failure delay", unit: "ms", min: 80, max: 400, step: 5, value: 150, d: 0 },
            limit: 300,
            limitLabel: "300 ms example limit"
          })
        ),
        "fault-recorder": entry(
          "Sampling rate",
          "10 kHz",
          "After a fault, engineers read the recorder to see what happened. A higher sampling rate shows harmonics and fast transients; a recorder that samples too slowly smooths them away and hides the cause.",
          "It can only see up to half the sampling rate (Nyquist).",
          wave({
            title: "A distorted current and what the recorder stores",
            x: { label: "Sampling rate", unit: "Hz", min: 400, max: 1e4, step: 50, log: true, value: 1e3, d: 0 },
            harm: [[5, 0.2], [13, 0.12]],
            spike: [24, 0.8],
            readouts: [
              { l: "Samples per cycle", f: `x/${HZ}`, d: 0 },
              { l: "Highest harmonic it can see", f: `floor(x/${2 * HZ})`, d: 0, warn: "t<13" }
            ]
          })
        ),
        metering: entry(
          "Accuracy class",
          "ANSI C12.20 class 0.2, main + check meter",
          "Revenue meters must be very accurate over the whole load range, because storage stations often run at part load. The check meter catches a faulty main meter.",
          "Possible error = class % \xD7 energy.",
          curve({
            title: "Possible billing error per year",
            x: { label: "Energy per year", unit: "GWh", min: 1, max: 200, step: 1, value: 30, d: 0 },
            y: { label: "Possible error", unit: "MWh", min: 0 },
            lines: [{ f: "t*1000*0.002", label: "class 0.2", color: "data" }, { f: "t*1000*0.005", label: "class 0.5", color: "dis" }],
            readouts: [{ l: "Class 0.2", f: "x*1000*0.002", d: 0, u: "MWh" }]
          })
        ),
        dispatch: entry(
          "AGC update period",
          "4 s",
          "Automatic generation control from the grid operator sends a new power target every few seconds. The station follows each new target at once, so the update period sets how smooth and fast the response looks to the grid.",
          "Shorter periods and fast ramps earn better performance scores in regulation markets.",
          stairs({ title: "Following an AGC ramp of 1 MW per second", period: { label: "Update period", unit: "s", min: 1, max: 10, step: 0.5, value: 4, d: 1 }, axisMax: 30, ramp: [1, 20], y: "Power", unit: "MW" })
        )
      }
    };
  },
  "dc-system": (p) => {
    const cells = dcCells(p.voltage);
    const modA = Math.ceil((p.loadA + p.batteryAh * 0.1) / (p.chargerModules - 1));
    const backup = p.batteryAh * 0.8 / p.loadA;
    return {
      node: "dc",
      role: `The station's own ${p.voltage} V DC supply for relays, breaker trip and close coils and control systems. If the AC supply is lost, its battery keeps the protection working for about ${fmt(backup, 1)} hours, so the station can still clear faults instead of forcing the grid to switch off a wider area.`,
      main: [
        entry(
          "Battery capacity",
          `${p.batteryAh} Ah`,
          "In a blackout the DC battery is all that keeps the protection and the breakers working. If it runs flat, the station can no longer trip a faulty circuit, and faults must be cleared by the grid upstream, switching off much more.",
          "Backup time \u2248 0.8 \xD7 capacity \xF7 load current.",
          backupCurve({ usable: p.batteryAh * 0.8, unit: "A", min: 2, max: 60, value: p.loadA, need: 2, needLabel: "typical requirement 2 h" })
        ),
        entry(
          "End-of-discharge voltage",
          `${fmt(cells * 1.8, 0)} V (1.80 V per cell)`,
          "As the battery discharges, the DC voltage falls. Trip and close coils need a minimum voltage to operate (about 70 % and 85 % of rated); below that a breaker may fail to open or close when asked.",
          "Size the battery so the voltage at the end of the backup time is still above the coil limits.",
          curve({
            title: "DC bus voltage during a discharge",
            x: { label: "DC load", unit: "A", min: 2, max: 60, step: 1, value: p.loadA, d: 0 },
            axis: { label: "Time without AC supply", unit: "h", min: 0, max: 20 },
            y: { label: "Bus voltage", unit: "V", min: p.voltage * 0.6, max: p.voltage * 1.1 },
            lines: [{ f: `${cells}*max(1.6,2.05-0.25*(t/(${N(p.batteryAh * 0.8)}/x))**3)`, label: "bus voltage", color: "dc", dot: false }],
            hmarks: [{ v: p.voltage * 0.85, label: "close coils need 85 %", color: "dis" }, { v: p.voltage * 0.7, label: "trip coils need 70 %", color: "bad" }],
            readouts: [{ l: "Time until the battery is empty", f: `${N(p.batteryAh * 0.8)}/x`, d: 1, u: "h" }]
          })
        )
      ],
      parts: {
        chargers: entry(
          "N+1 redundancy",
          `${p.chargerModules} \xD7 ${modA} A`,
          "The chargers feed the DC loads and recharge the battery after an outage. One spare module means a module can fail (or be replaced) without the DC system running on its battery.",
          "With one module out, the rest must still carry the load plus the battery charge current.",
          bars({
            title: "Charger capacity against demand",
            x: { label: "DC load", unit: "A", min: 1, max: Math.round(modA * p.chargerModules * 1.2), step: 1, value: p.loadA, d: 0 },
            unit: "A",
            items: [
              { label: "Demand (load + battery charge)", f: `x+${N(p.batteryAh * 0.1)}`, color: "dc" },
              { label: "All modules working", f: N(modA * p.chargerModules), color: "data" },
              { label: "One module failed", f: N(modA * (p.chargerModules - 1)), color: "lv" }
            ],
            readouts: [{ l: "Margin with one module failed", f: `${N(modA * (p.chargerModules - 1))}-x-${N(p.batteryAh * 0.1)}`, d: 0, u: "A", warn: "t<0" }]
          })
        ),
        battery: entry(
          "Battery room temperature",
          "design life 12 years at 25 \xB0C",
          "Lead-acid batteries age faster when warm. A battery that is older than expected may not last through a blackout, and nobody notices until the day it is needed. Battery rooms are kept cool and the battery is tested regularly.",
          "Life about halves for every 10 \xB0C above 25 \xB0C.",
          curve({
            title: "Battery life against room temperature",
            x: { label: "Room temperature", unit: "\xB0C", min: 15, max: 45, step: 1, value: 25, d: 0 },
            y: { label: "Expected life", unit: "years", min: 0 },
            lines: [{ f: "12*2**(-(max(t,20)-25)/10)", label: "expected life", color: "data" }],
            readouts: [{ l: "Expected life", f: "12*2**(-(max(x,20)-25)/10)", d: 1, u: "years", warn: "t<8" }]
          })
        ),
        "dc-feeders": entry(
          "Selectivity",
          "MCB C16 under a 50 A battery fuse",
          "A short circuit in one DC circuit must open only that circuit's breaker, not the battery fuse, or every relay and trip coil in the station loses its supply at once. At very high currents the fuse can be faster than the breaker, so the levels are checked.",
          "The upstream device must be slower at every possible fault current.",
          tcc({
            title: "Feeder MCB and battery fuse",
            x: { label: "Fault current", unit: "A", min: 20, max: 4e3, step: 1, log: true, value: 300, d: 0 },
            axis: { label: "Current", unit: "A", min: 20, max: 4e3, log: true },
            lines: [
              { f: "t>=160?0.01:t>23?60*(23/t)**2:1/0", label: "feeder MCB C16", color: "lv" },
              { f: fuseT(100, 10, "t"), label: "battery fuse 50 A", color: "dc" }
            ],
            readouts: [
              { l: "MCB opens after", f: "x>=160?0.01:x>23?60*(23/x)**2:1/0", d: 3, u: "s" },
              { l: "Fuse melts after", f: fuseT(100, 10, "x"), d: 3, u: "s", inf: "does not melt" },
              { l: "Only the MCB opens?", f: `(x>=160?0.01:x>23?60*(23/x)**2:1/0)<(${fuseT(100, 10, "x")})?'yes':'no: the battery fuse goes too'`, warn: `(x>=160?0.01:x>23?60*(23/x)**2:1/0)>=(${fuseT(100, 10, "x")})` }
            ]
          })
        ),
        "insulation-monitor": entry(
          "Alarm setting",
          "25 k\u03A9 (pre-warning 100 k\u03A9)",
          "The DC system is not grounded, so a single ground fault does no harm. But a second one can connect a trip coil to the supply through ground and open a breaker by itself. The insulation monitor finds the first fault while it is still harmless.",
          "Find and fix the first ground fault before a second one appears.",
          curve({
            title: "Current through a trip-coil input with a ground fault",
            x: { label: "Insulation resistance", unit: "k\u03A9", min: 1, max: 1e3, step: 1, log: true, value: 50, d: 0 },
            y: { label: "Current into the coil input", unit: "mA", log: true, min: 0.05, max: 200 },
            lines: [{ f: `${p.voltage}/(t+2)`, label: "stray current", color: "dc" }],
            hmarks: [{ v: 10, label: "binary input may pick up (10 mA)", color: "bad" }],
            vmarks: [{ v: 25, label: "alarm", color: "dis" }, { v: 100, label: "pre-warning", color: "mute" }],
            readouts: [
              { l: "Stray current", f: `${p.voltage}/(x+2)`, d: 1, u: "mA", warn: "t>10" },
              { l: "State", f: "x<25?'ALARM':x<100?'pre-warning':'healthy'", warn: "x<25" }
            ]
          })
        )
      }
    };
  },
  gis: (p) => {
    const kv2 = p.voltage / 1e3;
    const um = umOf(p.voltage);
    const bil = bilOf(um);
    const [x0, x1, z0, z1] = p.hall;
    const depth = z1 - z0;
    const nb = p.bays.length;
    const ends = Math.max(1, x1 - x0 - nb * p.bw);
    const hallArea = (x1 - x0) * depth;
    const ais = `${N(2.2 + 0.06 * kv2)}*${N(30 + 0.15 * kv2)}`;
    const gis = `${N(depth)}*(x*${N(p.bw)}+${N(ends)})`;
    const kg = gasKg(p);
    const vph = um / SQ3 * Math.SQRT2 / 1e3;
    const icPerKm = p.voltage / SQ3 * 2 * Math.PI * HZ * 2e-7;
    return {
      node: "hv-bay",
      role: `The ${fmtV(p.voltage)} switchyard packed into grounded metal tubes filled with SF6 gas, standing indoors in a GIS hall. It does the same job as an outdoor bay (busbar, disconnectors, circuit breakers, current and voltage transformers, surge arresters) between the main transformer and the grid line, in about a tenth of the space, safe from rain, dust and salt.`,
      main: [
        entry(
          "Space against an outdoor bay",
          `${fmt(hallArea, 0)} m\xB2 hall for ${nb} bays`,
          "In SF6 the insulation distances shrink from meters to centimeters, so a whole bay fits in a row of tubes a little more than one meter wide. This is why GIS is chosen in cities, on small sites, near the coast or in polluted areas, even though the equipment costs more than an outdoor switchyard.",
          "A GIS needs about 5 to 15 % of the area of an outdoor switchyard of the same voltage.",
          bars({
            title: "Area needed against the number of bays",
            x: { label: "Number of bays", unit: "", min: 1, max: 12, step: 1, value: nb, d: 0 },
            unit: "m\xB2",
            items: [
              { label: "Outdoor switchyard (AIS)", f: `x*${ais}`, color: "hv" },
              { label: "GIS hall", f: gis, color: "data" }
            ],
            readouts: [
              { l: "Outdoor switchyard", f: `x*${ais}`, d: 0, u: "m\xB2" },
              { l: "GIS hall", f: gis, d: 0, u: "m\xB2" },
              { l: "Space saved", f: `100*(1-(${gis})/(x*${ais}))`, d: 0, u: "%" }
            ]
          })
        ),
        entry(
          "Breaking current",
          `${p.breakingKA} kA`,
          "Every breaker of the GIS must interrupt the largest fault current the grid can push into this node. The fault level rises when new lines and plants are added; a GIS is hard to upgrade later, so it is bought with a margin.",
          "Fault current = grid short-circuit power \xF7 (\u221A3 \xD7 voltage).",
          curve({
            title: "Fault current against grid strength at the GIS",
            x: { label: "Grid short-circuit power", unit: "MVA", min: 500, max: 4e4, step: 10, log: true, value: Math.min(3e4, 4e3 * (kv2 / 110)), d: 0 },
            y: { label: "Fault current", unit: "kA", min: 0 },
            lines: [{ f: `t/${N(SQ3 * kv2)}`, label: "fault current", color: "bad" }],
            hmarks: [{ v: p.breakingKA, label: `breaker ${p.breakingKA} kA`, color: "dis" }],
            readouts: [
              { l: "Fault current", f: `x/${N(SQ3 * kv2)}`, d: 1, u: "kA", warn: `t>${p.breakingKA}` },
              { l: "Margin to the breaker rating", f: `100*(1-x/${N(SQ3 * kv2)}/${p.breakingKA})`, d: 0, u: "%", warn: "t<0" }
            ]
          })
        ),
        entry(
          "SF6 gas density",
          "0.60 MPa at 20 \xB0C (alarm 0.55, lock-out 0.50)",
          `The gas is the insulation and, in the breaker, the arc-quenching medium. If it leaks, the insulation gets weaker; the density monitors give an alarm first and then block the breaker before it could fail to break a fault. SF6 is also a very strong greenhouse gas: this GIS holds about ${fmt(kg, 0)} kg, so a leak matters for the climate too.`,
          "Leak rate below 0.5 % per year (IEEE C37.122); modern GIS reach 0.1 %.",
          curve({
            title: "Breaker gas pressure (at 20 \xB0C) over the years",
            x: { label: "Leak rate", unit: "% per year", min: 0.05, max: 3, step: 0.01, log: true, value: 0.5, d: 2 },
            axis: { label: "Years in service", unit: "years", min: 0, max: 40 },
            y: { label: "Gauge pressure at 20 \xB0C", unit: "MPa", min: 0.3, max: 0.65 },
            lines: [{ f: "0.7*(1-x/100)**t-0.1", label: "gas pressure", color: "data", dot: false }],
            hmarks: [{ v: 0.55, label: "alarm 0.55 MPa: refill", color: "dis" }, { v: 0.5, label: "lock-out 0.50 MPa: breaker blocked", color: "bad" }],
            readouts: [
              { l: "Years until the alarm", f: "log(0.65/0.7)/log(1-x/100)", d: 1, u: "years", warn: "t<10" },
              { l: "Years until lock-out", f: "log(0.6/0.7)/log(1-x/100)", d: 1, u: "years" },
              { l: "SF6 lost per year", f: `x/100*${N(kg)}`, d: 1, u: "kg" }
            ]
          })
        )
      ],
      parts: {
        busbar: entry(
          "Conductor temperature",
          `${p.ratedCurrent} A, contacts \u2264 105 \xB0C`,
          "Current heats the aluminum conductor and its plug-in contacts. Inside a closed tube the heat can only leave through the gas and the enclosure, so the temperature limits of the contacts (105 \xB0C for silver-plated contacts in SF6) and of the enclosure (touchable, 70 \xB0C) set the rated current.",
          "Temperature rise \u221D current\xB2; the rating assumes 40 \xB0C room air.",
          thermalCurve({ title: "Contact temperature against busbar current", In: p.ratedCurrent, rise: 50, amb: 40, limit: 105, limitLabel: "contacts in SF6 105 \xB0C" })
        ),
        "bus-disconnector": entry(
          "Very fast transients (VFTO)",
          "up to about 2.5 pu",
          "A disconnector moves slowly, so while it opens or closes small charges spark across the gap many times. In the short, low-loss tubes of a GIS each spark starts a voltage wave that rises in a few nanoseconds. These very fast transients stress the insulation of the GIS, the bushings and the transformer windings next to it.",
          "Peak \u2248 1 + (1 + trapped charge) \xD7 damping, in pu of the phase peak; it matters most above 300 kV.",
          curve({
            title: "Voltage on the disconnected side when the gap sparks",
            x: { label: "Charge left on the disconnected side", unit: "pu", min: 0, max: 1, step: 0.05, value: 0.5, d: 2 },
            axis: { label: "Time after the spark", unit: "ns", min: 0, max: 300 },
            y: { label: "Voltage", unit: "pu", min: -1.2, max: 3 },
            lines: [{ f: "1-(1+x)*cos(2*PI*t/50)*exp(-t/100)", label: "voltage", color: "hv", dot: false }],
            hmarks: [{ v: 1, label: "normal peak", color: "mute" }],
            readouts: [
              { l: "Highest peak", f: "1+(1+x)*exp(-0.25)", d: 2, u: "pu", warn: "t>2.5" },
              { l: "Highest peak", f: `(1+(1+x)*exp(-0.25))*${N(vph)}`, d: 0, u: "kV" },
              { l: "Margin to the BIL", f: `100*(${N(bil)}/((1+(1+x)*exp(-0.25))*${N(vph)})-1)`, d: 0, u: "%" }
            ]
          })
        ),
        breaker: entry(
          "Fault clearing time",
          "\u2248 60 ms (relay + three-cycle breaker)",
          "A fault must be cleared before nearby generators lose step and before the arc burns through an enclosure. The time is the sum of the relay, the opening of the breaker and the arcing until the current passes zero. The SF6 breaker opens in about 30 ms.",
          "Relay + breaker opening + arcing; the grid code usually asks for less than 100 ms.",
          timeline({
            title: "From the fault to a dead circuit",
            steps: [["protection relay", 20, "data"], ["breaker opening", 30, "dc"], ["arcing until current zero", 12, "bad"]],
            adj: 1,
            x: { label: "Breaker opening time", unit: "ms", min: 15, max: 80, step: 1, value: 30, d: 0 },
            limit: 100,
            limitLabel: "grid code 100 ms"
          })
        ),
        mechanism: entry(
          "Rated operating sequence",
          "O \u2013 0.3 s \u2013 CO \u2013 3 min \u2013 CO",
          "The spring mechanism stores the energy for one closing and one more opening, so after a trip the breaker can reclose and open again without waiting for the motor. Then the motor recharges the closing spring in about 15 s.",
          "A charged mechanism must manage open, wait 0.3 s, close-open without any outside energy.",
          timeline({
            title: "Auto-reclosing onto a fault that has not gone",
            steps: [["relay", 20, "lv"], ["breaker opens", 30, "dc"], ["dead time", 300, "dis"], ["breaker closes", 60, "data"], ["opens again", 30, "dc"]],
            adj: 2,
            x: { label: "Dead time", unit: "ms", min: 200, max: 1500, step: 10, value: 300, d: 0 }
          })
        ),
        ct: entry(
          "Accuracy limit",
          `${p.ctPrimary}/5 A, C800`,
          "The ring cores sit around the conductor outside the gas. Protection cores must stay accurate during a fault with a DC offset, when the current is many times the rating; above the accuracy limit the core saturates and the relay sees too little current.",
          "C800 (IEEE C57.13): at most 10 % error up to 20 \xD7 rated current with up to 800 V at the terminals.",
          ctCurve({ ratio: `${p.ctPrimary} A`, alf: 20, rated: p.ctPrimary })
        ),
        "feeder-disconnector": entry(
          "Induced current in the grounding switch",
          "class B: about 80 A",
          "When a line is grounded for work while its neighbor on the same towers stays in service, the live circuit induces a current in the grounded one. The grounding switch must make and break this current. The fast grounding switch can also close onto a live conductor without damage.",
          "Induced current \u2248 5 to 10 % of the current in the parallel line; class B is chosen for double-circuit lines.",
          curve({
            title: "Current induced in the grounded line",
            x: { label: "Current in the parallel line", unit: "A", min: 100, max: 4e3, step: 10, value: 1e3, d: 0 },
            y: { label: "Induced current", unit: "A", min: 0 },
            lines: [{ f: "0.06*t", label: "induced current", color: "hv" }],
            hmarks: [{ v: 50, label: "class A about 50 A", color: "mute" }, { v: 80, label: "class B about 80 A", color: "dis" }],
            readouts: [
              { l: "Induced current", f: "0.06*x", d: 0, u: "A", warn: "t>80" },
              { l: "Grounding switch needed", f: "0.06*x<=50?'class A is enough':0.06*x<=80?'class B':'special design'", warn: "0.06*x>80" }
            ]
          })
        ),
        vt: entry(
          "Accuracy class",
          "0.3 for revenue metering, 1.2 for protection (IEEE C57.13)",
          "The inductive voltage transformer gives the meter and the relays a copy of the busbar or line voltage (120 V, or 69.3 V line to neutral). Its error depends on the burden (the devices connected): too many meters and relays on one winding push it out of its class, and the bill becomes wrong.",
          "Class 0.3 holds from no burden up to the rated burden (W, X, Y, Z: 12.5 to 200 VA).",
          curve({
            title: "Ratio error against the connected burden",
            x: { label: "Connected burden", unit: "VA", min: 0, max: 60, step: 1, value: 20, d: 0 },
            y: { label: "Ratio error", unit: "%", min: -0.5, max: 0.4 },
            lines: [{ f: "0.1-0.008*t", label: "ratio error", color: "hv" }],
            hmarks: [{ v: 0.3, label: "+0.3 %", color: "dis" }, { v: -0.3, label: "\u22120.3 % (class 0.3)", color: "dis" }],
            vmarks: [{ v: 30, label: "rated 30 VA", color: "mute" }],
            readouts: [
              { l: "Ratio error", f: "0.1-0.008*x", d: 2, u: "%", warn: "abs(t)>0.3" },
              { l: "Within class 0.3?", f: "abs(0.1-0.008*x)<=0.3?'yes':'no: meter reads wrong'", warn: "abs(0.1-0.008*x)>0.3" }
            ]
          })
        ),
        arrester: entry(
          "Protection level",
          `residual ${fmt(kv2 * 2.3, 0)} kV at 10 kA`,
          "Lightning surges come in from the overhead line. An arrester at the entry of the GIS (gas-insulated or outdoor) limits them; inside the GIS the surge impedance is low and the distances short, so one arrester protects a long stretch of busbar.",
          "BIL margin above the arrester residual voltage \u2265 20 %.",
          insulationBars({ Um: um / 1e3, bil, ures: kv2 * 2.3 })
        ),
        outlet: p.outlet === "cable" ? entry(
          "Charging current of the cable",
          `${fmt(icPerKm, 1)} A per km`,
          "A high-voltage cable is a long capacitor. Even with no load it draws a charging current that uses part of the cable rating and of the breaker, and it raises the voltage at the open end. Long cables need a shunt reactor.",
          `Charging current = U \xF7 \u221A3 \xD7 2\u03C0 \xD7 ${HZ} Hz \xD7 C \xD7 length; C \u2248 0.2 \xB5F per km for XLPE.`,
          curve({
            title: "Charging current against cable length",
            x: { label: "Cable length", unit: "km", min: 0.1, max: 30, step: 0.1, value: 1, d: 1 },
            y: { label: "Charging current", unit: "A", min: 0 },
            lines: [{ f: `${N(icPerKm)}*t`, label: "charging current", color: "hv" }],
            hmarks: [{ v: p.ratedCurrent * 0.1, label: "10 % of the rated current", color: "dis" }],
            readouts: [
              { l: "Charging current", f: `${N(icPerKm)}*x`, d: 0, u: "A", warn: `t>${N(p.ratedCurrent * 0.1)}` },
              { l: "Reactive power of the cable", f: `${N(SQ3 * kv2 * icPerKm / 1e3)}*x`, d: 1, u: "Mvar" }
            ]
          })
        ) : entry(
          "Creepage distance",
          `${fmt(25 * um / 1e3, 0)} mm`,
          "The SF6/air bushing is where the gas insulation ends and the outdoor air begins. Its silicone sheds get wet and dirty; enough creepage stops surface discharges from growing into a flashover.",
          "Creepage = Um \xD7 specific creepage of the pollution class.",
          creepageBars({ Um: um / 1e3, have: 25 * um / 1e3 })
        ),
        "gas-monitoring": entry(
          "Temperature compensation",
          "density monitor set to 20 \xB0C",
          "The pressure of a closed gas volume falls in the cold and rises in the sun, even though no gas is lost. A density monitor corrects the reading to 20 \xB0C, so it gives an alarm only when gas has really leaked. A plain pressure gauge would give false alarms every winter night.",
          "At constant density the absolute pressure \u221D absolute temperature (273 + \xB0C).",
          curve({
            title: "Gauge pressure against gas temperature (no leak)",
            x: { label: "Gas temperature", unit: "\xB0C", min: -30, max: 50, step: 1, value: -10, d: 0 },
            y: { label: "Gauge pressure", unit: "MPa", min: 0.4, max: 0.7 },
            lines: [
              { f: "0.7*(t+273)/293-0.1", label: "plain pressure gauge", color: "dc" },
              { f: "0.6+0*t", label: "density monitor (at 20 \xB0C)", color: "data", dash: true }
            ],
            hmarks: [{ v: 0.55, label: "alarm 0.55 MPa", color: "dis" }],
            readouts: [
              { l: "Plain gauge shows", f: "0.7*(x+273)/293-0.1", d: 3, u: "MPa", warn: "t<0.55" },
              { l: "Density monitor shows", f: "0.6", d: 2, u: "MPa" },
              { l: "A plain gauge would", f: "0.7*(x+273)/293-0.1<0.55?'give a false alarm':'stay quiet'", warn: "0.7*(x+273)/293-0.1<0.55" }
            ]
          })
        ),
        lcc: entry(
          "Interlocking",
          "breaker \u2192 disconnectors \u2192 grounding",
          'The local control cubicle shows the bay on a mimic diagram and lets the operator switch it on site. Its interlocks allow only the safe order: a disconnector never opens under load, and a grounding switch never closes onto a live conductor. Three-position switches cannot be in "connected" and "grounded" at the same time.',
          "Breaker first, disconnectors next, grounding last; back in the reverse order.",
          timeline({
            title: "Taking a GIS bay out of service",
            steps: [["open breaker", 0.05, "dc"], ["open busbar disconnector", 4, "hv"], ["open feeder disconnector", 4, "hv"], ["check no voltage", 2, "mute"], ["close grounding switches", 4, "data"]],
            adj: 1,
            unit: "s",
            d: 1,
            x: { label: "Disconnector motor time", unit: "s", min: 2, max: 15, step: 0.5, value: 4, d: 1 }
          })
        )
      }
    };
  },
  building: (p) => {
    const crane = craneT(p);
    const V = p.volume;
    const Ie = 0.15 * p.faultKA * 1e3;
    const roomText = {
      "gis-hall": "the GIS",
      "switch-room": "the MV switchgear",
      "control-room": "the protection panels, the DC system and the EMS"
    }[p.use];
    const node = { "gis-hall": "hv-bay", "switch-room": "switchgear", "control-room": ["ems", "protection", "dc"] }[p.use];
    const dp = `0.24*${N(p.faultKA)}*t/${N(V)}`;
    return {
      node,
      role: `A see-through ${p.u.name.toLowerCase()} around ${roomText}. Indoors the equipment is safe from rain, dust, salt and sun, and the room stays inside the temperature range of its ratings. The building is part of the electrical design: it has a grounding ring for every metal part, cable trenches and trays${p.crane ? ", and a crane to lift heavy modules" : ""}.`,
      main: [
        entry(
          "Room temperature and current rating",
          "kept between 5 and 40 \xB0C",
          `The ratings of ${roomText} assume at most 40 \xB0C air around it. In a hotter room the same current makes the contacts and conductors hotter than allowed, so the equipment must carry less, or it ages faster. Heat from the losses inside must leave the room.`,
          "Allowed current \u2248 rated \xD7 \u221A((105 \u2212 room) \xF7 (105 \u2212 40)).",
          curve({
            title: "Current the equipment may carry against room temperature",
            x: { label: "Room temperature", unit: "\xB0C", min: 0, max: 55, step: 1, value: 40, d: 0 },
            y: { label: "Allowed current", unit: "% of rated", min: 60, max: 140 },
            lines: [{ f: "100*sqrt((105-t)/65)", label: "allowed current", color: "lv" }],
            hmarks: [{ v: 100, label: "rated current", color: "mute" }],
            vmarks: [{ v: 40, label: "rating assumes 40 \xB0C", color: "dis" }],
            readouts: [
              { l: "Allowed current", f: "100*sqrt((105-x)/65)", d: 0, u: "% of rated", warn: "t<100" }
            ]
          })
        ),
        entry(
          "Grounding conductor size",
          `copper ${p.bar[0]} \xD7 ${p.bar[1]} mm (${p.barMM2} mm\xB2)`,
          "The grounding ring must carry the ground-fault current until the protection clears it, without melting or loosening its joints. The heat has no time to leave, so the copper cross-section is set by the current and the time.",
          "Copper: cross-section = I \xD7 \u221At \xF7 143 (mm\xB2, A, s), for 250 \xB0C at the end of the fault.",
          curve({
            title: "Copper needed against the ground-fault current (1 s)",
            x: { label: "Ground-fault current", unit: "kA", min: 5, max: 80, step: 0.5, value: p.faultKA, d: 1 },
            y: { label: "Copper cross-section", unit: "mm\xB2", min: 0 },
            lines: [{ f: "t*1000/143", label: "needed for 1 s", color: "dc" }, { f: "t*1000*sqrt(3)/143", label: "needed for 3 s", color: "bad", dash: true }],
            hmarks: [{ v: p.barMM2, label: `ring ${p.barMM2} mm\xB2`, color: "data" }],
            readouts: [
              { l: "Needed for 1 s", f: "x*1000/143", d: 0, u: "mm\xB2", warn: `t>${p.barMM2}` },
              { l: "Needed for 3 s", f: "x*1000*sqrt(3)/143", d: 0, u: "mm\xB2", warn: `t>${p.barMM2}` }
            ]
          })
        )
      ],
      parts: {
        structure: entry(
          "Pressure from an internal arc",
          `${fmt(V, 0)} m\xB3 of air`,
          "If an arc burns inside a switchgear panel or a GIS enclosure, it heats the gas and the hot gas is let out into the room through relief flaps or discs. The pressure in the room rises with the arc energy and falls with the room volume; small rooms need pressure relief openings or ducts to the outside.",
          "Pressure rise \u2248 0.2 \xD7 arc energy \xF7 room volume (arc energy \u2248 3 \xD7 400 V \xD7 I \xD7 t).",
          curve({
            title: `Room pressure rise from an arc of ${N(p.faultKA)} kA`,
            x: { label: "Arc duration", unit: "ms", min: 20, max: 1e3, step: 5, log: true, value: 100, d: 0 },
            y: { label: "Pressure rise", unit: "kPa", min: 0 },
            lines: [{ f: dp, label: "pressure rise", color: "bad" }],
            hmarks: [{ v: 1, label: "relief needed (example 1 kPa)", color: "dis" }],
            readouts: [
              { l: "Arc energy", f: `1.2*${N(p.faultKA)}*x/1000`, d: 1, u: "MJ" },
              { l: "Pressure rise", f: dp.replace(/\bt\b/g, "x"), d: 2, u: "kPa", warn: "t>1" }
            ]
          })
        ),
        "earthing": entry(
          "Touch voltage",
          "below about 680 V for a 0.5 s fault (IEEE 80, crushed rock)",
          "During a ground fault part of the current flows into the soil and raises the whole ground grid against remote ground. The ring and the bonds keep every metal part in the room at almost the same voltage as the floor, so a person touching an enclosure feels only a small part of that rise.",
          "Touch voltage \u2248 10 % of the ground potential rise with a dense mesh; IEEE 80 allows (1000 + 1.5 \xD7 Cs \xD7 \u03C1s) \xD7 0.116 \xF7 \u221At \u2248 680 V for a 50 kg person, 0.5 s, on 3000 \u03A9\xB7m crushed rock.",
          curve({
            title: "Touch voltage against the ground resistance of the station",
            x: { label: "Ground resistance of the station", unit: "\u03A9", min: 0.05, max: 2, step: 0.01, log: true, value: 0.3, d: 2 },
            y: { label: "Touch voltage", unit: "V", min: 0 },
            lines: [{ f: `0.1*${N(Ie)}*t`, label: "touch voltage", color: "bad" }],
            hmarks: [{ v: 680, label: "allowed 680 V (IEEE 80, 0.5 s)", color: "dis" }],
            readouts: [
              { l: "Current into the ground", f: N(Ie), d: 0, u: "A" },
              { l: "Ground potential rise", f: `${N(Ie)}*x`, d: 0, u: "V" },
              { l: "Touch voltage", f: `0.1*${N(Ie)}*x`, d: 0, u: "V", warn: "t>680" }
            ]
          })
        ),
        "cable-trench": entry(
          "Cables side by side",
          "grouping factor 0.76 for 6 cables",
          "Cables lying next to each other on a tray or in a trench heat each other. Each one must carry less current than it could alone, or its insulation gets too hot and ages fast.",
          "Grouping factor \u2248 0.7 + 0.3 \xF7 n^0.9 for one layer of touching cables (IEC 60364-5-52).",
          curve({
            title: "Current a cable may carry against the number of cables beside it",
            x: { label: "Cables side by side", unit: "", min: 1, max: 12, step: 1, value: 6, d: 0 },
            y: { label: "Allowed current", unit: "% of a single cable", min: 50, max: 105 },
            lines: [{ f: "100*(0.7+0.3/t**0.9)", label: "allowed current", color: "mv" }],
            readouts: [
              { l: "Grouping factor", f: "0.7+0.3/x**0.9", d: 2 },
              { l: "240 mm\xB2 copper (430 A alone)", f: "430*(0.7+0.3/x**0.9)", d: 0, u: "A" }
            ]
          })
        ),
        crane: entry(
          "Crane capacity",
          `${crane} t`,
          "The heaviest piece to lift is a breaker or a busbar module filled with gas. The crane must lift it with a margin, and the hall must be high enough for the hook to lift a module over its neighbors.",
          "Heaviest module \u2248 0.8 t + 12 kg per kV (a rough guide; the maker gives the real mass).",
          bars({
            title: "Heaviest GIS module against crane capacity",
            x: { label: "GIS voltage", unit: "kV", min: 66, max: 550, step: 1, value: p.height > 9 ? 230 : 138, d: 0 },
            unit: "t",
            items: [
              { label: "Heaviest module", f: "0.8+0.012*x", color: "hv" },
              { label: "Crane capacity", f: N(crane), color: "data" }
            ],
            readouts: [{ l: "Margin", f: `${N(crane)}-(0.8+0.012*x)`, d: 1, u: "t", warn: "t<0" }]
          })
        )
      }
    };
  }
};
function fmtV(v) {
  return v >= 1e3 ? `${+(v / 1e3).toFixed(2)} kV` : `${v} V`;
}

// src/diagrams/library.js
var INTRO = { ...STORAGE_INTRO, ...GRID_INTRO };
var index = null;
var toModel = (m) => m == null ? null : m instanceof StationModel ? m : new StationModel(m);
var clone = (o) => JSON.parse(JSON.stringify(o));
var MAIN_NAMES = Object.freeze({
  "battery-container": { "Energy and C-rate": "energy", "State of charge (SOC) window": "soc-window" },
  "dc-combiner": { "Busbar rated current": "busbar-current", "Voltage match before connecting": "voltage-match" },
  pcs: { "Apparent power S": "pq", Efficiency: "efficiency", "DC voltage window": "dc-window" },
  "mv-skid": { "Rating of the skid": "rating", "Efficiency PCS + transformer": "efficiency" },
  transformer: { "Rated power and load": "load", "Short-circuit impedance uk": "uk", Losses: "losses" },
  switchgear: { "Busbar rated current": "busbar-current", "Short-circuit rating": "short-circuit" },
  "hv-bay": { "Breaking current": "breaking-current", "Rated current and CT ratio": "ct-ratio" },
  gis: { "Space against an outdoor bay": "footprint", "Breaking current": "breaking-current", "SF6 gas density": "gas-density" },
  grid: { "Grid strength (short-circuit power)": "strength", "Connection voltage": "voltage" },
  svg: { "Reactive power rating": "rating", "Voltage control slope": "slope" },
  "aux-transformer": { "Rating against auxiliary load": "rating", Impedance: "impedance" },
  "grounding-transformer": { "Ground-fault current": "fault-current", "Rating time": "rating-time" },
  "protection-panels": { "Fault clearing time": "clearing-time", "Breaker failure backup": "breaker-failure" },
  "dc-system": { "Battery capacity": "capacity", "End-of-discharge voltage": "end-voltage" },
  ems: { "Response time": "response-time", "Frequency droop": "droop" },
  building: { "Room temperature and current rating": "temperature", "Grounding conductor size": "earthing-conductor" }
});
var slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
var USE_FIELDS = Object.freeze({
  use: 'The name of a ready-made diagram (pgl_diagram_library lists them), e.g. "transformer/losses", "pcs:igbt", "station/pq".',
  of: 'Lectures: the unit of the station whose numbers it shows, e.g. "MT" (default: the first unit of that type).',
  params: `Parameters of the equipment when there is no station (a page), e.g. { "ratedMVA": 50 }; in a lecture they change the unit's own.`,
  id: 'Name for "set:" and "mark:" (default: the last part of "use", e.g. "losses").',
  title: "Another title.",
  note: "Another note under the diagram (default: the rule of thumb).",
  h: "Height in px.",
  value: "Where the slider starts.",
  follow: "Lectures: the slider follows a live value of the station (P, soc, load \u2026).",
  drive: "Lectures: the slider sets the station's power or state of charge (slider 0\u2026100)."
});
var TOPICS = /* @__PURE__ */ new Map();
function defineTopicDiagram(t) {
  if (!t || !/^[a-z]+\/[a-z0-9-]+$/.test(t.id || "")) throw new Error(`defineTopicDiagram: "id" must look like "grid/frequency-dip" (got ${JSON.stringify(t?.id)})`);
  if (!t.name || !t.description || typeof t.build !== "function") throw new Error(`defineTopicDiagram(${t.id}): name, description and build(ctx) are required`);
  TOPICS.set(t.id, Object.freeze({ station: "uses", ...t }));
  index = null;
  return t;
}
defineTopicDiagram({
  id: "station/single-line",
  topic: "station",
  name: "The station on one line",
  description: "The single-line diagram of the lecture's own station: grid at the top, batteries at the bottom, wires colored by voltage level. Its breakers open and close the breakers of the 3D model; a click on a unit flies the model to it.",
  station: "needs",
  build: () => ({ kind: "single-line", title: "The station on one line", from: "station", note: "Gray lines carry no voltage. Squares are breakers: click one to switch it." })
});
defineTopicDiagram({
  id: "station/pq",
  topic: "station",
  name: "What the station can give: P and Q",
  description: "The P-Q capability circle of all the station's inverters together, with the reactive power left at the slider's active power and, in a lecture, the live operating point.",
  build: ({ ratings }) => {
    const S = ratings ? ratings.S : 2.75;
    const P = ratings ? ratings.P : 2.5;
    const step = S > 20 ? 0.5 : S > 5 ? 0.1 : 0.05;
    return {
      kind: "pq",
      title: ratings ? "What the station can give: P and Q" : "What one PCS can give: P and Q",
      S: ratings ? "station" : S,
      Pmax: ratings ? "station" : P,
      live: !!ratings,
      x: { label: "Active power P", unit: "MW", min: -+P.toFixed(2), max: +P.toFixed(2), step, value: +(P * 0.8).toFixed(2), d: 2 },
      readouts: [{ l: "Reactive power left", k: "Qleft", d: 2, u: "Mvar" }, ...ratings ? [{ l: "Q now", live: "Q", d: 2, u: "Mvar" }] : []]
    };
  }
});
defineTopicDiagram({
  id: "station/power",
  topic: "station",
  name: "Power at the grid, live",
  description: "A live trend of the power the station gives to the grid (+) or takes from it (\u2212), with the EMS target. Changes as soon as the mode or the power changes.",
  station: "needs",
  build: () => ({ kind: "trend", title: "Power at the grid and the EMS target (live)", series: ["P", "target"], span: 60 })
});
defineTopicDiagram({
  id: "station/duration",
  topic: "station",
  name: "Power and how long it lasts",
  description: "How long a full battery lasts at each power, with a slider that sets the station's power and the live power and state of charge under it: drag it and the station follows.",
  station: "needs",
  build: ({ ratings }) => {
    const hours = ratings && ratings.P > 0 && ratings.E > 0 ? ratings.E / ratings.P : 2;
    const use = +(hours * 0.9).toFixed(3);
    return {
      kind: "curve",
      title: "Power you ask for, and how long a full battery lasts",
      drive: "power",
      x: { label: "Power", unit: "% of rated", min: 5, max: 100, step: 5, value: 50, d: 0 },
      y: { label: "Hours from full to empty", unit: "h", min: 0 },
      lines: [{ id: "h", f: `${use}*100/t`, label: "hours at this power", color: "data" }],
      readouts: [{ l: "Hours at this power", f: `${use}*100/x`, d: 1, u: "h" }, { l: "Power at the grid now", live: "P", d: 2, u: "MW" }, { l: "State of charge", live: "soc", d: 1, u: "%" }],
      note: "About 90 % of the energy is usable (state of charge window). Drag the slider: the station follows."
    };
  }
});
defineTopicDiagram({
  id: "station/losses",
  topic: "station",
  name: "Where the losses go",
  description: "The station's losses against power (no-load losses of the transformers and auxiliaries, plus losses that grow with the square of the current); the slider sets the station's power in a lecture.",
  build: ({ ratings }) => {
    const P = ratings ? ratings.P : 10;
    const fixed = +(P * 4).toFixed(1);
    const var100 = +(P * 26).toFixed(1);
    return {
      kind: "curve",
      title: "Station losses against power",
      ...ratings ? { drive: "power" } : {},
      x: { label: "Power", unit: "% of rated", min: 0, max: 100, step: 5, value: 60, d: 0 },
      y: { label: "Losses", unit: "kW", min: 0 },
      lines: [{ id: "total", f: `${fixed}+${var100}*(t/100)**2`, label: "all losses", color: "dc" }, { id: "fixed", f: `${fixed}`, label: "no-load and auxiliaries", color: "mute", dash: true }],
      readouts: [{ l: "Losses at this power", f: `${fixed}+${var100}*(x/100)**2`, d: 0, u: "kW" }, { l: "Efficiency", f: `x>0?100*${P * 1e3}*x/100/(${P * 1e3}*x/100+${fixed}+${var100}*(x/100)**2):0`, d: 2, u: "%" }],
      note: "Typical shares (model): about 0.4 % of rated power at no load, 2.6 % more at full power."
    };
  }
});
defineTopicDiagram({
  id: "grid/frequency-dip",
  topic: "grid",
  name: "When a power plant trips",
  description: "The grid frequency after the loss of a power plant (swing equation with a governor), with and without storage that answers after the slider's delay: the nadir, the load-shedding limit, what fast storage gains.",
  build: () => ({
    kind: "nadir",
    title: "Frequency after an 8 % loss of generation",
    f0: 60,
    dP: 0.08,
    H: 3,
    D: 1,
    R: 0.05,
    Tg: 8,
    Pb: 0.03,
    ramp: 0.25,
    tEnd: 20,
    ufls: 59.3,
    x: { label: "Storage answers after", unit: "s", min: 0.1, max: 4, step: 0.1, value: 0.5, d: 1 },
    readouts: [{ l: "Lowest frequency with storage", k: "nadirWith", d: 3, u: "Hz" }, { l: "Gain from the storage", k: "gain", d: 0, u: "mHz" }]
  })
});
defineTopicDiagram({
  id: "grid/power-factor",
  topic: "grid",
  name: "Voltage and current out of step",
  description: "Voltage and current phasors at a power factor angle, with the waves they make: what reactive power is.",
  build: () => ({
    kind: "phasor",
    title: "U and I at a power factor angle \u03C6",
    x: { label: "Angle \u03C6", unit: "\xB0", min: -60, max: 60, step: 1, value: -25, d: 0 },
    vectors: [{ id: "U", label: "U", mag: 1, angle: 0, color: "mv" }, { id: "I", label: "I", mag: 0.8, angle: "x", color: "dc" }],
    arcs: [{ from: "U", to: "I", label: "\u03C6" }],
    waves: true,
    readouts: [{ l: "Power factor", f: "cosd(x)", d: 3 }, { l: "Q / S", f: "sind(x)", d: 2 }]
  })
});
defineTopicDiagram({
  id: "grid/time-shift",
  topic: "grid",
  name: "A day of time shift",
  description: "One day of charging when power is cheap and discharging in the evening peak, with the price; the slider moves through the hours.",
  build: ({ ratings }) => {
    const P = ratings ? ratings.P : 10;
    const r = (k2) => +(P * k2).toFixed(1);
    return {
      kind: "chart",
      title: "Storage power and price over one day",
      axis: { label: "Hour", categories: ["0", "3", "6", "9", "12", "15", "18", "21"] },
      y: { label: "Power", unit: "MW" },
      series: [
        { id: "p", label: "Storage power (+ discharge)", type: "column", values: [r(-0.8), r(-0.8), 0, 0, r(-0.4), 0, r(1), r(1)], color: "lv" },
        { id: "price", label: "Price (scaled)", type: "line", values: [3, 2, 4, 6, 5, 7, 10, 8].map((v) => +(v * P / 10).toFixed(1)), color: "dis" }
      ],
      x: { label: "Hour", value: 6 },
      readouts: [{ l: "Storage power", f: "s.p[x]", d: 1, u: "MW" }]
    };
  }
});
defineTopicDiagram({
  id: "grid/harmonics",
  topic: "grid",
  name: "What the fault recorder sees",
  description: "A 60 Hz current with the 5th and 7th harmonics an inverter adds, sampled at the slider's rate: how many samples a recorder needs.",
  build: () => ({
    kind: "wave",
    title: "A 60 Hz current with the 5th and 7th harmonics",
    x: { label: "Sampling rate", unit: "samples/s", min: 200, max: 1e4, step: 100, value: 1e3, d: 0, log: true },
    harm: [[5, 0.12], [7, 0.08]],
    readouts: [{ l: "Samples per cycle", f: "x/60", d: 0 }]
  })
});
defineTopicDiagram({
  id: "ems/control-loop",
  topic: "control",
  name: "Who tells the battery what to do",
  description: "The control loop from the grid operator through the EMS and the PCS to the battery, with the meter closing the loop. In a lecture each box flies the 3D model to its unit.",
  build: ({ unit }) => {
    const ref = (t) => {
      const u = unit(t);
      return u ? { ref: u } : {};
    };
    return {
      kind: "block",
      title: "How the EMS follows the grid operator",
      nodes: [
        { id: "tso", label: "Grid operator", sub: "set-point", shape: "round" },
        { id: "ems", label: "EMS", color: "data", ...ref("ems") },
        { id: "pcs", label: "PCS", sub: "power control", color: "lv", ...unit("pcs") ? ref("pcs") : ref("mv-skid") },
        { id: "bat", label: "Battery", color: "dc", ...ref("battery-container") },
        { id: "meter", label: "Meter", sub: "at the grid point", shape: "circle", ...unit("hv-bay") ? ref("hv-bay") : ref("grid") }
      ],
      links: [
        { from: "tso", to: "ems", label: "P target" },
        { from: "ems", to: "pcs", label: "P, Q set-points" },
        { from: "pcs", to: "bat", label: "DC current" },
        { from: "bat", to: "meter", label: "power" },
        { from: "meter", to: "ems", label: "measured P", dash: true }
      ]
    };
  }
});
defineTopicDiagram({
  id: "protection/clearing-budget",
  topic: "protection",
  name: "How fast a fault must be cleared",
  description: "The fault clearing time as a budget: relay, breaker and arc add up and must stay under the critical clearing time.",
  build: () => ({
    kind: "bars",
    title: "Fault clearing time budget",
    stack: true,
    unit: "ms",
    x: { label: "Relay operating time", unit: "ms", min: 10, max: 120, step: 1, value: 30, d: 0 },
    items: [{ id: "relay", label: "Relay", f: "x", color: "data", hi: "1" }, { id: "cb", label: "Breaker opens", f: "40", color: "mv" }, { id: "arc", label: "Arc out", f: "10", color: "dc" }],
    limits: [{ v: 150, label: "critical clearing time 150 ms" }],
    readouts: [{ l: "Total", f: "x+50", d: 0, u: "ms", warn: "t>150" }]
  })
});
defineTopicDiagram({
  id: "protection/power-path",
  topic: "protection",
  name: "From cell to grid, step by step",
  description: "The power path of a storage station as a chain of boxes (battery, DC switch, PCS, transformer, switchgear, main transformer, grid). In a lecture each box flies the 3D model to its unit; click steps can mark one box after the other.",
  build: ({ unit }) => {
    const ref = (t) => {
      const u = unit(t);
      return u ? { ref: u } : {};
    };
    const steps = [
      ["bat", "Battery", "DC", "dc", "battery-container"],
      ["pcs", "PCS", "DC \u2192 AC", "lv", "pcs"],
      ["tx", "Transformer", "LV \u2192 MV", "mv", "transformer"],
      ["swg", "Switchgear", "MV busbar", "mv", "switchgear"],
      ["mt", "Main transformer", "MV \u2192 HV", "hv", "transformer"],
      ["grid", "Grid", "HV", "hv", "grid"]
    ];
    return {
      kind: "block",
      title: "The power path of a storage station",
      nodes: steps.map(([id, label, sub, color, type]) => ({ id, label, sub, color, ...ref(type) })),
      links: steps.slice(1).map((s, i) => ({ from: steps[i][0], to: s[0], level: s[3] === "hv" && steps[i][3] !== "hv" ? "mv" : steps[i][3] }))
    };
  }
});
var introOf = (type, p) => INTRO[type](p, getEquipmentType(type));
function readyIndex() {
  if (index) return index;
  index = /* @__PURE__ */ new Map();
  for (const type of Object.keys(INTRO)) {
    const def = getEquipmentType(type);
    if (!def) continue;
    const c = introOf(type, resolveParams(def, {}));
    const names = MAIN_NAMES[type] || {};
    (c.main || []).forEach((e, i) => {
      const id = `${type}/${names[e.param] || slug(e.param)}`;
      index.set(id, { id, type, main: e.param, index: i, topic: def.category || "equipment" });
    });
    for (const part of Object.keys(c.parts || {})) index.set(`${type}:${part}`, { id: `${type}:${part}`, type, part, topic: def.category || "equipment" });
  }
  for (const t of TOPICS.values()) index.set(t.id, { id: t.id, topicDiagram: t, topic: t.topic });
  return index;
}
function entryOf(it, p) {
  const c = introOf(it.type, p);
  if (it.part) return c.parts?.[it.part] || null;
  return (c.main || []).find((e) => e.param === it.main) || (c.main || [])[it.index] || null;
}
function unitParams(it, d, m) {
  const def = getEquipmentType(it.type);
  if (m) {
    let e = null;
    if (d.of != null) {
      e = m.equipment.get(String(d.of));
      if (!e) throw new Error(`"of": there is no unit "${d.of}" in this station (units of type ${it.type}: ${[...m.equipment.values()].filter((x) => x.type === it.type).map((x) => x.id).join(", ") || "none"})`);
      if (e.type !== it.type) throw new Error(`"of": ${d.of} is a ${e.type}, but "${it.id}" is a diagram of a ${it.type}`);
    } else e = [...m.equipment.values()].find((x) => x.type === it.type) || null;
    if (e) return { p: resolveParams(def, { ...e.params, ...d.params || {} }), unit: e.id };
    if (!d.params) throw new Error(`this station has no ${it.type}: "${it.id}" would show made-up numbers (give "params" to show a ${it.type} that is not in the station)`);
  } else if (d.of != null) throw new Error(`"of" names a unit of the lecture's station: it needs a lecture with a station (on a page give "params")`);
  return { p: resolveParams(def, d.params || {}), unit: null };
}
function autoIds(spec) {
  const list = { curve: spec.lines, bars: spec.items, phasor: spec.vectors, chart: spec.series }[spec.kind];
  if (!Array.isArray(list)) return;
  const used = new Set(list.map((e) => e && e.id).filter((x) => x != null).map(String));
  for (const e of list) {
    if (!e || e.id != null || !e.label) continue;
    const base = slug(String(e.label).replace(/\(.*?\)/g, " ")).split("-").filter(Boolean)[0] || "part";
    let id = base;
    for (let n2 = 2; used.has(id); n2++) id = `${base}-${n2}`;
    used.add(id);
    e.id = id;
  }
}
var useName = (use) => String(use).split(/[/:]/).pop();
function resolveUse(d, station = null) {
  const it = readyIndex().get(String(d.use));
  if (!it) throw new Error(`"${d.use}" is not a diagram of the diagram library (pgl_diagram_library lists them)`);
  const m = toModel(station);
  let spec;
  let rule = null;
  let unit = null;
  if (it.topicDiagram) {
    const t = it.topicDiagram;
    if (t.station === "needs" && !m) throw new Error(`"${d.use}" shows the lecture's live station: it needs a lecture with a station`);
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
  if (spec.kind !== "chart") {
    fitRange(spec.x);
    if (spec.axis) fitRange(spec.axis);
  }
  autoIds(spec);
  spec.id = d.id ?? spec.id ?? useName(d.use);
  for (const k2 of ["title", "note", "h", "follow", "drive"]) if (d[k2] != null) spec[k2] = d[k2];
  if (spec.note == null && rule) spec.note = rule.length > 220 ? rule.slice(0, 217) + "\u2026" : rule;
  if (d.value != null && spec.x && typeof spec.x === "object") {
    spec.x = { ...spec.x, value: d.value };
    fitRange(spec.x);
  }
  return spec;
}
function checkUseFields(d) {
  const out = [];
  if (typeof d.use !== "string" || !d.use) return ['"use" must be the name of a ready-made diagram, e.g. "transformer/losses"'];
  if (!readyIndex().has(d.use)) {
    const near = [...readyIndex().keys()].filter((k2) => k2.startsWith(d.use.split(/[/:]/)[0])).slice(0, 12);
    out.push(`"${d.use}" is not a diagram of the diagram library${near.length ? ` (${d.use.split(/[/:]/)[0]}: ${near.join(", ")})` : " (pgl_diagram_library lists them)"}`);
  }
  for (const f of Object.keys(d)) if (!USE_FIELDS[f] && !f.startsWith("_")) out.push(`unknown field "${f}" next to "use" (fields: ${Object.keys(USE_FIELDS).join(", ")}; to change more, copy the resolved diagram from pgl_diagram_library and edit it)`);
  if (d.params != null && (typeof d.params !== "object" || Array.isArray(d.params))) out.push('"params" must be an object');
  if (d.value != null && typeof d.value !== "number") out.push('"value" must be a number');
  return out;
}
function listReadyDiagrams(o = {}) {
  const out = [];
  const cache = /* @__PURE__ */ new Map();
  for (const it of readyIndex().values()) {
    if (o.type && it.type !== o.type && !(it.topicDiagram && o.type === it.topic)) continue;
    if (o.topic && it.topic !== o.topic) continue;
    if (it.topicDiagram) {
      const t = it.topicDiagram;
      let kind = null;
      try {
        kind = t.build({ station: null, ratings: null, unit: () => null }).kind;
      } catch {
      }
      out.push({ id: it.id, topic: it.topic, name: t.name, kind, description: t.description, station: t.station === "needs" ? "lectures only (live station)" : "lectures and pages" });
      continue;
    }
    const def = getEquipmentType(it.type);
    if (!cache.has(it.type)) cache.set(it.type, resolveParams(def, {}));
    const e = entryOf(it, cache.get(it.type));
    if (!e) continue;
    out.push({ id: it.id, type: it.type, typeName: def.name, ...it.part ? { part: it.part } : {}, topic: it.topic, name: `${def.name}: ${e.param}`, param: e.param, kind: e.dg?.kind, title: e.dg?.title, description: e.effect, value: e.value, rule: e.rule });
  }
  return out;
}
var readyDiagramIds = () => [...readyIndex().keys()];
var isReadyDiagram = (id) => readyIndex().has(String(id));
function readyDiagramsMarkdown() {
  const all = listReadyDiagrams();
  const L = [];
  L.push("# Diagram library: ready-made diagrams", "");
  L.push('Like the equipment library holds ready-made equipment, the diagram library holds ready-made diagrams. Pick one by name and the library fills in the numbers: from a unit of the lecture\'s station (`"of": "MT"`, default the first unit of that type), from `"params"` on a page, or from the type\'s defaults. Generated from `src/diagrams/library.js`.', "");
  L.push("```json", '{ "type": "diagram", "id": "loss", "diagram": { "use": "transformer/losses", "of": "MT" } }', '{ "type": "diagram", "diagram": { "use": "station/pq" } }', "```", "");
  L.push("| Field | Meaning |", "|---|---|");
  for (const [k2, v] of Object.entries(USE_FIELDS)) L.push(`| \`${k2}\` | ${v} |`);
  L.push("", 'Each one resolves to a diagram of one of the kinds (`reference/diagrams.md`), so `set:<id>=<value>`, `mark:<id>:<part>`, the checks F1\u2013F3 and the browser check R3 work the same. To change more than the fields above, take the resolved diagram from `pgl_diagram_library({ "id": \u2026 })` and edit it.', "");
  const topics = all.filter((x) => !x.type);
  L.push("## The station and the grid", "", "| Name | Kind | Where | What it shows |", "|---|---|---|---|");
  for (const t of topics) L.push(`| \`${t.id}\` | ${t.kind || ""} | ${t.station} | ${t.description} |`);
  const types2 = [...new Set(all.filter((x) => x.type).map((x) => x.type))];
  for (const type of types2) {
    const def = getEquipmentType(type);
    L.push("", `## ${def.name} (\`${type}\`)`, "", "| Name | Kind | Parameter | What it does to the grid |", "|---|---|---|---|");
    for (const x of all.filter((y) => y.type === type)) L.push(`| \`${x.id}\` | ${x.kind} | ${x.name.split(": ").slice(1).join(": ")} | ${String(x.description || "").replace(/\|/g, "/").slice(0, 220)} |`);
  }
  return L.join("\n") + "\n";
}

// src/diagrams/station.js
var LOOK = {
  grid: { symbol: "grid", name: "Grid" },
  "hv-bay": { symbol: "disconnector", name: "HV bay" },
  gis: { symbol: "bus", name: "GIS" },
  transformer: { symbol: "transformer", name: "Transformer" },
  switchgear: { symbol: "bus", name: "MV switchgear" },
  pcs: { symbol: "converter", name: "PCS" },
  "mv-skid": { symbol: "converter", name: "MV skid" },
  "battery-container": { symbol: "battery", name: "Battery" },
  "dc-combiner": { symbol: "bus", name: "DC combiner" },
  svg: { symbol: "svg", name: "STATCOM" },
  "aux-transformer": { symbol: "transformer", name: "Auxiliary" },
  "grounding-transformer": { symbol: "grounding", name: "Grounding" },
  ems: { symbol: "relay", name: "EMS" },
  "protection-panels": { symbol: "relay", name: "Protection" },
  "dc-system": { symbol: "relay", name: "Station DC" }
};
var CONTROL = /* @__PURE__ */ new Set(["ems", "protection-panels", "dc-system"]);
var toModel2 = (m) => m instanceof StationModel ? m : new StationModel(m);
var vclass = (v) => v == null ? "mv" : v <= 1e3 ? "lv" : v <= 52e3 ? "mv" : "hv";
var levelOf = (c) => c.kind === "data" ? "data" : c.kind === "dc" ? "dc" : c.vclass || vclass(c.voltage);
function rating(e) {
  try {
    const r = e.def.rated ? e.def.rated(e.params) : [];
    let v = String(r[0]?.[1] || "");
    if (v.includes("=")) v = v.slice(v.lastIndexOf("=") + 1);
    return v.split(/,| \(/)[0].trim();
  } catch {
    return "";
  }
}
function stationSingleLine(station, o = {}) {
  const m = toModel2(station);
  const max = Math.max(1, o.max ?? 2);
  const all = [...m.equipment.values()];
  const power = m.connections.filter((c) => c.kind !== "data" && c.valid !== false && m.get(c.from.id) && m.get(c.to.id));
  const nb = new Map(all.map((e) => [e.id, []]));
  for (const c of power) {
    nb.get(c.from.id).push({ id: c.to.id, c });
    nb.get(c.to.id).push({ id: c.from.id, c });
  }
  const root = all.find((e) => e.type === "grid") || all.find((e) => e.role === "bus") || all.find((e) => !CONTROL.has(e.type));
  if (!root) return { nodes: [], links: [] };
  const parent = /* @__PURE__ */ new Map([[root.id, null]]);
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
  const sig = (id) => `${m.get(id).type}(${kids.get(id).map(sig).sort().join(",")})`;
  const count = (id) => 1 + kids.get(id).reduce((a, k2) => a + count(k2), 0);
  const nodes = [];
  const links = [];
  const breakerOf = (c, pid) => {
    for (const end of c.from.id === pid ? [c.from, c.to] : [c.to, c.from]) {
      const e = m.get(end.id);
      if (e && e.breakers.has(end.port)) return `${e.id}.${end.port}`;
    }
    return void 0;
  };
  const nodeOf = (e, extra = {}) => {
    const look = LOOK[e.type] || { symbol: "box", name: e.def?.name || e.type };
    const up2 = parent.get(e.id)?.c;
    const down = kids.get(e.id).map((k2) => parent.get(k2).c);
    const lvUp = up2 ? levelOf(up2) : e.type === "grid" ? vclass(e.params.voltage) : "mv";
    const lvDown = down.length ? levelOf(down[0]) : lvUp;
    const r = rating(e);
    const n2 = { id: e.id, symbol: look.symbol, label: e.id, sub: [look.name, r].filter(Boolean).join(" \xB7 ").replace(/^(.{26}).+$/, "$1\u2026"), level: lvUp, ref: e.id };
    if (look.symbol === "transformer" || look.symbol === "converter") n2.level2 = lvDown;
    if (look.symbol === "transformer" && e.params.hvVoltage && e.params.lvVoltage) {
      n2.level = vclass(e.params.hvVoltage);
      n2.level2 = vclass(e.params.lvVoltage);
    }
    if (e.type === "battery-container" || e.type === "dc-combiner") n2.level = "dc";
    if (e.type === "pcs" || e.type === "mv-skid") {
      n2.level = "dc";
      n2.level2 = lvUp;
    }
    if (e.type === "switchgear") n2.level = lvUp;
    if (e.type === "grid") {
      n2.label = "Grid";
      n2.sub = r || e.id;
    }
    return { ...n2, ...extra };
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
    const ngr = e.type === "transformer" ? e.electrical.mvNeutral : null;
    if (ngr) {
      const nid = `${e.id}.X0`;
      nodes.push({ id: nid, symbol: ngr.kind, label: "NGR", sub: `${ngr.kind === "reactor" ? "Neutral reactor" : "Neutral resistor"} \xB7 ${ngr.ohms < 10 ? ngr.ohms.toFixed(2) : ngr.ohms.toFixed(1)} \u03A9`, level: vclass(e.params.lvVoltage), ref: `${e.id}:mv-neutral` });
      links.push({ id: nid, from: e.id, to: nid, level: vclass(e.params.lvVoltage) });
    }
    const groups = /* @__PURE__ */ new Map();
    for (const k2 of kids.get(id)) {
      const s = sig(k2);
      if (!groups.has(s)) groups.set(s, []);
      groups.get(s).push(k2);
    }
    for (const g of groups.values()) {
      const first = m.get(g[0]);
      const c0 = parent.get(g[0]).c;
      if (first.type === e.type) {
        let n2 = 0;
        const stack = [...g];
        while (stack.length) {
          const u = stack.pop();
          if (m.get(u).type === e.type) n2++;
          stack.push(...kids.get(u));
        }
        const mid = `+${g[0]}`;
        nodes.push({ id: mid, symbol: "box", label: `+${n2} more`, sub: `${nameOf(e)} in series`, level: levelOf(c0), ref: g[0] });
        links.push(linkOf(id, mid, c0));
        continue;
      }
      if (!kids.get(g[0]).length && g.length > 1) {
        const mid = `${g[0]}\u2026`;
        nodes.push(nodeOf(first, { id: mid, label: `${g[0]} \u2026 ${g[g.length - 1]}`, sub: `${g.length} \xD7 ${nameOf(first)}`, ref: g[0] }));
        links.push(linkOf(id, mid, c0));
        continue;
      }
      const show = g.length > max ? g.slice(0, max) : g;
      for (const k2 of show) {
        links.push(linkOf(id, k2, parent.get(k2).c));
        place(k2);
      }
      if (g.length > show.length) {
        const rest = g.slice(show.length);
        const n2 = rest.reduce((a, k2) => a + count(k2), 0);
        const mid = `+${rest[0]}`;
        nodes.push({ id: mid, symbol: "box", label: `+${rest.length} more`, sub: `like these (${n2} units)`, level: levelOf(parent.get(rest[0]).c), ref: rest[0] });
        links.push(linkOf(id, mid, parent.get(rest[0]).c));
      }
    }
  };
  place(root.id);
  if (o.data) {
    const shown = new Set(nodes.map((n2) => n2.ref).filter(Boolean));
    for (const e of all.filter((x) => CONTROL.has(x.type))) {
      nodes.push(nodeOf(e, { level: "data" }));
      const seen = /* @__PURE__ */ new Set();
      for (const c of m.connections.filter((x) => x.kind === "data" && (x.from.id === e.id || x.to.id === e.id))) {
        const other = c.from.id === e.id ? c.to.id : c.from.id;
        const target = shown.has(other) ? nodes.find((n2) => n2.ref === other && n2.id === other)?.id || nodes.find((n2) => n2.ref === other)?.id : null;
        if (!target || seen.has(target)) continue;
        seen.add(target);
        links.push({ id: c.id, from: e.id, to: target, level: "data" });
      }
    }
  }
  return { nodes, links };
}
function stationRatings(station) {
  const m = toModel2(station);
  let S = 0;
  let P = 0;
  let E = 0;
  for (const e of m.equipment.values()) {
    if (e.type === "battery-container") E += +e.params?.energyMWh || 0;
    if (e.role !== "converter") continue;
    S += e.electrical?.ratedMVA || 0;
    P += e.electrical?.pMaxMW || 0;
  }
  return { S: +S.toFixed(4), P: +P.toFixed(4), E: +E.toFixed(4) };
}
function resolveStationDiagram(d, station) {
  if (!d || typeof d !== "object") return d;
  if (d.use != null) d = resolveUse(d, station || null);
  if (!station) return d;
  if (d.kind === "single-line" && d.from === "station") {
    const g = stationSingleLine(station, { max: d.max, data: d.data });
    return { ...d, nodes: g.nodes, links: g.links };
  }
  if (d.kind === "pq" && (d.S === "station" || d.Pmax === "station")) {
    const r = stationRatings(station);
    return { ...d, S: d.S === "station" ? r.S : d.S, Pmax: d.Pmax === "station" || d.Pmax == null ? r.P : d.Pmax };
  }
  return d;
}
function stationBreakers(station) {
  const m = toModel2(station);
  const out = /* @__PURE__ */ new Set();
  for (const e of m.equipment.values()) for (const p of e.breakers) out.add(`${e.id}.${p}`);
  return out;
}

// src/diagrams/check.js
var FAKE_LIVE = { P: 4, Q: 1, S: 4.12, pf: 0.97, soc: 55, energy: 11, frequency: 59.98, target: 4, losses: 120, load: 40, hour: 12, time: 0, breakers: {} };
var fakeHist = () => Array.from({ length: 30 }, (_, i) => ({ t: i, v: { ...FAKE_LIVE, P: 2 + Math.sin(i / 4), frequency: 60 - 0.01 * Math.cos(i / 5) } }));
var toModel3 = (s) => !s ? null : s instanceof StationModel ? s : new StationModel(s);
var isNum = (v) => typeof v === "number" && !Number.isNaN(v);
function testValues(s) {
  if (!s) return [0];
  const v = [s.min, s.value, s.max, s.log ? Math.sqrt(s.min * s.max) : (s.min + s.max) / 2];
  return [...new Set(s.index ? v.map(Math.round) : v)];
}
function checkDiagram(d, ctx = {}) {
  const res = { f1: [], f2: [], f3: [], spec: d };
  if (d && typeof d === "object" && !Array.isArray(d) && d.use != null) {
    res.f1 = checkUseFields(d);
    if (res.f1.length) return res;
    try {
      d = resolveUse(JSON.parse(JSON.stringify(d)), ctx.station ? toModel3(ctx.station) : null);
    } catch (e) {
      res.f2.push(e.message);
      return res;
    }
    res.spec = d;
  }
  res.f1 = checkDiagramFields(d);
  const kind = getDiagram(d?.kind);
  if (!kind || res.f1.length) return res;
  const station = toModel3(ctx.station);
  const c = { ...ctx, station };
  let spec;
  try {
    spec = resolveStationDiagram(JSON.parse(JSON.stringify(d)), station);
  } catch (e) {
    res.f2.push(`the station part could not be filled in: ${e.message}`);
    return res;
  }
  res.spec = spec;
  const f2 = res.f2;
  const f3 = res.f3;
  f2.push(...kind.check(spec, c, d) || []);
  const s = K.sliderOf(spec);
  if (spec.x && typeof spec.x === "object" && spec.kind !== "chart") {
    const x = spec.x;
    if (!(x.max > x.min)) f2.push(`slider: "max" (${x.max}) must be above "min" (${x.min})`);
    else if (!(x.value >= x.min && x.value <= x.max)) f2.push(`slider: "value" ${x.value} is outside ${x.min} \u2026 ${x.max}`);
    if (x.log && !(x.min > 0)) f2.push('slider: a logarithmic slider needs "min" above 0');
    if (x.step != null && !(x.step > 0 && x.step <= x.max - x.min)) f2.push(`slider: "step" ${x.step} must be above 0 and within the range`);
  }
  for (const k2 of ["axis", "y"]) {
    const a = spec[k2];
    if (spec.kind !== "curve" || !a || typeof a !== "object") continue;
    if (a.min != null && a.max != null && !(a.max > a.min)) f2.push(`${k2}: "max" must be above "min"`);
    if (a.log && a.min != null && !(a.min > 0)) f2.push(`${k2}: a logarithmic axis needs "min" above 0`);
  }
  if (spec.follow || spec.drive) {
    if (!station) f2.push(`"${spec.follow ? "follow" : "drive"}" uses the live station: it needs a lecture with a station`);
    if (!s) f2.push(`"${spec.follow ? "follow" : "drive"}" needs a slider "x"`);
    if (spec.follow && spec.drive) f2.push('a slider either follows the station ("follow") or drives it ("drive"), not both');
    if (spec.drive && s && !(s.min >= 0 && s.max <= 100)) f2.push(`"drive": "${spec.drive}" sets a percentage: the slider must run within 0 \u2026 100`);
  }
  for (const r of spec.readouts || []) if (r.live && !station) f2.push(`readout "${r.l}": "live" needs a lecture with a station`);
  for (const r of spec.readouts || []) if (!r.f && !r.k && !r.live) f2.push(`readout "${r.l}": needs "f" (a formula), "k" or "live"`);
  const xs = testValues(s);
  const run = (f, t, x, what, ser2) => {
    try {
      return K.compile(f)(t, x, ser2);
    } catch (e) {
      f2.push(`${what}: ${e.message}`);
      return NaN;
    }
  };
  if (spec.kind === "curve") {
    const ax = spec.axis || spec.x;
    if (ax && ax.max > ax.min) {
      const ts = Array.from({ length: 41 }, (_, k2) => ax.log ? ax.min * (ax.max / ax.min) ** (k2 / 40) : ax.min + (ax.max - ax.min) * k2 / 40);
      for (const l of spec.lines || []) {
        const x0 = s ? s.value : 0;
        const ok = ts.filter((t) => Number.isFinite(run(l.f, t, x0, `line "${l.label || l.id || l.f}"`))).length;
        if (ok < 2) f2.push(`line "${l.label || l.id || l.f}" has no points at the starting slider value`);
      }
      for (const m of spec.vmarks || []) for (const x of xs) if (!isNum(run(m.v, 0, x, `mark "${m.label}"`))) {
        f2.push(`mark "${m.label}" is not a number at x = ${x}`);
        break;
      }
    }
  }
  if (spec.kind === "bars") {
    for (const it of spec.items || []) for (const x of xs) if (!isNum(run(it.f, 0, x, `bar "${it.label}"`))) {
      f2.push(`bar "${it.label}" is not a number at x = ${x}`);
      break;
    }
    for (const l of spec.limits || []) for (const x of xs) if (!isNum(run(l.v, 0, x, `limit "${l.label}"`))) {
      f2.push(`limit "${l.label}" is not a number at x = ${x}`);
      break;
    }
  }
  if (spec.kind === "phasor") {
    for (const v of spec.vectors || []) for (const x of xs) {
      const m = run(v.mag, 0, x, `arrow "${v.label || v.id}" length`);
      const a = run(v.angle ?? 0, 0, x, `arrow "${v.label || v.id}" angle`);
      if (!Number.isFinite(m) || !Number.isFinite(a)) {
        f2.push(`arrow "${v.label || v.id}" has no length or angle at x = ${x}`);
        break;
      }
    }
  }
  const ser = spec.kind === "chart" ? Object.fromEntries((spec.series || []).filter((q) => q.id != null).map((q) => [q.id, q.values || []])) : null;
  for (const r of spec.readouts || []) {
    if (!r.f || r.k || r.live) continue;
    for (const x of xs) {
      const v = run(r.f, 0, x, `readout "${r.l}"`, ser);
      if (!(typeof v === "string" || isNum(v) || typeof v === "boolean")) {
        f2.push(`readout "${r.l}" is not a number at x = ${x} (got ${v})`);
        break;
      }
    }
    const v0 = run(r.f, 0, s ? s.value : 0, `readout "${r.l}"`, ser);
    if (!(typeof v0 === "string" || typeof v0 === "boolean" || Number.isFinite(v0) || r.inf && Math.abs(v0) === Infinity)) f2.push(`readout "${r.l}" has no value at the starting slider value`);
  }
  const ids = elementsOf(spec).map((e) => e.id).filter((x) => x != null).map(String);
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i && !["node", "link"].includes(elementsOf(spec).find((e) => String(e.id) === x)?.kind));
  if (dup.length) f2.push(`two elements have the id "${dup[0]}"`);
  if (!f2.length) {
    const breakers = station ? stationBreakers(station) : null;
    const live = station ? { ...FAKE_LIVE, breakers: Object.fromEntries([...breakers || []].map((b) => [b, true])) } : null;
    const env = { key: (el) => el && (el.do != null || el.ref != null || typeof el.breaker === "string") ? "k" : null };
    let vals = null;
    outer: for (const W of [360, 900]) {
      for (const x of xs) {
        let r;
        try {
          r = K.render(spec, { x, live, hist: station ? fakeHist() : [] }, W, env);
        } catch (e) {
          f2.push(`the engine cannot draw it: ${e.message}`);
          break outer;
        }
        if (!vals) vals = r.vals || {};
        if (/NaN|undefined|Infinity/.test(r.svg)) {
          f2.push(`the drawing at ${W} px wide${s ? ` and x = ${x}` : ""} has numbers that are not numbers (NaN): check the formulas and ranges`);
          break outer;
        }
        if (!(r.h > 20)) {
          f2.push(`the drawing at ${W} px wide is empty`);
          break outer;
        }
      }
    }
    if (vals) {
      for (const r of spec.readouts || []) if (r.k && !(r.k in vals)) f2.push(`readout "${r.l}": "k": "${r.k}" is not a value of a ${spec.kind} diagram (${Object.keys(vals).join(", ") || 'it has none: use "f"'})`);
    }
    if (!spec.title) f3.push('no "title"');
    else if (spec.title.length > 90) f3.push(`title is ${spec.title.length} characters (keep it under 90)`);
    for (const e of elementsOf(spec)) if (e.label && String(e.label).length > 40) f3.push(`${e.kind} label "${String(e.label).slice(0, 30)}\u2026" is ${String(e.label).length} characters (keep labels under 40)`);
    if (["single-line", "block"].includes(spec.kind)) {
      try {
        const r = K.render(spec, { live }, 720, env);
        if (r.scale < 0.62) f3.push(`the ${spec.kind} diagram is wide: at 720 px its text shrinks to ${Math.round(13 * r.scale)} px (fold units, "direction": "right", or split it)`);
      } catch {
      }
      if (spec.kind === "single-line" && (spec.nodes || []).length > 30) f3.push(`${spec.nodes.length} nodes (more than 30 are hard to read)`);
    }
    if (spec.kind === "curve" && spec.y && !spec.y.unit && !/\(|%/.test(spec.y.label || "")) f3.push("the vertical axis has no unit");
  }
  res.f2 = [...new Set(f2)];
  res.f3 = [...new Set(f3)];
  return res;
}
function deckDiagrams(deck) {
  const out = [];
  (deck?.slides || []).forEach((s, i) => {
    (Array.isArray(s.blocks) ? s.blocks : []).forEach((b, k2) => {
      if (b && b.type === "diagram") out.push({ where: `Slide ${i + 1}, block ${k2 + 1} (diagram${b.id || b.diagram?.id ? ` "${b.id || b.diagram.id}"` : ""})`, slide: i, block: k2, id: b.id ?? b.diagram?.id ?? null, spec: b.diagram });
    });
  });
  return out;
}
function pageDiagrams(page) {
  return (page?.sections || []).map((s, i) => s && s.diagram ? { where: `Section ${i + 1}${s.title ? ` "${String(s.title).slice(0, 30)}"` : ""}`, section: i, id: s.id ?? s.diagram.id ?? null, spec: s.diagram } : null).filter(Boolean);
}
function checkDiagramList(list, ctx = {}) {
  const out = { f1: [], f2: [], f3: [], count: list.length, kinds: {} };
  const station = toModel3(ctx.station);
  for (const it of list) {
    const r = checkDiagram(it.spec, { ...ctx, station });
    out.f1.push(...r.f1.map((p) => `${it.where}: ${p}`));
    out.f2.push(...r.f2.map((p) => `${it.where}: ${p}`));
    out.f3.push(...r.f3.map((p) => `${it.where}: ${p}`));
    const kind = r.spec?.kind || it.spec?.kind;
    if (kind) out.kinds[kind] = (out.kinds[kind] || 0) + 1;
    if (it.spec?.use != null) out.ready = (out.ready || 0) + 1;
  }
  return out;
}
function checkDeckDiagrams(deck, layout) {
  return checkDiagramList(deckDiagrams(deck), { station: layout || null });
}
function diagramOfBlock(b, station) {
  if (!b || b.type !== "diagram" || !b.diagram) return null;
  try {
    return resolveStationDiagram(b.diagram, toModel3(station));
  } catch {
    return b.diagram;
  }
}

// src/diagrams/catalog.js
var fieldInfo = (f) => {
  const o = { description: f.description || "" };
  if (f.type) o.type = f.type;
  if (f.enum) o.enum = f.enum;
  if (f.properties) o.fields = Object.fromEntries(Object.entries(f.properties).map(([k2, v]) => [k2, fieldInfo(v)]));
  if (f.items) o.items = fieldInfo(f.items);
  if (f.required?.length) o.required = f.required;
  return o;
};
var PLACES = Object.freeze([
  ["lecture, beside the model", `a block { "type": "diagram", "id": "pq", "diagram": { "kind": \u2026 } } in the slide's "blocks" (text panel)`],
  ["lecture, a diagram slide", 'a slide with "kind": "diagram": its diagram blocks (and blocks with "at": "stage") fill a board on the left, the live 3D model is a window at the top right, the text below it ("at": "panel" keeps a diagram in the text)'],
  ["lecture, over the model", 'a diagram block with "at": "stage" on another slide kind (a card at the bottom right)'],
  ["a page without 3D", "pgl_diagram_page / power-grid diagram-page: sections with text and one diagram each"]
]);
var DIAGRAM_ACTIONS = Object.freeze([
  ["set:<id>=<value>", 'move the slider of diagram <id> (step field: { "set": { "<id>": value } })'],
  ["mark:<id>:<element>", 'highlight an element (node, link, line, bar, arrow, series) of diagram <id> and dim the rest; "mark:<id>" clears (step field: { "mark": "<id>:<element>" })'],
  ["click on a part", 'a node or link with "do" runs it; in a lecture a part with "breaker": "SWG.f1" toggles that breaker and a part with "ref": "P1" flies to that unit']
]);
function diagramCatalog(kind) {
  const one = (k2) => ({
    kind: k2.kind,
    name: k2.name,
    category: k2.category,
    description: k2.description,
    fields: Object.fromEntries(Object.entries(k2.fields).map(([f, v]) => [f, fieldInfo(v)])),
    required: k2.required,
    lecture_only: k2.kind === "trend",
    example: k2.example
  });
  if (kind) {
    const k2 = getDiagram(kind);
    if (!k2) throw new Error(`Unknown diagram kind "${kind}". Kinds: ${listDiagrams().map((x) => x.kind).join(", ")}.`);
    return one(k2);
  }
  return {
    kinds: listDiagrams().map((k2) => ({ kind: k2.kind, name: k2.name, category: k2.category, description: k2.description, required: k2.required })),
    details: 'pgl_diagrams({ "kind": "<kind>" }) gives the fields and an example of one kind.',
    commonFields: Object.fromEntries(Object.entries(COMMON_FIELDS).map(([k2, f]) => [k2, fieldInfo(f)])),
    formulas: { names: ["t (horizontal value)", "x (slider value)", "s (data series of a chart: s.<id>[x])", ...K.CONSTS], functions: K.FUNCS, operators: "+ - * / % ** < <= > >= == != && || ! a?b:c [list][i] 'text'" },
    colors: K.COLORS,
    symbols: K.SYMBOLS,
    liveValues: Object.fromEntries(Object.entries(K.LIVE).map(([k2, [l, u]]) => [k2, `${l}${u ? ` (${u})` : ""}`])),
    places: PLACES.map(([where, how]) => ({ where, how })),
    actions: DIAGRAM_ACTIONS.map(([form, does]) => ({ form, does }))
  };
}
function diagramsMarkdown() {
  const L = [];
  L.push("# Diagram library", "");
  L.push("The third library of power-grid-library (next to the equipment library and the page component library). A lecture explains with these diagrams; the AI agent picks a kind, fills in numbers, labels and formulas, and binds elements to actions of the lecture. It never draws SVG or writes scripts: the self-check fails a diagram that is not in this library or has unknown fields (F1), one whose formulas, ranges or references do not work (F2), warns when it is hard to read (F3), and draws and moves every diagram in a browser (R3). Generated from `src/diagrams/`.", "");
  L.push("## Where a diagram stands", "", "| Where | How |", "|---|---|");
  for (const [w, h] of PLACES) L.push(`| ${w} | ${h} |`);
  L.push("", "## Formulas", "", "Numbers, or expressions of `t` (value on the horizontal axis), `x` (slider value) and, in a chart, `s` (its series: `s.price[x]`). Operators `+ - * / % **`, comparisons, `&& || !`, `a ? b : c`, lists `[a, b][i]`, `'text'`. Constants " + K.CONSTS.map((c) => `\`${c}\``).join(", ") + ". Functions " + K.FUNCS.map((c) => `\`${c}\``).join(", ") + " (`sind`, `cosd` take degrees). Nothing else runs: a formula is data, not code.", "");
  L.push("## Fields every diagram has", "", "| Field | Meaning |", "|---|---|");
  for (const [k2, f] of Object.entries(COMMON_FIELDS)) L.push(`| \`${k2}\` | ${(f.description || "").replace(/\|/g, "\\|")}${f.enum && f.enum.length < 14 ? ` (${f.enum.join(", ")})` : ""} |`);
  L.push("", 'Readouts: `{ "l": "label", "f": "formula", "d": decimals, "u": "unit", "warn": "t>100" }` (t is the value), `"k"` for a value the diagram computes, `"live"` for a live value of the station.', "");
  L.push("Live values (`follow`, readouts `live`, trends): " + Object.entries(K.LIVE).map(([k2, [l, u]]) => `\`${k2}\` ${l.toLowerCase()}${u ? ` (${u})` : ""}`).join(", ") + ".", "");
  L.push(`Colors: ${K.COLORS.map((c) => `\`${c}\``).join(", ")} or \`#rrggbb\`. Voltage levels: \`dc\` orange, \`lv\` cyan (AC \u2264 1 kV), \`mv\` violet (1\u201352 kV), \`hv\` pink (> 52 kV), \`data\` green.`, "");
  L.push("## Kinds", "");
  for (const k2 of listDiagrams()) {
    L.push(`### \`${k2.kind}\`: ${k2.name}`, "", k2.description, "", "| Field | Meaning |", "|---|---|");
    for (const [f, v] of Object.entries(k2.fields)) {
      if (COMMON_FIELDS[f]) continue;
      const sub = v.items?.properties ? ` Items: ${Object.keys(v.items.properties).map((x) => `\`${x}\``).join(", ")}.` : v.properties ? ` Fields: ${Object.keys(v.properties).map((x) => `\`${x}\``).join(", ")}.` : "";
      L.push(`| \`${f}\`${k2.required.includes(f) ? " (required)" : ""} | ${(v.description || "").replace(/\|/g, "\\|")}${v.enum ? ` (${v.enum.join(", ")})` : ""}${sub} |`);
    }
    L.push("", "```json", JSON.stringify(k2.example), "```", "");
  }
  L.push("## Diagrams and the lecture (dispatching engine)", "", "| Shorthand | Does |", "|---|---|");
  for (const [f, d] of DIAGRAM_ACTIONS) L.push(`| \`${f}\` | ${d} |`);
  L.push(
    "",
    '- A click on an element with `do` runs that action (lines, bars, arrows, series, nodes, links). In a lecture a node with `ref` focuses that unit in the 3D model, and lights up when the model selects it; a breaker bound to the station (`"breaker": "SWG.f1"`, or every breaker of `from: "station"`) opens and closes it in the model.',
    "- `follow` makes the slider follow a live value; `drive` makes the slider set the station's power or state of charge; `pq` with `live: true`, `trend` and `single-line` diagrams follow the running station by themselves.",
    "- A diagram's name for `set` and `mark` is the block's `id` (or the diagram's own `id`).",
    ""
  );
  return L.join("\n");
}

// src/diagrams/style.js
var DIAGRAM_CSS = `
.pgl-dg{--acc:var(--dis,#ffb02e);margin:0;display:flex;flex-direction:column;gap:6px;min-width:0}
.pgl-dg figcaption{font-weight:600;font-size:15px;line-height:1.25;margin:0}
.pgl-dg-plot{width:100%;min-height:120px;position:relative}
.pgl-dg-plot svg{display:block;max-width:100%}
.pgl-dg[data-fill]{height:100%;min-height:0}
.pgl-dg[data-fill] .pgl-dg-plot{flex:1 1 0;min-height:160px;overflow:hidden}
.pgl-dg-sl{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:10px;align-items:center;font-size:14px;color:var(--mute);margin:0}
.pgl-dg-sl input{width:100%;min-height:34px;accent-color:var(--acc);margin:0}
.pgl-dg-sl output{font:600 17px/1 "Barlow Condensed",Barlow,sans-serif;color:var(--ink);font-variant-numeric:tabular-nums;min-width:6ch;text-align:right}
.pgl-dg-sl i{font-style:normal;font-size:11px;font-weight:700;color:var(--data);border:1px solid currentColor;border-radius:999px;padding:0 6px;margin-left:4px;vertical-align:1px}
.pgl-dg-ro{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:6px}
.pgl-dg-ro div{border-left:3px solid var(--line);padding:1px 0 1px 9px}
.pgl-dg-ro b{display:block;font:600 19px/1.15 "Barlow Condensed",Barlow,sans-serif;font-variant-numeric:tabular-nums}
.pgl-dg-ro span{font-size:13px;color:var(--mute);line-height:1.25;display:block}
.pgl-dg-ro div.warn{border-left-color:var(--bad)}.pgl-dg-ro div.warn b{color:var(--bad)}
.pgl-dg-note{margin:0;font-size:13px;color:var(--mute)}
@container (max-width:420px){.pgl-dg-sl{grid-template-columns:minmax(0,1fr) auto;gap:0 10px}.pgl-dg-sl span{grid-column:1;grid-row:1}.pgl-dg-sl output{grid-column:2;grid-row:1}.pgl-dg-sl input{grid-column:1/-1;grid-row:2}}
.pgl-dg svg text{font-family:Barlow,"Segoe UI",system-ui,sans-serif;fill:var(--mute)}
.pgl-dg svg .grid{stroke:var(--line);stroke-width:1}
.pgl-dg svg .grid.zero{stroke:var(--mute);stroke-opacity:.6}
.pgl-dg svg .axis{stroke:var(--mute);stroke-width:1.2}
.pgl-dg svg .lim{stroke-width:1.5;stroke-dasharray:6 4;fill:none}
.pgl-dg svg .mark{stroke:var(--acc);stroke-width:1.6;stroke-dasharray:3 4}
.pgl-dg svg .ln{fill:none;stroke-width:2.6;stroke-linejoin:round;stroke-linecap:round;transition:opacity .2s}
.pgl-dg svg .ln.dash{stroke-dasharray:7 6}
.pgl-dg svg .ln.thin{stroke-width:1.4;opacity:.8}
.pgl-dg svg .ln.on{stroke-width:4.2}
.pgl-dg svg .dim{opacity:.3}
.pgl-dg svg .key{stroke-width:3;stroke-linecap:round}
.pgl-dg svg .area{fill-opacity:.12;stroke:none}
.pgl-dg svg .bar.on,.pgl-dg svg .col.on{stroke:#ffd34d;stroke-width:2}
.pgl-dg svg .dot{stroke:var(--panel2);stroke-width:2}
.pgl-dg svg .dot.live{animation:pgl-dg-pulse 1.6s ease-in-out infinite}
.pgl-dg svg .hitline{stroke:transparent;stroke-width:14;fill:none}
.pgl-dg svg .tl{font-size:13px}
.pgl-dg svg .ta{font-size:13px;paint-order:stroke;stroke:var(--panel2);stroke-width:4px;stroke-linejoin:round}
.pgl-dg svg .tm,.pgl-dg svg .tz{font-size:13px;font-weight:600}
.pgl-dg svg .tlab{font-size:14px;font-weight:700;fill:var(--ink)}
.pgl-dg svg .tleg{font-size:13px;font-weight:600;fill:var(--ink)}
.pgl-dg svg .tb{font-size:14px;fill:var(--ink)}
.pgl-dg svg .tb.hi{font-weight:700}
.pgl-dg svg .tv{font-size:14px;font-weight:600;fill:var(--ink)}
.pgl-dg svg .tnode{font-size:13.5px;font-weight:700;fill:var(--ink)}
.pgl-dg svg .tsub{font-size:12px;fill:var(--mute)}
.pgl-dg svg .tedge{font-size:12px;font-weight:600;fill:var(--mute);paint-order:stroke;stroke:var(--panel2);stroke-width:4px;stroke-linejoin:round}
.pgl-dg svg .pqc{fill:none;stroke:var(--mute);stroke-width:1.4;stroke-dasharray:4 4}
.pgl-dg svg .pqa{fill:var(--mv);fill-opacity:.14;stroke:var(--mv);stroke-width:2}
.pgl-dg svg .pqline{stroke:var(--mv);stroke-width:4;stroke-linecap:round}
.pgl-dg svg .pqlive{stroke:var(--data);stroke-width:2;stroke-dasharray:3 3}
.pgl-dg svg .pqc.on{stroke:#ffd34d;stroke-width:3;stroke-dasharray:none}
.pgl-dg svg .pqa.on{stroke:#ffd34d;stroke-width:3;fill-opacity:.24}
.pgl-dg svg .lim.on{stroke:#ffd34d!important;stroke-width:3}
.pgl-dg svg .pqp.on .pqline{stroke:#ffd34d;stroke-width:5}
.pgl-dg svg .pqn.on .pqlive{stroke:#ffd34d;stroke-width:3}
.pgl-dg svg .ph{stroke-width:2.8;stroke-linecap:round}
.pgl-dg svg .ph.on{stroke-width:4.4}
.pgl-dg svg .arc{fill:none;stroke:var(--mute);stroke-width:1.4}
.pgl-dg svg .wire{fill:none;stroke-width:3;stroke-linejoin:round}
.pgl-dg svg .wire.data{stroke-dasharray:6 5;stroke-width:2}
.pgl-dg svg .wire.off{stroke:var(--mute)!important;opacity:.5;stroke-dasharray:2 6}
.pgl-dg svg .wire.on{stroke-width:5}
.pgl-dg svg .bus{stroke-width:7;stroke-linecap:round;fill:none}
.pgl-dg svg .bus.off{stroke:var(--mute)!important;opacity:.5}
.pgl-dg svg .sym{fill:var(--panel2);stroke-width:2.2;stroke-linejoin:round}
.pgl-dg svg .sym.thin{fill:none;stroke-width:1.8}
.pgl-dg svg .off .sym{stroke:var(--mute)!important;opacity:.6}
.pgl-dg svg .off .sym.fill{fill:var(--mute)!important}
.pgl-dg svg .hbox{fill:transparent;stroke:none}
.pgl-dg svg .hl{fill:color-mix(in srgb,#ffd34d 18%,transparent);stroke:#ffd34d;stroke-width:2}
.pgl-dg svg .flow{fill:none;stroke:var(--ink);stroke-opacity:.9;stroke-width:2.4;stroke-dasharray:2 12;stroke-linecap:round;animation:pgl-dg-flow .9s linear infinite;pointer-events:none}
.pgl-dg svg .flow.rev{animation-direction:reverse}
.pgl-dg svg .box{fill:var(--panel2);stroke-width:1.6}
.pgl-dg svg .box.on{stroke:#ffd34d!important;stroke-width:3;fill:color-mix(in srgb,#ffd34d 14%,var(--panel2))}
.pgl-dg svg .edge{fill:none;stroke-width:2}
.pgl-dg svg .edge.dash{stroke-dasharray:6 5}
.pgl-dg svg .edge.on{stroke:#ffd34d!important;stroke-width:3.4}
.pgl-dg svg .arh{fill:var(--mute)}
.pgl-dg svg .hit{cursor:pointer;outline:none}
.pgl-dg svg .hit:hover .sym,.pgl-dg svg .hit:hover .box{stroke-width:3}
.pgl-dg svg .hit:hover .ln,.pgl-dg svg .hit:hover .ph,.pgl-dg svg .hit:hover .edge{stroke-width:4}
.pgl-dg svg .hit:focus-visible .hbox,.pgl-dg svg .hit:focus-visible .box{stroke:var(--lv);stroke-width:2.5}
.pgl-dg svg .hit.is-hit .hbox{fill:color-mix(in srgb,#ffd34d 16%,transparent);stroke:#ffd34d;stroke-width:2}
.pgl-dg svg .hit.is-hit .box{stroke:#ffd34d;stroke-width:3}
.pgl-dg svg .hit.is-hit .ln,.pgl-dg svg .hit.is-hit .ph{stroke-width:4.4}
@keyframes pgl-dg-flow{to{stroke-dashoffset:-14}}
@keyframes pgl-dg-pulse{50%{r:9}}
@media (prefers-reduced-motion:reduce){.pgl-dg svg .flow,.pgl-dg svg .dot.live{animation:none}}
@media print{.pgl-dg-sl input{display:none}}
`;

// src/diagrams/page.js
var DIAGRAM_PAGE_FORMAT = "power-grid-library/diagram-page@1";
var esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
var LINK = /\[([^[\]\n]+)\]\(([^()\n]+)\)/g;
function rich(text) {
  let out = "";
  let last = 0;
  const s = String(text ?? "");
  for (const m of s.matchAll(LINK)) {
    out += esc(s.slice(last, m.index));
    out += `<a class="pgl-link" href="#" role="button" data-pgl-do="${esc(m[2].trim())}">${esc(m[1])}</a>`;
    last = m.index + m[0].length;
  }
  return out + esc(s.slice(last));
}
var paras = (t) => String(t ?? "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${rich(p)}</p>`).join("");
var DIAGRAM_PAGE_SCHEMA = {
  type: "object",
  description: "A diagram page: a title, an introduction and sections, each with text and one diagram from the diagram library.",
  properties: {
    format: { const: DIAGRAM_PAGE_FORMAT },
    title: { type: "string" },
    subtitle: { type: "string" },
    author: { type: "string" },
    date: { type: "string" },
    lang: { type: "string", description: 'Language tag of the text, e.g. "en" or "es-US".' },
    theme: { type: "string", enum: ["dark", "light"] },
    intro: { type: "string", description: "Text under the title (blank lines make paragraphs)." },
    sections: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        properties: {
          id: { type: "string", description: "Name of the section and its diagram, for links set:<id>=<value> and mark:<id>:<part>." },
          title: { type: "string" },
          text: { type: "string", description: "Text beside the diagram; [words](set:<id>=<value>) moves a slider, [words](mark:<id>:<part>) marks a part." },
          diagram: { type: "object", description: 'A ready-made diagram { "use": "<name>", "params": { \u2026 } } (pgl_diagram_library), or a diagram spec { "kind": \u2026 } (pgl_diagrams).' },
          group: { type: "string", description: "A heading over this section and the next ones with the same group (a catalog of many diagrams)." },
          note: { type: "string", description: "A small note under the section." }
        },
        required: ["title"],
        additionalProperties: false
      }
    }
  },
  required: ["title", "sections"],
  additionalProperties: false
};
function diagramPageRuntime(K2) {
  "use strict";
  const el = document.getElementById("pgl-diagram-data");
  if (!el) return;
  const data = JSON.parse(el.textContent);
  const figs = /* @__PURE__ */ new Map();
  const all = [];
  for (const fig of document.querySelectorAll("figure.pgl-dg[data-i]")) {
    const s = data.sections[+fig.dataset.i];
    if (!s || !s.diagram) continue;
    const name = String(s.id ?? s.diagram.id ?? fig.dataset.i);
    const h = K2.mount(fig, s.diagram, { key: (x) => x && x.do != null ? String(x.do) : null });
    figs.set(name, h);
    all.push(h);
  }
  const run = (a) => {
    for (const step of String(a).split(";").map((x) => x.trim()).filter(Boolean)) {
      const i = step.indexOf(":");
      const verb = step.slice(0, i).toLowerCase();
      const arg = step.slice(i + 1);
      if (verb === "set") {
        const m = /^([^=]+)=(.*)$/.exec(arg);
        const h = m && figs.get(m[1].trim());
        if (h) h.set(Number(m[2]));
      } else if (verb === "mark") {
        const j = arg.indexOf(":");
        const h = figs.get(j < 0 ? arg : arg.slice(0, j));
        if (h) h.mark(j < 0 ? null : arg.slice(j + 1) || null);
      }
    }
  };
  const state2 = () => JSON.stringify([...figs.entries()].map(([k2, h]) => [k2, h.state()]));
  document.addEventListener("click", (e) => {
    const t = e.target.closest && e.target.closest("[data-pgl-do]");
    if (!t) return;
    e.preventDefault();
    document.querySelectorAll(".pgl-link.is-on").forEach((x) => x.classList.remove("is-on"));
    if (t.classList.contains("pgl-link")) t.classList.add("is-on");
    run(t.getAttribute("data-pgl-do"));
  });
  document.addEventListener("keydown", (e) => {
    const t = (e.key === "Enter" || e.key === " ") && e.target.closest && e.target.closest("svg [data-pgl-do]");
    if (t) {
      e.preventDefault();
      t.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    }
  });
  const root = document.documentElement;
  const q = new URLSearchParams(location.search).get("theme");
  if (q === "light" || q === "dark") root.dataset.theme = q;
  const b = document.querySelector("button.pgl-theme");
  if (b) {
    const label = () => {
      b.textContent = root.dataset.theme === "light" ? "Dark theme" : "Light theme";
    };
    b.addEventListener("click", () => {
      root.dataset.theme = root.dataset.theme === "light" ? "dark" : "light";
      label();
    });
    label();
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => all.forEach((h) => h.redraw()));
  window.__pglDiagrams = { run, state: state2, figures: figs };
  window.__pglDiagramOk = true;
}
var DIAGRAM_PAGE_JS = `(${diagramPageRuntime.toString()})(${DIAGRAM_KIT_JS});`;
var DIAGRAM_PAGE_CSS = `
:root{color-scheme:dark;--bg:#0c1114;--panel:#131b20;--panel2:#18232a;--line:#26343d;--ink:#e8eef1;--mute:#97a8b1;--lv:#2fbaff;--mv:#b08cff;--hv:#ff6b8b;--dc:#ff8a3d;--data:#4ee08a;--dis:#ffb02e;--bad:#ff4d5e;--ok:#2fbf68}
:root[data-theme=light]{color-scheme:light;--bg:#eef2f3;--panel:#ffffff;--panel2:#f3f6f7;--line:#d3dbdf;--ink:#11181c;--mute:#56656d;--lv:#0a8fd1;--mv:#7b4fe0;--hv:#d6336c;--dc:#c45a00;--data:#178a45;--dis:#b86e00;--bad:#d42a3a;--ok:#1f8a4c}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.55 Barlow,"Segoe UI",system-ui,sans-serif;-webkit-font-smoothing:antialiased;overflow-x:clip}
.pgl-wrap{max-width:1240px;margin:0 auto;padding:0 clamp(16px,3vw,32px)}
header.pgl-head{padding:clamp(28px,5vw,64px) 0 clamp(16px,3vw,28px);display:grid;gap:10px}
.pgl-kick{font:600 15px/1.2 "Barlow Condensed",Barlow,sans-serif;color:var(--mute);margin:0}
h1{font:700 clamp(32px,4.4vw,50px)/1.06 Barlow,sans-serif;margin:0;text-wrap:balance}
.pgl-sub{font-size:clamp(18px,1.8vw,22px);color:var(--mute);margin:0;max-width:62ch}
.pgl-intro p{margin:0 0 10px;max-width:70ch;font-size:clamp(17px,1.4vw,19px)}
.pgl-theme{justify-self:start;font:500 15px Barlow,sans-serif;background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:0 12px;min-height:40px;cursor:pointer}
section.pgl-sec{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.35fr);gap:clamp(16px,3vw,36px);align-items:start;background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:clamp(16px,2.4vw,28px);margin:0 0 18px}
section.pgl-sec.pgl-wide{grid-template-columns:minmax(0,1fr)}
h2.pgl-group{font:700 clamp(26px,3vw,38px)/1.1 Barlow,sans-serif;margin:44px 0 16px;padding-top:14px;border-top:1px solid var(--line)}
section.pgl-sec h2{font:700 clamp(22px,2.4vw,30px)/1.15 Barlow,sans-serif;margin:0 0 8px}
.pgl-txt p{margin:0 0 10px}
.pgl-note{color:var(--mute);font-size:15px;margin:8px 0 0}
section.pgl-sec figure.pgl-dg{background:var(--panel2);border:1px solid var(--line);border-radius:14px;padding:12px 14px;container-type:inline-size}
.pgl-link{color:inherit;cursor:pointer;text-decoration:underline dotted var(--lv);text-decoration-thickness:2px;text-underline-offset:3px;border-radius:4px;padding:0 1px}
.pgl-link:hover,.pgl-link.is-on{background:color-mix(in srgb,var(--lv) 20%,transparent);text-decoration-style:solid}
.pgl-link:focus-visible,.pgl-theme:focus-visible,input:focus-visible{outline:3px solid var(--dis);outline-offset:2px}
footer.pgl-foot{color:var(--mute);font-size:14px;padding:18px 0 40px}
@media(max-width:860px){section.pgl-sec{grid-template-columns:minmax(0,1fr)}}
@media print{.pgl-theme{display:none}body{background:#fff}section.pgl-sec{break-inside:avoid}}
${DIAGRAM_CSS}`;
function diagramPage(page, o = {}) {
  if (!page || !Array.isArray(page.sections)) throw new Error('A diagram page needs "sections": [{ "title", "text", "diagram" }].');
  const p = { format: DIAGRAM_PAGE_FORMAT, ...page, sections: page.sections.map((s, i) => {
    if (!s || !s.diagram || s.diagram.use == null) return s;
    try {
      return { ...s, diagram: { ...resolveStationDiagram(s.diagram, null), _use: s.diagram.use } };
    } catch (e) {
      throw new Error(`Section ${i + 1}: ${e.message}`);
    }
  }) };
  const kick = [p.author, p.date].filter(Boolean).join(" \xB7 ");
  let group = null;
  const secs = p.sections.map((s, i) => {
    const head = s.group && s.group !== group ? `<h2 class="pgl-group" id="g-${esc(String(s.group).toLowerCase().replace(/[^a-z0-9]+/g, "-"))}">${esc(s.group)}</h2>` : "";
    if (s.group) group = s.group;
    const d = s.diagram && getDiagram(s.diagram.kind) ? s.diagram : null;
    const fig = d ? `<figure class="pgl-dg" data-i="${i}" data-dg="${esc(s.id ?? d.id ?? i)}">${K.figureHTML(d, { id: `pgl-sl-${i}` })}</figure>` : "";
    const wide = d && ["single-line", "block", "trend"].includes(d.kind) && String(s.text || "").length < 160;
    return `${head}<section class="pgl-sec${wide ? " pgl-wide" : ""}" id="${esc(s.id ?? `s${i + 1}`)}"><div class="pgl-txt"><h2>${esc(s.title)}</h2>${paras(s.text)}${s.note ? `<p class="pgl-note">${rich(s.note)}</p>` : ""}</div>${fig}</section>`;
  }).join("");
  const data = JSON.stringify(p).replace(/</g, "\\u003c");
  const search = [p.title, p.subtitle, ...(p.sections || []).map((s) => s.title)].filter(Boolean).join(" \xB7 ").slice(0, 300);
  const html = `<!DOCTYPE html><html lang="${esc(p.lang || "en")}"${p.theme === "light" ? ' data-theme="light"' : ""}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(p.title)}</title><meta name="description" content="${esc(p.subtitle || p.title)}"><meta name="claude:search" content="${esc(search)}"><meta name="generator" content="power-grid-library ${esc(o.version || "")} diagram page"><style>${DIAGRAM_PAGE_CSS}</style></head><body><main class="pgl-wrap"><header class="pgl-head">${kick ? `<p class="pgl-kick">${esc(kick)}</p>` : ""}<h1>${esc(p.title)}</h1>${p.subtitle ? `<p class="pgl-sub">${esc(p.subtitle)}</p>` : ""}${p.intro ? `<div class="pgl-intro">${paras(p.intro)}</div>` : ""}<button class="pgl-theme" type="button">Light theme</button></header>${secs}<footer class="pgl-foot">Diagrams from the diagram library of power-grid-library${o.version ? ` ${esc(o.version)}` : ""}. Drag a slider or click the underlined words; the numbers follow.</footer></main><script type="application/json" id="pgl-diagram-data">${data}<\/script><script id="pgl-diagram-runtime">${DIAGRAM_PAGE_JS}<\/script></body></html>`;
  return { html, title: p.title, diagrams: secs ? p.sections.filter((s) => s.diagram).length : 0, sections: p.sections.length };
}
function readDiagramPage(html) {
  const m = /<script type="application\/json" id="pgl-diagram-data">([\s\S]*?)<\/script>/.exec(String(html));
  if (!m) return { error: 'No diagram page data (id="pgl-diagram-data") in the file.' };
  try {
    return { page: JSON.parse(m[1]), at: m.index };
  } catch (e) {
    return { error: `The diagram page data is not valid JSON: ${e.message}` };
  }
}
function checkPageLinks(page) {
  const out = [];
  const secs = Array.isArray(page?.sections) ? page.sections : [];
  const dg = /* @__PURE__ */ new Map();
  secs.forEach((s, i) => {
    if (!s || !s.diagram) return;
    let d = s.diagram;
    try {
      d = resolveStationDiagram(d, null);
    } catch {
    }
    dg.set(String(s.id ?? d.id ?? i), d);
  });
  const texts = [["intro", page?.intro], ...secs.flatMap((s, i) => [[`Section ${i + 1}`, s?.text], [`Section ${i + 1} note`, s?.note]])];
  for (const [where, t] of texts) {
    for (const m of String(t ?? "").matchAll(LINK)) {
      for (const step of m[2].split(";").map((x) => x.trim()).filter(Boolean)) {
        const i = step.indexOf(":");
        const verb = i < 0 ? step : step.slice(0, i).toLowerCase();
        const arg = i < 0 ? "" : step.slice(i + 1);
        const W = `${where}, link "${m[1].slice(0, 40)}" \u2192 "${m[2]}"`;
        if (verb === "set") {
          const mm = /^([^=]+)=(.*)$/.exec(arg);
          const d = mm && dg.get(mm[1].trim());
          if (!mm) {
            out.push(`${W}: write set:<diagram id>=<value>`);
            continue;
          }
          if (!d) {
            out.push(`${W}: no diagram "${mm[1].trim()}" on the page (ids: ${[...dg.keys()].join(", ") || "none"})`);
            continue;
          }
          const sl = K.sliderOf(d);
          const v = Number(mm[2]);
          if (!sl) out.push(`${W}: the diagram "${mm[1].trim()}" has no slider`);
          else if (!Number.isFinite(v) || mm[2].trim() === "") out.push(`${W}: "${mm[2]}" is not a number`);
          else if (v < sl.min || v > sl.max) out.push(`${W}: ${v} is outside the slider (${sl.min} to ${sl.max})`);
        } else if (verb === "mark") {
          const j = arg.indexOf(":");
          const name = j < 0 ? arg : arg.slice(0, j);
          const part = j < 0 ? "" : arg.slice(j + 1);
          const d = dg.get(name);
          if (!d) {
            out.push(`${W}: no diagram "${name}" on the page (ids: ${[...dg.keys()].join(", ") || "none"})`);
            continue;
          }
          const ids = elementsOf(d).map((e) => e.id).filter((x) => x != null).map(String);
          if (part && !ids.includes(part)) out.push(`${W}: the diagram "${name}" has no part "${part}" (parts: ${ids.slice(0, 12).join(", ") || "none"})`);
        } else out.push(`${W}: a diagram page has no 3D model; links may only use set:<id>=<value> or mark:<id>:<part>`);
      }
    }
  }
  for (const s of secs) for (const e of s?.diagram ? elementsOf(s.diagram) : []) {
    const a = e.el && e.el.do;
    if (a != null && !/^(set|mark):/i.test(String(a))) out.push(`Section "${s.title}": ${e.kind} "${e.id ?? e.label}" runs "${a}", but a diagram page has no 3D model (use set: or mark:)`);
  }
  return out;
}
function checkDiagramPage(html) {
  const r = readDiagramPage(html);
  const empty = { ok: false, diagrams: 0, f1: [], f2: [], f3: [], page: [], links: [] };
  if (r.error) return { ...empty, page: [r.error], issues: [r.error] };
  const p = r.page;
  const pageIssues = [];
  const secs = Array.isArray(p.sections) ? p.sections : [];
  if (!p.title) pageIssues.push('The page has no "title".');
  if (!secs.length) pageIssues.push("The page has no sections.");
  for (const k2 of Object.keys(p)) if (!DIAGRAM_PAGE_SCHEMA.properties[k2]) pageIssues.push(`Unknown page field "${k2}".`);
  secs.forEach((s, i) => {
    if (!s || typeof s !== "object") {
      pageIssues.push(`Section ${i + 1} must be an object.`);
      return;
    }
    if (!s.title) pageIssues.push(`Section ${i + 1} has no "title".`);
    for (const k2 of Object.keys(s)) if (!DIAGRAM_PAGE_SCHEMA.properties.sections.items.properties[k2]) pageIssues.push(`Section ${i + 1}: unknown field "${k2}".`);
  });
  const ids = secs.map((s, i) => s?.diagram ? String(s.id ?? s.diagram.id ?? i) : null).filter((x) => x != null);
  const dup = ids.find((x, i) => ids.indexOf(x) !== i);
  if (dup) pageIssues.push(`Two diagrams are named "${dup}": give each section its own "id".`);
  const n2 = secs.filter((s) => s?.diagram && getDiagram(s.diagram.kind)).length;
  const figs = (html.match(/<figure class="pgl-dg" data-i=/g) || []).length;
  if (figs !== n2) pageIssues.push(`${figs} figures but ${n2} diagrams.`);
  const scripts = (html.match(/<script\b/gi) || []).length;
  if (scripts !== 2) pageIssues.push(`${scripts} scripts in the page (expected 2: the page data and the diagram engine).`);
  if (!html.includes(DIAGRAM_PAGE_JS)) pageIssues.push("The page script is not the diagram engine of this library version (build the page with pgl_diagram_page).");
  const visible = html.slice(0, r.at).replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "");
  if (/\bNaN\b|\bundefined\b/.test(visible.replace(/<[^>]+>/g, " "))) pageIssues.push('The page text shows "NaN" or "undefined".');
  const d = checkDiagramList(pageDiagrams(p), { page: true });
  const links = checkPageLinks(p);
  const issues = [...pageIssues, ...d.f1, ...d.f2, ...links];
  return { ok: issues.length === 0, diagrams: n2, kinds: d.kinds, f1: d.f1, f2: d.f2, f3: d.f3, page: pageIssues, links, issues };
}
var EXAMPLE_PAGE = Object.freeze({
  title: "Reactive power in three pictures",
  subtitle: "Phasors, the P-Q circle and the losses it costs",
  intro: "Drag the sliders or click the underlined words: the diagrams and the numbers follow.",
  sections: [
    { id: "pf", title: "Current and voltage out of step", text: "When the current lags the voltage by \u03C6, part of the power swings back and forth: reactive power. [Mark the current](mark:pf:I), or bring it [in step](set:pf=0).", diagram: { kind: "phasor", title: "U and I at a power factor angle \u03C6", x: { label: "Angle \u03C6", unit: "\xB0", min: -60, max: 60, step: 1, value: -25, d: 0 }, vectors: [{ id: "U", label: "U", mag: 1, angle: 0, color: "mv" }, { id: "I", label: "I", mag: 0.8, angle: "x", color: "dc" }], arcs: [{ from: "U", to: "I", label: "\u03C6" }], waves: true, readouts: [{ l: "Power factor", f: "cosd(x)", d: 3 }] } },
    { id: "pq", title: "What a 2.75 MVA inverter can give", text: "P and Q share one limit S. At [full active power](set:pq=2.5) little Q is left; at [P = 0](set:pq=0) all of it.", diagram: { kind: "pq", title: "P-Q capability of one PCS", S: 2.75, Pmax: 2.5, x: { label: "Active power P", unit: "MW", min: -2.75, max: 2.75, step: 0.05, value: 2, d: 2 }, readouts: [{ l: "Reactive power left", k: "Qleft", d: 2, u: "Mvar" }] } }
  ]
});
function readyDiagramsPage(o = {}) {
  const list = listReadyDiagrams(o.type ? { type: o.type } : {}).filter((x) => x.type || !/only/.test(x.station || ""));
  const sections2 = list.map((x) => ({
    id: x.id.replace(/[/:]/g, "-"),
    group: x.type ? x.typeName : "The station and the grid",
    title: x.type ? x.param : x.name,
    text: `${x.description || ""}

Use it as { "use": "${x.id}" }${x.type ? ' (in a lecture add "of": "<unit>")' : ""}.`,
    diagram: { use: x.id }
  }));
  const groups = [...new Set(sections2.map((s) => s.group))];
  return diagramPage({
    title: "The diagram library",
    subtitle: `${sections2.length} ready-made diagrams: ${groups.length} groups`,
    intro: "Like the equipment library holds ready-made equipment, the diagram library holds ready-made diagrams. An agent picks one by name; the numbers come from a unit of the lecture's station, from parameters, or, as here, from the default ratings of each equipment type. Drag the sliders: the curves and the numbers follow.\n\nGroups: " + groups.join(" \xB7 ") + ". The live diagrams of a running station (its single-line diagram, power trend, power slider) only show in a lecture.",
    sections: sections2
  }, o);
}

// src/core/version.js
var VERSION = "0.13.3";
export {
  Builder,
  CHEMISTRIES,
  CONNECTION_TYPES,
  CTI,
  CU_AMPACITY,
  CableRenderer,
  Connection,
  DESIGN_SPEC_SCHEMA,
  EquipmentInstance,
  EquipmentRenderer,
  FlowRenderer,
  GAL,
  HZ,
  KIND,
  LAYOUT_FIELDS,
  LAYOUT_FORMAT,
  LEVELS,
  LabelLayer,
  MaterialLibrary,
  PART_GROUPS,
  PART_MODES,
  PartsView,
  RELAY_CURVES,
  RELAY_MIN_M,
  RELAY_SETTINGS,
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
  VT_SECONDARY,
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
  checkDiagram,
  checkLink,
  clamp,
  defaultConnectionType,
  defineDiagram,
  defineEquipment,
  defineStrategy,
  designStation,
  diagramKit,
  diagramPage,
  diagrams_exports as diagrams,
  evaluate,
  expandLayout,
  fmt,
  fmtPower,
  fmtVoltage,
  getDiagram,
  getEquipmentType,
  getStrategy,
  hasEquipmentType,
  injectStyles,
  interpolate,
  interpolateDeep,
  lattice,
  lerp,
  listDiagrams,
  listEquipmentTypes,
  listStrategies,
  lodDistances,
  normalizePort,
  normalizeSpec,
  paramsKey,
  parsePartRef,
  partRef,
  pathLength,
  relayFormula,
  relayText,
  relayTime,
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
  stationSingleLine,
  stdAmps,
  subparts_exports as subparts,
  transformerBody,
  typeCenter,
  typeSize,
  umOf,
  unknownLayoutFields,
  voltageClass,
  vtRatio
};
