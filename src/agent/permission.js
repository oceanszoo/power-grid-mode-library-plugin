/**
 * The permission gate: after a lecture (or an intro page) is built and checked, the agent
 * must show the user the check result and ask before the next step. This module is the one
 * place that rule lives; every entry point uses it:
 *
 *   JS toolbox (OpenAI / Claude tool calling)  createToolbox({ gate })        memory store
 *   MCP server (any MCP client, Python)        same toolbox + elicitation     memory store
 *   CLI (coding agents without hooks)          power-grid … / reply / status  file store in .power-grid/
 *   Agent hooks (Claude Code, Codex, Cursor, Gemini CLI)  plugin/hooks/agent-hook.mjs  file store in tmp
 *
 * While the gate is closed only reading and checking tools run; everything that writes,
 * designs or exports answers "blocked: ask the user first". It opens when the user's reply
 * arrives: from the host program (strongest), from an MCP form the user filled in
 * (elicitation), from a hook that saw the user's next message, or from the agent passing
 * the user's own words to pgl_user_reply (weakest, but recorded).
 *
 * Modes: "on" (default), "strict" (only the host can open it: pgl_user_reply is not
 * offered to the model), "off" (no gate; the check and the ask_user text stay).
 * Environment: PGL_PERMISSION_GATE=on|strict|off.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';

/** Tools that only read or check: they run while the gate is closed. */
export const READ_ONLY_TOOLS = new Set(['pgl_catalog', 'pgl_schema', 'pgl_get_layout', 'pgl_self_check', 'pgl_check_layout', 'pgl_check_deck', 'pgl_parse_description', 'pgl_user_reply', 'pgl_components', 'pgl_diagrams', 'pgl_check_diagrams', 'pgl_station_diagram', 'pgl_diagram_library']);

/** How long a closed gate lasts if nobody answers (then it opens by itself). */
export const GATE_HOURS = 6;

/** The next steps offered to the user (MCP forms, CLI prompt, the ask block). */
export const NEXT_STEPS = [
  { id: 'done', label: 'Looks good, stop here' },
  { id: 'fix', label: 'Fix the failed checks' },
  { id: 'change', label: 'Change something (I will say what)' },
  { id: 'publish', label: 'Publish or share it' },
];

export function gateMode(given) {
  const m = String(given ?? process.env.PGL_PERMISSION_GATE ?? 'on').toLowerCase();
  if (['off', '0', 'false', 'no'].includes(m)) return 'off';
  if (m === 'strict') return 'strict';
  return 'on';
}

/** In-memory gate state (toolbox, MCP server). */
export function memoryStore() {
  let s = null;
  return { read: () => s, write: (v) => { s = v; }, clear: () => { s = null; } };
}

/** Gate state in a JSON file (CLI calls and hooks run in separate processes). */
export function fileStore(file) {
  return {
    file,
    read() {
      try { return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null; } catch { return null; }
    },
    write(v) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(v, null, 1)); },
    clear() { rmSync(file, { force: true }); },
  };
}

const list = (a) => (a && a.length ? a.join(', ') : 'the file');

/**
 * What the agent must tell and ask the user, as data every agent can follow.
 * @param {{ ok?: boolean, files?: string[], kind?: string, summary?: string }} info
 */
export function askBlock(info = {}) {
  const what = info.kind === 'intro' ? 'intro page' : info.kind === 'diagram-page' ? 'diagram page' : 'lecture';
  const question = info.ok === false
    ? `The ${what} was built, but some checks FAILED. May I fix them, or what would you like to do?`
    : `The ${what} was built and passed the check. What would you like to do next?`;
  return {
    required: true,
    status: 'waiting_for_user',
    files: info.files || [],
    check: info.summary || (info.ok === false ? 'FAIL' : 'PASS'),
    question,
    options: NEXT_STEPS.filter((s) => info.ok === false || s.id !== 'fix').map((s) => s.label),
    rule: 'Show the user the check result, ask the question, then end your turn and wait. Tools that write, design or export are blocked until the user answers.',
    how_to_continue: 'When the user has answered, call pgl_user_reply with the user\'s own words (CLI: power-grid reply "<their words>"), then do what they asked.',
  };
}

/** The text of a blocked call. */
export function blockedMessage(state, tool) {
  return `Blocked: ${tool ? `${tool} needs` : 'this needs'} the user's permission. ${list(state.files)} was just built and checked (${state.ok === false ? 'FAIL' : 'PASS'}). `
    + 'Show the user the check result and ask what to do next, then end your turn. When the user has answered, pass their words to pgl_user_reply '
    + '(CLI: power-grid reply "<their words>") and continue. Reading and checking tools still work.';
}

/**
 * @param {{ mode?: string, store?: object, now?: () => number }} [o]
 */
export function createGate(o = {}) {
  const mode = gateMode(o.mode);
  const store = o.store || memoryStore();
  const now = o.now || Date.now;
  const log = [];

  function state() {
    if (mode === 'off') return null;
    const s = store.read();
    if (!s || !s.closed) return null;
    if (now() - (s.time || 0) > GATE_HOURS * 3600e3) { store.clear(); return null; }
    return s;
  }

  return {
    mode,
    store,
    log,
    /** Closes the gate after a build. */
    close(info = {}) {
      if (mode === 'off') return null;
      const s = { closed: true, time: now(), files: info.files || [], ok: info.ok !== false, kind: info.kind || 'lecture', summary: info.summary || '' };
      store.write(s);
      return s;
    },
    /** The open gate is null; a closed one returns what was built. */
    state,
    isClosed: () => !!state(),
    /** null when the tool may run, else the blocked answer. */
    check(tool) {
      const s = state();
      if (!s || READ_ONLY_TOOLS.has(tool)) return null;
      return { blocked: true, error: blockedMessage(s, tool), permission: askBlock(s) };
    },
    /**
     * Opens the gate with the user's reply.
     * @param {string} reply the user's own words
     * @param {'host'|'form'|'hook'|'agent'} [by] who passed it on
     */
    open(reply, by = 'host') {
      const s = state();
      const entry = { time: now(), by, reply: String(reply ?? '').slice(0, 2000), files: s?.files || [] };
      log.push(entry);
      const prev = store.read() || {};
      store.write({ closed: false, time: now(), last_reply: entry, history: [...(prev.history || []), entry].slice(-20) });
      return { status: 'open', was_waiting: !!s, ...entry };
    },
  };
}
