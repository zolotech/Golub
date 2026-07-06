"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  findMazeCell,
  getPoopManCompletionBonus,
  getPoopManLevel,
  isMazeWall,
  POOP_MAN_HEIGHT,
  POOP_MAN_LEVELS,
  POOP_MAN_LIVES,
  POOP_MAN_TICK_MS,
  POOP_MAN_WIDTH,
  type PoopManLevel,
  type MazePoint
} from "@/lib/poop-man-config";

type GameMode = "menu" | "playing" | "paused" | "gameover" | "complete";
type Direction = "up" | "down" | "left" | "right";
type EnemyKind = "paper" | "rug" | "minter";
type PowerUp = "diamond" | "armour" | "bourish" | "booger";
type PlayerSkin = "bourey" | "bulley" | "phase-two" | "toga" | "alpha" | "phase-blue";

type MovingEntity = MazePoint & {
  previousX: number;
  previousY: number;
  spawnX: number;
  spawnY: number;
  direction: Direction;
};

type Enemy = MovingEntity & {
  kind: EnemyKind;
  recoveringTicks: number;
};

type RunState = {
  level: PoopManLevel;
  skin: PlayerSkin;
  player: MovingEntity;
  enemies: Enemy[];
  poop: Set<string>;
  sheesh: Set<string>;
  keys: Set<string>;
  powerUps: Map<string, PowerUp>;
  exit: MazePoint;
  queuedDirection: Direction;
  score: number;
  poopCollected: number;
  sheeshCollected: number;
  keysCollected: number;
  enemiesDefeated: number;
  bourishBonus: number;
  boogerBombs: number;
  boogerBombsUsed: number;
  lives: number;
  armour: boolean;
  diamondUntil: number;
  bourishUntil: number;
  invulnerableTicks: number;
  tick: number;
  startedAt: number;
};

type HudState = {
  level: number;
  levelName: string;
  score: number;
  best: number;
  poop: number;
  sheesh: number;
  keys: number;
  poopTotal: number;
  sheeshTotal: number;
  keyTotal: number;
  boogerBombs: number;
  lives: number;
  armour: boolean;
  diamondSeconds: number;
  bourishSeconds: number;
  durationMs: number;
};

type LeaderboardEntry = {
  rank: number;
  profileId: string;
  profilePath: string;
  displayName: string | null;
  avatarUrl: string | null;
  score: number;
  poop: number;
  sheesh: number;
  keys: number;
  lives: number;
  completed: boolean;
  durationMs: number;
};

type LeaderboardState = {
  entries: LeaderboardEntry[];
  current: (Omit<LeaderboardEntry, "profileId" | "profilePath" | "displayName" | "avatarUrl">) | null;
};

type ArtAssets = {
  atlas: HTMLImageElement | null;
  texture: HTMLImageElement | null;
};

type SpriteCrop = { x: number; y: number; width: number; height: number };
type SpriteName = PlayerSkin | EnemyKind | "poop" | "sheesh" | "key" | "diamondHands" | "armour" | "bourish" | "booger";

const CELL_SIZE = 40;
const CANVAS_WIDTH = POOP_MAN_WIDTH * CELL_SIZE;
const CANVAS_HEIGHT = POOP_MAN_HEIGHT * CELL_SIZE;
const DIRECTIONS: Record<Direction, MazePoint> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 }
};
const OPPOSITE: Record<Direction, Direction> = { up: "down", down: "up", left: "right", right: "left" };
const SPRITES: Record<SpriteName, SpriteCrop> = {
  bourey: { x: 384, y: 46, width: 88, height: 132 },
  bulley: { x: 836, y: 48, width: 86, height: 137 },
  "phase-two": { x: 939, y: 48, width: 88, height: 137 },
  toga: { x: 1042, y: 48, width: 86, height: 137 },
  alpha: { x: 939, y: 186, width: 88, height: 132 },
  "phase-blue": { x: 1041, y: 186, width: 88, height: 132 },
  paper: { x: 1182, y: 47, width: 84, height: 116 },
  rug: { x: 1287, y: 47, width: 84, height: 116 },
  minter: { x: 1393, y: 47, width: 84, height: 116 },
  poop: { x: 19, y: 423, width: 78, height: 70 },
  sheesh: { x: 101, y: 422, width: 82, height: 72 },
  key: { x: 188, y: 420, width: 78, height: 76 },
  diamondHands: { x: 15, y: 572, width: 94, height: 88 },
  armour: { x: 205, y: 571, width: 89, height: 88 },
  bourish: { x: 273, y: 665, width: 82, height: 80 },
  booger: { x: 111, y: 665, width: 85, height: 80 }
};

const SKINS: Array<{ id: PlayerSkin; name: string; unlock: string }> = [
  { id: "bourey", name: "Bourey", unlock: "Default" },
  { id: "bulley", name: "Bulley", unlock: "V2 skin" },
  { id: "phase-two", name: "Phase Two", unlock: "V2 skin" },
  { id: "toga", name: "Toga Bear", unlock: "V2 skin" },
  { id: "alpha", name: "Alpha Bear", unlock: "V2 skin" },
  { id: "phase-blue", name: "Phase Blue", unlock: "V2 skin" }
];

function cellKey(x: number, y: number) {
  return `${x},${y}`;
}

function makeEntity(point: MazePoint, direction: Direction): MovingEntity {
  return { ...point, previousX: point.x, previousY: point.y, spawnX: point.x, spawnY: point.y, direction };
}

function createRun(levelId = 1, skin: PlayerSkin = "bourey"): RunState {
  const level = getPoopManLevel(levelId);
  const poop = new Set<string>();
  const sheesh = new Set<string>();
  const keys = new Set<string>();
  const powerUps = new Map<string, PowerUp>();
  level.map.forEach((row, y) => [...row].forEach((cell, x) => {
    const key = cellKey(x, y);
    if (cell === ".") poop.add(key);
    if (cell === "D") sheesh.add(key);
    if (cell === "K") keys.add(key);
    if (cell === "I") powerUps.set(key, "diamond");
    if (cell === "A") powerUps.set(key, "armour");
    if (cell === "B") powerUps.set(key, "bourish");
    if (cell === "G") powerUps.set(key, "booger");
  }));
  const playerPoint = findMazeCell(level.map, "P");
  return {
    level,
    skin,
    player: makeEntity(playerPoint, "right"),
    enemies: level.enemies.map(({ marker, kind, direction }) => ({ ...makeEntity(findMazeCell(level.map, marker), direction), kind, recoveringTicks: 0 })),
    poop,
    sheesh,
    keys,
    powerUps,
    exit: findMazeCell(level.map, "E"),
    queuedDirection: "right",
    score: 0,
    poopCollected: 0,
    sheeshCollected: 0,
    keysCollected: 0,
    enemiesDefeated: 0,
    bourishBonus: 0,
    boogerBombs: 0,
    boogerBombsUsed: 0,
    lives: POOP_MAN_LIVES,
    armour: false,
    diamondUntil: 0,
    bourishUntil: 0,
    invulnerableTicks: 0,
    tick: 0,
    startedAt: Date.now()
  };
}

function canMove(entity: MazePoint, direction: Direction, map: readonly string[]) {
  const movement = DIRECTIONS[direction];
  return !isMazeWall(map, entity.x + movement.x, entity.y + movement.y);
}

function moveEntity(entity: MovingEntity, direction: Direction, map: readonly string[]) {
  entity.previousX = entity.x;
  entity.previousY = entity.y;
  entity.direction = direction;
  if (!canMove(entity, direction, map)) return;
  entity.x += DIRECTIONS[direction].x;
  entity.y += DIRECTIONS[direction].y;
}

function validDirections(entity: MovingEntity, map: readonly string[]) {
  return (Object.keys(DIRECTIONS) as Direction[]).filter((direction) => canMove(entity, direction, map));
}

function resetEntity(entity: MovingEntity) {
  entity.x = entity.spawnX;
  entity.y = entity.spawnY;
  entity.previousX = entity.spawnX;
  entity.previousY = entity.spawnY;
}

function addScore(run: RunState, amount: number, now: number) {
  run.score += amount;
  if (run.bourishUntil > now) {
    run.score += amount;
    run.bourishBonus += amount;
  }
}

function chooseEnemyDirection(enemy: Enemy, run: RunState): Direction {
  const options = validDirections(enemy, run.level.map);
  const preferred = options.length > 1 ? options.filter((direction) => direction !== OPPOSITE[enemy.direction]) : options;
  const candidates = preferred.length ? preferred : options;
  if (!candidates.length) return OPPOSITE[enemy.direction];
  const distance = (direction: Direction) => {
    const movement = DIRECTIONS[direction];
    return Math.abs(enemy.x + movement.x - run.player.x) + Math.abs(enemy.y + movement.y - run.player.y);
  };
  if (enemy.kind === "minter") return [...candidates].sort((left, right) => distance(left) - distance(right))[0];
  if (enemy.kind === "paper") {
    const fleeing = Math.floor(run.tick / 20) % 2 === 1;
    return [...candidates].sort((left, right) => fleeing ? distance(right) - distance(left) : distance(left) - distance(right))[0];
  }
  return candidates[Math.abs((run.tick * 7 + enemy.x * 3 + enemy.y * 5) % candidates.length)];
}

function roundedRectangle(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
}

function imageReady(image: HTMLImageElement | null) {
  return Boolean(image?.complete && image.naturalWidth > 0);
}

function drawAtlasSprite(
  context: CanvasRenderingContext2D,
  atlas: HTMLImageElement,
  crop: SpriteCrop,
  x: number,
  y: number,
  width: number,
  height: number,
  radius = 8
) {
  context.save();
  roundedRectangle(context, x, y, width, height, radius);
  context.clip();
  context.drawImage(atlas, crop.x, crop.y, crop.width, crop.height, x, y, width, height);
  context.restore();
}

function drawPoop(context: CanvasRenderingContext2D, centerX: number, centerY: number, scale = 1, atlas: HTMLImageElement | null = null) {
  if (imageReady(atlas)) {
    const size = 29 * scale;
    drawAtlasSprite(context, atlas!, SPRITES.poop, centerX - size / 2, centerY - size / 2, size, size, size / 2);
    return;
  }
  context.save();
  context.translate(centerX, centerY);
  context.scale(scale, scale);
  context.fillStyle = "#b86a16";
  context.strokeStyle = "#f5b53d";
  context.lineWidth = 1.5;
  [[0, 7, 11, 7], [0, 1, 8, 6], [0, -5, 5, 5]].forEach(([x, y, radiusX, radiusY]) => {
    context.beginPath();
    context.ellipse(x, y, radiusX, radiusY, 0, 0, Math.PI * 2);
    context.fill();
    context.stroke();
  });
  context.restore();
}

function drawDiamond(context: CanvasRenderingContext2D, centerX: number, centerY: number, atlas: HTMLImageElement | null = null) {
  if (imageReady(atlas)) {
    drawAtlasSprite(context, atlas!, SPRITES.sheesh, centerX - 17, centerY - 17, 34, 34, 9);
    return;
  }
  context.save();
  context.translate(centerX, centerY);
  context.fillStyle = "#50dcff";
  context.strokeStyle = "#dffbff";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(0, -13);
  context.lineTo(13, -5);
  context.lineTo(7, 12);
  context.lineTo(-7, 12);
  context.lineTo(-13, -5);
  context.closePath();
  context.fill();
  context.stroke();
  context.restore();
}

function drawKey(context: CanvasRenderingContext2D, centerX: number, centerY: number, atlas: HTMLImageElement | null = null) {
  if (imageReady(atlas)) {
    drawAtlasSprite(context, atlas!, SPRITES.key, centerX - 17, centerY - 17, 34, 34, 9);
    return;
  }
  context.strokeStyle = "#ffc928";
  context.lineWidth = 6;
  context.beginPath();
  context.arc(centerX - 7, centerY - 7, 8, 0, Math.PI * 2);
  context.moveTo(centerX - 1, centerY - 1);
  context.lineTo(centerX + 12, centerY + 12);
  context.lineTo(centerX + 17, centerY + 7);
  context.moveTo(centerX + 8, centerY + 8);
  context.lineTo(centerX + 13, centerY + 3);
  context.stroke();
}

function drawPlayer(context: CanvasRenderingContext2D, run: RunState, x: number, y: number, diamond: boolean, armour: boolean, elapsed: number, atlas: HTMLImageElement | null = null) {
  context.save();
  const moving = run.player.x !== run.player.previousX || run.player.y !== run.player.previousY;
  const bob = moving ? Math.sin(elapsed / 75) * 2.2 : Math.sin(elapsed / 320) * 1.2;
  context.translate(x, y + bob);
  context.rotate(moving ? Math.sin(elapsed / 95) * 0.025 : 0);
  if (diamond) {
    context.shadowColor = "#63f5ff";
    context.shadowBlur = 18;
  }
  if (armour) {
    context.strokeStyle = "#e29a46";
    context.lineWidth = 5;
    context.beginPath();
    context.arc(0, 0, 18, 0, Math.PI * 2);
    context.stroke();
  }
  if (imageReady(atlas)) {
    if (run.player.direction === "left") context.scale(-1, 1);
    drawAtlasSprite(context, atlas!, SPRITES[run.skin], -22, -28, 44, 54, 13);
    context.restore();
    return;
  }
  context.fillStyle = "#6e3a1f";
  context.beginPath();
  context.arc(-10, -11, 7, 0, Math.PI * 2);
  context.arc(10, -11, 7, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "#98572f";
  context.beginPath();
  context.arc(0, -2, 15, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "#12171c";
  roundedRectangle(context, -15, -8, 30, 9, 3);
  context.fill();
  context.fillStyle = "#05080b";
  roundedRectangle(context, -15, 8, 30, 18, 8);
  context.fill();
  context.fillStyle = "#f6a620";
  context.font = "900 8px sans-serif";
  context.textAlign = "center";
  context.fillText("BOUREY", 0, 20);
  context.restore();
}

function drawEnemy(context: CanvasRenderingContext2D, enemy: Enemy, x: number, y: number, vulnerable: boolean, elapsed: number, atlas: HTMLImageElement | null = null) {
  context.save();
  const phase = enemy.spawnX * 71 + enemy.spawnY * 43;
  const bob = Math.sin((elapsed + phase) / 115) * 2.8;
  context.translate(x, y + bob);
  context.rotate(Math.sin((elapsed + phase) / 170) * 0.055);
  context.globalAlpha = enemy.recoveringTicks ? 0.35 : 1;
  if (vulnerable) {
    context.shadowColor = "#6ff7ff";
    context.shadowBlur = 12;
  }
  if (imageReady(atlas)) {
    if (enemy.direction === "left") context.scale(-1, 1);
    drawAtlasSprite(context, atlas!, SPRITES[enemy.kind], -20, -24, 40, 48, 12);
    context.restore();
    return;
  }
  context.fillStyle = enemy.kind === "paper" ? "#ffd43b" : enemy.kind === "rug" ? "#d93643" : "#24a8a8";
  context.beginPath();
  context.arc(0, 0, 15, 0, Math.PI * 2);
  context.fill();
  if (enemy.kind === "rug") {
    context.fillStyle = "#85182c";
    context.beginPath();
    context.moveTo(-17, -2);
    context.quadraticCurveTo(0, -27, 17, -2);
    context.closePath();
    context.fill();
  }
  if (enemy.kind === "minter") {
    context.fillStyle = "#174e58";
    context.beginPath();
    context.moveTo(-13, -10);
    context.lineTo(-8, -23);
    context.lineTo(-2, -12);
    context.moveTo(13, -10);
    context.lineTo(8, -23);
    context.lineTo(2, -12);
    context.fill();
  }
  context.fillStyle = "#081016";
  context.beginPath();
  context.arc(-5, -2, 2.5, 0, Math.PI * 2);
  context.arc(5, -2, 2.5, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = "#081016";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(-5, 7);
  context.lineTo(5, 7);
  context.stroke();
  context.restore();
}

function drawPowerUp(context: CanvasRenderingContext2D, centerX: number, centerY: number, type: PowerUp, elapsed: number, atlas: HTMLImageElement | null = null) {
  if (imageReady(atlas)) {
    const sprite = type === "diamond" ? SPRITES.diamondHands : type === "armour" ? SPRITES.armour : type === "bourish" ? SPRITES.bourish : SPRITES.booger;
    context.save();
    context.translate(centerX, centerY);
    context.rotate(Math.sin(elapsed / 400) * 0.08);
    context.shadowColor = type === "diamond" ? "#4df1ff" : type === "armour" ? "#d88d3e" : type === "bourish" ? "#78e51c" : "#9aff42";
    context.shadowBlur = 10;
    drawAtlasSprite(context, atlas!, sprite, -17, -17, 34, 34, 10);
    context.restore();
    return;
  }
  const colors = type === "diamond" ? ["#4df1ff", "DH"] : type === "armour" ? ["#d88d3e", "BA"] : type === "bourish" ? ["#78e51c", "2X"] : ["#9aff42", "BB"];
  context.save();
  context.translate(centerX, centerY);
  context.rotate(Math.sin(elapsed / 400) * 0.08);
  context.fillStyle = `${colors[0]}33`;
  context.strokeStyle = colors[0];
  context.lineWidth = 3;
  context.beginPath();
  context.arc(0, 0, 15, 0, Math.PI * 2);
  context.fill();
  context.stroke();
  context.fillStyle = "#ffffff";
  context.font = "900 9px sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(colors[1], 0, 1);
  context.restore();
}

function drawMaze(context: CanvasRenderingContext2D, run: RunState, interpolation: number, elapsed: number, art: ArtAssets) {
  context.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  const gradient = context.createLinearGradient(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  gradient.addColorStop(0, run.level.theme.background[0]);
  gradient.addColorStop(0.5, run.level.theme.background[1]);
  gradient.addColorStop(1, run.level.theme.background[2]);
  context.fillStyle = gradient;
  context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  if (imageReady(art.texture)) {
    context.save();
    context.globalAlpha = 0.2;
    context.drawImage(art.texture!, 0, 0, art.texture!.naturalWidth, art.texture!.naturalHeight, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    context.restore();
  }

  run.level.map.forEach((row, y) => [...row].forEach((cell, x) => {
    const left = x * CELL_SIZE;
    const top = y * CELL_SIZE;
    if (cell === "#") {
      if (imageReady(art.texture)) {
        const sourceSize = Math.floor(art.texture!.naturalWidth / 12);
        const sourceX = ((x * 5 + y * 3) % 12) * sourceSize;
        context.save();
        roundedRectangle(context, left + 1, top + 1, CELL_SIZE - 2, CELL_SIZE - 2, 8);
        context.clip();
        context.drawImage(art.texture!, sourceX, 0, sourceSize, sourceSize, left + 1, top + 1, CELL_SIZE - 2, CELL_SIZE - 2);
        context.restore();
      } else {
        context.fillStyle = (x + y) % 3 === 0 ? run.level.theme.wallAccent : run.level.theme.wall;
        roundedRectangle(context, left + 2, top + 2, CELL_SIZE - 4, CELL_SIZE - 4, 7);
        context.fill();
      }
      context.strokeStyle = (x + y) % 4 === 0 ? run.level.theme.wallAccent : run.level.theme.wall;
      context.lineWidth = 2;
      context.stroke();
      context.fillStyle = "rgba(255,255,255,0.05)";
      context.fillRect(left + 7, top + 7, CELL_SIZE - 14, 4);
    } else {
      context.strokeStyle = run.level.theme.floor;
      context.strokeRect(left, top, CELL_SIZE, CELL_SIZE);
    }
  }));

  run.poop.forEach((key) => {
    const [x, y] = key.split(",").map(Number);
    drawPoop(context, x * CELL_SIZE + CELL_SIZE / 2, y * CELL_SIZE + CELL_SIZE / 2, 0.78, art.atlas);
  });
  run.sheesh.forEach((key) => {
    const [x, y] = key.split(",").map(Number);
    drawDiamond(context, x * CELL_SIZE + CELL_SIZE / 2, y * CELL_SIZE + CELL_SIZE / 2, art.atlas);
  });
  run.keys.forEach((key) => {
    const [x, y] = key.split(",").map(Number);
    drawKey(context, x * CELL_SIZE + CELL_SIZE / 2, y * CELL_SIZE + CELL_SIZE / 2, art.atlas);
  });
  run.powerUps.forEach((type, key) => {
    const [x, y] = key.split(",").map(Number);
    drawPowerUp(context, x * CELL_SIZE + CELL_SIZE / 2, y * CELL_SIZE + CELL_SIZE / 2, type, elapsed, art.atlas);
  });

  const exitOpen = run.poop.size === 0 && run.keysCollected >= run.level.keyTotal;
  const exitX = run.exit.x * CELL_SIZE + CELL_SIZE / 2;
  const exitY = run.exit.y * CELL_SIZE + CELL_SIZE / 2;
  context.save();
  context.shadowColor = exitOpen ? run.level.theme.portal : "#ff365f";
  context.shadowBlur = 16 + Math.sin(elapsed / 250) * 5;
  context.strokeStyle = exitOpen ? "#7dff58" : "#ff4969";
  context.lineWidth = 4;
  context.beginPath();
  context.arc(exitX, exitY, 15, 0, Math.PI * 2);
  context.stroke();
  context.fillStyle = exitOpen ? "#173d1b" : "#431624";
  context.fill();
  context.fillStyle = "#ffffff";
  context.font = "900 8px sans-serif";
  context.textAlign = "center";
  context.fillText(exitOpen ? "EXIT" : "LOCK", exitX, exitY + 3);
  context.restore();

  const now = Date.now();
  run.enemies.forEach((enemy) => {
    const x = (enemy.previousX + (enemy.x - enemy.previousX) * interpolation) * CELL_SIZE + CELL_SIZE / 2;
    const y = (enemy.previousY + (enemy.y - enemy.previousY) * interpolation) * CELL_SIZE + CELL_SIZE / 2;
    drawEnemy(context, enemy, x, y, run.diamondUntil > now, elapsed, art.atlas);
  });
  const playerX = (run.player.previousX + (run.player.x - run.player.previousX) * interpolation) * CELL_SIZE + CELL_SIZE / 2;
  const playerY = (run.player.previousY + (run.player.y - run.player.previousY) * interpolation) * CELL_SIZE + CELL_SIZE / 2;
  context.globalAlpha = run.invulnerableTicks && Math.floor(elapsed / 90) % 2 ? 0.35 : 1;
  drawPlayer(context, run, playerX, playerY, run.diamondUntil > now, run.armour, elapsed, art.atlas);
  context.globalAlpha = 1;
}

function formatDuration(durationMs: number) {
  const seconds = Math.floor(durationMs / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

type GameSound = "poop" | "sheesh" | "key" | "power" | "bomb" | "hit" | "enemy" | "complete";
type AudioEngine = { context: AudioContext | null; musicTimer: number | null; step: number; muted: boolean };

function ensureAudio(engine: AudioEngine) {
  if (!engine.context) engine.context = new window.AudioContext();
  if (engine.context.state === "suspended") void engine.context.resume();
  return engine.context;
}

function playTone(engine: AudioEngine, frequency: number, duration: number, type: OscillatorType = "square", volume = 0.035, delay = 0) {
  if (engine.muted) return;
  const context = ensureAudio(engine);
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const start = context.currentTime + delay;
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + duration);
}

function playSound(engine: AudioEngine, sound: GameSound) {
  const notes: Record<GameSound, Array<[number, number, OscillatorType?, number?]>> = {
    poop: [[180, 0.07, "square", 0.025]],
    sheesh: [[660, 0.09, "sine"], [990, 0.14, "sine"]],
    key: [[523, 0.1], [784, 0.16]],
    power: [[330, 0.08, "sawtooth"], [660, 0.16, "sawtooth"]],
    bomb: [[95, 0.28, "sawtooth", 0.06], [55, 0.35, "square", 0.045]],
    hit: [[110, 0.25, "sawtooth", 0.055]],
    enemy: [[240, 0.08], [160, 0.16]],
    complete: [[392, 0.12], [523, 0.14], [659, 0.18], [784, 0.28]]
  };
  notes[sound].forEach(([frequency, duration, type, volume], index) => playTone(engine, frequency, duration, type, volume, index * 0.075));
}

function startMusic(engine: AudioEngine) {
  if (engine.muted || engine.musicTimer !== null) return;
  ensureAudio(engine);
  const melody = [196, 247, 294, 247, 220, 262, 330, 262, 174, 220, 262, 330, 196, 247, 294, 392];
  engine.musicTimer = window.setInterval(() => {
    playTone(engine, melody[engine.step++ % melody.length], 0.15, "triangle", 0.012);
  }, 230);
}

function stopMusic(engine: AudioEngine) {
  if (engine.musicTimer !== null) window.clearInterval(engine.musicTimer);
  engine.musicTimer = null;
}

function initialHud(level = POOP_MAN_LEVELS[0]): HudState {
  return {
    level: level.id,
    levelName: level.name,
    score: 0,
    best: 0,
    poop: 0,
    sheesh: 0,
    keys: 0,
    poopTotal: level.poopTotal,
    sheeshTotal: level.sheeshTotal,
    keyTotal: level.keyTotal,
    boogerBombs: 0,
    lives: POOP_MAN_LIVES,
    armour: false,
    diamondSeconds: 0,
    bourishSeconds: 0,
    durationMs: 0
  };
}

export function PoopManGame() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const runRef = useRef<RunState>(createRun());
  const modeRef = useRef<GameMode>("menu");
  const frameRef = useRef<number | null>(null);
  const previousFrameRef = useRef<number | null>(null);
  const accumulatorRef = useRef(0);
  const runIdRef = useRef<string | null>(null);
  const startingRef = useRef(false);
  const touchStartRef = useRef<MazePoint | null>(null);
  const artRef = useRef<ArtAssets>({ atlas: null, texture: null });
  const audioRef = useRef<AudioEngine>({ context: null, musicTimer: null, step: 0, muted: false });
  const [mode, setMode] = useState<GameMode>("menu");
  const [starting, setStarting] = useState(false);
  const [selectedLevel, setSelectedLevel] = useState(1);
  const [selectedSkin, setSelectedSkin] = useState<PlayerSkin>("bourey");
  const [highestUnlocked, setHighestUnlocked] = useState(1);
  const [soundOn, setSoundOn] = useState(true);
  const [onlineMessage, setOnlineMessage] = useState("Scores submit after a verified run.");
  const [hud, setHud] = useState<HudState>(initialHud());
  const [leaderboard, setLeaderboard] = useState<LeaderboardState>({ entries: [], current: null });

  const changeMode = useCallback((nextMode: GameMode) => {
    modeRef.current = nextMode;
    setMode(nextMode);
  }, []);

  const refreshLeaderboard = useCallback(async () => {
    const response = await fetch("/api/games/poop-man", { credentials: "include", cache: "no-store" }).catch(() => null);
    if (!response?.ok) return;
    setLeaderboard(await response.json() as LeaderboardState);
  }, []);

  const updateHud = useCallback((run: RunState) => {
    const now = Date.now();
    const best = Number.parseInt(window.localStorage.getItem("poop-man-best") ?? "0", 10) || 0;
    setHud({
      level: run.level.id,
      levelName: run.level.name,
      score: run.score,
      best: Math.max(best, run.score),
      poop: run.poopCollected,
      sheesh: run.sheeshCollected,
      keys: run.keysCollected,
      poopTotal: run.level.poopTotal,
      sheeshTotal: run.level.sheeshTotal,
      keyTotal: run.level.keyTotal,
      boogerBombs: run.boogerBombs,
      lives: run.lives,
      armour: run.armour,
      diamondSeconds: Math.max(0, Math.ceil((run.diamondUntil - now) / 1000)),
      bourishSeconds: Math.max(0, Math.ceil((run.bourishUntil - now) / 1000)),
      durationMs: now - run.startedAt
    });
  }, []);

  const submitRun = useCallback(async (run: RunState, completed: boolean) => {
    const durationMs = Date.now() - run.startedAt;
    const existingBest = Number.parseInt(window.localStorage.getItem("poop-man-best") ?? "0", 10) || 0;
    if (run.score > existingBest) window.localStorage.setItem("poop-man-best", String(run.score));
    const runId = runIdRef.current;
    runIdRef.current = null;
    updateHud(run);
    if (!runId) {
      setOnlineMessage("Saved locally. Online verification was unavailable for this run.");
      return;
    }
    setOnlineMessage("Verifying maze score...");
    const response = await fetch("/api/games/poop-man", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        command: "finish",
        runId,
        score: run.score,
        poop: run.poopCollected,
        sheesh: run.sheeshCollected,
        keys: run.keysCollected,
        lives: run.lives,
        level: run.level.id,
        durationMs,
        enemiesDefeated: run.enemiesDefeated,
        bourishBonus: run.bourishBonus,
        boogerBombs: run.boogerBombsUsed,
        skin: run.skin,
        completed
      })
    }).catch(() => null);
    if (!response?.ok) {
      const message = response ? (await response.json().catch(() => null) as { error?: string } | null)?.error : null;
      setOnlineMessage(message ?? "Online score could not be verified.");
      return;
    }
    const result = await response.json() as { newBest: boolean; bestScore: number };
    setOnlineMessage(result.newBest ? `New verified best: ${result.bestScore.toLocaleString()}!` : `Verified. Best remains ${result.bestScore.toLocaleString()}.`);
    await refreshLeaderboard();
  }, [refreshLeaderboard, updateHud]);

  const finishRun = useCallback((run: RunState, completed: boolean) => {
    if (modeRef.current !== "playing") return;
    stopMusic(audioRef.current);
    playSound(audioRef.current, completed ? "complete" : "hit");
    if (completed) {
      const unlocked = Math.min(POOP_MAN_LEVELS.length, run.level.id + 1);
      setHighestUnlocked((current) => Math.max(current, unlocked));
      window.localStorage.setItem("poop-man-level", String(unlocked));
    }
    changeMode(completed ? "complete" : "gameover");
    void submitRun(run, completed);
  }, [changeMode, submitRun]);

  const startGame = useCallback(async (levelOverride?: number) => {
    if (startingRef.current) return;
    const levelToPlay = levelOverride ?? selectedLevel;
    startingRef.current = true;
    setStarting(true);
    setOnlineMessage("Opening verified maze...");
    const response = await fetch("/api/games/poop-man", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ command: "start", level: levelToPlay })
    }).catch(() => null);
    if (response?.ok) {
      const data = await response.json() as { runId: string };
      runIdRef.current = data.runId;
      setOnlineMessage("Verified run active.");
    } else {
      runIdRef.current = null;
      setOnlineMessage("Playing locally; online verification is unavailable.");
    }
    const run = createRun(levelToPlay, selectedSkin);
    setSelectedLevel(levelToPlay);
    runRef.current = run;
    accumulatorRef.current = 0;
    previousFrameRef.current = null;
    updateHud(run);
    changeMode("playing");
    startMusic(audioRef.current);
    startingRef.current = false;
    setStarting(false);
    requestAnimationFrame(() => canvasRef.current?.focus());
  }, [changeMode, selectedLevel, selectedSkin, updateHud]);

  const queueDirection = useCallback((direction: Direction) => {
    runRef.current.queuedDirection = direction;
    canvasRef.current?.focus();
  }, []);

  const togglePause = useCallback(() => {
    if (modeRef.current === "playing") {
      stopMusic(audioRef.current);
      changeMode("paused");
    } else if (modeRef.current === "paused") {
      startMusic(audioRef.current);
      changeMode("playing");
    }
  }, [changeMode]);

  const fireBoogerBomb = useCallback(() => {
    const run = runRef.current;
    if (modeRef.current !== "playing" || run.boogerBombs < 1) return;
    run.boogerBombs -= 1;
    run.boogerBombsUsed += 1;
    const now = Date.now();
    run.enemies.forEach((enemy) => {
      if (enemy.recoveringTicks || Math.abs(enemy.x - run.player.x) + Math.abs(enemy.y - run.player.y) > 4) return;
      run.enemiesDefeated += 1;
      addScore(run, 300, now);
      resetEntity(enemy);
      enemy.recoveringTicks = 16;
    });
    playSound(audioRef.current, "bomb");
    updateHud(run);
  }, [updateHud]);

  const toggleSound = useCallback(() => {
    const nextMuted = !audioRef.current.muted;
    audioRef.current.muted = nextMuted;
    setSoundOn(!nextMuted);
    if (nextMuted) stopMusic(audioRef.current);
    else if (modeRef.current === "playing") startMusic(audioRef.current);
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    const atlas = new window.Image();
    const texture = new window.Image();
    atlas.src = "/games/poop-man/assets/poop-man-field-guide.png";
    texture.src = "/games/poop-man/assets/bourverse-maze-texture.png";
    artRef.current = { atlas, texture };
    return () => {
      artRef.current = { atlas: null, texture: null };
      stopMusic(audio);
      void audio.context?.close();
      audio.context = null;
    };
  }, []);

  useEffect(() => {
    void refreshLeaderboard();
    const storedBest = Number.parseInt(window.localStorage.getItem("poop-man-best") ?? "0", 10) || 0;
    const storedLevel = Math.min(POOP_MAN_LEVELS.length, Math.max(1, Number.parseInt(window.localStorage.getItem("poop-man-level") ?? "1", 10) || 1));
    const storedSkin = window.localStorage.getItem("poop-man-skin") as PlayerSkin | null;
    setHighestUnlocked(storedLevel);
    setSelectedLevel(storedLevel);
    if (storedSkin && SKINS.some((skin) => skin.id === storedSkin)) setSelectedSkin(storedSkin);
    setHud((current) => ({ ...current, best: storedBest }));

    function collectAtPlayer(run: RunState) {
      const key = cellKey(run.player.x, run.player.y);
      const now = Date.now();
      if (run.poop.delete(key)) {
        run.poopCollected += 1;
        addScore(run, 10, now);
        playSound(audioRef.current, "poop");
      }
      if (run.sheesh.delete(key)) {
        run.sheeshCollected += 1;
        addScore(run, 100, now);
        playSound(audioRef.current, "sheesh");
      }
      if (run.keys.delete(key)) {
        run.keysCollected += 1;
        addScore(run, 250, now);
        playSound(audioRef.current, "key");
      }
      const powerUp = run.powerUps.get(key);
      if (powerUp) {
        run.powerUps.delete(key);
        if (powerUp === "diamond") run.diamondUntil = now + 8_000;
        if (powerUp === "armour") run.armour = true;
        if (powerUp === "bourish") run.bourishUntil = now + 10_000;
        if (powerUp === "booger") run.boogerBombs += 1;
        playSound(audioRef.current, "power");
      }
    }

    function entitiesCollide(player: MovingEntity, enemy: Enemy) {
      return (player.x === enemy.x && player.y === enemy.y) ||
        (player.x === enemy.previousX && player.y === enemy.previousY && player.previousX === enemy.x && player.previousY === enemy.y);
    }

    function resetPositions(run: RunState) {
      resetEntity(run.player);
      run.player.direction = "right";
      run.queuedDirection = "right";
      run.enemies.forEach((enemy) => resetEntity(enemy));
    }

    function handleEnemyContact(run: RunState) {
      const now = Date.now();
      for (const enemy of run.enemies) {
        if (enemy.recoveringTicks || !entitiesCollide(run.player, enemy)) continue;
        if (run.diamondUntil > now) {
          run.enemiesDefeated += 1;
          addScore(run, 300, now);
          playSound(audioRef.current, "enemy");
          resetEntity(enemy);
          enemy.recoveringTicks = 12;
          continue;
        }
        if (run.invulnerableTicks) continue;
        if (run.armour) {
          run.armour = false;
          playSound(audioRef.current, "hit");
          run.invulnerableTicks = 10;
          resetPositions(run);
          return;
        }
        run.lives -= 1;
        playSound(audioRef.current, "hit");
        if (run.lives <= 0) {
          finishRun(run, false);
          return;
        }
        run.invulnerableTicks = 12;
        resetPositions(run);
        return;
      }
    }

    function update(run: RunState) {
      run.tick += 1;
      if (run.invulnerableTicks) run.invulnerableTicks -= 1;
      if (canMove(run.player, run.queuedDirection, run.level.map)) run.player.direction = run.queuedDirection;
      moveEntity(run.player, run.player.direction, run.level.map);
      collectAtPlayer(run);

      run.enemies.forEach((enemy, index) => {
        enemy.previousX = enemy.x;
        enemy.previousY = enemy.y;
        if (enemy.recoveringTicks) {
          enemy.recoveringTicks -= 1;
          return;
        }
        const movementRate = Math.max(1, (enemy.kind === "minter" ? 2 : 3) - run.level.enemyMoveBonus);
        if ((run.tick + index) % movementRate === 0) moveEntity(enemy, chooseEnemyDirection(enemy, run), run.level.map);
      });
      handleEnemyContact(run);
      if (modeRef.current !== "playing") return;
      if (run.player.x === run.exit.x && run.player.y === run.exit.y && run.poop.size === 0 && run.keysCollected >= run.level.keyTotal) {
        const durationMs = Date.now() - run.startedAt;
        run.score += getPoopManCompletionBonus(durationMs, run.lives, run.level.id);
        finishRun(run, true);
      }
      updateHud(run);
    }

    function handleKeyDown(event: KeyboardEvent) {
      const direction = event.key === "ArrowUp" || event.key.toLowerCase() === "w" ? "up" :
        event.key === "ArrowDown" || event.key.toLowerCase() === "s" ? "down" :
        event.key === "ArrowLeft" || event.key.toLowerCase() === "a" ? "left" :
        event.key === "ArrowRight" || event.key.toLowerCase() === "d" ? "right" : null;
      if (direction) {
        event.preventDefault();
        queueDirection(direction);
      }
      if (event.key === " " || event.key.toLowerCase() === "p") {
        event.preventDefault();
        togglePause();
      }
      if (event.key.toLowerCase() === "b") {
        event.preventDefault();
        fireBoogerBomb();
      }
      if (event.key === "Enter" && (modeRef.current === "menu" || modeRef.current === "gameover" || modeRef.current === "complete")) void startGame();
    }

    function frame(time: number) {
      const run = runRef.current;
      const context = canvasRef.current?.getContext("2d");
      if (!context) return;
      const previous = previousFrameRef.current ?? time;
      const delta = Math.min(250, time - previous);
      previousFrameRef.current = time;
      if (modeRef.current === "playing") {
        accumulatorRef.current += delta;
        while (accumulatorRef.current >= POOP_MAN_TICK_MS && modeRef.current === "playing") {
          update(run);
          accumulatorRef.current -= POOP_MAN_TICK_MS;
        }
      }
      drawMaze(context, run, Math.min(1, accumulatorRef.current / POOP_MAN_TICK_MS), time, artRef.current);
      frameRef.current = requestAnimationFrame(frame);
    }

    window.addEventListener("keydown", handleKeyDown);
    frameRef.current = requestAnimationFrame(frame);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
    };
  }, [finishRun, fireBoogerBomb, queueDirection, refreshLeaderboard, startGame, togglePause, updateHud]);

  function handlePointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    touchStartRef.current = { x: event.clientX, y: event.clientY };
  }

  function handlePointerUp(event: React.PointerEvent<HTMLCanvasElement>) {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start) return;
    const differenceX = event.clientX - start.x;
    const differenceY = event.clientY - start.y;
    if (Math.max(Math.abs(differenceX), Math.abs(differenceY)) < 22) return;
    queueDirection(Math.abs(differenceX) > Math.abs(differenceY) ? (differenceX > 0 ? "right" : "left") : (differenceY > 0 ? "down" : "up"));
  }

  const selectedLevelInfo = getPoopManLevel(selectedLevel);

  return (
    <section className="poop-man-arcade">
      <div className="poop-man-hud">
        <div><span>Score</span><strong>{hud.score.toLocaleString()}</strong><small>Best {hud.best.toLocaleString()}</small></div>
        <div><span>Level {hud.level}</span><strong>{hud.levelName}</strong></div>
        <div><span>POOP</span><strong>{hud.poop}/{hud.poopTotal}</strong></div>
        <div><span>SHEESH</span><strong>{hud.sheesh}/{hud.sheeshTotal}</strong></div>
        <div><span>Keys</span><strong>{hud.keys}/{hud.keyTotal}</strong></div>
        <div><span>Lives</span><strong>{"♥".repeat(hud.lives) || "0"}</strong></div>
        <button className="button" disabled={mode !== "playing" && mode !== "paused"} onClick={togglePause} type="button">{mode === "paused" ? "Resume" : "Pause"}</button>
        <button aria-label={soundOn ? "Mute game audio" : "Enable game audio"} className="button poop-man-sound" onClick={toggleSound} type="button">{soundOn ? "Sound on" : "Muted"}</button>
      </div>

      <section className="poop-man-v2-console">
        <div className="poop-man-v2-heading"><div><p className="eyebrow">Version 2 mission control</p><h3>{selectedLevelInfo.name}: {selectedLevelInfo.subtitle}</h3><p>{selectedLevelInfo.description}</p></div><strong>Level {selectedLevel}</strong></div>
        <div className="poop-man-level-select" aria-label="Choose a maze level">{POOP_MAN_LEVELS.map((level) => {
          const locked = level.id > highestUnlocked;
          return <button className={selectedLevel === level.id ? "selected" : ""} disabled={locked || mode === "playing" || mode === "paused"} key={level.id} onClick={() => { setSelectedLevel(level.id); setHud((current) => ({ ...initialHud(level), best: current.best })); }} type="button"><span>Level {level.id}</span><strong>{level.name}</strong><small>{locked ? "Complete the previous level" : level.subtitle}</small></button>;
        })}</div>
        <div className="poop-man-skin-select" aria-label="Choose a character skin">{SKINS.map((skin) => <button className={selectedSkin === skin.id ? "selected" : ""} disabled={mode === "playing" || mode === "paused"} key={skin.id} onClick={() => { setSelectedSkin(skin.id); window.localStorage.setItem("poop-man-skin", skin.id); }} type="button"><span className={`poop-man-skin-preview skin-${skin.id}`} /><strong>{skin.name}</strong><small>{skin.unlock}</small></button>)}</div>
      </section>

      <div className="poop-man-game-layout">
        <div className="poop-man-canvas-shell">
          <canvas
            aria-label="POOP MAN Bourverse Maze Run game area"
            height={CANVAS_HEIGHT}
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            ref={canvasRef}
            role="application"
            tabIndex={0}
            width={CANVAS_WIDTH}
          />
          {mode === "menu" && <div className="poop-man-overlay menu"><div><p className="eyebrow">BBNFT Arcade</p><h2>POOP MAN</h2><h3>Bourverse Maze Run</h3><p>Collect the POOP. Dodge the Rugs. Escape the Bourverse.</p><button className="button primary" disabled={starting} onClick={() => void startGame()} type="button">{starting ? "Opening maze..." : "Play Game"}</button><small>Arrow keys · WASD · Swipe</small></div></div>}
          {mode === "paused" && <div className="poop-man-overlay compact"><div><p className="eyebrow">Gateway paused</p><h2>Take a breath</h2><button className="button primary" onClick={togglePause} type="button">Resume Maze</button></div></div>}
          {(mode === "gameover" || mode === "complete") && <div className={`poop-man-overlay compact ${mode}`}><div><p className="eyebrow">{mode === "complete" ? "Gateway escaped" : "The rugs got you"}</p><h2>{mode === "complete" ? "Level Complete!" : "Game Over"}</h2><div className="poop-man-final-stats"><span>Score <strong>{hud.score.toLocaleString()}</strong></span><span>POOP <strong>{hud.poop}</strong></span><span>SHEESH <strong>{hud.sheesh}</strong></span><span>Time <strong>{formatDuration(hud.durationMs)}</strong></span></div><p>{onlineMessage}</p><div><button className="button primary" disabled={starting} onClick={() => void startGame()} type="button">{starting ? "Opening maze..." : "Play Again"}</button><Link className="button" href="/game">Back to Hub</Link></div></div></div>}
        </div>

        <aside className="poop-man-side-panel">
          <div><p className="eyebrow">Power status</p><h3>Bourverse boosts</h3></div>
          <div className={hud.diamondSeconds ? "active" : ""}><span>Diamond Hands</span><strong>{hud.diamondSeconds ? `${hud.diamondSeconds}s` : "Find DH"}</strong><small>Defeat enemies temporarily</small></div>
          <div className={hud.armour ? "active armour" : ""}><span>Bear Armour</span><strong>{hud.armour ? "Ready" : "Find BA"}</strong><small>Blocks one collision</small></div>
          <div className={hud.bourishSeconds ? "active bourish" : ""}><span>Bourish Mode</span><strong>{hud.bourishSeconds ? `${hud.bourishSeconds}s` : "Find 2X"}</strong><small>Double collectible points</small></div>
          <div className={hud.boogerBombs ? "active booger" : ""}><span>Booger Bomb</span><strong>{hud.boogerBombs ? `${hud.boogerBombs} ready` : "Find BB"}</strong><small>Blast nearby enemies</small><button className="button" disabled={!hud.boogerBombs || mode !== "playing"} onClick={fireBoogerBomb} type="button">Fire Bomb</button></div>
          <div><span>Gateway</span><strong>{hud.poop === hud.poopTotal && hud.keys === hud.keyTotal ? "Open" : "Locked"}</strong><small>Collect every POOP and key</small></div>
          <div className="poop-man-controls"><span>Controls</span><div><button onClick={() => queueDirection("up")} type="button">↑</button><button onClick={() => queueDirection("left")} type="button">←</button><button onClick={() => queueDirection("down")} type="button">↓</button><button onClick={() => queueDirection("right")} type="button">→</button></div><small>Keyboard, buttons or swipe</small></div>
          <p className="poop-man-online-status">{onlineMessage}</p>
        </aside>
      </div>

      <section className="poop-man-leaderboard" aria-label="POOP MAN leaderboard">
        <div className="poop-man-leaderboard-heading"><div><p className="eyebrow">Bourverse champions</p><h3>POOP MAN leaderboard</h3></div>{leaderboard.current ? <div><span>Your position</span><strong>#{leaderboard.current.rank}</strong><small>{leaderboard.current.score.toLocaleString()} points</small></div> : <div><span>Your position</span><strong>Unranked</strong><small>Finish a verified maze</small></div>}</div>
        {leaderboard.entries.length ? <div className="poop-man-rank-list">{leaderboard.entries.map((entry) => <Link href={`/profile/${entry.profilePath}`} key={entry.profileId}><span>#{entry.rank}</span>{entry.avatarUrl ? <img alt="" src={entry.avatarUrl} /> : <div className="rank-avatar-placeholder" />}<div><strong>{entry.displayName || "Unnamed maze runner"}</strong><small>{entry.poop} POOP · {entry.sheesh} SHEESH · {entry.completed ? "Escaped" : "Rugged"}</small></div><b>{entry.score.toLocaleString()}</b></Link>)}</div> : <p className="muted">No verified maze scores yet. The first escape takes the crown.</p>}
      </section>
    </section>
  );
}
