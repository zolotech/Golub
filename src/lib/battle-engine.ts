import {
  BATTLE_CARD_COLLECTIONS,
  BATTLE_COLLECTION_ORDER,
  type BattleCollectionId,
  type BattleStats
} from "@/config/battle-card-collections";
import projectConfig from "../../project.config";

export type BattleAction = "attack" | "ability";
export type CombatStatus = "IN_PROGRESS" | "VICTORY" | "DEFEAT";
export type BattleDifficulty = "ROOKIE" | "VETERAN" | "ELITE";

export type BattleRewards = {
  xp: number;
  battlePoints: number;
  masteryXp: number;
};

export type BattleEnemy = {
  id: string;
  name: string;
  powerLevel: number;
  difficulty: BattleDifficulty;
  stats: BattleStats;
};

export type CombatCardInput = {
  key: string;
  name: string;
  collectionId: BattleCollectionId;
  collectionName: string;
  abilityName: string;
  powerLevel: number;
  stats: BattleStats;
};

export type CombatCardState = CombatCardInput & {
  health: number;
  maxHealth: number;
  abilityCooldown: number;
  shield: number;
  dodgeNext: boolean;
};

export type CombatLogEntry = {
  turn: number;
  actor: "system" | "player" | "enemy";
  message: string;
  damage?: number;
  cardKey?: string;
};

export type CombatState = {
  version: 2;
  status: CombatStatus;
  turn: number;
  activeCardIndex: number;
  squad: CombatCardState[];
  enemy: BattleEnemy & {
    health: number;
    maxHealth: number;
    poisonDamage: number;
    poisonTurns: number;
  };
  totalDamageDealt: number;
  totalDamageTaken: number;
  log: CombatLogEntry[];
};

export type BattleBalanceRow = {
  collectionId: BattleCollectionId;
  collectionName: string;
  wins: number;
  losses: number;
  winRate: number;
  averageTurns: number;
};

export const MAX_COMBAT_TURNS = 20;
export const BATTLE_BALANCE_ORDER: BattleCollectionId[] = ["alpha-pass", "phase-blue", "phase-2", "plushie-pals", "toga-nft"];

export const BATTLE_ENEMIES: BattleEnemy[] = [
  { id: "rug-pull-goblin", name: "The Rug Pull Goblin", powerLevel: 390, difficulty: "ROOKIE", stats: { attack: 70, defence: 42, speed: 55, luck: 35, health: 235, specialPower: 52 } },
  { id: "gas-fee-dragon", name: "The Gas Fee Dragon", powerLevel: 465, difficulty: "ELITE", stats: { attack: 86, defence: 68, speed: 43, luck: 30, health: 305, specialPower: 78 } },
  { id: "wallet-drainer", name: "The Wallet Drainer", powerLevel: 440, difficulty: "VETERAN", stats: { attack: 80, defence: 56, speed: 64, luck: 50, health: 270, specialPower: 72 } },
  { id: "paper-hands-monster", name: "The Paper Hands Monster", powerLevel: 405, difficulty: "ROOKIE", stats: { attack: 73, defence: 50, speed: 49, luck: 40, health: 245, specialPower: 58 } },
  { id: "fud-beast", name: "The FUD Beast", powerLevel: 490, difficulty: "ELITE", stats: { attack: 90, defence: 64, speed: 58, luck: 55, health: 320, specialPower: 82 } }
];

const DIFFICULTY_REWARDS: Record<BattleDifficulty, { victory: BattleRewards; defeat: BattleRewards }> =
  projectConfig.rewards.battle;

export function battleRewards(difficulty: BattleDifficulty, didWin: boolean) {
  return DIFFICULTY_REWARDS[difficulty][didWin ? "victory" : "defeat"];
}

export function dailyBattleEnemy(value = new Date()) {
  const day = Math.floor(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()) / 86_400_000);
  return BATTLE_ENEMIES[((day % BATTLE_ENEMIES.length) + BATTLE_ENEMIES.length) % BATTLE_ENEMIES.length];
}

export function stableBattleHash(value: string) {
  let hash = 2_166_136_261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  return hash >>> 0;
}

function deterministicInt(seed: string, minimum: number, maximum: number) {
  const range = Math.max(1, maximum - minimum + 1);
  return minimum + stableBattleHash(seed) % range;
}

function chance(seed: string, percentage: number) {
  return deterministicInt(seed, 1, 100) <= Math.max(0, Math.min(100, percentage));
}

function activeCard(state: CombatState) {
  return state.squad[state.activeCardIndex];
}

function nextLivingCardIndex(state: CombatState, fromIndex = 0) {
  for (let index = Math.max(0, fromIndex); index < state.squad.length; index += 1) {
    if (state.squad[index].health > 0) return index;
  }
  for (let index = 0; index < Math.max(0, fromIndex); index += 1) {
    if (state.squad[index].health > 0) return index;
  }
  return -1;
}

function addLog(state: CombatState, entry: Omit<CombatLogEntry, "turn">) {
  state.log.push({ turn: state.turn, ...entry });
  state.log = state.log.slice(-60);
}

function baseDamage(attack: number, speed: number, defence: number, seed: string) {
  const variance = deterministicInt(seed, -6, 8);
  return Math.max(6, Math.round(attack * 0.72 + speed * 0.12 - defence * 0.32 + variance));
}

function finishCombat(state: CombatState, status: Exclude<CombatStatus, "IN_PROGRESS">) {
  state.status = status;
  addLog(state, {
    actor: "system",
    message: status === "VICTORY" ? `${state.enemy.name} has been defeated.` : "Your squad has been defeated."
  });
}

export function createCombatState(cards: CombatCardInput[], enemy: BattleEnemy): CombatState {
  if (cards.length !== 3) throw new Error("A battle squad must contain exactly three cards.");
  return {
    version: 2,
    status: "IN_PROGRESS",
    turn: 0,
    activeCardIndex: 0,
    squad: cards.map((card) => ({
      ...card,
      stats: { ...card.stats },
      health: card.stats.health,
      maxHealth: card.stats.health,
      abilityCooldown: 0,
      shield: 0,
      dodgeNext: false
    })),
    enemy: {
      ...enemy,
      stats: { ...enemy.stats },
      health: enemy.stats.health,
      maxHealth: enemy.stats.health,
      poisonDamage: 0,
      poisonTurns: 0
    },
    totalDamageDealt: 0,
    totalDamageTaken: 0,
    log: [{ turn: 0, actor: "system", message: `Your squad entered the arena against ${enemy.name}.` }]
  };
}

function applyEnemyDamage(state: CombatState, amount: number, card: CombatCardState, message: string) {
  state.enemy.health = Math.max(0, state.enemy.health - amount);
  state.totalDamageDealt += amount;
  addLog(state, { actor: "player", cardKey: card.key, damage: amount, message });
  if (state.enemy.health === 0) finishCombat(state, "VICTORY");
}

function playerAttack(state: CombatState, card: CombatCardState, seed: string) {
  let damage = baseDamage(card.stats.attack, card.stats.speed, state.enemy.stats.defence, `${seed}:attack`);
  if (card.collectionId === "alpha-pass") damage = Math.round(damage * 1.22);
  if (card.collectionId === "phase-blue") damage = Math.round(damage * 0.82);
  if (card.collectionId === "phase-2") damage = Math.round(damage * 0.65);
  const criticalChance = Math.min(28, 5 + card.stats.luck * 0.18);
  const critical = chance(`${seed}:critical`, criticalChance);
  if (critical) damage = Math.round(damage * 1.45);
  applyEnemyDamage(state, damage, card, `${card.name} attacked for ${damage} damage${critical ? " with a critical hit" : ""}.`);
}

function playerAbility(state: CombatState, card: CombatCardState, seed: string) {
  const normalDamage = baseDamage(card.stats.attack, card.stats.speed, state.enemy.stats.defence, `${seed}:ability`);
  card.abilityCooldown = 3;

  if (card.collectionId === "alpha-pass") {
    const shield = Math.max(24, Math.round(card.stats.defence * 0.4 + card.stats.specialPower * 0.4));
    card.shield += shield;
    applyEnemyDamage(state, Math.round(normalDamage * 0.82), card, `${card.name} used Alpha Shield, gaining ${shield} shield.`);
    return;
  }
  if (card.collectionId === "phase-blue") {
    const damage = Math.round(normalDamage * 1.05 + card.stats.speed * 0.05);
    applyEnemyDamage(state, damage, card, `${card.name} used Bull Charge for ${damage} damage.`);
    return;
  }
  if (card.collectionId === "toga-nft") {
    const damage = Math.round(normalDamage * 0.72);
    const poisonDamage = Math.max(7, Math.round(card.stats.specialPower * 0.11 + card.stats.luck * 0.05));
    state.enemy.poisonDamage = Math.max(state.enemy.poisonDamage, poisonDamage);
    state.enemy.poisonTurns = Math.max(state.enemy.poisonTurns, 3);
    applyEnemyDamage(state, damage, card, `${card.name} used Toga Trick for ${damage} damage and applied ${poisonDamage} poison.`);
    return;
  }
  if (card.collectionId === "phase-2") {
    let damage = Math.round(normalDamage * 0.86 + card.stats.specialPower * 0.03);
    const critical = chance(`${seed}:smash-critical`, Math.min(32, 8 + card.stats.luck * 0.18));
    if (critical) damage = Math.round(damage * 1.35);
    applyEnemyDamage(state, damage, card, `${card.name} used Hybrid Smash for ${damage} damage${critical ? " with a critical hit" : ""}.`);
    return;
  }

  const damage = Math.round(normalDamage * 0.95);
  card.dodgeNext = true;
  applyEnemyDamage(state, damage, card, `${card.name} used Plushie Dodge for ${damage} damage and prepared to evade.`);
}

function enemyAttack(state: CombatState, card: CombatCardState, seed: string) {
  if (card.dodgeNext) {
    card.dodgeNext = false;
    addLog(state, { actor: "enemy", cardKey: card.key, message: `${card.name} dodged ${state.enemy.name}'s attack.` });
    return;
  }
  if (card.collectionId === "plushie-pals") {
    const passiveDodgeChance = Math.min(32, 5 + (card.stats.speed + card.stats.luck) * 0.09);
    if (chance(`${seed}:passive-dodge`, passiveDodgeChance)) {
      addLog(state, { actor: "enemy", cardKey: card.key, message: `${card.name}'s speed avoided the attack.` });
      return;
    }
  }

  let damage = baseDamage(state.enemy.stats.attack, state.enemy.stats.speed, card.stats.defence, `${seed}:enemy-attack`);
  if (card.collectionId === "alpha-pass") damage = Math.round(damage * 0.62);
  if (state.turn % 4 === 0) damage = Math.round(damage * 1.25 + state.enemy.stats.specialPower * 0.08);
  const blocked = Math.min(card.shield, damage);
  card.shield -= blocked;
  damage -= blocked;
  card.health = Math.max(0, card.health - damage);
  state.totalDamageTaken += damage;
  addLog(state, {
    actor: "enemy",
    cardKey: card.key,
    damage,
    message: `${state.enemy.name} dealt ${damage} damage to ${card.name}${blocked ? ` (${blocked} blocked)` : ""}.`
  });

  if (card.health === 0) {
    addLog(state, { actor: "system", cardKey: card.key, message: `${card.name} was knocked out.` });
    const nextIndex = nextLivingCardIndex(state, state.activeCardIndex + 1);
    if (nextIndex < 0) finishCombat(state, "DEFEAT");
    else {
      state.activeCardIndex = nextIndex;
      addLog(state, { actor: "system", cardKey: activeCard(state).key, message: `${activeCard(state).name} entered the fight.` });
    }
  }
}

function applyPoison(state: CombatState) {
  if (state.enemy.poisonTurns <= 0 || state.enemy.poisonDamage <= 0) return;
  const damage = Math.min(state.enemy.health, state.enemy.poisonDamage);
  state.enemy.health -= damage;
  state.enemy.poisonTurns -= 1;
  state.totalDamageDealt += damage;
  addLog(state, { actor: "player", damage, message: `${state.enemy.name} took ${damage} poison damage.` });
  if (state.enemy.poisonTurns === 0) state.enemy.poisonDamage = 0;
  if (state.enemy.health === 0) finishCombat(state, "VICTORY");
}

export function resolveCombatTurn(previous: CombatState, action: BattleAction, seed: string): CombatState {
  if (previous.status !== "IN_PROGRESS") return structuredClone(previous);
  const state = structuredClone(previous);
  state.turn += 1;
  const current = activeCard(state);
  current.abilityCooldown = Math.max(0, current.abilityCooldown - 1);
  applyPoison(state);
  if (state.status !== "IN_PROGRESS") return state;

  const playerFirst = current.stats.speed + deterministicInt(`${seed}:player-speed`, 1, 30) >=
    state.enemy.stats.speed + deterministicInt(`${seed}:enemy-speed`, 1, 30);
  const useAbility = action === "ability" && current.abilityCooldown === 0;

  const movePlayer = () => {
    const card = activeCard(state);
    if (card.health <= 0 || state.status !== "IN_PROGRESS") return;
    if (useAbility && card.key === current.key) playerAbility(state, card, seed);
    else playerAttack(state, card, seed);
  };
  const moveEnemy = () => {
    if (state.enemy.health <= 0 || state.status !== "IN_PROGRESS") return;
    enemyAttack(state, activeCard(state), seed);
  };

  if (playerFirst) {
    movePlayer();
    moveEnemy();
  } else {
    moveEnemy();
    movePlayer();
  }

  if (state.status === "IN_PROGRESS" && state.turn >= MAX_COMBAT_TURNS) finishCombat(state, "DEFEAT");
  return state;
}

function baseSimulationCard(collectionId: BattleCollectionId, index: number): CombatCardInput {
  const config = BATTLE_CARD_COLLECTIONS[collectionId];
  return {
    key: `${collectionId}:simulation-${index}`,
    name: `${config.name} Test Card ${index}`,
    collectionId,
    collectionName: config.name,
    abilityName: config.ability.name,
    powerLevel: 0,
    stats: { ...config.baseStats }
  };
}

export function simulateCollectionBalance(samplesPerCollection = 100): BattleBalanceRow[] {
  return BATTLE_BALANCE_ORDER.map((collectionId) => {
    let wins = 0;
    let totalTurns = 0;
    for (let sample = 0; sample < samplesPerCollection; sample += 1) {
      const enemy = BATTLE_ENEMIES[sample % BATTLE_ENEMIES.length];
      let state = createCombatState([0, 1, 2].map((index) => baseSimulationCard(collectionId, index)), enemy);
      while (state.status === "IN_PROGRESS") {
        const card = activeCard(state);
        const action: BattleAction = card.abilityCooldown === 0 ? "ability" : "attack";
        state = resolveCombatTurn(state, action, `balance:${collectionId}:${sample}:${state.turn + 1}`);
      }
      if (state.status === "VICTORY") wins += 1;
      totalTurns += state.turn;
    }
    const losses = samplesPerCollection - wins;
    return {
      collectionId,
      collectionName: BATTLE_CARD_COLLECTIONS[collectionId].name,
      wins,
      losses,
      winRate: Math.round((wins / samplesPerCollection) * 1_000) / 10,
      averageTurns: Math.round((totalTurns / samplesPerCollection) * 10) / 10
    };
  });
}
