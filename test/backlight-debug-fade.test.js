import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// fadeSeq ships inside the debug page's inline script; pull it straight out of
// the HTML so this check fails if the page's copy breaks. new Function is safe
// here: the source is this repo's own file, never user input.
async function loadFadeSeq() {
  const html = await readFile(new URL('../public/backlight-debug.html', import.meta.url), 'utf8');
  const src = html.match(/function fadeSeq\(.*?\n\}/s)?.[0];
  assert.ok(src, 'fadeSeq not found in backlight-debug.html');
  return new Function(`${src}; return fadeSeq;`)();
}

test('fade sequences are strictly monotonic and bounded', async () => {
  const fadeSeq = await loadFadeSeq();
  const smooth = p => p * p * (3 - 2 * p);

  const down = fadeSeq(smooth, 2000, 60, 1);
  assert.equal(down[0], 60);
  assert.equal(down.at(-1), 1);
  for (let i = 1; i < down.length; i++) {
    assert.ok(down[i] < down[i - 1], `down leg must strictly fall: ${down}`);
    assert.ok(down[i] >= 1 && down[i] <= 60, `out of range: ${down[i]}`);
  }

  const up = fadeSeq(p => p, 2000, 1, 60);
  assert.equal(up[0], 1);
  assert.equal(up.at(-1), 60);
  for (let i = 1; i < up.length; i++) {
    assert.ok(up[i] > up[i - 1], `up leg must strictly rise: ${up}`);
  }

  // A 0.5 s fade still posts a real sequence (floor of 2 ticks, deduped).
  assert.ok(fadeSeq(smooth, 500, 60, 1).length >= 3);
});
