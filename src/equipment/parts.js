/**
 * Drawing helpers shared by several equipment types.
 */
import * as THREE from 'three';

const m4 = () => new THREE.Matrix4();

/**
 * Oil transformer body: tank, cover, radiators, HV and LV bushings, conservator.
 * Local origin on the ground at the center. Returns key heights and bushing positions.
 * @param {import('../three/Builder.js').Builder} ctx
 * @param {object} o { s (scale), hvKV, lvGroups: number[] (z centers), hvZ, padY, small, tankMat }
 */
export function transformerBody(ctx, o) {
  const s = o.s;
  const y0 = o.padY ?? 0.2;
  const W = 1.4 * s;
  const D = 2.6 * s * (o.depthK ?? 1);
  const H = 1.7 * s;
  const tank = o.tankMat || (ctx.low ? 'lowTank' : 'tank');
  const top = y0 + H;
  ctx.rbox(W, H, D, tank, 0, y0 + H / 2, 0, { r: 0.04 * s });
  const hvH = 0.35 + o.hvKV * 0.015;
  const lvH = 0.3 * Math.max(0.6, s);
  const hvPos = [];
  const lvPos = [];
  const hvZ = o.hvZ || [-0.6 * s, 0, 0.6 * s];
  const lvZ = [];
  for (const zc of o.lvGroups) for (const dz of [-0.23 * s, 0, 0.23 * s]) lvZ.push(zc + dz);
  if (ctx.low) {
    // radiators as two blocks, simple bushings
    if (!o.small) for (const sx of [-1, 1]) ctx.box(0.4 * s, 1.25 * H / 1.7, D * 0.88, tank, sx * (W / 2 + 0.22 * s), y0 + H * 0.52, 0);
    for (const z of hvZ) ctx.cyl(0.07, 0.09, hvH, 'porcelainBrown', 0.35 * s, top + hvH / 2, z, { seg: 6 });
    if (!o.small) ctx.cyl(0.2 * s, 0.2 * s, 1.2 * s, tank, 0, top + 0.75 * s, D / 2 - 0.15 * s, { rz: Math.PI / 2, seg: 8 });
  } else {
    ctx.rbox(W + 0.1 * s, 0.06 * s, D + 0.1 * s, tank, 0, top + 0.03 * s, 0, { r: 0.02 });
    // stiffening ribs
    for (const zz of [-0.35 * D, 0, 0.35 * D]) for (const sx of [-1, 1]) ctx.box(0.04 * s, H * 0.94, 0.08 * s, tank, sx * (W / 2 + 0.01), y0 + H / 2, zz);
    if (!o.small) {
      // radiators: fins on both long sides
      const nFin = ctx.high ? Math.round(24 * (D / (2.6 * s))) : Math.round(12 * (D / (2.6 * s)));
      const finT = ctx.high ? 0.018 * s : 0.035 * s;
      const fins = [];
      const span = D * 0.88;
      for (const sx of [-1, 1]) for (let j = 0; j < nFin; j++) fins.push(m4().makeTranslation(sx * (W / 2 + 0.25 * s), y0 + H * 0.52, -span / 2 + (j + 0.5) * (span / nFin)));
      ctx.instanced(new THREE.BoxGeometry(0.4 * s, H * 0.72, finT), tank, fins);
      for (const sx of [-1, 1]) for (const yy of [y0 + H * 0.9, y0 + H * 0.15]) ctx.box(0.4 * s, 0.07 * s, span, tank, sx * (W / 2 + 0.25 * s), yy, 0);
      // conservator at the back end
      const cy = top + 0.75 * s;
      const cz = D / 2 - 0.15 * s;
      ctx.cyl(0.2 * s, 0.2 * s, 1.2 * s, tank, 0, cy, cz, { rz: Math.PI / 2, seg: 24 });
      for (const dx of [-0.4 * s, 0.4 * s]) ctx.box(0.06 * s, 0.75 * s, 0.06 * s, tank, dx, top + 0.38 * s, cz);
      if (ctx.high) {
        // Buchholz pipe and relay, breather
        ctx.pipe([[0.3 * s, cy - 0.15 * s, cz], [0.3 * s, top + 0.05, cz - 0.25 * s]], 0.03 * s, tank);
        ctx.box(0.12 * s, 0.1 * s, 0.1 * s, 'dark', 0.3 * s, top + 0.35 * s, cz - 0.12 * s);
        ctx.cyl(0.05 * s, 0.05 * s, 0.25 * s, 'glass', -0.62 * s, cy - 0.3 * s, cz, { seg: 12 });
      }
    }
    const rk = Math.max(0.6, Math.min(1, s)) * Math.max(1, s * 0.7);
    for (const z of hvZ) {
      ctx.bushing(hvH, 0.06 * rk, 0.12 * rk, Math.max(4, Math.round(hvH * 9)), 'porcelainBrown', 0.35 * s, top, z);
      hvPos.push([0.35 * s, top + hvH, z]);
    }
    for (const z of lvZ) {
      ctx.bushing(lvH, 0.06 * rk, 0.1 * rk, 2, 'porcelainWhite', -0.3 * s, top, z);
      lvPos.push([-0.3 * s, top + lvH, z]);
    }
    if (ctx.high) {
      // tap changer handle box, thermometer box, drain valve, grounding pads, lifting lugs
      ctx.rbox(0.25 * s, 0.3 * s, 0.05, 'dark', W / 2 + 0.03, y0 + H * 0.75, -D / 2 + 0.25 * s);
      ctx.rbox(0.2 * s, 0.25 * s, 0.06, 'dark', -W / 2 - 0.03, y0 + H * 0.7, D / 2 - 0.3 * s);
      ctx.cyl(0.04, 0.04, 0.12, 'steel', -W / 2 - 0.06, y0 + 0.15, -D / 2 + 0.3 * s, { rz: Math.PI / 2, seg: 12 });
      for (const sz of [-1, 1]) ctx.box(0.1, 0.12, 0.04, 'copper', sz * W * 0.3, y0 + 0.12, D / 2 + 0.02);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) ctx.box(0.06 * s, 0.12 * s, 0.03 * s, tank, sx * W * 0.4, top + 0.09 * s, sz * (D / 2 + 0.03));
    }
  }
  return { top, hvH, lvH, W, D, H, hvPos, lvPos };
}

/**
 * Lattice steel tower or column, from y = 0 to h. Base half-width b, top half-width t.
 */
export function lattice(ctx, x, z, h, b, t, o = {}) {
  const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const P = (s, y) => [x + s[0] * (b + ((t - b) * y) / h), y, z + s[1] * (b + ((t - b) * y) / h)];
  const mat = o.mat || 'galvanized';
  const sq = { square: true };
  for (const s of legs) ctx.bar(P(s, 0), P(s, h), 0.1 * (o.k || 1), mat, sq);
  const panels = ctx.low ? 0 : Math.max(3, Math.round(h / (ctx.high ? 2 : 3)));
  for (let k = 0; k < panels; k++) {
    const y0 = (k * h) / panels;
    const y1 = ((k + 1) * h) / panels;
    for (let j = 0; j < 4; j++) {
      const s1 = legs[j];
      const s2 = legs[(j + 1) % 4];
      ctx.bar(P(s1, y1), P(s2, y1), 0.05, mat, sq);
      ctx.bar(P(s1, y0), P(s2, y1), 0.04, mat, sq);
    }
  }
}

/** Front of a cabinet with n door leaves on the face x = fx (facing -x when dir = -1). */
export function cabinetDoors(ctx, o) {
  const { fx, dir, y, h, z0, z1, n } = o;
  const w = (z1 - z0) / n;
  const out = [];
  for (let k = 0; k < n; k++) {
    const zc = z0 + w * (k + 0.5);
    const g = ctx.group(fx, y, zc, dir < 0 ? -Math.PI / 2 : Math.PI / 2);
    // in the group, +Z points out of the face
    ctx.rbox(w - 0.03, h, 0.03, ctx.low ? 'lowGrey' : 'cabinetDoor', 0, 0, 0.015, { parent: g, r: 0.008 });
    if (!ctx.low && o.vents !== false) {
      ctx.box(w * 0.6, 0.34, 0.006, 'vent', 0, h * 0.3, 0.033, { parent: g, uv: [1, 3] });
      ctx.box(w * 0.6, 0.34, 0.006, 'vent', 0, -h * 0.32, 0.033, { parent: g, uv: [1, 3] });
    }
    ctx.handle(w / 2 - 0.08, 0, 0.03, { parent: g });
    out.push(g);
  }
  return out;
}
