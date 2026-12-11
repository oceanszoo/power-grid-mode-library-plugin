/**
 * Builder: the drawing toolkit passed to every equipment build function.
 *
 *   build: {
 *     medium(ctx, p) {
 *       ctx.rbox(1.0, 2.2, 3.0, 'cabinet', 0, 1.3, 0);
 *       ctx.cyl(0.05, 0.05, 1, 'copper', 0.4, 2.5, 0);
 *     }
 *   }
 *
 * Positions are local to the equipment (origin on the ground at its centre).
 * Materials are given by name (see materials.js) or as three.js materials.
 * The builder adapts detail to the level: fewer segments at lower levels.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const UP = new THREE.Vector3(0, 1, 0);

function scaleUV(geo, u, v) {
  const uv = geo.attributes.uv;
  if (!uv) return geo;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
  uv.needsUpdate = true;
  return geo;
}

export class Builder {
  /**
   * @param {import('./materials.js').MaterialLibrary} materials
   * @param {'high'|'medium'|'low'} level
   */
  constructor(materials, level = 'medium') {
    this.materials = materials;
    this.level = level;
    this.root = new THREE.Group();
    this.base = this.root;
    this.THREE = THREE;
    this._marks = [];
  }

  get high() { return this.level === 'high'; }
  get low() { return this.level === 'low'; }

  /** Radial segments adapted to the level. */
  seg(n) {
    if (this.level === 'high') return n;
    if (this.level === 'medium') return Math.max(8, Math.round(n * 0.6));
    return Math.max(6, Math.round(n * 0.35));
  }

  mat(m) {
    return this.materials.get(m);
  }

  /** A sub-group (for moving or rotating a set of parts). */
  group(x = 0, y = 0, z = 0, ry = 0, parent = this.root) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    parent.add(g);
    return g;
  }

  /** Runs fn with a sub-group as the default parent (draw a part in its own frame). */
  within(group, fn) {
    const saved = this.root;
    this.root = group;
    try {
      return fn(this);
    } finally {
      this.root = saved;
    }
  }

  /** Adds any geometry. Options: parent, rx, ry, rz, shadow (default true), name. */
  mesh(geo, mat, x = 0, y = 0, z = 0, o = {}) {
    const m = new THREE.Mesh(geo, this.mat(mat));
    m.position.set(x, y, z);
    if (o.rx) m.rotation.x = o.rx;
    if (o.ry) m.rotation.y = o.ry;
    if (o.rz) m.rotation.z = o.rz;
    if (o.quaternion) m.quaternion.copy(o.quaternion);
    m.castShadow = o.shadow !== false;
    m.receiveShadow = true;
    if (o.name) m.name = o.name;
    (o.parent || this.root).add(m);
    return m;
  }

  /** Box. o.uv = [u, v] repeats the texture (for corrugated walls, louvers). */
  box(w, h, d, mat, x, y, z, o = {}) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (o.uv) scaleUV(g, o.uv[0], o.uv[1]);
    return this.mesh(g, mat, x, y, z, o);
  }

  /** Box with rounded edges (plain box at the low level). o.r = radius. */
  rbox(w, h, d, mat, x, y, z, o = {}) {
    if (this.level === 'low') return this.box(w, h, d, mat, x, y, z, o);
    const r = Math.min(o.r ?? 0.03, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
    const g = new RoundedBoxGeometry(w, h, d, this.level === 'high' ? 3 : 2, Math.max(r, 1e-3));
    if (o.uv) scaleUV(g, o.uv[0], o.uv[1]);
    return this.mesh(g, mat, x, y, z, o);
  }

  /** Cylinder along Y. o.seg = radial segments. Use o.rx / o.rz to lay it down. */
  cyl(rTop, rBot, h, mat, x, y, z, o = {}) {
    return this.mesh(new THREE.CylinderGeometry(rTop, rBot, h, this.seg(o.seg || 24), 1, !!o.open), mat, x, y, z, o);
  }

  sphere(r, mat, x, y, z, o = {}) {
    return this.mesh(new THREE.SphereGeometry(r, this.seg(o.seg || 20), Math.max(4, this.seg((o.seg || 20) / 2)), 0, Math.PI * 2, 0, o.thetaLength || Math.PI), mat, x, y, z, o);
  }

  /** Lathe (turned shape) from [[r, y], ...] points. */
  lathe(points, mat, x, y, z, o = {}) {
    return this.mesh(new THREE.LatheGeometry(points.map((q) => new THREE.Vector2(q[0], q[1])), this.seg(o.seg || 24)), mat, x, y, z, o);
  }

  /**
   * Insulator or bushing with n sheds.
   * @param {number} h height  @param {number} rb core radius  @param {number} rs shed radius
   */
  bushing(h, rb, rs, n, mat, x, y, z, o = {}) {
    if (this.level === 'low') return this.cyl(rs * 0.8, rs * 0.9, h, mat, x, y + h / 2, z, { ...o, seg: 8 });
    const pts = [[0.001, 0], [rb * 1.8, 0], [rb * 1.8, 0.04], [rb, 0.04]];
    const nn = this.level === 'high' ? n : Math.max(2, Math.ceil(n / 2));
    const s = (h - 0.12) / nn;
    for (let k = 0; k < nn; k++) {
      const yy = 0.06 + k * s;
      pts.push([rb, yy + s * 0.15], [rs, yy + s * 0.4], [rs, yy + s * 0.55], [rb, yy + s * 0.8]);
    }
    pts.push([rb, h], [0.001, h]);
    return this.lathe(pts, mat, x, y, z, o);
  }

  /** A round bar between two points (cables, pipes). */
  bar(a, b, r, mat, o = {}) {
    const A = new THREE.Vector3(...a);
    const B = new THREE.Vector3(...b);
    const L = A.distanceTo(B);
    if (L < 1e-6) return null;
    const q = new THREE.Quaternion().setFromUnitVectors(UP, B.clone().sub(A).normalize());
    const geo = o.square ? new THREE.BoxGeometry(r, L, r) : new THREE.CylinderGeometry(r, r, L + (o.extend ? 2 * r : 0), this.seg(o.seg || 8), 1, true);
    return this.mesh(geo, mat, (A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2, { ...o, quaternion: q });
  }

  /** A polyline of round bars (cheap tube with sharp corners). */
  pipe(points, r, mat, o = {}) {
    const out = [];
    for (let i = 1; i < points.length; i++) out.push(this.bar(points[i - 1], points[i], r, mat, { ...o, extend: true }));
    return out;
  }

  /** A smooth tube through points (more triangles than pipe). */
  tube(points, r, mat, o = {}) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', o.tension ?? 0.1);
    return this.mesh(new THREE.TubeGeometry(curve, o.segments || Math.max(8, points.length * 8), r, this.seg(o.seg || 8)), mat, 0, 0, 0, o);
  }

  /** A flat plate with text, facing +Z (turn it with ry). */
  plate(lines, w, h, x, y, z, ry = 0, o = {}) {
    if (this.level === 'low') return null;
    const px = Math.round(Math.min(1024, Math.max(128, w * 900)));
    const m = this.materials.text(lines, { w: px, h: Math.round((px * h) / w), ...o });
    return this.mesh(new THREE.PlaneGeometry(w, h), m, x, y, z, { ry, shadow: false, parent: o.parent });
  }

  /** High-voltage warning sign facing +Z. */
  sign(x, y, z, ry = 0, size = 0.18, o = {}) {
    if (this.level === 'low') return null;
    return this.mesh(new THREE.PlaneGeometry(size, size * 0.875), this.materials.sign(), x, y, z, { ry, shadow: false, parent: o.parent });
  }

  /** Door handle (on a face pointing +Z of its parent). */
  handle(x, y, z, o = {}) {
    if (this.level !== 'high') return null;
    const g = this.group(x, y, z, o.ry || 0, o.parent);
    const vert = o.vertical !== false;
    this.box(0.025, vert ? 0.16 : 0.025, 0.025, 'handle', 0, 0, 0.02, { parent: g });
    this.box(0.04, 0.04, 0.02, 'handle', 0, vert ? 0.07 : 0, 0.005, { parent: g });
    this.box(0.04, 0.04, 0.02, 'handle', 0, vert ? -0.07 : 0, 0.005, { parent: g });
    return g;
  }

  /** Many copies of one geometry (fins, bolts). matrices: THREE.Matrix4[] */
  instanced(geo, mat, matrices, o = {}) {
    const im = new THREE.InstancedMesh(geo, this.mat(mat), matrices.length);
    matrices.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = o.shadow !== false;
    im.receiveShadow = true;
    (o.parent || this.root).add(im);
    return im;
  }

  /** A row of n copies of a box, spaced by step [dx, dy, dz] (merged later). */
  row(n, w, h, d, mat, x, y, z, step, o = {}) {
    const geo = new THREE.BoxGeometry(w, h, d);
    const ms = [];
    for (let i = 0; i < n; i++) ms.push(new THREE.Matrix4().makeTranslation(x + step[0] * i, y + step[1] * i, z + step[2] * i));
    return this.instanced(geo, mat, ms, o);
  }

  /**
   * Names a point of the model for a callout label ("Gate driver board",
   * "Heat sink"). Draws nothing: sub-device close-ups show these names next
   * to the pieces they point at. Position in the current frame (like box()).
   */
  mark(text, x = 0, y = 0, z = 0, o = {}) {
    if (this._quiet) return null;
    this._marks.push({ text: String(text), p: new THREE.Vector3(x, y, z), parent: o.parent || this.root });
    return null;
  }

  /** Runs fn without recording marks (a sub-device made of smaller ones names its own pieces). */
  quiet(fn) {
    this._quiet = (this._quiet || 0) + 1;
    try {
      return fn(this);
    } finally {
      this._quiet--;
    }
  }

  /**
   * The points named with mark(), in the frame of the builder's root:
   * [{ text, at: [x, y, z] }], one per name (the first point wins).
   */
  marks() {
    this.base.updateMatrixWorld(true);
    const inv = this.base.matrixWorld.clone().invert();
    const seen = new Set();
    const out = [];
    for (const m of this._marks) {
      if (seen.has(m.text)) continue;
      seen.add(m.text);
      m.parent.updateWorldMatrix(true, false);
      const v = m.p.clone().applyMatrix4(m.parent.matrixWorld).applyMatrix4(inv);
      out.push({ text: m.text, at: [v.x, v.y, v.z].map((a) => Math.round(a * 1000) / 1000) });
    }
    return out;
  }

  /** Concrete foundation pad. */
  pad(w, d, h = 0.18, o = {}) {
    return this.rbox(w, h, d, o.mat || (this.level === 'low' ? 'lowConcrete' : 'concrete'), o.x || 0, h / 2, o.z || 0, { r: 0.03, parent: o.parent });
  }
}
