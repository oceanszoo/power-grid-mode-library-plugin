/**
 * Shared materials and procedural textures. One MaterialLibrary is shared by
 * all equipment of a station, so equal parts share one material and can be
 * merged and instanced. Textures are drawn on canvases: no image files needed.
 */
import * as THREE from 'three';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function noiseTex(n, rgb, amp) {
  const c = canvas(n, n);
  const g = c.getContext('2d');
  const d = g.createImageData(n, n);
  let seed = 12345;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n * n; i++) {
    const v = (rnd() - 0.5) * amp + (rnd() < 0.02 ? -amp : 0);
    d.data[i * 4] = rgb[0] + v;
    d.data[i * 4 + 1] = rgb[1] + v;
    d.data[i * 4 + 2] = rgb[2] + v;
    d.data[i * 4 + 3] = 255;
  }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function heightCanvas(w, h, fn) {
  const c = canvas(w, h);
  const g = c.getContext('2d');
  g.fillStyle = '#808080';
  g.fillRect(0, 0, w, h);
  fn(g, w, h);
  return c;
}

function normalFrom(hc, str = 2) {
  const w = hc.width;
  const h = hc.height;
  const src = hc.getContext('2d').getImageData(0, 0, w, h).data;
  const c = canvas(w, h);
  const g = c.getContext('2d');
  const d = g.createImageData(w, h);
  const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * str;
      const dy = (H(x, y + 1) - H(x, y - 1)) * str;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      d.data[i] = (-dx / l * 0.5 + 0.5) * 255;
      d.data[i + 1] = (dy / l * 0.5 + 0.5) * 255;
      d.data[i + 2] = (1 / l * 0.5 + 0.5) * 255;
      d.data[i + 3] = 255;
    }
  }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

let seed2 = 99;
const rnd2 = () => ((seed2 = (seed2 * 16807) % 2147483647) / 2147483647);

const NORMALS = {
  // corrugated steel wall (4 waves per texture width)
  corr: () => normalFrom(heightCanvas(128, 8, (g, w) => {
    for (let x = 0; x < w; x++) {
      const v = Math.round(128 + 100 * Math.sin((x / w) * Math.PI * 2 * 4));
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x, 0, 1, 8);
    }
  }), 3),
  // ventilation louvers (8 blades per texture height)
  louver: () => normalFrom(heightCanvas(8, 128, (g, w, h) => {
    for (let y = 0; y < h; y++) {
      const t = (y % 16) / 16;
      const v = Math.round(t < 0.7 ? 60 + (190 * t) / 0.7 : 250 - (190 * (t - 0.7)) / 0.3);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(0, y, w, 1);
    }
  }), 4),
  // brushed metal
  brush: () => normalFrom(heightCanvas(256, 256, (g, w, h) => {
    for (let i = 0; i < 1400; i++) {
      const v = 110 + rnd2() * 40;
      g.fillStyle = `rgba(${v},${v},${v},.35)`;
      g.fillRect(rnd2() * w, rnd2() * h, 40 + rnd2() * 120, 1);
    }
  }), 1.2),
  // painted steel
  paint: () => normalFrom(heightCanvas(128, 128, (g, w, h) => {
    for (let i = 0; i < 3000; i++) {
      const v = 118 + rnd2() * 20;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(rnd2() * w, rnd2() * h, 2, 2);
    }
  }), 0.6),
};

/**
 * Material recipes by name. Builders ask for a material by name so equal
 * looks share one material.
 */
const RECIPES = {
  concrete: (L) => ({ map: L.tex('concrete'), roughness: 0.92, metalness: 0 }),
  gravel: (L) => ({ map: L.tex('gravel'), roughness: 1, metalness: 0 }),
  ground: (L) => ({ map: L.tex('ground'), roughness: 1, metalness: 0 }),
  containerWall: (L) => ({ color: 0xeceeec, roughness: 0.42, metalness: 0.35, normalMap: L.normal('corr') }),
  containerEnd: (L) => ({ color: 0xe6e9e6, roughness: 0.42, metalness: 0.35, normalMap: L.normal('corr') }),
  frame: (L) => ({ color: 0xdfe2df, roughness: 0.4, metalness: 0.45, normalMap: L.normal('paint') }),
  cabinet: (L) => ({ color: 0xd3d7d5, roughness: 0.42, metalness: 0.35, normalMap: L.normal('paint') }),
  cabinetDoor: (L) => ({ color: 0xdcdfdd, roughness: 0.4, metalness: 0.35, normalMap: L.normal('paint') }),
  vent: (L) => ({ color: 0xc4c9c7, roughness: 0.45, metalness: 0.4, normalMap: L.normal('louver') }),
  tank: (L) => ({ color: 0x7d8b86, roughness: 0.5, metalness: 0.4, normalMap: L.normal('paint') }),
  dark: (L) => ({ color: 0x262b30, roughness: 0.5, metalness: 0.45, normalMap: L.normal('paint') }),
  darkSteel: () => ({ color: 0x30363c, roughness: 0.45, metalness: 0.55 }),
  copper: (L) => ({ color: 0xd08850, roughness: 0.28, metalness: 0.9, normalMap: L.normal('brush') }),
  steel: (L) => ({ color: 0xa7b0b5, roughness: 0.3, metalness: 0.85, normalMap: L.normal('brush') }),
  rod: () => ({ color: 0x9aa3a8, roughness: 0.3, metalness: 0.85 }),
  galvanized: (L) => ({ color: 0x8c969b, roughness: 0.4, metalness: 0.75, normalMap: L.normal('brush') }),
  porcelainBrown: () => ({ color: 0x7a3b1f, roughness: 0.22, metalness: 0.05 }),
  porcelainWhite: () => ({ color: 0xe8e6df, roughness: 0.3, metalness: 0.05 }),
  polymer: () => ({ color: 0x8a3524, roughness: 0.4, metalness: 0.05 }),
  insulatorGrey: () => ({ color: 0xd9dcd6, roughness: 0.3, metalness: 0.05 }),
  handle: () => ({ color: 0x22262a, roughness: 0.35, metalness: 0.6 }),
  red: () => ({ color: 0xd8261c, roughness: 0.4, metalness: 0.1 }),
  yellow: () => ({ color: 0xffd21f, roughness: 0.45, metalness: 0.1 }),
  black: () => ({ color: 0x1d1f22, roughness: 0.5, metalness: 0.1 }),
  cableDC: () => ({ color: 0xe8701c, roughness: 0.45, metalness: 0.05 }),
  cableAC: () => ({ color: 0x2a3238, roughness: 0.5, metalness: 0.05 }),
  cableMV: () => ({ color: 0x2a2f33, roughness: 0.5, metalness: 0.05 }),
  wire: () => ({ color: 0x5a6068, roughness: 0.35, metalness: 0.85 }),
  dataLink: () => ({ color: 0x2f9e5a, roughness: 0.5, metalness: 0.05, emissive: 0x2f9e5a, emissiveIntensity: 0.4 }),
  glass: () => ({ color: 0x223038, roughness: 0.05, metalness: 0.3 }),
  perspex: () => ({ color: 0xcfe6f0, roughness: 0.05, metalness: 0.0, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }),
  screen: () => ({ color: 0x0f2a3a, roughness: 0.3, metalness: 0.2, emissive: 0x2a8fd0, emissiveIntensity: 0.6 }),
  screenGreen: () => ({ color: 0x0f2a3a, roughness: 0.3, metalness: 0.2, emissive: 0x4ee08a, emissiveIntensity: 0.7 }),
  pole: (L) => ({ map: L.tex('pole'), roughness: 0.85, metalness: 0 }),
  fence: () => ({ color: 0x9aa3a8, roughness: 0.5, metalness: 0.6, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }),
  lowWhite: () => ({ color: 0xe4e7e4, roughness: 0.55, metalness: 0.2 }),
  lowGrey: () => ({ color: 0xc9cecc, roughness: 0.55, metalness: 0.2 }),
  lowTank: () => ({ color: 0x7d8b86, roughness: 0.6, metalness: 0.3 }),
  lowDark: () => ({ color: 0x2c3237, roughness: 0.6, metalness: 0.3 }),
  lowConcrete: () => ({ color: 0xb4b1aa, roughness: 0.95, metalness: 0 }),
  // sub-devices (inside views)
  pcb: () => ({ color: 0x1f6b45, roughness: 0.55, metalness: 0.1 }),
  module: (L) => ({ color: 0xe4e8ea, roughness: 0.45, metalness: 0.3, normalMap: L.normal('paint') }),
  capacitor: () => ({ color: 0x2d5aa0, roughness: 0.4, metalness: 0.2 }),
  laminate: (L) => ({ color: 0x5b646b, roughness: 0.45, metalness: 0.7, normalMap: L.normal('brush') }),
  pressboard: () => ({ color: 0xc9a76b, roughness: 0.8, metalness: 0 }),
  winding: (L) => ({ color: 0xb8692e, roughness: 0.35, metalness: 0.8, normalMap: L.normal('brush') }),
  epoxy: () => ({ color: 0x8a3524, roughness: 0.35, metalness: 0.05 }),
  heatsink: (L) => ({ color: 0xb9c2c7, roughness: 0.35, metalness: 0.8, normalMap: L.normal('brush') }),
  led: () => ({ color: 0x0f2a1a, roughness: 0.3, metalness: 0.1, emissive: 0x4ee08a, emissiveIntensity: 1.2 }),
  ledRed: () => ({ color: 0x2a0f0f, roughness: 0.3, metalness: 0.1, emissive: 0xff4d5e, emissiveIntensity: 1.2 }),
  ledAmber: () => ({ color: 0x2a1f0f, roughness: 0.3, metalness: 0.1, emissive: 0xffb02e, emissiveIntensity: 1.1 }),
  fiber: () => ({ color: 0xff8a1f, roughness: 0.5, metalness: 0.05 }),
  terminal: () => ({ color: 0xb9c0c4, roughness: 0.6, metalness: 0.05 }),
  terminalBlue: () => ({ color: 0x2f6fc0, roughness: 0.6, metalness: 0.05 }),
  earthGreen: () => ({ color: 0x3f9a3a, roughness: 0.5, metalness: 0.05 }),
  // phase tags in the common US code: A brown, B orange, C yellow
  phaseA: () => ({ color: 0x7a4a24, roughness: 0.45, metalness: 0.05 }),
  phaseB: () => ({ color: 0xf07a1a, roughness: 0.45, metalness: 0.05 }),
  phaseC: () => ({ color: 0xe8c21a, roughness: 0.45, metalness: 0.05 }),
  silica: () => ({ color: 0xe8812a, roughness: 0.8, metalness: 0 }),
  rubber: () => ({ color: 0x15171a, roughness: 0.9, metalness: 0 }),
  aluminium: (L) => ({ color: 0xc8cdd0, roughness: 0.35, metalness: 0.8, normalMap: L.normal('brush') }),
  dial: () => ({ color: 0xf2f2ee, roughness: 0.4, metalness: 0.05 }),
  // gas-insulated switchgear: cast aluminum enclosures, cast-resin spacers (barrier insulators)
  gisEnclosure: (L) => ({ color: 0xb7c1c6, roughness: 0.38, metalness: 0.6, normalMap: L.normal('paint') }),
  gisFlange: () => ({ color: 0x8e999f, roughness: 0.35, metalness: 0.7 }),
  resin: () => ({ color: 0xd8c38e, roughness: 0.45, metalness: 0.05 }),
  resinGreen: () => ({ color: 0x5fae6a, roughness: 0.45, metalness: 0.05 }),
  // see-through shell of a sub-device: shows the conductor and the contacts inside the enclosure
  gisGhost: () => ({ color: 0xc9dbe6, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
  // transparent buildings around indoor equipment
  glassWall: () => ({ color: 0xbfe3f5, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide }),
  glassRoof: () => ({ color: 0xd6ecf7, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide }),
  steelFrame: () => ({ color: 0x6f7d86, roughness: 0.45, metalness: 0.6 }),
  epoxyFloor: () => ({ color: 0x8f9a96, roughness: 0.7, metalness: 0.05 }),
};

export class MaterialLibrary {
  constructor() {
    this.cache = new Map();
    this.textures = new Map();
  }

  /** Procedural color texture by name. */
  tex(name) {
    if (this.textures.has(name)) return this.textures.get(name);
    const recipes = {
      concrete: () => noiseTex(256, [0xb4, 0xb1, 0xaa], 22),
      gravel: () => noiseTex(256, [0x62, 0x60, 0x5a], 36),
      ground: () => noiseTex(256, [0x5a, 0x5f, 0x5b], 38),
      pole: () => noiseTex(64, [0xb8, 0xb4, 0xaa], 20),
    };
    const t = recipes[name]();
    this.textures.set(name, t);
    return t;
  }

  /** Procedural normal map by name ('corr', 'louver', 'brush', 'paint'). */
  normal(name) {
    const key = 'n:' + name;
    if (this.textures.has(key)) return this.textures.get(key);
    const t = NORMALS[name]();
    this.textures.set(key, t);
    return t;
  }

  /**
   * Returns a shared material by recipe name, or a MeshStandardMaterial for a
   * color number. Unknown names fall back to a gray material.
   */
  get(name) {
    if (name && name.isMaterial) return name;
    const key = typeof name === 'number' ? 'c:' + name : name;
    if (this.cache.has(key)) return this.cache.get(key);
    let m;
    if (typeof name === 'number') m = new THREE.MeshStandardMaterial({ color: name, roughness: 0.55, metalness: 0.25 });
    else if (RECIPES[name]) m = new THREE.MeshStandardMaterial(RECIPES[name](this));
    else m = new THREE.MeshStandardMaterial({ color: 0x9aa3a8, roughness: 0.6, metalness: 0.25 });
    m.name = String(key);
    this.cache.set(key, m);
    return m;
  }

  /** Registers your own material under a name, so builders can use it. */
  set(name, material) {
    material.name = name;
    this.cache.set(name, material);
    return material;
  }

  /** Material with text drawn on it (name plates). Cached by text. */
  text(lines, o = {}) {
    const key = 'txt:' + JSON.stringify([lines, o]);
    if (this.cache.has(key)) return this.cache.get(key);
    const w = o.w || 512;
    const h = o.h || Math.round(w * (o.aspect || 0.25));
    const c = canvas(w, h);
    const g = c.getContext('2d');
    g.fillStyle = o.bg || '#c9ccc8';
    g.fillRect(0, 0, w, h);
    if (o.border !== false) {
      g.strokeStyle = o.fg || '#222';
      g.lineWidth = Math.max(2, h / 40);
      g.strokeRect(3, 3, w - 6, h - 6);
    }
    g.fillStyle = o.fg || '#1c1c1c';
    const size = o.size || Math.round(h / (lines.length + 1.4));
    lines.forEach((l, i) => {
      g.font = (i === 0 ? '700 ' : '500 ') + size + 'px Barlow, "Segoe UI", Arial, sans-serif';
      g.textAlign = o.center ? 'center' : 'left';
      g.fillText(l, o.center ? w / 2 : w * 0.06, ((i + 1) * h) / (lines.length + 0.6));
    });
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.45, metalness: 0.3 });
    m.name = key;
    this.cache.set(key, m);
    return m;
  }

  /** The yellow high-voltage warning sign. */
  sign() {
    if (this.cache.has('sign')) return this.cache.get('sign');
    const c = canvas(128, 112);
    const g = c.getContext('2d');
    g.fillStyle = '#ffd21f';
    g.strokeStyle = '#111';
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(64, 8);
    g.lineTo(122, 106);
    g.lineTo(6, 106);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#111';
    g.beginPath();
    g.moveTo(70, 34); g.lineTo(52, 70); g.lineTo(66, 70); g.lineTo(56, 96); g.lineTo(80, 60); g.lineTo(66, 60); g.lineTo(76, 34);
    g.closePath();
    g.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.1, roughness: 0.4 });
    m.name = 'sign';
    this.cache.set('sign', m);
    return m;
  }

  dispose() {
    for (const m of this.cache.values()) {
      m.map?.dispose();
      m.dispose();
    }
    for (const t of this.textures.values()) t.dispose();
    this.cache.clear();
    this.textures.clear();
  }
}
