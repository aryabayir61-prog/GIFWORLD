import { clamp, computeSpatialCoords, type SpatialCoords } from './dragFavoriteLogic';

/**
 * Tactile 3D Spatial Web Audio synthesizer for hold-and-drag favoriting.
 * Produces organic physical foley (filtered noise air, wooden/ceramic thocks,
 * damped acoustic harmonics, subtle early-reflection room) — zero harsh beeps.
 */
class TactileSpatialAudioEngine {
  private ctx: AudioContext | null = null;
  private dryBus: GainNode | null = null;
  private wetBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Continuous drag-friction voice state
  private dragSource: AudioBufferSourceNode | null = null;
  private dragFilter: BiquadFilterNode | null = null;
  private dragGain: GainNode | null = null;
  private dragPanner: PannerNode | null = null;
  private dragStereo: StereoPannerNode | null = null;
  private lastDragSoundAt = 0;

  // Hold anticipation breath voice state
  private holdSource: AudioBufferSourceNode | null = null;
  private holdFilter: BiquadFilterNode | null = null;
  private holdGain: GainNode | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return null;

    try {
      const ctx = new Ctx();

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 18;
      compressor.ratio.value = 3;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.14;

      const master = ctx.createGain();
      master.gain.value = 0.88;

      const dryBus = ctx.createGain();
      dryBus.gain.value = 1;

      // Subtle short warm acoustic room tail (~190ms) so 3D spatial sounds sit in air
      const wetBus = ctx.createGain();
      wetBus.gain.value = 0.24;

      const convolver = ctx.createConvolver();
      convolver.buffer = this.createRoomImpulse(ctx, 0.21);

      const wetFilter = ctx.createBiquadFilter();
      wetFilter.type = 'lowpass';
      wetFilter.frequency.value = 2600;

      dryBus.connect(compressor);
      wetBus.connect(convolver);
      convolver.connect(wetFilter);
      wetFilter.connect(compressor);
      compressor.connect(master);
      master.connect(ctx.destination);

      // Anchor listener at viewer origin looking into screen (-Z)
      const listener = ctx.listener;
      if (listener.positionX) {
        listener.positionX.value = 0;
        listener.positionY.value = 0;
        listener.positionZ.value = 0;
        listener.forwardX.value = 0;
        listener.forwardY.value = 0;
        listener.forwardZ.value = -1;
        listener.upX.value = 0;
        listener.upY.value = 1;
        listener.upZ.value = 0;
      }

      this.ctx = ctx;
      this.dryBus = dryBus;
      this.wetBus = wetBus;
      this.noiseBuffer = this.createPinkNoiseBuffer(ctx, 2.0);

      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      return ctx;
    } catch {
      return null;
    }
  }

  private createPinkNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.153852;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  private createRoomImpulse(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const channel = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const decay = Math.pow(1 - i / length, 2.8);
        channel[i] = (Math.random() * 2 - 1) * decay;
      }
    }
    return impulse;
  }

  private createSpatialOut(
    ctx: AudioContext,
    coords: SpatialCoords,
    wetSend = 0.35
  ): { input: AudioNode; panner: PannerNode; stereo: StereoPannerNode } | null {
    if (!this.dryBus || !this.wetBus) return null;

    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 1.1;
    panner.maxDistance = 12;
    panner.rolloffFactor = 0.85;
    if (panner.positionX) {
      panner.positionX.value = coords.x;
      panner.positionY.value = coords.y;
      panner.positionZ.value = coords.z;
    }

    const stereo = ctx.createStereoPanner();
    stereo.pan.value = coords.pan;

    const wetTap = ctx.createGain();
    wetTap.gain.value = wetSend;

    panner.connect(stereo);
    stereo.connect(this.dryBus);
    stereo.connect(wetTap);
    wetTap.connect(this.wetBus);

    return { input: panner, panner, stereo };
  }

  private coordsFromPoint(clientX: number, clientY: number): SpatialCoords {
    const w = typeof window !== 'undefined' ? window.innerWidth : 1440;
    const h = typeof window !== 'undefined' ? window.innerHeight : 900;
    return computeSpatialCoords(clientX, clientY, w, h);
  }

  public unlock(): void {
    this.ensureContext();
  }

  /**
   * Subtle soft silk/air breath while holding down before lift-off.
   */
  public startHoldCharge(clientX: number, clientY: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    this.stopHoldCharge();

    try {
      const now = ctx.currentTime;
      const coords = this.coordsFromPoint(clientX, clientY);
      const spatial = this.createSpatialOut(ctx, coords, 0.25);
      if (!spatial) return;

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 1.4;
      filter.frequency.setValueAtTime(240, now);
      filter.frequency.exponentialRampToValueAtTime(760, now + 0.26);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0005, now);
      gain.gain.linearRampToValueAtTime(0.032, now + 0.22);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(spatial.input);
      src.start(now);

      this.holdSource = src;
      this.holdFilter = filter;
      this.holdGain = gain;
    } catch {
      // Ignore transient audio issues
    }
  }

  public stopHoldCharge(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.holdGain && this.holdSource) {
      try {
        const now = ctx.currentTime;
        this.holdGain.gain.cancelScheduledValues(now);
        this.holdGain.gain.setTargetAtTime(0.0001, now, 0.025);
        this.holdSource.stop(now + 0.09);
      } catch {
        // Ignore already stopped
      }
    }
    this.holdSource = null;
    this.holdFilter = null;
    this.holdGain = null;
  }

  /**
   * Organic wooden/ceramic "thock + velvet air lift" when hold threshold locks in.
   */
  public playLift(clientX: number, clientY: number): void {
    this.stopHoldCharge();
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    try {
      const now = ctx.currentTime;
      const coords = this.coordsFromPoint(clientX, clientY);
      const spatial = this.createSpatialOut(ctx, coords, 0.38);
      if (!spatial) return;

      // Layer 1: Warm wooden body thock (rapid downward pitch drop, lowpassed)
      const bodyOsc = ctx.createOscillator();
      bodyOsc.type = 'triangle';
      bodyOsc.frequency.setValueAtTime(185, now);
      bodyOsc.frequency.exponentialRampToValueAtTime(86, now + 0.065);

      const bodyFilter = ctx.createBiquadFilter();
      bodyFilter.type = 'lowpass';
      bodyFilter.frequency.value = 380;

      const bodyGain = ctx.createGain();
      bodyGain.gain.setValueAtTime(0.001, now);
      bodyGain.gain.linearRampToValueAtTime(0.24, now + 0.007);
      bodyGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.085);

      bodyOsc.connect(bodyFilter);
      bodyFilter.connect(bodyGain);
      bodyGain.connect(spatial.input);
      bodyOsc.start(now);
      bodyOsc.stop(now + 0.095);

      // Layer 2: Soft tactile air transient (filtered pink noise burst)
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.setValueAtTime(980, now);
      noiseFilter.frequency.exponentialRampToValueAtTime(1650, now + 0.045);
      noiseFilter.Q.value = 1.6;

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.001, now);
      noiseGain.gain.linearRampToValueAtTime(0.095, now + 0.006);
      noiseGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.065);

      noise.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(spatial.input);
      noise.start(now, Math.random() * 0.6, 0.08);

      this.startDragFriction(coords);
    } catch {
      // Ignore transient audio issues
    }
  }

  private startDragFriction(coords: SpatialCoords): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer) return;
    this.stopDragFriction();

    try {
      const now = ctx.currentTime;
      const spatial = this.createSpatialOut(ctx, coords, 0.28);
      if (!spatial) return;

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 620;
      filter.Q.value = 1.25;

      const gain = ctx.createGain();
      gain.gain.value = 0.0001;

      src.connect(filter);
      filter.connect(gain);
      gain.connect(spatial.input);
      src.start(now);

      this.dragSource = src;
      this.dragFilter = filter;
      this.dragGain = gain;
      this.dragPanner = spatial.panner;
      this.dragStereo = spatial.stereo;
    } catch {
      // Ignore transient audio issues
    }
  }

  /**
   * Moves the drag air texture through 3D HRTF space and modulates texture
   * strictly by pointer velocity + proximity to the Favoriler target.
   */
  public updateDragSpatial(
    clientX: number,
    clientY: number,
    speedPxPerFrame: number,
    proximity: number
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.dragGain || !this.dragFilter || !this.dragPanner || !this.dragStereo) {
      return;
    }

    const nowMs = performance.now();
    if (nowMs - this.lastDragSoundAt < 16) return;
    this.lastDragSoundAt = nowMs;

    const now = ctx.currentTime;
    const coords = this.coordsFromPoint(clientX, clientY);

    if (this.dragPanner.positionX) {
      this.dragPanner.positionX.setTargetAtTime(coords.x, now, 0.025);
      this.dragPanner.positionY.setTargetAtTime(coords.y, now, 0.025);
      this.dragPanner.positionZ.setTargetAtTime(coords.z, now, 0.025);
    }
    this.dragStereo.pan.setTargetAtTime(coords.pan, now, 0.02);

    const normalizedSpeed = clamp(speedPxPerFrame / 28, 0, 1);
    const targetGain = normalizedSpeed * (0.042 + proximity * 0.025);
    const targetFreq = 500 + normalizedSpeed * 900 + proximity * 450;

    this.dragGain.gain.setTargetAtTime(Math.max(0.0001, targetGain), now, 0.045);
    this.dragFilter.frequency.setTargetAtTime(targetFreq, now, 0.045);
  }

  public stopDragFriction(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.dragGain && this.dragSource) {
      try {
        const now = ctx.currentTime;
        this.dragGain.gain.cancelScheduledValues(now);
        this.dragGain.gain.setTargetAtTime(0.0001, now, 0.03);
        this.dragSource.stop(now + 0.12);
      } catch {
        // Ignore already stopped
      }
    }
    this.dragSource = null;
    this.dragFilter = null;
    this.dragGain = null;
    this.dragPanner = null;
    this.dragStereo = null;
  }

  /**
   * Subtle ceramic/glass magnetic latch when entering or leaving the Favoriler target.
   */
  public playMagneticSnap(clientX: number, clientY: number, entering: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    try {
      const now = ctx.currentTime;
      const coords = this.coordsFromPoint(clientX, clientY);
      const spatial = this.createSpatialOut(ctx, coords, 0.42);
      if (!spatial) return;

      // Micro-membrane tap (damped low-mid resonance)
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const startFreq = entering ? 240 : 180;
      const endFreq = entering ? 165 : 110;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.036);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(entering ? 0.15 : 0.09, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.048);

      osc.connect(gain);
      gain.connect(spatial.input);
      osc.start(now);
      osc.stop(now + 0.055);

      // Tiny crisp silk snap transient
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = entering ? 2100 : 1200;
      filter.Q.value = 2.4;

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(entering ? 0.065 : 0.035, now + 0.003);
      nGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.025);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(spatial.input);
      noise.start(now, Math.random() * 0.5, 0.035);
    } catch {
      // Ignore transient audio issues
    }
  }

  /**
   * Satisfying spatial drop-into-favorites sound: physical felt latch + warm low-passed
   * plucked marimba/kalimba triad bloom localized right at the Favoriler tab.
   */
  public playDropSuccess(clientX: number, clientY: number, alreadySaved = false): void {
    this.stopHoldCharge();
    this.stopDragFriction();

    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    try {
      const now = ctx.currentTime;
      const coords = this.coordsFromPoint(clientX, clientY);
      const spatial = this.createSpatialOut(ctx, coords, 0.52);
      if (!spatial) return;

      // 1. Tactile felt latch thud
      const thud = ctx.createOscillator();
      thud.type = 'triangle';
      thud.frequency.setValueAtTime(155, now);
      thud.frequency.exponentialRampToValueAtTime(68, now + 0.07);

      const thudLp = ctx.createBiquadFilter();
      thudLp.type = 'lowpass';
      thudLp.frequency.value = 320;

      const thudGain = ctx.createGain();
      thudGain.gain.setValueAtTime(0.001, now);
      thudGain.gain.linearRampToValueAtTime(0.26, now + 0.006);
      thudGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.085);

      thud.connect(thudLp);
      thudLp.connect(thudGain);
      thudGain.connect(spatial.input);
      thud.start(now);
      thud.stop(now + 0.095);

      // 2. Warm low-passed plucked acoustic chord (D4 - A4 - F#5 damped) — organic, not a beep
      const notes = alreadySaved ? [293.66, 440.0] : [293.66, 440.0, 587.33];
      notes.forEach((freq, idx) => {
        const startAt = now + 0.018 + idx * 0.036;
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, startAt);

        // Gentle pitch settle for natural string/wooden bar character
        osc.frequency.exponentialRampToValueAtTime(freq * 0.996, startAt + 0.18);

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(1250, startAt);
        lp.frequency.exponentialRampToValueAtTime(420, startAt + 0.28);

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0008, startAt);
        env.gain.linearRampToValueAtTime(0.088 - idx * 0.012, startAt + 0.01);
        env.gain.exponentialRampToValueAtTime(0.0006, startAt + 0.34);

        osc.connect(lp);
        lp.connect(env);
        env.connect(spatial.input);

        osc.start(startAt);
        osc.stop(startAt + 0.36);
      });
    } catch {
      // Ignore transient audio issues
    }
  }

  /**
   * Satisfying spatial drop-into-liked sound: warm tactile double heartbeat pulse
   * followed by a soft low-passed acoustic fifth bloom localized at the Beğenilenler tab.
   */
  public playLikedDropSuccess(
    clientX: number,
    clientY: number,
    alreadyLiked = false
  ): void {
    this.stopHoldCharge();
    this.stopDragFriction();

    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    try {
      const now = ctx.currentTime;
      const coords = this.coordsFromPoint(clientX, clientY);
      const spatial = this.createSpatialOut(ctx, coords, 0.54);
      if (!spatial) return;

      // 1. Warm double heartbeat thump ("lub-dub")
      const pulses = [0, 0.088];
      pulses.forEach((offset, idx) => {
        const t = now + offset;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(idx === 0 ? 116 : 138, t);
        osc.frequency.exponentialRampToValueAtTime(56, t + 0.075);

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 240;

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(idx === 0 ? 0.24 : 0.29, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.09);

        osc.connect(lp);
        lp.connect(g);
        g.connect(spatial.input);
        osc.start(t);
        osc.stop(t + 0.1);
      });

      // 2. Soft low-passed acoustic E-major warmth bloom
      const notes = alreadyLiked ? [329.63, 493.88] : [329.63, 493.88, 659.25];
      notes.forEach((freq, idx) => {
        const startAt = now + 0.092 + idx * 0.032;
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, startAt);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.996, startAt + 0.2);

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(1150, startAt);
        lp.frequency.exponentialRampToValueAtTime(380, startAt + 0.3);

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0008, startAt);
        env.gain.linearRampToValueAtTime(0.08 - idx * 0.01, startAt + 0.012);
        env.gain.exponentialRampToValueAtTime(0.0006, startAt + 0.36);

        osc.connect(lp);
        lp.connect(env);
        env.connect(spatial.input);
        osc.start(startAt);
        osc.stop(startAt + 0.38);
      });
    } catch {
      // Ignore transient audio issues
    }
  }

  /**
   * Soft felt put-down sound when cancelled or dropped outside the Favoriler target.
   */
  public playCancelDrop(clientX: number, clientY: number): void {
    this.stopHoldCharge();
    this.stopDragFriction();

    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    try {
      const now = ctx.currentTime;
      const coords = this.coordsFromPoint(clientX, clientY);
      const spatial = this.createSpatialOut(ctx, coords, 0.24);
      if (!spatial) return;

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(125, now);
      osc.frequency.exponentialRampToValueAtTime(72, now + 0.075);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 260;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(spatial.input);
      osc.start(now);
      osc.stop(now + 0.1);
    } catch {
      // Ignore transient audio issues
    }
  }
}

export const tactileAudio = new TactileSpatialAudioEngine();
