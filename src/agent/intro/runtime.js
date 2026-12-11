/**
 * Browser side of the equipment intro pages: draws every diagram as SVG at the width
 * of its box and redraws it when the slider moves. Nothing here runs in Node: the
 * function is turned into text and put into the page (see intro.js).
 *
 * Diagram kinds: curve (lines over an axis, the slider moves a marker or changes the
 * lines), bars (horizontal bars or one stacked bar), pq (capability circle), nadir
 * (frequency after a loss of generation) and wave (sampling of a distorted wave).
 * Formulas are JavaScript expressions of t (horizontal value) and x (slider value).
 */
function introRuntime() {
  'use strict';
  const el = document.getElementById('pgl-intro-data');
  if (!el) return;
  const data = JSON.parse(el.textContent);
  const MATH = 'const {sqrt,log,log10,exp,pow,min,max,abs,PI,sin,cos,round,floor,ceil,tanh,hypot,sign}=Math;';
  const cache = new Map();
  const fn = (s) => {
    if (typeof s === 'number') return () => s;
    if (!cache.has(s)) cache.set(s, new Function('t', 'x', MATH + 'return (' + s + ');'));
    return cache.get(s);
  };
  const nf = (v, d = 1) => (typeof v === 'string' ? v : !Number.isFinite(v) ? '–' : Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const C = (c) => (!c ? 'var(--lv)' : c[0] === '#' ? c : `var(--${c})`);
  const nice = (r) => {
    const e = Math.pow(10, Math.floor(Math.log10(r)));
    const f = r / e;
    return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * e;
  };
  const tickLabel = (v) => {
    const a = Math.abs(v);
    if (a === 0) return '0';
    if (a >= 10000) return nf(v, 0);
    if (a >= 1) return String(+v.toFixed(2));
    return String(+v.toPrecision(2));
  };
  function ticks(a, b, log, n) {
    const out = [];
    if (log) {
      for (let e = Math.floor(Math.log10(a)); e <= Math.ceil(Math.log10(b)); e++) {
        for (const m of [1, 2, 5]) {
          const v = m * Math.pow(10, e);
          if (v >= a * 0.999 && v <= b * 1.001) out.push(v);
        }
      }
      return out.length > 9 ? out.filter((v) => /^1/.test(v.toExponential())) : out;
    }
    const step = nice((b - a) / n);
    for (let v = Math.ceil(a / step) * step; v <= b + step * 1e-9; v += step) out.push(+v.toPrecision(12));
    return out;
  }
  function scale(a, b, r0, r1, log) {
    if (log) {
      const la = Math.log10(a);
      const lb = Math.log10(b);
      return (v) => r0 + ((Math.log10(Math.max(v, a * 1e-3)) - la) / (lb - la)) * (r1 - r0);
    }
    return (v) => r0 + ((v - a) / (b - a)) * (r1 - r0);
  }
  const samples = (a, b, log, n) => Array.from({ length: n + 1 }, (_, i) => (log ? a * Math.pow(b / a, i / n) : a + ((b - a) * i) / n));
  const sliderValues = (s) => (s ? samples(s.min, s.max, s.log, 6) : [0]);
  const mctx = document.createElement('canvas').getContext('2d');
  const tw = (str, px = 14, wt = 400) => {
    if (!mctx) return String(str).length * px * 0.52;
    mctx.font = `${wt} ${px}px Barlow,"Segoe UI",system-ui,sans-serif`;
    return mctx.measureText(String(str)).width;
  };
  // after drawing: shrink any label longer than the diagram, then slide labels back inside it
  function fit(svg, W, H) {
    for (const t of svg.querySelectorAll('text')) {
      let b;
      try { b = t.getBBox(); } catch (e) { continue; }
      if (!b.width) continue;
      const rot = t.hasAttribute('transform');
      const room = (rot ? H : W) - 6;
      if (b.width > room) {
        const fs = parseFloat(getComputedStyle(t).fontSize) || 13;
        t.style.fontSize = ((fs * room) / b.width).toFixed(2) + 'px';
        b = t.getBBox();
      }
      if (rot) continue;
      const dx = b.x < 2 ? 2 - b.x : b.x + b.width > W - 2 ? W - 2 - (b.x + b.width) : 0;
      if (dx) t.setAttribute('x', (+t.getAttribute('x') + dx).toFixed(1));
    }
  }
  const text = (x, y, s, o = {}) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}"${o.anchor ? ` text-anchor="${o.anchor}"` : ''} class="${o.cls || 'tl'}"${o.color ? ` style="fill:${C(o.color)}"` : ''}>${esc(s)}</text>`;

  /* ---------- curve ---------- */
  function yRange(d, ax) {
    if (d._yr) return d._yr;
    const ys = [];
    for (const x of sliderValues(d.x)) {
      for (const l of d.lines) for (const t of samples(ax.min, ax.max, ax.log, 40)) ys.push(fn(l.f)(t, x));
    }
    for (const m of d.hmarks || []) ys.push(m.v);
    const ok = ys.filter((v) => Number.isFinite(v) && (!d.y.log || v > 0));
    let lo = d.y.min ?? Math.min(0, ...ok);
    let hi = d.y.max ?? Math.max(...ok) * (d.y.log ? 2 : 1.08);
    if (d.y.log) lo = d.y.min ?? Math.max(Math.min(...ok), hi / 1e4);
    if (!(hi > lo)) hi = lo + 1;
    d._yr = [lo, hi];
    return d._yr;
  }
  function curve(d, x, W, H) {
    const ax = d.axis || d.x;
    const P = { l: 52, r: 12, t: 12, b: 38 };
    const [y0, y1] = yRange(d, ax);
    const sx = scale(ax.min, ax.max, P.l, W - P.r, ax.log);
    const sy = scale(y0, y1, H - P.b, P.t, d.y.log);
    let s = '';
    for (const z of d.zones || []) {
      const ya = sy(Math.min(y1, z.y1 ?? y1));
      const yb = sy(Math.max(y0, z.y0 ?? y0));
      s += `<rect x="${P.l}" y="${ya.toFixed(1)}" width="${W - P.l - P.r}" height="${Math.max(0, yb - ya).toFixed(1)}" style="fill:${C(z.color || 'bad')}" opacity=".1"/>`;
      if (z.label) s += text(W - P.r - 4, ya + 13, z.label, { anchor: 'end', cls: 'tz', color: z.color || 'bad' });
    }
    for (const v of ticks(y0, y1, d.y.log, Math.max(3, Math.round(H / 60)))) {
      const y = sy(v);
      s += `<line x1="${P.l}" x2="${W - P.r}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" class="grid"/>` + text(P.l - 6, y + 4, tickLabel(v), { anchor: 'end' });
    }
    for (const v of ticks(ax.min, ax.max, ax.log, Math.max(3, Math.round(W / 90)))) {
      const xx = sx(v);
      s += `<line x1="${xx.toFixed(1)}" x2="${xx.toFixed(1)}" y1="${P.t}" y2="${H - P.b}" class="grid"/>` + text(xx, H - P.b + 16, tickLabel(v), { anchor: 'middle' });
    }
    s += text((P.l + W - P.r) / 2, H - 4, ax.label + (ax.unit ? ` (${ax.unit})` : ''), { anchor: 'middle', cls: 'ta' });
    s += `<text transform="translate(12 ${((P.t + H - P.b) / 2).toFixed(1)}) rotate(-90)" text-anchor="middle" class="ta">${esc(d.y.label + (d.y.unit ? ` (${d.y.unit})` : ''))}</text>`;
    for (const m of d.hmarks || []) {
      if (m.v < y0 || m.v > y1) continue;
      const y = sy(m.v);
      s += `<line x1="${P.l}" x2="${W - P.r}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" class="lim" style="stroke:${C(m.color || 'bad')}"/>` + text(W - P.r - 4, y - 5, m.label, { anchor: 'end', cls: 'tm', color: m.color || 'bad' });
    }
    for (const m of d.vmarks || []) {
      const v = fn(m.v)(0, x);
      if (!(v >= ax.min && v <= ax.max)) continue;
      const xx = sx(v);
      s += `<line x1="${xx.toFixed(1)}" x2="${xx.toFixed(1)}" y1="${P.t}" y2="${H - P.b}" class="lim" style="stroke:${C(m.color || 'mute')}"/>` + text(xx + 4, P.t + 12, m.label, { cls: 'tm', color: m.color || 'mute', anchor: xx > W * 0.7 ? 'end' : 'start' });
    }
    const ts = samples(ax.min, ax.max, ax.log, Math.min(400, Math.max(120, Math.round(W / 2))));
    d.lines.forEach((l, k) => {
      const f = fn(l.f);
      let path = '';
      let pen = false;
      let last = null;
      for (const t of ts) {
        const v = f(t, x);
        if (!Number.isFinite(v) || (d.y.log && (v < y0 / 1.2 || v > y1 * 1.2))) { pen = false; continue; }
        const yy = Math.max(P.t - 2, Math.min(H - P.b + 2, sy(v)));
        path += (pen ? 'L' : 'M') + sx(t).toFixed(1) + ' ' + yy.toFixed(1);
        pen = true;
        last = [sx(t), yy];
      }
      s += `<path d="${path}" class="ln${l.dash ? ' dash' : ''}" style="stroke:${C(l.color || ['lv', 'dc', 'mv', 'data', 'hv'][k % 5])}"/>`;
      if (l.label) {
        const t = l.at != null ? l.at : ax.log ? ax.min * Math.pow(ax.max / ax.min, 0.62 + 0.08 * k) : ax.min + (ax.max - ax.min) * (0.62 + 0.08 * k);
        const v = f(t, x);
        if (Number.isFinite(v) && v >= y0 && v <= y1) s += text(sx(t) + 4, sy(v) - 7, l.label, { cls: 'tlab', color: l.color || ['lv', 'dc', 'mv', 'data', 'hv'][k % 5] });
        else if (last) s += text(last[0] - 4, last[1] - 7, l.label, { cls: 'tlab', anchor: 'end', color: l.color || ['lv', 'dc', 'mv', 'data', 'hv'][k % 5] });
      }
    });
    const mt = d.axis ? (d.at != null ? fn(d.at)(0, x) : null) : x;
    if (mt != null && mt >= ax.min && mt <= ax.max) {
      const xx = sx(mt);
      s += `<line x1="${xx.toFixed(1)}" x2="${xx.toFixed(1)}" y1="${P.t}" y2="${H - P.b}" class="mark"/>`;
      d.lines.forEach((l, k) => {
        if (l.dot === false) return;
        const v = fn(l.f)(mt, x);
        if (Number.isFinite(v) && v >= y0 && v <= y1) s += `<circle cx="${xx.toFixed(1)}" cy="${sy(v).toFixed(1)}" r="5" class="dot" style="fill:${C(l.color || ['lv', 'dc', 'mv', 'data', 'hv'][k % 5])}"/>`;
      });
    }
    return s;
  }

  /* ---------- bars ---------- */
  function barMax(d) {
    if (d._max) return d._max;
    let m = d.max ?? 0;
    if (d.max == null) {
      for (const x of sliderValues(d.x)) {
        const vals = d.items.map((it) => fn(it.f)(0, x)).filter(Number.isFinite);
        m = Math.max(m, d.stack ? vals.reduce((a, b) => a + b, 0) : Math.max(...vals));
      }
      for (const l of d.limits || []) m = Math.max(m, fn(l.v)(0, d.x ? d.x.value : 0));
      m *= 1.08;
    }
    d._max = m || 1;
    return d._max;
  }
  function bars(d, x, W) {
    const max = barMax(d);
    let s = '';
    if (d.stack) {
      // a time budget: one row per step, each bar starts where the previous one ended
      // labels sit left of the bars when they fit, above them on a narrow screen
      const need = Math.max(tw('Total', 14, 700), ...d.items.map((it) => tw(it.label, 14, 700))) + 6;
      const side = need <= W * 0.42;
      const lw = side ? Math.max(60, need) : 0;
      const L = side ? lw + 10 : 4;
      const R = W - 78;
      const sx = scale(0, max, L, R);
      const rowH = side ? 30 : 46;
      const off = side ? 0 : 16;
      const rows = d.items.length + 1;
      const h = rows * rowH + 34;
      const label = (y, str, cls) => (side ? text(lw, y + 15, str, { anchor: 'end', cls }) : text(L, y + 12, str, { cls }));
      let acc = 0;
      d.items.forEach((it, k) => {
        const v = Math.max(0, fn(it.f)(0, x));
        const y = 24 + k * rowH;
        const a = sx(acc);
        const b = Math.max(a + 3, sx(Math.min(max, acc + v)));
        const hi = it.hi ? fn(it.hi)(0, x) : false;
        s += label(y, it.label, hi ? 'tb hi' : 'tb');
        s += `<rect x="${a.toFixed(1)}" y="${y + 3 + off}" width="${(b - a).toFixed(1)}" height="18" rx="3" style="fill:${C(it.color || ['lv', 'mv', 'dc', 'data', 'hv'][k % 5])}"/>`;
        s += text(b + 6, y + 17 + off, `${nf(v, d.d ?? 0)} ${d.unit || ''}`, { cls: 'tv' });
        acc += v;
      });
      const yt = 24 + d.items.length * rowH;
      s += `<line x1="${L}" x2="${R}" y1="${yt - 3}" y2="${yt - 3}" class="grid"/>`;
      s += label(yt + 1, 'Total', 'tb hi');
      s += `<rect x="${L}" y="${yt + 3 + off}" width="${Math.max(3, sx(Math.min(max, acc)) - L).toFixed(1)}" height="18" rx="3" style="fill:var(--ink)" opacity=".85"/>`;
      s += text(sx(Math.min(max, acc)) + 6, yt + 18 + off, `${nf(acc, d.d ?? 0)} ${d.unit || ''}`, { cls: 'tv' });
      for (const l of d.limits || []) {
        const v = fn(l.v)(0, x);
        if (!(v <= max)) continue;
        const xx = sx(v);
        s += `<line x1="${xx.toFixed(1)}" x2="${xx.toFixed(1)}" y1="14" y2="${h - 8}" class="lim" style="stroke:${C(l.color || 'bad')}"/>` + text(xx + 4, 12, l.label, { cls: 'tm', color: l.color || 'bad', anchor: xx > W * 0.7 ? 'end' : 'start' });
      }
      return { svg: s, h };
    }
    const need = Math.max(...d.items.map((it) => tw(it.label, 14, 700))) + 6;
    const side = need <= W * 0.42;
    const lw = side ? Math.max(60, need) : 0;
    const L = side ? lw + 8 : 4;
    const R = W - 74;
    const sx = scale(0, max, L, R);
    const rowH = side ? 34 : 50;
    const off = side ? 0 : 16;
    const h = d.items.length * rowH + 30;
    d.items.forEach((it, k) => {
      const v = fn(it.f)(0, x);
      const y = 22 + k * rowH;
      const hi = it.hi ? fn(it.hi)(0, x) : false;
      s += side ? text(lw, y + 15, it.label, { anchor: 'end', cls: hi ? 'tb hi' : 'tb' }) : text(L, y + 12, it.label, { cls: hi ? 'tb hi' : 'tb' });
      s += `<rect x="${L}" y="${y + 3 + off}" width="${Math.max(0, sx(Math.max(0, Math.min(v, max))) - L).toFixed(1)}" height="20" rx="3" style="fill:${C(it.color || 'lv')}" opacity="${hi || !d.items.some((q) => q.hi) ? 1 : 0.45}"/>`;
      s += text(sx(Math.max(0, Math.min(v, max))) + 6, y + 18 + off, `${nf(v, d.d ?? 0)} ${d.unit || ''}`, { cls: 'tv' });
    });
    for (const l of d.limits || []) {
      const v = fn(l.v)(0, x);
      if (!(v <= max)) continue;
      const xx = sx(v);
      s += `<line x1="${xx.toFixed(1)}" x2="${xx.toFixed(1)}" y1="14" y2="${h - 8}" class="lim" style="stroke:${C(l.color || 'bad')}"/>` + text(xx + 4, 12, l.label, { cls: 'tm', color: l.color || 'bad', anchor: xx > W * 0.7 ? 'end' : 'start' });
    }
    return { svg: s, h };
  }

  /* ---------- P-Q capability circle ---------- */
  function pq(d, x, W, H) {
    const S = d.S;
    const pm = d.Pmax ?? S;
    const r = Math.min(W - 120, H - 70) / 2;
    const cx = W / 2;
    const cy = H / 2 - 4;
    const k = r / S;
    const qx = Math.sqrt(Math.max(0, S * S - x * x));
    let s = `<line x1="${cx - r - 30}" x2="${cx + r + 30}" y1="${cy}" y2="${cy}" class="axis"/><line x1="${cx}" x2="${cx}" y1="${cy - r - 22}" y2="${cy + r + 22}" class="axis"/>`;
    s += `<circle cx="${cx}" cy="${cy}" r="${r.toFixed(1)}" class="pqc"/>`;
    const a = Math.min(1, pm / S);
    const yq = Math.sqrt(1 - a * a) * r;
    s += `<path d="M${cx - a * r} ${cy - yq} A${r} ${r} 0 0 1 ${cx + a * r} ${cy - yq} L${cx + a * r} ${cy + yq} A${r} ${r} 0 0 1 ${cx - a * r} ${cy + yq} Z" class="pqa"/>`;
    if (pm < S) for (const sg of [-1, 1]) s += `<line x1="${cx + sg * a * r}" x2="${cx + sg * a * r}" y1="${cy - yq}" y2="${cy + yq}" class="lim" style="stroke:var(--dis)"/>`;
    const px = cx + x * k;
    s += `<line x1="${px.toFixed(1)}" x2="${px.toFixed(1)}" y1="${(cy - qx * k).toFixed(1)}" y2="${(cy + qx * k).toFixed(1)}" class="pqline"/>`;
    s += `<circle cx="${px.toFixed(1)}" cy="${(cy - qx * k).toFixed(1)}" r="5" class="dot" style="fill:var(--mv)"/><circle cx="${px.toFixed(1)}" cy="${(cy + qx * k).toFixed(1)}" r="5" class="dot" style="fill:var(--mv)"/><circle cx="${px.toFixed(1)}" cy="${cy}" r="6" class="dot" style="fill:var(--dc)"/>`;
    s += text(cx + r + 30, cy + 18, 'discharge P →', { anchor: 'end', cls: 'ta' }) + text(cx - r - 30, cy + 18, '← charge P', { cls: 'ta' });
    const narrow = W < 480;
    s += text(cx + 8, cy - r - 10, narrow ? '+Q gives' : '+Q gives reactive power', { cls: 'ta' }) + text(cx + 8, cy + r + 20, narrow ? '−Q absorbs' : '−Q absorbs reactive power', { cls: 'ta' });
    s += text(cx + r * 0.72 + 6, cy - r * 0.72 - 6, `S = ${nf(S, 2)} ${d.unit || 'MVA'}`, { cls: 'tm', color: 'mute' });
    return s;
  }

  /* ---------- frequency after a loss of generation ---------- */
  function simNadir(d, delay) {
    const dt = 0.01;
    let f = 0;
    let pg = 0;
    const out = [];
    for (let t = 0; t <= d.tEnd + 1e-9; t += dt) {
      const pb = delay == null || t < delay ? 0 : d.Pb * Math.min(1, (t - delay) / d.ramp);
      out.push([t, d.f0 * (1 + f)]);
      const dP = t >= 0.5 ? d.dP : 0;
      pg += ((t >= 0.5 ? -f / d.R : 0) - pg) * (dt / d.Tg);
      f += ((-dP + pg + pb - d.D * f) / (2 * d.H)) * dt;
    }
    return out;
  }
  function nadir(d, x, W, H, fig) {
    const a = simNadir(d, null);
    const b = simNadir(d, 0.5 + x);
    const lo = Math.min(...a.map((p) => p[1]), d.ufls ?? Infinity) - 0.05;
    const P = { l: 52, r: 12, t: 12, b: 38 };
    const sx = scale(0, d.tEnd, P.l, W - P.r);
    const sy = scale(lo, d.f0 + 0.05, H - P.b, P.t);
    let s = '';
    for (const v of ticks(lo, d.f0 + 0.05, false, 4)) s += `<line x1="${P.l}" x2="${W - P.r}" y1="${sy(v).toFixed(1)}" y2="${sy(v).toFixed(1)}" class="grid"/>` + text(P.l - 6, sy(v) + 4, v.toFixed(2), { anchor: 'end' });
    for (const v of ticks(0, d.tEnd, false, 5)) s += text(sx(v), H - P.b + 16, tickLabel(v), { anchor: 'middle' });
    s += text((P.l + W - P.r) / 2, H - 4, 'Time after the loss of a power plant (s)', { anchor: 'middle', cls: 'ta' });
    s += `<text transform="translate(12 ${((P.t + H - P.b) / 2).toFixed(1)}) rotate(-90)" text-anchor="middle" class="ta">Frequency (Hz)</text>`;
    if (d.ufls) s += `<line x1="${P.l}" x2="${W - P.r}" y1="${sy(d.ufls).toFixed(1)}" y2="${sy(d.ufls).toFixed(1)}" class="lim" style="stroke:var(--bad)"/>` + text(W - P.r - 4, sy(d.ufls) - 5, `${d.ufls} Hz: first load shedding stage`, { anchor: 'end', cls: 'tm', color: 'bad' });
    const path = (pts) => pts.filter((_, i) => i % 3 === 0).map((p, i) => (i ? 'L' : 'M') + sx(p[0]).toFixed(1) + ' ' + sy(p[1]).toFixed(1)).join('');
    s += `<path d="${path(a)}" class="ln dash" style="stroke:var(--mute)"/><path d="${path(b)}" class="ln" style="stroke:var(--data)"/>`;
    const na = a.reduce((m, p) => (p[1] < m[1] ? p : m));
    const nb = b.reduce((m, p) => (p[1] < m[1] ? p : m));
    s += `<circle cx="${sx(na[0]).toFixed(1)}" cy="${sy(na[1]).toFixed(1)}" r="5" class="dot" style="fill:var(--mute)"/><circle cx="${sx(nb[0]).toFixed(1)}" cy="${sy(nb[1]).toFixed(1)}" r="5" class="dot" style="fill:var(--data)"/>`;
    s += text(sx(na[0]) + 8, sy(na[1]) + 16, 'without storage', { cls: 'tlab', color: 'mute' }) + text(sx(nb[0]) + 8, sy(nb[1]) - 8, 'with storage', { cls: 'tlab', color: 'data' });
    fig._vals = { nadirWith: nb[1], nadirWithout: na[1], gain: (nb[1] - na[1]) * 1000, rocof: ((a[60][1] - a[51][1]) / 0.09) };
    return s;
  }

  /* ---------- sampling a distorted wave ---------- */
  function wave(d, x, W, H) {
    const P = { l: 40, r: 10, t: 10, b: 34 };
    const T = d.ms || 40;
    const sig = (ms) => {
      const w = (2 * Math.PI * 50 * ms) / 1000;
      let v = Math.sin(w);
      for (const [n, a] of d.harm || []) v += a * Math.sin(n * w);
      if (d.spike && ms > d.spike[0]) v += d.spike[1] * Math.exp(-(ms - d.spike[0]) / 0.6) * Math.sin(2 * Math.PI * 2.2 * (ms - d.spike[0]));
      return v;
    };
    const sx = scale(0, T, P.l, W - P.r);
    const sy = scale(-1.8, 1.8, H - P.b, P.t);
    let s = `<line x1="${P.l}" x2="${W - P.r}" y1="${sy(0)}" y2="${sy(0)}" class="axis"/>`;
    for (const v of ticks(0, T, false, 4)) s += text(sx(v), H - P.b + 16, tickLabel(v), { anchor: 'middle' });
    s += text((P.l + W - P.r) / 2, H - 4, 'Time (ms)', { anchor: 'middle', cls: 'ta' });
    let p = '';
    for (let i = 0; i <= 600; i++) {
      const ms = (T * i) / 600;
      p += (i ? 'L' : 'M') + sx(ms).toFixed(1) + ' ' + sy(sig(ms)).toFixed(1);
    }
    s += `<path d="${p}" class="ln thin" style="stroke:var(--mute)"/>`;
    const step = 1000 / x;
    let q = '';
    let dots = '';
    let i = 0;
    for (let ms = 0; ms <= T + 1e-9; ms += step, i++) {
      q += (i ? 'L' : 'M') + sx(ms).toFixed(1) + ' ' + sy(sig(ms)).toFixed(1);
      if (step * (W / T) > 5) dots += `<circle cx="${sx(ms).toFixed(1)}" cy="${sy(sig(ms)).toFixed(1)}" r="3" class="dot" style="fill:var(--lv)"/>`;
    }
    s += `<path d="${q}" class="ln" style="stroke:var(--lv)"/>` + dots;
    s += text(W - P.r - 4, P.t + 12, 'grey: the real wave · blue: what the recorder stores', { anchor: 'end', cls: 'tm', color: 'mute' });
    return s;
  }

  /* ---------- wiring ---------- */
  const figs = [...document.querySelectorAll('figure.dg')];
  const draws = [];
  for (const fig of figs) {
    const d = data.diagrams[+fig.dataset.i];
    const box = fig.querySelector('.plot');
    const input = fig.querySelector('input');
    const out = fig.querySelector('output');
    const ro = [...fig.querySelectorAll('.ro b')];
    const s = d.x;
    const toX = (v) => (s.log ? s.min * Math.pow(s.max / s.min, v / 1000) : +v);
    let x = s.value;
    const draw = () => {
      const W = Math.max(280, box.clientWidth);
      let svg = '';
      let H = d.h || (W < 520 ? 240 : 280);
      try {
        if (d.kind === 'curve') svg = curve(d, x, W, H);
        else if (d.kind === 'bars') { const r = bars(d, x, W); svg = r.svg; H = r.h; }
        else if (d.kind === 'pq') { H = Math.min(380, Math.max(280, W * 0.62)); svg = pq(d, x, W, H); }
        else if (d.kind === 'nadir') svg = nadir(d, x, W, H, fig);
        else if (d.kind === 'wave') { H = d.h || 220; svg = wave(d, x, W, H); }
      } catch (e) {
        svg = text(10, 20, 'This diagram could not be drawn: ' + e.message);
      }
      box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${svg}</svg>`;
      fit(box.firstChild, W, H);
      out.textContent = `${nf(x, s.d ?? 1)} ${s.unit || ''}`.trim();
      (d.readouts || []).forEach((r, i) => {
        if (!ro[i]) return;
        let v;
        try { v = r.k ? fig._vals?.[r.k] : fn(r.f)(0, x); } catch (e) { v = NaN; }
        ro[i].textContent = typeof v === 'number' && Math.abs(v) === Infinity && r.inf ? r.inf : `${nf(v, r.d ?? 1)}${r.u ? ' ' + r.u : ''}`;
        let warn = false;
        try { warn = r.warn ? !!fn(r.warn)(v, x) : false; } catch (e) { warn = false; }
        ro[i].parentElement.classList.toggle('warn', warn);
      });
    };
    input.addEventListener('input', () => { x = toX(input.value); draw(); });
    const obs = new ResizeObserver(() => draw());
    obs.observe(box);
    draws.push(draw);
    draw();
  }
  // labels are measured, so draw again once the web font has arrived
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => draws.forEach((f) => f()));
  window.__pglIntroOk = true;
}

export const INTRO_JS = `(${introRuntime.toString()})();`;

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
`;
