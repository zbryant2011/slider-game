# Phase 3 Systems — Elements, Manufacturers, Glitched Loot, 3-Act Campaign & Deep Meta

> **Status:** Locked for Phase 3 Implementation
> **Implementation Epic:** [Phase 3 — Elemental Buildcraft, Glitched Loot, 3-Act Campaign & Deep Meta](../epics/phase-3-depth-and-campaign.md)
> **Deferred Ideas:** [Phase 4+ Backlog](./phase-4-backlog.md)

---

## 0. Phase 3 Vision & Pillar Summary

Phase 2 delivered the playable roguelite highway loop (Neon GPS map, depth-scaled loot, fresh pack per node, Overclock Banners, Chop Shops, Service Bays, Glitch Signals, and the Neon Garage). Phase 3 expands that strong base into a deep, replayable looter-shooter roguelite without compromising **one-thumb mobile portrait readability** (`430×932`):

1. **Elemental Damage System & 4 Signature Combos:** `Cryo`, `Shock`, `Plasma`, and `Corrosive` statuses with multi-source painting across Hero guns, Class Slots, and Elemental Barrels—plus 4 memorable cross-element combos.
2. **Fixed Weapon Manufacturers (6 Archetype Chassis Traits):** Each of the 6 weapon archetypes embodies one signature manufacturer identity with a real mechanical chassis passive.
3. **Glitched / Cursed Loot Tier (`Glitch Crimson`):** Build-warping high-upside / trade-off weapons and augments, strictly exempt from `>20%` DPS Auto-Scrap.
4. **Reactive Buildcraft, Off-Road Modding & Unified Build/Career Dossier:** 12 trigger-based Passive Augments (22 total), 6 new Boss Relics (12 total), Elemental Infusion at Service Bays/Chop Shops, a live mid-run Inspector, and a **Between-Runs Build & Career Dossier** (Run History archive + Lifetime Career Stats + Field Codex).
5. **3-Act Biome Campaign (`3 × 8 Rows = 24 Stops`):** Escalating sci-fi road trip through **Act 1: Neon Skyway** → **Act 2: Orbital Causeway** → **Act 3: The Solar Vault (Dyson Horizon)**, each with distinct visuals, hazards, and multi-part Boss Interchange, culminating in a true Campaign Victory + **Endless Overdrive (Act 4+)**.
6. **Expanded Neon Garage Meta (Build Agency + Modest Power Ceiling):** 6 Starting Runners (covering every weapon archetype), **Overdrive Heat (`0→10`)** Ascension ladder, **Milestone Contracts / Feats**, and Build-Agency Garage upgrades targeting ~3,800–4,500 total Synth-Cores without grind-gating Heat.

---

## 1. Elemental Damage System & 4 Signature Combos

### 1.1 The 4 Core Elements

Every elemental hit applies a visible status pip and builds elemental effect immediately on enemies (and armored crates/bosses where applicable). Damage-over-time and vulnerability effects use throttled floating numbers so mobile readability stays razor sharp.

| Element | Color / Icon | Core Status Effect | Stack / Cap | Duration | Tactical Role |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Cryo** | Ice Blue `#38e8ff` · `❄` | Slows enemy move & attack speed by **35%** (20% vs. Bosses/Mini-Bosses). At max chill / **Frozen**, targets become **Brittle**: next Hero Crit triggers an **Ice Shatter** AoE burst (`45%` hit dmg, `52px` radius). | 1 chill tier (refreshable); Brittle triggers every `1.8s` max | `3.2s` | Buys greedy DPS time for Flip-Gates & Vault Crates; punishes swarms |
| **Shock** | Electric Cyan `#00f0ff` · `⚡` | Deals **1.55× damage vs. Shields** (Barrier Bruisers, Shield Barriers, Pylons, Boss shields). Applies **Overloaded**: takes **+15% Crit Chance** and chains a `28%` dmg bolt to up to 2 nearby foes (`110px` radius). | 1 Overloaded state; chain ICD `0.35s` per source | `3.0s` | Shield-shredder & crowd arc enabler |
| **Plasma** | Magenta-Orange `#ff5e3a` · `🔥` | Applies stacking **Burn DoT** (`22%` of applying hit per second per stack, scaling smoothly with weapon DPS). Dying while Burning triggers a small **Ember Pop** (`30%` splash, `44px` radius). | Up to **5 stacks** | `3.6s` | Sustained melting of high-HP Elites, Bosses & dug-in Bruisers |
| **Corrosive** | Neon Green `#7dff2b` · `☣` | Applies stacking **Armor Shred**: **+10% damage taken from ALL sources** (Hero + Trooper Pack + Wingmen + Drones) per stack, plus **1.3× damage vs. Armored Vault Crates & armor pods**. | Up to **3 stacks** (`+30%` full-squad vuln) | `4.5s` | Full-squad DPS amplifier & Crate/Armor breaker |

### 1.2 The 4 Signature Cross-Element Combos

Rather than forcing players to memorize 6+ obscure pairwise reactions, Phase 3 ships **4 crisp, iconic Signature Combos**. Unpaired element combinations (e.g., `Cryo + Corrosive` or `Shock + Plasma`) **coexist cleanly without cancelling each other**, so you never lose value from stacking mixed squad elements.

| Combo Name | Pair | Pop Color / VFX | Mechanical Effect |
| :--- | :--- | :--- | :--- |
| **SUPERCONDUCT** | `Cryo + Shock` | Electric Ice `#7df9ff` · jagged frost-lightning ring | Instant shockwave burst (`1.2×` trigger DPS ref, `96px` radius), **shreds 40% remaining enemy shield**, and increases Crit Damage taken by **+25%** for `2.5s`. |
| **MELTDOWN** | `Plasma + Corrosive` | Molten Acid `#d9ff00` · boiling plasma splash | Consumes Burn + Shred stacks to erupt in a **toxic-thermite blast** (`1.5×` DoT + shred value, `104px` radius) and leaves a brief **acid pool** (`2.2s`) applying `Corrosive` + `Plasma` to lane-locked mobs passing through. |
| **THERMAL SHATTER** | `Cryo + Plasma` | Vapor Flare `#ffb86c` · crisp steam-ring snap | Massive **single-target thermal shock** burst (`1.8×` Cryo+Plasma ref damage, guaranteed **Crit** tier visual) + crisp **knockback stagger** (`38px`) pushing advancing hordes off the Defense Line. |
| **ACID ARC** | `Shock + Corrosive` | Volt-Lime `#4ade80` · branching emerald lightning | Fires a **4-target chain-lightning storm** (`165px` jump range) that spreads **2 stacks of Corrosive** to every hit enemy and detonates adjacent Volatile/Elemental Barrels. |

**Combo Guardrails:**
- **Per-Target Combo ICD:** `0.9s` cooldown per enemy before the same target can trigger another combo (preventing infinite framerate spikes on high-ROF guns).
- **Non-Cancelling Coexistence:** `Cryo + Corrosive` and `Shock + Plasma` simply stay active simultaneously until a paired trigger arrives.
- **Boss Tuning:** Combos deal full effect on Boss subsystems and `65%` burst scaling against the Boss main Hull, with clear bold floating tags (`SUPERCONDUCT!`, `MELTDOWN!`, etc.).

### 1.3 Multi-Source Elemental Painting (One-Thumb Single-Gun Friendly)

Because mobile play equips **one primary Hero weapon** at a time, players should never need manual weapon-swapping to trigger combos. Elements flow naturally from **4 synergistic sources**:

1. **Primary Weapon Elemental Roll Odds (by Rarity):**
   - `Common`: **0%** (Kinetic baseline—keeps Node 1 crystal clear; Arc Coil is the lone innate `Shock` exception).
   - `Uncommon`: **40%** chance to roll an element.
   - `Rare`: **65%** chance to roll an element.
   - `Epic`: **85%** chance to roll an element.
   - `Legendary` & `Glitched`: **100%** elemental roll.
   - **Arc Coil Exception:** Always rolls `Shock` by default (can still be re-infused to dual-feel or alternate element at a Service Bay / Chop Shop).
   - **Elemental Weapons Note:** Non-elemental weapons deal `+8%` raw Kinetic base damage to keep early kinetic upgrades competitive until elemental synergy online.
2. **Innate Specialized Class Slot Elements:**
   - **Wingmen:**
     - `Vanguard Bruiser` → **Cryo** (scatter blasts chill encroaching hordes).
     - `Breacher Mech` → **Corrosive** (micro-missiles shred Crate & Boss armor).
     - `Heavy Gunner` → **Plasma** (rapid stream stacks Burn on high-HP targets & gates).
   - **Orbital Drones:**
     - `Tesla Sentinel` → **Shock** (perimeter zaps overload threats & pair naturally with Vanguard Cryo!).
     - `Lock-On Sniper Drone` → **Inherits Hero's current element** (adds **Shock** pairing at `Lv.2+` if Hero is Kinetic or non-Shock, avoiding self-redundancy).
     - `Gate-Hacker Drone` → **Shock** chip on nearby threats when no gate is in range.
     - `Magnet / Scrap Bot` → **Corrosive** ping at `Lv.2+` on enemies entering pull range.
   - *Result:* Recruiting a `Vanguard Bruiser` while holding a `Shock` gun immediately unlocks **Superconduct** automatically on the highway!
3. **Elemental Barrels (~45% of Spawned Barrels):**
   - Replace a slice of generic Explosive Barrels with color-coded **Cryo**, **Shock**, **Plasma**, and **Corrosive** barrels.
   - Shooting an elemental barrel blasts a `115px` radius with that element (applying full stacks and immediately popping combos against primed hordes).
4. **Elemental Infusion & Reactive Augments:**
   - Service Bays and Chop Shops let players **Infuse or Swap** their equipped weapon's element directly to finish a combo engine (see §4.3).

### 1.4 Mobile VFX Readability Guardrails

- **Max 2 Status Pips per Enemy:** Drawn crisply along the top rim of the enemy health bar (tiny high-contrast colored glyph/orb); extra stacks thicken the pip ring or glow intensity instead of adding icon clutter.
- **Subtle Sprite Tint, Never Wash-Out:** Keep status overlays translucent (`18–28%` rim/tint) so enemy silhouette tiers (`Standard → Armored → Overcharged → Apex`) remain unmistakable.
- **Throttled DoT Numbers:** Combine `Plasma` Burn ticks per target every `0.45s` into a single compact orange-magenta number; reserve large popping text + ring VFX for **Combos**, **Ice Shatter**, and **Overcrits**.
- **Color-Blind Friendly Distinct Glyphs:** Each element always pairs color with a unique shape (`❄` diamond/flake, `⚡` bolt, `🔥` flame, `☣` bio-triad).

---

## 2. Fixed Weapon Manufacturers (6 Archetype Chassis Traits)

Every weapon archetype carries **1 fixed sci-fi manufacturer chassis** (replacing generic hyphenated prefixes with crisp, memorable industrial hardware brands when Milestone G ships). Each manufacturer grants a **signature mechanical passive** that changes how you position, aim, and allocate bullets—making sidegrades genuinely exciting.

| Archetype | Manufacturer | Badge / Accent | Signature Chassis Trait | Mechanical Effect |
| :--- | :--- | :--- | :--- | :--- |
| **Pulse Repeater** | **KESTREL** | `#22d3ee` · `KST` | **Overdrive Spool** | Sustained firing in the same lane ramps fire rate up to **+24% ROF** over `2.0s` (decaying gently on sharp lane cuts). Rewards committing to Flip-Gates & bosses. |
| **Prism Scattergun** | **REDLINE** | `#f472b6` · `RDL` | **Point-Blank Flak** | Pellets deal up to **+30% bonus damage** to targets in the closer half of the highway (`y > 380`). Rewards aggressive close-range horde clearing & dug-in mob sweeps. |
| **Volt Rail-Lance** | **MERIDIAN** | `#38bdf8` · `MRD` | **Smart-Lock Execution** | Consecutive hits on the same target (or piercing through frontliners) build **+10% Lock bonus** per stack (max `3` = **+30% Crit Damage** + faint cyan reticle lock). Excels vs. Boss Cores & Vault Crates. |
| **Gyro-Rocket Pod** | **CALDERA** | `#fb923c` · `CLD` | **Chain Detonator** | Kills caused by Gyro blasts trigger a **secondary micro-detonation** (`40%` blast damage, `46px` radius; max 1 chain depth to protect FPS). Also deals `+20%` knockback pulse. |
| **Ricochet Disc Launcher** | **PARALLAX** | `#00f0ff` · `PLX` | **Kinetic Bank** | Every guardrail bounce amps that disc's damage by **+25%** (compounding per bounce up to `3` stacks) and extends disc glow trail. Rewards angled cross-lane bank shots. |
| **Arc Coil** | **FARADAY** | `#a855f7` · `FRD` | **Elemental Conduit** | Guarantees innate **Shock** (even at Common), **+1 max chain jump**, and **+35% Elemental status potency** & **+20% Combo burst damage**. Built to anchor elemental combo rigs. |

**UI Surfacing:**
- Manufacturer badge renders as a compact pill (`KESTREL · KST`) on the **HUD Weapon Bar**, **Synth-Terminal Cards**, **Chop Shop Offers**, and the **Build & Career Dossier**.
- Instant lane drop beams display: `[RARITY] [SHORT NAME] · [ELEM ICON] · [TAG]`, staying readable in under half a second on mobile portrait.
- Manufacturer trait math stays centralized in `src/game/config/weapons.ts` and feeds `computeWeaponDps()` conservatively (avoiding fake DPS inflation over raw upgrades).

---

## 3. Glitched / Cursed Loot Tier (`Glitch Crimson`)

### 3.1 Tier Identity & Safety Rules

- **Rarity ID:** `glitched` (sits alongside `legendary` as a special **build-warping sidegrade/capstone tier**, NOT strictly higher flat stats).
- **Color Palette:** **Glitch Crimson** `#ff1e56` with subtle cyan `#00f0ff` chromatic-aberration offset border, scanline shimmer on cards, and unstable glitch sparks on lane drop beams.
- **Affix Slots:** `2` regular high-roll affixes + **1 Mandatory Glitched Quirk** (massive upside + meaningful risk/trade-off) + **100% Elemental roll**.
- **Strict Auto-Scrap Immunity:** `isAutoScrapWeapon()` **always returns `false`** for `glitched` drops. Because cursed quirks radically alter combat physics and DPS formulas, a player must **never** lose a Glitched drop silently to the `>20%` DPS downgrade auto-scrap rule.

### 3.2 Glitched Weapon Quirks (8 Pool Entries)

| Quirk ID | Name | Massive Upside | Wild Trade-Off / Curse |
| :--- | :--- | :--- | :--- |
| `sine_wave_overdrive` | **Sine-Wave Overdrive** | **+2 Multishot** & **+25% Fire Rate** | Shots weave sideways in a rhythmic sine wave (wide lane splash, harder pinpoint crate focus). |
| `glass_overclock` | **Glass Overclock** | **+65% Damage** & **+20% Crit Chance** | **-25% Max Shield** while equipped (auto-clamps active shield cleanly on swap). |
| `blood_siphon_cap` | **Blood Siphon Capacitor** | **+45% Crit Damage** & kills have **4% chance** to restore `+2 HP` | Every `8s` of continuous firing drains **2 Hero HP** (stops safely at `1 HP`). |
| `volatile_chamber` | **Volatile Chamber** | **+50% Blast Radius** & all hits deal splash (`35%`) | Shots can **detonate barrels closer to you**; recoil jitters shot spread ±`8°`. |
| `ricochet_virus` | **Ricochet Virus** | **+2 Guardrail Bounces** & **+20% bounce dmg** on ANY archetype | Projectiles lose **10% raw single-hit damage** until their first bounce or pierce. |
| `scrap_fueled_core` | **Scrap-Fueled Core** | **+1% Damage per 10 Run Scrap** held (capped at **+60%**) | Halves passive salvage value of lane auto-scraps (`-50% Scrap` from auto-scrap only). |
| `hyper_recoil_loop` | **Hyper-Recoil Loop** | **+55% Fire Rate** & **+20% Gate Flip** | Every `4th` volley fires a slight lateral kick, nudging Hero X slightly toward center (`±14px` soft drift, canceled easily by thumb drag). |
| `trooper_overfeed` | **Trooper Overfeed** | **+40% Trooper & Wingman Fire Rate** | Hero loses **-15% personal base damage** (turns your squad into the true carry!). |

### 3.3 Glitched Passive Augments (6 Pool Entries)

Available primarily from **Glitch Signals (`?`)**, **Black-Market Chop Shop slots**, and unlocked **Glitch Blueprints** (Milestone Contracts):

1. **Corrupted Gate Protocol** — Flip-Gates start **1 step worse** (`-1` harder to flip), but flipping one green grants **+1 extra Overclock bonus value** (`+50%` reward) and `+18 Scrap`.
2. **Overload Greed** — **+60% Loot Luck** & **+50% Scrap Gain**, but **+15% Enemy HP** in non-boss nodes.
3. **Phantom Squad** — Active Troopers spawn **+3 extra** every combat node start (`+3 Base`), but incoming enemy Trooper collision damage is **+1** (glass-pack blitz!).
4. **Chromatic Instability** — Hero bullets have a **20% chance** to fire a **random second element** (instant self-combo potential!), but **-12% Crit Chance**.
5. **Feedback Siphon** — Taking Hero HP damage triggers a **radial electric pulse** (`220px`, heavy `Shock` damage + clear) and **+40% Fire Rate for 4s**; Max Shield is capped at **-20%**.
6. **Cursed Vault Key** — Every **Armored & Vault Crate** spawns with **+25% HP**, but cracking one drops **+1 bonus Loot Orb / +35% higher rarity shift**.

### 3.4 Acquisition Rules

- **Never Flood Early Nodes:** `Glitched` weapons have **0% standard drop rate** on Act 1 Depth 1–3 so newcomers learn clean rarity progression first.
- **Sources:**
  - **Glitch Signals (`?`):** Dedicated high-risk corrupted choice branches (~30–40% of events feature a Glitched offer).
  - **Black-Market Chop Shop Slot:** Unlocked via Neon Garage **Black-Market Pass** (guaranteed 1 Glitched Weapon or Augment slot per Chop Shop visit).
  - **Act 2–3 Elites & Vaults:** Low thrilling wild-card chance (`3%` Act 2 → `7%` Act 3) on Elite/Vault drops, plus **Corrupted Overclock** (10% chance when overclocking an Epic/Legendary crate in Act 2+).

---

## 4. Reactive Buildcraft, Off-Road Modding & Unified Build/Career Dossier

### 4.1 Reactive Passive Augments (+12 New → 22 Total)

Phase 2 shipped 10 solid stat-focused Passive Augments. Phase 3 adds **12 trigger-based reactive augments** so items talk to each other and reward active play:

| ID | Title | Rarity | Trigger & Synergy Effect |
| :--- | :--- | :--- | :--- |
| `gate_surge_cap` | **Gate-Surge Capacitor** | Rare | Flipping any gate green fires **+40% Fire Rate** surge for `3.5s` and emits a shockwave pushing nearby mobs back. |
| `overclock_dynamo` | **Overclock Dynamo** | Epic | Pushing any Gate or Crate to **OVERCLOCKED** drops **+25 Scrap** and restores **+20 Hero Shield**. |
| `shatter_shield_matrix` | **Shatter-Shield Matrix** | Rare | Triggering any **Elemental Combo** or Ice Shatter regenerates **+12% Max Shield** (ICD `1.2s`). |
| `veteran_rally_banner` | **Veteran Rally Banner** | Epic | Condensing a **Veteran Trooper** triggers a `4s` **Rally Aura** (`+25% Squad ROF`, `+15% Crit`) and heals `+5 HP`. |
| `combo_overdrive` | **Combo Overdrive** | Legendary | Every **Elemental Combo** grants **+6% damage** for the rest of the node (stacks up to `10×` = **+60%**). |
| `crit_chain_injector` | **Crit-Chain Injector** | Epic | **Overcrits (>100%)** splash **100% status buildup** of your Hero's element onto 2 nearby foes (`120px`). |
| `barrel_alchemist` | **Barrel Alchemist** | Uncommon | **+50% Elemental Barrel spawn chance**, **+35% barrel blast radius**, and barrel detonations grant `+8 Scrap`. |
| `bounty_hunter_optics` | **Bounty Hunter Optics** | Rare | Defeating an **Elite, Mini-Boss, or Loot-Speeder** grants permanent **+4% Crit Damage** for the rest of the run (stacks). |
| `trooper_elem_sync` | **Trooper Elemental Sync** | Legendary | Every **4th volley** from your **Veteran Troopers** inherits your Hero Weapon's active element! |
| `scrap_interest_engine` | **Scrap Interest Engine** | Rare | Clearing a combat node grants **+15% interest** on unspent Run Scrap (capped at `+65 Scrap` per node). |
| `executioner_protocol` | **Executioner Protocol** | Epic | Deals **+45% damage** to enemies below `35% HP` (or cracked Vault Crates below `40% HP`). |
| `kinetic_salvage_loop` | **Kinetic Salvage Loop** | Uncommon | Every lane **Auto-Scrap** pickup restores **+10 Shield** and grants a `2.5s` **+18% Move-Speed/ROF** micro-boost. |

*(Plus Contract-gated unlocks in §6.3 so players continually discover fresh build engines.)*

### 4.2 Expanded Boss Relics (+6 New → 12 Total)

Clearing each Act Boss Interchange awards a 3-card **Boss Relic** choice. Six new relics expand Phase 2's set:

1. **Prismatic Core** — Hero hits apply a **bonus random secondary element** at `35%` chance if the target already has a status; **+25% Combo Damage**.
2. **Dyson Battery** — Every **12s** during combat, unleash an automatic **Solar Lane Sweep** across the center highway clearing hazards & dealing massive `Plasma + Shock` damage.
3. **Glitch Crown** — **+1 Free Glitch Signal** option at Chop Shops, equips current weapon with **+20% DPS**, and removes negative **Shield/HP penalties** from Glitched weapons/augments!
4. **Swarm Command Relay** — **+2 Base Starting Troopers**; Veteran condensation ratio tightens from `10 → 8` troopers!
5. **Elemental Catalyst** — **+50% status duration**, **+1 max Burn/Corrosive stack**, and **+30% Combo AoE radius**.
6. **High-Roller Beacon** — All future nodes grant **+1 extra Synth-Terminal Draft card** (4 choices) and **+1 extra Boss/Elite Reward roll** (`+25%` Scrap).

### 4.3 Off-Road Modding (Service Bays & Chop Shops)

- **Elemental Infusion (Service Bay 4th tab or contextual option + Chop Shop service):**
  - Spend **Scrap** (`75 Scrap` at Chop Shop, or pick free **Elemental Tune-Up** at Service Bay once Garage *Elemental Infuser License* is unlocked) to **infuse or swap** your equipped weapon's element (`Cryo`, `Shock`, `Plasma`, or `Corrosive`) directly!
  - Solves the classic roguelite frustration of "I found an awesome Wingman combo piece, I just need the matching gun element."
- **Black-Market Glitch Slot (Chop Shop):**
  - Unlocked via Neon Garage **Black-Market Pass**; adds **1 dedicated Crimson card** offering either a `Glitched` weapon or `Glitched` Passive Augment at steep Scrap cost (or HP + Scrap trade-off).
- **Banish Chip (Drafts & Shop):**
  - Unlocked via Neon Garage **Draft Banish Chip** (`0 → 2` per run); tap a tiny Banish `×` icon on any Synth-Terminal card to remove it from the current run's pool and immediately re-roll that slot.

### 4.4 Unified Build & Career Dossier (Mid-Run Inspector + Between-Runs Viewer)

A single clean, mobile-portrait (`430×932`) tabbed **Dossier Overlay** serves **both** live mid-run build inspection and between-runs history/career viewing:

#### Entry Points
- **Mid-Run (Live Build Inspector):** Accessible via a crisp `BUILD` pill on the **Neon GPS Map** header and inside the **Pause Menu** during combat.
- **Between Runs (Career Dossier):** Accessible via a `STATS / HISTORY` button on the **Title Screen**, a dedicated tab inside the **Neon Garage**, and a **"View Full Build"** button on the **Post-Run Summary** screen.

#### 3 Shared Tabs
1. **LOADOUT / BUILD (Active Run or Selected History Snapshot):**
   - **Header Strip:** Runner badge, Act/Depth reached, Overdrive Heat level (`H0–H10`), outcome badge (`IN PROGRESS`, `VICTORY`, `EXTRACTED`, `DEFEATED`), Run Duration & Seed.
   - **Primary Weapon Card:** Rarity/Glitched styling, **Manufacturer Chassis Pill + Trait**, **Element Pill**, level, Effective DPS, all affixes, and Legendary Hook / Glitched Quirk block.
   - **Hybrid Squad Block:** `Base Starting Troopers` (+ Peak Pack count), both **Wingman Slots**, both **Orbital Drone Slots** (with `Lv.1–3` pips and innate **Element** badges).
   - **Active Elemental Combo Matrix:** Visual 4-combo checklist (`SUPERCONDUCT`, `MELTDOWN`, `THERMAL SHATTER`, `ACID ARC`) highlighting which combos are **LIVE** (enabled by your Hero + Squad elements), **PARTIAL** (1 element missing), or **OFF**, showing which unit supplies each side!
   - **Augments & Boss Relics Grid:** Crisp rarity-bordered pills (tap any pill for short tooltip/effect text) grouped by *Boss Relics*, *Glitched*, and *Passive Augments*.
   - **Computed Combat Stats Sheet:** Effective DPS, Pack DPS, Base Damage Mult, Fire Rate Mult, Total Crit Chance & **Overcrit Tier**, Crit Damage Mult, Multishot, Pierce, Blast Radius, Gate Flip Mult, Vault Breaker Mult, Squad ROF Mult, Loot Luck %, Scrap Gain %, Max HP / Shield.
2. **RUN HISTORY (`localStorage`, Last 20 Runs + Pinned Bests):**
   - Compact chronological scrollable cards showing Runner icon, Outcome, Act/Depth, Heat badge, Final Weapon rarity dot + short name, Peak Crit, Total Combos, and Synth-Cores earned.
   - **Auto-Pinned Records:** Always retains your **Highest Heat Victory**, **Deepest Endless Run**, and **Highest Crit Run** even past 20 entries.
   - Tapping any run switches straight to the **LOADOUT / BUILD** tab rendering that exact archived snapshot!
3. **CAREER & CODEX (Lifetime Stats & Discovery):**
   - **Lifetime Totals:** Total Runs, Victories, Win Rate, Highest Act Reached (incl. Endless), Total Kills, Total Combos Triggered, All-Time Peak Crit / Overcrit, Total Synth-Cores Earned, Total Vaults Cracked, Total Gates Flipped.
   - **Per-Runner Heat Badges:** 6 Runner cards showing Runs, Wins, Best Act, and **Highest Heat Cleared (`H0–H10`)**.
   - **Favorite Gear / Element Breakdown:** Most-used Weapon Archetype, Manufacturer, and Element across completed runs (compact horizontal bars).
   - **Field Codex:** Discovery checklist & % progress for Weapons (6), Manufacturers (6), Elements & Combos (4 + 4), Glitched Quirks (8), Passive Augments (22 + 6 Glitched), Boss Relics (12), and Act Bosses (3).

*(Persisted in `localStorage` under a versioned key `lootlane_p3_history` with defensive schema migration and ~30 KB typical footprint.)*

---

## 5. 3-Act Biome Campaign (`3 × 8 Rows`), Act Bosses & Endless Overdrive

### 5.1 Campaign Cadence (`~15–18 Min Full Run`)

Replacing Phase 2's single repeating 10-row map, a full standard run spans **3 distinct Acts × 8 Rows = 24 Stops** (auto-saved after every stop so mobile players can dip in and out effortlessly):

| Row | Role | Guaranteed Rules |
| :---: | :--- | :--- |
| **Row 1** | **Act On-Ramp** | Always **Highway Clash** (single entry node fanning into 3 branches) |
| **Rows 2–3** | **Early Branching** | 3–4 nodes (`Highway Clash`, `Glitch Signal`, `Vault Heist`, early `Elite` only on Row 3+) |
| **Row 4** | **Mid-Act Pit** | Guaranteed **Chop Shop** + **Service Bay** reachable on the row |
| **Rows 5–6** | **Escalation Band** | High-value branches (`Elite Convoy`, `Vault Heist`, `Glitch Signal`, `Highway Clash`) |
| **Row 7** | **Pre-Boss Pit** | Guaranteed **Service Bay** + **Chop Shop** before the Act Boss |
| **Row 8** | **Act Boss Interchange** | Single converging finale node — unique multi-part Act Boss + **Boss Relic 3-Card Choice** |

*Combat Node Duration:* Slightly tightened to **50–65s** (`Vault Heist` ~40s, `Elite Convoy` ~65s, `Boss Interchange` ~15s approach + ~40–60s Boss) so each Act finishes in a punchy **~5–6 minutes**!

### 5.2 The 3 Biomes & Signature Bosses

| Act | Biome Name | Visual Palette & Skyway Mood | Unique Biome Twist & Enemies | Act Boss Interchange |
| :---: | :--- | :--- | :--- | :--- |
| **Act 1** | **Neon Skyway** (`LV.1–8`) | Midnight indigo → twilight violet megacity, iconic magenta sunset horizon, cyan perspective gridlines | Clean onboarding biome: introduces Flip-Gates, Crates, Barrels, Lane Snipers, Barrier Bruisers, Elemental Barrels | **Outrun War-Rig Mk-IV** — Armored highway juggernaut with Twin Turrets, Armor Pod, exposed Crit Core, and sweeping lane laser. |
| **Act 2** | **Orbital Causeway** (`LV.9–16`) | Stratospheric navy → deep cosmic starfield, curved chrome planetary horizon, aurora teal/electric blue elevated railbridge & passing orbital rings | **Orbital Strike Markers** (brief circular ground target telegraphs requiring lateral dodge) + **Shield Pylon Drones** (hovering mini-pylons shielding nearby enemies; weak to `Shock` / `Rail-Lance`). High-tech armored enemy silhouettes. | **Aegis Orbital Carrier** — Sleek hovering dreadnought with **2 Shield Projector Pylons** (regenerate barrier until shattered by `Shock`/pierce), **Broadside Missile Pods**, and alternating dual-lane **Orbital Ion Beams**. |
| **Act 3** | **The Solar Vault (Dyson Horizon)** (`LV.17–24`) | You drive literally **into the iconic wireframe Synthwave Sunset Sun**—revealed as a colossal golden, amber, and ultraviolet **Dyson-Vault megastructure** with rotating geometric Dyson rings, blinding white-gold vault conduits, and chromatic plasma rails | **Solar Prism Turrets** (stationary lane reflectors firing narrow sweeping heat rays) + **Vault Guardian Mechs** (heavy gilded bruisers dropping bonus Scrap/Vault sparks) + elevated `Glitched` & `Legendary` loot excitement. | **HELIOS-ZERO: THE VAULT SOVEREIGN** — Radiant 3-phase sun-engine colossus:<br>• **Phase 1 (*Prism Aegis*):** Orbiting **Mirror Shields** deflect non-piercing head-on shots until cracked or banked with Discs/AoE/Elements.<br>• **Phase 2 (*Corona Surge*):** Alternating **Solar Flare Lane Sweeps** + mid-fight Overclockable Supply Gates.<br>• **Phase 3 (*Dyson Singularity*):** Exposed molten **Sovereign Core** pulsing golden rings; breaking it shatters the vault in a massive celebratory loot fountain! |

### 5.3 Recalibrated Rarity Bands Across 3 Acts

Standard-drop rarity weights recalibrate cleanly from Phase 2's 10-row single sector into the 3-Act journey (each row sums to 100%; `Glitched` rolls separately via §3.4 sources & Act 2–3 wildcards):

| Band | Act / Rows | Common | Uncommon | Rare | Epic | Legendary |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **Act 1 Early** | Act 1, Rows 1–3 | 44% | 40% | 13.75% | 2.0% | 0.25% |
| **Act 1 Late** | Act 1, Rows 4–8 | 24% | 39% | 27.0% | 9.0% | 1.0% |
| **Act 2** | Act 2, Rows 1–8 | 10% | 25% | 38.0% | 22.5% | 4.5% |
| **Act 3** | Act 3, Rows 1–8 | 3% | 14% | 34.0% | 38.0% | 11.0% |
| **Endless Overdrive** | Act 4+ | 1% | 9% | 30.0% | 42.0% | 18.0% |

*Enemy Level Continuity:* `Act 1 = LV.1–8`, `Act 2 = LV.9–16`, `Act 3 = LV.17–24`, `Endless Act 4+ = LV.25+` using the existing deterministic 3-phase anti-meat-shield HP curve (`getEnemyLevelHpMult`) so swarms stay crisp and poppable.

### 5.4 Campaign Victory Climax & Endless Overdrive

Defeating **HELIOS-ZERO** at the end of Act 3 triggers:
1. Dramatic slow-mo shatter & golden vault-explosion finale + **Campaign Victory Celebration** screen (with first-time **Overdrive Heat** unlock callout, Synth-Core payout breakdown, Contract completions, and Runner Heat badge stamp!).
2. Clear two-button choice:
   - **Extract & Bank Victory** (closes run cleanly as `victory` in Run History, awards full Victory Synth-Core bonus, returns to Garage/Dossier).
   - **Enter Endless Overdrive (Act 4+)** (grants final Act 3 Boss Relic, cycles Biomes with escalating Overdrive visual tint & `LV.25+` enemies, stacking bonus Synth-Cores for every additional Act cleared!).

---

## 6. Expanded Neon Garage Meta-Progression

### 6.1 Philosophy: Build Agency + Modest Power Ceiling

Meta-progression unlocks **more ways to play and shape builds** rather than inflating raw stats into effortless auto-wins. A skilled player can beat Act 3 with minimal Garage spend, while veteran players enjoy rich toys, 6 distinct Runners, Contract unlocks, and the **Overdrive Heat** ladder.

### 6.2 Starting Runners (6 Total — Covering Every Archetype)

| Runner | Status | Starter Weapon (Maker) | Starting Unit / Passive Trait | HP / Shield | Accent |
| :--- | :--- | :--- | :--- | :---: | :--- |
| **Street Runner** | Unlocked | Pulse Repeater (`KESTREL`) | `+1 Base Trooper`, `+10% Gate Flip` | `100 / 60` | `#22d3ee` |
| **Highway Breacher** | Unlock (`80 Cores`) | Prism Scattergun (`REDLINE`) | **Vanguard Bruiser Lv.1** (Cryo!) | `110 / 45` | `#f472b6` |
| **Overdrive Sniper** | Unlock (`95 Cores`) | Volt Rail-Lance (`MERIDIAN`) | **Lock-On Sniper Drone Lv.1**, `+5% Crit` | `90 / 60` | `#a855f7` |
| **Demolition Specialist** | Unlock (`120 Cores`) | Gyro-Rocket Pod (`CALDERA`) | **Breacher Mech Lv.1** (Corrosive!), `+15% Blast Radius` | `115 / 50` | `#fb923c` |
| **Vector Drifter** | Unlock (`135 Cores`) | Ricochet Disc (`PARALLAX`) | **Gate-Hacker Drone Lv.1**, `+10% Move/Bank Speed`, `+1 Base Trooper` | `95 / 65` | `#00f0ff` |
| **Voltaic Architect** | Unlock (`150 Cores`) | Arc Coil (`FARADAY`, innate Shock) | **Tesla Sentinel Lv.1** (Shock!), `+20% Elemental Combo Damage` | `95 / 65` | `#7dff2b` |

*Visual Polish:* Each Runner card in the Garage displays a **Heat Clear Crown (`H0–H10`)**, starter element/combo synergy hint, and lifetime win/best Act stats.

### 6.3 Overdrive Heat (`0 → 10`) Ascension Ladder

Unlocked upon your first **Act 3 Victory** (or toggled early in `DEV` drawer). Each Heat level **stacks** every previous modifier, adds **`+15%` Synth-Core payout** (up to **`+150%` at Heat 10**), and awards per-Runner clear badges!

| Heat | Modifier Name | Stacking Effect | Synth-Core Bonus |
| :---: | :--- | :--- | :---: |
| **H0** | Standard Cruise | Baseline 3-Act Campaign | `+0%` |
| **H1** | Reinforced Plating | Enemy HP **+12%** | `+15%` |
| **H2** | Stingy Syndicate | Chop Shop prices **+15%** | `+30%` |
| **H3** | Hazard Corridor | **+25%** lane hazards & Shield Barriers | `+45%` |
| **H4** | Tougher Locks | Flip-Gates start **-1 step** lower; Overclock charge **+15%** | `+60%` |
| **H5** | Overclocked Escorts | **+1 extra Elite/Mini-Boss** threat tier (`+20%` Elite HP) | `+75%` |
| **H6** | Thin Bulkheads | Service Bay Repair **40% → 28% Max HP** | `+90%` |
| **H7** | Apex Velocity | Enemy scroll/move speed **+10%**, Sniper telegraph **-12%** | `+105%` |
| **H8** | Glitch Storm | More Glitched risk events & **+15% incoming Hero damage** | `+120%` |
| **H9** | Sovereign Protocol | Act Bosses gain **+25% HP** & faster laser cadence | `+135%` |
| **H10** | **SOLAR OVERDRIVE** | **+15% more enemies** & **-10% base Crit**, crowned with animated **H10 Badge** & `2.5×` Cores! | `+150%` |

### 6.4 Milestone Contracts / Feats (18 Curated Unlocks)

Tracked automatically in `localStorage` and surfaced on a compact **Contracts** tab in the Neon Garage (with celebratory toast banners on unlock during runs):

- **Elemental Mastery (4):** *Sub-Zero Drift* (trigger 10 Superconducts → `+40 Synth-Cores` & unlocks `combo_overdrive` Augment), *Thermite Run* (10 Meltdowns → `+40 Synth-Cores` & unlocks `barrel_alchemist` Augment), *Thermal Shock* (10 Thermal Shatters → `+40 Synth-Cores` & unlocks `shatter_shield_matrix` Augment), *Corrosive Storm* (10 Acid Arcs → `+40 Synth-Cores` & unlocks `elemental_catalyst` Relic).
- **Build & Combat Feats (5):** *Overcrit Millionaire* (land a `1,000+` Overcrit), *Pack Commander* (reach `30+` Active Troopers in one node), *Gate Flipper* (flip `25` gates in one run), *Vault Breaker* (crack `8` Vault Crates in one run), *Speeder Hunter* (destroy `3` Outrun Loot-Speeders lifetime).
- **Glitched & Risk Feats (3):** *Embrace the Glitch* (win an Act while holding a Glitched weapon → unlocks **Glitched Augment Pack**), *High Stakes* (clear an Elite Convoy below 35% Hero HP), *Pure Greed* (clear a run spending `600+` Scrap at Chop Shops).
- **Campaign & Heat Feats (6):** *Skyway Cleared* (beat Act 1 → unlocks Act 2 archive badge & Relic), *Orbit Broken* (beat Act 2 → unlocks `Dyson Battery` Relic), *Sovereign Slayer* (beat **HELIOS-ZERO** Act 3 → unlocks **Overdrive Heat** & `Glitch Crown` Relic), *Endless Voyager* (reach Act 5 Endless), *Arsenal Master* (win Act 3 with 3 different Runners), *Solar Crown* (beat **Heat 10**!).

*Concrete Unlock Wiring:* **10+ of the new items** (2 Glitch Blueprints, 3 Reactive Augments, 3 Boss Relics) unlock naturally through Contracts while remaining immediately testable in the `DEV` drawer.

### 6.5 Expanded Garage Upgrades (Build Agency Focus)

Builds on Phase 2's 5 existing upgrades (`reroll_chip`, `shop_extra_slot`, `starting_scrap`, `signal_scrambler`, `squad_barracks`) with **7 new agency-focused upgrades**:

| Upgrade ID | Title | Max Rank | Costs (Synth-Cores) | Effect |
| :--- | :--- | :---: | :--- | :--- |
| `elemental_infuser` | **Elemental Infuser License** | `1` | `110` | Unlocks **Elemental Infusion** option in Service Bays & Chop Shops |
| `black_market_pass` | **Black-Market Pass** | `1` | `130` | Adds **1 Glitched Crimson Slot** to every Chop Shop visit |
| `draft_banish_chip` | **Draft Banish Chips** | `2` | `85 / 160` | Start each run with `1–2` Banish Chips to remove & reroll unwanted Draft cards |
| `draft_extra_card` | **Expanded Synth-Terminal** | `1` | `220` | Adds **+1 card choice** (3 → 4) in Synth-Terminal drafts |
| `starter_elem_cap` | **Starter Elemental Capacitor** | `1` | `165` | Starting Runner weapons begin pre-infused with a matching element (except already-elemental `Arc Coil`, which gains `+15%` status potency) |
| `emergency_shield_cell` | **Emergency Shield Cell** | `2` | `90 / 170` | `+10 / +20` Starting Max Shield (modest survivability cap) |
| `core_extractor` | **Synth-Core Extractor** | `2` | `120 / 240` | `+10% / +20%` permanent Synth-Core payout from all runs |

*(Itemized base costs: Phase 2 existing `1,085` + 3 new Runners `405` + 7 new Agency Upgrades `1,490` = **`2,980` Synth-Cores**; adding Phase 3 Armory/Blueprint packs brings the full economy target to **`~3,900–4,300` Synth-Cores**, rewarding ~20–30 crisp runs plus Heat multipliers and Contract bonuses—long-term sticky progression without tedious grind walls.)*

---

## 7. Data-Driven Config Architecture (Phase 3 Additions)

Keeping with `AGENTS.md`, all tuning tables remain centralized under `src/game/config/`:

| New File | Responsibility |
| :--- | :--- |
| `src/game/config/elements.ts` | Element metadata (`Cryo`, `Shock`, `Plasma`, `Corrosive`), status tick/duration/stack numbers, 4 Signature Combo definitions & ICDs, weapon roll odds, class element map |
| `src/game/config/glitch.ts` | `Glitch Crimson` tier styling, 8 Glitched Weapon Quirks, 6 Glitched Passive Augments, acquisition odds |
| `src/game/config/acts.ts` | 3-Act Biome definitions (*Neon Skyway*, *Orbital Causeway*, *The Solar Vault*), sky/grid/guardrail palettes, hazard profiles, Act Boss configs (*War-Rig*, *Aegis Orbital Carrier*, *HELIOS-ZERO*) |
| `src/game/config/heat.ts` | Overdrive Heat `0→10` modifier table, Synth-Core multipliers, badge styles |
| `src/game/config/contracts.ts` | 18 Milestone Contracts / Feats, progress evaluators, Synth-Core & pool unlock rewards |
| `src/game/history.ts` | `localStorage` persistence for Run History (last 20 + pinned bests), Career Stats, Per-Runner Heat records, and Field Codex discoveries |

Existing configs extended cleanly: `weapons.ts` (fixed manufacturers + recalibrated rarity bands), `classes.ts` (innate class elements + 12 reactive augments + 6 boss relics), `map.ts` (8-row per-Act layout), `encounters.ts` (biome hazards + Act 2/3 bosses + `LV.1–24+` pacing), `shop.ts` (Elemental Infusion + Black-Market Glitch slot + Heat pricing), `events.ts` (Glitched signal choices), and `meta.ts` (6 Runners + expanded agency upgrades).
