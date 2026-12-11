/**
 * FlowRenderer: glowing particles that move along cables in the direction of
 * power flow. Speed and density follow the cable loading. Colours follow the
 * voltage class (DC orange, LV cyan, MV violet, HV pink, data green).
 * One InstancedMesh per class; a particle budget and distance culling keep
 * very large stations fast.
 */
import * as THREE from 'three';
import { VOLTAGE_CLASS } from '../core/units.js';

const CLASSES = ['dc', 'lv', 'mv', 'hv', 'data'];

class Track {
  constructor(conn) {
    this.conn = conn;
    const pts = conn.route;
    this.pts = pts;
    this.cum = [0];
    for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
    this.length = this.cum[this.cum.length - 1];
    const box = new THREE.Box3();
    for (const p of pts) box.expandByPoint(new THREE.Vector3(...p));
    this.sphere = box.getBoundingSphere(new THREE.Sphere());
    this.sphere.radius += 0.5;
    this.phase = Math.random();
  }

  /** Point at distance s along the path, written into v. */
  at(s, v) {
    const c = this.cum;
    let lo = 0;
    let hi = c.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (c[m] <= s) lo = m;
      else hi = m;
    }
    const a = this.pts[lo];
    const b = this.pts[hi];
    const t = (s - c[lo]) / Math.max(1e-9, c[hi] - c[lo]);
    return v.set(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
  }
}

export class FlowRenderer {
  /**
   * @param {import('../core/model.js').StationModel} model
   * @param {object} o { budget: max particles, maxDistance: m, showData }
   */
  constructor(model, o = {}) {
    this.model = model;
    this.budget = o.budget ?? 6000;
    this.maxDistance = o.maxDistance ?? 260;
    this.showData = o.showData ?? true;
    this.enabled = true;
    this.speedScale = 1;
    this.object = new THREE.Group();
    this.object.name = 'flow';
    this.tracks = model.connections.filter((c) => c.valid && c.route && c.length > 0.05).map((c) => new Track(c));
    this.meshes = {};
    const geo = new THREE.SphereGeometry(1, 10, 8);
    for (const k of CLASSES) {
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(VOLTAGE_CLASS[k].color).multiplyScalar(1.6), toneMapped: false });
      const m = new THREE.InstancedMesh(geo, mat, Math.max(16, Math.ceil(this.budget / (k === 'data' ? 4 : 2))));
      m.frustumCulled = false;
      m.count = 0;
      m.castShadow = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.meshes[k] = m;
      this.object.add(m);
    }
    this._v = new THREE.Vector3();
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._s = new THREE.Vector3();
    this._frustum = new THREE.Frustum();
    this._pm = new THREE.Matrix4();
    this.count = 0;
  }

  /**
   * @param {number} dt real seconds
   * @param {THREE.Camera} camera
   */
  update(dt, camera) {
    const counts = Object.fromEntries(CLASSES.map((k) => [k, 0]));
    if (!this.enabled) {
      for (const m of Object.values(this.meshes)) m.count = 0;
      this.count = 0;
      return;
    }
    this._pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this._frustum.setFromProjectionMatrix(this._pm);
    const cp = camera.position;
    // first pass: wanted particle numbers
    const work = [];
    let want = 0;
    for (const t of this.tracks) {
      const c = t.conn;
      const f = c.flow;
      if (!f || !f.energized) continue;
      const isData = c.kind === 'data';
      if (isData && !this.showData) continue;
      let load;
      let dir;
      if (isData) {
        const a = c.from.inst.state;
        const b = c.to.inst.state;
        const active = (a?.energized ?? true) && (b?.energized ?? true);
        if (!active) continue;
        load = 0.35;
        dir = Math.sin(performance.now() / 1000 / 3 + t.phase * 6) > 0 ? 1 : -1;
      } else {
        const rated = c.ratedCurrent || c.conductor?.ampacity || 1;
        load = Math.min(1.5, Math.abs(f.I) / rated);
        if (load < 0.01 && Math.abs(f.P) < 1e-4) continue;
        dir = Math.sign(f.P) || 1;
      }
      if (!this._frustum.intersectsSphere(t.sphere)) continue;
      const d = Math.max(0, cp.distanceTo(t.sphere.center) - t.sphere.radius);
      if (d > this.maxDistance) continue;
      const near = 1 / (1 + d / 60);
      const spacing = (isData ? 1.6 : 1.1) / (0.35 + load) / Math.max(0.35, near);
      const n = Math.max(2, Math.floor(t.length / spacing));
      want += n;
      work.push({ t, n, load, dir, isData, d });
    }
    const k = want > this.budget ? this.budget / want : 1;
    for (const w of work) {
      const { t, load, dir, isData } = w;
      const n = Math.max(1, Math.floor(w.n * k));
      const speed = (isData ? 2.2 : 0.8 + 3.2 * Math.min(1, load)) * this.speedScale;
      t.phase = (t.phase + (dir * speed * dt) / Math.max(1, t.length)) % 1;
      if (t.phase < 0) t.phase += 1;
      const cls = isData ? 'data' : t.conn.vclass;
      const mesh = this.meshes[cls];
      const size = (isData ? 0.06 : cls === 'mv' || cls === 'hv' ? 0.13 : 0.11) * (1 + Math.min(1, w.d / 120) * 0.8);
      this._s.setScalar(size);
      for (let i = 0; i < n; i++) {
        if (counts[cls] >= mesh.instanceMatrix.count) break;
        const u = (i / n + t.phase) % 1;
        t.at(u * t.length, this._v);
        this._v.y += 0.02;
        this._m.compose(this._v, this._q, this._s);
        mesh.setMatrixAt(counts[cls]++, this._m);
      }
    }
    let total = 0;
    for (const c of CLASSES) {
      this.meshes[c].count = counts[c];
      this.meshes[c].instanceMatrix.needsUpdate = true;
      total += counts[c];
    }
    this.count = total;
  }

  dispose() {
    for (const m of Object.values(this.meshes)) { m.geometry.dispose(); m.material.dispose(); }
    this.object.removeFromParent();
  }
}
