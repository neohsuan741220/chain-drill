import { Application, Container, Graphics, Text, TextStyle } from "pixi.js";
import { CORE_R, PLANET_R } from "./sim/constants";
import type { Cell, CrystalKind, Drill, SimEvent } from "./sim/types";
import type { World } from "./sim/world";

const MAX_PARTICLES = 180;
const MAX_SHOCKS = 18;
const MAX_FLOATS = 5;
const SHIELD_R = CORE_R + 3.6;
const SHIELD_PLATES = 12;

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: number;
  size: number;
  priority: boolean;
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
  crust: 0x155270,
  dense: 0x562094,
  mantle: 0x781732,
  core: 0xffe08a,
};

const CRYSTAL_COLOR: Record<CrystalKind, number> = {
  blast: 0xffa43c,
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
  readonly coreLayer = new Graphics();
  private floatTexts: Text[] = [];
  private trails = new Map<number, { x: number; y: number }[]>();
  private flash = 0;
  private freeze = 0;
  private hitstopBudget = 0.25;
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
  private shieldHit = 0;
  private planetRevision = -1;

  private constructor(app: Application) {
    this.app = app;
    for (let i = 0; i < MAX_FLOATS; i++) {
      const text = new Text({ text: '', style: new TextStyle({
        fontFamily: 'Segoe UI, sans-serif', fontSize: 14, fontWeight: '800',
        fill: 0xffffff, stroke: { color: 0x05060d, width: 4 },
      }) });
      text.anchor.set(0.5);
      text.visible = false;
      this.floatTexts.push(text);
    }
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
    r.root.addChild(r.starGfx, r.planetLayer, r.coreLayer, r.aimLayer, r.drillLayer, r.fxLayer, ...r.floatTexts);
    app.stage.addChild(r.root);
    r.layout();
    app.renderer.on("resize", () => r.layout());
    return r;
  }

  layout(): void {
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    const hud = document.getElementById('hud');
    const style = hud ? getComputedStyle(hud) : null;
    const left = parseFloat(style?.paddingLeft ?? '10');
    const right = parseFloat(style?.paddingRight ?? '10');
    const top = parseFloat(style?.paddingTop ?? '8');
    const bottom = parseFloat(style?.paddingBottom ?? '8');
    this.cx = (w + left - right) * 0.5;
    const landscape = w > h;
    const topHud = (landscape ? 55 : 140) + top - 8;
    const botHud = 32 + bottom - 8;
    const avail = Math.min(w - left - right - 8, h - topHud - botHud);
    this.scale = avail / (PLANET_R * 2.16);
    this.cy = landscape ? topHud + (h - topHud - botHud) * 0.5 : topHud + avail * 0.5 + Math.min(60, (h - topHud - botHud - avail) * 0.25);
    const legend = document.getElementById('legend');
    if (legend) legend.style.top = `${this.cy + PLANET_R * this.scale + 20}px`;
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
        this.burst(ev.x, ev.y, CRYSTAL_COLOR[ev.kind], 8, 42, true);
        this.addFloat(ev.x, ev.y, `+${ev.minerals}  x${ev.chain}`, CRYSTAL_COLOR[ev.kind]);
        shake = Math.max(shake, Math.min(12, 1 + ev.chain * 1.1));
        if (ev.chain >= 2) hitstop = Math.max(hitstop, Math.min(0.09, 0.025 + (ev.chain - 2) * 0.009));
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
      } else if (ev.type === "shield") {
        this.shieldHit = 0.25;
        if (ev.ram) this.burst(ev.x, ev.y, 0x9adfff, 10, 40, true);
        if (ev.broken) {
          this.burst(0, 0, 0x9adfff, 24, 70, true);
          this.shocks.push({ x: 0, y: 0, r: SHIELD_R, max: 40, life: 0.5, color: 0x9adfff });
          this.addFloat(0, 0, "SHIELD DOWN", 0x9adfff);
          shake = Math.max(shake, 5);
        }
      } else if (ev.type === "core") {
        this.planetDirty = true;
        this.burst(0, 0, 0xffe08a, 48, 130, true);
        this.flash = 0.3;
        this.freeze = 0.15;
        this.shocks.push({ x: 0, y: 0, r: 4, max: 110, life: 1.2, color: 0xffffff });
        this.shocks.push({ x: 0, y: 0, r: 4, max: 72, life: 0.9, color: 0xfff1b0 });
        shake = 10;
        hitstop = 0.12;
        this.addFloat(0, 0, "CORE", 0xffe08a);
      }
    }
    while (this.shocks.length > MAX_SHOCKS) this.shocks.shift();
    this.shake = Math.max(this.shake, shake);
    const allowed = Math.min(hitstop, this.hitstopBudget);
    this.hitstopBudget -= allowed;
    this.hitstop = Math.max(this.hitstop, allowed);
    return { shake, hitstop, combo };
  }

  draw(world: World, dt: number): void {
    this.pulse += dt;
    this.hitstopBudget = Math.min(0.25, this.hitstopBudget + dt * 0.25);
    this.freeze = Math.max(0, this.freeze - dt);
    this.shieldHit = Math.max(0, this.shieldHit - dt);
    this.shake *= Math.pow(0.04, dt);
    if (this.shake < 0.05) this.shake = 0;
    const ox = Math.sin(this.pulse * 47) * this.shake;
    const oy = Math.cos(this.pulse * 39) * this.shake;
    this.root.x = ox;
    this.root.y = oy;

    if (this.planetDirty || this.planetRevision !== world.planetRevision) {
      this.drawPlanet(world);
      this.planetRevision = world.planetRevision;
    }
    this.drawCoreGlow(world);
    this.planetDirty = false;
    if (this.freeze <= 0) this.stepFx(dt);
    this.drawFx();
    this.drawDrills(world.drills);
    this.drawAim();
  }

  resetEffects(): void {
    this.particles = [];
    this.shocks = [];
    this.floats = [];
    this.trails.clear();
    this.hitstop = this.shake = this.flash = this.freeze = this.shieldHit = 0;
    this.hitstopBudget = 0.25;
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
    this.drawStars();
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

    for (const radius of [13, 41, 68, 100]) {
      g.circle(cx, cy, radius * sc).stroke({ width: 1.2, color: radius > 60 ? 0x3cf0ff : 0xc85bff, alpha: 0.38 });
    }
    for (const cell of world.planet.cells) this.drawCrystal(g, cell, cx, cy, sc);
  }

  private drawCoreGlow(world: World): void {
    const g = this.coreLayer;
    g.clear();
    const sc = this.scale;
    const pulse = 0.65 + Math.sin(this.pulse * 3.2) * 0.2;
    const coreR = CORE_R * sc;
    g.circle(this.cx, this.cy, coreR + 4 * sc).fill({ color: 0x05060d });
    if (!world.coreBreached) {
      g.circle(this.cx, this.cy, coreR + 8 * sc).fill({ color: 0xffb020, alpha: 0.3 * pulse });
      g.circle(this.cx, this.cy, coreR).fill({ color: 0xffe08a, alpha: 0.95 });
      g.circle(this.cx, this.cy, coreR * 0.45).fill({ color: 0xffffff, alpha: 0.9 });
      this.drawShield(g, world.shieldPct(), sc);
    } else {
      g.circle(this.cx, this.cy, coreR + 14 * sc).fill({ color: 0xfff1b0, alpha: 0.28 });
      g.circle(this.cx, this.cy, coreR).fill({ color: 0xffffff, alpha: 1 });
    }
  }

  /** One arc per remaining plate; the last plate only goes when the shield breaks. */
  private drawShield(g: Graphics, pct: number, sc: number): void {
    const plates = Math.ceil((pct / 100) * SHIELD_PLATES);
    const step = (Math.PI * 2) / SHIELD_PLATES;
    const color = this.shieldHit > 0 ? 0xffffff : 0x9adfff;
    for (let i = 0; i < SHIELD_PLATES; i++) {
      const a0 = i * step - Math.PI / 2 + 0.05;
      const a1 = a0 + step - 0.1;
      const r = SHIELD_R * sc;
      g.moveTo(this.cx + Math.cos(a0) * r, this.cy + Math.sin(a0) * r)
        .arc(this.cx, this.cy, r, a0, a1)
        .stroke({ width: Math.max(3, 2.4 * sc), color, alpha: i < plates ? 0.95 : 0.12 });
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
    g.poly(pts).fill({ color: base, alpha: 0.28 + hpT * 0.40 });
    g.poly(pts).stroke({ width: 1, color: 0x05060d, alpha: 0.36 });
  }

  private drawCrystal(g: Graphics, cell: Cell, cx: number, cy: number, sc: number): void {
    if (cell.crystalLive && cell.crystal) {
      const x = cx + cell.cx * sc;
      const y = cy + cell.cy * sc;
      const col = CRYSTAL_COLOR[cell.crystal];
      const s = Math.max(7, 4.6 * sc);
      g.circle(x, y, s * 1.6).fill({ color: col, alpha: 0.16 });
      g.circle(x, y, s * 1.15).fill({ color: 0x05060d, alpha: 0.95 });
      if (cell.crystal === "blast") {
        g.poly([x, y - s, x + s, y, x, y + s, x - s, y]).fill({ color: col, alpha: 1 });
      } else if (cell.crystal === "split") {
        g.poly([x, y - s, x + s, y + s * 0.7, x - s, y + s * 0.7]).fill({ color: col, alpha: 1 });
      } else {
        g.poly([x, y-s, x+s*0.8, y-s*0.4, x+s*0.8, y+s*0.4, x, y+s, x-s*0.8, y+s*0.4, x-s*0.8, y-s*0.4]).fill({ color: col });
      }
      g.circle(x, y, s * 0.24).fill({ color: 0xffffff });
    }
  }

  private drawDrills(drills: Drill[]): void {
    const g = this.drillLayer;
    g.clear();
    for (const d of drills) {
      if (!d.alive) continue;
      const x = this.cx + d.x * this.scale;
      const y = this.cy + d.y * this.scale;
      const trail = this.trails.get(d.id) ?? [];
      trail.push({ x: d.x, y: d.y });
      if (trail.length > 10) trail.shift();
      this.trails.set(d.id, trail);
      for (let i = 1; i < trail.length; i++) {
        const prev = trail[i - 1]!; const point = trail[i]!;
        g.moveTo(this.cx + prev.x * this.scale, this.cy + prev.y * this.scale)
          .lineTo(this.cx + point.x * this.scale, this.cy + point.y * this.scale)
          .stroke({ width: 1 + i * 0.5, color: 0x3cf0ff, alpha: i / trail.length * 0.65 });
      }
      g.circle(x, y, 10 * this.scale).fill({ color: d.energy < 25 ? 0xffa43c : 0x3cf0ff, alpha: 0.15 });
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
    const len = (PLANET_R - CORE_R) * sc;
    const x2 = rimX + Math.cos(heading) * len;
    const y2 = rimY + Math.sin(heading) * len;
    g.circle(this.cx, this.cy, (PLANET_R + 12) * sc).stroke({
      width: 1,
      color: 0x3cf0ff,
      alpha: 0.25,
    });
    g.moveTo(rimX, rimY).lineTo(x2, y2).stroke({ width: 12 * sc, color: 0x3cf0ff, alpha: 0.08 });
    g.moveTo(rimX, rimY).lineTo(x2, y2).stroke({ width: 2, color: 0x3cf0ff, alpha: 0.95 });
    g.circle(rimX, rimY, 6).fill({ color: 0x3cf0ff, alpha: 1 });
    g.circle(rimX, rimY, 11).stroke({ width: 2, color: 0xffffff, alpha: 0.7 });
    const ghostR = PLANET_R + 8;
    const gx = this.cx + Math.cos(a) * ghostR * sc;
    const gy = this.cy + Math.sin(a) * ghostR * sc;
    const c = Math.cos(heading), sn = Math.sin(heading), size = 6 * sc;
    g.poly([gx + c * size, gy + sn * size, gx - c * size - sn * size * .6, gy - sn * size + c * size * .6,
      gx - c * size + sn * size * .6, gy - sn * size - c * size * .6]).fill({ color: 0xffffff });
  }

  private burst(x: number, y: number, color: number, n: number, speed: number, priority = false): void {
    for (let i = 0; i < n; i++) {
      if (this.particles.length >= MAX_PARTICLES) {
        const disposable = this.particles.findIndex(p => !p.priority);
        if (disposable >= 0) this.particles.splice(disposable, 1);
        else if (priority) this.particles.shift();
        else return;
      }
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
        priority,
        size: 1.2 + Math.random() * 2.2,
      });
    }
  }

  private addFloat(x: number, y: number, text: string, color: number): void {
    if (this.floats.length >= MAX_FLOATS) this.floats.shift();
    this.floats.push({ x, y, text, life: 0.7, color });
  }

  private stepFx(dt: number): void {
    this.flash = Math.max(0, this.flash - dt);
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.96, dt * 60);
      p.vy *= Math.pow(0.96, dt * 60);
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
      g.circle(this.cx + s.x * sc, this.cy + s.y * sc, s.r * sc * 0.65).fill({ color: s.color, alpha: Math.min(0.28, s.life * 0.5) });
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
    let previousBottom = -Infinity;
    for (let i = 0; i < this.floatTexts.length; i++) {
      const text = this.floatTexts[i]!;
      const f = this.floats[i];
      text.visible = !!f;
      if (!f) continue;
      text.text = f.text;
      text.style.fill = f.color;
      const x = Math.max(text.width / 2 + 8, Math.min(this.app.screen.width - text.width / 2 - 8, this.cx + f.x * sc));
      const bottomLimit = this.app.screen.height - 40 - (this.floats.length - 1 - i) * (text.height + 4);
      const y = Math.min(bottomLimit, Math.max(100 + i * (text.height + 4), this.cy + f.y * sc, previousBottom + text.height / 2 + 4));
      text.position.set(x, y);
      previousBottom = y + text.height / 2;
      text.alpha = Math.min(1, f.life * 3);
    }
    if (this.flash > 0) g.rect(0, 0, this.app.screen.width, this.app.screen.height).fill({ color: 0xffffff, alpha: this.flash * 1.4 });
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
