/**
 * Units, voltage classes, colours and number formatting.
 *
 * Conventions used everywhere in power-grid-library:
 *  - length in metres, +Y is up, equipment stands on Y = 0
 *  - voltage in volts (V), power in MW / Mvar / MVA, energy in MWh
 *  - positive active power P means power flows TOWARD THE GRID (discharge)
 */

/** Port kinds. Power ports carry energy; data ports carry control signals. */
export const KIND = Object.freeze({ DC: 'dc', AC: 'ac', DATA: 'data' });

/**
 * Voltage classes (IEC style). The class decides the colour of cables and
 * power-flow particles, and the default cable type.
 */
export const VOLTAGE_CLASS = Object.freeze({
  dc: { id: 'dc', name: 'DC', color: 0xff8a3d, cable: 0xe8701c },
  lv: { id: 'lv', name: 'Low voltage AC (up to 1 kV)', color: 0x2fbaff, cable: 0x2a3238 },
  mv: { id: 'mv', name: 'Medium voltage AC (1 to 52 kV)', color: 0xb08cff, cable: 0x2a2f33 },
  hv: { id: 'hv', name: 'High voltage AC (above 52 kV)', color: 0xff6b8b, cable: 0x5a6068 },
  data: { id: 'data', name: 'Data / control', color: 0x4ee08a, cable: 0x2f9e5a },
});

/** Status colours used by status lamps and labels. */
export const STATUS = Object.freeze({
  ok: 0x22dd66,
  limit: 0xffb02e,
  fault: 0xff3344,
  off: 0x56656d,
  idle: 0x2fbaff,
});

/** Returns the voltage class id ('dc' | 'lv' | 'mv' | 'hv' | 'data') of a port. */
export function voltageClass(port) {
  if (!port) return 'lv';
  if (port.kind === KIND.DATA) return 'data';
  if (port.kind === KIND.DC) return 'dc';
  const v = port.voltage || 0;
  if (v <= 1000) return 'lv';
  if (v <= 52000) return 'mv';
  return 'hv';
}

export const SQRT3 = Math.sqrt(3);

/** Formats a number with fixed decimals. Returns '—' for null / NaN. */
export function fmt(x, d = 1) {
  if (x == null || !Number.isFinite(x)) return '—';
  const v = Math.abs(x) < 0.5 * 10 ** -d ? 0 : x;
  return v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}

/** Formats a voltage given in volts: 690 → "690 V", 35000 → "35 kV". */
export function fmtVoltage(v) {
  if (v == null) return '—';
  if (Math.abs(v) >= 1000) {
    const kv = v / 1000;
    return (Number.isInteger(kv) ? kv : fmt(kv, kv < 10 ? 2 : 1)) + ' kV';
  }
  return Math.round(v) + ' V';
}

/** Formats a power given in MW with a sensible unit. */
export function fmtPower(mw, unit = 'W') {
  if (mw == null || !Number.isFinite(mw)) return '—';
  const a = Math.abs(mw);
  if (a >= 1) return fmt(mw, 2) + ' M' + unit;
  if (a >= 0.001) return fmt(mw * 1000, 1) + ' k' + unit;
  return fmt(mw * 1e6, 0) + ' ' + unit;
}

export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, k) => a + (b - a) * k;
