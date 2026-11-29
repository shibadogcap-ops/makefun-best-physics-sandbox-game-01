// TOPPLEWORKS — deterministic screenshot scenes for ?shot=...&seed=...
// Every scene is a pure function of (name, seed): fixed coordinates plus
// mulberry32(seed) for any jitter. No Date.now, no Math.random.

import { makePlank, makeStaticBox } from './physics.js';
import { buildStarterScene, spawnPart, GROUND_TOP } from './world.js';
import { setupChallenge, challengeHint } from './challenges.js';
import { mulberry32 } from './random.js';

export const SHOT_NAMES = ['cover', 'bridge', 'tower', 'title'];

// Build the scene for `name` inside `world` (which is cleared first) and
// return { label, hint, state? } for the HUD. `state` is the challenge
// state object when the shot runs a challenge.
export function applyShot(world, name, seed = 1) {
  world.clear();
  const rng = mulberry32((seed >>> 0) || 1);
  switch (name) {
    case 'cover':
      return shotCover(world, rng);
    case 'bridge':
      return shotBridge(world);
    case 'tower':
      return shotTower(world);
    case 'title':
      return shotTitle(world, rng);
    default:
      buildStarterScene(world, rng);
      return { label: 'Sandbox', hint: 'Free play — build, weld, break, rebuild.' };
  }
}

// ---------- cover: busy sandbox build, mid-motion ----------

function shotCover(world, rng) {
  buildStarterScene(world, rng);
  const j = () => (rng() - 0.5) * 16;

  // Plank bridge strung between two crate towers, wheel rolling on the deck.
  const towerAx = 630;
  const towerBx = 740;
  spawnPart(world, 'crate', towerAx, GROUND_TOP - 28);
  spawnPart(world, 'crate', towerAx, GROUND_TOP - 84);
  spawnPart(world, 'crate', towerBx, GROUND_TOP - 28);
  spawnPart(world, 'crate', towerBx, GROUND_TOP - 84);
  spawnPart(world, 'plank', (towerAx + towerBx) / 2 + j() * 0.5, 541, -0.04);
  const wheel = spawnPart(world, 'wheel', 685 + j() * 0.5, 504, 0);
  if (wheel) {
    wheel.vel.x = 150;
    wheel.angVel = 5; // rolling without slipping on the deck
  }

  // Three balls hanging mid-air, all still falling at capture time.
  const balls = [
    [680, 240, -70, 80],
    [750, 270, 55, 40],
    [620, 210, -95, 120],
  ];
  for (const [x, y, vx, vy] of balls) {
    const b = spawnPart(world, 'ball', x + j() * 0.5, y + j() * 0.5);
    if (b) {
      b.vel.x = vx;
      b.vel.y = vy;
    }
  }

  // Rope-suspended crate swinging from a left-side anchor plate.
  const anchorL = makeStaticBox(60, 140, 44, 16, 'metal');
  anchorL.label = 'anchor-left';
  world.addBody(anchorL);
  const swingCrate = spawnPart(world, 'crate', 150, 300);
  if (swingCrate) {
    swingCrate.vel.x = 130;
    world.rope(
      anchorL,
      swingCrate,
      { x: 60, y: 148 },
      { x: swingCrate.pos.x, y: swingCrate.pos.y - 28 }
    );
  }

  // Welded plank+beam frame standing on two crates — the structure being
  // torn apart. The two-plank cluster below is the piece whose weld to the
  // frame has already broken: it is falling/tumbling at capture time.
  const baseA = spawnPart(world, 'crate', 985, GROUND_TOP - 28);
  const baseB = spawnPart(world, 'crate', 1041, GROUND_TOP - 28);
  const deckPlank = spawnPart(world, 'plank', 1013, GROUND_TOP - 63);
  const capBeam = spawnPart(world, 'beam', 1013, GROUND_TOP - 79);
  if (deckPlank && baseA) world.weld(deckPlank, baseA, { x: 985, y: GROUND_TOP - 56 });
  if (deckPlank && baseB) world.weld(deckPlank, baseB, { x: 1041, y: GROUND_TOP - 56 });
  if (capBeam && deckPlank) {
    world.weld(capBeam, deckPlank, { x: 985, y: GROUND_TOP - 68 });
    world.weld(capBeam, deckPlank, { x: 1041, y: GROUND_TOP - 68 });
  }

  // The broken-off piece: two planks welded end-to-end plus a crate,
  // already tilted and falling past the frame.
  const fallA = spawnPart(world, 'plank', 1010, 390, 0.5);
  const fallB = spawnPart(world, 'plank', 1072, 428, 0.5);
  const fallCrate = spawnPart(world, 'crate', 1050, 468, 0.15);
  if (fallA && fallB) world.weld(fallA, fallB, { x: 1046, y: 412 });
  if (fallB && fallCrate) world.weld(fallB, fallCrate, { x: 1052, y: 446 });
  for (const b of [fallA, fallB, fallCrate]) {
    if (b) {
      b.vel.x = 50;
      b.vel.y = 60;
      b.angVel = 1.6;
    }
  }

  return {
    label: 'Cover',
    hint: 'Sandbox — a busy build caught mid-motion.',
  };
}

// ---------- bridge: Bridge the Gap, partially built, cart rolling ----------

function shotBridge(world) {
  const state = setupChallenge(world, 'bridge');

  // Partial plank bridge: three long planks stacked across the chasm
  // (x 510..770), each layer fully borne by the ledges below; the top
  // plank is slightly tilted — the bridge is still being built.
  // makePlank directly: these sit below spawnPart's play-area y cap.
  world.addBody(makePlank(640, 653, 320, 14, 0, 'wood', 'plank'));
  world.addBody(makePlank(640, 639, 320, 14, 0, 'wood', 'plank'));
  world.addBody(makePlank(640, 625, 320, 14, 0.05, 'wood', 'plank'));

  // Cart partway across, riding the top layer (deck top ~y=618).
  const cart = state && state.cart;
  if (cart) {
    for (const b of world.bodies) {
      if (b.label === 'cart') {
        b.pos.x += 340; // chassis 300 -> 640
        b.pos.y -= 42; // ride the raised deck
        b.vel.x = 20;
      } else if (b.label === 'cart-wheel') {
        b.pos.x += 340;
        b.pos.y -= 42;
        b.vel.x = 20;
        b.angVel = 1.3; // rolling without slipping
      }
    }
  }

  return {
    label: 'Bridge the Gap',
    hint: challengeHint(state) || 'Span the chasm and drive the cart across!',
    state,
  };
}

// ---------- tower: Tower vs Quake, tall welded tower standing proud ----------

function shotTower(world) {
  const state = setupChallenge(world, 'tower');

  // Two crate columns side by side (centres 570 / 710, an 82px slot between
  // them), nine courses high: top edge y=156, well above the marker (220).
  // The wide footprint is what keeps the rigid welded truss from toppling —
  // a narrow column pair slowly rotates and face-plants after ~3s. Every
  // crate interface gets two welds, the columns are tied per course, and
  // vertical brace planks in the slot cross-brace the pair. Nothing spawns
  // overlapping — embedded parts were what popped the old column apart.
  const XL = 570;
  const XR = 710;
  const LEVELS = 9;
  const cratesL = [];
  const cratesR = [];
  for (let i = 0; i < LEVELS; i++) {
    const y = GROUND_TOP - 28 - i * 56;
    cratesL.push(spawnPart(world, 'crate', XL, y));
    cratesR.push(spawnPart(world, 'crate', XR, y));
  }

  // Vertical welds inside each column (two per interface, on the seam).
  for (const col of [cratesL, cratesR]) {
    const cx = col === cratesL ? XL : XR;
    for (let i = 0; i < LEVELS - 1; i++) {
      const a = col[i];
      const b = col[i + 1];
      if (!a || !b) continue;
      const ySeam = (a.pos.y + b.pos.y) / 2;
      world.weld(a, b, { x: cx - 20, y: ySeam });
      world.weld(a, b, { x: cx + 20, y: ySeam });
    }
  }

  // Cross-course welds pinning the two columns together at mid-span.
  for (let i = 0; i < LEVELS; i++) {
    const a = cratesL[i];
    const b = cratesR[i];
    if (a && b) world.weld(a, b, { x: 640, y: a.pos.y });
  }

  // Three vertical brace planks standing in the slot, welded to the facing
  // crate edges of both columns — the "cross-bracing" of the truss.
  const braceLevels = [
    { crate: 2, y: 496 },
    { crate: 5, y: 372 },
    { crate: 7, y: 248 },
  ];
  for (const { crate, y } of braceLevels) {
    const brace = spawnPart(world, 'plank', 640, y, Math.PI / 2);
    const left = cratesL[crate];
    const right = cratesR[crate];
    if (brace && left) world.weld(brace, left, { x: 598, y });
    if (brace && right) world.weld(brace, right, { x: 682, y });
  }

  // Plank cap resting on both column tops (top crate edge y=156 -> cap
  // centre y=149), welded down at four points.
  const cap = spawnPart(world, 'plank', 640, 149);
  const topL = cratesL[LEVELS - 1];
  const topR = cratesR[LEVELS - 1];
  if (cap && topL) {
    world.weld(cap, topL, { x: 582, y: 156 });
    world.weld(cap, topL, { x: 596, y: 156 });
  }
  if (cap && topR) {
    world.weld(cap, topR, { x: 684, y: 156 });
    world.weld(cap, topR, { x: 698, y: 156 });
  }

  if (state) {
    state.quakeArmed = false;
    state.showMarker = true;
    state.status = 'playing';
  }

  return {
    label: 'Tower vs Quake',
    hint: challengeHint(state) || 'Build a tower to the marker line!',
    state,
  };
}

// ---------- title: starter scene + neat parts row, middle kept clear ----------

function shotTitle(world, rng) {
  buildStarterScene(world, rng);
  const j = () => (rng() - 0.5) * 8;

  // Neat row of parts on the right side of the ground; the centre of the
  // screen stays low and clear for the title card.
  const row = [
    ['crate', 960, GROUND_TOP - 28],
    ['ball', 1030, GROUND_TOP - 22],
    ['wheel', 1090, GROUND_TOP - 30],
  ];
  for (const [kind, x, y] of row) {
    spawnPart(world, kind, x + j(), y + j() * 0.5, 0);
  }
  // The plank lies flat on the ground (below spawnPart's y cap).
  world.addBody(makePlank(1190 + j(), GROUND_TOP - 7, 120, 14, 0, 'wood', 'plank'));

  return {
    label: 'TOPPLEWORKS',
    hint: 'Build it. Break it. Build it better.',
  };
}
