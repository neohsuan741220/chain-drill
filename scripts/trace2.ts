import { World } from "../src/sim/world";
import { aimedDropAngle, randomDropAngle } from "../src/sim/bot";
import { createRng } from "../src/sim/rng";
const seeds = [11, 77, 128, 512, 2048, 4096, 9001, 12345, 424242, 777001];
const rng = createRng(0xc0ffee);
let runs = 0, stuckRuns = 0; const stuckList: string[] = [];
for (const seed of seeds) {
  const angles = [aimedDropAngle(seed), ...Array.from({length: 8}, () => randomDropAngle(rng))];
  angles.forEach((a, i) => {
    const w = new World(seed);
    w.launch({ dropAngle: a, entryAngle: 0 });
    let prevDepth = -1, stall = 0, maxStall = 0, stallStart = 0;
    while (!w.ended) {
      w.tick();
      const d = w.result().depthPct;
      if (Math.abs(d - prevDepth) < 0.01) stall++; else { stall = 0; prevDepth = d; }
      if (stall > maxStall) { maxStall = stall; }
    }
    runs++;
    const res = w.result();
    if (maxStall > 120 * 4) { stuckRuns++; stuckList.push(`${seed}/${i === 0 ? "aimed" : "rnd"} stall=${(maxStall/120).toFixed(1)}s depth=${res.depthPct.toFixed(0)} dur=${(res.ticks/120).toFixed(1)}s breach=${res.coreBreached}`); }
  });
}
console.log("runs", runs, "runs with depth stalled >4s", stuckRuns);
console.log(stuckList.join("\n"));
