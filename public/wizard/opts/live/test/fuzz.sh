# Four independent shards at once; each prints what it found.
cd "$(dirname "$0")/../.."; for s in ${SHARDS:-1 2 3 4}; do (EVAL="window.SEED=$s;$(cat live/test/fuzz.js)" WAIT=1500 node shoot.mjs /tmp/fuzz f$s="${PAGE:-http://localhost:8390/dashboard?view=mirror&w=demo&preview}&notrial&t=9&state=sample") & done; wait
