// Copies the demo into dist/demo as a self-contained static site:
//   index.html, demo.js, demo.css, src/**, examples/*.html, examples/layouts/*.json
// Usage: node tools/build-demo.mjs
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const out = path.join(root, 'dist/demo');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const copyDir = (from, to, filter = () => true) => {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name);
    const b = path.join(to, e.name);
    if (e.isDirectory()) copyDir(a, b, filter);
    else if (filter(e.name)) fs.copyFileSync(a, b);
  }
};

let html = fs.readFileSync(path.join(root, 'demo/index.html'), 'utf8');
html = html
  .replace('"power-grid-library": "../src/index.js"', '"power-grid-library": "./src/index.js"')
  .replace('data-layouts="../examples/layouts/"', 'data-layouts="examples/layouts/"')
  .replace('data-examples="../examples/"', 'data-examples="examples/"');
fs.writeFileSync(path.join(out, 'index.html'), html);
fs.copyFileSync(path.join(root, 'demo/demo.js'), path.join(out, 'demo.js'));
fs.copyFileSync(path.join(root, 'demo/demo.css'), path.join(out, 'demo.css'));
copyDir(path.join(root, 'src'), path.join(out, 'src'), (n) => n.endsWith('.js'));
copyDir(path.join(root, 'examples'), path.join(out, 'examples'), (n) => n.endsWith('.html') || n.endsWith('.json'));
// in the built site the demo is the root page
// and every example page gets a way back to it
const BACK = '<a href="../index.html" style="position:fixed;right:12px;bottom:12px;z-index:9;font:600 14px/1 Barlow,system-ui,sans-serif;color:#e8eef1;background:rgba(16,23,27,.88);border:1px solid #33434c;border-radius:8px;padding:10px 12px;text-decoration:none">← Back to the demo</a>';
for (const f of fs.readdirSync(path.join(out, 'examples'))) {
  if (!f.endsWith('.html')) continue;
  const file = path.join(out, 'examples', f);
  let page = fs.readFileSync(file, 'utf8');
  if (page.includes('href="../demo/index.html"')) page = page.replace('href="../demo/index.html"', 'href="../index.html"');
  else page = page.replace('<body>', '<body>\n' + BACK);
  fs.writeFileSync(file, page);
}

const list = [];
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(path.join(d, e.name)) : list.push(path.relative(out, path.join(d, e.name))); };
walk(out);
console.log(list.length + ' files in ' + out);
