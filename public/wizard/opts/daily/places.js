// The parts and the places, seen from above and a little in front: plans whose walls stand up H pixels.
const H = 24, TH = 9, HALF = 35;
const ease = k => k * k * (3 - 2 * k), cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
function stone(x0, x1, y0, y1, keep = .5, f = () => 0) { const s = RR(0, 99); let r = 0;
  for (let y = y0; y <= y1; y += 6.2, r++) for (let x = x0 + (r % 2 ? 6 : 1) + RR(0, 3); x < x1 - 4; x += RR(10, 14)) if (noise(s + x / 30 + r * .35) * .5 + .5 < keep) { const e = Math.min(x1 - 1, x + RR(5, 8)); pen([[x, y + f(x)], [e, y + f(e) + RR(-.4, .4)]], 1.25, { a: .2, t0: .8, t1: .6 }); } }
function battle(x0, x1, y, w = 2, f = () => 0, m = 9, up = 5) { const n = Math.max(1, Math.round((x1 - x0) / m / 2 - .5)) * 2 + 1, d = (x1 - x0) / n, P = []; for (let i = 0; i < n; i++) { const a = x0 + i * d, b = a + d, u = i % 2 ? 0 : up; P.push([a, y - u + f(a)], [b, y - u + f(b)]); } pen(P, w, { a: .5, t0: .9, t1: .8, long: 900 }); }
const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
function pier(x, y, r = 5.6) { const k = r * .45, P = [[-r, -k], [-k, -r], [k, -r], [r, -k], [r, k], [k, r], [-k, r], [-r, k], [-r, -k]].map(([a, b]) => [x + a, y + b]); front(P, 1); pen(P, 1.9, { a: .2, t0: .9, t1: .9 }); blot(ell(x + .3, y + .3, 1.9, 1.9, 0, 340)); }
// A wall running down the page. Solid lengths are jointed by piers and by window bays where the two faces draw together.
function wallDown(f, y0, y1, { cutTop = 0, cutBottom = 0, plain = 0 } = {}) {
  const c = []; for (let y = y0; y <= y1; y += 3) c.push([f(y), y]); if (c[c.length - 1][1] < y1) c.push([f(y1), y1]); if (c.length < 3) return;
  const N = c.map((q, i) => { const u = c[Math.max(0, i - 1)], v = c[Math.min(c.length - 1, i + 1)], l = Math.hypot(v[0] - u[0], v[1] - u[1]); return [-(v[1] - u[1]) / l, (v[0] - u[0]) / l]; });
  const off = (s, up) => c.map((q, i) => [q[0] + N[i][0] * s * TH / 2, q[1] + N[i][1] * s * TH / 2 - up]);
  const l = off(1, H), r = off(-1, H), n = c.length, bays = [], piers = [];
  if (!plain) for (let i = Math.round(RR(14, 34)); i < n - 12;) { const flat = N.slice(i - 5, i + 15).every(q => Math.abs(q[1]) < .06); if (flat && i + 9 < n - 5) { bays.push([i, i + 9]); const k = i + 9 + Math.round(RR(14, 28)); if (k < n - 7 && Math.abs(N[k][1]) < .06) piers.push(k); i = k + Math.round(RR(14, 32)); } else i += 6; }
  let a = 0; for (const [u, v] of [...bays, [n - 1, 0]]) { if (u - a > 1) { pen(l.slice(a, u + 1), 1.5, { t0: .8, t1: .7 }); pen(r.slice(a, u + 1), 3.2, { t0: .8, t1: .7 }); } if (v) { const m = (s) => c.slice(u, v + 1).map(q => [q[0] + s * 1.9, q[1] - H]); pen(m(-1), 1.2, { a: .2, t0: .9, t1: .9 }); pen(m(1), 1.2, { a: .2, t0: .9, t1: .9 }); for (const k of [u, v]) line(l[k][0] + .4, l[k][1], r[k][0], r[k][1], 1.9, { a: .1, t0: .9, t1: .9 }); a = v; } }
  const fc = off(1, 0).map((q, i) => [q, l[i], N[i][1]]).filter(q => q[2] > .1), fd = off(-1, 0).map((q, i) => [q, r[i], -N[i][1]]).filter(q => q[2] > .1);
  for (const F of [fc, fd]) if (F.length > 3) { pen(F.map(q => q[0]), 3); let last = -99; for (const [b, t] of F) if (b[1] - last > 7) { last = b[1]; pen([[t[0], t[1] + 3], [t[0], t[1] + 3 + (H - 5) * RR(.3, .9)]], 1.2, { a: .3 }); } }
  for (const k of piers) pier(c[k][0], c[k][1] - H);
  const A = f(y0), B = f(y1), t = TH / 2; if (cutTop) line(A - t - .5, y0 - H, A + t, y0 - H, 2.2, { a: .2 });
  if (cutBottom) { line(B - t, y1 - H, B + t, y1 - H, 1.8, { a: .2 }); line(B - t, y1 - H, B - t, y1, 1.8, { a: .2 }); line(B + t, y1 - H, B + t, y1 + .5, 3, { a: .2 }); line(B - t - .5, y1, B + t + .5, y1, 3, { a: .2 }); for (let k = 5; k < H - 3; k += 5) line(B - t + 2, y1 - k, B + t - 1, y1 - k - .8, 1.1, { a: .1 }); }
}
function frontWall(x0, x1, y, { left = 1, right = 1, keep = .5, plain = 0 } = {}) {
  front(box(x0, y - H - TH - 4, x1, y), 1.5);
  line(x0, y - H - TH, x1, y - H - TH, 1.5); plain ? line(x0, y - H, x1, y - H, 2) : battle(x0, x1, y - H);
  line(x0 - 1, y, x1 + 1, y + .6, 3.4, { t0: .8, t1: .6 }); if (left) line(x0, y - H, x0, y, 2, { a: .3 }); if (right) line(x1, y - H, x1, y + .5, 3, { a: .3 });
  stone(x0 + 4, x1 - 4, y - H + 7, y - 4, keep);
}
function backWall(x0, x1, y, plain = 0) { plain ? line(x0, y - H, x1, y - H, 2) : battle(x0, x1, y - H); line(x0, y - H + TH, x1, y - H + TH, 1.5); line(x0, y + TH, x1, y + TH, 2.4); }
const slit = (x, y, w = 3, h = 9) => blot([...ell(x, y - h + w / 2, w / 2, w / 2 + 1, 180, 360), [x + w / 2 - .2, y], [x - w / 2 + .2, y + .4]]);
function arch(x, y, w, h, lit = 1) { const r = w / 2, P = [[x - r, y], ...ell(x, y - h + r, r, r, 180, 360), [x + r, y]]; if (lit) blot(P); else pen(P, 1.6, { a: .3, t1: .7 }); }
function flag(x, y, s = 1, dir = 1) {
  const f = (p) => p.map(([a, b]) => [x + a * s * dir, y + b * s]);
  pen(curve(f([[0, 0], [8, -3], [15, 1], [24, -2]])), 1.8, { a: .2 }); pen(curve(f([[24, -2], [18, 4], [22, 9]]), 6), 1.3, { a: .1 }); pen(curve(f([[0, 10], [7, 7], [14, 11], [22, 9]])), 1.8, { a: .2 });
}
function tower(x, y, r, body, roof, { pennant = 0, win = 1, dir = 1, crown = 0 } = {}) {
  const e = .3, by = y - body, R2 = r + 3.5, cap = 8, ty = by - cap, eR = R2 + 3, ap = ty - roof;
  const B = [[x - r, by], [x - r, y], ...ell(x, y, r, r * e, 180, 0), [x + r, by], [x + R2, by - 3], [x + R2, ty]];
  front(crown ? [...B, ...ell(x, ty, R2, R2 * e + 6, 0, -180), [x - R2, by - 3]] : [...B, [x + eR, ty], [x + eR * .42, ty - roof * .5], [x, ap - 3], [x - eR * .42, ty - roof * .5], [x - eR, ty], [x - R2, by - 3]]);
  line(x - r, by, x - r, y, 1.8, { a: .5, t1: .7 }); line(x + r, by, x + r, y, 3.2, { a: .5, t1: .8 }); pen(ell(x, y, r, r * e, 182, -2), 3.2, { a: .3, t0: .7, t1: .8 });
  pen(ell(x, by, r + .5, r * e, 180, 0), 1.5, { a: .2, t1: .6 }); line(x - R2, ty, x - R2, by - 3, 1.8, { a: .1 }); line(x + R2, ty, x + R2, by - 3, 2.8, { a: .1, t1: .8 }); pen(ell(x, by - 3, R2, R2 * e, 180, 0), 2.1, { a: .2, t1: .6 });
  const inner = () => { for (let k = 5; k < body - 2; k += 4) pen(ell(x, by + k, r - 1.5, r * e, 8 + R() * 8, 60 + noise(k / 9 + x) * 18), 1.15, { a: .1, t0: .3, t1: .8 }); if (win) slit(x - r * .28, by + body * .5 + 5, 3.4, Math.min(11, body * .32)); };
  if (crown) { for (const a of [214, 250, 290, 326]) { const q = ell(x, ty, R2, R2 * e, a - 9, a + 9); pen([q[0], ...q.map(u => [u[0], u[1] - 4.5]), q[q.length - 1]], 1.3, { a: .1, t1: .8 }); } pen(ell(x, ty, R2, R2 * e, 180, -180), 1.8, { a: .2 }); for (let i = 0; i < 5; i++) { const a = 168 - i * 39, q = ell(x, ty, R2, R2 * e, a + 11, a - 11); pen([q[0], [q[0][0], q[0][1] - 6], ...q.map(u => [u[0], u[1] - 6]), q[q.length - 1]], 1.7, { a: .1, t1: .8 }); } return inner(); }
  const side = (s) => curve([[x, ap], [x + s * eR * .2, ty - roof * .62], [x + s * eR * .5, ty - roof * .27], [x + s * eR, ty]], 8);
  pen(side(-1), 1.8, { a: .4, t0: .8, t1: .8 }); pen(side(1), 3.2, { a: .4, t0: .6, t1: .8 }); pen(ell(x, ty, eR, eR * e, 180, 0), 2.6, { a: .2, t0: .8, t1: .8 });
  for (let i = 0; i < 5; i++) { const k = .22 + i * .17, q = side(1).map(([a, b]) => { const u = (b - ap) / roof; return [x + (a - x) * k, b + (1 - k * k) ** .5 * eR * e * u]; }); pen(q.slice(Math.floor(q.length * RR(.1, .3)), Math.floor(q.length * (i % 2 ? RR(.6, .8) : 1))), 1.15, { a: .1, t0: .3 }); }
  line(x, ap + 2, x, ap - (pennant ? 22 : 9), 1.8, { a: .1, t1: .5 }); blot(ell(x, ap - 2, 2.2, 2.2, 0, 340)); if (pennant) flag(x + dir, ap - 21, .82, dir); inner();
}
function shade(x, y0, y1, n = 7) { for (let i = 0; i < n; i++) { const l = (y1 - y0) * (1 - i / n * .8) * RR(.85, 1.05); line(x - 2 - i * 3.6, y0, x - 5 - i * 3.6, y0 + l, 1.25, { a: .15, t0: .8, t1: .2 }); } }
function tree(x, y, s = 1) { line(x, y - 34 * s, x + .5, y + 2, 1.5, { a: .4 }); for (let k = 0; k < 5; k++) { const b = y - 28 * s + k * 6.2 * s, w = (4 + k * 2.6) * s; pen(curve([[x, b - 3 * s], [x - w * .5, b + s], [x - w, b + 2.5 * s]], 5), 1.5, { a: .2 }); pen(curve([[x, b - 3 * s], [x + w * .55, b + 1.4 * s], [x + w, b + 3 * s]], 5), 2.2, { a: .2 }); } }
function smoke(x, y) { pen(curve([[x, y], [x - 6, y - 10], [x + 2, y - 20], [x + 4, y - 30], [x - 2, y - 40]]), 2.1, { a: .2, t0: .2, t1: .1 }); pen(curve([[x + 6, y - 1], [x + 4, y - 9], [x + 10, y - 18]]), 1.3, { a: .2, t0: .2, t1: .1 }); }
function chimney(x, y, top, hearth = 0) { front(box(x - 15, top - 3, x + 15, y + 2), .5); line(x - 11, top + 7, x - 11, y, 1.8, { a: .3 }); line(x + 11, top + 7, x + 11, y, 3.2, { a: .3 }); pen([[x - 14, top + 6], [x - 14, top], [x + 14, top], [x + 14, top + 6], [x - 14, top + 6]], 2, { a: .3, t1: .8 }); line(x - 12, y, x + 12, y, 2.4, { a: .2 }); stone(x - 9, x + 10, top + 14, y - (hearth ? 16 : 5), .8); if (hearth) arch(x, y - 1, 11, 11); }

// ---- places. o = { s: side of the corridor (1 right, -1 left), x0, x1, y: visible top, h, clear: bare paper above, evs, words(...) }
const UP = 30, LOW = TH + H; // paper above a room's ground line, and below its floor
const outer = (o) => (o.s > 0 ? o.x1 : o.x0);
function sides(o, y0, y1, corner) { const xo = outer(o); wallDown(() => xo, y0, y1, { plain: y1 - y0 < 200 }); const e = corner ? 0 : 4.5; frontWall(o.x0 - (o.s < 0 ? e : 0), o.x1 + (o.s > 0 ? e : 0), y1, { left: +(o.s < 0), right: +(o.s > 0), plain: o.plain }); }
// a long building is parted into chambers by low cross walls
function chambers(o, floor) { let y = floor; o.evs.forEach((e, i) => { if (i) { const a = o.s > 0 ? o.x0 + 40 : o.x0 + 5, b = o.s > 0 ? o.x1 - 5 : o.x1 - 40; line(a, y + 1, b, y + 1, 1.3, { a: .6 }); line(a, y + 5.5, b, y + 6, 2.6, { a: .6 }); pier(o.s > 0 ? a - 2 : b + 2, y + 3.5, 5); y += 9; } y += roomFor(e, i, o); }); }
const PLACES = {
  office(o) { const y0 = o.y + UP, y1 = o.y + o.h, xo = outer(o), r = o.clear > 62;
    backWall(o.x0, o.x1, y0); sides(o, y0, y1, 1); chambers(o, y0 + TH);
    const n = Math.floor((o.x1 - o.x0 - 60) / 48); for (let i = 0; i < n; i++) for (const k of [-3.6, 3.6]) arch(o.x0 + (o.s > 0 ? 36 : 52) + i * 48 + k, y0 + 3.5, 4.6, 12);
    const pen1 = o.flourish === 'flag' || (!o.flourish && R() < .6);
    tower(xo, y0 + 8, 17, r ? RR(40, 48) : 24, r ? RR(34, 42) : 0, { crown: !r, pennant: r && pen1 && o.clear > 84, dir: -o.s }); tower(xo, y1 + 2, 14, 34, 0, { crown: 1 });
    if (o.s > 0) shade(xo - 15, y1 - 18, y1 - 3); },
  room(o) { o.plain = 1; const y0 = o.y + UP, y1 = o.y + o.h, xo = outer(o); backWall(o.x0, o.x1, y0, 1); sides(o, y0, y1); chambers(o, y0 + TH); pier(xo, y0 - H + 4, 7); pier(xo, y1 - H - 4, 7);
    for (let x = o.x0 + 50; x < o.x1 - 30; x += 60) arch(x, y0 + 3.5, 7, 12); },
  tavern(o) { const y0 = o.y + UP + 12, y1 = o.y + o.h, xo = outer(o), a = o.x0 + (o.s < 0 ? -7 : 0), b = o.x1 + (o.s > 0 ? 7 : 0), t = o.y, e = y0 - H + 13; o.plain = 1;
    // a tiled roof over the far wall
    const ia = o.s < 0 ? 14 : 0, ib = o.s > 0 ? 14 : 0; pen(curve([[a + ia, t], [(a + b) / 2, t + 2.5], [b - ib, t]]), 2.6, { a: .5, long: 900 }); if (ia) line(a + ia, t, a, e, 1.9, { a: .4 }); if (ib) line(b - ib, t, b, e, 3.1, { a: .4 }); line(a, e, b, e + .5, 3, { a: .5 });
    line(o.x0, y0 + TH, o.x1, y0 + TH, 2.4); sides(o, y0 + 14, y1);
    for (let k = 0; k < 3; k++) for (let x = a + 10 + ia + (k % 2) * 7; x < b - 16; x += 14) if (noise(x / 26 + k + sd % 7) > -.15) pen(ell(x, t + 7 + k * 7, 5.5, 3.6, 170, 10), 1.2, { a: .1 });
    for (let x = o.x0 + 44; x < o.x1 - 30; x += 58) arch(x, y0 + 4, 9, 10);
    if (o.flourish !== 'none') { const cx = o.s > 0 ? o.x1 - 34 : o.x0 + 34; chimney(cx, t + 14, t - Math.min(22, o.clear - 6)); if (o.clear > 66) smoke(cx - 3, t - 28); } },
  market(o) { const y0 = o.y + UP + 6, y1 = o.y + o.h, xo = outer(o); o.plain = 1;
    line(o.x0, y0 + TH, o.x1, y0 + TH, 2.2); sides(o, y0 + 22, y1);
    // striped awnings along the far side
    const n = Math.max(2, Math.round((o.x1 - o.x0) / 92)), w = (o.x1 - o.x0) / n; for (let i = 0; i < n; i++) { const a = o.x0 + i * w + 5, b = a + w - 10, t = o.y, m = 6, d = (b - a) / m, P = [[a, t + 20]]; front(box(a, t, b, t + 26), 1);
      for (let k = 0; k < m; k++) P.push(...ell(a + (k + .5) * d, t + 20, d / 2, 5.5, 180, 0)); line(a + 5, t, b - 5, t, 2.4, { a: .3 }); line(a + 5, t, a, t + 20, 1.8, { a: .2 }); line(b - 5, t, b, t + 20, 2.8, { a: .2 }); pen(P, 1.9, { a: .1, long: 900 });
      for (let k = 0; k < m; k += 2) { const u0 = a + 5 + k * (d - 10 / m), u1 = u0 + d - 10 / m, v0 = a + k * d, v1 = v0 + d; blot([[u0 + .6, t + 2], [u1 - .6, t + 2], [v1 - 1, t + 20], ...ell(a + (k + .5) * d, t + 20, d / 2 - 1.2, 4, 0, 180), [v0 + 1, t + 20]]); }
      line(a + 3, t + 27, a + 3, y0 + TH, 1.8, { a: .1 }); line(b - 3, t + 27, b - 3, y0 + TH, 2.4, { a: .1 }); } },
  gate(o) { const y0 = o.y + UP, y1 = o.y + o.h, xo = outer(o), r = o.clear > 62, cx = (o.x0 + o.x1) / 2;
    backWall(o.x0, o.x1, y0); sides(o, y0, y1, 1); front([[cx - 24, y1 + 4], ...ell(cx, y1 - 12, 24, 22, 180, 360), [cx + 24, y1 + 4]], 1); arch(cx, y1, 46, 34, 0); arch(cx, y1, 34, 27, 0); for (let i = -1; i <= 1; i++) line(cx + i * 8.5, y1 - 24 + Math.abs(i) * 4, cx + i * 8.5, y1 - 2, 1.5, { a: .1 }); line(cx - 16, y1 - 13, cx + 16, y1 - 13, 1.3, { a: .1 });
    for (const y of [y0 + 8, y1 + 2]) tower(xo, y, 15, r && y < y1 ? 40 : 28, r && y < y1 ? 38 : 0, { crown: !(r && y < y1) }); },
  arena(o) { const h = 28, g = 20, b = (o.h - h - 2) / 2, a = (o.x1 - o.x0) / (1 + Math.cos(g / 57.3)), cx = o.s > 0 ? o.x1 - a : o.x0 + a, cy = o.y + 2 + h + b, G = o.s > 0 ? 180 : 0, top = (q) => q.map(([x, y]) => [x, y - h]);
    const far = o.s > 0 ? [180 + g, 360] : [180, 360 - g], nr = o.s > 0 ? [0, 180 - g] : [g, 180];
    pen(top(ell(cx, cy, a, b, ...far)), 2.2); pen(top(ell(cx, cy, a, b, ...nr)), 2.4); pen(top(ell(cx, cy, a - 11, b - 9, G + g, G + 360 - g)), 1.5); pen(ell(cx, cy, a - 11, b - 9, 222, 318), 1.9);
    front([...ell(cx, cy, a, b, ...nr), ...top(ell(cx, cy, a, b, nr[1], nr[0]))], 1); pen(top(ell(cx, cy, a, b, ...nr)), 2.4); pen(ell(cx, cy, a, b, ...nr), 3.5, { t0: .8, t1: .7 });
    line(cx + (o.s > 0 ? a : a * Math.cos(g / 57.3)), cy - h + (o.s > 0 ? 0 : b * Math.sin(g / 57.3)), cx + (o.s > 0 ? a : a * Math.cos(g / 57.3)), cy + (o.s > 0 ? 0 : b * Math.sin(g / 57.3)), 3, { a: .3 });
    const lx = o.s > 0 ? -a * Math.cos(g / 57.3) : -a, ly = o.s > 0 ? b * Math.sin(g / 57.3) : 0; line(cx + lx, cy + ly - h, cx + lx, cy + ly, 2, { a: .3 });
    for (let d = Math.max(210, far[0] + 6); d < Math.min(330, far[1] - 4); d += 5.2) { const p = ell(cx, cy, a - 11, b - 9, d, d + 1)[0]; if (noise(d / 12 + cx) > -.35) line(p[0], p[1] - h + 3, p[0], p[1] - h + 3 + h * RR(.35, .8), 1.1, { a: .2 }); }
    for (let d = nr[0] + 9; d < nr[1] - 5; d += 9.6) { const p = ell(cx, cy, a, b, d, d + 1)[0]; arch(p[0], p[1] - 4.5, Math.max(2.2, 9 * Math.sin(d * Math.PI / 180)), 14); }
    if (o.clear > 26 && o.flourish !== 'none') for (const d of [[270], [238, 302], [232, 270, 308]][Math.floor(R() * 3)]) { const p = ell(cx, cy, a, b, d, d + 1)[0]; line(p[0], p[1] - h, p[0], p[1] - h - 23, 1.7, { a: .2 }); flag(p[0] + 1, p[1] - h - 22, .7); }
    if (o.hoops) { const X = o.s > 0 ? o.x1 - 48 : o.hoops + 14, Y = cy - h / 2 - 12; for (const [x, y] of [[X - 11, Y - 6], [X + 12, Y + 4], [X - 5, Y + 20]]) { front(ell(x, y, 9.5, 11.5, 0, 350), 1); pen(ell(x, y, 8, 10, -80, 285), 2.4, { a: .3, t0: .5, t1: .5 }); line(x, y + 10, x + .6, y + 25, 1.8, { a: .3 }); } } },
  grounds(o) { const F = (x) => (o.s > 0 ? x : -x), xo = outer(o); // trees stand outside the loop; the prints themselves are laid by the runner
    const at = [[-10, 30, .85], [6, 42, .65], [4, o.h - 24, .75]].slice(0, o.flourish === 'none' ? 0 : 2 + Math.round(R())); for (const [x, y, s] of at) tree(xo - o.s * (12 + F(x) * o.s), o.y + y, s); },
  mark(o) { const xi = o.s > 0 ? o.x0 + 9 : o.x1 - 9; tower(xi + o.s * 5, o.y + o.h - 4, 9, 14, 17, { win: 0 }); },
  workshop(o) { const y0 = o.y + UP, y1 = o.y + o.h, xo = outer(o), d = o.door; o.plain = 0;
    backWall(o.x0, o.x1, y0); wallDown(() => xo, y0, y1, { plain: 1 }); frontWall(o.x0, d - 28, y1, { left: 0, keep: .6 }); frontWall(d + 28, o.x1, y1, { right: 0, keep: .6 }); tower(xo, y1 + 2, 13, 32, 0, { crown: 1 });
    chimney(xo + o.s * -8, y0 + 8, o.y - 16, 1); smoke(xo + o.s * -8 - 3, o.y - 22);
    const y = y0 - 12, L = o.x0 + (o.s < 0 ? 58 : 28), T = [
      (x) => { line(x, y, x, y + 15, 1.9, { a: .1, t1: .8 }); line(x - 6, y + 1.5, x + 6, y + 1.5, 4.6, { a: .1, t0: .9, t1: .7 }); },
      (x) => { pen([[x - 8, y], [x + 13, y + 2], [x + 13, y + 5], [x - 8, y + 9], [x - 8, y]], 1.7, { a: .1, t1: .8 }); pen(ell(x - 13, y + 4.5, 4.5, 4.5, 30, 330), 2.2, { a: .1 }); },
      (x) => { pen(ell(x, y + 2.5, 4, 4, -50, 230), 2.2, { a: .1, t1: .8 }); line(x, y + 7, x, y + 16, 2.3, { a: .1, t1: .8 }); },
      (x) => { pen(ell(x, y + 7, 6, 6, 0, 360), 2.1, { a: .1, t0: .8, t1: .8 }); for (let d = 0; d < 360; d += 45) { const c = Math.cos(d / 57.3), n = Math.sin(d / 57.3); line(x + c * 6, y + 7 + n * 6, x + c * 9, y + 7 + n * 9, 2.3, { a: 0, t0: .9, t1: .9 }); } }];
    T.splice(Math.floor(R() * 4), 1); T.forEach((f, i) => f(L + i * 48)); },
  chamber(o) { const { cx, cy, a, b } = o, h = 24, g = 29, top = (q) => q.map(([x, y]) => [x, y - h]);
    pen(top(ell(cx, cy, a, b, 270 + g, 540)), 3); pen(top(ell(cx, cy, a, b, 180, 270 - g)), 1.9); pen(top(ell(cx, cy, a - 11, b - 9, 270 + g, 630 - g)), 1.5);
    front([...ell(cx, cy, a, b, 0, 180), ...top(ell(cx, cy, a, b, 180, 0))], 1);
    const Fy = (x) => b * Math.sqrt(Math.max(0, 1 - ((x - cx) / a) ** 2)), k = .88, d = Math.acos(k) * 57.3; pen(top(ell(cx, cy, a, b, 180, 180 - d)), 2); battle(cx - a * k, cx + a * k, cy - h, 2.1, Fy, 8.4, 4.5); pen(top(ell(cx, cy, a, b, 0, d)), 2.8);
    pen(ell(cx, cy, a, b, 180, 0), 3.6, { t0: .7, t1: .9 }); line(cx - a, cy - h, cx - a, cy, 1.9, { a: .3 }); line(cx + a, cy - h, cx + a, cy, 3.2, { a: .3 });
    for (const x of [-46, -16, 16, 46]) arch(cx + x, cy + Fy(cx + x) - 6, 5.4, 10); for (let d = 10; d < 44; d += 5) { const p = ell(cx, cy, a - 1, b, d, d + 1)[0]; line(p[0], p[1] - 3, p[0] - 1, p[1] - 3 - 16 * (1 - (d - 10) / 50), 1.2, { a: .1 }); }
    // the moon laid in the floor, among stars
    const mx = cx - 4, my = cy - h / 2 - 1, r = 31, rot = RR(-24, 4), turn = (q) => q.map(([x, y]) => { const c = Math.cos(rot / 57.3), s = Math.sin(rot / 57.3); return [mx + x * c - y * s, my + x * s + y * c]; });
    pen(turn(ell(0, 0, r, r, -50, -310)), 3.1, { a: .3, t0: .3, t1: .3 }); pen(turn(ell(13.5, 0, 24.6, 24.6, -75, -285)), 1.7, { a: .2, t0: .4, t1: .4 });
    for (let d = 112; d < 246; d += 7) { const l = 9 * Math.sin((d - 96) / 166 * Math.PI), u = d / 57.3, v = (d + 5) / 57.3; pen(turn([[Math.cos(u) * (r - 2), Math.sin(u) * (r - 2)], [Math.cos(v) * (r - 2 - l), Math.sin(v) * (r - 2 - l)]]), 1.1, { a: .1 }); }
    const S = [[14, -5, 7], [38, -14, 4.5], [37, 15, 5], [-44, -16, 4], [-42, 17, 3.4]]; for (const [x, y, s] of S.slice(0, 3 + Math.floor(R() * 3))) { const X = mx + x + RR(-2, 2), Y = my + y + RR(-2, 2), P = []; for (let i = 0; i < 8; i++) { const q = i * Math.PI / 4, l = i % 2 ? s * .2 : i % 4 ? s * .7 : s; P.push([X + Math.sin(q) * l, Y - Math.cos(q) * l]); } blot(P); } },
  cloud(o) { const X = o.x - 129, Y = o.y - 1054, q = (p) => p.map(([x, y]) => [x + X, y + Y]);
    for (const [x, y, a, b, d0, d1, w] of [[85, 1099, 15, 13, 118, 285, 2.2], [104, 1082, 19, 18, 170, 318, 2.6], [136, 1076, 23, 21, 196, 352, 3], [166, 1092, 21, 18, 236, 440, 3.3]]) pen(q(ell(x, y, a, b, d0, d1)), w, { a: .4, t0: .35, t1: .3 });
    pen(q(curve([[77, 1111], [98, 1114], [124, 1111], [150, 1114], [171, 1110]])), 2.6, { a: .4, t0: .3 }); pen(q(ell(118, 1100, 15, 12, 186, 300)), 1.9, { a: .2 }); pen(q(ell(147, 1103, 13, 11, 200, 318)), 1.9, { a: .2 }); pen(q(ell(166, 1092, 15, 12, 290, 410)), 1.4, { a: .1 }); for (let i = 0; i < 2; i++) pen(q([[96 + i * 9, 1107 - i * 3.3], [156 - i * 13, 1107 - i * 3.3]]), 1.1, { a: .4, t0: .3 }); },
  // the stair the day comes down by
  stairwell(o) { const { cx, cy } = o, r = 42; pen(ell(cx, cy, r, r, 148, 392), 3.2, { t0: .8, t1: .8, long: 900 }); pen(ell(cx, cy, r - 6, r - 6, 146, 394), 1.3, { a: .5 }); const n = 17, w = R() < .5 ? 1 : -1; for (let i = 0; i <= n; i++) { const t = i / n, d = (w > 0 ? 146 + t * 248 : 394 - t * 248) / 57.3, q = 6 + t * t * 13; line(cx + Math.cos(d) * (r - 8), cy + Math.sin(d) * (r - 8), cx + Math.cos(d) * q, cy + Math.sin(d) * q, i % 4 ? 1.3 : 2.2, { a: .3, t1: .6 }); } pen(ell(cx, cy, 5, 5, 0, 360), 2, { a: .1, t0: .8, t1: .8 }); blot(ell(cx, cy, 1.8, 1.8, 0, 340)); },
};
const FULL = 77, SLIM = 40, LABEL = 23;
const roomFor = (e, i, o) => (e.full ? FULL : SLIM) + (i === 0 && o.label ? LABEL : 0);
