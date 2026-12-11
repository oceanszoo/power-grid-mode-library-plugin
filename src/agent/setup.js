/**
 * `power-grid setup <agent>`: writes the hook configuration of a coding agent into a project,
 * so the agent checks every lecture it builds and then waits for the user. The file is merged:
 * other hooks stay, older power-grid entries are replaced.
 *
 *   claude   .claude/settings.json   (or install the Claude Code plugin instead)
 *   codex    .codex/hooks.json
 *   cursor   .cursor/hooks.json
 *   gemini   .gemini/settings.json
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOOK = resolve(dirname(fileURLToPath(import.meta.url)), '../../plugin/hooks/agent-hook.mjs');
const q = (s) => (/[\s"']/.test(s) ? JSON.stringify(s) : s);
const cmd = (agent, event) => `node ${q(HOOK)} ${agent} ${event}`;
const ours = (h) => /agent-hook\.mjs|power-grid(\.js)?\s+hook\b|self-check-hook\.mjs/.test(JSON.stringify(h));

/** The hooks each agent gets: [event, matcher, step, timeout]. */
const PLAN = {
  claude: { file: '.claude/settings.json', events: [['PostToolUse', '^(Bash|Write|Edit|MultiEdit)$|pgl_', 'post', 300], ['PreToolUse', '*', 'pre', 15], ['UserPromptSubmit', null, 'prompt', 15]] },
  codex: { file: '.codex/hooks.json', events: [['PostToolUse', '^(Bash|apply_patch)$|pgl_', 'post', 300], ['PreToolUse', '*', 'pre', 15], ['UserPromptSubmit', null, 'prompt', 15]] },
  gemini: { file: '.gemini/settings.json', events: [['AfterTool', 'run_shell_command|write_file|replace|pgl_', 'post', 300000], ['BeforeTool', '.*', 'pre', 15000], ['BeforeAgent', null, 'prompt', 15000]] },
  cursor: { file: '.cursor/hooks.json', events: [['postToolUse', null, 'post'], ['afterFileEdit', null, 'post'], ['preToolUse', null, 'pre'], ['beforeShellExecution', null, 'pre'], ['beforeMCPExecution', null, 'pre'], ['beforeSubmitPrompt', null, 'prompt']] },
};
export const SETUP_AGENTS = Object.keys(PLAN);

/**
 * @param {string} agent claude | codex | cursor | gemini
 * @param {string} [dir] project folder
 * @returns {{ file: string, events: string[], note: string }}
 */
export function setupHooks(agent, dir = process.cwd()) {
  const plan = PLAN[agent];
  if (!plan) throw new Error(`Unknown agent "${agent}". Use one of: ${SETUP_AGENTS.join(', ')}.`);
  const file = join(dir, plan.file);
  let cfg = {};
  if (existsSync(file)) {
    try { cfg = JSON.parse(readFileSync(file, 'utf8') || '{}'); } catch (e) { throw new Error(`${file} is not valid JSON (${e.message}); fix it or add the hooks by hand (see AGENTS.md).`); }
  }
  if (agent === 'cursor') cfg.version = cfg.version || 1;
  cfg.hooks = cfg.hooks || {};
  for (const [event, matcher, step, timeout] of plan.events) {
    const list = (cfg.hooks[event] || []).filter((h) => !ours(h));
    if (agent === 'cursor') list.push({ command: cmd(agent, step) });
    else list.push({ ...(matcher ? { matcher } : {}), hooks: [{ type: 'command', command: cmd(agent, step), ...(timeout ? { timeout } : {}) }] });
    cfg.hooks[event] = list;
  }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(cfg, null, 2) + '\n');
  const note = {
    claude: 'Claude Code reads it at the next start (or install the plugin instead: /plugin marketplace add oceanszoo/power-grid-mode-library-plugin).',
    codex: 'Codex asks you to review and trust new hooks: run /hooks in Codex once.',
    cursor: 'Cursor reloads hooks.json by itself; while the gate is closed it asks you before shell and MCP calls.',
    gemini: 'Gemini CLI reads it at the next start.',
  }[agent];
  return { file, events: plan.events.map((e) => e[0]), note };
}
