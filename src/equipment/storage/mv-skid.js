import { defineEquipment } from '../../core/registry.js';
import { fmt, fmtVoltage } from '../../core/units.js';
import { transformerBody } from '../parts.js';

/**
 * MV power station ("MV skid"): PCS units, a step-up transformer and a ring
 * main unit (RMU) on one steel skid, delivered as one block. Common in large
 * storage plants. Ports dc1 … dcN take one battery container each; mvIn and
 * mvOut let you chain several skids on one MV feeder (daisy chain).
 */
export default defineEquipment({
  type: 'mv-skid',
  name: 'MV power station (PCS + transformer + RMU)',
  category: 'conversion',
  role: 'converter',
  description: 'PCS, step-up transformer and ring main unit on one skid. Battery DC goes in, medium-voltage AC comes out. Skids can be chained on one MV feeder through the RMU (mvIn → mvOut).',
  params: {
    pcsCount: { default: 2, min: 1, max: 4, integer: true, label: 'PCS units' },
    pcsMW: { default: 2.5, min: 0.5, max: 5, unit: 'MW', label: 'Power per PCS' },
    mvVoltage: { default: 35000, min: 6000, max: 40500, unit: 'V', label: 'MV voltage' },
    dcMin: { default: 1000, min: 300, max: 1500, unit: 'V', label: 'Lowest DC voltage' },
    dcMax: { default: 1500, min: 500, max: 2000, unit: 'V', label: 'Highest DC voltage' },
    eta: { default: 0.978, min: 0.9, max: 0.995, label: 'Efficiency PCS + transformer' },
    rmuCurrent: { default: 630, min: 200, max: 1250, unit: 'A', label: 'RMU rated current' },
  },
  derive: (p) => {
    const pMax = p.pcsCount * p.pcsMW;
    const s = Math.max(0.6, Math.min(1.3, Math.cbrt((pMax * 1.1) / 5.5)));
    const tx = 2.3 * s;
    return { pMaxMW: pMax, ratedMVA: pMax * 1.1, s, txLen: tx, length: p.pcsCount * 1.25 + tx + 1.3 + 0.4 };
  },
  size: (p) => [p.length + 0.3, 3.4, 3.0],
  ports: (p) => {
    const out = [];
    for (let i = 0; i < p.pcsCount; i++) {
      out.push({ id: 'dc' + (i + 1), kind: 'dc', label: `DC input ${i + 1}`, voltage: (p.dcMin + p.dcMax) / 2, range: [p.dcMin, p.dcMax], ratedPowerMW: p.pcsMW, ratedCurrent: (p.pcsMW * 1e6) / p.dcMin, position: [pcsX(p, i), 0.4, -1.35], normal: [0, 0, -1] });
    }
    const x = p.length / 2 - 0.35;
    out.push({ id: 'mvIn', kind: 'ac', label: 'RMU incoming (from the next skid)', voltage: p.mvVoltage, ratedCurrent: p.rmuCurrent, position: [x, 0.35, 0.5], normal: [1, 0, 0], optional: true });
    out.push({ id: 'mvOut', kind: 'ac', label: 'RMU outgoing (to the switchgear)', voltage: p.mvVoltage, ratedCurrent: p.rmuCurrent, position: [x, 0.35, -0.5], normal: [1, 0, 0] });
    out.push({ id: 'data', kind: 'data', label: 'Control (EMS)', position: [pcsX(p, 0), 2.2, 0.63], normal: [0, 0, 1] });
    return out;
  },
  breakers: () => ['mvOut', 'mvIn'],
  electrical: (p) => ({ ratedMVA: p.ratedMVA, pMaxMW: p.pMaxMW, qMaxMvar: p.ratedMVA, eta: p.eta }),
  view: [0.45, 0.55, -1],
  statusLamp: (p) => [p.length / 2 - 0.7, 2.25, -0.62],
  nameplate: (p) => ({ position: [pcsX(p, 0), 2.38, -0.62], rotationY: Math.PI, size: [0.8, 0.13] }),
  summary: (s) => `${fmt(s.P, 2)} MW`,
  live: (s, p) => [
    ['MV active power P', fmt(s.P, 3) + ' MW'],
    ['MV reactive power Q', fmt(s.Q, 3) + ' Mvar'],
    ['DC power', fmt(s.Pdc, 3) + ' MW'],
    ['Losses (PCS + transformer)', fmt(s.loss, 1) + ' kW'],
    ['Limits (discharge / charge)', fmt(s.limD, 2) + ' / ' + fmt(s.limC, 2) + ' MW'],
    ['State', !s.energized ? 'No grid voltage' : s.limited ? 'Limited by battery' : s.running ? 'Running' : 'Standby'],
  ],
  rated: (p) => [['Rating', `${p.pcsCount} × ${fmt(p.pcsMW, 2)} MW = ${fmt(p.pMaxMW, 2)} MW`], ['MV side', fmtVoltage(p.mvVoltage)], ['DC window', `${p.dcMin}–${p.dcMax} V`]],
  build: {
    high(ctx, p) { draw(ctx, p, true); },
    medium(ctx, p) { draw(ctx, p, false); },
    low(ctx, p) {
      ctx.box(p.length, 0.3, 2.6, 'lowDark', 0, 0.15, 0);
      const pcsLen = p.pcsCount * 1.25;
      ctx.box(pcsLen, 2.2, 1.2, 'lowGrey', -p.length / 2 + 0.2 + pcsLen / 2, 1.4, -0.0);
      ctx.box(1.4 * p.s, 1.7 * p.s, 2.0 * p.s, 'lowTank', txX(p), 0.3 + 0.85 * p.s, 0);
      ctx.box(1.1, 1.9, 1.4, 'lowGrey', p.length / 2 - 0.75, 1.25, 0);
    },
  },
});

function pcsX(p, i) {
  return -p.length / 2 + 0.2 + 1.25 * (i + 0.5);
}

function txX(p) {
  return -p.length / 2 + 0.2 + p.pcsCount * 1.25 + p.txLen / 2;
}

function draw(ctx, p, high) {
  const L = p.length;
  // steel skid base
  ctx.rbox(L, 0.3, 2.7, 'darkSteel', 0, 0.15, 0, { r: 0.02 });
  if (high) for (const z of [-1.3, 1.3]) for (let k = 0; k < 6; k++) ctx.box(0.12, 0.08, 0.1, 'yellow', -L / 2 + 0.3 + (k * (L - 0.6)) / 5, 0.32, z);
  // PCS cabinets, doors facing -z
  const pcsLen = p.pcsCount * 1.25;
  const x0 = -L / 2 + 0.2;
  ctx.rbox(pcsLen, 2.2, 1.2, 'cabinet', x0 + pcsLen / 2, 1.4, 0, { r: 0.03 });
  ctx.rbox(pcsLen + 0.06, 0.06, 1.28, 'dark', x0 + pcsLen / 2, 2.53, 0, { r: 0.02 });
  for (let i = 0; i < p.pcsCount; i++) {
    const x = pcsX(p, i);
    for (const dx of [-0.3, 0.3]) {
      ctx.rbox(0.58, 2.0, 0.03, 'cabinetDoor', x + dx, 1.42, -0.615, { r: 0.008 });
      ctx.box(0.36, 0.34, 0.006, 'vent', x + dx, 1.42 + 0.6, -0.633, { uv: [1, 3] });
      ctx.box(0.36, 0.34, 0.006, 'vent', x + dx, 1.42 - 0.62, -0.633, { uv: [1, 3] });
      if (high) ctx.handle(x + dx * 0.25, 1.42, -0.63, { ry: Math.PI });
    }
    ctx.plate([`PCS ${i + 1}  ${fmt(p.pcsMW, 1)} MW`], 0.7, 0.11, x, 2.3, -0.63, Math.PI, { bg: '#1d2329', fg: '#fff', center: true, border: false });
    ctx.rbox(0.5, 0.3, 0.12, 'dark', x, 0.45, -1.3 + 0.06, { r: 0.015 });
    ctx.box(0.08, 0.08, 0.7, 'cableDC', x, 0.4, -0.95);
  }
  // transformer in the middle
  const tg = ctx.group(txX(p), 0.3, 0);
  const s = p.s;
  ctx.within(tg, () => transformerBody(ctx, { s, hvKV: p.mvVoltage / 1000, lvGroups: [-0.35 * s, 0.35 * s], hvZ: [-0.45 * s, 0, 0.45 * s], padY: 0, depthK: 0.75 }));
  if (!high) ctx.box(0.02, 0.4, 0.6, 'dark', txX(p) - 0.71 * s, 1.3, 0);
  // ring main unit
  const rx = L / 2 - 0.75;
  ctx.rbox(1.1, 1.9, 1.4, 'cabinet', rx, 1.25, 0, { r: 0.02 });
  for (let k = 0; k < 3; k++) {
    const z = -0.45 + k * 0.45;
    ctx.rbox(0.03, 1.2, 0.4, 'cabinetDoor', rx + 0.56, 1.1, z, { r: 0.008 });
    ctx.box(0.01, 0.12, 0.2, k === 1 ? 'screen' : 'screenGreen', rx + 0.575, 1.85, z);
  }
  ctx.plate(['RMU  ' + fmtVoltage(p.mvVoltage)], 0.5, 0.1, rx + 0.575, 2.08, 0, Math.PI / 2, { bg: '#1d2329', fg: '#fff', center: true, border: false });
  if (high) {
    ctx.sign(rx + 0.575, 0.55, 0.45, Math.PI / 2, 0.14);
    ctx.handle(rx + 0.58, 1.1, -0.3, { ry: Math.PI / 2 });
    // LV busduct from PCS to transformer
    ctx.box(0.5, 0.25, 0.35, 'cabinet', x0 + pcsLen + 0.2, 2.25, 0);
  }
}
