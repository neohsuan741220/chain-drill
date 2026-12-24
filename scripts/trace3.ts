import { World } from "../src/sim/world";
import { aimedDropAngle } from "../src/sim/bot";
const w = new World(512);
w.launch({ dropAngle: aimedDropAngle(512), entryAngle: 0 });
let last = "";
while (!w.ended) {
  w.tick();
  if (w.ticks % 30 === 0 && w.ticks > 120) {
    const s = w.drills.map(d => `${d.alive ? "A" : "-"} r=${Math.hypot(d.x, d.y).toFixed(1)} vr=${((d.x*d.vx + d.y*d.vy) / (Math.hypot(d.x,d.y)||1)).toFixed(1)} e=${d.energy.toFixed(0)}`).join(" | ");
    console.log((w.ticks/120).toFixed(2), "depth", w.result().depthPct.toFixed(0), "q", (w as any).chainQueue?.length, s);
  }
}
