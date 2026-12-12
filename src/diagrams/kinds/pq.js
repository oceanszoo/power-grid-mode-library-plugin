/** P-Q capability circle of a converter or a station. */
import { defineDiagram, SLIDER } from '../registry.js';

export const pqDiagram = defineDiagram({
  kind: 'pq',
  name: 'P-Q capability circle',
  category: 'electrical',
  description: 'The active and reactive power a converter (or the whole station) can give: a circle of radius S, cut at ±Pmax. The slider sets P and shows the reactive power left at that P. In a lecture S: "station" takes the converters\' ratings, and "live": true puts the station\'s operating point on it (it moves when the mode or power changes). Readouts can show the values S, Pmax and Qleft (reactive power left at the slider\'s P) with "k". "mark:<id>:circle", ":area", ":p" (the slider\'s P) and ":now" (the live point) highlight its parts.',
  fields: {
    S: { type: ['number', 'string'], description: 'Rated apparent power (MVA), or "station" in a lecture.' },
    Pmax: { type: ['number', 'string'], description: 'Active power limit (MW), default S; "station" in a lecture.' },
    unit: { type: 'string', description: 'Unit of S (default MVA).' },
    x: { ...SLIDER, description: 'The slider: active power P (−S … S).' },
    live: { type: 'boolean', description: 'Lectures: show the station\'s live operating point (P, Q).' },
  },
  required: ['S'],
  example: {
    kind: 'pq',
    title: 'What the PCS can give: P and Q',
    S: 2.75,
    Pmax: 2.5,
    x: { label: 'Active power P', unit: 'MW', min: -2.75, max: 2.75, step: 0.05, value: 2, d: 2 },
    readouts: [{ l: 'Reactive power left', f: 'sqrt(max(0,2.75**2-x**2))', d: 2, u: 'Mvar' }],
  },
  // fixed parts for "mark:<id>:<part>": the S circle, the area within Pmax, the slider's P, the live point
  elements: (d) => [
    { kind: 'part', id: 'circle', label: 'S circle', el: { id: 'circle' } },
    { kind: 'part', id: 'area', label: 'area within Pmax', el: { id: 'area' } },
    ...(d.x ? [{ kind: 'part', id: 'p', label: 'P of the slider', el: { id: 'p' } }] : []),
    ...(d.live ? [{ kind: 'part', id: 'now', label: 'live operating point', el: { id: 'now' } }] : []),
  ],
  station: (d) => d.S === 'station' || d.Pmax === 'station' || !!d.live,
  check(d, ctx) {
    const p = [];
    if (typeof d.S === 'string' && d.S !== 'station') p.push('"S" must be a number or "station"');
    if (typeof d.S === 'number' && !(d.S > 0)) p.push('"S" must be above 0');
    if ((d.S === 'station' || d.live) && !ctx.station) p.push(`${d.live ? '"live": true' : '"S": "station"'} needs a lecture with a station`);
    return p;
  },
});
