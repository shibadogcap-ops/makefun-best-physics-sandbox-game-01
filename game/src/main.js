// TOPPLEWORKS — boot, fixed-timestep game loop, HUD, toolbar, overlays.
// ?shot=cover|bridge|tower|title&seed=N builds a deterministic scene,
// pre-rolls the simulation, and skips the title screen for screenshots.

import { WORLD, TOOLS } from './config.js';
import { World } from './physics.js';
import { buildStarterScene, countParts } from './world.js';
import {
  CHALLENGE_LIST,
  setupChallenge,
  updateChallenge,
  challengeHint,
} from './challenges.js';
import { ParticleSystem } from './particles.js';
import { SoundBank } from './audio.js';
import { Input } from './input.js';
import { Toolbelt } from './tools.js';
import {
  drawBackground,
  drawGrid,
  drawBody,
  drawJoint,
  drawGhost,
  drawAimLine,
} from './render.js';
import { applyShot, SHOT_NAMES } from './shots.js';
import { mulberry32 } from './random.js';

const SHOT_PREROLL_TICKS = 90;
const IMPACT_DROP = 130; // px/s of sudden speed loss that counts as a hit
const IMPACT_MIN_PREV = 170;
const IMPACT_COOLDOWN = 0.12;

const TOOL_ICONS = {
  ball: '●',
  crate: '▣',
  plank: '▬',
  beam: '═',
  wheel: '◎',
  spring: '∿',
  rope: '⟋',
  weld: '✚',
  grab: '✥',
  delete: '✕',
  wrecking: '⬤',
  quake: '✱',
};

const el = (id) => document.getElementById(id);

function h(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// ---------- Game state ----------

const gameState = {
  mode: 'title', // 'title' | 'play'
  challenge: null,
  shotLabel: null,
  shotHint: null,
  seed: 1,
};

const bestScores = {}; // challengeId -> { score, stars } (memory only)

// ---------- Boot ----------

function boot() {
  const canvas = el('game');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2d canvas context unavailable');

  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  const seed = Math.abs(parseInt(params.get('seed') ?? '1', 10)) || 1;
  gameState.seed = seed;

  const world = new World({ seed });
  const particles = new ParticleSystem(seed);
  const sounds = new SoundBank();
  const input = new Input(canvas);
  const toolbelt = new Toolbelt(world, particles, sounds, handleToolEvent);

  window.__TOPPLEWORKS__ = { world, state: gameState };

  // ---------- DOM wiring ----------

  const toolbarEl = el('toolbar');
  const pickerEl = el('challenge-picker');
  const scoreEl = el('score-value');
  const starsEl = el('stars-value');
  const muteBtn = el('mute-button');
  const helpBtn = el('help-button');
  const helpOverlay = el('help-overlay');
  const helpClose = el('help-close');
  const helpChallenges = el('help-challenges');
  const titleOverlay = el('title-overlay');
  const playBtn = el('play-button');
  const titleGrid = el('title-challenges');
  const topbarButtons = el('topbar-buttons');

  // Result card overlay (created here; index.html stays untouched).
  const resultOverlay = h('div', 'overlay');
  resultOverlay.id = 'result-overlay';
  resultOverlay.hidden = true;
  const resultCard = h('div', 'overlay-card');
  const resultTitle = h('h2');
  const resultScore = h('p');
  const resultStars = h('p');
  resultStars.style.fontSize = '26px';
  resultStars.style.color = '#e8a33d';
  resultStars.style.letterSpacing = '4px';
  const resultBest = h('p');
  const resultButtons = h('div', 'title-buttons');
  const againBtn = h('button', 'primary', 'Play again');
  const freeBtn = h('button', null, 'Free play');
  resultButtons.append(againBtn, freeBtn);
  resultCard.append(resultTitle, resultScore, resultStars, resultBest, resultButtons);
  resultOverlay.appendChild(resultCard);
  document.body.appendChild(resultOverlay);

  // Extra top-bar controls: pause, slow-mo, gravity.
  const pauseBtn = h('button', null, 'Pause');
  pauseBtn.type = 'button';
  pauseBtn.title = 'Pause (Space / P)';
  const slowBtn = h('button', null, 'Slow-mo: Off');
  slowBtn.type = 'button';
  slowBtn.title = 'Slow motion (L)';
  const gravBtn = h('button', null, toolbelt.getGravityLabel());
  gravBtn.type = 'button';
  gravBtn.title = 'Cycle gravity (G)';
  topbarButtons.append(pauseBtn, slowBtn, gravBtn);

  // ---------- Toolbar ----------

  const toolButtons = TOOLS.map((tool) => {
    const btn = h('button', 'tool-button');
    btn.type = 'button';
    btn.dataset.tool = tool.id;
    btn.append(
      h('span', 'tool-icon', TOOL_ICONS[tool.id] || '•'),
      h('span', null, tool.label),
      h('span', 'tool-hotkey', tool.hotkey)
    );
    btn.addEventListener('click', () => {
      sounds.resume();
      sounds.click();
      toolbelt.setTool(tool.id);
    });
    toolbarEl.appendChild(btn);
    return btn;
  });

  function refreshToolbar() {
    for (const btn of toolButtons) {
      btn.classList.toggle('active', btn.dataset.tool === toolbelt.activeTool);
    }
  }

  // ---------- Challenge picker / title cards / help ----------

  const pickerOptions = [];
  const sandboxOption = new Option('Sandbox — Free Play', '');
  pickerEl.appendChild(sandboxOption);
  pickerOptions.push({ el: sandboxOption, id: null });
  for (const c of CHALLENGE_LIST) {
    const opt = new Option(c.title, c.id);
    pickerEl.appendChild(opt);
    pickerOptions.push({ el: opt, id: c.id });
  }
  pickerEl.addEventListener('change', () => {
    sounds.resume();
    if (pickerEl.value) startChallenge(pickerEl.value);
    else startSandbox();
  });

  const titleCards = [];
  for (const c of CHALLENGE_LIST) {
    const card = h('button', 'challenge-card');
    card.type = 'button';
    card.append(
      h('strong', null, c.title),
      h('span', null, c.blurb),
      h('span', 'challenge-stars')
    );
    card.addEventListener('click', () => {
      sounds.resume();
      startChallenge(c.id);
    });
    titleGrid.appendChild(card);
    titleCards.push({ el: card, id: c.id });
  }

  for (const c of CHALLENGE_LIST) {
    const li = h('li');
    li.append(h('strong', null, c.title + ': '), document.createTextNode(c.goal));
    helpChallenges.appendChild(li);
  }

  function bestStarsText(id) {
    const best = bestScores[id];
    const stars = best ? best.stars : 0;
    return '★'.repeat(stars) + '☆'.repeat(Math.max(0, 3 - stars));
  }

  function refreshChallengeMeta() {
    for (const { el: opt, id } of pickerOptions) {
      if (!id) continue;
      const c = CHALLENGE_LIST.find((ch) => ch.id === id);
      const best = bestScores[id];
      opt.textContent = c.title + (best && best.stars ? ' ' + '★'.repeat(best.stars) : '');
    }
    for (const { el: card, id } of titleCards) {
      const starsEl = card.querySelector('.challenge-stars');
      if (starsEl) starsEl.textContent = bestStarsText(id);
    }
  }
  refreshChallengeMeta();

  // ---------- Buttons ----------

  function syncMuteLabel() {
    muteBtn.textContent = sounds.muted ? 'Sound: Off' : 'Sound: On';
  }
  muteBtn.addEventListener('click', () => {
    sounds.resume();
    sounds.setMuted(!sounds.muted);
    syncMuteLabel();
    sounds.click();
  });
  syncMuteLabel();

  playBtn.addEventListener('click', () => {
    sounds.resume();
    startSandbox();
  });

  helpBtn.addEventListener('click', () => toggleHelp());
  helpClose.addEventListener('click', () => toggleHelp(false));

  pauseBtn.addEventListener('click', () => {
    sounds.resume();
    toolbelt.paused = !toolbelt.paused;
    sounds.click();
  });
  slowBtn.addEventListener('click', () => {
    sounds.resume();
    toolbelt.slowMo = !toolbelt.slowMo;
    sounds.click();
  });
  gravBtn.addEventListener('click', () => {
    sounds.resume();
    toolbelt.cycleGravity();
  });

  againBtn.addEventListener('click', () => {
    resultOverlay.hidden = true;
    if (gameState.challenge) startChallenge(gameState.challenge.id);
  });
  freeBtn.addEventListener('click', () => {
    resultOverlay.hidden = true;
    startSandbox();
  });

  canvas.addEventListener('pointerdown', () => sounds.resume());
  // Keep drags alive when the pointer leaves the canvas.
  window.addEventListener('pointermove', (e) => input.onMouseMove(e));
  window.addEventListener('pointerup', (e) => input.onMouseUp(e));

  // ---------- Scene management ----------

  function hideOverlays() {
    titleOverlay.hidden = true;
    helpOverlay.hidden = true;
    resultOverlay.hidden = true;
  }

  function startSandbox() {
    world.clear();
    particles.clear();
    buildStarterScene(world, mulberry32(gameState.seed));
    gameState.mode = 'play';
    gameState.challenge = null;
    gameState.shotLabel = null;
    gameState.shotHint = null;
    toolbelt.challengeState = null;
    toolbelt.paused = false;
    toolbelt.slowMo = false;
    hideOverlays();
    pickerEl.value = '';
    acc = 0;
  }

  function startChallenge(id) {
    const cs = setupChallenge(world, id);
    if (!cs) {
      startSandbox();
      return;
    }
    gameState.mode = 'play';
    gameState.challenge = cs;
    gameState.shotLabel = null;
    gameState.shotHint = null;
    toolbelt.challengeState = cs;
    toolbelt.paused = false;
    toolbelt.slowMo = false;
    particles.clear();
    hideOverlays();
    pickerEl.value = id;
    acc = 0;
  }

  // ---------- Simulation ----------

  function handleBreaks() {
    for (const ev of world.breakEvents) {
      const j = ev.joint;
      if (!j || !j.bodyA || !j.bodyB) continue;
      const x = (j.bodyA.pos.x + j.bodyB.pos.x) / 2;
      const y = (j.bodyA.pos.y + j.bodyB.pos.y) / 2;
      sounds.snap();
      particles.spawnSparks(x, y, 10);
      particles.spawnDebris(x, y, '#8a8078', 8);
    }
  }

  function detectImpacts() {
    const now = world.time;
    for (const b of world.bodies) {
      if (b.isStatic || b.sleeping) {
        prevSpeeds.set(b, 0);
        continue;
      }
      const speed = Math.hypot(b.vel.x, b.vel.y);
      const prev = prevSpeeds.get(b) || 0;
      prevSpeeds.set(b, speed);
      const drop = prev - speed;
      if (drop > IMPACT_DROP && prev > IMPACT_MIN_PREV) {
        const lastHit = impactCooldown.get(b) || -Infinity;
        if (now - lastHit > IMPACT_COOLDOWN) {
          impactCooldown.set(b, now);
          sounds.thud(Math.min(1, (drop - IMPACT_DROP) / 500));
          // Rings are reserved for genuinely hard hits — settling rubble
          // and tiny taps only get a thud, never an expanding ring.
          if (drop > IMPACT_DROP * 3.5 && prev > IMPACT_MIN_PREV * 2) {
            particles.spawnDust(b.pos.x, b.pos.y, 6);
            particles.spawnRing(b.pos.x, b.pos.y);
          }
        }
      }
    }
  }

  function simulateTick(dt) {
    world.step(dt);
    handleBreaks();
    detectImpacts();
    toolbelt.update(dt);
    particles.update(dt);
    const cs = gameState.challenge;
    if (cs && cs.status === 'playing') {
      updateChallenge(world, cs, dt);
      if (cs.status !== 'playing') onChallengeEnd();
    }
  }

  // ---------- Challenge result ----------

  function onChallengeEnd() {
    const cs = gameState.challenge;
    if (!cs) return;
    const won = cs.status === 'won';
    if (won) {
      sounds.chime(cs.stars || 1);
      const best = bestScores[cs.id];
      if (!best || cs.score > best.score || cs.stars > best.stars) {
        bestScores[cs.id] = { score: cs.score, stars: cs.stars };
        refreshChallengeMeta();
      }
    } else {
      sounds.thud(0.4);
    }
    resultTitle.textContent = won ? 'Challenge Complete!' : 'Challenge Failed';
    resultScore.textContent = won
      ? `Score ${cs.score}`
      : 'The goal was not reached — tweak the build and try again.';
    resultStars.textContent = '★'.repeat(cs.stars) + '☆'.repeat(Math.max(0, 3 - cs.stars));
    const best = bestScores[cs.id];
    resultBest.textContent = best
      ? `Best: ${best.score} ${'★'.repeat(best.stars)}`
      : '';
    resultOverlay.hidden = false;
  }

  // ---------- Toolbelt events ----------

  function handleToolEvent(name) {
    if (name === 'muted') {
      syncMuteLabel();
    } else if (name === 'cleared' && gameState.challenge) {
      startChallenge(gameState.challenge.id);
    }
  }

  // ---------- Input polling ----------

  function interactive() {
    return (
      gameState.mode === 'play' &&
      titleOverlay.hidden &&
      helpOverlay.hidden &&
      resultOverlay.hidden
    );
  }

  function toggleHelp(force) {
    const show = force === undefined ? helpOverlay.hidden : force;
    helpOverlay.hidden = !show;
    if (show) sounds.resume();
  }

  let prevAnyDown = false;

  function pollKeyboard() {
    if (input.wasPressed('Escape')) {
      if (!helpOverlay.hidden) {
        toggleHelp(false);
      } else if (!resultOverlay.hidden) {
        resultOverlay.hidden = true;
      } else if (interactive()) {
        toolbelt.paused = !toolbelt.paused;
        sounds.click();
      }
      return;
    }
    if (!interactive()) return;
    if (input.wasPressed('KeyP')) {
      toolbelt.paused = !toolbelt.paused;
      sounds.click();
      return;
    }
    if (input.wasPressed('KeyL')) {
      toolbelt.slowMo = !toolbelt.slowMo;
      sounds.click();
      return;
    }
    if (input.wasPressed('KeyH') || input.wasPressed('Slash')) {
      toggleHelp();
      return;
    }
    toolbelt.handleKey(input);
  }

  function pollMouse() {
    if (!interactive()) {
      prevAnyDown = false;
      return;
    }
    const m = input.mouse;
    const anyDown = !!(m.down || m.rightDown);
    const cs = gameState.challenge;
    if (anyDown && !prevAnyDown) {
      toolbelt.handleMouseDown(input, cs);
    } else if (anyDown && (m.moved || m.down)) {
      toolbelt.handleMouseMove(input, cs);
    } else if (!anyDown && prevAnyDown) {
      toolbelt.handleMouseUp(input, cs);
    }
    prevAnyDown = anyDown;
  }

  // ---------- Rendering ----------

  function drawPanel(x, y, w, hgt) {
    ctx.fillStyle = 'rgba(28, 22, 16, 0.72)';
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, hgt, 10);
    else ctx.rect(x, y, w, hgt);
    ctx.fill();
  }

  function drawChallengeGuides() {
    const cs = gameState.challenge;
    if (!cs) return;
    ctx.save();
    ctx.setLineDash([10, 8]);
    ctx.lineWidth = 2;
    ctx.font = '700 13px "Segoe UI", Arial, sans-serif';
    if (typeof cs.markerY === 'number') {
      ctx.strokeStyle = 'rgba(255, 90, 60, 0.75)';
      ctx.beginPath();
      ctx.moveTo(0, cs.markerY);
      ctx.lineTo(WORLD.width, cs.markerY);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 120, 80, 0.95)';
      ctx.fillText('MARKER', WORLD.width - 78, cs.markerY - 8);
    }
    if (typeof cs.goalX === 'number') {
      ctx.strokeStyle = 'rgba(90, 220, 130, 0.7)';
      ctx.beginPath();
      ctx.moveTo(cs.goalX, 0);
      ctx.lineTo(cs.goalX, WORLD.height);
      ctx.stroke();
      // Dark pill behind the label so it reads against sky and clouds.
      const goalText = 'GOAL';
      const goalX = cs.goalX + 8;
      const goalW = ctx.measureText(goalText).width + 18;
      drawPanel(goalX - 5, 8, goalW, 24);
      ctx.fillStyle = 'rgba(120, 230, 150, 0.95)';
      ctx.fillText(goalText, goalX + 4, 25);
    }
    ctx.restore();
  }

  function drawHUD() {
    ctx.save();
    ctx.font = '600 15px "Segoe UI", Arial, sans-serif';
    const cs = gameState.challenge;

    // Hint panel, top-left.
    let hint = 'TOPPLEWORKS — press Play or pick a challenge.';
    if (gameState.mode === 'play') {
      if (gameState.shotLabel) {
        hint = `${gameState.shotLabel} — ${gameState.shotHint || ''}`;
      } else if (cs) {
        hint = challengeHint(cs);
      } else {
        hint = 'Sandbox — place parts, weld them, break things!';
      }
    }
    const hintW = ctx.measureText(hint).width + 28;
    drawPanel(16, 14, hintW, 38);
    ctx.fillStyle = '#f5e9d5';
    ctx.fillText(hint, 30, 39);

    // Score / stars panel, top-right (challenges only).
    if (gameState.mode === 'play' && cs) {
      const scoreText =
        cs.status === 'playing'
          ? `Parts ${cs.partsUsed}/${cs.partsBudget}`
          : `Score ${cs.score}`;
      const starText =
        '★'.repeat(cs.stars) + '☆'.repeat(Math.max(0, 3 - cs.stars));
      const w = Math.max(
        ctx.measureText(scoreText).width,
        ctx.measureText(starText).width
      ) + 28;
      drawPanel(WORLD.width - w - 16, 14, w, 56);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffb35c';
      ctx.fillText(scoreText, WORLD.width - 30, 36);
      ctx.font = '700 15px "Segoe UI", Arial, sans-serif';
      ctx.fillStyle = '#f5e9d5';
      ctx.fillText(starText, WORLD.width - 30, 56);
      ctx.textAlign = 'left';
    }

    // Status panel, bottom-left: gravity, part count, slow-mo badge.
    ctx.font = '600 15px "Segoe UI", Arial, sans-serif';
    const status = [toolbelt.getGravityLabel(), `Parts ${countParts(world)}`];
    if (toolbelt.slowMo) status.push('SLOW-MO 0.35x');
    const statusText = status.join('  ·  ');
    const statusW = ctx.measureText(statusText).width + 28;
    drawPanel(16, WORLD.height - 50, statusW, 36);
    ctx.fillStyle = '#f5e9d5';
    ctx.fillText(statusText, 30, WORLD.height - 26);

    // PAUSED badge, centre.
    if (toolbelt.paused && gameState.mode === 'play') {
      ctx.font = '800 36px "Segoe UI", Arial, sans-serif';
      const label = 'PAUSED';
      const w = ctx.measureText(label).width + 48;
      drawPanel((WORLD.width - w) / 2, WORLD.height / 2 - 34, w, 56);
      ctx.fillStyle = '#ffb35c';
      ctx.textAlign = 'center';
      ctx.fillText(label, WORLD.width / 2, WORLD.height / 2 + 4);
      ctx.textAlign = 'left';
    }
    ctx.restore();
  }

  function render() {
    drawBackground(ctx, world.time, 'day');
    drawGrid(ctx);
    drawChallengeGuides();
    for (const b of world.bodies) {
      const p = b.pos;
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      drawBody(ctx, b);
    }
    for (const j of world.joints) drawJoint(ctx, j);
    if (particles && typeof particles.draw === 'function') particles.draw(ctx);
    const ghost = toolbelt.getGhost();
    if (ghost) drawGhost(ctx, { id: ghost.kind }, ghost.x, ghost.y, ghost.valid);
    const aim = toolbelt.getAim();
    if (aim) drawAimLine(ctx, aim.x1, aim.y1, aim.x2, aim.y2);
    drawHUD();
  }

  function updateDomPanels() {
    const cs = gameState.challenge;
    if (gameState.mode === 'play' && cs) {
      scoreEl.textContent =
        cs.status === 'playing' ? String(cs.partsUsed) : String(cs.score);
      starsEl.textContent =
        '★'.repeat(cs.stars) + '☆'.repeat(Math.max(0, 3 - cs.stars));
    } else if (gameState.mode === 'play') {
      scoreEl.textContent = String(countParts(world));
      starsEl.textContent = '';
    } else {
      scoreEl.textContent = '—';
      starsEl.textContent = '';
    }
    pauseBtn.textContent = toolbelt.paused ? 'Resume' : 'Pause';
    slowBtn.textContent = `Slow-mo: ${toolbelt.slowMo ? 'On' : 'Off'}`;
    gravBtn.textContent = toolbelt.getGravityLabel();
    refreshToolbar();
  }

  // ---------- Main loop ----------

  const prevSpeeds = new WeakMap();
  const impactCooldown = new WeakMap();
  let acc = 0;
  let lastNow = null;

  function frame(now) {
    requestAnimationFrame(frame);
    if (lastNow === null) {
      lastNow = now;
      return;
    }
    let dt = (now - lastNow) / 1000;
    lastNow = now;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.1) dt = 0.1;

    const scale = toolbelt.paused ? 0 : toolbelt.slowMo ? 0.35 : 1;
    acc += dt * scale;
    let ticks = 0;
    while (acc >= WORLD.fixedTimestep && ticks < 24) {
      simulateTick(WORLD.fixedTimestep);
      acc -= WORLD.fixedTimestep;
      ticks++;
    }
    if (ticks >= 24) acc = 0;

    pollKeyboard();
    pollMouse();
    updateDomPanels();
    render();
    input.update();
  }

  // ---------- Boot scene ----------

  if (shot && SHOT_NAMES.includes(shot)) {
    const info = applyShot(world, shot, seed);
    gameState.mode = 'play';
    gameState.challenge = info.state || null;
    gameState.shotLabel = info.label || shot;
    gameState.shotHint = info.hint || '';
    toolbelt.challengeState = gameState.challenge;
    // The title shot keeps the title card visible over the running scene;
    // every other shot hides all overlays for a clean screenshot.
    if (shot !== 'title') hideOverlays();
    pickerEl.value = gameState.challenge ? gameState.challenge.id : '';
    // Pre-roll so the first painted frame is already mid-motion.
    for (let i = 0; i < SHOT_PREROLL_TICKS; i++) {
      simulateTick(WORLD.fixedTimestep);
    }
  } else {
    // Title backdrop: the 'title' shot scene behind the overlay.
    applyShot(world, 'title', seed);
    gameState.mode = 'title';
    pickerEl.value = '';
  }

  requestAnimationFrame(frame);
}

// ---------- Entry point (failures paint on the canvas, not a blank page) ----------

try {
  boot();
} catch (err) {
  console.error(err);
  window.__TOPPLEWORKS__ = {
    error: String((err && err.stack) || err),
  };
  try {
    const canvas = el('game');
    const ctx = canvas && canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#2b241d';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#ffb35c';
      ctx.font = '700 22px monospace';
      ctx.fillText('TOPPLEWORKS failed to boot', 40, 80);
      ctx.font = '14px monospace';
      ctx.fillStyle = '#f5e9d5';
      const msg = String((err && err.message) || err);
      const words = msg.split(/\s+/);
      let line = '';
      let y = 120;
      for (const w of words) {
        if ((line + ' ' + w).length > 110) {
          ctx.fillText(line, 40, y);
          y += 20;
          line = w;
        } else {
          line = line ? line + ' ' + w : w;
        }
      }
      if (line) ctx.fillText(line, 40, y);
    }
  } catch {
    // Nothing else we can do — the console has the stack.
  }
}
