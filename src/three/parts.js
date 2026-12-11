/**
 * Sub-device views: look inside one piece of equipment.
 *
 * Every equipment type can list its sub-devices ("parts", see registry.js).
 * PartsView draws them for chosen equipment in one of three modes:
 *  - "whole":    the normal model (nothing extra is drawn),
 *  - "inside":   the outer shell becomes a see-through ghost and the
 *                sub-devices are drawn solid in their real places,
 *  - "exploded": like "inside", but the sub-devices move apart (animated)
 *                so each one can be seen on its own.
 * One sub-device can be highlighted (the others are dimmed) and the set can be
 * limited with "only". Station uses this class; you rarely need it directly.
 */
import * as THREE from 'three';
import { getEquipmentType, paramsKey, resolveParams, resolveParts, parsePartRef } from '../core/registry.js';
import { Builder } from './Builder.js';
import { bakeObject, bakedToGroup } from './bake.js';
import { MaterialLibrary } from './materials.js';

const DEG = Math.PI / 180;
export const PART_MODES = Object.freeze(['whole', 'inside', 'exploded']);

/**
 * Builds the 3D model of one sub-device copy, in its own frame
 * (bottom centre at the origin, front towards +z).
 * @param {string} type     equipment type, e.g. 'pcs'
 * @param {string} partId   part id, e.g. 'igbt'
 * @param {object} [params] equipment parameters (defaults are filled in)
 * @param {object} [o] { materials, level: 'high'|'medium'|'low', index: copy number from 0 }
 * @returns {THREE.Group|null}
 */
export function buildPartModel(type, partId, params = {}, o = {}) {
  const def = getEquipmentType(type);
  if (!def) return null;
  const p = resolveParams(def, params);
  const part = resolveParts(def, p).find((x) => x.id === partId);
  if (!part || !part.build) return null;
  const b = new Builder(o.materials || new MaterialLibrary(), o.level || 'high');
  part.build(b, p, o.index || 0);
  b.root.name = `${type}:${partId}`;
  return b.root;
}

/** "P1:igbt", "P1:rack#3" */
export function partRef(id, partId, index = null) {
  return `${id}:${partId}${index != null ? '#' + (index + 1) : ''}`;
}

function rotY(v, deg) {
  const a = deg * DEG;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
}

const ease = (t) => t * t * (3 - 2 * t);

export class PartsView {
  /** @param {import('./Station.js').Station} station */
  constructor(station) {
    this.station = station;
    this.object = new THREE.Group();
    this.object.name = 'parts';
    this.views = new Map();
    this._cache = new Map();
    this._shellCache = new Map();
    this.ghostMaterial = new THREE.MeshStandardMaterial({ color: 0xc6d7e6, transparent: true, opacity: 0.1, depthWrite: false, roughness: 0.7, metalness: 0 });
    this.edgeMaterial = new THREE.LineBasicMaterial({ color: 0x9ccfff, transparent: true, opacity: 0.28, depthWrite: false });
    this.dimMaterial = new THREE.MeshStandardMaterial({ color: 0x5f7180, transparent: true, opacity: 0.5, depthWrite: false, roughness: 0.8 });
    // for parts that surround the highlighted one (an HV winding around the LV winding)
    this.faintMaterial = new THREE.MeshStandardMaterial({ color: 0xc6d7e6, transparent: true, opacity: 0.07, depthWrite: false, roughness: 0.8 });
    this._box = new THREE.Box3();
  }

  /** Mode of one piece of equipment: 'whole' | 'inside' | 'exploded'. */
  modeOf(id) {
    return this.views.get(id)?.mode || 'whole';
  }

  /** Ids of equipment that currently show their sub-devices. */
  get shown() {
    return [...this.views.keys()];
  }

  /**
   * Shows the sub-devices of one piece of equipment.
   * @param {string} id
   * @param {'whole'|'inside'|'exploded'} mode
   * @param {object} [o] { only: part ids to draw, highlight: 'igbt' | 'rack#3' | null, explode: distance factor (default 1), animate: true }
   * @returns {boolean} false when the equipment has no sub-devices
   */
  show(id, mode = 'inside', o = {}) {
    const e = this.station.model.get(id);
    if (!e) return false;
    if (mode === 'whole' || !PART_MODES.includes(mode)) { this.hide(id); return true; }
    const parts = e.parts;
    if (!parts.length) return false;
    const only = o.only && o.only.length ? new Set(o.only) : null;
    let v = this.views.get(id);
    const key = only ? [...only].sort().join(',') : '*';
    if (v && v.key !== key) { this._remove(v); v = null; }
    if (!v) v = this._create(e, parts, only, key);
    v.mode = mode;
    v.amount = o.explode ?? 1;
    v.target = mode === 'exploded' ? 1 : 0;
    if (o.animate === false) v.factor = v.target;
    v.shellGhost.visible = true;
    this.setHighlight(id, o.highlight ?? null);
    this.station.equipment.setHidden(id, true);
    this._place(v);
    return true;
  }

  /** Back to the normal model. */
  hide(id) {
    const v = this.views.get(id);
    if (!v) return;
    this._remove(v);
    if (!this.station._occluded?.has(id)) this.station.equipment.setHidden(id, false);
  }

  hideAll() {
    for (const id of [...this.views.keys()]) this.hide(id);
  }

  /** Highlights one sub-device ('igbt', or 'rack#3' for one copy); the others are dimmed. null clears. */
  setHighlight(id, sel) {
    const v = this.views.get(id);
    if (!v) return;
    let h = null;
    if (sel) {
      const r = typeof sel === 'string' ? parsePartRef(sel.includes(':') ? sel : `${id}:${sel}`) : sel;
      if (r && v.items.some((it) => it.part.id === r.part)) h = { part: r.part, index: r.index ?? null };
    }
    v.highlight = h;
    for (const it of v.items) it.on = !h || (it.part.id === h.part && (h.index == null || h.index === it.i));
    // local boxes at the end of the animation: parts that cover the highlighted one become faint
    const local = (it) => it.box.clone().applyMatrix4(new THREE.Matrix4().compose(this._offset(v, it, v.target), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), it.copy.rot * DEG), new THREE.Vector3(1, 1, 1)));
    const hot = h ? v.items.filter((it) => it.on).map(local) : [];
    const vol = (b) => { const z = b.getSize(new THREE.Vector3()); return Math.max(1e-6, z.x * z.y * z.z); };
    for (const it of v.items) {
      let mat = null;
      if (!it.on) {
        const b = local(it);
        mat = hot.some((hb) => { const x = b.clone().intersect(hb); return !x.isEmpty() && vol(x) > 0.25 * vol(hb); }) ? this.faintMaterial : this.dimMaterial;
      }
      for (const m of it.meshes) m.material = mat || m.userData.mat;
    }
    for (const pl of v.partLabels) {
      pl.label.hidden = !!h && pl.part.id !== h.part;
      pl.at = h && pl.part.id === h.part && h.index != null ? pl.items.find((it) => it.i === h.index) || pl.mid : pl.mid;
    }
    this._setMarks(v);
    v.box.visible = !!h;
    this._place(v);
  }

  /**
   * Callouts: when one sub-device is highlighted, its named pieces (the
   * points its build function marked with ctx.mark) get small labels.
   */
  _setMarks(v) {
    const L = this.station.labels;
    if (!L) return;
    for (const m of v.markLabels) L.remove(m.label.id);
    v.markLabels = [];
    if (!v.highlight || this.marksOff) return;
    const pl = v.partLabels.find((x) => x.part.id === v.highlight.part);
    const it = pl?.at;
    if (!it || !it.marks?.length) return;
    it.marks.forEach((m, k) => {
      const id = `${partRef(v.id, it.part.id, it.part.copies.length > 1 ? it.i : null)}@${k}`;
      const label = L.add({ id, position: [0, 0, 0], title: m.text, text: () => '', className: 'pgl-label pgl-mark-label', mark: true });
      v.markLabels.push({ it, at: new THREE.Vector3(...m.at), label });
    });
  }

  /** Named pieces (callouts) of one sub-device copy: [{ text, at }] in the copy's own frame. */
  marksOf(id, partId, index = 0) {
    const e = this.station.model.get(id);
    const part = e?.part(partId);
    if (!part || !part.build) return [];
    const level = part.copies.length > 8 ? 'medium' : 'high';
    return this._baked(e, part, Math.min(index || 0, part.copies.length - 1), level).marks || [];
  }

  /** Turns the callouts of highlighted sub-devices on or off (default on). */
  setMarksVisible(on) {
    this.marksOff = !on;
    for (const v of this.views.values()) this._setMarks(v), this._place(v);
  }

  _baked(e, part, i, level) {
    const perCopy = part.build.length >= 3;
    const k = paramsKey(e.type, e.params) + '#' + part.id + (perCopy ? '#' + i : '') + '@' + level;
    let b = this._cache.get(k);
    if (!b) {
      const bl = new Builder(this.station.materials, level);
      part.build(bl, e.params, i);
      const baked = bakeObject(bl.root);
      bl.root.traverse((o) => { if (o.geometry && !baked.some((x) => x.geometry === o.geometry)) o.geometry.dispose(); });
      const box = new THREE.Box3();
      for (const x of baked) { x.geometry.computeBoundingBox(); box.union(x.geometry.boundingBox); }
      b = { baked, box, marks: bl.marks() };
      this._cache.set(k, b);
    }
    return b;
  }

  _shell(e) {
    const k = paramsKey(e.type, e.params);
    let s = this._shellCache.get(k);
    if (!s) {
      const g = this.station.equipment.groups.find((x) => x.insts.includes(e));
      const baked = g ? g.baked.medium : [];
      const edges = [];
      if (baked.length) {
        let tris = 0;
        for (const x of baked) tris += x.triangles;
        if (tris < 60000) for (const x of baked) edges.push(new THREE.EdgesGeometry(x.geometry, 35));
      }
      s = { baked, edges };
      this._shellCache.set(k, s);
    }
    return s;
  }

  _create(e, parts, only, key) {
    const group = new THREE.Group();
    group.name = 'parts:' + e.id;
    group.position.set(...e.at);
    group.rotation.y = e.rot * DEG;
    const shell = this._shell(e);
    const shellGhost = new THREE.Group();
    for (const x of shell.baked) {
      const m = new THREE.Mesh(x.geometry, this.ghostMaterial);
      m.renderOrder = 2;
      shellGhost.add(m);
    }
    for (const g of shell.edges) {
      const l = new THREE.LineSegments(g, this.edgeMaterial);
      l.renderOrder = 2;
      shellGhost.add(l);
    }
    group.add(shellGhost);
    const items = [];
    const c = e.center;
    const maxDim = Math.max(e.size[0], e.size[2]);
    for (const part of parts) {
      if (!part.build || (only && !only.has(part.id))) continue;
      const level = part.copies.length > 8 ? 'medium' : 'high';
      part.copies.forEach((copy, i) => {
        const b = this._baked(e, part, i, level);
        const obj = bakedToGroup(b.baked);
        obj.name = partRef(e.id, part.id, part.copies.length > 1 ? i : null);
        const meshes = [];
        for (const m of obj.children) {
          m.userData.partRef = obj.name;
          m.userData.mat = m.material;
          m.castShadow = m.castShadow && this.station.options.shadows;
          meshes.push(m);
        }
        obj.rotation.y = copy.rot * DEG;
        group.add(obj);
        let ex = copy.explode;
        if (!ex) {
          // default: spread the parts apart, away from the centre (gaps grow, order stays)
          const dx = copy.at[0] - c[0];
          const dz = copy.at[2] - c[2];
          const up = copy.at[1] + part.size[1] / 2 - c[1];
          const len = Math.hypot(dx, dz);
          ex = len > 0.1 * maxDim || up > 0 ? [dx * 0.8, Math.max(0, up) * 0.8, dz * 0.8] : [0, 0.3 * e.size[1] + 0.3, 0];
        }
        items.push({ part, i, copy, obj, meshes, box: b.box, marks: b.marks, base: new THREE.Vector3(...copy.at), ex: new THREE.Vector3(...ex), on: true, ref: obj.name });
      });
    }
    const box = new THREE.Box3Helper(new THREE.Box3(), 0xffd34d);
    box.visible = false;
    this.object.add(box);
    this.object.add(group);
    const v = { id: e.id, e, key, group, shellGhost, items, box, mode: 'inside', factor: 0, target: 0, amount: 1, highlight: null, labels: [], partLabels: [], markLabels: [] };
    this._addLabels(v);
    this.views.set(e.id, v);
    return v;
  }

  _addLabels(v) {
    const L = this.station.labels;
    if (!L) return;
    const byPart = new Map();
    for (const it of v.items) {
      if (!byPart.has(it.part.id)) byPart.set(it.part.id, []);
      byPart.get(it.part.id).push(it);
    }
    // one label per sub-device (on its middle copy), so the view stays readable
    for (const list of byPart.values()) {
      const part = list[0].part;
      const mid = list[Math.floor((list.length - 1) / 2)];
      const id = partRef(v.id, part.id);
      const label = L.add({ id, position: [0, 0, 0], title: list.length > 1 ? `${part.name} ×${list.length}` : part.name, text: () => '', className: 'pgl-label pgl-part-label', part: true });
      v.partLabels.push({ part, items: list, mid, at: mid, label });
      v.labels.push(id);
    }
  }

  _remove(v) {
    if (this.station.labels) for (const id of v.labels) this.station.labels.remove(id);
    if (this.station.labels) for (const m of v.markLabels) this.station.labels.remove(m.label.id);
    v.group.removeFromParent();
    v.box.removeFromParent();
    v.box.geometry.dispose();
    this.views.delete(v.id);
  }

  _offset(v, it, f) {
    return it.base.clone().addScaledVector(it.ex, ease(f) * v.amount);
  }

  _place(v) {
    const hb = new THREE.Box3();
    v.group.updateMatrixWorld(true);
    for (const it of v.items) {
      it.obj.position.copy(this._offset(v, it, v.factor));
      it.obj.updateMatrixWorld(true);
      if (v.highlight && it.on) hb.union(this._box.copy(it.box).applyMatrix4(it.obj.matrixWorld));
    }
    for (const pl of v.partLabels) {
      const wb = this._box.copy(pl.at.box).applyMatrix4(pl.at.obj.matrixWorld);
      pl.label.v.set((wb.min.x + wb.max.x) / 2, wb.max.y + 0.12, (wb.min.z + wb.max.z) / 2);
    }
    for (const m of v.markLabels) m.label.v.copy(m.at).applyMatrix4(m.it.obj.matrixWorld);
    if (v.highlight && !hb.isEmpty()) v.box.box.copy(hb.expandByScalar(0.04));
    v.shellGhost.visible = true;
  }

  /** Animates the exploded views. Call every frame. */
  update(dt) {
    for (const v of this.views.values()) {
      if (v.factor === v.target) continue;
      const step = Math.min(1, dt * 1.6);
      v.factor = v.target > v.factor ? Math.min(v.target, v.factor + step) : Math.max(v.target, v.factor - step);
      this._place(v);
    }
  }

  /** True while an exploded view is still moving. */
  get moving() {
    for (const v of this.views.values()) if (v.factor !== v.target) return true;
    return false;
  }

  /**
   * World box of the shown sub-devices (and the shell). With final = true the
   * box is for the end of the explode animation, useful to frame a camera.
   */
  boundsOf(id, final = true, only = null) {
    const v = this.views.get(id);
    if (!v) return null;
    const out = new THREE.Box3();
    v.group.updateMatrixWorld(true);
    const m = new THREE.Matrix4();
    for (const it of v.items) {
      if (only && !only(it)) continue;
      const pos = this._offset(v, it, final ? v.target : v.factor);
      m.compose(pos, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), it.copy.rot * DEG), new THREE.Vector3(1, 1, 1));
      m.premultiply(v.group.matrixWorld);
      out.union(this._box.copy(it.box).applyMatrix4(m));
    }
    return out.isEmpty() ? null : out;
  }

  /** World box of one sub-device (all copies, or one with index). */
  boundsOfPart(id, partId, index = null, final = true) {
    return this.boundsOf(id, final, (it) => it.part.id === partId && (index == null || it.i === index));
  }

  /** Front direction (world) of a part copy. */
  frontOf(id, partId, index = 0) {
    const e = this.station.model.get(id);
    const part = e?.part(partId);
    if (!part) return null;
    const c = part.copies[index || 0] || part.copies[0];
    const f = rotY(rotY([0, 0, 1], c.rot), e.rot);
    return new THREE.Vector3(...f);
  }

  pickables() {
    const out = [];
    for (const v of this.views.values()) for (const it of v.items) for (const m of it.meshes) out.push(m);
    return out;
  }

  dispose() {
    this.hideAll();
    for (const b of this._cache.values()) for (const x of b.baked) x.geometry.dispose();
    for (const s of this._shellCache.values()) for (const g of s.edges) g.dispose();
    this.ghostMaterial.dispose();
    this.edgeMaterial.dispose();
    this.dimMaterial.dispose();
    this.faintMaterial.dispose();
    this.object.removeFromParent();
  }
}
