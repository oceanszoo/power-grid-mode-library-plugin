---
name: power-grid-library
description: Turn a plain-text description of a battery energy storage station (BESS) into a three.js 3D model and a one-file HTML lecture deck with live electrical values. Use when someone asks for a storage station model, a BESS lecture, slides about energy storage, or a 3D power station from text.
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
It answers with the file path, a station summary, design notes and a check result. Give the user the file and two or three lines about the station.

## Custom path (when the user wants their own slides, language or audience)

1. **Spec.** Read the numbers yourself (better than the rule-based parser). Only `powerMW` is required.

   | Field | Meaning | Default |
   |---|---|---|
   | `powerMW` | rated power at the grid | required |
   | `energyMWh` / `durationH` | energy, or hours at full power | 2 h |
   | `gridKV` | grid voltage | 35 kV ≤ 50 MW, 110 kV ≤ 200 MW, else 220 kV |
   | `mvKV` | collection voltage | 35 kV |
   | `architecture` | `pcs-string` (small), `mv-skid` (large), `dc-coupled`, `auto` | auto |
   | `svgMvar` | SVG / STATCOM size | 0 (none) |
   | `containers`, `containerMWh`, `pcsMW`, `chemistry` (LFP/NMC/NaIon), `frequencyHz` (50/60), `name` | | |

2. `pgl_design_storage_station(spec)` → `layout_id`, summary, notes, check.
3. `pgl_default_deck({ layout_id, title, author, lang })` → deck JSON with 16–18 slides.
4. **Edit the deck** (this is where you add value): rewrite `title`, `bullets` (2–6 short points), `body`, `notes` for the audience; translate and set `lang` (e.g. `"zh-CN"`); remove or reorder slides. Keep each slide's `focus`, `mode`, `openBreakers`, `event` and `live` unless you mean to change them. See `reference/deck.md`.
5. `pgl_export_html({ layout_id, deck, file })` → the html file. Check `issues` is empty.

## Rules

- Never invent equipment ids for `focus`: use `"overview"`, an id from the layout, or a type id (`"pcs"`, `"transformer"`, `"switchgear"`, `"battery-container"`, `"mv-skid"`, `"dc-combiner"`, `"grid"`, `"svg"`, `"ems"`, `"aux-transformer"`).
- Numbers on your slides must come from the tool results (summary, check.simulation), not from memory.
- If `check.ok` is false, read `issues`, fix the spec or layout, and check again before exporting.
- To edit a layout by hand: `pgl_get_layout` → change it → `pgl_check_layout({ layout })` (gives a new `layout_id`). Equipment types and ports: `pgl_catalog` or `reference/catalog.md`. Layout format: `pgl_schema({ name: "layout" })`.
- Electrical side only: batteries, BMS, DC combiners, PCS, transformers, switchgear, SVG, auxiliary supply, EMS, grid connection. No HVAC, fire protection or civil works.
- `mode: "cdn"` makes a small file that needs internet; the default inline file (≈0.9 MB) works everywhere. Prefer inline.

## Other outputs

- `pgl_export_html({ layout_id, format: "viewer" })`: one interactive 3D page instead of slides.
- `pgl_plan_svg({ layout_id })`: top-view site plan (SVG), good for a quick check without a browser.
