# Vision & Theme

> **Status:** Living Design Doc — Phase 1 Kickoff
> **Genre:** Mobile Portrait Slider-Shooter × Looter-Shooter Roguelite

---

## 1. High-Concept Pitch

Take the hyper-readable, lizard-brain hook of "highway slider-shooter" mobile ads—sliding left and right while auto-firing into oncoming waves and upgrade gates—strip out all predatory monetization, and rebuild it as a genuine **sci-fi looter-shooter roguelite**.

Every bullet fired is a tactical choice: spend DPS clearing incoming enemies, flipping hostile red gates into green buffs, cracking armored loot vaults before they scroll past, or detonating lane hazards. Pair that constant DPS triage with Borderlands-style weapon manufacturers, color-coded loot tiers, randomized affixes, elemental chains, and juicy floating damage numbers.

---

## 2. Theme & Aesthetic: Sci-Fi Looter × Synthwave Outrun

Rather than dusty post-apocalyptic scrap, the visual identity blends **sleek, high-attitude sci-fi hardware** (think *Borderlands*' Maliwan, Hyperion, and Atlas energy-tech styling) with **Synthwave / Outrun highway vibes**:

- **Setting:** An endless, elevated neon skyway cutting across a stylized retro-futuristic megacity under a perpetual sunset / synth-grid horizon.
- **Visual Language:**
  - Deep midnight indigo, twilight violet, and warm sunset gradients as the backdrop so foreground bullets, rarity beams, and damage numbers pop with razor-sharp contrast.
  - Scrolling perspective highway gridlines, holographic billboards, glowing laser gates, and chrome-trimmed sci-fi enemies.
  - Bold silhouettes and crisp outlines (cel-shaded / stylized vector energy) tuned for fast readability on a vertical mobile screen.
- **Tone:** Punchy, confident, slightly cheeky arcade sci-fi—celebrating ridiculous gun builds and huge crit fountains without taking itself too seriously.
- **Audio & Juice Direction:**
  - Driving outrun/synthwave beat that subtly ramps intensity during vaults, elites, and boss encounters.
  - Tactile sci-fi foley (plasma snaps, railgun cracks, shield shatters) paired with pitch-escalating crit chimes and loot-drop stingers.

---

## 3. Core Design Pillars

1. **One-Thumb Mobile Ergonomics, Real Tactical Depth**
   - Portrait orientation, smooth horizontal drag-to-slide, automatic vertical firing.
   - Zero clutter: every lane event (enemy wave, gate, crate, hazard) is legible in half a second.
2. **Meaningful DPS Triage (Bullet Allocation)**
   - **Flip-Gates:** Hostile red gates start negative and tick upward into green positive buffs as you pump bullets into them.
   - **Armored Loot Piñatas / Vault Crates:** High-HP rarity chests rolling down the lane—greedy players risk letting the horde close in to crack them open in time.
   - **Lane Hazards & Cover:** Explosive barrels for chain clears, shield barriers protecting juicy crates behind them, and split-lane forks forcing build commitments.
   - **Overclock Banners *(Later Phase)*:** Shooting an already-unlocked banner past its threshold to bump its reward up by **one tier max** (e.g., Rare → Epic), keeping the risk/reward readable and bounded.
3. **Hybrid Squad: Scalable Pack + 4 Specialized Class Slots**
   - Combines the classic lizard-brain satisfaction of growing a large **Trooper Pack** (`+5`, `x2`) with **4 fixed Specialized Class Slots** (2 flanking Wingmen + 2 hovering Orbital Drones) so every run blends big-number crowd growth with meaningful tactical roles.
   - Exact pack size curves and visual condensation rules will be tuned via hands-on playtesting.
4. **Looter-Shooter Dopamine in a Roguelite Wrapper**
   - **Per-run build crafting:** Randomized weapon drops, color-coded loot tiers, punchy affixes, and escalating crit/overcrit damage numbers every run (*elemental damage types deferred to a later phase to keep early scope crisp*).
   - **Roguelite structure:** Fresh builds each run (3–5 minute bite-sized sessions) backed by snappy between-run meta-progression—no bloated inventory micromanagement or pay-to-win walls.

---

## 4. Design Document Map

- [x] `core-loop.md` — Controls, bullet allocation (Flip-Gates/crates/hazards), attrition + Hero HP, per-node combat pacing, enemies, and bosses.
- [x] `loot-and-rpg.md` — Hybrid squad (Trooper Pack + 4 Class Slots), mobile loot flow, rarity tiers, weapon archetypes, affixes, damage numbers, and Phase 3 Elements link.
- [x] `progression.md` — **Phase 2 Design Spec:** Neon GPS route map (7 node types), fresh-pack-per-node + persistent loadout model, depth-scaled rarity curves, Neon Garage meta-progression, Overclock Banners, and expansion weapons *(Shipped; expanded in `phase-3-systems.md`)*.
- [x] `phase-3-systems.md` — **Phase 3 Design Spec:** Elemental system & 4 Signature Combos, fixed Weapon Manufacturers, Glitched/Cursed tier, reactive Augments/Relics, Unified Build & Career Dossier, 3-Act *Solar Vault* Campaign, 6 Runners, Overdrive Heat `0→10`, and Milestone Contracts.
- [x] `../epics/phase-1-core-prototype.md` — **Phase 1 Implementation Epic** *(Implemented)*
- [x] `../epics/phase-2-progression-and-map.md` — **Phase 2 Implementation Epic** (`P2-1` through `P2-8`) *(Implemented)*
- [x] `../epics/phase-3-depth-and-campaign.md` — **Phase 3 Implementation Epic** (`P3-1` through `P3-12`, Milestones `G–J`) *(Active)*
- [x] `phase-3-backlog.md` — Graduated Phase 3 planning archive.
- [x] `visual-identity-and-vfx.md` — **Phase 4 Art & VFX Style Guide:** Top-down 2.5D camera/linework rules, 4-tier visual readability hierarchy, locked element/weapon palettes, Core-vs-Rim tinting, and PixiJS v8 atlas pipeline.
- [x] `../epics/phase-4-pixijs-migration-and-visual-plan.md` — **Phase 4 PixiJS/WebGL Migration & Visual Overhaul Epic** *(Implemented)*
- [ ] `phase-4-backlog.md` — Deferred Phase 4+ ideas (Daily Runs & seeded challenges, shareable build codes, per-Act adaptive synthwave BGM).
