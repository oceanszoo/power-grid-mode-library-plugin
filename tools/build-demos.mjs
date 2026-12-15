// Builds the demo gallery in demos/ (served by GitHub Pages from the repository root).
// Usage: npm run build && node tools/build-demos.mjs && node tools/demo-thumbs.mjs --all
// The demo pages load the runtime from ../dist/, so they stay small and always match dist/.
// demos/sample-lecture-one-file.html has the runtime inside: it works offline after download.
import fs from 'node:fs';
import path from 'node:path';
import '../src/equipment/index.js';
import { designStation, listEquipmentTypes, resolveParams, resolveParts } from '../src/core/index.js';
import { defaultDeck, equipmentDeck } from '../src/agent/deck.js';
import { exportDeck } from '../src/agent/export.js';
import { stationFor } from '../src/agent/tools.js';
import { VERSION } from '../src/core/version.js';
import { equipmentIntro, introIndex, checkIntro, INTRO_TYPES } from '../src/agent/intro/page.js';
import { autoLink, interactionCounts } from '../src/ui/index.js';
import { diagramPage, checkDiagramPage, checkDeckDiagrams, readyDiagramsPage } from '../src/diagrams/index.js';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const out = path.join(root, 'demos');
fs.mkdirSync(path.join(out, 'equipment'), { recursive: true });
fs.mkdirSync(path.join(out, 'intro'), { recursive: true });
for (const dir of [out, path.join(out, 'equipment'), path.join(out, 'intro')]) for (const f of fs.readdirSync(dir)) if (f.endsWith('.html')) fs.rmSync(path.join(dir, f));
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const linked = (depth) => ({ mode: 'cdn', cdnBase: '../'.repeat(depth) + 'dist/' });
const report = [];

// whole stations
const stations = [
  { file: 'sample-lecture.html', title: 'Inside a 20 MW / 40 MWh storage station', spec: { powerMW: 20, energyMWh: 40, gridKV: 138, svgMvar: 5, architecture: 'pcs-string' }, text: 'The full lecture: batteries, PCS, double-split step-up transformers, 34.5 kV switchgear, a main transformer with a neutral grounding reactor and a ground fault, 138 kV switchyard bay, STATCOM, protection, DC system, EMS and grid services.' },
  { file: 'large-station.html', title: 'A 100 MW / 200 MWh storage station at 230 kV with GIS', spec: { powerMW: 100, energyMWh: 200, gridKV: 230, svgMvar: 20, hvSwitchgear: 'gis', mainSplit: true }, text: 'A large site: 20 medium-voltage skids and 40 battery containers, a split-winding main transformer feeding two 34.5 kV busbar sections in their switch rooms, a 230 kV gas-insulated switchgear (GIS) in a see-through hall and a 20 Mvar SVG.' },
  { file: 'dc-coupled-station.html', title: 'A DC-coupled 10 MW / 20 MWh station', spec: { powerMW: 10, energyMWh: 20, gridKV: 138, architecture: 'dc-coupled' }, text: 'Battery containers feed DC combiner cabinets, two PCS units convert to AC, then the same 34.5 kV and 138 kV grid side.' },
];
const stationCards = [];
for (const s of stations) {
  const d = designStation(s.spec);
  if (!d.check?.ok && d.check?.errors) throw new Error(`${s.file}: ${JSON.stringify(d.check.errors)}`);
  // the text is linked to the model, as the agent tools do (pgl_build_lecture links by default)
  const deck = autoLink(defaultDeck(d.layout, { title: s.title }), d.layout).deck;
  const r = exportDeck(d.layout, deck, { file: path.join(out, s.file), title: s.title, ...linked(1) });
  if (r.issues.length) throw new Error(`${s.file}: ${r.issues.join('; ')}`);
  report.push(`${s.file}: ${r.slides} slides, ${(r.bytes / 1024).toFixed(0)} KB`);
  stationCards.push({ href: s.file, title: s.title, text: s.text, meta: `${r.slides} slides`, thumb: s.file.replace('.html', '.jpg') });
  if (s.file === 'sample-lecture.html') {
    const one = exportDeck(d.layout, deck, { file: path.join(out, 'sample-lecture-one-file.html'), title: s.title });
    report.push(`sample-lecture-one-file.html: ${(one.bytes / 1024).toFixed(0)} KB (runtime inside)`);
  }
}

// one lecture per equipment type
const groups = new Map();
for (const def of listEquipmentTypes()) {
  const d = stationFor(def.type);
  const deck = autoLink(equipmentDeck(d.layout, d.focus, { title: def.name }), d.layout).deck;
  const file = `equipment/${def.type}.html`;
  const r = exportDeck(d.layout, deck, { file: path.join(out, file), title: def.name, ...linked(2) });
  if (r.issues.length) throw new Error(`${file}: ${r.issues.join('; ')}`);
  const parts = resolveParts(def, resolveParams(def, d.layout.equipment.find((x) => x.id === d.focus)?.params || {}));
  report.push(`${file}: ${r.slides} slides, ${parts.length} sub-devices`);
  const cat = def.category || 'other';
  if (!groups.has(cat)) groups.set(cat, []);
  groups.get(cat).push({ href: file, title: def.name, text: parts.map((p) => p.name).slice(0, 7).join(' · ') + (parts.length > 7 ? ' …' : ''), meta: `${r.slides} slides · ${parts.length} sub-devices`, thumb: `equipment/${def.type}.jpg`, type: def.type });
}

// the interactive page: every page component and every kind of trigger (examples/decks/interactive-demo.json)
const demoSrc = JSON.parse(fs.readFileSync(path.join(root, 'examples/decks/interactive-demo.json'), 'utf8'));
const demoStation = designStation(demoSrc.spec);
const demo = exportDeck(demoStation.layout, demoSrc.deck, { file: path.join(out, 'interactive-demo.html'), title: demoSrc.deck.title, ...linked(1) });
if (demo.issues.length) throw new Error(`interactive-demo.html: ${demo.issues.join('; ')}`);
const demoCount = interactionCounts(demoSrc.deck);
report.push(`interactive-demo.html: ${demo.slides} slides, ${demoCount.links} links, ${demoCount.buttons} buttons, ${demoCount.steps} click steps, ${demoCount.picks} model clicks`);

// diagrams: a lecture with diagram slides (examples/decks/diagram-demo.json) and a page of diagrams without 3D
const dgSrc = JSON.parse(fs.readFileSync(path.join(root, 'examples/decks/diagram-demo.json'), 'utf8'));
const dgStation = designStation(dgSrc.spec);
const dgDemo = exportDeck(dgStation.layout, dgSrc.deck, { file: path.join(out, 'diagram-demo.html'), title: dgSrc.deck.title, ...linked(1) });
if (dgDemo.issues.length) throw new Error(`diagram-demo.html: ${dgDemo.issues.join('; ')}`);
const dgCheck = checkDeckDiagrams(dgSrc.deck, dgStation.layout);
if (dgCheck.f1.length || dgCheck.f2.length) throw new Error(`diagram-demo.html: ${[...dgCheck.f1, ...dgCheck.f2].join('; ')}`);
report.push(`diagram-demo.html: ${dgDemo.slides} slides, ${dgCheck.count} diagrams (${Object.keys(dgCheck.kinds).join(', ')})`);
const pageSrc = JSON.parse(fs.readFileSync(path.join(root, 'examples/pages/storage-and-grid.json'), 'utf8'));
const dgPage = diagramPage(pageSrc, { version: VERSION });
const dgPageCheck = checkDiagramPage(dgPage.html);
if (!dgPageCheck.ok) throw new Error(`diagram-page.html: ${dgPageCheck.issues.join('; ')}`);
fs.writeFileSync(path.join(out, 'diagram-page.html'), dgPage.html);
report.push(`diagram-page.html: ${dgPage.diagrams} diagrams, ${(Buffer.byteLength(dgPage.html) / 1024).toFixed(0)} KB, works offline`);
// the catalog of the diagram library: every ready-made diagram that works without a station
const dgLib = readyDiagramsPage({ version: VERSION });
const dgLibCheck = checkDiagramPage(dgLib.html);
if (!dgLibCheck.ok) throw new Error(`diagram-library.html: ${dgLibCheck.issues.join('; ')}`);
fs.writeFileSync(path.join(out, 'diagram-library.html'), dgLib.html);
report.push(`diagram-library.html: ${dgLib.diagrams} ready-made diagrams, ${(Buffer.byteLength(dgLib.html) / 1024).toFixed(0)} KB`);

// one intro page per equipment type: how its parameters shape the grid (pictures and lectures from equipment/)
const introImages = Object.fromEntries(INTRO_TYPES.map((t) => [t, `../equipment/${t}.jpg`]));
let introDiagrams = 0;
for (const t of INTRO_TYPES) {
  const r = equipmentIntro(t, {}, { nav: true, indexHref: 'index.html', image: introImages[t], lectureHref: `../equipment/${t}.html` });
  const c = checkIntro(r.html);
  if (!c.ok) throw new Error(`intro/${t}.html: ${c.issues.join('; ')}`);
  fs.writeFileSync(path.join(out, 'intro', `${t}.html`), r.html);
  introDiagrams += r.diagrams;
}
fs.writeFileSync(path.join(out, 'intro', 'index.html'), introIndex({ images: introImages }));
report.push(`intro/: ${INTRO_TYPES.length} pages + index, ${introDiagrams} interactive diagrams`);

const examples = fs.readdirSync(path.join(root, 'examples')).filter((f) => /^\d+-.*\.html$/.test(f)).map((f) => {
  const html = fs.readFileSync(path.join(root, 'examples', f), 'utf8');
  const t = /<title>([^<]*)<\/title>/.exec(html)?.[1] || f;
  return { href: `../examples/${f}`, title: t.replace(/^power-grid-library\s*·\s*/, '') };
});

const card = (c) => `<a class="card" href="${esc(c.href)}"><div class="thumb"><img src="${esc(c.thumb)}" alt="" loading="lazy" onerror="this.remove()"></div><div class="body"><h3>${esc(c.title)}</h3><p>${esc(c.text)}</p><span class="meta">${esc(c.meta)}</span></div></a>`;
const CATS = { storage: 'Energy storage', conversion: 'Power conversion', transformation: 'Transformers', switching: 'Switchgear and switchyard', protection: 'Grounding and protection', grid: 'Grid connection', auxiliary: 'Auxiliary and DC supply', control: 'Control (EMS)' };
const catName = (c) => CATS[c] || c[0].toUpperCase() + c.slice(1);
const catOrder = (c) => { const i = Object.keys(CATS).indexOf(c); return i < 0 ? 99 : i; };

const index = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>power-grid-library demos</title>
<meta name="description" content="Interactive three.js lectures about battery energy storage stations, made by power-grid-library ${VERSION}.">
<style>
:root{--bg:#0f161a;--card:#172127;--line:#26343c;--text:#e8eef1;--dim:#9db0ba;--accent:#2fbaff}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:1180px;margin:0 auto;padding:40px 24px 64px}
h1{font-size:34px;line-height:1.15;margin:0 0 10px}h2{font-size:21px;margin:44px 0 6px}.lead{color:var(--dim);max-width:760px;margin:0}
.sub{color:var(--dim);margin:0 0 18px}a{color:var(--accent)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:18px}
.card{display:flex;flex-direction:column;background:var(--card);border:1px solid var(--line);border-radius:12px;overflow:hidden;color:inherit;text-decoration:none;transition:border-color .15s,transform .15s}
.card:hover,.card:focus-visible{border-color:var(--accent);transform:translateY(-2px)}
.thumb{aspect-ratio:16/9;background:#1d2a31 linear-gradient(135deg,#1d2a31,#14202a)}.thumb img{width:100%;height:100%;object-fit:cover;display:block}
.body{padding:14px 16px 16px;display:flex;flex-direction:column;gap:6px;flex:1}.body h3{margin:0;font-size:17px}.body p{margin:0;color:var(--dim);font-size:14px;flex:1}
.meta{font-size:13px;color:var(--accent)}
.big{grid-column:span 2}@media(max-width:640px){.big{grid-column:auto}}
.note{margin-top:14px;font-size:14px;color:var(--dim)}ul.ex{columns:2;padding-left:20px;color:var(--dim)}
footer{margin-top:56px;color:var(--dim);font-size:14px;border-top:1px solid var(--line);padding-top:18px}
code{background:#1d2a31;padding:1px 6px;border-radius:5px;font-size:14px}
</style>
</head>
<body>
<main>
<h1>power-grid-library demos</h1>
<p class="lead">Lecture decks made by the library: a live three.js model of a battery energy storage station on every slide, with electrical values from the simulation. Use the arrow keys or the Next button, click the underlined words, the buttons and any equipment, and press <code>N</code> for speaker notes.</p>

<h2>Interactive page: text, buttons and the model</h2>
<p class="sub">The page is built from units of the page component library (text boxes, lists, button rows, captions, live values, step lists). Click a word, a button or a step and the model changes; click the model and the matching words light up.</p>
<div class="grid">
${card({ href: 'interactive-demo.html', title: demoSrc.deck.title, text: 'Explode the PCS, follow the power through it, charge and discharge the IGBT bridge, turn the transformer, walk from cell to grid step by step, open a feeder, start a ground fault, set the state of charge.', meta: `${demo.slides} slides · ${demoCount.links} links · ${demoCount.buttons} buttons · ${demoCount.steps} click steps`, thumb: 'interactive-demo.jpg' }).replace('class="card"', 'class="card big"')}
</div>

<h2>Diagrams</h2>
<p class="sub">From the diagram library: the agent fills in a kind (single-line, P-Q circle, phasor, curve, bars, frequency dip, wave, chart, live trend, block diagram) and binds it to the lecture. Click a breaker in the single-line diagram and it opens in the 3D model; move a slider and the station follows.</p>
<div class="grid">
${card({ href: 'diagram-demo.html', title: dgSrc.deck.title, text: 'The station on one line (its breakers open the model\'s breakers), live power and charge, the P-Q circle with the operating point, the frequency after a power plant trips, a phasor, a day of time shift and the EMS control loop, each beside the live model.', meta: `${dgDemo.slides} slides · ${dgCheck.count} diagrams · ${Object.keys(dgCheck.kinds).length} kinds`, thumb: 'diagram-demo.jpg' }).replace('class="card"', 'class="card big"')}
${card({ href: 'diagram-library.html', title: 'The diagram library', text: 'Every ready-made diagram, grouped by equipment type: one per main parameter and per sub-device, and topics of the station and the grid. An agent uses one by name, { "use": "transformer/losses", "of": "MT" }, and the library fills in that unit\'s numbers.', meta: `${dgLib.diagrams} ready-made diagrams`, thumb: 'diagram-library.jpg' })}
${card({ href: 'diagram-page.html', title: pageSrc.title, text: 'A page of diagrams without 3D, one file that works offline: a feeder with breakers, phasors, the P-Q circle, transformer losses, a fault clearing budget, the frequency dip, harmonics, the EMS loop and a day chart.', meta: `${dgPage.diagrams} diagrams · ${(Buffer.byteLength(dgPage.html) / 1024).toFixed(0)} KB`, thumb: 'diagram-page.jpg' })}
</div>

<h2>Whole stations</h2>
<p class="sub">Each deck was made from one line of text, such as "20 MW / 40 MWh at 138 kV".</p>
<div class="grid">
${stationCards.map((c, i) => card(c).replace('class="card"', i === 0 ? 'class="card big"' : 'class="card"')).join('\n')}
</div>
<h2>How each parameter shapes the grid</h2>
<p class="sub">One illustrated page per equipment type, without 3D: the main parameters and the key parameter of every sub-device, what each does to the power grid, with a diagram and a slider for each.</p>
<div class="grid">
${card({ href: 'intro/index.html', title: 'Equipment intro pages', text: `${INTRO_TYPES.length} pages: loss curves, fault current against uk, the P-Q circle, the grid frequency after a power plant trips (with and without storage), protection curves, time budgets and more.`, meta: `${INTRO_TYPES.length} pages · ${introDiagrams} interactive diagrams`, thumb: 'intro.jpg' }).replace('class="card"', 'class="card big"')}
</div>

<p class="note">Want one file for a lecture without internet? Download <a href="sample-lecture-one-file.html" download>sample-lecture-one-file.html</a> (about 1 MB, everything inside).</p>

${[...groups].sort((a, b) => catOrder(a[0]) - catOrder(b[0])).map(([cat, list]) => `<h2>${esc(catName(cat))}</h2>
<p class="sub">One device in depth: the whole unit, the inside view, the exploded view, then a slide for each sub-device.</p>
<div class="grid">
${list.map(card).join('\n')}
</div>`).join('\n\n')}

<h2>Code examples</h2>
<p class="sub">Small pages that use the library directly (they load three.js from jsDelivr).</p>
<ul class="ex">
${examples.map((e) => `<li><a href="${esc(e.href)}">${esc(e.title)}</a></li>`).join('\n')}
</ul>

<footer>power-grid-library ${VERSION} · MIT license · <a href="https://github.com/oceanszoo/power-grid-mode-library-plugin">source on GitHub</a> · rebuilt with <code>node tools/build-demos.mjs</code></footer>
</main>
</body>
</html>
`;
fs.writeFileSync(path.join(out, 'index.html'), index);
console.log(report.join('\n'));
console.log(`demos/index.html: ${stationCards.length} stations, ${[...groups.values()].flat().length} equipment lectures, ${examples.length} code examples`);
