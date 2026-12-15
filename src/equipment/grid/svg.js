import { defineEquipment } from '../../core/registry.js';
import { fmt, fmtVoltage, SQRT3, HZ } from '../../core/units.js';
import { electronicsCabinet, fanUnit, airCoreReactor } from '../subparts.js';

/**
 * STATCOM (static synchronous compensator; called SVG, static var generator, in some
 * markets; type id "svg"). A converter without a battery that
 * gives or absorbs reactive power (Q) to hold the grid voltage and the power
 * factor at the grid connection. The EMS sends it the station Q set-point.
 */
export default defineEquipment({
  type: 'svg',
  name: 'STATCOM (reactive power)',
  category: 'conversion',
  role: 'converter',
  description: 'A STATCOM (static synchronous compensator): a converter without a battery that gives or absorbs reactive power to support the grid voltage and keep the power factor at the grid connection.',
  params: {
    ratedMvar: { default: 5, min: 0.5, max: 200, unit: 'Mvar', label: 'Rated reactive power' },
    voltage: { default: 34500, min: 400, max: 66000, unit: 'V', label: 'Connection voltage' },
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
  parts: (p) => partsOf(p),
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
  ctx.plate(['STATCOM  ±' + fmt(p.ratedMvar, 1) + ' Mvar'], 0.7, 0.14, -L / 2 - 0.035, 2.0, 0.5, -Math.PI / 2, { bg: '#1d2329', fg: '#fff', center: true, border: false });
  ctx.sign(-L / 2 - 0.035, 1.5, 0.5, -Math.PI / 2, 0.2);
}

/* ---------- sub-devices ---------- */

const PH = ['Phase A', 'Phase B', 'Phase C'];

function partsOf(p) {
  const L = p.length;
  const x0 = -L / 2 + 1.0;
  const span = L - 1.4;
  const cw = Math.min(1.4, span / 3 - 0.12);
  const cells = Math.max(4, Math.min(24, Math.round((p.voltage / 1000) * 0.35)));
  const amps = (s) => (Math.abs(s.Q || 0) * 1e6) / (SQRT3 * p.voltage);
  const load = (s) => Math.min(1.2, Math.abs(s.Q || 0) / p.ratedMvar);
  const Ir = (p.ratedMvar * 1e6) / (SQRT3 * p.voltage);
  const Zb = (p.voltage * p.voltage) / (p.ratedMvar * 1e6);
  const Lr = (0.15 * Zb) / (2 * Math.PI * HZ);
  const cellV = Math.round(((p.voltage / SQRT3) * Math.SQRT2 * 1.1) / cells);
  const lossKW = p.ratedMvar * 1000 * (1 - p.eta);
  const nFans = Math.max(2, Math.round(L / 1.5));
  const rows = Math.min(10, cells);
  return [
    {
      id: 'controller', name: 'STATCOM controller', group: 'control',
      description: 'Measures the grid voltage and current at high speed and decides how much reactive power to give or absorb. It follows the Q set-point or voltage target from the EMS.',
      at: [-L / 2 + 0.5, 0.3, -0.6], size: [0.7, 2.0, 0.7],
      explode: [-1.2, 0, 0],
      build: (ctx) => electronicsCabinet(ctx, 0.7, 2.0, 0.7, { rows: 5, screen: true, screenName: 'Controller screen', names: ['Power supplies', 'Measurement board (fast sampling)', 'Main controller (DSP + FPGA)', 'Cell fiber interface', 'Communication (EMS, SCADA)'] }),
      live: (s, q, inst, station) => [
        ['Q set-point', fmt(s.Qcmd || 0, 3) + ' Mvar'],
        ['Q measured', fmt(s.Q || 0, 3) + ' Mvar'],
        ['Grid voltage', s.energized === false ? '0 kV' : fmtVoltage(p.voltage)],
        ['Grid frequency', station ? fmt(station.sim.f, 3) + ' Hz' : '—'],
        ['State', !s.energized ? 'No grid voltage' : s.running ? 'Running' : 'Standby'],
      ],
      specs: () => [
        ['Response time', '< 10 ms from 0 to full output'],
        ['Control modes', 'constant Q, voltage control, power factor control'],
        ['Processor', 'DSP + FPGA, fiber links to every cell'],
        ['Interfaces', 'IEC 61850 / Modbus TCP to the EMS'],
      ],
    },
    {
      id: 'power-modules', name: 'Power module chain', group: 'conversion', path: 1,
      description: 'One cabinet per phase. Each holds a chain of H-bridge cells (IGBTs and a DC capacitor) in series, so together they reach the grid voltage without a transformer. Switching them makes a voltage that leads or lags the grid, and so gives or absorbs reactive power.',
      at: PH.map((_, i) => [x0 + span * ((i + 0.5) / 3), 0.3, -0.55]), labels: PH, size: [cw, 2.2, 0.8],
      explode: PH.map(() => [0, 0, 1.6]),
      build: (ctx) => electronicsCabinet(ctx, cw, 2.2, 0.8, { rows, moduleMat: 'module', names: ['H-bridge power cell (4 IGBTs + DC capacitor)', ...Array(Math.max(0, rows - 2)).fill(''), 'Cell bypass switch'], fiber: true }),
      live: (s, q, inst, station, i) => [
        [PH[i] + ' current', fmt(amps(s), 1) + ' A'],
        ['H-bridge cells in series (model)', String(cells)],
        ['Cell DC voltage (model)', s.energized === false ? '0 V' : fmt(cellV * 0.95, 0) + ' V'],
        ['Mode', !s.running ? 'Not switching' : (s.Q || 0) >= 0 ? 'Capacitive (gives Q)' : 'Inductive (absorbs Q)'],
        ['Losses, this phase', fmt((s.loss || 0) / 3, 1) + ' kW'],
        ['Cell temperature (model)', fmt(35 + 35 * load(s) * load(s), 0) + ' °C'],
      ],
      specs: () => [
        ['Topology', 'cascaded H-bridge, star connected'],
        ['Cells per phase', `${cells} (+1 spare, bypassed when a cell fails)`],
        ['Cell rating (model)', `${cellV <= 1100 ? 1700 : cellV <= 2000 ? 3300 : cellV <= 3000 ? 4500 : 6500} V IGBTs, ${cellV} V DC`],
        ['Phase rating', fmt(p.ratedMvar / 3, 2) + ' Mvar, ' + fmt(Ir, 0) + ' A'],
      ],
    },
    {
      id: 'cooling', name: 'Cooling fans', group: 'cooling',
      description: 'Fans under the roof pull air through the power cells. Their speed follows the losses.',
      at: [0.3, 2.45, -0.55], size: [L * 0.7, 0.3, 0.6],
      explode: [0, 1.2, 0],
      build: (ctx) => fanUnit(ctx, L * 0.7, 0.3, 0.6, nFans),
      live: (s) => [['Fan speed (model)', fmt(s.running ? 30 + 70 * Math.min(1, load(s)) : 0, 0) + ' %'], ['Heat removed', fmt(s.loss || 0, 1) + ' kW'], ['Air outlet temperature (model)', fmt(30 + 12 * Math.min(1, load(s)), 0) + ' °C']],
      specs: () => [
        ['Fans', `${nFans} × axial, speed controlled`],
        ['Heat at rated output', fmt(lossKW, 0) + ' kW'],
        ['Air flow at full speed (model)', fmt(((lossKW * 1000) / (1.2 * 1005 * 15)) * 3600, 0) + ' m³/h'],
      ],
    },
    {
      id: 'reactor', name: 'Connection reactors', group: 'magnetic', path: 2,
      description: 'Air-core reactors outside, one per phase, between the converter and the grid. They limit the current ripple and let the converter push reactive current by setting its voltage a little above or below the grid voltage.',
      at: [-0.8, 0, 0.8].map((z) => [L / 2 + 1.6, 0.2, z]), labels: PH, size: [0.72, 1.5, 0.72],
      explode: [[0.4, 0, -1.0], [1.4, 0, 0], [0.4, 0, 1.0]],
      build: (ctx) => airCoreReactor(ctx),
      live: (s, q, inst, station, i) => [
        [PH[i] + ' current', fmt(amps(s), 1) + ' A'],
        ['Voltage across (model)', fmt(0.15 * load(s) * (p.voltage / SQRT3 / 1000), 2) + ' kV'],
        ['Losses (model)', fmt(lossKW * 0.1 * load(s) * load(s) / 3, 1) + ' kW'],
      ],
      specs: () => [
        ['Inductance (model)', fmt(Lr * 1000, 1) + ' mH (0.15 pu)'],
        ['Rated current', fmt(Ir, 0) + ' A'],
        ['Type', 'dry air-core, aluminum winding, outdoor'],
        ['Safety distance', 'magnetic field: keep steel and people 1.5 × diameter away'],
      ],
    },
  ];
}
