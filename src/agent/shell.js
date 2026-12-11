/**
 * The HTML file around a deck: data + runtime. Used by the Node exporter and
 * by the deck's own "Save as HTML" button. No DOM or fs here.
 */
const escAttr = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** JSON that is safe inside a <script> element. */
export function scriptJSON(data) {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

/** JavaScript that is safe inside a <script> element. */
export function scriptCode(code) {
  return String(code).replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
}

/**
 * @param {object} o
 * @param {object} o.data      { layout, deck } (or null for an empty deck that asks for JSON)
 * @param {string} [o.runtime] the bundled runtime source (inline mode)
 * @param {string} [o.runtimeSrc] URL of the runtime (cdn mode)
 * @param {string} [o.title]
 * @param {string} [o.description]
 * @param {string} [o.lang]
 */
export function deckShell({ data, runtime, runtimeSrc, title, description, lang }) {
  const t = title || data?.deck?.title || data?.layout?.name || 'Power grid lecture';
  const d = description || data?.layout?.description || 'Interactive lecture with a live 3D model of a power station.';
  const script = runtime ? `<script id="pgl-runtime">${scriptCode(runtime)}</script>` : `<script id="pgl-runtime" src="${escAttr(runtimeSrc)}"></script>`;
  return `<!DOCTYPE html>
<html lang="${escAttr(lang || data?.deck?.lang || 'en')}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${escAttr(t)}</title>
<meta name="description" content="${escAttr(d.slice(0, 300))}">
<meta name="generator" content="power-grid-library">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600;700&family=Barlow+Condensed:wght@500;600&display=swap" rel="stylesheet">
<style>html,body{margin:0;height:100%;background:#0c1114}</style>
</head>
<body>
<noscript>This lecture needs JavaScript and WebGL.</noscript>
<script type="application/json" id="pgl-data">${data ? scriptJSON(data) : 'null'}</script>
${script}
</body>
</html>
`;
}
