#!/usr/bin/env node
/**
 * Claude Code hook for power-grid-library (see hooks/hooks.json): `post`, `pre` or `prompt`.
 * Kept for installed plugins; the logic is in ../hooks/agent-hook.mjs, which also serves
 * Codex, Cursor and Gemini CLI.
 */
import { readFileSync } from 'node:fs';
import { runHook } from '../hooks/agent-hook.mjs';

const event = process.argv[2] || 'post';
try {
  let input = {};
  try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { input = {}; }
  const res = await runHook('claude', event, input);
  if (res) process.stdout.write(JSON.stringify(res));
} catch (e) {
  // a hook problem must never block the user's work
  process.stderr.write(`power-grid-library hook (${event}): ${e.message}\n`);
  process.exit(0);
}
