/**
 * Site dressing: gravel yard and perimeter fence around the station.
 * Layout: "site": { "yard": true, "fence": true, "margin": 6 }
 */
import * as THREE from 'three';

export function buildSite(model, materials, o = {}) {
  const site = { yard: true, fence: false, margin: 5, ...model.site, ...o };
  const g = new THREE.Group();
  g.name = 'site';
  const b = model.bounds();
  const m = site.margin;
  const x0 = (site.min ? site.min[0] : b.min[0]) - m;
  const z0 = (site.min ? site.min[1] : b.min[2]) - m;
  const x1 = (site.max ? site.max[0] : b.max[0]) + m;
  const z1 = (site.max ? site.max[1] : b.max[2]) + m;
  const W = x1 - x0;
  const D = z1 - z0;
  if (site.yard) {
    const mat = materials.get('gravel').clone();
    mat.map = mat.map.clone();
    mat.map.needsUpdate = true;
    mat.map.repeat.set(W / 4, D / 4);
    const yard = new THREE.Mesh(new THREE.BoxGeometry(W, 0.06, D), mat);
    yard.position.set((x0 + x1) / 2, 0.03, (z0 + z1) / 2);
    yard.receiveShadow = true;
    g.add(yard);
  }
  if (site.fence) {
    const h = 2.4;
    const posts = [];
    const panels = [];
    const sides = [[[x0, z0], [x1, z0]], [[x1, z0], [x1, z1]], [[x1, z1], [x0, z1]], [[x0, z1], [x0, z0]]];
    for (const [a, c] of sides) {
      const L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const n = Math.max(1, Math.round(L / 3));
      for (let i = 0; i < n; i++) posts.push(new THREE.Matrix4().makeTranslation(a[0] + ((c[0] - a[0]) * i) / n, h / 2, a[1] + ((c[1] - a[1]) * i) / n));
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(L, h - 0.1), materials.get('fence'));
      panel.position.set((a[0] + c[0]) / 2, h / 2, (a[1] + c[1]) / 2);
      panel.rotation.y = -Math.atan2(c[1] - a[1], c[0] - a[0]);
      panels.push(panel);
      g.add(panel);
    }
    const pm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.04, 0.04, h, 8), materials.get('steel'), posts.length);
    posts.forEach((p, i) => pm.setMatrixAt(i, p));
    pm.castShadow = true;
    g.add(pm);
  }
  g.userData.bounds = { x0, z0, x1, z1 };
  return g;
}
