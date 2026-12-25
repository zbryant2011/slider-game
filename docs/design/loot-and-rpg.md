# Loot, Weapons & RPG Systems

> **Status:** Living Design Doc
> **Scope Note:** Features are tagged by implementation phase (`Core` vs. `Later Phase`) so early engineering stays lean while preserving long-term depth.

---

## 1. Hybrid Squad System (Playtest-Driven)

Rather than choosing strictly between a giant crowd or a tiny fixed team, the formation combines **both** dopamine loops:

1. **The Hero (Center Apex):** Your main avatar; fires your currently equipped Looter Weapon and defines your hitbox center.
2. **Scalable Trooper Pack (`Core`):** Classic slider-shooter unit growth (`+2`, `+5`, `x2` Flip-Gates). Growing a massive pack of neon-armored troopers firing in formation delivers immediate lizard-brain progression.
   - *Playtest Tuning Knob:* Exact pack size feel, formation tightness, hitbox scaling vs. forgiveness, and visual condensation (e.g., merging 10 basic troopers into a brighter Veteran trooper to preserve mobile readability/FPS) should be tuned after playable rounds.
3. **4 Specialized Class Slots (`Core` / `Vertical Slice`):** Fixed tactical slots around the Hero that add genuine RPG build identity on top of raw squad count:
   - **2 Wingman Slots** (flanking left/right, firing forward along adjacent lanes):
     - **Vanguard Bruiser:** Wide short-range scatter blasts + knockback pulse to shove crowds off your front line.
     - **Breacher Mech:** Fires armor-cracking micro-missiles focused on Vault Crates and heavy enemies.
     - **Heavy Gunner:** Sustained high-ROF suppression stream—shreds Flip-Gates and tight lanes.
   - **2 Orbital Drone Slots** (hovering above Hero with smart auto-targeting):
     - **Gate-Hacker Drone:** Automatically zaps nearby Flip-Gates and banners while your Hero focuses on clearing enemies.
     - **Lock-On Sniper Drone:** Targets the highest-priority threat (Vault Crates, Elites, Boss weakpoints).
     - **Tesla Sentinel:** Close-range defensive zaps against enemies breaching your danger zone.
     - **Magnet / Scrap Bot:** Pulls drops and scrap across the highway and boosts loot luck.
   - **Class Slot Upgrades:** Recruiting a duplicate Wingman or Drone levels it up (`Lv.1 → Lv.2 → Lv.3 OVERDRIVE`) with a visual neon glow-up and an extra perk.

---

## 2. Mid-Run Loot Flow (One-Thumb Friendly)

Delivering Borderlands-style loot excitement on mobile requires zero-friction pickups during combat, paired with punchy build-crafting pauses at milestones:

- **Instant Lane Drops (`Core`):**
  - Cracking standard crates drops a color-coded **Loot Beam** with a crisp icon + 1–2 short tags (e.g., `[EPIC] RAIL-LANCE · +CRIT · PIERCE`).
  - Slide through the beam to **Equip**; ignore it (or pass through a salvage radius) to auto-convert into **Run Scrap / XP** so your current build is never accidentally downgraded.
- **Synth-Terminal Drafts (`Core`):**
  - Cracking a **Vault Crate** or defeating a **Mini-Boss** briefly pauses the highway for a crisp **3-card roguelite draft** (recruit/upgrade a Wingman or Drone, bolt on a Rare/Legendary passive augment, or swap into a curated high-tier weapon).

---

## 3. Loot Rarity Tiers

Color-coded for instant readability against a dark synthwave highway backdrop:

| Tier | Color | Affix Slots | Feel / Role |
| :--- | :--- | :---: | :--- |
| **Common** | Crisp White | 0 | Baseline starter & early lane drops |
| **Uncommon** | Neon Green | 1 | Noticeable early stat bump |
| **Rare** | Electric Blue | 2 | Build-defining stat combos |
| **Epic** | Synth Purple | 3 | High power + mechanical perk |
| **Legendary** | Solar Orange | 3 + Unique Effect | Rule-breaking gun behavior (e.g., *crits split into 3 bolts*) |
| **Glitched / Cursed** *(Phase 3)* | Glitch Crimson | 2 + Mandatory Quirk | Build-warping trade-offs (Auto-Scrap immune; see [phase-3-systems.md](./phase-3-systems.md)) |

> **Drop Curve Note (Phase 2):** Epic and Legendary drop rates scale by **Map Depth** rather than staying flat—early nodes emphasize Common/Uncommon/exciting Rares with scarce Epics and rare lightning-strike Legendaries, ramping up across Mid/Late depth and Sector 2+ (see [progression.md](./progression.md)).

---

## 4. Sci-Fi Weapon Archetypes

Each weapon changes **lane physics and bullet allocation strategy**, not just raw DPS:

### Initial Core Set (`Core` / `Vertical Slice`)
1. **Pulse Repeater:** Rapid twin-stream plasma bolts. Reliable all-rounder; excels at rapidly ticking Flip-Gates from red to green.
2. **Prism Scattergun:** Wide neon cone. Shreds broad enemy waves and clips multiple lane targets at once; shorter effective punch on single distant crates.
3. **Volt Rail-Lance:** High-impact piercing beams. Punches straight *through* frontline enemies and shield barriers to hit juicy loot crates behind them. Huge crit spikes.
4. **Gyro-Rocket Pod:** Slower fire rate, chunky explosive AoE splashes. Obliterates clustered packs and armored vehicles/crates.

### Expansion Set (`Phase 2+`)
5. **Ricochet Disc Launcher:** Outrun-flavored neon discs that bank diagonally off the highway guardrails, turning narrow lanes into pinball chaos.
6. **Arc Coil:** Lower single-target base damage, chains energy across nearby enemies and explosive barrels.

---

## 5. Affixes & Damage Numbers (`Core`)

### Readable, Punchy Affix Pool
Keep early affixes immediately legible on mobile:
- **Offense:** `+Damage %`, `+Fire Rate %`, `+Crit Chance %`, `+Crit Damage %`, `+Multishot / Projectiles`, `+Pierce`, `+Blast Radius`.
- **Lane Tactical:** `+Gate Flip Speed` (extra damage to Flip-Gates), `+Vault Breaker` (bonus damage to Armored Crates/Bosses), `+Squad Fire Rate` (buffs your Trooper Pack & Wingmen).
- **Utility / Greed:** `+Loot Luck` (higher rarity odds), `+Magnet Range`, `+Scrap Gain`.

### Juicy Floating Damage Numbers
Visual escalation is a core pillar of the game's feel:
- **Normal Hit:** Clean, crisp white text with subtle upward drift.
- **Crit Hit:** Larger popping **electric yellow** numbers with brief scale-punch.
- **Overcrit (>100% Crit Chance):** Screen-shaking **solar orange / magenta** numbers with burst sparks—rewarding crit-stacking builds.
- **Squad Aggregation Option *(Playtest Knob)*:** When Trooper Packs grow large, throttle/cluster small trooper hits or style Hero crits larger so the screen feels explosive without turning into unreadable white noise.

---

## 6. Elemental System (`Locked for Phase 3`)

> **Design Note:** Locked for Phase 3 implementation with **4 core statuses + 4 Signature Combos** (`Superconduct`, `Meltdown`, `Thermal Shatter`, `Acid Arc`), multi-source painting across Weapons/Class Slots/Barrels, and crisp mobile readability guardrails. See [phase-3-systems.md](./phase-3-systems.md) §1 for full specs.

Planned neon elemental suite:
- **Cryo (Ice Blue):** Slows oncoming enemies (buying precious seconds to greedily shoot gates/crates); frozen/brittle targets shatter on crit.
- **Shock (Cyan):** Bonus damage to shields + arcs between nearby targets.
- **Plasma (Magenta/Orange):** Stacking burn DoT for melting high-HP elites and bosses.
- **Corrosive (Neon Green):** Shreds armor on Vault Crates and heavy mechs so the entire squad deals bonus damage.
