// Where everything goes. Places depend only on the date and the day's events, never on the time, so nothing moves as the day passes.
import { hash, clamp } from './pen.js';
const ruler = document.createElement('canvas').getContext('2d');
export const FONT = { i: (s) => `italic ${s}px Fell`, n: (s) => `${s}px Alm`, sc: (s) => `${s}px SC` };
const known = new Map(); // measuring is slow on the Pi and the same words come back
export const wide = (font, txt, ls = 0) => { const k = font + txt; let w = known.get(k); if (w == null) { if (ruler.was !== font) ruler.font = ruler.was = font; w = ruler.measureText(txt).width; if (known.size > 4000) known.clear(); known.set(k, w); } return w + ls * txt.length; };
const cut = (txt, w, font) => { if (wide(font, txt) <= w) return txt; while (txt.length > 3 && wide(font, txt + '…') > w) txt = txt.slice(0, -1).trimEnd(); return txt + '…'; };
export function wrap(txt, w, size, lines = 2, face = 'i') { const font = FONT[face](size), out = ['']; for (const word of String(txt).split(/\s+/)) { const next = (out[out.length - 1] + ' ' + word).trim(); if (wide(font, next) <= w || !out[out.length - 1]) out[out.length - 1] = next; else if (out.length < lines) out.push(word); else { out[out.length - 1] = next; break; } } return out.map((l) => cut(l, w, font)); }

export const HALF = 37, TOP = 570, FOOT = 1557, BED = 1650, LEFT = 34, RIGHT = 548;
const LANES = [190, 270, 350], FIRST = 612, LAST = 1500;

function group(events) {
  const out = [];
  for (const e of events) { const g = out[out.length - 1]; if (g && g.kind === e.kind && e.kind !== 'trail' && e.at - g.evs[g.evs.length - 1].end <= 15 * 6e4 && e.at >= g.evs[g.evs.length - 1].at && g.evs.length < 4) g.evs.push(e); else out.push({ kind: e.kind, evs: [e], label: null, rule: e.label, key: `${e.at} ${e.title}` }); }
  // On busy days leave space for weather and reminders beside the rooms.
  for (const g of out) { g.label = out.length <= 4 || g.kind === 'office' ? g.rule : null; if (g.kind === 'arena' && g.evs.length > 1) g.kind = 'room'; }
  return out;
}
// The size a place needs, at one of three densities.
function size(g, tight) {
  const T = tight ? { t: tight > 1 ? 27 : 30, i: tight > 1 ? 23 : 25, pad: 22, max: 152, lines: tight > 1 ? 1 : 2 } : { t: 34, i: 28, pad: 34, max: 224, lines: 2 };
  g.T = T; g.rows = g.evs.map((e) => wrap(e.title, g.kind === 'arena' ? T.max - 24 : g.kind === 'trail' ? (tight ? 110 : 170) : T.max, T.i, T.lines));
  const tw = Math.max(...g.rows.flat().map((l) => wide(FONT.i(T.i), l)), ...g.evs.map((e) => wide(FONT.n(T.t), e.time)), g.label ? wide(FONT.sc(17), g.label, 3) : 0), extra = g.rows.reduce((s, r) => s + (r.length - 1) * (T.i + 3), 0), n = g.evs.length;
  if (g.kind === 'arena') { g.ry = (tight > 1 ? 48 : tight ? 58 : 74) + extra * .5; g.rx = Math.max(tight ? 84 : 116, tw / 2 + (tight ? 22 : 36)); g.w = 17 + g.rx * (1 + Math.sqrt(1 - (24 / g.ry) ** 2)); g.h = g.ry * 2; g.door = g.ry; }
  else if (g.kind === 'trail') { g.w = Math.max(tight ? 190 : 236, tw + (tight ? 84 : 104)); g.h = (tight ? 100 : 124) + extra; g.door = g.h / 2; }
  else { const a = tight > 1 ? 82 : tight ? 98 : 124, more = tight > 1 ? 68 : tight ? 84 : 100; if (tight > 1) g.label = null; g.top = g.label ? (tight ? 28 : 36) : 0; g.w = Math.max(tight ? 160 : 190, tw + T.pad * 2) + (g.kind === 'gate' ? 24 : 0); g.h = a + g.top + (n - 1) * more + extra; g.door = clamp(g.h / 2, 0, 96); g.more = more; }
}
function* place(list, date, tight, strict) {
  const n = list.length, open = list.map((g, i) => g.shop ? 26 : Math.sqrt(clamp((g.evs[0].at - (i ? Math.max(...list[i - 1].evs.map((e) => e.end)) : g.dawn)) / 6e4, 0, 240)) * (i ? 1 : .5)); let best = null;
  // every choice of lane with at most two bends
  const plans = []; const grow = (p, bends) => { if (p.length === n) { plans.push([p, bends]); return; } const last = p[p.length - 1]; for (const l of LANES) { const d = last == null ? 0 : Math.abs(l - last); if (d > 80 || (d && bends > 1)) continue; grow([...p, l], bends + (d ? 1 : 0)); } }; grow([], 0);
  // cheapest beginnings first: once a finished plan beats what is left, the rest need not be tried
  const ranked = plans.map(([lane, bends]) => [lane, bends, (bends === 0 && n > 1 ? 1.2 : bends === 2 ? .35 : 0) + (lane[n - 1] === 350 ? .5 : 0) + (hash(date + lane.join()) % 100) / 160]).sort((a, b) => a[2] - b[2]); let tried = 0;
  for (const [lane, bends, base] of ranked) {
    if (best && base >= best.cost) break; if (++tried % 4 === 0) yield;
    let part = [{ s: [], y: [], L: 0, R: 0, door: 0, cost: base }];
    for (let i = 0; i < n; i++) { const g = list[i], m = lane[i], grown = [];
      for (const p of part) if (!best || p.cost < best.cost) for (const s of [1, -1]) {
        if (s > 0 ? m + HALF + g.w > RIGHT : m - HALF - g.w < LEFT) continue;
        const turn = i && lane[i - 1] !== m, floor = Math.max(p.L, p.R), own = s > 0 ? p.R : p.L; let y = Math.max(FIRST, own ? own + (tight ? 16 : 30) : 0, turn ? floor + 106 : 0, i ? p.door + (tight > 1 ? 50 : 66) - g.door : 0);
        if (!tight && !turn && i && !g.shop && floor > y) y = floor + 14; // room to breathe while there is room
        if (y + g.h > LAST) continue;
        const b = y + g.h, side = p.s.length && p.s[p.s.length - 1] === s;
        grown.push({ s: [...p.s, s], y: [...p.y, y], L: s < 0 ? b : p.L, R: s > 0 ? b : p.R, door: y + g.door, cost: p.cost + (hash(date + g.key) % 2 === (s > 0 ? 0 : 1) ? .3 : 0) + (side ? .5 : 0) }); }
      part = grown.length > 120 ? grown.sort((a, b) => a.cost + Math.max(a.L, a.R) / 700 - b.cost - Math.max(b.L, b.R) / 700).slice(0, 120) : grown; if (!part.length) break; }
    for (const p of part) { const slack = LAST - Math.max(p.L, p.R, FIRST), cost = p.cost + (slack < 90 ? (90 - slack) / 45 : 0); if (!best || cost < best.cost) best = { ...p, lane, slack, cost, bends }; }
  }
  if (!best || (strict && best.slack < 30)) return null;
  const w = [...open, list[n - 1]?.shop ? 7 : 12], W = w.reduce((a, b) => a + b, 0); let off = 0; best.y = best.y.map((y, i) => y + (off += best.slack * w[i] / W));
  return best;
}
let memo = {}; // the search runs once per set of events, not on every arrival
export function* layout(events, date, dawn) {
  const key = JSON.stringify([date, events.map((e) => [e.at, e.end, e.title, e.kind, e.past])]);
  let list = group(events); const shop = { shop: 1, kind: 'shop', key: 'shop', evs: [], w: 194, h: 166, door: 84 }; let best = null;
  if (memo.key === key) ({ list, best } = memo); else for (let left = 60; !best && left; left--) {
    for (const tight of [0, 1, 2]) { for (const g of list) { size(g, tight); g.dawn = dawn + 4 * 36e5; } best = yield* place([...list, shop], date, tight, tight < 2); if (best) break; }
    if (!best && list.length > 1 && !list.packed) { // still too full: whatever touches shares a building, whatever its kind
      const out = []; for (const g of list) { const p = out[out.length - 1]; if (p && p.kind !== 'trail' && g.kind !== 'trail' && p.evs.length + g.evs.length <= 4 && g.evs[0].at - p.evs[p.evs.length - 1].end <= 30 * 6e4) out[out.length - 1] = { ...p, kind: 'room', label: null, evs: [...p.evs, ...g.evs] }; else out.push(g); } list = out; list.packed = 1; continue; }
    if (!best) { const packed = 1; if (list.length > 1) list = list[0].evs.every((e) => e.past) ? list.slice(1) : list.slice(0, -1), list.packed = packed; else throw Error('the day does not fit'); }
  }
  memo = { key, list, best };
  const all = [...list, shop].map((g, i) => { const s = best.s[i], m = best.lane[i], x0 = s > 0 ? m + HALF : m - HALF - g.w; return { ...g, s, m, y: best.y[i], x0, x1: x0 + g.w, doorY: best.y[i] + g.door }; });
  const bends = []; for (let i = 1; i < all.length; i++) if (all[i].m !== all[i - 1].m) { const a = Math.max(TOP + 60, ...all.slice(0, i).map((o) => o.y + o.h)), b = Math.min(...all.slice(i).map((o) => o.y)); bends.push({ y: clamp(a + (b - a - 110) * (.15 + (hash(date + i) % 60) / 100), a - 4, Math.max(a - 4, b - 110)), from: all[i - 1].m, to: all[i].m }); }
  // a straight, empty stretch before the first place gets one bend of its own
  if (!bends.length && all[0].y > TOP + 330) { const to = all[0].m, from = to === 270 ? (hash(date) % 2 ? 190 : 350) : 270, a = TOP + 90, b = all[0].y - 130; bends.push({ y: a + (b - a) * (.25 + (hash(date + 'bend') % 40) / 100), from, to }); }
  const first = bends[0]?.from ?? all[0].m, wall = (s) => (y) => { let x = first; for (const b of bends) { const y0 = b.y + ((b.to > b.from) === (s < 0) ? 30 : 0); x += (b.to - b.from) * clamp((y - y0) / 80); } return x + s * HALF; };
  const L = wall(-1), R = wall(1), mid = (y) => (L(y) + R(y)) / 2;
  return { all, bends, L, R, mid, bedX: all[all.length - 1].m, places: all.filter((o) => !o.shop), shop: all.find((o) => o.shop) };
}
// A place whose time has passed is drawn smaller and dim, but keeps its name. It never outgrows the room it was given, so nothing around it moves.
export function finish(o) {
  const T = 24, I = 22, step = 24; o.small = 1; o.says = [];
  if (o.kind === 'arena') {
    const e = o.evs[0], d = o.doorY, icon = e.draw && o.ry >= 56 ? 22 : 0, n = o.rows[0].length, tall = (k) => Math.min(o.ry, (icon + 22 + k * step) / 2 + (k > 1 ? 26 : 18)), low = (icon + 24 + n * step) / 2, lines = wrap(e.title, 2 * (o.rx * Math.sqrt(1 - (low / tall(n)) ** 2) - 6), I, n), h = icon + 22 + lines.length * step, top = d - h / 2; let y = top + icon + 18;
    o.says.push([y, 'n d', T, e.time], ...lines.map((l) => [y += step, 'i d', I, l])); if (icon) o.iconY = top + 8;
    o.ry = tall(lines.length); // wide enough for each line at the height where it stands
    o.rx = clamp(Math.max(...o.says.map(([b, f, s, l]) => (wide(FONT[f[0]](s), l) / 2 + 9) / Math.sqrt(1 - (Math.max(Math.abs(b - 14 - d), Math.abs(b + 5 - d)) / o.ry) ** 2))), 58, o.rx); o.h = o.ry * 2; o.y = d - o.ry; o.w = 10 + o.rx * (1 + Math.sqrt(1 - (15 / o.ry) ** 2));
  } else {
    const pad = 18, tip = o.kind === 'gate' ? 12 : 0; let y = 12; o.evs.forEach((e, i) => { o.says.push([y += 18, 'n d', T, e.time], ...wrap(e.title, o.x1 - o.x0 - pad * 2 - tip, I, o.rows[i].length).map((l) => [y += step, 'i d', I, l])); y += 14; });
    const h = Math.min(o.h, y - 2 + 6); o.y = clamp(o.doorY - h / 2, o.y, o.y + o.h - h); o.h = h; o.w = clamp(Math.max(...o.says.map(([, f, s, l]) => wide(FONT[f[0]](s), l))) + pad * 2 + tip, 96, o.x1 - o.x0); for (const r of o.says) r[0] += o.y; o.sayX = pad + (o.s < 0 ? tip : 0);
  }
  if (o.s > 0) o.x1 = o.x0 + o.w; else o.x0 = o.x1 - o.w;
}
// Time runs down the corridor: doors are the start of things, bed is the end.
export function clockwork(P, bedAt) {
  const pts = []; const first = P.places[0]?.evs[0].at ?? Infinity, base = P.shop.evsDawn ?? P.places[0]?.dawn; pts.push([Math.min(base ?? bedAt - 16 * 36e5, first - 18e5), 640]);
  for (const o of P.places) { const a = o.evs[0].at, b = Math.max(...o.evs.map((e) => e.end)); if (a > pts[pts.length - 1][0]) pts.push([a, o.doorY]); const k = pts[pts.length - 1]; if (b > k[0]) pts.push([b, Math.max(k[1], o.doorY) + 30]); }
  if (bedAt > pts[pts.length - 1][0]) pts.push([bedAt, 1500]);
  return (t) => { if (t <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (t <= pts[i][0]) { const [a, u] = pts[i - 1], [b, v] = pts[i]; return u + (v - u) * (t - a) / (b - a); } return 1500; };
}
