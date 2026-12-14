import { defineEquipment } from '../../core/registry.js';
import { fmt, fmtVoltage, SQRT3, stdAmps, HZ } from '../../core/units.js';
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
const idc = (s) => (vdcOf(s) > 1 ? (Math.abs(s.Pdc || 0) * 1e6) / vdcOf(s) : 0);

/** Rated values of the sub-devices (simple engineering rules, marked "model" where they are estimates). */
export function pcsRatings(p) {
  const Idc = (p.pMaxMW * 1e6) / p.dcMin;
  const Iac = (p.ratedMVA * 1e6) / (SQRT3 * p.acVoltage);
  const Zb = (p.acVoltage * p.acVoltage) / (p.ratedMVA * 1e6);
  const w = 2 * Math.PI * HZ;
  const L1 = (0.08 * Zb) / w; // inverter-side reactor, 0.08 pu
  const L2 = (0.04 * Zb) / w; // grid side (transformer leakage), 0.04 pu
  const Cf = 0.05 / (Zb * w); // filter capacitor, 0.05 pu (star)
  const Cdc = 5e-3 * p.pMaxMW; // DC link, about 5 mF per MW
  const ipk = Iac * Math.SQRT2 * 1.2;
  const par = Math.max(1, Math.ceil(ipk / 3600));
  const modA = stdAmps(ipk / par);
  const lossKW = p.pMaxMW * 1000 * (1 - p.eta);
  return {
    Idc, Iac, L1, L2, Cf, Cdc, lossKW,
    swA: stdAmps(Idc * 1.1),
    fuseA: stdAmps(Idc * 1.25),
    acbA: stdAmps(Iac * 1.1),
    vces: p.dcMax <= 900 ? 1200 : p.dcMax <= 1200 ? 1700 : 2300,
    modA,
    par,
    fres: 1 / (2 * Math.PI * Math.sqrt(((L1 * L2) / (L1 + L2)) * Cf)),
    airflow: (lossKW * 1000) / (1.2 * 1005 * 15) * 3600,
    fans: Math.max(2, Math.round(p.depth / 0.8)),
  };
}

function partsOf(p) {
  const S = sections(p);
  const y = 0.32;
  const x = 0.02;
  const Sn = p.ratedMVA;
  const R = pcsRatings(p);
  const load = (s) => Math.min(1.2, Math.hypot(s.P || 0, s.Q || 0) / Sn);
  const ws = S['dc-switch'].w;
  const wc = Math.min(0.5, ws);
  return [
    {
      id: 'dc-switch', name: 'DC switch and fuses', group: 'protection', path: 1,
      description: 'Fused DC switch-disconnector at the battery input. The fuses clear a short circuit; the switch isolates the PCS from the battery for maintenance.',
      at: [x, y, S['dc-switch'].z], rot: -90, size: [ws, 1.0, 0.5],
      build: (ctx) => dcSwitch(ctx, ws, 1.0, 0.5, { plate: [`DC ${Math.round(p.dcMax)} V`, `${R.swA} A`] }),
      live: (s) => [
        ['DC voltage', fmt(vdcOf(s), 0) + ' V'],
        ['DC current', fmt(idc(s), 0) + ' A'],
        ['Fuse loading', fmt((idc(s) / R.fuseA) * 100, 0) + ' % of ' + R.fuseA + ' A'],
        ['Switch', s.energized === false ? 'open' : 'closed'],
      ],
      specs: () => [
        ['Rated voltage', `DC ${Math.round(p.dcMax)} V`],
        ['Rated current', `${R.swA} A`],
        ['Fuses', `2 × ${R.fuseA} A (DC+ and DC−), class aR`],
        ['Short-circuit rating', '50 kA with the fuses'],
        ['Highest battery current', fmt(R.Idc, 0) + ' A at ' + Math.round(p.dcMin) + ' V'],
      ],
    },
    {
      id: 'dc-link', name: 'DC-link capacitors', group: 'conversion', path: 2,
      description: 'Film capacitors that hold the DC voltage steady while the IGBTs switch thousands of times per second. They supply the fast current pulses the battery cables cannot.',
      at: [x, y, S['dc-link'].z], rot: -90, size: [S['dc-link'].w, 0.75, 0.6],
      build: (ctx) => capacitorBank(ctx, S['dc-link'].w, 0.75, 0.6, 3, { plate: [`${fmt(R.Cdc * 1000, 1)} mF`, `DC ${Math.round(p.dcMax * 1.1)} V`] }),
      live: (s) => [
        ['DC-link voltage', fmt(vdcOf(s), 0) + ' V'],
        ['Energy stored now', fmt((0.5 * R.Cdc * vdcOf(s) * vdcOf(s)) / 1000, 1) + ' kJ'],
        ['Voltage ripple (model)', s.running ? fmt(0.4 + 0.5 * load(s), 1) + ' %' : '0 %'],
        ['Ripple current (model)', fmt(0.3 * idc(s), 0) + ' A'],
        ['DC power through', fmt(s.Pdc || 0, 3) + ' MW'],
      ],
      specs: () => [
        ['Capacitance (model)', fmt(R.Cdc * 1000, 1) + ' mF (about 5 mF per MW)'],
        ['Rated voltage', `DC ${Math.round(p.dcMax * 1.1)} V`],
        ['Capacitors', '6 metallised-film cans in parallel'],
        ['Energy at the highest DC voltage', fmt((0.5 * R.Cdc * p.dcMax * p.dcMax) / 1000, 1) + ' kJ'],
        ['Life (model)', '100 000 h at 70 °C'],
      ],
    },
    {
      id: 'igbt', name: 'IGBT power modules', group: 'conversion', path: 3,
      description: 'Three phase legs of IGBT switches on a heat sink. Switching on and off with pulse-width modulation, they turn DC into three-phase AC (discharge) or AC into DC (charge). Most PCS losses are here.',
      at: [x, y, S.igbt.z], rot: -90, size: [S.igbt.w, 1.5, 0.7],
      labels: ['IGBT stack'],
      build: (ctx) => igbtStack(ctx, S.igbt.w, 1.5, 0.7, 3),
      live: (s, q) => {
        const k = load(s);
        return [
          ['Phase current (peak)', fmt(iac(s, q) * Math.SQRT2, 0) + ' A'],
          ['Switching frequency (model)', '3 kHz'],
          ['Losses in the modules (model)', fmt((s.loss || 0) * 0.7, 1) + ' kW'],
          ['Junction temperature (model)', fmt(45 + 65 * k * k, 0) + ' °C (limit 150 °C)'],
          ['Heat sink temperature (model)', fmt(35 + 30 * k * k, 0) + ' °C'],
          ['Mode', !s.running ? 'Not switching' : (s.P || 0) >= 0 ? 'Inverter (DC → AC)' : 'Rectifier (AC → DC)'],
        ];
      },
      specs: () => [
        ['Topology', '2-level, 3 phase legs (6 switches)'],
        ['IGBT modules', `${6 * R.par} × ${R.vces} V / ${R.modA} A`],
        ['Rated AC current', fmt(R.Iac, 0) + ' A rms'],
        ['Switching frequency', '3 kHz (PWM)'],
        ['Cooling', 'forced air through aluminium heat sinks'],
      ],
    },
    {
      id: 'lcl-filter', name: 'LCL filter', group: 'conversion', path: 4,
      description: 'Reactors and capacitors that smooth the switched voltage into a clean sine wave, so the current to the grid has few harmonics.',
      at: [x, y, S['lcl-filter'].z], rot: -90, size: [S['lcl-filter'].w, 0.9, 0.45],
      build: (ctx) => reactor3(ctx, S['lcl-filter'].w, 0.9, 0.45, { caps: true }),
      live: (s, q) => {
        const k = load(s);
        return [
          ['AC current', fmt(iac(s, q), 0) + ' A'],
          ['Current distortion THD (model)', s.running ? fmt(1.2 + 1.5 * (1 - Math.min(1, k)), 1) + ' %' : '—'],
          ['Capacitor current', fmt(s.energized === false ? 0 : (q.acVoltage / SQRT3) * 2 * Math.PI * HZ * R.Cf, 0) + ' A'],
          ['Reactor temperature (model)', fmt(40 + 60 * k * k, 0) + ' °C'],
          ['Losses (model)', fmt((s.loss || 0) * 0.15, 1) + ' kW'],
        ];
      },
      specs: () => [
        ['Inverter-side reactor (model)', fmt(R.L1 * 1e6, 0) + ' µH (0.08 pu)'],
        ['Filter capacitors (model)', fmt(R.Cf * 1e6, 0) + ' µF per phase (0.05 pu)'],
        ['Resonance (model)', fmt(R.fres, 0) + ' Hz, damped'],
        ['Rated current', fmt(R.Iac, 0) + ' A'],
        ['Insulation class', 'H (180 °C)'],
      ],
    },
    {
      id: 'ac-breaker', name: 'AC circuit breaker', group: 'protection', path: 5, breaker: 'ac',
      description: 'Connects the PCS to the step-up transformer and trips on overcurrent or a fault inside the PCS.',
      at: [x, 0.95, S['ac-breaker'].z], rot: -90, size: [S['ac-breaker'].w, 0.8, 0.5],
      build: (ctx) => airBreaker(ctx, S['ac-breaker'].w, 0.8, 0.5, { plate: [`ACB ${Math.round(p.acVoltage)} V`, `${R.acbA} A  65 kA`] }),
      live: (s, q) => [
        ['State', s.energized === false ? 'open (no grid voltage)' : 'closed'],
        ['AC current', fmt(iac(s, q), 0) + ' A'],
        ['Loading', fmt((iac(s, q) / R.acbA) * 100, 0) + ' % of ' + R.acbA + ' A'],
        ['Trip unit', iac(s, q) > R.acbA ? 'long-time pick-up' : 'healthy, no pick-up'],
      ],
      specs: () => [
        ['Rated voltage', fmtVoltage(p.acVoltage) + ' AC'],
        ['Rated current', R.acbA + ' A (withdrawable air breaker)'],
        ['Breaking capacity', '65 kA'],
        ['Trip unit', 'electronic L-S-I (long, short, instantaneous)'],
        ['Settings (model)', 'Ir = ' + fmt(R.Iac * 1.05, 0) + ' A, Isd = ' + fmt(R.Iac * 4, 0) + ' A'],
      ],
    },
    {
      id: 'controller', name: 'PCS controller', group: 'control',
      description: 'Control boards with a signal processor: they follow the P and Q set-points from the EMS, respect the BMS limits, run the PWM, and watch voltages, currents and temperatures.',
      at: [x, 1.45, S['dc-switch'].z], rot: -90, size: [wc, 0.75, 0.35],
      build: (ctx) => electronicsCabinet(ctx, wc, 0.75, 0.35, { rows: 3, names: ['Power supply and I/O board', 'Control board (DSP + FPGA)', 'Communication (EMS, BMS)'] }),
      live: (s, q, inst, station) => [
        ['P set-point', fmt(s.Pcmd || 0, 3) + ' MW'],
        ['Q set-point', fmt(s.Qcmd || 0, 3) + ' Mvar'],
        ['Limits (discharge / charge)', fmt(s.limD || 0, 2) + ' / ' + fmt(s.limC || 0, 2) + ' MW'],
        ['Grid frequency (PLL)', station ? fmt(station.sim.f, 3) + ' Hz' : '—'],
        ['State', !s.energized ? 'No grid voltage' : s.limited ? 'Limited by battery' : s.running ? 'Running' : 'Standby'],
      ],
      specs: () => [
        ['Processor', 'DSP + FPGA'],
        ['Current loop', '100 µs cycle'],
        ['Grid functions', 'P / Q control, frequency droop, ride-through (LVRT / HVRT)'],
        ['Interfaces', 'Modbus TCP / IEC 61850 to the EMS, CAN to the BMS'],
      ],
    },
    {
      id: 'cooling', name: 'Cooling fans', group: 'cooling',
      description: 'Fans pull air through the heat sinks and push the heat out of the roof. Their speed follows the losses.',
      at: [x, 2.12, 0], rot: -90, size: [p.depth * 0.8, 0.2, 0.6],
      build: (ctx) => fanUnit(ctx, p.depth * 0.8, 0.2, 0.6, R.fans),
      live: (s) => {
        const sp = s.running ? 30 + 70 * Math.min(1, load(s)) : 0;
        return [
          ['Fan speed (model)', fmt(sp, 0) + ' %'],
          ['Air flow (model)', fmt((R.airflow * sp) / 100, 0) + ' m³/h'],
          ['Heat removed', fmt(s.loss || 0, 1) + ' kW'],
          ['Air outlet temperature (model)', fmt(30 + 15 * Math.min(1, load(s)), 0) + ' °C'],
        ];
      },
      specs: () => [
        ['Fans', `${R.fans} × axial, EC motors`],
        ['Air flow at full speed (model)', fmt(R.airflow, 0) + ' m³/h'],
        ['Heat at rated power', fmt(R.lossKW, 1) + ' kW'],
        ['Control', 'speed follows the heat-sink temperature'],
      ],
    },
  ];
}
