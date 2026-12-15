---
name: power-grid-library
description: Turn a plain-text description of a battery energy storage station (BESS) into a three.js 3D model and a one-file HTML lecture deck with live electrical values, down to the sub-devices inside each piece of equipment (racks, IGBTs, windings, breakers, relays). Use when someone asks for a storage station model, a BESS lecture, slides about energy storage or about one device (PCS, transformer, switchgear, SVG, switchyard bay, protection …), or a 3D power station from text, or an interactive demo page where clicking text, buttons or steps changes the 3D model. For diagrams in a lecture or a page of diagrams, also read the sub-skill power-grid-diagrams.
---

# power-grid-library: plain text → 3D storage station → HTML lecture

The final deliverable is **one HTML file**: a slide-style lecture. Every slide shows the live three.js model of the station (camera, operating mode, breakers, power flow) and real electrical values. Arrow keys change slides, N shows speaker notes, G shows all slides, F is full screen. The file works offline and on any static host.

You do **not** write three.js code. You read the user's text, fill in a few numbers, and the library does the engineering (ratings, feeders, cable sizes, positions) and the drawing.

## Setup (once)

```bash
git clone https://github.com/oceanszoo/power-grid-mode-library-plugin power-grid-library && cd power-grid-library
npm install && npm run build      # build makes dist/power-grid-deck.min.js
```

Then use ONE of: the CLI (`node bin/power-grid.js`), the MCP server (`node bin/power-grid-mcp.js`), or the JS toolbox (`import { createToolbox } from 'power-grid-library/agent'`). All three run the same tools.

## Fast path (most requests)

```bash
node bin/power-grid.js lecture "<the user's description>" -o lecture.html --author "<name>"
```

or the tool `pgl_build_lecture` with `{ "text": "<description>", "file": "lecture.html" }`.
It answers with the file path, a station summary, design notes and the **self-check** (next section). Give the user the file, two or three lines about the station, and the self-check result.

For a lecture about ONE device and what is inside it (for example "explain how a PCS works"):

```bash
node bin/power-grid.js equipment pcs -o pcs-lecture.html --author "<name>"
```

or `pgl_equipment_lecture({ "type": "pcs" })` (optional `params`, e.g. `{ "ratedMVA": 50, "hvVoltage": 110000 }` for a transformer).

When the user wants to understand what the NUMBERS of a device mean for the grid (for example "how does the transformer uk affect the grid?", a handout, a primer, an explainer), make an intro page instead of (or next to) the lecture:

```bash
node bin/power-grid.js intro transformer -o transformer-intro.html   # --params '{json}' for other ratings
node bin/power-grid.js intro all -o intro                            # all 16 pages + index
```

or `pgl_equipment_intro({ "type": "transformer" })`. Each main parameter and the key parameter of every sub-device gets its value, its effect on the grid, a rule of thumb, the rating plate and an interactive diagram (slider + live numbers). Pass `lecture_href` to link the 3D lecture. The page is checked after writing (`check.ok`, `check.issues`); show the user the file and the check result, then ask before the next step.

## After every build: self-check, then ask the user (required)

Every tool that writes a lecture (`pgl_build_lecture`, `pgl_export_html`, `pgl_equipment_lecture`, and the CLI commands `lecture`, `equipment`, `export`) runs a test-like **self-check** on the file right away. It prints pass / fail per rule, like a test suite:

| Group | Rules | What is checked |
|---|---|---|
| Library | L1–L5 | every piece of equipment is a library type, ids unique, parameters known, no hand-made fields or objects, the HTML holds only the library runtime and the data |
| Connection rules | C1–C7 | both ends exist, DC to DC / AC to AC / data to data, voltages match, connection type fits, one cable per power port, no dangling ports, cable size |
| Power path | P1–P7 | no islands; each battery → (DC combiner) → PCS → transformer → switchgear → … → grid with exactly one PCS, DC only before it; voltage changes only in transformers and rises toward the grid; a breaker for every PCS; no overloads; no loops |
| Control | G1–G2 | EMS linked to every PCS; the MV network is grounded |
| Simulation, slides | S1, D1–D2, R1 | the station delivers its power; slides point at real things and are readable; every slide renders in a headless browser (screenshots in `<lecture>.check/`) |
| Page components | U1, U2, R2 | every block is a unit of the page component library with valid fields; every link, button, step and model click points at a real action, equipment, sub-device, breaker or block; a headless browser clicks every one: no errors, and each changes the page |
| Diagrams | F1–F4, R3 | every diagram is a kind of the diagram library with known fields and safe formulas, works over its slider, is readable; a browser draws each one and moves its slider (see `skills/power-grid-diagrams`) |

The full list with reasons is in `reference/rules.md` (or `power-grid rules`).

The stop is enforced by a permission gate. Every build result has a `permission` block (`question`, `options`); until the user answers, tools that write, design or export return `"blocked": true` (reading and checking still work). When the MCP client can show forms, the server asks the user itself and the result has `user_answer`: do what it says. Otherwise show the report, ask the `question`, end your turn, and when the user has answered call `pgl_user_reply({ "reply": "<their words>" })` (CLI: `power-grid reply "<their words>"`). Never pass your own decision as the reply. Run it again yourself after any hand edit: `pgl_self_check({ "file": "lecture.html" })` or `node bin/power-grid.js self-check lecture.html` (exit code 1 when a rule fails).

Then **stop**:

1. Show the user the report: the result line, every FAILED rule with its details, the warnings. Look at the screenshots it lists.
2. Ask which next step they want (open it, fix a failure, change the station, edit or translate the slides, publish …).
3. Wait for the answer. Do not fix, rebuild, export, upload or publish anything before the user gives permission, even when a rule failed.

The tool result says the same in `ask_user` (`next_step_needs_permission: true`). In Claude Code, the plugin's hook enforces it: after a build only reading files and asking the user are allowed until the user writes again.

## Custom path (when the user wants their own slides, language or audience)

1. **Spec.** Read the numbers yourself (better than the rule-based parser). Only `powerMW` is required.

   | Field | Meaning | Default |
   |---|---|---|
   | `powerMW` | rated power at the grid | required |
   | `energyMWh` / `durationH` | energy, or hours at full power | 2 h |
   | `gridKV` | grid (point of interconnection) voltage, ANSI C84.1 classes | 34.5 kV ≤ 50 MW, 138 kV ≤ 200 MW, else 230 kV |
   | `mvKV` | collection voltage (12.47, 13.8, 24.94, 34.5 kV …) | 34.5 kV |
   | `architecture` | `pcs-string` (small), `mv-skid` (large), `dc-coupled`, `auto` | auto |
   | `svgMvar` | STATCOM size (Mvar) | 0 (none) |
   | `hvBay` | 138/230 kV switchyard bay (breaker, disconnectors, CTs, CVT, arrester) between the main transformer and the grid | on when the grid is above 52 kV |
   | `hvSwitchgear` | `ais` (outdoor bay) or `gis` (gas-insulated switchgear in a GIS hall, SF6/air bushings outside); the text "GIS" or "gas-insulated" sets it | ais |
   | `mainSplit` | main transformer with a split MV winding (e.g. 230/34.5/34.5 kV): two MV switchgears (sections A and B), one grounding transformer each; stations with power blocks (mv-skid); the text "split winding" sets it | false |
   | `buildings` | see-through buildings around indoor equipment: GIS hall, MV switch room, control room (EMS, protection, DC system) | true |
   | `grounding` | `neutral` (main transformer YNyn0d1, its 34.5 kV star point grounded through a neutral grounding reactor sized to stay effectively grounded: North American practice), `resistor` (delta MV winding + 34.5 kV zig-zag grounding transformer with a 400 A neutral resistor), `none`, `auto`; both grounded kinds allow the `earth-fault` event | auto: neutral when there is a main transformer, resistor with a split main transformer |
   | `protection` | protection, metering and dispatch panels | true |
   | `dcSystem` | station DC system (125 V DC chargers, 60-cell battery, feeders) | true |
   | `containers`, `containerMWh`, `pcsMW`, `chemistry` (LFP/NMC/NaIon), `frequencyHz` (60, or 50), `name` | | |

2. `pgl_design_storage_station(spec)` → `layout_id`, summary, notes, check.
3. `pgl_default_deck({ layout_id, title, author, lang })` → deck JSON with 18–21 slides.
4. **Edit the deck** (this is where you add value): rewrite `title`, `bullets` (2–6 short points), `body`, `notes` for the audience; translate and set `lang` (e.g. `"es"`); remove or reorder slides; choose how deep each slide goes with `parts` and sub-device focus (next section). Keep each slide's `focus`, `mode`, `openBreakers`, `event` and `live` unless you mean to change them. See `reference/deck.md`.
5. Bind the text to the model (next section): links in the text, button rows, click steps. `pgl_check_deck({ layout_id, deck })` must return no `issues`.
6. `pgl_export_html({ layout_id, deck, file })` → the html file. Check `issues` is empty, then the self-check, then ask the user.

## Interactive pages: assemble units, bind them to the model

When the user wants a demo where people click something and the model changes ("click a button and the PCS opens", "click the word and the breaker trips", "a text box next to the model"), build it from the **page component library**, the second library of this plugin. Never write HTML, CSS or scripts: like equipment, a unit that is not in the library fails the self-check (U1).

1. **Pick the units.** `pgl_components()` (or `power-grid components`, `reference/components.md`) lists them. Fixed units every slide has: `model` (3D area), `title`, `live` (values card). Blocks you place in the slide field `blocks`: `text` (text box), `list`, `buttons` (button row), `caption` (a line actions write into), `value` (one live number: P, Q, pf, soc, energy, frequency, target, losses, clock), `steps` (the click steps as a list). `at: "stage"` puts a block over the model, default is the text panel beside it. Give a block an `id` when an action shows, hides or writes into it.
2. **Write the text.** Only the words change between lectures; keep them short.
3. **Bind words, buttons and clicks to actions.** In any text: `[words](action)`. Buttons: `{ "label": "Explode", "do": "explode:P1" }`. Click steps: `"steps": [{ "label": "DC side", "do": "P1:dc-switch" }, …]` (→ runs the next step before the slide changes, ← undoes it). When the slide opens: `"on": { "enter": "charge" }`. When someone clicks the model: `"on": { "pick": { "P1:igbt": { "say": "That is the IGBT bridge" } } }`.
4. **Actions** are a shorthand string, a step object, a named action, or a list of them:
   - shorthand: `P1:igbt` (fly to a sub-device), `explode:P1`, `inside:P1`, `whole:P1`, `highlight:T1`, `pulse:P1:igbt`, `card:B1`, `charge`, `discharge`, `idle`, `power:50`, `soc:20`, `speed:600`, `open:SWG.f1`, `close:SWG.f1`, `toggle:SWG.f1`, `event:earth-fault`, `event:frequency-drop`, `angle:top|front|side|back|iso`, `labels:off`, `flow:on`, `say:<text>`, `show:<id>`, `hide:<id>`, `wait:2`, `reset`, `go:5`, `next`, `do:<name>`; several at once: `"explode:P1;charge"`.
   - step object: any slide field (`focus`, `parts`, `onlyParts`, `mode`, `powerPct`, `openBreakers`, `event`, `live`, `angle` …) plus `highlight`, `pulse`, `card`, `say` (with `box: "<caption id>"`), `show`, `hide`, `open`, `close`, `toggle`, `soc`, `wait`, `reset`, `go`, `do`.
   - named: `"actions": { "tour": [ { "focus": "P1:dc-switch", "say": "1 · DC switch" }, { "wait": 2 }, { "focus": "P1:igbt", "say": "2 · IGBT bridge" }, { "wait": 2 }, { "reset": true } ] }` on the slide (or on the deck for every slide), used as `"do": "tour"`.
5. **Let the library link for you.** `pgl_build_lecture`, `pgl_equipment_lecture` and `pgl_default_deck` already link equipment names, sub-device names and charge / discharge words to the model and add a "Follow the power path ▸" button on inside and exploded slides (`links: false` turns this off). For a deck you wrote yourself: `pgl_link_deck({ layout_id, deck })`, then add your own buttons and steps.
6. **Check before you export.** `pgl_check_deck` reports every binding that points at nothing (unknown equipment or sub-device, a breaker that does not exist, a block id that is not on the slide, actions that call each other in a loop, a value out of range). After export the self-check runs U1, U2 and R2 (a headless browser clicks every link, button, step and model click). Show the user the report and ask before the next step.

A click on the model also lights up (yellow) the words and buttons on the slide that point at the clicked unit, so text and model answer each other both ways. A full example with every unit and every kind of trigger: `examples/decks/interactive-demo.json` (`demos/interactive-demo.html`); the deck format: `reference/deck.md`.

## Diagrams: the sub-skill power-grid-diagrams

When a slide or a handout needs a diagram (the station's single-line diagram, a P-Q circle, a phasor, a loss curve, a frequency dip, a day chart, a live trend, a control loop), use the sub-skill **`skills/power-grid-diagrams/SKILL.md`**: take a ready-made diagram by name (`pgl_diagram_library`: `{ "use": "transformer/losses", "of": "MT" }`, `{ "use": "pcs:igbt" }`, `{ "use": "station/pq" }`) or fill in a diagram kind (`pgl_diagrams`) as JSON, put it in a `diagram` block or on a `"kind": "diagram"` slide (diagrams on a board, the 3D model in a window), bind it with `set:<id>=<value>` and `mark:<id>:<part>`, check it with `pgl_check_diagrams`. A page of diagrams without 3D: `pgl_diagram_page`. Never draw SVG or charts yourself: the self-check fails them (F1).

## Whole unit or sub-devices: choose by the condition

Every equipment type has its whole model AND its sub-device models (`pgl_catalog` lists them: PCS → `dc-switch`, `dc-link`, `igbt`, `lcl-filter`, `ac-breaker`, `controller`, `cooling`; transformer → `core`, `lv-winding`, `hv-winding`, `tap-changer`, bushings, `radiators`, `conservator` (main transformers also `neutral-device` = HV neutral H0 and `mv-neutral` = neutral grounding reactor); switchgear → `busbar`, `vcb`, `ct`, `relay`, `vt`; battery container → `rack`, `dc-panel`, `bms`; hv-bay → `breaker`, `mechanism`, `ct`, `tx-disconnector`, `line-disconnector`, `cvt`, `arrester`; gis → `busbar`, `bus-disconnector`, `breaker`, `mechanism`, `ct`, `feeder-disconnector`, `vt`, `arrester`, `outlet`, `gas-monitoring`, `lcc`; building → `structure`, `earthing`, `cable-trench`, `crane` (GIS hall); grounding-transformer → `core-windings`, `neutral-bushing`, `neutral-ct`, `resistor`; protection-panels → `line-protection`, `transformer-protection`, `busbar-protection`, `fault-recorder`, `metering`, `dispatch`; dc-system → `chargers`, `battery`, `dc-feeders`, `insulation-monitor`; and so on). A slide chooses with two fields:

| Condition | Use |
|---|---|
| Site overview, power path, large station (many units), operation / economics audience | `focus: "overview"` or an equipment id, `parts` left out (`whole`) |
| Explain how one unit works, what is inside it | `focus: "<id>"`, `parts: "inside"` (see-through shell, sub-devices in place) |
| Show the components and the structure, the order of the power path | `parts: "exploded"` (sub-devices move apart); `onlyParts` to keep a few |
| One function in detail (IGBT switching, breaker tripping, one rack) | `focus: "<id>:<part>"` such as `"P1:igbt"`, `"pcs:igbt"`, `"SWG:vcb#1"` (copy 1), `live: "part"` |
| Students / engineers / maintenance staff | more sub-device slides; managers / investors: mostly whole units |

Sub-device slides show that sub-device's own live values (current, voltage, losses, temperature, state) and its rating plate (standard ratings computed from the unit's parameters), name the pieces inside with small yellow callouts, hide equipment that blocks the view and dim the other parts. `pgl_catalog` gives each sub-device's rating plate (`specs`): use those numbers in bullets and notes instead of inventing ratings. Use them for the few devices the audience cares about; a slide per sub-device of every unit is too much. `pgl_check_deck` rejects part ids that do not exist.

## Rules

- Never invent equipment ids for `focus`: use `"overview"`, an id from the layout, a type id (`"pcs"`, `"transformer"`, `"switchgear"`, `"battery-container"`, `"mv-skid"`, `"dc-combiner"`, `"grid"`, `"svg"`, `"ems"`, `"aux-transformer"`, `"hv-bay"`, `"gis"`, `"grounding-transformer"`, `"protection-panels"`, `"dc-system"`, `"building"`), or one of those followed by `:<part id>` from `pgl_catalog`.
- Numbers on your slides must come from the tool results (summary, check.simulation), not from memory.
- If `check.ok` is false, read `issues`, fix the spec or layout, and check again before exporting.
- Never place equipment the library does not have, and never add your own meshes, scripts or fields to a layout or a lecture file: the self-check fails them (L1, L4, L5). Ask the user, or add a real equipment type to the library first.
- After a lecture is written: self-check report to the user, then wait for permission (see above).
- To edit a layout by hand: `pgl_get_layout` → change it → `pgl_check_layout({ layout })` (gives a new `layout_id`). Equipment types and ports: `pgl_catalog` or `reference/catalog.md`. Layout format: `pgl_schema({ name: "layout" })`.
- Electrical side only: batteries, BMS, DC combiners, PCS, transformers, switchgear, STATCOM, auxiliary supply, EMS, grid connection. No HVAC, fire protection or civil works.
- `mode: "cdn"` makes a small file that needs internet; the default inline file (≈0.9 MB) works everywhere. Prefer inline.

## Other outputs

- `pgl_export_html({ layout_id, format: "viewer" })`: one interactive 3D page instead of slides.
- `pgl_plan_svg({ layout_id })`: top-view site plan (SVG), good for a quick check without a browser.
