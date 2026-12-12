# Diagram rules

The self-check runs these rules on every lecture with diagrams and on every diagram page, like a test suite (pass / fail per rule). Generated from `src/agent/selfcheck.js`. After the check an agent must **stop, show the report to the user and ask for permission** before any next step.

| Rule | What is checked |
|---|---|
| F1 | Every diagram is a kind of the diagram library with known fields, and its formulas use only the formula language |
| F2 | Every diagram works: slider ranges, formulas give numbers over the whole slider, units, breakers and readouts exist, it draws at 360 and 900 px without NaN |
| F3 | Diagrams are readable: a title, short labels, text that is not shrunk too small (warnings only) |
| F4 | A diagram page has its data, one figure per diagram, only the engine and the data as scripts, and links that move sliders or mark parts of diagrams that exist |
| R3 | In a browser every diagram is drawn, shows no NaN and follows its slider (lectures and diagram pages) |

A lecture with diagrams also runs the station rules, the page component rules U1/U2 and the browser checks R1/R2 (`../../power-grid-library/reference/rules.md`).
