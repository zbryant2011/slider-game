# Epic: Phase 3 — Elemental Buildcraft, Glitched Loot, 3-Act Campaign & Deep Meta

> **Status:** Complete — Milestones G, H, I, and J Implemented & Verified (`feat/phase-3-milestones-h-j-density` PR pending playtest merge)
> **Design References:**
> - [Phase 3 Systems Spec](../design/phase-3-systems.md)
> - [Vision & Theme](../design/vision-and-theme.md)
> - [Core Gameplay Loop & Encounters](../design/core-loop.md)
> - [Loot, Weapons & RPG Systems](../design/loot-and-rpg.md)
> - [Progression, Route Map & Loot Economy (Phase 2 Base)](../design/progression.md)
> - [Phase 4+ Backlog (Out of Scope)](../design/phase-4-backlog.md)

---

## 1. Epic Goal

Deepen the polished Phase 2 roguelite foundation (`Loot Lane` — TypeScript + Canvas PWA) across **4 playable milestones (`G → J`)** and **12 incremental stories (`P3-1` – `P3-12`)**:
1. **Milestone G — Elements, Combos & Fixed Manufacturers (`P3-1` – `P3-3`):** Ship `Cryo`, `Shock`, `Plasma`, and `Corrosive` + the 4 Signature Combos (`Superconduct`, `Meltdown`, `Thermal Shatter`, `Acid Arc`), multi-source painting (Weapons, Class Slots, Elemental Barrels), and the 6 fixed Weapon Manufacturers (`KESTREL`, `REDLINE`, `MERIDIAN`, `CALDERA`, `PARALLAX`, `FARADAY`).
2. **Milestone H — Glitched Gear, Reactive Buildcraft & Build/Career Dossier (`P3-4` – `P3-6`):** Introduce **Glitch Crimson** cursed weapons/augments (Auto-Scrap immune), 12 reactive trigger-based Passive Augments, 6 Boss Relics, Chop Shop/Service Bay Elemental Infusion & Black-Market slots, and the **Unified Build & Career Dossier** (mid-run live Inspector + between-runs Run History, Career Stats & Field Codex).
3. **Milestone I — 3-Act Biome Campaign & Unique Sector Bosses (`P3-7` – `P3-9`):** Transform the single 10-row sector into **3 Acts × 8 Rows (`24 Stops`, ~15–18 min full run)**: *Act 1: Neon Skyway* (*Outrun War-Rig Mk-IV*) → *Act 2: Orbital Causeway* (*Aegis Orbital Carrier*) → *Act 3: The Solar Vault (Dyson Horizon)* (*HELIOS-ZERO: THE VAULT SOVEREIGN*), plus Campaign Victory climax & **Endless Overdrive (Act 4+)**.
4. **Milestone J — Deep Meta: 6 Runners, Overdrive Heat, Contracts & Dev Tools (`P3-10` – `P3-12`):** Add 3 new Starting Runners (covering every archetype), build-agency Garage upgrades, **Overdrive Heat (`0→10`)** Ascension ladder, **18 Milestone Contracts / Feats**, and full Phase 3 `DEV` drawer + `430×932` portrait verification.

### Instructions for Implementation Agents
1. **Follow `AGENTS.md`:** Build within the existing TypeScript + Vite Canvas PWA (`strict` mode, `verbatimModuleSyntax: true` → `import type`, `npm run build` + `npm run build:single`, mobile-portrait `430×932` browser verification, and Vite daemon preview card at `http://localhost:5173`).
2. **Keep Balance Centralized:** Add config modules under `src/game/config/` (`elements.ts`, `glitch.ts`, `acts.ts`, `heat.ts`, `contracts.ts`) alongside existing configs (`balance.ts`, `weapons.ts`, `classes.ts`, `encounters.ts`, `map.ts`, `shop.ts`, `events.ts`, `meta.ts`).
3. **Ship Incrementally by Milestone (`G → J`):** Land each milestone as its own PR against `main`, keeping the game playable, type-clean, and playtest-verified after every story.
4. **Stay Inside Phase 3 Scope:** Do **not** implement Phase 4+ items (Daily Runs / seeded challenges, shareable build codes, custom per-Act BGM tracks).
5. **Preserve Readability:** Enforce max 2 status pips per enemy, throttled Burn DoT popups, distinct element glyphs (`❄`, `⚡`, `🔥`, `☣`), and Auto-Scrap immunity for `glitched` drops.

---

## 2. Implementation Stories

### Milestone G — Elements, Combos & Fixed Manufacturers

#### Story `P3-1`: Elemental Status Engine & 4 Signature Combos
**Objective:** Build the data-driven status effect simulation, non-cancelling coexistence rules, and 4 Signature Cross-Element Combos inside combat.

- **Scope:**
  - **Config & Types (`src/game/config/elements.ts`, `src/game/types.ts`):**
    - Define `ElementId` (`'cryo' | 'shock' | 'plasma' | 'corrosive'`), `ComboId` (`'superconduct' | 'meltdown' | 'thermal_shatter' | 'acid_arc'`), `EnemyStatusState`, and `ELEMENT_CONFIG` / `COMBO_CONFIG` tables matching [phase-3-systems.md](../design/phase-3-systems.md) §1.
    - Track per-enemy active statuses (`cryo`, `shock`, `plasma` 1–5 stacks, `corrosive` 1–3 stacks, combo ICD timers) and acid-pool zone entities (`MELTDOWN`).
  - **Combat Simulation (`src/game/engine.ts`):**
    - Apply Cryo slow (35% / 20% vs. bosses) + Brittle Ice Shatter on Hero Crit (`1.8s` ICD), Shock `1.55×` shield damage + Overloaded `+15%` crit taken + chain arc, Plasma stacking Burn DoT (capped at 5 stacks + Ember Pop on death), and Corrosive `+10%`/stack all-source vuln (capped at 3 stacks + `1.3×` vs. Vault/armor).
    - Trigger the 4 Signature Combos with `0.9s` per-target ICD: `Superconduct` (`Cryo+Shock`), `Meltdown` (`Plasma+Corrosive`), `Thermal Shatter` (`Cryo+Plasma`), and `Acid Arc` (`Shock+Corrosive`). Unpaired pairs coexist cleanly.
    - Track `combosTriggered` and per-combo counts in `RunStats` / `CampaignRunTotals`.
- **Acceptance Criteria:**
  - [x] Each of the 4 elements applies measurable combat effects to Swarm Runners, Barrier Bruisers, Crates, and Boss parts.
  - [x] All 4 Signature Combos trigger reliably with distinct burst/DoT/chain mechanics and obey the `0.9s` per-target ICD; non-paired elements coexist without cancelling.
  - [x] `Plasma` Burn DoT numbers throttle cleanly (`0.45s` roll-up per target) with zero console errors or FPS drops during dense waves.

#### Story `P3-2`: Multi-Source Elemental Painting — Weapons, Class Slots & Elemental Barrels
**Objective:** Make elemental combos effortless with one-thumb single-gun controls by painting elements across weapons, Wingmen/Drones, and highway barrels.

- **Scope:**
  - **Weapon Element Rolls (`src/game/loot.ts`, `src/game/config/weapons.ts`, `src/game/types.ts`):**
    - Add `element: ElementId | null` on `Weapon` and `Bullet`.
    - Roll odds by rarity: Common `0%` (Arc Coil always `shock`), Uncommon `40%`, Rare `65%`, Epic `85%`, Legendary/Glitched `100%`. Non-elemental weapons gain `+8%` Kinetic base damage.
    - Surface element icon + color pill on lane drop beams, HUD weapon badge, Synth-Terminal draft cards, and Chop Shop offers.
  - **Class Slot Elements (`src/game/config/classes.ts`, `src/game/engine.ts`):**
    - Wire innate elements: `Vanguard Bruiser` (`cryo`), `Breacher Mech` (`corrosive`), `Heavy Gunner` (`plasma`), `Tesla Sentinel` (`shock`), `Lock-On Sniper Drone` (inherits Hero element + `shock` pairing at `Lv.2+`), `Gate-Hacker Drone` (`shock` chip), `Magnet / Scrap Bot` (`corrosive` ping at `Lv.2+`).
    - Show each slot's element glyph badge on Draft cards and loadout indicators.
  - **Elemental Barrels & VFX/Audio (`src/game/engine.ts`, `src/game/renderer.ts`, `src/game/audio.ts`):**
    - Convert ~45% of spawned Explosive Barrels into `Cryo`, `Shock`, `Plasma`, or `Corrosive` barrels (`115px` blast radius applying full stacks).
    - Render max 2 translucent status pips per enemy with unique shapes (`❄`, `⚡`, `🔥`, `☣`), elemental rim tinting (`18–28%`), acid pool zones, combo shockwave rings/floating banners, and crisp combo audio stingers.
- **Acceptance Criteria:**
  - [x] Pairing a `Shock` weapon (e.g., `Arc Coil`) with `Vanguard Bruiser` triggers **Superconduct** automatically during combat.
  - [x] Elemental Barrels are instantly distinguishable on the highway and trigger combos when detonating primed packs.
  - [x] Enemies display at most 2 readable status pips without hiding enemy threat tier silhouettes.

#### Story `P3-3`: Fixed Weapon Manufacturers — 6 Signature Chassis Perks & Visual Stamps
**Objective:** Give every weapon archetype real mechanical manufacturer identity beyond cosmetic prefixes.

- **Scope:**
  - **Manufacturer Config (`src/game/config/weapons.ts`, `src/game/types.ts`):**
    - Add `ManufacturerId` (`'kestrel' | 'redline' | 'meridian' | 'caldera' | 'parallax' | 'faraday'`) pinned 1:1 to the 6 archetypes in `WEAPON_ARCHETYPES`.
    - Add `MANUFACTURER_TABLE` storing name, short code (`KST`, `RDL`, `MRD`, `CLD`, `PLX`, `FRD`), accent color, trait name, and concise tooltip.
    - Refresh weapon display prefixes in `src/game/config/weapons.ts` to match the 6 new brands cleanly.
  - **Chassis Trait Simulation (`src/game/engine.ts`, `src/game/loot.ts`):**
    - `KESTREL` (*Overdrive Spool*): sustained firing in same lane ramps up to `+24% ROF` over `2.0s`, decaying on sharp cuts.
    - `REDLINE` (*Point-Blank Flak*): up to `+30%` damage vs. targets at `y > 380`.
    - `MERIDIAN` (*Smart-Lock Execution*): up to 3 stacks (`+30%` Crit Damage) on consecutive hits against the same target (plus subtle cyan lock pip).
    - `CALDERA` (*Chain Detonator*): blast kills trigger a single-depth `40%` dmg / `46px` secondary micro-detonation + `+20%` knockback.
    - `PARALLAX` (*Kinetic Bank*): `+25%` damage per guardrail bounce (up to 3 stacks) + brighter disc trails.
    - `FARADAY` (*Elemental Conduit*): guaranteed `Shock` default, `+1` max chain jump, `+35%` status potency, `+20%` Combo burst damage.
  - **UI Stamps (`src/game/renderer.ts`, `src/main.ts`):**
    - Display manufacturer badge on weapon cards, HUD weapon pill, and subtle spool/lock indicator in-world (no HUD bloat).
- **Acceptance Criteria:**
  - [x] Every generated weapon carries its archetype's fixed manufacturer metadata and triggers its signature trait measurably in combat.
  - [x] `computeWeaponDps()` treats manufacturer traits conservatively so raw weapon upgrades remain intuitive.
  - [x] Drop beams stay compact (`<= 1s` scan time) in `430×932` portrait view.

---

### Milestone H — Glitched Gear, Reactive Buildcraft & Build/Career Dossier

#### Story `P3-4`: Glitched / Cursed Loot Tier (`Glitch Crimson`), Quirks & Auto-Scrap Safety
**Objective:** Add the high-risk, high-reward **Glitch Crimson** tier with build-warping quirks and strict Auto-Scrap immunity.

- **Scope:**
  - **Glitch Config & Types (`src/game/config/glitch.ts`, `src/game/types.ts`):**
    - Extend `Rarity` with `'glitched'` (`#ff1e56`, chromatic cyan offset shimmer).
    - Define all 8 Glitched Weapon Quirks (`sine_wave_overdrive`, `glass_overclock`, `blood_siphon_cap`, `volatile_chamber`, `ricochet_virus`, `scrap_fueled_core`, `hyper_recoil_loop`, `trooper_overfeed`) and 6 Glitched Passive Augments (`corrupted_gate_protocol`, `overload_greed`, `phantom_squad`, `chromatic_instability`, `feedback_siphon`, `cursed_vault_key`).
  - **Drop & Auto-Scrap Rules (`src/game/loot.ts`, `src/game/config/events.ts`, `src/game/engine.ts`):**
    - Ensure `isAutoScrapWeapon()` always returns `false` for `rarity === 'glitched'`.
    - Implement all 8 quirk physics/economy behaviors and all 6 Glitched Augment effects in combat and run state.
    - Keep `Glitched` standard drop rate at `0%` on Act 1 early rows; surface through Glitch Signals (`?`), Act 2–3 Elite/Vault wild-cards (`3%` → `7%`), Corrupted Overclock (`10%` on Act 2+ Epic/Legendary crate overclocks), and the Chop Shop Black-Market slot (`P3-5`).
  - **Visuals (`src/game/renderer.ts`, `src/main.ts`):**
    - Render chromatic-aberration scanline borders on Glitched cards and flickering crimson/cyan drop beams on the highway.
- **Acceptance Criteria:**
  - [x] Dropping a `glitched` weapon with `-40%` raw DPS never converts into golden Auto-Scrap.
  - [x] All 8 Glitched Weapon Quirks and 6 Glitched Augments visibly alter combat mechanics and match [phase-3-systems.md](../design/phase-3-systems.md) §3.
  - [x] Swapping off `Glass Overclock` or `Blood Siphon` cleanly restores Max Shield / stops HP drain.

#### Story `P3-5`: Reactive Augments (+12), Expanded Boss Relics (+6) & Off-Road Modding
**Objective:** Replace flat stat-stick stagnation with trigger-based synergy builds and targeted Chop Shop / Service Bay Elemental Infusion.

- **Scope:**
  - **12 Reactive Passive Augments (`src/game/config/classes.ts`, `src/game/campaign.ts`, `src/game/engine.ts`):**
    - Implement all 12 augments listed in [phase-3-systems.md](../design/phase-3-systems.md) §4.1 (*Gate-Surge Capacitor*, *Overclock Dynamo*, *Shatter-Shield Matrix*, *Veteran Rally Banner*, *Combo Overdrive*, *Crit-Chain Injector*, *Barrel Alchemist*, *Bounty Hunter Optics*, *Trooper Elemental Sync*, *Scrap Interest Engine*, *Executioner Protocol*, *Kinetic Salvage Loop*).
  - **6 New Boss Relics (`src/game/config/classes.ts`, `src/game/campaign.ts`, `src/game/engine.ts`):**
    - Implement *Prismatic Core*, *Dyson Battery* (periodic auto Solar Lane Sweep), *Glitch Crown* (negates Glitched weapon/augment HP & Shield penalties), *Swarm Command Relay* (condensation ratio `10→8`), *Elemental Catalyst*, and *High-Roller Beacon*.
  - **Off-Road Elemental Infusion & Black-Market Shop (`src/game/config/shop.ts`, `src/main.ts`):**
    - Add **Elemental Infusion** (`Cryo`/`Shock`/`Plasma`/`Corrosive` picker) to Service Bays (free option when *Elemental Infuser License* is unlocked) and Chop Shops (`75 Scrap`).
    - Add **1 Black-Market Glitch Slot** in Chop Shops when *Black-Market Pass* is unlocked (available immediately via `DEV` override).
    - Add **Draft Banish Chip** `×` action on Synth-Terminal cards when player holds banish charges.
- **Acceptance Criteria:**
  - [x] Reactive triggers fire reliably with crisp feedback (micro-banners/sparks/HUD pips) and reset cleanly per node/run where specified.
  - [x] Elemental Infusion immediately swaps the equipped weapon's element and updates DPS/badge visuals across map and combat.
  - [x] `Glitch Crown` reliably suppresses negative Shield/HP penalties from Glitched gear.

#### Story `P3-6`: Unified Build & Career Dossier (Mid-Run Inspector + Between-Runs Viewer)
**Objective:** Give players a rich, mobile-portrait screen to inspect both active mid-run builds and archived past runs, lifetime career stats, and codex discoveries.

- **Scope:**
  - **History & Codex Persistence (`src/game/history.ts`, `src/game/types.ts`):**
    - Store `CareerHistoryState` in `localStorage` (`lootlane_p3_history`, versioned with safe migration):
      - Last **20 Run Snapshots** + **auto-pinned bests** (Highest Heat Victory, Deepest Endless Run, Highest Crit Run).
      - Snapshot includes Runner ID, Heat level, Act/Depth, outcome, seed, duration, final Weapon (full object), Wingmen/Drones + levels + elements, Augment/Relic/Glitched IDs, computed stats, and Run telemetry (combos, crits, max troopers, gates flipped, vaults cracked, Synth-Cores).
      - Lifetime aggregates, per-Runner Heat/Act records, favorite Archetype/Manufacturer/Element counters, and **Field Codex** discovery sets.
    - Expose `recordRunSnapshot()` on Victory/Extraction/Defeat and live `discoverCodexEntry()` hooks during runs.
  - **Shared Dossier UI (`src/main.ts`, `src/style.css`):**
    - Build one reusable portrait overlay with **3 tabs**: `BUILD` (active run or selected history snapshot, including **Active Elemental Combo Matrix** showing `LIVE` / `PARTIAL` / `OFF` pairings!), `HISTORY` (scrollable run archive), and `CAREER` (lifetime totals, per-Runner Heat crowns, element/maker usage bars, Field Codex % grid).
    - Wire entry points on: **Title Screen** (`STATS / HISTORY`), **Neon Garage** tab, **Post-Run Summary** (`VIEW FULL BUILD`), **Neon GPS Map** (`BUILD` pill), and **Pause Menu**.
- **Acceptance Criteria:**
  - [x] Opening the Dossier mid-run accurately reflects live weapon, manufacturer, element, active Combo Matrix, augments, relics, and computed DPS/crit stats.
  - [x] Completing or losing a run archives a snapshot immediately visible between runs across page reloads.
  - [x] Tapping any entry in `HISTORY` renders that exact run's full final build snapshot cleanly inside `430×932` portrait bounds with smooth scrolling.

---

### Milestone I — 3-Act Biome Campaign & Unique Sector Bosses

#### Story `P3-7`: 3-Act Campaign Architecture (`3 × 8 Rows`), Rarity Bands & Biome Renderer
**Objective:** Refactor single-sector 10-row progression into a 3-Act (`3 × 8 Rows = 24 Stops`) biome campaign with recalibrated rarity/level scaling.

- **Scope:**
  - **Act Configs (`src/game/config/acts.ts`, `src/game/config/map.ts`, `src/game/map.ts`):**
    - Set `MAP_TOTAL_ROWS = 8` (Row 1 Clash → Rows 2–3 Early Branches → Row 4 Mid-Act Shop/Bay → Rows 5–6 Escalation → Row 7 Pre-Boss Bay/Shop → Row 8 Act Boss Interchange).
    - Define `ACT_CONFIGS` for Act 1 (*Neon Skyway*), Act 2 (*Orbital Causeway*), Act 3 (*The Solar Vault — Dyson Horizon*), and Endless cycling (Act 4+).
    - Recalibrate `DEPTH_BAND_RARITY_WEIGHTS` in `src/game/config/weapons.ts` across `act1_early`, `act1_late`, `act2`, `act3`, `endless` matching [phase-3-systems.md](../design/phase-3-systems.md) §5.3, and tighten combat node durations (`50–65s` Clash, `~40s` Vault, `~65s` Elite).
    - Map enemy levels continuously: `Act 1 = LV.1–8`, `Act 2 = LV.9–16`, `Act 3 = LV.17–24`, `Endless = LV.25+`.
  - **Biome Visuals (`src/game/renderer.ts`):**
    - Parameterize highway backdrop, horizon sun/planet/Dyson megastructure, grid lines, guardrail rails, and side props off active `ActConfig` (also tinting the Neon GPS map theme to match the current Act!).
- **Acceptance Criteria:**
  - [x] Every generated Act map passes `validateSectorMap()` across 8 rows with guaranteed Row 4 and Row 7 pits and Row 8 Act Boss.
  - [x] Switching Acts visually transforms the highway skyway and Neon GPS map theme cleanly.
  - [x] Simulating 1,000 drops across all 5 bands matches the target rarity curves in [phase-3-systems.md](../design/phase-3-systems.md) §5.3.

#### Story `P3-8`: Act 2 — *Orbital Causeway* Hazards & *Aegis Orbital Carrier* Boss
**Objective:** Bring Act 2 to life with stratospheric orbital visuals, distinct tactical hazards, and a unique multi-part Act 2 Boss.

- **Scope:**
  - **Act 2 Rendering & Atmosphere (`src/game/renderer.ts`, `src/game/config/acts.ts`):**
    - Cosmic starfield, curved chrome planetary limb, aurora teal/electric blue elevated railbridge, passing orbital ring arches.
  - **Act 2 Hazards & Enemies (`src/game/engine.ts`, `src/game/config/encounters.ts`, `src/game/types.ts`):**
    - **Orbital Strike Markers:** Telegraphed circular lane rings charging `1.5s` before striking down (rewarding lateral slides).
    - **Shield Pylon Drones:** Hovering support units that project energy shields onto nearby enemies until destroyed (high value for `Shock` & `Volt Rail-Lance`).
  - **Act 2 Boss — *Aegis Orbital Carrier* (`src/game/engine.ts`, `src/game/renderer.ts`, `src/game/audio.ts`):**
    - Custom multi-part carrier silhouette with **2 Shield Projector Pylons** (regenerate carrier barrier while alive), **Broadside Missile Pods**, and alternating dual-lane **Orbital Ion Beams**.
    - Defeating it triggers the Act 2 **Boss Relic** draft and launches **Act 3: The Solar Vault**.
- **Acceptance Criteria:**
  - [x] Orbital Strike telegraphs are crisp and fair to dodge in portrait width; Shield Pylon Drones visibly tether shields to allies.
  - [x] *Aegis Orbital Carrier* looks and fights distinctly from the Act 1 *Outrun War-Rig Mk-IV* across all phases.

#### Story `P3-9`: Act 3 — *The Solar Vault (Dyson Horizon)*, *HELIOS-ZERO* Boss & Campaign Victory Climax
**Objective:** Deliver an unforgettable finale where players drive literally into the Synthwave Sunset Sun to face **HELIOS-ZERO**, cap the campaign, and optionally push into Endless Overdrive.

- **Scope:**
  - **Act 3 Rendering (`src/game/renderer.ts`, `src/game/config/acts.ts`):**
    - Drive straight toward the iconic wireframe Synthwave Sun transformed into a massive golden, amber, and ultraviolet **Dyson-Vault megastructure** with slowly rotating geometric Dyson rings, glowing vault conduits, and chromatic plasma rails.
  - **Act 3 Enemies (`src/game/engine.ts`, `src/game/config/encounters.ts`):**
    - **Solar Prism Turrets:** Stationary lane reflectors firing sweeping heat rays.
    - **Vault Guardian Mechs:** Gilded heavy bruisers dropping bonus Scrap/Vault sparks.
  - **Final Boss — *HELIOS-ZERO: THE VAULT SOVEREIGN* (`src/game/engine.ts`, `src/game/renderer.ts`):**
    - **Phase 1 (*Prism Aegis*):** Orbiting **Mirror Shields** deflect non-piercing head-on shots until cracked or bypassed via Ricochet Discs, AoE blasts, piercing rails, or Elemental status procs.
    - **Phase 2 (*Corona Surge*):** Alternating **Solar Flare Lane Sweeps** paired with mid-fight Overclockable Supply Gates.
    - **Phase 3 (*Dyson Singularity*):** Exposed molten **Sovereign Core** pulsing golden energy rings; defeating it triggers slow-mo shatter explosion + golden Vault fountain!
  - **Campaign Victory Flow (`src/main.ts`, `src/game/campaign.ts`):**
    - Dedicated **Campaign Victory** modal offering **Extract & Bank Victory** (logs `victory` in History, unlocks Overdrive Heat, awards Victory Synth-Core bonus) OR **Enter Endless Overdrive (Act 4+)** (grants Act 3 Boss Relic and cycles Biomes with Overdrive tint + `LV.25+` scaling).
- **Acceptance Criteria:**
  - [x] Act 3 visually reads as driving into a living golden/ultraviolet Dyson-Vault sun megastructure without blinding foreground bullets/numbers.
  - [x] *HELIOS-ZERO* transitions cleanly through all 3 phases with clear visual/telegraph signifiers.
  - [x] Clearing Act 3 allows either clean Victory Extraction or seamless Endless Overdrive (Act 4+) progression.

---

### Milestone J — Deep Meta: 6 Runners, Overdrive Heat, Contracts & Phase 3 Dev Tools

#### Story `P3-10`: 3 New Starting Runners & Expanded Build-Agency Neon Garage
**Objective:** Complete the roster of 6 Starting Runners (one per weapon archetype) and add the 7 agency-focused Neon Garage upgrades.

- **Scope:**
  - **Runners (`src/game/config/meta.ts`, `src/game/meta.ts`, `src/game/campaign.ts`):**
    - Add *Demolition Specialist* (`gyro_rocket_pod` + `Breacher Mech Lv.1`), *Vector Drifter* (`ricochet_disc` + `Gate-Hacker Drone Lv.1` + `+1 Base Trooper`), and *Voltaic Architect* (`arc_coil` + `Tesla Sentinel Lv.1` + `+20% Combo Damage`).
    - Display each Runner's starter element synergy hint, best Act, and Heat badge crown (`H0–H10`) on the Runner selector.
  - **7 New Garage Upgrades (`src/game/config/meta.ts`, `src/game/meta.ts`, `src/game/campaign.ts`):**
    - Implement `elemental_infuser`, `black_market_pass`, `draft_banish_chip` (`0→2`), `draft_extra_card` (`0→1`), `starter_elem_cap` (`0→1`), `emergency_shield_cell` (`0→2`), and `core_extractor` (`0→2`) — `2,980` itemized Synth-Cores combined with Phase 2 + new Runners, scaling to `~3,900–4,300` with Phase 3 Armory/Blueprint packs.
  - **Garage UI Polish (`src/main.ts`, `src/style.css`):**
    - Reorganize Garage into clean portrait tabs: `RUNNERS`, `ARMORY`, `UPGRADES`, `CONTRACTS`, and `DOSSIER`.
- **Acceptance Criteria:**
  - [x] All 6 Starting Runners launch accurately with their weapon, manufacturer, starting unit, innate stats, and `starter_elem_cap` behavior when unlocked.
  - [x] Every new Garage upgrade persists in `localStorage` and takes effect cleanly on the next run.

#### Story `P3-11`: Overdrive Heat (`0→10`) Ascension Ladder & Milestone Contracts
**Objective:** Give endgame players deep replayable challenge tiers and curated feat-driven unlock loops.

- **Scope:**
  - **Overdrive Heat (`src/game/config/heat.ts`, `src/game/campaign.ts`, `src/game/engine.ts`, `src/game/config/shop.ts`, `src/main.ts`):**
    - Implement all 10 stacking modifiers (`H1–H10`) matching [phase-3-systems.md](../design/phase-3-systems.md) §6.3, unlocked after first Act 3 Victory.
    - Add Heat selector strip (`H0–H10`) on the Run Launch / Runner screen displaying active modifiers and exact Synth-Core multiplier (`+15%` per Heat up to `+150%`).
    - Persist per-Runner `highestHeatCleared` in `CareerHistoryState` / `GarageProfile` and display Heat crowns.
  - **18 Milestone Contracts / Feats (`src/game/config/contracts.ts`, `src/game/meta.ts`, `src/game/history.ts`, `src/main.ts`):**
    - Track progress for all 18 Contracts across Elemental Mastery, Build & Combat, Glitched & Risk, and Campaign & Heat.
    - Award Synth-Cores and unlock gated Relics/Augments/Glitch blueprints (`Dyson Battery`, `Glitch Crown`, Glitched Augment Pack, etc.), displaying a non-blocking neon toast when a contract completes!
- **Acceptance Criteria:**
  - [x] Toggling Heat `H1–H10` visibly applies enemy/shop/gate/boss/speed modifiers and scales end-of-run Synth-Core payouts accurately.
  - [x] Completing Contracts unlocks their gated pool items immediately for subsequent runs/drafts and persists across reloads.

#### Story `P3-12`: Phase 3 `DEV` Drawer Suite, Economy Verification & Mobile Portrait Polish
**Objective:** Equip rapid playtesting for every Phase 3 system and verify the complete 3-Act game cleanly at `430×932`.

- **Scope:**
  - **Extended `DEV` Drawer (`F9` / `` ` `` in `src/main.ts`, `src/game/engine.ts`):**
    - Spawn/force any **Element** (`Cryo`/`Shock`/`Plasma`/`Corrosive`), trigger any **Elemental Barrel**, force-spawn **Glitched** weapon (pick quirk) or **Glitched Augment**, toggle **Unlock All Contracts/Heat/Garage**, and set **Heat (`0–10`)**.
    - Quick-jump buttons for **Act 1 / Act 2 / Act 3**, **War-Rig**, **Aegis Orbital Carrier**, **HELIOS-ZERO (Phase 1–3)**, **Campaign Victory Modal**, and **Open Build/Career Dossier** (plus seed a sample Run History entry if testing empty state).
    - Extended **"Simulate 1000 Rolls"** tool covering all 5 Act rarity bands + Element roll distribution readout.
  - **Verification & Polish:**
    - Full `430×932` mobile-portrait browser check across Title → Dossier → Garage/Contracts/Runners/Heat → Act 1/2/3 Map & Combat → Bosses → Shop Infusion/Black-Market → Campaign Victory → Run History Snapshot.
    - Confirm `npm run build` and `npm run build:single` succeed with zero TypeScript errors, zero unused imports/vars, and zero console errors.
- **Acceptance Criteria:**
  - [x] Every Phase 3 feature (Elements, Combos, Manufacturers, Glitched Quirks, Reactive Augments, Relics, Infusion, Dossier, Acts 1–3, Bosses, Heat 0–10, Contracts) is testable in seconds via `DEV` drawer.
  - [x] Clean portrait HUD clearance, responsive touch interactions, and zero console/bundle errors across the entire loop.

---

## 3. Phase 3 Milestone Checkpoints

| Checkpoint | Included Stories | Playtest Question Answered |
| :--- | :--- | :--- |
| **Milestone G: Elements & Manufacturers** | `P3-1`, `P3-2`, `P3-3` | *Do elements, the 4 Signature Combos, and the 6 fixed maker traits make every weapon drop feel mechanically distinct and crisp to read on mobile?* |
| **Milestone H: Glitched, Reactive Builds & Dossier** | `P3-4`, `P3-5`, `P3-6` | *Do Glitched quirks, reactive triggers, Elemental Infusion, and the unified Build & Career Dossier make crafting and revisiting builds deeply satisfying?* |
| **Milestone I: 3-Act Biome Campaign** | `P3-7`, `P3-8`, `P3-9` | *Does the ~15–18 min journey from Neon Skyway → Orbital Causeway → The Solar Vault (`HELIOS-ZERO`) feel like an escalating sci-fi road trip with a real climax?* |
| **Milestone J: Deep Meta & Endgame** | `P3-10`, `P3-11`, `P3-12` | *Do 6 Runners, Overdrive Heat `0→10`, 18 Contracts, and the expanded Garage keep you coming back for "just one more run"?* |
