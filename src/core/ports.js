/**
 * Typed electrical ports and the rules for connecting them.
 *
 * A port is a place on a piece of equipment where a cable, busbar or data link
 * is attached. Every port has a kind (dc / ac / data) and, for power ports, a
 * voltage. Two ports can be connected only when the kinds match and the
 * voltages fit.
 */
import { KIND, SQRT3, fmtVoltage, voltageClass } from './units.js';

/**
 * @typedef {object} Port
 * @property {string} id            unique inside its equipment, e.g. "dc", "hv", "f1"
 * @property {'dc'|'ac'|'data'} kind
 * @property {number} [voltage]     nominal voltage in V (power ports)
 * @property {[number,number]} [range] allowed voltage window in V (mainly DC)
 * @property {number} [phases]      3 for AC by default
 * @property {number} [ratedPowerMW] rating of the equipment behind this port
 * @property {number} [ratedCurrent] A, computed from ratedPowerMW when not given
 * @property {number} maxLinks      how many connections may use this port
 * @property {[number,number,number]} position local position (m) where cables attach
 * @property {[number,number,number]} normal   local direction a cable leaves the port
 * @property {string} label         readable name
 * @property {string} vclass        'dc' | 'lv' | 'mv' | 'hv' | 'data'
 */

function defaultNormal(pos) {
  const [x, y, z] = pos;
  if (Math.abs(x) < 1e-6 && Math.abs(z) < 1e-6) return [0, -1, 0];
  return Math.abs(x) >= Math.abs(z) ? [Math.sign(x), 0, 0] : [0, 0, Math.sign(z)];
}

/** Normalises one raw port description from an equipment type. */
export function normalizePort(raw, typeName = '?') {
  if (!raw || !raw.id) throw new Error(`${typeName}: every port needs an "id"`);
  if (![KIND.DC, KIND.AC, KIND.DATA].includes(raw.kind)) throw new Error(`${typeName}.${raw.id}: port kind must be "dc", "ac" or "data"`);
  if (raw.kind !== KIND.DATA && !(raw.voltage > 0)) throw new Error(`${typeName}.${raw.id}: power ports need a "voltage" in volts`);
  const position = raw.position ? [...raw.position] : [0, 0.3, 0];
  const port = {
    label: raw.id,
    phases: raw.kind === KIND.AC ? 3 : raw.kind === KIND.DC ? 2 : 0,
    maxLinks: raw.kind === KIND.DATA ? Infinity : 1,
    ...raw,
    position,
    normal: raw.normal ? [...raw.normal] : defaultNormal(position),
  };
  if (port.ratedCurrent == null && port.ratedPowerMW > 0 && port.voltage > 0) {
    port.ratedCurrent = port.kind === KIND.AC
      ? (port.ratedPowerMW * 1e6) / (SQRT3 * port.voltage)
      : (port.ratedPowerMW * 1e6) / port.voltage;
  }
  port.vclass = voltageClass(port);
  return Object.freeze(port);
}

/** Resolves the ports of an equipment type for a parameter set. */
export function resolvePorts(def, params) {
  const raw = def.ports(params) || [];
  const seen = new Set();
  return raw.map((r) => {
    const p = normalizePort(r, def.type);
    if (seen.has(p.id)) throw new Error(`${def.type}: duplicate port id "${p.id}"`);
    seen.add(p.id);
    return p;
  });
}

function describe(p) {
  if (p.kind === KIND.DATA) return 'data';
  if (p.kind === KIND.DC) return p.range ? `DC ${Math.round(p.range[0])}–${Math.round(p.range[1])} V` : `DC ${fmtVoltage(p.voltage)}`;
  return `AC ${fmtVoltage(p.voltage)}`;
}

/**
 * Checks whether two ports may be connected.
 * @param {Port} a
 * @param {Port} b
 * @param {string} an  readable name of a, e.g. "B1.dc"
 * @param {string} bn  readable name of b
 * @returns {{level:'error'|'warning', code:string, message:string}[]} empty when fine
 */
export function checkLink(a, b, an = 'A', bn = 'B') {
  const out = [];
  if (a.kind !== b.kind) {
    let hint = '';
    if (a.kind === KIND.DATA || b.kind === KIND.DATA) hint = ' A data port can only connect to another data port.';
    else hint = ' DC and AC cannot be joined directly: put a PCS (inverter) between them.';
    out.push({ level: 'error', code: 'kind-mismatch', message: `${an} is ${describe(a)} but ${bn} is ${describe(b)}.${hint}` });
    return out;
  }
  if (a.kind === KIND.DATA) return out;
  if (a.kind === KIND.AC) {
    const r = Math.max(a.voltage, b.voltage) / Math.min(a.voltage, b.voltage);
    if (r > 1.1) {
      out.push({ level: 'error', code: 'voltage-mismatch', message: `Voltage does not match: ${an} is ${describe(a)} and ${bn} is ${describe(b)}. Use a transformer between them.` });
    } else if (r > 1.03) {
      out.push({ level: 'warning', code: 'voltage-tolerance', message: `${an} (${describe(a)}) and ${bn} (${describe(b)}) differ by ${Math.round((r - 1) * 100)} %. Check the transformer taps.` });
    }
    return out;
  }
  // DC: compare voltage windows when known, otherwise nominal voltages
  const ra = a.range || [a.voltage * 0.9, a.voltage * 1.1];
  const rb = b.range || [b.voltage * 0.9, b.voltage * 1.1];
  const lo = Math.max(ra[0], rb[0]);
  const hi = Math.min(ra[1], rb[1]);
  if (hi <= lo) {
    out.push({ level: 'error', code: 'dc-window', message: `DC voltage windows do not overlap: ${an} ${describe(a)}, ${bn} ${describe(b)}. Choose a PCS with a matching DC range, or change the cells in series.` });
  } else {
    const narrow = Math.min(ra[1] - ra[0], rb[1] - rb[0]) || 1;
    const share = (hi - lo) / narrow;
    if (share < 0.97) {
      out.push({ level: 'warning', code: 'dc-window-partial', message: `DC voltage windows overlap only partly (${Math.round(lo)}–${Math.round(hi)} V): ${an} ${describe(a)}, ${bn} ${describe(b)}. Only ${Math.round(share * 100)} % of the narrower window can be used, so part of the battery capacity may not be usable.` });
    }
  }
  return out;
}
