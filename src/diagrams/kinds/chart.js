/** Chart: data series (line, area, column, step) over categories or numbers. */
import { defineDiagram, COLOR, ACTION, HMARK, ZONE } from '../registry.js';

export const chartDiagram = defineDiagram({
  kind: 'chart',
  name: 'Data chart',
  category: 'chart',
  description: 'Numbers you have (not formulas): series over categories (hours of a day, months, equipment) or over numbers, drawn as line, area, column or step. For a daily price and charge / discharge schedule, a load profile, monthly energy, test results. "x": true adds a slider that walks along the points; readouts read the series there as s.<id>[x].',
  fields: {
    axis: {
      type: 'object',
      description: 'The horizontal axis: { label, unit, categories: ["00:00", …] } or { label, unit, values: [0, 1, …] }.',
      properties: { label: { type: 'string' }, unit: { type: 'string' }, categories: { type: 'array', items: { type: ['string', 'number'] } }, values: { type: 'array', items: { type: 'number' } } },
    },
    y: { type: 'object', description: 'Vertical axis { label, unit, min, max }. One axis only: put quantities of another unit in a second chart.', properties: { label: { type: 'string' }, unit: { type: 'string' }, min: { type: 'number' }, max: { type: 'number' } } },
    series: {
      type: 'array',
      minItems: 1,
      description: 'The series, 1 to 6, each with one value per point.',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Name; readouts read it as s.<id>.' },
          label: { type: 'string' },
          values: { type: 'array', items: { type: ['number', 'null'] } },
          type: { type: 'string', enum: ['line', 'area', 'column', 'step'], description: 'line (default), area, column or step.' },
          color: COLOR,
          dash: { type: 'boolean' },
          do: ACTION,
        },
        required: ['values'],
      },
    },
    hmarks: { type: 'array', items: HMARK },
    zones: { type: 'array', items: ZONE },
    x: { type: ['boolean', 'object'], description: 'true or { label, value }: a slider that walks along the points (x = the point\'s index).', properties: { label: { type: 'string' }, value: { type: 'number' } } },
  },
  required: ['series'],
  example: {
    kind: 'chart',
    id: 'day',
    title: 'One day of time shift',
    axis: { label: 'Hour', categories: ['0', '3', '6', '9', '12', '15', '18', '21'] },
    y: { label: 'Power', unit: 'MW' },
    series: [
      { id: 'p', label: 'Storage power (+ discharge)', type: 'column', values: [-8, -8, 0, 0, -4, 0, 10, 10], color: 'lv' },
      { id: 'price', label: 'Price (scaled)', type: 'line', values: [3, 2, 4, 6, 5, 7, 10, 8], color: 'dis' },
    ],
    x: { label: 'Hour', value: 6 },
    readouts: [{ l: 'Storage power', f: 's.p[x]', d: 0, u: 'MW' }],
  },
  elements: (d) => (d.series || []).map((q, k) => ({ kind: 'series', id: q.id ?? null, label: q.label, index: k, el: q })),
  check(d) {
    const p = [];
    const a = d.axis || {};
    const n = Array.isArray(a.categories) ? a.categories.length : Array.isArray(a.values) ? a.values.length : null;
    if (Array.isArray(a.categories) && Array.isArray(a.values)) p.push('the axis has "categories" or "values", not both');
    for (const q of d.series || []) {
      const len = Array.isArray(q.values) ? q.values.length : 0;
      if (n != null && len !== n) p.push(`series ${q.id || q.label || ''}: ${len} values but the axis has ${n} points`);
      if (!len) p.push(`series ${q.id || q.label || ''}: no values`);
    }
    if ((d.series || []).length > 6) p.push(`${d.series.length} series (at most 6)`);
    const ids = (d.series || []).map((q) => q.id).filter((x) => x != null);
    if (new Set(ids).size !== ids.length) p.push('two series have the same id');
    return p;
  },
});
