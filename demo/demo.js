// Demo page for power-grid-library. Everything here uses only the public API.
import { Viewer, Station, listEquipmentTypes, getStrategy, resolveParams, resolvePorts, fmt, fmtVoltage, VERSION } from 'power-grid-library';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const base = document.body.dataset.layouts || 'layouts/';
const examples = document.body.dataset.examples || '../examples/';

const LAYOUTS = [
  ['lecture-10mw-20mwh', 'Lecture station · 10 MW / 20 MWh'],
  ['minimal', 'Smallest station · 2.5 MW / 5 MWh'],
  ['dc-coupled-combiner', 'DC-coupled · central PCS'],
  ['utility-100mw-200mwh', 'Utility · 100 MW / 200 MWh · 40 containers'],
  ['utility-300mw-600mwh', 'Stress test · 300 MW / 600 MWh · 120 containers'],
];

const MODE_TEXT = { discharge: 'Discharging to the grid', charge: 'Charging from the grid', idle: 'Idle' };
const MODE_COLOR = { discharge: 'var(--dis)', charge: 'var(--chg)', idle: 'var(--mute)' };
const VC = { dc: 'vdc', lv: 'vlv', mv: 'vmv', hv: 'vhv', data: 'vdata' };
const ctl = { strategy: 'manual', mode: 'discharge', pct: 80, qPct: 0, speed: 60 };
let viewer = null;
let station = null;
let sample = null; // the JSON text of the chosen sample, for "Reset"
let hist = [];
let infoKey = '';
let plotDirty = false;
let lastPerf = 0;
let buildMs = 0;

/* ---------- loading and building ---------- */
async function loadSample(key) {
  showMsg('Loading ' + key + '…');
  try {
    const res = await fetch(base + key + '.json');
    if (!res.ok) throw new Error(res.status + ' ' + res.statusText);
    sample = await res.text();
    $('json').value = sample;
    build(JSON.parse(sample), true);
    jsonMsg('', '');
  } catch (err) {
    showMsg('Could not load the layout "' + key + '": ' + err.message);
  }
}

function build(layout, fit) {
  const t0 = performance.now();
  const keepSel = station?.selected;
  let next;
  try {
    next = new Station(layout, {
      labels: viewer.overlay,
      mode: $('drawMode').value,
      lodBias: +$('bias').value,
      flow: $('cFlow').checked,
      control: simControl(null),
    });
  } catch (err) {
    jsonMsg('The station could not be built: ' + err.message, 'err');
    return false;
  }
  if (station) {
    viewer.remove(station);
    station.dispose();
  }
  station = next;
  window.station = station;
  viewer.add(station, { fit });
  station.setLevel(pressed('lod').dataset.l);
  station.setLabelsVisible($('cLab').checked);
  if (!$('cData').checked) station.setDataVisible(false);
  station.setControl(simControl(station));
  station.addEventListener('update', onUpdate);
  station.addEventListener('select', () => { infoKey = ''; renderInfo(); });
  if (keepSel && station.model.get(keepSel)) station.select(keepSel);
  hist = [];
  hideMsg();
  renderIssues();
  renderInfo();
  updateSliders();
  buildMs = performance.now() - t0;
  return true;
}

function showMsg(t) { const m = $('msg'); m.textContent = t; m.hidden = false; }
function hideMsg() { $('msg').hidden = true; }
function jsonMsg(t, cls) { const m = $('jsonMsg'); m.textContent = t; m.className = 'note ' + (cls || ''); }

/* ---------- control ---------- */
function rated(s) { return s ? s.sim.rated || 0 : 0; }
function simControl(s) {
  const r = rated(s);
  return { strategy: ctl.strategy, mode: ctl.mode, powerMW: (ctl.pct / 100) * r, qMvar: (ctl.qPct / 100) * 0.4 * r, speed: ctl.speed };
}
function apply() { if (station) station.setControl(simControl(station)); updateSliders(); }

function updateSliders() {
  const r = rated(station);
  $('pO').textContent = fmt((ctl.pct / 100) * r, 1) + ' MW';
  $('qO').textContent = (ctl.qPct > 0 ? '+' : '') + fmt((ctl.qPct / 100) * 0.4 * r, 1) + ' Mvar';
  const s = getStrategy(ctl.strategy);
  const extra = ctl.strategy === 'manual' ? ' Use Charge, Idle and Discharge at the top.'
    : ctl.strategy === 'frequency' ? ' The slider sets the reserve power. Press "Grid frequency drop" to see the response.'
    : ' The slider sets the power used at low and high price hours. Try the 600× time speed.';
  $('sNote').textContent = (s ? s.description : '') + extra;
  $('pLab').textContent = ctl.strategy === 'manual' ? 'Power at the grid' : ctl.strategy === 'frequency' ? 'Reserve power' : 'Charge and discharge power';
}

function segment(id, cb) {
  $(id).addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    setPressed(id, b);
    cb(b);
  });
}
function setPressed(id, b) { for (const x of $(id).querySelectorAll('button')) x.setAttribute('aria-pressed', String(x === b)); }
function pressed(id) { return $(id).querySelector('[aria-pressed=true]') || $(id).querySelector('button'); }
function pressValue(id, attr, v) { const b = $(id).querySelector(`[data-${attr}="${v}"]`); if (b) setPressed(id, b); }

segment('mode', (b) => {
  ctl.mode = b.dataset.m;
  if (ctl.strategy !== 'manual') { ctl.strategy = 'manual'; pressValue('strat', 'k', 'manual'); }
  apply();
});
segment('strat', (b) => { ctl.strategy = b.dataset.k; apply(); });
segment('spd', (b) => { ctl.speed = +b.dataset.s; apply(); });
segment('lod', (b) => station && station.setLevel(b.dataset.l));
$('pS').addEventListener('input', (e) => { ctl.pct = +e.target.value; apply(); });
$('qS').addEventListener('input', (e) => { ctl.qPct = +e.target.value; apply(); });
$('fDrop').addEventListener('click', () => {
  if (!station) return;
  if (ctl.strategy !== 'frequency') { ctl.strategy = 'frequency'; pressValue('strat', 'k', 'frequency'); apply(); }
  station.sim.triggerFrequencyEvent(0.25);
});
$('socLow').addEventListener('click', () => station && station.sim.setSOC(0.1));
$('socHigh').addEventListener('click', () => station && station.sim.setSOC(0.9));

$('fit').addEventListener('click', () => station && viewer.fit(station.bounds()));
$('layout').addEventListener('change', (e) => {
  try { history.replaceState(null, '', '#' + e.target.value); } catch { /* sandboxed */ }
  loadSample(e.target.value);
});

/* ---------- display ---------- */
$('cLab').addEventListener('change', (e) => station && station.setLabelsVisible(e.target.checked));
$('cFlow').addEventListener('change', (e) => station && station.setFlowVisible(e.target.checked));
$('cData').addEventListener('change', (e) => station && station.setDataVisible(e.target.checked));
$('cRot').addEventListener('change', (e) => { viewer.controls.autoRotate = e.target.checked; });
$('drawMode').addEventListener('change', () => station && rebuildSame());
$('bias').addEventListener('input', (e) => { $('biasO').textContent = fmt(+e.target.value, 1) + '×'; });
$('bias').addEventListener('change', () => station && rebuildSame());
$('biasO').textContent = fmt(+$('bias').value, 1) + '×';
function rebuildSame() {
  const cam = { position: viewer.camera.position.clone(), target: viewer.controls.target.clone() };
  if (build(station.model.layout || JSON.parse($('json').value), false)) viewer.flyTo(cam, 0);
}

/* ---------- JSON editor ---------- */
$('build').addEventListener('click', () => {
  let layout;
  try {
    layout = JSON.parse($('json').value);
  } catch (err) {
    jsonMsg('The JSON has a syntax error: ' + err.message, 'err');
    return;
  }
  if (build(layout, true)) {
    const n = station.issues.filter((i) => i.level === 'error').length;
    jsonMsg(n ? `Built, but the check found ${n} error${n > 1 ? 's' : ''}. See "Layout check".` : `Built: ${station.model.equipment.size} pieces of equipment, ${station.model.connections.length} connections.`, n ? 'err' : 'good');
  }
});
$('reset').addEventListener('click', () => { if (sample) { $('json').value = sample; $('build').click(); } });
$('copy').addEventListener('click', async () => {
  const t = $('json').value;
  try {
    await navigator.clipboard.writeText(t);
    jsonMsg('Copied to the clipboard.', 'good');
  } catch {
    $('json').select();
    jsonMsg('Press Ctrl+C (or ⌘C) to copy the selected text.', '');
  }
});
$('json').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('build').click(); }
});

/* ---------- live panel ---------- */

function onUpdate() {
  const s = station.sim.summary;
  if (!s) return;
  const alarm = s.alarms.some((a) => a.level === 'alarm');
  $('dot').style.background = alarm ? 'var(--bad)' : MODE_COLOR[s.mode];
  $('stTxt').textContent = MODE_TEXT[s.mode] + (station.model.name ? ' · ' + station.model.name : '');
  $('bigP').innerHTML = `${s.P >= 0 ? '' : '−'}${fmt(Math.abs(s.P), 2)} <small>MW at the grid</small>`;
  const hh = Math.floor(s.hour);
  const mm = Math.floor((s.hour - hh) * 60);
  $('bigSub').textContent = `${fmt(s.Q, 2)} Mvar · ${s.pf ? 'pf ' + fmt(s.pf, 3) : 'pf —'} · ${fmt(s.f, 3)} Hz · clock ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  const al = s.alarms.slice(0, 5).map((a) => `<li class="${a.level === 'alarm' ? 'alarm' : ''}">${esc(a.message)}</li>`);
  if (s.alarms.length > 5) al.push(`<li>and ${s.alarms.length - 5} more</li>`);
  $('alarms').innerHTML = al.join('');

  const L = s.losses;
  const rows = [
    ['Target from the EMS', fmt(s.target, 2) + ' MW'],
    ['Current at the grid', fmt(s.I, 0) + ' A'],
    ['Average state of charge', fmt(s.soc * 100, 1) + ' %'],
    ['Stored energy', `${fmt(s.energyMWh, 1)} of ${fmt(s.energyRatedMWh, 1)} MWh`],
    ['Losses in PCS', fmt(L.pcs * 1000, 0) + ' kW'],
    ['Losses in transformers', fmt(L.transformer * 1000, 0) + ' kW'],
    ['Losses in cables', fmt(L.cable * 1000, 0) + ' kW'],
    ['Auxiliary supply', fmt(L.aux * 1000, 0) + ' kW'],
    ['Energy in / out (simulated)', `${fmt(s.imported, 2)} / ${fmt(s.exported, 2)} MWh`],
    ['Round-trip efficiency', s.roundTrip ? fmt(s.roundTrip * 100, 1) + ' %' : 'after one full cycle'],
  ];
  $('tb').innerHTML = rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');

  hist.push([s.P, s.soc, s.ratedMW]);
  if (hist.length > 480) hist.shift();
  plotDirty = true;
  updateInfoLive();
  const now = performance.now();
  if (now - lastPerf > 480) { lastPerf = now; renderPerf(); }
}

function renderPerf() {
  const i = viewer.info();
  const st = station.stats();
  const rows = [
    ['Frames per second', fmt(i.fps, 0)],
    ['Draw calls', fmt(i.drawCalls, 0)],
    ['Triangles drawn', fmt(i.triangles / 1000, 0) + ' k'],
    ['Equipment / connections', `${st.equipment} / ${st.connections}`],
    ['Items at high / medium / low detail', `${st.levels.high} / ${st.levels.medium} / ${st.levels.low}`],
    ['Groups (of them instanced)', `${st.groups} (${st.instancedGroups})`],
    ['Flow particles', fmt(st.particles, 0)],
    ['Time to build the station', fmt(buildMs, 0) + ' ms'],
  ];
  $('perf').innerHTML = rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
}

/* ---------- layout check ---------- */
function renderIssues() {
  const list = station.issues;
  const n = (l) => list.filter((i) => i.level === l).length;
  const e = n('error'), w = n('warning'), i = n('info');
  $('vSum').textContent = list.length ? `${e} error${e === 1 ? '' : 's'} · ${w} warning${w === 1 ? '' : 's'} · ${i} note${i === 1 ? '' : 's'}` : '';
  if (!e && !w) {
    const ok = `<li><span class="okline">Wiring is correct: all voltages and port types match.</span></li>`;
    $('issues').innerHTML = ok + list.slice(0, 20).map(issueLi).join('');
  } else {
    $('issues').innerHTML = list.slice(0, 30).map(issueLi).join('') + (list.length > 30 ? `<li>and ${list.length - 30} more</li>` : '');
  }
}
function issueLi(x) {
  const id = (x.ids || []).find((k) => station.model.get(k));
  const label = { error: 'error', warning: 'warning', info: 'note' }[x.level] || x.level;
  const text = id ? `<button data-id="${esc(id)}">${esc(x.message)}</button>` : esc(x.message);
  return `<li><span class="lv ${x.level}">${label}</span><span>${text}</span></li>`;
}
$('issues').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-id]');
  if (!b) return;
  focusOn(b.dataset.id);
});
function focusOn(id) {
  station.select(id);
  const v = station.viewOf(id);
  if (v) viewer.flyTo(v);
}

/* ---------- info card ---------- */
function renderInfo() {
  if (!station) return;
  const key = station.selected ? 'e:' + station.selected : station.selectedConnection ? 'c:' + station.selectedConnection : 'none';
  infoKey = key;
  const box = $('info');
  if (station.selected) {
    const d = station.describe(station.selected);
    const brk = d.ports.filter((p) => p.breaker);
    box.innerHTML = `
      <h2>${esc(d.title)}</h2>
      <div class="tags"><span class="sub">${esc(d.typeName)} · <code>${esc(d.type)}</code></span><span class="pill ${d.status}">${statusText(d.status)}</span></div>
      <p>${esc(d.description)}</p>
      <h4>Live values</h4><table><tbody id="iLive"></tbody></table>
      <h4>Ports</h4><table class="ports"><tbody id="iPorts"></tbody></table>
      ${brk.length ? `<h4>Breakers</h4><div class="brk" id="iBrk"></div>` : ''}
      <h4>Rating</h4><table><tbody>${d.rated.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</tbody></table>
      ${d.issues.length ? `<h4>Check</h4><ul>${d.issues.map((x) => `<li>${esc(x.message)}</li>`).join('')}</ul>` : ''}
      <div class="btns"><button class="btn small" id="iZoom">Zoom to it</button><button class="btn small" id="iClose">Close</button></div>`;
    $('iZoom').onclick = () => focusOn(d.id);
    $('iClose').onclick = () => station.select(null);
    renderBreakers(d);
    updateInfoLive();
  } else if (station.selectedConnection) {
    const d = station.describeConnection(station.selectedConnection);
    box.innerHTML = `<h2>${esc(d.title)}</h2><div class="tags"><span class="pill ${VC[d.vclass] || ''}" style="border-color:currentColor">${esc(d.kind === 'data' ? 'EMS data link' : d.vclass.toUpperCase() + ' power')}</span></div>
      <table><tbody id="iLive"></tbody></table><div class="btns"><button class="btn small" id="iClose">Close</button></div>`;
    $('iClose').onclick = () => station.selectConnection(null);
    updateInfoLive();
  } else {
    const m = station.model;
    const count = {};
    for (const e of m.equipment.values()) count[e.def.name] = (count[e.def.name] || 0) + 1;
    box.innerHTML = `<h2>${esc(m.name || 'Station')}</h2>${m.description ? `<p>${esc(m.description)}</p>` : ''}
      <table><tbody>${Object.entries(count).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v}</td></tr>`).join('')}</tbody></table>
      <p class="note">Click a piece of equipment, a label or a cable to see its live values, ports and breakers.</p>`;
  }
}
function statusText(s) { return { ok: 'In service', limit: 'At its limit', fault: 'Fault', off: 'No voltage', standby: 'Standby' }[s] || s; }

function renderBreakers(d) {
  const el = $('iBrk');
  if (!el) return;
  el.innerHTML = d.ports.filter((p) => p.breaker).map((p) => `<button class="btn small ${p.breaker === 'closed' ? 'on' : 'offb'}" data-p="${esc(p.id)}" aria-pressed="${p.breaker === 'closed'}">${esc(p.label || p.id)}: ${p.breaker}</button>`).join('');
  el.onclick = (e) => {
    const b = e.target.closest('button[data-p]');
    if (!b) return;
    const closed = station.sim.isBreakerClosed(d.id, b.dataset.p);
    station.setBreaker(d.id, b.dataset.p, !closed);
    renderBreakers(station.describe(d.id));
  };
}

function updateInfoLive() {
  const live = $('iLive');
  if (!live) return;
  if (station.selected && infoKey === 'e:' + station.selected) {
    const d = station.describe(station.selected);
    live.innerHTML = d.live.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('') || '<tr><td>No live values</td><td></td></tr>';
    $('iPorts').innerHTML = d.ports.map((p) => `<tr><td class="${VC[p.vclass] || ''}">${esc(p.id)}</td><td>${esc(p.voltage)}${p.flow ? '<br><span class="sub">' + esc(p.flow) + '</span>' : ''}</td><td class="to">${p.to.length ? '→ ' + esc(p.to.join(', ')) : '<span class="sub">free</span>'}</td></tr>`).join('');
    const pill = $('info').querySelector('.pill');
    if (pill) { pill.className = 'pill ' + d.status; pill.textContent = statusText(d.status); }
  } else if (station.selectedConnection && infoKey === 'c:' + station.selectedConnection) {
    const d = station.describeConnection(station.selectedConnection);
    live.innerHTML = d.rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td style="white-space:normal">${esc(v)}</td></tr>`).join('');
  }
}

/* ---------- plot ---------- */
function drawPlotMaybe() {
  if (!plotDirty) return;
  plotDirty = false;
  const cv = $('plot');
  const w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const cs = getComputedStyle(document.body);
  const col = (v) => cs.getPropertyValue(v).trim() || '#888';
  const r = Math.max(0.5, hist.length ? hist[hist.length - 1][2] : 1) * 1.1;
  const L = 64, R = w - 6, T = 8, B = h - 18;
  const y = (p) => T + (B - T) * (0.5 - p / (2 * r));
  g.font = '12px Barlow, system-ui, sans-serif';
  g.fillStyle = col('--mute');
  g.strokeStyle = col('--line');
  g.lineWidth = 1;
  for (const p of [-r / 1.1, 0, r / 1.1]) {
    g.beginPath(); g.moveTo(L, y(p)); g.lineTo(R, y(p)); g.stroke();
    g.fillText(`${p > 0 ? '+' : ''}${fmt(p, 0)} MW`, 2, y(p) + (p > 0 ? 12 : p < 0 ? -4 : 4));
  }
  g.fillText('2 min ago', L, h - 3);
  g.textAlign = 'right'; g.fillText('now', R, h - 3); g.textAlign = 'left';
  if (hist.length < 2) return;
  const x = (i) => L + ((R - L) * (i + 480 - hist.length)) / 479;
  g.lineWidth = 2;
  g.strokeStyle = col('--data');
  g.beginPath();
  hist.forEach((v, i) => { const yy = B - (B - T) * v[1]; i ? g.lineTo(x(i), yy) : g.moveTo(x(i), yy); });
  g.stroke();
  g.strokeStyle = col('--dis');
  g.beginPath();
  hist.forEach((v, i) => (i ? g.lineTo(x(i), y(v[0])) : g.moveTo(x(i), y(v[0]))));
  g.stroke();
}

/* ---------- equipment table ---------- */
function fillTypes() {
  const rows = listEquipmentTypes().map((def) => {
    let ports = '';
    try {
      const p = resolveParams(def);
      ports = resolvePorts(def, p).map((x) => `<span class="${VC[x.vclass] || ''}">${esc(x.id)}</span> <span class="desc">${x.kind === 'data' ? 'EMS link' : x.kind.toUpperCase() + ' ' + (x.range ? `${fmt(x.range[0], 0)}–${fmt(x.range[1], 0)} V` : fmtVoltage(x.voltage))}</span>`).join(', ');
    } catch (err) { ports = esc(err.message); }
    return `<tr><td><a href="${examples}05-catalog.html#${encodeURIComponent(def.type)}" title="See it in the catalogue">${esc(def.type)}</a></td><td>${esc(def.name)}<div class="desc">${esc(def.description)}</div></td><td>${esc(def.role)}</td><td>${ports}</td></tr>`;
  });
  $('types').innerHTML = rows.join('');
  $('ver').textContent = VERSION;
  const ex = [['01-basic', 'basic'], ['02-from-json', 'from JSON'], ['03-custom-equipment', 'your own equipment'], ['04-large-site', 'large site in code'], ['05-catalog', 'catalogue']];
  $('exLinks').innerHTML = 'Examples: ' + ex.map(([f, t]) => `<a href="${examples}${f}.html">${t}</a>`).join(', ');
}

/* ---------- start (last, so every function and constant above exists) ---------- */
const sel = $('layout');
for (const [k, t] of LAYOUTS) sel.add(new Option(t, k));
let first = 'lecture-10mw-20mwh';
try {
  // #utility-100mw-200mwh or ?layout=utility-100mw-200mwh picks the first station
  const q = location.hash.slice(1) || new URLSearchParams(location.search).get('layout');
  if (q && LAYOUTS.some((l) => l[0] === q)) first = q;
} catch { /* sandboxed */ }
sel.value = first;

try {
  viewer = new Viewer($('stage'), { theme: 'auto' });
  viewer.controls.autoRotateSpeed = 0.5;
  window.__pglOk = true;
  window.viewer = viewer;
} catch (err) {
  $('msg').textContent = 'WebGL could not start in this browser: ' + err.message;
  throw err;
}
viewer.onFrame(() => drawPlotMaybe());
fillTypes();
await loadSample(first);

