// Draws one moment as a map and hands back seek(t): 0 start, penned by `end` (at most 8), 11.9 lift, 13.05 lifted, 15 black.
// Order of the hand: corridor, places from the top down (outline, then words), bed, lamps, notes, footprints, You. The lift is the same list backwards.
import { INK, DIM, clamp, seg, ease, rnd, hash, el, line, quad, cubic, arc, join, way, timeline, layer, pool } from './pen.js';
import { strokes } from './icons.js';
import { layout, clockwork, finish, wide, wrap, FONT, HALF, TOP, FOOT, BED } from './plan.js';
import { say } from './moment.js';

const SHOE = '<path d="M0,-15C6,-15 9,-7 7,0C6,5 -5,5 -6,0C-8,-7 -5,-15 0,-15ZM-5,8h10v4a5,5 0 0 1 -10,0Z" fill="' + INK + '"/>', LIFT = 11.9, LIFTED = 13.05, CAP = 8, PI = Math.PI, OPEN = .4, RUN = 1.5;
const step = ([x, y, a], side, sc, w) => `translate(${(x - Math.sin(a) * side * w).toFixed(1)}px,${(y + Math.cos(a) * side * w).toFixed(1)}px) rotate(${(a * 57.3 + 90).toFixed(0)}deg) scale(${side * sc},${sc})`;
const CLOUD = [[-20, -2, -16, -19], [5, -15, 22, -10], [9, -21, 34, -12], [21, -14, 37, 7], [23, 0, 21, 18], [-3, 16, -22, 16]];
const cloudAt = (x, y) => { let p = [x + 18, y + 48]; const P = [p]; for (const [a, b, c, d] of CLOUD) { const q = [p[0] + c, p[1] + d]; P.push(...quad(p, [p[0] + a, p[1] + b], q).slice(1)); p = q; } P.push([x + 18, y + 48]); return P; };

/** The whole map at once. */
export function draw(root, M) { const job = drawing(document.createElement('div'), M); let r; do r = job.next(); while (!r.done); root.replaceChildren(r.value.root); return r.value; }
/** The same in small steps, so that it can be made ready behind the dark glass without holding anything up. */
export function* drawing(root, M) {
  root.style.cssText = 'position:absolute;inset:0'; if (M.dark) root.style.opacity = M.phase === 'night' ? .4 : .6; // as the default dims itself
  const T = timeline(), more = timeline(), end = timeline(), clockG = layer(root, 40, 70, 480, 170), top = layer(root, 50, 240, 510, 300);

  // ---- the words at the top
  const face = el('text', { x: 52, y: 215, style: 'font:176px Alm' }, clockG);
  const two = (txt) => { let s = 62; while (s > 46 && wide(FONT.i(s), txt) > 490) s--; return wide(FONT.i(s), txt) <= 490 ? [[60, 446, 'i', s, txt]] : wrap(txt, 490, 44).map((l, i) => [60, 424 + i * 46, 'i', 44, l]); };
  const sub = (h) => { if (!h.h2) return []; const y = two(h.h1).length > 1 ? 518 : 504, full = h.place && /^(leave|in|starting)/.test(h.h2) && h.at - h.now <= 36e5 ? `${h.h2}, ${h.place}` : h.h2, txt = wide(FONT.i(34), full) <= 490 ? full : h.h2; let s = 40; while (s > 26 && wide(FONT.i(s), txt) > 490) s--; return [[62, y, 'i d', s, wrap(txt, 490, s, 1)[0]]]; };
  const withAt = (m) => ({ ...m, at: m.events.find((e) => e.title === m.h1 && !e.past)?.at ?? Infinity });
  const h1rows = (m) => m.h1 ? two(m.h1) : m.allDay.length ? [[62, 416, 'i d', 34, wrap(m.allDay.join(', '), 480, 34, 1)[0]]] : [];
  // Keep sleep in the header so a crowded corridor can't displace it.
  const weatherY = M.sleepLine ? 311 : 324, ruleY = M.sleepLine ? 373 : 356;
  T.write(top, [[60, 274, 'sc', 30, M.date]], { when: .1 });
  // Leave the full line for long forecasts and any notes displaced from the corridor.
  const orb = M.weather && wide(FONT.i(34), M.weather) <= 454
    ? T.icon(top, strokes('orb', 55, weatherY - 31, .8), 2.2, { when: [.25, .35] }) : null;
  const wx = T.write(top, M.weather ? [[orb ? 96 : 60, weatherY, 'i d', 34, wrap(M.weather, 490, 34, 1)[0]]] : [], { when: .35 });
  if (M.sleepLine) {
    T.icon(top, strokes('moon', 55, 318, .82), 2.2, { when: [.4, .35] });
    const title = 'Dream Ledger', x = 96 + wide(FONT.sc(24), title, 2) + 18;
    let size = 30;
    while (size > 22 && x + wide(FONT.i(size), M.sleepLine) > 545) size--;
    T.write(top, [[96, 349, 'sc', 24, title], [x, 349, 'i', size, M.sleepLine]], { when: .5 });
  }
  const rule = T.trace(top, join(cubic([60, ruleY], [160, ruleY - 14], [240, ruleY + 14], [330, ruleY]), cubic([330, ruleY], [420, ruleY - 14], [470, ruleY - 10], [505, ruleY + 4])), { stroke: INK, 'stroke-width': 2.2 }, { when: [.5, .6] });
  const h1 = T.write(top, h1rows(M), { when: .8 }), h2 = T.write(top, sub(withAt(M)), { when: 1.15 });
  const dot = el('circle', { cx: 512, cy: 264, r: 3.5, fill: DIM }, top); // something above is not fresh
  let voice = '', music = null;
  const song = (m) => voice ? wrap(voice, 940, 32, 3).map((l, i, a) => [60, 1850 - (a.length - 1 - i) * 38, 'i', 32, l]) : m.music ? [[96, 1850, 'i d', 30, wrap(m.music, 460, 30, 1)[0]]] : [];

  // ---- the plan of the day
  yield; const P = yield* layout(M.dark ? [] : M.events, M.day, M.dawn), at = clockwork(P, M.bedAt), { L, R, mid } = P, seed = (s) => hash(M.day + s) % 997, bx = M.dark ? 190 : P.bedX; let n = 0; const S = () => ({ seed: seed('pen') + n++ });
  const boxes = []; const block = (x0, y0, x1, y1) => boxes.push([x0, y0, x1, y1]);
  const shopOpen = !M.dark && M.threads.running + M.threads.waiting > 0, gone = (o) => o.evs.length && o.evs.every((e) => e.past);
  for (const o of P.places) if (gone(o) && o.kind !== 'trail') finish(o);
  for (const o of [...P.places, ...(shopOpen ? [P.shop] : [])]) block(o.x0 - 8, o.y - 8, o.x1 + 8, o.y + o.h + 8);
  block(bx - 112, FOOT - 14, bx + 112, BED + 112);
  // what is said beside the bed, on its roomier side, and under it the plaque with one candle for each lamp
  const free = 552 - bx - 116 >= bx - 140 ? 1 : -1, bedSays = M.dark ? [] : M.bed.lines.length ? M.bed.lines : M.bed.later ?? [], bedRows = bedSays.flatMap((r, i) => wrap(r, Math.max(436 - bx, bx - 140), i ? 22 : 28, 2).map((l) => [i ? 22 : 28, l])), bedTop = BED + 8 - (bedRows.length - 1) * 12;
  const lamps = M.lamps ?? [], plaque = lamps.length ? { w: clamp(40 + lamps.length * 34, 150, 184), h: 90, y: Math.max(1706, bedTop + (bedRows.length - 1) * 27 + 14) } : null; if (plaque) { plaque.x = free > 0 ? bx + 102 : bx - 102 - plaque.w; block(plaque.x - 5, plaque.y - 5, plaque.x + plaque.w + 5, plaque.y + plaque.h + 5); }
  const spell = (lit) => [[plaque.x + plaque.w / 2, plaque.y + 26, lit ? 'sc' : 'sc d', 20, lit ? 'Lumos' : 'Nox', 'middle', 3]];
  const beside = (s, y0, y1) => { let e = s > 0 ? -1e9 : 1e9; for (let y = y0; y <= y1; y += 8) e = s > 0 ? Math.max(e, R(Math.min(y, FOOT))) : Math.min(e, L(Math.min(y, FOOT))); return e; };
  const clear = (x0, y0, x1, y1) => x0 >= 24 && x1 <= 556 && !boxes.some((b) => b[0] < x1 && b[2] > x0 && b[1] < y1 && b[3] > y0);
  // the nearest bare paper to a height on the page
  const spot = (w, h, y, reach = 420, from = youY - 90) => { let best = null; for (let k = 0; k <= reach; k += 6) for (const v of k ? [y - k, y + k] : [y]) { if (v < Math.max(TOP + 14, from) || v + h > 1784) continue; for (const s of [1, -1]) { const e = beside(s, v, v + h); for (const gap of [24, 60, 110, 170]) { const x = s > 0 ? e + gap : e - gap - w; if (!clear(x, v, x + w, v + h)) continue; const c = k + (gap - 24) * .3 + (s === (hash(M.day + 'note') % 2 ? 1 : -1) ? 0 : 8); if (!best || c < best.c) best = { x, y: v, w, h, s, c }; break; } } if (best && best.c < k) return best; } return best; };

  // you: at the door while something is on, otherwise as far down as the day has come
  let banAt = null; const doors = P.places.filter((o) => !gone(o)).map((o) => o.doorY);
  const youAt = (now) => { const y = clamp(at(now), 636, 1512); const hit = P.places.find((o) => o.evs.some((e) => e.on)); return hit ? hit.doorY : y; };
  const bannerFor = (y) => { for (const k of [0, 10, -10, 22, -22, 36, -36]) for (const s of [-1, 1]) { const v = y - 16 + k, x = s < 0 ? beside(-1, v, v + 32) - 112 : beside(1, v, v + 32) + 8; if (clear(x - 2, v - 2, x + 106, v + 34)) return [x, v]; } return [mid(y) - 52, y - 90]; };
  const youY = youAt(M.now); if (!M.dark) { banAt = bannerFor(youY); block(banAt[0] - 4, banAt[1] - 6, banAt[0] + 108, banAt[1] + 38); }

  // corridor: each wall in runs between doors and bends
  const holes = { 1: [], '-1': [] }; if (!M.dark) {
    for (const o of [...P.places, ...(shopOpen ? [P.shop] : [])]) { const g = o.kind === 'arena' ? (o.small ? 15 : 24) : o.small ? 17 : 27; holes[o.s].push([o.doorY - g, o.doorY + g]); }
    // Both walls come down together at one speed. A wall is one stroke; at a doorway the pen is simply up.
    const G = layer(root, 120, TOP - 10, 320, FOOT - TOP + 20), when = (a, b) => [OPEN + (a - TOP) / (FOOT - TOP) * RUN, (b - a) / (FOOT - TOP) * RUN];
    for (const s of [-1, 1]) { const f = s < 0 ? L : R, bends = P.bends.flatMap((b) => { const y0 = b.y + ((b.to > b.from) === (s < 0) ? 30 : 0); return [y0, y0 + 80]; }), gaps = holes[s].sort((a, b) => a[0] - b[0]); let a = TOP; const seed = S().seed;
      for (const [b, next] of [...gaps, [FOOT, 0]]) { if (b - a > 2) T.pen(G, line(...[a, ...bends.filter((y) => y > a && y < b), b].flatMap((y) => [f(y), y])), 6.4, { seed: seed + a / 40, when: when(a, b), ends: a === TOP ? 'ts' : 'ss' }); a = Math.max(a, next); } } }
  T.at = M.dark ? OPEN : OPEN + RUN; yield;

  const sheetFor = (o) => layer(root, Math.floor(o.x0 - 12), Math.floor(o.y - 12), Math.ceil(o.x1 - o.x0 + 24), Math.ceil(o.h + 24));
  // Each place: out from the corridor along the top, round, and back to the corridor; then what is inside; then its words.
  const room = (o) => { const G = sheetFor(o), small = o.small, W = small ? 3.6 : 6.4, inn = o.s > 0 ? o.x0 : o.x1, out = o.s > 0 ? o.x1 : o.x0, a = o.y, b = o.y + o.h, s = o.s, pen = (d, w = W) => T.pen(G, d, w, { dim: small, ...S() });
    if (o.kind === 'gate') { const q = out - s * (small ? 12 : 24); pen(line(inn, a, q, a)); pen(line(q, a, out, (a + b) / 2)); pen(line(out, (a + b) / 2, q, b)); pen(line(q, b, inn, b)); }
    else if (o.kind === 'tavern') { const r = small ? 14 : 34; pen(join([[inn, a]], quad([out - s * r, a], [out, a], [out, a + r]), quad([out, b - r], [out, b], [out - s * r, b]), [[inn, b]])); }
    else { pen(line(inn, a, out, a)); pen(line(out, a, out, b)); pen(line(out, b, inn, b)); }
    if (o.kind === 'market') { const k = small ? 4 : 7, w = (out - inn) / k; pen(join(...Array.from({ length: k }, (_, i) => quad([inn + i * w, a], [inn + (i + .5) * w, a + (small ? 9 : 15)], [inn + (i + 1) * w, a]))), 2.6); }
    if (small) { T.write(G, o.says.map(([y, ...r]) => [o.x0 + o.sayX, y, ...r])); return; }
    const K = o.T, x = o.x0 + K.pad + (o.kind === 'gate' && s < 0 ? 24 : 0); let y = a + (o.label ? (K.t > 30 ? 46 : 36) : 0); const rows = o.label ? [[x, y, 'sc d', 17, o.label, null, 3]] : []; y = a + o.top;
    o.evs.forEach((e, i) => { if (i) { pen(line(o.x0 + (s < 0 ? 0 : 30), y, o.x1 - (s < 0 ? 30 : 0), y), 3); y -= K.t > 30 ? 8 : K.t > 27 ? 6 : 8; } const d = e.past ? ' d' : ''; y += K.t > 30 ? 54 : K.t > 27 ? 44 : 36; rows.push([x, y, 'n' + d, K.t, e.time]); o.rows[i].forEach((l, j) => { y += j ? K.i + 3 : K.i + 4; rows.push([x, y, 'i' + d, K.i, l]); }); y += K.t > 30 ? 34 : K.t > 27 ? 24 : 19; });
    if (o.kind === 'tavern') { const mx = o.x1 - (s > 0 ? 44 : 40), my = a + o.top + (K.t > 30 ? 34 : 24); pen(line(mx - 9, my, mx - 7, my + 20, mx + 7, my + 20, mx + 9, my, mx - 9, my), 2.4); pen(join(quad([mx + 9, my + 4], [mx + 18, my + 5], [mx + 16, my + 11], 5), quad([mx + 16, my + 11], [mx + 15, my + 16], [mx + 8, my + 16], 5)), 2.2); }
    T.write(G, rows); };
  const court = (o) => { const G = sheetFor(o), small = o.small, s = o.s, d = o.doorY, g = small ? 15 : 24, inn = s > 0 ? o.x0 : o.x1, q = inn + s * (small ? 10 : 17), e = Math.asin(g / o.ry), cx = q + s * o.rx * Math.cos(e), round = arc(cx, d, o.rx, o.ry, -PI + e, PI - e).map(([x, y]) => [s > 0 ? x : 2 * cx - x, y]);
    T.pen(G, join([[inn, d - g]], round, [[inn, d + g]]), small ? 3.6 : 6.4, { dim: small, ...S() });
    const badge = (y, k) => T.icon(G, strokes(o.evs[0].draw, cx - 24 * k, y - 24 * k, k), 2, { dim: small, ...S() });
    if (small) { if (o.iconY) badge(o.iconY, .72); T.write(G, o.says.map(([y, ...r]) => [cx, y, ...r, 'middle'])); return; } const K = o.T, k = o.rows[0].length, drawn = o.evs[0].draw && o.ry >= 56; let y = d - 3 - (k - 1) * 15 + (drawn ? 9 : 0); if (drawn) badge(y - K.t * .72 - (K.t > 30 ? 17 : 13), K.t > 30 ? .95 : .75); const rows = [[cx, y, 'n', K.t, o.evs[0].time, 'middle']]; o.rows[0].forEach((l, j) => rows.push([cx, y += j ? K.i + 3 : K.i + 6, 'i', K.i, l, 'middle'])); T.write(G, rows); };
  // A run leaves by its door and comes back to it: dots, with the prints following the pen.
  const trail = (o) => { const G = sheetFor(o), e = o.evs[0], inn = o.s > 0 ? o.x0 : o.x1, W = o.w - 8, X = (u) => inn + o.s * u * W, c0 = o.doorY, t = o.y + 6, u = o.y + o.h - 6, P1 = join(cubic([X(.02), c0 - 13], [X(.3), t - 8], [X(.96), t - 12], [X(.99), c0]), cubic([X(.99), c0], [X(1.01), u + 10], [X(.4), u + 10], [X(.02), c0 + 13]));
    const dots = T.trace(G, P1, { stroke: e.past ? DIM : INK, 'stroke-width': 1.8 }, { dots: 10 }), w = way(P1), g = el('g', { fill: e.past ? DIM : INK, opacity: .62 }, G), feet = []; for (let d = 12; d < w.L - 8; d += 27) { const [x, y, a] = w.at(d), side = feet.length % 2 ? 1 : -1, f = el('g', { transform: `translate(${(x - Math.sin(a) * side * 5).toFixed(1)},${(y + Math.cos(a) * side * 5).toFixed(1)}) rotate(${(a * 57.3 + 90).toFixed(1)}) scale(${side * .5},.5)`, display: 'none' }, g); f.innerHTML = SHOE.replace(INK, 'inherit'); feet.push(f); }
    let was = 0; T.act(dots.t0 + .06, dots.dur - .06, (k) => { const n = Math.round(k * feet.length); while (was < n) feet[was++].removeAttribute('display'); while (was > n) feet[--was].setAttribute('display', 'none'); });
    const K = o.T, c = X(.52), rows = []; let y = c0; if (e.past) rows.push([c, y + 8, 'i d', 26, wrap(e.title.toLowerCase() === 'run' ? 'ran' : e.title, Math.min(170, W - 44), 26, 1)[0], 'middle']); else { y -= (o.rows[0].length - 1) * 14; rows.push([c, y - 3, 'n', K.t - 2, e.time, 'middle']); o.rows[0].forEach((l, j) => rows.push([c, y += j ? K.i + 2 : 26, 'i', K.i - 2, l, 'middle'])); } T.write(G, rows); };
  const walkers = [], still = []; let shopAt = 0; const shop = (o) => { const G = sheetFor(o), inn = o.s > 0 ? o.x0 : o.x1, out = o.s > 0 ? o.x1 : o.x0, a = o.y, b = o.y + o.h, c = (o.x0 + o.x1) / 2; T.pen(G, line(inn, a, out, a), 6.4, S()); T.pen(G, line(out, a, out, b), 6.4, S()); T.pen(G, line(out, b, inn, b), 6.4, S());
    o.c = c; const y = a + 88, m = [[56, 18, 0], [36, 12, 70], [66, 25, 130]]; for (let i = 0; i < Math.min(3, M.threads.running); i++) walkers.push({ way: way(arc(c, y, m[i][0], m[i][1], i % 2 ? 0 : PI, i % 2 ? -2 * PI : -PI)), sd: [.5, .7, .6][i], stride: [38, 34, 40][i], keep: i ? 2 : 3, ph: m[i][2] });
    if (M.threads.waiting) { const w = way(line(inn + o.s * 24, o.doorY - 6, inn - o.s * 20, o.doorY - 6)).at(26); still.push(step(w, 1, .62, 7), step(w, -1, .62, 7)); }
    T.write(G, [[c, a + 46, 'sc', 16, M.presets.workshop, 'middle', 2.5]]); o.line = T.write(G, crew(M)); shopAt = o.line.it; };
  const crew = (m) => { const o = P.shop, w = [m.threads.running && `${say(m.threads.running)} casting`, m.threads.waiting && `${say(m.threads.waiting)} ${m.threads.waiting === 1 ? 'needs' : 'need'} you`].filter(Boolean); return w.map((x, i) => [o.c, o.y + (w.length > 1 ? 128 : 138) + i * 22, i || !m.threads.running ? 'i' : 'i d', 21, x, 'middle']); };

  // notes beside the corridor, at the hour they concern
  const rains = []; const rules = M.notes.filter((q) => q.kind === 'rule'), notes = M.notes.filter((q) => q.kind !== 'rule').map((q) => ({ ...q, y: q.kind === 'word' ? 600 : at(q.at) })), lost = [], later = [];
  if (rules.length) notes.push({ kind: 'rule', list: rules, y: at(rules[0].at), subNow: true });
  const note = (q) => { const icon = q.kind === 'cloud' ? 118 : q.kind === 'sun' || q.kind === 'dusk' ? 34 : 0; let place = null, rows = [], drew = [];
    if (q.kind === 'cloud') { const w = Math.max(122, wide(FONT.i(26), q.text) + 4); for (const [h, far] of [[150, 130], [124, 130], [104, 160]]) if ((place = spot(w, h, q.y - 40, far))) break; if (!place) { lost.push(q.text); return null; } q.p = place; block(place.x - 8, place.y - 16, place.x + w + 8, place.y + place.h + 12); return q; }
    for (const w of [310, 230, 200, 160, 130]) { rows = []; drew = []; let y = -10, poor = false; for (const r of q.list ?? [q]) { const small = q.list && r.draw, tx = r.time ? 66 : small ? 30 : 0, lines = wrap(r.text, w - tx, 26, 3), subs = r.sub && q.subNow ? wrap(r.sub, w - tx, 21, 3) : []; y += 32; const first = y; if (r.time) rows.push([0, y, 'n d', 24, r.time]); lines.forEach((l, i) => { rows.push([tx, y, 'i d', 26, l]); if (i < lines.length - 1) y += 28; }); subs.forEach((l) => rows.push([tx, y += 24, 'i d', 21, l])); if (small && (!r.time || lines.length + subs.length > 1)) drew.push(r.time ? [r.draw, 12, first + 9] : [r.draw, -8, first - 20]); poor ||= [...lines, ...subs].some((l) => l.endsWith('…')); } if (poor) continue;
      const W = Math.max(icon ? 40 : 0, ...rows.map((r) => r[0] + wide(FONT[r[2][0]](r[3]), r[4]))), H = icon + y + 8; if ((place = spot(W, H, q.y - (icon ? icon : 14), q.list?.length > 1 ? 420 : 200, q.kind === 'word' || q.list?.length > 1 ? 0 : undefined))) { place.icon = icon; break; } }
    if (!place) { if (q.list) later.push(...q.list.map((r) => [r.time, r.text].filter(Boolean).join(' '))); else if (q.kind !== 'word') lost.push(q.text); return null; } q.p = place; q.rows = rows; q.drew = drew; block(place.x - 8, place.y - 10, place.x + place.w + 8, place.y + place.h + 12); return q; };
  const put = (q) => { const { x, y, w, h, icon } = q.p, G = layer(root, Math.floor(x - 6), Math.floor(y - 6), Math.ceil(w + 12), Math.ceil(h + 12)); if (q.kind === 'cloud') { const cx = x + (w - 118) / 2; const it = T.pen(G, cloudAt(cx, y), 2.6, S()); rains.push({ x: cx + 18, y: y + 58, w: 84, g: y + h - 48, snow: q.snow, it }); if (q.text) T.write(G, [[x + w / 2, y + h - 4, 'i d', 26, q.text, 'middle']]); return; }
    if (icon) { const c = q.p.s > 0 ? x + 16 : x + w - 16, v = y + 17; if (q.kind === 'sun') { T.pen(G, arc(c, v, 7, 7, 0, 2 * PI), 2.6, S()); for (let i = 0; i < 8; i++) { const a = i * PI / 4 + .2; T.pen(G, line(c + Math.cos(a) * 11, v + Math.sin(a) * 11, c + Math.cos(a) * 16, v + Math.sin(a) * 16), 2.2, S()); } } else T.icon(G, strokes(q.draw, c - 21, y + 31 - (q.draw === 'sunset' ? 42 : 36) * .88, .88), 2.2, S()); }
    for (const [name, dx, dy] of q.drew) T.icon(G, strokes(name, x + dx, y + icon + dy, .58), 1.9, { dim: 1, ...S() });
    T.write(G, q.rows.map((r) => q.p.s > 0 || q.list ? [x + r[0], y + icon + r[1], ...r.slice(2)] : [x + w, y + icon + r[1], ...r.slice(2), 'end'])); };
  const bedText = (to, G) => { let y = bedTop; if (M.bed.bell) { const w = wide(FONT.i(28), bedRows[0][1]); to.icon(G, strokes('bell', free > 0 ? bx + 114 : bx - 118 - w - 34, y - 23, .6), 1.9, { dim: 1, ...S() }); } to.write(G, bedRows.map(([z, l], i) => { const r = [bx + free * 118 + (M.bed.bell && !i && free > 0 ? 30 : 0), y, 'i d', z, l, free > 0 ? null : 'end']; y += 27; return r; })); };
  if (!M.dark && (M.bed.lines.length || M.bed.later)) block(bx + (552 - bx >= bx - 24 ? 116 : -bx + 20), BED - 40, 552 - bx >= bx - 24 ? 556 : bx - 116, BED + 50);
  if (!M.dark) { notes.filter((q) => q.kind !== 'rule').forEach(note); notes.filter((q) => q.kind === 'rule').forEach(note);
    yield; const things = [...P.places.map((o) => [o.doorY, () => (o.kind === 'trail' ? trail : o.kind === 'arena' ? court : room)(o)]), ...(shopOpen ? [[P.shop.doorY, () => shop(P.shop)]] : [])].sort((a, b) => a[0] - b[0]); for (const [, f] of things) { f(); yield; }
    if (lost.length) { if (orb) orb.node.style.display = 'none'; const t = [M.weather, ...lost].filter(Boolean).join(', '); wx.put([[60, weatherY, 'i d', wide(FONT.i(34), t) > 490 ? 27 : 34, wrap(t, 490, wide(FONT.i(34), t) > 490 ? 27 : 34, 1)[0]]]); }
  }
  // the bed chamber: down the stairs, round, the inner ring, the crescent, the words
  const by = BED, mx = bx - 7, B = layer(root, bx - 112, 1430, 224, 336); if (!M.dark) for (let y = 1446; y < 1548; y += 12) T.pen(B, line(L(y) + 7, y, R(y) - 7, y), 2.6, { ...S(), when: [T.at, .05] }), T.at += .05;
  const e0 = Math.atan2(FOOT - by, HALF); T.pen(B, M.dark ? arc(bx, by, 100, 100, -PI / 2, 1.5 * PI) : arc(bx, by, 100, 100, e0, PI - e0), 6.4, { ...S(), over: 0, ends: 'ss' });
  T.pen(B, arc(bx, by, 62, 62, -PI / 2, 1.5 * PI), 2.6, S()); { const a = [mx, by - 50], b = [mx + 12, by - 26], bow = (r, big) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2, h = Math.sqrt(Math.max(0, r * r - d * d)), ux = (b[0] - a[0]) / d / 2, uy = (b[1] - a[1]) / d / 2, s = big ? -1 : 1, cx = (a[0] + b[0]) / 2 - uy * h * -s, cy = (a[1] + b[1]) / 2 + ux * h * -s; return [cx, cy]; };
    const [c1x, c1y] = bow(15, 1), [c2x, c2y] = bow(13.5, 0), A = (c, p) => Math.atan2(p[1] - c[1], p[0] - c[0]), a1 = A([c1x, c1y], a), b1 = A([c1x, c1y], b), a2 = A([c2x, c2y], b), b2 = A([c2x, c2y], a); T.pen(B, join(arc(c1x, c1y, 15, 15, a1, b1 > a1 ? b1 - 2 * PI : b1), arc(c2x, c2y, 13.5, 13.5, a2, b2 < a2 ? b2 + 2 * PI : b2)), 2.6, S()); }
  if (!M.dark) T.write(B, M.bed.time ? [[bx, by + 10, 'sc', 22, M.presets.bed, 'middle', 3], [bx, by + 40, 'n', 24, M.bed.time, 'middle']] : [[bx, by + 18, 'sc', 22, M.presets.bed, 'middle', 3]]);
  const aside = layer(root, 24, BED - 40, 532, 100), low = layer(root, 50, 1740, 960, 130); if (M.bed.lines.length) bedText(T, aside);
  // the plaque: its frame, the candles, then the word, and with the word the flames
  let word = null; const board = plaque && layer(root, plaque.x - 4, plaque.y - 4, plaque.w + 8, plaque.h + 8), wicks = []; if (plaque) { const { x, y, w, h } = plaque, r = 9, H = PI / 2, X = x + w, Y = y + h;
    T.pen(board, join([[x + r, y]], arc(X, y, r, r, PI, H), arc(X, Y, r, r, -H, -PI), arc(x, Y, r, r, 0, -H), arc(x, y, r, r, H, 0)), 2.6, { ...S(), dur: .42 });
    const gap = Math.min(34, (w - 26) / lamps.length), z = Math.min(1, gap / 32); /* smaller candles when there are more than four */ lamps.forEach((l, i) => { const cx = x + w / 2 + (i - (lamps.length - 1) / 2) * gap, g = el('g', {}, board); wicks.push({ id: l.id, x: cx, y: y + 82 - 28 * z, z, g }); T.icon(g, strokes('stub', cx - 24 * z, y + 82 - 47 * z, z), 2, { ...S(), dur: .1 }); });
    word = T.write(board, spell(lamps.some((l) => l.on)), { letters: 1 }); } yield;
  // the notes, then the song, then you walk in
  for (const q of notes.filter((q) => q.p).sort((a, b) => a.p.y - b.p.y)) { put(q); yield; }
  const quaver = M.music ? T.icon(low, strokes('wingedNote', 54, 1821, .8), 1.9, { dim: 1, ...S() }) : null; music = T.write(low, []); T.rest(); const walkIn = T.at, PACE = .17, nameAt = M.dark ? walkIn : walkIn + PACE * 6; T.act(walkIn, M.dark ? .3 : PACE * 7 + .3, () => {}); // time for the steps and the banner

  // ---- the second layer, for someone who stays
  if (M.bed.later && !M.dark) bedText(more, aside); const X2 = layer(root, 24, 560, 532, 1220), side = layer(root, 600, 1520, 440, 350);
  for (const q of notes) if (q.p && q.sub && !q.subNow) { const w = wide(FONT.i(22), q.sub), { x, y, w: W, h, s } = q.p, X = s > 0 ? x : x + W - w; if (clear2(X, y + h + 2, X + w, y + h + 26, q.p)) more.write(X2, [[X, y + h + 20, 'i d', 22, q.sub]]); }
  function clear2(x0, y0, x1, y1, own) { return x0 >= 24 && x1 <= 556 && !boxes.some((b) => !(b[0] <= own.x && b[2] >= own.x + own.w && b[1] <= own.y && b[3] >= own.y + own.h) && b[0] < x1 && b[2] > x0 && b[1] < y1 && b[3] > y0) && (x0 > beside(1, y0, y1) + 8 || x1 < beside(-1, y0, y1) - 8 || y0 > FOOT); }
  const LX = 640, LW = 390, LY = 1562, items = [...M.linger]; if (later.length) items.push({ rank: 4, foot: 1, text: later.join(', ') }); if (M.h1 && M.allDay.length) items.push({ rank: 5.5, text: M.allDay.join(', ') });
  const height = (q) => q.head ? 70 : 33; while (items.reduce((s, q) => s + height(q), 0) > 325) { const worst = items.reduce((a, b) => (b.rank > a.rank ? b : a)); const i = items.indexOf(worst); if (worst.head && items[i + 1] && !items[i + 1].head) items[i + 1].head = worst.head; items.splice(i, 1); }
  items.sort((a, b) => sect(a) - sect(b) || a.rank - b.rank); function sect(q) { return q.foot || q.rank === 5.5 ? 4 : q.rank === 1 ? 1 : q.rank === 1.5 || q.rank > 13 ? 0 : q.rank === 2 || q.rank < 10 && q.rank > 6 ? 2 : 3; }
  if (items.length) { let y = LY; more.pen(side, join(cubic([LX, y - 26], [LX + 90, y - 34], [LX + 180, y - 18], [LX + 250, y - 27]), cubic([LX + 250, y - 27], [LX + 320, y - 36], [LX + 350, y - 32], [LX + LW - 20, y - 24])), 2.6, S()); let first = 1, last = -1;
    for (const q of items) { const rows = []; if (q.head) { y += first ? 10 : 36; rows.push([LX, y, 'sc d', 17, q.head, null, 3]); if (q.draw) more.icon(side, strokes(q.draw, LX - 34, y - 18, .5), 1.8, { dim: 1, ...S() }); y += 34; } else y += first ? 20 : last !== sect(q) ? 40 : 33; first = 0; last = sect(q); const tw = q.time ? wide(FONT.n(26), q.time) + 12 : 0, tail = q.tail ? wide(FONT.i(22), q.tail) + 14 : 0, plain = last === 4; if (q.time) rows.push([LX, y, 'n', 26, q.time]); const l = wrap(q.text, LW - tw - tail, plain ? 24 : 28, 1)[0]; rows.push([LX + tw, y, plain ? 'i d' : 'i', plain ? 24 : 28, l]); if (q.tail) rows.push([LX + tw + wide(FONT.i(28), l) + 12, y, 'i d', 22, q.tail]); more.write(side, rows); } }

  // ---- things that move: reused nodes, no painting. Each is a sheet of its own, and the browser goes over every sheet on every frame, so they are out of the page until they show.
  const you = layer(root, 0, 0, 104, 33), scene = (kids) => { const d = document.createElement('div'); d.style.cssText = 'position:absolute;inset:0;opacity:0;display:none'; root.insertBefore(d, you); let op = 0; return { d, show(o) { o = Math.round(o * 20) / 20; if (o !== op) { if (!o !== !op) d.style.display = o ? '' : 'none'; d.style.opacity = op = o; } return o > 0; }, ...kids(d) }; };
  el('path', { d: 'M0,0h104l-9,16l9,16h-104l9,-16Z', fill: '#000', stroke: INK, 'stroke-width': 1.6 }, you); el('text', { class: 'sc', x: 52, y: 23, 'text-anchor': 'middle', style: 'font-size:20px;letter-spacing:1px' }, you).textContent = 'You'; you.style.left = you.style.top = 0; you.style.opacity = 0; you.style.willChange = 'transform,opacity';
  const feet = scene((d) => ({ nodes: pool(d, 7, 24, 36, SHOE) })), shopFeet = scene((d) => ({ sets: walkers.map((w) => pool(d, w.keep + 2, 24, 36, SHOE)), still: pool(d, still.length, 24, 36, SHOE) })); shopFeet.still.forEach((n, i) => { n.put(still[i]); n.show(1); });
  const LEN = 21, sky = rains.map((q) => ({ q, ...scene((d) => ({ drops: pool(d, 7, 12, 46, q.snow ? `<circle r="2" fill="${INK}"/>` : `<path d="M0,0L4.2,-${LEN}" stroke="${INK}" stroke-width="2.1" stroke-linecap="round"/>`), rings: q.snow ? [] : pool(d, 7, 28, 20, `<g fill="none" stroke="${INK}"><ellipse rx="11" ry="3" stroke-width="1.4"/><path d="M-9,-5l-1.5,-2M9,-5l1.5,-2" stroke-width="1.4" stroke-linecap="round"/></g>`) })) }));
  // Lamps: each flame is a node of its own; a change of lamp is worked out from the time it was seen, so nothing has to be remembered per frame.
  const FLAME = '<path d="M0,1C-7,-2 -5,-9 0,-19C1,-11 7,-6 0,1Z" fill-opacity=".75" stroke-width="1.7" stroke-linejoin="round"/>', SMOKE = `<path d="M0,0C-5,-5 4,-8 0,-14C-3,-19 2,-21 1,-25" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/>`;
  const fire = plaque ? scene((d) => ({ flames: pool(d, wicks.length, 20, 44, FLAME), smoke: pool(d, wicks.length, 16, 56, SMOKE) })) : null; wicks.forEach((w) => Object.assign(w, { to: 0, from: 0, at: -1e9, off: -1e9, ask: 1 }));
  const flame = (w, a) => w.from + (w.to - w.from) * ease(clamp((a - w.at) / .6));
  const light = (m, amb) => { if (!plaque) return; for (const w of wicks) { const l = m.lamps?.find((x) => x.id === w.id); w.ask = l ? 1 : .35; if (!l) continue; // no word of a lamp: it keeps its last look, fainter
      const i = wicks.indexOf(w), c = l.rgb ? `rgb(${l.rgb.map((v, k) => Math.round(v * .6 + [236, 220, 180][k] * .4)).join()})` : INK; if (l.on && c !== w.tint) { w.tint = c; const p = fire.flames[i].node.firstChild; p.setAttribute('fill', c); p.setAttribute('stroke', c); }
      if (l.on !== w.on) w.g.setAttribute('opacity', (w.on = l.on) ? 1 : .6); if (l.level === w.to) continue; w.from = amb == null ? l.level : flame(w, amb); w.to = l.level; w.at = amb ?? -1e9; w.off = !l.level && amb != null ? amb : -1e9; }
    word.put(spell(wicks.some((w) => w.to)), amb); };
  let path = null;
  const stand = (now) => { const y = M.dark ? BED : youAt(now); if (path && Math.abs(y - path.y) < 3) return; const P1 = []; for (let v = Math.max(TOP + 8, y - 180); v < y; v += 4) P1.push([mid(v), v]); P1.push([mid(y), y]); if (P1.length < 2) P1.unshift([mid(y), y - 1]); const w = way(P1), n = Math.min(7, Math.max(2, Math.floor(w.L / 30) + 1)); path = { y, n }; for (let i = 0; i < n; i++) feet.nodes[i].put(step(w.at(Math.min(w.L - .01, i * 30)), i % 2 ? 1 : -1, 1, 10)); for (let i = n; i < 7; i++) feet.nodes[i].show(0); if (!M.dark) { banAt = bannerSticky(y); you.style.transform = `translate(${banAt[0].toFixed(0)}px,${banAt[1].toFixed(0)}px)`; } };
  const bannerSticky = (y) => { const mine = boxes.findIndex((b) => b[0] === banAt[0] - 4 && b[1] === banAt[1] - 6); if (mine >= 0) boxes.splice(mine, 1); const p = bannerFor(y); block(p[0] - 4, p[1] - 6, p[0] + 108, p[1] + 38); return p; };
  if (M.dark) you.style.transform = `translate(${bx + 116}px,${BED - 16}px)`; stand(M.now);
  const raw = T.end, f = T.cap(CAP), END = T.end, farewell = layer(root, 280, 910, 520, 100); end.write(farewell, [[540, 980, 'i', 66, 'Mischief managed.', 'middle']], { when: LIFTED - .1, letters: 1 }); farewell.style.visibility = side.style.visibility = X2.style.visibility = 'hidden';

  // Live words: the clock, the headline, the song and the thread count follow along; the plan itself waits for the next arrival.
  function tick(m, amb) { if (face.textContent !== m.clock) face.textContent = m.clock; h1.put(h1rows(m), amb); h2.put(sub(withAt(m)), amb); music.put(song(m), amb); if (quaver) quaver.node.style.display = voice || !m.music ? 'none' : ''; if (shopOpen && m.threads.running + m.threads.waiting) P.shop.line?.put(crew(m), amb); light(m, amb); rule.node.style.display = m.h1 || m.allDay.length || m.weather || m.sleepLine ? '' : 'none'; dot.style.display = m.stale ? '' : 'none'; if (!M.dark) stand(m.now); live = m; }
  let hush = false, live = M, reached = Infinity, read = Infinity, shownAt = -1, shut = {}; tick(M);
  const only = (n, k, v) => { if (shut[k] !== v) n.style[k[0] === 'v' ? 'visibility' : 'opacity'] = shut[k] = v; };
  // Moving things follow the clock ten times a second; that is enough for feet and rain.
  function stir(amb) { const a = Math.floor(amb * 10) / 10; if (a === shownAt) return; shownAt = a;
    if (fire?.on) wicks.forEach((w, i) => { const v = flame(w, a), f = fire.flames[i], s = fire.smoke[i], u = (a - w.off) / 1.9; f.show(Math.min(1, v * 12) * (.8 + .2 * v) * w.ask); s.show(u > 0 && u < 1 ? Math.min(1, u * 5) * (1 - u) * .9 : 0);
      if (v > 0) { const n = Math.sin(a * 5.3 + i * 2.1) + Math.sin(a * 8.7 + i * 4.4) * .7, h = (.5 + .6 * v) * w.z; f.put(`translate(${w.x.toFixed(1)}px,${w.y}px) rotate(${(n * 2.2).toFixed(1)}deg) scale(${((.68 + .37 * v - n * .02) * w.z).toFixed(2)},${(h * (1 + n * .045)).toFixed(2)})`); }
      if (u > 0 && u < 1) s.put(`translate(${(w.x + Math.sin(a * 3) * 1.2).toFixed(1)}px,${(w.y - 2 - u * 7).toFixed(1)}px) scale(${(.6 + u * .4).toFixed(2)},${(.4 + u * .25).toFixed(2)})`); });
    if (shopFeet.on) walkers.forEach((w, j) => { const last = Math.floor(a / w.sd), set = shopFeet.sets[j], n = set.length; for (let i = Math.max(0, last - n + 1); i <= last; i++) { const age = a - i * w.sd, o = clamp(age / .1) * (1 - clamp((age - w.sd * (w.keep - 2)) / (w.sd * 2))), f = set[i % n]; if (o > 0) f.put(step(w.way.at(w.ph + i * w.stride), i % 2 ? 1 : -1, .5, 5)); f.show(o); } for (let i = last + 1; i < n; i++) set[i].show(0); });
    for (const { q, on, drops, rings } of sky) if (on) for (let i = 0; i < 7; i++) { const per = q.snow ? 3.2 + rnd(i) * 1.6 : 1.35 + rnd(i) * .9, ph = a + rnd(i + 20) * per, u = ph % per, c = Math.floor(ph / per), x = q.x + rnd(i * 7.3 + c * 1.7) * q.w, gy = q.g - 6 + rnd(i + c * 3.1) * 20, F = q.snow ? 2.6 : .5, v = u / F;
      if (q.snow) { if (v < 1) drops[i].put(`translate(${(x + Math.sin(u * 2.4 + i) * 5).toFixed(1)}px,${(q.y + (gy - q.y) * v).toFixed(1)}px)`); drops[i].show(v < 1 ? Math.min(1, v * 5, (1 - v) * 5) * .8 : 0); continue; }
      if (v < 1) { const y = q.y + (gy - q.y) * v * v; drops[i].put(`translate(${(x + .2 * (gy - y)).toFixed(1)}px,${y.toFixed(1)}px) scale(${((4 + 17 * v) / LEN).toFixed(2)})`); } drops[i].show(v < 1 ? Math.min(1, v * 4) : 0);
      const r = (u - F) / .4; if (r >= 0 && r < 1) rings[i].put(`translate(${x.toFixed(1)}px,${gy.toFixed(1)}px) scale(${(.25 + .75 * r).toFixed(2)})`); rings[i].show(r >= 0 && r < 1 ? (1 - r) * .85 : 0); } }
  function seek(t, { linger = -1, amb = t } = {}) {
    // Lifting runs the pen's own time backwards, from wherever it had got to.
    const up = t >= LIFT, p = up ? Math.min(END, reached) * (1 - seg(t, LIFT, LIFTED)) : t; if (!up) { reached = t; read = linger < 0 ? -1 : linger >= 90 ? 99 : Math.min(linger, t - END); }
    const l = up ? (linger < 0 || read < 0 ? -1 : Math.min(read, more.end) * (1 - seg(t, LIFT, LIFT + .3)) || -1) : read;
    T.ink(p, amb); more.ink(l, amb); end.ink(t, amb); only(farewell, 'v0', t > LIFTED - .1 ? 'visible' : 'hidden'); only(side, 'v1', l > 0 ? 'visible' : 'hidden'); only(X2, 'v2', l > 0 ? 'visible' : 'hidden');
    only(clockG, 'o0', up ? Math.round(seg(p, 0, 1.2) * 20) / 20 : 1); only(farewell, 'o1', Math.round((1 - seg(t, 14.3, 14.8)) * 20) / 20); only(top, 'v3', up && p <= 0 ? 'hidden' : 'visible');
    const w0 = walkIn * f, pace = PACE * f; if (feet.show(M.dark ? 0 : up ? seg(p, w0, END) : p > w0 ? 1 : 0)) for (let i = 0; i < path.n; i++) { const age = (up ? END : p) - w0 - i * pace; feet.nodes[i].show(clamp(age / .1) * (i >= path.n - 2 ? 1 : 1 - clamp((age - pace * 3) / (pace * 2)))); }
    only(you, 'o2', Math.round(seg(p, nameAt * f, nameAt * f + .3 * f) * 20) / 20);
    shopFeet.on = shopFeet.show(shopAt ? seg(p, shopAt.t0 + shopAt.dur, shopAt.t0 + shopAt.dur + .4) : 0); for (const x of sky) x.on = x.show(seg(p, x.q.it.t0 + x.q.it.dur, x.q.it.t0 + x.q.it.dur + .4));
    if (fire) { const t1 = word.it.t0 + word.it.dur; fire.on = fire.show(hush ? 0 : seg(p, t1 - .1, t1 + .3)); only(board, 'o3', hush ? 0 : 1); }
    if (shopFeet.on || fire?.on || sky.length) { if (stir.wake !== (stir.wake = `${shopFeet.on}${fire?.on}${sky.map((x) => x.on)}`)) shownAt = -1; stir(amb); } }
  // Back to a blank sheet, for the next arrival with the same day.
  function reset(m) { reached = read = Infinity; tick(m); T.ink(0); more.ink(-1); }
  return { root, seek, tick, reset, moment: M, boxes, plan: P, lost, end: END, raw, say: (txt, amb) => { if (txt === voice) return; voice = txt; music.put(song(live), amb); hush = !!txt && song(live).length > 1; quaver && (quaver.node.style.display = txt || !live.music ? 'none' : ''); }, lingerEnd: more.end, items: T.items };
}
