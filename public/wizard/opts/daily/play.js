// Play one day: ink every mark along its length, let people walk, lift the ink again. seek(t) is a pure function of t.
const Q = new URLSearchParams(location.search), LOOP = 15, seg = (t, a, b) => cl((t - a) / (b - a));
const INKED = 5.3, LATE = 5.9, LIFT = 11.9, LIFTED = 13.1;
const cx2 = (i) => document.getElementById(i).getContext('2d'), M = cx2('map'), V = cx2('live');
let ink = [], map;
const lenOf = (m) => (m.fill ? 5 : m.p.length), SPEED = 900; // samples (2.5 px) a pen covers per second, before the day is squeezed into five seconds
function strokeItem(m, t0, t1) { const P = m.fill ? poly(m.p) : shape(m.p); return { t0, t1: Math.max(t1, t0 + .02), draw(c, k) { if (m.fill && k < .5) return; c.fillStyle = m.ink; c.fill(k < 1 && !m.fill ? shape(m.p, Math.max(2, Math.ceil(m.p.length * k))) : P); }, wipe(c) { c.fill(P); c.stroke(P); } }; }
function wordItem(l, t0, d) { const { x, y, font, txt, col, ls } = l; ruler.font = font; ruler.letterSpacing = ls + 'px'; const w = ruler.measureText(txt).width + 26, put = (c) => { c.font = font; c.letterSpacing = ls + 'px'; }; return { t0, t1: t0 + d, draw(c, k) { c.save(); if (k < 1) { c.beginPath(); c.rect(x - 12, y - 170, w * k, 230); c.clip(); } put(c); c.fillStyle = col; c.fillText(txt, x, y); c.restore(); }, wipe(c) { put(c); c.fillText(txt, x, y); c.strokeText(txt, x, y); } }; }
function schedule() {
  const by = new Map(); for (const m of map.marks) { if (!by.has(m.g)) by.set(m.g, []); by.get(m.g).push(m); } const wordsOf = (g) => map.labels.filter(l => l.g === g);
  // the corridor: one hand on each wall, both walking down from now
  const cor = by.get('corridor'), Y0 = 556, Y1 = 1620, C0 = .5, C1 = 2.5, at = (y) => C0 + (C1 - C0) * cl((y - Y0) / (Y1 - Y0));
  { const st = cor.filter(m => m.p[0][1] < 648 && Math.max(...m.p.map(q => q[1])) < 652), tot = st.reduce((s, m) => s + lenOf(m), 0); let u = 0; for (const m of st) { const a = .45 + .45 * u / tot; u += lenOf(m); ink.push(strokeItem(m, a, .45 + .45 * u / tot)); } const rest = new Set(st); for (const m of cor) if (!rest.has(m)) { const ys = m.p.map(q => q[1]), a = Math.min(...ys), b = Math.max(...ys); ink.push(strokeItem(m, at(a) + .3, Math.max(at(b) + .3, at(a) + .3 + lenOf(m) / SPEED))); } }
  // then each place in turn, one pen, walls before details, a little overlap between neighbours
  const G = [...map.order.filter(o => !o.late).map(o => o.group), 'bed'], size = (g) => by.get(g)?.reduce((s, m) => s + lenOf(m), 0) || 1, cost = G.map(g => .22 + size(g) / 5200), W = cost.reduce((a, b) => a + b, 0) - cost[cost.length - 1] * .0, start = 1.1, k = (INKED - start) / (W * .8 + .2 * cost[cost.length - 1]); let t = start;
  const place = (g, a, d) => { const l = by.get(g) || [], tot = size(g), w = wordsOf(g), dd = d * (w.length ? .78 : 1); let u = 0; for (const m of l) { const x = a + dd * u / tot; u += lenOf(m); ink.push(strokeItem(m, x, a + dd * u / tot)); } let b = a + d * .5; const n = w.length; w.forEach((q, i) => ink.push(wordItem(q, b + (d * .5) * i / n, Math.max(.22, d * .5 / n)))); };
  G.forEach((g, i) => { const d = cost[i] * k; place(g, t, d); t += d * .8; });
  for (const o of map.order.filter(o => o.late)) { place(o.group, LATE, 1.3); o.at = LATE; }
  for (const o of map.runs) if (!o.late) { o.at = Math.min(...ink.slice(-1).map(() => 0)) || start + (INKED - start) * cl((o.y - 560) / 1000); }
  const hd = [[0, .35], [.2, .6], [.5, .8], [1, .9], [1.7, .8], [2.4, .9]]; map.head.forEach((h, i) => { const j = map.D && i > 1 && !(map.head.length > 5) ? i + 0 : i, [a, d] = hd[Math.min(j, 5)]; ink.push(wordItem({ x: h[0], y: h[1], font: h[2], txt: h[3], col: h[4], ls: h[5] }, a, d)); });
  for (const m of by.get('swash')) ink.push(strokeItem(m, .7, 1.5));
  ink.sort((a, b) => a.t1 - b.t1); // lifting: the same marks backwards, last one first
  const n = ink.length, span = LIFTED - LIFT - .12; ink.forEach((m, i) => { m.l0 = LIFT + span * (1 - (i + 1) / n); m.l1 = m.l0 + .12; });
}
const track = (p) => { const q = resample(p, 2), n = q.length; return { len: (n - 1) * 2, at(d) { const i = cl(Math.floor(d / 2), 0, n - 2), a = q[i], b = q[i + 1], f = cl(d / 2 - i); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, Math.atan2(b[1] - a[1], b[0] - a[0])]; } }; };
const SOLE = new Path2D('M-1,-16C3.6,-17.4 7.6,-12.4 7.2,-5.4C6.9,-1.2 5.2,.8 4.8,4.2C2,5 -1.4,5.2 -3.4,4.6C-3.8,1 -6.6,-2.6 -6.3,-8C-6,-12.8 -4,-15.4 -1,-16ZM-3,7.8C-.6,8.5 2.4,8.2 4.5,7.4C5.4,12 4,15.9 .8,16C-2.6,16 -3.8,12 -3,7.8Z');
let gait = 1; // everyone's prints go as the ink is lifted
function foot(P, d, side, sc, op, w, col = INK) { op *= gait; if (op <= 0) return; const [x, y, a] = P.at(d); V.save(); V.globalAlpha = op; V.fillStyle = col; V.translate(x - Math.sin(a) * side * w, y + Math.cos(a) * side * w); V.rotate(a + Math.PI / 2 + side * .1); V.scale(sc * side, sc); V.fill(SOLE); V.restore(); }
function walk(P, t, { t0 = 0, sd = .4, stride = 30, n = 0, sc = 1, w = 10, keep = 5, ph = 0 }) { const last = Math.floor((t - t0) / sd); for (let i = n && n < 20 ? 0 : Math.max(0, last - keep - 1); i <= last && (!n || i < n); i++) { const age = t - t0 - i * sd, stay = n && i >= n - 2, d = n ? 8 + i * stride : (ph + i * stride) % P.len; if (n && d > P.len) continue; foot(P, d, i % 2 ? 1 : -1, sc, cl(age / .1) * (stay ? 1 : 1 - cl((age - sd * (keep - 2)) / (sd * 2))), w); } }
// a waving ribbon with both ends folded behind it, penned like everything else
function ribbon(txt, size) { const font = F.sc(size), w = wide(font, txt, 1) + 26, h = 30, ox = 26, oy = 14; seedWith(txt); const keep = marks; marks = []; const f = u => 3.4 * Math.sin(u / w * Math.PI * 2), X = u => ox + u, Y = (u, v) => oy + f(u) + v, row = v => Array.from({ length: 21 }, (_, i) => [X(w * i / 20), Y(w * i / 20, v)]), sil = [];
  for (const s of [0, 1]) { const e = s ? w : 0, k = s ? 1 : -1, q = (a, b) => [X(e + k * a), Y(e, b)]; sil.push([q(-13, 9), ...curve([q(-13, 9), q(4, 7.5), q(24, 11)], 6), q(16, 25), ...curve([q(24, 41), q(4, 38.5), q(-13, 40)], 6)]);
    pen(curve([q(0, 7.8), q(10, 8), q(24, 11)], 6), 1.8, { a: .1 }); pen([q(24, 11), q(16, 25), q(24, 41)], 1.7, { a: .1, t1: .8 }); pen(curve([q(24, 41), q(4, 38.5), q(-13, 40)], 6), 2.2, { a: .1, t1: .7 }); pen([q(-13, 40), q(-13, 30)], 1.6, { a: 0 }); for (let i = 0; i < 4; i++) pen([q(-10 + i * 3.2, 39.2 - i * .2), q(-10 + i * 3.2, h + 1.6)], 1.15, { a: 0, t1: .8 }); }
  const body = [...row(0), ...row(h).reverse()]; front(body, .8); const tail = marks; marks = []; pen(row(0), 2, { a: .2, t0: .8, t1: .7, long: 900 }); pen(row(h), 3, { a: .2, t0: .8, t1: .8, long: 900 }); pen([[X(0), Y(0, 0)], [X(0), Y(0, h)]], 1.8, { a: .1, t1: .8 }); pen([[X(w), Y(w, 0)], [X(w), Y(w, h)]], 2.6, { a: .1, t1: .8 }); const all = [...marks, ...tail].map(m => ({ m, P: shape(m.p) })), tot = all.reduce((s, a) => s + a.m.p.length, 0), B = [...sil, body].map(poly); marks = keep;
  const paint = (c, k) => { if (k <= 0) return; if (k > .25) { c.fillStyle = '#000'; for (const p of B) c.fill(p); } let u = 0; const pos = k / .75 * tot; for (const { m, P } of all) { const f = cl((pos - u) / m.p.length); u += m.p.length; if (f <= 0) break; c.fillStyle = m.ink; c.fill(f < 1 ? shape(m.p, Math.max(2, Math.ceil(m.p.length * f))) : P); }
    c.font = font; c.letterSpacing = '0px'; c.fillStyle = INK; let v = 13; const lim = w * seg(k, .55, 1); for (const ch of txt) { ruler.font = font; ruler.letterSpacing = '1px'; const cw = ruler.measureText(ch).width; if (v > lim) break; c.save(); c.translate(X(v + cw / 2), Y(v + cw / 2, 21.5)); c.rotate(Math.atan(3.4 * Math.PI * 2 / w * Math.cos((v + cw / 2) / w * Math.PI * 2))); c.fillText(ch, -cw / 2, 0); c.restore(); v += cw; } };
  const full = document.createElement('canvas'); full.width = w + 2 * ox + 4; full.height = h + 36; paint(full.getContext('2d'), 1); return { w: full.width, draw(x, y, k) { if (k <= 0) return; x = Math.round(x); y = Math.round(y); if (k >= 1) return V.drawImage(full, x, y); V.save(); V.translate(x, y); paint(V, k); V.restore(); } }; }
let you, gone, tYou, tOut, tRun = [], pace = [], upto = -1, cur = 0, low = 0, lifting = false;
function seek(t) {
  V.clearRect(0, 0, 562, 1920);
  if (t < LIFT) { // laid down once and left; only the strokes under a pen are redrawn
    if (t < upto || lifting || upto < 0) { M.clearRect(0, 0, 562, 1920); cur = 0; lifting = false; }
    while (cur < ink.length && ink[cur].t1 <= t) ink[cur++].draw(M, 1);
    if (t < LATE + 2) for (let i = cur; i < ink.length; i++) { const m = ink[i]; if (m.t0 < t) m.draw(V, (t - m.t0) / (m.t1 - m.t0)); }
  } else if (t < LIFTED) {
    if (!lifting || t < upto) { M.clearRect(0, 0, 562, 1920); for (const m of ink) m.draw(M, 1); low = ink.length; lifting = true; }
    M.globalCompositeOperation = 'destination-out'; M.fillStyle = M.strokeStyle = '#000'; M.lineWidth = 2.6; M.lineJoin = 'round'; while (low > 0 && ink[low - 1].l0 <= t) ink[--low].wipe(M); M.globalCompositeOperation = 'source-over';
    for (let i = low; i < ink.length && ink[i].l1 > t; i++) ink[i].draw(V, 1 - (t - ink[i].l0) / .12);
  } else if (!lifting || t < upto || low >= 0) { M.clearRect(0, 0, 562, 1920); lifting = true; low = -1; }
  upto = t; gait = 1 - seg(t, LIFT, LIFT + .35);
  if (t < LIFTED) {
    const T0 = 2.6, n = 5, sd = .45, p = tYou.at(8 + cl(Math.floor((t - T0) / sd), 0, n - 1) * 30), s = map.L.s0; walk(tYou, t, { t0: T0, sd, n });
    you.draw(s < 0 ? p[0] - 46 - you.w : p[0] + 47, p[1] - 32, Math.min(seg(t, T0 - .2, T0 + .4), 1 - seg(t, LIFT, LIFT + .3)));
    if (map.shop) { const t1 = 4.6; if (t > t1) pace.forEach((P, i) => walk(P, t + 4, { sd: .5 + i * .12, stride: 25 - i, sc: .5, w: 4.5, keep: 4 - i, ph: i * 60 })); }
    if (tOut) { const t0 = 6.6, sd = .22, st = 40, L = tOut.len; walk(tOut, t, { t0, sd, stride: st, n: 99, sc: .85, w: 9, keep: 7 }); const d = (t - t0) / sd * st, q = tOut.at(cl(d, 0, L)), k = Math.min(seg(d, L * .5, L * .5 + 110), 1 - seg(d, L + 90, L + 200)); const c = map.L.ch.cx; gone.draw(map.L.bl > 0 ? cl(q[0] - gone.w / 2, Math.min(c + 66, 556 - gone.w), 556 - gone.w) : cl(q[0] - gone.w / 2, 2, Math.max(2, c - 66 - gone.w)), 1696, k); }
    map.runs.forEach((o, j) => { const P = tRun[j], a = o.late ? LATE + .1 : o.at; for (let i = 0; i * 25 < P.len; i++) foot(P, i * 25, i % 2 ? 1 : -1, .5, seg(t, a + i * .055, a + .1 + i * .055), 5, o.past ? DIM : INK); });
    const c = map.cloud, wet = seg(t, 4.4, 5) * gait; if (c && wet) { V.fillStyle = INK; const fall = c.h - 92; for (let i = 0; i < 9; i++) { const u = (t * .9 + h1(i)) % 1, x = c.x - 44 + i * 11.5 + h1(i + 9) * 8, y = c.y + 66 + u * (fall - 14); V.globalAlpha = Math.sin(u * Math.PI) * .95 * wet; V.beginPath(); V.moveTo(x + 1, y); V.quadraticCurveTo(x - 2.4, y + 9, x - 6.4, y + 15); V.quadraticCurveTo(x - 7, y + 18.4, x - 4.2, y + 17); V.quadraticCurveTo(x - 1, y + 10, x + 1, y); V.fill(); } V.globalAlpha = 1; }
  } else { V.save(); V.beginPath(); V.rect(280, 900, 520 * seg(t, 13.1, 14) , 120); V.clip(); if (t > 14.45) { V.beginPath(); V.rect(280 + 520 * seg(t, 14.45, 14.95), 900, 520, 120); V.clip(); } V.font = F.i(66); V.letterSpacing = '0px'; V.fillStyle = INK; V.textAlign = 'center'; V.fillText('Mischief managed.', 540, 980); V.restore(); }
}
const load = async (f, off) => { if (location.protocol === 'file:') return off; const r = await fetch(f, { cache: 'no-store' }); if (!r.ok) throw Error(`${f}: ${r.status}`); return r.json(); };
// call again with new data to redraw the map, for example when a workout is logged
window.setDay = (day) => { ink = []; upto = -1; map = window.map_ = buildMap(day, presets); schedule();
  you = ribbon('You', 20); gone = map.finished ? ribbon(`${map.finished}: done`, 17) : null; tYou = track(map.you); tOut = map.out && gone ? track(map.out) : null; tRun = map.runs.map(o => track(o.path));
  pace = []; if (map.shop) { const { c, py } = map.shop; pace = [track(ell(c - 40, py, 36, 15, 0, 360)), track(ell(c + 38, py - 2, 26, 12, 360, 0))].slice(0, map.running); } };
(async () => {
  await Promise.all(['10px Alm', '10px SC', 'italic 10px Fell'].map(f => document.fonts.load(f)));
  const name = (Q.get('day') || 'light').replace(/[^\w-]/g, ''); const [day, presets] = await Promise.all([load(`days/${name}.json`, window.OFFLINE?.days[name]), load('presets.json', window.OFFLINE?.presets)]);
  window.presets = presets; window.setDay(day);
  window.seek = seek; window.ready = 1;
  if (Q.has('t')) return seek(+Q.get('t')); if (Q.has('film')) return seek(0); const t0 = performance.now(); (function f(n) { seek(Math.max(0, (n - t0) / 1000) % LOOP); requestAnimationFrame(f); })(t0);
})();
