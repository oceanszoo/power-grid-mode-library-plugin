/**
 * Equipment type registry.
 *
 * Every kind of equipment (battery container, PCS, transformer ...) is a
 * "type" registered with defineEquipment(). A type says:
 *  - which parameters it has (with defaults, units and limits),
 *  - which electrical ports it has (DC / AC / data, voltage, position),
 *  - which electrical role it plays in the simulation (storage, converter ...),
 *  - how to draw it at each level of detail (high / medium / low),
 *  - optionally its sub-devices ("parts"): each with its own 3D model, its
 *    place inside the equipment, a description and live values, so a viewer
 *    or an AI agent can show the whole unit, look inside it, explode it, or
 *    explain one sub-device.
 *
 * The registry does not depend on three.js, so you can validate layouts and run
 * the power-flow simulation in Node.js without a browser.
 */

const types = new Map();

export const ROLE_NAMES = Object.freeze([
  'grid', // the point of connection to the utility grid (root of the network)
  'bus', // joins all its power ports together (switchgear, combiner box, loop-feed MV switchgear)
  'transformer', // changes AC voltage, has losses
  'converter', // PCS / inverter: DC <-> AC, controlled by the EMS
  'storage', // battery: stores energy on its DC port
  'load', // consumes power (auxiliary supply)
  'controller', // EMS / SCADA: data ports only, sends set-points
  'passive', // no electrical behavior (fence, building, decoration)
]);

export const LEVELS = Object.freeze(['high', 'medium', 'low']);

/**
 * Normalises a parameter schema entry. A plain value is a default.
 * @returns {{default:any,min?:number,max?:number,step?:number,unit?:string,label?:string,options?:any[],description?:string}}
 */
function normParam(key, spec) {
  if (spec === null || typeof spec !== 'object' || Array.isArray(spec)) return { key, default: spec, label: key };
  if (!('default' in spec)) throw new Error(`Parameter "${key}" needs a default value`);
  return { key, label: key, ...spec };
}

/**
 * Registers an equipment type. Returns the frozen definition.
 * Registering the same type again replaces it (useful for overrides).
 */
export function defineEquipment(def) {
  if (!def || typeof def.type !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(def.type)) {
    throw new Error('defineEquipment: "type" must be a lower-case id like "battery-container"');
  }
  if (!def.name) throw new Error(`defineEquipment(${def.type}): "name" is required`);
  const role = def.role || 'passive';
  if (!ROLE_NAMES.includes(role)) throw new Error(`defineEquipment(${def.type}): unknown role "${role}". Use one of ${ROLE_NAMES.join(', ')}`);
  if (typeof def.size !== 'function' && !Array.isArray(def.size)) throw new Error(`defineEquipment(${def.type}): "size" is required ([x, y, z] or (params) => [x, y, z])`);
  const build = def.build || {};
  if (!LEVELS.some((l) => typeof build[l] === 'function')) throw new Error(`defineEquipment(${def.type}): "build" needs at least one of high / medium / low`);
  const params = {};
  for (const [k, v] of Object.entries(def.params || {})) params[k] = Object.freeze(normParam(k, v));
  const out = Object.freeze({
    category: 'other',
    description: '',
    ports: () => [],
    electrical: () => ({}),
    breakers: () => [],
    parts: () => [],
    ...def,
    role,
    params: Object.freeze(params),
    build: Object.freeze({ ...build }),
  });
  types.set(def.type, out);
  return out;
}

export function getEquipmentType(type) {
  return types.get(type) || null;
}

export function hasEquipmentType(type) {
  return types.has(type);
}

/** Lists all registered types (optionally of one category). */
export function listEquipmentTypes(category) {
  const all = [...types.values()];
  return category ? all.filter((t) => t.category === category) : all;
}

/** Removes a type (mainly for tests). */
export function removeEquipmentType(type) {
  return types.delete(type);
}

/**
 * Merges given parameters with the type's defaults, clamps numbers to their
 * limits, checks options, and adds derived values.
 * @param {object} def    equipment type definition
 * @param {object} given  parameters from the layout
 * @param {object} [defaults] station-wide defaults for this type
 * @param {string[]} [problems] receives readable messages about bad values
 */
export function resolveParams(def, given = {}, defaults = {}, problems = []) {
  const p = {};
  for (const [k, s] of Object.entries(def.params)) {
    let v = k in given ? given[k] : k in defaults ? defaults[k] : s.default;
    if (typeof s.default === 'number') {
      if (typeof v !== 'number' || !Number.isFinite(v)) {
        problems.push(`${def.type}: parameter "${k}" must be a number, using ${s.default}`);
        v = s.default;
      }
      if (s.min != null && v < s.min) { problems.push(`${def.type}: "${k}" = ${v} is below the minimum ${s.min}`); v = s.min; }
      if (s.max != null && v > s.max) { problems.push(`${def.type}: "${k}" = ${v} is above the maximum ${s.max}`); v = s.max; }
      if (s.integer) v = Math.round(v);
    }
    if (s.options && !s.options.includes(v)) {
      problems.push(`${def.type}: "${k}" must be one of ${s.options.join(', ')}; using ${s.default}`);
      v = s.default;
    }
    p[k] = v;
  }
  for (const k of Object.keys(given)) {
    if (!(k in def.params)) problems.push(`${def.type}: unknown parameter "${k}" (ignored)`);
  }
  if (typeof def.derive === 'function') Object.assign(p, def.derive(p));
  return Object.freeze(p);
}

/** Size [x, y, z] in meters for resolved params. */
export function typeSize(def, p) {
  return typeof def.size === 'function' ? def.size(p) : def.size;
}

/** Local center [x, y, z] of the bounding box (default: above the origin). */
export function typeCenter(def, p, size = typeSize(def, p)) {
  if (!def.center) return [0, size[1] / 2, 0];
  return typeof def.center === 'function' ? def.center(p) : def.center;
}

export const PART_GROUPS = Object.freeze(['storage', 'conversion', 'switching', 'protection', 'measurement', 'control', 'cooling', 'magnetic', 'conductor', 'structure', 'communication']);

/**
 * Sub-devices of a type for resolved params, normalized:
 * [{ id, name, group, description, size, copies: [{ at, rot, label, breaker, explode }], explode, view, path, breaker, build, live, specs }]
 *
 * In a definition, parts(p) returns entries like
 *   { id: 'igbt', name: 'IGBT power modules', group: 'conversion', description: '…',
 *     at: [[x, y, z], …] or [x, y, z], rot: 0 | [deg, …], labels: ['Phase A', …],
 *     size: [w, h, d], explode: [dx, dy, dz] (or one per copy), path: 3,
 *     breaker: 'ac' (or one breaker port per copy),
 *     build(ctx, p, i) { … }, live(state, p, instance, station, i) { return [[k, v], …]; },
 *     specs(p, i) { return [[k, v], …]; } }
 * "at" is the bottom center of each copy in the equipment's local frame; build
 * draws one copy around its own origin (bottom center, front towards +z).
 * "explode" is how far (meters, equipment frame) the copy moves in the
 * exploded view; without it the viewer pushes the copy away from the center.
 * "path" orders the parts along the power path (1 = first), 0 = not on it.
 * "view" is an optional camera direction [x, y, z] (equipment frame) for a
 * close-up; the default looks at the front of the copy from a little above.
 * "specs" is the rating plate of the sub-device (rated values that follow the
 * equipment parameters, e.g. ['IGBT modules', '1700 V / 1800 A']); live values
 * change with the simulation, specs do not. build() may name its pieces with
 * ctx.mark('Gate driver board', x, y, z): close-ups show them as callouts.
 */
export function resolveParts(def, p) {
  const raw = typeof def.parts === 'function' ? def.parts(p) : def.parts || [];
  const seen = new Set();
  return raw.map((x) => {
    if (!x || !/^[a-z0-9][a-z0-9-]*$/.test(x.id || '')) throw new Error(`${def.type}: part ids must be lower-case like "dc-link" (got ${JSON.stringify(x && x.id)})`);
    if (seen.has(x.id)) throw new Error(`${def.type}: duplicate part id "${x.id}"`);
    seen.add(x.id);
    const at = Array.isArray(x.at?.[0]) ? x.at : [x.at || [0, 0, 0]];
    const rot = Array.isArray(x.rot) ? x.rot : at.map(() => x.rot || 0);
    return Object.freeze({
      id: x.id,
      name: x.name || x.id,
      group: x.group || 'structure',
      description: x.description || '',
      size: x.size || [0.5, 0.5, 0.5],
      copies: at.map((a, i) => ({
        at: a,
        rot: rot[i] || 0,
        label: x.labels?.[i] || (at.length > 1 ? `${x.name || x.id} ${i + 1}` : x.name || x.id),
        breaker: (Array.isArray(x.breaker) ? x.breaker[i] : x.breaker) || null,
        explode: (Array.isArray(x.explode?.[0]) ? x.explode[i] : x.explode) || null,
      })),
      explode: x.explode || null,
      view: x.view || null,
      path: x.path || 0,
      breaker: x.breaker || null,
      build: x.build || null,
      live: x.live || null,
      specs: typeof x.specs === 'function' ? x.specs : Array.isArray(x.specs) ? () => x.specs : null,
    });
  });
}

/**
 * Parses a part reference: "P1:igbt", "BLK2/SK:transformer", "SWG:vcb#3"
 * (copy 3, counted from 1). Returns { id, part, index } (index null = all copies) or null.
 */
export function parsePartRef(ref) {
  const m = /^(.+):([a-z0-9][a-z0-9-]*)(?:#(\d+))?$/.exec(String(ref || ''));
  return m ? { id: m[1], part: m[2], index: m[3] ? Number(m[3]) - 1 : null } : null;
}

/** Stable key of a parameter set, used to share geometry between equal equipment. */
export function paramsKey(type, p) {
  const keys = Object.keys(p).sort();
  return type + '|' + keys.map((k) => k + '=' + (typeof p[k] === 'object' ? JSON.stringify(p[k]) : p[k])).join('|');
}
