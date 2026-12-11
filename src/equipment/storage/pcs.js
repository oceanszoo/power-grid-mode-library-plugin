import { defineEquipment } from '../../core/registry.js';
import { fmt, fmtVoltage, SQRT3 } from '../../core/units.js';
import { cabinetDoors } from '../parts.js';
import { dcSwitch, capacitorBank, igbtStack, reactor3, airBreaker, electronicsCabinet, fanUnit } from '../subparts.js';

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
  parts: (p) => partsOf(p),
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

/* ---------- sub-devices ---------- */

const SECTIONS = [['dc-switch', 0.15], ['dc-link', 0.17], ['igbt', 0.28], ['lcl-filter', 0.24], ['ac-breaker', 0.16]];

function sections(p) {
  const out = {};
  let z = -p.depth / 2;
  for (const [id, f] of SECTIONS) {
    const l = f * p.depth;
    out[id] = { z: z + l / 2, w: Math.max(0.12, l - 0.06) };
    z += l;
  }
  return out;
}

const vdcOf = (s) => (s.storages && s.storages[0] && s.storages[0].state ? s.storages[0].state.Vdc : 0) || 0;
const iac = (s, p) => (Math.hypot(s.P || 0, s.Q || 0) * 1e6) / (SQRT3 * p.acVoltage);

function partsOf(p) {
  const S = sections(p);
  const y = 0.32;
  const x = 0.02;
  const Sn = p.ratedMVA;
  return [
    {
      id: 'dc-switch', name: 'DC switch and fuses', group: 'protection', path: 1,
      description: 'Fused DC switch-disconnector at the battery input. The fuses clear a short circuit; the switch isolates the PCS from the battery for maintenance.',
      at: [x, y, S['dc-switch'].z], rot: -90, size: [S['dc-switch'].w, 1.0, 0.5],
      build: (ctx) => dcSwitch(ctx, S['dc-switch'].w, 1.0, 0.5),
      live: (s) => [['DC voltage', fmt(vdcOf(s), 0) + ' V'], ['DC current', fmt(vdcOf(s) > 1 ? (Math.abs(s.Pdc || 0) * 1e6) / vdcOf(s) : 0, 0) + ' A'], ['Switch', s.energized === false ? 'open' : 'closed']],
    },
    {
      id: 'dc-link', name: 'DC-link capacitors', group: 'conversion', path: 2,
      description: 'Film capacitors that hold the DC voltage steady while the IGBTs switch thousands of times per second. They supply the fast current pulses the battery cables cannot.',
      at: [x, y, S['dc-link'].z], rot: -90, size: [S['dc-link'].w, 0.75, 0.6],
      build: (ctx) => capacitorBank(ctx, S['dc-link'].w, 0.75, 0.6, 3),
      live: (s) => [['DC-link voltage', fmt(vdcOf(s), 0) + ' V'], ['Voltage ripple (model)', '< 1 %'], ['DC power through', fmt(s.Pdc || 0, 3) + ' MW']],
    },
    {
      id: 'igbt', name: 'IGBT power modules', group: 'conversion', path: 3,
      description: 'Three phase legs of IGBT switches on a heat sink. Switching on and off with pulse-width modulation, they turn DC into three-phase AC (discharge) or AC into DC (charge). Most PCS losses are here.',
      at: [x, y, S.igbt.z], rot: -90, size: [S.igbt.w, 1.5, 0.7],
      labels: ['IGBT stack'],
      build: (ctx) => igbtStack(ctx, S.igbt.w, 1.5, 0.7, 3),
      live: (s) => {
        const k = Math.min(1.2, Math.hypot(s.P || 0, s.Q || 0) / Sn);
        return [['Switching frequency (model)', '3 kHz'], ['Losses in the modules (model)', fmt((s.loss || 0) * 0.7, 1) + ' kW'], ['Junction temperature (model)', fmt(45 + 65 * k * k, 0) + ' °C'], ['Mode', !s.running ? 'Not switching' : (s.P || 0) >= 0 ? 'Inverter (DC → AC)' : 'Rectifier (AC → DC)']];
      },
    },
    {
      id: 'lcl-filter', name: 'LCL filter', group: 'conversion', path: 4,
      description: 'Reactors and capacitors that smooth the switched voltage into a clean sine wave, so the current to the grid has few harmonics.',
      at: [x, y, S['lcl-filter'].z], rot: -90, size: [S['lcl-filter'].w, 0.9, 0.45],
      build: (ctx) => reactor3(ctx, S['lcl-filter'].w, 0.9, 0.45, { caps: true }),
      live: (s, q) => [['AC current', fmt(iac(s, q), 0) + ' A'], ['Current distortion THD (model)', '< 3 %'], ['Losses (model)', fmt((s.loss || 0) * 0.15, 1) + ' kW']],
    },
    {
      id: 'ac-breaker', name: 'AC circuit breaker', group: 'protection', path: 5, breaker: 'ac',
      description: 'Connects the PCS to the step-up transformer and trips on overcurrent or a fault inside the PCS.',
      at: [x, 0.95, S['ac-breaker'].z], rot: -90, size: [S['ac-breaker'].w, 0.8, 0.5],
      build: (ctx) => airBreaker(ctx, S['ac-breaker'].w, 0.8, 0.5),
      live: (s, q) => [['State', s.energized === false ? 'open (no grid voltage)' : 'closed'], ['AC current', fmt(iac(s, q), 0) + ' A'], ['Rated current', fmt((q.ratedMVA * 1e6) / (SQRT3 * q.acVoltage), 0) + ' A']],
    },
    {
      id: 'controller', name: 'PCS controller', group: 'control',
      description: 'Control boards with a signal processor: they follow the P and Q set-points from the EMS, respect the BMS limits, run the PWM, and watch voltages, currents and temperatures.',
      at: [x, 1.45, S['dc-switch'].z], rot: -90, size: [Math.min(0.5, S['dc-switch'].w), 0.75, 0.35],
      build: (ctx) => electronicsCabinet(ctx, Math.min(0.5, S['dc-switch'].w), 0.75, 0.35, { rows: 3 }),
      live: (s) => [['P set-point', fmt(s.Pcmd || 0, 3) + ' MW'], ['Q set-point', fmt(s.Qcmd || 0, 3) + ' Mvar'], ['Limits (discharge / charge)', fmt(s.limD || 0, 2) + ' / ' + fmt(s.limC || 0, 2) + ' MW'], ['State', !s.energized ? 'No grid voltage' : s.limited ? 'Limited by battery' : s.running ? 'Running' : 'Standby']],
    },
    {
      id: 'cooling', name: 'Cooling fans', group: 'cooling',
      description: 'Fans pull air through the heat sinks and push the heat out of the roof. Their speed follows the losses.',
      at: [x, 2.12, 0], rot: -90, size: [p.depth * 0.8, 0.2, 0.6],
      build: (ctx) => fanUnit(ctx, p.depth * 0.8, 0.2, 0.6, Math.max(2, Math.round(p.depth / 0.8))),
      live: (s) => [['Fan speed (model)', fmt(s.running ? 30 + 70 * Math.min(1, Math.hypot(s.P || 0, s.Q || 0) / Sn) : 0, 0) + ' %'], ['Heat removed', fmt(s.loss || 0, 1) + ' kW']],
    },
  ];
}
