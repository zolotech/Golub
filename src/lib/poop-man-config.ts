export const POOP_MAN_GAME_ID = "poop-man";
export const POOP_MAN_LIVES = 3;
export const POOP_MAN_TICK_MS = 125;
export const POOP_MAN_TIME_BONUS_LIMIT_MS = 180_000;

export type MazePoint = { x: number; y: number };
export type PoopManEnemyKind = "paper" | "rug" | "minter";
export type PoopManTheme = {
  background: [string, string, string];
  wall: string;
  wallAccent: string;
  floor: string;
  portal: string;
};

export type PoopManLevel = {
  id: 1 | 2 | 3;
  name: string;
  subtitle: string;
  description: string;
  map: readonly string[];
  enemies: ReadonlyArray<{ marker: string; kind: PoopManEnemyKind; direction: "left" | "right" }>;
  poopTotal: number;
  sheeshTotal: number;
  keyTotal: number;
  boogerTotal: number;
  enemyMoveBonus: number;
  theme: PoopManTheme;
};

const BASE_MAP = [
  "#####################",
  "#P........#........E#",
  "#.######..#..######.#",
  "#....G......#.......#",
  "###.#####.#.#.#####.#",
  "#...#.....#.#.....#.#",
  "#.#.#.###.#.#.###.#.#",
  "#.#...#..D.K.D..#.#.#",
  "#.###.#.#####.#.###.#",
  "#.....#...#...#.....#",
  "#####.###.#.###.#####",
  "#.......A.I.B.......#",
  "#.###.####.####.###.#",
  "#D..#.....#.....#..D#",
  "#.#.#.###.#.###.#.#.#",
  "#1....2.......3.....#",
  "#####################"
] as const;

function mirrorMap(map: readonly string[]) {
  return map.map((row) => [...row].reverse().join(""));
}

function rotateMap(map: readonly string[]) {
  return [...map].reverse().map((row) => [...row].reverse().join(""));
}

function replaceNthOpen(map: readonly string[], openIndex: number, marker: string) {
  let current = 0;
  return map.map((row) => [...row].map((cell) => {
    if (cell !== ".") return cell;
    if (current++ !== openIndex) return cell;
    return marker;
  }).join(""));
}

function countCell(map: readonly string[], cell: string) {
  return map.reduce((total, row) => total + [...row].filter((entry) => entry === cell).length, 0);
}

function makeLevel(input: Omit<PoopManLevel, "poopTotal" | "sheeshTotal" | "keyTotal" | "boogerTotal">): PoopManLevel {
  return {
    ...input,
    poopTotal: countCell(input.map, "."),
    sheeshTotal: countCell(input.map, "D"),
    keyTotal: countCell(input.map, "K"),
    boogerTotal: countCell(input.map, "G")
  };
}

const BULL_RUN_MAP = replaceNthOpen(mirrorMap(BASE_MAP), 34, "4");
const GATEWAY_CORE_MAP = replaceNthOpen(replaceNthOpen(rotateMap(BASE_MAP), 20, "4"), 72, "5");

export const POOP_MAN_LEVELS = [
  makeLevel({
    id: 1,
    name: "Bour Cave",
    subtitle: "The First Flush",
    description: "Learn the maze, power up and escape the original Bourverse gateway.",
    map: BASE_MAP,
    enemies: [
      { marker: "1", kind: "paper", direction: "right" },
      { marker: "2", kind: "rug", direction: "right" },
      { marker: "3", kind: "minter", direction: "left" }
    ],
    enemyMoveBonus: 0,
    theme: { background: ["#120b24", "#20103a", "#07161c"], wall: "#352548", wallAccent: "#7b3db2", floor: "#160e25", portal: "#70ef43" }
  }),
  makeLevel({
    id: 2,
    name: "Bull Run Street",
    subtitle: "Market Mayhem",
    description: "A mirrored market maze with an extra Rug Puller and tighter pursuit.",
    map: BULL_RUN_MAP,
    enemies: [
      { marker: "1", kind: "paper", direction: "left" },
      { marker: "2", kind: "rug", direction: "left" },
      { marker: "3", kind: "minter", direction: "right" },
      { marker: "4", kind: "rug", direction: "right" }
    ],
    enemyMoveBonus: 1,
    theme: { background: ["#071b16", "#0f3425", "#11110a"], wall: "#264531", wallAccent: "#75d43e", floor: "#0b1e17", portal: "#65f13c" }
  }),
  makeLevel({
    id: 3,
    name: "Gateway Core",
    subtitle: "Rug Pull Hell",
    description: "Five animated enemies guard the final portal and its largest level bonus.",
    map: GATEWAY_CORE_MAP,
    enemies: [
      { marker: "1", kind: "paper", direction: "left" },
      { marker: "2", kind: "rug", direction: "right" },
      { marker: "3", kind: "minter", direction: "left" },
      { marker: "4", kind: "rug", direction: "left" },
      { marker: "5", kind: "minter", direction: "right" }
    ],
    enemyMoveBonus: 1,
    theme: { background: ["#260b10", "#3b111b", "#11070f"], wall: "#4a242c", wallAccent: "#e44c47", floor: "#210d13", portal: "#cf62ff" }
  })
] as const satisfies readonly PoopManLevel[];

export const POOP_MAN_MAP = POOP_MAN_LEVELS[0].map;
export const POOP_MAN_WIDTH = POOP_MAN_MAP[0].length;
export const POOP_MAN_HEIGHT = POOP_MAN_MAP.length;
export const POOP_MAN_POOP_TOTAL = POOP_MAN_LEVELS[0].poopTotal;
export const POOP_MAN_SHEESH_TOTAL = POOP_MAN_LEVELS[0].sheeshTotal;
export const POOP_MAN_KEY_TOTAL = POOP_MAN_LEVELS[0].keyTotal;

export function getPoopManLevel(level: number) {
  const selected = POOP_MAN_LEVELS.find((entry) => entry.id === level);
  if (!selected) throw new Error("Maze level is invalid.");
  return selected;
}

export function findMazeCell(map: readonly string[], cell: string): MazePoint {
  const y = map.findIndex((row) => row.includes(cell));
  if (y < 0) throw new Error(`Maze cell ${cell} is missing.`);
  return { x: map[y].indexOf(cell), y };
}

export function isMazeWall(map: readonly string[], x: number, y: number) {
  return y < 0 || y >= map.length || x < 0 || x >= map[0].length || map[y][x] === "#";
}

export function getPoopManCompletionBonus(durationMs: number, lives: number, level = 1) {
  const timeBonus = Math.max(0, Math.floor((POOP_MAN_TIME_BONUS_LIMIT_MS - durationMs) / 1000) * 10);
  return level * 1_000 + lives * 250 + timeBonus;
}

export function getPoopManBaseScore(input: {
  poop: number;
  sheesh: number;
  keys: number;
  enemiesDefeated: number;
}) {
  return input.poop * 10 + input.sheesh * 100 + input.keys * 250 + input.enemiesDefeated * 300;
}
