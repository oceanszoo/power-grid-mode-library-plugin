# power-grid-library

**Open-source three.js equipment library for power grids, with a plugin that lets any AI agent turn plain text into a 3D station and a slide-style HTML lecture.**

Energy storage is the first module. Every piece of equipment is a parametric 3D model that also knows its electrical side: ports (DC, AC, data), voltages, ratings and losses. It also contains the models of its **sub-devices** (battery racks, IGBT modules, DC-link capacitors, transformer core and windings, vacuum breakers, relays …), each with its own live values, so a viewer or an AI agent can show the whole unit, look inside it, explode it, or explain one sub-device. From a short description, power-grid-library:

- designs a complete, valid station (standard ratings, feeders, busbar sections, cable sizes, positions),
- builds the 3D scene, with cables, busbars and overhead lines routed between the ports,
- checks the wiring (wrong voltage, AC to DC, missing transformer, overloaded cable, islands, …),
- **tests every lecture it builds** like a code test (20 written connection rules, the HTML, the slides, the simulation and a headless-browser run), then tells the agent to stop and ask the user before the next step,
- runs a live power-flow simulation (charge, discharge, EMS strategies, frequency response, losses, state of charge),
- stays fast on very large sites (level of detail, instancing, label and particle limits),
- and exports **one HTML file**: a lecture deck where every slide drives the live 3D model, from the site overview down to one sub-device,
- with **interactive pages**: slides are assembled from a second library of page components (text box, list, button row, caption, live value, step list), and a dispatching engine links them to the model: click a word, a button or a step and the model changes (explode the PCS, open a breaker, charge, show the IGBT bridge …); click the model and the matching words light up,
- and **diagrams** from a third library: the station's single-line diagram (click a breaker and it opens in the 3D model), P-Q capability circles with the live operating point, phasors, waveforms, frequency dips, loss and efficiency curves, day charts, live trends and control loops, filled in as JSON by the agent, beside the model, on a diagram slide or on a page of their own.
- and follows **North American grid practice** by default: 60 Hz, ANSI C84.1 voltage classes (34.5 kV collection, 69 / 115 / 138 / 230 / 345 kV interconnection), IEEE C57 transformer and IEEE C37 switchgear ratings (rated maximum voltage, BIL, three-cycle breakers), IEEE C57.13 instrument transformers (5 A CTs, 120 V VTs), ANSI C12.20 revenue meters, a 125 V DC station battery, 480 V auxiliaries, NERC PRC-029 voltage ride-through and IEEE 2800 frequency droop, and a grounded wye-wye main transformer (YNyn0d1, buried delta tertiary) whose 34.5 kV star point is grounded through a neutral grounding reactor sized to keep the collection system effectively grounded (a zig-zag grounding transformer with a 400 A resistor stays as `grounding: "resistor"`). 50 Hz and IEC voltages stay available as options (`frequencyHz: 50`, `gridKV: 110`, `mvKV: 35`).

```bash
git clone https://github.com/oceanszoo/power-grid-mode-library-plugin power-grid-library && cd power-grid-library
npm install && npm run build
node bin/power-grid.js lecture "20 MW / 40 MWh storage station, 138 kV grid, with a 5 Mvar STATCOM" -o lecture.html
# open lecture.html in a browser: arrow keys change slides, N = speaker notes, G = all slides, F = full screen
node bin/power-grid.js equipment pcs -o pcs-lecture.html    # one device and what is inside it
node bin/power-grid.js intro pcs -o pcs-intro.html          # how each PCS parameter shapes the grid, with diagrams
```

**Live demos:** [oceanszoo.github.io/power-grid-mode-library-plugin/demos](https://oceanszoo.github.io/power-grid-mode-library-plugin/demos/): an [interactive page](https://oceanszoo.github.io/power-grid-mode-library-plugin/demos/interactive-demo.html) where words, buttons and steps drive the model, a [lecture with diagrams](https://oceanszoo.github.io/power-grid-mode-library-plugin/demos/diagram-demo.html) (the station's single-line diagram drives the model's breakers) and a [page of diagrams](https://oceanszoo.github.io/power-grid-mode-library-plugin/demos/diagram-page.html), three full station lectures, one lecture for each of the 16 equipment types and [an intro page for each type](https://oceanszoo.github.io/power-grid-mode-library-plugin/demos/intro/) (how its parameters shape the grid), all built by this library (files in [`demos/`](demos/); [one-file sample](demos/sample-lecture-one-file.html) that also works offline).

> Status: 0.13.3 (relay time-current curves follow IEEE C37.112 and the US U1–U5 curves: the MV feeder and incomer relays use U3 very inverse with time dials 2 and 4, kept one coordination time interval (0.2 s, IEEE 242) apart; `relayTime`, `relayFormula` and `RELAY_CURVES` in the core; IEEE C57.13 metering class on the switchgear CTs). Before: 0.13.2 (US wording on every page: ground fault and grounding instead of earth fault and earthing, STATCOM instead of SVG, loop-feed MV switchgear instead of RMU, AGC and voltage schedule instead of AVC, DNP3, IEEE C57.13 CT classes, phase tags A, B, C, gallons and US spelling; ids such as the event "earth-fault" and the type "svg" stay). Before: 0.13.1 (the main transformer grounds the 34.5 kV system through a neutral grounding reactor at its star point, YNyn0d1 with a buried delta tertiary, effectively grounded; the HV neutral is solidly grounded through a neutral CT). Before: 0.13.0 (North American defaults: 60 Hz, ANSI C84.1 voltages 34.5 / 138 / 230 kV, IEEE C57 / C37 / C57.13 ratings, ANSI C12.20 meters, 125 V DC, 480 V auxiliaries, NERC PRC-029 ride-through, IEEE 2800 droop; the text reader reads English only). Before: 0.12.0 (split-winding transformers: split factor, impedance to one half and between the halves, the load of each half, a split main transformer feeding two MV busbar sections; gas-insulated switchgear (GIS) with busbars, breakers, three-position switches, CTs, VTs, arresters, bushings or cables and gas monitoring, as an option instead of the outdoor HV bay; see-through buildings around indoor equipment: GIS hall with crane, MV switch room, control room; diagram library: 135 ready-made diagrams by name, one per main parameter and sub-device of every equipment type plus station and grid topics, filled in from the station's own units; 10 diagram kinds in a safe formula language, bound to the lecture and the 3D model, standalone diagram pages, checked by F1–F4 and a browser run R3, with its own sub-skill; interactive pages: a second library of page components (text boxes, buttons, captions, live values, step lists) and a dispatching engine that links text, buttons and clicks to the 3D model, checked by U1, U2 and a browser click-through R2; check, then ask the user, enforced for every kind of agent: MCP, tool calling, Python, CLI agents, Claude Code, Codex, Cursor and Gemini CLI hooks, chat-only; equipment intro pages with interactive diagrams; rating plates and callouts on every sub-device). The API can still change.

---

## Contents

1. [AI plugin: plain text → lecture](#ai-plugin-plain-text--lecture)
2. [Self-check after every build](#self-check-after-every-build), then [ask the user, for every agent](#then-ask-the-user-enforced-for-every-kind-of-agent)
3. [The lecture deck](#the-lecture-deck), then [interactive pages: page components and the dispatching engine](#interactive-pages-page-components-and-the-dispatching-engine), then [diagrams: the diagram library](#diagrams-the-diagram-library)
4. [Equipment intro pages](#equipment-intro-pages-how-each-parameter-shapes-the-grid)
5. [Deploy](#deploy)
6. [Quick start (library)](#quick-start)
7. [Examples and demo](#examples-and-demo)
8. [Equipment in the library](#equipment-in-the-library) (and [sub-devices](#sub-devices-whole-unit-inside-exploded))
9. [Station layout JSON](#station-layout-json)
10. [Ports and connection rules](#ports-and-connection-rules)
11. [Layout check (validation)](#layout-check-validation)
12. [Simulation](#simulation)
13. [Large sites: detail levels and performance](#large-sites-detail-levels-and-performance)
14. [Add your own equipment](#add-your-own-equipment)
15. [API](#api)
16. [Project structure and tests](#project-structure-and-tests)

---

## AI plugin: plain text → lecture

The agent does what it is good at (reading the request, writing the slide text). The library does the engineering and the three.js code, so the result is always a valid, working model.

```
"50 MW / 100 MWh, 138 kV, with a STATCOM"
        │  agent reads the numbers (or pgl_parse_description)
        ▼
pgl_design_storage_station  →  layout (equipment, wiring, ratings, positions) + check + simulation
        ▼
pgl_default_deck            →  16–18 slides written from the real numbers
        ▼  agent rewrites titles, bullets, notes, language for the audience
pgl_export_html             →  lecture.html (one file, works offline)
        ▼  runs by itself right after every build
self-check                  →  test report: station rules, HTML, slides, simulation, browser run
        ▼
agent shows the report and STOPS: the user says what happens next
```

`pgl_build_lecture` does all of it in one call.

### Use it from any agent

| Agent / platform | How |
|---|---|
| Claude Code (plugin) | `/plugin marketplace add oceanszoo/power-grid-mode-library-plugin`, then `/plugin install power-grid-library@power-grid-library`: MCP server + skill + self-check hooks ([details](#claude-code-plugin-with-hooks)) |
| Claude Code, Claude Desktop, Cursor, VS Code, any MCP client | MCP server: `node bin/power-grid-mcp.js` (config in [`plugin/mcp.json`](plugin/mcp.json)) |
| Claude Code / Agent SDK skills | Copy [`skills/power-grid-library`](skills/power-grid-library/SKILL.md) into your skills folder |
| Codex, Aider, other coding agents | [`AGENTS.md`](AGENTS.md) + the CLI |
| Claude API (tool use) | [`plugin/tools.anthropic.json`](plugin/tools.anthropic.json) + `createToolbox().run(name, input)` |
| OpenAI-style function calling (GPT, DeepSeek, Qwen, Kimi, GLM, local models …) | [`plugin/tools.openai.json`](plugin/tools.openai.json) + `createToolbox().run(name, args)` |
| Python agents (LangChain, LlamaIndex, AutoGen …) | [`plugin/python/power_grid_tools.py`](plugin/python/power_grid_tools.py) |
| Chat-only models | paste [`plugin/system-prompt.md`](plugin/system-prompt.md); the model checks its spec against the rules, the user pastes it into an empty lecture file, which checks the station again |
| Anything else | [`llms.txt`](llms.txt) |

### Tools

| Tool | What it does |
|---|---|
| `pgl_build_lecture` | text or spec → designed, checked station → lecture.html (+ layout.json) |
| `pgl_equipment_lecture` | one equipment type (+ params) → lecture about that unit and its sub-devices: inside, exploded, one slide per sub-device with live values |
| `pgl_equipment_intro` | one equipment type (+ params), or `"all"` → intro page(s): how the main parameters and each sub-device's key parameter shape the grid, with interactive diagrams (no 3D, works offline) |
| `pgl_design_storage_station` | spec (only `powerMW` required) → `layout_id`, summary, notes, check |
| `pgl_parse_description` | rule-based reader for MW, MWh, hours, kV, containers, STATCOM, chemistry, architecture (English) |
| `pgl_default_deck` | full lecture outline for a station, as editable JSON |
| `pgl_check_deck` | checks titles, focus ids and sub-device refs, `parts` modes, breakers, slide kinds, page components (U1) and every link, button, step and model click (U2) |
| `pgl_components` | the page component library: slide layouts, components (text, list, buttons, caption, value, steps …) with fields and examples, link syntax, actions |
| `pgl_link_deck` | links the slide text of a deck to the model by itself (equipment names, sub-devices, modes) and adds a "follow the power path" button row |
| `pgl_diagram_library` | ready-made diagrams by name (`transformer/losses`, `pcs:igbt`, `station/pq` …): the list, or one filled in for a unit of the station |
| `pgl_diagrams` | the diagram kinds (curve, bars, pq, nadir, wave, phasor, chart, trend, single-line, block) with fields, the formula language and examples |
| `pgl_check_diagrams` | checks diagrams before a build: F1 (kind, fields, formulas), F2 (works over the slider, parts exist, draws without NaN), F3 (readable) |
| `pgl_station_diagram` | the single-line diagram of a station as an editable diagram spec |
| `pgl_diagram_page` | title, intro and sections with one diagram each → one html page of diagrams (no 3D), self-checked |
| `pgl_export_html` | layout + deck → one html file (`format: "deck"` or `"viewer"`) |
| `pgl_check_layout` | validation + short power-flow simulation; stores an edited layout |
| `pgl_self_check` | test report for a built lecture.html (or a layout + deck): station rules, HTML, slides, simulation, browser run. The build tools run it by themselves |
| `pgl_user_reply` | after a build, passes on the user's own words: until then the permission gate blocks tools that write, design or export |
| `pgl_get_layout`, `pgl_catalog`, `pgl_schema`, `pgl_plan_svg` | full layout JSON, equipment types, ports and sub-devices, JSON Schemas, top-view SVG plan |

### In JavaScript

```js
import { createToolbox } from 'power-grid-library/agent';

const tb = createToolbox({ outDir: 'out' });
const d = tb.run('pgl_design_storage_station', { powerMW: 50, energyMWh: 100, gridKV: 110, svgMvar: 10 });
const { deck } = tb.run('pgl_default_deck', { layout_id: d.layout_id, author: 'Dr. Li' });
deck.slides[0].subtitle = 'Lecture 7: grid-scale storage';
tb.run('pgl_export_html', { layout_id: d.layout_id, deck, file: 'lecture-7.html' });
```

Lower level: `designStation(spec)`, `checkLayout(layout)`, `defaultDeck(layout)`, `equipmentDeck(layout, 'pcs')`, `exportDeck(layout, deck, { file })`, `planSVG(layout)`, `parseDescription(text)`.

### Command line

```
power-grid lecture "<description>" [-o lecture.html] [--title T] [--author A] [--lang en] [--cdn]
power-grid equipment <type> [--params '{json}'] [-o pcs-lecture.html] [--max-parts 8]
power-grid intro   <type>|all [--params '{json}'] [-o pcs-intro.html | -o folder] [--image pic.jpg] [--lecture pcs-lecture.html]
power-grid design  "<description>" | --power 20 --energy 40 --grid-kv 110 --svg 5 [-o layout.json]
power-grid check   layout.json
power-grid deck    layout.json [-o deck.json] [--no-links]
power-grid link    layout.json --deck deck.json [-o deck.linked.json]   # or lecture.html: links its deck
power-grid components [type] [--md]                                # the page component library
power-grid diagram-library [type|topic|name] [--md] [--layout l.json --of MT]   # ready-made diagrams by name
power-grid diagrams [kind] [--md]                                  # the diagram kinds
power-grid check-diagrams deck.json|page.json|diagrams.json [--layout layout.json]
power-grid station-diagram layout.json [-o sld.json]               # the station's single-line diagram spec
power-grid diagram-page page.json [-o page.html]                   # a page of diagrams, self-checked
power-grid export  layout.json [--deck deck.json] [-o lecture.html] [--viewer]
power-grid plan    layout.json [-o plan.svg]
power-grid self-check lecture.html [--json] [--no-render-check]   # or: layout.json --deck deck.json
power-grid rules                                                  # the station rules as Markdown
power-grid catalog [type] | tools [--format openai|anthropic|mcp] | run <tool> '<json>' | mcp
power-grid reply "<the user's words>" | status [--json]           # the permission gate (see below)
power-grid setup claude|codex|cursor|gemini                       # hooks for that agent in this project
```

`lecture`, `equipment` and `export` print their JSON result on stdout and the self-check report on stderr, and exit with code 1 when a test fails.

## Self-check after every build

Every time an agent builds a lecture, the library tests it like a code test, and the agent must then **stop and ask the user** what to do next. The build tools (`pgl_build_lecture`, `pgl_equipment_lecture`, `pgl_export_html`, the CLI commands) run the self-check by themselves and return:

```json
{ "self_check": { "ok": true, "counts": { "passed": 23, "failed": 0, "warnings": 0, "skipped": 2 }, "report": "…" },
  "next_step_needs_permission": true,
  "ask_user": "STOP HERE. Show the user the self-check report …" }
```

The report reads like a test run (`power-grid lecture "50 MW / 100 MWh, 138 kV, with a 10 Mvar STATCOM"`, shortened):

```
power-grid self-check: 50mw-lecture.html
27 slides · 40 pieces of equipment · 0.99 MB

Library: every piece of equipment comes from the library
  ✓ L1 Every equipment type is a type from the library
      40 pieces of equipment, 12 library types: mv-skid, battery-container, switchgear, grounding-transformer, svg, …
  ✓ L5 The HTML has only the library runtime and the lecture data (no other code, no hand-made 3D)

Connection rules
  ✓ C2 Port kinds match: DC to DC, AC to AC, data to data
  ✓ C3 Voltages match: AC within 10 % (warning above 3 %), DC voltage windows overlap
  …
Power path: battery → PCS → transformer → switchgear → grid
  ✓ P3 Order on every power path: battery → (DC combiner) → PCS → transformer → switchgear → … → grid, DC only before the PCS
      4 paths: battery-container → mv-skid → switchgear → transformer → hv-bay → grid (for example BLK5/B1 → BLK5/SK → SWG → MT → HVB → GRID)
  ✓ P4 Voltage changes only inside a transformer, and rises toward the grid
      20 paths: 34.5 kV → 138 kV (MT)
  ✓ P5 A circuit breaker between every PCS (and SVG) and the grid
  …
Result: 24 passed, 0 failed, 0 warnings, 1 skipped → PASS

NEXT STEP NEEDS THE USER'S PERMISSION. STOP HERE. Show the user this self-check report …
```

A failed rule looks like this (a 690 V PCS wired straight to a 34.5 kV switchgear panel, no transformer):

```
  ✗ C3 Voltages match: AC within 10 % (warning above 3 %), DC voltage windows overlap  FAILED
      Voltage does not match: P2.ac is AC 690 V and SWG.f2 is AC 34.5 kV. Use a transformer between them.
  ✗ C6 No dangling ports: every required power port is connected  FAILED
      Unused power ports: P2.ac, SWG.f2.
  ✗ P1 One grid connection, and every power device is connected to it (no islands)  FAILED
      Not connected to the grid: P2, B2.
…
Result: 16 passed, 3 failed, 0 warnings, 5 skipped → FAIL
```

What is tested:

| Group | Tests |
|---|---|
| Library (L1–L4) | every equipment type comes from the library, unique ids, known parameters, no hand-made fields or objects in the layout |
| Connection rules (C1–C7) | both ends exist, DC↔DC / AC↔AC / data↔data, voltages match, the connection type fits, one cable per power port, no dangling ports, cable size |
| Power path (P1–P7) | one grid and no islands, battery ↔ PCS, battery → PCS → transformer → switchgear → grid order with exactly one DC→AC conversion, voltage changes only in transformers and rises toward the grid, a breaker between every converter and the grid, transformer loading, loops |
| Control and grounding (G1–G2) | one EMS with a data link to every PCS, a grounded 34.5 kV network behind a main transformer |
| Diagrams (F1–F4, R3) | every diagram is a kind of the diagram library with known fields and safe formulas, works over its slider range, is readable; a diagram page holds only data and the engine; a browser draws every diagram, moves its slider and finds no NaN |
| Lecture file (L5, D1, D2, S1, R1) | the HTML has only the library runtime and the station data (no extra scripts or elements), slides point at real equipment, slide text is short, the simulation delivers the power, and a headless browser opens every slide: no page errors, 3D drawn, text fits (screenshots in `<name>.check/`) |

The full rule list with the reasons is in [`skills/power-grid-library/reference/rules.md`](skills/power-grid-library/reference/rules.md) (`power-grid rules`, MCP resource `pgl://rules`, `rulesMarkdown()` in JavaScript). The rules live in [`src/core/rules.js`](src/core/rules.js); `runStationRules(model)` runs them on any station, and `selfCheck({ file })` from `power-grid-library/agent` runs the whole test.

Run it by hand: `power-grid self-check lecture.html` (exit code 1 on failure) or the tool `pgl_self_check`. The browser run needs Playwright and Chromium; without them R1 is skipped, not failed. `PGL_RENDER_CHECK=0` turns the browser run off, `PGL_CHROME=/path/to/chrome` picks the browser.

The lecture file itself runs the station rules again when it is built (also from pasted JSON in an empty lecture file) and shows a red line when one fails; the ⋯ menu shows the result.

### Then ask the user: enforced for every kind of agent

Every build (a lecture, or an intro page) closes a **permission gate**. The agent must show the user the check result and ask what to do next; until the user's answer arrives, tools that write, design or export are refused with *"Blocked: … needs the user's permission"* (reading and checking tools still work). Every result carries the question as data:

```json
"permission": { "status": "waiting_for_user", "files": ["lecture.html"], "check": "24 passed, 0 failed, 0 warnings → PASS",
  "question": "The lecture was built and passed the check. What would you like to do next?",
  "options": ["Looks good, stop here", "Change something (I will say what)", "Publish or share it"],
  "how_to_continue": "When the user has answered, call pgl_user_reply with the user's own words …" }
```

The answer opens the gate. Who may pass it on depends on the platform, strongest first:

| Agent | Check after the build | How the user's answer gets back | Set up |
|---|---|---|---|
| Any **MCP** client (Claude Desktop, VS Code, Cursor, Claude Code …) | in the server | the **server asks the user itself** in a form (MCP elicitation) when the app supports it; otherwise the agent calls `pgl_user_reply` with the user's words | `plugin/mcp.json` |
| **Your own loop** (OpenAI / Claude tool calling) | in the toolbox | your program calls `tb.userReplied(text)` with the user's next message; with `gate: "strict"` only your program can open it | `createToolbox({ gate })` |
| **Python** (LangChain, AutoGen …) | in the server | `PowerGridTools(repo, ask_user=…)` asks the human right after the build (`PowerGridTools.terminal_ask` for scripts); or `pg.user_replied(text)` | `plugin/python/` |
| **Claude Code** | hook `PostToolUse` | hook `UserPromptSubmit` sees the user's message; `PreToolUse` denies everything else meanwhile | the plugin, or `power-grid setup claude` |
| **OpenAI Codex** | hook `PostToolUse` | hook `UserPromptSubmit`; `PreToolUse` denies shell and `apply_patch` (read-only shell is allowed) | `power-grid setup codex`, then trust it with `/hooks` |
| **Cursor** | hook `postToolUse` / `afterFileEdit` | hook `beforeSubmitPrompt`; meanwhile **Cursor asks the user** before every shell and MCP call (`permission: "ask"`) and denies edits | `power-grid setup cursor` |
| **Gemini CLI** | hook `AfterTool` | hook `BeforeAgent`; `BeforeTool` denies writes meanwhile | `power-grid setup gemini` |
| **CLI agents** without hooks (Aider, others) | in the CLI | the next writing command exits with code 3 until `power-grid reply "<the user's words>"`; a person at a terminal is never blocked | nothing |
| **Chat-only** models | the model writes a ✓ / ✗ self-check list; the lecture file checks again | the model must end with one question and wait | `plugin/system-prompt.md` |

A hook that sees the user's message also opens the CLI gate of the project with the user's words, so agents with hooks never need `power-grid reply`. Every reply is logged with who passed it on (`host`, `form`, `hook`, `agent`): `power-grid status --json`, MCP method `pgl/permission`. `PGL_PERMISSION_GATE=off` keeps the check and the question but turns the gate off; `strict` lets only the host program (or a hook, or a form) open it. The gate opens by itself after 6 hours.

```js
import { createToolbox } from 'power-grid-library/agent';
const tb = createToolbox({ outDir: 'out', gate: 'strict' });     // the model cannot open the gate itself
const tools = tb.definitions();                                   // give these to the model
// in your loop: every tool call → tb.run(name, args); a blocked call returns { blocked: true, error, permission }
// when the user writes the next message:
tb.userReplied(userMessage);
```

The hook script for all four agents is [`plugin/hooks/agent-hook.mjs`](plugin/hooks/agent-hook.mjs) (`power-grid hook <agent> <event>` runs it too); `power-grid setup <agent>` merges it into the agent's hook file without touching other hooks.

### Claude Code plugin with hooks

```
/plugin marketplace add oceanszoo/power-grid-mode-library-plugin
/plugin install power-grid-library@power-grid-library
```

The plugin ([`.claude-plugin/plugin.json`](.claude-plugin/plugin.json)) adds the MCP server, the skill and three hooks ([`hooks/hooks.json`](hooks/hooks.json), [`plugin/hooks/agent-hook.mjs`](plugin/hooks/agent-hook.mjs)):

| Hook | What it does |
|---|---|
| `PostToolUse` | right after a lecture HTML or an intro page is built (by a `pgl_*` build tool, the `power-grid` CLI, or a written `.html` with lecture data) it runs the self-check (or the intro check), shows the result and gives the agent the report with the order to stop and ask the user |
| `PreToolUse` | until the user answers, only reading and checking is allowed (Read, Grep, `power-grid self-check`, `pgl_self_check` …); other actions are refused with "ask the user first" |
| `UserPromptSubmit` | the user's next message opens the gate again |

`PGL_PERMISSION_GATE=off` keeps the report but turns the gate off.

---

## The lecture deck

A deck is JSON (`power-grid-library/deck@1`, full reference in [`skills/power-grid-library/reference/deck.md`](skills/power-grid-library/reference/deck.md)). Each slide has text and tells the 3D station what to do:

```json
{ "title": "A feeder trips", "kind": "full", "focus": "overview", "openBreakers": ["SWG.f1"], "live": "station",
  "bullets": ["The breaker opens", "The other feeders keep running"], "notes": "Ask: where does the power go now?" }
```

- **Kinds:** `title`, `split` (model left, text right), `full` (model fills the slide), `text`, `explore` (model with controls).
- **Station control per slide:** camera `focus` (overview, an equipment id, a type, or a sub-device such as `"P1:igbt"`), `parts` (`whole`, `inside`, `exploded`) and `onlyParts`, `mode` (charge, idle, discharge), EMS `strategy` (manual, time-shift, frequency), `powerPct`, `speed`, `openBreakers`, `event` (`"frequency-drop"`, or `"earth-fault"`: a cable ground fault, the neutral resistor limits the current and the feeder relay trips), `labels`, `flow`, `data`, `lod`, `autoRotate`.
- **Live card:** `live: "station"`, `"equipment"`, `"part"` (the focused sub-device) or a list of values (`P Q pf soc energy losses frequency clock target`), updated four times a second from the simulation.
- **In the page:** arrow keys / Page Up / Page Down / space, swipe on phones, `#slide-5` links, N notes, G slide overview, F full screen, Charge / Idle / Discharge buttons, click any equipment or sub-device for its live values; the card of a clicked equipment has Whole / Inside / Exploded buttons. The **⋯** menu shows the lecture JSON: edit it and press Apply, or save a new HTML or JSON file.
- **Empty file:** an exported deck with `null` data asks for JSON (layout, `{ layout, deck }` or a spec) or one line like "20 MW / 40 MWh at 138 kV", and builds the lecture in the browser.

In your own page: `import { mountDeck } from 'power-grid-library/deck'; mountDeck(element, { layout, deck });`

---

## Interactive pages: page components and the dispatching engine

A lecture page is built from **units**, the way a station is built from equipment. The units come from a second library, the **page component library** (`src/ui/`), and only the text in them changes from lecture to lecture. An agent picks units from the library and writes their text and their bindings; the runtime draws them and dispatches every click to the 3D model.

| Component | Where | What it is |
|---|---|---|
| `model` | fixed | the 3D model area (every slide has one, except `text` slides) |
| `title`, `live` | fixed | the slide title and the live values card |
| `text` | block | a text box: title, paragraphs, links; `tone`: plain, note, key, warn |
| `list` | block | a bullet or numbered list with links |
| `buttons` | block | a row of buttons, each runs an action; `toggle` keeps the pressed one lit |
| `caption` | block | a line that actions write into (`say`), for example during a tour |
| `value` | block | one live number from the simulation: P, Q, pf, soc, energy, frequency, target, losses, clock |
| `steps` | block | the click steps of the slide as a list; the current one is marked |

Blocks go beside the model (`at: "panel"`, the default) or over it (`at: "stage"`). `power-grid components --md` (or the tool `pgl_components`, or [`reference/components.md`](skills/power-grid-library/reference/components.md)) lists every component, field and example.

**The relation between text, buttons and the model** is written as data, never as code:

```json
{ "title": "Inside the PCS", "focus": "P1", "parts": "inside",
  "bullets": ["DC power comes in through the [DC switch](P1:dc-switch)",
              "The [IGBT bridge](P1:igbt) makes AC; [explode it](explode:P1)"],
  "blocks": [
    { "type": "buttons", "title": "View", "items": [
        { "label": "Whole", "do": "whole:P1" }, { "label": "Inside", "do": "inside:P1" }, { "label": "Exploded", "do": "explode:P1" } ] },
    { "type": "buttons", "items": [ { "label": "Follow the power ▸", "do": "tour" } ], "toggle": false },
    { "type": "caption", "id": "cap" } ],
  "actions": {
    "tour": [ { "focus": "P1:dc-switch", "say": "1 · DC switch" }, { "wait": 2 },
              { "focus": "P1:igbt", "say": "2 · IGBT bridge makes AC" }, { "wait": 2 }, { "reset": true } ] },
  "on": { "pick": { "P1:igbt": { "say": "You clicked the IGBT bridge: [charge](mode:charge) and watch the losses" } } } }
```

- **Triggers:** `[words](action)` in bullets, body and text blocks; button rows; click steps (`steps`: → runs the next one, ← undoes); `on.enter` (when the slide opens); `on.pick` (a click on an equipment or sub-device in the model).
- **Actions:** a named action (slide `actions`, then deck `actions`), a shorthand (`P1:igbt`, `explode:P1`, `inside:P1`, `whole`, `charge`, `idle`, `discharge`, `power:50`, `soc:20`, `speed:60`, `open:SWG.f1`, `close:SWG.f1`, `toggle:SWG.f1`, `event:earth-fault`, `event:frequency-drop`, `angle:top`, `labels:off`, `reset`, `go:5`, `next`; join several with `;`), a step object (any slide field such as `focus`, `parts`, `mode`, `powerPct`, `openBreakers`, plus `highlight`, `pulse`, `say`, `show`, `hide`, `wait`, `do`), or a list of them.
- **Model to text:** a click on the model lights up (yellow) the words and buttons that point at the clicked equipment or sub-device.
- **Auto links:** `lecture`, `equipment` and `deck` link the text to the model by themselves (equipment names, sub-device names, charge / discharge words) and add a "Follow the power path ▸" button on inside and exploded slides; `pgl_link_deck` / `power-grid link` does this for a deck you wrote. `--no-links` (or `links: false`) keeps the text plain.
- **Checked like the station:** U1 (every block is a library component with valid fields), U2 (every binding resolves: real equipment, sub-devices, breakers, block ids, no loops between named actions), and R2 in the headless browser (every link, button, click step and model click runs without errors and changes the page). The hooks check a deck JSON file as soon as the agent writes it.
- **From your own page:** `ctl = mountDeck(el, { layout, deck })`, then `ctl.dispatch("explode:P1")`, `ctl.next()`, `ctl.prev()`; any element with `data-pgl-do="P1:igbt"` on the host page runs that action when clicked.

Demo: [`demos/interactive-demo.html`](demos/interactive-demo.html) (from [`examples/decks/interactive-demo.json`](examples/decks/interactive-demo.json)): 10 slides with every component and every kind of trigger.

To add a component: one file in `src/ui/components/` with `defineComponent({ type, name, description, placement, fields, example, render, css, check })`; `render` returns an HTML string (no DOM), `check` returns problems for U1. Import it in `src/ui/index.js`, and `test/ui.test.js` checks its example.

---

## Diagrams: the diagram library

Some things are explained better with a diagram than with a 3D model: how the station is connected, how much reactive power is left, how fast the frequency falls when a power plant trips. Diagrams come from a **third library** (`src/diagrams/`), next to the equipment and the page components. An agent never draws SVG or writes scripts, and the self-check fails anything that is not in the library.

**Ready-made diagrams by name.** Like the equipment library holds ready-made equipment, the diagram library holds 135 ready-made diagrams: one per main parameter of every equipment type (`transformer/losses`, `transformer/uk`, `pcs/efficiency` …), one per sub-device (`pcs:igbt`, `transformer:tap-changer`, `hv-bay:breaker` …), and topics of the station and the grid (`station/single-line`, `station/pq`, `grid/frequency-dip`, `ems/control-loop` …). The library fills in the numbers from the station's own unit:

```json
{ "type": "diagram", "id": "loss", "diagram": { "use": "transformer/losses", "of": "MT" } }
```

`power-grid diagram-library` (tool `pgl_diagram_library`) lists them, [`reference/library.md`](skills/power-grid-diagrams/reference/library.md) describes each, and [`demos/diagram-library.html`](demos/diagram-library.html) draws them all. On a page `"params"` sets the ratings; a lecture that uses a type its station does not have fails F2 instead of showing made-up numbers. When none fits, an agent fills in one of the 10 kinds:

| Kind | Shows |
|---|---|
| `single-line` | the electrical connections with standard symbols, wires colored by voltage level, breakers that open and close, dead parts greyed, power flow; `"from": "station"` draws the lecture's own station |
| `pq` | the P-Q capability circle of a converter or the station (`"S": "station"`), with the reactive power left at the slider's P and the live operating point |
| `curve` | lines `f(t, x)` over an axis with a slider: losses, efficiency, voltage against state of charge, protection time-current curves (log axes) |
| `bars` | comparisons and time budgets (`stack: true`) with limits |
| `nadir` | the grid frequency after the loss of a power plant, with and without storage answering after the slider's delay |
| `wave` | a sampled wave with harmonics and spikes |
| `phasor` | voltage and current phasors, angles, the waves they make |
| `chart` | a day of data (price, load, charge plan), slider = hour |
| `trend` | live values of the running station (P, Q, soc, frequency …) |
| `block` | boxes and arrows: control loops, protection chains, data flows; feedback drawn as a loop |

```json
{ "kind": "diagram", "title": "What the inverters can give",
  "bullets": ["Move the slider: at full [active power](set:pq=10) there is little [reactive power](mark:pq:circle) left"],
  "blocks": [ { "type": "diagram", "id": "pq",
    "diagram": { "kind": "pq", "title": "P-Q capability of the station", "S": "station", "live": true,
                 "x": { "label": "Active power P", "unit": "MW", "min": -10, "max": 10, "step": 0.5, "value": 5 },
                 "readouts": [ { "l": "Q left", "k": "Qleft", "d": 1, "u": "Mvar" } ] } } ] }
```

- **Where:** a `diagram` block beside the model (or over it with `"at": "stage"`); a slide with `"kind": "diagram"` puts its diagrams on a large board with the live 3D model in a window at the top right; or a page of diagrams without 3D (`pgl_diagram_page`, `power-grid diagram-page page.json`).
- **Formulas** are data in a small language (numbers, `t`, `x`, `s.series[i]`, arithmetic, comparisons, `a ? b : c`, `sqrt`, `exp`, `min`, `sind` …): no other code runs, in the page or in the checks.
- **Bound to the lecture:** `set:<id>=<value>` moves a diagram's slider, `mark:<id>:<part>` highlights a part; a click on a node with `ref` flies the 3D model to that unit, a click on a breaker opens it in the model, and the single-line diagram greys out what loses voltage. `follow` makes a slider follow a live value, `drive` lets it set the station's power or state of charge.
- **Checked:** F1 (library kind, known fields, formula language), F2 (works over the whole slider, parts and readouts exist, draws at 360 and 900 px without NaN), F3 (readable, warnings), F4 (diagram pages: only data and engine, links resolve), and R3 in the headless browser (drawn, no NaN, follows its slider). `pgl_check_diagrams` / `power-grid check-diagrams` runs F1–F3 before a build; the hooks check a deck or page JSON as soon as the agent writes it.
- **Skill:** [`skills/power-grid-diagrams/SKILL.md`](skills/power-grid-diagrams/SKILL.md), every kind with fields and an example in [`reference/diagrams.md`](skills/power-grid-diagrams/reference/diagrams.md).

```js
import { diagramKit, checkDiagram, diagramPage } from 'power-grid-library/diagrams';
const K = diagramKit();                       // the engine: K.render(spec, width) → { svg, vals }, K.mount(el, spec) in a browser
checkDiagram({ kind: 'phasor', vectors: [ … ] }); // { f1, f2, f3 }
const { html } = diagramPage({ title: 'Power factor', sections: [ { title: '…', text: '…', diagram: { … } } ] });
```

Demos: [`examples/decks/diagram-demo.json`](examples/decks/diagram-demo.json) (`demos/diagram-demo.html`): 8 slides with diagrams bound to the model; [`examples/pages/storage-and-grid.json`](examples/pages/storage-and-grid.json) (`demos/diagram-page.html`): a page of 9 diagrams without 3D.

A new ready-made diagram: an entry in the intro content of its equipment type (`src/agent/intro/`, it gets the name `<type>/<name>` from `MAIN_NAMES` in `src/diagrams/library.js`, or `<type>:<part>`), or a topic with `defineTopicDiagram({ id, name, description, build })` in `src/diagrams/library.js`; `test/diagrams.test.js` checks every one on three stations and on a page. A new kind: one file in `src/diagrams/kinds/` (`defineDiagram({ kind, name, description, fields, required, example, check })`) and its drawing in the engine `src/diagrams/kit.js` (one self-contained function, stringified into pages); `test/diagrams.test.js` checks its example.

---

## Equipment intro pages: how each parameter shapes the grid

A lecture shows the equipment in 3D; an **intro page** explains its numbers. One page per equipment type (16 types), a plain HTML file without 3D that works offline (about 50–150 KB):

- **Hero:** what the unit does in the station, its main ratings, a picture of the 3D model and a link to its lecture.
- **Where it sits:** a single-line diagram of a storage station with this unit highlighted (DC orange, LV cyan, MV violet, HV pink, data green; every box links to its page).
- **Main parameters:** for each one (for a transformer: rated power, uk, losses, vector group …) the value of this unit, what it does to the grid, a rule of thumb and an **interactive diagram**: move the slider and the curve and the numbers follow.
- **Sub-devices:** the key parameter of every sub-device (IGBT switching frequency, DC-link capacitance, breaker break time, CT accuracy limit, battery room temperature …) with its rating plate and its own diagram.

Diagram kinds: curves (losses and efficiency against load, fault current against uk, hot-spot temperature, protection time-current curves on log axes), bars and limits (surge voltage against BIL, creepage against pollution), time budgets (fault clearing, auto-reclose, ground-fault clearing), the P-Q capability circle, the grid frequency after the loss of a power plant with and without storage (a swing-equation model), and sampled waveforms (fault recorder). All numbers come from the parameters you pass: `intro transformer --params '{"ratedMVA":50,"hvVoltage":110000,"lvVoltage":35000}'` gives the page of a 110 kV main transformer. The formulas are textbook models with typical values, made to show trends, not design calculations.

```bash
power-grid intro pcs -o pcs-intro.html     # one page (picture of the model inside)
power-grid intro all -o intro              # 16 pages + index.html + img/
```

```js
import { equipmentIntro, introIndex, checkIntro } from 'power-grid-library/agent';
const { html, diagrams, parts } = equipmentIntro('transformer', { ratedMVA: 10 }, { lectureHref: 'transformer-lecture.html' });
checkIntro(html);   // { ok, diagrams, issues }: every formula gives a number over the slider range
```

Agents use `pgl_equipment_intro`. The page is checked after writing (data present, one diagram per figure, every formula finite across the slider range, no `NaN` in the text), and the agent then shows the result and asks the user before the next step, as after a lecture. Light theme: the button in the corner, or `?theme=light` in the address. The pages draw with the diagram engine of the [diagram library](#diagrams-the-diagram-library) and use its formula language. The content lives in `src/agent/intro/` (`storage.js`, `grid.js`: one function per type; `kit.js`: diagram templates; `runtime.js`: mounts the diagrams; `page.js`: the page and the checker); `test/intro.test.js` requires content for every sub-device of every type.

---

## Deploy

The exported file is the whole application: no server code, no build step.

- **Offline / USB stick / email:** the default `inline` export (about 0.9 MB) contains three.js and the library. Fonts fall back to system fonts without internet.
- **Static hosting:** upload the html to GitHub Pages, Netlify, Cloudflare Pages, an S3 bucket, a school web server, or a learning platform that accepts html.
- **Small files:** `--cdn` / `mode: "cdn"` writes a small file (10 to 40 KB) that loads `dist/power-grid-deck.min.js` from jsDelivr (needs internet; the repository must be public).
- **Embed:** put the file in an `<iframe>`; `#slide-3` opens a given slide.
- **Browser bundle:** `dist/power-grid-deck.min.js` defines `window.PowerGridDeck` (`mountDeck`, `designStation`, `defaultDeck`, `parseDescription`, `deckShell`) and mounts any `<script type="application/json" id="pgl-data">` on the page by itself.

---

## Quick start

The library itself is plain ES modules with `three` as a peer dependency (three r160 or newer; tested with r170).

```bash
npm install three github:oceanszoo/power-grid-mode-library-plugin   # not on npm yet
```

In a page without a bundler, use an import map:

```html
<div id="stage" style="height:600px"></div>
<script type="importmap">
{ "imports": {
  "three": "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js",
  "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/",
  "power-grid-library": "./node_modules/power-grid-library/src/index.js"
} }
</script>
<script type="module">
import { Viewer, Station } from 'power-grid-library';

const layout = {
  name: 'Smallest station',
  equipment: [
    { id: 'B1', type: 'battery-container', at: [-9, 0, 0] },
    { id: 'P1', type: 'pcs', at: [-2, 0, 0] },
    { id: 'T1', type: 'transformer', at: [5, 0, 0], params: { ratedMVA: 3, lvWindings: 1 } },
    { id: 'GRID', type: 'grid', at: [14, 0, 0] },
  ],
  connections: [
    { from: 'B1.dc', to: 'P1.dc' },
    { from: 'P1.ac', to: 'T1.lv' },
    { from: 'T1.hv', to: 'GRID.line' },
  ],
  control: { mode: 'discharge', powerMW: 2 },
};

const viewer = new Viewer(document.getElementById('stage'));   // renderer, lights, camera, picking
const station = new Station(layout, { labels: viewer.overlay }); // model + check + simulation + 3D
viewer.add(station);

console.log(station.issues);          // layout check results
station.setControl({ mode: 'charge' }); // change the EMS command at any time
</script>
```

You can also put `station.object` into your own three.js scene and call `station.update(dt, camera)` every frame. `Viewer` is only a convenience.

Without three.js (for example in Node, for checks or studies) use the core:

```js
import 'power-grid-library/equipment';                      // registers the built-in types
import { StationModel, Simulator } from 'power-grid-library/core';

const model = new StationModel(layout);
console.log(model.validate());
const sim = new Simulator(model, { mode: 'discharge', speed: 60 });
for (let i = 0; i < 600; i++) sim.step(0.1);
console.log(sim.summary.P, sim.summary.losses);
```

---

## Examples and demo

Serve the repository with any static server (`npm run serve`) and open:

| Page | What it shows |
|---|---|
| `demo/index.html` | The full demo: choose a sample station or edit its JSON, charge and discharge it, open breakers, read the layout check and the performance numbers. |
| `examples/01-basic.html` | The quick-start station above, in 30 lines. |
| `examples/02-from-json.html` | Load a layout file: `?layout=layouts/utility-100mw-200mwh.json`. |
| `examples/03-custom-equipment.html` | Define a new type (a ring main unit) and use it in a station. |
| `examples/04-large-site.html` | Generate a 50 to 200 MW site in code from one template, with performance numbers. |
| `examples/05-catalog.html` | Every equipment type at every detail level, with its ports marked. |

Sample layouts in `examples/layouts/`:

| File | Station |
|---|---|
| `minimal.json` | 1 container, 1 PCS, 1 transformer: 2.5 MW / 5 MWh |
| `lecture-10mw-20mwh.json` | 4 containers, 4 PCS, 2 transformers, 34.5 kV switchgear, auxiliary supply, EMS: 10 MW / 20 MWh |
| `dc-coupled-combiner.json` | 4 containers on a DC combiner and one central PCS, busbar to the transformer |
| `utility-100mw-200mwh.json` | 20 power blocks (40 containers, 20 MV power stations), 5 feeders, STATCOM, 34.5/138 kV main transformer, overhead line |
| `utility-300mw-600mwh.json` | Stress test: 120 containers, 60 MV power stations, two 34.5/230 kV transformers, built from a nested template |

---

## Equipment in the library

Equipment is grouped in modules, so new parts of the power grid can be added next to storage:

| Module | Import | Types |
|---|---|---|
| `grid` | `power-grid-library/equipment/grid` | `transformer`, `switchgear`, `aux-transformer`, `grid`, `ems`, `svg`, `hv-bay`, `gis`, `grounding-transformer`, `protection-panels`, `dc-system`, `building` |
| `storage` | `power-grid-library/equipment/storage` | `battery-container`, `pcs`, `mv-skid`, `dc-combiner` (loads `grid` too) |
| planned | | substations (more bay types), solar (PV arrays, inverters), wind (turbines, collector systems) |

| Type id | Equipment | Role | Main parameters | Ports |
|---|---|---|---|---|
| `battery-container` | Battery container with racks and BMS | storage | `energyMWh`, `racks`, `cellsSeries`, `chemistry` (LFP, NMC, NaIon), `cRate`, `soc`, `socMin`, `socMax` | `dc`, `data` |
| `pcs` | PCS (bidirectional inverter) | converter | `pMaxMW`, `ratedMVA`, `acVoltage`, `dcMin`, `dcMax`, `eta` | `dc`, `ac`, `data` |
| `transformer` | Step-up or main transformer (oil, ONAN/ONAF); with `lvWindings: 2` a double-split LV winding (two PCS, or two MV busbar sections), each half loaded and shown on its own | transformer | `ratedMVA`, `hvVoltage`, `lvVoltage`, `lvWindings` (1 or 2), `uk`, `splitFactor` (Kf), `vectorGroup`, `lvNeutral` (none, reactor or resistor at the MV star point X0), `ngrOhms`, `cooling`, `noLoadKW`, `loadLossKW` | `lv` or `lv1`+`lv2`, `hv` |
| `mv-skid` | MV power station: PCS + transformer + loop-feed MV switchgear on one skid | converter | `pcsCount`, `pcsMW`, `mvVoltage`, `dcMin`, `dcMax`, `eta`, `rmuCurrent` | `dc1…dcN`, `mvIn`, `mvOut`, `data` |
| `switchgear` | MV switchgear line-up | bus | `feeders`, `aux`, `pt`, `gnd`, `incomers`, `voltage`, `busbarCurrent`, `feederCurrent` | `f1…fN`, `aux`, `gnd`, `line` (or `line1`, `line2`) |
| `aux-transformer` | Auxiliary (station service) transformer | load | `ratedKVA`, `hvVoltage`, `lvVoltage`, `loadKW`, `pf` | `hv` |
| `ems` | EMS / SCADA cabinet with antenna | controller | `cabinets`, `mast` | `net` |
| `grid` | Grid connection point (pole or gantry, line to the grid) | grid | `voltage`, `frequency`, `scMVA`, `style`, `span` | `line` |
| `dc-combiner` | DC combiner cabinet | bus | `inputs`, `voltage`, `vMin`, `vMax`, `ratedCurrent` | `in1…inN`, `out` |
| `svg` | STATCOM (static var generator, "SVG") for reactive power | converter | `ratedMvar`, `voltage`, `eta` | `ac`, `data` |
| `hv-bay` | HV switchyard bay (outdoor, air-insulated): SF6 breaker, disconnectors with grounding switches, CTs, CVTs, surge arresters | bus | `voltage`, `ratedCurrent`, `breakingKA`, `ctPrimary` | `tx` (breaker), `line` |
| `gis` | Gas-insulated switchgear (GIS) in a hall: busbar(s), three-position disconnector and grounding switches, SF6 breakers, CTs, VTs, arresters, gas compartments with density monitors, local control cubicles; three phases in one tube up to 170 kV, one tube per phase above | bus | `voltage`, `busbars` (single, double + bus coupler), `transformerBays`, `lineBays` (1 or 2), `ratedCurrent`, `breakingKA`, `ctPrimary`, `outlet` (bushing, cable) | `tx` / `tx1`+`tx2` (breakers), `line` / `line1`+`line2` |
| `building` | See-through building around indoor equipment: GIS hall (with crane), MV switch room, control room; steel frame, glass walls and roof, grounding ring, cable trench. Clicks pass through the glass to the equipment inside | passive | `use`, `length`, `width`, `height`, `crane`, `faultKA` | — |
| `grounding-transformer` | Grounding (zig-zag) transformer with a neutral resistor for the MV system (when the main transformer MV winding is delta; the default grounds the MV neutral at the main transformer instead) | load | `voltage`, `faultCurrentA`, `ratingSeconds`, `ratedKVA` | `hv` |
| `protection-panels` | Protection, metering and dispatch panels (line, transformer, busbar protection, fault recorder, revenue meters, AGC, voltage schedule, PMU) | passive | `transformer`, `lineVoltage` | — |
| `dc-system` | Station DC power system: chargers, battery, DC feeders, insulation monitor | passive | `voltage` (125 V; 250, 110 or 220 V), `batteryAh`, `loadA`, `chargerModules` | — |

Each type has three 3D models (high, medium, low detail), a size that follows its parameters, a status lamp, a nameplate, live values for the info panel, a rating table and its sub-devices. Run `listEquipmentTypes()` to get them in code, and open `examples/05-catalog.html` to see them.

### Sub-devices: whole unit, inside, exploded

| Type | Sub-devices (part ids) |
|---|---|
| `battery-container` | `rack` (one per rack), `dc-panel`, `bms` |
| `pcs` | `dc-switch` → `dc-link` → `igbt` → `lcl-filter` → `ac-breaker` (power path), `controller`, `cooling` |
| `mv-skid` | `pcs` (one per PCS), `transformer` (core and windings), `rmu` |
| `dc-combiner` | `fuses` (one per input), `busbar`, `dc-switch`, `monitor` |
| `transformer` | `core`, `lv-winding` (two halves with a double split: current of each half, voltage left on one half when the other has a fault), `hv-winding` (per phase), `tap-changer` (on-load above 52 kV or from 20 MVA, else off-circuit), `hv-bushing`, `lv-bushing`, `radiators` (with fans for ONAF/OFAF), `conservator`, `neutral-device` (HV neutral H0 of a star winding above 52 kV, solidly grounded through a neutral CT), `mv-neutral` (neutral grounding reactor or resistor at the MV star point X0: ground-fault current, X0/X1, healthy-phase voltage) |
| `switchgear` | `busbar`, `vcb` and `ct` (per power panel), `relay` (per panel, shows ground-fault trips), `vt` (PT panel) |
| `svg` | `controller`, `power-modules` (per phase), `cooling`, `reactor` (per phase) |
| `ems` | `ems-controller`, `ups`, `scada`, `rtu` (from 3 cabinets), `network`, `gps` |
| `grid` | pole: `cable-termination`, `surge-arrester`, `insulators`, `meter`; gantry: `disconnector`, `surge-arrester`, `insulators`, `meter` |
| `aux-transformer` | `core-windings`, `hv-bushing`, `lv-box` |
| `hv-bay` | `arrester`, `tx-disconnector`, `breaker`, `mechanism`, `ct`, `line-disconnector`, `cvt` (per phase), `conductors`, `control-cabinet` |
| `gis` | `outlet` (SF6/air bushings and gas ducts, or cable sealing ends) → `feeder-disconnector` → `breaker` (per power bay) → `bus-disconnector` → `busbar` (power path), `mechanism`, `ct`, `vt`, `arrester`, `gas-monitoring`, `lcc` (per bay) |
| `building` | `structure`, `earthing`, `cable-trench`, `crane` (GIS hall) |
| `grounding-transformer` | `core-windings` (zig-zag), `hv-bushing`, `neutral-bushing`, `neutral-ct`, `resistor` |
| `protection-panels` | `line-protection`, `transformer-protection`, `busbar-protection`, `fault-recorder`, `metering`, `dispatch` |
| `dc-system` | `chargers`, `battery` (2 cabinets), `dc-feeders`, `insulation-monitor` |

The number of copies follows the parameters (12 racks, 4 breakers …). Each sub-device has its own 3D model, its place in the unit, a description, and live values from the simulation (rack current, IGBT losses and junction temperature, winding current, breaker state, CT secondary current …).

Since 0.6.0 every sub-device also has:

- a **rating plate** (`specs`): 3–6 rows computed from the unit's parameters with standard values (IEEE / ANSI ratings such as the rated maximum voltage and BIL, standard current steps 630 / 800 / 1250 A …, fuse classes, IGBT voltage class, turns and volts per turn of a winding, cell counts …). It is shown under the live values on the slide card, returned by `describePart()` and listed in the catalog;
- **callouts**: small yellow labels with a leader line that name the pieces inside the highlighted sub-device (for example *IGBT module (upper switch)*, *Snubber capacitor*, *Laminated DC busbar*, *Fiber-optic gate signals*). The 3D models have more pieces at the high detail level (terminals, clamps, LEDs, cable lugs, cooling ducts, spacers …);
- **more live values**: 4–7 rows instead of 2–4 (load in %, losses, temperatures, voltages on both sides, protection state …).

```js
station.describePart('T1:hv-winding');
// { title, description, live: [['Phase A current', '…'], …],
//   specs: [['Voltage', '34.5 kV (delta)'], ['Rated current', '92.0 A'], ['Turns per phase (model)', '1034'], ['Insulation level', 'max. 38.0 kV, BIL 150 kV'], …],
//   marks: ['Copper conductor (disc coils)', 'Tap leads (to the tap changer)', …] }
```

```js
station.showParts('P1', 'exploded');            // 'whole' | 'inside' | 'exploded'
station.showParts('T1', 'inside', { highlight: 'hv-winding' });
station.select('SWG:vcb#2');                    // a sub-device: "equipment:part", "#n" = copy n
station.describePart('P1:igbt');                // { title, description, live: [[k, v] …], … }
station.viewOfPart('P1:igbt');                  // camera position and target for a close-up
buildPartModel('pcs', 'igbt', params);          // one sub-device as a THREE.Group
```

How an AI agent chooses (also in the skill): whole units for overviews, large sites and non-technical audiences; `inside` to explain how one unit works; `exploded` for its components and the order of the power path; a sub-device focus (`"pcs:igbt"`, `live: "part"`) for one function in detail.

The colors follow one rule everywhere: **DC orange, AC up to 1 kV cyan, AC 1–52 kV violet, AC above 52 kV pink, EMS data green.**

---

## Station layout JSON

A layout is one JSON object. Only `equipment` is required. The JSON Schema is in `schema/station.schema.json` (add `"$schema"` to get auto-complete in your editor).

```jsonc
{
  "format": "power-grid-library/station@1",
  "name": "10 MW / 20 MWh storage station",
  "vars": { "blocks": 4 },                       // variables for ${...}
  "defaults": { "battery-container": { "chemistry": "LFP" } },
  "equipment": [
    { "id": "B", "type": "battery-container", "at": [-22, 0, "${i * 5}"], "repeat": { "count": "blocks" } },
    { "id": "SWG", "type": "switchgear", "at": [6, 0, 0], "rot": 90, "params": { "feeders": 2 } }
  ],
  "connections": [
    { "from": "B${i}.dc", "to": "P${i}.dc", "repeat": { "i": [1, "blocks"] } },
    { "from": "T1.hv", "to": "SWG.f1", "type": "cable", "spec": { "crossSection": 240 } }
  ],
  "control": { "strategy": "manual", "mode": "discharge", "powerMW": 8 },
  "site": { "fence": true }
}
```

### Equipment

| Key | Meaning |
|---|---|
| `id` | Unique id. With `repeat` and no `${…}` in it, the number is added: `B` → `B1`, `B2`, … |
| `type` | An equipment type id (see the table above), **or** `use`: the name of a template. |
| `at` | Position `[x, y, z]` or `[x, z]` in meters. y is up. |
| `rot` | Rotation about the vertical axis, in degrees. |
| `params` | Parameters of the type. Missing ones use the type's defaults, then `defaults` of the layout. Bad values are clamped and reported. |
| `label` | Name shown in labels and panels (the id is used when missing). |
| `repeat` | `{ "count": 20, "columns": 5, "step": [9.5, 0, 0], "rowStep": [0, 0, 14] }`. Gives the variables `i` (1…n), `i0` (0…n−1), `col`, `row` and `n`. |

### Connections

| Key | Meaning |
|---|---|
| `from`, `to` | `"equipmentId.portId"`, for example `"P1.ac"`. |
| `type` | `cable` (default for power), `busbar`, `overhead` or `data` (default for data ports). |
| `spec` | Conductor: `conductor` (`Cu`/`Al`), `crossSection` (mm²), `parallel`, `ampacity`. Missing values are **sized automatically** from the rating of the equipment behind the cable. Also `length` and a fixed `route`. |
| `via` | Points the route must pass, for example to follow a cable trench. |
| `repeat` | `{ "i": [1, 4] }`, several variables give all combinations, `{ "count": 4 }` gives `i`. |
| `if` | Expression; the connection is made only when it is true, e.g. `"i % 5 != 0"`. |

Cables are routed automatically in orthogonal trenches, busbars go straight, overhead lines get a catenary sag.

If the station has exactly one EMS, its data links to all PCS and batteries are **added automatically** (set `"control": { "autoLink": false }` to turn this off).

### Templates

Templates keep a big site file short. A template is a group of equipment and connections (for example a power block). Ids inside a template are scoped: item `B1` in block `BLK3` becomes `BLK3/B1`. Start an id with `/` to point outside the template.

```json
{
  "vars": { "cols": 5, "rows": 4 },
  "templates": {
    "block": {
      "equipment": [
        { "id": "B1", "type": "battery-container", "at": [-2.2, 0, -5], "rot": -90 },
        { "id": "B2", "type": "battery-container", "at": [2.2, 0, -5], "rot": -90 },
        { "id": "SK", "type": "mv-skid", "at": [0, 0, 2] }
      ],
      "connections": [
        { "from": "B1.dc", "to": "SK.dc1" },
        { "from": "B2.dc", "to": "SK.dc2" }
      ]
    }
  },
  "equipment": [
    { "id": "BLK", "use": "block", "repeat": { "count": "cols * rows", "columns": "cols", "step": [9.5, 0, 0], "rowStep": [0, 0, 14] } }
  ],
  "connections": [
    { "from": "BLK${(r - 1) * cols + c}/SK.mvOut", "to": "BLK${(r - 1) * cols + c + 1}/SK.mvIn", "repeat": { "r": [1, "rows"], "c": [1, "cols - 1"] } },
    { "from": "BLK${r * cols}/SK.mvOut", "to": "SWG.f${r}", "repeat": { "r": [1, "rows"] } }
  ]
}
```

Templates can use other templates (see `utility-300mw-600mwh.json`, which places two plant halves).

### Expressions

`${…}` works in ids, positions, parameters and connection names. A string that is only one `${…}` becomes a number. The language is small and safe (no `eval`): numbers, variables, `+ - * / % **`, comparisons, `a ? b : c`, and `floor ceil round min max abs pad`. Example: `"T${pad(i, 2)}"` → `T07`.

---

## Ports and connection rules

The rules that every station must obey are written down in [`reference/rules.md`](skills/power-grid-library/reference/rules.md) and tested by the [self-check](#self-check-after-every-build). The port-level checks behind them:

A port has a `kind` (`dc`, `ac` or `data`), a voltage (and for DC a window `range: [min, max]`), a rated current or power, a position and a direction (`normal`) where the cable leaves. Power ports take one connection; data ports take many.

When two ports are connected the library checks:

| Code | Level | When |
|---|---|---|
| `kind-mismatch` | error | DC joined to AC, or power joined to data. |
| `voltage-mismatch` | error | AC voltages differ by more than 10 % (a transformer is missing). |
| `voltage-tolerance` | warning | AC voltages differ by 3–10 %. |
| `dc-window` | error | The DC voltage windows do not overlap (battery and PCS do not fit). |
| `dc-window-partial` | warning | They overlap only partly (less than 97 % of the narrower window). |

## Layout check (validation)

`station.issues` (or `model.validate()`) gives a list of `{ level, code, message, ids }`, sorted errors first. Besides the port rules:

| Code | Level | Meaning |
|---|---|---|
| `unknown-type`, `unknown-equipment`, `unknown-port`, `duplicate-id`, `param` | error / warning | Mistakes in the layout file. |
| `port-overused`, `duplicate-link` | error | A power port is used twice. |
| `no-grid`, `multi-grid`, `island`, `loop` | error / warning | Network topology: no grid point, equipment not connected to the grid, a ring. |
| `no-battery`, `battery-unconnected` | warning | A PCS without battery, or a battery without PCS. |
| `undersized-battery`, `oversized-battery` | info | Battery power and PCS power do not fit well. |
| `transformer-overload` | warning | The PCS behind a transformer can deliver more than its rating. |
| `cable-small` | warning | A given cable is too small for the design current. |
| `no-ems`, `multi-ems`, `not-controlled` | info / warning | EMS questions. |
| `unused-ports` | info | Optional ports that are free (spare feeders and so on). |

---

## Simulation

The simulator is quasi-static (no transients), fast enough for hundreds of pieces of equipment in real time:

- **EMS strategies**: `manual` (charge / idle / discharge at a power), `time-shift` (price arbitrage over 24 h), `schedule` (24 hourly set-points) and `frequency` (droop with dead band). Add your own with `defineStrategy()`.
- **EMS control loop**: the set-point is held at the grid connection, so PCS, transformer, cable and auxiliary losses are made up. Reactive power is held at the target (`qMvar`, unity power factor by default) by the converters that can give Q.
- **Dispatch** between PCS by state of charge, within PCS and BMS limits.
- **Battery**: open-circuit voltage curve per chemistry, internal resistance, SOC window, temperature, BMS power limits that fall near empty and full.
- **PCS**: efficiency curve (no-load plus load losses), current limit, ramp.
- **Transformers**: no-load and load losses, reactive power, loading.
- **Cables**: I²R losses and loading against the conductor rating.
- **Breakers**: open them with `station.setBreaker('SWG', 'f1', false)`; what is no longer fed goes dark.
- **Results**: `station.sim.summary` gives P, Q, power factor, current, frequency, SOC, stored energy, losses by part, energy in and out, round-trip efficiency and alarms. Every piece of equipment and connection has a live `state` / `flow`.

Values for the sample plant (10 MW / 20 MWh lecture station, discharging 8 MW): PCS losses 99 kW, transformers 55 kW, cables 11 kW, auxiliary supply 120 kW.

---

## Large sites: detail levels and performance

Sites with hundreds of containers must still run smoothly in a browser. power-grid-library does this automatically:

1. **Three detail levels per type.** High (doors, vents, bushings, nameplates), medium (main shapes) and low (a few boxes). The level is chosen from the camera distance and the size of the equipment. `lodBias` moves the switch distances (`> 1` keeps detail further away).
2. **Merged geometry.** Each model is baked into one mesh per material, so a container is a handful of draw calls, not hundreds.
3. **Instancing.** Equal equipment (same type and parameters) that appears 12 times or more is drawn with one `InstancedMesh` per material and level. Each instance still picks its own detail level, and instances outside the view are skipped.
4. **Merged cables and particles.** All cables of one color are one mesh. Power-flow particles have a total budget and are only drawn near the camera.
5. **Labels.** Only the nearest labels are shown, and labels that would overlap are hidden.

Measured with software rendering (no GPU), so frame rates on a normal computer are much higher:

| Station | Equipment | Connections | Draw calls | Triangles |
|---|---|---|---|---|
| Lecture 10 MW / 20 MWh | 14 | 20 | 85 | 63 k |
| Utility 100 MW / 200 MWh | 66 | 125 | 69 | 145 k |
| Stress test 300 MW / 600 MWh | 189 | 366 | 54–68 | 120–170 k |

Options on `Station`: `lod` (`'auto'`, or force `'high'`, `'medium'`, `'low'`), `mode` (`'auto'`, `'objects'`, `'instanced'`), `instanceThreshold`, `lodBias`, `particleBudget`, `maxLabels`, `shadows`, `showData`.

---

## Add your own equipment

One call to `defineEquipment()` registers a new type. After that it can be used in layouts, it is checked, simulated and drawn like the built-in types. See `examples/03-custom-equipment.html` for a complete page.

```js
import { defineEquipment, fmt } from 'power-grid-library';

defineEquipment({
  type: 'ring-main-unit',                 // id used in layouts
  name: 'Ring main unit (RMU)',
  category: 'switching',
  role: 'bus',                            // grid | bus | transformer | converter | storage | load | controller | passive
  description: 'Compact MV switchgear with two ring panels and one transformer panel.',
  params: {
    voltage: { default: 35000, min: 6000, max: 40500, unit: 'V', label: 'Rated voltage' },
    current: { default: 630, min: 200, max: 1250, unit: 'A', label: 'Rated current' },
  },
  size: [1.6, 1.9, 1.1],                  // or (params) => [x, y, z]; origin at the ground, in the middle
  ports: (p) => [
    { id: 'ring1', kind: 'ac', voltage: p.voltage, ratedCurrent: p.current, position: [-0.5, 0.2, 0.6], normal: [0, 0, 1] },
    { id: 'ring2', kind: 'ac', voltage: p.voltage, ratedCurrent: p.current, position: [0, 0.2, 0.6], normal: [0, 0, 1], optional: true },
    { id: 'tx', kind: 'ac', voltage: p.voltage, ratedCurrent: 200, position: [0.5, 0.2, 0.6], normal: [0, 0, 1] },
  ],
  breakers: () => ['ring1', 'ring2', 'tx'],
  statusLamp: () => [0.65, 1.7, 0.56],
  summary: (state) => `${fmt(Math.abs(state.P || 0), 2)} MW`,   // label text
  rated: (p) => [['Voltage', p.voltage / 1000 + ' kV']],          // info panel
  build: {
    high(ctx, p) {                         // ctx: drawing helper (box, rbox, cyl, bushing, pipe, plate, sign, …)
      ctx.pad(1.6, 1.1, 0.12);
      ctx.rbox(1.5, 1.7, 0.9, 'cabinet', 0, 0.97, 0, { r: 0.03 });
    },
    low(ctx) {
      ctx.box(1.5, 1.7, 0.9, 'lowGrey', 0, 0.97, 0);
    },
  },
});
```

Notes:

- **Roles** decide the electrical behavior. `storage` and `converter` types return their ratings from `electrical(params)` (for example `{ energyMWh, pMaxMW, ratedMVA, eta }`); see `src/equipment/` for each role.
- `build` needs at least one level; missing levels use the nearest one. Materials are names from `MaterialLibrary` (`cabinet`, `containerWall`, `copper`, `porcelainBrown`, `galvanized`, …) or your own `THREE.Material`.
- Optional hooks: `derive(params)` for computed values, `live(state, params)` for the info panel, `view` for the camera direction of "zoom to", `labelHeight`, `lodDistances`.
- Sub-devices: `parts: (p) => [{ id: 'breaker', name: 'Circuit breaker', group: 'switching', description: '…', at: [x, y, z] or [[x, y, z], …], rot: 0, size: [w, h, d], build(ctx, p, i) { … }, live(state, p, inst, station, i) { return [['Current', '…']]; }, specs(p, i) { return [['Rated current', '630 A'], …]; } }]`. `build` draws one copy around its own origin (bottom center, front +z); inside it, `ctx.mark('Arc chute', x, y, z)` names a piece for the callouts and `ctx.quiet(() => …)` hides the callouts of shared models drawn inside a bigger one. Optional: `specs` (rating plate), `labels`, `path` (step on the power path), `breaker` (port), `explode` (move in the exploded view, meters), `view` (close-up direction). Shared models such as `vcbTruck`, `igbtStack`, `winding` are exported as `subparts`.
- Put several types in one file or package and import it once; that is a plugin.

---

## API

| Export | What it is |
|---|---|
| `Station(layout, options)` | Model + check + simulation + 3D. Properties: `object` (THREE.Group), `model`, `sim`, `issues`, `parts`. Methods: `update(dt, camera)`, `setControl()`, `setBreaker()`, `setLevel()`, `select()` (equipment or `"id:part"`), `selectConnection()`, `describe(id)`, `describeConnection(id)`, `viewOf(id)`, `showParts(id, mode, o)`, `hideParts(id)`, `partsMode(id)`, `describePart(ref)`, `viewOfPart(ref)`, `occluders(view, id, box)`, `setOccluded(ids)`, `bounds()`, `stats()`, `pick(raycaster)` (also returns `{ kind: 'part' }` hits), `dispose()`. Events: `update` (4 per second), `select`. `Station.load(url, options)` loads a JSON file. |
| `Viewer(element, options)` | Ready-made scene: renderer, light, ground, orbit camera, picking and hover tooltip, light/dark theme. `add()`, `remove()`, `fit()`, `flyTo()`, `onFrame()`, `info()`, `dispose()`. |
| `StationModel(layout)` | The station without 3D: `equipment` (Map), `connections`, `validate()`, `topology()`, `summary()`, `byRole()`. |
| `Simulator(model, control)` | Power flow: `step(dt)`, `setControl()`, `setBreaker()`, `setSOC()`, `triggerFrequencyEvent()`, `summary`. |
| `defineEquipment()`, `getEquipmentType()`, `listEquipmentTypes()` | Equipment registry. |
| `defineStrategy()`, `listStrategies()` | EMS strategies. |
| `expandLayout()`, `checkLink()`, `sizeConnection()`, `routePorts()` | Lower-level helpers. |
| `buildEquipmentModel(type, params, level)` | One equipment model as a THREE.Group (for catalogs and thumbnails). |
| `buildPartModel(type, partId, params, o)`, `PartsView`, `PART_MODES`, `subparts` | One sub-device model; the inside / exploded renderer; shared sub-device drawing helpers. |
| `Builder`, `MaterialLibrary`, `EquipmentRenderer`, `CableRenderer`, `FlowRenderer`, `LabelLayer` | Building blocks if you want to draw things your own way. |

Entry points: `power-grid-library` (everything), `power-grid-library/core` (no three.js, works in Node), `power-grid-library/equipment` (registers the built-in types; or `/equipment/grid`, `/equipment/storage`), `power-grid-library/agent` (designer, checks, deck, exporter, tools; Node), `power-grid-library/deck` (browser lecture runtime), `power-grid-library/mcp` (MCP server).

---

## Project structure and tests

```
src/core/            registry, ports, layout expansion, expressions, cable sizing, routing, station model, checks, designStation
src/sim/             simulator, EMS strategies, battery curves
src/equipment/grid/  grid module: transformer, switchgear, auxiliary transformer, grid connection, EMS, STATCOM
src/equipment/storage/  storage module: battery container, PCS, MV power station, DC combiner
src/equipment/subparts.js  shared sub-device models (racks, IGBT stacks, capacitors, breakers, windings …)
src/three/           rendering: builder, materials, baking, LOD and instancing, sub-device views, cables, flow, labels, site, Station, Viewer
src/agent/           AI plugin: catalog, check, parse, deck outline, deck runtime and styles, exporter, self-check and browser check, tools, MCP server
src/ui/              page component library (second library): registry, components (text, list, buttons, caption, value, steps …), actions and links (dispatching engine data), catalog, checks U1/U2
src/diagrams/        diagram library (third library): ready-made diagrams by name (library.js), engine and formula language (kit.js), kinds, station single-line, checks F1–F3, diagram pages (F4), catalog
src/agent/intro/     equipment intro pages: content per type, diagram kit, browser runtime, page builder and checker
hooks/, .claude-plugin/  Claude Code plugin: self-check hooks, plugin and marketplace manifests
plugin/hooks/        one hook script for Claude Code, Codex, Cursor and Gemini CLI (power-grid setup <agent>)
bin/                 power-grid (CLI) and power-grid-mcp (MCP server)
plugin/              tool JSON for OpenAI-style and Claude APIs, MCP config, system prompt, Python wrapper
skills/              skills for agents: power-grid-library (lectures) and power-grid-diagrams (diagrams), SKILL.md + references
dist/                built browser runtime (power-grid-deck.min.js) and ES module bundle
schema/              JSON Schema for layout files
examples/, demo/     example pages, sample layouts, interactive demo
test/                Node tests (core, simulation, designer, deck, tools, CLI, MCP)
tools/               build script and headless-browser screenshot scripts
```

```bash
npm run build   # dist/ bundles, plugin/tools.*.json, skills/.../reference/catalog.md
npm test        # Node tests (PGL_TEST_RENDER=1 npm test also runs the headless-browser check)
npm run serve   # static server for the examples and the demo
```

## Adding a new module (substation, solar, wind …)

1. Make `src/equipment/<module>/` with one file per type (`defineEquipment({ type, name, role, params, ports, build, … })`, see [Add your own equipment](#add-your-own-equipment)) and an `index.js` that imports them.
2. Import the module in `src/equipment/index.js` and add it to `MODULES`.
3. For AI use: a designer next to `src/core/design.js` (spec → layout) and a tool in `src/agent/tools.js`; the deck, checks, exporter and MCP server work for any layout already.

## Ideas for next versions

Substation, solar and wind modules; more equipment (cable joint pits, hybrid GIS, outdoor HV busbars); a designer for hybrid PV + storage sites; import of real single-line diagrams; short-circuit and protection checks; glTF export.

## License

[MIT](LICENSE). three.js is MIT as well.
