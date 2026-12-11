/**
 * Baking: merges all meshes of a built model into one geometry per material.
 * A baked model can be drawn with one InstancedMesh per material, so 200
 * battery containers cost the same number of draw calls as one.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const KEEP = ['position', 'normal', 'uv'];

function prepare(geo, matrix) {
  let g = geo.clone();
  for (const name of Object.keys(g.attributes)) if (!KEEP.includes(name)) g.deleteAttribute(name);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (!g.index) {
    const n = g.attributes.position.count;
    const idx = n > 65535 ? new Uint32Array(n) : new Uint16Array(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    g.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  g.morphAttributes = {};
  g.clearGroups();
  g.applyMatrix4(matrix);
  return g;
}

/**
 * @param {THREE.Object3D} root
 * @returns {{geometry:THREE.BufferGeometry, material:THREE.Material, castShadow:boolean, triangles:number}[]}
 */
export function bakeObject(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const tmp = new THREE.Matrix4();
  const im = new THREE.Matrix4();
  const push = (mat, g, cast) => {
    let b = buckets.get(mat);
    if (!b) buckets.set(mat, (b = { material: mat, geos: [], castShadow: false }));
    b.geos.push(g);
    b.castShadow ||= cast;
  };
  root.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    if (Array.isArray(o.material)) throw new Error('bakeObject: multi-material meshes are not supported; use one material per mesh');
    const local = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    if (o.isInstancedMesh) {
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, im);
        tmp.multiplyMatrices(local, im);
        push(o.material, prepare(o.geometry, tmp), o.castShadow);
      }
    } else {
      push(o.material, prepare(o.geometry, local), o.castShadow);
    }
  });
  const out = [];
  for (const b of buckets.values()) {
    const geometry = b.geos.length === 1 ? b.geos[0] : mergeGeometries(b.geos, false);
    for (const g of b.geos) if (g !== geometry) g.dispose();
    geometry.computeBoundingSphere();
    out.push({ geometry, material: b.material, castShadow: b.castShadow, triangles: geometry.index.count / 3 });
  }
  return out;
}

/** Turns baked parts back into a plain group (one mesh per material). */
export function bakedToGroup(parts) {
  const g = new THREE.Group();
  for (const p of parts) {
    const m = new THREE.Mesh(p.geometry, p.material);
    m.castShadow = p.castShadow;
    m.receiveShadow = true;
    g.add(m);
  }
  return g;
}
