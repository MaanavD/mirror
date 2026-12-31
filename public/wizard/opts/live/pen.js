// The nib: one stroke as a filled shape, as on nib-reference.html, and the one timeline that draws and lifts every stroke.
// All geometry is worked out here in plain arrays while the wall is dark; nothing is measured in the page while it moves.
export const NS = 'http://www.w3.org/2000/svg', INK = '#ecdcb4', DIM = '#a39168';
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), seg = (t, a, b) => clamp((t - a) / (b - a)), ease = (k) => k * k * (3 - 2 * k);
export const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
export const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0), 16777619); return ((h ^ (h >>> 13)) >>> 0) % 99991; };
export const el = (tag, at = {}, to) => { const n = document.createElementNS(NS, tag); for (const k in at) n.setAttribute(k, at[k]); to?.append(n); return n; };
const vn = (x, k = 0) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return (rnd(i + k * 57.3) * (1 - u) + rnd(i + 1 + k * 57.3) * u) * 2 - 1; };

// ---- lines as lists of points
export const line = (...xy) => { const P = []; for (let i = 0; i < xy.length; i += 2) P.push([xy[i], xy[i + 1]]); return P; };
export const quad = (a, b, c, n = 12) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]]; });
export const cubic = (a, b, c, d, n = 40) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t, p = u * u * u, q = 3 * u * u * t, r = 3 * u * t * t, s = t * t * t; return [p * a[0] + q * b[0] + r * c[0] + s * d[0], p * a[1] + q * b[1] + r * c[1] + s * d[1]]; });
export const arc = (cx, cy, rx, ry, a0, a1) => { const n = Math.max(8, Math.ceil(Math.abs(a1 - a0) * Math.max(rx, ry) / 4)); return Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; }); };
export const join = (...L) => L.flat();
export function even(P, step = 4) { // the same line with its points an equal distance apart
  const D = [0]; for (let i = 1; i < P.length; i++) D.push(D[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const L = D[D.length - 1], n = Math.max(2, Math.round(L / step)), out = []; let j = 1;
  for (let i = 0; i <= n; i++) { const d = L * i / n; while (j < P.length - 1 && D[j] < d) j++; const k = (d - D[j - 1]) / (D[j] - D[j - 1] || 1); out.push([P[j - 1][0] + (P[j][0] - P[j - 1][0]) * k, P[j - 1][1] + (P[j][1] - P[j - 1][1]) * k]); } out.L = L; return out; }
// A way to walk: position and heading at any distance, from a table.
export function way(P) { const E = even(P, 2), n = E.length - 1, L = E.L, A = E.map((p, i) => { const q = E[Math.min(n, i + 1)], o = E[Math.max(0, i === n ? i - 1 : i)]; return Math.atan2(q[1] - o[1], q[0] - o[0]); }); return { L, at: (d) => { const i = Math.min(n, Math.max(0, Math.round((d % L) / L * n))); return [E[i][0], E[i][1], A[i]]; } }; }

// ends: 't' tapers like a pen set down lightly, 's' stops square, as a wall does at a doorway
function shape(line, W, { drift = 1.1, over = 3, seed = 0, ends = 'tt', step = 4, thin = .42 } = {}) {
  let P = even(line, step); const n0 = P.length - 1, L = P.L, closed = Math.hypot(P[0][0] - P[n0][0], P[0][1] - P[n0][1]) < 1.5;
  if (!closed && over) { const e = (a, b) => { const l = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; return [a[0] + (a[0] - b[0]) / l * over, a[1] + (a[1] - b[1]) / l * over]; }, Q = P; P = [...(ends[0] === 't' ? [e(Q[0], Q[1])] : []), ...Q, ...(ends[1] === 't' ? [e(Q[n0], Q[n0 - 1])] : [])]; }
  const m = P.length - 1, A = [], B = [];
  for (let i = 0; i <= m; i++) { const p = P[Math.max(0, i - 1)], q = P[Math.min(m, i + 1)], a = Math.atan2(q[1] - p[1], q[0] - p[0]), nx = -Math.sin(a), ny = Math.cos(a);
    let w = W * (thin + (1 - thin) * Math.abs(Math.sin(a - .62))) * (1 + .16 * vn(i * .11, seed));
    if (!closed) w *= .35 + .65 * Math.min(1, ends[0] === 't' ? i / 3.5 : 1, ends[1] === 't' ? (m - i) / 3.5 : 1);
    const j = drift * vn(i * .035, seed + 9), x = P[i][0] + nx * j, y = P[i][1] + ny * j; A.push((x + nx * w / 2).toFixed(1) + ',' + (y + ny * w / 2).toFixed(1)); B.push((x - nx * w / 2).toFixed(1) + ',' + (y - ny * w / 2).toFixed(1)); }
  return { A, B, L, m };
}

// ---- the timeline. One hand: strokes follow each other at a constant speed; words may be written while the next outline begins, never more.
const SPEED = 1050, FINE = 620, WORD = .075, FADE = .18;
export function timeline() {
  const items = []; let at = 0, ink = 0; // `at`: when the pen is free, `ink`: when the last words are done
  const add = (t0, dur, set) => { const it = { t0, dur, set, k: -1 }; items.push(it); return it; };
  const T = {
    items, get at() { return at; }, set at(v) { at = v; }, get end() { return items.reduce((m, i) => Math.max(m, i.t0 + i.dur), 0); }, rest() { at = Math.max(at, ink); },
    // a stroke; `when` = [start, duration] places it by hand
    pen(to, P, W = 6.4, { dim, when, dur: own, ...o } = {}) { const { A, B, L, m } = shape(P, W, W < 3 ? { drift: .6, over: 1.5, ...o } : o), p = el('path', dim ? { fill: DIM } : {}, to), dur = when ? when[1] : own ?? Math.max(.035, L / (W < 3 ? FINE : SPEED)); let was = 0;
      const it = add(when ? when[0] : at, dur, (k) => { const j = Math.round(k * m); if (j === was) return; was = j; p.setAttribute('d', j < 1 ? '' : 'M' + A.slice(0, j + 1).join('L') + 'L' + B.slice(0, j + 1).reverse().join('L') + 'Z'); }); if (!when) at += dur; return it; },
    // a small drawing of several strokes (icons.js), one after another, held in one shape
    icon(to, lines, W = 2, { dim, when, dur: own, seed = 0 } = {}) { const S = lines.map((l, i) => shape(l, W, { drift: .3, over: 0, step: 1.5, thin: .66, seed: seed + i })), p = el('path', dim ? { fill: DIM } : {}, to), M = S.reduce((n, s) => n + s.m, 0), dur = when ? when[1] : own ?? clamp(S.reduce((n, s) => n + s.L, 0) / FINE, .1, .3); let was = 0;
      const upTo = (s, j) => 'M' + s.A.slice(0, j + 1).join('L') + 'L' + s.B.slice(0, j + 1).reverse().join('L') + 'Z';
      const it = add(when ? when[0] : at, dur, (k) => { let j = Math.round(k * M); if (j === was) return; was = j; let d = ''; for (const s of S) { if (j < 1) break; d += j >= s.m ? s.all ??= upTo(s, s.m) : upTo(s, j); j -= s.m; } p.setAttribute('d', d); }); if (!when) at += dur; it.node = p; return it; },
    // a plain thin line, or dots, following the hand
    trace(to, P, attrs, { when, dots } = {}) { const Q = even(P, dots || 6).map((q) => q[0].toFixed(1) + ',' + q[1].toFixed(1)), p = el('path', { fill: 'none', 'stroke-linecap': 'round', ...attrs }, to), dur = when ? when[1] : Q.length * (dots || 6) / SPEED; let was = 0;
      const it = add(when ? when[0] : at, dur, (k) => { const j = Math.round(k * Q.length); if (j === was) return; was = j; p.setAttribute('d', !j ? '' : dots ? 'M' + Q.slice(0, j).join('h.1M') + 'h.1' : 'M' + Q.slice(0, j).join('L')); }); if (!when) at += dur; it.node = p; return it; },
    // anything else that grows with k
    act: (t0, dur, set) => add(t0, dur, set),
    // Words appear one after another from the left. rows: [x, y, class, size, text, anchor, letter spacing]
    write(to, rows, { when, letters } = {}) { const g = el('g', {}, to), line = { re: -1e9 }; let bits = [];
      line.put = (next, amb) => { const s = JSON.stringify(next); if (s === line.sig) return; const had = line.sig != null; line.sig = s; g.replaceChildren(); bits = [];
        for (const [x, y, c, size, txt, anchor, ls] of next) { const t = el('text', { x, y, class: c, style: `font-size:${size}px${ls != null ? `;letter-spacing:${ls}px` : ''}` }, g); if (anchor) t.setAttribute('text-anchor', anchor); for (const w of letters ? [...txt] : txt.split(/(?<= )/)) { const b = el('tspan', { 'fill-opacity': 0 }, t); b.textContent = w; bits.push([b, 0]); } }
        line.len = (bits.length - 1) * (letters ? .04 : WORD) + FADE; if (it) { it.k = -1; it.dur = Math.max(.01, line.len) * (it.f ?? 1); } if (had && amb != null) line.re = amb; };
      let it = null; line.put(rows); const t0 = when ?? Math.max(at, ink); it = add(t0, Math.max(.01, line.len), (k) => { const n = k * line.len, step = letters ? .04 : WORD; for (let i = 0; i < bits.length; i++) { const v = Math.round(clamp((n - i * step) / FADE) * 5) / 5; if (v !== bits[i][1]) bits[i][0].setAttribute('fill-opacity', bits[i][1] = v); } });
      it.line = line; line.it = it; if (when == null) ink = t0 + it.dur; return line; },
    // only a very full day is hurried, and then all of it evenly
    cap(max) { const f = Math.min(1, max / T.end); if (f < 1) for (const i of items) { i.t0 *= f; i.dur *= f; i.f = f; } return f; },
    ink(t, amb = 0) { for (const i of items) { let k = clamp((t - i.t0) / i.dur); if (i.line && amb - i.line.re < 3) k = Math.min(k, clamp((amb - i.line.re) / i.line.len)); if (k !== i.k) { i.k = k; i.set(k); } } },
  };
  return T;
}

// A sheet of glass of its own for each place: drawing on one never repaints the others.
export function layer(root, x, y, w, h, fill = INK) { return el('svg', { viewBox: `${x} ${y} ${w} ${h}`, width: w, height: h, fill, style: `position:absolute;left:${x}px;top:${y}px;overflow:visible;will-change:transform` }, root); }
// Small things that move are reused nodes; only their transform and opacity ever change, which costs the Pi no painting.
export function pool(root, n, w, h, inner) { return Array.from({ length: n }, () => { const s = el('svg', { width: w, height: h, viewBox: `${-w / 2} ${-h / 2} ${w} ${h}`, style: `position:absolute;left:${-w / 2}px;top:${-h / 2}px;overflow:visible;will-change:transform,opacity;opacity:0` }, root); s.innerHTML = inner; let tf = '', op = 0; return { node: s, put(t) { if (t !== tf) s.style.transform = tf = t; }, show(o) { o = Math.round(o * 20) / 20; if (o !== op) s.style.opacity = op = o; } }; }); }
