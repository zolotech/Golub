import test from "node:test";
import assert from "node:assert/strict";
import {
  getPoopManBaseScore,
  getPoopManCompletionBonus,
  POOP_MAN_LEVELS
} from "@/lib/poop-man-config";
import { validatePoopManScore } from "@/lib/poop-man-leaderboard";

for (const level of POOP_MAN_LEVELS) {
  test(`level ${level.id} is fully reachable`, () => {
    const startY = level.map.findIndex((row) => row.includes("P"));
    const startX = level.map[startY].indexOf("P");
    const pending = [[startX, startY]];
    const visited = new Set<string>();
    while (pending.length) {
      const [x, y] = pending.shift()!;
      const key = `${x},${y}`;
      if (visited.has(key) || level.map[y]?.[x] === "#" || level.map[y]?.[x] === undefined) continue;
      visited.add(key);
      pending.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    const openCells = level.map.flatMap((row, y) => [...row].map((cell, x) => ({ cell, key: `${x},${y}` }))).filter(({ cell }) => cell !== "#");
    assert.equal(openCells.filter(({ key }) => !visited.has(key)).length, 0);
    assert.equal(level.map.every((row) => row.length === level.map[0].length), true);
  });
}

test("accepts a completed level three score", () => {
  const level = POOP_MAN_LEVELS[2];
  const durationMs = 90_000;
  const metrics = { poop: level.poopTotal, sheesh: level.sheeshTotal, keys: level.keyTotal, lives: 2, level: level.id, durationMs, enemiesDefeated: 4, bourishBonus: 300, boogerBombs: 1, skin: "phase-blue", completed: true };
  const score = getPoopManBaseScore(metrics) + metrics.bourishBonus + getPoopManCompletionBonus(durationMs, metrics.lives, metrics.level);
  assert.equal(validatePoopManScore(new Date(0), new Date(durationMs), { ...metrics, score }).expectedScore, score);
});

test("rejects collectibles beyond the selected maze", () => {
  const level = POOP_MAN_LEVELS[0];
  const input = { score: 999_999, poop: level.poopTotal + 1, sheesh: 0, keys: 0, lives: 0, level: level.id, durationMs: 60_000, enemiesDefeated: 0, bourishBonus: 0, boogerBombs: 0, skin: "bourey", completed: false };
  assert.throws(() => validatePoopManScore(new Date(0), new Date(60_000), input), /Collectible count/);
});
