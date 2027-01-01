// A small pen: every mark is a centreline with a wandering hand and a changing pressure, inked as a filled shape.
let sd = 7; const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h ^ (h >>> 15)) >>> 0) % 2147483646 + 1; };
const seedWith = (s) => { sd = hash(s); for (let i = 0; i < 4; i++) R(); };
const R = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
const RR = (a, b) => a + (b - a) * R();
const h1 = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const noise = (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return (h1(i) * (1 - u) + h1(i + 1) * u) * 2 - 1; };
const INK = '#ecdcb4', DIM = '#a39168';

function resample(p, step = 2.5) {
  const out = [p[0].slice()]; let carry = 0;
  for (let i = 1; i < p.length; i++) {
    const [ax, ay] = p[i - 1], [bx, by] = p[i], l = Math.hypot(bx - ax, by - ay); if (!l) continue;
    let d = step - carry; for (; d < l; d += step) out.push([ax + (bx - ax) * d / l, ay + (by - ay) * d / l]); carry = l - (d - step);
  }
  const e = p[p.length - 1], q = out[out.length - 1]; if (Math.hypot(e[0] - q[0], e[1] - q[1]) > .4) out.push(e.slice()); return out;
}
// smooth curve through points
function curve(p, k = 10) {
  const o = []; for (let i = 0; i < p.length - 1; i++) { const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], d = p[i + 2] || c;
    for (let j = 0; j < k; j++) { const t = j / k, t2 = t * t, t3 = t2 * t; o.push([0, 1].map(n => .5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t2 + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t3))); } }
  o.push(p[p.length - 1]); return o;
}
const ell = (cx, cy, a, b, d0, d1) => { const o = [], n = Math.max(6, Math.ceil(Math.abs(d1 - d0) / 4)); for (let i = 0; i <= n; i++) { const t = (d0 + (d1 - d0) * i / n) * Math.PI / 180; o.push([cx + a * Math.cos(t), cy + b * Math.sin(t)]); } return o; };
const inside = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [a, b] = P[i], [d, e] = P[j]; if ((b > y) !== (e > y) && x < (d - a) * (y - b) / (e - b) + a) c = !c; } return c; };
const near = (P, x, y) => { let m = 1e9; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [a, b] = P[i], [d, e] = P[j], vx = d - a, vy = e - b, l = vx * vx + vy * vy || 1, u = Math.max(0, Math.min(1, ((x - a) * vx + (y - b) * vy) / l)); m = Math.min(m, Math.hypot(x - a - u * vx, y - b - u * vy)); } return m; };

let marks = [], group = 0, tone = INK;
// w: width of the nib, a: how far the hand wanders, t0/t1: thinness at the ends
function pen(p, w = 2, o = {}) {
  const { a = .9, t0 = .55, t1 = .25, ink = tone, long = 150 } = o; let pts = resample(p); const n = pts.length; if (n < 2) return;
  const s = RR(0, 900), s2 = RR(0, 900), tot = n * 2.5, am = Math.min(a, tot / 40);
  pts = pts.map((q, i) => { const u = pts[Math.max(0, i - 1)], v = pts[Math.min(n - 1, i + 1)], l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1, nx = -(v[1] - u[1]) / l, ny = (v[0] - u[0]) / l, d = i * 2.5;
    const k = am * (noise(s + d / 46) + .28 * noise(s2 + d / 11));
    // a broad nib is widest on strokes that fall to the right
    const dir = .8 + .32 * Math.abs(nx * .82 + ny * -.57), pr = 1 + .4 * noise(s2 + d / 34) + .1 * noise(s + d / 6);
    const e0 = Math.min(1, t0 + (1 - t0) * d / Math.min(12, tot * .3)), e1 = Math.min(1, t1 + (1 - t1) * (tot - d) / Math.min(34, tot * .45));
    return [q[0] + nx * k, q[1] + ny * k, Math.max(.42, w * dir * pr * e0 * e1 / 2)]; });
  // the hand lifts on a long line and sets down again, never quite on the same spot
  if (n * 2.5 > long * 1.5) { let i = 0; while (i < n - 1) { let j = Math.min(n - 1, i + Math.round(long * RR(.7, 1.3) / 2.5)); if (n - j < 14) j = n - 1; const c = pts.slice(i, j + 1).map(q => q.slice()), dx = RR(-.5, .5), dy = RR(-.5, .5);
      c.forEach((q, k) => { q[0] += dx; q[1] += dy; if (j < n - 1) q[2] *= Math.min(1, .35 + (c.length - k) / 9); if (i) q[2] *= Math.min(1, .5 + k / 5); }); marks.push({ p: c, ink, g: group }); i = j < n - 1 ? j - 2 : n; } }
  else marks.push({ p: pts, ink, g: group });
}
const line = (x, y, x2, y2, w, o) => pen([[x, y], [x2, y2]], w, o);
const blot = (P, ink = tone) => marks.push({ fill: P, p: P, ink, g: group });
// things in front: cut what was drawn before, leaving a hair of bare ground around the edge
function front(P, gap = 2.6) {
  const xs = P.map(q => q[0]), ys = P.map(q => q[1]), x0 = Math.min(...xs) - 4, x1 = Math.max(...xs) + 4, y0 = Math.min(...ys) - 4, y1 = Math.max(...ys) + 4, out = [];
  for (const m of marks) {
    if (m.fill) { const c = m.p[0]; if (!inside(P, c[0], c[1])) out.push(m); continue; }
    if (!m.p.some(q => q[0] > x0 && q[0] < x1 && q[1] > y0 && q[1] < y1)) { out.push(m); continue; }
    let run = []; const put = () => { if (run.length > 2) out.push({ ...m, p: run }); run = []; };
    for (const q of m.p) { const hid = q[0] > x0 && q[0] < x1 && q[1] > y0 && q[1] < y1 && (inside(P, q[0], q[1]) || near(P, q[0], q[1]) < gap); if (hid) put(); else run.push(q); } put();
  } marks = out;
}
function shape(p, upto = p.length) { const P = new Path2D(), n = upto, L = [], Rr = [];
  for (let i = 0; i < n; i++) { const u = p[Math.max(0, i - 1)], v = p[Math.min(n - 1, i + 1)], l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1, nx = -(v[1] - u[1]) / l * p[i][2], ny = (v[0] - u[0]) / l * p[i][2]; L.push([p[i][0] + nx, p[i][1] + ny]); Rr.push([p[i][0] - nx, p[i][1] - ny]); }
  const all = L.concat(Rr.reverse()); all.forEach((q, i) => i ? P.lineTo(q[0], q[1]) : P.moveTo(q[0], q[1])); P.closePath();
  const c = (q) => { P.moveTo(q[0] + q[2], q[1]); P.arc(q[0], q[1], q[2], 0, Math.PI * 2, true); }; c(p[0]); c(p[n - 1]); return P; }
const poly = (p) => { const P = new Path2D(); p.forEach((q, i) => i ? P.lineTo(q[0], q[1]) : P.moveTo(q[0], q[1])); P.closePath(); return P; };
