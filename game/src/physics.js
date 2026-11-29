// TOPPLEWORKS — custom 2D rigid-body engine.
// Plain {x, y} vectors, semi-implicit Euler, sequential-impulse contacts
// (circle-circle, circle-box, box-box SAT), weld/spring/rope joints, sleeping.

import { WORLD, MATERIALS } from './config.js';
import { mulberry32 } from './random.js';

// ---------- Vec helpers (plain {x, y} objects) ----------

export const Vec = {
  add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y }),
  sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y }),
  scale: (a, s) => ({ x: a.x * s, y: a.y * s }),
  dot: (a, b) => a.x * b.x + a.y * b.y,
  cross: (a, b) => a.x * b.y - a.y * b.x,
  length: (a) => Math.hypot(a.x, a.y),
  normalize(a) {
    const len = Math.hypot(a.x, a.y);
    return len > 1e-9 ? { x: a.x / len, y: a.y / len } : { x: 0, y: 0 };
  },
  rotate: (v, angle) => {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
  },
};

// ---------- Bodies ----------

function materialProps(material) {
  const m = MATERIALS[material] || MATERIALS.wood;
  return { density: m.density, friction: m.friction, restitution: m.restitution, color: m.color };
}

function makeBody(kind, x, y, material, label) {
  const props = materialProps(material);
  const body = {
    kind,
    pos: { x, y },
    vel: { x: 0, y: 0 },
    angle: 0,
    angVel: 0,
    mass: 0,
    invMass: 0,
    inertia: 0,
    invInertia: 0,
    material,
    restitution: props.restitution,
    friction: props.friction,
    color: props.color,
    label: label || material,
    isStatic: false,
    sleeping: false,
    sleepFrames: 0,
    radius: 0,
    halfW: 0,
    halfH: 0,
    force: { x: 0, y: 0 },
    torque: 0,
  };
  body.setMaterial = (mat) => {
    const p = materialProps(mat);
    body.material = mat;
    body.color = p.color;
    body.restitution = p.restitution;
    body.friction = p.friction;
    body.recalcMass();
  };
  body.applyForce = (fx, fy, at) => {
    if (body.isStatic || body.sleeping) return;
    body.force.x += fx;
    body.force.y += fy;
    if (at) body.torque += Vec.cross(Vec.sub(at, body.pos), { x: fx, y: fy });
  };
  body.applyImpulse = (ix, iy, at) => {
    if (body.isStatic) return;
    body.wake();
    body.vel.x += ix * body.invMass;
    body.vel.y += iy * body.invMass;
    if (at) body.angVel += body.invInertia * Vec.cross(Vec.sub(at, body.pos), { x: ix, y: iy });
  };
  body.wake = () => {
    if (body.sleeping) {
      body.sleeping = false;
      body.sleepFrames = 0;
    }
  };
  body.recalcMass = () => {
    const props = materialProps(body.material);
    const area = body.kind === 'circle'
      ? Math.PI * body.radius * body.radius
      : 4 * body.halfW * body.halfH;
    body.mass = props.density * area;
    body.invMass = body.isStatic || body.mass <= 0 ? 0 : 1 / body.mass;
    body.inertia = body.kind === 'circle'
      ? 0.5 * body.mass * body.radius * body.radius
      : (body.mass * (4 * body.halfW * body.halfW + 4 * body.halfH * body.halfH)) / 12;
    body.invInertia = body.isStatic || body.inertia <= 0 ? 0 : 1 / body.inertia;
  };
  return body;
}

export function makeBall(x, y, r, material = 'rubber', label) {
  const body = makeBody('circle', x, y, material, label);
  body.radius = r;
  body.recalcMass();
  return body;
}

export function makeBox(x, y, w, h, material = 'wood', label) {
  const body = makeBody('box', x, y, material, label);
  body.halfW = w / 2;
  body.halfH = h / 2;
  body.recalcMass();
  return body;
}

export function makePlank(x, y, w, h, angle = 0, material = 'wood', label) {
  const body = makeBox(x, y, w, h, material, label);
  body.angle = angle;
  return body;
}

export function makeStaticBox(x, y, w, h, material = 'stone') {
  const body = makeBox(x, y, w, h, material, 'static');
  body.isStatic = true;
  body.invMass = 0;
  body.invInertia = 0;
  return body;
}

// Point on body surface in world space (for render/particles).
export function bodyPoint(body, lx, ly) {
  const local = Vec.rotate({ x: lx, y: ly }, body.angle);
  return { x: body.pos.x + local.x, y: body.pos.y + local.y };
}

// ---------- Joints ----------

export function makeJoint(type, bodyA, bodyB, opts = {}) {
  const joint = {
    type,
    bodyA,
    bodyB,
    localA: opts.localA ? { ...opts.localA } : { x: 0, y: 0 },
    localB: opts.localB ? { ...opts.localB } : { x: 0, y: 0 },
    restLength: opts.restLength ?? 0,
    stiffness: opts.stiffness ?? 20,
    damping: opts.damping ?? 2,
    maxLength: opts.maxLength ?? Infinity,
    breakForce: opts.breakForce ?? Infinity,
    broken: false,
    // accumulated impulses, reset each substep
    accX: 0,
    accY: 0,
    acc: 0,
  };
  return joint;
}

function jointAnchor(joint, body, local) {
  const rotated = Vec.rotate(local, body.angle);
  return { x: body.pos.x + rotated.x, y: body.pos.y + rotated.y };
}

// ---------- World ----------

export class World {
  constructor(opts = {}) {
    this.width = opts.width ?? WORLD.width;
    this.height = opts.height ?? WORLD.height;
    this.gravity = opts.gravity ?? WORLD.gravity;
    this.fixedDt = WORLD.fixedTimestep;
    this.bodies = [];
    this.joints = [];
    this.breakEvents = [];
    this.accumulator = 0;
    this.time = 0;
    this._contacts = [];
    this._rand = mulberry32(opts.seed ?? 1);
    this._buildBounds();
  }

  _buildBounds() {
    // Floor: top surface at y = height. Side walls inside the edges.
    this.floor = makeStaticBox(this.width / 2, this.height + 40, this.width + 200, 80, 'stone');
    this.floor.label = 'floor';
    this.wallLeft = makeStaticBox(-40, this.height / 2, 80, this.height * 3, 'stone');
    this.wallLeft.label = 'wall-left';
    this.wallRight = makeStaticBox(this.width + 40, this.height / 2, 80, this.height * 3, 'stone');
    this.wallRight.label = 'wall-right';
    this.boundsBodies = [this.floor, this.wallLeft, this.wallRight];
  }

  addBody(body) {
    if (this.bodies.length >= WORLD.maxBodies) return null;
    this.bodies.push(body);
    return body;
  }

  removeBody(body) {
    const i = this.bodies.indexOf(body);
    if (i >= 0) this.bodies.splice(i, 1);
    for (let j = this.joints.length - 1; j >= 0; j--) {
      const jt = this.joints[j];
      if (jt.bodyA === body || jt.bodyB === body || jt.broken) this.joints.splice(j, 1);
    }
  }

  addJoint(joint) {
    if (this.joints.length >= WORLD.maxJoints) return null;
    this.joints.push(joint);
    return joint;
  }

  weld(bodyA, bodyB, worldPoint, breakForce = Infinity) {
    const localA = Vec.rotate(Vec.sub(worldPoint, bodyA.pos), -bodyA.angle);
    const localB = Vec.rotate(Vec.sub(worldPoint, bodyB.pos), -bodyB.angle);
    return this.addJoint(makeJoint('weld', bodyA, bodyB, { localA, localB, breakForce }));
  }

  spring(bodyA, bodyB, worldPointA, worldPointB, opts = {}) {
    const localA = Vec.rotate(Vec.sub(worldPointA, bodyA.pos), -bodyA.angle);
    const localB = Vec.rotate(Vec.sub(worldPointB, bodyB.pos), -bodyB.angle);
    const pa = jointAnchor(null, bodyA, localA);
    const pb = jointAnchor(null, bodyB, localB);
    const restLength = Vec.length(Vec.sub(pb, pa));
    return this.addJoint(makeJoint('spring', bodyA, bodyB, { localA, localB, restLength, ...opts }));
  }

  rope(bodyA, bodyB, worldPointA, worldPointB, opts = {}) {
    const localA = Vec.rotate(Vec.sub(worldPointA, bodyA.pos), -bodyA.angle);
    const localB = Vec.rotate(Vec.sub(worldPointB, bodyB.pos), -bodyB.angle);
    const pa = jointAnchor(null, bodyA, localA);
    const pb = jointAnchor(null, bodyB, localB);
    const maxLength = Vec.length(Vec.sub(pb, pa));
    return this.addJoint(makeJoint('rope', bodyA, bodyB, { localA, localB, maxLength, ...opts }));
  }

  bodyAt(x, y) {
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i];
      if (b.kind === 'circle') {
        const dx = x - b.pos.x;
        const dy = y - b.pos.y;
        if (dx * dx + dy * dy <= b.radius * b.radius) return b;
      } else {
        const local = Vec.rotate({ x: x - b.pos.x, y: y - b.pos.y }, -b.angle);
        if (Math.abs(local.x) <= b.halfW && Math.abs(local.y) <= b.halfH) return b;
      }
    }
    return null;
  }

  clear() {
    this.bodies = [];
    this.joints = [];
    this.breakEvents = [];
    this.accumulator = 0;
    this.time = 0;
  }

  // Advance by dt seconds using fixed substeps of WORLD.fixedTimestep.
  step(dt) {
    this.accumulator += Math.min(dt, 0.25);
    while (this.accumulator >= this.fixedDt) {
      this._substep(this.fixedDt);
      this.accumulator -= this.fixedDt;
    }
  }

  _substep(dt) {
    const all = this.boundsBodies.concat(this.bodies);
    this.breakEvents = [];

    // Reset joint accumulators.
    for (const j of this.joints) {
      j.accX = 0;
      j.accY = 0;
      j.acc = 0;
      j.broken = false;
    }

    // 1. Forces -> velocities (gravity + spring forces + applied forces).
    for (const b of all) {
      if (b.isStatic || b.sleeping) continue;
      b.vel.y += this.gravity * dt;
      b.vel.x += (b.force.x / Math.max(b.mass, 1e-9)) * dt;
      b.vel.y += (b.force.y / Math.max(b.mass, 1e-9)) * dt;
      b.angVel += (b.torque / Math.max(b.inertia, 1e-9)) * dt;
      b.force.x = 0;
      b.force.y = 0;
      b.torque = 0;
    }
    this._applySprings(dt);

    // 2. Broad + narrow phase -> contacts.
    this._contacts = [];
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i];
        const b = all[j];
        if (a.isStatic && b.isStatic) continue;
        if (a.sleeping && b.sleeping) continue;
        const c = this._collide(a, b);
        if (c) this._contacts.push(c);
      }
    }

    // Wake sleepers touched by movers.
    for (const c of this._contacts) {
      const va = c.a.vel;
      const vb = c.b.vel;
      const speed = Math.hypot(vb.x - va.x, vb.y - va.y) + Math.abs(c.b.angVel) * 10 + Math.abs(c.a.angVel) * 10;
      if (c.a.sleeping && !c.b.isStatic && speed > 8) c.a.wake();
      if (c.b.sleeping && !c.a.isStatic && speed > 8) c.b.wake();
    }

    // 3. Velocity iterations.
    for (let iter = 0; iter < 4; iter++) {
      for (const jt of this.joints) {
        if (!jt.broken) this._solveJointVelocity(jt, dt);
      }
      for (const c of this._contacts) this._solveContactVelocity(c);
    }

    // Check weld breaks after velocity solve.
    for (const jt of this.joints) {
      if (jt.type === 'weld' && !jt.broken && jt.breakForce !== Infinity) {
        const impulse = Math.hypot(jt.accX, jt.accY);
        if (impulse > jt.breakForce * dt) {
          jt.broken = true;
          this.breakEvents.push({ joint: jt, impulse });
        }
      }
    }
    this.joints = this.joints.filter((jt) => !jt.broken);

    // 4. Integrate positions.
    for (const b of all) {
      if (b.isStatic || b.sleeping) continue;
      b.pos.x += b.vel.x * dt;
      b.pos.y += b.vel.y * dt;
      b.angle += b.angVel * dt;
    }

    // 5. Position iterations.
    for (let iter = 0; iter < 2; iter++) {
      for (const c of this._contacts) this._correctContactPosition(c);
      for (const jt of this.joints) this._correctJointPosition(jt);
    }

    // 6. Sleep bookkeeping.
    for (const b of this.bodies) {
      if (b.isStatic) continue;
      const speed = Math.hypot(b.vel.x, b.vel.y);
      const spin = Math.abs(b.angVel);
      if (speed < 4 && spin < 0.08) {
        b.sleepFrames++;
        if (b.sleepFrames > 240) b.sleeping = true; // ~2s at 120Hz
      } else {
        b.sleepFrames = 0;
        b.sleeping = false;
      }
    }

    this.time += dt;
  }

  // ---------- Collision detection ----------

  _aabb(b) {
    if (b.kind === 'circle') {
      return { minX: b.pos.x - b.radius, maxX: b.pos.x + b.radius, minY: b.pos.y - b.radius, maxY: b.pos.y + b.radius };
    }
    const c = Math.abs(Math.cos(b.angle));
    const s = Math.abs(Math.sin(b.angle));
    const ex = b.halfW * c + b.halfH * s;
    const ey = b.halfW * s + b.halfH * c;
    return { minX: b.pos.x - ex, maxX: b.pos.x + ex, minY: b.pos.y - ey, maxY: b.pos.y + ey };
  }

  _collide(a, b) {
    const aa = this._aabb(a);
    const ab = this._aabb(b);
    if (aa.maxX < ab.minX || ab.maxX < aa.minX || aa.maxY < ab.minY || ab.maxY < aa.minY) return null;
    if (a.kind === 'circle' && b.kind === 'circle') return this._collideCircles(a, b);
    if (a.kind === 'circle' && b.kind === 'box') return this._collideCircleBox(a, b);
    if (a.kind === 'box' && b.kind === 'circle') {
      const c = this._collideCircleBox(b, a);
      return c
        ? { ...c, a: c.b, b: c.a, nx: -c.nx, ny: -c.ny, rAx: c.rBx, rAy: c.rBy, rBx: c.rAx, rBy: c.rAy }
        : null;
    }
    return this._collideBoxes(a, b);
  }

  _collideCircles(a, b) {
    const dx = b.pos.x - a.pos.x;
    const dy = b.pos.y - a.pos.y;
    const dist = Math.hypot(dx, dy);
    const minDist = a.radius + b.radius;
    if (dist >= minDist) return null;
    const n = dist > 1e-9 ? { x: dx / dist, y: dy / dist } : { x: 0, y: -1 };
    const pen = minDist - dist;
    const px = a.pos.x + n.x * (a.radius - pen * 0.5);
    const py = a.pos.y + n.y * (a.radius - pen * 0.5);
    return this._makeContact(a, b, px, py, n.x, n.y, pen);
  }

  _collideCircleBox(circle, box) {
    // Circle center in box-local space.
    const d = Vec.sub(circle.pos, box.pos);
    const local = Vec.rotate(d, -box.angle);
    const cx = Math.max(-box.halfW, Math.min(box.halfW, local.x));
    const cy = Math.max(-box.halfH, Math.min(box.halfH, local.y));
    let nxL;
    let nyL;
    let pen;
    const ddx = local.x - cx;
    const ddy = local.y - cy;
    const distSq = ddx * ddx + ddy * ddy;
    if (distSq > 1e-12) {
      // Closest point on the box; normal points circle -> box.
      const dist = Math.sqrt(distSq);
      if (dist >= circle.radius) return null;
      nxL = -ddx / dist;
      nyL = -ddy / dist;
      pen = circle.radius - dist;
    } else {
      // Center inside the box: exit along the shallowest face.
      const px = box.halfW - Math.abs(local.x);
      const py = box.halfH - Math.abs(local.y);
      if (px < py) {
        nxL = -(Math.sign(local.x) || 1);
        nyL = 0;
        pen = px + circle.radius;
      } else {
        nxL = 0;
        nyL = -(Math.sign(local.y) || 1);
        pen = py + circle.radius;
      }
    }
    const n = Vec.rotate({ x: nxL, y: nyL }, box.angle);
    const cp = Vec.add(circle.pos, Vec.scale(n, -circle.radius * 0.5));
    return this._makeContact(circle, box, cp.x, cp.y, n.x, n.y, pen);
  }

  _collideBoxes(a, b) {
    // SAT over the 4 box axes. Returns contact with MTV normal a->b.
    const axesA = this._boxAxes(a);
    const axesB = this._boxAxes(b);
    const vertsA = this._boxVerts(a);
    const vertsB = this._boxVerts(b);

    let bestOverlap = Infinity;
    let bestAxis = null;
    const axes = [axesA[0], axesA[1], axesB[0], axesB[1]];
    for (const axis of axes) {
      const projA = this._project(vertsA, axis);
      const projB = this._project(vertsB, axis);
      const overlap = Math.min(projA.max, projB.max) - Math.max(projA.min, projB.min);
      if (overlap <= 0) return null;
      if (overlap < bestOverlap) {
        bestOverlap = overlap;
        bestAxis = axis;
      }
    }
    // Orient normal from a to b.
    let nx = bestAxis.x;
    let ny = bestAxis.y;
    const dc = Vec.sub(b.pos, a.pos);
    if (Vec.dot(dc, { x: nx, y: ny }) < 0) {
      nx = -nx;
      ny = -ny;
    }
    // Contact point: average of vertices of each box lying inside the other.
    // Falls back to support-point midpoint for edge-edge contacts.
    const cp = this._boxContactPoint(a, b, vertsA, vertsB, nx, ny);
    return this._makeContact(a, b, cp.x, cp.y, nx, ny, bestOverlap);
  }

  _pointInBox(p, box, margin = 0.5) {
    const local = Vec.rotate(Vec.sub(p, box.pos), -box.angle);
    return Math.abs(local.x) <= box.halfW + margin && Math.abs(local.y) <= box.halfH + margin;
  }

  _boxContactPoint(a, b, vertsA, vertsB, nx, ny) {
    const pts = [];
    for (const v of vertsA) if (this._pointInBox(v, b)) pts.push(v);
    for (const v of vertsB) if (this._pointInBox(v, a)) pts.push(v);
    if (pts.length > 0) {
      let sx = 0;
      let sy = 0;
      for (const p of pts) {
        sx += p.x;
        sy += p.y;
      }
      return { x: sx / pts.length, y: sy / pts.length };
    }
    const supA = this._support(vertsA, { x: nx, y: ny });
    const supB = this._support(vertsB, { x: -nx, y: -ny });
    return { x: (supA.x + supB.x) * 0.5, y: (supA.y + supB.y) * 0.5 };
  }

  _boxAxes(b) {
    const c = Math.cos(b.angle);
    const s = Math.sin(b.angle);
    return [
      { x: c, y: s },   // local x axis
      { x: -s, y: c },  // local y axis
    ];
  }

  _boxVerts(b) {
    const pts = [];
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const local = { x: sx * b.halfW, y: sy * b.halfH };
        const w = Vec.rotate(local, b.angle);
        pts.push({ x: b.pos.x + w.x, y: b.pos.y + w.y });
      }
    }
    return pts;
  }

  _project(verts, axis) {
    let min = Infinity;
    let max = -Infinity;
    for (const v of verts) {
      const d = v.x * axis.x + v.y * axis.y;
      if (d < min) min = d;
      if (d > max) max = d;
    }
    return { min, max };
  }

  _support(verts, dir) {
    let best = verts[0];
    let bestDot = -Infinity;
    for (const v of verts) {
      const d = v.x * dir.x + v.y * dir.y;
      if (d > bestDot) {
        bestDot = d;
        best = v;
      }
    }
    return best;
  }

  _makeContact(a, b, px, py, nx, ny, pen) {
    const mu = Math.sqrt(a.friction * b.friction);
    const e = Math.min(a.restitution, b.restitution);
    const rAx = px - a.pos.x;
    const rAy = py - a.pos.y;
    const rBx = px - b.pos.x;
    const rBy = py - b.pos.y;
    // Relative velocity at contact.
    const vax = a.vel.x - a.angVel * rAy;
    const vay = a.vel.y + a.angVel * rAx;
    const vbx = b.vel.x - b.angVel * rBy;
    const vby = b.vel.y + b.angVel * rBx;
    const rvx = vbx - vax;
    const rvy = vby - vay;
    const vn = rvx * nx + rvy * ny;
    return {
      a,
      b,
      px,
      py,
      nx,
      ny,
      pen,
      mu,
      restitution: vn < -60 ? e : 0,
      vn0: vn,
      jn: 0,
      jt: 0,
      rAx,
      rAy,
      rBx,
      rBy,
    };
  }

  // ---------- Constraint solving ----------

  // Effective mass along direction (nx, ny) at contact offsets.
  _kn(a, b, rxA, ryA, rxB, ryB, nx, ny) {
    const ia = a.sleeping ? 0 : a.invMass;
    const ib = b.sleeping ? 0 : b.invMass;
    const iia = a.sleeping ? 0 : a.invInertia;
    const iib = b.sleeping ? 0 : b.invInertia;
    const rnA = rxA * ny - ryA * nx;
    const rnB = rxB * ny - ryB * nx;
    return ia + ib + iia * rnA * rnA + iib * rnB * rnB;
  }

  _applyImpulse(a, b, jx, jy, rxA, ryA, rxB, ryB) {
    // +j on b, -j on a. Sleeping bodies act as infinite mass.
    if (!b.isStatic && !b.sleeping) {
      b.vel.x += jx * b.invMass;
      b.vel.y += jy * b.invMass;
      b.angVel += b.invInertia * (rxB * jy - ryB * jx);
    }
    if (!a.isStatic && !a.sleeping) {
      a.vel.x -= jx * a.invMass;
      a.vel.y -= jy * a.invMass;
      a.angVel -= a.invInertia * (rxA * jy - ryA * jx);
    }
  }

  _relVelAt(a, b, c) {
    const vax = a.vel.x - a.angVel * c.rAy;
    const vay = a.vel.y + a.angVel * c.rAx;
    const vbx = b.vel.x - b.angVel * c.rBy;
    const vby = b.vel.y + b.angVel * c.rBx;
    return { x: vbx - vax, y: vby - vay };
  }

  _solveContactVelocity(c) {
    const { a, b } = c;
    const kn = this._kn(a, b, c.rAx, c.rAy, c.rBx, c.rBy, c.nx, c.ny);
    if (kn <= 0) return;
    const rv = this._relVelAt(a, b, c);
    const vn = rv.x * c.nx + rv.y * c.ny;
    // Restitution bias: desired separating speed = -e * vn0 (vn0 < 0 approaching).
    const bias = c.restitution !== 0 ? -c.restitution * c.vn0 : 0;
    let dj = -(vn - bias) / kn;
    const old = c.jn;
    c.jn = Math.max(0, old + dj);
    dj = c.jn - old;
    this._applyImpulse(a, b, c.nx * dj, c.ny * dj, c.rAx, c.rAy, c.rBx, c.rBy);

    // Friction.
    const tx = -c.ny;
    const ty = c.nx;
    const kt = this._kn(a, b, c.rAx, c.rAy, c.rBx, c.rBy, tx, ty);
    if (kt <= 0) return;
    const rv2 = this._relVelAt(a, b, c);
    const vt = rv2.x * tx + rv2.y * ty;
    let djt = -vt / kt;
    const maxF = c.mu * c.jn;
    const oldT = c.jt;
    c.jt = Math.max(-maxF, Math.min(maxF, oldT + djt));
    djt = c.jt - oldT;
    this._applyImpulse(a, b, tx * djt, ty * djt, c.rAx, c.rAy, c.rBx, c.rBy);
  }

  _correctContactPosition(c) {
    const { a, b } = c;
    const slop = 0.5;
    const percent = 0.8;
    const corr = Math.max(c.pen - slop, 0) * percent;
    if (corr <= 0) return;
    const kn = this._kn(a, b, c.rAx, c.rAy, c.rBx, c.rBy, c.nx, c.ny);
    if (kn <= 0) return;
    const lambda = corr / kn;
    // Position correction via pseudo-impulse (includes angular response).
    const jx = c.nx * lambda;
    const jy = c.ny * lambda;
    if (!b.isStatic && !b.sleeping) {
      b.pos.x += jx * b.invMass;
      b.pos.y += jy * b.invMass;
      b.angle += b.invInertia * (c.rBx * jy - c.rBy * jx);
    }
    if (!a.isStatic && !a.sleeping) {
      a.pos.x -= jx * a.invMass;
      a.pos.y -= jy * a.invMass;
      a.angle -= a.invInertia * (c.rAx * jy - c.rAy * jx);
    }
  }

  // Weld: keep the two world anchors coincident (2 axis constraints).
  _solveWeld(jt, dt) {
    const a = jt.bodyA;
    const b = jt.bodyB;
    const pa = jointAnchor(jt, a, jt.localA);
    const pb = jointAnchor(jt, b, jt.localB);
    const rAx = pa.x - a.pos.x;
    const rAy = pa.y - a.pos.y;
    const rBx = pb.x - b.pos.x;
    const rBy = pb.y - b.pos.y;
    const vax = a.vel.x - a.angVel * rAy;
    const vay = a.vel.y + a.angVel * rAx;
    const vbx = b.vel.x - b.angVel * rBy;
    const vby = b.vel.y + b.angVel * rBx;
    const rvx = vbx - vax;
    const rvy = vby - vay;

    for (const axis of [{ x: 1, y: 0 }, { x: 0, y: 1 }]) {
      const kn = this._kn(a, b, rAx, rAy, rBx, rBy, axis.x, axis.y);
      if (kn <= 0) continue;
      const vn = rvx * axis.x + rvy * axis.y;
      const key = axis.x === 1 ? 'accX' : 'accY';
      const old = jt[key];
      jt[key] = old - vn / kn;
      const djj = jt[key] - old;
      this._applyImpulse(a, b, axis.x * djj, axis.y * djj, rAx, rAy, rBx, rBy);
    }
    jt.acc = Math.hypot(jt.accX, jt.accY);
    void dt;
  }

  _solveRope(jt) {
    const a = jt.bodyA;
    const b = jt.bodyB;
    const pa = jointAnchor(jt, a, jt.localA);
    const pb = jointAnchor(jt, b, jt.localB);
    const d = Vec.sub(pb, pa);
    const dist = Vec.length(d);
    if (dist <= jt.maxLength || dist < 1e-9) return;
    const n = { x: d.x / dist, y: d.y / dist };
    const rAx = pa.x - a.pos.x;
    const rAy = pa.y - a.pos.y;
    const rBx = pb.x - b.pos.x;
    const rBy = pb.y - b.pos.y;
    const kn = this._kn(a, b, rAx, rAy, rBx, rBy, n.x, n.y);
    if (kn <= 0) return;
    const rvx = (b.vel.x - b.angVel * rBy) - (a.vel.x - a.angVel * rAy);
    const rvy = (b.vel.y + b.angVel * rBx) - (a.vel.y + a.angVel * rAx);
    const vn = rvx * n.x + rvy * n.y;
    if (vn <= 0) return; // not stretching
    const dj = -vn / kn;
    jt.acc += Math.abs(dj);
    this._applyImpulse(a, b, n.x * dj, n.y * dj, rAx, rAy, rBx, rBy);
  }

  _solveJointVelocity(jt, dt) {
    if (jt.type === 'weld') {
      this._solveWeld(jt, dt);
    } else if (jt.type === 'rope') {
      this._solveRope(jt);
    }
    // springs handled as forces in _applySprings
  }

  _correctJointPosition(jt) {
    const a = jt.bodyA;
    const b = jt.bodyB;
    if (jt.type === 'weld') {
      const pa = jointAnchor(jt, a, jt.localA);
      const pb = jointAnchor(jt, b, jt.localB);
      const dx = pb.x - pa.x;
      const dy = pb.y - pa.y;
      const dist = Math.hypot(dx, dy);
      const ma = a.isStatic || a.sleeping ? 0 : a.invMass;
      const mb = b.isStatic || b.sleeping ? 0 : b.invMass;
      if (ma + mb <= 0 || dist < 1e-9) return;
      // Route through the contact position solver so angular error is
      // corrected too (plain translation lets welded structures fold).
      const nx = -dx / dist;
      const ny = -dy / dist;
      const px = (pa.x + pb.x) / 2;
      const py = (pa.y + pb.y) / 2;
      this._correctContactPosition({
        a,
        b,
        px,
        py,
        nx,
        ny,
        pen: dist,
        rAx: px - a.pos.x,
        rAy: py - a.pos.y,
        rBx: px - b.pos.x,
        rBy: py - b.pos.y,
      });
    } else if (jt.type === 'rope') {
      const pa = jointAnchor(jt, a, jt.localA);
      const pb = jointAnchor(jt, b, jt.localB);
      const d = Vec.sub(pb, pa);
      const dist = Vec.length(d);
      if (dist <= jt.maxLength || dist < 1e-9) return;
      const n = { x: d.x / dist, y: d.y / dist };
      const excess = dist - jt.maxLength;
      const ma = a.isStatic || a.sleeping ? 0 : a.invMass;
      const mb = b.isStatic || b.sleeping ? 0 : b.invMass;
      const m = ma + mb;
      if (m <= 0) return;
      const corrX = (n.x * excess * ma) / m;
      const corrY = (n.y * excess * ma) / m;
      if (!a.isStatic && !a.sleeping) {
        a.pos.x += corrX;
        a.pos.y += corrY;
      }
      if (!b.isStatic && !b.sleeping) {
        b.pos.x -= (n.x * excess * mb) / m;
        b.pos.y -= (n.y * excess * mb) / m;
      }
    }
  }

  // Springs as damped forces along the anchor line.
  _applySprings(dt) {
    for (const jt of this.joints) {
      if (jt.type !== 'spring' || jt.broken) continue;
      const a = jt.bodyA;
      const b = jt.bodyB;
      const pa = jointAnchor(jt, a, jt.localA);
      const pb = jointAnchor(jt, b, jt.localB);
      const d = Vec.sub(pb, pa);
      const dist = Vec.length(d);
      if (dist < 1e-9) continue;
      const n = { x: d.x / dist, y: d.y / dist };
      // Relative velocity along the spring.
      const rAx = pa.x - a.pos.x;
      const rAy = pa.y - a.pos.y;
      const rBx = pb.x - b.pos.x;
      const rBy = pb.y - b.pos.y;
      const vax = a.vel.x - a.angVel * rAy;
      const vay = a.vel.y + a.angVel * rAx;
      const vbx = b.vel.x - b.angVel * rBy;
      const vby = b.vel.y + b.angVel * rBx;
      const rel = (vbx - vax) * n.x + (vby - vay) * n.y;
      const stretch = dist - jt.restLength;
      const f = -jt.stiffness * stretch - jt.damping * rel;
      const jx = n.x * f * dt;
      const jy = n.y * f * dt;
      this._applyImpulse(a, b, -jx, -jy, rAx, rAy, rBx, rBy);
    }
  }
}

// Test-world factory for the smoke test (not used by the game itself).
export function createTestWorld(opts = {}) {
  return new World(opts);
}
