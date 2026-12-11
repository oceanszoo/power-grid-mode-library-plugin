/** Minimal default styles for labels and the tooltip. Override them in your own CSS. */
const CSS = `
.pgl-label{font:600 12px/1.25 Barlow,"Segoe UI",Arial,sans-serif;color:#e8eef1;background:rgba(16,23,27,.82);border:1px solid rgba(255,255,255,.14);border-radius:6px;padding:3px 7px;white-space:nowrap;cursor:pointer;user-select:none;font-variant-numeric:tabular-nums}
.pgl-label span{font-weight:500;color:#9fd8ff}
.pgl-label.sel{outline:2px solid #ffd34d}
.pgl-label.pgl-part-label{font-size:11px;font-weight:600;background:rgba(10,32,46,.86);border-color:rgba(120,200,255,.35);color:#cfeaff}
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
