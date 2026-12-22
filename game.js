"use strict";

/* ==========================================================================
   CONFIG
   ========================================================================== */
const CONFIG = {
  WIDTH: 960,
  HEIGHT: 640,
  MAX_DT: 0.05,
  COLORS: {
    bg: "#0b101b",
    grid: "rgba(56, 189, 248, 0.06)",
    border: "#1e2d45",
    accent: "#38bdf8",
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
  mode: "init",
  elapsed: 0,
  lastTime: 0,
  level: 1,
  score: 0,
  timer: 0,
};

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
function update(dt) {
  state.elapsed += dt;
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

function render() {
  renderBackground();

  ctx.fillStyle = CONFIG.COLORS.accent;
  ctx.font = "bold 28px ui-monospace, Consolas, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("G0466: DIGITAL FORENSICS", CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2 - 14);

  ctx.fillStyle = CONFIG.COLORS.muted;
  ctx.font = "14px ui-monospace, Consolas, monospace";
  ctx.fillText("Phase 1 initialized — 960x640 canvas ready", CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2 + 20);
}

/* ==========================================================================
   MAIN LOOP
   ========================================================================== */
function loop(timestamp) {
  if (!state.lastTime) {
    state.lastTime = timestamp;
  }
  const rawDt = (timestamp - state.lastTime) / 1000;
  const dt = Math.min(Math.max(rawDt, 0), CONFIG.MAX_DT);
  state.lastTime = timestamp;

  update(dt);
  render();

  requestAnimationFrame(loop);
}

function init() {
  bindInput();
  requestAnimationFrame(loop);
}

init();
