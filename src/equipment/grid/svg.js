import { defineEquipment } from '../../core/registry.js';
import { fmt, fmtVoltage } from '../../core/units.js';

/**
 * SVG / STATCOM: static var generator. A converter without a battery that
 * gives or absorbs reactive power (Q) to hold the grid voltage and the power
 * factor at the grid connection. The EMS sends it the station Q set-point.
 */
export default defineEquipment({
  type: 'svg',
  name: 'SVG / STATCOM (reactive power)',
  category: 'conversion',
  role: 'converter',
  description: 'A static var generator: a converter without a battery that gives or absorbs reactive power to support the grid voltage and keep the power factor at the grid connection.',
  params: {
    ratedMvar: { default: 5, min: 0.5, max: 200, unit: 'Mvar', label: 'Rated reactive power' },
    voltage: { default: 35000, min: 400, max: 66000, unit: 'V', label: 'Connection voltage' },
    eta: { default: 0.99, min: 0.95, max: 0.999, label: 'Efficiency' },
  },
  derive: (p) => ({ length: Math.max(4, Math.min(14, 3 + p.ratedMvar * 0.9)) }),
  size: (p) => [p.length + 3, 3.1, 3.0],
  center: (p) => [1.0, 1.55, 0],
  ports: (p) => [
    { id: 'ac', kind: 'ac', label: 'AC connection', voltage: p.voltage, ratedPowerMW: p.ratedMvar, position: [p.length / 2 + 2.3, 0.3, 0], normal: [0, -1, 0] },
    { id: 'data', kind: 'data', label: 'Control (EMS)', position: [-p.length / 2 - 0.05, 2.3, 0.6], normal: [-1, 0, 0] },
  ],
  electrical: (p) => ({ ratedMVA: p.ratedMvar, pMaxMW: 0, qMaxMvar: p.ratedMvar, eta: p.eta, needsStorage: false }),
  view: [-0.8, 0.5, 1],
  statusLamp: (p) => [-p.length / 2 - 0.04, 2.0, -0.4],
  nameplate: (p) => ({ position: [-p.length / 2 - 0.035, 2.4, 0], rotationY: -Math.PI / 2, size: [0.7, 0.16] }),
  summary: (s) => `${fmt(s.Q, 2)} Mvar`,
  live: (s, p) => [['Reactive power Q', fmt(s.Q, 3) + ' Mvar (' + fmt((Math.abs(s.Q) / p.ratedMvar) * 100, 0) + ' %)'], ['Losses', fmt(s.loss, 1) + ' kW'], ['State', !s.energized ? 'No grid voltage' : s.running ? 'Running' : 'Standby']],
  rated: (p) => [['Rating', '±' + fmt(p.ratedMvar, 1) + ' Mvar'], ['Voltage', fmtVoltage(p.voltage)]],
  build: {
    high(ctx, p) { draw(ctx, p, true); },
    medium(ctx, p) { draw(ctx, p, false); },
    low(ctx, p) {
      const L = p.length;
      ctx.pad(L + 0.4, 2.8);
      ctx.box(L, 2.6, 2.42, 0x6f8796, 0, 1.6, 0);
      for (const z of [-0.7, 0, 0.7]) ctx.cyl(0.4, 0.4, 1.0, 'lowGrey', L / 2 + 1.6, 1.4, z, { seg: 8 });
    },
  },
});

function draw(ctx, p, high) {
  const L = p.length;
  ctx.pad(L + 0.4, 2.8);
  ctx.box(L - 0.06, 2.6, 2.36, 0x6f8796, 0, 1.6, 0);
  ctx.box(L + 0.02, 0.1, 2.44, 'frame', 0, 2.95, 0);
  for (const x of [-L / 2 + 0.03, L / 2 - 0.03]) for (const z of [-1.16, 1.16]) ctx.rbox(0.14, 2.7, 0.14, 'frame', x, 1.6, z, { r: 0.02 });
  for (let k = 0; k < Math.max(2, Math.round(L / 1.5)); k++) ctx.box(0.9, 0.9, 0.012, 'vent', -L / 2 + 0.9 + k * 1.5, 1.9, 1.185, { uv: [1, 5] });
  // cooling fans on the roof
  for (let k = 0; k < Math.max(1, Math.round(L / 2.5)); k++) {
    const x = -L / 2 + 1.2 + k * 2.5;
    ctx.cyl(0.45, 0.45, 0.3, 'dark', x, 3.15, 0, { seg: 20 });
    if (high) ctx.cyl(0.4, 0.4, 0.01, 'vent', x, 3.31, 0, { seg: 20 });
  }
  // air-core reactors outside, on post insulators
  for (const z of [-0.8, 0, 0.8]) {
    const x = L / 2 + 1.6;
    ctx.bushing(0.6, 0.04, 0.09, 5, 'insulatorGrey', x, 0.2, z);
    ctx.cyl(0.36, 0.36, 0.9, 0x6f7f74, x, 1.25, z, { seg: 24, open: false });
    if (high) ctx.cyl(0.2, 0.2, 0.92, 'dark', x, 1.25, z, { seg: 16 });
  }
  ctx.plate(['SVG  ±' + fmt(p.ratedMvar, 1) + ' Mvar'], 0.7, 0.14, -L / 2 - 0.035, 2.0, 0.5, -Math.PI / 2, { bg: '#1d2329', fg: '#fff', center: true, border: false });
  ctx.sign(-L / 2 - 0.035, 1.5, 0.5, -Math.PI / 2, 0.2);
}
