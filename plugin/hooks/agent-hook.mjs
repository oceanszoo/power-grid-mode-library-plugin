#!/usr/bin/env node
/**
 * One hook for every coding agent that has hooks: Claude Code, OpenAI Codex, Cursor and
 * Gemini CLI. Install it with `power-grid setup <agent>` (or the Claude Code plugin).
 *
 *   node agent-hook.mjs <agent> <event>        agent: claude | codex | cursor | gemini
 *
 *   post    after a tool call: when it wrote a lecture (or an intro page) — a pgl_* build tool,
 *           the power-grid CLI, or an edit of such a file — check the file (self-check or intro
 *           check), give the report to the agent and close the permission gate. When the agent
 *           wrote a deck JSON (slides with page components and links), check its components and
 *           bindings (U1, U2) at once and tell the agent what to fix (no gate: nothing was built).
 *   pre     before a tool call: while the gate is closed only reading and asking run. Claude,
 *           Codex, Gemini: other tools are denied with "ask the user first". Cursor: shell and
 *           MCP calls go to the user for approval (permission "ask"), edits are denied.
 *   prompt  the user wrote: the gate opens, and the CLI gate in the project gets the user's words.
 *
 * PGL_PERMISSION_GATE=off keeps the check and turns the gate off. PGL_RENDER_CHECK=0 skips the browser.
 * A hook problem never blocks the user's work: errors exit 0.
 */
import { readFileSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, isAbsolute, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '../../src/agent');
const load = (f) => import(pathToFileURL(join(SRC, f)).href);

const EVENTS = {
  PostToolUse: 'post', PreToolUse: 'pre', UserPromptSubmit: 'prompt', // Claude Code, Codex
  AfterTool: 'post', BeforeTool: 'pre', BeforeAgent: 'prompt', // Gemini CLI
  postToolUse: 'post', afterFileEdit: 'post', afterShellExecution: 'post', afterMCPExecution: 'post', // Cursor
  preToolUse: 'pre', beforeShellExecution: 'pre', beforeMCPExecution: 'pre', beforeSubmitPrompt: 'prompt',
};

const BUILD_TOOL = /pgl_(build_lecture|export_html|equipment_lecture|equipment_intro|diagram_page)$/;
const BUILD_CMD = /power-grid(\.js)?\s+(lecture|equipment|export|intro|diagram-page)\b|pgl_(build_lecture|export_html|equipment_lecture|equipment_intro|diagram_page)|build-demos/;
const SHELL = /^(Bash|Shell|shell|run_shell_command|exec_command|local_shell)$/;
const EDIT = /^(Write|Edit|MultiEdit|apply_patch|write_file|replace|edit_file|Edit File|Write File)$|write|edit|patch|replace/i;

/** Reading and asking: allowed while the gate is closed. */
const READ_ONLY = /^(Read|Glob|Grep|LS|NotebookRead|AskUserQuestion|TodoWrite|TaskList|TaskGet|ListMcpResourcesTool|ReadMcpResourceTool|ExitPlanMode|update_plan|view_image|read_file|read_many_files|list_directory|glob|search_file_content|grep|google_web_search|web_fetch|WebSearch|WebFetch|codebase_search|file_search|list_dir|read_lints)$/;
const READ_ONLY_PGL = /pgl_(self_check|check_layout|check_deck|catalog|components|schema|get_layout|parse_description|user_reply|diagrams|check_diagrams|station_diagram|diagram_library)$/;
const READ_ONLY_CLI = /^\s*(node\s+\S*power-grid(\.js)?|npx\s+(-y\s+)?power-grid|power-grid(\.js)?)\s+(self-check|test|rules|check|catalog|components|help|status|reply|tools|parse|diagrams|check-diagrams|diagram-library)\b/;
const READ_ONLY_SHELL = /^\s*(cat|ls|head|tail|grep|rg|wc|pwd|stat|file|less|tree|git\s+(status|diff|log|show))\b[^>;&|`$]*$/;

/** Every string inside a value. */
function strings(v, acc = []) {
  if (typeof v === 'string') acc.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, acc));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => strings(x, acc));
  return acc;
}

/** The agent's input in one shape. */
export function normalize(agent, input = {}) {
  const ev = input.hook_event_name || '';
  const ti = input.tool_input || {};
  let tool = String(input.tool_name || '');
  let command = String(ti.command || input.command || '');
  if (ev === 'beforeShellExecution' || ev === 'afterShellExecution') tool = 'Shell';
  if (agent === 'gemini' && tool === 'run_shell_command') command = String(ti.command || '');
  const files = [];
  for (const k of ['file_path', 'path', 'filePath', 'absolute_path']) if (typeof ti[k] === 'string') files.push(ti[k]);
  if (typeof input.file_path === 'string') files.push(input.file_path);
  // Codex apply_patch: the patch text names the files
  for (const m of command.matchAll(/^\*\*\* (?:Add|Update) File: (.+)$/gm)) files.push(m[1].trim());
  const response = [input.tool_response, input.tool_output, input.output, input.result_json, input.llmContent].filter((x) => x != null);
  return {
    agent,
    event: ev,
    session: String(input.session_id || input.conversation_id || 'default'),
    cwd: input.cwd || (Array.isArray(input.workspace_roots) && input.workspace_roots[0]) || process.env.CLAUDE_PROJECT_DIR || process.cwd(),
    tool,
    command,
    files,
    response,
    prompt: typeof input.prompt === 'string' ? input.prompt : '',
  };
}

/** The lecture and intro files a tool call has just written. */
export function builtFiles(n) {
  const abs = (p) => (isAbsolute(p) ? p : resolve(n.cwd, p));
  const found = new Set();
  const fromText = (texts) => {
    for (const t0 of texts) {
      for (const t of [t0, t0.replace(/\\"/g, '"').replace(/\\\\/g, '\\')]) {
        for (const m of t.matchAll(/"(?:file|index)"\s*:\s*"((?:[^"\\]|\\.)+?\.html?)"/g)) {
          try { found.add(abs(JSON.parse(`"${m[1]}"`))); } catch { found.add(abs(m[1])); }
        }
      }
    }
  };
  if (BUILD_TOOL.test(n.tool)) fromText(strings(n.response));
  else if (SHELL.test(n.tool) || n.event === 'afterShellExecution') {
    if (BUILD_CMD.test(n.command) && !/\bself-check\b/.test(n.command)) fromText(strings(n.response));
  } else if (EDIT.test(n.tool) || n.event === 'afterFileEdit') {
    for (const f of n.files) if (/\.html?$|\.json$/i.test(f)) found.add(abs(f));
  }
  const out = [];
  for (const f of found) {
    try {
      if (!existsSync(f) || statSync(f).size > 64 * 1024 * 1024) continue;
      const html = readFileSync(f, 'utf8');
      if (/\.json$/i.test(f)) {
        const page = html.includes('"sections"') && html.includes('"diagram"');
        if (!html.includes('"slides"') && !page) continue;
        let j = null;
        try { j = JSON.parse(html); } catch { out.push({ file: f, kind: 'deck', error: 'The file is not valid JSON.' }); continue; }
        const deck = j && Array.isArray(j.slides) ? j : j && j.deck && Array.isArray(j.deck.slides) ? j.deck : null;
        if (deck) out.push({ file: f, kind: 'deck', deck, layout: j.layout || null });
        else if (j && Array.isArray(j.sections)) out.push({ file: f, kind: 'deck', page: j, layout: j.layout || null });
      } else if (html.includes('id="pgl-data"')) out.push({ file: f, kind: 'lecture' });
      else if (html.includes('id="pgl-intro-data"')) out.push({ file: f, kind: 'intro', html });
      else if (html.includes('id="pgl-diagram-data"')) out.push({ file: f, kind: 'diagram-page' });
    } catch { /* unreadable: skip */ }
  }
  return out.slice(0, 3);
}

async function gates(n) {
  const { createGate, fileStore } = await load('permission.js');
  const hook = createGate({ store: fileStore(join(tmpdir(), 'power-grid-library', `gate-${n.agent}-${n.session.replace(/[^\w.-]/g, '_')}.json`)) });
  const cli = createGate({ store: fileStore(join(n.cwd, '.power-grid', 'permission.json')) });
  return { hook, cli };
}

/** What the agent gets back, in its own format. */
function reply(n, kind, text, extra = {}) {
  const a = n.agent;
  if (kind === 'context') {
    if (a === 'cursor') return n.event === 'postToolUse' ? { additional_context: text } : null;
    if (a === 'gemini') return { systemMessage: extra.user, hookSpecificOutput: { hookEventName: 'AfterTool', additionalContext: text } };
    return { systemMessage: extra.user, hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: text } };
  }
  if (kind === 'deny') {
    if (a === 'cursor') {
      // shell and MCP calls go to the user: they decide, not the agent
      if (n.event === 'beforeShellExecution' || n.event === 'beforeMCPExecution') return { permission: 'ask', user_message: extra.user, agent_message: text };
      return { permission: 'deny', user_message: extra.user, agent_message: text };
    }
    if (a === 'gemini') return { decision: 'deny', reason: text, systemMessage: extra.user };
    return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: text } };
  }
  if (kind === 'prompt') return a === 'cursor' ? { continue: true } : null;
  return null;
}

/**
 * Runs one hook call.
 * @returns {Promise<object|null>} the JSON to print (null: print nothing)
 */
export async function runHook(agent, event, input) {
  const n = normalize(agent, input);
  const step = EVENTS[n.event] || event;
  const { hook, cli } = await gates(n);

  if (step === 'prompt') {
    if (hook.isClosed()) hook.open(n.prompt || '(the user wrote)', 'hook');
    if (cli.isClosed()) cli.open(n.prompt || '(the user wrote)', 'hook');
    return reply(n, 'prompt');
  }

  if (step === 'pre') {
    const s = hook.state();
    if (!s) return null;
    if (READ_ONLY.test(n.tool) || READ_ONLY_PGL.test(n.tool)) return null;
    if (SHELL.test(n.tool) && (READ_ONLY_CLI.test(n.command) || READ_ONLY_SHELL.test(n.command))) return null;
    if (agent === 'cursor' && n.event === 'preToolUse' && !EDIT.test(n.tool)) return null; // shell and MCP: asked in their own events
    const { blockedMessage } = await load('permission.js');
    return reply(n, 'deny', `power-grid-library: ${blockedMessage(s, n.tool)} (The user can turn this off with PGL_PERMISSION_GATE=off.)`, {
      user: `power-grid-library: ${(s.files || []).join(', ')} was built and checked (${s.ok ? 'PASS' : 'FAIL'}). The agent should ask you before the next step.`,
    });
  }

  // post: check what was built, report, close the gate
  const all = builtFiles(n);
  const decks = all.filter((f) => f.kind === 'deck');
  const files = all.filter((f) => f.kind !== 'deck');
  if (decks.length && !files.length) {
    const notes = await Promise.all(decks.map(deckNote));
    const bad = notes.filter((x) => !x.ok);
    return reply(n, 'context', notes.map((x) => x.text).join('\n\n') + (bad.length ? '\n\nFix these before you export the lecture (pgl_check_deck checks again).' : ''), { user: `power-grid deck check: ${notes.map((x) => x.line).join('; ')}` });
  }
  if (!files.length) return null;
  const { selfCheck } = await load('selfcheck.js');
  const { checkIntro } = await load('intro/page.js');
  const already = strings(n.response).some((t) => t.includes('self_check') || t.includes('power-grid self-check') || t.includes('intro check'));
  const reports = files.map((f) => {
    if (f.kind === 'intro') {
      const c = checkIntro(f.html);
      return { ok: c.ok, line: `${c.diagrams} diagrams, ${c.issues.length} issues → ${c.ok ? 'PASS' : 'FAIL'}`, report: `Intro check of ${f.file}: ${c.ok ? 'PASS' : 'FAIL'}${c.issues.length ? '\n- ' + c.issues.join('\n- ') : ''}` };
    }
    const r = selfCheck({ file: f.file }, { render: already ? false : 'auto' });
    return { ok: r.ok, line: `${r.counts.pass} passed, ${r.counts.fail} failed, ${r.counts.warn} warnings → ${r.ok ? 'PASS' : 'FAIL'}`, report: r.report };
  });
  const ok = reports.every((r) => r.ok);
  // the user already answered in the MCP server's form (elicitation): no second stop
  const answered = strings(n.response).map((t) => /"user_answer"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(t.replace(/\\"/g, '"'))).find(Boolean);
  if (answered) {
    return reply(n, 'context', [`power-grid-library hook: ${files.map((f) => f.file).join(', ')} was just written and checked.`, ...reports.map((r) => r.report), `The user already answered in a form: "${answered[1]}". Tell the user the check result in one line and do what they answered.`].join('\n\n'), { user: `power-grid self-check: ${reports.map((r) => r.line).join('; ')}.` });
  }
  const closed = hook.close({ files: files.map((f) => f.file), ok, kind: files[0].kind, summary: reports.map((r) => r.line).join('; ') });
  const context = [
    `power-grid-library hook: ${files.map((f) => f.file).join(', ')} was just written, so it was checked.`,
    ...reports.map((r) => r.report),
    closed
      ? 'The hook now blocks every action except reading files and asking the user. End your turn: give the user a short summary of this report (failed checks first), mention the screenshots if any, and ask which next step they want. Continue only after the user answers.'
      : 'Show the user this report and ask for permission before the next step.',
  ].join('\n\n');
  return reply(n, 'context', context, { user: `power-grid self-check: ${reports.map((r) => r.line).join('; ')}. The agent waits for your permission before the next step.` });
}

/** Checks a deck JSON the agent wrote: page components (U1) and bindings (U2), with the station when it can find it. */
async function deckNote(f) {
  if (f.error) return { ok: false, line: `${f.file}: not JSON`, text: `power-grid-library hook: ${f.file}: ${f.error}` };
  const ui = await import(pathToFileURL(join(HERE, '../../src/ui/index.js')).href);
  let layout = f.layout;
  if (!layout) {
    // a layout next to it: name.layout.json, layout.json or station.json
    const base = f.file.replace(/(\.linked)?\.json$/i, '').replace(/\.deck$/i, '');
    for (const c of [`${base}.layout.json`, join(dirname(f.file), 'layout.json'), join(dirname(f.file), 'station.json')]) {
      try { if (existsSync(c)) { const j = JSON.parse(readFileSync(c, 'utf8')); if (Array.isArray(j.equipment)) { layout = j; break; } } } catch { /* next */ }
    }
  }
  if (layout) await import(pathToFileURL(join(HERE, '../../src/equipment/index.js')).href);
  const dg = await import(pathToFileURL(join(HERE, '../../src/diagrams/index.js')).href);
  if (f.page) {
    // a diagram page (pgl_diagram_page input): F1, F2 and its links
    const r = dg.checkDiagramList(dg.pageDiagrams(f.page), { station: layout });
    const problems = [...r.f1, ...r.f2, ...dg.checkPageLinks(f.page)];
    const what = `${r.count} diagrams`;
    if (!problems.length) return { ok: true, line: `${f.file}: OK (${what})`, text: `power-grid-library hook: ${f.file} was written. Diagrams (F1, F2) and links (F4): OK, ${what}.${r.f3.length ? ` Readability (F3): ${r.f3.slice(0, 5).join('; ')}` : ''}` };
    return { ok: false, line: `${f.file}: ${problems.length} problems`, text: `power-grid-library hook: ${f.file} was written. ${problems.length} problem${problems.length > 1 ? 's' : ''} in its diagrams (F1, F2) or links (F4):\n- ${problems.slice(0, 15).join('\n- ')}` };
  }
  const d = dg.checkDeckDiagrams(f.deck, layout);
  const problems = [...ui.checkComponents(f.deck), ...ui.checkInteractions(f.deck, layout), ...d.f1, ...d.f2];
  const c = ui.interactionCounts(f.deck);
  const what = `${c.links} links, ${c.buttons} buttons, ${c.steps} click steps, ${c.blocks} blocks${d.count ? `, ${d.count} diagrams` : ''}`;
  const rules = d.count ? 'Page components (U1), bindings (U2) and diagrams (F1, F2)' : 'Page components (U1) and bindings (U2)';
  if (!problems.length) return { ok: true, line: `${f.file}: OK (${what})`, text: `power-grid-library hook: ${f.file} was written. ${rules}: OK, ${what}${layout ? '' : ' (no station layout found next to it: equipment ids were not checked; pgl_check_deck checks them)'}.${d.f3.length ? ` Readability (F3): ${d.f3.slice(0, 5).join('; ')}` : ''}` };
  return { ok: false, line: `${f.file}: ${problems.length} problems`, text: `power-grid-library hook: ${f.file} was written. ${problems.length} problem${problems.length > 1 ? 's' : ''} in its ${d.count ? 'page components (U1), bindings (U2) or diagrams (F1, F2)' : 'page components (U1) or bindings (U2)'}:\n- ${problems.slice(0, 15).join('\n- ')}` };
}

async function main() {
  const [agent = 'claude', event = 'post'] = process.argv.slice(2);
  let input = {};
  try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { input = {}; }
  const res = await runHook(agent, event, input);
  if (res) process.stdout.write(JSON.stringify(res));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    process.stderr.write(`power-grid-library hook: ${e.message}\n`);
    process.exit(0);
  });
}
