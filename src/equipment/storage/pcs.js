import { defineEquipment } from '../../core/registry.js';
import { fmt, fmtVoltage, SQRT3 } from '../../core/units.js';
import { cabinetDoors } from '../parts.js';

/**
 * PCS: power conversion system, a bidirectional inverter. DC from the battery
 * becomes three-phase AC (discharge) and back (charge).
 */
export default defineEquipment({
  type: 'pcs',
  name: 'PCS (bidirectional inverter)',
  category: 'conversion',
  role: 'converter',
  description: 'Converts battery DC to three-phase AC when discharging, and AC to DC when charging. It follows the P and Q set-points from the EMS and respects the power limits from the BMS.',
  params: {
    pMaxMW: { default: 2.5, min: 0.05, max: 8, unit: 'MW', label: 'Rated active power' },
    ratedMVA: { default: 2.75, min: 0.05, max: 9, unit: 'MVA', label: 'Rated apparent power' },
    acVoltage: { default: 690, min: 200, max: 1500, unit: 'V', label: 'AC voltage' },
    dcMin: { default: 1000, min: 200, max: 1500, unit: 'V', label: 'Lowest DC voltage' },
    dcMax: { default: 1500, min: 300, max: 2000, unit: 'V', label: 'Highest DC voltage' },
    eta: { default: 0.985, min: 0.9, max: 0.995, label: 'Efficiency at rated power' },
  },
  derive: (p) => ({ depth: Math.max(1.4, Math.min(5.5, 1.0 + p.ratedMVA * 0.72)) }),
  size: (p) => [1.5, 2.55, p.depth + 0.4],
  ports: (p) => [
    { id: 'dc', kind: 'dc', label: 'DC input', voltage: (p.dcMin + p.dcMax) / 2, range: [p.dcMin, p.dcMax], ratedPowerMW: p.pMaxMW, ratedCurrent: (p.pMaxMW * 1e6) / p.dcMin, position: [-0.6, 0.45, 0], normal: [-1, 0, 0] },
    { id: 'ac', kind: 'ac', label: 'AC output', voltage: p.acVoltage, ratedPowerMW: p.ratedMVA, position: [0.6, 0.45, 0], normal: [1, 0, 0] },
    { id: 'data', kind: 'data', label: 'Control (EMS)', position: [0.55, 2.0, -p.depth / 2 + 0.25], normal: [1, 0, 0] },
  ],
  electrical: (p) => ({ ratedMVA: p.ratedMVA, pMaxMW: p.pMaxMW, qMaxMvar: p.ratedMVA, eta: p.eta }),
  view: [-1, 0.55, 0.8],
  statusLamp: (p) => [-0.53, 2.25, p.depth / 2 - 0.2],
  nameplate: () => ({ position: [-0.515, 2.25, 0], rotationY: -Math.PI / 2, size: [0.6, 0.12] }),
  summary: (s) => `${fmt(s.P, 2)} MW`,
  live: (s, p) => [
    ['AC active power P', fmt(s.P, 3) + ' MW'],
    ['AC reactive power Q', fmt(s.Q, 3) + ' Mvar'],
    ['AC current', fmt((Math.hypot(s.P, s.Q) * 1e6) / (SQRT3 * p.acVoltage), 0) + ' A'],
    ['DC power', fmt(s.Pdc, 3) + ' MW'],
    ['Losses', fmt(s.loss, 1) + ' kW'],
    ['Limits (discharge / charge)', fmt(s.limD, 2) + ' / ' + fmt(s.limC, 2) + ' MW'],
    ['State', !s.energized ? 'No grid voltage' : s.limited ? 'Limited by battery' : s.running ? 'Running' : 'Standby'],
  ],
  rated: (p) => [
    ['Rating', fmt(p.pMaxMW, 2) + ' MW / ' + fmt(p.ratedMVA, 2) + ' MVA'],
    ['AC side', fmtVoltage(p.acVoltage) + ', 3 phase'],
    ['DC window', Math.round(p.dcMin) + '–' + Math.round(p.dcMax) + ' V'],
    ['Efficiency', fmt(p.eta * 100, 1) + ' %'],
  ],
  build: {
    high(ctx, p) { cabinet(ctx, p, true); },
    medium(ctx, p) { cabinet(ctx, p, false); },
    low(ctx, p) {
      ctx.pad(1.5, p.depth + 0.4, 0.16);
      ctx.box(1.0, 2.2, p.depth, 'lowGrey', 0, 1.28, 0);
      ctx.box(1.06, 0.08, p.depth + 0.06, 'lowDark', 0, 2.42, 0);
    },
  },
});

function cabinet(ctx, p, high) {
  const D = p.depth;
  ctx.pad(1.5, D + 0.4, 0.16);
  ctx.rbox(1.0, 2.2, D, 'cabinet', 0, 1.28, 0);
  ctx.rbox(1.08, 0.06, D + 0.08, 'dark', 0, 2.41, 0, { r: 0.02 });
  ctx.rbox(1.0, 0.12, D, 'dark', 0, 0.22, 0, { r: 0.01 });
  const n = Math.max(2, Math.round(D / 0.6));
  cabinetDoors(ctx, { fx: -0.5, dir: -1, y: 1.3, h: 2.0, z0: -D / 2 + 0.02, z1: D / 2 - 0.02, n });
  ctx.plate([`PCS ${fmt(p.pMaxMW, 1)} MW`], 0.6, 0.12, -0.535, 2.25, 0, -Math.PI / 2, { bg: '#1d2329', fg: '#fff', center: true, border: false });
  // side vents on the +x face
  for (let k = 0; k < Math.max(1, n - 1); k++) {
    const z = -D / 2 + ((k + 1) * D) / n;
    ctx.box(0.01, 0.5, 0.4, 'vent', 0.505, 1.9, z, { uv: [1, 3] });
  }
  // cable entry boxes on both sides
  ctx.rbox(0.1, 0.36, 0.5, 'dark', -0.55, 0.45, 0, { r: 0.015 });
  ctx.rbox(0.1, 0.36, 0.5, 'dark', 0.55, 0.45, 0, { r: 0.015 });
  if (high) {
    // HMI screen and sign on the first door, roof fans
    ctx.rbox(0.03, 0.28, 0.36, 'dark', -0.54, 1.55, -D / 2 + D / n / 2, { r: 0.01 });
    ctx.box(0.01, 0.2, 0.28, 'screen', -0.556, 1.55, -D / 2 + D / n / 2);
    ctx.sign(-0.536, 1.95, D / 2 - D / n / 2, -Math.PI / 2, 0.14);
    for (let k = 0; k < Math.max(1, Math.round(D / 1.2)); k++) {
      const z = -D / 2 + (k + 0.5) * (D / Math.max(1, Math.round(D / 1.2)));
      ctx.cyl(0.22, 0.22, 0.12, 'dark', 0.1, 2.5, z, { seg: 20 });
      ctx.cyl(0.18, 0.18, 0.01, 'vent', 0.1, 2.565, z, { seg: 20 });
    }
    for (const [x, z, m] of [[-0.62, 0.12, 'cableDC'], [-0.62, -0.12, 'black'], [0.62, -0.15, 'black'], [0.62, 0, 'black'], [0.62, 0.15, 'black']]) ctx.cyl(0.045, 0.045, 0.06, m, x, 0.45, z, { rz: Math.PI / 2, seg: 12 });
  }
}
