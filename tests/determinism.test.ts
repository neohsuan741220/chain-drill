import { describe, expect, it } from "vitest";
import { simulateRunAtHz, World } from "../src/sim/world";

const CASES = [
  { seed: 512, dropAngle: 5.825, entryAngle: 0 },
  { seed: 2048, dropAngle: 0.35, entryAngle: 0 },
  { seed: 2048, dropAngle: 2.1, entryAngle: 0.22 },
  { seed: 77, dropAngle: -1.4, entryAngle: -0.3 },
  { seed: 99991, dropAngle: 4.8, entryAngle: 0.1 },
];

describe("fixed-timestep determinism", () => {
  it("matches full precision direct ticks at 30/60/144/165/240Hz and irregular frames with hitstop", () => {
    for (const c of CASES) {
      const direct = new World(c.seed);
      direct.launch(c);
      while (!direct.ended) direct.tick();
      for (const hz of [30, 60, 144, 165, 240]) {
        const run = simulateRunAtHz(c.seed, c.dropAngle, c.entryAngle, hz);
        expect(run.hash).toBe(direct.hash());
        expect(run.result).toEqual(direct.result());
      }
      const irregular = new World(c.seed);
      irregular.launch(c);
      const deltas = [0, 1/240, 0.019, 0.04, 0, 1/165, 0.012, 0.1, 0];
      let frame = 0;
      while (!irregular.ended && frame < 10000) irregular.advance(deltas[frame++ % deltas.length]!);
      expect(irregular.ended).toBe(true);
      expect(irregular.hash()).toBe(direct.hash());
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
