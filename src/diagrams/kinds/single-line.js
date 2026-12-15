/** Single-line diagram: the electrical connections with standard symbols. */
import { defineDiagram, K, ACTION } from '../registry.js';

const LEVEL = { type: 'string', enum: K.LEVELS, description: 'Voltage level and colour: dc, lv (AC ≤ 1 kV), mv (1–52 kV), hv (> 52 kV), data (control).' };
const STATE = { type: 'string', enum: ['open', 'closed'], description: 'Starting state of a breaker or switch (default closed).' };
export const singleLineDiagram = defineDiagram({
  kind: 'single-line',
  name: 'Single-line diagram',
  category: 'electrical',
  description: `The electrical connections with standard symbols (${K.SYMBOLS.join(', ')}), wires coloured by voltage level, breakers that open and close, the parts that lose voltage greyed out, and moving dashes where power flows. In a lecture "from": "station" draws the lecture's own station (grid at the top, batteries at the bottom); a click on a unit flies the 3D model to it, a click on a breaker opens it in the model, and the model's state (open breakers, charge / discharge) shows in the diagram. Or give "nodes" and "links" for any scheme (a double busbar, a ring main, a protection zone): the layout is automatic (a tree from the first node), "at": [column, row] places a node by hand.`,
  fields: {
    from: { type: 'string', enum: ['station'], description: 'Lectures: draw the station of the lecture (no nodes or links needed).' },
    max: { type: 'number', description: 'With from: "station": like branches shown per busbar before "+N more" (default 2).' },
    data: { type: 'boolean', description: 'With from: "station": add the EMS and protection with their data links.' },
    nodes: {
      type: 'array',
      description: 'The units.',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          symbol: { type: 'string', enum: K.SYMBOLS, description: 'grid, generator, transformer, breaker, disconnector, switch, battery, converter (PCS, inverter), svg, load, grounding (zig-zag grounding transformer), reactor and resistor (a neutral grounding reactor or resistor to ground), ct, meter, relay, box, bus (a busbar spanning its branches).' },
          label: { type: 'string', description: 'Short name, e.g. "T1".' },
          sub: { type: 'string', description: 'Second line, e.g. "34.5/0.69 kV · 6.3 MVA".' },
          level: LEVEL,
          level2: { ...LEVEL, description: 'Second side of a transformer or converter.' },
          state: STATE,
          breaker: { type: 'string', description: 'Lectures: the station breaker this switch shows ("SWG.f1"): its state follows the model and a click opens / closes it there.' },
          ref: { type: 'string', description: 'Lectures: equipment or sub-device it stands for ("T1", "P1:igbt"): a click focuses it, and it lights up when the model selects it.' },
          source: { type: 'boolean', description: 'Feeds voltage like a grid.' },
          at: { type: 'array', items: { type: 'number' }, description: '[column, row] by hand.' },
          do: ACTION,
        },
        required: ['id'],
      },
    },
    links: {
      type: 'array',
      description: 'The connections between nodes.',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          from: { type: 'string' },
          to: { type: 'string' },
          level: LEVEL,
          breaker: { type: ['boolean', 'string'], description: 'A breaker on this connection: true (the diagram\'s own; a click opens it), or a station breaker "SWG.f1" in a lecture.' },
          state: STATE,
          label: { type: 'string' },
          do: ACTION,
        },
        required: ['from', 'to'],
      },
    },
    direction: { type: 'string', enum: ['down', 'right'], description: 'down (default): grid at the top; right: from left to right.' },
    labels: { type: 'boolean', description: 'false: no labels.' },
    flow: { type: 'string', enum: ['idle', 'charge', 'discharge'], description: 'Pages: which way power flows (lectures follow the live station).' },
  },
  example: {
    kind: 'single-line',
    id: 'sld',
    title: 'A feeder with its breaker',
    nodes: [
      { id: 'G', symbol: 'grid', label: 'Grid', sub: '138 kV', level: 'hv' },
      { id: 'T', symbol: 'transformer', label: 'Main transformer', sub: '138/34.5 kV', level: 'hv', level2: 'mv' },
      { id: 'BUS', symbol: 'bus', label: '34.5 kV busbar', level: 'mv' },
      { id: 'TX', symbol: 'transformer', label: 'T1', sub: '34.5/0.69 kV', level: 'mv', level2: 'lv' },
      { id: 'PCS', symbol: 'converter', label: 'PCS', level: 'dc', level2: 'lv' },
      { id: 'BAT', symbol: 'battery', label: 'Battery', level: 'dc' },
    ],
    links: [
      { from: 'G', to: 'T', level: 'hv' },
      { from: 'T', to: 'BUS', level: 'mv', breaker: true },
      { id: 'f1', from: 'BUS', to: 'TX', level: 'mv', breaker: true },
      { from: 'TX', to: 'PCS', level: 'lv' },
      { from: 'PCS', to: 'BAT', level: 'dc' },
    ],
    flow: 'discharge',
  },
  elements: (d) => [
    ...(d.nodes || []).map((n, k) => ({ kind: 'node', id: n.id ?? null, label: n.label || n.id, index: k, el: n })),
    ...(d.links || []).map((l, k) => ({ kind: 'link', id: l.id ?? null, label: l.label || (typeof l.breaker === 'string' ? l.breaker : `${l.from} → ${l.to}`), index: k, el: l })),
  ],
  station: (d) => d.from === 'station' || (d.nodes || []).some((n) => n.ref != null || n.breaker != null) || (d.links || []).some((l) => typeof l.breaker === 'string'),
  check(d, ctx, given = d) {
    const p = [];
    if (d.from === 'station') {
      if (!ctx.station) p.push('"from": "station" needs a lecture with a station (or give nodes and links)');
      if (given.nodes?.length || given.links?.length) p.push('"from": "station" draws the station itself: leave out "nodes" and "links"');
      return p;
    }
    const nodes = d.nodes || [];
    if (!nodes.length) p.push('needs "nodes" (or "from": "station" in a lecture)');
    return p.concat(graphProblems(d, ctx));
  },
});

/** Problems shared by graph diagrams: ids, links, positions, references to the station. */
export function graphProblems(d, ctx) {
  const p = [];
  const ids = (d.nodes || []).map((n) => String(n.id));
  const seen = new Set();
  for (const id of ids) { if (seen.has(id)) p.push(`two nodes have the id "${id}"`); seen.add(id); }
  (d.links || []).forEach((l, k) => {
    for (const end of ['from', 'to']) if (l[end] != null && !seen.has(String(l[end]))) p.push(`link ${k + 1}: "${end}": "${l[end]}" is not a node id (${ids.slice(0, 12).join(', ')})`);
    if (String(l.from) === String(l.to)) p.push(`link ${k + 1} goes from "${l.from}" to itself`);
  });
  for (const n of d.nodes || []) if (n.at != null && !(Array.isArray(n.at) && n.at.length === 2 && n.at.every(Number.isFinite))) p.push(`node ${n.id}: "at" must be [column, row]`);
  const st = ctx.station;
  for (const n of d.nodes || []) {
    if (n.ref != null) {
      if (!st) p.push(`node ${n.id}: "ref" names a unit of the lecture's station; a page has none (use "do" or leave it out)`);
      else if (!refExists(st, n.ref)) p.push(`node ${n.id}: "ref": "${n.ref}" is not equipment or a sub-device of this station`);
    }
  }
  const brk = (where, b) => {
    if (typeof b !== 'string') return;
    if (!st) { p.push(`${where}: "${b}" names a breaker of the lecture's station; on a page use "breaker": true`); return; }
    const [id, port] = b.split('.');
    const e = st.get(id);
    if (!e || !e.breakers.has(port)) p.push(`${where}: "${b}" is not a breaker of this station${e ? ` (${e.id} has ${[...e.breakers].map((x) => `${e.id}.${x}`).join(', ') || 'none'})` : ''}`);
  };
  for (const n of d.nodes || []) brk(`node ${n.id}`, n.breaker);
  (d.links || []).forEach((l, k) => brk(`link ${k + 1}`, l.breaker));
  return p;
}

function refExists(m, ref) {
  const r = String(ref);
  if (m.get(r)) return true;
  if ([...m.equipment.values()].some((e) => e.type === r)) return true;
  return r.includes(':') && !!m.resolvePart(r);
}
