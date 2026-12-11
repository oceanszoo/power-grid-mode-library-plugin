import { defineEquipment } from '../../core/registry.js';
import { fmt, stdAmps } from '../../core/units.js';
import { fuseRow, dcSwitch, relayUnit } from '../subparts.js';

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
  parts: (p) => partsOf(p),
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

/* ---------- sub-devices ---------- */

function partsOf(p) {
  const W = p.width;
  const zs = Array.from({ length: p.inputs }, (_, i) => -W / 2 + 0.2 + ((i + 0.5) * (W - 0.4)) / p.inputs);
  const fw = Math.min(0.3, (W - 0.4) / p.inputs - 0.04);
  const inA = p.ratedCurrent / p.inputs;
  const fuseA = stdAmps(inA * 1.25);
  const swA = stdAmps(p.ratedCurrent);
  const fuseV = p.vMax <= 1000 ? 1000 : p.vMax <= 1500 ? 1500 : 2000;
  const barMM2 = Math.ceil(p.ratedCurrent / 1.6 / 100) * 100; // about 1.6 A/mm² for bare copper in a cabinet
  const amps = (s) => zs.map((_, i) => Math.abs(s.ports?.['in' + (i + 1)]?.I || 0));
  const volts = (s) => s.ports?.out?.V || p.voltage;
  const plate = [`${swA} A  ${fuseV} V DC`, 'DC-PV2 / DC-21B'];
  return [
    {
      id: 'fuses', name: 'Input fuses', group: 'protection', path: 1,
      description: 'A pair of DC fuses (+ and −) for every battery input. A faulty container is cut off without stopping the others.',
      at: zs.map((z) => [0.05, 1.2, z]), rot: -90, labels: zs.map((_, i) => `Input ${i + 1}`),
      size: [fw, 0.4, 0.2],
      build: (ctx) => fuseRow(ctx, fw, 0.4, 0.2, 2),
      live: (s, q, e, st, i) => {
        const a = amps(s)[i];
        return [
          ['Input current', fmt(a, 0) + ' A'],
          ['Fuse load', fmt((a / fuseA) * 100, 0) + ' %'],
          ['Power from this input', fmt((a * volts(s)) / 1e6, 3) + ' MW'],
          ['Fuse loss (model, 2 fuses)', fmt(2 * 0.1 * fuseA * (a / fuseA) ** 2, 0) + ' W'],
          ['Fuse rating', fuseA + ' A'],
        ];
      },
      specs: () => [
        ['Fuse type', 'gBat (battery protection) to IEC 60269-7'],
        ['Rating', `${fuseA} A, ${fuseV} V DC`],
        ['Breaking capacity', '50 kA DC, time constant up to 15 ms'],
        ['Per input', 'one fuse in + and one in −'],
        ['Indicator', 'striker with micro-switch, alarm to the EMS'],
      ],
    },
    {
      id: 'busbar', name: 'DC busbar', group: 'conductor', path: 2,
      description: 'Positive and negative copper busbars that add up the currents of all inputs.',
      at: [0.15, 0.9, 0], size: [0.2, 0.2, W - 0.2],
      build(ctx) {
        ctx.box(0.05, 0.08, W - 0.2, 'red', -0.05, 0.1, 0);
        ctx.box(0.05, 0.08, W - 0.2, 'copper', 0.05, 0.1, 0);
        for (const z of [-(W - 0.4) / 2, 0, (W - 0.4) / 2]) ctx.box(0.2, 0.04, 0.05, 'epoxy', 0, 0.03, z);
        if (!ctx.low) {
          // tap-off links from every input, bolted joints, a clear cover and the busbar label
          for (const z of zs) {
            for (const x of [-0.05, 0.05]) ctx.box(0.03, 0.1, 0.03, 'copper', x, 0.19, z);
            if (ctx.high) for (const x of [-0.05, 0.05]) ctx.cyl(0.008, 0.008, 0.06, 'steel', x, 0.1, z + 0.02, { rz: Math.PI / 2, seg: 8 });
          }
          ctx.box(0.22, 0.004, W - 0.2, 'perspex', 0, 0.16, 0);
        }
        ctx.mark('Positive busbar (DC+)', -0.05, 0.14, zs[0] * 0.5);
        ctx.mark('Negative busbar (DC−)', 0.05, 0.14, -zs[0] * 0.5);
        ctx.mark('Epoxy busbar support', 0, 0.03, (W - 0.4) / 2);
        ctx.mark('Tap-off link from an input fuse', -0.05, 0.22, zs[zs.length - 1]);
        ctx.mark('Clear protective cover', 0.1, 0.16, 0);
      },
      live: (s) => {
        const I = amps(s).reduce((a, b) => a + b, 0);
        return [
          ['DC power', fmt(s.P || 0, 3) + ' MW'],
          ['Busbar voltage', fmt(volts(s), 0) + ' V'],
          ['Total current', fmt(I, 0) + ' A'],
          ['Load', fmt((I / p.ratedCurrent) * 100, 0) + ' %'],
          ['Temperature rise (model)', fmt(30 * (I / p.ratedCurrent) ** 2, 0) + ' K'],
          ['Rated current', p.ratedCurrent + ' A'],
        ];
      },
      specs: () => [
        ['Rated current', p.ratedCurrent + ' A continuous'],
        ['Voltage', `${p.vMin}–${p.vMax} V DC, insulation 2000 V`],
        ['Copper', `2 × ${barMM2} mm² (+ and −)`],
        ['Short-time current', '50 kA for 1 s'],
        ['Temperature rise', '≤ 30 K at rated current'],
      ],
    },
    {
      id: 'dc-switch', name: 'Main DC switch', group: 'switching', path: 3,
      description: 'Load-break switch-disconnector on the output to the PCS.',
      at: [0.02, 0.25, 0], rot: -90, size: [0.5, 0.6, 0.3],
      build: (ctx) => dcSwitch(ctx, 0.5, 0.6, 0.3, { plate }),
      live: (s) => {
        const I = amps(s).reduce((a, b) => a + b, 0);
        return [
          ['Switch', s.energized === false ? 'open' : 'closed'],
          ['DC power to PCS', fmt(s.P || 0, 3) + ' MW'],
          ['Current', fmt(I, 0) + ' A (' + fmt((I / swA) * 100, 0) + ' %)'],
          ['Voltage across contacts', s.energized === false ? fmt(volts(s), 0) + ' V' : '≈ 0 V (closed)'],
        ];
      },
      specs: () => [
        ['Rating', `${swA} A, ${fuseV} V DC`],
        ['Utilisation category', 'DC-21B (switches load current)'],
        ['Making capacity', '2 × rated current'],
        ['Operation', 'rotary handle, padlockable in OFF, with auxiliary contacts'],
        ['Mechanical life', '10 000 operations'],
      ],
    },
    {
      id: 'monitor', name: 'Current monitor and surge protection', group: 'measurement',
      description: 'Measures every input current, compares the containers and reports to the EMS; a surge protection device limits overvoltages.',
      at: [-0.2, 1.7, W / 2 - 0.25], rot: -90, size: [0.3, 0.22, 0.12],
      build: (ctx) => {
        relayUnit(ctx, 0.3, 0.22, 0.12, { display: 'Input currents and imbalance', leds: 'Fuse and SPD alarm LEDs' });
        if (!ctx.low) {
          // surge protection device beside the monitor, Hall sensors on the inputs below
          ctx.box(0.05, 0.09, 0.07, 'porcelainWhite', 0.22, 0.05, 0);
          ctx.box(0.03, 0.015, 0.005, 'led', 0.22, 0.07, 0.036);
        }
        ctx.mark('Surge protection device (SPD type 2)', 0.22, 0.07, 0.04);
      },
      live: (s) => {
        const a = amps(s);
        const mx = Math.max(...a);
        const mn = Math.min(...a);
        const avg = a.reduce((x, y) => x + y, 0) / a.length;
        return [
          ['Highest / lowest input', fmt(mx, 0) + ' / ' + fmt(mn, 0) + ' A'],
          ['Average input', fmt(avg, 0) + ' A'],
          ['Imbalance', mx > 1 ? fmt(((mx - mn) / mx) * 100, 1) + ' %' : '—'],
          ['Alarm above', '10 % imbalance'],
          ['SPD state', 'healthy (green window)'],
        ];
      },
      specs: () => [
        ['Measured', `${p.inputs} input currents (Hall sensors) and busbar voltage`],
        ['Accuracy', '±0.5 % of reading'],
        ['Communication', 'Modbus RTU / TCP to the EMS'],
        ['Surge protection', `type 2 SPD, Ucpv ${fuseV} V, 40 kA (8/20 µs)`],
      ],
    },
  ];
}
