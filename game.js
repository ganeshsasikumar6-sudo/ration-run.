/**
 * G0166: Ration Run
 * Single-screen HTML5 Canvas survival game starter structure.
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
    arenaMargin: 36,
    gridSize: 64,
    fixedMaxDt: 0.05,
    storageKey: "g0166_ration_run_best_v1",

    dayDuration: 22, // seconds per survival day

    player: {
      radius: 16,
      speed: 245,
      sprintMultiplier: 1.55,
      maxHp: 100,
      maxRation: 100,
      maxStamina: 100,
      rationDrainPerSec: 3.6,
      starvationHpDrainPerSec: 9.0,
      staminaDrainPerSec: 34,
      staminaRegenPerSec: 22,
      invulnDuration: 1.1,
    },

    spawn: {
      pickupIntervalBase: 2.3,
      pickupIntervalMin: 1.1,
      maxPickups: 8,
      maxDronesBase: 3,
      maxDronesCap: 9,
      droneInterval: 11,
      radiationCountBase: 2,
    },
  };

  const GAME_STATE = {
    TITLE: "TITLE",
    PLAYING: "PLAYING",
    PAUSED: "PAUSED",
    GAME_OVER: "GAME_OVER",
  };

  // ---------------------------------------------------------------------------
  // 2. DOM REFERENCES
  // ---------------------------------------------------------------------------
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const ui = {
    hpFill: document.getElementById("hpFill"),
    rationFill: document.getElementById("rationFill"),
    staminaFill: document.getElementById("staminaFill"),
    dayValue: document.getElementById("dayValue"),
    rationCount: document.getElementById("rationCount"),
    scoreValue: document.getElementById("scoreValue"),
    bestValue: document.getElementById("bestValue"),
    statusMessage: document.getElementById("statusMessage"),
    soundBtn: document.getElementById("soundBtn"),
    pauseBtn: document.getElementById("pauseBtn"),

    titleOverlay: document.getElementById("titleOverlay"),
    pauseOverlay: document.getElementById("pauseOverlay"),
    gameOverOverlay: document.getElementById("gameOverOverlay"),

    startBtn: document.getElementById("startBtn"),
    resumeBtn: document.getElementById("resumeBtn"),
    pauseRestartBtn: document.getElementById("pauseRestartBtn"),
    restartBtn: document.getElementById("restartBtn"),

    deathReason: document.getElementById("deathReason"),
    finalScore: document.getElementById("finalScore"),
    finalBest: document.getElementById("finalBest"),
    finalDays: document.getElementById("finalDays"),
    finalRations: document.getElementById("finalRations"),
  };

  // ---------------------------------------------------------------------------
  // 3. OPTIONAL SYNTH AUDIO (Web Audio API, no assets needed)
  // ---------------------------------------------------------------------------
  const audio = {
    ctx: null,
    muted: false,

    unlock() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
    },

    tone({ freq = 440, endFreq = null, duration = 0.12, type = "square", volume = 0.06 }) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
      }
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    },

    pickup() {
      this.tone({ freq: 520, endFreq: 860, duration: 0.11, type: "triangle", volume: 0.09 });
    },

    med() {
      this.tone({ freq: 420, endFreq: 740, duration: 0.16, type: "sine", volume: 0.09 });
    },

    damage() {
      this.tone({ freq: 180, endFreq: 65, duration: 0.2, type: "sawtooth", volume: 0.09 });
    },

    dayUp() {
      this.tone({ freq: 330, endFreq: 660, duration: 0.24, type: "triangle", volume: 0.07 });
    },
  };

  // ---------------------------------------------------------------------------
  // 4. GAME STATE
  // ---------------------------------------------------------------------------
  const state = {
    mode: GAME_STATE.TITLE,
    elapsed: 0,
    day: 1,
    dayTimer: 0,
    score: 0,
    bestScore: loadBestScore(),
    rationsCollected: 0,
    pickupTimer: 0.5,
    droneTimer: CONFIG.spawn.droneInterval,
    shakeTime: 0,
    shakeMagnitude: 0,
    deathReason: "",

    player: createPlayer(),
    pickups: [],
    drones: [],
    obstacles: [],
    hazards: [],
    particles: [],
    dust: createDustField(52),
  };

  const keys = new Set();

  function createPlayer() {
    return {
      x: CONFIG.logicalWidth * 0.5,
      y: CONFIG.logicalHeight * 0.5,
      vx: 0,
      vy: 0,
      facing: 0,
      radius: CONFIG.player.radius,
      hp: CONFIG.player.maxHp,
      ration: CONFIG.player.maxRation,
      stamina: CONFIG.player.maxStamina,
      invulnTimer: 0,
      sprinting: false,
      stepPhase: 0,
    };
  }

  function createDustField(count) {
    const list = [];
    for (let i = 0; i < count; i++) {
      list.push({
        x: Math.random() * CONFIG.logicalWidth,
        y: Math.random() * CONFIG.logicalHeight,
        vx: 14 + Math.random() * 24,
        vy: 4 + Math.random() * 10,
        size: 1 + Math.random() * 2.2,
        alpha: 0.08 + Math.random() * 0.2,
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
      // Ignore storage errors (private browsing / restricted iframe)
    }
  }

  // ---------------------------------------------------------------------------
  // 5. LEVEL GENERATION & ENTITY SPAWNING
  // ---------------------------------------------------------------------------
  function buildArenaObstacles() {
    // Symmetric bunker barricades / supply crates keeping the center open
    return [
      { x: 210, y: 150, w: 112, h: 46, kind: "crate" },
      { x: 958, y: 150, w: 112, h: 46, kind: "crate" },
      { x: 210, y: 524, w: 112, h: 46, kind: "crate" },
      { x: 958, y: 524, w: 112, h: 46, kind: "crate" },
      { x: 564, y: 128, w: 152, h: 36, kind: "barrier" },
      { x: 564, y: 556, w: 152, h: 36, kind: "barrier" },
      { x: 156, y: 318, w: 42, h: 84, kind: "barrier" },
      { x: 1082, y: 318, w: 42, h: 84, kind: "barrier" },
    ];
  }

  function createRadiationZones(count) {
    const zones = [];
    for (let i = 0; i < count; i++) {
      const pos = findSafePoint(72, 220, state.obstacles);
      zones.push({
        x: pos.x,
        y: pos.y,
        radius: 50 + Math.random() * 18,
        pulse: Math.random() * Math.PI * 2,
      });
    }
    return zones;
  }

  function findSafePoint(padding = 28, minPlayerDist = 140, avoidObstacles = state.obstacles) {
    const minX = CONFIG.arenaMargin + padding;
    const maxX = CONFIG.logicalWidth - CONFIG.arenaMargin - padding;
    const minY = CONFIG.arenaMargin + padding;
    const maxY = CONFIG.logicalHeight - CONFIG.arenaMargin - padding;

    for (let attempt = 0; attempt < 40; attempt++) {
      const x = minX + Math.random() * (maxX - minX);
      const y = minY + Math.random() * (maxY - minY);

      if (Math.hypot(x - state.player.x, y - state.player.y) < minPlayerDist) {
        continue;
      }
      if (hitsAnyObstacle(x, y, padding * 0.5, avoidObstacles)) {
        continue;
      }
      return { x, y };
    }

    return {
      x: CONFIG.arenaMargin + 90,
      y: CONFIG.arenaMargin + 90,
    };
  }

  function spawnPickup() {
    if (state.pickups.length >= CONFIG.spawn.maxPickups) return;

    const roll = Math.random();
    let type = "ration";
    if (roll > 0.84) {
      type = "medkit";
    } else if (roll > 0.6) {
      type = "water";
    }

    const pos = findSafePoint(26, 95);
    state.pickups.push({
      type,
      x: pos.x,
      y: pos.y,
      radius: 13,
      bob: Math.random() * Math.PI * 2,
      life: type === "medkit" ? 18 : 22,
    });
  }

  function spawnDrone() {
    const maxDrones = Math.min(
      CONFIG.spawn.maxDronesCap,
      CONFIG.spawn.maxDronesBase + Math.floor((state.day - 1) * 0.8)
    );
    if (state.drones.length >= maxDrones) return;

    const pos = findSafePoint(30, 290);
    const angle = Math.random() * Math.PI * 2;
    const baseSpeed = 92 + state.day * 11 + Math.random() * 28;
    state.drones.push({
      x: pos.x,
      y: pos.y,
      vx: Math.cos(angle) * baseSpeed,
      vy: Math.sin(angle) * baseSpeed,
      speed: baseSpeed,
      radius: 16,
      scanAngle: angle,
      alertLevel: 0,
    });
  }

  function emitParticles(x, y, color, count = 10, speed = 130) {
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
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 6. LIFECYCLE & STATE TRANSITIONS
  // ---------------------------------------------------------------------------
  function resetRun() {
    state.elapsed = 0;
    state.day = 1;
    state.dayTimer = 0;
    state.score = 0;
    state.rationsCollected = 0;
    state.pickupTimer = 0.4;
    state.droneTimer = CONFIG.spawn.droneInterval;
    state.shakeTime = 0;
    state.deathReason = "";

    state.player = createPlayer();
    state.obstacles = buildArenaObstacles();
    state.hazards = createRadiationZones(CONFIG.spawn.radiationCountBase);
    state.pickups = [];
    state.drones = [];
    state.particles = [];

    // Seed initial supplies & threats so the single screen feels alive immediately
    for (let i = 0; i < 4; i++) spawnPickup();
    for (let i = 0; i < 2; i++) spawnDrone();

    syncHud();
  }

  function startRun() {
    audio.unlock();
    resetRun();
    setMode(GAME_STATE.PLAYING);
    setStatus("ACTIVE — Gather rations and avoid patrol drones.");
    canvas.focus();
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
    ui.finalBest.textContent = String(state.bestScore);
    ui.finalDays.textContent = String(state.day);
    ui.finalRations.textContent = String(state.rationsCollected);

    setMode(GAME_STATE.GAME_OVER);
    setStatus("TERMINATED — Press R or DEPLOY AGAIN for a new run.");
  }

  function setMode(nextMode) {
    state.mode = nextMode;
    ui.titleOverlay.classList.toggle("hidden", nextMode !== GAME_STATE.TITLE);
    ui.pauseOverlay.classList.toggle("hidden", nextMode !== GAME_STATE.PAUSED);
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
    ui.dayValue.textContent = String(state.day).padStart(2, "0");
    ui.rationCount.textContent = String(state.rationsCollected);
    ui.scoreValue.textContent = String(Math.floor(state.score)).padStart(4, "0");
    ui.bestValue.textContent = String(state.bestScore).padStart(4, "0");
  }

  // ---------------------------------------------------------------------------
  // 7. INPUT HANDLING
  // ---------------------------------------------------------------------------
  const BLOCKED_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"]);

  window.addEventListener("keydown", (e) => {
    if (BLOCKED_KEYS.has(e.code)) {
      e.preventDefault();
    }

    const code = e.code;
    keys.add(code);

    if (e.repeat) return;

    if (code === "KeyM") {
      toggleMute();
      return;
    }

    if (code === "KeyP" || code === "Escape") {
      if (state.mode === GAME_STATE.PLAYING || state.mode === GAME_STATE.PAUSED) {
        togglePause();
      }
      return;
    }

    if (code === "Space" || code === "Enter") {
      if (state.mode === GAME_STATE.TITLE || state.mode === GAME_STATE.GAME_OVER) {
        startRun();
      }
      return;
    }

    if (code === "KeyR" && (state.mode === GAME_STATE.GAME_OVER || state.mode === GAME_STATE.PAUSED)) {
      startRun();
    }
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
  });

  window.addEventListener("blur", () => {
    keys.clear();
  });

  function toggleMute() {
    audio.muted = !audio.muted;
    ui.soundBtn.classList.toggle("muted", audio.muted);
    ui.soundBtn.textContent = audio.muted ? "OFF" : "SFX";
  }

  ui.startBtn.addEventListener("click", startRun);
  ui.resumeBtn.addEventListener("click", togglePause);
  ui.pauseRestartBtn.addEventListener("click", startRun);
  ui.restartBtn.addEventListener("click", startRun);
  ui.pauseBtn.addEventListener("click", togglePause);
  ui.soundBtn.addEventListener("click", toggleMute);

  // ---------------------------------------------------------------------------
  // 8. COLLISION HELPERS
  // ---------------------------------------------------------------------------
  function circleIntersectsRect(cx, cy, cr, rect) {
    const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
    const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy < cr * cr;
  }

  function hitsAnyObstacle(cx, cy, cr, obstacles = state.obstacles) {
    for (const obs of obstacles) {
      if (circleIntersectsRect(cx, cy, cr, obs)) return true;
    }
    return false;
  }

  function resolveCircleObstacle(entity, obs) {
    const closestX = Math.max(obs.x, Math.min(entity.x, obs.x + obs.w));
    const closestY = Math.max(obs.y, Math.min(entity.y, obs.y + obs.h));
    let dx = entity.x - closestX;
    let dy = entity.y - closestY;
    const distSq = dx * dx + dy * dy;

    if (distSq >= entity.radius * entity.radius) return false;

    const dist = Math.sqrt(distSq);
    if (dist > 0.0001) {
      const overlap = entity.radius - dist;
      entity.x += (dx / dist) * overlap;
      entity.y += (dy / dist) * overlap;
    } else {
      // Fallback push out along shallowest axis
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
  // 9. UPDATE LOOP
  // ---------------------------------------------------------------------------
  function updateDust(dt) {
    for (const speck of state.dust) {
      speck.x += speck.vx * dt;
      speck.y += speck.vy * dt;
      if (speck.x > CONFIG.logicalWidth + 4) speck.x = -4;
      if (speck.y > CONFIG.logicalHeight + 4) speck.y = -4;
    }
  }

  function update(dt) {
    updateDust(dt);

    if (state.mode !== GAME_STATE.PLAYING) {
      // Gentle ambient animation on title/pause/game-over
      for (const z of state.hazards) z.pulse += dt * 1.8;
      for (const p of state.pickups) p.bob += dt * 3;
      return;
    }

    state.elapsed += dt;
    state.score += dt * (4 + state.day);

    // Day progression
    state.dayTimer += dt;
    if (state.dayTimer >= CONFIG.dayDuration) {
      state.dayTimer -= CONFIG.dayDuration;
      state.day += 1;
      state.score += 100;
      audio.dayUp();
      spawnDrone();
      setStatus(`DAY ${String(state.day).padStart(2, "0")} — Drone patrol density increased.`);
    }

    // Screen shake decay
    if (state.shakeTime > 0) {
      state.shakeTime = Math.max(0, state.shakeTime - dt);
    }

    updatePlayer(dt);
    updateSpawners(dt);
    updatePickups(dt);
    updateHazards(dt);
    updateDrones(dt);
    updateParticles(dt);

    if (state.player.hp <= 0) {
      const reason =
        state.player.ration <= 0
          ? "Collapsed from starvation in sector G0166."
          : "Eliminated by patrol systems in sector G0166.";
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
      p.facing = Math.atan2(iy, ix);
    }

    const wantsSprint = keys.has("ShiftLeft") || keys.has("ShiftRight");
    p.sprinting = moving && wantsSprint && p.stamina > 2;

    const speed = CONFIG.player.speed * (p.sprinting ? CONFIG.player.sprintMultiplier : 1);
    p.vx = ix * speed;
    p.vy = iy * speed;
    p.x += p.vx * dt;
    p.y += p.vy * dt;

    if (moving) {
      p.stepPhase += dt * (p.sprinting ? 14 : 9);
    }

    if (p.sprinting) {
      p.stamina = Math.max(0, p.stamina - CONFIG.player.staminaDrainPerSec * dt);
    } else {
      p.stamina = Math.min(CONFIG.player.maxStamina, p.stamina + CONFIG.player.staminaRegenPerSec * dt);
    }

    // Ration drain scales gently with day
    const drainScale = 1 + (state.day - 1) * 0.08;
    p.ration = Math.max(0, p.ration - CONFIG.player.rationDrainPerSec * drainScale * dt);
    if (p.ration <= 0) {
      p.hp = Math.max(0, p.hp - CONFIG.player.starvationHpDrainPerSec * dt);
    }

    if (p.invulnTimer > 0) {
      p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    }

    clampToArena(p);
    for (const obs of state.obstacles) {
      resolveCircleObstacle(p, obs);
    }
  }

  function updateSpawners(dt) {
    state.pickupTimer -= dt;
    if (state.pickupTimer <= 0) {
      spawnPickup();
      const next = Math.max(
        CONFIG.spawn.pickupIntervalMin,
        CONFIG.spawn.pickupIntervalBase - (state.day - 1) * 0.14
      );
      state.pickupTimer = next;
    }

    state.droneTimer -= dt;
    if (state.droneTimer <= 0) {
      spawnDrone();
      state.droneTimer = CONFIG.spawn.droneInterval;
    }
  }

  function updatePickups(dt) {
    const p = state.player;
    for (let i = state.pickups.length - 1; i >= 0; i--) {
      const item = state.pickups[i];
      item.bob += dt * 3.6;
      item.life -= dt;

      if (item.life <= 0) {
        state.pickups.splice(i, 1);
        continue;
      }

      const dist = Math.hypot(p.x - item.x, p.y - item.y);
      if (dist <= p.radius + item.radius + 4) {
        if (item.type === "ration") {
          p.ration = Math.min(CONFIG.player.maxRation, p.ration + 28);
          state.rationsCollected += 1;
          state.score += 75;
          emitParticles(item.x, item.y, "#e2a03f", 12, 130);
          audio.pickup();
          setStatus("Ration pack secured (+28 RAT, +75 SCORE).");
        } else if (item.type === "water") {
          p.ration = Math.min(CONFIG.player.maxRation, p.ration + 16);
          p.stamina = Math.min(CONFIG.player.maxStamina, p.stamina + 45);
          state.score += 45;
          emitParticles(item.x, item.y, "#4fb3c8", 12, 130);
          audio.pickup();
          setStatus("Water canteen collected (+16 RAT, +45 STM).");
        } else {
          p.hp = Math.min(CONFIG.player.maxHp, p.hp + 28);
          state.score += 60;
          emitParticles(item.x, item.y, "#67c46f", 14, 140);
          audio.med();
          setStatus("Medkit applied (+28 HP).");
        }
        state.pickups.splice(i, 1);
      }
    }
  }

  function updateHazards(dt) {
    const p = state.player;
    for (const zone of state.hazards) {
      zone.pulse += dt * 2.4;
      const dist = Math.hypot(p.x - zone.x, p.y - zone.y);
      if (dist < zone.radius + p.radius * 0.4) {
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
      const dist = Math.hypot(dx, dy);

      // Gentle tracking when the player enters the drone's scanner range
      const detectRange = 240;
      if (dist < detectRange && dist > 1) {
        d.alertLevel = Math.min(1, d.alertLevel + dt * 2.5);
        const targetVx = (dx / dist) * (d.speed * 1.18);
        const targetVy = (dy / dist) * (d.speed * 1.18);
        const steer = 2.0 * dt;
        d.vx += (targetVx - d.vx) * steer;
        d.vy += (targetVy - d.vy) * steer;
      } else {
        d.alertLevel = Math.max(0, d.alertLevel - dt * 1.5);
      }

      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.scanAngle = Math.atan2(d.vy, d.vx);

      const bounds = clampToArena(d);
      if (bounds.bouncedX) d.vx *= -1;
      if (bounds.bouncedY) d.vy *= -1;

      for (const obs of state.obstacles) {
        if (resolveCircleObstacle(d, obs)) {
          // Deflect away from obstacle normal roughly by reversing primary axis
          const cx = obs.x + obs.w * 0.5;
          const cy = obs.y + obs.h * 0.5;
          const nx = d.x - cx;
          const ny = d.y - cy;
          if (Math.abs(nx / obs.w) > Math.abs(ny / obs.h)) d.vx = Math.sign(nx || 1) * Math.abs(d.vx);
          else d.vy = Math.sign(ny || 1) * Math.abs(d.vy);
        }
      }

      // Drone hit check
      if (p.invulnTimer <= 0 && dist < p.radius + d.radius - 2) {
        p.hp = Math.max(0, p.hp - 24);
        p.invulnTimer = CONFIG.player.invulnDuration;
        state.shakeTime = 0.28;
        state.shakeMagnitude = 8;
        emitParticles(p.x, p.y, "#d9534f", 16, 170);
        audio.damage();
        setStatus("WARNING — Patrol drone strike (-24 HP).");
      }
    }
  }

  function updateParticles(dt) {
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.94;
      pt.vy *= 0.94;
      pt.life -= dt;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }
  }

  // ---------------------------------------------------------------------------
  // 10. RENDERING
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

    drawBackground(w, h);
    drawRadiationZones();
    drawObstacles();
    drawPickups();
    drawPlayer();
    drawDrones();
    drawParticles();
    drawDust();
    drawDayProgressBar(w);

    ctx.restore();
  }

  function drawBackground(w, h) {
    // Wasteland bunker floor
    ctx.fillStyle = "#20251c";
    ctx.fillRect(0, 0, w, h);

    // Outer perimeter border zone
    const m = CONFIG.arenaMargin;
    ctx.fillStyle = "#161a13";
    ctx.fillRect(0, 0, w, m);
    ctx.fillRect(0, h - m, w, m);
    ctx.fillRect(0, 0, m, h);
    ctx.fillRect(w - m, 0, m, h);

    // Subtle tactical grid inside arena
    ctx.strokeStyle = "rgba(130, 146, 108, 0.08)";
    ctx.lineWidth = 1;
    for (let x = m; x <= w - m; x += CONFIG.gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, m);
      ctx.lineTo(x, h - m);
      ctx.stroke();
    }
    for (let y = m; y <= h - m; y += CONFIG.gridSize) {
      ctx.beginPath();
      ctx.moveTo(m, y);
      ctx.lineTo(w - m, y);
      ctx.stroke();
    }

    // Center sector stencil watermark
    ctx.save();
    ctx.strokeStyle = "rgba(226, 160, 63, 0.08)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, 92, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(232, 226, 208, 0.06)";
    ctx.font = "700 42px ui-monospace, Consolas, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("G0166", w * 0.5, h * 0.5);
    ctx.restore();

    // Arena caution frame
    ctx.strokeStyle = "#4d5841";
    ctx.lineWidth = 3;
    ctx.strokeRect(m, m, w - m * 2, h - m * 2);

    // Corner hazard stripes
    ctx.strokeStyle = "rgba(226, 160, 63, 0.45)";
    ctx.lineWidth = 3;
    const corner = 24;
    const corners = [
      [m, m, 1, 1],
      [w - m, m, -1, 1],
      [m, h - m, 1, -1],
      [w - m, h - m, -1, -1],
    ];
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + dy * corner);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + dx * corner, cy);
      ctx.stroke();
    }
  }

  function drawRadiationZones() {
    for (const z of state.hazards) {
      const pulseScale = 1 + Math.sin(z.pulse) * 0.06;
      const r = z.radius * pulseScale;

      const grad = ctx.createRadialGradient(z.x, z.y, 4, z.x, z.y, r);
      grad.addColorStop(0, "rgba(148, 178, 56, 0.30)");
      grad.addColorStop(0.72, "rgba(148, 178, 56, 0.14)");
      grad.addColorStop(1, "rgba(148, 178, 56, 0)");

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(z.x, z.y, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.setLineDash([7, 7]);
      ctx.strokeStyle = "rgba(176, 206, 74, 0.38)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = "rgba(210, 232, 126, 0.55)";
      ctx.font = "700 10px ui-monospace, Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("RAD", z.x, z.y);
    }
  }

  function drawObstacles() {
    for (const obs of state.obstacles) {
      // Ground drop shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.34)";
      ctx.fillRect(obs.x + 5, obs.y + 6, obs.w, obs.h);

      // Main hull
      ctx.fillStyle = obs.kind === "crate" ? "#3b4231" : "#343930";
      ctx.fillRect(obs.x, obs.y, obs.w, obs.h);

      // Inner bevel
      ctx.strokeStyle = obs.kind === "crate" ? "#6d7857" : "#5a6352";
      ctx.lineWidth = 2;
      ctx.strokeRect(obs.x + 1, obs.y + 1, obs.w - 2, obs.h - 2);

      if (obs.kind === "crate") {
        ctx.strokeStyle = "rgba(226, 160, 63, 0.25)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(obs.x + 10, obs.y + 10);
        ctx.lineTo(obs.x + obs.w - 10, obs.y + obs.h - 10);
        ctx.moveTo(obs.x + obs.w - 10, obs.y + 10);
        ctx.lineTo(obs.x + 10, obs.y + obs.h - 10);
        ctx.stroke();
      } else {
        ctx.fillStyle = "rgba(226, 160, 63, 0.28)";
        ctx.fillRect(obs.x + 6, obs.y + obs.h * 0.5 - 2, obs.w - 12, 4);
      }
    }
  }

  function drawPickups() {
    for (const item of state.pickups) {
      const bobY = Math.sin(item.bob) * 3;
      const alpha = item.life < 4 ? (Math.sin(item.bob * 5) > 0 ? 1 : 0.35) : 1;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(item.x, item.y + bobY);

      // Soft beacon ring
      let color = "#e2a03f";
      let label = "R";
      if (item.type === "water") {
        color = "#4fb3c8";
        label = "W";
      } else if (item.type === "medkit") {
        color = "#67c46f";
        label = "+";
      }

      ctx.fillStyle = `${color}28`;
      ctx.beginPath();
      ctx.arc(0, 0, item.radius + 7, 0, Math.PI * 2);
      ctx.fill();

      // Pickup box
      ctx.fillStyle = "#1a1e16";
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-11, -11, 22, 22, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.font = "700 13px ui-monospace, Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, 0, 1);

      ctx.restore();
    }
  }

  function drawPlayer() {
    const p = state.player;
    const blink = p.invulnTimer > 0 && Math.floor(p.invulnTimer * 14) % 2 === 0;

    ctx.save();
    ctx.translate(p.x, p.y);

    // Subtle flashlight cone in facing direction
    ctx.save();
    ctx.rotate(p.facing);
    const beam = ctx.createRadialGradient(8, 0, 4, 8, 0, 120);
    beam.addColorStop(0, "rgba(240, 224, 170, 0.14)");
    beam.addColorStop(1, "rgba(240, 224, 170, 0)");
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 120, -0.45, 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    if (blink) ctx.globalAlpha = 0.42;

    // Ground shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
    ctx.beginPath();
    ctx.ellipse(0, 12, 13, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Survival backpack + courier suit
    ctx.rotate(p.facing);
    ctx.fillStyle = "#5c4a32";
    ctx.fillRect(-15, -9, 10, 18);

    ctx.fillStyle = p.sprinting ? "#f0ba59" : "#d9cbb0";
    ctx.strokeStyle = "#191c15";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, p.radius - 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Helmet visor
    ctx.fillStyle = "#2b4d47";
    ctx.beginPath();
    ctx.roundRect(3, -7, 9, 14, 4);
    ctx.fill();

    ctx.restore();
  }

  function drawDrones() {
    for (const d of state.drones) {
      ctx.save();
      ctx.translate(d.x, d.y);

      // Scanner wedge
      ctx.save();
      ctx.rotate(d.scanAngle);
      const coneAlpha = 0.12 + d.alertLevel * 0.18;
      ctx.fillStyle = `rgba(217, 83, 79, ${coneAlpha})`;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 96, -0.35, 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.32)";
      ctx.beginPath();
      ctx.ellipse(0, 14, 14, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Chassis
      ctx.fillStyle = "#2c2f2c";
      ctx.strokeStyle = d.alertLevel > 0.2 ? "#ff6859" : "#a94a44";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, d.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner glowing optical eye
      ctx.fillStyle = d.alertLevel > 0.2 ? "#ff5b4d" : "#d9534f";
      ctx.beginPath();
      ctx.arc(Math.cos(d.scanAngle) * 5, Math.sin(d.scanAngle) * 5, 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  function drawParticles() {
    for (const pt of state.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - pt.size * 0.5, pt.y - pt.size * 0.5, pt.size, pt.size);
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

  function drawDayProgressBar(w) {
    const m = CONFIG.arenaMargin;
    const progress = Math.min(1, state.dayTimer / CONFIG.dayDuration);
    const barW = w - m * 2;
    ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
    ctx.fillRect(m, m - 10, barW, 4);
    ctx.fillStyle = "#e2a03f";
    ctx.fillRect(m, m - 10, barW * progress, 4);
  }

  // ---------------------------------------------------------------------------
  // 11. MAIN LOOP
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

  // Boot into title screen with a populated live background canvas
  resetRun();
  setMode(GAME_STATE.TITLE);
  requestAnimationFrame(frame);
})();
