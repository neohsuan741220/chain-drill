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

export const LAYER_HP: Record<"crust" | "dense" | "mantle", number> = {
  crust: 6,
  dense: 150,
  mantle: 160,
};

export const LAYER_MINERALS: Record<"crust" | "dense" | "mantle", number> = {
  crust: 1,
  dense: 3,
  mantle: 7,
};
