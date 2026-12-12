/** Where actions write their explanations ("say"). */
import { defineComponent } from '../registry.js';
import { linksOf } from '../actions.js';

export const captionUnit = defineComponent({
  type: 'caption',
  name: 'Caption',
  category: 'text',
  description: 'An explanation line that actions fill in: { "say": "…" } writes here (the first caption of the slide; another one by "box": "<id>"). Empty and invisible until something is said. Without a caption block, say writes into a caption under the slide text.',
  fields: {
    text: { type: 'string', description: 'Text shown before any action speaks (optional); links allowed.' },
  },
  example: { type: 'caption', id: 'say', at: 'stage' },
  triggers: (b) => linksOf(b.text).map((l) => ({ kind: 'link', where: 'caption', label: l.text, action: l.act })),
  render(b, ctx) {
    return `<div class="pgl-ucap" aria-live="polite">${b.text ? ctx.rich(b.text) : ''}</div>`;
  },
  css: `.pgl-ucap{border-left:4px solid #ffd34d;background:var(--panel2);border-radius:0 10px 10px 0;padding:9px 13px;font-size:clamp(15px,1.15vw,18px);line-height:1.4;animation:pgl-in .3s ease}
.pgl-ucap:empty{display:none}
@keyframes pgl-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}`,
});
