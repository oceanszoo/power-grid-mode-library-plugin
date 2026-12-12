import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PassThrough } from 'node:stream';
import { createToolbox } from '../src/agent/tools.js';
import { createGate, fileStore, memoryStore, askBlock, READ_ONLY_TOOLS, GATE_HOURS } from '../src/agent/permission.js';
import { createMcpHandler, startMcpServer } from '../src/agent/mcp.js';
import { runHook, normalize } from '../plugin/hooks/agent-hook.mjs';
import { setupHooks } from '../src/agent/setup.js';
import { equipmentIntro } from '../src/agent/intro/page.js';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const CLI = path.join(ROOT, 'bin/power-grid.js');
const tmpDir = (p) => fs.mkdtempSync(path.join(os.tmpdir(), `pgl-${p}-`));
// intro pages are quick to build and check, so most gate tests use them
const build = (tb, type = 'ems') => tb.run('pgl_equipment_intro', { type });

test('gate: a build closes it, write tools are blocked, reading works, the user\'s words open it', () => {
  const tb = createToolbox({ outDir: tmpDir('gate'), gate: 'on' });
  assert.ok(tb.definitions().some((t) => t.name === 'pgl_user_reply'));
  const r = build(tb);
  assert.equal(r.permission.status, 'waiting_for_user');
  assert.match(r.permission.question, /What would you like to do next/);
  assert.ok(tb.permission());
  const b = build(tb, 'pcs');
  assert.equal(b.blocked, true);
  assert.match(b.error, /needs the user's permission/);
  assert.equal(b.permission.files[0], r.file);
  for (const name of ['pgl_design_storage_station', 'pgl_export_html', 'pgl_build_lecture', 'pgl_plan_svg']) assert.equal(tb.run(name, {}).blocked, true, name);
  assert.ok(Array.isArray(tb.run('pgl_catalog', {})));
  assert.ok(tb.run('pgl_components', {}).components.length, 'the page component library is read-only');
  assert.equal(tb.run('pgl_link_deck', { deck: { slides: [] } }).blocked, true);
  assert.ok(tb.run('pgl_parse_description', { text: '5 MW' }).spec);
  assert.throws(() => tb.run('pgl_user_reply', { reply: ' ' }), /own words/);
  const o = tb.run('pgl_user_reply', { reply: 'Looks good, now the PCS page' });
  assert.equal(o.by, 'agent');
  assert.equal(o.was_waiting, true);
  assert.equal(tb.permission(), null);
  assert.ok(build(tb, 'pcs').file);
  // the host program passes on the answer (strongest)
  assert.equal(tb.userReplied('fine').by, 'host');
});

test('gate modes: strict (only the host opens it) and off', () => {
  const strict = createToolbox({ outDir: tmpDir('strict'), gate: 'strict' });
  assert.ok(!strict.definitions().some((t) => t.name === 'pgl_user_reply'));
  build(strict);
  assert.throws(() => strict.run('pgl_user_reply', { reply: 'yes' }), /strict/); // the model cannot open a strict gate
  assert.equal(build(strict, 'pcs').blocked, true);
  strict.userReplied('yes, go on');
  assert.ok(build(strict, 'pcs').file);
  const off = createToolbox({ outDir: tmpDir('off'), gate: 'off' });
  build(off);
  assert.ok(build(off, 'pcs').file);
  assert.equal(off.permission(), null);
});

test('gate state: shared through a file, expires after the timeout, ask block for a failed check', () => {
  const file = path.join(tmpDir('store'), 'permission.json');
  const a = createToolbox({ outDir: path.dirname(file), gate: 'on', gateStore: file });
  build(a);
  const b = createToolbox({ outDir: path.dirname(file), gate: 'on', gateStore: file });
  assert.equal(build(b, 'pcs').blocked, true);
  b.userReplied('ok');
  assert.equal(a.permission(), null);
  let t = 1000;
  const g = createGate({ mode: 'on', store: memoryStore(), now: () => t });
  g.close({ files: ['x.html'], ok: false });
  assert.ok(g.check('pgl_export_html'));
  assert.equal(g.check('pgl_self_check'), null);
  t += GATE_HOURS * 3600e3 + 1;
  assert.equal(g.check('pgl_export_html'), null);
  const fail = askBlock({ ok: false, files: ['x.html'] });
  assert.match(fail.question, /FAILED/);
  assert.ok(fail.options.some((o) => /Fix/.test(o)));
  assert.ok(!askBlock({ ok: true }).options.some((o) => /Fix/.test(o)));
  assert.ok(READ_ONLY_TOOLS.has('pgl_user_reply'));
  assert.equal(fileStore(path.join(path.dirname(file), 'none.json')).read(), null);
});

test('CLI: an agent (no terminal) is blocked with exit code 3 until power-grid reply', () => {
  const dir = tmpDir('cli');
  const env = { ...process.env, PGL_PERMISSION_GATE: '', PGL_RENDER_CHECK: '0' };
  delete env.PGL_PERMISSION_GATE;
  const cli = (...args) => spawnSync(process.execPath, [CLI, ...args], { cwd: dir, encoding: 'utf8', env, stdio: ['pipe', 'pipe', 'pipe'] });
  const a = cli('intro', 'ems', '-o', 'ems.html');
  assert.equal(a.status, 0, a.stderr);
  assert.match(a.stderr, /blocked until the user has answered/);
  assert.match(cli('status').stdout, /Waiting for the user/);
  const b = cli('intro', 'pcs', '-o', 'pcs.html');
  assert.equal(b.status, 3);
  assert.equal(JSON.parse(b.stdout).blocked, true);
  assert.equal(cli('catalog', 'pcs').status, 0);
  assert.equal(cli('reply').status, 1);
  const r = cli('reply', 'Looks good, make the PCS page too');
  assert.equal(JSON.parse(r.stdout).status, 'open');
  assert.equal(cli('intro', 'pcs', '-o', 'pcs.html').status, 0);
  assert.equal(JSON.parse(cli('status', '--json').stdout).waiting.closed, true);
  const off = spawnSync(process.execPath, [CLI, 'intro', 'grid', '-o', 'g.html'], { cwd: dir, encoding: 'utf8', env: { ...env, PGL_PERMISSION_GATE: 'off' } });
  assert.equal(off.status, 0);
});

test('MCP: the server asks the user through a form (elicitation) and opens the gate on the answer', async () => {
  const asked = [];
  const h = createMcpHandler({ outDir: tmpDir('mcp-form'), gate: 'on', request: async (method, params) => { asked.push({ method, params }); return { action: 'accept', content: { next: params.requestedSchema.properties.next.enum[1], note: 'translate to Chinese' } }; } });
  await h({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: { elicitation: {} } } });
  const res = await h({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'pgl_equipment_intro', arguments: { type: 'ems' } } });
  const out = JSON.parse(res.result.content[0].text);
  assert.equal(asked.length, 1);
  assert.equal(asked[0].method, 'elicitation/create');
  assert.match(asked[0].params.message, /intro check → PASS/);
  assert.equal(out.user_answer, 'Change something (I will say what): translate to Chinese');
  assert.equal(out.permission.status, 'answered');
  const next = await h({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'pgl_equipment_intro', arguments: { type: 'pcs' } } });
  assert.equal(next.result.isError, false);
  // the user closes the form: the gate stays closed
  const h2 = createMcpHandler({ outDir: tmpDir('mcp-cancel'), gate: 'on', request: async () => ({ action: 'cancel' }) });
  await h2({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { capabilities: { elicitation: { form: {} } } } });
  const c = JSON.parse((await h2({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'pgl_equipment_intro', arguments: { type: 'ems' } } })).result.content[0].text);
  assert.equal(c.user_answer, null);
  assert.match(c.permission.rule, /closed the form/);
  const blocked = await h2({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'pgl_equipment_intro', arguments: { type: 'pcs' } } });
  assert.equal(blocked.result.isError, true);
});

test('MCP without forms: blocked until pgl_user_reply or the host method; strict hides the tool', async () => {
  const h = createMcpHandler({ outDir: tmpDir('mcp'), gate: 'on' });
  await h({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { capabilities: {} } });
  const init = await h({ jsonrpc: '2.0', id: 9, method: 'initialize', params: {} });
  assert.match(init.result.instructions, /pgl_user_reply/);
  await h({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'pgl_equipment_intro', arguments: { type: 'ems' } } });
  const b = await h({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'pgl_equipment_intro', arguments: { type: 'pcs' } } });
  assert.equal(b.result.isError, true);
  assert.match(b.result.content[0].text, /blocked/);
  const st = await h({ jsonrpc: '2.0', id: 4, method: 'pgl/permission' });
  assert.ok(st.result.waiting.closed);
  await h({ jsonrpc: '2.0', id: 5, method: 'pgl/userReplied', params: { reply: 'go on' } });
  assert.equal((await h({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'pgl_equipment_intro', arguments: { type: 'pcs' } } })).result.isError, false);
  const s = createMcpHandler({ outDir: tmpDir('mcp-strict'), gate: 'strict' });
  const list = await s({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
  assert.ok(!list.result.tools.some((t) => t.name === 'pgl_user_reply'));
  assert.ok(list.result.tools.some((t) => t.name === 'pgl_build_lecture'));
});

test('MCP over stdio: the server sends elicitation/create and waits for the client\'s answer', async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  process.env.PGL_OUT = tmpDir('mcp-stdio');
  const rl = startMcpServer({ input, output, gate: 'on' });
  const lines = [];
  let buf = '';
  const waiters = [];
  output.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const msg = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      lines.push(msg);
      if (msg.method === 'elicitation/create') input.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { action: 'accept', content: { next: 'Looks good, stop here' } } }) + '\n');
      waiters.splice(0).forEach((w) => w());
    }
  });
  const until = async (f) => { for (let k = 0; k < 400 && !f(); k++) await new Promise((r) => { waiters.push(r); setTimeout(r, 50); }); };
  input.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: { elicitation: {} } } }) + '\n');
  input.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'pgl_equipment_intro', arguments: { type: 'ems' } } }) + '\n');
  await until(() => lines.some((l) => l.id === 2));
  rl.close();
  delete process.env.PGL_OUT;
  assert.ok(lines.some((l) => l.method === 'elicitation/create'));
  const out = JSON.parse(lines.find((l) => l.id === 2).result.content[0].text);
  assert.equal(out.user_answer, 'Looks good, stop here');
  assert.match(out.permission.rule, /wants to stop/);
});

test('hooks for Codex, Cursor and Gemini CLI: check after a build, gate before tools, open on the user\'s prompt', async () => {
  const dir = tmpDir('hooks');
  const file = path.join(dir, 'ems-intro.html');
  fs.writeFileSync(file, equipmentIntro('ems').html);
  const cliOut = JSON.stringify({ file, title: 'x', check: { ok: true, issues: [] } });
  const prev = process.env.PGL_PERMISSION_GATE;
  process.env.PGL_PERMISSION_GATE = 'on';
  try {
    // Codex: same field names as Claude Code; apply_patch names its files in the patch text
    const s = `codex-${process.pid}`;
    const post = await runHook('codex', 'post', { session_id: s, cwd: dir, hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: 'node bin/power-grid.js intro ems -o ems-intro.html' }, tool_response: cliOut });
    assert.match(post.hookSpecificOutput.additionalContext, /Intro check of .*PASS/);
    assert.equal(post.hookSpecificOutput.hookEventName, 'PostToolUse');
    const deny = await runHook('codex', 'pre', { session_id: s, cwd: dir, hook_event_name: 'PreToolUse', tool_name: 'apply_patch', tool_input: { command: '*** Begin Patch\n*** Update File: x.js\n' } });
    assert.equal(deny.hookSpecificOutput.permissionDecision, 'deny');
    assert.equal(await runHook('codex', 'pre', { session_id: s, cwd: dir, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'cat ems-intro.html' } }), null);
    assert.ok(await runHook('codex', 'pre', { session_id: s, cwd: dir, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'cat a > b' } }));
    // the CLI gate in the project gets the user's words too
    const cliGate = createGate({ mode: 'on', store: fileStore(path.join(dir, '.power-grid', 'permission.json')) });
    cliGate.close({ files: [file] });
    await runHook('codex', 'prompt', { session_id: s, cwd: dir, hook_event_name: 'UserPromptSubmit', prompt: 'Great, translate it' });
    assert.equal(await runHook('codex', 'pre', { session_id: s, cwd: dir, hook_event_name: 'PreToolUse', tool_name: 'apply_patch', tool_input: {} }), null);
    assert.equal(cliGate.state(), null);
    assert.equal(cliGate.store.read().last_reply.reply, 'Great, translate it');
    assert.deepEqual(normalize('codex', { tool_name: 'apply_patch', tool_input: { command: '*** Add File: a/b.html\n' } }).files, ['a/b.html']);

    // Cursor: additional_context after the tool, the USER approves shell / MCP calls, edits are denied
    const c = { conversation_id: `cursor-${process.pid}`, workspace_roots: [dir] };
    const cp = await runHook('cursor', 'post', { ...c, hook_event_name: 'postToolUse', tool_name: 'Shell', tool_input: { command: 'power-grid intro ems -o ems-intro.html' }, tool_output: cliOut });
    assert.match(cp.additional_context, /PASS/);
    const ask = await runHook('cursor', 'pre', { ...c, hook_event_name: 'beforeShellExecution', command: 'npm run build' });
    assert.equal(ask.permission, 'ask');
    assert.match(ask.user_message, /ask you before the next step/);
    assert.equal((await runHook('cursor', 'pre', { ...c, hook_event_name: 'preToolUse', tool_name: 'Write', tool_input: { file_path: 'a.js' } })).permission, 'deny');
    assert.equal(await runHook('cursor', 'pre', { ...c, hook_event_name: 'preToolUse', tool_name: 'Read', tool_input: {} }), null);
    assert.deepEqual(await runHook('cursor', 'prompt', { ...c, hook_event_name: 'beforeSubmitPrompt', prompt: 'ok' }), { continue: true });
    assert.equal(await runHook('cursor', 'pre', { ...c, hook_event_name: 'beforeShellExecution', command: 'npm run build' }), null);
    // edits of a lecture file are checked too
    const ce = await runHook('cursor', 'post', { ...c, hook_event_name: 'afterFileEdit', file_path: file, edits: [] });
    assert.equal(ce, null); // afterFileEdit has no output fields, but the gate closed:
    assert.equal((await runHook('cursor', 'pre', { ...c, hook_event_name: 'beforeMCPExecution', tool_name: 'x' })).permission, 'ask');

    // Gemini CLI: AfterTool context, BeforeTool decision deny, BeforeAgent opens
    const gm = { session_id: `gemini-${process.pid}`, cwd: dir };
    const gp = await runHook('gemini', 'post', { ...gm, hook_event_name: 'AfterTool', tool_name: 'run_shell_command', tool_input: { command: 'power-grid intro ems -o ems-intro.html' }, tool_response: { llmContent: cliOut } });
    assert.equal(gp.hookSpecificOutput.hookEventName, 'AfterTool');
    const gd = await runHook('gemini', 'pre', { ...gm, hook_event_name: 'BeforeTool', tool_name: 'write_file', tool_input: { file_path: 'a.txt' } });
    assert.equal(gd.decision, 'deny');
    assert.equal(await runHook('gemini', 'pre', { ...gm, hook_event_name: 'BeforeTool', tool_name: 'read_file', tool_input: {} }), null);
    await runHook('gemini', 'prompt', { ...gm, hook_event_name: 'BeforeAgent', prompt: 'next' });
    assert.equal(await runHook('gemini', 'pre', { ...gm, hook_event_name: 'BeforeTool', tool_name: 'write_file', tool_input: {} }), null);
    // the user already answered in the MCP form: report, but no second stop
    const fa = await runHook('gemini', 'post', { ...gm, hook_event_name: 'AfterTool', tool_name: 'mcp_power-grid_pgl_equipment_intro', tool_input: {}, tool_response: { llmContent: JSON.stringify({ file, user_answer: 'Looks good, stop here' }) } });
    assert.match(fa.hookSpecificOutput.additionalContext, /already answered in a form: "Looks good, stop here"/);
    assert.equal(await runHook('gemini', 'pre', { ...gm, hook_event_name: 'BeforeTool', tool_name: 'write_file', tool_input: {} }), null);
    // not a build: nothing
    assert.equal(await runHook('gemini', 'post', { ...gm, hook_event_name: 'AfterTool', tool_name: 'run_shell_command', tool_input: { command: 'ls' }, tool_response: { llmContent: 'a' } }), null);
  } finally {
    if (prev === undefined) delete process.env.PGL_PERMISSION_GATE; else process.env.PGL_PERMISSION_GATE = prev;
  }
});

test('power-grid setup writes and merges the hook files of each agent', () => {
  const dir = tmpDir('setup');
  fs.mkdirSync(path.join(dir, '.codex'));
  fs.writeFileSync(path.join(dir, '.codex/hooks.json'), JSON.stringify({ hooks: { PostToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo mine' }] }] } }));
  for (const agent of ['claude', 'codex', 'cursor', 'gemini']) {
    const r = setupHooks(agent, dir);
    assert.ok(fs.existsSync(r.file), agent);
    setupHooks(agent, dir); // twice: no duplicates
    const cfg = JSON.parse(fs.readFileSync(r.file, 'utf8'));
    const all = JSON.stringify(cfg);
    assert.equal((all.match(/agent-hook\.mjs/g) || []).length, r.events.length, `${agent}: one entry per event`);
    if (agent === 'cursor') { assert.equal(cfg.version, 1); assert.ok(cfg.hooks.beforeShellExecution); }
    if (agent === 'gemini') assert.ok(cfg.hooks.AfterTool && cfg.hooks.BeforeTool && cfg.hooks.BeforeAgent);
    if (agent === 'codex') assert.ok(all.includes('echo mine'), 'other hooks stay');
  }
  fs.writeFileSync(path.join(dir, '.cursor/hooks.json'), '{ broken');
  assert.throws(() => setupHooks('cursor', dir), /not valid JSON/);
  assert.throws(() => setupHooks('nope', dir), /Unknown agent/);
  const out = spawnSync(process.execPath, [CLI, 'setup', 'gemini', '--dir', dir], { encoding: 'utf8' });
  assert.equal(JSON.parse(out.stdout).events.length, 3);
});

test('Python wrapper: asks the user after a build (ask_user) and passes on replies', { skip: spawnSync('python3', ['--version']).status !== 0 && 'python3 not found' }, () => {
  const dir = tmpDir('py');
  const script = `
import sys, json
sys.path.insert(0, ${JSON.stringify(path.join(ROOT, 'plugin/python'))})
from power_grid_tools import PowerGridTools
asked = []
def ask(message, options):
    asked.append(options)
    return "make it bigger"
with PowerGridTools(${JSON.stringify(ROOT)}, out_dir="out", ask_user=ask) as pg:
    r = pg.run("pgl_equipment_intro", {"type": "ems"})
    a = r.get("user_answer")
with PowerGridTools(${JSON.stringify(ROOT)}, out_dir="out") as pg:
    pg.run("pgl_equipment_intro", {"type": "ems"})
    b = pg.run("pgl_equipment_intro", {"type": "pcs"}).get("blocked")
    pg.user_replied("ok")
    c = "file" in pg.run("pgl_equipment_intro", {"type": "pcs"})
print(json.dumps({"a": a, "asked": len(asked), "b": b, "c": c}))
`;
  const r = spawnSync('python3', ['-c', script], { cwd: dir, encoding: 'utf8', env: { ...process.env, PGL_PERMISSION_GATE: 'on' } });
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout.trim().split('\n').pop());
  assert.equal(o.a, 'Change something (I will say what): make it bigger');
  assert.equal(o.asked, 1);
  assert.equal(o.b, true);
  assert.equal(o.c, true);
});
