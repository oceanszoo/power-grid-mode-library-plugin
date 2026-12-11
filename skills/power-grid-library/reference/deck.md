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

Breakers: switchgear panels are `f1…fN` (storage feeders; the last one feeds the SVG when there is one), `aux` and `line`; MV power stations have `mvOut` and `mvIn`; DC combiners have `in1…inN`. `pgl_catalog` lists them for each type.

Sub-devices: `pgl_catalog` (or `reference/catalog.md`) lists them for each type, with a description and a rating plate (`specs`). A sub-device slide with `live: "part"` shows the live values, then the rating plate, and names the pieces inside the highlighted sub-device with small yellow callouts (they follow `labels`; `labels: false` hides them). On every slide the viewer can click a sub-device for its card, and the card of a clicked equipment has Whole / Inside / Exploded buttons.
