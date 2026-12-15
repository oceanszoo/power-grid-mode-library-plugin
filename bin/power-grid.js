#!/usr/bin/env node
/**
 * power-grid: command line for power-grid-library.
 * Run "power-grid help" for the commands.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createToolbox, toolDefinitions, openAITools, anthropicTools, mcpTools } from '../src/agent/tools.js';
import { catalogMarkdown } from '../src/agent/catalog.js';
import { componentsMarkdown } from '../src/ui/index.js';
import { diagramsMarkdown, readyDiagramsMarkdown } from '../src/diagrams/index.js';
import { designStation } from '../src/core/design.js';
import { startMcpServer } from '../src/agent/mcp.js';
import { rulesMarkdown } from '../src/core/rules.js';
import { setupHooks, SETUP_AGENTS } from '../src/agent/setup.js';

const HELP = `power-grid: plain text → three.js storage station → HTML lecture

Usage
  power-grid lecture "<description>" [-o lecture.html] [--title T] [--author A] [--lang en] [--cdn] [--no-links]
  power-grid equipment <type> [--params '{json}'] [-o pcs-lecture.html] [--title T] [--author A] [--max-parts 8] [--no-links]
  power-grid intro   <type>|all [--params '{json}'] [-o pcs-intro.html | -o folder] [--image pic.jpg] [--lecture pcs-lecture.html]
  power-grid design  "<description>" | --power 20 [--energy 40] [--grid-kv 138] ... [-o layout.json]
  power-grid check   layout.json
  power-grid self-check lecture.html | layout.json [--deck deck.json] [--no-render-check] [--json]
  power-grid rules   (the library and connection rules that the self-check tests)
  power-grid deck    layout.json [-o deck.json] [--title T] [--no-links]
  power-grid link    layout.json --deck deck.json [-o deck.linked.json]   (or lecture.html: links its deck)
  power-grid components [type] [--md]          (page component library: units, layouts, actions)
  power-grid diagrams [kind] [--md]            (diagram kinds: fields, formula language, actions)
  power-grid diagram-library [type|topic|name] [--md] [--layout layout.json --of MT] [--params '{json}']
                                               (ready-made diagrams by name: "transformer/losses", "pcs:igbt", "station/pq")
  power-grid diagram-page page.json [-o page.html]    (a page of diagrams with text, no 3D; self-checked)
  power-grid check-diagrams file.json [--layout layout.json]   (diagrams, a deck or a page: F1–F3)
  power-grid station-diagram layout.json [-o sld.json]          (the single-line diagram of a station)
  power-grid export  layout.json [--deck deck.json] [-o lecture.html] [--viewer] [--cdn]
  power-grid plan    layout.json [-o plan.svg]
  power-grid parse   "<description>"
  power-grid catalog [type] [--md]
  power-grid tools   [--format openai|anthropic|mcp]
  power-grid run     <tool name> '<json arguments>'
  power-grid mcp     (MCP server on stdio; files go to $PGL_OUT or ./power-grid-out)
  power-grid reply   "<the user's own words>"   (after a build: the user answered, go on)
  power-grid status  [--json]                   (is a build waiting for the user?)
  power-grid setup   claude|codex|cursor|gemini (hooks for that agent in this project)
  power-grid hook    <agent> <event>            (the hook itself, run by the agent)

Design options
  --power MW  --energy MWh  --hours h  --grid-kv kV  --mv-kv kV  --arch auto|mv-skid|pcs-string|dc-coupled
  --pcs MW  --containers n  --chemistry LFP|NMC|NaIon  --svg Mvar  --hz 60|50  --name "Name"  --spec '{json}'
  --no-hv-bay  --gis (gas-insulated HV switchgear in a hall instead of an outdoor bay)  --no-buildings
  --split-main (main transformer with a split MV winding: two MV busbar sections)
  --grounding auto|neutral|resistor|none  --no-grounding  --no-protection  --no-dc

Interactive pages (dispatching engine)
  Slides are assembled from the page component library (power-grid components): text boxes, lists,
  button rows, captions, live values, step lists over or beside the 3D model area. [words](action) in
  the text, buttons, click steps and clicks on the model run actions: "P1:igbt" (show a sub-device),
  "explode:P1", "charge", "power:50", "soc:20", "open:SWG.f1", "event:earth-fault", "angle:top" …
  lecture, equipment and deck link the text to the model by themselves (--no-links: plain text).

Diagrams (diagram library)
  Ready-made diagrams by name: { "type": "diagram", "diagram": { "use": "transformer/losses", "of": "MT" } }
  takes the numbers from unit MT (power-grid diagram-library lists 115: every main parameter and
  sub-device of every equipment type, and topics of the station and the grid).
  A "diagram" block (or a slide with "kind": "diagram") shows a live diagram beside the model: curves
  with a slider, bars, the P-Q circle, frequency nadir, phasors, charts, live trends, the station's
  single-line ("from": "station") and block diagrams. Actions "set:<id>=<value>" and "mark:<id>:<part>"
  drive them; clicks on their parts run actions. power-grid diagrams lists the kinds; diagram-page
  writes a page of diagrams without 3D. The self-check tests them (F1–F4, R3 in the browser).

Self-check
  lecture, equipment and export check the file they write, like a test suite: equipment only from the
  library, connection rules, power path battery → PCS → transformer → switchgear → grid, simulation,
  slides, page components and their bindings (U1, U2), and every slide in a headless browser with every
  link, button and step clicked (R1, R2; when Playwright is installed; --no-render-check skips it).
  The report goes to stderr (stdout stays JSON); the exit code is 1 when a check fails.
  An AI agent must show the report and ask the user before the next step.

Permission gate
  When an agent (no terminal) builds a file, the next command that writes, designs or exports
  exits with code 3 until the user has answered: the agent shows the report, asks, and passes the
  user's words on with power-grid reply "...". Agents with hooks (power-grid setup) do this by
  themselves. A person at a terminal is never blocked. PGL_PERMISSION_GATE=on|strict|off.

Examples
  power-grid lecture "20 MW / 40 MWh storage station, 138 kV grid, with a 5 Mvar STATCOM" -o lecture.html
  power-grid design --power 100 --energy 400 --grid-kv 230 -o big.json && power-grid export big.json
  power-grid equipment pcs -o pcs-lecture.html          (one device and its sub-devices)
  power-grid equipment transformer --params '{"ratedMVA":50,"hvVoltage":138000,"lvVoltage":34500}'
  power-grid intro pcs -o pcs-intro.html                  (how each PCS parameter shapes the grid, with diagrams)
  power-grid intro all -o intro                           (all 14 intro pages and an index in ./intro)
`;

function parseArgs(argv) {
  const pos = [];
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-o') opt.o = argv[++i];
    else if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      if (v !== undefined) opt[k] = v;
      else if (i + 1 < argv.length && !argv[i + 1].startsWith('--') && !['viewer', 'cdn', 'md', 'json', 'no-hv-bay', 'gis', 'no-buildings', 'split-main', 'no-grounding', 'no-protection', 'no-dc', 'no-render-check', 'no-links', 'all'].includes(k)) opt[k] = argv[++i];
      else opt[k] = true;
    } else pos.push(a);
  }
  return { pos, opt };
}

const SPEC_FLAGS = { power: 'powerMW', energy: 'energyMWh', hours: 'durationH', 'grid-kv': 'gridKV', 'mv-kv': 'mvKV', arch: 'architecture', pcs: 'pcsMW', containers: 'containers', chemistry: 'chemistry', svg: 'svgMvar', hz: 'frequencyHz', name: 'name', 'container-mwh': 'containerMWh' };
const NUMERIC = new Set(['powerMW', 'energyMWh', 'durationH', 'gridKV', 'mvKV', 'pcsMW', 'containers', 'svgMvar', 'frequencyHz', 'containerMWh']);

function specFrom(opt) {
  const spec = opt.spec ? JSON.parse(opt.spec) : {};
  for (const [f, k] of Object.entries(SPEC_FLAGS)) if (opt[f] !== undefined) spec[k] = NUMERIC.has(k) ? Number(opt[f]) : opt[f];
  if (opt['no-hv-bay']) spec.hvBay = false;
  if (opt.gis) spec.hvSwitchgear = 'gis';
  if (opt['no-buildings']) spec.buildings = false;
  if (opt['split-main']) spec.mainSplit = true;
  if (opt.grounding !== undefined) spec.grounding = opt.grounding === true ? 'resistor' : opt.grounding;
  if (opt['no-grounding']) spec.grounding = 'none';
  if (opt['no-protection']) spec.protection = false;
  if (opt['no-dc']) spec.dcSystem = false;
  return spec;
}

const meta = (opt) => Object.fromEntries(['title', 'subtitle', 'author', 'date', 'lang'].filter((k) => typeof opt[k] === 'string').map((k) => [k, opt[k]]));
const print = (x) => process.stdout.write((typeof x === 'string' ? x : JSON.stringify(x, null, 2)) + '\n');
const readJSON = (f) => JSON.parse(readFileSync(resolve(f), 'utf8'));
const checkOpts = (opt) => (opt['no-render-check'] ? { render_check: false } : {});
const linkOpts = (opt) => (opt['no-links'] ? { links: false } : {});
/** Prints the self-check report after a build (on stderr, so stdout stays JSON); a failed check gives exit code 1. */
function report(r) {
  if (!r.self_check) return;
  process.stderr.write('\n' + r.self_check.report + '\n');
  if (!r.self_check.ok) process.exitCode = 1;
}
const brief = (sc) => sc && { ok: sc.ok, passed: sc.passed, failed: sc.failed, warnings: sc.warnings, skipped: sc.skipped, screenshots: sc.screenshots };

/** A person at a terminal is not gated; an agent (no terminal) is, unless PGL_PERMISSION_GATE says otherwise. */
const cliGate = () => process.env.PGL_PERMISSION_GATE || (process.stdin.isTTY ? 'off' : 'on');

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const { pos, opt } = parseArgs(rest);
  if (cmd === 'hook') {
    const { runHook } = await import('../plugin/hooks/agent-hook.mjs');
    let input = {};
    try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { input = {}; }
    const res = await runHook(pos[0] || 'claude', pos[1] || 'post', input).catch((e) => { process.stderr.write(`power-grid hook: ${e.message}\n`); return null; });
    if (res) process.stdout.write(JSON.stringify(res));
    return;
  }
  const tbRaw = createToolbox({ outDir: process.cwd(), anyPath: true, gate: cliGate(), gateStore: join(process.cwd(), '.power-grid', 'permission.json') });
  // a blocked tool stops the command with exit code 3 and tells the agent what to do
  const tb = { ...tbRaw, run: (name, args) => { const r = tbRaw.run(name, args); if (r?.blocked) { const e = new Error(r.error); e.blocked = r; throw e; } return r; } };
  const gateNote = (r) => { if (r?.permission?.gate) process.stderr.write(`\nPermission: the next power-grid command that writes is blocked until the user has answered. Ask the user, then: power-grid reply "<their words>"\n`); };
  const mode = opt.cdn ? 'cdn' : undefined;
  switch (cmd) {
    case 'lecture': {
      const text = pos.join(' ');
      const spec = specFrom(opt);
      const r = tb.run('pgl_build_lecture', { ...(text ? { text } : {}), ...(Object.keys(spec).length ? { spec } : {}), ...meta(opt), file: opt.o, mode, ...checkOpts(opt), ...linkOpts(opt) });
      print({ file: r.file, layout_file: r.layout_file, slides: r.slides, bytes: r.bytes, station: r.station, check: { ok: r.check.ok, errors: r.check.errors, warnings: r.check.warnings }, self_check: brief(r.self_check), design_notes: r.design_notes, read_from_text: r.read_from_text?.found, permission: r.permission });
      report(r);
      gateNote(r);
      break;
    }
    case 'equipment': {
      if (!pos[0]) throw new Error('Give an equipment type, e.g. "power-grid equipment pcs". Types: see "power-grid catalog".');
      const spec = specFrom(opt);
      const r = tb.run('pgl_equipment_lecture', { type: pos[0], ...(opt.params ? { params: JSON.parse(opt.params) } : {}), ...(Object.keys(spec).length ? { spec } : {}), ...(opt['max-parts'] ? { max_parts: Number(opt['max-parts']) } : {}), ...meta(opt), file: opt.o, mode, ...checkOpts(opt), ...linkOpts(opt) });
      print({ file: r.file, slides: r.slides, bytes: r.bytes, focus: r.focus, parts: r.parts, check: { ok: r.check.ok, errors: r.check.errors, warnings: r.check.warnings }, self_check: brief(r.self_check), deck_issues: r.deck_issues, permission: r.permission });
      report(r);
      gateNote(r);
      break;
    }
    case 'intro': {
      if (!pos[0]) throw new Error('Give an equipment type or "all", e.g. "power-grid intro pcs".');
      const r = tb.run('pgl_equipment_intro', { type: pos[0], ...(opt.params ? { params: JSON.parse(opt.params) } : {}), ...(opt.o ? { file: opt.o } : {}), ...(opt.image ? { image: opt.image } : {}), ...(opt.lecture ? { lecture_href: opt.lecture } : {}) });
      const { ask_user: ask, ...rest } = r;
      print(rest);
      process.stderr.write(`${r.check.ok ? 'PASS' : 'FAIL'}: intro check${r.check.issues.length ? '\n  ' + r.check.issues.join('\n  ') : ''}\n${ask}\n`);
      if (!r.check.ok) process.exitCode = 1;
      gateNote(r);
      break;
    }
    case 'design': {
      const text = pos.join(' ');
      let spec = specFrom(opt);
      if (text) spec = { ...tb.run('pgl_parse_description', { text }).spec, ...spec };
      const r = tb.run('pgl_design_storage_station', { ...spec, return_layout: true });
      const file = resolve(opt.o || 'layout.json');
      writeFileSync(file, JSON.stringify(r.layout, null, 2));
      print({ file, name: r.name, summary: r.summary, notes: r.notes, check: r.check });
      break;
    }
    case 'check':
      print(tb.run('pgl_check_layout', { layout_path: pos[0], include_info: !!opt.all }));
      break;
    case 'deck': {
      const r = tb.run('pgl_default_deck', { layout_path: pos[0], ...meta(opt), ...linkOpts(opt) });
      const file = resolve(opt.o || 'deck.json');
      writeFileSync(file, JSON.stringify(r.deck, null, 2));
      print({ file, slides: r.slides });
      break;
    }
    case 'link': {
      if (!pos[0]) throw new Error('Give the station: power-grid link layout.json --deck deck.json [-o deck.linked.json], or a lecture .html (its deck is linked).');
      let deck = opt.deck ? readJSON(opt.deck) : undefined;
      if (!deck && /\.html?$/i.test(pos[0])) {
        const m = /<script type="application\/json" id="pgl-data">([\s\S]*?)<\/script>/.exec(readFileSync(resolve(pos[0]), 'utf8'));
        deck = m ? JSON.parse(m[1])?.deck : undefined;
      }
      if (!deck) throw new Error('No deck: give --deck deck.json (power-grid deck layout.json writes one).');
      const r = tb.run('pgl_link_deck', { layout_path: pos[0], deck, ...(opt.max ? { max_links: Number(opt.max) } : {}) });
      const file = resolve(opt.o || String(opt.deck || 'deck.json').replace(/\.json$/i, '') + '.linked.json');
      writeFileSync(file, JSON.stringify(r.deck, null, 2));
      print({ file, added: r.added, interactions: r.interactions, ok: r.ok, issues: r.issues });
      if (!r.ok) process.exitCode = 1;
      break;
    }
    case 'components':
      if (opt.md) print(componentsMarkdown());
      else print(tb.run('pgl_components', pos[0] ? { type: pos[0] } : {}));
      break;
    case 'diagrams':
      if (opt.md) print(diagramsMarkdown());
      else print(tb.run('pgl_diagrams', pos[0] ? { kind: pos[0] } : {}));
      break;
    case 'diagram-library': {
      if (opt.md) { print(readyDiagramsMarkdown()); break; }
      const q = pos[0];
      const isId = q && /[/:]/.test(q);
      const types = new Set(tb.run('pgl_diagram_library', {}).diagrams.map((x) => x.id.split(/[/:]/)[0]));
      const args = !q ? {} : isId ? { id: q } : types.has(q) ? { type: q } : { topic: q };
      if (isId && opt.layout) args.layout_path = opt.layout;
      if (isId && opt.of) args.of = String(opt.of);
      if (isId && opt.params) args.params = JSON.parse(opt.params);
      print(tb.run('pgl_diagram_library', args));
      break;
    }
    case 'diagram-page': {
      if (!pos[0]) throw new Error('Give the page JSON: power-grid diagram-page page.json [-o page.html] ({ "title", "intro", "sections": [{ "id", "title", "text", "diagram" }] }).');
      const j = readJSON(pos[0]);
      const page = j.page || j;
      const r = tb.run('pgl_diagram_page', { ...page, file: opt.o || String(pos[0]).replace(/\.json$/i, '') + '.html', ...checkOpts(opt) });
      const { self_check: sc, ask_user: _ask, ...rest } = r;
      print({ ...rest, self_check: brief(sc) });
      report(r);
      gateNote(r);
      break;
    }
    case 'check-diagrams': {
      if (!pos[0]) throw new Error('Give a JSON file: a list of diagrams, a deck, a page, or { "spec" | "layout", "deck" }.');
      const j = readJSON(pos[0]);
      const layout = opt.layout ? readJSON(opt.layout) : j.layout || (j.spec ? designStation(j.spec).layout : undefined);
      const deck = j.deck || (Array.isArray(j.slides) ? j : undefined);
      const page = j.page || (Array.isArray(j.sections) ? j : undefined);
      const r = tb.run('pgl_check_diagrams', { ...(Array.isArray(j) ? { diagrams: j } : j.kind ? { diagrams: [j] } : {}), ...(deck ? { deck } : {}), ...(page ? { page } : {}), ...(layout ? { layout } : {}) });
      print(r);
      if (!r.ok) process.exitCode = 1;
      break;
    }
    case 'station-diagram': {
      if (!pos[0]) throw new Error('Give the station: power-grid station-diagram layout.json [-o sld.json].');
      const r = tb.run('pgl_station_diagram', { layout_path: pos[0], ...(opt.max ? { max: Number(opt.max) } : {}) });
      if (opt.o) { writeFileSync(resolve(opt.o), JSON.stringify(r.diagram, null, 2)); print({ file: resolve(opt.o), nodes: r.diagram.nodes.length, links: r.diagram.links.length, breakers: r.breakers }); } else print(r);
      break;
    }
    case 'export': {
      const deck = opt.deck ? readJSON(opt.deck) : undefined;
      const r = tb.run('pgl_export_html', { layout_path: pos[0], deck, format: opt.viewer ? 'viewer' : 'deck', file: opt.o, mode, ...meta(opt), ...checkOpts(opt) });
      const { self_check: sc, ask_user: _ask, ...rest } = r;
      print({ ...rest, self_check: brief(sc) });
      report(r);
      gateNote(r);
      break;
    }
    case 'self-check':
    case 'test': {
      if (!pos[0]) throw new Error('Give a lecture .html file or a layout .json file.');
      const isHtml = /\.html?$/i.test(pos[0]);
      const r = tb.run('pgl_self_check', isHtml ? { file: pos[0], ...checkOpts(opt) } : { layout_path: pos[0], ...(opt.deck ? { deck: readJSON(opt.deck) } : {}) });
      if (opt.json) print(r);
      else print(r.report);
      if (!r.ok) process.exitCode = 1;
      break;
    }
    case 'rules':
      print('# Station rules (tested by power-grid self-check)\n' + rulesMarkdown());
      break;
    case 'plan':
      print(tb.run('pgl_plan_svg', { layout_path: pos[0], file: opt.o }));
      break;
    case 'parse':
      print(tb.run('pgl_parse_description', { text: pos.join(' ') }));
      break;
    case 'catalog':
      if (opt.md) print(catalogMarkdown());
      else print(tb.run('pgl_catalog', pos[0] ? { type: pos[0] } : {}));
      break;
    case 'tools': {
      const f = opt.format || 'neutral';
      print(f === 'openai' ? openAITools() : f === 'anthropic' ? anthropicTools() : f === 'mcp' ? mcpTools() : toolDefinitions());
      break;
    }
    case 'run':
      print(tb.run(pos[0], pos[1] ? JSON.parse(pos[1]) : {}));
      break;
    case 'mcp':
      startMcpServer();
      return;
    case 'reply': {
      const text = pos.join(' ').trim();
      if (!text) throw new Error('Give the user\'s own words: power-grid reply "Looks good, now translate the slides".');
      // typed at a terminal by a person: that is the user's answer itself
      const r = process.stdin.isTTY ? tbRaw.userReplied(text) : tbRaw.run('pgl_user_reply', { reply: text });
      print(r);
      break;
    }
    case 'status': {
      const s = tbRaw.permission();
      if (opt.json) print({ mode: tbRaw.gate.mode, waiting: s });
      else print(s ? `Waiting for the user: ${s.files.join(', ')} was built and checked (${s.summary || (s.ok ? 'PASS' : 'FAIL')}). Ask the user, then: power-grid reply "<their words>"` : `No build is waiting for the user (gate: ${tbRaw.gate.mode}).`);
      break;
    }
    case 'setup': {
      if (!pos[0]) throw new Error(`Name the agent: power-grid setup ${SETUP_AGENTS.join('|')}`);
      const r = setupHooks(pos[0], opt.dir ? resolve(opt.dir) : process.cwd());
      print(r);
      break;
    }
    case undefined:
    case 'help':
    case '--help':
    case '-h':
      print(HELP);
      break;
    default:
      process.stderr.write(`Unknown command "${cmd}".\n\n${HELP}`);
      process.exitCode = 2;
  }
}

main().catch((e) => {
  if (e.blocked) {
    process.stderr.write(e.message + '\n');
    print({ blocked: true, permission: e.blocked.permission });
    process.exitCode = 3;
    return;
  }
  process.stderr.write('Error: ' + e.message + '\n');
  process.exitCode = 1;
});
