/** Curve: lines y = f(t, x) over an axis, with a slider. */
import { defineDiagram, SLIDER, AXIS, FORMULA, COLOR, ACTION, HMARK, VMARK, ZONE } from '../registry.js';

export const curveDiagram = defineDiagram({
  kind: 'curve',
  name: 'Curve (formula plot)',
  category: 'chart',
  description: 'Lines y = f(t, x) over a horizontal axis t; the slider sets x and a marker follows it. For how one quantity depends on another: losses against load, fault current against impedance, voltage against state of charge, trip time against current (log axes), efficiency curves. Without "axis" the slider moves along the horizontal axis; with "axis" the slider changes the lines (a fault lasting x seconds, a time series).',
  fields: {
    x: { ...SLIDER, description: 'The slider (x in the formulas). Without "axis" it also is the horizontal axis.' },
    axis: { ...AXIS, required: ['label', 'min', 'max'], description: 'Horizontal axis when it is not the slider (t in the formulas), e.g. time in seconds.' },
    y: { ...AXIS, description: 'Vertical axis: { label, unit, min, max, log }.' },
    lines: {
      type: 'array',
      minItems: 1,
      description: 'The lines, 1 to 6.',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Name, for "mark" and clicks.' },
          f: FORMULA('y at t.'),
          label: { type: 'string', description: 'Short label at the line.' },
          color: COLOR,
          dash: { type: 'boolean', description: 'Dashed (a limit, an ideal or a reference).' },
          dot: { type: 'boolean', description: 'false: no dot at the marker.' },
          at: { type: 'number', description: 'Where along the axis the label sits.' },
          do: ACTION,
        },
        required: ['f'],
      },
    },
    hmarks: { type: 'array', items: HMARK, description: 'Horizontal reference lines (limits).' },
    vmarks: { type: 'array', items: VMARK, description: 'Vertical reference lines (rated value).' },
    zones: { type: 'array', items: ZONE, description: 'Shaded bands (a forbidden zone).' },
    at: FORMULA('With "axis": where the marker stands on the axis, as a formula of x.'),
  },
  required: ['y', 'lines'],
  example: {
    kind: 'curve',
    id: 'loss',
    title: 'Transformer losses against load',
    x: { label: 'Load', unit: '% of rating', min: 0, max: 130, step: 1, value: 60, d: 0 },
    y: { label: 'Losses', unit: 'kW', min: 0 },
    lines: [
      { id: 'total', f: '8.8+82.9*(t/100)**2', label: 'total losses', color: 'dc' },
      { id: 'iron', f: '8.8', label: 'iron losses', color: 'mute', dash: true, dot: false },
    ],
    vmarks: [{ v: 100, label: 'rated load' }],
    readouts: [{ l: 'Losses at this load', f: '8.8+82.9*(x/100)**2', d: 1, u: 'kW' }, { l: 'Efficiency', f: '100*125*x/(125*x+8.8+82.9*(x/100)**2)', d: 2, u: '%' }],
  },
  elements: (d) => (d.lines || []).map((l, k) => ({ kind: 'line', id: l.id ?? null, label: l.label, index: k, el: l })),
  check(d) {
    const p = [];
    if (!d.x && !d.axis) p.push('needs a slider "x" or an "axis"');
    if (d.lines?.length > 6) p.push(`${d.lines.length} lines (at most 6: split it in two diagrams)`);
    return p;
  },
});
