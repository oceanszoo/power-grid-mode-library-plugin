/**
 * Diagram registry: the third library of power-grid-library.
 *
 * The equipment library has the 3D models, the page component library the
 * units of a page (text box, buttons …); this library has the diagrams a
 * lecture explains things with: curves, bars, the P-Q circle, the frequency
 * dip, sampled waves, phasors, data charts, live trends, single-line diagrams
 * and block diagrams. Each "diagram kind" is registered with defineDiagram():
 *  - its fields (a small JSON Schema with formula fields) and an example,
 *  - its elements (lines, bars, vectors, series, nodes, links) that a click can
 *    run an action from, or an action can highlight ("mark"),
 *  - its own checks (rule F2), on top of the field check (rule F1).
 * Drawing is done by the engine in ./kit.js (no DOM in this file).
 *
 * An AI agent never draws: it picks a kind, fills in numbers, labels and
 * formulas of t and x, and binds elements to actions of the lecture.
 */
import { diagramKit } from './kit.js';

export const K = diagramKit();
const kinds = new Map();

/* ---------- field specs shared by the kinds ---------- */

export const FORMULA = (description) => ({ type: 'formula', description: `${description} A number, or a formula of x (slider value) and t (horizontal value) such as "0.5*x**2+3" (functions: sqrt, exp, log, log10, min, max, abs, sin, cos, sind, cosd, round, clamp …; no other code).` });
export const COLOR = { type: 'string', description: `A colour: ${K.COLORS.join(', ')} (voltage levels dc / lv / mv / hv, data green, dis amber, bad red …) or "#rrggbb".` };
export const ACTION = { type: 'any', description: 'In a lecture: the action a click on this element runs (a shorthand such as "P1:igbt", "explode:P1", "set:pq=2", "mark:sld:T1", a step object or a list), like a button.' };

export const SLIDER = {
  type: 'object',
  description: 'The slider under the diagram: what the viewer changes. Formulas read its value as x.',
  properties: {
    label: { type: 'string', description: 'What the slider sets, e.g. "Load".' },
    unit: { type: 'string', description: 'Unit shown after the value.' },
    min: { type: 'number' },
    max: { type: 'number' },
    step: { type: 'number', description: 'Step (default 1/100 of the range).' },
    value: { type: 'number', description: 'Starting value (inside min…max).' },
    d: { type: 'number', description: 'Decimals shown (default 1).' },
    log: { type: 'boolean', description: 'Logarithmic slider (min > 0).' },
  },
  required: ['label', 'min', 'max', 'value'],
};
export const AXIS = {
  type: 'object',
  description: 'An axis: { label, unit, min, max, log }.',
  properties: { label: { type: 'string' }, unit: { type: 'string' }, min: { type: 'number' }, max: { type: 'number' }, log: { type: 'boolean', description: 'Logarithmic (min > 0).' } },
  required: ['label'],
};
export const READOUT = {
  type: 'object',
  description: 'A live number under the diagram.',
  properties: {
    l: { type: 'string', description: 'Label, e.g. "Losses at this load".' },
    f: FORMULA('The value.'),
    d: { type: 'number', description: 'Decimals (default 1).' },
    u: { type: 'string', description: 'Unit.' },
    warn: { type: 'formula', description: 'Formula of t (= this value) and x: the number turns red when it is true, e.g. "t>100".' },
    inf: { type: 'string', description: 'Text shown when the value is infinite (e.g. "never trips").' },
    k: { type: 'string', description: 'A value the diagram computes itself (nadir: nadirWith, nadirWithout, gain, rocof).' },
    live: { type: 'string', enum: Object.keys(K.LIVE), description: 'Lectures: a live value of the running station instead of a formula.' },
  },
  required: ['l'],
};
export const HMARK = { type: 'object', description: 'A horizontal reference line (limit, target).', properties: { v: { type: 'number' }, label: { type: 'string' }, color: COLOR }, required: ['v', 'label'] };
export const VMARK = { type: 'object', description: 'A vertical reference line.', properties: { v: FORMULA('Where.'), label: { type: 'string' }, color: COLOR }, required: ['v', 'label'] };
export const ZONE = { type: 'object', description: 'A shaded band of the vertical axis.', properties: { y0: { type: 'number' }, y1: { type: 'number' }, label: { type: 'string' }, color: COLOR } };

/** Fields every diagram has. */
export const COMMON_FIELDS = Object.freeze({
  kind: { type: 'string', description: 'Which diagram (pgl_diagrams lists them).' },
  id: { type: 'string', description: 'Name of the diagram, so actions can move its slider ("set:<id>=<value>") or highlight an element ("mark:<id>:<element>").' },
  title: { type: 'string', description: 'Title above the diagram (one line, under 90 characters).' },
  note: { type: 'string', description: 'Small note under the diagram (source, simplification).' },
  h: { type: 'number', description: 'Height in px (default: fits the box).' },
  readouts: { type: 'array', items: READOUT, maxItems: 6, description: 'Live numbers under the diagram.' },
  follow: { type: 'string', enum: Object.keys(K.LIVE), description: 'Lectures: the slider follows this live value of the station (P in MW, soc in %, frequency in Hz, load in % …).' },
  drive: { type: 'string', enum: ['power', 'soc'], description: 'Lectures: moving the slider sets the station: power (% of rated power) or soc (state of charge in %). The slider must run within 0…100.' },
});

/* ---------- registration ---------- */

/**
 * Registers a diagram kind. Returns the frozen definition.
 * @param {object} def { kind, name, description, category, fields, required, example, elements(d), check(d, ctx), live?, station?(d) }
 */
export function defineDiagram(def) {
  if (!def || typeof def.kind !== 'string' || !/^[a-z][a-z0-9-]*$/.test(def.kind)) throw new Error('defineDiagram: "kind" must be a lower-case id like "curve"');
  if (!K.KINDS.includes(def.kind)) throw new Error(`defineDiagram(${def.kind}): the engine (kit.js) has no drawing for this kind`);
  if (!def.name || !def.description) throw new Error(`defineDiagram(${def.kind}): "name" and "description" are required`);
  if (!def.example || def.example.kind !== def.kind) throw new Error(`defineDiagram(${def.kind}): an example of this kind is required`);
  const out = Object.freeze({
    category: 'chart',
    required: [],
    elements: () => [],
    check: () => [],
    station: () => false,
    ...def,
    fields: Object.freeze({ ...COMMON_FIELDS, ...(def.fields || {}) }),
  });
  kinds.set(def.kind, out);
  return out;
}

export const getDiagram = (kind) => kinds.get(kind) || null;
export const listDiagrams = () => [...kinds.values()];

/* ---------- a small schema check (rule F1) ---------- */

const typeOf = (v) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v);
const short = (v) => { const s = JSON.stringify(v); return s && s.length > 40 ? s.slice(0, 37) + '…' : s; };

/** Checks a value against a field spec; pushes readable problems. */
export function checkValue(v, spec, path, out) {
  if (v == null || !spec) return;
  const t = typeOf(v);
  const want = [].concat(spec.type || 'any');
  const ok = want.some((w) => w === 'any' || w === t || (w === 'formula' && (t === 'string' || t === 'number')) || (w === 'number' && t === 'number' && Number.isFinite(v)));
  if (!ok) { out.push(`${path} must be ${want.map((w) => (w === 'formula' ? 'a formula (text or number)' : w === 'array' ? 'a list' : w === 'object' ? 'an object' : `a ${w}`)).join(' or ')} (got ${short(v)})`); return; }
  if (spec.enum && !spec.enum.includes(v)) out.push(`${path} must be one of ${spec.enum.join(', ')} (got ${short(v)})`);
  if (t === 'string' && spec.type === 'formula') {
    try { K.compile(v); } catch (e) { out.push(`${path}: ${e.message}`); }
  }
  if (t === 'array' && spec.items) {
    if (spec.minItems && v.length < spec.minItems) out.push(`${path} needs at least ${spec.minItems} item${spec.minItems > 1 ? 's' : ''}`);
    v.forEach((x, i) => checkValue(x, spec.items, `${path}[${i + 1}]`, out));
  }
  if (t === 'object' && spec.properties) {
    for (const k of Object.keys(v)) if (!spec.properties[k] && !(spec.extra && spec.extra.test(k))) out.push(`${path}: unknown field "${k}" (fields: ${Object.keys(spec.properties).join(', ')})`);
    for (const k of spec.required || []) if (v[k] == null || v[k] === '') out.push(`${path}: "${k}" is required`);
    for (const [k, s] of Object.entries(spec.properties)) if (v[k] != null) checkValue(v[k], s, `${path}.${k}`, out);
  }
}

/**
 * F1: the diagram is a kind of the library with known fields of the right type,
 * the required fields, and formulas of the formula language.
 * @returns {string[]}
 */
export function checkDiagramFields(d) {
  const out = [];
  if (!d || typeof d !== 'object' || Array.isArray(d)) return ['must be an object { "kind": … }'];
  const k = getDiagram(d.kind);
  if (!k) return [d.kind == null ? '"kind" is required (kinds: ' + listDiagrams().map((x) => x.kind).join(', ') + ')' : `"${d.kind}" is not a diagram kind of the library (kinds: ${listDiagrams().map((x) => x.kind).join(', ')})`];
  for (const f of Object.keys(d)) if (!k.fields[f] && !f.startsWith('_')) out.push(`unknown field "${f}" (fields of ${d.kind}: ${Object.keys(k.fields).join(', ')})`);
  for (const f of k.required) if (d[f] == null || d[f] === '') out.push(`"${f}" is required`);
  for (const [f, spec] of Object.entries(k.fields)) if (d[f] != null && f !== 'kind') checkValue(d[f], spec, f, out);
  return out;
}

/**
 * The action a click on a diagram element runs in a lecture: its "do", else a
 * station breaker it shows ("toggle:SWG.f1"), else the unit it stands for ("ref").
 * @param {object} el node, link, line, bar, vector or series
 * @param {{ breakers?: Set<string>|null, refs?: boolean }} o
 */
export function impliedAction(el, o = {}) {
  if (!el || typeof el !== 'object') return null;
  if (el.do != null) return el.do;
  if (typeof el.breaker === 'string' && (!o.breakers || o.breakers.has(el.breaker))) return `toggle:${el.breaker}`;
  if (o.refs && el.ref != null) return String(el.ref);
  return null;
}

/** Elements of a diagram that can be clicked or marked: [{ kind, id, label, el }]. */
export function elementsOf(d) {
  const k = getDiagram(d?.kind);
  if (!k) return [];
  try { return k.elements(d) || []; } catch { return []; }
}

/** The clicks of a diagram that run lecture actions: [{ where, label, action }]. */
export function diagramTriggers(d, o = {}) {
  const out = [];
  for (const e of elementsOf(d)) {
    const a = impliedAction(e.el, o);
    if (a == null) continue;
    out.push({ where: `${e.kind} ${e.id != null ? `"${e.id}"` : e.label ? `"${e.label}"` : ''}`.trim(), label: e.label || e.id || e.kind, action: a });
  }
  return out;
}

/** JSON Schema of a diagram (for the deck schema and the tools). */
export function diagramSchema() {
  const toJSON = (s) => {
    if (!s || typeof s !== 'object') return {};
    const o = {};
    if (s.description) o.description = s.description;
    const types = [].concat(s.type || 'any').filter((t) => t !== 'any').map((t) => (t === 'formula' ? ['string', 'number'] : t)).flat();
    if (types.length) o.type = types.length === 1 ? types[0] : types;
    if (s.enum) o.enum = s.enum;
    if (s.items) o.items = toJSON(s.items);
    if (s.properties) { o.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, toJSON(v)])); o.additionalProperties = false; }
    if (s.required?.length) o.required = s.required;
    return o;
  };
  return {
    description: 'A diagram from the diagram library (pgl_diagrams): "kind" picks it, the other fields are its numbers, labels and formulas.',
    anyOf: listDiagrams().map((k) => ({ ...toJSON({ type: 'object', properties: { ...k.fields, kind: { type: 'string', enum: [k.kind] } }, required: ['kind', ...k.required] }), description: `${k.name}: ${k.description}` })),
  };
}
