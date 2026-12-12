/** A row of buttons; each runs an action on the model. */
import { defineComponent, html } from '../registry.js';

export const buttonRow = defineComponent({
  type: 'buttons',
  name: 'Button row',
  category: 'control',
  description: 'A row of buttons; each runs an action (explode a unit, switch the mode, open a breaker, start an event, play a tour …). With toggle (default) the last pressed button stays marked, like a switch: use one row per choice (view, mode, power).',
  fields: {
    title: { type: 'string', description: 'Small heading above the buttons.' },
    items: {
      type: 'array',
      description: 'The buttons.',
      items: { type: 'object', properties: { label: { type: 'string' }, do: { description: 'The action: a name from "actions", a shorthand such as "explode:P1", or step objects.' }, title: { type: 'string', description: 'Tooltip.' } }, required: ['label', 'do'], additionalProperties: false },
    },
    toggle: { type: 'boolean', description: 'The last pressed button stays marked (default true).' },
  },
  required: ['items'],
  example: { type: 'buttons', title: 'View', items: [{ label: 'Whole', do: 'whole:P1' }, { label: 'Inside', do: 'inside:P1' }, { label: 'Exploded', do: 'explode:P1' }] },
  triggers: (b) => (b.items || []).map((x, k) => ({ kind: 'button', where: `button ${k + 1}`, label: x?.label, action: x?.do })),
  check: (b) => {
    const p = [];
    (b.items || []).forEach((x, k) => {
      if (!x || typeof x !== 'object' || Array.isArray(x)) { p.push(`button ${k + 1} must be { "label", "do" }`); return; }
      for (const f of Object.keys(x)) if (!['label', 'do', 'title'].includes(f)) p.push(`button ${k + 1}: unknown field "${f}"`);
      if (typeof x.label !== 'string' || !x.label.trim()) p.push(`button ${k + 1}: "label" is required (the text on the button)`);
      if (x.do == null || x.do === '') p.push(`button ${k + 1}${x.label ? ` "${x.label}"` : ''}: "do" is required (the action it runs)`);
    });
    if ((b.items || []).length > 8) p.push(`${b.items.length} buttons in one row (at most 8)`);
    return p;
  },
  render(b, ctx) {
    return `${b.title ? `<h5>${html.esc(b.title)}</h5>` : ''}<div class="pgl-ubtns" role="group"${b.title ? ` aria-label="${html.esc(b.title)}"` : ''} data-toggle="${b.toggle === false ? 'no' : 'yes'}">${(b.items || []).map((x) => `<button type="button" class="pgl-btn pgl-ubtn" data-pgl-do="${html.esc(ctx.ref(x.do))}" aria-pressed="false"${x.title ? ` title="${html.esc(x.title)}"` : ''}>${html.esc(x.label)}</button>`).join('')}</div>`;
  },
  css: `.pgl-ubtns{display:flex;flex-wrap:wrap;gap:6px}
.pgl-ubtn{min-height:36px;font-size:14px;padding:0 12px}
.pgl-ubtn.is-hit{box-shadow:0 0 0 2px #ffd34d}`,
});
