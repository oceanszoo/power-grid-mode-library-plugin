#!/usr/bin/env node
/**
 * Claude Code hook for power-grid-library (see hooks/hooks.json).
 *
 *   post    PostToolUse: when a tool call has just written a lecture HTML (pgl_build_lecture,
 *           pgl_export_html, pgl_equipment_lecture, the power-grid CLI, or a Write/Edit of a
 *           lecture file), run the self-check (library and connection rules, power path,
 *           simulation, slides, rendering), give the report to Claude and to the user, and
 *           open the permission gate.
 *   pre     PreToolUse: while the gate is open, only read-only tools and asking the user are
 *           allowed. Every other tool is denied with the reason "ask the user first".
 *   prompt  UserPromptSubmit: the user answered, so the gate closes.
 *
 * Turn the gate off (keep the self-check): PGL_PERMISSION_GATE=off.
 * Turn the browser part off: PGL_RENDER_CHECK=0.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, isAbsolute, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const GATE_DIR = join(tmpdir(), 'power-grid-library');
const GATE_HOURS = 6;
const mode = process.argv[2] || 'post';

/** Tools that only read or ask: allowed while the gate is open. */
const READ_ONLY = new Set(['Read', 'Glob', 'Grep', 'LS', 'NotebookRead', 'AskUserQuestion', 'TodoWrite', 'TaskList', 'TaskGet', 'ListMcpResourcesTool', 'ReadMcpResourceTool', 'ExitPlanMode']);
const READ_ONLY_PGL = /pgl_(self_check|check_layout|check_deck|catalog|schema|get_layout|plan_svg)$/;
const READ_ONLY_BASH = /^\s*(node\s+\S*power-grid(\.js)?|npx\s+power-grid|power-grid(\.js)?)\s+(self-check|test|rules|check|catalog|help)\b/;

function readInput() {
  try { return JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { return {}; }
}
const gateFile = (input) => join(GATE_DIR, `gate-${String(input.session_id || 'default').replace(/[^\w.-]/g, '_')}.json`);
const out = (obj) => process.stdout.write(JSON.stringify(obj));

/** Every string inside a value (tool responses can be objects, arrays or JSON text). */
function strings(v, acc = []) {
  if (typeof v === 'string') acc.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, acc));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => strings(x, acc));
  return acc;
}

/** The lecture HTML files a tool call has just written. */
function builtFiles(input) {
  const name = String(input.tool_name || '');
  const ti = input.tool_input || {};
  const cwd = input.cwd || process.cwd();
  const abs = (p) => (isAbsolute(p) ? p : resolve(cwd, p));
  const found = new Set();
  const fromText = (texts) => {
    for (const t0 of texts) {
      for (const t of [t0, t0.replace(/\\"/g, '"').replace(/\\\\/g, '\\')]) {
        for (const m of t.matchAll(/"file"\s*:\s*"((?:[^"\\]|\\.)+?\.html?)"/g)) {
          try { found.add(abs(JSON.parse(`"${m[1]}"`))); } catch { found.add(abs(m[1])); }
        }
      }
    }
  };
  if (/pgl_(build_lecture|export_html|equipment_lecture)$/.test(name)) fromText(strings(input.tool_response));
  else if (name === 'Bash') {
    const cmd = String(ti.command || '');
    if (/power-grid(\.js)?\s+(lecture|equipment|export)\b|pgl_(build_lecture|export_html|equipment_lecture)|build-demos/.test(cmd) && !/\bself-check\b/.test(cmd)) fromText(strings(input.tool_response));
  } else if (['Write', 'Edit', 'MultiEdit'].includes(name)) {
    const f = ti.file_path || ti.path;
    if (f && /\.html?$/i.test(f)) found.add(abs(f));
  }
  return [...found].filter((f) => {
    try { return existsSync(f) && statSync(f).size < 64 * 1024 * 1024 && readFileSync(f, 'utf8').includes('id="pgl-data"'); } catch { return false; }
  });
}

async function post() {
  const input = readInput();
  const files = builtFiles(input).slice(0, 3);
  if (!files.length) return;
  const { selfCheck } = await import(pathToFileURL(join(HERE, '../../src/agent/selfcheck.js')).href);
  // the tools and the CLI already ran the browser part when their result has a self-check
  const already = strings(input.tool_response).some((t) => t.includes('self_check') || t.includes('power-grid self-check'));
  const reports = files.map((file) => selfCheck({ file }, { render: already ? false : 'auto' }));
  const ok = reports.every((r) => r.ok);
  const gate = !['off', '0', 'false', 'no'].includes(String(process.env.PGL_PERMISSION_GATE || '').toLowerCase());
  if (gate) {
    mkdirSync(GATE_DIR, { recursive: true });
    writeFileSync(gateFile(input), JSON.stringify({ files, ok, time: Date.now(), cwd: input.cwd }));
  }
  const counts = reports.map((r) => `${r.counts.pass} passed, ${r.counts.fail} failed, ${r.counts.warn} warnings → ${r.ok ? 'PASS' : 'FAIL'}`).join('; ');
  const context = [
    'power-grid-library hook: a lecture was just written, so it was self-checked (rules L1–L5 library, C1–C7 connections, P1–P7 power path, G1–G2 control and grounding, S1 simulation, D1–D2 slides, R1 rendering).',
    ...reports.map((r) => r.report),
    already ? 'R1 (browser) was not repeated by the hook: see the self-check in the tool result itself.' : '',
    gate
      ? 'The hook now blocks every action except reading files and asking the user. End your turn: give the user a short summary of this report (failed checks first), mention the screenshots if any, and ask which next step they want. Continue only after the user answers.'
      : 'Show the user this report and ask for permission before the next step.',
  ].filter(Boolean).join('\n\n');
  out({
    systemMessage: `power-grid self-check: ${counts}. Claude waits for your permission before the next step.`,
    hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: context },
  });
}

function pre() {
  const input = readInput();
  const f = gateFile(input);
  if (!existsSync(f)) return;
  let g = {};
  try { g = JSON.parse(readFileSync(f, 'utf8')); } catch { /* broken gate file: treat as open */ }
  if (Date.now() - (g.time || 0) > GATE_HOURS * 3600e3) { rmSync(f, { force: true }); return; }
  const name = String(input.tool_name || '');
  if (READ_ONLY.has(name) || READ_ONLY_PGL.test(name)) return;
  if (name === 'Bash' && READ_ONLY_BASH.test(String(input.tool_input?.command || ''))) return;
  out({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: `power-grid-library: the lecture ${(g.files || []).join(', ')} was just built and self-checked (${g.ok ? 'PASS' : 'FAIL'}). The user must give permission before the next step. Do not call more tools: end your turn now, show the self-check report and ask the user what to do next. (Reading files and asking the user are still allowed. The user can turn this off with PGL_PERMISSION_GATE=off.)`,
    },
  });
}

function prompt() {
  const input = readInput();
  rmSync(gateFile(input), { force: true });
}

try {
  if (mode === 'pre') pre();
  else if (mode === 'prompt') prompt();
  else await post();
} catch (e) {
  // a hook problem must never block the user's work
  process.stderr.write(`power-grid-library hook (${mode}): ${e.message}\n`);
  process.exit(0);
}
