import {
  CORE_R,
  LAYER_HP,
  LAYER_MINERALS,
  PLANET_R,
  RING_W,
  RINGS,
  SECTORS,
} from "./constants";
import { createRng, randInt } from "./rng";
import type { Cell, CrystalKind, Layer, Planet } from "./types";

function wrapSector(s: number): number {
  return ((s % SECTORS) + SECTORS) % SECTORS;
}

export function cellIndex(ring: number, sector: number): number {
  return ring * SECTORS + wrapSector(sector);
}

export function layerForRing(ring: number): Exclude<Layer, "core"> {
  const t = (ring + 0.5) / RINGS;
  if (t < 0.3) return "mantle";
  if (t < 0.64) return "dense";
  return "crust";
}

export function generatePlanet(seed: number): Planet {
  const rng = createRng(seed >>> 0);
  const cells: Cell[] = [];

  for (let ring = 0; ring < RINGS; ring++) {
    const innerR = CORE_R + ring * RING_W;
    const outerR = innerR + RING_W;
    const midR = (innerR + outerR) * 0.5;
    const layer = layerForRing(ring);
    const hp =
      layer === "mantle" && ring < 4 ? LAYER_HP.mantle * 0.48 : LAYER_HP[layer];
    const minerals = LAYER_MINERALS[layer];
    for (let sector = 0; sector < SECTORS; sector++) {
      const a0 = (sector / SECTORS) * Math.PI * 2;
      const a1 = ((sector + 1) / SECTORS) * Math.PI * 2;
      const amid = (a0 + a1) * 0.5;
      cells.push({
        ring,
        sector,
        layer,
        hp,
        maxHp: hp,
        minerals,
        crystal: null,
        crystalLive: false,
        destroyed: false,
        cx: Math.cos(amid) * midR,
        cy: Math.sin(amid) * midR,
        innerR,
        outerR,
        a0,
        a1,
      });
    }
  }

  placeClusters(cells, rng);
  return { seed: seed >>> 0, cells, rings: RINGS, sectors: SECTORS };
}

function placeClusters(cells: Cell[], rng: () => number): void {
  const bands: Array<{ ringMin: number; ringMax: number; count: number }> = [
    { ringMin: 16, ringMax: 20, count: 3 },
    { ringMin: 9, ringMax: 15, count: 3 },
    { ringMin: 3, ringMax: 8, count: 2 },
  ];

  const used: Array<{ ring: number; sector: number }> = [];

  for (const band of bands) {
    for (let n = 0; n < band.count; n++) {
      let ring = 0;
      let sector = 0;
      for (let tries = 0; tries < 24; tries++) {
        ring = randInt(rng, band.ringMin, band.ringMax);
        sector = randInt(rng, 0, SECTORS - 1);
        const far = used.every((u) => {
          const ds = Math.min(
            Math.abs(u.sector - sector),
            SECTORS - Math.abs(u.sector - sector),
          );
          return ds > 6 || Math.abs(u.ring - ring) > 4;
        });
        if (far) break;
      }
      used.push({ ring, sector });
      stampCluster(cells, rng, ring, sector);
    }
  }
}

function stampCluster(
  cells: Cell[],
  rng: () => number,
  ring: number,
  sector: number,
): void {
  const size = randInt(rng, 5, 8);
  const kinds: CrystalKind[] = ["blast", "blast", "blast", "split", "boost"];
  for (let i = 0; i < size; i++) {
    const rr = Math.max(1, Math.min(RINGS - 2, ring + randInt(rng, -1, 1)));
    const ss = wrapSector(sector + randInt(rng, -2, 2));
    const cell = cells[cellIndex(rr, ss)]!;
    if (cell.crystal) continue;
    const kind = i === 0 ? "blast" : kinds[Math.floor(rng() * kinds.length)]!;
    cell.crystal = kind;
    cell.crystalLive = true;
    cell.hp = Math.max(3, cell.hp * 0.55);
    cell.maxHp = cell.hp;
  }
}

export function worldToCell(planet: Planet, x: number, y: number): Cell | null {
  const r = Math.hypot(x, y);
  if (r < CORE_R || r >= PLANET_R) return null;
  const ring = Math.min(RINGS - 1, Math.max(0, Math.floor((r - CORE_R) / RING_W)));
  let ang = Math.atan2(y, x);
  if (ang < 0) ang += Math.PI * 2;
  const sector = Math.min(SECTORS - 1, Math.floor((ang / (Math.PI * 2)) * SECTORS));
  return planet.cells[cellIndex(ring, sector)] ?? null;
}

export function clonePlanet(planet: Planet): Planet {
  return {
    seed: planet.seed,
    rings: planet.rings,
    sectors: planet.sectors,
    cells: planet.cells.map((c) => ({ ...c })),
  };
}

export function crystalScoreAtAngle(planet: Planet, dropAngle: number): number {
  let ang = dropAngle % (Math.PI * 2);
  if (ang < 0) ang += Math.PI * 2;
  const sector = Math.floor((ang / (Math.PI * 2)) * SECTORS);
  let score = 0;
  for (const cell of planet.cells) {
    if (!cell.crystalLive || !cell.crystal) continue;
    const ds = Math.min(
      Math.abs(cell.sector - sector),
      SECTORS - Math.abs(cell.sector - sector),
    );
    if (ds > 3) continue;
    const depthWeight = 0.55 + cell.ring / RINGS;
    const kindWeight = cell.crystal === "blast" ? 3.2 : cell.crystal === "split" ? 2.1 : 1.7;
    score += kindWeight * depthWeight * (1 - ds / 4);
  }
  return score;
}
