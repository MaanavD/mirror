// buildMap(day, presets): lay the day out along a corridor, then pen it.
const F = { i: s => `italic ${s}px Fell`, sc: s => `${s}px SC`, n: s => `${s}px Alm` };
const ruler = document.createElement('canvas').getContext('2d');
const wide = (font, txt, ls = 0) => { ruler.font = font; ruler.letterSpacing = ls + 'px'; return ruler.measureText(txt).width; };
const fit = (txt, w, big, small) => { let s = big; while (s > small && wide(F.i(s), txt) > w) s--; while (wide(F.i(s), txt) > w && txt.length > 4) txt = txt.replace(/.…?$/u, '').trimEnd() + '…'; return [txt, s]; };
const NUM = 'no one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty'], say = (n) => (n <= 20 ? NUM[n] : n < 60 ? TENS[n / 10 | 0] + (n % 10 ? '-' + NUM[n % 10] : '') : String(n));
const gapMin = (i, prevMark, d, h0) => { const g = Math.max(prevMark ? 14 : 22, d * 1.25); return i === 1 && d ? Math.max(g, WALK + 24 - TOP - h0 + d * 1.25) : g; }; // a bend waits until You has passed
const mins = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; }, clock = (s) => { const [h, m] = s.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')}`; };
function until(m) { if (m < 1) return 'now'; if (m < 60) { m = m > 10 ? Math.round(m / 5) * 5 : m; if (m < 60) return m === 1 ? 'in a minute' : `in ${say(m)} minutes`; } m = Math.round(m / 5) * 5; const h = m / 60 | 0, r = m % 60, H = h === 1 ? 'an hour' : `${say(h)} hours`; return `in ${H}${r === 30 ? ' and a half' : r ? ` and ${say(r)}` : ''}`; }
const hourWord = (s) => { const [h, m] = s.split(':').map(Number); return (m >= 45 ? '' : m >= 15 ? 'half past ' : '') + (h % 12 === 0 && m < 45 ? (h ? 'noon' : 'midnight') : say((h + (m >= 45)) % 12 || 12)); };
const has = (title, w) => new RegExp(`(^|[^a-z])${w}s?([^a-z]|$)`, 'i').test(title);

function readDay(day, presets) {
  const now = mins(day.now), late = (t) => (t < 5 * 60 ? t + 1440 : t), n = late(now), bed = Math.max(n + 20, late(mins(day.bed)));
  const evs = (day.events || []).map((e) => { const p = (day.plan || []).find(q => q.event && (q.event === e.title || q.event === e.start)) || {};
    const rule = presets.rules.find(r => r.words?.some(w => has(e.title, w))) || presets.rules.find(r => r.calendar && r.calendar === e.calendar) || presets.otherwise;
    const a = late(mins(e.start)), b = Math.max(a + 10, late(mins(e.end || e.start))); const type = p.type in PLACES ? p.type : rule.place in PLACES ? rule.place : 'room';
    return { a, b, start: e.start, title: p.label || e.title, type, label: rule.label, flourish: p.flourish, past: !!e.done || b <= n, done: !!e.done, key: `${day.date} ${e.start} ${e.title}` }; }).sort((p, q) => p.a - q.a);
  return { n, bed, past: evs.filter(e => e.past), next: evs.filter(e => !e.past) };
}
const TOP = 578, END = 1534, WALK = 762; // bands of places live between TOP and END; "You" stops at WALK
function layout(D, day) {
  // one place per event; neighbours of the same kind share a building
  const all = [], keep = [...D.past.filter(e => e.type === 'grounds' && e.done).slice(-1)]; const other = D.past.filter(e => !keep.includes(e)).slice(-1); [...other, ...keep].sort((p, q) => p.a - q.a).forEach(e => all.push({ type: e.type === 'grounds' && e.done ? 'grounds' : 'mark', evs: [e], past: 1, late: e.done && (e.type === 'grounds' || e.type === 'arena'), t: e.a, key: e.key }));
  for (const e of D.next) { const g = all[all.length - 1]; if (g && !g.past && g.type === e.type && e.type !== 'grounds' && e.a - g.evs[g.evs.length - 1].b <= 15) g.evs.push(e); else all.push({ type: e.type, evs: [e], t: e.a, key: e.key, label: all.some(q => q.type === e.type && !q.past) ? '' : e.label, flourish: e.flourish }); }
  const live = all.filter(g => !g.past); const head = D.next.find(e => e.a >= D.n); if (live[0]) live[0].evs[0].full = 1; if (head) head.full = 1; for (const g of live) if (g.evs.length === 1) g.evs[0].full = 1;
  const tall = (g) => g.type === 'mark' ? 46 : g.type === 'grounds' ? 150 : g.type === 'arena' && g.evs.length === 1 ? 176 : (g.type === 'tavern' ? 12 : g.type === 'market' ? 6 : 0) + UP + TH + LOW + 6 + g.evs.reduce((s, e, i) => s + roomFor(e, i, g) + (i ? 9 : 0), 0);
  const shop = { type: 'workshop', key: day.date + ' shop', t: null }, SH = 176, lanes = { 1: [190, 262], '-1': [390, 318] };
  for (const g of all) if (g.type === 'arena' && g.evs.length > 1) g.type = 'room';
  for (let shrunk = 0; ; shrunk++) {
    const k = all.length, best = [];
    for (const own of [1, 0]) { if (!own && (!k || all[k - 1].past || all[k - 1].type === 'mark')) continue;
      const list = own ? [...all, shop] : all, m = list.length; if (m > 9) continue;
      const hs = list.map((g, i) => g.type === 'workshop' ? SH : !own && i === m - 1 ? Math.max(tall(g), SH) : tall(g)), sum = hs.reduce((a, b) => a + b, 0);
      // grow the corridor band by band, keeping only the cheapest and the shortest beginnings
      let part = [{ need: sum, cost: own ? 0 : .7, bends: 0, S: [], M: [] }]; for (let i = 0; i < m; i++) { const g = list[i], tight = g.type === 'workshop' || (i === m - 1 && !own), pref = hash(g.key + 'side') % 100 < 62 ? 1 : -1, grown = [];
        for (const p of part) for (const s of [1, -1]) for (const inner of tight ? [1] : [0, 1]) { const x = lanes[s][inner], d = i ? Math.abs(x - p.M[i - 1]) : 0, need = p.need + (i ? gapMin(i, list[i - 1].type === 'mark', d, hs[0]) : 0); if (need <= END - TOP) grown.push({ need, cost: p.cost + (s !== pref ? .8 : 0) + (inner && g.type !== 'workshop' ? .25 : 0), bends: p.bends + (d ? 1 : 0), S: [...p.S, s], M: [...p.M, x] }); }
        if (grown.length > 260) { const short = [...grown].sort((p, q) => p.need - q.need).slice(0, 80); part = [...new Set([...grown.sort((p, q) => p.cost - q.cost).slice(0, 180), ...short])]; } else part = grown; }
      for (const { need, cost, bends, S, M } of part) { const slack = END - TOP - need; best.push({ cost: cost + Math.max(0, 1 - bends) * 1.5 * (m > 2) + Math.max(0, bends - 2) * .9 + (slack < 90 ? (90 - slack) / 60 : 0), own, list, hs, S, M, slack }); } }
    best.sort((a, b) => a.cost - b.cost);
    for (const [j, b] of best.slice(0, 60).entries()) { const L = settle(b, D, day); if (L.cloud !== null || j === Math.min(best.length, 60) - 1) return L; }
    // too full: the furthest places become small marks, the next one never does
    const far = all.filter(g => !g.past && g.type !== 'mark' && !g.evs.includes(head)); if (far.length > (head ? 0 : 1)) { const g = far[far.length - 1]; g.type = 'mark'; if (g.evs.length > 1) { const at = all.indexOf(g); all.splice(at, 1, ...g.evs.map(e => ({ ...g, evs: [e], t: e.a, key: e.key }))); } }
    else { const p = all.findIndex(g => g.past); if (p >= 0) all.splice(p, 1); else if (all.length > 1) all.pop(); else { const g = all[0]; if (g.evs.length < 2) throw Error('day does not fit'); g.evs.pop(); } }
    while (all.length > 8) all.pop();
  }
}
function settle({ own, list, hs, S, M, slack }, D, day) {
  // spare paper goes to the gaps in proportion to the open time in them
  const m = list.length, w = []; let t = D.n; list.forEach((g, i) => { if (g.past) { w.push(i ? 1 : 0); return; } if (g.type === 'workshop') { w.push(Math.sqrt(Math.max(20, D.bed - t)) * .7); return; } w.push(Math.sqrt(Math.max(0, g.t - t)) + (i ? 2 : 0)); t = g.evs[g.evs.length - 1].b; }); w.push(Math.sqrt(Math.max(10, D.bed - t)) * (own ? .3 : .8)); const W = w.reduce((a, b) => a + b, 0) || 1;
  let y = TOP; const B = []; list.forEach((g, i) => { if (i) y += gapMin(i, list[i - 1].type === 'mark', Math.abs(M[i] - M[i - 1]), hs[0]); y += slack * w[i] / W; B.push({ g, s: S[i], m: M[i], y, h: hs[i] }); y += hs[i]; });
  const mid = (gy) => { const v = gy - H; let q = B[0]?.m ?? 262; for (let i = 1; i < B.length; i++) { const a = B[i - 1].y + B[i - 1].h, b = B[i].y; if (v >= b) q = B[i].m; else if (v > a) { const need = Math.max(20, Math.abs(B[i].m - B[i - 1].m) * 1.45), c = Math.min(b - a, need), a0 = Math.min(b - c, Math.max((a + b - c) / 2, WALK + 24)); q = B[i - 1].m + (B[i].m - B[i - 1].m) * ease(cl((v - a0) / c)); break; } else break; } return q; };
  const occ = [], put = (n, x0, y0, x1, y1) => occ.push({ n, x0, y0, x1, y1 }), P = [];
  let shopAt = null; const width = (s, m, spired) => s > 0 ? [m + HALF + 5.5, spired ? 535 : 548] : [spired ? 32 : 28, m - HALF - 5.5];
  B.forEach((b, i) => { const { g, s, m, y, h } = b; let [x0, x1] = width(s, m, ['office', 'gate', 'workshop'].includes(g.type)); const o = { ...g, s, x0, x1, y, h };
    if (g.type === 'workshop') { shopAt = o; return; }
    if (!own && i === B.length - 1) { const [a, c] = width(-s, m, 1); shopAt = { ...{ type: 'workshop', key: day.date + ' shop' }, s: -s, x0: a, x1: c, y: y + h - 176, h: 176 }; o.y = y + (h - tallOf(g, h)) / 2; }
    // a building is only as wide as its words need, give or take
    seedWith(g.key + 'wide'); const full = x1 - x0; let want = full; if (g.type !== 'grounds' && g.type !== 'mark') { const tw = Math.max(...g.evs.map(e => e.full ? wide(F.i(32), e.title) : wide(F.n(28), clock(e.start)) + 12 + wide(F.i(27), e.title))); want = Math.min(full, Math.max(g.type === 'arena' ? 236 : 232, tw + (g.type === 'arena' ? 128 : 74)) + RR(0, 60)); } if (g.type === 'mark') { const nudge = y < 640 ? 12 : 0; if (s > 0) x0 += nudge; else x1 -= nudge; o.x0 = x0; o.x1 = x1; o.ttl = g.past ? fit(g.evs[0].title, Math.min(200, x1 - x0 - 60 - wide(F.n(26), clock(g.evs[0].start))), 24, 20) : null; want = 44 + wide(F.n(26), clock(g.evs[0].start)) + (o.ttl ? 10 + wide(F.i(o.ttl[1]), o.ttl[0]) : 0); } if (s > 0) o.x1 = x0 + want; else o.x0 = x1 - want; P.push(o); });
  if (shopAt) { if (shopAt.s > 0) shopAt.x1 = Math.min(shopAt.x1, shopAt.x0 + 190); else shopAt.x0 = Math.max(38, shopAt.x1 - 190); shopAt.door = shopAt.s > 0 ? shopAt.x1 - 88 : shopAt.x0 + 88; P.push(shopAt); }
  const mb = B.length ? B[B.length - 1].m : 262, ch = { type: 'chamber', key: day.date + ' bed', cx: mb, cy: 1674, a: 86, b: 69 }, bl = shopAt ? -shopAt.s : 1;
  for (const o of P) put(o.type, o.x0 - 6, o.y, o.x1 + 6, o.y + o.h);
  put('chamber', ch.cx - 92, 1560, ch.cx + 92, 1748); put('bed', bl > 0 ? ch.cx + 92 : ch.cx - 210, 1610, bl > 0 ? ch.cx + 210 : ch.cx - 92, 1748);
  if (shopAt) { put('way out', shopAt.door - 22, shopAt.y + 150, shopAt.door + 22, 1790); put('chimney', outer(shopAt) - 26, shopAt.y - 66, outer(shopAt) + 26, shopAt.y); }
  const s0 = B[0] ? -B[0].s : 1, m0 = mid(600); put('you', s0 < 0 ? m0 - 162 : m0 + 44, 610, s0 < 0 ? m0 - 44 : m0 + 162, WALK + 24);
  // paper left bare above each outer corner decides how tall its towers may be
  for (const o of P) { const x = outer(o); o.clear = Math.min(...occ.filter(q => q.y1 <= o.y + 1 && q.x1 > x - 40 && q.x0 < x + 40).map(q => o.y - q.y1), o.y - 530); }
  for (const o of P) if (o.type !== 'workshop' && o.clear > 62) put('spire', outer(o) - 30, o.y - Math.min(84, o.clear), outer(o) + 30, o.y);
  // when is it on the page
  const pts = [[D.n, 640], ...P.filter(o => o.t && !o.past).map(o => [o.t, o.y + o.h / 2]).sort((a, b) => a[0] - b[0]), [D.bed, 1560]], yOf = (t) => { for (let i = 1; i < pts.length; i++) if (t <= pts[i][0]) { const [a, u] = pts[i - 1], [b, v] = pts[i]; return u + (v - u) * cl((t - a) / Math.max(1, b - a)); } return 1560; };
  let cloud; const wr = day.weather || {}; if (wr.rainFrom) { const late = (t) => (t < 300 ? t + 1440 : t), a = late(mins(wr.rainFrom)), b = late(mins(wr.rainTo || wr.rainFrom)) + (wr.rainTo ? 0 : 60); if (b > D.n && a < D.bed) { cloud = null; const ty = yOf(Math.max(a, D.n)) - 20, txt = a <= D.n ? `rain till ${hourWord(wr.rainTo || wr.rainFrom)}` : `rain at ${hourWord(wr.rainFrom)}`, W2 = Math.max(126, wide(F.i(26), txt) + 4);
    let score = 1e9; for (const h of [166, 140]) for (let y = TOP; y + h < 1740; y += 6) for (const s of [-1, 1]) { let e = s < 0 ? 1e9 : -1e9; for (let v = y - 6; v <= y + h + H; v += 8) { const q = v < 1590 ? mid(v) : ch.cx; e = s < 0 ? Math.min(e, q - HALF - 14) : Math.max(e, q + HALF + 14); } const x0 = s < 0 ? 24 : e, x1 = s < 0 ? e : 554; if (x1 - x0 < W2) continue; for (const x of [x0, (x0 + x1 - W2) / 2, x1 - W2]) { if (occ.some(q => q.x1 > x - 5 && q.x0 < x + W2 + 5 && q.y1 > y - 8 && q.y0 < y + h + 10)) continue; const c = Math.abs(y - ty) + (h < 166 ? 30 : 0) + Math.abs(x + W2 / 2 - (s < 0 ? e - W2 / 2 : e + W2 / 2)) * .15; if (c < score) { score = c; cloud = { type: 'cloud', key: day.date + ' cloud', x: x + W2 / 2, y, h, txt, w: W2 }; } } } if (cloud) put('cloud', cloud.x - W2 / 2, cloud.y, cloud.x + W2 / 2, cloud.y + cloud.h); } }
  return { P, B, mid, ch, bl, shop: shopAt, cloud, occ, s0 };
}
const tallOf = (g, h) => Math.min(h, g.type === 'grounds' ? 150 : g.type === 'arena' ? 176 : (g.type === 'tavern' ? 12 : g.type === 'market' ? 6 : 0) + UP + TH + LOW + 6 + g.evs.reduce((s, e, i) => s + roomFor(e, i, g) + (i ? 9 : 0), 0));

function buildMap(day, presets) {
  const D = readDay(day, presets), L = layout(D, day), { mid, ch } = L; marks = []; tone = INK; const labels = [];
  const say2 = (x, y, font, txt, col = tone, ls = 0) => { labels.push({ g: group, x, y, font, txt, col, ls }); return wide(font, txt, ls); };
  // doors: where each place opens off the corridor
  const holes = { 1: [], '-1': [] }; for (const o of L.P) { const y0 = o.y + UP + (o.type === 'tavern' ? 12 : o.type === 'market' ? 6 : 0) + TH; let a, b; if (o.type === 'mark') continue; if (o.type === 'grounds') { a = Math.max(o.y + 62, 660); b = a + 78; o.gate = [a, b - H]; } else if (o.type === 'arena') { const B2 = (o.h - 30) / 2, c = o.y + 30 + B2; a = c - B2 * .342 - 2; b = c + B2 * .342 + 2; } else { a = Math.max(668, y0 + (o.type === 'workshop' ? 30 : o.label ? 36 : 14)); b = a + 54; } holes[o.s].push([a, b]); }
  // the corridor
  group = 'corridor'; seedWith(day.date + ' stair'); PLACES.stairwell({ cx: mid(600), cy: 604 });
  const foot = ch.cy - 24 - ch.b * Math.sqrt(1 - (HALF / ch.a) ** 2) + H; for (const s of [-1, 1]) { seedWith(day.date + ' wall' + s); let y = 651; const f = (v) => mid(v) + s * HALF; for (const [a, b] of holes[s].sort((p, q) => p[0] - q[0])) { if (a - y > 6) wallDown(f, y, a, { cutTop: y > 651, cutBottom: 1 }); y = b; } wallDown(f, y, foot + 2, { cutTop: y > 651 }); }
  for (let i = 0; i < 5; i++) { const y = 1540 + i * 11, x = ch.cx - HALF + 6; line(x, y, x + 58, y + .5, 2.5, { a: .5, t1: .6 }); line(x + 2, y + 3.4, x + 38 - i * 2, y + 3.6, 1, { a: .3 }); }
  // the places, from now towards bed
  const order = [...L.P, L.cloud].filter(Boolean).sort((p, q) => p.y - q.y); let runs = [];
  for (const o of order) { group = o.key + (o.late ? ' late' : ''); o.group = group; tone = o.past ? DIM : INK; seedWith(o.key);
    if (o.type === 'cloud') { PLACES.cloud(o); say2(o.x - wide(F.i(26), o.txt) / 2, o.y + o.h - 4, F.i(26), o.txt, DIM); continue; }
    const e = o.evs?.[0];
    if (o.type === 'mark') { PLACES.mark(o); const tm = clock(e.start), x = o.s > 0 ? o.x0 + 34 : 0, ttl = o.ttl, w = wide(F.n(26), tm) + (ttl ? 10 + wide(F.i(ttl[1]), ttl[0]) : 0), X = o.s > 0 ? x : o.x1 - 34 - w; const q = say2(X, o.y + o.h - 10, F.n(26), tm); if (ttl) say2(X + q + 10, o.y + o.h - 10, F.i(ttl[1]), ttl[0]); continue; }
    if (o.type === 'grounds') { PLACES.grounds(o); const xi = o.s > 0 ? o.x0 : o.x1, W = o.x1 - o.x0 - 40, X = (u) => xi + o.s * u * W, [a, b] = o.gate, up = o.y + 18, dn = o.y + o.h - 12, my = (up + dn) / 2; o.path = [...curve([[X(.0), a + 6], [X(.16), up + 20], [X(.42), up + 4], [X(.74), up], [X(.95), up + 24], [X(1), my], [X(.93), dn - 22], [X(.7), dn - 2], [X(.4), dn], [X(.17), dn - 12], [X(0), b - 6]], 10)];
      const tm = clock(e.start), tw = wide(F.n(28), tm) + 12, one = tw + wide(F.i(30), e.title) < W - 60, [tt, sz] = fit(e.title, one ? W : W - 60, 30, 22), w = tw + wide(F.i(sz), tt), x = X(.52) - w / 2; if (!one) { say2(X(.52) - (tw - 12) / 2, my - 4, F.n(28), tm); say2(X(.52) - wide(F.i(sz), tt) / 2, my + 26, F.i(sz), tt); runs.push(o); continue; } const q = say2(x, my + 9, F.n(28), tm); say2(x + q + 12, my + 9, F.i(sz), tt); runs.push(o); continue; }
    if (o.type === 'workshop') { PLACES.workshop(o); const c = (o.x0 + o.x1) / 2 + o.s * -2, n = day.threads?.running || 0, y = o.y + UP + TH; const lb = presets.workshop.label; say2(c - wide(F.sc(19), lb, 1) / 2, y + 23, F.sc(19), lb, INK, 1); const tx = `${say(n)} at work`; if (n) say2(c - wide(F.i(23), tx) / 2 + (o.s < 0 ? 4 : 0), y + 91, F.i(23), tx, DIM); o.c = c; o.py = y + 52; continue; }
    // rooms and courts
    if (o.type === 'arena') { const x = o.s > 0 ? o.x0 + 44 : o.x0 + 46, room = o.x1 - o.x0 - 84, h2 = room - wide(F.i(30), e.title) > 58 && o.flourish !== 'none', [tt, sz] = fit(e.title, room, 31, 22); o.hoops = h2 && (o.s > 0 ? 1 : x + wide(F.i(sz), tt) + 22); PLACES.arena(o); const c = o.y + 2 + (o.h - 30) / 2 + 16; say2(x, c - 6, F.n(36), clock(e.start)); say2(x, c + 31, F.i(sz), tt); continue; }
    PLACES[o.type](o); let y = o.y + UP + (o.type === 'tavern' ? 12 : o.type === 'market' ? 6 : 0) + TH; const x = o.x0 + 22; if (o.label) { say2(x, y + 24, F.sc(19), o.label, DIM, 2); } o.evs.forEach((e, i) => { if (i) y += 9; else if (o.label) y += LABEL; const tm = clock(e.start); if (e.full) { const [tt, sz] = fit(e.title, o.x1 - o.x0 - 40, 32, 22); say2(x, y + 35, F.n(36), tm); say2(x, y + 67, F.i(sz), tt); y += FULL; } else { const q = say2(x, y + 29, F.n(28), tm) + 12, [tt, sz] = fit(e.title, o.x1 - o.x0 - 42 - q, 27, 20); say2(x + q, y + 29, F.i(sz), tt); y += SLIM; } });
  }
  tone = INK; group = 'bed'; seedWith(ch.key); PLACES.chamber(ch);
  { const tm = clock(day.bed), lb = presets.bed.label, w = Math.max(wide(F.i(44), lb), wide(F.n(30), tm)), x = L.bl > 0 ? ch.cx + ch.a + 22 : ch.cx - ch.a - 22 - w; say2(x, 1652, F.i(44), lb); say2(x, 1692, F.n(30), tm); if (D.bed - D.n <= 120) say2(x, 1724, F.i(26), `up at ${clock(day.wake)}`, DIM); }
  group = 'swash'; seedWith(day.date + ' swash'); { const k = RR(372, 420), u = R() < .5 ? 1 : -1; pen(curve([[60, 357], [130, 357 - 11 * u], [215, 353], [k - 110, 357 + 5 * u], [k - 40, 355], [k + 4, 338], [k - 4, 326], [k - 18, 335], [k - 4, 354], [k + 40, 358], [508, 351]], 14), 3.2, { a: .3, t0: .2, t1: .15, long: 9999 }); }
  // the words at the top
  const next = D.next.find(e => e.a >= D.n), M = 'January February March April May June July August September October November December'.split(' '), dt = new Date(day.date + 'T12:00'), wt = day.weather; group = 'head';
  const [h1, s1] = fit(next ? next.title : presets.bed.label, 490, 62, 40);
  const head = [[52, 215, F.n(176), clock(day.now), INK, 0], [60, 274, F.sc(30), `${'Sunday Monday Tuesday Wednesday Thursday Friday Saturday'.split(' ')[dt.getDay()]}, ${M[dt.getMonth()]} ${dt.getDate()}`, INK, 2], ...(wt ? [[60, 324, F.i(34), `${wt.temp}° and ${wt.text}`, DIM, 0]] : []), [60, 446, F.i(s1), h1, INK, 0], [62, 504, F.i(40), until((next ? next.a : D.bed) - D.n), DIM, 0], ...(day.music ? [[60, 1850, F.i(fit(day.music, 480, 30, 22)[1]), fit(day.music, 480, 30, 22)[0], DIM, 0]] : [])];
  // ways to walk
  const you = []; for (let y = 640; y <= WALK + 40; y += 6) you.push([mid(y + H), y]);
  let out = null; if (L.shop && day.threads?.finished?.length) { const s = L.shop, d = s.door, t = -s.s; out = curve([[d, s.y + s.h - 14], [d, (s.y + s.h + 1650) / 2], [d + s.s * 2, 1668], [d - s.s * 22, 1738], [ch.cx + s.s * 20, 1776], [ch.cx - s.s * 90, 1774], [t > 0 ? 540 : 20, 1752]], 16); }
  return { marks, labels, head, L, order, runs, you, out, D, shop: L.shop, cloud: L.cloud, running: day.threads?.running || 0, finished: day.threads?.finished?.[0] };
}
