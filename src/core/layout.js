/**
 * Station layout files (JSON) → a flat list of equipment and connections.
 *
 * A layout can repeat equipment, and it can define "templates" (for example a
 * power block of 2 battery containers, 2 PCS and 1 transformer) and place
 * them many times. This keeps a 100+ container site file short.
 * See README.md, section "Station layout JSON", for the full format.
 */
import { interpolate, interpolateDeep, evaluate } from './expr.js';

export const LAYOUT_FORMAT = 'power-grid-library/station@1';

const DEG = Math.PI / 180;

function toVec3(at) {
  if (!at) return [0, 0, 0];
  if (at.length === 2) return [Number(at[0]) || 0, 0, Number(at[1]) || 0];
  return [Number(at[0]) || 0, Number(at[1]) || 0, Number(at[2]) || 0];
}

/** Rotates a local [x, y, z] about Y by deg degrees (same sense as three.js rotation.y). */
export function rotateY([x, y, z], deg) {
  if (!deg) return [x, y, z];
  const a = deg * DEG;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [x * c + z * s, y, -x * s + z * c];
}

/** A number, a "${...}" string or a bare expression string such as "blocks * 2". */
function numExpr(x, vars) {
  if (typeof x === 'number') return x;
  if (x == null) return NaN;
  const s = String(x);
  if (s.includes('${')) return Number(interpolate(s, vars));
  if (/^\s*-?[0-9.]+\s*$/.test(s)) return Number(s);
  return Number(evaluate(s, vars));
}

function splitRef(ref) {
  const s = String(ref);
  const k = s.lastIndexOf('.');
  if (k <= 0 || k === s.length - 1) return null;
  return { id: s.slice(0, k), port: s.slice(k + 1) };
}

/** All combinations of a connection's "repeat" variables. */
function repeatVars(rep, base) {
  if (!rep) return [base];
  let list = [base];
  const entries = Object.entries(rep);
  for (const [name, range] of entries) {
    let values;
    if (name === 'count') values = Array.from({ length: Math.max(0, numExpr(range, base) || 0) }, (_, i) => i + 1);
    else if (Array.isArray(range) && range.length === 2 && range.every((x) => typeof x === 'number' || typeof x === 'string')) {
      const a = numExpr(range[0], base);
      const b = numExpr(range[1], base);
      values = [];
      for (let v = a; v <= b; v++) values.push(v);
    } else if (Array.isArray(range)) values = range;
    else throw new Error(`repeat "${name}" must be [first, last] or a list`);
    const key = name === 'count' ? 'i' : name;
    const next = [];
    for (const vars of list) for (const v of values) next.push({ ...vars, [key]: v });
    list = next;
  }
  return list;
}

/**
 * Expands a station layout.
 * @param {object} json  parsed layout
 * @returns {{name:string, description:string, equipment:object[], connections:object[], control:object, site:object, defaults:object, problems:object[]}}
 */
export function expandLayout(json) {
  const problems = [];
  const err = (code, message) => problems.push({ level: 'error', code, message });
  const warn = (code, message) => problems.push({ level: 'warning', code, message });
  if (!json || typeof json !== 'object') {
    err('layout', 'The layout must be a JSON object.');
    return { expanded: true, name: '', description: '', equipment: [], connections: [], control: {}, site: {}, defaults: {}, problems };
  }
  if (json.format && json.format !== LAYOUT_FORMAT && json.format !== 'three-bess/station@1') warn('format', `Unknown layout format "${json.format}". Expected "${LAYOUT_FORMAT}".`);
  const templates = json.templates || {};
  const gvars = { ...(json.vars || {}) };
  const equipment = [];
  const connections = [];

  function addConnections(list, vars, scope) {
    for (const c of list || []) {
      let combos;
      try {
        combos = repeatVars(c.repeat, vars);
      } catch (e) {
        err('repeat', `Connection ${c.from} → ${c.to}: ${e.message}`);
        continue;
      }
      for (const v of combos) {
        try {
          if (c.if != null && !evaluate(String(c.if).replace(/^\$\{|\}$/g, ''), v)) continue;
          const from = splitRef(interpolate(c.from, v));
          const to = splitRef(interpolate(c.to, v));
          if (!from || !to) { err('ref', `Connection "${c.from}" → "${c.to}": use the form "equipmentId.portId".`); continue; }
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
            label: rest.label || null,
          });
        } catch (e) {
          err('expr', `Connection "${c.from}" → "${c.to}": ${e.message}`);
        }
      }
    }
  }

  function scopeId(id, scope) {
    if (id.startsWith('/')) return id.slice(1);
    return scope ? scope + '/' + id : id;
  }

  function place(items, origin, rot, vars, scope, depth) {
    if (depth > 8) { err('template-depth', 'Templates are nested too deeply (more than 8 levels). Is a template using itself?'); return; }
    for (const item of items || []) {
      const rep = item.repeat;
      let count = 1;
      if (rep) {
        try {
          count = Math.max(0, Math.floor(numExpr(rep.count ?? 1, { ...vars, ...(item.vars || {}) }) || 0));
        } catch (e) {
          err('expr', `Equipment "${item.id}" repeat: ${e.message}`);
          continue;
        }
      }
      let columns = 1;
      if (rep) {
        try {
          // without "columns": a row along "step", or a column along "rowStep" when only that is given
          const dflt = rep.step || !rep.rowStep ? count : 1;
          columns = Math.max(1, Math.floor(numExpr(rep.columns ?? dflt, { ...vars, ...(item.vars || {}) }) || dflt || 1));
        } catch (e) {
          err('expr', `Equipment "${item.id}" repeat columns: ${e.message}`);
        }
      }
      const step = toVec3(rep && rep.step);
      const rowStep = toVec3(rep && rep.rowStep);
      for (let i0 = 0; i0 < count; i0++) {
        const col = i0 % columns;
        const row = Math.floor(i0 / columns);
        const v = { ...vars, ...(item.vars || {}) };
        if (rep) Object.assign(v, { i: i0 + 1, i0, col: col + 1, row: row + 1, n: count });
        let it;
        try {
          it = interpolateDeep({ ...item, repeat: undefined, vars: undefined }, v);
        } catch (e) {
          err('expr', `Equipment "${item.id}": ${e.message}`);
          continue;
        }
        let id = String(it.id ?? '');
        if (!id) { err('id', `Equipment of type "${it.type || it.use}" has no "id".`); continue; }
        if (rep && !String(item.id).includes('${')) id = id + (i0 + 1);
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
          if (!tpl) { err('template', `Equipment "${fullId}" uses template "${it.use}", which is not defined in "templates".`); continue; }
          const tv = { ...v, ...(tpl.vars || {}), ...(it.vars || {}) };
          place(tpl.equipment, at, myRot, tv, fullId, depth + 1);
          addConnections(tpl.connections, tv, fullId);
        } else {
          if (!it.type) { err('type', `Equipment "${fullId}" has no "type".`); continue; }
          equipment.push({ id: fullId, type: it.type, at, rot: myRot, params: it.params || {}, label: it.label || null, tags: it.tags || [] });
        }
      }
    }
  }

  place(json.equipment, [0, 0, 0], 0, gvars, '', 0);
  addConnections(json.connections, gvars, '');
  let n = 0;
  const used = new Set(connections.filter((c) => c.id).map((c) => c.id));
  for (const c of connections) {
    if (!c.id) {
      do n++; while (used.has('C' + n));
      c.id = 'C' + n;
    }
  }
  return {
    expanded: true,
    name: json.name || 'Storage station',
    description: json.description || '',
    equipment,
    connections,
    control: json.control || {},
    site: json.site || {},
    defaults: json.defaults || {},
    problems,
  };
}
