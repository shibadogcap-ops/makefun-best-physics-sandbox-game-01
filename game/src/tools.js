// TOPPLEWORKS — toolbar tools and mouse interaction.
// Pure game logic: positions arrive as {x, y} numbers on input.mouse, and all
// rendering state is exposed through getGhost()/getAim() for render.js.
// No canvas or DOM access in this file.

import { WORLD, TOOLS } from './config.js';
import { makeBall } from './physics.js';
import { spawnPart, clearDynamic, GROUND_TOP } from './world.js';
import { applyQuake } from './challenges.js';

// Play area mirrored from world.js (kept local: PLAY is not exported).
const PLAY = {
  minX: 16,
  maxX: WORLD.width - 16,
  minY: 16,
  maxY: GROUND_TOP - 16,
};

const SPAWN_TOOLS = new Set(['ball', 'crate', 'plank', 'beam', 'wheel']);
const PICK_TOOLS = new Set(['weld', 'spring', 'rope']);
const WELD_BREAK_FORCE = 9000;
const GRAVITY_CYCLE = [0.5, 1, 1.5, 0];
const QUAKE_STRENGTH = 550;
const QUAKE_SECONDS = 2.0;
const WRECKING_RADIUS = 30;
const AIM_MIN_DRAG = 12;
const AIM_SPEED_SCALE = 4.0;
const AIM_MAX_SPEED = 1800;

const GRAVITY_LABELS = {
  0: 'Zero-G',
  0.5: 'Moon 0.5x',
  1: 'Earth 1x',
  1.5: 'Jupiter 1.5x',
};

export class Toolbelt {
  constructor(world, particles, sounds, onEvent) {
    this.world = world;
    this.particles = particles || null;
    this.sounds = sounds || null;
    this.onEvent = typeof onEvent === 'function' ? onEvent : () => {};

    this.activeTool = 'ball';
    this.gravityScale = 1.0;
    this.paused = false;
    this.slowMo = false;

    this.dragBody = null;
    this.dragTarget = null;
    this.weldFirst = null;
    this.springFirst = null;
    this.ropeFirst = null;
    this.aimStart = null;

    this.challengeState = null;
    this.mouse = { x: WORLD.width / 2, y: WORLD.height / 2 };
    this._ghost = null;
    this._aim = null;
    this._sandboxQuake = 0;
  }

  // ---------- Tool selection ----------

  setTool(id) {
    if (!TOOLS.some((t) => t.id === id)) return;
    this.activeTool = id;
    this._cancelTransient();
    this._refreshGhost();
    this._click();
  }

  cycleTool(dir = 1) {
    const i = TOOLS.findIndex((t) => t.id === this.activeTool);
    const next = (i + dir + TOOLS.length) % TOOLS.length;
    this.setTool(TOOLS[next].id);
  }

  // ---------- Gravity ----------

  setGravity(scale) {
    this.gravityScale = scale;
    this.world.gravity = WORLD.gravity * scale;
    this.onEvent('gravity', { scale });
  }

  cycleGravity() {
    const i = GRAVITY_CYCLE.indexOf(this.gravityScale);
    const next = GRAVITY_CYCLE[(i + 1 + GRAVITY_CYCLE.length) % GRAVITY_CYCLE.length];
    this.setGravity(next);
    this._click();
  }

  getGravityLabel() {
    return GRAVITY_LABELS[this.gravityScale] ?? `${this.gravityScale}x`;
  }

  // ---------- Public render state ----------

  getGhost() {
    return this._ghost;
  }

  getAim() {
    return this._aim;
  }

  // Per-frame update: drag spring toward cursor + sandbox quake forces.
  update(dt) {
    if (this.dragBody && this.dragTarget) {
      const b = this.dragBody;
      const dx = this.dragTarget.x - b.pos.x;
      const dy = this.dragTarget.y - b.pos.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1) {
        const desiredSpeed = Math.min(dist * 8, 900);
        const ux = dx / dist;
        const uy = dy / dist;
        // Critically-damped-ish velocity chase via impulse.
        const dvx = ux * desiredSpeed - b.vel.x;
        const dvy = uy * desiredSpeed - b.vel.y;
        const k = Math.min(1, dt * 10);
        const im = b.mass || 1;
        b.applyImpulse(im * dvx * k, im * dvy * k);
        b.wake();
      }
    }
    if (this._sandboxQuake > 0) {
      this._sandboxQuake -= dt;
      applyQuake(this.world, QUAKE_STRENGTH * Math.min(1, this._sandboxQuake / 0.4), dt);
      if (this._sandboxQuake <= 0) this.onEvent('quakeEnd', {});
    }
  }

  // ---------- Mouse ----------

  handleMouseDown(input, challengeState) {
    if (challengeState !== undefined) this.challengeState = challengeState;
    this.mouse.x = input.mouse.x;
    this.mouse.y = input.mouse.y;
    const { x, y } = this.mouse;

    // Right-click is always delete, regardless of the active tool.
    if (input.mouse.rightDown) {
      this._tryDelete(x, y);
      return;
    }

    const tool = this.activeTool;

    if (SPAWN_TOOLS.has(tool)) {
      this._tryPlace(tool, x, y);
      return;
    }

    switch (tool) {
      case 'grab': {
        const body = this._pickBody(x, y, false);
        if (body) {
          this.dragBody = body;
          this.dragTarget = { x, y };
          body.wake();
          this._emit('grabbed', { body });
        } else {
          this._click();
        }
        break;
      }
      case 'delete':
        this._tryDelete(x, y);
        break;
      case 'weld':
      case 'spring':
      case 'rope':
        this._handlePick(tool, x, y);
        break;
      case 'wrecking':
        this._startAim(x, y);
        break;
      case 'quake':
        this._triggerQuake(this.challengeState);
        break;
      default:
        break;
    }
    this._refreshGhost();
  }

  handleMouseMove(input, challengeState) {
    if (challengeState !== undefined) this.challengeState = challengeState;
    this.mouse.x = input.mouse.x;
    this.mouse.y = input.mouse.y;
    const { x, y } = this.mouse;

    if (this.dragBody) {
      this.dragTarget = { x, y };
    }
    this._refreshGhost();
  }

  handleMouseUp(input, challengeState) {
    if (challengeState !== undefined) this.challengeState = challengeState;
    this.mouse.x = input.mouse.x;
    this.mouse.y = input.mouse.y;
    const { x, y } = this.mouse;

    if (this.dragBody) {
      this.dragBody = null;
      this.dragTarget = null;
      this._emit('grabReleased', {});
    }

    if (this.aimStart) {
      this._releaseAim(x, y);
    }
    this._refreshGhost();
  }

  // ---------- Keyboard ----------

  // TOOLS hotkeys are key values ('1', '-', '='); Input tracks event.code,
  // so map each hotkey to the codes a keyboard can produce.
  static _hotkeyCodes(hotkey) {
    if (/^[0-9]$/.test(hotkey)) return ['Digit' + hotkey, 'Numpad' + hotkey];
    if (hotkey === '-') return ['Minus', 'NumpadSubtract'];
    if (hotkey === '=') return ['Equal', 'NumpadAdd'];
    return [hotkey];
  }

  handleKey(input) {
    for (const t of TOOLS) {
      if (Toolbelt._hotkeyCodes(t.hotkey).some((c) => input.wasPressed(c))) {
        this.setTool(t.id);
        return;
      }
    }
    if (input.wasPressed('Space')) {
      this.paused = !this.paused;
      this._emit('paused', { paused: this.paused });
      this._click();
      return;
    }
    if (input.wasPressed('KeyG')) {
      this.cycleGravity();
      return;
    }
    if (input.wasPressed('KeyC')) {
      clearDynamic(this.world);
      this._cancelTransient();
      this._emit('cleared', {});
      this.sounds?.click?.();
      return;
    }
    if (input.wasPressed('KeyM')) {
      if (this.sounds && typeof this.sounds.setMuted === 'function') {
        this.sounds.setMuted(!this.sounds.muted);
        this._emit('muted', { muted: this.sounds.muted });
      }
      return;
    }
    if (input.wasPressed('KeyQ')) {
      this._triggerQuake(this.challengeState);
    }
  }

  // ---------- Placement ----------

  _inPlayArea(x, y) {
    return x >= PLAY.minX && x <= PLAY.maxX && y >= PLAY.minY && y <= PLAY.maxY;
  }

  _underBudget(challengeState) {
    if (!challengeState) return true;
    const budget = challengeState.partsBudget ?? Infinity;
    return (challengeState.partsUsed ?? 0) < budget;
  }

  _cheapValid(x, y, challengeState) {
    return this._inPlayArea(x, y) && !this.world.bodyAt(x, y) && this._underBudget(challengeState);
  }

  // Precise overlap test: spawn, run the engine's own narrow phase against
  // every other body, roll back if anything penetrates.
  _preciseOverlap(body) {
    for (const other of this.world.bodies) {
      if (other === body) continue;
      const c = this.world._collide(body, other);
      if (c && c.pen > 0.5) return true;
    }
    return false;
  }

  _tryPlace(kind, x, y) {
    const cs = this.challengeState;
    if (!this._inPlayArea(x, y) || this.world.bodyAt(x, y) || !this._underBudget(cs)) {
      this._click();
      return null;
    }
    const body = spawnPart(this.world, kind, x, y, 0);
    if (!body) {
      this._click();
      return null;
    }
    if (this._preciseOverlap(body)) {
      this.world.removeBody(body);
      this._click();
      return null;
    }
    if (cs) cs.partsUsed = (cs.partsUsed ?? 0) + 1;
    this._emit('partPlaced', { kind, body, x, y });
    this.sounds?.pop?.();
    return body;
  }

  // ---------- Picking / joints ----------

  // bodyAt returns scenery too; `allowStatic` controls whether static bodies
  // (ground, walls, anchors) can be grabbed/jointed/deleted.
  _pickBody(x, y, allowStatic = true) {
    const b = this.world.bodyAt(x, y);
    if (!b) return null;
    if (!allowStatic && b.isStatic) return null;
    return b;
  }

  _handlePick(tool, x, y) {
    const body = this._pickBody(x, y, true);
    const firstKey = tool === 'weld' ? 'weldFirst' : tool === 'spring' ? 'springFirst' : 'ropeFirst';
    const first = this[firstKey];

    if (!first) {
      if (!body) {
        this._click();
        return;
      }
      this[firstKey] = { body, x, y };
      this._emit('pickStarted', { tool, body });
      this._click();
      return;
    }

    // Second click.
    this[firstKey] = null;
    if (!body || body === first.body) {
      this._click();
      return;
    }

    if (tool === 'weld') {
      const mid = { x: (first.x + x) / 2, y: (first.y + y) / 2 };
      const joint = this.world.weld(first.body, body, mid, WELD_BREAK_FORCE);
      if (joint) {
        this._emit('welded', { joint, bodyA: first.body, bodyB: body });
        this.sounds?.snap?.();
      } else {
        this._click();
      }
      return;
    }

    if (tool === 'spring') {
      const joint = this.world.spring(first.body, body, { x: first.x, y: first.y }, { x, y });
      if (joint) {
        this._emit('jointed', { type: 'spring', joint, bodyA: first.body, bodyB: body });
        this.sounds?.pop?.();
      } else {
        this._click();
      }
      return;
    }

    // rope
    const joint = this.world.rope(first.body, body, { x: first.x, y: first.y }, { x, y });
    if (joint) {
      this._emit('jointed', { type: 'rope', joint, bodyA: first.body, bodyB: body });
      this.sounds?.pop?.();
    } else {
      this._click();
    }
  }

  _tryDelete(x, y) {
    const body = this._pickBody(x, y, false);
    if (!body) {
      this._click();
      return;
    }
    this.world.removeBody(body);
    if (this.dragBody === body) {
      this.dragBody = null;
      this.dragTarget = null;
    }
    this._emit('deleted', { body, x, y });
    this.particles?.spawnDebris?.(body.pos.x, body.pos.y, body.color, 10);
    this.sounds?.snap?.();
  }

  // ---------- Wrecking ball ----------

  _wreckingAllowed() {
    const cs = this.challengeState;
    return !cs || cs.id === 'wrecking';
  }

  _startAim(x, y) {
    if (!this._wreckingAllowed() || (this.challengeState && this.challengeState.status !== 'playing')) {
      this._click();
      return;
    }
    this.aimStart = { x, y };
    this._aim = { x1: x, y1: y, x2: x, y2: y };
    this._click();
  }

  _releaseAim(x, y) {
    const start = this.aimStart;
    this.aimStart = null;
    this._aim = null;
    if (!start) return;

    const dx = x - start.x;
    const dy = y - start.y;
    const drag = Math.hypot(dx, dy);
    if (drag < AIM_MIN_DRAG) {
      this._click();
      return;
    }

    let vx = dx * AIM_SPEED_SCALE;
    let vy = dy * AIM_SPEED_SCALE;
    const speed = Math.hypot(vx, vy);
    if (speed > AIM_MAX_SPEED) {
      vx = (vx / speed) * AIM_MAX_SPEED;
      vy = (vy / speed) * AIM_MAX_SPEED;
    }

    // Spawn at the press point, sail along the drag vector.
    const ball = makeBall(start.x, start.y, WRECKING_RADIUS, 'metal', 'wrecking-ball');
    ball.vel.x = vx;
    ball.vel.y = vy;
    const added = this.world.addBody(ball);
    if (!added) {
      this._click();
      return;
    }
    // The wrecking ball is free — challenge budgets cover placed parts only.
    this._emit('wreckingBall', { body: added, vx, vy });
    this.sounds?.snap?.();
  }

  // ---------- Quake ----------

  _triggerQuake(challengeState) {
    const cs = challengeState;
    if (cs && cs.id === 'tower' && cs.status === 'playing' && !cs.quakeArmed && !cs.quakeActive) {
      // challenges.js updateTower consumes quakeArmed and drives applyQuake.
      cs.quakeArmed = true;
      this._emit('quake', { source: 'tower' });
      this.sounds?.rumble?.(QUAKE_SECONDS);
      return true;
    }
    if (!cs) {
      // Sandbox: free-roam shake for 2 seconds.
      this._sandboxQuake = QUAKE_SECONDS;
      this._emit('quake', { source: 'sandbox' });
      this.sounds?.rumble?.(QUAKE_SECONDS);
      return true;
    }
    this._click();
    return false;
  }

  // ---------- Internals ----------

  _cancelTransient() {
    this.dragBody = null;
    this.dragTarget = null;
    this.weldFirst = null;
    this.springFirst = null;
    this.ropeFirst = null;
    this.aimStart = null;
    this._aim = null;
  }

  _refreshGhost() {
    const { x, y } = this.mouse;
    const tool = this.activeTool;
    this._aim = this.aimStart
      ? { x1: this.aimStart.x, y1: this.aimStart.y, x2: x, y2: y }
      : null;

    if (SPAWN_TOOLS.has(tool)) {
      this._ghost = {
        kind: tool,
        x,
        y,
        angle: 0,
        valid: this._cheapValid(x, y, this.challengeState),
      };
      return;
    }
    if (PICK_TOOLS.has(tool) || tool === 'grab' || tool === 'delete') {
      const body = this._pickBody(x, y, tool !== 'grab' && tool !== 'delete');
      const usable = body && (tool === 'grab' || tool === 'delete' ? !body.isStatic : true);
      this._ghost = { kind: tool, x, y, angle: 0, valid: !!usable };
      return;
    }
    this._ghost = null;
  }

  _emit(name, data) {
    try {
      this.onEvent(name, data);
    } catch {
      // Event listeners must never break tool handling.
    }
  }

  _click() {
    this.sounds?.click?.();
  }
}
