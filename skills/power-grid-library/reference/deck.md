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
| `focus` | `overview`, equipment id, type id | camera target; equipment is highlighted |
| `view` | `{ "position": [x,y,z], "target": [x,y,z] }` | exact camera in metres |
| `mode` | `charge`, `idle`, `discharge` | operating mode on this slide |
| `strategy` | `manual`, `time-shift`, `frequency` | EMS strategy (default manual) |
| `powerPct` | 0–100 | power in % of rated (default 80) |
| `speed` | number | simulated seconds per second (default 60; 900 shows a day pass) |
| `openBreakers` | `["SWG.f1"]` | breakers open on this slide; closed again on the next |
| `event` | `frequency-drop` | grid frequency dip 1.5 s after the slide opens |
| `live` | `auto`, `station`, `equipment`, `none`, or keys `P Q pf soc energy losses frequency clock target` | live value card |
| `labels`, `flow`, `data`, `autoRotate` | true/false | labels, power-flow dots, EMS data links, slow rotation |
| `lod` | `auto`, `high`, `medium`, `low` | level of detail |

Breakers: switchgear panels are `f1…fN` (storage feeders; the last one feeds the SVG when there is one), `aux` and `line`; MV power stations have `mvOut` and `mvIn`; DC combiners have `in1…inN`. `pgl_catalog` lists them for each type.
