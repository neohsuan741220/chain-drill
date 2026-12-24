import "./style.css";
import { GameAudio } from "./audio";
import { Renderer } from "./render";
import { TICK_DT } from "./sim/constants";
import { World } from "./sim/world";

type Phase = "aim" | "run" | "summary";

const DEFAULT_SEED = 2048;

function $(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el;
}

function readSeed(): number {
  const q = new URLSearchParams(location.search).get("seed");
  const n = q ? Number(q) : DEFAULT_SEED;
  return Number.isFinite(n) ? n >>> 0 : DEFAULT_SEED;
}

async function boot(): Promise<void> {
  const stage = $("stage");
  const renderer = await Renderer.create(stage);
  const audio = new GameAudio();

  let seed = readSeed();
  let world = new World(seed);
  let phase: Phase = "aim";
  let acc = 0;
  let last = performance.now();
  let comboTimer = 0;
  let firstDrop = true;
  let pointerDown = false;

  const seedVal = $("seed-val");
  const muteBtn = $("mute-btn") as HTMLButtonElement;
  const hint = $("hint");
  const comboEl = $("combo");
  const summary = $("summary");
  const legend = $("legend");

  const syncSeed = () => {
    seedVal.textContent = String(seed);
    const url = new URL(location.href);
    url.searchParams.set("seed", String(seed));
    history.replaceState(null, "", url);
  };

  const setPhase = (next: Phase) => {
    phase = next;
    renderer.showAim = next === "aim";
    summary.hidden = next !== "summary";
    legend.style.visibility = next === "aim" ? "visible" : "hidden";
    hint.classList.toggle("hidden", next !== "aim" || !firstDrop);
  };

  const refreshHud = () => {
    $("stat-minerals").textContent = String(world.minerals);
    $("stat-chain").textContent = String(world.bestChain);
    $("stat-depth").textContent = `${Math.round(world.depthPct())}%`;
    const energy = world.drills.reduce((m, d) => Math.max(m, d.alive ? d.energy : 0), 0);
    $("stat-energy").textContent = String(Math.max(0, Math.round(world.launched ? energy : 100)));
  };

  const showSummary = () => {
    const r = world.result();
    $("sum-kicker").textContent = r.coreBreached ? "PLANET CRACKED" : "RUN COMPLETE";
    $("sum-title").textContent = r.coreBreached ? "Core Breached" : "Core Intact";
    $("sum-minerals").textContent = String(r.minerals);
    $("sum-chain").textContent = String(r.bestChain);
    $("sum-depth").textContent = `${Math.round(r.depthPct)}%`;
    $("sum-core").textContent = r.coreBreached ? "BREACHED" : "INTACT";
    setPhase("summary");
    audio.end();
  };

  const newPlanet = (nextSeed: number) => {
    seed = nextSeed >>> 0;
    world = new World(seed);
    renderer.markPlanetDirty();
    renderer.showAim = true;
    syncSeed();
    setPhase("aim");
    refreshHud();
  };

  const dropAgain = () => {
    world = new World(seed);
    renderer.markPlanetDirty();
    setPhase("aim");
    refreshHud();
  };

  const launch = () => {
    if (phase !== "aim") return;
    audio.unlock();
    world.launch({ dropAngle: renderer.aimAngle, entryAngle: renderer.entryAngle });
    audio.drop();
    firstDrop = false;
    setPhase("run");
    acc = 0;
  };

  const updateAimFromPointer = (clientX: number, clientY: number) => {
    const rect = renderer.app.canvas.getBoundingClientRect();
    const sx = ((clientX - rect.left) / rect.width) * renderer.app.screen.width;
    const sy = ((clientY - rect.top) / rect.height) * renderer.app.screen.height;
    const w = renderer.screenToWorld(sx, sy);
    renderer.aimAngle = Math.atan2(w.y, w.x);
    const radial = Math.hypot(w.x, w.y);
    const tangent = -Math.sin(renderer.aimAngle) * w.x + Math.cos(renderer.aimAngle) * w.y;
    renderer.entryAngle = Math.max(-0.55, Math.min(0.55, (tangent / Math.max(40, radial)) * 1.4));
  };

  const unlockAudio = () => {
    audio.unlock();
    audio.resumeIfNeeded();
  };

  window.addEventListener("pointerdown", unlockAudio, { passive: true });
  window.addEventListener("touchend", unlockAudio, { passive: true });
  window.addEventListener("keydown", unlockAudio);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) audio.resumeIfNeeded();
  });
  window.addEventListener("pageshow", () => audio.resumeIfNeeded());
  window.addEventListener("focus", () => audio.resumeIfNeeded());

  renderer.app.canvas.addEventListener("pointermove", (e) => {
    if (phase !== "aim") return;
    updateAimFromPointer(e.clientX, e.clientY);
  });
  renderer.app.canvas.addEventListener("pointerdown", (e) => {
    if (phase !== "aim") return;
    pointerDown = true;
    updateAimFromPointer(e.clientX, e.clientY);
    renderer.app.canvas.setPointerCapture(e.pointerId);
  });
  renderer.app.canvas.addEventListener("pointerup", (e) => {
    if (!pointerDown) return;
    pointerDown = false;
    if (phase !== "aim") return;
    updateAimFromPointer(e.clientX, e.clientY);
    launch();
  });

  $("seed-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    if (phase === "run") return;
    newPlanet(seed + 1);
  });
  muteBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    audio.setMuted(!audio.muted);
    muteBtn.textContent = audio.muted ? "SOUND OFF" : "SOUND ON";
    muteBtn.setAttribute("aria-pressed", audio.muted ? "true" : "false");
  });
  $("btn-again").addEventListener("click", (e) => {
    e.stopPropagation();
    dropAgain();
  });
  $("btn-new").addEventListener("click", (e) => {
    e.stopPropagation();
    newPlanet(seed + 1);
  });

  window.addEventListener("keydown", (e) => {
    if (e.code === "Space") {
      e.preventDefault();
      if (phase === "aim") launch();
      else if (phase === "summary") dropAgain();
    } else if (e.key === "m" || e.key === "M") {
      muteBtn.click();
    } else if (e.key === "n" || e.key === "N") {
      if (phase !== "run") newPlanet(seed + 1);
    } else if (e.key === "r" || e.key === "R") {
      if (phase === "summary") dropAgain();
    }
  });

  syncSeed();
  setPhase("aim");
  refreshHud();
  updateAimFromPointer(window.innerWidth * 0.72, window.innerHeight * 0.5);

  const loop = (now: number) => {
    const rawDt = Math.min(0.05, (now - last) / 1000);
    last = now;
    let dt = rawDt;
    if (renderer.hitstop > 0) {
      renderer.hitstop -= rawDt;
      dt = 0;
    }

    if (phase === "run") {
      acc += dt;
      while (acc >= TICK_DT) {
        world.tick();
        const fx = renderer.consume(world.events);
        for (const ev of world.events) {
          if (ev.type === "crystal") audio.crystal(ev.chain, ev.kind);
          else if (ev.type === "destroy") audio.destroy(ev.layer === "mantle" ? 3 : ev.layer === "dense" ? 2 : 1);
          else if (ev.type === "bounce") audio.bounce();
          else if (ev.type === "split") audio.split();
          else if (ev.type === "boost") audio.boost();
          else if (ev.type === "core") audio.core();
        }
        if (fx.combo > 0) {
          comboEl.hidden = false;
          comboEl.textContent = `CHAIN x${fx.combo}`;
          comboTimer = 0.55;
        }
        acc -= TICK_DT;
        if (world.ended) {
          acc = 0;
          showSummary();
          break;
        }
      }
      refreshHud();
    }

    if (comboTimer > 0) {
      comboTimer -= rawDt;
      if (comboTimer <= 0) comboEl.hidden = true;
    }

    renderer.draw(world, rawDt);
    requestAnimationFrame(loop);
  };

  requestAnimationFrame(loop);

  (window as unknown as { __CHAIN_DRILL__?: unknown }).__CHAIN_DRILL__ = {
    getWorld: () => world,
    getPhase: () => phase,
    launchAt: (dropAngle: number, entryAngle = 0) => {
      renderer.aimAngle = dropAngle;
      renderer.entryAngle = entryAngle;
      if (phase !== "aim") dropAgain();
      launch();
    },
    dropAgain,
    newPlanet,
  };
}

boot().catch((err) => {
  console.error(err);
});
