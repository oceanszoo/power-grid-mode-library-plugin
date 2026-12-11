/**
 * Station: the main object of power-grid-library. It reads a layout, checks it,
 * runs the power-flow simulation and draws everything with three.js.
 *
 *   const station = new Station(layoutJson, { labels: overlayElement });
 *   scene.add(station.object);
 *   // every frame:
 *   station.update(dt, camera);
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
    this.labels = new LabelLayer(container, { max: this.options.maxLabels, onClick: (id) => this.select(id) });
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
   * @returns {{kind:'equipment', id:string}|{kind:'connection', id:string}|null}
   */
  pick(raycaster) {
    const targets = [...this.equipment.pickables(), ...Object.values(this.cables.meshes).filter((m) => m.visible)];
    const hits = raycaster.intersectObjects(targets, false);
    for (const h of hits) {
      if (h.object.userData.cableKind) {
        const c = this.cables.nearest(h.point);
        if (c) return { kind: 'connection', id: c.id, connection: c };
        continue;
      }
      const id = this.equipment.idFromHit(h);
      if (id) return { kind: 'equipment', id };
    }
    return null;
  }

  /** Selects equipment by id (null clears). Fires a "select" event. */
  select(id) {
    this.selected = id && this.model.get(id) ? id : null;
    this.selectedConnection = null;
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
    this.labels?.dispose();
    this.lamps?.geometry.dispose();
    this.object.removeFromParent();
  }
}
