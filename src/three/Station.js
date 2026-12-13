/**
 * Station: the main object of power-grid-library. It reads a layout, checks it,
 * runs the power-flow simulation and draws everything with three.js.
 *
 *   const station = new Station(layoutJson, { labels: overlayElement });
 *   scene.add(station.object);
 *   // every frame:
 *   station.update(dt, camera);
 *
 * Sub-devices: station.showParts('P1', 'inside' | 'exploded' | 'whole'),
 * station.select('P1:igbt'), station.describePart('P1:igbt').
 */
import * as THREE from 'three';
import { StationModel } from '../core/model.js';
import { Simulator } from '../sim/Simulator.js';
import { STATUS, fmt, fmtVoltage, fmtPower } from '../core/units.js';
import { MaterialLibrary } from './materials.js';
import { EquipmentRenderer } from './render.js';
import { CableRenderer } from './cables.js';
import { FlowRenderer } from './flow.js';
import { LabelLayer } from './labels.js';
import { buildSite } from './site.js';
import { PartsView } from './parts.js';

/** "Phase A" → "LV winding · Phase A"; "Breaker F1" stays (it already names the part). */
function copyTitle(part, copy) {
  const l = copy.label.toLowerCase();
  const named = part.name.toLowerCase().split(/[^a-z0-9]+/).some((w) => w.length >= 4 && l.includes(w.slice(0, 5)));
  return named ? copy.label : `${part.name} · ${copy.label}`;
}

const STATUS_COLOR = { ok: STATUS.ok, limit: STATUS.limit, fault: STATUS.fault, off: STATUS.off, standby: STATUS.idle };

export class Station extends EventTarget {
  /** Loads a layout file from a URL. */
  static async load(url, options) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Could not load ${url}: ${res.status}`);
    return new Station(await res.json(), options);
  }

  /**
   * @param {object|StationModel} layout  layout JSON (see README) or a StationModel
   * @param {object} [o]
   * @param {'auto'|'high'|'medium'|'low'} [o.lod='auto']      level of detail
   * @param {'auto'|'objects'|'instanced'} [o.mode='auto']     drawing mode
   * @param {number} [o.instanceThreshold=12]  group size from which instancing is used
   * @param {number} [o.lodBias=1]   >1 keeps detail further away, <1 is faster
   * @param {boolean} [o.shadows=true]
   * @param {boolean} [o.flow=true]  animated power flow
   * @param {number} [o.particleBudget=6000]
   * @param {HTMLElement} [o.labels] element over the canvas for HTML labels
   * @param {number} [o.maxLabels=40]
   * @param {boolean|'auto'} [o.showData='auto'] draw EMS data links
   * @param {boolean|object} [o.site=true] gravel yard / fence
   * @param {object} [o.control] initial control settings (strategy, mode, powerMW, speed …)
   * @param {MaterialLibrary} [o.materials] share materials between stations
   */
  constructor(layout, o = {}) {
    super();
    this.options = { lod: 'auto', mode: 'auto', instanceThreshold: 12, lodBias: 1, shadows: true, flow: true, particleBudget: 6000, maxLabels: 40, showData: 'auto', site: true, statusLamps: true, ...o };
    this.model = layout instanceof StationModel ? layout : new StationModel(layout);
    this.issues = this.model.validate();
    this.sim = new Simulator(this.model, { ...this.model.control, ...(o.control || {}) });
    this.materials = o.materials || new MaterialLibrary();
    this.object = new THREE.Group();
    this.object.name = 'station:' + this.model.name;
    this.selected = null;
    this.selectedConnection = null;
    this.selectedPart = null;
    this._acc = 0;

    this.equipment = new EquipmentRenderer(this.model, this.materials, this.options);
    this.object.add(this.equipment.object);
    this.cables = new CableRenderer(this.model, this.materials, { showData: this.options.showData, shadows: this.options.shadows });
    this.object.add(this.cables.object);
    this.flow = new FlowRenderer(this.model, { budget: this.options.particleBudget, showData: this.cables.showData });
    this.flow.enabled = this.options.flow;
    this.object.add(this.flow.object);
    if (this.options.site) {
      this.site = buildSite(this.model, this.materials, typeof this.options.site === 'object' ? this.options.site : {});
      this.object.add(this.site);
    }
    this.parts = new PartsView(this);
    this.object.add(this.parts.object);
    this._buildLamps();
    this.selBox = new THREE.Box3Helper(new THREE.Box3(), 0xffd34d);
    this.selBox.visible = false;
    this.object.add(this.selBox);
    if (this.options.labels) this._buildLabels(this.options.labels);
  }

  _buildLamps() {
    const list = [...this.model.equipment.values()].filter((e) => e.def.statusLamp);
    this._lampList = list;
    if (!list.length || !this.options.statusLamps) return;
    const m = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), list.length);
    m.frustumCulled = false;
    m.castShadow = false;
    m.name = 'status-lamps';
    this._lampPos = list.map((e) => new THREE.Vector3(...e.toWorld(e.def.statusLamp(e.params))));
    this.lamps = m;
    this._c = new THREE.Color();
    this._mm = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._sv = new THREE.Vector3();
    list.forEach((e, i) => m.setColorAt(i, this._c.setHex(STATUS.ok)));
    this.object.add(m);
  }

  _buildLabels(container) {
    this.labels = new LabelLayer(container, { max: this.options.maxLabels, onClick: (id) => this.select(String(id).replace(/@\d+$/, '')) });
    for (const e of this.model.equipment.values()) {
      const h = e.def.labelHeight ? e.def.labelHeight(e.params) : e.center[1] + e.size[1] / 2 + 0.25;
      const c = e.toWorld([e.center[0], h, e.center[2]]);
      this.labels.add({
        id: e.id,
        position: c,
        title: e.label || e.id,
        text: () => (e.def.summary ? e.def.summary(e.state, e.params, e, this) : ''),
      });
    }
  }

  /** Status of one piece of equipment: 'ok' | 'limit' | 'fault' | 'off' | 'standby'. */
  statusOf(e) {
    const s = e.state;
    if (!s) return 'ok';
    if (e.role === 'controller' || e.role === 'passive') return 'ok';
    if (!s.energized) return 'off';
    if (e.role === 'converter') return s.limited ? 'limit' : s.running ? 'ok' : 'standby';
    return s.status || 'ok';
  }

  /**
   * Advances the simulation and updates the drawing. Call it every frame.
   * @param {number} dt real seconds since the last frame
   * @param {THREE.Camera} camera
   */
  update(dt, camera) {
    this.sim.step(dt);
    this.equipment.update(camera);
    this.parts.update(dt);
    if (this.selectedPart && this.parts.moving) this._partBox();
    this.flow.update(dt, camera);
    this._acc += dt;
    const refresh = this._acc > 0.25;
    if (refresh) this._acc = 0;
    if (this.lamps) {
      const cp = camera.position;
      this._lampList.forEach((e, i) => {
        const p = this._lampPos[i];
        const r = Math.min(0.55, Math.max(0.045, cp.distanceTo(p) * 0.0017));
        this._mm.compose(p, this._q, this._sv.setScalar(r));
        this.lamps.setMatrixAt(i, this._mm);
        if (refresh) this.lamps.setColorAt(i, this._c.setHex(STATUS_COLOR[this.statusOf(e)] ?? STATUS.ok));
      });
      this.lamps.instanceMatrix.needsUpdate = true;
      if (refresh) this.lamps.instanceColor.needsUpdate = true;
    }
    if (this.labels) this.labels.update(camera, refresh);
    if (refresh) this.dispatchEvent(new CustomEvent('update', { detail: this.sim.summary }));
  }

  /**
   * Finds what is under the mouse.
   * @param {THREE.Raycaster} raycaster
   * @returns {{kind:'equipment', id:string}|{kind:'part', id:string, equipment:string, part:string, index:number|null}|{kind:'connection', id:string}|null}
   */
  pick(raycaster) {
    const targets = [...this.parts.pickables(), ...this.equipment.pickables(), ...Object.values(this.cables.meshes).filter((m) => m.visible)];
    const hits = raycaster.intersectObjects(targets, false);
    let around = null; // a see-through building: picked only when nothing inside it is hit
    for (const h of hits) {
      if (h.object.userData.partRef) {
        const r = this.model.resolvePart(h.object.userData.partRef);
        if (r) return { kind: 'part', id: r.ref, equipment: r.equipment.id, part: r.part.id, index: r.index };
        continue;
      }
      if (h.object.userData.cableKind) {
        const c = this.cables.nearest(h.point);
        if (c) return { kind: 'connection', id: c.id, connection: c };
        continue;
      }
      const id = this.equipment.idFromHit(h);
      if (id && this.model.get(id)?.def.enclosure) { around ||= id; continue; }
      if (id) return { kind: 'equipment', id };
    }
    return around ? { kind: 'equipment', id: around } : null;
  }

  /** Selects equipment by id, or a sub-device by reference ("P1:igbt"); null clears. Fires a "select" event. */
  select(id) {
    if (id && !this.model.get(id) && String(id).includes(':')) return this.selectPart(id);
    this.selected = id && this.model.get(id) ? id : null;
    this.selectedConnection = null;
    this.selectedPart = null;
    if (this.labels) this.labels.selected = this.selected;
    if (this.selected) {
      const b = this.model.get(id).bounds();
      this.selBox.box.set(new THREE.Vector3(...b.min), new THREE.Vector3(...b.max)).expandByScalar(0.08);
    }
    this.selBox.visible = !!this.selected;
    this.dispatchEvent(new CustomEvent('select', { detail: { kind: 'equipment', id: this.selected } }));
  }

  /** Selects a connection (cable) by id. */
  selectConnection(id) {
    const c = this.model.connections.find((x) => x.id === id) || null;
    this.selected = null;
    this.selectedPart = null;
    this.selectedConnection = c ? c.id : null;
    if (this.labels) this.labels.selected = null;
    if (c && c.route) {
      const box = new THREE.Box3();
      for (const p of c.route) box.expandByPoint(new THREE.Vector3(...p));
      this.selBox.box.copy(box.expandByScalar(0.25));
    }
    this.selBox.visible = !!c;
    this.dispatchEvent(new CustomEvent('select', { detail: { kind: 'connection', id: this.selectedConnection } }));
  }

  /**
   * Selects a sub-device ("P1:igbt", "BAT1:rack#3", or "pcs:igbt" = first PCS).
   * If the equipment shows its whole model, it switches to the inside view.
   */
  selectPart(ref) {
    const r = ref ? this.model.resolvePart(ref) : null;
    if (!r) return this.select(null);
    const id = r.equipment.id;
    if (this.parts.modeOf(id) === 'whole') this.showParts(id, 'inside');
    this.selected = null;
    this.selectedConnection = null;
    this.selectedPart = r.ref;
    if (this.labels) this.labels.selected = `${id}:${r.part.id}`;
    this._partBox();
    this.dispatchEvent(new CustomEvent('select', { detail: { kind: 'part', id: r.ref, equipment: id, part: r.part.id, index: r.index } }));
  }

  _partBox() {
    const r = this.model.resolvePart(this.selectedPart);
    const b = r && this.parts.boundsOfPart(r.equipment.id, r.part.id, r.index, false);
    if (b) this.selBox.box.copy(b).expandByScalar(0.05);
    this.selBox.visible = !!b;
  }

  /**
   * Shows the sub-devices of one piece of equipment.
   * @param {string} id equipment id
   * @param {'whole'|'inside'|'exploded'} [mode='inside']
   * @param {object} [o] { only: ['igbt', 'dc-link'], highlight: 'igbt', explode: 1, animate: true }
   * @returns {boolean} false if the equipment has no sub-devices
   */
  showParts(id, mode = 'inside', o = {}) {
    const ok = this.parts.show(id, mode, o);
    if (this.selectedPart && this.model.resolvePart(this.selectedPart)?.equipment.id === id) {
      if (mode === 'whole') this.select(null);
      else this._partBox();
    }
    return ok;
  }

  /** Back to the whole model (one id, or all equipment without an id). */
  hideParts(id) {
    if (id) this.showParts(id, 'whole');
    else {
      this.parts.hideAll();
      if (this.selectedPart) this.select(null);
    }
  }

  /** 'whole' | 'inside' | 'exploded' */
  partsMode(id) {
    return this.parts.modeOf(id);
  }

  /** Readable information about a sub-device, with live values. */
  describePart(ref) {
    const r = this.model.resolvePart(ref);
    if (!r) return null;
    const { equipment: e, part, index } = r;
    let live = [];
    if (part.live) {
      const idx = index ?? 0;
      try { live = part.live(e.state || { ports: {} }, e.params, e, this, idx) || []; } catch (err) { live = [['Live values', 'not available']]; }
    }
    let specs = [];
    if (part.specs) {
      try { specs = part.specs(e.params, index ?? 0) || []; } catch (err) { specs = []; }
    }
    const copy = part.copies[index ?? 0];
    const brk = copy?.breaker;
    return {
      ref: r.ref,
      id: part.id,
      equipment: e.id,
      equipmentTitle: e.label || e.id,
      type: e.type,
      title: index != null || part.copies.length === 1 ? copyTitle(part, copy) : part.name,
      name: part.name,
      group: part.group,
      description: part.description,
      count: part.copies.length,
      index,
      path: part.path,
      breaker: brk ? { port: brk, state: this.sim.isBreakerClosed(e.id, brk) ? 'closed' : 'open' } : null,
      status: this.statusOf(e),
      live,
      specs,
      marks: this.parts.marksOf(e.id, part.id, index ?? 0).map((m) => m.text),
      mode: this.parts.modeOf(e.id),
    };
  }

  /** Readable information about one piece of equipment, with live values. */
  describe(id) {
    const e = this.model.get(id);
    if (!e) return null;
    const def = e.def;
    const ports = [...e.ports.values()].map((p) => {
      const links = e.links.get(p.id) || [];
      const f = e.state?.ports?.[p.id];
      return {
        id: p.id,
        label: p.label,
        kind: p.kind,
        vclass: p.vclass,
        voltage: p.kind === 'data' ? 'data' : `${p.kind.toUpperCase()} ${fmtVoltage(p.voltage)}`,
        to: links.map((c) => (c.from.inst === e ? `${c.to.id}.${c.to.port}` : `${c.from.id}.${c.from.port}`)),
        flow: f && p.kind !== 'data' ? `${fmtPower(f.P)} · ${fmt(Math.abs(f.I), 0)} A` : '',
        breaker: e.breakers.has(p.id) ? (this.sim.isBreakerClosed(e.id, p.id) ? 'closed' : 'open') : null,
      };
    });
    return {
      id: e.id,
      title: e.label || e.id,
      type: e.type,
      typeName: def.name,
      category: def.category,
      role: e.role,
      description: def.description,
      status: this.statusOf(e),
      rated: def.rated ? def.rated(e.params) : [],
      live: def.live ? def.live(e.state, e.params, e, this) : [],
      ports,
      parts: e.parts.map((x) => ({ id: x.id, ref: `${e.id}:${x.id}`, name: x.name, group: x.group, count: x.copies.length, path: x.path })),
      partsMode: this.parts.modeOf(e.id),
      open: !!def.open,
      issues: this.issues.filter((i) => (i.ids || []).includes(e.id)),
    };
  }

  /** Readable information about a connection. */
  describeConnection(id) {
    const c = this.model.connections.find((x) => x.id === id);
    if (!c) return null;
    const f = c.flow || {};
    const rows = [
      ['From → to', `${c.from.id}.${c.from.port} → ${c.to.id}.${c.to.port}`],
      ['Type', c.type + (c.auto ? ' (added automatically)' : '')],
    ];
    if (c.kind !== 'data') {
      rows.push(
        ['Voltage', `${c.kind.toUpperCase()} ${fmtVoltage(c.voltage)}`],
        ['Conductor', c.conductor.text + (c.conductor.auto ? ' (auto-sized)' : '')],
        ['Length', fmt(c.length, 1) + ' m'],
        ['Power', fmtPower(Math.abs(f.P || 0)) + (f.P > 1e-4 ? ` (${c.from.id} → ${c.to.id})` : f.P < -1e-4 ? ` (${c.to.id} → ${c.from.id})` : '')],
        ['Current', fmt(Math.abs(f.I || 0), 1) + ' A of ' + fmt(c.conductor.ampacity, 0) + ' A (' + fmt((f.loading || 0) * 100, 0) + ' %)'],
        ['Losses', fmt(f.loss || 0, 2) + ' kW'],
      );
    }
    return { id: c.id, title: c.label || `Connection ${c.id}`, kind: c.kind, vclass: c.vclass, rows };
  }

  setControl(c) { this.sim.setControl(c); }
  setBreaker(id, port, closed) { this.sim.setBreaker(id, port, closed); }
  setLevel(level) { this.equipment.setLevel(level); }
  setFlowVisible(v) { this.flow.enabled = v; }
  setLabelsVisible(v) { if (this.labels) this.labels.visible = v; }
  setDataVisible(v) { this.cables.setDataVisible(v); this.flow.showData = v; }

  /** Bounds of the whole station as a THREE.Box3. */
  bounds() {
    const b = this.model.bounds();
    return new THREE.Box3(new THREE.Vector3(...b.min), new THREE.Vector3(...b.max));
  }

  /** A camera position and target that show one piece of equipment. */
  viewOf(id) {
    const e = this.model.get(id);
    if (!e) return null;
    const c = new THREE.Vector3(...e.toWorld(e.center));
    const r = Math.max(2.5, Math.hypot(...e.size) * 0.9);
    const a = (e.rot * Math.PI) / 180;
    const v = e.def.view || [0.9, 0.55, 0.6];
    const dir = new THREE.Vector3(v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)).normalize();
    return { target: c, position: c.clone().add(dir.multiplyScalar(r * 1.6)) };
  }

  /** A camera position and target that show one sub-device (from its front, a little above). */
  viewOfPart(ref) {
    const r = this.model.resolvePart(ref);
    if (!r) return null;
    const id = r.equipment.id;
    if (this.parts.modeOf(id) === 'whole') return this.viewOf(id);
    const b = this.parts.boundsOfPart(id, r.part.id, r.index, true);
    if (!b) return this.viewOf(id);
    const target = b.getCenter(new THREE.Vector3());
    const size = b.getSize(new THREE.Vector3());
    let dir;
    if (r.part.view) {
      const a = (r.equipment.rot * Math.PI) / 180;
      const w = r.part.view;
      dir = new THREE.Vector3(w[0] * Math.cos(a) + w[2] * Math.sin(a), w[1], -w[0] * Math.sin(a) + w[2] * Math.cos(a)).normalize();
    } else {
      const front = this.parts.frontOf(id, r.part.id, r.index ?? 0) || new THREE.Vector3(1, 0, 0);
      const side = new THREE.Vector3(-front.z, 0, front.x);
      dir = front.clone().multiplyScalar(0.8).add(new THREE.Vector3(0, 0.75, 0)).addScaledVector(side, 0.4).normalize();
    }
    const rr = Math.max(1.2, size.length() * 0.9);
    return { target, position: target.clone().addScaledVector(dir, rr * 1.7) };
  }

  /**
   * Equipment that stands between a camera position and a target (for
   * close-ups of sub-devices: hide it with setOccluded).
   * @param {{position:THREE.Vector3, target:THREE.Vector3}} view
   * @param {string} [keep] equipment id that is never returned
   * @param {THREE.Box3} [box] the region that must stay visible (default: the target point)
   */
  occluders(view, keep, box) {
    const cam = new THREE.Vector3().copy(view.position);
    const pts = [new THREE.Vector3().copy(view.target)];
    if (box) {
      // a grid of points through the region, at two heights, and its top
      const c = box.getCenter(new THREE.Vector3());
      const sz = box.getSize(new THREE.Vector3());
      pts.push(new THREE.Vector3(c.x, box.max.y, c.z));
      for (const y of [box.min.y + 0.25 * sz.y, c.y]) for (const fx of [-0.4, 0, 0.4]) for (const fz of [-0.4, 0, 0.4]) pts.push(new THREE.Vector3(c.x + fx * sz.x, y, c.z + fz * sz.z));
    }
    const ray = new THREE.Ray();
    const hit = new THREE.Vector3();
    const bb = new THREE.Box3();
    const out = [];
    for (const e of this.model.equipment.values()) {
      if (e.id === keep) continue;
      const b = e.bounds();
      bb.set(new THREE.Vector3(...b.min), new THREE.Vector3(...b.max));
      if (bb.containsPoint(cam)) { out.push(e.id); continue; }
      for (const p of pts) {
        ray.set(cam, p.clone().sub(cam).normalize());
        if (ray.intersectBox(bb, hit) && hit.distanceTo(cam) < p.distanceTo(cam) - 0.3) { out.push(e.id); break; }
      }
    }
    return out;
  }

  /** Hides these pieces of equipment (and their labels); an empty list shows all again. */
  setOccluded(ids = []) {
    const want = new Set(ids);
    for (const id of this._occluded || []) {
      if (want.has(id)) continue;
      if (!this.parts.views.has(id)) this.equipment.setHidden(id, false);
      const it = this.labels?.items.find((x) => x.id === id);
      if (it) it.hidden = false;
    }
    for (const id of want) {
      if (!this.model.get(id)) continue;
      this.equipment.setHidden(id, true);
      const it = this.labels?.items.find((x) => x.id === id);
      if (it) it.hidden = true;
    }
    this._occluded = want;
  }

  /** Counts for a performance panel. */
  stats() {
    return {
      equipment: this.model.equipment.size,
      connections: this.model.connections.filter((c) => c.valid).length,
      particles: this.flow.count,
      levels: { high: this.equipment.stats.high, medium: this.equipment.stats.medium, low: this.equipment.stats.low },
      groups: this.equipment.stats.groups,
      instancedGroups: this.equipment.stats.instancedGroups,
    };
  }

  dispose() {
    this.equipment.dispose();
    this.cables.dispose();
    this.flow.dispose();
    this.parts.dispose();
    this.labels?.dispose();
    this.lamps?.geometry.dispose();
    this.object.removeFromParent();
  }
}
