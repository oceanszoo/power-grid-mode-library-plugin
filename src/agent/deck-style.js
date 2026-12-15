/** Styles of the lecture deck (same palette and type as the lecture models). */
export const DECK_CSS = `
.pgl-deck{--bg:#0c1114;--panel:#131b20;--panel2:#18232a;--line:#26343d;--ink:#e8eef1;--mute:#97a8b1;--lv:#2fbaff;--mv:#b08cff;--hv:#ff6b8b;--dc:#ff8a3d;--data:#4ee08a;--dis:#ffb02e;--chg:#2fbaff;--bad:#ff4d5e;--ok:#2fbf68;--stage:#10171b;
  position:fixed;inset:0;display:grid;grid-template-rows:minmax(0,1fr) auto;background:var(--bg);color:var(--ink);font:16px/1.45 Barlow,"Segoe UI",system-ui,sans-serif;overflow:hidden;-webkit-font-smoothing:antialiased}
.pgl-deck[data-theme=light]{--bg:#eef2f3;--panel:#ffffff;--panel2:#f3f6f7;--line:#d3dbdf;--ink:#11181c;--mute:#56656d;--lv:#0a8fd1;--mv:#7b4fe0;--hv:#d6336c;--dc:#c45a00;--data:#178a45;--dis:#b86e00;--chg:#0a8fd1;--stage:#dfe8ec}
.pgl-deck *{box-sizing:border-box;min-width:0}
.pgl-main{position:relative;display:grid;grid-template-columns:minmax(0,1fr) min(40vw,560px);min-height:0}
.pgl-stage{position:relative;min-height:0;background:var(--stage);overflow:hidden}
.pgl-stage canvas{outline:none}
.pgl-text{position:relative;background:var(--panel);border-left:1px solid var(--line);overflow:auto;padding:clamp(22px,3vw,52px) clamp(20px,2.6vw,44px)}
.pgl-in{transition:opacity .35s ease, transform .35s ease}
.pgl-in.out{opacity:0;transform:translateY(8px)}
.pgl-kick{font:600 13px/1 "Barlow Condensed",Barlow,sans-serif;letter-spacing:.02em;color:var(--mute);margin:0 0 14px}
.pgl-title{font:700 clamp(28px,3.1vw,50px)/1.06 Barlow,sans-serif;margin:0 0 10px;text-wrap:balance}
.pgl-sub{font-size:clamp(17px,1.5vw,23px);color:var(--mute);margin:0 0 18px;text-wrap:balance}
.pgl-bullets{list-style:none;margin:6px 0 0;padding:0;font-size:clamp(17px,1.45vw,23px);line-height:1.35}
.pgl-bullets li{position:relative;padding:0 0 0 1.05em;margin:0 0 .62em}
.pgl-bullets li::before{content:"";position:absolute;left:0;top:.52em;width:.42em;height:.42em;border-radius:2px;background:var(--lv)}
.pgl-body{font-size:clamp(16px,1.3vw,20px);color:var(--ink);margin:10px 0}
.pgl-live{margin-top:22px;background:var(--panel2);border:1px solid var(--line);border-radius:14px;padding:14px 16px}
.pgl-live:empty{display:none}
.pgl-live h4{margin:0 0 6px;font-size:14px;color:var(--mute);font-weight:600;display:flex;gap:8px;align-items:center;justify-content:space-between}
.pgl-live h4 button{all:unset;cursor:pointer;color:var(--mute);font-size:18px;line-height:1;padding:2px 6px;border-radius:6px}
.pgl-live h4 button:hover{color:var(--ink)}
.pgl-big{font:600 clamp(30px,3vw,44px)/1 "Barlow Condensed",Barlow,sans-serif;font-variant-numeric:tabular-nums;margin:4px 0 8px}
.pgl-big small{font-size:.42em;color:var(--mute);font-weight:500;margin-left:6px}
.pgl-live table{width:100%;border-collapse:collapse;font-size:15px;font-variant-numeric:tabular-nums}
.pgl-live td{padding:4px 0;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap}
.pgl-live td:first-child{text-align:left;color:var(--mute);white-space:normal;padding-right:10px}
.pgl-live td.pgl-wrap{white-space:normal;width:62%;overflow-wrap:anywhere}
.pgl-live tr:last-child td{border-bottom:0}
.pgl-pill{display:inline-block;padding:1px 9px;border-radius:999px;font-size:12px;font-weight:700;border:1px solid currentColor}
.pgl-pill.ok{color:var(--ok)}.pgl-pill.limit{color:var(--dis)}.pgl-pill.fault{color:var(--bad)}.pgl-pill.off{color:var(--mute)}.pgl-pill.standby{color:var(--lv)}
.pgl-pill.pgl-grp{color:var(--lv);font-weight:600}
.pgl-csub{margin:12px 0 2px;font:600 12px/1 Barlow,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:var(--mute)}
.pgl-live table+.pgl-csub+table{font-size:14px}
.pgl-pdesc{margin:2px 0 8px;font-size:14px;line-height:1.4;color:var(--mute)}
.pgl-pseg{display:flex;margin-top:10px;border:1px solid var(--line);border-radius:9px;overflow:hidden}
.pgl-pseg button{all:unset;flex:1;text-align:center;cursor:pointer;padding:8px 6px;font:600 13px/1 Barlow,sans-serif;border-right:1px solid var(--line);color:var(--ink)}
.pgl-pseg button:last-child{border-right:0}
.pgl-pseg button[aria-pressed=true]{background:var(--ink);color:var(--bg)}
.pgl-pseg button:focus-visible{outline:3px solid var(--lv);outline-offset:-3px}
/* kinds */
.pgl-deck[data-kind=title] .pgl-main,.pgl-deck[data-kind=full] .pgl-main,.pgl-deck[data-kind=explore] .pgl-main,.pgl-deck[data-kind=text] .pgl-main{grid-template-columns:minmax(0,1fr) 0}
.pgl-deck[data-kind=title] .pgl-text,.pgl-deck[data-kind=full] .pgl-text,.pgl-deck[data-kind=explore] .pgl-text,.pgl-deck[data-kind=text] .pgl-text{position:absolute;border:0;background:none;overflow:visible;padding:0;pointer-events:none}
.pgl-deck[data-kind=title] .pgl-text{left:0;right:0;bottom:0;top:auto;padding:clamp(28px,5vw,80px);background:linear-gradient(transparent,rgba(8,12,14,.86) 55%)}
.pgl-deck[data-kind=title] .pgl-title{font-size:clamp(36px,5.2vw,82px);color:#f2f6f8;max-width:22ch}
.pgl-deck[data-kind=title] .pgl-sub{color:#c3d0d6;font-size:clamp(18px,2vw,30px);max-width:46ch}
.pgl-deck[data-kind=title] .pgl-kick{color:#9fb1ba}
.pgl-deck[data-kind=title] .pgl-bullets{color:#e3eaee}
.pgl-deck[data-kind=full] .pgl-text{left:clamp(12px,1.6vw,24px);top:clamp(12px,1.6vw,24px);bottom:auto;width:min(560px,46vw)}
.pgl-deck[data-kind=full] .pgl-in,.pgl-deck[data-kind=explore] .pgl-in{background:color-mix(in srgb,var(--panel) 90%,transparent);backdrop-filter:blur(6px);border:1px solid var(--line);border-radius:16px;padding:18px 22px;pointer-events:auto;max-height:calc(100vh - 140px);overflow:auto}
.pgl-deck[data-kind=full] .pgl-title{font-size:clamp(24px,2.4vw,38px)}
.pgl-deck[data-kind=full] .pgl-bullets{font-size:clamp(15px,1.2vw,19px)}
.pgl-deck[data-kind=explore] .pgl-text{right:clamp(12px,1.6vw,24px);top:clamp(12px,1.6vw,24px);width:min(380px,40vw)}
.pgl-deck[data-kind=explore] .pgl-title{font-size:clamp(22px,2vw,32px)}
.pgl-deck[data-kind=text] .pgl-stage>:not(.pgl-side){opacity:.18;filter:saturate(.6)}
.pgl-deck[data-kind=text] .pgl-text{inset:0;display:grid;place-items:center;padding:clamp(24px,6vw,96px)}
.pgl-deck[data-kind=text] .pgl-in{max-width:980px;pointer-events:auto}
.pgl-deck[data-kind=text] .pgl-title{font-size:clamp(34px,4.2vw,66px)}
.pgl-deck[data-kind=text] .pgl-bullets{font-size:clamp(19px,1.9vw,30px)}
/* diagram slides: a board of diagrams on the left, the model as a window at the top right, the text below it */
.pgl-board{display:none}
.pgl-deck[data-kind=diagram] .pgl-main{grid-template-columns:minmax(0,1fr) min(36vw,500px);grid-template-rows:minmax(0,42%) minmax(0,1fr)}
.pgl-deck[data-kind=diagram] .pgl-board{display:grid;grid-column:1;grid-row:1/span 2;grid-template-columns:minmax(0,1fr);gap:clamp(10px,1.2vw,16px);padding:clamp(12px,1.6vw,22px);min-height:0;overflow:auto;background:var(--bg)}
.pgl-deck[data-kind=diagram] .pgl-stage{grid-column:2;grid-row:1;border-left:1px solid var(--line);border-bottom:1px solid var(--line)}
.pgl-deck[data-kind=diagram] .pgl-text{grid-column:2;grid-row:2;padding:clamp(16px,1.8vw,28px) clamp(18px,2vw,32px)}
.pgl-deck[data-kind=diagram] .pgl-title{font-size:clamp(24px,2.3vw,36px)}
.pgl-deck[data-kind=diagram] .pgl-bullets{font-size:clamp(15px,1.2vw,19px)}
.pgl-deck[data-kind=diagram] .pgl-legend,.pgl-deck[data-kind=diagram] .pgl-hint,.pgl-deck[data-kind=diagram] .pgl-side,.pgl-deck[data-kind=diagram] .pgl-boxes{display:none}
.pgl-board>.pgl-unit{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:12px 16px;min-height:0}
.pgl-board>.pgl-u-diagram{display:flex;flex-direction:column}
.pgl-board>.pgl-u-diagram>.pgl-dg{flex:1 1 auto}
.pgl-board>.pgl-u-value,.pgl-board>.pgl-u-caption{padding:0;background:none;border:0}
/* overlays on the stage */
.pgl-legend{position:absolute;right:12px;top:12px;z-index:2;background:rgba(12,17,20,.78);color:#dfe8ec;border:1px solid rgba(255,255,255,.14);border-radius:10px;padding:7px 10px;font-size:12.5px;line-height:1.6;pointer-events:none}
.pgl-legend i{display:inline-block;width:16px;height:4px;border-radius:2px;vertical-align:middle;margin-right:6px}
.pgl-deck[data-kind=title] .pgl-legend,.pgl-deck[data-kind=text] .pgl-legend,.pgl-deck[data-kind=explore] .pgl-legend{display:none}
.pgl-hint{position:absolute;left:12px;bottom:10px;z-index:2;font-size:12px;color:#9fb1ba;background:rgba(12,17,20,.6);padding:3px 8px;border-radius:6px;pointer-events:none}
.pgl-deck[data-kind=title] .pgl-hint,.pgl-deck[data-kind=full] .pgl-hint{display:none}
/* next / previous arrows on the 3D view (always visible, like a slide viewer) */
.pgl-side{all:unset;box-sizing:border-box;position:absolute;top:50%;z-index:3;width:52px;height:52px;margin-top:-26px;border-radius:50%;display:grid;place-items:center;cursor:pointer;color:#fff;background:rgba(12,17,20,.62);border:1px solid rgba(255,255,255,.24);box-shadow:0 2px 10px rgba(0,0,0,.25);backdrop-filter:blur(4px);transition:background .15s,transform .15s}
.pgl-side svg{width:26px;height:26px}
.pgl-side-l{left:14px}.pgl-side-r{right:14px}
.pgl-side:hover{background:var(--lv);border-color:var(--lv);transform:scale(1.06)}
.pgl-side:focus-visible{outline:3px solid var(--lv);outline-offset:2px}
.pgl-side:disabled{display:none}
.pgl-deck[data-kind=full] .pgl-text,.pgl-deck[data-kind=explore] .pgl-text{z-index:4}
.pgl-btn.pgl-start{margin-top:18px;pointer-events:auto;min-height:48px;padding:0 18px 0 22px;font-size:17px}
/* bottom bar */
.pgl-bar{display:flex;align-items:center;gap:8px;padding:6px max(10px,env(safe-area-inset-right)) max(6px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left));background:var(--panel);border-top:1px solid var(--line);flex-wrap:wrap}
.pgl-btn{all:unset;box-sizing:border-box;cursor:pointer;min-height:40px;min-width:40px;padding:0 12px;border-radius:9px;border:1px solid var(--line);display:inline-flex;align-items:center;justify-content:center;gap:6px;font:600 14px/1 Barlow,sans-serif;color:var(--ink);background:var(--panel2)}
.pgl-btn:hover{border-color:var(--mute)}
.pgl-btn:focus-visible,.pgl-seg button:focus-visible{outline:3px solid var(--lv);outline-offset:2px}
.pgl-btn[aria-pressed=true]{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.pgl-btn svg{width:20px;height:20px;flex:none}
.pgl-btn.pgl-next{background:var(--lv);border-color:var(--lv);color:#04121b;padding:0 10px 0 16px;font-size:15px}
.pgl-btn.pgl-next:hover{filter:brightness(1.1)}
.pgl-btn:disabled{opacity:.38;cursor:default;filter:none}
.pgl-count{font:600 15px/1 "Barlow Condensed",Barlow,sans-serif;font-variant-numeric:tabular-nums;min-width:62px;text-align:center;color:var(--mute)}
.pgl-prog{flex:1 1 120px;height:4px;background:var(--line);border-radius:2px;overflow:hidden}
.pgl-prog i{display:block;height:100%;width:0;background:var(--lv);transition:width .3s}
.pgl-seg{display:inline-flex;border:1px solid var(--line);border-radius:9px;overflow:hidden}
.pgl-seg button{all:unset;cursor:pointer;padding:0 12px;min-height:38px;display:flex;align-items:center;font:600 14px/1 Barlow,sans-serif;border-right:1px solid var(--line);color:var(--ink)}
.pgl-seg button:last-child{border-right:0}
.pgl-seg button[aria-pressed=true]{background:var(--ink);color:var(--bg)}
.pgl-notes{position:absolute;left:0;right:0;bottom:0;z-index:6;max-height:34vh;overflow:auto;background:var(--panel);border-top:2px solid var(--lv);padding:14px clamp(16px,3vw,40px);font-size:clamp(16px,1.3vw,20px)}
.pgl-notes b{display:block;font-size:12px;color:var(--mute);text-transform:uppercase;letter-spacing:.06em;margin-bottom:4px}
.pgl-notes[hidden],.pgl-over[hidden],.pgl-dlg[hidden]{display:none}
.pgl-over{position:absolute;inset:0;z-index:8;background:color-mix(in srgb,var(--bg) 94%,transparent);overflow:auto;padding:clamp(16px,3vw,40px)}
.pgl-over h3{margin:0 0 14px;font-size:20px}
.pgl-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}
.pgl-card{all:unset;box-sizing:border-box;cursor:pointer;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:12px 14px;min-height:86px;display:flex;flex-direction:column;gap:6px}
.pgl-card:hover,.pgl-card:focus-visible{border-color:var(--lv)}
.pgl-card small{color:var(--mute);font:600 12px/1 "Barlow Condensed",Barlow,sans-serif}
.pgl-card span{font-weight:600;font-size:16px;line-height:1.25}
.pgl-card[aria-current=true]{border-color:var(--lv);box-shadow:inset 0 0 0 1px var(--lv)}
.pgl-dlg{position:absolute;inset:0;z-index:9;display:grid;place-items:center;background:rgba(0,0,0,.45);padding:16px}
.pgl-dlg>div{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:18px 20px;width:min(760px,100%);max-height:90vh;overflow:auto}
.pgl-dlg h3{margin:0 0 8px}
.pgl-dlg p{color:var(--mute);margin:0 0 10px;font-size:14px}
.pgl-dlg textarea{width:100%;min-height:260px;font:13px/1.45 ui-monospace,Menlo,Consolas,monospace;background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:10px;padding:10px}
.pgl-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px}
.pgl-msg{font-size:14px;color:var(--mute)}.pgl-msg.err{color:var(--bad);font-weight:600}.pgl-msg.good{color:var(--ok);font-weight:600}
.pgl-deck.is-empty .pgl-bar{visibility:hidden}
.pgl-empty{position:absolute;inset:0;display:grid;place-items:center;padding:20px;z-index:5;background:var(--bg)}
.pgl-empty>div{width:min(820px,100%)}
.pgl-empty h1{font-size:clamp(28px,3.4vw,46px);margin:0 0 8px;line-height:1.06}
.pgl-empty p{color:var(--mute);font-size:17px;margin:0 0 14px}
.pgl-ctl{display:grid;gap:10px;margin-top:16px;font-size:14px}
.pgl-ctl label{display:grid;grid-template-columns:auto 1fr auto;gap:10px;align-items:center;color:var(--mute)}
.pgl-ctl input[type=range]{width:100%;accent-color:var(--lv)}
.pgl-ctl select{font:600 14px Barlow,sans-serif;background:var(--panel2);color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:6px 8px}
.pgl-ctl output{font-variant-numeric:tabular-nums;color:var(--ink);min-width:44px;text-align:right}
.pgl-checks{display:flex;gap:14px;flex-wrap:wrap}
.pgl-checks label{display:flex;gap:6px;align-items:center;color:var(--ink)}
.pgl-err{position:absolute;left:50%;top:14px;transform:translateX(-50%);z-index:9;background:var(--bad);color:#fff;font-weight:600;padding:8px 14px;border-radius:10px;max-width:90%}
/* page components and links (component library: src/ui) */
.pgl-link{color:inherit;cursor:pointer;text-decoration:underline dotted var(--lv);text-decoration-thickness:2px;text-underline-offset:3px;border-radius:4px;padding:0 1px;transition:background .15s,box-shadow .15s}
.pgl-link:hover{background:color-mix(in srgb,var(--lv) 18%,transparent);text-decoration-style:solid}
.pgl-link:focus-visible{outline:2px solid var(--lv);outline-offset:1px}
.pgl-link.is-on{background:color-mix(in srgb,var(--lv) 22%,transparent);text-decoration-style:solid}
.pgl-link.is-hit{background:color-mix(in srgb,#ffd34d 30%,transparent);box-shadow:0 0 0 1px #ffd34d;text-decoration-color:#ffd34d}
.pgl-units{display:grid;gap:12px;margin-top:14px}
.pgl-unit h5{margin:0 0 6px;font:600 12px/1.2 Barlow,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:var(--mute)}
.pgl-unit[hidden]{display:none}
.pgl-deck[data-kind=title] .pgl-units,.pgl-deck[data-kind=full] .pgl-units,.pgl-deck[data-kind=explore] .pgl-units{pointer-events:auto}
.pgl-say{margin-top:14px;border-left:4px solid #ffd34d;background:var(--panel2);border-radius:0 10px 10px 0;padding:9px 13px;font-size:clamp(15px,1.15vw,18px);line-height:1.4}
.pgl-say[hidden]{display:none}
.pgl-boxes{position:absolute;right:16px;bottom:14px;z-index:3;display:flex;flex-direction:column;align-items:flex-end;gap:8px;max-width:min(380px,44%);pointer-events:none}
.pgl-boxes[hidden]{display:none}
.pgl-boxes>.pgl-unit{pointer-events:auto;background:color-mix(in srgb,var(--panel) 92%,transparent);backdrop-filter:blur(6px);border:1px solid var(--line);border-radius:12px;padding:10px 14px;box-shadow:0 4px 18px rgba(0,0,0,.25)}
.pgl-boxes>.pgl-u-value{padding:0;background:none;border:0;box-shadow:none}
.pgl-boxes>.pgl-u-caption{padding:0;background:none;border:0;box-shadow:none}
.pgl-deck[data-kind=explore] .pgl-boxes{right:auto;left:16px;align-items:flex-start}
.pgl-deck[data-kind=text] .pgl-boxes{display:none}
@media (max-width:820px){
  .pgl-main{grid-template-columns:minmax(0,1fr)!important;grid-template-rows:minmax(0,52%) minmax(0,1fr)}
  .pgl-deck[data-kind=split] .pgl-text{border-left:0;border-top:1px solid var(--line)}
  .pgl-deck[data-kind=full] .pgl-text,.pgl-deck[data-kind=explore] .pgl-text{position:relative;inset:auto;width:auto;padding:10px}
  .pgl-deck[data-kind=full] .pgl-main,.pgl-deck[data-kind=explore] .pgl-main{grid-template-rows:minmax(0,55%) minmax(0,1fr)}
  .pgl-deck[data-kind=title] .pgl-main,.pgl-deck[data-kind=text] .pgl-main{grid-template-rows:minmax(0,1fr)}
  .pgl-deck[data-kind=diagram] .pgl-main{grid-template-rows:minmax(0,1.4fr) minmax(0,.7fr) minmax(0,1fr)}
  .pgl-deck[data-kind=diagram] .pgl-board{grid-row:1}
  .pgl-deck[data-kind=diagram] .pgl-stage{grid-column:1;grid-row:2;border-left:0}
  .pgl-deck[data-kind=diagram] .pgl-text{grid-column:1;grid-row:3;border-left:0}
  .pgl-legend{display:none}
  .pgl-side{width:44px;height:44px;margin-top:-22px}.pgl-side-l{left:8px}.pgl-side-r{right:8px}
  .pgl-hint{display:none}
  .pgl-boxes{max-width:70%}
  .pgl-prog{flex-basis:30px}
  .pgl-bar .pgl-seg,.pgl-bar .pgl-hide-s{display:none}
}
@media (prefers-reduced-motion:reduce){.pgl-in,.pgl-prog i{transition:none}}
`;
