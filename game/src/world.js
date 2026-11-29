// TOPPLEWORKS — world construction: ground, starter scene, spawn helpers.
// Ground top surface sits at y = 660; everything above is play space.

import { WORLD, MATERIALS } from './config.js';
import {
  makeBall,
  makeBox,
  makePlank,
  makeStaticBox,
} from './physics.js';

export const GROUND_TOP = 660;

const PLAY = {
  minX: 16,
  maxX: WORLD.width - 16,
  minY: 16,
  maxY: GROUND_TOP - 16,
};

// ---------- Ground & bounds ----------

// Floor slab whose top face is at GROUND_TOP, plus inner side walls.
// Returns the static bodies that were added.
export function buildGround(world) {
  const bodies = [];
  const floor = makeStaticBox(WORLD.width / 2, GROUND_TOP + 30, WORLD.width, 60, 'stone');
  floor.label = 'ground';
  const wallL = makeStaticBox(8, WORLD.height / 2, 16, WORLD.height, 'stone');
  wallL.label = 'wall-left';
  const wallR = makeStaticBox(WORLD.width - 8, WORLD.height / 2, 16, WORLD.height, 'stone');
  wallR.label = 'wall-right';
  for (const b of [floor, wallL, wallR]) {
    world.addBody(b);
    bodies.push(b);
  }
  return bodies;
}

// ---------- Spawning ----------

const PART_SPECS = {
  ball:  { kind: 'circle', r: 22, material: 'rubber', label: 'ball' },
  crate: { kind: 'box', w: 56, h: 56, material: 'wood', label: 'crate' },
  plank: { kind: 'box', w: 120, h: 14, material: 'wood', label: 'plank' },
  beam:  { kind: 'box', w: 180, h: 18, material: 'metal', label: 'beam' },
  wheel: { kind: 'circle', r: 30, material: 'rubber', label: 'wheel' },
};

// Create a dynamic part of the given kind at (x, y) with rotation `angle`.
// Returns the body, or null when the spot is outside the play area.
export function spawnPart(world, kind, x, y, angle = 0) {
  const spec = PART_SPECS[kind];
  if (!spec) return null;
  if (x < PLAY.minX || x > PLAY.maxX || y < PLAY.minY || y > PLAY.maxY) return null;
  let body;
  if (spec.kind === 'circle') {
    body = makeBall(x, y, spec.r, spec.material, spec.label);
  } else {
    body = makeBox(x, y, spec.w, spec.h, spec.material, spec.label);
  }
  body.angle = angle;
  return world.addBody(body);
}

// Remove every dynamic body and all joints; static scenery stays.
export function clearDynamic(world) {
  for (let i = world.bodies.length - 1; i >= 0; i--) {
    if (!world.bodies[i].isStatic) world.bodies.splice(i, 1);
  }
  world.joints.length = 0;
  world.breakEvents.length = 0;
}

export function countParts(world) {
  let n = 0;
  for (const b of world.bodies) if (!b.isStatic) n++;
  return n;
}

export function totalMass(world) {
  let m = 0;
  for (const b of world.bodies) if (!b.isStatic) m += b.mass;
  return m;
}

// ---------- Starter scene ----------

// A lively free-play build waiting on screen one: wooden tower with a plank
// roof, a plank ramp leaning on a crate, two ground balls, a wheel parked on
// a plank "seesaw" between two crates, and a rope-suspended ball.
export function buildStarterScene(world, rng) {
  const j = () => (rng ? (rng() - 0.5) * 8 : 0);

  buildGround(world);

  // Wooden tower: three stacked crates + plank roof (x ~ 280).
  const towerX = 280;
  spawnPart(world, 'crate', towerX, GROUND_TOP - 28);
  spawnPart(world, 'crate', towerX, GROUND_TOP - 84);
  spawnPart(world, 'crate', towerX, GROUND_TOP - 140);
  spawnPart(world, 'plank', towerX, GROUND_TOP - 175);

  // Plank ramp leaning on a crate (rises to the right).
  spawnPart(world, 'crate', 560, GROUND_TOP - 28);
  spawnPart(world, 'plank', 500, 620, -0.35);

  // Two balls resting on the ground.
  spawnPart(world, 'ball', 140 + j(), GROUND_TOP - 22);
  spawnPart(world, 'ball', 195 + j(), GROUND_TOP - 22);

  // Plank seesaw: plank across two crates with a wheel parked on top.
  spawnPart(world, 'crate', 800, GROUND_TOP - 28);
  spawnPart(world, 'crate', 920, GROUND_TOP - 28);
  spawnPart(world, 'plank', 860, GROUND_TOP - 63);
  spawnPart(world, 'wheel', 850 + j(), GROUND_TOP - 100);

  // Rope-suspended ball hanging from a small metal anchor plate.
  const anchor = makeStaticBox(1120, 150, 44, 16, 'metal');
  anchor.label = 'anchor';
  world.addBody(anchor);
  const ball = spawnPart(world, 'ball', 1140 + j(), 300);
  if (ball) {
    world.rope(anchor, ball, { x: 1120, y: 158 }, { x: ball.pos.x, y: ball.pos.y });
  }

  return world.bodies;
}
