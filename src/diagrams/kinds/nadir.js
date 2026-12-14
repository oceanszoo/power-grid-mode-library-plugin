/** Grid frequency after a power plant trips, with and without storage. */
import { defineDiagram, SLIDER } from '../registry.js';

const n = (description) => ({ type: 'number', description });
export const nadirDiagram = defineDiagram({
  kind: 'nadir',
  name: 'Frequency dip after a power plant trips',
  category: 'electrical',
  description: 'The grid frequency after the loss of a power plant (swing equation with a governor), with and without storage that answers after the slider\'s delay. Shows the nadir, the load-shedding limit and what fast storage gains. Readouts can show nadirWith, nadirWithout, gain (mHz) and rocof (Hz/s) with "k".',
  fields: {
    x: { ...SLIDER, description: 'The slider: how many seconds the storage needs to answer.' },
    f0: n('Nominal frequency (60 or 50 Hz, default 60).'),
    dP: n('Lost generation in per unit of the system (0.08 = 8 %).'),
    H: n('Inertia constant of the system in s (2–6).'),
    D: n('Load damping in pu.'),
    R: n('Governor droop (0.05 = 5 %).'),
    Tg: n('Governor time constant in s.'),
    Pb: n('Storage power in per unit of the system.'),
    ramp: n('Seconds the storage needs to reach full power.'),
    tEnd: n('End of the time axis in s.'),
    ufls: n('Frequency of the first load shedding stage (Hz; 59.3 Hz in most of North America, NERC PRC-006).'),
  },
  required: ['x'],
  example: {
    kind: 'nadir',
    title: 'Frequency after a 8 % loss of generation',
    x: { label: 'Storage answers after', unit: 's', min: 0.1, max: 4, step: 0.1, value: 0.5, d: 1 },
    readouts: [{ l: 'Lowest frequency with storage', k: 'nadirWith', d: 3, u: 'Hz' }, { l: 'Gain from the storage', k: 'gain', d: 0, u: 'mHz' }],
  },
  check: (d) => (d.dP != null && !(d.dP > 0 && d.dP < 0.5) ? ['"dP" must be between 0 and 0.5 (per unit)'] : []),
});
