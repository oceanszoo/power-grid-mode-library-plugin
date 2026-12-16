/**
 * Inverse-time overcurrent relay curves (device 51) in North American practice.
 *
 * IEEE C37.112-2018:   t = TD × (A / (M^p − 1) + B)
 * US curves U1 … U5 (the names most US numerical relays use), same form with
 * their own constants. M is the current as a multiple of the pickup setting,
 * TD the time dial. Timing starts above pickup (here M > 1.05, where the
 * curves are defined well). IEC 60255 standard inverse stays as an explicit
 * option for 50 Hz / IEC studies.
 */
export const RELAY_CURVES = Object.freeze({
  U1: { name: 'U1 moderately inverse', A: 0.0104, B: 0.0226, p: 0.02 },
  U2: { name: 'U2 inverse', A: 5.95, B: 0.18, p: 2 },
  U3: { name: 'U3 very inverse', A: 3.88, B: 0.0963, p: 2 },
  U4: { name: 'U4 extremely inverse', A: 5.64, B: 0.02434, p: 2 },
  U5: { name: 'U5 short-time inverse', A: 0.00342, B: 0.00262, p: 0.02 },
  MI: { name: 'IEEE moderately inverse', A: 0.0515, B: 0.114, p: 0.02 },
  VI: { name: 'IEEE very inverse', A: 19.61, B: 0.491, p: 2 },
  EI: { name: 'IEEE extremely inverse', A: 28.2, B: 0.1217, p: 2 },
  'IEC-SI': { name: 'IEC standard inverse (option)', A: 0.14, B: 0, p: 0.02 },
});

/** Pickup multiple below which the relay does not time (the curve runs to infinity at 1). */
export const RELAY_MIN_M = 1.05;

/**
 * Coordination time interval between neighboring relays: 0.2 s for numerical
 * relays with tested settings (breaker about 5 cycles + relay tolerances; IEEE 242).
 */
export const CTI = 0.2;

/** Default settings of the MV switchgear relays: feeders below, the incomer above. */
export const RELAY_SETTINGS = Object.freeze({
  curve: 'U3',
  feederTD: 2,
  incomerTD: 4,
});

/** Trip time in seconds (Infinity below pickup). */
export function relayTime(curve, td, m) {
  const c = RELAY_CURVES[curve];
  if (!c) throw new Error(`Unknown relay curve "${curve}". Use ${Object.keys(RELAY_CURVES).join(', ')}.`);
  if (!(m > RELAY_MIN_M)) return Infinity;
  return td * (c.A / (m ** c.p - 1) + c.B);
}

/** The same trip time as a formula string of the diagram language (variable name m). */
export function relayFormula(curve, td, m) {
  const c = RELAY_CURVES[curve];
  if (!c) throw new Error(`Unknown relay curve "${curve}".`);
  const n = (v) => String(+v.toPrecision(6));
  return `(${m})>${RELAY_MIN_M}?${n(td)}*(${n(c.A)}/((${m})**${n(c.p)}-1)+${n(c.B)}):1/0`;
}

/** "U3 very inverse (IEEE C37.112), TD 2" */
export function relayText(curve, td) {
  const c = RELAY_CURVES[curve];
  return `${c.name}${curve === 'IEC-SI' ? '' : ' (IEEE C37.112)'}, TD ${td}`;
}
