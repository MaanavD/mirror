// Draws one moment as a map and hands back seek(t). Timeline as on the wall: 0 start, about 5.5 fully penned, 11.9 lift, 15 black.
import { INK, DIM, NS, clamp, seg, ease, rnd, hash, el, sample, sheet } from './pen.js';
import { layout, clockwork, wide, wrap, FONT, HALF, TOP, FOOT, BED } from './plan.js';
import { say, cap } from './moment.js';

const SHOE = 'M0,-15C6,-15 9,-7 7,0C6,5 -5,5 -6,0C-8,-7 -5,-15 0,-15ZM-5,8h10v4a5,5 0 0 1 -10,0Z', PENNED = 4.9, LIFT = 11.9;
const ln = (a, b, c, d) => `M${a.toFixed(1)},${b.toFixed(1)}L${c.toFixed(1)},${d.toFixed(1)}`;
const oval = (cx, cy, rx, ry) => `M${cx - rx},${cy}a${rx},${ry} 0 1 0 ${rx * 2},0a${rx},${ry} 0 1 0 ${-rx * 2},0`;
const print = (P, d, side, sc, op, w) => { const L = P.L, a = P.p.getPointAtLength(d % L), b = P.p.getPointAtLength(Math.min(L, d % L + 1)), dx = b.x - a.x, dy = b.y - a.y; return `<path d="${SHOE}" opacity="${op.toFixed(2)}" transform="translate(${(a.x - dy * side * w).toFixed(1)},${(a.y + dx * side * w).toFixed(1)}) rotate(${(Math.atan2(dy, dx) * 57.3 + 90).toFixed(1)}) scale(${side * sc},${sc})"/>`; };
const way = (d, to) => { const p = el('path', { d, fill: 'none' }, to); return { p, L: p.getTotalLength() }; };
function walk(P, t, { t0 = 0, sd = .4, stride = 30, n = 0, sc = 1, w = 10, keep = 5, ph = 0 }) { let h = ''; const last = Math.floor((t - t0) / sd);
  for (let i = n ? 0 : Math.max(0, last - keep - 1); i <= last && (!n || i < n); i++) { const age = t - t0 - i * sd, stay = n && i >= n - 2, op = clamp(age / .1) * (stay ? 1 : 1 - clamp((age - sd * (keep - 2)) / (sd * 2))); if (op > 0) h += print(P, n ? i * stride : ph + i * stride, i % 2 ? 1 : -1, sc, op, w); } return h; }
const banner = (to, txt) => { const w = 104, g = el('g', {}, to); el('path', { d: `M0,0h${w}l-9,16l9,16h-${w}l9,-16Z`, fill: '#000', stroke: INK, 'stroke-width': 1.6 }, g); el('text', { class: 'sc', x: w / 2, y: 23, 'text-anchor': 'middle', style: 'font-size:20px;letter-spacing:1px' }, g).textContent = txt; return g; };
const cloudAt = (x, y) => `M${x + 18},${y + 48}q-20,-2 -16,-19q5,-15 22,-10q9,-21 34,-12q21,-14 37,7q23,0 21,18q-3,16 -22,16H${x + 18}`;

export function draw(svg, M) {
  svg.replaceChildren(); svg.style.opacity = M.phase === 'night' ? .4 : M.phase === 'bedtime' ? .6 : 1; // as the default dims itself
  const top = el('g', {}, svg), ground = el('g', { fill: INK }, svg), over = el('g', {}, svg), extra = el('g', { fill: INK }, svg), foot = el('g', {}, svg), mm = el('g', {}, svg);
  const head = sheet(top), map = sheet(ground), more = sheet(extra), low = sheet(foot), end = sheet(mm);

  // ---- the words at the top
  const face = el('text', { x: 52, y: 215, style: 'font:176px Alm' }, top);
  const two = (txt) => { let s = 62; while (s > 46 && wide(FONT.i(s), txt) > 490) s--; return wide(FONT.i(s), txt) <= 490 ? [[60, 446, 'i', s, txt]] : wrap(txt, 490, 44).map((l, i) => [60, 424 + i * 46, 'i', 44, l]); };
  const sub = (h) => { if (!h.h2) return []; const y = two(h.h1).length > 1 ? 518 : 504, full = h.place && /^(leave|in|starting)/.test(h.h2) && h.at - h.now <= 36e5 ? `${h.h2}, ${h.place}` : h.h2, txt = wide(FONT.i(34), full) <= 490 ? full : h.h2; let s = 40; while (s > 26 && wide(FONT.i(s), txt) > 490) s--; return [[62, y, 'i d', s, wrap(txt, 490, s, 1)[0]]]; };
  const withAt = (m) => ({ ...m, at: m.events.find((e) => e.title === m.h1 && !e.past)?.at ?? Infinity });
  const h1rows = (m) => m.h1 ? two(m.h1) : m.allDay.length ? [[62, 416, 'i d', 34, wrap(m.allDay.join(', '), 480, 34, 1)[0]]] : [];
  head.at(.2); const date = head.write([[60, 274, 'sc', 30, M.date]], { dur: .6 }); head.at(.5); const wx = head.write(M.weather ? [[60, 324, 'i d', 34, wrap(M.weather, 490, 34, 1)[0]]] : [], { dur: .8 });
  head.at(1); const h1 = head.write(h1rows(M), { dur: .9 }); head.at(1.7); const h2 = head.write(sub(withAt(M)), { dur: .8 });
  const rule = el('path', { d: 'M60,356C160,342 240,370 330,356S470,346 505,360', fill: 'none', stroke: INK, 'stroke-width': 2.2, 'stroke-linecap': 'round', pathLength: 1, 'stroke-dasharray': '1 1' }, top);
  const dot = el('circle', { cx: 512, cy: 264, r: 3.5, fill: DIM }, top); // something above is not fresh
  low.at(2.4); const music = low.write([], { dur: .9 }); let voice = '';
  const song = (m) => voice ? wrap(voice, 940, 32, 3).map((l, i, a) => [60, 1850 - (a.length - 1 - i) * 38, 'i', 32, l]) : m.music ? [[60, 1850, 'i d', 30, wrap(m.music, 480, 30, 1)[0]]] : [];

  // ---- the plan of the day
  const P = layout(M.dark ? [] : M.events, M.day, M.dawn), at = clockwork(P, M.bedAt), { L, R, mid } = P, seed = (s) => hash(M.day + s) % 997, bx = M.dark ? 190 : P.bedX; let n = 0; const S = () => ({ seed: seed('pen') + n++ });
  const boxes = []; const block = (x0, y0, x1, y1) => boxes.push([x0, y0, x1, y1]);
  const shopOpen = !M.dark && M.threads.running + M.threads.waiting > 0, gone = (o) => o.evs.length && o.evs.every((e) => e.past);
  for (const o of P.places) if (gone(o)) { if (o.kind === 'arena') { const k = .56; o.rx *= k; o.ry *= .5; o.small = 1; } else if (o.kind !== 'trail') { o.small = 1; const w = 96, h = 58; o.y = o.doorY - h / 2; o.h = h; if (o.s > 0) o.x1 = o.x0 + w; else o.x0 = o.x1 - w; } if (o.kind === 'arena') { o.h = o.ry * 2; o.y = o.doorY - o.ry; const w = 17 + o.rx * 1.9; if (o.s > 0) o.x1 = o.x0 + w; else o.x0 = o.x1 - w; } }
  for (const o of [...P.places, ...(shopOpen ? [P.shop] : [])]) block(o.x0 - 8, o.y - 8, o.x1 + 8, o.y + o.h + 8);
  block(bx - 112, FOOT - 14, bx + 112, BED + 112);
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
    for (const o of [...P.places, ...(shopOpen ? [P.shop] : [])]) { const d = o.doorY; if (o.kind === 'trail') holes[o.s].push([o.y + 14, o.y + 42], [o.y + o.h - 42, o.y + o.h - 14]); else if (o.kind === 'arena') { const g = o.small ? 15 : 24; holes[o.s].push([d - g, d + g]); } else { const g = o.small ? 17 : 27; holes[o.s].push([d - g, d + g]); } }
    const runs = []; for (const s of [-1, 1]) { const f = s < 0 ? L : R, stops = [TOP, FOOT]; for (const b of P.bends) { const y0 = b.y + ((b.to > b.from) === (s < 0) ? 30 : 0); stops.push(y0, y0 + 80); } for (const h of holes[s]) stops.push(...h); stops.sort((a, b) => a - b);
      for (let i = 1; i < stops.length; i++) { const a = stops[i - 1], b = stops[i]; if (b - a < 2 || holes[s].some((h) => a >= h[0] - .5 && b <= h[1] + .5)) continue; runs.push([a, ln(f(a), a, f(b), b)]); } }
    runs.sort((a, b) => a[0] - b[0]).forEach(([, d]) => map.pen(d, 6.4, S())); }

  const trails = [];
  const room = (o) => { const small = o.small, dim = small, W = small ? 3.6 : 6.4, inn = o.s > 0 ? o.x0 : o.x1, out = o.s > 0 ? o.x1 : o.x0, a = o.y, b = o.y + o.h, s = o.s, pen = (d, w = W) => map.pen(d, w, { dim, ...S() });
    if (o.kind === 'gate') { const tip = small ? 12 : 24, q = out - s * tip; pen(ln(inn, a, q, a)); pen(ln(q, a, out, (a + b) / 2)); pen(ln(out, (a + b) / 2, q, b)); pen(ln(q, b, inn, b)); }
    else if (o.kind === 'market') { const k = small ? 4 : 7, w = (out - inn) / k; let d = `M${inn},${a}`; for (let i = 0; i < k; i++) d += `q${(w / 2).toFixed(1)},${small ? 9 : 15} ${w.toFixed(1)},0`; pen(ln(inn, a, out, a)); pen(d, 2.6); pen(ln(out, a, out, b)); pen(ln(out, b, inn, b)); }
    else if (o.kind === 'tavern') { const r = small ? 14 : 34; pen(ln(inn, a, out - s * r, a)); pen(`M${out - s * r},${a}Q${out},${a} ${out},${a + r}L${out},${b - r}Q${out},${b} ${out - s * r},${b}`); pen(ln(out - s * r, b, inn, b)); }
    else { pen(ln(inn, a, out, a)); pen(ln(out, a, out, b)); pen(ln(out, b, inn, b)); }
    if (small) { map.write([[(o.x0 + o.x1 - (o.kind === 'gate' ? s * 12 : 0)) / 2, (a + b) / 2 + 9, 'n d', 24, o.evs[0].time, 'middle']], { dur: .3 }); return; }
    const T = o.T, x = o.x0 + T.pad + (o.kind === 'gate' && s < 0 ? 24 : 0); let y = a + (o.label ? (T.t > 30 ? 46 : 36) : 0); const rows = o.label ? [[x, y, 'sc d', 17, o.label, null, 3]] : []; y = a + o.top;
    o.evs.forEach((e, i) => { if (i) { pen(ln(o.x0 + (s < 0 ? 0 : 30), y, o.x1 - (s < 0 ? 30 : 0), y), 3); y -= T.t > 30 ? 8 : T.t > 27 ? 6 : 8; } const d = e.past ? ' d' : ''; y += T.t > 30 ? 54 : T.t > 27 ? 44 : 36; rows.push([x, y, 'n' + d, T.t, e.time]); o.rows[i].forEach((l, j) => { y += j ? T.i + 3 : T.i + 4; rows.push([x, y, 'i' + d, T.i, l]); }); y += T.t > 30 ? 34 : T.t > 27 ? 24 : 19; });
    if (o.kind === 'tavern') { const mx = o.x1 - (s > 0 ? 44 : 40), my = a + o.top + (T.t > 30 ? 34 : 24); map.pen(`M${mx - 9},${my}L${mx - 7},${my + 20}L${mx + 7},${my + 20}L${mx + 9},${my}Z`, 2.4, S()); map.pen(`M${mx + 9},${my + 4}q9,1 7,7q-1,5 -8,5`, 2.2, S()); }
    map.write(rows, { dur: .5 }); };
  const oval2 = (o) => { const small = o.small, s = o.s, d = o.doorY, g = small ? 15 : 24, inn = s > 0 ? o.x0 : o.x1, q = inn + s * (small ? 10 : 17), cx = q + s * o.rx * Math.sqrt(1 - (g / o.ry) ** 2), W = small ? 3.6 : 6.4, op = { dim: small };
    map.pen(ln(inn, d - g, q, d - g), W, { ...op, ...S() }); map.pen(ln(inn, d + g, q, d + g), W, { ...op, ...S() }); map.pen(`M${q},${d + g}A${o.rx},${o.ry} 0 1 ${s > 0 ? 0 : 1} ${q},${d - g}`, W, { ...op, ...S() });
    if (small) { map.write([[cx, d + 8, 'n d', 24, o.evs[0].time, 'middle']], { dur: .3 }); return; } const T = o.T, k = o.rows[0].length; let y = d - 3 - (k - 1) * 15; const rows = [[cx, y, 'n', T.t, o.evs[0].time, 'middle']]; o.rows[0].forEach((l, j) => rows.push([cx, y += j ? T.i + 3 : T.i + 6, 'i', T.i, l, 'middle'])); map.write(rows, { dur: .5 }); };
  const trail = (o) => { const e = o.evs[0], inn = o.s > 0 ? o.x0 : o.x1, W = o.w - 8, X = (u) => (inn + o.s * u * W).toFixed(1), a = o.y + 28, b = o.y + o.h - 28, t = o.y + 6, u = o.y + o.h - 6;
    const d = `M${X(.03)},${a}C${X(.35)},${t - 6} ${X(.96)},${t - 10} ${X(.99)},${(a + b) / 2}C${X(1.01)},${u + 8} ${X(.45)},${u + 8} ${X(.03)},${b}`; map.dots(d, 10, e.past ? {} : { stroke: INK });
    const g = el('g', { fill: e.past ? DIM : INK, opacity: .62 }, ground), w = way(d, el('g', {}, ground)), k = Math.floor((w.L - 14) / 27), html = Array.from({ length: k + 1 }, (_, i) => print(w, 8 + i * 27, i % 2 ? 1 : -1, .5, 1, 5)); trails.push(1); map.items.push({ t0: map.items[map.items.length - 1].t0 + .15, dur: 1.1, k: -1, set: (v) => { g.innerHTML = html.slice(0, Math.round(v * html.length)).join(''); } });
    const T = o.T, c = +X(.5), rows = [], one = o.rows[0].length === 1 && wide(FONT.i(T.i), o.rows[0][0]) + 70 < W - 90; let y = (a + b) / 2; if (e.past) { rows.push([c, y + 8, 'i d', 26, wrap(e.title.toLowerCase() === 'run' ? 'ran' : e.title, 170, 26, 1)[0], 'middle']); } else { y -= (o.rows[0].length - 1) * 14; rows.push([c, y - 3, 'n', T.t - 2, e.time, 'middle']); o.rows[0].forEach((l, j) => rows.push([c, y += j ? T.i + 2 : 26, 'i', T.i - 2, l, 'middle'])); } map.write(rows, { dur: .5 }); };
  const walkers = []; const shop = (o) => { const inn = o.s > 0 ? o.x0 : o.x1, out = o.s > 0 ? o.x1 : o.x0, a = o.y, b = o.y + o.h, c = (o.x0 + o.x1) / 2; map.pen(ln(inn, a, out, a), 6.4, S()); map.pen(ln(out, a, out, b), 6.4, S()); map.pen(ln(out, b, inn, b), 6.4, S());
    o.c = c; const y = a + 88, m = [[56, 18, 0], [36, 12, 70], [66, 25, 130]]; for (let i = 0; i < Math.min(3, M.threads.running); i++) walkers.push({ P: way(i % 2 ? `M${c + m[i][0]},${y}a${m[i][0]},${m[i][1]} 0 1 0 ${-m[i][0] * 2},0a${m[i][0]},${m[i][1]} 0 1 0 ${m[i][0] * 2},0` : oval(c, y, m[i][0], m[i][1]), over), o: { sd: [.5, .7, .6][i], stride: [38, 34, 40][i], sc: .5, w: 5, keep: i ? 2 : 3, ph: m[i][2] } });
    if (M.threads.waiting) o.still = way(ln(inn + o.s * 24, o.doorY - 6, inn - o.s * 20, o.doorY - 6), over);
    map.write([[c, a + 46, 'sc', 16, M.presets.workshop, 'middle', 2.5]], { dur: .3 }); o.line = map.write(crew(M), { dur: .4 }); };
  const crew = (m) => { const o = P.shop, w = [m.threads.running && `${say(m.threads.running)} at work`, m.threads.waiting && `${say(m.threads.waiting)} ${m.threads.waiting === 1 ? 'needs' : 'need'} you`].filter(Boolean); return w.map((x, i) => [o.c, o.y + (w.length > 1 ? 128 : 138) + i * 22, i || !m.threads.running ? 'i' : 'i d', 21, x, 'middle']); };

  // notes beside the corridor, at the hour they concern
  const rains = []; const rules = M.notes.filter((q) => q.kind === 'rule'), notes = M.notes.filter((q) => q.kind !== 'rule').map((q) => ({ ...q, y: q.kind === 'word' ? 600 : at(q.at) })), lost = [], later = [];
  if (rules.length) notes.push({ kind: 'rule', list: rules, y: at(rules[0].at), subNow: true });
  const note = (q) => { const icon = q.kind === 'cloud' ? 118 : q.kind === 'sun' || q.kind === 'dusk' ? 34 : 0; let place = null, rows = [];
    if (q.kind === 'cloud') { const w = Math.max(122, wide(FONT.i(26), q.text) + 4); for (const [h, far] of [[150, 130], [124, 130], [104, 160]]) if ((place = spot(w, h, q.y - 40, far))) break; if (!place) { lost.push(q.text); return null; } q.p = place; block(place.x - 8, place.y - 16, place.x + w + 8, place.y + place.h + 12); return q; }
    for (const w of [310, 230, 200, 160, 130]) { rows = []; let y = -10, poor = false; for (const r of q.list ?? [q]) { const tx = r.time ? 66 : 0, lines = wrap(r.text, w - tx, 26, 3), subs = r.sub && q.subNow ? wrap(r.sub, w - tx, 21, 3) : []; y += 32; if (r.time) rows.push([0, y, 'n d', 24, r.time]); lines.forEach((l, i) => { rows.push([tx, y, 'i d', 26, l]); if (i < lines.length - 1) y += 28; }); subs.forEach((l) => rows.push([tx, y += 24, 'i d', 21, l])); poor ||= [...lines, ...subs].some((l) => l.endsWith('…')); } if (poor) continue;
      const W = Math.max(icon ? 40 : 0, ...rows.map((r) => r[0] + wide(FONT[r[2][0]](r[3]), r[4]))), H = icon + y + 8; if ((place = spot(W, H, q.y - (icon ? icon : 14), q.list?.length > 1 ? 420 : 200, q.kind === 'word' || q.list?.length > 1 ? 0 : undefined))) { place.icon = icon; break; } }
    if (!place) { if (q.list) later.push(...q.list.map((r) => [r.time, r.text].filter(Boolean).join(' '))); else if (q.kind !== 'word') lost.push(q.text); return null; } q.p = place; q.rows = rows; block(place.x - 8, place.y - 10, place.x + place.w + 8, place.y + place.h + 12); return q; };
  const put = (q) => { const { x, y, w, h, icon } = q.p; if (q.kind === 'cloud') { const cx = x + (w - 118) / 2; map.pen(cloudAt(cx, y), 2.6, S()); rains.push({ x: cx + 18, y: y + 58, w: 84, g: y + h - 48, snow: q.snow }); if (q.text) map.write([[x + w / 2, y + h - 4, 'i d', 26, q.text, 'middle']]); return; }
    if (icon) { const c = q.p.s > 0 ? x + 16 : x + w - 16, v = y + 17; if (q.kind === 'sun') { map.pen(oval(c, v, 7, 7), 2.6, S()); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + .2; map.pen(ln(c + Math.cos(a) * 11, v + Math.sin(a) * 11, c + Math.cos(a) * 16, v + Math.sin(a) * 16), 2.2, S()); } } else { map.pen(`M${c - 9},${v + 10}a9,9 0 0 1 18,0`, 2.6, S()); map.pen(ln(c - 19, v + 11, c + 19, v + 11), 2.6, S()); for (const a of [-2.5, -1.57, -.64]) map.pen(ln(c + Math.cos(a) * 13, v + 10 + Math.sin(a) * 13, c + Math.cos(a) * 18, v + 10 + Math.sin(a) * 18), 2.2, S()); } }
    map.write(q.rows.map((r) => q.p.s > 0 || q.list ? [x + r[0], y + icon + r[1], ...r.slice(2)] : [x + w, y + icon + r[1], ...r.slice(2), 'end'])); q.after = q.p; };
  const bedText = (rows, to) => { if (!rows.length) return; const sR = 552 - bx - 116, sL = bx - 116 - 24, s = sR >= sL ? 1 : -1, w = Math.max(sR, sL), out = rows.flatMap((r, i) => wrap(r, w, i ? 22 : 28, 2).map((l) => [i ? 22 : 28, l])); let y = BED + 8 - (out.length - 1) * 12; to.write(out.map(([z, l], i) => { const r = [bx + s * 118, y, 'i d', z, l, s > 0 ? null : 'end']; y += 27; return r; }), { dur: .5 }); };
  if (!M.dark && (M.bed.lines.length || M.bed.later)) block(bx + (552 - bx >= bx - 24 ? 116 : -bx + 20), BED - 40, 552 - bx >= bx - 24 ? 556 : bx - 116, BED + 50);
  if (!M.dark) { notes.filter((q) => q.kind !== 'rule').forEach(note); notes.filter((q) => q.kind === 'rule').forEach(note);
    const things = [...P.places.map((o) => [o.y, () => (o.kind === 'trail' ? trail : o.kind === 'arena' ? oval2 : room)(o)]), ...(shopOpen ? [[P.shop.y, () => shop(P.shop)]] : []), ...notes.filter((q) => q.p).map((q) => [q.p.y, () => put(q)])].sort((a, b) => a[0] - b[0]); for (const [, f] of things) f();
    if (lost.length) { const t = [M.weather, ...lost].filter(Boolean).join(', '); wx.put([[60, 324, 'i d', wide(FONT.i(34), t) > 490 ? 27 : 34, wrap(t, 490, wide(FONT.i(34), t) > 490 ? 27 : 34, 1)[0]]]); }
    for (let y = 1446; y < 1548; y += 12) map.pen(ln(L(y) + 7, y, R(y) - 7, y), 2.6, S()); }
  // the bed chamber
  const by = BED, mx = bx - 7; if (M.dark) map.pen(oval(bx, by, 100, 100), 6.4, S()); else map.pen(`M${bx + HALF},${FOOT}A100,100 0 1 1 ${bx - HALF},${FOOT}`, 6.4, S());
  map.pen(`M${bx - 62},${by}a62,62 0 1 1 0,.1`, 2.6, S()); map.pen(`M${mx},${by - 50}a15,15 0 1 0 12,24a12,12 0 0 1 -12,-24`, 2.6, S());
  if (!M.dark) map.write(M.bed.time ? [[bx, by + 10, 'sc', 22, M.presets.bed, 'middle', 3], [bx, by + 40, 'n', 24, M.bed.time, 'middle']] : [[bx, by + 18, 'sc', 22, M.presets.bed, 'middle', 3]], { dur: .4 });
  bedText(M.bed.lines, map);
  map.squeeze(PENNED); low.at(3.2);

  // ---- the second layer, for someone who stays
  if (M.bed.later) bedText(M.bed.later, more);
  for (const q of notes) if (q.p && q.sub && !q.subNow) { const w = wide(FONT.i(22), q.sub), { x, y, w: W, h, s } = q.p, X = s > 0 ? x : x + W - w; if (clear2(X, y + h + 2, X + w, y + h + 26, q.p)) more.write([[X, y + h + 20, 'i d', 22, q.sub]]); }
  function clear2(x0, y0, x1, y1, own) { return x0 >= 24 && x1 <= 556 && !boxes.some((b) => !(b[0] <= own.x && b[2] >= own.x + own.w && b[1] <= own.y && b[3] >= own.y + own.h) && b[0] < x1 && b[2] > x0 && b[1] < y1 && b[3] > y0) && (x0 > beside(1, y0, y1) + 8 || x1 < beside(-1, y0, y1) - 8 || y0 > FOOT); }
  const LX = 640, LW = 390, LY = 1562, items = [...M.linger]; if (later.length) items.push({ rank: 4, foot: 1, text: later.join(', ') }); if (M.h1 && M.allDay.length) items.push({ rank: 5.5, text: M.allDay.join(', ') });
  const height = (q) => q.head ? 70 : 33; while (items.reduce((s, q) => s + height(q), 0) > 325) { const worst = items.reduce((a, b) => (b.rank > a.rank ? b : a)); const i = items.indexOf(worst); if (worst.head && items[i + 1] && !items[i + 1].head) items[i + 1].head = worst.head; items.splice(i, 1); }
  items.sort((a, b) => sect(a) - sect(b) || a.rank - b.rank); function sect(q) { return q.foot || q.rank === 5.5 ? 4 : q.rank === 1 ? 1 : q.rank === 1.5 || q.rank > 13 ? 0 : q.rank === 2 || q.rank < 10 && q.rank > 6 ? 2 : 3; }
  if (items.length) { let y = LY; more.pen(`M${LX},${y - 26}C${LX + 90},${y - 34} ${LX + 180},${y - 18} ${LX + 250},${y - 27}S${LX + 350},${y - 32} ${LX + LW - 20},${y - 24}`, 2.6, S()); let first = 1, last = -1;
    for (const q of items) { const rows = []; if (q.head) { y += first ? 10 : 36; rows.push([LX, y, 'sc d', 17, q.head, null, 3]); y += 34; } else y += first ? 20 : last !== sect(q) ? 40 : 33; first = 0; last = sect(q); const tw = q.time ? wide(FONT.n(26), q.time) + 12 : 0, tail = q.tail ? wide(FONT.i(22), q.tail) + 14 : 0, plain = last === 4; if (q.time) rows.push([LX, y, 'n', 26, q.time]); const l = wrap(q.text, LW - tw - tail, plain ? 24 : 28, 1)[0]; rows.push([LX + tw, y, plain ? 'i d' : 'i', plain ? 24 : 28, l]); if (q.tail) rows.push([LX + tw + wide(FONT.i(28), l) + 12, y, 'i d', 22, q.tail]); more.write(rows, { dur: .45, step: .5 }); } }

  // ---- things that move
  const rainG = el('g', { stroke: INK, 'stroke-width': 1.6, 'stroke-linecap': 'round', fill: 'none' }, over), feet = el('g', { fill: INK }, over); let you = null, path = null;
  const stand = (now) => { const y = M.dark ? BED : youAt(now); if (path && Math.abs(y - path.y) < 3) return; path?.P.p.remove(); const n = 7, y0 = Math.max(TOP + 8, y - 180), pts = []; for (let v = y0; v < y; v += 4) pts.push(`${mid(v).toFixed(1)},${v}`); pts.push(`${mid(y).toFixed(1)},${y.toFixed(1)}`); const P1 = way('M' + (pts.length > 1 ? pts.join('L') : `${mid(y)},${y - 1}L${mid(y)},${y}`), over); path = { P: P1, y, n: Math.max(2, Math.floor(P1.L / 30) + 1) }; if (you && !M.dark) { banAt = bannerSticky(y); you.setAttribute('transform', `translate(${banAt[0].toFixed(1)},${banAt[1].toFixed(1)})`); } };
  const bannerSticky = (y) => { const mine = boxes.findIndex((b) => b[0] === banAt[0] - 4 && b[1] === banAt[1] - 6); if (mine >= 0) boxes.splice(mine, 1); const p = bannerFor(y); block(p[0] - 4, p[1] - 6, p[0] + 108, p[1] + 38); return p; };
  if (!M.dark) you = banner(over, 'You'); else { you = banner(over, 'You'); you.setAttribute('transform', `translate(${bx + 116},${BED - 16})`); } stand(M.now);
  end.at(12.8); end.write([[540, 980, 'i', 66, 'Mischief managed.', 'middle']], { dur: 1.1 });

  // Live words: the clock, the headline, the song and the thread count follow along; the plan itself waits for the next arrival.
  function tick(m, amb) { if (face.textContent !== m.clock) face.textContent = m.clock; h1.put(h1rows(m), amb); h2.put(sub(withAt(m)), amb); music.put(song(m), amb); if (shopOpen && m.threads.running + m.threads.waiting) P.shop.line?.put(crew(m), amb); rule.style.display = m.h1 || m.allDay.length || m.weather ? '' : 'none'; dot.style.display = m.stale ? '' : 'none'; if (!M.dark) stand(m.now); live = m; }
  let live = M; tick(M); void date; void cap; void NS;
  function seek(t, { linger = -1, amb = t } = {}) {
    const up = t >= LIFT, k = 1 - (t - LIFT) / 1.0; map.ink(up ? PENNED * k : t - .5, amb); head.ink(up ? 99 : t, amb); low.ink(up ? 99 : t, amb); const E = more.end; more.ink(up ? (linger < 0 ? -1 : Math.min(linger, E) * Math.max(0, k)) : linger, amb); end.ink(t, amb);
    top.style.opacity = foot.style.opacity = 1 - seg(t, 12, 12.6); rule.style.strokeDashoffset = 1 - ease(seg(t, .7, 1.5)); over.style.visibility = up ? 'hidden' : 'visible'; mm.style.opacity = 1 - seg(t, 14.3, 14.8);
    if (up) return;
    const w = M.dark ? '' : walk(path.P, t, { t0: 2.4, sd: .42, n: path.n }); feet.innerHTML = w + (t > PENNED - .6 ? walkers.map((q) => walk(q.P, amb, q.o)).join('') : '') + (P.shop.still && t > PENNED ? print(P.shop.still, 26, 1, .62, 1, 7) + print(P.shop.still, 26, -1, .62, 1, 7) : '');
    you.style.opacity = seg(t, M.dark ? 3.6 : 2.4, M.dark ? 4 : 2.8); if (!rains.length) return;
    let r = ''; const on = seg(t, 3.2, 4); if (on) for (const q of rains) for (let i = 0; i < 7; i++) { const per = q.snow ? 3.2 + rnd(i) * 1.6 : 1.25 + rnd(i) * .9, ph = amb + rnd(i + 20) * per, u = ph % per, c = Math.floor(ph / per), x = q.x + rnd(i * 7.3 + c * 1.7) * q.w, gy = q.g - 6 + rnd(i + c * 3.1) * 20, F = q.snow ? 2.6 : .48;
      if (q.snow) { if (u < F) { const v = u / F, y = q.y + (gy - q.y) * v; r += `<path d="M${(x + Math.sin(u * 2.4 + i) * 5).toFixed(1)},${y.toFixed(1)}h.1" stroke-width="4" opacity="${(Math.min(1, v * 5, (1 - v) * 5) * .8).toFixed(2)}"/>`; } continue; }
      if (u < F) { const v = u / F, y = q.y + (gy - q.y) * v * v, len = 4 + 17 * v, xx = x + .2 * (gy - y); r += `<path d="M${(xx + .2 * len).toFixed(1)},${(y - len).toFixed(1)}L${xx.toFixed(1)},${y.toFixed(1)}" stroke-width="${(1.2 + v * .9).toFixed(2)}" opacity="${Math.min(1, v * 4).toFixed(2)}"/>`; }
      else if (u < F + .4) { const v = (u - F) / .4, o = ((1 - v) * .85).toFixed(2), h = Math.sin(v * Math.PI) * 5; r += `<ellipse cx="${x.toFixed(1)}" cy="${gy.toFixed(1)}" rx="${(2 + 9 * v).toFixed(1)}" ry="${(.8 + 2.2 * v).toFixed(1)}" stroke-width="1.1" opacity="${o}"/><path d="M${(x - 3 - 6 * v).toFixed(1)},${(gy - 2 - h).toFixed(1)}l-1.5,-2M${(x + 3 + 6 * v).toFixed(1)},${(gy - 2 - h).toFixed(1)}l1.5,-2" stroke-width="1.3" opacity="${o}"/>`; } }
    rainG.style.opacity = on; rainG.innerHTML = r; }
  return { seek, tick, moment: M, boxes, plan: P, lost, say: (txt, amb) => { voice = txt; music.put(song(live), amb); }, lingerEnd: more.end };
}
