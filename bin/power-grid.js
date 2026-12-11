#!/usr/bin/env node
/**
 * power-grid: command line for power-grid-library.
 * Run "power-grid help" for the commands.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createToolbox, toolDefinitions, openAITools, anthropicTools, mcpTools } from '../src/agent/tools.js';
import { catalogMarkdown } from '../src/agent/catalog.js';
import { startMcpServer } from '../src/agent/mcp.js';
import { rulesMarkdown } from '../src/core/rules.js';

const HELP = `power-grid: plain text → three.js storage station → HTML lecture

Usage
  power-grid lecture "<description>" [-o lecture.html] [--title T] [--author A] [--lang en] [--cdn]
  power-grid equipment <type> [--params '{json}'] [-o pcs-lecture.html] [--title T] [--author A] [--max-parts 8]
  power-grid intro   <type>|all [--params '{json}'] [-o pcs-intro.html | -o folder] [--image pic.jpg] [--lecture pcs-lecture.html]
  power-grid design  "<description>" | --power 20 [--energy 40] [--grid-kv 110] ... [-o layout.json]
  power-grid check   layout.json
  power-grid self-check lecture.html | layout.json [--deck deck.json] [--no-render-check] [--json]
  power-grid rules   (the library and connection rules that the self-check tests)
  power-grid deck    layout.json [-o deck.json] [--title T]
  power-grid export  layout.json [--deck deck.json] [-o lecture.html] [--viewer] [--cdn]
  power-grid plan    layout.json [-o plan.svg]
  power-grid parse   "<description>"
  power-grid catalog [type] [--md]
  power-grid tools   [--format openai|anthropic|mcp]
  power-grid run     <tool name> '<json arguments>'
  power-grid mcp     (MCP server on stdio; files go to $PGL_OUT or ./power-grid-out)

Design options
  --power MW  --energy MWh  --hours h  --grid-kv kV  --mv-kv kV  --arch auto|mv-skid|pcs-string|dc-coupled
  --pcs MW  --containers n  --chemistry LFP|NMC|NaIon  --svg Mvar  --hz 50|60  --name "Name"  --spec '{json}'
  --no-hv-bay  --grounding auto|resistor|none  --no-grounding  --no-protection  --no-dc

Self-check
  lecture, equipment and export check the file they write, like a test suite: equipment only from the
  library, connection rules, power path battery → PCS → transformer → switchgear → grid, simulation,
  slides, and every slide in a headless browser (when Playwright is installed; --no-render-check skips it).
  The report goes to stderr (stdout stays JSON); the exit code is 1 when a check fails.
  An AI agent must show the report and ask the user before the next step.

Examples
  power-grid lecture "20 MW / 40 MWh storage station, 110 kV grid, with a 5 Mvar SVG" -o lecture.html
  power-grid design --power 100 --energy 400 --grid-kv 220 -o big.json && power-grid export big.json
  power-grid equipment pcs -o pcs-lecture.html          (one device and its sub-devices)
  power-grid equipment transformer --params '{"ratedMVA":50,"hvVoltage":110000,"lvVoltage":35000}'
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
      else if (i + 1 < argv.length && !argv[i + 1].startsWith('--') && !['viewer', 'cdn', 'md', 'json', 'no-hv-bay', 'no-grounding', 'no-protection', 'no-dc', 'no-render-check', 'all'].includes(k)) opt[k] = argv[++i];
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
/** Prints the self-check report after a build (on stderr, so stdout stays JSON); a failed check gives exit code 1. */
function report(r) {
  if (!r.self_check) return;
  process.stderr.write('\n' + r.self_check.report + '\n');
  if (!r.self_check.ok) process.exitCode = 1;
}
const brief = (sc) => sc && { ok: sc.ok, passed: sc.passed, failed: sc.failed, warnings: sc.warnings, skipped: sc.skipped, screenshots: sc.screenshots };

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const { pos, opt } = parseArgs(rest);
  const tb = createToolbox({ outDir: process.cwd(), anyPath: true });
  const mode = opt.cdn ? 'cdn' : undefined;
  switch (cmd) {
    case 'lecture': {
      const text = pos.join(' ');
      const spec = specFrom(opt);
      const r = tb.run('pgl_build_lecture', { ...(text ? { text } : {}), ...(Object.keys(spec).length ? { spec } : {}), ...meta(opt), file: opt.o, mode, ...checkOpts(opt) });
      print({ file: r.file, layout_file: r.layout_file, slides: r.slides, bytes: r.bytes, station: r.station, check: { ok: r.check.ok, errors: r.check.errors, warnings: r.check.warnings }, self_check: brief(r.self_check), design_notes: r.design_notes, read_from_text: r.read_from_text?.found });
      report(r);
      break;
    }
    case 'equipment': {
      if (!pos[0]) throw new Error('Give an equipment type, e.g. "power-grid equipment pcs". Types: see "power-grid catalog".');
      const spec = specFrom(opt);
      const r = tb.run('pgl_equipment_lecture', { type: pos[0], ...(opt.params ? { params: JSON.parse(opt.params) } : {}), ...(Object.keys(spec).length ? { spec } : {}), ...(opt['max-parts'] ? { max_parts: Number(opt['max-parts']) } : {}), ...meta(opt), file: opt.o, mode, ...checkOpts(opt) });
      print({ file: r.file, slides: r.slides, bytes: r.bytes, focus: r.focus, parts: r.parts, check: { ok: r.check.ok, errors: r.check.errors, warnings: r.check.warnings }, self_check: brief(r.self_check), deck_issues: r.deck_issues });
      report(r);
      break;
    }
    case 'intro': {
      if (!pos[0]) throw new Error('Give an equipment type or "all", e.g. "power-grid intro pcs".');
      const r = tb.run('pgl_equipment_intro', { type: pos[0], ...(opt.params ? { params: JSON.parse(opt.params) } : {}), ...(opt.o ? { file: opt.o } : {}), ...(opt.image ? { image: opt.image } : {}), ...(opt.lecture ? { lecture_href: opt.lecture } : {}) });
      const { ask_user: ask, ...rest } = r;
      print(rest);
      process.stderr.write(`${r.check.ok ? 'PASS' : 'FAIL'}: intro check${r.check.issues.length ? '\n  ' + r.check.issues.join('\n  ') : ''}\n${ask}\n`);
      if (!r.check.ok) process.exitCode = 1;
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
      const r = tb.run('pgl_default_deck', { layout_path: pos[0], ...meta(opt) });
      const file = resolve(opt.o || 'deck.json');
      writeFileSync(file, JSON.stringify(r.deck, null, 2));
      print({ file, slides: r.slides });
      break;
    }
    case 'export': {
      const deck = opt.deck ? readJSON(opt.deck) : undefined;
      const r = tb.run('pgl_export_html', { layout_path: pos[0], deck, format: opt.viewer ? 'viewer' : 'deck', file: opt.o, mode, ...meta(opt), ...checkOpts(opt) });
      const { self_check: sc, ask_user: _ask, ...rest } = r;
      print({ ...rest, self_check: brief(sc) });
      report(r);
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
  process.stderr.write('Error: ' + e.message + '\n');
  process.exitCode = 1;
});
