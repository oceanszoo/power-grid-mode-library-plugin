/**
 * Diagram templates for the equipment intro pages. Each returns a plain JSON object
 * that the browser runtime (runtime.js) draws. Formulas are JavaScript expressions
 * of t (value on the horizontal axis) and x (slider value), with numbers baked in.
 */

import { relayFormula } from '../../core/relay.js';

export const SQ3 = Math.sqrt(3);
/** A number for a formula: short but exact enough. */
export const N = (v) => String(+(+v).toPrecision(6));

/** One parameter or sub-device entry: what it is, what it does to the grid, a rule of thumb and a diagram. */
export const entry = (param, value, effect, rule, dg) => ({ param, value, effect, rule, dg });

export const curve = (o) => ({ kind: 'curve', ...o });
export const bars = (o) => ({ kind: 'bars', ...o });
export const pq = (o) => ({ kind: 'pq', ...o });
export const wave = (o) => ({ kind: 'wave', ...o });
export const nadir = (o) => ({ kind: 'nadir', f0: 60, dP: 0.08, H: 3, D: 1, R: 0.05, Tg: 8, Pb: 0.03, ramp: 0.25, tEnd: 20, ufls: 59.3, ...o });

/** Losses (iron + copper) against load, with efficiency. P0, Pk in kW, S in MVA. */
export function lossCurve({ title = 'Losses and efficiency against load', P0, Pk, S, value = 60 }) {
  return curve({
    title,
    x: { label: 'Load', unit: '% of rating', min: 0, max: 130, step: 1, value, d: 0 },
    y: { label: 'Losses', unit: 'kW', min: 0 },
    lines: [
      { f: `${N(P0)}+${N(Pk)}*(t/100)**2`, label: 'total losses', color: 'dc' },
      { f: N(P0), label: 'iron (no-load) losses', color: 'mute', dash: true, dot: false },
    ],
    vmarks: [{ v: 100, label: 'rated load', color: 'mute' }],
    readouts: [
      { l: 'Losses at this load', f: `${N(P0)}+${N(Pk)}*(x/100)**2`, d: 1, u: 'kW' },
      { l: 'Efficiency (power factor 1)', f: `x<=0?0:100*(${N(S * 1000)}*x/100)/(${N(S * 1000)}*x/100+${N(P0)}+${N(Pk)}*(x/100)**2)`, d: 2, u: '%' },
      { l: 'Best efficiency at', f: N(100 * Math.sqrt(P0 / Pk)), d: 0, u: '% load' },
    ],
  });
}

/** Fault current against impedance uk (infinite grid behind it). S in MVA, U in kV of the side shown. */
export function faultCurve({ title, S, U, uk, limit, limitLabel, side = '' }) {
  const k = N(S / (SQ3 * U));
  return curve({
    title: title || `Short-circuit current on the ${side || fmtKV(U)} side against uk`,
    x: { label: 'Short-circuit impedance uk', unit: '%', min: 3, max: 16, step: 0.1, value: uk, d: 1 },
    y: { label: 'Fault current', unit: 'kA', min: 0 },
    lines: [{ f: `${k}/(t/100)`, label: 'fault current', color: 'bad' }],
    hmarks: limit ? [{ v: limit, label: limitLabel, color: 'dis' }] : [],
    readouts: [
      { l: 'Fault current', f: `${k}/(x/100)`, d: 1, u: 'kA', warn: limit ? `t>${N(limit)}` : undefined },
      { l: 'Fault level', f: `${N(S)}/(x/100)`, d: 0, u: 'MVA' },
      { l: 'Reactive power taken at full load', f: `${N(S)}*x/100`, d: 2, u: 'Mvar' },
    ],
  });
}

export function fmtKV(u) {
  return u >= 1 ? `${+u.toFixed(2)} kV` : `${Math.round(u * 1000)} V`;
}

/** How long a device can carry a fault current: I²t = Ik²·tk. */
export function withstandCurve({ title = 'How long it can carry a fault current', Ik, tk, value }) {
  const c = N(Ik * Ik * tk);
  return curve({
    title,
    x: { label: 'Fault current', unit: 'kA', min: Math.max(1, Ik / 8), max: Ik * 2, step: 0.5, value: value ?? Ik * 0.6, d: 1 },
    y: { label: 'Allowed duration', unit: 's', log: true, min: 0.1, max: 200 },
    lines: [{ f: `${c}/t**2`, label: 'withstand limit', color: 'dc' }],
    hmarks: [{ v: 1, label: 'backup protection clears in about 1 s', color: 'data' }],
    vmarks: [{ v: Ik, label: `rated ${N(Ik)} kA`, color: 'mute' }],
    readouts: [
      { l: 'Allowed duration', f: `${c}/x**2`, d: 2, u: 's', warn: 't<1' },
      { l: 'Heat (I²t)', f: 'x*x', d: 0, u: 'kA²s per s' },
    ],
  });
}

/** Temperature against current (losses grow with I²). */
export function thermalCurve({ title, In, rise, amb = 30, limit, unit = 'A', label = 'Current', value, limitLabel }) {
  return curve({
    title: title || 'Temperature against current',
    x: { label, unit, min: 0, max: In * 1.4, step: In > 100 ? 10 : 1, value: value ?? In * 0.8, d: 0 },
    y: { label: 'Temperature', unit: '°C', min: amb - 5 },
    lines: [{ f: `${N(amb)}+${N(rise)}*(t/${N(In)})**2`, label: 'hottest spot', color: 'dc' }],
    hmarks: [{ v: limit, label: limitLabel || `limit ${limit} °C`, color: 'bad' }],
    vmarks: [{ v: In, label: 'rated', color: 'mute' }],
    readouts: [
      { l: 'Temperature', f: `${N(amb)}+${N(rise)}*(x/${N(In)})**2`, d: 0, u: '°C', warn: `t>${N(limit)}` },
      { l: 'Load', f: `100*x/${N(In)}`, d: 0, u: '%' },
      { l: 'Losses compared with rated', f: `100*(x/${N(In)})**2`, d: 0, u: '%' },
    ],
  });
}

/** Insulation coordination: arrester protection level against the insulation withstand (BIL). kV values. */
export function insulationBars({ title = 'Surge voltage against insulation strength', Um, bil, ures, value = 10 }) {
  const ph = (Um * Math.SQRT2) / SQ3;
  const res = `${N(ures)}*(x/10)**0.06`;
  return bars({
    title,
    x: { label: 'Lightning surge current in the arrester', unit: 'kA', min: 1, max: 40, step: 0.5, value, d: 1 },
    unit: 'kV',
    items: [
      { label: 'Normal phase voltage (peak)', f: N(ph), color: 'mv' },
      { label: 'Arrester protection level', f: res, color: 'dc' },
      { label: 'Insulation withstand (BIL)', f: N(bil), color: 'data' },
    ],
    readouts: [
      { l: 'Voltage left by the arrester', f: res, d: 0, u: 'kV' },
      { l: 'Safety margin to the BIL', f: `100*(${N(bil)}/(${res})-1)`, d: 0, u: '%', warn: 't<20' },
    ],
  });
}

/** Creepage distance needed for each pollution class (IEC 60815, mm per kV of Um). */
export function creepageBars({ title = 'Creepage distance needed against pollution', Um, have, value = 3 }) {
  const need = `${N(Um)}*[12.7,16,20,25,31][round(x)]`;
  return bars({
    title,
    x: { label: 'Site pollution class', unit: '', min: 0, max: 4, step: 1, value, d: 0 },
    unit: 'mm',
    items: [
      { label: 'Needed at this site', f: need, color: 'dc' },
      { label: 'Creepage of this insulator', f: N(have), color: 'data' },
    ],
    readouts: [
      { l: 'Pollution class', f: "['a: very light (desert, mountains)','b: light (farmland)','c: medium (industry, roads)','d: heavy (coast, heavy industry)','e: very heavy (salt spray)'][round(x)]" },
      { l: 'Needed', f: need, d: 0, u: 'mm', warn: `t>${N(have)}` },
    ],
  });
}

/**
 * Current transformer: secondary current against primary current, saturation above the accuracy limit
 * (IEEE C57.13 C class: at most 10 % error up to 20 × rated current; 5 A secondary).
 */
export function ctCurve({ title = 'What the relay sees: secondary current against primary current', ratio, alf, rated, sec = 5, limitPct = 10 }) {
  const real = `${N(sec)}*t/(1+(t/${N(1.3 * alf)})**6)**(1/6)`;
  return curve({
    title,
    x: { label: 'Primary current', unit: `× ${ratio}`, min: 0, max: alf * 2, step: 0.5, value: alf * 0.5, d: 1 },
    y: { label: 'Secondary current', unit: 'A', min: 0 },
    lines: [
      { f: `${N(sec)}*t`, label: 'ideal', color: 'mute', dash: true },
      { f: real, label: 'real CT', color: 'lv' },
    ],
    vmarks: [{ v: alf, label: `accuracy limit ${alf} ×`, color: 'dis' }],
    readouts: [
      { l: 'Primary current', f: `x*${N(rated)}`, d: 0, u: 'A' },
      { l: 'Secondary current', f: real.replace(/t/g, 'x'), d: 2, u: 'A' },
      { l: 'Error', f: `100*(1-(${real.replace(/t/g, 'x')})/max(${N(sec)}*x,1e-9))`, d: 1, u: '%', warn: `t>${N(limitPct)}` },
    ],
  });
}

/** Backup time of a battery against load. usable in kWh (or Ah), load in kW (or A). */
export function backupCurve({ title = 'Backup time against load', usable, unit = 'kW', min, max, value, need, needLabel }) {
  return curve({
    title,
    x: { label: 'Load', unit, min, max, step: (max - min) / 100, value, d: unit === 'A' ? 0 : 1 },
    y: { label: 'Backup time', unit: 'h', min: 0 },
    lines: [{ f: `${N(usable)}/t`, label: 'backup time', color: 'data' }],
    hmarks: need ? [{ v: need, label: needLabel || `required ${need} h`, color: 'dis' }] : [],
    readouts: [
      { l: 'Backup time', f: `${N(usable)}/x`, d: 1, u: 'h', warn: need ? `t<${N(need)}` : undefined },
      { l: 'Energy used per hour', f: unit === 'A' ? 'x' : 'x', d: 1, u: unit === 'A' ? 'Ah' : 'kWh' },
    ],
  });
}

/** Time budget as one stacked bar; the slider sets one step. */
export function timeline({ title, steps, adj, x, limit, limitLabel, unit = 'ms', d = 0 }) {
  return bars({
    title,
    stack: true,
    x,
    unit,
    d,
    items: steps.map((s, i) => ({ label: s[0], f: i === adj ? 'x' : N(s[1]), color: s[2], hi: i === adj ? '1' : undefined })),
    limits: limit ? [{ v: N(limit), label: limitLabel }] : [],
    readouts: [{ l: 'Total', f: `x+${N(steps.reduce((a, s, i) => a + (i === adj ? 0 : s[1]), 0))}`, d, u: unit, warn: limit ? `t>${N(limit)}` : undefined }],
  });
}

/**
 * NERC PRC-029-1 voltage ride-through for inverter-based resources other than wind
 * (Attachment 1, Table 2; the same bands as IEEE 2800-2022): [voltage below (pu), must ride through for (s)].
 */
export const PRC029_VRT = [[0.25, 0.32], [0.5, 1.2], [0.7, 3], [0.9, 6]];

/** Low-voltage ride-through: the NERC PRC-029 curve and the voltage during a fault (at t = 0.1 s) cleared after x seconds. */
export function lvrtCurve({ title = 'Voltage dip during a fault and the ride-through rule (NERC PRC-029)', residual = 0.2, value = 0.15, where = 'the storage PCS' }) {
  // the lowest voltage the plant must ride through, against time (a staircase from the fault at 0.1 s)
  let code = '0.9';
  for (let i = PRC029_VRT.length - 1; i >= 0; i--) code = `t<${N(0.1 + PRC029_VRT[i][1])}?${N(i ? PRC029_VRT[i - 1][0] : 0)}:${code}`;
  code = `t<0.1?0.9:${code}`;
  const band = PRC029_VRT.find(([v]) => residual < v);
  const cross = band ? band[1] : 1e9; // how long a dip to the residual voltage must be ridden through
  return curve({
    title,
    x: { label: 'Fault clearing time (relay + breaker)', unit: 's', min: 0.05, max: 1.2, step: 0.01, value, d: 2 },
    axis: { label: 'Time', unit: 's', min: 0, max: 3.5 },
    y: { label: 'Voltage', unit: 'pu', min: 0, max: 1.15 },
    lines: [
      { f: code, label: 'must ride through above this', color: 'dis', dash: true, dot: false, at: 2.2 },
      { f: `t<0.1?1:t<0.1+x?${N(residual)}:min(1,${N(residual)}+(1-${N(residual)})*(t-0.1-x)/0.3)`, label: 'voltage at the station', color: 'lv', dot: false, at: 3.0 },
    ],
    readouts: [
      { l: 'Fault lasts', f: 'x*1000', d: 0, u: 'ms' },
      { l: `Does ${where} stay on?`, f: `x<${N(cross)}?'yes, it rides through':'no: it may trip'`, warn: `x>=${N(cross)}` },
    ],
  });
}

/** A staircase: a signal that is only updated every x seconds. */
export function stairs({ title, period, axisMax, ramp, y, unit }) {
  return curve({
    title,
    x: period,
    axis: { label: 'Time', unit: 's', min: 0, max: axisMax },
    y: { label: y, unit, min: 0 },
    lines: [
      { f: `min(${N(ramp[1])},max(0,(t-1)*${N(ramp[0])}))`, label: 'target', color: 'mute', dash: true, dot: false, at: axisMax * 0.75 },
      { f: `min(${N(ramp[1])},max(0,(floor(t/x)*x-1)*${N(ramp[0])}))`, label: 'what the plant does', color: 'data', dot: false, at: axisMax * 0.2 },
    ],
    readouts: [
      { l: 'Largest gap to the target', f: `min(${N(ramp[1])},${N(ramp[0])}*x)`, d: 2, u: unit },
      { l: 'Updates per minute', f: '60/x', d: 0 },
    ],
  });
}

/** Trip time curves (log-log). lines: [{ f, label, color }] in seconds against current. */
export function tcc({ title, x, axis, lines, readouts, vmarks, hmarks, ymin = 0.001, ymax = 1000 }) {
  return curve({ title, x, axis, y: { label: 'Time to open', unit: 's', log: true, min: ymin, max: ymax }, lines, readouts, vmarks, hmarks, at: axis ? 'x' : undefined });
}

/** Inverse-time relay curve (IEEE C37.112 / US U1–U5, core/relay.js) as a formula of the current multiple m (string). */
export const relayCurve = (curve, td, m) => relayFormula(curve, td, m);
/** A fuse: melting time ≈ k·(Ia/I)^n (a simple model: n = 4 for gG / gBat, 6 for the faster aR). */
export const fuseT = (ia, k, i, n = 4) => `(${i})>${N(ia * 0.9)}?${N(k)}*(${N(ia)}/(${i}))**${n}:1/0`;

/**
 * Keeps a slider (or axis) usable for any parameters: max above min, a positive start on
 * a log scale, and the starting value inside the range (the range grows to take it in).
 */
export function fitRange(s) {
  if (!s) return;
  const step = s.step || 0;
  const snap = (v, up) => (step ? (up ? Math.ceil(v / step - 1e-9) : Math.floor(v / step + 1e-9)) * step : v);
  if (s.log && !(s.min > 0)) s.min = (s.max > 0 ? s.max : 1) / 1000;
  if (!(s.max > s.min)) s.max = s.log ? s.min * 10 : s.min + (Math.abs(s.min) || 1);
  if (s.value == null) return;
  if (!Number.isFinite(s.value)) { s.value = s.log ? Math.sqrt(s.min * s.max) : (s.min + s.max) / 2; return; }
  if (s.value < s.min) s.min = s.log ? s.value / 1.5 : snap(Math.max(s.min >= 0 && s.value >= 0 ? 0 : -Infinity, s.value - (s.max - s.value) * 0.1), false);
  if (s.value > s.max) s.max = s.log ? s.value * 1.5 : snap(s.value + (s.value - s.min) * 0.15, true);
  if (s.log && !(s.min > 0)) s.min = s.value / 10;
  if (!(s.max > s.min)) s.max = s.min + (step || 1);
}
