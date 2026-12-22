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
    bg: "#0b101b",
    grid: "rgba(56, 189, 248, 0.06)",
    border: "#1e2d45",
    accent: "#38bdf8",
    success: "#34d399",
    danger: "#f87171",
    warning: "#fbbf24",
    text: "#e6edf3",
    muted: "#7d8fa8",
  },
};

/* ==========================================================================
   CANVAS SETUP
   ========================================================================== */
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

canvas.width = CONFIG.WIDTH;
canvas.height = CONFIG.HEIGHT;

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
function renderBackground() {
  ctx.fillStyle = CONFIG.COLORS.bg;
  ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

  ctx.strokeStyle = CONFIG.COLORS.grid;
  ctx.lineWidth = 1;
  const step = 32;
  ctx.beginPath();
  for (let x = step; x < CONFIG.WIDTH; x += step) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, CONFIG.HEIGHT);
  }
  for (let y = step; y < CONFIG.HEIGHT; y += step) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(CONFIG.WIDTH, y + 0.5);
  }
  ctx.stroke();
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
  bindInput();
  requestAnimationFrame(loop);
}

init();
