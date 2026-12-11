import { defineEquipment } from '../../core/registry.js';
import { fmt, fmtVoltage } from '../../core/units.js';
import { lattice } from '../parts.js';

/**
 * Grid connection point (POI): where the station meets the utility grid.
 * Medium voltage: a terminal pole with cable terminations and a line span to a
 * lattice tower. High voltage: a substation gantry with insulator strings.
 * This is the root of the electrical network in the simulation.
 */
export default defineEquipment({
  type: 'grid',
  name: 'Grid connection (POI)',
  category: 'grid',
  role: 'grid',
  description: 'The point of interconnection with the utility grid. The revenue meter and the grid operator measure the station power here.',
  params: {
    voltage: { default: 35000, min: 400, max: 765000, unit: 'V', label: 'Grid voltage' },
    frequency: { default: 50, options: [50, 60], unit: 'Hz', label: 'Frequency' },
    scMVA: { default: 500, min: 10, max: 100000, unit: 'MVA', label: 'Short-circuit power' },
    style: { default: 'auto', options: ['auto', 'pole', 'gantry'], label: 'Style' },
    span: { default: 19, min: 0, max: 80, unit: 'm', label: 'Line span to the next tower (0 = no tower)' },
  },
  derive: (p) => {
    const st = p.style === 'auto' ? (p.voltage > 52000 ? 'gantry' : 'pole') : p.style;
    const kv = p.voltage / 1000;
    return { st, h: st === 'pole' ? 8 : Math.max(9, 6 + kv * 0.035), phase: st === 'pole' ? 1.4 : Math.max(2, 1 + kv * 0.012) };
  },
  size: (p) => [p.span + (p.st === 'pole' ? 4 : 6), p.h + 5, p.st === 'pole' ? 7 : 4 * p.phase + 4],
  center: (p) => [p.span / 2, (p.h + 5) / 2, 0],
  ports: (p) => (p.st === 'pole'
    ? [{ id: 'line', kind: 'ac', label: 'Line terminal', voltage: p.voltage, position: [-0.35, p.h - 0.9, 0], normal: [0, -1, 0] }]
    : [{ id: 'line', kind: 'ac', label: 'Gantry (line entry)', voltage: p.voltage, position: [-0.6, p.h - 0.6, 0], normal: [-1, 0, 0] }]),
  electrical: (p) => ({ voltage: p.voltage, frequency: p.frequency, scMVA: p.scMVA }),
  statusLamp: (p) => [-0.35, 1.6, 0.3],
  labelHeight: (p) => p.h + 1.2,
  summary: (s) => `${fmt(s.P, 2)} MW`,
  live: (s, p, inst, station) => [
    ['Active power (+ export)', fmt(s.P, 3) + ' MW'],
    ['Reactive power', fmt(s.Q, 3) + ' Mvar'],
    ['Line current', fmt(s.I, 1) + ' A'],
    ['Frequency', station ? fmt(station.sim.f, 3) + ' Hz' : '—'],
    ['Power factor', s.P || s.Q ? fmt(Math.abs(s.P) / Math.max(1e-9, Math.hypot(s.P, s.Q)), 3) : '—'],
  ],
  rated: (p) => [['Voltage', fmtVoltage(p.voltage) + ', ' + p.frequency + ' Hz'], ['Short-circuit power', fmt(p.scMVA, 0) + ' MVA']],
  build: {
    high(ctx, p) { draw(ctx, p); },
    medium(ctx, p) { draw(ctx, p); },
    low(ctx, p) { draw(ctx, p); },
  },
});

function draw(ctx, p) {
  const ph = p.phase;
  const zs = [-ph, 0, ph];
  if (p.st === 'pole') {
    ctx.cyl(0.22, 0.32, p.h, 'pole', 0, p.h / 2, 0, { seg: 16 });
    ctx.rbox(0.2, 0.2, 3.4, 'steel', 0, p.h - 0.4, 0, { r: 0.02 });
    for (const z of zs) {
      ctx.bushing(0.55, 0.03, 0.09, 6, 'insulatorGrey', 0, p.h - 0.3, z);
      if (!ctx.low) {
        // cable termination and riser bracket
        ctx.bushing(0.32, 0.025, 0.06, 3, 'polymer', -0.35, p.h - 1.25, z * 0.25);
        ctx.pipe([[-0.35, p.h - 0.92, z * 0.25], [-0.2, p.h - 0.55, z * 0.6], [0, p.h + 0.25, z]], 0.02, 'wire');
      }
    }
    if (!ctx.low) {
      ctx.box(0.12, 0.6, 0.2, 'steel', -0.3, p.h - 1.3, 0);
      ctx.rbox(0.3, 0.45, 0.2, 'cabinet', -0.32, 1.6, 0, { r: 0.02 });
      ctx.plate(['POI  METER'], 0.26, 0.07, -0.475, 1.75, 0, -Math.PI / 2, { bg: '#1d2329', fg: '#fff', center: true, border: false });
    }
  } else {
    // gantry: two lattice columns and a lattice beam
    const W = 2 * ph + 2;
    for (const z of [-W / 2, W / 2]) lattice(ctx, 0, z, p.h, 0.45, 0.3, { k: 1.2 });
    ctx.box(0.6, 0.6, W + 0.6, 'galvanized', 0, p.h, 0);
    if (!ctx.low) for (let k = 0; k <= 8; k++) ctx.bar([0, p.h - 0.3, -W / 2 + (k * W) / 8], [0, p.h + 0.3, -W / 2 + ((k + 1) * W) / 8], 0.04, 'galvanized', { square: true });
    for (const z of zs) {
      const n = Math.max(4, Math.round(p.voltage / 15000));
      ctx.bushing(n * 0.15, 0.03, 0.12, n, 'insulatorGrey', 0, p.h - n * 0.15 - 0.3, z);
    }
    if (!ctx.low) ctx.rbox(0.5, 0.6, 0.35, 'cabinet', -0.8, 1.2, -W / 2, { r: 0.02 });
  }
  if (p.span > 0) {
    const tx = p.span;
    const th = p.h + 5;
    const arm = ph * 2 + 1;
    lattice(ctx, tx, 0, th, p.st === 'pole' ? 1.6 : 2.2, 0.4);
    for (const y of [th * 0.72, th * 0.88]) ctx.box(0.12, 0.12, arm * 2, 'galvanized', tx, y, 0);
    for (const z of zs) {
      const zt = z * 2;
      const ytop = th * 0.88 - 0.1;
      ctx.bushing(0.6, 0.03, 0.09, 6, 'insulatorGrey', tx, ytop - 0.6, zt);
      const a = [p.st === 'pole' ? 0 : 0, p.st === 'pole' ? p.h + 0.25 : p.h - 0.3, z];
      const b = [tx, ytop - 0.55, zt];
      const pts = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 0.9 * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]);
      }
      if (ctx.low) ctx.bar(a, b, 0.03, 'wire');
      else ctx.pipe(pts, 0.03, 'wire');
    }
  }
}
