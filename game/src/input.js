// TOPPLEWORKS — keyboard + mouse state.
// No DOM creation: the caller passes the canvas element. Pointer events are
// converted from client pixels into the 1280x720 logical space via
// getBoundingClientRect, so the game code never deals with scaling.

const LOGICAL_W = 1280;
const LOGICAL_H = 720;

// Keys that would scroll the page or trigger browser UI are swallowed.
const PREVENT_DEFAULT_CODES = new Set([
  'Space',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Tab',
]);

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.mouse = { x: 0, y: 0, down: false, rightDown: false, moved: false };
    this.keys = new Set();
    this.justPressed = new Set();
    this.wheelDelta = 0;

    canvas.addEventListener('pointerdown', (e) => this.onMouseDown(e));
    canvas.addEventListener('pointermove', (e) => this.onMouseMove(e));
    canvas.addEventListener('pointerup', (e) => this.onMouseUp(e));
    canvas.addEventListener('pointercancel', (e) => this.onMouseUp(e));
    canvas.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    // Keyboard events go to window in the browser; fall back to the canvas
    // (or whatever stub the caller provides) where window does not exist.
    const keyTarget = typeof window !== 'undefined' ? window : canvas;
    keyTarget.addEventListener?.('keydown', (e) => this.onKeyDown(e));
    keyTarget.addEventListener?.('keyup', (e) => this.onKeyUp(e));
    keyTarget.addEventListener?.('blur', () => this.clearKeys());
  }

  // Client coords -> logical 1280x720 coords.
  toLogical(e) {
    const rect = this.canvas.getBoundingClientRect();
    const w = rect.width || 1;
    const h = rect.height || 1;
    return {
      x: ((e.clientX - rect.left) / w) * LOGICAL_W,
      y: ((e.clientY - rect.top) / h) * LOGICAL_H,
    };
  }

  onMouseDown(e) {
    const p = this.toLogical(e);
    this.mouse.x = p.x;
    this.mouse.y = p.y;
    this.mouse.moved = true;
    if (e.button === 2 || e.buttons === 2) {
      this.mouse.rightDown = true;
    } else {
      this.mouse.down = true;
    }
  }

  onMouseMove(e) {
    const p = this.toLogical(e);
    if (p.x !== this.mouse.x || p.y !== this.mouse.y) this.mouse.moved = true;
    this.mouse.x = p.x;
    this.mouse.y = p.y;
    // Keep button state in sync for drag operations that start outside.
    if (typeof e.buttons === 'number') {
      this.mouse.down = (e.buttons & 1) !== 0;
      this.mouse.rightDown = (e.buttons & 2) !== 0;
    }
  }

  onMouseUp(e) {
    const p = this.toLogical(e);
    this.mouse.x = p.x;
    this.mouse.y = p.y;
    if (e.button === 2 || e.buttons === 2) {
      this.mouse.rightDown = false;
    } else {
      this.mouse.down = false;
    }
  }

  onWheel(e) {
    this.wheelDelta += e.deltaY || 0;
    if (typeof e.preventDefault === 'function') e.preventDefault();
  }

  onKeyDown(e) {
    if (PREVENT_DEFAULT_CODES.has(e.code)) e.preventDefault?.();
    if (e.repeat) return;
    this.keys.add(e.code);
    this.justPressed.add(e.code);
  }

  onKeyUp(e) {
    this.keys.delete(e.code);
  }

  clearKeys() {
    this.keys.clear();
    this.justPressed.clear();
    this.mouse.down = false;
    this.mouse.rightDown = false;
  }

  isDown(code) {
    return this.keys.has(code);
  }

  // Peek at a key pressed this frame (does not consume).
  wasPressed(code) {
    return this.justPressed.has(code);
  }

  // Consume a one-shot press; returns true only once per physical press.
  consumePressed(code) {
    if (!this.justPressed.has(code)) return false;
    this.justPressed.delete(code);
    return true;
  }

  // Call once per frame, after game logic has read input for the frame.
  // Clears per-frame state: justPressed, moved flag, wheel accumulator.
  update() {
    this.justPressed.clear();
    this.mouse.moved = false;
    this.wheelDelta = 0;
  }
}
