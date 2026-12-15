import { defineEquipment } from '../../core/registry.js';
import { fmt } from '../../core/units.js';
import { drawParts } from '../subparts.js';

/**
 * A see-through building around indoor equipment: the GIS hall, the MV
 * switch room or the control room (EMS, protection panels, DC system).
 * Steel frame, glass walls and roof, so the equipment inside stays visible;
 * clicks go through the glass to the equipment inside (enclosure: true).
 * Length along x, width along z, origin on the floor at the center.
 * No electrical ports: the equipment inside keeps its own connections.
 */
const USES = {
  'gis-hall': { name: 'GIS hall', crane: true, text: 'GIS HALL' },
  'switch-room': { name: 'MV switch room', crane: false, text: 'SWITCH ROOM' },
  'control-room': { name: 'Control room', crane: false, text: 'CONTROL ROOM' },
};

export default defineEquipment({
  type: 'building',
  name: 'Equipment building (see-through)',
  category: 'structure',
  role: 'passive',
  open: true,
  enclosure: true,
  description: 'A transparent house around indoor equipment: the GIS hall, the MV switch room or the control room with the protection panels, the DC system and the EMS. Indoors the equipment is safe from rain, dust, salt and sun; the building has a grounding ring for every metal part, cable trenches and trays, and in a GIS hall a crane to lift the gas compartments. The glass walls are a drawing aid: the equipment inside stays visible.',
  params: {
    use: { default: 'switch-room', options: ['gis-hall', 'switch-room', 'control-room'], label: 'Use' },
    length: { default: 12, min: 3, max: 150, unit: 'm', label: 'Length (x)' },
    width: { default: 8, min: 3, max: 80, unit: 'm', label: 'Width (z)' },
    height: { default: 5, min: 2.8, max: 25, unit: 'm', label: 'Height' },
    crane: { default: 'auto', options: ['auto', true, false], label: 'Overhead crane (auto: in a GIS hall)' },
    faultKA: { default: 31.5, min: 5, max: 80, unit: 'kA', label: 'Ground-fault current of the equipment inside' },
  },
  derive: (p) => {
    const u = USES[p.use];
    const nx = Math.max(1, Math.ceil(p.length / 6));
    const nz = Math.max(1, Math.ceil(p.width / 7.5));
    const crane = p.crane === 'auto' ? u.crane : !!p.crane;
    const S = (p.faultKA * 1000) / 143; // mm² of copper for 1 s (adiabatic, 250 °C)
    const bar = [[25, 4], [30, 4], [40, 4], [40, 5], [50, 5], [60, 6], [80, 6], [100, 8], [2 * 80, 8]].find(([w, t]) => w * t >= S) || [2 * 100, 10];
    return { u, nx, nz, crane, bar, barMM2: bar[0] * bar[1], volume: p.length * p.width * p.height };
  },
  size: (p) => [p.length, p.height, p.width],
  center: (p) => [0, p.height / 2, 0],
  view: [0.55, 0.6, 1],
  labelHeight: (p) => p.height + 0.7,
  nameplate: (p) => ({ position: [0, p.height - 0.45, p.width / 2 + 0.03], rotationY: 0, size: [Math.min(4, p.length * 0.4), 0.45] }),
  lodDistances: (p) => ({ medium: 30 + 3 * Math.max(p.length, p.width), low: 90 + 8 * Math.max(p.length, p.width) }),
  live: (s, p, inst, station) => [
    ['Use', p.u.name],
    ['Equipment inside', insideOf(inst, station).join(', ') || '—'],
    ['Floor area', fmt(p.length * p.width, 0) + ' m²'],
    ['Room temperature (model)', '24 °C (equipment rated for 40 °C)'],
    ['Grounding ring', `copper ${p.bar[0]} × ${p.bar[1]} mm, bonded to the ground grid`],
  ],
  rated: (p) => [['Use', p.u.name], ['Size', `${fmt(p.length, 1)} × ${fmt(p.width, 1)} m, ${fmt(p.height, 1)} m high`], ['Crane', p.crane ? `${craneT(p)} t overhead crane` : 'none']],
  parts: (p) => partsOf(p),
  build: {
    high(ctx, p) { drawParts(ctx, p, partsOf(p)); },
    medium(ctx, p) { drawParts(ctx, p, partsOf(p)); },
    low(ctx, p) { shell(ctx, p); },
  },
});

/** Ids of the equipment that stands inside this building. */
function insideOf(inst, station) {
  if (!inst || !station) return [];
  const b = inst.bounds();
  const out = [];
  for (const e of station.model.equipment.values()) {
    if (e === inst || e.def.enclosure) continue;
    const c = e.toWorld(e.center);
    if (c[0] > b.min[0] && c[0] < b.max[0] && c[2] > b.min[2] && c[2] < b.max[2]) out.push(e.id);
  }
  return out;
}

export const craneT = (p) => (p.u === USES['gis-hall'] ? (p.height > 9 ? 10 : 5) : 3.2);

/** Steel frame, glass walls and roof. */
function shell(ctx, p) {
  const L = p.length;
  const W = p.width;
  const H = p.height;
  const c = ctx.low ? 0.2 : 0.24;
  ctx.box(L, 0.04, W, ctx.low ? 'lowConcrete' : 'epoxyFloor', 0, 0, 0, { shadow: false });
  const xs = Array.from({ length: p.nx + 1 }, (_, i) => -L / 2 + (L * i) / p.nx);
  const zs = Array.from({ length: p.nz + 1 }, (_, i) => -W / 2 + (W * i) / p.nz);
  // columns around the walls
  for (const x of xs) for (const z of [-W / 2, W / 2]) ctx.box(c, H, c, 'steelFrame', x, H / 2, z);
  for (const z of zs.slice(1, -1)) for (const x of [-L / 2, L / 2]) ctx.box(c, H, c, 'steelFrame', x, H / 2, z);
  // eaves and roof beams
  for (const z of [-W / 2, W / 2]) ctx.box(L + c, 0.3, c, 'steelFrame', 0, H - 0.15, z);
  for (const x of xs) ctx.box(c, 0.36, W + c, 'steelFrame', x, H - 0.18, 0);
  if (!ctx.low) {
    // base rail of the glass, purlins on the roof, mullions
    for (const z of [-W / 2, W / 2]) ctx.box(L, 0.12, 0.08, 'steelFrame', 0, 0.06, z);
    for (const x of [-L / 2, L / 2]) ctx.box(0.08, 0.12, W, 'steelFrame', x, 0.06, 0);
    for (const z of zs.slice(1, -1)) ctx.box(L, 0.16, 0.1, 'steelFrame', 0, H - 0.08, z);
    for (let i = 0; i < p.nx; i++) {
      const xm = (xs[i] + xs[i + 1]) / 2;
      for (const z of [-W / 2, W / 2]) ctx.box(0.06, H - 0.3, 0.06, 'steelFrame', xm, (H - 0.3) / 2, z);
    }
    // door in the front wall (+z) and a wide door at the end (-x) for bringing in equipment
    const dw = Math.min(1.6, L * 0.2);
    const dx = xs.length > 2 ? (xs[0] + xs[1]) / 2 : 0;
    ctx.box(dw + 0.12, 0.1, 0.12, 'steelFrame', dx, 2.3, W / 2);
    for (const s of [-1, 1]) ctx.box(0.1, 2.3, 0.12, 'steelFrame', dx + (s * dw) / 2, 1.15, W / 2);
    const ew = Math.min(W * 0.4, p.u === USES['gis-hall'] ? 4 : 2.4);
    const eh = Math.min(H - 0.6, p.u === USES['gis-hall'] ? 4.5 : 2.6);
    ctx.box(0.12, 0.12, ew + 0.12, 'steelFrame', -L / 2, eh, 0);
    for (const s of [-1, 1]) ctx.box(0.12, eh, 0.1, 'steelFrame', -L / 2, eh / 2, (s * ew) / 2);
  }
  // glass: walls and roof (no shadows, so the equipment inside stays lit)
  for (const z of [-W / 2, W / 2]) ctx.box(L, H, 0.02, 'glassWall', 0, H / 2, z, { shadow: false });
  for (const x of [-L / 2, L / 2]) ctx.box(0.02, H, W, 'glassWall', x, H / 2, 0, { shadow: false });
  ctx.box(L, 0.02, W, 'glassRoof', 0, H + 0.01, 0, { shadow: false });
  return { xs, zs };
}

function partsOf(p) {
  const L = p.length;
  const W = p.width;
  const H = p.height;
  const zt = W / 2 - Math.min(1.8, W * 0.22); // cable trench along the front wall
  const ring = (y) => [[-L / 2 + 0.2, y, -W / 2 + 0.2], [L / 2 - 0.2, y, -W / 2 + 0.2], [L / 2 - 0.2, y, W / 2 - 0.2], [-L / 2 + 0.2, y, W / 2 - 0.2], [-L / 2 + 0.2, y, -W / 2 + 0.2]];
  const list = [
    {
      id: 'structure', name: 'Steel frame, glass walls and roof', group: 'structure',
      description: `The ${p.u.name.toLowerCase()} is a steel frame with walls and a roof, here drawn as glass so the equipment inside can be seen. A real building keeps out rain, dust and salt, holds the room between about 5 and 40 °C (the equipment ratings assume at most 40 °C), and has a wide door at one end to bring the equipment in.`,
      at: [0, 0, 0], size: [L, H, W],
      explode: [0, 0, 0],
      build: (ctx) => {
        shell(ctx, p);
        ctx.mark('Steel column', -L / 2, H * 0.5, W / 2 + 0.12);
        ctx.mark('Roof beam', 0, H - 0.18, W / 2);
        ctx.mark('Wall (drawn as glass)', L * 0.25, H * 0.6, W / 2);
        ctx.mark('Door to the operating aisle', -L / 2 + Math.min(3, L / 4), 1.4, W / 2);
        ctx.mark('Equipment door (end wall)', -L / 2, H * 0.35, 0);
      },
      live: () => [['Room temperature (model)', '24 °C'], ['Humidity (model)', '45 %'], ['Doors', 'closed'], ['Lighting', 'on']],
      specs: () => [
        ['Size', `${fmt(L, 1)} × ${fmt(W, 1)} m, ${fmt(H, 1)} m high`],
        ['Frame', `steel, ${p.nx} bays of ${fmt(L / p.nx, 1)} m`],
        ['Volume', fmt(p.volume, 0) + ' m³'],
        ['Room temperature', '5 … 40 °C (equipment rating)'],
      ],
    },
    {
      id: 'earthing', name: 'Grounding ring and bonding', group: 'protection',
      description: `A copper flat bar (${p.bar[0]} × ${p.bar[1]} mm) runs around the room just above the floor and goes down to the station ground grid at every corner. Every enclosure, cabinet, cable screen and the steel frame is bonded to it, so a fault inside a device cannot raise any metal part to a dangerous touch voltage, and the ${fmt(p.faultKA, 1)} kA fault current has a short way back to its source.`,
      at: [0, 0, 0], size: [L - 0.3, 0.5, W - 0.3],
      explode: [0, 0.8, 0],
      build: (ctx) => {
        const y = 0.3;
        const pts = ring(y);
        const t = p.bar[1] / 1000;
        const w = p.bar[0] / 1000;
        for (let i = 1; i < pts.length; i++) {
          const [a, b] = [pts[i - 1], pts[i]];
          const along = Math.abs(b[0] - a[0]) > 0.01;
          ctx.box(along ? Math.abs(b[0] - a[0]) : t * 3, w * 2, along ? t * 3 : Math.abs(b[2] - a[2]), 'copper', (a[0] + b[0]) / 2, y, (a[2] + b[2]) / 2);
        }
        for (const [x, , z] of pts.slice(0, 4)) {
          ctx.box(0.03, y + 0.4, 0.03, 'copper', x, (y - 0.4) / 2, z); // down conductor to the ground grid
          if (!ctx.low) ctx.box(0.12, 0.08, 0.06, 'earthGreen', x, y + 0.1, z);
        }
        if (!ctx.low) {
          for (let x = -L / 2 + 1; x < L / 2 - 0.5; x += 1.5) for (const z of [-W / 2 + 0.12, W / 2 - 0.12]) ctx.box(0.04, 0.12, 0.1, 'steel', x, y, z);
          for (let x = -L / 2 + 2; x < L / 2 - 1; x += 3) ctx.box(0.03, 0.12, 0.25, 'copper', x, 0.08, -W / 2 + 0.32); // bonding tails into the room
        }
        ctx.mark('Grounding ring (copper flat bar)', 0, y + 0.05, -W / 2 + 0.2);
        ctx.mark('Test link at the corner', -L / 2 + 0.2, y + 0.1, -W / 2 + 0.2);
        ctx.mark('Down conductor to the station ground grid', L / 2 - 0.2, 0.05, W / 2 - 0.2);
        ctx.mark('Bonding tail to the equipment', -L / 2 + 2, 0.12, -W / 2 + 0.4);
      },
      live: () => [['Ring', `copper ${p.bar[0]} × ${p.bar[1]} mm (${p.barMM2} mm²)`], ['Connections to the ground grid', '4 (one per corner)'], ['Ground resistance (model)', '0.3 Ω'], ['Touch voltage at a fault (model)', '< 100 V']],
      specs: () => [
        ['Conductor', `copper flat bar ${p.bar[0]} × ${p.bar[1]} mm = ${p.barMM2} mm²`],
        ['Fault current', `${fmt(p.faultKA, 1)} kA for 1 s`],
        ['Needed (adiabatic, copper)', fmt((p.faultKA * 1000) / 143, 0) + ' mm²'],
        ['Bonding', 'every enclosure, frame, cable screen and door'],
      ],
    },
    {
      id: 'cable-trench', name: 'Cable trench and cable trays', group: 'conductor',
      description: 'Power and control cables reach the equipment through a covered trench in the floor and along trays on the wall: the high-voltage cables, the CT and VT circuits to the protection panels, trip and close circuits from the DC system, and fibers to the EMS. Fire stops seal every wall passage.',
      at: [0, 0, 0], size: [L - 0.4, H * 0.6, 1.2],
      explode: [0, 0.6, 0.8],
      build: (ctx) => {
        const tw = 0.8;
        // trench covers flush with the floor; one cover lifted to show the trays below
        const n = Math.max(2, Math.floor((L - 0.6) / 1.0));
        const cw = (L - 0.6) / n;
        for (let k = 0; k < n; k++) {
          const x = -L / 2 + 0.3 + cw * (k + 0.5);
          if (k === 1 && !ctx.low) {
            ctx.box(cw - 0.04, 0.01, tw, 'galvanized', x, 0.35, zt + tw / 2 + 0.2, { rx: -1.1 });
            ctx.box(cw - 0.04, 0.04, tw, 'dark', x, 0.0, zt);
            for (const y of [-0.02]) for (let j = 0; j < 5; j++) ctx.cyl(0.025, 0.025, cw - 0.06, j < 2 ? 'cableMV' : 'cableAC', x, y + 0.03, zt - 0.25 + j * 0.12, { rz: Math.PI / 2, seg: 8 });
          } else ctx.box(cw - 0.04, 0.03, tw, 'galvanized', x, 0.03, zt);
        }
        // cable ladder on the back wall
        const yl = Math.min(H - 0.8, 2.6);
        const zl = -W / 2 + 0.35;
        for (const dz of [-0.2, 0.2]) ctx.box(L - 0.6, 0.06, 0.03, 'galvanized', 0, yl, zl + dz);
        if (!ctx.low) {
          for (let x = -L / 2 + 0.5; x < L / 2 - 0.3; x += 0.6) ctx.box(0.03, 0.02, 0.4, 'galvanized', x, yl - 0.02, zl);
          for (let j = 0; j < 4; j++) ctx.cyl(0.018, 0.018, L - 0.7, j % 2 ? 'cableAC' : 'fiber', 0, yl + 0.03, zl - 0.12 + j * 0.08, { rz: Math.PI / 2, seg: 8 });
          for (let x = -L / 2 + 1.5; x < L / 2 - 0.3; x += 3) ctx.box(0.05, 0.3, 0.3, 'steel', x, yl - 0.15, -W / 2 + 0.15);
          ctx.box(0.08, 0.5, 0.6, 'red', -L / 2 + 0.04, yl, zl);
        }
        ctx.mark('Cable trench (chequer-plate covers)', -L / 2 + 0.3 + cw * 2.5, 0.05, zt);
        ctx.mark('Cables in the trench', -L / 2 + 0.3 + cw * 1.5, 0.04, zt);
        ctx.mark('Cable ladder on the wall', 0, yl + 0.05, zl);
        ctx.mark('Fire stop at the wall passage', -L / 2 + 0.05, yl, zl);
      },
      live: () => [['Cables', 'power, CT / VT, trip circuits, fibers'], ['Trench', 'covered, dry'], ['Fire stops', 'intact']],
      specs: () => [
        ['Trench', '0.8 m wide, chequer-plate covers'],
        ['Trays', 'hot-dip galvanized ladder, 400 mm'],
        ['Separation', 'power and control cables on separate trays'],
        ['Fire stops', 'every wall and floor passage'],
      ],
    },
  ];
  if (p.crane) {
    list.push({
      id: 'crane', name: 'Overhead traveling crane', group: 'structure',
      description: `A ${craneT(p)} t crane runs on rails along the hall. GIS modules are delivered filled with gas and bolted together in the hall; the crane lifts a breaker or a busbar module out for repair without touching the neighboring bays. The hall height is set by the hook height the crane needs above the GIS.`,
      at: [0, 0, 0], size: [L, 1.2, W],
      explode: [0, 1.2, 0],
      build: (ctx) => {
        const yr = H - 1.0;
        const xb = -L / 2 + 1.0; // parked over the equipment door
        for (const z of [-W / 2 + 0.4, W / 2 - 0.4]) {
          ctx.box(L - 0.2, 0.3, 0.2, 'steelFrame', 0, yr, z);
          ctx.box(L - 0.2, 0.05, 0.06, 'steel', 0, yr + 0.17, z);
        }
        ctx.box(0.45, 0.55, W - 0.7, 'yellow', xb, yr + 0.45, 0);
        for (const z of [-W / 2 + 0.4, W / 2 - 0.4]) ctx.box(1.4, 0.35, 0.3, 'yellow', xb, yr + 0.3, z);
        const zh = W * 0.15;
        ctx.box(0.8, 0.4, 0.7, 'dark', xb, yr + 0.85, zh);
        const yh = Math.max(1.0, yr - 1.2);
        if (!ctx.low) {
          for (const dz of [-0.06, 0.06]) ctx.box(0.015, yr + 0.6 - yh, 0.015, 'steel', xb, (yr + 0.6 + yh) / 2, zh + dz);
          ctx.box(0.22, 0.3, 0.16, 'yellow', xb, yh, zh);
          ctx.box(0.05, 0.18, 0.05, 'steel', xb, yh - 0.25, zh);
          ctx.box(0.12, 0.04, 0.05, 'steel', xb + 0.04, yh - 0.34, zh);
          ctx.box(0.12, 0.2, 0.08, 'yellow', xb + 0.3, 1.3, W / 2 - 1.2);
          ctx.box(0.008, yr - 1.4, 0.008, 'black', xb + 0.3, (yr + 1.4) / 2, W / 2 - 1.2);
        }
        ctx.mark('Bridge girder', xb, yr + 0.72, -W * 0.25);
        ctx.mark('Hoist trolley', xb, yr + 1.05, zh);
        ctx.mark('Hook block', xb, yh, zh + 0.08);
        ctx.mark('Runway rail', L * 0.3, yr + 0.2, -W / 2 + 0.4);
        ctx.mark('Pendant control', xb + 0.3, 1.3, W / 2 - 1.14);
      },
      live: () => [['Crane', 'parked, power off'], ['Hook height', fmt(H - 1.0 - 0.7, 1) + ' m'], ['Last inspection (model)', '6 months ago']],
      specs: () => [
        ['Capacity', `${craneT(p)} t`],
        ['Span', fmt(W - 0.8, 1) + ' m'],
        ['Hook height', fmt(H - 1.7, 1) + ' m'],
        ['Drive', 'electric hoist, pendant or radio control'],
      ],
    });
  }
  return list;
}
