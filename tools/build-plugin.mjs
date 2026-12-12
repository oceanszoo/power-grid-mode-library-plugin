/**
 * Builds the AI plugin files:
 *   dist/power-grid-deck.min.js            browser runtime (three.js + library + deck), global PowerGridDeck
 *   dist/power-grid-library.module.js      ES module bundle of the library (three.js external)
 *   dist/lecture-template.html             empty lecture file that asks for JSON (for chat-only models)
 *   plugin/tools.openai.json               function definitions, OpenAI style
 *   plugin/tools.anthropic.json            tool definitions, Claude API
 *   skills/power-grid-library/reference/catalog.md   equipment catalogue for the skill
 *   skills/power-grid-library/reference/rules.md     the station rules that the self-check tests
 *   skills/power-grid-library/reference/components.md  the page component library and the action vocabulary
 *   skills/power-grid-diagrams/reference/diagrams.md   the diagram kinds (fields, formulas, examples)
 *   skills/power-grid-diagrams/reference/library.md    the ready-made diagrams by name ({ "use": "transformer/losses" })
 *   skills/power-grid-diagrams/reference/example-page.json  a diagram page to start from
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
const ui = await import(r('src/ui/index.js'));
writeFileSync(r('skills/power-grid-library/reference/components.md'), ui.componentsMarkdown());
const dg = await import(r('src/diagrams/index.js'));
mkdirSync(r('skills/power-grid-diagrams/reference'), { recursive: true });
writeFileSync(r('skills/power-grid-diagrams/reference/diagrams.md'), dg.diagramsMarkdown());
writeFileSync(r('skills/power-grid-diagrams/reference/library.md'), dg.readyDiagramsMarkdown());
writeFileSync(r('skills/power-grid-diagrams/reference/example-page.json'), JSON.stringify(dg.EXAMPLE_PAGE, null, 2) + '\n');
const { DIAGRAM_RULES } = await import(r('src/agent/selfcheck.js'));
const diagramRules = DIAGRAM_RULES.map((x) => `| ${x.id} | ${x.title} |`).join('\n');
const { rulesMarkdown } = await import(r('src/core/rules.js'));
writeFileSync(r('skills/power-grid-library/reference/rules.md'), `# Station rules

The self-check (\`pgl_self_check\`, \`power-grid self-check\`, and automatically after every lecture is built) tests these rules and prints pass / fail for each, like a test suite. Generated from \`src/core/rules.js\`.

After the self-check an agent must **stop, show the report to the user and ask for permission** before any next step.
${rulesMarkdown()}

### Simulation, slides and rendering

| Rule | What is checked |
|---|---|
| L5 | The lecture HTML holds only the library runtime and the lecture data: no other scripts, no hand-made 3D, no extra elements |
| S1 | The station runs: discharging at rated power delivers 80–102 % of the target to the grid, no alarms |
| D1 | Every slide points at equipment, sub-devices, breakers and events that exist |
| D2 | Slides are readable: a title, at most 6 bullets, titles under 80 and bullets under 160 characters *(warning)* |
| R1 | In headless Chromium every slide opens without page errors, the 3D model is drawn, and the title and bullets fit at 1280 × 720; screenshots are saved in \`<lecture>.check/\` (skipped when no browser is installed) |

### Page components and their links to the model

| Rule | What is checked |
|---|---|
| U1 | Every block of a slide is a component of the page component library (\`reference/components.md\`): known type, known fields, required fields, unique ids |
| U2 | Every text link \`[words](action)\`, button, click step, \`on.enter\` and \`on.pick\` trigger resolves to known actions that point at equipment, sub-devices, breakers, blocks and slides that exist; no action runs itself |
| R2 | In headless Chromium every link and button is clicked, every click step run with →, every model-click trigger fired: no page errors, and each one changes what the page shows *(warning when one changes nothing)* |

### Diagrams

Lectures with diagram blocks, and diagram pages (\`pgl_diagram_page\`), also run these rules. The diagram library is in \`skills/power-grid-diagrams/reference/diagrams.md\`.

| Rule | What is checked |
|---|---|
${diagramRules}
`);
writeFileSync(r('skills/power-grid-diagrams/reference/rules.md'), `# Diagram rules

The self-check runs these rules on every lecture with diagrams and on every diagram page, like a test suite (pass / fail per rule). Generated from \`src/agent/selfcheck.js\`. After the check an agent must **stop, show the report to the user and ask for permission** before any next step.

| Rule | What is checked |
|---|---|
${diagramRules}

A lecture with diagrams also runs the station rules, the page component rules U1/U2 and the browser checks R1/R2 (\`../../power-grid-library/reference/rules.md\`).
`);

// an empty lecture: open it and paste JSON from any chat model (see plugin/system-prompt.md)
const { deckShell } = await import(r('src/agent/shell.js'));
writeFileSync(r('dist/lecture-template.html'), deckShell({ data: null, runtime: readFileSync(r('dist/power-grid-deck.min.js'), 'utf8'), title: 'Power grid lecture' }));

const kb = (p) => Math.round(statSync(r(p)).size / 1024) + ' KB';
console.log(`dist/power-grid-deck.min.js        ${kb('dist/power-grid-deck.min.js')}`);
console.log(`dist/power-grid-library.module.js  ${kb('dist/power-grid-library.module.js')}`);
console.log('plugin/tools.openai.json, plugin/tools.anthropic.json, skills/power-grid-library/reference/catalog.md, components.md, rules.md, skills/power-grid-diagrams/reference/diagrams.md, library.md, rules.md, example-page.json');
