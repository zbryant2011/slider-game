import { SoundFX } from './audio';
import { createStarterWeapon, generateWeapon, RARITY_ORDER, RARITY_TABLE } from './loot';
import type { SpriteBank } from './sprites';
import type {
  Bullet,
  DamageNumber,
  DraftOption,
  EffectRing,
  Enemy,
  EnemyKind,
  GateKind,
  HudSnapshot,
  LightningArc,
  LootCrate,
  LootPickup,
  Particle,
  PlayerMods,
  Rarity,
  RunStats,
  UpgradeGate,
  Weapon,
} from './types';

export const WORLD_W = 420;
export const WORLD_H = 760;
const ROAD_LEFT = 40;
const ROAD_RIGHT = WORLD_W - 40;
const ROAD_W = ROAD_RIGHT - ROAD_LEFT;
const ROAD_CENTER = WORLD_W / 2;
const LANE_W = ROAD_W / 2;
const PLAYER_Y = 626;
const WAVE_DURATION = 26; // seconds before boss arrives

export type GameState = 'title' | 'playing' | 'draft' | 'paused' | 'gameover';

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onLootToast: (text: string, color: string) => void;
  onBossDraft: (waveCleared: number, options: DraftOption[]) => void;
  onGameOver: (stats: RunStats, weapon: Weapon) => void;
}

export class LootLaneEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private sprites: SpriteBank | null = null;
  public audio = new SoundFX();
  private callbacks: EngineCallbacks;

  private rafId = 0;
  private lastTs = 0;
  public state: GameState = 'title';

  // Player & Squad
  private playerX = ROAD_CENTER;
  private targetX = ROAD_CENTER;
  private squadCount = 2;
  private weapon: Weapon = createStarterWeapon();
  private mods: PlayerMods = this.createDefaultMods();
  private fireCooldown = 0;
  private muzzleFlashTimer = 0;
  private playerHurtFlash = 0;
  private shieldChargeProgress = 0;

  // Input state
  private dragging = false;
  private keys = { left: false, right: false };

  // World & Wave state
  private roadScroll = 0;
  private shakeTime = 0;
  private shakeIntensity = 0;
  private wave = 1;
  private waveTimer = 0;
  private bossActive = false;
  private bossBannerTimer = 0;
  private spawnTimer = 0.8;
  private patternIndex = 0;
  private nextEntityId = 1;
  private hudSyncTimer = 0;

  // Entities
  private bullets: Bullet[] = [];
  private enemies: Enemy[] = [];
  private gates: UpgradeGate[] = [];
  private crates: LootCrate[] = [];
  private pickups: LootPickup[] = [];
  private dmgNumbers: DamageNumber[] = [];
  private particles: Particle[] = [];
  private rings: EffectRing[] = [];
  private arcs: LightningArc[] = [];

  // Stats
  private stats: RunStats = this.createEmptyStats();

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D Canvas context unavailable');
    this.ctx = ctx;
    this.callbacks = callbacks;

    this.handleResize();
    window.addEventListener('resize', this.handleResize);
    this.bindInputs();
  }

  public setSprites(sprites: SpriteBank): void {
    this.sprites = sprites;
  }

  public startLoop(): void {
    if (this.rafId) return;
    this.lastTs = performance.now();
    const tick = (now: number) => {
      const dt = Math.min((now - this.lastTs) / 1000, 0.05);
      this.lastTs = now;
      try {
        this.update(dt);
        this.render();
      } catch (err) {
        console.error('LootLane frame error:', err);
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public startNewRun(): void {
    this.audio.unlock();
    this.playerX = ROAD_CENTER;
    this.targetX = ROAD_CENTER;
    this.squadCount = 2;
    this.weapon = createStarterWeapon();
    this.mods = this.createDefaultMods();
    this.fireCooldown = 0.1;
    this.muzzleFlashTimer = 0;
    this.playerHurtFlash = 0;
    this.shieldChargeProgress = 0;

    this.wave = 1;
    this.waveTimer = 0;
    this.bossActive = false;
    this.bossBannerTimer = 0;
    this.spawnTimer = 0.65;
    this.patternIndex = 0;

    this.bullets = [];
    this.enemies = [];
    this.gates = [];
    this.crates = [];
    this.pickups = [];
    this.dmgNumbers = [];
    this.particles = [];
    this.rings = [];
    this.arcs = [];

    this.stats = this.createEmptyStats();
    this.state = 'playing';
    this.emitHud();
  }

  public setPaused(paused: boolean): void {
    if (this.state === 'playing' && paused) {
      this.state = 'paused';
    } else if (this.state === 'paused' && !paused) {
      this.state = 'playing';
      this.lastTs = performance.now();
    }
  }

  public getStats(): RunStats {
    return { ...this.stats };
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      wave: this.wave,
      score: Math.floor(this.stats.score),
      waveProgress: this.bossActive ? 1 : Math.min(1, this.waveTimer / WAVE_DURATION),
      phaseLabel: this.bossActive ? 'BOSS ENCOUNTER' : `SECTOR 0${this.wave} HIGHWAY`,
      squadCount: this.squadCount,
      armorShield: this.mods.armorShield,
      weapon: this.weapon,
      effectiveTeamDps: this.getEffectiveTeamDps(),
      mods: { ...this.mods },
    };
  }

  public selectDraftOption(option: DraftOption): void {
    if (this.state !== 'draft') return;
    this.audio.unlock();
    if (option.type === 'weapon' && option.weapon) {
      this.equipWeapon(option.weapon);
    } else if (option.applyPerk) {
      option.applyPerk();
      this.audio.playLootPickup(option.rarity);
      this.callbacks.onLootToast(option.title.toUpperCase(), RARITY_TABLE[option.rarity].color);
    }

    // Advance to next wave cleanly
    this.wave += 1;
    this.stats.wave = this.wave;
    this.waveTimer = 0;
    this.bossActive = false;
    this.spawnTimer = 1.0;
    this.state = 'playing';
    this.lastTs = performance.now();
    this.emitHud();
  }

  private createDefaultMods(): PlayerMods {
    return {
      fireRateMult: 1,
      damageMult: 1,
      critChanceAdd: 0,
      extraPellets: 0,
      armorShield: 1,
    };
  }

  private createEmptyStats(): RunStats {
    return {
      wave: 1,
      score: 0,
      kills: 0,
      highestCrit: 0,
      cratesBroken: 0,
      weaponsLooted: 0,
      maxSquad: 2,
    };
  }

  private handleResize = (): void => {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.round(rect.width * dpr));
    this.canvas.height = Math.max(1, Math.round(rect.height * dpr));
  };

  private bindInputs(): void {
    const stageEl = this.canvas.parentElement ?? this.canvas;

    const clientXToWorldX = (clientX: number): number => {
      const rect = this.canvas.getBoundingClientRect();
      const norm = (clientX - rect.left) / Math.max(1, rect.width);
      // Map the comfortable middle 74% of the screen to 100% of the highway width
      // so one-handed thumb sweeps easily reach both left and right guardrails
      const roadPad = 0.13;
      const roadNorm = (norm - roadPad) / (1 - roadPad * 2);
      return this.clampPlayerX(ROAD_LEFT + roadNorm * ROAD_W);
    };

    const isInteractiveUi = (target: EventTarget | null): boolean => {
      return target instanceof Element && Boolean(target.closest('button, .overlay:not(.hidden)'));
    };

    const moveToClientX = (clientX: number, instant = false) => {
      const nextX = clientXToWorldX(clientX);
      this.targetX = nextX;
      if (instant) {
        this.playerX = nextX;
      }
    };

    // ---- Dedicated Touch Controller (non-passive, immune to pointercancel) ----
    let activeTouchId: number | null = null;

    stageEl.addEventListener(
      'touchstart',
      (e) => {
        if (isInteractiveUi(e.target)) return;
        this.audio.unlock();
        if (this.state !== 'playing' || e.changedTouches.length === 0) return;
        e.preventDefault();
        const t = e.changedTouches[0];
        activeTouchId = t.identifier;
        this.dragging = true;
        moveToClientX(t.clientX, false);
      },
      { passive: false }
    );

    window.addEventListener(
      'touchmove',
      (e) => {
        if (this.state !== 'playing' || e.touches.length === 0) return;
        let t: Touch | null = null;
        if (activeTouchId !== null) {
          for (let i = 0; i < e.touches.length; i++) {
            if (e.touches[i].identifier === activeTouchId) {
              t = e.touches[i];
              break;
            }
          }
        }
        if (!t && this.dragging) {
          t = e.touches[0];
          activeTouchId = t.identifier;
        }
        if (!t) return;
        e.preventDefault();
        this.dragging = true;
        // 1:1 instant thumb lock while actively sliding
        moveToClientX(t.clientX, true);
      },
      { passive: false }
    );

    const endTouch = (e: TouchEvent) => {
      if (e.touches.length === 0) {
        activeTouchId = null;
        this.dragging = false;
      } else if (activeTouchId !== null) {
        let stillActive = false;
        for (let i = 0; i < e.touches.length; i++) {
          if (e.touches[i].identifier === activeTouchId) stillActive = true;
        }
        if (!stillActive) {
          activeTouchId = e.touches[0].identifier;
        }
      }
    };
    window.addEventListener('touchend', endTouch);
    window.addEventListener('touchcancel', endTouch);

    // ---- Dedicated Mouse / Pen Pointer Controller ----
    let mouseDown = false;

    stageEl.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' || isInteractiveUi(e.target)) return;
      this.audio.unlock();
      if (this.state !== 'playing') return;
      e.preventDefault();
      mouseDown = true;
      this.dragging = true;
      moveToClientX(e.clientX, false);
    });

    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || this.state !== 'playing') return;
      if (!mouseDown && (e.buttons & 1) === 0) return;
      mouseDown = true;
      this.dragging = true;
      moveToClientX(e.clientX, true);
    });

    const endMouse = (e?: PointerEvent) => {
      if (e && e.pointerType === 'touch') return;
      mouseDown = false;
      if (activeTouchId === null) this.dragging = false;
    };
    window.addEventListener('pointerup', endMouse);
    window.addEventListener('blur', () => {
      mouseDown = false;
      activeTouchId = null;
      this.dragging = false;
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') this.keys.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') this.keys.right = true;
      if (e.key === 'Escape' && (this.state === 'playing' || this.state === 'paused')) {
        this.setPaused(this.state === 'playing');
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') this.keys.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') this.keys.right = false;
    });
  }

  private clampPlayerX(x: number): number {
    const margin = Math.min(50, 22 + Math.sqrt(this.squadCount) * 5.5);
    return Math.max(ROAD_LEFT + margin, Math.min(ROAD_RIGHT - margin, x));
  }

  private getEffectiveTeamDps(): number {
    const w = this.weapon;
    const dmg = w.damage * this.mods.damageMult;
    const fr = w.fireRate * this.mods.fireRateMult;
    const pellets = w.pellets + this.mods.extraPellets;
    const crit = Math.min(0.92, w.critChance + this.mods.critChanceAdd);
    const critFactor = 1 + crit * (w.critMult - 1);
    return Math.round(dmg * pellets * fr * critFactor * this.squadCount);
  }

  private equipWeapon(next: Weapon): void {
    this.weapon = next;
    this.stats.weaponsLooted += 1;
    const meta = RARITY_TABLE[next.rarity];
    this.audio.playLootPickup(next.rarity);
    this.callbacks.onLootToast(`${meta.label}: ${next.name}`, meta.color);
    this.spawnFloatingText(this.playerX, PLAYER_Y - 46, `${meta.label} EQUIPPED!`, meta.color, 1.15, true);
    this.emitHud();
  }

  // ==================== UPDATE SIMULATION ====================

  private update(dt: number): void {
    // Keep road scrolling smoothly on title screen for ambient life
    if (this.state === 'title') {
      this.roadScroll = (this.roadScroll + 150 * dt) % 80;
      return;
    }

    if (this.state !== 'playing') return;

    const scrollSpeed = this.bossActive ? 155 : 225 + Math.min(this.wave * 10, 90);
    this.roadScroll = (this.roadScroll + scrollSpeed * dt) % 80;

    // Keyboard movement fallback
    const keySpeed = 460;
    if (this.keys.left) this.targetX = this.clampPlayerX(this.targetX - keySpeed * dt);
    if (this.keys.right) this.targetX = this.clampPlayerX(this.targetX + keySpeed * dt);

    // Smooth rapid glide for tap-to-lane & keyboard (active thumb/mouse slides lock 1:1 immediately)
    this.playerX += (this.targetX - this.playerX) * Math.min(1, dt * 36);
    this.playerX = this.clampPlayerX(this.playerX);

    if (this.muzzleFlashTimer > 0) this.muzzleFlashTimer -= dt;
    if (this.playerHurtFlash > 0) this.playerHurtFlash -= dt;
    if (this.bossBannerTimer > 0) this.bossBannerTimer -= dt;
    if (this.shakeTime > 0) this.shakeTime -= dt;

    // Wave progression & spawning
    if (!this.bossActive) {
      this.waveTimer += dt;
      this.spawnTimer -= dt;
      if (this.waveTimer >= WAVE_DURATION) {
        this.spawnBoss();
      } else if (this.spawnTimer <= 0) {
        this.spawnEncounterPattern();
      }
    } else {
      // Boss periodically spawns light flank drones to keep lane steering lively
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = 3.2;
        const boss = this.enemies.find((e) => e.kind === 'boss');
        if (boss) {
          this.spawnEnemy('drone', ROAD_LEFT + 44 + Math.random() * 45, boss.y + 30);
          this.spawnEnemy('drone', ROAD_RIGHT - 44 - Math.random() * 45, boss.y + 30);
        }
      }
    }

    // Auto-fire squad weapons
    this.updateShooting(dt);

    // Update entities
    this.updateBullets(dt);
    this.updateGates(dt);
    this.updateCrates(dt);
    this.updatePickups(dt);
    this.updateEnemies(dt);
    this.updateVfx(dt);

    // Throttled HUD sync
    this.hudSyncTimer -= dt;
    if (this.hudSyncTimer <= 0) {
      this.hudSyncTimer = 0.1;
      this.emitHud();
    }
  }

  private getTrooperPositions(): Array<{ x: number; y: number }> {
    const visible = Math.min(this.squadCount, 15);
    const out: Array<{ x: number; y: number }> = [];
    // Tactical chevron / tight cluster formation
    const rows = [1, 3, 4, 4, 3];
    let remaining = visible;
    let rowIdx = 0;

    while (remaining > 0 && rowIdx < rows.length) {
      const countInRow = Math.min(remaining, rows[rowIdx]);
      const spacing = 22;
      const startX = this.playerX - ((countInRow - 1) * spacing) / 2;
      const y = PLAYER_Y + rowIdx * 20;
      for (let i = 0; i < countInRow; i++) {
        out.push({ x: startX + i * spacing, y });
      }
      remaining -= countInRow;
      rowIdx += 1;
    }
    return out;
  }

  private updateShooting(dt: number): void {
    this.fireCooldown -= dt;
    if (this.fireCooldown > 0) return;

    const effectiveFireRate = this.weapon.fireRate * this.mods.fireRateMult;
    this.fireCooldown = 1 / Math.max(0.5, effectiveFireRate);
    this.muzzleFlashTimer = 0.055;

    const troopers = this.getTrooperPositions();
    // Cap simultaneous bullet streams for clean visuals while preserving 100% of squad DPS!
    const maxStreams = Math.min(troopers.length, 7);
    const damageScalePerStream = this.squadCount / maxStreams;
    const pellets = this.weapon.pellets + this.mods.extraPellets;
    const critChance = Math.min(0.92, this.weapon.critChance + this.mods.critChanceAdd);

    for (let s = 0; s < maxStreams; s++) {
      // Pick evenly spaced troopers from formation
      const idx = Math.floor((s * troopers.length) / maxStreams);
      const origin = troopers[idx];

      for (let p = 0; p < pellets; p++) {
        if (this.bullets.length >= 240) break;
        const isCrit = Math.random() < critChance;
        const spreadOffset =
          pellets === 1
            ? (Math.random() - 0.5) * this.weapon.spreadRad
            : ((p / (pellets - 1)) - 0.5) * this.weapon.spreadRad + (Math.random() - 0.5) * 0.03;

        const baseDmg = this.weapon.damage * this.mods.damageMult * damageScalePerStream;
        const dmg = Math.max(1, Math.round(baseDmg * (isCrit ? this.weapon.critMult : 1)));

        this.bullets.push({
          x: origin.x + (Math.random() - 0.5) * 4,
          y: origin.y - 20,
          vx: Math.sin(spreadOffset) * this.weapon.bulletSpeed,
          vy: -Math.cos(spreadOffset) * this.weapon.bulletSpeed,
          damage: dmg,
          isCrit,
          archetype: this.weapon.archetype,
          rarity: this.weapon.rarity,
          pierceLeft: this.weapon.pierce,
          splashRadius: this.weapon.splashRadius,
          chainCount: this.weapon.chainCount,
          bossBonus: this.weapon.bossBonus,
          hitIds: new Set<number>(),
          life: 1.5,
        });
      }
    }

    this.audio.playShot(this.weapon.archetype);
  }

  private updateBullets(dt: number): void {
    let killedBoss = false;

    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;

      if (b.life <= 0 || b.y < -30 || b.x < ROAD_LEFT - 20 || b.x > ROAD_RIGHT + 20) {
        this.bullets.splice(i, 1);
        continue;
      }

      let consumed = false;

      // 1. Check Upgrade Gates (shootable!)
      for (const g of this.gates) {
        if (g.consumed || b.hitIds.has(g.id)) continue;
        if (b.x >= g.x && b.x <= g.x + g.w && b.y >= g.y && b.y <= g.y + g.h) {
          b.hitIds.add(g.id);
          this.damageGate(g, b.damage);
          this.spawnSparks(b.x, b.y, g.value >= 0 ? '#4ade80' : '#f87171', 2);
          consumed = true;
          break;
        }
      }
      if (consumed) {
        this.bullets.splice(i, 1);
        continue;
      }

      // 2. Check Loot Crates
      for (let ci = this.crates.length - 1; ci >= 0; ci--) {
        const c = this.crates[ci];
        if (b.hitIds.has(c.id)) continue;
        if (b.x >= c.x - c.w / 2 && b.x <= c.x + c.w / 2 && b.y >= c.y - c.h / 2 && b.y <= c.y + c.h / 2) {
          b.hitIds.add(c.id);
          const dmg = Math.round(b.damage * (1 + b.bossBonus));
          c.hp -= dmg;
          c.hitFlash = 0.08;
          this.spawnDamageNumber(b.x, b.y - 6, dmg, b.isCrit);
          this.spawnSparks(b.x, b.y, RARITY_TABLE[c.rarity].color, 3);
          this.audio.playHit(b.isCrit);

          if (c.hp <= 0) {
            this.breakLootCrate(c);
            this.crates.splice(ci, 1);
          }

          if (b.pierceLeft > 0) {
            b.pierceLeft -= 1;
          } else {
            consumed = true;
          }
          break;
        }
      }
      if (consumed) {
        this.bullets.splice(i, 1);
        continue;
      }

      // 3. Check Enemies (deferred dead sweep prevents mid-loop array mutation crashes!)
      for (let ei = 0; ei < this.enemies.length; ei++) {
        const e = this.enemies[ei];
        if (!e || e.dead || e.hp <= 0 || b.hitIds.has(e.id)) continue;
        const dx = b.x - e.x;
        const dy = b.y - e.y;
        const hitR = e.radius + 7;
        if (dx * dx + dy * dy <= hitR * hitR) {
          b.hitIds.add(e.id);
          const mult = e.kind === 'boss' || e.kind === 'raider' ? 1 + b.bossBonus : 1;
          const finalDmg = Math.round(b.damage * mult);
          if (this.hitEnemy(e, finalDmg, b.isCrit, b.x, b.y)) killedBoss = true;

          if (b.splashRadius > 0) {
            if (this.triggerSplash(b.x, b.y, b.splashRadius, Math.round(finalDmg * 0.6), e.id)) killedBoss = true;
          }
          if (b.chainCount > 0) {
            if (this.triggerChainLightning(e, b.chainCount, Math.round(finalDmg * 0.55))) killedBoss = true;
          }

          if (b.pierceLeft > 0) {
            b.pierceLeft -= 1;
          } else {
            consumed = true;
            break;
          }
        }
      }

      if (consumed) {
        this.bullets.splice(i, 1);
      }
    }

    // Single safe sweep of all enemies killed this frame
    this.enemies = this.enemies.filter((e) => !e.dead);

    if (killedBoss && this.state === 'playing') {
      this.triggerBossDraft();
    }
  }

  private hitEnemy(e: Enemy, dmg: number, isCrit: boolean, hitX: number, hitY: number): boolean {
    if (e.dead) return false;
    e.hp -= dmg;
    e.hitFlash = 0.085;
    if (isCrit && dmg > this.stats.highestCrit) {
      this.stats.highestCrit = dmg;
    }
    this.spawnDamageNumber(hitX, hitY - 8, dmg, isCrit);
    this.spawnSparks(hitX, hitY, isCrit ? '#fbbf24' : '#fb923c', isCrit ? 5 : 2);
    this.audio.playHit(isCrit);

    if (e.hp <= 0) {
      return this.killEnemy(e);
    }
    return false;
  }

  private triggerSplash(x: number, y: number, radius: number, splashDmg: number, ignoreId: number): boolean {
    let killedBoss = false;
    this.rings.push({
      x,
      y,
      radius: 8,
      maxRadius: radius,
      color: '#fb923c',
      life: 0.22,
      maxLife: 0.22,
    });
    for (let i = 0; i < this.enemies.length; i++) {
      const target = this.enemies[i];
      if (!target || target.dead || target.id === ignoreId || target.hp <= 0) continue;
      const dist = Math.hypot(target.x - x, target.y - y);
      if (dist <= radius + target.radius) {
        target.hp -= splashDmg;
        target.hitFlash = 0.08;
        this.spawnDamageNumber(target.x, target.y - 10, splashDmg, false, '#fb923c');
        if (target.hp <= 0) {
          if (this.killEnemy(target)) killedBoss = true;
        }
      }
    }
    return killedBoss;
  }

  private triggerChainLightning(origin: Enemy, jumps: number, chainDmg: number): boolean {
    let killedBoss = false;
    const visited = new Set<number>([origin.id]);
    let currX = origin.x;
    let currY = origin.y;

    for (let j = 0; j < jumps; j++) {
      let best: Enemy | null = null;
      let bestDist = 135;
      for (const cand of this.enemies) {
        if (!cand || cand.dead || cand.hp <= 0 || visited.has(cand.id)) continue;
        const d = Math.hypot(cand.x - currX, cand.y - currY);
        if (d < bestDist) {
          bestDist = d;
          best = cand;
        }
      }
      if (!best) break;
      visited.add(best.id);
      this.arcs.push({
        x1: currX,
        y1: currY,
        x2: best.x,
        y2: best.y,
        color: '#38bdf8',
        life: 0.14,
        maxLife: 0.14,
      });
      best.hp -= chainDmg;
      best.hitFlash = 0.08;
      this.spawnDamageNumber(best.x, best.y - 12, chainDmg, false, '#38bdf8');
      currX = best.x;
      currY = best.y;
      if (best.hp <= 0) {
        if (this.killEnemy(best)) killedBoss = true;
      }
    }
    return killedBoss;
  }

  private killEnemy(e: Enemy): boolean {
    if (e.dead) return false;
    e.dead = true;

    this.stats.kills += 1;
    this.stats.score += e.score;

    // Vampiric / Aegis weapon affix recharges shield on kills
    if (this.weapon.shieldOnKill > 0 && this.mods.armorShield < 4) {
      this.shieldChargeProgress += this.weapon.shieldOnKill;
      if (this.shieldChargeProgress >= 1) {
        this.shieldChargeProgress -= 1;
        this.mods.armorShield += 1;
        this.spawnFloatingText(this.playerX, PLAYER_Y - 36, '+1 SHIELD', '#38bdf8', 0.95, true);
      }
    }

    const isBoss = e.kind === 'boss';
    this.audio.playExplosion(isBoss);
    this.addShake(isBoss ? 12 : e.kind === 'raider' ? 4 : 2, isBoss ? 0.35 : 0.12);
    this.spawnSparks(e.x, e.y, isBoss ? '#fbbf24' : '#f97316', isBoss ? 34 : 11);
    this.rings.push({
      x: e.x,
      y: e.y,
      radius: 8,
      maxRadius: isBoss ? 92 : e.radius * 1.9,
      color: isBoss ? '#fbbf24' : '#f97316',
      life: isBoss ? 0.38 : 0.2,
      maxLife: isBoss ? 0.38 : 0.2,
    });

    // Occasional direct weapon drop from Raiders!
    if (e.dropsLoot && !isBoss) {
      const weapon = generateWeapon(this.wave, undefined, 1);
      this.pickups.push({
        id: this.nextEntityId++,
        x: e.x,
        y: e.y,
        vy: 105,
        weapon,
        pulse: 0,
        collected: false,
      });
    }

    if (isBoss) {
      this.spawnFloatingText(e.x, e.y, 'BOSS SLAIN!', '#fbbf24', 1.4, true);
      return true;
    }
    return false;
  }

  private damageGate(g: UpgradeGate, dmg: number): void {
    g.hitFlash = 0.08;
    if (g.value >= g.maxValue) return;

    g.charge += dmg;
    while (g.charge >= g.chargeNeeded && g.value < g.maxValue) {
      g.charge -= g.chargeNeeded;
      const wasNeg = g.value < 0;
      g.value = Math.min(g.maxValue, g.value + g.step);
      this.audio.playGateBump(g.value >= 0);

      if (wasNeg && g.value >= 0) {
        this.spawnFloatingText(g.x + g.w / 2, g.y - 8, 'GATE FLIPPED!', '#4ade80', 1.05, true);
        this.spawnSparks(g.x + g.w / 2, g.y + g.h / 2, '#4ade80', 10);
      }
      // Make subsequent upgrades progressively cost slightly more DPS
      g.chargeNeeded = Math.round(g.chargeNeeded * 1.18);
    }
  }

  private updateGates(dt: number): void {
    const gateSpeed = 122 + Math.min(this.wave * 5, 45);
    for (let i = this.gates.length - 1; i >= 0; i--) {
      const g = this.gates[i];
      g.y += gateSpeed * dt;
      if (g.hitFlash > 0) g.hitFlash -= dt;

      // Check player crossing the gate line
      if (!g.consumed && g.y + g.h >= PLAYER_Y - 12 && g.y <= PLAYER_Y + 20) {
        if (this.playerX >= g.x - 10 && this.playerX <= g.x + g.w + 10) {
          g.consumed = true;
          this.applyGateEffect(g);
        }
      }

      if (g.consumed || g.y > WORLD_H + 50) {
        this.gates.splice(i, 1);
      }
    }
  }

  private applyGateEffect(g: UpgradeGate): void {
    const positive = g.value >= 0;
    this.audio.playGateTrigger(positive);

    let callout = '';
    let color = positive ? '#4ade80' : '#f87171';

    switch (g.kind) {
      case 'squad': {
        if (g.value > 0) {
          this.squadCount += g.value;
          this.stats.maxSquad = Math.max(this.stats.maxSquad, this.squadCount);
          callout = `+${g.value} SQUAD!`;
        } else if (g.value < 0) {
          this.damageSquad(Math.abs(g.value));
          callout = `${g.value} SQUAD!`;
        } else {
          callout = '+0 SQUAD';
          color = '#cbd5e1';
        }
        break;
      }
      case 'fireRate':
        this.mods.fireRateMult = Number((this.mods.fireRateMult + g.value / 100).toFixed(2));
        callout = `+${g.value}% FIRE RATE`;
        color = '#38bdf8';
        break;
      case 'damage':
        this.mods.damageMult = Number((this.mods.damageMult + g.value / 100).toFixed(2));
        callout = `+${g.value}% DAMAGE`;
        color = '#fbbf24';
        break;
      case 'crit':
        this.mods.critChanceAdd = Math.min(0.65, this.mods.critChanceAdd + g.value / 100);
        callout = `+${g.value}% CRIT`;
        color = '#f472b6';
        break;
      case 'multishot':
        this.mods.extraPellets += g.value;
        callout = `+${g.value} MULTISHOT!`;
        color = '#fbbf24';
        break;
    }

    this.spawnFloatingText(this.playerX, PLAYER_Y - 36, callout, color, 1.15, true);
    this.spawnSparks(this.playerX, PLAYER_Y - 12, color, 14);
    this.emitHud();
  }

  private updateCrates(dt: number): void {
    for (let i = this.crates.length - 1; i >= 0; i--) {
      const c = this.crates[i];
      c.y += c.vy * dt;
      if (c.hitFlash > 0) c.hitFlash -= dt;

      // Crates that pass the player simply slide past safely (missed loot!)
      if (c.y > WORLD_H + 60) {
        this.crates.splice(i, 1);
      }
    }
  }

  private breakLootCrate(c: LootCrate): void {
    this.stats.cratesBroken += 1;
    this.stats.score += 120 * this.wave;
    const meta = RARITY_TABLE[c.rarity];
    this.audio.playExplosion(false);
    this.addShake(5, 0.14);
    this.spawnSparks(c.x, c.y, meta.color, 20);
    this.rings.push({
      x: c.x,
      y: c.y,
      radius: 10,
      maxRadius: 58,
      color: meta.color,
      life: 0.28,
      maxLife: 0.28,
    });

    this.pickups.push({
      id: this.nextEntityId++,
      x: c.x,
      y: c.y,
      vy: 105,
      weapon: c.guaranteedWeapon,
      pulse: 0,
      collected: false,
    });
  }

  private updatePickups(dt: number): void {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.y += p.vy * dt;
      p.pulse += dt * 6;

      // Pickup collision with squad
      if (!p.collected && Math.abs(p.y - PLAYER_Y) < 34 && Math.abs(p.x - this.playerX) < 52) {
        p.collected = true;
        this.equipWeapon(p.weapon);
      }

      if (p.collected || p.y > WORLD_H + 80) {
        this.pickups.splice(i, 1);
      }
    }
  }

  private updateEnemies(dt: number): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.wobblePhase += dt * 5;
      e.y += e.vy * dt;
      if (e.kind === 'boss') {
        // Boss gently strafes across lanes
        e.x = ROAD_CENTER + Math.sin(e.wobblePhase * 0.25) * 86;
      } else {
        e.x += e.vx * dt;
        // Gently herd drones toward squad when very close
        if (e.y > PLAYER_Y - 170) {
          const pull = Math.sign(this.playerX - e.x) * (e.kind === 'drone' ? 32 : 16);
          e.x += pull * dt;
        }
        e.x = Math.max(ROAD_LEFT + e.radius, Math.min(ROAD_RIGHT - e.radius, e.x));
      }

      if (e.hitFlash > 0) e.hitFlash -= dt;

      // Collision with player squad
      const squadRadius = Math.min(54, 22 + Math.sqrt(this.squadCount) * 6);
      const dist = Math.hypot(e.x - this.playerX, e.y - (PLAYER_Y + 8));
      if (dist <= e.radius + squadRadius * 0.72) {
        this.damageSquad(e.damage);
        this.spawnSparks(e.x, e.y, '#ef4444', 16);
        if (e.kind !== 'boss') {
          this.enemies.splice(i, 1);
        } else {
          // Boss bounces back up slightly after slamming squad
          e.y -= 95;
        }
        continue;
      }

      // Past bottom of screen
      if (e.y > WORLD_H + 50) {
        this.enemies.splice(i, 1);
      }
    }
  }

  private damageSquad(amount: number): void {
    let remaining = amount;
    if (this.mods.armorShield > 0) {
      const absorbed = Math.min(this.mods.armorShield, remaining);
      this.mods.armorShield -= absorbed;
      remaining -= absorbed;
      this.spawnFloatingText(this.playerX, PLAYER_Y - 30, 'SHIELD BLOCK!', '#38bdf8', 1.0, true);
    }

    if (remaining > 0) {
      this.squadCount = Math.max(0, this.squadCount - remaining);
      this.playerHurtFlash = 0.25;
      this.addShake(9, 0.22);
      this.audio.playSquadHit();
      this.spawnFloatingText(this.playerX, PLAYER_Y - 24, `-${remaining} SQUAD`, '#ef4444', 1.15, true);
    } else {
      this.audio.playGateBump(true);
      this.addShake(4, 0.12);
    }

    this.emitHud();

    if (this.squadCount <= 0) {
      this.state = 'gameover';
      this.callbacks.onGameOver(this.getStats(), this.weapon);
    }
  }

  private updateVfx(dt: number): void {
    for (let i = this.dmgNumbers.length - 1; i >= 0; i--) {
      const d = this.dmgNumbers[i];
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.vy += 170 * dt;
      d.life -= dt;
      if (d.life <= 0) this.dmgNumbers.splice(i, 1);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.gravity) p.vy += p.gravity * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      const t = 1 - r.life / r.maxLife;
      r.radius = r.maxRadius * t;
      if (r.life <= 0) this.rings.splice(i, 1);
    }

    for (let i = this.arcs.length - 1; i >= 0; i--) {
      this.arcs[i].life -= dt;
      if (this.arcs[i].life <= 0) this.arcs.splice(i, 1);
    }
  }

  // ==================== WAVE DIRECTOR & SPAWNING ====================

  private spawnEncounterPattern(): void {
    const teamDps = Math.max(45, this.getEffectiveTeamDps());
    // Smooth interval scaling
    this.spawnTimer = Math.max(2.05, 3.05 - this.wave * 0.1);
    const pat = this.patternIndex % 4;
    this.patternIndex += 1;

    const gateLane: 'left' | 'right' = Math.random() < 0.5 ? 'left' : 'right';
    const otherLane: 'left' | 'right' = gateLane === 'left' ? 'right' : 'left';
    const otherCenter = otherLane === 'left' ? ROAD_LEFT + LANE_W / 2 : ROAD_CENTER + LANE_W / 2;

    if (pat === 0) {
      // Classic Slider Dilemma: Shootable Gate on one side vs Enemy Squad on the other!
      const isSquadGate = Math.random() < 0.65;
      this.spawnGate(gateLane, isSquadGate ? 'squad' : this.pickStatGateKind(), teamDps, isSquadGate);
      this.spawnEnemyPack(otherCenter, 3 + Math.min(this.wave, 4));
    } else if (pat === 1) {
      // Looter-Shooter Crate Run: Destructible Armored Loot Crate vs Raider escort!
      const minRarity = this.wave >= 3 ? 2 : 1;
      const crateRarity = this.rollCrateRarity(minRarity);
      this.spawnLootCrate(gateLane, crateRarity, teamDps);
      this.spawnEnemy('raider', otherCenter, -52);
      this.spawnEnemy('drone', otherCenter - 34, -90);
      this.spawnEnemy('drone', otherCenter + 34, -90);
    } else if (pat === 2) {
      // Dual Upgrade Gate Choice: Squad vs Weapon Stat Mod!
      this.spawnGate('left', 'squad', teamDps, true);
      this.spawnGate('right', this.pickStatGateKind(), teamDps, false);
      // Light vanguard drones behind so player stays engaged
      this.spawnEnemy('drone', ROAD_CENTER - 55, -145);
      this.spawnEnemy('drone', ROAD_CENTER + 55, -145);
    } else {
      // Mixed Highway Ambush: Drones in left lane, Raider + staggered Loot Crate in opposite/offset lane
      this.spawnEnemyPack(ROAD_LEFT + LANE_W / 2, 3 + Math.min(this.wave, 3));
      this.spawnEnemy('raider', ROAD_CENTER + LANE_W / 2, -55);
      if (Math.random() < 0.6) {
        this.spawnLootCrate('right', this.rollCrateRarity(1), teamDps, -155);
      }
    }
  }

  private pickStatGateKind(): GateKind {
    const r = Math.random();
    if (r < 0.38) return 'fireRate';
    if (r < 0.72) return 'damage';
    return 'crit';
  }

  private rollCrateRarity(minIdx: number): Rarity {
    const w = generateWeapon(this.wave, undefined, minIdx);
    return w.rarity;
  }

  private spawnGate(lane: 'left' | 'right', kind: GateKind, teamDps: number, allowNegativeStart: boolean): void {
    const x = lane === 'left' ? ROAD_LEFT + 6 : ROAD_CENTER + 4;
    const w = LANE_W - 10;
    const h = 58;

    let value = 1;
    let step = 1;
    let maxValue = 4;
    let chargeNeeded = Math.round(teamDps * 0.56);

    if (kind === 'squad') {
      value = allowNegativeStart && Math.random() < 0.75 ? -(1 + Math.floor(Math.random() * 3)) : 1;
      step = 1;
      maxValue = 4;
      chargeNeeded = Math.round(teamDps * 0.72);
    } else if (kind === 'fireRate') {
      value = 8;
      step = 5;
      maxValue = 28;
    } else if (kind === 'damage') {
      value = 10;
      step = 6;
      maxValue = 34;
    } else if (kind === 'crit') {
      value = 6;
      step = 4;
      maxValue = 22;
    }

    this.gates.push({
      id: this.nextEntityId++,
      lane,
      x,
      y: -h - 10,
      w,
      h,
      kind,
      value,
      step,
      charge: 0,
      chargeNeeded: Math.max(30, chargeNeeded),
      maxValue,
      hitFlash: 0,
      consumed: false,
    });
  }

  private spawnLootCrate(lane: 'left' | 'right', rarity: Rarity, teamDps: number, startY = -50): void {
    const cx = lane === 'left' ? ROAD_LEFT + LANE_W / 2 : ROAD_CENTER + LANE_W / 2;
    const tierIdx = RARITY_ORDER.indexOf(rarity);
    // Higher-tier crates take slightly more focused fire to crack open!
    const hp = Math.max(45, Math.round(teamDps * (0.72 + tierIdx * 0.24)));
    const weapon = generateWeapon(this.wave, rarity);

    this.crates.push({
      id: this.nextEntityId++,
      x: cx,
      y: startY,
      w: 74,
      h: 50,
      vy: 112,
      hp,
      maxHp: hp,
      rarity,
      hitFlash: 0,
      guaranteedWeapon: weapon,
    });
  }

  private spawnEnemyPack(centerX: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const offsetX = ((i % 3) - 1) * 38 + (Math.random() - 0.5) * 14;
      const offsetY = -36 - Math.floor(i / 3) * 44 - Math.random() * 14;
      const isRaider = i === 0 && Math.random() < 0.35 + this.wave * 0.05;
      this.spawnEnemy(isRaider ? 'raider' : 'drone', centerX + offsetX, offsetY);
    }
  }

  private spawnEnemy(kind: EnemyKind, x: number, y: number): void {
    const waveMult = Math.pow(1.32, this.wave - 1);
    const clampedX = Math.max(ROAD_LEFT + 28, Math.min(ROAD_RIGHT - 28, x));

    if (kind === 'drone') {
      const hp = Math.round(30 * waveMult);
      this.enemies.push({
        id: this.nextEntityId++,
        kind,
        x: clampedX,
        y,
        vx: (Math.random() - 0.5) * 18,
        vy: 122 + Math.min(this.wave * 6, 55),
        radius: 20,
        hp,
        maxHp: hp,
        damage: 1,
        score: 30 * this.wave,
        hitFlash: 0,
        wobblePhase: Math.random() * Math.PI * 2,
        dropsLoot: false,
      });
    } else if (kind === 'raider') {
      const hp = Math.round(98 * waveMult);
      this.enemies.push({
        id: this.nextEntityId++,
        kind,
        x: clampedX,
        y,
        vx: 0,
        vy: 86 + Math.min(this.wave * 4, 38),
        radius: 27,
        hp,
        maxHp: hp,
        damage: 2,
        score: 95 * this.wave,
        hitFlash: 0,
        wobblePhase: Math.random() * Math.PI * 2,
        dropsLoot: Math.random() < 0.28,
      });
    }
  }

  private spawnBoss(): void {
    this.bossActive = true;
    this.bossBannerTimer = 2.4;
    this.spawnTimer = 2.6;

    const teamDps = Math.max(85, this.getEffectiveTeamDps());
    const hp = Math.round(Math.max(480 * Math.pow(1.55, this.wave - 1), teamDps * 5.2));

    this.enemies.push({
      id: this.nextEntityId++,
      kind: 'boss',
      x: ROAD_CENTER,
      y: -75,
      vx: 0,
      vy: 38 + Math.min(this.wave * 2, 16),
      radius: 50,
      hp,
      maxHp: hp,
      damage: 4,
      score: 650 * this.wave,
      hitFlash: 0,
      wobblePhase: 0,
      dropsLoot: true,
    });

    this.audio.playGateTrigger(false);
    this.emitHud();
  }

  private triggerBossDraft(): void {
    this.state = 'draft';

    // Roll 3 exciting RPG cache cards:
    // Card 1: Guaranteed Rare/Epic/Legendary Weapon for next wave!
    const minWeaponTier = this.wave >= 3 ? 3 : 2;
    const dropWeapon = generateWeapon(this.wave + 1, undefined, minWeaponTier);
    const dpsDelta = dropWeapon.dps - this.weapon.dps;
    const deltaStr = dpsDelta >= 0 ? `+${dpsDelta} DPS` : `${dpsDelta} DPS`;

    const weaponCard: DraftOption = {
      id: 'draft-weapon',
      type: 'weapon',
      title: dropWeapon.name,
      subtitle: `${dropWeapon.archetype.toUpperCase()} • ${dropWeapon.affixLabel}`,
      rarity: dropWeapon.rarity,
      badge: `${RARITY_TABLE[dropWeapon.rarity].label} WEAPON`,
      stats: [
        `${dropWeapon.dps} DPS (${deltaStr})`,
        `${Math.round(dropWeapon.critChance * 100)}% CRIT`,
        `${dropWeapon.fireRate.toFixed(1)}/s`,
      ],
      weapon: dropWeapon,
    };

    // Card 2: Squad Reinforcement + Armor Shield
    const squadBonus = 3 + Math.min(this.wave, 4);
    const squadCard: DraftOption = {
      id: 'draft-squad',
      type: 'perk',
      title: `Drop Pod: +${squadBonus} Troopers`,
      subtitle: 'Reinforce your firing line + restore +2 Armor Shields',
      rarity: 'rare',
      badge: 'SQUAD REINFORCEMENT',
      stats: [`+${squadBonus} SQUAD`, '+2 ARMOR SHIELD'],
      applyPerk: () => {
        this.squadCount += squadBonus;
        this.stats.maxSquad = Math.max(this.stats.maxSquad, this.squadCount);
        this.mods.armorShield = Math.min(5, this.mods.armorShield + 2);
      },
    };

    // Card 3: High-Impact Cybernetic Mod
    const perkRoll = Math.random();
    let perkCard: DraftOption;
    if (perkRoll < 0.34) {
      perkCard = {
        id: 'draft-multishot',
        type: 'perk',
        title: 'Twin-Linked Barrels',
        subtitle: 'Every trooper fires +1 extra projectile per volley',
        rarity: 'legendary',
        badge: 'LEGENDARY CYBER-MOD',
        stats: ['+1 MULTISHOT', '+10% DMG'],
        applyPerk: () => {
          this.mods.extraPellets += 1;
          this.mods.damageMult = Number((this.mods.damageMult + 0.1).toFixed(2));
        },
      };
    } else if (perkRoll < 0.68) {
      perkCard = {
        id: 'draft-overdrive',
        type: 'perk',
        title: 'Hyper-Cycling Triggers',
        subtitle: 'Massive permanent boost to squad fire rate & crit chance',
        rarity: 'epic',
        badge: 'EPIC CYBER-MOD',
        stats: ['+30% FIRE RATE', '+12% CRIT'],
        applyPerk: () => {
          this.mods.fireRateMult = Number((this.mods.fireRateMult + 0.3).toFixed(2));
          this.mods.critChanceAdd = Math.min(0.75, this.mods.critChanceAdd + 0.12);
        },
      };
    } else {
      perkCard = {
        id: 'draft-heavy',
        type: 'perk',
        title: 'Depleted Tungsten Rounds',
        subtitle: 'Heavy kinetic core boost to all weapon damage',
        rarity: 'epic',
        badge: 'EPIC CYBER-MOD',
        stats: ['+38% BASE DMG', '+1 ARMOR SHIELD'],
        applyPerk: () => {
          this.mods.damageMult = Number((this.mods.damageMult + 0.38).toFixed(2));
          this.mods.armorShield = Math.min(5, this.mods.armorShield + 1);
        },
      };
    }

    this.callbacks.onBossDraft(this.wave, [weaponCard, squadCard, perkCard]);
  }

  // ==================== VFX HELPERS ====================

  private addShake(intensity: number, duration: number): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  private spawnDamageNumber(x: number, y: number, amount: number, isCrit: boolean, overrideColor?: string): void {
    if (this.dmgNumbers.length > 55) this.dmgNumbers.shift();
    this.dmgNumbers.push({
      x: x + (Math.random() - 0.5) * 14,
      y,
      vx: (Math.random() - 0.5) * 42,
      vy: isCrit ? -115 : -82,
      text: isCrit ? `${amount}!` : `${amount}`,
      color: overrideColor ?? (isCrit ? '#fbbf24' : '#f8fafc'),
      scale: isCrit ? 1.28 : 0.92,
      life: isCrit ? 0.68 : 0.5,
      maxLife: isCrit ? 0.68 : 0.5,
      isCrit,
    });
  }

  private spawnFloatingText(x: number, y: number, text: string, color: string, scale = 1, isCrit = false): void {
    this.dmgNumbers.push({
      x,
      y,
      vx: 0,
      vy: -56,
      text,
      color,
      scale,
      life: 0.95,
      maxLife: 0.95,
      isCrit,
    });
  }

  private spawnSparks(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 140) this.particles.shift();
      const angle = Math.random() * Math.PI * 2;
      const speed = 50 + Math.random() * 170;
      const life = 0.18 + Math.random() * 0.25;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 2.2 + Math.random() * 3.2,
        color,
        life,
        maxLife: life,
        gravity: 160,
      });
    }
  }

  private emitHud(): void {
    this.callbacks.onHudUpdate(this.getHudSnapshot());
  }

  // ==================== RENDERING ====================

  private render(): void {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;

    ctx.save();
    ctx.clearRect(0, 0, cw, ch);

    // Map logical 420x760 world to canvas cleanly (cover width / preserve crispness)
    const scaleX = cw / WORLD_W;
    const scaleY = ch / WORLD_H;
    ctx.scale(scaleX, scaleY);

    // Screen shake
    if (this.shakeTime > 0) {
      const mag = this.shakeIntensity * (this.shakeTime / 0.25);
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    this.drawDesertHighway(ctx);
    this.drawGates(ctx);
    this.drawPickups(ctx);
    this.drawCrates(ctx);
    this.drawEnemies(ctx);
    this.drawBullets(ctx);
    this.drawSquad(ctx);
    this.drawEffects(ctx);
    this.drawDamageNumbers(ctx);
    this.drawBossBanner(ctx);

    // Subtle red vignette on squad hurt
    if (this.playerHurtFlash > 0) {
      ctx.fillStyle = `rgba(239, 68, 68, ${this.playerHurtFlash * 0.7})`;
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    }

    ctx.restore();
  }

  private drawDesertHighway(ctx: CanvasRenderingContext2D): void {
    // Warm sunlit desert canyon floor outside the highway bridge
    ctx.fillStyle = '#5c3b28';
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Subtle desert strata bands scrolling outside the road
    ctx.fillStyle = '#4c3020';
    for (let y = -80 + this.roadScroll; y < WORLD_H + 80; y += 80) {
      ctx.fillRect(0, y, ROAD_LEFT, 26);
      ctx.fillRect(ROAD_RIGHT, y + 36, WORLD_W - ROAD_RIGHT, 26);
    }

    // Highway asphalt deck
    const roadGrad = ctx.createLinearGradient(ROAD_LEFT, 0, ROAD_RIGHT, 0);
    roadGrad.addColorStop(0, '#2a2724');
    roadGrad.addColorStop(0.5, '#34302c');
    roadGrad.addColorStop(1, '#2a2724');
    ctx.fillStyle = roadGrad;
    ctx.fillRect(ROAD_LEFT, 0, ROAD_W, WORLD_H);

    // Tire wear tracks in each lane for tactile surface depth
    ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
    ctx.fillRect(ROAD_LEFT + 34, 0, 26, WORLD_H);
    ctx.fillRect(ROAD_LEFT + 106, 0, 26, WORLD_H);
    ctx.fillRect(ROAD_CENTER + 34, 0, 26, WORLD_H);
    ctx.fillRect(ROAD_CENTER + 106, 0, 26, WORLD_H);

    // Subtle horizontal road expansion joints
    ctx.strokeStyle = 'rgba(255, 240, 220, 0.05)';
    ctx.lineWidth = 2;
    for (let y = -80 + this.roadScroll; y < WORLD_H + 80; y += 80) {
      ctx.beginPath();
      ctx.moveTo(ROAD_LEFT, y);
      ctx.lineTo(ROAD_RIGHT, y);
      ctx.stroke();
    }

    // Warm amber dashed center lane divider
    ctx.fillStyle = 'rgba(245, 158, 11, 0.72)';
    for (let y = -80 + this.roadScroll; y < WORLD_H + 80; y += 80) {
      ctx.fillRect(ROAD_CENTER - 3, y + 8, 6, 40);
    }

    // Concrete / metallic armored guardrails
    ctx.fillStyle = '#78716c';
    ctx.fillRect(ROAD_LEFT - 10, 0, 10, WORLD_H);
    ctx.fillRect(ROAD_RIGHT, 0, 10, WORLD_H);

    // Hazard-painted steel guardrail posts
    for (let y = -80 + this.roadScroll; y < WORLD_H + 80; y += 80) {
      ctx.fillStyle = '#d97706';
      ctx.fillRect(ROAD_LEFT - 10, y + 10, 10, 16);
      ctx.fillRect(ROAD_RIGHT, y + 10, 10, 16);
      ctx.fillStyle = '#292524';
      ctx.fillRect(ROAD_LEFT - 8, y + 26, 6, 6);
      ctx.fillRect(ROAD_RIGHT + 2, y + 26, 6, 6);
    }

    // Subtle danger line where player squad defends
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.18)';
    ctx.setLineDash([8, 8]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ROAD_LEFT + 6, PLAYER_Y + 32);
    ctx.lineTo(ROAD_RIGHT - 6, PLAYER_Y + 32);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  private drawGates(ctx: CanvasRenderingContext2D): void {
    for (const g of this.gates) {
      const positive = g.value >= 0;
      const isStat = g.kind !== 'squad';
      const primary = isStat
        ? g.kind === 'fireRate'
          ? '#38bdf8'
          : g.kind === 'crit'
            ? '#f472b6'
            : '#fbbf24'
        : positive
          ? '#22c55e'
          : '#ef4444';

      const fillAlpha = g.hitFlash > 0 ? 0.52 : 0.28;

      ctx.save();
      // Energy barrier panel
      ctx.fillStyle = this.hexToRgba(primary, fillAlpha);
      this.roundRect(ctx, g.x, g.y, g.w, g.h, 10);
      ctx.fill();

      // Top & bottom metallic projector bars
      ctx.fillStyle = '#292524';
      ctx.fillRect(g.x - 2, g.y - 3, g.w + 4, 7);
      ctx.fillRect(g.x - 2, g.y + g.h - 4, g.w + 4, 7);

      // Border glow
      ctx.strokeStyle = g.hitFlash > 0 ? '#ffffff' : primary;
      ctx.lineWidth = 2.5;
      this.roundRect(ctx, g.x, g.y, g.w, g.h, 10);
      ctx.stroke();

      // Label text
      const sign = g.value > 0 ? '+' : '';
      let mainText = `${sign}${g.value}`;
      let subText = 'SQUAD';
      if (g.kind === 'fireRate') {
        mainText = `+${g.value}%`;
        subText = 'FIRE RATE';
      } else if (g.kind === 'damage') {
        mainText = `+${g.value}%`;
        subText = 'DAMAGE';
      } else if (g.kind === 'crit') {
        mainText = `+${g.value}%`;
        subText = 'CRIT CHANCE';
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 24px "Chakra Petch", system-ui, sans-serif';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.strokeText(mainText, g.x + g.w / 2, g.y + 22);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(mainText, g.x + g.w / 2, g.y + 22);

      ctx.font = '800 10px "JetBrains Mono", monospace';
      ctx.fillStyle = primary;
      ctx.fillText(subText, g.x + g.w / 2, g.y + 41);

      // Shoot-to-charge progress strip inside gate bottom
      if (g.value < g.maxValue) {
        const pct = Math.min(1, g.charge / g.chargeNeeded);
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(g.x + 12, g.y + g.h - 10, g.w - 24, 4);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(g.x + 12, g.y + g.h - 10, (g.w - 24) * pct, 4);
      } else {
        ctx.font = '800 9px "JetBrains Mono", monospace';
        ctx.fillStyle = '#fef08a';
        ctx.fillText('MAXED', g.x + g.w - 26, g.y + 13);
      }
      ctx.restore();
    }
  }

  private drawCrates(ctx: CanvasRenderingContext2D): void {
    for (const c of this.crates) {
      const meta = RARITY_TABLE[c.rarity];
      ctx.save();

      // Subtle rarity underglow aura
      ctx.fillStyle = this.hexToRgba(meta.color, 0.28);
      ctx.beginPath();
      ctx.ellipse(c.x, c.y + 4, c.w * 0.56, c.h * 0.58, 0, 0, Math.PI * 2);
      ctx.fill();

      if (this.sprites?.ready) {
        if (c.hitFlash > 0) ctx.filter = 'brightness(1.9)';
        ctx.drawImage(this.sprites.crate, c.x - c.w / 2, c.y - c.h / 2, c.w, c.h);
        ctx.filter = 'none';
      } else {
        ctx.fillStyle = '#3f3f46';
        ctx.fillRect(c.x - c.w / 2, c.y - c.h / 2, c.w, c.h);
      }

      // Rarity header badge + live HP readout
      const pct = Math.max(0, c.hp / c.maxHp);
      const barW = c.w + 6;
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillRect(c.x - barW / 2, c.y - c.h / 2 - 15, barW, 8);
      ctx.fillStyle = meta.color;
      ctx.fillRect(c.x - barW / 2 + 1, c.y - c.h / 2 - 14, (barW - 2) * pct, 6);

      ctx.textAlign = 'center';
      ctx.font = '800 10px "JetBrains Mono", monospace';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      const label = `${meta.label} • ${Math.max(1, Math.ceil(c.hp))}`;
      ctx.strokeText(label, c.x, c.y - c.h / 2 - 20);
      ctx.fillStyle = meta.color;
      ctx.fillText(label, c.x, c.y - c.h / 2 - 20);
      ctx.restore();
    }
  }

  private drawPickups(ctx: CanvasRenderingContext2D): void {
    for (const p of this.pickups) {
      const meta = RARITY_TABLE[p.weapon.rarity];
      const delta = p.weapon.dps - this.weapon.dps;
      const isUpgrade = delta >= 0;

      ctx.save();
      // Borderlands-style vertical loot pillar beam!
      const beamGrad = ctx.createLinearGradient(p.x, p.y - 115, p.x, p.y + 8);
      beamGrad.addColorStop(0, 'rgba(0,0,0,0)');
      beamGrad.addColorStop(1, meta.beamColor);
      ctx.fillStyle = beamGrad;
      ctx.fillRect(p.x - 10, p.y - 115, 20, 120);

      // Glowing pickup core orb
      const r = 15 + Math.sin(p.pulse) * 2.5;
      ctx.fillStyle = meta.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 0.48, 0, Math.PI * 2);
      ctx.fill();

      // Floating comparison card so player decides whether to grab or dodge!
      const cardW = 138;
      const cardH = 38;
      const cx = Math.max(ROAD_LEFT + cardW / 2 + 4, Math.min(ROAD_RIGHT - cardW / 2 - 4, p.x));
      const cy = p.y - 46;

      ctx.fillStyle = 'rgba(18, 15, 13, 0.92)';
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = 2;
      this.roundRect(ctx, cx - cardW / 2, cy - cardH / 2, cardW, cardH, 8);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = '800 10.5px "Chakra Petch", sans-serif';
      ctx.fillStyle = meta.color;
      const shortName = p.weapon.name.length > 18 ? `${p.weapon.name.slice(0, 17)}…` : p.weapon.name;
      ctx.fillText(shortName, cx, cy - 5);

      ctx.font = '800 11px "JetBrains Mono", monospace';
      ctx.fillStyle = isUpgrade ? '#4ade80' : '#f87171';
      const arrow = isUpgrade ? `▲ +${delta} DPS` : `▼ ${delta} DPS`;
      ctx.fillText(`${arrow} • ${p.weapon.archetype.toUpperCase()}`, cx, cy + 11);

      ctx.restore();
    }
  }

  private drawEnemies(ctx: CanvasRenderingContext2D): void {
    for (const e of this.enemies) {
      ctx.save();
      const wobble = Math.sin(e.wobblePhase) * (e.kind === 'boss' ? 1.5 : 2.5);

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
      ctx.beginPath();
      ctx.ellipse(e.x, e.y + e.radius * 0.65, e.radius * 0.95, e.radius * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();

      if (this.sprites?.ready) {
        const img =
          e.kind === 'boss'
            ? this.sprites.boss
            : e.kind === 'raider'
              ? this.sprites.raider
              : this.sprites.drone;
        const size = e.radius * 2.35;
        const aspect = img.width / img.height;
        const dw = aspect >= 1 ? size : size * aspect;
        const dh = aspect >= 1 ? size / aspect : size;
        if (e.hitFlash > 0) ctx.filter = 'brightness(2.2)';
        ctx.drawImage(img, e.x - dw / 2 + wobble, e.y - dh / 2, dw, dh);
        ctx.filter = 'none';
      } else {
        ctx.fillStyle = e.kind === 'boss' ? '#f59e0b' : '#ef4444';
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // Enemy HP bar
      if (e.hp < e.maxHp || e.kind === 'boss' || e.kind === 'raider') {
        const bw = e.kind === 'boss' ? 112 : e.radius * 1.9;
        const bh = e.kind === 'boss' ? 9 : 5;
        const bx = e.x - bw / 2;
        const by = e.y - e.radius - (e.kind === 'boss' ? 18 : 10);
        const pct = Math.max(0, e.hp / e.maxHp);

        ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = e.kind === 'boss' ? '#f59e0b' : '#ef4444';
        ctx.fillRect(bx + 1, by + 1, (bw - 2) * pct, bh - 2);

        if (e.kind === 'boss') {
          ctx.textAlign = 'center';
          ctx.font = '800 10px "JetBrains Mono", monospace';
          ctx.fillStyle = '#fef08a';
          ctx.fillText(`JUGGERNAUT • ${Math.max(0, Math.ceil(e.hp))} HP`, e.x, by - 5);
        }
      }
      ctx.restore();
    }
  }

  private drawSquad(ctx: CanvasRenderingContext2D): void {
    const troopers = this.getTrooperPositions();
    const rarColor = RARITY_TABLE[this.weapon.rarity].color;

    // Optional energy shield dome around squad
    if (this.mods.armorShield > 0) {
      ctx.save();
      const domeR = Math.min(58, 28 + Math.sqrt(this.squadCount) * 6.5);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(this.playerX, PLAYER_Y + 12, domeR, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
      ctx.restore();
    }

    for (let i = 0; i < troopers.length; i++) {
      const t = troopers[i];
      ctx.save();

      // Contact shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.beginPath();
      ctx.ellipse(t.x, t.y + 14, 13, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Muzzle flash
      if (this.muzzleFlashTimer > 0 && i < 7) {
        ctx.fillStyle = rarColor;
        ctx.beginPath();
        ctx.arc(t.x, t.y - 22, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(t.x, t.y - 22, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }

      if (this.sprites?.ready) {
        const h = 44;
        const w = h * (this.sprites.player.width / this.sprites.player.height);
        ctx.drawImage(this.sprites.player, t.x - w / 2, t.y - h / 2, w, h);
      } else {
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(t.x, t.y, 14, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Crisp Squad Counter & Shield Pips directly beneath squad
    ctx.save();
    const badgeY = PLAYER_Y + (troopers.length > 4 ? 70 : 44);
    ctx.fillStyle = 'rgba(18, 15, 13, 0.85)';
    ctx.strokeStyle = rarColor;
    ctx.lineWidth = 1.6;
    this.roundRect(ctx, this.playerX - 30, badgeY - 11, 60, 22, 11);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 12px "JetBrains Mono", monospace';
    ctx.fillStyle = '#ffffff';
    const shieldStr = this.mods.armorShield > 0 ? ` 🛡${this.mods.armorShield}` : '';
    ctx.fillText(`x${this.squadCount}${shieldStr}`, this.playerX, badgeY);

    // Subtle horizontal slider track so thumb/cursor tracking feels crisp & tactile
    const railY = 698;
    ctx.strokeStyle = 'rgba(245, 232, 210, 0.14)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ROAD_LEFT + 22, railY);
    ctx.lineTo(ROAD_RIGHT - 22, railY);
    ctx.stroke();

    ctx.fillStyle = this.dragging ? '#f59e0b' : 'rgba(245, 158, 11, 0.72)';
    this.roundRect(ctx, this.playerX - 18, railY - 4, 36, 8, 4);
    ctx.fill();
    ctx.restore();
  }

  private drawBullets(ctx: CanvasRenderingContext2D): void {
    for (const b of this.bullets) {
      const color = b.isCrit ? '#fde047' : RARITY_TABLE[b.rarity].color;
      ctx.save();
      if (b.archetype === 'railgun') {
        ctx.strokeStyle = color;
        ctx.lineWidth = b.isCrit ? 4.5 : 3.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - b.vx * 0.028, b.y - b.vy * 0.028);
        ctx.stroke();
      } else if (b.archetype === 'plasma') {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.isCrit ? 6.5 : 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(b.x, b.y, 2.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = color;
        ctx.lineWidth = b.archetype === 'shotgun' ? 3 : 2.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - b.vx * 0.018, b.y - b.vy * 0.018);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawEffects(ctx: CanvasRenderingContext2D): void {
    // Shockwave rings
    for (const r of this.rings) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, r.life / r.maxLife);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Chain lightning arcs
    for (const a of this.arcs) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, a.life / a.maxLife);
      ctx.strokeStyle = a.color;
      ctx.lineWidth = 2.6;
      const midX = (a.x1 + a.x2) / 2 + (Math.random() - 0.5) * 18;
      const midY = (a.y1 + a.y2) / 2 + (Math.random() - 0.5) * 18;
      ctx.beginPath();
      ctx.moveTo(a.x1, a.y1);
      ctx.lineTo(midX, midY);
      ctx.lineTo(a.x2, a.y2);
      ctx.stroke();
      ctx.restore();
    }

    // Sparks
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      ctx.restore();
    }
  }

  private drawDamageNumbers(ctx: CanvasRenderingContext2D): void {
    for (const d of this.dmgNumbers) {
      ctx.save();
      const alpha = Math.min(1, (d.life / d.maxLife) * 1.6);
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const fontSize = Math.round((d.isCrit ? 17 : 13) * d.scale);
      ctx.font = `900 ${fontSize}px "JetBrains Mono", monospace`;
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
      ctx.strokeText(d.text, d.x, d.y);
      ctx.fillStyle = d.color;
      ctx.fillText(d.text, d.x, d.y);
      ctx.restore();
    }
  }

  private drawBossBanner(ctx: CanvasRenderingContext2D): void {
    if (this.bossBannerTimer <= 0) return;
    ctx.save();
    const alpha = Math.min(1, this.bossBannerTimer);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(220, 38, 38, 0.88)';
    ctx.fillRect(0, 178, WORLD_W, 44);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 18px "Chakra Petch", sans-serif';
    ctx.fillStyle = '#fef08a';
    ctx.fillText(`⚠ WAVE ${this.wave} JUGGERNAUT INCOMING ⚠`, WORLD_W / 2, 200);
    ctx.restore();
  }

  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  private hexToRgba(hex: string, alpha: number): string {
    const clean = hex.replace('#', '');
    const num = parseInt(clean, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
}
