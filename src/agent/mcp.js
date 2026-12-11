/**
 * A small MCP server (Model Context Protocol, stdio transport, JSON-RPC 2.0,
 * one message per line). No dependencies.
 *
 *   tools      every tool of tools.js (pgl_build_lecture, pgl_design_storage_station …)
 *   resources  the skill guide, the equipment catalogue and the JSON schemas
 *   prompts    "storage_lecture": plain text → finished lecture
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { createToolbox, mcpTools } from './tools.js';
import { catalogMarkdown } from './catalog.js';
import { DECK_SCHEMA } from './deck.js';
import { DESIGN_SPEC_SCHEMA } from '../core/design.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PKG = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

const INSTRUCTIONS = `power-grid-library builds three.js models of battery energy storage stations from plain text and saves them as a slide-style HTML lecture (live 3D model and electrical values on every slide).
Fast path: call pgl_build_lecture with the user's text. Custom path: pgl_design_storage_station → pgl_default_deck → edit the slides (titles, bullets, notes, language) → pgl_export_html. Check hand-edited layouts with pgl_check_layout. Tell the user the path of the html file.
Self-check rule: every tool that writes a lecture runs a test-like self-check (equipment only from the library, connection rules, power path battery → PCS → transformer → switchgear → grid, simulation, slides, rendering) and returns "self_check" and "ask_user". After a lecture is written: show the self-check report to the user, look at the screenshots it lists, then STOP and ask the user for permission before any next step. Do not fix, rebuild, export or publish until the user answers. Run pgl_self_check again after any hand edit.`;

function text(file) {
  const f = join(ROOT, file);
  return existsSync(f) ? readFileSync(f, 'utf8') : '';
}

const RESOURCES = [
  { uri: 'pgl://skill', name: 'Skill guide', description: 'How to turn a description into a lecture with these tools.', mimeType: 'text/markdown', read: () => text('skills/power-grid-library/SKILL.md') },
  { uri: 'pgl://rules', name: 'Station rules', description: 'The library and connection rules that the self-check tests (L1–L5, C1–C7, P1–P7, G1–G2).', mimeType: 'text/markdown', read: () => text('skills/power-grid-library/reference/rules.md') },
  { uri: 'pgl://catalog', name: 'Equipment catalogue', description: 'Equipment types, ports, parameters and breakers.', mimeType: 'text/markdown', read: () => catalogMarkdown() },
  { uri: 'pgl://schema/layout', name: 'Layout schema', description: 'JSON Schema of a station layout.', mimeType: 'application/json', read: () => text('schema/station.schema.json') },
  { uri: 'pgl://schema/deck', name: 'Deck schema', description: 'JSON Schema of a lecture deck.', mimeType: 'application/json', read: () => JSON.stringify(DECK_SCHEMA, null, 2) },
  { uri: 'pgl://schema/spec', name: 'Design spec schema', description: 'JSON Schema of the designer input.', mimeType: 'application/json', read: () => JSON.stringify(DESIGN_SPEC_SCHEMA, null, 2) },
];

const PROMPTS = [
  {
    name: 'storage_lecture',
    description: 'Make a slide lecture with a live 3D model of a battery energy storage station from a plain-text description.',
    arguments: [
      { name: 'description', description: 'The station, e.g. "50 MW / 100 MWh, 110 kV grid, with SVG".', required: true },
      { name: 'language', description: 'Language of the slide text, e.g. English or Chinese.', required: false },
      { name: 'audience', description: 'Who the lecture is for, e.g. "first-year electrical engineering students".', required: false },
    ],
    get: (a) => `Make a lecture about this battery energy storage station: ${a.description}
1. Call pgl_design_storage_station with the numbers you read from the description (only powerMW is required).
2. Call pgl_default_deck with the layout_id.
3. Rewrite the slide titles, bullets and speaker notes for ${a.audience || 'the audience'}${a.language ? ` in ${a.language} (set deck.lang)` : ''}. Keep every slide's focus, mode, openBreakers, event and live fields unless you have a reason to change them.
4. Call pgl_export_html with the layout_id and your deck. Give me the path of the html file and a short summary of the station.`,
  },
];

/**
 * Creates a message handler. Returns null for notifications.
 * @param {object} [o] { outDir }
 */
export function createMcpHandler(o = {}) {
  const tb = createToolbox({ outDir: o.outDir || process.env.PGL_OUT || 'power-grid-out' });
  const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
  const fail = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

  return async function handle(msg) {
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return msg && msg.id != null ? fail(msg.id, -32600, 'Invalid request') : null;
    const { id, method, params = {} } = msg;
    const isNote = id === undefined || id === null;
    try {
      let result;
      switch (method) {
        case 'initialize':
          result = {
            protocolVersion: VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[1],
            capabilities: { tools: { listChanged: false }, resources: { listChanged: false }, prompts: { listChanged: false } },
            serverInfo: { name: 'power-grid-library', title: 'Power grid library', version: PKG.version },
            instructions: INSTRUCTIONS,
          };
          break;
        case 'ping':
          result = {};
          break;
        case 'tools/list':
          result = { tools: mcpTools() };
          break;
        case 'tools/call': {
          try {
            const out = tb.run(params.name, params.arguments || {});
            const report = out?.self_check?.report || (params.name === 'pgl_self_check' ? out?.report : null);
            result = { content: [{ type: 'text', text: JSON.stringify(out, null, 1) }, ...(report ? [{ type: 'text', text: report }] : [])], isError: false };
          } catch (e) {
            result = { content: [{ type: 'text', text: 'Error: ' + e.message }], isError: true };
          }
          break;
        }
        case 'resources/list':
          result = { resources: RESOURCES.map(({ read, ...r }) => r) };
          break;
        case 'resources/read': {
          const r = RESOURCES.find((x) => x.uri === params.uri);
          if (!r) return isNote ? null : fail(id, -32002, `Resource not found: ${params.uri}`);
          result = { contents: [{ uri: r.uri, mimeType: r.mimeType, text: r.read() }] };
          break;
        }
        case 'prompts/list':
          result = { prompts: PROMPTS.map(({ get, ...p }) => p) };
          break;
        case 'prompts/get': {
          const p = PROMPTS.find((x) => x.name === params.name);
          if (!p) return isNote ? null : fail(id, -32602, `Unknown prompt: ${params.name}`);
          const a = params.arguments || {};
          if (!a.description) return isNote ? null : fail(id, -32602, 'Missing argument: description');
          result = { description: p.description, messages: [{ role: 'user', content: { type: 'text', text: p.get(a) } }] };
          break;
        }
        default:
          if (isNote) return null; // notifications/initialized, notifications/cancelled …
          return fail(id, -32601, `Method not found: ${method}`);
      }
      return isNote ? null : ok(id, result);
    } catch (e) {
      return isNote ? null : fail(id, -32603, e.message);
    }
  };
}

/** Runs the server on stdin / stdout. */
export function startMcpServer(o = {}) {
  const handle = createMcpHandler(o);
  const input = o.input || process.stdin;
  const output = o.output || process.stdout;
  const rl = createInterface({ input, crlfDelay: Infinity });
  rl.on('line', async (line) => {
    if (!line.trim()) return;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      output.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n');
      return;
    }
    const batch = Array.isArray(msg) ? msg : [msg];
    for (const m of batch) {
      const res = await handle(m);
      if (res) output.write(JSON.stringify(res) + '\n');
    }
  });
  return rl;
}
