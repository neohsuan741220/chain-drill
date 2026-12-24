/** Tiny ZzFX-style Web Audio synth. No samples, no network. */

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  muted = false;
  unlocked = false;
  private voices = 0;
  private noiseBuffer: AudioBuffer | null = null;
  private lastBounce = 0;
  private lastDestroy = 0;

  unlock(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    if (ctx.state !== "running") {
      void ctx.resume().catch(() => {});
    }
    // iOS sometimes needs a silent tick
    if (this.master && this.voices < 12) {
      this.voices++;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      g.gain.value = 0.0001;
      osc.connect(g);
      g.connect(this.master);
      osc.onended = () => { this.voices--; osc.disconnect(); g.disconnect(); };
      osc.start();
      osc.stop(ctx.currentTime + 0.02);
    }
    this.unlocked = true;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.22;
  }

  resumeIfNeeded(): void {
    if (this.ctx && this.ctx.state !== "running") void this.ctx.resume().catch(() => {});
  }

  drop(): void {
    this.blip(180, 0.09, "sawtooth", 0.18, 90);
  }

  bounce(): void {
    const now = performance.now();
    if (now - this.lastBounce < 70) return;
    this.lastBounce = now;
    this.blip(140, 0.04, "square", 0.06, 80);
  }

  destroy(layerPitch: number): void {
    const now = performance.now();
    if (now - this.lastDestroy < 45) return;
    this.lastDestroy = now;
    this.noise(0.05, 0.08, 400 + layerPitch * 80);
  }

  crystal(chain: number, kind: "blast" | "split" | "boost"): void {
    const base = kind === "blast" ? 320 : kind === "split" ? 420 : 520;
    const freq = base * Math.pow(1.059, Math.min(chain, 18));
    this.blip(freq, 0.12, "triangle", 0.2, freq * 1.5);
    if (kind === "blast") this.noise(0.16, 0.16, 700 + chain * 30);
  }

  split(): void {
    this.blip(260, 0.1, "sawtooth", 0.14, 640);
  }

  boost(): void {
    this.blip(480, 0.14, "sine", 0.16, 880);
  }

  core(): void {
    this.blip(90, 0.45, "sawtooth", 0.28, 40);
    this.noise(0.4, 0.22, 180);
    this.blip(520, 0.3, "triangle", 0.18, 980);
  }

  end(): void {
    this.blip(200, 0.18, "sine", 0.12, 120);
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.22;
    const compressor = this.ctx.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.ratio.value = 6;
    this.master.connect(compressor);
    compressor.connect(this.ctx.destination);
    return this.ctx;
  }

  private blip(
    freq: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    slideTo: number,
  ): void {
    const ctx = this.ensure();
    if (!ctx || !this.master || this.muted || this.voices >= 12) return;
    this.voices++;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.onended = () => { this.voices--; osc.disconnect(); g.disconnect(); };
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, cutoff: number): void {
    const ctx = this.ensure();
    if (!ctx || !this.master || this.muted || this.voices >= 12) return;
    this.voices++;
    if (!this.noiseBuffer) {
      this.noiseBuffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.5), ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = cutoff;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.onended = () => { this.voices--; src.disconnect(); filter.disconnect(); g.disconnect(); };
    src.start(t);
    src.stop(t + dur);
  }
}
