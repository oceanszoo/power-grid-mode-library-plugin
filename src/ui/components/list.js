/** A bullet or numbered list; its items may hold links to actions. */
import { defineComponent, html } from '../registry.js';
import { linksOf } from '../actions.js';

export const listUnit = defineComponent({
  type: 'list',
  name: 'List',
  category: 'text',
  description: 'A bullet list (or numbered with "ordered"). Items are short sentences; [words](action) in an item becomes a link that changes the model. The slide field "bullets" is the first list of every slide.',
  slideFields: ['bullets'],
  fields: {
    title: { type: 'string', description: 'Small heading above the list.' },
    items: { type: 'array', items: { type: 'string' }, description: '2 to 6 short items; links allowed.' },
    ordered: { type: 'boolean', description: 'Numbered list.' },
  },
  required: ['items'],
  example: { type: 'list', title: 'Try it', items: ['Show the [IGBT bridge](P1:igbt)', 'Switch to [charging](charge)'] },
  triggers: (b) => (b.items || []).flatMap((t, k) => linksOf(t).map((l) => ({ kind: 'link', where: `item ${k + 1}`, label: l.text, action: l.act }))),
  check: (b) => ((b.items || []).length > 8 ? [`${b.items.length} items (at most 8)`] : []),
  render(b, ctx) {
    const tag = b.ordered ? 'ol' : 'ul';
    return `${b.title ? `<h5>${html.esc(b.title)}</h5>` : ''}<${tag} class="pgl-ulist${b.ordered ? ' is-num' : ''}">${(b.items || []).map((t) => `<li>${ctx.rich(t)}</li>`).join('')}</${tag}>`;
  },
  css: `.pgl-ulist{margin:4px 0 0;padding:0 0 0 1.2em;font-size:clamp(15px,1.2vw,19px);line-height:1.4}
.pgl-ulist li{margin:0 0 .4em}
.pgl-ulist:not(.is-num){list-style:none;padding:0}
.pgl-ulist:not(.is-num) li{position:relative;padding-left:1em}
.pgl-ulist:not(.is-num) li::before{content:"";position:absolute;left:0;top:.55em;width:.38em;height:.38em;border-radius:2px;background:var(--mv)}`,
});
