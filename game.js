/**
 * G0466: Digital Forensics
 * Trace an intrusion across a network, from the Email Gateway to the Admin PC.
 *
 * HOW TO PLAY
 *   Core loop: collect evidence -> analyze it -> build the path -> submit.
 *   Real clues name the next hop; decoys cost points. The score and timer are
 *   shown in the HUD.
 *     Level 1, Training Network: 4 nodes, hints, no time limit, no hazards.
 *     Level 2, Live Breach: 6 nodes, countdown, blocker bots that stun you,
 *       make you drop unanalyzed evidence and corrupt evidence left near them.
 *       Shields block hits for a few seconds.
 *   When the inventory is full, picking up an item replaces the oldest analyzed
 *   one (its clue stays logged).
 *
 * CONTROLS
 *   Enter ................. start (menu) / submit path (playing)
 *   WASD or arrows ........ move the drone
 *   Click or drag map ..... fly to the pointer
 *   E or click evidence ... collect (when close)
 *   1-4 or click slot ..... select an inventory item
 *   Space ................. analyze the selected item
 *   Click a node .......... add it to the path (must link to the last one)
 *   Backspace/right-click . undo the last path step
 *   CLEAR / SUBMIT PATH ... on-screen buttons
 *   P or Esc .............. pause / resume
 *   K or speaker icon ..... mute
 *   RESTART button ........ restart the current level
 *   R / N / M ............. restart / next level / menu (end screens)
 *
 * WIN AND LOSE
 *   Win:  submit the exact intrusion path.
 *   Lose: the Level 2 timer reaches 0, or you use all submission attempts.
 *
 * All tuning values live in CONFIG below; LEVELS holds layout and clue text.
 */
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
  MAX_DT: 0.05, // longest frame simulated; slower frames run in slow motion
  MAX_STEP: 1 / 60, // longer frames are split so fast objects can't skip collisions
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
  NODE_DEFAULTS: {
    W: 132,
    H: 88,
    RADIUS: 10,
  },
  EVIDENCE_STYLE: {
    RADIUS: 13,
    TYPES: {
      log: { label: "LOG", color: "#00e5ff" },
      file: { label: "FILE", color: "#ffb020" },
      packet: { label: "PKT", color: "#39ff88" },
      login: { label: "AUTH", color: "#ff3b5c" },
    },
  },
  LINK_STYLE: {
    COLOR: "rgba(0, 229, 255, 0.34)",
    GLOW: "rgba(0, 229, 255, 0.14)",
    PACKET_COLOR: "#39ff88",
    PACKET_RADIUS: 3.2,
  },
  MAP_BOUNDS: {
    LEFT: 24,
    RIGHT: 658,
    TOP: 108,
    BOTTOM: 572,
  },
  PLAYER: {
    RADIUS: 14,
    ACCEL: 1700,
    MAX_SPEED: 310,
    FRICTION: 8.5,
    TRAIL_LENGTH: 16,
    MOUSE_STOP_DIST: 8,
    COLLECT_RADIUS: 48,
  },
  INVENTORY: {
    BAR_HEIGHT: 58,
    SLOT_W: 64,
    SLOT_H: 42,
    SLOT_GAP: 10,
  },
  CONSOLE: {
    X: 676,
    Y: 112,
    W: 262,
    H: 458,
  },
  HUD: {
    HEIGHT: 62,
    FONT: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
    PAD_X: 18,
    RESTART_BTN: { x: 854, y: 16, w: 84, h: 30 },
    CLEAR_BTN: { x: 544, y: 74, w: 78, h: 28 },
    SUBMIT_BTN: { x: 676, y: 74, w: 262, h: 28 },
    PATH_BAR: { x: 24, y: 74, w: 508, h: 28 },
  },
  SCORING: {
    COLLECT_REAL: 100,
    COLLECT_DECOY: 25,
    ANALYZE_REAL: 150,
    COMBO_BONUS: 25,
    SPEED_PER_SEC: 4,
    ACCURACY_FIRST_TRY: 300,
    ACCURACY_PER_ATTEMPT_LEFT: 100,
    WIN_BONUS: 500,
  },
  /* Per-level difficulty. Inventory above 4 would need more number-key bindings. */
  LEVEL_TUNING: {
    1: {
      // Gentle tutorial
      timeLimit: null, // seconds; null counts up with no limit
      maxAttempts: 5,
      maxInventory: 4,
      analyzeDuration: 1.2,
      speedPar: 120, // speed bonus for every second under this
      wrongScorePenalty: 50,
      wrongTimePenalty: 0,
      decoyPenalty: 25,
      stunDuration: 1.0,
      corruptionDelay: 8,
      blockerSpeeds: [],
      ranks: { S: 1850, A: 1650, B: 1350 },
    },
    2: {
      // Medium
      timeLimit: 120,
      maxAttempts: 3,
      maxInventory: 4,
      analyzeDuration: 1.6,
      speedPar: 120,
      wrongScorePenalty: 150,
      wrongTimePenalty: 10,
      decoyPenalty: 75,
      stunDuration: 1.2,
      corruptionDelay: 9, // seconds of blocker contact that destroys evidence
      blockerSpeeds: [100, 110, 115], // same order as LEVELS[1].blockers
      ranks: { S: 2400, A: 2000, B: 1500 },
    },
  },
  // Highest matching score wins; a lost case always gets LOSE_RANK
  // Minimum scores are per level (LEVEL_TUNING); anything lower than B is a C
  RANKS: [
    { rank: "S", color: "#ffb020" },
    { rank: "A", color: "#39ff88" },
    { rank: "B", color: "#00e5ff" },
    { rank: "C", color: "#e6f1ff" },
  ],
  LOSE_RANK: { rank: "F", color: "#ff3b5c" },
  END_SCREEN: {
    CARD_W: 460,
    BASE_H: 270,
    ROW_H: 20,
    BTN_W: 124,
    BTN_H: 34,
    BTN_GAP: 10,
  },
  AUDIO: {
    MASTER_GAIN: 0.3,
    TICK_INTERVAL: 0.05, // minimum seconds between typing ticks
    MUTE_BTN: { x: 814, y: 16, w: 30, h: 30 },
  },
  /* Procedural sounds: each note is an oscillator sweeping from -> to (Hz), starting `at` seconds in */
  SOUNDS: {
    pickup: [{ type: "square", from: 660, to: 1320, at: 0, dur: 0.09, gain: 0.25 }],
    tick: [{ type: "square", from: 1900, to: 1700, at: 0, dur: 0.018, gain: 0.08 }],
    granted: [
      { type: "triangle", from: 880, to: 880, at: 0, dur: 0.1, gain: 0.5 },
      { type: "triangle", from: 1318.5, to: 1318.5, at: 0.09, dur: 0.22, gain: 0.5 },
    ],
    stun: [
      { type: "sawtooth", from: 110, to: 55, at: 0, dur: 0.45, gain: 0.55 },
      { type: "square", from: 117, to: 58, at: 0, dur: 0.45, gain: 0.3 },
    ],
    wrong: [
      { type: "square", from: 220, to: 220, at: 0, dur: 0.12, gain: 0.35 },
      { type: "square", from: 165, to: 165, at: 0.16, dur: 0.22, gain: 0.35 },
    ],
    win: [
      { type: "triangle", from: 523.25, to: 523.25, at: 0, dur: 0.16, gain: 0.55 },
      { type: "triangle", from: 659.25, to: 659.25, at: 0.11, dur: 0.16, gain: 0.55 },
      { type: "triangle", from: 783.99, to: 783.99, at: 0.22, dur: 0.16, gain: 0.55 },
      { type: "triangle", from: 1046.5, to: 1046.5, at: 0.33, dur: 0.5, gain: 0.55 },
    ],
    lose: [
      { type: "sawtooth", from: 392, to: 370, at: 0, dur: 0.28, gain: 0.3 },
      { type: "sawtooth", from: 311, to: 294, at: 0.26, dur: 0.28, gain: 0.3 },
      { type: "sawtooth", from: 233, to: 110, at: 0.52, dur: 0.7, gain: 0.35 },
    ],
  },
  FX: {
    FADE_DURATION: 0.25, // cross-fade between states
    INTRO_DURATION: 0.45, // panel slide-in
    TOAST_EASE: 0.18,
    WIN_BEAM_SPEED: 0.65, // share of the path per second; end card waits for it
    CURSOR_HZ: 1.6,
    SHAKE_HIT: { magnitude: 9, duration: 0.45 },
    SHAKE_WRONG: { magnitude: 4, duration: 0.25 },
    GLITCH_SLICES: 6,
    GLITCH_OFFSET: 28,
  },
  COLLISION: {
    INVULN_DURATION: 2.5,
    GLITCH_DURATION: 0.55,
    HIT_SCORE_PENALTY: 100,
    HIT_KNOCKBACK: 160,
    SHIELD_KNOCKBACK: 130,
    SHIELD_INVULN_DURATION: 0.35,
  },
  CORRUPTION: {
    RANGE_PAD: 14,
    DECAY_PER_SEC: 0.01, // how fast progress heals once blockers leave
  },
  SHIELD: {
    RADIUS: 13,
    DURATION: 6.0,
  },
};

/* ==========================================================================
   LEVEL DEFINITIONS (Array — loaded dynamically by loadLevel)
   ========================================================================== */
const LEVELS = [
  {
    id: 1,
    name: "Training Network",
    objective: "Trace Email Gateway -> Admin PC",
    showHints: true,
    hints: [
      "Collect evidence",
      "Analyze it in the console",
      "Build the path",
    ],
    playerStart: { x: 140, y: 310 },
    nodes: [
      { id: "email", label: "Email Gateway", x: 76, y: 170, w: 132, h: 88, compromised: false, evidenceIds: [] },
      { id: "workstation", label: "Workstation", x: 76, y: 380, w: 132, h: 88, compromised: false, evidenceIds: [] },
      { id: "firewall", label: "Firewall", x: 384, y: 170, w: 132, h: 88, compromised: false, evidenceIds: [] },
      { id: "admin", label: "Admin PC", x: 384, y: 380, w: 132, h: 88, compromised: false, evidenceIds: [] },
    ],
    // 3-step intrusion path (3 hops across 4 nodes)
    intrusionPath: ["email", "workstation", "firewall", "admin"],
    decoyLinks: [
      { from: "email", to: "firewall" },
      { from: "workstation", to: "admin" },
    ],
    // 5 evidence items: 3 real + 2 decoys
    evidence: [
      {
        id: "l1-ev-1",
        type: "log",
        nodeId: "email",
        offsetX: 66,
        offsetY: 136,
        isReal: true,
        timestamp: "02:14:07",
        severity: "MEDIUM",
        clueText: "SMTP log: phishing attachment opened on Workstation",
        pointsToNode: "workstation",
      },
      {
        id: "l1-ev-2",
        type: "file",
        nodeId: "workstation",
        offsetX: 176,
        offsetY: -22,
        isReal: true,
        timestamp: "02:16:42",
        severity: "HIGH",
        clueText: "dropper.bin beaconed outbound through Firewall",
        pointsToNode: "firewall",
      },
      {
        id: "l1-ev-3",
        type: "login",
        nodeId: "firewall",
        offsetX: 172,
        offsetY: 118,
        isReal: true,
        timestamp: "02:21:19",
        severity: "CRITICAL",
        clueText: "Elevated tunnel opened directly to Admin PC",
        pointsToNode: "admin",
      },
      {
        id: "l1-d1",
        type: "packet",
        nodeId: "email",
        offsetX: 214,
        offsetY: -18,
        isReal: false,
        timestamp: "01:58:12",
        severity: "LOW",
        clueText: "Routine TLS health-check to Firewall",
        pointsToNode: "firewall",
      },
      {
        id: "l1-d2",
        type: "log",
        nodeId: "workstation",
        offsetX: 214,
        offsetY: 114,
        isReal: false,
        timestamp: "02:05:44",
        severity: "LOW",
        clueText: "Scheduled AV signature sync",
        pointsToNode: "admin",
      },
    ],
    blockers: [],
    shields: [],
    ...CONFIG.LEVEL_TUNING[1],
  },
  {
    id: 2,
    name: "Live Breach",
    objective: "Trace Email Gateway -> Admin PC (5 steps)",
    showHints: false,
    hints: [],
    playerStart: { x: 122, y: 295 },
    ...CONFIG.LEVEL_TUNING[2],
    nodes: [
      { id: "email", label: "Email Gateway", x: 56, y: 150, w: 132, h: 88, compromised: false, evidenceIds: [] },
      { id: "workstation", label: "Workstation", x: 56, y: 360, w: 132, h: 88, compromised: false, evidenceIds: [] },
      { id: "firewall", label: "Firewall", x: 274, y: 150, w: 132, h: 88, compromised: false, evidenceIds: [] },
      { id: "fileserver", label: "File Server", x: 492, y: 150, w: 132, h: 88, compromised: false, evidenceIds: [] },
      { id: "database", label: "Database", x: 274, y: 360, w: 132, h: 88, compromised: false, evidenceIds: [] },
      { id: "admin", label: "Admin PC", x: 492, y: 360, w: 132, h: 88, compromised: false, evidenceIds: [] },
    ],
    // 5-step intrusion path (5 hops across 6 nodes)
    intrusionPath: ["email", "workstation", "firewall", "database", "fileserver", "admin"],
    // Branching decoy routes
    decoyLinks: [
      { from: "email", to: "firewall" },
      { from: "firewall", to: "fileserver" },
      { from: "workstation", to: "database" },
      { from: "database", to: "admin" },
    ],
    // 8 evidence items: 5 real + 3 decoys
    evidence: [
      {
        id: "l2-ev-1",
        type: "log",
        nodeId: "email",
        offsetX: -10,
        offsetY: 118,
        isReal: true,
        timestamp: "03:02:11",
        severity: "MEDIUM",
        clueText: "Phishing PDF executed payload on Workstation",
        pointsToNode: "workstation",
      },
      {
        id: "l2-ev-2",
        type: "file",
        nodeId: "workstation",
        offsetX: 162,
        offsetY: -18,
        isReal: true,
        timestamp: "03:04:49",
        severity: "HIGH",
        clueText: "Reverse shell punched through Firewall rule #9",
        pointsToNode: "firewall",
      },
      {
        id: "l2-ev-3",
        type: "packet",
        nodeId: "firewall",
        offsetX: 158,
        offsetY: 112,
        isReal: true,
        timestamp: "03:07:22",
        severity: "HIGH",
        clueText: "Encrypted SQL tunnel opened to Database",
        pointsToNode: "database",
      },
      {
        id: "l2-ev-4",
        type: "login",
        nodeId: "database",
        offsetX: 168,
        offsetY: -16,
        isReal: true,
        timestamp: "03:11:05",
        severity: "CRITICAL",
        clueText: "Dumped tables pushed to File Server share",
        pointsToNode: "fileserver",
      },
      {
        id: "l2-ev-5",
        type: "file",
        nodeId: "fileserver",
        offsetX: 146,
        offsetY: 118,
        isReal: true,
        timestamp: "03:14:38",
        severity: "CRITICAL",
        clueText: "Archive exfiltrated from Admin PC terminal",
        pointsToNode: "admin",
      },
      // 3 decoy items along the branching route
      {
        id: "l2-d1",
        type: "packet",
        nodeId: "email",
        offsetX: 166,
        offsetY: -18,
        isReal: false,
        timestamp: "02:51:10",
        severity: "LOW",
        clueText: "Routine TLS health-check to Firewall",
        pointsToNode: "firewall",
      },
      {
        id: "l2-d2",
        type: "log",
        nodeId: "firewall",
        offsetX: 168,
        offsetY: -20,
        isReal: false,
        timestamp: "02:57:44",
        severity: "LOW",
        clueText: "Scheduled AV signature update from File Server",
        pointsToNode: "fileserver",
      },
      {
        id: "l2-d3",
        type: "login",
        nodeId: "database",
        offsetX: 166,
        offsetY: 102,
        isReal: false,
        timestamp: "03:00:18",
        severity: "LOW",
        clueText: "Authorized backup job from Admin PC",
        pointsToNode: "admin",
      },
    ],
    // 3 moving blockers: 2 patrolling wiper bots + 1 bouncing traffic flood
    blockers: [
      {
        kind: "wiper",
        radius: 15,
        path: [
          { x: 226, y: 140 },
          { x: 226, y: 470 },
        ],
      },
      {
        kind: "wiper",
        radius: 15,
        path: [
          { x: 446, y: 470 },
          { x: 446, y: 140 },
        ],
      },
      {
        kind: "flood",
        radius: 16,
        x: 340,
        y: 295,
        vx: 112,
        vy: 96,
      },
    ],
    shields: [
      { id: "l2-sh-1", x: 122, y: 500, radius: 13 },
      { id: "l2-sh-2", x: 558, y: 500, radius: 13 },
    ],
  },
];

function getLevelConfig(levelId = state.level) {
  return LEVELS.find((lvl) => lvl.id === levelId) || LEVELS[0];
}

function getMaxInventory() {
  return getLevelConfig(state.level).maxInventory;
}

function getMaxAttempts() {
  return getLevelConfig(state.level).maxAttempts;
}

function getAnalyzeDuration() {
  return getLevelConfig(state.level).analyzeDuration;
}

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

/* Holds the last frame of the previous state while the next one fades in */
const fadeCanvas = document.createElement("canvas");
fadeCanvas.width = CONFIG.WIDTH;
fadeCanvas.height = CONFIG.HEIGHT;
const fadeCtx = fadeCanvas.getContext("2d");

/* One copy of the frame per glitch frame, so slices don't each snapshot the live canvas */
const glitchCanvas = document.createElement("canvas");
glitchCanvas.width = CONFIG.WIDTH;
glitchCanvas.height = CONFIG.HEIGHT;
const glitchCtx = glitchCanvas.getContext("2d");

/* ==========================================================================
   AUDIO (procedural Web Audio, no asset files)
   ========================================================================== */
// Lives outside `state` so the mute choice survives restarts and level changes
const audio = {
  context: null,
  master: null,
  muted: false,
  lastTickAt: 0,
};

/* Browsers only allow audio after a user gesture, so call this from input events */
function unlockAudio() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;
  if (!audio.context) {
    audio.context = new AudioContextClass();
    audio.master = audio.context.createGain();
    audio.master.gain.value = audio.muted ? 0 : CONFIG.AUDIO.MASTER_GAIN;
    audio.master.connect(audio.context.destination);
  }
  if (audio.context.state !== "running") {
    audio.context.resume().catch(() => {}); // the next gesture retries
  }
}

function playSound(name) {
  const { context, master } = audio;
  // Scheduling on a suspended context would replay a backlog on resume
  if (!context || context.state !== "running" || audio.muted) return;

  for (const note of CONFIG.SOUNDS[name]) {
    const start = context.currentTime + note.at;
    const end = start + note.dur;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = note.type;
    osc.frequency.setValueAtTime(note.from, start);
    osc.frequency.exponentialRampToValueAtTime(note.to, end);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(note.gain, start + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain).connect(master);
    osc.start(start);
    osc.stop(end);
  }
}

function playTypingTick() {
  if (state.elapsed - audio.lastTickAt < CONFIG.AUDIO.TICK_INTERVAL) return;
  audio.lastTickAt = state.elapsed;
  playSound("tick");
}

function toggleMute() {
  audio.muted = !audio.muted;
  if (audio.master) {
    audio.master.gain.value = audio.muted ? 0 : CONFIG.AUDIO.MASTER_GAIN;
  }
}

/* ==========================================================================
   STATE
   ========================================================================== */
const state = {
  gameState: GAME_STATE.MENU,
  prevState: null,
  stateElapsed: 0,
  elapsed: 0,
  lastTime: 0,
  level: 1,
  score: 0,
  combo: 0,
  scoreBreakdown: {
    collect: 0,
    analyze: 0,
    decoyPenalty: 0,
    wrongPenalty: 0,
    speedBonus: 0,
    accuracyBonus: 0,
    winBonus: 0,
  },
  popups: [],
  timer: 0,
  streams: [],
  inventory: [],
  selectedSlot: 0,
  analysis: null, // { itemId, progress, text, typedChars }
  playerPath: [],
  attemptsLeft: 3,
  wrongStepIndex: -1, // 0-based index of first wrong step, -1 if none
  wrongFeedback: "",
  loseReason: "",
  playTime: 0, // PLAYING seconds since level load; frozen while paused
  cardTime: 0, // seconds the end card has been visible
  fadeStartedAt: -Infinity,
  toastStartedAt: 0,
  shakeUntil: 0,
  shakeDuration: 0,
  shakeMagnitude: 0,
  winAnimProgress: 0, // 0..1 wave traveling along the correct path on WIN
  nearbyEvidenceId: null,
  pickupAnims: [],
  toastText: "",
  toastColor: "#ffb020",
  toastUntil: 0,
  glitchUntil: 0,
};

let nodes = [];
let links = [];
let evidence = [];
let clues = [];
let blockers = [];
let shields = [];

const player = {
  x: 0, // set by resetPlayer()
  y: 0,
  vx: 0,
  vy: 0,
  radius: CONFIG.PLAYER.RADIUS,
  stunnedUntil: 0,
  invulnUntil: 0,
  shieldUntil: 0,
  targetX: null,
  targetY: null,
  angle: -Math.PI / 2,
  trail: [],
};

function resetPlayer(levelId = state.level) {
  const levelCfg = getLevelConfig(levelId);
  const start = levelCfg.playerStart;
  player.x = start.x;
  player.y = start.y;
  player.vx = 0;
  player.vy = 0;
  player.radius = CONFIG.PLAYER.RADIUS;
  player.stunnedUntil = 0;
  player.invulnUntil = 0;
  player.shieldUntil = 0;
  player.targetX = null;
  player.targetY = null;
  player.angle = -Math.PI / 2;
  player.trail = [];
  state.glitchUntil = 0;
}

function getNodeById(id) {
  return nodes.find((n) => n.id === id) || null;
}

function getNodeAtPoint(px, py) {
  for (const node of nodes) {
    if (
      px >= node.x &&
      px <= node.x + node.w &&
      py >= node.y &&
      py <= node.y + node.h
    ) {
      return node;
    }
  }
  return null;
}

function hasLinkBetween(idA, idB) {
  return links.some(
    (l) =>
      (l.from === idA && l.to === idB) ||
      (l.from === idB && l.to === idA)
  );
}

function getClearButtonRect() {
  return CONFIG.HUD.CLEAR_BTN;
}

function getSubmitButtonRect() {
  return CONFIG.HUD.SUBMIT_BTN;
}

function getRestartButtonRect() {
  return CONFIG.HUD.RESTART_BTN;
}

function restartLevel(levelId = state.level) {
  startFade(); // PLAYING -> PLAYING is not a state change, so fade explicitly
  loadLevel(levelId);
  setGameState(GAME_STATE.PLAYING);
  showToast(`LEVEL ${state.level} RESTARTED`, CONFIG.COLORS.cyan, 1.2);
}

function initBlockers(levelId = state.level) {
  const levelCfg = getLevelConfig(levelId);
  const defs = Array.isArray(levelCfg.blockers) ? levelCfg.blockers : [];

  blockers = defs.map((def, i) => {
    const hasPath = Array.isArray(def.path) && def.path.length >= 2;
    const startX = hasPath ? def.path[0].x : def.x ?? CONFIG.MAP_BOUNDS.LEFT + 80;
    const startY = hasPath ? def.path[0].y : def.y ?? CONFIG.MAP_BOUNDS.TOP + 80;
    const speed = levelCfg.blockerSpeeds[i];
    // vx/vy in the layout only give a bouncing blocker its direction
    const heading = Math.atan2(def.vy ?? 1, def.vx ?? 1);
    const vx = hasPath ? 0 : Math.cos(heading) * speed;
    const vy = hasPath ? 0 : Math.sin(heading) * speed;

    return {
      x: startX,
      y: startY,
      vx,
      vy,
      radius: def.radius ?? 16,
      path: hasPath ? def.path.map((pt) => ({ x: pt.x, y: pt.y })) : [],
      pathIndex: hasPath ? 1 : 0,
      speed,
      kind: def.kind || (hasPath ? "wiper" : "flood"),
      trail: [],
      glitchSeed: Math.random() * 100,
    };
  });
}

function initShields(levelId = state.level) {
  const levelCfg = getLevelConfig(levelId);
  const defs = Array.isArray(levelCfg.shields) ? levelCfg.shields : [];
  shields = defs.map((def, i) => ({
    id: def.id || `shield-${i + 1}`,
    x: def.x,
    y: def.y,
    radius: def.radius ?? CONFIG.SHIELD.RADIUS,
    collected: false,
  }));
}

function loadLevel(levelId = 1) {
  const levelCfg = getLevelConfig(levelId);
  state.level = levelCfg.id;
  state.timer = levelCfg.timeLimit ? levelCfg.timeLimit : 0;
  state.stateElapsed = 0;
  state.loseReason = "";
  state.playTime = 0;
  state.cardTime = 0;
  state.shakeUntil = 0;
  state.shakeDuration = 0;
  state.shakeMagnitude = 0;
  state.toastText = "";
  state.toastUntil = 0;
  // Drop held input so the click/key that triggered the load can't steer the drone
  input.keys.clear();
  input.mouseDown = false;
  initNodes(levelCfg.id);
  initLinks(levelCfg.id);
  initEvidence(levelCfg.id);
  initBlockers(levelCfg.id);
  initShields(levelCfg.id);
  resetPlayer(levelCfg.id);
}

function hasNextLevel() {
  return LEVELS.some((lvl) => lvl.id === state.level + 1);
}

function goToNextLevel() {
  if (!hasNextLevel()) return;
  loadLevel(state.level + 1);
  setGameState(GAME_STATE.PLAYING);
}

function goToMenu() {
  loadLevel(LEVELS[0].id);
  setGameState(GAME_STATE.MENU);
}

function loseLevel(reason) {
  state.loseReason = reason;
  showToast(reason, CONFIG.COLORS.red, 1.8);
  playSound("lose");
  setGameState(GAME_STATE.LOSE);
}

/* Seconds spent on the level, for both count-up and countdown timers */
function getElapsedLevelTime() {
  const { timeLimit } = getLevelConfig(state.level);
  return timeLimit ? timeLimit - state.timer : state.timer;
}

function getEndStats() {
  const won = state.gameState === GAME_STATE.WIN;
  const wrongSubmissions = getMaxAttempts() - state.attemptsLeft;
  return {
    won,
    time: getElapsedLevelTime(),
    score: state.score,
    // Share of submitted paths that were correct
    accuracy: won ? Math.round(100 / (wrongSubmissions + 1)) : 0,
    analyzed: evidence.filter((e) => e.analyzed).length,
    totalEvidence: evidence.length,
    rank: won
      ? CONFIG.RANKS.find((r) => state.score >= (getLevelConfig(state.level).ranks[r.rank] ?? 0))
      : CONFIG.LOSE_RANK,
  };
}

function getEndBreakdownRows() {
  const b = state.scoreBreakdown;
  const C = CONFIG.COLORS;
  const bonusRows = [
    ["Path Match Bonus", `+${b.winBonus}`, C.cyan],
    ["Speed Bonus", `+${b.speedBonus}`, C.cyan],
    ["Accuracy Bonus", `+${b.accuracyBonus}`, C.cyan],
  ];
  return [
    ["Evidence Collected", `+${b.collect}`, C.text],
    ["Real Analysis + Combo", `+${b.analyze}`, C.neonGreen],
    ...(state.gameState === GAME_STATE.WIN ? bonusRows : []),
    ["Decoy Penalties", `-${b.decoyPenalty}`, b.decoyPenalty > 0 ? C.red : C.muted],
    ["Wrong Paths + Wiper Hits", `-${b.wrongPenalty}`, b.wrongPenalty > 0 ? C.red : C.muted],
  ];
}

function getEndCardRect() {
  const { CARD_W, BASE_H, ROW_H } = CONFIG.END_SCREEN;
  const h = BASE_H + getEndBreakdownRows().length * ROW_H;
  return { x: (CONFIG.WIDTH - CARD_W) / 2, y: (CONFIG.HEIGHT - h) / 2, w: CARD_W, h };
}

/* Buttons for the current end screen: shared by rendering, clicks, and hotkeys */
function getEndButtons() {
  const won = state.gameState === GAME_STATE.WIN;
  if (!won && state.gameState !== GAME_STATE.LOSE) return [];

  const defs = [
    { label: "RESTART", key: "R", code: "KeyR", color: CONFIG.COLORS.cyan, action: () => restartLevel() },
  ];
  if (won && hasNextLevel()) {
    defs.push({ label: "NEXT LEVEL", key: "N", code: "KeyN", color: CONFIG.COLORS.neonGreen, action: goToNextLevel });
  }
  defs.push({ label: "MENU", key: "M", code: "KeyM", color: CONFIG.COLORS.amber, action: goToMenu });

  const { BTN_W, BTN_H, BTN_GAP } = CONFIG.END_SCREEN;
  const card = getEndCardRect();
  const totalW = defs.length * BTN_W + (defs.length - 1) * BTN_GAP;
  const startX = card.x + (card.w - totalW) / 2;
  return defs.map((def, i) => ({
    ...def,
    x: startX + i * (BTN_W + BTN_GAP),
    y: card.y + card.h - BTN_H - 18,
    w: BTN_W,
    h: BTN_H,
  }));
}

function isPointInRect(px, py, r) {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

function tryAddNodeToPath(nodeId) {
  const node = getNodeById(nodeId);
  if (!node) return false;

  if (state.playerPath.includes(nodeId)) {
    showToast(`${node.label} ALREADY IN PATH`, CONFIG.COLORS.amber, 1.1);
    return false;
  }

  if (state.playerPath.length > 0) {
    const prevId = state.playerPath[state.playerPath.length - 1];
    const prevNode = getNodeById(prevId);
    if (!hasLinkBetween(prevId, nodeId)) {
      const prevLabel = prevNode ? prevNode.label : prevId;
      showToast(`NO LINK FROM ${prevLabel.toUpperCase()}`, CONFIG.COLORS.red, 1.3);
      return false;
    }
  }

  state.playerPath.push(nodeId);
  state.wrongStepIndex = -1;
  state.wrongFeedback = "";
  showToast(`PATH +${state.playerPath.length}: ${node.label}`, CONFIG.COLORS.cyan, 1.0);
  return true;
}

function removeLastPathNode() {
  if (state.playerPath.length === 0) return false;
  const removedId = state.playerPath.pop();
  state.wrongStepIndex = -1;
  state.wrongFeedback = "";
  const node = getNodeById(removedId);
  showToast(
    `REMOVED: ${node ? node.label : removedId}`,
    CONFIG.COLORS.amber,
    1.0
  );
  return true;
}

function clearPlayerPath() {
  if (state.playerPath.length === 0) return false;
  state.playerPath = [];
  state.wrongStepIndex = -1;
  state.wrongFeedback = "";
  showToast("PATH CLEARED", CONFIG.COLORS.amber, 1.0);
  return true;
}

function spawnScorePopup(text, x, y, color = CONFIG.COLORS.neonGreen) {
  state.popups.push({
    text,
    x,
    y,
    vy: -42,
    color,
    life: 0,
    duration: 1.15,
  });
}

function addScore(delta, x, y, customLabel = null) {
  state.score = Math.max(0, state.score + delta);
  const sign = delta >= 0 ? "+" : "";
  const label = customLabel || `${sign}${delta}`;
  const color = delta >= 0 ? CONFIG.COLORS.neonGreen : CONFIG.COLORS.red;
  if (typeof x === "number" && typeof y === "number") {
    spawnScorePopup(label, x, y, color);
  }
}

function updatePopups(dt) {
  for (let i = state.popups.length - 1; i >= 0; i--) {
    const p = state.popups[i];
    p.life += dt;
    p.y += p.vy * dt;
    p.vy *= Math.exp(-1.8 * dt);
    if (p.life >= p.duration) {
      state.popups.splice(i, 1);
    }
  }
}

function submitPath() {
  if (state.gameState !== GAME_STATE.PLAYING) return false;
  if (state.playerPath.length === 0) {
    showToast("BUILD A PATH FIRST", CONFIG.COLORS.amber, 1.3);
    return false;
  }

  const levelCfg = getLevelConfig(state.level);
  const expected = levelCfg.intrusionPath;

  // Find the first differing step without revealing the expected node
  let mismatchIdx = -1;
  const minLen = Math.min(state.playerPath.length, expected.length);
  for (let i = 0; i < minLen; i++) {
    if (state.playerPath[i] !== expected[i]) {
      mismatchIdx = i;
      break;
    }
  }

  if (mismatchIdx === -1 && state.playerPath.length === expected.length) {
    // Exact match -> calculate bonuses & WIN with success animation along the path!
    const speedBonus = Math.max(
      0,
      Math.round((levelCfg.speedPar - getElapsedLevelTime()) * CONFIG.SCORING.SPEED_PER_SEC)
    );
    const accuracyBonus =
      state.attemptsLeft === getMaxAttempts()
        ? CONFIG.SCORING.ACCURACY_FIRST_TRY
        : // A retry must never out-earn a first-try solve
          Math.min(
            state.attemptsLeft * CONFIG.SCORING.ACCURACY_PER_ATTEMPT_LEFT,
            CONFIG.SCORING.ACCURACY_FIRST_TRY - CONFIG.SCORING.ACCURACY_PER_ATTEMPT_LEFT
          );
    const winBonus = CONFIG.SCORING.WIN_BONUS;

    state.scoreBreakdown.winBonus = winBonus;
    state.scoreBreakdown.speedBonus = speedBonus;
    state.scoreBreakdown.accuracyBonus = accuracyBonus;

    addScore(winBonus, 340, 260, `PATH MATCH +${winBonus}`);
    if (speedBonus > 0) addScore(speedBonus, 340, 290, `SPEED +${speedBonus}`);
    addScore(accuracyBonus, 340, 320, `ACCURACY +${accuracyBonus}`);

    state.wrongStepIndex = -1;
    state.wrongFeedback = "";
    state.winAnimProgress = 0;
    playSound("win");
    setGameState(GAME_STATE.WIN);
    return true;
  }

  // Wrong submission: subtract score, reset combo, apply time penalty, decrement attempts
  const penalty = levelCfg.wrongScorePenalty;
  state.scoreBreakdown.wrongPenalty += penalty;
  state.combo = 0;
  addScore(-penalty, 340, 240, `-${penalty}`);
  if (levelCfg.timeLimit) {
    state.timer = Math.max(0, state.timer - levelCfg.wrongTimePenalty);
  } else {
    state.timer += levelCfg.wrongTimePenalty;
  }
  state.attemptsLeft = Math.max(0, state.attemptsLeft - 1);

  if (mismatchIdx !== -1) {
    state.wrongStepIndex = mismatchIdx;
    state.wrongFeedback = `Step ${mismatchIdx + 1} is incorrect`;
  } else {
    state.wrongStepIndex = Math.max(0, state.playerPath.length - 1);
    state.wrongFeedback =
      state.playerPath.length < expected.length
        ? `Path incomplete (${state.playerPath.length}/${expected.length} steps)`
        : `Path too long (expected ${expected.length} steps)`;
  }

  if (state.attemptsLeft <= 0) {
    loseLevel("NO ATTEMPTS LEFT");
    return false;
  }

  playSound("wrong");
  startShake(CONFIG.FX.SHAKE_WRONG);

  const timeNote = levelCfg.wrongTimePenalty
    ? `, ${levelCfg.timeLimit ? "-" : "+"}${levelCfg.wrongTimePenalty}s`
    : "";
  showToast(
    `${state.wrongFeedback}  |  -${penalty} PTS${timeNote}`,
    CONFIG.COLORS.red,
    2.4
  );
  return false;
}

function getNodeCenter(node) {
  return {
    x: node.x + node.w / 2,
    y: node.y + node.h / 2,
  };
}

function initNodes(levelId = state.level) {
  const levelCfg = getLevelConfig(levelId);
  const defs = levelCfg.nodes;
  nodes = defs.map((def) => ({
    id: def.id,
    label: def.label,
    x: def.x,
    y: def.y,
    w: def.w,
    h: def.h,
    compromised: Boolean(def.compromised),
    highlighted: false,
    evidenceIds: Array.isArray(def.evidenceIds) ? [...def.evidenceIds] : [],
  }));
}

function initLinks(levelId = state.level) {
  const levelCfg = getLevelConfig(levelId);
  const path = levelCfg.intrusionPath;
  const built = [];

  for (let i = 0; i < path.length - 1; i++) {
    built.push({
      from: path[i],
      to: path[i + 1],
      packets: [
        { t: Math.random(), speed: 0.24 + Math.random() * 0.14 },
        { t: (Math.random() + 0.5) % 1, speed: 0.24 + Math.random() * 0.14 },
      ],
    });
  }

  for (const decoy of levelCfg.decoyLinks) {
    built.push({
      from: decoy.from,
      to: decoy.to,
      packets: [
        { t: Math.random(), speed: 0.2 + Math.random() * 0.16 },
      ],
    });
  }

  links = built;
}

function initEvidence(levelId = state.level) {
  const levelCfg = getLevelConfig(levelId);
  for (const node of nodes) {
    node.evidenceIds = [];
    node.highlighted = false;
  }

  evidence = (levelCfg.evidence || []).map((def) => {
    const anchor = getNodeById(def.nodeId);
    const x = anchor ? anchor.x + def.offsetX : 0;
    const y = anchor ? anchor.y + def.offsetY : 0;

    if (anchor) {
      anchor.evidenceIds.push(def.id);
    }

    return {
      id: def.id,
      type: def.type,
      nodeId: def.nodeId,
      x,
      y,
      collected: false,
      analyzed: false,
      corrupted: false,
      scored: false, // collect points are paid once, even if dropped and re-collected
      corruptProgress: 0,
      beingCorrupted: false,
      isReal: Boolean(def.isReal),
      timestamp: def.timestamp || "00:00:00",
      severity: def.severity || (def.isReal ? "HIGH" : "LOW"),
      clueText: def.clueText,
      pointsToNode: def.pointsToNode,
    };
  });

  clues = [];
  state.score = 0;
  state.combo = 0;
  state.scoreBreakdown = {
    collect: 0,
    analyze: 0,
    decoyPenalty: 0,
    wrongPenalty: 0,
    speedBonus: 0,
    accuracyBonus: 0,
    winBonus: 0,
  };
  state.popups = [];
  state.inventory = [];
  state.selectedSlot = 0;
  state.analysis = null;
  state.playerPath = [];
  state.attemptsLeft = getMaxAttempts();
  state.wrongStepIndex = -1;
  state.wrongFeedback = "";
  state.winAnimProgress = 0;
  state.nearbyEvidenceId = null;
  state.pickupAnims = [];
}

function getClueForEvidence(evidenceId) {
  return clues.find((c) => c.evidenceId === evidenceId) || null;
}

function recordClueFromEvidence(item) {
  if (!item || getClueForEvidence(item.id)) return null;

  const srcNode = getNodeById(item.nodeId);
  const dstNode = item.isReal ? getNodeById(item.pointsToNode) : null;

  const clue = {
    evidenceId: item.id,
    timestamp: item.timestamp || "00:00:00",
    source: srcNode ? srcNode.label : item.nodeId,
    destination: item.isReal
      ? dstNode
        ? dstNode.label
        : item.pointsToNode
      : "None",
    fromNodeId: item.nodeId,
    toNodeId: item.isReal ? item.pointsToNode : null,
    severity: item.isReal ? item.severity || "HIGH" : "NONE",
    isReal: Boolean(item.isReal),
    message: item.isReal ? item.clueText : "No malicious activity found",
  };

  clues.push(clue);

  if (clue.isReal && dstNode) {
    dstNode.highlighted = true;
  }

  return clue;
}

function getSelectedInventoryItem() {
  return state.inventory[state.selectedSlot] || null;
}

function selectInventorySlot(index) {
  if (index < 0 || index >= getMaxInventory()) return false;
  state.selectedSlot = index;
  return true;
}

function buildAnalysisText(item) {
  const srcNode = getNodeById(item.nodeId);
  const srcLabel = srcNode ? srcNode.label : item.nodeId;
  const ts = item.timestamp || "00:00:00";

  if (!item.isReal) {
    return (
      `TIME: ${ts}\n` +
      `SRC:  ${srcLabel}\n` +
      `DEST: None\n` +
      `SEV:  NONE\n\n` +
      `No malicious activity found`
    );
  }

  const targetNode = getNodeById(item.pointsToNode);
  const targetLabel = targetNode ? targetNode.label : item.pointsToNode;
  const sev = item.severity || "HIGH";
  return (
    `TIME: ${ts}\n` +
    `SRC:  ${srcLabel}\n` +
    `DEST: ${targetLabel}\n` +
    `SEV:  ${sev}\n\n` +
    `${item.clueText}`
  );
}

function startAnalysis() {
  const item = getSelectedInventoryItem();
  if (!item) {
    showToast("NO ITEM IN SELECTED SLOT", CONFIG.COLORS.amber, 1.2);
    return false;
  }
  if (item.analyzed) {
    showToast("ALREADY ANALYZED", CONFIG.COLORS.cyan, 1.0);
    return false;
  }
  if (state.analysis && state.analysis.itemId === item.id) {
    return false;
  }
  state.analysis = {
    itemId: item.id,
    progress: 0,
    duration: getAnalyzeDuration(),
    text: buildAnalysisText(item),
    typedChars: 0,
  };
  return true;
}

function updateAnalysis(dt) {
  if (!state.analysis) return;
  const a = state.analysis;
  a.progress = Math.min(a.progress + dt / a.duration, 1);
  const typedBefore = a.typedChars;
  a.typedChars = Math.floor(a.progress * a.text.length);
  if (a.text.slice(typedBefore, a.typedChars).trim()) {
    playTypingTick();
  }

  if (a.progress >= 1) {
    const item = state.inventory.find((e) => e.id === a.itemId);
    if (item) {
      item.analyzed = true;
      recordClueFromEvidence(item);
      const px = CONFIG.CONSOLE.X + CONFIG.CONSOLE.W / 2;
      const py = CONFIG.CONSOLE.Y + 130;
      if (item.isReal) {
        playSound("granted");
        state.combo += 1;
        const pts =
          CONFIG.SCORING.ANALYZE_REAL +
          Math.max(0, state.combo - 1) * CONFIG.SCORING.COMBO_BONUS;
        state.scoreBreakdown.analyze += pts;
        addScore(
          pts,
          px,
          py,
          state.combo > 1 ? `+${pts} (x${state.combo})` : `+${pts}`
        );
        showToast("CLUE LOGGED: REAL THREAT", CONFIG.COLORS.red, 1.6);
      } else {
        const pen = getLevelConfig(state.level).decoyPenalty;
        state.combo = 0;
        state.scoreBreakdown.decoyPenalty += pen;
        addScore(-pen, px, py, `DECOY -${pen}`);
        showToast("No malicious activity found", CONFIG.COLORS.muted, 1.6);
      }
    }
    state.analysis = null;
  }
}

function showToast(text, color = CONFIG.COLORS.amber, duration = 1.6) {
  state.toastText = text;
  state.toastStartedAt = state.elapsed;
  state.toastColor = color;
  state.toastUntil = state.elapsed + duration;
}

function findNearestEvidence() {
  let closest = null;
  let closestDist = CONFIG.PLAYER.COLLECT_RADIUS;

  for (const item of evidence) {
    if (item.collected) continue;
    const d = Math.hypot(item.x - player.x, item.y - player.y);
    if (d <= closestDist) {
      closestDist = d;
      closest = item;
    }
  }

  return closest;
}

function getEvidenceAtPoint(px, py) {
  const hitR = CONFIG.EVIDENCE_STYLE.RADIUS + 10;
  for (const item of evidence) {
    if (item.collected) continue;
    if (Math.hypot(item.x - px, item.y - py) <= hitR) {
      return item;
    }
  }
  return null;
}

function getInventorySlotRect(index) {
  const max = getMaxInventory();
  const sw = CONFIG.INVENTORY.SLOT_W;
  const sh = CONFIG.INVENTORY.SLOT_H;
  const gap = CONFIG.INVENTORY.SLOT_GAP;
  const totalW = max * sw + (max - 1) * gap;
  const startX = (CONFIG.WIDTH - totalW) / 2;
  const y = CONFIG.HEIGHT - CONFIG.INVENTORY.BAR_HEIGHT + (CONFIG.INVENTORY.BAR_HEIGHT - sh) / 2;
  return {
    x: startX + index * (sw + gap),
    y,
    w: sw,
    h: sh,
  };
}

/* Full only when nothing analyzed is left to recycle */
function isInventoryFull() {
  return (
    state.inventory.length >= getMaxInventory() &&
    !state.inventory.some((e) => e.analyzed)
  );
}

function recycleAnalyzedItem() {
  const idx = state.inventory.findIndex((e) => e.analyzed);
  state.inventory.splice(idx, 1);
  if (state.selectedSlot > idx) state.selectedSlot -= 1;
}

function collectEvidence(item) {
  if (!item || item.collected) return false;
  if (item.corrupted) {
    showToast("EVIDENCE CORRUPTED (UNREADABLE)", CONFIG.COLORS.red, 1.5);
    return false;
  }

  if (isInventoryFull()) {
    showToast("INVENTORY FULL: ANALYZE AN ITEM FIRST", CONFIG.COLORS.amber);
    return false;
  }
  if (state.inventory.length >= getMaxInventory()) {
    recycleAnalyzedItem();
  }

  const slotIndex = state.inventory.length;
  const slotRect = getInventorySlotRect(slotIndex);
  const meta = CONFIG.EVIDENCE_STYLE.TYPES[item.type] || {
    label: "DATA",
    color: CONFIG.COLORS.cyan,
  };

  item.collected = true;
  state.inventory.push(item);
  playSound("pickup");

  // Scoring for collecting evidence (do not reveal isReal via popup text)
  if (!item.scored) {
    const pts = item.isReal
      ? CONFIG.SCORING.COLLECT_REAL
      : CONFIG.SCORING.COLLECT_DECOY;
    item.scored = true;
    state.scoreBreakdown.collect += pts;
    addScore(pts, item.x, item.y - 16, `+${pts}`);
  }

  state.pickupAnims.push({
    type: item.type,
    color: meta.color,
    label: meta.label,
    startX: item.x,
    startY: item.y,
    endX: slotRect.x + slotRect.w / 2,
    endY: slotRect.y + slotRect.h / 2,
    t: 0,
    duration: 0.45,
  });

  showToast(`COLLECTED ${meta.label}`, CONFIG.COLORS.neonGreen, 1.1);
  return true;
}

/* Snapshot the frame on screen so render() can fade it out over the new one */
function startFade() {
  fadeCtx.drawImage(canvas, 0, 0);
  state.fadeStartedAt = state.elapsed;
}

function startShake({ magnitude, duration }) {
  state.shakeMagnitude = magnitude;
  state.shakeDuration = duration;
  state.shakeUntil = state.elapsed + duration;
}

function clamp01(t) {
  return Math.min(Math.max(t, 0), 1);
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - clamp01(t), 3);
}

/* LOSE shows its card at once; WIN waits for the path beam to finish */
function isEndCardVisible() {
  if (state.gameState === GAME_STATE.LOSE) return true;
  return state.gameState === GAME_STATE.WIN && state.winAnimProgress >= 1;
}

function getEndCardEase() {
  return easeOutCubic(state.cardTime / CONFIG.FX.INTRO_DURATION);
}

function revealEndCard() {
  state.winAnimProgress = 1;
}

function setGameState(nextState) {
  if (!Object.values(GAME_STATE).includes(nextState)) {
    return false;
  }
  if (state.gameState === nextState) {
    return false;
  }
  startFade();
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
  if (
    e.code === "ArrowUp" ||
    e.code === "ArrowDown" ||
    e.code === "ArrowLeft" ||
    e.code === "ArrowRight" ||
    e.code === "Space" ||
    e.code === "Backspace"
  ) {
    e.preventDefault();
  }

  if (e.code === "KeyK" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
    toggleMute();
    return;
  }

  // End-screen hotkeys (ignore browser shortcuts such as Ctrl+R)
  if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const endButton = getEndButtons().find((btn) => btn.code === e.code);
    if (endButton) {
      endButton.action();
      return;
    }
  }

  if (!e.repeat) {
    if (e.code === "Enter") {
      if (state.gameState === GAME_STATE.MENU) {
        setGameState(GAME_STATE.PLAYING);
      } else if (state.gameState === GAME_STATE.PLAYING) {
        submitPath();
      }
    } else if (e.code === "KeyP" || e.code === "Escape") {
      if (state.gameState === GAME_STATE.PLAYING) {
        setGameState(GAME_STATE.PAUSED);
      } else if (state.gameState === GAME_STATE.PAUSED) {
        setGameState(GAME_STATE.PLAYING);
      }
    } else if (e.code === "KeyE" && state.gameState === GAME_STATE.PLAYING) {
      const target = findNearestEvidence();
      if (target) {
        collectEvidence(target);
      }
    } else if (e.code === "Space" && state.gameState === GAME_STATE.PLAYING) {
      startAnalysis();
    } else if (e.code === "Backspace" && state.gameState === GAME_STATE.PLAYING) {
      removeLastPathNode();
    } else if (
      state.gameState === GAME_STATE.PLAYING &&
      (e.code === "Digit1" ||
        e.code === "Digit2" ||
        e.code === "Digit3" ||
        e.code === "Digit4")
    ) {
      const slotIdx = Number(e.code.replace("Digit", "")) - 1;
      selectInventorySlot(slotIdx);
    }
  }

  input.keys.add(e.code);
}

function handleKeyUp(e) {
  input.keys.delete(e.code);
}

function getCanvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  // The rect includes the CSS border; the drawing surface does not
  return {
    x: (e.clientX - rect.left - canvas.clientLeft) * (canvas.width / canvas.clientWidth),
    y: (e.clientY - rect.top - canvas.clientTop) * (canvas.height / canvas.clientHeight),
  };
}

function handleMouseMove(e) {
  const p = getCanvasPoint(e);
  input.mouseX = p.x;
  input.mouseY = p.y;
  if (input.mouseDown && state.gameState === GAME_STATE.PLAYING) {
    player.targetX = p.x;
    player.targetY = p.y;
  }
}

function handleMouseDown(e) {
  if (e.button !== 0) return;
  const p = getCanvasPoint(e);
  input.mouseX = p.x;
  input.mouseY = p.y;
  if (isPointInRect(p.x, p.y, CONFIG.AUDIO.MUTE_BTN)) {
    toggleMute();
    return;
  }
  input.mouseDown = true;
  if (state.gameState === GAME_STATE.PLAYING || state.gameState === GAME_STATE.PAUSED || state.gameState === GAME_STATE.WIN || state.gameState === GAME_STATE.LOSE) {
    // Clicking the HUD Restart button works in any active/end state
    const restartBtn = getRestartButtonRect();
    if (
      p.x >= restartBtn.x &&
      p.x <= restartBtn.x + restartBtn.w &&
      p.y >= restartBtn.y &&
      p.y <= restartBtn.y + restartBtn.h
    ) {
      restartLevel(state.level);
      return;
    }
  }
  if (state.gameState === GAME_STATE.WIN && !isEndCardVisible()) {
    revealEndCard();
    return;
  }
  const endButton = getEndButtons().find((btn) => isPointInRect(p.x, p.y, btn));
  if (endButton) {
    endButton.action();
    return;
  }
  if (state.gameState === GAME_STATE.PLAYING) {
    // Clicking the Submit Path button
    const submitBtn = getSubmitButtonRect();
    if (
      p.x >= submitBtn.x &&
      p.x <= submitBtn.x + submitBtn.w &&
      p.y >= submitBtn.y &&
      p.y <= submitBtn.y + submitBtn.h
    ) {
      submitPath();
      return;
    }
    // Clicking the Clear path button
    const clearBtn = getClearButtonRect();
    if (
      p.x >= clearBtn.x &&
      p.x <= clearBtn.x + clearBtn.w &&
      p.y >= clearBtn.y &&
      p.y <= clearBtn.y + clearBtn.h
    ) {
      clearPlayerPath();
      return;
    }
    // Clicking an inventory slot selects it
    for (let i = 0; i < getMaxInventory(); i++) {
      const r = getInventorySlotRect(i);
      if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) {
        selectInventorySlot(i);
        return;
      }
    }
    // Clicking a nearby evidence item collects it
    const clickedEv = getEvidenceAtPoint(p.x, p.y);
    if (
      clickedEv &&
      Math.hypot(clickedEv.x - player.x, clickedEv.y - player.y) <=
        CONFIG.PLAYER.COLLECT_RADIUS
    ) {
      collectEvidence(clickedEv);
      return;
    }
    // Clicking a network node appends it to the intrusion path
    const clickedNode = getNodeAtPoint(p.x, p.y);
    if (clickedNode) {
      tryAddNodeToPath(clickedNode.id);
      return;
    }
    player.targetX = p.x;
    player.targetY = p.y;
  }
}

function handleContextMenu(e) {
  e.preventDefault();
  if (state.gameState === GAME_STATE.PLAYING) {
    removeLastPathNode();
  }
}

function handleMouseUp() {
  input.mouseDown = false;
}

/* Key-up and mouse-up never arrive once the window loses focus */
function releaseInput() {
  input.keys.clear();
  input.mouseDown = false;
  player.targetX = null;
  player.targetY = null;
}

function bindInput() {
  window.addEventListener("blur", releaseInput);
  document.addEventListener("visibilitychange", releaseInput);
  // Kept attached: some gestures (e.g. Escape) don't count, and contexts can be re-suspended
  window.addEventListener("keydown", unlockAudio);
  window.addEventListener("pointerdown", unlockAudio);
  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("keyup", handleKeyUp);
  canvas.addEventListener("mousemove", handleMouseMove);
  canvas.addEventListener("mousedown", handleMouseDown);
  canvas.addEventListener("contextmenu", handleContextMenu);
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
function updateLinks(dt) {
  for (const link of links) {
    for (const pkt of link.packets) {
      pkt.t += pkt.speed * dt;
      if (pkt.t > 1) {
        pkt.t -= 1;
      }
    }
  }
}

function updatePlayer(dt) {
  const isStunned = state.playTime < player.stunnedUntil;
  let ax = 0;
  let ay = 0;

  if (!isStunned) {
    let keyX = 0;
    let keyY = 0;
    if (input.keys.has("KeyW") || input.keys.has("ArrowUp")) keyY -= 1;
    if (input.keys.has("KeyS") || input.keys.has("ArrowDown")) keyY += 1;
    if (input.keys.has("KeyA") || input.keys.has("ArrowLeft")) keyX -= 1;
    if (input.keys.has("KeyD") || input.keys.has("ArrowRight")) keyX += 1;

    if (keyX !== 0 || keyY !== 0) {
      // Keyboard overrides click target immediately
      player.targetX = null;
      player.targetY = null;
      const len = Math.hypot(keyX, keyY);
      ax = (keyX / len) * CONFIG.PLAYER.ACCEL;
      ay = (keyY / len) * CONFIG.PLAYER.ACCEL;
    } else if (player.targetX !== null && player.targetY !== null) {
      const dx = player.targetX - player.x;
      const dy = player.targetY - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= CONFIG.PLAYER.MOUSE_STOP_DIST) {
        if (!input.mouseDown) {
          player.targetX = null;
          player.targetY = null;
        }
      } else {
        ax = (dx / dist) * CONFIG.PLAYER.ACCEL;
        ay = (dy / dist) * CONFIG.PLAYER.ACCEL;
      }
    }
  }

  // Apply acceleration
  player.vx += ax * dt;
  player.vy += ay * dt;

  // Apply smooth exponential friction
  const damping = Math.exp(-CONFIG.PLAYER.FRICTION * dt);
  if (ax === 0 && ay === 0) {
    player.vx *= damping;
    player.vy *= damping;
  } else {
    player.vx *= Math.exp(-CONFIG.PLAYER.FRICTION * 0.45 * dt);
    player.vy *= Math.exp(-CONFIG.PLAYER.FRICTION * 0.45 * dt);
  }

  // Clamp max speed
  const speed = Math.hypot(player.vx, player.vy);
  if (speed > CONFIG.PLAYER.MAX_SPEED) {
    const scale = CONFIG.PLAYER.MAX_SPEED / speed;
    player.vx *= scale;
    player.vy *= scale;
  } else if (speed < 4 && ax === 0 && ay === 0) {
    player.vx = 0;
    player.vy = 0;
  }

  player.x += player.vx * dt;
  player.y += player.vy * dt;

  // Clamp to map bounds
  const minX = CONFIG.MAP_BOUNDS.LEFT + player.radius;
  const maxX = CONFIG.MAP_BOUNDS.RIGHT - player.radius;
  const minY = CONFIG.MAP_BOUNDS.TOP + player.radius;
  const maxY = CONFIG.MAP_BOUNDS.BOTTOM - player.radius;

  if (player.x < minX) {
    player.x = minX;
    player.vx = 0;
  } else if (player.x > maxX) {
    player.x = maxX;
    player.vx = 0;
  }

  if (player.y < minY) {
    player.y = minY;
    player.vy = 0;
  } else if (player.y > maxY) {
    player.y = maxY;
    player.vy = 0;
  }

  // Orient drone smoothly toward velocity
  if (Math.hypot(player.vx, player.vy) > 12) {
    player.angle = Math.atan2(player.vy, player.vx);
  }

  // Record trailing glow positions
  player.trail.unshift({ x: player.x, y: player.y });
  if (player.trail.length > CONFIG.PLAYER.TRAIL_LENGTH) {
    player.trail.pop();
  }
}

function updateBlockers(dt) {
  const minX = CONFIG.MAP_BOUNDS.LEFT;
  const maxX = CONFIG.MAP_BOUNDS.RIGHT;
  const minY = CONFIG.MAP_BOUNDS.TOP;
  const maxY = CONFIG.MAP_BOUNDS.BOTTOM;

  for (const b of blockers) {
    if (b.path && b.path.length >= 2) {
      // Patrol along waypoints
      const target = b.path[b.pathIndex];
      const dx = target.x - b.x;
      const dy = target.y - b.y;
      const dist = Math.hypot(dx, dy);

      if (dist <= b.speed * dt + 2) {
        b.x = target.x;
        b.y = target.y;
        b.pathIndex = (b.pathIndex + 1) % b.path.length;
      } else {
        b.vx = (dx / dist) * b.speed;
        b.vy = (dy / dist) * b.speed;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
      }
    } else {
      // Bounce around map bounds
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (b.x - b.radius < minX) {
        b.x = minX + b.radius;
        b.vx = Math.abs(b.vx);
      } else if (b.x + b.radius > maxX) {
        b.x = maxX - b.radius;
        b.vx = -Math.abs(b.vx);
      }

      if (b.y - b.radius < minY) {
        b.y = minY + b.radius;
        b.vy = Math.abs(b.vy);
      } else if (b.y + b.radius > maxY) {
        b.y = maxY - b.radius;
        b.vy = -Math.abs(b.vy);
      }
    }

    // Record fading afterimage trail
    b.trail.unshift({ x: b.x, y: b.y });
    if (b.trail.length > 14) {
      b.trail.pop();
    }
  }
}

function dropLastInventoryItem() {
  if (state.inventory.length === 0) return null;

  // Prefer dropping the most recently collected unanalyzed item
  let dropIdx = -1;
  for (let i = state.inventory.length - 1; i >= 0; i--) {
    if (!state.inventory[i].analyzed) {
      dropIdx = i;
      break;
    }
  }
  if (dropIdx === -1) {
    return null; // Don't punish already-analyzed clues
  }

  const [item] = state.inventory.splice(dropIdx, 1);
  if (state.analysis && state.analysis.itemId === item.id) {
    state.analysis = null;
  }

  // Clamp selection index safely
  if (state.selectedSlot >= state.inventory.length) {
    state.selectedSlot = Math.max(0, state.inventory.length - 1);
  }

  // Restore item to the map near its original position (or safe bounds)
  item.collected = false;
  item.x = Math.min(Math.max(item.x, CONFIG.MAP_BOUNDS.LEFT + 22), CONFIG.MAP_BOUNDS.RIGHT - 22);
  item.y = Math.min(Math.max(item.y, CONFIG.MAP_BOUNDS.TOP + 22), CONFIG.MAP_BOUNDS.BOTTOM - 22);
  return item;
}

function checkBlockerCollisions() {
  if (!blockers.length) return;
  if (state.playTime < player.invulnUntil) return;

  for (const b of blockers) {
    const dx = player.x - b.x;
    const dy = player.y - b.y;
    const dist = Math.hypot(dx, dy);
    if (dist < player.radius + b.radius) {
      if (state.playTime < player.shieldUntil) {
        // Shield deflects blocker hit
        const nx = dist > 0.001 ? dx / dist : 1;
        const ny = dist > 0.001 ? dy / dist : 0;
        player.vx = nx * CONFIG.COLLISION.SHIELD_KNOCKBACK;
        player.vy = ny * CONFIG.COLLISION.SHIELD_KNOCKBACK;
        player.invulnUntil = state.playTime + CONFIG.COLLISION.SHIELD_INVULN_DURATION;
        showToast("FIREWALL SHIELD BLOCKED HIT!", CONFIG.COLORS.cyan, 1.0);
        break;
      }
      // Stun player & grant brief invulnerability
      playSound("stun");
      const { stunDuration } = getLevelConfig(state.level);
      player.stunnedUntil = state.playTime + stunDuration;
      player.invulnUntil =
        state.playTime +
        stunDuration +
        CONFIG.COLLISION.INVULN_DURATION;
      state.glitchUntil = state.elapsed + CONFIG.COLLISION.GLITCH_DURATION;
      startShake(CONFIG.FX.SHAKE_HIT);

      // Cancel mouse target & apply slight knockback
      player.targetX = null;
      player.targetY = null;
      const nx = dist > 0.001 ? dx / dist : 1;
      const ny = dist > 0.001 ? dy / dist : 0;
      player.vx = nx * CONFIG.COLLISION.HIT_KNOCKBACK;
      player.vy = ny * CONFIG.COLLISION.HIT_KNOCKBACK;

      // Score penalty & combo reset
      const penalty = CONFIG.COLLISION.HIT_SCORE_PENALTY;
      state.combo = 0;
      state.scoreBreakdown.wrongPenalty += penalty;
      addScore(-penalty, player.x, player.y - 18, `-${penalty}`);

      // Interrupt any ongoing forensic analysis
      let interrupted = false;
      if (state.analysis) {
        state.analysis = null;
        interrupted = true;
      }

      // Drop most recently collected unanalyzed item back onto map
      const dropped = dropLastInventoryItem();
      if (dropped) {
        const meta = CONFIG.EVIDENCE_STYLE.TYPES[dropped.type];
        showToast(
          `WIPER HIT! STUNNED ${stunDuration}s — DROPPED ${meta ? meta.label : "ITEM"}`,
          CONFIG.COLORS.red,
          2.0
        );
      } else if (interrupted) {
        showToast("WIPER HIT! ANALYSIS INTERRUPTED", CONFIG.COLORS.red, 1.9);
      } else {
        showToast(`WIPER HIT! STUNNED ${stunDuration}s`, CONFIG.COLORS.red, 1.8);
      }
      break;
    }
  }
}

function updateCorruption(dt) {
  const corruptRangePad = CONFIG.CORRUPTION.RANGE_PAD + CONFIG.EVIDENCE_STYLE.RADIUS;
  const { corruptionDelay } = getLevelConfig(state.level);
  for (const item of evidence) {
    if (item.collected || item.corrupted) {
      item.beingCorrupted = false;
      continue;
    }

    let nearBlocker = false;
    for (const b of blockers) {
      const dist = Math.hypot(item.x - b.x, item.y - b.y);
      if (dist <= b.radius + corruptRangePad) {
        nearBlocker = true;
        break;
      }
    }

    item.beingCorrupted = nearBlocker;
    if (nearBlocker) {
      item.corruptProgress = Math.min(
        item.corruptProgress + dt / corruptionDelay,
        1
      );
      if (item.corruptProgress >= 1) {
        item.corrupted = true;
        item.beingCorrupted = false;
        showToast("WARNING: EVIDENCE CORRUPTED!", CONFIG.COLORS.red, 1.8);
      }
    } else {
      item.corruptProgress = Math.max(
        item.corruptProgress - dt * CONFIG.CORRUPTION.DECAY_PER_SEC,
        0
      );
    }
  }
}

function updateShields() {
  for (const s of shields) {
    if (s.collected) continue;
    const dist = Math.hypot(player.x - s.x, player.y - s.y);
    if (dist <= player.radius + s.radius + 4) {
      s.collected = true;
      player.shieldUntil = state.playTime + CONFIG.SHIELD.DURATION;
      showToast(
        `FIREWALL SHIELD ACTIVE (${CONFIG.SHIELD.DURATION}s)`,
        CONFIG.COLORS.cyan,
        1.6
      );
      spawnScorePopup("SHIELD!", s.x, s.y - 16, CONFIG.COLORS.cyan);
    }
  }
}

function updatePickupAnims(dt) {
  for (let i = state.pickupAnims.length - 1; i >= 0; i--) {
    const anim = state.pickupAnims[i];
    anim.t += dt / anim.duration;
    if (anim.t >= 1) {
      state.pickupAnims.splice(i, 1);
    }
  }
}

function update(dt) {
  state.elapsed += dt;
  state.stateElapsed += dt;

  if (state.gameState !== GAME_STATE.PAUSED) {
    updateStreams(dt);
    updateLinks(dt);
    updatePickupAnims(dt);
    updatePopups(dt);
  }

  if (isEndCardVisible()) state.cardTime += dt;

  switch (state.gameState) {
    case GAME_STATE.MENU:
      break;
    case GAME_STATE.PLAYING: {
      const levelCfg = getLevelConfig(state.level);
      if (levelCfg.timeLimit) {
        state.timer = Math.max(0, state.timer - dt);
        if (state.timer <= 0) {
          loseLevel("TIME EXPIRED");
          break;
        }
      } else {
        state.timer += dt;
      }
      state.playTime += dt;
      updatePlayer(dt);
      updateBlockers(dt);
      updateCorruption(dt);
      updateShields();
      checkBlockerCollisions();
      updateAnalysis(dt);
      {
        const nearest = findNearestEvidence();
        state.nearbyEvidenceId = nearest ? nearest.id : null;
      }
      break;
    }
    case GAME_STATE.PAUSED:
      break;
    case GAME_STATE.WIN:
      state.winAnimProgress = Math.min(state.winAnimProgress + dt * CONFIG.FX.WIN_BEAM_SPEED, 1);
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

/* ==========================================================================
   NETWORK LINKS & DATA PACKETS
   ========================================================================== */
function renderLinks(alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;

  for (const link of links) {
    const aNode = getNodeById(link.from);
    const bNode = getNodeById(link.to);
    if (!aNode || !bNode) continue;

    const a = getNodeCenter(aNode);
    const b = getNodeCenter(bNode);

    // Subtle outer glow stroke
    ctx.save();
    ctx.strokeStyle = CONFIG.LINK_STYLE.GLOW;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.restore();

    // Crisp dashed core line
    ctx.save();
    ctx.strokeStyle = CONFIG.LINK_STYLE.COLOR;
    ctx.lineWidth = 1.75;
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -state.elapsed * 18;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.restore();

    // Animated data packets traveling from -> to
    for (const pkt of link.packets) {
      const px = a.x + (b.x - a.x) * pkt.t;
      const py = a.y + (b.y - a.y) * pkt.t;

      ctx.save();
      ctx.shadowColor = CONFIG.COLORS.neonGreen;
      ctx.shadowBlur = 10;
      ctx.fillStyle = CONFIG.LINK_STYLE.PACKET_COLOR;
      ctx.beginPath();
      ctx.arc(px, py, CONFIG.LINK_STYLE.PACKET_RADIUS, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.restore();
}

/* ==========================================================================
   REVEALED CLUE ARROWS
   ========================================================================== */
function renderClueArrows(alpha = 1) {
  if (!clues.length) return;
  ctx.save();
  ctx.globalAlpha = alpha;

  for (const clue of clues) {
    if (!clue.isReal || !clue.fromNodeId || !clue.toNodeId) continue;
    const fromNode = getNodeById(clue.fromNodeId);
    const toNode = getNodeById(clue.toNodeId);
    if (!fromNode || !toNode) continue;

    const a = getNodeCenter(fromNode);
    const b = getNodeCenter(toNode);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) continue;

    const ux = dx / len;
    const uy = dy / len;

    // Trim arrow slightly so it begins/ends cleanly near the node borders
    const startX = a.x + ux * 52;
    const startY = a.y + uy * 42;
    const endX = b.x - ux * 56;
    const endY = b.y - uy * 46;

    // Faint dotted shaft
    ctx.save();
    ctx.strokeStyle = "rgba(255, 176, 32, 0.58)";
    ctx.lineWidth = 2.25;
    ctx.setLineDash([4, 6]);
    ctx.lineDashOffset = -state.elapsed * 22;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.stroke();
    ctx.restore();

    // Arrowhead at destination end
    const angle = Math.atan2(dy, dx);
    const headLen = 10;
    ctx.save();
    ctx.fillStyle = "rgba(255, 176, 32, 0.8)";
    ctx.beginPath();
    ctx.moveTo(endX, endY);
    ctx.lineTo(
      endX - headLen * Math.cos(angle - Math.PI / 6),
      endY - headLen * Math.sin(angle - Math.PI / 6)
    );
    ctx.lineTo(
      endX - headLen * Math.cos(angle + Math.PI / 6),
      endY - headLen * Math.sin(angle + Math.PI / 6)
    );
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

/* ==========================================================================
   PLAYER-BUILT PATH ARROWS & TOOLBAR
   ========================================================================== */
function renderPlayerPathArrows(alpha = 1) {
  if (state.playerPath.length < 2) return;
  ctx.save();
  ctx.globalAlpha = alpha;

  for (let i = 0; i < state.playerPath.length - 1; i++) {
    const fromNode = getNodeById(state.playerPath[i]);
    const toNode = getNodeById(state.playerPath[i + 1]);
    if (!fromNode || !toNode) continue;

    const a = getNodeCenter(fromNode);
    const b = getNodeCenter(toNode);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) continue;

    const ux = dx / len;
    const uy = dy / len;
    const startX = a.x + ux * 54;
    const startY = a.y + uy * 44;
    const endX = b.x - ux * 58;
    const endY = b.y - uy * 48;

    ctx.save();
    ctx.shadowColor = CONFIG.COLORS.neonGreen;
    ctx.shadowBlur = 10;
    ctx.strokeStyle = CONFIG.COLORS.neonGreen;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    // Arrowhead
    const angle = Math.atan2(dy, dx);
    const headLen = 11;
    ctx.fillStyle = CONFIG.COLORS.neonGreen;
    ctx.beginPath();
    ctx.moveTo(endX, endY);
    ctx.lineTo(
      endX - headLen * Math.cos(angle - Math.PI / 6),
      endY - headLen * Math.sin(angle - Math.PI / 6)
    );
    ctx.lineTo(
      endX - headLen * Math.cos(angle + Math.PI / 6),
      endY - headLen * Math.sin(angle + Math.PI / 6)
    );
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

function renderPathToolbar() {
  if (state.gameState !== GAME_STATE.PLAYING && state.gameState !== GAME_STATE.PAUSED) {
    return;
  }

  const levelCfg = getLevelConfig(state.level);
  const targetLen = levelCfg.intrusionPath.length;
  const curLen = state.playerPath.length;

  ctx.save();
  // Compact path badge at top-left of map
  const label = `PATH: ${curLen}/${targetLen}`;
  const pathText = curLen
    ? state.playerPath
        .map((id, idx) => `${idx + 1}.${id.toUpperCase()}`)
        .join(" > ")
    : "Click connected nodes to trace intrusion path";

  const pb = CONFIG.HUD.PATH_BAR;
  traceRoundedRect(pb.x, pb.y, pb.w, pb.h, 6);
  ctx.fillStyle = "rgba(6, 12, 21, 0.88)";
  ctx.fill();
  ctx.strokeStyle = CONFIG.COLORS.border;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  ctx.fillStyle = CONFIG.COLORS.cyan;
  ctx.font = `bold 11px ${CONFIG.HUD.FONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(label, pb.x + 10, pb.y + pb.h / 2);

  ctx.fillStyle = curLen ? CONFIG.COLORS.neonGreen : CONFIG.COLORS.muted;
  ctx.font = `11px ${CONFIG.HUD.FONT}`;
  ctx.fillText(pathText, pb.x + 90, pb.y + pb.h / 2, pb.w - 100);

  // Clickable Clear button
  const btn = getClearButtonRect();
  const isHovered =
    input.mouseX >= btn.x &&
    input.mouseX <= btn.x + btn.w &&
    input.mouseY >= btn.y &&
    input.mouseY <= btn.y + btn.h;

  traceRoundedRect(btn.x, btn.y, btn.w, btn.h, 6);
  ctx.fillStyle =
    curLen > 0
      ? isHovered
        ? "rgba(255, 59, 92, 0.28)"
        : "rgba(255, 59, 92, 0.14)"
      : "rgba(12, 20, 32, 0.55)";
  ctx.fill();
  ctx.strokeStyle =
    curLen > 0 ? CONFIG.COLORS.red : "rgba(110, 134, 160, 0.35)";
  ctx.lineWidth = 1.25;
  ctx.stroke();

  ctx.fillStyle = curLen > 0 ? CONFIG.COLORS.red : CONFIG.COLORS.muted;
  ctx.font = "bold 11px ui-monospace, Consolas, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("CLEAR", btn.x + btn.w / 2, btn.y + btn.h / 2 + 0.5);

  // Clickable Submit Path button (aligned above Analysis Console)
  const submitBtn = getSubmitButtonRect();
  const isSubmitHover =
    input.mouseX >= submitBtn.x &&
    input.mouseX <= submitBtn.x + submitBtn.w &&
    input.mouseY >= submitBtn.y &&
    input.mouseY <= submitBtn.y + submitBtn.h;
  const canSubmit = curLen > 0 && state.gameState === GAME_STATE.PLAYING;

  traceRoundedRect(submitBtn.x, submitBtn.y, submitBtn.w, submitBtn.h, 6);
  ctx.fillStyle = canSubmit
    ? isSubmitHover
      ? "rgba(57, 255, 136, 0.28)"
      : "rgba(57, 255, 136, 0.14)"
    : "rgba(12, 20, 32, 0.55)";
  ctx.fill();
  ctx.strokeStyle = canSubmit ? CONFIG.COLORS.neonGreen : "rgba(110, 134, 160, 0.35)";
  ctx.lineWidth = 1.25;
  ctx.stroke();

  ctx.fillStyle = canSubmit ? CONFIG.COLORS.neonGreen : CONFIG.COLORS.muted;
  ctx.font = "bold 11px ui-monospace, Consolas, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(
    `SUBMIT PATH  (${state.attemptsLeft}/${getMaxAttempts()} LEFT)`,
    submitBtn.x + submitBtn.w / 2,
    submitBtn.y + submitBtn.h / 2 + 0.5
  );

  ctx.restore();
}

function renderWinPathAnim() {
  if (state.gameState !== GAME_STATE.WIN) return;
  const path = getLevelConfig(state.level).intrusionPath;
  const points = path.map((id) => getNodeCenter(getNodeById(id)));
  const reached = state.winAnimProgress * (path.length - 1);
  const breathe = 0.85 + 0.15 * Math.sin(state.elapsed * 4);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  let head = points[0];
  for (let i = 1; i < points.length; i++) {
    const t = clamp01(reached - (i - 1));
    if (t <= 0) break;
    const a = points[i - 1];
    const b = points[i];
    head = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    ctx.lineTo(head.x, head.y);
  }

  // Layered translucent strokes give a glow without costly shadowBlur
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = CONFIG.COLORS.neonGreen;
  for (const [width, alpha] of [[20, 0.12], [11, 0.25], [4, 1]]) {
    ctx.lineWidth = width;
    ctx.globalAlpha = alpha * breathe;
    ctx.stroke();
  }

  if (state.winAnimProgress < 1) {
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(head.x, head.y, 6.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/* ==========================================================================
   NETWORK NODES
   ========================================================================== */
function traceRoundedRect(x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawNodeIcon(id, cx, cy, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  switch (id) {
    case "email": {
      // Envelope outline + flap
      ctx.strokeRect(cx - 18, cy - 11, 36, 22);
      ctx.beginPath();
      ctx.moveTo(cx - 18, cy - 11);
      ctx.lineTo(cx, cy + 2);
      ctx.lineTo(cx + 18, cy - 11);
      ctx.stroke();
      break;
    }
    case "workstation": {
      // Monitor screen + stand + base
      ctx.strokeRect(cx - 17, cy - 13, 34, 21);
      ctx.beginPath();
      ctx.moveTo(cx, cy + 8);
      ctx.lineTo(cx, cy + 14);
      ctx.moveTo(cx - 10, cy + 14);
      ctx.lineTo(cx + 10, cy + 14);
      // Terminal prompt line inside screen
      ctx.moveTo(cx - 10, cy - 5);
      ctx.lineTo(cx - 5, cy - 2);
      ctx.lineTo(cx - 10, cy + 1);
      ctx.moveTo(cx - 2, cy + 1);
      ctx.lineTo(cx + 7, cy + 1);
      ctx.stroke();
      break;
    }
    case "firewall": {
      // Shield + brick-line bar
      ctx.beginPath();
      ctx.moveTo(cx, cy - 15);
      ctx.lineTo(cx + 15, cy - 9);
      ctx.lineTo(cx + 13, cy + 4);
      ctx.quadraticCurveTo(cx + 9, cy + 12, cx, cy + 16);
      ctx.quadraticCurveTo(cx - 9, cy + 12, cx - 13, cy + 4);
      ctx.lineTo(cx - 15, cy - 9);
      ctx.closePath();
      ctx.stroke();
      // Inner flame/lock bar
      ctx.beginPath();
      ctx.moveTo(cx - 8, cy - 2);
      ctx.lineTo(cx + 8, cy - 2);
      ctx.moveTo(cx - 6, cy + 4);
      ctx.lineTo(cx + 6, cy + 4);
      ctx.moveTo(cx, cy - 8);
      ctx.lineTo(cx, cy + 9);
      ctx.stroke();
      break;
    }
    case "fileserver": {
      // Stacked server rack units + status LEDs
      for (let i = -1; i <= 1; i++) {
        const ry = cy + i * 10 - 4;
        ctx.strokeRect(cx - 17, ry, 34, 8);
        ctx.beginPath();
        ctx.arc(cx + 11, ry + 4, 1.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(cx - 12, ry + 4);
        ctx.lineTo(cx + 2, ry + 4);
        ctx.stroke();
      }
      break;
    }
    case "database": {
      // Stacked cylinder ellipses + side rails
      ctx.beginPath();
      ctx.ellipse(cx, cy - 10, 15, 5, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(cx - 15, cy - 10);
      ctx.lineTo(cx - 15, cy + 10);
      ctx.moveTo(cx + 15, cy - 10);
      ctx.lineTo(cx + 15, cy + 10);
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(cx, cy, 15, 5, 0, 0, Math.PI);
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(cx, cy + 10, 15, 5, 0, 0, Math.PI);
      ctx.stroke();
      break;
    }
    case "admin": {
      // Monitor + user/shield badge inside + crown/key indicator
      ctx.strokeRect(cx - 18, cy - 12, 36, 22);
      ctx.beginPath();
      ctx.moveTo(cx - 21, cy + 13);
      ctx.lineTo(cx + 21, cy + 13);
      ctx.stroke();
      // Key icon inside screen
      ctx.beginPath();
      ctx.arc(cx - 6, cy - 1, 4.5, 0, Math.PI * 2);
      ctx.moveTo(cx - 1.5, cy - 1);
      ctx.lineTo(cx + 10, cy - 1);
      ctx.moveTo(cx + 5, cy - 1);
      ctx.lineTo(cx + 5, cy + 4);
      ctx.moveTo(cx + 9, cy - 1);
      ctx.lineTo(cx + 9, cy + 3);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

function renderNodes(alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const r = CONFIG.NODE_DEFAULTS.RADIUS;

  for (const node of nodes) {
    const strokeColor = node.compromised ? CONFIG.COLORS.red : CONFIG.COLORS.cyan;
    const iconColor = node.compromised ? CONFIG.COLORS.red : CONFIG.COLORS.neonGreen;
    const glowColor = node.compromised
      ? "rgba(255, 59, 92, 0.38)"
      : "rgba(0, 229, 255, 0.28)";

    // Outer glow + dark translucent body
    ctx.save();
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 16;
    traceRoundedRect(node.x, node.y, node.w, node.h, r);
    ctx.fillStyle = "rgba(9, 17, 29, 0.9)";
    ctx.fill();
    ctx.restore();

    // Crisp neon border
    traceRoundedRect(node.x, node.y, node.w, node.h, r);
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1.75;
    ctx.stroke();

    // Highlight pulsing ring when real evidence points to this node
    if (node.highlighted) {
      const pulse = (Math.sin(state.elapsed * 4.5) + 1) * 0.5;
      ctx.save();
      ctx.strokeStyle = CONFIG.COLORS.amber;
      ctx.globalAlpha = alpha * (0.45 + pulse * 0.45);
      ctx.lineWidth = 2.25;
      traceRoundedRect(node.x - 5, node.y - 5, node.w + 10, node.h + 10, r + 4);
      ctx.stroke();
      ctx.restore();
    }

    // Subtle inner top highlight bar
    traceRoundedRect(node.x + 6, node.y + 6, node.w - 12, 3, 1.5);
    ctx.fillStyle = node.compromised
      ? "rgba(255, 59, 92, 0.35)"
      : "rgba(0, 229, 255, 0.22)";
    ctx.fill();

    // Icon centered in upper portion of node
    const cx = node.x + node.w / 2;
    const iconY = node.y + 39;
    drawNodeIcon(node.id, cx, iconY, iconColor);

    // Label below icon
    ctx.fillStyle = CONFIG.COLORS.text;
    ctx.font = "bold 12px ui-monospace, Consolas, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(node.label, cx, node.y + node.h - 17);

    // Numbered badge if selected in playerPath
    const pathIdx = state.playerPath.indexOf(node.id);
    if (pathIdx !== -1) {
      const isWrong = pathIdx === state.wrongStepIndex;
      const badgeColor = isWrong ? CONFIG.COLORS.red : CONFIG.COLORS.neonGreen;
      const bx = node.x + node.w - 4;
      const by = node.y + 4;
      ctx.save();
      ctx.shadowColor = badgeColor;
      ctx.shadowBlur = 10;
      ctx.fillStyle = badgeColor;
      ctx.beginPath();
      ctx.arc(bx, by, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#041018";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "#041018";
      ctx.font = "bold 12px ui-monospace, Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`${pathIdx + 1}`, bx, by + 0.5);
      ctx.restore();
    }
  }

  ctx.restore();
}

/* ==========================================================================
   EVIDENCE ITEMS
   ========================================================================== */
function drawEvidenceIcon(type, x, y, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  switch (type) {
    case "log": {
      // Document sheet with horizontal log lines
      ctx.strokeRect(x - 6, y - 7, 12, 14);
      ctx.beginPath();
      ctx.moveTo(x - 3.5, y - 3.5);
      ctx.lineTo(x + 3.5, y - 3.5);
      ctx.moveTo(x - 3.5, y);
      ctx.lineTo(x + 3.5, y);
      ctx.moveTo(x - 3.5, y + 3.5);
      ctx.lineTo(x + 1.5, y + 3.5);
      ctx.stroke();
      break;
    }
    case "file": {
      // Dog-eared suspicious file with alert dot
      ctx.beginPath();
      ctx.moveTo(x - 6, y - 7);
      ctx.lineTo(x + 2, y - 7);
      ctx.lineTo(x + 6, y - 3);
      ctx.lineTo(x + 6, y + 7);
      ctx.lineTo(x - 6, y + 7);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + 2, y - 7);
      ctx.lineTo(x + 2, y - 3);
      ctx.lineTo(x + 6, y - 3);
      ctx.stroke();
      // Exclamation mark inside
      ctx.beginPath();
      ctx.moveTo(x, y - 2);
      ctx.lineTo(x, y + 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y + 4.8, 0.9, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "packet": {
      // Diamond network packet with inner node dot
      ctx.beginPath();
      ctx.moveTo(x, y - 7);
      ctx.lineTo(x + 7, y);
      ctx.lineTo(x, y + 7);
      ctx.lineTo(x - 7, y);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "login": {
      // User badge / key-silhouette login record
      ctx.beginPath();
      ctx.arc(x, y - 3.5, 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y + 5.5, 5.5, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

function renderEvidence(alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const r = CONFIG.EVIDENCE_STYLE.RADIUS;

  for (let i = 0; i < evidence.length; i++) {
    const item = evidence[i];
    if (item.collected) continue;

    const meta = item.corrupted
      ? { label: "CORRUPT", color: CONFIG.COLORS.red }
      : CONFIG.EVIDENCE_STYLE.TYPES[item.type] || {
          label: "DATA",
          color: CONFIG.COLORS.cyan,
        };

    const phase = state.elapsed * 3.8 + i * 0.9;
    const pulse = (Math.sin(phase) + 1) * 0.5;
    const outerR = r + 3 + pulse * 5;

    // Corruption progress warning arc
    if (!item.corrupted && item.corruptProgress > 0) {
      ctx.save();
      ctx.strokeStyle = CONFIG.COLORS.red;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(
        item.x,
        item.y,
        r + 7,
        -Math.PI / 2,
        -Math.PI / 2 + item.corruptProgress * Math.PI * 2
      );
      ctx.stroke();
      ctx.restore();
    }

    // Pulsing outer ring
    ctx.save();
    ctx.strokeStyle = meta.color;
    ctx.globalAlpha = alpha * (0.18 + (1 - pulse) * 0.35);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(item.x, item.y, outerR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Main glowing badge circle
    ctx.save();
    ctx.shadowColor = meta.color;
    ctx.shadowBlur = 10 + pulse * 6;
    ctx.fillStyle = "rgba(8, 15, 26, 0.94)";
    ctx.strokeStyle = meta.color;
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.arc(item.x, item.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Distinct icon inside
    drawEvidenceIcon(item.type, item.x, item.y, meta.color);

    // Compact type tag below badge
    ctx.fillStyle = meta.color;
    ctx.font = "bold 9px ui-monospace, Consolas, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(meta.label, item.x, item.y + r + 4);
  }

  ctx.restore();
}

/* ==========================================================================
   FIREWALL SHIELD PICKUPS
   ========================================================================== */
function renderShields(alpha = 1) {
  if (!shields.length) return;
  ctx.save();
  ctx.globalAlpha = alpha;

  for (const s of shields) {
    if (s.collected) continue;
    const pulse = (Math.sin(state.elapsed * 4.2) + 1) * 0.5;
    const r = s.radius;

    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.shadowColor = CONFIG.COLORS.cyan;
    ctx.shadowBlur = 12 + pulse * 6;

    // Outer pulsing ring
    ctx.strokeStyle = `rgba(0, 229, 255, ${(0.25 + pulse * 0.35).toFixed(3)})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, r + 4 + pulse * 4, 0, Math.PI * 2);
    ctx.stroke();

    // Shield polygon
    ctx.fillStyle = "rgba(6, 18, 30, 0.94)";
    ctx.strokeStyle = CONFIG.COLORS.cyan;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -r + 1);
    ctx.lineTo(r - 1, -r * 0.45);
    ctx.lineTo(r - 2, r * 0.25);
    ctx.quadraticCurveTo(r * 0.5, r * 0.85, 0, r);
    ctx.quadraticCurveTo(-r * 0.5, r * 0.85, -r + 2, r * 0.25);
    ctx.lineTo(-r + 1, -r * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = CONFIG.COLORS.cyan;
    ctx.font = "bold 8px ui-monospace, Consolas, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText("SHIELD", 0, r + 5);
    ctx.restore();
  }

  ctx.restore();
}

/* ==========================================================================
   MOVING BLOCKERS (WIPER BOTS / TRAFFIC FLOODS)
   ========================================================================== */
function renderBlockers(alpha = 1) {
  if (!blockers.length) return;
  ctx.save();
  ctx.globalAlpha = alpha;

  for (const b of blockers) {
    // Subtle patrol route line for waypoint bots
    if (b.path && b.path.length >= 2) {
      ctx.save();
      ctx.strokeStyle = "rgba(255, 59, 92, 0.18)";
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(b.path[0].x, b.path[0].y);
      for (let i = 1; i < b.path.length; i++) {
        ctx.lineTo(b.path[i].x, b.path[i].y);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    // Fading red glitch trail
    const len = b.trail.length;
    for (let i = len - 1; i >= 1; i--) {
      const pt = b.trail[i];
      const t = 1 - i / len;
      ctx.save();
      ctx.fillStyle = `rgba(255, 59, 92, ${(t * 0.25).toFixed(3)})`;
      const size = b.radius * (0.35 + t * 0.65);
      ctx.fillRect(pt.x - size * 0.7, pt.y - size * 0.7, size * 1.4, size * 1.4);
      ctx.restore();
    }

    // Menacing jittery red glitch shape
    const jitterX = Math.sin(state.elapsed * 32 + b.glitchSeed) * 2.2;
    const jitterY = Math.cos(state.elapsed * 27 + b.glitchSeed) * 1.6;
    const r = b.radius;

    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.shadowColor = CONFIG.COLORS.red;
    ctx.shadowBlur = 16;

    // Rotating jagged outer diamond/hexagon
    ctx.save();
    ctx.rotate(state.elapsed * 2.8 + b.glitchSeed);
    ctx.fillStyle = "rgba(38, 6, 14, 0.92)";
    ctx.strokeStyle = CONFIG.COLORS.red;
    ctx.lineWidth = 2;
    ctx.beginPath();
    const spikes = b.kind === "flood" ? 8 : 6;
    for (let s = 0; s < spikes * 2; s++) {
      const ang = (s / (spikes * 2)) * Math.PI * 2;
      const rad = s % 2 === 0 ? r + 2 : r * 0.62;
      const px = Math.cos(ang) * rad;
      const py = Math.sin(ang) * rad;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Horizontal glitch slice bars
    ctx.fillStyle = "rgba(255, 59, 92, 0.75)";
    ctx.fillRect(-r + jitterX, -4, r * 1.2, 2.5);
    ctx.fillStyle = "rgba(255, 176, 32, 0.85)";
    ctx.fillRect(-r * 0.4 - jitterX, 2 + jitterY * 0.4, r * 1.35, 2);

    // Hot warning core
    ctx.fillStyle = "#ffccd5";
    ctx.beginPath();
    ctx.arc(0, 0, 3.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  ctx.restore();
}

/* ==========================================================================
   PLAYER DRONE
   ========================================================================== */
function renderPlayer(alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;

  const isStunned = state.playTime < player.stunnedUntil;
  const isInvuln = state.playTime < player.invulnUntil;
  const flashOff = isInvuln && Math.floor(state.elapsed * 16) % 2 === 0;
  const primaryColor = isStunned
    ? CONFIG.COLORS.red
    : flashOff
    ? "#ffffff"
    : CONFIG.COLORS.cyan;
  const coreColor = isStunned ? CONFIG.COLORS.amber : CONFIG.COLORS.neonGreen;

  // Active firewall shield aura
  if (state.playTime < player.shieldUntil) {
    const shieldPulse = (Math.sin(state.elapsed * 6) + 1) * 0.5;
    ctx.save();
    ctx.shadowColor = CONFIG.COLORS.cyan;
    ctx.shadowBlur = 16;
    ctx.strokeStyle = CONFIG.COLORS.cyan;
    ctx.globalAlpha = alpha * (0.65 + shieldPulse * 0.3);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(player.x, player.y, player.radius + 11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Click target marker
  if (
    state.gameState === GAME_STATE.PLAYING &&
    player.targetX !== null &&
    player.targetY !== null
  ) {
    const pulse = 1 + Math.sin(state.elapsed * 8) * 0.15;
    ctx.save();
    ctx.strokeStyle = "rgba(0, 229, 255, 0.55)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(player.targetX, player.targetY, 10 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(player.targetX - 5, player.targetY);
    ctx.lineTo(player.targetX + 5, player.targetY);
    ctx.moveTo(player.targetX, player.targetY - 5);
    ctx.lineTo(player.targetX, player.targetY + 5);
    ctx.stroke();
    ctx.restore();
  }

  // Trailing glow
  const len = player.trail.length;
  for (let i = len - 1; i >= 1; i--) {
    const pt = player.trail[i];
    const t = 1 - i / len;
    ctx.save();
    ctx.fillStyle = isStunned
      ? `rgba(255, 59, 92, ${(t * 0.28).toFixed(3)})`
      : `rgba(0, 229, 255, ${(t * 0.3).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, player.radius * (0.28 + t * 0.55), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Subtle dashed outer scan ring
  ctx.save();
  ctx.translate(player.x, player.y);
  ctx.rotate(state.elapsed * 1.4);
  ctx.strokeStyle = isStunned
    ? "rgba(255, 59, 92, 0.65)"
    : "rgba(57, 255, 136, 0.48)";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.arc(0, 0, player.radius + 5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Drone / cursor body
  ctx.save();
  ctx.translate(player.x, player.y);
  ctx.rotate(player.angle);
  ctx.shadowColor = primaryColor;
  ctx.shadowBlur = isInvuln ? 22 : 16;

  // Invulnerability flashing outer shield ring
  if (isInvuln) {
    ctx.save();
    ctx.strokeStyle = flashOff
      ? "rgba(255, 255, 255, 0.9)"
      : "rgba(255, 59, 92, 0.8)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, player.radius + 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Directional diamond/chevron hull
  ctx.fillStyle = "rgba(9, 17, 29, 0.94)";
  ctx.strokeStyle = primaryColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(player.radius + 2, 0);
  ctx.lineTo(-player.radius * 0.65, -player.radius * 0.85);
  ctx.lineTo(-player.radius * 0.35, 0);
  ctx.lineTo(-player.radius * 0.65, player.radius * 0.85);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner glowing sensor core
  ctx.fillStyle = coreColor;
  ctx.beginPath();
  ctx.arc(1, 0, 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

/* ==========================================================================
   PICKUP PROMPT, ANIMATIONS & INVENTORY BAR
   ========================================================================== */
function renderCollectPrompt() {
  if (state.gameState !== GAME_STATE.PLAYING || !state.nearbyEvidenceId) {
    return;
  }
  const item = evidence.find((e) => e.id === state.nearbyEvidenceId && !e.collected);
  if (!item) return;

  const isFull = isInventoryFull();
  const text = isFull ? "Inventory full" : "Press E to collect";
  const borderColor = isFull ? CONFIG.COLORS.amber : CONFIG.COLORS.neonGreen;

  ctx.save();
  ctx.font = "bold 11px ui-monospace, Consolas, monospace";
  const padX = 8;
  const boxW = ctx.measureText(text).width + padX * 2;
  const boxH = 22;
  const px = Math.min(Math.max(item.x - boxW / 2, 10), CONFIG.WIDTH - boxW - 10);
  const py = Math.max(item.y - CONFIG.EVIDENCE_STYLE.RADIUS - 32, 10);

  ctx.fillStyle = "rgba(6, 11, 18, 0.92)";
  traceRoundedRect(px, py, boxW, boxH, 5);
  ctx.fill();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  ctx.fillStyle = borderColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, px + boxW / 2, py + boxH / 2 + 0.5);
  ctx.restore();
}

function renderPickupAnims() {
  for (const anim of state.pickupAnims) {
    const p = Math.min(Math.max(anim.t, 0), 1);
    const ease = 1 - Math.pow(1 - p, 3);

    // Expanding ring burst at pickup origin
    ctx.save();
    ctx.strokeStyle = anim.color;
    ctx.globalAlpha = 1 - p;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(anim.startX, anim.startY, 12 + ease * 28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Flying orb icon heading to its inventory slot
    const arcLift = Math.sin(p * Math.PI) * 38;
    const x = anim.startX + (anim.endX - anim.startX) * ease;
    const y = anim.startY + (anim.endY - anim.startY) * ease - arcLift;

    ctx.save();
    ctx.shadowColor = anim.color;
    ctx.shadowBlur = 12;
    ctx.fillStyle = "rgba(8, 15, 26, 0.95)";
    ctx.strokeStyle = anim.color;
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.arc(x, y, 11 * (1 - p * 0.25), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawEvidenceIcon(anim.type, x, y, anim.color);
    ctx.restore();
  }
}

/* ==========================================================================
   ANALYSIS CONSOLE PANEL
   ========================================================================== */
function drawTypingCursor(end) {
  if (Math.floor(state.elapsed * CONFIG.FX.CURSOR_HZ * 2) % 2 !== 0) return;
  ctx.fillStyle = CONFIG.COLORS.neonGreen;
  ctx.fillRect(end.x + 2, end.y, 7, 12);
}

/* Returns the y below the text; `end` (optional) receives where a cursor belongs */
function drawWrappedText(text, x, y, maxWidth, lineHeight, end = {}) {
  const paragraphs = text.split("\n");
  let curY = y;

  for (const para of paragraphs) {
    const words = para.split(" ");
    let line = "";
    for (let i = 0; i < words.length; i++) {
      const test = line ? `${line} ${words[i]}` : words[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, curY);
        line = words[i];
        curY += lineHeight;
      } else {
        line = test;
      }
    }
    if (line) {
      ctx.fillText(line, x, curY);
      end.x = x + ctx.measureText(line).width;
      end.y = curY;
      curY += lineHeight;
    } else {
      end.x = x;
      end.y = curY;
      curY += lineHeight * 0.5;
    }
  }
  return curY;
}

/* Ring that expands off each node as the win beam arrives */
function renderWinNodePulses() {
  if (state.gameState !== GAME_STATE.WIN) return;
  const path = getLevelConfig(state.level).intrusionPath;
  // Runs past the last node so its ring can finish too
  const reached = (state.stateElapsed * CONFIG.FX.WIN_BEAM_SPEED) * (path.length - 1);

  ctx.save();
  ctx.strokeStyle = CONFIG.COLORS.neonGreen;
  ctx.lineWidth = 3;
  path.forEach((id, i) => {
    const t = reached - i;
    if (t < 0 || t >= 1) return;
    const node = getNodeById(id);
    const grow = 4 + 16 * easeOutCubic(t);
    ctx.globalAlpha = 1 - t;
    traceRoundedRect(node.x - grow, node.y - grow, node.w + grow * 2, node.h + grow * 2, 14);
    ctx.stroke();
  });
  ctx.restore();
}

function renderConsolePanel(alpha = 1) {
  const { X, Y, W, H } = CONFIG.CONSOLE;
  const pad = 14;

  ctx.save();
  ctx.globalAlpha = alpha;

  // Panel backdrop
  traceRoundedRect(X, Y, W, H, 8);
  ctx.fillStyle = "rgba(6, 12, 21, 0.92)";
  ctx.fill();
  ctx.strokeStyle = CONFIG.COLORS.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Terminal header strip
  ctx.fillStyle = "rgba(0, 229, 255, 0.1)";
  ctx.fillRect(X + 1, Y + 1, W - 2, 32);
  ctx.strokeStyle = CONFIG.COLORS.border;
  ctx.beginPath();
  ctx.moveTo(X, Y + 33.5);
  ctx.lineTo(X + W, Y + 33.5);
  ctx.stroke();

  ctx.fillStyle = CONFIG.COLORS.cyan;
  ctx.font = "bold 12px ui-monospace, Consolas, monospace";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(">_ ANALYSIS CONSOLE", X + pad, Y + 17);

  // Small status LED on right of header
  const isRunning = Boolean(state.analysis);
  ctx.fillStyle = isRunning ? CONFIG.COLORS.amber : CONFIG.COLORS.neonGreen;
  ctx.beginPath();
  ctx.arc(X + W - 16, Y + 17, 4, 0, Math.PI * 2);
  ctx.fill();

  const item = getSelectedInventoryItem();
  const contentX = X + pad;
  const contentW = W - pad * 2;
  let curY = Y + 52;

  if (!item) {
    ctx.fillStyle = CONFIG.COLORS.muted;
    ctx.font = "12px ui-monospace, Consolas, monospace";
    ctx.textBaseline = "top";
    curY = drawWrappedText(
      "NO EVIDENCE SELECTED\n\nCollect items from the network map, then press 1-4 or click a slot.",
      contentX,
      curY,
      contentW,
      18
    );
    ctx.restore();
    return;
  }

  const meta = CONFIG.EVIDENCE_STYLE.TYPES[item.type] || {
    label: "DATA",
    color: CONFIG.COLORS.cyan,
  };
  const srcNode = getNodeById(item.nodeId);
  const srcLabel = srcNode ? srcNode.label : item.nodeId;

  // Selected item card
  traceRoundedRect(contentX, curY, contentW, 56, 6);
  ctx.fillStyle = "rgba(12, 22, 36, 0.9)";
  ctx.fill();
  ctx.strokeStyle = meta.color;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  drawEvidenceIcon(item.type, contentX + 20, curY + 28, meta.color);

  ctx.fillStyle = meta.color;
  ctx.font = "bold 12px ui-monospace, Consolas, monospace";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(`SLOT ${state.selectedSlot + 1}: ${meta.label}`, contentX + 38, curY + 11);

  ctx.fillStyle = CONFIG.COLORS.muted;
  ctx.font = "11px ui-monospace, Consolas, monospace";
  ctx.fillText(`SRC: ${srcLabel}`, contentX + 38, curY + 30);

  curY += 74;

  // Analysis progress / status section
  const isAnalyzingThis = state.analysis && state.analysis.itemId === item.id;

  if (isAnalyzingThis) {
    const pct = Math.round(state.analysis.progress * 100);
    ctx.fillStyle = CONFIG.COLORS.amber;
    ctx.font = "bold 11px ui-monospace, Consolas, monospace";
    ctx.fillText(`SCANNING ARTIFACT... ${pct}%`, contentX, curY);
    curY += 18;

    // Progress bar track
    traceRoundedRect(contentX, curY, contentW, 12, 4);
    ctx.fillStyle = "rgba(255, 176, 32, 0.14)";
    ctx.fill();
    ctx.strokeStyle = CONFIG.COLORS.amber;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Progress bar fill
    const fillW = Math.max(0, (contentW - 4) * state.analysis.progress);
    if (fillW > 0) {
      traceRoundedRect(contentX + 2, curY + 2, fillW, 8, 2);
      ctx.fillStyle = CONFIG.COLORS.amber;
      ctx.fill();
    }
    curY += 28;

    // Typing-effect text
    const typed = state.analysis.text.slice(0, state.analysis.typedChars);
    ctx.fillStyle = CONFIG.COLORS.text;
    ctx.font = "12px ui-monospace, Consolas, monospace";
    const end = { x: contentX, y: curY };
    drawWrappedText(typed, contentX, curY, contentW, 18, end);
    drawTypingCursor(end);
  } else if (item.analyzed) {
    const clue = getClueForEvidence(item.id);
    const badgeColor = item.isReal ? CONFIG.COLORS.red : CONFIG.COLORS.muted;
    ctx.fillStyle = badgeColor;
    ctx.font = "bold 11px ui-monospace, Consolas, monospace";
    ctx.fillText(
      item.isReal ? "STATUS: ANALYZED [REAL]" : "STATUS: ANALYZED [DECOY]",
      contentX,
      curY
    );
    curY += 18;

    // Divider
    ctx.strokeStyle = CONFIG.COLORS.border;
    ctx.beginPath();
    ctx.moveTo(contentX, curY);
    ctx.lineTo(contentX + contentW, curY);
    ctx.stroke();
    curY += 12;

    if (clue) {
      const sevColor =
        clue.severity === "CRITICAL"
          ? CONFIG.COLORS.red
          : clue.severity === "HIGH"
          ? CONFIG.COLORS.amber
          : clue.severity === "MEDIUM"
          ? CONFIG.COLORS.cyan
          : CONFIG.COLORS.muted;

      const rows = [
        ["TIME:", clue.timestamp, CONFIG.COLORS.text],
        ["SRC:", clue.source, CONFIG.COLORS.text],
        ["DEST:", clue.destination, clue.isReal ? CONFIG.COLORS.amber : CONFIG.COLORS.muted],
        ["SEV:", clue.severity, sevColor],
      ];

      ctx.font = "11px ui-monospace, Consolas, monospace";
      for (const [k, v, valColor] of rows) {
        ctx.fillStyle = CONFIG.COLORS.muted;
        ctx.fillText(k, contentX, curY);
        ctx.fillStyle = valColor;
        ctx.fillText(v, contentX + 46, curY);
        curY += 18;
      }

      curY += 8;
      ctx.strokeStyle = CONFIG.COLORS.border;
      ctx.beginPath();
      ctx.moveTo(contentX, curY);
      ctx.lineTo(contentX + contentW, curY);
      ctx.stroke();
      curY += 12;

      ctx.fillStyle = clue.isReal ? CONFIG.COLORS.text : CONFIG.COLORS.muted;
      ctx.font = "12px ui-monospace, Consolas, monospace";
      const end = { x: contentX, y: curY };
      drawWrappedText(clue.message, contentX, curY, contentW, 18, end);
      drawTypingCursor(end);
    } else {
      ctx.fillStyle = item.isReal ? CONFIG.COLORS.text : CONFIG.COLORS.muted;
      ctx.font = "12px ui-monospace, Consolas, monospace";
      drawWrappedText(buildAnalysisText(item), contentX, curY, contentW, 18);
    }
  } else {
    ctx.fillStyle = CONFIG.COLORS.cyan;
    ctx.font = "bold 11px ui-monospace, Consolas, monospace";
    ctx.fillText("STATUS: UNANALYZED", contentX, curY);
    curY += 22;

    ctx.fillStyle = CONFIG.COLORS.muted;
    ctx.font = "12px ui-monospace, Consolas, monospace";
    curY = drawWrappedText(
      "Ready for forensic inspection.\n\nPress SPACE to run signature scan and reveal clue details.",
      contentX,
      curY,
      contentW,
      18
    );

    // Subtle action badge
    const btnY = Y + H - 52;
    traceRoundedRect(contentX, btnY, contentW, 34, 6);
    ctx.fillStyle = "rgba(0, 229, 255, 0.12)";
    ctx.fill();
    ctx.strokeStyle = CONFIG.COLORS.cyan;
    ctx.lineWidth = 1.25;
    ctx.stroke();

    ctx.fillStyle = CONFIG.COLORS.cyan;
    ctx.font = "bold 12px ui-monospace, Consolas, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("SPACE: ANALYZE", contentX + contentW / 2, btnY + 17);
  }

  // Footer summary inside console
  const realCluesCount = clues.filter((c) => c.isReal).length;
  ctx.fillStyle = CONFIG.COLORS.muted;
  ctx.font = "10px ui-monospace, Consolas, monospace";
  ctx.textAlign = "left";
  ctx.textBaseline = "bottom";
  ctx.fillText(
    `CLUES: ${clues.length}  (REAL: ${realCluesCount})`,
    contentX,
    Y + H - 10
  );

  ctx.restore();
}

function renderInventoryBar() {
  const barH = CONFIG.INVENTORY.BAR_HEIGHT;
  const barY = CONFIG.HEIGHT - barH;

  ctx.save();
  // Translucent bottom bar backdrop
  ctx.fillStyle = "rgba(6, 11, 18, 0.9)";
  ctx.fillRect(0, barY, CONFIG.WIDTH, barH);
  ctx.strokeStyle = CONFIG.COLORS.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, barY + 0.5);
  ctx.lineTo(CONFIG.WIDTH, barY + 0.5);
  ctx.stroke();

  // Left label
  ctx.fillStyle = CONFIG.COLORS.cyan;
  ctx.font = "bold 11px ui-monospace, Consolas, monospace";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(
    `INVENTORY  ${state.inventory.length}/${getMaxInventory()}`,
    22,
    barY + barH / 2
  );

  // Slots
  for (let i = 0; i < getMaxInventory(); i++) {
    const rect = getInventorySlotRect(i);
    const item = state.inventory[i];
    const isSelected = i === state.selectedSlot;

    traceRoundedRect(rect.x, rect.y, rect.w, rect.h, 6);
    if (item) {
      const meta = CONFIG.EVIDENCE_STYLE.TYPES[item.type] || {
        label: "DATA",
        color: CONFIG.COLORS.cyan,
      };
      ctx.fillStyle = isSelected
        ? "rgba(18, 36, 58, 0.98)"
        : "rgba(11, 22, 36, 0.95)";
      ctx.fill();
      ctx.strokeStyle = isSelected ? CONFIG.COLORS.text : meta.color;
      ctx.lineWidth = isSelected ? 2.2 : 1.5;
      ctx.stroke();

      drawEvidenceIcon(item.type, rect.x + 20, rect.y + rect.h / 2, meta.color);

      ctx.fillStyle = meta.color;
      ctx.font = "bold 10px ui-monospace, Consolas, monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(meta.label, rect.x + 33, rect.y + rect.h / 2 + 0.5);

      // Analyzed status dot (top-right corner)
      if (item.analyzed) {
        ctx.fillStyle = item.isReal ? CONFIG.COLORS.red : CONFIG.COLORS.muted;
        ctx.beginPath();
        ctx.arc(rect.x + rect.w - 7, rect.y + 7, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = isSelected
        ? "rgba(18, 30, 46, 0.78)"
        : "rgba(12, 20, 32, 0.55)";
      ctx.fill();
      ctx.strokeStyle = isSelected
        ? CONFIG.COLORS.cyan
        : "rgba(110, 134, 160, 0.35)";
      ctx.lineWidth = isSelected ? 1.6 : 1;
      ctx.stroke();

      ctx.fillStyle = isSelected ? CONFIG.COLORS.cyan : "rgba(110, 134, 160, 0.45)";
      ctx.font = "10px ui-monospace, Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`${i + 1}`, rect.x + rect.w / 2, rect.y + rect.h / 2 + 0.5);
    }
  }

  // Right-side controls hint
  ctx.fillStyle = CONFIG.COLORS.muted;
  ctx.font = "11px ui-monospace, Consolas, monospace";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText("1-4: Select | SPACE: Analyze | P: Pause | K: Mute", CONFIG.WIDTH - 22, barY + barH / 2);

  ctx.restore();
}

/* ==========================================================================
   STEP-BY-STEP TRAINING HINTS (Level 1)
   ========================================================================== */
function getActiveTrainingHint() {
  const levelCfg = getLevelConfig(state.level);
  if (!levelCfg.showHints || !Array.isArray(levelCfg.hints) || levelCfg.hints.length === 0) {
    return null;
  }

  const collected = evidence.filter((e) => e.collected).length;
  const analyzed = evidence.filter((e) => e.analyzed).length;

  if (collected === 0) {
    return { step: 1, total: 3, text: levelCfg.hints[0] }; // "Collect evidence"
  }
  if (analyzed === 0) {
    return { step: 2, total: 3, text: levelCfg.hints[1] }; // "Analyze it in the console"
  }
  return { step: 3, total: 3, text: levelCfg.hints[2] }; // "Build the path"
}

function renderTrainingHint() {
  if (state.gameState !== GAME_STATE.PLAYING) return;
  const hint = getActiveTrainingHint();
  if (!hint) return;

  const text = `HINT ${hint.step}/${hint.total}: ${hint.text}`;
  const x = 340;
  const y = 540;

  ctx.save();
  ctx.font = `bold 12px ${CONFIG.HUD.FONT}`;
  const padX = 14;
  const w = ctx.measureText(text).width + padX * 2;
  const h = 26;

  traceRoundedRect(x - w / 2, y - h / 2, w, h, 13);
  ctx.fillStyle = "rgba(6, 12, 21, 0.9)";
  ctx.fill();
  ctx.strokeStyle = CONFIG.COLORS.cyan;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  ctx.fillStyle = CONFIG.COLORS.cyan;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}

function renderToast() {
  if (!state.toastText || state.elapsed >= state.toastUntil) {
    return;
  }
  ctx.save();
  ctx.font = "bold 12px ui-monospace, Consolas, monospace";
  const padX = 12;
  const boxW = ctx.measureText(state.toastText).width + padX * 2;
  const boxH = 26;
  const x = (CONFIG.WIDTH - boxW) / 2;
  const enter = easeOutCubic((state.elapsed - state.toastStartedAt) / CONFIG.FX.TOAST_EASE);
  const exit = clamp01((state.toastUntil - state.elapsed) / CONFIG.FX.TOAST_EASE);
  const y = CONFIG.HEIGHT - CONFIG.INVENTORY.BAR_HEIGHT - 36 + (1 - enter) * 12;
  ctx.globalAlpha = Math.min(enter, exit);

  ctx.fillStyle = "rgba(6, 11, 18, 0.9)";
  traceRoundedRect(x, y, boxW, boxH, 6);
  ctx.fill();
  ctx.strokeStyle = state.toastColor;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  ctx.fillStyle = state.toastColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(state.toastText, x + boxW / 2, y + boxH / 2 + 0.5);
  ctx.restore();
}

function renderPopups() {
  if (!state.popups.length) return;
  ctx.save();
  ctx.font = "bold 14px ui-monospace, Consolas, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (const p of state.popups) {
    const t = Math.min(Math.max(p.life / p.duration, 0), 1);
    const alpha = 1 - Math.pow(t, 1.7);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "rgba(3, 6, 10, 0.72)";
    ctx.fillText(p.text, p.x + 1, p.y + 1);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, p.x, p.y);
    ctx.restore();
  }
  ctx.restore();
}

/* ==========================================================================
   TOP HUD BAR
   ========================================================================== */
function formatTimer(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

function renderHud() {
  if (state.gameState === GAME_STATE.MENU) return;

  const h = CONFIG.HUD.HEIGHT;
  const font = CONFIG.HUD.FONT;
  const padX = CONFIG.HUD.PAD_X;
  const levelCfg = getLevelConfig(state.level);

  const collectedCount = evidence.filter((e) => e.collected).length;
  const totalEvidence = evidence.length;
  const analyzedCount = evidence.filter((e) => e.analyzed).length;

  const isCountdown = Boolean(levelCfg.timeLimit);
  const timerUrgent = isCountdown && state.timer <= 20;

  ctx.save();
  // Translucent dark HUD strip
  ctx.fillStyle = "rgba(5, 10, 18, 0.94)";
  ctx.fillRect(0, 0, CONFIG.WIDTH, h);
  ctx.strokeStyle = CONFIG.COLORS.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, h + 0.5);
  ctx.lineTo(CONFIG.WIDTH, h + 0.5);
  ctx.stroke();

  // Left: level name + objective
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = CONFIG.COLORS.cyan;
  ctx.font = `bold 13px ${font}`;
  ctx.fillText(`LVL ${levelCfg.id}: ${levelCfg.name.toUpperCase()}`, padX, 20);

  ctx.fillStyle = CONFIG.COLORS.muted;
  ctx.font = `10px ${font}`;
  ctx.fillText(`OBJ: ${levelCfg.objective || "Trace Email Gateway -> Admin PC"}`, padX, 42);

  // Metric pills
  const metrics = [
    {
      label: "SCORE",
      value: state.combo > 1 ? `${state.score} (x${state.combo})` : `${state.score}`,
      color: CONFIG.COLORS.neonGreen,
      x: 296,
      w: 112,
    },
    {
      label: isCountdown ? "TIME LEFT" : "TIME",
      value: formatTimer(state.timer),
      color: timerUrgent ? CONFIG.COLORS.red : CONFIG.COLORS.text,
      x: 416,
      w: 88,
    },
    {
      label: "COLLECTED",
      value: `${collectedCount}/${totalEvidence}`,
      color: CONFIG.COLORS.cyan,
      x: 512,
      w: 92,
    },
    {
      label: "ANALYZED",
      value: `${analyzedCount}/${totalEvidence}`,
      color: CONFIG.COLORS.amber,
      x: 612,
      w: 92,
    },
    {
      label: "ATTEMPTS",
      value: `${state.attemptsLeft}/${getMaxAttempts()}`,
      color: state.attemptsLeft <= 1 ? CONFIG.COLORS.red : CONFIG.COLORS.text,
      x: 712,
      w: 92,
    },
  ];

  for (const m of metrics) {
    traceRoundedRect(m.x, 11, m.w, 40, 6);
    ctx.fillStyle = "rgba(11, 20, 34, 0.85)";
    ctx.fill();
    ctx.strokeStyle = "rgba(24, 48, 71, 0.9)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = CONFIG.COLORS.muted;
    ctx.font = `9px ${font}`;
    ctx.fillText(m.label, m.x + m.w / 2, 23);

    ctx.fillStyle = m.color;
    ctx.font = `bold 13px ${font}`;
    ctx.fillText(m.value, m.x + m.w / 2, 39);
  }

  // Clickable Restart button
  const rBtn = getRestartButtonRect();
  const isRestartHover =
    input.mouseX >= rBtn.x &&
    input.mouseX <= rBtn.x + rBtn.w &&
    input.mouseY >= rBtn.y &&
    input.mouseY <= rBtn.y + rBtn.h;

  traceRoundedRect(rBtn.x, rBtn.y, rBtn.w, rBtn.h, 6);
  ctx.fillStyle = isRestartHover
    ? "rgba(0, 229, 255, 0.24)"
    : "rgba(0, 229, 255, 0.12)";
  ctx.fill();
  ctx.strokeStyle = CONFIG.COLORS.cyan;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.fillStyle = CONFIG.COLORS.cyan;
  ctx.font = `bold 11px ${font}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("RESTART", rBtn.x + rBtn.w / 2, rBtn.y + rBtn.h / 2 + 0.5);

  ctx.restore();
}

function renderEndScreen() {
  const stats = getEndStats();
  const card = getEndCardRect();
  const font = CONFIG.HUD.FONT;
  const themeColor = stats.won ? CONFIG.COLORS.neonGreen : CONFIG.COLORS.red;
  const left = card.x + 34;
  const right = card.x + card.w - 34;
  const cx = card.x + card.w / 2;

  ctx.save();
  ctx.textBaseline = "middle";
  // Visual slide only: click rects stay at their final position
  ctx.translate(0, (1 - getEndCardEase()) * 40);

  traceRoundedRect(card.x, card.y, card.w, card.h, 10);
  ctx.fillStyle = "rgba(6, 12, 21, 0.96)";
  ctx.fill();
  ctx.strokeStyle = themeColor;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = themeColor;
  ctx.font = `bold 24px ${font}`;
  ctx.fillText(stats.won ? "CASE SOLVED" : "CASE FAILED", cx, card.y + 34);
  ctx.fillStyle = CONFIG.COLORS.muted;
  ctx.font = `12px ${font}`;
  ctx.fillText(stats.won ? "INTRUSION PATH CONFIRMED" : state.loseReason, cx, card.y + 60);

  // Headline stats
  const statRows = [
    ["TIME", formatTimer(stats.time)],
    ["SCORE", `${stats.score}`],
    ["ACCURACY", `${stats.accuracy}%`],
    ["EVIDENCE ANALYZED", `${stats.analyzed}/${stats.totalEvidence}`],
  ];
  statRows.forEach(([label, value], i) => {
    const y = card.y + 96 + i * 24;
    ctx.textAlign = "left";
    ctx.fillStyle = CONFIG.COLORS.muted;
    ctx.font = `12px ${font}`;
    ctx.fillText(label, left, y);
    ctx.textAlign = "right";
    ctx.fillStyle = CONFIG.COLORS.text;
    ctx.font = `bold 14px ${font}`;
    ctx.fillText(value, right - 130, y);
  });

  // Rank badge
  const badge = { x: right - 96, y: card.y + 84, w: 96, h: 96 };
  traceRoundedRect(badge.x, badge.y, badge.w, badge.h, 8);
  ctx.fillStyle = "rgba(11, 20, 34, 0.85)";
  ctx.fill();
  ctx.strokeStyle = stats.rank.color;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = CONFIG.COLORS.muted;
  ctx.font = `10px ${font}`;
  ctx.fillText("RANK", badge.x + badge.w / 2, badge.y + 16);
  ctx.fillStyle = stats.rank.color;
  ctx.font = `bold 52px ${font}`;
  ctx.fillText(stats.rank.rank, badge.x + badge.w / 2, badge.y + 58);

  ctx.strokeStyle = CONFIG.COLORS.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(left, card.y + 194.5);
  ctx.lineTo(right, card.y + 194.5);
  ctx.stroke();

  // Score breakdown
  ctx.font = `12px ${font}`;
  getEndBreakdownRows().forEach(([label, value, color], i) => {
    const y = card.y + 214 + i * CONFIG.END_SCREEN.ROW_H;
    ctx.textAlign = "left";
    ctx.fillStyle = CONFIG.COLORS.muted;
    ctx.fillText(label, left, y);
    ctx.textAlign = "right";
    ctx.fillStyle = color;
    ctx.fillText(value, right, y);
  });

  for (const btn of getEndButtons()) {
    const hovered = isPointInRect(input.mouseX, input.mouseY, btn);
    traceRoundedRect(btn.x, btn.y, btn.w, btn.h, 7);
    ctx.fillStyle = "rgba(11, 20, 34, 0.95)";
    ctx.fill();
    ctx.globalAlpha = hovered ? 0.3 : 0.12;
    ctx.fillStyle = btn.color;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = btn.color;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = btn.color;
    ctx.font = `bold 12px ${font}`;
    ctx.fillText(`${btn.label} [${btn.key}]`, btn.x + btn.w / 2, btn.y + btn.h / 2 + 0.5);
  }
  ctx.restore();
}

function renderStateScreen() {
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const cx = CONFIG.WIDTH / 2;
  const cy = CONFIG.HEIGHT / 2;

  if (state.gameState === GAME_STATE.PLAYING) {
    return;
  }

  const isEndState =
    state.gameState === GAME_STATE.WIN || state.gameState === GAME_STATE.LOSE;
  if (isEndState && !isEndCardVisible()) return;

  const dim = isEndState ? 0.68 * getEndCardEase() : 0.68;
  ctx.fillStyle = `rgba(3, 6, 10, ${dim.toFixed(3)})`;
  ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

  if (isEndState) {
    renderEndScreen();
    return;
  }

  ctx.fillStyle = CONFIG.COLORS.accent;
  ctx.font = "bold 28px ui-monospace, Consolas, monospace";
  ctx.fillText("G0466: DIGITAL FORENSICS", cx, cy - 28);

  const stateColorMap = {
    [GAME_STATE.MENU]: CONFIG.COLORS.accent,
    [GAME_STATE.PAUSED]: CONFIG.COLORS.warning,
  };

  ctx.fillStyle = stateColorMap[state.gameState] || CONFIG.COLORS.text;
  ctx.font = "bold 18px ui-monospace, Consolas, monospace";
  ctx.fillText(state.gameState === GAME_STATE.PAUSED ? "PAUSED" : "TRACE THE INTRUSION", cx, cy + 10);

  ctx.fillStyle = CONFIG.COLORS.muted;
  ctx.font = "13px ui-monospace, Consolas, monospace";
  if (state.gameState === GAME_STATE.MENU) {
    ctx.fillText("Press ENTER to start  |  K: Mute", cx, cy + 42);
  } else if (state.gameState === GAME_STATE.PAUSED) {
    ctx.fillText("Press P / ESC to resume  |  K: Mute", cx, cy + 42);
  }
}

/* Speaker icon, drawn in every state (the HUD is hidden on the menu) */
function renderMuteButton() {
  const { x, y, w, h } = CONFIG.AUDIO.MUTE_BTN;
  const hovered = isPointInRect(input.mouseX, input.mouseY, CONFIG.AUDIO.MUTE_BTN);
  const color = audio.muted ? CONFIG.COLORS.red : CONFIG.COLORS.cyan;

  ctx.save();
  traceRoundedRect(x, y, w, h, 6);
  ctx.fillStyle = hovered ? "rgba(24, 48, 71, 0.95)" : "rgba(11, 20, 34, 0.9)";
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  const cy = y + h / 2;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x + 6, cy - 3);
  ctx.lineTo(x + 10, cy - 3);
  ctx.lineTo(x + 15, cy - 8);
  ctx.lineTo(x + 15, cy + 8);
  ctx.lineTo(x + 10, cy + 3);
  ctx.lineTo(x + 6, cy + 3);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  if (audio.muted) {
    ctx.moveTo(x + 18, cy - 4);
    ctx.lineTo(x + 25, cy + 4);
    ctx.moveTo(x + 25, cy - 4);
    ctx.lineTo(x + 18, cy + 4);
  } else {
    ctx.arc(x + 16, cy, 4, -Math.PI / 3, Math.PI / 3);
    ctx.moveTo(x + 16 + 8 * Math.cos(-Math.PI / 3), cy + 8 * Math.sin(-Math.PI / 3));
    ctx.arc(x + 16, cy, 8, -Math.PI / 3, Math.PI / 3);
  }
  ctx.stroke();
  ctx.restore();
}

function renderCorruptionHudIndicator() {
  if (state.gameState !== GAME_STATE.PLAYING) return;
  const corruptingAny = evidence.some((e) => !e.collected && !e.corrupted && e.beingCorrupted);
  const corruptedCount = evidence.filter((e) => e.corrupted).length;
  const shieldLeft = Math.max(0, player.shieldUntil - state.playTime);
  if (!corruptingAny && corruptedCount === 0 && shieldLeft <= 0) return;

  const wy = CONFIG.HUD.HEIGHT + 50;
  let wx = 24;
  ctx.save();
  ctx.font = `bold 10px ${CONFIG.HUD.FONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";

  if (corruptingAny || corruptedCount > 0) {
    const warnText = corruptingAny
      ? `! CORRUPTING EVIDENCE${corruptedCount > 0 ? ` (${corruptedCount} LOST)` : ""}`
      : `! CORRUPTED: ${corruptedCount}`;
    const ww = ctx.measureText(warnText).width + 16;
    traceRoundedRect(wx, wy, ww, 20, 4);
    ctx.fillStyle = "rgba(42, 8, 16, 0.92)";
    ctx.fill();
    ctx.strokeStyle = CONFIG.COLORS.red;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = CONFIG.COLORS.red;
    ctx.fillText(warnText, wx + 8, wy + 10.5);
    wx += ww + 8;
  }

  if (shieldLeft > 0) {
    const st = `SHIELD ${shieldLeft.toFixed(1)}s`;
    const sw = ctx.measureText(st).width + 16;
    traceRoundedRect(wx, wy, sw, 20, 4);
    ctx.fillStyle = "rgba(6, 26, 40, 0.92)";
    ctx.fill();
    ctx.strokeStyle = CONFIG.COLORS.cyan;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = CONFIG.COLORS.cyan;
    ctx.fillText(st, wx + 8, wy + 10.5);
  }
  ctx.restore();
}

function renderScreenGlitch() {
  if (state.elapsed >= state.glitchUntil) return;
  const remaining = (state.glitchUntil - state.elapsed) / CONFIG.COLLISION.GLITCH_DURATION;

  ctx.save();
  // Displace horizontal strips of the finished frame
  glitchCtx.drawImage(canvas, 0, 0);
  for (let i = 0; i < CONFIG.FX.GLITCH_SLICES; i++) {
    const sh = 6 + Math.random() * 22;
    const sy = Math.random() * (CONFIG.HEIGHT - sh);
    const dx = (Math.random() - 0.5) * 2 * CONFIG.FX.GLITCH_OFFSET * remaining;
    ctx.drawImage(glitchCanvas, 0, sy, CONFIG.WIDTH, sh, dx, sy, CONFIG.WIDTH, sh);
  }
  // Subtle red flash tint
  ctx.fillStyle = `rgba(255, 59, 92, ${(remaining * 0.22).toFixed(3)})`;
  ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

  // Horizontal glitch slice bars
  const slices = 7;
  for (let i = 0; i < slices; i++) {
    const sy = Math.random() * CONFIG.HEIGHT;
    const sh = 2 + Math.random() * 10;
    const alpha = (0.12 + Math.random() * 0.28) * remaining;
    ctx.fillStyle =
      i % 2 === 0
        ? `rgba(255, 59, 92, ${alpha.toFixed(3)})`
        : `rgba(0, 229, 255, ${alpha.toFixed(3)})`;
    ctx.fillRect(0, sy, CONFIG.WIDTH, sh);
  }
  ctx.restore();
}

/* Shakes the map layers only, so the HUD and buttons stay put */
function applyShake() {
  const remaining = (state.shakeUntil - state.elapsed) / state.shakeDuration;
  if (!(remaining > 0)) return;
  const amp = state.shakeMagnitude * remaining * remaining;
  ctx.translate((Math.random() - 0.5) * 2 * amp, (Math.random() - 0.5) * 2 * amp);
}

function renderSidePanels(alpha) {
  const hidden = 1 - easeOutCubic(state.playTime / CONFIG.FX.INTRO_DURATION);
  ctx.save();
  ctx.translate(hidden * (CONFIG.WIDTH - CONFIG.CONSOLE.X), 0);
  renderConsolePanel(alpha);
  ctx.restore();
  ctx.save();
  ctx.translate(0, hidden * CONFIG.INVENTORY.BAR_HEIGHT);
  renderInventoryBar();
  ctx.restore();
}

function renderStateFade() {
  const t = (state.elapsed - state.fadeStartedAt) / CONFIG.FX.FADE_DURATION;
  if (t >= 1) return;
  ctx.save();
  ctx.globalAlpha = 1 - easeOutCubic(t);
  ctx.drawImage(fadeCanvas, 0, 0);
  ctx.restore();
}

function render() {
  const mapAlpha = state.gameState === GAME_STATE.MENU ? 0.55 : 1;
  renderBackground();
  ctx.save();
  applyShake();
  renderLinks(mapAlpha);
  renderClueArrows(mapAlpha);
  renderPlayerPathArrows(mapAlpha);
  renderWinPathAnim();
  renderNodes(mapAlpha);
  renderWinNodePulses();
  renderEvidence(mapAlpha);
  renderShields(mapAlpha);
  renderBlockers(mapAlpha);
  renderPlayer(mapAlpha);
  renderCollectPrompt();
  renderPickupAnims();
  ctx.restore();
  if (state.gameState !== GAME_STATE.MENU) {
    renderPathToolbar();
    renderSidePanels(mapAlpha);
  }
  renderToast();
  renderTrainingHint();
  renderPopups();
  renderStateScreen();
  renderHud();
  renderMuteButton();
  renderCorruptionHudIndicator();
  renderScreenGlitch();
  renderStateFade();
}

/* ==========================================================================
   MAIN LOOP
   ========================================================================== */
function loop(timestamp) {
  if (!state.lastTime) {
    state.lastTime = timestamp;
  }
  const dt = Math.min(Math.max((timestamp - state.lastTime) / 1000, 0), CONFIG.MAX_DT);
  state.lastTime = timestamp;

  const steps = Math.max(1, Math.ceil(dt / CONFIG.MAX_STEP - 0.01));
  for (let i = 0; i < steps; i++) {
    update(dt / steps);
  }
  render();

  requestAnimationFrame(loop);
}

function init() {
  buildStaticBackground();
  initStreams();
  loadLevel(state.level);
  bindInput();
  requestAnimationFrame(loop);
}

init();
