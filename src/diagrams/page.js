/**
 * Diagram page: a one-file HTML page of diagrams with text, no 3D (a handout,
 * a lecture companion, a worksheet). The agent writes the page as data:
 *
 *   { "title": "…", "intro": "…", "sections": [
 *       { "id": "pf", "title": "…", "text": "… [φ = 0](set:pf=0) …", "diagram": { "kind": "phasor", … } } ] }
 *
 * diagramPage() turns it into HTML (the diagram engine and the data inside the
 * file, nothing else); checkDiagramPage() reads a written page back and checks
 * it (F1–F3 on every diagram, links, figures, no other scripts). Links in the
 * text may only move a slider (set:<id>=<value>) or mark a part
 * (mark:<id>:<part>) of a diagram on the page: there is no 3D model here.
 */
import { DIAGRAM_KIT_JS } from './kit.js';
import { K, getDiagram } from './registry.js';
import { DIAGRAM_CSS } from './style.js';
import { checkDiagramList, pageDiagrams } from './check.js';
import { elementsOf } from './registry.js';
import './kinds/index.js';

export const DIAGRAM_PAGE_FORMAT = 'power-grid-library/diagram-page@1';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const LINK = /\[([^[\]\n]+)\]\(([^()\n]+)\)/g;

/** Text with [words](set:id=v) / [words](mark:id:part) links as HTML. */
function rich(text) {
  let out = '';
  let last = 0;
  const s = String(text ?? '');
  for (const m of s.matchAll(LINK)) {
    out += esc(s.slice(last, m.index));
    out += `<a class="pgl-link" href="#" role="button" data-pgl-do="${esc(m[2].trim())}">${esc(m[1])}</a>`;
    last = m.index + m[0].length;
  }
  return out + esc(s.slice(last));
}

/** Paragraphs: blank lines split them. */
const paras = (t) => String(t ?? '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${rich(p)}</p>`).join('');

/** JSON Schema of a diagram page (pgl_schema "diagram-page"). */
export const DIAGRAM_PAGE_SCHEMA = {
  type: 'object',
  description: 'A diagram page: a title, an introduction and sections, each with text and one diagram from the diagram library.',
  properties: {
    format: { const: DIAGRAM_PAGE_FORMAT },
    title: { type: 'string' },
    subtitle: { type: 'string' },
    author: { type: 'string' },
    date: { type: 'string' },
    lang: { type: 'string', description: 'Language tag of the text, e.g. "en" or "zh-CN".' },
    theme: { type: 'string', enum: ['dark', 'light'] },
    intro: { type: 'string', description: 'Text under the title (blank lines make paragraphs).' },
    sections: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Name of the section and its diagram, for links set:<id>=<value> and mark:<id>:<part>.' },
          title: { type: 'string' },
          text: { type: 'string', description: 'Text beside the diagram; [words](set:<id>=<value>) moves a slider, [words](mark:<id>:<part>) marks a part.' },
          diagram: { type: 'object', description: 'A diagram spec (pgl_diagrams).' },
          note: { type: 'string', description: 'A small note under the section.' },
        },
        required: ['title'],
        additionalProperties: false,
      },
    },
  },
  required: ['title', 'sections'],
  additionalProperties: false,
};

/** Browser side: mounts every figure with the engine and runs the links. Runs as text in the page. */
function diagramPageRuntime(K) {
  'use strict';
  const el = document.getElementById('pgl-diagram-data');
  if (!el) return;
  const data = JSON.parse(el.textContent);
  const figs = new Map();
  const all = [];
  for (const fig of document.querySelectorAll('figure.pgl-dg[data-i]')) {
    const s = data.sections[+fig.dataset.i];
    if (!s || !s.diagram) continue;
    const name = String(s.id ?? s.diagram.id ?? fig.dataset.i);
    const h = K.mount(fig, s.diagram, { key: (x) => (x && x.do != null ? String(x.do) : null) });
    figs.set(name, h);
    all.push(h);
  }
  // set:<id>=<value>, mark:<id>:<part>, mark:<id>; several joined with ";"
  const run = (a) => {
    for (const step of String(a).split(';').map((x) => x.trim()).filter(Boolean)) {
      const i = step.indexOf(':');
      const verb = step.slice(0, i).toLowerCase();
      const arg = step.slice(i + 1);
      if (verb === 'set') {
        const m = /^([^=]+)=(.*)$/.exec(arg);
        const h = m && figs.get(m[1].trim());
        if (h) h.set(Number(m[2]));
      } else if (verb === 'mark') {
        const j = arg.indexOf(':');
        const h = figs.get(j < 0 ? arg : arg.slice(0, j));
        if (h) h.mark(j < 0 ? null : arg.slice(j + 1) || null);
      }
    }
  };
  const state = () => JSON.stringify([...figs.entries()].map(([k, h]) => [k, h.state()]));
  document.addEventListener('click', (e) => {
    const t = e.target.closest && e.target.closest('[data-pgl-do]');
    if (!t) return;
    e.preventDefault();
    document.querySelectorAll('.pgl-link.is-on').forEach((x) => x.classList.remove('is-on'));
    if (t.classList.contains('pgl-link')) t.classList.add('is-on');
    run(t.getAttribute('data-pgl-do'));
  });
  document.addEventListener('keydown', (e) => {
    const t = (e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('svg [data-pgl-do]');
    if (t) { e.preventDefault(); t.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); }
  });
  // light / dark
  const root = document.documentElement;
  const q = new URLSearchParams(location.search).get('theme');
  if (q === 'light' || q === 'dark') root.dataset.theme = q;
  const b = document.querySelector('button.pgl-theme');
  if (b) {
    const label = () => { b.textContent = root.dataset.theme === 'light' ? 'Dark theme' : 'Light theme'; };
    b.addEventListener('click', () => { root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light'; label(); });
    label();
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => all.forEach((h) => h.redraw()));
  window.__pglDiagrams = { run, state, figures: figs };
  window.__pglDiagramOk = true;
}

export const DIAGRAM_PAGE_JS = `(${diagramPageRuntime.toString()})(${DIAGRAM_KIT_JS});`;

export const DIAGRAM_PAGE_CSS = `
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

/**
 * Builds a diagram page.
 * @param {object} page { title, subtitle, author, date, lang, theme, intro, sections: [{ id, title, text, diagram, note }] }
 * @param {object} [o] { version } shown in the footer
 * @returns {{ html: string, title: string, diagrams: number, sections: number }}
 */
export function diagramPage(page, o = {}) {
  if (!page || !Array.isArray(page.sections)) throw new Error('A diagram page needs "sections": [{ "title", "text", "diagram" }].');
  const p = { format: DIAGRAM_PAGE_FORMAT, ...page };
  const kick = [p.author, p.date].filter(Boolean).join(' · ');
  const secs = p.sections.map((s, i) => {
    const d = s.diagram && getDiagram(s.diagram.kind) ? s.diagram : null;
    const fig = d ? `<figure class="pgl-dg" data-i="${i}" data-dg="${esc(s.id ?? d.id ?? i)}">${K.figureHTML(d, { id: `pgl-sl-${i}` })}</figure>` : '';
    const wide = d && ['single-line', 'block', 'trend'].includes(d.kind) && String(s.text || '').length < 160;
    return `<section class="pgl-sec${wide ? ' pgl-wide' : ''}" id="${esc(s.id ?? `s${i + 1}`)}"><div class="pgl-txt"><h2>${esc(s.title)}</h2>${paras(s.text)}${s.note ? `<p class="pgl-note">${rich(s.note)}</p>` : ''}</div>${fig}</section>`;
  }).join('');
  const data = JSON.stringify(p).replace(/</g, '\\u003c');
  const search = [p.title, p.subtitle, ...(p.sections || []).map((s) => s.title)].filter(Boolean).join(' · ').slice(0, 300);
  const html = `<!DOCTYPE html><html lang="${esc(p.lang || 'en')}"${p.theme === 'light' ? ' data-theme="light"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(p.title)}</title><meta name="description" content="${esc(p.subtitle || p.title)}"><meta name="claude:search" content="${esc(search)}"><meta name="generator" content="power-grid-library ${esc(o.version || '')} diagram page"><style>${DIAGRAM_PAGE_CSS}</style></head><body>`
    + `<main class="pgl-wrap"><header class="pgl-head">${kick ? `<p class="pgl-kick">${esc(kick)}</p>` : ''}<h1>${esc(p.title)}</h1>${p.subtitle ? `<p class="pgl-sub">${esc(p.subtitle)}</p>` : ''}${p.intro ? `<div class="pgl-intro">${paras(p.intro)}</div>` : ''}<button class="pgl-theme" type="button">Light theme</button></header>${secs}`
    + `<footer class="pgl-foot">Diagrams from the diagram library of power-grid-library${o.version ? ` ${esc(o.version)}` : ''}. Drag a slider or click the underlined words; the numbers follow.</footer></main>`
    + `<script type="application/json" id="pgl-diagram-data">${data}</script><script id="pgl-diagram-runtime">${DIAGRAM_PAGE_JS}</script></body></html>`;
  return { html, title: p.title, diagrams: secs ? p.sections.filter((s) => s.diagram).length : 0, sections: p.sections.length };
}

/** The page data of a written diagram page, or { error }. */
export function readDiagramPage(html) {
  const m = /<script type="application\/json" id="pgl-diagram-data">([\s\S]*?)<\/script>/.exec(String(html));
  if (!m) return { error: 'No diagram page data (id="pgl-diagram-data") in the file.' };
  try { return { page: JSON.parse(m[1]), at: m.index }; } catch (e) { return { error: `The diagram page data is not valid JSON: ${e.message}` }; }
}

/**
 * Checks the links of a diagram page (the part of U2 that applies without a model).
 * @returns {string[]}
 */
export function checkPageLinks(page) {
  const out = [];
  const secs = Array.isArray(page?.sections) ? page.sections : [];
  const dg = new Map();
  secs.forEach((s, i) => { if (s && s.diagram) dg.set(String(s.id ?? s.diagram.id ?? i), s.diagram); });
  const texts = [['intro', page?.intro], ...secs.flatMap((s, i) => [[`Section ${i + 1}`, s?.text], [`Section ${i + 1} note`, s?.note]])];
  for (const [where, t] of texts) {
    for (const m of String(t ?? '').matchAll(LINK)) {
      for (const step of m[2].split(';').map((x) => x.trim()).filter(Boolean)) {
        const i = step.indexOf(':');
        const verb = i < 0 ? step : step.slice(0, i).toLowerCase();
        const arg = i < 0 ? '' : step.slice(i + 1);
        const W = `${where}, link "${m[1].slice(0, 40)}" → "${m[2]}"`;
        if (verb === 'set') {
          const mm = /^([^=]+)=(.*)$/.exec(arg);
          const d = mm && dg.get(mm[1].trim());
          if (!mm) { out.push(`${W}: write set:<diagram id>=<value>`); continue; }
          if (!d) { out.push(`${W}: no diagram "${mm[1].trim()}" on the page (ids: ${[...dg.keys()].join(', ') || 'none'})`); continue; }
          const sl = K.sliderOf(d);
          const v = Number(mm[2]);
          if (!sl) out.push(`${W}: the diagram "${mm[1].trim()}" has no slider`);
          else if (!Number.isFinite(v) || mm[2].trim() === '') out.push(`${W}: "${mm[2]}" is not a number`);
          else if (v < sl.min || v > sl.max) out.push(`${W}: ${v} is outside the slider (${sl.min} to ${sl.max})`);
        } else if (verb === 'mark') {
          const j = arg.indexOf(':');
          const name = j < 0 ? arg : arg.slice(0, j);
          const part = j < 0 ? '' : arg.slice(j + 1);
          const d = dg.get(name);
          if (!d) { out.push(`${W}: no diagram "${name}" on the page (ids: ${[...dg.keys()].join(', ') || 'none'})`); continue; }
          const ids = elementsOf(d).map((e) => e.id).filter((x) => x != null).map(String);
          if (part && !ids.includes(part)) out.push(`${W}: the diagram "${name}" has no part "${part}" (parts: ${ids.slice(0, 12).join(', ') || 'none'})`);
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

/**
 * Checks a written diagram page like a small test suite: the data, one figure
 * per diagram, only the engine and the data as scripts, no "NaN" in the text,
 * the diagrams (F1–F3, without a station) and the links.
 * @param {string} html
 * @returns {{ ok: boolean, diagrams: number, f1: string[], f2: string[], f3: string[], page: string[], links: string[], issues: string[] }}
 */
export function checkDiagramPage(html) {
  const r = readDiagramPage(html);
  const empty = { ok: false, diagrams: 0, f1: [], f2: [], f3: [], page: [], links: [] };
  if (r.error) return { ...empty, page: [r.error], issues: [r.error] };
  const p = r.page;
  const pageIssues = [];
  const secs = Array.isArray(p.sections) ? p.sections : [];
  if (!p.title) pageIssues.push('The page has no "title".');
  if (!secs.length) pageIssues.push('The page has no sections.');
  for (const k of Object.keys(p)) if (!DIAGRAM_PAGE_SCHEMA.properties[k]) pageIssues.push(`Unknown page field "${k}".`);
  secs.forEach((s, i) => {
    if (!s || typeof s !== 'object') { pageIssues.push(`Section ${i + 1} must be an object.`); return; }
    if (!s.title) pageIssues.push(`Section ${i + 1} has no "title".`);
    for (const k of Object.keys(s)) if (!DIAGRAM_PAGE_SCHEMA.properties.sections.items.properties[k]) pageIssues.push(`Section ${i + 1}: unknown field "${k}".`);
  });
  const ids = secs.map((s, i) => (s?.diagram ? String(s.id ?? s.diagram.id ?? i) : null)).filter((x) => x != null);
  const dup = ids.find((x, i) => ids.indexOf(x) !== i);
  if (dup) pageIssues.push(`Two diagrams are named "${dup}": give each section its own "id".`);
  const n = secs.filter((s) => s?.diagram && getDiagram(s.diagram.kind)).length;
  const figs = (html.match(/<figure class="pgl-dg" data-i=/g) || []).length;
  if (figs !== n) pageIssues.push(`${figs} figures but ${n} diagrams.`);
  const scripts = (html.match(/<script\b/gi) || []).length;
  if (scripts !== 2) pageIssues.push(`${scripts} scripts in the page (expected 2: the page data and the diagram engine).`);
  if (!html.includes(DIAGRAM_PAGE_JS)) pageIssues.push('The page script is not the diagram engine of this library version (build the page with pgl_diagram_page).');
  const visible = html.slice(0, r.at).replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
  if (/\bNaN\b|\bundefined\b/.test(visible.replace(/<[^>]+>/g, ' '))) pageIssues.push('The page text shows "NaN" or "undefined".');
  const d = checkDiagramList(pageDiagrams(p), { page: true });
  const links = checkPageLinks(p);
  const issues = [...pageIssues, ...d.f1, ...d.f2, ...links];
  return { ok: issues.length === 0, diagrams: n, kinds: d.kinds, f1: d.f1, f2: d.f2, f3: d.f3, page: pageIssues, links, issues };
}

/** A small example page (docs, tests, the demo). */
export const EXAMPLE_PAGE = Object.freeze({
  title: 'Reactive power in three pictures',
  subtitle: 'Phasors, the P-Q circle and the losses it costs',
  intro: 'Drag the sliders or click the underlined words: the diagrams and the numbers follow.',
  sections: [
    { id: 'pf', title: 'Current and voltage out of step', text: 'When the current lags the voltage by φ, part of the power swings back and forth: reactive power. [Mark the current](mark:pf:I), or bring it [in step](set:pf=0).', diagram: { kind: 'phasor', title: 'U and I at a power factor angle φ', x: { label: 'Angle φ', unit: '°', min: -60, max: 60, step: 1, value: -25, d: 0 }, vectors: [{ id: 'U', label: 'U', mag: 1, angle: 0, color: 'mv' }, { id: 'I', label: 'I', mag: 0.8, angle: 'x', color: 'dc' }], arcs: [{ from: 'U', to: 'I', label: 'φ' }], waves: true, readouts: [{ l: 'Power factor', f: 'cosd(x)', d: 3 }] } },
    { id: 'pq', title: 'What a 2.75 MVA inverter can give', text: 'P and Q share one limit S. At [full active power](set:pq=2.5) little Q is left; at [P = 0](set:pq=0) all of it.', diagram: { kind: 'pq', title: 'P-Q capability of one PCS', S: 2.75, Pmax: 2.5, x: { label: 'Active power P', unit: 'MW', min: -2.75, max: 2.75, step: 0.05, value: 2, d: 2 }, readouts: [{ l: 'Reactive power left', k: 'Qleft', d: 2, u: 'Mvar' }] } },
  ],
});
