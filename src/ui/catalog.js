/**
 * Machine-readable catalogue of the page component library, for AI agents and
 * the docs (skills/power-grid-library/reference/components.md).
 */
import { listComponents, getComponent, LAYOUTS, COMMON_FIELDS } from './registry.js';
import { STEP_FIELDS } from './actions.js';

const fieldInfo = (f) => {
  const o = { description: f.description || '' };
  if (f.type) o.type = f.type;
  if (f.enum) o.enum = f.enum;
  return o;
};

/** Shorthand actions for links and buttons: [form, what it does]. */
export const SHORTHANDS = Object.freeze([
  ['P1:igbt  ·  pcs  ·  T1  ·  focus:<ref>', 'fly to equipment or a sub-device and select it (a sub-device shows the inside)'],
  ['explode:P1  ·  inside:P1  ·  whole:P1', 'draw the unit exploded, see-through with its sub-devices, or whole (alone: the focused unit)'],
  ['highlight:<ref>  ·  pulse:<ref>  ·  card:<ref>', 'mark a unit or sub-device without moving the camera (pulse: the box blinks); card: show its live values'],
  ['charge  ·  discharge  ·  idle  ·  mode:charge', 'operating mode'],
  ['power:50  ·  soc:20  ·  speed:600  ·  strategy:frequency', 'power in % of rated, state of charge in %, simulated seconds per second, EMS strategy'],
  ['open:SWG.f1  ·  close:SWG.f1  ·  toggle:SWG.f1', 'breakers'],
  ['event:earth-fault  ·  event:frequency-drop', 'start an event now'],
  ['angle:top  ·  angle:front  ·  angle:side  ·  angle:back  ·  angle:iso', 'camera angle on the focus'],
  ['labels:off  ·  flow:on  ·  data:on  ·  rotate:on', 'labels, power-flow dots, EMS data links, slow rotation'],
  ['say:<text>  ·  show:<id>  ·  hide:<id>', 'write into the caption; show or hide a block'],
  ['set:<diagram>=<value>  ·  mark:<diagram>:<part>  ·  mark:<diagram>', 'move the slider of a diagram on the slide; highlight one part of it (a node, line, bar, vector, series); clear the mark'],
  ['wait:2  ·  reset  ·  go:5  ·  next  ·  prev  ·  do:<name>', 'pause a sequence; back to the slide as it opened; another slide; run a named action'],
  ['a;b;c', 'several steps at once, e.g. "explode:P1;mode:charge"'],
]);

/**
 * @param {string} [type] one component type for full detail
 * @returns {object} { layouts, components, actions } or one component
 */
export function componentCatalog(type) {
  const one = (c) => ({
    type: c.type,
    name: c.name,
    category: c.category,
    placement: c.placement === 'block' ? 'block (in the slide field "blocks")' : 'fixed (made by every slide from its fields)',
    description: c.description,
    ...(c.slideFields.length ? { slideFields: c.slideFields } : {}),
    ...(c.placement === 'block' ? { fields: Object.fromEntries(Object.entries(c.fields).map(([k, f]) => [k, fieldInfo(f)])), required: c.required } : {}),
    example: c.example,
  });
  if (type) {
    const c = getComponent(type);
    if (!c) throw new Error(`Unknown component "${type}". Components: ${listComponents().map((x) => x.type).join(', ')}.`);
    return one(c);
  }
  return {
    layouts: Object.entries(LAYOUTS).map(([kind, l]) => ({ kind, ...l })),
    components: listComponents().map(one),
    commonFields: Object.fromEntries(Object.entries(COMMON_FIELDS).map(([k, f]) => [k, fieldInfo(f)])),
    links: 'In bullets, body, text, list and caption text: [words](action), e.g. "The [IGBT bridge](P1:igbt) switches when [discharging](discharge)."',
    actions: { shorthands: SHORTHANDS.map(([form, does]) => ({ form, does })), stepFields: Object.fromEntries(Object.entries(STEP_FIELDS).map(([k, f]) => [k, fieldInfo(f)])) },
    slideFields: { blocks: 'list of placeable components', actions: '{ name: action } for this slide (deck "actions" for every slide)', steps: 'click steps [{ "label", "do" }]: → runs the next one before the slide changes', on: '{ "enter": action, "pick": { "<ref>": action } }' },
  };
}

/** The catalogue as Markdown (reference/components.md). */
export function componentsMarkdown() {
  const L = [];
  L.push('# Page component library', '');
  L.push('The second library of power-grid-library (the first is the equipment library). A lecture page is assembled from these stable units; the AI agent picks units, fills in the text and binds words, buttons and steps to actions on the 3D model. It never writes HTML or scripts: the self-check fails a page with units or fields that are not in this library (U1) or bindings that point at nothing (U2), and clicks every link, button and step in a browser (R2). Generated from `src/ui/`.', '');
  L.push('## Layouts (slide field `kind`)', '', '| kind | Model area and text panel |', '|---|---|');
  for (const [k, l] of Object.entries(LAYOUTS)) L.push(`| \`${k}\` | ${l.description} |`);
  L.push('', '## Components', '');
  for (const c of listComponents()) {
    L.push(`### \`${c.type}\`: ${c.name}${c.placement === 'fixed' ? ' (every slide)' : ''}`, '', c.description, '');
    if (c.slideFields.length) L.push(`Slide fields: ${c.slideFields.map((f) => `\`${f}\``).join(', ')}.`, '');
    if (c.placement === 'block') {
      L.push('| Field | Meaning |', '|---|---|');
      for (const [k, f] of Object.entries(c.fields)) L.push(`| \`${k}\`${c.required.includes(k) ? ' (required)' : ''} | ${(f.description || '').replace(/\|/g, '\\|')}${f.enum ? ` (${f.enum.join(', ')})` : ''} |`);
      L.push('');
    }
    L.push('```json', JSON.stringify(c.example), '```', '');
  }
  L.push('## Links', '', 'In `bullets`, `body` and the text of `text`, `list` and `caption` blocks, `[words](action)` turns the words into a link: a click runs the action, and when the viewer clicks the same equipment or sub-device in the model area, the words light up (yellow, like the selection box).', '');
  L.push('## Actions', '', 'An action is a shorthand string, a step object, a list of them (run in order, `wait` pauses), or the name of an action in the slide\'s `actions` (or the deck\'s `actions`).', '', '| Shorthand | Does |', '|---|---|');
  for (const [form, does] of SHORTHANDS) L.push(`| \`${form.replace(/\s+·\s+/g, '` · `')}\` | ${does} |`);
  L.push('', 'Step objects use the same fields (several fields in one step apply together):', '', '| Field | Does |', '|---|---|');
  for (const [k, f] of Object.entries(STEP_FIELDS)) L.push(`| \`${k}\` | ${(f.description || '').replace(/\|/g, '\\|')} |`);
  L.push('', '## Triggers', '', '| Slide field | Runs |', '|---|---|',
    '| `[words](action)` in text | when the words are clicked (or Enter on them) |',
    '| `blocks` → `buttons` | when a button is pressed |',
    '| `blocks` → `diagram` | when a part of the diagram is clicked: its `do`, else `toggle:<breaker>` for a station breaker it shows, else its `ref` (fly to that unit). See the diagram library (`pgl_diagrams`, `reference/diagrams.md`) |',
    '| `steps` | one per → (Next) before the slide changes; ← undoes one; a `steps` block shows them |',
    '| `on.enter` | when the slide opens (after the camera moved) |',
    '| `on.pick` | `{ "P1:igbt": action }`: when the viewer clicks that equipment or sub-device in the model area |', '');
  L.push('## Example slide', '', '```json', JSON.stringify(EXAMPLE_SLIDE, null, 2), '```', '');
  return L.join('\n');
}

/** A slide that uses most components (docs, tests). */
export const EXAMPLE_SLIDE = Object.freeze({
  title: 'Inside the PCS',
  focus: 'P1',
  parts: 'exploded',
  bullets: ['DC comes in through the [DC switch](P1:dc-switch)', 'The [IGBT bridge](P1:igbt) makes AC when [discharging](discharge)', 'The [LCL filter](P1:lcl-filter) smooths the sine wave'],
  blocks: [
    { type: 'buttons', title: 'View', items: [{ label: 'Whole', do: 'whole:P1' }, { label: 'Inside', do: 'inside:P1' }, { label: 'Exploded', do: 'explode:P1' }] },
    { type: 'buttons', title: 'Mode', items: [{ label: 'Charge', do: 'charge' }, { label: 'Discharge', do: 'discharge' }] },
    { type: 'value', key: 'P', at: 'stage' },
    { type: 'caption' },
    { type: 'steps', title: 'Follow the power' },
  ],
  steps: [
    { label: 'DC switch', do: { focus: 'P1:dc-switch', say: 'The DC switch and fuses connect the battery.' } },
    { label: 'IGBT bridge', do: [{ focus: 'P1:igbt' }, { say: 'The IGBTs switch thousands of times a second.' }] },
    { label: 'Back to the whole PCS', do: 'reset' },
  ],
  on: { pick: { 'P1:igbt': 'say:You clicked the IGBT bridge.' } },
});
