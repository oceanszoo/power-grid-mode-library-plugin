import { defineEquipment } from '../../core/registry.js';
import { fmt, fmtVoltage, SQRT3 } from '../../core/units.js';
import { transformerBody } from '../parts.js';

/**
 * Oil-immersed power transformer. Used as the step-up transformer of a power
 * block (0.69/35 kV) or as the main transformer (35/110 kV, 35/220 kV).
 * With lvWindings = 2 it has a double-split LV winding for two PCS
 * (ports lv1 and lv2); with 1 winding the LV port is "lv".
 */
export default defineEquipment({
  type: 'transformer',
  name: 'Step-up transformer',
  category: 'transformation',
  role: 'transformer',
  description: 'Changes the AC voltage: the PCS output (for example 690 V) goes up to the collection voltage (for example 35 kV). Losses: no-load (iron) losses all the time, load (copper) losses that grow with the square of the load.',
  params: {
    ratedMVA: { default: 5.5, min: 0.05, max: 1000, unit: 'MVA', label: 'Rated power' },
    hvVoltage: { default: 35000, min: 1000, max: 765000, unit: 'V', label: 'HV voltage' },
    lvVoltage: { default: 690, min: 200, max: 400000, unit: 'V', label: 'LV voltage' },
    lvWindings: { default: 2, options: [1, 2], label: 'LV windings (2 = double split)' },
    uk: { default: 0.07, min: 0.03, max: 0.2, label: 'Short-circuit impedance uk' },
    vectorGroup: { default: 'Dyn11', label: 'Vector group' },
    cooling: { default: 'ONAN', options: ['ONAN', 'ONAF', 'OFAF'], label: 'Cooling' },
    noLoadKW: { default: 0, min: 0, max: 500, unit: 'kW', label: 'No-load loss (0 = typical)' },
    loadLossKW: { default: 0, min: 0, max: 5000, unit: 'kW', label: 'Load loss at rated power (0 = typical)' },
  },
  derive: (p) => {
    const s = Math.max(0.45, Math.min(4, Math.cbrt(p.ratedMVA / 5.5)));
    return { s, hvH: 0.35 + (p.hvVoltage / 1000) * 0.015 };
  },
  size: (p) => [3.0 * p.s, 0.2 + 1.7 * p.s + Math.max(0.75 * p.s + 0.2 * p.s, p.hvH), 3.6 * p.s],
  center: (p) => [0, (0.2 + 1.7 * p.s + Math.max(0.95 * p.s, p.hvH)) / 2, 0],
  ports: (p) => lvGroups(p).map((zc, i, all) => ({
    id: all.length > 1 ? 'lv' + (i + 1) : 'lv',
    kind: 'ac',
    label: all.length > 1 ? `LV winding ${i + 1}` : 'LV winding',
    voltage: p.lvVoltage,
    ratedPowerMW: p.ratedMVA / all.length,
    position: [-0.3 * p.s, 0.2 + 1.7 * p.s + 0.3 * Math.max(0.6, p.s), zc],
    normal: [0, 1, 0],
    exit: [-1, 0, 0],
    stub: 0.9 * Math.max(1, p.s),
  })).concat([{
    id: 'hv', kind: 'ac', label: 'HV winding', voltage: p.hvVoltage, ratedPowerMW: p.ratedMVA,
    position: [0.35 * p.s, 0.2 + 1.7 * p.s + p.hvH, 0], normal: [0, 1, 0], exit: [1, 0, 0], stub: 0.9 * Math.max(1, p.s),
  }]),
  electrical: (p) => ({
    ratedMVA: p.ratedMVA,
    noLoadKW: p.noLoadKW || p.ratedMVA * 1000 * 0.0008 * Math.pow(p.ratedMVA / 5.5, -0.15),
    loadLossKW: p.loadLossKW || p.ratedMVA * 1000 * 0.0075 * Math.pow(p.ratedMVA / 5.5, -0.15),
    uk: p.uk,
    i0: 0.005,
  }),
  statusLamp: (p) => [0.71 * p.s + 0.02, 0.2 + 1.7 * p.s * 0.9, -0.6 * p.s],
  nameplate: (p) => ({ position: [0.72 * p.s, 0.2 + 1.7 * p.s * 0.72, 0.35 * p.s], rotationY: Math.PI / 2, size: [0.6, 0.14] }),
  summary: (s) => `${fmt(s.loading * 100, 0)} %`,
  live: (s, p) => [
    ['Load', fmt(s.S, 2) + ' MVA (' + fmt(s.loading * 100, 0) + ' %)'],
    ['HV side P / Q', fmt(s.P, 3) + ' MW / ' + fmt(s.Q, 3) + ' Mvar'],
    ['HV current', fmt((s.S * 1e6) / (SQRT3 * p.hvVoltage), 1) + ' A'],
    ['LV current (total)', fmt((s.S * 1e6) / (SQRT3 * p.lvVoltage), 0) + ' A'],
    ['Losses', fmt(s.loss, 1) + ' kW'],
  ],
  rated: (p) => [
    ['Rating', fmt(p.ratedMVA, 2) + ' MVA, ' + p.cooling],
    ['Voltages', fmtVoltage(p.hvVoltage) + ' / ' + fmtVoltage(p.lvVoltage) + (p.lvWindings === 2 ? ' (double split)' : '')],
    ['Vector group', p.vectorGroup],
    ['uk', fmt(p.uk * 100, 1) + ' %'],
  ],
  build: {
    high(ctx, p) { draw(ctx, p); },
    medium(ctx, p) { draw(ctx, p); },
    low(ctx, p) { draw(ctx, p); },
  },
});

function lvGroups(p) {
  return p.lvWindings === 2 ? [-0.62 * p.s, 0.62 * p.s] : [0];
}

function draw(ctx, p) {
  const s = p.s;
  ctx.pad(3.0 * s, 3.6 * s, 0.2);
  const b = transformerBody(ctx, { s, hvKV: p.hvVoltage / 1000, lvGroups: lvGroups(p) });
  ctx.plate([`${fmt(p.ratedMVA, p.ratedMVA < 10 ? 1 : 0)} MVA  ${fmtVoltage(p.hvVoltage)}/${fmtVoltage(p.lvVoltage)}`, `${p.vectorGroup}  uk ${fmt(p.uk * 100, 1)} %  ${p.cooling}`], 0.62, 0.2, b.W / 2 + 0.02, 0.2 + b.H * 0.45, 0.3 * s, Math.PI / 2);
  if (ctx.high) ctx.sign(b.W / 2 + 0.02, 0.2 + b.H * 0.45, -0.3 * s, Math.PI / 2, 0.2);
}
