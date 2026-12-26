# Loot Lane (`slider-game`) — PixiJS/WebGL Migration & Visual Enhancement Plan

> **Purpose:** Self-contained handoff plan for an orchestrator agent to migrate Loot Lane from immediate-mode Canvas 2D to **PixiJS v8 (WebGL)**, resolve late-game mobile thermal throttling and frame stutter, make all **6 weapon archetypes**, **4 elements**, and **4 signature combos** unmistakably distinct, and upgrade world/unit visuals using **Nano Banana (`generate_image`)** sprites — without materially changing gameplay balance or losing instant web/GitHub Pages deployment.

---

## 1. Current Baseline & Verified Bottlenecks

### Repo Layout & Stack
- Vanilla TypeScript + Vite 8 (`package.json`), strict TS (`verbatimModuleSyntax`, `noUnusedLocals`, `noUnusedParameters`, `erasableSyntaxOnly` in `tsconfig.json`).
- Dual build targets in `vite.config.ts`:
  - `npm run build` (`tsc && vite build`) — deploys to GitHub Pages via `.github/workflows/deploy-pages.yml`.
  - `npm run build:single` (`SINGLEFILE=1 vite build`) — inlines assets into a single HTML file (`assetsInlineLimit: 100000000`).
- Simulation and rendering are **already cleanly decoupled** via the `RenderState` interface (`src/game/types.ts:927-986`):
  - `src/game/engine.ts` (~8,624 lines) owns game loop, physics, pooling, audio triggers, and emits `RenderState` to `this.renderer.render(ctx, cw, ch, renderState)` (`engine.ts:8547-8623`).
  - `src/game/renderer.ts` (~5,891 lines) implements `SynthwaveRenderer` in immediate-mode Canvas 2D.
  - `src/game/sprites.ts` loads 5 existing PNGs from `src/assets/sprites/` (`player_trooper.png`, `enemy_drone.png`, `enemy_raider.png`, `enemy_boss.png`, `loot_crate.png`).
  - `src/game/audio.ts` (~753 lines) synthesizes Web Audio SFX.
  - `src/main.ts` (~4,284 lines) & `src/style.css` (~4,213 lines) own the DOM HUD, modals, and `DEV` drawer (`F9` / `` ` ``).

### Verified Performance / Thermal Culprits
| Area | Finding | Location |
| :--- | :--- | :--- |
| **Damage numbers** | Up to ~85–90 numbers/frame; each does `save()`/`restore()`, per-number `ctx.font` churn, `strokeText()` + `fillText()`; overcrits (`critTier === 2`) also trigger **`ctx.shadowBlur = 12`** + a second `'OVERCRIT!'` stroke pass. | `src/game/renderer.ts:5499-5572` |
| **Bullets** | Up to 480 active bullets each call `save()`/`restore()`, `translate()`, `rotate()`, `scale()`, uncached `hexToRgba()` parsing, and 3–4 `roundRect()`/`arc()` fills. `ricochet_disc` calls `createLinearGradient()` *per bullet per frame*. | `src/game/renderer.ts:5032-5260`, `5878-5890` |
| **Effects** | Every ring (≤48), zap (≤45), and particle (≤220) calls `ctx.save()`/`restore()` + `globalAlpha`. | `src/game/renderer.ts:5442-5493` |
| **Gradients** | 38 `createLinearGradient` + 10 `createRadialGradient` calls across `renderer.ts`, including full-screen backdrop/deck gradients rebuilt each frame. | `src/game/renderer.ts:155-240` |
| **CSS compositor** | 11 `backdrop-filter: blur(6px–10px)` rules cause mobile browsers to re-blur the live 60 fps canvas every frame when overlaying gameplay. | `src/style.css` |
| **Canvas DPR** | `devicePixelRatio` capped at `2` (4× pixel fill rate on modern phones); no `{ alpha: false }` context hint. | `src/game/engine.ts:287`, `1033-1035` |
| **GC / array churn** | Four `.filter()` allocations at the end of `updateBullets`; `this.enemies.find()` per homing rocket; `ELEMENT_IDS.filter()` on status procs; `this.enemies.filter().slice(0,2)` on overcrit chain; `.splice()` / `.shift()` in hot loops; `acquireBullet()` linearly scans 480 slots from `0`. | `src/game/engine.ts:331-350`, `2423-2439`, `2840`, `2867-2875`, `2971-2975`, `8436`, `8490` |
| **Config mismatch** | `BALANCE.maxActiveBullets` is `560`, but `initBulletPool()` allocates `480`. | `src/game/config/balance.ts:34`, `src/game/engine.ts:300` |
| **Audio voices** | `playGateBump()` has no cooldown; overcrits spawn 5 oscillators at once. | `src/game/audio.ts:443-466` |

### Verified Visual Overlap Culprits
Several weapons and elements currently share nearly identical **cyan** hues, making them blend together in dense late-game waves:
- `src/game/config/elements.ts:6-23`:
  - **Cryo:** `#38e8ff` (glow `#7df9ff`)
  - **Shock:** `#00f0ff` (glow `#a5f3fc`)  ← almost indistinguishable
- `src/game/config/weapons.ts:193-329`:
  - **Pulse Repeater (`kestrel`):** `#22d3ee` (cyan)
  - **Volt Rail-Lance (`meridian`):** `#38bdf8` (sky cyan)
  - **Ricochet Disc (`parallax`):** `#00f0ff` (cyan)
  - *(Plus `prism_scattergun` `#f472b6`, `gyro_rocket_pod` `#fb923c`, `arc_coil` `#a855f7`.)*

---

## 2. Goals, Non-Goals & Guardrails

### Goals
1. **Materially reduce mobile heat & frame drops** in late-game chaos (100 troopers, max enemy density, boss fights, ricochet/arc storms) targeting steady 60 fps on mid-tier phones.
2. **Preserve or strictly elevate look & feel** — no "downgraded flat graphics" compromise.
3. **Make every weapon archetype (6), element (4), and signature combo (4) readable at a glance** via distinct silhouette, color, trail, muzzle flash, impact burst, and enemy status overlay.
4. **Build a modular PixiJS v8 renderer** backed by pooled sprites, `BitmapText`, additive glow (no expensive fullscreen blur filters), and Nano Banana sprites packed into texture atlases.
5. **Keep the architecture maintainable & reversible** during migration via a clean `GameRenderer` interface and a runtime renderer toggle (`?renderer=pixi|canvas` + `DEV` drawer switch) until Phase 5 sign-off.

### Non-Goals
- Do **not** alter combat DPS, drop odds, wave pacing, or progression balance during this work.
- Do **not** rewrite `engine.ts` game rules, `config/` progression systems, or the HTML/CSS HUD layout.
- Do **not** build Phase 4 backlog gameplay features (`docs/design/phase-4-backlog.md`: Daily Runs, Seed Cards, multi-BGM tracks) inside this effort.
- Do **not** wrap in Capacitor / native shells as part of this plan (keep GitHub Pages instant web deployment).

### Engineering Guardrails (from `AGENTS.md`)
- Work on feature branch(es); PR into `main`.
- Keep all tuning numbers (caps, colors, VFX scale/durations, DPR ceilings) centralized in `src/game/config/`.
- Respect `tsconfig.json` strict rules (`import type`, no unused locals/params, `erasableSyntaxOnly`).
- Verify `npm run build` and `npm run build:single` at every phase gate.
- Run mobile-portrait (`430×932`) live playtest checks via Vite dev daemon (`http://localhost:5173`), `.url.json` preview card, and browser subagent + `DEV` drawer stress tools.

---

## 3. Target Architecture

```text
src/game/
├── engine.ts                  # Unchanged game logic + Phase 0 GC/pool fixes
├── renderer.ts                # Legacy Canvas 2D renderer (kept as fallback until Phase 5)
├── render/
│   ├── types.ts               # GameRenderer interface + QualityTier + PerfSnapshot
│   ├── canvasRenderer.ts      # Thin wrapper adapting SynthwaveRenderer to GameRenderer
│   ├── pixiRenderer.ts        # Top-level PixiJS v8 scene graph orchestrator
│   ├── assetBank.ts           # Loads PNG/atlas textures + bakes legacy Canvas shapes once
│   ├── spritePools.ts         # Fixed-size O(1) pools for bullets, particles, rings, zaps, dmgText
│   ├── backdropLayer.ts       # Static biome sky/horizon textures + cheap scrolling grid/seams
│   ├── entityLayer.ts         # Gates, barriers, barrels, crates, drops, enemies, bosses, squad
│   ├── combatVfxLayer.ts      # Archetype bullets, trails, muzzle flashes, beams, status overlays
│   ├── damageTextLayer.ts     # BitmapText pool (crisp outlined digits, zero strokeText/shadowBlur)
│   ├── overlayLayer.ts        # Hurt vignette, finish gate, boss header, callout banners, sweep
│   ├── shaders.ts             # Optional lightweight GLSL filters (hit-flash, shield shimmer, grid)
│   └── perfMonitor.ts         # Rolling FPS, frame-time p95, entity counts, adaptive quality scaler
└── assets/
    ├── sprites/               # Existing + new Nano Banana entity/world sprites
    └── vfx/                   # Neutral/tintable Nano Banana VFX & projectile atlas sources
```

### `GameRenderer` Interface Contract (`src/game/render/types.ts`)
- `init(canvas: HTMLCanvasElement): Promise<void>` (async-safe for Pixi v8 WebGL/atlas init; legacy Canvas resolves immediately).
- `resize(cssWidth: number, cssHeight: number, dprCap: number): void`.
- `render(state: RenderState): void`.
- `setQualityTier(tier: 'high' | 'balanced' | 'battery'): void`.
- `getPerfStats(): RendererPerfStats` (draw calls if available, active pooled sprites, texture count, DPR).
- `dispose(): void`.

### Key PixiJS Performance Rules (Enforced Across All Phases)
- **Zero per-frame `Graphics` rebuilds** for repeating entities (bullets, enemies, gates, particles). Use pooled `Sprite`s / baked `Texture`s.
- **Additive glow sprites over fullscreen `BlurFilter`/`BloomFilter`** — soft radial glow textures with `blendMode = 'add'` achieve bright synthwave neon at a fraction of mobile GPU cost.
- **Atlas packing:** Consolidate projectiles + VFX into 1–2 texture atlases and world/enemy sprites into 1–2 atlases to stay within a low draw-call budget.
- **No `shadowBlur` or per-frame `strokeText()`** anywhere in Pixi — damage numbers use a pre-baked `BitmapText` atlas with baked dark outline.
- **Handle `webglcontextlost` / `webglcontextrestored`:** Rebuild any Canvas-baked textures cleanly when mobile OS reclaims a backgrounded tab's GPU context.
- **Bundle check for `build:single`:** Keep generated PNGs sized tightly to display size (e.g., 64–128 px for projectiles/VFX, 160–256 px for enemies/bosses, compressed WebP/PNG) so `build:single` stays practical.

---

## 4. Visual Disambiguation Matrix (Weapon, Element & Combo Spec)

To fix the current cyan pile-up, lock this design in **Phase 1** before generating sprites. Neutral-white base sprites + GPU tinting allow **one compact VFX sheet** to cover all element/rarity combinations.

### 4.1 Elements (4) — Distinct Hue + Silhouette + Enemy Status Overlay
| Element | Proposed Core / Glow Palette | Projectile Accent / Trail | Enemy Status Overlay (replacing tiny pips) |
| :--- | :--- | :--- | :--- |
| **Cryo** | Ice White-Blue `#b8f2ff` / `#38bdf8` *(shifted cooler & brighter vs Shock)* | Crystalline snowflake/diamond shards trailing frost mist | Translucent jagged **ice-crystal shell** + slow frost ring underneath |
| **Shock** | Electric Violet-Gold `#c084fc` / `#fef08a` *(moved cleanly off cyan!)* | Jagged high-voltage zigzag sparks & crackling arc forks | Orbiting **crackling arc halo** snapping between limbs |
| **Plasma** | Solar Orange-Red `#ff5e3a` / `#fde047` | Blazing teardrop ember tongues + rising heat sparks | Lick of **animated flame plumes** + rising ash flecks |
| **Corrosive** | Toxic Acid Lime `#7dff2b` / `#bef264` | Bubbling globules & dripping viscous trail dots | **Acid splatter drips** + pulsing green bubbles |

*(Note: verify contrast against all 3 biomes in `src/game/config/acts.ts`: `neon_skyway` indigo, `orbital_causeway` deep teal-blue, `solar_vault` purple-gold.)*

### 4.2 Weapon Archetypes (6) — Distinct Silhouette + Motion + Muzzle/Impact
| Archetype | Base Palette *(Kinetic)* | Projectile Silhouette | Muzzle / Trail / Impact Signature |
| :--- | :--- | :--- | :--- |
| **Pulse Repeater** (`kestrel`) | Crisp White-Cyan `#22d3ee` | Twin parallel sleek dart needles | Rapid tight alternating twin flashes, slim tracer streaks |
| **Prism Scattergun** (`redline`) | Hot Magenta `#f472b6` | Wide faceted prism chevron/crystal shards | Wide fan cone burst flash + sparkling refraction shards |
| **Volt Rail-Lance** (`meridian`) | Hyper White-Gold `#f8fafc` / `#fde047` *(was sky-cyan)* | Long spear-like hyper-velocity bolt | Crisp vertical rail flash line + persistent fading beam wake + piercing punch ring |
| **Gyro-Rocket Pod** (`caldera`) | Amber-Orange `#fb923c` | Chunky finned micro-missile | Back-blast puff + billowing smoke/ember ribbon trail + chunky shockwave explosion |
| **Ricochet Disc** (`parallax`) | Neon Mint-Teal `#2dd4bf` *(distinct from Pulse)* | Spinning hollow Tron ring/sawblade | Banked glowing ribbon afterimage escalating by bounce stack (1→3) + bright guardrail spark flare |
| **Arc Coil** (`faraday`) | Electric Indigo-Violet `#a855f7` *(innate `shock`)* | Pulsing tesla orb with live tendrils | Continuous jagged mini-bolt tail + branching chain-lightning zaps on hit |

*(Ensure elemental tinting preserves the weapon's silhouette and uses a **core-vs-rim split**: inner core/rim shows weapon identity, outer glow/trail/impact shows element!)*

### 4.3 Signature Combos (4) — Big Unmistakable Bursts
- **Superconduct** (`cryo + shock`): Expanding ice-and-violet lightning shatter ring + radial frost-bolt spikes.
- **Meltdown** (`plasma + corrosive`): Bubbling yellow-lime thermal crater + erupting acid-fire pillar.
- **Thermal Shatter** (`cryo + plasma`): Steam flash ring + flying backlit orange/ice glass-shard burst.
- **Acid Arc** (`shock + corrosive`): Thick forked emerald-white lightning web chaining between targets.

---

## 5. Phased Execution Plan

Each phase is shippable on its own branch/PR with clear exit criteria. **Phase 1 can run in parallel with Phase 2.**

```mermaid
flowchart LR
  P0["Phase 0: Telemetry + Quick Wins"] --> P1["Phase 1: Identity Spec + Nano Banana VFX"]
  P0 --> P2["Phase 2: PixiJS v8 Core Port (Parity)"]
  P1 --> P3["Phase 3: Distinct Weapons, Elements & Combos"]
  P2 --> P3
  P3 --> P4["Phase 4: Richer World, Enemy & Boss Sprites"]
  P4 --> P5["Phase 5: Hardening, Cleanup & Cutover"]
```

### Phase 0 — Baseline Telemetry & Zero-Risk Quick Wins
**Goal:** Quantify current frame times/entity counts and land pure performance wins before migrating.
- **Tasks:**
  1. Add a compact `PERF` readout section in the `DEV` drawer (`F9` / `` ` ``): rolling FPS, worst/p95 frame ms, active `bullets`, `enemies`, `particles`, `dmgNumbers`, `rings`, `zaps`, and current `DPR`.
  2. Fix `initBulletPool()` / `BALANCE.maxActiveBullets` mismatch (`480` vs `560`) in `src/game/engine.ts:300` so pool matches config cleanly.
  3. Replace O(n) hot-loop array churn in `src/game/engine.ts`:
     - Replace the 4 end-of-frame `.filter()` sweeps (`lines 2971-2975`) with in-place compaction.
     - Replace `activeBullets.splice(i, 1)` and `particles.shift()`/`dmgNumbers.shift()` with swap-and-pop / ring-buffer overwrite where ordering doesn't matter.
     - Add a rotating cursor / free-list stack to `acquireBullet()` (`lines 331-350`) for O(1) allocation.
     - Replace `this.enemies.find()` per homing rocket with a per-frame `enemyById` lookup map or cached reference.
     - Eliminate `ELEMENT_IDS.filter()` and `this.enemies.filter().slice(0,2)` allocations inside hit paths; switch remaining `Math.hypot` checks to squared distance.
  4. Prune dead enemy IDs from `trooperDmgBuffer` (`engine.ts:240, 8412-8420`) to prevent unbounded Map growth on long runs.
  5. Rate-limit `playGateBump()` in `src/game/audio.ts:456-466` (e.g., 45 ms cooldown) and add a soft oscillator cap for overcrit bursts.
  6. Remove `backdrop-filter: blur(...)` from **active-gameplay HUD** elements in `src/style.css` (keep blur only on paused modals/drawers); replace with slightly richer translucent fills so look & feel stays sleek.
- **Exit Gate:**
  - `npm run build` and `npm run build:single` succeed with zero TS errors.
  - Record baseline FPS / p95 ms in `DEV` drawer during a dense Act 3 / boss stress test (`430×932` browser + optional user phone spot-check).

---

### Phase 1 — Visual Identity Spec & Nano Banana Asset Pipeline
*(Can execute in parallel with Phase 2.)*
**Goal:** Finalize the weapon/element palette & silhouette matrix and generate a cohesive, clean VFX + projectile sprite pack.
- **Tasks:**
  1. Update palette tokens in `src/game/config/elements.ts` (fix `cryo` vs `shock` overlap) and `src/game/config/weapons.ts` (separate `pulse_repeater`, `volt_rail_lance`, `ricochet_disc`), plus add lightweight VFX config metadata (trail style, glow scale, core/rim tint behavior).
  2. Document the style guide in `docs/design/visual-identity-and-vfx.md` so all Nano Banana prompts share consistent top-down 2.5D synthwave lighting, crisp dark cel-outline style (matching existing `src/assets/sprites/*.png`), and angle conventions (projectiles facing **up / `-Y`**).
  3. Generate Nano Banana (`generate_image`) sprite assets:
     - **6 Weapon projectile sprites** (white/neutral tintable core + crisp distinct silhouette; separate glow halo sprite).
     - **Muzzle flash set** (rapid needle, wide prism cone, rail streak, rocket blast, disc flare, tesla snap).
     - **Elemental VFX sprites** (ice crystal shard, jagged lightning bolt segment, flame tongue/ember, acid droplet/splat bubble, smoke puff, soft radial glow, shockwave ring).
     - **4 Enemy status overlay sprites** (frost encasement, electric arc halo, burn flame wreath, corrosive acid drip).
     - **4 Signature combo burst sprites/sheets** (optional hero centerpieces for Superconduct, Meltdown, Thermal Shatter, Acid Arc).
  4. Post-process assets: clean transparent backgrounds (or pure-black if using additive blending), tightly crop, power-of-two/atlas pack into `src/assets/vfx/` (e.g., `vfx_atlas.png` + `vfx_atlas.json`) using a reproducible build/scratch script. Keep individual sprites sized cleanly (64–128 px) to protect `build:single` size.
- **Exit Gate:**
  - Every generated sprite is visually inspected (no stray background halos, consistent facing, clean edges at small mobile scale).
  - Atlas JSON loads cleanly and stays within reasonable weight (target ≤ ~400–600 KB total compressed for VFX atlas).

---

### Phase 2 — PixiJS v8 Core Port (Feature Parity + A/B Toggle)
**Goal:** Replace immediate-mode Canvas 2D with a batched PixiJS v8 WebGL scene graph preserving **100% of current visuals & features**, selectable side-by-side against legacy Canvas 2D.
- **Tasks:**
  1. Install `pixi.js` (v8). Verify Vite tree-shaking, `tsconfig.json` compatibility (`verbatimModuleSyntax` / `erasableSyntaxOnly`), and `build:single` output size.
  2. Introduce `src/game/render/types.ts` (`GameRenderer` interface), `src/game/render/canvasRenderer.ts` (wrapping existing `SynthwaveRenderer`), and a runtime switch (`?renderer=pixi|canvas` + `DEV` drawer toggle, defaulting to `pixi` once parity passes; note changing renderer reloads or re-mounts cleanly since Canvas 2D and WebGL cannot share the same `<canvas>` element).
  3. Build `src/game/render/assetBank.ts`:
     - Load existing 5 PNGs from `src/assets/sprites/`.
     - Bake complex legacy procedural Canvas routines *once at startup* into Pixi `Texture`s (fallback visuals for any entity not yet replaced by Nano Banana art in Phase 4).
     - Implement `rebuildProceduralTextures()` hook for `webglcontextrestored`.
  4. Build `src/game/render/spritePools.ts`:
     - Pre-allocated pools for bullets (560), particles (240), rings (48), zaps (45), and `BitmapText` damage numbers (96) with O(1) acquire/release and zero per-frame allocations.
  5. Port layers to achieve full parity with `SynthwaveRenderer`:
     - `backdropLayer.ts` (cached per-biome sky/horizon textures + cheap scrolling perspective seams/flank grids).
     - `entityLayer.ts` (acid pools, lane telegraphs, flip-gates/forks, barriers, barrels, crates, drops, shield-pylon tethers, all 9 `EnemyKind`s, all 3 `BossKind`s + `BossPartKind`s, squad/troopers/wingmen/drones/hero + thumb slider).
     - `combatVfxLayer.ts` (bullets, sniper/prism/blazing/orbital beams, Dyson solar sweep, rings, zaps, particles).
     - `damageTextLayer.ts` (`BitmapText` font atlas with pre-baked dark outline + scale/alpha pop; overcrit uses crisp magenta/orange glow sprite behind text instead of `shadowBlur`).
     - `overlayLayer.ts` (hurt vignette, grace indicator, finish gate, boss header bar, callout banners, outro transitions).
  6. Integrate `perfMonitor.ts` with DPR capping & **adaptive quality governor**:
     - Default `high`: DPR cap `1.5–2.0` (test `1.5` vs `2.0` on phone), full glow & particle budgets.
     - `balanced`: DPR cap `1.5`, reduced secondary particles/afterimages.
     - `battery`: DPR cap `1.25`, tighter damage-number/particle caps, simplified glow layers.
     - Auto-step down if rolling frame time stays > 22 ms for ~2 s (manual override in `DEV` drawer and optional Settings toggle).
- **Exit Gate:**
  - Full run across all 3 biomes + boss fights + `DEV` drawer stress scenarios (100 troopers, max density, all weapons) runs in `430×932` with **zero console errors**, **zero visual regressions**, and clean A/B FPS/frame-time improvement vs Phase 0 Canvas 2D.
  - Background/foreground tab recovery (`webglcontextlost` simulation) restores textures cleanly.

---

### Phase 3 — Distinct Guns, Elements & Combos Visual Pass
**Goal:** Deliver the signature upgrade where every gun, element, and combo feels dramatically different and readable even during peak late-game chaos.
- **Tasks:**
  1. Swap `combatVfxLayer.ts` to use Phase 1's Nano Banana projectile atlas, muzzle flashes, additive glow halos, and trail emitters:
     - Implement **core-vs-rim tinting**: weapon archetype defines silhouette + core accent; element defines outer glow, trail particles, and impact burst.
     - Give `gyro_rocket_pod` billowing smoke/ember ribbons, `volt_rail_lance` sharp fading laser wakes, `ricochet_disc` stack-escalating Tron afterimage rings (1→3), `arc_coil` live jagged tail arcs, `prism_scattergun` wide sparkling refraction cones, and `pulse_repeater` tight twin tracer streams.
  2. Replace subtle enemy status pips with crisp **Phase 1 enemy status overlays** (Cryo frost shell, Shock arc halo, Plasma flame wreath, Corrosive acid drips) attached per active status — capped/scaled cleanly so swarms stay legible instead of muddy.
  3. Upgrade **4 Signature Combo bursts** (`superconduct`, `meltdown`, `thermal_shatter`, `acid_arc`) with multi-layer additive sprite/shockwave bursts and brief punchy scale/flash feedback.
  4. Extend damage-number aggregation in `engine.ts` (`emitDamageNumber`) optionally for rapid non-crit elemental/dot/hero spam so big crits/overcrits and combo numbers shine clearly.
  5. Optional targeted **audio-feel polish** in `src/game/audio.ts` to reinforce visual identity (e.g., sharper glass-crack accent on Cryo, dry sizzle on Corrosive, crackling zap layer on Shock) while keeping voice limits tight.
- **Exit Gate:**
  - Capture a `430×932` screenshot matrix via browser subagent (using `DEV` drawer to equip each of the 6 weapons × 4 elements + trigger each combo) verifying instant readability at a glance.
  - Confirm frame times remain steady at 60 fps under stress (100 troopers + max enemy density + elemental combos).

---

### Phase 4 — Richer World, Enemy & Boss Visual Upgrade
**Goal:** Elevate the overall visual richness beyond procedural shapes by selectively replacing baked fallbacks with cohesive Nano Banana sprites and lightweight GPU shaders.
- **Tasks:**
  1. **Enemies & Props Atlas** (prioritize highest screen-time silhouettes first):
     - Upgrade `swarm_runner`, `barrier_bruiser`, `bomb_bot`, `lane_sniper`, `loot_speeder`, `mini_boss`, `shield_pylon_drone`, `solar_prism_turret`, `vault_guardian_mech`.
     - Upgrade crates, explosive barrels, shield barriers, and flip-gate frames/headers.
  2. **Boss Showcase Sprites:**
     - Upgrade `war_rig`, `aegis_carrier`, and `helios_zero` chassis + modular destructible parts (`BossPartKind`) with clear damage/exposed states.
  3. **Lightweight GPU Polish (`shaders.ts`):**
     - Single-pass enemy hit-flash / elemental rim tint (no duplicate masked draws).
     - Scrolling perspective synthwave road grid & horizon sun/causeway/vault shimmer shader per biome (`neon_skyway`, `orbital_causeway`, `solar_vault`).
     - Subtle additive shield shimmer on `mirror_shield` and hero shield bubble.
     - Crisp Dyson solar sweep distortion/glow band.
  4. **Check draw calls & texture memory** after each batch (stay disciplined — don't blow up atlas pages on mobile GPUs).
- **Exit Gate:**
  - Visual review across all 3 biomes + all 3 bosses in `430×932`.
  - No thermal/FPS regression compared to Phase 2/3 baseline.

---

### Phase 5 — Hardening, Cleanup & Cutover
**Goal:** Final verification, bundle audit, and removing obsolete migration scaffolding.
- **Tasks:**
  1. Real-device sanity pass (user phone playtest on iOS Safari and/or Android Chrome): confirm cooler thermals, responsive touch drag, crisp HUD clearance, smooth late-game waves & boss fights.
  2. Remove `?renderer=canvas` fallback & legacy Canvas 2D drawing code (`src/game/renderer.ts` / `canvasRenderer.ts`) **only after** real-device sign-off — or keep a minimal emergency fallback if desired.
  3. Audit `dist/` and `build:single` bundle sizes, verify zero unused assets or orphan dependencies.
  4. Update `docs/design/` / `docs/epics/` with the completed migration doc (if user wants it committed to the repo) and open clean PR against `main`.
- **Exit Gate:**
  - `npm run build` + `npm run build:single` pass cleanly.
  - Full `430×932` browser verification + zero console errors.
  - Live preview card (`.url.json` → `http://localhost:5173`) ready for final user playtest before merge.

---

## 6. Risk Register & Mitigations

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| **`build:single` HTML grows too large** (PixiJS ~150–200 KB gz + Nano Banana PNGs) | Slower single-file sharing/loading | Tightly size/compress atlas PNGs (64–128 px VFX, 160–256 px bosses); consider WebP where supported; check `build:single` byte size at every phase gate. |
| **Art-style mismatch between generated sprites** | Game looks like a collage instead of cohesive synthwave | Write a locked style guide in Phase 1 (`docs/design/visual-identity-and-vfx.md`), reference existing `src/assets/sprites/*.png` as `ImagePaths` in `generate_image`, review side-by-side in an atlas contact sheet before integration. |
| **Fullscreen WebGL `BlurFilter`/`BloomFilter` re-introduces mobile heat** | Defeats the migration goal | Ban fullscreen post-process blur passes on mobile; use baked radial glow textures with `blendMode = 'add'` instead. |
| **iOS Safari WebGL context loss on tab backgrounding** | Black/frozen canvas on resume | Listen for `webglcontextlost` / `webglcontextrestored`, pause RAF cleanly, and re-upload any Canvas-baked textures. |
| **Big-bang rewrite breaks gameplay or stalls** | Long unplayable branch | Keep `engine.ts` combat logic untouched; ship behind `GameRenderer` + `?renderer=pixi|canvas` toggle with Phase 0–5 independently mergeable PRs. |
| **Elemental VFX clutter reduces bullet/hazard readability** | Harder dodging in late-game chaos | Keep player projectiles slightly lower opacity/size for troopers vs. hero; keep enemy projectiles/laser telegraphs high-contrast on top z-layer; aggregate damage numbers. |

---

## 7. Ready-to-Use Orchestrator Handoff Prompt

When you're ready to execute this plan, you can hand off with something like:

> Execute the PixiJS/WebGL migration and visual enhancement plan in `pixijs-migration-and-visual-plan.md` phase by phase, starting with **Phase 0** and **Phase 1**. Follow `AGENTS.md` strictly (feature branches, `npm run build` + `npm run build:single` checks, strict TypeScript, live `http://localhost:5173` preview daemon + `.url.json` card, and `430×932` browser verification using the `DEV` drawer). Pause for my playtest review at the end of **Phase 2** (Pixi parity A/B) and **Phase 3** (distinct weapon/element screenshot matrix) before proceeding to **Phase 4** and **Phase 5**.
