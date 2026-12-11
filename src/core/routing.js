/**
 * Cable routing: turns two port positions into a path of points.
 * Pure math, no three.js. Power cables run in a trench at a fixed height with
 * right-angle bends; busbars run straight at port height; overhead lines sag.
 */

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const same = (a, b) => Math.abs(a[0] - b[0]) < 1e-4 && Math.abs(a[1] - b[1]) < 1e-4 && Math.abs(a[2] - b[2]) < 1e-4;

/** Removes repeated points and points in the middle of a straight run. */
export function simplifyPath(pts) {
  const out = [];
  for (const p of pts) if (!out.length || !same(out[out.length - 1], p)) out.push(p);
  for (let i = out.length - 2; i > 0; i--) {
    const a = out[i - 1];
    const b = out[i];
    const c = out[i + 1];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
    const cr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
    if (Math.hypot(...cr) < 1e-6 && dot > 0) out.splice(i, 1);
  }
  return out;
}

export function pathLength(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
  return L;
}

/** Points leaving a port down to trench height y. Returns points from the port outward. */
function leave(port, toward, y, stub) {
  const p = port.position;
  const n = port.normal;
  const pts = [p];
  if (n[1] < -0.7) {
    pts.push([p[0], y, p[2]]);
  } else if (n[1] > 0.7) {
    const up = add(p, [0, stub * 0.6, 0]);
    let h = port.exit;
    if (!h) {
      const dx = toward[0] - p[0];
      const dz = toward[2] - p[2];
      h = Math.abs(dx) >= Math.abs(dz) ? [Math.sign(dx) || 1, 0, 0] : [0, 0, Math.sign(dz) || 1];
    }
    const out = add(up, scale(h, stub * 2));
    pts.push(up, out, [out[0], y, out[2]]);
  } else {
    const out = add(p, scale([n[0], 0, n[2]], stub));
    pts.push(out, [out[0], y, out[2]]);
  }
  return pts;
}

/** Orthogonal path in the plane y between two points, through optional via points. */
function orthogonal(a, b, firstAxis, lane, via) {
  const pts = [a];
  const stops = [...(via || []).map((v) => [v[0], a[1], v[2]]), b];
  let cur = a;
  let axis = firstAxis;
  stops.forEach((s, k) => {
    const last = k === stops.length - 1;
    if (Math.abs(cur[0] - s[0]) < 1e-4 || Math.abs(cur[2] - s[2]) < 1e-4) {
      pts.push(s);
    } else if (last && !via?.length) {
      // Z shape through the middle, shifted by the lane offset
      if (axis === 'x') {
        const mx = (cur[0] + s[0]) / 2 + lane;
        pts.push([mx, a[1], cur[2]], [mx, a[1], s[2]], s);
      } else {
        const mz = (cur[2] + s[2]) / 2 + lane;
        pts.push([cur[0], a[1], mz], [s[0], a[1], mz], s);
      }
    } else {
      pts.push(axis === 'x' ? [s[0], a[1], cur[2]] : [cur[0], a[1], s[2]], s);
      axis = axis === 'x' ? 'z' : 'x';
    }
    cur = s;
  });
  return pts;
}

/**
 * Routes a connection between two world-space ports.
 * @param {{position:number[], normal:number[], exit?:number[]}} pa
 * @param {{position:number[], normal:number[], exit?:number[]}} pb
 * @param {object} o  { type, y, stub, lane, via, sag }
 * @returns {number[][]} points
 */
export function routePorts(pa, pb, o = {}) {
  const type = o.type || 'cable';
  const stub = o.stub ?? 0.45;
  if (type === 'overhead') {
    const a = pa.position;
    const b = pb.position;
    const span = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const sag = o.sag ?? Math.min(3, 0.03 * span);
    const pts = [];
    const N = 16;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]);
    }
    return pts;
  }
  if (type === 'busbar') {
    const a1 = add(pa.position, scale(pa.normal, Math.min(stub, 0.3)));
    const b1 = add(pb.position, scale(pb.normal, Math.min(stub, 0.3)));
    const mid = [b1[0], a1[1], a1[2]];
    const mid2 = [b1[0], b1[1], a1[2]];
    return simplifyPath([pa.position, a1, mid, mid2, b1, pb.position]);
  }
  const y = o.y ?? 0.3;
  const A = leave(pa, pb.position, y, pa.stub ?? stub);
  const B = leave(pb, pa.position, y, pb.stub ?? stub);
  const a = A[A.length - 1];
  const b = B[B.length - 1];
  const na = pa.normal;
  let axis;
  if (Math.abs(na[1]) < 0.7) axis = Math.abs(na[0]) >= Math.abs(na[2]) ? 'x' : 'z';
  else axis = Math.abs(b[0] - a[0]) >= Math.abs(b[2] - a[2]) ? 'x' : 'z';
  const mid = orthogonal(a, b, axis, o.lane || 0, o.via);
  return simplifyPath([...A, ...mid.slice(1, -1), ...B.reverse()]);
}
