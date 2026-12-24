import { describe, expect, it } from "vitest";
import { simulateRun, simulateRunAtHz, World } from "../src/sim/world";

const CASES = [
  { seed: 2048, dropAngle: 0.35, entryAngle: 0 },
  { seed: 2048, dropAngle: 2.1, entryAngle: 0.22 },
  { seed: 77, dropAngle: -1.4, entryAngle: -0.3 },
  { seed: 99991, dropAngle: 4.8, entryAngle: 0.1 },
];

describe("fixed-timestep determinism", () => {
  it("matches 60Hz, 144Hz, and 165Hz frame stepping for the same seed and drop", () => {
    for (const c of CASES) {
      const a = simulateRunAtHz(c.seed, c.dropAngle, c.entryAngle, 60);
      const b = simulateRunAtHz(c.seed, c.dropAngle, c.entryAngle, 144);
      const d = simulateRunAtHz(c.seed, c.dropAngle, c.entryAngle, 165);
      const direct = simulateRun(c.seed, c.dropAngle, c.entryAngle);

      expect(a.hash).toBe(b.hash);
      expect(a.hash).toBe(d.hash);
      expect(a.result).toEqual(b.result);
      expect(a.result).toEqual(d.result);
      expect(a.result.ticks).toBe(direct.ticks);
      expect(a.result.minerals).toBe(direct.minerals);
      expect(a.result.bestChain).toBe(direct.bestChain);
      expect(a.result.coreBreached).toBe(direct.coreBreached);
      expect(a.result.destroyed).toBe(direct.destroyed);
    }
  });

  it("replays identically from a fresh world with the same inputs", () => {
    const run = () => {
      const w = new World(4242);
      w.launch({ dropAngle: 1.234, entryAngle: -0.17 });
      while (!w.ended) w.tick();
      return w.hash();
    };
    expect(run()).toBe(run());
  });
});
