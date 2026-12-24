# Chain Drill

Greybox prototype of **Chain Drill**: drop one drill, trigger chain explosions, crack the planet core.

## Play

```bash
npm install
npm run dev
```

- Move the pointer or finger around the planet to aim.
- Tap, click, or press Space to drop the drill.
- **Blast** crystals explode and chain. **Split** crystals fork the drill. **Boost** crystals restore energy and punch deeper.
- The core is **shielded**. Every chain link damages the shield, and later links hit harder. A drill that reaches a live shield shatters for a little damage. Break the shield, then reach the core to breach it.
- After a run, **Drop Again** keeps the same planet seed. **New Planet** rolls the next seed.

## Scripts

- `npm run build` — typecheck and production build (`base: './'` for static hosting)
- `npm test` — determinism (60 / 144 / 165 Hz) and aimed-vs-random strategy checks
- `npm run test:e2e` — Playwright smoke on desktop, 800×450, and mobile viewports

## Architecture

The simulation (`src/sim`) is a seeded, fixed 120 Hz world. The renderer only reads state and never feeds display refresh rate back into physics, so the same seed and drop angle resolve identically at 60, 144, or 165 Hz.
