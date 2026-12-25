# Core Gameplay Loop & Combat Encounters

> **Status:** Living Design Doc
> **Context:** Governs moment-to-moment highway combat inside each node of the broader branching route map (see `progression.md`).

---

## 1. Controls & Feel (Mobile-First)

- **Orientation:** Portrait mode, built for effortless one-thumb play.
- **Movement:** Smooth horizontal drag/slide across the highway width; responsive 1:1 tracking with subtle banking/lean animation on the Hero and Squad.
- **Firing:** Automatic vertical firing whenever enemies, gates, crates, or hazards are ahead—keeping player brainpower 100% focused on **positioning and bullet allocation**.
- **Highway Presentation:** Scrolling neon grid skyway with strong lane readability so oncoming hazards, gate numbers, and rarity beams register in under half a second.

---

## 2. Core Tactical Tension: Bullet Allocation (DPS Triage)

Every bullet fired downrange is a trade-off between immediate survival and power scaling:

1. **Flip-Gates (Hostile → Beneficial):**
   - Gates start negative/red (e.g., `-5 Troopers`, `-15% Fire Rate`) or neutral, and tick upward into glowing green buffs (`+5 Troopers`, `+20% Crit`, `x2 Squad`) as you pump bullets into them.
   - Creates classic push-your-luck tension: do you commit 2 seconds of fire to flip a huge multiplier gate while enemies close in?
2. **Armored Loot Crates & Vault Piñatas:**
   - High-HP rarity chests rolling down one side of the highway.
   - Cracking them before they scroll past your line drops instant weapons/scrap or triggers a **Synth-Terminal Draft**; letting them pass forfeits the loot.
3. **Lane Hazards, Cover & Forks:**
   - **Explosive Barrels:** Shoot early to chain-detonate surrounding lanes; ignore them and they damage your squad on contact.
   - **Shield Barriers / Cover:** Block non-piercing shots from reaching juicy crates behind them (rewarding positioning or piercing weapons like the Volt Rail-Lance).
   - **Split-Lane Forks:** Mutually exclusive left/right lane choices (e.g., *Trooper Gate* on the left vs. *Epic Weapon Crate* on the right) forcing quick build decisions.
4. **Overclock Banners *(Later Phase)*:**
   - Shooting an already-unlocked banner past its threshold bumps its reward tier up by **+1 tier maximum** (e.g., Rare → Epic).

---

## 3. Health, Squad Attrition & Loss Condition

A two-layer survival system makes every mistake hurt without feeling cheap:

1. **Trooper Pack as Firepower *and* Ablative Buffer:**
   - Enemies or unflipped red penalty gates colliding with your formation shave off **Troopers** first.
   - Losing Troopers immediately lowers your pack DPS—creating dramatic snowball risk if you play too greedily.
2. **Hero Shield / HP Bar:**
   - Your **Hero** (and 4 Specialized Class Slots) are backed by a dedicated **Hero HP / Shield pool**.
   - Once your Trooper Pack is depleted (or when heavy attacks/boss lasers strike your Hero directly), your Hero takes HP/Shield damage.
   - Reaching **0 Hero HP** ends the run.
   - Between route nodes (or via Rest Stops / perks), Hero Shield can recharge or HP can be repaired.

---

## 4. Zone Combat Pacing (Per-Node Encounter)

Because runs play across a branching **Slay the Spire-style route map**, individual highway combat zones stay crisp and punchy (~60–120 seconds per combat node, longer for Boss Interchanges):

- **Opening Beat (0:00–0:20):** Light fodder wave + an immediate Flip-Gate or Crate pair to establish momentum.
- **Mid-Zone Escalation (0:20–0:60):** Split-lane choices, Barrier Bruisers screening crates, explosive barrels, and surprise Loot-Speeders.
- **Zone Climax (0:60–1:30):** Dense surge or Mini-Boss wave; clearing the zone opens the node's reward (Synth-Terminal 3-Card Draft, Weapon Drop, or Scrap payout) and returns you to the **Highway Route Map**.

---

## 5. Enemy Archetypes

Designed around distinct neon silhouettes and counter-play:

| Archetype | Behavior / Role | Counter-Play / Weapon Synergy |
| :--- | :--- | :--- |
| **Swarm Runners** | Fast, low-HP synth-drones rushing in tight packs. **Lane-locked**: they never drift toward the squad. On reaching the Defense Line they dig in and keep attacking until killed (melee if you're in their lane, ranged breach zaps if you're not). Small pickets also screen power-up lanes. | Big Trooper Packs, Prism Scattergun, Gyro-Rockets; slide into their lane to clear them |
| **Barrier Bruisers** | Heavy frontline mechs with energy shields that soak fire and screen crates behind them. **Lane-locked**, digs in like Swarm Runners. | Volt Rail-Lance (pierce), Breacher Mech, positioning |
| **Bomb-Bots / Volatile Barrels** | Explosive hazards rolling down lanes; Bomb-Bots home in on the squad near the bottom | Shoot early for chain clears; avoid colliding |
| **Lane Snipers / Laser Turrets** | Pause mid-highway and project a bright neon telegraph beam down a lane, then slide to your lane and re-fire until destroyed | Forces players to slide out of greedy crate-camping spots |
| **Outrun Loot-Speeder** | Rare sleek neon sports car drifting *horizontally* across the highway | Track & melt before it exits off-screen for a **Loot Fountain** |

> Movement rule: only Bomb-Bots, Lane Snipers, Loot-Speeders, the Mini-Boss, and the Sector Boss may cross lanes. Standard mobs stay in their spawn lane.
>
> **Enemy Levels & Density-First Scaling:** Hostiles scale with explicit **Enemy Levels** (`LV.1–10` in Sector 1, `LV.11–20+` in Overdrive Sector 2+) and visual threat tiers (*Standard → Armored → Overcharged → Apex*). Enemy HP follows deterministic per-level curves (zero hidden `teamDps` rubber-banding) tuned so Swarm Runners stay fast and poppable while combat intensity escalates through larger wave packs, faster cadence, power-lane pickets, and dual-lane surges at mid/late depth.

---

## 6. Sector Boss Interchanges

At the end of each map zone/act, the highway shifts into **Overdrive Lock** for a multi-phase boss encounter:

- **Format:** A massive multi-part sci-fi vehicle/construct spans the upper highway (e.g., an **Outrun War-Rig** or **Corporate Hover-Carrier**).
- **Mechanics:**
  - **Destructible Turrets / Armor Plates:** Break subsystems to disable attacks and open up damage windows.
  - **Telegraphed Lane Attacks:** Sweeping neon lasers, missile salvos, or rolling mines that require active sliding.
  - **Exposed Crit Cores:** Glowing weak points that unleash cascading yellow/orange damage numbers when targeted.
  - **Mid-Boss Supply Drops:** Occasional Flip-Gates or ammo pods drop during the fight so players still face DPS triage (*shoot the boss vs. grab reinforcements*).
