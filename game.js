"use strict";

/* ==========================================================================
   CONFIG
   ========================================================================== */
const GAME_STATE = Object.freeze({
  MENU: "MENU",
  PLAYING: "PLAYING",
  PAUSED: "PAUSED",
  WIN: "WIN",
  LOSE: "LOSE",
});

const CONFIG = {
  WIDTH: 960,
  HEIGHT: 640,
  MAX_DT: 0.05,
  COLORS: {
    bg: "#060b12",
    bgDeep: "#03060a",
    panel: "rgba(9, 17, 29, 0.86)",
    grid: "rgba(0, 229, 255, 0.055)",
    gridMajor: "rgba(0, 229, 255, 0.11)",
    border: "#183047",
    neonGreen: "#39ff88",
    cyan: "#00e5ff",
    amber: "#ffb020",
    red: "#ff3b5c",
    // Semantic aliases kept for state rendering
    accent: "#00e5ff",
    success: "#39ff88",
    warning: "#ffb020",
    danger: "#ff3b5c",
    text: "#e6f1ff",
    muted: "#6e86a0",
    streamGreen: "rgba(57, 255, 136, 0.085)",
    streamCyan: "rgba(0, 229, 255, 0.075)",
  },
  BG: {
    GRID_STEP: 32,
    MAJOR_EVERY: 4,
    SCANLINE_GAP: 4,
    STREAM_COL_WIDTH: 24,
    STREAM_FONT_SIZE: 12,
  },
};

/* ==========================================================================
   CANVAS SETUP
   ========================================================================== */
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

canvas.width = CONFIG.WIDTH;
canvas.height = CONFIG.HEIGHT;

/* Offscreen canvases for pre-rendered static background layers */
const bgBaseCanvas = document.createElement("canvas");
bgBaseCanvas.width = CONFIG.WIDTH;
bgBaseCanvas.height = CONFIG.HEIGHT;
const bgBaseCtx = bgBaseCanvas.getContext("2d");

const bgOverlayCanvas = document.createElement("canvas");
bgOverlayCanvas.width = CONFIG.WIDTH;
bgOverlayCanvas.height = CONFIG.HEIGHT;
const bgOverlayCtx = bgOverlayCanvas.getContext("2d");

/* ==========================================================================
   STATE
   ========================================================================== */
const state = {
  gameState: GAME_STATE.MENU,
  prevState: null,
  stateElapsed: 0,
  elapsed: 0,
  lastTime: 0,
  dt: 0,
  fps: 0,
  fpsAccum: 0,
  fpsFrames: 0,
  showDebugFps: false,
  level: 1,
  score: 0,
  timer: 0,
  streams: [],
};

function setGameState(nextState) {
  if (!Object.values(GAME_STATE).includes(nextState)) {
    console.warn(`Invalid gameState: ${nextState}`);
    return false;
  }
  if (state.gameState === nextState) {
    return false;
  }
  state.prevState = state.gameState;
  state.gameState = nextState;
  state.stateElapsed = 0;
  return true;
}

/* ==========================================================================
   INPUT
   ========================================================================== */
const input = {
  keys: new Set(),
  mouseX: 0,
  mouseY: 0,
  mouseDown: false,
};

function handleKeyDown(e) {
  if (e.code === "F3") {
    e.preventDefault();
    if (!e.repeat) {
      state.showDebugFps = !state.showDebugFps;
    }
    return;
  }

  if (!e.repeat) {
    if (e.code === "Enter" && state.gameState === GAME_STATE.MENU) {
      setGameState(GAME_STATE.PLAYING);
    } else if (e.code === "KeyP" || e.code === "Escape") {
      if (state.gameState === GAME_STATE.PLAYING) {
        setGameState(GAME_STATE.PAUSED);
      } else if (state.gameState === GAME_STATE.PAUSED) {
        setGameState(GAME_STATE.PLAYING);
      }
    }
  }

  input.keys.add(e.code);
}

function handleKeyUp(e) {
  input.keys.delete(e.code);
}

function getCanvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  return {
    x: (e.clientX - rect.left) * scaleX,
    y: (e.clientY - rect.top) * scaleY,
  };
}

function handleMouseMove(e) {
  const p = getCanvasPoint(e);
  input.mouseX = p.x;
  input.mouseY = p.y;
}

function handleMouseDown(e) {
  const p = getCanvasPoint(e);
  input.mouseX = p.x;
  input.mouseY = p.y;
  input.mouseDown = true;
}

function handleMouseUp() {
  input.mouseDown = false;
}

function bindInput() {
  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("keyup", handleKeyUp);
  canvas.addEventListener("mousemove", handleMouseMove);
  canvas.addEventListener("mousedown", handleMouseDown);
  window.addEventListener("mouseup", handleMouseUp);
}

/* ==========================================================================
   CYBER LAB BACKGROUND
   ========================================================================== */
function randomGlyph() {
  const chars = "0101010123456789ABCDEF";
  return chars[Math.floor(Math.random() * chars.length)];
}

function initStreams() {
  const colW = CONFIG.BG.STREAM_COL_WIDTH;
  const cols = Math.floor(CONFIG.WIDTH / colW);
  const streams = [];

  for (let i = 0; i < cols; i++) {
    // Keep columns sparse for a subtle, readable cyber-lab look
    if (Math.random() < 0.42) {
      continue;
    }
    const len = 8 + Math.floor(Math.random() * 14);
    const glyphs = [];
    for (let j = 0; j < len; j++) {
      glyphs.push(randomGlyph());
    }
    streams.push({
      x: i * colW + colW * 0.5,
      y: Math.random() * (CONFIG.HEIGHT + 300) - 200,
      speed: 14 + Math.random() * 26,
      glyphs,
      stepY: 16,
      isGreen: Math.random() < 0.55,
      alpha: 0.35 + Math.random() * 0.55,
      mutateTimer: 0.08 + Math.random() * 0.25,
    });
  }

  state.streams = streams;
}

function updateStreams(dt) {
  const totalHeight = CONFIG.HEIGHT;
  for (const s of state.streams) {
    s.y += s.speed * dt;
    s.mutateTimer -= dt;
    if (s.mutateTimer <= 0) {
      const idx = Math.floor(Math.random() * s.glyphs.length);
      s.glyphs[idx] = randomGlyph();
      s.mutateTimer = 0.08 + Math.random() * 0.28;
    }
    if (s.y - s.glyphs.length * s.stepY > totalHeight) {
      s.y = -Math.random() * 120 - 16;
      s.speed = 14 + Math.random() * 26;
    }
  }
}

function buildStaticBackground() {
  const W = CONFIG.WIDTH;
  const H = CONFIG.HEIGHT;

  // 1) Base radial gradient + subtle/major grid on bgBaseCanvas
  const baseGrad = bgBaseCtx.createRadialGradient(
    W * 0.5,
    H * 0.48,
    40,
    W * 0.5,
    H * 0.5,
    W * 0.68
  );
  baseGrad.addColorStop(0, "#0b1624");
  baseGrad.addColorStop(0.65, CONFIG.COLORS.bg);
  baseGrad.addColorStop(1, CONFIG.COLORS.bgDeep);
  bgBaseCtx.fillStyle = baseGrad;
  bgBaseCtx.fillRect(0, 0, W, H);

  const step = CONFIG.BG.GRID_STEP;
  const major = step * CONFIG.BG.MAJOR_EVERY;

  bgBaseCtx.strokeStyle = CONFIG.COLORS.grid;
  bgBaseCtx.lineWidth = 1;
  bgBaseCtx.beginPath();
  for (let x = step; x < W; x += step) {
    if (x % major === 0) continue;
    bgBaseCtx.moveTo(x + 0.5, 0);
    bgBaseCtx.lineTo(x + 0.5, H);
  }
  for (let y = step; y < H; y += step) {
    if (y % major === 0) continue;
    bgBaseCtx.moveTo(0, y + 0.5);
    bgBaseCtx.lineTo(W, y + 0.5);
  }
  bgBaseCtx.stroke();

  bgBaseCtx.strokeStyle = CONFIG.COLORS.gridMajor;
  bgBaseCtx.beginPath();
  for (let x = major; x < W; x += major) {
    bgBaseCtx.moveTo(x + 0.5, 0);
    bgBaseCtx.lineTo(x + 0.5, H);
  }
  for (let y = major; y < H; y += major) {
    bgBaseCtx.moveTo(0, y + 0.5);
    bgBaseCtx.lineTo(W, y + 0.5);
  }
  bgBaseCtx.stroke();

  // Subtle corner lab framing brackets
  bgBaseCtx.strokeStyle = "rgba(0, 229, 255, 0.22)";
  bgBaseCtx.lineWidth = 2;
  const pad = 14;
  const arm = 18;
  bgBaseCtx.beginPath();
  bgBaseCtx.moveTo(pad, pad + arm);
  bgBaseCtx.lineTo(pad, pad);
  bgBaseCtx.lineTo(pad + arm, pad);
  bgBaseCtx.moveTo(W - pad - arm, pad);
  bgBaseCtx.lineTo(W - pad, pad);
  bgBaseCtx.lineTo(W - pad, pad + arm);
  bgBaseCtx.moveTo(pad, H - pad - arm);
  bgBaseCtx.lineTo(pad, H - pad);
  bgBaseCtx.lineTo(pad + arm, H - pad);
  bgBaseCtx.moveTo(W - pad - arm, H - pad);
  bgBaseCtx.lineTo(W - pad, H - pad);
  bgBaseCtx.lineTo(W - pad, H - pad - arm);
  bgBaseCtx.stroke();

  // 2) Scanlines + vignette pre-rendered on bgOverlayCanvas
  bgOverlayCtx.clearRect(0, 0, W, H);
  bgOverlayCtx.fillStyle = "rgba(0, 0, 0, 0.16)";
  for (let y = 0; y < H; y += CONFIG.BG.SCANLINE_GAP) {
    bgOverlayCtx.fillRect(0, y, W, 1);
  }

  const vig = bgOverlayCtx.createRadialGradient(
    W * 0.5,
    H * 0.5,
    H * 0.34,
    W * 0.5,
    H * 0.5,
    W * 0.66
  );
  vig.addColorStop(0, "rgba(0, 0, 0, 0)");
  vig.addColorStop(0.75, "rgba(2, 5, 10, 0.35)");
  vig.addColorStop(1, "rgba(0, 0, 0, 0.78)");
  bgOverlayCtx.fillStyle = vig;
  bgOverlayCtx.fillRect(0, 0, W, H);
}

/* ==========================================================================
   UPDATE
   ========================================================================== */
function updateFps(rawDt) {
  state.fpsAccum += rawDt;
  state.fpsFrames += 1;
  if (state.fpsAccum >= 0.25) {
    state.fps = Math.round(state.fpsFrames / state.fpsAccum);
    state.fpsAccum = 0;
    state.fpsFrames = 0;
  }
}

function update(dt) {
  state.elapsed += dt;
  state.stateElapsed += dt;

  if (state.gameState !== GAME_STATE.PAUSED) {
    updateStreams(dt);
  }

  switch (state.gameState) {
    case GAME_STATE.MENU:
      break;
    case GAME_STATE.PLAYING:
      state.timer += dt;
      break;
    case GAME_STATE.PAUSED:
      break;
    case GAME_STATE.WIN:
      break;
    case GAME_STATE.LOSE:
      break;
  }
}

/* ==========================================================================
   RENDER
   ========================================================================== */
function renderStreams() {
  ctx.save();
  ctx.font = `${CONFIG.BG.STREAM_FONT_SIZE}px ui-monospace, Consolas, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (const s of state.streams) {
    const baseColor = s.isGreen ? "57, 255, 136" : "0, 229, 255";
    const len = s.glyphs.length;
    for (let i = 0; i < len; i++) {
      const gy = s.y - i * s.stepY;
      if (gy < -16 || gy > CONFIG.HEIGHT + 16) continue;
      const fade = (1 - i / len) * s.alpha;
      const isHead = i === 0;
      ctx.fillStyle = isHead
        ? `rgba(${baseColor}, ${(fade * 0.24).toFixed(3)})`
        : `rgba(${baseColor}, ${(fade * 0.11).toFixed(3)})`;
      ctx.fillText(s.glyphs[i], s.x, gy);
    }
  }
  ctx.restore();
}

function renderBackground() {
  ctx.drawImage(bgBaseCanvas, 0, 0);
  renderStreams();
  ctx.drawImage(bgOverlayCanvas, 0, 0);
}

function renderStateScreen() {
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const cx = CONFIG.WIDTH / 2;
  const cy = CONFIG.HEIGHT / 2;

  ctx.fillStyle = CONFIG.COLORS.accent;
  ctx.font = "bold 28px ui-monospace, Consolas, monospace";
  ctx.fillText("G0466: DIGITAL FORENSICS", cx, cy - 28);

  const stateColorMap = {
    [GAME_STATE.MENU]: CONFIG.COLORS.accent,
    [GAME_STATE.PLAYING]: CONFIG.COLORS.success,
    [GAME_STATE.PAUSED]: CONFIG.COLORS.warning,
    [GAME_STATE.WIN]: CONFIG.COLORS.success,
    [GAME_STATE.LOSE]: CONFIG.COLORS.danger,
  };

  ctx.fillStyle = stateColorMap[state.gameState] || CONFIG.COLORS.text;
  ctx.font = "bold 18px ui-monospace, Consolas, monospace";
  ctx.fillText(`STATE: ${state.gameState}`, cx, cy + 10);

  ctx.fillStyle = CONFIG.COLORS.muted;
  ctx.font = "13px ui-monospace, Consolas, monospace";
  if (state.gameState === GAME_STATE.MENU) {
    ctx.fillText("Press ENTER to start  |  F3: FPS overlay", cx, cy + 42);
  } else if (state.gameState === GAME_STATE.PLAYING) {
    ctx.fillText("Press P / ESC to pause  |  F3: FPS overlay", cx, cy + 42);
  } else if (state.gameState === GAME_STATE.PAUSED) {
    ctx.fillText("Press P / ESC to resume  |  F3: FPS overlay", cx, cy + 42);
  } else {
    ctx.fillText("F3: FPS overlay", cx, cy + 42);
  }
}

function renderDebugFps() {
  if (!state.showDebugFps) {
    return;
  }

  const label = `FPS: ${state.fps}  DT: ${(state.dt * 1000).toFixed(1)}ms  STATE: ${state.gameState}`;
  ctx.save();
  ctx.font = "12px ui-monospace, Consolas, monospace";
  const padX = 10;
  const boxW = ctx.measureText(label).width + padX * 2;
  const boxH = 26;
  const x = 12;
  const y = 12;

  ctx.fillStyle = "rgba(7, 9, 15, 0.82)";
  ctx.fillRect(x, y, boxW, boxH);
  ctx.strokeStyle = CONFIG.COLORS.accent;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, boxW - 1, boxH - 1);

  ctx.fillStyle = CONFIG.COLORS.accent;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + padX, y + boxH / 2 + 0.5);
  ctx.restore();
}

function render() {
  renderBackground();
  renderStateScreen();
  renderDebugFps();
}

/* ==========================================================================
   MAIN LOOP
   ========================================================================== */
function loop(timestamp) {
  if (!state.lastTime) {
    state.lastTime = timestamp;
  }
  const rawDt = Math.max((timestamp - state.lastTime) / 1000, 0);
  const dt = Math.min(rawDt, CONFIG.MAX_DT);
  state.lastTime = timestamp;
  state.dt = dt;

  updateFps(rawDt);
  update(dt);
  render();

  requestAnimationFrame(loop);
}

function init() {
  buildStaticBackground();
  initStreams();
  bindInput();
  requestAnimationFrame(loop);
}

init();
