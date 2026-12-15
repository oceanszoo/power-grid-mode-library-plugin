import { defineEquipment } from '../../core/registry.js';
import { fmt, fmtVoltage, stdAmps, umOf, bilOf } from '../../core/units.js';
import { pcsRatings } from './pcs.js';
import { transformerBody } from '../parts.js';
import { igbtStack, capacitorBank, reactor3, core3, winding } from '../subparts.js';
import { SQRT3, HZ } from '../../core/units.js';

const LV = 690; // PCS AC voltage on the LV side of the skid transformer

/**
 * MV power station ("MV skid"): PCS units, a step-up transformer and loop-feed
 * MV switchgear on one steel skid, delivered as one block. Common in large
 * storage plants. Ports dc1 … dcN take one battery container each; mvIn and
 * mvOut let you chain several skids on one MV feeder (daisy chain).
 */
export default defineEquipment({
  type: 'mv-skid',
  name: 'MV power station (PCS + transformer + MV switchgear)',
  category: 'conversion',
  role: 'converter',
  description: 'PCS, step-up transformer and loop-feed MV switchgear on one skid. Battery DC goes in, medium-voltage AC comes out. Skids can be chained on one MV feeder through the MV switchgear (mvIn → mvOut).',
  params: {
    pcsCount: { default: 2, min: 1, max: 4, integer: true, label: 'PCS units' },
    pcsMW: { default: 2.5, min: 0.5, max: 5, unit: 'MW', label: 'Power per PCS' },
    mvVoltage: { default: 34500, min: 4160, max: 40500, unit: 'V', label: 'MV voltage' },
    dcMin: { default: 1000, min: 300, max: 1500, unit: 'V', label: 'Lowest DC voltage' },
    dcMax: { default: 1500, min: 500, max: 2000, unit: 'V', label: 'Highest DC voltage' },
    eta: { default: 0.978, min: 0.9, max: 0.995, label: 'Efficiency PCS + transformer' },
    rmuCurrent: { default: 630, min: 200, max: 1250, unit: 'A', label: 'MV switch rated current' },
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
    out.push({ id: 'mvIn', kind: 'ac', label: 'MV switch incoming (from the next skid)', voltage: p.mvVoltage, ratedCurrent: p.rmuCurrent, position: [x, 0.35, 0.5], normal: [1, 0, 0], optional: true });
    out.push({ id: 'mvOut', kind: 'ac', label: 'MV switch outgoing (to the switchgear)', voltage: p.mvVoltage, ratedCurrent: p.rmuCurrent, position: [x, 0.35, -0.5], normal: [1, 0, 0] });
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
  parts: (p) => partsOf(p),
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
  // loop-feed MV switchgear
  const rx = L / 2 - 0.75;
  ctx.rbox(1.1, 1.9, 1.4, 'cabinet', rx, 1.25, 0, { r: 0.02 });
  for (let k = 0; k < 3; k++) {
    const z = -0.45 + k * 0.45;
    ctx.rbox(0.03, 1.2, 0.4, 'cabinetDoor', rx + 0.56, 1.1, z, { r: 0.008 });
    ctx.box(0.01, 0.12, 0.2, k === 1 ? 'screen' : 'screenGreen', rx + 0.575, 1.85, z);
  }
  ctx.plate(['MV SWITCH  ' + fmtVoltage(p.mvVoltage)], 0.5, 0.1, rx + 0.575, 2.08, 0, Math.PI / 2, { bg: '#1d2329', fg: '#fff', center: true, border: false });
  if (high) {
    ctx.sign(rx + 0.575, 0.55, 0.45, Math.PI / 2, 0.14);
    ctx.handle(rx + 0.58, 1.1, -0.3, { ry: Math.PI / 2 });
    // LV busduct from PCS to transformer
    ctx.box(0.5, 0.25, 0.35, 'cabinet', x0 + pcsLen + 0.2, 2.25, 0);
  }
}

/* ---------- sub-devices ---------- */

function skidRatings(p) {
  const pcs = pcsRatings({ pMaxMW: p.pcsMW, ratedMVA: p.pcsMW * 1.1, acVoltage: LV, dcMin: p.dcMin, dcMax: p.dcMax, eta: 1 - (1 - p.eta) * 0.6, depth: 0.9 });
  const umMV = umOf(p.mvVoltage);
  return {
    pcs,
    Imv: (p.ratedMVA * 1e6) / (SQRT3 * p.mvVoltage),
    Ilv: (p.pcsMW * 1.1 * 1e6) / (SQRT3 * LV),
    umMV,
    bil: bilOf(umMV),
    fuseA: stdAmps(((p.ratedMVA * 1e6) / (SQRT3 * p.mvVoltage)) * 2),
    kA: p.mvVoltage > 24000 ? 25 : 20,
    oilT: 0.9 * Math.pow(p.ratedMVA, 0.75) + 0.3,
  };
}

function partsOf(p) {
  const s = p.s;
  const rx = p.length / 2 - 0.75;
  const pitch = 0.45 * s;
  const R = skidRatings(p);
  const ukPct = p.ratedMVA > 4 ? 8 : 7;
  return [
    {
      id: 'pcs', name: 'PCS unit', group: 'conversion', path: 1,
      description: `One of ${p.pcsCount} PCS units (${fmt(p.pcsMW, 2)} MW): DC-link capacitors, IGBT stack and AC filter. Each takes one battery container and feeds one LV winding of the transformer.`,
      at: Array.from({ length: p.pcsCount }, (_, i) => [pcsX(p, i), 0.32, 0.05]), rot: 180,
      labels: Array.from({ length: p.pcsCount }, (_, i) => `PCS ${i + 1}`),
      size: [1.1, 2.05, 0.9],
      build(ctx) {
        ctx.quiet(() => {
          ctx.within(ctx.group(0, 0, 0.2), () => capacitorBank(ctx, 0.9, 0.35, 0.35, 3));
          ctx.within(ctx.group(0, 0.4, 0), () => igbtStack(ctx, 1.0, 1.0, 0.7, 3));
          ctx.within(ctx.group(0, 1.45, 0), () => reactor3(ctx, 0.9, 0.6, 0.4, { caps: false }));
        });
        if (!ctx.low) {
          // DC input bars, control board with fiber-optic gate links, AC output bars
          ctx.box(0.04, 0.32, 0.015, 'red', -0.5, 0.18, -0.3);
          ctx.box(0.04, 0.32, 0.015, 'dark', -0.44, 0.18, -0.3);
          ctx.box(0.02, 0.34, 0.26, 'pcb', 0.52, 1.0, 0.05);
          for (let k = 0; k < 6; k++) ctx.box(0.004, 0.004, 0.2, 'fiber', 0.51, 0.88 + k * 0.04, 0.05);
          for (let k = 0; k < 3; k++) ctx.box(0.04, 0.12, 0.01, ['phaseA', 'phaseB', 'phaseC'][k], -0.25 + k * 0.25, 2.0, -0.2);
        }
        ctx.mark('DC-link capacitors', 0, 0.2, 0.38);
        ctx.mark('IGBT stack (3 phase legs)', 0, 0.9, 0.36);
        ctx.mark('Liquid-cooled heat sink', -0.3, 0.6, 0.36);
        ctx.mark('AC filter reactor (LCL)', 0, 1.75, 0.21);
        ctx.mark('DC input (+ / −)', -0.47, 0.25, -0.31);
        ctx.mark('Control board (DSP, gate drivers)', 0.53, 1.1, 0.05);
        ctx.mark('AC output to the LV winding', 0, 2.0, -0.21);
      },
      live: (st, q, inst, station, i) => {
        const dc = st.ports?.['dc' + ((i ?? 0) + 1)];
        const pac = (st.P || 0) / q.pcsCount;
        const Iac = (Math.hypot(pac, (st.Q || 0) / q.pcsCount) * 1e6) / (SQRT3 * LV);
        return [
          ['AC power (share)', fmt(pac, 3) + ' MW'],
          ['DC power (share)', fmt((st.Pdc || 0) / q.pcsCount, 3) + ' MW'],
          ['DC voltage', dc ? fmt(dc.V, 0) + ' V' : `${q.dcMin}–${q.dcMax} V window`],
          ['DC current', dc ? fmt(Math.abs(dc.I), 0) + ' A' : '–'],
          ['AC current (690 V side)', fmt(Iac, 0) + ' A (' + fmt((Iac / R.Ilv) * 100, 0) + ' %)'],
          ['Losses (share)', fmt((st.loss || 0) / q.pcsCount, 1) + ' kW'],
          ['State', !st.energized ? 'No grid voltage' : st.running ? 'Running' : 'Standby'],
        ];
      },
      specs: () => [
        ['Rated power', `${fmt(p.pcsMW, 2)} MW / ${fmt(p.pcsMW * 1.1, 2)} MVA`],
        ['DC window', `${p.dcMin}–${p.dcMax} V, max ${fmt(R.pcs.Idc, 0)} A`],
        ['AC side', `${LV} V, ${fmt(R.Ilv, 0)} A, ${HZ} Hz`],
        ['IGBT modules', `${R.pcs.vces} V / ${R.pcs.modA} A` + (R.pcs.par > 1 ? `, ${R.pcs.par} in parallel` : '')],
        ['DC-link capacitance', fmt(R.pcs.Cdc * 1000, 1) + ' mF (film)'],
        ['Filter', `LCL, resonance ${fmt(R.pcs.fres, 0)} Hz`],
      ],
    },
    {
      id: 'transformer', name: 'Transformer core and windings', group: 'magnetic', path: 2,
      description: `The active part of the skid transformer: a three-limb core with the LV windings (one per PCS group) inside and the ${fmtVoltage(p.mvVoltage)} winding outside, in an oil tank.`,
      at: [txX(p), 0.36, 0], size: [0.5 * s, 1.3 * s, 1.3 * s],
      build(ctx) {
        ctx.quiet(() => {
          core3(ctx, 0.18 * s, 1.3 * s, pitch);
          for (const z of [-pitch, 0, pitch]) {
            ctx.within(ctx.group(0, 0.2 * s, z), () => winding(ctx, 0.11 * s, 0.15 * s, 0.9 * s, 'winding'));
            ctx.within(ctx.group(0, 0.17 * s, z), () => winding(ctx, 0.165 * s, 0.21 * s, 0.96 * s, 'copper', { taps: 5 }));
          }
        });
        if (!ctx.low) {
          // split LV winding: a pressboard barrier between the two PCS halves
          for (const z of [-pitch, 0, pitch]) ctx.lathe([[0.155 * s, 0], [0.162 * s, 0], [0.162 * s, 0.006], [0.155 * s, 0.006], [0.155 * s, 0]], 'pressboard', 0, 0.2 * s + 0.45 * s, z, { seg: 28 });
        }
        ctx.mark('Three-limb core', 0.09 * s, 1.24 * s, 0);
        ctx.mark(`MV winding (${fmtVoltage(p.mvVoltage)}, outer)`, 0.21 * s, 0.9 * s, -pitch);
        ctx.mark(`LV winding (${LV} V, split, inner)`, 0, 1.12 * s, pitch);
        ctx.mark('Barrier between the two LV halves', 0.162 * s, 0.65 * s, 0);
        ctx.mark('Tap leads (off-circuit tap changer)', 0.24 * s, 0.6 * s, pitch);
      },
      live: (st, q) => {
        const S = Math.hypot(st.P || 0, st.Q || 0);
        const k = S / q.ratedMVA;
        return [
          ['Load', fmt(S, 2) + ' MVA (' + fmt(k * 100, 0) + ' %)'],
          ['MV current', fmt((S * 1e6) / (SQRT3 * q.mvVoltage), 1) + ' A'],
          ['LV current (total)', fmt((S * 1e6) / (SQRT3 * LV), 0) + ' A'],
          ['Copper losses (model)', fmt(k * k * q.ratedMVA * 9, 1) + ' kW'],
          ['Voltage drop (model)', fmt(drop(st.P || 0, st.Q || 0, q.ratedMVA, ukPct), 2) + ' %'],
        ];
      },
      specs: () => [
        ['Rating', `${fmt(p.ratedMVA, 2)} MVA, ONAN`],
        ['Voltages', `${fmtVoltage(p.mvVoltage)} ±2 × 2.5 % / ${LV} V` + (p.pcsCount > 1 ? ' – ' + LV + ' V' : '')],
        ['Vector group', p.pcsCount > 1 ? 'Dy1y1 (split LV)' : 'Dyn1'],
        ['Short-circuit impedance', 'uk ' + ukPct + ' %'],
        ['Rated currents', `${fmt(R.Imv, 1)} A MV / ${fmt(R.Ilv, 0)} A per LV winding`],
        ['Oil', 'about ' + fmt(R.oilT, 1) + ' t mineral or ester oil'],
      ],
    },
    {
      id: 'rmu', name: 'Loop-feed MV switchgear', group: 'switching', path: 3, breaker: 'mvOut',
      description: 'Gas-insulated MV switchgear of the skid: two load-break switches for the incoming and outgoing feeder cables (daisy chain) and a circuit breaker that protects the transformer.',
      at: [rx, 0.32, 0], rot: 90, size: [1.2, 1.7, 0.9],
      build: (ctx) => rmu(ctx, p),
      live: (st, q, e, station) => {
        const io = st.ports?.mvOut;
        const ii = st.ports?.mvIn;
        const c = (port) => (station ? (station.sim.isBreakerClosed(e.id, port) ? 'closed' : 'OPEN') : 'closed');
        const S = Math.hypot(st.P || 0, st.Q || 0);
        return [
          ['Outgoing switch (to switchgear)', c('mvOut') + (io ? ` · ${fmt(Math.abs(io.I), 1)} A` : '')],
          ['Incoming switch (chain)', c('mvIn') + (ii ? ` · ${fmt(Math.abs(ii.I), 1)} A` : '')],
          ['Transformer breaker', st.energized === false ? 'open' : 'closed'],
          ['Transformer current', fmt((S * 1e6) / (SQRT3 * q.mvVoltage), 1) + ' A'],
          ['SF6 pressure (model)', '1.4 bar abs, OK'],
          ['Voltage indicators (VPIS)', st.energized === false ? 'off (no voltage)' : 'lit on all phases'],
          ['Rated current', q.rmuCurrent + ' A'],
        ];
      },
      specs: () => [
        ['Configuration', 'CCV: 2 cable switches + 1 vacuum breaker'],
        ['Voltage', `${fmtVoltage(p.mvVoltage)} (max. ${fmt(R.umMV / 1000, 1)} kV, BIL ${R.bil} kV)`],
        ['Rated current', `${p.rmuCurrent} A busbar and cable switches`],
        ['Short-time current', `${R.kA} kA for 3 s`],
        ['Insulation', 'SF6 gas at 1.4 bar abs, sealed for life'],
        ['Transformer protection', `self-powered relay, CT ratio ${stdAmps(R.Imv * 1.2)}/5 A`],
      ],
    },
  ];
}

/** Voltage drop across the transformer in % (IEC 60076-1 approximation) for P, Q in MW / Mvar. */
function drop(P, Q, Sr, uk, ur = 0.9) {
  const ux = Math.sqrt(uk * uk - ur * ur);
  const a = (P * ur + Q * ux) / Sr;
  const b = (P * ux - Q * ur) / Sr;
  return Math.abs(a + (b * b) / 200);
}

/** Loop-feed MV switchgear (ring main unit): sealed SF6 tank with three functional units, front facing +z, cable compartment below. */
function rmu(ctx, p) {
  const W = 1.2;
  const fz = 0.3;
  // gas tank (stainless steel) and front mimic panel
  ctx.rbox(W, 0.75, 0.5, 'steel', 0, 1.05, -0.08, { r: 0.03 });
  ctx.rbox(W, 0.6, 0.06, 'cabinetDoor', 0, 1.05, fz - 0.06, { r: 0.01 });
  // cable compartment below (front cover removed so the cable plugs can be seen)
  if (ctx.low) ctx.rbox(W, 0.6, 0.6, 'cabinet', 0, 0.3, 0, { r: 0.015 });
  else {
    ctx.box(W, 0.6, 0.02, 'cabinet', 0, 0.3, -0.29);
    for (const sx of [-1, 1]) ctx.box(0.02, 0.6, 0.6, 'cabinet', sx * (W / 2 - 0.01), 0.3, 0);
    ctx.box(W, 0.02, 0.6, 'darkSteel', 0, 0.01, 0);
    ctx.box(W - 0.04, 0.03, 0.02, 'cabinet', 0, 0.585, 0.29);
  }
  const xs = [-0.4, 0, 0.4];
  const names = ['Cable switch (incoming)', 'Vacuum breaker (transformer)', 'Cable switch (outgoing)'];
  xs.forEach((x, k) => {
    // mimic line, switch position indicator, operating shaft, VPIS lamps
    ctx.box(0.012, 0.42, 0.006, 'dark', x, 1.05, fz - 0.027);
    ctx.box(0.1, 0.05, 0.01, k === 1 ? 'red' : 'screenGreen', x, 1.12, fz - 0.025);
    ctx.cyl(0.03, 0.03, 0.04, 'black', x, 0.94, fz - 0.01, { rx: Math.PI / 2, seg: 12 });
    if (!ctx.low) {
      ctx.cyl(0.018, 0.018, 0.02, 'black', x + 0.1, 0.94, fz - 0.015, { rx: Math.PI / 2, seg: 10 });
      ctx.row(3, 0.014, 0.014, 0.008, 'ledAmber', x - 0.03, 1.3, fz - 0.025, [0.03, 0, 0]);
      ctx.box(0.06, 0.012, 0.006, 'black', x, 1.33, fz - 0.026);
    }
    ctx.mark(names[k], x, 1.12, fz - 0.02);
    // T-connectors on bushings in the cable compartment, cables going down
    if (!ctx.low) for (let j = 0; j < 3; j++) {
      const cx = x - 0.1 + j * 0.1;
      ctx.cyl(0.03, 0.035, 0.12, 'epoxy', cx, 0.48, 0.12, { seg: 12 });
      ctx.box(0.06, 0.06, 0.1, 'dark', cx, 0.4, 0.16);
      ctx.cyl(0.022, 0.022, 0.34, 'cableAC', cx, 0.2, 0.16, { seg: 10 });
      if (ctx.high) ctx.cyl(0.012, 0.012, 0.03, 'steel', cx, 0.4, 0.22, { rx: Math.PI / 2, seg: 8 });
    }
  });
  if (!ctx.low) {
    // pressure gauge, padlock hasps, ground bar, protection relay of the breaker
    ctx.cyl(0.045, 0.045, 0.02, 'dial', 0.5, 1.33, fz - 0.02, { rx: Math.PI / 2, seg: 20 });
    ctx.box(0.008, 0.03, 0.004, 'red', 0.5, 1.34, fz - 0.008);
    ctx.box(W - 0.1, 0.02, 0.03, 'copper', 0, 0.08, 0.2);
    ctx.box(0.16, 0.1, 0.03, 'dark', 0.12, 1.25, fz - 0.025);
    ctx.box(0.08, 0.03, 0.005, 'screen', 0.12, 1.27, fz - 0.008);
    ctx.box(0.02, 0.25, 0.02, 'cableAC', -0.55, 0.62, 0.0);
  }
  ctx.plate(['SF6  ' + fmtVoltage(p.mvVoltage)], 0.26, 0.07, -0.42, 1.38, fz - 0.026, 0, { bg: '#e8e8e8', center: true, border: false });
  ctx.mark('SF6 gas tank (sealed for life)', 0.3, 1.38, -0.08);
  ctx.mark('Gas pressure gauge', 0.5, 1.33, fz - 0.005);
  ctx.mark('Voltage presence indicators (VPIS)', -0.43, 1.3, fz - 0.015);
  ctx.mark('Self-powered protection relay', 0.12, 1.25, fz - 0.005);
  ctx.mark('Grounding switch shaft', 0.1, 0.94, fz);
  ctx.mark('T-connector (screened, plug-in)', -0.4, 0.42, 0.2);
  ctx.mark('MV cable', 0, 0.15, 0.18);
  ctx.mark('Ground bar', 0.3, 0.08, 0.22);
}
