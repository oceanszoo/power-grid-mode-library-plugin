import { defineEquipment } from '../../core/registry.js';
import { fmt, fmtVoltage, SQRT3, umOf, bilOf, vtRatio } from '../../core/units.js';
import { gisModule, gisJoint, gisCover, cylAB, densityMonitor, gisDrive, sf6AirBushing, drawParts } from '../subparts.js';

/**
 * Gas-insulated switchgear (GIS): the high-voltage switchyard in grounded
 * metal tubes filled with SF6. Bays stand side by side along x (transformer
 * bays at -x, then the bus coupler and the voltage transformer bays, the line
 * bays at +x); the busbars run along x at the back (-z), the operating aisle
 * and the local control cubicles are at the front (+z). Up to 170 kV the three
 * phases share one enclosure; above, every phase has its own tube.
 * Outlets: SF6-to-air bushings outside the GIS hall (outlet "bushing") or
 * cable sealing ends (outlet "cable"). Ports: tx (tx1, tx2) and line (line1,
 * line2), each with its bay's circuit breaker. It usually stands inside a
 * "building" (GIS hall); designStation adds both.
 */
export default defineEquipment({
  type: 'gis',
  name: 'Gas-insulated switchgear (GIS)',
  category: 'switching',
  role: 'bus',
  description: 'The high-voltage switchyard packed into grounded metal tubes filled with SF6 gas: busbar, circuit breakers, three-position disconnector and grounding switches, current and voltage transformers and surge arresters sit in sealed gas compartments, in about a tenth of the space of an outdoor bay. It stands indoors in a GIS hall; SF6-to-air bushings or cables connect it to the main transformer and the grid line.',
  params: {
    voltage: { default: 138000, min: 60000, max: 550000, unit: 'V', label: 'Rated voltage' },
    busbars: { default: 'single', options: ['single', 'double'], label: 'Busbars (double adds a bus coupler bay)' },
    transformerBays: { default: 1, options: [1, 2], label: 'Transformer bays' },
    lineBays: { default: 1, options: [1, 2], label: 'Line bays' },
    ratedCurrent: { default: 2000, options: [1250, 2000, 3150, 4000], unit: 'A', label: 'Rated current' },
    breakingKA: { default: 40, options: [31.5, 40, 50, 63], unit: 'kA', label: 'Breaking current' },
    ctPrimary: { default: 600, min: 50, max: 5000, unit: 'A', label: 'CT primary current' },
    outlet: { default: 'bushing', options: ['bushing', 'cable'], label: 'Connection to the transformer and the line' },
  },
  derive: (p) => geometry(p),
  size: (p) => p.box.size,
  center: (p) => p.box.center,
  ports: (p) => p.bays.filter((b) => b.port).map((b) => ({
    id: b.port,
    kind: 'ac',
    label: (b.kind === 'tx' ? 'Transformer bay ' : 'Line bay ') + b.name,
    voltage: p.voltage,
    ratedCurrent: p.ratedCurrent,
    position: b.portAt,
    normal: p.outlet === 'cable' ? [0, -1, 0] : [b.side, 0, 0],
    optional: !['tx', 'tx1', 'line', 'line1'].includes(b.port),
  })),
  breakers: (p) => p.bays.filter((b) => b.port).map((b) => b.port),
  view: [0.45, 0.55, 1],
  statusLamp: (p) => [p.bays[p.bays.length - 1].x, 2.25, p.zl - 0.27],
  labelHeight: (p) => p.box.size[1] + 0.8,
  summary: (s, p) => `${fmt(busAmps(s, p), 0)} A`,
  live: (s, p, inst, station) => [
    ...p.bays.filter((b) => b.port).map((b) => [`Bay ${b.name}`, `${state(inst, station, b.port)} · ${fmt(bayAmps(s, p, b.port), 1)} A`]),
    ['Active power P', fmt(s.P || 0, 3) + ' MW'],
    ['Reactive power Q', fmt(s.Q || 0, 3) + ' Mvar'],
    ['Busbar voltage', s.energized === false ? '0 kV' : fmtVoltage(p.voltage)],
    ['SF6 (breakers)', '0.60 MPa at 20 °C, healthy'],
  ],
  rated: (p) => [
    ['Voltage', fmtVoltage(p.voltage) + ` (max. ${fmt(umOf(p.voltage) / 1000, 1)} kV)`],
    ['Breakers', `${p.ratedCurrent} A, ${p.breakingKA} kA, SF6`],
    ['Bays', p.bays.map((b) => b.name).join(', ')],
    ['Busbar', (p.busbars === 'double' ? 'double busbar' : 'single busbar') + (p.single ? ', one tube per phase' : ', three phases in one tube')],
  ],
  parts: (p) => partsOf(p, true),
  build: {
    high(ctx, p) { drawParts(ctx, p, partsOf(p, false)); },
    medium(ctx, p) { drawParts(ctx, p, partsOf(p, false)); },
    low(ctx, p) { drawParts(ctx, p, partsOf(p, false)); },
  },
});

/* ---------- geometry ---------- */

function geometry(p) {
  const kv = p.voltage / 1000;
  const single = kv > 170;
  const nPh = single ? 3 : 1;
  const bw = single ? 1.0 + kv * 0.009 : Math.max(1.25, 0.55 + kv * 0.0085);
  const dp = single ? bw / 3 : 0;
  const dxs = single ? [-dp, 0, dp] : [0];
  const rb = single ? 0.1 + kv * 0.0006 : 0.16 + kv * 0.0013; // busbar tube
  const rc = single ? Math.min(dp * 0.42, 0.16 + kv * 0.0007) : 0.22 + kv * 0.0019; // breaker tank
  const rd = single ? Math.min(dp * 0.36, 0.08 + kv * 0.0005) : 0.13 + kv * 0.0011; // switch modules, ducts
  const rv = single ? Math.min(dp * 0.4, 0.1 + kv * 0.0005) : 0.17 + kv * 0.0009; // VT
  const ra = single ? Math.min(dp * 0.36, 0.09 + kv * 0.0004) : 0.15 + kv * 0.0007; // arrester
  const hc = 1.2 + kv * 0.0085;
  const hv = 0.9 + kv * 0.0045;
  const ha = 1.0 + kv * 0.006;
  const y0 = 0.9 + kv * 0.001; // bottom of the breaker tank (the mechanism is below)
  const yLo = y0 + 0.25 + rd; // lower outlet: CT, feeder switch
  const yT = y0 + hc;
  const yUp = yT - rd - 0.12; // upper outlet: towards the busbars
  const yBus = yUp + rd + 0.35 + rb;
  const Lm = 0.45 + kv * 0.002;
  const Lct = 0.3 + kv * 0.0012;
  const nBus = p.busbars === 'double' ? 2 : 1;
  const sb = 2 * rb + 0.25;
  const sysStep = single ? 3 * sb + 0.1 : 2 * rb + 0.35;
  const zb1 = -(rc + 0.3 + rd);
  const zBus = [0, 1].map((k) => [0, 1, 2].map((j) => zb1 - k * sysStep - (single ? j * sb : 0)));
  const zf = rc + Lct + Lm + rd;
  const bays = [];
  for (let i = 1; i <= p.transformerBays; i++) bays.push({ kind: 'tx', port: p.transformerBays > 1 ? 'tx' + i : 'tx', name: p.transformerBays > 1 ? 'TX' + i : 'TX', idx: i - 1 });
  if (nBus === 2) bays.push({ kind: 'coupler', name: 'BC' });
  for (let k = 0; k < nBus; k++) bays.push({ kind: 'pt', bus: k, name: nBus > 1 ? 'PT' + (k + 1) : 'PT' });
  for (let i = 1; i <= p.lineBays; i++) bays.push({ kind: 'line', port: p.lineBays > 1 ? 'line' + i : 'line', name: p.lineBays > 1 ? 'LINE' + i : 'LINE', idx: i - 1 });
  const W = bays.length * bw;
  bays.forEach((b, i) => {
    b.i = i;
    b.x = -W / 2 + bw * (i + 0.5);
  });
  // front devices of a bay: voltage transformer (line bays), surge arrester (line and transformer bays)
  let zFront = zf + rd;
  for (const b of bays) {
    if (b.kind !== 'tx' && b.kind !== 'line') continue;
    b.front = [];
    let z = zf + rd + 0.25;
    if (b.kind === 'line') { b.front.push({ kind: 'vt', z: z + rv, r: rv }); z += 2 * rv + 0.2; }
    b.front.push({ kind: 'arrester', z: z + ra, r: ra });
    z += 2 * ra;
    zFront = Math.max(zFront, z);
  }
  const zl = zFront + 1.2 + 0.25; // local control cubicles across the aisle
  const zBack = zBus[nBus - 1][nPh - 1] - rb - 0.3;
  // outlets: gas-insulated ducts to SF6/air bushings outside the hall, or cable sealing ends
  const rg = rd;
  const yG = Math.max(yT, yBus + rb) + 0.3 + rg;
  const dG = 2 * rg + 0.25;
  const ph = Math.max(1.5, 0.5 + kv * 0.0155);
  const hb = 1.2 + kv * 0.012;
  const rbu = 0.1 + kv * 0.0004;
  const outX = 2.2 + kv * 0.012;
  const setPitch = single ? 2 * ph + 1.6 : 2.0 + kv * 0.01;
  let yRunMax = yG;
  for (const b of bays) {
    if (!b.port) continue;
    const side = b.kind === 'tx' ? -1 : 1;
    const nSame = b.kind === 'tx' ? p.transformerBays : p.lineBays;
    const rank = b.kind === 'tx' ? b.idx : nSame - 1 - b.idx; // 0 = next to the end of the GIS
    b.side = side;
    b.rank = rank;
    b.xb = side * (W / 2 + outX + (nSame - 1 - rank) * setPitch); // the lowest duct reaches the farthest set
    b.runs = dxs.map((dx, j) => {
      const pr = side < 0 ? j : nPh - 1 - j; // the phase nearest the end runs lowest
      const y = yG + (rank * nPh + pr) * dG;
      yRunMax = Math.max(yRunMax, y);
      return { dx, j, pr, y };
    });
  }
  const yBase = yRunMax + 0.55;
  const top = p.outlet === 'cable' ? Math.max(yBus + rb, yT + 0.1) : yBase + hb + 0.3;
  for (const b of bays) {
    if (!b.port) continue;
    if (p.outlet === 'cable') b.portAt = [b.x, 0.3, zf];
    else {
      // bushings: one set per bay, along z (three-phase enclosure) or along x (one tube per phase)
      b.bushings = single ? b.runs.map((r) => ({ x: b.xb + b.side * (nPh - 1 - r.pr) * ph, z: zf, run: r })) : [-1, 0, 1].map((k) => ({ x: b.xb, z: zf + k * ph }));
      const mid = single ? b.bushings[1] : b.bushings[1];
      b.portAt = [mid.x, yBase + hb + 0.3, mid.z];
    }
  }
  let x0 = -W / 2 - 0.4;
  let x1 = W / 2 + 0.4;
  let z0 = zBack;
  let z1 = zl + 0.3;
  for (const b of bays) for (const u of b.bushings || []) {
    x0 = Math.min(x0, u.x - 0.6);
    x1 = Math.max(x1, u.x + 0.6);
    z0 = Math.min(z0, u.z - 0.6);
    z1 = Math.max(z1, u.z + 0.6);
  }
  const box = { size: [x1 - x0, top, z1 - z0], center: [(x0 + x1) / 2, top / 2, (z0 + z1) / 2] };
  // the GIS hall around the bays (the bushings stay outside): x0, x1, z0, z1, height
  const hallTop = (p.outlet === 'cable' ? top : yRunMax + rg) + 2.8;
  const hall = [-W / 2 - 1.6, W / 2 + 1.6, zBack - 0.8, zl + 0.3 + 0.9, Math.ceil(hallTop * 2) / 2];
  return { kv, single, nPh, bw, dp, dxs, rb, rc, rd, rv, ra, rg, hc, hv, ha, y0, yLo, yT, yUp, yBus, Lm, Lct, nBus, zBus, zf, zl, zBack, yG, dG, ph, hb, rbu, yBase, W, bays, box, hall };
}

/* ---------- live values ---------- */

const bayAmps = (s, p, port) => Math.abs(s.ports?.[port]?.I || 0);
const busAmps = (s, p) => (Math.hypot(s.P || 0, s.Q || 0) * 1e6) / (SQRT3 * p.voltage);
const closedAt = (inst, station, port) => !station || !inst || !port || station.sim.isBreakerClosed(inst.id, port);
const state = (inst, station, port) => (closedAt(inst, station, port) ? 'closed' : 'OPEN');

/* ---------- sub-devices ---------- */

function partsOf(p, see) {
  const o = { see, phases: p.single ? 1 : 3 };
  const um = umOf(p.voltage);
  const umk = fmt(um / 1000, 1);
  const bil = bilOf(um);
  const ue = fmtVoltage(p.voltage / SQRT3);
  const kvs = (s) => (s.energized === false ? '0 kV' : fmtVoltage(p.voltage));
  const power = p.bays.filter((b) => b.port);
  const breakerBays = p.bays.filter((b) => b.port || b.kind === 'coupler');
  const at = (list) => list.map((b) => [b.x, 0, 0]);
  const fill = (s, b) => Math.min(1.3, (b.port ? bayAmps(s, p, b.port) : 0) / p.ratedCurrent);
  const sf6 = (breaker) => (breaker ? '0.60 MPa abs. at 20 °C (alarm 0.55, lock-out 0.50)' : '0.45 MPa abs. at 20 °C (alarm 0.40)');
  const poles = (fn) => p.dxs.forEach((dx, j) => fn(dx, j));
  const enclosure = p.single ? 'one tube per phase' : 'three phases in one tube';
  const dsCopies = [];
  for (const b of p.bays) {
    if (b.kind === 'pt') dsCopies.push({ b, k: b.bus });
    else for (let k = 0; k < p.nBus; k++) dsCopies.push({ b, k });
  }
  const frontOf = (kind) => power.filter((b) => b.front.some((f) => f.kind === kind)).map((b) => ({ b, f: b.front.find((f) => f.kind === kind) }));
  const vts = [...p.bays.filter((b) => b.kind === 'pt').map((b) => ({ b, bus: b.bus })), ...frontOf('vt')];
  const arresters = frontOf('arrester');
  const swSpecs = (fes) => [
    ['Rated voltage', 'max. ' + umk + ' kV, BIL ' + bil + ' kV'],
    ['Rated current', p.ratedCurrent + ' A'],
    ['Short-time current', p.breakingKA + ' kA for 3 s'],
    ['Type', 'three-position switch: closed / open / grounded'],
    ...(fes ? [['Fast grounding switch', 'make-proof, closes onto ' + p.breakingKA + ' kA peak-rated']] : []),
    ['Drive', 'motor 125 V DC, interlocked with the breaker'],
  ];
  return [
    {
      id: 'busbar', name: p.nBus > 1 ? 'Busbars' : 'Busbar', group: 'conductor', path: 6,
      description: `The main busbar runs along all bays at the back of the GIS (${enclosure}). Aluminum conductors sit on cast-resin cone spacers in the middle of a grounded aluminum tube filled with SF6, so the live parts cannot be touched and dirt or rain never reach them. Gas-tight barrier insulators split the busbar into one gas compartment per bay.` + (p.nBus > 1 ? ' With two busbars every bay can be switched to either one, and the bus coupler joins them.' : ''),
      at: Array.from({ length: p.nBus }, () => [0, 0, 0]), labels: p.nBus > 1 ? ['Busbar 1', 'Busbar 2'] : ['Busbar'],
      size: [p.W, 2 * p.rb, 2 * p.rb], view: [0.3, 0.6, -1],
      explode: Array.from({ length: p.nBus }, (_, k) => [0, 1.3 + 0.5 * k, -0.6 - 0.5 * k]),
      build: (ctx, q, k) => {
        poles((dx, j) => {
          const z = p.zBus[k][j];
          const xs = p.bays.map((b) => b.x - p.bw / 2).concat([p.W / 2]);
          xs[0] += 0.05;
          xs[xs.length - 1] -= 0.05;
          for (let i = 1; i < xs.length; i++) gisModule(ctx, [xs[i - 1], p.yBus, z], [xs[i], p.yBus, z], p.rb, { ...o, barrier: [i > 1, false], spacers: [true, i === xs.length - 1] });
          gisCover(ctx, [xs[0], p.yBus, z], [-1, 0, 0], p.rb, o);
          gisCover(ctx, [xs[xs.length - 1], p.yBus, z], [1, 0, 0], p.rb, o);
          // end supports
          for (const x of [xs[0] + 0.25, xs[xs.length - 1] - 0.25]) ctx.box(0.12, p.yBus - p.rb, 0.12, 'galvanized', x, (p.yBus - p.rb) / 2, z);
        });
        const z = p.zBus[k][0];
        const xm = p.bays.length > 1 ? p.bays[0].x + p.bw / 2 : 0;
        ctx.mark(p.single ? 'Busbar tube (one phase)' : 'Busbar enclosure (grounded aluminum)', p.bays[0].x, p.yBus + p.rb, z);
        ctx.mark(see ? (p.single ? 'Conductor on cone spacers' : 'Three conductors in one tube') : 'Flanged joint', p.bays[0].x, p.yBus, z + p.rb * 0.4);
        ctx.mark('Barrier insulator between bays', xm, p.yBus + p.rb * 1.05, z);
        ctx.mark('End cover', -p.W / 2 + 0.05, p.yBus, z);
      },
      live: (s) => [['Voltage', kvs(s)], ['Current (through the busbar)', fmt(busAmps(s, p), 1) + ' A'], ['Loading', fmt((busAmps(s, p) / p.ratedCurrent) * 100, 0) + ' % of ' + p.ratedCurrent + ' A'], ['SF6', sf6(false)], ['Enclosure temperature (model)', fmt(25 + 15 * (busAmps(s, p) / p.ratedCurrent) ** 2, 0) + ' °C']],
      specs: () => [
        ['Rated voltage', 'max. ' + umk + ' kV, BIL ' + bil + ' kV'],
        ['Rated current', p.ratedCurrent + ' A'],
        ['Short-time current', p.breakingKA + ' kA for 3 s'],
        ['Enclosure', enclosure + ', aluminum, grounded'],
        ['Insulation', 'SF6 at 0.45 MPa abs., cast-resin spacers'],
      ],
    },
    {
      id: 'bus-disconnector', name: 'Busbar disconnector and grounding switch', group: 'switching', path: 5,
      description: 'A three-position switch in its own gas compartment between the busbar and the bay: one moving contact is either closed onto the busbar, open (a safe isolating gap in SF6), or closed onto the grounded housing. One contact for both jobs means the disconnector and the grounding switch can never be closed at the same time. It moves only when the bay breaker is open.',
      at: dsCopies.map(({ b }) => [b.x, 0, 0]), labels: dsCopies.map(({ b, k }) => `${b.name} · busbar ${k + 1}`),
      size: [2 * p.rd, p.yBus - p.yUp, 2 * p.rd],
      explode: dsCopies.map(({ k }) => [0, 0.7, -0.4 - 0.3 * k]),
      view: [1, 0.35, -0.7],
      build: (ctx, q, i) => {
        const { b, k } = dsCopies[i];
        const low = b.kind === 'coupler' && k === 1; // the coupler reaches busbar 2 from its lower outlet
        const y = low ? p.yLo : p.yUp;
        poles((dx, j) => {
          const zStart = b.kind === 'pt' ? 0 : low ? -(p.rc + 0.04 + p.Lct) : k === 0 ? -p.rc - 0.04 : p.zBus[0][j];
          const zb = p.zBus[k][j];
          gisModule(ctx, [dx, y, zStart], [dx, y, zb], p.rd, { ...o, spacers: [b.kind === 'pt', false] });
          gisJoint(ctx, [dx, y, zb], p.rd, o);
          const top = p.yBus - p.rb * 0.92;
          gisModule(ctx, [dx, y + p.rd * 0.9, zb], [dx, top, zb], p.rd, { ...o, barrier: [true, true] });
          if (see && !ctx.low) {
            const ym = (y + top) / 2;
            cylAB(ctx, [dx, top - 0.06, zb], [dx, top - 0.16, zb], p.rd * 0.38, 'copper', { seg: 14 }); // fixed contact (busbar side)
            cylAB(ctx, [dx, y + p.rd, zb], [dx, ym + 0.05, zb], p.rd * 0.16, 'copper', { seg: 12 }); // moving contact pin
            cylAB(ctx, [dx + p.rd * 0.55, ym, zb], [dx + p.rd * 0.95, ym, zb], p.rd * 0.12, 'copper', { seg: 10 }); // ground contact on the housing
          }
          const drv = gisDrive(ctx, [dx + p.rd, (y + top) / 2, zb], [1, 0, 0], Math.min(0.22, p.rd * 1.1), 0.26);
          if (j === 0) {
            ctx.mark('Three-position switch (closed / open / grounded)', dx, (y + top) / 2, zb + p.rd);
            ctx.mark('Motor drive and position indicator', drv[0] + 0.1, drv[1], drv[2]);
            ctx.mark(see ? 'Moving contact (SF6 gap when open)' : 'Gas compartment of the switch', dx, y + p.rd + 0.1, zb - p.rd * 0.5);
            ctx.mark(b.kind === 'pt' ? 'Duct to the voltage transformer' : 'Duct from the breaker', dx, y + p.rd, (zStart + zb) / 2);
          }
        });
      },
      live: (s, q, inst, station, i) => {
        const { b, k } = dsCopies[i];
        const on = b.kind === 'pt' || k === 0;
        return [
          ['Disconnector', on ? 'closed' : 'open (bay on busbar 1)'],
          ['Grounding switch', 'open'],
          ['Interlock', b.port ? (closedAt(inst, station, b.port) ? 'locked: the bay breaker is closed' : 'free: the bay breaker is open') : 'free'],
          ['Current', on && b.port ? fmt(bayAmps(s, p, b.port), 1) + ' A' : '0 A'],
          ['SF6', sf6(false)],
        ];
      },
      specs: () => swSpecs(false),
    },
    {
      id: 'breaker', name: 'SF6 circuit breaker', group: 'switching', path: 4,
      breaker: breakerBays.map((b) => b.port || null),
      description: `The only device of the bay that can switch load and clear a short circuit (${p.breakingKA} kA). The interrupter stands in a vertical tank of SF6 at 0.6 MPa: when the contacts part, the arc heats gas in a closed volume and the pressure blows it through the PTFE nozzle, so the arc dies at the next current zero. The spring mechanism below opens it in about 30 ms after the protection trips.` + (p.single ? ' Above 170 kV every phase has its own tank and mechanism, so one pole can open alone for single-phase auto-reclosing.' : ''),
      at: at(breakerBays), labels: breakerBays.map((b) => (b.kind === 'coupler' ? 'Bus coupler' : 'Bay ' + b.name)),
      size: [p.single ? p.bw : 2 * p.rc, p.hc, 2 * p.rc + 0.3],
      explode: breakerBays.map(() => [0, 0.5, 0]),
      view: [0.4, 0.35, 1],
      build: (ctx, q, i) => {
        const b = breakerBays[i];
        poles((dx, j) => {
          const y0 = p.y0;
          const y1 = p.yT;
          cylAB(ctx, [dx, y0, 0], [dx, y1 - p.rc * 0.25, 0], p.rc, see ? 'gisGhost' : 'gisEnclosure', { seg: 32, open: see, shadow: !see });
          ctx.sphere(p.rc, see ? 'gisGhost' : 'gisEnclosure', dx, y1 - p.rc * 0.25, 0, { seg: 28, thetaLength: Math.PI / 2, shadow: !see });
          if (!ctx.low) for (const y of [y0, y0 + p.hc * 0.42]) cylAB(ctx, [dx, y, 0], [dx, y + 0.06, 0], p.rc * 1.1, see ? 'gisGhost' : 'gisFlange', { seg: 32, open: see });
          // nozzles: upper one to the busbar side (-z), lower one to the feeder (+z; back to busbar 2 in a coupler)
          const fwd = b.kind === 'coupler' ? -1 : 1;
          gisModule(ctx, [dx, p.yUp, -p.rc * 0.7], [dx, p.yUp, -p.rc - 0.04], p.rd, { ...o, spacers: false });
          gisModule(ctx, [dx, p.yLo, fwd * p.rc * 0.7], [dx, p.yLo, fwd * (p.rc + 0.04)], p.rd, { ...o, spacers: false });
          if (see && !ctx.low) {
            const yi = y0 + p.hc * 0.42;
            const hi = p.hc * 0.42;
            cylAB(ctx, [dx, y0 + 0.08, 0], [dx, yi, 0], p.rc * 0.22, 'resin', { seg: 16 }); // insulating operating rod housing
            cylAB(ctx, [dx, yi, 0], [dx, yi + hi * 0.45, 0], p.rc * 0.32, 'steel', { seg: 18 }); // heating volume
            cylAB(ctx, [dx, yi + hi * 0.45, 0], [dx, yi + hi * 0.62, 0], p.rc * 0.3, 'porcelainWhite', { r2: p.rc * 0.12, seg: 18 }); // PTFE nozzle
            cylAB(ctx, [dx, yi + hi * 0.66, 0], [dx, yi + hi * 0.9, 0], p.rc * 0.2, 'copper', { seg: 16 }); // fixed contact
            cylAB(ctx, [dx, yi + hi * 0.9, 0], [dx, p.yUp, 0], p.rc * 0.26, 'aluminium', { seg: 16 });
            cylAB(ctx, [dx, p.yUp, 0], [dx, p.yUp, -p.rc], p.rd * 0.24, 'aluminium', { seg: 12 });
            cylAB(ctx, [dx, p.yLo, 0], [dx, p.yLo, fwd * p.rc], p.rd * 0.24, 'aluminium', { seg: 12 });
          }
          if (!ctx.low) cylAB(ctx, [dx, y1 + p.rc * 0.7, 0], [dx, y1 + p.rc * 0.78, 0], p.rc * 0.3, see ? 'gisGhost' : 'gisFlange', { seg: 18 }); // rupture disc cover
          if (j === p.dxs.length - 1 || p.single === false) {
            ctx.mark(see ? 'Interrupter: arcing contacts in a PTFE nozzle' : 'Breaker tank (SF6 at 0.6 MPa)', dx, y0 + p.hc * 0.66, p.rc);
            ctx.mark(see ? 'Self-blast heating volume' : 'Tank flange', dx, y0 + p.hc * 0.52, -p.rc);
            ctx.mark(see ? 'Insulating operating rod (to the mechanism)' : 'Lower flange', dx, y0 + p.hc * 0.2, p.rc);
            ctx.mark('Outlet to the busbar side', dx, p.yUp, -p.rc - 0.05);
            ctx.mark(b.kind === 'coupler' ? 'Outlet to busbar 2' : 'Outlet to the feeder (CT side)', dx, p.yLo, fwd * (p.rc + 0.05));
            ctx.mark('Rupture disc (pressure relief)', dx, y1 + p.rc * 0.76, 0);
          }
        });
      },
      live: (s, q, inst, station, i) => {
        const b = breakerBays[i];
        if (!b.port) return [['State', 'closed (couples the busbars)'], ['Current (model)', fmt(busAmps(s, p) * 0.1, 1) + ' A'], ['SF6', sf6(true)], ['Opening time', '≈ 30 ms']];
        return [['State', state(inst, station, b.port)], ['Current', fmt(bayAmps(s, p, b.port), 1) + ' A'], ['Loading', fmt(fill(s, b) * 100, 0) + ' % of ' + p.ratedCurrent + ' A'], ['SF6', sf6(true)], ['Contact wear (model)', '2 % of life'], ['Opening time', '≈ 30 ms']];
      },
      specs: () => [
        ['Rated voltage', 'max. ' + umk + ' kV, BIL ' + bil + ' kV'],
        ['Rated current', p.ratedCurrent + ' A'],
        ['Breaking current', p.breakingKA + ' kA (short circuit)'],
        ['Interrupter', 'self-blast SF6, one break per pole' + (p.single ? ', one tank per phase' : ', three poles in one tank')],
        ['Operating sequence', 'O – 0.3 s – CO – 3 min – CO'],
        ['Break time', '≤ 3 cycles (50 ms at 60 Hz)'],
      ],
    },
    {
      id: 'mechanism', name: 'Breaker operating mechanism', group: 'control',
      description: 'The spring mechanism under the breaker tank stores the energy for a fast open – close – open sequence; a motor recharges the spring in about 15 s. Two separate trip coils open the breaker; the position indicator and the operations counter are on the front.' + (p.single ? ' Every pole has its own mechanism.' : ' One mechanism drives all three poles through the operating rod.'),
      at: at(breakerBays), labels: breakerBays.map((b) => (b.kind === 'coupler' ? 'Bus coupler' : 'Bay ' + b.name)),
      size: [p.single ? p.bw : 2 * p.rc, p.y0, 2 * p.rc],
      explode: breakerBays.map(() => [0, 0, 1.1]),
      build: (ctx, q, i) => {
        const w = Math.min(p.rc * 1.7, p.single ? p.dp * 0.85 : 2);
        const h = p.y0 - 0.12;
        const d = p.rc * 1.6;
        ctx.box(p.single ? p.bw - 0.2 : w + 0.2, 0.08, d + 0.3, 'galvanized', 0, 0.04, 0);
        poles((dx, j) => {
          ctx.rbox(w, h, d, 'cabinet', dx, 0.08 + h / 2, 0, { r: 0.02 });
          const fz = d / 2 + 0.005;
          if (!ctx.low) {
            ctx.box(w * 0.32, 0.07, 0.01, 'red', dx - w * 0.2, 0.08 + h * 0.78, fz);
            ctx.box(w * 0.32, 0.07, 0.01, 'screenGreen', dx + w * 0.2, 0.08 + h * 0.78, fz);
            ctx.box(w * 0.22, 0.05, 0.01, 'yellow', dx - w * 0.2, 0.08 + h * 0.6, fz);
            ctx.box(w * 0.2, 0.04, 0.01, 'dial', dx + w * 0.2, 0.08 + h * 0.6, fz);
            ctx.cyl(0.025, 0.025, 0.02, 'black', dx, 0.08 + h * 0.4, fz, { rx: Math.PI / 2, seg: 12 });
            ctx.handle(dx + w * 0.38, 0.08 + h * 0.5, fz);
            ctx.box(w * 0.6, h * 0.14, 0.006, 'vent', dx, 0.08 + h * 0.16, fz, { uv: [2, 1] });
            ctx.cyl(p.rc * 0.15, p.rc * 0.15, 0.12, 'steel', dx, p.y0 - 0.02, 0, { seg: 12 });
          }
          if (j === 0) {
            ctx.mark('Spring operating mechanism', dx, 0.08 + h * 0.5, fz);
            ctx.mark('Open / closed indicator', dx, 0.08 + h * 0.78, fz + 0.01);
            ctx.mark('Spring charged indicator', dx - w * 0.2, 0.08 + h * 0.6, fz + 0.01);
            ctx.mark('Operations counter', dx + w * 0.2, 0.08 + h * 0.6, fz + 0.01);
            ctx.mark('Drive shaft into the tank', dx, p.y0 - 0.02, p.rc * 0.15);
          }
        });
      },
      live: (s, q, inst, station, i) => {
        const b = breakerBays[i];
        return [['Spring', 'charged'], ['Position', b.port ? state(inst, station, b.port) : 'closed'], ['Control', 'remote (protection and SCADA)'], ['Trip circuits', '2 healthy (supervised)'], ['Operations counted (model)', '186']];
      },
      specs: () => [
        ['Type', 'spring mechanism, motor charged'],
        ['Spring charging time', '< 15 s'],
        ['Supply', '125 V DC motor and coils'],
        ['Coils', '1 closing, 2 trip coils (separate circuits)'],
        ['Mechanical life', '10 000 operations (class M2)'],
      ],
    },
    {
      id: 'ct', name: 'Current transformers', group: 'measurement',
      description: `Ring-core current transformers around the conductor next to the breaker: the conductor is the one-turn primary, each ring core has its own secondary winding. They give ${p.ctPrimary}/5 A copies of the bay current to the protection relays (C800 cores) and to the meter (metering class 0.3B-1.8 core). The cores sit outside the gas, so they never need SF6 work.`,
      at: at(breakerBays), labels: breakerBays.map((b) => (b.kind === 'coupler' ? 'Bus coupler' : 'Bay ' + b.name)),
      size: [2 * p.rd * 1.3, 2 * p.rd * 1.3, p.Lct],
      view: [1, 0.4, 0.45],
      explode: breakerBays.map((b) => [0, 0.5, b.kind === 'coupler' ? -0.8 : 0.9]),
      build: (ctx, q, i) => {
        const b = breakerBays[i];
        const fwd = b.kind === 'coupler' ? -1 : 1;
        const z0 = fwd * (p.rc + 0.04);
        const z1 = fwd * (p.rc + 0.04 + p.Lct);
        const r = p.rd * 1.28;
        poles((dx, j) => {
          gisModule(ctx, [dx, p.yLo, z0], [dx, p.yLo, z1], r, { ...o, phases: o.phases, conductor: p.single ? r * 0.18 : r * 0.08 });
          if (see && !ctx.low) {
            for (let k = 0; k < 3; k++) {
              const z = z0 + fwd * p.Lct * (0.25 + k * 0.25);
              cylAB(ctx, [dx, p.yLo, z - fwd * 0.04], [dx, p.yLo, z + fwd * 0.04], r * 0.88, k === 2 ? 'winding' : 'laminate', { seg: 24 });
            }
          }
          if (!ctx.low) ctx.box(0.16, 0.14, 0.12, 'dark', dx + r + 0.06, p.yLo, (z0 + z1) / 2);
          if (j === 0) {
            ctx.mark(see ? 'Ring cores (one per protection or metering circuit)' : 'CT housing', dx, p.yLo + r, (z0 + z1) / 2);
            ctx.mark('Secondary terminal box', dx + r + 0.12, p.yLo, (z0 + z1) / 2);
            ctx.mark(see ? 'Primary conductor (one turn)' : 'Flange to the breaker', dx, p.yLo, z0);
          }
        });
      },
      live: (s, q, inst, station, i) => {
        const b = breakerBays[i];
        const I = b.port ? bayAmps(s, p, b.port) : 0;
        return [['Primary current', fmt(I, 1) + ' A'], ['Ratio', `${p.ctPrimary}/5 A`], ['Secondary current', fmt((5 * I) / p.ctPrimary, 3) + ' A'], ['Loading', fmt((I / p.ctPrimary) * 100, 0) + ' % of the rated primary'], ['Cores', '3 × C800 (protection), 1 × 0.3B-1.8 (metering)']];
      },
      specs: () => [
        ['Ratio', `${p.ctPrimary}/5 A, ring cores outside the gas`],
        ['Protection cores', '3 × C800 (IEEE C57.13)'],
        ['Metering core', '0.3 B-0.5 (revenue meter)'],
        ['Short-time current', p.breakingKA + ' kA for 3 s'],
      ],
    },
    {
      id: 'feeder-disconnector', name: 'Feeder disconnector and grounding switches', group: 'switching', path: 2,
      description: 'A second three-position switch isolates the bay from the line or the transformer, and a make-proof fast grounding switch on the outgoing side can be closed even if the line is still live (for example by mistake): it survives the short circuit it makes. The line is grounded this way before anyone works on it.',
      at: at(power), labels: power.map((b) => 'Bay ' + b.name),
      size: [2 * p.rd, 2 * p.rd + 0.4, p.Lm + p.rd],
      explode: power.map(() => [0, 0.6, 1.5]),
      view: [1, 0.45, 0.35],
      build: (ctx, q, i) => {
        const z0 = p.rc + 0.04 + p.Lct;
        poles((dx, j) => {
          gisModule(ctx, [dx, p.yLo, z0], [dx, p.yLo, p.zf], p.rd, { ...o, barrier: [true, false] });
          gisJoint(ctx, [dx, p.yLo, p.zf], p.rd, o);
          // fast grounding switch on top of the outgoing junction
          const ye = p.yLo + p.rd * 0.9;
          cylAB(ctx, [dx, ye, p.zf], [dx, ye + 0.22, p.zf], p.rd * 0.45, see ? 'gisGhost' : 'gisEnclosure', { seg: 18, open: see });
          gisDrive(ctx, [dx, ye + 0.11, p.zf + p.rd * 0.45], [0, 0, 1], 0.16, 0.18);
          const drv = gisDrive(ctx, [dx + p.rd, p.yLo, (z0 + p.zf) / 2], [1, 0, 0], Math.min(0.22, p.rd * 1.1), 0.26);
          if (see && !ctx.low) {
            const zm = (z0 + p.zf) / 2;
            cylAB(ctx, [dx, p.yLo, zm + 0.06], [dx, p.yLo, zm + 0.18], p.rd * 0.38, 'copper', { seg: 14 });
            cylAB(ctx, [dx, p.yLo, z0 + 0.05], [dx, p.yLo, zm + 0.02], p.rd * 0.16, 'copper', { seg: 12 });
            cylAB(ctx, [dx, ye + 0.2, p.zf], [dx, p.yLo + 0.04, p.zf], p.rd * 0.12, 'copper', { seg: 10 });
          }
          // support leg under the outgoing junction
          ctx.box(0.1, p.yLo - p.rd, 0.1, 'galvanized', dx, (p.yLo - p.rd) / 2, p.zf);
          if (j === 0) {
            ctx.mark('Three-position switch (closed / open / grounded)', dx, p.yLo + p.rd, (z0 + p.zf) / 2);
            ctx.mark('Fast grounding switch (make-proof)', dx, ye + 0.22, p.zf);
            ctx.mark('Motor drive and position indicator', drv[0] + 0.1, drv[1], drv[2]);
            ctx.mark('Outgoing junction', dx, p.yLo - p.rd, p.zf + p.rd * 0.5);
          }
        });
      },
      live: (s, q, inst, station, i) => {
        const b = power[i];
        return [['Disconnector', 'closed'], ['Grounding switches', 'open'], ['Interlock', closedAt(inst, station, b.port) ? 'locked: the bay breaker is closed' : 'free: the bay breaker is open'], ['Current', fmt(bayAmps(s, p, b.port), 1) + ' A'], ['Outgoing side', b.kind === 'line' ? 'line live: grounding blocked' : 'transformer side']];
      },
      specs: () => swSpecs(true),
    },
    {
      id: 'vt', name: 'Voltage transformers', group: 'measurement',
      description: `Inductive voltage transformers in their own SF6 canisters, on the line side of every line bay and on ${p.nBus > 1 ? 'each busbar' : 'the busbar'}: they turn ${ue} into ${fmt(100 / SQRT3, 1)} V for the distance protection, the synchronising check before the breaker closes and the revenue meter. A disconnecting link lets the high-voltage test of the GIS skip the VT.`,
      at: vts.map(({ b }) => [b.x, 0, 0]), labels: vts.map(({ b }) => (b.kind === 'pt' ? 'Busbar ' + (b.bus + 1) : 'Line bay ' + b.name)),
      size: [2 * p.rv, p.hv, 2 * p.rv],
      explode: vts.map(({ b }) => (b.kind === 'pt' ? [0, -0.0, 1.4] : [0, 0, 2.2])),
      build: (ctx, q, i) => {
        const v = vts[i];
        poles((dx, j) => {
          let y0 = 0.3;
          let z = 0;
          if (v.b.kind === 'pt') {
            y0 = p.yUp - p.rd - 0.08 - p.hv;
            ctx.box(Math.min(0.5, p.rv * 1.6), y0, 0.12, 'galvanized', dx, y0 / 2, 0);
            gisModule(ctx, [dx, y0 + p.hv, 0], [dx, p.yUp, 0], p.rd * 0.8, { ...o, barrier: [true, false], spacers: [false, false] });
            gisJoint(ctx, [dx, p.yUp, 0], p.rd, o);
          } else {
            z = v.f.z;
            gisModule(ctx, [dx, p.yLo, p.zf + p.rd * 0.85], [dx, p.yLo, z - p.rv * 0.9], p.rd * 0.7, { ...o, barrier: [false, true] });
          }
          const y1 = y0 + p.hv;
          cylAB(ctx, [dx, y0, z], [dx, y1, z], p.rv, see ? 'gisGhost' : 'gisEnclosure', { seg: 28, open: see, shadow: !see });
          gisCover(ctx, [dx, y1, z], [0, 1, 0], p.rv, o);
          gisCover(ctx, [dx, y0, z], [0, -1, 0], p.rv, o);
          if (see && !ctx.low) {
            ctx.box(p.rv * 0.9, p.hv * 0.5, p.rv * 0.5, 'laminate', dx, y0 + p.hv * 0.35, z);
            cylAB(ctx, [dx, y0 + p.hv * 0.15, z], [dx, y0 + p.hv * 0.62, z], p.rv * 0.55, 'winding', { seg: 20 });
            cylAB(ctx, [dx, y0 + p.hv * 0.62, z], [dx, y1, z], p.rv * 0.1, 'aluminium', { seg: 10 });
          }
          if (!ctx.low) ctx.box(0.2, 0.18, 0.1, 'dark', dx, y0 + 0.2, z + p.rv + 0.05);
          if (j === 0) {
            ctx.mark(see ? 'Primary and secondary windings on the core' : 'VT canister (own gas compartment)', dx, y0 + p.hv * 0.45, z + p.rv);
            ctx.mark('Secondary terminal box', dx, y0 + 0.2, z + p.rv + 0.1);
            ctx.mark(v.b.kind === 'pt' ? 'Connection to the busbar duct' : 'Connection to the line side', dx, v.b.kind === 'pt' ? p.yUp - p.rd : p.yLo, v.b.kind === 'pt' ? 0 : z - p.rv);
          }
        });
      },
      live: (s, q, inst, station, i) => {
        const v = vts[i];
        const on = s.energized !== false;
        return [['Primary (phase to ground)', on ? ue : '0 kV'], ['Secondary', fmt(on ? 120 / SQRT3 : 0, 1) + ' V'], ['Frequency', station ? fmt(station.sim.f, 3) + ' Hz' : '—'], ['Used by', v.b.kind === 'pt' ? 'busbar protection, synchronising' : 'distance protection, meter'], ['Accuracy', '0.2 / 3P']];
      },
      specs: () => [
        ['Ratio', vtRatio(p.voltage)],
        ['Accuracy', '0.3 (metering), 1.2 (protection), IEEE C57.13'],
        ['Rated burden', '30 VA per winding'],
        ['Insulation', 'SF6, own gas compartment'],
      ],
    },
    {
      id: 'arrester', name: 'Surge arresters', group: 'protection',
      description: `Metal-oxide surge arresters in SF6 canisters at the outgoing side of the transformer and line bays. Lightning on the line or switching surges travel into the GIS; the arresters clip them to about ${fmt((p.voltage / 1000) * 2.3, 0)} kV, well below the ${bil} kV the gas insulation withstands. A surge counter outside records every operation.`,
      at: arresters.map(({ b }) => [b.x, 0, 0]), labels: arresters.map(({ b }) => 'Bay ' + b.name),
      size: [2 * p.ra, p.ha, 2 * p.ra],
      explode: arresters.map(() => [0, 0, 2.8]),
      build: (ctx, q, i) => {
        const { b, f } = arresters[i];
        const prev = b.front.indexOf(f) > 0 ? b.front[b.front.indexOf(f) - 1] : null;
        poles((dx, j) => {
          const za = prev ? prev.z + prev.r * 0.9 : p.zf + p.rd * 0.85;
          gisModule(ctx, [dx, p.yLo, za], [dx, p.yLo, f.z - p.ra * 0.9], p.rd * 0.6, { ...o, barrier: [false, true] });
          const y0 = 0.3;
          const y1 = y0 + p.ha;
          cylAB(ctx, [dx, y0, f.z], [dx, y1, f.z], p.ra, see ? 'gisGhost' : 'gisEnclosure', { seg: 28, open: see, shadow: !see });
          gisCover(ctx, [dx, y1, f.z], [0, 1, 0], p.ra, o);
          gisCover(ctx, [dx, y0, f.z], [0, -1, 0], p.ra, o);
          ctx.box(Math.min(0.4, p.ra * 1.6), y0, 0.1, 'galvanized', dx, y0 / 2, f.z);
          if (see && !ctx.low) {
            const n = 7;
            for (let k = 0; k < n; k++) cylAB(ctx, [dx, y0 + 0.12 + k * (p.ha * 0.7 / n), f.z], [dx, y0 + 0.12 + (k + 0.85) * (p.ha * 0.7 / n), f.z], p.ra * 0.32, 'dark', { seg: 16 });
            cylAB(ctx, [dx, y0 + 0.12 + p.ha * 0.7, f.z], [dx, p.yLo, f.z], p.ra * 0.1, 'aluminium', { seg: 10 });
          }
          if (!ctx.low) {
            ctx.box(0.12, 0.16, 0.06, 'dark', dx, y0 + 0.25, f.z + p.ra + 0.03);
            ctx.cyl(0.04, 0.04, 0.01, 'dial', dx, y0 + 0.28, f.z + p.ra + 0.065, { rx: Math.PI / 2, seg: 14 });
          }
          if (j === 0) {
            ctx.mark(see ? 'Metal-oxide varistor blocks' : 'Arrester canister (SF6)', dx, y0 + p.ha * 0.45, f.z + p.ra);
            ctx.mark('Surge counter and leakage meter', dx, y0 + 0.28, f.z + p.ra + 0.07);
            ctx.mark('Connection to the outgoing side', dx, p.yLo, (za + f.z) / 2);
          }
        });
      },
      live: (s) => [['Voltage across (phase to ground)', s.energized === false ? '0 kV' : ue], ['Leakage current (model)', '0.3 mA (resistive 0.06 mA)'], ['Operations counted', '0']],
      specs: () => [
        ['Rated voltage Ur', fmt((p.voltage / 1000) * 0.93, 0) + ' kV'],
        ['Continuous voltage Uc', fmt((p.voltage / 1000) * 0.73, 0) + ' kV'],
        ['Nominal discharge current', '10 kA (8/20 µs)'],
        ['Residual voltage at 10 kA (model)', fmt((p.voltage / 1000) * 2.3, 0) + ' kV, below the BIL ' + bil + ' kV'],
        ['Housing', 'metal-enclosed, SF6-insulated'],
      ],
    },
    p.outlet === 'cable' ? {
      id: 'outlet', name: 'Cable sealing ends', group: 'conductor', path: 1,
      description: 'The transformer and line cables enter the GIS from below through plug-in cable sealing ends: a cast-resin socket in the gas compartment takes the cable plug, so the cable can be pulled and tested without opening the gas. The cable screens are grounded to the enclosure.',
      at: at(power), labels: power.map((b) => 'Bay ' + b.name),
      size: [2 * p.rd, p.yLo, 2 * p.rd],
      explode: power.map(() => [0, -0.2, 1.4]),
      build: (ctx, q, i) => {
        poles((dx, j) => {
          const yb = 0.55;
          gisModule(ctx, [dx, p.yLo - p.rd * 0.9, p.zf], [dx, yb, p.zf], p.rd * 1.05, { ...o, barrier: [true, false] });
          gisCover(ctx, [dx, yb, p.zf], [0, -1, 0], p.rd * 1.05, o);
          const nc = p.single ? 1 : 3;
          for (let k = 0; k < nc; k++) {
            const ox = nc > 1 ? (k - 1) * p.rd * 0.55 : 0;
            cylAB(ctx, [dx + ox, yb - 0.06, p.zf], [dx + ox, -0.4, p.zf], 0.045 + p.kv * 0.0001, 'cableMV', { seg: 12 });
            if (see && !ctx.low) cylAB(ctx, [dx + ox, yb + 0.05, p.zf], [dx + ox, yb + (p.yLo - yb) * 0.6, p.zf], p.rd * (nc > 1 ? 0.22 : 0.45), 'resin', { r2: 0.04, seg: 16 });
          }
          if (!ctx.low) ctx.box(0.25, 0.03, 0.05, 'copper', dx, yb - 0.1, p.zf + p.rd * 0.9);
          if (j === 0) {
            ctx.mark(see ? 'Plug-in cable termination (cast-resin socket)' : 'Cable connection compartment', dx, (p.yLo + yb) / 2, p.zf + p.rd);
            ctx.mark('High-voltage cable (to the ' + 'transformer or line)', dx, 0.1, p.zf + 0.05);
            ctx.mark('Grounding of the cable screen', dx, yb - 0.1, p.zf + p.rd);
          }
        });
      },
      live: (s, q, inst, station, i) => [['Current', fmt(bayAmps(s, p, power[i].port), 1) + ' A'], ['Cable', power[i].kind === 'tx' ? 'to the main transformer' : 'to the grid line'], ['Partial discharge (model)', '< 5 pC'], ['Cable temperature (model)', fmt(30 + 30 * (bayAmps(s, p, power[i].port) / p.ratedCurrent) ** 2, 0) + ' °C']],
      specs: () => [
        ['Type', 'plug-in (dry) cable termination, IEC 62271-209'],
        ['Rated voltage', 'max. ' + umk + ' kV'],
        ['Cable', 'XLPE, ' + (p.ratedCurrent >= 2000 ? '1200' : '800') + ' mm² copper'],
        ['Screen', 'grounded to the GIS enclosure'],
      ],
    } : {
      id: 'outlet', name: 'SF6/air bushings and gas ducts', group: 'conductor', path: 1,
      description: 'Gas-insulated bus ducts (GIB) carry each outgoing bay through the wall of the GIS hall to SF6-to-air bushings outside. There the conductor leaves the gas: the composite bushing is long enough that rain and dirt cannot cause a flashover, and the overhead conductor to the transformer or the line is clamped to its top.',
      at: at(power), labels: power.map((b) => 'Bay ' + b.name),
      size: [Math.abs(power[0].xb - power[0].x), p.yBase + p.hb, 2 * p.ph],
      explode: power.map((b) => [b.side * 1.2, 1.2, 0.4]),
      view: [0.2, 0.45, 1],
      build: (ctx, q, i) => {
        const b = power[i];
        const X = (x) => x - b.x;
        const steel = (x, z, h) => ctx.box(0.16, h, 0.16, 'galvanized', x, h / 2, z);
        if (p.single) {
          for (const r of b.runs) {
            const u = b.bushings.find((w) => w.run === r);
            const pts = [[r.dx, p.yLo + p.rd * 0.9, p.zf], [r.dx, r.y, p.zf], [X(u.x), r.y, p.zf], [X(u.x), p.yBase, p.zf]];
            for (let k = 1; k < pts.length; k++) gisModule(ctx, pts[k - 1], pts[k], p.rg, { ...o, barrier: [k === 1, false], spacers: [k === 1, k === pts.length - 1] });
            gisJoint(ctx, pts[1], p.rg, o);
            gisJoint(ctx, pts[2], p.rg, o);
            ctx.within(ctx.group(X(u.x), p.yBase, p.zf), () => sf6AirBushing(ctx, p.hb, p.rbu));
            steel(X(u.x), p.zf + p.rg + 0.22, p.yBase);
          }
        } else {
          const r = b.runs[0];
          const xe = X(b.xb);
          gisModule(ctx, [0, p.yLo + p.rd * 0.9, p.zf], [0, r.y, p.zf], p.rg, { ...o, barrier: [true, false], spacers: [true, false] });
          gisJoint(ctx, [0, r.y, p.zf], p.rg, o);
          gisModule(ctx, [0, r.y, p.zf], [xe, r.y, p.zf], p.rg, { ...o, spacers: [false, true] });
          gisJoint(ctx, [xe, r.y, p.zf], p.rg * 1.2, o);
          // the three phases part into single-phase ducts to the bushings
          for (const u of b.bushings) {
            const rr = p.rg * 0.62;
            if (Math.abs(u.z - p.zf) > 0.01) {
              gisModule(ctx, [xe, r.y, p.zf], [xe, r.y, u.z], rr, { ...o, phases: 1, spacers: [false, false] });
              gisJoint(ctx, [xe, r.y, u.z], rr, { ...o, phases: 1 });
            }
            gisModule(ctx, [xe, r.y, u.z], [xe, p.yBase, u.z], rr, { ...o, phases: 1, spacers: [false, true] });
            ctx.within(ctx.group(xe, p.yBase, u.z), () => sf6AirBushing(ctx, p.hb, p.rbu));
            steel(xe, u.z + p.rg + 0.22, p.yBase);
          }
          steel(X(b.side * (p.W / 2 + 0.9)), p.zf + p.rg + 0.12, r.y - p.rg);
        }
        const u = b.bushings[1];
        ctx.mark('SF6-to-air bushing (composite sheds)', X(u.x), p.yBase + p.hb * 0.5, u.z + p.rbu * 1.7);
        ctx.mark('Line terminal (to the overhead conductor)', X(u.x), p.yBase + p.hb + 0.22, u.z);
        ctx.mark(p.single ? 'Gas-insulated bus duct (one per phase)' : 'Gas-insulated bus duct (GIB)', X(b.side * (p.W / 2 + 1.0)), b.runs[0].y + p.rg, p.zf);
        ctx.mark('Riser from the bay', 0, (p.yLo + b.runs[0].y) / 2, p.zf + p.rg);
        ctx.mark('Steel support', X(u.x), p.yBase * 0.4, u.z + 0.1);
      },
      live: (s, q, inst, station, i) => [['Current', fmt(bayAmps(s, p, power[i].port), 1) + ' A'], ['Connected to', power[i].kind === 'tx' ? 'the main transformer' : 'the grid line'], ['Voltage', kvs(s)], ['SF6 in the duct', sf6(false)]],
      specs: () => [
        ['Bushing', 'composite (silicone sheds), SF6 inside'],
        ['Creepage distance', fmt((25 * um) / 1000, 0) + ' mm (25 mm/kV, pollution class III)'],
        ['Rated current', p.ratedCurrent + ' A'],
        ['Rated voltage', 'max. ' + umk + ' kV, BIL ' + bil + ' kV'],
      ],
    },
    {
      id: 'gas-monitoring', name: 'Gas compartments and density monitors', group: 'measurement',
      description: 'Barrier insulators split the GIS into sealed gas compartments (the green bands): a fault or a repair in one compartment never empties the others. Each compartment has a temperature-compensated SF6 density monitor: a slow leak gives an alarm long before the insulation is weakened, and a low breaker density blocks the breaker. Rupture discs let the gas out safely if an internal arc raises the pressure.',
      at: [0, 0, 0], size: [p.W, p.yBus, p.zf - p.zBack],
      explode: [0, 0.4, 0.6],
      build: (ctx) => {
        for (const b of p.bays) {
          const dx = p.dxs[0];
          const x = b.x + dx;
          if (b.port || b.kind === 'coupler') {
            densityMonitor(ctx, [x, p.y0 + p.hc * 0.3, p.rc], [0, 0, 1]);
            densityMonitor(ctx, [x + p.rd, p.yLo + p.rd * 0.6, p.zf - p.rd * 1.6], [1, 0, 0]);
          }
          if (b.port) for (const f of b.front) densityMonitor(ctx, [x, 0.5, f.z + f.r], [0, 0, 1]);
          if (b.kind === 'pt') densityMonitor(ctx, [x, p.yUp - p.rd - 0.3, p.rv], [0, 0, 1]);
          densityMonitor(ctx, [x - p.rd, p.yUp + p.rd + 0.15, p.zBus[0][0]], [-1, 0, 0]);
          if (!ctx.low) {
            // gas filling valve and the pipe to the monitors
            ctx.cyl(0.02, 0.02, 0.06, 'steel', x, p.y0 + 0.05, p.rc + 0.02, { rx: Math.PI / 2, seg: 8 });
            cylAB(ctx, [x, p.y0 + 0.05, p.rc], [x, p.y0 + p.hc * 0.3, p.rc + 0.02], 0.008, 'copper', { seg: 6 });
          }
          // barrier insulators of this bay (green rims)
          if (see) for (const zb of [p.zf - p.Lm + 0.0]) cylAB(ctx, [x, p.yLo, zb - 0.015], [x, p.yLo, zb + 0.015], p.rd * 1.12, 'resinGreen', { seg: 24 });
        }
        if (!ctx.low) ctx.plate(['SF6 gas compartments', 'green band = barrier insulator', 'breaker 0.60 MPa · others 0.45 MPa'], Math.min(0.7, p.bw * 0.8), 0.24, p.bays[0].x, 0.75, p.zl - 0.262, Math.PI, { bg: '#e9ebe8', fg: '#1d2329' });
        const b0 = p.bays.find((b) => b.port) || p.bays[0];
        ctx.mark('SF6 density monitor (temperature compensated)', b0.x, p.y0 + p.hc * 0.3, p.rc + 0.14);
        ctx.mark('Barrier insulator (gas-tight)', b0.x, p.yLo + p.rd, p.zf - p.Lm);
        ctx.mark('Gas filling valve', b0.x, p.y0 + 0.05, p.rc + 0.06);
        ctx.mark('Gas compartment diagram', p.bays[0].x, 0.75, p.zl - 0.27);
      },
      live: () => [['Breaker compartments', '0.60 MPa (alarm 0.55, lock-out 0.50)'], ['Other compartments', '0.45 MPa (alarm 0.40)'], ['Leak rate (model)', '< 0.1 % per year'], ['Moisture (model)', '< 150 ppmv'], ['Compartments', String(p.bays.length * 4 + p.nBus * p.bays.length)]],
      specs: () => [
        ['Gas', 'SF6, ' + fmt(gasKg(p), 0) + ' kg in the whole GIS (model)'],
        ['Leakage rate', '< 0.1 % per year per compartment (IEC 62271-203)'],
        ['Monitors', 'temperature-compensated density, 2 alarm stages'],
        ['Pressure relief', 'rupture disc in every compartment'],
      ],
    },
    {
      id: 'lcc', name: 'Local control cubicles', group: 'control',
      description: 'One local control cubicle per bay, across the operating aisle: the mimic diagram with position lamps of the breaker and switches, the local / remote selector, the bay controller with the interlocking logic, the gas alarms, and the terminals where the CT and VT wires go to the protection panels.',
      at: p.bays.map((b) => [b.x, 0, p.zl]), rot: p.bays.map(() => 180), labels: p.bays.map((b) => 'Bay ' + b.name),
      size: [Math.min(0.8, p.bw * 0.85), 2.1, 0.5],
      explode: p.bays.map(() => [0, 0, 1.6]),
      build: (ctx, q, i) => {
        const w = Math.min(0.8, p.bw * 0.85);
        const h = 1.95;
        const d = 0.5;
        const fz = d / 2;
        ctx.rbox(w, h, d, 'cabinet', 0, 0.08 + h / 2, 0, { r: 0.02 });
        ctx.box(w + 0.04, 0.08, d + 0.04, 'dark', 0, 0.04, 0);
        if (!ctx.low) {
          ctx.box(w * 0.82, h * 0.34, 0.008, 'dial', 0, 0.08 + h * 0.72, fz + 0.004);
          ctx.box(0.012, h * 0.26, 0.004, 'black', 0, 0.08 + h * 0.72, fz + 0.01);
          ctx.box(w * 0.6, 0.012, 0.004, 'black', 0, 0.08 + h * 0.8, fz + 0.01);
          ctx.row(4, 0.04, 0.04, 0.012, 'screenGreen', -w * 0.25, 0.08 + h * 0.66, fz + 0.01, [w * 0.17, 0, 0]);
          ctx.box(w * 0.36, h * 0.09, 0.01, 'screen', -w * 0.18, 0.08 + h * 0.47, fz + 0.006);
          ctx.cyl(0.028, 0.028, 0.02, 'black', w * 0.22, 0.08 + h * 0.47, fz + 0.01, { rx: Math.PI / 2, seg: 12 });
          ctx.row(3, 0.03, 0.03, 0.012, 'ledAmber', -w * 0.25, 0.08 + h * 0.38, fz + 0.006, [w * 0.25, 0, 0]);
          ctx.handle(w * 0.4, 0.08 + h * 0.45, fz);
          ctx.plate(['BAY ' + p.bays[i].name], w * 0.5, 0.08, 0, 0.08 + h * 0.93, fz + 0.006, 0, { bg: '#1d2329', fg: '#fff', center: true, border: false });
        }
        ctx.mark('Mimic diagram with position lamps', 0, 0.08 + h * 0.72, fz + 0.01);
        ctx.mark('Bay controller and interlocking', -w * 0.18, 0.08 + h * 0.47, fz + 0.01);
        ctx.mark('Local / remote selector', w * 0.22, 0.08 + h * 0.47, fz + 0.02);
        ctx.mark('Gas alarm lamps', 0, 0.08 + h * 0.38, fz + 0.01);
      },
      live: (s, q, inst, station, i) => {
        const b = p.bays[i];
        return [['Control', 'remote'], ['Breaker', b.port ? state(inst, station, b.port) : b.kind === 'coupler' ? 'closed' : 'none (VT bay)'], ['Disconnectors', 'closed, grounding switches open'], ['Gas alarms', 'none'], ['Interlocks', 'healthy']];
      },
      specs: () => [
        ['Functions', 'local control, interlocking, position indication, gas alarms'],
        ['Supply', '125 V DC control, 120 V AC heaters and lights'],
        ['Wiring', 'CT and VT terminals with test links, fiber to the protection'],
        ['Enclosure', 'steel, IP42, indoor'],
      ],
    },
  ];
}

/** SF6 mass of the GIS (rough model: tube volumes × gas density). */
export function gasKg(p) {
  const vol = (r, L) => Math.PI * r * r * L;
  const nB = p.bays.filter((b) => b.port || b.kind === 'coupler').length;
  const v = p.nBus * p.nPh * vol(p.rb, p.W) + nB * p.nPh * (vol(p.rc, p.hc) * 1.0 + vol(p.rd, p.Lm + p.Lct + 1.5)) + p.bays.length * p.nPh * vol(p.rd, 1.2);
  return v * 37; // about 37 kg/m³ at 0.5 MPa abs.
}
