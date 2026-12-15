import { defineEquipment } from '../../core/registry.js';
import { fmt, fmtVoltage, stdAmps, umOf, bilOf } from '../../core/units.js';
import { lattice } from '../parts.js';
import { surgeArrester, disconnector, relayUnit, cableTermination, postInsulator, insulatorDiscString } from '../subparts.js';

/**
 * Grid connection point (POI): where the station meets the utility grid.
 * Medium voltage: a terminal pole with cable terminations and a line span to a
 * lattice tower. High voltage: a substation gantry with insulator strings.
 * This is the root of the electrical network in the simulation.
 */
export default defineEquipment({
  type: 'grid',
  name: 'Grid connection (POI)',
  category: 'grid',
  role: 'grid',
  description: 'The point of interconnection with the utility grid. The revenue meter and the grid operator measure the station power here.',
  params: {
    voltage: { default: 34500, min: 400, max: 765000, unit: 'V', label: 'Grid voltage' },
    frequency: { default: 60, options: [60, 50], unit: 'Hz', label: 'Frequency' },
    scMVA: { default: 500, min: 10, max: 100000, unit: 'MVA', label: 'Short-circuit power' },
    style: { default: 'auto', options: ['auto', 'pole', 'gantry'], label: 'Style' },
    span: { default: 19, min: 0, max: 80, unit: 'm', label: 'Line span to the next tower (0 = no tower)' },
  },
  derive: (p) => {
    const st = p.style === 'auto' ? (p.voltage > 52000 ? 'gantry' : 'pole') : p.style;
    const kv = p.voltage / 1000;
    return { st, h: st === 'pole' ? 8 : Math.max(9, 6 + kv * 0.035), phase: st === 'pole' ? 1.4 : Math.max(2, 1 + kv * 0.012) };
  },
  size: (p) => [p.span + (p.st === 'pole' ? 4 : 6), p.h + 5, p.st === 'pole' ? 7 : 4 * p.phase + 4],
  center: (p) => [p.span / 2, (p.h + 5) / 2, 0],
  ports: (p) => (p.st === 'pole'
    ? [{ id: 'line', kind: 'ac', label: 'Line terminal', voltage: p.voltage, position: [-0.35, p.h - 0.9, 0], normal: [0, -1, 0] }]
    : [{ id: 'line', kind: 'ac', label: 'Gantry (line entry)', voltage: p.voltage, position: [-0.6, p.h - 0.6, 0], normal: [-1, 0, 0] }]),
  electrical: (p) => ({ voltage: p.voltage, frequency: p.frequency, scMVA: p.scMVA }),
  statusLamp: (p) => [-0.35, 1.6, 0.3],
  labelHeight: (p) => p.h + 1.2,
  summary: (s) => `${fmt(s.P, 2)} MW`,
  live: (s, p, inst, station) => [
    ['Active power (+ export)', fmt(s.P, 3) + ' MW'],
    ['Reactive power', fmt(s.Q, 3) + ' Mvar'],
    ['Line current', fmt(s.I, 1) + ' A'],
    ['Frequency', station ? fmt(station.sim.f, 3) + ' Hz' : '—'],
    ['Power factor', s.P || s.Q ? fmt(Math.abs(s.P) / Math.max(1e-9, Math.hypot(s.P, s.Q)), 3) : '—'],
  ],
  rated: (p) => [['Voltage', fmtVoltage(p.voltage) + ', ' + p.frequency + ' Hz'], ['Short-circuit power', fmt(p.scMVA, 0) + ' MVA']],
  parts: (p) => partsOf(p),
  build: {
    high(ctx, p) { draw(ctx, p); },
    medium(ctx, p) { draw(ctx, p); },
    low(ctx, p) { draw(ctx, p); },
  },
});

function draw(ctx, p) {
  const ph = p.phase;
  const zs = [-ph, 0, ph];
  if (p.st === 'pole') {
    ctx.cyl(0.22, 0.32, p.h, 'pole', 0, p.h / 2, 0, { seg: 16 });
    ctx.rbox(0.2, 0.2, 3.4, 'steel', 0, p.h - 0.4, 0, { r: 0.02 });
    for (const z of zs) {
      ctx.bushing(0.55, 0.03, 0.09, 6, 'insulatorGrey', 0, p.h - 0.3, z);
      if (!ctx.low) {
        // cable termination and riser bracket
        ctx.bushing(0.32, 0.025, 0.06, 3, 'polymer', -0.35, p.h - 1.25, z * 0.25);
        ctx.pipe([[-0.35, p.h - 0.92, z * 0.25], [-0.2, p.h - 0.55, z * 0.6], [0, p.h + 0.25, z]], 0.02, 'wire');
      }
    }
    if (!ctx.low) {
      ctx.box(0.12, 0.6, 0.2, 'steel', -0.3, p.h - 1.3, 0);
      ctx.rbox(0.3, 0.45, 0.2, 'cabinet', -0.32, 1.6, 0, { r: 0.02 });
      ctx.plate(['POI  METER'], 0.26, 0.07, -0.475, 1.75, 0, -Math.PI / 2, { bg: '#1d2329', fg: '#fff', center: true, border: false });
    }
  } else {
    // gantry: two lattice columns and a lattice beam
    const W = 2 * ph + 2;
    for (const z of [-W / 2, W / 2]) lattice(ctx, 0, z, p.h, 0.45, 0.3, { k: 1.2 });
    ctx.box(0.6, 0.6, W + 0.6, 'galvanized', 0, p.h, 0);
    if (!ctx.low) for (let k = 0; k <= 8; k++) ctx.bar([0, p.h - 0.3, -W / 2 + (k * W) / 8], [0, p.h + 0.3, -W / 2 + ((k + 1) * W) / 8], 0.04, 'galvanized', { square: true });
    for (const z of zs) {
      const n = Math.max(4, Math.round(p.voltage / 15000));
      ctx.bushing(n * 0.15, 0.03, 0.12, n, 'insulatorGrey', 0, p.h - n * 0.15 - 0.3, z);
    }
    if (!ctx.low) ctx.rbox(0.5, 0.6, 0.35, 'cabinet', -0.8, 1.2, -W / 2, { r: 0.02 });
  }
  if (p.span > 0) {
    const tx = p.span;
    const th = p.h + 5;
    const arm = ph * 2 + 1;
    lattice(ctx, tx, 0, th, p.st === 'pole' ? 1.6 : 2.2, 0.4);
    for (const y of [th * 0.72, th * 0.88]) ctx.box(0.12, 0.12, arm * 2, 'galvanized', tx, y, 0);
    for (const z of zs) {
      const zt = z * 2;
      const ytop = th * 0.88 - 0.1;
      ctx.bushing(0.6, 0.03, 0.09, 6, 'insulatorGrey', tx, ytop - 0.6, zt);
      const a = [p.st === 'pole' ? 0 : 0, p.st === 'pole' ? p.h + 0.25 : p.h - 0.3, z];
      const b = [tx, ytop - 0.55, zt];
      const pts = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 0.9 * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]);
      }
      if (ctx.low) ctx.bar(a, b, 0.03, 'wire');
      else ctx.pipe(pts, 0.03, 'wire');
    }
  }
}

/* ---------- sub-devices ---------- */

const PH = ['Phase A', 'Phase B', 'Phase C'];

function partsOf(p) {
  const ph = p.phase;
  const zs = [-ph, 0, ph];
  const kv = p.voltage / 1000;
  const ue = fmtVoltage(p.voltage / Math.sqrt(3));
  const amps = (s) => fmt(Math.abs(s.I || 0), 1) + ' A';
  const um = umOf(p.voltage);
  const umk = fmt(um / 1000, 1);
  const bil = bilOf(um);
  const creep = fmt((25 * um) / 1000, 0) + ' mm (25 mm per kV: heavy pollution, IEC 60815 class d)';
  const Isc = (p.scMVA * 1e6) / (Math.sqrt(3) * p.voltage);
  const mark = (s, station) => station?.sim.energy || null;
  const meter = {
    id: 'meter', name: 'Revenue meter', group: 'measurement', path: 3,
    description: 'The billing meter of the station, fed by instrument transformers at the connection point. It counts the energy exported and imported, which is what the station is paid for, and sends values to the grid operator.',
    explode: [-1.0, 0.4, 0],
    live: (s, q, inst, station) => [
      ['Active power (+ export)', fmt(s.P || 0, 3) + ' MW'],
      ['Reactive power', fmt(s.Q || 0, 3) + ' Mvar'],
      ['Exported / imported', mark(s, station) ? fmt(station.sim.energy.exportedMWh || 0, 3) + ' / ' + fmt(station.sim.energy.importedMWh || 0, 3) + ' MWh' : '—'],
      ['Frequency', station ? fmt(station.sim.f, 3) + ' Hz' : '—'],
      ['Accuracy class', '0.2 (ANSI C12.20)'],
    ],
    specs: () => [
      ['Accuracy', 'ANSI C12.20 class 0.2 (active and reactive)'],
      ['Inputs', '3 × CT …/5 A, 3 × VT …/120 V'],
      ['Registers', 'import and export, kWh and kvarh, 15-minute profile'],
      ['Communication', 'to the grid operator and the ISO (DNP3)'],
    ],
  };
  if (p.st === 'pole') {
    return [
      {
        id: 'cable-termination', name: 'Cable terminations', group: 'conductor', path: 1,
        description: 'The MV cable from the station switchgear climbs the pole and ends here. The termination controls the electric field at the cable end and joins it to the overhead line.',
        at: zs.map((z) => [-0.35, p.h - 1.25, z * 0.25]), labels: PH, size: [0.12, 0.32, 0.12],
        explode: zs.map((z) => [-0.8, 0, z * 0.3]),
        build: (ctx) => cableTermination(ctx, 0.32),
        live: (s) => [['Current', amps(s)], ['Voltage to ground', ue], ['Cable loading', fmt((Math.abs(s.I || 0) / 500) * 100, 0) + ' % of 500 A']],
        specs: () => [
          ['Rated voltage', 'max. ' + umk + ' kV, BIL ' + bil + ' kV'],
          ['Cable (model)', '1 × 300 mm² XLPE, aluminum, per phase'],
          ['Type', 'outdoor, cold-shrink, silicone sheds'],
          ['Creepage distance', creep],
        ],
      },
      {
        id: 'surge-arrester', name: 'Surge arresters', group: 'protection',
        description: 'Metal-oxide arresters between each phase and ground. They do nothing at normal voltage, but conduct a lightning or switching surge to ground before it can damage the cable and the switchgear.',
        at: zs.map((z) => [0.32, p.h - 2.0, z * 0.3]), labels: PH, size: [0.25, 0.7, 0.2],
        explode: zs.map((z) => [0.9, 0, z * 0.3]),
        build: (ctx) => { ctx.box(0.34, 0.05, 0.05, 'steel', -0.17, 0.02, 0); surgeArrester(ctx, 0.7); },
        live: () => [['Voltage across (phase to ground)', ue], ['Leakage current (model)', '0.3 mA'], ['Surges counted', '0']],
        specs: () => [
          ['Rated voltage Ur (model)', fmt(((kv * 1.38) / Math.sqrt(3)) * 1.25, 1) + ' kV'],
          ['Continuous voltage Uc (model)', fmt(((kv * 1.1) / Math.sqrt(3)) * 1.05, 1) + ' kV'],
          ['Nominal discharge current', '10 kA (8/20 µs)'],
          ['Housing', 'silicone polymer, with surge counter'],
        ],
      },
      {
        id: 'insulators', name: 'Line insulators', group: 'conductor', path: 2,
        description: 'Post insulators on the cross-arm hold the three line conductors and keep them away from the grounded pole.',
        at: zs.map((z) => [0, p.h - 0.3, z]), labels: PH, size: [0.18, 0.55, 0.18],
        explode: zs.map((z) => [0, 0.8, z * 0.2]),
        build: (ctx) => postInsulator(ctx, 0.55, 0.03, 0.09, 6),
        live: (s) => [['Voltage to ground', ue], ['Line current', amps(s)], ['Leakage current (model)', '< 0.1 mA (dry)']],
        specs: () => [
          ['Type', 'porcelain post insulator, 6 sheds'],
          ['Rated voltage', 'max. ' + umk + ' kV'],
          ['Creepage distance', creep],
          ['Bending strength', '12.5 kN'],
        ],
      },
      {
        ...meter,
        at: [-0.32, 1.375, 0], rot: -90, size: [0.2, 0.45, 0.3],
        build: (ctx) => relayUnit(ctx, 0.2, 0.45, 0.3, { display: 'Energy display (kWh, kvarh)', leds: 'Pulse LEDs' }),
      },
    ];
  }
  const W = 2 * ph + 2;
  const n = Math.max(4, Math.round(p.voltage / 15000));
  const dh = Math.min(4.5, 2.2 + kv * 0.01);
  const Ir = stdAmps(Math.max(1250, Isc / 20));
  return [
    {
      id: 'disconnector', name: 'Line disconnectors', group: 'switching', path: 1,
      description: 'Open-air disconnectors with grounding blades. They give a visible open gap to isolate the line for maintenance. They are opened only after the breaker has interrupted the current.',
      at: zs.map((z) => [-2.2, 0, z]), rot: 90, labels: PH, size: [0.3, dh, 1.6],
      explode: zs.map((z) => [-1.5, 0, z * 0.2]),
      build: (ctx) => disconnector(ctx, 1.4, dh),
      live: (s) => [['State', 'closed'], ['Grounding blade', 'open'], ['Current', amps(s)], ['Rule', 'open only without load']],
      specs: () => [
        ['Rated voltage', 'max. ' + umk + ' kV, BIL ' + bil + ' kV'],
        ['Rated current', Ir + ' A'],
        ['Short-time current', fmt(Math.min(63, Math.ceil(Isc / 1000)), 0) + ' kA for 3 s'],
        ['Grounding switch', 'yes, interlocked with the main blade'],
      ],
    },
    {
      id: 'surge-arrester', name: 'Surge arresters', group: 'protection',
      description: 'Metal-oxide arresters between each phase and ground at the line entry. They conduct lightning and switching surges to ground and protect the station equipment.',
      at: zs.map((z) => [-1.0, 0, z]), labels: PH, size: [0.3, 2.0 + 0.05 * n, 0.3],
      explode: zs.map((z) => [-0.6, 0, z * 0.3]),
      build: (ctx) => {
        ctx.box(0.16, 2.0, 0.16, 'galvanized', 0, 1.0, 0);
        ctx.within(ctx.group(0, 2.0, 0), () => surgeArrester(ctx, 0.25 * n));
      },
      live: () => [['Voltage across (phase to ground)', ue], ['Leakage current (model)', '0.5 mA'], ['Surges counted', '0']],
      specs: () => [
        ['Rated voltage Ur (model)', fmt(((kv * 1.1) / Math.sqrt(3)) * 1.25, 0) + ' kV'],
        ['Nominal discharge current', '10 kA (8/20 µs)'],
        ['Line discharge class', kv > 200 ? '3' : '2'],
        ['Protects', 'lightning impulse level ' + bil + ' kV of the station equipment'],
      ],
    },
    {
      id: 'insulators', name: 'Insulator strings', group: 'conductor', path: 2,
      description: 'Strings of ' + n + ' insulator discs hang the line conductors from the gantry beam. More discs for higher voltage.',
      at: zs.map((z) => [0, p.h - n * 0.15 - 0.3, z]), labels: PH, size: [0.24, n * 0.15, 0.24],
      explode: zs.map((z) => [0, 0, z * 0.25]),
      build: (ctx) => insulatorDiscString(ctx, n * 0.15, n),
      live: (s) => [['Voltage to ground', ue], ['Voltage per disc (model)', fmt(p.voltage / Math.sqrt(3) / n / 1000, 1) + ' kV'], ['Line current', amps(s)]],
      specs: () => [
        ['Discs', `${n} × toughened glass, cap and pin`],
        ['Rated voltage', 'max. ' + umk + ' kV'],
        ['Creepage distance', fmt(n * 320, 0) + ' mm (' + n + ' × 320 mm)'],
        ['Mechanical rating', '70 kN per disc'],
      ],
    },
    {
      ...meter,
      at: [-0.8, 0.9, -W / 2], rot: -90, size: [0.35, 0.6, 0.5],
      build: (ctx) => relayUnit(ctx, 0.35, 0.6, 0.5, { display: 'Energy display (kWh, kvarh)', leds: 'Pulse LEDs' }),
    },
  ];
}
