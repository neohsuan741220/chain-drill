import { Application, Container, Graphics, Text, TextStyle } from "pixi.js";
import { CORE_R, PLANET_R } from "./sim/constants";
import type { Cell, CrystalKind, Drill, SimEvent } from "./sim/types";
import type { World } from "./sim/world";

const MAX_PARTICLES = 180;
const MAX_SHOCKS = 18;
const MAX_FLOATS = 16;

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: number;
  size: number;
}

interface Shock {
  x: number;
  y: number;
  r: number;
  max: number;
  life: number;
  color: number;
}

interface FloatNum {
  x: number;
  y: number;
  text: string;
  life: number;
  color: number;
}

const LAYER_COLOR: Record<string, number> = {
  crust: 0x1ec8d4,
  dense: 0xc44bff,
  mantle: 0xff5a3c,
  core: 0xffe08a,
};

const CRYSTAL_COLOR: Record<CrystalKind, number> = {
  blast: 0xff7a3c,
  split: 0x3cf0ff,
  boost: 0xb6ff4a,
};

export class Renderer {
  readonly app: Application;
  readonly root = new Container();
  readonly planetLayer = new Graphics();
  readonly fxLayer = new Graphics();
  readonly aimLayer = new Graphics();
  readonly drillLayer = new Graphics();
  comboText: Text;
  planetDirty = true;
  shake = 0;
  hitstop = 0;
  scale = 1;
  cx = 0;
  cy = 0;
  aimAngle = 0;
  entryAngle = 0;
  showAim = true;
  private particles: Particle[] = [];
  private shocks: Shock[] = [];
  private floats: FloatNum[] = [];
  private stars: Array<{ x: number; y: number; s: number; a: number }> = [];
  private starGfx = new Graphics();
  private pulse = 0;

  private constructor(app: Application) {
    this.app = app;
    this.comboText = new Text({
      text: "",
      style: new TextStyle({
        fontFamily: "Segoe UI, Trebuchet MS, sans-serif",
        fontSize: 18,
        fontWeight: "800",
        fill: 0xffb020,
        stroke: { color: 0x1a0c00, width: 4 },
      }),
    });
    this.comboText.anchor.set(0.5);
    this.comboText.visible = false;
  }

  static async create(host: HTMLElement): Promise<Renderer> {
    const app = new Application();
    await app.init({
      resizeTo: host,
      background: 0x05060d,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
      preference: "webgl",
    });
    host.appendChild(app.canvas);
    const r = new Renderer(app);
    r.root.addChild(r.starGfx, r.planetLayer, r.fxLayer, r.aimLayer, r.drillLayer, r.comboText);
    app.stage.addChild(r.root);
    r.layout();
    r.seedStars();
    window.addEventListener("resize", () => r.layout());
    return r;
  }

  layout(): void {
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    this.cx = w * 0.5;
    const topHud = h < 500 ? 118 : 124;
    const botHud = h < 500 ? 46 : h > w ? 52 : 40;
    this.cy = topHud + (h - topHud - botHud) * 0.5;
    const padX = Math.min(w, h) < 500 ? 28 : 40;
    const avail = Math.min(w - padX * 2, h - topHud - botHud);
    this.scale = avail / (PLANET_R * 2.35);
    this.comboText.x = this.cx;
    this.comboText.y = this.cy - PLANET_R * this.scale - 18;
    this.planetDirty = true;
    this.seedStars();
  }

  screenToWorld(sx: number, sy: number): { x: number; y: number } {
    return {
      x: (sx - this.cx) / this.scale,
      y: (sy - this.cy) / this.scale,
    };
  }

  consume(events: SimEvent[]): { shake: number; hitstop: number; combo: number } {
    let shake = 0;
    let hitstop = 0;
    let combo = 0;
    for (const ev of events) {
      if (ev.type === "destroy") {
        this.planetDirty = true;
        this.burst(ev.x, ev.y, LAYER_COLOR[ev.layer] ?? 0xffffff, 3, 18);
      } else if (ev.type === "crystal") {
        combo = ev.chain;
        this.planetDirty = true;
        this.burst(ev.x, ev.y, CRYSTAL_COLOR[ev.kind], 8, 42);
        this.addFloat(ev.x, ev.y, `x${ev.chain}`, CRYSTAL_COLOR[ev.kind]);
        shake = Math.max(shake, 2 + ev.chain * 0.35);
        if (ev.chain >= 3) hitstop = Math.max(hitstop, 0.035 + ev.chain * 0.004);
      } else if (ev.type === "explode") {
        this.shocks.push({
          x: ev.x,
          y: ev.y,
          r: 2,
          max: ev.radius,
          life: 0.28,
          color: 0xffd27a,
        });
        if (this.shocks.length > MAX_SHOCKS) this.shocks.shift();
        shake = Math.max(shake, 3.2);
      } else if (ev.type === "bounce") {
        this.burst(ev.x, ev.y, 0x9adfff, 2, 12);
      } else if (ev.type === "split") {
        this.burst(ev.x, ev.y, 0x3cf0ff, 10, 36);
        shake = Math.max(shake, 2.4);
      } else if (ev.type === "boost") {
        this.burst(ev.x, ev.y, 0xb6ff4a, 8, 30);
      } else if (ev.type === "core") {
        this.planetDirty = true;
        this.burst(0, 0, 0xffe08a, 28, 70);
        this.shocks.push({ x: 0, y: 0, r: 4, max: 48, life: 0.5, color: 0xfff1b0 });
        shake = 10;
        hitstop = 0.12;
        this.addFloat(0, 0, "CORE", 0xffe08a);
      }
    }
    this.shake = Math.max(this.shake, shake);
    this.hitstop = Math.max(this.hitstop, hitstop);
    return { shake, hitstop, combo };
  }

  draw(world: World, dt: number): void {
    this.pulse += dt;
    this.shake *= Math.pow(0.04, dt);
    if (this.shake < 0.05) this.shake = 0;
    const ox = (Math.sin(this.pulse * 47) * this.shake) | 0;
    const oy = (Math.cos(this.pulse * 39) * this.shake) | 0;
    this.root.x = ox;
    this.root.y = oy;

    this.drawStars();
    this.drawPlanet(world);
    this.planetDirty = false;
    this.stepFx(dt);
    this.drawFx();
    this.drawDrills(world.drills);
    this.drawAim();
  }

  markPlanetDirty(): void {
    this.planetDirty = true;
  }

  private seedStars(): void {
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    this.stars = [];
    let s = 1337;
    const rnd = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    for (let i = 0; i < 70; i++) {
      this.stars.push({
        x: rnd() * w,
        y: rnd() * h,
        s: 0.6 + rnd() * 1.6,
        a: 0.25 + rnd() * 0.7,
      });
    }
  }

  private drawStars(): void {
    this.starGfx.clear();
    for (const st of this.stars) {
      this.starGfx.circle(st.x, st.y, st.s).fill({ color: 0xb9d7ff, alpha: st.a });
    }
  }

  private drawPlanet(world: World): void {
    const g = this.planetLayer;
    g.clear();
    const sc = this.scale;
    const cx = this.cx;
    const cy = this.cy;

    g.circle(cx, cy, (PLANET_R + 10) * sc).stroke({
      width: 2,
      color: 0x3cf0ff,
      alpha: 0.35,
    });
    g.circle(cx, cy, (PLANET_R + 3) * sc).fill({ color: 0x070b16, alpha: 1 });

    for (const cell of world.planet.cells) {
      this.drawCell(g, cell, cx, cy, sc);
    }

    this.drawCoreGlow(world);
  }

  private drawCoreGlow(world: World): void {
    const g = this.planetLayer;
    const sc = this.scale;
    const pulse = 0.65 + Math.sin(this.pulse * 3.2) * 0.2;
    const coreR = CORE_R * sc;
    if (!world.coreBreached) {
      g.circle(this.cx, this.cy, coreR + 8 * sc).fill({ color: 0xffb020, alpha: 0.12 * pulse });
      g.circle(this.cx, this.cy, coreR).fill({ color: 0xffe08a, alpha: 0.95 });
      g.circle(this.cx, this.cy, coreR * 0.45).fill({ color: 0xffffff, alpha: 0.9 });
    } else {
      g.circle(this.cx, this.cy, coreR + 14 * sc).fill({ color: 0xfff1b0, alpha: 0.28 });
      g.circle(this.cx, this.cy, coreR).fill({ color: 0xffffff, alpha: 1 });
    }
  }

  private drawCell(g: Graphics, cell: Cell, cx: number, cy: number, sc: number): void {
    const pts = sectorPoints(cell, cx, cy, sc);
    if (cell.destroyed) {
      g.poly(pts).fill({ color: 0x0a1020, alpha: 0.95 });
      return;
    }
    const base = LAYER_COLOR[cell.layer] ?? 0xffffff;
    const hpT = cell.hp / cell.maxHp;
    g.poly(pts).fill({ color: base, alpha: 0.28 + hpT * 0.55 });
    g.poly(pts).stroke({ width: 1, color: 0x05060d, alpha: 0.55 });
    if (cell.crystalLive && cell.crystal) {
      const x = cx + cell.cx * sc;
      const y = cy + cell.cy * sc;
      const col = CRYSTAL_COLOR[cell.crystal];
      const s = Math.max(3.2, 4.4 * sc);
      if (cell.crystal === "blast") {
        g.poly([x, y - s, x + s, y, x, y + s, x - s, y]).fill({ color: col, alpha: 1 });
      } else if (cell.crystal === "split") {
        g.poly([x, y - s, x + s, y + s * 0.7, x - s, y + s * 0.7]).fill({ color: col, alpha: 1 });
      } else {
        g.circle(x, y, s * 0.85).fill({ color: col, alpha: 1 });
      }
    }
  }

  private drawDrills(drills: Drill[]): void {
    const g = this.drillLayer;
    g.clear();
    for (const d of drills) {
      if (!d.alive) continue;
      const x = this.cx + d.x * this.scale;
      const y = this.cy + d.y * this.scale;
      const ang = Math.atan2(d.vy, d.vx);
      const s = Math.max(5, 6.5 * this.scale);
      const c = Math.cos(ang);
      const si = Math.sin(ang);
      const tipx = x + c * s * 1.4;
      const tipy = y + si * s * 1.4;
      const lx = x - c * s * 0.7 - si * s * 0.7;
      const ly = y - si * s * 0.7 + c * s * 0.7;
      const rx = x - c * s * 0.7 + si * s * 0.7;
      const ry = y - si * s * 0.7 - c * s * 0.7;
      g.poly([tipx, tipy, lx, ly, rx, ry]).fill({ color: 0xf4ffff, alpha: 1 });
      g.circle(x, y, s * 0.28).fill({ color: 0x3cf0ff, alpha: 1 });
    }
  }

  private drawAim(): void {
    const g = this.aimLayer;
    g.clear();
    if (!this.showAim) return;
    const sc = this.scale;
    const a = this.aimAngle;
    const rimX = this.cx + Math.cos(a) * PLANET_R * sc;
    const rimY = this.cy + Math.sin(a) * PLANET_R * sc;
    const heading = a + Math.PI + this.entryAngle;
    const len = 46 * sc;
    const x2 = rimX + Math.cos(heading) * len;
    const y2 = rimY + Math.sin(heading) * len;
    g.circle(this.cx, this.cy, (PLANET_R + 12) * sc).stroke({
      width: 1,
      color: 0x3cf0ff,
      alpha: 0.25,
    });
    g.moveTo(rimX, rimY).lineTo(x2, y2).stroke({ width: 2, color: 0x3cf0ff, alpha: 0.95 });
    g.circle(rimX, rimY, 6).fill({ color: 0x3cf0ff, alpha: 1 });
    g.circle(rimX, rimY, 11).stroke({ width: 2, color: 0xffffff, alpha: 0.7 });
    const ghostR = PLANET_R + 16;
    g.circle(
      this.cx + Math.cos(a) * ghostR * sc,
      this.cy + Math.sin(a) * ghostR * sc,
      5,
    ).fill({ color: 0xffffff, alpha: 0.9 });
  }

  private burst(x: number, y: number, color: number, n: number, speed: number): void {
    for (let i = 0; i < n; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.35 + Math.random() * 0.8);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.28 + Math.random() * 0.25,
        max: 0.5,
        color,
        size: 1.2 + Math.random() * 2.2,
      });
    }
  }

  private addFloat(x: number, y: number, text: string, color: number): void {
    if (this.floats.length >= MAX_FLOATS) this.floats.shift();
    this.floats.push({ x, y, text, life: 0.7, color });
  }

  private stepFx(dt: number): void {
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const s of this.shocks) {
      s.life -= dt;
      s.r += (s.max - s.r) * Math.min(1, dt * 8);
    }
    this.shocks = this.shocks.filter((s) => s.life > 0);
    for (const f of this.floats) {
      f.life -= dt;
      f.y -= 18 * dt;
    }
    this.floats = this.floats.filter((f) => f.life > 0);
  }

  private drawFx(): void {
    const g = this.fxLayer;
    g.clear();
    const sc = this.scale;
    for (const s of this.shocks) {
      g.circle(this.cx + s.x * sc, this.cy + s.y * sc, s.r * sc).stroke({
        width: 2,
        color: s.color,
        alpha: Math.max(0, s.life * 3),
      });
    }
    for (const p of this.particles) {
      g.circle(this.cx + p.x * sc, this.cy + p.y * sc, p.size).fill({
        color: p.color,
        alpha: Math.max(0, p.life / p.max),
      });
    }
    // floating combo ticks drawn as small sparks; HUD combo handles the big number
    for (const f of this.floats) {
      g.circle(this.cx + f.x * sc, this.cy + f.y * sc, 2.2).fill({
        color: f.color,
        alpha: Math.max(0, f.life),
      });
    }
  }
}

function sectorPoints(cell: Cell, cx: number, cy: number, sc: number): number[] {
  const steps = 3;
  const pts: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = cell.a0 + ((cell.a1 - cell.a0) * i) / steps;
    pts.push(cx + Math.cos(a) * cell.outerR * sc, cy + Math.sin(a) * cell.outerR * sc);
  }
  for (let i = steps; i >= 0; i--) {
    const a = cell.a0 + ((cell.a1 - cell.a0) * i) / steps;
    pts.push(cx + Math.cos(a) * cell.innerR * sc, cy + Math.sin(a) * cell.innerR * sc);
  }
  return pts;
}
