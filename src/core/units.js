/**
 * Units, voltage classes, colors and number formatting.
 *
 * Conventions used everywhere in power-grid-library:
 *  - length in meters, +Y is up, equipment stands on Y = 0
 *  - voltage in volts (V), power in MW / Mvar / MVA, energy in MWh
 *  - positive active power P means power flows TOWARD THE GRID (discharge)
 */

/** Port kinds. Power ports carry energy; data ports carry control signals. */
export const KIND = Object.freeze({ DC: 'dc', AC: 'ac', DATA: 'data' });

/**
 * Voltage classes (IEC style). The class decides the color of cables and
 * power-flow particles, and the default cable type.
 */
export const VOLTAGE_CLASS = Object.freeze({
  dc: { id: 'dc', name: 'DC', color: 0xff8a3d, cable: 0xe8701c },
  lv: { id: 'lv', name: 'Low voltage AC (up to 1 kV)', color: 0x2fbaff, cable: 0x2a3238 },
  mv: { id: 'mv', name: 'Medium voltage AC (1 to 52 kV)', color: 0xb08cff, cable: 0x2a2f33 },
  hv: { id: 'hv', name: 'High voltage AC (above 52 kV)', color: 0xff6b8b, cable: 0x5a6068 },
  data: { id: 'data', name: 'Data / control', color: 0x4ee08a, cable: 0x2f9e5a },
});

/** Status colors used by status lamps and labels. */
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

/**
 * Nominal grid frequency of the library's equipment ratings and examples:
 * 60 Hz (North American grid). A station can still run at 50 Hz through the
 * grid's `frequency` parameter (designStation `frequencyHz: 50`).
 */
export const HZ = 60;

/** US gallons in one liter (oil volumes on US nameplates are in gallons). */
export const GAL = 0.264172;

/** Formats a number with fixed decimals. Returns '—' for null / NaN. */
export function fmt(x, d = 1) {
  if (x == null || !Number.isFinite(x)) return '—';
  const v = Math.abs(x) < 0.5 * 10 ** -d ? 0 : x;
  return v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}

/** Formats a voltage given in volts: 690 → "690 V", 34500 → "34.5 kV". */
export function fmtVoltage(v) {
  if (v == null) return '—';
  if (Math.abs(v) >= 1000) {
    const kv = v / 1000;
    return (Number.isInteger(kv) ? kv : fmt(kv, kv < 10 ? 2 : 1)) + ' kV';
  }
  return Math.round(v) + ' V';
}

/** Secondary voltage of voltage transformers, line to line (IEEE C57.13; 69.3 V line to neutral). */
export const VT_SECONDARY = 120;

/** Voltage transformer ratio in North American notation: "34.5 kV : 120 V (288:1)". */
export function vtRatio(v) {
  return `${fmtVoltage(v)} : ${VT_SECONDARY} V (${Math.round(v / VT_SECONDARY)}:1)`;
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

/** Next standard current rating (A) at or above x: 100, 125, 160, 200, 250, 315, 400, 500, 630, 800 … (R10 series). */
export function stdAmps(x) {
  const r10 = [1, 1.25, 1.6, 2, 2.5, 3.15, 4, 5, 6.3, 8];
  const v = Math.max(1, x);
  let dec = Math.pow(10, Math.floor(Math.log10(v)));
  for (;;) {
    for (const k of r10) if (k * dec >= v - 1e-9) return Math.round(k * dec);
    dec *= 10;
  }
}

/**
 * Rated maximum voltage of the equipment for a nominal system voltage in volts
 * (ANSI C84.1 system voltages, IEEE C37.06 / C37.20.2 rated maximum voltages):
 * 4.16 kV → 4.76 kV, 13.8 kV → 15 kV, 34.5 kV → 38 kV, 138 kV → 145 kV, 230 kV → 242 kV.
 */
export function umOf(v) {
  const table = [[1000, 1000], [1100, 1200], [4160, 4760], [7200, 8250], [13800, 15000], [24940, 27000], [34500, 38000], [46000, 48300], [69000, 72500], [115000, 121000], [138000, 145000], [161000, 169000], [230000, 242000], [345000, 362000], [500000, 550000], [765000, 800000]];
  for (const [n, um] of table) if (v <= n * 1.02) return um;
  return Math.round(v * 1.05);
}

/** Lightning impulse withstand voltage (BIL, kV peak) for a rated maximum voltage in volts (IEEE C37.06, C37.20.2, C57.12.00). */
export function bilOf(um) {
  const table = [[1200, 0], [4760, 60], [8250, 95], [15000, 95], [27000, 125], [38000, 150], [48300, 250], [72500, 350], [121000, 550], [145000, 650], [169000, 750], [242000, 900], [362000, 1300], [550000, 1800], [800000, 2050]];
  for (const [u, b] of table) if (um <= u) return b;
  return Math.round(um / 1000 * 2.7);
}
