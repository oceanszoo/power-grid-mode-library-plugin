/**
 * Self-check of a built lecture, run right after the HTML is written.
 *
 * It works like a test suite and prints pass / fail per rule:
 *   Library     every piece of equipment comes from the library, the HTML has
 *               only the library runtime and the lecture data
 *   Connections the connection rules (port kinds, voltages, one cable per port,
 *               no dangling ports …)
 *   Power path  battery → PCS → transformer → switchgear → grid, breakers,
 *               voltage steps, no islands
 *   Control     EMS links, MV grounding
 *   Simulation  the station runs and delivers its power
 *   Lecture     slides point at real equipment, are readable, and render in a
 *               headless browser (when one is available)
 *   Components  every page unit comes from the component library (U1); every
 *               link, button, step and model-click trigger runs known actions
 *               on things that exist (U2); in the browser each one is clicked
 *               and must change the page without errors (R2)
 *   Diagrams    every diagram comes from the diagram library (F1), works over
 *               its whole slider and points at things that exist (F2), is
 *               readable (F3); a diagram page also has the right structure and
 *               links (F4); in the browser each one is drawn and follows its
 *               slider (R3)
 *
 * After the report the agent must stop and ask the user before any next step
 * (ASK_USER). Node only (reads files, may start a browser in a child process).
 *
 *   import { selfCheck } from 'power-grid-library/agent';
 *   const r = selfCheck({ file: 'lecture.html' });
 *   console.log(r.report);
 */
import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import '../equipment/index.js';
import { StationModel } from '../core/model.js';
import { runStationRules, RULE_GROUPS } from '../core/rules.js';
import { checkLayout } from './check.js';
import { checkDeck } from './deck.js';
import { scriptCode, deckShell } from './shell.js';
import { checkComponents, checkInteractions, interactionCounts, plainText } from '../ui/index.js';
import { checkDeckDiagrams, deckDiagrams, checkDiagramPage, readDiagramPage } from '../diagrams/index.js';

const HERE = dirname(fileURLToPath(import.meta.url));
export const RUNTIME_FILE = resolve(HERE, '../../dist/power-grid-deck.min.js');
const RENDER_SCRIPT = resolve(HERE, 'render-check.mjs');

/** What the agent must do after the self-check. */
export const ASK_USER =
  'STOP HERE. Show the user this self-check report (what passed, what failed, the warnings), then ask which next step they want, ' +
  'for example: open the lecture, fix a failed check, change the station, edit or translate slides, or publish. ' +
  'Wait for the user\'s answer. Do not edit, rebuild, export, upload or publish anything before the user gives permission.';
const ASK_USER_FAILED =
  'STOP HERE. Some checks FAILED. Show the user the failed checks and what they mean, and ask whether you may fix them (or what else to do). ' +
  'Do not change or rebuild anything before the user gives permission.';

const GROUPS = { ...RULE_GROUPS, simulation: 'Simulation', lecture: 'Lecture', ui: 'Page components and their links to the model', diagrams: 'Diagrams (diagram library)' };

/** Titles of the diagram rules (reference/rules.md). */
export const DIAGRAM_RULES = Object.freeze([
  { id: 'F1', title: 'Every diagram is a kind of the diagram library with known fields, and its formulas use only the formula language' },
  { id: 'F2', title: 'Every diagram works: slider ranges, formulas give numbers over the whole slider, units, breakers and readouts exist, it draws at 360 and 900 px without NaN' },
  { id: 'F3', title: 'Diagrams are readable: a title, short labels, text that is not shrunk too small (warnings only)' },
  { id: 'F4', title: 'A diagram page has its data, one figure per diagram, only the engine and the data as scripts, and links that move sliders or mark parts of diagrams that exist' },
  { id: 'R3', title: 'In a browser every diagram is drawn, shows no NaN and follows its slider (lectures and diagram pages)' },
]);
const FT = Object.fromEntries(DIAGRAM_RULES.map((r) => [r.id, r.title]));

/** F1, F2, F3 from a diagram check result. */
function diagramTests(r, what = 'diagrams') {
  const kinds = Object.entries(r.kinds || {}).map(([k, n]) => `${n} ${k}`).join(', ');
  const t = (id, list, bad, okText) => {
    const x = { id, group: 'diagrams', title: FT[id], status: 'pass', details: [] };
    if (list.length) { x.status = bad; x.details.push(...list.slice(0, 10)); if (list.length > 10) x.details.push(`… and ${list.length - 10} more`); }
    else x.details.push(okText);
    return x;
  };
  return [
    t('F1', r.f1, 'fail', `${r.count} ${what}${kinds ? ` (${kinds})` : ''}, all from the library`),
    t('F2', r.f2, 'fail', `${r.count} ${what} drawn at 360 and 900 px over their whole slider: all numbers`),
    t('F3', r.f3, 'warn', 'Titles and labels are short; text keeps its size'),
  ];
}
const MARK = { pass: '✓', fail: '✗', warn: '!', skip: '-' };

/** Reads the lecture data and the scripts out of an exported lecture HTML. */
export function readLectureHTML(html) {
  const out = { data: null, scripts: [], runtime: null, extras: [] };
  const m = /<script type="application\/json" id="pgl-data">([\s\S]*?)<\/script>/.exec(html);
  if (m) {
    try { out.data = JSON.parse(m[1]); } catch (e) { out.dataError = e.message; }
  } else out.dataError = 'No <script id="pgl-data"> element: this is not a power-grid-library lecture.';
  for (const s of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = s[1];
    const id = /\bid="([^"]*)"/.exec(attrs)?.[1] || '';
    const src = /\bsrc="([^"]*)"/.exec(attrs)?.[1] || '';
    out.scripts.push({ id, src, length: s[2].length });
    if (id === 'pgl-runtime') out.runtime = src ? { src } : { code: s[2] };
  }
  const count = (h, tag) => (h.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').match(new RegExp(`<${tag}\\b`, 'gi')) || []).length;
  const shell = deckShell({ data: null, runtime: ' ' });
  for (const tag of ['iframe', 'object', 'embed', 'canvas', 'svg', 'img', 'link', 'style']) {
    const n = count(html, tag) - count(shell, tag);
    if (n > 0) out.extras.push(`${n} <${tag}> element${n > 1 ? 's' : ''}`);
  }
  return out;
}

function htmlTest(file, parsed) {
  const t = { id: 'L5', group: 'library', title: 'The HTML has only the library runtime and the lecture data (no other code, no hand-made 3D)', status: 'pass', details: [] };
  const fail = (d) => { t.status = 'fail'; t.details.push(d); };
  const warn = (d) => { if (t.status === 'pass') t.status = 'warn'; t.details.push(d); };
  const others = parsed.scripts.filter((s) => s.id !== 'pgl-runtime' && s.id !== 'pgl-data');
  if (others.length) fail(`${others.length} other script${others.length > 1 ? 's' : ''} in the page (${others.map((s) => s.src || s.id || `inline, ${s.length} characters`).join(', ')}): only the library runtime may draw the station`);
  if (parsed.extras.length) fail(`Elements that the library does not write: ${parsed.extras.join(', ')}`);
  const rt = parsed.runtime;
  if (!rt) fail('No library runtime (<script id="pgl-runtime">).');
  else if (rt.src) {
    if (!/power-grid-deck(\.min)?\.js(\?.*)?$/.test(rt.src)) fail(`The runtime is loaded from "${rt.src}", which is not the library runtime file power-grid-deck.min.js.`);
    else if (/^https?:\/\//.test(rt.src)) t.details.push(`Library runtime from ${rt.src} (needs internet)`);
    else if (file) {
      const p = resolve(dirname(file), rt.src.split('?')[0]);
      if (!existsSync(p)) fail(`The runtime file ${rt.src} is missing next to the lecture (looked for ${p}).`);
      else t.details.push(`Library runtime from ${rt.src}`);
    }
  } else {
    const banner = /^\s*\/\*! power-grid-library ([\w.-]+)/.exec(rt.code);
    let same = false;
    if (existsSync(RUNTIME_FILE)) same = scriptCode(readFileSync(RUNTIME_FILE, 'utf8')) === rt.code;
    if (same) t.details.push(`Library runtime ${banner?.[1] || ''} inside the file (identical to this library build), works offline`);
    else if (banner) warn(`Library runtime ${banner[1]} inside the file, but it is not identical to this build (${existsSync(RUNTIME_FILE) ? 'other version' : 'dist/ not built'}). Re-export to update it.`);
    else fail('The runtime inside the file is not the power-grid-library runtime (no library banner).');
  }
  return t;
}

function deckTests(deck, layout, isFile) {
  const d1 = { id: 'D1', group: 'lecture', title: 'Every slide points at equipment, sub-devices, breakers and events that exist', status: 'pass', details: [] };
  const d2 = { id: 'D2', group: 'lecture', title: 'Slides are readable: a title, at most 6 bullets, short titles and bullets', status: 'pass', details: [] };
  if (!deck) {
    // a lecture file needs slides; a layout checked alone does not
    d1.status = isFile ? 'fail' : 'skip'; d1.details.push(isFile ? 'No deck in the file.' : 'No deck given (only the station was checked).');
    d2.status = 'skip';
    return [d1, d2];
  }
  const issues = checkDeck(deck, layout, { interactions: false });
  if (issues.length) { d1.status = 'fail'; d1.details.push(...issues.slice(0, 10)); if (issues.length > 10) d1.details.push(`… and ${issues.length - 10} more`); }
  else d1.details.push(`${deck.slides.length} slides checked`);
  (deck.slides || []).forEach((s, i) => {
    const n = `Slide ${i + 1}`;
    if (!s.title || !String(s.title).trim()) { d2.status = 'fail'; d2.details.push(`${n} has no title`); return; }
    const w = (msg) => { if (d2.status === 'pass') d2.status = 'warn'; d2.details.push(`${n} "${String(s.title).slice(0, 40)}": ${msg}`); };
    if (String(s.title).length > 80) w(`title is ${String(s.title).length} characters (keep it under 80)`);
    const b = s.bullets || [];
    if (b.length > 6) w(`${b.length} bullets (at most 6)`);
    const long = b.filter((x) => plainText(x).length > 160).length;
    if (long) w(`${long} bullet${long > 1 ? 's are' : ' is'} longer than 160 characters`);
  });
  if (d2.details.length > 10) d2.details = [...d2.details.slice(0, 10), `… and ${d2.details.length - 10} more`];
  return [d1, d2];
}

/** U1, U2: the page components and the bindings of links, buttons, steps and triggers. */
function componentTests(deck, layout) {
  const u1 = { id: 'U1', group: 'ui', title: 'Every page unit comes from the component library: known type, known fields, unique ids', status: 'pass', details: [] };
  const u2 = { id: 'U2', group: 'ui', title: 'Every text link, button, step and model-click trigger runs known actions on equipment, sub-devices, breakers and units that exist', status: 'pass', details: [] };
  if (!deck) { u1.status = u2.status = 'skip'; u1.details.push('No deck.'); return [u1, u2]; }
  const c = interactionCounts(deck);
  const p1 = checkComponents(deck);
  if (p1.length) { u1.status = 'fail'; u1.details.push(...p1.slice(0, 10)); if (p1.length > 10) u1.details.push(`… and ${p1.length - 10} more`); }
  else u1.details.push(c.blocks ? `${c.blocks} blocks on ${deck.slides.filter((s) => s.blocks?.length).length} slides, all from the library` : 'No blocks: the slides use title, bullets and body only');
  const p2 = checkInteractions(deck, layout);
  if (p2.length) { u2.status = 'fail'; u2.details.push(...p2.slice(0, 12)); if (p2.length > 12) u2.details.push(`… and ${p2.length - 12} more`); }
  else if (!c.total) { u2.status = 'skip'; u2.details.push('No links, buttons, steps or triggers: the text is not linked to the model (pgl_link_deck links it).'); }
  else u2.details.push(`${c.links} links, ${c.buttons} buttons, ${c.diagrams ? `${c.diagrams} diagram parts, ` : ''}${c.steps} click steps, ${c.picks} model-click triggers, ${c.enters} slide-open triggers on ${c.slides} slides: all resolve`);
  return [u1, u2];
}

function simulationTest(layout) {
  const t = { id: 'S1', group: 'simulation', title: 'The station runs: discharging at rated power delivers it to the grid, no alarms', status: 'pass', details: [] };
  const r = checkLayout(layout);
  if (!r.ok) { t.status = 'skip'; t.details.push('Not run: fix the failed rules first.'); return t; }
  const s = r.simulation;
  if (!s) { t.status = 'skip'; t.details.push('No PCS in the station: nothing to simulate.'); return t; }
  const share = s.targetMW ? s.gridMW / s.targetMW : 0;
  const loss = s.lossesKW.pcs + s.lossesKW.transformers + s.lossesKW.cables + s.lossesKW.auxiliary;
  t.details.push(`Target ${s.targetMW} MW → ${s.gridMW} MW at the grid, losses ${Math.round(loss)} kW, state of charge ${Math.round(s.averageSOC * 100)} %`);
  if (s.targetMW > 0 && (share < 0.8 || share > 1.02)) { t.status = 'fail'; t.details.push(`The grid gets ${Math.round(share * 100)} % of the target (expected 80–102 %).`); }
  if (s.alarms.length) { if (t.status === 'pass') t.status = 'warn'; t.details.push(...s.alarms.slice(0, 5).map((a) => `Alarm: ${a}`)); }
  return t;
}

const R2_TITLE = 'In the browser every link, button and click step runs without errors and changes the page';

/** Runs the browser check in a child process (keeps this function synchronous). Returns R1 and R2. */
export function renderCheck(file, o = {}) {
  const t = { id: 'R1', group: 'lecture', title: 'Every slide renders in a browser: no errors, the 3D model is drawn, text fits', status: 'skip', details: [] };
  const t2 = { id: 'R2', group: 'ui', title: R2_TITLE, status: 'skip', details: [] };
  const args = [RENDER_SCRIPT, file, '--json'];
  if (o.screenshots != null) args.push('--screenshots', String(o.screenshots));
  if (o.shotDir) args.push('--out', o.shotDir);
  const r = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: o.timeoutMs || 180000, maxBuffer: 8 * 1024 * 1024 });
  let res = null;
  try { res = JSON.parse((r.stdout || '').trim().split('\n').pop()); } catch { /* below */ }
  if (!res) {
    t.details.push(r.error?.code === 'ETIMEDOUT' ? 'The browser check took too long and was stopped.' : `The browser check did not run: ${(r.stderr || r.error?.message || 'no output').trim().split('\n').slice(-2).join(' ')}`);
    t2.details.push('Not run: the browser check did not run.');
    return { test: t, test2: t2, screenshots: [] };
  }
  const i = res.interactions;
  const g = res.diagrams;
  const t3 = { id: 'R3', group: 'diagrams', title: FT.R3, status: g ? g.status : 'skip', details: g ? g.details || [] : [res.status === 'skip' ? 'Not run: no browser.' : 'Not run.'] };
  return { test: { ...t, status: res.status, details: res.details || [] }, test2: i ? { ...t2, status: i.status, details: i.details || [] } : { ...t2, details: [res.status === 'skip' ? 'Not run: no browser.' : 'Not run.'] }, test3: t3, screenshots: res.screenshots || [] };
}

/** Plain-text report, like a test runner. */
export function formatReport(r) {
  const lines = [];
  lines.push(`power-grid self-check: ${r.file ? basename(r.file) : r.title || 'station'}`);
  const facts = [r.slides != null ? `${r.slides} slides` : null, r.equipment != null ? `${r.equipment} pieces of equipment` : null, r.bytes ? `${(r.bytes / 1024 / 1024).toFixed(2)} MB` : null].filter(Boolean);
  if (facts.length) lines.push(facts.join(' · '));
  let group = null;
  for (const t of r.tests) {
    if (t.group !== group) { group = t.group; lines.push('', GROUPS[group] || group); }
    lines.push(`  ${MARK[t.status]} ${t.id} ${t.title}${t.status === 'fail' ? '  FAILED' : t.status === 'warn' ? '  (warning)' : t.status === 'skip' ? '  (skipped)' : ''}`);
    const show = t.status === 'pass' ? t.details.slice(0, 2) : t.details.slice(0, 12);
    for (const d of show) lines.push(`      ${String(d).length > 220 ? String(d).slice(0, 217) + '…' : d}`);
  }
  if (r.screenshots?.length) lines.push('', `Screenshots (look at them): ${r.screenshots.join(', ')}`);
  const c = r.counts;
  lines.push('', `Result: ${c.pass} passed, ${c.fail} failed, ${c.warn} warning${c.warn === 1 ? '' : 's'}, ${c.skip} skipped → ${r.ok ? 'PASS' : 'FAIL'}`);
  lines.push('', `NEXT STEP NEEDS THE USER'S PERMISSION. ${r.ask_user}`);
  return lines.join('\n');
}

/**
 * Checks a built lecture (or a station and a deck) like a test suite.
 * @param {object} input { file } (lecture HTML path), { html }, or { layout, deck }
 * @param {object} [o] { render: true|false|'auto' (default 'auto': when a browser is found;
 *                       env PGL_RENDER_CHECK=0 turns it off), screenshots: 4, shotDir }
 * @returns {{ok:boolean, counts:object, tests:object[], screenshots:string[], report:string, ask_user:string, next_step_needs_permission:true}}
 */
export function selfCheck(input = {}, o = {}) {
  const tests = [];
  let file = input.file ? resolve(input.file) : null;
  let layout = input.layout || null;
  let deck = input.deck || null;
  let html = input.html || null;
  let bytes = 0;
  const base = { file, title: null, slides: null, equipment: null, bytes: 0 };
  if (file) {
    if (!existsSync(file)) {
      tests.push({ id: 'L0', group: 'library', title: 'The lecture file exists', status: 'fail', details: [`${file} does not exist.`] });
      return finish({ ...base, tests, screenshots: [] });
    }
    html = readFileSync(file, 'utf8');
    bytes = statSync(file).size;
  }
  let htmlT = null;
  if (html && html.includes('id="pgl-diagram-data"') && !html.includes('id="pgl-data"')) return diagramPageCheck(file, html, bytes, o);
  if (html) {
    const parsed = readLectureHTML(html);
    htmlT = htmlTest(file, parsed);
    if (parsed.dataError || !parsed.data) {
      tests.push({ id: 'L0', group: 'library', title: 'The lecture data can be read', status: parsed.data === null && !parsed.dataError ? 'skip' : 'fail', details: [parsed.dataError || 'The file has no station yet (an empty lecture template).'] });
      tests.push(htmlT);
      return finish({ ...base, bytes, tests, screenshots: [] });
    }
    const d = parsed.data;
    layout = d.layout && d.layout.layout && d.layout.equipment === undefined ? d.layout.layout : d.layout;
    deck = d.deck || null;
  }
  if (!layout) {
    tests.push({ id: 'L0', group: 'library', title: 'The station data can be read', status: 'fail', details: ['No station (layout) given.'] });
    return finish({ ...base, bytes, tests, screenshots: [] });
  }
  let model;
  try {
    model = new StationModel(layout);
  } catch (e) {
    tests.unshift({ id: 'L0', group: 'library', title: 'The station data can be read', status: 'fail', details: [e.message] });
    return finish({ ...base, bytes, tests, screenshots: [] });
  }
  const rules = runStationRules(model, { rawLayout: layout });
  tests.push(...rules.filter((t) => t.group === 'library'));
  if (htmlT) tests.push(htmlT);
  tests.push(...rules.filter((t) => t.group !== 'library'));
  tests.push(simulationTest(layout));
  tests.push(...deckTests(deck, layout, !!html));
  tests.push(...componentTests(deck, layout));
  const hasDiagrams = !!deck && deckDiagrams(deck).length > 0;
  if (hasDiagrams) tests.push(...diagramTests(checkDeckDiagrams(deck, layout)));
  let screenshots = [];
  const envOff = typeof process !== 'undefined' && ['0', 'false', 'off', 'no'].includes(String(process.env.PGL_RENDER_CHECK || '').toLowerCase());
  const want = o.render ?? 'auto';
  const u = tests.findIndex((t) => t.group === 'ui');
  if (file && want !== false && !(want === 'auto' && envOff)) {
    const r = renderCheck(file, o);
    tests.splice(u, 0, r.test);
    const f = tests.findIndex((x) => x.group === 'diagrams');
    tests.splice(f < 0 ? tests.length : f, 0, r.test2);
    if (hasDiagrams) tests.push(r.test3);
    screenshots = r.screenshots;
  } else {
    const why = [file ? 'Turned off (render: false or PGL_RENDER_CHECK=0).' : 'Only for a lecture file.'];
    tests.splice(u, 0, { id: 'R1', group: 'lecture', title: 'Every slide renders in a browser: no errors, the 3D model is drawn, text fits', status: 'skip', details: why });
    const f = tests.findIndex((x) => x.group === 'diagrams');
    tests.splice(f < 0 ? tests.length : f, 0, { id: 'R2', group: 'ui', title: R2_TITLE, status: 'skip', details: why });
    if (hasDiagrams) tests.push({ id: 'R3', group: 'diagrams', title: FT.R3, status: 'skip', details: why });
  }
  return finish({ ...base, title: layout.name || null, slides: deck?.slides?.length ?? null, equipment: model.equipment.size, bytes, tests, screenshots });
}

/** Self-check of a diagram page (pgl_diagram_page): F1–F4, then R3 in a browser. */
function diagramPageCheck(file, html, bytes, o) {
  const tests = [];
  const c = checkDiagramPage(html);
  const read = readDiagramPage(html);
  const f4 = { id: 'F4', group: 'diagrams', title: FT.F4, status: 'pass', details: [] };
  const p4 = [...c.page, ...c.links];
  if (p4.length) { f4.status = 'fail'; f4.details.push(...p4.slice(0, 10)); }
  else f4.details.push(`${read.page?.sections?.length || 0} sections, ${c.diagrams} figures, ${c.links.length ? '' : 'every link points at a diagram that exists'}`.replace(/, $/, ''));
  tests.push(...diagramTests({ ...c, count: c.diagrams }), f4);
  const envOff = ['0', 'false', 'off', 'no'].includes(String(process.env.PGL_RENDER_CHECK || '').toLowerCase());
  const want = o.render ?? 'auto';
  let screenshots = [];
  if (file && want !== false && !(want === 'auto' && envOff)) {
    const args = [RENDER_SCRIPT, file, '--json'];
    if (o.shotDir) args.push('--out', o.shotDir);
    const r = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: o.timeoutMs || 120000, maxBuffer: 8 * 1024 * 1024 });
    let res = null;
    try { res = JSON.parse((r.stdout || '').trim().split('\n').pop()); } catch { /* below */ }
    tests.push(res ? { id: 'R3', group: 'diagrams', title: FT.R3, status: res.status, details: res.details || [] } : { id: 'R3', group: 'diagrams', title: FT.R3, status: 'skip', details: [`The browser check did not run: ${(r.stderr || r.error?.message || 'no output').trim().split('\n').slice(-1)[0]}`] });
    screenshots = res?.screenshots || [];
  } else tests.push({ id: 'R3', group: 'diagrams', title: FT.R3, status: 'skip', details: [file ? 'Turned off (render: false or PGL_RENDER_CHECK=0).' : 'Only for a page file.'] });
  return finish({ file, title: read.page?.title || null, slides: null, equipment: null, bytes, tests, screenshots, kind: 'diagram-page', diagrams: c.diagrams });
}

function finish(r) {
  const counts = { pass: 0, fail: 0, warn: 0, skip: 0 };
  for (const t of r.tests) counts[t.status]++;
  const ok = counts.fail === 0;
  const out = { ok, ...r, counts, failed: r.tests.filter((t) => t.status === 'fail').map((t) => `${t.id} ${t.title}: ${t.details.slice(0, 3).join(' | ')}`), next_step_needs_permission: true, ask_user: ok ? ASK_USER : ASK_USER_FAILED };
  out.report = formatReport(out);
  return out;
}

/** A short form for tool results (the whole report text plus the failures). */
export function selfCheckSummary(r) {
  return { ok: r.ok, passed: r.counts.pass, failed: r.counts.fail, warnings: r.counts.warn, skipped: r.counts.skip, failures: r.failed, screenshots: r.screenshots, report: r.report };
}
