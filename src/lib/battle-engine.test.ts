import assert from "node:assert/strict";
import test from "node:test";
import { BATTLE_CARD_COLLECTIONS } from "@/config/battle-card-collections";
import { calculatePowerLevel } from "@/lib/battle-cards";
import {
  BATTLE_BALANCE_ORDER,
  BATTLE_ENEMIES,
  MAX_COMBAT_TURNS,
  battleRewards,
  createCombatState,
  dailyBattleEnemy,
  resolveCombatTurn,
  simulateCollectionBalance,
  type CombatCardInput
} from "@/lib/battle-engine";

function card(collectionId: keyof typeof BATTLE_CARD_COLLECTIONS, index: number): CombatCardInput {
  const config = BATTLE_CARD_COLLECTIONS[collectionId];
  return {
    key: `${collectionId}:${index}`,
    name: `${config.name} #${index}`,
    collectionId,
    collectionName: config.name,
    abilityName: config.ability.name,
    powerLevel: 400,
    stats: { ...config.baseStats }
  };
}

test("combat is deterministic for the same state and seed", () => {
  const initial = createCombatState([card("phase-blue", 1), card("alpha-pass", 2), card("phase-2", 3)], BATTLE_ENEMIES[0]);
  assert.deepEqual(resolveCombatTurn(initial, "ability", "same-seed"), resolveCombatTurn(initial, "ability", "same-seed"));
});

test("a fight always finishes within the turn cap", () => {
  let state = createCombatState([card("alpha-pass", 1), card("alpha-pass", 2), card("alpha-pass", 3)], BATTLE_ENEMIES[4]);
  while (state.status === "IN_PROGRESS") {
    state = resolveCombatTurn(state, state.turn % 3 === 0 ? "ability" : "attack", `cap:${state.turn}`);
  }
  assert.ok(state.turn <= MAX_COMBAT_TURNS);
});

test("collection simulations remain inside the broad playable balance band", () => {
  const report = simulateCollectionBalance(100);
  assert.equal(report.length, 5);
  report.forEach((row) => {
    assert.ok(row.winRate >= 20, `${row.collectionName} win rate is too low: ${row.winRate}%`);
    assert.ok(row.winRate <= 80, `${row.collectionName} win rate is too high: ${row.winRate}%`);
    assert.ok(row.averageTurns > 0 && row.averageTurns <= MAX_COMBAT_TURNS);
  });
  assert.deepEqual(report.map((row) => row.collectionId), BATTLE_BALANCE_ORDER);
  for (let index = 0; index < report.length - 1; index += 1) {
    assert.ok(report[index].winRate > report[index + 1].winRate, `${report[index].collectionName} must rank above ${report[index + 1].collectionName}`);
  }
});

test("base card power follows the intended collection hierarchy", () => {
  const powers = BATTLE_BALANCE_ORDER.map((collectionId) => {
    const config = BATTLE_CARD_COLLECTIONS[collectionId];
    return calculatePowerLevel(config.baseStats, 0, config.powerRatingMultiplier);
  });
  for (let index = 0; index < powers.length - 1; index += 1) {
    assert.ok(powers[index] > powers[index + 1], `${BATTLE_BALANCE_ORDER[index]} must rate above ${BATTLE_BALANCE_ORDER[index + 1]}`);
  }
});

test("the daily enemy rotates globally by UTC day", () => {
  const dayOne = new Date("2026-06-28T23:59:59.000Z");
  const sameDay = new Date("2026-06-28T00:00:01.000Z");
  const nextDay = new Date("2026-06-29T00:00:00.000Z");
  assert.equal(dailyBattleEnemy(dayOne).id, dailyBattleEnemy(sameDay).id);
  assert.notEqual(dailyBattleEnemy(dayOne).id, dailyBattleEnemy(nextDay).id);
});

test("harder enemies grant larger battle and mastery rewards", () => {
  const rookie = battleRewards("ROOKIE", true);
  const veteran = battleRewards("VETERAN", true);
  const elite = battleRewards("ELITE", true);
  assert.ok(veteran.xp > rookie.xp && elite.xp > veteran.xp);
  assert.ok(veteran.battlePoints > rookie.battlePoints && elite.battlePoints > veteran.battlePoints);
  assert.ok(veteran.masteryXp > rookie.masteryXp && elite.masteryXp > veteran.masteryXp);
});
