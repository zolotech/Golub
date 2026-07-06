import assert from "node:assert/strict";
import test from "node:test";
import { BATTLE_CARD_COLLECTIONS } from "@/config/battle-card-collections";
import { battleCoinTier, battleMasteryLevel, buildBattleCard } from "@/lib/battle-cards";

const context = { holderDays: 0, coinBoostPercent: 0, collectionOwned: 1 };

test("rarer Phase Two traits create stronger cards", () => {
  const common = buildBattleCard({ tokenId: "1", name: "Common", imageUrl: null, traits: [{ traitType: "Horns", value: "Common Horn", prevalence: 0.08 }] }, BATTLE_CARD_COLLECTIONS["phase-2"], context);
  const legendary = buildBattleCard({ tokenId: "2", name: "Legendary", imageUrl: null, traits: [{ traitType: "Horns", value: "Black Horn", prevalence: 0.0075 }] }, BATTLE_CARD_COLLECTIONS["phase-2"], context);
  assert.equal(common.rarity, "Standard");
  assert.equal(legendary.rarity, "Legendary");
  assert.ok(legendary.stats.attack > common.stats.attack);
  assert.ok(legendary.powerLevel > common.powerLevel);
});

test("empty Phase Two traits do not receive bonuses", () => {
  const base = buildBattleCard({ tokenId: "3", name: "Base", imageUrl: null, traits: [] }, BATTLE_CARD_COLLECTIONS["phase-2"], context);
  const none = buildBattleCard({ tokenId: "4", name: "None", imageUrl: null, traits: [{ traitType: "Horns", value: "None", prevalence: 0.0001 }] }, BATTLE_CARD_COLLECTIONS["phase-2"], context);
  assert.deepEqual(none.stats, base.stats);
  assert.equal(none.rarity, "Standard");
});

test("TOGA Coin card boosts use the holder thresholds", () => {
  assert.deepEqual(battleCoinTier(199_999), { name: "No boost", boostPercent: 0 });
  assert.deepEqual(battleCoinTier(200_000), { name: "Warrior", boostPercent: 5 });
  assert.deepEqual(battleCoinTier(1_000_000), { name: "Whale", boostPercent: 10 });
  assert.deepEqual(battleCoinTier(2_500_000), { name: "Leviathan", boostPercent: 15 });
});

test("card mastery advances every 100 XP and caps at level 10", () => {
  assert.equal(battleMasteryLevel(0), 1);
  assert.equal(battleMasteryLevel(99), 1);
  assert.equal(battleMasteryLevel(100), 2);
  assert.equal(battleMasteryLevel(899), 9);
  assert.equal(battleMasteryLevel(900), 10);
  assert.equal(battleMasteryLevel(10_000), 10);
});
