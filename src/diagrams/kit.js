/**
 * Diagram engine: the drawing half of the diagram library (the third library of
 * power-grid-library, next to the equipment library and the page component
 * library). It turns a diagram spec (plain JSON, see ./registry.js and
 * ./kinds/) into SVG, and wires a figure in a page: slider, live numbers,
 * clicks on nodes, live values from the running station.
 *
 * Self-contained on purpose: no imports and no names from outside the function,
 * so the same code is bundled into the lecture runtime, runs in Node for the
 * self-check (it draws every diagram there too) and goes into a page as text
 * (`(${diagramKit})()`, intro and diagram pages).
 *
 * Formulas are a small safe expression language (no JavaScript is run): numbers,
 * t (horizontal value), x (slider value), s (data series of a chart), + - * / % **,
 * comparisons, && || !, a ? b : c, [lists][i], 'text', and the functions in FUNCS.
 */
export function diagramKit() {
  'use strict';
  const M = Math;
  const SQ3 = M.sqrt(3);

  /* ---------- safe formulas ---------- */

  const FUNCS = {
    sqrt: M.sqrt, cbrt: M.cbrt, exp: M.exp, log: M.log, ln: M.log, log10: M.log10, log2: M.log2, pow: M.pow,
    min: M.min, max: M.max, abs: M.abs, sign: M.sign, round: M.round, floor: M.floor, ceil: M.ceil, trunc: M.trunc,
    sin: M.sin, cos: M.cos, tan: M.tan, asin: M.asin, acos: M.acos, atan: M.atan, atan2: M.atan2,
    sinh: M.sinh, cosh: M.cosh, tanh: M.tanh, hypot: M.hypot,
    clamp: (v, a, b) => M.min(b, M.max(a, v)),
    rad: (d) => (d * M.PI) / 180,
    deg: (r) => (r * 180) / M.PI,
    sind: (d) => M.sin((d * M.PI) / 180),
    cosd: (d) => M.cos((d * M.PI) / 180),
  };
  const CONSTS = { PI: M.PI, E: M.E, SQRT2: M.SQRT2, SQRT3: SQ3, Infinity, true: true, false: false };
  const NAMES = ['t', 'x', 's'];
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  function tokens(src) {
    const out = [];
    const re = /\s+|((?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")|(===|!==|\*\*|<=|>=|==|!=|&&|\|\||[-+*/%<>!?:()[\],.])/y;
    let i = 0;
    while (i < src.length) {
      re.lastIndex = i;
      const m = re.exec(src);
      if (!m) throw new Error(`"${src[i]}" is not allowed in a formula`);
      if (m[1] != null) out.push({ k: 'num', v: parseFloat(m[1]) });
      else if (m[2] != null) out.push({ k: 'id', v: m[2] });
      else if (m[3] != null) out.push({ k: 'str', v: m[3].slice(1, -1).replace(/\\(.)/g, '$1') });
      else if (m[4] != null) out.push({ k: 'op', v: m[4] });
      i = re.lastIndex;
    }
    return out;
  }

  const cache = new Map();
  /**
   * Compiles a formula to a function (t, x, s) → value. Throws a readable error
   * for anything outside the expression language. Numbers pass through.
   */
  function compile(src) {
    if (typeof src === 'number') return () => src;
    if (typeof src === 'boolean') return () => src;
    if (typeof src !== 'string' || !src.trim()) throw new Error('empty formula');
    if (cache.has(src)) return cache.get(src);
    const tk = tokens(src);
    let p = 0;
    const fail = (msg) => new Error(`${msg} (in "${src.length > 80 ? src.slice(0, 77) + '…' : src}")`);
    const isOp = (v) => p < tk.length && tk[p].k === 'op' && tk[p].v === v;
    const eat = (v) => { if (!isOp(v)) throw fail(`"${v}" expected`); p++; };
    const BIN = {
      '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b, '%': (a, b) => a % b,
      '<': (a, b) => a < b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '>=': (a, b) => a >= b,
      '==': (a, b) => a === b, '===': (a, b) => a === b, '!=': (a, b) => a !== b, '!==': (a, b) => a !== b,
    };
    const level = (next, ops) => () => {
      let l = next();
      while (p < tk.length && tk[p].k === 'op' && ops.includes(tk[p].v)) {
        const f = BIN[tk[p].v];
        p++;
        const r = next();
        const L = l;
        l = (t, x, s) => f(L(t, x, s), r(t, x, s));
      }
      return l;
    };
    function expr() {
      const c = or();
      if (!isOp('?')) return c;
      p++;
      const a = expr();
      eat(':');
      const b = expr();
      return (t, x, s) => (c(t, x, s) ? a(t, x, s) : b(t, x, s));
    }
    function or() {
      let l = and();
      while (isOp('||')) { p++; const r = and(); const L = l; l = (t, x, s) => L(t, x, s) || r(t, x, s); }
      return l;
    }
    function and() {
      let l = cmp();
      while (isOp('&&')) { p++; const r = cmp(); const L = l; l = (t, x, s) => L(t, x, s) && r(t, x, s); }
      return l;
    }
    const cmp = level(() => add(), ['<', '<=', '>', '>=', '==', '===', '!=', '!==']);
    const add = level(() => mul(), ['+', '-']);
    const mul = level(() => unary(), ['*', '/', '%']);
    function unary() {
      if (isOp('-')) { p++; const a = unary(); return (t, x, s) => -a(t, x, s); }
      if (isOp('+')) { p++; const a = unary(); return (t, x, s) => +a(t, x, s); }
      if (isOp('!')) { p++; const a = unary(); return (t, x, s) => !a(t, x, s); }
      return pow();
    }
    function pow() {
      const b = post();
      if (!isOp('**')) return b;
      p++;
      const e = unary();
      return (t, x, s) => b(t, x, s) ** e(t, x, s);
    }
    function post() {
      let v = prim();
      for (;;) {
        if (isOp('[')) {
          p++;
          const k = expr();
          eat(']');
          const V = v;
          v = (t, x, s) => {
            const a = V(t, x, s);
            const i = k(t, x, s);
            if (Array.isArray(a) || typeof a === 'string') return Number.isInteger(i) ? a[i] : undefined;
            return a && typeof a === 'object' && typeof i === 'string' && own(a, i) ? a[i] : undefined;
          };
        } else if (isOp('.')) {
          p++;
          const id = tk[p];
          if (!id || id.k !== 'id') throw fail('a name is expected after "."');
          p++;
          const V = v;
          const name = id.v;
          if (name === 'length') v = (t, x, s) => { const a = V(t, x, s); return Array.isArray(a) || typeof a === 'string' ? a.length : undefined; };
          else if (V._series) v = (t, x, s) => { const a = V(t, x, s); return a && own(a, name) ? a[name] : undefined; };
          else throw fail(`".${name}" can only follow s (a data series: s.price) or end in .length`);
        } else if (isOp('(')) throw fail('only the listed functions can be called');
        else return v;
      }
    }
    function prim() {
      const k = tk[p];
      if (!k) throw fail('the formula ends too early');
      if (k.k === 'num' || k.k === 'str') { p++; const val = k.v; return () => val; }
      if (k.k === 'op' && k.v === '(') { p++; const e = expr(); eat(')'); return e; }
      if (k.k === 'op' && k.v === '[') {
        p++;
        const items = [];
        if (!isOp(']')) for (;;) { items.push(expr()); if (isOp(',')) { p++; continue; } break; }
        eat(']');
        return (t, x, s) => items.map((f) => f(t, x, s));
      }
      if (k.k === 'id') {
        p++;
        if (isOp('(')) {
          if (!own(FUNCS, k.v)) throw fail(`"${k.v}" is not a function of the formula language (${Object.keys(FUNCS).join(', ')})`);
          const f = FUNCS[k.v];
          p++;
          const args = [];
          if (!isOp(')')) for (;;) { args.push(expr()); if (isOp(',')) { p++; continue; } break; }
          eat(')');
          const [a0, a1, a2] = args;
          if (args.length === 1) return (t, x, s) => f(a0(t, x, s));
          if (args.length === 2) return (t, x, s) => f(a0(t, x, s), a1(t, x, s));
          if (args.length === 3) return (t, x, s) => f(a0(t, x, s), a1(t, x, s), a2(t, x, s));
          return (t, x, s) => f(...args.map((a) => a(t, x, s)));
        }
        if (k.v === 't') return (t) => t;
        if (k.v === 'x') return (t, x) => x;
        if (k.v === 's') { const g = (t, x, s) => s || {}; g._series = true; return g; }
        if (own(CONSTS, k.v)) { const val = CONSTS[k.v]; return () => val; }
        throw fail(`unknown name "${k.v}" (names: ${NAMES.join(', ')}, ${Object.keys(CONSTS).join(', ')}; functions: ${Object.keys(FUNCS).join(', ')})`);
      }
      throw fail(`"${k.v}" is not expected here`);
    }
    const f = expr();
    if (p < tk.length) throw fail(`"${tk[p].v}" is not expected here`);
    if (cache.size > 4000) cache.clear();
    cache.set(src, f);
    return f;
  }
  /** Evaluates a formula once. */
  const evaluate = (src, t = 0, x = 0, s = null) => compile(src)(t, x, s);
  const fn = compile;

  /* ---------- helpers ---------- */

  const COLORS = ['lv', 'mv', 'hv', 'dc', 'data', 'dis', 'chg', 'bad', 'ok', 'mute', 'ink', 'acc'];
  const ORDER = ['lv', 'dc', 'mv', 'data', 'hv'];
  const nf = (v, d = 1) => (typeof v === 'string' ? v : typeof v === 'boolean' ? (v ? 'yes' : 'no') : !Number.isFinite(v) ? '–' : (M.abs(v) < 0.5 * M.pow(10, -d) ? 0 : Number(v)).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })); // no "-0.00"
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const C = (c) => (!c ? 'var(--lv)' : c[0] === '#' ? c : `var(--${c})`);
  const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : '0');
  const nice = (r) => {
    const e = M.pow(10, M.floor(M.log10(r)));
    const f = r / e;
    return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * e;
  };
  const tickLabel = (v) => {
    const a = M.abs(v);
    if (a === 0) return '0';
    if (a >= 10000) return nf(v, 0);
    if (a >= 1) return String(+v.toFixed(2));
    return String(+v.toPrecision(2));
  };
  /** Labels of a list of ticks, with as many decimals as it takes to tell them apart (50, 50.05, 50.1). */
  function tickTexts(vals) {
    let out = vals.map(tickLabel);
    for (let d = 1; d <= 6 && new Set(out).size < out.length; d++) out = vals.map((v) => (v === 0 ? '0' : String(+v.toFixed(d))));
    return out;
  }
  function ticks(a, b, log, n) {
    const out = [];
    if (log) {
      for (let e = M.floor(M.log10(a)); e <= M.ceil(M.log10(b)); e++) {
        for (const m of [1, 2, 5]) {
          const v = m * M.pow(10, e);
          if (v >= a * 0.999 && v <= b * 1.001) out.push(v);
        }
      }
      return out.length > 9 ? out.filter((v) => /^1/.test(v.toExponential())) : out;
    }
    if (!(b > a)) return [a];
    const step = nice((b - a) / n);
    for (let v = M.ceil(a / step) * step; v <= b + step * 1e-9; v += step) out.push(+v.toPrecision(12));
    return out;
  }
  function scale(a, b, r0, r1, log) {
    if (log) {
      const la = M.log10(a);
      const lb = M.log10(b);
      return (v) => r0 + ((M.log10(M.max(v, a * 1e-3)) - la) / (lb - la)) * (r1 - r0);
    }
    return (v) => r0 + ((v - a) / (b - a || 1)) * (r1 - r0);
  }
  const samples = (a, b, log, n) => Array.from({ length: n + 1 }, (_, i) => (log ? a * M.pow(b / a, i / n) : a + ((b - a) * i) / n));
  /** The slider of a diagram ({ min, max, step, value, … }) or null. */
  function sliderOf(d) {
    if (!d || !d.x || typeof d.x !== 'object') {
      if (d && d.kind === 'chart' && d.x === true) return { label: 'Point', min: 0, max: M.max(1, chartLength(d) - 1), step: 1, value: 0, d: 0, index: true };
      return null;
    }
    if (d.kind === 'chart') {
      const n = chartLength(d);
      return { label: 'Point', ...d.x, min: 0, max: M.max(1, n - 1), step: 1, value: M.min(n - 1, M.max(0, M.round(d.x.value ?? 0))), d: 0, index: true };
    }
    return d.x;
  }
  const sliderValues = (s) => (s ? samples(s.min, s.max, s.log, 6) : [0]);
  let mctx;
  const tw = (str, px = 14, wt = 400) => {
    if (mctx === undefined) {
      try { mctx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null; } catch (e) { mctx = null; }
    }
    if (!mctx) return String(str).length * px * (wt >= 600 ? 0.56 : 0.52);
    mctx.font = `${wt} ${px}px Barlow,"Segoe UI",system-ui,sans-serif`;
    return mctx.measureText(String(str)).width;
  };
  const text = (x, y, s, o = {}) => `<text x="${f1(x)}" y="${f1(y)}"${o.anchor ? ` text-anchor="${o.anchor}"` : ''} class="${o.cls || 'tl'}"${o.color ? ` style="fill:${C(o.color)}"` : ''}>${esc(s)}</text>`;
  /** A direct label in ink with a short line in the series colour before it (identity is never colour alone). */
  const keyLabel = (x, y, s, color, o = {}) => {
    const w = tw(s, 14, 700);
    const x0 = o.anchor === 'end' ? x - w - 20 : x;
    return `<line x1="${f1(x0)}" x2="${f1(x0 + 14)}" y1="${f1(y - 5)}" y2="${f1(y - 5)}" class="key" style="stroke:${C(color)}"${o.dash ? ' stroke-dasharray="4 3"' : ''}/>` + text(x0 + 18, y, s, { cls: 'tlab' });
  };
  /** Wraps drawn elements in a clickable group when the element has an action (or is local, like a breaker). */
  const hit = (env, el, inner, label, extra = '') => {
    const key = env && env.key ? env.key(el) : null;
    if (key == null && !extra) return inner;
    return `<g class="hit${extra ? ' ' + extra : ''}"${key != null ? ` data-pgl-do="${esc(key)}"` : ''} role="button" tabindex="0" aria-label="${esc(label || '')}">${inner}</g>`;
  };
  const markOf = (st, el, k) => !!(st.mark != null && el && ((el.id != null && String(el.id) === String(st.mark)) || String(k) === String(st.mark)));
  const anyMark = (st, list) => st.mark != null && (list || []).some((el, k) => markOf(st, el, k));
  const num = (v) => (typeof v === 'number' ? v : Number(v));
  // per-spec caches (ranges, ids), kept out of the spec so it stays plain JSON
  const memos = new WeakMap();
  const memo = (d) => { let m = memos.get(d); if (!m) memos.set(d, (m = {})); return m; };

  /* ---------- curve: lines over an axis ---------- */

  function yRange(d, ax) {
    const c = memo(d);
    if (c.yr) return c.yr;
    const ys = [];
    for (const x of sliderValues(sliderOf(d))) {
      for (const l of d.lines || []) for (const t of samples(ax.min, ax.max, ax.log, 40)) ys.push(fn(l.f)(t, x));
    }
    for (const m of d.hmarks || []) ys.push(m.v);
    const ok = ys.filter((v) => Number.isFinite(v) && (!d.y.log || v > 0));
    if (!ok.length) ok.push(0, 1);
    let lo = d.y.min ?? M.min(0, ...ok);
    let hi = d.y.max ?? M.max(...ok) * (d.y.log ? 2 : 1.08);
    if (d.y.log) lo = d.y.min ?? M.max(M.min(...ok), hi / 1e4);
    if (!(hi > lo)) hi = lo + 1;
    c.yr = [lo, hi];
    return c.yr;
  }
  function axes(P, W, H, sx, sy, xr, yr, xl, yl, yLog, xLog) {
    let s = '';
    const yt = ticks(yr[0], yr[1], yLog, M.max(3, M.round(H / 60)));
    const yl0 = tickTexts(yt);
    yt.forEach((v, i) => {
      const y = sy(v);
      s += `<line x1="${P.l}" x2="${W - P.r}" y1="${f1(y)}" y2="${f1(y)}" class="grid"/>` + text(P.l - 6, y + 4, yl0[i], { anchor: 'end' });
    });
    const xt = ticks(xr[0], xr[1], xLog, M.max(3, M.round(W / 90)));
    const xl0 = tickTexts(xt);
    xt.forEach((v, i) => {
      const xx = sx(v);
      s += `<line x1="${f1(xx)}" x2="${f1(xx)}" y1="${P.t}" y2="${H - P.b}" class="grid"/>` + text(xx, H - P.b + 16, xl0[i], { anchor: 'middle' });
    });
    s += text((P.l + W - P.r) / 2, H - 4, xl, { anchor: 'middle', cls: 'ta' });
    s += `<text transform="translate(12 ${f1((P.t + H - P.b) / 2)}) rotate(-90)" text-anchor="middle" class="ta">${esc(yl)}</text>`;
    return s;
  }
  const axisLabel = (a) => (a ? a.label + (a.unit ? ` (${a.unit})` : '') : '');
  function curve(d, st, W, H, env) {
    const x = st.x;
    const ax = d.axis || d.x;
    const P = { l: 52, r: 12, t: 12, b: 38 };
    const [y0, y1] = yRange(d, ax);
    const sx = scale(ax.min, ax.max, P.l, W - P.r, ax.log);
    const sy = scale(y0, y1, H - P.b, P.t, d.y.log);
    let s = '';
    for (const z of d.zones || []) {
      const ya = sy(M.min(y1, z.y1 ?? y1));
      const yb = sy(M.max(y0, z.y0 ?? y0));
      s += `<rect x="${P.l}" y="${f1(ya)}" width="${W - P.l - P.r}" height="${f1(M.max(0, yb - ya))}" style="fill:${C(z.color || 'bad')}" opacity=".1"/>`;
      if (z.label) s += text(W - P.r - 4, ya + 13, z.label, { anchor: 'end', cls: 'tz' });
    }
    s += axes(P, W, H, sx, sy, [ax.min, ax.max], [y0, y1], axisLabel(ax), axisLabel(d.y), d.y.log, ax.log);
    for (const m of d.hmarks || []) {
      if (m.v < y0 || m.v > y1) continue;
      const y = sy(m.v);
      s += `<line x1="${P.l}" x2="${W - P.r}" y1="${f1(y)}" y2="${f1(y)}" class="lim" style="stroke:${C(m.color || 'bad')}"/>` + text(W - P.r - 4, y - 5, m.label, { anchor: 'end', cls: 'tm' });
    }
    for (const m of d.vmarks || []) {
      const v = fn(m.v)(0, x);
      if (!(v >= ax.min && v <= ax.max)) continue;
      const xx = sx(v);
      s += `<line x1="${f1(xx)}" x2="${f1(xx)}" y1="${P.t}" y2="${H - P.b}" class="lim" style="stroke:${C(m.color || 'mute')}"/>` + text(xx + 4, P.t + 12, m.label, { cls: 'tm', anchor: xx > W * 0.7 ? 'end' : 'start' });
    }
    const ts = samples(ax.min, ax.max, ax.log, M.min(400, M.max(120, M.round(W / 2))));
    const marked = anyMark(st, d.lines);
    (d.lines || []).forEach((l, k) => {
      const f = fn(l.f);
      const color = l.color || ORDER[k % 5];
      let path = '';
      let pen = false;
      let last = null;
      for (const t of ts) {
        const v = f(t, x);
        if (!Number.isFinite(v) || (d.y.log && (v < y0 / 1.2 || v > y1 * 1.2))) { pen = false; continue; }
        const yy = M.max(P.t - 2, M.min(H - P.b + 2, sy(v)));
        path += (pen ? 'L' : 'M') + f1(sx(t)) + ' ' + f1(yy);
        pen = true;
        last = [sx(t), yy];
      }
      const on = markOf(st, l, k);
      let g = `<path d="${path}" class="ln${l.dash ? ' dash' : ''}${on ? ' on' : marked ? ' dim' : ''}" style="stroke:${C(color)}"/>`;
      if (env && env.key && env.key(l) != null) g += `<path d="${path}" class="hitline"/>`;
      if (l.label) {
        const t = l.at != null ? l.at : ax.log ? ax.min * M.pow(ax.max / ax.min, 0.62 + 0.08 * k) : ax.min + (ax.max - ax.min) * (0.62 + 0.08 * k);
        const v = f(t, x);
        if (Number.isFinite(v) && v >= y0 && v <= y1) g += keyLabel(sx(t) + 4, sy(v) - 7, l.label, color, { anchor: sx(t) > W * 0.78 ? 'end' : 'start', dash: l.dash });
        else if (last) g += keyLabel(last[0] - 4, last[1] - 7, l.label, color, { anchor: 'end', dash: l.dash });
      }
      s += hit(env, l, g, l.label);
    });
    const mt = d.axis ? (d.at != null ? fn(d.at)(0, x) : null) : x;
    if (mt != null && mt >= ax.min && mt <= ax.max) {
      const xx = sx(mt);
      s += `<line x1="${f1(xx)}" x2="${f1(xx)}" y1="${P.t}" y2="${H - P.b}" class="mark"/>`;
      (d.lines || []).forEach((l, k) => {
        if (l.dot === false) return;
        const v = fn(l.f)(mt, x);
        if (Number.isFinite(v) && v >= y0 && v <= y1) s += `<circle cx="${f1(xx)}" cy="${f1(sy(v))}" r="5" class="dot" style="fill:${C(l.color || ORDER[k % 5])}"/>`;
      });
    }
    return { svg: s, h: H };
  }

  /* ---------- bars: horizontal bars or one stacked time budget ---------- */

  function barMax(d) {
    const c = memo(d);
    if (c.max) return c.max;
    let m = d.max ?? 0;
    if (d.max == null) {
      for (const x of sliderValues(sliderOf(d))) {
        const vals = (d.items || []).map((it) => fn(it.f)(0, x)).filter(Number.isFinite);
        if (vals.length) m = M.max(m, d.stack ? vals.reduce((a, b) => a + b, 0) : M.max(...vals));
      }
      for (const l of d.limits || []) m = M.max(m, fn(l.v)(0, d.x ? d.x.value : 0));
      m *= 1.08;
    }
    c.max = m || 1;
    return c.max;
  }
  function bars(d, st, W, H, env) {
    const x = st.x;
    const max = barMax(d);
    const items = d.items || [];
    const marked = anyMark(st, items);
    let s = '';
    const limitsSVG = (h) => {
      let o = '';
      for (const l of d.limits || []) {
        const v = fn(l.v)(0, x);
        if (!(v <= max)) continue;
        const xx = sxG(v);
        o += `<line x1="${f1(xx)}" x2="${f1(xx)}" y1="14" y2="${h - 8}" class="lim" style="stroke:${C(l.color || 'bad')}"/>` + text(xx + 4, 12, l.label, { cls: 'tm', anchor: xx > W * 0.7 ? 'end' : 'start' });
      }
      return o;
    };
    let sxG;
    if (d.stack) {
      // a time budget: one row per step, each bar starts where the previous one ended
      const need = M.max(tw('Total', 14, 700), ...items.map((it) => tw(it.label, 14, 700))) + 6;
      const side = need <= W * 0.42;
      const lw = side ? M.max(60, need) : 0;
      const L = side ? lw + 10 : 4;
      const R = W - 78;
      const sx = scale(0, max, L, R);
      sxG = sx;
      const rowH = side ? 30 : 46;
      const off = side ? 0 : 16;
      const h = (items.length + 1) * rowH + 34;
      const label = (y, str, cls) => (side ? text(lw, y + 15, str, { anchor: 'end', cls }) : text(L, y + 12, str, { cls }));
      let acc = 0;
      items.forEach((it, k) => {
        const v = M.max(0, fn(it.f)(0, x));
        const y = 24 + k * rowH;
        const a = sx(acc);
        const b = M.max(a + 3, sx(M.min(max, acc + v)));
        const hi = it.hi ? fn(it.hi)(0, x) : false;
        const on = markOf(st, it, k);
        const g = label(y, it.label, hi || on ? 'tb hi' : 'tb')
          + `<rect x="${f1(a)}" y="${y + 3 + off}" width="${f1(b - a)}" height="18" rx="3" class="bar${on ? ' on' : marked ? ' dim' : ''}" style="fill:${C(it.color || ['lv', 'mv', 'dc', 'data', 'hv'][k % 5])}"/>`
          + text(b + 6, y + 17 + off, `${nf(v, d.d ?? 0)} ${d.unit || ''}`, { cls: 'tv' });
        s += hit(env, it, g, it.label);
        acc += v;
      });
      const yt = 24 + items.length * rowH;
      s += `<line x1="${L}" x2="${R}" y1="${yt - 3}" y2="${yt - 3}" class="grid"/>`;
      s += label(yt + 1, 'Total', 'tb hi');
      s += `<rect x="${L}" y="${yt + 3 + off}" width="${f1(M.max(3, sx(M.min(max, acc)) - L))}" height="18" rx="3" style="fill:var(--ink)" opacity=".85"/>`;
      s += text(sx(M.min(max, acc)) + 6, yt + 18 + off, `${nf(acc, d.d ?? 0)} ${d.unit || ''}`, { cls: 'tv' });
      s += limitsSVG(h);
      return { svg: s, h };
    }
    const need = M.max(0, ...items.map((it) => tw(it.label, 14, 700))) + 6;
    const side = need <= W * 0.42;
    const lw = side ? M.max(60, need) : 0;
    const L = side ? lw + 8 : 4;
    const R = W - 74;
    const sx = scale(0, max, L, R);
    sxG = sx;
    const rowH = side ? 34 : 50;
    const off = side ? 0 : 16;
    const h = items.length * rowH + 30;
    items.forEach((it, k) => {
      const v = fn(it.f)(0, x);
      const y = 22 + k * rowH;
      const hi = it.hi ? fn(it.hi)(0, x) : false;
      const on = markOf(st, it, k);
      const dim = on ? false : marked || (items.some((q) => q.hi) && !hi);
      const g = (side ? text(lw, y + 15, it.label, { anchor: 'end', cls: hi || on ? 'tb hi' : 'tb' }) : text(L, y + 12, it.label, { cls: hi || on ? 'tb hi' : 'tb' }))
        + `<rect x="${L}" y="${y + 3 + off}" width="${f1(M.max(0, sx(M.max(0, M.min(v, max))) - L))}" height="20" rx="3" class="bar${on ? ' on' : ''}" style="fill:${C(it.color || 'lv')}" opacity="${dim ? 0.45 : 1}"/>`
        + text(sx(M.max(0, M.min(v, max))) + 6, y + 18 + off, `${nf(v, d.d ?? 0)} ${d.unit || ''}`, { cls: 'tv' });
      s += hit(env, it, g, it.label);
    });
    s += limitsSVG(h);
    return { svg: s, h };
  }

  /* ---------- P-Q capability circle ---------- */

  function pq(d, st, W, H) {
    const x = st.x;
    const S = num(d.S);
    const pm = d.Pmax ?? S;
    const r = M.max(40, M.min(W - 120, H - 70) / 2);
    const cx = W / 2;
    const cy = H / 2 - 4;
    const k = r / S;
    // parts that "mark:<id>:<part>" can highlight: circle, area, p (the slider's P), now (live point)
    const mk = (id) => (st.mark == null ? '' : String(st.mark) === id ? ' on' : ' dim');
    let s = `<line x1="${f1(cx - r - 30)}" x2="${f1(cx + r + 30)}" y1="${f1(cy)}" y2="${f1(cy)}" class="axis"/><line x1="${f1(cx)}" x2="${f1(cx)}" y1="${f1(cy - r - 22)}" y2="${f1(cy + r + 22)}" class="axis"/>`;
    s += `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(r)}" class="pqc${mk('circle')}"/>`;
    const a = M.min(1, pm / S);
    const yq = M.sqrt(1 - a * a) * r;
    s += `<path d="M${f1(cx - a * r)} ${f1(cy - yq)} A${f1(r)} ${f1(r)} 0 0 1 ${f1(cx + a * r)} ${f1(cy - yq)} L${f1(cx + a * r)} ${f1(cy + yq)} A${f1(r)} ${f1(r)} 0 0 1 ${f1(cx - a * r)} ${f1(cy + yq)} Z" class="pqa${mk('area')}"/>`;
    if (pm < S) for (const sg of [-1, 1]) s += `<line x1="${f1(cx + sg * a * r)}" x2="${f1(cx + sg * a * r)}" y1="${f1(cy - yq)}" y2="${f1(cy + yq)}" class="lim${mk('area')}" style="stroke:var(--dis)"/>`;
    if (d.x) {
      const qx = M.sqrt(M.max(0, S * S - x * x));
      const px = cx + x * k;
      s += `<g class="pqp${mk('p')}"><line x1="${f1(px)}" x2="${f1(px)}" y1="${f1(cy - qx * k)}" y2="${f1(cy + qx * k)}" class="pqline"/>`;
      s += `<circle cx="${f1(px)}" cy="${f1(cy - qx * k)}" r="5" class="dot" style="fill:var(--mv)"/><circle cx="${f1(px)}" cy="${f1(cy + qx * k)}" r="5" class="dot" style="fill:var(--mv)"/><circle cx="${f1(px)}" cy="${f1(cy)}" r="6" class="dot" style="fill:var(--dc)"/></g>`;
    }
    const lv = st.live;
    if (d.live && lv && Number.isFinite(lv.P) && Number.isFinite(lv.Q)) {
      const lx = cx + M.max(-1.2, M.min(1.2, lv.P / S)) * r;
      const ly = cy - M.max(-1.2, M.min(1.2, lv.Q / S)) * r;
      s += `<g class="pqn${mk('now')}"><line x1="${f1(cx)}" y1="${f1(cy)}" x2="${f1(lx)}" y2="${f1(ly)}" class="pqlive"/><circle cx="${f1(lx)}" cy="${f1(ly)}" r="7" class="dot live" style="fill:var(--data)"/>`;
      s += text(lx + 10, ly - 10, `now ${nf(lv.P, 2)} MW, ${nf(lv.Q, 2)} Mvar`, { cls: 'tm' }) + '</g>';
    }
    s += text(cx + r + 30, cy + 18, 'discharge P →', { anchor: 'end', cls: 'ta' }) + text(cx - r - 30, cy + 18, '← charge P', { cls: 'ta' });
    const narrow = W < 480;
    s += text(cx + 8, cy - r - 10, narrow ? '+Q gives' : '+Q gives reactive power', { cls: 'ta' }) + text(cx + 8, cy + r + 20, narrow ? '−Q absorbs' : '−Q absorbs reactive power', { cls: 'ta' });
    s += text(cx + r * 0.72 + 6, cy - r * 0.72 - 6, `S = ${nf(S, 2)} ${d.unit || 'MVA'}`, { cls: 'tm' });
    return { svg: s, h: H, vals: { S, Pmax: pm, Qleft: d.x ? M.sqrt(M.max(0, S * S - x * x)) : NaN } };
  }

  /* ---------- frequency after a loss of generation ---------- */

  const NADIR = { f0: 60, dP: 0.08, H: 3, D: 1, R: 0.05, Tg: 8, Pb: 0.03, ramp: 0.25, tEnd: 20, ufls: 59.3 };
  /** Swing equation with a governor: [t, f] points; the storage answers after `delay` s (null: no storage). */
  function simNadir(d0, delay) {
    const d = { ...NADIR, ...d0 };
    const dt = 0.01;
    let f = 0;
    let pg = 0;
    const out = [];
    for (let t = 0; t <= d.tEnd + 1e-9; t += dt) {
      const pb = delay == null || t < delay ? 0 : d.Pb * M.min(1, (t - delay) / d.ramp);
      out.push([t, d.f0 * (1 + f)]);
      const dP = t >= 0.5 ? d.dP : 0;
      pg += ((t >= 0.5 ? -f / d.R : 0) - pg) * (dt / d.Tg);
      f += ((-dP + pg + pb - d.D * f) / (2 * d.H)) * dt;
    }
    return out;
  }
  function nadir(d0, st, W, H) {
    const d = { ...NADIR, ...d0 };
    const a = simNadir(d, null);
    const b = simNadir(d, 0.5 + st.x);
    const lo = M.min(...a.map((p) => p[1]), d.ufls ?? Infinity) - 0.05;
    const hi = M.max(d.f0 + 0.05, ...a.map((p) => p[1] + 0.03), ...b.map((p) => p[1] + 0.03)); // the governor's overshoot stays on the board
    const P = { l: 52, r: 12, t: 12, b: 38 };
    const sx = scale(0, d.tEnd, P.l, W - P.r);
    const sy = scale(lo, hi, H - P.b, P.t);
    let s = '';
    for (const v of ticks(lo, hi, false, 4)) s += `<line x1="${P.l}" x2="${W - P.r}" y1="${f1(sy(v))}" y2="${f1(sy(v))}" class="grid"/>` + text(P.l - 6, sy(v) + 4, v.toFixed(2), { anchor: 'end' });
    for (const v of ticks(0, d.tEnd, false, 5)) s += text(sx(v), H - P.b + 16, tickLabel(v), { anchor: 'middle' });
    s += text((P.l + W - P.r) / 2, H - 4, 'Time after the loss of a power plant (s)', { anchor: 'middle', cls: 'ta' });
    s += `<text transform="translate(12 ${f1((P.t + H - P.b) / 2)}) rotate(-90)" text-anchor="middle" class="ta">Frequency (Hz)</text>`;
    if (d.ufls) s += `<line x1="${P.l}" x2="${W - P.r}" y1="${f1(sy(d.ufls))}" y2="${f1(sy(d.ufls))}" class="lim" style="stroke:var(--bad)"/>` + text(W - P.r - 4, sy(d.ufls) - 5, `${d.ufls} Hz: first load shedding stage`, { anchor: 'end', cls: 'tm' });
    const path = (pts) => pts.filter((_, i) => i % 3 === 0).map((p, i) => (i ? 'L' : 'M') + f1(sx(p[0])) + ' ' + f1(sy(p[1]))).join('');
    s += `<path d="${path(a)}" class="ln dash" style="stroke:var(--mute)"/><path d="${path(b)}" class="ln" style="stroke:var(--data)"/>`;
    const na = a.reduce((m, p) => (p[1] < m[1] ? p : m));
    const nb = b.reduce((m, p) => (p[1] < m[1] ? p : m));
    s += `<circle cx="${f1(sx(na[0]))}" cy="${f1(sy(na[1]))}" r="5" class="dot" style="fill:var(--mute)"/><circle cx="${f1(sx(nb[0]))}" cy="${f1(sy(nb[1]))}" r="5" class="dot" style="fill:var(--data)"/>`;
    s += keyLabel(sx(na[0]) + 8, sy(na[1]) + 16, 'without storage', 'mute', { dash: true }) + keyLabel(sx(nb[0]) + 8, sy(nb[1]) - 8, 'with storage', 'data');
    return { svg: s, h: H, vals: { nadirWith: nb[1], nadirWithout: na[1], gain: (nb[1] - na[1]) * 1000, rocof: (a[60][1] - a[51][1]) / 0.09 } };
  }

  /* ---------- sampling a distorted wave ---------- */

  function wave(d, st, W, H0) {
    const x = st.x;
    const H = d.h || st.fill || 220;
    const P = { l: 40, r: 10, t: 10, b: 34 };
    const T = d.ms || 40;
    const sig = (ms) => {
      const w = (2 * M.PI * (d.hz || 60) * ms) / 1000;
      let v = M.sin(w);
      for (const [n, a] of d.harm || []) v += a * M.sin(n * w);
      if (d.spike && ms > d.spike[0]) v += d.spike[1] * M.exp(-(ms - d.spike[0]) / 0.6) * M.sin(2 * M.PI * 2.2 * (ms - d.spike[0]));
      return v;
    };
    const sx = scale(0, T, P.l, W - P.r);
    const sy = scale(-1.8, 1.8, H - P.b, P.t);
    let s = `<line x1="${P.l}" x2="${W - P.r}" y1="${f1(sy(0))}" y2="${f1(sy(0))}" class="axis"/>`;
    for (const v of ticks(0, T, false, 4)) s += text(sx(v), H - P.b + 16, tickLabel(v), { anchor: 'middle' });
    s += text((P.l + W - P.r) / 2, H - 4, 'Time (ms)', { anchor: 'middle', cls: 'ta' });
    let p = '';
    for (let i = 0; i <= 600; i++) {
      const ms = (T * i) / 600;
      p += (i ? 'L' : 'M') + f1(sx(ms)) + ' ' + f1(sy(sig(ms)));
    }
    s += `<path d="${p}" class="ln thin" style="stroke:var(--mute)"/>`;
    const step = 1000 / M.max(1e-6, x);
    let q = '';
    let dots = '';
    let i = 0;
    for (let ms = 0; ms <= T + 1e-9 && i < 5000; ms += step, i++) {
      q += (i ? 'L' : 'M') + f1(sx(ms)) + ' ' + f1(sy(sig(ms)));
      if (step * (W / T) > 5) dots += `<circle cx="${f1(sx(ms))}" cy="${f1(sy(sig(ms)))}" r="3" class="dot" style="fill:var(--lv)"/>`;
    }
    s += `<path d="${q}" class="ln" style="stroke:var(--lv)"/>` + dots;
    s += text(W - P.r - 4, P.t + 12, 'grey: the real wave · blue: what the recorder stores', { anchor: 'end', cls: 'tm' });
    return { svg: s, h: H };
  }

  /* ---------- phasor diagram ---------- */

  function vectors(d, x) {
    const out = [];
    const by = {};
    const list = d.vectors || [];
    // a vector may start at the tip of another one ("from"): resolve in a few passes
    const done = new Set();
    for (let pass = 0; pass < 4 && done.size < list.length; pass++) {
      list.forEach((v, k) => {
        if (done.has(k)) return;
        const base = v.from != null ? by[v.from] : null;
        if (v.from != null && !base) return;
        const m = num(fn(v.mag)(0, x));
        const a = (num(fn(v.angle ?? 0)(0, x)) * M.PI) / 180;
        const ox = base ? base.ex : 0;
        const oy = base ? base.ey : 0;
        const r = { v, k, m, a, ox, oy, ex: ox + m * M.cos(a), ey: oy + m * M.sin(a) };
        out[k] = r;
        if (v.id != null) by[v.id] = r;
        done.add(k);
      });
    }
    return out.filter(Boolean);
  }
  function phasorExtent(d) {
    const c = memo(d);
    if (c.R) return c.R;
    let R = 0;
    for (const x of sliderValues(sliderOf(d))) {
      for (const r of vectors(d, x)) R = M.max(R, M.hypot(r.ex, r.ey), M.hypot(r.ox, r.oy), M.abs(r.m));
    }
    c.R = d.max || (R > 0 && Number.isFinite(R) ? R * 1.12 : 1);
    return c.R;
  }
  const arrow = (x1, y1, x2, y2, color, cls = '', dash = false) => {
    const a = M.atan2(y2 - y1, x2 - x1);
    const L = M.hypot(x2 - x1, y2 - y1);
    const h = M.min(12, L * 0.45);
    const bx = x2 - h * M.cos(a);
    const by = y2 - h * M.sin(a);
    const w = h * 0.45;
    return `<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(bx)}" y2="${f1(by)}" class="ph${cls}"${dash ? ' stroke-dasharray="6 4"' : ''} style="stroke:${C(color)}"/>`
      + `<path d="M${f1(x2)} ${f1(y2)}L${f1(bx - w * M.sin(a))} ${f1(by + w * M.cos(a))}L${f1(bx + w * M.sin(a))} ${f1(by - w * M.cos(a))}Z" class="phh${cls}" style="fill:${C(color)}"/>`;
  };
  function phasor(d, st, W, H0, env) {
    const x = st.x;
    const withWaves = !!d.waves && W >= 460;
    const H = d.h || st.fill || M.max(260, M.min(400, (withWaves ? W * 0.5 : W) * 0.72));
    const side = withWaves ? M.min(H, W * 0.5) : M.min(W, H);
    const cx = withWaves ? side / 2 + 4 : W / 2;
    const cy = H / 2;
    const R = phasorExtent(d);
    const r = side / 2 - 34;
    const k = r / R;
    const vs = vectors(d, x);
    const marked = anyMark(st, d.vectors);
    let s = '';
    for (const g of ticks(0, R, false, 3).filter((v) => v > 0 && v <= R)) s += `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(g * k)}" class="grid" fill="none"/>`;
    s += `<line x1="${f1(cx - r - 14)}" x2="${f1(cx + r + 14)}" y1="${f1(cy)}" y2="${f1(cy)}" class="axis"/><line x1="${f1(cx)}" x2="${f1(cx)}" y1="${f1(cy - r - 14)}" y2="${f1(cy + r + 14)}" class="axis"/>`;
    s += text(cx + r + 14, cy + 17, d.re || 'Re', { anchor: 'end', cls: 'ta' }) + text(cx + 6, cy - r - 4, d.im || 'Im (+j)', { cls: 'ta' });
    for (const a of d.arcs || []) {
      const A = vs.find((q) => q.v.id === a.from);
      const B = vs.find((q) => q.v.id === a.to);
      if (!A || !B) continue;
      const rr = 30 + (d.arcs.indexOf(a) * 14);
      let a0 = -A.a;
      let a1 = -B.a;
      const sweep = ((a1 - a0) % (2 * M.PI) + 3 * M.PI) % (2 * M.PI) - M.PI;
      a1 = a0 + sweep;
      const p0 = [cx + rr * M.cos(a0), cy + rr * M.sin(a0)];
      const p1 = [cx + rr * M.cos(a1), cy + rr * M.sin(a1)];
      s += `<path d="M${f1(p0[0])} ${f1(p0[1])}A${rr} ${rr} 0 0 ${sweep > 0 ? 1 : 0} ${f1(p1[0])} ${f1(p1[1])}" class="arc"/>`;
      const am = (a0 + a1) / 2;
      if (a.label) s += text(cx + (rr + 12) * M.cos(am), cy + (rr + 12) * M.sin(am) + 4, a.label, { anchor: 'middle', cls: 'tm' });
    }
    for (const q of vs) {
      const v = q.v;
      const color = v.color || ORDER[q.k % 5];
      const on = markOf(st, v, q.k);
      const x1 = cx + q.ox * k;
      const y1 = cy - q.oy * k;
      const x2 = cx + q.ex * k;
      const y2 = cy - q.ey * k;
      let g = M.hypot(x2 - x1, y2 - y1) > 2 ? arrow(x1, y1, x2, y2, color, on ? ' on' : marked ? ' dim' : '', v.dash) : `<circle cx="${f1(x1)}" cy="${f1(y1)}" r="3" style="fill:${C(color)}"/>`;
      if (v.label) {
        const ang = M.atan2(y2 - y1, x2 - x1);
        const lx = x2 + 10 * M.cos(ang);
        const ly = y2 + 10 * M.sin(ang) + 5;
        g += keyLabel(lx + (M.cos(ang) < -0.2 ? -4 : 2), ly, v.label, color, { anchor: M.cos(ang) < -0.2 ? 'end' : 'start', dash: v.dash });
      }
      if (env && env.key && env.key(v) != null) g += `<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}" class="hitline"/>`;
      s += hit(env, v, g, v.label);
    }
    if (withWaves) {
      const L = side + 30;
      const Rr = W - 12;
      const sx = scale(0, 360, L, Rr);
      const sy = scale(-R, R, cy + r, cy - r);
      s += `<line x1="${L}" x2="${Rr}" y1="${f1(cy)}" y2="${f1(cy)}" class="axis"/>`;
      for (const v of [0, 90, 180, 270, 360]) s += `<line x1="${f1(sx(v))}" x2="${f1(sx(v))}" y1="${f1(cy - r)}" y2="${f1(cy + r)}" class="grid"/>` + text(sx(v), cy + r + 16, `${v}°`, { anchor: 'middle' });
      s += text((L + Rr) / 2, cy + r + 32, d.waveLabel || 'Angle ωt (one cycle)', { anchor: 'middle', cls: 'ta' });
      for (const q of vs) {
        if (q.v.wave === false || q.v.from != null) continue;
        const color = q.v.color || ORDER[q.k % 5];
        let p = '';
        for (let i = 0; i <= 120; i++) {
          const wt = (i / 120) * 360;
          p += (i ? 'L' : 'M') + f1(sx(wt)) + ' ' + f1(sy(q.m * M.cos((wt * M.PI) / 180 + q.a)));
        }
        s += `<path d="${p}" class="ln${markOf(st, q.v, q.k) ? ' on' : marked ? ' dim' : ''}" style="stroke:${C(color)}"${q.v.dash ? ' stroke-dasharray="6 4"' : ''}/>`;
      }
    }
    return { svg: s, h: H };
  }

  /* ---------- chart: data series (line, area, column, step) ---------- */

  function chartLength(d) {
    const a = d.axis || {};
    if (Array.isArray(a.categories)) return a.categories.length;
    if (Array.isArray(a.values)) return a.values.length;
    return M.max(0, ...(d.series || []).map((s) => (Array.isArray(s.values) ? s.values.length : 0)));
  }
  const seriesMap = (d) => Object.fromEntries((d.series || []).filter((s) => s.id != null).map((s) => [s.id, s.values || []]));
  function chart(d, st, W, H, env) {
    const n = chartLength(d);
    const a = d.axis || {};
    const cats = Array.isArray(a.categories) ? a.categories : null;
    const xv = cats ? null : Array.isArray(a.values) ? a.values : Array.from({ length: n }, (_, i) => i);
    const series = d.series || [];
    const hasCol = series.some((s) => s.type === 'column');
    const legend = series.length >= 2;
    const P = { l: 52, r: 14, t: legend ? 34 : 12, b: 40 };
    const vals = [];
    for (const s of series) for (const v of s.values || []) if (Number.isFinite(v)) vals.push(v);
    for (const m of d.hmarks || []) vals.push(m.v);
    if (!vals.length) vals.push(0, 1);
    let y0 = d.y?.min ?? M.min(0, ...vals);
    let y1 = d.y?.max ?? M.max(0, ...vals) * 1.08;
    if (y1 <= y0) y1 = y0 + 1;
    if (d.y?.min == null && y0 < 0) y0 *= 1.08;
    const band = cats || hasCol;
    const xs = band ? (i) => P.l + ((i + 0.5) * (W - P.l - P.r)) / M.max(1, n) : (() => { const lo = M.min(...xv); const hi = M.max(...xv); const f = scale(lo, hi > lo ? hi : lo + 1, P.l, W - P.r); return (i) => f(xv[i]); })();
    const sy = scale(y0, y1, H - P.b, P.t);
    let s = '';
    for (const z of d.zones || []) {
      const ya = sy(M.min(y1, z.y1 ?? y1));
      const yb = sy(M.max(y0, z.y0 ?? y0));
      s += `<rect x="${P.l}" y="${f1(ya)}" width="${W - P.l - P.r}" height="${f1(M.max(0, yb - ya))}" style="fill:${C(z.color || 'bad')}" opacity=".1"/>`;
      if (z.label) s += text(W - P.r - 4, ya + 13, z.label, { anchor: 'end', cls: 'tz' });
    }
    const ct = ticks(y0, y1, false, M.max(3, M.round(H / 60)));
    const cl = tickTexts(ct);
    for (const [i, v] of ct.entries()) {
      s += `<line x1="${P.l}" x2="${W - P.r}" y1="${f1(sy(v))}" y2="${f1(sy(v))}" class="grid${v === 0 ? ' zero' : ''}"/>` + text(P.l - 6, sy(v) + 4, cl[i], { anchor: 'end' });
    }
    // horizontal labels: as many as fit
    const lab = (i) => (cats ? String(cats[i]) : tickLabel(xv[i]));
    const wMax = M.max(1, ...Array.from({ length: n }, (_, i) => tw(lab(i), 13)));
    const every = M.max(1, M.ceil((wMax + 10) / M.max(1, (W - P.l - P.r) / M.max(1, n))));
    for (let i = 0; i < n; i += every) s += text(xs(i), H - P.b + 16, lab(i), { anchor: 'middle' });
    if (a.label) s += text((P.l + W - P.r) / 2, H - 4, axisLabel(a), { anchor: 'middle', cls: 'ta' });
    if (d.y?.label) s += `<text transform="translate(12 ${f1((P.t + H - P.b) / 2)}) rotate(-90)" text-anchor="middle" class="ta">${esc(axisLabel(d.y))}</text>`;
    const marked = anyMark(st, series);
    const cols = series.filter((q) => q.type === 'column');
    const slot = (W - P.l - P.r) / M.max(1, n);
    const bw = M.max(2, M.min(24, (slot * 0.72) / M.max(1, cols.length)));
    series.forEach((q, k) => {
      const color = q.color || ORDER[k % 5];
      const on = markOf(st, q, k);
      const cls = on ? ' on' : marked ? ' dim' : '';
      const v = q.values || [];
      let g = '';
      if (q.type === 'column') {
        const ci = cols.indexOf(q);
        v.forEach((val, i) => {
          if (!Number.isFinite(val)) return;
          const cx = xs(i) - (cols.length * bw) / 2 + ci * bw + 1;
          const top = sy(M.max(0, val));
          const bot = sy(M.min(0, val));
          const h = M.max(1, bot - top);
          const rr = M.min(4, h / 2, (bw - 2) / 2);
          // 4 px rounded data end, square at the baseline
          g += val >= 0
            ? `<path d="M${f1(cx)} ${f1(bot)}V${f1(top + rr)}Q${f1(cx)} ${f1(top)} ${f1(cx + rr)} ${f1(top)}H${f1(cx + bw - 2 - rr)}Q${f1(cx + bw - 2)} ${f1(top)} ${f1(cx + bw - 2)} ${f1(top + rr)}V${f1(bot)}Z" class="col${cls}" style="fill:${C(color)}"/>`
            : `<path d="M${f1(cx)} ${f1(top)}V${f1(bot - rr)}Q${f1(cx)} ${f1(bot)} ${f1(cx + rr)} ${f1(bot)}H${f1(cx + bw - 2 - rr)}Q${f1(cx + bw - 2)} ${f1(bot)} ${f1(cx + bw - 2)} ${f1(bot - rr)}V${f1(top)}Z" class="col${cls}" style="fill:${C(color)}"/>`;
        });
      } else {
        let p = '';
        let pen = false;
        let first = null;
        let lastX = 0;
        v.forEach((val, i) => {
          if (!Number.isFinite(val)) { pen = false; return; }
          const X = xs(i);
          const Y = sy(val);
          if (q.type === 'step' && pen) p += `H${f1(X)}V${f1(Y)}`;
          else p += (pen ? 'L' : 'M') + f1(X) + ' ' + f1(Y);
          if (!pen && first == null) first = X;
          pen = true;
          lastX = X;
        });
        if (q.type === 'area' && first != null) g += `<path d="${p}L${f1(lastX)} ${f1(sy(M.max(y0, 0)))}L${f1(first)} ${f1(sy(M.max(y0, 0)))}Z" class="area${cls}" style="fill:${C(color)}"/>`;
        g += `<path d="${p}" class="ln${q.dash ? ' dash' : ''}${cls}" style="stroke:${C(color)}"/>`;
        if (v.length <= 16) v.forEach((val, i) => { if (Number.isFinite(val)) g += `<circle cx="${f1(xs(i))}" cy="${f1(sy(val))}" r="4" class="dot" style="fill:${C(color)}"/>`; });
        if (env && env.key && env.key(q) != null) g += `<path d="${p}" class="hitline"/>`;
      }
      s += hit(env, q, g, q.label);
    });
    for (const m of d.hmarks || []) {
      if (m.v < y0 || m.v > y1) continue;
      const y = sy(m.v);
      s += `<line x1="${P.l}" x2="${W - P.r}" y1="${f1(y)}" y2="${f1(y)}" class="lim" style="stroke:${C(m.color || 'mute')}"/>` + text(W - P.r - 4, y - 5, m.label, { anchor: 'end', cls: 'tm' });
    }
    if (legend) {
      let lx = P.l;
      series.forEach((q, k) => {
        const color = q.color || ORDER[k % 5];
        const w = tw(q.label || q.id || '', 13, 600) + 30;
        if (lx + w > W - P.r && lx > P.l) return;
        s += q.type === 'column' ? `<rect x="${f1(lx)}" y="10" width="12" height="12" rx="3" style="fill:${C(color)}"/>` : `<line x1="${f1(lx)}" x2="${f1(lx + 14)}" y1="16" y2="16" class="key" style="stroke:${C(color)}"${q.dash ? ' stroke-dasharray="4 3"' : ''}/>`;
        s += text(lx + 18, 21, q.label || q.id || '', { cls: 'tleg' });
        lx += w;
      });
    }
    const sl = sliderOf(d);
    if (sl) {
      const i = M.max(0, M.min(n - 1, M.round(st.x)));
      const X = xs(i);
      s += `<line x1="${f1(X)}" x2="${f1(X)}" y1="${P.t}" y2="${H - P.b}" class="mark"/>`;
      series.forEach((q, k) => {
        if (q.type === 'column') return;
        const val = (q.values || [])[i];
        if (Number.isFinite(val)) s += `<circle cx="${f1(X)}" cy="${f1(sy(val))}" r="5" class="dot" style="fill:${C(q.color || ORDER[k % 5])}"/>`;
      });
    }
    return { svg: s, h: H };
  }

  /* ---------- trend: live values of the running station ---------- */

  const LIVE = {
    P: ['Power at the grid', 'MW', 'lv'], Q: ['Reactive power', 'Mvar', 'mv'], S: ['Apparent power', 'MVA', 'hv'], pf: ['Power factor', '', 'mute'],
    soc: ['State of charge', '%', 'data'], energy: ['Stored energy', 'MWh', 'data'], frequency: ['Grid frequency', 'Hz', 'hv'], target: ['Target from the EMS', 'MW', 'mute'],
    losses: ['All losses', 'kW', 'dc'], load: ['Load', '% of rated power', 'dis'], hour: ['Simulated clock', 'h', 'mute'],
  };
  function trend(d, st, W, H) {
    const span = d.span || 60;
    const hist = st.hist || [];
    const keys = (d.series || []).map((q) => (typeof q === 'string' ? { key: q } : q));
    const P = { l: 52, r: 14, t: keys.length >= 2 ? 34 : 12, b: 38 };
    const now = hist.length ? hist[hist.length - 1].t : 0;
    const pts = hist.filter((h) => h.t >= now - span);
    const vals = [];
    for (const h of pts) for (const q of keys) if (Number.isFinite(h.v[q.key])) vals.push(h.v[q.key]);
    let y0 = d.y?.min ?? (vals.length ? M.min(...vals) : 0);
    let y1 = d.y?.max ?? (vals.length ? M.max(...vals) : 1);
    if (d.y?.min == null && d.y?.max == null) {
      if (vals.length && y0 > 0 && y0 < (y1 - y0) * 2) y0 = 0;
      // a quiet value (50.000 Hz) gets at least 1 % of its size as range, so noise does not fill the plot
      const least = M.abs((y0 + y1) / 2) * 0.01;
      if (y1 - y0 < least) { const m = (y0 + y1) / 2; y0 = m - least / 2; y1 = m + least / 2; }
      const pad = (y1 - y0) * 0.1 || M.max(0.5, M.abs(y1) * 0.05);
      y0 = d.y?.min ?? y0 - (y0 === 0 ? 0 : pad);
      y1 = y1 + pad;
    }
    if (!(y1 > y0)) y1 = y0 + 1;
    const sx = scale(-span, 0, P.l, W - P.r);
    const sy = scale(y0, y1, H - P.b, P.t);
    const unit = d.y?.unit ?? (keys[0] ? LIVE[keys[0].key]?.[1] : '');
    let s = axes(P, W, H, sx, sy, [-span, 0], [y0, y1], 'Seconds ago (live)', `${d.y?.label || (keys.length === 1 ? LIVE[keys[0].key]?.[0] : 'Value') || 'Value'}${unit ? ` (${unit})` : ''}`, false, false);
    if (!pts.length) s += text((P.l + W - P.r) / 2, (P.t + H - P.b) / 2, 'Live values appear here while the lecture runs', { anchor: 'middle', cls: 'ta' });
    keys.forEach((q, k) => {
      const color = q.color || LIVE[q.key]?.[2] || ORDER[k % 5];
      let p = '';
      let pen = false;
      let last = null;
      for (const h of pts) {
        const v = h.v[q.key];
        if (!Number.isFinite(v)) { pen = false; continue; }
        const X = sx(h.t - now);
        const Y = M.max(P.t, M.min(H - P.b, sy(v)));
        p += (pen ? 'L' : 'M') + f1(X) + ' ' + f1(Y);
        pen = true;
        last = [X, Y, v];
      }
      if (p) s += `<path d="${p}" class="ln" style="stroke:${C(color)}"/>`;
      if (last) s += `<circle cx="${f1(last[0])}" cy="${f1(last[1])}" r="5" class="dot" style="fill:${C(color)}"/>` + text(last[0] - 8, last[1] - 9, nf(last[2], q.d ?? 2), { anchor: 'end', cls: 'tv' });
    });
    if (keys.length >= 2) {
      let lx = P.l;
      keys.forEach((q, k) => {
        const color = q.color || LIVE[q.key]?.[2] || ORDER[k % 5];
        const label = q.label || LIVE[q.key]?.[0] || q.key;
        s += `<line x1="${f1(lx)}" x2="${f1(lx + 14)}" y1="16" y2="16" class="key" style="stroke:${C(color)}"/>` + text(lx + 18, 21, label, { cls: 'tleg' });
        lx += tw(label, 13, 600) + 30;
      });
    }
    for (const m of d.hmarks || []) {
      if (m.v < y0 || m.v > y1) continue;
      const y = sy(m.v);
      s += `<line x1="${P.l}" x2="${W - P.r}" y1="${f1(y)}" y2="${f1(y)}" class="lim" style="stroke:${C(m.color || 'mute')}"/>` + text(W - P.r - 4, y - 5, m.label, { anchor: 'end', cls: 'tm' });
    }
    return { svg: s, h: H };
  }

  /* ---------- graphs: layout shared by single-line and block diagrams ---------- */

  /**
   * Places the nodes of a graph on a grid of columns and rows. Explicit
   * positions (node.at = [col, row]) win; a tree (each node has at most one
   * parent) is drawn like a family tree; any other graph in layers, with back
   * edges (feedback loops) left out of the ranking.
   * @returns {{ pos: Map<id,[col,row]>, cols: number, rows: number, back: Set<link index> }}
   */
  function layoutGraph(nodes, links) {
    const ids = nodes.map((n) => String(n.id));
    const has = new Set(ids);
    const out = new Map(ids.map((id) => [id, []]));
    const inc = new Map(ids.map((id) => [id, []]));
    const back = new Set();
    links.forEach((l, i) => {
      const a = String(l.from);
      const b = String(l.to);
      if (!has.has(a) || !has.has(b) || a === b) return;
      out.get(a).push([b, i]);
      inc.get(b).push([a, i]);
    });
    // back edges: depth-first from the roots in the order given
    const state = new Map();
    const order = [];
    const visit = (u) => {
      state.set(u, 1);
      order.push(u);
      for (const [v, i] of out.get(u)) {
        if (state.get(v) === 1) back.add(i);
        else if (!state.get(v)) visit(v);
      }
      state.set(u, 2);
    };
    const roots = ids.filter((id) => !inc.get(id).length);
    for (const r of roots.length ? roots : [ids[0]]) if (r != null && !state.get(r)) visit(r);
    for (const id of ids) if (!state.get(id)) visit(id);
    const pos = new Map();
    const given = nodes.filter((n) => Array.isArray(n.at));
    if (given.length === nodes.length && nodes.length) {
      for (const n of nodes) pos.set(String(n.id), [num(n.at[0]), num(n.at[1])]);
    } else {
      // rank = longest path from a root (back edges ignored)
      const rank = new Map();
      const rk = (u, seen = new Set()) => {
        if (rank.has(u)) return rank.get(u);
        if (seen.has(u)) return 0;
        seen.add(u);
        let r = 0;
        for (const [v, i] of inc.get(u)) if (!back.has(i)) r = M.max(r, rk(v, seen) + 1);
        rank.set(u, r);
        return r;
      };
      ids.forEach((id) => rk(id));
      const parents = (u) => inc.get(u).filter(([, i]) => !back.has(i));
      const tree = ids.every((id) => parents(id).length <= 1);
      if (tree) {
        let leaf = 0;
        const kids = (u) => out.get(u).filter(([v, i]) => !back.has(i) && parents(v)[0]?.[0] === u).map(([v]) => v);
        const place = (u) => {
          const k = kids(u);
          if (!k.length) { pos.set(u, [leaf++, rank.get(u)]); return; }
          k.forEach(place);
          const xs = k.map((v) => pos.get(v)[0]);
          pos.set(u, [(M.min(...xs) + M.max(...xs)) / 2, rank.get(u)]);
        };
        for (const id of order) if (!parents(id).length && !pos.has(id)) place(id);
        for (const id of ids) if (!pos.has(id)) place(id);
      } else {
        const layers = [];
        for (const id of order) (layers[rank.get(id)] ||= []).push(id);
        const idx = new Map();
        const setIdx = () => layers.forEach((L) => (L || []).forEach((id, i) => idx.set(id, i)));
        setIdx();
        for (let sweep = 0; sweep < 4; sweep++) {
          const down = sweep % 2 === 0;
          for (let r = down ? 1 : layers.length - 2; down ? r < layers.length : r >= 0; r += down ? 1 : -1) {
            const L = layers[r];
            if (!L) continue;
            const bc = (id) => {
              const nb = down ? parents(id).map(([v]) => v) : out.get(id).filter(([, i]) => !back.has(i)).map(([v]) => v);
              return nb.length ? nb.reduce((a, v) => a + idx.get(v), 0) / nb.length : idx.get(id);
            };
            L.sort((a, b) => bc(a) - bc(b));
            setIdx();
          }
        }
        const wide = M.max(...layers.map((L) => (L ? L.length : 0)));
        layers.forEach((L, r) => (L || []).forEach((id, i) => pos.set(id, [i + (wide - L.length) / 2, r])));
      }
      // explicit positions of some nodes override the computed ones
      for (const n of given) pos.set(String(n.id), [num(n.at[0]), num(n.at[1])]);
    }
    const vals = [...pos.values()];
    const minC = M.min(0, ...vals.map((p) => p[0]));
    const minR = M.min(0, ...vals.map((p) => p[1]));
    for (const [k, p] of pos) pos.set(k, [p[0] - minC, p[1] - minR]);
    return { pos, cols: M.max(1, ...[...pos.values()].map((p) => p[0] + 1)), rows: M.max(1, ...[...pos.values()].map((p) => p[1] + 1)), back };
  }

  /* ---------- single-line diagram ---------- */

  const LEVELS = ['dc', 'lv', 'mv', 'hv', 'data'];
  const SOURCE = new Set(['grid', 'generator']);
  /** Which nodes and links are live: reached from a source (grid, battery) through closed switches; where power flows. */
  function energize(d, st) {
    const nodes = d.nodes || [];
    const links = d.links || [];
    const isOpen = (el, k, kind) => {
      const bound = el.breaker && typeof el.breaker === 'string' && st.live && st.live.breakers && el.breaker in st.live.breakers;
      if (bound) return !st.live.breakers[el.breaker];
      const id = el.id != null ? String(el.id) : `${kind}${k}`;
      if (st.open && id in st.open) return st.open[id];
      return el.state === 'open';
    };
    const openNode = new Set(nodes.filter((n, k) => ['breaker', 'disconnector', 'switch'].includes(n.symbol) && isOpen(n, k, 'n')).map((n) => String(n.id)));
    const openLink = new Set(links.map((l, k) => (l.breaker || l.state ? (isOpen(l, k, 'l') ? k : -1) : -1)).filter((k) => k >= 0));
    const adj = new Map(nodes.map((n) => [String(n.id), []]));
    links.forEach((l, k) => {
      if ((l.level || 'mv') === 'data' || openLink.has(k)) return;
      if (!adj.has(String(l.from)) || !adj.has(String(l.to))) return;
      adj.get(String(l.from)).push([String(l.to), k]);
      adj.get(String(l.to)).push([String(l.from), k]);
    });
    const reach = (starts, dist) => {
      const seen = new Set();
      const q = starts.map((u) => [u, 0]);
      while (q.length) {
        const [u, n] = q.shift();
        if (seen.has(u)) continue;
        seen.add(u);
        if (dist) dist.set(u, n);
        if (openNode.has(u)) continue; // an open switch is reached but passes nothing on
        for (const [v] of adj.get(u) || []) if (!seen.has(v)) q.push([v, n + 1]);
      }
      return seen;
    };
    const grids = nodes.filter((n) => SOURCE.has(n.symbol) || n.source === true).map((n) => String(n.id));
    const bats = nodes.filter((n) => n.symbol === 'battery').map((n) => String(n.id));
    const dist = new Map();
    const G = reach(grids, dist);
    const B = reach(bats);
    const live = new Set([...G, ...B]);
    return { openNode, openLink, G, B, live, dist, isOpen };
  }

  const SYM = {
    grid: (c) => `<rect x="-26" y="-13" width="52" height="26" rx="3" class="sym" style="stroke:${c}"/><path d="M-20 9L-6 -9M-8 9L6 -9M4 9L18 -9" class="sym thin" style="stroke:${c}"/>`,
    generator: (c) => `<circle r="17" class="sym" style="stroke:${c}"/><path d="M-9 0q4.5 -9 9 0t9 0" class="sym thin" style="stroke:${c}"/>`,
    transformer: (c, c2) => `<circle cy="-8" r="13" class="sym" style="stroke:${c}"/><circle cy="8" r="13" class="sym" style="stroke:${c2 || c}"/>`,
    breaker: (c, c2, open) => open ? `<rect x="-9" y="-9" width="18" height="18" rx="2" class="sym" style="stroke:${c}"/><path d="M-12 12L12 -12" class="sym thin" style="stroke:var(--bad)"/>` : `<rect x="-9" y="-9" width="18" height="18" rx="2" class="sym fill" style="stroke:${c};fill:${c}"/>`,
    disconnector: (c, c2, open) => `<path d="M0 -14V-8M0 8V14" class="sym" style="stroke:${c}"/><path d="${open ? 'M0 8L-10 -9' : 'M0 8V-8'}" class="sym" style="stroke:${c}"/><circle cy="8" r="2.5" style="fill:${c}"/>`,
    switch: (c, c2, open) => SYM.disconnector(c, c2, open),
    battery: (c) => `<rect x="-20" y="-14" width="40" height="28" rx="4" class="sym" style="stroke:${c}"/><path d="M-10 -6V6M-4 -3V3M4 -6V6M10 -3V3" class="sym thin" style="stroke:${c}"/>`,
    converter: (c, c2) => `<rect x="-17" y="-17" width="34" height="34" rx="3" class="sym" style="stroke:${c}"/><path d="M-17 17L17 -17" class="sym thin" style="stroke:${c}"/><path d="M-12 -9H-3M-12 -5H-3" class="sym thin" style="stroke:${c}"/><path d="M3 7q2.5 -5 5 0t5 0" class="sym thin" style="stroke:${c2 || c}"/>`,
    svg: (c) => `<rect x="-17" y="-17" width="34" height="34" rx="3" class="sym" style="stroke:${c}"/><path d="M-10 0q5 -10 10 0t10 0" class="sym thin" style="stroke:${c}"/><path d="M-10 11H10" class="sym thin" style="stroke:${c}"/>`,
    load: (c) => `<path d="M0 -14V2M-9 2L0 14L9 2Z" class="sym" style="stroke:${c}"/>`,
    grounding: (c) => `<circle cy="-4" r="13" class="sym" style="stroke:${c}"/><path d="M-6 -10H6L-6 2H6" class="sym thin" style="stroke:${c}"/><path d="M0 9V14M-9 14H9M-5 18H5M-2 22H2" class="sym thin" style="stroke:${c}"/>`,
    reactor: (c) => `<path d="M0 -17V-12" class="sym thin" style="stroke:${c}"/><path d="M0 -12a4.5 4.5 0 0 1 0 9a4.5 4.5 0 0 1 0 9a4.5 4.5 0 0 1 0 9" class="sym" style="stroke:${c}"/><path d="M0 15V17M-9 17H9M-5 21H5M-2 25H2" class="sym thin" style="stroke:${c}"/>`,
    resistor: (c) => `<path d="M0 -17V-12L6 -9L-6 -3L6 3L-6 9L0 12V17M-9 17H9M-5 21H5M-2 25H2" class="sym thin" style="stroke:${c}"/>`,
    ct: (c) => `<circle r="8" class="sym" style="stroke:${c}"/><path d="M0 -14V14" class="sym thin" style="stroke:${c}"/>`,
    meter: (c) => `<circle r="12" class="sym" style="stroke:${c}"/><path d="M-5 4L0 -5L5 4" class="sym thin" style="stroke:${c}"/>`,
    relay: (c) => `<rect x="-17" y="-12" width="34" height="24" rx="5" class="sym" style="stroke:${c};stroke-dasharray:4 3"/>`,
    box: (c) => `<rect x="-22" y="-15" width="44" height="30" rx="6" class="sym" style="stroke:${c}"/>`,
  };
  const SYMBOLS = Object.keys(SYM).concat('bus');
  const levelColor = (lv) => (LEVELS.includes(lv) ? `var(--${lv})` : C(lv || 'mv'));

  function singleLine(d, st, W, H0, env) {
    const nodes = (d.nodes || []).filter((n) => n && n.id != null);
    const links = (d.links || []).filter((l) => l && l.from != null && l.to != null);
    const right = d.direction === 'right';
    const lay = layoutGraph(nodes, links);
    const en = energize({ nodes, links }, st);
    const byId = new Map(nodes.map((n) => [String(n.id), n]));
    const ux = right ? 170 : 132;
    const uy = right ? 96 : 104;
    const pad = { l: 26, r: 26, t: 30, b: 34 };
    // virtual coordinates (scaled into the box)
    const vw = (right ? lay.rows : lay.cols) * ux + pad.l + pad.r;
    const vh = (right ? lay.cols : lay.rows) * uy + pad.t + pad.b;
    const P = (id) => {
      const p = lay.pos.get(String(id)) || [0, 0];
      return right ? [pad.l + ux * (p[1] + 0.5) - 30, pad.t + uy * (p[0] + 0.5)] : [pad.l + ux * (p[0] + 0.5), pad.t + uy * (p[1] + 0.5)];
    };
    const half = (n) => (n.symbol === 'bus' ? 0 : n.symbol === 'breaker' || n.symbol === 'ct' ? 9 : n.symbol === 'disconnector' || n.symbol === 'switch' || n.symbol === 'load' ? 14 : n.symbol === 'transformer' ? 21 : n.symbol === 'grounding' ? 17 : n.symbol === 'grid' ? 13 : 17);
    const halfW = (n) => (n.symbol === 'grid' ? 26 : half(n)); // half width (labels stand right of it)
    // busbars span their neighbours
    const span = new Map();
    for (const n of nodes) {
      if (n.symbol !== 'bus') continue;
      const [x0, y0] = P(n.id);
      const nb = links.filter((l) => String(l.from) === String(n.id) || String(l.to) === String(n.id)).map((l) => P(String(l.from) === String(n.id) ? l.to : l.from));
      const along = nb.map((q) => (right ? q[1] : q[0])).concat(right ? y0 : x0);
      span.set(String(n.id), [M.min(...along) - 30, M.max(...along) + 30]);
    }
    const mode = st.live && Number.isFinite(st.live.P) ? (st.live.P > 0.02 ? 'discharge' : st.live.P < -0.02 ? 'charge' : 'idle') : d.flow || 'idle';
    let wires = '';
    let flows = '';
    let brk = '';
    links.forEach((l, k) => {
      const a = byId.get(String(l.from));
      const b = byId.get(String(l.to));
      if (!a || !b) return;
      let [x1, y1] = P(a.id);
      let [x2, y2] = P(b.id);
      const lv = l.level || (a.level === b.level ? a.level : null) || 'mv';
      const data = lv === 'data';
      const live = data || ((en.live.has(String(a.id)) && !en.openNode.has(String(a.id))) && en.live.has(String(b.id)) && !en.openLink.has(k));
      // leave the symbols; on a busbar start on the bar
      let path;
      if (right) {
        x1 = a.symbol === 'bus' ? x1 : x1 + half(a);
        x2 = b.symbol === 'bus' ? x2 : x2 - half(b);
        if (a.symbol === 'bus') { path = `M${f1(x1)} ${f1(y2)}H${f1(x2)}`; y1 = y2; }
        else if (b.symbol === 'bus') path = `M${f1(x1)} ${f1(y1)}H${f1(x2)}`;
        else path = M.abs(y1 - y2) < 1 ? `M${f1(x1)} ${f1(y1)}H${f1(x2)}` : `M${f1(x1)} ${f1(y1)}H${f1((x1 + x2) / 2)}V${f1(y2)}H${f1(x2)}`;
      } else {
        y1 = a.symbol === 'bus' ? y1 : y1 + half(a);
        y2 = b.symbol === 'bus' ? y2 : y2 - half(b);
        if (a.symbol === 'bus') { path = `M${f1(x2)} ${f1(y1)}V${f1(y2)}`; x1 = x2; }
        else if (b.symbol === 'bus') path = `M${f1(x1)} ${f1(y1)}V${f1(y2)}`;
        else path = M.abs(x1 - x2) < 1 ? `M${f1(x1)} ${f1(y1)}V${f1(y2)}` : `M${f1(x1)} ${f1(y1)}V${f1((y1 + y2) / 2)}H${f1(x2)}V${f1(y2)}`;
      }
      const on = markOf(st, l, `link${k}`);
      wires += `<path d="${path}" class="wire${data ? ' data' : ''}${live ? '' : ' off'}${on ? ' on' : ''}" style="stroke:${levelColor(lv)}"/>`;
      // moving dashes where power flows: toward the grid when discharging, toward the battery when charging
      if (!data && live && mode !== 'idle' && en.G.has(String(a.id)) && en.G.has(String(b.id))) {
        // the grid side of the link, the far side, and whether the far side only feeds loads
        const gridIsA = (en.dist.get(String(a.id)) ?? Infinity) <= (en.dist.get(String(b.id)) ?? Infinity);
        const loads = nodeSubtreeLoad(gridIsA ? b : a, gridIsA ? a : b);
        const towardGrid = !loads && mode === 'discharge';
        const toA = towardGrid ? gridIsA : !gridIsA;
        flows += `<path d="${path}" class="flow${toA ? ' rev' : ''}"/>`;
      }
      if (l.breaker) {
        const open = en.openLink.has(k);
        const mx = right ? (x1 + x2) / 2 : x2;
        const my = right ? y2 : (y1 + y2) / 2 + (a.symbol === 'bus' ? 6 : 0);
        const label = typeof l.breaker === 'string' ? l.breaker : l.id || `breaker ${k + 1}`;
        const local = !(env && env.key && env.key(l) != null);
        const g = `<g transform="translate(${f1(mx)} ${f1(my)})"><rect x="-13" y="-13" width="26" height="26" class="hbox"/>${SYM.breaker(levelColor(lv), null, open)}</g>`
          + (d.labels !== false && typeof l.breaker === 'string' ? text(mx + (right ? 0 : 14), my + (right ? -15 : 4), l.label || label, { cls: 'tsub', anchor: right ? 'middle' : 'start' }) : '');
        brk += hit(env, l, g, `${label}: ${open ? 'open' : 'closed'}`, local ? `local brk" data-brk="l${k}` : 'brk');
      }
    });
    // the far side of a link feeds only loads (no battery, no grid behind it)
    function nodeSubtreeLoad(b, a) {
      const seen = new Set([String(a.id)]);
      const q = [String(b.id)];
      while (q.length) {
        const u = q.shift();
        if (seen.has(u)) continue;
        seen.add(u);
        const n = byId.get(u);
        if (n && (n.symbol === 'battery' || SOURCE.has(n.symbol) || n.source === true)) return false;
        for (const l of links) {
          if ((l.level || 'mv') === 'data') continue;
          if (String(l.from) === u && !seen.has(String(l.to))) q.push(String(l.to));
          if (String(l.to) === u && !seen.has(String(l.from))) q.push(String(l.from));
        }
      }
      return true;
    }
    let body = '';
    const marked = st.mark != null;
    // labels stand right of their symbol: they get the room up to the next symbol in the row, longer text ends in "…"
    const roomOf = (n, x, y) => {
      if (right) return Infinity;
      let r = Infinity;
      for (const m of nodes) {
        if (m === n || m.symbol === 'bus') continue;
        const [mx, my] = P(m.id);
        if (M.abs(my - y) < 30 && mx > x) r = M.min(r, mx - halfW(m) - 6 - (x + halfW(n) + 8));
      }
      return r;
    };
    const clip = (str, px, wt, room) => {
      const s0 = String(str);
      if (!(room < Infinity) || tw(s0, px, wt) <= room) return s0;
      let t = s0;
      while (t.length > 3 && tw(t + '…', px, wt) > room) t = t.slice(0, -1);
      return t.trimEnd() + '…';
    };
    nodes.forEach((n, k) => {
      const [x, y] = P(n.id);
      const c = levelColor(n.level || 'mv');
      const c2 = n.level2 ? levelColor(n.level2) : null;
      const isLive = en.live.has(String(n.id));
      const open = en.openNode.has(String(n.id));
      const on = markOf(st, n, k);
      let g = '';
      if (n.symbol === 'bus') {
        const [a, b] = span.get(String(n.id)) || [x - 40, x + 40];
        g += right ? `<path d="M${f1(x)} ${f1(a)}V${f1(b)}" class="bus${isLive ? '' : ' off'}" style="stroke:${c}"/>` : `<path d="M${f1(a)} ${f1(y)}H${f1(b)}" class="bus${isLive ? '' : ' off'}" style="stroke:${c}"/>`;
        if (on) g += right ? `<rect x="${f1(x - 8)}" y="${f1(a - 6)}" width="16" height="${f1(b - a + 12)}" rx="6" class="hl"/>` : `<rect x="${f1(a - 6)}" y="${f1(y - 8)}" width="${f1(b - a + 12)}" height="16" rx="6" class="hl"/>`;
        g += text(right ? x + 8 : a, right ? a - 8 : y - 9, n.label || n.id, { cls: 'tnode' });
        if (n.sub) g += text(right ? x + 8 : a, right ? a + 6 : y + 20, n.sub, { cls: 'tsub' });
      } else {
        const sym = SYM[n.symbol] || SYM.box;
        if (on) g += `<rect x="${f1(x - 30)}" y="${f1(y - 28)}" width="60" height="56" rx="10" class="hl"/>`;
        g += `<rect x="${f1(x - 26)}" y="${f1(y - 24)}" width="52" height="48" class="hbox"/>`;
        g += `<g transform="translate(${f1(x)} ${f1(y)})" class="${isLive ? '' : 'off'}${marked && !on ? ' dim' : ''}">${sym(c, c2, open)}</g>`;
        const lx = right ? x : x + halfW(n) + 8;
        const ly = right ? y + half(n) + 16 : y - 2;
        const anc = right ? 'middle' : 'start';
        if (d.labels !== false) {
          const room = roomOf(n, x, y);
          g += text(lx, ly, clip(n.label || n.id, 13.5, 700, room), { cls: 'tnode', anchor: anc });
          if (n.sub) g += text(lx, ly + 15, clip(n.sub, 12, 400, room), { cls: 'tsub', anchor: anc });
        }
      }
      const local = ['breaker', 'disconnector', 'switch'].includes(n.symbol) && !(env && env.key && env.key(n) != null);
      body += hit(env, n, g, `${n.label || n.id}${open ? ' (open)' : ''}`, local ? `local brk" data-brk="n${k}` : '');
    });
    // legend of the voltage levels in use
    const used = LEVELS.filter((lv) => links.some((l) => (l.level || 'mv') === lv) || nodes.some((n) => n.level === lv));
    const LEG = { dc: 'DC', lv: 'AC ≤ 1 kV', mv: 'AC 1–52 kV', hv: 'AC > 52 kV', data: 'control / data' };
    let leg = '';
    let lx = 8;
    for (const lv of used) {
      leg += `<line x1="${lx}" x2="${lx + 18}" y1="${vh - 12}" y2="${vh - 12}" class="wire${lv === 'data' ? ' data' : ''}" style="stroke:var(--${lv})"/>` + text(lx + 24, vh - 7, LEG[lv], { cls: 'tsub' });
      lx += 34 + tw(LEG[lv], 12) + 12;
    }
    const svg = `<g class="sld">${wires}${flows}${brk}${body}${leg}</g>`;
    return { svg, h: 0, vw: M.max(vw, lx + 10), vh };
  }

  /* ---------- block diagram ---------- */

  function block(d, st, W, H0, env, uid) {
    const nodes = (d.nodes || []).filter((n) => n && n.id != null);
    const links = (d.links || []).filter((l) => l && l.from != null && l.to != null);
    const down = d.direction === 'down';
    const lay = layoutGraph(nodes, links);
    const bw = (n) => M.min(220, M.max(n.shape === 'circle' ? 44 : 100, tw(n.label || n.id, 15, 600) + 28, n.sub ? tw(n.sub, 13) + 24 : 0));
    const wMax = M.max(100, ...nodes.map(bw));
    const ux = down ? wMax + 40 : wMax + 70;
    const uy = down ? 104 : 92;
    const backs = [...lay.back];
    // top to bottom, feedback loops run up on the right with their label beside them
    const backLab = down ? M.max(0, ...backs.map((k) => (links[k] && links[k].label ? tw(links[k].label, 12, 600) + 12 : 0))) : 0;
    const pad = { l: 16, r: 16 + (down && backs.length ? 34 + backLab : 0), t: 18, b: down ? 18 : 40 };
    const vw = (down ? lay.cols : lay.rows) * ux + pad.l + pad.r;
    const vh = (down ? lay.rows : lay.cols) * uy + pad.t + pad.b + (backs.length && !down ? 26 : 0);
    const P = (id) => {
      const p = lay.pos.get(String(id)) || [0, 0];
      return down ? [pad.l + ux * (p[0] + 0.5), pad.t + uy * (p[1] + 0.5)] : [pad.l + ux * (p[1] + 0.5), pad.t + uy * (p[0] + 0.5)];
    };
    const byId = new Map(nodes.map((n) => [String(n.id), n]));
    const size = (n) => (n.shape === 'circle' ? [44, 44] : n.shape === 'diamond' ? [bw(n) + 20, 58] : [bw(n), n.sub ? 52 : 40]);
    const marked = st.mark != null;
    let s = `<defs><marker id="ar-${uid}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" class="arh"/></marker></defs>`;
    let lab = '';
    links.forEach((l, k) => {
      const a = byId.get(String(l.from));
      const b = byId.get(String(l.to));
      if (!a || !b) return;
      const [x1, y1] = P(a.id);
      const [x2, y2] = P(b.id);
      const [wa, ha] = size(a);
      const [wb, hb] = size(b);
      const color = l.color ? C(l.color) : l.level ? levelColor(l.level) : 'var(--mute)';
      const on = markOf(st, l, `link${k}`);
      let path;
      let mx;
      let my;
      if (lay.back.has(k)) {
        // a feedback loop: out under the boxes and back
        const yb = down ? null : M.max(y1 + ha / 2, y2 + hb / 2) + 22 + backs.indexOf(k) * 10;
        if (down) {
          const xb = M.max(x1 + wa / 2, x2 + wb / 2) + 24 + backs.indexOf(k) * 10;
          path = `M${f1(x1 + wa / 2)} ${f1(y1)}H${f1(xb)}V${f1(y2)}H${f1(x2 + wb / 2 + 2)}`;
          mx = xb + 4; my = (y1 + y2) / 2;
        } else {
          path = `M${f1(x1)} ${f1(y1 + ha / 2)}V${f1(yb)}H${f1(x2)}V${f1(y2 + hb / 2 + 2)}`;
          mx = (x1 + x2) / 2; my = yb + 14;
        }
      } else if (down) {
        const ya = y1 + ha / 2;
        const yb2 = y2 - hb / 2 - 2;
        path = M.abs(x1 - x2) < 1 ? `M${f1(x1)} ${f1(ya)}V${f1(yb2)}` : `M${f1(x1)} ${f1(ya)}V${f1((ya + yb2) / 2)}H${f1(x2)}V${f1(yb2)}`;
        mx = x2 + 6; my = (ya + yb2) / 2 - 4;
      } else {
        const xa = x1 + wa / 2;
        const xb = x2 - wb / 2 - 2;
        path = M.abs(y1 - y2) < 1 ? `M${f1(xa)} ${f1(y1)}H${f1(xb)}` : `M${f1(xa)} ${f1(y1)}H${f1((xa + xb) / 2)}V${f1(y2)}H${f1(xb)}`;
        mx = (xa + xb) / 2; my = (M.abs(y1 - y2) < 1 ? y1 : M.min(y1, y2)) - 7;
      }
      const g = `<path d="${path}" class="edge${l.dash || l.level === 'data' ? ' dash' : ''}${on ? ' on' : marked ? ' dim' : ''}" style="stroke:${color}" marker-end="url(#ar-${uid})"/>` + (env && env.key && env.key(l) != null ? `<path d="${path}" class="hitline"/>` : '');
      s += hit(env, l, g, l.label || `${a.label || a.id} → ${b.label || b.id}`);
      if (l.label) lab += text(mx + (down && lay.back.has(k) ? 4 : 0), my, l.label, { anchor: down ? 'start' : 'middle', cls: 'tedge' });
    });
    nodes.forEach((n, k) => {
      const [x, y] = P(n.id);
      const [w, h] = size(n);
      const on = markOf(st, n, k);
      const color = n.color ? C(n.color) : 'var(--line)';
      let shape;
      if (n.shape === 'circle') shape = `<circle cx="${f1(x)}" cy="${f1(y)}" r="22" class="box${on ? ' on' : ''}" style="stroke:${color}"/>`;
      else if (n.shape === 'diamond') shape = `<path d="M${f1(x - w / 2)} ${f1(y)}L${f1(x)} ${f1(y - h / 2)}L${f1(x + w / 2)} ${f1(y)}L${f1(x)} ${f1(y + h / 2)}Z" class="box${on ? ' on' : ''}" style="stroke:${color}"/>`;
      else shape = `<rect x="${f1(x - w / 2)}" y="${f1(y - h / 2)}" width="${f1(w)}" height="${f1(h)}" rx="${n.shape === 'round' ? h / 2 : 9}" class="box${on ? ' on' : ''}" style="stroke:${color}"/>`;
      if (n.color && n.shape !== 'circle' && n.shape !== 'diamond') shape += `<rect x="${f1(x - w / 2)}" y="${f1(y - h / 2)}" width="5" height="${f1(h)}" rx="2" style="fill:${color}"/>`;
      let g = `<g class="${marked && !on ? 'dim' : ''}">${shape}`;
      g += text(x, n.sub ? y - 3 : y + 5, n.label || n.id, { anchor: 'middle', cls: 'tnode' });
      if (n.sub) g += text(x, y + 14, n.sub, { anchor: 'middle', cls: 'tsub' });
      g += '</g>';
      s += hit(env, n, g, n.label || n.id);
    });
    return { svg: `<g class="blk">${s}${lab}</g>`, h: 0, vw, vh };
  }

  /* ---------- drawing ---------- */

  const KINDS = { curve, bars, pq, nadir, wave, phasor, chart, trend, 'single-line': singleLine, block };
  const GRAPH = new Set(['single-line', 'block']);
  let uidN = 0;

  /**
   * Draws one diagram.
   * @param {object} d    diagram spec ({ kind, … })
   * @param {object} st   { x: slider value, mark: element id, live: live values, hist: live history, open: local switch states }
   * @param {number} W    width in px
   * @param {object} [env] { key(element) → action key or null }
   * @returns {{ svg: string, h: number, vals: object }}
   */
  function render(d, st0 = {}, W = 640, env = null, box = null) {
    const k = KINDS[d && d.kind];
    if (!k) throw new Error(`unknown diagram kind "${d && d.kind}"`);
    const s = sliderOf(d);
    const st = { x: s ? s.value : 0, mark: null, ...st0, fill: box && box.h > 120 ? box.h : 0 };
    if (st.x == null) st.x = s ? s.value : 0;
    const H = d.h || st.fill || (d.kind === 'pq' ? M.min(380, M.max(280, W * 0.62)) : W < 520 ? 240 : 280);
    const m = memo(d);
    const uid = m.uid || (m.uid = `d${++uidN}`);
    let r = k(d, st, W, H, env, uid);
    if (GRAPH.has(d.kind)) {
      // graphs are drawn in their own units and scaled to the box (at most 1.25 ×, 1.5 × when they fill a board)
      const most = st.fill ? 1.5 : 1.25;
      const fitOf = (q) => M.min(most, W / q.vw, st.fill ? st.fill / q.vh : Infinity);
      // a block diagram without a direction: top to bottom when left to right gets small (a tall board, a narrow screen)
      // and the column reads clearly bigger without getting much taller than the screen is wide
      if (d.kind === 'block' && d.direction == null && (st.fill || fitOf(r) < 0.8)) {
        const r2 = k({ ...d, direction: 'down' }, st, W, H, env, uid);
        const s2 = fitOf(r2);
        // (a row whose text would shrink below half size is unreadable: then the column wins at any height)
        if (s2 > fitOf(r) * 1.15 && (st.fill || fitOf(r) < 0.5 || r2.vh * s2 <= M.max(720, W * 1.4))) r = r2;
      }
      const sc = fitOf(r);
      const h = st.fill ? M.max(M.round(r.vh * sc), M.floor(st.fill)) : M.round(r.vh * sc);
      const ox = W / sc > r.vw + 1 ? (W / sc - r.vw) / 2 : 0;
      const oy = h / sc > r.vh + 1 ? (h / sc - r.vh) / 2 : 0;
      return { svg: `<svg width="${W}" height="${h}" viewBox="${f1(-ox)} ${f1(-oy)} ${f1(W / sc)} ${f1(h / sc)}" role="img" aria-label="${esc(d.title || d.kind)}">${r.svg}</svg>`, h, vals: r.vals || {}, scale: sc };
    }
    return { svg: `<svg width="${W}" height="${r.h}" viewBox="0 0 ${W} ${r.h}" role="img" aria-label="${esc(d.title || d.kind)}">${r.svg}</svg>`, h: r.h, vals: r.vals || {}, scale: 1 };
  }

  /** Text of the readouts at a slider value: [{ text, warn }]. */
  function readouts(d, st) {
    const s = sliderOf(d);
    const x0 = st.x != null ? st.x : s ? s.value : 0;
    const x = s && s.index ? M.round(x0) : x0;
    const ser = d.kind === 'chart' ? seriesMap(d) : null;
    return (d.readouts || []).map((r) => {
      let v;
      try {
        if (r.k) v = st.vals ? st.vals[r.k] : NaN;
        else if (r.live) v = st.live ? st.live[r.live] : NaN;
        else v = fn(r.f)(0, x, ser);
      } catch (e) { v = NaN; }
      const txt = typeof v === 'number' && M.abs(v) === Infinity && r.inf ? r.inf : `${nf(v, r.d ?? 1)}${r.u ? ' ' + r.u : ''}`;
      let warn = false;
      try { warn = r.warn ? !!fn(r.warn)(v, x, ser) : false; } catch (e) { warn = false; }
      return { text: txt, warn, value: v };
    });
  }

  /** What the slider output shows. */
  function sliderText(d, x) {
    const s = sliderOf(d);
    if (!s) return '';
    if (d.kind === 'chart') {
      const a = d.axis || {};
      const i = M.max(0, M.min(chartLength(d) - 1, M.round(x)));
      return Array.isArray(a.categories) ? String(a.categories[i]) : Array.isArray(a.values) ? `${tickLabel(a.values[i])} ${a.unit || ''}`.trim() : String(i);
    }
    return `${nf(x, s.d ?? 1)} ${s.unit || ''}`.trim();
  }

  /**
   * HTML of a figure: caption, plot box, slider and readouts. The plot is drawn
   * by mount() in the browser. o: { cls: class prefix (default "pgl-dg"), id: slider id, title: false }
   */
  function figureHTML(d, o = {}) {
    const p = o.cls || 'pgl-dg';
    const s = sliderOf(d);
    let sl = '';
    if (s) {
      const v = s.log ? M.round((1000 * M.log(s.value / s.min)) / M.log(s.max / s.min)) : s.value;
      const attrs = s.log ? `min="0" max="1000" step="1" value="${v}"` : `min="${s.min}" max="${s.max}" step="${s.step || (s.max - s.min) / 100}" value="${s.value}"`;
      const id = o.id || `${p}-sl-${++uidN}`;
      const lock = d.follow ? ' data-follow="1"' : '';
      sl = `<label class="${p}-sl" for="${esc(id)}"${lock}><span>${esc(s.label || 'Value')}${d.follow ? ' <i>live</i>' : ''}</span><input id="${esc(id)}" type="range" ${attrs}><output>${esc(sliderText(d, s.value))}</output></label>`;
    }
    const ro = readouts(d, { x: s ? s.value : 0 });
    const roHTML = ro.length ? `<div class="${p}-ro">${ro.map((r, i) => `<div${r.warn ? ' class="warn"' : ''}><b data-dg-ro>${esc(d.readouts[i].k || d.readouts[i].live ? '–' : r.text)}</b><span>${esc(d.readouts[i].l || '')}</span></div>`).join('')}</div>` : '';
    return `${d.title && o.title !== false ? `<figcaption>${esc(d.title)}</figcaption>` : ''}<div class="${p}-plot" data-dg-plot></div>${sl}${roHTML}${d.note ? `<p class="${p}-note">${esc(d.note)}</p>` : ''}`;
  }

  /** Shrinks labels longer than the drawing and slides labels back inside it (browser only). */
  function fit(svg, W, H) {
    if (!svg || !svg.querySelectorAll) return;
    const vb = svg.viewBox && svg.viewBox.baseVal;
    const sc = vb && vb.width ? W / vb.width : 1;
    const x0 = vb ? vb.x : 0;
    const vW = vb && vb.width ? vb.width : W;
    for (const t of svg.querySelectorAll('text')) {
      let b;
      try { b = t.getBBox(); } catch (e) { continue; }
      if (!b.width) continue;
      const rot = t.hasAttribute('transform');
      const room = (rot ? H / sc : vW) - 6;
      if (b.width > room) {
        const fs = parseFloat(getComputedStyle(t).fontSize) || 13;
        t.style.fontSize = ((fs * room) / b.width).toFixed(2) + 'px';
        b = t.getBBox();
      }
      if (rot) continue;
      const dx = b.x < x0 + 2 ? x0 + 2 - b.x : b.x + b.width > x0 + vW - 2 ? x0 + vW - 2 - (b.x + b.width) : 0;
      if (dx) t.setAttribute('x', (+t.getAttribute('x') + dx).toFixed(1));
    }
  }

  /** Kinds that change with live values of a running station. */
  const isLive = (d) => !!d && (d.kind === 'trend' || (d.kind === 'pq' && d.live) || d.kind === 'single-line' || !!d.follow || (d.readouts || []).some((r) => r.live));

  /**
   * Makes a figure (made by figureHTML) live in the browser: draws it at the
   * width of its box, redraws on resize, slider, live values, set() and mark().
   * @param {HTMLElement} fig
   * @param {object} d diagram spec
   * @param {object} [o] { key(element) → action key | null, drive(key, value), onDraw(fig) }
   */
  function mount(fig, d, o = {}) {
    const plot = fig.querySelector('[data-dg-plot]');
    const input = fig.querySelector('input[type=range]');
    const out = fig.querySelector('output');
    const roEls = [...fig.querySelectorAll('[data-dg-ro]')];
    const s = sliderOf(d);
    const toX = (v) => (s && s.log ? s.min * M.pow(s.max / s.min, v / 1000) : +v);
    const fromX = (x) => (s && s.log ? M.round((1000 * M.log(x / s.min)) / M.log(s.max / s.min)) : x);
    const st = { x: s ? s.value : 0, mark: null, live: null, hist: [], open: {}, vals: {} };
    const keys = new Map();
    const env = { key: (el) => { if (!o.key) return null; if (!keys.has(el)) keys.set(el, o.key(el, d)); return keys.get(el); } };
    let lastW = 0;
    let lastSvg = '';
    let dead = false;
    const draw = () => {
      if (dead) return;
      const W = M.max(240, M.floor(plot.clientWidth || 600));
      lastW = W;
      const fillH = fig.hasAttribute('data-fill') ? M.floor(plot.clientHeight || 0) : 0;
      let r;
      try { r = render(d, st, W, env, fillH ? { h: fillH } : null); } catch (e) { r = { svg: `<svg width="${W}" height="40">${text(10, 24, 'This diagram could not be drawn: ' + e.message)}</svg>`, h: 40, vals: {} }; }
      // the same picture again (a live value that changes nothing): keep the elements, so clicks and focus stay
      const same = r.svg === lastSvg && plot.firstChild;
      if (!same) {
        plot.innerHTML = r.svg;
        lastSvg = r.svg;
        fit(plot.firstChild, W, r.h);
      }
      st.vals = r.vals || {};
      if (out && s) out.textContent = sliderText(d, st.x);
      readouts(d, st).forEach((x, i) => {
        if (!roEls[i]) return;
        roEls[i].textContent = x.text;
        roEls[i].parentElement.classList.toggle('warn', x.warn);
      });
      if (o.onDraw && !same) o.onDraw(fig);
    };
    const setX = (v) => {
      if (!s || !Number.isFinite(+v)) return;
      st.x = M.max(s.min, M.min(s.max, s.index ? M.round(+v) : +v));
      if (input) input.value = fromX(st.x);
    };
    if (input) {
      input.addEventListener('input', () => {
        st.x = toX(input.value);
        if (o.drive && d.drive) o.drive(d.drive, st.x, d);
        draw();
      });
    }
    // switches the diagram owns (not bound to the station): a click opens or closes them
    plot.addEventListener('click', (e) => {
      const g = e.target.closest && e.target.closest('.local[data-brk]');
      if (!g) return;
      const k = g.getAttribute('data-brk');
      const el = k[0] === 'n' ? (d.nodes || [])[+k.slice(1)] : (d.links || [])[+k.slice(1)];
      if (!el) return;
      const id = el.id != null ? String(el.id) : `${k[0]}${k.slice(1)}`;
      const cur = id in st.open ? st.open[id] : el.state === 'open';
      st.open[id] = !cur;
      draw();
    });
    plot.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('.local[data-brk]')) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
    });
    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      let lastH = 0;
      ro = new ResizeObserver(() => {
        const h = fig.hasAttribute('data-fill') ? M.floor(plot.clientHeight || 0) : 0;
        if (M.floor(plot.clientWidth || 0) !== lastW || h !== lastH) { lastH = h; draw(); }
      });
      ro.observe(plot);
    }
    draw();
    return {
      spec: d,
      el: fig,
      /** Moves the slider. */
      set(v) { setX(v); draw(); },
      /** Highlights an element (node, line, bar, vector, series) by id; null clears. */
      mark(id) { st.mark = id == null || id === '' ? null : String(id); draw(); },
      /** New live values of the running station ({ P, Q, soc, frequency, breakers, … }). */
      live(v) {
        st.live = v;
        if (d.kind === 'trend' && v) {
          st.hist.push({ t: v.time != null ? v.time : Date.now() / 1000, v });
          const keep = (d.span || 60) + 5;
          while (st.hist.length > 2 && st.hist[st.hist.length - 1].t - st.hist[0].t > keep) st.hist.shift();
        }
        if (d.follow && v && Number.isFinite(v[d.follow])) setX(v[d.follow]);
        if (isLive(d)) draw();
      },
      state: () => ({ x: s ? +st.x.toFixed(6) : null, mark: st.mark, open: { ...st.open } }),
      reset() { st.mark = null; st.open = {}; st.hist = []; setX(s ? s.value : 0); draw(); },
      /** Draws again from scratch (after a web font arrived). */
      redraw() { lastSvg = ''; draw(); },
      destroy() { dead = true; if (ro) ro.disconnect(); },
    };
  }

  return { compile, evaluate, render, readouts, sliderOf, sliderText, figureHTML, mount, fit, layoutGraph, energize, simNadir, isLive, chartLength, KINDS: Object.keys(KINDS), COLORS, SYMBOLS, LEVELS, LIVE, FUNCS: Object.keys(FUNCS), CONSTS: Object.keys(CONSTS) };
}

/** The engine as text for a page script: `const K = ${DIAGRAM_KIT_JS};` */
export const DIAGRAM_KIT_JS = `(${diagramKit.toString()})()`;
