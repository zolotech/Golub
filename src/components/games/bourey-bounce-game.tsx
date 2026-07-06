"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const GAME_WIDTH = 960;
const GAME_HEIGHT = 540;
const PLAYER_X = 190;
const PLAYER_RADIUS = 32;
const BEST_SCORE_KEY = "bbnft:bourey-bounce:best-score";

type GameMode = "menu" | "playing" | "paused" | "gameover";

type Obstacle = {
  id: number;
  x: number;
  width: number;
  gapTop: number;
  gapHeight: number;
  passed: boolean;
  label: "FAKE MINT" | "RUG PULL" | "SELL";
  market: "bull" | "bear";
};

type Collectible = {
  id: number;
  x: number;
  y: number;
  radius: number;
  collected: boolean;
};

type Particle = {
  x: number;
  y: number;
  velocityX: number;
  velocityY: number;
  life: number;
  color: string;
  size: number;
};

type RunState = {
  playerY: number;
  velocityY: number;
  elapsed: number;
  distance: number;
  score: number;
  poop: number;
  gateways: number;
  nextSpawn: number;
  nextId: number;
  obstacles: Obstacle[];
  collectibles: Collectible[];
  particles: Particle[];
};

type HudState = {
  score: number;
  best: number;
  distance: number;
  poop: number;
  gateways: number;
};

type LeaderboardEntry = {
  rank: number;
  profileId: string;
  profilePath: string;
  displayName: string | null;
  avatarUrl: string | null;
  score: number;
  distance: number;
  poop: number;
  gateways: number;
};

type LeaderboardState = {
  entries: LeaderboardEntry[];
  current: { rank: number; score: number; distance: number; poop: number; gateways: number } | null;
};

function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, value));
}

function randomBetween(minimum: number, maximum: number) {
  return minimum + Math.random() * (maximum - minimum);
}

function makeObstacle(id: number, x: number, distance: number): { obstacle: Obstacle; collectible: Collectible } {
  const gapHeight = clamp(194 - distance * 0.018, 148, 194);
  const gapTop = randomBetween(78, GAME_HEIGHT - gapHeight - 82);
  const labels: Obstacle["label"][] = ["FAKE MINT", "RUG PULL", "SELL"];
  const obstacle: Obstacle = {
    id,
    x,
    width: 84,
    gapTop,
    gapHeight,
    passed: false,
    label: labels[id % labels.length],
    market: id % 2 === 0 ? "bull" : "bear"
  };
  return {
    obstacle,
    collectible: {
      id,
      x: x + obstacle.width / 2,
      y: gapTop + gapHeight / 2 + randomBetween(-28, 28),
      radius: 20,
      collected: false
    }
  };
}

function createRun(): RunState {
  const opening = makeObstacle(1, 850, 0);
  return {
    playerY: GAME_HEIGHT / 2,
    velocityY: 0,
    elapsed: 0,
    distance: 0,
    score: 0,
    poop: 0,
    gateways: 0,
    nextSpawn: 1.65,
    nextId: 2,
    obstacles: [opening.obstacle],
    collectibles: [opening.collectible],
    particles: []
  };
}

function circleHitsRectangle(circleX: number, circleY: number, radius: number, x: number, y: number, width: number, height: number) {
  const nearestX = clamp(circleX, x, x + width);
  const nearestY = clamp(circleY, y, y + height);
  const differenceX = circleX - nearestX;
  const differenceY = circleY - nearestY;
  return differenceX * differenceX + differenceY * differenceY < radius * radius;
}

function roundedRectangle(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  const corner = Math.min(radius, Math.abs(width) / 2, Math.abs(height) / 2);
  context.beginPath();
  context.roundRect(x, y, width, height, corner);
}

function drawCloud(context: CanvasRenderingContext2D, x: number, y: number, scale: number, alpha: number) {
  context.save();
  context.globalAlpha = alpha;
  context.fillStyle = "#fff5df";
  context.beginPath();
  context.arc(x, y, 24 * scale, Math.PI, 0);
  context.arc(x + 25 * scale, y - 10 * scale, 31 * scale, Math.PI, 0);
  context.arc(x + 56 * scale, y, 24 * scale, Math.PI, 0);
  context.lineTo(x + 80 * scale, y + 20 * scale);
  context.lineTo(x - 22 * scale, y + 20 * scale);
  context.closePath();
  context.fill();
  context.restore();
}

function drawBackground(context: CanvasRenderingContext2D, run: RunState) {
  const sky = context.createLinearGradient(0, 0, 0, GAME_HEIGHT);
  sky.addColorStop(0, "#120a38");
  sky.addColorStop(0.48, "#642c80");
  sky.addColorStop(0.76, "#ef6b4f");
  sky.addColorStop(1, "#152c3f");
  context.fillStyle = sky;
  context.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

  const starOffset = (run.distance * 0.12) % 120;
  for (let index = 0; index < 20; index += 1) {
    const x = ((index * 127 - starOffset) % (GAME_WIDTH + 120) + GAME_WIDTH + 120) % (GAME_WIDTH + 120) - 60;
    const y = 28 + (index * 67) % 235;
    const pulse = 0.45 + Math.sin(run.elapsed * 2 + index) * 0.25;
    context.globalAlpha = pulse;
    context.fillStyle = index % 3 === 0 ? "#7df9ff" : "#fff4c4";
    context.fillRect(x, y, index % 4 === 0 ? 3 : 2, index % 4 === 0 ? 3 : 2);
  }
  context.globalAlpha = 1;

  context.fillStyle = "rgba(255, 239, 196, 0.85)";
  context.beginPath();
  context.arc(815, 92, 34, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "rgba(18, 10, 56, 0.92)";
  context.beginPath();
  context.arc(801, 82, 32, 0, Math.PI * 2);
  context.fill();

  const cloudOffset = (run.distance * 0.32) % 1180;
  drawCloud(context, 170 - cloudOffset, 130, 0.75, 0.35);
  drawCloud(context, 720 - cloudOffset, 190, 0.55, 0.28);
  drawCloud(context, 1220 - cloudOffset, 110, 0.65, 0.3);

  const mountainOffset = (run.distance * 0.52) % 360;
  context.fillStyle = "#263654";
  context.beginPath();
  context.moveTo(0, 425);
  for (let x = -360 - mountainOffset; x < GAME_WIDTH + 360; x += 180) {
    context.lineTo(x + 80, 245);
    context.lineTo(x + 180, 425);
  }
  context.lineTo(GAME_WIDTH, GAME_HEIGHT);
  context.lineTo(0, GAME_HEIGHT);
  context.fill();

  context.fillStyle = "#102333";
  const cityOffset = (run.distance * 0.82) % 72;
  for (let index = -2; index < 17; index += 1) {
    const x = index * 72 - cityOffset;
    const height = 44 + (index * 37 + 140) % 78;
    context.fillRect(x, 460 - height, 50, height + 80);
    context.fillStyle = "rgba(255, 205, 79, 0.62)";
    for (let windowY = 0; windowY < height - 18; windowY += 20) {
      context.fillRect(x + 10, 452 - height + windowY, 5, 7);
      context.fillRect(x + 29, 452 - height + windowY, 5, 7);
    }
    context.fillStyle = "#102333";
  }

  const ground = context.createLinearGradient(0, 475, 0, GAME_HEIGHT);
  ground.addColorStop(0, "#203c3a");
  ground.addColorStop(1, "#08151c");
  context.fillStyle = ground;
  context.fillRect(0, 475, GAME_WIDTH, 65);
  context.fillStyle = "rgba(115, 245, 103, 0.5)";
  context.fillRect(0, 475, GAME_WIDTH, 4);
}

function drawPortalGlow(context: CanvasRenderingContext2D, obstacle: Obstacle, elapsed: number) {
  const centerX = obstacle.x + obstacle.width / 2;
  const centerY = obstacle.gapTop + obstacle.gapHeight / 2;
  context.save();
  context.globalAlpha = 0.25 + Math.sin(elapsed * 4 + obstacle.id) * 0.08;
  context.strokeStyle = obstacle.market === "bull" ? "#6dff59" : "#ff4a4f";
  context.lineWidth = 8;
  context.beginPath();
  context.ellipse(centerX, centerY, 42, obstacle.gapHeight * 0.36, 0, 0, Math.PI * 2);
  context.stroke();
  context.lineWidth = 2;
  context.strokeStyle = "#dba8ff";
  context.beginPath();
  context.ellipse(centerX, centerY, 30, obstacle.gapHeight * 0.28, 0, 0, Math.PI * 2);
  context.stroke();
  context.restore();
}

function drawPillar(context: CanvasRenderingContext2D, obstacle: Obstacle, y: number, height: number, inverted: boolean) {
  if (height <= 0) return;
  const color = obstacle.market === "bull" ? "#58c63d" : "#d9423e";
  const dark = obstacle.market === "bull" ? "#153d22" : "#541b28";
  const gradient = context.createLinearGradient(obstacle.x, 0, obstacle.x + obstacle.width, 0);
  gradient.addColorStop(0, dark);
  gradient.addColorStop(0.5, color);
  gradient.addColorStop(1, dark);
  roundedRectangle(context, obstacle.x, y, obstacle.width, height, 12);
  context.fillStyle = gradient;
  context.fill();
  context.strokeStyle = "#0b1118";
  context.lineWidth = 6;
  context.stroke();

  context.save();
  roundedRectangle(context, obstacle.x + 9, y + 9, obstacle.width - 18, Math.max(10, height - 18), 7);
  context.clip();
  context.fillStyle = "rgba(255,255,255,0.1)";
  for (let stripe = y - 40; stripe < y + height + 40; stripe += 46) {
    context.fillRect(obstacle.x + 13, stripe, obstacle.width - 26, 7);
  }
  context.restore();

  const signY = inverted ? y + height - 78 : y + 28;
  if (height > 105) {
    roundedRectangle(context, obstacle.x - 9, signY, obstacle.width + 18, 52, 7);
    context.fillStyle = "#171720";
    context.fill();
    context.strokeStyle = "#f5b938";
    context.lineWidth = 3;
    context.stroke();
    context.fillStyle = "#ffd75a";
    context.font = "900 13px Arial";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(obstacle.label, obstacle.x + obstacle.width / 2, signY + 26, obstacle.width + 5);
  }

  const edgeY = inverted ? y + height - 14 : y;
  context.fillStyle = "#f3b82f";
  context.fillRect(obstacle.x - 8, edgeY, obstacle.width + 16, 14);
  context.fillStyle = "rgba(255,255,255,0.3)";
  context.fillRect(obstacle.x, edgeY + 3, obstacle.width, 3);
}

function drawObstacle(context: CanvasRenderingContext2D, obstacle: Obstacle, elapsed: number) {
  drawPortalGlow(context, obstacle, elapsed);
  drawPillar(context, obstacle, 0, obstacle.gapTop, true);
  const bottomY = obstacle.gapTop + obstacle.gapHeight;
  drawPillar(context, obstacle, bottomY, GAME_HEIGHT - bottomY, false);
}

function drawPoopCoin(context: CanvasRenderingContext2D, collectible: Collectible, elapsed: number) {
  if (collectible.collected) return;
  const bob = Math.sin(elapsed * 5 + collectible.id) * 6;
  context.save();
  context.translate(collectible.x, collectible.y + bob);
  context.shadowColor = "#ffe767";
  context.shadowBlur = 18;
  context.fillStyle = "#f4b933";
  context.beginPath();
  context.arc(0, 0, collectible.radius + 5, 0, Math.PI * 2);
  context.fill();
  context.shadowBlur = 0;
  context.fillStyle = "#6d341c";
  context.beginPath();
  context.ellipse(0, 8, 13, 8, 0, 0, Math.PI * 2);
  context.ellipse(0, 0, 10, 8, 0, 0, Math.PI * 2);
  context.ellipse(2, -7, 7, 6, 0, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "#fff4c4";
  context.beginPath();
  context.arc(-3, -1, 1.8, 0, Math.PI * 2);
  context.arc(4, -1, 1.8, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

function drawBourey(context: CanvasRenderingContext2D, image: HTMLImageElement, imageReady: boolean, run: RunState) {
  context.save();
  context.translate(PLAYER_X, run.playerY);
  context.rotate(clamp(run.velocityY / 1200, -0.28, 0.46));
  const pulse = 1 + Math.sin(run.elapsed * 8) * 0.018;
  context.scale(pulse, pulse);
  context.shadowColor = "rgba(255, 205, 74, 0.65)";
  context.shadowBlur = 18;
  if (imageReady) {
    context.drawImage(image, 230, 45, 1100, 900, -61, -49, 122, 98);
  } else {
    context.fillStyle = "#a95f2b";
    context.beginPath();
    context.arc(0, 0, PLAYER_RADIUS, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#12151c";
    context.fillRect(-28, -18, 56, 16);
  }
  context.restore();
}

function drawParticles(context: CanvasRenderingContext2D, particles: Particle[]) {
  particles.forEach((particle) => {
    context.globalAlpha = clamp(particle.life * 2, 0, 1);
    context.fillStyle = particle.color;
    context.beginPath();
    context.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
    context.fill();
  });
  context.globalAlpha = 1;
}

function addParticles(run: RunState, x: number, y: number, color: string, count: number) {
  for (let index = 0; index < count; index += 1) {
    run.particles.push({
      x,
      y,
      velocityX: randomBetween(-95, 15),
      velocityY: randomBetween(-80, 80),
      life: randomBetween(0.35, 0.75),
      color,
      size: randomBetween(2, 5)
    });
  }
}

export function BoureyBounceGame() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playerImageRef = useRef<HTMLImageElement | null>(null);
  const imageReadyRef = useRef(false);
  const runRef = useRef<RunState>(createRun());
  const modeRef = useRef<GameMode>("menu");
  const bestRef = useRef(0);
  const hudTimerRef = useRef(0);
  const runIdRef = useRef<string | null>(null);
  const startingRef = useRef(false);
  const [mode, setMode] = useState<GameMode>("menu");
  const [hud, setHud] = useState<HudState>({ score: 0, best: 0, distance: 0, poop: 0, gateways: 0 });
  const [leaderboard, setLeaderboard] = useState<LeaderboardState>({ entries: [], current: null });
  const [onlineMessage, setOnlineMessage] = useState("Connecting to the arcade leaderboard...");
  const [starting, setStarting] = useState(false);

  const changeMode = useCallback((nextMode: GameMode) => {
    modeRef.current = nextMode;
    setMode(nextMode);
  }, []);

  const bounce = useCallback(() => {
    if (modeRef.current !== "playing") return;
    const run = runRef.current;
    run.velocityY = -390;
    addParticles(run, PLAYER_X - 40, run.playerY + 22, "#ffd34e", 7);
  }, []);

  const refreshLeaderboard = useCallback(async () => {
    try {
      const response = await fetch("/api/games/bourey-bounce", { credentials: "include", cache: "no-store" });
      const result = await response.json() as LeaderboardState & { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Leaderboard unavailable.");
      setLeaderboard({ entries: result.entries, current: result.current });
      setOnlineMessage(result.current ? `Online best #${result.current.rank} · ${result.current.score.toLocaleString()} points` : "Complete a verified run to join the leaderboard.");
    } catch {
      setOnlineMessage("Leaderboard unavailable. Local best scoring still works.");
    }
  }, []);

  const startGame = useCallback(async () => {
    if (startingRef.current || modeRef.current === "playing" || modeRef.current === "paused") return;
    startingRef.current = true;
    setStarting(true);
    runIdRef.current = null;
    try {
      const response = await fetch("/api/games/bourey-bounce", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ command: "start" })
      });
      const result = await response.json() as { runId?: string; error?: string };
      if (!response.ok || !result.runId) throw new Error(result.error ?? "Verified run unavailable.");
      runIdRef.current = result.runId;
      setOnlineMessage("Verified run active · your final score will be submitted automatically.");
    } catch {
      setOnlineMessage("Playing locally · this run will not enter the online leaderboard.");
    }
    runRef.current = createRun();
    setHud((current) => ({ ...current, score: 0, distance: 0, poop: 0, gateways: 0 }));
    changeMode("playing");
    startingRef.current = false;
    setStarting(false);
    requestAnimationFrame(() => canvasRef.current?.focus());
  }, [changeMode]);

  const togglePause = useCallback(() => {
    if (modeRef.current === "playing") changeMode("paused");
    else if (modeRef.current === "paused") changeMode("playing");
  }, [changeMode]);

  useEffect(() => {
    void refreshLeaderboard();
    const savedBest = Number.parseInt(window.localStorage.getItem(BEST_SCORE_KEY) ?? "0", 10) || 0;
    bestRef.current = savedBest;
    setHud((current) => ({ ...current, best: savedBest }));

    const image = new Image();
    image.src = "/games/bourey-bounce/assets/bourey-flying.png";
    image.onload = () => { imageReadyRef.current = true; };
    playerImageRef.current = image;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.code === "Space") {
        event.preventDefault();
        if (modeRef.current === "menu" || modeRef.current === "gameover") void startGame();
        else if (modeRef.current === "playing") bounce();
      }
      if (event.code === "Escape" || event.code === "KeyP") togglePause();
    }

    window.addEventListener("keydown", handleKeyDown);
    let frameId = 0;
    let previousTime = performance.now();

    function finishGame(run: RunState) {
      if (modeRef.current !== "playing") return;
      const nextBest = Math.max(bestRef.current, run.score);
      bestRef.current = nextBest;
      window.localStorage.setItem(BEST_SCORE_KEY, String(nextBest));
      setHud({ score: run.score, best: nextBest, distance: Math.floor(run.distance), poop: run.poop, gateways: run.gateways });
      changeMode("gameover");
      const runId = runIdRef.current;
      runIdRef.current = null;
      if (runId) {
        setOnlineMessage("Submitting verified score...");
        void fetch("/api/games/bourey-bounce", {
          method: "POST",
          headers: { "content-type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ command: "finish", runId, score: run.score, distance: Math.floor(run.distance), poop: run.poop, gateways: run.gateways })
        }).then(async (response) => {
          const result = await response.json() as { accepted?: boolean; newBest?: boolean; bestScore?: number; error?: string };
          if (!response.ok || !result.accepted) throw new Error(result.error ?? "Score submission failed.");
          setOnlineMessage(result.newBest ? `New online best: ${result.bestScore?.toLocaleString()} points!` : `Verified run accepted · online best ${result.bestScore?.toLocaleString()} points.`);
          await refreshLeaderboard();
        }).catch((error) => setOnlineMessage(error instanceof Error ? error.message : "Score submission failed."));
      }
    }

    function update(run: RunState, delta: number) {
      const speed = 220 + Math.min(145, run.distance * 0.055);
      run.elapsed += delta;
      run.distance += speed * delta / 10;
      run.velocityY += 980 * delta;
      run.playerY += run.velocityY * delta;
      run.nextSpawn -= delta;

      if (run.nextSpawn <= 0) {
        const created = makeObstacle(run.nextId, GAME_WIDTH + 100, run.distance);
        run.obstacles.push(created.obstacle);
        run.collectibles.push(created.collectible);
        run.nextId += 1;
        run.nextSpawn = clamp(1.72 - run.distance * 0.00016, 1.28, 1.72);
      }

      run.obstacles.forEach((obstacle) => {
        obstacle.x -= speed * delta;
        if (!obstacle.passed && obstacle.x + obstacle.width < PLAYER_X) {
          obstacle.passed = true;
          run.gateways += 1;
          addParticles(run, PLAYER_X + 20, run.playerY, "#72ff78", 10);
        }
      });
      run.collectibles.forEach((collectible) => { collectible.x -= speed * delta; });
      run.obstacles = run.obstacles.filter((obstacle) => obstacle.x + obstacle.width > -40);
      run.collectibles = run.collectibles.filter((collectible) => collectible.x + collectible.radius > -40 && !collectible.collected);

      run.particles.forEach((particle) => {
        particle.x += particle.velocityX * delta;
        particle.y += particle.velocityY * delta;
        particle.velocityY += 180 * delta;
        particle.life -= delta;
      });
      run.particles = run.particles.filter((particle) => particle.life > 0);

      for (const collectible of run.collectibles) {
        const differenceX = PLAYER_X - collectible.x;
        const differenceY = run.playerY - collectible.y;
        if (!collectible.collected && differenceX * differenceX + differenceY * differenceY < (PLAYER_RADIUS + collectible.radius) ** 2) {
          collectible.collected = true;
          run.poop += 1;
          addParticles(run, collectible.x, collectible.y, "#ffe55f", 15);
        }
      }

      run.score = Math.floor(run.distance) + run.gateways * 75 + run.poop * 25;
      const hitBounds = run.playerY - PLAYER_RADIUS < 0 || run.playerY + PLAYER_RADIUS > 478;
      const hitObstacle = run.obstacles.some((obstacle) => {
        const bottomY = obstacle.gapTop + obstacle.gapHeight;
        return circleHitsRectangle(PLAYER_X, run.playerY, PLAYER_RADIUS * 0.78, obstacle.x, 0, obstacle.width, obstacle.gapTop) ||
          circleHitsRectangle(PLAYER_X, run.playerY, PLAYER_RADIUS * 0.78, obstacle.x, bottomY, obstacle.width, GAME_HEIGHT - bottomY);
      });
      if (hitBounds || hitObstacle) finishGame(run);
    }

    function draw(context: CanvasRenderingContext2D, run: RunState) {
      drawBackground(context, run);
      run.obstacles.forEach((obstacle) => drawObstacle(context, obstacle, run.elapsed));
      run.collectibles.forEach((collectible) => drawPoopCoin(context, collectible, run.elapsed));
      drawParticles(context, run.particles);
      if (playerImageRef.current) drawBourey(context, playerImageRef.current, imageReadyRef.current, run);
      if (modeRef.current === "paused") {
        context.fillStyle = "rgba(4, 8, 18, 0.5)";
        context.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
      }
    }

    function frame(currentTime: number) {
      const canvas = canvasRef.current;
      const context = canvas?.getContext("2d");
      const delta = Math.min(0.034, Math.max(0, (currentTime - previousTime) / 1000));
      previousTime = currentTime;
      const run = runRef.current;
      if (modeRef.current === "playing") update(run, delta);
      if (context) draw(context, run);
      hudTimerRef.current += delta;
      if (hudTimerRef.current >= 0.1 && modeRef.current === "playing") {
        hudTimerRef.current = 0;
        setHud({ score: run.score, best: bestRef.current, distance: Math.floor(run.distance), poop: run.poop, gateways: run.gateways });
      }
      frameId = requestAnimationFrame(frame);
    }

    frameId = requestAnimationFrame(frame);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      cancelAnimationFrame(frameId);
    };
  }, [bounce, changeMode, refreshLeaderboard, startGame, togglePause]);

  function handleCanvasPointer() {
    if (modeRef.current === "playing") bounce();
  }

  return <div className="bourey-game" data-mode={mode}>
    <div className="bourey-hud" aria-live="polite">
      <div><span>Score</span><strong>{hud.score.toLocaleString()}</strong><small>Best {hud.best.toLocaleString()}</small></div>
      <div><span>POOP</span><strong>{hud.poop}</strong></div>
      <div><span>Gateways</span><strong>{hud.gateways}</strong></div>
      <div><span>Distance</span><strong>{hud.distance}m</strong></div>
    </div>

    <div className="bourey-canvas-shell">
      <canvas aria-label="Bourey Bounce game area" height={GAME_HEIGHT} onPointerDown={handleCanvasPointer} ref={canvasRef} role="application" tabIndex={0} width={GAME_WIDTH} />
      {(mode === "playing" || mode === "paused") && <button aria-label={mode === "paused" ? "Resume game" : "Pause game"} className="bourey-pause" onClick={togglePause} type="button">{mode === "paused" ? "▶" : "Ⅱ"}</button>}

      {mode === "menu" && <div className="bourey-overlay start">
        <img alt="Bourey flying" src="/games/bourey-bounce/assets/bourey-flying.png" />
        <div><p className="eyebrow">BBNFT Arcade</p><h2><span>Bourey Bounce</span>Gateway Run</h2><p>Fly the Bourverse. Dodge fake mints, rug pulls and sell candles. Grab every POOP Coin you can.</p><button className="button primary" disabled={starting} onClick={() => void startGame()} type="button">{starting ? "Opening run..." : "Play Now"}</button><strong>Tap · Click · Space to fly</strong></div>
      </div>}

      {mode === "paused" && <div className="bourey-overlay compact"><div><p className="eyebrow">Run paused</p><h2>Catch your breath</h2><button className="button primary" onClick={togglePause} type="button">Resume</button></div></div>}

      {mode === "gameover" && <div className="bourey-overlay compact game-over"><div><p className="eyebrow">Gateway closed</p><h2>Game Over</h2><div className="bourey-final-stats"><span>Score <strong>{hud.score.toLocaleString()}</strong></span><span>Best <strong>{hud.best.toLocaleString()}</strong></span><span>POOP <strong>{hud.poop}</strong></span><span>Distance <strong>{hud.distance}m</strong></span></div><p className="bourey-submit-status">{onlineMessage}</p><button className="button primary" disabled={starting} onClick={() => void startGame()} type="button">{starting ? "Opening run..." : "Retry Run"}</button></div></div>}
    </div>

    <div className="bourey-controls"><span><kbd>Space</kbd> Bounce</span><span><kbd>P</kbd> Pause</span><span>Mobile: tap anywhere in the game</span><b>{onlineMessage}</b></div>
    <section className="bourey-leaderboard" aria-label="Bourey Bounce leaderboard">
      <div className="bourey-leaderboard-heading"><div><p className="eyebrow">Gateway champions</p><h3>Bourey Bounce leaderboard</h3></div>{leaderboard.current ? <div className="bourey-current-rank"><span>Your position</span><strong>#{leaderboard.current.rank}</strong><small>{leaderboard.current.score.toLocaleString()} points</small></div> : <div className="bourey-current-rank"><span>Your position</span><strong>Unranked</strong><small>Finish a verified run</small></div>}</div>
      <div className="bourey-rank-list">{leaderboard.entries.length ? leaderboard.entries.map((entry) => <a href={`/profile/${entry.profilePath}`} key={entry.profileId}><span>#{entry.rank}</span>{entry.avatarUrl ? <img alt="" src={entry.avatarUrl} /> : <i>{entry.displayName?.slice(0, 1).toUpperCase() ?? "B"}</i>}<div><strong>{entry.displayName || "Unnamed holder"}</strong><small>{entry.distance}m · {entry.poop} POOP · {entry.gateways} gates</small></div><b>{entry.score.toLocaleString()}</b></a>) : <p>Be the first collector to post a verified score.</p>}</div>
    </section>
  </div>;
}
