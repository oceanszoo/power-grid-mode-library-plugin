/**
 * Machine-readable catalogue of the diagram library, for AI agents and the
 * docs (skills/power-grid-diagrams/reference/diagrams.md).
 */
import { listDiagrams, getDiagram, COMMON_FIELDS, K } from './registry.js';
import './kinds/index.js';

const fieldInfo = (f) => {
  const o = { description: f.description || '' };
  if (f.type) o.type = f.type;
  if (f.enum) o.enum = f.enum;
  if (f.properties) o.fields = Object.fromEntries(Object.entries(f.properties).map(([k, v]) => [k, fieldInfo(v)]));
  if (f.items) o.items = fieldInfo(f.items);
  if (f.required?.length) o.required = f.required;
  return o;
};

/** Where a diagram can stand. */
export const PLACES = Object.freeze([
  ['lecture, beside the model', 'a block { "type": "diagram", "id": "pq", "diagram": { "kind": … } } in the slide\'s "blocks" (text panel)'],
  ['lecture, a diagram slide', 'a slide with "kind": "diagram": its diagram blocks (and blocks with "at": "stage") fill a board on the left, the live 3D model is a window at the top right, the text below it ("at": "panel" keeps a diagram in the text)'],
  ['lecture, over the model', 'a diagram block with "at": "stage" on another slide kind (a card at the bottom right)'],
  ['a page without 3D', 'pgl_diagram_page / power-grid diagram-page: sections with text and one diagram each'],
]);

/** Actions of the dispatching engine that work on diagrams. */
export const DIAGRAM_ACTIONS = Object.freeze([
  ['set:<id>=<value>', 'move the slider of diagram <id> (step field: { "set": { "<id>": value } })'],
  ['mark:<id>:<element>', 'highlight an element (node, link, line, bar, arrow, series) of diagram <id> and dim the rest; "mark:<id>" clears (step field: { "mark": "<id>:<element>" })'],
  ['click on a part', 'a node or link with "do" runs it; in a lecture a part with "breaker": "SWG.f1" toggles that breaker and a part with "ref": "P1" flies to that unit'],
]);

export function diagramCatalog(kind) {
  const one = (k) => ({
    kind: k.kind,
    name: k.name,
    category: k.category,
    description: k.description,
    fields: Object.fromEntries(Object.entries(k.fields).map(([f, v]) => [f, fieldInfo(v)])),
    required: k.required,
    lecture_only: k.kind === 'trend',
    example: k.example,
  });
  if (kind) {
    const k = getDiagram(kind);
    if (!k) throw new Error(`Unknown diagram kind "${kind}". Kinds: ${listDiagrams().map((x) => x.kind).join(', ')}.`);
    return one(k);
  }
  return {
    kinds: listDiagrams().map((k) => ({ kind: k.kind, name: k.name, category: k.category, description: k.description, required: k.required })),
    details: 'pgl_diagrams({ "kind": "<kind>" }) gives the fields and an example of one kind.',
    commonFields: Object.fromEntries(Object.entries(COMMON_FIELDS).map(([k, f]) => [k, fieldInfo(f)])),
    formulas: { names: ['t (horizontal value)', 'x (slider value)', 's (data series of a chart: s.<id>[x])', ...K.CONSTS], functions: K.FUNCS, operators: '+ - * / % ** < <= > >= == != && || ! a?b:c [list][i] \'text\'' },
    colors: K.COLORS,
    symbols: K.SYMBOLS,
    liveValues: Object.fromEntries(Object.entries(K.LIVE).map(([k, [l, u]]) => [k, `${l}${u ? ` (${u})` : ''}`])),
    places: PLACES.map(([where, how]) => ({ where, how })),
    actions: DIAGRAM_ACTIONS.map(([form, does]) => ({ form, does })),
  };
}

export function diagramsMarkdown() {
  const L = [];
  L.push('# Diagram library', '');
  L.push('The third library of power-grid-library (next to the equipment library and the page component library). A lecture explains with these diagrams; the AI agent picks a kind, fills in numbers, labels and formulas, and binds elements to actions of the lecture. It never draws SVG or writes scripts: the self-check fails a diagram that is not in this library or has unknown fields (F1), one whose formulas, ranges or references do not work (F2), warns when it is hard to read (F3), and draws and moves every diagram in a browser (R3). Generated from `src/diagrams/`.', '');
  L.push('## Where a diagram stands', '', '| Where | How |', '|---|---|');
  for (const [w, h] of PLACES) L.push(`| ${w} | ${h} |`);
  L.push('', '## Formulas', '', 'Numbers, or expressions of `t` (value on the horizontal axis), `x` (slider value) and, in a chart, `s` (its series: `s.price[x]`). Operators `+ - * / % **`, comparisons, `&& || !`, `a ? b : c`, lists `[a, b][i]`, `\'text\'`. Constants ' + K.CONSTS.map((c) => `\`${c}\``).join(', ') + '. Functions ' + K.FUNCS.map((c) => `\`${c}\``).join(', ') + ' (`sind`, `cosd` take degrees). Nothing else runs: a formula is data, not code.', '');
  L.push('## Fields every diagram has', '', '| Field | Meaning |', '|---|---|');
  for (const [k, f] of Object.entries(COMMON_FIELDS)) L.push(`| \`${k}\` | ${(f.description || '').replace(/\|/g, '\\|')}${f.enum && f.enum.length < 14 ? ` (${f.enum.join(', ')})` : ''} |`);
  L.push('', 'Readouts: `{ "l": "label", "f": "formula", "d": decimals, "u": "unit", "warn": "t>100" }` (t is the value), `"k"` for a value the diagram computes, `"live"` for a live value of the station.', '');
  L.push('Live values (`follow`, readouts `live`, trends): ' + Object.entries(K.LIVE).map(([k, [l, u]]) => `\`${k}\` ${l.toLowerCase()}${u ? ` (${u})` : ''}`).join(', ') + '.', '');
  L.push(`Colours: ${K.COLORS.map((c) => `\`${c}\``).join(', ')} or \`#rrggbb\`. Voltage levels: \`dc\` orange, \`lv\` cyan (AC ≤ 1 kV), \`mv\` violet (1–52 kV), \`hv\` pink (> 52 kV), \`data\` green.`, '');
  L.push('## Kinds', '');
  for (const k of listDiagrams()) {
    L.push(`### \`${k.kind}\`: ${k.name}`, '', k.description, '', '| Field | Meaning |', '|---|---|');
    for (const [f, v] of Object.entries(k.fields)) {
      if (COMMON_FIELDS[f]) continue;
      const sub = v.items?.properties ? ` Items: ${Object.keys(v.items.properties).map((x) => `\`${x}\``).join(', ')}.` : v.properties ? ` Fields: ${Object.keys(v.properties).map((x) => `\`${x}\``).join(', ')}.` : '';
      L.push(`| \`${f}\`${k.required.includes(f) ? ' (required)' : ''} | ${(v.description || '').replace(/\|/g, '\\|')}${v.enum ? ` (${v.enum.join(', ')})` : ''}${sub} |`);
    }
    L.push('', '```json', JSON.stringify(k.example), '```', '');
  }
  L.push('## Diagrams and the lecture (dispatching engine)', '', '| Shorthand | Does |', '|---|---|');
  for (const [f, d] of DIAGRAM_ACTIONS) L.push(`| \`${f}\` | ${d} |`);
  L.push('', '- A click on an element with `do` runs that action (lines, bars, arrows, series, nodes, links). In a lecture a node with `ref` focuses that unit in the 3D model, and lights up when the model selects it; a breaker bound to the station (`"breaker": "SWG.f1"`, or every breaker of `from: "station"`) opens and closes it in the model.',
    '- `follow` makes the slider follow a live value; `drive` makes the slider set the station\'s power or state of charge; `pq` with `live: true`, `trend` and `single-line` diagrams follow the running station by themselves.',
    '- A diagram\'s name for `set` and `mark` is the block\'s `id` (or the diagram\'s own `id`).', '');
  return L.join('\n');
}
