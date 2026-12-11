/**
 * A very small, safe expression language for layout templates.
 *
 *   "B${i}"             → "B3"
 *   "T${ceil(i/2)}.hv"  → "T2.hv"
 *   "${i*12.5}"         → 37.5   (a string that is only one ${...} becomes a number)
 *
 * Supported: numbers, variables, + - * / % ** , parentheses, unary minus,
 * comparison (< <= > >= == !=), the ternary  a ? b : c,  and the functions
 * floor ceil round min max abs pad(n, width).
 * No property access and no eval(): layout files cannot run code.
 */

const FUNCS = {
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  min: Math.min,
  max: Math.max,
  abs: Math.abs,
  pad: (n, w = 2) => String(n).padStart(w, '0'),
};

function tokenize(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) {
      let j = i + 1;
      while (j < src.length && /[0-9.eE]/.test(src[j])) j++;
      out.push({ t: 'num', v: parseFloat(src.slice(i, j)) });
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
      out.push({ t: 'id', v: src.slice(i, j) });
      i = j;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (['**', '<=', '>=', '==', '!='].includes(two)) { out.push({ t: 'op', v: two }); i += 2; continue; }
    if ('+-*/%(),?:<>'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
    throw new Error(`Unexpected "${c}" in expression "${src}"`);
  }
  return out;
}

/** Evaluates an expression string with the given variables. */
export function evaluate(src, vars = {}) {
  const tk = tokenize(src);
  let k = 0;
  const peek = () => tk[k];
  const eat = (v) => {
    const t = tk[k];
    if (!t || (v && t.v !== v)) throw new Error(`Expected "${v}" in expression "${src}"`);
    k++;
    return t;
  };
  function primary() {
    const t = peek();
    if (!t) throw new Error(`Unexpected end of expression "${src}"`);
    if (t.t === 'num') { k++; return t.v; }
    if (t.v === '(') { k++; const v = ternary(); eat(')'); return v; }
    if (t.v === '-') { k++; return -unary(); }
    if (t.v === '+') { k++; return +unary(); }
    if (t.t === 'id') {
      k++;
      if (peek() && peek().v === '(') {
        const fn = FUNCS[t.v];
        if (!fn) throw new Error(`Unknown function "${t.v}" in "${src}"`);
        k++;
        const args = [];
        if (peek() && peek().v !== ')') {
          args.push(ternary());
          while (peek() && peek().v === ',') { k++; args.push(ternary()); }
        }
        eat(')');
        return fn(...args);
      }
      if (!(t.v in vars)) throw new Error(`Unknown variable "${t.v}" in "${src}"`);
      return vars[t.v];
    }
    throw new Error(`Unexpected "${t.v}" in expression "${src}"`);
  }
  function unary() { return primary(); }
  function power() {
    let v = unary();
    while (peek() && peek().v === '**') { k++; v = v ** unary(); }
    return v;
  }
  function term() {
    let v = power();
    while (peek() && ['*', '/', '%'].includes(peek().v)) {
      const op = tk[k++].v;
      const r = power();
      v = op === '*' ? v * r : op === '/' ? v / r : v % r;
    }
    return v;
  }
  function sum() {
    let v = term();
    while (peek() && ['+', '-'].includes(peek().v)) {
      const op = tk[k++].v;
      const r = term();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  }
  function compare() {
    let v = sum();
    while (peek() && ['<', '<=', '>', '>=', '==', '!='].includes(peek().v)) {
      const op = tk[k++].v;
      const r = sum();
      v = op === '<' ? v < r : op === '<=' ? v <= r : op === '>' ? v > r : op === '>=' ? v >= r : op === '==' ? v == r : v != r; // eslint-disable-line eqeqeq
    }
    return v;
  }
  function ternary() {
    const c = compare();
    if (peek() && peek().v === '?') {
      k++;
      const a = ternary();
      eat(':');
      const b = ternary();
      return c ? a : b;
    }
    return c;
  }
  const v = ternary();
  if (k < tk.length) throw new Error(`Unexpected "${tk[k].v}" in expression "${src}"`);
  return v;
}

const ONE = /^\$\{([^}]*)\}$/;
const ANY = /\$\{([^}]*)\}/g;

/** Replaces ${...} in a string. A string that is exactly one ${...} returns the raw value. */
export function interpolate(str, vars) {
  if (typeof str !== 'string' || !str.includes('${')) return str;
  const m = str.match(ONE);
  if (m) return evaluate(m[1], vars);
  return str.replace(ANY, (_, e) => String(evaluate(e, vars)));
}

/** Deeply interpolates all strings of a JSON value. */
export function interpolateDeep(value, vars) {
  if (typeof value === 'string') return interpolate(value, vars);
  if (Array.isArray(value)) return value.map((v) => interpolateDeep(v, vars));
  if (value && typeof value === 'object') {
    const o = {};
    for (const [k, v] of Object.entries(value)) o[k] = interpolateDeep(v, vars);
    return o;
  }
  return value;
}
