// World state: the yard, its built structures, the challenges, the tools.
// All builders below place real physics bodies; nothing here is a picture.
import {
  CANYON, FIELD, BUDGET, CHALLENGES, CHALLENGE_SECONDS, PALETTE,
} from './config.js';
import {
  KIND_BEAM_STEEL, KIND_BEAM_WOOD, KIND_ROPE, KIND_SPRING,
  addCircle, addConstraint, addParticle, addPoint, createPhysics,
  groundYAt, maxSpeedOfPoints, removeGroup, stepPhysics,
} from './physics.js';

export const EVENT_BREAK = 'break';
export const EVENT_STAR = 'star';
export const EVENT_LAUNCH = 'launch';

const BEAM_LEN = 64;

/**
 * The yard's parked vehicles (B4 — PUTARAN PERBAIKAN 2): visual fixtures,
 * not physics bodies and not budget — like the free catapult. They make the
 * yard read as a worked-in workshop and give the cover five countable
 * vehicles for D2a (player cart + helicopter + pickup + forklift + spare
 * cart, each ≥36 px tall). Positions are fixed constants, so every scene
 * and every seed shows the same yard.
 */
export const YARD_VEHICLES = {
  // Workshop helicopter hovering over the yard (rotor spins with phys.time).
  heli: { x: 775, y: 150 },
  // Pickup truck parked at the far left (clear of the catapult at x=170+).
  truck: { x: 56, y: FIELD.groundY },
  // Forklift parked between the cart and the tower (clear of both).
  forklift: { x: 460, y: FIELD.groundY },
  // Spare cart parked right of the canyon, facing left (dir -1) so its
  // headlight cone stays inside the frame. Geometry mirrors buildCart's
  // points (rear/front/cabinTop/wheels); px = x, so the wheels do not spin.
  spareCart: {
    dir: -1,
    rear: { x: 1239, y: 566, px: 1239 },
    front: { x: 1171, y: 566, px: 1171 },
    cabinTop: { x: 1205, y: 540, px: 1205 },
    wheelR: { x: 1231, y: 582, px: 1231 },
    wheelF: { x: 1179, y: 582, px: 1179 },
  },
};

export function createWorld(random) {
  const phys = createPhysics();
  phys.random = random; // seeded debris (physics.js) — same seed, same frame.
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
    yardVehicles: YARD_VEHICLES,
    towerTopY: null,
    towerRef: null, // { points, initial } of the reference tower, for integrity
    pickedTower: false,
    pickedBridge: false,
    towerStillSeconds: 0,
    bridgeCrossed: false,
    launchBestM: 0,
    launchStartX: null,
    launched: false,
    events: [],
    groupSeq: 1,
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

/**
 * Snap: reuse the nearest existing point within 14 px instead of making
 * a new one, so dragged beams/ropes/springs join what they touch — the
 * way a player builds a tower by hand (without it, every beam is a loose
 * segment and no hand-built tower can stand; L4 finding 1c's other half).
 */
function snapPoint(phys, x, y) {
  let best = null;
  let bestD = 14;
  for (const p of phys.points) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

function endPoint(phys, x, y, group, extra = {}) {
  const snapped = snapPoint(phys, x, y);
  if (snapped) return snapped;
  const p = addPoint(phys, x, y, { group, ...extra });
  // A fresh endpoint dropped on the ground anchors there, like the
  // reference tower's pinned feet: without it a hand-built tower's feet
  // creep and the truss racks apart after ~5 s (L4 finding 1c's other half).
  if (y >= groundYAt(x) - 6) { p.pinned = true; p.invMass = 0; }
  return p;
}

/** A wooden beam between two points, with breakable joints. */
export function buildBeam(world, x1, y1, x2, y2, steel = false) {
  const { state, phys } = world;
  if (!spend(state, 1)) return null;
  const g = newGroup(state);
  const a = endPoint(phys, x1, y1, g, { part: 'beam' });
  const b = endPoint(phys, x2, y2, g, { part: 'beam' });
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
  const a = endPoint(phys, x1, y1, g);
  const b = endPoint(phys, x2, y2, g);
  addConstraint(phys, a, b, { kind: KIND_ROPE, stiffness: 1, group: g });
  return { group: g, a, b };
}

/** A spring between two points. */
export function buildSpring(world, x1, y1, x2, y2) {
  const { state, phys } = world;
  if (!spend(state, 1)) return null;
  const g = newGroup(state);
  const a = endPoint(phys, x1, y1, g);
  const b = endPoint(phys, x2, y2, g);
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
    x0: x, launched: false, driving: false, condition: 100, wear: 0,
  };
  state.cart = cart;
  state.launchStartX = x;
  return cart;
}

/** A crane with a swinging wrecking ball, pinned at the top. */
export function buildCrane(world, pivotX, pivotY, ropeLen = 230, opts = {}) {
  const { state, phys } = world;
  if (!opts.free && !spend(state, 2)) return null;
  const g = newGroup(state);
  const pivot = addPoint(phys, pivotX, pivotY, { pinned: true, group: g });
  // The wrecking ball is a heavy point on a rope from the pivot: it swings
  // as a pendulum and smashes what it hits (collider: it pushes other
  // points out of its 26 px circle — see physics.js collideSolids).
  const ball = addPoint(phys, pivotX + 120, pivotY + ropeLen * 0.85,
    { radius: 26, invMass: 0.5, group: g, collider: 26 });
  addConstraint(phys, pivot, ball, { kind: KIND_ROPE, stiffness: 1, rest: ropeLen, group: g });
  const crane = { group: g, pivot, ball, ropeLen };
  state.crane = crane;
  return crane;
}

/** A catapult pad: a sloped ramp that launches the cart when triggered. */
export function buildCatapult(world, x, y, opts = {}) {
  const { state, phys } = world;
  if (!opts.free && !spend(state, 2)) return null;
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
  // The launch distance is measured from where the cart is launched, not
  // from where it was built (the player may drive first).
  state.launchStartX = (cart.rear.x + cart.front.x) / 2;
  // Strong launch: ~700 px/s forward, ~780 px/s up (apex ~200 px). The
  // up-impulse has to clear the bridge deck (y 584) over the canyon: with
  // 650 the cart landed on the deck at 28.8 m, short of the 30 m star.
  for (const p of [cart.rear, cart.front, cart.cabinTop]) {
    p.px = p.x - 700 * (1 / 60);
    p.py = p.y + 780 * (1 / 60);
  }
  for (const w of [cart.wheelR, cart.wheelF]) {
    w.px = w.x - 700 * (1 / 60);
    w.py = w.y + 780 * (1 / 60);
  }
  state.events.push({ type: EVENT_LAUNCH, at: phys.time });
  return true;
}

/**
 * Build the scripted 10-beam tower (challenge 1 reference build).
 * Costs 18, exactly what the challenge card says: 10 beams + 4 ground
 * anchors + 4 guy ropes. The feet are pinned straight into the ground
 * (the old 2 px anchor constraints broke under their own rest length and
 * let the tower topple by itself — L4 finding 1a) and the guy ropes brace
 * the tower, so a vertical tower stands until something hits it. Staging
 * passes { lean: 2.2 } for a tower already mid-topple.
 */
export function buildTower(world, baseX, baseY, opts = {}) {
  const { state, phys } = world;
  if (!spend(state, 18)) return null;
  const lean = opts.lean ?? 0;
  const towerPoints = [];
  let prevLeft = null;
  let prevRight = null;
  for (let level = 0; level < 10; level += 1) {
    const y = baseY - level * 34;
    const off = level * lean;
    const left = addPoint(phys, baseX - 32 + off, y, { group: `tower${level}`, pinned: level === 0, part: 'beam' });
    const right = addPoint(phys, baseX + 32 + off, y, { group: `tower${level}`, pinned: level === 0, part: 'beam' });
    towerPoints.push(left, right);
    addConstraint(phys, left, right, { kind: KIND_BEAM_WOOD, stiffness: 1, breakStrain: 0.18, group: `tower${level}` });
    if (prevLeft) {
      addConstraint(phys, prevLeft, left, { kind: KIND_BEAM_WOOD, stiffness: 1, breakStrain: 0.18, group: `tower${level}` });
      addConstraint(phys, prevRight, right, { kind: KIND_BEAM_WOOD, stiffness: 1, breakStrain: 0.18, group: `tower${level}` });
      addConstraint(phys, prevLeft, right, { kind: KIND_BEAM_WOOD, stiffness: 1, breakStrain: 0.18, group: `tower${level}` });
    }
    prevLeft = left;
    prevRight = right;
  }
  // Guy ropes: 4 ground anchors + 4 ropes to the mid and upper levels.
  const guyTargets = [towerPoints[10], towerPoints[16], towerPoints[11], towerPoints[17]];
  const guyAnchors = [baseX - 120, baseX + 120];
  for (let side = 0; side < 2; side += 1) {
    const ax = guyAnchors[side];
    const anchor = addPoint(phys, ax, baseY, { pinned: true, group: 'towerGuy' });
    for (let k = 0; k < 2; k += 1) {
      const target = guyTargets[side * 2 + k];
      addConstraint(phys, anchor, target, { kind: KIND_ROPE, stiffness: 1, breakStrain: 0.5, group: 'towerGuy' });
    }
  }
  state.towerTopY = baseY - 9 * 34;
  state.towerRef = { points: towerPoints, initial: towerPoints.map((p) => ({ x: p.x, y: p.y })) };
  return { topY: state.towerTopY };
}

/**
 * Build the scripted bridge across the canyon (challenge 2 reference build).
 * Costs 16, exactly what the card's bridge half says: 8 deck beams +
 * 6 ropes + 2 cliff anchors (the cart's 6 make the card's 22). The ropes
 * are pre-tensioned (rest 0.92x) so the deck does not sag deep into the
 * canyon before they go taut.
 */
export function buildBridge(world) {
  const { state, phys } = world;
  if (!spend(state, 16)) return null;
  const deckY = FIELD.groundY - 8;
  // Anchor both ends of the deck to the cliffs, or the whole deck falls in.
  const anchorDeckL = addPoint(phys, CANYON.x0, deckY, { pinned: true, group: 'bridgeA' });
  const anchorDeckR = addPoint(phys, CANYON.x1, deckY, { pinned: true, group: 'bridgeA' });
  let prev = anchorDeckL;
  const deckPoints = [];
  for (let i = 0; i < 8; i += 1) {
    const x = CANYON.x0 + 14 + i * 28;
    const p = addPoint(phys, x, deckY, { group: `bridge${i}`, solid: true });
    deckPoints.push(p);
    if (prev) addConstraint(phys, prev, p, { kind: KIND_BEAM_WOOD, stiffness: 1, breakStrain: 0.18, group: `bridge${i}` });
    prev = p;
  }
  addConstraint(phys, prev, anchorDeckR, { kind: KIND_BEAM_WOOD, stiffness: 1, breakStrain: 0.18, group: 'bridgeA' });
  // Six ropes, three per side, from both cliff anchors to the deck.
  // Pre-tension is only 1%: 0.92 tore the deck beams apart (their 0.18
  // break strain) within 40 steps and flung the 10t weight to the top of
  // the frame (L4 round-1 regression, seen in shot-build/launch).
  const anchorL = addPoint(phys, CANYON.x0 - 30, FIELD.groundY - 90, { pinned: true, group: 'bridgeR' });
  const anchorR = addPoint(phys, CANYON.x1 + 30, FIELD.groundY - 90, { pinned: true, group: 'bridgeR' });
  const ropeTo = (anchor, target) => {
    const rest = Math.hypot(target.x - anchor.x, target.y - anchor.y) * 0.99;
    addConstraint(phys, anchor, target, { kind: KIND_ROPE, stiffness: 1, rest, group: 'bridgeR' });
  };
  ropeTo(anchorL, deckPoints[1]);
  ropeTo(anchorL, deckPoints[3]);
  ropeTo(anchorL, deckPoints[5]);
  ropeTo(anchorR, deckPoints[3]);
  ropeTo(anchorR, deckPoints[5]);
  ropeTo(anchorR, deckPoints[7]);
  return { deckY };
}

export function resetWorld(world) {
  const { state } = world;
  world.phys = createPhysics();
  world.phys.random = state.random; // keep the seeded random after reset.
  state.phys = world.phys;
  state.partsUsed = 0;
  state.score = 0;
  state.stars = 0;
  state.timer = CHALLENGE_SECONDS;
  state.timerRunning = false;
  state.cart = null;
  state.crane = null;
  state.catapult = null;
  state.yardVehicles = YARD_VEHICLES;
  state.towerTopY = null;
  state.towerRef = null;
  state.pickedTower = false;
  state.pickedBridge = false;
  state.towerStillSeconds = 0;
  state.bridgeCrossed = false;
  state.launchBestM = 0;
  state.launchStartX = null;
  state.launched = false;
  state.events = [];
  state.message = '';
}

/**
 * The yard's free fixtures: one crane and one catapult, provided by the
 * workshop (they cost no budget). Called at boot and after a restart so
 * the title screen shows a workshop, not an empty field.
 */
export function buildYard(world) {
  const { state } = world;
  // The free crane stands at the canyon's right rim (x=1000), NOT over the
  // tower site (x=560) or the launch corridor: its ball used to hang at
  // pivot (640,150) and its pendulum arc passed through x=560, y~366 —
  // right through the reference tower — so the advertised tower challenge
  // could never be won (first joint broke at 0.53 s), and the same ball
  // batted the launched cart out of the air in ~46% of launches
  // (L4 round 2, BLOKIR 1+2). At x=1000 the ball hangs 400 px from the
  // tower and above the cart's landing zone, clear of both.
  // Rope 150, not 230: with the long rope the ball hung at y=380, exactly
  // on the apex of a mid-field launch (a cart launched from x~620 passes
  // x=1000 at y~365-385 — the ball's centre). The short rope parks it at
  // y=300, above every launch trajectory from any x (L4 round 3,
  // PERBAIKI 1: mid-field launch 23.98 m with the ball vs 30.31 m without).
  buildCrane(world, 1000, 150, 150, { free: true });
  buildCatapult(world, 180, FIELD.groundY, { free: true });
  // Park the ball at its rest point with only a tiny nudge, so it hangs
  // alive behind the title overlay without ever reaching the play area:
  // the old start (pivotX+120) put the ball mid-swing across the tower.
  const ball = state.crane.ball;
  ball.x = 1000; ball.y = 300; ball.px = ball.x + 4; ball.py = ball.y - 1;
}

/**
 * Structure integrity, 0-100. Broken joints cost 5 each (cap 50); a
 * reference tower that has moved from where it was built costs up to 60
 * more, so a tower lying at 45 degrees reads as wrecked instead of 96%
 * (L4 finding 10: a rigid-body topple breaks almost no joints).
 */
export function computeIntegrity(world) {
  const { state, phys } = world;
  let v = 100 - Math.min(50, phys.broken * 5);
  if (state.towerRef) {
    let maxDisp = 0;
    for (let i = 0; i < state.towerRef.points.length; i += 1) {
      const p = state.towerRef.points[i];
      const q = state.towerRef.initial[i];
      maxDisp = Math.max(maxDisp, Math.hypot(p.x - q.x, p.y - q.y));
    }
    v -= Math.min(60, maxDisp * 0.3);
  }
  return Math.max(0, Math.round(v));
}

/** Challenge checks, run every frame. Returns new star events. */
export function checkChallenges(world) {
  const { state, phys } = world;
  const won = [];
  // Tower: any tower counts — the spawned reference build (group tower*)
  // or one the player built beam by beam (part 'beam'). Tall enough
  // (10 beams) and its own points nearly still for 5 seconds. The
  // stillness is measured over the tower's points only: the swinging
  // wrecking ball or a driving cart must not fail it (L4 finding 1b/c).
  // Counted in beam constraints, not points: snapping shares endpoints,
  // so a 6-level hand-built tower has 14 points but 20 beams. Height bar
  // 150 px: a healthy 5-level hand-built tower tops out at 170 px
  // (top 430) and must count — the 180 px bar failed it (top 431 > 420)
  // even though it was sound, so a hand-built tower needed a perfect
  // 24/24 build with zero margin (L4 round 2, PERBAIKI 4). A 4-level
  // tower (136 px, top 464) still fails the bar.
  const beamPts = phys.points.filter((p) => !p.pinned && (p.part === 'beam' || (p.group && p.group.startsWith('tower'))));
  const beamCount = phys.constraints.filter((c) => !c.broken
    && (c.kind === KIND_BEAM_WOOD || c.kind === KIND_BEAM_STEEL)
    && (c.a.part === 'beam' || c.b.part === 'beam' || (c.group && c.group.startsWith('tower')))).length;
  if (beamCount >= 10 && beamPts.length >= 10) {
    const top = Math.min(...beamPts.map((p) => p.y));
    const still = maxSpeedOfPoints(beamPts) < 1.2;
    if (top < FIELD.groundY - 150 && still) {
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
  // Launch: cart distance from its launch point, in metres — only after a
  // real launch (Space), so driving 30 m does not cheese the star.
  if (cart && cart.launched && state.launchStartX !== null) {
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
  // Drive: push the cart's wheels forward. Wear accumulates separately;
  // condition is recomputed as a level after the physics step (below), so
  // a broken chassis beam drops it at once instead of leaving it at 100%
  // while the cart is visibly damaged (L4 round 3, NOTA 2).
  const cart = state.cart;
  if (cart && cart.driving) {
    for (const w of [cart.wheelR, cart.wheelF]) {
      w.px = w.x - 3.2;
    }
    cart.wear += dt * 0.4;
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
  // Cart condition as a level: 25 points per broken chassis beam plus
  // driving wear — so a landing that snaps a beam reads 75%, not 100%.
  if (cart) {
    const cartBroken = phys.constraints.filter((c) => c.group === cart.group && c.broken).length;
    cart.condition = Math.max(0, 100 - cartBroken * 25 - cart.wear);
  }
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
