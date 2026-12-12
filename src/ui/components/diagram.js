/**
 * A live diagram from the diagram library (src/diagrams): the bridge between
 * the page component library and the diagram library. The block holds a
 * diagram spec; the deck runtime draws it with the diagram engine, feeds it the
 * live values of the station, and binds clicks on its parts to actions.
 */
import { defineComponent, html } from '../registry.js';
import { K, diagramTriggers, getDiagram, listDiagrams } from '../../diagrams/registry.js';
import '../../diagrams/kinds/index.js';
import { DIAGRAM_CSS } from '../../diagrams/style.js';
import { checkUseFields, resolveUse } from '../../diagrams/library.js';

/** A ready-made diagram filled in without a station (its clicks for U2 before the station is known), or null. */
function safeUse(d) {
  try { return resolveUse(d, null); } catch { return null; }
}

export const diagramUnit = defineComponent({
  type: 'diagram',
  name: 'Diagram',
  category: 'diagram',
  description: 'A live diagram: a ready-made one from the diagram library by name ({ "use": "transformer/losses", "of": "MT" }, pgl_diagram_library), or one filled in from a diagram kind (pgl_diagrams): curves with a slider, bars, the P-Q circle, frequency nadir, phasors, charts, live trends of the running station, single-line and block diagrams. Clicks on its parts run actions (a node with "ref" flies to that unit, a breaker toggles it); actions move its slider ({"set": {"<id>": value}}) and mark its parts ({"mark": "<id>:<part>"}). On a "diagram" slide it fills the board beside the model.',
  fields: {
    diagram: { type: 'object', description: 'A ready-made diagram { "use": "<name>", "of": "<unit>" } (pgl_diagram_library), or a diagram spec: { "kind": "curve" | "bars" | "pq" | "nadir" | "wave" | "phasor" | "chart" | "trend" | "single-line" | "block", … } (see pgl_diagrams for the fields of each kind).' },
  },
  required: ['diagram'],
  example: { type: 'diagram', id: 'pq', diagram: { kind: 'pq', title: 'What the inverters can give, and where they are now', S: 'station', live: true, x: { label: 'Active power', unit: 'MW', min: -10, max: 10, step: 0.5, value: 6 } } },
  triggers: (b) => diagramTriggers(b?.diagram?.use != null ? safeUse(b.diagram) : b?.diagram, { refs: true }).map((t) => ({ kind: 'diagram', where: `diagram ${t.where}`, label: t.label, action: t.action })),
  check: (b) => {
    const d = b.diagram;
    if (!d || typeof d !== 'object' || Array.isArray(d)) return ['"diagram" must be an object { "kind": … } or { "use": … }'];
    if (d.use != null) return checkUseFields(d).map((p) => `"diagram": ${p}`);
    if (!getDiagram(d.kind)) return [`"diagram.kind" must be one of ${listDiagrams().map((x) => x.kind).join(', ')} (got ${JSON.stringify(d.kind)})`];
    return [];
  },
  render(b, ctx) {
    const d = (ctx.diagram && ctx.diagram(b)) || b.diagram;
    if (!d || !getDiagram(d.kind)) return '';
    const name = b.id ?? d.id ?? '';
    return `<figure class="pgl-dg" data-dg="${html.esc(name)}"${ctx.board ? ' data-fill' : ''}>${K.figureHTML(d)}</figure>`;
  },
  css: `${DIAGRAM_CSS}
.pgl-u-diagram .pgl-dg{container-type:inline-size}
.pgl-units .pgl-u-diagram{background:var(--panel2);border:1px solid var(--line);border-radius:12px;padding:10px 12px}
.pgl-boxes>.pgl-u-diagram{width:min(380px,100%)}`,
});
