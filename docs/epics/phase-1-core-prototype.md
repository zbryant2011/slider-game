# Epic: Phase 1 — Core Slider Looter-Shooter Vertical Slice

> **Status:** Ready for Implementation Agents
> **Design References:**
> - [Vision & Theme](../design/vision-and-theme.md)
> - [Core Gameplay Loop & Encounters](../design/core-loop.md)
> - [Loot, Weapons & RPG Systems](../design/loot-and-rpg.md)
> - [Phase 2 Planning (Deferred)](../design/phase-2-planning.md)

---

## 1. Epic Goal

Deliver a **fun, juicy, playable single-zone vertical slice** of the **Borderlands-sci-fi × Synthwave Outrun** slider looter-shooter—playable in portrait mode with one-thumb controls—so we can hands-on playtest **Trooper Pack growth**, **bullet allocation tension**, **looter-shooter dopamine**, and **4 Specialized Class Slots** before committing to Phase 2's Slay the Spire-style route map and meta-progression.

### Instructions for Implementation Agents
1. **Respect Existing Tech Choices:** Inspect the current repository first and build within the engine, language, and sprite/rendering pipeline chosen in the initial engineering loop.
2. **Work Incrementally by Story:** Implement stories in order (`P1-1` → `P1-7`). Each story should leave the game runnable and verifiable.
3. **Keep Balance Data-Driven:** Put weapon stats, rarity odds, enemy HP/speed, gate values, and squad caps into centralized config files (JSON/tables/scriptable data) so playtest tuning requires zero code rewrites.
4. **Stay Inside Phase 1 Scope:** Do not build deferred Phase 2+ features (listed below). Leave clean extension hooks where noted.

### Explicitly Out of Scope (Deferred to Phase 2+)
- Slay the Spire-style Highway Route Map / multi-node progression
- Between-run roguelite meta-progression (Synth-Cores, Garage unlocks)
- Overclock Banners (+1 tier overcharge)
- Elemental damage types (Cryo, Shock, Plasma, Corrosive)
- Glitched / Cursed loot tier
- Expansion weapons (Ricochet Disc Launcher, Arc Coil)

---

## 2. Implementation Stories

### Story `P1-1`: Synthwave Highway Shell & One-Thumb Core Feel
**Objective:** Establish the portrait viewport, responsive horizontal drag-to-slide controls, auto-fire loop, and readable Synthwave Outrun highway presentation.

- **Scope:**
  - Portrait-oriented highway lane with scrolling perspective/grid motion, deep dark-indigo/violet backdrop, and neon highway guardrails so foreground projectiles, gates, and loot beams pop with high contrast.
  - Smooth 1:1 horizontal pointer/touch drag movement (plus keyboard/mouse fallback for desktop testing) with subtle Hero banking/tilt animation.
  - Automatic upward weapon firing whenever gameplay is active.
  - Basic HUD frame: Hero HP/Shield bar, Trooper Pack count, Run Scrap counter, and elapsed zone progress bar.
- **Acceptance Criteria:**
  - [ ] Player can smoothly slide across the full highway width using touch/mouse drag with zero noticeable input lag.
  - [ ] Projectiles fire automatically with clean pooling/cleanup (no frame drops under rapid fire).
  - [ ] Visual hierarchy keeps background low-contrast and gameplay entities (bullets, enemies, gates, crates) instantly legible.

---

### Story `P1-2`: Bullet Allocation Core — Flip-Gates, Crates & Lane Hazards
**Objective:** Implement the core "DPS triage" interactables that compete for the player's bullets.

- **Scope:**
  - **Flip-Gates:** Start negative/red (e.g., `-5 Troopers`, `-15% Fire Rate`) or neutral, display a clear live numeric counter, and tick upward into green positive buffs (`+5 Troopers`, `+20% Crit`, `x2 Troopers`) as bullets hit them. Passing through applies the gate's current value.
  - **Armored Loot Crates & Vault Crates:** Rolling high-HP containers with visible HP bars and rarity color coding. Destroying them spawns loot/drafts; letting them pass the bottom line forfeits the reward.
  - **Lane Hazards & Forks:**
    - **Explosive Barrels:** Detonate in an AoE radius when shot (damaging nearby enemies/barrels); damage player squad if collided with.
    - **Shield Barriers:** Block non-piercing projectiles to screen crates/gates behind them.
    - **Split-Lane Forks:** Paired left/right lane choices where passing through one locks out the other.
- **Acceptance Criteria:**
  - [ ] Shooting a red Flip-Gate visibly increments its counter and shifts its color/glow cleanly to green once positive.
  - [ ] Colliding with a Flip-Gate applies its exact displayed modifier and despawns the paired gate if part of a fork.
  - [ ] Explosive barrels chain-detonate adjacent barrels and deal clear AoE damage to nearby enemies.
  - [ ] Shield barriers block standard shots while allowing piercing shots (hook for `P1-4` Volt Rail-Lance) through.

---

### Story `P1-3`: Hybrid Squad Core — Hero + Scalable Trooper Pack & Attrition
**Objective:** Deliver the classic lizard-brain squad multiplication loop paired with the two-layer survival system.

- **Scope:**
  - **Scalable Trooper Pack:** `+N`, `-N`, and `x2` gate effects dynamically add/remove neon-armored Troopers arranged around/behind the Hero, each firing scaled-down shots alongside the Hero.
  - **Playtest Tuning Hooks (Config-Driven):**
    - Formation spread/compactness, Trooper fire rate & damage multiplier, soft cap / visual condensation threshold (e.g., condensing 10 standard Troopers into a visibly brighter Veteran Trooper to keep mobile FPS and readability crisp).
  - **Two-Layer Attrition & Loss Condition:**
    - Colliding enemies, hazards, or unflipped negative gates shave off **Troopers** first (immediately reducing squad DPS).
    - When Troopers reach `0` (or direct Hero-targeting attacks land), damage reduces **Hero Shield → Hero HP**.
    - Reaching `0 Hero HP` triggers a clean **Run Over** state with quick restart.
- **Acceptance Criteria:**
  - [ ] Growing from 1 Hero to 20+ Troopers feels snappy, readable, and keeps stable FPS.
  - [ ] Taking hits visibly removes Troopers first before draining Hero Shield/HP.
  - [ ] All formation/cap/condensation parameters live in config for rapid playtest iteration.

---

### Story `P1-4`: Looter-Shooter Weapons, Rarity Tiers & Juicy Damage Numbers
**Objective:** Layer Borderlands-style weapon feel, rarity excitement, affixes, and escalating floating combat text onto the core loop.

- **Scope:**
  - **Rarity Tiers & Color Beams:** Common (White, 0 affixes), Uncommon (Green, 1), Rare (Blue, 2), Epic (Purple, 3), Legendary (Solar Orange, 3 + unique behavior hook).
  - **Initial 4 Sci-Fi Weapon Archetypes:**
    1. **Pulse Repeater:** Fast twin-stream bolts (great for Flip-Gates).
    2. **Prism Scattergun:** Wide multi-pellet neon cone (shreds swarms/wide lanes).
    3. **Volt Rail-Lance:** High-impact piercing beam that punches through enemies and Shield Barriers; high crit scaling.
    4. **Gyro-Rocket Pod:** Slower fire rate, chunky AoE blast radius on impact.
  - **Readable Affix Pool:** `+Damage %`, `+Fire Rate %`, `+Crit Chance %`, `+Crit Damage %`, `+Multishot`, `+Pierce`, `+Blast Radius`, `+Gate Flip Speed`, `+Vault Breaker`, `+Squad Fire Rate`, `+Loot Luck`, `+Scrap Gain`.
  - **Instant Lane Drops:** Cracked crates drop a glowing rarity beam with weapon icon + 1–2 concise tag badges. Sliding through equips it; letting it pass auto-salvages it into **Run Scrap**.
  - **Floating Damage Numbers:**
    - White (normal hit) → Larger popping **Electric Yellow (`CRIT!`)** → Screen-shaking **Solar Orange/Magenta (`OVERCRIT!`)** when crit chance exceeds 100%.
    - Config-driven aggregation/throttling for Trooper Pack hits so Hero crits stay punchy and readable.
- **Acceptance Criteria:**
  - [ ] All 4 weapon archetypes exhibit distinct projectile physics, audio/visual feedback, and tactical strengths on the highway.
  - [ ] Weapon drops roll rarity + affixes from config tables and visibly project color-coded loot beams.
  - [ ] Sliding over a dropped weapon swaps immediately; ignoring it converts it into Run Scrap with feedback.
  - [ ] Normal, Crit, and Overcrit (>100% crit) numbers are visually distinct and feel punchy without tanking FPS.

---

### Story `P1-5`: 4 Specialized Class Slots & Synth-Terminal 3-Card Draft
**Objective:** Add RPG build identity on top of raw Trooper count via 2 flanking Wingmen, 2 hovering Orbital Drones, and milestone roguelite drafts.

- **Scope:**
  - **Fixed Class Slot Formation (4 Slots):**
    - **2 Wingman Slots** (flank left/right of Hero, fire down parallel lanes):
      - *Vanguard Bruiser:* Short-range scatter + knockback pulse.
      - *Breacher Mech:* Armor-cracking micro-missiles prioritizing Vault Crates & heavies.
      - *Heavy Gunner:* Sustained high-ROF suppression stream (Flip-Gate shredder).
    - **2 Orbital Drone Slots** (hover above Hero with smart auto-targeting):
      - *Gate-Hacker Drone:* Auto-zaps nearby Flip-Gates/banners while Hero fights enemies.
      - *Lock-On Sniper Drone:* Auto-targets highest-HP priority threat (Vault Crates / Elites / Boss weakpoints).
      - *Tesla Sentinel:* Close-range defensive zaps against enemies entering the danger zone.
      - *Magnet / Scrap Bot:* Pulls drops/scrap across the highway and boosts Loot Luck.
  - **Duplicate Upgrades:** Drafting a duplicate Wingman or Drone levels it up (`Lv.1 → Lv.2 → Lv.3 OVERDRIVE`) with boosted stats and a brighter neon visual tier.
  - **Synth-Terminal 3-Card Draft:** Triggered on cracking a **Vault Crate** or defeating a **Mini-Boss**. Briefly pauses highway scrolling and presents 3 clear, tap-to-pick cards (Wingman/Drone recruit or upgrade, Rare/Legendary passive augment, or curated high-tier weapon).
- **Acceptance Criteria:**
  - [ ] Player can fill up to 2 Wingmen + 2 Drones and level duplicates up to `Lv.3 OVERDRIVE`.
  - [ ] Each Wingman and Drone visibly behaves according to its distinct role (knockback, gate-hacking, priority sniping, close defense, magnet pull).
  - [ ] Synth-Terminal pauses combat cleanly, accepts a single tap selection, and resumes smoothly without unfair instant collisions (brief 0.5s grace/resume feel).

---

### Story `P1-6`: Enemy Roster, Single-Zone Pacing & Multi-Part Sector Boss
**Objective:** Assemble a complete, replayable ~3–4 minute single-zone run culminating in a memorable boss fight.

- **Scope:**
  - **Enemy Archetypes (Distinct Silhouettes):**
    - *Swarm Runners:* Fast, low-HP packs.
    - *Barrier Bruisers:* Slow frontline shield mechs screening crates behind them.
    - *Bomb-Bots:* Rolling explosive hazards.
    - *Lane Snipers / Laser Turrets:* Pause mid-highway, display a bright neon lane telegraph, then fire a beam forcing player movement.
    - *Outrun Loot-Speeder (Rare Event):* Sleek neon sports car drifting horizontally across the highway; destroying it before exit bursts a Loot Fountain.
  - **Scripted/Data-Driven Zone Timeline (~3–4 min):**
    - Opening Beat (early Flip-Gate + Weapon Crate) → Triage & Greed (forks, Barrier Bruisers, Vault Crate + Mini-Boss Draft) → Escalation (high-risk negative Flip-Gates, Snipers, Loot-Speeder chance) → Boss Interchange.
  - **Multi-Part Sector Boss (Outrun War-Rig / Hover-Carrier):**
    - Spans upper highway with **destructible turret/armor pods**, **telegraphed sweeping lane laser attacks**, exposed **Crit Cores**, and occasional mid-fight supply Flip-Gates.
    - Defeating the boss triggers a **Zone Cleared** victory screen.
- **Acceptance Criteria:**
  - [ ] Full single-zone run plays start-to-finish with clear pacing escalation and zero dead-air gaps.
  - [ ] Lane Snipers and Boss attacks display unmistakable visual telegraphs before dealing damage.
  - [ ] Outrun Loot-Speeder can spawn, drift across lanes, and burst into loot if killed in time.
  - [ ] Sector Boss subsystems break independently, exposing Crit Cores and awarding victory on defeat.

---

### Story `P1-7`: Playtest Tuning Panel & Run Summary Telemetry
**Objective:** Make it fast to playtest, tune the Trooper Pack feel, and gather actionable data for Phase 2.

- **Scope:**
  - **End-of-Run Summary Screen (Victory & Defeat):** Displays Max Trooper Pack size, Total Damage, Highest Single Crit, Equipped Weapon + Rarity, Active Wingmen/Drones, Run Scrap, and a 1-tap **Run Again** button.
  - **Lightweight Dev/Playtest Controls (Toggleable Debug Overlay):** Ability to spawn specific weapon archetypes, trigger a Vault Draft, jump to Boss, or tweak Trooper Pack cap/condensation live during test sessions.
- **Acceptance Criteria:**
  - [ ] End-of-run screen cleanly summarizes the build and restarts a fresh run in one tap.
  - [ ] Playtester can tweak squad/loot/spawn knobs in config (or debug overlay) without rebuilding core logic.

---

## 3. Suggested Execution Order & Checkpoints

| Checkpoint | Included Stories | Playtest Question Answered |
| :--- | :--- | :--- |
| **Milestone A: Core Toy** | `P1-1`, `P1-2`, `P1-3` | *Does sliding, flipping gates, and growing a Trooper Pack feel immediately addictive?* |
| **Milestone B: Looter RPG Juice** | `P1-4`, `P1-5` | *Do gun swaps, rarity beams, crits, and the 4 Class Slots create exciting builds?* |
| **Milestone C: Complete Vertical Slice** | `P1-6`, `P1-7` | *Does a full 3–4 minute zone + Boss feel awesome, and what Trooper Pack limits should guide Phase 2's Route Map?* |
