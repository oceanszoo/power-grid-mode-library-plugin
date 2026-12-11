/**
 * CableRenderer: draws every connection (cable, busbar, overhead line, data
 * link). All links of one kind are merged into one mesh, so even thousands of
 * cables cost only a few draw calls.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const UP = new THREE.Vector3(0, 1, 0);

function segmentGeo(a, b, r, radial, square) {
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const L = A.distanceTo(B);
  if (L < 1e-5) return null;
  const g = square ? new THREE.BoxGeometry(r * 2, L + r * 2, r * 0.8) : new THREE.CylinderGeometry(r, r, L + r * 1.6, radial, 1, true);
  const dir = B.clone().sub(A).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir);
  const m = new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(m);
  for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n);
  if (!g.index) {
    const idx = [];
    for (let i = 0; i < g.attributes.position.count; i++) idx.push(i);
    g.setIndex(idx);
  }
  return g;
}

/** Visual radius of a cable bundle (m). */
export function cableRadius(c) {
  if (c.type === 'data') return 0.018;
  if (c.type === 'overhead') return 0.03;
  if (c.type === 'busbar') return 0.05;
  const a = (c.conductor?.crossSection || 95) * (c.conductor?.parallel || 1) * (c.kind === 'dc' ? 2 : 3);
  return Math.max(0.035, Math.min(0.11, Math.sqrt(a) * 0.0022));
}

export class CableRenderer {
  /**
   * @param {import('../core/model.js').StationModel} model
   * @param {import('./materials.js').MaterialLibrary} materials
   * @param {object} o { showData: true|false|'auto', shadows }
   */
  constructor(model, materials, o = {}) {
    this.model = model;
    this.materials = materials;
    this.object = new THREE.Group();
    this.object.name = 'cables';
    this.meshes = {};
    const data = model.connections.filter((c) => c.valid && c.kind === 'data');
    this.showData = o.showData === 'auto' || o.showData == null ? data.length <= 80 : !!o.showData;
    this.build(o);
  }

  build(o) {
    const buckets = { cableDC: [], cableAC: [], cableMV: [], wire: [], copper: [], dataLink: [] };
    for (const c of this.model.connections) {
      if (!c.valid || !c.route) continue;
      let key;
      if (c.type === 'data') key = 'dataLink';
      else if (c.type === 'busbar') key = 'copper';
      else if (c.type === 'overhead') key = 'wire';
      else key = c.vclass === 'dc' ? 'cableDC' : c.vclass === 'lv' ? 'cableAC' : 'cableMV';
      const r = cableRadius(c);
      const radial = c.type === 'data' ? 4 : 8;
      for (let i = 1; i < c.route.length; i++) {
        const g = segmentGeo(c.route[i - 1], c.route[i], r, radial, c.type === 'busbar');
        if (g) buckets[key].push(g);
      }
      // DC cables are a + and − pair: add the black return conductor
      if (c.vclass === 'dc' && c.type === 'cable') {
        const off = r * 2.2;
        const shifted = offsetPath(c.route, off);
        for (let i = 1; i < shifted.length; i++) {
          const g = segmentGeo(shifted[i - 1], shifted[i], r * 0.9, radial, false);
          if (g) (buckets.black ||= []).push(g);
        }
      }
    }
    for (const [key, geos] of Object.entries(buckets)) {
      if (!geos.length) continue;
      const geo = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      const mesh = new THREE.Mesh(geo, this.materials.get(key));
      mesh.castShadow = o.shadows !== false && key !== 'dataLink';
      mesh.receiveShadow = true;
      mesh.name = 'cables:' + key;
      mesh.userData.cableKind = key;
      if (key === 'dataLink') mesh.visible = this.showData;
      this.meshes[key] = mesh;
      this.object.add(mesh);
    }
  }

  setDataVisible(v) {
    this.showData = v;
    if (this.meshes.dataLink) this.meshes.dataLink.visible = v;
  }

  /** The connection nearest to a world point (for picking cables). */
  nearest(point, maxDist = 0.6) {
    let best = null;
    let bd = maxDist;
    const p = point;
    for (const c of this.model.connections) {
      if (!c.valid || !c.route || (c.type === 'data' && !this.showData)) continue;
      for (let i = 1; i < c.route.length; i++) {
        const d = distToSegment(p, c.route[i - 1], c.route[i]);
        if (d < bd) { bd = d; best = c; }
      }
    }
    return best;
  }

  dispose() {
    for (const m of Object.values(this.meshes)) m.geometry.dispose();
    this.object.removeFromParent();
  }
}

/** A path shifted sideways (in the horizontal plane) by d metres. */
export function offsetPath(pts, d) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    let dx = b[0] - a[0];
    let dz = b[2] - a[2];
    const L = Math.hypot(dx, dz);
    if (L < 1e-6) { out.push([pts[i][0] + d, pts[i][1], pts[i][2]]); continue; }
    dx /= L;
    dz /= L;
    out.push([pts[i][0] - dz * d, pts[i][1], pts[i][2] + dx * d]);
  }
  return out;
}

function distToSegment(p, a, b) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ap = [p.x - a[0], p.y - a[1], p.z - a[2]];
  const L2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2 || 1;
  const t = Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / L2));
  return Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t);
}
