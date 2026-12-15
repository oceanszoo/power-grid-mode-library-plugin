import { defineEquipment } from '../../core/registry.js';
import { fmt, fmtVoltage, SQRT3, stdAmps, umOf, bilOf, HZ, GAL } from '../../core/units.js';
import { transformerBody } from '../parts.js';
import { core3, winding, tapChanger, radiatorBank, conservator, fanUnit, transformerBushing, resistorCage } from '../subparts.js';

/**
 * Oil-immersed power transformer. Used as the step-up transformer of a power
 * block (0.69/34.5 kV) or as the main transformer (34.5/138 kV, 34.5/230 kV).
 * With lvWindings = 2 it has a double-split LV winding (ports lv1 and lv2):
 * two PCS on one step-up transformer, or two MV busbar sections on one main
 * transformer. The halves are loosely coupled (split factor Kf): a fault on
 * one half draws limited current and leaves the other half's voltage almost
 * unchanged. With 1 winding the LV port is "lv".
 */
export default defineEquipment({
  type: 'transformer',
  name: 'Step-up transformer',
  category: 'transformation',
  role: 'transformer',
  description: 'Changes the AC voltage: the PCS output (for example 690 V) goes up to the collection voltage (for example 34.5 kV). Losses: no-load (iron) losses all the time, load (copper) losses that grow with the square of the load.',
  params: {
    ratedMVA: { default: 5.5, min: 0.05, max: 1000, unit: 'MVA', label: 'Rated power' },
    hvVoltage: { default: 34500, min: 1000, max: 765000, unit: 'V', label: 'HV voltage' },
    lvVoltage: { default: 690, min: 200, max: 400000, unit: 'V', label: 'LV voltage' },
    lvWindings: { default: 2, options: [1, 2], label: 'LV windings (2 = double split)' },
    uk: { default: 0.07, min: 0.03, max: 0.2, label: 'Short-circuit impedance uk (HV to both LV halves together)' },
    splitFactor: { default: 3.5, min: 1, max: 4, label: 'Split factor Kf (double split: impedance between the LV halves ÷ uk; 3.5 for halves one above the other)' },
    vectorGroup: { default: 'Dyn1', label: 'Vector group (ANSI: the LV side lags the HV side by 30°, Dyn1 / YNd1; YNyn0d1 = grounded wye-wye with a buried delta tertiary)' },
    lvNeutral: { default: 'none', options: ['none', 'reactor', 'resistor'], label: 'MV neutral (X0) grounding of a grounded-wye LV winding: neutral grounding reactor (US practice at storage and renewable plants) or resistor' },
    ngrOhms: { default: 0, min: 0, max: 500, unit: 'Ω', label: 'Neutral reactor or resistor (0 = auto: a reactor keeps the MV system effectively grounded, X0/X1 = 2.5; a resistor limits a ground fault to 400 A)' },
    cooling: { default: 'ONAN', options: ['ONAN', 'ONAF', 'OFAF'], label: 'Cooling' },
    noLoadKW: { default: 0, min: 0, max: 500, unit: 'kW', label: 'No-load loss (0 = typical)' },
    loadLossKW: { default: 0, min: 0, max: 5000, unit: 'kW', label: 'Load loss at rated power (0 = typical)' },
  },
  derive: (p) => {
    const s = Math.max(0.45, Math.min(4, Math.cbrt(p.ratedMVA / 5.5)));
    return { s, hvH: 0.35 + (p.hvVoltage / 1000) * 0.015 };
  },
  size: (p) => [3.0 * p.s, 0.2 + 1.7 * p.s + Math.max(0.75 * p.s + 0.2 * p.s, p.hvH), padDepth(p)],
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
  electrical: (p) => elecOf(p),
  statusLamp: (p) => [0.71 * p.s + 0.02, 0.2 + 1.7 * p.s * 0.9, -0.6 * p.s],
  nameplate: (p) => ({ position: [0.72 * p.s, 0.2 + 1.7 * p.s * 0.72, 0.35 * p.s], rotationY: Math.PI / 2, size: [0.6, 0.14] }),
  summary: (s) => `${fmt(s.loading * 100, 0)} %`,
  live: (s, p) => [
    ['Load', fmt(s.S, 2) + ' MVA (' + fmt(s.loading * 100, 0) + ' %)'],
    ['HV side P / Q', fmt(s.P, 3) + ' MW / ' + fmt(s.Q, 3) + ' Mvar'],
    ['HV current', fmt((s.S * 1e6) / (SQRT3 * p.hvVoltage), 1) + ' A'],
    ['LV current (total)', fmt((s.S * 1e6) / (SQRT3 * p.lvVoltage), 0) + ' A'],
    ...(p.lvWindings === 2 ? [['LV half 1 / half 2', halvesText(s, p)]] : []),
    ['Losses', fmt(s.loss, 1) + ' kW'],
  ],
  rated: (p) => [
    ['Rating', fmt(p.ratedMVA, 2) + ' MVA, ' + p.cooling],
    ['Voltages', fmtVoltage(p.hvVoltage) + ' / ' + fmtVoltage(p.lvVoltage) + (p.lvWindings === 2 ? ' (double split)' : '')],
    ['Vector group', p.vectorGroup],
    ['uk', fmt(p.uk * 100, 1) + ' %'],
    ...(p.lvWindings === 2 ? [['Split windings', splitText(p)]] : []),
    ...(windingsOf(p).tertiary ? [['Tertiary', 'buried delta (stabilizing, not brought out)']] : []),
    ...(mvNeutral(p) ? [['MV neutral (X0)', neutralText(mvNeutral(p))]] : []),
  ],
  parts: (p) => partsOf(p),
  build: {
    high(ctx, p) { draw(ctx, p); },
    medium(ctx, p) { draw(ctx, p); },
    low(ctx, p) { draw(ctx, p); },
  },
});

function elecOf(p) {
  return {
    ratedMVA: p.ratedMVA,
    noLoadKW: p.noLoadKW || p.ratedMVA * 1000 * 0.0008 * Math.pow(p.ratedMVA / 5.5, -0.15),
    loadLossKW: p.loadLossKW || p.ratedMVA * 1000 * 0.0075 * Math.pow(p.ratedMVA / 5.5, -0.15),
    uk: p.uk,
    i0: 0.005,
    split: p.lvWindings === 2 ? splitImpedances(p) : null,
    mvNeutral: mvNeutral(p),
  };
}

/** Winding letters of the vector group: 'YNyn0d1' → HV 'YN', LV 'yn', tertiary delta. */
export function windingsOf(p) {
  const g = String(p.vectorGroup || 'Dyn1').match(/[A-Z]+|[a-z]+/g) || ['D', 'yn'];
  const lv = g[1] || 'yn';
  return { hv: g[0], lv, lvGrounded: /^yn/.test(lv), tertiary: p.lvWindings !== 2 && g.length >= 3 && g[2] === 'd' };
}

/**
 * Grounding of the MV star point (X0) of a transformer whose LV winding is a grounded wye,
 * the North American practice at storage and renewable plants: main transformer YNyn0 with a
 * buried delta tertiary, and a neutral grounding reactor (or resistor) between X0 and the ground grid.
 * Bolted single-line-to-ground fault on the MV bus, fed through the transformer from a strong grid:
 * X1 = X2 = uk·V²/S, X0 ≈ 0.85·X1 with a delta tertiary (1.0 without), Z0 = jX0 + 3·Zn,
 * If = 3·Vph ÷ |2·Z1 + Z0|. Healthy-phase voltage (pu of Vph) = |(a²−1)·Z0 + (a²−a)·Z1| ÷ |2·Z1 + Z0|.
 * Effectively grounded (IEEE C62.92.1) when X0/X1 ≤ 3 and R0/X1 ≤ 1: healthy phases stay below about 1.4 pu.
 * Auto size: a reactor at X0/X1 = 2.5 (fault current ≈ 2/3 of the three-phase current), a resistor for 400 A.
 * @returns {null|{kind:string, tertiary:boolean, ohms:number, X1:number, X0:number, If:number, I3:number, x0x1:number, r0x1:number, factor:number, effective:boolean, seconds:number, Vph:number}}
 */
export function mvNeutral(p) {
  const kind = p.lvNeutral;
  const w = windingsOf(p);
  if (!(kind === 'reactor' || kind === 'resistor') || p.lvWindings === 2 || !(p.lvVoltage >= 1000) || !w.lvGrounded) return null;
  const Vph = p.lvVoltage / SQRT3;
  const X1 = (p.uk * p.lvVoltage * p.lvVoltage) / (p.ratedMVA * 1e6);
  const X0 = (w.tertiary ? 0.85 : 1) * X1;
  const auto = kind === 'reactor' ? (2.5 * X1 - X0) / 3 : Vph / 400;
  const ohms = p.ngrOhms > 0 ? p.ngrOhms : auto;
  const R0 = kind === 'resistor' ? 3 * ohms : 0;
  const X0t = X0 + (kind === 'reactor' ? 3 * ohms : 0);
  // complex numbers as [re, im]; Z1 = jX1, Z0 = R0 + jX0t, a² − 1 = −1.5 − j0.866, a² − a = −j1.732
  const den = Math.hypot(R0, 2 * X1 + X0t);
  const re = -1.5 * R0 + 0.866 * X0t + 1.732 * X1;
  const im = -0.866 * R0 - 1.5 * X0t;
  return {
    kind, tertiary: w.tertiary, ohms, X1, X0, Vph,
    If: (3 * Vph) / den,
    I3: Vph / X1,
    x0x1: X0t / X1,
    r0x1: R0 / X1,
    factor: Math.hypot(re, im) / den,
    effective: X0t / X1 <= 3 && R0 / X1 <= 1,
    seconds: 10,
  };
}

function neutralText(n) {
  return `${n.kind} ${fmt(n.ohms, n.ohms < 10 ? 2 : 1)} Ω, ${n.If >= 1000 ? fmt(n.If / 1000, 1) + ' kA' : fmt(n.If, 0) + ' A'} for ${n.seconds} s, ${n.effective ? 'effectively grounded' : 'not effectively grounded'}`;
}

/**
 * Impedances of a double-split transformer, in pu of the full rating (IEC 60076-8 equivalent star):
 * through (HV to both halves together) uk; half-crossing (HV to one half) uk·(1 + Kf/4);
 * between the two halves Kf·uk; star branches x1 (HV) = uk·(1 − Kf/4), x2 (each half) = uk·Kf/2.
 * healthy: voltage left on one half during a bolted fault on the other (strong grid) = x2 ÷ (x1 + x2).
 */
export function splitImpedances(p) {
  const kf = p.lvWindings === 2 ? (p.splitFactor ?? 3.5) : 0;
  const x1 = p.uk * (1 - kf / 4);
  const x2 = (p.uk * kf) / 2;
  return { kf, through: p.uk, half: x1 + x2, between: 2 * x2, x1, x2, healthy: kf ? x2 / (x1 + x2) : 0 };
}

const splitText = (p) => {
  const z = splitImpedances(p);
  return `Kf ${fmt(z.kf, 1)}: HV to one half ${fmt(z.half * 100, 1)} %, between the halves ${fmt(z.between * 100, 1)} %`;
};

/** Load of each LV half (rated half the transformer) from the simulator state. */
function halvesText(s, p) {
  const h = s.halves || [{ S: (s.S || 0) / 2 }, { S: (s.S || 0) / 2 }];
  return h.map((x) => fmt(x.S, 2)).join(' / ') + ' MVA (' + h.map((x) => fmt((x.S / (p.ratedMVA / 2)) * 100, 0)).join(' / ') + ' %)';
}

/** Depth of the foundation pad: room for the neutral grounding reactor or resistor beside the tank. */
function padDepth(p) {
  return mvNeutral(p) ? Math.max(3.6 * p.s, 2.6 * p.s + 2.9) : 3.6 * p.s;
}

function lvGroups(p) {
  return p.lvWindings === 2 ? [-0.62 * p.s, 0.62 * p.s] : [0];
}

function draw(ctx, p) {
  const s = p.s;
  ctx.pad(3.0 * s, padDepth(p), 0.2);
  const b = transformerBody(ctx, { s, hvKV: p.hvVoltage / 1000, lvGroups: lvGroups(p) });
  ctx.plate([`${fmt(p.ratedMVA, p.ratedMVA < 10 ? 1 : 0)} MVA  ${fmtVoltage(p.hvVoltage)}/${fmtVoltage(p.lvVoltage)}`, `${p.vectorGroup}  uk ${fmt(p.uk * 100, 1)} %  ${p.cooling}`], 0.62, 0.2, b.W / 2 + 0.02, 0.2 + b.H * 0.45, 0.3 * s, Math.PI / 2);
  if (ctx.high) ctx.sign(b.W / 2 + 0.02, 0.2 + b.H * 0.45, -0.3 * s, Math.PI / 2, 0.2);
  const n = neutralOf(p);
  if (n) {
    ctx.bushing(n.hb, 0.05, 0.1, Math.max(3, Math.round(n.hb * 8)), 'porcelainBrown', ...n.bushing);
    ctx.within(ctx.group(...n.device), () => neutralGround(ctx));
    if (!ctx.low) ctx.pipe([[n.bushing[0], n.bushing[1] + n.hb, n.bushing[2]], [n.bushing[0] + 0.2, n.bushing[1] + n.hb + 0.1, n.bushing[2] - 0.1], [n.device[0], n.device[1] + NG_TOP, n.device[2]]], 0.02, 'wire');
  }
  const m = mvNeutralOf(p);
  if (m) {
    ctx.bushing(m.hb, 0.04, 0.08, 3, 'porcelainBrown', ...m.bushing);
    ctx.within(ctx.group(...m.device), () => (m.kind === 'reactor' ? groundingReactor(ctx) : resistorCage(ctx, 0.9, 1.25, 1.1)));
    if (!ctx.low) ctx.pipe([[m.bushing[0], m.bushing[1] + m.hb, m.bushing[2]], [m.bushing[0], m.bushing[1] + m.hb + 0.15, m.device[2] + 0.3], [m.device[0], m.device[1] + m.top + 0.15, m.device[2] + 0.3], [m.device[0], m.device[1] + m.top, m.device[2]]], 0.025, 'wire');
  }
}

/** HV neutral of a high-voltage star winding (YN...): H0 bushing on the cover and its ground connection beside the tank. */
function neutralOf(p) {
  if (!(p.hvVoltage > 52000 && /^yn/i.test(p.vectorGroup))) return null;
  const s = p.s;
  const top = 0.2 + 1.7 * s;
  return { hb: 0.35 + (p.hvVoltage / 1000) * 0.005, bushing: [0.35 * s, top, -1.0 * s], device: [0.7 * s + 0.6 * s, 0.2, -1.3 * s - 0.35 * s] };
}

/** MV neutral (X0) of a grounded-wye LV winding with a neutral grounding reactor or resistor beside the tank. */
function mvNeutralOf(p) {
  const n = mvNeutral(p);
  if (!n) return null;
  const s = p.s;
  return { kind: n.kind, hb: 0.3, bushing: [-0.3 * s, 0.2 + 1.7 * s, -0.55 * s], device: [-0.75 * s - 0.55, 0.2, -1.3 * s - 0.75], top: n.kind === 'reactor' ? GR_TOP : 2.2 };
}

const NG_TOP = 1.55; // top of the HV neutral ground connection
const GR_TOP = 1.95; // top terminal of the grounding reactor

/** HV neutral ground (US practice, solidly grounded): conductor through a neutral CT to the ground grid. */
function neutralGround(ctx) {
  ctx.box(0.5, 0.06, 0.4, 'galvanized', 0, 0.03, 0);
  ctx.box(0.1, NG_TOP - 0.1, 0.1, 'galvanized', -0.12, (NG_TOP - 0.1) / 2 + 0.06, 0);
  // neutral conductor down the post, through the ring CT, to the ground pad
  ctx.box(0.03, NG_TOP - 0.05, 0.03, 'copper', 0.05, (NG_TOP - 0.05) / 2 + 0.06, 0);
  ctx.cyl(0.11, 0.11, 0.1, 'dark', 0.05, 1.1, 0, { seg: 20 });
  ctx.box(0.26, 0.32, 0.16, 'cabinet', -0.12, 0.7, 0.13);
  if (!ctx.low) {
    ctx.box(0.008, 0.36, 0.008, 'black', -0.02, 0.92, 0.06);
    ctx.box(0.16, 0.04, 0.1, 'copper', 0.12, 0.08, 0);
    ctx.box(0.03, 0.006, 0.6, 'earthGreen', 0.12, 0.004, 0.3);
  }
  ctx.mark('Neutral conductor (H0 to the ground grid)', 0.05, 1.4, 0.02);
  ctx.mark('Neutral CT (51N and 87N relays)', 0.05, 1.1, 0.11);
  ctx.mark('CT terminal box', -0.12, 0.7, 0.21);
  ctx.mark('Ground grid connection', 0.12, 0.08, 0.05);
  ctx.mark('Steel support', -0.12, 0.4, 0.05);
}

/** Neutral grounding reactor: dry-type air-core coil on post insulators, ring CT and ground lead. */
function groundingReactor(ctx) {
  ctx.box(1.0, 0.08, 1.0, 'galvanized', 0, 0.36, 0);
  for (const [x, z] of [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]]) ctx.box(0.08, 0.36, 0.08, 'galvanized', x, 0.18, z);
  for (const [x, z] of [[-0.3, 0], [0.15, -0.26], [0.15, 0.26]]) ctx.bushing(0.5, 0.04, 0.08, 4, 'insulatorGrey', x, 0.4, z);
  ctx.cyl(0.45, 0.45, 0.95, 'dark', 0, 1.38, 0, { seg: 32 });
  if (!ctx.low) {
    // cooling ducts between the coil layers, aluminum spiders, terminals
    for (const y of [1.08, 1.38, 1.68]) ctx.cyl(0.455, 0.455, 0.03, 'epoxy', 0, y, 0, { seg: 32 });
    for (const a of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
      ctx.box(0.95, 0.04, 0.06, 'aluminium', 0, 1.88, 0, { ry: a });
      ctx.box(0.95, 0.04, 0.06, 'aluminium', 0, 0.9, 0, { ry: a });
    }
    ctx.box(0.12, 0.05, 0.08, 'aluminium', 0, GR_TOP - 0.02, 0.3);
    ctx.box(0.12, 0.05, 0.08, 'aluminium', 0.48, 0.92, 0);
    // ground lead from the bottom terminal through the ring CT
    ctx.pipe([[0.52, 0.92, 0], [0.62, 0.92, 0], [0.62, 0.06, 0]], 0.018, 'copper');
    ctx.cyl(0.08, 0.08, 0.07, 'black', 0.62, 0.6, 0, { seg: 16 });
    ctx.box(0.03, 0.006, 0.5, 'earthGreen', 0.62, 0.004, 0.25);
  }
  ctx.mark('Air-core reactor coil (aluminum conductor in epoxy)', 0, 1.38, 0.46);
  ctx.mark('Post insulators', -0.3, 0.6, 0.06);
  ctx.mark('Top terminal (cable from the X0 bushing)', 0, GR_TOP, 0.3);
  ctx.mark('Ring CT on the ground lead (51N)', 0.62, 0.6, 0.08);
  ctx.mark('Ground connection to the station grid', 0.62, 0.06, 0.1);
  ctx.mark('Steel frame', 0.42, 0.18, 0.46);
}

/* ---------- sub-devices ---------- */

/** Standard CT primary (A) at or above a current. */
const ctOf = (a) => [100, 150, 200, 300, 400, 600, 800, 1000, 1200, 1500, 2000, 3000, 4000, 5000].find((x) => x >= a) || 5000;

const PHASES = ['Phase A', 'Phase B', 'Phase C'];
const k = (s) => Math.max(0, s.loading || 0);
const hvAmps = (s, p) => ((s.S || 0) * 1e6) / (SQRT3 * p.hvVoltage);
const lvAmps = (s, p) => ((s.S || 0) * 1e6) / (SQRT3 * p.lvVoltage);
const on = (s) => s.energized !== false;
const oilTop = (s) => 25 + 40 * Math.pow(k(s), 1.6);

/** Tap changer type: on-load for large or high-voltage units, off-circuit for small ones. */
export function tapKind(p) {
  return p.hvVoltage > 52000 || p.ratedMVA >= 20 ? 'oltc' : 'detc';
}

/** Rated values of the sub-devices (simple engineering rules; "model" marks estimates). */
export function transformerRatings(p) {
  const e = elecOf(p);
  const vg = String(p.vectorGroup || 'Dyn1');
  const hvStar = /^y/i.test(vg);
  const lvStar = /^y/.test(vg.replace(/^[A-Z]+/, '')); // 'Dyn1' → 'yn1'
  const voltsPerTurn = 0.45 * Math.sqrt(p.ratedMVA * 1000); // e_t ≈ k·√S(kVA), k ≈ 0.45 for three-phase oil transformers
  const hvPhaseV = hvStar ? p.hvVoltage / SQRT3 : p.hvVoltage;
  const lvPhaseV = lvStar ? p.lvVoltage / SQRT3 : p.lvVoltage;
  const Ihv = (p.ratedMVA * 1e6) / (SQRT3 * p.hvVoltage);
  const Ilv = (p.ratedMVA * 1e6) / (SQRT3 * p.lvVoltage);
  const umHV = umOf(p.hvVoltage);
  const umLV = umOf(p.lvVoltage);
  return {
    e, hvStar, lvStar, voltsPerTurn,
    nHV: Math.round(hvPhaseV / voltsPerTurn),
    nLV: Math.max(1, Math.round(lvPhaseV / voltsPerTurn)),
    Ihv, Ilv, umHV, umLV,
    bilHV: bilOf(umHV),
    bilLV: bilOf(umLV),
    coreKg: (e.noLoadKW * 1000) / 1.3,
    oilT: 0.9 * Math.pow(p.ratedMVA, 0.75) + 0.3,
  };
}

function partsOf(p) {
  const s = p.s;
  const y0 = 0.2;
  const W = 1.4 * s;
  const D = 2.6 * s;
  const H = 1.7 * s;
  const top = y0 + H;
  const limbs = [-0.6 * s, 0, 0.6 * s];
  const limbW = 0.2 * s;
  const coreY = y0 + 0.08 * s;
  const coreH = 1.42 * s;
  const yoke = limbW * 1.1;
  const wY = coreY + yoke + 0.03 * s;
  const wH = coreH - 2 * yoke - 0.06 * s;
  const R = transformerRatings(p);
  const e = R.e;
  const rk = Math.max(0.6, Math.min(1, s)) * Math.max(1, s * 0.7);
  const hvH = p.hvH;
  const lvH = 0.3 * Math.max(0.6, s);
  const lvZ = [];
  const lvLabels = [];
  lvGroups(p).forEach((zc, g, all) => [-0.23 * s, 0, 0.23 * s].forEach((dz, j) => {
    lvZ.push(zc + dz);
    lvLabels.push((all.length > 1 ? `LV${g + 1} ` : 'LV ') + 'abc'[j]);
  }));
  const split = p.lvWindings === 2;
  const oltc = tapKind(p) === 'oltc';
  const fans = p.cooling !== 'ONAN';
  const condenser = p.hvVoltage > 52000;
  const nFin = Math.round(24 * s);
  const tapStep = oltc ? 0.0125 : 0.025;
  const wTemp = (st, extra) => oilTop(st) + extra * Math.pow(k(st), 1.6);
  const mvN = mvNeutral(p);
  return [
    {
      id: 'core', view: [1, 0.6, 0.35], name: 'Magnetic core', group: 'magnetic',
      description: 'Three limbs of thin grain-oriented silicon-steel sheets. The alternating flux in the core links the LV and HV windings. Magnetising the core costs the no-load (iron) losses, all the time the transformer is energised, even with no load.',
      at: [0, coreY, 0], size: [limbW, coreH, 1.2 * s + limbW * 1.6],
      explode: [0, 0, 0],
      build: (ctx) => core3(ctx, limbW, coreH, 0.6 * s),
      live: (st) => [
        ['Flux density (model)', on(st) ? '1.7 T peak' : '0 T (not energised)'],
        ['No-load (iron) losses', fmt(on(st) ? e.noLoadKW : 0, 1) + ' kW'],
        ['Magnetising current', fmt(on(st) ? e.i0 * 100 : 0, 1) + ' % of rated'],
        ['Core temperature (model)', fmt(on(st) ? oilTop(st) + 8 : 20, 0) + ' °C'],
        ['Hum (model)', on(st) ? `${2 * HZ} Hz, about 60 dB(A) at 1 m` : 'silent'],
      ],
      specs: () => [
        ['Construction', 'three-limb core, step-lap mitred joints'],
        ['Steel', 'grain-oriented silicon steel, 0.27 mm sheets'],
        ['Flux density at rated voltage', '1.7 T'],
        ['No-load losses', fmt(e.noLoadKW, 1) + ' kW'],
        ['Core mass (model)', fmt(R.coreKg / 1000, 1) + ' t'],
      ],
    },
    {
      id: 'lv-winding', view: [1, 0.6, 0.35], name: split ? 'LV windings (double split)' : 'LV winding', group: 'magnetic', path: 1,
      description: split
        ? `Inner copper windings on each limb, split in two halves (one above the other), each with its own leads and its own ${p.hvVoltage > 52000 ? 'busbar section' : 'PCS'}. Both halves face the same HV winding, but they are only loosely coupled to each other (split factor Kf ${fmt(splitImpedances(p).kf, 1)}): a short circuit on one half draws limited current and leaves about ${fmt(splitImpedances(p).healthy * 100, 0)} % voltage on the other half, so its ${p.hvVoltage > 52000 ? 'feeders keep' : 'PCS keeps'} running. Low voltage, high current.`
        : 'Inner copper winding on each limb, on the low-voltage side. Few turns of thick conductor: low voltage, high current.',
      at: limbs.map((z) => [0, wY, z]), labels: PHASES, size: [0.38 * s, wH, 0.38 * s],
      explode: limbs.map(() => [0, 0, 0]),
      build: (ctx) => {
        const name = R.Ilv > 1500 ? 'Copper foil winding' : 'Copper conductor (disc coils)';
        if (!split) return winding(ctx, 0.13 * s, 0.19 * s, wH, 'winding', { name });
        const h = wH * 0.47;
        const [a, b] = p.hvVoltage > 52000 ? ['busbar section A', 'busbar section B'] : ['PCS 1', 'PCS 2'];
        winding(ctx, 0.13 * s, 0.19 * s, h, 'winding', { name: `${name} (lower half: ${a})` });
        ctx.within(ctx.group(0, wH - h, 0), () => winding(ctx, 0.13 * s, 0.19 * s, h, 'winding', { name: `Upper half (${b})` }));
      },
      live: (st, q, inst, station, i) => [
        ...(split
          ? [[PHASES[i] + ' current, half 1 / half 2', (st.halves || [{ S: (st.S || 0) / 2 }, { S: (st.S || 0) / 2 }]).map((h) => fmt((h.S * 1e6) / (SQRT3 * q.lvVoltage), 0)).join(' / ') + ' A'],
            ['If one half has a short circuit', 'the other keeps ' + fmt(splitImpedances(q).healthy * 100, 0) + ' % voltage']]
          : [[PHASES[i] + ' current', fmt(lvAmps(st, q), 0) + ' A']]),
        ['Voltage (line to line)', fmtVoltage(q.lvVoltage)],
        ['Current density (model)', fmt(3.0 * k(st), 2) + ' A/mm²'],
        ['Copper losses, this phase', fmt((e.loadLossKW * k(st) * k(st)) / 6, 1) + ' kW'],
        ['Winding temperature (model)', fmt(wTemp(st, 18), 0) + ' °C'],
      ],
      specs: () => [
        ['Voltage', fmtVoltage(p.lvVoltage) + (R.lvStar ? ' (star, ' + fmt(p.lvVoltage / SQRT3, 0) + ' V per phase)' : ' (delta)')],
        ['Rated current', fmt(R.Ilv / (split ? 2 : 1), 0) + ' A' + (split ? ' per half' : '')],
        ...(split ? [['Split factor', `Kf ${fmt(splitImpedances(p).kf, 1)} (impedance between the halves ÷ uk)`], ['Impedance HV to one half', fmt(splitImpedances(p).half * 100, 1) + ' % (on the full rating)']] : []),
        ['Turns per phase (model)', String(R.nLV) + ' at ' + fmt(R.voltsPerTurn, 0) + ' V per turn'],
        ['Conductor', R.Ilv > 1500 ? 'copper foil, paper insulated' : 'paper-insulated copper strip'],
        ['Insulation level', 'max. ' + fmt(R.umLV / 1000, 1) + ' kV' + (R.bilLV ? ', BIL ' + R.bilLV + ' kV' : '')],
      ],
    },
    {
      id: 'hv-winding', view: [1, 0.6, 0.35], name: 'HV winding', group: 'magnetic', path: 2,
      description: 'Outer winding on each limb: many turns of thinner conductor, on the high-voltage side. It has taps that the tap changer selects to adjust the voltage ratio.',
      at: limbs.map((z) => [0, wY, z]), labels: PHASES, size: [0.58 * s, wH, 0.58 * s],
      explode: limbs.map(() => [0, wH + yoke + 0.15 * s, 0]),
      build: (ctx) => winding(ctx, 0.215 * s, 0.285 * s, wH, 'winding', { taps: oltc ? 5 : 3 }),
      live: (st, q, inst, station, i) => [
        [PHASES[i] + ' current', fmt(hvAmps(st, q), 1) + ' A'],
        ['Voltage (line to line)', fmtVoltage(q.hvVoltage)],
        ['Voltage ratio', fmt(q.hvVoltage / q.lvVoltage, 2) + ' : 1 (tap ' + (oltc ? '9' : '3') + ')'],
        ['Copper losses, this phase', fmt((e.loadLossKW * k(st) * k(st)) / 6, 1) + ' kW'],
        ['Hot-spot temperature (model)', fmt(wTemp(st, 23), 0) + ' °C (limit 98 °C for normal ageing)'],
      ],
      specs: () => [
        ['Voltage', fmtVoltage(p.hvVoltage) + (R.hvStar ? ' (star)' : ' (delta)')],
        ['Rated current', fmt(R.Ihv, 1) + ' A'],
        ['Turns per phase (model)', String(R.nHV)],
        ['Taps', oltc ? '±8 × 1.25 % (17 positions)' : '±2 × 2.5 % (5 positions)'],
        ['Insulation level', 'max. ' + fmt(R.umHV / 1000, 1) + ' kV, BIL ' + R.bilHV + ' kV'],
        ['Load losses (all three phases)', fmt(e.loadLossKW, 1) + ' kW at rated current'],
      ],
    },
    {
      id: 'tap-changer', name: oltc ? 'On-load tap changer (OLTC)' : 'Off-circuit tap changer', group: 'control',
      description: oltc
        ? 'Changes the HV winding taps while the transformer carries load, so the voltage ratio follows the grid voltage. Driven by a motor, controlled by a voltage regulator.'
        : 'Selects the HV winding tap (for example 34.5 kV ±2×2.5 %). It may only be moved when the transformer is switched off, so it is set once for the local grid voltage.',
      at: [W / 2 + 0.12 * s, y0 + H * 0.3, -D / 2 + 0.3 * s], rot: 90, size: [0.3 * s, H * 0.75, 0.3 * s],
      explode: [0.9 * s, 0, -0.3 * s],
      build: (ctx) => tapChanger(ctx, 0.3 * s, H * 0.75, 0.3 * s, { position: oltc ? '9' : '3', oltc }),
      live: (st) => [
        ['Type', oltc ? 'On-load (OLTC), 17 positions' : 'Off-circuit, 5 positions'],
        ['Position', oltc ? '9 of 17 (nominal ratio)' : '3 of 5 (nominal ratio)'],
        ['Range', oltc ? '±8 × 1.25 %' : '±2 × 2.5 %'],
        ['One step changes the HV voltage by', fmt((p.hvVoltage * tapStep) / 1000, 2) + ' kV'],
        ['Control', oltc ? (on(st) ? 'automatic voltage regulator, remote' : 'blocked (de-energised)') : 'manual, only when switched off'],
        ...(oltc ? [['Operations counted (model)', '1 284']] : []),
      ],
      specs: () => [
        ['Type', oltc ? 'on-load tap changer, vacuum diverter switch' : 'off-circuit tap changer (de-energised)'],
        ['Positions', oltc ? '17 (±8 × 1.25 %)' : '5 (±2 × 2.5 %)'],
        ['Rated through current', fmt(R.Ihv, 1) + ' A'],
        ['Step voltage', fmt(p.hvVoltage * tapStep, 0) + ' V'],
        ['Drive', oltc ? 'motor drive, hand crank for emergencies' : 'hand wheel with padlock'],
      ],
    },
    {
      id: 'hv-bushing', view: [1, 0.6, 0.35], name: 'HV bushings', group: 'conductor', path: 3,
      description: 'Porcelain or composite insulators that bring the HV conductors out through the grounded tank cover. Longer for higher voltage; the sheds make the creepage path long enough for rain and dirt.',
      at: limbs.map((z) => [0.35 * s, top, z]), labels: PHASES, size: [0.24 * rk, hvH, 0.24 * rk],
      explode: limbs.map(() => [0, 1.6 * s, 0]),
      build: (ctx) => transformerBushing(ctx, hvH, 0.06 * rk, 0.12 * rk, Math.max(4, Math.round(hvH * 9)), 'porcelainBrown', { oil: condenser }),
      live: (st, q) => [
        ['Voltage to ground', fmtVoltage(q.hvVoltage / SQRT3)],
        ['Current', fmt(hvAmps(st, q), 1) + ' A'],
        ['Loading', fmt((hvAmps(st, q) / stdAmps(R.Ihv * 1.2)) * 100, 0) + ' %'],
        ...(condenser ? [['Oil level', 'normal'], ['Capacitance C1 (model)', '420 pF (no change)']] : []),
      ],
      specs: () => [
        ['Type', condenser ? 'oil-impregnated paper (condenser) bushing' : 'solid porcelain bushing'],
        ['Rated voltage', 'max. ' + fmt(R.umHV / 1000, 1) + ' kV'],
        ['Rated current', stdAmps(R.Ihv * 1.2) + ' A'],
        ['Lightning impulse (BIL)', R.bilHV + ' kV'],
        ['Creepage distance', fmt((25 * R.umHV) / 1000, 0) + ' mm (25 mm per kV)'],
      ],
    },
    {
      id: 'lv-bushing', view: [-1, 0.6, 0.35], name: 'LV bushings', group: 'conductor',
      description: 'Short bushings for the low-voltage, high-current side. The LV cables or busbars from the PCS connect here.',
      at: lvZ.map((z) => [-0.3 * s, top, z]), labels: lvLabels, size: [0.2 * rk, lvH, 0.2 * rk],
      explode: lvZ.map(() => [0, 1.6 * s, 0]),
      build: (ctx) => transformerBushing(ctx, lvH, 0.06 * rk, 0.1 * rk, 2, 'porcelainWhite'),
      live: (st, q, inst, station, i) => [
        ['Current', fmt(split && st.halves ? (st.halves[i < 3 ? 0 : 1].S * 1e6) / (SQRT3 * q.lvVoltage) : lvAmps(st, q) / (split ? 2 : 1), 0) + ' A' + (split ? ` (half ${i < 3 ? 1 : 2})` : '')],
        ['Voltage to ground', fmtVoltage(q.lvVoltage / SQRT3)],
        ['Terminal temperature (model)', fmt(35 + 35 * k(st) * k(st), 0) + ' °C'],
      ],
      specs: () => [
        ['Type', 'porcelain bushing with copper stem'],
        ['Rated voltage', 'max. ' + fmt(R.umLV / 1000, 1) + ' kV'],
        ['Rated current', stdAmps((R.Ilv / (split ? 2 : 1)) * 1.2) + ' A'],
        ['Connection', p.hvVoltage > 52000 ? 'cable or busbar to the MV switchgear' : 'cable lugs or flexible busbar from the PCS'],
      ],
    },
    {
      id: 'radiators', name: fans ? 'Radiators with fans' : 'Radiators', group: 'cooling',
      description: (fans ? 'Oil flows through the radiator fins and fans blow air through them (' + p.cooling + '). ' : 'Hot oil rises, flows through the radiator fins, cools in the natural air flow and sinks back into the tank (ONAN: oil natural, air natural). ') + 'All the losses leave the transformer here as heat.',
      at: [-1, 1].map((sx) => [sx * (W / 2 + 0.25 * s), y0, 0]), rot: [180, 0], labels: ['Radiator bank (LV side)', 'Radiator bank (HV side)'], size: [0.4 * s, H, D * 0.88],
      explode: [[-0.9 * s, 0, 0], [0.9 * s, 0, 0]],
      build: (ctx) => {
        radiatorBank(ctx, 0.4 * s, H, D * 0.88, nFin);
        if (fans) for (const z of [-D * 0.25, D * 0.25]) ctx.within(ctx.group(0, 0.02, z, Math.PI / 2), () => fanUnit(ctx, 0.5 * s, 0.14 * s, 0.4 * s, 1));
      },
      live: (st) => [
        ['Heat removed', fmt(st.loss || 0, 1) + ' kW'],
        ['Top-oil temperature (model)', fmt(oilTop(st), 0) + ' °C'],
        ['Bottom-oil temperature (model)', fmt(oilTop(st) - 4 - 12 * k(st), 0) + ' °C'],
        ['Oil flow', fans && p.cooling === 'OFAF' ? 'pumped' : 'natural (warm oil rises)'],
        ...(fans ? [['Fans', k(st) > 0.7 ? 'running' : 'stopped (start above 70 % load)']] : []),
      ],
      specs: () => [
        ['Cooling', p.cooling + (fans ? ' (fans give about 30 % more rating)' : ' (oil natural, air natural)')],
        ['Panels', `2 banks × ${nFin} fins`],
        ['Heat at rated load', fmt(e.noLoadKW + e.loadLossKW, 1) + ' kW'],
        ['Top-oil rise limit', '60 K above the air'],
      ],
    },
    {
      id: 'conservator', view: [1, 0.6, 0.35], name: 'Conservator and Buchholz relay', group: 'protection',
      description: 'The oil expands when it warms up; the conservator tank above the cover takes the extra oil. The Buchholz relay in the pipe detects gas from an internal fault and trips the breakers. The breather dries the air that enters.',
      at: [0, top, D / 2 - 0.15 * s], size: [1.2 * s, 0.95 * s, 0.4 * s],
      explode: [0, 1.2 * s, 0.9 * s],
      build: (ctx) => conservator(ctx, 0.2 * s, 1.2 * s, 0.75 * s),
      live: (st) => [
        ['Oil level (model)', fmt(45 + 30 * Math.min(1, (oilTop(st) - 25) / 60), 0) + ' %'],
        ['Buchholz relay', 'no gas (normal)'],
        ['Breather silica gel', 'orange (dry)'],
        ['Oil expansion now (model)', fmt(((R.oilT * 1000) / 0.88) * 0.00075 * (oilTop(st) - 20) * GAL, 0) + ' gal'],
      ],
      specs: () => [
        ['Oil in the transformer (model)', fmt(R.oilT, 1) + ' t mineral oil (' + fmt(((R.oilT * 1000) / 0.88) * GAL, 0) + ' gal)'],
        ['Conservator volume (model)', fmt(((R.oilT * 1000) / 0.88) * 0.1 * GAL, 0) + ' gal (about 10 %)'],
        ['Buchholz relay', 'two floats: alarm (slow gas), trip (oil surge)'],
        ['Breather', 'silica gel, orange when dry, green when wet'],
      ],
    },
    ...(neutralOf(p) ? [{
      id: 'neutral-device', name: 'HV neutral ground (H0)', group: 'protection',
      description: `The star point of the ${fmtVoltage(p.hvVoltage)} winding (${p.vectorGroup}) comes out through the H0 bushing on the cover and is solidly grounded: a copper conductor runs through a neutral CT to the station ground grid. US transmission systems are effectively grounded, so the healthy phases stay below about 1.4 times normal voltage during a ground fault and the insulation and arresters can be smaller. The neutral CT feeds the ground overcurrent (51N) and restricted ground-fault (87N) relays.` +
        (mvN ? ` The ${fmtVoltage(p.lvVoltage)} winding is a grounded wye too: its X0 neutral goes to the neutral grounding ${mvN.kind} on the other side of the tank${mvN.tertiary ? ', and a buried delta tertiary inside the tank gives the zero-sequence currents a path' : ''}.` : R.lvStar ? '' : ` The ${fmtVoltage(p.lvVoltage)} winding is delta and has no neutral: the MV side needs its own grounding transformer.`),
      at: [neutralOf(p).device], size: [0.5, NG_TOP, 0.4],
      explode: [0.8, 0, -0.8],
      view: [0.8, 0.5, -1],
      build: (ctx) => neutralGround(ctx),
      live: (st) => [['Neutral connection', 'solidly grounded'], ['Neutral current', on(st) ? '≈ 0 A (balanced load)' : '0 A'], ['Neutral voltage', '≈ 0 V'], ['51N / 87N relays', 'no pick-up']],
      specs: () => [
        ['Grounding', 'solid (effectively grounded transmission system)'],
        ['H0 bushing (model)', p.hvVoltage > 200000 ? '34.5 kV class, BIL 200 kV (reduced neutral insulation)' : '25 kV class, BIL 150 kV (reduced neutral insulation)'],
        ['Neutral CT', ctOf(R.Ihv) + '/5 A, C400 (IEEE C57.13)'],
        ['Ground conductors', '2 × 4/0 AWG copper to the ground grid'],
      ],
    }] : []),
    ...(mvN ? [{
      id: 'mv-neutral', name: mvN.kind === 'reactor' ? 'MV neutral grounding reactor (NGR)' : 'MV neutral grounding resistor (NGR)', group: 'protection', path: 4,
      description: `The star point (X0) of the ${fmtVoltage(p.lvVoltage)} winding comes out through a small bushing on the cover and goes to the ground grid through this ${mvN.kind}, ${fmt(mvN.ohms, mvN.ohms < 10 ? 2 : 1)} Ω. ` +
        (mvN.kind === 'reactor'
          ? `This is the usual North American design for storage and renewable plants: the main transformer is a grounded wye-wye${mvN.tertiary ? ' with a buried delta tertiary' : ''}, and the reactor limits a ground fault on the collection cables to about ${fmt(mvN.If / 1000, 1)} kA while the system stays effectively grounded (X0/X1 ${fmt(mvN.x0x1, 1)} ≤ 3): the healthy phases rise only to ${fmt(mvN.factor, 2)} times normal, below the 1.39 limit, so the cables, arresters and PCS see a small overvoltage. The inverters cannot ground the system themselves.`
          : `The resistor limits a ground fault to ${fmt(mvN.If, 0)} A: little damage at the fault, but the system is no longer effectively grounded and the healthy phases rise to ${fmt(mvN.factor, 2)} times normal, so the arresters and cables must be rated for the full line-to-line voltage.`),
      at: [mvNeutralOf(p).device], size: mvN.kind === 'reactor' ? [1.3, GR_TOP + 0.1, 1.0] : [0.9, 2.2, 1.1],
      explode: [-0.8, 0, -0.8],
      view: [-0.8, 0.5, -1],
      build: (ctx) => (mvN.kind === 'reactor' ? groundingReactor(ctx) : resistorCage(ctx, 0.9, 1.25, 1.1)),
      live: (st, q, inst, station) => {
        const ef = station?.sim.earthFault;
        const I = ef && inst && ef.gt === inst.id && !ef.tripped ? ef.current : 0;
        return [
          ['Neutral current', I ? fmt(I, 0) + ' A (ground fault)' : on(st) ? '≈ 0 A (balanced system)' : '0 A'],
          ['Neutral voltage', I ? fmt((I * mvN.ohms) / 1000, 1) + ' kV' : '≈ 0 kV'],
          ['State', ef && inst && ef.gt === inst.id ? (ef.tripped ? `fault cleared: ${ef.id}.${ef.port} tripped` : `GROUND FAULT on ${ef.id}.${ef.port} (phase ${ef.phase})`) : 'normal: no ground fault'],
          ['Healthy phases in a fault', fmt(mvN.factor, 2) + ' × normal (' + (mvN.effective ? 'effectively grounded' : 'not effectively grounded') + ')'],
        ];
      },
      specs: () => [
        ['Type', mvN.kind === 'reactor' ? 'dry-type air-core reactor, outdoor' : 'stainless-steel grid resistor, outdoor cage'],
        ['Impedance', fmt(mvN.ohms, mvN.ohms < 10 ? 2 : 1) + ' Ω' + (p.ngrOhms > 0 ? '' : mvN.kind === 'reactor' ? ' (sized for X0/X1 = 2.5)' : ' (sized for 400 A)')],
        ['Ground-fault current (strong grid)', (mvN.If >= 1000 ? fmt(mvN.If / 1000, 1) + ' kA' : fmt(mvN.If, 0) + ' A') + ' for ' + mvN.seconds + ' s'],
        ['System grounding', `X0/X1 ${fmt(mvN.x0x1, 1)}, R0/X1 ${fmt(mvN.r0x1, 1)}: ${mvN.effective ? 'effectively grounded (IEEE C62.92.1)' : 'not effectively grounded'}`],
        ['Ground-lead CT', ctOf(Math.max(200, mvN.If / 10)) + '/5 A, ' + (mvN.If > 2000 ? 'C400' : 'C200') + ' (51N backup for the feeder relays)'],
      ],
    }] : []),
  ];
}
