import { defineEquipment } from '../../core/registry.js';
import { fmt, fmtVoltage, SQRT3, HZ } from '../../core/units.js';
import { relayPanel } from '../subparts.js';

/**
 * Protection, metering and dispatch panels (secondary equipment). They read
 * the CTs and VTs of the station, trip the breakers when a fault appears,
 * count the energy for billing and talk to the grid operator (ISO / RTO).
 * A row of cabinets along z, doors facing -x. No power ports.
 */
export default defineEquipment({
  type: 'protection-panels',
  name: 'Protection and metering panels',
  category: 'protection',
  role: 'passive',
  open: true,
  description: 'The secondary equipment: protection relays for the grid line, the main transformer and the MV busbar, a fault recorder, the revenue meters at the grid connection and the link to the grid operator (AGC, voltage schedule, PMU). They read current and voltage transformers and decide in milliseconds which breaker must open.',
  params: {
    transformer: { default: true, options: [true, false], label: 'Main transformer protection panel' },
    lineVoltage: { default: 138000, min: 400, max: 765000, unit: 'V', label: 'Grid line voltage' },
  },
  derive: (p) => {
    const panels = ['line-protection', ...(p.transformer ? ['transformer-protection'] : []), 'busbar-protection', 'fault-recorder', 'metering', 'dispatch'];
    return { panels, n: panels.length, length: panels.length * 0.8 };
  },
  size: (p) => [1.2, 2.45, p.length + 0.4],
  view: [-1, 0.45, 0.6],
  statusLamp: (p) => [-0.33, 2.3, p.length / 2 - 0.2],
  nameplate: () => ({ position: [-0.33, 2.32, 0], rotationY: -Math.PI / 2, size: [0.9, 0.1] }),
  summary: (s, p, inst, station) => (station?.sim.earthFault ? 'trip' : 'healthy'),
  live: (s, p, inst, station) => {
    if (!station) return [['Panels', String(p.n)]];
    const sim = station.sim;
    const ef = sim.earthFault;
    return [
      ['Panels', String(p.n)],
      ['Protection', ef ? (ef.tripped ? `tripped ${ef.id}.${ef.port} (ground fault)` : `GROUND FAULT on ${ef.id}.${ef.port}`) : 'all healthy, no pick-up'],
      ['Fault records', String(sim.faultRecords || 0)],
      ['Energy exported / imported', fmt(sim.energy.exportedMWh, 2) + ' / ' + fmt(sim.energy.importedMWh, 2) + ' MWh'],
      ['Time sync', 'GPS, ±1 µs'],
    ];
  },
  rated: (p) => [['Panels', p.panels.length + ' × 800 mm'], ['Auxiliary supply', '125 V DC']],
  parts: (p) => partsOf(p),
  build: {
    high(ctx, p) { draw(ctx, p); },
    medium(ctx, p) { draw(ctx, p); },
    low(ctx, p) {
      ctx.pad(1.2, p.length + 0.4, 0.16);
      ctx.box(0.6, 2.26, p.length, 'cabinet', 0, 0.16 + 1.13, 0);
    },
  },
});

const zOf = (p, i) => -p.length / 2 + 0.4 + i * 0.8;

function draw(ctx, p) {
  ctx.pad(1.2, p.length + 0.4, 0.16);
  p.panels.forEach((id, i) => ctx.within(ctx.group(0, 0.16, zOf(p, i), -Math.PI / 2), () => relayPanel(ctx, 0.78, 2.26, 0.6, { devices: DEVICES[id], screen: 0 })));
  ctx.box(0.62, 0.06, p.length, 'cabinet', 0, 0.16 + 2.29, 0);
  if (!ctx.low) ctx.plate(['PROTECTION · METERING · DISPATCH'], 0.9, 0.1, -0.335, 2.32, 0, -Math.PI / 2, { bg: '#1d2329', fg: '#fff', center: true, border: false });
}

const DEVICES = { 'line-protection': 3, 'transformer-protection': 4, 'busbar-protection': 3, 'fault-recorder': 2, metering: 4, dispatch: 3 };

/** What each device row of a panel is (callouts in the close-up), from the top. */
const DEVICE_NAMES = {
  'line-protection': ['Main 1: distance relay (21)', 'Main 2: line differential (87L)', 'Auto-reclose and breaker failure (79, 50BF)'],
  'transformer-protection': ['Differential relay (87T)', 'Backup overcurrent (50/51, 51N)', 'Non-electrical trips (Buchholz, temperature)', 'Tap-changer voltage regulator (90)'],
  'busbar-protection': ['Busbar differential (87B)', 'Ground-fault selection (51N per feeder)', 'Breaker failure (50BF)'],
  'fault-recorder': ['Fault recorder unit (96 channels)', 'Hard disk and GPS time input'],
  metering: ['Main meter (class 0.2)', 'Check meter (class 0.2)', 'Meter data terminal', 'Power quality analyzer'],
  dispatch: ['AGC and voltage schedule controller', 'PMU (synchrophasors)', 'Dispatch data router'],
};

/* ---------- sub-devices ---------- */

function find(station) {
  const all = station ? [...station.model.equipment.values()] : [];
  const trs = all.filter((e) => e.type === 'transformer');
  return {
    grid: all.find((e) => e.role === 'grid'),
    mt: trs.find((t) => t.params.lvVoltage >= 1000) || null,
    bay: all.find((e) => e.type === 'hv-bay' || e.type === 'gis') || null,
    swg: all.find((e) => e.type === 'switchgear') || null,
  };
}

function partsOf(p) {
  const at = (i) => [0, 0.16, zOf(p, i)];
  const cab = (id) => (ctx) => relayPanel(ctx, 0.78, 2.26, 0.6, { devices: DEVICES[id], screen: 0, names: DEVICE_NAMES[id] });
  const lk = fmtVoltage(p.lineVoltage);
  const common = { rot: -90, size: [0.78, 2.26, 0.6], explode: [-1.2, 0, 0] };
  const info = {
    'line-protection': {
      name: 'Line protection', group: 'protection', path: 1,
      description: `Protects the ${fmtVoltage(p.lineVoltage)} line to the grid. Distance protection (21) measures the impedance to a fault and trips fast for faults on this line; line differential (87L) compares the currents at both ends over a fiber link. Auto-reclose closes the breaker again after a short lightning fault.`,
      specs: () => [
        ['Main 1', 'distance protection 21, 4 zones'],
        ['Main 2', 'line differential 87L over fiber'],
        ['Auto-reclose', 'single and three pole, 1 shot'],
        ['Trip time', '< 30 ms in zone 1'],
        ['Line', lk + ' to the grid substation'],
      ],
      live: (s, q, inst, station) => {
        const { grid, bay } = find(station);
        const I = grid?.state.I || 0;
        const port = bay ? ([...bay.breakers].find((b) => /^line/.test(b)) || [...bay.breakers][0]) : null;
        const cb = bay && station && port ? (station.sim.isBreakerClosed(bay.id, port) ? 'closed' : 'open') : '—';
        return [['Line current', fmt(I, 1) + ' A'], ['P / Q at the grid', fmt(grid?.state.P || 0, 2) + ' MW / ' + fmt(grid?.state.Q || 0, 2) + ' Mvar'], ['Distance zones 1/2/3', 'no pick-up'], ['Line differential (87L)', fmt(I * 0.004, 1) + ' A (trip at ' + fmt(Math.max(80, I * 0.3), 0) + ' A)'], ['HV breaker', cb]];
      },
    },
    'transformer-protection': {
      name: 'Main transformer protection', group: 'protection', path: 2,
      description: 'Differential protection (87T) adds the currents that enter and leave the transformer, corrected for the ratio and the vector group. Inside a healthy transformer they balance; a winding fault makes a difference and trips both breakers in about 30 ms. Overcurrent, Buchholz and temperature trips are the backups.',
      specs: () => [
        ['Main', 'differential 87T, harmonic restraint for inrush'],
        ['Backup', 'overcurrent 50/51 on both sides (U3 very inverse, above the MV incomer), neutral 51N'],
        ['Non-electrical', 'Buchholz, oil and winding temperature, pressure relief'],
        ['Trip time', '≈ 30 ms (both breakers)'],
      ],
      live: (s, q, inst, station) => {
        const { mt } = find(station);
        if (!mt) return [['Main transformer', 'none in this station']];
        const S = mt.state.S || 0;
        const ihv = (S * 1e6) / (SQRT3 * mt.params.hvVoltage);
        const ilv = (S * 1e6) / (SQRT3 * mt.params.lvVoltage);
        return [['HV / MV current', fmt(ihv, 1) + ' A / ' + fmt(ilv, 0) + ' A'], ['Differential current (model)', fmt(0.005 * 100, 1) + ' % of rated (magnetising)'], ['Pick-up', '30 % of rated, biased'], ['Buchholz relay', 'no gas'], ['Loading', fmt((mt.state.loading || 0) * 100, 0) + ' %']];
      },
    },
    'busbar-protection': {
      name: 'MV busbar and feeder protection', group: 'protection', path: 3,
      description: 'Busbar differential (87B): the current into the MV busbar must equal the current out. It also collects the ground-fault (zero-sequence) signals of the feeders, so a cable fault trips only its own feeder breaker.',
      specs: () => [
        ['Main', 'busbar differential 87B (low impedance)'],
        ['Ground faults', 'selects the faulty feeder (51N per feeder)'],
        ['Breaker failure', '50BF: trips the neighbors after 150 ms'],
        ['Inputs', 'CTs of every MV panel'],
      ],
      live: (s, q, inst, station) => {
        const { swg } = find(station);
        const ef = station?.sim.earthFault;
        const I = swg ? (Math.hypot(swg.state.P || 0, swg.state.Q || 0) * 1e6) / (SQRT3 * swg.params.voltage) : 0;
        return [['Busbar current', fmt(I, 1) + ' A'], ['Differential (in − out)', '0.0 A'], ['Feeder ground fault (51N)', ef ? (ef.tripped ? `tripped ${ef.port.toUpperCase()}` : `pick-up on ${ef.port.toUpperCase()}: ${fmt(ef.current, 0)} A`) : 'no pick-up']];
      },
    },
    'fault-recorder': {
      name: 'Fault recorder', group: 'measurement',
      description: 'Records every current and voltage thousands of times per second. When a relay picks up it keeps the waveforms from before to after the fault, so engineers can see exactly what happened and which relay acted.',
      specs: () => [
        ['Channels', '96 analog, 256 binary'],
        ['Sampling', '10 kHz'],
        ['Record', '0.5 s before to 5 s after the trigger'],
        ['Time sync', 'GPS (IRIG-B), 1 µs'],
      ],
      live: (s, q, inst, station) => {
        const sim = station?.sim;
        const ef = sim?.earthFault;
        return [['Records', String(sim?.faultRecords || 0)], ['Last event', ef ? `ground fault ${ef.id}.${ef.port}, phase ${ef.phase}, ${fmt(ef.current, 0)} A` + (ef.tripped ? ', cleared' : '') : 'none'], ['Sampling', '10 kHz, 96 analog channels'], ['Time sync', 'GPS']];
      },
    },
    metering: {
      name: 'Revenue metering', group: 'measurement', path: 4,
      description: 'The billing meters of the station: a main and a check meter, ANSI C12.20 class 0.2, fed by the metering cores of the CTs and VTs at the grid connection. They count the energy exported and imported; the station is paid by these numbers.',
      specs: () => [
        ['Meters', 'main + check, ANSI C12.20 class 0.2'],
        ['Inputs', 'metering cores of the CTs and VTs at the grid connection'],
        ['Data', '15-minute load profile to the grid operator'],
        ['Seals', 'sealed by the grid operator'],
      ],
      live: (s, q, inst, station) => {
        const sim = station?.sim;
        const { grid } = find(station);
        return [['Exported', fmt(sim?.energy.exportedMWh || 0, 3) + ' MWh'], ['Imported', fmt(sim?.energy.importedMWh || 0, 3) + ' MWh'], ['P / Q now', fmt(grid?.state.P || 0, 3) + ' MW / ' + fmt(grid?.state.Q || 0, 3) + ' Mvar'], ['Accuracy', 'ANSI C12.20 class 0.2, main + check meter']];
      },
    },
    dispatch: {
      name: 'Dispatch: AGC, voltage schedule and PMU', group: 'communication', path: 5,
      description: 'The link to the grid operator (the ISO / RTO and the transmission operator). AGC (automatic generation control) sends the power target every few seconds, the voltage schedule sets the voltage (or the reactive power) the plant holds at the point of interconnection, and the PMU reports synchronized voltage and frequency 30 or 60 times per second (IEEE C37.118).',
      specs: () => [
        ['AGC', 'power target from the ISO / RTO, every 2–4 s'],
        ['Voltage schedule', 'POI voltage (or Q) from the transmission operator'],
        ['PMU', '30 or 60 phasors/s (IEEE C37.118), GPS time'],
        ['Channels', 'dispatch data network, main + backup'],
      ],
      live: (s, q, inst, station) => {
        const sim = station?.sim;
        const { grid } = find(station);
        return [['AGC power target', fmt(sim?.Ptarget || 0, 2) + ' MW'], ['Measured at the grid', fmt(grid?.state.P || 0, 2) + ' MW'], ['Reactive power target', 'Q = ' + fmt(sim?.control.qMvar || 0, 2) + ' Mvar'], ['PMU frequency', fmt(sim?.f || HZ, 3) + ' Hz']];
      },
    },
  };
  return p.panels.map((id, i) => ({ id, ...common, ...info[id], at: at(i), build: cab(id) }));
}
