// The screenshot scenes behind ?shot=collapse|build|launch|decision.
// Each one plays the real rules forward from a fresh world for a fixed
// number of steps, so the frame is what a short game really looks like and
// the same seed always gives the same frame.
import { CANYON, FIELD, STEP } from './config.js';
import {
  buildBall, buildBox, buildBridge, buildCart, buildCatapult, buildCrane,
  buildTower, buildWeight, buildBeam, launchCart, resetWorld,
} from './world.js';
import { stepPhysics } from './physics.js';
import { SCREEN_DECISION, SCREEN_PLAY } from './render.js';

function stepN(world, n) {
  for (let i = 0; i < n; i += 1) {
    stepPhysics(world.phys, null);
  }
}

function collapseScene(world) {
  resetWorld(world);
  const { state } = world;
  buildTower(world, 560, FIELD.groundY);
  buildCrane(world, 760, 110, 230);
  buildCart(world, 300, FIELD.groundY - 34);
  buildCatapult(world, 180, FIELD.groundY);
  // Swing the wrecking ball at the tower: previous position behind, so the
  // first step already carries it toward the tower.
  const ball = state.crane.ball;
  ball.px = ball.x + 10;
  ball.py = ball.y - 2;
  stepN(world, 115);
  state.partsUsed = 18; // 10 tower + 2 crane + 6 cart
  state.challengeIndex = 0;
  state.timer = 41;
  state.timerRunning = true;
  if (state.cart) state.cart.condition = 82;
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
  state.partsUsed = 18;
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
  buildCart(world, 240, FIELD.groundY - 34);
  buildCatapult(world, 180, FIELD.groundY);
  launchCart(world);
  stepN(world, 48);
  // The staged steps run stepPhysics directly, so update the launch readout
  // from the cart's real position here.
  if (state.cart && state.launchStartX !== null) {
    const cx = (state.cart.rear.x + state.cart.front.x) / 2;
    state.launchBestM = Math.max(0, (cx - state.launchStartX) / 20);
  }
  state.partsUsed = 22; // 8 bridge + 2 ropes + 6 cart + 2 catapult + 4 tali
  state.challengeIndex = 2;
  state.timer = 41;
  state.timerRunning = true;
  return { screen: SCREEN_PLAY, best: 0 };
}

function decisionScene(world) {
  resetWorld(world);
  const { state } = world;
  buildTower(world, 300, FIELD.groundY);
  buildCart(world, 950, FIELD.groundY - 34);
  stepN(world, 30);
  // Freeze the cart's drift so the board shows a still yard.
  if (state.cart) {
    for (const p of [state.cart.rear, state.cart.front, state.cart.cabinTop, state.cart.wheelR, state.cart.wheelF]) {
      p.px = p.x;
      p.py = p.y;
    }
  }
  // Only the crane + catapult stand so far: 2 parts used, 22 left. Menara
  // (18) and Jembatan+Kereta (22) each fit alone — never together.
  state.partsUsed = 2;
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
