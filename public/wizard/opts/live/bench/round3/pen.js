// The nib: one stroke as a filled shape, exactly as on nib-reference.html, plus the clock that draws and lifts every stroke.
export const NS = 'http://www.w3.org/2000/svg', INK = '#ecdcb4', DIM = '#a39168';
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), seg = (t, a, b) => clamp((t - a) / (b - a)), ease = (k) => k * k * (3 - 2 * k);
export const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
export const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0), 16777619); return ((h ^ (h >>> 13)) >>> 0) % 99991; };
export const el = (tag, at = {}, to) => { const n = document.createElementNS(NS, tag); for (const k in at) n.setAttribute(k, at[k]); to?.append(n); return n; };
const vn = (x, k = 0) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return (rnd(i + k * 57.3) * (1 - u) + rnd(i + 1 + k * 57.3) * u) * 2 - 1; };
const ghost = el('path');
export function sample(d, step = 4) { ghost.setAttribute('d', d); const L = ghost.getTotalLength(), n = Math.max(2, Math.round(L / step)), P = []; for (let i = 0; i <= n; i++) { const p = ghost.getPointAtLength(L * i / n); P.push([p.x, p.y]); } return P; }
function shape(d, W, { nib = 1, drift = 1.1, taper = 1, over = 3, seed = 0 } = {}) {
  let P = sample(d); const n = P.length - 1, closed = Math.hypot(P[0][0] - P[n][0], P[0][1] - P[n][1]) < 1.5;
  if (!closed && over) { const e = (a, b) => { const l = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; return [a[0] + (a[0] - b[0]) / l * over, a[1] + (a[1] - b[1]) / l * over]; }; P = [e(P[0], P[1]), ...P, e(P[n], P[n - 1])]; }
  const m = P.length - 1, A = [], B = []; let L = 0;
  for (let i = 0; i <= m; i++) { const p = P[Math.max(0, i - 1)], q = P[Math.min(m, i + 1)], a = Math.atan2(q[1] - p[1], q[0] - p[0]), nx = -Math.sin(a), ny = Math.cos(a);
    let w = W * (nib ? (.42 + .58 * Math.abs(Math.sin(a - .62))) : 1) * (1 + .16 * vn(i * .11, seed));
    if (taper && !closed) w *= .35 + .65 * Math.min(1, i / 3.5, (m - i) / 3.5);
    const j = drift * vn(i * .035, seed + 9), x = P[i][0] + nx * j, y = P[i][1] + ny * j; A.push((x + nx * w / 2).toFixed(1) + ',' + (y + ny * w / 2).toFixed(1)); B.push((x - nx * w / 2).toFixed(1) + ',' + (y - ny * w / 2).toFixed(1));
    if (i) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); }
  return { A, B, L };
}

// A sheet collects things to draw in order. Each has a start, a duration and set(k) for k in 0..1; lifting plays them backwards.
export function sheet(root) {
  const items = []; let at = 0;
  const push = (dur, set, step = .42) => { const it = { t0: at, dur, set, k: -1 }; at += dur * step; items.push(it); return it; };
  return {
    items, root,
    pen(d, W = 6.4, { dim, ...o } = {}) { const { A, B, L } = shape(d, W, W < 4 ? { drift: .6, over: 1.5, ...o } : o), p = el('path', dim ? { fill: DIM } : {}, root);
      return push(Math.max(.14, L / 900), (k) => { const j = Math.round(k * (A.length - 1)); if (j === p.j) return; p.j = j; p.setAttribute('d', j < 1 ? '' : 'M' + A.slice(0, j + 1).concat(B.slice(0, j + 1).reverse()).join('L') + 'Z'); }); },
    dots(d, step = 10, at2 = {}) { const P = sample(d, step), p = el('path', { fill: 'none', stroke: DIM, 'stroke-width': 1.8, 'stroke-linecap': 'round', ...at2 }, root); return push(P.length * step / 900, (k) => p.setAttribute('d', P.slice(0, Math.round(k * P.length)).map((q) => `M${q[0].toFixed(1)},${q[1].toFixed(1)}h.1`).join(''))); },
    // Words are written in from the left. rows: [x, y, class, size, text, anchor, letter spacing]
    write(rows, { dur = .5, step = .3 } = {}) { const g = el('g', {}, root), line = { g, re: -1e9, rows: null };
      const id = 'c' + (sheet.n = (sheet.n || 0) + 1), clip = el('clipPath', { id }, root), r = el('rect', {}, clip); let box;
      line.put = (next, amb) => { const s = JSON.stringify(next); if (s === line.sig) return; const had = line.sig != null; line.sig = s; g.replaceChildren(); for (const [x, y, c, size, txt, anchor, ls] of next) { const t = el('text', { x, y, class: c, style: `font-size:${size}px${ls != null ? `;letter-spacing:${ls}px` : ''}` }, g); if (anchor) t.setAttribute('text-anchor', anchor); t.textContent = txt; }
        box = next.length ? g.getBBox() : { x: 0, y: 0, width: 0, height: 0 }; r.setAttribute('x', box.x - 10); r.setAttribute('y', box.y - 12); r.setAttribute('height', box.height + 24); it.k = -1; if (had && amb != null) line.re = amb; };
      const it = push(dur, (k) => { r.setAttribute('width', (box.width + 20) * k); if (k >= 1) g.removeAttribute('clip-path'); else g.setAttribute('clip-path', `url(#${id})`); }, step); it.line = line; line.it = it; line.put(rows); return line; },
    wait(s) { at += s; }, at: (s) => { at = s; }, get end() { return items.reduce((m, i) => Math.max(m, i.t0 + i.dur), 0); },
    squeeze(total) { const f = total / this.end; if (f < 1 || this.end > total * .8) for (const i of items) { i.t0 *= f; i.dur *= f; } },
    ink(t, amb = 0) { for (const i of items) { let k = clamp((t - i.t0) / i.dur); if (i.line) k = Math.min(k, clamp((amb - i.line.re) / .8)); if (k !== i.k) { i.k = k; i.set(k); } } },
  };
}
