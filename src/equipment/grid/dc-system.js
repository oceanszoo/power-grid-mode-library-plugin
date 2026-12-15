import { defineEquipment } from '../../core/registry.js';
import { fmt, stdAmps } from '../../core/units.js';
import { relayPanel, batteryCabinet, electronicsCabinet } from '../subparts.js';

/**
 * Station DC power system (125 V, the North American standard; 250, 110 or 220 V): chargers, a battery and DC feeder
 * panels. It supplies the protection relays, the breaker trip and close coils
 * and the control systems, and keeps them working when the AC supply is lost.
 * A row of cabinets along z, doors facing -x. No power ports.
 */
/** Lead-acid cells of a station battery: 60 for 125 V (the North American standard), 120 for 250 V, 52 for 110 V, 104 for 220 V. */
export function dcCells(v) {
  return { 125: 60, 250: 120, 110: 52, 220: 104 }[v] || Math.round(v / 2.08);
}

export default defineEquipment({
  type: 'dc-system',
  name: 'Station DC power system',
  category: 'auxiliary',
  role: 'passive',
  open: true,
  description: 'Chargers, a station battery and DC feeder panels. Relays, breaker coils and control systems run on this DC supply, so the station can still trip a breaker and report alarms when the AC auxiliary supply is lost.',
  params: {
    voltage: { default: 125, options: [125, 250, 110, 220], unit: 'V', label: 'DC voltage' },
    batteryAh: { default: 200, min: 50, max: 1000, unit: 'Ah', label: 'Battery capacity' },
    loadA: { default: 15, min: 1, max: 200, unit: 'A', label: 'Continuous DC load' },
    chargerModules: { default: 4, min: 2, max: 12, integer: true, label: 'Charger modules (N+1)' },
  },
  derive: (p) => ({ cells: dcCells(p.voltage), length: 4 * 0.8 }),
  size: (p) => [1.2, 2.45, p.length + 0.4],
  view: [-1, 0.45, 0.6],
  statusLamp: (p) => [-0.33, 2.3, p.length / 2 - 0.2],
  nameplate: () => ({ position: [-0.33, 2.32, 0], rotationY: -Math.PI / 2, size: [0.8, 0.1] }),
  summary: (s, p, inst, station) => `${fmt(busV(p, station), 0)} V`,
  live: (s, p, inst, station) => [
    ['DC bus voltage', fmt(busV(p, station), 1) + ' V'],
    ['Source', acOn(station) ? 'chargers (battery on float)' : 'BATTERY (AC supply lost)'],
    ['DC load', fmt(p.loadA, 1) + ' A'],
    ['Backup time on battery', fmt(p.batteryAh * 0.8 / p.loadA, 1) + ' h'],
  ],
  rated: (p) => [['Voltage', p.voltage + ' V DC, ' + p.cells + ' cells'], ['Battery', p.batteryAh + ' Ah VRLA'], ['Chargers', p.chargerModules + ' × ' + fmt(Math.ceil((p.loadA + p.batteryAh * 0.1) / (p.chargerModules - 1)), 0) + ' A (N+1)']],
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

/** Is the AC auxiliary supply on? (no auxiliary transformer: assume yes) */
function acOn(station) {
  if (!station) return true;
  const aux = [...station.model.equipment.values()].find((e) => e.type === 'aux-transformer');
  return !aux || aux.state.energized !== false;
}
const busV = (p, station) => p.cells * (acOn(station) ? 2.25 : 2.05);
const zOf = (p, i) => -p.length / 2 + 0.4 + i * 0.8;

const CAB = ['chargers', 'battery', 'battery', 'dc-feeders'];

function draw(ctx, p) {
  ctx.pad(1.2, p.length + 0.4, 0.16);
  const ps = partsOf(p);
  for (const part of ps) {
    const ats = Array.isArray(part.at[0]) ? part.at : [part.at];
    ats.forEach((at, i) => ctx.within(ctx.group(at[0], at[1], at[2], -Math.PI / 2), () => part.build(ctx, p, i)));
  }
  ctx.box(0.62, 0.06, p.length, 'cabinet', 0, 0.16 + 2.29, 0);
  if (!ctx.low) ctx.plate([`DC SYSTEM ${p.voltage} V`], 0.8, 0.1, -0.335, 2.32, 0, -Math.PI / 2, { bg: '#1d2329', fg: '#fff', center: true, border: false });
}

function partsOf(p) {
  const at = (i) => [0, 0.16, zOf(p, i)];
  const modA = Math.ceil((p.loadA + p.batteryAh * 0.1) / (p.chargerModules - 1));
  const backup = (p.batteryAh * 0.8) / p.loadA;
  const floatA = 0.002 * p.batteryAh;
  const boostV = p.cells * 2.35;
  const endV = p.cells * 1.8;
  const chargeA = p.batteryAh * 0.1;
  const fuseA = stdAmps(Math.max(p.loadA + chargeA, p.loadA * 1.5) * 1.25);
  const modKW = (modA * boostV) / 1000;
  const scA = Math.round(p.batteryAh * 20 / 100) * 100;
  const rows = Math.min(p.chargerModules, 8);
  const names = ['Charger controller', ...Array.from({ length: rows - 1 }, (_, k) => (k === rows - 2 ? 'Spare module (N+1)' : 'Rectifier module (hot-swap)'))];
  const ac = (station) => acOn(station);
  return [
    {
      id: 'chargers', name: 'Chargers (rectifier modules)', group: 'conversion', path: 1,
      description: `${p.chargerModules} high-frequency rectifier modules (N+1: one spare) turn the 480 V AC auxiliary supply into ${p.voltage} V DC. They feed the DC loads and keep the battery on float charge.`,
      at: at(0), rot: -90, size: [0.78, 2.26, 0.6], explode: [-1.2, 0, 0],
      build: (ctx) => {
        electronicsCabinet(ctx, 0.78, 2.26, 0.6, { rows, screen: true, moduleMat: 'module', screenName: 'Charger monitoring unit', names, fiber: false });
        if (!ctx.low) {
          // AC input breaker and DC output breaker at the bottom, with a shunt
          ctx.box(0.08, 0.1, 0.06, 'porcelainWhite', -0.22, 0.2, 0.24);
          ctx.box(0.08, 0.1, 0.06, 'porcelainWhite', 0.22, 0.2, 0.24);
          ctx.box(0.1, 0.02, 0.03, 'copper', 0.08, 0.14, 0.25);
        }
        ctx.mark('AC input breaker (480 V)', -0.22, 0.24, 0.27);
        ctx.mark('DC output breaker', 0.22, 0.24, 0.27);
        ctx.mark('Current shunt', 0.08, 0.14, 0.27);
      },
      live: (s, q, inst, station) => (ac(station)
        ? [['AC input', '480 V from the auxiliary supply'], ['Output', fmt(busV(p, station), 1) + ' V (float, 2.25 V per cell)'], ['Output current', fmt(p.loadA + floatA, 1) + ' A'], ['Load on each module', fmt(((p.loadA + floatA) / (p.chargerModules - 1) / modA) * 100, 0) + ' %'], ['Modules', `${p.chargerModules} × ${modA} A, one spare`], ['Mode', 'float (boost after a discharge)']]
        : [['AC input', 'LOST'], ['Output', '0 A (stopped)'], ['Modules', `${p.chargerModules} × ${modA} A`], ['When AC returns', `boost charge at ${fmt(boostV, 0)} V, max ${fmt(chargeA, 0)} A`]]),
      specs: () => [
        ['Input', '3-phase 480 V AC, 60 Hz, power factor > 0.99'],
        ['Output', `${p.voltage} V DC, ${p.chargerModules} × ${modA} A (N+1)`],
        ['Module power', fmt(modKW, 1) + ' kW each, hot-swap'],
        ['Float / boost voltage', `${fmt(busV(p), 0)} V / ${fmt(boostV, 0)} V`],
        ['Ripple', '< 0.5 % (battery disconnected)'],
        ['Efficiency', '> 94 %'],
      ],
    },
    {
      id: 'battery', name: 'Station battery', group: 'storage', path: 2,
      description: `${p.cells} valve-regulated lead-acid cells of 2 V in series, ${p.batteryAh} Ah, in two cabinets. Normally on float charge and doing nothing; when the AC supply fails it carries all DC loads for about ${fmt(backup, 1)} hours without a gap.`,
      at: [at(1), at(2)], rot: -90, labels: ['Battery cabinet 1', 'Battery cabinet 2'], size: [0.78, 2.26, 0.6], explode: [[-1.2, 0, 0], [-1.2, 0, 0]],
      build: (ctx) => batteryCabinet(ctx, 0.78, 2.26, 0.6, 5),
      live: (s, q, inst, station, i) => (ac(station)
        ? [['Cells (this cabinet)', String(p.cells / 2) + ' × 2 V'], ['Cabinet voltage', fmt((p.cells / 2) * 2.25, 1) + ' V'], ['State', 'float charge, full'], ['Float current', fmt(floatA, 2) + ' A'], ['Backup time', fmt(backup, 1) + ' h at ' + p.loadA + ' A'], ['Cell temperature (model)', '25 °C']]
        : [['Cells (this cabinet)', String(p.cells / 2) + ' × 2 V'], ['Cabinet voltage', fmt((p.cells / 2) * 2.05, 1) + ' V'], ['State', 'DISCHARGING ' + fmt(p.loadA, 1) + ' A'], ['Cell voltage', '2.05 V (end of discharge 1.80 V)'], ['Time left', fmt(backup, 1) + ' h']]),
      specs: () => [
        ['Type', 'VRLA (valve-regulated lead-acid), AGM'],
        ['Capacity', `${p.batteryAh} Ah (C10), ${fmt((p.batteryAh * p.voltage) / 1000, 1)} kWh`],
        ['Cells', `${p.cells} × 2 V in series, ${p.cells / 2} per cabinet`],
        ['Float / end voltage', `2.25 V / 1.80 V per cell (${fmt(busV(p), 0)} V / ${fmt(endV, 0)} V)`],
        ['Short-circuit current', 'about ' + fmt(scA / 1000, 1) + ' kA'],
        ['Design life', '12 years at 25 °C'],
      ],
    },
    {
      id: 'dc-feeders', name: 'DC feeder panel', group: 'switching', path: 3,
      description: 'Miniature circuit breakers for every DC circuit: protection relays, breaker trip and close coils, the EMS and SCADA, communication and emergency lighting. Trip circuits come from two separate feeders, so one blown circuit cannot stop a breaker from tripping.',
      at: at(3), rot: -90, size: [0.78, 2.26, 0.6], explode: [-1.2, 0, 0],
      build: (ctx) => {
        relayPanel(ctx, 0.78, 2.26, 0.6, { devices: 5, screen: 0, names: ['Bus monitor (V, A, ground fault)', 'Trip circuit feeders A and B', 'Close coil and motor feeders', 'EMS, SCADA and telecom feeders', 'Emergency lighting feeder'] });
        if (!ctx.low) {
          ctx.box(0.6, 0.03, 0.04, 'red', 0, 2.08, 0.32);
          ctx.box(0.6, 0.03, 0.04, 'dark', 0, 2.02, 0.32);
        }
        ctx.mark('DC busbars (+ red, − black)', 0, 2.05, 0.35);
      },
      live: (s, q, inst, station) => [['Bus voltage', fmt(busV(p, station), 1) + ' V'], ['Load current', fmt(p.loadA, 1) + ' A'], ['Circuits', 'relays, trip and close coils, EMS / SCADA, lighting'], ['Feeder breakers', 'all closed'], ['Trip supply A / B', 'healthy / healthy'], ['Voltage band', `${fmt(p.voltage * 0.8, 0)} … ${fmt(p.voltage * 1.1, 0)} V allowed`]],
      specs: () => [
        ['Busbar', `${p.voltage} V DC, ${fuseA} A`],
        ['Outgoing circuits', '24 MCBs, 2 … 32 A, DC rated, curve C'],
        ['Battery fuse', `${fuseA} A NH gG, with a fuse monitor`],
        ['Breaking capacity', '10 kA DC at ' + p.voltage + ' V'],
        ['Trip circuits', 'two independent feeders per breaker'],
      ],
    },
    {
      id: 'insulation-monitor', name: 'Insulation monitor', group: 'measurement',
      description: 'The DC system is not grounded. This device measures the insulation of the + and − poles to ground all the time; a first ground fault only gives an alarm, so it can be found before a second one causes a false trip.',
      at: [-0.37, 0.16 + 1.55, zOf(p, 3) - 0.2], rot: -90, size: [0.22, 0.16, 0.06], explode: [-0.9, 0.4, 0],
      build: (ctx) => {
        ctx.rbox(0.22, 0.16, 0.05, 'dark', 0, 0.08, 0, { r: 0.006 });
        ctx.box(0.12, 0.05, 0.01, 'screenGreen', 0, 0.105, 0.03);
        if (!ctx.low) {
          ctx.row(3, 0.012, 0.012, 0.008, 'led', -0.06, 0.05, 0.028, [0.02, 0, 0]);
          ctx.box(0.012, 0.012, 0.008, 'ledAmber', 0.02, 0.05, 0.028);
          ctx.row(3, 0.018, 0.012, 0.008, 'black', 0.05, 0.035, 0.028, [0.022, 0, 0]);
          ctx.row(6, 0.014, 0.02, 0.02, 'terminal', -0.07, 0.165, 0, [0.028, 0, 0]);
          ctx.row(6, 0.014, 0.02, 0.02, 'terminalBlue', -0.07, -0.005, 0, [0.028, 0, 0]);
        }
        ctx.mark('Insulation resistance display', 0, 0.105, 0.035);
        ctx.mark('Alarm LEDs (pre-warning, alarm)', -0.04, 0.05, 0.035);
        ctx.mark('Connections to +, − and ground', -0.035, 0.17, 0.01);
      },
      live: (s, q, inst, station) => [['R(+) to ground', '> 999 kΩ'], ['R(−) to ground', '> 999 kΩ'], ['Pre-warning below', '100 kΩ'], ['Alarm below', '25 kΩ'], ['Bus voltage', fmt(busV(p, station), 1) + ' V'], ['State', 'healthy']],
      specs: () => [
        ['Method', 'low-frequency test signal between the poles and ground'],
        ['Range', '1 kΩ … 10 MΩ'],
        ['Settings', 'pre-warning 100 kΩ, alarm 25 kΩ'],
        ['Fault location', 'clip-on sensors on each feeder find the faulty circuit'],
        ['System voltage', `${p.voltage} V DC, IT (ungrounded)`],
      ],
    },
  ];
}

export { CAB as DC_CABINETS };
