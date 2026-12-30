import type { ComboId, ElementId, Rarity, WeaponArchetypeId } from './types';
import { RARITY_ORDER } from './config/weapons';
import highwayLoopUrl from '../assets/audio/highway_outrun_loop.mp3';

export type MusicMode = 'stopped' | 'highway' | 'boss' | 'ducked' | 'summary';

const HIGHWAY_LOOP_DURATION_SEC = 64.0;
const STORAGE_MUSIC_ENABLED = 'lootlane_music_enabled';
const STORAGE_MUSIC_VOLUME = 'lootlane_music_volume';

/**
 * Synthwave Outrun Web Audio engine:
 * - Pre-rendered stereo 32-bar Outrun highway loop with seamless Web Audio looping
 *   and dynamic low-pass ducking (drafts, pause, boss intensity, summary bed).
 * - Procedural zero-latency arcade shooter SFX layered cleanly above the mix.
 */
export class SoundFX {
  private ctx: AudioContext | null = null;
  private masterCompressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private lastShotAt = 0;
  private lastHitAt = 0;
  private lastCritAt = 0;
  private lastElementProcAt = 0;
  private lastDeflectAt = 0;
  private lastComboAt = 0;
  private lastGateBumpAt = 0;
  private lastOvercritAt = 0;
  private lastExplosionAt = 0;
  private lastHeavyExplosionAt = 0;
  private lastSalvageAt = 0;
  private lastSquadHitAt = 0;
  private lastTelegraphAt = 0;
  private lastLaserAt = 0;
  private activeVoices = 0;
  private critStreak = 0;

  // Background music graph
  private musicBuffer: AudioBuffer | null = null;
  private musicSource: AudioBufferSourceNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private musicGain: GainNode | null = null;
  private musicLoading = false;
  private musicMode: MusicMode = 'stopped';
  private musicEnabled = true;
  private musicVolume = 0.75;
  private visibilityHooked = false;

  constructor() {
    this.loadMusicPrefs();
  }

  private loadMusicPrefs(): void {
    try {
      const enabledRaw = localStorage.getItem(STORAGE_MUSIC_ENABLED);
      if (enabledRaw === '0' || enabledRaw === 'false') {
        this.musicEnabled = false;
      }
      const volRaw = localStorage.getItem(STORAGE_MUSIC_VOLUME);
      if (volRaw !== null) {
        const parsed = Number(volRaw);
        if (Number.isFinite(parsed)) {
          this.musicVolume = Math.max(0, Math.min(1, parsed));
        }
      }
    } catch {
      // Ignore storage restrictions
    }
  }

  private saveMusicPrefs(): void {
    try {
      localStorage.setItem(STORAGE_MUSIC_ENABLED, this.musicEnabled ? '1' : '0');
      localStorage.setItem(STORAGE_MUSIC_VOLUME, this.musicVolume.toFixed(2));
    } catch {
      // Ignore storage restrictions
    }
  }

  private ensureAudioGraph(ctx: AudioContext): void {
    if (!this.masterCompressor) {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-10, ctx.currentTime);
      comp.knee.setValueAtTime(12, ctx.currentTime);
      comp.ratio.setValueAtTime(12, ctx.currentTime);
      comp.attack.setValueAtTime(0.003, ctx.currentTime);
      comp.release.setValueAtTime(0.12, ctx.currentTime);
      this.masterCompressor = comp;
    }
    if (!this.masterGain) {
      const mGain = ctx.createGain();
      mGain.gain.setValueAtTime(0.9, ctx.currentTime);
      this.masterGain = mGain;
      this.masterCompressor.connect(mGain);
      mGain.connect(ctx.destination);
    }
    if (!this.sfxGain) {
      const sGain = ctx.createGain();
      sGain.gain.setValueAtTime(0.78, ctx.currentTime);
      this.sfxGain = sGain;
      sGain.connect(this.masterCompressor);
    }
  }

  private ensureMusicNodes(ctx: AudioContext): void {
    this.ensureAudioGraph(ctx);
    if (!this.musicFilter) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(20000, ctx.currentTime);
      filter.Q.setValueAtTime(0.75, ctx.currentTime);
      this.musicFilter = filter;
    }
    if (!this.musicGain) {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      this.musicGain = gain;
      this.musicFilter.connect(gain);
      gain.connect(this.masterCompressor ?? ctx.destination);
    }
  }

  private attachVisibilityHandler(): void {
    if (this.visibilityHooked || typeof document === 'undefined') return;
    this.visibilityHooked = true;
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) {
        if (this.ctx.state === 'running') {
          void this.ctx.suspend().catch(() => {});
        }
      } else if (this.musicMode !== 'stopped' && !this.muted) {
        void this.ctx.resume().catch(() => {});
      }
    });
  }

  public unlock(): void {
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().then(() => {
          this.syncMusicPlayback();
        }).catch(() => {});
      }
      if (this.ctx && !this.noiseBuffer) {
        this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      }
      if (this.ctx) {
        this.ensureAudioGraph(this.ctx);
        this.ensureMusicNodes(this.ctx);
        this.attachVisibilityHandler();
        void this.preloadMusic();
        this.syncMusicPlayback();
      }
    } catch {
      this.ctx = null;
    }
  }

  private async preloadMusic(): Promise<void> {
    if (this.musicBuffer || this.musicLoading || !this.ctx) return;
    this.musicLoading = true;
    try {
      const resp = await fetch(highwayLoopUrl);
      if (!resp.ok) throw new Error(`BGM fetch failed: ${resp.status}`);
      const arr = await resp.arrayBuffer();
      if (!this.ctx) return;
      this.musicBuffer = await this.ctx.decodeAudioData(arr);
      this.syncMusicPlayback();
    } catch {
      // Fail gracefully — procedural SFX remains fully operational
    } finally {
      this.musicLoading = false;
    }
  }

  public startMusic(mode: Exclude<MusicMode, 'stopped'> = 'highway'): void {
    this.musicMode = mode;
    this.unlock();
    this.syncMusicPlayback();
  }

  public setMusicMode(mode: MusicMode): void {
    this.musicMode = mode;
    this.syncMusicPlayback();
  }

  public stopMusic(): void {
    this.musicMode = 'stopped';
    this.syncMusicPlayback();
  }

  public isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  public setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    this.saveMusicPrefs();
    this.syncMusicPlayback();
  }

  public getMusicVolume(): number {
    return this.musicVolume;
  }

  public setMusicVolume(vol: number): void {
    this.musicVolume = Math.max(0, Math.min(1, vol));
    this.saveMusicPrefs();
    this.syncMusicPlayback();
  }

  public getMusicDebugState(): {
    mode: MusicMode;
    loaded: boolean;
    playing: boolean;
    duration: number;
    enabled: boolean;
    volume: number;
  } {
    return {
      mode: this.musicMode,
      loaded: Boolean(this.musicBuffer),
      playing: Boolean(this.musicSource),
      duration: this.musicBuffer ? this.musicBuffer.duration : 0,
      enabled: this.musicEnabled,
      volume: this.musicVolume,
    };
  }

  private getTargetMusicParams(): { gain: number; filterHz: number } {
    if (this.muted || !this.musicEnabled || this.musicMode === 'stopped') {
      return { gain: 0, filterHz: 20000 };
    }
    const base = this.musicVolume;
    switch (this.musicMode) {
      case 'boss':
        return { gain: base * 0.50, filterHz: 20000 };
      case 'ducked':
        return { gain: base * 0.22, filterHz: 760 };
      case 'summary':
        return { gain: base * 0.14, filterHz: 540 };
      case 'highway':
      default:
        return { gain: base * 0.42, filterHz: 20000 };
    }
  }

  private syncMusicPlayback(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.ensureMusicNodes(ctx);
    if (!this.musicFilter || !this.musicGain) return;

    const now = ctx.currentTime;
    const { gain: targetGain, filterHz: targetFilter } = this.getTargetMusicParams();

    if (this.musicMode === 'stopped') {
      this.musicGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.setTargetAtTime(0, now, 0.12);
      if (this.musicSource) {
        const src = this.musicSource;
        this.musicSource = null;
        try {
          src.stop(now + 0.45);
        } catch {
          // Already stopped
        }
      }
      return;
    }

    // Spawn looping BufferSource once audio buffer is decoded
    if (!this.musicSource && this.musicBuffer && ctx.state === 'running') {
      const src = ctx.createBufferSource();
      src.buffer = this.musicBuffer;
      src.loop = true;

      // Trim any unstripped MP3 encoder padding so the 64.000s loop stays mathematically gapless
      const dur = this.musicBuffer.duration;
      if (dur > HIGHWAY_LOOP_DURATION_SEC + 0.003) {
        const pad = dur - HIGHWAY_LOOP_DURATION_SEC;
        const loopStart = Math.min(0.0131, pad * 0.5);
        src.loopStart = loopStart;
        src.loopEnd = Math.min(dur, loopStart + HIGHWAY_LOOP_DURATION_SEC);
      } else {
        src.loopStart = 0;
        src.loopEnd = dur;
      }

      src.connect(this.musicFilter);
      src.start(now, src.loopStart);
      this.musicSource = src;
    }

    this.musicFilter.frequency.cancelScheduledValues(now);
    this.musicFilter.frequency.setTargetAtTime(targetFilter, now, 0.14);

    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setTargetAtTime(targetGain, now, targetGain === 0 ? 0.04 : 0.16);
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    this.syncMusicPlayback();
    return this.muted;
  }

  private get readyCtx(): AudioContext | null {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return null;
    if (!this.noiseBuffer) {
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    this.ensureAudioGraph(this.ctx);
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.6);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private playTone(
    ctx: AudioContext,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    startTime: number,
    duration: number,
    peakGain: number
  ): void {
    if (this.activeVoices >= 16) return;
    const t = Math.max(ctx.currentTime, startTime);
    const dur = Math.max(0.015, duration);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), t);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    }
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), t + Math.min(0.003, dur * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain);
    gain.connect(this.sfxGain ?? ctx.destination);
    this.activeVoices++;
    osc.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(t);
    osc.stop(t + dur + 0.015);
  }

  private playNoise(
    ctx: AudioContext,
    startTime: number,
    duration: number,
    peakGain: number,
    filterType: BiquadFilterType,
    filterFreqStart: number,
    filterFreqEnd?: number,
    q = 1.2
  ): void {
    if (!this.noiseBuffer || this.activeVoices >= 16) return;
    const t = Math.max(ctx.currentTime, startTime);
    const dur = Math.max(0.015, duration);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, t);
    filter.frequency.setValueAtTime(filterFreqStart, t);
    if (filterFreqEnd !== undefined && filterFreqEnd !== filterFreqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(30, filterFreqEnd), t + dur);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), t + Math.min(0.003, dur * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain ?? ctx.destination);

    this.activeVoices++;
    src.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    src.start(t);
    src.stop(t + dur + 0.015);
  }

  public playShot(archetype: WeaponArchetypeId, element: ElementId | null = null): void {
    const ctx = this.readyCtx;
    if (!ctx) return;

    const now = ctx.currentTime;
    // Rate-limit voices so dense squad fire stays crisp without clipping
    if (now - this.lastShotAt < 0.058) return;
    this.lastShotAt = now;

    switch (archetype) {
      case 'pulse_repeater': {
        // Snappy twin plasma snap
        const jitter = (Math.random() - 0.5) * 40;
        this.playTone(ctx, 'triangle', 640 + jitter, 210, now, 0.045, 0.048);
        this.playTone(ctx, 'sine', 920 + jitter, 340, now + 0.018, 0.036, 0.03);
        break;
      }
      case 'prism_scattergun': {
        // Punchy wide synth flak blast
        this.playTone(ctx, 'sawtooth', 225, 58, now, 0.095, 0.072);
        this.playTone(ctx, 'triangle', 480, 145, now, 0.055, 0.038);
        this.playNoise(ctx, now, 0.08, 0.055, 'bandpass', 1800, 520, 0.9);
        break;
      }
      case 'volt_rail_lance': {
        // Crisp high-voltage railgun crack
        this.playTone(ctx, 'sawtooth', 1420, 220, now, 0.11, 0.052);
        this.playTone(ctx, 'square', 2240, 480, now, 0.048, 0.032);
        this.playNoise(ctx, now, 0.065, 0.048, 'highpass', 2400, 900, 1.4);
        break;
      }
      case 'gyro_rocket_pod': {
        // Deep throaty micro-rocket thump + thruster whoosh
        this.playTone(ctx, 'triangle', 185, 46, now, 0.125, 0.088);
        this.playTone(ctx, 'sawtooth', 130, 55, now + 0.01, 0.1, 0.042);
        this.playNoise(ctx, now + 0.01, 0.11, 0.045, 'lowpass', 950, 260, 1.1);
        break;
      }
      case 'ricochet_disc': {
        // Crystalline Outrun synth disc launch zing
        this.playTone(ctx, 'sine', 960, 1680, now, 0.065, 0.048);
        this.playTone(ctx, 'triangle', 520, 1080, now + 0.015, 0.075, 0.036);
        break;
      }
      case 'arc_coil': {
        // Snappy voltaic zap + electric crackle
        this.playTone(ctx, 'square', 1120, 420, now, 0.06, 0.032);
        this.playNoise(ctx, now, 0.055, 0.042, 'bandpass', 2600, 1100, 2.2);
        break;
      }
    }

    // Phase 3: Subtle 1-node elemental texture accent (skipped under heavy voice load)
    if (element && this.activeVoices < 10) {
      switch (element) {
        case 'cryo':
          this.playTone(ctx, 'sine', 3800, 3400, now, 0.03, 0.014);
          break;
        case 'shock':
          this.playNoise(ctx, now, 0.025, 0.015, 'bandpass', 2800, 2200, 2.6);
          break;
        case 'plasma':
          this.playTone(ctx, 'sawtooth', 600, 280, now, 0.035, 0.014);
          break;
        case 'corrosive':
          this.playTone(ctx, 'triangle', 480, 820, now, 0.03, 0.014);
          break;
      }
    }
  }

  public playHit(critTier: 0 | 1 | 2 = 0): void {
    const ctx = this.readyCtx;
    if (!ctx) return;
    const now = ctx.currentTime;

    if (critTier === 0) {
      if (now - this.lastHitAt < 0.055) return;
      this.lastHitAt = now;
      this.playTone(ctx, 'sine', 270, 130, now, 0.028, 0.022);
      return;
    }

    if (critTier === 1) {
      if (now - this.lastCritAt < 0.048) return;
      if (now - this.lastCritAt > 0.45) {
        this.critStreak = 0;
      } else {
        this.critStreak = Math.min(this.critStreak + 1, 6);
      }
      this.lastCritAt = now;

      // Bright pitch-escalating electric chime along a synthwave pentatonic climb
      const scaleMult = [1, 1.122, 1.26, 1.498, 1.682, 2.0, 2.245][this.critStreak];
      const base = 784 * scaleMult;
      this.playTone(ctx, 'triangle', base, base * 1.32, now, 0.075, 0.058);
      if (this.activeVoices < 11) {
        this.playTone(ctx, 'sine', base * 1.5, base * 2.0, now + 0.012, 0.065, 0.03);
      }
      return;
    }

    // critTier === 2: OVERCRIT! Huge harmonically stacked synth-bell / arpeggio punch
    if (now - this.lastOvercritAt < 0.11) return;
    this.lastOvercritAt = now;
    this.lastCritAt = now;

    // Punchy sub-hit + shimmering synth-bell stack (compact 2 voices under load)
    this.playTone(ctx, 'triangle', 190, 62, now, 0.09, 0.072);
    if (this.activeVoices >= 10) {
      this.playTone(ctx, 'sine', 2093.0, 2155.0, now + 0.02, 0.12, 0.052);
      return;
    }
    const arp = [1046.5, 1318.5, 1567.98, 2093.0];
    arp.forEach((freq, i) => {
      const t = now + i * 0.026;
      this.playTone(ctx, i % 2 === 0 ? 'triangle' : 'sine', freq, freq * 1.03, t, 0.14, 0.05);
    });
  }

  public playGateBump(positive: boolean): void {
    const ctx = this.readyCtx;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastGateBumpAt < 0.055) return;
    this.lastGateBumpAt = now;
    if (positive) {
      this.playTone(ctx, 'triangle', 540, 840, now, 0.068, 0.058);
      this.playTone(ctx, 'sine', 810, 1080, now + 0.015, 0.055, 0.03);
    } else {
      this.playTone(ctx, 'sine', 300, 420, now, 0.065, 0.052);
    }
  }

  public playGateTrigger(positive: boolean): void {
    const ctx = this.readyCtx;
    if (!ctx) return;
    const now = ctx.currentTime;

    if (positive) {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        const t = now + i * 0.04;
        this.playTone(ctx, 'triangle', freq, freq * 1.01, t, 0.14, 0.068);
        this.playTone(ctx, 'sine', freq * 2, freq * 2, t, 0.1, 0.022);
      });
    } else {
      const notes = [233.08, 174.61, 130.81];
      notes.forEach((freq, i) => {
        const t = now + i * 0.05;
        this.playTone(ctx, 'sawtooth', freq, freq * 0.86, t, 0.13, 0.06);
      });
    }
  }

  public playLootPickup(rarity: Rarity): void {
    const ctx = this.readyCtx;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (rarity === 'glitched') {
      // Distinctive chromatic glitch chord: detuned stepped saw/square shimmer + sub hit
      const glitchNotes = [293.66, 311.13, 622.25, 415.3, 830.61, 1244.51];
      glitchNotes.forEach((freq, idx) => {
        const t = now + idx * 0.038;
        this.playTone(ctx, idx % 2 === 0 ? 'sawtooth' : 'square', freq, freq * (idx % 2 === 0 ? 1.03 : 0.96), t, 0.16, 0.052);
        this.playTone(ctx, 'triangle', freq * 1.5, freq * 1.44, t + 0.012, 0.12, 0.028);
      });
      this.playTone(ctx, 'sawtooth', 146.83, 73.42, now, 0.34, 0.065);
      return;
    }
    const tier = Math.max(0, RARITY_ORDER.indexOf(rarity));
    // Synthwave A-major / Lydian lift
    const notes = [440, 554.37, 659.25, 880, 1108.73, 1318.5];
    const count = Math.min(2 + tier, notes.length);

    for (let i = 0; i < count; i++) {
      const t = now + i * 0.05;
      const freq = notes[i];
      this.playTone(ctx, tier >= 3 ? 'sawtooth' : 'triangle', freq, freq * 1.005, t, 0.2 + tier * 0.03, tier >= 3 ? 0.055 : 0.072);
      if (tier >= 2) {
        this.playTone(ctx, 'sine', freq * 1.5, freq * 1.5, t + 0.01, 0.18, 0.026);
      }
    }

    if (tier === 4) {
      // Legendary warm synthwave bass chord bloom
      this.playTone(ctx, 'triangle', 220, 220, now, 0.42, 0.07);
      this.playTone(ctx, 'sine', 1760, 1760, now + 0.22, 0.3, 0.045);
    }
  }

  public playSalvage(): void {
    const ctx = this.readyCtx;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastSalvageAt < 0.065) return;
    this.lastSalvageAt = now;
    // Crisp metallic coin / scrap double-chime
    this.playTone(ctx, 'triangle', 1174.66, 1210, now, 0.065, 0.052);
    this.playTone(ctx, 'sine', 1567.98, 1620, now + 0.045, 0.11, 0.062);
    this.playTone(ctx, 'sine', 2349.32, 2349.32, now + 0.05, 0.08, 0.024);
  }

  public playExplosion(heavy = false): void {
    const ctx = this.readyCtx;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (heavy) {
      if (now - this.lastHeavyExplosionAt < 0.09) return;
      if (now - this.lastExplosionAt < 0.04) return;
      this.lastHeavyExplosionAt = now;
      this.lastExplosionAt = now;
    } else {
      if (now - this.lastExplosionAt < 0.075) return;
      this.lastExplosionAt = now;
    }
    const dur = heavy ? 0.34 : 0.14;

    this.playTone(ctx, 'sawtooth', heavy ? 135 : 190, 26, now, dur, heavy ? 0.105 : 0.052);
    if (heavy || this.activeVoices < 10) {
      this.playTone(ctx, 'sine', heavy ? 95 : 125, 24, now, dur * 1.05, heavy ? 0.095 : 0.044);
    }
    this.playNoise(
      ctx,
      now,
      heavy ? 0.3 : 0.12,
      heavy ? 0.085 : 0.042,
      'lowpass',
      heavy ? 1400 : 1100,
      140,
      0.8
    );
  }

  public playSniperTelegraph(): void {
    const ctx = this.readyCtx;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastTelegraphAt < 0.12) return;
    this.lastTelegraphAt = now;
    // Twin rising synth alarm sweep
    this.playTone(ctx, 'sawtooth', 680, 1180, now, 0.09, 0.046);
    this.playTone(ctx, 'square', 920, 1520, now + 0.1, 0.11, 0.042);
  }

  public playLaserFire(): void {
    const ctx = this.readyCtx;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastLaserAt < 0.12) return;
    this.lastLaserAt = now;
    // Heavy synthwave laser beam discharge
    this.playTone(ctx, 'sawtooth', 980, 115, now, 0.24, 0.075);
    this.playTone(ctx, 'square', 490, 72, now, 0.22, 0.046);
    this.playNoise(ctx, now, 0.2, 0.058, 'bandpass', 2200, 380, 1.5);
  }

  public playSquadHit(heroDirect = false): void {
    const ctx = this.readyCtx;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastSquadHitAt < 0.09) return;
    this.lastSquadHitAt = now;

    if (heroDirect) {
      // Heavy shield / hero impact
      this.playTone(ctx, 'sawtooth', 195, 42, now, 0.22, 0.1);
      this.playTone(ctx, 'square', 410, 110, now, 0.14, 0.05);
      this.playNoise(ctx, now, 0.16, 0.062, 'bandpass', 1100, 260, 1.1);
    } else {
      // Trooper loss thud
      this.playTone(ctx, 'triangle', 165, 58, now, 0.13, 0.08);
      this.playTone(ctx, 'sawtooth', 120, 48, now, 0.11, 0.044);
    }
  }

  public playDraftOpen(): void {
    const ctx = this.readyCtx;
    if (!ctx) return;
    const now = ctx.currentTime;
    // Sleek Synth-Terminal power-up arpeggio (D minor 9 synthwave shimmer)
    const chord = [293.66, 440.0, 523.25, 659.25, 880.0];
    chord.forEach((freq, i) => {
      const t = now + i * 0.045;
      this.playTone(ctx, 'triangle', freq, freq * 1.005, t, 0.26, 0.058);
      this.playTone(ctx, 'sine', freq * 2, freq * 2, t + 0.01, 0.2, 0.022);
    });
  }

  public playVictory(): void {
    const ctx = this.readyCtx;
    if (!ctx) return;
    const now = ctx.currentTime;
    // Triumphant Synthwave Outrun chord fanfare (C -> G -> A -> C heroic swell)
    const melody = [
      { freq: 523.25, at: 0.0, dur: 0.16 },
      { freq: 659.25, at: 0.11, dur: 0.16 },
      { freq: 783.99, at: 0.22, dur: 0.18 },
      { freq: 1046.5, at: 0.35, dur: 0.55 },
    ];

    for (const note of melody) {
      const t = now + note.at;
      this.playTone(ctx, 'sawtooth', note.freq, note.freq * 1.003, t, note.dur, 0.062);
      this.playTone(ctx, 'triangle', note.freq * 0.5, note.freq * 0.5, t, note.dur, 0.052);
    }

    // Final lush major chord pad
    const finalChord = [261.63, 329.63, 392.0, 523.25, 783.99];
    for (const freq of finalChord) {
      this.playTone(ctx, 'triangle', freq, freq, now + 0.35, 0.65, 0.042);
    }
  }

  public playComboStinger(combo: ComboId): void {
    const ctx = this.readyCtx;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastComboAt < 0.16) return;
    this.lastComboAt = now;

    switch (combo) {
      case 'superconduct': {
        // Icy high crystalline triangle zap + crisp bandpass hiss
        this.playTone(ctx, 'triangle', 1046.5, 1567.98, now, 0.075, 0.062);
        this.playTone(ctx, 'triangle', 1567.98, 2093.0, now + 0.045, 0.13, 0.054);
        this.playTone(ctx, 'sine', 2093.0, 2637.02, now + 0.07, 0.16, 0.032);
        this.playNoise(ctx, now, 0.14, 0.042, 'bandpass', 3200, 1400, 1.8);
        break;
      }
      case 'meltdown': {
        // Low bubbling saw boom + acid resonant sweep
        this.playTone(ctx, 'sawtooth', 180, 60, now, 0.24, 0.078);
        this.playTone(ctx, 'triangle', 110, 48, now + 0.02, 0.22, 0.058);
        this.playTone(ctx, 'sawtooth', 600, 1400, now + 0.015, 0.18, 0.038);
        this.playNoise(ctx, now, 0.22, 0.046, 'bandpass', 600, 1400, 2.8);
        break;
      }
      case 'thermal_shatter': {
        // Sharp glass-snap + sub thump
        this.playTone(ctx, 'triangle', 1800, 420, now, 0.12, 0.058);
        this.playNoise(ctx, now, 0.13, 0.055, 'highpass', 2400, 1200, 1.4);
        this.playTone(ctx, 'sine', 150, 45, now, 0.2, 0.092);
        this.playTone(ctx, 'sawtooth', 120, 40, now + 0.01, 0.14, 0.04);
        break;
      }
      case 'acid_arc': {
        // Crackling electric arpeggio
        const notes = [523.25, 783.99, 1174.66, 1567.98];
        notes.forEach((freq, i) => {
          const t = now + i * 0.032;
          this.playTone(ctx, i % 2 === 0 ? 'square' : 'triangle', freq, freq * 1.04, t, 0.09, 0.038);
        });
        this.playNoise(ctx, now, 0.14, 0.038, 'bandpass', 2600, 1000, 2.4);
        break;
      }
    }
  }

  public playElementProc(element: ElementId): void {
    const ctx = this.readyCtx;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastElementProcAt < 0.11) return;
    this.lastElementProcAt = now;

    switch (element) {
      case 'cryo':
        this.playTone(ctx, 'sine', 1320, 1760, now, 0.06, 0.024);
        this.playNoise(ctx, now, 0.045, 0.016, 'highpass', 3600, 4800, 1.2);
        break;
      case 'shock':
        this.playTone(ctx, 'square', 880, 1420, now, 0.042, 0.016);
        this.playNoise(ctx, now, 0.04, 0.02, 'bandpass', 2900, 1600, 2.0);
        break;
      case 'plasma':
        this.playTone(ctx, 'sawtooth', 420, 260, now, 0.065, 0.02);
        this.playTone(ctx, 'triangle', 680, 390, now + 0.01, 0.055, 0.016);
        break;
      case 'corrosive':
        this.playTone(ctx, 'triangle', 520, 310, now, 0.06, 0.022);
        this.playNoise(ctx, now, 0.055, 0.018, 'bandpass', 1100, 620, 2.2);
        break;
    }
  }

  public playOrbitalWarning(): void {
    const ctx = this.readyCtx;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastTelegraphAt < 0.12) return;
    this.lastTelegraphAt = now;
    // Rising dual-tone orbital lock sonar chime
    this.playTone(ctx, 'sine', 587.33, 880.0, now, 0.14, 0.052);
    this.playTone(ctx, 'triangle', 1174.66, 1760.0, now, 0.11, 0.026);
    this.playTone(ctx, 'sine', 783.99, 1318.5, now + 0.13, 0.18, 0.054);
    this.playTone(ctx, 'triangle', 1567.98, 2093.0, now + 0.15, 0.14, 0.024);
  }

  public playShieldDeflect(): void {
    const ctx = this.readyCtx;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastDeflectAt < 0.09) return;
    this.lastDeflectAt = now;
    // Crisp metallic ricochet ping
    this.playTone(ctx, 'sine', 1480, 2200, now, 0.07, 0.042);
    this.playTone(ctx, 'triangle', 1110, 1760, now + 0.008, 0.058, 0.028);
  }

  public playCampaignVictory(): void {
    const ctx = this.readyCtx;
    if (!ctx) return;
    const now = ctx.currentTime;
    // Grand ascending synthwave campaign finale fanfare with lush chord bloom
    const fanfare = [
      { freq: 392.0, at: 0.0, dur: 0.16 },
      { freq: 523.25, at: 0.12, dur: 0.18 },
      { freq: 659.25, at: 0.24, dur: 0.18 },
      { freq: 783.99, at: 0.36, dur: 0.22 },
      { freq: 1046.5, at: 0.5, dur: 0.36 },
      { freq: 1318.5, at: 0.68, dur: 0.95 },
    ];
    for (const note of fanfare) {
      const t = now + note.at;
      this.playTone(ctx, 'sawtooth', note.freq, note.freq * 1.004, t, note.dur, 0.062);
      this.playTone(ctx, 'triangle', note.freq * 0.5, note.freq * 0.5, t, note.dur, 0.054);
    }

    // Sub bass resolution
    this.playTone(ctx, 'triangle', 130.81, 130.81, now + 0.68, 1.15, 0.095);
    this.playTone(ctx, 'sine', 65.41, 65.41, now + 0.68, 1.15, 0.08);

    // Lush final Cmaj9 chord bloom
    const bloomChord = [261.63, 329.63, 392.0, 493.88, 587.33, 783.99, 1046.5];
    for (const freq of bloomChord) {
      this.playTone(ctx, 'triangle', freq, freq * 1.002, now + 0.68, 1.15, 0.036);
      this.playTone(ctx, 'sine', freq * 2, freq * 2, now + 0.72, 0.9, 0.014);
    }
  }
}
