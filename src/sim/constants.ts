export const TICK_HZ = 120;
export const TICK_DT = 1 / TICK_HZ;

export const PLANET_R = 100;
export const CORE_R = 13;
export const RINGS = 22;
export const SECTORS = 48;
export const RING_W = (PLANET_R - CORE_R) / RINGS;

export const DRILL_R = 2.6;
export const DRILL_START_ENERGY = 100;
export const DRILL_START_SPEED = 42;
export const DRILL_START_PEN = 18;
export const GRAVITY = 34;
export const ENERGY_DRAIN = 7;
export const MAX_DRILLS = 7;
export const MAX_RUN_TICKS = TICK_HZ * 42;

export const BLAST_RADIUS = 17.5;
export const SPLIT_ANGLE = 0.48;

/** Chips hit STUCK_CHIP_MULT times harder once a drill has cut nothing for this long. */
export const STUCK_TICKS = TICK_HZ * 1.5;
export const STUCK_CHIP_MULT = 3;

/** Core shield: worn down by chain links anywhere, or by drills ramming it. */
export const SHIELD_HP = 130;
/** Link n of a chain deals n times this, so one long chain beats many short ones. */
export const SHIELD_LINK_DAMAGE = 2;
/** A drill shatters on a live shield, dealing its penetration times this. */
export const SHIELD_RAM_DAMAGE = 0.5;
export const CORE_CONTACT_R = CORE_R + 5.5;

export const LAYER_HP: Record<"crust" | "dense" | "mantle", number> = {
  crust: 6,
  dense: 80,
  mantle: 90,
};

export const LAYER_MINERALS: Record<"crust" | "dense" | "mantle", number> = {
  crust: 1,
  dense: 3,
  mantle: 7,
};
