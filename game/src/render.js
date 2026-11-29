// TOPPLEWORKS — canvas rendering: background, bodies, joints, ghosts, aim line.
// Deterministic: no Math.random in draw paths; decoration uses seeded values.

import { WORLD, PALETTE, MATERIALS } from './config.js';
import { mulberry32 } from './random.js';

const H = WORLD.height;
const W = WORLD.width;

// Seeded decoration: cloud positions, hill control points, speckle offsets.
const _decorRng = mulberry32(0x7a57);
const CLOUDS = [];
for (let i = 0; i < 6; i++) {
  CLOUDS.push({
    x: _decorRng() * W,
    y: 40 + _decorRng() * 200,
    s: 0.6 + _decorRng() * 0.9,
    speed: 6 + _decorRng() * 10,
  });
}
const HILL_FAR = [0, 120, 260, 420, 560, 700, 860, 1000, 1160, 1280]
  .map((x, i) => ({ x, y: 560 - ((i * 37) % 90) - 40 }));
const HILL_NEAR = [0, 180, 340, 520, 680, 860, 1040, 1280]
  .map((x, i) => ({ x, y: 620 - ((i * 53) % 70) - 20 }));

function skyStops(paletteName) {
  if (paletteName === 'dusk') {
    return ['#2c2350', '#6b3a6e', '#c65f4e', '#ff9e5e'];
  }
  return PALETTE.skyStops;
}

// ---------- Background ----------

export function drawBackground(ctx, time, paletteName = 'day') {
  const w = ctx.canvas ? ctx.canvas.width : W;
  const h = ctx.canvas ? ctx.canvas.height : H;

  // Sky gradient.
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.85);
  const stops = skyStops(paletteName);
  for (let i = 0; i < stops.length; i++) {
    sky.addColorStop(i / (stops.length - 1), stops[i]);
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Sun with soft glow.
  const sunX = w * 0.78;
  const sunY = paletteName === 'dusk' ? h * 0.62 : h * 0.22;
  const glowR = 90 + Math.sin(time * 0.8) * 6;
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, glowR);
  glow.addColorStop(0, PALETTE.sunCore);
  glow.addColorStop(0.35, PALETTE.sunGlow);
  glow.addColorStop(1, 'rgba(255, 207, 138, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(sunX, sunY, glowR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.sunCore;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 26, 0, Math.PI * 2);
  ctx.fill();

  // Drifting clouds (seeded positions, time-based drift, wrap around).
  ctx.fillStyle = paletteName === 'dusk' ? 'rgba(255, 190, 160, 0.5)' : PALETTE.cloud;
  for (const c of CLOUDS) {
    const span = w + 320;
    const cx = ((c.x + time * c.speed) % span + span) % span - 160;
    const cy = c.y * (h / H);
    const s = c.s * (h / H);
    ctx.globalAlpha = paletteName === 'dusk' ? 0.35 : 0.8;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 46 * s, 16 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - 26 * s, cy + 6 * s, 26 * s, 12 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 30 * s, cy + 5 * s, 30 * s, 13 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Distant hill silhouettes.
  drawHillLayer(ctx, HILL_FAR, w, h, paletteName === 'dusk' ? '#5a3a5e' : '#9db98a', 0.9);
  drawHillLayer(ctx, HILL_NEAR, w, h, paletteName === 'dusk' ? '#3f2b4a' : '#7ba05b', 1);

  // Ground band: dirt with a grass top edge and tufts.
  const groundTop = h - 30;
  const dirt = ctx.createLinearGradient(0, groundTop, 0, h);
  dirt.addColorStop(0, PALETTE.groundTop);
  dirt.addColorStop(1, PALETTE.groundFill);
  ctx.fillStyle = dirt;
  ctx.fillRect(0, groundTop, w, h - groundTop);
  ctx.fillStyle = PALETTE.groundEdge;
  ctx.fillRect(0, groundTop, w, 4);
  // Grass tufts at seeded x positions.
  ctx.strokeStyle = paletteName === 'dusk' ? '#8a6a4a' : '#6f9a4e';
  ctx.lineWidth = 2;
  for (let i = 0; i < 40; i++) {
    const gx = ((i * 97.3) % w);
    const gh = 6 + ((i * 31) % 8);
    const sway = Math.sin(time * 1.4 + i * 1.7) * 2;
    ctx.beginPath();
    ctx.moveTo(gx, groundTop + 2);
    ctx.quadraticCurveTo(gx + sway, groundTop - gh * 0.6, gx + sway * 1.5, groundTop - gh);
    ctx.stroke();
  }
}

function drawHillLayer(ctx, pts, w, h, color, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, h);
  const scaleY = h / H;
  ctx.lineTo(0, pts[0].y * scaleY);
  for (const p of pts) ctx.lineTo(p.x * (w / W), p.y * scaleY);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// Faint build grid over the play area (above the horizon, behind bodies).
export function drawGrid(ctx) {
  ctx.save();
  ctx.strokeStyle = PALETTE.gridLine;
  ctx.lineWidth = 1;
  const step = 80;
  for (let x = step; x < W; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H - 40);
    ctx.stroke();
  }
  for (let y = step; y < H - 40; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  ctx.restore();
}

// ---------- Bodies ----------

function hashSeed(body) {
  // Deterministic per-body pseudo-random seed from position + size.
  const v = Math.abs(Math.sin(body.pos.x * 12.9898 + body.pos.y * 78.233 + body.halfW * 3.7 + body.halfH * 9.1) * 43758.5453);
  return v - Math.floor(v);
}

function speckle(ctx, rng, x, y, r, n, color) {
  ctx.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2;
    const d = Math.sqrt(rng()) * r;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, 1 + rng() * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCircleBody(ctx, body) {
  const r = body.radius;
  const mat = body.material || 'wood';
  const isWheel = body.label === 'wheel';
  const isStatic = body.isStatic;

  ctx.save();
  ctx.translate(body.pos.x, body.pos.y);
  ctx.rotate(body.angle);

  // Base fill: radial gradient for volume.
  const grad = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.15, 0, 0, r * 1.15);
  if (mat === 'glass') {
    grad.addColorStop(0, 'rgba(210, 235, 240, 0.75)');
    grad.addColorStop(1, 'rgba(127, 184, 196, 0.55)');
  } else if (mat === 'rubber') {
    grad.addColorStop(0, '#4a5058');
    grad.addColorStop(1, '#22262a');
  } else if (isStatic) {
    grad.addColorStop(0, '#9a9aa2');
    grad.addColorStop(1, '#5f5f68');
  } else {
    const c = body.color || MATERIALS[mat]?.color || '#b07b4f';
    grad.addColorStop(0, lighten(c, 0.18));
    grad.addColorStop(1, darken(c, 0.22));
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();

  const rng = mulberry32((hashSeed(body) * 4294967295) >>> 0);

  if (mat === 'glass') {
    // Shine streak.
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = Math.max(2, r * 0.14);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.72, -2.4, -1.5);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = Math.max(1.5, r * 0.08);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.55, 0.6, 1.1);
    ctx.stroke();
  } else if (mat === 'stone' || isStatic) {
    speckle(ctx, rng, 0, 0, r, Math.floor(r * 1.4), 'rgba(40, 40, 48, 0.25)');
    speckle(ctx, rng, 0, 0, r, Math.floor(r * 0.9), 'rgba(255, 255, 255, 0.14)');
  } else if (mat === 'rubber') {
    // Highlight arc.
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = r * 0.22;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.78, -2.5, -1.2);
    ctx.stroke();
  } else if (mat === 'metal') {
    // Rivets around the rim.
    ctx.fillStyle = 'rgba(50, 55, 62, 0.7)';
    const nRiv = Math.max(4, Math.floor(r / 6));
    for (let i = 0; i < nRiv; i++) {
      const a = (i / nRiv) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8, Math.max(1.5, r * 0.07), 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Wood grain rings.
    ctx.strokeStyle = 'rgba(90, 55, 25, 0.3)';
    for (let i = 1; i <= 3; i++) {
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, r * (0.35 + i * 0.2), 0.4, Math.PI * 1.7);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Rim stroke.
  ctx.strokeStyle = isStatic ? '#4c4c55' : (MATERIALS[mat]?.edge || '#7d5433');
  ctx.lineWidth = Math.max(1.5, r * 0.06);
  ctx.beginPath();
  ctx.arc(0, 0, r - ctx.lineWidth / 2, 0, Math.PI * 2);
  ctx.stroke();

  // Wheel: hub + spokes.
  if (isWheel) {
    ctx.strokeStyle = 'rgba(30, 30, 34, 0.85)';
    ctx.lineWidth = Math.max(2, r * 0.09);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.2, Math.sin(a) * r * 0.2);
      ctx.lineTo(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85);
      ctx.stroke();
    }
    ctx.fillStyle = '#3c4046';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#20242a';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Rotation marker: small tick on the rim so spin reads.
  ctx.strokeStyle = 'rgba(20, 16, 12, 0.65)';
  ctx.lineWidth = Math.max(2, r * 0.08);
  ctx.beginPath();
  ctx.moveTo(r * 0.55, 0);
  ctx.lineTo(r * 0.85, 0);
  ctx.stroke();

  ctx.restore();
}

function drawBoxBody(ctx, body) {
  const w = body.halfW * 2;
  const h = body.halfH * 2;
  const mat = body.material || 'wood';
  const isStatic = body.isStatic;
  const isWheel = body.label === 'wheel';
  const aspect = body.halfW / Math.max(body.halfH, 0.001);
  const isBeam = !isStatic && aspect >= 2.2;

  ctx.save();
  ctx.translate(body.pos.x, body.pos.y);
  ctx.rotate(body.angle);

  // Fill.
  if (isStatic) {
    // Earth/stone texture for bounds and static scenery.
    const g = ctx.createLinearGradient(0, -body.halfH, 0, body.halfH);
    g.addColorStop(0, '#8f8f98');
    g.addColorStop(1, '#5f5f6a');
    ctx.fillStyle = g;
  } else if (mat === 'glass') {
    ctx.fillStyle = 'rgba(191, 227, 234, 0.4)';
  } else {
    ctx.fillStyle = body.color || MATERIALS[mat]?.color || '#b07b4f';
  }
  ctx.fillRect(-body.halfW, -body.halfH, w, h);

  ctx.save();
  ctx.beginPath();
  ctx.rect(-body.halfW, -body.halfH, w, h);
  ctx.clip();
  const rng = mulberry32((hashSeed(body) * 4294967295) >>> 0);

  if (isStatic) {
    // Strata lines + speckles.
    ctx.strokeStyle = 'rgba(30, 30, 38, 0.18)';
    ctx.lineWidth = 1.5;
    const strata = Math.max(1, Math.floor(h / 28));
    for (let i = 1; i <= strata; i++) {
      const yy = -body.halfH + (h * i) / (strata + 1);
      ctx.beginPath();
      ctx.moveTo(-body.halfW, yy);
      for (let x = -body.halfW; x <= body.halfW; x += 24) {
        ctx.lineTo(x, yy + Math.sin(x * 0.05 + i) * 3);
      }
      ctx.stroke();
    }
    speckle(ctx, rng, 0, 0, Math.max(w, h) * 0.5, Math.floor((w * h) / 900), 'rgba(35, 35, 45, 0.25)');
    speckle(ctx, rng, 0, 0, Math.max(w, h) * 0.5, Math.floor((w * h) / 1400), 'rgba(255, 255, 255, 0.15)');
  } else if (mat === 'wood') {
    // Grain lines along the length.
    ctx.strokeStyle = 'rgba(95, 58, 28, 0.35)';
    ctx.lineWidth = 1.2;
    const lines = Math.max(1, Math.floor(h / 9));
    for (let i = 1; i <= lines; i++) {
      const yy = -body.halfH + (h * i) / (lines + 1);
      ctx.beginPath();
      ctx.moveTo(-body.halfW, yy);
      for (let x = -body.halfW; x <= body.halfW; x += 20) {
        ctx.lineTo(x, yy + Math.sin(x * 0.08 + i * 2.1) * 1.6);
      }
      ctx.stroke();
    }
    // End caps.
    ctx.fillStyle = 'rgba(70, 42, 20, 0.4)';
    ctx.fillRect(-body.halfW, -body.halfH, Math.min(8, w * 0.12), h);
    ctx.fillRect(body.halfW - Math.min(8, w * 0.12), -body.halfH, Math.min(8, w * 0.12), h);
    // Knot.
    if (w > 30 && h > 12 && rng() > 0.4) {
      ctx.strokeStyle = 'rgba(95, 58, 28, 0.45)';
      ctx.beginPath();
      ctx.ellipse((rng() - 0.5) * w * 0.5, (rng() - 0.5) * h * 0.4, 4, 2.5, 0.3, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (mat === 'metal') {
    // Vertical brushed gradient + rivets.
    const g = ctx.createLinearGradient(-body.halfW, 0, body.halfW, 0);
    g.addColorStop(0, 'rgba(255,255,255,0.22)');
    g.addColorStop(0.5, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.18)');
    ctx.fillStyle = g;
    ctx.fillRect(-body.halfW, -body.halfH, w, h);
    ctx.fillStyle = 'rgba(45, 50, 58, 0.8)';
    const nx = Math.max(2, Math.floor(w / 34));
    const ny = Math.max(2, Math.floor(h / 34));
    for (let i = 0; i <= nx; i++) {
      for (let j = 0; j <= ny; j++) {
        const px = -body.halfW + (w * i) / nx;
        const py = -body.halfH + (h * j) / ny;
        ctx.beginPath();
        ctx.arc(px, py, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (mat === 'rubber') {
    // Highlight arc along the top edge.
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = Math.min(6, h * 0.25);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-body.halfW + 4, -body.halfH + ctx.lineWidth);
    ctx.lineTo(body.halfW - 4, -body.halfH + ctx.lineWidth);
    ctx.stroke();
  } else if (mat === 'stone') {
    speckle(ctx, rng, 0, 0, Math.max(w, h) * 0.5, Math.floor((w * h) / 700), 'rgba(50, 50, 58, 0.3)');
    speckle(ctx, rng, 0, 0, Math.max(w, h) * 0.5, Math.floor((w * h) / 1100), 'rgba(255, 255, 255, 0.18)');
  } else if (mat === 'glass') {
    // Diagonal shine streak.
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = Math.max(2, Math.min(w, h) * 0.1);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-body.halfW * 0.6, body.halfH * 0.5);
    ctx.lineTo(body.halfW * 0.1, -body.halfH * 0.5);
    ctx.stroke();
  }
  ctx.restore();

  // Wheel box: hub + spokes.
  if (isWheel) {
    ctx.strokeStyle = 'rgba(25, 25, 30, 0.9)';
    ctx.lineWidth = Math.max(2, Math.min(w, h) * 0.08);
    const spokes = 6;
    for (let i = 0; i < spokes; i++) {
      const t = i / spokes;
      const sx = -body.halfW + w * t;
      ctx.beginPath();
      ctx.moveTo(sx, -body.halfH * 0.8);
      ctx.lineTo(sx, body.halfH * 0.8);
      ctx.stroke();
    }
    ctx.fillStyle = '#3c4046';
    ctx.beginPath();
    ctx.arc(0, 0, Math.min(w, h) * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1e2228';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Edge stroke + corner bolts for beams.
  ctx.strokeStyle = isStatic ? '#45454f' : (MATERIALS[mat]?.edge || '#7d5433');
  ctx.lineWidth = isStatic ? 2.5 : 2;
  ctx.strokeRect(-body.halfW, -body.halfH, w, h);
  if (isBeam) {
    ctx.fillStyle = 'rgba(35, 30, 25, 0.85)';
    const bx = body.halfW - Math.min(10, w * 0.1);
    const by = body.halfH - Math.min(10, h * 0.25);
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(sx * bx, sy * by, Math.min(3.5, h * 0.12), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // I-beam center stripe.
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-body.halfW, 0);
    ctx.lineTo(body.halfW, 0);
    ctx.stroke();
  }

  // Rotation marker along local +x.
  ctx.strokeStyle = 'rgba(20, 16, 12, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(body.halfW * 0.55, 0);
  ctx.lineTo(body.halfW * 0.92, 0);
  ctx.stroke();

  ctx.restore();
}

export function drawBody(ctx, body) {
  if (!body) return;
  if (body.kind === 'circle') drawCircleBody(ctx, body);
  else drawBoxBody(ctx, body);
}

// ---------- Joints ----------

function jointAnchorWorld(joint, body, local) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  const lx = local.x * c - local.y * s;
  const ly = local.x * s + local.y * c;
  return { x: body.pos.x + lx, y: body.pos.y + ly };
}

export function drawJoint(ctx, joint) {
  if (!joint || joint.broken) return;
  const a = jointAnchorWorld(joint, joint.bodyA, joint.localA);
  const b = jointAnchorWorld(joint, joint.bodyB, joint.localB);

  ctx.save();
  if (joint.type === 'weld') {
    // Faint link + bolt circles at both anchors.
    ctx.strokeStyle = 'rgba(60, 55, 50, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    for (const p of [a, b]) {
      ctx.fillStyle = '#4a4038';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#2a241f';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#8a8078';
      ctx.beginPath();
      ctx.arc(p.x - 1, p.y - 1, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (joint.type === 'spring') {
    // Zigzag coil between anchors.
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;
    const nx = -dy / len;
    const ny = dx / len;
    const coils = 7;
    const amp = Math.min(10, len * 0.12);
    ctx.strokeStyle = '#5d6570';
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    for (let i = 1; i <= coils * 2; i++) {
      const t = i / (coils * 2);
      const off = (i % 2 === 0 ? 0 : amp) * (i % 4 === 1 ? 1 : -1) * (i === coils * 2 ? 0 : 1);
      ctx.lineTo(a.x + dx * t + nx * off, a.y + dy * t + ny * off);
    }
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    // Anchor nubs.
    ctx.fillStyle = '#3c424a';
    for (const p of [a, b]) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (joint.type === 'rope') {
    // Sagging rope: quadratic curve with midpoint droop.
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const sag = Math.min(60, len * 0.18) + 8;
    const cx = mx;
    const cy = my + sag;
    ctx.strokeStyle = '#8a6f4d';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(cx, cy, b.x, b.y);
    ctx.stroke();
    ctx.fillStyle = '#6d5638';
    for (const p of [a, b]) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// ---------- Ghost preview ----------

const GHOST_SPECS = {
  ball:   { kind: 'circle', r: 26 },
  crate:  { kind: 'box', w: 52, h: 52 },
  plank:  { kind: 'box', w: 130, h: 18 },
  beam:   { kind: 'box', w: 170, h: 22 },
  wheel:  { kind: 'circle', r: 30 },
  spring: { kind: 'spring' },
  rope:   { kind: 'rope' },
  weld:   { kind: 'weld' },
};

export function drawGhost(ctx, tool, x, y, valid) {
  const spec = GHOST_SPECS[tool?.id];
  if (!spec) return;
  const tint = valid ? 'rgba(90, 220, 130, ' : 'rgba(235, 80, 70, ';
  ctx.save();
  ctx.globalAlpha = 0.4;

  if (spec.kind === 'circle') {
    ctx.fillStyle = tint + '0.35)';
    ctx.beginPath();
    ctx.arc(x, y, spec.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = tint + '0.9)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
    if (tool.id === 'wheel') {
      ctx.strokeStyle = tint + '0.7)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * spec.r * 0.25, y + Math.sin(a) * spec.r * 0.25);
        ctx.lineTo(x + Math.cos(a) * spec.r * 0.8, y + Math.sin(a) * spec.r * 0.8);
        ctx.stroke();
      }
    }
  } else if (spec.kind === 'box') {
    ctx.fillStyle = tint + '0.3)';
    ctx.fillRect(x - spec.w / 2, y - spec.h / 2, spec.w, spec.h);
    ctx.strokeStyle = tint + '0.9)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.strokeRect(x - spec.w / 2, y - spec.h / 2, spec.w, spec.h);
    ctx.setLineDash([]);
    if (tool.id === 'beam') {
      ctx.strokeStyle = tint + '0.6)';
      ctx.beginPath();
      ctx.moveTo(x - spec.w / 2 + 8, y);
      ctx.lineTo(x + spec.w / 2 - 8, y);
      ctx.stroke();
    }
  } else if (spec.kind === 'spring' || spec.kind === 'rope' || spec.kind === 'weld') {
    // Joint tools ghost: small marker at cursor.
    ctx.strokeStyle = tint + '0.9)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = tint + '0.5)';
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ---------- Aim line (wrecking ball drag) ----------

export function drawAimLine(ctx, x1, y1, x2, y2) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 90, 60, 0.85)';
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.setLineDash([]);
  // Arrowhead at the target end.
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const hl = 16;
  ctx.fillStyle = 'rgba(255, 90, 60, 0.9)';
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - hl * Math.cos(ang - 0.4), y2 - hl * Math.sin(ang - 0.4));
  ctx.lineTo(x2 - hl * Math.cos(ang + 0.4), y2 - hl * Math.sin(ang + 0.4));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ---------- Particles passthrough ----------

export function drawParticles(ctx, particleSystem) {
  if (particleSystem && typeof particleSystem.draw === 'function') {
    particleSystem.draw(ctx);
  }
}

// ---------- Color helpers ----------

function clamp255(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lighten(hex, amt) {
  const [r, g, b] = hexToRgb(hex);
  const f = (c) => clamp255(c + (255 - c) * amt);
  return `rgb(${f(r)}, ${f(g)}, ${f(b)})`;
}

function darken(hex, amt) {
  const [r, g, b] = hexToRgb(hex);
  const f = (c) => clamp255(c * (1 - amt));
  return `rgb(${f(r)}, ${f(g)}, ${f(b)})`;
}
