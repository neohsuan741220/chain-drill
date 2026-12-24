import { World } from "../src/sim/world";
import { aimedDropAngle } from "../src/sim/bot";
for (const seed of [2048, 77, 512]) {
  for (const kind of ["aimed"]) {
    const w = new World(seed);
    const a = aimedDropAngle(seed);
    w.launch({ dropAngle: a, entryAngle: 0 });
    const samples: string[] = [];
    let stuckTicks = 0, maxStuck = 0;
    let prev = "";
    while (!w.ended && w.ticks < 120 * 60) {
      w.tick();
      const d = w.drills[0];
      const key = d ? Math.round(d.x) + "," + Math.round(d.y) : "none";
      if (key === prev) stuckTicks++; else stuckTicks = 0;
      maxStuck = Math.max(maxStuck, stuckTicks);
      prev = key;
      if (w.ticks % 120 === 0) samples.push(w.ticks / 120 + "s r=" + (d ? Math.hypot(d.x, d.y).toFixed(0) : "-") + " n=" + w.drills.filter(x => x.alive).length + " depth=" + Number(w.result().depthPct).toFixed(0));
    }
    console.log(seed, kind, "angle", a.toFixed(2), "ticks", w.ticks, "sec", (w.ticks/120).toFixed(1), "maxSamePosTicks", maxStuck, JSON.stringify(w.result()));
    console.log("  ", samples.join(" | "));
  }
}
