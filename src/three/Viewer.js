/**
 * Viewer: a ready-made three.js scene for stations (renderer, lights, ground,
 * orbit camera, picking, theme). You can also use Station in your own scene.
 *
 *   const viewer = new Viewer(document.getElementById('stage'));
 *   const station = new Station(layout, { labels: viewer.overlay });
 *   viewer.add(station);
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MaterialLibrary } from './materials.js';
import { injectStyles } from './styles.js';

export class Viewer extends EventTarget {
  /**
   * @param {HTMLElement} container  the viewer fills this element
   * @param {object} [o] { theme: 'auto'|'dark'|'light', shadows: true, pixelRatio, antialias, ground: true }
   */
  constructor(container, o = {}) {
    super();
    this.container = container;
    this.options = { theme: 'auto', shadows: true, antialias: true, ground: true, styles: true, ...o };
    if (this.options.styles) injectStyles();
    if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
    const r = new THREE.WebGLRenderer({ antialias: this.options.antialias, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, o.pixelRatio || 2));
    r.shadowMap.enabled = this.options.shadows;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.12;
    r.domElement.style.display = 'block';
    r.domElement.style.width = '100%';
    r.domElement.style.height = '100%';
    r.domElement.style.touchAction = 'none';
    container.prepend(r.domElement);
    this.renderer = r;
    this.overlay = document.createElement('div');
    Object.assign(this.overlay.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
    container.appendChild(this.overlay);
    this.tooltip = document.createElement('div');
    this.tooltip.className = 'pgl-tip';
    Object.assign(this.tooltip.style, { position: 'absolute', display: 'none', pointerEvents: 'none' });
    container.appendChild(this.tooltip);

    this.scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.8;
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 2000);
    this.camera.position.set(30, 25, 40);
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = 1.5;
    this.controls.minDistance = 2;
    this.controls.maxDistance = 600;
    this.scene.add(new THREE.HemisphereLight(0xdfefff, 0x3a3328, 0.45));
    const fill = new THREE.DirectionalLight(0xbcd4ff, 0.55);
    fill.position.set(-8, 5, -6);
    this.scene.add(fill);
    this.sun = new THREE.DirectionalLight(0xfff4e6, 2.3);
    this.sun.castShadow = this.options.shadows;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.radius = 3;
    this.sun.shadow.normalBias = 0.02;
    this.sun.shadow.bias = -0.0005;
    this.scene.add(this.sun, this.sun.target);
    this.materials = new MaterialLibrary();
    if (this.options.ground) {
      const t = this.materials.tex('ground').clone();
      t.needsUpdate = true;
      t.repeat.set(200, 200);
      this.ground = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.MeshStandardMaterial({ map: t, roughness: 1, metalness: 0 }));
      this.ground.rotation.x = -Math.PI / 2;
      this.ground.receiveShadow = true;
      this.scene.add(this.ground);
    }
    this.stations = [];
    this._cbs = [];
    this._tween = null;
    this._last = performance.now();
    this._raf = 0;
    this._fps = { n: 0, t: 0, value: 0 };
    this.applyTheme();
    this._mq = matchMedia('(prefers-color-scheme: dark)');
    this._onTheme = () => this.applyTheme();
    this._mq.addEventListener('change', this._onTheme);
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(container);
    this.resize();
    this._bindPicking();
    this.start();
  }

  get isDark() {
    const t = this.options.theme === 'auto' ? document.documentElement.dataset.theme : this.options.theme;
    if (t === 'dark') return true;
    if (t === 'light') return false;
    return matchMedia('(prefers-color-scheme: dark)').matches;
  }

  /** Sets 'auto' | 'dark' | 'light'. */
  setTheme(t) {
    this.options.theme = t;
    this.applyTheme();
  }

  applyTheme() {
    const c = new THREE.Color(this.isDark ? 0x10171b : 0xdfe8ec);
    this.scene.background = c;
    const f = this._fog || [60, 400];
    this.scene.fog = new THREE.Fog(c, f[0], f[1]);
  }

  resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Adds a station, fits lights, fog and camera to it. */
  add(station, { fit = true } = {}) {
    this.stations.push(station);
    this.scene.add(station.object);
    const box = station.bounds();
    if (station.site?.userData.bounds) {
      const s = station.site.userData.bounds;
      box.expandByPoint(new THREE.Vector3(s.x0, 0, s.z0)).expandByPoint(new THREE.Vector3(s.x1, 0, s.z1));
    }
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const R = Math.max(8, Math.hypot(size.x, size.z) / 2);
    const sh = R + 4;
    Object.assign(this.sun.shadow.camera, { left: -sh, right: sh, top: sh, bottom: -sh, near: 1, far: sh * 5 });
    this.sun.shadow.mapSize.set(R > 150 ? 2048 : 4096, R > 150 ? 2048 : 4096);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.position.set(c.x + sh * 0.75, sh * 1.6, c.z + sh * 0.6);
    this.sun.target.position.copy(c);
    this._fog = [R * 5 + 60, R * 14 + 300];
    this.camera.far = Math.max(2000, R * 12);
    this.camera.updateProjectionMatrix();
    this.controls.maxDistance = Math.max(60, R * 5);
    this.applyTheme();
    if (fit) this.fit(box, false);
    return station;
  }

  remove(station) {
    this.stations = this.stations.filter((s) => s !== station);
    station.object.removeFromParent();
  }

  /** Moves the camera to show a box. */
  fit(box, animate = true) {
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const R = Math.max(4, size.length() / 2);
    const fov = (this.camera.fov * Math.PI) / 180;
    const aspect = Math.max(0.6, Math.min(1.6, this.camera.aspect));
    const dist = (R / Math.tan(fov / 2)) * (0.7 / Math.min(1, aspect));
    const dir = new THREE.Vector3(0.55, 0.62, 0.95).normalize();
    this.flyTo({ position: c.clone().add(dir.multiplyScalar(dist)), target: c }, animate ? 0.9 : 0);
  }

  /** Animated camera move to { position, target } (Vector3 or arrays). */
  flyTo(view, seconds = 0.9) {
    const p = Array.isArray(view.position) ? new THREE.Vector3(...view.position) : view.position.clone();
    const t = Array.isArray(view.target) ? new THREE.Vector3(...view.target) : view.target.clone();
    if (!seconds) {
      this.camera.position.copy(p);
      this.controls.target.copy(t);
      this.controls.update();
      return;
    }
    this._tween = { k: 0, d: seconds, p0: this.camera.position.clone(), t0: this.controls.target.clone(), p1: p, t1: t };
  }

  /** Registers a function called every frame with (dt, viewer). */
  onFrame(cb) {
    this._cbs.push(cb);
    return () => { this._cbs = this._cbs.filter((x) => x !== cb); };
  }

  start() {
    if (this._raf) return;
    const loop = (now) => {
      this._raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - this._last) / 1000);
      this._last = now;
      this.frame(dt);
    };
    this._raf = requestAnimationFrame(loop);
  }

  stop() {
    cancelAnimationFrame(this._raf);
    this._raf = 0;
  }

  /** Renders one frame (called by the loop). */
  frame(dt) {
    if (this._tween) {
      const tw = this._tween;
      tw.k = Math.min(1, tw.k + dt / tw.d);
      const k = tw.k < 0.5 ? 2 * tw.k * tw.k : 1 - Math.pow(-2 * tw.k + 2, 2) / 2;
      this.camera.position.lerpVectors(tw.p0, tw.p1, k);
      this.controls.target.lerpVectors(tw.t0, tw.t1, k);
      if (tw.k >= 1) this._tween = null;
    }
    this.controls.update();
    for (const s of this.stations) s.update(dt, this.camera);
    for (const cb of this._cbs) cb(dt, this);
    this.renderer.render(this.scene, this.camera);
    const f = this._fps;
    f.n++;
    f.t += dt;
    if (f.t >= 0.5) { f.value = f.n / f.t; f.n = 0; f.t = 0; }
  }

  /** Frames per second and renderer counters. */
  info() {
    const i = this.renderer.info;
    return { fps: this._fps.value, drawCalls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures };
  }

  _bindPicking() {
    const el = this.renderer.domElement;
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let down = null;
    const hit = (ev) => {
      const r = el.getBoundingClientRect();
      ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, this.camera);
      for (const s of this.stations) {
        const h = s.pick(ray);
        if (h) return { station: s, ...h };
      }
      return null;
    };
    el.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    el.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) { down = null; return; }
      down = null;
      const h = hit(e);
      for (const s of this.stations) if (!h || h.station !== s) s.select(null);
      if (h) {
        if (h.kind === 'equipment' || h.kind === 'part') h.station.select(h.id);
        else h.station.selectConnection(h.id);
      }
      this.dispatchEvent(new CustomEvent('pick', { detail: h }));
    });
    let last = 0;
    el.addEventListener('pointermove', (e) => {
      if (e.buttons) return;
      const now = performance.now();
      if (now - last < 50) return;
      last = now;
      const h = hit(e);
      el.style.cursor = h ? 'pointer' : 'grab';
      for (const s of this.stations) if (s.labels) s.labels.hovered = h && h.station === s && (h.kind === 'equipment' || h.kind === 'part') ? h.id : null;
      if (h) {
        const r = this.container.getBoundingClientRect();
        let name;
        if (h.kind === 'equipment') name = `${h.id} · ${h.station.model.get(h.id).def.name}`;
        else if (h.kind === 'part') {
          name = `${h.equipment} · ${h.station.describePart(h.id)?.title || h.part}`;
        } else name = `${h.id} · ${h.connection.name}`;
        this.tooltip.textContent = name;
        this.tooltip.style.display = 'block';
        this.tooltip.style.left = e.clientX - r.left + 14 + 'px';
        this.tooltip.style.top = e.clientY - r.top + 14 + 'px';
      } else this.tooltip.style.display = 'none';
    });
    el.addEventListener('pointerleave', () => { this.tooltip.style.display = 'none'; });
  }

  dispose() {
    this.stop();
    this._ro.disconnect();
    this._mq.removeEventListener('change', this._onTheme);
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.overlay.remove();
    this.tooltip.remove();
  }
}
