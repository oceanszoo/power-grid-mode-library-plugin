# Deck format (`power-grid-library/deck@1`)

```json
{
  "format": "power-grid-library/deck@1",
  "title": "Inside a 20 MW storage station",
  "author": "Dr. Li",
  "lang": "en",
  "theme": "dark",
  "slides": [
    { "kind": "title", "title": "Inside a 20 MW storage station", "subtitle": "The electrical side", "focus": "overview", "autoRotate": true },
    { "title": "The PCS", "focus": "pcs", "mode": "discharge", "live": "equipment",
      "bullets": ["Turns DC into AC", "Controls P and Q"], "notes": "Point at the DC and AC values." },
    { "title": "Inside the PCS", "focus": "pcs", "parts": "exploded", "live": "equipment",
      "bullets": ["DC switch", "DC-link capacitors", "IGBT bridge", "LCL filter", "AC breaker"] },
    { "title": "IGBT power modules", "focus": "pcs:igbt", "live": "part",
      "bullets": ["Three phase legs", "PWM makes the sine wave"] },
    { "kind": "full", "title": "A feeder trips", "focus": "overview", "openBreakers": ["SWG.f1"], "live": "station" },
    { "kind": "full", "title": "Frequency response", "strategy": "frequency", "event": "frequency-drop", "live": ["frequency", "P", "target"] },
    { "kind": "explore", "title": "Explore", "focus": "overview" }
  ]
}
```

## Slide fields

| Field | Values | Effect |
|---|---|---|
| `title` | text (required) | slide title |
| `kind` | `title`, `split` (default), `full`, `text`, `explore` | title: big title over the model. split: model left, text right. full: model fills the slide, text in a card. text: text only. explore: model with controls (power, strategy, labels). |
| `subtitle`, `bullets`, `body` | text | 2–6 short bullets read best |
| `notes` | text | speaker notes (key N) |
| `focus` | `overview`, equipment id, type id, or sub-device `id:part` (`P1:igbt`, `pcs:igbt`, `SWG:vcb#2` = copy 2) | camera target; equipment or sub-device is highlighted |
| `parts` | `whole` (default), `inside`, `exploded` | how the focused equipment is drawn: outside only, see-through shell with the sub-devices in place, or sub-devices moved apart. A sub-device focus uses `inside` unless you say `exploded`. |
| `onlyParts` | `["dc-link", "igbt"]` | with `inside` / `exploded`: draw only these sub-devices |
| `view` | `{ "position": [x,y,z], "target": [x,y,z] }` | exact camera in metres |
| `mode` | `charge`, `idle`, `discharge` | operating mode on this slide |
| `strategy` | `manual`, `time-shift`, `frequency` | EMS strategy (default manual) |
| `powerPct` | 0–100 | power in % of rated (default 80) |
| `speed` | number | simulated seconds per second (default 60; 900 shows a day pass) |
| `openBreakers` | `["SWG.f1"]` | breakers open on this slide; closed again on the next |
| `event` | `frequency-drop`, `earth-fault` | 1.5 s after the slide opens: a grid frequency dip, or an earth fault on a feeder cable (needs a `grounding-transformer`; the neutral resistor limits the current, the feeder relay trips about 3 s later) |
| `live` | `auto`, `station`, `equipment`, `part`, `none`, or keys `P Q pf soc energy losses frequency clock target` | live value card (`part`: the focused sub-device; `auto` picks it for a sub-device focus) |
| `labels`, `flow`, `data`, `autoRotate` | true/false | labels, power-flow dots (off by default on sub-device close-ups), EMS data links, slow rotation |
| `lod` | `auto`, `high`, `medium`, `low` | level of detail |
| `angle` | `iso` (default), `front`, `side`, `back`, `top` | camera angle on the focus |
| `blocks` | list of page components | units beside the model (`at: "panel"`, default) or over it (`at: "stage"`): `text`, `list`, `buttons`, `caption`, `value`, `steps`; see `components.md` |
| `actions` | `{ "name": action }` | named actions of this slide (deck-level `actions` work on every slide) |
| `steps` | `[{ "label": "DC side", "do": action }]` | click steps: → runs the next step before the slide changes, ← undoes it; a `steps` block shows them |
| `on` | `{ "enter": action, "pick": { "<ref>": action } }` | run an action when the slide opens, or when someone clicks this equipment or sub-device in the model |

Links in `bullets`, `body` and in text blocks: `[words](action)`.

Breakers: switchgear panels are `f1…fN` (storage feeders; the last one feeds the SVG when there is one), `aux` and `line`; MV power stations have `mvOut` and `mvIn`; DC combiners have `in1…inN`. `pgl_catalog` lists them for each type.

Sub-devices: `pgl_catalog` (or `reference/catalog.md`) lists them for each type, with a description and a rating plate (`specs`). A sub-device slide with `live: "part"` shows the live values, then the rating plate, and names the pieces inside the highlighted sub-device with small yellow callouts (they follow `labels`; `labels: false` hides them). On every slide the viewer can click a sub-device for its card, and the card of a clicked equipment has Whole / Inside / Exploded buttons.

## Interactive slides: page components and actions

The text, buttons and steps of a slide are bound to the model with actions (the dispatching engine). An action is a shorthand string, a step object, a named action or a list of them:

```json
{ "title": "Inside the PCS", "focus": "P1", "parts": "inside", "live": "equipment",
  "bullets": ["DC power comes in through the [DC switch](P1:dc-switch)",
              "The [IGBT bridge](P1:igbt) makes AC when [discharging](discharge)"],
  "blocks": [
    { "type": "buttons", "title": "View", "items": [
        { "label": "Whole", "do": "whole:P1" }, { "label": "Inside", "do": "inside:P1" }, { "label": "Exploded", "do": "explode:P1" } ] },
    { "type": "buttons", "toggle": false, "items": [ { "label": "Follow the power ▸", "do": "tour" } ] },
    { "type": "caption", "id": "cap" },
    { "type": "value", "at": "stage", "key": "losses" } ],
  "actions": {
    "tour": [ { "focus": "P1:dc-switch", "say": "1 · DC switch", "box": "cap" }, { "wait": 2 },
              { "focus": "P1:igbt", "say": "2 · IGBT bridge", "box": "cap" }, { "wait": 2 }, { "reset": true } ] },
  "on": { "pick": { "P1:igbt": { "say": "The IGBT bridge: [charge](charge) and watch the losses" } } } }
```

| Shorthand | Does |
|---|---|
| `P1:igbt`, `pcs`, `T1`, `focus:<ref>` | fly to equipment or a sub-device and select it (a sub-device shows the inside) |
| `explode:P1`, `inside:P1`, `whole:P1` | draw the unit exploded, see-through or whole (alone: the focused unit) |
| `highlight:<ref>`, `pulse:<ref>`, `card:<ref>` | mark without moving the camera (pulse blinks); show its live values |
| `charge`, `discharge`, `idle`, `mode:charge` | operating mode |
| `power:50`, `soc:20`, `speed:600`, `strategy:frequency` | power %, state of charge %, simulated seconds per second, EMS strategy |
| `open:SWG.f1`, `close:SWG.f1`, `toggle:SWG.f1` | breakers |
| `event:earth-fault`, `event:frequency-drop` | start an event now |
| `angle:top`, `labels:off`, `flow:on`, `data:on`, `rotate:on` | camera angle and display |
| `say:<text>`, `show:<id>`, `hide:<id>` | write into the caption; show or hide a block |
| `wait:2`, `reset`, `go:5`, `next`, `prev`, `do:<name>` | pause; back to the slide as it opened; another slide; a named action |
| `a;b;c` | several at once |

A step object may hold any slide field (`focus`, `parts`, `onlyParts`, `mode`, `powerPct`, `openBreakers`, `event`, `live`, `angle`, `labels` …) and `highlight`, `pulse`, `card`, `say`, `box`, `show`, `hide`, `open`, `close`, `toggle`, `soc`, `wait`, `reset`, `go`, `do`. A change of `focus` resets the camera view; a new equipment draws whole unless `parts` says otherwise.

A click on the model lights up the words and buttons of the slide that point at that unit. `pgl_check_deck` (U1, U2) reports every block or binding that points at nothing; the self-check clicks every one in a browser (R2). `pgl_link_deck` adds links to plain text.
