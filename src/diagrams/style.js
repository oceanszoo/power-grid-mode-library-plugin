/**
 * Styles of a diagram figure (lectures and diagram pages). The colours come
 * from the page: --lv --mv --hv --dc --data --dis --bad --ok --mute --ink
 * --line --panel2 (the palette of the lecture deck).
 */
export const DIAGRAM_CSS = `
.pgl-dg{--acc:var(--dis,#ffb02e);margin:0;display:flex;flex-direction:column;gap:6px;min-width:0}
.pgl-dg figcaption{font-weight:600;font-size:15px;line-height:1.25;margin:0}
.pgl-dg-plot{width:100%;min-height:120px;position:relative}
.pgl-dg-plot svg{display:block;max-width:100%}
.pgl-dg[data-fill]{height:100%;min-height:0}
.pgl-dg[data-fill] .pgl-dg-plot{flex:1 1 0;min-height:160px;overflow:hidden}
.pgl-dg-sl{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:10px;align-items:center;font-size:14px;color:var(--mute);margin:0}
.pgl-dg-sl input{width:100%;min-height:34px;accent-color:var(--acc);margin:0}
.pgl-dg-sl output{font:600 17px/1 "Barlow Condensed",Barlow,sans-serif;color:var(--ink);font-variant-numeric:tabular-nums;min-width:6ch;text-align:right}
.pgl-dg-sl i{font-style:normal;font-size:11px;font-weight:700;color:var(--data);border:1px solid currentColor;border-radius:999px;padding:0 6px;margin-left:4px;vertical-align:1px}
.pgl-dg-ro{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:6px}
.pgl-dg-ro div{border-left:3px solid var(--line);padding:1px 0 1px 9px}
.pgl-dg-ro b{display:block;font:600 19px/1.15 "Barlow Condensed",Barlow,sans-serif;font-variant-numeric:tabular-nums}
.pgl-dg-ro span{font-size:13px;color:var(--mute);line-height:1.25;display:block}
.pgl-dg-ro div.warn{border-left-color:var(--bad)}.pgl-dg-ro div.warn b{color:var(--bad)}
.pgl-dg-note{margin:0;font-size:13px;color:var(--mute)}
@container (max-width:420px){.pgl-dg-sl{grid-template-columns:minmax(0,1fr) auto;gap:0 10px}.pgl-dg-sl span{grid-column:1;grid-row:1}.pgl-dg-sl output{grid-column:2;grid-row:1}.pgl-dg-sl input{grid-column:1/-1;grid-row:2}}
.pgl-dg svg text{font-family:Barlow,"Segoe UI",system-ui,sans-serif;fill:var(--mute)}
.pgl-dg svg .grid{stroke:var(--line);stroke-width:1}
.pgl-dg svg .grid.zero{stroke:var(--mute);stroke-opacity:.6}
.pgl-dg svg .axis{stroke:var(--mute);stroke-width:1.2}
.pgl-dg svg .lim{stroke-width:1.5;stroke-dasharray:6 4;fill:none}
.pgl-dg svg .mark{stroke:var(--acc);stroke-width:1.6;stroke-dasharray:3 4}
.pgl-dg svg .ln{fill:none;stroke-width:2.6;stroke-linejoin:round;stroke-linecap:round;transition:opacity .2s}
.pgl-dg svg .ln.dash{stroke-dasharray:7 6}
.pgl-dg svg .ln.thin{stroke-width:1.4;opacity:.8}
.pgl-dg svg .ln.on{stroke-width:4.2}
.pgl-dg svg .dim{opacity:.3}
.pgl-dg svg .key{stroke-width:3;stroke-linecap:round}
.pgl-dg svg .area{fill-opacity:.12;stroke:none}
.pgl-dg svg .bar.on,.pgl-dg svg .col.on{stroke:#ffd34d;stroke-width:2}
.pgl-dg svg .dot{stroke:var(--panel2);stroke-width:2}
.pgl-dg svg .dot.live{animation:pgl-dg-pulse 1.6s ease-in-out infinite}
.pgl-dg svg .hitline{stroke:transparent;stroke-width:14;fill:none}
.pgl-dg svg .tl{font-size:13px}
.pgl-dg svg .ta{font-size:13px;paint-order:stroke;stroke:var(--panel2);stroke-width:4px;stroke-linejoin:round}
.pgl-dg svg .tm,.pgl-dg svg .tz{font-size:13px;font-weight:600}
.pgl-dg svg .tlab{font-size:14px;font-weight:700;fill:var(--ink)}
.pgl-dg svg .tleg{font-size:13px;font-weight:600;fill:var(--ink)}
.pgl-dg svg .tb{font-size:14px;fill:var(--ink)}
.pgl-dg svg .tb.hi{font-weight:700}
.pgl-dg svg .tv{font-size:14px;font-weight:600;fill:var(--ink)}
.pgl-dg svg .tnode{font-size:13.5px;font-weight:700;fill:var(--ink)}
.pgl-dg svg .tsub{font-size:12px;fill:var(--mute)}
.pgl-dg svg .tedge{font-size:12px;font-weight:600;fill:var(--mute);paint-order:stroke;stroke:var(--panel2);stroke-width:4px;stroke-linejoin:round}
.pgl-dg svg .pqc{fill:none;stroke:var(--mute);stroke-width:1.4;stroke-dasharray:4 4}
.pgl-dg svg .pqa{fill:var(--mv);fill-opacity:.14;stroke:var(--mv);stroke-width:2}
.pgl-dg svg .pqline{stroke:var(--mv);stroke-width:4;stroke-linecap:round}
.pgl-dg svg .pqlive{stroke:var(--data);stroke-width:2;stroke-dasharray:3 3}
.pgl-dg svg .pqc.on{stroke:#ffd34d;stroke-width:3;stroke-dasharray:none}
.pgl-dg svg .pqa.on{stroke:#ffd34d;stroke-width:3;fill-opacity:.24}
.pgl-dg svg .lim.on{stroke:#ffd34d!important;stroke-width:3}
.pgl-dg svg .pqp.on .pqline{stroke:#ffd34d;stroke-width:5}
.pgl-dg svg .pqn.on .pqlive{stroke:#ffd34d;stroke-width:3}
.pgl-dg svg .ph{stroke-width:2.8;stroke-linecap:round}
.pgl-dg svg .ph.on{stroke-width:4.4}
.pgl-dg svg .arc{fill:none;stroke:var(--mute);stroke-width:1.4}
.pgl-dg svg .wire{fill:none;stroke-width:3;stroke-linejoin:round}
.pgl-dg svg .wire.data{stroke-dasharray:6 5;stroke-width:2}
.pgl-dg svg .wire.off{stroke:var(--mute)!important;opacity:.5;stroke-dasharray:2 6}
.pgl-dg svg .wire.on{stroke-width:5}
.pgl-dg svg .bus{stroke-width:7;stroke-linecap:round;fill:none}
.pgl-dg svg .bus.off{stroke:var(--mute)!important;opacity:.5}
.pgl-dg svg .sym{fill:var(--panel2);stroke-width:2.2;stroke-linejoin:round}
.pgl-dg svg .sym.thin{fill:none;stroke-width:1.8}
.pgl-dg svg .off .sym{stroke:var(--mute)!important;opacity:.6}
.pgl-dg svg .off .sym.fill{fill:var(--mute)!important}
.pgl-dg svg .hbox{fill:transparent;stroke:none}
.pgl-dg svg .hl{fill:color-mix(in srgb,#ffd34d 18%,transparent);stroke:#ffd34d;stroke-width:2}
.pgl-dg svg .flow{fill:none;stroke:var(--ink);stroke-opacity:.9;stroke-width:2.4;stroke-dasharray:2 12;stroke-linecap:round;animation:pgl-dg-flow .9s linear infinite;pointer-events:none}
.pgl-dg svg .flow.rev{animation-direction:reverse}
.pgl-dg svg .box{fill:var(--panel2);stroke-width:1.6}
.pgl-dg svg .box.on{stroke:#ffd34d!important;stroke-width:3;fill:color-mix(in srgb,#ffd34d 14%,var(--panel2))}
.pgl-dg svg .edge{fill:none;stroke-width:2}
.pgl-dg svg .edge.dash{stroke-dasharray:6 5}
.pgl-dg svg .edge.on{stroke:#ffd34d!important;stroke-width:3.4}
.pgl-dg svg .arh{fill:var(--mute)}
.pgl-dg svg .hit{cursor:pointer;outline:none}
.pgl-dg svg .hit:hover .sym,.pgl-dg svg .hit:hover .box{stroke-width:3}
.pgl-dg svg .hit:hover .ln,.pgl-dg svg .hit:hover .ph,.pgl-dg svg .hit:hover .edge{stroke-width:4}
.pgl-dg svg .hit:focus-visible .hbox,.pgl-dg svg .hit:focus-visible .box{stroke:var(--lv);stroke-width:2.5}
.pgl-dg svg .hit.is-hit .hbox{fill:color-mix(in srgb,#ffd34d 16%,transparent);stroke:#ffd34d;stroke-width:2}
.pgl-dg svg .hit.is-hit .box{stroke:#ffd34d;stroke-width:3}
.pgl-dg svg .hit.is-hit .ln,.pgl-dg svg .hit.is-hit .ph{stroke-width:4.4}
@keyframes pgl-dg-flow{to{stroke-dashoffset:-14}}
@keyframes pgl-dg-pulse{50%{r:9}}
@media (prefers-reduced-motion:reduce){.pgl-dg svg .flow,.pgl-dg svg .dot.live{animation:none}}
@media print{.pgl-dg-sl input{display:none}}
`;
