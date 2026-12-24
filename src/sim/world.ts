import {
  BLAST_RADIUS,
  CORE_R,
  DRILL_R,
  DRILL_START_ENERGY,
  DRILL_START_PEN,
  DRILL_START_SPEED,
  ENERGY_DRAIN,
  GRAVITY,
  MAX_DRILLS,
  MAX_RUN_TICKS,
  PLANET_R,
  RINGS,
  SECTORS,
  SPLIT_ANGLE,
  TICK_DT,
} from "./constants";
import { clonePlanet, generatePlanet, worldToCell } from "./planet";
import type {
  Cell,
  Drill,
  DropParams,
  Planet,
  RunResult,
  SimEvent,
} from "./types";

export class World {
  readonly seed: number;
  planet: Planet;
  drills: Drill[] = [];
  events: SimEvent[] = [];
  minerals = 0;
  chain = 0;
  bestChain = 0;
  maxDepth = 0;
  coreBreached = false;
  ended = false;
  launched = false;
  ticks = 0;
  time = 0;
  dropAngle = 0;
  entryAngle = 0;
  private acc = 0;
  private nextDrillId = 1;
  private chainQueue: Cell[] = [];
  private chainIdle = 0;

  constructor(seed: number) {
    this.seed = seed >>> 0;
    this.planet = generatePlanet(this.seed);
  }

  resetSamePlanet(): void {
    this.planet = generatePlanet(this.seed);
    this.drills = [];
    this.events = [];
    this.minerals = 0;
    this.chain = 0;
    this.bestChain = 0;
    this.maxDepth = 0;
    this.coreBreached = false;
    this.ended = false;
    this.launched = false;
    this.ticks = 0;
    this.time = 0;
    this.acc = 0;
    this.nextDrillId = 1;
    this.chainQueue = [];
    this.chainIdle = 0;
  }

  launch(params: DropParams): void {
    if (this.launched) return;
    this.launched = true;
    this.dropAngle = params.dropAngle;
    this.entryAngle = clamp(params.entryAngle, -0.7, 0.7);
    const r = PLANET_R + 7;
    const x = Math.cos(this.dropAngle) * r;
    const y = Math.sin(this.dropAngle) * r;
    const heading = this.dropAngle + Math.PI + this.entryAngle;
    this.drills.push(
      this.makeDrill(
        x,
        y,
        Math.cos(heading) * DRILL_START_SPEED,
        Math.sin(heading) * DRILL_START_SPEED,
        DRILL_START_ENERGY,
        DRILL_START_SPEED,
        DRILL_START_PEN,
      ),
    );
  }

  /** Advance by a display-frame delta; simulation itself uses a fixed tick. */
  advance(frameDt: number): void {
    if (!this.launched || this.ended) return;
    const dt = Math.min(Math.max(frameDt, 0), 0.1);
    this.acc += dt;
    while (this.acc + 1e-12 >= TICK_DT) {
      this.tick();
      this.acc -= TICK_DT;
      if (this.ended) {
        this.acc = 0;
        break;
      }
    }
  }

  tick(): void {
    if (!this.launched || this.ended) return;
    this.events = [];
    this.ticks += 1;
    this.time = this.ticks * TICK_DT;

    for (const drill of this.drills) {
      if (!drill.alive) continue;
      this.stepDrill(drill);
    }

    this.resolveChains();

    if (this.coreBreached) {
      this.finish();
      return;
    }

    const anyAlive = this.drills.some((d) => d.alive && d.energy > 0);
    if (!anyAlive || this.ticks >= MAX_RUN_TICKS) {
      this.finish();
    }
  }

  result(): RunResult {
    return {
      seed: this.seed,
      dropAngle: this.dropAngle,
      entryAngle: this.entryAngle,
      minerals: this.minerals,
      bestChain: this.bestChain,
      depthPct: this.depthPct(),
      coreBreached: this.coreBreached,
      ticks: this.ticks,
      destroyed: this.planet.cells.reduce((n, c) => n + (c.destroyed ? 1 : 0), 0),
    };
  }

  depthPct(): number {
    return clamp((this.maxDepth / (PLANET_R - CORE_R)) * 100, 0, 100);
  }

  hash(): string {
    const parts: number[] = [
      this.ticks,
      this.minerals,
      this.bestChain,
      Math.round(this.maxDepth * 1000),
      this.coreBreached ? 1 : 0,
      this.ended ? 1 : 0,
    ];
    for (const d of this.drills) {
      parts.push(
        d.id,
        Math.round(d.x * 1000),
        Math.round(d.y * 1000),
        Math.round(d.vx * 1000),
        Math.round(d.vy * 1000),
        Math.round(d.energy * 1000),
        d.alive ? 1 : 0,
      );
    }
    for (const c of this.planet.cells) {
      parts.push(c.destroyed ? 1 : 0, Math.round(c.hp * 100), c.crystalLive ? 1 : 0);
    }
    return parts.join(",");
  }

  snapshotPlanet(): Planet {
    return clonePlanet(this.planet);
  }

  private makeDrill(
    x: number,
    y: number,
    vx: number,
    vy: number,
    energy: number,
    speed: number,
    penetration: number,
  ): Drill {
    return {
      id: this.nextDrillId++,
      x,
      y,
      vx,
      vy,
      energy,
      speed,
      penetration,
      alive: true,
      splitUsed: false,
      hitCooldown: 0,
    };
  }

  private stepDrill(drill: Drill): void {
    drill.energy -= ENERGY_DRAIN * TICK_DT;
    if (drill.energy <= 0) {
      drill.alive = false;
      drill.energy = 0;
      return;
    }

    const r = Math.hypot(drill.x, drill.y);
    if (r > 0.001) {
      const inv = 1 / r;
      const g = r > PLANET_R ? GRAVITY * 1.6 : r < 40 ? GRAVITY * 1.35 : GRAVITY;
      drill.vx += -drill.x * inv * g * TICK_DT;
      drill.vy += -drill.y * inv * g * TICK_DT;

      // Damp sideways drift so the drop sector stays meaningful.
      if (r <= PLANET_R) {
        const rx = drill.x * inv;
        const ry = drill.y * inv;
        const vr = drill.vx * rx + drill.vy * ry;
        const tx = drill.vx - vr * rx;
        const ty = drill.vy - vr * ry;
        drill.vx = vr * rx + tx * 0.965;
        drill.vy = vr * ry + ty * 0.965;
      }
    }

    const spd = Math.hypot(drill.vx, drill.vy);
    if (spd > 0.001) {
      const target = drill.speed;
      const scale = target / spd;
      drill.vx *= 0.88 + 0.12 * scale;
      drill.vy *= 0.88 + 0.12 * scale;
    }

    drill.x += drill.vx * TICK_DT;
    drill.y += drill.vy * TICK_DT;
    drill.hitCooldown = Math.max(0, drill.hitCooldown - TICK_DT);

    let nr = Math.hypot(drill.x, drill.y);
    const depth = clamp(PLANET_R - nr, 0, PLANET_R - CORE_R);
    if (depth > this.maxDepth) this.maxDepth = depth;

    if (nr < CORE_R + 5.5) {
      this.coreBreached = true;
      this.events.push({ type: "core" });
      drill.alive = false;
      return;
    }

    // After entry, the crust rim acts as a one-way shell so the drill stays in play.
    if (this.maxDepth > 2 && nr > PLANET_R - 0.4) {
      const inv = 1 / (nr || 1);
      const rx = drill.x * inv;
      const ry = drill.y * inv;
      const vr = drill.vx * rx + drill.vy * ry;
      if (vr > 0) {
        drill.vx -= 1.85 * vr * rx;
        drill.vy -= 1.85 * vr * ry;
      }
      drill.x = rx * (PLANET_R - 0.6);
      drill.y = ry * (PLANET_R - 0.6);
      nr = PLANET_R - 0.6;
    }

    if (nr > PLANET_R + 40) {
      drill.alive = false;
      return;
    }

    if (nr <= PLANET_R + DRILL_R) {
      this.interactCells(drill);
    }
  }

  private interactCells(drill: Drill): void {
    const nearby = this.cellsNear(drill.x, drill.y);
    let blocked: Cell | null = null;
    const dmg =
      drill.penetration * TICK_DT * (0.9 + Math.hypot(drill.vx, drill.vy) / 80);

    for (const cell of nearby) {
      if (cell.destroyed) continue;
      if (!overlapsCell(drill.x, drill.y, cell)) continue;
      cell.hp -= dmg;
      if (cell.hp <= 0) {
        this.destroyCell(cell, true);
      } else if (!blocked || cell.hp > blocked.hp) {
        blocked = cell;
      }
    }

    const cellHere = worldToCell(this.planet, drill.x, drill.y);
    if (cellHere && !cellHere.destroyed && cellHere.hp > 0) {
      blocked = cellHere;
    }

    // Soft crust always yields; denser layers bounce until carved or boosted.
    if (blocked && drill.hitCooldown <= 0) {
      const innerMantle = blocked.layer === "mantle" && blocked.ring < 4;
      const hard =
        blocked.layer !== "crust" &&
        !innerMantle &&
        blocked.hp > blocked.maxHp * 0.22;
      if (hard) this.bounce(drill, blocked);
    }

    if (cellHere?.crystalLive) {
      this.queueCrystal(cellHere, drill);
    } else {
      for (const cell of nearby) {
        if (cell.crystalLive && overlapsCell(drill.x, drill.y, cell)) {
          this.queueCrystal(cell, drill);
          break;
        }
      }
    }
  }

  private bounce(drill: Drill, cell: Cell): void {
    const r = Math.hypot(drill.x, drill.y) || 1;
    let nx = drill.x / r;
    let ny = drill.y / r;
    const toCellX = cell.cx - drill.x;
    const toCellY = cell.cy - drill.y;
    const cl = Math.hypot(toCellX, toCellY);
    if (cl > 0.001) {
      nx = -toCellX / cl;
      ny = -toCellY / cl;
    }
    const vn = drill.vx * nx + drill.vy * ny;
    if (vn < 0) {
      drill.vx -= 1.38 * vn * nx;
      drill.vy -= 1.38 * vn * ny;
    } else {
      drill.vx += nx * 6;
      drill.vy += ny * 6;
    }
    drill.x += nx * 0.4;
    drill.y += ny * 0.4;
    drill.energy -= 0.12;
    drill.hitCooldown = 0.05;
    this.events.push({ type: "bounce", x: drill.x, y: drill.y });
  }

  private destroyCell(cell: Cell, _fromDrill: boolean): void {
    if (cell.destroyed) return;
    cell.destroyed = true;
    cell.hp = 0;
    this.minerals += cell.minerals;
    this.events.push({
      type: "destroy",
      x: cell.cx,
      y: cell.cy,
      layer: cell.layer,
      minerals: cell.minerals,
    });
    if (cell.crystalLive) {
      this.queueCrystal(cell, null);
    }
  }

  private queueCrystal(cell: Cell, _drill: Drill | null): void {
    if (!cell.crystalLive || !cell.crystal) return;
    cell.crystalLive = false;
    this.chainQueue.push(cell);
  }

  private resolveChains(): void {
    if (this.chainQueue.length === 0) {
      this.chainIdle += 1;
      if (this.chainIdle > 18) this.chain = 0;
      return;
    }
    this.chainIdle = 0;
    let guard = 0;
    while (this.chainQueue.length > 0 && guard++ < 80) {
      const batch = this.chainQueue;
      this.chainQueue = [];
      for (const cell of batch) {
        this.chain += 1;
        if (this.chain > this.bestChain) this.bestChain = this.chain;
        const kind = cell.crystal ?? "blast";
        this.events.push({
          type: "crystal",
          x: cell.cx,
          y: cell.cy,
          kind,
          chain: this.chain,
        });
        this.minerals += 18 + this.chain * 4;
        if (kind === "blast") {
          this.explode(cell.cx, cell.cy, BLAST_RADIUS);
        } else if (kind === "split") {
          const owner = this.nearestDrill(cell.cx, cell.cy);
          if (owner) this.applySplit(owner);
          this.explode(cell.cx, cell.cy, BLAST_RADIUS * 0.45);
        } else {
          const owner = this.nearestDrill(cell.cx, cell.cy);
          if (owner) this.applyBoost(owner, cell);
          this.explode(cell.cx, cell.cy, BLAST_RADIUS * 0.4);
        }
      }
    }
  }

  private explode(x: number, y: number, radius: number): void {
    this.events.push({ type: "explode", x, y, radius, chain: this.chain });
    const r2 = radius * radius;
    for (const cell of this.planet.cells) {
      if (cell.destroyed && !cell.crystalLive) continue;
      const dx = cell.cx - x;
      const dy = cell.cy - y;
      if (dx * dx + dy * dy > r2) continue;
      if (!cell.destroyed) {
        cell.hp -= 120;
        if (cell.hp <= 0) this.destroyCell(cell, false);
      }
      if (cell.crystalLive) this.queueCrystal(cell, this.nearestDrill(cell.cx, cell.cy));
    }
    const coreDist = Math.hypot(x, y);
    if (coreDist < CORE_R + radius * 0.7) {
      this.coreBreached = true;
      this.events.push({ type: "core" });
    }
  }

  private applySplit(drill: Drill): void {
    if (drill.splitUsed) return;
    if (this.drills.filter((d) => d.alive).length >= MAX_DRILLS) return;
    drill.splitUsed = true;
    const heading = Math.atan2(drill.vy, drill.vx);
    const spd = Math.max(28, Math.hypot(drill.vx, drill.vy));
    for (const sign of [-1, 1]) {
      if (this.drills.filter((d) => d.alive).length >= MAX_DRILLS) break;
      const a = heading + sign * SPLIT_ANGLE;
      const child = this.makeDrill(
        drill.x,
        drill.y,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        Math.max(18, drill.energy * 0.72),
        drill.speed,
        drill.penetration * 0.92,
      );
      child.splitUsed = true;
      this.drills.push(child);
    }
    this.events.push({ type: "split", x: drill.x, y: drill.y });
  }

  private applyBoost(drill: Drill, cell: Cell): void {
    drill.energy = Math.min(120, drill.energy + 22);
    drill.penetration += 10;
    drill.speed += 7;
    this.events.push({ type: "boost", x: cell.cx, y: cell.cy });
  }

  private nearestDrill(x: number, y: number): Drill | null {
    let best: Drill | null = null;
    let bestD = Infinity;
    for (const d of this.drills) {
      if (!d.alive) continue;
      const dist = Math.hypot(d.x - x, d.y - y);
      if (dist < bestD) {
        bestD = dist;
        best = d;
      }
    }
    return best;
  }

  private cellsNear(x: number, y: number): Cell[] {
    const r = Math.hypot(x, y);
    if (r < CORE_R - 2 || r > PLANET_R + DRILL_R + 1) return [];
    const ring = clamp(
      Math.floor((Math.min(r, PLANET_R - 0.001) - CORE_R) / ((PLANET_R - CORE_R) / RINGS)),
      0,
      RINGS - 1,
    );
    let ang = Math.atan2(y, x);
    if (ang < 0) ang += Math.PI * 2;
    const sector = Math.floor((ang / (Math.PI * 2)) * SECTORS);
    const out: Cell[] = [];
    for (let dr = -2; dr <= 2; dr++) {
      const rr = ring + dr;
      if (rr < 0 || rr >= RINGS) continue;
      for (let ds = -2; ds <= 2; ds++) {
        const ss = (sector + ds + SECTORS) % SECTORS;
        out.push(this.planet.cells[rr * SECTORS + ss]!);
      }
    }
    return out;
  }

  private finish(): void {
    if (this.ended) return;
    this.ended = true;
    for (const d of this.drills) d.alive = false;
    this.events.push({ type: "end" });
  }
}

export function simulateRun(
  seed: number,
  dropAngle: number,
  entryAngle = 0,
): RunResult {
  const world = new World(seed);
  world.launch({ dropAngle, entryAngle });
  while (!world.ended) world.tick();
  return world.result();
}

export function simulateRunAtHz(
  seed: number,
  dropAngle: number,
  entryAngle: number,
  hz: number,
): { result: RunResult; hash: string } {
  const world = new World(seed);
  world.launch({ dropAngle, entryAngle });
  const frameDt = 1 / hz;
  let guard = 0;
  while (!world.ended && guard < hz * 60) {
    world.advance(frameDt);
    guard += 1;
  }
  if (!world.ended) {
    while (!world.ended) world.tick();
  }
  return { result: world.result(), hash: world.hash() };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function overlapsCell(x: number, y: number, cell: Cell): boolean {
  const r = Math.hypot(x, y);
  if (r + DRILL_R < cell.innerR || r - DRILL_R > cell.outerR) return false;
  let ang = Math.atan2(y, x);
  if (ang < 0) ang += Math.PI * 2;
  const mid = (cell.a0 + cell.a1) * 0.5;
  let dang = Math.abs(ang - mid);
  if (dang > Math.PI) dang = Math.PI * 2 - dang;
  const half = (cell.a1 - cell.a0) * 0.5;
  const pad = DRILL_R / Math.max(r, 1);
  return dang <= half + pad;
}
