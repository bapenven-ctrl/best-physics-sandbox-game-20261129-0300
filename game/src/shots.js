// The screenshot scenes behind ?shot=collapse|build|launch|decision.
// Each one plays the real rules forward from a fresh world for a fixed
// number of steps, so the frame is what a short game really looks like and
// the same seed always gives the same frame. HUD numbers are never
// overwritten here: they are what the builders really spent (L4 finding 8
// — the old file hardcoded partsUsed and cart condition).
import { CANYON, FIELD, STEP } from './config.js';
import {
  buildBall, buildBox, buildBridge, buildCart, buildCatapult, buildCrane,
  buildTower, buildWeight, buildBeam, launchCart, resetWorld,
} from './world.js';
import { addCircle, addConstraint, addPoint, stepPhysics } from './physics.js';
import { SCREEN_DECISION, SCREEN_PLAY } from './render.js';

function stepN(world, n) {
  for (let i = 0; i < n; i += 1) {
    stepPhysics(world.phys, null);
  }
}

// Free set dressing for the decision yard: loose parts placed straight
// into the physics (not through the spend builders), so the budget stays
// 0/24 and both challenge cards still fit alone.
let propSeq = 1;
function propBeam(world, x1, y1, x2, y2) {
  const g = `prop${propSeq}`;
  propSeq += 1;
  const a = addPoint(world.phys, x1, y1, { group: g });
  const b = addPoint(world.phys, x2, y2, { group: g });
  addConstraint(world.phys, a, b, { kind: 'beamWood', stiffness: 1, breakStrain: 0.18, group: g });
}
function propBall(world, x, y) {
  const g = `prop${propSeq}`;
  propSeq += 1;
  addCircle(world.phys, x, y, 14, { kind: 'ball', color: '#3A3A3A', group: g });
}
function propBox(world, x, y) {
  const g = `prop${propSeq}`;
  propSeq += 1;
  const h = 22;
  const tl = addPoint(world.phys, x - h, y - h, { group: g });
  const tr = addPoint(world.phys, x + h, y - h, { group: g });
  const br = addPoint(world.phys, x + h, y + h, { group: g });
  const bl = addPoint(world.phys, x - h, y + h, { group: g });
  const mk = (a, b) => addConstraint(world.phys, a, b, { kind: 'beamWood', stiffness: 1, breakStrain: 0.22, group: g });
  mk(tl, tr); mk(tr, br); mk(br, bl); mk(bl, tl); mk(tl, br); mk(tr, bl);
}

function collapseScene(world) {
  resetWorld(world);
  const { state } = world;
  // A tower already leaning (staging-only lean) with the wrecking ball
  // swinging into its upper third: the ball's collider really breaks
  // joints now, so the frame catches the tower mid-collapse.
  buildTower(world, 560, FIELD.groundY, { lean: 2.2 });
  buildCrane(world, 640, 150, 230, { free: true });
  buildCart(world, 330, FIELD.groundY - 34);
  buildCatapult(world, 180, FIELD.groundY, { free: true });
  const ball = state.crane.ball;
  ball.px = ball.x + 10;
  ball.py = ball.y - 2;
  // 40 steps catches the tower mid-fall (integrity 56%, top dropped
  // 294 -> 332, ball inside the structure): at 85 it is already a pile
  // of rubble, at 30 the ball has only just touched it.
  stepN(world, 40);
  state.challengeIndex = 0;
  state.timer = 41;
  state.timerRunning = true;
  // B3 (PUTARAN PERBAIKAN 2): stage the fan tool as just used — cooldown 3 s
  // with the fan slot selected — so the cooldown chip (D3 item 7) renders on
  // the cover. This is staged state like the tower's staging-only lean
  // above: the chip is real UI that appears in live play whenever the fan
  // is placed (buildFan sets fanCooldown = 6).
  state.tool = 'fan';
  state.fanCooldown = 3;
  return { screen: SCREEN_PLAY, best: 0 };
}

function buildScene(world) {
  resetWorld(world);
  const { state } = world;
  buildBridge(world);
  buildWeight(world, 890, FIELD.groundY - 120);
  buildBall(world, 120, FIELD.groundY - 60);
  buildBall(world, 220, FIELD.groundY - 60);
  buildBox(world, 620, FIELD.groundY - 40);
  // Loose beams waiting to be placed.
  buildBeam(world, 120, FIELD.groundY - 120, 184, FIELD.groundY - 120, false);
  buildBeam(world, 200, FIELD.groundY - 120, 264, FIELD.groundY - 120, true);
  stepN(world, 40);
  state.tool = 'beamWood';
  state.challengeIndex = 1;
  state.timer = 52;
  state.timerRunning = true;
  return { screen: SCREEN_PLAY, best: 0 };
}

function launchScene(world) {
  resetWorld(world);
  const { state } = world;
  buildBridge(world);
  buildCart(world, 330, FIELD.groundY - 34);
  buildCatapult(world, 180, FIELD.groundY, { free: true });
  launchCart(world);
  stepN(world, 48);
  // The staged steps run stepPhysics directly, so update the launch readout
  // from the cart's real position here.
  if (state.cart && state.launchStartX !== null) {
    const cx = (state.cart.rear.x + state.cart.front.x) / 2;
    state.launchBestM = Math.max(0, (cx - state.launchStartX) / 20);
  }
  state.challengeIndex = 2;
  state.timer = 41;
  state.timerRunning = true;
  return { screen: SCREEN_PLAY, best: 0 };
}

function decisionScene(world) {
  resetWorld(world);
  const { state } = world;
  // An empty yard: only the free fixtures and loose props, so the budget
  // reads 0/24 and both cards fit alone. (The old scene built a tower +
  // a cart here and then overwrote the budget to 2/24 — L4 findings 6/8;
  // the cart also stood inside the canyon at x=950.)
  buildCrane(world, 640, 150, 230, { free: true });
  buildCatapult(world, 180, FIELD.groundY, { free: true });
  propBeam(world, 120, FIELD.groundY - 30, 184, FIELD.groundY - 30);
  propBeam(world, 420, FIELD.groundY - 30, 484, FIELD.groundY - 30);
  propBall(world, 1080, FIELD.groundY - 60);
  propBox(world, 1120, FIELD.groundY - 40);
  stepN(world, 30);
  state.challengeIndex = 0;
  state.timer = 75;
  state.timerRunning = false;
  return { screen: SCREEN_DECISION, best: 0 };
}

export function stageShot(name, world) {
  if (name === 'collapse') return collapseScene(world);
  if (name === 'build') return buildScene(world);
  if (name === 'launch') return launchScene(world);
  if (name === 'decision') return decisionScene(world);
  return { screen: SCREEN_PLAY, best: 0 };
}

export { CANYON, STEP };
