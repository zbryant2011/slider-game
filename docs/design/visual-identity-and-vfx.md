# Loot Lane — Visual Identity & VFX Style Guide

> **Scope:** Authoritative art direction, color disambiguation, and sprite/atlas conventions for the Phase 4 PixiJS v8 renderer and asset pipeline.

## 1. Camera, Silhouette & Linework Conventions

- **Camera Angle:** Top-down 2.5D (~65° overhead pitch), matching the canonical `420×760` portrait playfield (`ROAD_LEFT = 34`, `ROAD_RIGHT = 386`, `PLAYER_Y = 586`, `DEFENSE_LINE_Y = 620`).
- **Facing Convention:**
  - Player squad (`hero_commander`, `trooper_base`, `wingman_*`, `drone_*`), player projectiles, and muzzle flashes face **UP (`-Y`, 12 o'clock)**.
  - Enemies, Mini-Bosses, and Sector Bosses (`war_rig`, `aegis_carrier`, `helios_zero`) face **DOWN (`+Y`, 6 o'clock)**.
- **Linework & Shading:**
  - **Solid hardware** (units, enemies, bosses, crates, barrels, pylons, rockets) uses crisp `#070512` dark ink outlines (~2.5–3 px at 160 px width) and 3-step painted cel-metal shading.
  - **Pure energy VFX** (glows, muzzle flashes, lightning, flames, rings, combo bursts) have **no dark outline** and fade smoothly to pure black `#000000` for halo-free additive (`add`) blending.

## 2. 4-Tier Visual Readability Hierarchy

1. **Tier 1 — Skyway & Horizon (`L = 6–18%`):** Dark road decks keep projectiles and telegraphs crisp; road grid alpha never exceeds `0.14`.
2. **Tier 2 — Allied Fire Stratification:**
   - **Basic Trooper (`trooper`):** `0.72×` scale, `alpha = 0.52`, no glow halo, no trail, no muzzle flash sprite.
   - **Veteran Trooper (`veteran`):** `0.90×` scale, solar-gold `#fbbf24` tint, `alpha = 0.78`, subtle warm halo (`alpha = 0.25`).
   - **Hero / Wingman / Drone:** Full `1.0–1.15×` scale, `alpha = 1.0`, full silhouette, additive halo, and weapon-specific trails/impacts.
3. **Tier 3 — Enemies, Props & Bosses (`L = 30–65%` + `#070512` ink outline):** Bold top-down silhouettes with body-anchored status overlays (`48/28/16` cap by quality tier) and pooled HP/shield bars.
4. **Tier 4 — Hazards, Combos & Overcrits (`L = 85–100%`, top z-layers):** Enemy laser telegraphs, Orbital Strike markers, Prism Rays, Signature Combos, and Crit/Overcrit callouts always cut cleanly over player fire.

## 3. Locked Element & Weapon Palettes

### Elements (`src/game/config/elements.ts`)
- **Cryo:** `#93e5ff` / glow `#e0f7ff` — diamond frost shards, jagged ice-crystal collar (`status_cryo_shell`, `normal`).
- **Shock:** `#c084fc` / glow `#fef08a` — violet/lemon-gold lightning, stuttering arc halo (`status_shock_halo`, `add`).
- **Plasma:** `#ff4d2e` / glow `#fde047` — crimson-orange flame plumes (`status_plasma_wreath`, `add`).
- **Corrosive:** `#84ff2e` / glow `#d9f99d` — glossy acid droplets & splatter blisters (`status_corrosive_drip`, `normal`).

### Weapons (`src/game/config/weapons.ts`)
- **Pulse Repeater (`kestrel`):** `#22d3ee` / `#ecfeff` — `proj_pulse_dart`, twin darts + Kestrel spool ramp.
- **Prism Scattergun (`redline`):** `#f43f9e` / `#fdf2f8` — `proj_prism_shard`, tumbling crystal cone.
- **Volt Rail-Lance (`meridian`):** `#fde047` / `#ffffff` — `proj_rail_lance`, vertical laser wake + pierce rings.
- **Gyro-Rocket Pod (`caldera`):** `#fb923c` / `#fef08a` — `proj_gyro_rocket`, smoke/flame trail + dual shockwave.
- **Ricochet Disc (`parallax`):** `#2dd4bf` / `#5eead4` — `proj_ricochet_disc`, `22 rad/s` spin + bounce stack escalation (Overcharged Gold `#fef08a` at 3 stacks).
- **Arc Coil (`faraday`):** `#a855f7` / `#fef9c3` — `proj_arc_orb`, jagged zap tail + two-pass branching chain lightning.

### Core-vs-Rim Elemental Tinting & Crit Layering
- Elemental weapons preserve their archetype silhouette in `bulletCoreLayer` (`70% white / 30% weapon base`) while tinting outer glow halos, trails, and impacts 100% to `ELEMENT_META[element].color`.
- Crits (`critTier === 1`) and Overcrits (`critTier === 2`) **never suppress elemental tinting**; they layer additive `vfx_star_flare` tip flares (`#fde047` for Crit; `#ff2bd6` + `#ff7b00` for Overcrit).

## 4. Atlas Pipeline (`scripts/pack_atlas.py`)

- **Background Rules:**
  - `add`-blend raw sprites use solid pitch-black `#000000` backgrounds converted via max-channel luminance black-to-alpha.
  - `normal`-blend raw sprites use solid magenta `#FF00FF` (or `#00FF00` green when the sprite has magenta/violet accents) stripped via chroma-key + 1 px edge despill.
- **Packing & Budgets:** 2 px transparent gutter + 1 px edge extrusion, shelf-packed into power-of-two PixiJS v8 `Spritesheet` atlases:
  - `src/assets/vfx/vfx_atlas.{png,json}` (`≤ 350 KB`)
  - `src/assets/sprites/entities_atlas.{png,json}` (`≤ 550 KB`)
  - `src/assets/sprites/bosses_atlas.{png,json}` (`≤ 550 KB`)
