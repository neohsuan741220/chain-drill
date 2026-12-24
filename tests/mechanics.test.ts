import { describe, expect, it } from 'vitest';
import { World } from '../src/sim/world';
import { CORE_CONTACT_R, DRILL_START_PEN, MAX_DRILLS, SECTORS, SHIELD_HP, SHIELD_LINK_DAMAGE, SHIELD_RAM_DAMAGE } from '../src/sim/constants';

function emptyWorld(seed = 1) {
  const w = new World(seed);
  for (const c of w.planet.cells) {
    c.crystalLive = false;
    c.crystal = null;
    c.destroyed = true;
    c.hp = 0;
  }
  w.launch({ dropAngle: Math.PI / SECTORS, entryAngle: 0 });
  return w;
}

describe('drill mechanics', () => {
  it('returns outward dense-layer bounces inward within one second on 24 seeds', () => {
    for (let seed = 1; seed <= 24; seed++) {
      const w = new World(seed);
      for (const c of w.planet.cells) { c.crystalLive = false; c.crystal = null; }
      w.launch({ dropAngle: (seed + 0.5) * Math.PI * 2 / SECTORS, entryAngle: 0 });
      const d = w.drills[0]!;
      let bounced = false;
      for (let i = 0; i < 600; i++) {
        w.tick();
        if (w.events.some(e => e.type === 'bounce') && d.x * d.vx + d.y * d.vy > 0) {
          bounced = true;
          break;
        }
      }
      expect(bounced).toBe(true);
      const radius = Math.hypot(d.x, d.y);
      let returned = false;
      for (let i = 0; i < 120; i++) {
        w.tick();
        expect(Math.hypot(d.x, d.y) - radius).toBeLessThan(12);
        if (d.x * d.vx + d.y * d.vy < 0) { returned = true; break; }
      }
      expect(returned).toBe(true);
    }
  });

  it('detonates linked crystals eight ticks apart and drains fuses after a breach', () => {
    const w = emptyWorld();
    w.shield = 0;
    // Ring 2 breaches remotely; the two next links must still finish afterwards.
    const cells = [2, 6, 10].map(r => w.planet.cells[r * SECTORS]!);
    for (const c of cells) { c.crystal = 'blast'; c.crystalLive = true; }
    const first = cells[0]!;
    const d = w.drills[0]!;
    d.x = first.cx; d.y = first.cy; d.vx = 0; d.vy = 0;
    const ticks: number[] = [];
    let cores = 0;
    while (!w.ended && w.ticks < 100) {
      w.tick();
      for (const e of w.events) {
        if (e.type === 'crystal') ticks.push(w.ticks);
        if (e.type === 'core') cores++;
      }
    }
    expect(ticks).toEqual([1, 9, 17]);
    expect(cores).toBe(1);
    expect(w.ended).toBe(true);
    expect(w.ticks).toBe(17);
  });

  it('splits repeatedly after cooldown, respects the cap, and rewards capped splits with energy', () => {
    const w = emptyWorld();
    const d = w.drills[0]!;
    for (let n = 0; n < 5; n++) {
      const c = w.planet.cells[(18 - n) * SECTORS]!;
      c.crystal = 'split'; c.crystalLive = true;
      d.x = c.cx; d.y = c.cy; d.vx = 0; d.vy = 0;
      w.tick();
      expect(w.drills.filter(x => x.alive).length).toBeLessThanOrEqual(MAX_DRILLS);
      expect(w.events.some(e => e.type === (n < 3 ? 'split' : 'boost'))).toBe(true);
      for (let i = 0; i < 30; i++) {
        for (const drill of w.drills) { drill.x = 85; drill.y = 0; drill.vx = 0; drill.vy = 0; }
        w.tick();
      }
    }
    expect(w.drills.length).toBe(7);
  });
  it('rewards a Split during cooldown without creating more drills', () => {
    const w = emptyWorld();
    const d = w.drills[0]!;
    for (const ring of [18, 17]) {
      const c = w.planet.cells[ring * SECTORS]!;
      c.crystal = 'split'; c.crystalLive = true;
      d.x = c.cx; d.y = c.cy; d.vx = 0; d.vy = 0;
      w.tick();
    }
    expect(w.drills).toHaveLength(3);
    expect(w.events.some(e => e.type === 'boost')).toBe(true);
  });

  it('keeps pending detonations after the last drill expires', () => {
    const w = emptyWorld();
    const cells = [10, 14, 18].map(r => w.planet.cells[r * SECTORS]!);
    for (const c of cells) { c.crystal = 'blast'; c.crystalLive = true; }
    const d = w.drills[0]!;
    d.x = cells[0]!.cx; d.y = cells[0]!.cy; d.vx = 0; d.vy = 0;
    w.tick();
    d.energy = 0;
    const ticks = [w.ticks];
    while (!w.ended && w.ticks < 100) {
      w.tick();
      for (const e of w.events) if (e.type === 'crystal') ticks.push(w.ticks);
    }
    expect(ticks).toEqual([1, 9, 17]);
    expect(w.ended).toBe(true);
  });

  it('touching a fused crystal fires it immediately, only once', () => {
    const w = emptyWorld();
    const cells = [10, 14].map(r => w.planet.cells[r * SECTORS]!);
    for (const c of cells) { c.crystal = 'blast'; c.crystalLive = true; }
    const d = w.drills[0]!;
    d.x = cells[0]!.cx; d.y = cells[0]!.cy; d.vx = 0; d.vy = 0;
    w.tick();
    d.x = cells[1]!.cx; d.y = cells[1]!.cy; d.vx = 0; d.vy = 0;
    w.tick();
    expect(w.events.filter(e => e.type === 'crystal')).toHaveLength(1);
    d.energy = 0;
    w.tick();
    expect(w.events.filter(e => e.type === 'crystal')).toHaveLength(0);
    expect(w.ended).toBe(true);
    expect(w.bestChain).toBe(2);
  });

  it('cannot tunnel to the core without cutting through the walls', () => {
    // 128 / 0.5206 used to ride a sector edge to the core with four cells destroyed.
    const w = new World(128);
    w.launch({ dropAngle: 0.5206, entryAngle: 0 });
    while (!w.ended && w.maxDepth < 80) w.tick();
    expect(w.result().destroyed).toBeGreaterThan(12);
  });

  it('shatters a drill on a live shield without breaching', () => {
    const w = emptyWorld();
    const d = w.drills[0]!;
    d.x = CORE_CONTACT_R - 0.5; d.y = 0; d.vx = 0; d.vy = 0;
    w.tick();
    expect(d.alive).toBe(false);
    expect(w.shield).toBe(SHIELD_HP - DRILL_START_PEN * SHIELD_RAM_DAMAGE);
    expect(w.coreBreached).toBe(false);
    expect(w.ended).toBe(true);
  });

  it('breaches when a ram finishes the shield or the shield is already down', () => {
    for (const shield of [0, 1]) {
      const w = emptyWorld();
      w.shield = shield;
      const d = w.drills[0]!;
      d.x = CORE_CONTACT_R - 0.5; d.y = 0; d.vx = 0; d.vy = 0;
      w.tick();
      expect(w.shield).toBe(0);
      expect(w.coreBreached).toBe(true);
    }
  });

  it('chain links damage the shield by position, and blasts cannot breach through it', () => {
    const w = emptyWorld();
    const cells = [2, 6, 10].map(r => w.planet.cells[r * SECTORS]!);
    for (const c of cells) { c.crystal = 'blast'; c.crystalLive = true; }
    const d = w.drills[0]!;
    d.x = cells[0]!.cx; d.y = cells[0]!.cy; d.vx = 0; d.vy = 0;
    w.tick();
    d.energy = 0;
    while (!w.ended) w.tick();
    expect(w.bestChain).toBe(3);
    expect(w.shield).toBe(SHIELD_HP - (1 + 2 + 3) * SHIELD_LINK_DAMAGE);
    expect(w.coreBreached).toBe(false);
  });

});
