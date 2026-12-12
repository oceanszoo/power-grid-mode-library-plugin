/** A distorted wave and what a recorder stores of it at a sampling rate. */
import { defineDiagram, SLIDER } from '../registry.js';

export const waveDiagram = defineDiagram({
  kind: 'wave',
  name: 'Sampled wave',
  category: 'electrical',
  description: 'A 50 / 60 Hz wave with harmonics and an optional switching spike (grey), and the samples a recorder or a relay stores of it at the slider\'s sampling rate (blue). For sampling, aliasing, harmonics and fault recorders.',
  fields: {
    x: { ...SLIDER, description: 'The slider: samples per second.' },
    ms: { type: 'number', description: 'Time shown in ms (default 40).' },
    hz: { type: 'number', description: 'Fundamental frequency (default 50).' },
    harm: { type: 'array', items: { type: 'array', items: { type: 'number' } }, description: 'Harmonics [[order, amplitude], …], e.g. [[5, 0.12], [7, 0.08]].' },
    spike: { type: 'array', items: { type: 'number' }, description: 'A switching transient [time in ms, amplitude].' },
  },
  required: ['x'],
  example: {
    kind: 'wave',
    title: 'What the fault recorder stores',
    x: { label: 'Sampling rate', unit: 'samples/s', min: 200, max: 10000, step: 100, value: 1000, d: 0, log: true },
    harm: [[5, 0.12], [7, 0.08]],
    readouts: [{ l: 'Samples per cycle', f: 'x/50', d: 0 }],
  },
  check: (d) => (d.x && !(d.x.min > 0) ? ['the sampling rate must be above 0'] : []),
});
