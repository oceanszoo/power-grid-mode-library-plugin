/** A text box: an optional heading and a paragraph with links. */
import { defineComponent, html } from '../registry.js';
import { linksOf } from '../actions.js';

export const textBox = defineComponent({
  type: 'text',
  name: 'Text box',
  category: 'text',
  description: 'A box with a small heading and a paragraph (a blank line starts a new paragraph). [words](action) in the text becomes a link that changes the model. At "stage" it is a card over the model area (a tip, a key fact). Actions can write into it ({ "say": "…", "box": "<id>" }), show or hide it. The slide field "body" is a text box without a heading.',
  slideFields: ['body'],
  fields: {
    title: { type: 'string', description: 'Small heading.' },
    text: { type: 'string', description: 'The text; links [words](action) allowed.' },
    tone: { type: 'string', enum: ['plain', 'note', 'key', 'warn'], description: 'plain (default), note (blue edge), key (yellow edge: a key fact), warn (red edge).' },
  },
  example: { type: 'text', id: 'why', title: 'Why?', text: 'The [LCL filter](P1:lcl-filter) smooths the switched voltage.', tone: 'note' },
  triggers: (b) => linksOf(b.text).map((l) => ({ kind: 'link', where: `text box${b.id ? ` "${b.id}"` : ''}`, label: l.text, action: l.act })),
  check: (b) => (!b.text && !b.title && !b.hidden && !b.id ? ['needs "text" or "title"'] : []),
  render(b, ctx) {
    const paras = String(b.text || '').split(/\n\s*\n/).filter((p) => p.trim());
    return `${b.title ? `<h5>${html.esc(b.title)}</h5>` : ''}<div class="pgl-utext-t">${paras.map((p) => `<p>${ctx.rich(p)}</p>`).join('')}</div>`;
  },
  css: `.pgl-u-text{border-radius:12px}
.pgl-u-text p{margin:0 0 .5em;font-size:clamp(15px,1.15vw,18px);line-height:1.45}
.pgl-u-text p:last-child{margin-bottom:0}
.pgl-u-text[data-tone=note],.pgl-u-text[data-tone=key],.pgl-u-text[data-tone=warn]{background:var(--panel2);border:1px solid var(--line);border-left:4px solid var(--lv);padding:10px 14px}
.pgl-u-text[data-tone=key]{border-left-color:#ffd34d}
.pgl-u-text[data-tone=warn]{border-left-color:var(--bad)}`,
});
