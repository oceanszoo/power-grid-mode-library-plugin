/**
 * Lecture deck runtime (browser). A slide deck where every slide drives one
 * live 3D station: camera, operating mode, breakers, live values.
 *
 * In an exported HTML file this runs by itself: it reads
 * <script type="application/json" id="pgl-data">{ "layout": …, "deck": … }</script>
 * and fills the page. As a module:
 *
 *   import { mountDeck } from 'power-grid-library/deck';
 *   const deck = mountDeck(document.body, { layout, deck });
 *   deck.go(3);
 */
import { Vector3, Box3 } from 'three';
import '../equipment/index.js';
import { Viewer } from '../three/Viewer.js';
import { Station } from '../three/Station.js';
import { fmt } from '../core/units.js';
import { designStation } from '../core/design.js';
import { runStationRules } from '../core/rules.js';
import { defaultDeck, checkDeck, DECK_FORMAT } from './deck.js';
import { parseDescription } from './parse.js';
import { DECK_CSS } from './deck-style.js';
import { deckShell } from './shell.js';
import { parseLinks, resolveAction, actionTargets, STATE_KEYS, checkInteractions, autoLink, stepItem, getComponent, componentCSS, listComponents } from '../ui/index.js';
import { K as DG, impliedAction } from '../diagrams/registry.js';
import { resolveStationDiagram, stationBreakers } from '../diagrams/station.js';

export { designStation, defaultDeck, checkDeck, parseDescription, deckShell, DECK_FORMAT, parseLinks, resolveAction, checkInteractions, autoLink, listComponents };

/** Runs the station rules (see reference/rules.md) and counts the results. */
export function stationCheck(model, rawLayout) {
  const tests = runStationRules(model, { rawLayout });
  const count = (s) => tests.filter((t) => t.status === s).length;
  const failed = tests.filter((t) => t.status === 'fail');
  const c = { passed: count('pass'), failed: failed.length, warnings: count('warn'), skipped: count('skip') };
  const text = `Self-check: ${c.passed} station rules passed, ${c.failed} failed, ${c.warnings} warnings.` +
    failed.map((t) => ` ✗ ${t.id} ${t.title}${t.details[0] ? ': ' + t.details[0] : ''}`).join('');
  const short = failed.length ? `Self-check: ${failed.length} of ${tests.length} station rules failed (${failed.map((t) => t.id).join(', ')}).` : text;
  return { ok: !failed.length, ...c, tests, text, short };
}
export const VERSION = '0.13.2';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const KINDS = ['title', 'split', 'full', 'text', 'explore', 'diagram'];
const MODE_TEXT = { charge: 'Charge', idle: 'Idle', discharge: 'Discharge' };
const LEGEND = [
  ['dc', 'DC', '--dc'],
  ['lv', 'AC up to 1 kV', '--lv'],
  ['mv', 'AC 1–52 kV', '--mv'],
  ['hv', 'AC above 52 kV', '--hv'],
  ['data', 'Data / control', '--data'],
];

let styled = false;
function injectDeckStyles() {
  if (styled || typeof document === 'undefined') return;
  styled = true;
  const s = document.createElement('style');
  s.dataset.pglDeck = '';
  s.textContent = DECK_CSS + '\n' + componentCSS();
  document.head.appendChild(s);
}

/** The standard lecture, with its text linked to the model (as the agent tools do). */
function linkedDeck(layout) {
  const deck = defaultDeck(layout);
  try { return autoLink(deck, layout).deck; } catch { return deck; }
}

/**
 * Turns what a person or an agent pasted into { layout, deck }.
 * Accepts { layout, deck }, { spec, deck }, a layout, a design spec
 * ({ powerMW, … }) or a one-line description ("20 MW / 40 MWh at 138 kV").
 */
export function normalizeInput(input) {
  let v = input;
  if (typeof v === 'string') {
    const t = v.trim();
    if (!t) throw new Error('Nothing to read.');
    if (t[0] === '{' || t[0] === '[') v = JSON.parse(t);
    else {
      const p = parseDescription(t);
      if (!p.spec.powerMW) throw new Error('Could not find a power in the text (for example "20 MW / 40 MWh").');
      v = p.spec;
    }
  }
  if (!v || typeof v !== 'object') throw new Error('Expected a JSON object.');
  if (v.layout) {
    const layout = v.layout.layout && v.layout.equipment === undefined ? v.layout.layout : v.layout;
    return { layout, deck: v.deck || linkedDeck(layout) };
  }
  if (Array.isArray(v.equipment)) return { layout: v, deck: linkedDeck(v) };
  if (v.spec && typeof v.spec === 'object') {
    const d = designStation(v.spec);
    return { layout: d.layout, deck: v.deck || linkedDeck(d.layout) };
  }
  if (v.powerMW != null) {
    const d = designStation(v);
    return { layout: d.layout, deck: linkedDeck(d.layout) };
  }
  if (Array.isArray(v.slides)) throw new Error('This is a deck without a station. Paste { "layout": …, "deck": … }.');
  throw new Error('Not a station: expected "layout", "spec", "equipment" or "powerMW".');
}

const CHEV_L = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const CHEV_R = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/**
 * Mounts a lecture deck.
 * @param {HTMLElement} host  element to fill (the deck uses position:fixed when host is <body>)
 * @param {object} [data] { layout, deck } (deck optional) or null for the empty state
 * @param {object} [o] { hash: true (sync #slide-N), keyboard: true, start: slide index }
 * @returns {object} controller: go(i), next(), prev(), load(data), index, slides, viewer, station, dispose()
 */
export function mountDeck(host, data, o = {}) {
  injectDeckStyles();
  const opt = { hash: true, keyboard: true, ...o };
  const root = document.createElement('div');
  root.className = 'pgl-deck';
  root.dataset.kind = 'split';
  if (host !== document.body) Object.assign(root.style, { position: 'absolute' });
  root.innerHTML = `
<div class="pgl-main">
  <div class="pgl-board" aria-label="Diagrams"></div>
  <div class="pgl-stage" aria-label="3D model of the station">
    <div class="pgl-legend" hidden></div>
    <div class="pgl-hint">Drag to rotate · scroll to zoom · click equipment for details · ← → next slide</div>
    <div class="pgl-boxes" hidden></div>
    <button class="pgl-side pgl-side-l" data-act="prev" aria-label="Previous slide" title="Previous slide (←)">${CHEV_L}</button>
    <button class="pgl-side pgl-side-r" data-act="next" aria-label="Next slide" title="Next slide (→)">${CHEV_R}</button>
  </div>
  <section class="pgl-text" aria-live="polite"><div class="pgl-in"></div></section>
  <aside class="pgl-notes" hidden><b>Speaker notes</b><div></div></aside>
  <div class="pgl-over" hidden role="dialog" aria-label="All slides"><h3>All slides</h3><div class="pgl-cards"></div></div>
  <div class="pgl-dlg" hidden role="dialog" aria-label="Lecture data"><div>
    <h3>Lecture data</h3>
    <p>The whole lecture is this JSON: the station layout and the slides. Edit it and press Apply, or paste a new layout, a design spec such as {"powerMW": 20, "energyMWh": 40}, or one line such as "50 MW / 100 MWh at 138 kV".</p>
    <textarea spellcheck="false" aria-label="Lecture JSON"></textarea>
    <div class="pgl-row">
      <button class="pgl-btn" data-act="apply">Apply</button>
      <button class="pgl-btn" data-act="html">Save as HTML</button>
      <button class="pgl-btn" data-act="json">Save JSON</button>
      <button class="pgl-btn" data-act="copy">Copy JSON</button>
      <label class="pgl-btn">Open file<input type="file" accept=".json,.html,application/json,text/html" hidden></label>
      <button class="pgl-btn" data-act="close">Close</button>
      <span class="pgl-msg"></span>
    </div>
  </div></div>
</div>
<nav class="pgl-bar" aria-label="Slide controls">
  <button class="pgl-btn" data-act="prev" aria-label="Previous slide" title="Previous slide (←)">${CHEV_L}</button>
  <span class="pgl-count">0 / 0</span>
  <button class="pgl-btn pgl-next" data-act="next" aria-label="Next slide" title="Next slide (→)"><span class="pgl-next-t">Next</span>${CHEV_R}</button>
  <div class="pgl-prog" aria-hidden="true"><i></i></div>
  <div class="pgl-seg" role="group" aria-label="Operating mode">
    <button data-mode="charge">Charge</button><button data-mode="idle">Idle</button><button data-mode="discharge">Discharge</button>
  </div>
  <button class="pgl-btn pgl-hide-s" data-act="notes" aria-pressed="false" title="Speaker notes (N)">Notes</button>
  <button class="pgl-btn pgl-hide-s" data-act="grid" title="All slides (G)">Slides</button>
  <button class="pgl-btn pgl-hide-s" data-act="fs" title="Full screen (F)">⛶</button>
  <button class="pgl-btn" data-act="menu" title="Lecture data, save as HTML">⋯</button>
</nav>`;
  host.appendChild(root);
  const $ = (s) => root.querySelector(s);
  const stageEl = $('.pgl-stage');
  const inEl = $('.pgl-in');
  const notesEl = $('.pgl-notes');
  const overEl = $('.pgl-over');
  const dlgEl = $('.pgl-dlg');
  const ta = dlgEl.querySelector('textarea');
  const msgEl = dlgEl.querySelector('.pgl-msg');

  const ctl = {
    root,
    index: 0,
    slides: [],
    layout: null,
    deck: null,
    viewer: null,
    station: null,
    issues: [],
    check: null,
    go,
    next,
    prev,
    load,
    dispatch: (action, o) => run(action, o),
    dispose,
    toHTML,
  };

  let opened = new Set();
  let timer = 0;
  let picked = null; // equipment id or sub-device ref ("P1:igbt") clicked by the user
  let applying = false; // true while a slide sets up the station
  let ratedMW = 0;
  let dataDefault = false;
  let firstPaint = true;
  // dispatching engine (text links, buttons, text boxes, steps, clicks on the model → actions)
  let cur = {}; // the slide as it is now: the slide plus what actions changed
  let stepAt = 0; // click steps of this slide already run
  let runId = 0; // a new action or slide stops a running sequence
  let busy = false;
  let sayText = '';
  let socSet = null;
  let enterTimer = 0;
  let pulseTimer = 0;
  // diagrams (the diagram library, src/diagrams) drawn on this slide
  let dgs = []; // [{ name, h: mounted figure, spec, b: block }]
  let dgWant = {}; // what actions set on this slide: { name: { x, mark } } (kept when the text is drawn again)
  let brkSet = new Set(); // breakers of the station, "ID.port"
  let liveAt = 0;
  const boardEl = root.querySelector('.pgl-board');

  /* ---------- station ---------- */

  function resolvedTheme(t) {
    if (t === 'light' || t === 'dark') return t;
    return matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }

  function load(input, start = 0) {
    hideError();
    const d = input && (input.layout || input.equipment || input.spec || input.powerMW != null || typeof input === 'string') ? normalizeInput(input) : null;
    if (!d) return showEmpty();
    root.querySelector('.pgl-empty')?.remove();
    root.classList.remove('is-empty');
    ctl.layout = d.layout;
    ctl.deck = { format: DECK_FORMAT, ...d.deck };
    ctl.slides = (ctl.deck.slides || []).map((s) => ({ ...s, kind: KINDS.includes(s.kind) ? s.kind : 'split' }));
    if (!ctl.slides.length) ctl.slides = [{ kind: 'explore', title: ctl.layout.name || 'Station', focus: 'overview' }];
    ctl.issues = checkDeck(ctl.deck, ctl.layout);
    if (ctl.issues.length) console.warn('[power-grid-library] deck:', ctl.issues);
    const theme = resolvedTheme(ctl.deck.theme || 'dark');
    root.dataset.theme = theme;
    if (ctl.deck.lang) root.lang = ctl.deck.lang;
    if (ctl.deck.title && host === document.body) document.title = ctl.deck.title;
    if (!ctl.viewer) {
      try {
        ctl.viewer = new Viewer(stageEl, { theme });
      } catch (e) {
        showError('This browser could not start WebGL, so the 3D model cannot be shown. ' + (e.message || ''));
        throw e;
      }
      ctl.viewer.controls.autoRotateSpeed = 0.5;
      ctl.viewer.addEventListener('pick', (e) => {
        const h = e.detail;
        picked = h && (h.kind === 'equipment' || h.kind === 'part') ? h.id : null;
        renderLive(true);
        relate();
      });
    } else ctl.viewer.setTheme(theme);
    if (ctl.station) {
      ctl.viewer.remove(ctl.station);
      ctl.station.dispose();
    }
    const st = new Station(ctl.layout, { labels: ctl.viewer.overlay, maxLabels: 24 });
    ctl.station = st;
    // the same station rules as the agent's self-check: shown when a pasted layout breaks one
    try { ctl.check = stationCheck(st.model, ctl.layout); } catch (e) { ctl.check = null; }
    if (host === document.body) window.__pglCheck = ctl.check;
    // page units and their links to the model (U1, U2): shown too, so a pasted deck with a broken link is not silent
    const pageBad = ctl.issues.length ? `Page check: ${ctl.issues.length} problem${ctl.issues.length > 1 ? 's' : ''} with slides, page units or links (${ctl.issues[0]}${ctl.issues.length > 1 ? ' …' : ''}).` : '';
    if ((ctl.check && !ctl.check.ok) || pageBad) {
      if (ctl.check && !ctl.check.ok) console.warn('[power-grid-library] ' + ctl.check.text);
      showError([ctl.check && !ctl.check.ok ? ctl.check.short : '', pageBad].filter(Boolean).join(' ') + ' Open ⋯ for the details. (Click to hide.)');
      const e = root.querySelector('.pgl-err');
      e.dataset.check = '';   // a check result, not a start error (the render check reads it from D1, C…, U2)
      e.style.cursor = 'pointer';
      e.addEventListener('click', hideError, { once: true });
    }
    ctl.viewer.add(st);
    st.addEventListener('update', () => { renderLive(false); pushLive(false); });
    // a click on a label selects equipment or a sub-device: show its card
    st.addEventListener('select', (e) => {
      relate();
      if (applying || !e.detail.id) return;
      picked = e.detail.id;
      renderLive(true);
      onPick(e.detail.id);
    });
    ratedMW = st.sim.rated || 0;
    dataDefault = st.cables.showData;
    brkSet = stationBreakers(st.model);
    dgCache = new WeakMap();
    opened = new Set();
    picked = null;
    const present = new Set(st.model.connections.filter((c) => c.valid).map((c) => c.vclass || c.kind));
    const lg = $('.pgl-legend');
    lg.innerHTML = LEGEND.filter(([k]) => present.has(k)).map(([, t, v]) => `<div><i style="background:var(${v})"></i>${esc(t)}</div>`).join('');
    lg.hidden = !lg.innerHTML;
    renderGrid();
    firstPaint = true;
    go(start, true);
    if (typeof window !== 'undefined') {
      window.__pglDeck = ctl;
      requestAnimationFrame(() => requestAnimationFrame(() => { window.__pglOk = true; }));
    }
    return ctl;
  }

  /** Equipment bounds (the gravel yard and fence may stay partly outside). */
  function overviewBox() {
    return ctl.station.bounds().expandByScalar(1.5);
  }

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => {
      if (!ctl.viewer || !ctl.slides.length) return;
      ctl.viewer.resize();
      applyOffset(frameRect(ctl.slides[ctl.index].kind));
    }).observe(stageEl);
  }

  /** Free part of the stage (pixels) for a slide kind: the model is framed there. */
  function frameRect(kind) {
    const W = stageEl.clientWidth || 1;
    const H = stageEl.clientHeight || 1;
    const r = { W, H, x0: 0, x1: W, y0: 0, y1: H };
    if (innerWidth > 820) {
      const vw = innerWidth / 100;
      const gap = Math.min(24, Math.max(12, 1.6 * vw));
      if (kind === 'full') r.x0 = Math.min(W * 0.6, gap + Math.min(560, 46 * vw) + 8);
      if (kind === 'explore') r.x1 = Math.max(W * 0.4, W - gap - Math.min(380, 40 * vw) - 8);
      if (kind === 'title') r.y1 = H * 0.6;
    }
    return r;
  }

  function applyOffset(r) {
    const cam = ctl.viewer.camera;
    const px = (r.x0 + r.x1) / 2;
    const py = (r.y0 + r.y1) / 2;
    if (Math.abs(px - r.W / 2) < 1 && Math.abs(py - r.H / 2) < 1) cam.clearViewOffset();
    else cam.setViewOffset(r.W, r.H, r.W / 2 - px, r.H / 2 - py, r.W, r.H);
    cam.updateProjectionMatrix();
  }

  /** Camera distance so that the whole box fits in the free rectangle (seen from direction dir). */
  function fitBox(box, r, secs, dir0) {
    const cam = ctl.viewer.camera;
    const c = box.getCenter(new Vector3());
    const dir = (dir0 ? dir0.clone() : new Vector3(0.55, 0.62, 0.95)).normalize();
    const right = new Vector3().crossVectors(new Vector3(0, 1, 0), dir).normalize();
    const up = new Vector3().crossVectors(dir, right).normalize();
    const t = Math.tan((cam.fov * Math.PI) / 360) * 0.94;
    const tanV = t * ((r.y1 - r.y0) / r.H);
    const tanH = t * cam.aspect * ((r.x1 - r.x0) / r.W);
    let d = 4;
    const p = new Vector3();
    for (let i = 0; i < 8; i++) {
      p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(c);
      const z = p.dot(dir);
      d = Math.max(d, z + Math.abs(p.dot(right)) / tanH, z + Math.abs(p.dot(up)) / tanV);
    }
    const view = { position: c.clone().addScaledVector(dir, d), target: c };
    ctl.viewer.flyTo(view, secs);
    return view;
  }

  /** Equipment id of a slide focus (an id, a type, or a sub-device "P1:igbt"). */
  function focusId(f) {
    if (!f || f === 'overview') return null;
    const m = ctl.station.model;
    if (m.get(f)) return f;
    for (const e of m.equipment.values()) if (e.type === f) return e.id;
    if (String(f).includes(':')) return m.resolvePart(f)?.equipment.id || null;
    return null;
  }

  /** Sub-device reference of a slide focus ("pcs:igbt" → "P1:igbt"), or null. */
  function focusPart(f) {
    if (!f || f === 'overview' || ctl.station.model.get(f) || !String(f).includes(':')) return null;
    return ctl.station.model.resolvePart(f)?.ref || null;
  }

  function partsModeOf(s) {
    const pm = s.parts || (focusPart(s.focus) ? 'inside' : 'whole');
    return focusPart(s.focus) && pm === 'whole' ? 'inside' : pm;
  }

  /** Direction from the target to the camera for a station view. */
  const dirOf = (vw) => vw.position.clone().sub(vw.target).normalize();

  /**
   * Frames the focused equipment or sub-device in the free rectangle. When
   * sub-devices are shown, equipment that would block the view is hidden.
   */
  function frameFocus(id, ref, rect, secs, kind, angle) {
    const st = ctl.station;
    const e = st.model.get(id);
    let view = null;
    let box = null;
    if (ref) {
      const r = st.model.resolvePart(ref);
      const b = st.parts.boundsOfPart(id, r.part.id, r.index, true);
      const vw = st.viewOfPart(ref);
      if (b && vw) {
        const pad = Math.max(0.35, b.getSize(new Vector3()).length() * 0.3); // close enough to read the callouts, neighbors (dimmed) still in view
        box = b;
        view = fitBox(b.clone().expandByScalar(pad), rect, secs, turn(dirOf(vw), angle));
      }
    }
    if (!view) {
      const vw = st.viewOf(id);
      if (st.partsMode(id) !== 'whole') {
        const b = st.parts.boundsOf(id, true) || new Box3();
        const eb = e.bounds();
        b.union(new Box3(new Vector3(...eb.min), new Vector3(...eb.max)));
        box = b;
        view = fitBox(b.clone().expandByScalar(0.3), rect, secs, turn(dirOf(vw), angle));
      } else if (angle && angle !== 'iso') {
        const eb = e.bounds();
        box = new Box3(new Vector3(...eb.min), new Vector3(...eb.max));
        view = fitBox(box.clone().expandByScalar(0.4), rect, secs, turn(dirOf(vw), angle));
      } else {
        const k = kind === 'full' || kind === 'explore' ? 1.25 : 1;
        if (k !== 1) vw.position.sub(vw.target).multiplyScalar(k).add(vw.target);
        ctl.viewer.flyTo(vw, secs);
        view = vw;
      }
    }
    st.setOccluded(box ? st.occluders(view, id, box) : []);
    return view;
  }

  /** Shows the sub-devices for a slide (only the focused equipment). */
  function applyParts(s, instant) {
    const st = ctl.station;
    const id = focusId(s.focus);
    const ref = focusPart(s.focus);
    const pm = id ? partsModeOf(s) : 'whole';
    for (const x of st.parts.shown) if (x !== id || pm === 'whole') st.hideParts(x);
    if (id && pm !== 'whole') st.showParts(id, pm, { only: Array.isArray(s.onlyParts) ? s.onlyParts : null, highlight: ref, animate: !instant });
  }

  /* ---------- slides ---------- */

  function go(i, instant = false) {
    if (!ctl.station || !ctl.slides.length) return;
    const n = ctl.slides.length;
    i = Math.max(0, Math.min(n - 1, i | 0));
    const changed = i !== ctl.index || instant;
    ctl.index = i;
    const s = ctl.slides[i];
    root.dataset.kind = s.kind;
    ctl.viewer.resize();
    clearTimeout(timer);
    clearTimeout(enterTimer);
    stopPulse();
    runId++;
    busy = false;
    picked = null;
    cur = JSON.parse(JSON.stringify(s));
    stepAt = 0;
    sayText = '';
    socSet = null;
    dgWant = {};
    applyStation(cur, instant);
    renderText(s, changed && !firstPaint);
    firstPaint = false;
    notesEl.querySelector('div').textContent = s.notes || 'No notes for this slide.';
    $('.pgl-prog i').style.width = `${((i + 1) / n) * 100}%`;
    root.querySelectorAll('.pgl-card').forEach((c, k) => c.setAttribute('aria-current', String(k === i)));
    markNav();
    if (opt.hash && typeof history !== 'undefined') {
      try { history.replaceState(null, '', `#slide-${i + 1}`); } catch { /* sandboxed */ }
    }
    if (s.on?.enter != null) enterTimer = setTimeout(() => run(s.on.enter, { source: 'enter' }), instant ? 0 : 1200);
    root.dispatchEvent(new CustomEvent('slide', { detail: { index: i, slide: s } }));
  }

  /** Counter, step counter, and the enabled state of the next / previous buttons. */
  function markNav() {
    const i = ctl.index;
    const n = ctl.slides.length;
    const steps = ctl.slides[i]?.steps || [];
    $('.pgl-count').textContent = `${i + 1} / ${n}` + (steps.length ? ` · ${stepAt}/${steps.length}` : '');
    $('.pgl-count').title = steps.length ? `Slide ${i + 1} of ${n}, click step ${stepAt} of ${steps.length}` : '';
    const more = stepAt < steps.length;
    root.querySelectorAll('[data-act=prev]').forEach((b) => { b.disabled = i === 0 && stepAt === 0; });
    root.querySelectorAll('[data-act=next]').forEach((b) => { b.disabled = i === n - 1 && !more; });
    root.querySelector('.pgl-next-t').textContent = more ? 'Step' : i === n - 1 ? 'End' : 'Next';
    renderSteps();
  }

  /** → : the next click step of the slide, or the next slide. */
  function next() {
    const steps = ctl.slides[ctl.index]?.steps || [];
    if (ctl.station && stepAt < steps.length) {
      const k = stepAt++;
      markNav();
      run(stepItem(steps[k], k).action, { source: 'step' });
      return;
    }
    go(ctl.index + 1);
  }

  /** ← : undo the last click step (the slide again, then the steps before it at once), or the previous slide. */
  function prev() {
    if (ctl.station && stepAt > 0) {
      const k = stepAt - 1;
      const steps = ctl.slides[ctl.index].steps;
      go(ctl.index, true);
      for (let j = 0; j < k; j++) run(stepItem(steps[j], j).action, { instant: true, source: 'step' });
      stepAt = k;
      markNav();
      return;
    }
    go(ctl.index - 1);
  }

  function applyStation(s, instant) {
    const st = ctl.station;
    const v = ctl.viewer;
    // control
    const mode = s.mode || (s.strategy && s.strategy !== 'manual' ? undefined : 'discharge');
    const c = { strategy: s.strategy || 'manual', powerMW: (ratedMW * (s.powerPct ?? 80)) / 100, speed: s.speed ?? 60 };
    if (mode) c.mode = mode;
    st.setControl(c);
    markMode();
    st.sim.clearEarthFault?.(); // a ground fault (and its trip) ends with its slide
    // breakers
    const want = new Set((s.openBreakers || []).filter((b) => String(b).includes('.')));
    for (const b of opened) if (!want.has(b)) { const [id, p] = b.split('.'); st.setBreaker(id, p, true); }
    for (const b of want) if (!opened.has(b)) { const [id, p] = b.split('.'); if (st.model.get(id)?.breakers.has(p)) st.setBreaker(id, p, false); }
    opened = want;
    // look
    st.setLabelsVisible(s.labels ?? (s.kind !== 'title' && s.kind !== 'text' && s.kind !== 'diagram'));
    st.setFlowVisible(s.flow ?? !focusPart(s.focus)); // no flow particles in sub-device close-ups
    if (s.data != null) st.setDataVisible(!!s.data);
    else st.setDataVisible(dataDefault);
    st.setLevel(s.lod || 'auto');
    v.controls.autoRotate = !!s.autoRotate;
    // sub-devices (whole / inside / exploded) and the camera
    applyView(s, instant);
    if (s.event === 'frequency-drop') timer = setTimeout(() => st.sim.triggerFrequencyEvent(0.25), 1500);
    if (s.event === 'earth-fault') timer = setTimeout(() => st.sim.triggerEarthFault?.(), 1500);
  }

  /** Sub-devices and camera: frame the model in the part of the stage that text does not cover. */
  function applyView(s, instant) {
    const st = ctl.station;
    const v = ctl.viewer;
    applying = true;
    applyParts(s, instant);
    const id = focusId(s.focus);
    const ref = focusPart(s.focus);
    const secs = instant ? 0 : 1.1;
    const rect = frameRect(s.kind);
    applyOffset(rect);
    if (s.view && s.view.position && s.view.target) {
      st.select(ref || id);
      v.flyTo({ position: s.view.position, target: s.view.target }, secs);
      st.setOccluded([]);
    } else if (id) {
      st.select(ref || id);
      frameFocus(id, ref, rect, secs, s.kind, s.angle);
    } else {
      st.select(null);
      st.setOccluded([]);
      fitBox(overviewBox(), rect, secs, s.angle ? turn(new Vector3(0.55, 0.62, 0.95).normalize(), s.angle) : null);
    }
    applying = false;
  }

  /** Camera direction for an angle (front, side, back, top), from the default direction d. */
  function turn(d, a) {
    if (!a || a === 'iso') return d;
    const h = new Vector3(d.x, 0, d.z);
    if (h.lengthSq() < 1e-6) h.set(0, 0, 1);
    h.normalize();
    if (a === 'top') return new Vector3(h.x * 0.06, 1, h.z * 0.06).normalize();
    if (a === 'front') return new Vector3(h.x, 0.2, h.z).normalize();
    if (a === 'side') return new Vector3(h.z, 0.28, -h.x).normalize();
    if (a === 'back') return new Vector3(-h.x, 0.3, -h.z).normalize();
    return d;
  }

  /* ---------- page components (the component library, src/ui) ---------- */

  let inline = []; // actions written inline in buttons, by their key "@k"

  /** Text with links "[words](action)" as HTML. */
  function rich(text) {
    return parseLinks(text).map((g) => (g.act == null ? esc(g.text) : `<span class="pgl-link" role="button" tabindex="0" data-pgl-do="${esc(g.act)}">${esc(g.text)}</span>`)).join('');
  }

  /** A key for an action in a data attribute: names and shorthands as they are, inline steps as "@k". */
  function actionKey(a) {
    if (typeof a === 'string') return a;
    inline.push(a);
    return '@' + (inline.length - 1);
  }

  function unitCtx(s) {
    return { rich, esc, ref: actionKey, slide: s, steps: (s.steps || []).map((x, k) => stepItem(x, k)), stepAt, summary: ctl.station?.sim.summary || null, diagram: diagramOf };
  }

  /** One placeable component as HTML (its wrapper carries type, id, hidden). */
  function unitHTML(b, k, ctx) {
    const c = getComponent(b?.type);
    if (!c || c.placement !== 'block') return '';
    let inner = '';
    try { inner = c.render(b, ctx); } catch (e) { console.error(`[power-grid-library] component ${b.type}:`, e); return ''; }
    return `<div class="pgl-unit pgl-u-${esc(b.type)}" data-unit="${esc(b.type)}" data-k="${k}"${b.id ? ` data-box="${esc(b.id)}"` : ''}${b.tone ? ` data-tone="${esc(b.tone)}"` : ''}${b.hidden ? ' hidden' : ''}>${inner}</div>`;
  }

  function renderText(s, fade) {
    const deck = ctl.deck;
    const kick = s.kind === 'title' ? [deck.author, deck.date].filter(Boolean).join(' · ') : deck.title || ctl.layout.name || '';
    inline = [];
    const ctx = unitCtx(s);
    const blocks = Array.isArray(s.blocks) ? s.blocks : [];
    // a diagram slide: diagram blocks and blocks "at": "stage" stand on the board beside the model window
    const isBoard = s.kind === 'diagram';
    const onBoard = (b) => isBoard && !!b && (b.at === 'stage' || (b.type === 'diagram' && b.at !== 'panel'));
    const panel = blocks.map((b, k) => (b?.at === 'stage' || onBoard(b) ? '' : unitHTML(b, k, ctx))).join('');
    const stage = isBoard ? '' : blocks.map((b, k) => (b?.at === 'stage' ? unitHTML(b, k, ctx) : '')).join('');
    const bctx = { ...ctx, board: true };
    const rows = [];
    const board = isBoard ? blocks.map((b, k) => {
      if (!onBoard(b)) return '';
      const h = unitHTML(b, k, bctx);
      if (h) rows.push(b.type === 'diagram' ? 'minmax(220px,1fr)' : 'auto');
      return h;
    }).join('') : '';
    const html = `
      ${kick ? `<p class="pgl-kick">${esc(kick)}</p>` : ''}
      <h1 class="pgl-title">${esc(s.title)}</h1>
      ${s.subtitle ? `<p class="pgl-sub">${esc(s.subtitle)}</p>` : ''}
      ${s.bullets?.length ? `<ul class="pgl-bullets">${s.bullets.map((b) => `<li>${rich(b)}</li>`).join('')}</ul>` : ''}
      ${s.body ? `<p class="pgl-body">${rich(s.body)}</p>` : ''}
      ${panel ? `<div class="pgl-units">${panel}</div>` : ''}
      ${s.kind === 'explore' ? controlsHTML() : ''}
      ${s.kind === 'title' && ctl.index < ctl.slides.length - 1 ? `<button class="pgl-btn pgl-next pgl-start" data-act="next" title="Next slide (→)">${ctl.index === 0 ? 'Start the lecture' : 'Next'}${CHEV_R}</button>` : ''}
      <div class="pgl-say" aria-live="polite" hidden></div>
      <div class="pgl-live"></div>`;
    const boxesEl = $('.pgl-boxes');
    unmountDiagrams();
    boxesEl.innerHTML = stage;
    boxesEl.hidden = !stage;
    boardEl.innerHTML = board;
    boardEl.style.gridTemplateRows = rows.join(' ');
    mountDiagrams(boxesEl, s);
    mountDiagrams(boardEl, s);
    const put = () => {
      inEl.innerHTML = html;
      if (s.kind === 'explore') bindControls();
      mountDiagrams(inEl, s);
      targetsOf();
      renderLive(true);
      relate();
      inEl.parentElement.scrollTop = 0;
    };
    if (!fade || matchMedia('(prefers-reduced-motion: reduce)').matches) return put();
    inEl.classList.add('out');
    setTimeout(() => { put(); inEl.classList.remove('out'); }, 170);
  }

  function controlsHTML() {
    const c = ctl.station.sim.control;
    const pct = ratedMW ? Math.round(((c.powerMW ?? 0) / ratedMW) * 100) : 80;
    return `<div class="pgl-ctl">
      <label>Power <input type="range" min="0" max="100" step="5" value="${pct}" data-k="power"><output>${pct} %</output></label>
      <label>EMS strategy <select data-k="strategy">
        <option value="manual">Manual</option><option value="time-shift">Time shift (one day)</option><option value="frequency">Frequency response</option>
      </select><span></span></label>
      <div class="pgl-checks">
        <label><input type="checkbox" data-k="labels" checked> Labels</label>
        <label><input type="checkbox" data-k="flow" checked> Power flow</label>
        <button class="pgl-btn" data-k="event" type="button">Frequency drop</button>
        ${ctl.station.model.equipment && ctl.station.model.mvNeutrals().length ? '<button class="pgl-btn" data-k="fault" type="button">Ground fault</button>' : ''}
      </div>
    </div>`;
  }

  function bindControls() {
    const st = ctl.station;
    const q = (k) => inEl.querySelector(`[data-k=${k}]`);
    const sel = q('strategy');
    sel.value = st.sim.control.strategy || 'manual';
    q('power').addEventListener('input', (e) => {
      const pct = +e.target.value;
      e.target.nextElementSibling.textContent = pct + ' %';
      st.setControl({ powerMW: (ratedMW * pct) / 100 });
    });
    sel.addEventListener('change', () => st.setControl({ strategy: sel.value, speed: sel.value === 'time-shift' ? 900 : 60 }));
    q('labels').addEventListener('change', (e) => st.setLabelsVisible(e.target.checked));
    q('flow').addEventListener('change', (e) => st.setFlowVisible(e.target.checked));
    q('event').addEventListener('click', () => {
      st.setControl({ strategy: 'frequency' });
      sel.value = 'frequency';
      st.sim.triggerFrequencyEvent(0.25);
    });
    q('fault')?.addEventListener('click', () => { st.sim.triggerEarthFault?.(); renderLive(true); });
  }

  /* ---------- live values ---------- */

  const clock = (h) => {
    const hh = Math.floor(h);
    const mm = Math.floor((h - hh) * 60);
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  };

  function stationRows(keys, s) {
    const L = s.losses;
    const rows = [];
    for (const k of keys) {
      switch (k) {
        case 'P': rows.push(['Power at the grid', fmt(s.P, 2) + ' MW']); break;
        case 'Q': rows.push(['Reactive power', fmt(s.Q, 2) + ' Mvar']); break;
        case 'pf': rows.push(['Power factor', s.pf ? fmt(s.pf, 3) : '—']); break;
        case 'soc': rows.push(['Average state of charge', fmt(s.soc * 100, 1) + ' %']); break;
        case 'energy': rows.push(['Stored energy', `${fmt(s.energyMWh, 1)} of ${fmt(s.energyRatedMWh, 1)} MWh`]); break;
        case 'frequency': rows.push(['Grid frequency', fmt(s.f, 3) + ' Hz']); break;
        case 'clock': rows.push(['Simulated clock', clock(s.hour)]); break;
        case 'target': rows.push(['Target from the EMS', fmt(s.target, 2) + ' MW']); break;
        case 'losses':
          rows.push(['Losses in PCS', fmt(L.pcs * 1000, 0) + ' kW'], ['Losses in transformers', fmt(L.transformer * 1000, 0) + ' kW'], ['Losses in cables', fmt(L.cable * 1000, 0) + ' kW'], ['Auxiliary supply', fmt(L.aux * 1000, 0) + ' kW'], ['All losses', fmt(L.total * 1000, 0) + ' kW']);
          break;
        default:
      }
    }
    return rows;
  }

  // long values (a rating-plate sentence) wrap inside the panel instead of pushing it wider
  const table = (rows) => `<table>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td${String(v).length > 24 ? ' class="pgl-wrap"' : ''}>${esc(v)}</td></tr>`).join('')}</table>`;

  const PART_MODE_TEXT = { whole: 'Whole', inside: 'Inside', exploded: 'Exploded' };

  /** Whole / Inside / Exploded buttons for equipment that has sub-devices. */
  function partsSwitch(d) {
    if (!d.parts || !d.parts.length || d.open) return '';
    return `<div class="pgl-pseg" role="group" aria-label="Sub-devices">${Object.entries(PART_MODE_TEXT).map(([k, t]) => `<button type="button" data-parts="${k}" data-id="${esc(d.id)}" aria-pressed="${d.partsMode === k}">${t}</button>`).join('')}</div>`;
  }

  function equipmentHTML(id, closable) {
    const d = ctl.station.describe(id);
    if (!d) return '';
    const rows = d.live?.length ? d.live : d.rated || [];
    return `<h4><span>${esc(d.id)} · ${esc(d.typeName)} <span class="pgl-pill ${esc(d.status)}">${esc(d.status)}</span></span>${closable ? '<button type="button" aria-label="Close" data-close>×</button>' : ''}</h4>${table(rows.slice(0, 8))}${partsSwitch(d)}`;
  }

  function partHTML(ref, closable, withText) {
    const d = ctl.station.describePart(ref);
    if (!d) return '';
    const rows = d.live || [];
    const specs = d.specs || [];
    return `<h4><span>${esc(d.equipment)} · ${esc(d.title)} <span class="pgl-pill pgl-grp">${esc(d.group)}</span></span>${closable ? '<button type="button" aria-label="Close" data-close>×</button>' : ''}</h4>${withText && d.description ? `<p class="pgl-pdesc">${esc(d.description)}</p>` : ''}${table(rows.slice(0, 8))}${specs.length ? `<div class="pgl-csub">Rating plate</div>${table(specs.slice(0, 6))}` : ''}`;
  }

  function renderLive(force) {
    const box = inEl.querySelector('.pgl-live');
    if (!box || !ctl.station) return;
    const s = cur;
    const sum = ctl.station.sim.summary;
    updateValues(sum);
    let html = '';
    if (picked && s.kind !== 'title' && s.kind !== 'text') html = ctl.station.model.get(picked) ? equipmentHTML(picked, true) : partHTML(picked, true, true);
    else {
      let live = s.live ?? 'auto';
      if (live === 'auto') live = s.kind === 'title' || s.kind === 'text' || ((s.kind === 'full' || s.kind === 'diagram') && !focusId(s.focus)) ? 'none' : focusPart(s.focus) ? 'part' : focusId(s.focus) ? 'equipment' : 'station';
      if (live === 'station' && s.kind === 'full') live = ['P', 'target', 'soc'];
      if (live === 'part') {
        const ref = focusPart(s.focus);
        html = ref ? partHTML(ref, false, !s.bullets?.length && !s.body) : '';
      } else if (live === 'equipment') {
        const id = focusId(s.focus);
        html = id ? equipmentHTML(id, false) : '';
      } else if (live !== 'none' && sum) {
        const keys = Array.isArray(live) ? live : ['target', 'Q', 'pf', 'frequency', 'soc', 'energy', 'clock'];
        const big = !Array.isArray(live) || keys.includes('P');
        html = `<h4><span>Live values · ${esc(MODE_TEXT[sum.mode] || '')}</span></h4>${big ? `<div class="pgl-big">${sum.P < 0 ? '−' : ''}${fmt(Math.abs(sum.P), 2)}<small>MW at the grid</small></div>` : ''}${table(stationRows(keys.filter((k) => k !== 'P' || !big), sum))}`;
      }
    }
    if (!force && box.dataset.html === html) return;
    box.dataset.html = html;
    box.innerHTML = html;
    box.querySelector('[data-close]')?.addEventListener('click', () => {
      picked = null;
      applying = true;
      ctl.station.select(focusPart(s.focus) || focusId(s.focus));
      applying = false;
      renderLive(true);
    });
    box.querySelectorAll('[data-parts]').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.id;
      const st = ctl.station;
      applying = true;
      for (const x of st.parts.shown) if (x !== id) st.hideParts(x);
      st.showParts(id, b.dataset.parts);
      st.select(id);
      applying = false;
      frameFocus(id, null, frameRect(s.kind), 0.9, s.kind);
      if (!picked) picked = id;
      renderLive(true);
    }));
  }

  /* ---------- dispatching engine: text, buttons, steps, model clicks → actions ---------- */

  /** An action key (name, shorthand, "@k" inline) or action → { steps, problems }. */
  function resolveKey(a) {
    if (typeof a === 'string' && /^@\d+$/.test(a)) a = inline[+a.slice(1)];
    return resolveAction(a, ctl.slides[ctl.index], ctl.deck);
  }

  /** Canonical id of equipment ("P1") or a sub-device ("P1:igbt"), or null. */
  function canon(ref) {
    if (!ref || ref === 'overview' || !ctl.station) return null;
    const m = ctl.station.model;
    if (m.get(ref)) return String(ref);
    if (String(ref).includes(':')) return m.resolvePart(ref)?.ref || null;
    for (const e of m.equipment.values()) if (e.type === ref) return e.id;
    return null;
  }

  /** Remembers on every link and button what it points at, for relate(). */
  function targetsOf(scope = root) {
    scope.querySelectorAll('[data-pgl-do]').forEach((el) => {
      el._pglT = actionTargets(resolveKey(el.dataset.pglDo).steps).map(canon).filter(Boolean);
    });
  }

  /** The model and the text are related: words and buttons that point at the selected equipment or sub-device light up. */
  function relate() {
    const st = ctl.station;
    if (!st) return;
    const sel = st.selectedPart || st.selected || null;
    const base = sel ? sel.replace(/#\d+$/, '') : null;
    root.querySelectorAll('[data-pgl-do]').forEach((el) => {
      // only links and buttons about one thing (a tour that visits many is not "about" each of them)
      if (!el._pglT) el._pglT = actionTargets(resolveKey(el.dataset.pglDo).steps).map(canon).filter(Boolean); // drawn again (a diagram)
      const t = [...new Set(el._pglT)];
      el.classList.toggle('is-hit', !!sel && t.length === 1 && (t[0] === sel || t[0] === base));
    });
  }

  /** Marks what ran: the pressed button in its row, the clicked link. */
  function markSource(src, action) {
    let els = [];
    if (src && src.nodeType === 1) els = [src];
    else if (typeof action === 'string') els = [...root.querySelectorAll('[data-pgl-do]')].filter((el) => el.dataset.pglDo === action);
    for (const el of els) {
      if (el.classList.contains('pgl-link')) {
        root.querySelectorAll('.pgl-link.is-on').forEach((x) => x.classList.remove('is-on'));
        el.classList.add('is-on');
      } else if (el.matches('[aria-pressed]')) {
        const row = el.closest('[data-toggle]');
        if (row && row.dataset.toggle === 'no') continue;
        (row || el.parentElement).querySelectorAll('[aria-pressed]').forEach((x) => x.setAttribute('aria-pressed', String(x === el)));
      }
    }
  }

  /**
   * Runs an action: a name from "actions", a shorthand ("explode:P1"), a step
   * object or a list of them. A new action (or slide) stops a running one.
   * @param {object} [o] { source: element | 'step' | 'enter' | 'pick' | 'api', instant: no waits, no camera flights }
   * @returns {Promise<boolean>} false when the action is unknown or was stopped
   */
  function run(action, o = {}) {
    if (!ctl.station) return Promise.resolve(false);
    const r = resolveKey(action);
    if (r.problems.length) console.warn('[power-grid-library] action ' + JSON.stringify(action) + ': ' + r.problems.join('; '));
    if (!r.steps.length) return Promise.resolve(false);
    const my = ++runId;
    markSource(o.source, action);
    const after = () => { renderLive(true); pushLive(true); relate(); };
    if (o.instant) {
      for (const st of r.steps) if (st.wait == null && my === runId) applyStep(st, true);
      after();
      return Promise.resolve(my === runId);
    }
    busy = true;
    return (async () => {
      for (const st of r.steps) {
        if (my !== runId) return false;
        if (st.wait != null) {
          await new Promise((res) => setTimeout(res, Math.min(30, Math.max(0, Number(st.wait) || 0)) * 1000));
          continue;
        }
        applyStep(st, false);
        if (my === runId) after();
      }
      if (my === runId) busy = false;
      return my === runId;
    })();
  }

  /** One action step: the slide fields it has change the model; the verbs do the rest. */
  function applyStep(st, instant) {
    const sim = ctl.station.sim;
    if (st.reset) resetSlide();
    const patch = {};
    for (const k of STATE_KEYS) if (k in st) patch[k] = st[k];
    if (Object.keys(patch).length) applyPatch(patch, instant);
    for (const how of ['open', 'close', 'toggle']) if (st[how] != null) for (const b of [st[how]].flat()) breaker(String(b), how);
    if (st.soc != null) { sim.setSOC(Math.max(0, Math.min(100, Number(st.soc))) / 100); socSet = st.soc; }
    if (st.highlight) highlight(st.highlight, instant);
    if (st.pulse) { highlight(st.pulse, instant); pulse(); }
    if (st.card) { const c = canon(st.card); if (c) picked = c; }
    if (st.say != null) sayCaption(st.say, st.box);
    if (st.set != null && typeof st.set === 'object') for (const [name, v] of Object.entries(st.set)) setDiagram(name, Number(v));
    if (st.mark != null) for (const x of [st.mark].flat()) markDiagram(String(x));
    if (st.show != null) for (const id of [st.show].flat()) showBlock(id, true);
    if (st.hide != null) for (const id of [st.hide].flat()) showBlock(id, false);
    root.dispatchEvent(new CustomEvent('pgl-action', { detail: { step: st, slide: ctl.index } }));
    if (st.go != null) {
      const g = st.go;
      go(g === 'next' ? ctl.index + 1 : g === 'prev' ? ctl.index - 1 : Number(g) - 1);
    }
  }

  /** Changes part of the slide state (the same fields as a slide) without touching the rest. */
  function applyPatch(p, instant) {
    const st = ctl.station;
    const v = ctl.viewer;
    const next = { ...cur, ...p };
    if ('focus' in p) {
      if (!('view' in p)) delete next.view;
      // a new piece of equipment starts whole unless the step says otherwise
      if (focusId(p.focus) !== focusId(cur.focus)) {
        if (!('parts' in p)) delete next.parts;
        if (!('onlyParts' in p)) delete next.onlyParts;
      }
      // the live card follows the new focus (station, equipment or sub-device)
      if (!('live' in p) && !Array.isArray(cur.live)) next.live = 'auto';
    }
    cur = next;
    picked = null;
    const c = {};
    if ('mode' in p) { c.mode = p.mode; if (!('strategy' in p)) c.strategy = 'manual'; }
    if ('strategy' in p) c.strategy = p.strategy;
    if ('powerPct' in p) c.powerMW = (ratedMW * Number(p.powerPct)) / 100;
    if ('speed' in p) c.speed = Number(p.speed);
    if (Object.keys(c).length) { st.setControl(c); markMode(); }
    if ('openBreakers' in p) setOpened(new Set((p.openBreakers || []).filter((b) => String(b).includes('.'))));
    if ('labels' in p) st.setLabelsVisible(!!p.labels);
    if ('flow' in p) st.setFlowVisible(!!p.flow);
    else if ('focus' in p && cur.flow == null) st.setFlowVisible(!focusPart(cur.focus));
    if ('data' in p) st.setDataVisible(!!p.data);
    if ('autoRotate' in p) v.controls.autoRotate = !!p.autoRotate;
    if ('lod' in p) st.setLevel(p.lod || 'auto');
    if (['focus', 'parts', 'onlyParts', 'view', 'angle'].some((k) => k in p)) applyView(cur, instant);
    if ('event' in p) {
      if (p.event === 'frequency-drop') {
        if (!('strategy' in p)) { st.setControl({ strategy: 'frequency' }); markMode(); }
        st.sim.triggerFrequencyEvent(0.25);
      } else if (p.event === 'earth-fault') st.sim.triggerEarthFault?.();
    }
  }

  function setOpened(want) {
    const st = ctl.station;
    for (const b of opened) if (!want.has(b)) { const [id, port] = b.split('.'); st.setBreaker(id, port, true); }
    for (const b of want) if (!opened.has(b)) { const [id, port] = b.split('.'); if (st.model.get(id)?.breakers.has(port)) st.setBreaker(id, port, false); }
    opened = want;
    cur.openBreakers = [...want];
  }

  /** open / close / toggle one breaker "ID.port". */
  function breaker(b, how) {
    const st = ctl.station;
    const [id, port] = b.split('.');
    if (!st.model.get(id)?.breakers.has(port)) return;
    const isOpen = !st.sim.isBreakerClosed(id, port);
    const open = how === 'open' || (how === 'toggle' && !isOpen);
    const want = new Set(opened);
    if (open) want.add(b);
    else {
      want.delete(b);
      // opened by a relay (ground fault trip), not by the slide: close it and end the fault
      if (isOpen && !opened.has(b)) {
        const ef = st.sim.earthFault;
        if (ef && ef.id === id && ef.port === port) st.sim.clearEarthFault();
        else st.setBreaker(id, port, true);
      }
    }
    setOpened(want);
  }

  /** Marks equipment or a sub-device without moving the camera; its card shows its values. */
  function highlight(ref, instant) {
    const st = ctl.station;
    const r = st.model.resolvePart(ref);
    applying = true;
    if (r) {
      const id = r.equipment.id;
      if (st.partsMode(id) === 'whole') st.showParts(id, 'inside', { highlight: r.ref, animate: !instant });
      else st.parts.setHighlight(id, r.ref);
      st.select(r.ref);
      picked = r.ref;
    } else {
      const id = focusId(ref);
      if (id) { st.select(id); picked = id; }
    }
    applying = false;
  }

  /** The yellow selection box blinks for about 2 s. */
  function pulse() {
    stopPulse();
    const st = ctl.station;
    let n = 0;
    pulseTimer = setInterval(() => {
      st.selBox.visible = !st.selBox.visible;
      if (++n >= 10) { stopPulse(); st.selBox.visible = !!(st.selected || st.selectedPart); }
    }, 200);
  }

  function stopPulse() {
    if (pulseTimer) clearInterval(pulseTimer);
    pulseTimer = 0;
  }

  /** Writes text (links allowed) into the caption, or into a text / caption block by id. */
  function sayCaption(text, boxId) {
    sayText = String(text ?? '');
    const sel = boxId ? `[data-box="${String(boxId).replace(/["\\]/g, '\\$&')}"]` : '.pgl-unit.pgl-u-caption';
    const el = root.querySelector(sel);
    if (el) {
      const t = el.querySelector('.pgl-ucap, .pgl-utext-t') || el;
      t.innerHTML = t.classList.contains('pgl-utext-t') ? `<p>${rich(sayText)}</p>` : rich(sayText);
      el.hidden = false;
    } else {
      const d = inEl.querySelector('.pgl-say');
      if (d) { d.innerHTML = rich(sayText); d.hidden = !sayText; }
    }
    syncStage();
    targetsOf();
  }

  function showBlock(id, on) {
    root.querySelectorAll(`[data-box="${String(id).replace(/["\\]/g, '\\$&')}"]`).forEach((el) => { el.hidden = !on; });
    syncStage();
  }

  /** The stage card area is shown only when it holds a visible block. */
  function syncStage() {
    const b = $('.pgl-boxes');
    b.hidden = ![...b.children].some((x) => !x.hidden && (x.textContent.trim() || x.querySelector('button, figure')));
  }

  /** Back to the slide as it opened (the click steps already run stay counted). */
  function resetSlide() {
    const s = ctl.slides[ctl.index];
    clearTimeout(timer);
    stopPulse();
    cur = JSON.parse(JSON.stringify(s));
    picked = null;
    sayText = '';
    dgWant = {};
    applyStation(cur, false);
    renderText(s, false);
  }

  /** A click on equipment or a sub-device in the model area runs the slide's on.pick action for it. */
  function onPick(id) {
    const map = ctl.slides[ctl.index]?.on?.pick;
    const c = canon(id);
    if (!map || !c) return;
    const entries = Object.entries(map).map(([k, a]) => [canon(k), a]).filter(([k]) => k);
    const hit = entries.find(([k]) => k === c || k === c.replace(/#\d+$/, '')) || entries.find(([k]) => !k.includes(':') && c.startsWith(k + ':'));
    if (hit) run(hit[1], { source: 'pick' });
  }

  /** Jumps to click step k (0-based): the slide again, the steps before it at once, then step k. */
  function jumpStep(k) {
    const steps = ctl.slides[ctl.index]?.steps || [];
    if (k < 0 || k >= steps.length) return;
    if (k === stepAt) return next();
    go(ctl.index, true);
    for (let j = 0; j < k; j++) run(stepItem(steps[j], j).action, { instant: true, source: 'step' });
    stepAt = k + 1;
    markNav();
    run(stepItem(steps[k], k).action, { source: 'step' });
  }

  /* ---------- diagrams (src/diagrams): drawn by the diagram engine, fed by the station ---------- */

  let dgCache = new WeakMap();
  /** The diagram of a block with the station filled in (from: "station", S: "station"). */
  function diagramOf(b) {
    if (!b || !b.diagram) return null;
    if (!dgCache.has(b)) {
      let d = b.diagram;
      try { d = resolveStationDiagram(b.diagram, ctl.station ? ctl.station.model : null); } catch (e) { console.warn('[power-grid-library] diagram:', e.message); }
      dgCache.set(b, d);
    }
    return dgCache.get(b);
  }

  /** Draws the diagram figures inside el and binds them: clicks on parts → actions, slider → station, live values. */
  function mountDiagrams(el, s) {
    if (!el || !ctl.station) return;
    for (const fig of el.querySelectorAll('figure.pgl-dg')) {
      const unit = fig.closest('[data-k]');
      const b = unit && Array.isArray(s.blocks) ? s.blocks[+unit.dataset.k] : null;
      if (!b || b.type !== 'diagram') continue;
      const spec = diagramOf(b);
      const name = String(b.id ?? b.diagram.id ?? '');
      let h;
      try {
        h = DG.mount(fig, spec, {
          key: (x) => { const a = impliedAction(x, { breakers: brkSet, refs: true }); return a == null ? null : actionKey(a); },
          drive: (k, v) => drive(k, v),
          onDraw: (f) => { targetsOf(f); relate(); },
        });
      } catch (e) {
        console.error('[power-grid-library] diagram ' + name + ':', e);
        continue;
      }
      const g = { name, h, spec, b };
      dgs.push(g);
      const w = dgWant[name];
      if (w && w.x != null) h.set(w.x);
      if (w && w.mark !== undefined) h.mark(w.mark);
    }
    pushLive(true);
  }

  function unmountDiagrams() {
    for (const g of dgs) g.h.destroy();
    dgs = [];
  }

  /** A slider with "drive" changes the station: power in % of rated, or the state of charge in %. */
  function drive(k, v) {
    const st = ctl.station;
    if (!st || !Number.isFinite(v)) return;
    if (k === 'power') {
      // the slider sets how much; the mode stays (idle starts discharging)
      const pct = Math.max(0, Math.min(100, v));
      const m = st.sim.control.mode;
      const mode = m === 'charge' || m === 'discharge' ? m : 'discharge';
      st.setControl({ strategy: 'manual', mode, powerMW: (ratedMW * pct) / 100 });
      cur.mode = mode;
      cur.powerPct = pct;
      markMode();
    } else if (k === 'soc') {
      st.sim.setSOC(Math.max(0, Math.min(100, v)) / 100);
      socSet = v;
    }
    renderLive(true);
    pushLive(true);
  }

  const dgNamed = (name) => dgs.filter((g) => g.name === String(name));

  /** set: moves the slider of a diagram (and the station, when the slider drives it). */
  function setDiagram(name, v) {
    if (!Number.isFinite(v)) return;
    dgWant[name] = { ...dgWant[name], x: v };
    for (const g of dgNamed(name)) {
      g.h.set(v);
      if (g.spec.drive) drive(g.spec.drive, g.h.state().x);
    }
  }

  /** mark: "<diagram>:<part>" highlights one part, "<diagram>" clears. */
  function markDiagram(x) {
    const i = x.indexOf(':');
    const name = i < 0 ? x : x.slice(0, i);
    const part = i < 0 || i === x.length - 1 ? null : x.slice(i + 1);
    dgWant[name] = { ...dgWant[name], mark: part };
    for (const g of dgNamed(name)) g.h.mark(part);
  }

  /** The live values a diagram can show (trend, P-Q dot, single-line state, readouts with "live", sliders with "follow"). */
  function liveValues() {
    const st = ctl.station;
    const sum = st && st.sim.summary;
    if (!sum) return null;
    const breakers = {};
    for (const b of brkSet) { const [id, port] = b.split('.'); breakers[b] = st.sim.isBreakerClosed(id, port); }
    return {
      P: sum.P, Q: sum.Q, S: sum.S, pf: sum.pf ?? NaN, soc: sum.soc * 100, energy: sum.energyMWh, frequency: sum.f, target: sum.target,
      losses: (sum.losses?.total || 0) * 1000, load: ratedMW ? (Math.abs(sum.P) / ratedMW) * 100 : NaN, hour: sum.hour,
      time: performance.now() / 1000, mode: sum.mode, breakers,
    };
  }

  /** Sends the live values to the diagrams (at most 4 times a second unless forced). */
  function pushLive(force) {
    if (!dgs.length || !ctl.station) return;
    const now = performance.now();
    if (!force && now - liveAt < 250) return;
    liveAt = now;
    const v = liveValues();
    if (!v) return;
    for (const g of dgs) g.h.live(v);
  }

  /** Live values in value blocks. */
  function updateValues(sum) {
    const s = ctl.slides[ctl.index];
    if (!s || !Array.isArray(s.blocks)) return;
    root.querySelectorAll('.pgl-u-value').forEach((el) => {
      const b = s.blocks[+el.dataset.k];
      const c = getComponent('value');
      const out = el.querySelector('[data-val]');
      if (b && c && out) out.textContent = c.value(b, { summary: sum });
    });
  }

  /** The step list blocks follow the step counter. */
  function renderSteps() {
    const s = ctl.slides[ctl.index];
    const c = getComponent('steps');
    if (!s || !c) return;
    root.querySelectorAll('.pgl-u-steps').forEach((el) => {
      const b = s.blocks?.[+el.dataset.k];
      if (b) el.innerHTML = c.render(b, unitCtx(s));
    });
  }

  /** What the page shows now, as text (the browser self-check compares it before and after each click). */
  function signature() {
    const st = ctl.station;
    const v = ctl.viewer;
    if (!st) return '';
    const c = st.sim.control;
    const g = v._tween ? v._tween.p1 : v.camera.position;
    const t = v._tween ? v._tween.t1 : v.controls.target;
    const r = (x) => Math.round(x * 4) / 4;
    return JSON.stringify({
      slide: ctl.index,
      step: stepAt,
      focus: cur.focus || null,
      angle: cur.angle || null,
      parts: st.parts.shown.map((id) => `${id}:${st.partsMode(id)}:${JSON.stringify(st.parts.views.get(id)?.highlight || null)}`),
      selected: st.selectedPart || st.selected || null,
      picked,
      mode: c.mode,
      strategy: c.strategy,
      power: Math.round(c.powerMW * 100) / 100,
      speed: c.speed,
      soc: socSet,
      open: [...st.sim.openPorts].sort(),
      labels: st.labels ? st.labels.visible : null,
      flow: st.flow.enabled,
      data: st.flow.showData,
      rotate: v.controls.autoRotate,
      camera: [g.x, g.y, g.z, t.x, t.y, t.z].map(r),
      say: sayText,
      hidden: [...root.querySelectorAll('[data-box]')].filter((x) => x.hidden).map((x) => x.dataset.box),
      live: cur.live || null,
      earthFault: !!st.sim.earthFault,
      frequencyEvent: (st.sim._fEvent ?? -1) >= 0,
      pulse: !!pulseTimer,
      diagrams: dgs.map((g) => [g.name, g.h.state()]),
    });
  }

  ctl.interactions = {
    state: signature,
    busy: () => busy,
    step: () => stepAt,
    jump: jumpStep,
    triggers: () => [...root.querySelectorAll('[data-pgl-do],[data-pgl-step]')],
  };

  function markMode() {
    const m = ctl.station?.sim.control.mode;
    root.querySelectorAll('.pgl-seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
  }

  /* ---------- overlays ---------- */

  function renderGrid() {
    overEl.querySelector('.pgl-cards').innerHTML = ctl.slides
      .map((s, k) => `<button class="pgl-card" data-go="${k}"><small>${k + 1} · ${esc(s.kind)}</small><span>${esc(s.title)}</span></button>`)
      .join('');
  }

  function toggle(el, show) {
    el.hidden = show == null ? !el.hidden : !show;
    return !el.hidden;
  }

  /** Station rules and page check as one line for the ⋯ dialog. */
  function checkReport() {
    const n = ctl.issues?.length || 0;
    const page = n ? ` Page check: ${n} problem${n > 1 ? 's' : ''}: ${ctl.issues.slice(0, 4).join(' ')}${n > 4 ? ' …' : ''}` : ctl.check ? ' Page check: slides, page units and links OK.' : '';
    return { ok: (!ctl.check || ctl.check.ok) && !n, text: ((ctl.check?.text || '') + page).trim() };
  }

  function openData() {
    ta.value = JSON.stringify({ layout: ctl.layout, deck: ctl.deck }, null, 2);
    const r = checkReport();
    say(r.text, r.text ? (r.ok ? 'good' : 'err') : '');
    toggle(dlgEl, true);
  }

  function say(text, cls = '') {
    msgEl.textContent = text;
    msgEl.className = 'pgl-msg ' + cls;
  }

  function toHTML() {
    const rt = document.getElementById('pgl-runtime');
    const runtime = rt && !rt.src ? rt.textContent : null;
    if (!runtime && !rt?.src) throw new Error('The runtime script was not found on this page.');
    return deckShell({ data: { layout: ctl.layout, deck: ctl.deck }, runtime, runtimeSrc: runtime ? undefined : rt.src });
  }

  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  const fileName = (ext) => (ctl.deck?.title || ctl.layout?.name || 'lecture').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + ext;

  function readText(text) {
    const m = /<script type="application\/json" id="pgl-data">([\s\S]*?)<\/script>/.exec(text);
    return m ? JSON.parse(m[1]) : text;
  }

  function showEmpty() {
    if (root.querySelector('.pgl-empty')) return ctl;
    const el = document.createElement('div');
    el.className = 'pgl-empty';
    root.classList.add('is-empty');
    el.innerHTML = `<div>
      <h1>Power grid lecture</h1>
      <p>This file has no station yet. Paste the JSON an AI agent made with power-grid-library ({ "layout", "deck" }, a layout, or a design spec), or one line such as "20 MW / 40 MWh, 138 kV, with a STATCOM".</p>
      <textarea spellcheck="false" aria-label="Station JSON or description" style="width:100%;min-height:200px;font:13px/1.45 ui-monospace,Menlo,Consolas,monospace;background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:10px;padding:10px">{ "powerMW": 20, "energyMWh": 40, "gridKV": 110, "svgMvar": 5 }</textarea>
      <div class="pgl-row"><button class="pgl-btn" type="button">Build the lecture</button><span class="pgl-msg"></span></div>
    </div>`;
    root.querySelector('.pgl-main').appendChild(el);
    const t = el.querySelector('textarea');
    const m = el.querySelector('.pgl-msg');
    el.querySelector('button').addEventListener('click', () => {
      try {
        load(normalizeInput(t.value));
      } catch (e) {
        m.textContent = e.message;
        m.className = 'pgl-msg err';
      }
    });
    return ctl;
  }

  function showError(text) {
    hideError();
    const e = document.createElement('div');
    e.className = 'pgl-err';
    e.textContent = text;
    root.querySelector('.pgl-main').appendChild(e);
  }

  function hideError() {
    root.querySelector('.pgl-err')?.remove();
  }

  /* ---------- input ---------- */

  root.addEventListener('click', (e) => {
    const d = e.target.closest('[data-pgl-do],[data-pgl-step]');
    if (d && root.contains(d)) {
      e.preventDefault();
      e.__pglDone = true; // the action may redraw a diagram and take d out of the page: the document listener must not run it again
      if (d.dataset.pglStep != null) return jumpStep(+d.dataset.pglStep);
      run(d.dataset.pglDo, { source: d });
      return;
    }
    const b = e.target.closest('[data-act],[data-mode],[data-go]');
    if (!b || !root.contains(b)) return;
    if (b.dataset.go != null) { toggle(overEl, false); return go(+b.dataset.go); }
    if (b.dataset.mode) {
      ctl.station?.setControl({ mode: b.dataset.mode, strategy: 'manual' });
      markMode();
      return;
    }
    switch (b.dataset.act) {
      case 'prev': return ctl.prev();
      case 'next': return ctl.next();
      case 'notes': b.setAttribute('aria-pressed', String(toggle(notesEl))); return;
      case 'grid': toggle(overEl); return;
      case 'fs': return fullscreen();
      case 'menu': return ctl.layout ? openData() : undefined;
      case 'close': toggle(dlgEl, false); return;
      case 'apply':
        try {
          load(normalizeInput(ta.value), ctl.index);
          const r = checkReport();
          say('Applied. ' + r.text, r.ok ? 'good' : 'err');
          ta.value = JSON.stringify({ layout: ctl.layout, deck: ctl.deck }, null, 2);
        } catch (err) { say(err.message, 'err'); }
        return;
      case 'html':
        try { download(fileName('.html'), toHTML(), 'text/html'); say('Saved. The file works offline.', 'good'); } catch (err) { say(err.message, 'err'); }
        return;
      case 'copy':
        navigator.clipboard?.writeText(ta.value).then(() => say('Copied.', 'good'), () => { ta.select(); say('Press Ctrl+C (or ⌘C) to copy.', ''); });
        return;
      case 'json':
        download(fileName('.json'), JSON.stringify({ layout: ctl.layout, deck: ctl.deck }, null, 2), 'application/json');
        return;
      default:
    }
  });

  dlgEl.querySelector('input[type=file]').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const v = readText(await f.text());
      ta.value = typeof v === 'string' ? v : JSON.stringify(v, null, 2);
      say('File read. Press Apply.', '');
    } catch (err) { say(err.message, 'err'); }
    e.target.value = '';
  });

  function fullscreen() {
    const d = document;
    if (d.fullscreenElement) d.exitFullscreen?.();
    else (host === d.body ? d.documentElement : root).requestFullscreen?.().catch(() => {});
  }

  const onKey = (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target;
    const tr = (e.key === 'Enter' || e.key === ' ') && t?.closest?.('[data-pgl-do],[data-pgl-step]');
    if (tr) { e.preventDefault(); if (typeof tr.click === 'function') tr.click(); else tr.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); return; } // parts of a diagram are SVG: no click()
    if (t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (!ctl.station) return;
    const k = e.key;
    if (k === 'Escape') { toggle(overEl, false); toggle(dlgEl, false); return; }
    if (!dlgEl.hidden) return;
    if (k === 'ArrowRight' || k === 'PageDown' || k === ' ' || k === 'ArrowDown') { e.preventDefault(); ctl.next(); }
    else if (k === 'ArrowLeft' || k === 'PageUp' || k === 'ArrowUp') { e.preventDefault(); ctl.prev(); }
    else if (k === 'Home') { e.preventDefault(); go(0); }
    else if (k === 'End') { e.preventDefault(); go(ctl.slides.length - 1); }
    else if (k === 'n' || k === 'N') $('[data-act=notes]').click();
    else if (k === 'g' || k === 'G') toggle(overEl);
    else if (k === 'f' || k === 'F') fullscreen();
  };
  if (opt.keyboard) window.addEventListener('keydown', onKey);

  // elements of the host page outside the deck can run actions too: <button data-pgl-do="explode:P1">
  const onDocClick = (e) => {
    const el = e.target?.closest?.('[data-pgl-do]');
    if (!el || e.__pglDone || root.contains(el)) return;
    e.preventDefault();
    run(el.dataset.pglDo, { source: el });
  };
  if (typeof document !== 'undefined') document.addEventListener('click', onDocClick);

  let touch = null;
  const textEl = $('.pgl-text');
  textEl.addEventListener('touchstart', (e) => { touch = [e.touches[0].clientX, e.touches[0].clientY]; }, { passive: true });
  textEl.addEventListener('touchend', (e) => {
    if (!touch) return;
    const dx = e.changedTouches[0].clientX - touch[0];
    const dy = e.changedTouches[0].clientY - touch[1];
    touch = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) (dx < 0 ? ctl.next : ctl.prev)();
  });

  const onHash = () => {
    const m = /#slide-(\d+)/.exec(location.hash);
    if (m && ctl.station && +m[1] - 1 !== ctl.index) go(+m[1] - 1);
  };
  if (opt.hash) window.addEventListener('hashchange', onHash);

  function dispose() {
    clearTimeout(timer);
    clearTimeout(enterTimer);
    stopPulse();
    runId++;
    document.removeEventListener('click', onDocClick);
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('hashchange', onHash);
    unmountDiagrams();
    ctl.station?.dispose();
    ctl.viewer?.dispose();
    root.remove();
  }

  let start = opt.start ?? 0;
  if (opt.hash && typeof location !== 'undefined') {
    const m = /#slide-(\d+)/.exec(location.hash);
    if (m) start = +m[1] - 1;
  }
  try {
    load(data, start);
  } catch (e) {
    console.error(e);
    if (!ctl.station) {
      showEmpty();
      showError(e.message);
    }
  }
  return ctl;
}

/** Mounts the deck described by <script type="application/json" id="pgl-data"> (exported files). */
export function autoMount() {
  const el = document.getElementById('pgl-data');
  if (!el || el.dataset.mounted) return null;
  el.dataset.mounted = '1';
  let data = null;
  try {
    data = JSON.parse(el.textContent || 'null');
  } catch (e) {
    console.error('[power-grid-library] could not read #pgl-data:', e);
  }
  return mountDeck(document.body, data);
}

if (typeof document !== 'undefined' && document.getElementById) {
  const run = () => autoMount();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run, { once: true });
  else run();
}
