# Loot Lane (`slider-game`) — Phase 4 PixiJS/WebGL Migration & Visual Overhaul Spec

> **Status:** Locked Design & Implementation Handoff Spec
> **Purpose:** Self-contained, decision-complete design and engineering blueprint for an orchestrator agent to migrate Loot Lane from immediate-mode Canvas 2D to **PixiJS v8 (WebGL)**, eliminate late-game mobile thermal throttling and frame stutter, make all **6 weapon archetypes**, **4 elements**, and **4 signature combos** unmistakably distinct, and elevate world/unit/boss visuals using **Nano Banana (`generate_image`)** texture atlases — without altering combat balance or sacrificing instant GitHub Pages / single-file deployment.

---

## 1. Current Baseline & Verified Bottlenecks

### Repo Layout & Stack
- Vanilla TypeScript + Vite 8 (`package.json`), strict TS (`verbatimModuleSyntax`, `noUnusedLocals`, `noUnusedParameters`, `erasableSyntaxOnly` in `tsconfig.json`).
- Dual build targets in `vite.config.ts`:
  - `npm run build` (`tsc && vite build`) — deploys to GitHub Pages via `.github/workflows/deploy-pages.yml`.
  - `npm run build:single` (`SINGLEFILE=1 vite build`) — inlines assets into a single HTML file (`assetsInlineLimit: 100000000`).
- Canonical world coordinate space (`src/game/config/balance.ts`): `420 × 760` world units (`ROAD_LEFT = 34`, `ROAD_RIGHT = 386`, `ROAD_W = 352`, 3 lanes of `117.33 px`, `PLAYER_Y = 586`, `DEFENSE_LINE_Y = 620`, `SLIDER_Y = 662`).
- Simulation and rendering are **already cleanly decoupled** via `RenderState` (`src/game/types.ts:927-986`):
  - `src/game/engine.ts` (~8,625 lines) owns loop, physics, pools, audio triggers, and emits `RenderState` to `this.renderer.render(ctx, cw, ch, renderState)` (`engine.ts:8547-8623`).
  - `src/game/renderer.ts` (~5,892 lines) implements `SynthwaveRenderer` in 100% procedural Canvas 2D.
  - `src/game/sprites.ts` & `src/assets/sprites/` contain **5 already-crafted high-quality PNGs** that are **currently unused by `SynthwaveRenderer`**:
    - `player_trooper.png` (`94×160`, 23.7 KB) — facing UP (`-Y`), slate-blue/orange armor, dark cel ink outline.
    - `enemy_drone.png` (`144×110`, 28.1 KB) — facing DOWN (`+Y`), 6-legged weathered industrial spider-bot with glowing red eye.
    - `enemy_raider.png` (`160×157`, 47.4 KB) — facing DOWN (`+Y`), bulky red/steel armored twin-cannon bruiser mech.
    - `enemy_boss.png` (`240×219`, 96.8 KB) — facing DOWN (`+Y`), yellow/black hazard-striped heavy dreadnought with glowing reactor chest.
    - `loot_crate.png` (`160×103`, 31.5 KB) — chamfered gunmetal steel chest with brass corners and glowing cyan center core.
  - `src/game/audio.ts` (~754 lines) synthesizes Web Audio SFX.
  - `src/main.ts` (~4,284 lines), `index.html` (~874 lines), & `src/style.css` (~4,213 lines) own the DOM HUD, modals, and `DEV` drawer (`F9` / `` ` ``).

### Verified Performance / Thermal Culprits
| Area | Finding | Location |
| :--- | :--- | :--- |
| **Damage numbers** | Up to ~85–90 numbers/frame; each does `save()`/`restore()`, per-number `ctx.font` churn, `strokeText()` + `fillText()`; overcrits (`critTier === 2`) also trigger **`ctx.shadowBlur = 12`** + a second `'OVERCRIT!'` stroke pass. | `src/game/renderer.ts:5499-5572` |
| **Bullets** | Up to 480 active bullets each call `save()`/`restore()`, `translate()`, `rotate()`, `scale()`, uncached `hexToRgba()` parsing, and 3–4 `roundRect()`/`arc()` fills. `ricochet_disc` calls `createLinearGradient()` *per bullet per frame*. | `src/game/renderer.ts:5032-5260`, `5878-5890` |
| **Effects** | Every ring (≤48), zap (≤45), and particle (≤220) calls `ctx.save()`/`restore()` + `globalAlpha`. | `src/game/renderer.ts:5442-5493` |
| **Gradients** | 38 `createLinearGradient` + 10 `createRadialGradient` calls across `renderer.ts`, including full-screen backdrop/deck gradients rebuilt each frame. | `src/game/renderer.ts:155-240` |
| **CSS compositor** | 11 `backdrop-filter: blur(6px–10px)` rules (8 of which overlay live 60 fps gameplay + 1 on `#debug-panel`) force mobile browsers to re-blur the full canvas every frame. | `src/style.css` (lines 131, 201, 240, 278, 393, 458, 625, 807, 1114, 1767, 1846) |
| **Canvas DPR** | `devicePixelRatio` capped at `2` (4× pixel fill rate on modern phones); no `{ alpha: false }` context hint. | `src/game/engine.ts:287`, `1033-1035` |
| **GC / array churn** | Four `.filter()` allocations at end of `updateBullets`; `this.enemies.find()` per homing rocket; `ELEMENT_IDS.filter()` on status procs; `this.enemies.filter().slice(0,2)` on overcrit chain; `.splice()` / `.shift()` in hot loops; `acquireBullet()` linearly scans 480 slots from `0`. | `src/game/engine.ts:331-350`, `2423-2439`, `2840`, `2867-2875`, `2971-2975`, `8436`, `8490` |
| **Config mismatch** | `BALANCE.maxActiveBullets` is `560`, but `initBulletPool()` allocates `480`. | `src/game/config/balance.ts:34`, `src/game/engine.ts:300` |
| **Unbounded Map** | `trooperDmgBuffer` never prunes dead entity IDs. | `src/game/engine.ts:240`, `8412-8420` |
| **Audio voices** | `playGateBump()` has no cooldown; overcrits spawn 5 oscillators at once with no voice ceiling. | `src/game/audio.ts:443-466` |

### Verified Visual Overlap Culprits
1. **Cyan Pile-Up:**
   - `elements.ts`: **Cryo** (`#38e8ff` / `#7df9ff`) and **Shock** (`#00f0ff` / `#a5f3fc`) are virtually identical.
   - `weapons.ts`: **Pulse Repeater** (`#22d3ee`), **Volt Rail-Lance** (`#38bdf8`), and **Ricochet Disc** (`#00f0ff`) all read as the same cyan—and `MANUFACTURER_TABLE` mirrors the same overlap (`kestrel`, `meridian`, `parallax`).
2. **Crits Erase Elemental Identity:** `renderer.ts:5042-5045` disables elemental tinting whenever `isCrit` is true (`!isCrit`), causing high-crit late-game builds to lose their element color completely.
3. **Subtle Status Feedback:** `drawStatusPips()` (`renderer.ts:3357-3406`) draws tiny `6.2 px` emoji circles that vanish in mobile combat swarms.
4. **Equal Visual Weight Between Trooper Spam & Hero Fire:** Trooper bullets currently scale at `0.82×` with full glow capsules, visually competing with Hero shots and enemy telegraphs.

---

## 2. Goals, Hard Budgets, Non-Goals & Guardrails

### Goals & Numeric Performance Budgets
| Metric | Target / Hard Ceiling |
| :--- | :--- |
| **Frame Rate (430×932 Stress Preset)** | Steady **60 fps** (`p95 frame time ≤ 16.7 ms` on desktop/modern mobile; `≤ 20 ms` on mid-tier phones) |
| **Peak Combat Draw Calls (PixiJS)** | **≤ 28 draw calls** (target `12–22`) under 100 troopers + 40 enemies + boss + combos |
| **GPU Texture VRAM (Uncompressed)** | **≤ 16 MB** total (≤ 3 × `1024×1024` atlases + cached biome backdrops + `BitmapFont`s) |
| **VFX Atlas Compressed Size** | **≤ 350 KB** (`vfx_atlas.png`) |
| **World/Enemy + Boss Atlases Size** | **≤ 550 KB** each (`entities_atlas.png`, `bosses_atlas.png`) |
| **`npm run build:single` Total HTML** | **≤ 2.2 MB** total (check and log byte size at every phase gate) |
| **Readability** | All 6 weapons, 4 elements, 4 combos, and enemy hazards readable in `< 0.5 s` at `430×932` portrait scale |

### Non-Goals
- Do **not** alter combat DPS, drop odds, wave pacing, or progression balance during this work.
- Do **not** rewrite `engine.ts` game rules, `config/` progression systems, or the HTML/CSS HUD layout structure.
- Do **not** build Phase 4 backlog gameplay features (`docs/design/phase-4-backlog.md`: Daily Runs, Seed Cards, multi-BGM tracks) inside this effort.
- Do **not** wrap in Capacitor / native shells (keep instant web + GitHub Pages deployment).

### Engineering Guardrails (`AGENTS.md`)
- Work on feature branch(es); open PRs against `main`.
- Keep all tuning numbers (caps, hex/numeric colors, VFX scales/durations, quality tiers, DPR ceilings) centralized in `src/game/config/` (`vfx.ts`, `elements.ts`, `weapons.ts`, `balance.ts`).
- Respect `tsconfig.json` strict rules (`import type`, `noUnusedLocals`, `noUnusedParameters`, `erasableSyntaxOnly`).
- Verify `npm run build` and `npm run build:single` at every phase gate.
- Verify visually and interactively in `430×932` portrait via Vite dev daemon (`http://localhost:5173`), `.url.json` preview card, and browser subagent + `DEV` drawer stress tools.

---

## 3. Target Architecture & Scene Graph

### Directory & Module Layout
```text
scripts/
└── pack_atlas.py              # Reproducible Pillow sprite cleaner, 2px padding extruder & Pixi v8 atlas packer
src/assets/
├── sprites/                   # Existing 5 PNGs + packed Phase 4 atlases (entities_atlas, bosses_atlas)
└── vfx/                       # Packed Phase 1 VFX atlas (vfx_atlas.png + vfx_atlas.json)
src/game/
├── config/
│   ├── elements.ts            # Locked Phase 1 Element & Combo palettes
│   ├── weapons.ts             # Locked Phase 1 Weapon & Manufacturer palettes
│   └── vfx.ts                 # NEW: Weapon/Element/Combo VFX profiles, pool caps, QualityTier configs
├── engine.ts                  # Unchanged game rules + Phase 0 GC/pool fixes + live renderer swap hook
├── renderer.ts                # Legacy Canvas 2D renderer (fallback until Phase 5 sign-off)
└── render/
    ├── types.ts               # GameRenderer interface, QualityTier, RendererMode, RendererPerfStats
    ├── canvasRenderer.ts      # Thin adapter wrapping SynthwaveRenderer to GameRenderer
    ├── pixiRenderer.ts        # Top-level PixiJS v8 scene graph orchestrator + context-loss handler
    ├── assetBank.ts           # Loads atlases + bakes procedural Canvas fallbacks once + BitmapFont install
    ├── spritePools.ts         # Fixed-size O(1) Sprite / BitmapText pools (zero per-frame allocations)
    ├── backdropLayer.ts       # Cached per-biome backdrops + RoadGridShader / scrolling seams & guardrails
    ├── entityLayer.ts         # Acid pools, telegraphs, gates, barriers, barrels, crates, drops, enemies, bosses, squad
    ├── combatVfxLayer.ts      # Batched bullet glow/core/accent layers, beams, trails, status overlays, combos
    ├── damageTextLayer.ts     # BitmapText pool + additive overcrit glow backing (zero shadowBlur/strokeText)
    ├── overlayLayer.ts        # Hurt vignette, grace indicator, finish gate, callout banners, outro transitions
    ├── shaders.ts             # 3 single-quad / low-count GLSL shaders (RoadGrid, ShieldHex, DysonSweep)
    └── perfMonitor.ts         # Rolling FPS, p95/max ms, entity/pool telemetry, hysteresis quality governor
```

### `GameRenderer` Interface Contract (`src/game/render/types.ts`)
```ts
export type RendererMode = 'pixi' | 'canvas';
export type QualityTier = 'high' | 'balanced' | 'battery';
export type QualityOverride = 'auto' | QualityTier;

export interface RendererPerfStats {
  mode: RendererMode;
  qualityTier: QualityTier;
  effectiveDpr: number;
  activePooledSprites: number;
  maxPooledSprites: number;
  textureCount: number;
  estimatedDrawCalls: number;
}

export interface GameRenderer {
  readonly mode: RendererMode;
  init(canvas: HTMLCanvasElement, cssWidth: number, cssHeight: number, dprCap: number): Promise<void>;
  resize(cssWidth: number, cssHeight: number, dprCap: number): void;
  render(state: RenderState): void;
  setQualityTier(tier: QualityTier): void;
  getPerfStats(): RendererPerfStats;
  dispose(): void;
}
```

### Canonical 14-Layer PixiJS v8 Scene Graph (Batch-Optimized)
> **Critical PixiJS v8 Batching Rule:** Interleaving `blendMode = 'normal'` and `blendMode = 'add'` on every bullet or enemy breaks GPU batching and creates hundreds of draw calls. Always separate **normal** and **additive** passes into sibling containers so each layer flushes in 1–2 draw calls.

`app.stage` is scaled by `(cssWidth / WORLD_W, cssHeight / WORLD_H)` so all child coordinates stay in `420×760` world space.

| Order | Container | Parent | Blend Mode | Contents |
| :---: | :--- | :--- | :---: | :--- |
| 1 | `backdropLayer` | `worldContainer` | `normal` / `add` | Static cached per-biome sky/horizon texture, `RoadGridShader` (or scrolling seams fallback), horizon sun/orbital/Dyson animations, guardrails |
| 2 | `groundFxLayer` | `worldContainer` | `normal` + `add` | `AcidPoolZone` craters, Defense Line (`y = 620`), lane telegraphs (Sniper, Orbital Strike, Prism Ray, Boss Laser) |
| 3 | `propLayer` | `worldContainer` | `normal` | Flip-Gates & Fork dividers, Finish Gate, Shield Barriers, Explosive Barrels, Armored/Vault Crates, Loot Drops |
| 4 | `tetherLayer` | `worldContainer` | `add` | Shield Pylon energy tethers & loot-drop rarity light pillars |
| 5 | `enemyLayer` | `worldContainer` | `normal` | Y-sorted Enemies: ground shadows/frost rings → enemy sprites → frontal shields → `normal` status overlays (Cryo/Corrosive) → pooled stretched-pixel HP/shield bars |
| 6 | `enemyStatusAddLayer` | `worldContainer` | `add` | Additive enemy status overlays (Shock arc halos, Plasma flame wreaths) & hit-flash additive overlays (zero FBO `Filter`s!) |
| 7 | `bossLayer` | `worldContainer` | `normal` + `add` | Boss chassis, thrusters/corona wings, modular `BossPart`s, orbiting Mirror Shields, boss shield arc, boss HP/shield header bar |
| 8 | `squadLayer` | `worldContainer` | `normal` + `add` | Trooper Pack (≤20), 2 Wingmen, Hero + shield bubble + thumb slider (`y = 662`), 2 Orbital Drones + drone beams |
| 9 | `bulletGlowLayer` | `worldContainer` | `add` | Pooled bullet glow halos, Rail-Lance beam wakes, Ricochet Disc afterimage ribbons/ghost rings, Rocket flame cones |
| 10 | `bulletCoreLayer` | `worldContainer` | `normal` | Pooled weapon projectile core sprites (`pulse`, `prism`, `rail`, `rocket`, `disc`, `arc`) |
| 11 | `beamLayer` | `worldContainer` | `add` | Active firing enemy/boss beams (Sniper, Orbital Strike, Solar Prism, Boss Laser) + Dyson Solar Sweep curtain |
| 12 | `vfxNormalLayer` | `worldContainer` | `normal` | Smoke puffs, rotating ice crystal shards, acid droplets |
| 13 | `vfxAdditiveLayer` | `worldContainer` | `add` | Muzzle flashes, crit/overcrit tip flares, shockwave rings, lightning zaps, sparks, 4 Signature Combo centerpiece bursts |
| 14 | `damageTextLayer` | `worldContainer` | `add` + `normal` | Additive overcrit glow backings (`vfx_glow_soft`) behind pooled `BitmapText` damage numbers & floating callouts |
| 15 | `overlayLayer` | `screenContainer` | `normal` | Unshaken hurt vignette sprite, post-draft sync-grace pulse, callout banners, node outro transitions |

### Key PixiJS Performance & Reliability Rules
1. **Synchronous Simulation Lock:** Do **not** use `app.ticker` for game updates. Keep `engine.ts`'s `requestAnimationFrame` loop and invoke `app.renderer.render(app.stage)` synchronously inside `pixiRenderer.render(state)`.
2. **Disable WebGL MSAA:** Init `Application` with `antialias: false`, `powerPreference: 'high-performance'`, `preference: 'webgl'`, `backgroundColor: 0x080614`.
3. **Zero Per-Frame `Graphics` Rebuilds for Repeating Entities:** HP bars, shield bars, gate progress fills, and beams use pooled `Sprite`s backed by `Texture.WHITE` (or atlas bars) scaled by `(w, h)` and `.tint`ed—staying inside the sprite batch.
4. **Ban Fullscreen Blur/Bloom & Per-Enemy Filters:** Never attach `BlurFilter`, `BloomFilter`, or per-enemy `Filter`s (which allocate per-sprite FBOs on mobile GPUs). Use baked radial glow sprites (`blendMode = 'add'`) and lightweight single-quad shaders only for `RoadGridShader`, `ShieldHexShader`, and `DysonSweepShader`.
5. **Pre-Baked `BitmapFont` Atlases:** Install two Pixi v8 `BitmapFont`s once `document.fonts.ready` resolves (with immediate system-font fallback and hot re-install on font load):
   - `LootLaneDisplay`: `"Chakra Petch"`, weight `900`, `fontSize: 32`, fill `#ffffff` (tinted dynamically), stroke `#070512` width `6` (`join: 'round'`), charset: ASCII printable + `×·★⚠`.
   - `LootLaneMono`: `"JetBrains Mono"`, weight `900`, `fontSize: 20`, fill `#ffffff`, stroke `#070512` width `4`, charset: ASCII printable + `×·`.
6. **WebGL Context Loss Handling:** Listen to `webglcontextlost` (`e.preventDefault()`, pause rendering, mark lost) and `webglcontextrestored` (`assetBank.rebuildProceduralTextures()`, re-install `BitmapFont`s, resume).

---

## 4. Visual Identity & Disambiguation Design Spec

### 4.1 4-Tier Visual Readability Hierarchy (Portrait `420×760`)
1. **Tier 1 — Skyway & Horizon (`L = 6–18%`, low contrast):** Dark road decks keep bullets and beams razor-sharp. Never increase road grid alpha above `0.14`.
2. **Tier 2 — Allied Fire Stratification (Solves Trooper Clutter):**
   - **Basic Trooper (`source === 'trooper'`):** `0.72×` scale, `alpha = 0.52`, **no glow halo**, **no trail**, **no muzzle flash sprite** (tiny `3 px` barrel glint only). Reads as rhythmic suppressive stream without blinding the lane.
   - **Veteran Trooper (`source === 'veteran'`):** `0.90×` scale, solar-gold `#fbbf24` tint, `alpha = 0.78`, subtle warm halo (`alpha = 0.25`, `0.8×` glow scale). Visibly rewards pack condensation.
   - **Hero / Wingman / Drone:** Full `1.0–1.15×` scale, `alpha = 1.0`, full silhouette + additive halo + weapon-specific trail/muzzle/impact choreography.
3. **Tier 3 — Enemies, Props & Bosses (`L = 30–65%` + `#070512` ink outline):** Bold top-down 2.5D silhouettes with clear body-anchored status overlays and crisp HP bars.
4. **Tier 4 — Hazards, Combos & Overcrits (`L = 85–100%`, top z-layers):** Enemy laser telegraphs, Orbital Strike markers, Prism Rays, Signature Combos, and Crit/Overcrit numbers ALWAYS cut cleanly over player fire.

### 4.2 Locked Element Palette & Biome Contrast Verification (`src/game/config/elements.ts`)
Verified against all 3 biome road decks (`neon_skyway` `#100c26`, `orbital_causeway` `#0b1a34`, `solar_vault` `#120c22`) and guardrails:

| Element | Primary (`color`) | Highlight / Glow (`glowColor`) | Pixi Hex (`core` / `glow`) | `tintRgba` | Silhouette & Trail Motif | Enemy Body Status Overlay |
| :--- | :---: | :---: | :---: | :--- | :--- | :--- |
| **Cryo** (`cryo`) | `#93e5ff` | `#e0f7ff` | `0x93e5ff` / `0xe0f7ff` | `rgba(147, 229, 255, 0.24)` | Sharp diamond frost shards + pale icy mist flecks | Translucent jagged **ice-crystal collar** (`status_cryo_shell`, `normal`, `alpha 0.75`) + frost ground ring (`add`, `alpha 0.35`) + subtle `#c7eeff` sprite chill tint |
| **Shock** (`shock`) | `#c084fc` | `#fef08a` | `0xc084fc` / `0xfef08a` | `rgba(192, 132, 252, 0.26)` | Jagged violet-outer / lemon-gold-core lightning sparks | Rotating **crackling arc halo** (`status_shock_halo`, `add`, `alpha 0.88`, snapped rotation every `0.06s` for electric stutter) |
| **Plasma** (`plasma`) | `#ff4d2e` | `#fde047` | `0xff4d2e` / `0xfde047` | `rgba(255, 77, 46, 0.26)` | Blazing crimson-orange teardrop embers + rising sparks | Rising **flame-plume wreath** (`status_plasma_wreath`, `add`, scales `0.78× → 1.28×` across stacks `1→5`) + rising ember flecks |
| **Corrosive** (`corrosive`) | `#84ff2e` | `#d9f99d` | `0x84ff2e` / `0xd9f99d` | `rgba(132, 255, 46, 0.24)` | Glossy bubbling acid droplets + viscous lime trail | Dripping **acid splatter & pulsing bubbles** (`status_corrosive_drip`, `normal`, `alpha 0.82`, bubble pulse speeds up across stacks `1→3`) |

- **Status Overlay Scaling & Swarm Legibility Cap:**
  - Anchor centered on enemy body, scaled to `(enemy.radius * 2.35) / 96`.
  - Render up to **2 simultaneous overlays** per enemy (`status.recentElements.slice(0, 2)`).
  - Global cap on standard mobs: `48` active status sprites (`high`), `28` (`balanced`), `16` (`battery`) — always prioritize Bosses, Mini-Bosses, Elites, and enemies closest to `PLAYER_Y`.
  - Show tiny `BitmapText` stack counter (`×2`..`×5`) at bottom-right of enemy only when `stacks >= 2`.
  - On **Bosses**, render larger elemental hull overlays **plus** crisp element badges next to the Boss Header bar so combo priming is unmistakable.

### 4.3 Locked Weapon Archetype & Manufacturer Matrix (`src/game/config/weapons.ts`)
Update **both** `WEAPON_ARCHETYPES[id].projectileColor` and `MANUFACTURER_TABLE[mfg].color` so HUD chips, drop beams, and projectiles stay 100% consistent:

| Archetype (`mfg`) | Kinetic Color (`color` / `core`) | Sprite Frame | Muzzle Flash (`dur`) | In-Flight Motion & Trail | Hit / Signature Mechanic Visual |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **Pulse Repeater** (`kestrel`) | `#22d3ee` / `#ecfeff` | `proj_pulse_dart` | `muzzle_pulse` (`0.05s`, alternating L/R barrels) | Twin parallel darts (±4 px lateral stagger), sleek velocity-stretched glow streak | Tight 3-spark pop; when Kestrel `spoolRatio > 0.6`, muzzle flash scales `1.3×` & shifts white-hot |
| **Prism Scattergun** (`redline`) | `#f43f9e` / `#fdf2f8` | `proj_prism_shard` | `muzzle_prism_cone` (`0.08s`, wide 45° fan) | Faceted crystal shards with subtle tumble (`±0.4 rad/s`), sparkling refraction glints | `vfx_star_flare` prism burst on hit; Redline close-range (`y > 380`) boosts shard glow `+25%`; Legendary 3rd shot emits wide neon crescent wave |
| **Volt Rail-Lance** (`meridian`) | `#fde047` / `#ffffff` *(moved off cyan!)* | `proj_rail_lance` | `muzzle_rail_spike` (`0.10s`, sharp vertical rail flash) | Hyper-fast spear + **fading vertical laser wake** (`0.16s` decay along trajectory) | Elliptical `22 px` punch ring at **every pierced target**; Meridian lock stacks (`1→3`) brighten/tighten gold lock reticle |
| **Gyro-Rocket Pod** (`caldera`) | `#fb923c` / `#fef08a` | `proj_gyro_rocket` | `muzzle_rocket_blast` (`0.12s`, smoky back-blast cone) | Inked missile + flickering tail flame + `vfx_smoke_puff` & ember every `0.035s` | Heavy dual-ring shockwave + smoke cloud; Caldera blast kills emit secondary micro-blast ring; Legendary cluster mini-rockets scale `0.72×` with curved smoke ribbons |
| **Ricochet Disc** (`parallax`) | `#2dd4bf` / `#5eead4` *(distinct mint-teal)* | `proj_ricochet_disc` | `muzzle_disc_flare` (`0.08s`, horizontal energy crescent) | Spins at `22 rad/s`; guardrail bounce triggers 8-spark directional rail flare + bounce ring | **Stack Escalation (`bounceStacks 0→3`):** `0` mint ring; `1` `1.08×` + 1 ghost ring + `24 px` ribbon; `2` `1.16×` + 2 ghost rings + `40 px` ribbon; `3 (MAX)` `1.25×` + **rim shifts to Overcharged Gold `#fef08a`** + 3 ghost rings + `56 px` wake |
| **Arc Coil** (`faraday`, innate `shock`) | `#a855f7` / `#fef9c3` | `proj_arc_orb` | `muzzle_arc_snap` (`0.07s`, forked corona snap) | Pulsing tesla orb + 2–3 segment jagged `vfx_zap_seg` tail refreshed every `0.04s` | Branching chain-lightning arcs (wide violet outer glow + white-gold filament core) + mini voltaic ring on every jump target |

### 4.4 Core-vs-Rim Elemental Tinting & Crit Layering Formula
Every Hero/Wingman/Drone projectile renders across up to 3 batched layers:
1. **Kinetic Weapon (`element === null`):**
   - `bulletCoreLayer` (`normal`): archetype sprite tinted with `weapon.projectileColor` (or white for pre-colored `proj_gyro_rocket` with tinted warhead stripe).
   - `bulletGlowLayer` (`add`): `vfx_glow_soft` stretched to silhouette aspect, tinted `weapon.projectileColor`, `alpha = 0.44`.
2. **Elemental Weapon (`element !== null`):**
   - `bulletCoreLayer` (`normal`): archetype sprite stays **100% archetype silhouette**, tinted with a **70% white / 30% weapon-base blend** (or white-core with weapon trim) so a Cryo Rail-Lance still reads as a spear and a Plasma Disc still reads as a hollow Tron ring!
   - `bulletGlowLayer` (`add`): outer halo + trail ribbons/smoke/sparks tinted **100% `ELEMENT_META[element].color`** (`alpha = 0.62`), impact bursts tinted `ELEMENT_META[element].color` & `glowColor`.
   - *Arc Coil dual-element case:* if infused/procced with a non-Shock element, keep violet inner orb core and tint outer tendrils/glow to the active secondary element.
3. **Crit & Overcrit Overlay (Fixes Legacy Element Erasure!):**
   - **Never suppress elemental tinting on crits.**
   - `critTier === 1` (Crit): bullet scales `1.12×` + `vfx_star_flare` (`#fde047`, `alpha 0.9`, `14 px`) anchored at projectile tip in `vfxAdditiveLayer`.
   - `critTier === 2` (Overcrit): bullet scales `1.22×` + dual `vfx_star_flare` (`#ff2bd6` outer `22 px` + `#ff7b00` inner `12 px`) + periodic magenta-orange spark drop.

### 4.5 Signature Combos (4) — Multi-Layer Choreography (`COMBO_CONFIG`)
| Combo (`pair`) | Config Colors (`primary` / `secondary`) | Visual Choreography (`0.00s → 0.42s`) | Floating Callout |
| :--- | :---: | :--- | :--- |
| **Superconduct** (`cryo + shock`) | `#c4b5fd` / `#93e5ff` *(moved off cyan)* | `0.00–0.12s` white-violet flash disc → `0.00–0.36s` `combo_superconduct` 6-point ice/lightning mandala scaling `0.3× → 1.15×` (+20° spin) → dual concentric rings (outer `#c084fc` `lw 4`, delayed `+0.05s` inner `#93e5ff` `lw 2.5`) + 12 radial `vfx_ice_shard` particles + 4 outward micro-zaps | `SUPERCONDUCT!` (`#c4b5fd`, `scale 1.32`, violet backing glow) |
| **Meltdown** (`plasma + corrosive`) | `#d9ff00` / `#ff4d2e` | `0.00–0.18s` chartreuse flash → `0.00–0.42s` `combo_meltdown` erupting acid-fire pillar (`scaleY 1.25×`) + dense orange/lime `vfx_smoke_puff`s → thick `#d9ff00` + `#ff4d2e` shockwave rings → persistent `2.2s` bubbling `vfx_acid_pool` crater beneath enemies | `MELTDOWN!` (`#d9ff00`, `scale 1.36`, lime-orange backing glow) |
| **Thermal Shatter** (`cryo + plasma`) | `#ffb86c` / `#93e5ff` | `0.00–0.14s` rapid white-hot steam flash ring (`#fff7ed`) → `0.00–0.32s` `combo_thermal_shatter` backlit ember-and-ice glass fracture burst → 16 high-velocity spinning shards (alternating `#93e5ff` & `#ff7b00`) + 6 expanding `#f8fafc` steam puffs (`alpha 0.45`) | `THERMAL SHATTER!` (`#ffb86c`, `scale 1.34`, amber backing glow) |
| **Acid Arc** (`shock + corrosive`) | `#4ade80` / `#fef08a` | `0.00–0.28s` `combo_acid_arc` central venomous tesla-splat burst → `0.00–0.24s` thick multi-segment forked lightning web linking origin to up to 4 chained targets (`chainRange 165`, two-pass: `9 px` `#4ade80` glow + `2.5 px` `#fef08a` core) + acid-spark burst on every chained target | `ACID ARC!` (`#4ade80`, `scale 1.32`, emerald backing glow) |

---

## 5. Phased Execution Plan (Actionable Task Specs)

Each phase ships on its own feature branch/PR with explicit exit criteria. **Phase 1 can execute in parallel with Phase 2.**

```mermaid
flowchart LR
  P0["Phase 0: Telemetry + Quick Wins"] --> P1["Phase 1: Palette, Style Guide & VFX Atlas"]
  P0 --> P2["Phase 2: PixiJS v8 Core Port (Parity)"]
  P1 --> P3["Phase 3: Distinct Weapons, Elements & Combos"]
  P2 --> P3
  P3 --> P4["Phase 4: Richer World, Enemy, Squad & Boss Art + Shaders"]
  P4 --> P5["Phase 5: Hardening, Cleanup & Cutover"]
```

---

### Phase 0 — Baseline Telemetry & Zero-Risk Quick Wins
**Branch:** `feat/p4-phase0-perf-telemetry`
**Goal:** Quantify baseline frame times with a reproducible stress preset and eliminate Canvas-independent CPU/GC/CSS/audio bottlenecks before migrating.

#### Actionable Tasks
1. **`PERF` Telemetry Panel & Stress Preset (`index.html`, `src/main.ts`, `src/game/engine.ts`):**
   - Insert a compact `PERF TELEMETRY` section at the **top** of `#debug-panel` (above `SPAWN & EQUIP WEAPON`) using a 2-column `JetBrains Mono` `10.5px` readout updated at **`4 Hz`** (every 250 ms — zero per-frame DOM writes):
     - `FPS` (60-frame EMA; green `≥55`, amber `40–54`, red `<40`) | `P95 / MAX` (ms over rolling 120-frame ring buffer).
     - `BLT` (`active / cap`) | `ENM` (`count`) | `PRT` (`count`).
     - `DMG` (`count`) | `RNG/ZAP` (`r / z`) | `DPR` (`value`).
     - Reserve Row 4 slots for Phase 2 (`RNDR: 2D`, `TIER: HIGH`, `POOL: --`).
   - Add one-click **`Run Chaos Stress`** button in `PERF TELEMETRY`: sets `trooperCount = 100`, `BALANCE.enemyDensityMult = 2.0`, equips `Legendary Ricochet Disc (Shock)`, fills all 4 slots (`vanguard_bruiser` Lv.3, `breacher_mech` Lv.3, `tesla_sentinel` Lv.3, `lockon_sniper` Lv.3), and jumps to Act 3 combat.
2. **Fix Bullet Pool Capacity Mismatch (`src/game/engine.ts:298-329`):**
   - Allocate `bulletPool` to `Math.max(BALANCE.maxActiveBullets, 560)` (not hardcoded `480`).
3. **Eliminate Hot-Loop Allocations (`src/game/engine.ts`):**
   - Add `private bulletFreeStack: number[]` initialized `0..poolLen-1`; `acquireBullet()` pops in O(1) and deactivation pushes the bullet's stored `poolIndex` back in O(1).
   - Add `compactInPlace<T>(arr: T[], keep: (item: T) => boolean): void` and replace the 4 `.filter()` allocations at `engine.ts:2971-2975` (`enemies`, `crates`, `barrels`, `barriers`).
   - Replace `.splice(i, 1)` on `activeBullets`, `particles`, `rings`, `zaps`, and `dmgNumbers` with swap-and-pop (`arr[i] = arr[arr.length - 1]; arr.pop()`). Replace `.shift()` overflow drops (`lines 8436, 8490`) with ring-overwrite of index `0` swapped or tracked `oldestIdx` (O(1)).
   - Add reusable `private enemyById = new Map<number, Enemy>()` cleared & populated once per `updateBullets()` frame; replace `this.enemies.find(...)` (`line 2432`) with `this.enemyById.get(b.homingTargetId)`.
   - Replace `ELEMENT_IDS.filter((el) => el !== b.element)` (`line 2840`) with zero-alloc `pickOtherElement(exclude: ElementId | null): ElementId`.
   - Replace `this.enemies.filter(...).slice(0, 2)` (`lines 2867-2875`) with a direct `for` loop collecting up to 2 enemies using squared distance (`dx*dx + dy*dy <= 14400`).
   - Convert remaining `Math.hypot` checks in `updateBullets` and target-search loops to squared distance.
4. **Prune `trooperDmgBuffer` (`src/game/engine.ts:240, 8412-8420`):**
   - Call `this.trooperDmgBuffer.delete(id)` on enemy/crate death, sweep entries older than `2000 ms` once per second, and `.clear()` on node reset.
5. **Audio Voice Hygiene (`src/game/audio.ts`):**
   - Add `private lastGateBumpAt = 0` with `0.045` s cooldown in `playGateBump()` (`lines 456-466`).
   - Add `private lastOvercritAt = 0` (`0.085` s cooldown) and track `private activeVoices = 0` (increment on `osc.start` / `src.start`, decrement in `onended`). Soft ceiling `24`: when `activeVoices >= 18`, overcrits play only the sub-hit + top shimmer bell (`2` oscillators instead of `5`).
6. **Remove Live-Gameplay `backdrop-filter: blur(...)` (`src/style.css`):**
   - **Remove `backdrop-filter`** from all **9** live-canvas selectors and bump background opacity to `0.90–0.95` with a crisp top bevel (`box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08)`) so the glass-synth aesthetic stays sharp without per-frame GPU blur:
     - `.hud-progress-wrap` (`line 131`)
     - `.hud-scrap-pill` (`line 201`)
     - `.icon-btn` (`line 240`)
     - `.vital-bar` (`line 278`)
     - `.class-slot` (`line 393`)
     - `.weapon-badge` (`line 458`)
     - `.squad-chip` (`line 625`)
     - `.debug-panel` (`line 807` — removing blur here ensures benchmarking with the `DEV` drawer open doesn't skew FPS!)
     - `.loot-toast` / `.contract-toast` (`line 1767`)
   - **Keep `backdrop-filter: blur(8px)` ONLY** on `.overlay` (`line 1114`) and `.map-overlay` (`line 1846`), where combat is paused/inactive.

#### Phase 0 Exit Gate
- `npm run build` and `npm run build:single` succeed with zero TS errors; log `build:single` byte size.
- Capture baseline `430×932` browser metrics using `Run Chaos Stress` (record FPS, p95 ms, max ms, entity counts) in the PR description.

---

### Phase 1 — Visual Identity Spec & Nano Banana VFX Atlas Pipeline
**Branch:** `feat/p4-phase1-vfx-atlas` *(can run in parallel with Phase 2)*
**Goal:** Lock palette & VFX config data, document the art style guide, generate all 26 cohesive VFX/projectile sprites via Nano Banana (`generate_image`), and pack a clean, verified texture atlas.

#### Actionable Tasks
1. **Palette & VFX Config Data (`src/game/config/elements.ts`, `weapons.ts`, `vfx.ts`):**
   - Update `ELEMENT_META` and `COMBO_CONFIG` in `elements.ts` to the locked Section 4.2 / 4.5 colors.
   - Update `MANUFACTURER_TABLE` and `WEAPON_ARCHETYPES` in `weapons.ts` to the locked Section 4.3 colors (`meridian` / `volt_rail_lance` → `#fde047`, `parallax` / `ricochet_disc` → `#2dd4bf`, `redline` / `prism_scattergun` → `#f43f9e`).
   - Create `src/game/config/vfx.ts` exporting:
     - `WEAPON_VFX_PROFILES: Record<WeaponArchetypeId, WeaponVfxProfile>` (core sprite key, muzzle sprite key, muzzle duration, glow scale X/Y, trail mode, rotation speed, base tint hex, core tint hex).
     - `ELEMENT_VFX_PROFILES: Record<ElementId, ElementVfxProfile>` (hex primary/glow, status overlay sprite key, status blend mode, trail particle sprite key, impact burst count).
     - `COMBO_VFX_PROFILES: Record<ComboId, ComboVfxProfile>` (centerpiece sprite key, ring colors/radii, duration, shard sprite key, callout scale).
     - `QUALITY_PRESETS: Record<QualityTier, QualityPresetConfig>` (exact table from Phase 2 Task 6) & `POOL_CAPS`.
2. **Art Style Guide (`docs/design/visual-identity-and-vfx.md`):**
   - Document exact conventions matching the existing 5 sprites:
     - **Camera:** Top-down 2.5D (~65° overhead pitch).
     - **Linework:** Solid hardware (rockets, enemies, bosses, crates, barriers) uses crisp `#070512` dark ink outlines (~2.5–3 px at 160 px width) + 3-step painted cel-metal shading. Pure energy VFX (glows, flashes, lightning, flames, halos) have **no dark outline** and fade smoothly to pure black `#000000` for clean `add` blending.
     - **Facing:** Projectiles & muzzle flashes point **UP (`-Y`, 12 o'clock)**; player units face **UP (`-Y`)**; enemies & bosses face **DOWN (`+Y`)**.
     - **Background rules for Nano Banana prompts:**
       - `add`-blend sprites: prompt *"isolated on solid pure pitch-black `#000000` background, bright pure white-hot luminous core with soft light-grey falloff, zero text, zero watermark, centered"*.
       - `normal`-blend tintable cores/overlays: prompt *"isolated on solid flat bright magenta `#FF00FF` chroma-key background (or pure `#00FF00` green if sprite contains magenta), crisp silhouette, centered, zero shadows on background, zero text"*.
3. **Generate the 26-Frame `vfx_atlas` Manifest (`generate_image`):**

| Group | Frame ID | Final Size | Blend | Anchor | Visual Spec (White/Neutral Tintable Unless Noted) |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Projectiles (6)** | `proj_pulse_dart` | `32×64` | `normal` | `(0.5, 0.5)` | Twin parallel sleek tapered energy dart needles (white core, crisp pale edge) |
| | `proj_prism_shard` | `48×64` | `normal` | `(0.5, 0.5)` | Faceted diamond-chevron crystal prism shard with internal refraction facets |
| | `proj_rail_lance` | `40×128` | `normal` | `(0.5, 0.5)` | Long razor gauss spear bolt with 2 mini Mach chevron rings along shaft |
| | `proj_gyro_rocket` | `48×80` | `normal` | `(0.5, 0.5)` | Chunky cel-shaded dark-inked micro-missile, swept fins, light-silver tintable warhead band |
| | `proj_ricochet_disc` | `64×64` | `normal` | `(0.5, 0.5)` | Hollow Tron energy saw-ring with dark center cutout & 4 asymmetric directional notches |
| | `proj_arc_orb` | `64×64` | `add` | `(0.5, 0.5)` | Crackling spherical tesla energy orb with white-hot center & radial micro-tendrils |
| **Muzzle Flashes (6)** | `muzzle_pulse` | `64×64` | `add` | `(0.5, 0.85)` | Tight crisp twin-needle starburst flash pointing up |
| | `muzzle_prism_cone` | `96×80` | `add` | `(0.5, 0.85)` | Wide 50° faceted crystal-refraction fan burst |
| | `muzzle_rail_spike` | `64×112` | `add` | `(0.5, 0.88)` | Intense elongated vertical rail-flash needle + tight cross-glint |
| | `muzzle_rocket_blast` | `96×96` | `add` | `(0.5, 0.82)` | Chunky billowing fiery thruster flash with radial shock petals |
| | `muzzle_disc_flare` | `96×64` | `add` | `(0.5, 0.80)` | Curved horizontal Outrun crescent energy discharge |
| | `muzzle_arc_snap` | `80×80` | `add` | `(0.5, 0.85)` | Forked 3-prong jagged high-voltage muzzle lightning snap |
| **Primitives (8)** | `vfx_glow_soft` | `64×64` | `add` | `(0.5, 0.5)` | Smooth mathematical radial falloff (can be generated procedurally in `pack_atlas.py` for perfection!) |
| | `vfx_ring_crisp` | `128×128` | `add` | `(0.5, 0.5)` | Crisp luminous shockwave ring with subtle inner plasma feathering |
| | `vfx_zap_seg` | `32×128` | `add` | `(0.5, 0.5)` | Vertical jagged white-hot lightning bolt segment (tile/stretch-friendly) |
| | `vfx_ice_shard` | `32×48` | `normal` | `(0.5, 0.5)` | Sharp translucent faceted ice-crystal shard |
| | `vfx_flame_tongue` | `48×64` | `add` | `(0.5, 0.75)` | Stylized cel-energy teardrop flame plume |
| | `vfx_acid_drop` | `32×32` | `normal` | `(0.5, 0.5)` | Glossy bubbling viscous acid droplet with specular highlight |
| | `vfx_smoke_puff` | `64×64` | `normal` | `(0.5, 0.5)` | Stylized comic-soft circular smoke cloud (white-grey, tintable) |
| | `vfx_star_flare` | `48×48` | `add` | `(0.5, 0.5)` | Razor-sharp 4-point diamond lens-flare star |
| **Status Overlays (4)** | `status_cryo_shell` | `96×96` | `normal` | `(0.5, 0.5)` | Translucent jagged ice-crystal ring/collar framing an enemy center |
| | `status_shock_halo` | `96×96` | `add` | `(0.5, 0.5)` | Circular crackling electric arc halo with inward snapping bolts |
| | `status_plasma_wreath` | `96×96` | `add` | `(0.5, 0.55)` | Twin rising stylized flame plumes framing upper enemy shoulders |
| | `status_corrosive_drip` | `96×96` | `normal` | `(0.5, 0.5)` | Dripping viscous acid splatter mask with 3 glossy bubbling blisters |
| **Combos & Pool (5)** | `combo_superconduct` | `128×128` | `add` | `(0.5, 0.5)` | 6-point jagged ice-and-lightning shatter mandala |
| | `combo_meltdown` | `128×128` | `add` | `(0.5, 0.55)` | Violent boiling thermal-acid magma starburst plume |
| | `combo_thermal_shatter` | `128×128` | `add` | `(0.5, 0.5)` | Radial superheated steam ring & flying fractured crystal shards |
| | `combo_acid_arc` | `128×128` | `add` | `(0.5, 0.5)` | Venomous branched bio-electric tesla splat starburst |
| | `vfx_acid_pool` | `128×128` | `normal` | `(0.5, 0.5)` | Top-down ragged bubbling glowing crater puddle (tintable/pre-colored acid-lime + yellow heat core) |

*(Total: 29 frames — fits effortlessly in a single `512×1024` or `1024×512` power-of-two atlas!)*

4. **Reproducible Atlas Packer (`scripts/pack_atlas.py`):**
   - Python 3 + Pillow script that:
     1. Strips backgrounds cleanly (`add` sprites: black-to-alpha via max-channel luminance so edges are 100% halo-free; `normal` sprites: HSV chroma-key + 1 px edge despill).
     2. Auto-crops with balanced centering (preserving facing & anchor), Lanczos-resizes to exact manifest dimensions, and adds **`2 px` transparent border + `1 px` edge extrusion** to prevent WebGL linear-filter bleeding.
     3. Shelf-packs into power-of-two `src/assets/vfx/vfx_atlas.png` + PixiJS v8 `Spritesheet` JSON (`src/assets/vfx/vfx_atlas.json` including `anchor` metadata).
     4. Optimizes PNG compression (target **≤ 350 KB**) and generates a visual QA contact sheet rendered over both `#0c091e` dark indigo and magenta-checkerboard backgrounds for human/agent inspection.

#### Phase 1 Exit Gate
- Inspect every frame in the QA contact sheet via `view_file`: zero chroma-key fringes, consistent UP (`-Y`) facing, crisp readability when downscaled to `16–40 px`.
- `vfx_atlas.png` is `≤ 350 KB` and parses cleanly with PixiJS v8 `Spritesheet`.
- `npm run build` and `npm run build:single` pass with updated palette configs.

---

### Phase 2 — PixiJS v8 Core Port (Feature Parity + Live A/B Toggle)
**Branch:** `feat/p4-phase2-pixi-core`
**Goal:** Replace immediate-mode Canvas 2D with a batched PixiJS v8 WebGL scene graph achieving **100% visual & functional parity** with `SynthwaveRenderer`, toggleable live mid-wave against Canvas 2D.

#### Actionable Tasks
1. **Install PixiJS v8:** `npm install pixi.js`. Verify Vite ESM tree-shaking, strict `tsconfig.json` compliance, and `build:single` size delta.
2. **Renderer Abstraction & Live Canvas-Swap Toggle (`src/game/render/types.ts`, `canvasRenderer.ts`, `engine.ts`, `main.ts`):**
   - Wrap existing `SynthwaveRenderer` in `CanvasGameRenderer` implementing `GameRenderer`.
   - Support `?renderer=pixi|canvas` URL query override + `localStorage` (`lootlane_renderer`), defaulting to `'pixi'`.
   - Implement `engine.setRendererMode(mode: RendererMode)` using a **clean `<canvas>` DOM replacement** inside `#game-stage` (dispose old renderer, swap fresh `<canvas id="game-canvas">`, re-bind pointer/touch listeners, init new renderer) so developers can toggle **PIXI ↔ 2D live mid-stress-test** from the `DEV` drawer without losing the wave!
3. **Asset Bank & One-Time Procedural Baking (`src/game/render/assetBank.ts`):**
   - Load existing 5 PNGs + `vfx_atlas` (when present) + install `LootLaneDisplay` and `LootLaneMono` `BitmapFont`s (re-baking once `document.fonts.ready` completes).
   - Bake complex legacy procedural Canvas shapes **once at startup** into Pixi `Texture`s for parity (biome sky/horizon textures, procedural enemy/boss/prop/squad fallbacks until Phase 4 replaces them, crimson radial hurt vignette, `Texture.WHITE` 1px bar primitive).
   - Implement `rebuildProceduralTextures()` invoked automatically on `webglcontextrestored`.
4. **Fixed-Size O(1) Sprite Pools (`src/game/render/spritePools.ts`):**
   - Pre-allocate exact budgets from `src/game/config/vfx.ts`:
     - `bulletCores`: `560`, `bulletGlows`: `560`, `bulletCritFlares`: `240`, `bulletTrails`: `320`
     - `particlesAdd`: `160`, `particlesNorm`: `80`, `rings`: `48`, `zaps`: `64`, `muzzleFlashes`: `32`, `comboBursts`: `12`
     - `statusOverlays`: `64`, `hpBarSprites`: `160`, `dmgTexts`: `96`, `dmgOvercritGlows`: `24`
   - Use frame-cursor pool pattern (`beginFrame()` resets `cursor = 0`; `next()` returns `pool[cursor++]` and sets `visible = true`; `endFrame()` hides `cursor..prevCursor` in O(delta) — zero array churn, zero object creation!).
5. **Port All Layers to Full Parity:**
   - `backdropLayer.ts`: Static cached sky/horizon per biome + scrolling perspective lane seams/chevrons/flank grid + animated sun/orbital/Dyson horizon + guardrails.
   - `entityLayer.ts`: Acid pools, lane telegraphs, flip-gates/forks (`BitmapText` values + progress bar sprites), finish gate, barriers, barrels, crates, drops (rarity beams + weapon mini-silhouettes), shield-pylon tethers, all 9 `EnemyKind`s + Meridian lock reticle + HP/shield bars, all 3 `BossKind`s + all 11 `BossPartKind`s + boss header bar, full Hybrid Squad (≤20 troopers + 2 wingmen + hero + thumb slider + 2 drones + drone beams).
   - `combatVfxLayer.ts`: All 6 bullet archetypes (parity geometry first, swapped to Phase 1 atlas in Phase 3), firing Sniper/Orbital/Prism/Boss beams, Dyson Solar Sweep, shockwave rings, laser zaps, particles.
   - `damageTextLayer.ts`: Pooled `BitmapText` (`LootLaneDisplay` & `LootLaneMono`) with pop/alpha curve (`renderer.ts:5505-5508`); Overcrits place a pooled additive magenta/orange `vfx_glow_soft` sprite behind the text + `OVERCRIT!` mono tag above (zero `shadowBlur`, zero `strokeText`).
   - `overlayLayer.ts`: Unshaken hurt vignette sprite, sync-grace indicator, callout banners, and node outro transitions (`victory_cruise`, `boss_explode`, `defeat_fade`).
6. **Adaptive Quality Governor (`src/game/render/perfMonitor.ts`):**
   - Implement exact tier presets (`src/game/config/vfx.ts`):

| Parameter | `high` | `balanced` | `battery` |
| :--- | :---: | :---: | :---: |
| **DPR Cap (Mobile / Desktop)** | `1.75` / `2.0` | `1.5` / `1.5` | `1.25` / `1.25` |
| **Particle Budget** | `240` | `140` | `80` |
| **Trail / Afterimage Density** | `100%` | `60%` | `30%` |
| **Status Overlay Cap (Mobs)** | `48` | `28` | `16` |
| **Damage Number Cap** | `84` | `56` | `36` |
| **Phase 4 Custom Shaders** | All 3 active | Road + Shield only | Disabled (sprite fallback) |

   - **Hysteresis Policy:**
     - Initial tier: `high` (or `balanced` if `navigator.hardwareConcurrency <= 4`).
     - Step down (`high → balanced → battery`) when active-gameplay 2.0 s EMA frame time `> 22 ms` (ignoring pause/tab-switch spikes `> 100 ms`).
     - Step up (`battery → balanced → high`) when active-gameplay 8.0 s EMA frame time `< 15.5 ms` AND `≥ 15 s` elapsed since last step-down.
   - Wire `DEV` drawer controls: live `PIXI | 2D` toggle, `AUTO | HIGH | BAL | BAT` quality override, and **`Sim Context Loss`** button (via `WEBGL_lose_context`).

#### Phase 2 Exit Gate (**Pause for User Playtest Review**)
- All 3 biomes, all 3 bosses, and `Run Chaos Stress` run at `430×932` with **zero console errors** and **zero visual regressions** vs Canvas 2D.
- Live A/B `PIXI ↔ 2D` toggle works cleanly mid-wave; document before/after FPS, p95 ms, and estimated draw calls (`≤ 28`).
- `Sim Context Loss` recovers cleanly with zero black/missing textures.
- `npm run build` + `npm run build:single` pass; surface live preview (`.url.json` → `http://localhost:5173`).

---

### Phase 3 — Distinct Guns, Elements & Combos Visual Pass
**Branch:** `feat/p4-phase3-weapon-element-vfx`
**Goal:** Wire Phase 1's Nano Banana VFX atlas into `combatVfxLayer.ts` and `entityLayer.ts` so every weapon archetype, element, and Signature Combo feels unmistakably distinct even in peak late-game chaos.

#### Actionable Tasks
1. **Archetype Projectile, Muzzle & Trail Choreography (`combatVfxLayer.ts`):**
   - Replace parity shapes with `vfx_atlas` sprites driven by `WEAPON_VFX_PROFILES` & `ELEMENT_VFX_PROFILES`.
   - Implement **Core-vs-Rim tinting** (Section 4.4) and **Allied Fire Stratification** (Section 4.1: muted trooper darts, golden veteran bolts, full-juice Hero/Wingman/Drone shots).
   - Wire per-weapon signature mechanics:
     - `pulse_repeater`: alternating twin muzzle flashes + Kestrel `spoolRatio` white-hot ramp.
     - `prism_scattergun`: tumbling crystal shards + wide refraction cone + Redline close-range boost + Legendary nova wave.
     - `volt_rail_lance`: persistent `0.16s` fading vertical laser wake + elliptical punch ring on every pierce hit + Meridian lock reticle glow.
     - `gyro_rocket_pod`: flickering exhaust flame + pooled `vfx_smoke_puff`/ember trail + dual-ring shockwave blast.
     - `ricochet_disc`: `22 rad/s` spin + guardrail directional spark burst + stack-escalating (`1→3`) afterimage ribbon & ghost rings shifting to Overcharged Gold `#fef08a` at stack 3.
     - `arc_coil`: live jittering `vfx_zap_seg` tail + two-pass branching chain-lightning bolts on hit.
2. **Enemy Body Status Overlays (`entityLayer.ts` + `enemyStatusAddLayer`):**
   - Replace tiny `6.2 px` emoji pips on enemies with Phase 1's 4 body-anchored status sprites (`status_cryo_shell`, `status_shock_halo`, `status_plasma_wreath`, `status_corrosive_drip`) obeying the Section 4.2 scaling and swarm-cap rules.
   - Keep crisp `BitmapText` stack badges (`×2..×5`) and Boss Header status icons.
3. **4 Signature Combo Bursts (`engine.ts` → `combatVfxLayer.ts`):**
   - Add lightweight `ComboBurst` visual event list on `RenderState` (pooled/capped at `12` entries: `{ comboId, x, y, radius, life, maxLife }`) emitted alongside `COMBO_CONFIG` triggers in `engine.ts` so `combatVfxLayer.ts` renders the exact 4 multi-layer choreographies in Section 4.5 (including upgraded bubbling `vfx_acid_pool` craters for Meltdown).
4. **Rapid Non-Crit Hit Aggregation (`src/game/engine.ts`):**
   - Add `BALANCE.aggregateRapidHits` (default `true`, toggleable in `DEV`): merge non-crit multi-pellet Hero hits (e.g., Scattergun pellets or twin Pulse darts hitting the same target within `55 ms`) into a single summed white/elemental number. Keep **every Crit (`critTier === 1`), Overcrit (`critTier === 2`), and Combo callout 100% immediate and unthrottled**.
5. **Elemental Audio Accent Layer (`src/game/audio.ts`):**
   - Pass optional `element: ElementId | null` into `playShot(archetype, element)` and layer a subtle 1-node elemental texture (skipped when `activeVoices >= 18`):
     - `cryo`: 3.8 kHz glass-crystal ping (`0.03s`, gain `0.014`).
     - `shock`: 2.8 kHz tight static crackle (`0.025s`, gain `0.015`).
     - `plasma`: warm low-mid sizzle (`600→280 Hz`, `0.035s`, gain `0.014`).
     - `corrosive`: resonant acid bubble chirp (`480→820 Hz`, `0.03s`, gain `0.014`).

#### Phase 3 Exit Gate (**Pause for User Playtest Review**)
- Capture and inspect a `430×932` **Visual Verification Matrix** via browser subagent using the `DEV` drawer:
  - All **6 weapon archetypes** (Kinetic) firing mid-wave.
  - All **4 elements** (`cryo`, `shock`, `plasma`, `corrosive`) on Pulse Repeater & Gyro-Rocket Pod.
  - All **4 enemy status overlays** clearly legible on enemies/Mini-Boss.
  - All **4 Signature Combos** (`superconduct`, `meltdown`, `thermal_shatter`, `acid_arc`) mid-detonation.
- Re-run `Run Chaos Stress`: verify steady **60 fps** and **≤ 28 draw calls**.
- `npm run build` + `npm run build:single` pass; refresh `.url.json` preview card.

---

### Phase 4 — Richer World, Squad, Enemy & Boss Art + Lightweight GPU Shaders
**Branch:** `feat/p4-phase4-world-boss-art`
**Goal:** Replace remaining baked procedural fallbacks with cohesive Nano Banana sprites (building directly on the 5 existing sprites) and add 3 disciplined, mobile-cheap GPU shaders.

#### Actionable Tasks
1. **Wire Existing 5 Sprites & Build `entities_atlas` (`src/assets/sprites/entities_atlas.png` + `.json`, `1024×1024`, ≤ 550 KB):**
   - **Reference Conditioning:** Pass `src/assets/sprites/enemy_raider.png` and `src/assets/sprites/loot_crate.png` as `ImagePaths` references to `generate_image` so ink line weight (`#070512`), painted cel-metal finish, and ~65° top-down angle match seamlessly.
   - **Reuse Existing 5 PNGs Directly (packed into `entities_atlas`):**
     - `player_trooper.png` → Basic Trooper Pack (`trooper_base`); Veterans layer golden aura + shoulder glint.
     - `enemy_drone.png` → `swarm_runner` (6-legged industrial spider-drone).
     - `enemy_raider.png` → `barrier_bruiser` (heavy frontline mech + projected energy shield arc).
     - `enemy_boss.png` → `mini_boss` (*Enforcer Dreadnought*).
     - `loot_crate.png` → `armored_crate` (rarity-tinted energy core bar overlaid on center slit).
   - **Generate New Cohesive Sprites (packed into `entities_atlas`):**
     - *Squad (8 sprites, facing UP `-Y`):* `hero_commander` (`128×160`), `wingman_vanguard` (`96×112`), `wingman_breacher` (`96×112`), `wingman_gunner` (`96×112`), `drone_hacker` (`64×64`), `drone_sniper` (`64×64`), `drone_tesla` (`64×64`), `drone_magnet` (`64×64`).
     - *Remaining 6 Enemies (facing DOWN `+Y`):* `enemy_bomb_bot` (`96×96`), `enemy_lane_sniper` (`112×128`), `enemy_loot_speeder` (`160×112`, banks with `speederDir`), `enemy_shield_pylon_drone` (`112×112`, Act 2 chrome/teal), `enemy_solar_prism_turret` (`128×128`, Act 3 gold/violet), `enemy_vault_guardian_mech` (`160×160`, Act 3 gilded guardian).
     - *Lane Props (4 sprites):* `vault_crate` (`192×128`, ornate gold-trimmed Synth-Terminal chest), `barrel_base` (`64×80`, hazard drum + elemental collar overlay), `shield_barrier_pylon` (`48×48`, end-cap emitters), `flip_gate_pylon` (`40×96`, left/right gate stanchions).
2. **Build `bosses_atlas` (`src/assets/sprites/bosses_atlas.png` + `.json`, `1024×1024`, ≤ 550 KB):**
   - **Act 1 `OUTRUN WAR-RIG MK-IV` (`war_rig`, world `276×98`):** `boss_warrig_chassis` (`320×160`), `part_warrig_turret` (`96×96`, mirrored L/R), `part_warrig_prow` (`128×72`), `part_warrig_core` (`96×96`).
   - **Act 2 `AEGIS ORBITAL CARRIER` (`aegis_carrier`, world `280×102`):** `boss_aegis_chassis` (`320×160`), `part_aegis_pylon` (`80×96`), `part_aegis_missile_pod` (`80×80`), `part_aegis_core` (`96×96`).
   - **Act 3 `HELIOS-ZERO` (`helios_zero`, world `288×108`):** `boss_helios_chassis` (`340×176`), `part_helios_mirror` (`80×80`, hexagonal reflective drone), `part_helios_core` (`104×104`), `part_helios_corona_wing` (`160×128`, `add`, mirrored L/R for Phase 2+).
   - **Shared Boss Part States:** `part_core_locked` (`96×96`, dark containment shutters), `part_crater_wreck` (`80×80`, scorched destroyed-part crater).
   - **Damage-State Feedback (zero extra atlas pages):** `>50% HP` clean; `25–50% HP` dark smoke wisps + amber sparks; `<25% HP` / Phase 3 subtle crimson rim pulse + hull arcs; `destroyed` swaps to `part_crater_wreck` + flickering ember.
3. **3 Disciplined Lightweight GPU Shaders (`src/game/render/shaders.ts`):**
   - **Hit-Flash Rule (No Per-Enemy Filters!):** Implement enemy/boss `hitFlash` using a pooled additive white overlay sprite (drawn in `enemyStatusAddLayer` for the 1–3 frames `hitFlash > 0`) — zero FBO allocations!
   - **Shader 1 — `RoadGridShader` (1 quad on `backdropLayer`, disabled on `battery`):** Scrolling perspective highway deck with crisp lane dividers, animated speed chevrons, subtle horizon atmospheric glow, and per-biome accent shimmer (`neon_skyway` scanline pulse, `orbital_causeway` aurora streaks, `solar_vault` golden Dyson sun-rays) in `1` draw call.
   - **Shader 2 — `ShieldHexShader` (applied only on active `ShieldBarrier`s, `aegis_carrier` barrier arc, `mirror_shield` deflect pulse, and Hero shield bubble; disabled on `battery`):** ~12-op procedural scrolling hex energy lattice + bright Fresnel rim + `uHitPulse` impact ripple.
   - **Shader 3 — `DysonSweepShader` (1 quad active only `0.72s` during `dysonSweepTimer > 0`):** Animated golden-solar plasma wave curtain + white-hot leading rail + sine energy filaments across `ROAD_W`.
4. **Texture Memory & Draw-Call Audit:**
   - Verify total VRAM `≤ 16 MB`, draw calls `≤ 28`, and `build:single` `≤ 2.2 MB`.

#### Phase 4 Exit Gate
- Visual inspection across all **3 biomes** (`neon_skyway`, `orbital_causeway`, `solar_vault`) and all **3 bosses** (including `HELIOS-ZERO` P1/P2/P3) at `430×932`.
- Re-run `Run Chaos Stress`: confirm zero FPS/thermal regression vs Phase 2/3 baseline.
- `npm run build` + `npm run build:single` pass.

---

### Phase 5 — Hardening, Cleanup & Cutover
**Branch:** `feat/p4-phase5-hardening-cutover`
**Goal:** Real-device sign-off, bundle hygiene, and clean repository cutover.

#### Actionable Tasks
1. **Real-Device Playtest Pass (iOS Safari + Android Chrome):**
   - Confirm cooler phone thermals over a full 3-Act run, crisp 1-thumb drag responsiveness (`SLIDER_Y = 662` clearance), legible HUD/status overlays/combos, and clean tab-background resume (`webglcontextrestored`).
2. **Legacy Renderer Cutover Decision (Confirm with User at Gate):**
   - After real-device sign-off, ask the user whether to:
     - **(Recommended)** Remove `src/game/renderer.ts` (~195 KB) and `canvasRenderer.ts` to slim the bundle, keeping a tiny graceful WebGL-unavailable banner if WebGL is unsupported; **OR**
     - Keep `SynthwaveRenderer` behind `?renderer=canvas` as a permanent emergency fallback.
3. **Asset & Bundle Hygiene Audit:**
   - Remove obsolete `src/game/sprites.ts` and any unreferenced standalone PNGs once packed into `entities_atlas` (verify no broken imports).
   - Run `npm run build` and `npm run build:single`; record final `dist/` transfer size and `build:single` HTML size in the PR summary.
4. **Documentation Sync:**
   - Add `docs/design/visual-identity-and-vfx.md` and `docs/epics/phase-4-pixijs-migration-and-visual-plan.md` to the Document Map in `docs/design/vision-and-theme.md`.
   - Open clean PR against `main` with live preview card (`.url.json` → `http://localhost:5173`).

#### Phase 5 Exit Gate
- `npm run build` + `npm run build:single` pass with zero warnings/errors.
- Full `430×932` browser verification across all 3 acts + stress preset + zero console errors.
- Live preview card ready for final sign-off before merge to `main`.

---

## 6. Risk Register & Mitigations

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| **`build:single` HTML exceeds 2.2 MB** (PixiJS + 3 atlases) | Slow single-file loading/sharing | Enforce tight atlas dimensions (`vfx ≤ 350 KB`, `entities ≤ 550 KB`, `bosses ≤ 550 KB`), PNG quantization/compression in `scripts/pack_atlas.py`, check byte size at every phase gate. |
| **Art-style drift across Nano Banana generations** | Game looks like a mismatched collage | Lock `docs/design/visual-identity-and-vfx.md` in Phase 1; pass existing `enemy_raider.png` & `loot_crate.png` as `ImagePaths` references; QA every frame on a dark+checkerboard contact sheet before packing. |
| **Per-enemy Pixi `Filter`s or fullscreen `BlurFilter`** | FBO thrashing & mobile GPU heat | Ban fullscreen blur/bloom and per-enemy `Filter`s completely; use additive glow sprites, batched normal/add sibling layers, and additive white overlay sprites for hit-flashes. |
| **Webfont not loaded before `BitmapFont.install()`** | Damage numbers fall back to ugly system font | Install initial fallback immediately so frame 0 works, then re-bake `LootLaneDisplay` & `LootLaneMono` once `document.fonts.ready` resolves. |
| **iOS Safari WebGL context loss on tab backgrounding** | Black or frozen canvas on resume | Handle `webglcontextlost`/`webglcontextrestored`, rebuild procedural textures & `BitmapFont`s, and test via `DEV` drawer `Sim Context Loss`. |
| **`DEV` drawer `backdrop-filter` skews benchmarks** | False FPS regressions while profiling | Remove `backdrop-filter` from `#debug-panel` (and all 8 live-gameplay HUD selectors) in Phase 0. |
| **Elemental VFX clutter obscures bullets/hazards** | Harder dodging in late-game waves | Enforce 4-tier visual hierarchy: mute Trooper Pack darts (`0.72×`, `alpha 0.52`, no halos), cap mob status overlays (`48/28/16`), keep enemy telegraphs/beams on top z-layers, and aggregate rapid non-crit pellet hits. |

---

## 7. Ready-to-Use Orchestrator Handoff Prompt

> Execute the Phase 4 PixiJS/WebGL migration and visual overhaul plan in `docs/epics/phase-4-pixijs-migration-and-visual-plan.md` phase by phase, starting with **Phase 0**, then executing **Phase 1** and **Phase 2** (in parallel or sequentially). Follow every locked design decision in Sections 3–5 (4-tier readability hierarchy, locked Element/Weapon/Manufacturer/Combo palettes, Core-vs-Rim tinting, batch-separated normal/add PixiJS scene graph, 29-frame `vfx_atlas`, no per-enemy `Filter`s, and hard VRAM/draw-call/bundle budgets). Follow `AGENTS.md` strictly (feature branches, strict TypeScript, `npm run build` + `npm run build:single` at every gate, persistent Vite dev daemon on `http://localhost:5173` + `.url.json` preview card, and `430×932` browser verification via the `DEV` drawer and `Run Chaos Stress` preset). **Pause for my playtest review at the end of Phase 2 (Pixi parity live A/B toggle) and Phase 3 (distinct 6×4 weapon/element & combo screenshot matrix) before starting Phase 4 and Phase 5.**
