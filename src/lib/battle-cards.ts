import type { GameBattle, Prisma } from "@prisma/client";
import {
  BATTLE_CARD_COLLECTIONS,
  BATTLE_COLLECTION_ORDER,
  type BattleCardCollectionConfig,
  type BattleCollectionId,
  type BattleStatKey,
  type BattleStats
} from "@/config/battle-card-collections";
import { BATTLE_TRAINING_ITEMS, type BattleTrainingItem } from "@/config/battle-progression";
import { db } from "@/lib/db";
import { BEAR_BULL_CONTRACTS } from "@/lib/bear-bull";
import {
  BATTLE_ENEMIES,
  battleRewards,
  createCombatState,
  dailyBattleEnemy,
  resolveCombatTurn,
  type BattleAction,
  type BattleDifficulty,
  type CombatCardInput,
  type CombatState
} from "@/lib/battle-engine";
import { GAME_LEADERBOARD_CACHE_KEY } from "@/lib/game-cache";
import { env } from "@/lib/env";
import type { AccessNftTrait } from "@/lib/nft-gallery";
import { getProfileDashboardData } from "@/lib/profile-summary";
import { redis } from "@/lib/redis";

export type BattleCardTrait = {
  traitType: string;
  value: string;
  prevalence?: number;
};

export type BattleCard = {
  key: string;
  tokenId: string;
  name: string;
  imageUrl: string | null;
  collectionId: BattleCollectionId;
  collectionName: string;
  collectionUrl: string;
  className: string;
  role: string;
  ability: {
    name: string;
    description: string;
  };
  stats: BattleStats;
  powerLevel: number;
  rarity: "Standard" | "Rare" | "Epic" | "Legendary" | "Mythic";
  usedTraits: BattleCardTrait[];
  boosts: string[];
  masteryLevel: number;
  masteryXp: number;
  masteryXpToNext: number | null;
  masteryBattles: number;
  masteryWins: number;
};

export type BattleResult = {
  battleDay: string;
  cardKey: string;
  cardName: string;
  cardCollection: string;
  cardPower: number;
  abilityName: string;
  enemyId: string;
  enemyName: string;
  enemyPower: number;
  didWin: boolean;
  cardRoll: number;
  enemyRoll: number;
  damageDealt: number;
  damageTaken: number;
  xpReward: number;
  leaderboardPoints: number;
  battleVersion: number;
  status: string;
  squadKeys: string[];
  combatState: CombatState | null;
  rewardsGranted: boolean;
  difficulty: BattleDifficulty;
  masteryXpReward: number;
};

export type DailyBattleEncounter = {
  id: string;
  name: string;
  powerLevel: number;
  difficulty: BattleDifficulty;
  victoryRewards: { xp: number; battlePoints: number; masteryXp: number };
  defeatRewards: { xp: number; battlePoints: number; masteryXp: number };
};

export type BattleDeck = {
  cards: BattleCard[];
  rawDeckPower: number;
  totalDeckPower: number;
  selectedCollectionsHeld: number;
  collectionBonusPercent: number;
  collectionBadge: string | null;
  holderDays: number;
  coinBalance: number;
  coinTier: string;
  coinBoostPercent: number;
  canBattle: boolean;
  lastBattle: BattleResult | null;
  battlePoints: number;
  lifetimeBattlePoints: number;
  battleWins: number;
  battleLosses: number;
  savedSquadName: string;
  savedSquadKeys: string[];
  dailyEncounter: DailyBattleEncounter;
  battleHistory: BattleResult[];
};

type CardInput = {
  tokenId: string;
  name: string;
  imageUrl: string | null;
  traits: AccessNftTrait[];
};

type CardContext = {
  holderDays: number;
  coinBoostPercent: number;
  collectionOwned: number;
};

type AlchemyRarity = {
  traitType?: string;
  trait_type?: string;
  value?: string;
  prevalence?: number;
};

const PHASE_TWO_CONTRACT = BEAR_BULL_CONTRACTS.find((contract) => contract.id === "phase-2");
const PHASE_TWO_RARITY_TTL_SECONDS = 60 * 60 * 24 * 7;

function utcDay(value = new Date()) {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}

function stableHash(value: string) {
  let hash = 2_166_136_261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  return hash >>> 0;
}

function tokenDigit(tokenId: string) {
  const numericMatch = tokenId.match(/\d+$/)?.[0];
  return numericMatch ? Number(numericMatch.slice(-1)) : stableHash(tokenId) % 10;
}

function normalize(value: string) {
  return value.trim().toLowerCase();
}

function includesAny(value: string, matches: string[]) {
  const normalized = normalize(value);
  return matches.some((match) => normalized.includes(match));
}

function addStat(stats: BattleStats, stat: BattleStatKey, amount: number) {
  stats[stat] += amount;
}

export function filterAllowedTraits(traits: AccessNftTrait[], config: BattleCardCollectionConfig) {
  if (!config.allowedTraits.length) return [];
  const allowed = new Set(config.allowedTraits.map(normalize));
  return traits.filter((trait) => allowed.has(normalize(trait.traitType)));
}

function applyAlphaTraits(stats: BattleStats, traits: BattleCardTrait[], boosts: string[]) {
  traits.forEach((trait) => {
    const type = normalize(trait.traitType);
    if (type === "battle score") {
      const parsed = Number.parseFloat(trait.value.replace(/[^0-9.]/g, ""));
      const amount = Number.isFinite(parsed) ? Math.max(2, Math.min(15, Math.round(parsed / 10))) : 4 + stableHash(trait.value) % 8;
      addStat(stats, "defence", amount);
      addStat(stats, "health", Math.ceil(amount / 2));
      boosts.push(`Battle Score: +${amount} Defence`);
    }
    if (type === "color") {
      if (includesAny(trait.value, ["blue"])) addStat(stats, "specialPower", 7);
      else if (includesAny(trait.value, ["red"])) addStat(stats, "attack", 6);
      else if (includesAny(trait.value, ["green"])) addStat(stats, "health", 8);
      else if (includesAny(trait.value, ["gold", "yellow"])) addStat(stats, "luck", 7);
      else if (includesAny(trait.value, ["black", "dark"])) addStat(stats, "defence", 6);
      else addStat(stats, "defence", 3);
      boosts.push(`Color: ${trait.value}`);
    }
    if (type === "role") {
      if (includesAny(trait.value, ["guardian"])) addStat(stats, "defence", 10);
      else if (includesAny(trait.value, ["commander"])) addStat(stats, "specialPower", 9);
      else if (includesAny(trait.value, ["warrior"])) addStat(stats, "attack", 7);
      else if (includesAny(trait.value, ["scout"])) addStat(stats, "speed", 8);
      else addStat(stats, "defence", 4);
      boosts.push(`Role: ${trait.value}`);
    }
  });
}

function applyPhaseBlueTraits(stats: BattleStats, traits: BattleCardTrait[], boosts: string[]) {
  traits.forEach((trait) => {
    const type = normalize(trait.traitType);
    if (type === "role") {
      if (includesAny(trait.value, ["charger"])) { addStat(stats, "attack", 9); addStat(stats, "speed", 5); }
      else if (includesAny(trait.value, ["warrior"])) addStat(stats, "attack", 8);
      else if (includesAny(trait.value, ["commander"])) addStat(stats, "specialPower", 9);
      else if (includesAny(trait.value, ["scout"])) addStat(stats, "speed", 9);
      else if (includesAny(trait.value, ["berserker"])) { addStat(stats, "attack", 14); addStat(stats, "defence", -6); }
      else addStat(stats, "attack", 4);
      boosts.push(`Role: ${trait.value}`);
    }
    if (type === "color") {
      if (includesAny(trait.value, ["red"])) addStat(stats, "attack", 8);
      else if (includesAny(trait.value, ["blue"])) addStat(stats, "specialPower", 7);
      else if (includesAny(trait.value, ["yellow"])) addStat(stats, "speed", 7);
      else if (includesAny(trait.value, ["black"])) addStat(stats, "luck", 8);
      else if (includesAny(trait.value, ["gold"])) { addStat(stats, "attack", 7); addStat(stats, "luck", 6); }
      else addStat(stats, "attack", 3);
      boosts.push(`Color: ${trait.value}`);
    }
  });
}

function phaseTwoRarityTarget(traitType: string): BattleStatKey {
  const type = normalize(traitType);
  if (type === "horns" || type === "accessories") return "attack";
  if (type === "head" || type === "clothing") return "defence";
  if (type === "fur") return "health";
  return "specialPower";
}

function applyPhaseTwoRarityBonus(stats: BattleStats, trait: BattleCardTrait, boosts: string[]) {
  if (trait.prevalence === undefined || !Number.isFinite(trait.prevalence) || trait.prevalence <= 0) return;
  const target = phaseTwoRarityTarget(trait.traitType);
  const prevalencePercent = trait.prevalence * 100;
  if (trait.prevalence <= 0.0025) {
    addStat(stats, target, 12); addStat(stats, "specialPower", 8); addStat(stats, "luck", 5);
    boosts.push(`${trait.traitType} Mythic rarity (${prevalencePercent.toFixed(2)}%): +12 ${target}, +8 Special, +5 Luck`);
  } else if (trait.prevalence <= 0.01) {
    addStat(stats, target, 9); addStat(stats, "specialPower", 5);
    boosts.push(`${trait.traitType} Legendary rarity (${prevalencePercent.toFixed(2)}%): +9 ${target}, +5 Special`);
  } else if (trait.prevalence <= 0.025) {
    addStat(stats, target, 6); addStat(stats, "luck", 3);
    boosts.push(`${trait.traitType} Epic rarity (${prevalencePercent.toFixed(2)}%): +6 ${target}, +3 Luck`);
  } else if (trait.prevalence <= 0.05) {
    addStat(stats, target, 4);
    boosts.push(`${trait.traitType} Rare rarity (${prevalencePercent.toFixed(2)}%): +4 ${target}`);
  }
}

function applyPhaseTwoTraits(stats: BattleStats, traits: BattleCardTrait[], boosts: string[]) {
  traits.forEach((trait) => {
    const type = normalize(trait.traitType);
    if (includesAny(trait.value, ["none", "false", "no trait", "n/a", "null"])) return;
    if (type === "1/1" && !includesAny(trait.value, ["none", "false", "no"])) {
      addStat(stats, "attack", 15); addStat(stats, "defence", 12); addStat(stats, "health", 15); addStat(stats, "specialPower", 15);
      boosts.push("1/1: Legendary power boost");
    }
    if (type === "horns") {
      addStat(stats, "attack", 6); addStat(stats, "specialPower", 3);
      boosts.push("Horns: +6 Attack, +3 Special");
    }
    if (type === "head") {
      if (includesAny(trait.value, ["helmet", "cap", "hat", "headgear"])) addStat(stats, "defence", 8);
      else if (includesAny(trait.value, ["crown"])) { addStat(stats, "luck", 8); addStat(stats, "specialPower", 7); }
      else if (includesAny(trait.value, ["monster", "skull", "demon"])) addStat(stats, "attack", 9);
      else addStat(stats, "luck", 5);
      boosts.push(`Head: ${trait.value}`);
    }
    if (type === "clothing") {
      if (includesAny(trait.value, ["armour", "armor"])) addStat(stats, "defence", 9);
      else if (includesAny(trait.value, ["hoodie", "cloak"])) addStat(stats, "speed", 7);
      else if (includesAny(trait.value, ["suit"])) addStat(stats, "luck", 6);
      else addStat(stats, "health", 5);
      boosts.push(`Clothing: ${trait.value}`);
    }
    if (type === "fur") {
      if (includesAny(trait.value, ["gold"])) { addStat(stats, "health", 10); addStat(stats, "luck", 8); addStat(stats, "specialPower", 5); }
      else if (includesAny(trait.value, ["black", "dark"])) addStat(stats, "defence", 7);
      else if (includesAny(trait.value, ["bright", "white", "pink"])) addStat(stats, "luck", 7);
      else addStat(stats, "health", 6);
      boosts.push(`Fur: ${trait.value}`);
    }
    if (type === "accessories") {
      if (includesAny(trait.value, ["sword", "gun", "weapon", "axe", "blade"])) addStat(stats, "attack", 10);
      else if (includesAny(trait.value, ["glasses", "goggles"])) { addStat(stats, "speed", 5); addStat(stats, "luck", 5); }
      else if (includesAny(trait.value, ["chain"])) { addStat(stats, "health", 5); addStat(stats, "specialPower", 6); }
      else if (includesAny(trait.value, ["hat"])) addStat(stats, "luck", 7);
      else addStat(stats, "specialPower", 6);
      boosts.push(`Accessories: ${trait.value}`);
    }
    if (type !== "1/1") applyPhaseTwoRarityBonus(stats, trait, boosts);
  });
}

function applyGeneratedBoosts(stats: BattleStats, input: CardInput, config: BattleCardCollectionConfig, boosts: string[]) {
  if (config.allowedTraits.length) return;
  const seed = stableHash(`${config.id}:${input.tokenId}`);
  const lastDigit = tokenDigit(input.tokenId);
  if (config.id === "toga-nft") {
    addStat(stats, "luck", 4 + seed % 8);
    addStat(stats, "specialPower", 3 + (seed >>> 4) % 8);
    addStat(stats, "speed", (seed >>> 8) % 6);
    if (lastDigit === 7) addStat(stats, "luck", 8);
    if (lastDigit === 3) addStat(stats, "specialPower", 8);
    if (lastDigit === 0) addStat(stats, "attack", 10);
    boosts.push(`Deterministic trick profile ${lastDigit}`);
  }
  if (config.id === "plushie-pals") {
    addStat(stats, "speed", 4 + seed % 8);
    addStat(stats, "luck", 3 + (seed >>> 4) % 7);
    addStat(stats, "specialPower", 2 + (seed >>> 8) % 7);
    if (lastDigit === 5) addStat(stats, "speed", 8);
    if (lastDigit === 8) addStat(stats, "specialPower", 8);
    if (lastDigit === 0) addStat(stats, "luck", 8);
    boosts.push(`Deterministic stealth profile ${lastDigit}`);
  }
}

function applyHolderBoosts(stats: BattleStats, config: BattleCardCollectionConfig, holderDays: number, boosts: string[]) {
  if (holderDays >= 30) { addStat(stats, "health", 2); boosts.push("30-day loyalty: +2 Health"); }
  if (holderDays >= 90) { addStat(stats, config.mainStat, 3); boosts.push(`90-day loyalty: +3 ${config.mainStat}`); }
  if (holderDays >= 180) { addStat(stats, config.mainStat, 5); boosts.push(`180-day loyalty: +5 ${config.mainStat}`); }
  if (holderDays >= 365) { addStat(stats, "specialPower", 10); boosts.push("365-day loyalty: +10 Special Power"); }
}

function applyMultiHoldBoost(stats: BattleStats, config: BattleCardCollectionConfig, owned: number, boosts: string[]) {
  if (owned < 3) return;
  if (config.id === "alpha-pass") {
    if (owned >= 10) { addStat(stats, "health", 15); boosts.push("Alpha Wall: +15 Health"); }
    else { const amount = owned >= 5 ? 10 : 5; addStat(stats, "defence", amount); boosts.push(`Alpha Wall: +${amount} Defence`); }
  }
  if (config.id === "phase-blue") {
    if (owned >= 10) { addStat(stats, "specialPower", 15); boosts.push("Phase Blue Charge: +15 Special Power"); }
    else { const amount = owned >= 5 ? 10 : 5; addStat(stats, "attack", amount); boosts.push(`Phase Blue Charge: +${amount} Attack`); }
  }
  if (config.id === "phase-2") {
    if (owned >= 10) { addStat(stats, "specialPower", 15); boosts.push("Brawler Force: +15 Special Power"); }
    else if (owned >= 5) { addStat(stats, "health", 10); boosts.push("Brawler Force: +10 Health"); }
    else { addStat(stats, "attack", 5); boosts.push("Brawler Force: +5 Attack"); }
  }
  if (config.id === "toga-nft") {
    if (owned >= 10) { addStat(stats, "specialPower", 15); boosts.push("TOGA Swarm: +15 Special Power"); }
    else { const amount = owned >= 5 ? 10 : 5; addStat(stats, "luck", amount); boosts.push(`TOGA Swarm: +${amount} Luck`); }
  }
  if (config.id === "plushie-pals") {
    if (owned >= 10) { addStat(stats, "specialPower", 15); boosts.push("Plushie Pack: +15 Special Power"); }
    else { const amount = owned >= 5 ? 10 : 5; addStat(stats, "speed", amount); boosts.push(`Plushie Pack: +${amount} Speed`); }
  }
}

export function calculatePowerLevel(stats: BattleStats, coinBoostPercent = 0, collectionMultiplier = 1) {
  const base = stats.attack * 1.2 + stats.defence * 1.2 + stats.speed + stats.luck + stats.health * 0.8 + stats.specialPower * 1.3;
  return Math.round(base * collectionMultiplier * (1 + coinBoostPercent / 100));
}

export function battleMasteryLevel(xp: number) {
  return Math.min(10, 1 + Math.floor(Math.max(0, xp) / 100));
}

function applyBattleMastery(card: BattleCard, mastery: { xp: number; battles: number; wins: number } | undefined, coinBoostPercent: number) {
  const xp = mastery?.xp ?? 0;
  const level = battleMasteryLevel(xp);
  const gainedLevels = level - 1;
  const stats = { ...card.stats };
  const config = BATTLE_CARD_COLLECTIONS[card.collectionId];
  if (gainedLevels > 0) {
    addStat(stats, config.mainStat, gainedLevels * 2);
    addStat(stats, "health", gainedLevels);
    addStat(stats, "specialPower", Math.floor(gainedLevels / 3) * 2);
  }
  return {
    ...card,
    stats,
    powerLevel: calculatePowerLevel(stats, coinBoostPercent, config.powerRatingMultiplier),
    boosts: gainedLevels > 0
      ? [...card.boosts, `Mastery Level ${level}: +${gainedLevels * 2} ${config.mainStat}, +${gainedLevels} Health${gainedLevels >= 3 ? `, +${Math.floor(gainedLevels / 3) * 2} Special` : ""}`]
      : card.boosts,
    masteryLevel: level,
    masteryXp: xp,
    masteryXpToNext: level >= 10 ? null : level * 100 - xp,
    masteryBattles: mastery?.battles ?? 0,
    masteryWins: mastery?.wins ?? 0
  } satisfies BattleCard;
}

function cardRarity(traits: BattleCardTrait[]): BattleCard["rarity"] {
  if (traits.some((trait) => normalize(trait.traitType) === "1/1" && !includesAny(trait.value, ["none", "false", "no"]))) return "Legendary";
  const rarest = Math.min(...traits.flatMap((trait) =>
    trait.prevalence !== undefined && trait.prevalence > 0 && !includesAny(trait.value, ["none", "false", "no trait", "n/a", "null"])
      ? [trait.prevalence]
      : []
  ));
  if (!Number.isFinite(rarest)) return "Standard";
  if (rarest <= 0.0025) return "Mythic";
  if (rarest <= 0.01) return "Legendary";
  if (rarest <= 0.025) return "Epic";
  if (rarest <= 0.05) return "Rare";
  return "Standard";
}

export function battleCoinTier(balance: number) {
  if (balance >= 2_500_000) return { name: "Leviathan", boostPercent: 15 };
  if (balance >= 1_000_000) return { name: "Whale", boostPercent: 10 };
  if (balance >= 200_000) return { name: "Warrior", boostPercent: 5 };
  return { name: "No boost", boostPercent: 0 };
}

function collectionBonus(collectionsHeld: number) {
  if (collectionsHeld >= 5) return { percent: 25, badge: "Five Collection Warrior" };
  if (collectionsHeld >= 4) return { percent: 15, badge: "Elite Collector" };
  if (collectionsHeld >= 3) return { percent: 10, badge: "Squad Holder" };
  if (collectionsHeld >= 2) return { percent: 5, badge: "Duo Fighter" };
  return { percent: 0, badge: null };
}

export function buildBattleCard(input: CardInput, config: BattleCardCollectionConfig, context: CardContext): BattleCard {
  const stats = { ...config.baseStats };
  const usedTraits = filterAllowedTraits(input.traits, config).map((trait) => ({ traitType: trait.traitType, value: trait.value, prevalence: trait.prevalence }));
  const boosts: string[] = [];
  if (config.id === "alpha-pass") applyAlphaTraits(stats, usedTraits, boosts);
  if (config.id === "phase-blue") applyPhaseBlueTraits(stats, usedTraits, boosts);
  if (config.id === "phase-2") applyPhaseTwoTraits(stats, usedTraits, boosts);
  applyGeneratedBoosts(stats, input, config, boosts);
  applyHolderBoosts(stats, config, context.holderDays, boosts);
  applyMultiHoldBoost(stats, config, context.collectionOwned, boosts);
  Object.keys(stats).forEach((key) => { stats[key as BattleStatKey] = Math.max(1, stats[key as BattleStatKey]); });
  return {
    key: `${config.id}:${input.tokenId}`,
    tokenId: input.tokenId,
    name: input.name || `${config.name} #${input.tokenId}`,
    imageUrl: input.imageUrl,
    collectionId: config.id,
    collectionName: config.name,
    collectionUrl: config.url,
    className: config.className,
    role: config.role,
    ability: config.ability,
    stats,
    powerLevel: calculatePowerLevel(stats, context.coinBoostPercent, config.powerRatingMultiplier),
    rarity: cardRarity(usedTraits),
    usedTraits,
    boosts,
    masteryLevel: 1,
    masteryXp: 0,
    masteryXpToNext: 100,
    masteryBattles: 0,
    masteryWins: 0
  };
}

function jsonStringArray(value: Prisma.JsonValue | null) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

async function getPhaseTwoTraitsWithRarity(tokenId: string, traits: AccessNftTrait[]) {
  if (!PHASE_TWO_CONTRACT || !env.ALCHEMY_API_KEY) return traits;
  const cacheKey = `battle:phase-two-rarity:v1:${tokenId}`;
  let rarities: AlchemyRarity[] | null = null;
  try {
    const cached = await redis.get(cacheKey);
    if (cached) rarities = JSON.parse(cached) as AlchemyRarity[];
  } catch {
    // Rarity should improve cards without preventing the battle deck from loading.
  }

  if (!rarities) {
    try {
      const url = new URL(`${env.ALCHEMY_NFT_API_BASE_URL}/${env.ALCHEMY_API_KEY}/computeRarity`);
      url.searchParams.set("contractAddress", PHASE_TWO_CONTRACT.address);
      url.searchParams.set("tokenId", tokenId);
      const response = await fetch(url, { headers: { accept: "application/json" }, cache: "no-store" });
      if (!response.ok) return traits;
      const data = (await response.json()) as { rarities?: AlchemyRarity[] };
      rarities = data.rarities ?? [];
      await redis.set(cacheKey, JSON.stringify(rarities), "EX", PHASE_TWO_RARITY_TTL_SECONDS).catch(() => undefined);
    } catch {
      return traits;
    }
  }

  const prevalenceByTrait = new Map(rarities.map((rarity) => [
    `${normalize(rarity.traitType ?? rarity.trait_type ?? "")}:${normalize(rarity.value ?? "")}`,
    rarity.prevalence
  ]));
  return traits.map((trait) => ({
    ...trait,
    prevalence: prevalenceByTrait.get(`${normalize(trait.traitType)}:${normalize(trait.value)}`)
  }));
}

async function mapInBatches<T, R>(items: T[], batchSize: number, mapper: (item: T) => Promise<R>) {
  const results: R[] = [];
  for (let index = 0; index < items.length; index += batchSize) {
    results.push(...await Promise.all(items.slice(index, index + batchSize).map(mapper)));
  }
  return results;
}

function combatState(value: Prisma.JsonValue | null) {
  if (!value || typeof value !== "object" || Array.isArray(value) || value.version !== 2) return null;
  return value as unknown as CombatState;
}

function inputJson(value: unknown) {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function battleDifficulty(value: string, enemyId: string): BattleDifficulty {
  if (value === "ROOKIE" || value === "VETERAN" || value === "ELITE") return value;
  return BATTLE_ENEMIES.find((enemy) => enemy.id === enemyId)?.difficulty ?? "VETERAN";
}

function serializeEncounter(value = new Date()): DailyBattleEncounter {
  const enemy = dailyBattleEnemy(value);
  return {
    id: enemy.id,
    name: enemy.name,
    powerLevel: enemy.powerLevel,
    difficulty: enemy.difficulty,
    victoryRewards: battleRewards(enemy.difficulty, true),
    defeatRewards: battleRewards(enemy.difficulty, false)
  };
}

function serializeBattle(battle: GameBattle): BattleResult {
  return {
    battleDay: battle.battleDay.toISOString(),
    cardKey: battle.cardKey,
    cardName: battle.cardName,
    cardCollection: battle.cardCollection,
    cardPower: battle.cardPower,
    abilityName: battle.abilityName,
    enemyId: battle.enemyId,
    enemyName: battle.enemyName,
    enemyPower: battle.enemyPower,
    didWin: battle.didWin,
    cardRoll: battle.cardRoll,
    enemyRoll: battle.enemyRoll,
    damageDealt: battle.damageDealt,
    damageTaken: battle.damageTaken,
    xpReward: battle.xpReward,
    leaderboardPoints: battle.leaderboardPoints,
    battleVersion: battle.battleVersion,
    status: battle.status,
    squadKeys: jsonStringArray(battle.squadKeys),
    combatState: combatState(battle.combatState),
    rewardsGranted: battle.rewardsGranted,
    difficulty: battleDifficulty(battle.difficulty, battle.enemyId),
    masteryXpReward: battle.masteryXpReward
  };
}

export async function getBattleDeck(profileId: string): Promise<BattleDeck> {
  const dashboard = await getProfileDashboardData(profileId);
  const counts = new Map(dashboard.summary.collections.map((collection) => [collection.id, collection.owned]));
  const coinBalance = Number(dashboard.solanaSummary?.coinBalance ?? 0);
  const tier = battleCoinTier(coinBalance);
  const cards: BattleCard[] = [];
  const evmCollectionIds = new Set<BattleCollectionId>(["alpha-pass", "phase-blue", "phase-2", "plushie-pals"]);
  const evmCards: Array<{ input: CardInput; config: BattleCardCollectionConfig; context: CardContext }> = [];
  dashboard.evmGallery?.collections.forEach((collection) => {
    if (!evmCollectionIds.has(collection.id as BattleCollectionId)) return;
    const config = BATTLE_CARD_COLLECTIONS[collection.id as BattleCollectionId];
    collection.items.forEach((nft) => evmCards.push({
      input: { tokenId: nft.tokenId, name: nft.name, imageUrl: nft.imageUrl, traits: nft.traits },
      config,
      context: {
        holderDays: dashboard.summary.holderDays,
        coinBoostPercent: tier.boostPercent,
        collectionOwned: counts.get(config.id) ?? collection.totalOwned
      }
    }));
  });
  cards.push(...await mapInBatches(evmCards, 5, async ({ input, config, context }) => buildBattleCard(
    config.id === "phase-2" ? { ...input, traits: await getPhaseTwoTraitsWithRarity(input.tokenId, input.traits) } : input,
    config,
    context
  )));
  const togaConfig = BATTLE_CARD_COLLECTIONS["toga-nft"];
  dashboard.solanaSummary?.nfts.forEach((nft) => cards.push(buildBattleCard({
    tokenId: nft.id,
    name: nft.name,
    imageUrl: nft.imageUrl,
    traits: []
  }, togaConfig, {
    holderDays: dashboard.summary.holderDays,
    coinBoostPercent: tier.boostPercent,
    collectionOwned: dashboard.solanaSummary?.nftCount ?? 0
  })));
  cards.sort((left, right) => BATTLE_COLLECTION_ORDER.indexOf(left.collectionId) - BATTLE_COLLECTION_ORDER.indexOf(right.collectionId) || left.tokenId.localeCompare(right.tokenId, undefined, { numeric: true }));

  const selectedCollectionsHeld = BATTLE_COLLECTION_ORDER.filter((id) => (counts.get(id) ?? 0) > 0).length;
  const ownershipBonus = collectionBonus(selectedCollectionsHeld);
  const battleDay = utcDay();
  const [history, progress, loadout, masteries] = await Promise.all([
    db.gameBattle.findMany({ where: { userId: profileId }, orderBy: { battleDay: "desc" }, take: 10 }),
    db.gameProgress.findUnique({ where: { userId: profileId }, select: { battlePoints: true, battlePointsEarned: true, battleWins: true, battleLosses: true } }),
    db.battleLoadout.findUnique({ where: { userId: profileId } }),
    db.battleCardMastery.findMany({ where: { userId: profileId } })
  ]);
  const masteryByKey = new Map(masteries.map((mastery) => [mastery.cardKey, mastery]));
  const masteredCards = cards.map((card) => applyBattleMastery(card, masteryByKey.get(card.key), tier.boostPercent));
  const rawDeckPower = masteredCards.reduce((total, card) => total + card.powerLevel, 0);
  const lastBattle = history.find((battle) => battle.battleDay.getTime() === battleDay.getTime()) ?? null;
  const ownedKeys = new Set(masteredCards.map((card) => card.key));
  const savedSquadKeys = (loadout?.cardKeys ?? []).filter((key) => ownedKeys.has(key)).slice(0, 3);
  return {
    cards: masteredCards,
    rawDeckPower,
    totalDeckPower: Math.round(rawDeckPower * (1 + ownershipBonus.percent / 100)),
    selectedCollectionsHeld,
    collectionBonusPercent: ownershipBonus.percent,
    collectionBadge: ownershipBonus.badge,
    holderDays: dashboard.summary.holderDays,
    coinBalance,
    coinTier: tier.name,
    coinBoostPercent: tier.boostPercent,
    canBattle: !lastBattle,
    lastBattle: lastBattle ? serializeBattle(lastBattle) : null,
    battlePoints: progress?.battlePoints ?? 0,
    lifetimeBattlePoints: progress?.battlePointsEarned ?? progress?.battlePoints ?? 0,
    battleWins: progress?.battleWins ?? 0,
    battleLosses: progress?.battleLosses ?? 0,
    savedSquadName: loadout?.name ?? "Main Squad",
    savedSquadKeys,
    dailyEncounter: serializeEncounter(battleDay),
    battleHistory: history.map(serializeBattle)
  };
}

export async function saveBattleLoadout(profileId: string, name: string, cardKeys: string[]) {
  const uniqueKeys = Array.from(new Set(cardKeys));
  if (uniqueKeys.length !== 3) throw new Error("Choose exactly three different cards for your squad.");
  const deck = await getBattleDeck(profileId);
  const ownedKeys = new Set(deck.cards.map((card) => card.key));
  if (uniqueKeys.some((key) => !ownedKeys.has(key))) throw new Error("Every saved card must still be held by a linked wallet.");
  const loadout = await db.battleLoadout.upsert({
    where: { userId: profileId },
    create: { userId: profileId, name, cardKeys: uniqueKeys },
    update: { name, cardKeys: uniqueKeys }
  });
  return { name: loadout.name, cardKeys: loadout.cardKeys };
}

function combatCards(cards: BattleCard[]): CombatCardInput[] {
  return cards.map((card) => ({
    key: card.key,
    name: card.name,
    collectionId: card.collectionId,
    collectionName: card.collectionName,
    abilityName: card.ability.name,
    powerLevel: card.powerLevel,
    stats: { ...card.stats }
  }));
}

export async function startDailyBattle(profileId: string) {
  const battleDay = utcDay();
  const existing = await db.gameBattle.findUnique({ where: { userId_battleDay: { userId: profileId, battleDay } } });
  if (existing) return { started: false, battle: serializeBattle(existing) };
  const deck = await getBattleDeck(profileId);
  if (deck.savedSquadKeys.length !== 3) throw new Error("Save a squad of three owned cards before entering the arena.");
  const selectedCards = deck.savedSquadKeys.map((key) => deck.cards.find((card) => card.key === key)).filter((card): card is BattleCard => Boolean(card));
  if (selectedCards.length !== 3) throw new Error("One or more saved cards are no longer held. Save your squad again.");
  const enemy = dailyBattleEnemy(battleDay);
  const state = createCombatState(combatCards(selectedCards), enemy);
  const leadCard = selectedCards[0];

  try {
    const battle = await db.gameBattle.create({ data: {
        userId: profileId,
        battleDay,
        cardKey: leadCard.key,
        cardName: leadCard.name,
        cardCollection: `${new Set(selectedCards.map((card) => card.collectionName)).size} collection squad`,
        cardPower: selectedCards.reduce((total, card) => total + card.powerLevel, 0),
        abilityName: leadCard.ability.name,
        enemyId: enemy.id,
        enemyName: enemy.name,
        enemyPower: enemy.powerLevel,
        difficulty: enemy.difficulty,
        didWin: false,
        cardRoll: 0,
        enemyRoll: 0,
        damageDealt: 0,
        damageTaken: 0,
        xpReward: 0,
        leaderboardPoints: 0,
        battleVersion: 2,
        status: "IN_PROGRESS",
        squadKeys: inputJson(deck.savedSquadKeys),
        combatState: inputJson(state),
        rewardsGranted: false
      } });
    return { started: true, battle: serializeBattle(battle) };
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      const battle = await db.gameBattle.findUnique({ where: { userId_battleDay: { userId: profileId, battleDay } } });
      if (battle) return { started: false, battle: serializeBattle(battle) };
    }
    throw error;
  }
}

export async function playBattleTurn(profileId: string, action: BattleAction) {
  const battleDay = utcDay();
  const battle = await db.gameBattle.findUnique({ where: { userId_battleDay: { userId: profileId, battleDay } } });
  if (!battle) throw new Error("Start today's battle before choosing an action.");
  if (battle.battleVersion !== 2) return { advanced: false, battle: serializeBattle(battle) };
  if (battle.status !== "IN_PROGRESS") return { advanced: false, battle: serializeBattle(battle) };
  const currentState = combatState(battle.combatState);
  if (!currentState) throw new Error("Today's battle state could not be loaded.");

  const nextState = resolveCombatTurn(currentState, action, `${battle.id}:${currentState.turn + 1}:${action}`);
  const complete = nextState.status !== "IN_PROGRESS";
  const didWin = nextState.status === "VICTORY";
  const difficulty = battleDifficulty(battle.difficulty, battle.enemyId);
  const rewards = battleRewards(difficulty, didWin);
  const xpReward = complete ? rewards.xp : 0;
  const leaderboardPoints = complete ? rewards.battlePoints : 0;
  const masteryXpReward = complete ? rewards.masteryXp : 0;

  await db.$transaction(async (transaction) => {
    const updated = await transaction.gameBattle.updateMany({
      where: { id: battle.id, updatedAt: battle.updatedAt, status: "IN_PROGRESS", rewardsGranted: false },
      data: {
        status: nextState.status,
        combatState: inputJson(nextState),
        didWin,
        cardRoll: battle.cardPower,
        enemyRoll: battle.enemyPower,
        damageDealt: nextState.totalDamageDealt,
        damageTaken: nextState.totalDamageTaken,
        xpReward,
        leaderboardPoints,
        masteryXpReward,
        rewardsGranted: complete
      }
    });
    if (!updated.count) throw new Error("Battle state changed. Refresh before taking another turn.");
    if (complete) {
      await transaction.gameProgress.upsert({
        where: { userId: profileId },
        create: {
          userId: profileId,
          xp: xpReward,
          battlePoints: leaderboardPoints,
          battlePointsEarned: leaderboardPoints,
          battleWins: didWin ? 1 : 0,
          battleLosses: didWin ? 0 : 1,
          lastBattleDay: battleDay
        },
        update: {
          xp: { increment: xpReward },
          battlePoints: { increment: leaderboardPoints },
          battlePointsEarned: { increment: leaderboardPoints },
          battleWins: didWin ? { increment: 1 } : undefined,
          battleLosses: didWin ? undefined : { increment: 1 },
          lastBattleDay: battleDay
        }
      });
      const squadKeys = jsonStringArray(battle.squadKeys);
      await Promise.all(squadKeys.map((cardKey) => transaction.battleCardMastery.upsert({
        where: { userId_cardKey: { userId: profileId, cardKey } },
        create: { userId: profileId, cardKey, xp: masteryXpReward, battles: 1, wins: didWin ? 1 : 0 },
        update: { xp: { increment: masteryXpReward }, battles: { increment: 1 }, wins: didWin ? { increment: 1 } : undefined }
      })));
    }
  });

  if (complete) await redis.del(GAME_LEADERBOARD_CACHE_KEY);
  const saved = await db.gameBattle.findUnique({ where: { id: battle.id } });
  if (!saved) throw new Error("Battle result could not be loaded.");
  return { advanced: true, battle: serializeBattle(saved) };
}

export function getDailyBattleEncounter(value = new Date()) {
  return serializeEncounter(utcDay(value));
}

export async function purchaseBattleTraining(profileId: string, cardKey: string, itemId: BattleTrainingItem["id"]) {
  const item = BATTLE_TRAINING_ITEMS.find((candidate) => candidate.id === itemId);
  if (!item) throw new Error("That training option is unavailable.");
  const deck = await getBattleDeck(profileId);
  if (deck.lastBattle?.status === "IN_PROGRESS") throw new Error("Finish today's battle before training a fighter.");
  const card = deck.cards.find((candidate) => candidate.key === cardKey);
  if (!card) throw new Error("Training is only available for cards held by a linked wallet.");
  if (card.masteryLevel >= 10) throw new Error("This card has already reached Mastery Level 10.");

  const result = await db.$transaction(async (transaction) => {
    const spent = await transaction.gameProgress.updateMany({
      where: { userId: profileId, battlePoints: { gte: item.cost } },
      data: { battlePoints: { decrement: item.cost } }
    });
    if (!spent.count) throw new Error(`You need ${item.cost} Battle Points for ${item.name}.`);
    const mastery = await transaction.battleCardMastery.upsert({
      where: { userId_cardKey: { userId: profileId, cardKey } },
      create: { userId: profileId, cardKey, xp: item.masteryXp },
      update: { xp: { increment: item.masteryXp } }
    });
    await transaction.battlePurchase.create({
      data: { userId: profileId, itemId: item.id, itemName: item.name, cost: item.cost, cardKey, masteryXp: item.masteryXp }
    });
    const progress = await transaction.gameProgress.findUnique({ where: { userId: profileId }, select: { battlePoints: true } });
    return { mastery, battlePoints: progress?.battlePoints ?? 0 };
  });

  const previousMasteryLevels = card.masteryLevel - 1;
  const config = BATTLE_CARD_COLLECTIONS[card.collectionId];
  const baseStats = { ...card.stats };
  addStat(baseStats, config.mainStat, previousMasteryLevels * -2);
  addStat(baseStats, "health", -previousMasteryLevels);
  addStat(baseStats, "specialPower", Math.floor(previousMasteryLevels / 3) * -2);
  const updatedCard = applyBattleMastery({
    ...card,
    stats: baseStats,
    boosts: card.boosts.filter((boost) => !boost.startsWith("Mastery Level"))
  }, result.mastery, deck.coinBoostPercent);
  return {
    item,
    battlePoints: result.battlePoints,
    card: updatedCard
  };
}
