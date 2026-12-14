/**
 * EMS strategies. Each strategy turns the station state into a target active
 * power at the grid connection (MW, positive = export / discharge).
 * Add your own with defineStrategy().
 */

/** Sample day-ahead price signal (relative, 0..1) for the 24 hours of a day. */
export const SAMPLE_PRICE = Object.freeze([0.35, 0.3, 0.28, 0.27, 0.28, 0.35, 0.5, 0.7, 0.8, 0.75, 0.65, 0.55, 0.5, 0.52, 0.6, 0.7, 0.85, 0.95, 1.0, 0.95, 0.85, 0.7, 0.55, 0.42]);

const strategies = new Map();

/**
 * @param {string} id
 * @param {{name:string, description?:string, target:(ctx:object, c:object)=>number}} s
 *   ctx: { hour, f, f0, ratedMW, soc }, c: the station control settings
 */
export function defineStrategy(id, s) {
  if (typeof s.target !== 'function') throw new Error(`Strategy "${id}" needs a target(ctx, control) function`);
  strategies.set(id, { id, description: '', ...s });
}

export function getStrategy(id) {
  return strategies.get(id) || strategies.get('manual');
}

export function listStrategies() {
  return [...strategies.values()];
}

defineStrategy('manual', {
  name: 'Manual',
  description: 'You choose Charge, Idle or Discharge and the power. The EMS splits it between all PCS by state of charge.',
  target(ctx, c) {
    const p = Math.abs(c.powerMW ?? ctx.ratedMW);
    if (typeof c.setpointMW === 'number') return c.setpointMW;
    return c.mode === 'charge' ? -p : c.mode === 'discharge' ? p : 0;
  },
});

defineStrategy('time-shift', {
  name: 'Time shift (arbitrage)',
  description: 'Charge when the price signal is low (night), discharge when it is high (evening peak), inside the SOC window.',
  target(ctx, c) {
    const price = c.price || SAMPLE_PRICE;
    const v = price[Math.floor(ctx.hour) % price.length];
    const p = Math.abs(c.powerMW ?? ctx.ratedMW);
    if (v <= (c.low ?? 0.4)) return -p;
    if (v >= (c.high ?? 0.8)) return p;
    return 0;
  },
});

defineStrategy('schedule', {
  name: 'Schedule',
  description: 'Follows a 24-hour power schedule (MW for each hour, + is discharge).',
  target(ctx, c) {
    const s = c.schedule || [];
    if (!s.length) return 0;
    return Number(s[Math.floor(ctx.hour) % s.length]) || 0;
  },
});

defineStrategy('frequency', {
  name: 'Frequency regulation',
  description: 'Power follows the grid frequency (droop). Low frequency → discharge, high frequency → charge.',
  target(ctx, c) {
    const db = c.deadbandHz ?? 0.036; // IEEE 2800 / NERC: deadband at most ±36 mHz
    const droop = c.droopHz ?? 0.2;
    const df = ctx.f - ctx.f0;
    if (Math.abs(df) < db) return 0;
    const p = Math.abs(c.powerMW ?? ctx.ratedMW);
    return -Math.max(-1, Math.min(1, (df - Math.sign(df) * db) / droop)) * p;
  },
});
