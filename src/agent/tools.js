/**
 * Tools for AI agents. One definition, three outputs:
 *   - toolbox.run(name, args)      run a tool (CLI, MCP server, your own agent loop)
 *   - openAITools()                function definitions for OpenAI-style APIs
 *   - anthropicTools()             tool definitions for the Claude API
 *   - mcpTools()                   tool list for the MCP server
 *
 * Layouts are big, so tools hand out a short layout_id and keep the layout in
 * memory. Files (lecture.html, plan.svg, layout.json) go to outDir.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, join, basename, dirname, isAbsolute, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../equipment/index.js';
import { designStation, DESIGN_SPEC_SCHEMA } from '../core/design.js';
import { catalog } from './catalog.js';
import { checkLayout, planSVG } from './check.js';
import { parseDescription } from './parse.js';
import { defaultDeck, checkDeck, equipmentDeck, partsOfType, DECK_SCHEMA } from './deck.js';
import { listEquipmentTypes, getEquipmentType } from '../core/registry.js';
import { exportDeck, viewerDeck } from './export.js';
import { selfCheck, selfCheckSummary } from './selfcheck.js';
import { equipmentIntro, introIndex, checkIntro, introData, INTRO_TYPES } from './intro/page.js';
import { createGate, askBlock, fileStore, memoryStore } from './permission.js';
import { componentCatalog, autoLink, interactionCounts, checkInteractions, checkComponents, blockSchema, ACTION_SCHEMA } from '../ui/index.js';
import { diagramCatalog, checkDiagramList, deckDiagrams, pageDiagrams, diagramSchema, diagramPage, DIAGRAM_PAGE_SCHEMA, stationSingleLine, stationBreakers, resolveUse, listReadyDiagrams } from '../diagrams/index.js';
import { VERSION } from '../core/version.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const LAYOUT_REF = {
  layout_id: { type: 'string', description: 'Id of a layout returned by pgl_build_lecture, pgl_design_storage_station or pgl_check_layout (e.g. "L1").' },
  layout: { type: 'object', description: 'A complete station layout JSON (format "power-grid-library/station@1"), for example one you edited.' },
  layout_path: { type: 'string', description: 'Path of a layout .json file, or of an exported lecture .html file.' },
};

/** Text links and buttons added to a built deck (the dispatching engine). */
const LINKS = { type: 'boolean', description: 'Turn names of equipment and sub-devices in the slide text into links that show them in the 3D model, "charging" / "discharging" into mode switches, and add a "Follow the power path" button (an animated tour) to inside / exploded slides. Default true. See pgl_link_deck and pgl_components.' };
const linked = (deck, layout, a) => (a.links === false ? deck : autoLink(deck, layout).deck);

const DECK_META = {
  title: { type: 'string', description: 'Lecture title (default: the station name).' },
  subtitle: { type: 'string' },
  author: { type: 'string', description: 'Lecturer name for the title slide.' },
  date: { type: 'string' },
  lang: { type: 'string', description: 'Language tag of the slide text, e.g. "en" or "zh-CN". The default outline is written in English; translate the deck yourself and pass it to pgl_export_html.' },
};

const OUTPUT = {
  file: { type: 'string', description: 'File name for the result, e.g. "my-lecture.html". Saved in the output folder.' },
  mode: { type: 'string', enum: ['inline', 'cdn'], description: 'inline (default): one self-contained file that works offline (about 0.9 MB). cdn: a small file that loads the runtime from jsDelivr (needs internet).' },
  render_check: { type: 'boolean', description: 'Self-check (always runs after the file is written): also open the lecture in a headless browser and go through every slide. Default: yes when a browser (Playwright) is installed. false skips only the browser part.' },
};

/** Fields every tool that writes a lecture adds to its result: the self-check and the stop-and-ask rule. */
function afterBuild(file, a) {
  const sc = selfCheck({ file }, { render: a.render_check ?? 'auto' });
  return { self_check: selfCheckSummary(sc), next_step_needs_permission: true, ask_user: sc.ask_user };
}

/** A small station spec that contains one equipment type (for equipment lectures). */
const STATION_FOR = {
  'mv-skid': { powerMW: 10, energyMWh: 20, architecture: 'mv-skid' },
  'dc-combiner': { powerMW: 5, energyMWh: 20, architecture: 'dc-coupled' },
  svg: { powerMW: 10, energyMWh: 20, svgMvar: 3 },
  'hv-bay': { powerMW: 20, energyMWh: 40, gridKV: 110 },
  gis: { powerMW: 20, energyMWh: 40, gridKV: 110, hvSwitchgear: 'gis' },
  building: { powerMW: 20, energyMWh: 40, gridKV: 110, hvSwitchgear: 'gis' },
  'grounding-transformer': { powerMW: 10, energyMWh: 20, gridKV: 110 },
  'protection-panels': { powerMW: 10, energyMWh: 20, gridKV: 110 },
  'dc-system': { powerMW: 10, energyMWh: 20, gridKV: 110 },
};

/**
 * A small designed station with the type in it. params are merged into the
 * first equipment of that type (the station is checked afterwards).
 */
export function stationFor(type, params = {}, spec = {}) {
  if (!getEquipmentType(type)) throw new Error(`Unknown equipment type "${type}". Known types: ${listEquipmentTypes().map((d) => d.type).join(', ')}`);
  const extra = {};
  // a high-voltage transformer is the main transformer of a station with that grid voltage
  if (type === 'transformer' && params.hvVoltage > 52000) extra.gridKV = params.hvVoltage / 1000;
  if (type === 'transformer' && params.lvVoltage >= 1000) extra.mvKV = params.lvVoltage / 1000;
  if (type === 'grid' && params.voltage) extra.gridKV = params.voltage / 1000;
  if (type === 'switchgear' && params.voltage) extra.mvKV = params.voltage / 1000;
  if ((type === 'hv-bay' || type === 'gis') && params.voltage) extra.gridKV = params.voltage / 1000;
  if (type === 'grounding-transformer' && params.voltage) extra.mvKV = params.voltage / 1000;
  const d = designStation({ powerMW: 5, energyMWh: 10, ...(STATION_FOR[type] || {}), ...extra, ...spec, name: spec.name || `Demo station for the ${getEquipmentType(type).name.toLowerCase()}` });
  const all = d.layout.equipment.filter((x) => x.type === type);
  const main = type === 'transformer' && (params.hvVoltage > 52000 || params.lvVoltage >= 1000) ? all.find((x) => (x.params?.lvVoltage ?? 690) >= 1000) : null;
  // a building of the asked use (GIS hall, switch room or control room)
  const room = type === 'building' && params.use ? all.find((x) => x.params?.use === params.use) : null;
  const eq = main || room || all[0];
  if (!eq) throw new Error(`The designer did not place a "${type}" in the demo station. Pass a spec that needs one.`);
  if (params && Object.keys(params).length) eq.params = { ...(eq.params || {}), ...params };
  return { ...d, focus: eq.id };
}

const short = (r) => ({ ok: r.ok, errors: r.errors, warnings: r.warnings, issues: r.issues.filter((i) => i.level !== 'info').slice(0, 20), simulation: r.simulation });
const slug = (s) => String(s || 'station').toLowerCase().replace(/[^a-z0-9一-鿿]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'station';

/**
 * @param {object} [o]
 * @param {string} [o.outDir='./power-grid-out'] folder for written files
 * @param {boolean} [o.anyPath=false] allow "file" and "layout_path" outside outDir / cwd
 * @param {'on'|'strict'|'off'} [o.gate] permission gate after a build (default: $PGL_PERMISSION_GATE or "on").
 *   on: write tools are blocked until the user's reply arrives (tb.userReplied(text) from your
 *   program, or the model calls pgl_user_reply with the user's words); strict: only your program
 *   can open it (pgl_user_reply is not offered); off: no gate.
 * @param {string|object} [o.gateStore] a JSON file path (state shared between processes) or a store
 * @param {number} [o.keep=50] layouts kept in memory
 */
export function createToolbox(o = {}) {
  const outDir = resolve(o.outDir || 'power-grid-out');
  const anyPath = !!o.anyPath;
  const gate = createGate({ mode: o.gate, store: typeof o.gateStore === 'string' ? fileStore(o.gateStore) : o.gateStore || memoryStore() });
  const keep = o.keep || 50;
  const store = new Map();
  let seq = 0;

  function remember(layout) {
    const id = 'L' + ++seq;
    store.set(id, layout);
    while (store.size > keep) store.delete(store.keys().next().value);
    return id;
  }

  function outFile(name, fallback) {
    let f = name || fallback;
    if (!anyPath || !isAbsolute(f)) f = anyPath && /[\\/]/.test(f) ? resolve(f) : join(outDir, basename(f));
    mkdirSync(dirname(f), { recursive: true });
    return f;
  }

  function readPath(p) {
    const f = resolve(p);
    if (!anyPath && !f.startsWith(resolve('.')) && !f.startsWith(outDir) && !f.startsWith(ROOT)) throw new Error(`layout_path must be inside the working folder or ${outDir}.`);
    if (!['.json', '.html', '.htm'].includes(extname(f).toLowerCase())) throw new Error('layout_path must be a .json or .html file.');
    if (!existsSync(f)) throw new Error(`File not found: ${p}`);
    const text = readFileSync(f, 'utf8');
    if (/\.html?$/i.test(f)) {
      const m = /<script type="application\/json" id="pgl-data">([\s\S]*?)<\/script>/.exec(text);
      if (!m) throw new Error('This html file has no power-grid-library data.');
      return JSON.parse(m[1]);
    }
    return JSON.parse(text);
  }

  /** Returns { layout, layout_id, deck? } from layout / layout_id / layout_path. */
  function layoutFrom(a, required = true) {
    if (a.layout) {
      let l = typeof a.layout === 'string' ? JSON.parse(a.layout) : a.layout;
      if (l.layout && !l.equipment) l = l.layout;
      return { layout: l, layout_id: remember(l) };
    }
    if (a.layout_id) {
      const l = store.get(a.layout_id);
      if (!l) throw new Error(`Unknown layout_id "${a.layout_id}". Known: ${[...store.keys()].join(', ') || 'none yet: design a station first'}.`);
      return { layout: l, layout_id: a.layout_id };
    }
    if (a.layout_path) {
      const d = readPath(a.layout_path);
      const l = d.layout && !d.equipment ? d.layout : d;
      return { layout: l, layout_id: remember(l), deck: d.deck };
    }
    if (required) throw new Error('Give layout_id, layout or layout_path.');
    return null;
  }

  const deckOpts = (a) => Object.fromEntries(['title', 'subtitle', 'author', 'date', 'lang'].filter((k) => a[k]).map((k) => [k, a[k]]));

  const tools = [
    {
      name: 'pgl_build_lecture',
      description:
        'Plain text to finished lecture in one step. Reads a description of a battery energy storage station (power, energy, voltages, options) or a spec, designs a complete valid station (equipment, wiring, ratings, positions), checks it with a power-flow simulation and saves a slide-style HTML lecture: every slide shows the live 3D model with electrical values; arrow keys change slides, N shows speaker notes. Use the separate tools when you want to change the slides.',
      input_schema: {
        type: 'object',
        properties: {
          text: { type: 'string', description: 'The user\'s description, e.g. "20 MW / 40 MWh station, 110 kV grid, with a 5 Mvar SVG". English or Chinese.' },
          spec: { ...DESIGN_SPEC_SCHEMA, description: 'Station numbers you already know. Fields here win over what is read from text. Give text, spec or both.' },
          ...DECK_META,
          links: LINKS,
          ...OUTPUT,
        },
        additionalProperties: false,
      },
      run(a) {
        let parsed = null;
        let spec = { ...(a.spec || {}) };
        if (a.text) {
          parsed = parseDescription(a.text);
          spec = { ...parsed.spec, ...spec };
        }
        if (!spec.powerMW) throw new Error('No power found. Give spec.powerMW, or text with a power such as "20 MW".');
        const d = designStation(spec);
        const id = remember(d.layout);
        const check = checkLayout(d.layout);
        const deck = linked(defaultDeck(d.layout, deckOpts(a)), d.layout, a);
        const file = outFile(a.file, slug(a.title || d.layout.name) + '.html');
        const ex = exportDeck(d.layout, deck, { file, mode: a.mode });
        const layoutFile = file.replace(/\.html?$/i, '') + '.layout.json';
        writeFileSync(layoutFile, JSON.stringify(d.layout, null, 2));
        const sc = afterBuild(ex.file, a);
        return {
          file: ex.file,
          ...sc,
          bytes: ex.bytes,
          slides: ex.slides,
          layout_id: id,
          layout_file: layoutFile,
          station: d.summary,
          design_notes: d.notes,
          read_from_text: parsed ? { spec: parsed.spec, found: parsed.found, notes: parsed.notes } : undefined,
          check: short(check),
          deck_issues: ex.issues,
          next: 'Only after the user gives permission: open the html file in a browser, or change the slides with pgl_default_deck → edit → pgl_export_html (the self-check runs again).',
        };
      },
    },
    {
      name: 'pgl_design_storage_station',
      description:
        'Designs a complete battery energy storage station from a few numbers. Only powerMW is required. Returns a layout_id, a summary (equipment counts, ratings) and design notes. The designer picks standard ratings, splits feeders and busbar sections, sizes cables and places everything on the site.',
      input_schema: {
        ...DESIGN_SPEC_SCHEMA,
        properties: { ...DESIGN_SPEC_SCHEMA.properties, return_layout: { type: 'boolean', description: 'Also return the full layout JSON (large). Default false.' } },
      },
      run(a) {
        const { return_layout, ...spec } = a;
        const d = designStation(spec);
        const id = remember(d.layout);
        return { layout_id: id, name: d.layout.name, summary: d.summary, notes: d.notes, check: short(checkLayout(d.layout)), layout: return_layout ? d.layout : undefined };
      },
    },
    {
      name: 'pgl_parse_description',
      description: 'Reads station numbers out of plain text with simple rules (MW, MWh, hours, kV, containers, SVG, chemistry, architecture; English and some Chinese). Returns a spec for pgl_design_storage_station. You can also fill the spec yourself.',
      input_schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false },
      run: (a) => parseDescription(a.text),
    },
    {
      name: 'pgl_catalog',
      description: 'Lists the equipment types of the library (battery container, PCS, MV power station, DC combiner, transformer, switchgear, auxiliary transformer, SVG, EMS, grid) and the sub-devices ("parts") inside each one, e.g. pcs: dc-switch, dc-link, igbt, lcl-filter, ac-breaker, controller, cooling. With "type": its parameters, ports with voltages, breakers, and every sub-device with its description and rating plate (specs), so you can write a layout by hand or choose sub-device slides (focus "P1:igbt").',
      input_schema: { type: 'object', properties: { type: { type: 'string', description: 'One type id, e.g. "pcs" or "switchgear".' } }, additionalProperties: false },
      run(a) {
        if (a.type) return catalog(a.type);
        return catalog().map((t) => ({ type: t.type, name: t.name, role: t.role, category: t.category, description: t.description, ports: t.ports.map((p) => p.id), parts: t.parts.map((p) => p.id) }));
      },
    },
    {
      name: 'pgl_schema',
      description: 'Returns a JSON Schema: "layout" (station layout file), "deck" (lecture slides, with blocks and actions), "spec" (input of the designer), "block" (one page component of a slide\'s "blocks"), "action" (what a link, button or step runs), "diagram" (one diagram of the diagram library) or "diagram-page" (input of pgl_diagram_page).',
      input_schema: { type: 'object', properties: { name: { type: 'string', enum: ['layout', 'deck', 'spec', 'block', 'action', 'diagram', 'diagram-page'] } }, required: ['name'], additionalProperties: false },
      run(a) {
        if (a.name === 'diagram') return diagramSchema();
        if (a.name === 'diagram-page') return DIAGRAM_PAGE_SCHEMA;
        if (a.name === 'deck') return DECK_SCHEMA;
        if (a.name === 'block') return blockSchema();
        if (a.name === 'action') return ACTION_SCHEMA;
        if (a.name === 'spec') return DESIGN_SPEC_SCHEMA;
        return JSON.parse(readFileSync(join(ROOT, 'schema/station.schema.json'), 'utf8'));
      },
    },
    {
      name: 'pgl_get_layout',
      description: 'Returns the full layout JSON of a layout_id, for example to edit equipment, parameters or connections.',
      input_schema: { type: 'object', properties: { layout_id: LAYOUT_REF.layout_id }, required: ['layout_id'], additionalProperties: false },
      run(a) {
        const { layout, layout_id } = layoutFrom(a);
        return { layout_id, layout };
      },
    },
    {
      name: 'pgl_check_layout',
      description: 'Validates a station layout (ports, voltages, ratings, cable sizes) and runs a short power-flow simulation. A layout passed inline is stored and gets a new layout_id. Fix every error before exporting.',
      input_schema: {
        type: 'object',
        properties: { ...LAYOUT_REF, mode: { type: 'string', enum: ['discharge', 'charge', 'idle'] }, include_info: { type: 'boolean', description: 'Also list info-level notes. Default false.' } },
        additionalProperties: false,
      },
      run(a) {
        const { layout, layout_id } = layoutFrom(a);
        const r = checkLayout(layout, { mode: a.mode });
        return { layout_id, ...(a.include_info ? r : { ...short(r), station: r.station }) };
      },
    },
    {
      name: 'pgl_default_deck',
      description:
        'Writes a full lecture outline (about 18 to 21 slides) for a station from its real numbers: overview, power path, battery and BMS (inside view), one battery rack, PCS (exploded view of its power path, then the IGBT modules) or MV power station (exploded), transformers (inside / exploded), switchgear with one panel inside and a breaker demo, grid connection, SVG, auxiliary supply, EMS, frequency response, charging, losses, summary, free exploration. Returns the deck JSON: rewrite titles, bullets and notes, translate, reorder or remove slides, change "parts" (whole / inside / exploded) or the sub-device focus to suit the audience, then call pgl_export_html with it.',
      input_schema: { type: 'object', properties: { ...LAYOUT_REF, ...DECK_META, links: LINKS }, additionalProperties: false },
      run(a) {
        const { layout, layout_id } = layoutFrom(a);
        const deck = linked(defaultDeck(layout, deckOpts(a)), layout, a);
        return { layout_id, slides: deck.slides.length, interactions: interactionCounts(deck), deck };
      },
    },
    {
      name: 'pgl_check_deck',
      description: 'Checks a deck against a station: titles, focus ids and sub-device refs ("P1:igbt"), "parts" modes, "onlyParts", breakers, slide kinds, and the interactive parts: every block is a component of the library with known fields (U1), every text link, button, step and model-click trigger runs known actions on equipment, sub-devices, breakers and blocks that exist (U2). Run it after you write links or blocks, before pgl_export_html.',
      input_schema: { type: 'object', properties: { ...LAYOUT_REF, deck: { type: 'object', description: 'Deck JSON (see pgl_schema name "deck").' } }, required: ['deck'], additionalProperties: false },
      run(a) {
        const { layout, layout_id } = layoutFrom(a);
        const issues = checkDeck(a.deck, layout);
        const dg = deckDiagrams(a.deck).length ? checkDiagramList(deckDiagrams(a.deck), { station: layout }) : null;
        const dIssues = dg ? [...dg.f1, ...dg.f2] : [];
        return { layout_id, ok: issues.length === 0 && dIssues.length === 0, issues: [...issues, ...dIssues], ...(dg ? { diagrams: { count: dg.count, kinds: dg.kinds, warnings: dg.f3 } } : {}), interactions: interactionCounts(a.deck) };
      },
    },
    {
      name: 'pgl_components',
      description:
        'The page component library (the second library, next to the equipment library): the units a lecture page is assembled from (model area, title, text box, list, button row, caption, live value, step list, live card), the slide layouts, the link syntax [words](action) and the action vocabulary of the dispatching engine (focus a sub-device, explode / inside / whole, highlight, pulse, camera angle, mode, power, state of charge, breakers, events, say, show / hide, wait, reset, go). With "type": one component with its fields and an example. Pick components and fill in their text; never write HTML.',
      input_schema: { type: 'object', properties: { type: { type: 'string', description: 'One component type, e.g. "buttons".' } }, additionalProperties: false },
      run(a) {
        return componentCatalog(a.type);
      },
    },
    {
      name: 'pgl_link_deck',
      description:
        'Links the plain text of a deck to the 3D model (the dispatching engine): names of sub-devices of the focused equipment and of other equipment become links that show them, "charging" / "discharging" switch the mode, inside / exploded slides with a power path get a "Follow the power path" button (an animated tour with captions), event slides a button to run the event again. Existing links, blocks and actions are kept. Returns the linked deck, what was added, and the check of all bindings. Then add your own blocks (buttons, text boxes, live values, steps: see pgl_components) and export with pgl_export_html.',
      input_schema: {
        type: 'object',
        properties: {
          ...LAYOUT_REF,
          deck: { type: 'object', description: 'Deck JSON (pgl_default_deck or your own).' },
          max_links: { type: 'integer', minimum: 0, maximum: 12, description: 'Most links per slide (default 6).' },
          buttons: { type: 'boolean', description: 'Also add the tour and event buttons (default true).' },
        },
        required: ['deck'],
        additionalProperties: false,
      },
      run(a) {
        const { layout, layout_id } = layoutFrom(a);
        const r = autoLink(a.deck, layout, { max: a.max_links, buttons: a.buttons });
        const issues = checkDeck(r.deck, layout);
        return { layout_id, added: r.added, interactions: interactionCounts(r.deck), ok: issues.length === 0, issues, deck: r.deck };
      },
    },
    {
      name: 'pgl_diagrams',
      description:
        'The diagram library (the third library, next to the equipment and page component libraries): diagram kinds an agent fills in as JSON, never drawing code. curve (lines over an axis with a slider: losses, efficiency, protection curves), bars (comparisons, time budgets), pq (P-Q capability circle, live operating point in a lecture), nadir (frequency after a loss of generation, with and without storage), wave (sampling a distorted wave), phasor (U and I arrows with the sine waves), chart (columns / lines / steps over categories, a daily plan), trend (live values of the running station), single-line (one-line diagram; "from": "station" draws the lecture\'s station, live breakers and power flow) and block (block / control diagrams). Formulas use a small safe language of t (axis) and x (slider). Without "kind": all kinds, the formula language, colours, symbols, live values, where diagrams can stand and their actions (set:<id>=<value>, mark:<id>:<part>). With "kind": the fields and an example of one kind.',
      input_schema: { type: 'object', properties: { kind: { type: 'string', description: 'One diagram kind, e.g. "single-line".' } }, additionalProperties: false },
      run(a) {
        return diagramCatalog(a.kind);
      },
    },
    {
      name: 'pgl_diagram_library',
      description:
        'Ready-made diagrams by name, like the equipment library holds ready-made equipment: one per main parameter of every equipment type ("transformer/losses", "pcs/efficiency"), one per sub-device ("pcs:igbt", "hv-bay:breaker"), and topics of the whole station and the grid ("station/single-line", "station/pq", "grid/frequency-dip", "ems/control-loop" …). Use one in a lecture as { "type": "diagram", "diagram": { "use": "transformer/losses", "of": "MT" } } or in a diagram page section: the numbers come from that unit of the station (or "params", or the defaults). Prefer these to filling in a kind yourself. Without arguments: the list. With "type" or "topic": that part of the list. With "id": the diagram filled in (with layout_id and "of": for that unit), which you can copy and edit.',
      input_schema: {
        type: 'object',
        properties: {
          type: { type: 'string', description: 'Only the diagrams of one equipment type, e.g. "transformer".' },
          topic: { type: 'string', description: 'Only one topic: station, grid, control, protection, or an equipment category.' },
          id: { type: 'string', description: 'One diagram, filled in, e.g. "transformer/losses".' },
          of: { type: 'string', description: 'With id and a layout: the unit whose numbers it shows, e.g. "MT".' },
          params: { type: 'object', description: 'With id and no layout: equipment parameters, e.g. { "ratedMVA": 50 }.' },
          ...LAYOUT_REF,
        },
        additionalProperties: false,
      },
      run(a) {
        if (a.id) {
          const src = a.layout || a.layout_id || a.layout_path ? layoutFrom(a) : null;
          const use = { use: a.id, ...(a.of != null ? { of: a.of } : {}), ...(a.params ? { params: a.params } : {}) };
          const diagram = resolveUse(use, src ? src.layout : null);
          const entry = listReadyDiagrams().find((x) => x.id === a.id) || null;
          return { layout_id: src?.layout_id, use, entry, diagram, block: { type: 'diagram', id: diagram.id, diagram: use } };
        }
        const list = listReadyDiagrams({ type: a.type, topic: a.topic });
        if (!list.length && (a.type || a.topic)) throw new Error(`No ready-made diagrams for ${a.type ? `type "${a.type}"` : `topic "${a.topic}"`}. Types: ${[...new Set(listReadyDiagrams().map((x) => x.type).filter(Boolean))].join(', ')}; topics: ${[...new Set(listReadyDiagrams().map((x) => x.topic))].join(', ')}.`);
        return {
          count: list.length,
          how: 'In a lecture: { "type": "diagram", "id": "loss", "diagram": { "use": "<id>", "of": "<unit id>" } } (default: the first unit of that type). On a page: a section with "diagram": { "use": "<id>", "params": { … } }. Optional: id, title, note, h, value (slider start), follow, drive. pgl_diagram_library({ id }) shows one filled in.',
          diagrams: list.map((x) => ({ id: x.id, kind: x.kind, name: x.name, ...(x.station ? { where: x.station } : {}), what: String(x.description || '').slice(0, 200) })),
        };
      },
    },
    {
      name: 'pgl_check_diagrams',
      description:
        'Checks diagrams before you build: F1 (a kind of the library, known fields, formulas of the formula language), F2 (works over the whole slider range, units / breakers / readouts exist, draws at 360 and 900 px without NaN), F3 (readable, warnings). Give "diagrams" (a list of diagram specs), a "deck" (its diagram blocks) or a "page" (pgl_diagram_page input). With a station (layout_id …) the station parts are filled in and checked ("from": "station", "S": "station", "ref", "breaker").',
      input_schema: {
        type: 'object',
        properties: {
          diagrams: { type: 'array', items: { type: 'object' }, description: 'Diagram specs.' },
          deck: { type: 'object', description: 'A deck: its diagram blocks are checked.' },
          page: { type: 'object', description: 'A diagram page: its section diagrams are checked.' },
          ...LAYOUT_REF,
        },
        additionalProperties: false,
      },
      run(a) {
        const src = a.layout || a.layout_id || a.layout_path ? layoutFrom(a) : null;
        const list = [
          ...(a.diagrams || []).map((d, i) => ({ where: `Diagram ${i + 1}${d?.title ? ` "${String(d.title).slice(0, 30)}"` : ''}`, spec: d })),
          ...(a.deck ? deckDiagrams(a.deck) : []),
          ...(a.page ? pageDiagrams(a.page) : []),
        ];
        if (!list.length) throw new Error('Give "diagrams", a "deck" with diagram blocks, or a "page" with diagrams.');
        const r = checkDiagramList(list, { station: src ? src.layout : null, page: !!a.page });
        return { layout_id: src?.layout_id, ok: !r.f1.length && !r.f2.length, diagrams: r.count, kinds: r.kinds, f1: r.f1, f2: r.f2, f3: r.f3 };
      },
    },
    {
      name: 'pgl_station_diagram',
      description:
        'The single-line diagram of a station as a diagram spec you can edit: nodes (equipment with symbol, voltage levels, rating, "ref" to the unit) and links (with the station\'s breakers). In a lecture you can also just write { "kind": "single-line", "from": "station" }; take this one when you want to change labels, drop units or mark parts by id. max: identical branches shown before "+N more" (default 2).',
      input_schema: { type: 'object', properties: { ...LAYOUT_REF, max: { type: 'integer', minimum: 1, maximum: 12 }, data: { type: 'boolean', description: 'Also draw the EMS data links.' } }, additionalProperties: false },
      run(a) {
        const { layout, layout_id } = layoutFrom(a);
        const g = stationSingleLine(layout, { max: a.max, data: a.data });
        return { layout_id, diagram: { kind: 'single-line', id: 'sld', title: `${layout.name || 'Station'}: single-line diagram`, nodes: g.nodes, links: g.links }, breakers: [...stationBreakers(layout)] };
      },
    },
    {
      name: 'pgl_diagram_page',
      description:
        'A page of diagrams with text, no 3D (a handout, a lecture companion, a worksheet), saved as one HTML file that works offline. Give a title, an intro and sections; each section has a title, text and one diagram from the diagram library (pgl_diagrams). Links in the text move a slider ([φ = 0](set:pf=0)) or mark a part ([the current](mark:pf:I)) of a diagram on the page. The page is self-checked after writing (F1–F4, and R3 in a headless browser: every diagram drawn, sliders and links work). Afterwards STOP, show the report and ask the user before any next step. For diagrams inside the 3D lecture use a "diagram" block or a "diagram" slide instead.',
      input_schema: {
        type: 'object',
        properties: {
          ...DIAGRAM_PAGE_SCHEMA.properties,
          file: { type: 'string', description: 'File name, e.g. "reactive-power.html". Saved in the output folder.' },
          render_check: OUTPUT.render_check,
        },
        required: ['title', 'sections'],
        additionalProperties: false,
      },
      run(a) {
        const { file: name, render_check: rc, ...page } = a;
        const r = diagramPage(page, { version: VERSION });
        const file = outFile(name, slug(a.title) + '.html');
        writeFileSync(file, r.html);
        const sc = selfCheck({ file }, { render: rc ?? 'auto' });
        return { file, kind: 'diagram-page', bytes: Buffer.byteLength(r.html), sections: r.sections, diagrams: r.diagrams, self_check: selfCheckSummary(sc), next_step_needs_permission: true, ask_user: sc.ask_user };
      },
    },
    {
      name: 'pgl_equipment_lecture',
      description:
        'A lecture about ONE equipment type and its sub-devices, saved as one HTML file: the unit in a small working station, the inside view, the exploded view, then one slide per sub-device with its own live values (for example PCS: DC switch → DC-link → IGBT → LCL filter → AC breaker), charging, free exploration. Use it when the audience wants to understand one device in depth; use pgl_build_lecture for a whole station. Returns the deck too, so you can edit it and re-export with pgl_export_html (layout_id).',
      input_schema: {
        type: 'object',
        properties: {
          type: { type: 'string', description: 'Equipment type id: battery-container, pcs, mv-skid, dc-combiner, transformer, switchgear, aux-transformer, svg, ems, grid, hv-bay, gis, grounding-transformer, protection-panels, dc-system or building.' },
          params: { type: 'object', description: 'Parameters of that equipment (see pgl_catalog with "type"), e.g. { "ratedMVA": 10, "cooling": "ONAF" }.' },
          spec: { ...DESIGN_SPEC_SCHEMA, description: 'Optional numbers for the small station around it.' },
          max_parts: { type: 'integer', minimum: 0, maximum: 20, description: 'Most sub-device slides (default 8).' },
          ...DECK_META,
          links: LINKS,
          ...OUTPUT,
        },
        required: ['type'],
        additionalProperties: false,
      },
      run(a) {
        const d = stationFor(a.type, a.params, a.spec || {});
        const id = remember(d.layout);
        const check = checkLayout(d.layout);
        const deck = linked(equipmentDeck(d.layout, d.focus, { ...deckOpts(a), maxParts: a.max_parts }), d.layout, a);
        const file = outFile(a.file, slug(a.title || a.type) + '-lecture.html');
        const ex = exportDeck(d.layout, deck, { file, mode: a.mode });
        return {
          file: ex.file,
          ...afterBuild(ex.file, a),
          bytes: ex.bytes,
          slides: ex.slides,
          layout_id: id,
          focus: d.focus,
          parts: partsOfType(a.type, d.layout.equipment.find((x) => x.id === d.focus).params).map((p) => ({ id: p.id, name: p.name, count: p.count })),
          check: short(check),
          deck_issues: ex.issues,
          deck,
        };
      },
    },
    {
      name: 'pgl_equipment_intro',
      description:
        'An illustrated introduction page (HTML, no 3D, works offline) about ONE equipment type, or "all" for a folder with all 16 pages and an index: how its main parameters, and the key parameter of each sub-device, shape the power grid. Each parameter has its value, what it does to the grid, a rule of thumb, the rating plate and an interactive diagram with a slider and live numbers (loss curves, fault current against uk, P-Q circle, frequency dip with and without storage, protection curves, time budgets). Numbers follow the params you pass. Use it as a handout or a lecture companion; use pgl_equipment_lecture for the 3D lecture. The page is checked after writing (every formula gives a number across the slider range).',
      input_schema: {
        type: 'object',
        properties: {
          type: { type: 'string', description: 'Equipment type id (battery-container, dc-combiner, pcs, mv-skid, transformer, switchgear, hv-bay, gis, grid, svg, aux-transformer, grounding-transformer, protection-panels, dc-system, ems, building) or "all".' },
          params: { type: 'object', description: 'Parameters of that equipment (see pgl_catalog with "type"), e.g. { "ratedMVA": 50, "hvVoltage": 110000, "lvVoltage": 35000 }. Not used with "all".' },
          file: { type: 'string', description: 'File name for one page (default "<type>-intro.html"), or the folder for "all" (default "intro"). Saved in the output folder.' },
          image: { type: 'string', description: 'Optional picture of the 3D model (.jpg/.png path) to put in the page header; it is embedded, so the page stays one file.' },
          lecture_href: { type: 'string', description: 'Optional link to the 3D lecture of this equipment (shown as a button).' },
        },
        required: ['type'],
        additionalProperties: false,
      },
      run(a) {
        const pic = (f) => {
          if (!f) return undefined;
          const p = resolve(f);
          if (!anyPath && !p.startsWith(resolve('.')) && !p.startsWith(outDir) && !p.startsWith(ROOT)) throw new Error(`image must be inside the working folder or ${outDir}.`);
          const ext = extname(p).toLowerCase();
          if (!['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) throw new Error('image must be a .jpg, .png or .webp file.');
          return `data:image/${ext === '.jpg' ? 'jpeg' : ext.slice(1)};base64,${readFileSync(p).toString('base64')}`;
        };
        const thumb = (t) => join(ROOT, 'demos', 'equipment', `${t}.jpg`);
        const ask = (what) => `Show the user ${what} and ask before the next step.`;
        if (a.type === 'all') {
          const name = a.file || 'intro';
          const dir = anyPath && (isAbsolute(name) || /[\\/]/.test(name)) ? resolve(name) : join(outDir, basename(name));
          mkdirSync(dir, { recursive: true });
          const images = {};
          for (const t of INTRO_TYPES) {
            if (!existsSync(thumb(t))) continue;
            mkdirSync(join(dir, 'img'), { recursive: true });
            writeFileSync(join(dir, 'img', `${t}.jpg`), readFileSync(thumb(t)));
            images[t] = `img/${t}.jpg`;
          }
          const pages = INTRO_TYPES.map((t) => {
            const r = equipmentIntro(t, {}, { nav: true, indexHref: 'index.html', image: images[t] });
            writeFileSync(join(dir, `${t}.html`), r.html);
            const c = checkIntro(r.html);
            return { type: t, file: join(dir, `${t}.html`), diagrams: r.diagrams, parts: r.parts, check: c };
          });
          writeFileSync(join(dir, 'index.html'), introIndex({ images }));
          const issues = pages.flatMap((p) => p.check.issues.map((i) => `${p.type}: ${i}`));
          return { folder: dir, index: join(dir, 'index.html'), pages: pages.map(({ check: _c, ...p }) => p), diagrams: pages.reduce((n, p) => n + p.diagrams, 0), check: { ok: issues.length === 0, issues }, next_step_needs_permission: true, ask_user: ask('the index page and the check result') };
        }
        if (!INTRO_TYPES.includes(a.type)) throw new Error(`No intro page for "${a.type}". Types: ${INTRO_TYPES.join(', ')} or "all".`);
        const image = a.image ? pic(a.image) : existsSync(thumb(a.type)) && !(a.params && Object.keys(a.params).length) ? pic(thumb(a.type)) : undefined;
        const r = equipmentIntro(a.type, a.params || {}, { image, lectureHref: a.lecture_href });
        const file = outFile(a.file, `${a.type}-intro.html`);
        writeFileSync(file, r.html);
        const D = introData(a.type, a.params || {});
        return {
          file,
          bytes: Buffer.byteLength(r.html),
          title: r.title,
          diagrams: r.diagrams,
          main: D.main.map((e) => ({ param: e.param, value: e.value })),
          parts: D.parts.map((p) => ({ id: p.id, name: p.name, param: p.param, value: p.value })),
          check: checkIntro(r.html),
          next_step_needs_permission: true,
          ask_user: ask('the page and the check result'),
        };
      },
    },
    {
      name: 'pgl_user_reply',
      description:
        'Passes on the user\'s answer after a build. Every tool that writes a lecture or an intro page closes a permission gate: then only reading and checking tools run until the user has seen the check result and answered. Call this ONLY with the user\'s own words from their latest message (not your summary, never your own decision), then do what they asked. Example: { "reply": "Looks good, now translate the slides to Chinese" }.',
      input_schema: {
        type: 'object',
        properties: {
          reply: { type: 'string', minLength: 1, description: 'The user\'s answer, word for word.' },
        },
        required: ['reply'],
        additionalProperties: false,
      },
      run(a) {
        if (!a.reply || !String(a.reply).trim()) throw new Error('Give the user\'s own words in "reply".');
        if (gate.mode === 'strict') throw new Error('The permission gate is strict here: only the program around you can pass on the user\'s answer.');
        return gate.open(a.reply, 'agent');
      },
    },
    {
      name: 'pgl_plan_svg',
      description: 'Draws a top-view site plan of the station as an SVG file (footprints by role, cables by voltage, ids, scale bar). Good for a quick look without a browser.',
      input_schema: { type: 'object', properties: { ...LAYOUT_REF, file: OUTPUT.file, return_svg: { type: 'boolean', description: 'Also return the SVG text. Default false.' } }, additionalProperties: false },
      run(a) {
        const { layout, layout_id } = layoutFrom(a);
        const svg = planSVG(layout);
        const file = outFile(a.file, slug(layout.name) + '.plan.svg');
        writeFileSync(file, svg);
        return { layout_id, file, bytes: Buffer.byteLength(svg), svg: a.return_svg ? svg : undefined };
      },
    },
    {
      name: 'pgl_self_check',
      description:
        'Test-like self-check of a lecture (or a station). Runs by itself after pgl_build_lecture, pgl_export_html and pgl_equipment_lecture; call it again after any hand edit. Pass / fail per rule: equipment only from the library and only library code in the HTML (L1–L5), connection rules (C1–C7: ends exist, DC/AC/data kinds, voltages, connection type, one cable per port, no dangling ports, cable size), power path battery → PCS → transformer → switchgear → grid (P1–P7), EMS and MV grounding (G1–G2), simulation (S1), slides (D1–D2), page components from the component library (U1), links / buttons / steps / triggers that run known actions on things that exist (U2), every slide rendered in a headless browser (R1) and every link, button and step clicked there (R2), and the diagrams (F1–F3, F4 for a diagram page, R3 in the browser). Also checks a diagram page file. Rules: skills/power-grid-library/reference/rules.md. Afterwards STOP, show the report and ask the user before any next step.',
      input_schema: {
        type: 'object',
        properties: {
          file: { type: 'string', description: 'Path of the lecture .html file to check (the whole file: library runtime, data, rendering).' },
          ...LAYOUT_REF,
          deck: { type: 'object', description: 'Deck JSON to check together with the layout (when no file is given).' },
          render_check: OUTPUT.render_check,
        },
        additionalProperties: false,
      },
      run(a) {
        let sc;
        if (a.file) {
          let f = resolve(a.file);
          if (!existsSync(f) && existsSync(join(outDir, basename(a.file)))) f = join(outDir, basename(a.file));
          if (!anyPath && !f.startsWith(resolve('.')) && !f.startsWith(outDir) && !f.startsWith(ROOT)) throw new Error(`file must be inside the working folder or ${outDir}.`);
          sc = selfCheck({ file: f }, { render: a.render_check ?? 'auto' });
        } else {
          const src = layoutFrom(a);
          sc = selfCheck({ layout: src.layout, deck: a.deck || src.deck || null }, { render: false });
        }
        return { ok: sc.ok, counts: sc.counts, tests: sc.tests, screenshots: sc.screenshots, report: sc.report, next_step_needs_permission: true, ask_user: sc.ask_user };
      },
    },
    {
      name: 'pgl_export_html',
      description:
        'Saves the final deliverable as ONE html file: format "deck" (default) is the slide lecture with the live 3D model on every slide; format "viewer" is a single interactive 3D page. Pass your edited deck JSON in "deck"; without it the default outline is used. The file can be opened from disk or put on any static web host.',
      input_schema: {
        type: 'object',
        properties: {
          ...LAYOUT_REF,
          format: { type: 'string', enum: ['deck', 'viewer'] },
          deck: { type: 'object', description: 'Deck JSON from pgl_default_deck, edited as you like.' },
          ...DECK_META,
          ...OUTPUT,
        },
        additionalProperties: false,
      },
      run(a) {
        const src = layoutFrom(a);
        const { layout, layout_id } = src;
        const deck = a.format === 'viewer' ? viewerDeck(layout, deckOpts(a)) : a.deck ? { ...a.deck, ...(a.title ? { title: a.title } : {}) } : src.deck || defaultDeck(layout, deckOpts(a));
        const file = outFile(a.file, slug(a.title || deck.title || layout.name) + (a.format === 'viewer' ? '.viewer.html' : '.html'));
        const r = exportDeck(layout, deck, { file, mode: a.mode });
        return { file: r.file, ...afterBuild(r.file, a), layout_id, ...r };
      },
    },
  ];

  const byName = new Map(tools.map((t) => [t.name, t]));
  const offered = gate.mode === 'strict' ? tools.filter((t) => t.name !== 'pgl_user_reply') : gate.mode === 'off' ? tools.filter((t) => t.name !== 'pgl_user_reply') : tools;

  /** What a build result says about the gate: files, pass / fail, kind. */
  function built(r) {
    if (!r || !r.next_step_needs_permission) return null;
    const kind = r.kind === 'diagram-page' ? 'diagram-page' : r.check && !r.self_check ? 'intro' : 'lecture';
    const ok = kind === 'intro' ? !!r.check?.ok : r.self_check ? !!r.self_check.ok : true;
    const sc = r.self_check;
    const summary = sc ? `${sc.passed} passed, ${sc.failed} failed, ${sc.warnings} warnings → ${sc.ok ? 'PASS' : 'FAIL'}` : kind === 'intro' ? `intro check → ${ok ? 'PASS' : 'FAIL'}${r.check?.issues?.length ? ` (${r.check.issues.length} issues)` : ''}` : '';
    return { files: [r.file || r.index].filter(Boolean), ok, kind, summary };
  }

  return {
    outDir,
    store,
    gate,
    /** Every tool (pgl_user_reply included); use definitions() for the list to give the model. */
    tools,
    /** The tools to offer the model in this gate mode. */
    definitions: () => offered.map(({ name, description, input_schema }) => ({ name, description, input_schema })),
    /**
     * Runs a tool; throws on bad input. Result is plain JSON (undefined fields removed).
     * While the permission gate is closed, a write tool returns { blocked: true, error, permission } instead of running.
     */
    run(name, args = {}) {
      const t = byName.get(name);
      if (!t) throw new Error(`Unknown tool "${name}". Tools: ${tools.map((x) => x.name).join(', ')}`);
      const a = typeof args === 'string' ? JSON.parse(args || '{}') : args || {};
      const stop = gate.check(name);
      if (stop) return stop;
      const r = JSON.parse(JSON.stringify(t.run(a)));
      const b = built(r);
      if (b) {
        r.permission = askBlock(b);
        if (gate.close(b)) r.permission.gate = gate.mode === 'strict' ? 'closed (strict: the program around you passes on the answer)' : 'closed until pgl_user_reply';
      }
      return r;
    },
    /** Your program got the user's next message: open the gate (the model cannot fake this one). */
    userReplied: (text) => gate.open(text, 'host'),
    /** null when the gate is open, else what was built and is waiting for the user. */
    permission: () => gate.state(),
  };
}

/** Neutral definitions: [{ name, description, input_schema }] (pgl_user_reply only when the gate mode offers it). */
export function toolDefinitions(o = {}) {
  return createToolbox({ gate: o.gate || 'on' }).definitions();
}

/** Claude API format: [{ name, description, input_schema }]. */
export function anthropicTools() {
  return toolDefinitions();
}

/** OpenAI-style function tools: [{ type: 'function', function: { name, description, parameters } }]. */
export function openAITools() {
  return toolDefinitions().map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } }));
}

/** MCP tools/list format: [{ name, description, inputSchema }]. */
export function mcpTools() {
  return toolDefinitions().map((t) => ({ name: t.name, description: t.description, inputSchema: t.input_schema }));
}
