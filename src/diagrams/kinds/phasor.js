/** Phasor diagram: voltages and currents as arrows. */
import { defineDiagram, SLIDER, FORMULA, COLOR, ACTION } from '../registry.js';

export const phasorDiagram = defineDiagram({
  kind: 'phasor',
  name: 'Phasor diagram',
  category: 'electrical',
  description: 'Voltages and currents as arrows (magnitude and angle as formulas of the slider x). An arrow can start at the tip of another ("from") to add them, like U_grid + jX·I = U_converter; arcs mark angles (φ, δ); "waves": true draws the time waves of the arrows next to it. For power factor, reactive power, how a converter sets P and Q with angle and voltage, voltage drop on a line.',
  fields: {
    x: { ...SLIDER, description: 'The slider (x in the formulas). Optional.' },
    vectors: {
      type: 'array',
      minItems: 1,
      description: 'The arrows, 1 to 8, drawn in this order.',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Name (for "from", arcs, mark).' },
          label: { type: 'string', description: 'Label at the tip, e.g. "U grid".' },
          mag: FORMULA('Length (per unit or real units).'),
          angle: FORMULA('Angle in degrees, counter-clockwise from the real axis (lagging current: negative).'),
          from: { type: 'string', description: 'Start at the tip of this arrow (tip-to-tail).' },
          color: COLOR,
          dash: { type: 'boolean' },
          wave: { type: 'boolean', description: 'false: no time wave for this arrow.' },
          do: { ...ACTION },
        },
        required: ['mag'],
      },
    },
    arcs: { type: 'array', items: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' }, label: { type: 'string' } }, required: ['from', 'to'] }, description: 'Angle arcs between two arrows (ids), e.g. { "from": "U", "to": "I", "label": "φ" }.' },
    waves: { type: 'boolean', description: 'Draw the time waves of the arrows beside the diagram (wide boxes).' },
    max: { type: 'number', description: 'Radius of the drawing in the arrows\' unit (default: fits all slider values).' },
    re: { type: 'string', description: 'Label of the horizontal axis (default "Re").' },
    im: { type: 'string', description: 'Label of the vertical axis (default "Im (+j)").' },
    waveLabel: { type: 'string' },
  },
  required: ['vectors'],
  example: {
    kind: 'phasor',
    id: 'pf',
    title: 'Voltage and current at a power factor',
    x: { label: 'Power factor angle φ', unit: '°', min: -60, max: 60, step: 1, value: -25, d: 0 },
    vectors: [{ id: 'U', label: 'U', mag: 1, angle: 0, color: 'mv' }, { id: 'I', label: 'I', mag: 0.8, angle: 'x', color: 'dc' }],
    arcs: [{ from: 'U', to: 'I', label: 'φ' }],
    waves: true,
    readouts: [{ l: 'Power factor', f: 'cosd(x)', d: 3 }, { l: 'Q / S', f: 'sind(x)', d: 2 }],
  },
  elements: (d) => (d.vectors || []).map((v, k) => ({ kind: 'vector', id: v.id ?? null, label: v.label, index: k, el: v })),
  check(d) {
    const p = [];
    const ids = new Set((d.vectors || []).map((v) => v.id).filter((x) => x != null));
    for (const v of d.vectors || []) if (v.from != null && !ids.has(v.from)) p.push(`arrow ${v.id || v.label || ''}: "from" names no arrow ("${v.from}")`);
    // no loops of "from"
    const by = Object.fromEntries((d.vectors || []).filter((v) => v.id != null).map((v) => [v.id, v]));
    for (const v of d.vectors || []) {
      let cur = v;
      const seen = new Set();
      while (cur && cur.from != null) {
        if (seen.has(cur.id)) { p.push(`arrows start at each other's tips in a loop (${[...seen].join(' → ')})`); break; }
        seen.add(cur.id);
        cur = by[cur.from];
      }
    }
    for (const a of d.arcs || []) if (!ids.has(a.from) || !ids.has(a.to)) p.push(`arc ${a.label || ''}: "${!ids.has(a.from) ? a.from : a.to}" is not an arrow id`);
    if ((d.vectors || []).length > 8) p.push(`${d.vectors.length} arrows (at most 8)`);
    return [...new Set(p)];
  },
});
