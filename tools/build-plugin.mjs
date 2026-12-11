/**
 * Builds the AI plugin files:
 *   dist/power-grid-deck.min.js            browser runtime (three.js + library + deck), global PowerGridDeck
 *   dist/power-grid-library.module.js      ES module bundle of the library (three.js external)
 *   dist/lecture-template.html             empty lecture file that asks for JSON (for chat-only models)
 *   plugin/tools.openai.json               function definitions, OpenAI style
 *   plugin/tools.anthropic.json            tool definitions, Claude API
 *   skills/power-grid-library/reference/catalog.md   equipment catalogue for the skill
 *
 *   node tools/build-plugin.mjs
 */
import { build } from 'esbuild';
import { writeFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const r = (p) => resolve(ROOT, p);
const pkg = JSON.parse(readFileSync(r('package.json'), 'utf8'));
const threeVer = JSON.parse(readFileSync(r('node_modules/three/package.json'), 'utf8')).version;
const banner = `/*! power-grid-library ${pkg.version} | MIT License | https://github.com/oceanszoo/power-grid-mode-library-plugin
 *  includes three.js ${threeVer} | MIT License | Copyright © 2010-2024 three.js authors */`;

mkdirSync(r('dist'), { recursive: true });
await build({
  entryPoints: [r('src/agent/deck-runtime.js')],
  bundle: true,
  format: 'iife',
  globalName: 'PowerGridDeck',
  minify: true,
  target: ['es2020'],
  legalComments: 'none',
  banner: { js: banner },
  outfile: r('dist/power-grid-deck.min.js'),
  logLevel: 'warning',
});
await build({
  entryPoints: [r('src/index.js')],
  bundle: true,
  format: 'esm',
  external: ['three', 'three/*'],
  target: ['es2020'],
  banner: { js: `/*! power-grid-library ${pkg.version} | MIT License */` },
  outfile: r('dist/power-grid-library.module.js'),
  logLevel: 'warning',
});

const agent = await import(r('src/agent/index.js'));
mkdirSync(r('plugin'), { recursive: true });
writeFileSync(r('plugin/tools.openai.json'), JSON.stringify(agent.openAITools(), null, 2) + '\n');
writeFileSync(r('plugin/tools.anthropic.json'), JSON.stringify(agent.anthropicTools(), null, 2) + '\n');
mkdirSync(r('skills/power-grid-library/reference'), { recursive: true });
writeFileSync(r('skills/power-grid-library/reference/catalog.md'), agent.catalogMarkdown());

// an empty lecture: open it and paste JSON from any chat model (see plugin/system-prompt.md)
const { deckShell } = await import(r('src/agent/shell.js'));
writeFileSync(r('dist/lecture-template.html'), deckShell({ data: null, runtime: readFileSync(r('dist/power-grid-deck.min.js'), 'utf8'), title: 'Power grid lecture' }));

const kb = (p) => Math.round(statSync(r(p)).size / 1024) + ' KB';
console.log(`dist/power-grid-deck.min.js        ${kb('dist/power-grid-deck.min.js')}`);
console.log(`dist/power-grid-library.module.js  ${kb('dist/power-grid-library.module.js')}`);
console.log('plugin/tools.openai.json, plugin/tools.anthropic.json, skills/power-grid-library/reference/catalog.md');
