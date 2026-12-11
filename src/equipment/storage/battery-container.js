import { defineEquipment } from '../../core/registry.js';
import { cellData, cellOCV, CHEMISTRIES } from '../../sim/battery.js';
import { fmt, fmtVoltage, stdAmps } from '../../core/units.js';
import { batteryRack, electronicsCabinet, dcSwitch, fuseRow } from '../subparts.js';

/**
 * Battery container: a 20 ft (or 40 ft) enclosure with battery racks in
 * parallel on one DC bus, a DC combiner panel and the BMS.
 */
export default defineEquipment({
  type: 'battery-container',
  name: 'Battery container',
  category: 'storage',
  role: 'storage',
  description: 'Stores energy as DC. Battery racks work in parallel on one DC bus; the BMS watches every cell and gives the allowed charge and discharge power to the PCS and the EMS.',
  params: {
    energyMWh: { default: 5.016, min: 0.1, max: 12, unit: 'MWh', label: 'Rated energy' },
    racks: { default: 12, min: 1, max: 24, integer: true, label: 'Battery racks in parallel' },
    cellsSeries: { default: 416, min: 50, max: 600, integer: true, label: 'Cells in series per rack' },
    chemistry: { default: 'LFP', options: CHEMISTRIES, label: 'Cell chemistry' },
    cRate: { default: 0.5, min: 0.1, max: 4, unit: 'C', label: 'Maximum C-rate' },
    length: { default: 6.06, min: 2.5, max: 13, unit: 'm', label: 'Container length (20 ft = 6.06, 40 ft = 12.19)' },
    soc: { default: 0.6, min: 0, max: 1, label: 'Initial state of charge' },
    socMin: { default: 0.05, min: 0, max: 0.5, label: 'Lowest allowed SOC' },
    socMax: { default: 0.95, min: 0.5, max: 1, label: 'Highest allowed SOC' },
  },
  derive: (p) => {
    const c = cellData(p.chemistry);
    return {
      dcVoltage: p.cellsSeries * c.vNom,
      dcMin: p.cellsSeries * cellOCV(0, p.chemistry),
      dcMax: p.cellsSeries * c.vMax,
      pMaxMW: p.energyMWh * p.cRate,
    };
  },
  size: (p) => [p.length + 0.4, 3.0, 2.8],
  ports: (p) => [
    { id: 'dc', kind: 'dc', label: 'DC output (+/−)', voltage: p.dcVoltage, range: [p.dcMin, p.dcMax], ratedPowerMW: p.pMaxMW, ratedCurrent: (p.pMaxMW * 1e6) / p.dcMin, position: [p.length / 2 + 0.08, 1.0, 0.1], normal: [1, 0, 0] },
    { id: 'data', kind: 'data', label: 'BMS data', position: [p.length / 2 + 0.04, 2.45, 0.7], normal: [1, 0, 0] },
  ],
  electrical: (p) => ({
    energyMWh: p.energyMWh,
    pMaxMW: p.pMaxMW,
    vNom: p.dcVoltage,
    cellsSeries: p.cellsSeries,
    chemistry: p.chemistry,
    rOhm: (p.cellsSeries * 0.00028) / p.racks,
    socMin: p.socMin,
    socMax: p.socMax,
    soc0: p.soc,
  }),
  statusLamp: (p) => [p.length / 2 + 0.05, 2.05, -0.55],
  nameplate: (p) => ({ position: [p.length / 2 + 0.035, 2.4, -0.05], rotationY: Math.PI / 2, size: [0.75, 0.2] }),
  summary: (s) => `${fmt(s.soc * 100, 0)} %`,
  live: (s, p) => [
    ['State of charge', fmt(s.soc * 100, 1) + ' %'],
    ['Energy stored', fmt(s.energyMWh, 2) + ' of ' + fmt(p.energyMWh, 2) + ' MWh'],
    ['DC power', fmt(s.Pdc, 3) + ' MW' + (s.Pdc > 0.001 ? ' (discharge)' : s.Pdc < -0.001 ? ' (charge)' : '')],
    ['DC voltage', fmt(s.Vdc, 0) + ' V'],
    ['DC current', fmt(s.Idc, 0) + ' A'],
    ['C-rate', fmt(s.cRate, 2) + ' C'],
    ['Allowed discharge / charge', fmt(s.limD, 2) + ' / ' + fmt(s.limC, 2) + ' MW'],
    ['Cell temperature (model)', fmt(s.tempC, 1) + ' °C'],
  ],
  rated: (p) => [
    ['Energy', fmt(p.energyMWh, 3) + ' MWh, ' + p.chemistry],
    ['Racks', p.racks + ' × ' + p.cellsSeries + 'S'],
    ['DC voltage', fmtVoltage(p.dcVoltage) + ' (' + Math.round(p.dcMin) + '–' + Math.round(p.dcMax) + ' V)'],
    ['Max power', fmt(p.pMaxMW, 2) + ' MW (' + p.cRate + 'C)'],
  ],
  parts: (p) => partsOf(p),
  build: {
    high(ctx, p) { body(ctx, p, true); },
    medium(ctx, p) { body(ctx, p, false); },
    low(ctx, p) {
      const L = p.length;
      ctx.pad(L + 0.4, 2.8);
      ctx.box(L, 2.67, 2.42, 'lowWhite', 0, 1.635, 0);
      ctx.box(L + 0.02, 0.12, 2.44, 'lowDark', 0, 2.94, 0);
    },
  },
});

function body(ctx, p, high) {
  const L = p.length;
  const W = 2.44;
  const y0 = 0.3;
  const H = 2.67;
  const yc = y0 + H / 2;
  ctx.pad(L + 0.4, 2.8);
  // plinths under the corner castings
  for (const x of [-L / 2 + 0.3, 0, L / 2 - 0.3]) for (const z of [-0.95, 0.95]) ctx.rbox(0.5, 0.12, 0.5, 'concrete', x, 0.24, z, { r: 0.02 });
  // corrugated shell: long walls, ends and roof
  const k = 0.9;
  ctx.box(L - 0.06, H, W - 0.08, 'containerWall', 0, yc, 0, { uv: [L * k, 1] });
  ctx.box(L + 0.02, 0.1, W, 'frame', 0, y0 + H + 0.03, 0);
  // frame rails and corner posts
  for (const z of [-W / 2 + 0.05, W / 2 - 0.05]) {
    ctx.rbox(L + 0.02, 0.14, 0.12, 'frame', 0, y0 + 0.06, z, { r: 0.02 });
    ctx.rbox(L + 0.02, 0.12, 0.1, 'frame', 0, y0 + H - 0.04, z, { r: 0.02 });
  }
  for (const x of [-L / 2 + 0.03, L / 2 - 0.03]) {
    for (const z of [-W / 2 + 0.06, W / 2 - 0.06]) {
      ctx.rbox(0.14, H + 0.08, 0.14, 'frame', x, yc, z, { r: 0.02 });
      for (const y of [y0 + 0.02, y0 + H + 0.02]) ctx.rbox(0.18, 0.16, 0.18, 'dark', x, y, z, { r: 0.02 });
    }
  }
  // side door bays (one door pair per 2 racks)
  const bays = Math.max(2, Math.round((L - 0.6) / 0.85));
  const bw = (L - 0.4) / bays;
  for (let b = 0; b < bays; b++) {
    const x = -L / 2 + 0.2 + bw * (b + 0.5);
    for (const s of [-1, 1]) {
      const z = s * (W / 2 - 0.035);
      ctx.box(0.012, H - 0.3, 0.012, 'dark', x - bw / 2, yc, z + s * 0.004);
      if (high) {
        for (const dx of [-0.3, 0.3]) {
          const rx = x + dx * (bw / 0.85) * 0.75;
          ctx.cyl(0.012, 0.012, H - 0.2, 'rod', rx, yc, z + s * 0.04, { seg: 8 });
          for (const y of [y0 + 0.2, y0 + H - 0.2]) ctx.box(0.05, 0.04, 0.04, 'rod', rx, y, z + s * 0.035);
        }
        ctx.handle(x + bw * 0.18, yc - 0.2, z + s * 0.01, { ry: s > 0 ? 0 : Math.PI });
      }
    }
  }
  // +x end: name plate, sign, DC gland box, data box
  ctx.plate([`BESS ${fmt(p.energyMWh, 1)} MWh  ${p.chemistry}`, `DC ${Math.round(p.dcMin)}–${Math.round(p.dcMax)} V`, `Rated ${fmt(p.pMaxMW, 2)} MW (${p.cRate}C)`], 0.62, 0.3, L / 2 + 0.035, 1.75, 0.5, Math.PI / 2);
  ctx.sign(L / 2 + 0.035, 1.75, -0.35, Math.PI / 2, 0.24);
  ctx.rbox(0.14, 0.5, 0.6, 'dark', L / 2 + 0.04, 1.0, 0.1, { r: 0.02 });
  if (high) {
    for (const z of [0.25, -0.05]) ctx.cyl(0.05, 0.05, 0.08, z > 0 ? 'cableDC' : 'black', L / 2 + 0.12, 1.0, z, { rz: Math.PI / 2, seg: 14 });
    ctx.rbox(0.1, 0.18, 0.2, 'dark', L / 2 + 0.03, 2.45, 0.7, { r: 0.01 });
    // louvers on the -x end and a door frame
    for (const z of [-0.6, 0.6]) ctx.box(0.01, 0.5, 0.7, 'vent', -L / 2 - 0.005, 2.2, z, { uv: [1, 4] });
    ctx.box(0.012, H - 0.3, 0.012, 'dark', -L / 2 - 0.006, yc, 0);
    for (const z of [-0.35, 0.35]) ctx.cyl(0.012, 0.012, H - 0.2, 'rod', -L / 2 - 0.04, yc, z, { seg: 8 });
  }
}

/* ---------- sub-devices ---------- */

function rackLayout(p) {
  const perRow = Math.ceil(p.racks / 2);
  const avail = p.length - 1.45;
  const pitch = avail / perRow;
  const w = Math.min(1.0, pitch) - 0.05;
  const at = [];
  const rot = [];
  for (let i = 0; i < p.racks; i++) {
    const row = i < perRow ? 0 : 1;
    const k = row ? i - perRow : i;
    at.push([-p.length / 2 + 0.25 + pitch * (k + 0.5), 0.42, row ? 0.72 : -0.72]);
    rot.push(row ? 180 : 0);
  }
  return { at, rot, w };
}

function partsOf(p) {
  const r = rackLayout(p);
  const modules = Math.max(4, Math.min(10, Math.round(p.cellsSeries / 52)));
  const xe = p.length / 2 - 0.42;
  const c = cellData(p.chemistry);
  const cellAh = (p.energyMWh * 1e6) / (p.racks * p.cellsSeries * c.vNom);
  const rackKWh = (p.energyMWh * 1000) / p.racks;
  const perModule = Math.round(p.cellsSeries / modules);
  const Imax = (p.pMaxMW * 1e6) / p.dcMin;
  const fuseA = stdAmps((Imax / p.racks) * 1.5);
  const nFuses = Math.min(6, Math.max(2, Math.round(p.racks / 2)));
  const spread = (s) => 0.004 + 0.012 * Math.abs(s.Idc || 0) / Math.max(1, Imax);
  return [
    {
      id: 'rack',
      name: 'Battery rack',
      group: 'storage',
      description: `${modules} battery modules in series (${p.cellsSeries} cells, ${p.chemistry}) with a rack BMS unit on top and a switch box with fuse and contactor at the bottom. All ${p.racks} racks work in parallel on the DC bus of the container.`,
      at: r.at,
      rot: r.rot,
      labels: r.at.map((_, i) => `Rack ${i + 1}`),
      size: [r.w, 2.3, 0.6],
      path: 1,
      build: (ctx) => batteryRack(ctx, r.w, 2.3, 0.6, modules, { cells: perModule, plate: [`RACK ${fmt(rackKWh, 0)} kWh`, `${fmt(p.dcVoltage, 0)} V  ${p.chemistry}`] }),
      live: (s, q) => {
        const vc = s.Vdc / q.cellsSeries;
        return [
          ['Rack power', fmt(s.Pdc / q.racks, 3) + ' MW'],
          ['Rack current', fmt(s.Idc / q.racks, 0) + ' A'],
          ['Rack voltage', fmt(s.Vdc, 0) + ' V'],
          ['Average cell voltage', fmt(vc, 3) + ' V'],
          ['Highest / lowest cell (model)', fmt(vc + spread(s), 3) + ' / ' + fmt(vc - spread(s), 3) + ' V'],
          ['State of charge', fmt(s.soc * 100, 1) + ' %'],
          ['Cell temperature (model)', fmt(s.tempC, 1) + ' °C'],
          ['Contactors', s.energized === false ? 'open' : 'closed'],
        ];
      },
      specs: () => [
        ['Modules', `${modules} in series, ${perModule} cells each`],
        ['Cells', `${p.cellsSeries} × ${fmt(cellAh, 0)} Ah ${p.chemistry}, ${fmt(c.vNom, 2)} V`],
        ['Nominal voltage', fmt(p.dcVoltage, 0) + ' V (' + fmt(p.dcMin, 0) + '–' + fmt(p.dcMax, 0) + ' V)'],
        ['Energy', fmt(rackKWh, 0) + ' kWh'],
        ['Rack fuse', fuseA + ' A, two contactors (+ and −)'],
        ['Highest current', fmt(Imax / p.racks, 0) + ' A at ' + fmt(p.cRate, 2) + ' C'],
      ],
    },
    {
      id: 'dc-panel',
      name: 'DC combiner panel',
      group: 'switching',
      description: 'Collects the racks on one DC busbar. A fused DC switch-disconnector isolates the container from the PCS for maintenance; current sensors measure the container current.',
      at: [xe, 0.42, 0.62],
      rot: -90,
      size: [0.8, 2.0, 0.5],
      path: 2,
      build(ctx) {
        ctx.rbox(0.8, 2.0, 0.04, 'dark', 0, 1.0, -0.23, { r: 0.006 });
        ctx.within(ctx.group(0, 1.05, 0.02), () => ctx.quiet(() => dcSwitch(ctx, 0.5, 0.75, 0.3, { plate: ['DC 1500 V', stdAmps(Imax * 1.1) + ' A'] })));
        ctx.quiet(() => fuseRow(ctx, 0.66, 0.4, 0.2, nFuses));
        ctx.box(0.7, 0.04, 0.06, 'copper', 0, 0.55, -0.1);
        ctx.box(0.7, 0.04, 0.06, 'copper', 0, 0.65, -0.1);
        if (!ctx.low) {
          // Hall current sensor on the main bar, surge protection, insulation monitor, cable glands
          ctx.box(0.12, 0.14, 0.1, 'dark', 0.22, 0.6, -0.1);
          ctx.row(2, 0.05, 0.1, 0.07, 'terminal', -0.33, 0.85, -0.12, [0.06, 0, 0]);
          ctx.box(0.14, 0.12, 0.06, 'dark', 0.24, 0.88, -0.14);
          ctx.box(0.1, 0.04, 0.006, 'screenGreen', 0.24, 0.9, -0.107);
          ctx.row(4, 0.06, 0.04, 0.06, 'black', -0.27, 0.06, 0, [0.18, 0, 0]);
          ctx.row(nFuses, 0.03, 0.4, 0.02, 'cableDC', -0.33 + 0.66 / nFuses / 2, -0.2, 0.05, [0.66 / nFuses, 0, 0]);
        }
        ctx.mark('Fused DC switch-disconnector', 0, 1.35, 0.2);
        ctx.mark('Rack fuses', -0.22, 0.2, 0.05);
        ctx.mark('DC busbars (+ / −)', -0.25, 0.6, -0.06);
        ctx.mark('Current sensor (Hall effect)', 0.22, 0.6, -0.04);
        ctx.mark('Surge protection (SPD)', -0.3, 0.85, -0.08);
        ctx.mark('Insulation monitor', 0.24, 0.9, -0.1);
        ctx.mark('Rack cables in', -0.2, 0.0, 0.07);
      },
      live: (s) => [
        ['DC voltage', fmt(s.Vdc, 0) + ' V'],
        ['DC current', fmt(s.Idc, 0) + ' A'],
        ['DC power', fmt(s.Pdc, 3) + ' MW'],
        ['Insulation to earth (model)', s.energized === false ? '—' : '> 1 MΩ, healthy'],
        ['Busbar temperature (model)', fmt(30 + 25 * Math.pow(Math.abs(s.Idc || 0) / Math.max(1, Imax), 2), 0) + ' °C'],
        ['Switch', s.energized === false ? 'open' : 'closed'],
      ],
      specs: () => [
        ['Rated voltage', 'DC 1500 V'],
        ['Rated current', stdAmps(Imax * 1.1) + ' A'],
        ['Rack inputs', `${p.racks}, each with a ${fuseA} A fuse`],
        ['Main switch', 'load-break switch-disconnector, 2 poles'],
        ['Protection', 'surge protection type 2, insulation monitor'],
      ],
    },
    {
      id: 'bms',
      name: 'Battery management system (BMS)',
      group: 'control',
      description: 'The master BMS reads every cell voltage and temperature through the rack units, estimates the state of charge, balances the cells, and sends the allowed charge and discharge power to the PCS and the EMS. It opens the contactors when a limit is broken.',
      at: [xe, 0.42, -0.62],
      rot: -90,
      size: [0.7, 2.0, 0.5],
      build: (ctx) => electronicsCabinet(ctx, 0.7, 2.0, 0.5, { rows: 5, screen: true, screenName: 'BMS screen (SOC, alarms)', names: ['24 V power supply', 'Rack BMS gateway (CAN)', 'Master BMS controller', 'Contactor and fan control', 'Communication to PCS and EMS'] }),
      live: (s, q) => [
        ['State of charge', fmt(s.soc * 100, 1) + ' %'],
        ['Allowed discharge / charge', fmt(s.limD, 2) + ' / ' + fmt(s.limC, 2) + ' MW'],
        ['SOC window', fmt(q.socMin * 100, 0) + '–' + fmt(q.socMax * 100, 0) + ' %'],
        ['Cells watched', String(q.racks * q.cellsSeries)],
        ['Cell voltage spread (model)', fmt(spread(s) * 2000, 0) + ' mV'],
        ['Balancing', s.soc > 0.9 ? 'active (passive bleed, top of charge)' : 'idle'],
        ['Highest cell temperature (model)', fmt(s.tempC + 1.5, 1) + ' °C'],
        ['State', s.status === 'limit' ? 'At an SOC limit' : s.energized === false ? 'Isolated' : 'Normal'],
      ],
      specs: () => [
        ['Architecture', '3 levels: module unit → rack BMS → master BMS'],
        ['Cells monitored', `${p.racks * p.cellsSeries} voltages, ${p.racks * modules * 4} temperatures`],
        ['Voltage accuracy', '± 2 mV'],
        ['Balancing', 'passive, 100 mA per cell'],
        ['Interfaces', 'CAN to the racks; Modbus TCP / IEC 104 to the PCS and the EMS'],
      ],
    },
  ];
}
