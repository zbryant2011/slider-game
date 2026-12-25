# Epic: Phase 2 — Neon GPS Route Map, Depth-Scaled Loot & Roguelite Meta

> **Status:** Implemented (Graduated — See [Phase 3 Epic](./phase-3-depth-and-campaign.md))
> **Design References:**
> - [Progression, Route Map & Loot Economy](../design/progression.md)
> - [Vision & Theme](../design/vision-and-theme.md)
> - [Core Gameplay Loop & Encounters](../design/core-loop.md)
> - [Loot, Weapons & RPG Systems](../design/loot-and-rpg.md)
> - [Phase 3+ Backlog (Out of Scope)](../design/phase-3-backlog.md)

---

## 1. Epic Goal

Evolve the playable Phase 1 single-zone vertical slice (`Loot Lane` — TypeScript + Canvas PWA) into a full **Slay the Spire-style roguelite highway journey**:
1. **Fresh Trooper Pack per Node + Persistent Run Loadout:** Every node starts at your upgradable `baseStartingTroopers` (preserving the thrilling `+5` / `x2` ramp) while Hero HP, Weapons, Mods/Relics, 4 Class Slots, and Run Scrap persist across the map.
2. **Depth-Scaled Rarity Curve:** Dial back early-node Epic/Legendary drop rates so Nodes 1–3 deliver satisfying Common/Uncommon/Rare progression with genuinely rare, exciting Epic/Legendary spikes, scaling upward across mid/late depth and Overdrive Sectors.
3. **Neon GPS Route Map & 7 Node Types:** Branching highway interchange board with Highway Clash, Elite Convoy, Chop Shop, Service Bay, Vault Heist, Glitch Signal (`?`), and Boss Interchange.
4. **The Neon Garage + Phase 2 Spice:** Persistent `localStorage` Synth-Core meta-progression, Starting Runners, Single-Tier Overclock Banners, and the 2 Expansion Weapons (**Ricochet Disc Launcher** & **Arc Coil**).

### Instructions for Implementation Agents
1. **Follow `AGENTS.md`:** Build within the existing TypeScript + Vite Canvas PWA (`strict` mode, `import type`, `npm run build` + `npm run build:single`, mobile-portrait `430×932` browser verification, and Vite daemon preview card).
2. **Keep Balance Centralized:** Add new config modules under `src/game/config/` (`map.ts`, `shop.ts`, `events.ts`, `meta.ts`) alongside `balance.ts`, `weapons.ts`, `classes.ts`, and `encounters.ts`.
3. **Implement Incrementally (`P2-1` → `P2-8`):** Keep the game playable and type-clean after every story.
4. **Stay Inside Phase 2 Scope:** Do **not** implement Phase 3 items (Elements, Glitched/Cursed loot tier, multi-act story/biomes, daily challenges).

---

## 2. Implementation Stories

### Story `P2-1`: Persistent Run State & Depth-Scaled Rarity Rebalance
**Objective:** Split run-level persistence from per-node combat state, and rebalance loot rarity curves across map depth.

- **Scope:**
  - **Run State Split (`src/game/types.ts`, `src/game/engine.ts`):**
    - Introduce persistent `CampaignRunState` (sector index, map depth `1..10`, Hero HP/Max HP, Max Shield, Equipped Weapon, Wingmen & Drone slots + levels, Passive Augments/Relics, Run Scrap, `baseStartingTroopers`, reroll charges, Synth-Cores earned so far).
    - Ensure starting a new combat node resets **Active Troopers = `baseStartingTroopers`** and restores **Hero Shield = Max Shield**, while keeping Hero HP, Weapon, Class Slots, Relics, and Scrap intact.
  - **Depth-Scaled Rarity Curve (`src/game/config/weapons.ts`, `src/game/loot.ts`):**
    - Replace flat `BASE_RARITY_WEIGHTS` + linear `powerLevel` ramp with a data-driven **Depth-Band Rarity Table** (`early` Depth 1–3, `mid` Depth 4–7, `late` Depth 8–10, `overdrive` Sector 2+):
      - Early: `42% Common / 40% Uncommon / 14.5% Rare / 3.0% Epic / 0.5% Legendary`
      - Mid: `22% Common / 38% Uncommon / 26.5% Rare / 11.0% Epic / 2.5% Legendary`
      - Late: `8% Common / 24% Uncommon / 36.0% Rare / 24.0% Epic / 8.0% Legendary`
      - Overdrive (Sector 2+): `4% Common / 16% Uncommon / 34.0% Rare / 32.0% Epic / 14.0% Legendary`
    - Add explicit drop source modifiers (`standard`, `vault`, `elite`, `boss`) so Vaults/Loot-Speeders boost Epic/Legendary weights without guaranteeing Node 1 Legendaries.
    - Scale `generateCuratedWeaponCard()` floor by depth (`uncommon` Depth 1–2 → `rare` Depth 3–6 → `epic` Depth 7+) and remove the hard `+0.35` flat luck inflation on early drafts.
    - Add a soft early anti-drought guard so players never see 4+ Commons in a row on Depth 1–2.
- **Acceptance Criteria:**
  - [ ] Starting Node 2+ resets Active Troopers to `baseStartingTroopers` while preserving Weapon, Class Slots, Relics, Scrap, and Hero HP.
  - [ ] Simulating 1,000 drops at Depth 1 produces ~0.5% Legendary / ~3% Epic (exciting but rare) and ~55%+ Uncommon/Rare (never an all-Common drought), while Depth 9 produces ~8% Legendary / ~24% Epic.
  - [ ] Loot Luck bonuses noticeably improve Rare/Epic/Legendary odds without breaking early balance.

---

### Story `P2-2`: Neon GPS Highway Route Map & Save/Resume
**Objective:** Build the Slay the Spire-style branching route map UI, procedural DAG generator, and between-node persistence.

- **Scope:**
  - **Procedural Highway Map Generator (`src/game/config/map.ts`, `src/game/map.ts`):**
    - Generate a seeded 9–10 row branching DAG (`2–4` nodes per row) with clean forward highway edges (no crossing spaghetti, no dead ends, every node reachable from Row 1 and able to reach the Boss Interchange on the final row).
    - Node placement rules: Row 1 is always **Highway Clash**; guaranteed **Chop Shop** and **Service Bay** appearances in Mid/Pre-Boss bands; no back-to-back identical non-combat nodes on the same branch; Final Row is a single **Boss Interchange**.
  - **Neon GPS Map Screen (`src/main.ts`, `src/style.css`, `index.html` or Canvas view):**
    - Portrait scrollable synthwave radar/GPS map displaying glowing highway lines, distinct neon icons/labels per node type, completed path highlight, current node indicator, and pulsing selectable next-row stops.
    - Compact **Persistent Loadout Bar** at the top/bottom showing Hero HP, Equipped Weapon (with rarity color), 4 Class Slot badges, `Base Squad: N`, and Run Scrap.
  - **Mid-Run Auto-Save (`localStorage`):**
    - Save the full `CampaignRunState` + generated Map DAG after every node completion so reloading the PWA offers a 1-tap **Resume Highway Run** button.
- **Acceptance Criteria:**
  - [ ] Every generated map has valid connected paths from Row 1 to the Boss Interchange with zero unreachable or dead-end nodes.
  - [ ] Player can tap any connected next-row node to launch that encounter and return to the updated map upon clearing it.
  - [ ] Refreshing the browser/PWA on the map restores the exact run state, map progress, and loadout cleanly.

---

### Story `P2-3`: Combat Node Variants & Boss Relic Progression
**Objective:** Refactor combat timelines into crisp, node-tailored encounters and wire up post-node rewards & Boss Interchanges.

- **Scope:**
  - **Data-Driven Node Encounter Profiles (`src/game/config/encounters.ts`, `src/game/engine.ts`):**
    - **Highway Clash (60–80s):** Crisp multi-beat highway run scaling enemy HP/density smoothly by map depth & sector; clears cleanly into a post-node reward summary + return to map.
    - **Elite Convoy (75–95s):** Harder armored escorts + guaranteed Mini-Boss encounter; awards higher Scrap + Elite Reward Draft (guaranteed Rare+ early / Epic+ late or Passive Relic).
    - **Vault Heist (~45s):** Low-threat, high-greed DPS sprint packed with Armored Vault Crates, Shield Barriers, and a guaranteed **Outrun Loot-Speeder**.
    - **Boss Interchange (Zone Finale):** Multi-part Outrun War-Rig boss scaled to Sector index; defeating it triggers a **Boss Relic 3-Card Choice** (run-defining perks like `+2 Base Starting Troopers`, `+1 Wingman/Drone Overdrive boost`, `+35% Max Shield & Regen`, `Boss Overcrit Engine`) and lets the player **Advance to Sector N+1 (Overdrive)** or **Extract / Bank Run**.
  - **Node Transition Flow:**
    - Combat Victory → Compact Node Clear overlay (Scrap earned, Depth progress, Optional Reward Draft) → **Back to Highway Map**.
- **Acceptance Criteria:**
  - [ ] Each of the 4 combat node types feels mechanically distinct in pacing, threat profile, and reward excitement.
  - [ ] Enemy HP, shield, and wave pressure scale cleanly across Depth 1 → 10 and Sector 2+.
  - [ ] Defeating the Boss Interchange awards a Boss Relic and cleanly generates Sector N+1 with persistent loadout intact.

---

### Story `P2-4`: Non-Combat Nodes — Chop Shop, Service Bay & Glitch Signals
**Objective:** Implement the three strategic off-road stops that give Run Scrap and route planning real weight.

- **Scope:**
  - **Chop Shop (`src/game/config/shop.ts`):**
    - Displays 4–5 purchasable neon cards priced in **Run Scrap**: 1–2 depth-scaled Weapons, 1 Wingman/Drone recruit or upgrade, 1 Passive Relic/Augment, plus fixed utility services: **Affix Reroll** (rerolls current weapon's affixes at same rarity), **+1 Base Starting Trooper** (escalating Scrap cost), and **Emergency Repair** (+30% Hero HP).
    - Optional 1-tap **Reroll Shop** button if player has Reroll Chips or spends Scrap.
  - **Service Bay (Rest Stop):**
    - Clean 3-choice pit stop modal:
      1. **Repair Rig:** Restore 40% Max Hero HP.
      2. **Weapon / Squad Tune-Up:** Either upgrade equipped weapon by `+1 Level / +12% Damage` (or bump Common→Uncommon / Uncommon→Rare once) OR level up a chosen Wingman/Drone by +1 Lv.
      3. **Expand Squad Base:** Permanently increase `baseStartingTroopers` by `+1` for the rest of the run.
  - **Glitch Signal (`?` Mystery Events — `src/game/config/events.ts`):**
    - Data-driven pool of 8–10 punchy Borderlands-meets-Outrun choice encounters (2–3 choices each) with clear risk/reward tags, e.g.:
      - *Black-Market Overclock:* Lose 25% current Hero HP → upgrade equipped weapon +1 Rarity (up to Epic/Legendary).
      - *Hijacked Corporate Drop-Pod:* Crack it open (60% Rare+ Relic / 40% ambush combat encounter) OR Salvage safely (+60 Scrap).
      - *Rogue Mercenary Contract:* Pay Scrap → recruit a random Wingman/Drone or gain `+2 Base Starting Troopers`.
      - *Synth-Bazaar Gambler:* Sacrifice current weapon for a mystery higher-tier roll, or walk away with +35 Scrap.
- **Acceptance Criteria:**
  - [ ] Chop Shop purchases deduct Run Scrap accurately, immediately update the loadout bar, and disable unaffordable/sold items cleanly.
  - [ ] Service Bay applies the selected option once and returns to the Neon GPS Map.
  - [ ] Glitch Signals resolve all choice branches cleanly—including launching a surprise ambush combat node if an event triggers one.

---

### Story `P2-5`: Single-Tier Overclock Banners
**Objective:** Add bounded push-your-luck "Overclock" depth to eligible gates and crates without adding runaway balance complexity.

- **Scope:**
  - **Overclock Mechanic (`src/game/engine.ts`, `src/game/renderer.ts`, `src/game/config/encounters.ts`):**
    - Eligible Flip-Gates (once flipped positive/green) and Weapon Crates expose a secondary neon **OVERCLOCK** charge meter (`0% → 100%`).
    - Pumping additional bullets into an already-positive gate/crate charges the Overclock meter; hitting `100%` triggers an electric magenta/gold surge (`OVERCLOCKED!`) and upgrades the reward **strictly once (+1 tier max)**:
      - Flip-Gate example: `+4 Troopers → +7 OVERCLOCKED` or `+15% Crit → +25% OVERCLOCKED`.
      - Weapon Crate example: bumps rolled rarity by `+1` tier (capped at Legendary) before opening.
    - Hard-locked at **1 upgrade level max**—additional shots after `OVERCLOCKED!` have clear visual lock feedback (and/or let bullets pass cleanly if desired) so players immediately pivot DPS elsewhere.
- **Acceptance Criteria:**
  - [ ] Shooting an eligible green Flip-Gate or Crate charges a clear secondary Overclock progress bar and triggers a punchy audio/visual `+1 tier` upgrade at 100%.
  - [ ] Overclocking is strictly capped at one upgrade level per banner/crate.
  - [ ] Overclock charge thresholds live in `src/game/config/` for easy tuning.

---

### Story `P2-6`: Phase 2 Expansion Weapons — Ricochet Disc Launcher & Arc Coil
**Objective:** Expand build variety with two iconic sci-fi/Outrun weapon archetypes featuring distinct highway physics.

- **Scope:**
  - **Ricochet Disc Launcher (`ricochet_disc`):**
    - Fires glowing Outrun neon discs at slight angles that **bounce cleanly off `ROAD_LEFT` and `ROAD_RIGHT` highway guardrails** (`2–4` bounces scaling with rarity/affixes), hitting enemies/crates across lanes.
    - **Legendary Hook (`disc_bounce_split` — *TRON PRISM*):** First guardrail bounce splits the disc into 2 diverging neon discs.
  - **Arc Coil (`arc_coil`):**
    - Fires high-velocity voltaic bolts that **chain lightning** to `2–4` nearby enemies or explosive barrels within arc radius (dealing crisp secondary damage numbers and sparking neon lightning arcs between targets).
    - **Legendary Hook (`arc_overload_burst` — *TESLA HYPERDRIVE*):** Chained kills emit a short-range voltaic shockwave that refreshes chain range.
  - **Integration:**
    - Add both archetypes to `src/game/config/weapons.ts`, `src/game/loot.ts`, projectile/beam rendering in `src/game/renderer.ts`, audio foley in `src/game/audio.ts`, and `DEV` drawer spawners.
    - Gate availability behind **Neon Garage Unlocks** (with a `DEV` override toggle so testers can spawn them immediately).
- **Acceptance Criteria:**
  - [ ] Ricochet Discs visibly bank off highway guardrails with crisp sparks and hit targets after bouncing.
  - [ ] Arc Coil visibly chains neon lightning arcs between nearby enemies and triggers explosive barrels.
  - [ ] Both weapons support all relevant affixes, Crit/Overcrit numbers, and their unique Legendary hooks without performance drops.

---

### Story `P2-7`: The Neon Garage — Meta-Progression & Starting Runners
**Objective:** Close the roguelite loop with persistent between-run unlocks and distinct starting loadouts.

- **Scope:**
  - **Meta Currency & Persistence (`src/game/config/meta.ts`, `src/game/meta.ts`):**
    - Calculate and award **Synth-Cores** on Run Over / Sector Clear / Extraction (breakdown shown on the End-of-Run summary: Nodes Cleared + Elites + Bosses + Scrap Bonus).
    - Persist Garage profile in `localStorage` (`synthCores`, unlocked weapons, unlocked runners, utility upgrade levels, lifetime best sector/crit stats).
  - **Neon Garage UI (Accessible from Title Screen & Post-Run Screen):**
    - **Tab 1 — Armory Unlocks:** Unlock *Ricochet Disc Launcher*, *Arc Coil*, and bonus Passive Relics into future run drop pools.
    - **Tab 2 — Starting Runners:** Select between 3 distinct starters before launching a run:
      1. **Street Runner (Unlocked):** Pulse Repeater (Common), balanced `100 HP / 60 Shield`.
      2. **Highway Breacher (Unlock):** Prism Scattergun (Common) + starts with **Vanguard Bruiser Lv.1**, `110 HP / 45 Shield`.
      3. **Overdrive Sniper (Unlock):** Volt Rail-Lance (Common) + starts with **Lock-On Sniper Drone Lv.1**, `90 HP / 60 Shield`, `+5% base Crit`.
    - **Tab 3 — Garage Upgrades (Modest Caps):**
      - Draft/Shop Reroll Chip (`0 → 2` per run)
      - Chop Shop Extra Slot (`0 → 1`)
      - Starting Scrap Stash (`+0 → +60` in 2 ranks)
      - Signal Scrambler Loot Luck (`+0% → +12%` in 3 ranks)
      - Squad Barracks (`+1` starting `baseStartingTroopers`, 1–2 ranks)
- **Acceptance Criteria:**
  - [ ] Completing or failing a run awards Synth-Cores and persists them across reloads.
  - [ ] Unlocking a weapon or runner in the Neon Garage immediately makes it available for the next run.
  - [ ] All 3 Starting Runners launch with their distinct starter gun, class unit, and stat profile.

---

### Story `P2-8`: Phase 2 Dev Drawer, Economy Verification & Mobile UX Polish
**Objective:** Equip rapid playtesting for all Phase 2 systems and polish mobile-portrait usability across the full loop.

- **Scope:**
  - **Extended `DEV` Drawer (`F9` / `` ` ``):**
    - Quick-jump buttons to open **Neon GPS Map**, **Chop Shop**, **Service Bay**, **Glitch Signal**, **Vault Heist**, **Elite Convoy**, or **Boss Interchange**.
    - Depth slider (`1..10`) + Sector selector + live **"Simulate 1000 Rolls"** rarity readout to verify drop rates visually.
    - Buttons to grant `+500 Scrap`, `+500 Synth-Cores`, `+1 Base Trooper`, unlock all Garage items, or reset saved run/meta state.
  - **Verification & Polish:**
    - Check `430×932` portrait responsiveness across Title → Garage → Runner Select → Neon GPS Map → Combat → Shop/Service/Event → Boss → Run Summary.
    - Confirm `npm run build` and `npm run build:single` pass with zero TypeScript warnings/errors.
- **Acceptance Criteria:**
  - [ ] Every Phase 2 node type, expansion weapon, Overclock Banner, and Garage unlock can be tested in seconds via the `DEV` drawer.
  - [ ] Zero console errors and clean touch/scroll ergonomics across all portrait screens (`430×932`).

---

## 3. Suggested Phase 2 Checkpoints

| Checkpoint | Included Stories | Playtest Question Answered |
| :--- | :--- | :--- |
| **Milestone D: Map & Loot Economy** | `P2-1`, `P2-2`, `P2-3` | *Does running node-to-node with a fresh Trooper Pack, persistent loadout, and tightened early rarity curve feel exciting and well-paced?* |
| **Milestone E: Off-Road Choices & Combat Spice** | `P2-4`, `P2-5`, `P2-6` | *Do Chop Shops, Service Bays, Glitch Signals, Overclock Banners, and the 2 new weapons create awesome build pivots?* |
| **Milestone F: Complete Roguelite Loop** | `P2-7`, `P2-8` | *Does earning Synth-Cores, unlocking Runners/Weapons in the Neon Garage, and chasing Sector 2+ hook you into "one more run"?* |
