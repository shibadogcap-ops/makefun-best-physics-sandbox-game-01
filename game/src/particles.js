// TOPPLEWORKS — particle system: dust, debris, sparks, impact rings.
// Pure logic + canvas drawing, no DOM. Deterministic via seeded RNG.

import { mulberry32 } from './random.js';

export const MAX_PARTICLES = 600;

const DUST_COLORS = ['#d8c3a5', '#c4ad8d', '#e8d9c0', '#b09a80'];
const SPARK_COLOR = '#ffd27a';
const RING_COLOR = '#ffcf8a';

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export class ParticleSystem {
  constructor(seed = 20261129) {
    this.particles = [];
    this._rand = mulberry32(seed);
  }

  _push(p) {
    this.particles.push(p);
    // Oldest-first eviction once the cap is exceeded.
    while (this.particles.length > MAX_PARTICLES) this.particles.shift();
  }

  // Soft dust puff — impacts, landings, quakes.
  spawnDust(x, y, n = 8) {
    for (let i = 0; i < n; i++) {
      const a = this._rand() * Math.PI * 2;
      const sp = 20 + this._rand() * 90;
      const life = 0.35 + this._rand() * 0.5;
      this._push({
        shape: 'dot',
        x: x + (this._rand() - 0.5) * 8,
        y: y + (this._rand() - 0.5) * 8,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp * 0.6 - 30,
        life,
        maxLife: life,
        size: 2 + this._rand() * 4,
        color: DUST_COLORS[Math.floor(this._rand() * DUST_COLORS.length)],
        grav: 0.15,
        rot: 0,
        angVel: 0,
      });
    }
  }

  // Tumbling rect chunks in a material color — breakage, demolition.
  spawnDebris(x, y, color = '#b07b4f', n = 10) {
    for (let i = 0; i < n; i++) {
      const a = this._rand() * Math.PI * 2;
      const sp = 60 + this._rand() * 260;
      const life = 0.8 + this._rand() * 1.1;
      this._push({
        shape: 'rect',
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 80,
        life,
        maxLife: life,
        size: 3 + this._rand() * 6,
        color,
        grav: 1.0,
        rot: this._rand() * Math.PI * 2,
        angVel: (this._rand() - 0.5) * 18,
      });
    }
  }

  // Fast bright streaks — weld snaps, metal hits, quake cracks.
  spawnSparks(x, y, n = 12) {
    for (let i = 0; i < n; i++) {
      const a = this._rand() * Math.PI * 2;
      const sp = 140 + this._rand() * 380;
      const life = 0.15 + this._rand() * 0.35;
      this._push({
        shape: 'spark',
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life,
        maxLife: life,
        size: 2 + this._rand() * 3,
        color: SPARK_COLOR,
        grav: 0.7,
        rot: 0,
        angVel: 0,
      });
    }
  }

  // Single expanding impact ring.
  spawnRing(x, y, color = RING_COLOR) {
    this._push({
      shape: 'ring',
      x,
      y,
      vx: 0,
      vy: 0,
      life: 0.45,
      maxLife: 0.45,
      size: 8,          // current radius
      maxRadius: 90 + this._rand() * 40,
      color,
      grav: 0,
      rot: 0,
      angVel: 0,
    });
  }

  update(dt) {
    const ps = this.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) {
        ps.splice(i, 1);
        continue;
      }
      p.vy += p.grav * 900 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.angVel * dt;
      if (p.shape === 'ring') {
        const t = 1 - p.life / p.maxLife;
        p.size = 8 + (p.maxRadius - 8) * t;
      }
    }
  }

  draw(ctx) {
    for (const p of this.particles) {
      const alpha = clamp01(p.life / p.maxLife);
      if (p.shape === 'dot') {
        ctx.globalAlpha = alpha * 0.85;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'rect') {
        ctx.globalAlpha = Math.min(1, alpha * 1.4);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      } else if (p.shape === 'spark') {
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
        ctx.stroke();
      } else if (p.shape === 'ring') {
        ctx.globalAlpha = alpha * 0.9;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3 * alpha + 0.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  clear() {
    this.particles.length = 0;
  }
}
