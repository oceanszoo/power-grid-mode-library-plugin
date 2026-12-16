/**
 * Small 3D models of sub-devices (racks, IGBT stacks, breakers, windings …),
 * shared by the equipment files. Every model is drawn around its own origin:
 * bottom center, front towards +z. Sizes are in meters.
 *
 * Detail follows the builder level: "low" keeps the main shapes, "medium"
 * adds the pieces you would point at in a lecture (terminals, handles, fuses,
 * sensors), "high" adds small parts (bolts, boards, plates, fibers).
 * Each model names its pieces with ctx.mark(name, x, y, z): sub-device
 * close-ups show these names as callouts.
 */

const T = (ctx) => ctx.THREE;
const PHASE_MATS = ['phaseA', 'phaseB', 'phaseC'];
const TAU = Math.PI * 2;

/** Ring (torus); by default in the xy plane (axis z). */
function torus(ctx, R, r, mat, x, y, z, o = {}) {
  return ctx.mesh(new (T(ctx)).TorusGeometry(R, r, Math.max(4, ctx.seg(o.rs || 8)), ctx.seg(o.ts || 24)), mat, x, y, z, o);
}

/** Small rating plate (text) facing +z; only at the high level. */
function ratingPlate(ctx, lines, w, h, x, y, z, ry = 0) {
  if (!ctx.high || !lines || !lines.length) return null;
  return ctx.plate(lines, w, h, x, y, z, ry, { bg: '#e9ebe8', fg: '#1d2329' });
}

/** Battery rack: frame, stacked battery modules, rack BMS (BMU) on top, switch box at the bottom. */
export function batteryRack(ctx, w, h, d, modules = 8, o = {}) {
  const fz = d / 2;
  for (const x of [-w / 2 + 0.025, w / 2 - 0.025]) for (const z of [-d / 2 + 0.025, d / 2 - 0.025]) ctx.box(0.05, h, 0.05, 'dark', x, h / 2, z);
  if (!ctx.low) for (const z of [-d / 2 + 0.025, d / 2 - 0.025]) {
    ctx.box(w, 0.05, 0.05, 'dark', 0, 0.025, z);
    ctx.box(w, 0.04, 0.05, 'dark', 0, h - 0.02, z);
  }
  ctx.mark('Rack frame', -w / 2 + 0.025, h * 0.45, fz);
  const swH = 0.28;
  const bmuH = 0.16;
  // switch box (high-voltage box): fuse, two contactors, current sensor, isolator
  const ys = swH / 2 + 0.02;
  ctx.rbox(w - 0.08, swH, d - 0.08, 'dark', 0, ys, 0, { r: 0.01 });
  ctx.box(0.06, 0.1, 0.02, 'red', w * 0.25, ys, fz - 0.03);
  if (!ctx.low) {
    ctx.cyl(0.022, 0.022, 0.1, 'porcelainWhite', -w * 0.3, ys + 0.02, fz - 0.07, { rz: Math.PI / 2, seg: 10 });
    for (const dx of [-0.055, 0.055]) ctx.box(0.02, 0.05, 0.03, 'copper', -w * 0.3 + dx, ys + 0.02, fz - 0.07);
    for (const x of [-w * 0.1, w * 0.06]) {
      ctx.box(0.07, 0.11, 0.05, 'black', x, ys + 0.01, fz - 0.07);
      ctx.box(0.05, 0.02, 0.006, 'terminal', x, ys + 0.045, fz - 0.044);
    }
    torus(ctx, 0.022, 0.01, 'darkSteel', w * 0.37, ys + 0.03, fz - 0.06);
    // DC+ / DC− cables out of the back
    ctx.cyl(0.022, 0.022, 0.12, 'cableDC', w * 0.28, 0.1, -d / 2 - 0.03, { rx: Math.PI / 2, seg: 10 });
    ctx.cyl(0.022, 0.022, 0.12, 'black', w * 0.38, 0.1, -d / 2 - 0.03, { rx: Math.PI / 2, seg: 10 });
  }
  ctx.mark('Switch box: fuse, contactors, current sensor', -w * 0.02, ys, fz - 0.04);
  const mh = (h - swH - bmuH - 0.12) / modules;
  const y0 = swH + 0.06;
  const kMid = Math.floor(modules / 2);
  for (let k = 0; k < modules; k++) {
    const y = y0 + mh * (k + 0.5);
    ctx.rbox(w - 0.1, mh - 0.025, d - 0.1, 'module', 0, y, 0, { r: 0.008 });
    ctx.box(w * 0.5, mh * 0.35, 0.006, 'dark', -w * 0.12, y, fz - 0.047);
    if (!ctx.low) {
      ctx.box(0.025, 0.025, 0.012, 'red', w / 2 - 0.12, y + mh * 0.18, fz - 0.045);
      ctx.box(0.025, 0.025, 0.012, 'black', w / 2 - 0.12, y - mh * 0.18, fz - 0.045);
      // handles, BMS connector, series link to the next module
      ctx.box(0.018, mh * 0.45, 0.02, 'handle', -w / 2 + 0.075, y, fz - 0.04);
      ctx.box(0.03, 0.02, 0.012, 'terminal', w * 0.13 + 0.03, y + mh * 0.12, fz - 0.045);
      if (k < modules - 1) ctx.box(0.012, mh * 0.64, 0.006, 'copper', w / 2 - 0.12, y + mh * 0.5, fz - 0.036);
    }
    if (ctx.high) {
      ctx.box(w * 0.12, mh * 0.2, 0.003, 'dial', -w * 0.3, y + mh * 0.05, fz - 0.0425);
      ctx.row(4, w * 0.05, 0.004, 0.004, 'black', -w * 0.18, y - mh * 0.09, fz - 0.042, [w * 0.065, 0, 0]);
    }
    if (k === kMid) {
      ctx.mark(o.cells ? `Battery module (${o.cells} cells)` : 'Battery module', -w * 0.12, y, fz - 0.04);
      ctx.mark('Module terminals and series link', w / 2 - 0.12, y + mh * 0.5, fz - 0.03);
    }
  }
  if (!ctx.low) ctx.box(0.008, mh * modules, 0.008, 'black', -w / 2 + 0.1, y0 + (mh * modules) / 2, fz - 0.034);
  ctx.mark('Daisy-chain BMS cable', -w / 2 + 0.1, y0 + mh * 1.5, fz - 0.03);
  const yb = h - bmuH / 2 - 0.03;
  ctx.rbox(w - 0.08, bmuH, d - 0.08, 'dark', 0, yb, 0, { r: 0.01 });
  ctx.box(w * 0.3, bmuH * 0.5, 0.006, 'screenGreen', -w * 0.15, yb, fz - 0.037);
  if (!ctx.low) {
    for (let k = 0; k < 3; k++) ctx.box(0.015, 0.015, 0.008, k === 2 ? 'ledAmber' : 'led', w * 0.12 + k * 0.035, yb + bmuH * 0.15, fz - 0.037);
    ctx.row(3, 0.03, 0.025, 0.015, 'terminal', w * 0.12, yb - bmuH * 0.22, fz - 0.035, [0.04, 0, 0]);
  }
  ctx.mark('Rack BMS unit (BMU)', -w * 0.15, yb, fz - 0.035);
  // series links between modules (copper) on the side
  if (ctx.high) ctx.box(0.02, h - swH - bmuH - 0.2, 0.03, 'copper', w / 2 - 0.06, swH + (h - swH - bmuH) / 2, fz - 0.06);
  ratingPlate(ctx, o.plate, w * 0.32, 0.05, w * 0.15, swH - 0.04, fz - 0.039);
}

/**
 * Electronics cabinet with an open front: rows of modules, LEDs, a screen
 * (BMS, controller, EMS server, chargers). o: { rows, screen, moduleMat,
 * names: callout per row (from the bottom), screenName, fiber }.
 */
export function electronicsCabinet(ctx, w, h, d, o = {}) {
  const fz = d / 2;
  ctx.rbox(w, h, 0.03, 'dark', 0, h / 2, -d / 2 + 0.015, { r: 0.005 });
  for (const x of [-w / 2 + 0.015, w / 2 - 0.015]) ctx.box(0.03, h, d, 'dark', x, h / 2, 0);
  ctx.box(w, 0.04, d, 'dark', 0, h - 0.02, 0);
  ctx.box(w, 0.06, d, 'dark', 0, 0.03, 0);
  const rows = o.rows || 6;
  const top = o.screen ? h - 0.42 : h - 0.12;
  const base = ctx.low ? 0.12 : 0.28;
  const rh = (top - base - 0.04) / rows;
  for (let k = 0; k < rows; k++) {
    const y = base + rh * (k + 0.5);
    ctx.box(w - 0.08, rh * 0.8, d - 0.1, o.moduleMat || 'darkSteel', 0, y, -0.02);
    ctx.box(w - 0.1, rh * 0.55, 0.005, k % 3 === 1 ? 'pcb' : 'black', 0, y, fz - 0.07);
    if (!ctx.low) {
      for (let j = 0; j < 4; j++) ctx.box(0.012, 0.012, 0.008, j % 2 ? 'led' : 'screenGreen', -w / 2 + 0.08 + j * 0.03, y + rh * 0.2, fz - 0.065);
      for (const sx of [-1, 1]) ctx.box(0.012, rh * 0.5, 0.02, 'handle', sx * (w / 2 - 0.06), y, fz - 0.06);
      ctx.row(3, 0.022, 0.016, 0.01, 'black', w * 0.1, y - rh * 0.12, fz - 0.066, [0.03, 0, 0]);
    }
    if (ctx.high && k % 3 === 1) ctx.row(4, 0.035, rh * 0.16, 0.006, 'black', -w * 0.22, y - rh * 0.06, fz - 0.064, [0.05, 0, 0]);
    if (o.names && o.names[k]) ctx.mark(o.names[k], -w * 0.05, y, fz - 0.06);
  }
  if (!ctx.low) {
    // DIN rail with terminal blocks and miniature circuit breakers, cable duct below
    ctx.box(w - 0.1, 0.05, 0.05, 'terminal', 0, 0.1, fz - 0.1);
    ctx.box(w - 0.1, 0.035, 0.01, 'steel', 0, 0.2, fz - 0.11);
    const nt = Math.max(6, Math.round((w * 0.55) / 0.016));
    ctx.row(nt, 0.012, 0.05, 0.05, 'terminal', -w / 2 + 0.07, 0.2, fz - 0.08, [(w * 0.55) / nt, 0, 0]);
    ctx.row(3, 0.018, 0.07, 0.05, 'porcelainWhite', w * 0.2, 0.2, fz - 0.08, [0.03, 0, 0]);
    if (o.fiber !== false) ctx.box(0.006, top - 0.12, 0.006, 'fiber', w * 0.36, (top + 0.12) / 2, fz - 0.052);
  }
  ctx.mark('Terminal blocks and breakers', -w * 0.15, 0.2, fz - 0.05);
  if (o.fiber !== false) ctx.mark('Fiber-optic links', w * 0.36, top * 0.6, fz - 0.05);
  if (o.screen) {
    ctx.rbox(w * 0.7, 0.26, 0.03, 'dark', 0, h - 0.24, fz - 0.06, { r: 0.008 });
    ctx.box(w * 0.62, 0.2, 0.006, 'screen', 0, h - 0.24, fz - 0.042);
    ctx.mark(o.screenName || 'Touch screen (HMI)', 0, h - 0.24, fz - 0.04);
  }
}

/** DC switch-disconnector with fuses (front +z). o.plate: rating plate lines. */
export function dcSwitch(ctx, w, h, d, o = {}) {
  const fz = d / 2;
  if (!ctx.low) ctx.box(w, h, 0.012, 'darkSteel', 0, h / 2, -d / 2 + 0.006);
  ctx.rbox(w, h * 0.45, d, 'dark', 0, h * 0.55, 0, { r: 0.01 });
  ctx.cyl(0.05, 0.05, 0.03, 'black', 0, h * 0.62, fz + 0.015, { rx: Math.PI / 2, seg: 16 });
  ctx.box(0.16, 0.03, 0.03, 'red', 0, h * 0.62, fz + 0.04);
  if (!ctx.low) {
    ctx.box(0.03, 0.018, 0.004, 'led', -0.09, h * 0.62 + 0.07, fz + 0.003);
    ctx.box(0.03, 0.018, 0.004, 'red', 0.09, h * 0.62 + 0.07, fz + 0.003);
    ctx.row(6, 0.006, 0.05, d * 0.7, 'black', -w * 0.3, h * 0.775 + 0.025, 0, [w * 0.12, 0, 0]);
    ctx.box(0.05, h * 0.2, d * 0.6, 'terminal', w / 2 + 0.025, h * 0.6, 0);
  }
  ctx.mark('Rotary handle (ON / OFF)', 0, h * 0.62, fz + 0.04);
  ctx.mark('Arc chutes', -w * 0.15, h * 0.8, 0);
  ctx.mark('Auxiliary contacts', w / 2 + 0.05, h * 0.6, 0);
  for (const x of [-w * 0.25, w * 0.25]) {
    ctx.cyl(0.035, 0.035, h * 0.28, 'porcelainWhite', x, h * 0.18, 0, { seg: 12 });
    for (const y of [0.03, h * 0.33]) ctx.box(0.07, 0.025, 0.05, 'copper', x, y, 0);
    if (!ctx.low) {
      ctx.box(0.02, 0.02, 0.01, 'red', x, h * 0.2, 0.038);
      ctx.box(0.05, 0.03, 0.012, 'copper', x, h * 0.045, 0.03);
      ctx.cyl(0.018, 0.018, d * 0.45, x < 0 ? 'cableDC' : 'black', x, 0.03, -d * 0.25, { rx: Math.PI / 2, seg: 10 });
    }
  }
  ctx.mark('DC fuses (+ and −)', -w * 0.25, h * 0.18, 0.04);
  ctx.mark('Cable lugs', w * 0.25, 0.04, 0.04);
  ctx.box(0.03, h * 0.3, 0.03, 'cableDC', -w * 0.25, h * 0.92, -d * 0.2);
  ratingPlate(ctx, o.plate, w * 0.4, 0.06, w * 0.18, h * 0.45, fz + 0.002);
}

/** DC-link capacitor bank: film capacitors on a plate with laminated busbars. */
export function capacitorBank(ctx, w, h, d, n = 3, o = {}) {
  ctx.box(w, 0.03, d, 'darkSteel', 0, 0.015, 0);
  const rows = 2;
  const r = Math.min(w / (n * 2.3), d / (rows * 2.3));
  const ch = h - 0.1;
  for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) {
    const x = -w / 2 + (i + 0.5) * (w / n);
    const z = -d / 2 + (j + 0.5) * (d / rows);
    ctx.cyl(r, r, ch, 'capacitor', x, 0.03 + ch / 2, z, { seg: 18 });
    ctx.cyl(r * 0.96, r * 0.96, 0.02, 'steel', x, h - 0.06, z, { seg: 18 });
    if (!ctx.low) ctx.cyl(r * 1.01, r * 1.01, ch * 0.22, 'module', x, 0.03 + ch * 0.55, z, { seg: 18 });
  }
  const zf = -d / 2 + 1.5 * (d / rows) + r;
  ctx.mark('Film capacitor', -w / 2 + 0.5 * (w / n), 0.03 + ch * 0.35, zf);
  ctx.box(w * 0.96, 0.012, d * 0.9, 'copper', 0, h - 0.04, 0);
  ctx.box(w * 0.96, 0.006, d * 0.9, 'black', 0, h - 0.03, 0);
  ctx.box(w * 0.96, 0.012, d * 0.9, 'copper', 0, h - 0.02, 0);
  ctx.mark('Laminated busbar (DC+ / DC−, insulated)', 0, h - 0.03, d * 0.45);
  if (!ctx.low) {
    // busbar terminals bent down at the front, steel clamp band, discharge resistors
    ctx.box(0.06, 0.08, 0.012, 'copper', -w * 0.2, h - 0.08, d * 0.45 + 0.008);
    ctx.box(0.06, 0.08, 0.012, 'copper', w * 0.2, h - 0.07, d * 0.45 + 0.02);
    ctx.box(w * 0.96, 0.02, 0.008, 'steel', 0, 0.03 + ch * 0.3, zf + 0.004);
    for (const sx of [-1, 1]) ctx.box(0.08, 0.02, 0.02, 'porcelainWhite', sx * w * 0.3, h - 0.004, 0);
  }
  ctx.mark('Busbar terminals', w * 0.2, h - 0.08, d * 0.45 + 0.03);
  ctx.mark('Clamp band', w * 0.3, 0.03 + ch * 0.3, zf + 0.01);
  ctx.mark('Discharge resistors', -w * 0.3, h + 0.01, 0);
  ratingPlate(ctx, o.plate, w * 0.4, 0.05, 0, 0.015, d / 2 + 0.001);
}

/** IGBT stack: heat sink with fins, IGBT modules, gate drivers and laminated busbar. */
export function igbtStack(ctx, w, h, d, legs = 3) {
  const lw = w / legs;
  const zm = -d / 2 + 0.29;
  const xs = [];
  for (let i = 0; i < legs; i++) {
    const x = -w / 2 + lw * (i + 0.5);
    xs.push(x);
    // heat sink: base plate + fins behind
    ctx.box(lw - 0.03, h * 0.86, 0.03, 'heatsink', x, h * 0.45, -d / 2 + 0.25);
    const nf = ctx.high ? 9 : 5;
    ctx.row(nf, 0.006, h * 0.86, 0.2, 'heatsink', x - (lw - 0.06) / 2, h * 0.45, -d / 2 + 0.12, [(lw - 0.06) / (nf - 1), 0, 0]);
    // two IGBT modules per leg (upper and lower switch)
    for (const y of [h * 0.68, h * 0.28]) {
      ctx.rbox(lw * 0.62, h * 0.24, 0.05, 'dark', x, y, zm, { r: 0.006 });
      if (!ctx.low) {
        for (const dx of [-0.25, 0, 0.25]) ctx.cyl(0.012, 0.012, 0.025, 'copper', x + dx * lw * 0.6, y + h * 0.06, zm + 0.035, { rx: Math.PI / 2, seg: 8 });
        for (const dy of [-0.1, 0.1]) ctx.row(2, 0.012, 0.012, 0.006, 'steel', x - lw * 0.26, y + h * dy, zm + 0.028, [lw * 0.52, 0, 0]);
      }
      ctx.box(lw * 0.5, h * 0.12, 0.012, 'pcb', x, y - h * 0.05, zm + 0.04);
      if (ctx.high) {
        ctx.row(3, 0.02, 0.014, 0.006, 'black', x - lw * 0.16, y - h * 0.05, zm + 0.049, [lw * 0.12, 0, 0]);
        ctx.box(0.022, 0.018, 0.01, 'yellow', x + lw * 0.19, y - h * 0.05, zm + 0.05);
      }
    }
    // phase output bar with its current sensor
    ctx.box(0.04, h * 0.16, 0.02, 'copper', x, h * 0.92, zm + 0.01);
    if (!ctx.low) {
      ctx.box(0.08, 0.05, 0.05, 'dark', x, h * 0.88, zm + 0.01);
      ctx.box(0.006, h * 0.77, 0.006, 'fiber', x + lw * 0.27, h * 0.615, zm + 0.055);
      ctx.box(lw * 0.4, 0.05, 0.035, 'capacitor', x, h * 0.49 + 0.035, -d / 2 + 0.44);
    }
    if (ctx.high) ctx.plate(['UVW'[i] || String(i + 1)], 0.045, 0.035, x + 0.045, h * 0.97, zm + 0.021, 0, { bg: '#1d2329', fg: '#fff', center: true, border: false });
  }
  // laminated DC busbar across the legs
  ctx.box(w - 0.04, 0.012, 0.12, 'copper', 0, h * 0.49, -d / 2 + 0.36);
  ctx.box(w - 0.04, 0.012, 0.12, 'copper', 0, h * 0.47, -d / 2 + 0.36);
  if (!ctx.low) ctx.box(w - 0.02, 0.006, 0.13, 'black', 0, h * 0.48, -d / 2 + 0.36);
  const x1 = xs[Math.min(1, legs - 1)];
  const x2 = xs[legs - 1];
  ctx.mark('IGBT module (upper switch)', xs[0], h * 0.74, zm + 0.04);
  ctx.mark('IGBT module (lower switch)', xs[0], h * 0.34, zm + 0.04);
  ctx.mark('Gate driver board', x1, h * 0.63, zm + 0.05);
  ctx.mark('Heat sink fins', x2, h * 0.1, -d / 2 + 0.12);
  ctx.mark('Laminated DC busbar', -w * 0.38, h * 0.48, -d / 2 + 0.42);
  ctx.mark('Snubber capacitor', x1, h * 0.53, -d / 2 + 0.46);
  ctx.mark('Current sensor (Hall effect)', x2, h * 0.88, zm + 0.04);
  ctx.mark('Fiber-optic gate signals', xs[0] + lw * 0.27, h * 0.96, zm + 0.06);
}

/** Three-phase iron-core reactor (LCL filter, STATCOM connection reactor). */
export function reactor3(ctx, w, h, d, o = {}) {
  ctx.box(w, 0.06, d, 'darkSteel', 0, 0.03, 0);
  const pitch = w / 3;
  const coreW = pitch * 0.32;
  ctx.box(w * 0.92, h * 0.1, coreW, 'laminate', 0, 0.06 + h * 0.05, 0);
  ctx.box(w * 0.92, h * 0.1, coreW, 'laminate', 0, h - h * 0.05, 0);
  const r = Math.min(pitch * 0.46, d * 0.46);
  const cy = 0.06 + h * 0.13;
  const chh = h * 0.7;
  const xs = [];
  for (let i = 0; i < 3; i++) {
    const x = -w / 2 + pitch * (i + 0.5);
    xs.push(x);
    ctx.box(coreW, h * 0.8, coreW, 'laminate', x, h / 2 + 0.03, 0);
    ctx.lathe([[coreW * 0.75, 0], [r, 0], [r, chh], [coreW * 0.75, chh], [coreW * 0.75, 0]], o.coil || 'winding', x, cy, 0, { seg: 24 });
    if (!ctx.low) {
      for (const dx of [-0.4, 0.4]) ctx.box(0.03, 0.08, 0.015, 'copper', x + dx * r, cy + chh + 0.03, r * 0.6);
      for (let k = 1; k < 4; k++) ctx.lathe([[r * 0.999, 0], [r * 1.008, 0], [r * 1.008, 0.006], [r * 0.999, 0.006], [r * 0.999, 0]], 'darkSteel', x, cy + (chh * k) / 4, 0, { seg: 24 });
    }
    if (ctx.high) for (let a = 0; a < 8; a++) {
      const t = (a / 8) * TAU;
      ctx.box(0.012, chh * 0.96, 0.012, 'pressboard', x + Math.cos(t) * r, cy + chh / 2, Math.sin(t) * r);
    }
  }
  if (!ctx.low) {
    // core clamps on the yokes, tie rods, temperature sensor
    for (const y of [0.06 + h * 0.05, h - h * 0.05]) for (const sz of [-1, 1]) ctx.box(w * 0.95, h * 0.09, 0.02, 'dark', 0, y, sz * (coreW / 2 + 0.012));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) ctx.cyl(0.008, 0.008, h * 0.9, 'steel', sx * (w / 2 - 0.005), h * 0.5, sz * (coreW / 2 + 0.03), { seg: 8 });
    ctx.box(0.02, 0.03, 0.02, 'black', xs[1] + r * 0.7, cy + chh * 0.6, r * 0.72);
  }
  ctx.mark('Laminated iron core', xs[1] - pitch * 0.5, h - h * 0.05, coreW / 2 + 0.02);
  ctx.mark('Phase coil', xs[0], cy + chh * 0.5, r);
  ctx.mark('Cooling ducts and spacers', xs[2], cy + chh * 0.25, r);
  ctx.mark('Core clamp and tie rods', w / 2, 0.06 + h * 0.05, coreW / 2 + 0.03);
  ctx.mark('Coil terminals', xs[1] - 0.4 * r, cy + chh + 0.06, r * 0.6);
  ctx.mark('Temperature sensor (PT100)', xs[1] + r * 0.7, cy + chh * 0.6, r * 0.75);
  if (o.caps) {
    // filter capacitors in front
    for (let i = 0; i < 3; i++) {
      const x = xs[i];
      ctx.cyl(0.05, 0.05, h * 0.35, 'capacitor', x, 0.06 + h * 0.175, d / 2 + 0.07, { seg: 14 });
      if (!ctx.low) {
        ctx.cyl(0.012, 0.012, 0.03, 'steel', x - 0.02, 0.06 + h * 0.35 + 0.015, d / 2 + 0.07, { seg: 8 });
        ctx.cyl(0.012, 0.012, 0.03, 'steel', x + 0.02, 0.06 + h * 0.35 + 0.015, d / 2 + 0.07, { seg: 8 });
      }
    }
    ctx.mark('Filter capacitors', xs[0], 0.06 + h * 0.2, d / 2 + 0.12);
  }
}

/** Air circuit breaker (low voltage), front +z. o.plate: rating plate lines. */
export function airBreaker(ctx, w, h, d, o = {}) {
  const fz = d * 0.3 + 0.03;
  ctx.rbox(w, h * 0.7, d * 0.8, 'dark', 0, h * 0.4, -d * 0.1, { r: 0.012 });
  ctx.rbox(w * 0.8, h * 0.45, 0.03, 'black', 0, h * 0.42, d * 0.3 + 0.015, { r: 0.008 });
  ctx.box(0.06, 0.1, 0.03, 'yellow', -w * 0.2, h * 0.5, d * 0.3 + 0.04);
  ctx.box(0.05, 0.05, 0.02, 'red', w * 0.2, h * 0.55, d * 0.3 + 0.035);
  ctx.box(0.05, 0.05, 0.02, 'screenGreen', w * 0.2, h * 0.4, d * 0.3 + 0.035);
  for (const x of [-w * 0.3, 0, w * 0.3]) for (const y of [h * 0.18, h * 0.66]) ctx.box(0.05, 0.03, d * 0.4, 'copper', x, y, -d * 0.55);
  if (!ctx.low) {
    // electronic trip unit, arc chutes on top, cradle rails, racking socket, counter
    ctx.rbox(w * 0.3, h * 0.13, 0.02, 'darkSteel', -w * 0.12, h * 0.28, fz + 0.01, { r: 0.005 });
    ctx.box(w * 0.13, h * 0.05, 0.004, 'screenGreen', -w * 0.17, h * 0.29, fz + 0.021);
    ctx.row(3, 0.016, 0.016, 0.006, 'dial', -w * 0.06, h * 0.27, fz + 0.021, [0.025, 0, 0]);
    ctx.row(5, w * 0.1, 0.01, d * 0.6, 'black', -w * 0.32, h * 0.755, -d * 0.1, [w * 0.16, 0, 0]);
    for (const sx of [-1, 1]) ctx.box(0.02, 0.04, d * 0.9, 'steel', sx * (w / 2 + 0.01), h * 0.1, -d * 0.1);
    ctx.cyl(0.015, 0.015, 0.01, 'steel', 0, h * 0.12, d * 0.3 + 0.005, { rx: Math.PI / 2, seg: 10 });
    ctx.box(0.04, 0.02, 0.004, 'dial', w * 0.2, h * 0.62, fz + 0.002);
  }
  ctx.mark('Electronic trip unit', -w * 0.12, h * 0.28, fz + 0.02);
  ctx.mark('ON / OFF push buttons', w * 0.2, h * 0.47, fz + 0.01);
  ctx.mark('Spring charging handle', -w * 0.2, h * 0.52, fz + 0.03);
  ctx.mark('Arc chutes', 0, h * 0.76, -d * 0.1);
  ctx.mark('Main contacts (to the busbars)', w * 0.3, h * 0.66, -d * 0.6);
  ctx.mark('Withdrawable cradle', w / 2 + 0.01, h * 0.1, d * 0.2);
  ratingPlate(ctx, o.plate, w * 0.3, 0.05, w * 0.2, h * 0.27, fz + 0.002);
}

/** Cooling fans in a row (front +z), with a fan shroud. */
export function fanUnit(ctx, w, h, d, n = 2) {
  ctx.rbox(w, h, d, 'dark', 0, h / 2, 0, { r: 0.01 });
  const r = Math.min(w / n, h) * 0.38;
  const xs = [];
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i + 0.5) * (w / n);
    xs.push(x);
    ctx.cyl(r, r, 0.02, 'vent', x, h / 2, d / 2 + 0.01, { rx: Math.PI / 2, seg: 20 });
    ctx.cyl(r * 0.25, r * 0.25, 0.03, 'black', x, h / 2, d / 2 + 0.02, { rx: Math.PI / 2, seg: 12 });
    if (!ctx.low) for (let b = 0; b < 5; b++) {
      const a = (b / 5) * TAU;
      ctx.box(r * 0.6, r * 0.22, 0.004, 'darkSteel', x + Math.cos(a) * r * 0.55, h / 2 + Math.sin(a) * r * 0.55, d / 2 + 0.024, { rz: a + 0.35 });
    }
    if (ctx.high) for (const k of [0.5, 0.78, 1.0]) torus(ctx, r * k, 0.003, 'steel', x, h / 2, d / 2 + 0.034, { rs: 4 });
  }
  if (!ctx.low) {
    ctx.box(Math.min(0.14, w * 0.3), 0.03, d * 0.5, 'darkSteel', w / 2 - 0.1, h + 0.015, 0);
    ctx.box(w * 0.8, 0.012, 0.012, 'black', 0, h + 0.006, -d * 0.3);
  }
  const xf = xs[Math.min(1, n - 1)];
  ctx.mark('Fan impeller', xs[0] + r * 0.55, h / 2 + r * 0.2, d / 2 + 0.03);
  ctx.mark('Finger guard', xf - r * 0.7, h / 2 - r * 0.7, d / 2 + 0.035);
  ctx.mark('Fan motor (hub)', xf, h / 2, d / 2 + 0.035);
  ctx.mark('Speed controller', w / 2 - 0.1, h + 0.03, 0);
}

/** Withdrawable vacuum circuit breaker on its truck (MV), front +z. o.plate: rating plate lines. */
export function vcbTruck(ctx, w, h, d, o = {}) {
  const fz = d / 2;
  ctx.box(w, 0.06, d, 'darkSteel', 0, 0.09, 0);
  for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) for (const z of [-d / 2 + 0.08, d / 2 - 0.08]) ctx.cyl(0.05, 0.05, 0.04, 'black', x, 0.05, z, { rz: Math.PI / 2, seg: 14 });
  // operating mechanism in front
  const ym = 0.12 + h * 0.21;
  ctx.rbox(w, h * 0.42, 0.18, 'dark', 0, ym, fz - 0.09, { r: 0.01 });
  ctx.box(0.05, 0.05, 0.02, 'screenGreen', -w * 0.25, 0.12 + h * 0.3, fz + 0.005);
  ctx.box(0.05, 0.05, 0.02, 'red', -w * 0.1, 0.12 + h * 0.3, fz + 0.005);
  ctx.box(w * 0.3, 0.06, 0.01, 'porcelainWhite', w * 0.15, 0.12 + h * 0.15, fz + 0.001);
  if (!ctx.low) {
    ctx.box(0.05, 0.025, 0.006, 'dial', w * 0.3, 0.12 + h * 0.33, fz + 0.003);
    ctx.box(0.05, 0.03, 0.006, 'yellow', w * 0.3, 0.12 + h * 0.27, fz + 0.003);
    ctx.cyl(0.018, 0.018, 0.01, 'steel', -w * 0.3, 0.12 + h * 0.15, fz + 0.005, { rx: Math.PI / 2, seg: 12 });
    ctx.cyl(0.012, 0.012, 0.06, 'steel', 0, 0.16, fz + 0.03, { rx: Math.PI / 2, seg: 8 });
    // secondary plug with its cable, spring charging motor
    ctx.box(0.12, 0.05, 0.06, 'black', -w * 0.25, 0.12 + h * 0.42 + 0.025, fz - 0.1);
    ctx.cyl(0.012, 0.012, h * 0.25, 'black', -w * 0.25, 0.12 + h * 0.42 + 0.05 + h * 0.125, fz - 0.1, { seg: 8 });
    ctx.cyl(0.04, 0.04, 0.12, 'darkSteel', w / 2 - 0.08, ym, fz - 0.24, { rz: Math.PI / 2, seg: 14 });
  }
  if (ctx.high) for (let k = 0; k < 6; k++) torus(ctx, 0.03, 0.005, 'steel', -w / 2 + 0.08, 0.16 + k * 0.028, fz - 0.24, { rx: Math.PI / 2, rs: 4, ts: 14 });
  ratingPlate(ctx, o.plate, w * 0.3, 0.06, w * 0.15, 0.12 + h * 0.15, fz + 0.007);
  // three vacuum interrupter poles in epoxy, with contact arms and tulip contacts to the back
  const xs = [];
  for (let i = 0; i < 3; i++) {
    const x = -w / 2 + (i + 0.5) * (w / 3);
    xs.push(x);
    const py = 0.12 + h * 0.42 + h * 0.275;
    ctx.cyl(0.055, 0.06, h * 0.55, 'epoxy', x, py, -0.02, { seg: 16 });
    if (!ctx.low) for (let k = 0; k < 4; k++) torus(ctx, 0.062, 0.008, 'epoxy', x, py - h * 0.2 + k * h * 0.13, -0.02, { rx: Math.PI / 2, rs: 6, ts: 16 });
    for (const y of [0.12 + h * 0.55, 0.12 + h * 0.88]) {
      ctx.cyl(0.02, 0.02, d * 0.5, 'copper', x, y, -d * 0.27, { rx: Math.PI / 2, seg: 10 });
      ctx.cyl(0.035, 0.035, 0.05, 'epoxy', x, y, -d / 2 + 0.03, { rx: Math.PI / 2, seg: 12 });
      if (!ctx.low) ctx.cyl(0.03, 0.03, 0.06, 'copper', x, y, -d / 2 - 0.02, { rx: Math.PI / 2, seg: 12 });
    }
  }
  ctx.mark('Vacuum interrupter (in epoxy pole)', xs[1], 0.12 + h * 0.7, 0.05);
  ctx.mark('Tulip contacts', xs[0], 0.12 + h * 0.88, -d / 2 - 0.04);
  ctx.mark('Spring operating mechanism', -w * 0.15, ym, fz);
  ctx.mark('Operations counter', w * 0.3, 0.12 + h * 0.33, fz + 0.01);
  ctx.mark('Secondary plug (control wiring)', -w * 0.25, 0.12 + h * 0.42 + 0.06, fz - 0.07);
  ctx.mark('Racking truck', w / 2 - 0.05, 0.08, fz - 0.08);
}

/** Three ring current transformers (protection and metering cores) on vertical conductors. */
export function ctSet(ctx, w, h, d) {
  const g = T(ctx);
  const R = Math.min(w / 8, d / 3);
  const rr = Math.min(w / 18, 0.035);
  const xs = [];
  for (let i = 0; i < 3; i++) {
    const x = -w / 2 + (i + 0.5) * (w / 3);
    xs.push(x);
    ctx.cyl(0.018, 0.018, h, 'copper', x, h / 2, 0, { seg: 10 });
    ctx.mesh(new g.TorusGeometry(R, rr, 8, ctx.seg(20)), 'epoxy', x, h * 0.55, 0, { rx: Math.PI / 2 });
    if (!ctx.low) {
      ctx.mesh(new g.TorusGeometry(R, rr * 0.8, 8, ctx.seg(20)), 'darkSteel', x, h * 0.38, 0, { rx: Math.PI / 2 });
      ctx.box(0.05, 0.04, 0.03, 'black', x, h * 0.47, R + rr + 0.012);
    }
    if (ctx.high) ctx.box(0.006, h * 0.4, 0.006, 'black', x + 0.015, h * 0.25, R + rr + 0.02);
  }
  if (!ctx.low) ctx.box(w, 0.02, d * 0.8, 'steel', 0, h * 0.28, 0);
  ctx.mark('Protection core (C400)', xs[0], h * 0.55, R + rr);
  ctx.mark('Metering core (0.3B-0.5)', xs[0], h * 0.38, R + rr);
  ctx.mark('Primary conductor', xs[1], h * 0.9, 0.02);
  ctx.mark('Secondary terminals S1 / S2', xs[2], h * 0.47, R + rr + 0.03);
  ctx.mark('Mounting plate', w * 0.42, h * 0.28, d * 0.4);
}

/**
 * Protection relay (numerical relay) or meter with display and LEDs, front +z.
 * o: { display: callout of the display, leds: callout of the LEDs }.
 */
export function relayUnit(ctx, w, h, d, o = {}) {
  const fz = d / 2;
  ctx.rbox(w, h, d, 'dark', 0, h / 2, 0, { r: 0.008 });
  ctx.box(w * 0.6, h * 0.35, 0.005, 'screenGreen', -w * 0.08, h * 0.65, fz + 0.002);
  if (!ctx.low) for (let k = 0; k < 6; k++) ctx.box(0.01, 0.01, 0.006, k < 2 ? 'led' : k === 2 ? 'ledAmber' : 'red', w * 0.36, h * 0.85 - k * h * 0.11, fz + 0.003);
  for (let k = 0; k < 4; k++) ctx.box(0.025, 0.02, 0.008, 'black', -w * 0.3 + k * w * 0.18, h * 0.22, fz + 0.004);
  if (!ctx.low) {
    ctx.box(w * 0.66, h * 0.41, 0.003, 'black', -w * 0.08, h * 0.65, fz + 0.0005);
    ctx.row(4, 0.025, 0.02, 0.008, 'darkSteel', -w * 0.3, h * 0.34, fz + 0.004, [w * 0.18, 0, 0]);
    ctx.box(0.02, 0.01, 0.006, 'steel', w * 0.36, h * 0.12, fz + 0.003);
    for (const y of [h * 0.75, h * 0.35]) ctx.row(5, w * 0.12, h * 0.12, 0.03, 'terminal', -w * 0.36, y, -d / 2 - 0.015, [w * 0.18, 0, 0]);
  }
  if (ctx.high) ctx.box(0.035, h * 0.6, 0.002, 'dial', w * 0.29, h * 0.6, fz + 0.002);
  ctx.mark(o.display || 'Display (measured values)', -w * 0.08, h * 0.65, fz + 0.005);
  ctx.mark(o.leds || 'Trip and alarm LEDs', w * 0.36, h * 0.75, fz + 0.005);
  ctx.mark('Keypad', -w * 0.03, h * 0.22, fz + 0.008);
  ctx.mark('Front port (USB)', w * 0.36, h * 0.12, fz + 0.005);
  ctx.mark('Rear terminals (CT, VT, trip)', 0, h * 0.75, -d / 2 - 0.03);
}

/** Three voltage transformers (cast resin) with HV fuses. o.plate: rating plate lines. */
export function vtSet(ctx, w, h, d, o = {}) {
  const xs = [];
  for (let i = 0; i < 3; i++) {
    const x = -w / 2 + (i + 0.5) * (w / 3);
    xs.push(x);
    ctx.rbox(w / 3 - 0.06, h * 0.6, d, 'epoxy', x, h * 0.3, 0, { r: 0.02 });
    ctx.cyl(0.025, 0.025, h * 0.3, 'porcelainWhite', x, h * 0.75, 0, { seg: 10 });
    if (!ctx.low) {
      for (const y of [h * 0.6 + 0.012, h * 0.9 - 0.012]) ctx.cyl(0.03, 0.03, 0.024, 'copper', x, y, 0, { seg: 10 });
      ctx.box((w / 3) * 0.4, h * 0.12, 0.02, 'black', x, h * 0.15, d / 2 + 0.01);
      ctx.box(0.02, 0.02, 0.02, 'earthGreen', x + (w / 3) * 0.3, h * 0.05, d / 2 + 0.01);
    }
    ratingPlate(ctx, o.plate, (w / 3) * 0.5, h * 0.08, x, h * 0.42, d / 2 + 0.002);
  }
  ctx.mark('Cast-resin voltage transformer', xs[0], h * 0.35, d / 2);
  ctx.mark('HV fuse', xs[1], h * 0.75, 0.03);
  ctx.mark('Primary terminal', xs[2], h * 0.9, 0.03);
  ctx.mark('Secondary terminal box (120 V)', xs[1], h * 0.15, d / 2 + 0.02);
  ctx.mark('Grounding terminal', xs[2] + (w / 3) * 0.3, h * 0.05, d / 2 + 0.02);
}

/** Three-phase busbar along z (length L), with epoxy supports. */
export function busbar3(ctx, w, h, L) {
  const xs = [0, 1, 2].map((i) => -w / 2 + (i + 0.5) * (w / 3));
  for (const x of xs) ctx.box(0.012, h * 0.5, L, 'copper', x, h * 0.5, 0);
  const n = Math.max(2, Math.round(L / 1.4));
  const z0 = -L / 2 + 0.5 * (L / n);
  for (let k = 0; k < n; k++) {
    const z = -L / 2 + (k + 0.5) * (L / n);
    ctx.box(w, 0.04, 0.06, 'epoxy', 0, h * 0.2, z);
    for (const x of xs) ctx.cyl(0.015, 0.02, h * 0.15, 'epoxy', x, h * 0.27, z, { seg: 8 });
  }
  const nj = Math.max(1, Math.round(L / 1.2) - 1);
  const zj = -L / 2 + L / (nj + 1);
  if (!ctx.low) {
    xs.forEach((x, i) => {
      for (const sz of [-1, 1]) ctx.box(0.016, h * 0.5 + 0.004, 0.08, PHASE_MATS[i], x, h * 0.5, sz * (L / 2 - 0.06));
      for (let j = 0; j < nj; j++) ctx.box(0.028, h * 0.4, 0.07, 'copper', x, h * 0.5, -L / 2 + ((j + 1) * L) / (nj + 1));
    });
  }
  if (ctx.high) xs.forEach((x) => { for (let j = 0; j < nj; j++) ctx.row(2, 0.034, 0.014, 0.014, 'steel', x, h * 0.42, -L / 2 + ((j + 1) * L) / (nj + 1) - 0.02, [0, 0.16 * h, 0]); });
  ctx.mark('Copper bars (phase A, B, C)', xs[0], h * 0.75, z0 + (L / n) * 0.5);
  ctx.mark('Epoxy support insulator', xs[1], h * 0.22, z0);
  ctx.mark('Bolted joint', xs[2], h * 0.6, zj);
  ctx.mark('Phase marking (A, B, C)', xs[0], h * 0.5, L / 2 - 0.06);
}

/** Three-limb transformer core (laminated steel) with clamps. Limbs along z at -pitch, 0, +pitch. */
export function core3(ctx, limbW, h, pitch) {
  const yoke = limbW * 1.1;
  const len = pitch * 2 + limbW * 1.6;
  ctx.box(limbW, yoke, len, 'laminate', 0, yoke / 2, 0);
  ctx.box(limbW, yoke, len, 'laminate', 0, h - yoke / 2, 0);
  for (const z of [-pitch, 0, pitch]) ctx.box(limbW, h - 2 * yoke, limbW, 'laminate', 0, h / 2, z);
  if (!ctx.low) {
    for (const y of [yoke / 2, h - yoke / 2]) for (const sx of [-1, 1]) ctx.box(0.03, yoke * 1.1, pitch * 2 + limbW * 1.7, 'dark', sx * (limbW / 2 + 0.02), y, 0);
    // stepped packets on the limb faces (round-ish cross-section), tie rods, grounding strap, lifting lugs
    for (const z of [-pitch, 0, pitch]) for (const sx of [-1, 1]) ctx.box(limbW * 0.08, h - 2 * yoke, limbW * 0.7, 'laminate', sx * (limbW / 2 + limbW * 0.04), h / 2, z);
    for (const sx of [-1, 1]) for (const z of [-(pitch + limbW * 0.7), -pitch / 2, pitch / 2, pitch + limbW * 0.7]) ctx.cyl(0.008, 0.008, h - yoke, 'steel', sx * (limbW / 2 + 0.035), h / 2, z, { seg: 8 });
    ctx.box(0.004, yoke * 0.9, 0.025, 'copper', limbW / 2 + 0.04, h - yoke / 2, pitch * 0.25);
    for (const z of [-pitch, pitch]) ctx.box(0.03, 0.08, 0.06, 'dark', 0, h + 0.04, z);
  }
  ctx.mark('Limb (stepped silicon-steel laminations)', limbW / 2 + 0.01, h * 0.45, -pitch);
  ctx.mark('Upper yoke', limbW / 2 + 0.01, h - yoke / 2, -pitch * 0.5);
  ctx.mark('Core clamp', limbW / 2 + 0.035, yoke / 2, pitch * 0.5);
  ctx.mark('Tie rod', limbW / 2 + 0.035, h * 0.4, pitch / 2);
  ctx.mark('Core grounding strap', limbW / 2 + 0.045, h - yoke / 2, pitch * 0.25);
  ctx.mark('Lifting lug', 0, h + 0.08, pitch);
}

/**
 * One winding (hollow cylinder) around a vertical axis.
 * o: { taps: number of tap leads, name: callout of the conductor, leads: false = no lead }
 */
export function winding(ctx, rIn, rOut, h, mat = 'winding', o = {}) {
  ctx.lathe([[rIn, 0], [rOut, 0], [rOut, h], [rIn, h], [rIn, 0]], mat, 0, 0, 0, { seg: 28 });
  if (!ctx.low) for (const y of [0.01, h - 0.01]) ctx.lathe([[rIn * 0.98, 0], [rOut * 1.02, 0], [rOut * 1.02, 0.02], [rIn * 0.98, 0.02], [rIn * 0.98, 0]], 'pressboard', 0, y - 0.01, 0, { seg: 28 });
  const cast = mat === 'epoxy';
  if (!ctx.low && !cast) {
    // radial cooling ducts between the disc coils (dark lines)
    const nd = ctx.high ? Math.max(6, Math.round(h / 0.07)) : Math.max(4, Math.round(h / 0.14));
    for (let k = 1; k < nd; k++) ctx.lathe([[rOut * 0.999, 0], [rOut * 1.006, 0], [rOut * 1.006, 0.006], [rOut * 0.999, 0.006], [rOut * 0.999, 0]], 'darkSteel', 0, (h * k) / nd - 0.003, 0, { seg: 28 });
  }
  if (ctx.high && !cast) for (let a = 0; a < 8; a++) {
    const t = (a / 8) * TAU + Math.PI / 8;
    ctx.box(0.012, h * 0.96, 0.008, 'pressboard', Math.cos(t) * (rOut + 0.004), h / 2, Math.sin(t) * (rOut + 0.004), { ry: -t });
  }
  if (!ctx.low && o.leads !== false) ctx.box(0.015, 0.1, 0.03, 'copper', (rIn + rOut) / 2, h + 0.05, 0);
  if (!ctx.low && o.taps) for (let t = 0; t < o.taps; t++) ctx.box(0.07, 0.008, 0.008, 'copper', rOut + 0.035, h * 0.42 + t * h * 0.035, 0);
  ctx.mark(o.name || (cast ? 'Cast-resin winding' : 'Copper conductor (disc coils)'), rOut, h * 0.7, 0);
  if (!cast) {
    ctx.mark('Radial cooling ducts', rOut, h * 0.35, rOut * 0.2);
    ctx.mark('Axial spacers (pressboard)', Math.cos(Math.PI / 8) * rOut, h * 0.52, Math.sin(Math.PI / 8) * rOut);
  }
  ctx.mark('Pressboard end ring', rOut, 0.01, rOut * 0.3);
  if (o.leads !== false) ctx.mark('Winding lead', (rIn + rOut) / 2, h + 0.09, 0);
  if (o.taps) ctx.mark('Tap leads (to the tap changer)', rOut + 0.07, h * 0.45, 0);
}

/** Radiator bank: fins along z (length L), headers top and bottom, valves on the tank side (-x). */
export function radiatorBank(ctx, w, h, L, fins = 16) {
  const n = ctx.high ? fins : Math.max(6, Math.round(fins / 2));
  ctx.row(n, w, h * 0.82, 0.018, 'tank', 0, h * 0.5, -L / 2 + L / n / 2, [0, 0, L / n]);
  for (const y of [h * 0.06, h * 0.94]) ctx.box(w * 0.4, 0.07, L, 'tank', 0, y, 0);
  if (!ctx.low) {
    for (const y of [h * 0.06, h * 0.94]) for (const z of [-L * 0.3, L * 0.3]) {
      ctx.cyl(0.05, 0.05, 0.05, 'steel', -w / 2 - 0.025, y, z, { rz: Math.PI / 2, seg: 14 });
      if (ctx.high) ctx.box(0.02, 0.1, 0.02, 'red', -w / 2 - 0.03, y + 0.07, z);
    }
    ctx.cyl(0.015, 0.015, 0.04, 'steel', 0, h * 0.06 - 0.055, L / 2 - 0.1, { seg: 8 });
    ctx.cyl(0.015, 0.015, 0.04, 'steel', 0, h * 0.94 + 0.055, -L / 2 + 0.1, { seg: 8 });
    for (const z of [-L / 2 + 0.05, L / 2 - 0.05]) ctx.box(w * 0.5, 0.03, 0.03, 'tank', 0, h * 0.5, z);
  }
  ctx.mark('Radiator panels (cooling fins)', w / 2, h * 0.55, 0);
  ctx.mark('Top header (hot oil in)', w * 0.2, h * 0.94 + 0.04, -L * 0.15);
  ctx.mark('Bottom header (cooled oil back)', w * 0.2, h * 0.06 - 0.04, L * 0.15);
  ctx.mark('Shut-off valve', -w / 2 - 0.03, h * 0.94, L * 0.3);
  ctx.mark('Drain plug', 0, h * 0.06 - 0.07, L / 2 - 0.1);
}

/** Conservator (oil expansion tank) with Buchholz relay and breather, axis along x; cylinder center at height lift. */
export function conservator(ctx, r, len, lift = 1.5 * r) {
  ctx.cyl(r, r, len, 'tank', 0, lift, 0, { rz: Math.PI / 2, seg: 24 });
  const sh = Math.max(0.05, lift - r * 0.9);
  for (const x of [-len * 0.3, len * 0.3]) ctx.box(0.06, sh, 0.06, 'tank', x, sh / 2, 0);
  const bx = len * 0.15;
  const by = sh * 0.5;
  ctx.box(r * 0.6, r * 0.5, r * 0.5, 'dark', bx, by, r * 0.5);
  ctx.cyl(r * 0.25, r * 0.25, r * 1.2, 'glass', -len * 0.42, lift - r * 1.1, r * 0.9, { seg: 12 });
  if (!ctx.low) {
    for (const sx of [-1, 1]) ctx.cyl(r * 1.03, r * 1.03, 0.02, 'tank', (sx * len) / 2, lift, 0, { rz: Math.PI / 2, seg: 24 });
    // oil level gauge on the end
    ctx.cyl(r * 0.35, r * 0.35, 0.02, 'dial', len / 2 + 0.02, lift, 0, { rz: Math.PI / 2, seg: 20 });
    ctx.box(0.004, r * 0.3, 0.008, 'black', len / 2 + 0.032, lift + r * 0.08, 0);
    // pipe: conservator → Buchholz relay → tank, with a shut-off valve
    ctx.pipe([[bx, lift - r * 0.9, 0], [bx, by + r * 0.7, 0], [bx, by + r * 0.25, r * 0.5]], r * 0.12, 'tank');
    ctx.pipe([[bx, by - r * 0.25, r * 0.5], [bx, 0.02, r * 0.5]], r * 0.12, 'tank');
    ctx.box(r * 0.25, r * 0.2, 0.01, 'glass', bx, by, r * 0.755);
    ctx.box(0.02, r * 0.35, 0.02, 'red', bx + r * 0.2, by + r * 0.6, 0);
    // silica-gel breather (orange when dry) with its oil cup and pipe
    ctx.cyl(r * 0.26, r * 0.26, r * 0.7, 'silica', -len * 0.42, lift - r * 1.1, r * 0.9, { seg: 12 });
    ctx.cyl(r * 0.3, r * 0.3, r * 0.2, 'glass', -len * 0.42, lift - r * 1.8, r * 0.9, { seg: 12 });
    ctx.pipe([[-len * 0.42, lift - r * 0.5, r * 0.9], [-len * 0.42, lift, r * 0.9], [-len * 0.42, lift, r * 0.6]], r * 0.08, 'tank');
  }
  ctx.mark('Conservator tank (oil expansion)', 0, lift + r * 0.3, r);
  ctx.mark('Oil level gauge', len / 2 + 0.035, lift, 0);
  ctx.mark('Buchholz relay (gas detector)', bx, by, r * 0.76);
  ctx.mark('Silica-gel breather', -len * 0.42, lift - r * 1.1, r * 1.17);
  ctx.mark('Shut-off valve', bx + r * 0.2, by + r * 0.6, 0.01);
  ctx.mark('Pipe to the tank', bx, Math.max(0.03, by * 0.3), r * 0.62);
}

/** Tap changer: drive mechanism cabinet with a shaft to the tank top. o: { position: '9', oltc } */
export function tapChanger(ctx, w, h, d, o = {}) {
  const fz = d / 2;
  ctx.rbox(w, h * 0.45, d, 'dark', 0, h * 0.25, 0, { r: 0.01 });
  ctx.box(w * 0.4, h * 0.08, 0.006, 'porcelainWhite', 0, h * 0.35, fz + 0.002);
  ctx.cyl(0.02, 0.02, h * 0.5, 'steel', 0, h * 0.72, -d * 0.2, { seg: 8 });
  ctx.cyl(d * 0.35, d * 0.35, h * 0.1, 'tank', 0, h * 0.95, -d * 0.2, { seg: 16 });
  if (!ctx.low) {
    ctx.cyl(w * 0.12, w * 0.12, 0.01, 'dial', -w * 0.2, h * 0.2, fz + 0.005, { rx: Math.PI / 2, seg: 20 });
    ctx.box(0.004, w * 0.1, 0.004, 'red', -w * 0.2, h * 0.2 + w * 0.04, fz + 0.012);
    ctx.cyl(0.02, 0.02, 0.02, 'steel', w * 0.25, h * 0.14, fz + 0.01, { rx: Math.PI / 2, seg: 12 });
    ctx.cyl(d * 0.18, d * 0.18, w * 0.25, 'darkSteel', w / 2 + w * 0.125, h * 0.16, 0, { rz: Math.PI / 2, seg: 14 });
    ctx.box(d * 0.28, d * 0.25, d * 0.28, 'dark', 0, h * 0.85, -d * 0.2);
    ctx.box(0.03, 0.03, 0.01, 'black', w * 0.25, h * 0.4, fz + 0.005);
  }
  if (ctx.high) {
    for (let a = 0; a < 8; a++) ctx.box(0.015, 0.01, 0.015, 'steel', Math.cos((a / 8) * TAU) * d * 0.3, h + 0.005, -d * 0.2 + Math.sin((a / 8) * TAU) * d * 0.3);
    ctx.plate([o.position ? 'TAP ' + o.position : 'TAP'], w * 0.38, h * 0.07, 0, h * 0.35, fz + 0.006, 0, { bg: '#e8e6df', fg: '#1d2329', center: true, border: false });
  }
  ctx.mark('Motor-drive cabinet', 0, h * 0.3, fz + 0.01);
  ctx.mark('Position indicator', -w * 0.2, h * 0.2, fz + 0.012);
  ctx.mark('Hand crank (emergency)', w * 0.25, h * 0.14, fz + 0.02);
  ctx.mark('Drive motor', w / 2 + w * 0.125, h * 0.16, d * 0.18);
  ctx.mark('Drive shaft', 0.02, h * 0.68, -d * 0.2);
  ctx.mark('Bevel gear box', 0, h * 0.85, -d * 0.2 + d * 0.14);
  ctx.mark(o.oltc ? 'Diverter switch head (on the tank)' : 'Selector head (on the tank)', 0, h, -d * 0.2 + d * 0.35);
}

/** Fuse row (n fuses on a base), along x. */
export function fuseRow(ctx, w, h, d, n) {
  ctx.box(w, 0.03, d, 'darkSteel', 0, 0.015, 0);
  const xs = [];
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i + 0.5) * (w / n);
    xs.push(x);
    for (const y of [0.05, h - 0.03]) ctx.box(0.05, 0.025, d * 0.7, 'copper', x, y, 0);
    ctx.cyl(0.025, 0.025, h - 0.1, 'porcelainWhite', x, h / 2, 0, { seg: 12 });
    if (!ctx.low) {
      ctx.box(0.014, 0.014, 0.006, 'red', x, h * 0.6, 0.027);
      ctx.box(0.03, 0.015, 0.012, 'steel', x, h * 0.42, 0.027);
      if (i > 0) ctx.box(0.004, h * 0.9, d * 0.9, 'black', x - w / n / 2, h * 0.48, 0);
    }
    if (ctx.high) ctx.plate([n === 2 ? ['DC+', 'DC−'][i] : 'F' + (i + 1)], Math.min(0.06, (w / n) * 0.7), 0.025, x, 0.015, d / 2 + 0.002, 0, { bg: '#e9ebe8', fg: '#1d2329', center: true, border: false });
  }
  ctx.mark('Fuse link (ceramic body)', xs[0], h * 0.5, 0.03);
  ctx.mark('Fuse base and contacts', xs[0], 0.05, d * 0.36);
  ctx.mark('Blown-fuse indicator', xs[n - 1], h * 0.6, 0.03);
  if (n > 1) ctx.mark('Phase barrier', xs[1] - w / n / 2, h * 0.85, d * 0.45);
}

/** Network switch / router: a 1U box with copper and fiber ports. */
export function networkBox(ctx, w, h, d) {
  const fz = d / 2;
  ctx.rbox(w, h, d, 'darkSteel', 0, h / 2, 0, { r: 0.004 });
  const n = ctx.low ? 4 : 6;
  for (let k = 0; k < n; k++) ctx.box(0.025, h * 0.4, 0.006, 'black', -w * 0.42 + k * w * 0.09, h / 2, fz + 0.002);
  if (!ctx.low) {
    ctx.row(n, 0.006, 0.006, 0.004, 'led', -w * 0.42, h * 0.82, fz + 0.002, [w * 0.09, 0, 0]);
    ctx.row(4, 0.018, h * 0.3, 0.006, 'steel', w * 0.15, h / 2, fz + 0.002, [Math.max(0.022, w * 0.06), 0, 0]);
    for (const sx of [-1, 1]) ctx.box(0.02, h, 0.004, 'darkSteel', sx * (w / 2 + 0.01), h / 2, fz - 0.002);
    ctx.row(2, w * 0.2, h * 0.7, 0.02, 'black', -w * 0.2, h / 2, -d / 2 - 0.01, [w * 0.35, 0, 0]);
  }
  if (ctx.high) for (let k = 0; k < 4; k++) {
    const x = w * 0.15 + k * Math.max(0.022, w * 0.06);
    ctx.pipe([[x, h / 2, fz + 0.005], [x, h / 2, fz + 0.04], [x, -0.03, fz + 0.05]], 0.003, 'fiber');
  }
  ctx.mark('Copper ports (RJ45)', -w * 0.3, h / 2, fz + 0.005);
  ctx.mark('Fiber ports (station ring)', w * 0.24, h / 2, fz + 0.005);
  ctx.mark('Port status LEDs', -w * 0.42, h * 0.82, fz + 0.004);
  ctx.mark('Dual power supplies', -w * 0.05, h / 2, -d / 2 - 0.02);
}

/** UPS cabinet: control display, power module and battery blocks. */
export function upsCabinet(ctx, w, h, d) {
  const fz = d / 2;
  ctx.rbox(w, h, d, 'dark', 0, h / 2, 0, { r: 0.01 });
  for (let k = 0; k < 3; k++) ctx.box(w - 0.08, h * 0.16, 0.01, 'black', 0, h * 0.18 + k * h * 0.2, fz + 0.004);
  ctx.box(w * 0.4, h * 0.08, 0.006, 'screen', 0, h * 0.85, fz + 0.004);
  if (!ctx.low) {
    const bw = (w - 0.16) / 4;
    for (let k = 0; k < 2; k++) {
      ctx.row(4, bw - 0.015, h * 0.12, 0.012, 'darkSteel', -w / 2 + 0.08 + bw / 2, h * 0.18 + k * h * 0.2, fz + 0.01, [bw, 0, 0]);
      if (ctx.high) ctx.row(4, 0.012, 0.01, 0.006, 'red', -w / 2 + 0.08 + bw * 0.3, h * 0.18 + k * h * 0.2 + h * 0.05, fz + 0.019, [bw, 0, 0]);
    }
    ctx.box(w - 0.12, h * 0.12, 0.008, 'vent', 0, h * 0.58, fz + 0.01, { uv: [2, 1] });
    ctx.row(4, 0.02, 0.015, 0.006, 'black', -w * 0.12, h * 0.78, fz + 0.004, [0.03, 0, 0]);
    ctx.row(3, 0.012, 0.012, 0.006, 'led', w * 0.3, h * 0.88, fz + 0.004, [0, -0.025, 0]);
    for (let k = 0; k < 3; k++) ctx.cyl(0.02, 0.02, 0.015, 'black', -w * 0.25 + k * w * 0.25, h * 0.71, fz + 0.008, { rx: Math.PI / 2, seg: 12 });
  }
  ctx.mark('Control display', 0, h * 0.85, fz + 0.008);
  ctx.mark('Input / output / bypass switches', -w * 0.25, h * 0.71, fz + 0.016);
  ctx.mark('Rectifier and inverter module', 0, h * 0.58, fz + 0.015);
  ctx.mark('Battery blocks (12 V)', 0, h * 0.38, fz + 0.016);
}

/** GPS / time-sync antenna on a short mast. */
export function gpsAntenna(ctx, h) {
  ctx.cyl(0.02, 0.025, h, 'steel', 0, h / 2, 0, { seg: 8 });
  ctx.lathe([[0.001, 0], [0.06, 0], [0.06, 0.04], [0.04, 0.08], [0.001, 0.09]], 'porcelainWhite', 0, h, 0, { seg: 16 });
  if (!ctx.low) {
    ctx.box(0.08, 0.02, 0.08, 'steel', 0, 0.01, 0);
    ctx.box(0.008, h, 0.008, 'black', 0.03, h / 2, 0);
    ctx.box(0.05, 0.06, 0.03, 'dark', 0.06, 0.05, 0);
  }
  ctx.mark('GNSS antenna (GPS / BeiDou)', 0, h + 0.07, 0.06);
  ctx.mark('Coaxial cable', 0.03, h * 0.55, 0.008);
  ctx.mark('Lightning protector', 0.06, 0.05, 0.02);
}

/** Surge arrester (polymer housing) with a counter. */
export function surgeArrester(ctx, h) {
  ctx.box(0.2, 0.05, 0.2, 'galvanized', 0, 0.025, 0);
  ctx.bushing(h - 0.1, 0.04, 0.09, Math.max(4, Math.round(h * 6)), 'polymer', 0, 0.05, 0);
  ctx.box(0.08, 0.1, 0.05, 'dark', 0.12, 0.2, 0);
  if (!ctx.low) {
    ctx.cyl(0.06, 0.07, 0.04, 'insulatorGrey', 0, 0.07, 0, { seg: 14 });
    ctx.cyl(0.05, 0.05, 0.02, 'galvanized', 0, h - 0.04, 0, { seg: 14 });
    ctx.box(0.1, 0.012, 0.03, 'aluminium', 0.05, h - 0.025, 0);
    ctx.cyl(0.03, 0.03, 0.006, 'dial', 0.12, 0.2, 0.028, { rx: Math.PI / 2, seg: 14 });
    ctx.box(0.015, 0.1, 0.004, 'copper', 0.12, 0.1, 0.02);
    if (h > 1.4) torus(ctx, 0.2 + h * 0.03, 0.02, 'aluminium', 0, h - 0.15, 0, { rx: Math.PI / 2 });
  }
  ctx.mark('Metal-oxide varistors (inside the housing)', 0, h * 0.55, 0.09);
  ctx.mark('Line terminal', 0.08, h - 0.02, 0.02);
  ctx.mark('Surge counter', 0.12, 0.2, 0.032);
  ctx.mark('Ground connection', 0.12, 0.07, 0.025);
  if (h > 1.4) ctx.mark('Grading ring', 0, h - 0.15, 0.2 + h * 0.03);
}

/** Line disconnector (two posts and a blade), along z, with a grounding blade. */
export function disconnector(ctx, span, h) {
  for (const z of [-span / 2, span / 2]) {
    ctx.box(0.25, 0.06, 0.25, 'galvanized', 0, 0.03, z);
    ctx.bushing(h * 0.7, 0.04, 0.09, 5, 'insulatorGrey', 0, 0.06, z);
  }
  ctx.box(0.04, 0.04, span, 'copper', 0, h * 0.78, 0);
  ctx.box(0.15, 0.25, 0.15, 'dark', 0, 0.15, 0);
  ctx.box(0.03, h * 0.5, 0.03, 'red', 0.2, h * 0.3, span / 2);
  if (!ctx.low) {
    ctx.box(0.12, 0.06, span + 0.3, 'galvanized', 0, 0.03, 0);
    ctx.box(0.1, 0.1, 0.08, 'copper', 0, h * 0.78, span / 2);
    ctx.box(0.08, 0.08, 0.1, 'galvanized', 0, h * 0.78, -span / 2);
    ctx.box(0.02, 0.02, span / 2, 'steel', 0.05, 0.2, -span / 4);
    ctx.box(0.05, 0.05, 0.05, 'copper', 0.16, h * 0.56, span / 2);
  }
  if (ctx.high) ctx.bar([0, h * 0.78, span / 2], [0.12, h * 0.95, span / 2 + 0.06], 0.008, 'steel');
  ctx.mark('Post insulator', 0.09, h * 0.4, -span / 2);
  ctx.mark('Main blade', 0, h * 0.78 + 0.03, 0);
  ctx.mark('Fixed contact', 0.05, h * 0.78, span / 2);
  ctx.mark('Grounding blade', 0.2, h * 0.3, span / 2);
  ctx.mark('Operating mechanism', 0.075, 0.15, 0.08);
}

/** Insulator string hanging down from y = h (length l). */
export function insulatorString(ctx, l, discs) {
  ctx.bushing(l, 0.025, 0.1, discs, 'insulatorGrey', 0, 0, 0);
  ctx.box(0.06, 0.06, 0.06, 'galvanized', 0, l, 0);
}

/**
 * String of n cap-and-pin insulator discs (glass or porcelain), length l,
 * with the conductor clamp at the bottom (y = 0) and arcing horns.
 */
export function insulatorDiscString(ctx, l, n) {
  if (ctx.low) ctx.bushing(l, 0.03, 0.12, n, 'insulatorGrey', 0, 0, 0);
  else {
    const s = l / n;
    for (let k = 0; k < n; k++) {
      const y = k * s;
      ctx.lathe([[0.001, s * 0.22], [0.12, s * 0.3], [0.125, s * 0.38], [0.05, s * 0.55], [0.03, s * 0.62], [0.001, s * 0.62]], 'insulatorGrey', 0, y, 0, { seg: 20 });
      ctx.cyl(0.03, 0.035, s * 0.42, 'galvanized', 0, y + s * 0.62 + s * 0.17, 0, { seg: 10 });
    }
    ctx.box(0.06, 0.08, 0.06, 'galvanized', 0, l + 0.02, 0);
    ctx.box(0.12, 0.05, 0.06, 'galvanized', 0, -0.02, 0);
    ctx.cyl(0.015, 0.015, 0.7, 'wire', 0, -0.05, 0, { rz: Math.PI / 2, seg: 10 });
  }
  if (ctx.high) {
    ctx.bar([0, l - 0.05, 0], [0.25, l - 0.2, 0], 0.008, 'galvanized');
    ctx.bar([0, 0.02, 0], [0.25, 0.18, 0], 0.008, 'galvanized');
  }
  ctx.mark(`Cap-and-pin insulator discs (${n})`, 0, l * 0.55, 0.13);
  ctx.mark('Arcing horns', 0.25, 0.18, 0);
  ctx.mark('Suspension clamp', 0, -0.02, 0.04);
  ctx.mark('Line conductor', 0.3, -0.05, 0.016);
  ctx.mark('Top fitting (to the gantry)', 0, l + 0.04, 0.04);
}

/**
 * Bushing on a transformer cover: sheds, mounting flange, terminal stud.
 * o: { oil: condenser bushing with oil-level window and test tap }
 */
export function transformerBushing(ctx, h, rb, rs, n, mat = 'porcelainBrown', o = {}) {
  ctx.bushing(h, rb, rs, n, mat, 0, 0, 0);
  if (!ctx.low) {
    ctx.cyl(rs * 1.25, rs * 1.25, 0.03, 'tank', 0, 0.015, 0, { seg: 20 });
    ctx.cyl(rb * 0.45, rb * 0.45, 0.08, 'copper', 0, h + 0.04, 0, { seg: 10 });
    ctx.box(rb * 1.8, 0.02, rb * 0.9, 'aluminium', rb * 0.6, h + 0.07, 0);
    if (o.oil) {
      ctx.cyl(rb * 1.35, rb * 1.35, 0.1, 'steel', 0, h - 0.05, 0, { seg: 16 });
      ctx.box(rb * 0.7, 0.05, 0.01, 'glass', 0, h - 0.05, rb * 1.35 + 0.005);
      ctx.cyl(0.015, 0.015, 0.04, 'steel', rs * 1.25 + 0.02, 0.05, 0, { rz: Math.PI / 2, seg: 8 });
    }
  }
  if (ctx.high) for (let a = 0; a < 6; a++) ctx.box(0.015, 0.012, 0.015, 'steel', Math.cos((a / 6) * TAU) * rs * 1.1, 0.036, Math.sin((a / 6) * TAU) * rs * 1.1);
  ctx.mark(mat === 'polymer' ? 'Composite sheds' : 'Porcelain sheds', 0, h * 0.5, rs);
  ctx.mark('Mounting flange', 0, 0.02, rs * 1.25);
  ctx.mark('Line terminal (stud and palm)', rb * 0.6, h + 0.08, rb * 0.5);
  if (o.oil) {
    ctx.mark('Oil level window', 0, h - 0.05, rb * 1.35 + 0.01);
    ctx.mark('Test tap', rs * 1.25 + 0.04, 0.05, 0);
  }
}

/** Post insulator on a cross-arm (pin at the bottom, conductor clamp on top). */
export function postInsulator(ctx, h, rb, rs, n, mat = 'insulatorGrey') {
  ctx.bushing(h, rb, rs, n, mat, 0, 0, 0);
  if (!ctx.low) {
    ctx.cyl(rb * 1.4, rb * 1.7, 0.04, 'galvanized', 0, 0.02, 0, { seg: 12 });
    ctx.box(rb * 2.5, 0.04, rb * 2.5, 'galvanized', 0, h + 0.02, 0);
    ctx.cyl(0.012, 0.012, 0.6, 'wire', 0, h + 0.05, 0, { rz: Math.PI / 2, seg: 8 });
  }
  ctx.mark('Insulator sheds', 0, h * 0.5, rs);
  ctx.mark('Conductor clamp', 0, h + 0.03, rb * 1.3);
  ctx.mark('Line conductor', 0.25, h + 0.05, 0.014);
  ctx.mark('Steel pin (to the cross-arm)', 0, 0.02, rb * 1.7);
}

/** Outdoor MV cable termination: cable from below, stress cone, composite sheds, cable lug on top. */
export function cableTermination(ctx, h) {
  ctx.bushing(h, 0.025, 0.06, 3, 'polymer', 0, 0, 0);
  if (!ctx.low) {
    ctx.cyl(0.03, 0.03, 0.4, 'cableMV', 0, -0.2, 0, { seg: 12 });
    ctx.cyl(0.036, 0.03, 0.06, 'black', 0, 0.03, 0, { seg: 12 });
    ctx.box(0.05, 0.03, 0.02, 'copper', 0, h + 0.015, 0);
    ctx.box(0.006, 0.12, 0.006, 'copper', 0.034, -0.03, 0);
  }
  ctx.mark('Composite sheds', 0, h * 0.6, 0.06);
  ctx.mark('Stress cone (field control)', 0, 0.04, 0.037);
  ctx.mark('Cable lug', 0, h + 0.02, 0.012);
  ctx.mark('Grounded shield connection', 0.035, -0.04, 0.005);
  ctx.mark('MV cable (from the switchgear)', 0, -0.25, 0.031);
}

/** Air-core reactor on three support insulators (STATCOM connection reactor). */
export function airCoreReactor(ctx) {
  const yc = 0.6;
  const hc = 0.9;
  if (ctx.low) ctx.bushing(0.6, 0.04, 0.09, 5, 'insulatorGrey', 0, 0, 0);
  else for (let k = 0; k < 3; k++) {
    const a = (k / 3) * TAU + Math.PI / 6;
    ctx.bushing(0.6, 0.03, 0.07, 5, 'insulatorGrey', Math.cos(a) * 0.22, 0, Math.sin(a) * 0.22);
  }
  if (ctx.low) ctx.lathe([[0.2, 0], [0.36, 0], [0.36, hc], [0.2, hc], [0.2, 0]], 'winding', 0, yc, 0, { seg: 24 });
  else {
    // two concentric layers with a cooling duct between them
    ctx.lathe([[0.2, 0], [0.27, 0], [0.27, hc], [0.2, hc], [0.2, 0]], 'winding', 0, yc, 0, { seg: 24 });
    ctx.lathe([[0.29, 0], [0.36, 0], [0.36, hc], [0.29, hc], [0.29, 0]], 'winding', 0, yc, 0, { seg: 24 });
    for (const y of [yc, yc + hc]) for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU;
      ctx.box(0.4, 0.035, 0.05, 'aluminium', Math.cos(a) * 0.2, y, Math.sin(a) * 0.2, { ry: -a });
    }
    ctx.box(0.12, 0.03, 0.06, 'aluminium', 0.43, yc + hc, 0);
    ctx.box(0.12, 0.03, 0.06, 'aluminium', -0.43, yc, 0);
  }
  if (ctx.high) for (const f of [0.25, 0.5, 0.75]) torus(ctx, 0.362, 0.006, 'darkSteel', 0, yc + hc * f, 0, { rx: Math.PI / 2, ts: 32 });
  if (ctx.low) for (const y of [yc, yc + hc]) ctx.box(0.78, 0.04, 0.06, 'darkSteel', 0, y, 0);
  ctx.mark('Aluminum winding (epoxy-impregnated)', 0, yc + hc * 0.55, 0.36);
  ctx.mark('Cooling duct between layers', 0, yc + hc + 0.02, 0.28);
  ctx.mark('Spider arms', 0.3, yc + hc, 0.17);
  ctx.mark('Support insulators', 0.19, 0.3, 0.11);
  ctx.mark('Terminal', 0.47, yc + hc + 0.02, 0);
}

/* ---------- high-voltage switchyard and secondary equipment ---------- */

/** Galvanized steel support column with a top plate and a small foundation. */
export function support(ctx, h, w = 0.22) {
  ctx.box(w, h, w, 'galvanized', 0, h / 2, 0);
  ctx.box(w * 2.2, 0.05, w * 2.2, 'galvanized', 0, h - 0.025, 0);
  if (!ctx.low) {
    ctx.box(w * 2.6, 0.12, w * 2.6, 'concrete', 0, 0.06, 0);
    ctx.box(w * 1.6, 0.03, w * 1.6, 'galvanized', 0, 0.135, 0);
    ctx.box(0.012, h * 0.5, 0.004, 'earthGreen', w / 2 + 0.003, h * 0.25, w * 0.3);
  }
  if (ctx.high) for (const sx of [-1, 1]) for (const sz of [-1, 1]) ctx.cyl(0.012, 0.012, 0.05, 'steel', sx * w * 0.65, 0.17, sz * w * 0.65, { seg: 6 });
  ctx.mark('Steel support column', w / 2, h * 0.4, w / 2);
}

/** One pole of a live-tank SF6 circuit breaker on its support (hs) with an interrupter column (hi). */
export function sf6Pole(ctx, hs, hi) {
  support(ctx, hs, 0.24);
  ctx.box(0.4, 0.32, 0.4, 'galvanized', 0, hs + 0.16, 0);
  const h1 = hi * 0.5;
  ctx.bushing(h1, 0.1, 0.17, Math.max(4, Math.round(h1 * 8)), 'insulatorGrey', 0, hs + 0.32, 0);
  const y1 = hs + 0.32 + h1;
  ctx.cyl(0.17, 0.17, 0.1, 'galvanized', 0, y1 + 0.05, 0, { seg: 16 });
  ctx.box(0.3, 0.05, 0.12, 'copper', 0.25, y1 + 0.05, 0);
  const h2 = hi * 0.5;
  ctx.bushing(h2, 0.13, 0.2, Math.max(4, Math.round(h2 * 8)), 'insulatorGrey', 0, y1 + 0.1, 0);
  const y2 = y1 + 0.1 + h2;
  ctx.cyl(0.2, 0.2, 0.16, 'galvanized', 0, y2 + 0.08, 0, { seg: 16 });
  ctx.box(0.3, 0.05, 0.12, 'copper', -0.25, y2 + 0.08, 0);
  if (!ctx.low) {
    ctx.box(0.1, 0.12, 0.06, 'dark', 0, hs + 0.2, 0.23);
    ctx.cyl(0.04, 0.04, 0.015, 'dial', 0, hs + 0.22, 0.267, { rx: Math.PI / 2, seg: 16 });
    ctx.cyl(0.012, 0.012, 0.05, 'copper', 0.13, hs + 0.08, 0.22, { rx: Math.PI / 2, seg: 8 });
    torus(ctx, 0.205, 0.018, 'aluminium', 0, y2 + 0.08, 0, { rx: Math.PI / 2 });
  }
  if (ctx.high) for (let a = 0; a < 8; a++) ctx.box(0.02, 0.015, 0.02, 'steel', Math.cos((a / 8) * TAU) * 0.15, y1 + 0.1, Math.sin((a / 8) * TAU) * 0.15);
  ctx.mark('Interrupter (SF6 gas chamber)', 0, y1 + 0.1 + h2 * 0.5, 0.2);
  ctx.mark('Support insulator (operating rod inside)', 0, hs + 0.32 + h1 * 0.5, 0.17);
  ctx.mark('Terminal pads', 0.36, y1 + 0.05, 0.06);
  ctx.mark('SF6 density monitor', 0, hs + 0.22, 0.28);
  ctx.mark('Linkage housing', 0.15, hs + 0.3, 0.2);
  return y2 + 0.16;
}

/** Spring operating mechanism cabinet and the linkage that drives the three poles (along z, span ±ph). */
export function breakerDrive(ctx, hs, ph) {
  ctx.rbox(0.62, 0.95, 0.45, 'cabinet', 0, 1.25, 0.36, { r: 0.02 });
  if (!ctx.low) {
    ctx.box(0.2, 0.08, 0.01, 'red', -0.12, 1.5, 0.586);
    ctx.box(0.2, 0.08, 0.01, 'screenGreen', 0.12, 1.5, 0.586);
    ctx.handle(0.24, 1.2, 0.585);
    ctx.box(0.1, 0.05, 0.01, 'yellow', -0.12, 1.36, 0.588);
    ctx.box(0.08, 0.03, 0.01, 'dial', 0.12, 1.36, 0.588);
    ctx.cyl(0.025, 0.025, 0.015, 'black', 0, 1.62, 0.59, { rx: Math.PI / 2, seg: 12 });
    ctx.row(3, 0.04, 0.04, 0.04, 'black', -0.15, 0.76, 0.36, [0.15, 0, 0]);
    ctx.box(0.12, 0.12, 0.12, 'galvanized', 0, hs + 0.16, 0.36);
  }
  ctx.box(0.05, hs - 1.7, 0.05, 'steel', 0, (hs + 1.7) / 2 - 0.05, 0.36);
  ctx.box(0.06, 0.06, 2 * ph, 'steel', 0, hs + 0.16, 0.24);
  ctx.mark('Spring operating mechanism', 0, 1.1, 0.59);
  ctx.mark('Open / close buttons', 0, 1.5, 0.595);
  ctx.mark('Spring charged indicator', -0.12, 1.36, 0.595);
  ctx.mark('Operations counter', 0.12, 1.36, 0.595);
  ctx.mark('Vertical drive rod', 0.03, (hs + 1.7) / 2, 0.36);
  ctx.mark('Linkage to the three poles', 0, hs + 0.2, 0.24 + ph * 0.5);
}

/** Oil-immersed inverted current transformer on its support: porcelain column, head tank on top. */
export function ctHead(ctx, hs, hp) {
  support(ctx, hs, 0.22);
  ctx.box(0.5, 0.25, 0.5, 'tank', 0, hs + 0.125, 0);
  ctx.bushing(hp, 0.1, 0.18, Math.max(5, Math.round(hp * 8)), 'porcelainBrown', 0, hs + 0.25, 0);
  const y = hs + 0.25 + hp;
  ctx.cyl(0.24, 0.24, 0.62, 'tank', 0, y + 0.22, 0, { rz: Math.PI / 2, seg: 20 });
  for (const sx of [-1, 1]) ctx.box(0.12, 0.05, 0.1, 'copper', sx * 0.37, y + 0.24, 0);
  if (!ctx.low) {
    ctx.cyl(0.06, 0.06, 0.1, 'glass', 0, y + 0.5, 0, { seg: 10 });
    ctx.box(0.25, 0.2, 0.06, 'dark', 0, hs + 0.125, 0.28);
    ctx.box(0.06, 0.04, 0.02, 'copper', 0.2, hs + 0.05, 0.26);
    ctx.cyl(0.2, 0.2, 0.04, 'tank', 0, y + 0.0, 0, { seg: 16 });
  }
  if (ctx.high) for (const sx of [-1, 1]) ctx.plate([sx < 0 ? 'P1' : 'P2'], 0.08, 0.04, sx * 0.37, y + 0.33, 0.05, 0, { bg: '#e9ebe8', fg: '#1d2329', center: true, border: false });
  ctx.mark('Head tank (secondary cores inside)', 0, y + 0.22, 0.25);
  ctx.mark('Primary terminals P1 / P2', 0.42, y + 0.26, 0.06);
  ctx.mark('Porcelain insulator (oil-filled)', 0, hs + 0.25 + hp * 0.5, 0.18);
  ctx.mark('Oil level window', 0, y + 0.5, 0.07);
  ctx.mark('Secondary terminal box', 0, hs + 0.125, 0.31);
  return y + 0.46;
}

/** Capacitor voltage transformer on its support: electromagnetic unit box and two capacitor stacks. */
export function cvtColumn(ctx, hs, hc) {
  support(ctx, hs, 0.2);
  ctx.rbox(0.55, 0.55, 0.45, 'tank', 0, hs + 0.275, 0, { r: 0.03 });
  if (!ctx.low) {
    ctx.box(0.22, 0.22, 0.04, 'dark', 0, hs + 0.25, 0.24);
    ctx.box(0.06, 0.1, 0.01, 'glass', 0.2, hs + 0.42, 0.23);
    ctx.cyl(0.03, 0.03, 0.12, 'porcelainWhite', 0.33, hs + 0.35, 0, { rz: Math.PI / 2, seg: 10 });
  }
  const n = Math.max(4, Math.round(hc * 7));
  ctx.bushing(hc / 2, 0.09, 0.16, Math.round(n / 2), 'porcelainBrown', 0, hs + 0.55, 0);
  ctx.cyl(0.14, 0.14, 0.06, 'galvanized', 0, hs + 0.55 + hc / 2, 0, { seg: 16 });
  ctx.bushing(hc / 2, 0.09, 0.16, Math.round(n / 2), 'porcelainBrown', 0, hs + 0.58 + hc / 2, 0);
  const y = hs + 0.58 + hc;
  ctx.cyl(0.16, 0.16, 0.1, 'galvanized', 0, y + 0.05, 0, { seg: 16 });
  ctx.box(0.06, 0.2, 0.06, 'copper', 0, y + 0.2, 0);
  if (!ctx.low) torus(ctx, 0.2, 0.018, 'aluminium', 0, y + 0.05, 0, { rx: Math.PI / 2 });
  ctx.mark('Upper capacitor stack', 0, hs + 0.58 + hc * 0.75, 0.16);
  ctx.mark('Lower capacitor stack', 0, hs + 0.55 + hc * 0.25, 0.16);
  ctx.mark('Electromagnetic unit (EMU)', -0.15, hs + 0.42, 0.23);
  ctx.mark('Secondary terminal box', 0, hs + 0.25, 0.26);
  ctx.mark('Carrier (HF) terminal', 0.39, hs + 0.35, 0);
  ctx.mark('Line terminal', 0, y + 0.22, 0.03);
  return y + 0.3;
}

/** Center-break disconnector for one phase on two supports (along x) with a grounding blade. Returns the terminal height. */
export function hvDisconnector(ctx, hs, span, hp, o = {}) {
  for (const x of [-span / 2, span / 2]) ctx.within(ctx.group(x, 0, 0), () => support(ctx, hs, 0.18));
  ctx.box(span + 0.5, 0.16, 0.16, 'galvanized', 0, hs + 0.08, 0);
  for (const x of [-span / 2, span / 2]) {
    ctx.cyl(0.12, 0.12, 0.1, 'galvanized', x, hs + 0.21, 0, { seg: 12 });
    ctx.bushing(hp, 0.06, 0.12, Math.max(4, Math.round(hp * 6)), 'insulatorGrey', x, hs + 0.26, 0);
  }
  const yb = hs + 0.26 + hp + 0.05;
  ctx.box(span, 0.05, 0.06, 'copper', 0, yb, 0);
  for (const x of [-span / 2, span / 2]) ctx.box(0.16, 0.08, 0.14, 'galvanized', x, yb, 0);
  ctx.box(0.3, 0.45, 0.25, 'cabinet', 0, 1.0, 0.25);
  let ex = 0;
  if (o.earth !== false) {
    ex = ((o.earth === 'left' ? -1 : 1) * span) / 2;
    ctx.box(0.05, hp * 0.9, 0.05, 'red', ex + Math.sign(ex) * 0.22, hs + 0.26 + hp * 0.45, 0);
  }
  if (!ctx.low) {
    ctx.box(0.12, 0.1, 0.1, 'copper', 0, yb, 0);
    ctx.box(span, 0.03, 0.03, 'steel', 0, hs + 0.2, 0.12);
    if (hs > 1.3) ctx.box(0.03, hs - 1.07, 0.03, 'steel', 0, (hs + 1.385) / 2, 0.2);
    ctx.box(0.02, 0.1, 0.02, 'handle', 0.1, 1.0, 0.385);
    if (o.earth !== false) ctx.box(0.06, 0.08, 0.06, 'copper', ex + Math.sign(ex) * 0.16, yb - 0.05, 0);
  }
  if (ctx.high) ctx.row(4, 0.012, 0.08, 0.02, 'copper', -0.03, yb + 0.07, 0, [0.02, 0, 0]);
  ctx.mark('Rotating post insulator', -span / 2, hs + 0.26 + hp * 0.5, 0.12);
  ctx.mark('Main blade (center break)', -span / 4, yb + 0.03, 0.04);
  ctx.mark('Contact jaw', 0, yb + 0.05, 0.06);
  if (o.earth !== false) ctx.mark('Grounding blade', ex + Math.sign(ex) * 0.22, hs + 0.26 + hp * 0.45, 0.03);
  ctx.mark('Motor drive box', 0, 1.0, 0.38);
  ctx.mark('Base frame', span / 4, hs + 0.08, 0.08);
  return yb + 0.04;
}

/** Surge arrester on a steel support. Returns the top height. */
export function arresterOnSupport(ctx, hs, ha) {
  support(ctx, hs, 0.2);
  ctx.within(ctx.group(0, hs, 0), () => surgeArrester(ctx, ha));
  return hs + ha + 0.05;
}

/** Outdoor control cabinet (local control, interlocks, terminals). */
export function kiosk(ctx, w, h, d) {
  const fz = d / 2;
  ctx.box(w + 0.1, 0.15, d + 0.1, 'concrete', 0, 0.075, 0);
  ctx.rbox(w, h, d, 'cabinet', 0, 0.15 + h / 2, 0, { r: 0.02 });
  if (!ctx.low) {
    ctx.box(w * 0.9, 0.04, d + 0.06, 'cabinet', 0, 0.17 + h, 0);
    ctx.handle(w * 0.36, 0.15 + h * 0.5, fz + 0.001);
    ctx.box(w * 0.3, 0.05, 0.01, 'screenGreen', -w * 0.2, 0.15 + h * 0.8, fz + 0.006);
    ctx.box(w * 0.5, h * 0.2, 0.006, 'dial', -w * 0.12, 0.15 + h * 0.62, fz + 0.004);
    ctx.box(w * 0.4, 0.008, 0.008, 'black', -w * 0.12, 0.15 + h * 0.62, fz + 0.008);
    ctx.row(3, 0.022, 0.022, 0.01, 'red', -w * 0.3, 0.15 + h * 0.62, fz + 0.01, [w * 0.18, 0, 0]);
    ctx.cyl(0.025, 0.025, 0.015, 'black', -w * 0.25, 0.15 + h * 0.42, fz + 0.008, { rx: Math.PI / 2, seg: 12 });
    ctx.box(0.03, 0.03, 0.012, 'screenGreen', -w * 0.08, 0.15 + h * 0.42, fz + 0.006);
    ctx.box(0.03, 0.03, 0.012, 'red', w * 0.05, 0.15 + h * 0.42, fz + 0.006);
    ctx.row(3, 0.03, 0.04, 0.04, 'black', w / 2 + 0.015, 0.25, -d * 0.25, [0, 0, d * 0.25]);
    ctx.box(w * 0.4, h * 0.08, 0.006, 'vent', 0, 0.15 + h * 0.12, fz + 0.004, { uv: [2, 1] });
  }
  ctx.mark('Mimic diagram with position lamps', -w * 0.12, 0.15 + h * 0.66, fz + 0.01);
  ctx.mark('Local / remote switch', -w * 0.25, 0.15 + h * 0.42, fz + 0.016);
  ctx.mark('Open / close buttons', 0, 0.15 + h * 0.36, fz + 0.012);
  ctx.mark('Terminals inside (CT / VT wiring)', w * 0.2, 0.15 + h * 0.5, fz);
  ctx.mark('Cable glands', w / 2 + 0.03, 0.25, 0);
  ctx.mark('Heater vent', 0, 0.15 + h * 0.12, fz + 0.008);
}

/** Neutral resistor: stainless steel resistor grids in a ventilated cage (open front) on legs. */
export function resistorCage(ctx, w, h, d) {
  for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) for (const z of [-d / 2 + 0.05, d / 2 - 0.05]) ctx.box(0.06, 0.45, 0.06, 'galvanized', x, 0.225, z);
  ctx.box(w, 0.05, d, 'galvanized', 0, 0.475, 0);
  const yc = 0.5 + h / 2;
  if (ctx.low) ctx.box(w, h, d, 'vent', 0, yc, 0, { uv: [3, 4] });
  else {
    // mesh back and sides; the front is a grille of bars, so the grids stay visible
    ctx.box(w, h, 0.01, 'vent', 0, yc, -d / 2 + 0.005, { uv: [3, 4] });
    for (const sx of [-1, 1]) ctx.box(0.01, h, d, 'vent', sx * (w / 2 - 0.005), yc, 0, { uv: [4, 4] });
    ctx.row(9, 0.008, h, 0.008, 'galvanized', -w / 2 + w / 10, yc, d / 2 - 0.004, [w / 10, 0, 0]);
    ctx.box(w, 0.03, 0.02, 'galvanized', 0, 0.5 + h * 0.5, d / 2 - 0.006);
  }
  ctx.box(w + 0.06, 0.06, d + 0.06, 'galvanized', 0, 0.5 + h + 0.03, 0);
  if (!ctx.low) {
    for (let k = 0; k < 4; k++) {
      const y = 0.65 + (k * (h - 0.3)) / 3;
      ctx.box(w * 0.8, 0.05, d * 0.7, 'heatsink', 0, y, 0);
      if (ctx.high) ctx.row(7, w * 0.8, 0.012, 0.01, 'steel', 0, y + 0.032, -d * 0.3, [0, 0, d * 0.1]);
      for (const sx of [-1, 1]) ctx.cyl(0.02, 0.02, 0.07, 'porcelainWhite', sx * w * 0.43, y, 0, { seg: 8 });
    }
    ctx.box(0.02, h - 0.3, 0.02, 'steel', w * 0.38, 0.65 + (h - 0.3) / 2, d * 0.3);
    ctx.bushing(0.35, 0.03, 0.07, 3, 'insulatorGrey', 0, 0.5 + h + 0.06, 0);
    ctx.box(0.08, 0.015, 0.04, 'aluminium', 0, 0.5 + h + 0.42, 0);
    ctx.box(0.06, 0.04, 0.02, 'copper', w / 2 - 0.08, 0.5, d / 2 + 0.02);
    ctx.box(0.015, 0.45, 0.004, 'earthGreen', w / 2 - 0.08, 0.25, d / 2 + 0.03);
  }
  ctx.mark('Stainless-steel resistor grids', 0, 0.65 + (h - 0.3) / 3, d * 0.36);
  ctx.mark('Grid insulators', w * 0.43, 0.65, 0.04);
  ctx.mark('Neutral bushing (cable from the transformer)', 0, 0.5 + h + 0.25, 0.07);
  ctx.mark('Ground terminal', w / 2 - 0.08, 0.5, d / 2 + 0.03);
  ctx.mark('Ventilated enclosure', -w / 2, 0.5 + h * 0.7, d * 0.3);
}

/**
 * Relay or metering panel: gray cabinet with a glass door and devices behind it.
 * o: { devices, screen: index of the device with a green screen, names: callout per device (from the top) }
 */
export function relayPanel(ctx, w, h, d, o = {}) {
  const fz = d / 2;
  ctx.rbox(w, h, d, 'cabinet', 0, h / 2, 0, { r: 0.015 });
  if (!ctx.low) ctx.box(w * 0.86, h * 0.86, 0.01, 'steel', 0, h * 0.5, fz + 0.001);
  const devices = o.devices || 4;
  for (let k = 0; k < devices; k++) {
    const y = h * 0.82 - (k * (h * 0.6)) / Math.max(1, devices);
    ctx.box(w * 0.7, h * 0.09, 0.02, 'dark', 0, y, fz + 0.005);
    if (!ctx.low) {
      ctx.box(w * 0.18, h * 0.04, 0.01, o.screen === k ? 'screenGreen' : 'screen', -w * 0.18, y, fz + 0.018);
      ctx.row(3, 0.02, 0.02, 0.01, 'led', w * 0.08, y + h * 0.015, fz + 0.018, [0.04, 0, 0]);
      ctx.row(4, 0.016, 0.016, 0.008, 'black', w * 0.05, y - h * 0.022, fz + 0.018, [0.025, 0, 0]);
    }
    if (ctx.high) ctx.box(0.012, 0.012, 0.008, 'ledRed', w * 0.28, y + h * 0.015, fz + 0.018);
    if (o.names && o.names[k]) ctx.mark(o.names[k], -w * 0.18, y, fz + 0.025);
  }
  if (!ctx.low) {
    doorFrame(ctx, w, h, d);
    ctx.handle(w * 0.4, h * 0.5, fz + 0.035);
    for (let k = 0; k < 6; k++) ctx.box(0.05, 0.05, 0.01, k % 3 === 0 ? 'red' : 'black', -w * 0.3 + k * 0.1, h * 0.15, fz + 0.006);
    ctx.row(10, 0.012, 0.05, 0.03, 'terminal', -w * 0.38, h * 0.08, fz + 0.016, [0.018, 0, 0]);
    ctx.row(4, 0.02, 0.06, 0.04, 'porcelainWhite', w * 0.12, h * 0.08, fz + 0.02, [0.03, 0, 0]);
  }
  ctx.mark('Test switches (isolate the relay for testing)', -w * 0.3 + 0.25, h * 0.15, fz + 0.015);
  ctx.mark('Terminal blocks and MCBs', 0, h * 0.08, fz + 0.035);
}

/** Battery cabinet with rows of 2 V cells on shelves behind a glass door (front +z). */
export function batteryCabinet(ctx, w, h, d, shelves = 5) {
  const fz = d / 2;
  ctx.rbox(w, h, d, 'cabinet', 0, h / 2, 0, { r: 0.015 });
  const sh = (h - 0.35) / shelves;
  if (!ctx.low) {
    ctx.box(w * 0.86, h * 0.9, 0.01, 'steel', 0, h * 0.5, fz + 0.001);
    for (let k = 0; k < shelves; k++) {
      const y = 0.15 + k * sh;
      ctx.box(w * 0.84, 0.025, 0.08, 'darkSteel', 0, y, fz + 0.04);
      ctx.row(5, w * 0.15, sh * 0.72, 0.07, 'black', -w * 0.34, y + 0.0125 + sh * 0.36, fz + 0.04, [w * 0.17, 0, 0]);
      ctx.row(5, 0.025, 0.02, 0.01, 'red', -w * 0.37, y + sh * 0.72 + 0.02, fz + 0.08, [w * 0.17, 0, 0]);
      ctx.row(5, 0.025, 0.02, 0.01, 'black', -w * 0.31, y + sh * 0.72 + 0.02, fz + 0.08, [w * 0.17, 0, 0]);
      ctx.row(4, w * 0.1, 0.012, 0.012, 'copper', -w * 0.255, y + sh * 0.72 + 0.032, fz + 0.085, [w * 0.17, 0, 0]);
      if (ctx.high) ctx.row(5, 0.03, 0.02, 0.008, 'pcb', -w * 0.34, y + sh * 0.5, fz + 0.08, [w * 0.17, 0, 0]);
    }
    ctx.box(w * 0.3, 0.12, 0.05, 'dark', 0, h - 0.12, fz + 0.03);
    ctx.box(0.03, 0.06, 0.02, 'red', w * 0.08, h - 0.12, fz + 0.06);
    doorFrame(ctx, w, h, d);
  }
  ctx.mark('2 V VRLA cell', -w * 0.34, 0.15 + sh * 0.45, fz + 0.08);
  ctx.mark('Intercell connector', -w * 0.255, 0.15 + sh * 0.72 + 0.04, fz + 0.09);
  ctx.mark('Cell voltage monitor', -w * 0.17, 0.15 + sh * 1.5, fz + 0.085);
  ctx.mark('Battery fuse switch', 0, h - 0.12, fz + 0.06);
}

/** Frame of a glass cabinet door (the glass itself is left out so the devices behind stay visible). */
function doorFrame(ctx, w, h, d) {
  const z = d / 2 + 0.025;
  for (const x of [-w * 0.45, w * 0.45]) ctx.box(0.03, h * 0.9, 0.02, 'cabinet', x, h * 0.5, z);
  for (const y of [h * 0.05, h * 0.95]) ctx.box(w * 0.93, 0.03, 0.02, 'cabinet', 0, y, z);
}

/* ---------- gas-insulated switchgear (GIS) ---------- */

const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vmul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const vlen = (a) => Math.hypot(a[0], a[1], a[2]);
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vnorm = (a) => vmul(a, 1 / (vlen(a) || 1));

/** Two unit vectors at right angles to the direction d (and to each other). */
function across(d) {
  const u = vnorm(vcross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  return [u, vcross(d, u)];
}

/** Closed cylinder from a to b (radius r at a, o.r2 at b). */
export function cylAB(ctx, a, b, r, mat, o = {}) {
  const THREE = T(ctx);
  const d = vsub(b, a);
  const L = vlen(d);
  if (L < 1e-6) return null;
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...vnorm(d)));
  return ctx.mesh(new THREE.CylinderGeometry(o.r2 ?? r, r, L, ctx.seg(o.seg || 24), 1, !!o.open), mat, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, { ...o, quaternion: q });
}

/**
 * One GIS module: a grounded metal tube from a to b, filled with SF6, with
 * flanges at both ends. o.see draws the tube see-through with what is inside
 * (o.phases 3: three conductors of a three-phase enclosure, else one), cone
 * spacers at the ends; o.barrier [atA, atB] marks gas-tight barrier insulators
 * (a green band between the flanges).
 */
export function gisModule(ctx, a, b, r, o = {}) {
  const d = vsub(b, a);
  const L = vlen(d);
  if (L < 1e-6) return;
  const n = vmul(d, 1 / L);
  const see = !!o.see;
  cylAB(ctx, a, b, r, see ? 'gisGhost' : 'gisEnclosure', { open: see, shadow: !see, seg: o.seg || 28 });
  const fl = Math.min(0.05, L * 0.12);
  const bar = o.barrier || [];
  if (!ctx.low && o.flanges !== false) {
    [[a, 1, bar[0]], [b, -1, bar[1]]].forEach(([p, s, barrier]) => {
      cylAB(ctx, p, vadd(p, vmul(n, s * fl)), r * 1.13, see ? 'gisGhost' : 'gisFlange', { seg: o.seg || 28, open: see });
      if (barrier) cylAB(ctx, vadd(p, vmul(n, -s * 0.012)), vadd(p, vmul(n, s * 0.012)), r * 1.1, 'resinGreen', { seg: o.seg || 28 });
    });
  }
  if (!see) return;
  const ph = o.phases || 1;
  const rc = o.conductor || (ph === 3 ? r * 0.1 : r * 0.24);
  const ends = o.inset ? [vadd(a, vmul(n, o.inset[0] || 0)), vsub(b, vmul(n, o.inset[1] || 0))] : [a, b];
  if (ph === 3) {
    const [u, w] = across(n);
    for (let k = 0; k < 3; k++) {
      const ang = (k / 3) * TAU + Math.PI / 2;
      const off = vadd(vmul(u, Math.cos(ang) * r * 0.42), vmul(w, Math.sin(ang) * r * 0.42));
      cylAB(ctx, vadd(ends[0], off), vadd(ends[1], off), rc, PHASE_MATS[k], { seg: 12 });
    }
  } else cylAB(ctx, ends[0], ends[1], rc, 'aluminium', { seg: 16 });
  if (o.spacers !== false && !ctx.low) {
    [[a, 1], [b, -1]].forEach(([p, s], k) => {
      if (o.spacers && o.spacers[k] === false) return;
      cylAB(ctx, vadd(p, vmul(n, s * 0.03)), vadd(p, vmul(n, s * (0.03 + r * 0.45))), r * 0.97, (bar[k] ? 'resinGreen' : 'resin'), { r2: r * 0.42, seg: 24 });
    });
  }
}

/** A run of GIS modules through points, with round junction housings at the bends. */
export function gisRun(ctx, pts, r, o = {}) {
  for (let i = 1; i < pts.length; i++) gisModule(ctx, pts[i - 1], pts[i], r, { ...o, barrier: [i === 1 && o.barrier?.[0], i === pts.length - 1 && o.barrier?.[1]], spacers: [i === 1, i === pts.length - 1] });
  for (let i = 1; i < pts.length - 1; i++) gisJoint(ctx, pts[i], r, o);
}

/** Round junction housing (elbow or T) of a GIS run. */
export function gisJoint(ctx, p, r, o = {}) {
  ctx.sphere(r * 1.04, o.see ? 'gisGhost' : 'gisEnclosure', p[0], p[1], p[2], { seg: 24, shadow: !o.see });
  if (o.see) ctx.sphere(o.phases === 3 ? r * 0.2 : r * 0.3, 'aluminium', p[0], p[1], p[2], { seg: 12 });
}

/** Flat end cover of a GIS tube at p, facing along dir. */
export function gisCover(ctx, p, dir, r, o = {}) {
  const n = vnorm(dir);
  cylAB(ctx, p, vadd(p, vmul(n, 0.06)), r * 1.13, o.see ? 'gisGhost' : 'gisFlange', { seg: 28 });
  if (ctx.high && !o.see) cylAB(ctx, vadd(p, vmul(n, 0.06)), vadd(p, vmul(n, 0.08)), r * 0.35, 'gisEnclosure', { seg: 16 });
}

/** SF6 density monitor (dial gauge on a short pipe) at p, the dial facing along dir (x or z axis). */
export function densityMonitor(ctx, p, dir = [0, 0, 1]) {
  if (ctx.low) return;
  const n = vnorm(dir);
  const q = vadd(p, vmul(n, 0.09));
  cylAB(ctx, p, q, 0.012, 'steel', { seg: 8 });
  cylAB(ctx, q, vadd(q, vmul(n, 0.035)), 0.055, 'darkSteel', { seg: 18 });
  cylAB(ctx, vadd(q, vmul(n, 0.035)), vadd(q, vmul(n, 0.04)), 0.047, 'dial', { seg: 18 });
  if (ctx.high) cylAB(ctx, vadd(q, vmul(n, 0.04)), vadd(q, vmul(n, 0.044)), 0.03, 'screenGreen', { seg: 12, r2: 0.003 });
}

/** Position indicator and motor drive box of a GIS switch, on the face at p (facing dir). */
export function gisDrive(ctx, p, dir, w = 0.22, h = 0.28) {
  const n = vnorm(dir);
  const c = vadd(p, vmul(n, 0.1));
  const ry = Math.atan2(n[0], n[2]);
  ctx.rbox(w, h, 0.2, 'cabinet', c[0], c[1], c[2], { r: 0.015, ry });
  if (ctx.low) return c;
  const f = vadd(p, vmul(n, 0.205));
  ctx.box(w * 0.5, w * 0.3, 0.01, 'dial', f[0], f[1] + h * 0.15, f[2], { ry });
  ctx.box(w * 0.36, 0.02, 0.012, 'black', f[0], f[1] + h * 0.15, f[2] + n[2] * 0.004 + n[0] * 0.004, { ry, rz: Math.PI / 5 });
  ctx.cyl(0.02, 0.02, 0.03, 'black', f[0], f[1] - h * 0.22, f[2], { rx: Math.abs(n[2]) > 0.5 ? Math.PI / 2 : 0, rz: Math.abs(n[0]) > 0.5 ? Math.PI / 2 : 0, seg: 10 });
  return c;
}

/** Outdoor SF6-to-air bushing (composite) standing on a GIS end flange at the origin; returns the terminal height. */
export function sf6AirBushing(ctx, h, r) {
  const rs = r * 1.75;
  ctx.cyl(r * 1.25, r * 1.25, 0.08, 'gisFlange', 0, 0.04, 0, { seg: 24 });
  ctx.bushing(h, r, rs, Math.max(6, Math.round(h * 7)), 'insulatorGrey', 0, 0.08, 0);
  ctx.cyl(r * 0.8, r * 0.8, 0.12, 'aluminium', 0, h + 0.14, 0, { seg: 16 });
  ctx.box(r * 2.2, 0.03, r * 0.9, 'aluminium', r * 0.9, h + 0.21, 0);
  if (!ctx.low && h > 2) torus(ctx, rs * 1.25, 0.025, 'aluminium', 0, h - 0.05, 0, { rx: Math.PI / 2, ts: 28 });
  return h + 0.22;
}

/**
 * Draws every copy of every sub-device at its place: the whole model of
 * open-air equipment (a switchyard bay) is just its sub-devices.
 */
export function drawParts(ctx, p, list) {
  for (const part of list) {
    const ats = Array.isArray(part.at?.[0]) ? part.at : [part.at || [0, 0, 0]];
    ats.forEach((at, i) => {
      const r = Array.isArray(part.rot) ? part.rot[i] || 0 : part.rot || 0;
      ctx.within(ctx.group(at[0], at[1], at[2], (r * Math.PI) / 180), () => part.build(ctx, p, i));
    });
  }
}
