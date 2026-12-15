# Diagram library

The third library of power-grid-library (next to the equipment library and the page component library). A lecture explains with these diagrams; the AI agent picks a kind, fills in numbers, labels and formulas, and binds elements to actions of the lecture. It never draws SVG or writes scripts: the self-check fails a diagram that is not in this library or has unknown fields (F1), one whose formulas, ranges or references do not work (F2), warns when it is hard to read (F3), and draws and moves every diagram in a browser (R3). Generated from `src/diagrams/`.

## Where a diagram stands

| Where | How |
|---|---|
| lecture, beside the model | a block { "type": "diagram", "id": "pq", "diagram": { "kind": … } } in the slide's "blocks" (text panel) |
| lecture, a diagram slide | a slide with "kind": "diagram": its diagram blocks (and blocks with "at": "stage") fill a board on the left, the live 3D model is a window at the top right, the text below it ("at": "panel" keeps a diagram in the text) |
| lecture, over the model | a diagram block with "at": "stage" on another slide kind (a card at the bottom right) |
| a page without 3D | pgl_diagram_page / power-grid diagram-page: sections with text and one diagram each |

## Formulas

Numbers, or expressions of `t` (value on the horizontal axis), `x` (slider value) and, in a chart, `s` (its series: `s.price[x]`). Operators `+ - * / % **`, comparisons, `&& || !`, `a ? b : c`, lists `[a, b][i]`, `'text'`. Constants `PI`, `E`, `SQRT2`, `SQRT3`, `Infinity`, `true`, `false`. Functions `sqrt`, `cbrt`, `exp`, `log`, `ln`, `log10`, `log2`, `pow`, `min`, `max`, `abs`, `sign`, `round`, `floor`, `ceil`, `trunc`, `sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `atan2`, `sinh`, `cosh`, `tanh`, `hypot`, `clamp`, `rad`, `deg`, `sind`, `cosd` (`sind`, `cosd` take degrees). Nothing else runs: a formula is data, not code.

## Fields every diagram has

| Field | Meaning |
|---|---|
| `kind` | Which diagram (pgl_diagrams lists them). |
| `id` | Name of the diagram, so actions can move its slider ("set:<id>=<value>") or highlight an element ("mark:<id>:<element>"). |
| `title` | Title above the diagram (one line, under 90 characters). |
| `note` | Small note under the diagram (source, simplification). |
| `h` | Height in px (default: fits the box). |
| `readouts` | Live numbers under the diagram. |
| `follow` | Lectures: the slider follows this live value of the station (P in MW, soc in %, frequency in Hz, load in % …). (P, Q, S, pf, soc, energy, frequency, target, losses, load, hour) |
| `drive` | Lectures: moving the slider sets the station: power (% of rated power) or soc (state of charge in %). The slider must run within 0…100. (power, soc) |

Readouts: `{ "l": "label", "f": "formula", "d": decimals, "u": "unit", "warn": "t>100" }` (t is the value), `"k"` for a value the diagram computes, `"live"` for a live value of the station.

Live values (`follow`, readouts `live`, trends): `P` power at the grid (MW), `Q` reactive power (Mvar), `S` apparent power (MVA), `pf` power factor, `soc` state of charge (%), `energy` stored energy (MWh), `frequency` grid frequency (Hz), `target` target from the ems (MW), `losses` all losses (kW), `load` load (% of rated power), `hour` simulated clock (h).

Colours: `lv`, `mv`, `hv`, `dc`, `data`, `dis`, `chg`, `bad`, `ok`, `mute`, `ink`, `acc` or `#rrggbb`. Voltage levels: `dc` orange, `lv` cyan (AC ≤ 1 kV), `mv` violet (1–52 kV), `hv` pink (> 52 kV), `data` green.

## Kinds

### `curve`: Curve (formula plot)

Lines y = f(t, x) over a horizontal axis t; the slider sets x and a marker follows it. For how one quantity depends on another: losses against load, fault current against impedance, voltage against state of charge, trip time against current (log axes), efficiency curves. Without "axis" the slider moves along the horizontal axis; with "axis" the slider changes the lines (a fault lasting x seconds, a time series).

| Field | Meaning |
|---|---|
| `x` | The slider (x in the formulas). Without "axis" it also is the horizontal axis. Fields: `label`, `unit`, `min`, `max`, `step`, `value`, `d`, `log`. |
| `axis` | Horizontal axis when it is not the slider (t in the formulas), e.g. time in seconds. Fields: `label`, `unit`, `min`, `max`, `log`. |
| `y` (required) | Vertical axis: { label, unit, min, max, log }. Fields: `label`, `unit`, `min`, `max`, `log`. |
| `lines` (required) | The lines, 1 to 6. Items: `id`, `f`, `label`, `color`, `dash`, `dot`, `at`, `do`. |
| `hmarks` | Horizontal reference lines (limits). Items: `v`, `label`, `color`. |
| `vmarks` | Vertical reference lines (rated value). Items: `v`, `label`, `color`. |
| `zones` | Shaded bands (a forbidden zone). Items: `y0`, `y1`, `label`, `color`. |
| `at` | With "axis": where the marker stands on the axis, as a formula of x. A number, or a formula of x (slider value) and t (horizontal value) such as "0.5*x**2+3" (functions: sqrt, exp, log, log10, min, max, abs, sin, cos, sind, cosd, round, clamp …; no other code). |

```json
{"kind":"curve","id":"loss","title":"Transformer losses against load","x":{"label":"Load","unit":"% of rating","min":0,"max":130,"step":1,"value":60,"d":0},"y":{"label":"Losses","unit":"kW","min":0},"lines":[{"id":"total","f":"8.8+82.9*(t/100)**2","label":"total losses","color":"dc"},{"id":"iron","f":"8.8","label":"iron losses","color":"mute","dash":true,"dot":false}],"vmarks":[{"v":100,"label":"rated load"}],"readouts":[{"l":"Losses at this load","f":"8.8+82.9*(x/100)**2","d":1,"u":"kW"},{"l":"Efficiency","f":"100*125*x/(125*x+8.8+82.9*(x/100)**2)","d":2,"u":"%"}]}
```

### `bars`: Bars

Horizontal bars whose lengths are formulas of the slider x: compare a few quantities (surge voltage against insulation strength, energy that can be given and taken at a state of charge). With "stack": true the bars follow each other like a time budget (relay + breaker + arc = fault clearing time) with a total and limits.

| Field | Meaning |
|---|---|
| `x` | The slider (x in the formulas). Optional. Fields: `label`, `unit`, `min`, `max`, `step`, `value`, `d`, `log`. |
| `unit` | Unit after each value. |
| `d` | Decimals of the values. |
| `max` | Fixed end of the scale (default: the largest value over the slider range). |
| `stack` | A time budget: each bar starts where the one before ended, with a total. |
| `items` (required) | The bars, 1 to 12. Items: `id`, `label`, `f`, `color`, `hi`, `do`. |
| `limits` | Vertical limit lines. Items: `v`, `label`, `color`. |

```json
{"kind":"bars","title":"Fault clearing time budget","stack":true,"unit":"ms","x":{"label":"Relay operating time","unit":"ms","min":10,"max":120,"step":1,"value":30,"d":0},"items":[{"label":"Relay","f":"x","color":"data","hi":"1"},{"label":"Breaker opens","f":"40","color":"mv"},{"label":"Arc out","f":"10","color":"dc"}],"limits":[{"v":150,"label":"critical clearing time 150 ms"}],"readouts":[{"l":"Total","f":"x+50","d":0,"u":"ms","warn":"t>150"}]}
```

### `pq`: P-Q capability circle

The active and reactive power a converter (or the whole station) can give: a circle of radius S, cut at ±Pmax. The slider sets P and shows the reactive power left at that P. In a lecture S: "station" takes the converters' ratings, and "live": true puts the station's operating point on it (it moves when the mode or power changes). Readouts can show the values S, Pmax and Qleft (reactive power left at the slider's P) with "k". "mark:<id>:circle", ":area", ":p" (the slider's P) and ":now" (the live point) highlight its parts.

| Field | Meaning |
|---|---|
| `S` (required) | Rated apparent power (MVA), or "station" in a lecture. |
| `Pmax` | Active power limit (MW), default S; "station" in a lecture. |
| `unit` | Unit of S (default MVA). |
| `x` | The slider: active power P (−S … S). Fields: `label`, `unit`, `min`, `max`, `step`, `value`, `d`, `log`. |
| `live` | Lectures: show the station's live operating point (P, Q). |

```json
{"kind":"pq","title":"What the PCS can give: P and Q","S":2.75,"Pmax":2.5,"x":{"label":"Active power P","unit":"MW","min":-2.75,"max":2.75,"step":0.05,"value":2,"d":2},"readouts":[{"l":"Reactive power left","f":"sqrt(max(0,2.75**2-x**2))","d":2,"u":"Mvar"}]}
```

### `nadir`: Frequency dip after a power plant trips

The grid frequency after the loss of a power plant (swing equation with a governor), with and without storage that answers after the slider's delay. Shows the nadir, the load-shedding limit and what fast storage gains. Readouts can show nadirWith, nadirWithout, gain (mHz) and rocof (Hz/s) with "k".

| Field | Meaning |
|---|---|
| `x` (required) | The slider: how many seconds the storage needs to answer. Fields: `label`, `unit`, `min`, `max`, `step`, `value`, `d`, `log`. |
| `f0` | Nominal frequency (60 or 50 Hz, default 60). |
| `dP` | Lost generation in per unit of the system (0.08 = 8 %). |
| `H` | Inertia constant of the system in s (2–6). |
| `D` | Load damping in pu. |
| `R` | Governor droop (0.05 = 5 %). |
| `Tg` | Governor time constant in s. |
| `Pb` | Storage power in per unit of the system. |
| `ramp` | Seconds the storage needs to reach full power. |
| `tEnd` | End of the time axis in s. |
| `ufls` | Frequency of the first load shedding stage (Hz; 59.3 Hz in most of North America, NERC PRC-006). |

```json
{"kind":"nadir","title":"Frequency after a 8 % loss of generation","x":{"label":"Storage answers after","unit":"s","min":0.1,"max":4,"step":0.1,"value":0.5,"d":1},"readouts":[{"l":"Lowest frequency with storage","k":"nadirWith","d":3,"u":"Hz"},{"l":"Gain from the storage","k":"gain","d":0,"u":"mHz"}]}
```

### `wave`: Sampled wave

A 60 / 50 Hz wave with harmonics and an optional switching spike (grey), and the samples a recorder or a relay stores of it at the slider's sampling rate (blue). For sampling, aliasing, harmonics and fault recorders.

| Field | Meaning |
|---|---|
| `x` (required) | The slider: samples per second. Fields: `label`, `unit`, `min`, `max`, `step`, `value`, `d`, `log`. |
| `ms` | Time shown in ms (default 40). |
| `hz` | Fundamental frequency (default 60). |
| `harm` | Harmonics [[order, amplitude], …], e.g. [[5, 0.12], [7, 0.08]]. |
| `spike` | A switching transient [time in ms, amplitude]. |

```json
{"kind":"wave","title":"What the fault recorder stores","x":{"label":"Sampling rate","unit":"samples/s","min":200,"max":10000,"step":100,"value":1000,"d":0,"log":true},"harm":[[5,0.12],[7,0.08]],"readouts":[{"l":"Samples per cycle","f":"x/60","d":0}]}
```

### `phasor`: Phasor diagram

Voltages and currents as arrows (magnitude and angle as formulas of the slider x). An arrow can start at the tip of another ("from") to add them, like U_grid + jX·I = U_converter; arcs mark angles (φ, δ); "waves": true draws the time waves of the arrows next to it. For power factor, reactive power, how a converter sets P and Q with angle and voltage, voltage drop on a line.

| Field | Meaning |
|---|---|
| `x` | The slider (x in the formulas). Optional. Fields: `label`, `unit`, `min`, `max`, `step`, `value`, `d`, `log`. |
| `vectors` (required) | The arrows, 1 to 8, drawn in this order. Items: `id`, `label`, `mag`, `angle`, `from`, `color`, `dash`, `wave`, `do`. |
| `arcs` | Angle arcs between two arrows (ids), e.g. { "from": "U", "to": "I", "label": "φ" }. Items: `from`, `to`, `label`. |
| `waves` | Draw the time waves of the arrows beside the diagram (wide boxes). |
| `max` | Radius of the drawing in the arrows' unit (default: fits all slider values). |
| `re` | Label of the horizontal axis (default "Re"). |
| `im` | Label of the vertical axis (default "Im (+j)"). |
| `waveLabel` |  |

```json
{"kind":"phasor","id":"pf","title":"Voltage and current at a power factor","x":{"label":"Power factor angle φ","unit":"°","min":-60,"max":60,"step":1,"value":-25,"d":0},"vectors":[{"id":"U","label":"U","mag":1,"angle":0,"color":"mv"},{"id":"I","label":"I","mag":0.8,"angle":"x","color":"dc"}],"arcs":[{"from":"U","to":"I","label":"φ"}],"waves":true,"readouts":[{"l":"Power factor","f":"cosd(x)","d":3},{"l":"Q / S","f":"sind(x)","d":2}]}
```

### `chart`: Data chart

Numbers you have (not formulas): series over categories (hours of a day, months, equipment) or over numbers, drawn as line, area, column or step. For a daily price and charge / discharge schedule, a load profile, monthly energy, test results. "x": true adds a slider that walks along the points; readouts read the series there as s.<id>[x].

| Field | Meaning |
|---|---|
| `axis` | The horizontal axis: { label, unit, categories: ["00:00", …] } or { label, unit, values: [0, 1, …] }. Fields: `label`, `unit`, `categories`, `values`. |
| `y` | Vertical axis { label, unit, min, max }. One axis only: put quantities of another unit in a second chart. Fields: `label`, `unit`, `min`, `max`. |
| `series` (required) | The series, 1 to 6, each with one value per point. Items: `id`, `label`, `values`, `type`, `color`, `dash`, `do`. |
| `hmarks` |  Items: `v`, `label`, `color`. |
| `zones` |  Items: `y0`, `y1`, `label`, `color`. |
| `x` | true or { label, value }: a slider that walks along the points (x = the point's index). Fields: `label`, `value`. |

```json
{"kind":"chart","id":"day","title":"One day of time shift","axis":{"label":"Hour","categories":["0","3","6","9","12","15","18","21"]},"y":{"label":"Power","unit":"MW"},"series":[{"id":"p","label":"Storage power (+ discharge)","type":"column","values":[-8,-8,0,0,-4,0,10,10],"color":"lv"},{"id":"price","label":"Price (scaled)","type":"line","values":[3,2,4,6,5,7,10,8],"color":"dis"}],"x":{"label":"Hour","value":6},"readouts":[{"l":"Storage power","f":"s.p[x]","d":0,"u":"MW"}]}
```

### `trend`: Live trend

Lectures only: the live values of the running station over the last seconds, like a SCADA trend: press Discharge or start a frequency dip and the line moves. Values: P (Power at the grid, MW), Q (Reactive power, Mvar), S (Apparent power, MVA), pf (Power factor), soc (State of charge, %), energy (Stored energy, MWh), frequency (Grid frequency, Hz), target (Target from the EMS, MW), losses (All losses, kW), load (Load, % of rated power), hour (Simulated clock, h). Put values of one unit in one trend.

| Field | Meaning |
|---|---|
| `series` (required) | Live values to draw: ["P", "Q"] or [{ "key": "P", "label": "…", "color": "lv" }]. Items: `key`, `label`, `color`, `d`. |
| `span` | Seconds shown (10–600, default 60). |
| `y` | Vertical axis { label, unit, min, max } (default: fits the values). Fields: `label`, `unit`, `min`, `max`. |
| `hmarks` |  Items: `v`, `label`, `color`. |

```json
{"kind":"trend","title":"Power at the grid, live","series":["P","target"],"span":60}
```

### `single-line`: Single-line diagram

The electrical connections with standard symbols (grid, generator, transformer, breaker, disconnector, switch, battery, converter, svg, load, grounding, reactor, resistor, ct, meter, relay, box, bus), wires coloured by voltage level, breakers that open and close, the parts that lose voltage greyed out, and moving dashes where power flows. In a lecture "from": "station" draws the lecture's own station (grid at the top, batteries at the bottom); a click on a unit flies the 3D model to it, a click on a breaker opens it in the model, and the model's state (open breakers, charge / discharge) shows in the diagram. Or give "nodes" and "links" for any scheme (a double busbar, a ring main, a protection zone): the layout is automatic (a tree from the first node), "at": [column, row] places a node by hand.

| Field | Meaning |
|---|---|
| `from` | Lectures: draw the station of the lecture (no nodes or links needed). (station) |
| `max` | With from: "station": like branches shown per busbar before "+N more" (default 2). |
| `data` | With from: "station": add the EMS and protection with their data links. |
| `nodes` | The units. Items: `id`, `symbol`, `label`, `sub`, `level`, `level2`, `state`, `breaker`, `ref`, `source`, `at`, `do`. |
| `links` | The connections between nodes. Items: `id`, `from`, `to`, `level`, `breaker`, `state`, `label`, `do`. |
| `direction` | down (default): grid at the top; right: from left to right. (down, right) |
| `labels` | false: no labels. |
| `flow` | Pages: which way power flows (lectures follow the live station). (idle, charge, discharge) |

```json
{"kind":"single-line","id":"sld","title":"A feeder with its breaker","nodes":[{"id":"G","symbol":"grid","label":"Grid","sub":"138 kV","level":"hv"},{"id":"T","symbol":"transformer","label":"Main transformer","sub":"138/34.5 kV","level":"hv","level2":"mv"},{"id":"BUS","symbol":"bus","label":"34.5 kV busbar","level":"mv"},{"id":"TX","symbol":"transformer","label":"T1","sub":"34.5/0.69 kV","level":"mv","level2":"lv"},{"id":"PCS","symbol":"converter","label":"PCS","level":"dc","level2":"lv"},{"id":"BAT","symbol":"battery","label":"Battery","level":"dc"}],"links":[{"from":"G","to":"T","level":"hv"},{"from":"T","to":"BUS","level":"mv","breaker":true},{"id":"f1","from":"BUS","to":"TX","level":"mv","breaker":true},{"from":"TX","to":"PCS","level":"lv"},{"from":"PCS","to":"BAT","level":"dc"}],"flow":"discharge"}
```

### `block`: Block diagram

Boxes and arrows laid out automatically from left to right (or top to bottom): control loops (EMS → PCS → battery, with the measurement fed back), protection chains (CT → relay → breaker trip), data flows (SCADA, dispatch), process steps and decisions. Arrows back to an earlier box are drawn as feedback loops under the boxes. Step through it with click steps that "mark" one box after the other.

| Field | Meaning |
|---|---|
| `nodes` (required) | The boxes, 1 to 16. Items: `id`, `label`, `sub`, `shape`, `color`, `ref`, `at`, `do`. |
| `links` | The arrows. Items: `id`, `from`, `to`, `label`, `color`, `level`, `dash`, `do`. |
| `direction` | right (default) or down. (right, down) |

```json
{"kind":"block","id":"loop","title":"How the EMS follows the grid operator","nodes":[{"id":"tso","label":"Grid operator","sub":"set-point","shape":"round"},{"id":"ems","label":"EMS","color":"data"},{"id":"pcs","label":"PCS","sub":"power control","color":"lv"},{"id":"bat","label":"Battery","color":"dc"},{"id":"meter","label":"Meter","sub":"at the grid point","shape":"circle"}],"links":[{"from":"tso","to":"ems","label":"P target"},{"from":"ems","to":"pcs","label":"P, Q set-points"},{"from":"pcs","to":"bat","label":"DC current"},{"from":"bat","to":"meter","label":"power"},{"from":"meter","to":"ems","label":"measured P","dash":true}]}
```

## Diagrams and the lecture (dispatching engine)

| Shorthand | Does |
|---|---|
| `set:<id>=<value>` | move the slider of diagram <id> (step field: { "set": { "<id>": value } }) |
| `mark:<id>:<element>` | highlight an element (node, link, line, bar, arrow, series) of diagram <id> and dim the rest; "mark:<id>" clears (step field: { "mark": "<id>:<element>" }) |
| `click on a part` | a node or link with "do" runs it; in a lecture a part with "breaker": "SWG.f1" toggles that breaker and a part with "ref": "P1" flies to that unit |

- A click on an element with `do` runs that action (lines, bars, arrows, series, nodes, links). In a lecture a node with `ref` focuses that unit in the 3D model, and lights up when the model selects it; a breaker bound to the station (`"breaker": "SWG.f1"`, or every breaker of `from: "station"`) opens and closes it in the model.
- `follow` makes the slider follow a live value; `drive` makes the slider set the station's power or state of charge; `pq` with `live: true`, `trend` and `single-line` diagrams follow the running station by themselves.
- A diagram's name for `set` and `mark` is the block's `id` (or the diagram's own `id`).
