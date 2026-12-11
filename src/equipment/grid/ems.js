import { defineEquipment } from '../../core/registry.js';
import { fmt } from '../../core/units.js';
import { getStrategy } from '../../sim/strategies.js';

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
