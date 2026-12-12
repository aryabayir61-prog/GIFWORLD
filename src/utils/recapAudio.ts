import type { RecapTrackId } from '../server/musicApi.ts';
import type { SpatialRegionMix } from './recapEngine.ts';

export interface RecapAudioTrack {
  id: RecapTrackId;
  title: string;
  artist: string;
  artworkUrl: string | null;
  streamUrl: string;
  bpm: number;
  available: boolean;
}

export type AutoplayStatus = 'idle' | 'playing' | 'needs-gesture';

interface SpatialTrackNode {
  id: RecapTrackId;
  track: RecapAudioTrack;
  el: HTMLAudioElement;
  source: MediaElementAudioSourceNode | null;
  filter: BiquadFilterNode | null;
  panner: PannerNode | null;
  stereo: StereoPannerNode | null;
  gain: GainNode | null;
  started: boolean;
  targetGain: number;
}

export class RecapAudioController {
  private audioCtx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqBins: Uint8Array<ArrayBuffer> | null = null;
  private nodes = new Map<RecapTrackId, SpatialTrackNode>();
  private lastMixes = new Map<RecapTrackId, SpatialRegionMix>();
  private frontBpm = 115;
  private muted = false;
  private autoplayStatus: AutoplayStatus = 'idle';
  private statusListeners = new Set<(status: AutoplayStatus) => void>();
  private gestureCleanup: (() => void) | null = null;
  private disposed = false;

  public onStatusChange(cb: (status: AutoplayStatus) => void): () => void {
    this.statusListeners.add(cb);
    cb(this.autoplayStatus);
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  private setStatus(status: AutoplayStatus): void {
    if (this.autoplayStatus === status) return;
    this.autoplayStatus = status;
    for (const cb of this.statusListeners) {
      cb(status);
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined' || this.disposed) return null;
    if (this.audioCtx) return this.audioCtx;

    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return null;

    try {
      const ctx = new Ctx();
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.92;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.72;

      master.connect(analyser);
      analyser.connect(ctx.destination);

      // Keep AudioListener fixed in camera view space: origin looking down -Z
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

      this.audioCtx = ctx;
      this.masterGain = master;
      this.analyser = analyser;
      this.freqBins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      return ctx;
    } catch {
      return null;
    }
  }

  private ensureTrackNode(track: RecapAudioTrack): SpatialTrackNode | null {
    const existing = this.nodes.get(track.id);
    if (existing) {
      existing.track = track;
      if (track.streamUrl && existing.el.dataset.streamSrc !== track.streamUrl) {
        existing.el.src = track.streamUrl;
        existing.el.dataset.streamSrc = track.streamUrl;
      }
      return existing;
    }

    if (typeof window === 'undefined' || this.disposed) return null;
    const el = new Audio();
    el.crossOrigin = 'anonymous';
    el.loop = true;
    el.preload = 'metadata';
    el.volume = 1;
    if (track.streamUrl) {
      el.src = track.streamUrl;
      el.dataset.streamSrc = track.streamUrl;
    }

    const ctx = this.ensureContext();
    let source: MediaElementAudioSourceNode | null = null;
    let filter: BiquadFilterNode | null = null;
    let panner: PannerNode | null = null;
    let stereo: StereoPannerNode | null = null;
    let gain: GainNode | null = null;

    if (ctx && this.masterGain) {
      try {
        source = ctx.createMediaElementSource(el);
        filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 14000;
        filter.Q.value = 0.65;

        panner = ctx.createPanner();
        panner.panningModel = 'HRTF';
        panner.distanceModel = 'inverse';
        panner.refDistance = 1.25;
        panner.maxDistance = 12;
        panner.rolloffFactor = 0.85;

        stereo = ctx.createStereoPanner();
        stereo.pan.value = 0;

        gain = ctx.createGain();
        gain.gain.value = 0;

        source.connect(filter);
        filter.connect(panner);
        panner.connect(stereo);
        stereo.connect(gain);
        gain.connect(this.masterGain);
      } catch {
        // Ignore partial Web Audio failure cleanly
      }
    }

    const node: SpatialTrackNode = {
      id: track.id,
      track,
      el,
      source,
      filter,
      panner,
      stereo,
      gain,
      started: false,
      targetGain: 0,
    };
    this.nodes.set(track.id, node);
    return node;
  }

  public syncTracks(tracks: RecapAudioTrack[]): void {
    for (const track of tracks) {
      this.ensureTrackNode(track);
    }
  }

  private installGestureFallback(): void {
    if (this.gestureCleanup || typeof window === 'undefined') return;

    const onFirstGesture = () => {
      if (this.disposed) return;
      this.unlockAndAutoStart();
    };

    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'wheel',
      'touchstart',
      'keydown',
    ];
    for (const ev of events) {
      window.addEventListener(ev, onFirstGesture, { passive: true, capture: true });
    }

    this.gestureCleanup = () => {
      for (const ev of events) {
        window.removeEventListener(ev, onFirstGesture, { capture: true });
      }
      this.gestureCleanup = null;
    };
  }

  public async unlockAndAutoStart(tracks?: RecapAudioTrack[]): Promise<void> {
    if (this.disposed) return;
    if (tracks) this.syncTracks(tracks);

    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Blocked until gesture
      }
    }

    // Prioritize top 3 audible front-hemisphere nodes (or first track if spatial loop hasn't run yet)
    const activeCandidates = Array.from(this.nodes.values()).sort((a, b) => {
      const ga = this.lastMixes.get(a.id)?.gain ?? (a.id === 'christmas' ? 0.8 : 0.1);
      const gb = this.lastMixes.get(b.id)?.gain ?? (b.id === 'christmas' ? 0.8 : 0.1);
      return gb - ga;
    });

    let anyStarted = false;
    let blockedByPolicy = false;

    for (const node of activeCandidates.slice(0, 3)) {
      if (!node.track.available || !node.el.src) continue;
      if (!node.el.paused && !node.el.ended) {
        node.started = true;
        anyStarted = true;
        continue;
      }
      try {
        await node.el.play();
        node.started = true;
        anyStarted = true;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'NotAllowedError') {
          blockedByPolicy = true;
        }
      }
    }

    if (anyStarted && (!ctx || ctx.state === 'running')) {
      this.setStatus('playing');
      this.gestureCleanup?.();
    } else if (blockedByPolicy || (ctx && ctx.state === 'suspended')) {
      this.setStatus('needs-gesture');
      this.installGestureFallback();
    }
  }

  /**
   * Updates every continent/region audio node smoothly in 3D camera space:
   * left-dragged right-side sources pan right (+pan), left-side sources pan left (-pan),
   * and back-hemisphere regions roll off smoothly through lowpass occlusion.
   */
  public applySpatialMix(
    mixes: SpatialRegionMix[],
    frontBpm?: number
  ): void {
    if (this.disposed) return;
    if (frontBpm) this.frontBpm = frontBpm;

    const ctx = this.audioCtx;
    const now = ctx ? ctx.currentTime : 0;

    for (const mix of mixes) {
      this.lastMixes.set(mix.id, mix);
      const node = this.nodes.get(mix.id);
      if (!node) continue;

      node.targetGain = mix.gain;

      if (ctx && node.gain && node.stereo && node.filter && node.panner) {
        node.gain.gain.setTargetAtTime(mix.gain, now, 0.075);
        node.stereo.pan.setTargetAtTime(mix.pan * 0.72, now, 0.045);
        node.filter.frequency.setTargetAtTime(mix.lowpassHz, now, 0.075);

        if (node.panner.positionX) {
          node.panner.positionX.setTargetAtTime(mix.pannerX, now, 0.055);
          node.panner.positionY.setTargetAtTime(mix.pannerY, now, 0.055);
          node.panner.positionZ.setTargetAtTime(mix.pannerZ, now, 0.055);
        }
      }

      // Spin up streams rotating into the front hemisphere, pause silent back-side ones cleanly
      if (this.autoplayStatus === 'playing' && node.track.available && !this.muted) {
        if (mix.gain >= 0.045 && node.el.paused && node.el.src) {
          node.el
            .play()
            .then(() => {
              node.started = true;
            })
            .catch(() => {});
        } else if (mix.gain < 0.015 && !node.el.paused) {
          node.el.pause();
        }
      }
    }
  }

  /**
   * Plays a warm, subtle 3D-panned harmonic spark at the exact horizontal screen position
   * when clicking a tiny GIF on the globe.
   */
  public playSpatialSpark(panX: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted || ctx.state !== 'running') return;

    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const panner = ctx.createStereoPanner();
      const gain = ctx.createGain();

      osc.type = 'sine';
      const freq = 520 + Math.abs(panX) * 180;
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.25, now + 0.14);

      panner.pan.setValueAtTime(Math.max(-0.95, Math.min(0.95, panX)), now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.055, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.24);

      osc.connect(panner);
      panner.connect(gain);
      gain.connect(this.masterGain);

      osc.start(now);
      osc.stop(now + 0.26);
    } catch {
      // Ignore transient Web Audio scheduling errors
    }
  }

  public setMuted(nextMuted: boolean): void {
    this.muted = nextMuted;
    if (this.masterGain && this.audioCtx) {
      this.masterGain.gain.setTargetAtTime(
        nextMuted ? 0 : 0.92,
        this.audioCtx.currentTime,
        0.04
      );
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public getBeatEnergy(nowMs: number): number {
    if (
      this.analyser &&
      this.freqBins &&
      !this.muted &&
      this.autoplayStatus === 'playing' &&
      this.audioCtx?.state === 'running'
    ) {
      this.analyser.getByteFrequencyData(this.freqBins);
      let sum = 0;
      const sampleCount = Math.min(10, this.freqBins.length);
      for (let i = 0; i < sampleCount; i++) {
        sum += this.freqBins[i];
      }
      const avg = sum / (sampleCount * 255);
      if (avg > 0.015) {
        return Math.min(1, Math.pow(avg * 1.5, 1.2));
      }
    }

    const beatsPerSec = this.frontBpm / 60;
    const phase = ((nowMs / 1000) * beatsPerSec) % 1;
    const pulse = Math.pow(Math.max(0, 1 - phase * 2.4), 2);
    return pulse * 0.65;
  }

  public dispose(): void {
    this.disposed = true;
    this.gestureCleanup?.();
    for (const node of this.nodes.values()) {
      node.el.pause();
      node.el.src = '';
    }
    this.nodes.clear();
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.masterGain = null;
    this.analyser = null;
    this.freqBins = null;
  }
}
