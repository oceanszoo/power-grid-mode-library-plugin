import { defineEquipment } from '../../core/registry.js';
import { fmt, fmtVoltage, SQRT3, umOf, bilOf, vtRatio } from '../../core/units.js';
import { sf6Pole, breakerDrive, ctHead, cvtColumn, hvDisconnector, arresterOnSupport, kiosk, drawParts } from '../subparts.js';

/**
 * High-voltage switchyard bay (outdoor, air-insulated): the line–transformer
 * bay between the main transformer and the grid line. From the transformer
 * side: surge arresters, disconnector with grounding switch, SF6 circuit
 * breaker, current transformers, line disconnector with grounding switch and
 * capacitor voltage transformers. Ports: "tx" (to the main transformer, with
 * the breaker) and "line" (to the grid line gantry).
 */
export default defineEquipment({
  type: 'hv-bay',
  name: 'HV switchyard bay',
  category: 'switching',
  role: 'bus',
  open: true,
  description: 'The outdoor high-voltage bay between the main transformer and the grid line: an SF6 circuit breaker that can switch and clear faults, disconnectors with grounding switches for a visible gap, current and voltage transformers for protection and metering, and surge arresters.',
  params: {
    voltage: { default: 138000, min: 34500, max: 550000, unit: 'V', label: 'Rated voltage' },
    ratedCurrent: { default: 2000, options: [1250, 2000, 3150, 4000], unit: 'A', label: 'Breaker rated current' },
    breakingKA: { default: 40, options: [31.5, 40, 50, 63], unit: 'kA', label: 'Breaking current' },
    ctPrimary: { default: 600, min: 50, max: 5000, unit: 'A', label: 'CT primary current' },
  },
  derive: (p) => {
    const kv = p.voltage / 1000;
    const g = {
      kv,
      ph: Math.max(1.5, 0.5 + kv * 0.0155),
      hs: 2.2 + kv * 0.0025,
      dx: Math.max(3.2, 1.8 + kv * 0.019),
      hp: 0.6 + kv * 0.0095,
      hi: 0.9 + kv * 0.0115,
      hct: 0.6 + kv * 0.008,
      hcv: 0.6 + kv * 0.0125,
      ha: 0.4 + kv * 0.0085,
      span: 0.8 + kv * 0.011,
    };
    g.xs = [0, 1, 2, 3, 4, 5].map((i) => (i - 2.5) * g.dx);
    g.tops = [
      g.hs + g.ha + 0.05, // arrester
      g.hs + 0.35 + g.hp, // transformer-side disconnector
      g.hs + 0.58 + g.hi, // breaker
      g.hs + 0.71 + g.hct, // CT
      g.hs + 0.35 + g.hp, // line disconnector
      g.hs - 0.3 + 0.88 + g.hcv, // CVT
    ];
    g.H = Math.max(...g.tops) + 0.4;
    g.L = 5 * g.dx + 2.4;
    return g;
  },
  size: (p) => [p.L, p.H, 2 * p.ph + 2.4],
  center: (p) => [0, p.H / 2, -0.7],
  ports: (p) => [
    { id: 'tx', kind: 'ac', label: 'Transformer side (breaker)', voltage: p.voltage, ratedCurrent: p.ratedCurrent, position: [p.xs[0] - 0.9, p.tops[0] + 0.4, 0], normal: [-1, 0, 0] },
    { id: 'line', kind: 'ac', label: 'Line side', voltage: p.voltage, ratedCurrent: p.ratedCurrent, position: [p.xs[5] + 0.9, p.tops[5] + 0.3, 0], normal: [1, 0, 0] },
  ],
  breakers: () => ['tx'],
  view: [0.4, 0.55, 1],
  statusLamp: (p) => [p.xs[2], 1.55, -(p.ph + 1.4) + 0.31],
  labelHeight: (p) => p.H + 1.0,
  summary: (s, p) => `${fmt(amps(s, p), 0)} A`,
  live: (s, p, inst, station) => [
    ['Circuit breaker', breakerState(inst, station)],
    ['Current', fmt(amps(s, p), 1) + ' A'],
    ['Active power P', fmt(s.P || 0, 3) + ' MW'],
    ['Reactive power Q', fmt(s.Q || 0, 3) + ' Mvar'],
    ['Voltage', s.energized === false ? '0 kV' : fmtVoltage(p.voltage)],
  ],
  rated: (p) => [['Voltage', fmtVoltage(p.voltage)], ['Breaker', `${p.ratedCurrent} A, ${p.breakingKA} kA, SF6`], ['CT ratio', `${p.ctPrimary}/5 A`]],
  parts: (p) => partsOf(p),
  build: {
    high(ctx, p) { drawParts(ctx, p, partsOf(p)); },
    medium(ctx, p) { drawParts(ctx, p, partsOf(p)); },
    low(ctx, p) { drawParts(ctx, p, partsOf(p)); },
  },
});

const PH = ['Phase A', 'Phase B', 'Phase C'];
const amps = (s, p) => {
  const port = s.ports?.tx || s.ports?.line;
  if (port && Number.isFinite(port.I)) return Math.abs(port.I);
  return (Math.hypot(s.P || 0, s.Q || 0) * 1e6) / (SQRT3 * p.voltage);
};
const closed = (inst, station) => !station || !inst || station.sim.isBreakerClosed(inst.id, 'tx');
const breakerState = (inst, station) => (closed(inst, station) ? 'closed' : 'open');

function partsOf(p) {
  const zs = [-p.ph, 0, p.ph];
  const kv = p.kv;
  const ue = fmtVoltage(p.voltage / SQRT3);
  const phaseAt = (x, y = 0) => zs.map((z) => [x, y, z]);
  const cur = (s) => fmt(amps(s, p), 1) + ' A';
  const zc = -(p.ph + 1.4);
  const um = umOf(p.voltage);
  const umk = fmt(um / 1000, 1);
  const bil = bilOf(um);
  const k = (s) => Math.min(1.2, amps(s, p) / p.ratedCurrent);
  const disc = () => [
    ['Rated voltage', 'max. ' + umk + ' kV, BIL ' + bil + ' kV'],
    ['Rated current', p.ratedCurrent + ' A'],
    ['Short-time current', p.breakingKA + ' kA for 3 s'],
    ['Type', 'double-side break (center break), horizontal'],
    ['Drive', 'motor, 125 V DC, with manual crank and interlocks'],
  ];
  return [
    {
      id: 'arrester', name: 'Surge arresters', group: 'protection',
      description: 'Metal-oxide arresters next to the main transformer, one per phase. At normal voltage they are insulators; a lightning or switching surge makes them conduct to ground, so the surge never reaches the transformer windings. The counter at the base records each operation.',
      at: phaseAt(p.xs[0]), labels: PH, size: [0.5, p.tops[0], 0.5],
      explode: zs.map((z) => [-1.2, 0, z * 0.2]),
      build: (ctx) => arresterOnSupport(ctx, p.hs, p.ha),
      live: (s) => [['Voltage across (phase to ground)', s.energized === false ? '0 kV' : ue], ['Leakage current (model)', '0.4 mA (resistive 0.08 mA)'], ['Operations counted', '0']],
      specs: () => [
        ['Rated voltage Ur', fmt(kv * 0.93, 0) + ' kV'],
        ['Continuous voltage Uc', fmt(kv * 0.73, 0) + ' kV'],
        ['Nominal discharge current', '10 kA (8/20 µs)'],
        ['Residual voltage at 10 kA (model)', fmt(kv * 2.4, 0) + ' kV, below the BIL ' + bil + ' kV'],
        ['Housing', 'silicone polymer, metal-oxide varistor column inside'],
      ],
    },
    {
      id: 'tx-disconnector', name: 'Transformer disconnector and grounding switch', group: 'switching', path: 3,
      description: 'Two rotating post insulators carry a blade: when they turn, the blade swings open and leaves a visible air gap. It may only move when the breaker is open (interlock). The red grounding blade connects the transformer side to ground for safe maintenance.',
      at: phaseAt(p.xs[1]), labels: PH, size: [p.span + 0.5, p.tops[1], 0.5],
      explode: zs.map(() => [0, 0.9, 0]),
      build: (ctx) => hvDisconnector(ctx, p.hs, p.span, p.hp, { earth: 'left' }),
      live: (s, q, inst, station) => [['Disconnector', 'closed'], ['Grounding switch', 'open'], ['Interlock', closed(inst, station) ? 'locked: the breaker is closed' : 'free: the breaker is open'], ['Current', cur(s)], ['Contact temperature (model)', fmt(30 + 30 * k(s) * k(s), 0) + ' °C']],
      specs: disc,
    },
    {
      id: 'breaker', name: 'SF6 circuit breaker', group: 'switching', path: 2, breaker: 'tx',
      description: 'The only device in the bay that can interrupt load current and short-circuit current. Each pole has an interrupter filled with SF6 gas: when the contacts part, the gas blows out the arc at the next current zero. Protection relays open it in about 50 ms after a fault.',
      at: phaseAt(p.xs[2]), labels: PH, size: [0.6, p.tops[2], 0.6],
      explode: zs.map(() => [0, 1.0, 0]),
      view: [0.3, 0.45, 1],
      build: (ctx) => sf6Pole(ctx, p.hs, p.hi),
      live: (s, q, inst, station) => [['State', breakerState(inst, station)], ['Current', cur(s)], ['Loading', fmt(k(s) * 100, 0) + ' % of ' + p.ratedCurrent + ' A'], ['SF6 pressure (20 °C)', '0.60 MPa (alarm 0.55, lock-out 0.50)'], ['Contact wear (model)', '3 % of life'], ['Opening time', '≈ 30 ms']],
      specs: () => [
        ['Rated voltage', 'max. ' + umk + ' kV, BIL ' + bil + ' kV'],
        ['Rated current', p.ratedCurrent + ' A'],
        ['Breaking current', p.breakingKA + ' kA (short circuit)'],
        ['Interrupter', 'self-blast SF6, one break per pole'],
        ['Operating sequence', 'O – 0.3 s – CO – 3 min – CO'],
        ['Break time', '≤ 3 cycles (50 ms at 60 Hz)'],
      ],
    },
    {
      id: 'mechanism', name: 'Breaker operating mechanism', group: 'control',
      description: 'A spring mechanism in the cabinet stores the energy for a fast open–close–open sequence. One drive moves all three poles through the linkage rod. A motor recharges the spring after each operation.',
      at: [p.xs[2], 0, 0], size: [0.7, p.hs + 0.3, 2 * p.ph],
      explode: [0, 0, 0],
      build: (ctx) => breakerDrive(ctx, p.hs, p.ph),
      live: (s, q, inst, station) => [['Spring', 'charged'], ['Position', breakerState(inst, station)], ['Control', 'remote (from the protection and SCADA)'], ['Operations counted (model)', '412'], ['Heater', 'on (prevents condensation)']],
      specs: () => [
        ['Type', 'spring mechanism, motor charged'],
        ['Spring charging time', '< 15 s'],
        ['Supply', '125 V DC motor and coils'],
        ['Coils', '1 closing, 2 trip coils (separate circuits)'],
        ['Mechanical life', '10 000 operations'],
      ],
    },
    {
      id: 'ct', name: 'Current transformers', group: 'measurement', path: 1,
      description: `Oil-filled current transformers: the line conductor passes through the head on top. Several secondary cores give ${p.ctPrimary}/5 A copies of the current: protection cores (C800) for the relays and an accurate core (IEEE C57.13 metering class 0.3B-1.8) for the revenue meter.`,
      at: phaseAt(p.xs[3]), labels: PH, size: [0.7, p.tops[3], 0.5],
      explode: zs.map(() => [0.6, 0.9, 0]),
      build: (ctx) => ctHead(ctx, p.hs, p.hct),
      live: (s) => [['Primary current', cur(s)], ['Ratio', `${p.ctPrimary}/5 A`], ['Secondary current', fmt((5 * amps(s, p)) / p.ctPrimary, 3) + ' A'], ['Loading', fmt((amps(s, p) / p.ctPrimary) * 100, 0) + ' % of the rated primary'], ['Cores', 'C800 (protection), 0.3B-1.8 (metering)']],
      specs: () => [
        ['Ratio', `${p.ctPrimary}/5 A (several secondary cores)`],
        ['Protection cores', '3 × C800 (IEEE C57.13)'],
        ['Metering core', '0.3 B-0.5 (revenue meter)'],
        ['Insulation', 'oil and paper, Um ' + umk + ' kV, BIL ' + bil + ' kV'],
        ['Short-time current', p.breakingKA + ' kA for 3 s'],
      ],
    },
    {
      id: 'line-disconnector', name: 'Line disconnector and grounding switch', group: 'switching', path: 4,
      description: 'Isolates the bay from the line with a visible gap. Its grounding switch grounds the line side before anyone works on the line; it is interlocked with the breaker and with the voltage on the line.',
      at: phaseAt(p.xs[4]), labels: PH, size: [p.span + 0.5, p.tops[4], 0.5],
      explode: zs.map(() => [0, 0.9, 0]),
      build: (ctx) => hvDisconnector(ctx, p.hs, p.span, p.hp, { earth: 'right' }),
      live: (s, q, inst, station) => [['Disconnector', 'closed'], ['Grounding switch', 'open'], ['Line voltage', s.energized === false ? '0 kV' : fmtVoltage(p.voltage)], ['Current', cur(s)], ['Contact temperature (model)', fmt(30 + 30 * k(s) * k(s), 0) + ' °C']],
      specs: disc,
    },
    {
      id: 'cvt', name: 'Capacitor voltage transformers', group: 'measurement', path: 5,
      description: `A capacitor divider in the porcelain column and an electromagnetic unit in the base turn ${ue} into ${fmt(120 / SQRT3, 1)} V for protection, metering and synchronising. The same capacitor can carry carrier signals on the line.`,
      at: phaseAt(p.xs[5]), labels: PH, size: [0.6, p.tops[5], 0.5],
      explode: zs.map(() => [1.2, 0, 0]),
      build: (ctx) => cvtColumn(ctx, p.hs - 0.3, p.hcv),
      live: (s, q, inst, station) => [['Primary (phase to ground)', s.energized === false ? '0 kV' : ue], ['Secondary', fmt(s.energized === false ? 0 : 120 / SQRT3, 1) + ' V'], ['Frequency', station ? fmt(station.sim.f, 3) + ' Hz' : '—'], ['Accuracy', '0.2 / 3P']],
      specs: () => [
        ['Ratio', vtRatio(p.voltage)],
        ['Capacitance (model)', fmt(kv > 200 ? 5000 : 10000, 0) + ' pF'],
        ['Accuracy', '0.3 (metering), 1.2 (protection), IEEE C57.13'],
        ['Carrier coupling', 'yes: line signals 40–500 kHz'],
      ],
    },
    {
      id: 'conductors', name: 'Bay conductors', group: 'conductor',
      description: 'Aluminum conductors join the devices of each phase, high above the ground for safety. The whole bay current flows through them.',
      at: [0, 0, 0], size: [p.L - 1.6, 0.4, 2 * p.ph + 0.2],
      explode: [0, 1.6, 0],
      build: (ctx) => {
        for (const z of zs) {
          const pts = [[p.xs[0] - 0.9, p.tops[0] + 0.4, z * 0.4]];
          p.xs.forEach((x, i) => {
            if (i > 0) pts.push([(p.xs[i - 1] + x) / 2, Math.min(p.tops[i - 1], p.tops[i]) + 0.05, z]);
            pts.push([x, p.tops[i] + 0.12, z]);
          });
          pts.push([p.xs[5] + 0.9, p.tops[5] + 0.3, z * 0.4]);
          if (ctx.low) ctx.pipe(pts.filter((_, i) => i % 2 === 0), 0.03, 'wire');
          else ctx.tube(pts, 0.03, 'wire', { tension: 0.3 });
          // bolted terminal clamps where the conductor lands on each device
          if (!ctx.low) p.xs.forEach((x, i) => ctx.box(0.1, 0.05, 0.08, 'aluminium', x, p.tops[i] + 0.1, z));
        }
        const zl = zs[0];
        ctx.mark('Aluminum conductor (one per phase)', (p.xs[0] + p.xs[1]) / 2, Math.min(p.tops[0], p.tops[1]) + 0.08, zl);
        ctx.mark('Terminal clamp (bolted)', p.xs[2], p.tops[2] + 0.13, zl);
        ctx.mark('Line entry (from the overhead line)', p.xs[0] - 0.9, p.tops[0] + 0.42, zl * 0.4);
        ctx.mark('Exit to the station busbar', p.xs[5] + 0.9, p.tops[5] + 0.32, zs[zs.length - 1] * 0.4);
        ctx.mark('Phase spacing ' + fmt(p.ph, 1) + ' m', p.xs[3], p.tops[3] + 0.15, 0);
      },
      live: (s) => [['Current per phase', cur(s)], ['P / Q', fmt(s.P || 0, 2) + ' MW / ' + fmt(s.Q || 0, 2) + ' Mvar'], ['Conductor temperature (model)', fmt(30 + 40 * k(s) * k(s), 0) + ' °C (limit 80 °C)']],
      specs: () => [
        ['Conductor', Math.ceil(p.ratedCurrent / 850) > 1 ? `${Math.ceil(p.ratedCurrent / 850)} × 400 mm² aluminum, steel reinforced (bundle, about 850 A each)` : '1 × 400 mm² aluminum, steel reinforced (about 850 A)'],
        ['Rated current', p.ratedCurrent + ' A'],
        ['Phase spacing', fmt(p.ph, 1) + ' m'],
        ['Height above ground', fmt(Math.min(...p.tops), 1) + ' m and more (safety clearance)'],
      ],
    },
    {
      id: 'control-cabinet', name: 'Local control cabinet', group: 'control',
      description: 'The bay control cabinet: local / remote switch, position indication, interlocking logic, heaters and the terminals where the CT and VT wires go to the protection panels.',
      at: [p.xs[2], 0, zc], size: [0.8, 1.7, 0.5],
      explode: [0, 0, -1.0],
      build: (ctx) => kiosk(ctx, 0.8, 1.5, 0.5),
      live: (s, q, inst, station) => [['Control', 'remote'], ['Breaker', breakerState(inst, station)], ['Disconnectors', 'closed, grounding switches open'], ['Interlocks', 'healthy'], ['Heater', 'auto']],
      specs: () => [
        ['Functions', 'local / remote control, interlocks, position indication'],
        ['Supply', '125 V DC control, 120 V AC heaters and lights'],
        ['Enclosure', 'stainless steel, IP55'],
        ['Wiring', 'CT and VT terminals with test links'],
      ],
    },
  ];
}
