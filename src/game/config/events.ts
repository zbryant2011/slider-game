import { DRONE_CONFIGS, DRONE_IDS, WINGMAN_CONFIGS, WINGMAN_IDS } from './classes';
import { applyPassiveAugmentStats } from '../campaign';
import { bumpRarity, generateWeapon, getActiveAugmentPool, RARITY_TABLE, upgradeWeaponRarity } from '../loot';
import type { CampaignRunState, CombatNodeKind } from '../types';

export interface GlitchChoice {
  label: string;
  tag: string;
  riskTone: 'safe' | 'risky' | 'cost';
  scrapCost?: number;
}

export interface GlitchSignalEvent {
  id: string;
  title: string;
  kicker: string;
  description: string;
  choices: GlitchChoice[];
}

export interface GlitchResolution {
  title: string;
  outcomeText: string;
  color: string;
  ambushKind?: CombatNodeKind;
}

export const GLITCH_SIGNAL_EVENTS: GlitchSignalEvent[] = [
  {
    id: 'black_market_overclock',
    title: 'Black-Market Overclock',
    kicker: '? GLITCH SIGNAL // ILLEGAL MOD SHOP',
    description: 'A flickering chrome surgeon waves a plasma welder. "Let me juice your gun. Might sting your hull a bit."',
    choices: [
      { label: 'Overclock Weapon (+1 Rarity)', tag: '-25% HP', riskTone: 'risky' },
      { label: 'Decline & Strip Spare Wires', tag: '+45 SCRAP', riskTone: 'safe' },
    ],
  },
  {
    id: 'hijacked_drop_pod',
    title: 'Hijacked Corporate Drop-Pod',
    kicker: '? GLITCH SIGNAL // ORBITAL SALVAGE',
    description: 'A smoking Hyper-Corp supply pod sits sideways across Lane 2. Its alarm beacon is still blinking.',
    choices: [
      { label: 'Crack Open the Vault Lock', tag: '60% AUGMENT / 40% AMBUSH', riskTone: 'risky' },
      { label: 'Salvage Outer Plating Safely', tag: '+60 SCRAP', riskTone: 'safe' },
    ],
  },
  {
    id: 'rogue_merc_contract',
    title: 'Rogue Mercenary Contract',
    kicker: '? GLITCH SIGNAL // UNDERPASS FREQUENCY',
    description: 'Three off-grid gunners hail your channel from a neon diner roof. "Pay up and we ride shotgun."',
    choices: [
      { label: 'Hire Specialist Slot', tag: '-85 SCRAP · +1 WM/DRN', riskTone: 'cost', scrapCost: 85 },
      { label: 'Recruit Trooper Squad', tag: '-70 SCRAP · +2 BASE PACK', riskTone: 'cost', scrapCost: 70 },
      { label: 'Pass & Take Finder Tip', tag: '+25 SCRAP', riskTone: 'safe' },
    ],
  },
  {
    id: 'synth_bazaar_gambler',
    title: 'Synth-Bazaar Gambler',
    kicker: '? GLITCH SIGNAL // BACK-ALLEY SWAP',
    description: 'A visor-clad dealer slides a black case across the hood. "Trade me your rig for something one tier spicier. No peeking."',
    choices: [
      { label: 'Trade Weapon for +1 Tier Mystery Roll', tag: 'RANDOM ARCHETYPE', riskTone: 'risky' },
      { label: 'Keep Weapon & Walk Away', tag: '+35 SCRAP', riskTone: 'safe' },
    ],
  },
  {
    id: 'capacitor_shrine',
    title: 'Overcharged Capacitor Shrine',
    kicker: '? GLITCH SIGNAL // HIGH-VOLTAGE RELAY',
    description: 'An ancient highway transformer hums with blinding magenta arcs. One tap could rewire your targeting optics.',
    choices: [
      { label: 'Absorb Surge (+20% Crit Chance)', tag: '-18 HP', riskTone: 'risky' },
      { label: 'Vent Coolant Into Hull', tag: '+30% MAX HP HEAL', riskTone: 'safe' },
    ],
  },
  {
    id: 'convoy_wreckage',
    title: 'Abandoned Convoy Wreckage',
    kicker: '? GLITCH SIGNAL // COLD PILEUP',
    description: 'An armored hauler lays split open beside the guardrail. Salvage bays still glow faint cyan.',
    choices: [
      { label: 'Pay Breacher Charge for Weapon Cores', tag: '-50 SCRAP · +15% DMG/ROF', riskTone: 'cost', scrapCost: 50 },
      { label: 'Strip Reactive Shield Plating', tag: '+25 MAX SHD · +20 MAX HP', riskTone: 'safe' },
    ],
  },
  {
    id: 'neon_street_bet',
    title: 'Midnight Syndicate Bet',
    kicker: '? GLITCH SIGNAL // ILLEGAL RACE',
    description: 'A gold-trimmed fixer leans out of a hovering wedge car. "Outrun our convoy scanner and keep the vault!"',
    choices: [
      { label: 'Accept the Vault Run Challenge', tag: 'AMBUSH: VAULT HEIST', riskTone: 'risky' },
      { label: 'Take Hush Money & Bail', tag: '+55 SCRAP', riskTone: 'safe' },
    ],
  },
  {
    id: 'unstable_synth_core',
    title: 'Unstable Synth-Core',
    kicker: '? GLITCH SIGNAL // META CACHE',
    description: 'A glowing orange core pulses in a roadside crate — pure persistent Garage fuel, leaking radiation.',
    choices: [
      { label: 'Siphon Meta Core (+20 Synth-Cores)', tag: '-15% HP', riskTone: 'risky' },
      { label: 'Stabilize & Sell for Parts', tag: '+70 SCRAP', riskTone: 'safe' },
    ],
  },
  {
    id: 'back_alley_drone_tech',
    title: 'Back-Alley Drone Tech',
    kicker: '? GLITCH SIGNAL // CIRCUIT CLINIC',
    description: 'A grease-stained hacker taps a hovering soldering rig. "Let me overclock your drones or retune your loot radar."',
    choices: [
      { label: 'Overclock Random Slot (+1 Lv)', tag: '-75 SCRAP', riskTone: 'cost', scrapCost: 75 },
      { label: 'Recalibrate Scanner (+12% Luck)', tag: '+25% SCRAP GAIN', riskTone: 'safe' },
    ],
  },
];

export function pickGlitchEvent(seed?: number): GlitchSignalEvent {
  if (seed !== undefined) {
    return GLITCH_SIGNAL_EVENTS[Math.abs(Math.floor(seed)) % GLITCH_SIGNAL_EVENTS.length];
  }
  return GLITCH_SIGNAL_EVENTS[Math.floor(Math.random() * GLITCH_SIGNAL_EVENTS.length)];
}

function addRandomUnitOrUpgrade(campaign: CampaignRunState): string {
  const upgradableW = campaign.wingmen.filter((w) => w.level < 3);
  const upgradableD = campaign.drones.filter((d) => d.level < 3);
  const unownedW = campaign.wingmen.length < 2
    ? WINGMAN_IDS.filter((id) => !campaign.wingmen.some((w) => w.id === id))
    : [];
  const unownedD = campaign.drones.length < 2
    ? DRONE_IDS.filter((id) => !campaign.drones.some((d) => d.id === id))
    : [];

  if (unownedW.length > 0 && (unownedD.length === 0 || Math.random() < 0.5)) {
    const id = unownedW[Math.floor(Math.random() * unownedW.length)];
    const side: 'left' | 'right' = campaign.wingmen.some((w) => w.side === 'left') ? 'right' : 'left';
    campaign.wingmen.push({ id, level: 1, side });
    return `Recruited ${WINGMAN_CONFIGS[id].name} Lv.1`;
  }
  if (unownedD.length > 0) {
    const id = unownedD[Math.floor(Math.random() * unownedD.length)];
    const slotIndex: 0 | 1 = campaign.drones.some((d) => d.slotIndex === 0) ? 1 : 0;
    campaign.drones.push({ id, level: 1, slotIndex });
    return `Deployed ${DRONE_CONFIGS[id].name} Lv.1`;
  }
  if (upgradableW.length > 0) {
    const slot = upgradableW[Math.floor(Math.random() * upgradableW.length)];
    slot.level = (slot.level + 1) as 2 | 3;
    return `Upgraded ${WINGMAN_CONFIGS[slot.id].name} → Lv.${slot.level}`;
  }
  if (upgradableD.length > 0) {
    const slot = upgradableD[Math.floor(Math.random() * upgradableD.length)];
    slot.level = (slot.level + 1) as 2 | 3;
    return `Upgraded ${DRONE_CONFIGS[slot.id].name} → Lv.${slot.level}`;
  }
  campaign.runScrap += 90;
  campaign.totals.scrapEarned += 90;
  return 'All 4 slots Lv.3! Refunded +90 Scrap';
}

export function resolveGlitchChoice(
  campaign: CampaignRunState,
  eventId: string,
  choiceIdx: number
): GlitchResolution {
  switch (eventId) {
    case 'black_market_overclock':
      if (choiceIdx === 0) {
        const loss = Math.max(1, Math.round(campaign.heroHp * 0.25));
        campaign.heroHp = Math.max(1, campaign.heroHp - loss);
        campaign.weapon = upgradeWeaponRarity(campaign.weapon);
        return {
          title: 'OVERCLOCK COMPLETE',
          outcomeText: `Lost ${loss} HP. Weapon upgraded to ${RARITY_TABLE[campaign.weapon.rarity].label} ${campaign.weapon.name} (${campaign.weapon.dps} DPS)!`,
          color: RARITY_TABLE[campaign.weapon.rarity].color,
        };
      }
      campaign.runScrap += 45;
      campaign.totals.scrapEarned += 45;
      return {
        title: 'SCRAP SALVAGED',
        outcomeText: 'Kept your rig intact and pocketed +45 Run Scrap.',
        color: '#fb923c',
      };

    case 'hijacked_drop_pod':
      if (choiceIdx === 0) {
        if (Math.random() < 0.6) {
          const augPool = getActiveAugmentPool();
          const candidates = augPool.filter((a) => !campaign.augmentIds.includes(a.id));
          const aug = (candidates.length > 0 ? candidates : augPool)[
            Math.floor(Math.random() * (candidates.length > 0 ? candidates.length : augPool.length))
          ];
          const { healHp } = applyPassiveAugmentStats(campaign.mods, aug.id);
          campaign.heroMaxHp = campaign.mods.heroMaxHp;
          campaign.heroMaxShield = campaign.mods.heroMaxShield;
          if (healHp > 0) campaign.heroHp = Math.min(campaign.heroMaxHp, campaign.heroHp + healHp);
          if (!campaign.augmentIds.includes(aug.id)) campaign.augmentIds.push(aug.id);
          campaign.runScrap += 50;
          campaign.totals.scrapEarned += 50;
          return {
            title: 'JACKPOT DROP-POD!',
            outcomeText: `Unlocked ${aug.title} and grabbed +50 Scrap!`,
            color: RARITY_TABLE[aug.rarity].color,
          };
        }
        return {
          title: 'AMBUSH TRIGGERED!',
          outcomeText: 'Corporate security sirens wail overhead! Fight through the Elite Convoy to claim the node.',
          color: '#f43f8e',
          ambushKind: 'elite_convoy',
        };
      }
      campaign.runScrap += 60;
      campaign.totals.scrapEarned += 60;
      return {
        title: 'CLEAN SALVAGE',
        outcomeText: 'Stripped outer armor panels before patrols arrived. +60 Run Scrap.',
        color: '#fb923c',
      };

    case 'rogue_merc_contract':
      if (choiceIdx === 0 && campaign.runScrap >= 85) {
        campaign.runScrap -= 85;
        const msg = addRandomUnitOrUpgrade(campaign);
        return {
          title: 'CONTRACT SIGNED',
          outcomeText: `Paid 85 Scrap. ${msg}!`,
          color: '#38bdf8',
        };
      }
      if (choiceIdx === 1 && campaign.runScrap >= 70) {
        campaign.runScrap -= 70;
        campaign.baseStartingTroopers += 2;
        return {
          title: 'SQUAD REINFORCED',
          outcomeText: `Paid 70 Scrap. Base Starting Troopers → x${campaign.baseStartingTroopers}!`,
          color: '#22c55e',
        };
      }
      campaign.runScrap += 25;
      campaign.totals.scrapEarned += 25;
      return {
        title: 'REFERRAL TIP',
        outcomeText: 'Passed on the contract and collected +25 Scrap for staying quiet.',
        color: '#fb923c',
      };

    case 'synth_bazaar_gambler':
      if (choiceIdx === 0) {
        const nextRarity = bumpRarity(campaign.weapon.rarity, 1);
        const rolled = generateWeapon({
          depth: campaign.depth,
          sector: campaign.sector,
          forcedRarity: nextRarity,
          lootLuckBonus: campaign.mods.lootLuckAdd,
        });
        campaign.weapon = rolled;
        return {
          title: 'WILD SWAP!',
          outcomeText: `Received ${RARITY_TABLE[rolled.rarity].label} ${rolled.name} (${rolled.dps} DPS)!`,
          color: RARITY_TABLE[rolled.rarity].color,
        };
      }
      campaign.runScrap += 35;
      campaign.totals.scrapEarned += 35;
      return {
        title: 'SAFE WALK-AWAY',
        outcomeText: 'Kept your trusted weapon and grabbed +35 Scrap.',
        color: '#fb923c',
      };

    case 'capacitor_shrine':
      if (choiceIdx === 0) {
        campaign.heroHp = Math.max(1, campaign.heroHp - 18);
        campaign.mods.critChanceAdd = Number((campaign.mods.critChanceAdd + 0.2).toFixed(2));
        return {
          title: 'OPTICS SUPERCHARGED',
          outcomeText: 'Took 18 HP feedback damage. Permanently gained +20% Crit Chance!',
          color: '#e879f9',
        };
      }
      const heal = Math.round(campaign.heroMaxHp * 0.3);
      campaign.heroHp = Math.min(campaign.heroMaxHp, campaign.heroHp + heal);
      return {
        title: 'HULL COOLED',
        outcomeText: `Vented coolant into chassis armor. Restored +${heal} Hero HP.`,
        color: '#22c55e',
      };

    case 'convoy_wreckage':
      if (choiceIdx === 0 && campaign.runScrap >= 50) {
        campaign.runScrap -= 50;
        campaign.mods.damageMult = Number((campaign.mods.damageMult + 0.15).toFixed(2));
        campaign.mods.fireRateMult = Number((campaign.mods.fireRateMult + 0.15).toFixed(2));
        return {
          title: 'CORES INSTALLED',
          outcomeText: 'Paid 50 Scrap. Permanently gained +15% Damage & +15% Fire Rate!',
          color: '#22d3ee',
        };
      }
      campaign.heroMaxShield += 25;
      campaign.mods.heroMaxShield = campaign.heroMaxShield;
      campaign.heroMaxHp += 20;
      campaign.mods.heroMaxHp = campaign.heroMaxHp;
      campaign.heroHp = Math.min(campaign.heroMaxHp, campaign.heroHp + 20);
      return {
        title: 'ARMOR REINFORCED',
        outcomeText: 'Bolted on reactive plating: +25 Max Shield & +20 Max HP (healed +20)!',
        color: '#38bdf8',
      };

    case 'neon_street_bet':
      if (choiceIdx === 0) {
        return {
          title: 'RACE ACCEPTED!',
          outcomeText: 'Engines roar — crack every Vault and melt the Loot-Speeder in the surprise Vault Heist!',
          color: '#fbbf24',
          ambushKind: 'vault_heist',
        };
      }
      campaign.runScrap += 55;
      campaign.totals.scrapEarned += 55;
      return {
        title: 'HUSH MONEY BANKED',
        outcomeText: 'Backed out cleanly with +55 Run Scrap.',
        color: '#fb923c',
      };

    case 'unstable_synth_core':
      if (choiceIdx === 0) {
        const loss = Math.max(1, Math.round(campaign.heroHp * 0.15));
        campaign.heroHp = Math.max(1, campaign.heroHp - loss);
        campaign.synthCoresEarned += 20;
        return {
          title: 'SYNTH-CORES SIPHONED',
          outcomeText: `Lost ${loss} HP. Banked +20 Synth-Cores for the Neon Garage!`,
          color: '#ff7b00',
        };
      }
      campaign.runScrap += 70;
      campaign.totals.scrapEarned += 70;
      return {
        title: 'CORE STABILIZED',
        outcomeText: 'Dismantled the core safely for +70 Run Scrap.',
        color: '#fb923c',
      };

    case 'back_alley_drone_tech':
    default:
      if (choiceIdx === 0 && campaign.runScrap >= 75) {
        campaign.runScrap -= 75;
        const msg = addRandomUnitOrUpgrade(campaign);
        return {
          title: 'TECH OVERCLOCKED',
          outcomeText: `Paid 75 Scrap. ${msg}!`,
          color: '#22d3ee',
        };
      }
      campaign.mods.lootLuckAdd = Number((campaign.mods.lootLuckAdd + 0.12).toFixed(2));
      campaign.mods.scrapGainMult = Number((campaign.mods.scrapGainMult + 0.25).toFixed(2));
      return {
        title: 'SCANNER TUNED',
        outcomeText: 'Permanently gained +12% Loot Luck & +25% Scrap Gain!',
        color: '#fbbf24',
      };
  }
}
