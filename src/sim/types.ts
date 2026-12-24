export type Layer = "crust" | "dense" | "mantle" | "core";
export type CrystalKind = "blast" | "split" | "boost";

export interface Cell {
  ring: number;
  sector: number;
  layer: Layer;
  hp: number;
  maxHp: number;
  minerals: number;
  crystal: CrystalKind | null;
  crystalLive: boolean;
  destroyed: boolean;
  cx: number;
  cy: number;
  innerR: number;
  outerR: number;
  a0: number;
  a1: number;
}

export interface Drill {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  energy: number;
  speed: number;
  penetration: number;
  alive: boolean;
  splitReadyTick: number;
  hitCooldown: number;
  lastCutTick: number;
  lastRecoveryTick: number;
}

export interface DropParams {
  dropAngle: number;
  entryAngle: number;
}

export type SimEvent =
  | { type: "destroy"; x: number; y: number; layer: Layer; minerals: number }
  | { type: "crystal"; x: number; y: number; kind: CrystalKind; chain: number; minerals: number }
  | { type: "explode"; x: number; y: number; radius: number; chain: number }
  | { type: "split"; x: number; y: number }
  | { type: "boost"; x: number; y: number }
  | { type: "bounce"; x: number; y: number }
  | { type: "shield"; x: number; y: number; damage: number; ram: boolean; broken: boolean }
  | { type: "core" }
  | { type: "end" };

export interface RunResult {
  seed: number;
  dropAngle: number;
  entryAngle: number;
  minerals: number;
  bestChain: number;
  depthPct: number;
  coreBreached: boolean;
  shieldPct: number;
  ticks: number;
  destroyed: number;
}

export interface Planet {
  seed: number;
  cells: Cell[];
  rings: number;
  sectors: number;
}
