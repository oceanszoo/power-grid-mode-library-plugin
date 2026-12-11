import { defineEquipment } from '../../core/registry.js';
import { fmt, fmtVoltage, SQRT3 } from '../../core/units.js';
import { busbar3, vcbTruck, ctSet, relayUnit, vtSet } from '../subparts.js';

/**
 * Medium-voltage metal-clad switchgear lineup (for example 35 kV).
 * Panels stand in a row along Z, the doors face -X. Every power panel has a
 * circuit breaker: its port can be opened in the simulation.
 * Ports: f1 … fN (storage feeders), aux (auxiliary transformer), line (or
 * line1, line2 with two incomers). The PT panel has no port.
 */
export default defineEquipment({
  type: 'switchgear',
  name: 'MV switchgear',
  category: 'switching',
  role: 'bus',
  description: 'Collects the storage feeders on the MV busbar and connects the station to the grid line. Each panel has a vacuum circuit breaker, current transformers and protection relays.',
  params: {
    feeders: { default: 2, min: 1, max: 30, integer: true, label: 'Storage feeder panels' },
    aux: { default: true, options: [true, false], label: 'Auxiliary transformer panel' },
    pt: { default: true, options: [true, false], label: 'Voltage transformer (PT) panel' },
    gnd: { default: false, options: [true, false], label: 'Grounding transformer panel' },
    incomers: { default: 1, options: [1, 2], label: 'Grid line panels' },
    voltage: { default: 35000, min: 3000, max: 52000, unit: 'V', label: 'Rated voltage' },
    busbarCurrent: { default: 1250, min: 400, max: 4000, unit: 'A', label: 'Busbar rated current' },
    feederCurrent: { default: 630, min: 100, max: 2500, unit: 'A', label: 'Feeder rated current' },
  },
  derive: (p) => {
    const panels = [];
    for (let i = 1; i <= p.feeders; i++) panels.push({ id: 'f' + i, name: 'F' + i, kind: 'feeder' });
    if (p.aux) panels.push({ id: 'aux', name: 'AUX', kind: 'feeder' });
    if (p.gnd) panels.push({ id: 'gnd', name: 'GND', kind: 'feeder' });
    if (p.pt) panels.push({ id: 'pt', name: 'PT', kind: 'pt' });
    for (let i = 1; i <= p.incomers; i++) panels.push({ id: p.incomers > 1 ? 'line' + i : 'line', name: p.incomers > 1 ? 'LINE ' + i : 'LINE', kind: 'line' });
    const w = p.voltage > 24000 ? 1.4 : 0.9;
    return { panels, panelWidth: w, length: panels.length * w };
  },
  size: (p) => [3.2, 2.95, p.length + 0.4],
  ports: (p) => p.panels.filter((x) => x.kind !== 'pt').map((x) => ({
    id: x.id,
    kind: 'ac',
    label: x.kind === 'line' ? 'Grid line panel ' + x.name : 'Feeder panel ' + x.name,
    voltage: p.voltage,
    ratedCurrent: x.kind === 'line' ? p.busbarCurrent : p.feederCurrent,
    position: [0.2, 0.3, zOf(p, p.panels.indexOf(x))],
    normal: [0, -1, 0],
    optional: x.id === 'aux' || x.id === 'gnd',
  })),
  breakers: (p) => p.panels.filter((x) => x.kind !== 'pt').map((x) => x.id),
  view: [-1, 0.5, 0.75],
  statusLamp: (p) => [-1.25, 2.55, zOf(p, p.panels.length - 1) + 0.35],
  nameplate: (p) => ({ position: [-1.23, 2.9, 0], rotationY: -Math.PI / 2, size: [Math.min(1.2, p.length * 0.5), 0.14] }),
  summary: (s) => `${fmt(Math.abs(s.P), 2)} MW`,
  live: (s, p, inst, station) => {
    const rows = [['Busbar power (to grid)', fmt(s.P, 3) + ' MW'], ['Reactive power', fmt(s.Q, 3) + ' Mvar']];
    for (const x of p.panels) {
      if (x.kind === 'pt') continue;
      const f = s.ports?.[x.id];
      const closed = station ? station.sim.isBreakerClosed(inst.id, x.id) : true;
      const ef = station?.sim.earthFault;
      const trip = ef && ef.id === inst?.id && ef.port === x.id ? (ef.tripped ? ' · tripped (earth fault)' : ' · EARTH FAULT') : '';
      rows.push([`Panel ${x.name}`, (closed ? 'closed' : 'OPEN') + (f ? ` · ${fmt(Math.abs(f.I), 1)} A` : '') + trip]);
    }
    return rows;
  },
  rated: (p) => [
    ['Rated voltage', fmtVoltage(p.voltage) + ' (equipment 40.5 kV class)'],
    ['Busbar', p.busbarCurrent + ' A'],
    ['Panels', p.panels.map((x) => x.name).join(', ')],
  ],
  parts: (p) => partsOf(p),
  build: {
    high(ctx, p) { lineup(ctx, p, true); },
    medium(ctx, p) { lineup(ctx, p, false); },
    low(ctx, p) {
      ctx.pad(3.2, p.length + 0.4, 0.16);
      ctx.box(2.4, 2.6, p.length - 0.02, 'lowGrey', 0, 1.46, 0);
      ctx.box(0.02, 0.5, p.length - 0.1, 'lowDark', -1.21, 2.45, 0);
    },
  },
});

function zOf(p, i) {
  return -p.length / 2 + p.panelWidth * (i + 0.5);
}

function lineup(ctx, p, high) {
  const w = p.panelWidth;
  ctx.pad(3.2, p.length + 0.4, 0.16);
  p.panels.forEach((x, i) => {
    const z = zOf(p, i);
    ctx.rbox(2.4, 2.6, w - 0.02, 'cabinet', 0, 1.46, z, { r: 0.02 });
    for (const [y, h] of [[2.45, 0.55], [1.5, 1.2], [0.55, 0.6]]) ctx.rbox(0.03, h - 0.04, w - 0.1, 'cabinetDoor', -1.215, y, z, { r: 0.008 });
    // relay display, viewing window, mimic plate
    ctx.rbox(0.03, 0.26, w * 0.32, 'dark', -1.235, 2.45, z - w * 0.14, { r: 0.008 });
    ctx.box(0.01, 0.2, w * 0.27, x.kind === 'pt' ? 'screen' : 'screenGreen', -1.252, 2.45, z - w * 0.14);
    ctx.box(0.01, 0.22, w * 0.21, 'glass', -1.235, 1.6, z + w * 0.18);
    ctx.plate([x.name], w * 0.22, 0.1, -1.235, 2.82, z, -Math.PI / 2, { bg: '#1d2329', fg: '#fff', center: true, border: false });
    if (high) {
      ctx.plate([x.kind === 'pt' ? 'VT  ' + fmtVoltage(p.voltage) : 'VCB  ' + (x.kind === 'line' ? p.busbarCurrent : p.feederCurrent) + ' A'], w * 0.3, 0.07, -1.235, 1.3, z - w * 0.18, -Math.PI / 2, { bg: '#e8e8e8', center: true, border: false });
      ctx.handle(-1.25, 1.5, z + w * 0.38, { ry: -Math.PI / 2 });
      ctx.handle(-1.25, 0.55, z + w * 0.38, { ry: -Math.PI / 2 });
      for (const [dz, m] of [[0.06, 'red'], [0.15, 'screenGreen']]) ctx.cyl(0.028, 0.028, 0.03, m, -1.25, 2.3, z + w * dz, { rz: Math.PI / 2, seg: 14 });
      // pressure relief flaps and busbar chamber on the roof
      ctx.rbox(1.2, 0.04, w * 0.4, 'cabinet', -0.3, 2.78, z, { r: 0.01 });
      ctx.rbox(0.5, 0.2, w - 0.06, 'cabinet', 0.7, 2.86, z, { r: 0.01 });
      ctx.sign(-1.236, 2.1, z + w * 0.3, -Math.PI / 2, 0.11);
    }
  });
  // end covers
  for (const s of [-1, 1]) ctx.box(2.42, 2.62, 0.03, 'cabinet', 0, 1.47, s * (p.length / 2 + 0.005));
}

/* ---------- sub-devices ---------- */

function partsOf(p) {
  const w = p.panelWidth;
  const power = p.panels.map((x, i) => ({ ...x, i })).filter((x) => x.kind !== 'pt');
  const ptPanel = p.panels.findIndex((x) => x.kind === 'pt');
  const rated = (x) => (x.kind === 'line' ? p.busbarCurrent : p.feederCurrent);
  const ctRatio = (x) => { const r = rated(x); return (r <= 630 ? Math.ceil(r / 100) * 100 : Math.ceil(r / 250) * 250); };
  const closed = (inst, station, x) => (station && inst ? station.sim.isBreakerClosed(inst.id, x.id) : true);
  const amps = (s, x) => Math.abs(s.ports?.[x.id]?.I || 0);
  const busAmps = (s) => (Math.hypot(s.P || 0, s.Q || 0) * 1e6) / (SQRT3 * p.voltage);
  const out = [
    {
      id: 'busbar', name: 'Main busbar', group: 'conductor', path: 2,
      description: 'Three copper bars that run through the top of every panel and join all feeders. All the station power passes through the busbar to the grid line panel.',
      at: [0.55, 2.25, 0], size: [0.6, 0.4, p.length - 0.1],
      explode: [0.9, 0.9, 0],
      build: (ctx) => busbar3(ctx, 0.6, 0.4, p.length - 0.1),
      live: (s) => [['Voltage', fmtVoltage(p.voltage)], ['Busbar current', fmt(busAmps(s), 1) + ' A of ' + p.busbarCurrent + ' A'], ['Power to grid', fmt(s.P || 0, 3) + ' MW']],
    },
    {
      id: 'vcb', name: 'Vacuum circuit breaker', group: 'switching', path: 1,
      description: 'The breaker on its withdrawable truck. Contacts open inside vacuum bottles, so the arc dies at the first current zero. It switches load current and clears short circuits when the relay trips it. The truck rolls out for maintenance.',
      at: power.map((x) => [-0.55, 0.92, zOf(p, x.i)]), rot: -90, labels: power.map((x) => 'Breaker ' + x.name), breaker: power.map((x) => x.id),
      size: [w * 0.62, 1.0, 0.8],
      explode: power.map(() => [-1.6, 0, 0]),
      build: (ctx) => vcbTruck(ctx, w * 0.62, 1.0, 0.8),
      live: (s, q, inst, station, i) => {
        const x = power[i];
        const c = closed(inst, station, x);
        return [['State', c ? 'closed' : 'OPEN'], ['Current', fmt(c ? amps(s, x) : 0, 1) + ' A'], ['Rated current', rated(x) + ' A'], ['Breaking capacity', '31.5 kA']];
      },
    },
    {
      id: 'ct', name: 'Current transformers', group: 'measurement',
      description: 'Ring-shaped transformers around each phase conductor in the cable compartment. They turn the primary current into a small 1 A signal for the relay and the meters.',
      at: power.map((x) => [0.55, 0.3, zOf(p, x.i)]), rot: -90, labels: power.map((x) => 'CTs ' + x.name),
      size: [w * 0.5, 0.7, 0.3],
      explode: power.map(() => [0.9, -0.1, 0]),
      build: (ctx) => ctSet(ctx, w * 0.5, 0.7, 0.3),
      live: (s, q, inst, station, i) => {
        const x = power[i];
        const r = ctRatio(x);
        const I = closed(inst, station, x) ? amps(s, x) : 0;
        return [['Ratio', r + ' / 1 A'], ['Primary current', fmt(I, 1) + ' A'], ['Secondary current', fmt(I / r, 3) + ' A']];
      },
    },
    {
      id: 'relay', name: 'Protection relay', group: 'protection',
      description: 'Numerical relay in the low-voltage compartment of each panel. It reads the CTs (and VTs), and trips the breaker on overcurrent (50/51), earth fault (50N/51N) or other faults within tens of milliseconds.',
      at: p.panels.map((x, i) => [-1.0, 2.32, zOf(p, i) - w * 0.14]), rot: -90, labels: p.panels.map((x) => 'Relay ' + x.name),
      size: [Math.min(0.32, w * 0.32), 0.26, 0.18],
      explode: p.panels.map(() => [-1.0, 0.5, 0]),
      build: (ctx) => relayUnit(ctx, Math.min(0.32, w * 0.32), 0.26, 0.18),
      live: (s, q, inst, station, i) => {
        const x = p.panels[i];
        if (x.kind === 'pt') return [['Function', 'Bus voltage, under / over voltage (27/59)'], ['Bus voltage', s.energized === false ? '0 kV' : fmtVoltage(p.voltage)]];
        const c = closed(inst, station, x);
        const ef = station?.sim.earthFault;
        const mine = ef && inst && ef.id === inst.id && ef.port === x.id;
        const status = mine ? (ef.tripped ? 'TRIPPED by earth fault (51N)' : `EARTH FAULT: I0 = ${fmt(ef.current, 0)} A, trip in ${fmt(Math.max(0, ef.tripAfter - ef.t), 1)} s`) : c ? 'healthy, breaker closed' : 'breaker OPEN';
        const fn = x.id === 'gnd' ? '50/51, neutral overcurrent (51N, backup)' : x.kind === 'line' ? '50/51, 50N/51N, 87L (line)' : '50/51, 50N/51N';
        return [['Functions', fn], ['Overcurrent pick-up', fmt(rated(x) * 1.2, 0) + ' A'], ['Earth-fault pick-up (51N)', '40 A'], ['Status', status]];
      },
    },
  ];
  if (ptPanel >= 0) {
    out.push({
      id: 'vt', name: 'Voltage transformers', group: 'measurement',
      description: 'Three voltage transformers with HV fuses in the PT panel. They step the busbar voltage down to 100 V for the relays, the meters and the EMS.',
      at: [-0.35, 0.92, zOf(p, ptPanel)], rot: -90, labels: ['VTs PT'], size: [w * 0.6, 0.65, 0.3],
      explode: [-1.4, 0, 0],
      build: (ctx) => vtSet(ctx, w * 0.6, 0.65, 0.3),
      live: (s) => [['Ratio', fmt(p.voltage / 1000, 0) + '/√3 / 0.1/√3 kV'], ['Bus voltage', s.energized === false ? '0 kV' : fmtVoltage(p.voltage)], ['Secondary', s.energized === false ? '0 V' : '100 V']],
    });
  }
  return out;
}
