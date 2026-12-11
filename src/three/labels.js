/**
 * LabelLayer: HTML labels over the 3D view (id and a live value).
 * For large stations only the nearest labels are shown, and labels that would
 * overlap are hidden, so the view stays readable.
 */
import * as THREE from 'three';

export class LabelLayer {
  /**
   * @param {HTMLElement} container element over the canvas (position: relative / absolute)
   * @param {object} o { max: labels shown at once, maxDistance, onClick(id) }
   */
  constructor(container, o = {}) {
    this.container = container;
    this.max = o.max ?? 40;
    this.maxDistance = o.maxDistance ?? 140;
    this.onClick = o.onClick || null;
    this.filter = o.filter || null;
    this.visible = true;
    this.items = [];
    this.selected = null;
    this.hovered = null;
    this.el = document.createElement('div');
    this.el.className = 'pgl-labels';
    Object.assign(this.el.style, { position: 'absolute', inset: '0', pointerEvents: 'none', overflow: 'hidden' });
    container.appendChild(this.el);
    this._v = new THREE.Vector3();
    this._t = 0;
  }

  /**
   * @param {{id:string, position:number[], title:string, text:()=>string, className?:string}} item
   * @returns the stored item (its "v" vector is the position; set "hidden" to hide it)
   */
  add(item) {
    const d = document.createElement('div');
    d.className = item.className || 'pgl-label';
    d.innerHTML = '<b></b> <span></span>';
    d.firstChild.textContent = item.title;
    d.style.position = 'absolute';
    d.style.left = '0';
    d.style.top = '0';
    d.style.pointerEvents = 'auto';
    d.style.display = 'none';
    d.addEventListener('click', () => this.onClick && this.onClick(item.id));
    this.el.appendChild(d);
    const it = { ...item, d, v: new THREE.Vector3(...item.position), shown: false, hidden: false };
    this.items.push(it);
    return it;
  }

  /** Removes the label with this id. */
  remove(id) {
    const i = this.items.findIndex((x) => x.id === id);
    if (i < 0) return;
    this.items[i].d.remove();
    this.items.splice(i, 1);
  }

  clear() {
    for (const it of this.items) it.d.remove();
    this.items = [];
  }

  /** Call every frame. refresh = also update the text. */
  update(camera, refresh) {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const cp = camera.position;
    const cand = [];
    for (const it of this.items) {
      const pri = it.id === this.selected ? 2 : it.id === this.hovered ? 1 : 0;
      if (it.hidden && !pri) { this._hide(it); continue; }
      if ((!this.visible || (this.filter && !this.filter(it))) && !pri) { this._hide(it); continue; }
      const d = cp.distanceTo(it.v);
      if (!pri && d > this.maxDistance) { this._hide(it); continue; }
      this._v.copy(it.v).project(camera);
      if (this._v.z > 1 || Math.abs(this._v.x) > 1.1 || Math.abs(this._v.y) > 1.1) { this._hide(it); continue; }
      cand.push({ it, d, pri, x: (this._v.x * 0.5 + 0.5) * w, y: (-this._v.y * 0.5 + 0.5) * h });
    }
    cand.sort((a, b) => b.pri - a.pri || a.d - b.d);
    const placed = [];
    let n = 0;
    for (const c of cand) {
      const it = c.it;
      if (!c.pri && n >= this.max) { this._hide(it); continue; }
      if (refresh || !it.shown) it.d.lastChild.textContent = it.text ? it.text() : '';
      if (!it.wd || refresh) { it.wd = it.d.offsetWidth || 110; it.ht = it.d.offsetHeight || 22; }
      const r = [c.x - it.wd / 2, c.y - it.ht - 10, c.x + it.wd / 2, c.y - 10];
      if (!c.pri && placed.some((q) => r[0] < q[2] + 4 && r[2] > q[0] - 4 && r[1] < q[3] + 3 && r[3] > q[1] - 3)) { this._hide(it); continue; }
      placed.push(r);
      n++;
      it.d.style.display = '';
      it.shown = true;
      it.d.style.transform = `translate(${c.x}px,${c.y}px) translate(-50%,calc(-100% - 10px))`;
      it.d.classList.toggle('sel', c.pri === 2);
    }
  }

  _hide(it) {
    if (it.shown) { it.d.style.display = 'none'; it.shown = false; }
  }

  dispose() {
    this.el.remove();
  }
}
