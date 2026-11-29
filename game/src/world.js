// World state: the yard, its built structures, the challenges, the tools.
// All builders below place real physics bodies; nothing here is a picture.
import {
  CANYON, FIELD, BUDGET, CHALLENGES, CHALLENGE_SECONDS, PALETTE,
} from './config.js';
import {
  KIND_BEAM_STEEL, KIND_BEAM_WOOD, KIND_ROPE, KIND_SPRING,
  addCircle, addConstraint, addParticle, addPoint, createPhysics,
  groundYAt, maxSpeedOf, removeGroup, stepPhysics,
} from './physics.js';

export const EVENT_BREAK = 'break';
export const EVENT_STAR = 'star';
export const EVENT_LAUNCH = 'launch';

const BEAM_LEN = 64;

export function createWorld(random) {
  const phys = createPhysics();
  const state = {
    phys,
    random,
    seed: 1,
    partsUsed: 0,
    budget: BUDGET,
    score: 0,
    stars: 0,
    challengeIndex: 0,
    timer: CHALLENGE_SECONDS,
    timerRunning: false,
    paused: false,
    speed: 1,
    tool: 'beamWood',
    mode: 'build', // build | grab | erase | drive | decision
    cart: null,
    crane: null,
    catapult: null,
    towerTopY: null,
    towerStillSeconds: 0,
    bridgeCrossed: false,
    launchBestM: 0,
    launchStartX: null,
    launched: false,
    events: [],
    groupSeq: 1,
    fanOn: false,
    fanCooldown: 0,
    message: '',
    messageUntil: 0,
    clouds: [],
    birds: [],
  };
  for (let i = 0; i < 3; i += 1) {
    state.clouds.push({ x: 120 + i * 420 + random() * 80, y: 60 + random() * 50, s: 0.8 + random() * 0.5 });
  }
  for (let i = 0; i < 4; i += 1) {
    state.birds.push({ x: random() * FIELD.width, y: 90 + random() * 80, v: 12 + random() * 10 });
  }
  return { state, phys };
}

function newGroup(state) {
  const g = `g${state.groupSeq}`;
  state.groupSeq += 1;
  return g;
}

function spend(state, cost) {
  if (state.partsUsed + cost > state.budget) return false;
  state.partsUsed += cost;
  return true;
}

/** A wooden beam between two points, with breakable joints. */
export function buildBeam(world, x1, y1, x2, y2, steel = false) {
  const { state, phys } = world;
  if (!spend(state, 1)) return null;
  const g = newGroup(state);
  const a = addPoint(phys, x1, y1, { group: g });
  const b = addPoint(phys, x2, y2, { group: g });
  addConstraint(phys, a, b, {
    kind: steel ? KIND_BEAM_STEEL : KIND_BEAM_WOOD,
    stiffness: 1,
    breakStrain: steel ? 0.3 : 0.18,
    group: g,
  });
  return { group: g, a, b };
}

/** A rope between two points (pulls only). */
export function buildRope(world, x1, y1, x2, y2) {
  const { state, phys } = world;
  if (!spend(state, 1)) return null;
  const g = newGroup(state);
  const a = addPoint(phys, x1, y1, { group: g });
  const b = addPoint(phys, x2, y2, { group: g });
  addConstraint(phys, a, b, { kind: KIND_ROPE, stiffness: 1, group: g });
  return { group: g, a, b };
}

/** A spring between two points. */
export function buildSpring(world, x1, y1, x2, y2) {
  const { state, phys } = world;
  if (!spend(state, 1)) return null;
  const g = newGroup(state);
  const a = addPoint(phys, x1, y1, { group: g });
  const b = addPoint(phys, x2, y2, { group: g });
  addConstraint(phys, a, b, { kind: KIND_SPRING, stiffness: 0.25, group: g });
  return { group: g, a, b };
}

/** A pinned anchor point. */
export function buildAnchor(world, x, y) {
  const { state, phys } = world;
  if (!spend(state, 1)) return null;
  const g = newGroup(state);
  addPoint(phys, x, y, { pinned: true, group: g });
  return { group: g };
}

/** A loose ball. */
export function buildBall(world, x, y) {
  const { state, phys } = world;
  if (!spend(state, 1)) return null;
  const g = newGroup(state);
  addCircle(phys, x, y, 14, { kind: 'ball', color: PALETTE.ball, group: g });
  return { group: g };
}

/** A loose heavy weight. */
export function buildWeight(world, x, y) {
  const { state, phys } = world;
  if (!spend(state, 1)) return null;
  const g = newGroup(state);
  addCircle(phys, x, y, 20, { kind: 'weight', color: PALETTE.weight, invMass: 0.4, group: g });
  return { group: g };
}

/** A loose wheel. */
export function buildWheel(world, x, y) {
  const { state, phys } = world;
  if (!spend(state, 1)) return null;
  const g = newGroup(state);
  addCircle(phys, x, y, 18, { kind: 'wheel', color: PALETTE.wheel, group: g });
  return { group: g };
}

/** A box: four points held by beams. */
export function buildBox(world, x, y, size = 44) {
  const { state, phys } = world;
  if (!spend(state, 1)) return null;
  const g = newGroup(state);
  const h = size / 2;
  const tl = addPoint(phys, x - h, y - h, { group: g });
  const tr = addPoint(phys, x + h, y - h, { group: g });
  const br = addPoint(phys, x + h, y + h, { group: g });
  const bl = addPoint(phys, x - h, y + h, { group: g });
  const mk = (a, b) => addConstraint(phys, a, b, { kind: KIND_BEAM_WOOD, stiffness: 1, breakStrain: 0.22, group: g });
  mk(tl, tr); mk(tr, br); mk(br, bl); mk(bl, tl); mk(tl, br); mk(tr, bl);
  return { group: g };
}

/** A fan: blows a steady wind to the right while its cooldown lasts. */
export function buildFan(world, x, y) {
  const { state, phys } = world;
  if (!spend(state, 1)) return null;
  const g = newGroup(state);
  addPoint(phys, x, y, { pinned: true, group: g });
  state.fanOn = true;
  state.fanCooldown = 6;
  return { group: g };
}

/** The catapult cart: chassis beam + cabin + 2 wheels + spoiler + headlight. */
export function buildCart(world, x, y) {
  const { state, phys } = world;
  if (!spend(state, 6)) return null;
  const g = newGroup(state);
  const rear = addPoint(phys, x - 34, y, { group: g });
  const front = addPoint(phys, x + 34, y, { group: g });
  const cabinTop = addPoint(phys, x + 2, y - 26, { group: g });
  addConstraint(phys, rear, front, { kind: KIND_BEAM_STEEL, stiffness: 1, breakStrain: 0.3, group: g });
  addConstraint(phys, rear, cabinTop, { kind: KIND_BEAM_STEEL, stiffness: 1, breakStrain: 0.3, group: g });
  addConstraint(phys, front, cabinTop, { kind: KIND_BEAM_STEEL, stiffness: 1, breakStrain: 0.3, group: g });
  const wheelR = addPoint(phys, x - 26, y + 16, { radius: 18, group: g });
  const wheelF = addPoint(phys, x + 26, y + 16, { radius: 18, group: g });
  addConstraint(phys, rear, wheelR, { kind: KIND_BEAM_STEEL, stiffness: 1, breakStrain: 0.3, group: g });
  addConstraint(phys, front, wheelF, { kind: KIND_BEAM_STEEL, stiffness: 1, breakStrain: 0.3, group: g });
  addConstraint(phys, wheelR, wheelF, { kind: KIND_BEAM_STEEL, stiffness: 1, breakStrain: 0.3, group: g });
  const cart = {
    group: g, rear, front, cabinTop, wheelR, wheelF,
    x0: x, launched: false, driving: false, condition: 100,
  };
  state.cart = cart;
  state.launchStartX = x;
  return cart;
}

/** A crane with a swinging wrecking ball, pinned at the top. */
export function buildCrane(world, pivotX, pivotY, ropeLen = 230) {
  const { state, phys } = world;
  if (!spend(state, 2)) return null;
  const g = newGroup(state);
  const pivot = addPoint(phys, pivotX, pivotY, { pinned: true, group: g });
  // The wrecking ball is a heavy point on a rope from the pivot: it swings
  // as a pendulum and smashes what it hits.
  const ball = addPoint(phys, pivotX + 120, pivotY + ropeLen * 0.85,
    { radius: 26, invMass: 0.5, group: g });
  addConstraint(phys, pivot, ball, { kind: KIND_ROPE, stiffness: 1, rest: ropeLen, group: g });
  const crane = { group: g, pivot, ball, ropeLen };
  state.crane = crane;
  return crane;
}

/** A catapult pad: a sloped ramp that launches the cart when triggered. */
export function buildCatapult(world, x, y) {
  const { state, phys } = world;
  if (!spend(state, 2)) return null;
  const g = newGroup(state);
  const base = addPoint(phys, x, y, { pinned: true, group: g });
  const tip = addPoint(phys, x + 90, y - 46, { pinned: true, group: g });
  const catapult = { group: g, base, tip, x, y };
  state.catapult = catapult;
  return catapult;
}

/** Launch the cart: a strong impulse up and forward from the catapult. */
export function launchCart(world) {
  const { state, phys } = world;
  const cart = state.cart;
  if (!cart || cart.launched) return false;
  cart.launched = true;
  state.launched = true;
  // Strong launch: ~700 px/s forward, ~650 px/s up (apex ~140 px).
  for (const p of [cart.rear, cart.front, cart.cabinTop]) {
    p.px = p.x - 700 * (1 / 60);
    p.py = p.y + 650 * (1 / 60);
  }
  for (const w of [cart.wheelR, cart.wheelF]) {
    w.px = w.x - 700 * (1 / 60);
    w.py = w.y + 650 * (1 / 60);
  }
  state.events.push({ type: EVENT_LAUNCH, at: phys.time });
  return true;
}

/** Build the scripted 10-beam tower (challenge 1 reference build). */
export function buildTower(world, baseX, baseY) {
  const { state } = world;
  let prevLeft = null;
  let prevRight = null;
  for (let level = 0; level < 10; level += 1) {
    const y = baseY - level * 34;
    const lean = level * 2.2;
    const left = addPoint(world.phys, baseX - 32 + lean, y, { group: `tower${level}` });
    const right = addPoint(world.phys, baseX + 32 + lean, y, { group: `tower${level}` });
    addConstraint(world.phys, left, right, { kind: KIND_BEAM_WOOD, stiffness: 1, breakStrain: 0.18, group: `tower${level}` });
    if (prevLeft) {
      addConstraint(world.phys, prevLeft, left, { kind: KIND_BEAM_WOOD, stiffness: 1, breakStrain: 0.18, group: `tower${level}` });
      addConstraint(world.phys, prevRight, right, { kind: KIND_BEAM_WOOD, stiffness: 1, breakStrain: 0.18, group: `tower${level}` });
      addConstraint(world.phys, prevLeft, right, { kind: KIND_BEAM_WOOD, stiffness: 1, breakStrain: 0.18, group: `tower${level}` });
    } else {
      // Ground anchors for the first level, tied to the base points.
      const anchorL = addPoint(world.phys, baseX - 32, baseY + 2, { pinned: true, group: 'tower0' });
      const anchorR = addPoint(world.phys, baseX + 32, baseY + 2, { pinned: true, group: 'tower0' });
      addConstraint(world.phys, anchorL, left, { kind: KIND_BEAM_WOOD, stiffness: 1, breakStrain: 0.18, group: 'tower0' });
      addConstraint(world.phys, anchorR, right, { kind: KIND_BEAM_WOOD, stiffness: 1, breakStrain: 0.18, group: 'tower0' });
    }
    prevLeft = left;
    prevRight = right;
    state.partsUsed += 1; // one beam per level, counted as a part
  }
  state.towerTopY = baseY - 9 * 34;
  return { topY: state.towerTopY };
}

/** Build the scripted bridge across the canyon (challenge 2 reference build). */
export function buildBridge(world) {
  const { state, phys } = world;
  const deckY = FIELD.groundY - 8;
  // Anchor both ends of the deck to the cliffs, or the whole deck falls in.
  const anchorDeckL = addPoint(phys, CANYON.x0, deckY, { pinned: true, group: 'bridgeA' });
  const anchorDeckR = addPoint(phys, CANYON.x1, deckY, { pinned: true, group: 'bridgeA' });
  let prev = anchorDeckL;
  for (let i = 0; i < 8; i += 1) {
    const x = CANYON.x0 + 14 + i * 28;
    const p = addPoint(phys, x, deckY, { group: `bridge${i}`, solid: true });
    if (prev) addConstraint(phys, prev, p, { kind: KIND_BEAM_WOOD, stiffness: 1, breakStrain: 0.18, group: `bridge${i}` });
    prev = p;
    state.partsUsed += 1;
  }
  addConstraint(phys, prev, anchorDeckR, { kind: KIND_BEAM_WOOD, stiffness: 1, breakStrain: 0.18, group: 'bridgeA' });
  // Ropes from both cliffs to the middle of the deck.
  const mid = phys.points.find((p) => p.group === 'bridge4');
  const anchorL = addPoint(phys, CANYON.x0 - 30, FIELD.groundY - 90, { pinned: true, group: 'bridgeR' });
  const anchorR = addPoint(phys, CANYON.x1 + 30, FIELD.groundY - 90, { pinned: true, group: 'bridgeR' });
  if (mid) {
    addConstraint(phys, anchorL, mid, { kind: KIND_ROPE, stiffness: 1, group: 'bridgeR' });
    addConstraint(phys, anchorR, mid, { kind: KIND_ROPE, stiffness: 1, group: 'bridgeR' });
  }
  return { deckY };
}

export function resetWorld(world) {
  const { state } = world;
  world.phys = createPhysics();
  state.phys = world.phys;
  state.partsUsed = 0;
  state.score = 0;
  state.stars = 0;
  state.timer = CHALLENGE_SECONDS;
  state.timerRunning = false;
  state.cart = null;
  state.crane = null;
  state.catapult = null;
  state.towerTopY = null;
  state.towerStillSeconds = 0;
  state.bridgeCrossed = false;
  state.launchBestM = 0;
  state.launched = false;
  state.events = [];
  state.message = '';
}

/** Challenge checks, run every frame. Returns new star events. */
export function checkChallenges(world) {
  const { state, phys } = world;
  const won = [];
  // Tower: top still high and the world nearly still for 5 seconds.
  if (state.towerTopY !== null) {
    const top = Math.min(...phys.points
      .filter((p) => p.group && p.group.startsWith('tower'))
      .map((p) => p.y));
    const still = maxSpeedOf(phys) < 1.2;
    if (top < FIELD.groundY - 300 && still) {
      state.towerStillSeconds += 1 / 60;
      if (state.towerStillSeconds >= 5 && !state.events.some((e) => e.type === EVENT_STAR && e.id === 'tower')) {
        won.push('tower');
      }
    } else {
      state.towerStillSeconds = 0;
    }
  }
  // Bridge: the cart's centre crosses the far side of the canyon.
  const cart = state.cart;
  if (cart && !state.bridgeCrossed) {
    const cx = (cart.rear.x + cart.front.x) / 2;
    if (cx > CANYON.x1 + 20 && cart.front.y < FIELD.groundY) {
      state.bridgeCrossed = true;
      won.push('bridge');
    }
  }
  // Launch: cart distance from its start, in metres.
  if (cart && state.launchStartX !== null) {
    const cx = (cart.rear.x + cart.front.x) / 2;
    const m = Math.max(0, (cx - state.launchStartX) / 20);
    if (m > state.launchBestM) state.launchBestM = m;
    if (m >= 30 && !state.events.some((e) => e.type === EVENT_STAR && e.id === 'launch')) {
      won.push('launch');
    }
  }
  for (const id of won) {
    state.events.push({ type: EVENT_STAR, id, at: phys.time });
    state.stars += 1;
    state.score += 100;
    const ch = CHALLENGES.find((c) => c.id === id);
    state.message = `★ ${ch ? ch.name : id} SELESAI! +100`;
    state.messageUntil = phys.time + 3;
  }
  return won;
}

export function updateWorld(world, dt) {
  const { state, phys } = world;
  if (state.paused) return;
  if (state.timerRunning && state.timer > 0) {
    state.timer -= dt;
    if (state.timer <= 0) {
      state.timer = 0;
      state.timerRunning = false;
      state.message = 'WAKTU HABIS — coba lagi!';
      state.messageUntil = phys.time + 3;
    }
  }
  if (state.fanCooldown > 0) {
    state.fanCooldown -= dt;
    phys.wind = 260;
    if (state.fanCooldown <= 0) phys.wind = 0;
  }
  // Drive: push the cart's wheels forward.
  const cart = state.cart;
  if (cart && cart.driving) {
    for (const w of [cart.wheelR, cart.wheelF]) {
      w.px = w.x - 3.2;
    }
    cart.condition = Math.max(0, cart.condition - dt * 0.4);
  }
  // Birds drift.
  for (const b of state.birds) {
    b.x += b.v * dt;
    if (b.x > FIELD.width + 20) b.x = -20;
  }
  stepPhysics(phys, (c, mx, my) => {
    state.events.push({ type: EVENT_BREAK, at: phys.time, x: mx, y: my });
    addParticle(phys, mx, my, 0, -40, 0.4, '#FFFFFF', 2);
  });
  checkChallenges(world);
}

export function eraseAt(world, x, y) {
  const { phys } = world;
  let best = null;
  let bestD = 30;
  for (const p of phys.points) {
    if (p.pinned) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) { bestD = d; best = p; }
  }
  for (const c of phys.circles) {
    const d = Math.hypot(c.x - x, c.y - y) - c.radius;
    if (d < bestD) { bestD = d; best = c; }
  }
  if (best && best.group) {
    removeGroup(phys, best.group);
    return true;
  }
  return false;
}

export { groundYAt };
