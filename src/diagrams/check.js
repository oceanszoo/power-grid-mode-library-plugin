/**
 * Checks of the diagram library, like a test suite:
 *   F1  every diagram is a kind of the library: known fields of the right type,
 *       required fields, formulas only of the formula language
 *   F2  every diagram works: slider ranges, formulas give numbers across the
 *       slider range, links and arrows point at nodes that exist, references to
 *       the station (units, breakers, live values) exist, and the engine draws it
 *       at two widths without NaN
 *   F3  readable (warnings): a title, at most 6 lines / series / 12 bars,
 *       short labels, graphs that stay legible at the width of a slide
 * Runs in Node (no browser); the browser part is R3 in render-check.mjs.
 */
import { K, getDiagram, checkDiagramFields, elementsOf } from './registry.js';
import { resolveStationDiagram, stationBreakers } from './station.js';
import { resolveUse, checkUseFields } from './library.js';
import { StationModel } from '../core/model.js';
import './kinds/index.js';

const FAKE_LIVE = { P: 4, Q: 1, S: 4.12, pf: 0.97, soc: 55, energy: 11, frequency: 49.98, target: 4, losses: 120, load: 40, hour: 12, time: 0, breakers: {} };
const fakeHist = () => Array.from({ length: 30 }, (_, i) => ({ t: i, v: { ...FAKE_LIVE, P: 2 + Math.sin(i / 4), frequency: 50 - 0.01 * Math.cos(i / 5) } }));

const toModel = (s) => (!s ? null : s instanceof StationModel ? s : new StationModel(s));
const isNum = (v) => typeof v === 'number' && !Number.isNaN(v);

/** Values of the slider to test: ends, start and middle. */
function testValues(s) {
  if (!s) return [0];
  const v = [s.min, s.value, s.max, s.log ? Math.sqrt(s.min * s.max) : (s.min + s.max) / 2];
  return [...new Set(s.index ? v.map(Math.round) : v)];
}

/**
 * Checks one diagram.
 * @param {object} d diagram spec
 * @param {{ station?: object|null, page?: boolean }} [ctx] station: StationModel or layout of the lecture
 * @returns {{ f1: string[], f2: string[], f3: string[], spec: object }} spec: with the station filled in
 */
export function checkDiagram(d, ctx = {}) {
  const res = { f1: [], f2: [], f3: [], spec: d };
  // a ready-made diagram: its own fields (F1), then filled in (F2 when it cannot be), then checked as its kind
  if (d && typeof d === 'object' && !Array.isArray(d) && d.use != null) {
    res.f1 = checkUseFields(d);
    if (res.f1.length) return res;
    try { d = resolveUse(JSON.parse(JSON.stringify(d)), ctx.station ? toModel(ctx.station) : null); } catch (e) { res.f2.push(e.message); return res; }
    res.spec = d;
  }
  res.f1 = checkDiagramFields(d);
  const kind = getDiagram(d?.kind);
  if (!kind || res.f1.length) return res;
  const station = toModel(ctx.station);
  const c = { ...ctx, station };
  let spec;
  try { spec = resolveStationDiagram(JSON.parse(JSON.stringify(d)), station); } catch (e) { res.f2.push(`the station part could not be filled in: ${e.message}`); return res; }
  res.spec = spec;
  const f2 = res.f2;
  const f3 = res.f3;
  f2.push(...(kind.check(spec, c, d) || []));
  // the slider
  const s = K.sliderOf(spec);
  if (spec.x && typeof spec.x === 'object' && spec.kind !== 'chart') {
    const x = spec.x;
    if (!(x.max > x.min)) f2.push(`slider: "max" (${x.max}) must be above "min" (${x.min})`);
    else if (!(x.value >= x.min && x.value <= x.max)) f2.push(`slider: "value" ${x.value} is outside ${x.min} … ${x.max}`);
    if (x.log && !(x.min > 0)) f2.push('slider: a logarithmic slider needs "min" above 0');
    if (x.step != null && !(x.step > 0 && x.step <= x.max - x.min)) f2.push(`slider: "step" ${x.step} must be above 0 and within the range`);
  }
  for (const k of ['axis', 'y']) {
    const a = spec[k];
    if (spec.kind !== 'curve' || !a || typeof a !== 'object') continue;
    if (a.min != null && a.max != null && !(a.max > a.min)) f2.push(`${k}: "max" must be above "min"`);
    if (a.log && a.min != null && !(a.min > 0)) f2.push(`${k}: a logarithmic axis needs "min" above 0`);
  }
  if (spec.follow || spec.drive) {
    if (!station) f2.push(`"${spec.follow ? 'follow' : 'drive'}" uses the live station: it needs a lecture with a station`);
    if (!s) f2.push(`"${spec.follow ? 'follow' : 'drive'}" needs a slider "x"`);
    if (spec.follow && spec.drive) f2.push('a slider either follows the station ("follow") or drives it ("drive"), not both');
    if (spec.drive && s && !(s.min >= 0 && s.max <= 100)) f2.push(`"drive": "${spec.drive}" sets a percentage: the slider must run within 0 … 100`);
  }
  for (const r of spec.readouts || []) if (r.live && !station) f2.push(`readout "${r.l}": "live" needs a lecture with a station`);
  for (const r of spec.readouts || []) if (!r.f && !r.k && !r.live) f2.push(`readout "${r.l}": needs "f" (a formula), "k" or "live"`);
  // formulas across the slider range
  const xs = testValues(s);
  const run = (f, t, x, what, ser) => {
    try { return K.compile(f)(t, x, ser); } catch (e) { f2.push(`${what}: ${e.message}`); return NaN; }
  };
  if (spec.kind === 'curve') {
    const ax = spec.axis || spec.x;
    if (ax && ax.max > ax.min) {
      const ts = Array.from({ length: 41 }, (_, k) => (ax.log ? ax.min * (ax.max / ax.min) ** (k / 40) : ax.min + ((ax.max - ax.min) * k) / 40));
      for (const l of spec.lines || []) {
        const x0 = s ? s.value : 0;
        const ok = ts.filter((t) => Number.isFinite(run(l.f, t, x0, `line "${l.label || l.id || l.f}"`))).length;
        if (ok < 2) f2.push(`line "${l.label || l.id || l.f}" has no points at the starting slider value`);
      }
      for (const m of spec.vmarks || []) for (const x of xs) if (!isNum(run(m.v, 0, x, `mark "${m.label}"`))) { f2.push(`mark "${m.label}" is not a number at x = ${x}`); break; }
    }
  }
  if (spec.kind === 'bars') {
    for (const it of spec.items || []) for (const x of xs) if (!isNum(run(it.f, 0, x, `bar "${it.label}"`))) { f2.push(`bar "${it.label}" is not a number at x = ${x}`); break; }
    for (const l of spec.limits || []) for (const x of xs) if (!isNum(run(l.v, 0, x, `limit "${l.label}"`))) { f2.push(`limit "${l.label}" is not a number at x = ${x}`); break; }
  }
  if (spec.kind === 'phasor') {
    for (const v of spec.vectors || []) for (const x of xs) {
      const m = run(v.mag, 0, x, `arrow "${v.label || v.id}" length`);
      const a = run(v.angle ?? 0, 0, x, `arrow "${v.label || v.id}" angle`);
      if (!Number.isFinite(m) || !Number.isFinite(a)) { f2.push(`arrow "${v.label || v.id}" has no length or angle at x = ${x}`); break; }
    }
  }
  const ser = spec.kind === 'chart' ? Object.fromEntries((spec.series || []).filter((q) => q.id != null).map((q) => [q.id, q.values || []])) : null;
  for (const r of spec.readouts || []) {
    if (!r.f || r.k || r.live) continue;
    for (const x of xs) {
      const v = run(r.f, 0, x, `readout "${r.l}"`, ser);
      if (!(typeof v === 'string' || isNum(v) || typeof v === 'boolean')) { f2.push(`readout "${r.l}" is not a number at x = ${x} (got ${v})`); break; }
    }
    const v0 = run(r.f, 0, s ? s.value : 0, `readout "${r.l}"`, ser);
    if (!(typeof v0 === 'string' || typeof v0 === 'boolean' || Number.isFinite(v0) || (r.inf && Math.abs(v0) === Infinity))) f2.push(`readout "${r.l}" has no value at the starting slider value`);
  }
  // ids of the elements a "mark" can name
  const ids = elementsOf(spec).map((e) => e.id).filter((x) => x != null).map(String);
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i && !['node', 'link'].includes(elementsOf(spec).find((e) => String(e.id) === x)?.kind));
  if (dup.length) f2.push(`two elements have the id "${dup[0]}"`);
  // the engine draws it (two widths, every test value of the slider)
  if (!f2.length) {
    const breakers = station ? stationBreakers(station) : null;
    const live = station ? { ...FAKE_LIVE, breakers: Object.fromEntries([...(breakers || [])].map((b) => [b, true])) } : null;
    const env = { key: (el) => (el && (el.do != null || el.ref != null || typeof el.breaker === 'string') ? 'k' : null) };
    let vals = null;
    outer: for (const W of [360, 900]) {
      for (const x of xs) {
        let r;
        try { r = K.render(spec, { x, live, hist: station ? fakeHist() : [] }, W, env); } catch (e) { f2.push(`the engine cannot draw it: ${e.message}`); break outer; }
        if (!vals) vals = r.vals || {};
        if (/NaN|undefined|Infinity/.test(r.svg)) { f2.push(`the drawing at ${W} px wide${s ? ` and x = ${x}` : ''} has numbers that are not numbers (NaN): check the formulas and ranges`); break outer; }
        if (!(r.h > 20)) { f2.push(`the drawing at ${W} px wide is empty`); break outer; }
      }
    }
    // readouts that show a value the drawing computes ("k")
    if (vals) for (const r of spec.readouts || []) if (r.k && !(r.k in vals)) f2.push(`readout "${r.l}": "k": "${r.k}" is not a value of a ${spec.kind} diagram (${Object.keys(vals).join(', ') || 'it has none: use "f"'})`);
    // readable
    if (!spec.title) f3.push('no "title"');
    else if (spec.title.length > 90) f3.push(`title is ${spec.title.length} characters (keep it under 90)`);
    for (const e of elementsOf(spec)) if (e.label && String(e.label).length > 40) f3.push(`${e.kind} label "${String(e.label).slice(0, 30)}…" is ${String(e.label).length} characters (keep labels under 40)`);
    if (['single-line', 'block'].includes(spec.kind)) {
      try {
        const r = K.render(spec, { live }, 720, env);
        if (r.scale < 0.62) f3.push(`the ${spec.kind} diagram is wide: at 720 px its text shrinks to ${Math.round(13 * r.scale)} px (fold units, "direction": "right", or split it)`);
      } catch { /* reported above */ }
      if (spec.kind === 'single-line' && (spec.nodes || []).length > 30) f3.push(`${spec.nodes.length} nodes (more than 30 are hard to read)`);
    }
    if (spec.kind === 'curve' && spec.y && !spec.y.unit && !/\(|%/.test(spec.y.label || '')) f3.push('the vertical axis has no unit');
  }
  res.f2 = [...new Set(f2)];
  res.f3 = [...new Set(f3)];
  return res;
}

/** Every diagram of a deck: [{ where, slide, block, id, spec }]. */
export function deckDiagrams(deck) {
  const out = [];
  (deck?.slides || []).forEach((s, i) => {
    (Array.isArray(s.blocks) ? s.blocks : []).forEach((b, k) => {
      if (b && b.type === 'diagram') out.push({ where: `Slide ${i + 1}, block ${k + 1} (diagram${b.id || b.diagram?.id ? ` "${b.id || b.diagram.id}"` : ''})`, slide: i, block: k, id: b.id ?? b.diagram?.id ?? null, spec: b.diagram });
    });
  });
  return out;
}

/** Every diagram of a diagram page: [{ where, section, id, spec }]. */
export function pageDiagrams(page) {
  return (page?.sections || []).map((s, i) => (s && s.diagram ? { where: `Section ${i + 1}${s.title ? ` "${String(s.title).slice(0, 30)}"` : ''}`, section: i, id: s.id ?? s.diagram.id ?? null, spec: s.diagram } : null)).filter(Boolean);
}

/**
 * F1, F2, F3 over a list of diagrams (from deckDiagrams or pageDiagrams).
 * @returns {{ f1: string[], f2: string[], f3: string[], count: number, kinds: Record<string, number> }}
 */
export function checkDiagramList(list, ctx = {}) {
  const out = { f1: [], f2: [], f3: [], count: list.length, kinds: {} };
  const station = toModel(ctx.station);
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

/** F1–F3 of a deck's diagram blocks against its station. */
export function checkDeckDiagrams(deck, layout) {
  return checkDiagramList(deckDiagrams(deck), { station: layout || null });
}

/** Resolved diagram (station filled in) of a block, or null. */
export function diagramOfBlock(b, station) {
  if (!b || b.type !== 'diagram' || !b.diagram) return null;
  try { return resolveStationDiagram(b.diagram, toModel(station)); } catch { return b.diagram; }
}
