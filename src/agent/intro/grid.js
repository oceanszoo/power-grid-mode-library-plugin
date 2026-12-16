/**
 * Intro page content for the grid module: transformers, switchgear, grid connection,
 * switchyard bay, GIS, grounding, protection, auxiliary and control systems, buildings.
 */
import { fmt, stdAmps, umOf, bilOf, HZ, GAL } from '../../core/units.js';
import { transformerRatings, splitImpedances, mvNeutral } from '../../equipment/grid/transformer.js';
import { gasKg } from '../../equipment/grid/gis.js';
import { dcCells } from '../../equipment/grid/dc-system.js';
import { craneT } from '../../equipment/grid/building.js';
import {
  entry, curve, bars, nadir, wave, N, SQ3, lossCurve, faultCurve, withstandCurve, thermalCurve, insulationBars, creepageBars,
  ctCurve, backupCurve, timeline, lvrtCurve, stairs, tcc, relayCurve, fuseT,
} from './kit.js';
import { RELAY_CURVES, RELAY_SETTINGS, CTI } from '../../core/relay.js';

/* Top-oil and hot-spot temperature of an oil transformer at load factor K (IEEE C57.91 / IEC 60076-7, simplified, 30 °C air). */
const topOil = (K, R, n = 0.8, rise = 55) => `${N(rise)}*((1+${N(R)}*(${K})**2)/(1+${N(R)}))**${n}`;
const hotSpot = (K, R, n, rise) => `(30+${topOil(K, R, n, rise)}+23*(${K})**1.6)`;

/**
 * Neutral grounding reactor or resistor at the MV star point (X0) of a main transformer:
 * ground-fault current and healthy-phase voltage against its impedance (same relations as mvNeutral()).
 */
function ngrEntry(n, lvKV) {
  const X1 = N(n.X1);
  const X0 = N(n.X0);
  const V = N(n.Vph / 1000); // kV per phase
  const reactor = n.kind === 'reactor';
  // t (or x): the reactor or resistor in ohms
  const den = (v) => (reactor ? `(${N(2 * n.X1 + n.X0)}+3*${v})` : `sqrt(9*${v}*${v}+${N((2 * n.X1 + n.X0) ** 2)})`);
  const factor = (v) => (reactor
    ? `sqrt(3)*sqrt(((${X0}+3*${v})/${X1})**2+(${X0}+3*${v})/${X1}+1)/((${X0}+3*${v})/${X1}+2)`
    : `sqrt((-4.5*${v}+${N(0.866 * n.X0 + 1.732 * n.X1)})**2+(-2.598*${v}-${N(1.5 * n.X0)})**2)/${den(v)}`);
  const max = reactor ? Math.max(2, Math.ceil(n.X1 * 4)) : Math.ceil((n.Vph / 150) / 10) * 10;
  const If = n.If >= 1000 ? `${fmt(n.If / 1000, 1)} kA` : `${fmt(n.If, 0)} A`;
  return entry(reactor ? 'Neutral grounding reactor' : 'Neutral grounding resistor', `${fmt(n.ohms, n.ohms < 10 ? 2 : 1)} Ω: ${If}, healthy phases ${fmt(n.factor, 2)} × normal`,
    reactor
      ? `The ${fmt(lvKV, 1)} kV collection system is grounded at the main transformer's star point (X0) through a reactor: the usual North American design for storage and renewable plants, because the PCS cannot ground the system. A larger reactor lowers the ground-fault current (smaller cable shields, less damage), but the healthy phases rise higher; above X0/X1 = 3 the system is no longer effectively grounded and the arresters and PCS see a large overvoltage.`
      : `A resistor at the star point (X0) limits a ground fault to a few hundred amperes: little damage at the fault, but the healthy phases rise almost to the line-to-line voltage, so the arresters and cables must be rated for it.`,
    'Effectively grounded (IEEE C62.92.1) when X0/X1 ≤ 3 and R0/X1 ≤ 1: the healthy phases stay below about 1.39 × normal.',
    curve({
      title: `Healthy-phase voltage during a ground fault against the neutral ${n.kind}`,
      x: { label: reactor ? 'Neutral reactor' : 'Neutral resistor', unit: 'Ω', min: 0, max, step: reactor ? 0.01 : 0.5, value: Number(n.ohms.toFixed(2)), d: 2 },
      y: { label: 'Healthy-phase voltage', unit: '× normal', min: 1, max: 1.8 },
      lines: [{ f: factor('t'), label: 'healthy phases', color: 'mv' }],
      hmarks: [{ v: 1.39, label: '1.39: effectively grounded limit', color: 'dis' }],
      readouts: [
        { l: 'Ground-fault current', f: `3*${V}/${den('x')}`, d: 2, u: 'kA' },
        ...(reactor ? [{ l: 'X0/X1', f: `(${X0}+3*x)/${X1}`, d: 2, warn: 't>3' }] : [{ l: 'R0/X1', f: `3*x/${X1}`, d: 1, warn: 't>1' }]),
        { l: 'Healthy phases', f: factor('x'), d: 2, u: '× normal', warn: 't>1.39' },
        { l: 'Healthy-phase voltage', f: `${factor('x')}*${V}`, d: 1, u: 'kV' },
      ],
    }));
}

export const GRID_INTRO = {
  transformer: (p) => {
    const T = transformerRatings(p);
    const e = T.e;
    const R = e.loadLossKW / e.noLoadKW;
    const lvKV = p.lvVoltage / 1000;
    const hvKV = p.hvVoltage / 1000;
    const big = p.hvVoltage > 52000;
    const tapOn = big || p.ratedMVA >= 20;
    const n = /^ON/.test(p.cooling) ? 0.8 : 0.9;
    const split = p.lvWindings === 2;
    const Z = splitImpedances(p);
    const ukF = split ? Z.half : p.uk; // impedance to a fault on one LV terminal, on the full rating
    const ikLV = (p.ratedMVA / (SQ3 * lvKV * ukF)); // kA at the LV terminals (strong grid)
    const halfWhat = big ? 'busbar section' : 'PCS';
    // the main transformer's MV neutral reactor; a typical 138/34.5 kV one when this unit has none (for the diagram library)
    const MN = mvNeutral(p) || mvNeutral({ ...p, ratedMVA: 100, hvVoltage: 138000, lvVoltage: 34500, lvWindings: 1, uk: 0.12, vectorGroup: 'YNyn0d1', lvNeutral: 'reactor', ngrOhms: 0 });
    return {
      node: big ? 'main-tx' : 'transformer',
      role: `Steps the voltage from ${fmtV(p.lvVoltage)} to ${fmtV(p.hvVoltage)} (${fmt(p.ratedMVA, 1)} MVA). Higher voltage means less current for the same power, so the cables and the network carry the station's power with small losses. Its impedance also sets how much fault current flows and how much the voltage drops.`,
      main: [
        entry('Rated power and load', `${fmt(p.ratedMVA, 1)} MVA, ${p.cooling}`,
          'The rating is set by temperature: losses heat the windings, and paper insulation ages twice as fast for every 6 K above 98 °C at the hottest spot. The station can overload the transformer for a short time (a peak), but a long overload shortens its life.',
          'Relative ageing = 2^((hot spot − 98 °C) ÷ 6). Ageing 1 = normal life.',
          curve({
            title: 'Hot-spot temperature against load (30 °C air)',
            x: { label: 'Load', unit: '% of rating', min: 0, max: 150, step: 1, value: 100, d: 0 },
            y: { label: 'Temperature', unit: '°C', min: 20 },
            lines: [
              { f: hotSpot('t/100', R, n, 55), label: 'winding hot spot', color: 'dc' },
              { f: `30+${topOil('t/100', R, n, 55)}`, label: 'top oil', color: 'dis', dash: true },
            ],
            hmarks: [{ v: 98, label: '98 °C: normal ageing', color: 'data' }, { v: 140, label: '140 °C: emergency limit', color: 'bad' }],
            readouts: [
              { l: 'Hot spot', f: hotSpot('x/100', R, n, 55), d: 0, u: '°C', warn: 't>98' },
              { l: 'Relative ageing', f: `2**((${hotSpot('x/100', R, n, 55)}-98)/6)`, d: 2, u: '× normal', warn: 't>1' },
            ],
          })),
        entry('Short-circuit impedance uk', `${fmt(p.uk * 100, 1)} %`,
          'uk is the voltage, in % of rated, that drives rated current through the transformer when its other side is shorted. It limits the fault current that the breakers must interrupt, but it also causes voltage drop and reactive power demand at full load.',
          split
            ? `Fault on one LV half: current ≈ full-rating current ÷ (uk × (1 + Kf/4)) = ${fmt(T.Ilv, 0)} A ÷ ${fmt(Z.half, 3)} ≈ ${fmt(ikLV, 1)} kA on the ${fmtV(p.lvVoltage)} side.`
            : `Fault current ≈ rated current ÷ uk: ${fmt(T.Ilv, 0)} A ÷ ${fmt(p.uk, 2)} ≈ ${fmt(T.Ilv / p.uk / 1000, 1)} kA on the ${fmtV(p.lvVoltage)} side.`,
          faultCurve({ S: split ? p.ratedMVA / 2 : p.ratedMVA, U: lvKV, uk: split ? (Z.half / 2) * 100 : p.uk * 100, limit: lvKV < 1 ? 65 : lvKV <= 40.5 ? 31.5 : 40, limitLabel: lvKV < 1 ? 'LV breaker 65 kA' : `switchgear ${lvKV <= 40.5 ? 31.5 : 40} kA`, side: fmtV(p.lvVoltage) + (split ? ' (one LV half)' : '') })),
        entry('Losses', `no-load ${fmt(e.noLoadKW, 1)} kW, load ${fmt(e.loadLossKW, 1)} kW`,
          'Iron losses are there all day, even when the battery idles; copper losses grow with the square of the load. For a storage station that idles many hours, low no-load losses save more energy than low load losses.',
          `No-load losses over a year: ${fmt((e.noLoadKW * 8760) / 1000, 0)} MWh, paid even if the station never runs.`,
          lossCurve({ P0: e.noLoadKW, Pk: e.loadLossKW, S: p.ratedMVA })),
      ],
      parts: {
        core: entry('Flux density', '1.7 T at rated voltage',
          'The core carries the magnetic flux, which follows the voltage. If the grid voltage rises (or the frequency falls), the core nears saturation: the magnetising current rises steeply, is full of harmonics, and the core heats up. When the transformer is switched on it can draw an inrush current of 8–12 × rated current for a few hundred milliseconds.',
          'Flux ∝ voltage ÷ frequency. Keep U/f below about 1.1 pu for a long time.',
          curve({
            title: 'Magnetising current against voltage (overexcitation)',
            x: { label: 'Voltage', unit: 'pu', min: 0.85, max: 1.3, step: 0.01, value: 1, d: 2 },
            y: { label: 'Magnetising current', unit: '% of rated current', min: 0 },
            lines: [{ f: '0.3*exp(9*(t-1))*t', label: 'magnetising current', color: 'mv' }],
            vmarks: [{ v: 2.0 / 1.7, label: 'core near saturation (2.0 T)', color: 'bad' }],
            readouts: [
              { l: 'Flux density', f: '1.7*x', d: 2, u: 'T', warn: 't>1.9' },
              { l: 'Magnetising current', f: '0.3*exp(9*(x-1))*x', d: 2, u: '%' },
              { l: 'No-load losses', f: `${N(e.noLoadKW)}*x*x`, d: 1, u: 'kW' },
            ],
          })),
        'lv-winding': split ? entry('Split factor Kf', `Kf ${fmt(Z.kf, 1)}: ${fmt(Z.half * 100, 1)} % to one half, ${fmt(Z.between * 100, 1)} % between the halves`,
          `The LV winding is split into two halves, one above the other, each with its own ${halfWhat}. Both halves face the same HV winding, so each one sees the grid through a normal impedance, but they are only loosely coupled to each other. A short circuit on one half draws less current than on a common winding, and the voltage of the other half hardly drops, so its ${halfWhat} keeps running. The split factor Kf (impedance between the halves ÷ uk) measures this: 0 would be one common winding, 4 two fully separate transformers.`,
          'HV to one half: uk × (1 + Kf/4); between the halves: Kf × uk; voltage left on the healthy half: (Kf/2) ÷ (1 + Kf/4).',
          curve({
            title: 'A short circuit on one LV half: what the other half sees',
            x: { label: 'Split factor Kf', unit: '', min: 1, max: 4, step: 0.1, value: Z.kf, d: 1 },
            y: { label: 'Per cent', unit: '%', min: 0, max: 105 },
            lines: [
              { f: '100*(t/2)/(1+t/4)', label: 'voltage left on the healthy half', color: 'lv' },
              { f: '100/(1+t/4)', label: 'fault current, % of a common winding', color: 'bad' },
            ],
            hmarks: [{ v: 90, label: `the ${halfWhat} keeps running above 90 %`, color: 'dis' }],
            vmarks: [{ v: Z.kf, label: 'this transformer', color: 'mute' }],
            readouts: [
              { l: 'Voltage left on the healthy half', f: '100*(x/2)/(1+x/4)', d: 0, u: '%', warn: 't<90' },
              { l: 'Fault current at one half', f: `${N(p.ratedMVA / (SQ3 * lvKV * p.uk))}/(1+x/4)`, d: 1, u: 'kA' },
              { l: 'Impedance HV to one half', f: `${N(p.uk * 100)}*(1+x/4)`, d: 1, u: '%' },
              { l: 'Impedance between the halves', f: `${N(p.uk * 100)}*x`, d: 1, u: '%' },
            ],
          })) : entry('Rated current', `${fmt(T.Ilv, 0)} A`,
          'The LV winding carries the PCS current. Its temperature sets how long the transformer can carry an overload.',
          'Copper losses ∝ current²: 20 % more current means 44 % more heat.',
          curve({
            title: 'Winding hot spot against current',
            x: { label: 'Current', unit: 'A', min: 0, max: Math.round(T.Ilv / (p.lvWindings || 1) * 1.5), step: 10, value: Math.round(T.Ilv / (p.lvWindings || 1)), d: 0 },
            y: { label: 'Temperature', unit: '°C', min: 20 },
            lines: [{ f: hotSpot(`t/${N(T.Ilv / (p.lvWindings || 1))}`, R, n, 55), label: 'hot spot', color: 'dc' }],
            hmarks: [{ v: 98, label: 'normal ageing', color: 'data' }, { v: 140, label: 'emergency limit', color: 'bad' }],
            readouts: [
              { l: 'Hot spot', f: hotSpot(`x/${N(T.Ilv / (p.lvWindings || 1))}`, R, n, 55), d: 0, u: '°C', warn: 't>98' },
              { l: 'Load', f: `100*x/${N(T.Ilv / (p.lvWindings || 1))}`, d: 0, u: '%' },
            ],
          })),
        'hv-winding': entry('Load losses', `${fmt(e.loadLossKW, 1)} kW at ${fmt(T.Ihv, 1)} A`,
          `The HV winding links the station to the ${fmtV(p.hvVoltage)} network. Its turns ratio to the LV winding fixes the voltage ratio, its insulation (BIL ${T.bilHV} kV) must survive lightning surges from the network, and its resistance gives about half of the load losses.`,
          'Load losses at part load = rated load losses × (current ÷ rated current)².',
          curve({
            title: 'Load losses against HV current',
            x: { label: 'HV current', unit: 'A', min: 0, max: +(T.Ihv * 1.4).toFixed(1), step: 0.5, value: +(T.Ihv * 0.7).toFixed(1), d: 1 },
            y: { label: 'Load losses', unit: 'kW', min: 0 },
            lines: [{ f: `${N(e.loadLossKW)}*(t/${N(T.Ihv)})**2`, label: 'load losses (all phases)', color: 'dc' }],
            vmarks: [{ v: T.Ihv, label: 'rated', color: 'mute' }],
            readouts: [
              { l: 'Load losses', f: `${N(e.loadLossKW)}*(x/${N(T.Ihv)})**2`, d: 1, u: 'kW' },
              { l: 'Power through', f: `${N(SQ3 * hvKV)}*x/1000`, d: 2, u: 'MVA' },
            ],
          })),
        'tap-changer': entry('Tap range', '±2 × 2.5 %',
          `The grid voltage is not always the same. The tap changer adds or removes HV turns so the PCS side stays near ${fmtV(p.lvVoltage)}. ${tapOn ? 'This on-load tap changer moves while the transformer carries current.' : 'This off-circuit tap changer may only be moved with the transformer switched off, so its position is chosen for the usual grid voltage.'}`,
          'One tap = 2.5 % of voltage. Raising the HV turns lowers the LV voltage.',
          bars({
            title: `${fmtV(p.lvVoltage)} side voltage at each tap, for the grid voltage you set`,
            x: { label: 'Grid voltage', unit: 'kV', min: +(hvKV * 0.9).toFixed(1), max: +(hvKV * 1.1).toFixed(1), step: +(hvKV / 200).toFixed(2), value: hvKV, d: 1 },
            unit: lvKV < 1 ? 'V' : 'kV',
            d: lvKV < 1 ? 0 : 2,
            max: (lvKV < 1 ? p.lvVoltage : lvKV) * 1.25,
            items: [-2, -1, 0, 1, 2].map((k) => ({
              label: `Tap ${k + 3} (${k > 0 ? '+' : ''}${(k * 2.5).toFixed(1)} %)`,
              f: `${N(lvKV < 1 ? p.lvVoltage : lvKV)}*x/(${N(hvKV)}*(1+${N(k * 0.025)}))`,
              color: 'lv',
              hi: `abs(x/(${N(hvKV)}*(1+${N(k * 0.025)}))-1)<=0.0126`,
            })),
            limits: [{ v: N((lvKV < 1 ? p.lvVoltage : lvKV) * 1.1), label: '+10 %' }, { v: N((lvKV < 1 ? p.lvVoltage : lvKV) * 0.9), label: '−10 %', color: 'dis' }],
            readouts: [{ l: 'Best tap', f: `'tap '+(min(5,max(1,round((x/${N(hvKV)}-1)/0.025)+3)))`, d: 0 }],
          })),
        'hv-bushing': entry('Insulation level', `Um ${fmt(T.umHV / 1000, 1)} kV, BIL ${T.bilHV} kV`,
          'The bushing takes the HV conductor through the grounded tank lid. Lightning surges on the line can reach many times the normal voltage; the surge arresters cut them down, and the bushing insulation (BIL) must withstand what is left with a safety margin.',
          'Keep the BIL at least 20 % above the arrester protection level.',
          insulationBars({ Um: T.umHV / 1000, bil: T.bilHV, ures: big ? (hvKV * 2.4) : ((1.38 * hvKV * 1.25) / SQ3) * 2.6 })),
        'lv-bushing': entry('Rated current', `${stdAmps(T.Ilv * 1.25)} A`,
          'The LV bushings carry the full PCS current. Every bolted joint has a small contact resistance; at thousands of amperes even a few micro-ohms make real heat, and a loose joint can overheat and fail.',
          'Heat in a joint = current² × contact resistance.',
          curve({
            title: 'Heat in one bolted joint against current',
            x: { label: 'Current', unit: 'A', min: 0, max: Math.round(T.Ilv * 1.3), step: 10, value: Math.round(T.Ilv * 0.8), d: 0 },
            y: { label: 'Heat in the joint', unit: 'W', min: 0 },
            lines: [
              { f: 't*t*10e-6', label: 'good joint (10 µΩ)', color: 'data' },
              { f: 't*t*50e-6', label: 'loose joint (50 µΩ)', color: 'bad' },
            ],
            readouts: [
              { l: 'Good joint', f: 'x*x*10e-6', d: 0, u: 'W' },
              { l: 'Loose joint', f: 'x*x*50e-6', d: 0, u: 'W', warn: 't>150' },
            ],
          })),
        radiators: entry('Cooling', `${p.cooling}: ${fmt(e.loadLossKW + e.noLoadKW, 1)} kW of heat at rated load`,
          'Radiators carry the heat of the losses to the air. With fans (ONAF) the same transformer can carry about 25–30 % more power, because the heat leaves faster. A hot day or blocked radiators means less power for the grid.',
          'Fans switch on at a set oil temperature, so the transformer runs quietly at low load.',
          curve({
            title: 'Top-oil temperature with and without fans (30 °C air)',
            x: { label: 'Load', unit: '% of ONAN rating', min: 0, max: 140, step: 1, value: 100, d: 0 },
            y: { label: 'Top-oil temperature', unit: '°C', min: 20 },
            lines: [
              { f: `30+${topOil('t/100', R, 0.8, 55)}`, label: 'natural air (ONAN)', color: 'dc' },
              { f: `30+${topOil('t/130', R, 0.9, 55)}`, label: 'fans on (ONAF)', color: 'lv' },
            ],
            hmarks: [{ v: 90, label: 'top-oil alarm 90 °C', color: 'bad' }],
            readouts: [
              { l: 'Top oil, natural air', f: `30+${topOil('x/100', R, 0.8, 55)}`, d: 0, u: '°C', warn: 't>90' },
              { l: 'Top oil, fans on', f: `30+${topOil('x/130', R, 0.9, 55)}`, d: 0, u: '°C', warn: 't>90' },
            ],
          })),
        conservator: entry('Oil volume', `${fmt(T.oilT, 1)} t of oil (${fmt(((T.oilT * 1000) / 0.88) * GAL, 0)} gal)`,
          'Oil expands when it warms up. The conservator gives it room, so the tank stays full at all temperatures. Its Buchholz relay catches gas from an internal fault and trips the transformer within about 0.1 s, before an arc can burst the tank; the station then leaves the grid.',
          'Mineral oil expands about 0.075 % per °C.',
          curve({
            title: 'Oil level in the conservator against oil temperature',
            x: { label: 'Average oil temperature', unit: '°C', min: -25, max: 105, step: 1, value: 50, d: 0 },
            y: { label: 'Conservator level', unit: '%', min: -10, max: 110 },
            lines: [{ f: `40+100*${N((T.oilT * 1000) / 0.88)}*0.00075*(t-20)/${N((T.oilT * 1000) / 0.88 * 0.1)}`, label: 'oil level', color: 'dis' }],
            hmarks: [{ v: 100, label: 'high level', color: 'bad' }, { v: 0, label: 'low level alarm', color: 'bad' }],
            readouts: [
              { l: 'Oil volume change from 20 °C', f: `${N(((T.oilT * 1000) / 0.88) * GAL)}*0.00075*(x-20)`, d: 0, u: 'gal' },
              { l: 'Conservator level', f: `40+100*${N((T.oilT * 1000) / 0.88)}*0.00075*(x-20)/${N((T.oilT * 1000) / 0.88 * 0.1)}`, d: 0, u: '%', warn: 't>100||t<0' },
            ],
          })),
        'neutral-device': entry('Neutral grounding', `${fmtV(p.hvVoltage)} star point (H0) solidly grounded`,
          'Grounding the HV star point keeps the healthy phases close to normal voltage during a ground fault (an "effectively grounded" network, the rule on US transmission systems), so the insulation and arresters can be smaller and the protection sees a clear fault current. The ratio X0/X1 of the network decides how high the healthy phases rise.',
          'Effectively grounded when X0/X1 ≤ 3 (IEEE C62.92.1): healthy phases stay below about 1.4 × normal.',
          curve({
            title: 'Voltage of the healthy phases during a ground fault',
            x: { label: 'Network ratio X0/X1', unit: '', min: 0.5, max: 20, step: 0.1, value: 2, d: 1 },
            y: { label: 'Ground-fault factor', unit: '× normal', min: 0.9, max: 1.8 },
            lines: [{ f: 'sqrt(3)*sqrt(t*t+t+1)/(t+2)', label: 'ground-fault factor', color: 'hv' }],
            hmarks: [{ v: 1.4, label: '1.4: effectively grounded limit', color: 'dis' }],
            readouts: [
              { l: 'Ground-fault factor', f: 'sqrt(3)*sqrt(x*x+x+1)/(x+2)', d: 2, warn: 't>1.4' },
              { l: 'Healthy-phase voltage', f: `sqrt(3)*sqrt(x*x+x+1)/(x+2)*${N(hvKV / SQ3)}`, d: 1, u: 'kV' },
            ],
          })),
        'mv-neutral': ngrEntry(MN, MN.Vph * SQ3 / 1000),
      },
    };
  },

  switchgear: (p) => {
    const kv = p.voltage / 1000;
    const { curve: RC, feederTD: FTD, incomerTD: ITD } = RELAY_SETTINGS;
    const um = umOf(p.voltage);
    const ka = 31.5;
    const Smax = (SQ3 * kv * p.busbarCurrent) / 1000;
    const Rn = p.voltage / SQ3 / 400;
    return {
      node: 'switchgear',
      role: `Collects the feeders of the storage blocks on one ${fmtV(p.voltage)} busbar and connects them to the grid line. Its breakers clear faults so that one faulty cable or block does not take the whole station, or the grid, down with it.`,
      main: [
        entry('Busbar rated current', `${p.busbarCurrent} A (${fmt(Smax, 0)} MVA)`,
          `All feeder currents add up on the busbar. Its rating limits the station power that can reach the grid through this switchgear; each feeder panel (${p.feederCurrent} A) limits one storage block.`,
          'Power = √3 × voltage × current.',
          bars({
            title: 'Currents for a station power',
            x: { label: 'Station power', unit: 'MW', min: 1, max: Math.round(Smax * 1.2), step: 0.5, value: Math.round(Smax * 0.3), d: 1 },
            unit: 'A',
            items: [
              { label: 'Busbar current', f: `x*1e3/${N(SQ3 * kv)}`, color: 'mv' },
              { label: `One of ${p.feeders} feeders`, f: `x*1e3/${N(SQ3 * kv)}/${p.feeders}`, color: 'lv' },
            ],
            limits: [{ v: N(p.busbarCurrent), label: `busbar ${p.busbarCurrent} A` }, { v: N(p.feederCurrent), label: `feeder ${p.feederCurrent} A`, color: 'dis' }],
            readouts: [{ l: 'Busbar load', f: `100*x*1e3/${N(SQ3 * kv)}/${p.busbarCurrent}`, d: 0, u: '%', warn: 't>100' }],
          })),
        entry('Short-circuit rating', `${ka} kA`,
          'The breakers must interrupt, and the busbar must survive, the largest fault current: the grid contribution plus what the PCS units add. A stronger grid (or a new power plant nearby) raises the fault current; if it passes the rating, the switchgear must be replaced.',
          'Fault current ≈ grid short-circuit power ÷ (√3 × voltage).',
          curve({
            title: 'Fault current at the busbar against grid strength',
            x: { label: 'Grid short-circuit power', unit: 'MVA', min: 100, max: 4000, step: 10, log: true, value: 500, d: 0 },
            y: { label: 'Fault current', unit: 'kA', min: 0 },
            lines: [{ f: `t/${N(SQ3 * kv)}*1.05`, label: 'fault current (grid + PCS)', color: 'bad' }],
            hmarks: [{ v: ka, label: `rating ${ka} kA`, color: 'dis' }],
            readouts: [
              { l: 'Fault current', f: `x/${N(SQ3 * kv)}*1.05`, d: 1, u: 'kA', warn: `t>${ka}` },
              { l: 'Margin to the rating', f: `100*(1-x/${N(SQ3 * kv)}*1.05/${ka})`, d: 0, u: '%' },
            ],
          })),
      ],
      parts: {
        busbar: entry('Short-time withstand', `${ka} kA for 4 s`,
          'Until a breaker opens, the fault current heats the busbar and pushes the bars apart with large forces. The withstand rating says how long it survives; the protection must clear the fault well within that time.',
          'Allowed time = rated current² × rated time ÷ fault current².',
          withstandCurve({ Ik: ka, tk: 4, value: 20 })),
        vcb: entry('Fault clearing time', 'relay ~20 ms + breaker ~50 ms (3 cycles)',
          'Until the breaker opens, everyone near the fault sees a deep voltage dip. Storage units and wind or solar plants must ride through it; if the fault lasts longer than the grid code curve allows, they trip and the grid loses their power too.',
          'Fast clearing keeps the dip short, so neighboring units stay connected.',
          lvrtCurve({ value: 0.12 })),
        ct: entry('Accuracy limit', `${stdAmps(p.feederCurrent)}/5 A, C400`,
          'Relays see the grid only through current transformers. A protection CT must stay accurate up to its accuracy limit (here 20 × rated); above that the core saturates, the secondary current is too small, and a relay may trip late or not at all.',
          'C400 (IEEE C57.13): at most 10 % error up to 20 × rated current (100 A secondary) into a burden that needs up to 400 V.',
          ctCurve({ ratio: `${stdAmps(p.feederCurrent)} A`, alf: 20, rated: stdAmps(p.feederCurrent) })),
        relay: entry('Time grading', `${RELAY_CURVES[RC].name}: feeder TD ${FTD}, incomer TD ${ITD}`,
          'Only the breaker nearest the fault should open. The feeder relay is set faster than the incomer relay, so a cable fault takes out one storage block and the rest of the station keeps working. The time gap between the two curves is the coordination time interval (CTI).',
          `Trip time = TD × (A ÷ (M^p − 1) + B), M = current ÷ pickup (IEEE C37.112; ${RC}: A = ${RELAY_CURVES[RC].A}, B = ${RELAY_CURVES[RC].B}, p = ${RELAY_CURVES[RC].p}). Keep at least ${CTI} s between neighboring relays at every fault current (IEEE 242).`,
          tcc({
            title: `Feeder and incomer relays (${RELAY_CURVES[RC].name}, IEEE C37.112)`,
            ymin: 0.1, ymax: 30, // a short time axis: the two curves (a factor 2 apart) and their labels stay apart
            x: { label: 'Fault current', unit: '× pickup', min: 1.2, max: 30, step: 0.1, log: true, value: 8, d: 1 },
            axis: { label: 'Current', unit: '× pickup', min: 1.1, max: 30, log: true },
            lines: [
              { f: relayCurve(RC, FTD, 't'), label: `feeder relay (TD ${FTD})`, color: 'lv', at: 25 },
              { f: relayCurve(RC, ITD, 't'), label: `incomer relay (TD ${ITD})`, color: 'mv', at: 1.6 },
            ],
            readouts: [
              { l: 'Feeder trips after', f: relayCurve(RC, FTD, 'x'), d: 2, u: 's', inf: 'no trip' },
              { l: 'Incomer trips after', f: relayCurve(RC, ITD, 'x'), d: 2, u: 's', inf: 'no trip' },
              { l: 'Coordination time interval', f: `(${relayCurve(RC, ITD, 'x')})-(${relayCurve(RC, FTD, 'x')})`, d: 2, u: 's', warn: `t<${CTI}` },
            ],
          })),
        vt: entry('Ground-fault detection (broken delta)', '3V0 setting 20 V',
          'In a resistance-grounded network a ground fault shifts the neutral voltage. The broken-delta winding of the VTs (three 69.3 V windings in series) measures it (3V0): about 208 V for a solid fault, less when the fault has resistance. This tells the station a ground fault exists even when the fault current is small.',
          `Neutral shift ≈ phase voltage × R_N ÷ (R_N + fault resistance), with R_N ≈ ${fmt(Rn, 0)} Ω.`,
          curve({
            title: 'Broken-delta voltage against fault resistance',
            x: { label: 'Fault resistance', unit: 'Ω', min: 1, max: 5000, step: 1, log: true, value: 100, d: 0 },
            y: { label: '3V0 at the VT', unit: 'V', min: 0, max: 230 },
            lines: [{ f: `208*${N(Rn)}/(${N(Rn)}+t)`, label: '3V0', color: 'mv' }],
            hmarks: [{ v: 20, label: 'relay setting 20 V', color: 'dis' }],
            readouts: [
              { l: '3V0', f: `208*${N(Rn)}/(${N(Rn)}+x)`, d: 1, u: 'V' },
              { l: 'Ground fault detected?', f: `208*${N(Rn)}/(${N(Rn)}+x)>=20?'yes':'no'`, warn: `208*${N(Rn)}/(${N(Rn)}+x)<20` },
            ],
          })),
      },
    };
  },

  'aux-transformer': (p) => {
    const S = p.ratedKVA;
    const Ilv = (S * 1000) / (SQ3 * p.lvVoltage);
    const P0 = S * 0.0016;
    const Pk = S * 0.0112;
    return {
      node: 'aux',
      role: `Takes ${fmtV(p.hvVoltage)} from the station busbar and makes ${p.lvVoltage} V for the station's own needs: battery cooling, PCS fans, BMS, EMS and lighting. This power is bought from the grid and lowers the station's round-trip efficiency.`,
      main: [
        entry('Rating against auxiliary load', `${S} kVA for ${p.loadKW} kW`,
          'Storage stations use a few % of their power for cooling and control, all day. The auxiliary transformer must carry the peak (hot day, full charging), and every kWh it delivers is energy the station does not sell.',
          'Auxiliary energy per day = auxiliary power × 24 h.',
          bars({
            title: 'Auxiliary load against the transformer rating',
            x: { label: 'Auxiliary load', unit: 'kW', min: 10, max: Math.round(S * 1.2), step: 5, value: p.loadKW, d: 0 },
            unit: 'kVA',
            items: [{ label: 'Load', f: `x/${N(p.pf)}`, color: 'lv' }, { label: 'Rating', f: N(S), color: 'data' }],
            readouts: [
              { l: 'Loading', f: `100*x/${N(p.pf)}/${S}`, d: 0, u: '%', warn: 't>100' },
              { l: 'Energy per day', f: 'x*24/1000', d: 2, u: 'MWh' },
            ],
          })),
        entry('Impedance', '4 %',
          `The impedance limits the fault current on the ${p.lvVoltage} V side. Low impedance gives a stiff voltage when big fans start, but a high fault current for the LV breakers.`,
          'Fault current ≈ rated current ÷ uk.',
          faultCurve({ S: S / 1000, U: p.lvVoltage / 1000, uk: 4, limit: 50, limitLabel: 'LV breakers 50 kA', side: `${p.lvVoltage} V` })),
      ],
      parts: {
        'core-windings': entry('Losses', `no-load ${fmt(P0, 2)} kW, load ${fmt(Pk, 1)} kW`,
          'Small transformers lose a larger share of their power. The no-load losses run 8,760 hours a year whether the station works or not.',
          'Choose a low-loss core: no-load losses are paid every hour.',
          lossCurve({ P0, Pk, S: S / 1000 })),
        'hv-bushing': entry('HV fuse', `${stdAmps((S / (SQ3 * p.hvVoltage / 1000)) * 2.5)} A current-limiting`,
          `A fault inside this small transformer must be cleared without tripping the whole ${N(p.hvVoltage / 1000)} kV busbar. The HV fuse melts within milliseconds at fault current, but it must survive the inrush when the transformer is switched on (about 12 × rated for 0.1 s).`,
          'Fuse rating ≈ 2–3 × transformer current, checked against the inrush point.',
          tcc({
            title: 'HV fuse melting time against current',
            x: { label: 'Current', unit: 'A', min: 5, max: 2000, step: 1, log: true, value: 200, d: 0 },
            axis: { label: 'Current', unit: 'A', min: 5, max: 2000, log: true },
            lines: [{ f: fuseT(stdAmps((S / (SQ3 * p.hvVoltage / 1000)) * 2.5) * 2, 10, 't'), label: 'fuse melting time', color: 'dc' }],
            vmarks: [{ v: (12 * S) / (SQ3 * p.hvVoltage / 1000), label: 'inrush 12 × rated', color: 'dis' }],
            readouts: [{ l: 'Melting time', f: fuseT(stdAmps((S / (SQ3 * p.hvVoltage / 1000)) * 2.5) * 2, 10, 'x'), d: 3, u: 's', inf: 'does not melt' }],
          })),
        'lv-box': entry('LV cable voltage drop', `${fmt(Ilv, 0)} A rated`,
          `The ${p.lvVoltage} V cables to the cooling units and the PCS fans drop some voltage. Too much drop and big motors fail to start on a hot day, exactly when cooling is needed most.`,
          'Keep the voltage drop under 4 % at full load.',
          curve({
            title: 'Voltage drop in a 50 m, 240 mm² copper cable',
            x: { label: 'Current', unit: 'A', min: 0, max: Math.round(Ilv * 1.3), step: 5, value: Math.round(Ilv * 0.6), d: 0 },
            y: { label: 'Voltage drop', unit: '%', min: 0 },
            lines: [{ f: `sqrt(3)*t*0.05*(0.0754*0.95+0.08*0.31)/${p.lvVoltage}*100*4`, label: 'one cable per phase', color: 'lv' }],
            hmarks: [{ v: 4, label: '4 % limit', color: 'bad' }],
            readouts: [{ l: 'Voltage drop', f: `sqrt(3)*x*0.05*(0.0754*0.95+0.08*0.31)/${p.lvVoltage}*100*4`, d: 2, u: '%', warn: 't>4' }],
          })),
      },
    };
  },

  ems: (p) => {
    const Pst = 10;
    return {
      node: 'ems',
      role: 'The brain of the station. It reads every battery and PCS, follows the grid operator\'s orders (power targets, frequency and voltage support) and sends a power set-point to every PCS several times per second. How fast and how well it does this decides how much the station really helps the grid.',
      main: [
        entry('Response time', 'about 200 ms from frequency change to full power',
          'When a big power plant trips, the grid frequency falls. A storage station that answers within a fraction of a second catches the fall early and keeps the lowest frequency higher, before slow power plants can react. The later the station answers, the less it helps.',
          'Fast frequency response is worth most in the first 1–2 seconds.',
          nadir({
            title: 'Frequency after the loss of a large power plant',
            x: { label: 'Storage response delay', unit: 's', min: 0.05, max: 5, step: 0.05, value: 0.2, d: 2 },
            readouts: [
              { l: 'Lowest frequency with storage', k: 'nadirWith', d: 3, u: 'Hz' },
              { l: 'Lowest frequency without', k: 'nadirWithout', d: 3, u: 'Hz' },
              { l: 'Storage keeps it higher by', k: 'gain', d: 0, u: 'mHz' },
            ],
          })),
        entry('Frequency droop', '5 % (deadband ±0.036 Hz, IEEE 2800)',
          'Droop says how much power the station gives for a frequency change. A smaller droop gives more power for the same deviation: the station supports the grid harder but uses its energy faster.',
          `Power change = −(Δf ÷ ${HZ} Hz) ÷ droop × rated power. Example: a ${Pst} MW station.`,
          curve({
            title: `Power against grid frequency (${Pst} MW station)`,
            x: { label: 'Droop', unit: '%', min: 1, max: 10, step: 0.5, value: 5, d: 1 },
            axis: { label: 'Grid frequency', unit: 'Hz', min: HZ - 1.2, max: HZ + 1.2 },
            y: { label: 'Station power (+ discharge)', unit: 'MW', min: -Pst * 1.1, max: Pst * 1.1 },
            lines: [{ f: `abs(t-${HZ})<0.036?0:max(-${Pst},min(${Pst},-((t-${HZ}-sign(t-${HZ})*0.036)/${HZ})/(x/100)*${Pst}))`, label: 'power set-point', color: 'data', dot: false }],
            readouts: [
              { l: `Power at ${HZ - 0.2} Hz`, f: `max(-${Pst},min(${Pst},((0.2-0.036)/${HZ})/(x/100)*${Pst}))`, d: 2, u: 'MW' },
              { l: 'Full power reached at', f: `${HZ}-0.036-x/100*${HZ}`, d: 2, u: 'Hz' },
            ],
          })),
      ],
      parts: {
        'ems-controller': entry('Control cycle', '200 ms',
          'The EMS sends new set-points once per cycle. Between updates the station keeps the old value, so while the target ramps the output lags behind as a staircase. A slow cycle makes tracking of the grid operator\'s signal poor and costs payments in services that are paid by accuracy.',
          'Tracking error ≈ ramp rate × cycle time.',
          stairs({ title: 'Following a power ramp of 2 MW per second', period: { label: 'Control cycle', unit: 's', min: 0.05, max: 2, step: 0.05, value: 0.2, d: 2 }, axisMax: 6, ramp: [2, 8], y: 'Power', unit: 'MW' })),
        ups: entry('Backup time', 'about 2 h at 3 kW',
          'If the auxiliary supply is lost (for example in a blackout), the UPS keeps the EMS, the network and the protection running, so the station stays controllable and can help restart the grid (black start).',
          'Backup time = usable battery energy ÷ load.',
          backupCurve({ usable: 6.8, min: 0.5, max: 9, value: 3, need: 2, needLabel: 'required 2 h' })),
        scada: entry('Scan time', '1 s',
          'SCADA shows the operators what happens and stores the history. If it scans too slowly, short events (a frequency dip, a power swing) are missed or look smaller than they were, and the grid operator gets a wrong picture.',
          'To see an event, scan at least several times during it.',
          curve({
            title: 'A 3-second power swing seen by SCADA',
            x: { label: 'Scan time', unit: 's', min: 0.1, max: 6, step: 0.1, value: 1, d: 1 },
            axis: { label: 'Time', unit: 's', min: 0, max: 20 },
            y: { label: 'Power', unit: 'MW', min: 0, max: 12 },
            lines: [
              { f: '6+(t>8&&t<11?4*sin(PI*(t-8)/3):0)', label: 'real power', color: 'mute', dash: true, dot: false, at: 13 },
              { f: '6+(floor(t/x)*x>8&&floor(t/x)*x<11?4*sin(PI*(floor(t/x)*x-8)/3):0)', label: 'what SCADA stores', color: 'data', dot: false, at: 3 },
            ],
            readouts: [{ l: 'Samples during the swing', f: 'floor(3/x)', d: 0, warn: 't<3' }],
          })),
        rtu: entry('Telecontrol latency', 'DNP3 (IEEE 1815)',
          'The RTU sends measurements to the grid operator and receives orders (AGC set-points, voltage schedule). Every step adds delay; with a long delay the operator controls the station on old values.',
          'Dispatch usually wants measurements in less than 1–2 s.',
          timeline({ title: 'From measurement to the dispatch screen', steps: [['measure', 20, 'lv'], ['RTU', 50, 'mv'], ['network', 300, 'dis'], ['dispatch', 200, 'data']], adj: 2, x: { label: 'Network delay', unit: 'ms', min: 20, max: 2000, step: 10, value: 300, d: 0 }, limit: 1000, limitLabel: '1 s target' })),
        network: entry('Network delay', 'IEC 61850 GOOSE, a few ms',
          'Protection relays send trip and blocking signals to each other over the station network (GOOSE). The network delay adds to the fault clearing time; with a slow or overloaded network the breakers open later and the voltage dip lasts longer.',
          'The whole chain, fault to open breaker, should stay under about 100 ms.',
          timeline({ title: 'Time from fault to breaker open', steps: [['relay detects', 15, 'lv'], ['GOOSE message', 4, 'dis'], ['trip coil', 8, 'mv'], ['breaker opens', 45, 'dc'], ['arc out', 10, 'bad']], adj: 1, x: { label: 'Network delay', unit: 'ms', min: 1, max: 60, step: 1, value: 4, d: 0 }, limit: 100, limitLabel: '100 ms target' })),
        gps: entry('Time accuracy', 'within 1 µs',
          `Events, fault records and phasor measurements carry a time stamp. A time error of 1 ms equals ${fmt(0.36 * HZ, 1)}° of a ${HZ} Hz wave, so phasor measurements (PMU) and fault analysis between stations need microsecond accuracy.`,
          `Angle error = 360° × ${HZ} Hz × time error.`,
          curve({
            title: 'Phase angle error caused by a time error',
            x: { label: 'Time error', unit: 'µs', min: 0.1, max: 10000, step: 0.1, log: true, value: 1, d: 1 },
            y: { label: 'Angle error', unit: '°', log: true, min: 0.0001, max: 300 },
            lines: [{ f: `360*${HZ}*t*1e-6`, label: 'angle error', color: 'mv' }],
            hmarks: [{ v: 0.57, label: 'PMU limit (1 % vector error)', color: 'bad' }],
            readouts: [{ l: 'Angle error', f: `360*${HZ}*x*1e-6`, d: 4, u: '°', warn: 't>0.57' }],
          })),
      },
    };
  },

  grid: (p) => {
    const kv = p.voltage / 1000;
    const um = umOf(p.voltage);
    const bil = bilOf(um);
    const ur = ((1.38 * kv * 1.25) / SQ3);
    const Isc = p.scMVA / (SQ3 * kv);
    const cos = 0.196;
    const sin = 0.981;
    return {
      node: 'grid',
      role: `The point of interconnection: where the station meets the ${fmtV(p.voltage)} network. The strength of the grid here (${fmt(p.scMVA, 0)} MVA short-circuit power) decides how much the station's power moves the voltage, and the meter here decides what the station is paid.`,
      main: [
        entry('Grid strength (short-circuit power)', `${fmt(p.scMVA, 0)} MVA`,
          'A strong grid barely notices the station; a weak grid sees its voltage move when the station changes power. Reactive power moves the voltage about five times more than active power, which is why storage and STATCOMs control voltage with Q.',
          'Short-circuit ratio SCR = grid short-circuit power ÷ station power. Below 3 the grid is weak.',
          curve({
            title: 'Voltage change caused by a 10 MW or 10 Mvar step',
            x: { label: 'Grid short-circuit power', unit: 'MVA', min: 30, max: 5000, step: 1, log: true, value: p.scMVA, d: 0 },
            y: { label: 'Voltage change', unit: '%', log: true, min: 0.01, max: 50 },
            lines: [
              { f: `10*${cos}/t*100`, label: '10 MW active power', color: 'dc' },
              { f: `10*${sin}/t*100`, label: '10 Mvar reactive power', color: 'mv' },
            ],
            hmarks: [{ v: 3, label: '3 %: typical limit for a step', color: 'bad' }],
            readouts: [
              { l: 'Change from 10 MW', f: `10*${cos}/x*100`, d: 2, u: '%' },
              { l: 'Change from 10 Mvar', f: `10*${sin}/x*100`, d: 2, u: '%', warn: 't>3' },
              { l: 'SCR for a 10 MW station', f: 'x/10', d: 0, warn: 't<3' },
            ],
          })),
        entry('Connection voltage', fmtV(p.voltage),
          'For the same power, a higher voltage means a smaller current, so cables are thinner and losses smaller (losses grow with current²). This is why large stations connect at 138 or 230 kV and small ones at 13.8 or 34.5 kV.',
          'Current = power ÷ (√3 × voltage); line losses = 3 × current² × resistance.',
          curve({
            title: 'Current for a power at three connection voltages',
            x: { label: 'Station power', unit: 'MW', min: 1, max: 100, step: 1, value: 20, d: 0 },
            y: { label: 'Current', unit: 'A', min: 0, max: 3500 },
            lines: [
              { f: 't*1e3/(sqrt(3)*13.8)', label: '13.8 kV', color: 'lv' },
              { f: 't*1e3/(sqrt(3)*34.5)', label: '34.5 kV', color: 'mv' },
              { f: 't*1e3/(sqrt(3)*138)', label: '138 kV', color: 'hv' },
            ],
            readouts: [
              { l: `Current at ${fmtV(p.voltage)}`, f: `x*1e3/(sqrt(3)*${N(kv)})`, d: 0, u: 'A' },
              { l: 'Losses in 10 km of 300 mm² Al', f: `3*(x*1e3/(sqrt(3)*${N(kv)}))**2*1.0/1000`, d: 0, u: 'kW' },
            ],
          })),
      ],
      parts: {
        'cable-termination': entry('Cable current rating', '300 mm² XLPE aluminum',
          'The cable from the station to the grid heats up with current. XLPE insulation may run at 90 °C; above that it ages fast. The cable rating, not only the transformer, can limit the power the station exports.',
          'Conductor temperature ≈ ground + rise × (current ÷ rated)².',
          thermalCurve({ title: 'Cable conductor temperature against current', In: 480, rise: 65, amb: 25, limit: 90, label: 'Current', limitLabel: 'XLPE limit 90 °C' })),
        'surge-arrester': entry('Protection level', `Ur ${fmt(ur, 1)} kV`,
          'Lightning on the overhead line sends a steep voltage wave into the station. The arrester conducts it to ground and limits the voltage to its residual voltage, so cables, transformers and switchgear survive.',
          'BIL margin above the arrester residual voltage ≥ 20 %.',
          insulationBars({ Um: um / 1000, bil, ures: ur * 2.6 })),
        insulators: entry('Creepage distance', `${fmt((25 * um) / 1000, 0)} mm`,
          'Dust, salt and rain make a conducting film on insulators. If the leakage path is too short, small discharges grow into a flashover and the line trips. The creepage needed depends on the pollution at the site.',
          'Creepage = Um × specific creepage of the pollution class (IEC 60815).',
          creepageBars({ Um: um / 1000, have: (25 * um) / 1000 })),
        disconnector: entry('Short-time withstand', `${fmt(Isc, 1)} kA grid fault current`,
          'The disconnector gives a visible open point for safe work. It never breaks load current, but it must survive the full fault current until the breaker clears it.',
          'Allowed time = rated current² × rated time ÷ fault current².',
          withstandCurve({ Ik: 31.5, tk: 3, value: Math.min(50, Isc) })),
        meter: entry('Accuracy class', 'ANSI C12.20 class 0.2',
          'The meter counts every MWh the station exports and imports, and that is what the station is paid for. A small error over a year is a lot of energy.',
          'Possible error = class % × energy.',
          curve({
            title: 'Possible billing error per year',
            x: { label: 'Energy exported per year', unit: 'GWh', min: 1, max: 200, step: 1, value: 15, d: 0 },
            y: { label: 'Possible error', unit: 'MWh', min: 0 },
            lines: [
              { f: 't*1000*0.002', label: 'class 0.2', color: 'data' },
              { f: 't*1000*0.005', label: 'class 0.5', color: 'dis' },
            ],
            readouts: [
              { l: 'Class 0.2', f: 'x*1000*0.002', d: 0, u: 'MWh' },
              { l: 'Class 0.5', f: 'x*1000*0.005', d: 0, u: 'MWh' },
            ],
          })),
      },
    };
  },

  svg: (p) => {
    const kv = p.voltage / 1000;
    const Ssc = 500;
    const X = ((kv * kv) / (p.ratedMvar / 0.15)) ;
    const cells = Math.max(4, Math.min(24, Math.round(kv * 0.35)));
    const cellV = Math.round(((p.voltage / SQ3) * Math.SQRT2 * 1.1) / cells);
    const need = (p.voltage / SQ3) * Math.SQRT2;
    return {
      node: 'svg',
      role: `Gives or absorbs reactive power (±${fmt(p.ratedMvar, 1)} Mvar) within milliseconds to hold the grid voltage, and makes the station meet the power factor and voltage rules at the connection point.`,
      main: [
        entry('Reactive power rating', `±${fmt(p.ratedMvar, 1)} Mvar`,
          'Reactive power moves the voltage: giving Q raises it, absorbing Q lowers it. The rating sets how far the STATCOM can push the voltage, and the grid strength sets how much one Mvar moves it.',
          `Voltage change ≈ Q ÷ grid short-circuit power (here ${Ssc} MVA as an example).`,
          curve({
            title: `Voltage change against reactive power (grid ${Ssc} MVA)`,
            x: { label: 'Reactive power (+ gives, − absorbs)', unit: 'Mvar', min: -p.ratedMvar, max: p.ratedMvar, step: 0.1, value: p.ratedMvar * 0.6, d: 1 },
            y: { label: 'Voltage change', unit: '%' },
            lines: [{ f: `t*0.98/${Ssc}*100`, label: 'voltage change', color: 'mv' }],
            readouts: [
              { l: 'Voltage change', f: `x*0.98/${Ssc}*100`, d: 2, u: '%' },
              { l: 'In kV', f: `x*0.98/${Ssc}*${N(kv)}`, d: 3, u: 'kV' },
            ],
          })),
        entry('Voltage control slope', '3 %',
          'In voltage control the STATCOM gives more Q the lower the voltage is. The slope says how much: a small slope holds the voltage tightly but the STATCOM reaches its limit early; a larger slope shares the work with other plants.',
          'Q = −(U − U_ref) ÷ slope × Q_rated, limited to ±Q_rated.',
          curve({
            title: 'Reactive power against grid voltage',
            x: { label: 'Slope', unit: '%', min: 1, max: 10, step: 0.5, value: 3, d: 1 },
            axis: { label: 'Grid voltage', unit: 'pu', min: 0.9, max: 1.1 },
            y: { label: 'Reactive power', unit: 'Mvar', min: -p.ratedMvar * 1.1, max: p.ratedMvar * 1.1 },
            lines: [{ f: `max(-${N(p.ratedMvar)},min(${N(p.ratedMvar)},-(t-1)/(x/100)*${N(p.ratedMvar)}))`, label: 'Q set-point', color: 'mv', dot: false }],
            readouts: [
              { l: 'Q at 0.98 pu', f: `max(-${N(p.ratedMvar)},min(${N(p.ratedMvar)},0.02/(x/100)*${N(p.ratedMvar)}))`, d: 2, u: 'Mvar' },
              { l: 'Full output reached at', f: '1-x/100', d: 3, u: 'pu' },
            ],
          })),
      ],
      parts: {
        controller: entry('Response time', '< 10 ms',
          'The controller measures the voltage and changes the reactive current within one cycle. After a fault, a fast STATCOM pulls the voltage back up before motors stall and before other converters trip.',
          'Time to 90 % ≈ 2.3 × time constant.',
          curve({
            title: 'Reactive power after a voltage step',
            x: { label: 'Time constant', unit: 'ms', min: 2, max: 100, step: 1, value: 4, d: 0 },
            axis: { label: 'Time', unit: 'ms', min: 0, max: 200 },
            y: { label: 'Reactive power', unit: 'Mvar', min: 0, max: p.ratedMvar * 1.1 },
            lines: [{ f: `t<2?0:${N(p.ratedMvar)}*(1-exp(-(t-2)/x))`, label: 'reactive power', color: 'mv', dot: false }],
            readouts: [{ l: 'Time to 90 %', f: '2+2.3*x', d: 0, u: 'ms', warn: 't>30' }],
          })),
        'power-modules': entry('Cells per phase', `${cells} + 1 spare (${cellV} V each)`,
          'Each phase is a chain of H-bridge cells in series: together they reach the grid voltage. If a cell fails it is bypassed; the spare keeps enough voltage for full output, so the STATCOM stays in service.',
          'Chain voltage = working cells × cell voltage; it must stay above the grid peak voltage.',
          bars({
            title: 'Chain voltage against failed cells',
            x: { label: 'Failed cells in one phase', unit: '', min: 0, max: 4, step: 1, value: 0, d: 0 },
            unit: 'kV',
            d: 1,
            items: [
              { label: 'Chain voltage', f: `(${cells + 1}-x)*${N(cellV / 1000)}`, color: 'mv' },
              { label: 'Needed (grid peak + 5 %)', f: N((need * 1.05) / 1000), color: 'mute' },
            ],
            readouts: [{ l: 'Full output still possible?', f: `(${cells + 1}-x)*${N(cellV)}>=${N(need * 1.05)}?'yes':'no: reduced output'`, warn: `(${cells + 1}-x)*${N(cellV)}<${N(need * 1.05)}` }],
          })),
        cooling: entry('Air flow', `${fmt(p.ratedMvar * 10, 0)} kW of heat at full output`,
          'The cells lose about 1 % of the reactive power as heat. The fans must carry it away; on a hot day or with a failed fan the STATCOM must reduce its output.',
          'Air temperature rise = heat ÷ (air density × heat capacity × air flow).',
          curve({
            title: 'Air temperature rise against fan speed',
            x: { label: 'Fan speed', unit: '%', min: 20, max: 100, step: 1, value: 80, d: 0 },
            y: { label: 'Air temperature rise', unit: 'K', min: 0, max: 80 },
            lines: [{ f: `${N(p.ratedMvar * 10e3)}/(1.2*1005*${N((p.ratedMvar * 10 * 199) / 3600)}*t/100)`, label: 'air temperature rise', color: 'dc' }],
            hmarks: [{ v: 20, label: '20 K design limit', color: 'bad' }],
            readouts: [{ l: 'Air temperature rise', f: `${N(p.ratedMvar * 10e3)}/(1.2*1005*${N((p.ratedMvar * 10 * 199) / 3600)}*x/100)`, d: 1, u: 'K', warn: 't>20' }],
          })),
        reactor: entry('Reactor impedance', `${fmt((X * 1000) / (2 * Math.PI * HZ), 1)} mH (0.15 pu)`,
          'The STATCOM makes reactive power by pushing its own voltage above or below the grid voltage across the reactor. The reactor turns that voltage difference into reactive current and smooths the switching ripple.',
          'Q = U_grid × (U_svg − U_grid) ÷ X.',
          curve({
            title: 'Reactive power against the STATCOM output voltage',
            x: { label: 'STATCOM voltage', unit: 'pu of grid', min: 0.84, max: 1.16, step: 0.005, value: 1.08, d: 3 },
            y: { label: 'Reactive power', unit: 'Mvar' },
            lines: [{ f: `${N((kv * kv) / X)}*(t-1)`, label: 'reactive power', color: 'mv' }],
            readouts: [
              { l: 'Reactive power', f: `${N((kv * kv) / X)}*(x-1)`, d: 2, u: 'Mvar', warn: `abs(t)>${N(p.ratedMvar)}` },
              { l: 'Current', f: `abs(${N((kv * kv) / X)}*(x-1))*1e3/${N(SQ3 * kv)}`, d: 0, u: 'A' },
            ],
          })),
      },
    };
  },

  'hv-bay': (p) => {
    const kv = p.voltage / 1000;
    const um = umOf(p.voltage);
    const bil = bilOf(um);
    return {
      node: 'hv-bay',
      role: `The ${fmtV(p.voltage)} switchyard bay between the main transformer and the grid line: disconnectors for safe work, a circuit breaker that clears faults, and the instrument transformers that the protection and the billing meter use.`,
      main: [
        entry('Breaking current', `${p.breakingKA} kA`,
          'The breaker must interrupt the largest fault current the grid can push at this point. As the grid grows (new lines, new plants), the fault level rises; a breaker that is too small cannot clear a fault, and a wider area must be switched off.',
          'Fault current = grid short-circuit power ÷ (√3 × voltage).',
          curve({
            title: 'Fault current against grid strength at this bay',
            x: { label: 'Grid short-circuit power', unit: 'MVA', min: 500, max: 12000, step: 10, log: true, value: 4000, d: 0 },
            y: { label: 'Fault current', unit: 'kA', min: 0 },
            lines: [{ f: `t/${N(SQ3 * kv)}`, label: 'fault current', color: 'bad' }],
            hmarks: [{ v: p.breakingKA, label: `breaker ${p.breakingKA} kA`, color: 'dis' }],
            readouts: [{ l: 'Fault current', f: `x/${N(SQ3 * kv)}`, d: 1, u: 'kA', warn: `t>${p.breakingKA}` }],
          })),
        entry('Rated current and CT ratio', `${p.ratedCurrent} A, CT ${p.ctPrimary}/5 A`,
          `The bay can carry ${fmt((SQ3 * kv * p.ratedCurrent) / 1000, 0)} MVA, far more than most storage stations. In practice the current transformers (${p.ctPrimary} A) set the useful range: metering is accurate up to about 120 % of the CT rating.`,
          'Choose the CT ratio for the real station current, not for the bay rating, or the meter loses accuracy.',
          bars({
            title: 'Bay current for a station power',
            x: { label: 'Station power', unit: 'MW', min: 5, max: 200, step: 1, value: 50, d: 0 },
            unit: 'A',
            items: [{ label: 'Bay current', f: `x*1e3/${N(SQ3 * kv)}`, color: 'hv' }],
            limits: [{ v: N(p.ctPrimary * 1.2), label: `CT ${p.ctPrimary} A + 20 %`, color: 'dis' }],
            readouts: [
              { l: 'CT loading', f: `100*x*1e3/${N(SQ3 * kv)}/${p.ctPrimary}`, d: 0, u: '%', warn: 't>120' },
              { l: 'Bay loading', f: `100*x*1e3/${N(SQ3 * kv)}/${p.ratedCurrent}`, d: 0, u: '%' },
            ],
          })),
      ],
      parts: {
        arrester: entry('Protection level', `residual ${fmt(kv * 2.4, 0)} kV at 10 kA`,
          'Arresters next to the transformer limit lightning and switching surges. The closer they are, the better they protect, because the wave reflects and grows along the conductor.',
          'BIL margin above the arrester residual voltage ≥ 20 %.',
          insulationBars({ Um: um / 1000, bil, ures: kv * 2.4 })),
        'tx-disconnector': entry('Short-time withstand', `${p.breakingKA} kA for 3 s`,
          'The disconnector gives a visible gap for safe work on the transformer. It does not break current, but it must carry the fault current until the breaker opens, without the contacts welding or the blade jumping open.',
          'Allowed time = rated current² × rated time ÷ fault current².',
          withstandCurve({ Ik: p.breakingKA, tk: 3, value: p.breakingKA * 0.6 })),
        breaker: entry('DC component at contact parting', 'break time ≤ 50 ms (3 cycles)',
          'A fault current starts with a DC offset that dies away with the network time constant (about 45 ms). The earlier the contacts part, the larger the offset the breaker must interrupt, and the harder its job. This is why breakers are tested for a stated DC component.',
          'DC component = e^(−t ÷ τ); τ = 45 ms is the standard value.',
          curve({
            title: 'Fault current with DC offset (40 kA example)',
            x: { label: 'Contact parting time', unit: 'ms', min: 10, max: 80, step: 1, value: 35, d: 0 },
            axis: { label: 'Time after fault', unit: 'ms', min: 0, max: 100 },
            at: 'x',
            y: { label: 'Current', unit: 'kA', min: -70, max: 110 },
            lines: [{ f: `${N(p.breakingKA * Math.SQRT2)}*(sin(2*PI*${HZ}*t/1000-PI/2)+exp(-t/45))`, label: 'fault current', color: 'bad' }],
            readouts: [
              { l: 'DC component at parting', f: '100*exp(-x/45)', d: 0, u: '%' },
              { l: 'Highest peak', f: N(p.breakingKA * Math.SQRT2 * (1 + Math.exp(-10 / 45))), d: 0, u: 'kA' },
            ],
          })),
        mechanism: entry('Auto-reclose dead time', 'O – 0.3 s – CO',
          'Most faults on overhead lines are brief (lightning, a bird). The breaker opens, waits, and closes again; if the fault is gone, the line is back in a fraction of a second. The air in the arc path needs time to recover, so the dead time cannot be too short.',
          `Shortest dead time ≈ (10.5 + kV ÷ 34.5) cycles = ${fmt(((10.5 + kv / 34.5) / HZ) * 1000, 0)} ms at ${fmtV(p.voltage)}.`,
          timeline({
            title: 'A transient line fault: open, wait, reclose',
            steps: [['relay', 25, 'lv'], ['breaker opens', 50, 'dc'], ['dead time', 300, 'dis'], ['breaker closes', 80, 'data']],
            adj: 2,
            x: { label: 'Dead time', unit: 'ms', min: 100, max: 2000, step: 10, value: 300, d: 0 },
            readouts: [],
          })),
        ct: entry('Accuracy limit', `${p.ctPrimary}/5 A, C800`,
          'High-voltage faults carry large currents with a long DC offset, which pushes CT cores into saturation. Protection cores are chosen with a high C rating (here C800, the highest) so that distance and differential relays see the true current.',
          'C800 (IEEE C57.13): at most 10 % error up to 20 × rated current with up to 800 V at the terminals, so long CT leads and relay burdens do not saturate it.',
          ctCurve({ ratio: `${p.ctPrimary} A`, alf: 20, rated: p.ctPrimary })),
        'line-disconnector': entry('Creepage distance', `${fmt((25 * um) / 1000, 0)} mm`,
          'Outdoor insulators of the disconnector are wet and dirty for much of the year. Enough creepage stops surface discharges from growing into a flashover that trips the line.',
          'Creepage = Um × specific creepage of the pollution class.',
          creepageBars({ Um: um / 1000, have: (25 * um) / 1000 })),
        cvt: entry('Transient response', 'C = 10,000 pF',
          'A capacitor voltage transformer measures the line voltage with a capacitor divider. After a close-in fault its output does not drop at once but rings for a few cycles; a bigger capacitance rings less. Fast distance relays must not be fooled by this ringing.',
          'Higher capacitance and good damping give a cleaner output after a fault.',
          curve({
            title: 'CVT output when the line voltage collapses at 20 ms',
            x: { label: 'CVT capacitance', unit: 'pF', min: 4000, max: 20000, step: 100, value: 10000, d: 0 },
            axis: { label: 'Time', unit: 'ms', min: 0, max: 60 },
            y: { label: 'Secondary voltage', unit: 'pu', min: -1.2, max: 1.2 },
            lines: [
              { f: `t<20?cos(2*PI*${HZ}*t/1000):0`, label: 'true voltage', color: 'mute', dash: true, dot: false, at: 45 },
              { f: `t<20?cos(2*PI*${HZ}*t/1000):0.6*(5000/x)*exp(-(t-20)/8)*cos(2*PI*18*(t-20)/1000*10)`, label: 'CVT output', color: 'hv', dot: false, at: 8 },
            ],
            readouts: [{ l: 'Error 10 ms after the fault', f: '100*0.6*(5000/x)*exp(-10/8)', d: 0, u: '%', warn: 't>10' }],
          })),
        conductors: entry('Conductor temperature', `${Math.ceil(p.ratedCurrent / 850)} × 400 mm² ACSR`,
          'The bay conductors heat up with current. Hot aluminum sags and loses strength; above about 80 °C clearances to the ground shrink and the conductor ages.',
          'Rise ∝ current²; sun and still air make it worse.',
          thermalCurve({ title: 'Conductor temperature against current', In: p.ratedCurrent, rise: 45, amb: 35, limit: 80, limitLabel: 'limit 80 °C' })),
        'control-cabinet': entry('Switching sequence', 'interlocked',
          'To take the bay out for work the operator follows a fixed order: breaker, then disconnectors, then grounding switches. Interlocks block any wrong step (a disconnector cannot open under load). Motor drive times decide how fast the bay can be isolated or put back.',
          'Breaker first, disconnectors next, grounding last; back in the reverse order.',
          timeline({
            title: 'Taking the bay out of service',
            steps: [['open breaker', 0.1, 'dc'], ['open line disconnector', 12, 'hv'], ['open transformer disconnector', 12, 'hv'], ['close grounding switches', 10, 'data']],
            adj: 1,
            unit: 's',
            d: 1,
            x: { label: 'Disconnector motor time', unit: 's', min: 4, max: 30, step: 1, value: 12, d: 0 },
          })),
      },
    };
  },

  'grounding-transformer': (p) => {
    const Uph = p.voltage / SQ3;
    const R = Uph / p.faultCurrentA;
    const Ic = 30;
    const mc = (p.faultCurrentA ** 2 * R * p.ratingSeconds) / 760;
    return {
      node: 'grounding',
      role: `Gives the ${fmtV(p.voltage)} network a neutral point (the step-up transformers are delta on this side) and grounds it through a ${fmt(R, 1)} Ω resistor. A ground fault then gives a controlled ${p.faultCurrentA} A that the relays can find, with no dangerous overvoltages.`,
      main: [
        entry('Ground-fault current', `${p.faultCurrentA} A (${fmt(R, 1)} Ω)`,
          'A small resistor gives a large fault current: easy to detect, but more damage at the fault. A large resistor limits damage but must still give more current than the cable capacitance (here about 30 A) or arcing faults can cause high overvoltages.',
          'Resistor current should be at least the capacitive current of the network, usually 1–2 × more.',
          curve({
            title: 'Ground-fault current against resistor value',
            x: { label: 'Neutral resistor', unit: 'Ω', min: 5, max: 1000, step: 1, log: true, value: Math.round(R), d: 0 },
            y: { label: 'Fault current', unit: 'A', log: true, min: 10, max: 5000 },
            lines: [
              { f: `sqrt((${N(Uph)}/t)**2+${Ic}**2)`, label: 'fault current', color: 'bad' },
              { f: `${N(Uph)}/t`, label: 'resistor part', color: 'dc', dash: true },
            ],
            hmarks: [{ v: Ic, label: `cable capacitance ≈ ${Ic} A`, color: 'mv' }],
            readouts: [
              { l: 'Fault current', f: `sqrt((${N(Uph)}/x)**2+${Ic}**2)`, d: 0, u: 'A' },
              { l: 'Heat in the resistor', f: `(${N(Uph)}/x)**2*x/1e6`, d: 2, u: 'MW' },
              { l: 'Resistor ≥ capacitive current?', f: `${N(Uph)}/x>=${Ic}?'yes':'no: overvoltage risk'`, warn: `${N(Uph)}/x<${Ic}` },
            ],
          })),
        entry('Rating time', `${p.ratingSeconds} s`,
          'The resistor only has to carry the fault current until the protection clears the fault. The feeder relay should act first; the neutral relay is the backup. The rating time leaves room for both, with margin.',
          'Feeder relay < neutral backup relay < resistor rating time.',
          timeline({
            title: 'Who clears a ground fault, and when',
            steps: [['feeder relay + breaker', 0.5, 'lv'], ['grading margin', 0.4, 'mute'], ['backup 51N + breaker', 0.1, 'dis']],
            adj: 0,
            unit: 's',
            d: 1,
            x: { label: 'Feeder relay time', unit: 's', min: 0.1, max: 3, step: 0.1, value: 0.5, d: 1 },
            limit: p.ratingSeconds,
            limitLabel: `resistor rating ${p.ratingSeconds} s`,
          })),
      ],
      parts: {
        'core-windings': entry('Zig-zag winding', `${p.ratedKVA} kVA`,
          'The zig-zag winding has a high impedance for normal (balanced) currents, so it takes almost no current in service. For a ground fault (zero-sequence current) its impedance is low, and the fault current splits equally into its three phases.',
          'Each phase carries one third of the ground-fault current.',
          bars({
            title: 'Current in each winding phase during a ground fault',
            x: { label: 'Ground-fault current', unit: 'A', min: 50, max: 1500, step: 10, value: p.faultCurrentA, d: 0 },
            unit: 'A',
            items: ['A', 'B', 'C'].map((ph) => ({ label: `Phase ${ph}`, f: 'x/3', color: 'mv' })),
            limits: [{ v: N(p.faultCurrentA / 3), label: 'short-time rating', color: 'dis' }],
            readouts: [{ l: 'Per phase', f: 'x/3', d: 0, u: 'A', warn: `t>${N(p.faultCurrentA / 3)}` }],
          })),
        'hv-bushing': entry('Creepage distance', `${fmt((25 * umOf(p.voltage)) / 1000, 0)} mm`,
          'During a ground fault the healthy phases rise to line voltage, so the bushings are stressed more than in normal service. Clean, long creepage paths keep them from flashing over.',
          'Creepage = Um × specific creepage of the pollution class.',
          creepageBars({ Um: umOf(p.voltage) / 1000, have: (25 * umOf(p.voltage)) / 1000 })),
        'neutral-bushing': entry('Neutral voltage during a fault', `up to ${fmt(Uph / 1000, 1)} kV`,
          'In normal service the neutral is near ground potential. During a ground fault the neutral point rises toward the phase voltage; how far depends on the fault resistance. The neutral bushing and cable are insulated for the full phase voltage.',
          'Neutral voltage ≈ phase voltage × R_N ÷ (R_N + R_fault).',
          curve({
            title: 'Neutral voltage against fault resistance',
            x: { label: 'Fault resistance', unit: 'Ω', min: 0.1, max: 2000, step: 0.1, log: true, value: 10, d: 1 },
            y: { label: 'Neutral voltage', unit: 'kV', min: 0 },
            lines: [{ f: `${N(Uph / 1000)}*${N(R)}/(${N(R)}+t)`, label: 'neutral voltage', color: 'mv' }],
            readouts: [
              { l: 'Neutral voltage', f: `${N(Uph / 1000)}*${N(R)}/(${N(R)}+x)`, d: 2, u: 'kV' },
              { l: 'Fault current', f: `${N(Uph)}/(${N(R)}+x)`, d: 0, u: 'A' },
            ],
          })),
        'neutral-ct': entry('Relay sensitivity', `${stdAmps(p.faultCurrentA * 1.25)}/5 A, setting 0.5 A`,
          'Faults through high resistance (a tree, dry soil) give a small current. The neutral CT and relay must still see it; the setting decides the highest fault resistance that is still detected.',
          'Detected while the secondary current is above the relay setting.',
          curve({
            title: 'Relay current against fault resistance',
            x: { label: 'Fault resistance', unit: 'Ω', min: 1, max: 5000, step: 1, log: true, value: 100, d: 0 },
            y: { label: 'Relay current', unit: 'A', log: true, min: 0.005, max: 2 },
            lines: [{ f: `5*${N(Uph)}/(${N(R)}+t)/${stdAmps(p.faultCurrentA * 1.25)}`, label: 'secondary current', color: 'lv' }],
            hmarks: [{ v: 0.5, label: 'relay setting 0.5 A', color: 'dis' }],
            readouts: [
              { l: 'Secondary current', f: `5*${N(Uph)}/(${N(R)}+x)/${stdAmps(p.faultCurrentA * 1.25)}`, d: 3, u: 'A' },
              { l: 'Detected?', f: `${N(Uph)}/(${N(R)}+x)/${stdAmps(p.faultCurrentA * 1.25)}>=0.1?'yes':'no'`, warn: `${N(Uph)}/(${N(R)}+x)/${stdAmps(p.faultCurrentA * 1.25)}<0.1` },
            ],
          })),
        resistor: entry('Energy rating', `${fmt((p.faultCurrentA ** 2 * R * p.ratingSeconds) / 1e6, 0)} MJ`,
          'All the fault energy goes into the resistor grids as heat. The longer the fault lasts, the hotter they get; stainless steel may reach 760 °C rise, after which the resistor needs time to cool before the next fault.',
          'Temperature rise = current² × resistance × time ÷ heat capacity.',
          curve({
            title: 'Resistor temperature rise against fault duration',
            x: { label: 'Fault duration', unit: 's', min: 0.2, max: p.ratingSeconds * 1.5, step: 0.1, value: 2, d: 1 },
            y: { label: 'Temperature rise', unit: 'K', min: 0 },
            lines: [{ f: `${N(p.faultCurrentA ** 2 * R)}*t/${N(mc)}`, label: 'temperature rise', color: 'dc' }],
            hmarks: [{ v: 760, label: '760 K limit (IEEE 32)', color: 'bad' }],
            readouts: [
              { l: 'Temperature rise', f: `${N(p.faultCurrentA ** 2 * R)}*x/${N(mc)}`, d: 0, u: 'K', warn: 't>760' },
              { l: 'Energy', f: `${N(p.faultCurrentA ** 2 * R)}*x/1e6`, d: 1, u: 'MJ' },
            ],
          })),
      },
    };
  },

  'protection-panels': (p) => {
    const kv = p.lineVoltage / 1000;
    return {
      node: 'protection',
      role: `The protection, metering and dispatch panels. They find faults in milliseconds, open only the breakers that must open, record what happened, count the energy for billing and take orders from the grid operator over the ${fmtV(p.lineVoltage)} line.`,
      main: [
        entry('Fault clearing time', 'main protection < 30 ms + breaker 50 ms (3 cycles)',
          'The faster a fault is cleared, the shorter the voltage dip that every customer and every power plant nearby sees, and the less damage at the fault. Fast clearing keeps generators in step and inverter plants connected.',
          'Total clearing time = relay time + breaker time.',
          lvrtCurve({ value: 0.09, where: 'neighboring storage and wind plants' })),
        entry('Breaker failure backup', '50BF after 150 ms',
          'If a breaker fails to open, the breaker-failure function trips all the neighboring breakers. The delay must be long enough to be sure the breaker has failed, but short enough to clear the fault before the system loses stability.',
          'Total = relay + breaker failure delay + neighbor breakers.',
          timeline({
            title: 'Clearing a fault when the breaker fails to open',
            steps: [['relay', 20, 'lv'], ['breaker should open', 60, 'dc'], ['50BF delay', 150, 'dis'], ['neighbors open', 60, 'bad']],
            adj: 2,
            x: { label: 'Breaker failure delay', unit: 'ms', min: 80, max: 400, step: 5, value: 150, d: 0 },
            limit: 300,
            limitLabel: 'stability limit (example 300 ms)',
          })),
      ],
      parts: {
        'line-protection': entry('Distance zones', 'zone 1 = 80 % of the line, instantaneous',
          'The distance relay measures the impedance to the fault and so knows roughly where the fault is. Faults close to this end are cleared at once (zone 1); faults near the far end, or beyond it, wait a little so the relay at the other end can act first.',
          'Zone 1: 80 % instant; zone 2: 120 % after 0.3 s; zone 3: backup after 1 s.',
          curve({
            title: 'Trip time against fault location (20 km line)',
            x: { label: 'Fault distance', unit: 'km', min: 0, max: 40, step: 0.5, value: 10, d: 1 },
            y: { label: 'Trip time', unit: 's', min: 0, max: 1.3 },
            lines: [{ f: 't<=16?0.03:t<=24?0.33:t<=36?1.03:1/0', label: 'trip time', color: 'hv' }],
            vmarks: [{ v: 20, label: 'far end of the line', color: 'mute' }],
            readouts: [
              { l: 'Zone', f: "x<=16?'zone 1':x<=24?'zone 2':x<=36?'zone 3':'out of reach'" },
              { l: 'Trip time', f: 'x<=16?0.03:x<=24?0.33:x<=36?1.03:1/0', d: 2, u: 's' },
            ],
          })),
        'transformer-protection': entry('Differential stability', 'slope 30 %',
          'The differential relay compares the current into and out of the transformer. Inside faults give a difference and trip at once; for outside faults the two currents should match, but tap position and CT errors make a small difference. The slope keeps the relay stable for these.',
          'Trip only when the difference is above the slope line.',
          curve({
            title: 'Differential current for an outside fault at 4 × rated',
            x: { label: 'Mismatch (taps + CT error)', unit: '%', min: 0, max: 50, step: 1, value: 10, d: 0 },
            axis: { label: 'Through (bias) current', unit: 'pu', min: 0, max: 6 },
            y: { label: 'Differential current', unit: 'pu', min: 0, max: 3 },
            lines: [
              { f: 'max(0.2,t<2?0.3*t:0.6+0.6*(t-2))', label: 'trip above this line', color: 'bad', dot: false },
              { f: 't*x/100', label: 'measured difference', color: 'lv', dot: false },
            ],
            readouts: [
              { l: 'Difference at 4 pu', f: '4*x/100', d: 2, u: 'pu' },
              { l: 'Relay stays stable?', f: "4*x/100<1.8?'yes':'no: false trip'", warn: '4*x/100>=1.8' },
            ],
          })),
        'busbar-protection': entry('Breaker failure delay', '150 ms',
          'The busbar protection trips every breaker on a faulty bus section at once, and backs up any breaker that fails. A good setting clears the bus fault before the voltage dip spreads.',
          'Bus faults are rare but severe: clear them in one step.',
          timeline({
            title: 'Bus fault cleared with one breaker failing',
            steps: [['87B detects', 15, 'lv'], ['breakers open', 60, 'dc'], ['50BF delay', 150, 'dis'], ['backup breakers', 60, 'bad']],
            adj: 2,
            x: { label: 'Breaker failure delay', unit: 'ms', min: 80, max: 400, step: 5, value: 150, d: 0 },
            limit: 300,
            limitLabel: '300 ms example limit',
          })),
        'fault-recorder': entry('Sampling rate', '10 kHz',
          'After a fault, engineers read the recorder to see what happened. A higher sampling rate shows harmonics and fast transients; a recorder that samples too slowly smooths them away and hides the cause.',
          'It can only see up to half the sampling rate (Nyquist).',
          wave({
            title: 'A distorted current and what the recorder stores',
            x: { label: 'Sampling rate', unit: 'Hz', min: 400, max: 10000, step: 50, log: true, value: 1000, d: 0 },
            harm: [[5, 0.2], [13, 0.12]],
            spike: [24, 0.8],
            readouts: [
              { l: 'Samples per cycle', f: `x/${HZ}`, d: 0 },
              { l: 'Highest harmonic it can see', f: `floor(x/${2 * HZ})`, d: 0, warn: 't<13' },
            ],
          })),
        metering: entry('Accuracy class', 'ANSI C12.20 class 0.2, main + check meter',
          'Revenue meters must be very accurate over the whole load range, because storage stations often run at part load. The check meter catches a faulty main meter.',
          'Possible error = class % × energy.',
          curve({
            title: 'Possible billing error per year',
            x: { label: 'Energy per year', unit: 'GWh', min: 1, max: 200, step: 1, value: 30, d: 0 },
            y: { label: 'Possible error', unit: 'MWh', min: 0 },
            lines: [{ f: 't*1000*0.002', label: 'class 0.2', color: 'data' }, { f: 't*1000*0.005', label: 'class 0.5', color: 'dis' }],
            readouts: [{ l: 'Class 0.2', f: 'x*1000*0.002', d: 0, u: 'MWh' }],
          })),
        dispatch: entry('AGC update period', '4 s',
          'Automatic generation control from the grid operator sends a new power target every few seconds. The station follows each new target at once, so the update period sets how smooth and fast the response looks to the grid.',
          'Shorter periods and fast ramps earn better performance scores in regulation markets.',
          stairs({ title: 'Following an AGC ramp of 1 MW per second', period: { label: 'Update period', unit: 's', min: 1, max: 10, step: 0.5, value: 4, d: 1 }, axisMax: 30, ramp: [1, 20], y: 'Power', unit: 'MW' })),
      },
    };
  },

  'dc-system': (p) => {
    const cells = dcCells(p.voltage);
    const modA = Math.ceil((p.loadA + p.batteryAh * 0.1) / (p.chargerModules - 1));
    const backup = (p.batteryAh * 0.8) / p.loadA;
    return {
      node: 'dc',
      role: `The station's own ${p.voltage} V DC supply for relays, breaker trip and close coils and control systems. If the AC supply is lost, its battery keeps the protection working for about ${fmt(backup, 1)} hours, so the station can still clear faults instead of forcing the grid to switch off a wider area.`,
      main: [
        entry('Battery capacity', `${p.batteryAh} Ah`,
          'In a blackout the DC battery is all that keeps the protection and the breakers working. If it runs flat, the station can no longer trip a faulty circuit, and faults must be cleared by the grid upstream, switching off much more.',
          'Backup time ≈ 0.8 × capacity ÷ load current.',
          backupCurve({ usable: p.batteryAh * 0.8, unit: 'A', min: 2, max: 60, value: p.loadA, need: 2, needLabel: 'typical requirement 2 h' })),
        entry('End-of-discharge voltage', `${fmt(cells * 1.8, 0)} V (1.80 V per cell)`,
          'As the battery discharges, the DC voltage falls. Trip and close coils need a minimum voltage to operate (about 70 % and 85 % of rated); below that a breaker may fail to open or close when asked.',
          'Size the battery so the voltage at the end of the backup time is still above the coil limits.',
          curve({
            title: 'DC bus voltage during a discharge',
            x: { label: 'DC load', unit: 'A', min: 2, max: 60, step: 1, value: p.loadA, d: 0 },
            axis: { label: 'Time without AC supply', unit: 'h', min: 0, max: 20 },
            y: { label: 'Bus voltage', unit: 'V', min: p.voltage * 0.6, max: p.voltage * 1.1 },
            lines: [{ f: `${cells}*max(1.6,2.05-0.25*(t/(${N(p.batteryAh * 0.8)}/x))**3)`, label: 'bus voltage', color: 'dc', dot: false }],
            hmarks: [{ v: p.voltage * 0.85, label: 'close coils need 85 %', color: 'dis' }, { v: p.voltage * 0.7, label: 'trip coils need 70 %', color: 'bad' }],
            readouts: [{ l: 'Time until the battery is empty', f: `${N(p.batteryAh * 0.8)}/x`, d: 1, u: 'h' }],
          })),
      ],
      parts: {
        chargers: entry('N+1 redundancy', `${p.chargerModules} × ${modA} A`,
          'The chargers feed the DC loads and recharge the battery after an outage. One spare module means a module can fail (or be replaced) without the DC system running on its battery.',
          'With one module out, the rest must still carry the load plus the battery charge current.',
          bars({
            title: 'Charger capacity against demand',
            x: { label: 'DC load', unit: 'A', min: 1, max: Math.round(modA * p.chargerModules * 1.2), step: 1, value: p.loadA, d: 0 },
            unit: 'A',
            items: [
              { label: 'Demand (load + battery charge)', f: `x+${N(p.batteryAh * 0.1)}`, color: 'dc' },
              { label: 'All modules working', f: N(modA * p.chargerModules), color: 'data' },
              { label: 'One module failed', f: N(modA * (p.chargerModules - 1)), color: 'lv' },
            ],
            readouts: [{ l: 'Margin with one module failed', f: `${N(modA * (p.chargerModules - 1))}-x-${N(p.batteryAh * 0.1)}`, d: 0, u: 'A', warn: 't<0' }],
          })),
        battery: entry('Battery room temperature', 'design life 12 years at 25 °C',
          'Lead-acid batteries age faster when warm. A battery that is older than expected may not last through a blackout, and nobody notices until the day it is needed. Battery rooms are kept cool and the battery is tested regularly.',
          'Life about halves for every 10 °C above 25 °C.',
          curve({
            title: 'Battery life against room temperature',
            x: { label: 'Room temperature', unit: '°C', min: 15, max: 45, step: 1, value: 25, d: 0 },
            y: { label: 'Expected life', unit: 'years', min: 0 },
            lines: [{ f: '12*2**(-(max(t,20)-25)/10)', label: 'expected life', color: 'data' }],
            readouts: [{ l: 'Expected life', f: '12*2**(-(max(x,20)-25)/10)', d: 1, u: 'years', warn: 't<8' }],
          })),
        'dc-feeders': entry('Selectivity', 'MCB C16 under a 50 A battery fuse',
          'A short circuit in one DC circuit must open only that circuit\'s breaker, not the battery fuse, or every relay and trip coil in the station loses its supply at once. At very high currents the fuse can be faster than the breaker, so the levels are checked.',
          'The upstream device must be slower at every possible fault current.',
          tcc({
            title: 'Feeder MCB and battery fuse',
            x: { label: 'Fault current', unit: 'A', min: 20, max: 4000, step: 1, log: true, value: 300, d: 0 },
            axis: { label: 'Current', unit: 'A', min: 20, max: 4000, log: true },
            lines: [
              { f: 't>=160?0.01:t>23?60*(23/t)**2:1/0', label: 'feeder MCB C16', color: 'lv' },
              { f: fuseT(100, 10, 't'), label: 'battery fuse 50 A', color: 'dc' },
            ],
            readouts: [
              { l: 'MCB opens after', f: 'x>=160?0.01:x>23?60*(23/x)**2:1/0', d: 3, u: 's' },
              { l: 'Fuse melts after', f: fuseT(100, 10, 'x'), d: 3, u: 's', inf: 'does not melt' },
              { l: 'Only the MCB opens?', f: `(x>=160?0.01:x>23?60*(23/x)**2:1/0)<(${fuseT(100, 10, 'x')})?'yes':'no: the battery fuse goes too'`, warn: `(x>=160?0.01:x>23?60*(23/x)**2:1/0)>=(${fuseT(100, 10, 'x')})` },
            ],
          })),
        'insulation-monitor': entry('Alarm setting', '25 kΩ (pre-warning 100 kΩ)',
          'The DC system is not grounded, so a single ground fault does no harm. But a second one can connect a trip coil to the supply through ground and open a breaker by itself. The insulation monitor finds the first fault while it is still harmless.',
          'Find and fix the first ground fault before a second one appears.',
          curve({
            title: 'Current through a trip-coil input with a ground fault',
            x: { label: 'Insulation resistance', unit: 'kΩ', min: 1, max: 1000, step: 1, log: true, value: 50, d: 0 },
            y: { label: 'Current into the coil input', unit: 'mA', log: true, min: 0.05, max: 200 },
            lines: [{ f: `${p.voltage}/(t+2)`, label: 'stray current', color: 'dc' }],
            hmarks: [{ v: 10, label: 'binary input may pick up (10 mA)', color: 'bad' }],
            vmarks: [{ v: 25, label: 'alarm', color: 'dis' }, { v: 100, label: 'pre-warning', color: 'mute' }],
            readouts: [
              { l: 'Stray current', f: `${p.voltage}/(x+2)`, d: 1, u: 'mA', warn: 't>10' },
              { l: 'State', f: "x<25?'ALARM':x<100?'pre-warning':'healthy'", warn: 'x<25' },
            ],
          })),
      },
    };
  },

  gis: (p) => {
    const kv = p.voltage / 1000;
    const um = umOf(p.voltage);
    const bil = bilOf(um);
    const [x0, x1, z0, z1] = p.hall;
    const depth = z1 - z0;
    const nb = p.bays.length;
    const ends = Math.max(1, x1 - x0 - nb * p.bw);
    const hallArea = (x1 - x0) * depth;
    const ais = `${N(2.2 + 0.06 * kv)}*${N(30 + 0.15 * kv)}`;
    const gis = `${N(depth)}*(x*${N(p.bw)}+${N(ends)})`;
    const kg = gasKg(p);
    const vph = (um / SQ3) * Math.SQRT2 / 1000; // kV peak phase-to-ground
    const icPerKm = ((p.voltage / SQ3) * 2 * Math.PI * HZ * 0.2e-6); // A per km, XLPE about 0.2 µF/km
    return {
      node: 'hv-bay',
      role: `The ${fmtV(p.voltage)} switchyard packed into grounded metal tubes filled with SF6 gas, standing indoors in a GIS hall. It does the same job as an outdoor bay (busbar, disconnectors, circuit breakers, current and voltage transformers, surge arresters) between the main transformer and the grid line, in about a tenth of the space, safe from rain, dust and salt.`,
      main: [
        entry('Space against an outdoor bay', `${fmt(hallArea, 0)} m² hall for ${nb} bays`,
          'In SF6 the insulation distances shrink from meters to centimeters, so a whole bay fits in a row of tubes a little more than one meter wide. This is why GIS is chosen in cities, on small sites, near the coast or in polluted areas, even though the equipment costs more than an outdoor switchyard.',
          'A GIS needs about 5 to 15 % of the area of an outdoor switchyard of the same voltage.',
          bars({
            title: 'Area needed against the number of bays',
            x: { label: 'Number of bays', unit: '', min: 1, max: 12, step: 1, value: nb, d: 0 },
            unit: 'm²',
            items: [
              { label: 'Outdoor switchyard (AIS)', f: `x*${ais}`, color: 'hv' },
              { label: 'GIS hall', f: gis, color: 'data' },
            ],
            readouts: [
              { l: 'Outdoor switchyard', f: `x*${ais}`, d: 0, u: 'm²' },
              { l: 'GIS hall', f: gis, d: 0, u: 'm²' },
              { l: 'Space saved', f: `100*(1-(${gis})/(x*${ais}))`, d: 0, u: '%' },
            ],
          })),
        entry('Breaking current', `${p.breakingKA} kA`,
          'Every breaker of the GIS must interrupt the largest fault current the grid can push into this node. The fault level rises when new lines and plants are added; a GIS is hard to upgrade later, so it is bought with a margin.',
          'Fault current = grid short-circuit power ÷ (√3 × voltage).',
          curve({
            title: 'Fault current against grid strength at the GIS',
            x: { label: 'Grid short-circuit power', unit: 'MVA', min: 500, max: 40000, step: 10, log: true, value: Math.min(30000, 4000 * (kv / 110)), d: 0 },
            y: { label: 'Fault current', unit: 'kA', min: 0 },
            lines: [{ f: `t/${N(SQ3 * kv)}`, label: 'fault current', color: 'bad' }],
            hmarks: [{ v: p.breakingKA, label: `breaker ${p.breakingKA} kA`, color: 'dis' }],
            readouts: [
              { l: 'Fault current', f: `x/${N(SQ3 * kv)}`, d: 1, u: 'kA', warn: `t>${p.breakingKA}` },
              { l: 'Margin to the breaker rating', f: `100*(1-x/${N(SQ3 * kv)}/${p.breakingKA})`, d: 0, u: '%', warn: 't<0' },
            ],
          })),
        entry('SF6 gas density', '0.60 MPa at 20 °C (alarm 0.55, lock-out 0.50)',
          `The gas is the insulation and, in the breaker, the arc-quenching medium. If it leaks, the insulation gets weaker; the density monitors give an alarm first and then block the breaker before it could fail to break a fault. SF6 is also a very strong greenhouse gas: this GIS holds about ${fmt(kg, 0)} kg, so a leak matters for the climate too.`,
          'Leak rate below 0.5 % per year (IEEE C37.122); modern GIS reach 0.1 %.',
          curve({
            title: 'Breaker gas pressure (at 20 °C) over the years',
            x: { label: 'Leak rate', unit: '% per year', min: 0.05, max: 3, step: 0.01, log: true, value: 0.5, d: 2 },
            axis: { label: 'Years in service', unit: 'years', min: 0, max: 40 },
            y: { label: 'Gauge pressure at 20 °C', unit: 'MPa', min: 0.3, max: 0.65 },
            lines: [{ f: '0.7*(1-x/100)**t-0.1', label: 'gas pressure', color: 'data', dot: false }],
            hmarks: [{ v: 0.55, label: 'alarm 0.55 MPa: refill', color: 'dis' }, { v: 0.5, label: 'lock-out 0.50 MPa: breaker blocked', color: 'bad' }],
            readouts: [
              { l: 'Years until the alarm', f: 'log(0.65/0.7)/log(1-x/100)', d: 1, u: 'years', warn: 't<10' },
              { l: 'Years until lock-out', f: 'log(0.6/0.7)/log(1-x/100)', d: 1, u: 'years' },
              { l: 'SF6 lost per year', f: `x/100*${N(kg)}`, d: 1, u: 'kg' },
            ],
          })),
      ],
      parts: {
        busbar: entry('Conductor temperature', `${p.ratedCurrent} A, contacts ≤ 105 °C`,
          'Current heats the aluminum conductor and its plug-in contacts. Inside a closed tube the heat can only leave through the gas and the enclosure, so the temperature limits of the contacts (105 °C for silver-plated contacts in SF6) and of the enclosure (touchable, 70 °C) set the rated current.',
          'Temperature rise ∝ current²; the rating assumes 40 °C room air.',
          thermalCurve({ title: 'Contact temperature against busbar current', In: p.ratedCurrent, rise: 50, amb: 40, limit: 105, limitLabel: 'contacts in SF6 105 °C' })),
        'bus-disconnector': entry('Very fast transients (VFTO)', 'up to about 2.5 pu',
          'A disconnector moves slowly, so while it opens or closes small charges spark across the gap many times. In the short, low-loss tubes of a GIS each spark starts a voltage wave that rises in a few nanoseconds. These very fast transients stress the insulation of the GIS, the bushings and the transformer windings next to it.',
          'Peak ≈ 1 + (1 + trapped charge) × damping, in pu of the phase peak; it matters most above 300 kV.',
          curve({
            title: 'Voltage on the disconnected side when the gap sparks',
            x: { label: 'Charge left on the disconnected side', unit: 'pu', min: 0, max: 1, step: 0.05, value: 0.5, d: 2 },
            axis: { label: 'Time after the spark', unit: 'ns', min: 0, max: 300 },
            y: { label: 'Voltage', unit: 'pu', min: -1.2, max: 3 },
            lines: [{ f: '1-(1+x)*cos(2*PI*t/50)*exp(-t/100)', label: 'voltage', color: 'hv', dot: false }],
            hmarks: [{ v: 1, label: 'normal peak', color: 'mute' }],
            readouts: [
              { l: 'Highest peak', f: '1+(1+x)*exp(-0.25)', d: 2, u: 'pu', warn: 't>2.5' },
              { l: 'Highest peak', f: `(1+(1+x)*exp(-0.25))*${N(vph)}`, d: 0, u: 'kV' },
              { l: 'Margin to the BIL', f: `100*(${N(bil)}/((1+(1+x)*exp(-0.25))*${N(vph)})-1)`, d: 0, u: '%' },
            ],
          })),
        breaker: entry('Fault clearing time', '≈ 60 ms (relay + three-cycle breaker)',
          'A fault must be cleared before nearby generators lose step and before the arc burns through an enclosure. The time is the sum of the relay, the opening of the breaker and the arcing until the current passes zero. The SF6 breaker opens in about 30 ms.',
          'Relay + breaker opening + arcing; the grid code usually asks for less than 100 ms.',
          timeline({
            title: 'From the fault to a dead circuit',
            steps: [['protection relay', 20, 'data'], ['breaker opening', 30, 'dc'], ['arcing until current zero', 12, 'bad']],
            adj: 1,
            x: { label: 'Breaker opening time', unit: 'ms', min: 15, max: 80, step: 1, value: 30, d: 0 },
            limit: 100,
            limitLabel: 'grid code 100 ms',
          })),
        mechanism: entry('Rated operating sequence', 'O – 0.3 s – CO – 3 min – CO',
          'The spring mechanism stores the energy for one closing and one more opening, so after a trip the breaker can reclose and open again without waiting for the motor. Then the motor recharges the closing spring in about 15 s.',
          'A charged mechanism must manage open, wait 0.3 s, close-open without any outside energy.',
          timeline({
            title: 'Auto-reclosing onto a fault that has not gone',
            steps: [['relay', 20, 'lv'], ['breaker opens', 30, 'dc'], ['dead time', 300, 'dis'], ['breaker closes', 60, 'data'], ['opens again', 30, 'dc']],
            adj: 2,
            x: { label: 'Dead time', unit: 'ms', min: 200, max: 1500, step: 10, value: 300, d: 0 },
          })),
        ct: entry('Accuracy limit', `${p.ctPrimary}/5 A, C800`,
          'The ring cores sit around the conductor outside the gas. Protection cores must stay accurate during a fault with a DC offset, when the current is many times the rating; above the accuracy limit the core saturates and the relay sees too little current.',
          'C800 (IEEE C57.13): at most 10 % error up to 20 × rated current with up to 800 V at the terminals.',
          ctCurve({ ratio: `${p.ctPrimary} A`, alf: 20, rated: p.ctPrimary })),
        'feeder-disconnector': entry('Induced current in the grounding switch', 'class B: about 80 A',
          'When a line is grounded for work while its neighbor on the same towers stays in service, the live circuit induces a current in the grounded one. The grounding switch must make and break this current. The fast grounding switch can also close onto a live conductor without damage.',
          'Induced current ≈ 5 to 10 % of the current in the parallel line; class B is chosen for double-circuit lines.',
          curve({
            title: 'Current induced in the grounded line',
            x: { label: 'Current in the parallel line', unit: 'A', min: 100, max: 4000, step: 10, value: 1000, d: 0 },
            y: { label: 'Induced current', unit: 'A', min: 0 },
            lines: [{ f: '0.06*t', label: 'induced current', color: 'hv' }],
            hmarks: [{ v: 50, label: 'class A about 50 A', color: 'mute' }, { v: 80, label: 'class B about 80 A', color: 'dis' }],
            readouts: [
              { l: 'Induced current', f: '0.06*x', d: 0, u: 'A', warn: 't>80' },
              { l: 'Grounding switch needed', f: "0.06*x<=50?'class A is enough':0.06*x<=80?'class B':'special design'", warn: '0.06*x>80' },
            ],
          })),
        vt: entry('Accuracy class', '0.3 for revenue metering, 1.2 for protection (IEEE C57.13)',
          'The inductive voltage transformer gives the meter and the relays a copy of the busbar or line voltage (120 V, or 69.3 V line to neutral). Its error depends on the burden (the devices connected): too many meters and relays on one winding push it out of its class, and the bill becomes wrong.',
          'Class 0.3 holds from no burden up to the rated burden (W, X, Y, Z: 12.5 to 200 VA).',
          curve({
            title: 'Ratio error against the connected burden',
            x: { label: 'Connected burden', unit: 'VA', min: 0, max: 60, step: 1, value: 20, d: 0 },
            y: { label: 'Ratio error', unit: '%', min: -0.5, max: 0.4 },
            lines: [{ f: '0.1-0.008*t', label: 'ratio error', color: 'hv' }],
            hmarks: [{ v: 0.3, label: '+0.3 %', color: 'dis' }, { v: -0.3, label: '−0.3 % (class 0.3)', color: 'dis' }],
            vmarks: [{ v: 30, label: 'rated 30 VA', color: 'mute' }],
            readouts: [
              { l: 'Ratio error', f: '0.1-0.008*x', d: 2, u: '%', warn: 'abs(t)>0.3' },
              { l: 'Within class 0.3?', f: "abs(0.1-0.008*x)<=0.3?'yes':'no: meter reads wrong'", warn: 'abs(0.1-0.008*x)>0.3' },
            ],
          })),
        arrester: entry('Protection level', `residual ${fmt(kv * 2.3, 0)} kV at 10 kA`,
          'Lightning surges come in from the overhead line. An arrester at the entry of the GIS (gas-insulated or outdoor) limits them; inside the GIS the surge impedance is low and the distances short, so one arrester protects a long stretch of busbar.',
          'BIL margin above the arrester residual voltage ≥ 20 %.',
          insulationBars({ Um: um / 1000, bil, ures: kv * 2.3 })),
        outlet: p.outlet === 'cable'
          ? entry('Charging current of the cable', `${fmt(icPerKm, 1)} A per km`,
            'A high-voltage cable is a long capacitor. Even with no load it draws a charging current that uses part of the cable rating and of the breaker, and it raises the voltage at the open end. Long cables need a shunt reactor.',
            `Charging current = U ÷ √3 × 2π × ${HZ} Hz × C × length; C ≈ 0.2 µF per km for XLPE.`,
            curve({
              title: 'Charging current against cable length',
              x: { label: 'Cable length', unit: 'km', min: 0.1, max: 30, step: 0.1, value: 1, d: 1 },
              y: { label: 'Charging current', unit: 'A', min: 0 },
              lines: [{ f: `${N(icPerKm)}*t`, label: 'charging current', color: 'hv' }],
              hmarks: [{ v: p.ratedCurrent * 0.1, label: '10 % of the rated current', color: 'dis' }],
              readouts: [
                { l: 'Charging current', f: `${N(icPerKm)}*x`, d: 0, u: 'A', warn: `t>${N(p.ratedCurrent * 0.1)}` },
                { l: 'Reactive power of the cable', f: `${N(SQ3 * kv * icPerKm / 1000)}*x`, d: 1, u: 'Mvar' },
              ],
            }))
          : entry('Creepage distance', `${fmt((25 * um) / 1000, 0)} mm`,
            'The SF6/air bushing is where the gas insulation ends and the outdoor air begins. Its silicone sheds get wet and dirty; enough creepage stops surface discharges from growing into a flashover.',
            'Creepage = Um × specific creepage of the pollution class.',
            creepageBars({ Um: um / 1000, have: (25 * um) / 1000 })),
        'gas-monitoring': entry('Temperature compensation', 'density monitor set to 20 °C',
          'The pressure of a closed gas volume falls in the cold and rises in the sun, even though no gas is lost. A density monitor corrects the reading to 20 °C, so it gives an alarm only when gas has really leaked. A plain pressure gauge would give false alarms every winter night.',
          'At constant density the absolute pressure ∝ absolute temperature (273 + °C).',
          curve({
            title: 'Gauge pressure against gas temperature (no leak)',
            x: { label: 'Gas temperature', unit: '°C', min: -30, max: 50, step: 1, value: -10, d: 0 },
            y: { label: 'Gauge pressure', unit: 'MPa', min: 0.4, max: 0.7 },
            lines: [
              { f: '0.7*(t+273)/293-0.1', label: 'plain pressure gauge', color: 'dc' },
              { f: '0.6+0*t', label: 'density monitor (at 20 °C)', color: 'data', dash: true },
            ],
            hmarks: [{ v: 0.55, label: 'alarm 0.55 MPa', color: 'dis' }],
            readouts: [
              { l: 'Plain gauge shows', f: '0.7*(x+273)/293-0.1', d: 3, u: 'MPa', warn: 't<0.55' },
              { l: 'Density monitor shows', f: '0.6', d: 2, u: 'MPa' },
              { l: 'A plain gauge would', f: "0.7*(x+273)/293-0.1<0.55?'give a false alarm':'stay quiet'", warn: '0.7*(x+273)/293-0.1<0.55' },
            ],
          })),
        lcc: entry('Interlocking', 'breaker → disconnectors → grounding',
          'The local control cubicle shows the bay on a mimic diagram and lets the operator switch it on site. Its interlocks allow only the safe order: a disconnector never opens under load, and a grounding switch never closes onto a live conductor. Three-position switches cannot be in "connected" and "grounded" at the same time.',
          'Breaker first, disconnectors next, grounding last; back in the reverse order.',
          timeline({
            title: 'Taking a GIS bay out of service',
            steps: [['open breaker', 0.05, 'dc'], ['open busbar disconnector', 4, 'hv'], ['open feeder disconnector', 4, 'hv'], ['check no voltage', 2, 'mute'], ['close grounding switches', 4, 'data']],
            adj: 1,
            unit: 's',
            d: 1,
            x: { label: 'Disconnector motor time', unit: 's', min: 2, max: 15, step: 0.5, value: 4, d: 1 },
          })),
      },
    };
  },

  building: (p) => {
    const crane = craneT(p);
    const V = p.volume;
    const Ie = 0.15 * p.faultKA * 1000; // part of the fault current that returns through the ground
    const roomText = {
      'gis-hall': 'the GIS',
      'switch-room': 'the MV switchgear',
      'control-room': 'the protection panels, the DC system and the EMS',
    }[p.use];
    const node = { 'gis-hall': 'hv-bay', 'switch-room': 'switchgear', 'control-room': ['ems', 'protection', 'dc'] }[p.use];
    const dp = `0.24*${N(p.faultKA)}*t/${N(V)}`;
    return {
      node,
      role: `A see-through ${p.u.name.toLowerCase()} around ${roomText}. Indoors the equipment is safe from rain, dust, salt and sun, and the room stays inside the temperature range of its ratings. The building is part of the electrical design: it has a grounding ring for every metal part, cable trenches and trays${p.crane ? ', and a crane to lift heavy modules' : ''}.`,
      main: [
        entry('Room temperature and current rating', 'kept between 5 and 40 °C',
          `The ratings of ${roomText} assume at most 40 °C air around it. In a hotter room the same current makes the contacts and conductors hotter than allowed, so the equipment must carry less, or it ages faster. Heat from the losses inside must leave the room.`,
          'Allowed current ≈ rated × √((105 − room) ÷ (105 − 40)).',
          curve({
            title: 'Current the equipment may carry against room temperature',
            x: { label: 'Room temperature', unit: '°C', min: 0, max: 55, step: 1, value: 40, d: 0 },
            y: { label: 'Allowed current', unit: '% of rated', min: 60, max: 140 },
            lines: [{ f: '100*sqrt((105-t)/65)', label: 'allowed current', color: 'lv' }],
            hmarks: [{ v: 100, label: 'rated current', color: 'mute' }],
            vmarks: [{ v: 40, label: 'rating assumes 40 °C', color: 'dis' }],
            readouts: [
              { l: 'Allowed current', f: '100*sqrt((105-x)/65)', d: 0, u: '% of rated', warn: 't<100' },
            ],
          })),
        entry('Grounding conductor size', `copper ${p.bar[0]} × ${p.bar[1]} mm (${p.barMM2} mm²)`,
          'The grounding ring must carry the ground-fault current until the protection clears it, without melting or loosening its joints. The heat has no time to leave, so the copper cross-section is set by the current and the time.',
          'Copper: cross-section = I × √t ÷ 143 (mm², A, s), for 250 °C at the end of the fault.',
          curve({
            title: 'Copper needed against the ground-fault current (1 s)',
            x: { label: 'Ground-fault current', unit: 'kA', min: 5, max: 80, step: 0.5, value: p.faultKA, d: 1 },
            y: { label: 'Copper cross-section', unit: 'mm²', min: 0 },
            lines: [{ f: 't*1000/143', label: 'needed for 1 s', color: 'dc' }, { f: 't*1000*sqrt(3)/143', label: 'needed for 3 s', color: 'bad', dash: true }],
            hmarks: [{ v: p.barMM2, label: `ring ${p.barMM2} mm²`, color: 'data' }],
            readouts: [
              { l: 'Needed for 1 s', f: 'x*1000/143', d: 0, u: 'mm²', warn: `t>${p.barMM2}` },
              { l: 'Needed for 3 s', f: 'x*1000*sqrt(3)/143', d: 0, u: 'mm²', warn: `t>${p.barMM2}` },
            ],
          })),
      ],
      parts: {
        structure: entry('Pressure from an internal arc', `${fmt(V, 0)} m³ of air`,
          'If an arc burns inside a switchgear panel or a GIS enclosure, it heats the gas and the hot gas is let out into the room through relief flaps or discs. The pressure in the room rises with the arc energy and falls with the room volume; small rooms need pressure relief openings or ducts to the outside.',
          'Pressure rise ≈ 0.2 × arc energy ÷ room volume (arc energy ≈ 3 × 400 V × I × t).',
          curve({
            title: `Room pressure rise from an arc of ${N(p.faultKA)} kA`,
            x: { label: 'Arc duration', unit: 'ms', min: 20, max: 1000, step: 5, log: true, value: 100, d: 0 },
            y: { label: 'Pressure rise', unit: 'kPa', min: 0 },
            lines: [{ f: dp, label: 'pressure rise', color: 'bad' }],
            hmarks: [{ v: 1, label: 'relief needed (example 1 kPa)', color: 'dis' }],
            readouts: [
              { l: 'Arc energy', f: `1.2*${N(p.faultKA)}*x/1000`, d: 1, u: 'MJ' },
              { l: 'Pressure rise', f: dp.replace(/\bt\b/g, 'x'), d: 2, u: 'kPa', warn: 't>1' },
            ],
          })),
        'earthing': entry('Touch voltage', 'below about 680 V for a 0.5 s fault (IEEE 80, crushed rock)',
          'During a ground fault part of the current flows into the soil and raises the whole ground grid against remote ground. The ring and the bonds keep every metal part in the room at almost the same voltage as the floor, so a person touching an enclosure feels only a small part of that rise.',
          'Touch voltage ≈ 10 % of the ground potential rise with a dense mesh; IEEE 80 allows (1000 + 1.5 × Cs × ρs) × 0.116 ÷ √t ≈ 680 V for a 50 kg person, 0.5 s, on 3000 Ω·m crushed rock.',
          curve({
            title: 'Touch voltage against the ground resistance of the station',
            x: { label: 'Ground resistance of the station', unit: 'Ω', min: 0.05, max: 2, step: 0.01, log: true, value: 0.3, d: 2 },
            y: { label: 'Touch voltage', unit: 'V', min: 0 },
            lines: [{ f: `0.1*${N(Ie)}*t`, label: 'touch voltage', color: 'bad' }],
            hmarks: [{ v: 680, label: 'allowed 680 V (IEEE 80, 0.5 s)', color: 'dis' }],
            readouts: [
              { l: 'Current into the ground', f: N(Ie), d: 0, u: 'A' },
              { l: 'Ground potential rise', f: `${N(Ie)}*x`, d: 0, u: 'V' },
              { l: 'Touch voltage', f: `0.1*${N(Ie)}*x`, d: 0, u: 'V', warn: 't>680' },
            ],
          })),
        'cable-trench': entry('Cables side by side', 'grouping factor 0.76 for 6 cables',
          'Cables lying next to each other on a tray or in a trench heat each other. Each one must carry less current than it could alone, or its insulation gets too hot and ages fast.',
          'Grouping factor ≈ 0.7 + 0.3 ÷ n^0.9 for one layer of touching cables (IEC 60364-5-52).',
          curve({
            title: 'Current a cable may carry against the number of cables beside it',
            x: { label: 'Cables side by side', unit: '', min: 1, max: 12, step: 1, value: 6, d: 0 },
            y: { label: 'Allowed current', unit: '% of a single cable', min: 50, max: 105 },
            lines: [{ f: '100*(0.7+0.3/t**0.9)', label: 'allowed current', color: 'mv' }],
            readouts: [
              { l: 'Grouping factor', f: '0.7+0.3/x**0.9', d: 2 },
              { l: '240 mm² copper (430 A alone)', f: '430*(0.7+0.3/x**0.9)', d: 0, u: 'A' },
            ],
          })),
        crane: entry('Crane capacity', `${crane} t`,
          'The heaviest piece to lift is a breaker or a busbar module filled with gas. The crane must lift it with a margin, and the hall must be high enough for the hook to lift a module over its neighbors.',
          'Heaviest module ≈ 0.8 t + 12 kg per kV (a rough guide; the maker gives the real mass).',
          bars({
            title: 'Heaviest GIS module against crane capacity',
            x: { label: 'GIS voltage', unit: 'kV', min: 66, max: 550, step: 1, value: p.height > 9 ? 230 : 138, d: 0 },
            unit: 't',
            items: [
              { label: 'Heaviest module', f: '0.8+0.012*x', color: 'hv' },
              { label: 'Crane capacity', f: N(crane), color: 'data' },
            ],
            readouts: [{ l: 'Margin', f: `${N(crane)}-(0.8+0.012*x)`, d: 1, u: 't', warn: 't<0' }],
          })),
      },
    };
  },
};

function fmtV(v) {
  return v >= 1000 ? `${+(v / 1000).toFixed(2)} kV` : `${v} V`;
}
