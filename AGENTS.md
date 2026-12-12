# AGENTS.md

Instructions for AI coding agents (Codex, Claude Code, Cursor, Aider, …) working with power-grid-library.

## What this repository is

A three.js equipment library for power grids (first module: battery energy storage) plus a plugin that turns a plain-text station description into a one-file HTML lecture deck with a live 3D model on every slide.

## When a user asks for a storage station model or lecture

Do not write three.js code by hand. Use the tools:

```bash
npm install && npm run build                     # once; builds dist/power-grid-deck.min.js
node bin/power-grid.js lecture "<description>" -o lecture.html --author "<name>"
```

For custom slides: `design` → `deck` → edit `deck.json` (titles, bullets, notes, `lang`) → `export`:

```bash
node bin/power-grid.js design --power 50 --energy 100 --grid-kv 110 --svg 10 -o station.json
node bin/power-grid.js deck station.json -o deck.json
# edit deck.json
node bin/power-grid.js export station.json --deck deck.json -o lecture.html
node bin/power-grid.js check station.json        # after hand edits of station.json
```

One device and its sub-devices: `node bin/power-grid.js equipment <type> -o <type>-lecture.html`.

Interactive pages (people click a word, a button or a step and the model changes): assemble the slides from the **page component library** (`node bin/power-grid.js components`, `skills/power-grid-library/reference/components.md`): `text`, `list`, `buttons`, `caption`, `value`, `steps` blocks beside or over the model, `[words](action)` links in the text, `steps` and `on.enter` / `on.pick`. Actions are data, such as `"explode:P1"`, `"P1:igbt"`, `"open:SWG.f1"`, `"charge;power:50"` or `{ "focus": "T1", "say": "…" }`; never write HTML or scripts. `lecture`, `equipment` and `deck` link the text by themselves; for your own deck: `node bin/power-grid.js link station.json --deck deck.json`. `self-check` tests the units (U1), every binding (U2) and clicks every one in a browser (R2). Example: `examples/decks/interactive-demo.json`.

Diagrams (one-line diagrams, P-Q circles, phasors, waveforms, frequency dips, loss curves, day charts, live trends, control loops): take a ready-made one by name from the **diagram library** (`node bin/power-grid.js diagram-library [type|name]`: `{ "use": "transformer/losses", "of": "MT" }`, `{ "use": "pcs:igbt" }`, `{ "use": "station/pq" }`), or fill in a diagram kind (`node bin/power-grid.js diagrams [kind]`); `skills/power-grid-diagrams/`; never draw SVG or write scripts. In a lecture: a `{ "type": "diagram", "id": "pq", "diagram": { "kind": "pq", "S": "station", "live": true } }` block, or a slide with `"kind": "diagram"` (diagrams on a large board, the 3D model in a window); `{ "kind": "single-line", "from": "station" }` draws the lecture's station, and its breakers open the model's breakers. Actions `set:<id>=<value>` move a diagram's slider, `mark:<id>:<part>` highlight a part. Without 3D: `node bin/power-grid.js diagram-page page.json -o page.html`. Check before building: `node bin/power-grid.js check-diagrams deck.json --layout station.json`. The self-check adds F1–F4 and R3. Example: `examples/decks/diagram-demo.json`.

How the parameters of one device shape the grid (an intro page with interactive diagrams, no 3D): `node bin/power-grid.js intro <type> -o <type>-intro.html` (`--params '{json}'` for other ratings, `intro all -o intro` for all 14 pages and an index). It checks the page it writes (PASS / FAIL on stderr); then show the user the page and ask before the next step, as after a lecture.

### After the HTML is built: self-check, then ask the user (required)

`lecture`, `equipment` and `export` self-check the file they write, like a test suite (report on stderr, exit code 1 when a rule fails): equipment only from the library (L1–L5), the connection rules (C1–C7), the power path battery → PCS → transformer → switchgear → grid (P1–P7), EMS and grounding (G1–G2), the simulation (S1), the slides (D1–D2), the page units and their links to the model (U1–U2), the diagrams (F1–F4), and every slide in a headless browser with every link, button and step clicked and every diagram drawn (R1–R3, when Playwright is installed). Rules: `node bin/power-grid.js rules` or `skills/power-grid-library/reference/rules.md`. Check again after any hand edit:

```bash
node bin/power-grid.js self-check lecture.html     # or a layout .json
```

Then STOP: show the user the report (failed rules first, then warnings, and the screenshots in `lecture.check/`), ask which next step they want, and wait for the answer. Do not fix, rebuild or publish anything before the user gives permission. Never add equipment, meshes or scripts that do not come from the library.

This is enforced. After a build the CLI closes a permission gate in `.power-grid/`: the next command that writes, designs or exports exits with **code 3** ("Blocked: … needs the user's permission"). Reading and checking (`self-check`, `check`, `catalog`, `status`) still work. When the user has answered, pass on their own words, then continue:

```bash
node bin/power-grid.js reply "<the user's answer, word for word>"
node bin/power-grid.js status                      # is a build waiting for the user?
```

Never call `reply` with your own decision or before the user wrote. Agents with hooks do this by themselves: `node bin/power-grid.js setup codex` (or `cursor`, `gemini`, `claude`) installs a hook that checks every build, blocks other actions until the user writes, and passes the user's message on.

Claude Code: install this repository as a plugin (`/plugin marketplace add oceanszoo/power-grid-mode-library-plugin`, then `/plugin install power-grid-library@power-grid-library`). Its hooks run the self-check after every build and allow only reading and asking until the user writes again. Codex, Cursor, Gemini CLI: `node bin/power-grid.js setup <agent>` in the project.

Full workflow and rules (including when to show whole units, inside views, exploded views or one sub-device): `skills/power-grid-library/SKILL.md`. Deck fields: `skills/power-grid-library/reference/deck.md`. Page units and actions: `skills/power-grid-library/reference/components.md`. Equipment types and ports: `skills/power-grid-library/reference/catalog.md`.

## When changing the library itself

- ES modules, no build step for `src/`. `three` is a peer dependency. `src/core`, `src/sim` and `src/agent` (except `deck-runtime.js`, and `intro/runtime.js`, whose functions go into the intro pages as text) must not touch the DOM; only `src/three`, `src/equipment/parts.js` and `src/agent/deck-runtime.js` import three.js (`src/equipment/subparts.js` draws through `ctx` and imports nothing).
- Sub-devices: each equipment file has `parts: (p) => [...]` (id, name, group, description, `at`/`rot` per copy, `size`, `build(ctx, p, i)`, `live(state, p, inst, station, i)`, `specs(p, i)` (rating plate, 3–6 rows from the parameters), optional `path`, `breaker`, `explode`, `view`). Inside `build`, `ctx.mark(text, x, y, z)` names a piece for the yellow callouts (keep at least 3 per sub-device at the high level; `ctx.quiet(fn)` hides the callouts of shared models drawn inside a bigger one). Shared sub-device models are in `src/equipment/subparts.js`; `test/parts.test.js` checks that every sub-device has a rating plate, callouts and valid live rows. Keep part ids stable: decks refer to them (`"P1:igbt"`).
- Equipment lives in modules: `src/equipment/grid/`, `src/equipment/storage/`. New domains (substation, solar, wind) get their own folder and are added to `MODULES` in `src/equipment/index.js`.
- Colours: DC orange `#ff8a3d`, AC ≤ 1 kV cyan `#2fbaff`, 1–52 kV violet `#b08cff`, > 52 kV pink `#ff6b8b`, data green `#4ee08a`.
- Station rules live in `src/core/rules.js` (`STATION_RULES`, `runStationRules`); the self-check in `src/agent/selfcheck.js` and `src/agent/render-check.mjs`; the permission gate in `src/agent/permission.js` (used by the toolbox, the MCP server with its elicitation form, the CLI); the hook for Claude Code, Codex, Cursor and Gemini CLI in `plugin/hooks/agent-hook.mjs` (`hooks/hooks.json`, `.claude-plugin/`, `src/agent/setup.js` writes the other agents' hook files); `test/permission.test.js` covers every entry point. Add a rule there, with a test in `test/selfcheck.test.js`; `npm run build` regenerates `reference/rules.md`.
- After changes: `npm run build && npm test` (`PGL_TEST_RENDER=1 npm test` also runs the browser test). For visual checks: `node tools/deck-shot.mjs <html> <prefix> 1,2,3` (headless Chrome).
- Demo gallery (GitHub Pages, `demos/`): `npm run build && npm run demos`, then `node tools/demo-thumbs.mjs --all` for the pictures. The demo pages load `../dist/power-grid-deck.min.js`, so rebuild them when the deck format changes.
- Intro pages: content in `src/agent/intro/storage.js` and `grid.js` (one function per type: `role`, `node`, `main[]`, `parts{}` with an entry for EVERY sub-device id, variants included), diagram templates in `kit.js`, page and `checkIntro` in `page.js`; the page draws with the diagram engine (`runtime.js` mounts it; it imports only the engine's text and CSS). A new equipment type or sub-device needs intro content, or `test/intro.test.js` fails. Formulas are expressions of the diagram formula language (`t` axis, `x` slider, numbers baked in; no JS).
- Page component library (the second library) in `src/ui/`: `registry.js` (`defineComponent`, `LAYOUTS`, `checkComponents` = U1), one file per component in `src/ui/components/` (`render(b, ctx)` returns an HTML string with `ctx.rich()` for linked text and `ctx.ref(action)` for `data-pgl-do`; no DOM, no three.js; `css`, `example`, optional `check` and `triggers`), `actions.js` (link syntax, shorthands, `resolveAction`, `checkInteractions` = U2, `autoLink`), `catalog.js` (`pgl_components`, `reference/components.md`). Only `src/agent/deck-runtime.js` touches the DOM and runs the actions (the dispatching engine: `run`, `applyStep`, `relate`); `src/agent/render-check.mjs` `clickEverything` is R2. A new component: add its file, import it in `src/ui/index.js`, keep it in `sideEffects` of package.json (esbuild drops it otherwise), and `test/ui.test.js` checks its example. A new action verb: `STEP_FIELDS` in `actions.js`, `applyStep` in the runtime, a line in `SHORTHANDS`, and a check in `checkInteractions`.
- Diagram library (the third library) in `src/diagrams/`: `library.js` holds the ready-made diagrams by name (equipment ones come from the intro content: `<type>/<name>` via `MAIN_NAMES`, `<type>:<part>`; topics via `defineTopicDiagram`) and `resolveUse` fills one in (called from `resolveStationDiagram`, so checks, runtime and pages all see a plain diagram); keep the names stable, decks refer to them. `kit.js` is the engine, one self-contained function `diagramKit()` (no imports, no outer names: it is stringified into pages and also runs in Node for the checks) with the safe formula language (`evaluate`, `compile`), the drawing of every kind, `mount` (slider, readouts, clicks, live values) and `figureHTML`; `registry.js` (`defineDiagram`, fields, `elementsOf`, `diagramTriggers`); one file per kind in `kinds/` (fields, description, example, optional `check`; drawing in the kit's `KINDS`); `station.js` (single-line diagram of a station, ratings, breakers); `check.js` (F1–F3); `page.js` (diagram pages, F4); `catalog.js` (`pgl_diagrams`, `reference/diagrams.md`). A new kind: its file in `kinds/` (and `kinds/index.js`), its drawing in the kit, an example that passes F1–F3 (`test/diagrams.test.js` checks every example). In lectures the `diagram` component (`src/ui/components/diagram.js`) places it, `deck-runtime.js` mounts it (`mountDiagrams`, `set`/`mark` steps, `liveValues`), `render-check.mjs` checks it (R3).
- Keep tool names (`pgl_*`) and the deck/layout formats backward compatible; add fields instead of renaming them.
