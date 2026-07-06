import assert from "node:assert/strict";
import test from "node:test";
import { validateBoureyScore } from "@/lib/bourey-leaderboard";

const start = new Date("2026-06-29T10:00:00.000Z");
const finish = new Date("2026-06-29T10:00:20.000Z");

test("accepts a score matching distance, gateways and collectibles", () => {
  assert.deepEqual(validateBoureyScore(start, finish, { distance: 420, gateways: 8, poop: 6, score: 1_170 }), {
    durationMs: 20_000,
    expectedScore: 1_170
  });
});

test("rejects a score that does not match the game formula", () => {
  assert.throws(() => validateBoureyScore(start, finish, { distance: 420, gateways: 8, poop: 6, score: 9_999 }), /formula/);
});

test("rejects impossible distance and collectible totals", () => {
  assert.throws(() => validateBoureyScore(start, finish, { distance: 2_000, gateways: 8, poop: 6, score: 2_750 }), /Distance/);
  assert.throws(() => validateBoureyScore(start, finish, { distance: 420, gateways: 3, poop: 9, score: 870 }), /Collectible/);
});
