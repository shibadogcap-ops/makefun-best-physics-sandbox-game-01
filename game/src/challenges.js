// TOPPLEWORKS — the five challenges: scene setup, per-frame win/lose checks,
// scoring and stars. updateChallenge only reads bodies and mutates state.

import { WORLD } from './config.js';
import {
  makeBall,
  makeBox,
  makeStaticBox,
} from './physics.js';
import {
  buildGround,
  clearDynamic,
  spawnPart,
  GROUND_TOP,
} from './world.js';

export const CHALLENGE_LIST = [
  {
    id: 'bridge',
    title: 'Bridge the Gap',
    blurb: 'Span the 260px chasm and drive the cart across.',
    goal: 'Get the cart across the gap without it falling in.',
    par: 90,
    buildHint: 'Lay planks or beams across the chasm, then push the cart over them!',
  },
  {
    id: 'tower',
    title: 'Tower vs Quake',
    blurb: 'Build a tower to the marker line, then survive the quake.',
    goal: 'Reach the marker height and keep a block standing after the quake.',
    par: 120,
    buildHint: 'Stack crates and beams up to the dashed line at y=220, then press Start Quake!',
  },
  {
    id: 'knockdown',
    title: 'Knock-Down',
    blurb: 'Topple every target with only 3 balls.',
    goal: 'Knock over all targets before you run out of balls.',
    par: 60,
    buildHint: 'Click to launch a ball — topple all 5 targets with just 3 shots!',
  },
  {
    id: 'domino',
    title: 'Domino Run',
    blurb: 'Set off a chain reaction that rings the bell.',
    goal: 'Ring the bell by toppling the domino chain.',
    par: 45,
    buildHint: 'Push the ball into the first domino and let the chain do the work!',
  },
  {
    id: 'wrecking',
    title: 'Wrecking Crew',
    blurb: 'Demolish the fortress under a parts budget.',
    goal: 'Destroy every fortress block without exceeding the parts budget.',
    par: 90,
    buildHint: 'Place at most 8 parts plus the wrecking ball to flatten the fort!',
  },
];

const PAR_BY_ID = Object.fromEntries(CHALLENGE_LIST.map((c) => [c.id, c.par]));

const QUAKE_DURATION = 2.0;
const QUAKE_STRENGTH = 550;
const SETTLE_TIME = 1.4;

// ---------- Quake ----------

let _quakePhase = 0;

// Horizontal sinusoidal shaking applied to every dynamic body. Call once per
// frame while the quake is active; strength scales with body mass.
export function applyQuake(world, strength, dt) {
  _quakePhase += dt * 11;
  const t = _quakePhase;
  for (const b of world.bodies) {
    if (b.isStatic) continue;
    b.wake();
    b.applyForce(
      strength * b.mass * Math.sin(t),
      strength * b.mass * 0.22 * Math.sin(t * 0.9 + 1)
    );
  }
}

// ---------- Scene construction ----------

function baseState(id) {
  return {
    id,
    targets: [],
    cart: null,
    bell: null,
    markerY: null,
    partsUsed: 0,
    partsBudget: 24,
    ballsLeft: null,
    status: 'playing',
    score: 0,
    stars: 0,
    elapsed: 0,
    par: PAR_BY_ID[id] ?? 60,
    quakeArmed: false,
    quakeActive: false,
    quakeTimer: 0,
    quakeSettle: 0,
  };
}

function resetWorld(world) {
  clearDynamic(world);
  // clearDynamic keeps static scenery; challenge scenes rebuild their own.
  world.bodies.length = 0;
  world.breakEvents.length = 0;
}

function addStatic(world, body) {
  world.addBody(body);
  return body;
}

function setupBridge(world) {
  const state = baseState('bridge');
  state.partsBudget = 24;
  // Two ledges with a 260px chasm between x=510 and x=770.
  const left = makeStaticBox(255, GROUND_TOP + 50, 510, 100, 'stone');
  left.label = 'ledge-left';
  const right = makeStaticBox(1025, GROUND_TOP + 50, 510, 100, 'stone');
  right.label = 'ledge-right';
  addStatic(world, left);
  addStatic(world, right);

  // Cart: metal chassis welded to two wheels, parked on the left ledge.
  const chassis = makeBox(300, 617, 76, 26, 'metal', 'cart');
  const wheelA = makeBall(270, GROUND_TOP - 15, 15, 'rubber', 'cart-wheel');
  const wheelB = makeBall(330, GROUND_TOP - 15, 15, 'rubber', 'cart-wheel');
  world.addBody(chassis);
  world.addBody(wheelA);
  world.addBody(wheelB);
  // Two weld points per wheel lock it rigidly to the chassis (single-point
  // welds let the wheel orbit and the cart explodes).
  for (const wx of [270, 330]) {
    const wheel = wx === 270 ? wheelA : wheelB;
    world.weld(chassis, wheel, { x: wx, y: GROUND_TOP - 30 });
    world.weld(chassis, wheel, { x: wx + 6, y: GROUND_TOP - 30 });
  }

  state.cart = chassis;
  state.targets = [chassis];
  state.goalX = 820;
  return state;
}

function setupTower(world) {
  const state = baseState('tower');
  state.partsBudget = 24;
  buildGround(world);
  state.markerY = 220;
  return state;
}

function setupKnockdown(world) {
  const state = baseState('knockdown');
  state.partsBudget = 20;
  state.ballsLeft = 3;
  buildGround(world);
  // Raised platform so standing targets sit above the y=500 fall line.
  const platform = makeStaticBox(1018, GROUND_TOP - 200, 300, 40, 'wood');
  platform.label = 'platform';
  addStatic(world, platform);

  // 2-2-1 crate pyramid on the platform (top surface at y=440).
  const spots = [
    [990, 412], [1046, 412],
    [990, 356], [1046, 356],
    [1018, 300],
  ];
  for (const [x, y] of spots) {
    const b = spawnPart(world, 'crate', x, y, 0);
    if (b) state.targets.push(b);
  }
  state.targetStart = state.targets.map((b) => ({ x: b.pos.x, y: b.pos.y }));
  return state;
}

function setupDomino(world) {
  const state = baseState('domino');
  state.partsBudget = 20;
  buildGround(world);

  // Ten thin dominoes standing in a row.
  for (let i = 0; i < 10; i++) {
    const d = makeBox(640 + i * 40, GROUND_TOP - 35, 14, 70, 'wood', 'domino');
    world.addBody(d);
    state.targets.push(d);
  }
  // Bell: static metal sphere at the end of the run.
  const bell = makeBall(1105, 595, 22, 'metal', 'bell');
  bell.isStatic = true;
  bell.invMass = 0;
  bell.invInertia = 0;
  world.addBody(bell);
  state.bell = bell;
  // Starter ball the player pushes into the chain.
  state.ball = spawnPart(world, 'ball', 585, GROUND_TOP - 28, 0);
  return state;
}

function setupWrecking(world) {
  const state = baseState('wrecking');
  state.partsBudget = 8;
  buildGround(world);
  // Fortress platform (top at y=470) so standing blocks sit above y=500.
  const platform = makeStaticBox(1006, GROUND_TOP - 160, 340, 60, 'stone');
  platform.label = 'platform';
  addStatic(world, platform);

  const crate = (x, y) => {
    const b = spawnPart(world, 'crate', x, y, 0);
    if (b) state.targets.push(b);
  };
  // Stepped fortress: 5 + 4 + 3 + 2 crates plus a plank roof (~15 blocks).
  for (const x of [900, 956, 1012, 1068, 1124]) crate(x, 442);
  for (const x of [928, 984, 1040, 1096]) crate(x, 386);
  for (const x of [956, 1012, 1068]) crate(x, 330);
  for (const x of [984, 1040]) crate(x, 274);
  const roof = spawnPart(world, 'plank', 1012, 239, 0);
  if (roof) state.targets.push(roof);

  // One heavy wrecking ball, parked on the left for the player to push.
  state.wreckingBall = makeBall(200, GROUND_TOP - 34, 34, 'metal', 'wrecking-ball');
  world.addBody(state.wreckingBall);
  return state;
}

const SETUPS = {
  bridge: setupBridge,
  tower: setupTower,
  knockdown: setupKnockdown,
  domino: setupDomino,
  wrecking: setupWrecking,
};

// Clear dynamics + scenery, build the scene, return the challenge state.
export function setupChallenge(world, id, rng = null) {
  void rng;
  const setup = SETUPS[id];
  if (!setup) return null;
  resetWorld(world);
  return setup(world);
}

// ---------- Win / lose checks ----------

function finish(state, won) {
  state.status = won ? 'won' : 'lost';
  if (!won) {
    state.score = 0;
    state.stars = 0;
    return;
  }
  const timeBonus = Math.max(0, Math.round((state.par - state.elapsed) * 15));
  const partsBonus = Math.max(0, (state.partsBudget - state.partsUsed)) * 20;
  state.score = 1000 + timeBonus + partsBonus;
  let stars = state.score >= 1700 ? 3 : state.score >= 1350 ? 2 : 1;
  if (state.elapsed > state.par * 1.5) stars = Math.min(stars, 2);
  if (state.elapsed > state.par * 3) stars = 1;
  state.stars = stars;
}

function angleAbs(b) {
  return Math.abs(Math.atan2(Math.sin(b.angle), Math.cos(b.angle)));
}

function targetDown(b, home) {
  if (b.pos.y > 500) return true;
  if (angleAbs(b) > 0.6) return true;
  const dx = b.pos.x - home.x;
  const dy = b.pos.y - home.y;
  return dx * dx + dy * dy > 120 * 120;
}

function updateBridge(world, state, dt) {
  void world;
  const cart = state.cart;
  if (!cart) return finish(state, false);
  if (cart.pos.x > state.goalX) return finish(state, true);
  if (cart.pos.y > GROUND_TOP + 40) return finish(state, false); // fell in the chasm
  state.elapsed += dt;
}

function updateTower(world, state, dt) {
  state.elapsed += dt;
  if (state.quakeSettle > 0) {
    state.quakeSettle -= dt;
    if (state.quakeSettle <= 0) {
      // Win if any surviving block still reaches above the marker line.
      const top = world.bodies.reduce((m, b) => {
        if (b.isStatic) return m;
        let edge;
        if (b.kind === 'circle') {
          edge = b.pos.y - b.radius;
        } else {
          const c = Math.abs(Math.cos(b.angle));
          const s = Math.abs(Math.sin(b.angle));
          edge = b.pos.y - (b.halfW * s + b.halfH * c);
        }
        return Math.min(m, edge);
      }, Infinity);
      finish(state, top < state.markerY);
    }
    return;
  }
  if (state.quakeActive) {
    applyQuake(world, state.quakeStrength ?? QUAKE_STRENGTH, dt);
    state.quakeTimer -= dt;
    if (state.quakeTimer <= 0) {
      state.quakeActive = false;
      state.quakeSettle = SETTLE_TIME;
    }
    return;
  }
  if (state.quakeArmed) {
    state.quakeArmed = false;
    state.quakeActive = true;
    state.quakeTimer = QUAKE_DURATION;
  }
}

function updateKnockdown(world, state, dt) {
  void world;
  state.elapsed += dt;
  const down = state.targets.every((b, i) => targetDown(b, state.targetStart[i]));
  if (down) return finish(state, true);
  if (state.ballsLeft <= 0) {
    if (state._outOfBallsAt === undefined) state._outOfBallsAt = world.time;
    else if (world.time - state._outOfBallsAt > 2) return finish(state, false);
  }
}

function updateDomino(world, state, dt) {
  void world;
  state.elapsed += dt;
  const last = state.targets[state.targets.length - 1];
  const bell = state.bell;
  if (!last || !bell) return finish(state, false);
  const dx = last.pos.x - bell.pos.x;
  const dy = last.pos.y - bell.pos.y;
  if (dx * dx + dy * dy < 85 * 85) return finish(state, true);
}

function updateWrecking(world, state, dt) {
  void world;
  state.elapsed += dt;
  if (state.partsUsed > state.partsBudget) return finish(state, false);
  if (state.targets.length > 0 && state.targets.every((b) => b.pos.y > 500)) {
    return finish(state, true);
  }
}

const UPDATES = {
  bridge: updateBridge,
  tower: updateTower,
  knockdown: updateKnockdown,
  domino: updateDomino,
  wrecking: updateWrecking,
};

// Per-frame challenge logic. `events` is reserved for particle/audio hooks.
export function updateChallenge(world, state, dt, events = null) {
  void events;
  if (!state || state.status !== 'playing') return state;
  const update = UPDATES[state.id];
  if (update) update(world, state, dt);
  return state;
}

// ---------- HUD hint ----------

export function challengeHint(state) {
  if (!state) return '';
  switch (state.id) {
    case 'bridge':
      return state.cart && state.cart.pos.y > GROUND_TOP + 20
        ? 'The cart fell in! Clear the scene and try again.'
        : 'Build a bridge across the gap, then push the cart!';
    case 'tower':
      if (state.quakeActive) return 'EARTHQUAKE! Hold on!';
      if (state.quakeSettle > 0) return 'Checking the tower...';
      if (state.quakeArmed) return 'Quake incoming — brace!';
      return 'Build a tower to the marker, then press Start Quake!';
    case 'knockdown':
      if (state.ballsLeft > 0) {
        return `Topple all targets — ${state.ballsLeft} ball${state.ballsLeft === 1 ? '' : 's'} left!`;
      }
      return 'Out of balls — did every target fall?';
    case 'domino':
      return 'Push the ball into the first domino!';
    case 'wrecking':
      return `Demolish the fortress! Parts left: ${Math.max(0, state.partsBudget - state.partsUsed)}`;
    default:
      return '';
  }
}
