/**
 * EquipmentRenderer: draws all equipment of a station with level of detail.
 *
 * Equal equipment (same type and parameters) shares one built model per
 * level. Two drawing modes:
 *  - "objects": each piece of equipment is a THREE.LOD with its three levels
 *    (baked to a few meshes). Good for small stations and close-ups.
 *  - "instanced": one InstancedMesh per level and material for the whole
 *    group. Every frame each instance picks its level from the camera
 *    distance and is culled when outside the view. Good for 100+ containers.
 * "auto" (default) uses instanced drawing for groups with at least
 * `instanceThreshold` members.
 */
import * as THREE from 'three';
import { LEVELS, paramsKey } from '../core/registry.js';
import { Builder } from './Builder.js';
import { bakeObject, bakedToGroup } from './bake.js';

const DEG = Math.PI / 180;

/** Default switch distances (m) for an object of a given size. */
export function lodDistances(size, bias = 1) {
  const d = Math.max(size[0], size[2], size[1] * 0.7);
  return { medium: (6 + 4 * d) * bias, low: (30 + 14 * d) * bias };
}

function levelBuilds(def) {
  // fall back to the nearest level that exists
  const out = {};
  for (const l of LEVELS) {
    if (def.build[l]) out[l] = l;
  }
  const order = { high: ['high', 'medium', 'low'], medium: ['medium', 'high', 'low'], low: ['low', 'medium', 'high'] };
  for (const l of LEVELS) if (!out[l]) out[l] = order[l].find((x) => def.build[x]);
  return out;
}

class InstancedGroup {
  constructor(renderer, insts, baked, dist) {
    this.renderer = renderer;
    this.insts = insts;
    this.dist = dist;
    this.levels = {};
    this.object = new THREE.Group();
    this.object.name = 'instanced:' + insts[0].type;
    const n = insts.length;
    for (const l of LEVELS) {
      this.levels[l] = baked[l].map((p) => {
        const m = new THREE.InstancedMesh(p.geometry, p.material, n);
        m.castShadow = p.castShadow && renderer.shadows && l !== 'low';
        m.receiveShadow = true;
        m.frustumCulled = false;
        m.count = 0;
        m.userData.ids = [];
        m.userData.level = l;
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.object.add(m);
        return m;
      });
    }
    this.matrices = insts.map((e) => new THREE.Matrix4().compose(new THREE.Vector3(...e.at), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), e.rot * DEG), new THREE.Vector3(1, 1, 1)));
    this.spheres = insts.map((e) => {
      const s = e.sphere();
      return new THREE.Sphere(new THREE.Vector3(...s.center), s.radius);
    });
    this.current = new Int8Array(n).fill(-1);
  }

  update(camera, frustum, forced, stats) {
    const lists = { high: [], medium: [], low: [] };
    const cp = camera.position;
    const hidden = this.renderer.hidden;
    for (let i = 0; i < this.insts.length; i++) {
      const sp = this.spheres[i];
      if ((hidden.size && hidden.has(this.insts[i].id)) || !frustum.intersectsSphere(sp)) { this.current[i] = -1; continue; }
      let l;
      if (forced && forced !== 'auto') l = forced;
      else {
        const d = cp.distanceTo(sp.center);
        // small hysteresis so instances do not flicker at the border
        const prev = this.current[i];
        const h = 0.06;
        const dm = this.dist.medium * (prev === 0 ? 1 + h : 1 - h);
        const dl = this.dist.low * (prev <= 1 && prev >= 0 ? 1 + h : 1 - h);
        l = d < dm ? 'high' : d < dl ? 'medium' : 'low';
      }
      this.current[i] = l === 'high' ? 0 : l === 'medium' ? 1 : 2;
      lists[l].push(i);
    }
    for (const l of LEVELS) {
      const idx = lists[l];
      stats[l] += idx.length;
      for (const m of this.levels[l]) {
        m.count = idx.length;
        const ids = m.userData.ids;
        ids.length = idx.length;
        for (let k = 0; k < idx.length; k++) {
          m.setMatrixAt(k, this.matrices[idx[k]]);
          ids[k] = this.insts[idx[k]].id;
        }
        m.instanceMatrix.needsUpdate = true;
        m.boundingSphere = null;
        m.boundingBox = null;
        m.visible = idx.length > 0;
      }
    }
  }
}

export class EquipmentRenderer {
  /**
   * @param {import('../core/model.js').StationModel} model
   * @param {import('./materials.js').MaterialLibrary} materials
   * @param {object} o { lod:'auto'|'high'|'medium'|'low', mode:'auto'|'objects'|'instanced', instanceThreshold, lodBias, shadows, nameplates }
   */
  constructor(model, materials, o = {}) {
    this.model = model;
    this.materials = materials;
    this.mode = o.mode || 'auto';
    this.lod = o.lod || 'auto';
    this.instanceThreshold = o.instanceThreshold ?? 12;
    this.lodBias = o.lodBias ?? 1;
    this.shadows = o.shadows !== false;
    this.nameplates = o.nameplates !== false;
    this.object = new THREE.Group();
    this.object.name = 'equipment';
    this.groups = [];
    this.instanced = [];
    this.objects = new Map(); // id -> THREE.LOD
    this.hidden = new Set(); // ids not drawn (for example while their sub-devices are shown)
    this.stats = { high: 0, medium: 0, low: 0, groups: 0, instancedGroups: 0, trianglesPerLevel: {} };
    this._frustum = new THREE.Frustum();
    this._pm = new THREE.Matrix4();
    this.build();
  }

  build() {
    const byKey = new Map();
    for (const e of this.model.equipment.values()) {
      const k = paramsKey(e.type, e.params);
      if (!byKey.has(k)) byKey.set(k, []);
      byKey.get(k).push(e);
    }
    for (const insts of byKey.values()) {
      const def = insts[0].def;
      const p = insts[0].params;
      const map = levelBuilds(def);
      const baked = {};
      const cache = {};
      for (const l of LEVELS) {
        const src = map[l];
        if (!cache[src]) {
          const b = new Builder(this.materials, src);
          def.build[src](b, p);
          cache[src] = bakeObject(b.root);
          disposeTree(b.root, cache[src]);
        }
        baked[l] = cache[src];
      }
      const dist = def.lodDistances ? def.lodDistances(p) : lodDistances(insts[0].size, this.lodBias);
      const useInstancing = this.mode === 'instanced' || (this.mode === 'auto' && insts.length >= this.instanceThreshold);
      const group = { def, params: p, insts, baked, dist, instanced: useInstancing };
      this.groups.push(group);
      if (useInstancing) {
        const ig = new InstancedGroup(this, insts, baked, dist);
        this.instanced.push(ig);
        group.ig = ig;
        this.object.add(ig.object);
      } else {
        const templates = {};
        for (const l of LEVELS) templates[l] = bakedToGroup(baked[l]);
        for (const e of insts) {
          const lod = new THREE.LOD();
          lod.name = e.id;
          lod.userData.equipmentId = e.id;
          const lv = {};
          for (const l of LEVELS) {
            lv[l] = templates[l].clone();
            for (const m of lv[l].children) {
              m.castShadow = m.castShadow && this.shadows && l !== 'low';
              m.userData.equipmentId = e.id;
            }
          }
          if (this.nameplates && def.nameplate) {
            const np = def.nameplate(p);
            const mat = this.materials.text([e.label || e.id], { w: 512, h: Math.round((512 * np.size[1]) / np.size[0]), bg: '#1d2329', fg: '#ffffff', center: true, border: false });
            for (const l of ['high', 'medium']) {
              const m = new THREE.Mesh(new THREE.PlaneGeometry(np.size[0], np.size[1]), mat);
              m.position.set(...np.position);
              m.rotation.y = np.rotationY || 0;
              m.userData.equipmentId = e.id;
              lv[l].add(m);
            }
          }
          lod.addLevel(lv.high, 0);
          lod.addLevel(lv.medium, dist.medium);
          lod.addLevel(lv.low, dist.low);
          lod.userData.dist = dist;
          lod.position.set(...e.at);
          lod.rotation.y = e.rot * DEG;
          this.object.add(lod);
          this.objects.set(e.id, lod);
        }
      }
      for (const l of LEVELS) this.stats.trianglesPerLevel[def.type + ':' + l] = baked[l].reduce((a, b) => a + b.triangles, 0);
    }
    this.stats.groups = this.groups.length;
    this.stats.instancedGroups = this.instanced.length;
    this.setLevel(this.lod);
  }

  /** Forces a level for everything ('high' | 'medium' | 'low') or 'auto'. */
  setLevel(level = 'auto') {
    this.lod = level;
    for (const lod of this.objects.values()) {
      const d = lod.userData.dist;
      const L = lod.levels;
      if (level === 'auto') { L[1].distance = d.medium; L[2].distance = d.low; }
      else if (level === 'high') { L[1].distance = 1e9; L[2].distance = 1e9; }
      else if (level === 'medium') { L[1].distance = 0; L[2].distance = 1e9; }
      else { L[1].distance = 0; L[2].distance = 0; }
      for (const lv of L) lv.hysteresis = 0.05;
    }
  }

  /** Hides or shows one piece of equipment (works in both drawing modes). */
  setHidden(id, hidden = true) {
    if (hidden) this.hidden.add(id);
    else this.hidden.delete(id);
    const lod = this.objects.get(id);
    if (lod) lod.visible = !hidden;
  }

  /** Call once per frame (or when the camera moved). */
  update(camera) {
    camera.updateMatrixWorld();
    this._pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this._frustum.setFromProjectionMatrix(this._pm);
    const stats = { high: 0, medium: 0, low: 0 };
    for (const ig of this.instanced) ig.update(camera, this._frustum, this.lod, stats);
    for (const lod of this.objects.values()) {
      if (!lod.visible) continue;
      const k = lod.getCurrentLevel();
      stats[LEVELS[k]]++;
    }
    Object.assign(this.stats, stats);
  }

  /** Meshes to raycast for picking. */
  pickables() {
    const out = [];
    this.object.traverseVisible((o) => { if (o.isMesh) out.push(o); });
    return out;
  }

  /** Equipment id from a raycast hit. */
  idFromHit(hit) {
    const o = hit.object;
    if (o.isInstancedMesh && o.userData.ids) return o.userData.ids[hit.instanceId] || null;
    let p = o;
    while (p) {
      if (p.userData && p.userData.equipmentId) return p.userData.equipmentId;
      p = p.parent;
    }
    return null;
  }

  dispose() {
    for (const g of this.groups) for (const l of LEVELS) for (const p of g.baked[l]) p.geometry.dispose();
    this.object.removeFromParent();
  }
}

function disposeTree(root, keep) {
  const kept = new Set(keep.map((k) => k.geometry));
  root.traverse((o) => { if (o.geometry && !kept.has(o.geometry)) o.geometry.dispose(); });
}
