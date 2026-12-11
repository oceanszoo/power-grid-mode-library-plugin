/**
 * Small 3D models of sub-devices (racks, IGBT stacks, breakers, windings …),
 * shared by the equipment files. Every model is drawn around its own origin:
 * bottom centre, front towards +z. Sizes are in metres.
 */

const T = (ctx) => ctx.THREE;

/** Battery rack: frame, stacked battery modules, rack BMS (BMU) on top, switch box at the bottom. */
export function batteryRack(ctx, w, h, d, modules = 8) {
  for (const x of [-w / 2 + 0.025, w / 2 - 0.025]) for (const z of [-d / 2 + 0.025, d / 2 - 0.025]) ctx.box(0.05, h, 0.05, 'dark', x, h / 2, z);
  const swH = 0.28;
  const bmuH = 0.16;
  ctx.rbox(w - 0.08, swH, d - 0.08, 'dark', 0, swH / 2 + 0.02, 0, { r: 0.01 });
  ctx.box(0.06, 0.1, 0.02, 'red', w * 0.25, swH / 2 + 0.02, d / 2 - 0.03);
  const mh = (h - swH - bmuH - 0.12) / modules;
  for (let k = 0; k < modules; k++) {
    const y = swH + 0.06 + mh * (k + 0.5);
    ctx.rbox(w - 0.1, mh - 0.025, d - 0.1, 'module', 0, y, 0, { r: 0.008 });
    ctx.box(w * 0.5, mh * 0.35, 0.006, 'dark', -w * 0.12, y, d / 2 - 0.047);
    if (!ctx.low) {
      ctx.box(0.025, 0.025, 0.012, 'red', w / 2 - 0.12, y + mh * 0.18, d / 2 - 0.045);
      ctx.box(0.025, 0.025, 0.012, 'black', w / 2 - 0.12, y - mh * 0.18, d / 2 - 0.045);
    }
  }
  const yb = h - bmuH / 2 - 0.03;
  ctx.rbox(w - 0.08, bmuH, d - 0.08, 'dark', 0, yb, 0, { r: 0.01 });
  ctx.box(w * 0.3, bmuH * 0.5, 0.006, 'screenGreen', -w * 0.15, yb, d / 2 - 0.037);
  if (!ctx.low) for (let k = 0; k < 3; k++) ctx.box(0.015, 0.015, 0.008, 'led', w * 0.12 + k * 0.035, yb, d / 2 - 0.037);
  // series links between modules (copper) on the side
  if (ctx.high) ctx.box(0.02, h - swH - bmuH - 0.2, 0.03, 'copper', w / 2 - 0.06, swH + (h - swH - bmuH) / 2, d / 2 - 0.06);
}

/** Electronics cabinet with an open front: rows of modules, LEDs, a screen (BMS, controller, EMS server). */
export function electronicsCabinet(ctx, w, h, d, o = {}) {
  ctx.rbox(w, h, 0.03, 'dark', 0, h / 2, -d / 2 + 0.015, { r: 0.005 });
  for (const x of [-w / 2 + 0.015, w / 2 - 0.015]) ctx.box(0.03, h, d, 'dark', x, h / 2, 0);
  ctx.box(w, 0.04, d, 'dark', 0, h - 0.02, 0);
  ctx.box(w, 0.06, d, 'dark', 0, 0.03, 0);
  const rows = o.rows || 6;
  const top = o.screen ? h - 0.42 : h - 0.12;
  const rh = (top - 0.16) / rows;
  for (let k = 0; k < rows; k++) {
    const y = 0.12 + rh * (k + 0.5);
    ctx.box(w - 0.08, rh * 0.8, d - 0.1, o.moduleMat || 'darkSteel', 0, y, -0.02);
    ctx.box(w - 0.1, rh * 0.55, 0.005, k % 3 === 1 ? 'pcb' : 'black', 0, y, d / 2 - 0.07);
    if (!ctx.low) for (let j = 0; j < 4; j++) ctx.box(0.012, 0.012, 0.008, j % 2 ? 'led' : 'screenGreen', -w / 2 + 0.08 + j * 0.03, y + rh * 0.2, d / 2 - 0.065);
  }
  if (o.screen) {
    ctx.rbox(w * 0.7, 0.26, 0.03, 'dark', 0, h - 0.24, d / 2 - 0.06, { r: 0.008 });
    ctx.box(w * 0.62, 0.2, 0.006, 'screen', 0, h - 0.24, d / 2 - 0.042);
  }
}

/** DC switch-disconnector with fuses (front +z). */
export function dcSwitch(ctx, w, h, d) {
  ctx.rbox(w, h * 0.45, d, 'dark', 0, h * 0.55, 0, { r: 0.01 });
  ctx.cyl(0.05, 0.05, 0.03, 'black', 0, h * 0.62, d / 2 + 0.015, { rx: Math.PI / 2, seg: 16 });
  ctx.box(0.16, 0.03, 0.03, 'red', 0, h * 0.62, d / 2 + 0.04);
  for (const x of [-w * 0.25, w * 0.25]) {
    ctx.cyl(0.035, 0.035, h * 0.28, 'porcelainWhite', x, h * 0.18, 0, { seg: 12 });
    for (const y of [0.03, h * 0.33]) ctx.box(0.07, 0.025, 0.05, 'copper', x, y, 0);
  }
  ctx.box(0.03, h * 0.3, 0.03, 'cableDC', -w * 0.25, h * 0.92, -d * 0.2);
}

/** DC-link capacitor bank: film capacitors on a plate with laminated busbars. */
export function capacitorBank(ctx, w, h, d, n = 3) {
  ctx.box(w, 0.03, d, 'darkSteel', 0, 0.015, 0);
  const rows = 2;
  const r = Math.min(w / (n * 2.3), d / (rows * 2.3));
  for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) {
    const x = -w / 2 + (i + 0.5) * (w / n);
    const z = -d / 2 + (j + 0.5) * (d / rows);
    ctx.cyl(r, r, h - 0.1, 'capacitor', x, 0.03 + (h - 0.1) / 2, z, { seg: 18 });
    ctx.cyl(r * 0.96, r * 0.96, 0.02, 'steel', x, h - 0.06, z, { seg: 18 });
  }
  ctx.box(w * 0.96, 0.012, d * 0.9, 'copper', 0, h - 0.04, 0);
  ctx.box(w * 0.96, 0.006, d * 0.9, 'black', 0, h - 0.03, 0);
  ctx.box(w * 0.96, 0.012, d * 0.9, 'copper', 0, h - 0.02, 0);
}

/** IGBT stack: heat sink with fins, IGBT modules, gate drivers and laminated busbar. */
export function igbtStack(ctx, w, h, d, legs = 3) {
  const lw = w / legs;
  for (let i = 0; i < legs; i++) {
    const x = -w / 2 + lw * (i + 0.5);
    // heat sink: base plate + fins behind
    ctx.box(lw - 0.03, h * 0.86, 0.03, 'heatsink', x, h * 0.45, -d / 2 + 0.25);
    const nf = ctx.high ? 9 : 5;
    ctx.row(nf, 0.006, h * 0.86, 0.2, 'heatsink', x - (lw - 0.06) / 2, h * 0.45, -d / 2 + 0.12, [(lw - 0.06) / (nf - 1), 0, 0]);
    // two IGBT modules per leg (upper and lower switch)
    for (const y of [h * 0.68, h * 0.28]) {
      ctx.rbox(lw * 0.62, h * 0.24, 0.05, 'dark', x, y, -d / 2 + 0.29, { r: 0.006 });
      if (!ctx.low) for (const dx of [-0.25, 0, 0.25]) ctx.cyl(0.012, 0.012, 0.025, 'copper', x + dx * lw * 0.6, y + h * 0.06, -d / 2 + 0.325, { rx: Math.PI / 2, seg: 8 });
      ctx.box(lw * 0.5, h * 0.12, 0.012, 'pcb', x, y - h * 0.05, -d / 2 + 0.33);
    }
    // phase output bar
    ctx.box(0.04, h * 0.16, 0.02, 'copper', x, h * 0.92, -d / 2 + 0.3);
  }
  // laminated DC busbar across the legs
  ctx.box(w - 0.04, 0.012, 0.12, 'copper', 0, h * 0.49, -d / 2 + 0.36);
  ctx.box(w - 0.04, 0.012, 0.12, 'copper', 0, h * 0.47, -d / 2 + 0.36);
}

/** Three-phase iron-core reactor (LCL filter, SVG connection reactor). */
export function reactor3(ctx, w, h, d, o = {}) {
  ctx.box(w, 0.06, d, 'darkSteel', 0, 0.03, 0);
  const pitch = w / 3;
  const coreW = pitch * 0.32;
  ctx.box(w * 0.92, h * 0.1, coreW, 'laminate', 0, 0.06 + h * 0.05, 0);
  ctx.box(w * 0.92, h * 0.1, coreW, 'laminate', 0, h - h * 0.05, 0);
  for (let i = 0; i < 3; i++) {
    const x = -w / 2 + pitch * (i + 0.5);
    ctx.box(coreW, h * 0.8, coreW, 'laminate', x, h / 2 + 0.03, 0);
    const r = Math.min(pitch * 0.46, d * 0.46);
    ctx.lathe([[coreW * 0.75, 0], [r, 0], [r, h * 0.7], [coreW * 0.75, h * 0.7], [coreW * 0.75, 0]], o.coil || 'winding', x, 0.06 + h * 0.13, 0, { seg: 24 });
  }
  if (o.caps) {
    // filter capacitors in front
    for (let i = 0; i < 3; i++) ctx.cyl(0.05, 0.05, h * 0.35, 'capacitor', -w / 2 + pitch * (i + 0.5), 0.06 + h * 0.175, d / 2 + 0.07, { seg: 14 });
  }
}

/** Air circuit breaker (low voltage), front +z. */
export function airBreaker(ctx, w, h, d) {
  ctx.rbox(w, h * 0.7, d * 0.8, 'dark', 0, h * 0.4, -d * 0.1, { r: 0.012 });
  ctx.rbox(w * 0.8, h * 0.45, 0.03, 'black', 0, h * 0.42, d * 0.3 + 0.015, { r: 0.008 });
  ctx.box(0.06, 0.1, 0.03, 'yellow', -w * 0.2, h * 0.5, d * 0.3 + 0.04);
  ctx.box(0.05, 0.05, 0.02, 'red', w * 0.2, h * 0.55, d * 0.3 + 0.035);
  ctx.box(0.05, 0.05, 0.02, 'screenGreen', w * 0.2, h * 0.4, d * 0.3 + 0.035);
  for (const x of [-w * 0.3, 0, w * 0.3]) for (const y of [h * 0.18, h * 0.66]) ctx.box(0.05, 0.03, d * 0.4, 'copper', x, y, -d * 0.55);
}

/** Cooling fans in a row (front +z), with a fan shroud. */
export function fanUnit(ctx, w, h, d, n = 2) {
  ctx.rbox(w, h, d, 'dark', 0, h / 2, 0, { r: 0.01 });
  const r = Math.min(w / n, h) * 0.38;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i + 0.5) * (w / n);
    ctx.cyl(r, r, 0.02, 'vent', x, h / 2, d / 2 + 0.01, { rx: Math.PI / 2, seg: 20 });
    ctx.cyl(r * 0.25, r * 0.25, 0.03, 'black', x, h / 2, d / 2 + 0.02, { rx: Math.PI / 2, seg: 12 });
  }
}

/** Withdrawable vacuum circuit breaker on its truck (MV), front +z. */
export function vcbTruck(ctx, w, h, d) {
  ctx.box(w, 0.06, d, 'darkSteel', 0, 0.09, 0);
  for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) for (const z of [-d / 2 + 0.08, d / 2 - 0.08]) ctx.cyl(0.05, 0.05, 0.04, 'black', x, 0.05, z, { rz: Math.PI / 2, seg: 14 });
  // operating mechanism in front
  ctx.rbox(w, h * 0.42, 0.18, 'dark', 0, 0.12 + h * 0.21, d / 2 - 0.09, { r: 0.01 });
  ctx.box(0.05, 0.05, 0.02, 'screenGreen', -w * 0.25, 0.12 + h * 0.3, d / 2 + 0.005);
  ctx.box(0.05, 0.05, 0.02, 'red', -w * 0.1, 0.12 + h * 0.3, d / 2 + 0.005);
  ctx.box(w * 0.3, 0.06, 0.01, 'porcelainWhite', w * 0.15, 0.12 + h * 0.15, d / 2 + 0.001);
  // three vacuum interrupter poles in epoxy, with contact arms to the back
  for (let i = 0; i < 3; i++) {
    const x = -w / 2 + (i + 0.5) * (w / 3);
    ctx.cyl(0.055, 0.06, h * 0.55, 'epoxy', x, 0.12 + h * 0.42 + h * 0.275, -0.02, { seg: 16 });
    for (const y of [0.12 + h * 0.55, 0.12 + h * 0.88]) {
      ctx.cyl(0.02, 0.02, d * 0.5, 'copper', x, y, -d * 0.27, { rx: Math.PI / 2, seg: 10 });
      ctx.cyl(0.035, 0.035, 0.05, 'epoxy', x, y, -d / 2 + 0.03, { rx: Math.PI / 2, seg: 12 });
    }
  }
}

/** Three ring current transformers on vertical conductors. */
export function ctSet(ctx, w, h, d) {
  const g = T(ctx);
  for (let i = 0; i < 3; i++) {
    const x = -w / 2 + (i + 0.5) * (w / 3);
    ctx.cyl(0.018, 0.018, h, 'copper', x, h / 2, 0, { seg: 10 });
    ctx.mesh(new g.TorusGeometry(Math.min(w / 8, d / 3), Math.min(w / 18, 0.035), 8, ctx.seg(20)), 'epoxy', x, h * 0.55, 0, { rx: Math.PI / 2 });
  }
}

/** Protection relay (numerical relay) with display and LEDs, front +z. */
export function relayUnit(ctx, w, h, d) {
  ctx.rbox(w, h, d, 'dark', 0, h / 2, 0, { r: 0.008 });
  ctx.box(w * 0.6, h * 0.35, 0.005, 'screenGreen', -w * 0.08, h * 0.65, d / 2 + 0.002);
  if (!ctx.low) for (let k = 0; k < 6; k++) ctx.box(0.01, 0.01, 0.006, k < 2 ? 'led' : 'red', w * 0.36, h * 0.85 - k * h * 0.11, d / 2 + 0.003);
  for (let k = 0; k < 4; k++) ctx.box(0.025, 0.02, 0.008, 'black', -w * 0.3 + k * w * 0.18, h * 0.22, d / 2 + 0.004);
}

/** Three voltage transformers (epoxy) with fuses. */
export function vtSet(ctx, w, h, d) {
  for (let i = 0; i < 3; i++) {
    const x = -w / 2 + (i + 0.5) * (w / 3);
    ctx.rbox(w / 3 - 0.06, h * 0.6, d, 'epoxy', x, h * 0.3, 0, { r: 0.02 });
    ctx.cyl(0.025, 0.025, h * 0.3, 'porcelainWhite', x, h * 0.75, 0, { seg: 10 });
  }
}

/** Three-phase busbar along z (length L), with epoxy supports. */
export function busbar3(ctx, w, h, L) {
  for (let i = 0; i < 3; i++) ctx.box(0.012, h * 0.5, L, 'copper', -w / 2 + (i + 0.5) * (w / 3), h * 0.5, 0);
  const n = Math.max(2, Math.round(L / 1.4));
  for (let k = 0; k < n; k++) {
    const z = -L / 2 + (k + 0.5) * (L / n);
    ctx.box(w, 0.04, 0.06, 'epoxy', 0, h * 0.2, z);
    for (let i = 0; i < 3; i++) ctx.cyl(0.015, 0.02, h * 0.15, 'epoxy', -w / 2 + (i + 0.5) * (w / 3), h * 0.27, z, { seg: 8 });
  }
}

/** Three-limb transformer core (laminated steel) with clamps. Limbs along z at -pitch, 0, +pitch. */
export function core3(ctx, limbW, h, pitch) {
  const yoke = limbW * 1.1;
  ctx.box(limbW, yoke, pitch * 2 + limbW * 1.6, 'laminate', 0, yoke / 2, 0);
  ctx.box(limbW, yoke, pitch * 2 + limbW * 1.6, 'laminate', 0, h - yoke / 2, 0);
  for (const z of [-pitch, 0, pitch]) ctx.box(limbW, h - 2 * yoke, limbW, 'laminate', 0, h / 2, z);
  if (!ctx.low) for (const y of [yoke / 2, h - yoke / 2]) for (const sx of [-1, 1]) ctx.box(0.03, yoke * 1.1, pitch * 2 + limbW * 1.7, 'dark', sx * (limbW / 2 + 0.02), y, 0);
}

/** One winding (hollow cylinder) around a vertical axis. */
export function winding(ctx, rIn, rOut, h, mat = 'winding') {
  ctx.lathe([[rIn, 0], [rOut, 0], [rOut, h], [rIn, h], [rIn, 0]], mat, 0, 0, 0, { seg: 28 });
  if (!ctx.low) for (const y of [0.01, h - 0.01]) ctx.lathe([[rIn * 0.98, 0], [rOut * 1.02, 0], [rOut * 1.02, 0.02], [rIn * 0.98, 0.02], [rIn * 0.98, 0]], 'pressboard', 0, y - 0.01, 0, { seg: 28 });
}

/** Radiator bank: fins along z (length L), headers top and bottom. */
export function radiatorBank(ctx, w, h, L, fins = 16) {
  const n = ctx.high ? fins : Math.max(6, Math.round(fins / 2));
  ctx.row(n, w, h * 0.82, 0.018, 'tank', 0, h * 0.5, -L / 2 + L / n / 2, [0, 0, L / n]);
  for (const y of [h * 0.06, h * 0.94]) ctx.box(w * 0.4, 0.07, L, 'tank', 0, y, 0);
}

/** Conservator (oil expansion tank) with Buchholz relay and breather, axis along x; cylinder centre at height lift. */
export function conservator(ctx, r, len, lift = 1.5 * r) {
  ctx.cyl(r, r, len, 'tank', 0, lift, 0, { rz: Math.PI / 2, seg: 24 });
  const sh = Math.max(0.05, lift - r * 0.9);
  for (const x of [-len * 0.3, len * 0.3]) ctx.box(0.06, sh, 0.06, 'tank', x, sh / 2, 0);
  ctx.box(r * 0.6, r * 0.5, r * 0.5, 'dark', len * 0.15, sh * 0.5, r * 0.5);
  ctx.cyl(r * 0.25, r * 0.25, r * 1.2, 'glass', -len * 0.42, lift - r * 1.1, r * 0.9, { seg: 12 });
}

/** Tap changer: drive mechanism cabinet with a shaft to the tank top. */
export function tapChanger(ctx, w, h, d) {
  ctx.rbox(w, h * 0.45, d, 'dark', 0, h * 0.25, 0, { r: 0.01 });
  ctx.box(w * 0.4, h * 0.08, 0.006, 'porcelainWhite', 0, h * 0.35, d / 2 + 0.002);
  ctx.cyl(0.02, 0.02, h * 0.5, 'steel', 0, h * 0.72, -d * 0.2, { seg: 8 });
  ctx.cyl(d * 0.35, d * 0.35, h * 0.1, 'tank', 0, h * 0.95, -d * 0.2, { seg: 16 });
}

/** Fuse row (n fuses on a base), along x. */
export function fuseRow(ctx, w, h, d, n) {
  ctx.box(w, 0.03, d, 'darkSteel', 0, 0.015, 0);
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i + 0.5) * (w / n);
    for (const y of [0.05, h - 0.03]) ctx.box(0.05, 0.025, d * 0.7, 'copper', x, y, 0);
    ctx.cyl(0.025, 0.025, h - 0.1, 'porcelainWhite', x, h / 2, 0, { seg: 12 });
  }
}

/** Network switch / router: a 1U box with ports. */
export function networkBox(ctx, w, h, d) {
  ctx.rbox(w, h, d, 'darkSteel', 0, h / 2, 0, { r: 0.004 });
  if (!ctx.low) for (let k = 0; k < 8; k++) ctx.box(0.025, h * 0.4, 0.006, k % 3 ? 'black' : 'led', -w * 0.4 + k * w * 0.1, h / 2, d / 2 + 0.002);
}

/** UPS cabinet with battery shelves. */
export function upsCabinet(ctx, w, h, d) {
  ctx.rbox(w, h, d, 'dark', 0, h / 2, 0, { r: 0.01 });
  for (let k = 0; k < 3; k++) ctx.box(w - 0.08, h * 0.16, 0.01, 'black', 0, h * 0.18 + k * h * 0.2, d / 2 + 0.004);
  ctx.box(w * 0.4, h * 0.08, 0.006, 'screen', 0, h * 0.85, d / 2 + 0.004);
}

/** GPS / time-sync antenna on a short mast. */
export function gpsAntenna(ctx, h) {
  ctx.cyl(0.02, 0.025, h, 'steel', 0, h / 2, 0, { seg: 8 });
  ctx.lathe([[0.001, 0], [0.06, 0], [0.06, 0.04], [0.04, 0.08], [0.001, 0.09]], 'porcelainWhite', 0, h, 0, { seg: 16 });
}

/** Surge arrester (polymer housing) with a counter. */
export function surgeArrester(ctx, h) {
  ctx.box(0.2, 0.05, 0.2, 'galvanized', 0, 0.025, 0);
  ctx.bushing(h - 0.1, 0.04, 0.09, Math.max(4, Math.round(h * 6)), 'polymer', 0, 0.05, 0);
  ctx.box(0.08, 0.1, 0.05, 'dark', 0.12, 0.2, 0);
}

/** Line disconnector (two posts and a blade), along z, with an earthing blade. */
export function disconnector(ctx, span, h) {
  for (const z of [-span / 2, span / 2]) {
    ctx.box(0.25, 0.06, 0.25, 'galvanized', 0, 0.03, z);
    ctx.bushing(h * 0.7, 0.04, 0.09, 5, 'insulatorGrey', 0, 0.06, z);
  }
  ctx.box(0.04, 0.04, span, 'copper', 0, h * 0.78, 0);
  ctx.box(0.15, 0.25, 0.15, 'dark', 0, 0.15, 0);
  ctx.box(0.03, h * 0.5, 0.03, 'red', 0.2, h * 0.3, span / 2);
}

/** Insulator string hanging down from y = h (length l). */
export function insulatorString(ctx, l, discs) {
  ctx.bushing(l, 0.025, 0.1, discs, 'insulatorGrey', 0, 0, 0);
  ctx.box(0.06, 0.06, 0.06, 'galvanized', 0, l, 0);
}
