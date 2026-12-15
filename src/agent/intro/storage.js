/**
 * Intro page content for the storage module: battery container, PCS, MV power
 * station and DC combiner. Each type gives its role, its main parameters and one
 * key parameter per sub-device, each with what it does to the grid and a diagram.
 */
import { fmt, stdAmps } from '../../core/units.js';
import { pcsRatings } from '../../equipment/storage/pcs.js';
import { entry, curve, bars, pq, N, SQ3, lossCurve, faultCurve, withstandCurve, thermalCurve, tcc, fuseT } from './kit.js';

/* LFP open-circuit voltage per cell against state of charge s (0…1): flat in the middle, steep at both ends (model). */
const ocv = (s) => `(3.2+0.18*(${s}-0.5)-0.65*exp(-(${s})/0.015)+0.25*exp(-(1-(${s}))/0.02))`;

/** PCS converter losses against power (no-load + linear + quadratic), calibrated to the rated efficiency. */
function pcsLoss(P, eta) {
  const total = P * 1000 * (1 - eta);
  return { a0: total * 0.11, a1: total * 0.4, a2: total * 0.49 };
}

export const STORAGE_INTRO = {
  'battery-container': (p) => {
    const P = p.energyMWh * p.cRate;
    const dod = p.socMax - p.socMin;
    const vNom = p.cellsSeries * 3.2;
    const rackA = (P * 1e6) / vNom / p.racks;
    return {
      node: 'battery',
      role: `Stores the energy. ${fmt(p.energyMWh, 2)} MWh in ${p.racks} racks of LFP cells; it can give or take about ${fmt(P, 2)} MW (${p.cRate} C). How long the station can hold a power, and how much reserve it can promise the grid operator, both start here.`,
      main: [
        entry('Energy and C-rate', `${fmt(p.energyMWh, 2)} MWh at ${p.cRate} C`,
          'Energy sets how long the station can keep up a power; the C-rate sets how much power the cells allow. A grid service is sold as power for a time (for example 2 MW for 2 hours), so both numbers go into every contract with the grid operator.',
          `Hours at a power = usable energy ÷ power. Here ${fmt(p.energyMWh * dod, 2)} MWh are usable (SOC ${Math.round(p.socMin * 100)}–${Math.round(p.socMax * 100)} %).`,
          curve({
            title: 'How long the container can hold a power',
            x: { label: 'Power', unit: 'MW', min: P * 0.1, max: P * 2, step: 0.01, value: P, d: 2 },
            y: { label: 'Time', unit: 'h', min: 0 },
            lines: [{ f: `${N(p.energyMWh * dod)}/t`, label: 'hours at this power', color: 'data' }],
            vmarks: [{ v: P, label: `rated ${p.cRate} C`, color: 'mute' }],
            readouts: [
              { l: 'Time at this power', f: `${N(p.energyMWh * dod)}/x`, d: 2, u: 'h' },
              { l: 'C-rate', f: `x/${N(p.energyMWh)}`, d: 2, u: 'C', warn: `t>${N(p.cRate)}` },
              { l: 'Current per rack', f: `x*1e6/${N(vNom)}/${p.racks}`, d: 0, u: 'A' },
            ],
          })),
        entry('State of charge (SOC) window', `${Math.round(p.socMin * 100)} … ${Math.round(p.socMax * 100)} %`,
          'The battery can only give energy it has and take energy it has room for. A station that sells frequency response must be ready to go both ways, so the EMS keeps the SOC near the middle. Near the limits the BMS lowers the allowed power and the station stops following the grid operator.',
          'For services in both directions keep the SOC near 50 %; for peak shaving charge full before the peak.',
          bars({
            title: 'Energy ready to give and room to take, at this SOC',
            x: { label: 'State of charge', unit: '%', min: 0, max: 100, step: 1, value: Math.round(p.soc * 100), d: 0 },
            unit: 'MWh',
            d: 2,
            max: p.energyMWh,
            items: [
              { label: 'Can discharge (give to the grid)', f: `max(0,${N(p.energyMWh)}*(x/100-${N(p.socMin)}))`, color: 'dis' },
              { label: 'Can charge (take from the grid)', f: `max(0,${N(p.energyMWh)}*(${N(p.socMax)}-x/100))`, color: 'lv' },
            ],
            readouts: [
              { l: 'Hours of discharge at rated power', f: `max(0,${N(p.energyMWh)}*(x/100-${N(p.socMin)}))/${N(P)}`, d: 2, u: 'h' },
              { l: 'Hours of charge at rated power', f: `max(0,${N(p.energyMWh)}*(${N(p.socMax)}-x/100))/${N(P)}`, d: 2, u: 'h' },
            ],
          })),
      ],
      parts: {
        rack: entry('Rack voltage against SOC', `${fmt(vNom, 0)} V nominal (${p.cellsSeries} cells in series)`,
          'The racks set the DC voltage of the PCS. LFP voltage is flat in the middle and drops fast when the battery is nearly empty. Lower DC voltage means more current for the same power, more losses, and below about 1,000 V the PCS can no longer make full AC voltage, so the station must reduce power.',
          `Rack current = rack power ÷ rack voltage: about ${fmt(rackA, 0)} A at rated power and nominal voltage.`,
          curve({
            title: 'Rack voltage against state of charge (LFP, model)',
            x: { label: 'State of charge', unit: '%', min: 0, max: 100, step: 1, value: Math.round(p.soc * 100), d: 0 },
            y: { label: 'Rack voltage', unit: 'V' },
            lines: [{ f: `${p.cellsSeries}*${ocv('t/100')}`, label: 'open-circuit voltage', color: 'dc' }],
            hmarks: [{ v: 1000, label: 'lowest PCS DC voltage 1,000 V', color: 'bad' }],
            readouts: [
              { l: 'Rack voltage', f: `${p.cellsSeries}*${ocv('x/100')}`, d: 0, u: 'V' },
              { l: 'Cell voltage', f: ocv('x/100'), d: 3, u: 'V' },
              { l: 'Rack current at rated power', f: `${N((P * 1e6) / p.racks)}/(${p.cellsSeries}*${ocv('x/100')})`, d: 0, u: 'A' },
            ],
          })),
        'dc-panel': entry('Current sharing between racks', `${p.racks} racks in parallel, ${stdAmps(rackA * 1.6)} A fuse each`,
          'All racks hang on one DC bus. A rack with a lower resistance or a higher SOC carries more current, heats up more and ages faster. If one rack reaches its current limit, the whole container must reduce power, and the grid gets less than the EMS promised.',
          'Racks should be within a few % of each other in SOC and resistance; the BMS balances them when the container is idle.',
          bars({
            title: 'Rack currents when the racks are not equal',
            x: { label: 'Resistance difference between racks', unit: '%', min: 0, max: 30, step: 1, value: 5, d: 0 },
            unit: 'A',
            items: [
              { label: 'Strongest rack', f: `${N(rackA)}*(1+x/200)/(1-x/200)`, color: 'dc' },
              { label: 'Average rack', f: N(rackA), color: 'lv' },
              { label: 'Weakest rack', f: `${N(rackA)}*(1-x/200)/(1+x/200)`, color: 'mv' },
            ],
            limits: [{ v: N(stdAmps(rackA * 1.6)), label: 'rack fuse' }, { v: N(rackA * 1.15), label: 'rack current limit (BMS)', color: 'dis' }],
            readouts: [
              { l: 'Imbalance', f: `100*(1-((1-x/200)/(1+x/200))**2)`, d: 0, u: '%' },
              { l: 'Container power possible', f: `${N(P)}*min(1,1.15/((1+x/200)/(1-x/200)))`, d: 2, u: 'MW', warn: `t<${N(P * 0.999)}` },
            ],
          })),
        bms: entry('Cell voltage accuracy', '± 2 mV',
          'The BMS tells the EMS the state of charge, and the EMS tells the grid operator how much reserve is there. LFP voltage hardly changes in the middle (about 0.6 mV per % SOC), so a small voltage error becomes a large SOC error: the station may promise energy it does not have, or keep unused energy in the battery.',
          'In the flat part of the LFP curve, 1 mV of error ≈ 1.7 % of SOC; the BMS corrects it with current counting and full charges.',
          curve({
            title: 'SOC error caused by a voltage error (flat LFP region)',
            x: { label: 'Voltage measurement error', unit: 'mV', min: 0.5, max: 20, step: 0.5, value: 2, d: 1 },
            y: { label: 'SOC error', unit: '%', min: 0 },
            lines: [{ f: 't/0.6', label: 'SOC error', color: 'dis' }],
            hmarks: [{ v: 5, label: 'typical EMS reserve margin 5 %', color: 'mute' }],
            readouts: [
              { l: 'SOC error', f: 'x/0.6', d: 1, u: '%', warn: 't>5' },
              { l: 'Energy uncertainty', f: `${N(p.energyMWh * 1000)}*x/0.6/100`, d: 0, u: 'kWh' },
            ],
          })),
      },
    };
  },

  pcs: (p) => {
    const R = pcsRatings(p);
    const L = pcsLoss(p.pMaxMW, p.eta);
    const vMinNeeded = (p.acVoltage * 1.1 * Math.SQRT2) / 0.98;
    return {
      node: 'pcs',
      role: `Turns battery DC into grid AC and back: ${fmt(p.pMaxMW, 2)} MW, ${fmt(p.ratedMVA, 2)} MVA at ${p.acVoltage} V. It decides how fast the station reacts, how much reactive power it can give, and how it behaves during grid faults.`,
      main: [
        entry('Apparent power S', `${fmt(p.ratedMVA, 2)} MVA (${fmt(p.pMaxMW, 2)} MW active)`,
          'The PCS current limit sets a circle: active power P and reactive power Q together cannot pass S. At full active power there is little room left for reactive power, so a PCS sized a bit above its MW rating can still support the grid voltage while it charges or discharges.',
          'Reactive power still available = √(S² − P²).',
          pq({
            title: 'P-Q capability: what the PCS can do at the same time',
            S: p.ratedMVA, Pmax: p.pMaxMW, unit: 'MVA',
            x: { label: 'Active power (− charge, + discharge)', unit: 'MW', min: -p.pMaxMW, max: p.pMaxMW, step: 0.01, value: p.pMaxMW * 0.6, d: 2 },
            readouts: [
              { l: 'Reactive power still available', f: `sqrt(max(0,${N(p.ratedMVA ** 2)}-x*x))`, d: 2, u: 'Mvar' },
              { l: 'AC current', f: `${N(p.ratedMVA * 1e6)}/(${N(SQ3 * p.acVoltage)})`, d: 0, u: 'A at the circle' },
            ],
          })),
        entry('Efficiency', `${fmt(p.eta * 100, 1)} % at rated power`,
          `The PCS loses about ${fmt(R.lossKW, 1)} kW at full power, and it pays this twice per cycle: once when charging and once when discharging. At low power the fixed losses (fans, control, magnetising the filter) weigh more, so the EMS should not run many PCS units at very low power.`,
          'Round-trip efficiency of the PCS alone ≈ efficiency², about ' + fmt(p.eta * p.eta * 100, 1) + ' % here.',
          curve({
            title: 'PCS losses and efficiency against power',
            x: { label: 'Power', unit: '% of rated', min: 2, max: 100, step: 1, value: 50, d: 0 },
            y: { label: 'Losses', unit: 'kW', min: 0 },
            lines: [{ f: `${N(L.a0)}+${N(L.a1)}*t/100+${N(L.a2)}*(t/100)**2`, label: 'losses', color: 'dc' }],
            readouts: [
              { l: 'Losses', f: `${N(L.a0)}+${N(L.a1)}*x/100+${N(L.a2)}*(x/100)**2`, d: 1, u: 'kW' },
              { l: 'Efficiency', f: `100*(1-(${N(L.a0)}+${N(L.a1)}*x/100+${N(L.a2)}*(x/100)**2)/(${N(p.pMaxMW * 1000)}*x/100))`, d: 2, u: '%', warn: 't<96' },
            ],
          })),
        entry('DC voltage window', `${p.dcMin} … ${p.dcMax} V`,
          'To make a sine wave of a given AC voltage the inverter needs a high enough DC voltage. When the battery is low or the grid voltage is high, the PCS runs out of voltage: it must reduce power or stop. This is why the battery voltage window and the transformer ratio are chosen together.',
          `Needed DC ≈ √2 × AC line voltage (with space-vector modulation): about ${fmt(vMinNeeded, 0)} V for ${p.acVoltage} V + 10 %.`,
          curve({
            title: 'Highest AC voltage the PCS can make from the DC voltage',
            x: { label: 'DC voltage', unit: 'V', min: Math.round(p.dcMin * 0.8), max: Math.round(p.dcMax * 1.05), step: 5, value: Math.round((p.dcMin + p.dcMax) / 2), d: 0 },
            y: { label: 'AC line voltage', unit: 'V' },
            lines: [{ f: 't*0.98/sqrt(2)', label: 'highest AC voltage', color: 'lv' }],
            hmarks: [{ v: p.acVoltage * 1.1, label: `grid voltage + 10 % (${fmt(p.acVoltage * 1.1, 0)} V)`, color: 'bad' }, { v: p.acVoltage, label: `rated ${p.acVoltage} V`, color: 'mute' }],
            readouts: [
              { l: 'Highest AC voltage', f: 'x*0.98/sqrt(2)', d: 0, u: 'V', warn: `t<${N(p.acVoltage * 1.1)}` },
              { l: 'Battery current at full power', f: `${N(p.pMaxMW * 1e6)}/x`, d: 0, u: 'A' },
            ],
          })),
      ],
      parts: {
        'dc-switch': entry('DC fuses', `2 × ${R.fuseA} A, class aR`,
          'A short circuit on the DC side is fed by the whole battery and has no current zero to stop it. The aR fuses must melt within a few milliseconds, before the IGBTs and the cables are damaged, but they must never blow at the highest normal battery current.',
          'aR fuses protect semiconductors: they are fast at high currents and slow near their rating.',
          tcc({
            title: 'How fast the DC fuse melts',
            x: { label: 'DC current', unit: 'kA', min: R.fuseA / 1000, max: 80, step: 0.1, log: true, value: 20, d: 1 },
            axis: { label: 'DC current', unit: 'kA', min: R.fuseA / 1000, max: 80, log: true },
            lines: [{ f: fuseT((R.fuseA * 1.6) / 1000, 10, 't', 6), label: 'fuse melting time', color: 'dc' }],
            vmarks: [{ v: R.Idc / 1000, label: 'highest normal current', color: 'data' }],
            readouts: [{ l: 'Melting time', f: `1000*(${fuseT((R.fuseA * 1.6) / 1000, 10, 'x', 6)})`, d: 1, u: 'ms', inf: 'does not melt' }],
          })),
        'dc-link': entry('DC-link capacitance', `${fmt(R.Cdc * 1000, 1)} mF`,
          'The capacitors hold the DC voltage steady while the IGBTs switch thousands of times per second. Too little capacitance gives a wavy DC voltage, which shows up as distorted AC current in the grid; the capacitors also store the energy that carries the PCS through the first milliseconds of a grid fault.',
          'Voltage ripple ≈ ripple current ÷ (2π × switching frequency × C).',
          curve({
            title: 'DC voltage ripple against capacitance',
            x: { label: 'DC-link capacitance', unit: 'mF', min: 2, max: 30, step: 0.5, value: +(R.Cdc * 1000).toFixed(1), d: 1 },
            y: { label: 'Voltage ripple', unit: 'V', min: 0 },
            lines: [{ f: `${N(R.Idc * 0.6)}/(2*PI*3000*t/1000)`, label: 'ripple', color: 'dc' }],
            hmarks: [{ v: p.dcMin * 0.01, label: '1 % of the DC voltage', color: 'dis' }],
            readouts: [
              { l: 'Ripple', f: `${N(R.Idc * 0.6)}/(2*PI*3000*x/1000)`, d: 1, u: 'V', warn: `t>${N(p.dcMin * 0.01)}` },
              { l: 'Stored energy', f: `0.5*x/1000*${N(p.dcMax ** 2)}/1000`, d: 1, u: 'kJ' },
            ],
          })),
        igbt: entry('Switching frequency', '3 kHz',
          'Faster switching makes the AC current smoother (fewer harmonics into the grid, smaller filter), but every switching costs energy, so losses and heat grow. Slower switching saves losses but puts more distortion into the grid and needs a bigger filter.',
          'Switching losses grow about in proportion to the frequency; ripple current falls about in inverse proportion.',
          curve({
            title: 'IGBT losses against switching frequency',
            x: { label: 'Switching frequency', unit: 'kHz', min: 1, max: 10, step: 0.1, value: 3, d: 1 },
            y: { label: 'IGBT losses', unit: 'kW', min: 0 },
            lines: [
              { f: `${N(R.lossKW * 0.3)}+${N(R.lossKW * 0.25)}*t/3`, label: 'total IGBT losses', color: 'dc' },
              { f: N(R.lossKW * 0.3), label: 'conduction losses', color: 'mute', dash: true, dot: false },
            ],
            readouts: [
              { l: 'IGBT losses', f: `${N(R.lossKW * 0.3)}+${N(R.lossKW * 0.25)}*x/3`, d: 1, u: 'kW' },
              { l: 'Current ripple (before the filter)', f: '9/x', d: 1, u: '%' },
            ],
          })),
        'lcl-filter': entry('Filter resonance', `${fmt(R.fres, 0)} Hz`,
          'The LCL filter stops the switching frequency from reaching the grid. Above its resonance it blocks harmonics strongly; at the resonance itself it would amplify them, so it is damped and placed well below the switching frequency and well above the harmonics of the grid.',
          'Put the resonance between 10 × grid frequency and half the switching frequency.',
          curve({
            title: 'How much the filter lets through (harmonic current per volt)',
            x: { label: 'Switching frequency', unit: 'Hz', min: 1000, max: 10000, step: 50, value: 3000, d: 0 },
            axis: { label: 'Frequency', unit: 'Hz', min: 100, max: 20000, log: true },
            at: 'x',
            y: { label: 'Gain', unit: 'dB', min: -80, max: 30 },
            lines: [{ f: `-20*log10(t/${N(R.fres)})-20*log10(sqrt((1-(t/${N(R.fres)})**2)**2+(0.3*t/${N(R.fres)})**2))`, label: 'filter gain', color: 'lv' }],
            hmarks: [{ v: 0, label: '0 dB: passes unchanged', color: 'mute' }],
            vmarks: [{ v: R.fres, label: 'resonance', color: 'dis' }],
            readouts: [{ l: 'Damping at the switching frequency', f: `-(-20*log10(x/${N(R.fres)})-20*log10(sqrt((1-(x/${N(R.fres)})**2)**2+(0.3*x/${N(R.fres)})**2)))`, d: 0, u: 'dB' }],
          })),
        'ac-breaker': entry('Trip settings', `Ir = ${fmt(R.Iac * 1.05, 0)} A, short-time ${fmt(R.Iac * 4, 0)} A`,
          'The AC breaker separates the PCS from the transformer. Its long-time setting lets the PCS run at full current; the short-time and instantaneous settings clear an internal fault fast so the transformer and the other PCS units stay in service.',
          'Long time for overload (seconds to minutes), short time for faults (0.1–0.4 s), instantaneous for very large currents.',
          tcc({
            title: 'Trip curve of the AC breaker',
            x: { label: 'Current', unit: '× Ir', min: 1.1, max: 30, step: 0.1, log: true, value: 6, d: 1 },
            axis: { label: 'Current', unit: '× Ir', min: 1, max: 30, log: true },
            lines: [{ f: 't<4?120/((t)**2-1):t<12?0.2:0.02', label: 'L-S-I trip curve', color: 'dc' }],
            readouts: [
              { l: 'Current', f: `x*${N(R.Iac * 1.05)}`, d: 0, u: 'A' },
              { l: 'Time to trip', f: 'x<4?120/(x*x-1):x<12?0.2:0.02', d: 2, u: 's' },
            ],
          })),
        controller: entry('Reactive current during a voltage dip', 'K = 1.5 (grid code setting)',
          'When a fault makes the grid voltage dip, the controller must stay connected and inject reactive current to hold the voltage up. The factor K sets how much reactive current per volt of dip; a higher K helps the grid more but leaves less current for active power.',
          'Reactive current (pu) = K × (0.9 − U), limited to about 1.05 pu.',
          curve({
            title: 'Reactive current the PCS injects during a dip',
            x: { label: 'Factor K', unit: '', min: 1, max: 3, step: 0.1, value: 1.5, d: 1 },
            axis: { label: 'Grid voltage', unit: 'pu', min: 0, max: 1.1 },
            y: { label: 'Reactive current', unit: 'pu', min: 0, max: 1.2 },
            lines: [{ f: 't<0.9?min(1.05,x*(0.9-t)):0', label: 'reactive current', color: 'mv', dot: false }],
            vmarks: [{ v: 0.9, label: 'dip starts below 0.9 pu', color: 'mute' }],
            readouts: [
              { l: 'At a dip to 0.5 pu', f: 'min(1.05,x*0.4)', d: 2, u: 'pu' },
              { l: 'Reactive current', f: `min(1.05,x*0.4)*${N(R.Iac)}`, d: 0, u: 'A' },
            ],
          })),
        cooling: entry('Cooling and ambient temperature', `${fmt(R.lossKW, 1)} kW of heat at full power`,
          'All PCS losses become heat that the fans must carry away. On a hot day the air is warmer, so the PCS must reduce its current to protect the IGBTs: the station can then give less power to the grid exactly when demand for air conditioning is highest.',
          'Typical derating: full power up to 45 °C, then about 2 % less per °C.',
          curve({
            title: 'Power the PCS can give against air temperature',
            x: { label: 'Ambient temperature', unit: '°C', min: 0, max: 60, step: 1, value: 35, d: 0 },
            y: { label: 'Available power', unit: 'MW', min: 0 },
            lines: [{ f: `${N(p.pMaxMW)}*min(1,max(0,1-0.02*(t-45)))`, label: 'available power', color: 'dc' }],
            readouts: [
              { l: 'Available power', f: `${N(p.pMaxMW)}*min(1,max(0,1-0.02*(x-45)))`, d: 2, u: 'MW', warn: `t<${N(p.pMaxMW * 0.999)}` },
              { l: 'Air flow needed at full power', f: N(R.airflow), d: 0, u: 'm³/h' },
            ],
          })),
      },
    };
  },

  'mv-skid': (p) => {
    const R = pcsRatings({ pMaxMW: p.pcsMW, ratedMVA: p.pcsMW * 1.1, acVoltage: 690, dcMin: p.dcMin, dcMax: p.dcMax, eta: p.eta, depth: 0.9 });
    const Imv = (p.ratedMVA * 1e6) / (SQ3 * p.mvVoltage);
    const uk = p.ratedMVA > 4 ? 8 : 7;
    const P0 = p.ratedMVA * 1000 * 0.0008;
    const Pk = p.pMaxMW * 1000 * (1 - p.eta) - P0;
    const maxChain = Math.floor(p.rmuCurrent / Imv);
    return {
      node: ['pcs', 'transformer'],
      role: `${p.pcsCount} PCS units, a ${fmt(p.ratedMVA, 2)} MVA transformer and loop-feed MV switchgear on one skid: battery DC in, ${N(p.mvVoltage / 1000)} kV AC out. Several skids are chained on one cable through their RMUs.`,
      main: [
        entry('Rating of the skid', `${fmt(p.pMaxMW, 2)} MW / ${fmt(p.ratedMVA, 2)} MVA`,
          'Like one big PCS, the skid can give active and reactive power inside a circle. The transformer is sized a bit above the MW rating so the station can still support the grid voltage at full power.',
          'Reactive power still available = √(S² − P²).',
          pq({
            title: 'P-Q capability of the skid',
            S: p.ratedMVA, Pmax: p.pMaxMW, unit: 'MVA',
            x: { label: 'Active power (− charge, + discharge)', unit: 'MW', min: -p.pMaxMW, max: p.pMaxMW, step: 0.01, value: p.pMaxMW * 0.8, d: 2 },
            readouts: [
              { l: 'Reactive power still available', f: `sqrt(max(0,${N(p.ratedMVA ** 2)}-x*x))`, d: 2, u: 'Mvar' },
              { l: 'MV current', f: `abs(x)*1e6/${N(SQ3 * p.mvVoltage)}`, d: 1, u: 'A' },
            ],
          })),
        entry('Efficiency PCS + transformer', `${fmt(p.eta * 100, 1)} %`,
          'Every MWh that goes into the battery and comes back passes the PCS and the transformer twice. The transformer iron losses are there 24 hours a day, even when the station idles.',
          'Round trip of the skid alone ≈ efficiency² = ' + fmt(p.eta * p.eta * 100, 1) + ' %.',
          lossCurve({ P0: P0 + p.pMaxMW * 1000 * (1 - p.eta) * 0.1, Pk: Pk * 0.9, S: p.pMaxMW, title: 'Skid losses and efficiency against load' })),
      ],
      parts: {
        pcs: entry('DC voltage window', `${p.dcMin} … ${p.dcMax} V`,
          'Each PCS must make 690 V AC from the battery voltage. When the battery is nearly empty its voltage is low, so the PCS needs more current for the same power and may have to limit power.',
          'Battery current = power ÷ DC voltage: lowest voltage, highest current.',
          curve({
            title: 'Battery current of one PCS against DC voltage',
            x: { label: 'DC voltage', unit: 'V', min: p.dcMin, max: p.dcMax, step: 5, value: Math.round((p.dcMin + p.dcMax) / 2), d: 0 },
            y: { label: 'DC current at full power', unit: 'A', min: 0 },
            lines: [{ f: `${N(p.pcsMW * 1e6)}/t`, label: 'DC current', color: 'dc' }],
            readouts: [
              { l: 'DC current', f: `${N(p.pcsMW * 1e6)}/x`, d: 0, u: 'A' },
              { l: 'Highest AC voltage possible', f: 'x*0.98/sqrt(2)', d: 0, u: 'V', warn: 't<759' },
            ],
          })),
        transformer: entry('Short-circuit impedance uk', `${uk} %`,
          `The skid transformer limits the fault current that the ${N(p.mvVoltage / 1000)} kV network can push into a PCS fault (and the PCS into a cable fault). A higher uk lowers the fault current but costs voltage drop and reactive power at full load.`,
          'Fault current ≈ rated current ÷ uk.',
          faultCurve({ S: p.ratedMVA / p.pcsCount, U: 0.69, uk, limit: 65, limitLabel: 'AC breaker 65 kA', side: '690 V (one LV winding)' })),
        rmu: entry('MV switch rated current and the cable chain', `${p.rmuCurrent} A`,
          `Skids are chained: the MV switchgear of the first skid carries the current of every skid behind it. With ${fmt(Imv, 1)} A per skid, up to ${maxChain} skids could share one cable by the MV switch rating, but the cable usually sets a lower limit.`,
          'Current in the first MV switch = number of skids × current per skid.',
          bars({
            title: 'Current through the first MV switch of a chain',
            x: { label: 'Skids on one cable', unit: '', min: 1, max: Math.max(8, maxChain + 2), step: 1, value: 4, d: 0 },
            unit: 'A',
            items: [{ label: 'Current in the first MV switch', f: `x*${N(Imv)}`, color: 'mv' }, { label: 'Current of one skid', f: N(Imv), color: 'lv' }],
            limits: [{ v: N(p.rmuCurrent), label: `MV switch rating ${p.rmuCurrent} A` }],
            readouts: [
              { l: 'Power on this cable', f: `x*${N(p.pMaxMW)}`, d: 1, u: 'MW' },
              { l: 'Load of the first MV switch', f: `100*x*${N(Imv)}/${p.rmuCurrent}`, d: 0, u: '%', warn: 't>100' },
            ],
          })),
      },
    };
  },

  'dc-combiner': (p) => {
    const fuseA = stdAmps((p.ratedCurrent / p.inputs) * 1.25);
    const Pmax = (p.ratedCurrent * p.vMin) / 1e6;
    return {
      node: 'combiner',
      role: `Joins ${p.inputs} battery outputs on one DC busbar (${p.ratedCurrent} A) so one PCS can use several containers. It decides how much DC power can be collected and keeps a faulty container from pulling down the others.`,
      main: [
        entry('Busbar rated current', `${p.ratedCurrent} A`,
          'The power the PCS can take from the batteries is current × voltage. At a low battery voltage the same power needs more current, so the busbar rating limits the power exactly when the batteries are nearly empty.',
          `At the lowest voltage (${p.vMin} V) the busbar allows ${fmt(Pmax, 2)} MW.`,
          bars({
            title: 'Busbar current for a DC power',
            x: { label: 'DC power', unit: 'MW', min: 0.2, max: Pmax * 1.6, step: 0.05, value: Pmax * 0.8, d: 2 },
            unit: 'A',
            items: [
              { label: `At the highest voltage (${p.vMax} V)`, f: `x*1e6/${p.vMax}`, color: 'lv' },
              { label: `At nominal voltage (${p.voltage} V)`, f: `x*1e6/${p.voltage}`, color: 'dc' },
              { label: `At the lowest voltage (${p.vMin} V)`, f: `x*1e6/${p.vMin}`, color: 'bad' },
            ],
            limits: [{ v: N(p.ratedCurrent), label: `rating ${p.ratedCurrent} A` }],
            readouts: [{ l: 'Load at the lowest voltage', f: `100*x*1e6/${p.vMin}/${p.ratedCurrent}`, d: 0, u: '%', warn: 't>100' }],
          })),
        entry('Voltage match before connecting', `${p.inputs} containers in parallel`,
          'Containers at different SOC have different voltages. Closing an input switch connects them through very small resistances, so a large current flows from the fuller to the emptier container until the voltages meet. Too large a difference blows the fuse or stresses the cells.',
          'Inrush current ≈ voltage difference ÷ (resistance of both containers); keep the difference within a few volts.',
          curve({
            title: 'Current between two containers when they are connected',
            x: { label: 'Voltage difference', unit: 'V', min: 0, max: 60, step: 0.5, value: 8, d: 1 },
            y: { label: 'Current', unit: 'A', min: 0 },
            lines: [{ f: 't/0.02', label: 'current between containers', color: 'dc' }],
            hmarks: [{ v: fuseA, label: `input fuse ${fuseA} A`, color: 'bad' }],
            readouts: [{ l: 'Current between containers', f: 'x/0.02', d: 0, u: 'A', warn: `t>${N(fuseA)}` }],
          })),
      ],
      parts: {
        fuses: entry('Fuse rating', `${fuseA} A gBat`,
          'If one container has an internal short circuit, all the others feed into it. The fuse of that input must open fast enough to save the healthy containers and the busbar, while it lets the normal current pass all day.',
          'gBat fuses are made for the high, fast-rising currents of batteries.',
          tcc({
            title: 'Melting time of one input fuse',
            x: { label: 'Fault current', unit: 'kA', min: fuseA / 1000, max: 60, step: 0.1, log: true, value: 10, d: 1 },
            axis: { label: 'Current', unit: 'kA', min: fuseA / 1000, max: 60, log: true },
            lines: [{ f: fuseT((fuseA * 2) / 1000, 10, 't'), label: 'melting time', color: 'dc' }],
            vmarks: [{ v: p.ratedCurrent / p.inputs / 1000, label: 'normal input current', color: 'data' }],
            readouts: [{ l: 'Melting time', f: fuseT((fuseA * 2) / 1000, 10, 'x'), d: 3, u: 's', inf: 'does not melt' }],
          })),
        busbar: entry('Temperature rise of the busbar', `≤ 30 K at ${p.ratedCurrent} A`,
          'Busbar losses grow with the square of the current. A busbar that runs hot ages its supports and joints; a loose joint gets hotter still, which is the most common cause of fires in DC cabinets.',
          'Twice the current gives four times the heat.',
          thermalCurve({ title: 'Busbar temperature against current', In: p.ratedCurrent, rise: 30, amb: 40, limit: 70, limitLabel: 'temperature limit 70 °C (40 °C + 30 K)' })),
        'dc-switch': entry('Short-time withstand', '50 kA for 1 s',
          'Before the fuses open, the fault current also flows through the main switch. It must survive the forces and the heat of that current without welding shut, so the container can be isolated afterwards.',
          'Allowed time = rated current² × rated time ÷ fault current².',
          withstandCurve({ Ik: 50, tk: 1, value: 30 })),
        monitor: entry('Imbalance alarm', '10 %',
          'The monitor compares the currents of the inputs. A container that carries much less current than the others is getting weak or has a blown fuse; one that carries much more ages faster. The EMS lowers the power or plans maintenance before the station loses capacity.',
          'Alarm when (highest − lowest) ÷ highest exceeds 10 %.',
          bars({
            title: 'Input currents with a resistance difference',
            x: { label: 'Resistance difference between containers', unit: '%', min: 0, max: 40, step: 1, value: 6, d: 0 },
            unit: 'A',
            items: [
              { label: 'Highest input', f: `${N(p.ratedCurrent / p.inputs * 0.75)}*(1+x/200)/(1-x/200)`, color: 'dc' },
              { label: 'Lowest input', f: `${N(p.ratedCurrent / p.inputs * 0.75)}*(1-x/200)/(1+x/200)`, color: 'mv' },
            ],
            readouts: [{ l: 'Imbalance', f: '100*(1-((1-x/200)/(1+x/200))**2)', d: 1, u: '%', warn: 't>10' }],
          })),
      },
    };
  },
};
