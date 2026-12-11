import { defineEquipment } from '../../core/registry.js';
import { fmt, fmtVoltage } from '../../core/units.js';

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
    incomers: { default: 1, options: [1, 2], label: 'Grid line panels' },
    voltage: { default: 35000, min: 3000, max: 52000, unit: 'V', label: 'Rated voltage' },
    busbarCurrent: { default: 1250, min: 400, max: 4000, unit: 'A', label: 'Busbar rated current' },
    feederCurrent: { default: 630, min: 100, max: 2500, unit: 'A', label: 'Feeder rated current' },
  },
  derive: (p) => {
    const panels = [];
    for (let i = 1; i <= p.feeders; i++) panels.push({ id: 'f' + i, name: 'F' + i, kind: 'feeder' });
    if (p.aux) panels.push({ id: 'aux', name: 'AUX', kind: 'feeder' });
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
    optional: x.id === 'aux',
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
      rows.push([`Panel ${x.name}`, (closed ? 'closed' : 'OPEN') + (f ? ` · ${fmt(Math.abs(f.I), 1)} A` : '')]);
    }
    return rows;
  },
  rated: (p) => [
    ['Rated voltage', fmtVoltage(p.voltage) + ' (equipment 40.5 kV class)'],
    ['Busbar', p.busbarCurrent + ' A'],
    ['Panels', p.panels.map((x) => x.name).join(', ')],
  ],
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
