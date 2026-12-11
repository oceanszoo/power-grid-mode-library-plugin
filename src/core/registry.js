/**
 * Equipment type registry.
 *
 * Every kind of equipment (battery container, PCS, transformer ...) is a
 * "type" registered with defineEquipment(). A type says:
 *  - which parameters it has (with defaults, units and limits),
 *  - which electrical ports it has (DC / AC / data, voltage, position),
 *  - which electrical role it plays in the simulation (storage, converter ...),
 *  - how to draw it at each level of detail (high / medium / low).
 *
 * The registry does not depend on three.js, so you can validate layouts and run
 * the power-flow simulation in Node.js without a browser.
 */

const types = new Map();

export const ROLE_NAMES = Object.freeze([
  'grid', // the point of connection to the utility grid (root of the network)
  'bus', // joins all its power ports together (switchgear, combiner box, ring main unit)
  'transformer', // changes AC voltage, has losses
  'converter', // PCS / inverter: DC <-> AC, controlled by the EMS
  'storage', // battery: stores energy on its DC port
  'load', // consumes power (auxiliary supply)
  'controller', // EMS / SCADA: data ports only, sends set-points
  'passive', // no electrical behaviour (fence, building, decoration)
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

/** Size [x, y, z] in metres for resolved params. */
export function typeSize(def, p) {
  return typeof def.size === 'function' ? def.size(p) : def.size;
}

/** Local centre [x, y, z] of the bounding box (default: above the origin). */
export function typeCenter(def, p, size = typeSize(def, p)) {
  if (!def.center) return [0, size[1] / 2, 0];
  return typeof def.center === 'function' ? def.center(p) : def.center;
}

/** Stable key of a parameter set, used to share geometry between equal equipment. */
export function paramsKey(type, p) {
  const keys = Object.keys(p).sort();
  return type + '|' + keys.map((k) => k + '=' + (typeof p[k] === 'object' ? JSON.stringify(p[k]) : p[k])).join('|');
}
