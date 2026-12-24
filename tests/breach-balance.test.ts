import { expect, it } from "vitest";
import { aimedDropAngle } from "../src/sim/bot";
import { createRng } from "../src/sim/rng";
import { simulateRun } from "../src/sim/world";

it("keeps the core breach a skill goal across 200 seeds", () => {
  const rng = createRng(0xc0ffee);
  let random = 0;
  let aimed = 0;
  for (let seed = 1; seed <= 200; seed++) {
    if (simulateRun(seed, aimedDropAngle(seed)).coreBreached) aimed++;
    for (let i = 0; i < 8; i++) if (simulateRun(seed, rng() * Math.PI * 2).coreBreached) random++;
  }
  expect(random / 1600).toBeGreaterThanOrEqual(0.05);
  expect(random / 1600).toBeLessThanOrEqual(0.15);
  expect(aimed / 200).toBeGreaterThanOrEqual(0.2);
  expect(aimed / 200).toBeLessThanOrEqual(0.45);
}, 20000);
