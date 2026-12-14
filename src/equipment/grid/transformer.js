import { defineEquipment } from '../../core/registry.js';
import { fmt, fmtVoltage, SQRT3, stdAmps, umOf, bilOf, HZ } from '../../core/units.js';
import { transformerBody } from '../parts.js';
import { core3, winding, tapChanger, radiatorBank, conservator, fanUnit, surgeArrester, transformerBushing } from '../subparts.js';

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
    vectorGroup: { default: 'Dyn1', label: 'Vector group (ANSI: the LV side lags the HV side by 30°, Dyn1 / YNd1)' },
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
  };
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

function lvGroups(p) {
  return p.lvWindings === 2 ? [-0.62 * p.s, 0.62 * p.s] : [0];
}

function draw(ctx, p) {
  const s = p.s;
  ctx.pad(3.0 * s, 3.6 * s, 0.2);
  const b = transformerBody(ctx, { s, hvKV: p.hvVoltage / 1000, lvGroups: lvGroups(p) });
  ctx.plate([`${fmt(p.ratedMVA, p.ratedMVA < 10 ? 1 : 0)} MVA  ${fmtVoltage(p.hvVoltage)}/${fmtVoltage(p.lvVoltage)}`, `${p.vectorGroup}  uk ${fmt(p.uk * 100, 1)} %  ${p.cooling}`], 0.62, 0.2, b.W / 2 + 0.02, 0.2 + b.H * 0.45, 0.3 * s, Math.PI / 2);
  if (ctx.high) ctx.sign(b.W / 2 + 0.02, 0.2 + b.H * 0.45, -0.3 * s, Math.PI / 2, 0.2);
  const n = neutralOf(p);
  if (n) {
    ctx.bushing(n.hb, 0.05, 0.1, Math.max(3, Math.round(n.hb * 8)), 'porcelainBrown', ...n.bushing);
    ctx.within(ctx.group(...n.device), () => neutralDevice(ctx));
    if (!ctx.low) ctx.pipe([[n.bushing[0], n.bushing[1] + n.hb, n.bushing[2]], [n.bushing[0] + 0.2, n.bushing[1] + n.hb + 0.1, n.bushing[2] - 0.1], [n.device[0], n.device[1] + 2.05, n.device[2]]], 0.02, 'wire');
  }
}

/** HV neutral of a high-voltage star winding (YN...): bushing on the cover and the grounding device beside the tank. */
function neutralOf(p) {
  if (!(p.hvVoltage > 52000 && /^yn/i.test(p.vectorGroup))) return null;
  const s = p.s;
  const top = 0.2 + 1.7 * s;
  return { hb: 0.35 + (p.hvVoltage / 1000) * 0.005, bushing: [0.35 * s, top, -1.0 * s], device: [0.7 * s + 0.6 * s, 0.2, -1.3 * s - 0.35 * s] };
}

/** Neutral grounding device: disconnector, rod gap and surge arrester on a small frame. */
function neutralDevice(ctx) {
  for (const x of [-0.42, 0.42]) ctx.box(0.08, 1.1, 0.08, 'galvanized', x, 0.55, 0);
  ctx.box(1.0, 0.08, 0.4, 'galvanized', 0, 1.14, 0);
  // disconnector: post insulator and blade
  ctx.bushing(0.6, 0.04, 0.08, 4, 'insulatorGrey', -0.3, 1.18, 0);
  ctx.box(0.04, 0.5, 0.04, 'copper', -0.3, 2.0, 0.08);
  ctx.box(0.2, 0.3, 0.16, 'cabinet', -0.3, 0.75, 0.15);
  // rod gap on a short insulator
  ctx.bushing(0.45, 0.03, 0.07, 3, 'insulatorGrey', 0.08, 1.18, 0);
  ctx.box(0.25, 0.025, 0.025, 'steel', 0.08, 1.7, 0);
  ctx.box(0.025, 0.25, 0.025, 'steel', 0.2, 1.82, 0);
  // surge arrester
  ctx.within(ctx.group(0.36, 1.18, 0), () => ctx.quiet(() => surgeArrester(ctx, 0.75)));
  if (!ctx.low) {
    // cable from the neutral bushing, earthing conductor, drive rod and counter
    ctx.pipe([[-0.3, 2.25, 0.08], [-0.3, 2.4, 0.08], [0.36, 2.4, 0]], 0.012, 'wire');
    ctx.box(0.03, 1.1, 0.006, 'earthGreen', 0.42, 0.55, 0.05);
    ctx.box(0.02, 0.4, 0.02, 'steel', -0.3, 1.0, 0.15);
    ctx.box(0.08, 0.1, 0.05, 'dark', 0.48, 1.38, 0);
  }
  ctx.mark('Neutral disconnector (earths the star point)', -0.3, 1.9, 0.1);
  ctx.mark('Disconnector drive', -0.3, 0.75, 0.23);
  ctx.mark('Rod gap (spark gap)', 0.16, 1.75, 0.03);
  ctx.mark('Neutral surge arrester', 0.36, 1.6, 0.09);
  ctx.mark('Earthing conductor', 0.42, 0.4, 0.06);
  ctx.mark('Steel frame', -0.42, 0.5, 0.05);
}

/* ---------- sub-devices ---------- */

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
        ['Voltage to earth', fmtVoltage(q.hvVoltage / SQRT3)],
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
        ['Voltage to earth', fmtVoltage(q.lvVoltage / SQRT3)],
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
        ['Oil expansion now (model)', fmt(R.oilT * 1000 * 0.0008 * (oilTop(st) - 20), 0) + ' litres'],
      ],
      specs: () => [
        ['Oil in the transformer (model)', fmt(R.oilT, 1) + ' t mineral oil'],
        ['Conservator volume (model)', fmt(R.oilT * 100, 0) + ' litres (about 10 %)'],
        ['Buchholz relay', 'two floats: alarm (slow gas), trip (oil surge)'],
        ['Breather', 'silica gel, orange when dry, green when wet'],
      ],
    },
    ...(neutralOf(p) ? [{
      id: 'neutral-device', name: 'HV neutral grounding device', group: 'protection',
      description: `The star point of the ${fmtVoltage(p.hvVoltage)} winding (${p.vectorGroup}) comes out through the small bushing on the cover and goes to this device. The disconnector earths the neutral when the grid dispatch asks for it; when it is open, the rod gap and the surge arrester protect the neutral insulation from overvoltage. The MV winding is delta: the MV side needs its own grounding transformer.`,
      at: [neutralOf(p).device], size: [1.0, 2.1, 0.45],
      explode: [0.8, 0, -0.8],
      view: [0.8, 0.5, -1],
      build: (ctx) => neutralDevice(ctx),
      live: (st) => [['Neutral disconnector', 'closed (neutral earthed)'], ['Neutral current', on(st) ? '≈ 0 A (balanced load)' : '0 A'], ['Rod gap', 'not sparked'], ['Arrester counter', '0']],
      specs: () => [
        ['Neutral insulation', p.hvVoltage > 200000 ? 'graded, max. 121 kV' : 'graded, max. 72.5 kV'],
        ['Neutral arrester', 'Ur ' + (p.hvVoltage > 200000 ? 144 : 72) + ' kV'],
        ['Rod gap', fmt(p.hvVoltage > 200000 ? 285 : 120, 0) + ' mm'],
        ['Disconnector', '630 A, motor or manual drive'],
      ],
    }] : []),
  ];
}
