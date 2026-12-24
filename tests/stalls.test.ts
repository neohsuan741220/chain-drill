import { expect, it } from "vitest";
import { aimedDropAngle } from "../src/sim/bot";
import { TICK_HZ } from "../src/sim/constants";
import { createRng } from "../src/sim/rng";
import { World } from "../src/sim/world";

it("keeps destruction-free intervals below five seconds across aimed and random drops", () => {
  const rng = createRng(0xc0ffee);
  const longestGaps: number[] = [];
  for (let seed = 1; seed <= 200; seed++) {
    const angles = [aimedDropAngle(seed), ...Array.from({ length: 8 }, () => rng() * Math.PI * 2)];
    for (const dropAngle of angles) {
      const world = new World(seed);
      world.launch({ dropAngle, entryAngle: 0 });
      let lastDestruction = 0;
      let longest = 0;
      while (!world.ended) {
        world.tick();
        if (world.events.some(event => event.type === "destroy")) lastDestruction = world.ticks;
        longest = Math.max(longest, world.ticks - lastDestruction);
      }
      expect(longest / TICK_HZ, `seed ${seed}, angle ${dropAngle}`).toBeLessThan(5);
      longestGaps.push(longest / TICK_HZ);
    }
  }
  longestGaps.sort((a, b) => a - b);
  expect(longestGaps[Math.floor(longestGaps.length / 2)]).toBeLessThan(2.5);
}, 20000);
