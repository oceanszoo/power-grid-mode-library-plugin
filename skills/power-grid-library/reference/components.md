# Page component library

The second library of power-grid-library (the first is the equipment library). A lecture page is assembled from these stable units; the AI agent picks units, fills in the text and binds words, buttons and steps to actions on the 3D model. It never writes HTML or scripts: the self-check fails a page with units or fields that are not in this library (U1) or bindings that point at nothing (U2), and clicks every link, button and step in a browser (R2). Generated from `src/ui/`.

## Layouts (slide field `kind`)

| kind | Model area and text panel |
|---|---|
| `split` | Model area on the left, text panel on the right (default). |
| `full` | The model area fills the slide; the text panel is a card at the top left. |
| `title` | Big title over the model area (first slide). |
| `text` | Text in the middle, the model area dimmed behind it. |
| `explore` | The model area with a control card (power, EMS strategy, labels, events) at the top right. |
| `diagram` | A board of diagrams fills the left (the diagram blocks and the blocks with at: "stage"); the live 3D model is a window at the top right, the text panel below it. |

## Components

### `model`: Model area (every slide)

The live three.js model of the station (equipment from the equipment library). The slide fields choose what it shows; actions change it while the slide is open: camera, sub-devices whole / inside / exploded, highlight, mode, power, breakers, events.

Slide fields: `focus`, `parts`, `onlyParts`, `view`, `angle`, `mode`, `strategy`, `powerPct`, `speed`, `openBreakers`, `event`, `labels`, `flow`, `data`, `autoRotate`, `lod`.

```json
{"focus":"P1","parts":"exploded","mode":"discharge","angle":"front"}
```

### `title`: Title (every slide)

The slide title (required, under 80 characters) and an optional subtitle. Above them the deck title (or the author and date on a title slide).

Slide fields: `title`, `subtitle`.

```json
{"title":"Inside the PCS","subtitle":"From DC to AC in five steps"}
```

### `live`: Live-value card (every slide)

A card at the end of the text panel with the live values of the station, of the focused equipment, or of the focused sub-device (live values and rating plate). When an action focuses or highlights something, the card follows it; when the viewer clicks something in the model area, the card shows that.

Slide fields: `live`.

```json
{"live":"part"}
```

### `text`: Text box

A box with a small heading and a paragraph (a blank line starts a new paragraph). [words](action) in the text becomes a link that changes the model. At "stage" it is a card over the model area (a tip, a key fact). Actions can write into it ({ "say": "…", "box": "<id>" }), show or hide it. The slide field "body" is a text box without a heading.

Slide fields: `body`.

| Field | Meaning |
|---|---|
| `id` | Name of this unit, so actions can write into it (say + box), show or hide it. |
| `at` | panel (default): in the text panel, after the slide text. stage: a card over the model area. (panel, stage) |
| `hidden` | Hidden until an action shows it ({ "show": "<id>" }). |
| `title` | Small heading. |
| `text` | The text; links [words](action) allowed. |
| `tone` | plain (default), note (blue edge), key (yellow edge: a key fact), warn (red edge). (plain, note, key, warn) |

```json
{"type":"text","id":"why","title":"Why?","text":"The [LCL filter](P1:lcl-filter) smooths the switched voltage.","tone":"note"}
```

### `list`: List

A bullet list (or numbered with "ordered"). Items are short sentences; [words](action) in an item becomes a link that changes the model. The slide field "bullets" is the first list of every slide.

Slide fields: `bullets`.

| Field | Meaning |
|---|---|
| `id` | Name of this unit, so actions can write into it (say + box), show or hide it. |
| `at` | panel (default): in the text panel, after the slide text. stage: a card over the model area. (panel, stage) |
| `hidden` | Hidden until an action shows it ({ "show": "<id>" }). |
| `title` | Small heading above the list. |
| `items` (required) | 2 to 6 short items; links allowed. |
| `ordered` | Numbered list. |

```json
{"type":"list","title":"Try it","items":["Show the [IGBT bridge](P1:igbt)","Switch to [charging](charge)"]}
```

### `buttons`: Button row

A row of buttons; each runs an action (explode a unit, switch the mode, open a breaker, start an event, play a tour …). With toggle (default) the last pressed button stays marked, like a switch: use one row per choice (view, mode, power).

| Field | Meaning |
|---|---|
| `id` | Name of this unit, so actions can write into it (say + box), show or hide it. |
| `at` | panel (default): in the text panel, after the slide text. stage: a card over the model area. (panel, stage) |
| `hidden` | Hidden until an action shows it ({ "show": "<id>" }). |
| `title` | Small heading above the buttons. |
| `items` (required) | The buttons. |
| `toggle` | The last pressed button stays marked (default true). |

```json
{"type":"buttons","title":"View","items":[{"label":"Whole","do":"whole:P1"},{"label":"Inside","do":"inside:P1"},{"label":"Exploded","do":"explode:P1"}]}
```

### `caption`: Caption

An explanation line that actions fill in: { "say": "…" } writes here (the first caption of the slide; another one by "box": "<id>"). Empty and invisible until something is said. Without a caption block, say writes into a caption under the slide text.

| Field | Meaning |
|---|---|
| `id` | Name of this unit, so actions can write into it (say + box), show or hide it. |
| `at` | panel (default): in the text panel, after the slide text. stage: a card over the model area. (panel, stage) |
| `hidden` | Hidden until an action shows it ({ "show": "<id>" }). |
| `text` | Text shown before any action speaks (optional); links allowed. |

```json
{"type":"caption","id":"say","at":"stage"}
```

### `value`: Live value

One live number of the running station in big type, updated many times a second: power at the grid, state of charge, frequency … Put two or three next to buttons that change them (mode, power, state of charge, events), so the audience sees cause and effect.

| Field | Meaning |
|---|---|
| `id` | Name of this unit, so actions can write into it (say + box), show or hide it. |
| `at` | panel (default): in the text panel, after the slide text. stage: a card over the model area. (panel, stage) |
| `hidden` | Hidden until an action shows it ({ "show": "<id>" }). |
| `key` (required) | Which value. (P, Q, pf, soc, energy, frequency, target, losses, clock) |
| `label` | Label (default: the name of the value). |

```json
{"type":"value","key":"soc","at":"stage"}
```

### `steps`: Step list

Shows the slide's click steps ("steps") as a numbered list: the step that ran last is marked, the next one is what → (Next) does. A click on an item jumps to that step. Give each step a "label".

| Field | Meaning |
|---|---|
| `id` | Name of this unit, so actions can write into it (say + box), show or hide it. |
| `at` | panel (default): in the text panel, after the slide text. stage: a card over the model area. (panel, stage) |
| `hidden` | Hidden until an action shows it ({ "show": "<id>" }). |
| `title` | Small heading above the list. |

```json
{"type":"steps","title":"Follow the power"}
```

### `diagram`: Diagram

A live diagram: a ready-made one from the diagram library by name ({ "use": "transformer/losses", "of": "MT" }, pgl_diagram_library), or one filled in from a diagram kind (pgl_diagrams): curves with a slider, bars, the P-Q circle, frequency nadir, phasors, charts, live trends of the running station, single-line and block diagrams. Clicks on its parts run actions (a node with "ref" flies to that unit, a breaker toggles it); actions move its slider ({"set": {"<id>": value}}) and mark its parts ({"mark": "<id>:<part>"}). On a "diagram" slide it fills the board beside the model.

| Field | Meaning |
|---|---|
| `id` | Name of this unit, so actions can write into it (say + box), show or hide it. |
| `at` | panel (default): in the text panel, after the slide text. stage: a card over the model area. (panel, stage) |
| `hidden` | Hidden until an action shows it ({ "show": "<id>" }). |
| `diagram` (required) | A ready-made diagram { "use": "<name>", "of": "<unit>" } (pgl_diagram_library), or a diagram spec: { "kind": "curve" \| "bars" \| "pq" \| "nadir" \| "wave" \| "phasor" \| "chart" \| "trend" \| "single-line" \| "block", … } (see pgl_diagrams for the fields of each kind). |

```json
{"type":"diagram","id":"pq","diagram":{"kind":"pq","title":"What the inverters can give, and where they are now","S":"station","live":true,"x":{"label":"Active power","unit":"MW","min":-10,"max":10,"step":0.5,"value":6}}}
```

## Links

In `bullets`, `body` and the text of `text`, `list` and `caption` blocks, `[words](action)` turns the words into a link: a click runs the action, and when the viewer clicks the same equipment or sub-device in the model area, the words light up (yellow, like the selection box).

## Actions

An action is a shorthand string, a step object, a list of them (run in order, `wait` pauses), or the name of an action in the slide's `actions` (or the deck's `actions`).

| Shorthand | Does |
|---|---|
| `P1:igbt` · `pcs` · `T1` · `focus:<ref>` | fly to equipment or a sub-device and select it (a sub-device shows the inside) |
| `explode:P1` · `inside:P1` · `whole:P1` | draw the unit exploded, see-through with its sub-devices, or whole (alone: the focused unit) |
| `highlight:<ref>` · `pulse:<ref>` · `card:<ref>` | mark a unit or sub-device without moving the camera (pulse: the box blinks); card: show its live values |
| `charge` · `discharge` · `idle` · `mode:charge` | operating mode |
| `power:50` · `soc:20` · `speed:600` · `strategy:frequency` | power in % of rated, state of charge in %, simulated seconds per second, EMS strategy |
| `open:SWG.f1` · `close:SWG.f1` · `toggle:SWG.f1` | breakers |
| `event:earth-fault` · `event:frequency-drop` | start an event now |
| `angle:top` · `angle:front` · `angle:side` · `angle:back` · `angle:iso` | camera angle on the focus |
| `labels:off` · `flow:on` · `data:on` · `rotate:on` | labels, power-flow dots, EMS data links, slow rotation |
| `say:<text>` · `show:<id>` · `hide:<id>` | write into the caption; show or hide a block |
| `set:<diagram>=<value>` · `mark:<diagram>:<part>` · `mark:<diagram>` | move the slider of a diagram on the slide; highlight one part of it (a node, line, bar, vector, series); clear the mark |
| `wait:2` · `reset` · `go:5` · `next` · `prev` · `do:<name>` | pause a sequence; back to the slide as it opened; another slide; run a named action |
| `a;b;c` | several steps at once, e.g. "explode:P1;mode:charge" |

Step objects use the same fields (several fields in one step apply together):

| Field | Does |
|---|---|
| `focus` | Fly the camera to "overview", an equipment id or type, or a sub-device "P1:igbt" and select it (like a slide focus). A sub-device focus shows the inside of its equipment. |
| `parts` | How the focused equipment is drawn: whole, inside (see-through shell), exploded (sub-devices move apart, animated). |
| `onlyParts` | With inside / exploded: draw only these part ids. |
| `angle` | Camera angle on the focus: iso (default), front, side, back or top. |
| `view` | Exact camera { "position": [x,y,z], "target": [x,y,z] } in meters. |
| `highlight` | Highlight equipment or a sub-device ("P1:igbt") without moving the camera: the others are dimmed and its card shows its live values. |
| `pulse` | Like highlight, and the yellow selection box blinks for 2 s (draws the eye). |
| `card` | Show the live-value card of equipment or a sub-device. |
| `mode` | Operating mode (live values and power flow change). |
| `strategy` | EMS strategy. |
| `powerPct` | Power in % of the rated power. |
| `soc` | Set the state of charge of every battery, in %. |
| `speed` | Simulated seconds per real second. |
| `open` | Open a breaker ("SWG.f1") or a list of them. |
| `close` | Close a breaker ("SWG.f1") or a list of them. |
| `toggle` | Open a closed breaker or close an open one ("SWG.f1"). |
| `openBreakers` | Exactly these breakers open, the others closed. |
| `event` | Start a grid frequency dip (switches the EMS to frequency response) or a ground fault on a MV feeder (needs a grounded MV neutral: the main transformer's neutral reactor or a grounding-transformer). |
| `live` | What the live-value card shows: auto, station, equipment, part, none, or station keys ["P","soc",…]. |
| `labels` | Equipment labels and callouts on / off. |
| `flow` | Animated power flow on / off. |
| `data` | EMS data links on / off. |
| `autoRotate` | Slow rotation on / off. |
| `lod` |  |
| `say` | Write this text (links allowed) in the slide's caption, or in the block (text box, caption) named by "box". |
| `box` | With say: the id of the block to write into. |
| `show` | Show a block (its id) or a list of them. |
| `hide` | Hide a block (its id) or a list of them. |
| `go` | Go to a slide: its number (1 = first), "next" or "prev". |
| `wait` | Pause the sequence for this many seconds (animations, tours). |
| `reset` | Back to the slide as it opened (camera, sub-devices, mode, breakers, blocks). |
| `set` | Move the slider of diagrams on this slide: { "<diagram id>": value } (the value in the slider's unit; a chart slider takes the point number from 0). Shorthand "set:<id>=<value>". |
| `mark` | Highlight one part of a diagram on this slide (a node, line, bar, vector or series) and dim the rest: "<diagram id>:<part id>"; "<diagram id>" alone clears it. A list marks in several diagrams. Shorthand "mark:<id>:<part>". |
| `do` | Run another named action here. |

## Triggers

| Slide field | Runs |
|---|---|
| `[words](action)` in text | when the words are clicked (or Enter on them) |
| `blocks` → `buttons` | when a button is pressed |
| `blocks` → `diagram` | when a part of the diagram is clicked: its `do`, else `toggle:<breaker>` for a station breaker it shows, else its `ref` (fly to that unit). See the diagram library (`pgl_diagrams`, `reference/diagrams.md`) |
| `steps` | one per → (Next) before the slide changes; ← undoes one; a `steps` block shows them |
| `on.enter` | when the slide opens (after the camera moved) |
| `on.pick` | `{ "P1:igbt": action }`: when the viewer clicks that equipment or sub-device in the model area |

## Example slide

```json
{
  "title": "Inside the PCS",
  "focus": "P1",
  "parts": "exploded",
  "bullets": [
    "DC comes in through the [DC switch](P1:dc-switch)",
    "The [IGBT bridge](P1:igbt) makes AC when [discharging](discharge)",
    "The [LCL filter](P1:lcl-filter) smooths the sine wave"
  ],
  "blocks": [
    {
      "type": "buttons",
      "title": "View",
      "items": [
        {
          "label": "Whole",
          "do": "whole:P1"
        },
        {
          "label": "Inside",
          "do": "inside:P1"
        },
        {
          "label": "Exploded",
          "do": "explode:P1"
        }
      ]
    },
    {
      "type": "buttons",
      "title": "Mode",
      "items": [
        {
          "label": "Charge",
          "do": "charge"
        },
        {
          "label": "Discharge",
          "do": "discharge"
        }
      ]
    },
    {
      "type": "value",
      "key": "P",
      "at": "stage"
    },
    {
      "type": "caption"
    },
    {
      "type": "steps",
      "title": "Follow the power"
    }
  ],
  "steps": [
    {
      "label": "DC switch",
      "do": {
        "focus": "P1:dc-switch",
        "say": "The DC switch and fuses connect the battery."
      }
    },
    {
      "label": "IGBT bridge",
      "do": [
        {
          "focus": "P1:igbt"
        },
        {
          "say": "The IGBTs switch thousands of times a second."
        }
      ]
    },
    {
      "label": "Back to the whole PCS",
      "do": "reset"
    }
  ],
  "on": {
    "pick": {
      "P1:igbt": "say:You clicked the IGBT bridge."
    }
  }
}
```
