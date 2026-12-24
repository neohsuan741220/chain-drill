import { createRng } from '../src/sim/rng';
import { aimedDropAngle, averageResults } from '../src/sim/bot';
import { simulateRun } from '../src/sim/world';
const rng = createRng(0xc0ffee);
const random = [], aimed = [];
for (let seed = 1; seed <= 200; seed++) {
  aimed.push(simulateRun(seed, aimedDropAngle(seed)));
  for (let drop = 0; drop < 8; drop++) random.push(simulateRun(seed, rng() * Math.PI * 2));
}
const durations = [...random, ...aimed].map(r => r.ticks / 120).sort((a,b) => a-b);
console.log(JSON.stringify({ random: averageResults(random), aimed: averageResults(aimed), randomRuns: random.length, aimedRuns: aimed.length,
  medianSeconds: durations[Math.floor(durations.length * .5)], p95Seconds: durations[Math.floor(durations.length * .95)] }));
