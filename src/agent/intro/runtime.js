import { DIAGRAM_KIT_JS } from '../../diagrams/kit.js';
import { DIAGRAM_CSS } from '../../diagrams/style.js';

/**
 * Browser side of the equipment intro pages: every figure is drawn by the
 * diagram engine (src/diagrams/kit.js) at the width of its box and redrawn
 * when the slider moves. Nothing here runs in Node: the function is turned
 * into text and put into the page with the engine as its argument.
 *
 * Diagram kinds used by the intro pages: curve, bars, pq, nadir and wave (see
 * src/diagrams/kinds/). Formulas are the engine's safe expression language of
 * t (horizontal value) and x (slider value): no JavaScript is run.
 */
function introRuntime(K) {
  'use strict';
  const el = document.getElementById('pgl-intro-data');
  if (!el) return;
  const data = JSON.parse(el.textContent);
  const figs = [];
  for (const fig of document.querySelectorAll('figure.dg')) {
    const d = data.diagrams[+fig.dataset.i];
    if (d) figs.push(K.mount(fig, d));
  }
  // labels are measured, so draw again once the web font has arrived
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => figs.forEach((f) => f.redraw()));
  window.PGLDiagrams = K;
  window.__pglIntroOk = true;
}

export const INTRO_JS = `(${introRuntime.toString()})(${DIAGRAM_KIT_JS});`;

/** Light / dark switch (also ?theme=light in the address). Runs on every intro page, the index too. */
function introTheme() {
  const root = document.documentElement;
  const q = new URLSearchParams(location.search).get('theme');
  if (q === 'light' || q === 'dark') root.dataset.theme = q;
  const b = document.querySelector('button.theme');
  if (!b) return;
  const label = () => { b.textContent = root.dataset.theme === 'light' ? 'Dark theme' : 'Light theme'; };
  b.addEventListener('click', () => { root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light'; label(); });
  label();
}

export const THEME_JS = `(${introTheme.toString()})();`;

/** Styles of the intro pages (palette of the lecture deck, dark by default, light when the viewer asks). */
export const INTRO_CSS = `
:root{color-scheme:dark;--bg:#0c1114;--panel:#131b20;--panel2:#18232a;--line:#26343d;--ink:#e8eef1;--mute:#97a8b1;--lv:#2fbaff;--mv:#b08cff;--hv:#ff6b8b;--dc:#ff8a3d;--data:#4ee08a;--dis:#ffb02e;--bad:#ff4d5e;--ok:#2fbf68;--acc:#ffb02e}
:root[data-theme=light]{color-scheme:light;--bg:#eef2f3;--panel:#ffffff;--panel2:#f3f6f7;--line:#d3dbdf;--ink:#11181c;--mute:#56656d;--lv:#0a8fd1;--mv:#7b4fe0;--hv:#d6336c;--dc:#c45a00;--data:#178a45;--dis:#b86e00;--bad:#d42a3a;--ok:#1f8a4c;--acc:#b86e00}
*{box-sizing:border-box;min-width:0}
html{scroll-padding-top:64px}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.55 Barlow,"Segoe UI",system-ui,sans-serif;overflow-x:clip;-webkit-font-smoothing:antialiased}
a{color:var(--lv)}
.wrap{max-width:1240px;margin:0 auto;padding:0 clamp(16px,3vw,32px)}
.top{position:sticky;top:0;z-index:5;background:color-mix(in srgb,var(--bg) 88%,transparent);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
.top .wrap{display:flex;gap:16px;align-items:center;min-height:52px;flex-wrap:wrap}
.top b{font:600 16px/1 "Barlow Condensed",Barlow,sans-serif;letter-spacing:.02em}
.top select{font:500 16px Barlow,sans-serif;background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:8px 10px;min-height:40px;margin-left:auto}
.hero{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:clamp(20px,4vw,48px);align-items:center;padding:clamp(24px,5vw,56px) 0 clamp(20px,3vw,36px)}
.kick{font:600 15px/1.2 "Barlow Condensed",Barlow,sans-serif;color:var(--mute);margin:0 0 10px}
h1{font:700 clamp(34px,4.6vw,52px)/1.05 Barlow,sans-serif;margin:0 0 14px;text-wrap:balance}
.lede{font-size:clamp(18px,1.7vw,21px);color:var(--ink);margin:0 0 20px;max-width:60ch}
.figs{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:0 0 18px}
.figs div{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px 14px}
.figs b{display:block;font:600 24px/1.1 "Barlow Condensed",Barlow,sans-serif;font-variant-numeric:tabular-nums}
.figs span{font-size:14px;color:var(--mute)}
.pic{position:relative;border-radius:16px;overflow:hidden;border:1px solid var(--line);background:var(--panel);aspect-ratio:16/9}
.pic img{display:block;width:100%;height:100%;object-fit:cover}
.pic svg{display:block;width:100%;height:100%}
.btn{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 18px;border-radius:10px;background:var(--lv);color:var(--bg);font-weight:700;text-decoration:none}
.theme{font:500 15px Barlow,sans-serif;background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:0 12px;min-height:40px;cursor:pointer}
.theme.float{position:fixed;top:12px;right:12px;z-index:6}
.top .theme{margin-left:8px}
.top a{color:var(--ink)}
.btn:focus-visible,.theme:focus-visible,select:focus-visible,input:focus-visible,a:focus-visible{outline:3px solid var(--acc);outline-offset:2px}
section{padding:clamp(22px,4vw,44px) 0;border-top:1px solid var(--line)}
h2{font:700 clamp(26px,3vw,36px)/1.1 Barlow,sans-serif;margin:0 0 8px}
h2+p{color:var(--mute);margin:0 0 22px;max-width:70ch}
h3{font:700 22px/1.2 Barlow,sans-serif;margin:0 0 6px}
h4{font:600 17px/1.3 Barlow,sans-serif;margin:14px 0 4px}
.sl-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:14px;background:var(--panel)}
.sl-wrap svg{display:block;min-width:660px;width:100%;height:auto}
.sl-wrap a .node rect{cursor:pointer}
.sl-wrap a:hover .node rect,.sl-wrap a:focus .node rect{stroke:var(--lv);stroke-width:2.4}
.hint{font-size:14px;color:var(--mute);margin:8px 0 0}
.cards{display:grid;gap:18px}
.card{display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.3fr);gap:clamp(16px,3vw,32px);background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:clamp(16px,2.4vw,26px)}
.val{font:600 28px/1.1 "Barlow Condensed",Barlow,sans-serif;color:var(--acc);margin:4px 0 10px;font-variant-numeric:tabular-nums}
.eff{margin:0 0 10px;max-width:62ch}
.rule{margin:0;padding:10px 12px;border-radius:10px;background:var(--panel2);border:1px solid var(--line);font-size:15px}
.rule b{color:var(--acc)}
.desc{color:var(--mute);margin:0 0 6px;max-width:75ch}
figure.dg{container-type:inline-size;align-self:start;margin:0;background:var(--panel2);border:1px solid var(--line);border-radius:14px;padding:12px 14px}
figure.dg figcaption{font-weight:600;margin:0 0 6px}
.plot{width:100%;min-height:120px}
.plot svg{display:block}
.sl{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:12px;align-items:center;margin:8px 0 4px;font-size:15px;color:var(--mute)}
.sl input{width:100%;min-height:44px;accent-color:var(--acc)}
.sl output{font:600 19px/1 "Barlow Condensed",Barlow,sans-serif;color:var(--ink);font-variant-numeric:tabular-nums;min-width:6.5ch;text-align:right}
.ro{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin-top:6px}
.ro div{border-left:3px solid var(--line);padding:2px 0 2px 10px}
.ro b{display:block;font:600 22px/1.15 "Barlow Condensed",Barlow,sans-serif;font-variant-numeric:tabular-nums}
.ro span{font-size:14px;color:var(--mute)}
.ro div.warn{border-left-color:var(--bad)}.ro div.warn b{color:var(--bad)}
.parts{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 18px}
.parts a{padding:8px 12px;border-radius:999px;border:1px solid var(--line);color:var(--ink);text-decoration:none;font-size:15px;background:var(--panel)}
.part{scroll-margin-top:70px}
.part+.part{margin-top:18px}
.cnt{font:600 15px Barlow,sans-serif;color:var(--mute);margin-left:6px}
table.plate{width:100%;border-collapse:collapse;font-size:15px;margin-top:12px;font-variant-numeric:tabular-nums}
table.plate caption{text-align:left;font:600 13px/1 Barlow,sans-serif;color:var(--mute);padding:0 0 6px;letter-spacing:.04em}
table.plate td{padding:5px 0;border-bottom:1px solid var(--line);vertical-align:top}
table.plate td:first-child{color:var(--mute);padding-right:12px;width:42%}
svg .grid{stroke:var(--line);stroke-width:1}
svg .axis{stroke:var(--mute);stroke-width:1.2}
svg .lim{stroke-width:1.6;stroke-dasharray:6 5;fill:none}
svg .mark{stroke:var(--acc);stroke-width:1.6;stroke-dasharray:3 4}
svg .ln{fill:none;stroke-width:2.6;stroke-linejoin:round;stroke-linecap:round}
svg .ln.dash{stroke-dasharray:7 6}
svg .ln.thin{stroke-width:1.4;opacity:.8}
svg .dot{stroke:var(--panel2);stroke-width:2}
svg text{font-family:Barlow,"Segoe UI",system-ui,sans-serif;fill:var(--mute)}
svg .tl{font-size:13px}
svg .ta{font-size:13px;fill:var(--mute)}
svg .tm,svg .tz{font-size:13px;font-weight:600}
svg .tlab{font-size:14px;font-weight:700}
svg .tb{font-size:14px;fill:var(--ink)}
svg .tb.hi{font-weight:700}
svg .tv{font-size:14px;font-weight:600;fill:var(--ink)}
svg .pqc{fill:none;stroke:var(--mute);stroke-width:1.4;stroke-dasharray:4 4}
svg .pqa{fill:var(--mv);fill-opacity:.14;stroke:var(--mv);stroke-width:2}
svg .pqline{stroke:var(--mv);stroke-width:4;stroke-linecap:round}
svg .node rect{fill:var(--panel2);stroke:var(--line);stroke-width:1.4}
svg .node.on rect{fill:color-mix(in srgb,var(--acc) 22%,var(--panel2));stroke:var(--acc);stroke-width:2.4}
svg .node text{fill:var(--ink);font-size:14px;font-weight:600}
svg .node.on text{fill:var(--ink)}
svg .node .sub{fill:var(--mute);font-size:12px;font-weight:500}
svg .wire{fill:none;stroke-width:3}
.foot{color:var(--mute);font-size:15px}
.foot code{font-size:14px;overflow-wrap:anywhere}
.idx{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr));gap:16px}
.idx a{display:block;color:var(--ink);text-decoration:none;background:var(--panel);border:1px solid var(--line);border-radius:14px;overflow:hidden}
.idx a:hover{border-color:var(--lv)}
.idx img{display:block;width:100%;aspect-ratio:16/9;object-fit:cover;background:var(--panel2)}
.idx div{padding:12px 14px}
.idx b{display:block;font-size:19px}
.idx span{font-size:15px;color:var(--mute)}
@container (max-width:480px){.sl{grid-template-columns:minmax(0,1fr) auto;gap:0 12px}.sl span{grid-column:1;grid-row:1}.sl output{grid-column:2;grid-row:1}.sl input{grid-column:1/-1;grid-row:2}}
@media(max-width:860px){.hero,.card{grid-template-columns:minmax(0,1fr)}}
@media(max-width:640px){.top{position:static}.top .wrap{gap:8px 12px;padding-top:10px;padding-bottom:10px}.top b{flex:1 1 100%}.top .theme{margin-left:auto}.top select{order:3;flex:1 1 100%;margin-left:0}html{scroll-padding-top:8px}.part{scroll-margin-top:8px}}
@media print{.top,.theme,.sl input{display:none}.card,figure.dg{break-inside:avoid}body{background:#fff}}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important}}
${DIAGRAM_CSS}`;
