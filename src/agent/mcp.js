/**
 * A small MCP server (Model Context Protocol, stdio transport, JSON-RPC 2.0,
 * one message per line). No dependencies.
 *
 *   tools      every tool of tools.js (pgl_build_lecture, pgl_design_storage_station …)
 *   resources  the skill guide, the equipment catalog and the JSON schemas
 *   prompts    "storage_lecture": plain text → finished lecture
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { createToolbox } from './tools.js';
import { NEXT_STEPS } from './permission.js';
import { catalogMarkdown } from './catalog.js';
import { DECK_SCHEMA } from './deck.js';
import { DESIGN_SPEC_SCHEMA } from '../core/design.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PKG = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

const INSTRUCTIONS = `power-grid-library builds three.js models of battery energy storage stations from plain text and saves them as a slide-style HTML lecture (live 3D model and electrical values on every slide).
Fast path: call pgl_build_lecture with the user's text. Custom path: pgl_design_storage_station → pgl_default_deck → edit the slides (titles, bullets, notes, language) → pgl_export_html. Check hand-edited layouts with pgl_check_layout. Tell the user the path of the html file.
Self-check rule: every tool that writes a lecture (or an intro page) runs a test-like check (equipment only from the library, connection rules, power path battery → PCS → transformer → switchgear → grid, simulation, slides, rendering) and returns "self_check", "ask_user" and "permission". After a file is written: show the check report to the user, look at the screenshots it lists, then STOP and ask the user what to do next. The server enforces this: until the user has answered, tools that write, design or export answer "blocked" (reading and checking tools still work). When your client supports forms (elicitation), the server asks the user itself and returns "user_answer"; otherwise, when the user has answered in the chat, call pgl_user_reply with their own words, then continue. Run pgl_self_check again after any hand edit.`;

function text(file) {
  const f = join(ROOT, file);
  return existsSync(f) ? readFileSync(f, 'utf8') : '';
}

const RESOURCES = [
  { uri: 'pgl://skill', name: 'Skill guide', description: 'How to turn a description into a lecture with these tools.', mimeType: 'text/markdown', read: () => text('skills/power-grid-library/SKILL.md') },
  { uri: 'pgl://rules', name: 'Station rules', description: 'The library and connection rules that the self-check tests (L1–L5, C1–C7, P1–P7, G1–G2).', mimeType: 'text/markdown', read: () => text('skills/power-grid-library/reference/rules.md') },
  { uri: 'pgl://catalog', name: 'Equipment catalog', description: 'Equipment types, ports, parameters and breakers.', mimeType: 'text/markdown', read: () => catalogMarkdown() },
  { uri: 'pgl://schema/layout', name: 'Layout schema', description: 'JSON Schema of a station layout.', mimeType: 'application/json', read: () => text('schema/station.schema.json') },
  { uri: 'pgl://schema/deck', name: 'Deck schema', description: 'JSON Schema of a lecture deck.', mimeType: 'application/json', read: () => JSON.stringify(DECK_SCHEMA, null, 2) },
  { uri: 'pgl://schema/spec', name: 'Design spec schema', description: 'JSON Schema of the designer input.', mimeType: 'application/json', read: () => JSON.stringify(DESIGN_SPEC_SCHEMA, null, 2) },
];

const PROMPTS = [
  {
    name: 'storage_lecture',
    description: 'Make a slide lecture with a live 3D model of a battery energy storage station from a plain-text description.',
    arguments: [
      { name: 'description', description: 'The station, e.g. "50 MW / 100 MWh, 138 kV grid, with a STATCOM".', required: true },
      { name: 'language', description: 'Language of the slide text, e.g. English or Spanish.', required: false },
      { name: 'audience', description: 'Who the lecture is for, e.g. "first-year electrical engineering students".', required: false },
    ],
    get: (a) => `Make a lecture about this battery energy storage station: ${a.description}
1. Call pgl_design_storage_station with the numbers you read from the description (only powerMW is required).
2. Call pgl_default_deck with the layout_id.
3. Rewrite the slide titles, bullets and speaker notes for ${a.audience || 'the audience'}${a.language ? ` in ${a.language} (set deck.lang)` : ''}. Keep every slide's focus, mode, openBreakers, event and live fields unless you have a reason to change them.
4. Call pgl_export_html with the layout_id and your deck. Give me the path of the html file and a short summary of the station.`,
  },
];

/** The form the user fills in after a build (MCP elicitation, flat schema). */
function permissionForm(r) {
  const p = r.permission;
  const failed = (r.self_check?.failed || r.check?.issues || []).slice(0, 5);
  const message = [
    `power-grid-library: ${p.files.join(', ') || 'the file'} was built and checked: ${p.check}.`,
    failed.length ? `Failed:\n- ${failed.join('\n- ')}` : '',
    p.question,
  ].filter(Boolean).join('\n\n');
  return {
    message,
    requestedSchema: {
      type: 'object',
      properties: {
        next: { type: 'string', title: 'Next step', enum: p.options, default: p.options[0] },
        note: { type: 'string', title: 'Anything to add (what to change, which language …)' },
      },
      required: ['next'],
    },
  };
}

/**
 * Creates a message handler. Returns null for notifications.
 * @param {object} [o]
 * @param {string} [o.outDir]
 * @param {'on'|'strict'|'off'} [o.gate] permission gate (default $PGL_PERMISSION_GATE or "on")
 * @param {(method: string, params: object) => Promise<object>} [o.request] sends a request to the client (for elicitation)
 */
export function createMcpHandler(o = {}) {
  const tb = createToolbox({ outDir: o.outDir || process.env.PGL_OUT || 'power-grid-out', gate: o.gate });
  const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
  const fail = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
  let canAsk = false;

  /** Asks the user through the client's form; opens the gate on an answer. */
  async function askUser(r) {
    if (!canAsk || !o.request || ['0', 'off', 'false'].includes(String(process.env.PGL_ELICIT || '').toLowerCase())) return;
    try {
      const res = await o.request('elicitation/create', permissionForm(r));
      if (res?.action === 'accept' && res.content?.next) {
        const answer = res.content.note ? `${res.content.next}: ${res.content.note}` : String(res.content.next);
        tb.userReplied(answer);
        r.user_answer = answer;
        r.permission = { ...r.permission, status: 'answered', gate: 'open', rule: 'The user answered in a form: do what the answer says (ask in the chat if it is unclear).' };
        if (/stop here/i.test(res.content.next)) r.permission.rule = 'The user is happy and wants to stop: give a short summary and end your turn.';
      } else {
        r.user_answer = null;
        r.permission = { ...r.permission, rule: `The user closed the form (${res?.action || 'no answer'}). Ask in the chat what to do next and wait; then call pgl_user_reply with their words.` };
      }
    } catch (e) {
      r.permission = { ...r.permission, form_error: e.message };
    }
  }

  return async function handle(msg) {
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return msg && msg.id != null ? fail(msg.id, -32600, 'Invalid request') : null;
    const { id, method, params = {} } = msg;
    const isNote = id === undefined || id === null;
    try {
      let result;
      switch (method) {
        case 'initialize':
          canAsk = !!params.capabilities?.elicitation && (params.capabilities.elicitation.form !== undefined || Object.keys(params.capabilities.elicitation).length === 0 || !params.capabilities.elicitation.url);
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
          result = { tools: tb.definitions().map((t) => ({ name: t.name, description: t.description, inputSchema: t.input_schema })) };
          break;
        case 'tools/call': {
          try {
            const out = tb.run(params.name, params.arguments || {});
            if (out?.permission && tb.permission()) await askUser(out);
            const report = out?.self_check?.report || (params.name === 'pgl_self_check' ? out?.report : null);
            result = { content: [{ type: 'text', text: JSON.stringify(out, null, 1) }, ...(report ? [{ type: 'text', text: report }] : [])], isError: !!out?.blocked };
          } catch (e) {
            result = { content: [{ type: 'text', text: 'Error: ' + e.message }], isError: true };
          }
          break;
        }
        // for programs that host the model (the Python wrapper, your own client): not offered as tools
        case 'pgl/userReplied':
          if (!params.reply) return isNote ? null : fail(id, -32602, 'Missing "reply": the user\'s own words.');
          result = tb.userReplied(params.reply);
          break;
        case 'pgl/permission':
          result = { mode: tb.gate.mode, waiting: tb.permission(), next_steps: NEXT_STEPS.map((s) => s.label) };
          break;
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
  const input = o.input || process.stdin;
  const output = o.output || process.stdout;
  const pending = new Map();
  let seq = 0;
  // requests from the server to the client (elicitation): answered by a line with the same id
  const request = (method, params) => new Promise((resolveP, rejectP) => {
    const id = `pgl-${++seq}`;
    const timer = setTimeout(() => { pending.delete(id); rejectP(new Error('no answer from the client in 30 minutes')); }, 30 * 60e3);
    timer.unref?.();
    pending.set(id, { resolve: (v) => { clearTimeout(timer); resolveP(v); }, reject: (e) => { clearTimeout(timer); rejectP(e); } });
    output.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
  const handle = createMcpHandler({ ...o, request });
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
      if (m && m.method === undefined && m.id != null && pending.has(m.id)) {
        const p = pending.get(m.id);
        pending.delete(m.id);
        if (m.error) p.reject(new Error(m.error.message || 'client error'));
        else p.resolve(m.result);
        continue;
      }
      handle(m).then((res) => { if (res) output.write(JSON.stringify(res) + '\n'); });
    }
  });
  return rl;
}
