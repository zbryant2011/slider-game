import type { Rarity, WeaponArchetype } from './types';
import { RARITY_ORDER } from './loot';

/**
 * Lightweight procedural Web Audio synthesizer for arcade shooter feedback.
 * Zero external audio files required, unlocks cleanly on first touch (iOS Safari safe).
 */
export class SoundFX {
  private ctx: AudioContext | null = null;
  private muted = false;
  private lastShotAt = 0;
  private lastHitAt = 0;

  public unlock(): void {
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
    } catch {
      this.ctx = null;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private get readyCtx(): AudioContext | null {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  public playShot(archetype: WeaponArchetype): void {
    const ctx = this.readyCtx;
    if (!ctx) return;

    const now = ctx.currentTime;
    // Rate-limit audio voices so large squads stay punchy without clipping
    if (now - this.lastShotAt < 0.055) return;
    this.lastShotAt = now;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    switch (archetype) {
      case 'shotgun':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(195, now);
        osc.frequency.exponentialRampToValueAtTime(52, now + 0.085);
        gain.gain.setValueAtTime(0.075, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.start(now);
        osc.stop(now + 0.095);
        break;
      case 'railgun':
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(880, now);
        osc.frequency.exponentialRampToValueAtTime(170, now + 0.11);
        gain.gain.setValueAtTime(0.07, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.115);
        osc.start(now);
        osc.stop(now + 0.12);
        break;
      case 'minigun':
        osc.type = 'square';
        osc.frequency.setValueAtTime(340 + Math.random() * 50, now);
        osc.frequency.exponentialRampToValueAtTime(120, now + 0.035);
        gain.gain.setValueAtTime(0.035, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
        osc.start(now);
        osc.stop(now + 0.042);
        break;
      case 'plasma':
        osc.type = 'sine';
        osc.frequency.setValueAtTime(420, now);
        osc.frequency.exponentialRampToValueAtTime(110, now + 0.11);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.115);
        osc.start(now);
        osc.stop(now + 0.12);
        break;
      default:
        // carbine
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(460, now);
        osc.frequency.exponentialRampToValueAtTime(150, now + 0.048);
        gain.gain.setValueAtTime(0.045, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.052);
        osc.start(now);
        osc.stop(now + 0.055);
        break;
    }
  }

  public playHit(isCrit: boolean): void {
    const ctx = this.readyCtx;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (!isCrit && now - this.lastHitAt < 0.045) return;
    this.lastHitAt = now;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (isCrit) {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(980, now);
      osc.frequency.exponentialRampToValueAtTime(1480, now + 0.07);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      osc.start(now);
      osc.stop(now + 0.09);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(120, now + 0.03);
      gain.gain.setValueAtTime(0.025, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
      osc.start(now);
      osc.stop(now + 0.035);
    }
  }

  public playGateBump(positive: boolean): void {
    const ctx = this.readyCtx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(positive ? 520 : 310, now);
    osc.frequency.exponentialRampToValueAtTime(positive ? 780 : 420, now + 0.07);
    gain.gain.setValueAtTime(0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  public playGateTrigger(positive: boolean): void {
    const ctx = this.readyCtx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = positive ? [523.25, 659.25, 783.99] : [220, 155];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = positive ? 'triangle' : 'sawtooth';
      const t = now + i * 0.045;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(positive ? 0.075 : 0.065, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  public playLootPickup(rarity: Rarity): void {
    const ctx = this.readyCtx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const tier = RARITY_ORDER.indexOf(rarity);
    const baseNotes = [440, 554.37, 659.25, 880, 1108.73];
    const count = Math.min(2 + Math.floor(tier / 1.2), 5);

    for (let i = 0; i < count; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = tier >= 3 ? 'triangle' : 'sine';
      const t = now + i * 0.055;
      osc.frequency.setValueAtTime(baseNotes[i], t);
      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.start(t);
      osc.stop(t + 0.24);
    }
  }

  public playExplosion(heavy = false): void {
    const ctx = this.readyCtx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = heavy ? 0.34 : 0.14;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(heavy ? 120 : 180, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + dur);
    gain.gain.setValueAtTime(heavy ? 0.13 : 0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  public playSquadHit(): void {
    const ctx = this.readyCtx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.16);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.start(now);
    osc.stop(now + 0.19);
  }
}
