import { defineEquipment } from '../../core/registry.js';
import { fmt, fmtVoltage } from '../../core/units.js';
import { transformerBody } from '../parts.js';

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
    hvVoltage: { default: 35000, min: 1000, max: 52000, unit: 'V', label: 'HV voltage' },
    lvVoltage: { default: 400, min: 200, max: 1000, unit: 'V', label: 'LV voltage' },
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
