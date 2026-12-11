import { defineEquipment } from '../../core/registry.js';
import { fmt } from '../../core/units.js';

/**
 * DC combiner cabinet: joins several battery containers on one DC busbar,
 * with a fuse and a disconnector for each input. Use it when one PCS takes
 * more than one battery container (DC coupling).
 */
export default defineEquipment({
  type: 'dc-combiner',
  name: 'DC combiner cabinet',
  category: 'switching',
  role: 'bus',
  description: 'Joins several battery DC outputs on one DC busbar, with a fuse and a switch-disconnector for each input, so that one PCS can use several battery containers.',
  params: {
    inputs: { default: 4, min: 2, max: 12, integer: true, label: 'DC inputs' },
    voltage: { default: 1331, min: 200, max: 2000, unit: 'V', label: 'Nominal DC voltage' },
    vMin: { default: 1000, min: 100, max: 2000, unit: 'V', label: 'Lowest DC voltage' },
    vMax: { default: 1500, min: 200, max: 2000, unit: 'V', label: 'Highest DC voltage' },
    ratedCurrent: { default: 4000, min: 100, max: 10000, unit: 'A', label: 'Busbar rated current' },
  },
  derive: (p) => ({ width: Math.max(1.2, p.inputs * 0.35 + 0.4) }),
  size: (p) => [1.3, 2.3, p.width + 0.3],
  ports: (p) => {
    const out = [];
    for (let i = 0; i < p.inputs; i++) {
      out.push({ id: 'in' + (i + 1), kind: 'dc', label: 'DC input ' + (i + 1), voltage: p.voltage, range: [p.vMin, p.vMax], ratedCurrent: p.ratedCurrent / p.inputs * 1.25, position: [-0.45, 0.35, -p.width / 2 + 0.2 + ((i + 0.5) * (p.width - 0.4)) / p.inputs], normal: [-1, 0, 0], optional: true });
    }
    out.push({ id: 'out', kind: 'dc', label: 'DC output to PCS', voltage: p.voltage, range: [p.vMin, p.vMax], ratedCurrent: p.ratedCurrent, position: [0.45, 0.35, 0], normal: [1, 0, 0] });
    return out;
  },
  breakers: (p) => Array.from({ length: p.inputs }, (_, i) => 'in' + (i + 1)),
  view: [-1, 0.5, 0.7],
  statusLamp: (p) => [-0.42, 1.95, p.width / 2 - 0.15],
  summary: (s) => `${fmt(Math.abs(s.P), 2)} MW`,
  live: (s) => [['DC power (to PCS)', fmt(s.P, 3) + ' MW']],
  rated: (p) => [['Inputs', String(p.inputs)], ['Busbar', p.ratedCurrent + ' A, ' + p.vMin + '–' + p.vMax + ' V']],
  build: {
    medium(ctx, p) {
      const W = p.width;
      ctx.pad(1.3, W + 0.3, 0.16);
      ctx.rbox(0.8, 1.9, W, 'cabinet', 0, 1.11, 0, { r: 0.02 });
      ctx.rbox(0.86, 0.05, W + 0.06, 'dark', 0, 2.08, 0, { r: 0.01 });
      for (let i = 0; i < p.inputs; i++) {
        const z = -W / 2 + 0.2 + ((i + 0.5) * (W - 0.4)) / p.inputs;
        ctx.box(0.02, 0.22, 0.12, 'dark', -0.41, 1.5, z);
        ctx.box(0.02, 0.06, 0.06, 'red', -0.425, 1.5, z);
      }
      ctx.box(0.015, 0.5, W * 0.7, 'vent', -0.405, 0.75, 0, { uv: [1, 3] });
      ctx.plate(['DC COMBINER  ' + p.inputs + ' × IN'], Math.min(0.8, W * 0.6), 0.1, -0.41, 1.9, 0, -Math.PI / 2, { bg: '#1d2329', fg: '#fff', center: true, border: false });
      ctx.sign(-0.41, 1.15, W / 2 - 0.18, -Math.PI / 2, 0.12);
    },
    low(ctx, p) {
      ctx.pad(1.3, p.width + 0.3, 0.16);
      ctx.box(0.8, 1.9, p.width, 'lowGrey', 0, 1.11, 0);
    },
  },
});
