// Input: mouse (build / grab / erase) + keyboard (tools, drive, launch).
// Coordinates are converted from the canvas box into the 1280x720 field.
import { FIELD, PART_ORDER, PARTS } from './config.js';
import { buildBall, buildBeam, buildBox, buildCatapult, buildCrane, buildFan, buildRope, buildSpring, buildWeight, buildWheel, buildAnchor, eraseAt, launchCart } from './world.js';

export const ACTION_CONFIRM = 'confirm';
export const ACTION_PAUSE = 'pause';

export function createInput(canvas, world, hooks) {
  const state = world.state;
  let mouse = { x: 0, y: 0, down: false };
  let dragStart = null;
  let grabbed = null;

  function toField(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * FIELD.width,
      y: ((event.clientY - rect.top) / rect.height) * FIELD.height,
    };
  }

  function placePartAt(p, tool) {
    const x = p.x;
    const y = p.y;
    if (tool === 'beamWood') buildBeam(world, x - 32, y, x + 32, y, false);
    else if (tool === 'beamSteel') buildBeam(world, x - 32, y, x + 32, y, true);
    else if (tool === 'ball') buildBall(world, x, y);
    else if (tool === 'box') buildBox(world, x, y);
    else if (tool === 'rope') buildRope(world, x - 40, y - 30, x + 40, y + 30);
    else if (tool === 'spring') buildSpring(world, x - 40, y, x + 40, y);
    else if (tool === 'anchor') buildAnchor(world, x, y);
    else if (tool === 'wheel') buildWheel(world, x, y);
    else if (tool === 'weight') buildWeight(world, x, y);
    else if (tool === 'fan') buildFan(world, x, y);
    else if (tool === 'wrecker') buildCrane(world, x, y, 230);
    else if (tool === 'catapult') buildCatapult(world, x, y + 40);
  }

  canvas.addEventListener('mousedown', (event) => {
    const p = toField(event);
    mouse = { ...p, down: true };
    if (state.mode === 'decision') {
      // Click a challenge card to pick it (1 = Menara, 2 = Jembatan).
      if (p.y >= 180 && p.y <= 480) {
        if (p.x >= 270 && p.x <= 610) { hooks.onChallengePick(1); return; }
        if (p.x >= 670 && p.x <= 1010) { hooks.onChallengePick(2); return; }
      }
      return;
    }
    if (p.y > FIELD.height - 64) {
      // Toolbar click: pick the slot under the cursor.
      const idx = Math.floor((p.x - 24) / 72);
      if (idx >= 0 && idx < PART_ORDER.length) state.tool = PART_ORDER[idx];
      return;
    }
    if (state.mode === 'erase') {
      eraseAt(world, p.x, p.y);
      return;
    }
    if (state.mode === 'grab') {
      // Grab the nearest point.
      let best = null;
      let bestD = 40;
      for (const pt of world.phys.points) {
        const d = Math.hypot(pt.x - p.x, pt.y - p.y);
        if (d < bestD) { bestD = d; best = pt; }
      }
      grabbed = best;
      return;
    }
    dragStart = p;
  });

  canvas.addEventListener('mousemove', (event) => {
    const p = toField(event);
    mouse = { ...p, down: mouse.down };
    if (grabbed) {
      grabbed.x = p.x;
      grabbed.y = p.y;
      grabbed.px = p.x;
      grabbed.py = p.y;
    }
  });

  canvas.addEventListener('mouseup', (event) => {
    const p = toField(event);
    mouse.down = false;
    if (grabbed) { grabbed = null; return; }
    if (dragStart && state.mode === 'build') {
      const dx = p.x - dragStart.x;
      const dy = p.y - dragStart.y;
      if (Math.hypot(dx, dy) > 12 && (state.tool === 'beamWood' || state.tool === 'beamSteel' || state.tool === 'rope' || state.tool === 'spring')) {
        if (state.tool === 'beamWood') buildBeam(world, dragStart.x, dragStart.y, p.x, p.y, false);
        else if (state.tool === 'beamSteel') buildBeam(world, dragStart.x, dragStart.y, p.x, p.y, true);
        else if (state.tool === 'rope') buildRope(world, dragStart.x, dragStart.y, p.x, p.y);
        else if (state.tool === 'spring') buildSpring(world, dragStart.x, dragStart.y, p.x, p.y);
      } else {
        placePartAt(p, state.tool);
      }
    }
    dragStart = null;
  });

  window.addEventListener('keydown', (event) => {
    const k = event.key.toLowerCase();
    if (k === ' ') {
      event.preventDefault();
      launchCart(world);
      return;
    }
    if (k === 'enter') { hooks.onConfirm(); return; }
    if (k === 'p') { hooks.onPause(); return; }
    if (k === 'c' || k === 'escape') { hooks.onDecision(); return; }
    if (k === 'r') { hooks.onRestart(); return; }
    if (k === 'g') { state.mode = state.mode === 'grab' ? 'build' : 'grab'; return; }
    if (k === 'e') { state.mode = state.mode === 'erase' ? 'build' : 'erase'; return; }
    if (k === 'd') {
      if (state.cart) state.cart.driving = !state.cart.driving;
      return;
    }
    // Keys 1/2 pick a challenge ONLY while the decision board is open;
    // in play they select the first two toolbar parts (L4 finding 2: the
    // old code intercepted them before the tool loop, so Beam Kayu/Baja
    // could only be picked with the mouse).
    if ((k === '1' || k === '2') && state.mode === 'decision') { hooks.onChallengePick(Number(k)); return; }
    for (const key of PART_ORDER) {
      if (PARTS[key].key.toLowerCase() === k) {
        state.tool = key;
        state.mode = 'build';
        return;
      }
    }
    if (k === 'arrowleft' || k === 'a') { world.phys.wind = -260; return; }
    if (k === 'arrowright') { world.phys.wind = 260; return; }
  });

  window.addEventListener('keyup', (event) => {
    const k = event.key.toLowerCase();
    if (k === 'arrowleft' || k === 'a' || k === 'arrowright') world.phys.wind = 0;
  });

  return { mouse };
}
