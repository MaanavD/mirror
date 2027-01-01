// Small pen drawings, each in a 48 x 48 box, stroked with the nib's thin line. Original shapes, nothing traced.
export const ICONS = {
  candle: 'M24,24v-5M19,42V26q5,-3.500 10,0v16M29,29q-3,5 -5,0M12,42h24q-3,5 -12,5q-9,0 -12,-5M36,43q5,-3 5,1q-1,3 -6,1M24,19c-7,-3 -4,-9 0,-18c1,7 7,12 0,18Z',
  snuffed: 'M24,24v-5M19,42V26q5,-3.500 10,0v16M29,29q-3,5 -5,0M12,42h24q-3,5 -12,5q-9,0 -12,-5M36,43q5,-3 5,1q-1,3 -6,1M24,15c-4,-4 3,-6 0,-13',
  stub: 'M12,42h24q-3,5 -12,5q-9,0 -12,-5M36,43q5,-3 5,1q-1,3 -6,1M19,42V26q5,-3.500 10,0v16M29,29q-3,5 -5,0M24,24v-5', // the candle alone: on the map its flame is a moving thing of its own
  hourglass: 'M13,6h22M13,42h22M16,6c0,10 6,13 8,18c-2,5 -8,8 -8,18M32,6c0,10 -6,13 -8,18c2,5 8,8 8,18M19,39q5,-7 10,0M24,25v5',
  bell: 'M24,6v3M13,35c3,-4 3,-9 4,-15c1,-7 4,-11 7,-11s6,4 7,11c1,6 1,11 4,15ZM21,35a3,3.4 0 0 0 6,0M9,20q-2,-6 2,-10M39,20q2,-6 -2,-10',
  potion: 'M19,6h10M21,6v10l-8,15c-3,6 1,11 6,11h10c5,0 9,-5 6,-11l-8,-15v-10M15,30q9,-5 18,0M22,35a1.4,1.4 0 1 0 .1,0M28,37a1,1 0 1 0 .1,0',
  mortar: 'M9,21h30M12,21c0,13 4,18 12,18s12,-5 12,-18M17,43h14M20,39l-3,4M28,39l3,4M25,21L36,5q4,0 4,4l-9,12',
  goblet: 'M13,12h22c0,13 -4,17 -11,17s-11,-4 -11,-17ZM24,29v9M15,43q9,-9 18,0ZM20,8q-3,-3 0,-6M27,8q-3,-3 0,-6',
  quill: 'M9,42L33,11c5,-4 9,0 6,6c-5,9 -13,15 -23,18M9,42l5,-13M21,27l11,-3M26,21l9,-3',
  sunset: 'M6,36h36M13,36a11,11 0 0 1 22,0M24,18v-6M11,23l-4,-4M37,23l4,-4M12,42h24',
  sunrise: 'M6,36h36M13,36a11,11 0 0 1 22,0M24,18v-6M11,23l-4,-4M37,23l4,-4M24,8l-4,4M24,8l4,4',
  scroll: 'M14,10h22a3.5,3.5 0 0 1 0,7h-3v20a4,4 0 0 1 -4,4h-18a4,4 0 0 0 4,-4v-23a4,4 0 0 0 -4,-4ZM21,19h7M21,25h7M21,31h5',
  star: 'M24,5l4.6,12.6l13.4,.5l-10.5,8.3l3.7,12.9l-11.2,-7.4l-11.2,7.4l3.7,-12.9l-10.5,-8.3l13.4,-.5Z',
  orb: 'M24,36a16,16 0 1 1 .1,0ZM15,33l-5,9h28l-5,-9M13,19q1,-7 8,-9M28,13l2,6l5,2l-5,2l-2,6l-2,-6l-5,-2l5,-2Z',
  wingedNote: 'M19,33a6,5 0 1 1 -6,-5q4,-1 6,1V7q9,6 24,4q-2,7 -16,6M38,16q-3,7 -13,6M32,22q-3,6 -9,5',
  note: 'M17,35a5,4 0 1 1 -.1,0M22,36V11l15,-4v24M32,31a5,4 0 1 1 -.1,0M22,17l15,-4',
  wand: 'M8,42L31,15M36,5v8M32,9h8M41,19v5M38.500,21.500h5M24,6v4M22,8h4',
  drop: 'M24,6c-8,12 -12,18 -12,25a12,12 0 0 0 24,0c0,-7 -4,-13 -12,-25ZM18,32a6,6 0 0 0 5,6',
  dumbbell: 'M18,22h12M18,26h12M13,14h5v20h-5ZM30,14h5v20h-5ZM13,18h-5v12h5M35,18h5v12h-5M8,24h-3M40,24h3',
  moon: 'M30,6a18,18 0 1 0 12,28a14,14 0 0 1 -12,-28ZM12,10l1,3l3,1l-3,1l-1,3l-1,-3l-3,-1l3,-1Z',
};

// The same drawings as lists of points, so that the nib can pen them: strokes(name, left, top, scale).
const known = {};
export function strokes(name, x = 0, y = 0, k = 1) { return (known[name] ??= points(ICONS[name])).map((l) => l.map(([a, b]) => [x + a * k, y + b * k])); }
function points(d) {
  const T = d.match(/[a-z]|-?(?:\d*\.\d+|\d+)/gi), out = []; let i = 0, c = '', p = [0, 0], start = p, last = p, L = null; const num = () => +T[i++];
  const curve = (f, n = 14) => { for (let j = 1; j <= n; j++) L.push(f(j / n)); p = L[L.length - 1]; };
  while (i < T.length) { if (/[a-z]/i.test(T[i])) c = T[i++]; const rel = c === c.toLowerCase(), o = rel ? p : [0, 0], pt = () => [o[0] + num(), o[1] + num()], C = c.toUpperCase();
    if (C === 'M') { p = start = pt(); out.push(L = [p]); c = rel ? 'l' : 'L'; } else if (C === 'L') L.push(p = pt()); else if (C === 'H') L.push(p = [o[0] + num(), p[1]]); else if (C === 'V') L.push(p = [p[0], o[1] + num()]);
    else if (C === 'Q') { const a = p, b = pt(), e = pt(); curve((t) => [0, 1].map((n) => (1 - t) ** 2 * a[n] + 2 * t * (1 - t) * b[n] + t * t * e[n])); }
    else if (C === 'C' || C === 'S') { const a = p, b = C === 'C' ? pt() : [2 * p[0] - last[0], 2 * p[1] - last[1]], q = pt(), e = pt(); last = q; curve((t) => [0, 1].map((n) => (1 - t) ** 3 * a[n] + 3 * t * (1 - t) ** 2 * b[n] + 3 * t * t * (1 - t) * q[n] + t ** 3 * e[n])); }
    else if (C === 'A') { let rx = num(), ry = num(); num(); const big = num(), way = num(), a = p, e = pt(), dx = (a[0] - e[0]) / 2, dy = (a[1] - e[1]) / 2, z = Math.sqrt((dx / rx) ** 2 + (dy / ry) ** 2); if (z > 1) { rx *= z; ry *= z; }
      const u = dx / rx, v = dy / ry, h = Math.sqrt(Math.max(0, 1 / (u * u + v * v) - 1)) * (big === way ? -1 : 1), cu = h * v, cv = -h * u, cx = cu * rx + (a[0] + e[0]) / 2, cy = cv * ry + (a[1] + e[1]) / 2, a0 = Math.atan2(v - cv, u - cu); let da = Math.atan2(-v - cv, -u - cu) - a0; if (way && da < 0) da += 2 * Math.PI; if (!way && da > 0) da -= 2 * Math.PI; curve((t) => [cx + rx * Math.cos(a0 + da * t), cy + ry * Math.sin(a0 + da * t)], 20); }
    else if (C === 'Z') L.push(p = start); else throw Error('unknown path command ' + c); }
  return out;
}
