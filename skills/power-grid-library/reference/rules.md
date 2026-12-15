# Station rules

The self-check (`pgl_self_check`, `power-grid self-check`, and automatically after every lecture is built) tests these rules and prints pass / fail for each, like a test suite. Generated from `src/core/rules.js`.

After the self-check an agent must **stop, show the report to the user and ask for permission** before any next step.

### Library: every piece of equipment comes from the library

| Rule | What is checked | Why |
|---|---|---|
| L1 | Every equipment type is a type from the library | Only registered types (see the catalog) may be placed. A type the library does not know has no 3D model, no ports and no electrical model. |
| L2 | Every equipment id is unique | Connections and slides find equipment by id. |
| L3 | Parameters are known to the type and inside their limits *(warning)* | Unknown parameters are ignored and values outside the limits are clipped, so the model may differ from what was asked. |
| L4 | The station holds only library data: no unknown fields, no hand-made objects | A layout has only the fields of the station format (format, name, description, vars, defaults, templates, equipment, connections, control, site, generator). Geometry is never written by hand: it comes from the equipment type. |

### Connection rules

| Rule | What is checked | Why |
|---|---|---|
| C1 | Both ends of every connection exist (equipment id and port) | A connection goes from one port of one piece of equipment to a port of another piece. |
| C2 | Port kinds match: DC to DC, AC to AC, data to data | DC and AC are joined only through a PCS (inverter); data ports only connect to data ports. |
| C3 | Voltages match: AC within 10 % (warning above 3 %), DC voltage windows overlap | Different AC voltages need a transformer between them. A battery and its PCS need overlapping DC voltage windows. |
| C4 | The connection type fits: cable or busbar for DC and AC, overhead line for AC only, data link for data | Connection types: cable, busbar, overhead, data. |
| C5 | One cable per power port; several cables meet at a busbar, combiner or switchgear | A power port takes one connection. Use a DC combiner, switchgear or a busbar to join several cables. |
| C6 | No dangling ports: every required power port is connected | Ports marked optional (spare panels, auxiliary outputs) may stay free. |
| C7 | Cables are big enough for the current behind them *(warning)* | Missing conductor sizes are chosen automatically; a size given by hand must carry the rated current. |

### Power path: battery → PCS → transformer → switchgear → grid

| Rule | What is checked | Why |
|---|---|---|
| P1 | One grid connection, and every power device is connected to it (no islands) | Equipment that cannot reach the grid carries no power. |
| P2 | Every battery is connected to a PCS, and every PCS has a battery | A PCS without a battery (except a STATCOM) cannot store energy; a battery without a PCS cannot reach the AC side. |
| P3 | Order on every power path: battery → (DC combiner) → PCS → transformer → switchgear → … → grid, DC only before the PCS | Each battery has exactly one PCS on its way to the grid. Everything before the PCS is DC, everything after it is AC. |
| P4 | Voltage changes only inside a transformer, and rises toward the grid | A bus or a cable never changes the voltage. On the way from the PCS to the grid the voltage goes up (for example 0.69 kV → 34.5 kV → 138 kV). |
| P5 | A circuit breaker between every PCS (and STATCOM) and the grid | Every converter can be switched off and protected: a switchgear panel or a switchyard bay breaker is on its way to the grid. |
| P6 | Transformers are not overloaded by the PCS below them *(warning)* | The rated power of the PCS fed through a transformer should not exceed its MVA rating. |
| P7 | No closed loops (a loop needs a normally-open point) *(warning)* | Storage stations are radial networks. |

### Control and grounding

| Rule | What is checked | Why |
|---|---|---|
| G1 | One EMS with a data link to every PCS *(warning)* | The EMS sends the set-points; a PCS without a link only follows the station set-point. |
| G2 | The MV network is grounded (a neutral reactor at the main transformer, or a grounding transformer) | The MV collection system needs a grounded neutral; the PCS cannot provide one. US practice: a grounded wye-wye main transformer with a buried delta tertiary (YNyn0d1) and a neutral grounding reactor at its MV star point (X0), sized to keep the system effectively grounded. When every MV winding is delta (for example a YNd1 main transformer and Dyn1 unit transformers), a grounding (zig-zag) transformer with a neutral resistor gives the system a neutral. |

### Simulation, slides and rendering

| Rule | What is checked |
|---|---|
| L5 | The lecture HTML holds only the library runtime and the lecture data: no other scripts, no hand-made 3D, no extra elements |
| S1 | The station runs: discharging at rated power delivers 80–102 % of the target to the grid, no alarms |
| D1 | Every slide points at equipment, sub-devices, breakers and events that exist |
| D2 | Slides are readable: a title, at most 6 bullets, titles under 80 and bullets under 160 characters *(warning)* |
| R1 | In headless Chromium every slide opens without page errors, the 3D model is drawn, and the title and bullets fit at 1280 × 720; screenshots are saved in `<lecture>.check/` (skipped when no browser is installed) |

### Page components and their links to the model

| Rule | What is checked |
|---|---|
| U1 | Every block of a slide is a component of the page component library (`reference/components.md`): known type, known fields, required fields, unique ids |
| U2 | Every text link `[words](action)`, button, click step, `on.enter` and `on.pick` trigger resolves to known actions that point at equipment, sub-devices, breakers, blocks and slides that exist; no action runs itself |
| R2 | In headless Chromium every link and button is clicked, every click step run with →, every model-click trigger fired: no page errors, and each one changes what the page shows *(warning when one changes nothing)* |

### Diagrams

Lectures with diagram blocks, and diagram pages (`pgl_diagram_page`), also run these rules. The diagram library is in `skills/power-grid-diagrams/reference/diagrams.md`.

| Rule | What is checked |
|---|---|
| F1 | Every diagram is a kind of the diagram library with known fields, and its formulas use only the formula language |
| F2 | Every diagram works: slider ranges, formulas give numbers over the whole slider, units, breakers and readouts exist, it draws at 360 and 900 px without NaN |
| F3 | Diagrams are readable: a title, short labels, text that is not shrunk too small (warnings only) |
| F4 | A diagram page has its data, one figure per diagram, only the engine and the data as scripts, and links that move sliders or mark parts of diagrams that exist |
| R3 | In a browser every diagram is drawn, shows no NaN and follows its slider (lectures and diagram pages) |
