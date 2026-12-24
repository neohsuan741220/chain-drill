import { SECTORS } from "./constants";
import { crystalScoreAtAngle, generatePlanet } from "./planet";
import { simulateRun } from "./world";
import type { RunResult } from "./types";

export function randomDropAngle(rng: () => number): number {
  return rng() * Math.PI * 2;
}

export function aimedDropAngle(seed: number): number {
  const planet = generatePlanet(seed);
  let bestAngle = 0;
  let bestScore = -1;
  for (let s = 0; s < SECTORS; s++) {
    const angle = ((s + 0.5) / SECTORS) * Math.PI * 2;
    const score = crystalScoreAtAngle(planet, angle);
    if (score > bestScore) {
      bestScore = score;
      bestAngle = angle;
    }
  }
  return bestAngle;
}

export interface StrategySample {
  minerals: number;
  bestChain: number;
  depthPct: number;
  coreRate: number;
}

export function averageResults(results: RunResult[]): StrategySample {
  const n = Math.max(1, results.length);
  return {
    minerals: results.reduce((s, r) => s + r.minerals, 0) / n,
    bestChain: results.reduce((s, r) => s + r.bestChain, 0) / n,
    depthPct: results.reduce((s, r) => s + r.depthPct, 0) / n,
    coreRate: results.reduce((s, r) => s + (r.coreBreached ? 1 : 0), 0) / n,
  };
}

export function runStrategySweep(seeds: number[], randomDropsPerSeed: number, rng: () => number) {
  const random: RunResult[] = [];
  const aimed: RunResult[] = [];
  for (const seed of seeds) {
    const aim = aimedDropAngle(seed);
    aimed.push(simulateRun(seed, aim, 0));
    for (let i = 0; i < randomDropsPerSeed; i++) {
      random.push(simulateRun(seed, randomDropAngle(rng), 0));
    }
  }
  return {
    random: averageResults(random),
    aimed: averageResults(aimed),
    randomRuns: random.length,
    aimedRuns: aimed.length,
  };
}
