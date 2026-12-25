# Progression, Route Map & Loot Economy (Phase 2)

> **Status:** Implemented (Phase 2 Base — Expanded into 3-Act Campaign & Overdrive Heat in [phase-3-systems.md](./phase-3-systems.md))
> **Implementation Epic:** [Phase 2 — Route Map, Loot Curve & Roguelite Meta](../epics/phase-2-progression-and-map.md)

---

## 1. Run Structure: The "Neon GPS" Highway Route Map

Runs unfold across a **Slay the Spire-style branching highway network** rendered as a retro-futuristic **Neon GPS / Overpass Radar**.

- **Zone Depth:** Each Zone (Sector) consists of **9–10 rows** of branching nodes (2–4 lanes wide), always converging on a **Boss Interchange** at the top row.
- **Mobile Bite-Sized Cadence:** Individual combat nodes run **60–90 seconds** (Vault Heists ~45s, Boss Interchanges ~60–90s). Auto-saving on the map after every node lets mobile players clear a stop on a break and resume seamlessly.
- **Broader Goal:** Clearing a Boss Interchange awards a run-defining **Boss Relic** and lets the player advance into **Sector 2+ (Escalating Overdrive Sectors)** while keeping the long-term multi-act narrative destination open for later expansion.

### Node Types

| Node | Map Icon / Vibe | Duration / Flow | Rewards & Role |
| :--- | :--- | :--- | :--- |
| **Highway Clash** | Standard Neon Road | 60–90s combat | Run Scrap + standard Weapon/Draft reward |
| **Elite Convoy** | Heavy Skull / Siren | 75–95s tough wave + Mini-Boss | High-tier Weapon or **Passive Relic** + elevated Epic/Legendary odds |
| **Chop Shop** | Wrench / Neon Vendor | Instant shop screen | Spend Run Scrap on Weapons, Wingmen/Drones, Affix Rerolls, `+1 Base Trooper`, or HP Repair |
| **Service Bay** | Recharge / Pit Stop | Pick 1 of 3 options | **Repair** (+40% Hero HP), **Tune-Up** (upgrade weapon/class slot), or **Expand Base** (`+1 Base Trooper`) |
| **Vault Heist** | Gold Vault / Speeder | ~45s greed sprint | Packed with Armored Vault Crates + Outrun Loot-Speeder; pure DPS check |
| **Glitch Signal (`?`)** | Flickering Signal | Quick choice event | Cheeky Borderlands-style risk/reward trade-offs (HP/Scrap/Ambush vs. Relics/Gear) |
| **Boss Interchange** | Zone Finale Gate | Multi-part Outrun Boss | Awards **Boss Relic** + large Synth-Core payout + next Sector unlock |

---

## 2. Node-to-Node Persistence Model (Fresh Pack + Persistent Loadout)

To preserve **both** the addictive per-node squad multiplication rush *and* persistent roguelite build identity:

### Resets Every Node (The Ramp)
- **Active Trooper Pack:** Resets at the start of every combat node to the player's **`baseStartingTroopers`** (starts at `2` baseline, `3` for Street Runner).
- **Per-Node Flip-Gate Stat Buffs (`+DMG`, `+ROF`, `+CRIT`):** Reset at every combat node start alongside Active Troopers so mid-node ramps stay crisp without runaway cross-node DPS inflation across all 10 rows and Overdrive sectors.
- Every node recreates the exciting `2 → 8 → 20 → x2` Trooper growth curve without unbounded 500-trooper snowballing across a Zone.

### Persists Across All Nodes in the Run (Your Identity)
- **Hero HP & Max HP / Shield** (damage taken carries between nodes; Hero Shield starts full at each node, while Hero HP requires Service Bays, Chop Shops, or Relics to heal).
- **Equipped Weapon** (archetype, rarity, level, affixes, Legendary hook).
- **4 Specialized Class Slots** (all recruited Wingmen & Orbital Drones + their `Lv.1 → Lv.3 OVERDRIVE` upgrades).
- **Passive Augments & Boss Relics.**
- **Run Scrap** (spent at Chop Shops and Glitch Signals).
- **Upgraded `baseStartingTroopers`** (players can invest between nodes at Chop Shops, Service Bays, or via Relics to grow their starting pack baseline from `2 → 3 → 4 → 6+`, powering up their floor while still enjoying each node's ramp!).

---

## 3. Depth-Scaled Loot & Rarity Economy

### Problem Observed in Phase 1
In the single-zone Phase 1 slice, early crates and Synth-Terminal drafts handed out **Epic** and **Legendary** weapons too frequently (`BASE_RARITY_WEIGHTS` started at 10% Epic / 4% Legendary, and curated drafts forced `minRarity: 'rare'` → `'epic'` with `+0.35` luck bonus). Over a multi-node roguelite run, getting a mega-OP Legendary on Node 1 flattens excitement for the rest of the map.

### Phase 2 Design Goals
- **Early Nodes (Depth 1–3):** Never a boring all-Common drought—**Uncommons** drop constantly and **Rares** are exciting early upgrades. **Epics** are genuinely scarce early pulls, and **Legendaries** are rare lightning-strike moments (~0.5% standard / ~2–3% Vault or Elite) that feel unforgettable when they happen.
- **Mid Nodes (Depth 4–7):** Uncommon & Rare form the steady core; **Epics** become realistic chase targets, and **Legendaries** start surfacing on high-risk nodes (Elite Convoys, Vault Heists, Loot-Speeders).
- **Late Nodes & Bosses (Depth 8–10 / Sector 2+):** Common fades out; **Rare & Epic** are standard, and **Legendaries** become a rewarding build-capping payoff.
- **Loot Luck Matters:** Because Epic/Legendary base odds start tight, investing in **Magnet Bot**, `+Loot Luck` affixes, or Garage Luck perks produces a palpable power spike.

### Target Rarity Distribution by Map Depth (Standard Crates / Drops)

| Depth Band | Common | Uncommon | Rare | Epic | Legendary |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Early (Nodes 1–3)** | 42% | 40% | 14.75% | 3.0% | 0.25% |
| **Mid (Nodes 4–7)** | 22% | 38% | 27.25% | 11.5% | 1.25% |
| **Late (Nodes 8–10)** | 8% | 24% | 38.0% | 26.0% | 4.0% |
| **Overdrive (Sector 2+)** | 4% | 16% | 37.0% | 36.0% | 7.0% |

### Source Multipliers & Draft Floors
- **Vault Crates / Outrun Loot-Speeders:** Apply a `+1 Depth Band` shift (or `~2×` Epic/Legendary weight multiplier) rather than hard-forcing early Legendaries.
- **Elite Convoys / Boss Interchanges:** Guarantee at least **Rare** in Early/Mid bands and **Epic** in Late bands, with halved base Legendary odds (`~1.5% Early → ~5.3% Mid → ~11.6% Late → ~16.3% Overdrive` for Elite).
- **Synth-Terminal Curated Weapon Card:** Scales its `minRarity` by depth (`uncommon` on Depth 1–2 → `rare` on Depth 3–6 → `epic` on Depth 7+) instead of guaranteeing Epic/Legendary on Node 1. Same-archetype upgrade floors cap at **Epic** so Legendaries remain exciting drops rather than forced upgrades.
- **Armored Crate Overclock:** Common/Uncommon/Rare crates retain the `68%` Overclock chance, while Epic crates use a tighter `25%` chance so Epic → Legendary promotions stay rare.
- **Auto-Scrap Protection (>20% DPS Downgrade):** Lane weapon drops whose DPS is strictly more than `20%` below the currently equipped weapon switch into golden Auto-Scrap mode (glowing gold pillar, sparkles, and `$` coin medallion). Touching them or letting them exit the bottom converts them straight into Run Scrap without swapping your equipped weapon. Drops within `20%` lower (or higher) stay equippable for archetype sidegrades and upgrades.
- **Pity / Anti-Drought Soft Guard (Optional Tuning):** Track consecutive non-Rare+ drops early so players never suffer an all-Common streak on Node 1–2.

---

## 4. Between-Run Meta-Progression: "The Neon Garage"

Saved persistently in `localStorage` (zero-backend PWA friendly). Every run awards **Synth-Cores** upon victory or defeat, scaled by nodes cleared, elites defeated, and bosses beaten.

Meta-progression emphasizes **horizontal variety & build agency** over grindy stat bloat:

1. **Armory & Pool Unlocks:**
   - Unlock Phase 2 expansion weapons (**Ricochet Disc Launcher**, **Arc Coil**) into the drop pool.
   - Unlock extra Passive Relics / Glitch Signal blueprints.
2. **Unlockable Starting Runners (Loadouts):**
   - **Street Runner (Default):** Pulse Repeater (Common) + balanced Hero stats.
   - **Highway Breacher (Unlock):** Prism Scattergun (Common) + starts with **Vanguard Bruiser Lv.1** Wingman (slightly lower base Hero Shield).
   - **Overdrive Sniper (Unlock):** Volt Rail-Lance (Common) + starts with **Lock-On Sniper Drone Lv.1** (slightly higher base Crit).
3. **Garage Utility Upgrades (Modest Caps):**
   - **Draft Reroll Chip** (1–2 Synth-Terminal / Chop Shop rerolls per run)
   - **Chop Shop Expansion** (+1 extra item slot in Chop Shops)
   - **Starting Scrap Stash** (+30 / +60 starting Run Scrap)
   - **Signal Scrambler (Loot Luck)** (+4% / +8% / +12% permanent Loot Luck)
   - **Squad Barracks** (+1 starting `baseStartingTroopers` cap upgrade)

---

## 5. Phase 2 Combat Additions

- **Single-Tier Overclock Banners:** Eligible positive gates and weapon crates feature a secondary **OVERCLOCK** charge bar once unlocked/flipped green. Pumping extra DPS before passing fills the bar and upgrades the reward **+1 tier maximum** (e.g., `+5 Troopers → +8 OVERCLOCKED`, or `Rare Crate → Epic Crate`), locking cleanly after one upgrade.
- **Expansion Weapons:**
  - **Ricochet Disc Launcher:** Outrun neon discs that bank diagonally off `ROAD_LEFT` / `ROAD_RIGHT` highway guardrails; Legendary hook splits discs on wall bounce.
  - **Arc Coil:** High-tech energy bolts that arc chain-lightning across nearby enemies and explosive barrels; Legendary hook triggers chain shockwaves on kill.
