import { aimedDropAngle } from "../src/sim/bot";
import { createRng } from "../src/sim/rng";
import { World } from "../src/sim/world";
import { TICK_HZ } from "../src/sim/constants";

export function measureStall(seed: number, dropAngle: number) {
  const world = new World(seed);
  world.launch({ dropAngle, entryAngle: 0 });
  let lastDestruction = 0;
  let longest = 0;
  while (!world.ended) {
    world.tick();
    if (world.events.some(event => event.type === "destroy")) lastDestruction = world.ticks;
    longest = Math.max(longest, world.ticks - lastDestruction);
  }
  return { longest: longest / TICK_HZ, seconds: world.ticks / TICK_HZ };
}

const rng = createRng(0xc0ffee);
const seeds = process.argv.includes("--200") ? Array.from({ length: 200 }, (_, i) => i + 1)
  : [11, 77, 128, 512, 2048, 4096, 9001, 12345, 424242, 777001];
const runs = seeds.flatMap(seed => [aimedDropAngle(seed), ...Array.from({ length: 8 }, () => rng() * Math.PI * 2)]
  .map(angle => ({ seed, angle, ...measureStall(seed, angle) })));
const stalls = runs.map(run => run.longest).sort((a, b) => a - b);
console.log(JSON.stringify({ runs: runs.length, medianStall: stalls[Math.floor(stalls.length / 2)], maxStall: stalls.at(-1), over5: stalls.filter(s => s > 5).length, worst: runs.sort((a,b) => b.longest-a.longest).slice(0,3), seed512: measureStall(512, 5.825) }));
