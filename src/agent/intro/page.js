/**
 * Equipment intro pages: one self-contained HTML page per equipment type that explains
 * how its main parameters, and one key parameter of each sub-device, shape the power
 * grid, with an interactive diagram for each. No three.js and no network needed.
 */
import '../../equipment/index.js';
import { getEquipmentType, resolveParams, resolveParts } from '../../core/registry.js';
import { STORAGE_INTRO } from './storage.js';
import { GRID_INTRO } from './grid.js';
import { INTRO_JS, INTRO_CSS, THEME_JS } from './runtime.js';
import { VERSION } from '../../core/version.js';

export const INTRO = { ...STORAGE_INTRO, ...GRID_INTRO };
/** Types with an intro page, in station order: along the power path from the battery to the grid, then the helpers. */
export const INTRO_TYPES = ['battery-container', 'dc-combiner', 'pcs', 'mv-skid', 'transformer', 'switchgear', 'hv-bay', 'grid', 'svg', 'aux-transformer', 'grounding-transformer', 'protection-panels', 'dc-system', 'ems'].filter((t) => INTRO[t]).concat(Object.keys(INTRO).filter((t) => !['battery-container', 'dc-combiner', 'pcs', 'mv-skid', 'transformer', 'switchgear', 'hv-bay', 'grid', 'svg', 'aux-transformer', 'grounding-transformer', 'protection-panels', 'dc-system', 'ems'].includes(t)));

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const MATH = 'const {sqrt,log,log10,exp,pow,min,max,abs,PI,sin,cos,round,floor,ceil,tanh,hypot,sign}=Math;';

/** Evaluates a diagram formula the same way the page does (t = horizontal value, x = slider value). */
export function evalFormula(s, t, x) {
  if (typeof s === 'number') return s;
  return new Function('t', 'x', MATH + 'return (' + s + ');')(t, x);
}

/** Same model as the page: frequency after a loss of generation, storage answering after `delay` seconds. */
export function simNadir(d, delay) {
  const dt = 0.01;
  let f = 0;
  let pg = 0;
  let low = [0, d.f0];
  for (let t = 0; t <= d.tEnd + 1e-9; t += dt) {
    const pb = delay == null || t < delay ? 0 : d.Pb * Math.min(1, (t - delay) / d.ramp);
    if (d.f0 * (1 + f) < low[1]) low = [t, d.f0 * (1 + f)];
    const dP = t >= 0.5 ? d.dP : 0;
    pg += ((t >= 0.5 ? -f / d.R : 0) - pg) * (dt / d.Tg);
    f += ((-dP + pg + pb - d.D * f) / (2 * d.H)) * dt;
  }
  return low;
}

/**
 * Everything an intro page shows, as data: role, main parameters, sub-devices with their
 * key parameter and rating plate, and the list of diagrams.
 * @param {string} type equipment type id
 * @param {object} [params] parameters of that equipment (defaults for the rest)
 */
export function introData(type, params = {}) {
  const def = getEquipmentType(type);
  if (!def) throw new Error(`Unknown equipment type "${type}". Known: ${INTRO_TYPES.join(', ')}.`);
  if (!INTRO[type]) throw new Error(`No intro content for "${type}" yet.`);
  const p = resolveParams(def, params);
  const c = INTRO[type](p, def);
  const diagrams = [];
  const add = (e) => { fitRange(e.dg.x); if (e.dg.axis) fitRange(e.dg.axis); e.dgIndex = diagrams.length; diagrams.push(e.dg); return e; };
  const main = c.main.map(add);
  const parts = resolveParts(def, p).map((part) => {
    const e = c.parts[part.id];
    if (!e) throw new Error(`No intro content for the sub-device "${type}:${part.id}".`);
    let specs = [];
    try { specs = part.specs ? part.specs(p, 0) : []; } catch { specs = []; }
    return { id: part.id, name: part.name, count: part.copies.length, group: part.group, description: part.description, specs, ...add({ ...e }) };
  });
  let rated = [];
  try { rated = def.rated ? def.rated(p) : []; } catch { rated = []; }
  return { type, name: def.name, category: def.category, description: def.description, params: p, role: c.role, node: c.node, rated, main, parts, diagrams };
}

/**
 * Keeps a slider (or axis) usable for any parameters: max above min, a positive start on
 * a log scale, and the starting value inside the range (the range grows to take it in).
 */
function fitRange(s) {
  if (!s) return;
  const step = s.step || 0;
  const snap = (v, up) => (step ? (up ? Math.ceil(v / step - 1e-9) : Math.floor(v / step + 1e-9)) * step : v);
  if (s.log && !(s.min > 0)) s.min = (s.max > 0 ? s.max : 1) / 1000;
  if (!(s.max > s.min)) s.max = s.log ? s.min * 10 : s.min + (Math.abs(s.min) || 1);
  if (s.value == null) return;
  if (!Number.isFinite(s.value)) { s.value = s.log ? Math.sqrt(s.min * s.max) : (s.min + s.max) / 2; return; }
  if (s.value < s.min) s.min = s.log ? s.value / 1.5 : snap(Math.max(s.min >= 0 && s.value >= 0 ? 0 : -Infinity, s.value - (s.max - s.value) * 0.1), false);
  if (s.value > s.max) s.max = s.log ? s.value * 1.5 : snap(s.value + (s.value - s.min) * 0.15, true);
  if (s.log && !(s.min > 0)) s.min = s.value / 10;
  if (!(s.max > s.min)) s.max = s.min + (step || 1);
}

/* ---------- single-line diagram: where the equipment sits in a storage station ---------- */

const NODES = {
  battery: [70, 150, 'Battery', 'containers'],
  combiner: [190, 150, 'DC combiner', 'DC bus'],
  pcs: [310, 150, 'PCS', 'DC ⇄ AC'],
  transformer: [430, 150, 'Step-up', 'transformer'],
  switchgear: [555, 150, 'MV switchgear', 'busbar'],
  'main-tx': [680, 150, 'Main', 'transformer'],
  'hv-bay': [800, 150, 'HV bay', 'breaker'],
  grid: [925, 150, 'Grid', 'connection'],
  svg: [470, 262, 'SVG', 'reactive power'],
  aux: [590, 262, 'Auxiliary', 'transformer'],
  grounding: [710, 262, 'Grounding', 'transformer'],
  ems: [250, 40, 'EMS / SCADA', 'control'],
  protection: [680, 40, 'Protection', 'panels'],
  dc: [810, 40, 'Station DC', 'supply'],
};

/** Box of the single-line diagram → equipment type whose page it opens. */
const NODE_TYPE = { battery: 'battery-container', combiner: 'dc-combiner', pcs: 'pcs', transformer: 'transformer', switchgear: 'switchgear', 'main-tx': 'transformer', 'hv-bay': 'hv-bay', grid: 'grid', svg: 'svg', aux: 'aux-transformer', grounding: 'grounding-transformer', ems: 'ems', protection: 'protection-panels', dc: 'dc-system' };

/**
 * Single-line diagram of a storage station.
 * @param {string|string[]} on boxes to highlight
 * @param {{ links?: boolean }} [o] links: every box opens "<type>.html" (same folder)
 */
export function singleLineSVG(on, o = {}) {
  const hot = new Set([].concat(on || []));
  const W = 104;
  const H = 50;
  const c = (k) => NODES[k];
  const wire = (a, b, color, o = {}) => {
    const [x1, y1] = c(a);
    const [x2, y2] = c(b);
    const path = y1 === y2 ? `M${x1 + W / 2} ${y1}H${x2 - W / 2}` : o.down ? `M${x1} ${y1 + H / 2}V${(y1 + y2) / 2 + 10}H${x2}V${y2 - H / 2}` : `M${x1} ${y1 - H / 2}V${y2 + H / 2 + 22}H${x2}V${y2 + H / 2}`;
    return `<path d="${path}" class="wire" style="stroke:var(--${color})${o.dash ? ';stroke-dasharray:6 5;stroke-width:2' : ''}"/>`;
  };
  let s = '';
  s += wire('battery', 'combiner', 'dc') + wire('combiner', 'pcs', 'dc') + wire('pcs', 'transformer', 'lv') + wire('transformer', 'switchgear', 'mv') + wire('switchgear', 'main-tx', 'mv') + wire('main-tx', 'hv-bay', 'hv') + wire('hv-bay', 'grid', 'hv');
  s += wire('switchgear', 'svg', 'mv', { down: true }) + wire('switchgear', 'aux', 'mv', { down: true }) + wire('switchgear', 'grounding', 'mv', { down: true });
  s += `<path d="M${c('ems')[0]} ${c('ems')[1] + H / 2}V96H${c('battery')[0]}V${150 - H / 2}M${c('ems')[0]} 96H${c('pcs')[0]}V${150 - H / 2}M${c('ems')[0]} 96H${c('switchgear')[0] - 20}V${150 - H / 2}" class="wire" style="stroke:var(--data);stroke-dasharray:6 5;stroke-width:2"/>`;
  s += `<path d="M${c('protection')[0]} ${40 + H / 2}V96H${c('switchgear')[0] + 20}V${150 - H / 2}M${c('protection')[0]} 96H${c('hv-bay')[0]}V${150 - H / 2}M${c('dc')[0] - W / 2} 40H${c('protection')[0] + W / 2}" class="wire" style="stroke:var(--data);stroke-dasharray:6 5;stroke-width:2"/>`;
  for (const [k, [x, y, a, b]] of Object.entries(NODES)) {
    const g = `<g class="node${hot.has(k) ? ' on' : ''}"><rect x="${x - W / 2}" y="${y - H / 2}" width="${W}" height="${H}" rx="9"/><text x="${x}" y="${y - 3}" text-anchor="middle">${esc(a)}</text><text x="${x}" y="${y + 15}" text-anchor="middle" class="sub">${esc(b)}</text></g>`;
    const t = NODE_TYPE[k];
    s += o.links && t && INTRO[t] ? `<a href="${esc(t)}.html" aria-label="${esc(`${a} ${b}`)}">${g}</a>` : g;
  }
  const legend = [['dc', 'DC'], ['lv', 'AC up to 1 kV'], ['mv', 'AC 1–52 kV'], ['hv', 'AC above 52 kV'], ['data', 'control and data']];
  s += legend.map(([k, l], i) => `<g transform="translate(${30 + i * 150} 318)"><line x1="0" x2="26" y1="0" y2="0" class="wire" style="stroke:var(--${k})${k === 'data' ? ';stroke-dasharray:6 5' : ''}"/><text x="34" y="5" style="font-size:13px;fill:var(--mute)">${esc(l)}</text></g>`).join('');
  return `<svg viewBox="0 0 1000 336" role="img" aria-label="Single-line diagram of a storage station with this equipment highlighted">${s}</svg>`;
}

/* ---------- HTML ---------- */

function figureHTML(d, i) {
  const s = d.x;
  const v = s.log ? Math.round((1000 * Math.log(s.value / s.min)) / Math.log(s.max / s.min)) : s.value;
  const attrs = s.log ? `min="0" max="1000" step="1" value="${v}"` : `min="${s.min}" max="${s.max}" step="${s.step}" value="${s.value}"`;
  const fmtN = (x, dd) => (typeof x === 'string' ? x : Number.isFinite(x) ? x.toLocaleString('en-US', { minimumFractionDigits: dd, maximumFractionDigits: dd }) : '–');
  const nad = d.kind === 'nadir' ? (() => { const a = simNadir(d, null); const b = simNadir(d, 0.5 + s.value); return { nadirWith: b[1], nadirWithout: a[1], gain: (b[1] - a[1]) * 1000 }; })() : {};
  const ro = (d.readouts || []).map((r) => {
    let val;
    try { val = r.k ? nad[r.k] : evalFormula(r.f, 0, s.value); } catch { val = NaN; }
    const shown = typeof val === 'number' && Math.abs(val) === Infinity && r.inf ? esc(r.inf) : `${esc(fmtN(val, r.d ?? 1))}${r.u ? ' ' + esc(r.u) : ''}`;
    return `<div><b>${shown}</b><span>${esc(r.l)}</span></div>`;
  }).join('');
  const id = `sl-${i}`;
  return `<figure class="dg" data-i="${i}"><figcaption>${esc(d.title)}</figcaption><div class="plot"></div>`
    + `<label class="sl" for="${id}"><span>${esc(s.label)}</span><input id="${id}" type="range" ${attrs}><output>${esc(fmtN(s.value, s.d ?? 1))} ${esc(s.unit || '')}</output></label>`
    + (ro ? `<div class="ro">${ro}</div>` : '') + '</figure>';
}

function entryHTML(e, head) {
  return `<div>${head}<p class="val">${esc(e.value)}</p><p class="eff">${esc(e.effect)}</p><p class="rule"><b>Rule of thumb.</b> ${esc(e.rule)}</p>`;
}

const THEME_BTN = '<button type="button" class="theme">Light theme</button>';

function head(title, desc) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
    + `<title>${esc(title)}</title><meta name="claude:search" content="${esc(desc)}"><meta name="description" content="${esc(desc)}"><meta name="generator" content="power-grid-library ${VERSION}">`
    + `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>`
    + `<link href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600;700&family=Barlow+Condensed:wght@500;600&display=swap" rel="stylesheet">`
    + `<style>${INTRO_CSS}</style></head><body>`;
}

/**
 * Builds the intro page of one equipment type.
 * @param {string} type
 * @param {object} [params]
 * @param {{ image?: string, nav?: boolean, lectureHref?: string, indexHref?: string }} [opts]
 *   image: data: URI of a picture of the 3D model; nav: links to the other intro pages (same folder);
 *   lectureHref: link to the 3D lecture of this type.
 * @returns {{ html: string, title: string, diagrams: number, parts: number }}
 */
export function equipmentIntro(type, params = {}, opts = {}) {
  const D = introData(type, params);
  const title = `${D.name}: how its parameters shape the grid`;
  const desc = `An illustrated introduction to the ${D.name.toLowerCase()} of a battery energy storage station: what its main parameters and the key parameter of each sub-device do to the power grid, each with an interactive diagram and a slider. Dark engineering style with live charts, a single-line diagram and rating plates. Also called an equipment primer or explainer.`;
  const nav = opts.nav
    ? `<header class="top"><div class="wrap"><b>power-grid-library · equipment intros</b>${opts.indexHref ? `<a href="${esc(opts.indexHref)}">All equipment</a>` : ''}<select aria-label="Go to another equipment" onchange="location.href=this.value">${INTRO_TYPES.map((t) => getEquipmentType(t)).filter(Boolean).map((d) => `<option value="${esc(d.type)}.html"${d.type === type ? ' selected' : ''}>${esc(d.name)}</option>`).join('')}</select>${THEME_BTN}</div></header>`
    : THEME_BTN.replace('class="theme"', 'class="theme float"');
  const figs = D.rated.slice(0, 4).map(([k, v]) => `<div><b>${esc(v)}</b><span>${esc(k)}</span></div>`).join('');
  const pic = opts.image ? `<div class="pic"><img src="${esc(opts.image)}" alt="3D model of the ${esc(D.name.toLowerCase())}"></div>` : '';
  const main = D.main.map((e) => `<article class="card">${entryHTML(e, `<h3>${esc(e.param)}</h3>`)}</div>${figureHTML(e.dg, e.dgIndex)}</article>`).join('');
  const chips = D.parts.map((x) => `<a href="#part-${esc(x.id)}">${esc(x.name)}</a>`).join('');
  const parts = D.parts.map((x) => {
    const plate = x.specs.length ? `<table class="plate"><caption>RATING PLATE</caption><tbody>${x.specs.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</tbody></table>` : '';
    const h = `<h3>${esc(x.name)}${x.count > 1 ? `<span class="cnt">× ${x.count}</span>` : ''}</h3><p class="desc">${esc(x.description)}</p><h4>${esc(x.param)}</h4>`;
    return `<article class="card part" id="part-${esc(x.id)}">${entryHTML(x, h)}${plate}</div>${figureHTML(x.dg, x.dgIndex)}</article>`;
  }).join('');
  const used = Object.entries(D.params).filter(([, v]) => ['number', 'string', 'boolean'].includes(typeof v)).map(([k, v]) => `${k} = ${v}`).join(' · ');
  const data = JSON.stringify({ type, diagrams: D.diagrams }).replace(/</g, '\\u003c');
  const html = head(title, desc) + nav
    + `<main><div class="wrap"><section class="hero" style="border-top:0${pic ? '' : ';grid-template-columns:minmax(0,1fr)'}"><div><p class="kick">${esc(cap(D.category))} · equipment intro</p><h1>${esc(D.name)}</h1><p class="lede">${esc(D.role)}</p><div class="figs">${figs}</div>${opts.lectureHref ? `<a class="btn" href="${esc(opts.lectureHref)}">Open the 3D lecture</a>` : ''}</div>${pic}</section>`
    + `<section><h2>Where it sits in the station</h2><p>${esc(D.description)}</p><div class="sl-wrap">${singleLineSVG(D.node, { links: !!opts.nav })}</div>${opts.nav ? '<p class="hint">Click a box to open the page of that equipment.</p>' : ''}</section>`
    + `<section><h2>Main parameters and what they do to the grid</h2><p>Move the sliders: the diagrams and the numbers follow. Numbers come from this unit's parameters; values marked “model” are simplified teaching models.</p><div class="cards">${main}</div></section>`
    + `<section><h2>Sub-devices and their key parameter</h2><p>${D.parts.length} sub-devices. Each has one parameter that matters most for the grid, with its rating plate.</p><nav class="parts" aria-label="Sub-devices">${chips}</nav>${parts}</section>`
    + `<section class="foot"><p>Made with power-grid-library ${esc(VERSION)} from these parameters: <code>${esc(used)}</code>. The diagrams use textbook formulas and typical values to show trends; they are not a design calculation.</p></section></div></main>`
    + `<script type="application/json" id="pgl-intro-data">${data}</script><script>${INTRO_JS}${THEME_JS}</script></body></html>`;
  return { html, title, diagrams: D.diagrams.length, parts: D.parts.length };
}

/**
 * The index page of a set of intro pages (links to "<type>.html" in the same folder).
 * @param {{ images?: Record<string,string> }} [opts] images: data: URI (or URL) per type for the cards
 */
export function introIndex(opts = {}) {
  const list = INTRO_TYPES.map((t) => getEquipmentType(t)).filter(Boolean);
  const title = 'Grid equipment: how each parameter shapes the power grid';
  const desc = 'An index of illustrated introductions to the equipment of a battery energy storage station, from battery containers and PCS to transformers, switchgear, protection and the grid connection. Each card opens a page with interactive diagrams of the main parameters and sub-devices. Dark engineering style.';
  const cards = list.map((def) => {
    const D = introData(def.type);
    const img = opts.images?.[def.type] ? `<img src="${esc(opts.images[def.type])}" alt="" loading="lazy">` : '';
    const sent = D.role.split(/(?<=\.) /);
    const blurb = sent[0].length < 60 && sent[1] ? `${sent[0]} ${sent[1]}` : sent[0];
    return `<a href="${esc(def.type)}.html">${img}<div><b>${esc(def.name)}</b><span>${esc(blurb)}</span></div></a>`;
  }).join('');
  return head(title, desc)
    + `<header class="top"><div class="wrap"><b>power-grid-library · equipment intros</b><span style="margin-left:auto"></span>${THEME_BTN}</div></header>`
    + `<main><div class="wrap"><section class="hero" style="border-top:0;grid-template-columns:minmax(0,1fr)"><div><p class="kick">Battery energy storage station · electrical side</p><h1>How each piece of equipment shapes the grid</h1><p class="lede">${list.length} pieces of equipment of a battery storage station. Each page explains the main parameters and the key parameter of every sub-device, with diagrams you can move.</p></div></section>`
    + `<section><h2>The station on one line</h2><p>Click a box to open its page. Orange boxes have a page; the colours of the lines show the voltage level.</p><div class="sl-wrap">${singleLineSVG(list.map((d) => INTRO[d.type](resolveParams(d, {}), d).node).flat(), { links: true })}</div></section>`
    + `<section><h2>All equipment</h2><p>In the order of the power path, from the battery to the grid, then the equipment that supports it.</p>`
    + `<div class="idx">${cards}</div></section><section class="foot"><p>Made with power-grid-library ${esc(VERSION)}.</p></section></div></main><script>${THEME_JS}</script></body></html>`;
}

function cap(s) {
  return String(s || '').replace(/^./, (c) => c.toUpperCase());
}

/**
 * Checks a written intro page like a small test: the data is there, every formula gives a
 * number across the slider range, no "NaN" reaches the page, one diagram per figure.
 * @param {string} html
 * @returns {{ ok: boolean, diagrams: number, issues: string[] }}
 */
export function checkIntro(html) {
  const issues = [];
  const m = /<script type="application\/json" id="pgl-intro-data">([\s\S]*?)<\/script>/.exec(html);
  if (!m) return { ok: false, diagrams: 0, issues: ['No intro data in the page.'] };
  let data;
  try { data = JSON.parse(m[1]); } catch (e) { return { ok: false, diagrams: 0, issues: [`The intro data is not valid JSON: ${e.message}`] }; }
  const figs = (html.match(/<figure class="dg"/g) || []).length;
  if (figs !== data.diagrams.length) issues.push(`${figs} figures but ${data.diagrams.length} diagrams.`);
  const visible = html.slice(0, m.index).replace(/<script[\s\S]*?<\/script>/g, '');
  if (/\bNaN\b|\bundefined\b/.test(visible.replace(/<[^>]+>/g, ' '))) issues.push('The page text shows "NaN" or "undefined".');
  const num = (v) => typeof v === 'number' && !Number.isNaN(v);
  data.diagrams.forEach((d, i) => {
    const where = `diagram ${i + 1} (${d.title})`;
    const s = d.x;
    if (!s || !(s.max > s.min) || !(s.value >= s.min && s.value <= s.max)) { issues.push(`${where}: the slider range or value is wrong.`); return; }
    const xs = [s.min, s.value, s.max, s.log ? Math.sqrt(s.min * s.max) : (s.min + s.max) / 2];
    const ax = d.axis || s;
    const ts = Array.from({ length: 41 }, (_, k) => (ax.log ? ax.min * (ax.max / ax.min) ** (k / 40) : ax.min + ((ax.max - ax.min) * k) / 40));
    const run = (f, t, x, what) => {
      try { return evalFormula(f, t, x); } catch (e) { issues.push(`${where}: ${what} does not run (${e.message}).`); return NaN; }
    };
    for (const l of d.lines || []) {
      const ok = ts.filter((t) => Number.isFinite(run(l.f, t, s.value, `line "${l.label || ''}"`))).length;
      if (ok < 2) issues.push(`${where}: line "${l.label || l.f}" has no points at the default slider value.`);
    }
    for (const r of d.readouts || []) {
      if (r.k) continue;
      for (const x of xs) {
        const v = run(r.f, 0, x, `readout "${r.l}"`);
        if (!(typeof v === 'string' || num(v))) { issues.push(`${where}: readout "${r.l}" is not a number at ${x}.`); break; }
      }
      const v0 = run(r.f, 0, s.value, `readout "${r.l}"`);
      if (!(typeof v0 === 'string' || Number.isFinite(v0) || (r.inf && Math.abs(v0) === Infinity))) issues.push(`${where}: readout "${r.l}" has no value at the default slider value.`);
    }
    for (const it of d.items || []) for (const x of xs) if (!num(run(it.f, 0, x, `bar "${it.label}"`))) { issues.push(`${where}: bar "${it.label}" is not a number at ${x}.`); break; }
    for (const l of [...(d.limits || []), ...(d.vmarks || [])]) for (const x of xs) if (!num(run(l.v, 0, x, `mark "${l.label}"`))) { issues.push(`${where}: mark "${l.label}" is not a number at ${x}.`); break; }
    if (d.kind === 'nadir') {
      const a = simNadir(d, null)[1];
      const b = simNadir(d, 0.5 + s.value)[1];
      if (!(a < d.f0 && b < d.f0 && b >= a)) issues.push(`${where}: the frequency model gives ${a} / ${b} Hz.`);
    }
  });
  return { ok: issues.length === 0, diagrams: data.diagrams.length, issues };
}
