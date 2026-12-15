/**
 * Dispatching engine, the part without a browser: how the page components
 * (text, lists, buttons, step lists, see ./registry.js) and clicks on the 3D
 * model are bound to actions on the model, and the checks of those bindings.
 * The browser part (running the actions) is in src/agent/deck-runtime.js; both
 * read the same declarations from the deck JSON, so an AI agent writes data,
 * never code.
 *
 * In a slide:
 *   bullets, body, text and list blocks:  "The [IGBT bridge](P1:igbt) makes AC when [discharging](discharge)."
 *   blocks:   [{ "type": "buttons", "items": [{ "label": "Exploded", "do": "explode:P1" }] },
 *              { "type": "text", "id": "why", "title": "Why?", "text": "…", "at": "stage" }]
 *   actions:  { "tour": ["focus:P1:dc-link", "wait:2", "focus:P1:igbt", "wait:2", "reset"] }
 *   steps:    [{ "label": "DC in", "do": "focus:P1:dc-switch" }, …]   (→ runs a step before the next slide, like PPT animations)
 *   on:       { "enter": "tour", "pick": { "P1:igbt": "say:This is the IGBT bridge." } }
 * In the deck: actions shared by all slides.
 *
 * An action is a named action, an action step object, a list of steps, or a
 * shorthand string ("explode:P1", "mode:charge", "open:SWG.f1", several joined with ";").
 */
import { StationModel } from '../core/model.js';
import { getComponent, blockSchema } from './registry.js';
import { K, elementsOf } from '../diagrams/registry.js';
import { resolveStationDiagram } from '../diagrams/station.js';

/** Slide fields that an action step may change (same meaning as on a slide). */
export const STATE_KEYS = ['focus', 'parts', 'onlyParts', 'view', 'angle', 'mode', 'strategy', 'powerPct', 'speed', 'openBreakers', 'event', 'live', 'labels', 'flow', 'data', 'autoRotate', 'lod'];

/** Every field of an action step, with what it does (for the schema and the docs). */
export const STEP_FIELDS = {
  focus: { type: 'string', description: 'Fly the camera to "overview", an equipment id or type, or a sub-device "P1:igbt" and select it (like a slide focus). A sub-device focus shows the inside of its equipment.' },
  parts: { type: 'string', enum: ['whole', 'inside', 'exploded'], description: 'How the focused equipment is drawn: whole, inside (see-through shell), exploded (sub-devices move apart, animated).' },
  onlyParts: { type: 'array', items: { type: 'string' }, description: 'With inside / exploded: draw only these part ids.' },
  angle: { type: 'string', enum: ['iso', 'front', 'side', 'back', 'top'], description: 'Camera angle on the focus: iso (default), front, side, back or top.' },
  view: { type: 'object', description: 'Exact camera { "position": [x,y,z], "target": [x,y,z] } in meters.' },
  highlight: { type: 'string', description: 'Highlight equipment or a sub-device ("P1:igbt") without moving the camera: the others are dimmed and its card shows its live values.' },
  pulse: { type: 'string', description: 'Like highlight, and the yellow selection box blinks for 2 s (draws the eye).' },
  card: { type: 'string', description: 'Show the live-value card of equipment or a sub-device.' },
  mode: { type: 'string', enum: ['charge', 'idle', 'discharge'], description: 'Operating mode (live values and power flow change).' },
  strategy: { type: 'string', enum: ['manual', 'time-shift', 'frequency'], description: 'EMS strategy.' },
  powerPct: { type: 'number', minimum: 0, maximum: 100, description: 'Power in % of the rated power.' },
  soc: { type: 'number', minimum: 0, maximum: 100, description: 'Set the state of charge of every battery, in %.' },
  speed: { type: 'number', minimum: 0, description: 'Simulated seconds per real second.' },
  open: { description: 'Open a breaker ("SWG.f1") or a list of them.' },
  close: { description: 'Close a breaker ("SWG.f1") or a list of them.' },
  toggle: { description: 'Open a closed breaker or close an open one ("SWG.f1").' },
  openBreakers: { type: 'array', items: { type: 'string' }, description: 'Exactly these breakers open, the others closed.' },
  event: { type: 'string', enum: ['frequency-drop', 'earth-fault'], description: 'Start a grid frequency dip (switches the EMS to frequency response) or a ground fault on a MV feeder (needs a grounded MV neutral: the main transformer\'s neutral reactor or a grounding-transformer).' },
  live: { description: 'What the live-value card shows: auto, station, equipment, part, none, or station keys ["P","soc",…].' },
  labels: { type: 'boolean', description: 'Equipment labels and callouts on / off.' },
  flow: { type: 'boolean', description: 'Animated power flow on / off.' },
  data: { type: 'boolean', description: 'EMS data links on / off.' },
  autoRotate: { type: 'boolean', description: 'Slow rotation on / off.' },
  lod: { type: 'string', enum: ['auto', 'high', 'medium', 'low'] },
  say: { type: 'string', description: 'Write this text (links allowed) in the slide\'s caption, or in the block (text box, caption) named by "box".' },
  box: { type: 'string', description: 'With say: the id of the block to write into.' },
  show: { description: 'Show a block (its id) or a list of them.' },
  hide: { description: 'Hide a block (its id) or a list of them.' },
  go: { description: 'Go to a slide: its number (1 = first), "next" or "prev".' },
  wait: { type: 'number', minimum: 0, maximum: 30, description: 'Pause the sequence for this many seconds (animations, tours).' },
  reset: { type: 'boolean', description: 'Back to the slide as it opened (camera, sub-devices, mode, breakers, blocks).' },
  set: { type: 'object', description: 'Move the slider of diagrams on this slide: { "<diagram id>": value } (the value in the slider\'s unit; a chart slider takes the point number from 0). Shorthand "set:<id>=<value>".' },
  mark: { description: 'Highlight one part of a diagram on this slide (a node, line, bar, vector or series) and dim the rest: "<diagram id>:<part id>"; "<diagram id>" alone clears it. A list marks in several diagrams. Shorthand "mark:<id>:<part>".' },
  do: { type: 'string', description: 'Run another named action here.' },
};

const STEP_SCHEMA = { type: 'object', properties: STEP_FIELDS, additionalProperties: false, description: 'One action step: one or more fields, applied together.' };
/** JSON Schema of an action: a name or shorthand, a step, or a list of them. */
export const ACTION_SCHEMA = {
  description: 'An action: the name of an action in "actions", a shorthand string such as "explode:P1" or "mode:charge;focus:B1", a step object, or a list of steps and names run in order.',
  anyOf: [{ type: 'string' }, STEP_SCHEMA, { type: 'array', items: { anyOf: [{ type: 'string' }, STEP_SCHEMA] } }],
};

/** New slide fields of the dispatching engine (added to the deck schema). */
export function interactionSlideSchema() {
  return {
  angle: STEP_FIELDS.angle,
  blocks: { type: 'array', items: blockSchema(), description: 'Page components from the component library (pgl_components): text boxes, lists, button rows, captions, live values, step lists. In the text panel after the slide text, or over the model area (at: "stage").' },
  actions: { type: 'object', additionalProperties: ACTION_SCHEMA, description: 'Named actions of this slide, used by text links [words](name), buttons, steps and "on".' },
  steps: {
    type: 'array',
    items: { anyOf: [{ type: 'object', properties: { label: { type: 'string' }, do: ACTION_SCHEMA }, required: ['label', 'do'], additionalProperties: false }, ACTION_SCHEMA] },
    description: 'Click steps: each → (or Next) runs the next one before the slide changes, like animations in PowerPoint; ← undoes one. { "label", "do" } items show in a step list block.',
  },
  on: {
    type: 'object',
    description: 'Triggers that are not clicks on text: "enter" runs when the slide opens; "pick" maps equipment or sub-devices ("P1:igbt") to the action that runs when the viewer clicks it in the 3D model.',
    properties: { enter: ACTION_SCHEMA, pick: { type: 'object', additionalProperties: ACTION_SCHEMA } },
    additionalProperties: false,
  },
  };
}

/** A click step as { label, action } (steps are actions, or { label, do }). */
export function stepItem(x, k = 0) {
  if (x && typeof x === 'object' && !Array.isArray(x) && 'label' in x) return { label: String(x.label), action: x.do };
  return { label: typeof x === 'string' ? x : `Step ${k + 1}`, action: x };
}

/* ---------- text links ---------- */

const LINK = /\[([^[\]\n]+)\]\(([^()\n]+)\)/g;

/** Splits text with links "[words](action)" into [{ text }, { text, act }]. */
export function parseLinks(text) {
  const s = String(text ?? '');
  const out = [];
  let last = 0;
  for (const m of s.matchAll(LINK)) {
    if (m.index > last) out.push({ text: s.slice(last, m.index) });
    out.push({ text: m[1], act: m[2].trim() });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ text: s.slice(last) });
  return out;
}

/** The text as the reader sees it (links without their markup). */
export const plainText = (text) => String(text ?? '').replace(LINK, '$1');

/** Links in a text: [{ text, act }]. */
export const linksOf = (text) => parseLinks(text).filter((x) => x.act != null);

/* ---------- actions ---------- */

const BARE = {
  charge: { mode: 'charge' }, discharge: { mode: 'discharge' }, idle: { mode: 'idle' },
  reset: { reset: true }, next: { go: 'next' }, prev: { go: 'prev' },
  explode: { parts: 'exploded' }, exploded: { parts: 'exploded' }, inside: { parts: 'inside' }, whole: { parts: 'whole' },
  overview: { focus: 'overview' },
};
const ONOFF = { on: true, true: true, yes: true, show: true, 1: true, off: false, false: false, no: false, hide: false, 0: false };
const num = (x) => (x === '' || x == null || Number.isNaN(Number(String(x).replace(/%$/, ''))) ? x : Number(String(x).replace(/%$/, '')));
const flag = (x) => (String(x).toLowerCase() in ONOFF ? ONOFF[String(x).toLowerCase()] : x);

/** One shorthand ("explode:P1", "mode:charge", "P1:igbt") as a step object. */
function shortStep(x) {
  const lower = x.toLowerCase();
  if (BARE[lower]) return { ...BARE[lower] };
  const i = x.indexOf(':');
  if (i < 0) return { focus: x };
  const verb = x.slice(0, i).trim().toLowerCase();
  const arg = x.slice(i + 1).trim();
  switch (verb) {
    case 'focus': return { focus: arg };
    case 'explode': case 'exploded': return arg ? { focus: arg, parts: 'exploded' } : { parts: 'exploded' };
    case 'inside': return arg ? { focus: arg, parts: 'inside' } : { parts: 'inside' };
    case 'whole': return arg ? { focus: arg, parts: 'whole' } : { parts: 'whole' };
    case 'highlight': case 'pulse': case 'card': case 'open': case 'close': case 'toggle': case 'show': case 'hide': case 'event': case 'say': case 'do':
      return { [verb]: arg };
    case 'mode': case 'strategy': case 'live': case 'lod': return { [verb]: arg.toLowerCase() };
    case 'angle': case 'camera': return { angle: arg.toLowerCase() };
    case 'power': return { powerPct: num(arg) };
    case 'soc': case 'speed': case 'wait': return { [verb]: num(arg) };
    case 'go': case 'slide': return { go: /^\d+$/.test(arg) ? Number(arg) : arg.toLowerCase() };
    case 'labels': case 'flow': case 'data': return { [verb]: flag(arg) };
    case 'set': {
      const m = /^([^=]+)=(.*)$/.exec(arg);
      return m ? { set: { [m[1].trim()]: num(m[2].trim()) } } : { set: arg };
    }
    case 'mark': return { mark: arg };
    case 'rotate': case 'autorotate': return { autoRotate: flag(arg) };
    default: return { focus: x }; // "P1:igbt", "pcs:igbt": a sub-device to focus
  }
}

/** Shorthand string → steps. Several steps are joined with ";". */
export function parseShorthand(s) {
  return String(s).split(';').map((x) => x.trim()).filter(Boolean).map(shortStep);
}

/**
 * Resolves an action to a flat list of step objects: names are looked up in
 * the slide's actions, then the deck's, then read as shorthand; "do" runs
 * other named actions. Problems (unknown names, loops) are collected.
 * @returns {{ steps: object[], problems: string[] }}
 */
export function resolveAction(action, slide, deck, _depth = 0, _seen = []) {
  const steps = [];
  const problems = [];
  const add = (r) => { steps.push(...r.steps); problems.push(...r.problems); };
  if (action == null || action === '') { problems.push('empty action'); return { steps, problems }; }
  if (_depth > 8) { problems.push(`actions call each other too deeply (${_seen.join(' → ')})`); return { steps, problems }; }
  if (Array.isArray(action)) {
    for (const a of action) add(resolveAction(a, slide, deck, _depth + 1, _seen));
    return { steps, problems };
  }
  if (typeof action === 'object') {
    const { do: d, ...rest } = action;
    if (Object.keys(rest).length) steps.push(rest);
    if (d != null) add(resolveAction(String(d), slide, deck, _depth + 1, _seen));
    return { steps, problems };
  }
  const key = String(action).trim().replace(/^#/, '');
  const named = slide?.actions && Object.hasOwn(slide.actions, key) ? slide.actions[key] : deck?.actions && Object.hasOwn(deck.actions, key) ? deck.actions[key] : undefined;
  if (named !== undefined) {
    if (_seen.includes(key)) { problems.push(`action "${key}" runs itself (${[..._seen, key].join(' → ')})`); return { steps, problems }; }
    add(resolveAction(named, slide, deck, _depth + 1, [..._seen, key]));
    return { steps, problems };
  }
  for (const st of parseShorthand(key)) {
    if (st.do != null) add(resolveAction(st.do, slide, deck, _depth + 1, _seen));
    else steps.push(st);
  }
  return { steps, problems };
}

/** Equipment and sub-device references an action points at (focus, highlight, pulse, card). */
export function actionTargets(steps) {
  const out = [];
  for (const st of steps || []) for (const k of ['focus', 'highlight', 'pulse', 'card']) if (typeof st[k] === 'string' && st[k] !== 'overview') out.push(st[k]);
  return out;
}

/**
 * Every trigger of a slide: [{ kind, where, label, action }] (text links,
 * buttons, steps, enter, pick, and links in text that actions write with "say").
 */
export function slideTriggers(s, deck = null) {
  const out = [];
  const texts = [...(Array.isArray(s.bullets) ? s.bullets : []).map((b, k) => [`bullet ${k + 1}`, b]), ['body', s.body]];
  for (const [where, t] of texts) for (const l of linksOf(t)) out.push({ kind: 'link', where, label: l.text, action: l.act });
  (Array.isArray(s.blocks) ? s.blocks : []).forEach((b, k) => {
    const c = b && getComponent(b.type);
    if (!c) return;
    for (const t of c.triggers(b) || []) out.push({ ...t, where: `block ${k + 1} (${b.type}${b.id ? ` "${b.id}"` : ''}), ${t.where}` });
  });
  (Array.isArray(s.steps) ? s.steps : []).forEach((x, k) => {
    const it = stepItem(x, k);
    out.push({ kind: 'step', where: `step ${k + 1}`, label: it.label, action: it.action });
  });
  if (s.on?.enter != null) out.push({ kind: 'enter', where: 'on.enter', label: 'when the slide opens', action: s.on.enter });
  for (const [ref, a] of Object.entries(s.on?.pick && typeof s.on.pick === 'object' ? s.on.pick : {})) out.push({ kind: 'pick', where: `on.pick "${ref}"`, label: ref, action: a, ref });
  // links in text that actions write ("say"), two levels deep
  const seen = new Set();
  const said = [];
  const scan = (action, where) => {
    for (const st of resolveAction(action, s, deck).steps) {
      if (!st || typeof st.say !== 'string') continue;
      for (const l of linksOf(st.say)) {
        const k = `${l.text}|${l.act}`;
        if (seen.has(k)) continue;
        seen.add(k);
        said.push({ kind: 'link', where: `text said by ${where}`, label: l.text, action: l.act });
      }
    }
  };
  for (const t of out) scan(t.action, t.where);
  for (const [name, a] of Object.entries(s.actions && typeof s.actions === 'object' ? s.actions : {})) scan(a, `action "${name}"`);
  for (const t of [...said]) scan(t.action, t.where);
  return [...out, ...said];
}

/** Counts of interactive elements in a deck. */
export function interactionCounts(deck) {
  const c = { links: 0, buttons: 0, diagrams: 0, blocks: 0, steps: 0, picks: 0, enters: 0, slides: 0 };
  for (const s of deck?.slides || []) {
    const t = slideTriggers(s, deck);
    c.links += t.filter((x) => x.kind === 'link').length;
    c.buttons += t.filter((x) => x.kind === 'button').length;
    c.diagrams += t.filter((x) => x.kind === 'diagram').length;
    c.steps += t.filter((x) => x.kind === 'step').length;
    c.picks += t.filter((x) => x.kind === 'pick').length;
    c.enters += t.filter((x) => x.kind === 'enter').length;
    c.blocks += Array.isArray(s.blocks) ? s.blocks.length : 0;
    if (t.length || (Array.isArray(s.blocks) && s.blocks.length)) c.slides++;
  }
  c.total = c.links + c.buttons + c.diagrams + c.steps + c.picks + c.enters;
  return c;
}

/* ---------- checks ---------- */

const LIVE_KEYS = ['P', 'Q', 'pf', 'soc', 'energy', 'losses', 'frequency', 'clock', 'target'];

/** What a reference names in a station: { equipment, part } or { error }. */
function refInfo(m, ref) {
  if (m == null) return {};
  const r = String(ref);
  if (r === 'overview') return { overview: true };
  if (m.get(r)) return { equipment: m.get(r) };
  const byType = [...m.equipment.values()].find((e) => e.type === r);
  if (byType) return { equipment: byType };
  if (r.includes(':')) {
    const p = m.resolvePart(r);
    if (p) return { equipment: p.equipment, part: p.part };
    const [eid, rest] = r.split(/:(?=[^:]*$)/);
    const e = m.get(eid) || [...m.equipment.values()].find((x) => x.type === eid);
    return { error: e ? `${e.id} (${e.type}) has no sub-device "${(rest || '').replace(/#.*/, '')}" (its parts: ${e.parts.map((x) => x.id).join(', ') || 'none'})` : `"${eid}" is not an equipment id or type in this station` };
  }
  return { error: `"${r}" is not an action name, an equipment id or type, or a sub-device in this station` };
}

/**
 * Checks the interactive parts of a deck against a station: every text link,
 * button, step and trigger resolves to known action steps that point at
 * equipment, sub-devices, breakers, text boxes and slides that exist.
 * With layout null only the form is checked.
 * @returns {string[]} readable problems ("Slide 3, button 2 "Explode": …")
 */
export function checkInteractions(deck, layout) {
  const out = [];
  if (!deck || !Array.isArray(deck.slides)) return out;
  let m = null;
  if (layout) {
    try { m = layout instanceof StationModel ? layout : new StationModel(layout); } catch { m = null; }
  }
  const n = deck.slides.length;
  const listOf = (v) => (Array.isArray(v) ? v : [v]);
  const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  if (deck.actions != null && !isObj(deck.actions)) out.push('Deck: "actions" must be an object { name: action }.');

  deck.slides.forEach((s, i) => {
    const N = `Slide ${i + 1}`;
    const blocks = Array.isArray(s.blocks) ? s.blocks.filter(isObj) : [];
    const boxIds = new Set(blocks.map((b) => b.id).filter((x) => x != null));
    const sayIds = new Set(blocks.filter((b) => ['text', 'caption'].includes(b.type)).map((b) => b.id).filter((x) => x != null));
    // diagrams of the slide by name (block id, else diagram id): their slider and their parts
    const diagrams = new Map();
    for (const b of blocks) {
      if (b.type !== 'diagram' || !isObj(b.diagram)) continue;
      let d = b.diagram;
      let unresolved = false;
      // ready-made diagrams ("use") are filled in with or without the station; from: "station" needs it
      try { d = resolveStationDiagram(d, m || null) || d; } catch { unresolved = true; /* the diagram check reports it */ }
      const name = b.id ?? d.id ?? b.diagram.id;
      if (name == null) continue;
      diagrams.set(String(name), { slider: K.sliderOf(d), parts: elementsOf(d).filter((e) => e.id != null).map((e) => String(e.id)), kind: d.kind, unresolved: unresolved || ((b.diagram.from === 'station' || d.from === 'station') && !m) });
    }
    const dgNames = () => [...diagrams.keys()].join(', ') || 'none (give a diagram block an "id")';
    if (s.steps != null && !Array.isArray(s.steps)) out.push(`${N}: "steps" must be a list.`);
    if (s.actions != null && !isObj(s.actions)) out.push(`${N}: "actions" must be an object { name: action }.`);
    if (s.on != null && (!isObj(s.on) || Object.keys(s.on).some((k) => !['enter', 'pick'].includes(k)))) out.push(`${N}: "on" may only have "enter" and "pick".`);
    if (s.angle != null && !STEP_FIELDS.angle.enum.includes(s.angle)) out.push(`${N}: "angle" must be ${STEP_FIELDS.angle.enum.join(', ')}.`);
    const slideFocus = s.focus && s.focus !== 'overview' ? refInfo(m, s.focus) : {};

    const stepProblems = (st, ctx) => {
      const p = [];
      if (!isObj(st)) return [`step ${JSON.stringify(st)} is not an object`];
      const keys = Object.keys(st);
      if (!keys.length) p.push('empty step');
      for (const k of keys) if (!STEP_FIELDS[k] && k !== 'do') p.push(`unknown field "${k}" (known: ${Object.keys(STEP_FIELDS).join(', ')})`);
      for (const k of ['focus', 'highlight', 'pulse', 'card']) {
        if (st[k] == null) continue;
        if (typeof st[k] !== 'string') { p.push(`"${k}" must be a string`); continue; }
        if (k !== 'focus' && st[k] === 'overview') { p.push(`"${k}": "overview" is not one piece of equipment`); continue; }
        const r = refInfo(m, st[k]);
        if (r.error) p.push(r.error);
      }
      let fe = null;
      if (typeof st.focus === 'string') fe = refInfo(m, st.focus).equipment || null;
      else fe = ctx.focus?.equipment || null;
      if (st.parts != null) {
        if (!['whole', 'inside', 'exploded'].includes(st.parts)) p.push('"parts" must be whole, inside or exploded');
        else if (m && st.parts !== 'whole' && !fe && !st.focus) p.push(`"parts": "${st.parts}" needs a focus on one piece of equipment (add "focus" to the step, or use "explode:<id>")`);
        else if (m && st.parts !== 'whole' && fe && !fe.parts.length) p.push(`${fe.id} (${fe.type}) has no sub-devices, so "parts": "${st.parts}" shows nothing`);
      }
      if (st.onlyParts != null) {
        if (!Array.isArray(st.onlyParts)) p.push('"onlyParts" must be a list of part ids');
        else if (fe) for (const x of st.onlyParts) if (!fe.part(x)) p.push(`${fe.type} has no sub-device "${x}"`);
      }
      const en = (k) => { if (st[k] != null && !STEP_FIELDS[k].enum.includes(st[k])) p.push(`"${k}" must be ${STEP_FIELDS[k].enum.join(', ')} (got "${st[k]}")`); };
      ['mode', 'strategy', 'event', 'angle', 'lod'].forEach(en);
      if (m && st.event === 'earth-fault' && !m.mvNeutrals().length) p.push('"earth-fault" needs a grounded MV neutral in the station (a grounding-transformer, or a main transformer with lvNeutral "reactor" or "resistor")');
      const range = (k, lo, hi) => { if (st[k] != null && !(typeof st[k] === 'number' && st[k] >= lo && st[k] <= hi)) p.push(`"${k}" must be a number from ${lo} to ${hi} (got ${JSON.stringify(st[k])})`); };
      range('powerPct', 0, 100); range('soc', 0, 100); range('speed', 0, 100000); range('wait', 0, 30);
      for (const k of ['labels', 'flow', 'data', 'autoRotate', 'reset']) if (st[k] != null && typeof st[k] !== 'boolean') p.push(`"${k}" must be true or false (got ${JSON.stringify(st[k])})`);
      for (const k of ['open', 'close', 'toggle', 'openBreakers']) {
        if (st[k] == null) continue;
        for (const b of listOf(st[k])) {
          const [id, port] = String(b).split('.');
          const e = m?.get(id);
          if (m && (!e || !e.breakers.has(port))) p.push(`"${b}" is not a breaker of this station${e ? ` (${e.id} has ${[...e.breakers].map((x) => `${e.id}.${x}`).join(', ') || 'none'})` : ''}`);
        }
      }
      for (const k of ['show', 'hide']) if (st[k] != null) for (const b of listOf(st[k])) if (!boxIds.has(b)) p.push(`"${k}": no block with the id "${b}" on this slide (ids: ${[...boxIds].join(', ') || 'none'})`);
      if (st.box != null && !sayIds.has(st.box)) p.push(`"box": no text or caption block "${st.box}" on this slide`);
      if (st.box != null && st.say == null) p.push('"box" goes with "say"');
      if (st.say != null && typeof st.say !== 'string') p.push('"say" must be text');
      if (st.go != null) {
        const g = st.go;
        if (!(g === 'next' || g === 'prev' || (Number.isInteger(g) && g >= 1 && g <= n))) p.push(`"go" must be a slide number from 1 to ${n}, "next" or "prev" (got ${JSON.stringify(g)})`);
      }
      if (st.live != null) {
        const okLive = ['auto', 'station', 'equipment', 'part', 'none'].includes(st.live) || (Array.isArray(st.live) && st.live.every((x) => LIVE_KEYS.includes(x)));
        if (!okLive) p.push(`"live" must be auto, station, equipment, part, none or a list of ${LIVE_KEYS.join(' ')}`);
      }
      if (st.view != null && !(isObj(st.view) && Array.isArray(st.view.position) && Array.isArray(st.view.target))) p.push('"view" must be { "position": [x,y,z], "target": [x,y,z] }');
      if (st.set != null) {
        if (!isObj(st.set) || !Object.keys(st.set).length) p.push('"set" must be { "<diagram id>": value } (shorthand "set:<id>=<value>")');
        else {
          for (const [name, v] of Object.entries(st.set)) {
            const dg = diagrams.get(String(name));
            if (!dg) { p.push(`"set": no diagram "${name}" on this slide (diagrams: ${dgNames()})`); continue; }
            if (!dg.slider) { p.push(`"set": the diagram "${name}" has no slider (give it "x")`); continue; }
            if (!(typeof v === 'number' && Number.isFinite(v))) p.push(`"set": the value for "${name}" must be a number (got ${JSON.stringify(v)})`);
            else if (v < dg.slider.min || v > dg.slider.max) p.push(`"set": ${v} is outside the slider of "${name}" (${dg.slider.min} to ${dg.slider.max})`);
          }
        }
      }
      if (st.mark != null) {
        for (const x of listOf(st.mark)) {
          if (typeof x !== 'string' || !x) { p.push('"mark" must be "<diagram id>:<part id>" or a list of them'); continue; }
          const i = x.indexOf(':');
          const name = i < 0 ? x : x.slice(0, i);
          const part = i < 0 ? '' : x.slice(i + 1);
          const dg = diagrams.get(name);
          if (!dg) { p.push(`"mark": no diagram "${name}" on this slide (diagrams: ${dgNames()})`); continue; }
          if (part && !dg.parts.includes(part) && !dg.unresolved) p.push(`"mark": the diagram "${name}" has no part "${part}" (parts with an id: ${dg.parts.slice(0, 12).join(', ') || 'none'})`);
        }
      }
      return p;
    };

    const checkAction = (where, label, action) => {
      const r = resolveAction(action, s, deck);
      const msgs = [...r.problems];
      let ctx = { focus: slideFocus };
      for (const st of r.steps) {
        msgs.push(...stepProblems(st, ctx));
        if (isObj(st) && typeof st.focus === 'string') ctx = { focus: refInfo(m, st.focus) };
      }
      if (!r.steps.length && !r.problems.length) msgs.push('does nothing');
      const lab = label ? ` "${String(label).slice(0, 40)}"` : '';
      for (const x of [...new Set(msgs)].slice(0, 4)) out.push(`${N}, ${where}${lab} → ${typeof action === 'string' ? `"${action}"` : 'action'}: ${x}.`);
    };

    const triggers = slideTriggers(s, deck);
    for (const t of triggers) {
      if (t.kind === 'link' && !String(t.label || '').trim()) out.push(`${N}, ${t.where}: a link has no words.`);
      if (t.kind === 'button' && !String(t.label || '').trim()) out.push(`${N}, ${t.where}: the button has no label.`);
      if (t.kind === 'step' && !String(t.label || '').trim()) out.push(`${N}, ${t.where}: the step has no label.`);
      if (t.kind === 'pick') {
        const r = refInfo(m, t.ref);
        if (r.error || r.overview) out.push(`${N}, on.pick "${t.ref}": ${r.error || 'pick needs one piece of equipment or a sub-device'}.`);
      }
      checkAction(t.where, t.kind === 'step' || t.kind === 'enter' ? '' : t.label, t.action);
    }
    // named actions that no trigger uses are still checked (an agent may call them with dispatch())
    const used = new Set(triggers.map((t) => t.action).filter((a) => typeof a === 'string'));
    for (const [name, a] of Object.entries(isObj(s.actions) ? s.actions : {})) if (!used.has(name)) checkAction(`action "${name}"`, '', a);
  });
  for (const [name, a] of Object.entries(isObj(deck.actions) ? deck.actions : {})) {
    const r = resolveAction(a, null, deck);
    for (const x of r.problems) out.push(`Deck action "${name}": ${x}.`);
  }
  return out;
}

/* ---------- auto-linking plain text ---------- */

/** Words that name each equipment type in slide text (longest first is tried first). */
const TYPE_WORDS = {
  'battery-container': ['battery containers', 'battery container', 'containers'],
  'dc-combiner': ['DC combiner'],
  pcs: ['power conversion system', 'PCS'],
  'mv-skid': ['MV power stations', 'MV power station'],
  transformer: ['step-up transformer', 'main transformer'],
  switchgear: ['MV switchgear', 'switchgear'],
  'aux-transformer': ['auxiliary transformer', 'auxiliary supply'],
  svg: ['SVG', 'STATCOM'],
  ems: ['EMS'],
  grid: ['grid connection'],
  'hv-bay': ['switchyard bay', 'switchyard'],
  gis: ['gas-insulated switchgear', 'GIS'],
  'grounding-transformer': ['grounding transformer'],
  'protection-panels': ['protection panels'],
  'dc-system': ['station DC system', 'DC system'],
};

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const phraseRe = (p) => new RegExp(`(?<![\\w-])${p.trim().split(/[\s-]+/).map(escRe).join('[\\s-]+')}(?![\\w-])`, 'i');

/** Phrases that name a sub-device: its name, its name without "(…)", its id with spaces. */
function partPhrases(part) {
  const set = new Set();
  const name = part.name.replace(/\s*\(.*?\)\s*/g, ' ').trim();
  set.add(name);
  set.add(part.id.replace(/-/g, ' '));
  // "DC switch and fuses" → "DC switch"; "IGBT power modules" → "IGBT"
  const first = name.split(/\s+(?:and|with|of|for)\s+/i)[0];
  if (first.length >= 3) set.add(first);
  if (/^[A-Z0-9]{2,}/.test(name)) set.add(name.split(/\s+/)[0]);
  return [...set].filter((x) => x.length >= 2);
}

/**
 * Adds links to the plain text of a deck: names of sub-devices of the focused
 * equipment and of other equipment in the station become links that show
 * them; "charging" / "discharging" switch the mode; sub-device slides with a
 * power path get a "Follow the power path" button (an animated tour), and
 * slides with an event a button to start it again. Existing links are kept.
 * @param {object} deck
 * @param {object} layout
 * @param {object} [o] { buttons: true, modes: true, max: 6 links per slide }
 * @returns {{ deck: object, added: { links: number, buttons: number } }}
 */
export function autoLink(deck, layout, o = {}) {
  const m = layout instanceof StationModel ? layout : new StationModel(layout);
  const all = [...m.equipment.values()];
  const max = o.max ?? 6;
  const added = { links: 0, buttons: 0 };
  const firstOf = (t) => all.find((e) => e.type === t);
  const stepUp = all.find((e) => e.type === 'transformer' && e.params.lvVoltage < 1000);
  const mainTx = all.find((e) => e.type === 'transformer' && e.params.lvVoltage >= 1000);
  const slides = (deck.slides || []).map((s0) => {
    const s = JSON.parse(JSON.stringify(s0));
    if (s.kind === 'title' || s.kind === 'text') return s;
    const fi = s.focus && s.focus !== 'overview' ? refInfo(m, s.focus) : {};
    const fe = fi.equipment || null;
    // candidates: [phrase, action], tried longest phrase first
    const cands = [];
    if (fe) for (const p of fe.parts) for (const ph of partPhrases(p)) cands.push([ph, `${fe.id}:${p.id}`]);
    for (const [type, words] of Object.entries(TYPE_WORDS)) {
      for (const w of words) {
        let e = firstOf(type);
        if (type === 'transformer') e = /^step/i.test(w) ? stepUp : mainTx;
        if (!e || (fe && e.id === fe.id)) continue;
        cands.push([w, e.id]);
      }
    }
    if (o.modes !== false) {
      cands.push(['discharging', 'discharge'], ['discharge', 'discharge'], ['charging', 'charge'], ['charge', 'charge']);
    }
    cands.sort((a, b) => b[0].length - a[0].length);
    const done = new Set((s.bullets || []).concat(s.body || []).flatMap((t) => linksOf(t).map((l) => l.act)));
    let count = done.size;
    const linkText = (text) => {
      if (count >= max) return text;
      const segs = parseLinks(text);
      for (const [ph, act] of cands) {
        if (count >= max || done.has(act)) continue;
        const re = phraseRe(ph);
        for (let k = 0; k < segs.length; k++) {
          const g = segs[k];
          if (g.act != null) continue;
          const hit = re.exec(g.text);
          if (!hit) continue;
          // "state of charge" is not the operating mode
          if (/^charg/i.test(hit[0]) && /state of\s*$/i.test(g.text.slice(0, hit.index))) continue;
          const before = g.text.slice(0, hit.index);
          const after = g.text.slice(hit.index + hit[0].length);
          segs.splice(k, 1, ...[before && { text: before }, { text: hit[0], act }, after && { text: after }].filter(Boolean));
          done.add(act);
          count++;
          added.links++;
          break;
        }
      }
      return segs.map((g) => (g.act != null ? `[${g.text}](${g.act})` : g.text)).join('');
    };
    if (Array.isArray(s.bullets)) s.bullets = s.bullets.map(linkText);
    if (typeof s.body === 'string') s.body = linkText(s.body);
    const hasButtons = Array.isArray(s.blocks) && s.blocks.some((b) => b?.type === 'buttons');
    if (o.buttons !== false && !hasButtons) {
      const pm = s.parts || (fi.part ? 'inside' : 'whole');
      const path = fe ? fe.parts.filter((p) => p.path).sort((a, b) => a.path - b.path) : [];
      if (fe && !fi.part && pm !== 'whole' && path.length >= 3) {
        const tour = [];
        path.forEach((p, k) => {
          tour.push({ focus: `${fe.id}:${p.id}${p.copies.length > 1 ? '#1' : ''}`, say: `${k + 1}. ${p.name}: ${String(p.description || '').split(/(?<=\.)\s/)[0]}` });
          tour.push({ wait: 2.6 });
        });
        tour.push({ reset: true });
        s.actions = { ...(s.actions || {}), 'power-path': tour };
        s.blocks = [...(s.blocks || []), { type: 'buttons', items: [{ label: 'Follow the power path ▸', do: 'power-path', title: 'The camera visits each sub-device in the order the power flows' }], toggle: false }, { type: 'caption' }];
        added.buttons++;
      } else if (s.event) {
        s.blocks = [...(s.blocks || []), { type: 'buttons', items: [{ label: s.event === 'earth-fault' ? 'Start the ground fault again' : 'Start the frequency drop again', do: `event:${s.event}` }], toggle: false }];
        added.buttons++;
      }
    }
    return s;
  });
  return { deck: { ...deck, slides }, added };
}
