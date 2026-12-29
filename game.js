/**
 * G0166: Ration Run
 * Single-screen HTML5 Canvas post-disaster survival game.
 * Logical resolution: 1280x720 (16:9) with HiDPI devicePixelRatio scaling.
 * Zero external dependencies — vanilla HTML5 Canvas + Web Audio API.
 */
(() => {
  "use strict";

  // ---------------------------------------------------------------------------
  // 1. CONFIGURATION
  // ---------------------------------------------------------------------------
  const CONFIG = {
    logicalWidth: 1280,
    logicalHeight: 720,
    arenaMargin: 24,
    fixedMaxDt: 0.05,
    storageKey: "g0166_ration_run_best_v1",

    dayDuration: 24, // seconds per survival day

    player: {
      radius: 14,
      speed: 242,
      sprintMultiplier: 1.52,
      maxHp: 100,
      maxRation: 100,
      maxStamina: 100,
      maxFoodInventory: 4,
      maxEscort: 3,
      rationDrainPerSec: 3.1,
      starvationHpDrainPerSec: 8.5,
      staminaDrainPerSec: 34,
      staminaRegenPerSec: 22,
      invulnDuration: 1.15,
    },

    spawn: {
      pickupIntervalBase: 2.8,
      pickupIntervalMin: 1.5,
      maxPickups: 9,
      survivorRespawnDelay: 6.5,
      maxActiveSurvivors: 2,
      maxDronesBase: 2,
      maxDronesCap: 7,
      droneInterval: 15,
    },
  };

  const GAME_STATE = {
    TITLE: "TITLE",
    INSTRUCTIONS: "INSTRUCTIONS",
    PLAYING: "PLAYING",
    PAUSED: "PAUSED",
    LEVEL_COMPLETE: "LEVEL_COMPLETE",
    GAME_OVER: "GAME_OVER",
  };

  const LEVELS = [
    {
      id: 0,
      code: "LVL 01",
      name: "TRAINING",
      isTraining: true,
      timeLimit: 0,
      rescueGoal: 1,
      startDrones: 1,
      droneSpeedScale: 0.7,
      rationDrainScale: 0.6,
      maxActiveSurvivors: 2,
      scoreMultiplier: 1.0,
    },
    {
      id: 1,
      code: "LVL 02",
      name: "DOWNTOWN",
      timeLimit: 90,
      rescueGoal: 3,
      startDrones: 3,
      droneSpeedScale: 1.18,
      rationDrainScale: 1.18,
      maxActiveSurvivors: 4,
      scoreMultiplier: 1.25,
    },
    {
      id: 2,
      code: "LVL 03",
      name: "BLACKOUT",
      timeLimit: 75,
      rescueGoal: 5,
      startDrones: 4,
      droneSpeedScale: 1.35,
      rationDrainScale: 1.35,
      maxActiveSurvivors: 5,
      scoreMultiplier: 1.5,
    },
  ];

  const SURVIVOR_ROSTER = [
    {
      name: "MAYA",
      role: "Medic",
      foodRequired: 1,
      jacketColor: "#d95f4f",
      skinTone: "#e6b89c",
      hairColor: "#2d231e",
      hatStyle: "beanie",
      hatColor: "#f0f0ea",
    },
    {
      name: "DR. CHEN",
      role: "Surgeon",
      foodRequired: 2,
      jacketColor: "#4fb3c8",
      skinTone: "#f0cba8",
      hairColor: "#1f2428",
      hatStyle: "cap",
      hatColor: "#2b4d47",
    },
    {
      name: "KAI",
      role: "Engineer",
      foodRequired: 2,
      jacketColor: "#e2a03f",
      skinTone: "#c68b59",
      hairColor: "#1b1815",
      hatStyle: "goggles",
      hatColor: "#5c4a32",
    },
    {
      name: "ELENA",
      role: "Scout",
      foodRequired: 1,
      jacketColor: "#7ea85a",
      skinTone: "#f2d2b6",
      hairColor: "#8a4224",
      hatStyle: "hood",
      hatColor: "#4b6944",
    },
    {
      name: "OMAR",
      role: "Mechanic",
      foodRequired: 3,
      jacketColor: "#7c6896",
      skinTone: "#9e6b43",
      hairColor: "#181512",
      hatStyle: "cap",
      hatColor: "#3a3532",
    },
    {
      name: "ZOE",
      role: "Botanist",
      foodRequired: 2,
      jacketColor: "#d47a9e",
      skinTone: "#e2b998",
      hairColor: "#3b2c22",
      hatStyle: "beanie",
      hatColor: "#75613b",
    },
  ];

  function createSurvivorProfile(index) {
    const template = SURVIVOR_ROSTER[index % SURVIVOR_ROSTER.length];
    return { ...template, foodReceived: 0, fed: false, rescued: false, status: "HUNGRY", reactionTimer: 0 };
  }

  function getSurvivorStatus(surv) {
    if (surv.rescued) {
      return { label: "RESCUED", color: "#52d18a", border: "#8ef2b8" };
    }
    if (surv.fed || surv.foodReceived >= surv.foodRequired) {
      return { label: "FULLY FED", color: "#8ef2b8", border: "#67c46f" };
    }
    if (surv.foodReceived > 0) {
      return { label: "PARTIALLY FED", color: "#f5d36c", border: "#e2a03f" };
    }
    return { label: "HUNGRY", color: "#ff8c7a", border: "#d9534f" };
  }

  const FOOD_TYPES = [
    { kind: "canned", name: "Canned Rations", tag: "CAN", color: "#e2a03f", rationRestore: 28 },
    { kind: "mre", name: "MRE Pack", tag: "MRE", color: "#d9843b", rationRestore: 32 },
    { kind: "grain", name: "Grain Sack", tag: "GRN", color: "#c8b35a", rationRestore: 24 },
    { kind: "fruit", name: "Dried Fruit", tag: "FRT", color: "#e06d53", rationRestore: 22 },
  ];

  // Deterministic PRNG so ground cracks, rubble, and weeds never flicker
  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------------------------------------------------------------------------
  // 2. CANVAS & HiDPI RESOLUTION SETUP
  // ---------------------------------------------------------------------------
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  function setupCanvasResolution() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(CONFIG.logicalWidth * dpr);
    canvas.height = Math.round(CONFIG.logicalHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  setupCanvasResolution();
  window.addEventListener("resize", setupCanvasResolution);

  // ---------------------------------------------------------------------------
  // 3. DOM REFERENCES
  // ---------------------------------------------------------------------------
  const ui = {
    hpFill: document.getElementById("hpFill"),
    rationFill: document.getElementById("rationFill"),
    staminaFill: document.getElementById("staminaFill"),
    levelValue: document.getElementById("levelValue"),
    timerValue: document.getElementById("timerValue"),
    dayValue: document.getElementById("dayValue"),
    survivorsRemainingValue: document.getElementById("survivorsRemainingValue"),
    rescuedValue: document.getElementById("rescuedValue"),
    foodPacksValue: document.getElementById("foodPacksValue"),
    mapFoodValue: document.getElementById("mapFoodValue"),
    rationCount: document.getElementById("rationCount"),
    scoreValue: document.getElementById("scoreValue"),
    bestValue: document.getElementById("bestValue"),
    statusMessage: document.getElementById("statusMessage"),
    soundBtn: document.getElementById("soundBtn"),
    pauseBtn: document.getElementById("pauseBtn"),

    titleOverlay: document.getElementById("titleOverlay"),
    instructionsOverlay: document.getElementById("instructionsOverlay"),
    pauseOverlay: document.getElementById("pauseOverlay"),
    levelCompleteOverlay: document.getElementById("levelCompleteOverlay"),
    gameOverOverlay: document.getElementById("gameOverOverlay"),

    nextLevelBtn: document.getElementById("nextLevelBtn"),
    lcReplayBtn: document.getElementById("lcReplayBtn"),
    lcMenuBtn: document.getElementById("lcMenuBtn"),
    levelCompleteSummary: document.getElementById("levelCompleteSummary"),
    lcScore: document.getElementById("lcScore"),
    lcRescued: document.getElementById("lcRescued"),
    lcDays: document.getElementById("lcDays"),
    lcRations: document.getElementById("lcRations"),

    startBtn: document.getElementById("startBtn"),
    instructionsBtn: document.getElementById("instructionsBtn"),
    closeInstructionsBtn: document.getElementById("closeInstructionsBtn"),
    instPlayBtn: document.getElementById("instPlayBtn"),
    resumeBtn: document.getElementById("resumeBtn"),
    pauseRestartBtn: document.getElementById("pauseRestartBtn"),
    pauseMenuBtn: document.getElementById("pauseMenuBtn"),
    restartBtn: document.getElementById("restartBtn"),
    gameOverMenuBtn: document.getElementById("gameOverMenuBtn"),

    menuSoundBtn: document.getElementById("menuSoundBtn"),
    menuSoundIcon: document.getElementById("menuSoundIcon"),
    menuSoundLabel: document.getElementById("menuSoundLabel"),
    volumeSlider: document.getElementById("volumeSlider"),
    volumeValue: document.getElementById("volumeValue"),
    levelCards: Array.from(document.querySelectorAll(".level-card")),

    deathReason: document.getElementById("deathReason"),
    finalScore: document.getElementById("finalScore"),
    finalRescued: document.getElementById("finalRescued"),
    finalDays: document.getElementById("finalDays"),
    finalRations: document.getElementById("finalRations"),
  };

  // ---------------------------------------------------------------------------
  // 4. OPTIONAL SYNTH AUDIO (Web Audio API)
  // ---------------------------------------------------------------------------
  const audio = {
    ctx: null,
    muted: false,
    volume: loadVolumeSetting(),

    musicTimer: null,

    unlock() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
    },

    startMusic() {
      if (this.musicTimer) return;
      const notes = [110, 130.81, 146.83, 130.81, 98, 110, 123.47, 110];
      let step = 0;
      this.musicTimer = setInterval(() => {
        if (this.muted || this.volume <= 0 || !this.ctx || state.mode !== GAME_STATE.PLAYING) return;
        const freq = notes[step % notes.length];
        step += 1;
        this.tone({ freq, endFreq: freq * 0.99, duration: 0.9, type: "sine", volume: 0.022 });
      }, 950);
    },

    tone({ freq = 440, endFreq = null, duration = 0.12, type = "square", volume = 0.06 }) {
      if (this.muted || this.volume <= 0 || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const finalVolume = Math.max(0.0001, volume * this.volume * 1.4);
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
      }
      gain.gain.setValueAtTime(finalVolume, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    },

    uiClick() {
      this.tone({ freq: 560, endFreq: 720, duration: 0.06, type: "triangle", volume: 0.05 });
    },

    pickup() {
      this.tone({ freq: 520, endFreq: 860, duration: 0.11, type: "triangle", volume: 0.09 });
    },

    med() {
      this.tone({ freq: 420, endFreq: 740, duration: 0.16, type: "sine", volume: 0.09 });
    },

    distribute() {
      this.tone({ freq: 480, endFreq: 680, duration: 0.12, type: "sine", volume: 0.08 });
    },

    recruit() {
      this.tone({ freq: 440, endFreq: 660, duration: 0.14, type: "triangle", volume: 0.08 });
    },

    rescue() {
      this.tone({ freq: 520, endFreq: 1040, duration: 0.28, type: "sine", volume: 0.1 });
    },

    damage() {
      this.tone({ freq: 180, endFreq: 65, duration: 0.22, type: "sawtooth", volume: 0.09 });
    },

    dayUp() {
      this.tone({ freq: 330, endFreq: 660, duration: 0.24, type: "triangle", volume: 0.07 });
    },
  };

  // ---------------------------------------------------------------------------
  // 5. POST-DISASTER ENVIRONMENT BLUEPRINT (1280x720)
  // ---------------------------------------------------------------------------
  function buildWorldMap() {
    // Abandoned road network
    const roads = [
      // Main damaged East–West avenue
      { x: 24, y: 318, w: 1232, h: 110, dir: "h" },
      // Intersecting North–South avenue
      { x: 568, y: 24, w: 110, h: 672, dir: "v" },
      // Western service lane connecting north/south districts
      { x: 244, y: 24, w: 66, h: 672, dir: "v", alley: true },
      // Eastern evac access spur to the Rescue Zone helipad
      { x: 968, y: 124, w: 64, h: 198, dir: "v", alley: true },
    ];

    // Damaged buildings (real collision obstacles + visual ruin blueprints)
    const buildings = [
      {
        x: 52, y: 54, w: 162, h: 126, label: "BLOCK A",
        roofColor: "#46433e", damageCorner: "br", collapseSize: 42,
      },
      {
        x: 340, y: 52, w: 194, h: 112, label: "CLINIC",
        roofColor: "#4b4b46", damageCorner: "bl", collapseSize: 34,
      },
      {
        x: 722, y: 52, w: 206, h: 118, label: "PLAZA",
        roofColor: "#43423d", damageCorner: "tr", collapseSize: 44,
      },
      {
        x: 52, y: 472, w: 162, h: 132, label: "DEPOT",
        roofColor: "#4a4338", damageCorner: "tr", collapseSize: 38,
      },
      {
        x: 338, y: 474, w: 194, h: 120, label: "SCHOOL",
        roofColor: "#494641", damageCorner: "br", collapseSize: 36,
      },
      {
        x: 722, y: 486, w: 174, h: 134, label: "TOWER",
        roofColor: "#3f413f", damageCorner: "tl", collapseSize: 48,
      },
      {
        x: 968, y: 468, w: 158, h: 118, label: "GRID-4",
        roofColor: "#42453d", damageCorner: "bl", collapseSize: 36,
      },
    ];

    // Abandoned / wrecked vehicles along roads (cover & storytelling props)
    const vehicles = [
      { x: 108, y: 332, w: 72, h: 32, kind: "ambulance", dir: "h" },
      { x: 834, y: 384, w: 62, h: 28, kind: "sedan", dir: "h" },
      { x: 632, y: 204, w: 28, h: 62, kind: "van", dir: "v" },
      { x: 584, y: 548, w: 28, h: 58, kind: "wreck", dir: "v" },
      { x: 1096, y: 334, w: 64, h: 28, kind: "sedan", dir: "h" },
    ];

    // Prominent Rescue Zone / EVAC Helipad (upper-right open plaza)
    const rescueZone = {
      x: 1020,
      y: 62,
      w: 204,
      h: 192,
      cx: 1122,
      cy: 158,
      padRadius: 68,
      triggerRadius: 78,
      beaconAngle: 0,
    };

    // Survivor shelter locations placed across damaged districts
    const survivorSites = [
      { id: 0, x: 138, y: 238, name: "SHELTER A", tarpColor: "#3f6a72", active: true, pulse: 0, survivor: createSurvivorProfile(0) },
      { id: 1, x: 438, y: 232, name: "CLINIC BAY", tarpColor: "#75613b", active: true, pulse: 1.4, survivor: createSurvivorProfile(1) },
      { id: 2, x: 194, y: 650, name: "DEPOT YARD", tarpColor: "#4b6944", active: true, pulse: 2.6, survivor: createSurvivorProfile(2) },
      { id: 3, x: 816, y: 658, name: "TOWER LOT", tarpColor: "#6e4e3f", active: false, pulse: 3.9, survivor: createSurvivorProfile(3) },
      { id: 4, x: 938, y: 228, name: "EAST ALLEY", tarpColor: "#545b72", active: false, pulse: 1.1, survivor: createSurvivorProfile(4) },
      { id: 5, x: 1180, y: 500, name: "GRID YARD", tarpColor: "#6d5843", active: false, pulse: 2.2, survivor: createSurvivorProfile(5) },
    ];

    // Narrow-path concrete roadblocks (active in LVL 02 & LVL 03)
    const narrowBarriers = [
      { x: 472, y: 318, w: 32, h: 68, kind: "barrier" },
      { x: 744, y: 360, w: 32, h: 68, kind: "barrier" },
      { x: 568, y: 184, w: 58, h: 28, kind: "barrier" },
      { x: 620, y: 492, w: 58, h: 28, kind: "barrier" },
      { x: 244, y: 448, w: 36, h: 28, kind: "barrier" },
    ];

    // Toxic / radiation spill zones away from critical choke points
    const hazards = [
      { x: 468, y: 636, radius: 42, pulse: 0.4 },
      { x: 1178, y: 626, radius: 46, pulse: 2.1 },
    ];

    // Seeded static ground detail (cracks, rubble chunks, scorch marks, weeds)
    const rand = mulberry32(1662026);
    const cracks = [];
    for (let i = 0; i < 28; i++) {
      const horiz = rand() > 0.45;
      const sx = horiz ? 40 + rand() * 1160 : 576 + rand() * 90;
      const sy = horiz ? 326 + rand() * 92 : 40 + rand() * 640;
      const segs = [];
      let cx = sx;
      let cy = sy;
      const steps = 3 + Math.floor(rand() * 3);
      for (let s = 0; s < steps; s++) {
        cx += (rand() - 0.5) * 32;
        cy += (rand() - 0.5) * 26;
        segs.push({ x: cx, y: cy });
      }
      cracks.push({ x: sx, y: sy, segs });
    }

    const rubble = [];
    for (const b of buildings) {
      const count = 11;
      for (let i = 0; i < count; i++) {
        const edge = Math.floor(rand() * 4);
        let rx = b.x + rand() * b.w;
        let ry = b.y + rand() * b.h;
        const spread = 6 + rand() * 20;
        if (edge === 0) ry = b.y - spread;
        else if (edge === 1) ry = b.y + b.h + spread;
        else if (edge === 2) rx = b.x - spread;
        else rx = b.x + b.w + spread;
        rubble.push({
          x: rx,
          y: ry,
          w: 3 + rand() * 7,
          h: 3 + rand() * 5,
          rot: rand() * Math.PI,
          tone: rand() > 0.5 ? "#5c5952" : "#3a3833",
        });
      }
    }

    const scorchMarks = [
      { x: 622, y: 374, r: 44 },
      { x: 278, y: 368, r: 30 },
      { x: 966, y: 356, r: 36 },
      { x: 1094, y: 404, r: 28 },
    ];

    const grassTufts = [];
    for (let i = 0; i < 48; i++) {
      grassTufts.push({
        x: 34 + rand() * 1212,
        y: 34 + rand() * 652,
        r: 3 + rand() * 4,
      });
    }

    const baseObstacles = [
      ...buildings.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h, kind: "building" })),
      ...vehicles.map((v) => ({ x: v.x, y: v.y, w: v.w, h: v.h, kind: "vehicle" })),
    ];

    return {
      roads,
      buildings,
      vehicles,
      narrowBarriers,
      rescueZone,
      survivorSites,
      hazards,
      baseObstacles,
      obstacles: [...baseObstacles],
      cracks,
      rubble,
      scorchMarks,
      grassTufts,
    };
  }

  // ---------------------------------------------------------------------------
  // 6. GAME STATE
  // ---------------------------------------------------------------------------
  const world = buildWorldMap();

  const state = {
    mode: GAME_STATE.TITLE,
    levelIndex: 0,
    elapsed: 0,
    day: 1,
    dayTimer: 0,
    levelTimeLeft: 0,
    score: 0,
    bestScore: loadBestScore(),
    rationsCollected: 0,
    foodPacks: 1,
    survivorsRescued: 0,
    nextSurvivorIdx: 4,
    pickupTimer: 0.6,
    survivorTimer: CONFIG.spawn.survivorRespawnDelay,
    droneTimer: CONFIG.spawn.droneInterval,
    flareTimer: 0,
    shakeTime: 0,
    shakeMagnitude: 0,
    deathReason: "",

    player: createPlayer(),
    escorts: [], // trailing survivors being escorted to the Rescue Zone
    pickups: [],
    drones: [],
    movingObstacles: [],
    particles: [],
    notifications: [],
    dust: createDustField(56),
  };

  const keys = new Set();

  function createPlayer() {
    return {
      x: 622,
      y: 374, // Start at the central abandoned intersection
      vx: 0,
      vy: 0,
      facing: 0,
      radius: CONFIG.player.radius,
      hp: CONFIG.player.maxHp,
      ration: CONFIG.player.maxRation,
      stamina: CONFIG.player.maxStamina,
      invulnTimer: 0,
      sprinting: false,
      animState: "idle",
      animTime: 0,
      idleTime: 0,
      stepDustTimer: 0,
      trail: [],
    };
  }

  function createDustField(count) {
    const list = [];
    for (let i = 0; i < count; i++) {
      list.push({
        x: Math.random() * CONFIG.logicalWidth,
        y: Math.random() * CONFIG.logicalHeight,
        vx: 14 + Math.random() * 24,
        vy: 5 + Math.random() * 10,
        size: 1 + Math.random() * 2.2,
        alpha: 0.08 + Math.random() * 0.18,
      });
    }
    return list;
  }

  function loadBestScore() {
    try {
      const saved = Number(localStorage.getItem(CONFIG.storageKey));
      return Number.isFinite(saved) && saved > 0 ? Math.floor(saved) : 0;
    } catch {
      return 0;
    }
  }

  function saveBestScore(value) {
    try {
      localStorage.setItem(CONFIG.storageKey, String(Math.floor(value)));
    } catch {
      // Ignore storage errors
    }
  }

  function loadVolumeSetting() {
    try {
      const saved = Number(localStorage.getItem("g0166_ration_run_volume_v1"));
      if (Number.isFinite(saved) && saved >= 0 && saved <= 1) return saved;
    } catch {
      // Ignore storage errors
    }
    return 0.7;
  }

  function saveVolumeSetting(value) {
    try {
      localStorage.setItem("g0166_ration_run_volume_v1", String(value));
    } catch {
      // Ignore storage errors
    }
  }

  function getActiveLevel() {
    return LEVELS[state.levelIndex] || LEVELS[0];
  }

  // ---------------------------------------------------------------------------
  // 7. ENTITY SPAWNING & PARTICLES
  // ---------------------------------------------------------------------------
  function findSafePoint(padding = 24, minPlayerDist = 90) {
    const minX = CONFIG.arenaMargin + padding;
    const maxX = CONFIG.logicalWidth - CONFIG.arenaMargin - padding;
    const minY = CONFIG.arenaMargin + padding;
    const maxY = CONFIG.logicalHeight - CONFIG.arenaMargin - padding;
    const rz = world.rescueZone;

    for (let attempt = 0; attempt < 60; attempt++) {
      const x = minX + Math.random() * (maxX - minX);
      const y = minY + Math.random() * (maxY - minY);

      if (Math.hypot(x - state.player.x, y - state.player.y) < minPlayerDist) continue;
      if (x > rz.x - 16 && x < rz.x + rz.w + 16 && y > rz.y - 16 && y < rz.y + rz.h + 16) {
        continue;
      }
      if (hitsAnyObstacle(x, y, padding * 0.7)) continue;
      return { x, y };
    }

    return { x: 400, y: 372 };
  }

  function seedInitialPickups() {
    const lvl = getActiveLevel();
    // Level 1 Training places food supplies in open, accessible roadside spots around the player
    const fixed = lvl.isTraining
      ? [
          { type: "food", foodKind: FOOD_TYPES[0], x: 520, y: 374 },
          { type: "food", foodKind: FOOD_TYPES[1], x: 724, y: 374 },
          { type: "food", foodKind: FOOD_TYPES[2], x: 622, y: 276 },
          { type: "food", foodKind: FOOD_TYPES[3], x: 622, y: 472 },
          { type: "water", x: 556, y: 332 },
          { type: "medkit", x: 688, y: 416 },
        ]
      : [
          { type: "food", foodKind: FOOD_TYPES[0], x: 102, y: 280 },
          { type: "food", foodKind: FOOD_TYPES[1], x: 404, y: 198 },
          { type: "food", foodKind: FOOD_TYPES[2], x: 888, y: 210 },
          { type: "food", foodKind: FOOD_TYPES[3], x: 1188, y: 392 },
          { type: "food", foodKind: FOOD_TYPES[0], x: 930, y: 584 },
          { type: "food", foodKind: FOOD_TYPES[1], x: 386, y: 634 },
          { type: "food", foodKind: FOOD_TYPES[2], x: 116, y: 626 },
          { type: "food", foodKind: FOOD_TYPES[3], x: 760, y: 344 },
          { type: "water", x: 278, y: 210 },
          { type: "medkit", x: 604, y: 242 },
          { type: "water", x: 278, y: 540 },
        ];
    for (const item of fixed) {
      state.pickups.push({
        ...item,
        radius: 13,
        bob: 0,
        collected: false,
        life: 60,
      });
    }
  }

  function spawnPickup() {
    const lvl = getActiveLevel();
    const maxAllowed = lvl.isTraining ? CONFIG.spawn.maxPickups : Math.max(6, CONFIG.spawn.maxPickups - lvl.id);
    if (state.pickups.length >= maxAllowed) return;

    const roll = Math.random();
    let type = "food";
    if (roll > 0.82) type = "medkit";
    else if (roll > 0.56) type = "water";

    const pos = findSafePoint(22, 110);
    const foodKind = type === "food"
      ? FOOD_TYPES[Math.floor(Math.random() * FOOD_TYPES.length)]
      : null;

    state.pickups.push({
      type,
      foodKind,
      x: pos.x,
      y: pos.y,
      radius: 13,
      bob: 0,
      collected: false,
      life: type === "medkit" ? 28 : 40,
    });
  }

  function spawnDrone() {
    const maxDrones = Math.min(
      CONFIG.spawn.maxDronesCap,
      CONFIG.spawn.maxDronesBase + Math.floor((state.day - 1) * 0.8)
    );
    if (state.drones.length >= maxDrones) return;

    const lvl = getActiveLevel();
    const pos = findSafePoint(26, 260);
    const angle = Math.random() * Math.PI * 2;
    const baseSpeed = (88 + state.day * 10 + Math.random() * 24) * lvl.droneSpeedScale;
    state.drones.push({
      x: pos.x,
      y: pos.y,
      vx: Math.cos(angle) * baseSpeed,
      vy: Math.sin(angle) * baseSpeed,
      speed: baseSpeed,
      radius: 14,
      scanAngle: angle,
      alertLevel: 0,
    });
  }

  function emitParticles(x, y, color, count = 10, speed = 120) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const mag = (0.35 + Math.random() * 0.65) * speed;
      state.particles.push({
        x,
        y,
        vx: Math.cos(angle) * mag,
        vy: Math.sin(angle) * mag,
        size: 2 + Math.random() * 3.5,
        color,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
        gravity: 0,
      });
    }
  }

  function emitFlareSmoke() {
    const rz = world.rescueZone;
    state.particles.push({
      x: rz.x + 22 + (Math.random() - 0.5) * 6,
      y: rz.y + rz.h - 20,
      vx: 10 + Math.random() * 14,
      vy: -24 - Math.random() * 16,
      size: 6 + Math.random() * 6,
      color: "rgba(92, 224, 146, 0.55)",
      life: 1.2 + Math.random() * 0.6,
      maxLife: 1.8,
      smoke: true,
    });
  }

  // ---------------------------------------------------------------------------
  // 8. LIFECYCLE & UI SYNC
  // ---------------------------------------------------------------------------
  function resetRun() {
    state.elapsed = 0;
    state.day = 1;
    state.dayTimer = 0;
    state.score = 0;
    state.rationsCollected = 0;
    state.foodPacks = 1;
    state.survivorsRescued = 0;
    state.nextSurvivorIdx = 4;
    state.pickupTimer = 1.4;
    state.survivorTimer = CONFIG.spawn.survivorRespawnDelay;
    state.droneTimer = CONFIG.spawn.droneInterval;
    state.flareTimer = 0;
    state.shakeTime = 0;
    state.deathReason = "";

    state.player = createPlayer();
    state.escorts = [];
    state.pickups = [];
    state.drones = [];
    state.movingObstacles = [];
    state.particles = [];
    state.notifications = [];

    const lvl = getActiveLevel();
    state.foodPacks = lvl.isTraining ? 1 : 0;
    state.levelTimeLeft = lvl.timeLimit || 0;

    // Activate narrow-path barriers & moving obstacles in challenging levels
    world.obstacles = lvl.isTraining
      ? [...world.baseObstacles]
      : [...world.baseObstacles, ...world.narrowBarriers];

    if (!lvl.isTraining) {
      const spd = lvl.droneSpeedScale;
      state.movingObstacles.push(
        { x: 330, y: 352, w: 42, h: 28, minX: 295, maxX: 435, minY: 352, maxY: 352, vx: 78 * spd, vy: 0 },
        { x: 790, y: 336, w: 42, h: 28, minX: 785, maxX: 935, minY: 336, maxY: 336, vx: -86 * spd, vy: 0 },
        { x: 604, y: 445, w: 28, h: 42, minX: 604, maxX: 604, minY: 430, maxY: 525, vx: 0, vy: 74 * spd }
      );
      if (lvl.id === 2) {
        // Extra moving blocker guarding the eastern Rescue Zone access spur in Level 3
        state.movingObstacles.push(
          { x: 974, y: 200, w: 34, h: 26, minX: 974, maxX: 974, minY: 165, maxY: 285, vx: 0, vy: 82 * spd }
        );
      }
    }

    // Reset survivor camp signals according to selected level
    if (lvl.isTraining) {
      // Training placement: accessible roadside camps with 1-food requirement
      const trainingCoords = [
        { x: 438, y: 344 },
        { x: 804, y: 344 },
        { x: 194, y: 650 },
        { x: 816, y: 658 },
        { x: 938, y: 228 },
        { x: 1180, y: 500 },
      ];
      world.survivorSites.forEach((site, idx) => {
        site.x = trainingCoords[idx].x;
        site.y = trainingCoords[idx].y;
        site.active = idx < 2;
        site.survivor = createSurvivorProfile(idx === 0 ? 0 : 3); // MAYA (1F) & ELENA (1F)
      });
    } else {
      const defaultCoords = [
        { x: 138, y: 238 },
        { x: 438, y: 232 },
        { x: 194, y: 650 },
        { x: 816, y: 658 },
        { x: 938, y: 228 },
        { x: 1180, y: 500 },
      ];
      world.survivorSites.forEach((site, idx) => {
        site.x = defaultCoords[idx].x;
        site.y = defaultCoords[idx].y;
        site.active = idx < lvl.maxActiveSurvivors;
        site.survivor = createSurvivorProfile(idx);
      });
    }

    seedInitialPickups();
    // Place starting patrol drones based on selected level
    const presetDrones = [
      { x: 910, y: 344, vx: -86, vy: 22, scanAngle: Math.PI },
      { x: 276, y: 500, vx: 18, vy: -88, scanAngle: -Math.PI * 0.5 },
      { x: 604, y: 120, vx: 22, vy: 86, scanAngle: Math.PI * 0.5 },
      { x: 1096, y: 632, vx: -84, vy: -20, scanAngle: Math.PI },
    ];
    for (let i = 0; i < lvl.startDrones; i++) {
      const pd = presetDrones[i % presetDrones.length];
      const baseSpeed = 94 * lvl.droneSpeedScale;
      state.drones.push({
        x: pd.x,
        y: pd.y,
        vx: pd.vx * lvl.droneSpeedScale,
        vy: pd.vy * lvl.droneSpeedScale,
        speed: baseSpeed,
        radius: 14,
        scanAngle: pd.scanAngle,
        alertLevel: 0,
      });
    }

    syncHud();
  }

  function startRun() {
    audio.unlock();
    audio.uiClick();
    audio.startMusic();
    resetRun();
    const lvl = getActiveLevel();
    setMode(GAME_STATE.PLAYING);
    if (lvl.isTraining) {
      setStatus("TRAINING — Collect food [E], feed survivors [E], and escort them to the green RESCUE ZONE.");
    } else {
      setStatus(`${lvl.code} ${lvl.name} — Gather food supplies & escort survivors to the Rescue Zone.`);
    }
    canvas.focus();
  }

  function openMainMenu() {
    audio.unlock();
    audio.uiClick();
    resetRun();
    const lvl = getActiveLevel();
    setMode(GAME_STATE.TITLE);
    setStatus(`STANDBY — ${lvl.code} ${lvl.name} selected. Click PLAY to deploy.`);
  }

  function openInstructions() {
    audio.unlock();
    audio.uiClick();
    setMode(GAME_STATE.INSTRUCTIONS);
    setStatus("FIELD MANUAL — Review controls, supplies, and Rescue Zone rules.");
  }

  function selectLevel(index) {
    if (index < 0 || index >= LEVELS.length) return;
    audio.unlock();
    state.levelIndex = index;
    ui.levelCards.forEach((card) => {
      const active = Number(card.dataset.level) === index;
      card.classList.toggle("active", active);
      card.setAttribute("aria-checked", String(active));
    });
    const lvl = getActiveLevel();
    resetRun();
    audio.uiClick();
    setStatus(`SELECTED — ${lvl.code}: ${lvl.name} (${lvl.startDrones} patrol drones, ${lvl.scoreMultiplier}× score).`);
  }

  function togglePause() {
    if (state.mode === GAME_STATE.PLAYING) {
      setMode(GAME_STATE.PAUSED);
      setStatus("PAUSED — Press P or click RESUME to continue.");
    } else if (state.mode === GAME_STATE.PAUSED) {
      setMode(GAME_STATE.PLAYING);
      setStatus("ACTIVE — Signal restored.");
      canvas.focus();
    }
  }

  function endRun(reason) {
    state.deathReason = reason;
    if (state.score > state.bestScore) {
      state.bestScore = Math.floor(state.score);
      saveBestScore(state.bestScore);
    }

    ui.deathReason.textContent = reason;
    ui.finalScore.textContent = String(Math.floor(state.score));
    ui.finalRescued.textContent = String(state.survivorsRescued);
    ui.finalDays.textContent = String(state.day);
    ui.finalRations.textContent = String(state.rationsCollected);

    setMode(GAME_STATE.GAME_OVER);
    setStatus("TERMINATED — Press R or DEPLOY AGAIN for a new run.");
  }

  function completeLevel() {
    const lvl = getActiveLevel();
    if (state.score > state.bestScore) {
      state.bestScore = Math.floor(state.score);
      saveBestScore(state.bestScore);
    }

    ui.levelCompleteSummary.textContent = `${lvl.code} ${lvl.name} cleared — ${state.survivorsRescued}/${lvl.rescueGoal} survivors rescued.`;
    ui.lcScore.textContent = String(Math.floor(state.score));
    ui.lcRescued.textContent = String(state.survivorsRescued);
    ui.lcDays.textContent = String(state.day);
    ui.lcRations.textContent = String(state.rationsCollected);
    ui.nextLevelBtn.style.display = state.levelIndex < LEVELS.length - 1 ? "inline-flex" : "none";

    setMode(GAME_STATE.LEVEL_COMPLETE);
    setStatus(`${lvl.code} COMPLETE — Proceed to the next sector or replay.`);
  }

  function nextLevel() {
    if (state.levelIndex < LEVELS.length - 1) {
      selectLevel(state.levelIndex + 1);
    }
    startRun();
  }

  function setMode(nextMode) {
    state.mode = nextMode;
    ui.titleOverlay.classList.toggle("hidden", nextMode !== GAME_STATE.TITLE);
    ui.instructionsOverlay.classList.toggle("hidden", nextMode !== GAME_STATE.INSTRUCTIONS);
    ui.pauseOverlay.classList.toggle("hidden", nextMode !== GAME_STATE.PAUSED);
    ui.levelCompleteOverlay.classList.toggle("hidden", nextMode !== GAME_STATE.LEVEL_COMPLETE);
    ui.gameOverOverlay.classList.toggle("hidden", nextMode !== GAME_STATE.GAME_OVER);
    ui.pauseBtn.textContent = nextMode === GAME_STATE.PAUSED ? "▶" : "II";
    syncHud();
  }

  function setStatus(text) {
    ui.statusMessage.textContent = text;
  }

  function syncHud() {
    const p = state.player;
    ui.hpFill.style.width = `${Math.max(0, (p.hp / CONFIG.player.maxHp) * 100)}%`;
    ui.rationFill.style.width = `${Math.max(0, (p.ration / CONFIG.player.maxRation) * 100)}%`;
    ui.staminaFill.style.width = `${Math.max(0, (p.stamina / CONFIG.player.maxStamina) * 100)}%`;
    const lvl = getActiveLevel();
    const waitingSurvivors = world.survivorSites.filter((s) => s.active).length;
    const survivorsRemaining = waitingSurvivors + state.escorts.length;
    const timeRemaining = Math.max(0, Math.ceil(state.levelTimeLeft));

    ui.levelValue.textContent = lvl.code;
    ui.timerValue.textContent = lvl.timeLimit > 0 ? `${timeRemaining}s` : "∞";
    ui.dayValue.textContent = String(state.day).padStart(2, "0");
    ui.survivorsRemainingValue.textContent = String(survivorsRemaining);
    ui.rescuedValue.textContent = String(state.survivorsRescued);
    ui.foodPacksValue.textContent = `${state.foodPacks}/${CONFIG.player.maxFoodInventory}`;
    ui.mapFoodValue.textContent = String(state.pickups.filter((item) => item.type === "food").length);
    ui.rationCount.textContent = String(state.rationsCollected);
    ui.scoreValue.textContent = String(Math.floor(state.score)).padStart(4, "0");
    ui.bestValue.textContent = String(state.bestScore).padStart(4, "0");
  }

  // ---------------------------------------------------------------------------
  // 9. INPUT HANDLING
  // ---------------------------------------------------------------------------
  const BLOCKED_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"]);

  window.addEventListener("keydown", (e) => {
    if (BLOCKED_KEYS.has(e.code)) e.preventDefault();
    keys.add(e.code);

    if (e.repeat) return;

    if (e.code === "KeyM") {
      toggleMute();
      return;
    }

    if (e.code === "KeyP" || e.code === "Escape") {
      if (state.mode === GAME_STATE.INSTRUCTIONS) {
        openMainMenu();
      } else if (state.mode === GAME_STATE.PLAYING || state.mode === GAME_STATE.PAUSED) {
        togglePause();
      }
      return;
    }

    if (e.code === "Space" || e.code === "Enter") {
      if (state.mode === GAME_STATE.TITLE || state.mode === GAME_STATE.GAME_OVER) {
        startRun();
      }
      return;
    }

    if (e.code === "KeyE" && state.mode === GAME_STATE.PLAYING) {
      handleInteract();
      return;
    }

    if (e.code === "KeyR" && (state.mode === GAME_STATE.GAME_OVER || state.mode === GAME_STATE.PAUSED)) {
      startRun();
    }
  });

  window.addEventListener("keyup", (e) => keys.delete(e.code));
  window.addEventListener("blur", () => keys.clear());

  function syncSoundUi() {
    const percent = Math.round(audio.volume * 100);
    const muted = audio.muted || percent === 0;
    ui.soundBtn.classList.toggle("muted", muted);
    ui.soundBtn.textContent = muted ? "OFF" : "SFX";
    ui.menuSoundBtn.classList.toggle("muted", muted);
    ui.menuSoundBtn.setAttribute("aria-pressed", String(muted));
    ui.menuSoundIcon.textContent = muted ? "🔇" : percent < 45 ? "🔉" : "🔊";
    ui.menuSoundLabel.textContent = muted ? "MUTED" : "SFX ON";
    ui.volumeSlider.value = String(percent);
    ui.volumeValue.textContent = `${percent}%`;
  }

  function toggleMute() {
    audio.unlock();
    audio.muted = !audio.muted;
    if (!audio.muted && audio.volume === 0) {
      audio.volume = 0.5;
      saveVolumeSetting(audio.volume);
    }
    syncSoundUi();
    if (!audio.muted) audio.uiClick();
  }

  function setVolume(rawPercent) {
    audio.unlock();
    const pct = Math.max(0, Math.min(100, Number(rawPercent) || 0));
    audio.volume = pct / 100;
    if (pct > 0 && audio.muted) audio.muted = false;
    saveVolumeSetting(audio.volume);
    syncSoundUi();
  }

  ui.startBtn.addEventListener("click", startRun);
  ui.instructionsBtn.addEventListener("click", openInstructions);
  ui.closeInstructionsBtn.addEventListener("click", openMainMenu);
  ui.instPlayBtn.addEventListener("click", startRun);
  ui.resumeBtn.addEventListener("click", togglePause);
  ui.pauseRestartBtn.addEventListener("click", startRun);
  ui.pauseMenuBtn.addEventListener("click", openMainMenu);
  ui.nextLevelBtn.addEventListener("click", nextLevel);
  ui.lcReplayBtn.addEventListener("click", startRun);
  ui.lcMenuBtn.addEventListener("click", openMainMenu);
  ui.restartBtn.addEventListener("click", startRun);
  ui.gameOverMenuBtn.addEventListener("click", openMainMenu);
  ui.pauseBtn.addEventListener("click", togglePause);
  ui.soundBtn.addEventListener("click", toggleMute);
  ui.menuSoundBtn.addEventListener("click", toggleMute);
  ui.volumeSlider.addEventListener("input", (e) => setVolume(e.target.value));
  ui.volumeSlider.addEventListener("change", () => audio.uiClick());
  ui.levelCards.forEach((card) => {
    card.addEventListener("click", () => selectLevel(Number(card.dataset.level)));
  });

  // ---------------------------------------------------------------------------
  // 10. COLLISION HELPERS
  // ---------------------------------------------------------------------------
  function circleIntersectsRect(cx, cy, cr, rect) {
    const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
    const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy < cr * cr;
  }

  function hitsAnyObstacle(cx, cy, cr) {
    for (const obs of world.obstacles) {
      if (circleIntersectsRect(cx, cy, cr, obs)) return true;
    }
    return false;
  }

  function resolveCircleObstacle(entity, obs) {
    const closestX = Math.max(obs.x, Math.min(entity.x, obs.x + obs.w));
    const closestY = Math.max(obs.y, Math.min(entity.y, obs.y + obs.h));
    const dx = entity.x - closestX;
    const dy = entity.y - closestY;
    const distSq = dx * dx + dy * dy;

    if (distSq >= entity.radius * entity.radius) return false;

    const dist = Math.sqrt(distSq);
    if (dist > 0.0001) {
      const overlap = entity.radius - dist;
      entity.x += (dx / dist) * overlap;
      entity.y += (dy / dist) * overlap;
    } else {
      const left = Math.abs(entity.x - obs.x);
      const right = Math.abs(obs.x + obs.w - entity.x);
      const top = Math.abs(entity.y - obs.y);
      const bottom = Math.abs(obs.y + obs.h - entity.y);
      const m = Math.min(left, right, top, bottom);
      if (m === left) entity.x = obs.x - entity.radius;
      else if (m === right) entity.x = obs.x + obs.w + entity.radius;
      else if (m === top) entity.y = obs.y - entity.radius;
      else entity.y = obs.y + obs.h + entity.radius;
    }
    return true;
  }

  function clampToArena(entity) {
    const minX = CONFIG.arenaMargin + entity.radius;
    const maxX = CONFIG.logicalWidth - CONFIG.arenaMargin - entity.radius;
    const minY = CONFIG.arenaMargin + entity.radius;
    const maxY = CONFIG.logicalHeight - CONFIG.arenaMargin - entity.radius;

    let bouncedX = false;
    let bouncedY = false;

    if (entity.x < minX) {
      entity.x = minX;
      bouncedX = true;
    } else if (entity.x > maxX) {
      entity.x = maxX;
      bouncedX = true;
    }

    if (entity.y < minY) {
      entity.y = minY;
      bouncedY = true;
    } else if (entity.y > maxY) {
      entity.y = maxY;
      bouncedY = true;
    }

    return { bouncedX, bouncedY };
  }

  // ---------------------------------------------------------------------------
  // 11. UPDATE LOOP
  // ---------------------------------------------------------------------------
  function updateDust(dt) {
    for (const s of state.dust) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.x > CONFIG.logicalWidth + 4) s.x = -4;
      if (s.y > CONFIG.logicalHeight + 4) s.y = -4;
    }
  }

  function update(dt) {
    updateDust(dt);
    world.rescueZone.beaconAngle += dt * 1.9;

    // Gentle green signal flare smoke at the Rescue Zone
    state.flareTimer -= dt;
    if (state.flareTimer <= 0) {
      emitFlareSmoke();
      state.flareTimer = 0.24;
    }

    for (const site of world.survivorSites) {
      site.pulse += dt * 2.8;
      if (site.survivor && site.survivor.reactionTimer > 0) {
        site.survivor.reactionTimer = Math.max(0, site.survivor.reactionTimer - dt);
      }
    }
    for (const z of world.hazards) z.pulse += dt * 2.2;
    for (const p of state.pickups) {
      if (p.type !== "food") p.bob += dt * 3.2;
    }
    updateParticles(dt);
    updateNotifications(dt);

    if (state.mode !== GAME_STATE.PLAYING) {
      state.player.idleTime += dt;
      return;
    }

    state.elapsed += dt;
    state.score += dt * (3 + state.day) * getActiveLevel().scoreMultiplier;

    const activeLvl = getActiveLevel();
    if (activeLvl.timeLimit > 0) {
      state.levelTimeLeft = Math.max(0, state.levelTimeLeft - dt);
      if (state.levelTimeLeft <= 0) {
        endRun("Extraction window expired before completing rescue objectives.");
        return;
      }
    }

    if (!activeLvl.isTraining) {
      state.dayTimer += dt;
      if (state.dayTimer >= CONFIG.dayDuration) {
        state.dayTimer -= CONFIG.dayDuration;
        state.day += 1;
        state.score += 100;
        audio.dayUp();
        spawnDrone();
        setStatus(`DAY ${String(state.day).padStart(2, "0")} — Sector patrol threat escalated.`);
      }
    }

    if (state.shakeTime > 0) {
      state.shakeTime = Math.max(0, state.shakeTime - dt);
    }

    updatePlayer(dt);
    updateMovingObstacles(dt);
    updateEscorts(dt);
    updateSpawners(dt);
    updatePickups(dt);
    updateSurvivorSitesAndRescue();
    updateHazards(dt);
    updateDrones(dt);

    if (state.player.hp <= 0) {
      const reason =
        state.player.ration <= 0
          ? "Collapsed from starvation among the ruins of G0166."
          : "Lost contact after drone / radiation trauma in G0166.";
      endRun(reason);
      return;
    }

    syncHud();
  }

  function updatePlayer(dt) {
    const p = state.player;
    let ix = 0;
    let iy = 0;
    if (keys.has("KeyW") || keys.has("ArrowUp")) iy -= 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) iy += 1;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) ix -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) ix += 1;

    const moving = ix !== 0 || iy !== 0;
    if (moving) {
      const len = Math.hypot(ix, iy);
      ix /= len;
      iy /= len;
      const targetAngle = Math.atan2(iy, ix);
      let diff = targetAngle - p.facing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      p.facing += diff * Math.min(1, dt * 16);
    }

    const wantsSprint = keys.has("ShiftLeft") || keys.has("ShiftRight");
    p.sprinting = moving && wantsSprint && p.stamina > 2;
    p.animState = !moving ? "idle" : p.sprinting ? "sprint" : "walk";

    if (moving) {
      p.animTime += dt * (p.sprinting ? 15 : 10);
      p.stepDustTimer -= dt;
      if (p.stepDustTimer <= 0) {
        emitParticles(p.x - Math.cos(p.facing) * 6, p.y - Math.sin(p.facing) * 6, "rgba(185, 174, 146, 0.55)", 2, 32);
        p.stepDustTimer = p.sprinting ? 0.14 : 0.24;
      }
    } else {
      p.idleTime += dt;
      p.animTime = 0;
    }

    const speed = CONFIG.player.speed * (p.sprinting ? CONFIG.player.sprintMultiplier : 1);
    p.vx = ix * speed;
    p.vy = iy * speed;
    p.x += p.vx * dt;
    p.y += p.vy * dt;

    if (p.sprinting) {
      p.stamina = Math.max(0, p.stamina - CONFIG.player.staminaDrainPerSec * dt);
    } else {
      p.stamina = Math.min(CONFIG.player.maxStamina, p.stamina + CONFIG.player.staminaRegenPerSec * dt);
    }

    const lvl = getActiveLevel();
    if (!lvl.isTraining) {
      const drainScale = (1 + (state.day - 1) * 0.06) * lvl.rationDrainScale;
      p.ration = Math.max(0, p.ration - CONFIG.player.rationDrainPerSec * drainScale * dt);
      if (p.ration <= 0) {
        p.hp = Math.max(0, p.hp - CONFIG.player.starvationHpDrainPerSec * dt);
      }
    }

    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);

    clampToArena(p);
    for (const obs of world.obstacles) resolveCircleObstacle(p, obs);
  }

  function updateMovingObstacles(dt) {
    const p = state.player;
    for (const m of state.movingObstacles) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;

      if (m.x <= m.minX) {
        m.x = m.minX;
        m.vx = Math.abs(m.vx);
      } else if (m.x >= m.maxX) {
        m.x = m.maxX;
        m.vx = -Math.abs(m.vx);
      }

      if (m.y <= m.minY) {
        m.y = m.minY;
        m.vy = Math.abs(m.vy);
      } else if (m.y >= m.maxY) {
        m.y = m.maxY;
        m.vy = -Math.abs(m.vy);
      }

      if (resolveCircleObstacle(p, m)) {
        clampToArena(p);
        for (const obs of world.obstacles) resolveCircleObstacle(p, obs);
      }
    }
  }

  function updateEscorts(dt) {
    let targetX = state.player.x;
    let targetY = state.player.y;
    for (const e of state.escorts) {
      const dx = targetX - e.x;
      const dy = targetY - e.y;
      const dist = Math.hypot(dx, dy);
      const spacing = 26;
      if (dist > spacing) {
        const pull = Math.min(1, (dist - spacing) * 0.14);
        e.x += (dx / dist) * (dist - spacing) * Math.min(1, dt * 8 + pull * 0.08);
        e.y += (dy / dist) * (dist - spacing) * Math.min(1, dt * 8 + pull * 0.08);
      }
      targetX = e.x;
      targetY = e.y;
    }
  }

  function updateSpawners(dt) {
    state.pickupTimer -= dt;
    if (state.pickupTimer <= 0) {
      spawnPickup();
      state.pickupTimer = Math.max(
        CONFIG.spawn.pickupIntervalMin,
        CONFIG.spawn.pickupIntervalBase - (state.day - 1) * 0.12
      );
    }

    const activeCount = world.survivorSites.filter((s) => s.active).length;
    if (activeCount < getActiveLevel().maxActiveSurvivors) {
      state.survivorTimer -= dt;
      if (state.survivorTimer <= 0) {
        const idle = world.survivorSites.filter((s) => !s.active);
        if (idle.length > 0) {
          const pick = idle[Math.floor(Math.random() * idle.length)];
          pick.survivor = createSurvivorProfile(state.nextSurvivorIdx++);
          pick.active = true;
          setStatus(`SOS SIGNAL — ${pick.survivor.name} (${pick.survivor.foodRequired} Food) spotted at ${pick.name}.`);
        }
        state.survivorTimer = CONFIG.spawn.survivorRespawnDelay;
      }
    }

    const activeLvl = getActiveLevel();
    if (activeLvl.timeLimit > 0) {
      state.levelTimeLeft = Math.max(0, state.levelTimeLeft - dt);
      if (state.levelTimeLeft <= 0) {
        endRun("Extraction window expired before completing rescue objectives.");
        return;
      }
    }

    if (!activeLvl.isTraining) {
      state.droneTimer -= dt;
      if (state.droneTimer <= 0) {
        spawnDrone();
        state.droneTimer = CONFIG.spawn.droneInterval;
      }
    }
  }

  function addNotification(x, y, text, color = "#e2a03f") {
    state.notifications.push({
      x,
      y,
      text,
      color,
      life: 1.4,
      maxLife: 1.4,
    });
  }

  function updateNotifications(dt) {
    for (let i = state.notifications.length - 1; i >= 0; i--) {
      const n = state.notifications[i];
      n.y -= 18 * dt;
      n.life -= dt;
      if (n.life <= 0) state.notifications.splice(i, 1);
    }
  }

  function handleInteract() {
    if (tryDistributeFoodToSurvivor()) return;
    tryCollectNearbyFood();
  }

  function tryDistributeFoodToSurvivor() {
    const p = state.player;
    const interactRange = p.radius + 34;

    for (const site of world.survivorSites) {
      if (!site.active || !site.survivor) continue;
      const dist = Math.hypot(p.x - site.x, p.y - site.y);
      if (dist > interactRange) continue;

      const surv = site.survivor;
      if (surv.fed || surv.foodReceived >= surv.foodRequired) {
        return true;
      }

      if (state.foodPacks <= 0) {
        addNotification(site.x, site.y - 26, "NO FOOD PACKS", "#d9534f");
        setStatus(`No food packs! Scavenge Food Supplies [E] for ${surv.name} (${surv.foodReceived}/${surv.foodRequired}F).`);
        return true;
      }

      // Distribute 1 food pack from inventory
      state.foodPacks -= 1;
      surv.foodReceived += 1;
      surv.reactionTimer = 0.55;
      state.score += Math.round(50 * getActiveLevel().scoreMultiplier);
      emitParticles(site.x, site.y, "#e2a03f", 10, 95);

      if (surv.foodReceived >= surv.foodRequired) {
        surv.fed = true;
        surv.status = "FULLY FED";
        if (state.escorts.length < CONFIG.player.maxEscort) {
          site.active = false;
          state.escorts.push({ x: site.x, y: site.y, survivor: surv });
          state.score += Math.round((60 + surv.foodRequired * 40) * getActiveLevel().scoreMultiplier);
          emitParticles(site.x, site.y, surv.jacketColor, 16, 120);
          addNotification(site.x, site.y - 26, `${surv.name} FED!`, "#8ef2b8");
          audio.recruit();
          setStatus(`${surv.name} received sufficient food (${surv.foodReceived}/${surv.foodRequired}) and joined your escort!`);
        } else {
          addNotification(site.x, site.y - 26, "FED (ESCORT FULL)", "#8ef2b8");
          audio.pickup();
          setStatus(`${surv.name} is fed (${surv.foodReceived}/${surv.foodRequired})! Deliver current escorts to Rescue Zone first.`);
        }
      } else {
        surv.status = "PARTIALLY FED";
        addNotification(site.x, site.y - 26, `PARTIALLY FED (${surv.foodReceived}/${surv.foodRequired})`, "#f5d36c");
        audio.distribute();
        setStatus(`${surv.name} is PARTIALLY FED (${surv.foodReceived}/${surv.foodRequired}).`);
      }

      syncHud();
      return true;
    }

    return false;
  }

  function tryCollectNearbyFood() {
    const p = state.player;
    const interactRange = p.radius + 32;
    let closestIdx = -1;
    let closestDist = Infinity;

    for (let i = 0; i < state.pickups.length; i++) {
      const item = state.pickups[i];
      if (item.type !== "food" || item.collected) continue;
      const dist = Math.hypot(p.x - item.x, p.y - item.y);
      if (dist <= interactRange && dist < closestDist) {
        closestDist = dist;
        closestIdx = i;
      }
    }

    if (closestIdx === -1) return;
    const item = state.pickups[closestIdx];

    if (state.foodPacks >= CONFIG.player.maxFoodInventory) {
      addNotification(item.x, item.y - 18, "INVENTORY FULL", "#d9534f");
      setStatus(`Food inventory full (${state.foodPacks}/${CONFIG.player.maxFoodInventory})! Feed a survivor first.`);
      return;
    }

    item.collected = true;
    const fk = item.foodKind || FOOD_TYPES[0];
    p.ration = Math.min(CONFIG.player.maxRation, p.ration + fk.rationRestore);
    state.rationsCollected += 1;
    state.foodPacks += 1;
    state.score += Math.round(75 * getActiveLevel().scoreMultiplier);

    emitParticles(item.x, item.y, fk.color, 16, 135);
    addNotification(item.x, item.y - 18, `+1 ${fk.name.toUpperCase()}`, fk.color);
    audio.pickup();
    setStatus(`Collected ${fk.name} (${state.foodPacks}/${CONFIG.player.maxFoodInventory} PACKS).`);
    state.pickups.splice(closestIdx, 1);
    syncHud();
  }

  function updatePickups(dt) {
    const p = state.player;
    for (let i = state.pickups.length - 1; i >= 0; i--) {
      const item = state.pickups[i];
      if (item.collected) {
        state.pickups.splice(i, 1);
        continue;
      }
      item.life -= dt;
      if (item.life <= 0) {
        state.pickups.splice(i, 1);
        continue;
      }

      if (item.type === "food") {
        // Food objects remain fixed and require pressing [E] nearby
        continue;
      }

      const dist = Math.hypot(p.x - item.x, p.y - item.y);
      if (dist <= p.radius + item.radius + 5) {
        if (item.type === "water") {
          item.collected = true;
          p.ration = Math.min(CONFIG.player.maxRation, p.ration + 16);
          p.stamina = Math.min(CONFIG.player.maxStamina, p.stamina + 45);
          state.score += 45;
          emitParticles(item.x, item.y, "#4fb3c8", 12, 120);
          audio.pickup();
          setStatus("Water supply collected (+16 RAT, +45 STM).");
        } else {
          item.collected = true;
          p.hp = Math.min(CONFIG.player.maxHp, p.hp + 28);
          state.score += 60;
          emitParticles(item.x, item.y, "#67c46f", 14, 130);
          audio.med();
          setStatus("Medkit applied (+28 HP).");
        }
        state.pickups.splice(i, 1);
      }
    }
  }

  function updateSurvivorSitesAndRescue() {
    const p = state.player;

    // Recruit waiting survivors from shelter locations when food requirement is met
    for (const site of world.survivorSites) {
      if (!site.active || !site.survivor) continue;
      const dist = Math.hypot(p.x - site.x, p.y - site.y);
      if (dist <= 38) {
        if (state.escorts.length >= CONFIG.player.maxEscort) {
          setStatus(`Escort full (${CONFIG.player.maxEscort}/${CONFIG.player.maxEscort}) — deliver survivors to the Rescue Zone first!`);
          continue;
        }
        const need = site.survivor.foodRequired;
        if (state.foodPacks < need) {
          setStatus(`${site.survivor.name} needs ${need} Food Pack${need > 1 ? "s" : ""} (you have ${state.foodPacks}).`);
          continue;
        }
        state.foodPacks -= need;
        site.active = false;
        state.escorts.push({ x: site.x, y: site.y, survivor: site.survivor });
        state.score += Math.round((60 + need * 40) * getActiveLevel().scoreMultiplier);
        emitParticles(site.x, site.y, site.survivor.jacketColor, 14, 110);
        audio.recruit();
        setStatus(`Fed & recruited ${site.survivor.name} (-${need} PACK). Escort to the Rescue Zone!`);
      }
    }

    // Deliver escorted survivors inside the EVAC Rescue Zone
    const rz = world.rescueZone;
    const distToZone = Math.hypot(p.x - rz.cx, p.y - rz.cy);
    if (state.escorts.length > 0 && distToZone <= rz.triggerRadius) {
      const count = state.escorts.length;
      for (const e of state.escorts) {
        if (e.survivor) {
          e.survivor.rescued = true;
          e.survivor.status = "RESCUED";
        }
      }
      state.escorts.length = 0;
      state.survivorsRescued += count;
      state.score += Math.round(count * 250 * getActiveLevel().scoreMultiplier);
      p.hp = Math.min(CONFIG.player.maxHp, p.hp + count * 12);
      p.ration = Math.min(CONFIG.player.maxRation, p.ration + count * 16);
      emitParticles(rz.cx, rz.cy, "#52d18a", 24, 180);
      audio.rescue();

      const lvl = getActiveLevel();
      if (state.survivorsRescued >= lvl.rescueGoal) {
        completeLevel();
        return;
      }
      setStatus(`EXTRACTION COMPLETE — ${state.survivorsRescued}/${lvl.rescueGoal} survivors rescued.`);
    }
  }

  function updateHazards(dt) {
    const p = state.player;
    for (const z of world.hazards) {
      if (Math.hypot(p.x - z.x, p.y - z.y) < z.radius + p.radius * 0.35) {
        p.hp = Math.max(0, p.hp - 12 * dt);
        p.ration = Math.max(0, p.ration - 4 * dt);
      }
    }
  }

  function updateDrones(dt) {
    const p = state.player;

    for (const d of state.drones) {
      const dx = p.x - d.x;
      const dy = p.y - d.y;
      const preDist = Math.hypot(dx, dy);

      const detectRange = 225;
      if (preDist < detectRange && preDist > 1) {
        d.alertLevel = Math.min(1, d.alertLevel + dt * 2.6);
        const targetVx = (dx / preDist) * (d.speed * 1.15);
        const targetVy = (dy / preDist) * (d.speed * 1.15);
        const steer = 2.0 * dt;
        d.vx += (targetVx - d.vx) * steer;
        d.vy += (targetVy - d.vy) * steer;
      } else {
        d.alertLevel = Math.max(0, d.alertLevel - dt * 1.4);
      }

      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.scanAngle = Math.atan2(d.vy, d.vx);

      const bounds = clampToArena(d);
      if (bounds.bouncedX) d.vx *= -1;
      if (bounds.bouncedY) d.vy *= -1;

      for (const obs of world.obstacles) {
        if (resolveCircleObstacle(d, obs)) {
          const cx = obs.x + obs.w * 0.5;
          const cy = obs.y + obs.h * 0.5;
          const nx = d.x - cx;
          const ny = d.y - cy;
          if (Math.abs(nx / obs.w) > Math.abs(ny / obs.h)) d.vx = Math.sign(nx || 1) * Math.abs(d.vx);
          else d.vy = Math.sign(ny || 1) * Math.abs(d.vy);
        }
      }

      const hitDist = Math.hypot(p.x - d.x, p.y - d.y);
      if (p.invulnTimer <= 0 && hitDist < p.radius + d.radius - 1) {
        p.hp = Math.max(0, p.hp - 22);
        p.invulnTimer = CONFIG.player.invulnDuration;
        state.shakeTime = 0.28;
        state.shakeMagnitude = 8;
        emitParticles(p.x, p.y, "#d9534f", 16, 160);
        audio.damage();
        setStatus("WARNING — Patrol drone hit (-22 HP).");
      }
    }
  }

  function updateParticles(dt) {
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.smoke) {
        pt.size += dt * 10;
      } else {
        pt.vx *= 0.94;
        pt.vy *= 0.94;
      }
      pt.life -= dt;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }
  }

  // ---------------------------------------------------------------------------
  // 12. RENDERING: POST-DISASTER ENVIRONMENT
  // ---------------------------------------------------------------------------
  function render() {
    const w = CONFIG.logicalWidth;
    const h = CONFIG.logicalHeight;

    ctx.save();

    if (state.shakeTime > 0) {
      const intensity = state.shakeMagnitude * (state.shakeTime / 0.28);
      ctx.translate(
        (Math.random() - 0.5) * intensity * 2,
        (Math.random() - 0.5) * intensity * 2
      );
    }

    drawGround(w, h);
    drawAbandonedRoads();
    drawRescueZone();
    drawRadiationZones();
    drawRubbleAndScorch();
    drawSurvivorSites();
    drawDamagedBuildings();
    drawAbandonedVehicles();
    drawNarrowBarriers();
    drawMovingObstacles();
    drawPickups();
    drawEscorts();
    drawPlayer();
    drawDrones();
    drawParticles();
    drawNotifications();
    drawDust();
    drawTrainingGuide(w);
    drawPerimeterFrame(w, h);
    drawDayProgressBar(w);

    ctx.restore();
  }

  function drawGround(w, h) {
    // Dusty post-disaster earth / overgrown concrete ground
    ctx.fillStyle = "#34322a";
    ctx.fillRect(0, 0, w, h);

    // Subtle concrete slab patches
    ctx.fillStyle = "#3b3930";
    ctx.fillRect(24, 24, w - 48, h - 48);

    // Overgrown weeds/moss tufts around ruins
    ctx.fillStyle = "rgba(86, 98, 60, 0.35)";
    for (const g of world.grassTufts) {
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawAbandonedRoads() {
    // Asphalt base + worn curbs
    for (const r of world.roads) {
      // Sidewalk curb
      ctx.fillStyle = "#56534a";
      ctx.fillRect(r.x - 6, r.y - 6, r.w + 12, r.h + 12);

      // Aged cracked asphalt
      ctx.fillStyle = r.alley ? "#2c2d2a" : "#252624";
      ctx.fillRect(r.x, r.y, r.w, r.h);
    }

    // Main East-West dashed lane markings (faded yellow)
    ctx.save();
    ctx.strokeStyle = "rgba(210, 174, 92, 0.42)";
    ctx.lineWidth = 3;
    ctx.setLineDash([22, 18]);
    ctx.beginPath();
    ctx.moveTo(32, 373);
    ctx.lineTo(552, 373);
    ctx.moveTo(692, 373);
    ctx.lineTo(1248, 373);
    ctx.stroke();

    // Main North-South dashed lane markings
    ctx.beginPath();
    ctx.moveTo(623, 32);
    ctx.lineTo(623, 304);
    ctx.moveTo(623, 444);
    ctx.lineTo(623, 688);
    ctx.stroke();
    ctx.restore();

    // Faded crosswalk stripes around central intersection
    ctx.fillStyle = "rgba(220, 214, 196, 0.25)";
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(578 + i * 16, 298, 9, 14); // North
      ctx.fillRect(578 + i * 16, 434, 9, 14); // South
      ctx.fillRect(548, 328 + i * 16, 14, 9); // West
      ctx.fillRect(684, 328 + i * 16, 14, 9); // East
    }

    // Asphalt cracks (deterministic)
    ctx.strokeStyle = "rgba(12, 12, 10, 0.55)";
    ctx.lineWidth = 1.6;
    for (const c of world.cracks) {
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      for (const s of c.segs) ctx.lineTo(s.x, s.y);
      ctx.stroke();
    }

    // Road label stencils
    ctx.fillStyle = "rgba(224, 216, 192, 0.18)";
    ctx.font = "700 12px ui-monospace, Consolas, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("OLD HWY-04", 428, 398);
    ctx.fillText("SECTOR BLVD", 1018, 398);
  }

  function drawRubbleAndScorch() {
    for (const sm of world.scorchMarks) {
      const grad = ctx.createRadialGradient(sm.x, sm.y, 4, sm.x, sm.y, sm.r);
      grad.addColorStop(0, "rgba(14, 12, 10, 0.48)");
      grad.addColorStop(1, "rgba(14, 12, 10, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sm.x, sm.y, sm.r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const rb of world.rubble) {
      ctx.save();
      ctx.translate(rb.x, rb.y);
      ctx.rotate(rb.rot);
      ctx.fillStyle = rb.tone;
      ctx.fillRect(-rb.w * 0.5, -rb.h * 0.5, rb.w, rb.h);
      ctx.restore();
    }
  }

  function drawRescueZone() {
    const rz = world.rescueZone;

    // Reinforced concrete apron
    ctx.fillStyle = "#313b33";
    ctx.fillRect(rz.x, rz.y, rz.w, rz.h);

    // Hazard stripe border around landing pad
    ctx.save();
    ctx.strokeStyle = "#52d18a";
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 8]);
    ctx.strokeRect(rz.x + 2, rz.y + 2, rz.w - 4, rz.h - 4);
    ctx.restore();

    // Inner glow pulse when escorting survivors
    const carrying = state.escorts.length > 0;
    const pulse = 0.5 + 0.5 * Math.sin(rz.beaconAngle * 2.5);
    const glowAlpha = carrying ? 0.2 + pulse * 0.18 : 0.1;

    ctx.fillStyle = `rgba(82, 209, 138, ${glowAlpha})`;
    ctx.beginPath();
    ctx.arc(rz.cx, rz.cy, rz.padRadius, 0, Math.PI * 2);
    ctx.fill();

    // Helipad ring
    ctx.strokeStyle = carrying ? "#82f5b3" : "rgba(82, 209, 138, 0.72)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(rz.cx, rz.cy, rz.padRadius - 10, 0, Math.PI * 2);
    ctx.stroke();

    // Sweeping radar/extraction beacon beam
    ctx.save();
    ctx.translate(rz.cx, rz.cy);
    ctx.rotate(rz.beaconAngle);
    const sweep = ctx.createLinearGradient(0, 0, rz.padRadius, 0);
    sweep.addColorStop(0, "rgba(120, 248, 178, 0.34)");
    sweep.addColorStop(1, "rgba(120, 248, 178, 0)");
    ctx.fillStyle = sweep;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, rz.padRadius - 4, -0.35, 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Helipad "H"
    ctx.fillStyle = "#d9ffe8";
    ctx.font = "800 50px ui-monospace, Consolas, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("H", rz.cx, rz.cy + 2);

    // Corner strobe lights
    const strobe = pulse > 0.5 ? "#9affc3" : "#2f7a50";
    const corners = [
      [rz.x + 12, rz.y + 12],
      [rz.x + rz.w - 12, rz.y + 12],
      [rz.x + 12, rz.y + rz.h - 12],
      [rz.x + rz.w - 12, rz.y + rz.h - 12],
    ];
    for (const [cx, cy] of corners) {
      ctx.fillStyle = strobe;
      ctx.beginPath();
      ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Signal flare canister
    ctx.fillStyle = "#d9534f";
    ctx.fillRect(rz.x + 18, rz.y + rz.h - 24, 8, 12);

    // Zone label banner
    ctx.fillStyle = "rgba(14, 24, 18, 0.85)";
    ctx.fillRect(rz.x + 34, rz.y + 10, rz.w - 68, 20);
    ctx.fillStyle = "#8ef2b8";
    ctx.font = "700 11px ui-monospace, Consolas, monospace";
    ctx.fillText(carrying ? "EXTRACT HERE" : "RESCUE ZONE", rz.cx, rz.y + 20);
  }

  function drawDamagedBuildings() {
    for (const b of world.buildings) {
      // Cast shadow on street
      ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
      ctx.fillRect(b.x + 9, b.y + 11, b.w, b.h);

      // Exterior broken wall rim
      ctx.fillStyle = "#2d2a26";
      ctx.fillRect(b.x, b.y, b.w, b.h);

      // Inner roof slab
      ctx.fillStyle = b.roofColor;
      ctx.fillRect(b.x + 6, b.y + 6, b.w - 12, b.h - 12);

      // Subtle concrete roof seam grid
      ctx.strokeStyle = "rgba(0, 0, 0, 0.22)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(b.x + b.w * 0.5, b.y + 6);
      ctx.lineTo(b.x + b.w * 0.5, b.y + b.h - 6);
      ctx.moveTo(b.x + 6, b.y + b.h * 0.5);
      ctx.lineTo(b.x + b.w - 6, b.y + b.h * 0.5);
      ctx.stroke();

      // Broken rooftop HVAC unit / skylight frame
      ctx.fillStyle = "#343532";
      ctx.strokeStyle = "#5c5b55";
      ctx.lineWidth = 1.5;
      ctx.fillRect(b.x + 18, b.y + 18, 28, 20);
      ctx.strokeRect(b.x + 18, b.y + 18, 28, 20);

      // Collapsed corner hole revealing dark rubble & rebar
      const s = b.collapseSize;
      let cx = b.x + b.w - s;
      let cy = b.y + b.h - s;
      if (b.damageCorner === "bl") { cx = b.x; cy = b.y + b.h - s; }
      else if (b.damageCorner === "tr") { cx = b.x + b.w - s; cy = b.y; }
      else if (b.damageCorner === "tl") { cx = b.x; cy = b.y; }

      ctx.fillStyle = "#1f1d1a";
      ctx.fillRect(cx + 3, cy + 3, s - 6, s - 6);
      ctx.fillStyle = "#545047";
      ctx.fillRect(cx + 8, cy + 12, 10, 8);
      ctx.fillRect(cx + s * 0.45, cy + s * 0.5, 11, 7);

      // Exposed rebar lines
      ctx.strokeStyle = "#8a5c3c";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(cx + 4, cy + s * 0.35);
      ctx.lineTo(cx + s - 5, cy + s * 0.25);
      ctx.moveTo(cx + s * 0.3, cy + 5);
      ctx.lineTo(cx + s * 0.42, cy + s - 5);
      ctx.stroke();

      // Building parapet highlight
      ctx.strokeStyle = "#6c675d";
      ctx.lineWidth = 2;
      ctx.strokeRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2);

      // Painted building tag
      ctx.fillStyle = "rgba(232, 226, 208, 0.55)";
      ctx.font = "700 12px ui-monospace, Consolas, monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      ctx.fillText(b.label, b.x + 14, b.y + b.h - 12);
    }
  }

  function drawAbandonedVehicles() {
    for (const v of world.vehicles) {
      ctx.save();
      // Shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.38)";
      ctx.fillRect(v.x + 4, v.y + 5, v.w, v.h);

      let body = "#5e5045";
      if (v.kind === "ambulance") body = "#b9b4a8";
      else if (v.kind === "van") body = "#4c5957";
      else if (v.kind === "wreck") body = "#3b3532";

      ctx.fillStyle = body;
      ctx.strokeStyle = "#22201d";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(v.x, v.y, v.w, v.h, 5);
      ctx.fill();
      ctx.stroke();

      // Cracked windshield & roof detail
      ctx.fillStyle = "#283336";
      if (v.dir === "h") {
        ctx.fillRect(v.x + v.w - 18, v.y + 4, 10, v.h - 8);
        ctx.fillRect(v.x + 10, v.y + 4, 8, v.h - 8);
      } else {
        ctx.fillRect(v.x + 4, v.y + 8, v.w - 8, 10);
        ctx.fillRect(v.x + 4, v.y + v.h - 18, v.w - 8, 8);
      }

      if (v.kind === "ambulance") {
        ctx.fillStyle = "#c94b45";
        ctx.fillRect(v.x + 26, v.y + 10, 14, 4);
        ctx.fillRect(v.x + 31, v.y + 5, 4, 14);
      }

      ctx.restore();
    }
  }

  function drawSurvivorAvatar(x, y, survivor, scale = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    // Jacket / body
    ctx.fillStyle = survivor.jacketColor;
    ctx.strokeStyle = "#181a14";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Head
    ctx.fillStyle = survivor.skinTone;
    ctx.beginPath();
    ctx.arc(0, -1, 5.5, 0, Math.PI * 2);
    ctx.fill();

    // Distinct headwear / hair style
    ctx.fillStyle = survivor.hatColor;
    if (survivor.hatStyle === "beanie") {
      ctx.beginPath();
      ctx.arc(0, -3.5, 5.5, Math.PI, 0);
      ctx.fill();
    } else if (survivor.hatStyle === "cap") {
      ctx.beginPath();
      ctx.arc(0, -3, 5.5, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(0, -4, 7, 2.5);
    } else if (survivor.hatStyle === "goggles") {
      ctx.fillStyle = "#4fb3c8";
      ctx.fillRect(-4.5, -3.5, 4, 2.5);
      ctx.fillRect(0.5, -3.5, 4, 2.5);
    } else if (survivor.hatStyle === "hood") {
      ctx.beginPath();
      ctx.arc(0, -1, 7.2, Math.PI * 0.85, Math.PI * 2.15);
      ctx.strokeStyle = survivor.hatColor;
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawSurvivorSites() {
    for (const site of world.survivorSites) {
      ctx.save();
      ctx.translate(site.x, site.y);

      // Shelter ground mat & canvas tarp
      ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
      ctx.fillRect(-26, -18, 56, 40);

      ctx.fillStyle = site.tarpColor;
      ctx.strokeStyle = "#262c24";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-24, -18, 48, 32, 3);
      ctx.fill();
      ctx.stroke();

      // Warm campfire / lantern circle
      const glow = 0.24 + 0.08 * Math.sin(site.pulse * 2);
      const fire = ctx.createRadialGradient(20, 14, 2, 20, 14, 26);
      fire.addColorStop(0, `rgba(255, 190, 92, ${glow})`);
      fire.addColorStop(1, "rgba(255, 140, 40, 0)");
      ctx.fillStyle = fire;
      ctx.beginPath();
      ctx.arc(20, 14, 26, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#ffae42";
      ctx.beginPath();
      ctx.arc(20, 14, 3.5, 0, Math.PI * 2);
      ctx.fill();

      // Active waiting survivor & pulsing SOS ring + unique food requirement badge
      if (site.active && site.survivor) {
        const ringR = 22 + (site.pulse % 1) * 18;
        const ringAlpha = Math.max(0, 1 - (site.pulse % 1));
        ctx.strokeStyle = `rgba(245, 211, 108, ${ringAlpha * 0.75})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, ringR, 0, Math.PI * 2);
        ctx.stroke();

        const reactScale = site.survivor.reactionTimer > 0
          ? 1 + Math.sin(site.survivor.reactionTimer * 18) * 0.16
          : 1;
        drawSurvivorAvatar(0, 0, site.survivor, reactScale);

        // Name + Dynamic Survivor Status Indicator pill
        const surv = site.survivor;
        const st = getSurvivorStatus(surv);
        const sufficient = surv.fed || surv.foodReceived >= surv.foodRequired;
        const canFeed = state.foodPacks > 0;
        const label = `${surv.name} · ${st.label} (${surv.foodReceived}/${surv.foodRequired})`;

        ctx.fillStyle = "rgba(16, 18, 13, 0.92)";
        ctx.strokeStyle = st.border;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(-62, -36, 124, 16, 3);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = st.color;
        ctx.font = "700 8.5px ui-monospace, Consolas, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, 0, -28);

        // [E] FEED prompt when player is within interaction range
        if (!sufficient && state.mode === GAME_STATE.PLAYING) {
          const dist = Math.hypot(state.player.x - site.x, state.player.y - site.y);
          if (dist <= state.player.radius + 34) {
            ctx.fillStyle = "rgba(16, 18, 13, 0.92)";
            ctx.strokeStyle = canFeed ? "#67c46f" : "#d9534f";
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.roundRect(-30, -54, 60, 15, 3);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = canFeed ? "#d9ffe8" : "#ffb3ad";
            ctx.fillText(canFeed ? "[E] FEED" : "NEED FOOD", 0, -46.5);
          }
        }
      }

      // Shelter name tag
      ctx.fillStyle = "rgba(232, 226, 208, 0.62)";
      ctx.font = "700 9px ui-monospace, Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(site.name, 0, 22);

      ctx.restore();
    }
  }

  function drawRadiationZones() {
    for (const z of world.hazards) {
      const r = z.radius * (1 + Math.sin(z.pulse) * 0.06);
      const grad = ctx.createRadialGradient(z.x, z.y, 4, z.x, z.y, r);
      grad.addColorStop(0, "rgba(154, 194, 52, 0.34)");
      grad.addColorStop(0.7, "rgba(154, 194, 52, 0.14)");
      grad.addColorStop(1, "rgba(154, 194, 52, 0)");

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(z.x, z.y, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = "rgba(182, 218, 82, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = "rgba(214, 238, 128, 0.65)";
      ctx.font = "700 10px ui-monospace, Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("RAD", z.x, z.y);
    }
  }

  function drawNarrowBarriers() {
    if (getActiveLevel().isTraining) return;
    for (const b of world.narrowBarriers) {
      ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
      ctx.fillRect(b.x + 3, b.y + 4, b.w, b.h);
      ctx.fillStyle = "#484a42";
      ctx.strokeStyle = "#7a786c";
      ctx.lineWidth = 2;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = "rgba(226, 160, 63, 0.45)";
      ctx.fillRect(b.x + 4, b.y + 4, b.w - 8, 4);
    }
  }

  function drawMovingObstacles() {
    for (const m of state.movingObstacles) {
      ctx.save();
      ctx.fillStyle = "rgba(0, 0, 0, 0.38)";
      ctx.fillRect(m.x + 4, m.y + 5, m.w, m.h);

      ctx.fillStyle = "#3a352c";
      ctx.strokeStyle = "#e2a03f";
      ctx.lineWidth = 2;
      ctx.fillRect(m.x, m.y, m.w, m.h);
      ctx.strokeRect(m.x, m.y, m.w, m.h);

      // Hazard stripe accent
      ctx.fillStyle = "#e2a03f";
      ctx.fillRect(m.x + 4, m.y + m.h * 0.5 - 2, m.w - 8, 4);
      ctx.restore();
    }
  }

  function drawPickups() {
    const p = state.player;
    const interactRange = p.radius + 32;

    for (const item of state.pickups) {
      if (item.collected) continue;
      // Food objects remain strictly fixed in position (no floating/bobbing)
      const isFood = item.type === "food";
      const bobY = isFood ? 0 : Math.sin(item.bob) * 2.6;
      const alpha = item.life < 4 ? (Math.sin(state.elapsed * 12) > 0 ? 1 : 0.35) : 1;

      const fk = isFood ? (item.foodKind || FOOD_TYPES[0]) : null;
      let color = fk ? fk.color : "#e2a03f";
      let tag = fk ? fk.tag : "F";
      if (item.type === "water") {
        color = "#4fb3c8";
        tag = "W";
      } else if (item.type === "medkit") {
        color = "#67c46f";
        tag = "+";
      }

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(item.x, item.y + bobY);

      ctx.fillStyle = `${color}30`;
      ctx.beginPath();
      ctx.arc(0, 0, item.radius + 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#191d16";
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-13, -11, 26, 22, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.font = isFood ? "800 9px ui-monospace, Consolas, monospace" : "800 12px ui-monospace, Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(tag, 0, 1);

      // Interaction prompt when player is near a fixed food object
      if (isFood && state.mode === GAME_STATE.PLAYING) {
        const dist = Math.hypot(p.x - item.x, p.y - item.y);
        if (dist <= interactRange) {
          ctx.fillStyle = "rgba(16, 18, 13, 0.92)";
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(-34, -32, 68, 16, 3);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = "#f5e9c8";
          ctx.font = "700 9px ui-monospace, Consolas, monospace";
          ctx.fillText("[E] COLLECT", 0, -24);
        }
      }

      ctx.restore();
    }
  }

  function drawNotifications() {
    for (const n of state.notifications) {
      const alpha = Math.max(0, Math.min(1, n.life / (n.maxLife * 0.45)));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = "800 11px ui-monospace, Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(14, 16, 12, 0.85)";
      ctx.fillText(n.text, n.x + 1, n.y + 1);
      ctx.fillStyle = n.color;
      ctx.fillText(n.text, n.x, n.y);
      ctx.restore();
    }
  }

  function drawEscorts() {
    for (const e of state.escorts) {
      ctx.save();
      ctx.translate(e.x, e.y);

      ctx.fillStyle = "rgba(0, 0, 0, 0.32)";
      ctx.beginPath();
      ctx.ellipse(0, 10, 9, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      drawSurvivorAvatar(0, 0, e.survivor, 0.92);

      ctx.restore();
    }
  }

  function drawPlayer() {
    const p = state.player;
    const blink = p.invulnTimer > 0 && Math.floor(p.invulnTimer * 14) % 2 === 0;
    const isMoving = p.animState !== "idle";

    const stride = isMoving ? Math.sin(p.animTime) : 0;
    const bob = isMoving ? Math.abs(Math.cos(p.animTime)) * 1.8 : Math.sin(p.idleTime * 2.6) * 0.8;
    const breathScale = isMoving ? 1 : 1 + Math.sin(p.idleTime * 2.6) * 0.035;
    const armSwing = isMoving ? stride * 4.5 : Math.sin(p.idleTime * 2.6) * 0.8;
    const footStride = isMoving ? stride * (p.sprinting ? 7.5 : 5.5) : 0;

    ctx.save();
    ctx.translate(p.x, p.y);

    // Subtle flashlight beam
    ctx.save();
    ctx.rotate(p.facing + (isMoving ? 0 : Math.sin(p.idleTime * 1.3) * 0.05));
    const beam = ctx.createRadialGradient(8, 0, 4, 8, 0, 118);
    beam.addColorStop(0, "rgba(244, 232, 184, 0.16)");
    beam.addColorStop(1, "rgba(244, 232, 184, 0)");
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 118, -0.45, 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    if (blink) ctx.globalAlpha = 0.42;

    // Ground shadow (pulses subtly with bob)
    ctx.fillStyle = "rgba(0, 0, 0, 0.36)";
    ctx.beginPath();
    ctx.ellipse(0, 11, 12 - bob * 0.4, 5.5 - bob * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(p.facing);
    ctx.translate(0, -bob * 0.45);
    ctx.scale(breathScale, breathScale);

    // Alternating boots (walking / sprinting stride)
    ctx.fillStyle = "#2b251e";
    ctx.beginPath();
    ctx.ellipse(footStride, -6.5, 5, 3, 0, 0, Math.PI * 2);
    ctx.ellipse(-footStride, 6.5, 5, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    // Arms (counter-swinging with stride)
    ctx.fillStyle = "#b7aa8e";
    ctx.strokeStyle = "#181a14";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-3 - armSwing, -13, 8, 4.5, 2);
    ctx.roundRect(-3 + armSwing, 8.5, 8, 4.5, 2);
    ctx.fill();
    ctx.stroke();

    // Supply pack
    ctx.fillStyle = "#624e35";
    ctx.fillRect(-13, -8, 9, 16);

    // Courier torso/helmet
    ctx.fillStyle = p.sprinting ? "#f2bc5a" : "#ded2b8";
    ctx.strokeStyle = "#181a14";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, p.radius - 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Visor
    ctx.fillStyle = "#2b4d47";
    ctx.beginPath();
    ctx.roundRect(2, -6, 8, 12, 3);
    ctx.fill();

    ctx.restore();
  }

  function drawDrones() {
    for (const d of state.drones) {
      ctx.save();
      ctx.translate(d.x, d.y);

      ctx.save();
      ctx.rotate(d.scanAngle);
      ctx.fillStyle = `rgba(217, 83, 79, ${0.12 + d.alertLevel * 0.18})`;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 88, -0.34, 0.34);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = "rgba(0, 0, 0, 0.34)";
      ctx.beginPath();
      ctx.ellipse(0, 12, 12, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#2c2f2c";
      ctx.strokeStyle = d.alertLevel > 0.2 ? "#ff6859" : "#a94a44";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, d.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = d.alertLevel > 0.2 ? "#ff5b4d" : "#d9534f";
      ctx.beginPath();
      ctx.arc(Math.cos(d.scanAngle) * 4.5, Math.sin(d.scanAngle) * 4.5, 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  function drawParticles() {
    for (const pt of state.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      if (pt.smoke) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(pt.x - pt.size * 0.5, pt.y - pt.size * 0.5, pt.size, pt.size);
      }
      ctx.restore();
    }
  }

  function drawDust() {
    ctx.fillStyle = "#d9d0b4";
    for (const s of state.dust) {
      ctx.globalAlpha = s.alpha;
      ctx.fillRect(s.x, s.y, s.size, s.size);
    }
    ctx.globalAlpha = 1;
  }

  function drawTrainingGuide(w) {
    if (!getActiveLevel().isTraining || state.mode !== GAME_STATE.PLAYING) return;

    let stepText = "STEP 1/3: Move (WASD/Arrows) near a Food Supply and press [E] to collect.";
    let accent = "#e2a03f";

    if (state.survivorsRescued >= 1) {
      stepText = "TRAINING COMPLETE! You collected food, fed a survivor, and reached Rescue.";
      accent = "#52d18a";
    } else if (state.escorts.length > 0) {
      stepText = "STEP 3/3: Escort your survivor into the green RESCUE ZONE helipad!";
      accent = "#8ef2b8";
    } else if (state.rationsCollected >= 1) {
      stepText = "STEP 2/3: Walk to a HUNGRY survivor and press [E] to distribute food.";
      accent = "#f5d36c";
    }

    ctx.save();
    ctx.fillStyle = "rgba(16, 20, 14, 0.88)";
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;
    const boxW = 660;
    const boxX = (w - boxW) * 0.5;
    ctx.beginPath();
    ctx.roundRect(boxX, 34, boxW, 28, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.font = "700 12px ui-monospace, Consolas, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(stepText, w * 0.5, 48);
    ctx.restore();
  }

  function drawPerimeterFrame(w, h) {
    const m = CONFIG.arenaMargin;
    ctx.strokeStyle = "#4d5841";
    ctx.lineWidth = 3;
    ctx.strokeRect(m, m, w - m * 2, h - m * 2);

    ctx.fillStyle = "#141711";
    ctx.fillRect(0, 0, w, m);
    ctx.fillRect(0, h - m, w, m);
    ctx.fillRect(0, 0, m, h);
    ctx.fillRect(w - m, 0, m, h);

    ctx.fillStyle = "rgba(232, 226, 208, 0.45)";
    ctx.font = "700 10px ui-monospace, Consolas, monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(`SECTOR G0166 // ${getActiveLevel().code} ${getActiveLevel().name}`, m + 6, h - m * 0.5);

    ctx.textAlign = "right";
    ctx.fillText(`ESCORTING: ${state.escorts.length}/${CONFIG.player.maxEscort}`, w - m - 6, h - m * 0.5);
  }

  function drawDayProgressBar(w) {
    const m = CONFIG.arenaMargin;
    const progress = Math.min(1, state.dayTimer / CONFIG.dayDuration);
    const barW = w - m * 2;
    ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
    ctx.fillRect(m, m * 0.5 - 2, barW, 4);
    ctx.fillStyle = "#e2a03f";
    ctx.fillRect(m, m * 0.5 - 2, barW * progress, 4);
  }

  // ---------------------------------------------------------------------------
  // 13. MAIN LOOP
  // ---------------------------------------------------------------------------
  let lastTime = performance.now();

  function frame(now) {
    const rawDt = (now - lastTime) / 1000;
    lastTime = now;
    const dt = Math.min(CONFIG.fixedMaxDt, Math.max(0, rawDt));

    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  syncSoundUi();
  resetRun();
  setMode(GAME_STATE.TITLE);
  requestAnimationFrame(frame);
})();
