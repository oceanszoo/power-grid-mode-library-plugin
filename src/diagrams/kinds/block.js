/** Block diagram: boxes and arrows (control loops, signal chains, process steps). */
import { defineDiagram, COLOR, ACTION, K } from '../registry.js';
import { graphProblems } from './single-line.js';

export const blockDiagram = defineDiagram({
  kind: 'block',
  name: 'Block diagram',
  category: 'flow',
  description: 'Boxes and arrows laid out automatically from left to right (or top to bottom): control loops (EMS → PCS → battery, with the measurement fed back), protection chains (CT → relay → breaker trip), data flows (SCADA, dispatch), process steps and decisions. Arrows back to an earlier box are drawn as feedback loops under the boxes. Step through it with click steps that "mark" one box after the other.',
  fields: {
    nodes: {
      type: 'array',
      minItems: 1,
      description: 'The boxes, 1 to 16.',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          label: { type: 'string', description: 'Text in the box (short).' },
          sub: { type: 'string', description: 'Second line.' },
          shape: { type: 'string', enum: ['box', 'round', 'diamond', 'circle'], description: 'box (default), round (start / end), diamond (a decision), circle (a summing point, a small node).' },
          color: COLOR,
          ref: { type: 'string', description: 'Lectures: equipment or sub-device it stands for: a click focuses it.' },
          at: { type: 'array', items: { type: 'number' }, description: '[column, row] by hand.' },
          do: ACTION,
        },
        required: ['id'],
      },
    },
    links: {
      type: 'array',
      description: 'The arrows.',
      items: {
        type: 'object',
        properties: { id: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' }, label: { type: 'string', description: 'Text on the arrow (a signal: "P set-point").' }, color: COLOR, level: { type: 'string', enum: K.LEVELS }, dash: { type: 'boolean', description: 'Dashed (a measurement, data).' }, do: ACTION },
        required: ['from', 'to'],
      },
    },
    direction: { type: 'string', enum: ['right', 'down'], description: 'right (default) or down.' },
  },
  required: ['nodes'],
  example: {
    kind: 'block',
    id: 'loop',
    title: 'How the EMS follows the grid operator',
    nodes: [
      { id: 'tso', label: 'Grid operator', sub: 'set-point', shape: 'round' },
      { id: 'ems', label: 'EMS', color: 'data' },
      { id: 'pcs', label: 'PCS', sub: 'power control', color: 'lv' },
      { id: 'bat', label: 'Battery', color: 'dc' },
      { id: 'meter', label: 'Meter', sub: 'at the grid point', shape: 'circle' },
    ],
    links: [
      { from: 'tso', to: 'ems', label: 'P target' },
      { from: 'ems', to: 'pcs', label: 'P, Q set-points' },
      { from: 'pcs', to: 'bat', label: 'DC current' },
      { from: 'bat', to: 'meter', label: 'power' },
      { from: 'meter', to: 'ems', label: 'measured P', dash: true },
    ],
  },
  elements: (d) => [
    ...(d.nodes || []).map((n, k) => ({ kind: 'node', id: n.id ?? null, label: n.label || n.id, index: k, el: n })),
    ...(d.links || []).map((l, k) => ({ kind: 'link', id: l.id ?? null, label: l.label || `${l.from} → ${l.to}`, index: k, el: l })),
  ],
  station: (d) => (d.nodes || []).some((n) => n.ref != null),
  check(d, ctx) {
    const p = graphProblems(d, ctx);
    if ((d.nodes || []).length > 16) p.push(`${d.nodes.length} boxes (at most 16: split it)`);
    return p;
  },
});
