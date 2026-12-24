# Phase 2 Planning — Route Map, Progression & Deferred Features

> **Status:** Draft / Open for Next Planning Session
> **Purpose:** Captures early design concepts for the Slay the Spire-style Highway Route Map, roguelite meta-progression, and intentionally deferred features so they can be picked up once the first playable prototype validates core combat and squad growth feel.

---

## 1. The Highway Route Map ("Neon GPS" Meta Board)

Each Zone/Act is structured as a branching synthwave highway network (~8–12 stops) leading up to a **Boss Interchange**, advancing along a broader multi-zone goal *(broader narrative/endgame goal intentionally left open for now)*.

### Proposed Node Types
- **Highway Clash (Standard Node):** 60–90s combat run with Flip-Gates & crates → Run Scrap + Weapon Drop or Synth-Terminal Draft.
- **Elite Convoy (High Risk):** Armored escort / Mini-Boss encounter → guaranteed **Epic/Legendary** gear or a **Passive Relic**.
- **Chop Shop (Merchant):** Spend **Run Scrap** to recruit/upgrade Wingmen & Drones, hire Trooper reinforcements, reroll weapon affixes, or buy a new weapon.
- **Service Bay (Rest Stop):** Pick 1 of 2—**Repair** (restore Hero HP + a chunk of Troopers) *or* **Tune-Up** (upgrade equipped Weapon or level up a Class Slot).
- **Vault Heist (Bonus Greed Node):** Short (~45s) sprint packed with Armored Vault Crates and an **Outrun Loot-Speeder**—minimal threat, pure DPS-check loot piñata.
- **Glitch Signal (`?` Mystery Event):** Punchy Borderlands-style risk/reward choice cards (e.g., *"Trade half your Trooper Pack to upgrade your weapon +1 Rarity"* or *"Hijacked Drop-Pod: Free Relic, +20% Elite ambush chance"*).
- **Boss Interchange (Zone Finale):** Multi-part Outrun Boss → awards a run-defining **Boss Relic** and unlocks the next Zone.

---

## 2. Node-to-Node Carry-Over (Open Decision)

- **Always Persists Across Nodes:** Hero HP, Equipped Weapon + Affixes, 4 Specialized Class Slots (Wingmen/Drones + levels), Passive Relics, and Run Scrap.
- **Open Question — Trooper Pack Carry-Over:**
  - **Option A (True Persistence):** Surviving Troopers roll directly into the next node (with a small guaranteed floor like 1–2 Troopers). Makes Trooper attrition matter across the whole map.
  - **Option B (Reset to Upgradable Base Size):** Each node starts at the run's Base Squad Size (upgradable via Shops/Relics), preserving the explosive `+2 → +10 → x2` ramp inside every node without unbounded snowballing.
  - **Option C (Hybrid Carry + Overflow Compression):** Carry surviving Troopers over, and convert overflow above a readable cap into a **Veteran Tier buff** (`+Squad Damage %`) between nodes.

---

## 3. Between-Run Meta-Progression (Roguelite Loop)

Runs award permanent **Synth-Cores** (even on defeat) focused on expanding build variety rather than pay-to-win stat walls:
- **Garage Unlocks:** Expand the run pool with new Weapon Archetypes, Legendary blueprints, Wingmen, and Orbital Drones.
- **Starting Loadouts / Heroes:** Unlock distinct run starters (e.g., *Street Runner* with Pulse Repeater + Magnet Bot vs. *Breacher* with Scattergun + Vanguard Wingman).
- **Light Utility Upgrades:** Draft reroll tokens, extra Chop Shop slot, modest base Loot Luck boost.

---

## 4. Other Deferred Features Queued for Phase 2+

Tracked from earlier design sessions so Phase 1 engineering stays lean:
- **Overclock Banners:** Shooting an already-unlocked banner past its threshold to bump its reward tier up by **+1 tier max** (e.g., Rare → Epic).
- **Elemental Damage System *(Phase 3+)*:** Cryo (slow/shatter), Shock (shield shred/chain), Plasma (burn DoT), Corrosive (armor shred on Vault Crates/heavies).
- **Glitched / Cursed Loot Tier:** High-upside, quirky-downside weapons/mods.
- **Expansion Weapons:** Ricochet Disc Launcher (guardrail bouncing) and Arc Coil (chain energy).
- **Roadmap Doc (`roadmap.md`):** Phased engineering backlog once the first prototype playtest settles Trooper Pack sizing and pacing.

---

## 5. Pickup Checklist for Next Session

- [ ] Review playtest feedback from Prototype Loop 1 (especially Trooper Pack growth feel & readability).
- [ ] Decide on Trooper Pack carry-over model (Option A, B, or C).
- [ ] Finalize Map Node list and Zone progression length.
- [ ] Draft `docs/design/progression.md` and `docs/design/roadmap.md`.
