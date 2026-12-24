import { describe, expect, it } from "vitest";
import { createRng } from "../src/sim/rng";
import { runStrategySweep } from "../src/sim/bot";

describe("strategic depth", () => {
  it("aimed drops that target crystal clusters beat random drops", () => {
    const seeds = [11, 77, 128, 512, 2048, 4096, 9001, 12345, 424242, 777001];
    const rng = createRng(0xc0ffee);
    const sweep = runStrategySweep(seeds, 8, rng);

    // Aimed play should be meaningfully better, otherwise drop point does not matter.
    expect(sweep.aimed.minerals).toBeGreaterThan(sweep.random.minerals * 1.2);
    expect(sweep.aimed.bestChain).toBeGreaterThan(sweep.random.bestChain * 1.15);
    expect(sweep.aimed.minerals).toBeGreaterThan(sweep.random.minerals + 40);
  });
});
