/** Trend: live values of the running station over the last seconds (lectures). */
import { defineDiagram, K, COLOR, HMARK } from '../registry.js';

const KEYS = Object.keys(K.LIVE);
export const trendDiagram = defineDiagram({
  kind: 'trend',
  name: 'Live trend',
  category: 'live',
  description: `Lectures only: the live values of the running station over the last seconds, like a SCADA trend: press Discharge or start a frequency dip and the line moves. Values: ${KEYS.map((k) => `${k} (${K.LIVE[k][0]}${K.LIVE[k][1] ? ', ' + K.LIVE[k][1] : ''})`).join(', ')}. Put values of one unit in one trend.`,
  fields: {
    series: {
      type: 'array',
      minItems: 1,
      description: 'Live values to draw: ["P", "Q"] or [{ "key": "P", "label": "…", "color": "lv" }].',
      items: { type: ['string', 'object'], properties: { key: { type: 'string', enum: KEYS }, label: { type: 'string' }, color: COLOR, d: { type: 'number' } }, required: ['key'] },
    },
    span: { type: 'number', description: 'Seconds shown (10–600, default 60).' },
    y: { type: 'object', description: 'Vertical axis { label, unit, min, max } (default: fits the values).', properties: { label: { type: 'string' }, unit: { type: 'string' }, min: { type: 'number' }, max: { type: 'number' } } },
    hmarks: { type: 'array', items: HMARK },
  },
  required: ['series'],
  example: { kind: 'trend', title: 'Power at the grid, live', series: ['P', 'target'], span: 60 },
  station: () => true,
  check(d, ctx) {
    const p = [];
    if (!ctx.station) p.push('a trend shows live values: it needs a lecture with a station');
    for (const q of d.series || []) {
      const k = typeof q === 'string' ? q : q?.key;
      if (!KEYS.includes(k)) p.push(`"${k}" is not a live value (${KEYS.join(', ')})`);
    }
    const units = new Set((d.series || []).map((q) => K.LIVE[typeof q === 'string' ? q : q?.key]?.[1]).filter((u) => u != null));
    if (units.size > 1) p.push(`values of different units in one trend (${[...units].join(', ')}): one axis only, put them in two trends`);
    if (d.span != null && !(d.span >= 10 && d.span <= 600)) p.push('"span" must be 10 to 600 seconds');
    return p;
  },
});
