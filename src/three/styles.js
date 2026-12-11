/** Minimal default styles for labels and the tooltip. Override them in your own CSS. */
const CSS = `
.pgl-label{font:600 12px/1.25 Barlow,"Segoe UI",Arial,sans-serif;color:#e8eef1;background:rgba(16,23,27,.82);border:1px solid rgba(255,255,255,.14);border-radius:6px;padding:3px 7px;white-space:nowrap;cursor:pointer;user-select:none;font-variant-numeric:tabular-nums}
.pgl-label span{font-weight:500;color:#9fd8ff}
.pgl-label.sel{outline:2px solid #ffd34d}
.pgl-label.pgl-part-label{font-size:11px;font-weight:600;background:rgba(10,32,46,.86);border-color:rgba(120,200,255,.35);color:#cfeaff}
.pgl-label.pgl-mark-label{font:600 10.5px/1.2 Barlow,"Segoe UI",Arial,sans-serif;background:rgba(14,18,22,.8);border-color:rgba(255,211,77,.5);color:#ffe9a8;padding:2px 6px;border-radius:4px}
.pgl-label.pgl-mark-label::after{content:"";position:absolute;left:50%;top:100%;width:1px;height:8px;background:rgba(255,211,77,.8)}
.pgl-label.pgl-mark-label::before{content:"";position:absolute;left:calc(50% - 2.5px);top:calc(100% + 7px);width:5px;height:5px;border-radius:50%;background:#ffd34d;box-shadow:0 0 0 1px rgba(0,0,0,.5)}
.pgl-tip{font:500 13px/1.3 Barlow,"Segoe UI",Arial,sans-serif;color:#e8eef1;background:rgba(16,23,27,.9);border-radius:6px;padding:4px 8px;white-space:nowrap;z-index:5}
`;

let done = false;
export function injectStyles() {
  if (done || typeof document === 'undefined') return;
  done = true;
  const s = document.createElement('style');
  s.dataset.pgl = '';
  s.textContent = CSS;
  document.head.prepend(s);
}
