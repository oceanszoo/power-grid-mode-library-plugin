---
name: power-grid-diagrams
description: Explain power-grid and energy-storage ideas with interactive diagrams, ready-made by name (115, one per equipment parameter and sub-device, plus station and grid topics) or filled in from 10 kinds (single-line diagrams, P-Q capability circles, phasors, waveforms, frequency dips, loss and efficiency curves, day charts, live trends, control-loop block diagrams) assembled from the power-grid-library diagram library, inside a 3D lecture or as a standalone diagram page. Use when a lecture slide, handout or worksheet needs a diagram, chart, plot, curve or one-line drawing, or when the user asks to draw, plot or chart something about a station or a device.
---

# power-grid-diagrams: explain with diagrams from the library

This is the sub-skill of `power-grid-library` for **diagrams**. The plugin has three libraries, and an AI agent only assembles them:

| Library | What it holds | Lists it |
|---|---|---|
| equipment | 3D models of the station's units and their sub-devices | `pgl_catalog` |
| page components | text boxes, buttons, steps, live values on a slide | `pgl_components` |
| **diagrams** | 115 ready-made diagrams by name, and the 10 diagram kinds they are made of | `pgl_diagram_library`, `reference/library.md`; `pgl_diagrams`, `reference/diagrams.md` |

You never draw SVG, canvas or charts yourself and never write scripts. First look for a **ready-made diagram** and use it by name; only when none fits, pick a kind and fill in labels, numbers and formulas. Then bind its parts to the lecture. A diagram that is not a kind of the library, has unknown fields or a formula outside the formula language fails the self-check (F1), like hand-made equipment does.

Setup is the one of `power-grid-library` (`npm install && npm run build`). Tools: MCP server, CLI `node bin/power-grid.js`, or `createToolbox()`.

## 1. Look in the library first: ready-made diagrams by name

Like the equipment library holds ready-made equipment, the diagram library holds ready-made diagrams (`pgl_diagram_library`, CLI `power-grid diagram-library`, `reference/library.md`):

| Name | What it is |
|---|---|
| `<type>/<name>` | one per main parameter of every equipment type: `transformer/losses`, `transformer/uk`, `pcs/pq`, `pcs/efficiency`, `battery-container/soc-window`, `ems/droop` … |
| `<type>:<part>` | one per sub-device, the same name a slide uses to focus it: `pcs:igbt`, `transformer:tap-changer`, `hv-bay:breaker`, `switchgear:relay` … |
| `station/…`, `grid/…`, `ems/…`, `protection/…` | topics: `station/single-line`, `station/pq`, `station/power`, `station/duration`, `station/losses`, `grid/frequency-dip`, `grid/power-factor`, `grid/time-shift`, `grid/harmonics`, `ems/control-loop`, `protection/clearing-budget`, `protection/power-path` |

```json
{ "type": "diagram", "id": "loss", "diagram": { "use": "transformer/losses", "of": "MT" } }
```

The library fills in the numbers: in a lecture from the station's unit (`"of"`, default the first unit of that type; a type the station does not have is an error, not made-up numbers), on a page from `"params"` or the type's defaults. Next to `use` you may set `id`, `title`, `note`, `h`, `value` (slider start), `follow`, `drive`. Lines, bars and arrows get ids from their labels (`mark:loss:iron`). To change more, take the filled-in diagram from `pgl_diagram_library({ "id": "transformer/losses", "layout_id": …, "of": "MT" })` and edit it as a kind (next step).

## 2. Or pick a kind by the question the audience has

| The audience asks … | Kind | Typical content |
|---|---|---|
| How is the station connected? Which breaker cuts what? | `single-line` | `{ "kind": "single-line", "id": "sld", "from": "station" }` draws the lecture's own station |
| How much reactive power is left at this active power? | `pq` | `{ "kind": "pq", "id": "pq", "S": "station", "live": true }` |
| How does X change with Y (losses with load, voltage with state of charge, trip time with current)? | `curve` | lines `f(t, x)`, a slider, limit lines |
| How do a few amounts compare, what adds up to a time budget? | `bars` | bars as formulas of the slider, `stack: true` for a budget |
| What happens to the frequency when a power plant trips, and what does storage gain? | `nadir` | swing equation, slider = storage response time |
| How do voltage and current relate, what is the power factor? | `phasor` | vectors as formulas of the slider angle |
| What does the wave look like (harmonics, a spike, sampling)? | `wave` | fundamental + harmonics |
| What happens over a day (price, load, charge plan)? | `chart` | series of numbers, slider = hour |
| What is the station doing right now? | `trend` | live values P, Q, soc, frequency … |
| How does the control or protection chain work? | `block` | boxes and arrows, feedback drawn as a loop |

One diagram, one idea. Two measures of a different scale go in two diagrams, never on a second axis.

## 3. Read the kind, fill it in

`pgl_diagrams({ "kind": "pq" })` (CLI `power-grid diagrams pq`) gives every field, what it means and a working example. Copy the example and change it.

- **Numbers** come from the tool results (`pgl_design_storage_station` summary, `pgl_catalog` rating plates, `pgl_station_diagram`), never from memory. In a lecture, `S: "station"` and `from: "station"` take them from the station itself.
- **Formulas** are data in a small language: numbers, `t` (horizontal axis), `x` (slider), `s.<series>[i]` in a chart, `+ - * / ** %`, comparisons, `a ? b : c`, and functions such as `sqrt`, `exp`, `min`, `max`, `abs`, `sin`, `sind`, `cosd`, `clamp`, `round`. No other code runs.
- **Slider** `x`: `{ "label", "unit", "min", "max", "step", "value", "d" }`. **Readouts** under the diagram: `{ "l": "Efficiency", "f": "…", "d": 1, "u": "%" }`, `"k"` for a value the diagram computes (`pq`: `S`, `Pmax`, `Qleft`; `nadir`: `nadirWith`, `nadirWithout`, `gain`, `rocof`), `"live"` for a station value.
- **Colours** by meaning, not by taste: `dc` orange, `lv` cyan, `mv` violet, `hv` pink, `data` green; `dis` / `chg` for discharge / charge, `bad` / `ok` for limits, `mute` for references. Two or more lines get labels (they make the legend).
- **Short text**: a title under 90 characters, labels of a few words, at most 6 lines or 12 bars.

## 4. Put it where it helps

| Where | How |
|---|---|
| beside the 3D model | block `{ "type": "diagram", "id": "pq", "diagram": { … } }` in a slide's `blocks` |
| a diagram slide | slide `"kind": "diagram"`: its diagrams fill a large board on the left, the live 3D model is a window at the top right, the text below it |
| over the model | the block with `"at": "stage"` on another slide kind |
| a page without 3D (handout, worksheet, companion) | `pgl_diagram_page({ title, intro, sections: [{ title, text, diagram }], file })`, CLI `power-grid diagram-page page.json -o page.html`; start from `reference/example-page.json` |

## 5. Bind it to the lecture

Diagrams take part in the same dispatching engine as text links, buttons and click steps (`power-grid-library` skill, "Interactive pages"):

- `set:<id>=<value>` moves a diagram's slider: `"Imagine [a slow governor](set:nadir=4)"`, a button `{ "label": "No reactive power", "do": "set:pq=0" }`.
- `mark:<id>:<element>` highlights one node, link, line, bar, arrow or series and dims the rest; `mark:<id>` clears. Click steps that mark one box after the other walk through a block diagram.
- An element with `"do"` runs that action when clicked. In a lecture a node with `"ref": "P1"` flies the 3D model to that unit and lights up when the model selects it; a breaker node (`"breaker": "SWG.f1"`, or every breaker of `from: "station"`) opens and closes it in the model, and the diagram greys out what loses voltage.
- `follow: "P"` makes the slider follow a live value; `drive: "power"` (slider 0…100 %) or `drive: "soc"` lets the slider run the station. `trend`, `pq` with `live: true` and station single-line diagrams follow the running station by themselves.

A diagram's name for `set` and `mark` is the block's `id` (or the diagram's own `id`): give every diagram you bind an `id`.

## 6. Check, build, then ask the user (required)

1. Before you build: `pgl_check_diagrams({ "diagrams": [ … ] })`, or `{ "deck": …, "layout_id": … }` for the diagrams of a deck, or `{ "page": … }`. `pgl_check_deck` also checks `set:` / `mark:` targets. Fix every F1 and F2 issue.
2. Build: `pgl_export_html` (lecture) or `pgl_diagram_page` (page). The self-check runs at once:

   | Rule | What is checked |
   |---|---|
   | F1 | every diagram is a kind of the library, known fields, formulas of the formula language |
   | F2 | it works: slider ranges, numbers over the whole slider, units / breakers / readouts exist, draws at 360 and 900 px without NaN |
   | F3 | readable: a title, short labels, text not shrunk too small *(warnings)* |
   | F4 | a diagram page holds only its data and the engine, one figure per diagram, links that point at real diagrams and parts |
   | R3 | in a headless browser every diagram is drawn, shows no NaN and follows its slider (page also at phone width, every link clicked) |

   Lectures also run the station rules, U1/U2 and R1/R2. Full list: `reference/rules.md`.
3. **Stop.** Show the user the report (failed rules first) and the screenshots it lists, ask which next step they want, and wait. The permission gate blocks writing tools until they answer (`pgl_user_reply` with their own words when your client has no forms).

## Examples

- `examples/decks/diagram-demo.json` (`demos/diagram-demo.html`): an 8-slide lecture with a station single-line diagram whose breakers open the 3D model's breakers, a live trend and a power curve that drives the station, a P-Q circle with the live operating point, a frequency dip, a phasor, a day chart and an EMS control loop.
- `reference/example-page.json`: a diagram page (phasor + P-Q circle) with links that move sliders.
- `examples/pages/storage-and-grid.json` (`demos/diagram-page.html`): a page with nine kinds (feeder single-line with breakers, phasor, P-Q, losses, clearing budget, frequency dip, harmonics, EMS loop, day chart).
- `reference/diagrams.md`: every kind with its fields and a working example.
- `reference/library.md`, `demos/diagram-library.html`: every ready-made diagram by name, the catalogue page shows each one drawn.
- The last slide of the demo lecture uses `{ "use": "transformer/losses", "of": "MT" }` and `{ "use": "pcs:igbt", "of": "P1" }`.
