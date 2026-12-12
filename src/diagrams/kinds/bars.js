/** Bars: horizontal bars, or one stacked bar (a time budget), whose lengths follow the slider. */
import { defineDiagram, SLIDER, FORMULA, COLOR, ACTION } from '../registry.js';

export const barsDiagram = defineDiagram({
  kind: 'bars',
  name: 'Bars',
  category: 'chart',
  description: 'Horizontal bars whose lengths are formulas of the slider x: compare a few quantities (surge voltage against insulation strength, energy that can be given and taken at a state of charge). With "stack": true the bars follow each other like a time budget (relay + breaker + arc = fault clearing time) with a total and limits.',
  fields: {
    x: { ...SLIDER, description: 'The slider (x in the formulas). Optional.' },
    unit: { type: 'string', description: 'Unit after each value.' },
    d: { type: 'number', description: 'Decimals of the values.' },
    max: { type: 'number', description: 'Fixed end of the scale (default: the largest value over the slider range).' },
    stack: { type: 'boolean', description: 'A time budget: each bar starts where the one before ended, with a total.' },
    items: {
      type: 'array',
      minItems: 1,
      description: 'The bars, 1 to 12.',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          label: { type: 'string', description: 'Name of the bar.' },
          f: FORMULA('Its length.'),
          color: COLOR,
          hi: FORMULA('Highlighted when true (formula of x).'),
          do: ACTION,
        },
        required: ['label', 'f'],
      },
    },
    limits: { type: 'array', items: { type: 'object', properties: { v: FORMULA('Where.'), label: { type: 'string' }, color: COLOR }, required: ['v', 'label'] }, description: 'Vertical limit lines.' },
  },
  required: ['items'],
  example: {
    kind: 'bars',
    title: 'Fault clearing time budget',
    stack: true,
    unit: 'ms',
    x: { label: 'Relay operating time', unit: 'ms', min: 10, max: 120, step: 1, value: 30, d: 0 },
    items: [{ label: 'Relay', f: 'x', color: 'data', hi: '1' }, { label: 'Breaker opens', f: '40', color: 'mv' }, { label: 'Arc out', f: '10', color: 'dc' }],
    limits: [{ v: 150, label: 'critical clearing time 150 ms' }],
    readouts: [{ l: 'Total', f: 'x+50', d: 0, u: 'ms', warn: 't>150' }],
  },
  elements: (d) => (d.items || []).map((it, k) => ({ kind: 'bar', id: it.id ?? null, label: it.label, index: k, el: it })),
  check: (d) => ((d.items || []).length > 12 ? [`${d.items.length} bars (at most 12)`] : []),
});
