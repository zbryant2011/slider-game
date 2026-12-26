import { DRONE_CONFIGS, DRONE_IDS, WINGMAN_CONFIGS, WINGMAN_IDS } from './classes';
import { GLITCH_AUGMENTS } from './glitch';
import { getHeatEffects } from './heat';
import { applyPassiveAugmentStats } from '../campaign';
import {
  AUTO_SCRAP_DPS_DROP_THRESHOLD,
  bumpRarity,
  computeWeaponDps,
  corruptWeaponToGlitched,
  generateWeapon,
  getActiveAugmentPool,
  RARITY_TABLE,
  tuneUpWeapon,
  upgradeWeaponRarity,
} from '../loot';
import type { CampaignRunState, PassiveAugment } from '../types';

export interface GlitchChoice {
  label: string;
  gainText: string;
  costText: string;
  detail: string;
  riskTone: 'upgrade' | 'tradeoff' | 'gamble' | 'safe';
  scrapCost?: number;
}

export interface GlitchSignalEvent {
  id: string;
  icon: string;
  accentColor: string;
  category: string;
  title: string;
  description: string;
  isGlitchedEvent?: boolean;
  choices: GlitchChoice[];
}

export interface GlitchResolution {
  title: string;
  icon: string;
  outcomeText: string;
  color: string;
  statChips: string[];
}

export const GLITCH_SIGNAL_EVENTS: GlitchSignalEvent[] = [
  {
    id: 'black_market_overclock',
    icon: '⚡',
    accentColor: '#e879f9',
    category: 'CHROME SURGEON',
    title: 'Black-Market Overclock',
    description:
      'A flickering chrome surgeon leans across a glowing workbench. "Slide your rig under the plasma welder — I can wake up its hidden coils."',
    choices: [
      {
        label: 'Overclock Primary Weapon',
        gainText: '+1 RARITY / +18% DPS',
        costText: '-22% HP',
        detail: 'Pushes rarity up a tier (or tunes Legendary +18% DPS).',
        riskTone: 'tradeoff',
      },
      {
        label: 'Install Reflex Barrel',
        gainText: '+15% ROF · +8% CRIT',
        costText: '-45 SCRAP',
        detail: 'Permanent firing-rate & optics tweak.',
        riskTone: 'upgrade',
        scrapCost: 45,
      },
      {
        label: 'Decline & Strip Loose Wires',
        gainText: '+55 SCRAP',
        costText: 'FREE',
        detail: 'Walk away cleanly with spare highway parts.',
        riskTone: 'safe',
      },
    ],
  },
  {
    id: 'hijacked_drop_pod',
    icon: '🛰',
    accentColor: '#38bdf8',
    category: 'ORBITAL DROP-POD',
    title: 'Hijacked Drop-Pod',
    description:
      'A smoking Hyper-Corp pod rests sideways beside the shoulder rail. Its biometric seal hums with a rare passive augment signature.',
    choices: [
      {
        label: 'Force the Bio-Lock Open',
        gainText: '65% AUGMENT + +1 BASE',
        costText: '35% -15 HP + 90 SCRAP',
        detail: 'High-value jackpot or feedback jolt with salvage.',
        riskTone: 'gamble',
      },
      {
        label: 'Extract Stabilized Core',
        gainText: '+10% DMG · +15 SHD',
        costText: 'FREE',
        detail: 'Safe military-grade hardware pulled from the nosecone.',
        riskTone: 'upgrade',
      },
      {
        label: 'Strip Outer Plating',
        gainText: '+65 SCRAP',
        costText: 'FREE',
        detail: 'Skip the electronics and cash out cleanly.',
        riskTone: 'safe',
      },
    ],
  },
  {
    id: 'rogue_merc_contract',
    icon: '🎯',
    accentColor: '#22d3ee',
    category: 'UNDERPASS CONTRACT',
    title: 'Rogue Merc Contract',
    description:
      'Off-grid specialists hail your frequency from a neon diner rooftop. "Give us a cut of your Scrap and we lock down your flanks."',
    choices: [
      {
        label: 'Hire or Upgrade Specialist',
        gainText: '+1 WINGMAN / DRONE LV',
        costText: '-75 SCRAP',
        detail: 'Recruits an open slot or promotes an active unit.',
        riskTone: 'upgrade',
        scrapCost: 75,
      },
      {
        label: 'Draft Heavy Troopers',
        gainText: '+2 BASE PACK',
        costText: '-60 SCRAP',
        detail: 'Every future node starts with 2 extra Troopers.',
        riskTone: 'upgrade',
        scrapCost: 60,
      },
      {
        label: 'Share Route Intel',
        gainText: '+35 SCRAP · +1 REROLL',
        costText: 'FREE',
        detail: 'Trade radar sweeps for credits and a Chop Shop chip.',
        riskTone: 'safe',
      },
    ],
  },
  {
    id: 'synth_bazaar_gambler',
    icon: '🎰',
    accentColor: '#fbbf24',
    category: 'SYNTH-BAZAAR',
    title: 'Synth-Bazaar Dealer',
    description:
      'A visor-clad dealer slides a matte-black weapon case across the hood. "One blind swap for a higher-tier prototype — or let me reforge yours."',
    choices: [
      {
        label: 'Blind +1 Tier Prototype Swap',
        gainText: '+1 TIER (MIN RARE)',
        costText: '-35 SCRAP · RANDOM',
        detail: 'Replaces equipped gun with a fresh higher-rarity roll.',
        riskTone: 'gamble',
        scrapCost: 35,
      },
      {
        label: 'Reforge Current Affixes',
        gainText: 'REROLL + +10% DMG',
        costText: 'FREE',
        detail: 'Keeps your favorite archetype while boosting power.',
        riskTone: 'upgrade',
      },
      {
        label: 'Take Comps & Roll Out',
        gainText: '+45 SCRAP',
        costText: 'FREE',
        detail: 'Keep your loadout untouched.',
        riskTone: 'safe',
      },
    ],
  },
  {
    id: 'capacitor_shrine',
    icon: '🔮',
    accentColor: '#c084fc',
    category: 'HIGH-VOLTAGE SHRINE',
    title: 'Capacitor Shrine',
    description:
      'An ancient highway transformer hums with blinding violet arcs. You can channel the surge into optics, shields, or coolant lines.',
    choices: [
      {
        label: 'Absorb Overcrit Surge',
        gainText: '+18% CRIT CHANCE',
        costText: '-16 HP',
        detail: 'Permanent push toward yellow >100% Overcrits.',
        riskTone: 'tradeoff',
      },
      {
        label: 'Overcharge Shield Array',
        gainText: '+30 MAX SHD · +15% HP',
        costText: 'FREE',
        detail: 'Expands shield capacity and patches hull plating.',
        riskTone: 'upgrade',
      },
      {
        label: 'Drain Coolant Into Hull',
        gainText: '+35% MAX HP HEAL',
        costText: 'FREE',
        detail: 'Pure emergency recovery before tough segments.',
        riskTone: 'safe',
      },
    ],
  },
  {
    id: 'armory_blueprint_terminal',
    icon: '🧬',
    accentColor: '#22c55e',
    category: 'PROTOTYPE LAB',
    title: 'Blueprint Terminal',
    description:
      'An unlocked R&D kiosk displays three uncompiled weapons firmware patches. One download slot remains before the terminal locks down.',
    choices: [
      {
        label: 'Compile Pierce Firmware',
        gainText: '+1 HERO PIERCE',
        costText: '-10 HP',
        detail: 'Hero shots punch through an extra enemy or shield.',
        riskTone: 'tradeoff',
      },
      {
        label: 'Cluster Micro-Warheads',
        gainText: '+22 BLAST RADIUS',
        costText: '-35 SCRAP',
        detail: 'Adds permanent AoE splash radius to Hero hits.',
        riskTone: 'upgrade',
        scrapCost: 35,
      },
      {
        label: 'Download Salvage Manifest',
        gainText: '+10% LUCK · +40 SCRAP',
        costText: 'FREE',
        detail: 'Improves future rarity rolls and boosts Scrap.',
        riskTone: 'safe',
      },
    ],
  },
  {
    id: 'midnight_syndicate_auction',
    icon: '💎',
    accentColor: '#fb923c',
    category: 'SYNDICATE AUCTION',
    title: 'Midnight Auction',
    description:
      'A gold-trimmed fixer pops open a glowing briefcase under an overpass. "Quick bid before the drones scan us — winner takes experimental tech."',
    choices: [
      {
        label: 'Buy Sealed Augment Crate',
        gainText: 'UNOWNED AUGMENT',
        costText: '-65 SCRAP',
        detail: 'Guaranteed new passive augment immediately installed.',
        riskTone: 'upgrade',
        scrapCost: 65,
      },
      {
        label: 'Trade Armor for Firepower',
        gainText: '+22% DMG · +12% CRIT',
        costText: '-15 MAX HP',
        detail: 'Strips non-essential plating to feed gun output.',
        riskTone: 'tradeoff',
      },
      {
        label: "Take Watcher's Cut",
        gainText: '+65 SCRAP',
        costText: 'FREE',
        detail: 'Pass on the lot and pocket the hush payout.',
        riskTone: 'safe',
      },
    ],
  },
  {
    id: 'unstable_synth_core',
    icon: '💠',
    accentColor: '#ff7b00',
    category: 'META-CORE CACHE',
    title: 'Unstable Synth-Core',
    description:
      'A pulsing orange power cell sits half-buried in cracked asphalt — raw Garage meta-fuel humming with weapon-grade voltage.',
    choices: [
      {
        label: 'Siphon Meta-Currency',
        gainText: '+25 SYNTH-CORES',
        costText: '-15% HP',
        detail: 'Permanent currency banked for the Neon Garage.',
        riskTone: 'tradeoff',
      },
      {
        label: 'Channel Into Equipped Gun',
        gainText: '+15% WEAPON DPS',
        costText: 'FREE',
        detail: 'Clean permanent tune-up on your active weapon.',
        riskTone: 'upgrade',
      },
      {
        label: 'Sell Stabilized Cell',
        gainText: '+75 SCRAP',
        costText: 'FREE',
        detail: 'Cash out big before the next Chop Shop.',
        riskTone: 'safe',
      },
    ],
  },
  {
    id: 'back_alley_drone_tech',
    icon: '🛠',
    accentColor: '#38bdf8',
    category: 'CIRCUIT CLINIC',
    title: 'Back-Alley Drone Tech',
    description:
      'A grease-stained hacker waves a hovering soldering arm. "Let me overclock your escorts or retune your autoloaders and radar."',
    choices: [
      {
        label: 'Overclock Random Class Slot',
        gainText: '+1 LV / RECRUIT SLOT',
        costText: '-65 SCRAP',
        detail: 'Pushes a Wingman or Drone closer to Lv.3 Overdrive.',
        riskTone: 'upgrade',
        scrapCost: 65,
      },
      {
        label: 'Install Auto-Loader Servo',
        gainText: '+12% ROF · +15% SCRAP',
        costText: 'FREE',
        detail: 'Balanced throughput and economy boost.',
        riskTone: 'upgrade',
      },
      {
        label: 'Tune Loot Radar',
        gainText: '+12% LUCK · +20% SCRAP',
        costText: 'FREE',
        detail: 'Maximizes rarity odds & Scrap payouts.',
        riskTone: 'safe',
      },
    ],
  },
  {
    id: 'outlaw_convoy_cache',
    icon: '🔥',
    accentColor: '#f43f8e',
    category: 'SMUGGLER STASH',
    title: 'Outlaw Convoy Cache',
    description:
      'An unmarked trailer sits cooling behind a shattered guardrail. Half the lock is already burnt off — choose how to salvage the cargo.',
    choices: [
      {
        label: 'Crack Contraband Trunk',
        gainText: '70% UNIT / BASE + CRIT',
        costText: '30% -12 HP + 55 SCRAP',
        detail: 'Risk a flashbang trap for a major squad upgrade.',
        riskTone: 'gamble',
      },
      {
        label: 'Bolt On Reactive Bulkhead',
        gainText: '+25 MAX HP · +20 SHD',
        costText: 'FREE',
        detail: 'Instantly heals +25 HP and boosts survivability.',
        riskTone: 'upgrade',
      },
      {
        label: 'Pocket Loose Credits',
        gainText: '+55 SCRAP',
        costText: 'FREE',
        detail: 'Grab the cash tray cleanly and move on.',
        riskTone: 'safe',
      },
    ],
  },
  // --- Phase 3 Glitched Crimson Signal Events (P3-4) ---
  {
    id: 'crimson_signal_spike',
    icon: '▓',
    accentColor: '#ff1e56',
    category: 'GLITCH CRIMSON',
    title: 'Crimson Signal Spike',
    isGlitchedEvent: true,
    description:
      'Your weapon bus snaps with crimson-cyan static. A rogue protocol offers to rewrite your trigger firmware into an unstable prototype.',
    choices: [
      {
        label: 'Corrupt Equipped Weapon',
        gainText: 'GLITCHED + QUIRK +15% DPS',
        costText: '-18% HP',
        detail: 'Keeps your archetype & element while attaching a wild Glitched Quirk.',
        riskTone: 'tradeoff',
      },
      {
        label: 'Pull Random Glitched Drop',
        gainText: 'NEW GLITCHED WEAPON',
        costText: '-50 SCRAP',
        detail: 'Downloads a fresh Glitch Crimson firearm directly into your hands.',
        riskTone: 'gamble',
        scrapCost: 50,
      },
      {
        label: 'Quarantine & Bank Chips',
        gainText: '+1 BANISH CHIP · +40 SCRAP',
        costText: 'FREE',
        detail: 'Purge the signal safely and keep spare draft utility.',
        riskTone: 'safe',
      },
    ],
  },
  {
    id: 'corrupted_armory_cache',
    icon: '☠',
    accentColor: '#ff1e56',
    category: 'GLITCH CRIMSON',
    title: 'Corrupted Armory Cache',
    isGlitchedEvent: true,
    description:
      'A quarantined vault glows arterial red behind fractured glass. Inside sits a cursed passive module humming beside cyan static coils.',
    choices: [
      {
        label: 'Install Glitched Augment',
        gainText: 'GLITCHED AUGMENT',
        costText: '-15 HP',
        detail: 'Grants a build-warping Glitch Crimson passive augment immediately.',
        riskTone: 'tradeoff',
      },
      {
        label: 'Siphon Volatile Scrap',
        gainText: '+95 SCRAP · +1 REROLL',
        costText: 'FREE',
        detail: 'Melt the vault casing and haul out clean credits.',
        riskTone: 'upgrade',
      },
      {
        label: 'Leave It Sealed',
        gainText: '+15% MAX HP HEAL',
        costText: 'FREE',
        detail: 'Patch minor hull faults and cruise onward.',
        riskTone: 'safe',
      },
    ],
  },
  {
    id: 'black_ice_implant',
    icon: '🧬',
    accentColor: '#ff1e56',
    category: 'GLITCH CRIMSON',
    title: 'Black-Ice Implant',
    isGlitchedEvent: true,
    description:
      'An illicit netrunner floats a crimson neural spline through the window. "One splice wakes your guns up — just ignore the flicker."',
    choices: [
      {
        label: 'Splice Cursed Augment',
        gainText: 'GLITCHED AUGMENT + 50 SCRAP',
        costText: '-12 MAX HP',
        detail: 'Installs a random unowned Glitched Augment with a bonus scrap kickback.',
        riskTone: 'gamble',
      },
      {
        label: 'Overclock Element Coils',
        gainText: '+20% DMG · +10% CRIT',
        costText: '-40 SCRAP',
        detail: 'Cleanly bridges your capacitor array without glitch corruption.',
        riskTone: 'upgrade',
        scrapCost: 40,
      },
      {
        label: 'Dump Telemetry',
        gainText: '+1 BANISH · +1 REROLL',
        costText: 'FREE',
        detail: 'Walk away with full draft and shop control chips.',
        riskTone: 'safe',
      },
    ],
  },
  {
    id: 'glitch_market_broker',
    icon: '◈',
    accentColor: '#ff1e56',
    category: 'GLITCH CRIMSON',
    title: 'Glitch Market Broker',
    isGlitchedEvent: true,
    description:
      'A hooded broker flickers across all three lanes at once. "Give me a little hull integrity and I hand you contraband no factory builds."',
    choices: [
      {
        label: 'Buy Glitched Weapon',
        gainText: 'GLITCHED WEAPON',
        costText: '-65 SCRAP',
        detail: 'Equips a high-roll Glitched gun with 2 affixes, 100% element & Quirk.',
        riskTone: 'upgrade',
        scrapCost: 65,
      },
      {
        label: 'Corrupt Current Gun + Aug',
        gainText: 'CORRUPT GUN + AUGMENT',
        costText: '-24% HP',
        detail: 'Maximum chaos: corrupts your active weapon AND installs a random Glitched Augment.',
        riskTone: 'gamble',
      },
      {
        label: 'Take Hush Money',
        gainText: '+75 SCRAP',
        costText: 'FREE',
        detail: 'Forget you ever saw the crimson van.',
        riskTone: 'safe',
      },
    ],
  },
];

export function pickGlitchEvent(seenIds?: string[], heatLevel = 0): GlitchSignalEvent {
  const seen = new Set(seenIds ?? []);
  const glitchChance = Math.min(0.65, 0.35 + getHeatEffects(heatLevel).glitchEventBonus);
  const wantGlitched = Math.random() < glitchChance;
  const typed = GLITCH_SIGNAL_EVENTS.filter((e) => Boolean(e.isGlitchedEvent) === wantGlitched);
  const unseenTyped = typed.filter((e) => !seen.has(e.id));
  if (unseenTyped.length > 0) {
    return unseenTyped[Math.floor(Math.random() * unseenTyped.length)];
  }
  const unseen = GLITCH_SIGNAL_EVENTS.filter((e) => !seen.has(e.id));
  const pool = unseen.length > 0 ? unseen : GLITCH_SIGNAL_EVENTS;
  return pool[Math.floor(Math.random() * pool.length)];
}

function addRandomUnitOrUpgrade(campaign: CampaignRunState): { text: string; chip: string } {
  const upgradableW = campaign.wingmen.filter((w) => w.level < 3);
  const upgradableD = campaign.drones.filter((d) => d.level < 3);
  const unownedW =
    campaign.wingmen.length < 2
      ? WINGMAN_IDS.filter((id) => !campaign.wingmen.some((w) => w.id === id))
      : [];
  const unownedD =
    campaign.drones.length < 2
      ? DRONE_IDS.filter((id) => !campaign.drones.some((d) => d.id === id))
      : [];

  if (unownedW.length > 0 && (unownedD.length === 0 || Math.random() < 0.5)) {
    const id = unownedW[Math.floor(Math.random() * unownedW.length)];
    const side: 'left' | 'right' = campaign.wingmen.some((w) => w.side === 'left') ? 'right' : 'left';
    campaign.wingmen.push({ id, level: 1, side });
    return {
      text: `Recruited ${WINGMAN_CONFIGS[id].name} Lv.1`,
      chip: `+${WINGMAN_CONFIGS[id].shortName} LV.1`,
    };
  }
  if (unownedD.length > 0) {
    const id = unownedD[Math.floor(Math.random() * unownedD.length)];
    const slotIndex: 0 | 1 = campaign.drones.some((d) => d.slotIndex === 0) ? 1 : 0;
    campaign.drones.push({ id, level: 1, slotIndex });
    return {
      text: `Deployed ${DRONE_CONFIGS[id].name} Lv.1`,
      chip: `+${DRONE_CONFIGS[id].shortName} LV.1`,
    };
  }
  if (upgradableW.length > 0) {
    const slot = upgradableW[Math.floor(Math.random() * upgradableW.length)];
    slot.level = (slot.level + 1) as 2 | 3;
    return {
      text: `Upgraded ${WINGMAN_CONFIGS[slot.id].name} → Lv.${slot.level}`,
      chip: `${WINGMAN_CONFIGS[slot.id].shortName} LV.${slot.level}`,
    };
  }
  if (upgradableD.length > 0) {
    const slot = upgradableD[Math.floor(Math.random() * upgradableD.length)];
    slot.level = (slot.level + 1) as 2 | 3;
    return {
      text: `Upgraded ${DRONE_CONFIGS[slot.id].name} → Lv.${slot.level}`,
      chip: `${DRONE_CONFIGS[slot.id].shortName} LV.${slot.level}`,
    };
  }
  campaign.runScrap += 95;
  campaign.totals.scrapEarned += 95;
  return {
    text: 'All 4 slots maxed at Lv.3 — refunded +95 Scrap',
    chip: '+95 SCRAP',
  };
}

function grantRandomAugment(campaign: CampaignRunState): { title: string; color: string } {
  const augPool = getActiveAugmentPool();
  const candidates = augPool.filter((a) => !campaign.augmentIds.includes(a.id));
  const pool = candidates.length > 0 ? candidates : augPool;
  const aug = pool[Math.floor(Math.random() * pool.length)];
  const { healHp, baseTrooperAdd } = applyPassiveAugmentStats(campaign.mods, aug.id);
  campaign.heroMaxHp = campaign.mods.heroMaxHp;
  campaign.heroMaxShield = campaign.mods.heroMaxShield;
  if (baseTrooperAdd > 0) campaign.baseStartingTroopers += baseTrooperAdd;
  if (healHp > 0) campaign.heroHp = Math.min(campaign.heroMaxHp, campaign.heroHp + healHp);
  if (!campaign.augmentIds.includes(aug.id)) campaign.augmentIds.push(aug.id);
  return { title: aug.title, color: RARITY_TABLE[aug.rarity].color };
}

function grantRandomGlitchedAugment(campaign: CampaignRunState): PassiveAugment {
  const candidates = GLITCH_AUGMENTS.filter((a) => !campaign.augmentIds.includes(a.id));
  const pool = candidates.length > 0 ? candidates : GLITCH_AUGMENTS;
  const aug = pool[Math.floor(Math.random() * pool.length)];
  const { healHp, baseTrooperAdd } = applyPassiveAugmentStats(campaign.mods, aug.id);
  campaign.heroMaxHp = campaign.mods.heroMaxHp;
  campaign.heroMaxShield = campaign.mods.heroMaxShield;
  if (baseTrooperAdd > 0) campaign.baseStartingTroopers += baseTrooperAdd;
  if (healHp > 0) campaign.heroHp = Math.min(campaign.heroMaxHp, campaign.heroHp + healHp);
  if (!campaign.augmentIds.includes(aug.id)) campaign.augmentIds.push(aug.id);
  return aug;
}

function boostWeaponDps(campaign: CampaignRunState, pct: number): { prevDps: number; nextDps: number } {
  const prevDps = Math.round(campaign.weapon.dps);
  campaign.weapon = {
    ...campaign.weapon,
    damage: Math.round(campaign.weapon.damage * (1 + pct) * 10) / 10,
    dps: Math.round(campaign.weapon.dps * (1 + pct)),
  };
  return { prevDps, nextDps: Math.round(campaign.weapon.dps) };
}

export function resolveGlitchChoice(
  campaign: CampaignRunState,
  eventId: string,
  choiceIdx: number
): GlitchResolution {
  switch (eventId) {
    case 'black_market_overclock':
      if (choiceIdx === 0) {
        const prevDps = Math.round(campaign.weapon.dps);
        const loss = Math.max(1, Math.round(campaign.heroHp * 0.22));
        campaign.heroHp = Math.max(1, campaign.heroHp - loss);
        if (campaign.weapon.rarity === 'legendary') {
          boostWeaponDps(campaign, 0.18);
          return {
            title: 'OVERCLOCK TUNED!',
            icon: '⚡',
            outcomeText: `Already Legendary — surgeon squeezed +18% raw output out of ${campaign.weapon.name}.`,
            color: '#ff7b00',
            statChips: [`DPS ${prevDps} → ${Math.round(campaign.weapon.dps)}`, `HP -${loss}`],
          };
        }
        campaign.weapon = upgradeWeaponRarity(campaign.weapon);
        return {
          title: 'OVERCLOCK COMPLETE!',
          icon: '⚡',
          outcomeText: `Upgraded to ${RARITY_TABLE[campaign.weapon.rarity].label} ${campaign.weapon.name}.`,
          color: RARITY_TABLE[campaign.weapon.rarity].color,
          statChips: [
            RARITY_TABLE[campaign.weapon.rarity].label,
            `DPS ${prevDps} → ${Math.round(campaign.weapon.dps)}`,
            `HP -${loss}`,
          ],
        };
      }
      if (choiceIdx === 1 && campaign.runScrap >= 45) {
        campaign.runScrap -= 45;
        campaign.mods.fireRateMult = Number((campaign.mods.fireRateMult + 0.15).toFixed(2));
        campaign.mods.critChanceAdd = Number((campaign.mods.critChanceAdd + 0.08).toFixed(2));
        return {
          title: 'REFLEX BARREL FITTED',
          icon: '🔧',
          outcomeText: 'Your primary rig cycles faster with razor-tight optics.',
          color: '#22d3ee',
          statChips: ['+15% ROF', '+8% CRIT', '-45 SCRAP'],
        };
      }
      campaign.runScrap += 55;
      campaign.totals.scrapEarned += 55;
      return {
        title: 'WIRES SALVAGED',
        icon: '⚙',
        outcomeText: 'Passed on the procedure and stripped +55 Run Scrap from spare harnesses.',
        color: '#fb923c',
        statChips: ['+55 SCRAP'],
      };

    case 'hijacked_drop_pod':
      if (choiceIdx === 0) {
        if (Math.random() < 0.65) {
          const aug = grantRandomAugment(campaign);
          campaign.baseStartingTroopers += 1;
          return {
            title: 'JACKPOT DROP-POD!',
            icon: '🛰',
            outcomeText: `Lock popped clean! Installed ${aug.title} and recruited an extra base Trooper.`,
            color: aug.color,
            statChips: [aug.title, '+1 BASE PACK'],
          };
        }
        const dmg = Math.min(campaign.heroHp - 1, 15);
        campaign.heroHp = Math.max(1, campaign.heroHp - dmg);
        campaign.runScrap += 90;
        campaign.totals.scrapEarned += 90;
        return {
          title: 'FEEDBACK JOLT — RICH SCRAP',
          icon: '⚡',
          outcomeText: 'Security coil bit your hull, then blew open a fat corporate credit tray.',
          color: '#fbbf24',
          statChips: ['+90 SCRAP', `HP -${dmg}`],
        };
      }
      if (choiceIdx === 1) {
        campaign.mods.damageMult = Number((campaign.mods.damageMult + 0.1).toFixed(2));
        campaign.heroMaxShield += 15;
        campaign.mods.heroMaxShield = campaign.heroMaxShield;
        return {
          title: 'CORE EXTRACTED',
          icon: '🛡',
          outcomeText: 'Cleanly slotted the pod capacitor into your chassis and weapon bus.',
          color: '#38bdf8',
          statChips: ['+10% DMG', '+15 MAX SHD'],
        };
      }
      campaign.runScrap += 65;
      campaign.totals.scrapEarned += 65;
      return {
        title: 'CLEAN SALVAGE',
        icon: '⚙',
        outcomeText: 'Stripped outer armor panels cleanly for +65 Run Scrap.',
        color: '#fb923c',
        statChips: ['+65 SCRAP'],
      };

    case 'rogue_merc_contract':
      if (choiceIdx === 0 && campaign.runScrap >= 75) {
        campaign.runScrap -= 75;
        const unit = addRandomUnitOrUpgrade(campaign);
        return {
          title: 'CONTRACT SIGNED',
          icon: '🎯',
          outcomeText: `${unit.text}. Ready to deploy next combat node.`,
          color: '#22d3ee',
          statChips: [unit.chip, '-75 SCRAP'],
        };
      }
      if (choiceIdx === 1 && campaign.runScrap >= 60) {
        campaign.runScrap -= 60;
        campaign.baseStartingTroopers += 2;
        return {
          title: 'SQUAD REINFORCED',
          icon: '👥',
          outcomeText: `Base Starting Troopers permanently expanded to x${campaign.baseStartingTroopers}.`,
          color: '#22c55e',
          statChips: ['+2 BASE PACK', `BASE x${campaign.baseStartingTroopers}`, '-60 SCRAP'],
        };
      }
      campaign.runScrap += 35;
      campaign.totals.scrapEarned += 35;
      campaign.rerollCharges += 1;
      return {
        title: 'INTEL TRADED',
        icon: '📡',
        outcomeText: 'Traded highway scans for Scrap and a free Chop Shop Reroll Chip.',
        color: '#fbbf24',
        statChips: ['+35 SCRAP', '+1 REROLL CHIP'],
      };

    case 'synth_bazaar_gambler':
      if (choiceIdx === 0 && campaign.runScrap >= 35) {
        campaign.runScrap -= 35;
        const nextRarity =
          campaign.weapon.rarity === 'common'
            ? 'rare'
            : bumpRarity(campaign.weapon.rarity, 1);
        const prevDps = Math.round(campaign.weapon.dps);
        const minDps = Math.round(campaign.weapon.dps * (1 - AUTO_SCRAP_DPS_DROP_THRESHOLD));
        const rolled = generateWeapon({
          depth: campaign.depth,
          sector: campaign.sector,
          forcedRarity: nextRarity,
          lootLuckBonus: campaign.mods.lootLuckAdd,
        });
        if (rolled.dps < minDps && rolled.dps > 0) {
          rolled.damage = Math.round(rolled.damage * (minDps / rolled.dps) * 10) / 10;
          rolled.dps = computeWeaponDps(rolled);
        }
        campaign.weapon = rolled;
        return {
          title: 'PROTOTYPE ACQUIRED!',
          icon: '🎰',
          outcomeText: `Traded into ${RARITY_TABLE[rolled.rarity].label} ${rolled.name}.`,
          color: RARITY_TABLE[rolled.rarity].color,
          statChips: [
            RARITY_TABLE[rolled.rarity].label,
            rolled.shortName.toUpperCase(),
            `DPS ${prevDps} → ${Math.round(rolled.dps)}`,
            '-35 SCRAP',
          ],
        };
      }
      if (choiceIdx === 1) {
        const prevDps = Math.round(campaign.weapon.dps);
        const { weapon, summary } = tuneUpWeapon(campaign.weapon);
        campaign.weapon = weapon;
        return {
          title: 'WEAPON REFORGED',
          icon: '🔥',
          outcomeText: `Kept your archetype and applied ${summary}.`,
          color: RARITY_TABLE[weapon.rarity].color,
          statChips: [`DPS ${prevDps} → ${Math.round(weapon.dps)}`, weapon.shortName.toUpperCase()],
        };
      }
      campaign.runScrap += 45;
      campaign.totals.scrapEarned += 45;
      return {
        title: 'COMPS POCKETED',
        icon: '⚙',
        outcomeText: 'Walked away from the hood with +45 Run Scrap.',
        color: '#fb923c',
        statChips: ['+45 SCRAP'],
      };

    case 'capacitor_shrine':
      if (choiceIdx === 0) {
        const loss = Math.min(campaign.heroHp - 1, 16);
        campaign.heroHp = Math.max(1, campaign.heroHp - loss);
        campaign.mods.critChanceAdd = Number((campaign.mods.critChanceAdd + 0.18).toFixed(2));
        return {
          title: 'OPTICS SUPERCHARGED',
          icon: '🔮',
          outcomeText: 'Every shot arcs hotter toward Overcrit territory.',
          color: '#e879f9',
          statChips: ['+18% CRIT', `HP -${loss}`],
        };
      }
      if (choiceIdx === 1) {
        const heal = Math.round(campaign.heroMaxHp * 0.15);
        campaign.heroMaxShield += 30;
        campaign.mods.heroMaxShield = campaign.heroMaxShield;
        campaign.heroHp = Math.min(campaign.heroMaxHp, campaign.heroHp + heal);
        return {
          title: 'SHIELD OVERCHARGED',
          icon: '🛡',
          outcomeText: 'Boosted Max Shield and patched hull stress fractures.',
          color: '#38bdf8',
          statChips: ['+30 MAX SHD', `+${heal} HP`],
        };
      }
      const bigHeal = Math.round(campaign.heroMaxHp * 0.35);
      campaign.heroHp = Math.min(campaign.heroMaxHp, campaign.heroHp + bigHeal);
      return {
        title: 'HULL COOLED',
        icon: '💚',
        outcomeText: 'Drained chilled coolant straight through the chassis.',
        color: '#22c55e',
        statChips: [`+${bigHeal} HP`, `HP ${Math.ceil(campaign.heroHp)}/${Math.round(campaign.heroMaxHp)}`],
      };

    case 'armory_blueprint_terminal':
      if (choiceIdx === 0) {
        const loss = Math.min(campaign.heroHp - 1, 10);
        campaign.heroHp = Math.max(1, campaign.heroHp - loss);
        campaign.mods.extraPierce += 1;
        return {
          title: 'PIERCE FIRMWARE INSTALLED',
          icon: '🧬',
          outcomeText: 'Hero projectiles now bore cleanly through an extra enemy or shield.',
          color: '#22c55e',
          statChips: ['+1 HERO PIERCE', `PIERCE +${campaign.mods.extraPierce}`, `HP -${loss}`],
        };
      }
      if (choiceIdx === 1 && campaign.runScrap >= 35) {
        campaign.runScrap -= 35;
        campaign.mods.blastRadiusAdd += 22;
        return {
          title: 'CLUSTER WARHEADS ARMED',
          icon: '💥',
          outcomeText: 'Hero shots now detonate with permanent splash damage on impact.',
          color: '#fb923c',
          statChips: ['+22 BLAST RADIUS', '-35 SCRAP'],
        };
      }
      campaign.mods.lootLuckAdd = Number((campaign.mods.lootLuckAdd + 0.1).toFixed(2));
      campaign.runScrap += 40;
      campaign.totals.scrapEarned += 40;
      return {
        title: 'MANIFEST SYNCED',
        icon: '📡',
        outcomeText: 'Tagged high-value drops along the highway corridor ahead.',
        color: '#fbbf24',
        statChips: ['+10% LUCK', '+40 SCRAP'],
      };

    case 'midnight_syndicate_auction':
      if (choiceIdx === 0 && campaign.runScrap >= 65) {
        campaign.runScrap -= 65;
        const aug = grantRandomAugment(campaign);
        return {
          title: 'AUGMENT WON!',
          icon: '💎',
          outcomeText: `Cracked the sealed crate and bolted on ${aug.title}.`,
          color: aug.color,
          statChips: [aug.title, '-65 SCRAP'],
        };
      }
      if (choiceIdx === 1) {
        const nextMax = Math.max(50, campaign.heroMaxHp - 15);
        const maxLoss = campaign.heroMaxHp - nextMax;
        campaign.heroMaxHp = nextMax;
        campaign.mods.heroMaxHp = nextMax;
        campaign.heroHp = Math.min(campaign.heroHp, nextMax);
        campaign.mods.damageMult = Number((campaign.mods.damageMult + 0.22).toFixed(2));
        campaign.mods.critChanceAdd = Number((campaign.mods.critChanceAdd + 0.12).toFixed(2));
        return {
          title: 'GLASS-CANNON TUNE',
          icon: '🔥',
          outcomeText: 'Shed bulkhead mass to route raw power straight to the barrels.',
          color: '#f43f8e',
          statChips: ['+22% DMG', '+12% CRIT', `-${maxLoss} MAX HP`],
        };
      }
      campaign.runScrap += 65;
      campaign.totals.scrapEarned += 65;
      return {
        title: 'PAYOUT COLLECTED',
        icon: '⚙',
        outcomeText: 'Watched the bidding quietly and drove off with +65 Run Scrap.',
        color: '#fb923c',
        statChips: ['+65 SCRAP'],
      };

    case 'unstable_synth_core':
      if (choiceIdx === 0) {
        const loss = Math.max(1, Math.round(campaign.heroHp * 0.15));
        campaign.heroHp = Math.max(1, campaign.heroHp - loss);
        campaign.synthCoresEarned += 25;
        return {
          title: 'SYNTH-CORES SIPHONED',
          icon: '💠',
          outcomeText: 'Banked pure Garage meta-currency for this run and future unlocks.',
          color: '#ff7b00',
          statChips: ['+25 SYNTH-CORES', `HP -${loss}`],
        };
      }
      if (choiceIdx === 1) {
        const { prevDps, nextDps } = boostWeaponDps(campaign, 0.15);
        return {
          title: 'CELL OVERLOADED',
          icon: '⚡',
          outcomeText: `Funneled raw voltage directly into ${campaign.weapon.name}.`,
          color: '#22d3ee',
          statChips: [`DPS ${prevDps} → ${nextDps}`, '+15% WEAPON DPS'],
        };
      }
      campaign.runScrap += 75;
      campaign.totals.scrapEarned += 75;
      return {
        title: 'CELL SOLD CLEAN',
        icon: '⚙',
        outcomeText: 'Stabilized the housing and traded it for +75 Run Scrap.',
        color: '#fb923c',
        statChips: ['+75 SCRAP'],
      };

    case 'back_alley_drone_tech':
      if (choiceIdx === 0 && campaign.runScrap >= 65) {
        campaign.runScrap -= 65;
        const unit = addRandomUnitOrUpgrade(campaign);
        return {
          title: 'ESCORT OVERCLOCKED',
          icon: '🛠',
          outcomeText: `${unit.text}.`,
          color: '#38bdf8',
          statChips: [unit.chip, '-65 SCRAP'],
        };
      }
      if (choiceIdx === 1) {
        campaign.mods.fireRateMult = Number((campaign.mods.fireRateMult + 0.12).toFixed(2));
        campaign.mods.scrapGainMult = Number((campaign.mods.scrapGainMult + 0.15).toFixed(2));
        return {
          title: 'AUTO-LOADER INSTALLED',
          icon: '⚡',
          outcomeText: 'Crisper cycling and automated salvage pickups enabled.',
          color: '#22d3ee',
          statChips: ['+12% ROF', '+15% SCRAP GAIN'],
        };
      }
      campaign.mods.lootLuckAdd = Number((campaign.mods.lootLuckAdd + 0.12).toFixed(2));
      campaign.mods.scrapGainMult = Number((campaign.mods.scrapGainMult + 0.2).toFixed(2));
      return {
        title: 'RADAR CALIBRATED',
        icon: '📡',
        outcomeText: 'Tuned scanners to prioritize high-rarity drops & salvage.',
        color: '#fbbf24',
        statChips: ['+12% LUCK', '+20% SCRAP GAIN'],
      };

    case 'crimson_signal_spike':
      if (choiceIdx === 0) {
        const loss = Math.max(1, Math.round(campaign.heroHp * 0.18));
        campaign.heroHp = Math.max(1, campaign.heroHp - loss);
        const prevDps = Math.round(campaign.weapon.dps);
        campaign.weapon = corruptWeaponToGlitched(campaign.weapon);
        return {
          title: 'WEAPON CORRUPTED!',
          icon: '▓',
          outcomeText: `${campaign.weapon.name} gained Quirk: ${campaign.weapon.glitchQuirkName ?? 'GLITCHED'}.`,
          color: '#ff1e56',
          statChips: [
            campaign.weapon.glitchQuirkName ?? 'GLITCHED',
            `DPS ${prevDps} → ${Math.round(campaign.weapon.dps)}`,
            `HP -${loss}`,
          ],
        };
      }
      if (choiceIdx === 1 && campaign.runScrap >= 50) {
        campaign.runScrap -= 50;
        const minDps = Math.round(campaign.weapon.dps * (1 - AUTO_SCRAP_DPS_DROP_THRESHOLD));
        const glitched = generateWeapon({
          depth: campaign.depth,
          sector: campaign.sector,
          forcedRarity: 'glitched',
          lootLuckBonus: campaign.mods.lootLuckAdd,
        });
        if (glitched.dps < minDps && glitched.dps > 0) {
          glitched.damage = Math.round(glitched.damage * (minDps / glitched.dps) * 10) / 10;
          glitched.dps = computeWeaponDps(glitched);
        }
        campaign.weapon = glitched;
        campaign.totals.weaponsLooted += 1;
        return {
          title: 'GLITCHED DROP ONLINE!',
          icon: '▓',
          outcomeText: `Equipped ${glitched.name} (${glitched.glitchQuirkName ?? 'Glitched'}).`,
          color: '#ff1e56',
          statChips: ['GLITCHED', `${Math.round(glitched.dps)} DPS`, '-50 SCRAP'],
        };
      }
      campaign.banishCharges = (campaign.banishCharges ?? 0) + 1;
      campaign.runScrap += 40;
      campaign.totals.scrapEarned += 40;
      return {
        title: 'SIGNAL QUARANTINED',
        icon: '🛡',
        outcomeText: 'Scrubbed the static and recovered a Draft Banish Chip + Scrap.',
        color: '#22d3ee',
        statChips: ['+1 BANISH CHIP', '+40 SCRAP'],
      };

    case 'corrupted_armory_cache':
      if (choiceIdx === 0) {
        const loss = Math.min(campaign.heroHp - 1, 15);
        campaign.heroHp = Math.max(1, campaign.heroHp - loss);
        const aug = grantRandomGlitchedAugment(campaign);
        return {
          title: 'CURSED AUGMENT INSTALLED',
          icon: '☠',
          outcomeText: `${aug.title}: ${aug.description}`,
          color: '#ff1e56',
          statChips: [aug.title, `HP -${loss}`],
        };
      }
      if (choiceIdx === 1) {
        campaign.runScrap += 95;
        campaign.totals.scrapEarned += 95;
        campaign.rerollCharges += 1;
        return {
          title: 'VAULT SIPHONED',
          icon: '⚙',
          outcomeText: 'Melted down the corrupted vault casing cleanly.',
          color: '#fbbf24',
          statChips: ['+95 SCRAP', '+1 REROLL CHIP'],
        };
      }
      {
        const heal = Math.round(campaign.heroMaxHp * 0.15);
        campaign.heroHp = Math.min(campaign.heroMaxHp, campaign.heroHp + heal);
        return {
          title: 'LEFT SEALED',
          icon: '💚',
          outcomeText: 'Steered around the bio-hazard seal and repaired minor hull wear.',
          color: '#22c55e',
          statChips: [`+${heal} HP`],
        };
      }

    case 'black_ice_implant':
      if (choiceIdx === 0) {
        const nextMax = Math.max(50, campaign.heroMaxHp - 12);
        const lost = campaign.heroMaxHp - nextMax;
        campaign.heroMaxHp = nextMax;
        campaign.mods.heroMaxHp = nextMax;
        campaign.heroHp = Math.min(campaign.heroHp, nextMax);
        const aug = grantRandomGlitchedAugment(campaign);
        campaign.runScrap += 50;
        campaign.totals.scrapEarned += 50;
        return {
          title: 'BLACK-ICE SPLICED',
          icon: '🧬',
          outcomeText: `Installed ${aug.title} and pocketed a neural kickback.`,
          color: '#ff1e56',
          statChips: [aug.title, '+50 SCRAP', `-${lost} MAX HP`],
        };
      }
      if (choiceIdx === 1 && campaign.runScrap >= 40) {
        campaign.runScrap -= 40;
        campaign.mods.damageMult = Number((campaign.mods.damageMult + 0.2).toFixed(2));
        campaign.mods.critChanceAdd = Number((campaign.mods.critChanceAdd + 0.1).toFixed(2));
        return {
          title: 'COILS OVERCLOCKED',
          icon: '⚡',
          outcomeText: 'Cleanly boosted weapon output and optics without glitch risk.',
          color: '#22d3ee',
          statChips: ['+20% DMG', '+10% CRIT', '-40 SCRAP'],
        };
      }
      campaign.banishCharges = (campaign.banishCharges ?? 0) + 1;
      campaign.rerollCharges += 1;
      return {
        title: 'TELEMETRY DUMPED',
        icon: '📡',
        outcomeText: 'Extracted control firmware for future Drafts and Chop Shops.',
        color: '#c084fc',
        statChips: ['+1 BANISH CHIP', '+1 REROLL CHIP'],
      };

    case 'glitch_market_broker':
      if (choiceIdx === 0 && campaign.runScrap >= 65) {
        campaign.runScrap -= 65;
        const glitched = generateWeapon({
          depth: campaign.depth,
          sector: campaign.sector,
          forcedRarity: 'glitched',
          lootLuckBonus: campaign.mods.lootLuckAdd,
        });
        campaign.weapon = glitched;
        campaign.totals.weaponsLooted += 1;
        return {
          title: 'CONTRABAND ACQUIRED!',
          icon: '◈',
          outcomeText: `Equipped ${glitched.name} (${glitched.glitchQuirkName ?? 'Glitched'}).`,
          color: '#ff1e56',
          statChips: ['GLITCHED', glitched.glitchQuirkName ?? 'QUIRK', '-65 SCRAP'],
        };
      }
      if (choiceIdx === 1) {
        const loss = Math.max(1, Math.round(campaign.heroHp * 0.24));
        campaign.heroHp = Math.max(1, campaign.heroHp - loss);
        campaign.weapon = corruptWeaponToGlitched(campaign.weapon);
        const aug = grantRandomGlitchedAugment(campaign);
        return {
          title: 'MAXIMUM GLITCH!',
          icon: '◈',
          outcomeText: `Corrupted ${campaign.weapon.shortName} AND installed ${aug.title}!`,
          color: '#ff1e56',
          statChips: [campaign.weapon.glitchQuirkName ?? 'QUIRK', aug.title, `HP -${loss}`],
        };
      }
      campaign.runScrap += 75;
      campaign.totals.scrapEarned += 75;
      return {
        title: 'HUSH MONEY TAKEN',
        icon: '⚙',
        outcomeText: 'Pocketed +75 Run Scrap and drove away cleanly.',
        color: '#fbbf24',
        statChips: ['+75 SCRAP'],
      };

    case 'outlaw_convoy_cache':
    default:
      if (choiceIdx === 0) {
        if (Math.random() < 0.7) {
          const unit = addRandomUnitOrUpgrade(campaign);
          campaign.mods.critChanceAdd = Number((campaign.mods.critChanceAdd + 0.1).toFixed(2));
          return {
            title: 'CONTRABAND JACKPOT!',
            icon: '🔥',
            outcomeText: `${unit.text} plus military crit optics.`,
            color: '#f43f8e',
            statChips: [unit.chip, '+10% CRIT'],
          };
        }
        const dmg = Math.min(campaign.heroHp - 1, 12);
        campaign.heroHp = Math.max(1, campaign.heroHp - dmg);
        campaign.runScrap += 55;
        campaign.totals.scrapEarned += 55;
        return {
          title: 'FLASHBANG TRAP!',
          icon: '💥',
          outcomeText: 'Ate a quick concussive pop, then swept up loose credits inside.',
          color: '#fb923c',
          statChips: ['+55 SCRAP', `HP -${dmg}`],
        };
      }
      if (choiceIdx === 1) {
        campaign.heroMaxHp += 25;
        campaign.mods.heroMaxHp = campaign.heroMaxHp;
        campaign.heroHp = Math.min(campaign.heroMaxHp, campaign.heroHp + 25);
        campaign.heroMaxShield += 20;
        campaign.mods.heroMaxShield = campaign.heroMaxShield;
        return {
          title: 'BULKHEAD WELDED',
          icon: '🛡',
          outcomeText: 'Permanently reinforced both Hull HP and Shield capacity.',
          color: '#22c55e',
          statChips: ['+25 MAX HP', '+25 HP HEAL', '+20 MAX SHD'],
        };
      }
      campaign.runScrap += 55;
      campaign.totals.scrapEarned += 55;
      return {
        title: 'CREDITS POCKETED',
        icon: '⚙',
        outcomeText: 'Swept the trailer tray cleanly for +55 Run Scrap.',
        color: '#fb923c',
        statChips: ['+55 SCRAP'],
      };
  }
}
