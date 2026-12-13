/**
 * Checks a station layout and runs a short simulation, then reports in a
 * compact form that an AI agent can act on. Also draws a top-view plan (SVG)
 * without a browser. No three.js needed.
 */
import { StationModel } from '../core/model.js';
import { Simulator } from '../sim/Simulator.js';
import { VOLTAGE_CLASS } from '../core/units.js';

const r2 = (x) => Math.round(x * 100) / 100;

/**
 * @param {object} layout station layout JSON
 * @param {object} [o] { simulateSeconds: 20 (real seconds at speed 60), mode: 'discharge' }
 */
export function checkLayout(layout, o = {}) {
  let model;
  try {
    model = new StationModel(layout);
  } catch (e) {
    return { ok: false, errors: 1, warnings: 0, infos: 0, issues: [{ level: 'error', code: 'exception', message: e.message }] };
  }
  const issues = model.validate();
  const n = (l) => issues.filter((i) => i.level === l).length;
  const count = {};
  for (const e of model.equipment.values()) count[e.type] = (count[e.type] || 0) + 1;
  const storages = model.byRole('storage');
  const converters = model.byRole('converter');
  const out = {
    ok: n('error') === 0,
    errors: n('error'),
    warnings: n('warning'),
    infos: n('info'),
    issues: issues.map((i) => ({ level: i.level, code: i.code, message: i.message, ids: (i.ids || []).slice(0, 8) })),
    station: {
      name: model.name,
      equipment: model.equipment.size,
      connections: model.connections.filter((c) => c.valid).length,
      byType: count,
      ratedPowerMW: r2(converters.reduce((a, c) => a + (c.electrical.pMaxMW || 0), 0)),
      energyMWh: r2(storages.reduce((a, s) => a + (s.electrical.energyMWh || 0), 0)),
    },
  };
  if (out.ok && o.simulate !== false && converters.length) {
    const sim = new Simulator(model, { ...model.control, mode: o.mode || 'discharge', strategy: 'manual', speed: 60 });
    const secs = o.simulateSeconds ?? 20;
    for (let t = 0; t < secs; t += 0.05) sim.step(0.05);
    const s = sim.summary;
    out.simulation = {
      mode: s.mode,
      targetMW: r2(s.target),
      gridMW: r2(s.P),
      gridMvar: r2(s.Q),
      averageSOC: r2(s.soc),
      lossesKW: { pcs: Math.round(s.losses.pcs * 1000), transformers: Math.round(s.losses.transformer * 1000), cables: Math.round(s.losses.cable * 1000), auxiliary: Math.round(s.losses.aux * 1000) },
      alarms: s.alarms.filter((a) => a.level === 'alarm').map((a) => a.message),
    };
  }
  return out;
}

const ROLE_FILL = { storage: '#ff8a3d', converter: '#2fbaff', transformer: '#b08cff', bus: '#8f7ad6', grid: '#ff6b8b', controller: '#4ee08a', load: '#93a4ad', passive: '#56656d' };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * Top view of the station as an SVG string: footprints coloured by role,
 * cables coloured by voltage class, ids, a scale bar and a legend.
 * @param {object} layout
 * @param {object} [o] { width: 1200, labels: true }
 */
export function planSVG(layout, o = {}) {
  const model = new StationModel(layout);
  const W = o.width || 1200;
  const b = model.bounds();
  const pad = 6;
  const x0 = b.min[0] - pad, z0 = b.min[2] - pad;
  const sx = b.max[0] - b.min[0] + 2 * pad, sz = b.max[2] - b.min[2] + 2 * pad;
  const k = (W - 40) / sx;
  const H = Math.round(sz * k + 90);
  const X = (x) => 20 + (x - x0) * k;
  const Y = (z) => 20 + (z - z0) * k;
  const parts = [];
  parts.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="#10171b"/>`);
  parts.push(`<rect x="${X(b.min[0] - 2)}" y="${Y(b.min[2] - 2)}" width="${(sx - 2 * pad + 4) * k}" height="${(sz - 2 * pad + 4) * k}" fill="#1b2328" stroke="#2c3a42"/>`);
  for (const c of model.connections) {
    if (!c.valid || !c.route) continue;
    const col = c.kind === 'data' ? '#4ee08a' : '#' + (VOLTAGE_CLASS[c.vclass]?.color ?? 0x888888).toString(16).padStart(6, '0');
    const pts = c.route.map((p) => `${X(p[0]).toFixed(1)},${Y(p[2]).toFixed(1)}`).join(' ');
    parts.push(`<polyline points="${pts}" fill="none" stroke="${col}" stroke-width="${c.kind === 'data' ? 1 : 1.8}" ${c.kind === 'data' ? 'stroke-dasharray="3 3" opacity="0.6"' : ''}/>`);
  }
  const showLabels = o.labels !== false && model.equipment.size <= 120;
  // see-through buildings first, as outlines, so the equipment inside them stays visible
  const order = [...model.equipment.values()].sort((a, b) => (b.def.enclosure ? 1 : 0) - (a.def.enclosure ? 1 : 0));
  for (const e of order) {
    const [sxe, , sze] = e.size;
    const c = e.center;
    const corners = [[-sxe / 2, -sze / 2], [sxe / 2, -sze / 2], [sxe / 2, sze / 2], [-sxe / 2, sze / 2]].map(([dx, dz]) => e.toWorld([c[0] + dx, 0, c[2] + dz]));
    if (e.role === 'grid') {
      const p = e.toWorld([0, 0, 0]);
      parts.push(`<circle cx="${X(p[0])}" cy="${Y(p[2])}" r="${Math.max(4, 1.2 * k)}" fill="${ROLE_FILL.grid}"/>`);
    } else if (e.def.enclosure) {
      parts.push(`<polygon points="${corners.map((q) => `${X(q[0]).toFixed(1)},${Y(q[2]).toFixed(1)}`).join(' ')}" fill="#9fd3ee" fill-opacity="0.08" stroke="#9fd3ee" stroke-width="1.2" stroke-dasharray="5 3"><title>${esc(e.id)} · ${esc(e.def.name)}</title></polygon>`);
    } else {
      parts.push(`<polygon points="${corners.map((q) => `${X(q[0]).toFixed(1)},${Y(q[2]).toFixed(1)}`).join(' ')}" fill="${ROLE_FILL[e.role] || '#888'}" fill-opacity="0.85" stroke="#0c1114" stroke-width="0.8"><title>${esc(e.id)} · ${esc(e.def.name)}</title></polygon>`);
    }
    if (showLabels) {
      const m = e.def.enclosure ? e.toWorld([c[0] - sxe / 2 + 1.2, 0, c[2] + sze / 2 - 0.8]) : e.toWorld([c[0], 0, c[2]]);
      parts.push(`<text x="${X(m[0])}" y="${Y(m[2]) + 3}" font-size="${Math.max(7, Math.min(11, k * 1.1))}" text-anchor="middle" fill="#e8eef1">${esc(e.id)}</text>`);
    }
  }
  // scale bar
  const nice = [5, 10, 20, 50, 100, 200].find((m) => m * k > 80) || 200;
  const yb = H - 40;
  parts.push(`<line x1="20" y1="${yb}" x2="${20 + nice * k}" y2="${yb}" stroke="#e8eef1" stroke-width="2"/><text x="20" y="${yb - 6}" font-size="12" fill="#e8eef1">${nice} m</text>`);
  const leg = [['DC', '#ff8a3d'], ['AC ≤ 1 kV', '#2fbaff'], ['AC 1–52 kV', '#b08cff'], ['AC > 52 kV', '#ff6b8b'], ['data', '#4ee08a']];
  leg.forEach(([t, col], i) => parts.push(`<rect x="${140 + i * 110}" y="${yb - 5}" width="18" height="4" fill="${col}"/><text x="${162 + i * 110}" y="${yb}" font-size="12" fill="#c9d4d9">${t}</text>`));
  parts.push(`<text x="20" y="${H - 14}" font-size="13" fill="#93a4ad">${esc(model.name)} · top view · ${model.equipment.size} items</text>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Barlow, Arial, sans-serif">${parts.join('')}</svg>`;
}
