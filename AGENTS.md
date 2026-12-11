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

Full workflow and rules (including when to show whole units, inside views, exploded views or one sub-device): `skills/power-grid-library/SKILL.md`. Deck fields: `skills/power-grid-library/reference/deck.md`. Equipment types and ports: `skills/power-grid-library/reference/catalog.md`.

## When changing the library itself

- ES modules, no build step for `src/`. `three` is a peer dependency. `src/core`, `src/sim` and `src/agent` (except `deck-runtime.js`) must not touch the DOM; only `src/three`, `src/equipment/parts.js` and `src/agent/deck-runtime.js` import three.js (`src/equipment/subparts.js` draws through `ctx` and imports nothing).
- Sub-devices: each equipment file has `parts: (p) => [...]` (id, name, group, description, `at`/`rot` per copy, `size`, `build(ctx, p, i)`, `live(state, p, inst, station, i)`, optional `path`, `breaker`, `explode`, `view`). Shared sub-device models are in `src/equipment/subparts.js`. Keep part ids stable: decks refer to them (`"P1:igbt"`).
- Equipment lives in modules: `src/equipment/grid/`, `src/equipment/storage/`. New domains (substation, solar, wind) get their own folder and are added to `MODULES` in `src/equipment/index.js`.
- Colours: DC orange `#ff8a3d`, AC ≤ 1 kV cyan `#2fbaff`, 1–52 kV violet `#b08cff`, > 52 kV pink `#ff6b8b`, data green `#4ee08a`.
- After changes: `npm run build && npm test`. For visual checks: `node tools/deck-shot.mjs <html> <prefix> 1,2,3` (headless Chrome).
- Demo gallery (GitHub Pages, `demos/`): `npm run build && npm run demos`, then `node tools/demo-thumbs.mjs --all` for the pictures. The demo pages load `../dist/power-grid-deck.min.js`, so rebuild them when the deck format changes.
- Keep tool names (`pgl_*`) and the deck/layout formats backward compatible; add fields instead of renaming them.
