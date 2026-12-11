import { defineEquipment } from '../../core/registry.js';
import { fmt } from '../../core/units.js';
import { getStrategy } from '../../sim/strategies.js';
import { electronicsCabinet, networkBox, upsCabinet, gpsAntenna } from '../subparts.js';

/**
 * EMS and SCADA cabinets: the brain of the station. It reads the BMS (state
 * of charge, limits) and sends P and Q set-points to every PCS.
 * Data links from the EMS to all PCS and batteries are added automatically
 * unless the layout sets "control": { "autoLink": false }.
 */
export default defineEquipment({
  type: 'ems',
  name: 'EMS / SCADA',
  category: 'control',
  role: 'controller',
  description: 'The energy management system receives targets from the grid operator, reads every BMS (SOC, limits) and sends P and Q set-points to every PCS. SCADA shows all values and alarms to the operators.',
  params: {
    cabinets: { default: 2, min: 1, max: 6, integer: true, label: 'Cabinets' },
    mast: { default: true, options: [true, false], label: 'Communication mast' },
  },
  size: (p) => [1.4, p.mast ? 6.7 : 2.4, 0.8 * p.cabinets + 0.6],
  center: (p) => [0, p.mast ? 3.3 : 1.2, 0],
  ports: (p) => [{ id: 'net', kind: 'data', label: 'Station network', maxLinks: Infinity, position: [-0.45, 0.35, -0.4 * p.cabinets + 0.2], normal: [-1, 0, 0] }],
  view: [-1, 0.5, 0.7],
  statusLamp: (p) => [-0.42, 2.25, 0.4 * p.cabinets - 0.15],
  nameplate: () => ({ position: [-0.42, 2.48, 0], rotationY: -Math.PI / 2, size: [0.6, 0.12] }),
  summary: (s, p, inst, station) => (station ? getStrategy(station.sim.control.strategy).name.toLowerCase() : ''),
  live: (s, p, inst, station) => {
    if (!station) return [];
    const sim = station.sim;
    const sum = sim.summary;
    return [
      ['Strategy', getStrategy(sim.control.strategy).name],
      ['Target at grid connection', fmt(sim.Ptarget, 2) + ' MW'],
      ['Measured at grid connection', fmt(sum.P, 2) + ' MW'],
      ['Average SOC', fmt(sum.soc * 100, 1) + ' %'],
      ['Controlled PCS', String(sim.converters.filter((c) => c.state.controlled).length)],
    ];
  },
  parts: (p) => partsOf(p),
  build: {
    high(ctx, p) { draw(ctx, p, true); },
    medium(ctx, p) { draw(ctx, p, false); },
    low(ctx, p) {
      ctx.pad(1.2, 0.8 * p.cabinets + 0.4, 0.16);
      ctx.box(0.8, 2.2, 0.8 * p.cabinets, 'lowDark', 0, 1.26, 0);
      if (p.mast) ctx.cyl(0.05, 0.06, 4, 'steel', 0, 4.36, 0.4 * p.cabinets + 0.1, { seg: 6 });
    },
  },
});

function draw(ctx, p, high) {
  const n = p.cabinets;
  ctx.pad(1.2, 0.8 * n + 0.4, 0.16);
  for (let i = 0; i < n; i++) {
    const z = -0.4 * n + 0.4 + i * 0.8;
    ctx.rbox(0.8, 2.2, 0.76, 'dark', 0, 1.26, z, { r: 0.02 });
    ctx.box(0.02, 0.45, 0.55, 'screenGreen', -0.41, 1.75, z);
    if (high) {
      ctx.box(0.015, 0.7, 0.6, 'vent', -0.405, 0.75, z, { uv: [1, 4] });
      ctx.handle(-0.41, 1.25, z + 0.3, { ry: -Math.PI / 2 });
    }
  }
  ctx.plate(['EMS / SCADA'], 0.6, 0.12, -0.415, 2.2, 0, -Math.PI / 2, { bg: '#1d2329', fg: '#fff', center: true, border: false });
  if (p.mast) {
    const z = 0.4 * n + 0.1;
    ctx.cyl(0.04, 0.06, 4, 'steel', 0, 4.36, z, { seg: 10 });
    // parabolic dish facing +x, on a short arm
    ctx.box(0.3, 0.06, 0.06, 'steel', 0.15, 6.0, z);
    const dish = ctx.lathe([[0.001, 0], [0.12, 0.01], [0.24, 0.04], [0.34, 0.09], [0.36, 0.11], [0.001, 0.02]], 'frame', 0.32, 6.0, z, { seg: 24 });
    dish.rotation.z = -Math.PI / 2;
    if (high) {
      ctx.cyl(0.015, 0.015, 1.2, 'steel', 0, 6.9, z, { seg: 6 });
      ctx.box(0.08, 0.3, 0.05, 'frame', 0.06, 5.6, z);
    }
  }
}

/* ---------- sub-devices ---------- */

function partsOf(p) {
  const n = p.cabinets;
  const zc = (i) => -0.4 * n + 0.4 + i * 0.8;
  const W = 0.66;
  const out = [
    {
      id: 'ems-controller', name: 'EMS controller', group: 'control',
      description: 'The computer that runs the control strategy (peak shaving, frequency support, schedule …). Every cycle it reads SOC and limits from each BMS and sends P and Q set-points to each PCS.',
      at: [0, 0.98, zc(0)], rot: -90, size: [W, 1.05, 0.6],
      explode: [-1.0, 0.4, 0],
      build: (ctx) => electronicsCabinet(ctx, W, 1.05, 0.6, { rows: 3, screen: true, screenName: 'Operator screen', names: ['Redundant power supplies', 'EMS controller (main)', 'EMS controller (hot standby)'] }),
      live: (s, q, inst, station) => {
        if (!station) return [];
        const sim = station.sim;
        return [
          ['Strategy', getStrategy(sim.control.strategy).name],
          ['Target at grid connection', fmt(sim.Ptarget, 2) + ' MW'],
          ['Measured at grid connection', fmt(sim.summary.P, 2) + ' MW'],
          ['Error', fmt(sim.Ptarget - sim.summary.P, 3) + ' MW'],
          ['Average SOC', fmt(sim.summary.soc * 100, 1) + ' %'],
          ['PCS units controlled', String(sim.converters.length)],
          ['Control cycle (model)', '200 ms'],
        ];
      },
      specs: () => [
        ['Hardware', 'industrial controller, 1 + 1 redundant'],
        ['Control cycle', '200 ms (fast frequency response: 20 ms)'],
        ['Strategies', 'peak shaving, time shift, frequency support, schedule, AGC'],
        ['Interfaces', 'IEC 61850 / Modbus TCP to PCS and BMS, IEC 104 to dispatch'],
      ],
    },
    {
      id: 'ups', name: 'UPS', group: 'control',
      description: 'Uninterruptible power supply with its own batteries. It keeps the EMS, the network and the protection running for hours if the auxiliary supply fails, so the station can always be controlled.',
      at: [0, 0.2, zc(0)], rot: -90, size: [W, 0.7, 0.6],
      explode: [-1.0, -0.1, 0],
      build: (ctx) => upsCabinet(ctx, W, 0.7, 0.6),
      live: (s) => [
        ['Input', s.energized === false ? 'no supply, on battery' : 'auxiliary supply OK'],
        ['Load (model)', '3.2 kW'],
        ['Battery charge', s.energized === false ? 'discharging' : '100 %'],
        ['Backup time (model)', '2 h'],
      ],
      specs: () => [
        ['Rating', '10 kVA / 9 kW'],
        ['Topology', 'online double conversion (no break on a supply failure)'],
        ['Battery', '32 × 12 V, 24 Ah VRLA blocks (9.2 kWh)'],
        ['Backup time', 'about 2 h at 3 kW'],
      ],
    },
  ];
  if (n >= 2) {
    out.push({
      id: 'scada', name: 'SCADA server and HMI', group: 'control',
      description: 'Collects every measured value, state and alarm in the station, stores the history and shows it to the operators on the HMI screens. It also talks to the grid operator’s dispatch centre.',
      at: [0, 0.2, zc(1)], rot: -90, size: [W, 1.8, 0.6],
      explode: [-1.0, 0, 0.3],
      build: (ctx) => electronicsCabinet(ctx, W, 1.8, 0.6, { rows: 7, names: ['Power distribution', 'Storage array (history)', 'SCADA server A', 'SCADA server B (standby)', 'Front-end processor', 'KVM switch', 'Patch panel'] }),
      live: (s, q, inst, station) => {
        if (!station) return [];
        const sum = station.sim.summary;
        return [['Equipment monitored', String(station.model.equipment.size)], ['Data points (model)', String(station.model.equipment.size * 40)], ['Average SOC', fmt(sum.soc * 100, 1) + ' %'], ['Active alarms', station.sim.earthFault ? '1 (earth fault)' : '0']];
      },
      specs: () => [
        ['Servers', '2, hot standby'],
        ['History', '1 s values kept for 2 years'],
        ['Operator stations', '2 HMI screens in the control room'],
        ['Time stamps', 'from the GPS clock, 1 ms resolution'],
      ],
    });
  }
  if (n >= 3) {
    const extra = [];
    for (let i = 2; i < n; i++) extra.push(i);
    out.push({
      id: 'rtu', name: 'Telecontrol and metering', group: 'communication',
      description: 'Remote terminal units, energy meters and protocol gateways (IEC 61850, IEC 104, Modbus) for the grid operator and the plant owner.',
      at: extra.map((i) => [0, 0.2, zc(i)]), rot: -90, labels: extra.map((i) => 'Cabinet ' + (i + 1)), size: [W, 1.8, 0.6],
      explode: extra.map(() => [-1.0, 0, 0.6]),
      build: (ctx) => electronicsCabinet(ctx, W, 1.8, 0.6, { rows: 6, moduleMat: 'dark', names: ['Power supply', 'Remote terminal unit (RTU)', 'Protocol gateway (IEC 104)', 'Energy meters', 'Dispatch data network router', 'Encryption device'] }),
      live: (s, q, inst, station) => [['Protocols', 'IEC 61850, IEC 104, Modbus TCP'], ['Link to dispatch', station ? 'connected' : '—'], ['Messages per second (model)', station ? '420' : '0']],
      specs: () => [
        ['Protocols', 'IEC 61850, IEC 60870-5-104, Modbus TCP'],
        ['Channels', '2 independent links to dispatch (main + backup)'],
        ['Security', 'encryption device, one-way zone separation'],
      ],
    });
  }
  out.push({
    id: 'network', name: 'Station network switch', group: 'communication',
    description: 'Ethernet switches and firewall: the data links to every PCS, BMS and relay meet here (often on fibre in a ring, so one broken cable does not stop control).',
    at: [0, 2.06, zc(n - 1)], rot: -90, size: [0.6, 0.09, 0.4],
    explode: [-1.0, 0.8, 0],
    build: (ctx) => networkBox(ctx, 0.6, 0.09, 0.4),
    live: (s, q, inst, station) => {
      if (!station) return [];
      const sim = station.sim;
      const dev = sim.converters.length + (sim.storages ? sim.storages.length : 0);
      return [['Devices on the network', String(dev)], ['Traffic (model)', fmt(dev * 0.35, 1) + ' Mbit/s'], ['Ring', 'closed, redundant'], ['Link state', 'all links up']];
    },
    specs: () => [
      ['Ports', '24 × copper (RJ45), 4 × fibre (SFP)'],
      ['Topology', 'redundant ring (RSTP / PRP)'],
      ['Standard', 'IEC 61850-3 substation grade'],
      ['Firewall', 'separates the station from the dispatch network'],
    ],
  });
  out.push({
    id: 'gps', name: 'GPS time clock', group: 'communication',
    description: 'Satellite time receiver. Every device in the station uses this clock, so events and alarms from different devices can be put in the right order.',
    at: [0.2, 2.37, zc(n - 1) - 0.15], size: [0.12, 0.4, 0.12],
    explode: [0, 1.0, 0],
    build: (ctx) => gpsAntenna(ctx, 0.3),
    live: () => [['Time sync', 'locked (model)'], ['Satellites in view (model)', '11'], ['Accuracy', 'better than 1 µs']],
    specs: () => [
      ['Receiver', 'GPS + BeiDou, dual system'],
      ['Outputs', 'IRIG-B, PTP (IEEE 1588), NTP'],
      ['Holdover', 'keeps time within 10 µs for 1 h without satellites'],
    ],
  });
  return out;
}
