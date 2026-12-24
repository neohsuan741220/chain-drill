import "./style.css";
import { GameAudio } from "./audio";
import { Renderer } from "./render";
import { FixedStepper } from "./sim/stepper";
import { readBest, readSetting, saveSetting } from "./storage";
import { World } from "./sim/world";

type Phase = "aim" | "run" | "climax" | "summary";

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
  const stepper = new FixedStepper();
  let climaxRemaining = 0;
  let last = performance.now();
  let comboTimer = 0;
  let firstDrop = true;
  let activePointer: number | null = null;

  const seedVal = $("seed-val");
  const muteBtn = $("mute-btn") as HTMLButtonElement;
  const hint = $("hint");
  const comboEl = $("combo");
  const summary = $("summary");
  const legend = $("legend");

  const syncSeed = () => {
    seedVal.textContent = ["Aster", "Ember", "Vesper", "Nova", "Cinder"][seed % 5] + " " + (1 + Math.floor(seed / 5) % 99);
    const url = new URL(location.href);
    url.searchParams.set("seed", String(seed));
    history.replaceState(null, "", url);
  };

  const setPhase = (next: Phase) => {
    phase = next;
    renderer.showAim = next === "aim";
    summary.hidden = next !== "summary";
    legend.style.opacity = next === "aim" ? "1" : "0.55";
    document.body.dataset.phase = next;
    $("seed-btn").toggleAttribute("disabled", next === "run" || next === "climax");
    hint.classList.toggle("hidden", next !== "aim" || !firstDrop);
  };

  const refreshHud = () => {
    $("stat-minerals").textContent = String(world.minerals);
    $("stat-chain").textContent = String(world.bestChain);
    $("stat-depth").textContent = `${Math.round(world.coreBreached ? 100 : world.depthPct())}%`;
    const energy = world.drills.reduce((m, d) => Math.max(m, d.alive ? d.energy : 0), 0);
    $("stat-energy").textContent = String(Math.max(0, Math.round(world.launched ? energy : 100)));
  };

  const showSummary = () => {
    const r = world.result();
    $("sum-kicker").textContent = r.coreBreached ? "PLANET CRACKED" : "RUN COMPLETE";
    $("sum-title").textContent = r.coreBreached ? "Core Breached" : r.shieldPct > 0 ? `Shield Held · ${Math.ceil(r.shieldPct)}% Left` : "Shield Down · Core Missed";
    summary.classList.toggle("breached", r.coreBreached);
    const best = readBest(seed);
    $("sum-best").textContent = r.minerals > best.minerals ? "NEW BEST · MINERALS" : `${best.minerals - r.minerals} minerals to your best`;
    $("sum-record").textContent = `Best: ${Math.max(best.minerals, r.minerals)} minerals · chain x${Math.max(best.chain, r.bestChain)}`;
    saveSetting(`best:${seed}`, JSON.stringify({ minerals: Math.max(best.minerals, r.minerals), chain: Math.max(best.chain, r.bestChain), depth: Math.max(best.depth, r.coreBreached ? 100 : r.depthPct) }));
    $("sum-minerals").textContent = String(r.minerals);
    $("sum-chain").textContent = String(r.bestChain);
    $("sum-depth").textContent = `${Math.round(r.coreBreached ? 100 : r.depthPct)}%`;
    $("sum-core").textContent = r.coreBreached ? "BREACHED" : r.shieldPct > 0 ? "SHIELDED" : "EXPOSED";
    setPhase("summary");
    if (!r.coreBreached) audio.end();
  };

  const newPlanet = (nextSeed: number) => {
    seed = nextSeed >>> 0;
    world = new World(seed);
    renderer.resetEffects();
    renderer.markPlanetDirty();
    stepper.reset();
    climaxRemaining = 0;
    activePointer = null;
    comboTimer = 0;
    comboEl.hidden = true;
    renderer.showAim = true;
    syncSeed();
    setPhase("aim");
    refreshHud();
  };

  const dropAgain = () => {
    world = new World(seed);
    renderer.resetEffects();
    renderer.markPlanetDirty();
    stepper.reset();
    climaxRemaining = 0;
    activePointer = null;
    comboTimer = 0;
    comboEl.hidden = true;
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
    stepper.reset();
  };

  const updateAimFromPointer = (clientX: number, clientY: number) => {
    const rect = renderer.app.canvas.getBoundingClientRect();
    const sx = ((clientX - rect.left) / rect.width) * renderer.app.screen.width;
    const sy = ((clientY - rect.top) / rect.height) * renderer.app.screen.height;
    const w = renderer.screenToWorld(sx, sy);
    renderer.aimAngle = Math.atan2(w.y, w.x);
    renderer.entryAngle = 0;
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
    if (phase !== "aim" || !e.isPrimary || (activePointer !== null && activePointer !== e.pointerId)) return;
    updateAimFromPointer(e.clientX, e.clientY);
  });
  renderer.app.canvas.addEventListener("pointerdown", (e) => {
    if (phase !== "aim" || e.button !== 0 || !e.isPrimary || activePointer !== null) return;
    activePointer = e.pointerId;
    hint.textContent = e.pointerType === "touch" ? "Drag to aim · Release to drop" : "Move / ← → to aim · Click / Space to drop";
    updateAimFromPointer(e.clientX, e.clientY);
    renderer.app.canvas.setPointerCapture(e.pointerId);
  });
  renderer.app.canvas.addEventListener("pointerup", (e) => {
    if (activePointer !== e.pointerId) return;
    activePointer = null;
    if (renderer.app.canvas.hasPointerCapture(e.pointerId)) renderer.app.canvas.releasePointerCapture(e.pointerId);
    if (phase !== "aim") return;
    updateAimFromPointer(e.clientX, e.clientY);
    launch();
  });

  const cancelPointer = (e: PointerEvent) => {
    if (activePointer === e.pointerId) activePointer = null;
  };
  renderer.app.canvas.addEventListener("pointercancel", cancelPointer);
  renderer.app.canvas.addEventListener("lostpointercapture", cancelPointer);
  renderer.app.canvas.addEventListener("contextmenu", e => e.preventDefault());

  $("seed-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    if (phase === "run" || phase === "climax") return;
    newPlanet(seed + 1);
  });
  muteBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    audio.setMuted(!audio.muted);
    saveSetting("muted", String(audio.muted));
    muteBtn.textContent = audio.muted ? "SOUND OFF" : "SOUND ON";
    muteBtn.setAttribute("aria-pressed", audio.muted ? "true" : "false");
  });
  $("btn-again").addEventListener("click", (e) => {
    e.stopPropagation();
    if (phase === "summary") dropAgain();
  });
  $("btn-new").addEventListener("click", (e) => {
    e.stopPropagation();
    if (phase === "summary") newPlanet(seed + 1);
  });

  window.addEventListener("keydown", (e) => {
    if (e.target instanceof HTMLElement && e.target.closest("button")) return;
    if (e.repeat && e.code !== "ArrowLeft" && e.code !== "ArrowRight") { e.preventDefault(); return; }
    if ((e.code === "ArrowLeft" || e.code === "ArrowRight") && phase === "aim") {
      e.preventDefault();
      renderer.aimAngle += e.code === "ArrowLeft" ? -Math.PI / 48 : Math.PI / 48;
      renderer.entryAngle = 0;
    } else if (e.code === "Space") {
      e.preventDefault();
      if (phase === "aim") launch();
      else if (phase === "summary") dropAgain();
    } else if (e.key === "m" || e.key === "M") {
      muteBtn.click();
    } else if (e.key === "n" || e.key === "N") {
      if (phase === "aim" || phase === "summary") newPlanet(seed + 1);
    } else if (e.key === "r" || e.key === "R") {
      if (phase === "summary") dropAgain();
    }
  });

  audio.setMuted(readSetting("muted") === "true");
  muteBtn.textContent = audio.muted ? "SOUND OFF" : "SOUND ON";
  muteBtn.setAttribute("aria-pressed", String(audio.muted));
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
      stepper.advance(dt, () => {
        world.tick();
        const fx = renderer.consume(world.events);
        for (const ev of world.events) {
          if (ev.type === "crystal") audio.crystal(ev.chain, ev.kind);
          else if (ev.type === "destroy") audio.destroy(ev.layer === "mantle" ? 3 : ev.layer === "dense" ? 2 : 1);
          else if (ev.type === "bounce") audio.bounce();
          else if (ev.type === "split") audio.split();
          else if (ev.type === "boost") audio.boost();
          else if (ev.type === "shield" && ev.broken) audio.split();
          else if (ev.type === "shield" && ev.ram) audio.bounce();
          else if (ev.type === "core") audio.core();
        }
        if (fx.combo > 0) {
          comboEl.hidden = false;
          comboEl.textContent = `CHAIN x${fx.combo}`;
          comboTimer = 0.55;
        }
        if (world.ended) {
          climaxRemaining = world.coreBreached ? 1.5 : 0.55;
          setPhase("climax");
        }
        return !world.ended;
      });
      refreshHud();
    }

    else if (phase === "climax") {
      climaxRemaining -= rawDt;
      if (climaxRemaining <= 0) showSummary();
    }

    if (comboTimer > 0) {
      comboTimer -= rawDt;
      if (comboTimer <= 0) comboEl.hidden = true;
    }

    renderer.draw(world, rawDt);
    requestAnimationFrame(loop);
  };

  renderer.draw(world, 0);
  $("loading").hidden = true;
  requestAnimationFrame(loop);

  if (import.meta.env.DEV || new URLSearchParams(location.search).get("debug") === "1") (window as unknown as { __CHAIN_DRILL__?: unknown }).__CHAIN_DRILL__ = {
    getWorld: () => world,
    getPhase: () => phase,
    getLayout: () => ({ cx: renderer.cx, cy: renderer.cy, diameter: renderer.scale * 200 }),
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

boot().catch(() => {
  const loading = $("loading");
  loading.hidden = false;
  loading.replaceChildren();
  const message = document.createElement("p");
  message.textContent = "Couldn't start Chain Drill. Please retry with WebGL enabled.";
  const retry = document.createElement("button");
  retry.className = "btn";
  retry.textContent = "Retry";
  retry.onclick = () => location.reload();
  loading.append(message, retry);
});
