// AMBROL — Bengkel Ambruk. Boot and the one loop: input is read every frame,
// the world advances in fixed 1/60 s steps, and the renderer paints what is
// there. The game moves between title, play, paused, decision and over.
// ?seed=N fixes the random pattern. ?shot=collapse|build|launch|decision
// (with &seed=N) stages that scene instead of running the loop, paints it
// twice and sets window.__shotReady for a screenshot.
import { STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, resetWorld, updateWorld } from './world.js';
import { createInput } from './input.js';
import { createRenderer, SCREEN_DECISION, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';
import { soundBreak, soundClick, soundLaunch, soundStar } from './audio.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
world.state.seed = seed;
const renderer = createRenderer(canvas);

let screen = SCREEN_TITLE;
let lastBreaks = 0;
let lastStars = 0;

function announce(message) {
  status.textContent = message;
}

function playSounds() {
  const breaks = world.phys.broken;
  if (breaks > lastBreaks) { soundBreak(); lastBreaks = breaks; }
  if (world.state.stars > lastStars) { soundStar(); lastStars = world.state.stars; }
}

function runShot(name) {
  const scene = stageShot(name, world);
  screen = scene.screen;
  let painted = 0;
  function paint() {
    renderer.draw(world.state, screen, world);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, world, {
    onConfirm() {
      if (screen === SCREEN_TITLE) {
        screen = SCREEN_PLAY;
        world.state.timerRunning = true;
        announce('Playing. Build with the toolbar, drive with D, launch with Space.');
        soundClick();
      }
    },
    onPause() {
      if (screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; world.state.paused = true; }
      else if (screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; world.state.paused = false; }
    },
    onDecision() {
      if (screen === SCREEN_PLAY) screen = SCREEN_DECISION;
      else if (screen === SCREEN_DECISION) screen = SCREEN_PLAY;
    },
    onRestart() {
      resetWorld(world);
      screen = SCREEN_TITLE;
    },
    onChallengePick(n) {
      if (screen !== SCREEN_DECISION) return;
      world.state.challengeIndex = n - 1;
      screen = SCREEN_PLAY;
      world.state.timerRunning = true;
      soundClick();
    },
  });
  void input;
  let accumulator = 0;
  let last = performance.now();

  function frame(now) {
    requestAnimationFrame(frame);
    let elapsed = (now - last) / 1000;
    last = now;
    if (elapsed > MAX_FRAME) elapsed = MAX_FRAME;
    if (screen === SCREEN_PLAY && !world.state.paused) {
      accumulator += elapsed * world.state.speed;
      while (accumulator >= STEP) {
        updateWorld(world, STEP);
        accumulator -= STEP;
      }
      playSounds();
      if (world.state.timer <= 0 && screen === SCREEN_PLAY) screen = SCREEN_OVER;
    }
    renderer.draw(world.state, screen, world);
  }
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
