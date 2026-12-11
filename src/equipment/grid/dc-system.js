import { defineEquipment } from '../../core/registry.js';
import { fmt } from '../../core/units.js';
import { relayPanel, batteryCabinet, electronicsCabinet } from '../subparts.js';

/**
 * Station DC power system (110 or 220 V): chargers, a battery and DC feeder
 * panels. It supplies the protection relays, the breaker trip and close coils
 * and the control systems, and keeps them working when the AC supply is lost.
 * A row of cabinets along z, doors facing -x. No power ports.
 */
export default defineEquipment({
  type: 'dc-system',
  name: 'Station DC power system',
  category: 'auxiliary',
  role: 'passive',
  open: true,
  description: 'Chargers, a station battery and DC feeder panels. Relays, breaker coils and control systems run on this DC supply, so the station can still trip a breaker and report alarms when the AC auxiliary supply is lost.',
  params: {
    voltage: { default: 220, options: [110, 220], unit: 'V', label: 'DC voltage' },
    batteryAh: { default: 200, min: 50, max: 1000, unit: 'Ah', label: 'Battery capacity' },
    loadA: { default: 15, min: 1, max: 200, unit: 'A', label: 'Continuous DC load' },
    chargerModules: { default: 4, min: 2, max: 12, integer: true, label: 'Charger modules (N+1)' },
  },
  derive: (p) => ({ cells: p.voltage === 110 ? 52 : 104, length: 4 * 0.8 }),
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
  return [
    {
      id: 'chargers', name: 'Chargers (rectifier modules)', group: 'conversion', path: 1,
      description: `${p.chargerModules} high-frequency rectifier modules (N+1: one spare) turn the 400 V AC auxiliary supply into ${p.voltage} V DC. They feed the DC loads and keep the battery on float charge.`,
      at: at(0), rot: -90, size: [0.78, 2.26, 0.6], explode: [-1.2, 0, 0],
      build: (ctx) => electronicsCabinet(ctx, 0.78, 2.26, 0.6, { rows: p.chargerModules, screen: true, moduleMat: 'module' }),
      live: (s, q, inst, station) => (acOn(station)
        ? [['AC input', '400 V from the auxiliary supply'], ['Output', fmt(busV(p, station), 1) + ' V (float, 2.25 V per cell)'], ['Output current', fmt(p.loadA + 0.002 * p.batteryAh, 1) + ' A'], ['Modules', `${p.chargerModules} × ${modA} A, one spare`]]
        : [['AC input', 'LOST'], ['Output', '0 A (stopped)'], ['Modules', `${p.chargerModules} × ${modA} A`]]),
    },
    {
      id: 'battery', name: 'Station battery', group: 'storage', path: 2,
      description: `${p.cells} valve-regulated lead-acid cells of 2 V in series, ${p.batteryAh} Ah, in two cabinets. Normally on float charge and doing nothing; when the AC supply fails it carries all DC loads for about ${fmt(backup, 1)} hours without a gap.`,
      at: [at(1), at(2)], rot: -90, labels: ['Battery cabinet 1', 'Battery cabinet 2'], size: [0.78, 2.26, 0.6], explode: [[-1.2, 0, 0], [-1.2, 0, 0]],
      build: (ctx) => batteryCabinet(ctx, 0.78, 2.26, 0.6, 5),
      live: (s, q, inst, station, i) => (acOn(station)
        ? [['Cells (this cabinet)', String(p.cells / 2) + ' × 2 V'], ['State', 'float charge, full'], ['Float current', fmt(0.002 * p.batteryAh, 2) + ' A'], ['Backup time', fmt(backup, 1) + ' h at ' + p.loadA + ' A']]
        : [['Cells (this cabinet)', String(p.cells / 2) + ' × 2 V'], ['State', 'DISCHARGING ' + fmt(p.loadA, 1) + ' A'], ['Cell voltage', '2.05 V'], ['Time left', fmt(backup, 1) + ' h']]),
    },
    {
      id: 'dc-feeders', name: 'DC feeder panel', group: 'switching', path: 3,
      description: 'Miniature circuit breakers for every DC circuit: protection relays, breaker trip and close coils, the EMS and SCADA, communication and emergency lighting. Trip circuits come from two separate feeders, so one blown circuit cannot stop a breaker from tripping.',
      at: at(3), rot: -90, size: [0.78, 2.26, 0.6], explode: [-1.2, 0, 0],
      build: (ctx) => relayPanel(ctx, 0.78, 2.26, 0.6, { devices: 5, screen: 0 }),
      live: (s, q, inst, station) => [['Bus voltage', fmt(busV(p, station), 1) + ' V'], ['Load current', fmt(p.loadA, 1) + ' A'], ['Circuits', 'relays, trip and close coils, EMS / SCADA, lighting'], ['Feeder breakers', 'all closed']],
    },
    {
      id: 'insulation-monitor', name: 'Insulation monitor', group: 'measurement',
      description: 'The DC system is not earthed. This device measures the insulation of the + and − poles to earth all the time; a first earth fault only gives an alarm, so it can be found before a second one causes a false trip.',
      at: [-0.37, 0.16 + 1.55, zOf(p, 3) - 0.2], rot: -90, size: [0.22, 0.16, 0.06], explode: [-0.9, 0.4, 0],
      build: (ctx) => {
        ctx.box(0.22, 0.16, 0.05, 'dark', 0, 0.08, 0);
        ctx.box(0.12, 0.05, 0.01, 'screenGreen', 0, 0.1, 0.03);
      },
      live: () => [['R(+) to earth', '> 999 kΩ'], ['R(−) to earth', '> 999 kΩ'], ['Alarm below', '25 kΩ'], ['State', 'healthy']],
    },
  ];
}

export { CAB as DC_CABINETS };
