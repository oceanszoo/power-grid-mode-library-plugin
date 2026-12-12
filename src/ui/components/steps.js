/** The click steps of a slide as a numbered list. */
import { defineComponent, html } from '../registry.js';

export const stepList = defineComponent({
  type: 'steps',
  name: 'Step list',
  category: 'control',
  description: 'Shows the slide\'s click steps ("steps") as a numbered list: the step that ran last is marked, the next one is what → (Next) does. A click on an item jumps to that step. Give each step a "label".',
  fields: {
    title: { type: 'string', description: 'Small heading above the list.' },
  },
  example: { type: 'steps', title: 'Follow the power' },
  check: (b, s) => (!Array.isArray(s.steps) || !s.steps.length ? ['the slide has no "steps" to show'] : []),
  render(b, ctx) {
    return `${b.title ? `<h5>${html.esc(b.title)}</h5>` : ''}<ol class="pgl-usteps">${ctx.steps.map((x, k) => `<li data-pgl-step="${k}" role="button" tabindex="0" class="${k < ctx.stepAt ? 'is-done' : ''}${k === ctx.stepAt - 1 ? ' is-now' : ''}">${html.esc(x.label)}</li>`).join('')}</ol>`;
  },
  css: `.pgl-usteps{list-style:none;counter-reset:s;margin:4px 0 0;padding:0;display:grid;gap:4px}
.pgl-usteps li{counter-increment:s;cursor:pointer;display:flex;gap:10px;align-items:center;padding:6px 10px;border-radius:9px;border:1px solid var(--line);font-size:15px;color:var(--mute)}
.pgl-usteps li::before{content:counter(s);display:grid;place-items:center;flex:none;width:22px;height:22px;border-radius:50%;border:1px solid currentColor;font:600 12px/1 Barlow,sans-serif}
.pgl-usteps li.is-done{color:var(--ink)}
.pgl-usteps li.is-now{border-color:#ffd34d;color:var(--ink);background:color-mix(in srgb,#ffd34d 12%,transparent)}
.pgl-usteps li:hover{border-color:var(--mute)}`,
});
