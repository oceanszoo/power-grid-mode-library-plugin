import { defineEquipment } from '../../core/registry.js';
import { fmt, fmtVoltage, stdAmps, umOf, bilOf } from '../../core/units.js';
import { transformerBody } from '../parts.js';
import { core3, winding, transformerBushing } from '../subparts.js';

/**
 * Auxiliary transformer: supplies the station itself (BMS, PCS control, EMS,
 * battery cooling, lighting). In the simulation it is a constant load.
 */
export default defineEquipment({
  type: 'aux-transformer',
  name: 'Auxiliary transformer',
  category: 'auxiliary',
  role: 'load',
  description: 'Supplies the station itself: BMS, PCS control, EMS, battery cooling and lighting. This is why a storage station uses some power even when it is idle.',
  params: {
    ratedKVA: { default: 250, min: 10, max: 5000, unit: 'kVA', label: 'Rated power' },
    hvVoltage: { default: 34500, min: 1000, max: 52000, unit: 'V', label: 'HV voltage' },
    lvVoltage: { default: 480, min: 200, max: 1000, unit: 'V', label: 'LV voltage (480Y/277 V)' },
    loadKW: { default: 120, min: 0, max: 5000, unit: 'kW', label: 'Auxiliary load' },
    pf: { default: 0.95, min: 0.5, max: 1, label: 'Power factor of the load' },
  },
  derive: (p) => ({ s: Math.max(0.45, Math.min(1.2, Math.cbrt(p.ratedKVA / 1000) * 0.85)) }),
  size: (p) => [Math.max(1.8, 2.2 * p.s), 1.2 + 1.7 * p.s, Math.max(1.8, 2.4 * p.s)],
  ports: (p) => [{ id: 'hv', kind: 'ac', label: 'HV supply', voltage: p.hvVoltage, ratedPowerMW: p.ratedKVA / 1000, position: [0.35 * p.s, 0.16 + 1.7 * p.s + 0.35 + (p.hvVoltage / 1000) * 0.015, 0], normal: [0, 1, 0], exit: [1, 0, 0], stub: 0.7 }],
  electrical: (p) => ({ pKW: p.loadKW, qKvar: p.loadKW * Math.tan(Math.acos(p.pf)) }),
  statusLamp: (p) => [0.7 * p.s + 0.02, 0.16 + 1.4 * p.s, -0.5 * p.s],
  summary: (s) => `${fmt(s.P * 1000, 0)} kW`,
  live: (s, p) => [['Auxiliary load', fmt(p.loadKW, 0) + ' kW'], ['Reactive power', fmt(s.Q * 1000, 0) + ' kvar'], ['Supply', s.energized ? 'On' : 'No voltage']],
  rated: (p) => [['Rating', fmt(p.ratedKVA, 0) + ' kVA'], ['Voltages', fmtVoltage(p.hvVoltage) + ' / ' + fmtVoltage(p.lvVoltage)]],
  parts: (p) => partsOf(p),
  build: {
    medium(ctx, p) { draw(ctx, p); },
    low(ctx, p) { draw(ctx, p); },
  },
});

function draw(ctx, p) {
  const s = p.s;
  ctx.pad(Math.max(1.8, 2.2 * s), Math.max(1.8, 2.4 * s), 0.16);
  const b = transformerBody(ctx, { s, hvKV: p.hvVoltage / 1000, lvGroups: [0], padY: 0.16, small: true, depthK: 0.6 });
  if (!ctx.low) {
    // LV cable box and a few cooling fins
    ctx.rbox(0.18, 0.5 * s, 0.6 * s, 'dark', -b.W / 2 - 0.09, 0.16 + b.H * 0.55, 0, { r: 0.015 });
    for (const sx of [-1, 1]) ctx.row(6, 0.25 * s, b.H * 0.7, 0.02, 'tank', 0, 0.16 + b.H * 0.5, -b.D * 0.35, [0, 0, b.D * 0.14], { parent: ctx.group(sx * (b.W / 2 + 0.13 * s), 0, 0) });
    ctx.plate([`AUX ${fmt(p.ratedKVA, 0)} kVA`, `${fmtVoltage(p.hvVoltage)}/${fmtVoltage(p.lvVoltage)}`], 0.42, 0.14, 0.02, 0.16 + b.H * 0.45, b.D / 2 + 0.01, 0);
  }
}

/* ---------- sub-devices ---------- */

function partsOf(p) {
  const s = p.s;
  const y0 = 0.16;
  const W = 1.4 * s;
  const H = 1.7 * s;
  const top = y0 + H;
  const pitch = 0.45 * s;
  const limbW = 0.17 * s;
  const coreH = 1.42 * s;
  const yoke = limbW * 1.1;
  const wH = coreH - 2 * yoke - 0.06 * s;
  const hvH = 0.35 + (p.hvVoltage / 1000) * 0.015;
  const rk = Math.max(0.6, Math.min(1, s)) * Math.max(1, s * 0.7);
  const kva = Math.hypot(p.loadKW, p.loadKW * Math.tan(Math.acos(p.pf)));
  const iLV = (st) => (st.energized === false ? 0 : (kva * 1000) / (Math.sqrt(3) * p.lvVoltage));
  const IlvR = (p.ratedKVA * 1000) / (Math.sqrt(3) * p.lvVoltage);
  const IhvR = (p.ratedKVA * 1000) / (Math.sqrt(3) * p.hvVoltage);
  const load = kva / p.ratedKVA;
  const p0 = p.ratedKVA * 0.0016;
  const pk = p.ratedKVA * 0.011;
  const um = umOf(p.hvVoltage);
  return [
    {
      id: 'core-windings', view: [1, 0.6, 0.35], name: 'Core and windings', group: 'magnetic', path: 1,
      description: 'A three-limb core with an inner LV winding and an outer HV winding on each limb. It steps the MV busbar voltage down to ' + fmtVoltage(p.lvVoltage) + ' for the station’s own consumers.',
      at: [0, y0 + 0.08 * s, 0], size: [0.44 * s, coreH, 0.9 * s + 0.36 * s],
      explode: [0, 0, 0],
      build: (ctx) => {
        core3(ctx, limbW, coreH, pitch);
        let first = true;
        for (const z of [-pitch, 0, pitch]) {
          ctx.within(ctx.group(0, yoke + 0.03 * s, z), () => {
            winding(ctx, 0.11 * s, 0.155 * s, wH, 'winding', { name: 'LV winding (inner, copper)', leads: first });
            winding(ctx, 0.175 * s, 0.215 * s, wH, 'epoxy', { name: 'HV winding (outer, cast resin)', leads: false });
          });
          first = false;
        }
      },
      live: (st) => [
        ['LV current', fmt(iLV(st), 0) + ' A'],
        ['HV current', fmt((iLV(st) * p.lvVoltage) / p.hvVoltage, 2) + ' A'],
        ['Loading', fmt(load * 100, 0) + ' %'],
        ['Losses (model)', fmt(st.energized === false ? 0 : p0 + pk * load * load, 2) + ' kW'],
        ['Winding temperature (model)', fmt(st.energized === false ? 20 : 40 + 60 * load * load, 0) + ' °C'],
      ],
      specs: () => [
        ['Rating', fmt(p.ratedKVA, 0) + ' kVA'],
        ['Voltage ratio', fmtVoltage(p.hvVoltage) + ' / ' + fmtVoltage(p.lvVoltage)],
        ['Vector group', `Dyn1 (${Math.round(p.lvVoltage)}Y/${Math.round(p.lvVoltage / Math.sqrt(3))} V: neutral for single-phase lighting loads)`],
        ['Impedance', p.ratedKVA > 630 ? '6 %' : '4 %'],
        ['Losses (model)', 'no-load ' + fmt(p0, 2) + ' kW, load ' + fmt(pk, 1) + ' kW'],
      ],
    },
    {
      id: 'hv-bushing', name: 'HV bushings', group: 'conductor',
      description: 'Bring the MV supply from the switchgear auxiliary panel into the tank.',
      at: [-0.6 * s, 0, 0.6 * s].map((z) => [0.35 * s, top, z]), labels: ['Phase A', 'Phase B', 'Phase C'], size: [0.24 * rk, hvH, 0.24 * rk],
      explode: [0, 0.6 * s, 0],
      build: (ctx) => transformerBushing(ctx, hvH, 0.06 * rk, 0.12 * rk, Math.max(4, Math.round(hvH * 9)), 'porcelainBrown'),
      live: (st) => [['Voltage', st.energized === false ? '0 kV' : fmtVoltage(p.hvVoltage)], ['Current', fmt((iLV(st) * p.lvVoltage) / p.hvVoltage, 2) + ' A']],
      specs: () => [
        ['Rated voltage', 'max. ' + fmt(um / 1000, 1) + ' kV, BIL ' + bilOf(um) + ' kV'],
        ['Rated current', stdAmps(IhvR * 2) + ' A'],
        ['HV fuse in the switchgear', stdAmps(IhvR * 2) + ' A'],
      ],
    },
    {
      id: 'lv-box', name: 'LV cable box', group: 'conductor', path: 2,
      description: 'The LV side ends in a cable box. From here cables go to the auxiliary distribution board: BMS and PCS control, battery cooling, EMS, lighting and sockets.',
      at: [-W / 2 - 0.09, y0 + H * 0.55 - 0.25 * s, 0], rot: -90, size: [0.6 * s, 0.5 * s, 0.18],
      explode: [-0.7, 0, 0],
      build: (ctx) => {
        const bw = 0.6 * s;
        const bh = 0.5 * s;
        ctx.rbox(bw, bh, 0.18, 'dark', 0, bh / 2, 0, { r: 0.015 });
        const xs = [-0.18 * s, 0, 0.18 * s];
        for (const x of xs) ctx.cyl(0.03, 0.03, 0.3 * s, 'black', x, -0.15 * s, 0, { seg: 10 });
        if (!ctx.low) {
          // open front: LV bushing stems with cable lugs, neutral bar, glands
          ctx.box(bw * 0.9, bh * 0.85, 0.01, 'darkSteel', 0, bh / 2, -0.07);
          xs.forEach((x, i) => {
            ctx.cyl(0.02, 0.02, bh * 0.4, 'porcelainWhite', x, bh * 0.7, 0.0, { seg: 10 });
            ctx.box(0.05, 0.06, 0.02, 'copper', x, bh * 0.45, 0.03);
            ctx.box(0.03, 0.02, 0.022, ['phaseA', 'phaseB', 'phaseC'][i], x, bh * 0.3, 0.03);
          });
          ctx.box(bw * 0.7, 0.025, 0.02, 'terminalBlue', 0, bh * 0.15, 0.04);
          ctx.row(4, 0.05, 0.03, 0.05, 'black', -0.18 * s - 0.03, 0.015, 0, [0.12 * s, 0, 0]);
          ctx.box(0.03, bh * 0.5, 0.004, 'earthGreen', bw / 2 - 0.04, bh * 0.4, 0.085);
        }
        ctx.mark('LV bushings (copper stems)', xs[0], bh * 0.75, 0.03);
        ctx.mark('Cable lugs', xs[1], bh * 0.45, 0.05);
        ctx.mark('Phase marking (A, B, C)', xs[2], bh * 0.3, 0.05);
        ctx.mark('Neutral bar (N)', 0, bh * 0.15, 0.06);
        ctx.mark('Cable glands', xs[0], 0.02, 0.05);
        ctx.mark('LV cables to the auxiliary board', xs[1], -0.25 * s, 0.03);
      },
      live: (st) => [
        ['Auxiliary load', fmt(st.energized === false ? 0 : p.loadKW, 0) + ' kW'],
        ['LV current', fmt(iLV(st), 0) + ' A'],
        ['Voltage', st.energized === false ? '0 V' : fmtVoltage(p.lvVoltage)],
        ['Power factor', fmt(p.pf, 2)],
      ],
      specs: () => [
        ['Rated current', stdAmps(IlvR) + ' A'],
        ['System', 'solidly grounded wye: A, B, C, N, ground'],
        ['Cables (model)', '4 × ' + (IlvR > 600 ? '2 × 240' : IlvR > 300 ? '240' : '120') + ' mm² copper per phase group'],
        ['Feeds', 'battery cooling, PCS fans, BMS / EMS, lighting'],
      ],
    },
  ];
}
