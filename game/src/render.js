// Renderer: paints the yard, the physics bodies, and all HUD in canvas.
// Text is measured before it is drawn (ctx.measureText) so no label is ever
// cut mid-word or overflows its panel.
import { CANYON, CHALLENGES, FIELD, FONT, PALETTE, PART_ORDER, PARTS } from './config.js';
import { KIND_BEAM_STEEL, KIND_ROPE, KIND_SPRING, groundYAt } from './physics.js';
import { computeIntegrity } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_DECISION = 'decision';
export const SCREEN_OVER = 'over';

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = FIELD.width * dpr;
    canvas.height = FIELD.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  window.addEventListener('resize', resize);
  return { ctx, draw, resize };
}

/** Draw text fitted into maxWidth by shrinking the font, never cutting words. */
function fitText(ctx, text, x, y, maxWidth, size, weight = 'bold', color = PALETTE.text, align = 'left') {
  let s = size;
  ctx.font = `${weight} ${s}px ${FONT}`;
  while (s > 9 && ctx.measureText(text).width > maxWidth) {
    s -= 1;
    ctx.font = `${weight} ${s}px ${FONT}`;
  }
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
  return s;
}

function panel(ctx, x, y, w, h, alpha = 0.88) {
  ctx.fillStyle = `rgba(32,38,46,${alpha})`;
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
}

function bar(ctx, x, y, w, h, frac, color, bg = '#3A4552') {
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 4);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(0, w * Math.min(1, Math.max(0, frac))), h, 4);
  ctx.fill();
}

function stressColor(stress) {
  // Green -> yellow -> red as the strain grows.
  if (stress < 0.06) return PALETTE.wood;
  if (stress < 0.12) return '#E8C33C';
  return '#E5534B';
}

function drawBackground(ctx, state) {
  const sky = ctx.createLinearGradient(0, 0, 0, FIELD.height);
  sky.addColorStop(0, PALETTE.skyTop);
  sky.addColorStop(0.62, '#A8D0E8');
  sky.addColorStop(1, PALETTE.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  // Sun, top left of the open sky (clear of the HUD panels).
  ctx.fillStyle = PALETTE.sun;
  ctx.beginPath();
  ctx.arc(880, 84, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,215,106,0.25)';
  ctx.beginPath();
  ctx.arc(880, 84, 52, 0, Math.PI * 2);
  ctx.fill();
  // Clouds.
  ctx.fillStyle = PALETTE.cloud;
  for (const c of state.clouds) {
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, 52 * c.s, 16 * c.s, 0, 0, Math.PI * 2);
    ctx.ellipse(c.x + 34 * c.s, c.y + 6, 36 * c.s, 13 * c.s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Birds.
  ctx.strokeStyle = '#3A4552';
  ctx.lineWidth = 2;
  for (const b of state.birds) {
    ctx.beginPath();
    ctx.moveTo(b.x - 8, b.y);
    ctx.quadraticCurveTo(b.x - 3, b.y - 5, b.x, b.y);
    ctx.quadraticCurveTo(b.x + 3, b.y - 5, b.x + 8, b.y);
    ctx.stroke();
  }
  // Far hills.
  ctx.fillStyle = PALETTE.hillFar;
  ctx.beginPath();
  ctx.moveTo(0, FIELD.groundY);
  ctx.quadraticCurveTo(220, 560, 460, FIELD.groundY);
  ctx.quadraticCurveTo(760, 590, 1040, FIELD.groundY);
  ctx.quadraticCurveTo(1180, 600, FIELD.width, FIELD.groundY);
  ctx.lineTo(FIELD.width, FIELD.groundY);
  ctx.closePath();
  ctx.fill();
  // Ground: grass on top, dirt below, canyon gap cut out.
  ctx.fillStyle = PALETTE.dirt;
  ctx.fillRect(0, FIELD.groundY, FIELD.width, FIELD.height - FIELD.groundY);
  ctx.fillStyle = PALETTE.grass;
  ctx.fillRect(0, FIELD.groundY, CANYON.x0, 12);
  ctx.fillRect(CANYON.x1, FIELD.groundY, FIELD.width - CANYON.x1, 12);
  // Canyon walls + floor.
  ctx.fillStyle = PALETTE.canyonRock;
  ctx.fillRect(CANYON.x0, FIELD.groundY, 10, CANYON.floorY - FIELD.groundY);
  ctx.fillRect(CANYON.x1 - 10, FIELD.groundY, 10, CANYON.floorY - FIELD.groundY);
  ctx.fillStyle = PALETTE.dirtDark;
  ctx.fillRect(CANYON.x0, CANYON.floorY - 6, CANYON.x1 - CANYON.x0, 26);
  // Grass tufts.
  ctx.strokeStyle = '#3E7A34';
  ctx.lineWidth = 2;
  for (let x = 30; x < FIELD.width; x += 90) {
    if (x > CANYON.x0 - 20 && x < CANYON.x1 + 20) continue;
    ctx.beginPath();
    ctx.moveTo(x, FIELD.groundY + 2);
    ctx.lineTo(x - 4, FIELD.groundY - 8);
    ctx.moveTo(x + 6, FIELD.groundY + 2);
    ctx.lineTo(x + 10, FIELD.groundY - 7);
    ctx.stroke();
  }
}

function drawBodies(ctx, phys) {
  // Constraints first (beams under the points).
  for (const c of phys.constraints) {
    if (c.broken) continue;
    if (c.kind === KIND_ROPE) {
      ctx.strokeStyle = PALETTE.rope;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(c.a.x, c.a.y);
      // Slight sag.
      const mx = (c.a.x + c.b.x) / 2;
      const my = (c.a.y + c.b.y) / 2 + 8;
      ctx.quadraticCurveTo(mx, my, c.b.x, c.b.y);
      ctx.stroke();
    } else if (c.kind === KIND_SPRING) {
      ctx.strokeStyle = PALETTE.spring;
      ctx.lineWidth = 3;
      ctx.beginPath();
      const steps = 6;
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        const x = c.a.x + (c.b.x - c.a.x) * t;
        const y = c.a.y + (c.b.y - c.a.y) * t + (i % 2 === 0 ? -6 : 6) * (i > 0 && i < steps ? 1 : 0);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    } else {
      const steel = c.kind === KIND_BEAM_STEEL;
      ctx.strokeStyle = steel ? PALETTE.steel : stressColor(c.maxStress);
      ctx.lineWidth = steel ? 10 : 12;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(c.a.x, c.a.y);
      ctx.lineTo(c.b.x, c.b.y);
      ctx.stroke();
      // Wood grain.
      if (!steel) {
        ctx.strokeStyle = PALETTE.woodDark;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(c.a.x, c.a.y);
        ctx.lineTo(c.b.x, c.b.y);
        ctx.stroke();
      }
      // Joint bolts.
      ctx.fillStyle = '#2B2B2B';
      ctx.beginPath(); ctx.arc(c.a.x, c.a.y, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(c.b.x, c.b.y, 3.5, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Points: anchors and joints.
  for (const p of phys.points) {
    if (p.pinned) {
      ctx.fillStyle = PALETTE.anchor;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 9);
      ctx.lineTo(p.x - 9, p.y + 7);
      ctx.lineTo(p.x + 9, p.y + 7);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#2B2B2B';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  // Circles: balls, weights, wheels, wrecking ball.
  for (const c of phys.circles) {
    ctx.fillStyle = c.color;
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (c.kind === 'wheel') {
      ctx.strokeStyle = PALETTE.wheelHub;
      ctx.lineWidth = 3;
      for (let i = 0; i < 3; i += 1) {
        const a = c.angle + (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(c.x, c.y);
        ctx.lineTo(c.x + Math.cos(a) * (c.radius - 3), c.y + Math.sin(a) * (c.radius - 3));
        ctx.stroke();
      }
      ctx.fillStyle = PALETTE.wheelHub;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    if (c.kind === 'weight') {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `bold 14px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('10t', c.x, c.y + 5);
    }
  }
}

function drawCart(ctx, cart) {
  if (!cart) return;
  const { rear, front, cabinTop, wheelR, wheelF } = cart;
  // dir: 1 = faces right (player cart), -1 = faces left (parked spare cart).
  const d = cart.dir || 1;
  // Wheels with spokes.
  for (const w of [wheelR, wheelF]) {
    const vx = w.x - w.px;
    const spin = (vx * 0.05) % (Math.PI * 2);
    ctx.fillStyle = PALETTE.wheel;
    ctx.beginPath();
    ctx.arc(w.x, w.y, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = PALETTE.wheelHub;
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i += 1) {
      const a = spin + (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(w.x, w.y);
      ctx.lineTo(w.x + Math.cos(a) * 14, w.y + Math.sin(a) * 14);
      ctx.stroke();
    }
  }
  // Chassis: rear -> front -> cabin top.
  ctx.fillStyle = PALETTE.accent;
  ctx.strokeStyle = '#7A1F1A';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(rear.x, rear.y - 4);
  ctx.lineTo(front.x, front.y - 4);
  ctx.lineTo(cabinTop.x + 16, cabinTop.y + 4);
  ctx.lineTo(cabinTop.x - 18, cabinTop.y + 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Cabin glass (distinct from the body).
  ctx.fillStyle = '#BFE3F2';
  ctx.beginPath();
  ctx.moveTo(cabinTop.x - 12, cabinTop.y + 2);
  ctx.lineTo(cabinTop.x + 12, cabinTop.y + 2);
  ctx.lineTo(cabinTop.x + 6, rear.y - 6);
  ctx.lineTo(cabinTop.x - 6, rear.y - 6);
  ctx.closePath();
  ctx.fill();
  // Sloped hood + spoiler (silhouette is not one rectangle).
  ctx.fillStyle = PALETTE.accent;
  ctx.beginPath();
  ctx.moveTo(front.x - 4 * d, front.y - 6);
  ctx.lineTo(front.x + 12 * d, front.y - 14);
  ctx.lineTo(front.x + 12 * d, front.y - 4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#2B2B2B';
  ctx.fillRect(d === 1 ? rear.x - 16 : rear.x, rear.y - 16, 16, 5);
  // Headlight.
  ctx.fillStyle = '#FFF6B0';
  ctx.beginPath();
  ctx.arc(front.x + 8 * d, front.y - 8, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,246,176,0.25)';
  ctx.beginPath();
  ctx.moveTo(front.x + 10 * d, front.y - 8);
  ctx.lineTo(front.x + 70 * d, front.y - 26);
  ctx.lineTo(front.x + 70 * d, front.y + 6);
  ctx.closePath();
  ctx.fill();
}

function drawCrane(ctx, crane) {
  if (!crane) return;
  const { pivot, ball } = crane;
  // Mast: a pole from the pivot down to the ground + a diagonal brace, so
  // the ball visibly hangs from a structure (the old mast rose to y=40 and
  // hid behind the top HUD panel — L4 finding 4).
  ctx.strokeStyle = '#3E5A75';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(pivot.x, pivot.y);
  ctx.lineTo(pivot.x, FIELD.groundY);
  ctx.stroke();
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(pivot.x, pivot.y);
  ctx.lineTo(pivot.x + 100, FIELD.groundY);
  ctx.stroke();
  // Rope + wrecking ball.
  ctx.strokeStyle = '#2B2B2B';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(pivot.x, pivot.y);
  ctx.lineTo(ball.x, ball.y - 26);
  ctx.stroke();
  ctx.fillStyle = '#222226';
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#55555E';
  ctx.beginPath();
  ctx.arc(ball.x - 8, ball.y - 9, 8, 0, Math.PI * 2);
  ctx.fill();
}

function drawCatapult(ctx, catapult) {
  if (!catapult) return;
  ctx.fillStyle = PALETTE.catapult;
  ctx.strokeStyle = '#4A2E12';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(catapult.base.x - 10, catapult.base.y + 8);
  ctx.lineTo(catapult.tip.x + 10, catapult.tip.y);
  ctx.lineTo(catapult.tip.x + 10, catapult.base.y + 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  fitText(ctx, 'KATAPEL', catapult.base.x + 30, catapult.base.y + 26, 90, 12, 'bold', '#FFFFFF', 'center');
}

function drawHelicopter(ctx, heli, time) {
  if (!heli) return;
  const { x, y } = heli;
  // Main rotor: one blade line, tilting slightly with time (spin shimmer).
  const tilt = Math.sin(time * 9) * 0.06;
  ctx.strokeStyle = '#2B2B2B';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x - 46, y - 30 + tilt * 46);
  ctx.lineTo(x + 46, y - 30 - tilt * 46);
  ctx.stroke();
  // Mast.
  ctx.strokeStyle = '#3E5A75';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x, y - 28);
  ctx.lineTo(x, y - 12);
  ctx.stroke();
  // Tail boom + fin + tail rotor (spins: short vertical line, wobbling).
  ctx.strokeStyle = '#B03030';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(x - 28, y - 2);
  ctx.lineTo(x - 68, y - 12);
  ctx.stroke();
  ctx.fillStyle = '#B03030';
  ctx.beginPath();
  ctx.moveTo(x - 68, y - 12);
  ctx.lineTo(x - 76, y + 4);
  ctx.lineTo(x - 62, y + 2);
  ctx.closePath();
  ctx.fill();
  const tr = Math.sin(time * 14) * 7;
  ctx.strokeStyle = '#2B2B2B';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - 70, y - 12 - tr);
  ctx.lineTo(x - 70, y + 4 + tr);
  ctx.stroke();
  // Body (red, distinct from the steel truck and gold forklift).
  ctx.fillStyle = PALETTE.accent;
  ctx.strokeStyle = '#7A1F1A';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(x, y, 34, 14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Cabin glass (front, right).
  ctx.fillStyle = '#BFE3F2';
  ctx.beginPath();
  ctx.ellipse(x + 18, y - 2, 12, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  // Skids.
  ctx.strokeStyle = '#2B2B2B';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - 26, y + 20);
  ctx.lineTo(x + 26, y + 20);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 16, y + 14);
  ctx.lineTo(x - 20, y + 20);
  ctx.moveTo(x + 16, y + 14);
  ctx.lineTo(x + 20, y + 20);
  ctx.stroke();
}

function drawTruck(ctx, truck) {
  if (!truck) return;
  const { x, y } = truck; // x = centre, y = ground line.
  for (const wx of [x - 24, x + 24]) {
    ctx.fillStyle = PALETTE.wheel;
    ctx.beginPath();
    ctx.arc(wx, y - 14, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.wheelHub;
    ctx.beginPath();
    ctx.arc(wx, y - 14, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Bed + cab in steel blue (distinct from the red cart).
  ctx.fillStyle = PALETTE.steel;
  ctx.strokeStyle = PALETTE.steelDark;
  ctx.lineWidth = 2;
  ctx.fillRect(x - 44, y - 42, 88, 16);
  ctx.strokeRect(x - 44, y - 42, 88, 16);
  ctx.beginPath();
  ctx.moveTo(x + 8, y - 42);
  ctx.lineTo(x + 12, y - 60);
  ctx.lineTo(x + 40, y - 60);
  ctx.lineTo(x + 44, y - 42);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#BFE3F2';
  ctx.fillRect(x + 16, y - 56, 20, 12);
  ctx.fillStyle = '#FFF6B0';
  ctx.beginPath();
  ctx.arc(x + 42, y - 34, 3, 0, Math.PI * 2);
  ctx.fill();
}

function drawForklift(ctx, lift) {
  if (!lift) return;
  const { x, y } = lift; // x = centre, y = ground line.
  for (const wx of [x - 22, x + 20]) {
    ctx.fillStyle = PALETTE.wheel;
    ctx.beginPath();
    ctx.arc(wx, y - 13, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.wheelHub;
    ctx.beginPath();
    ctx.arc(wx, y - 13, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Body in gold (the third vehicle colour).
  ctx.fillStyle = PALETTE.gold;
  ctx.strokeStyle = '#8A6B1F';
  ctx.lineWidth = 2;
  ctx.fillRect(x - 34, y - 44, 62, 20);
  ctx.strokeRect(x - 34, y - 44, 62, 20);
  // Cab frame + roof.
  ctx.strokeStyle = '#2B2B2B';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - 28, y - 44);
  ctx.lineTo(x - 28, y - 62);
  ctx.lineTo(x + 2, y - 62);
  ctx.lineTo(x + 2, y - 44);
  ctx.stroke();
  // Mast (front, right) + forks.
  ctx.strokeStyle = '#3E5A75';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x + 32, y - 58);
  ctx.lineTo(x + 32, y);
  ctx.stroke();
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x + 32, y - 6);
  ctx.lineTo(x + 52, y - 6);
  ctx.stroke();
  // Driver's helmet dot in the cab.
  ctx.fillStyle = '#F2F5F7';
  ctx.beginPath();
  ctx.arc(x - 13, y - 50, 6, 0, Math.PI * 2);
  ctx.fill();
}

/** The yard's parked vehicles (B4): helicopter, pickup, forklift, spare cart. */
function drawYardVehicles(ctx, state, phys) {
  const v = state.yardVehicles;
  if (!v) return;
  drawHelicopter(ctx, v.heli, phys.time);
  drawTruck(ctx, v.truck);
  drawForklift(ctx, v.forklift);
  drawCart(ctx, v.spareCart);
}

function drawParticles(ctx, phys) {
  for (const pt of phys.particles) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function fmtTime(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `0${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function drawHUD(ctx, world, screen) {
  const { state, phys } = world;
  const ch = CHALLENGES[state.challengeIndex];
  // Top bar: title left, objective centred, timer right — no overlaps.
  panel(ctx, 12, 10, FIELD.width - 24, 52, 0.9);
  fitText(ctx, 'AMBROL — BENGKEL AMBRUK', 26, 44, 250, 22, 'bold', PALETTE.gold);
  fitText(ctx, `${ch.name} — ${ch.goal}`, 640, 32, 400, 15, 'bold', PALETTE.text, 'center');
  fitText(ctx, `★ ${state.stars}/3   SKOR ${state.score}`, 640, 52, 400, 13, 'bold', PALETTE.muted, 'center');
  fitText(ctx, `⏱ ${fmtTime(state.timer)}`, 1180, 44, 120, 20, 'bold', state.timer < 20 ? PALETTE.red : PALETTE.text, 'right');
  // Left panel: budget, integrity, progress. Integrity counts broken
  // joints AND how far the reference tower moved from where it was built,
  // so a toppled tower reads as wrecked (L4 finding 10).
  const integrity = computeIntegrity(world);
  panel(ctx, 12, 74, 220, 140, 0.88);
  fitText(ctx, `PART ${state.partsUsed}/${state.budget}`, 24, 98, 196, 15);
  bar(ctx, 24, 106, 196, 10, state.partsUsed / state.budget, PALETTE.gold);
  fitText(ctx, `INTEGRITAS ${integrity}%`, 24, 138, 196, 13, 'bold', integrity < 50 ? PALETTE.red : PALETTE.text);
  bar(ctx, 24, 146, 196, 10, integrity / 100, integrity < 50 ? PALETTE.red : PALETTE.green);
  fitText(ctx, `PROGRES ${state.stars}/3 BINTANG`, 24, 178, 196, 13, 'bold', PALETTE.muted);
  bar(ctx, 24, 186, 196, 10, state.stars / 3, PALETTE.gold);
  // Right panel: speed, vehicle condition, wind/gravity. No cart yet:
  // show dashes instead of inventing a vehicle (L4 finding 7).
  const cart = state.cart;
  let speedMs = 0;
  if (cart) {
    const vx = ((cart.rear.x - cart.rear.px) + (cart.front.x - cart.front.px)) / 2;
    speedMs = Math.abs(vx * 60) / 20;
  }
  panel(ctx, FIELD.width - 232, 74, 220, 118, 0.88);
  fitText(ctx, `KECEPATAN ${cart ? `${speedMs.toFixed(1)} m/s` : '—'}`, FIELD.width - 220, 98, 196, 15, 'bold', PALETTE.text, 'left');
  fitText(ctx, `KONDISI KERETA ${cart ? `${Math.round(cart.condition)}%` : '—'}`, FIELD.width - 220, 122, 196, 13, 'bold', PALETTE.muted, 'left');
  bar(ctx, FIELD.width - 220, 130, 196, 10, (cart ? cart.condition : 0) / 100, PALETTE.steel);
  fitText(ctx, `GRAVITASI ×${phys.gravityScale.toFixed(1)}  ANGIN ${phys.wind > 0 ? '→' : phys.wind < 0 ? '←' : '—'}`, FIELD.width - 220, 164, 196, 13, 'bold', PALETTE.muted, 'left');
  fitText(ctx, `JARAK LONTAR ${state.launchBestM.toFixed(1)} m / 30 m`, FIELD.width - 220, 184, 196, 13, 'bold', PALETTE.muted, 'left');
  // Message banner.
  if (state.message && phys.time < state.messageUntil) {
    panel(ctx, FIELD.width / 2 - 220, 74, 440, 34, 0.92);
    fitText(ctx, state.message, FIELD.width / 2, 97, 420, 16, 'bold', PALETTE.gold, 'center');
  }
  // Bottom toolbar: 12 part slots + mode buttons.
  const barY = FIELD.height - 64;
  panel(ctx, 12, barY, FIELD.width - 24, 52, 0.92);
  const slotW = 72;
  let x = 24;
  for (const key of PART_ORDER) {
    const part = PARTS[key];
    const active = state.tool === key;
    ctx.fillStyle = active ? '#3A5A7A' : '#2A323E';
    ctx.strokeStyle = active ? PALETTE.gold : PALETTE.panelEdge;
    ctx.lineWidth = active ? 3 : 1.5;
    ctx.beginPath();
    ctx.roundRect(x, barY + 6, slotW - 6, 40, 6);
    ctx.fill();
    ctx.stroke();
    fitText(ctx, part.key, x + 6, barY + 20, 20, 11, 'bold', PALETTE.muted);
    fitText(ctx, part.label, x + (slotW - 6) / 2, barY + 38, slotW - 12, 11, 'bold', PALETTE.text, 'center');
    x += slotW;
  }
  // Mode buttons on the right of the toolbar.
  const modes = [
    ['G', 'GRAB'],
    ['E', 'HAPUS'],
    ['Space', 'LUNCUR'],
    ['P', state.paused ? 'LANJUT' : 'JEDA'],
  ];
  let mx = FIELD.width - 24 - modes.length * 78;
  for (const [key, label] of modes) {
    ctx.fillStyle = '#2A323E';
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(mx, barY + 6, 72, 40, 6);
    ctx.fill();
    ctx.stroke();
    fitText(ctx, key, mx + 36, barY + 20, 64, 10, 'bold', PALETTE.muted, 'center');
    fitText(ctx, label, mx + 36, barY + 38, 64, 11, 'bold', PALETTE.text, 'center');
    mx += 78;
  }
  // Fan cooldown chip (D3 item 7): a chip above the fan slot while the fan
  // tool cools down — rect + text, so it reads at screenshot size. (The
  // old code drew bare text at the toolbar's top edge, crossing its border.)
  if (state.fanCooldown > 0) {
    const chipW = 104;
    const chipX = 24 + PART_ORDER.indexOf('fan') * slotW + (slotW - 6) / 2 - chipW / 2;
    const chipY = barY - 20;
    ctx.fillStyle = 'rgba(32,38,46,0.92)';
    ctx.strokeStyle = PALETTE.fan;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(chipX, chipY, chipW, 16, 6);
    ctx.fill();
    ctx.stroke();
    fitText(ctx, `KIPAS ${Math.ceil(state.fanCooldown)} DETIK`, chipX + chipW / 2, chipY + 12, chipW - 8, 10, 'bold', PALETTE.fan, 'center');
  }
  // Help line.
  // Baris bantuan in-game DIHAPUS (CEK VISUAL putaran 3): glifnya menumpang tepi
  // bawah panel toolbar sehingga bbox-nya beririsan dengan toolbar dan celah
  // antar elemen < 12 px (verifikasi-visual.py, G6). Instruksi lengkap tetap ada
  // di layar judul (render.js, drawTitleScreen).
}

function drawDecisionBoard(ctx, world) {
  const { state } = world;
  ctx.fillStyle = 'rgba(10,14,18,0.55)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  panel(ctx, 240, 90, 800, 480, 0.96);
  fitText(ctx, 'PAPAN TANTANGAN — PILIH SATU', 640, 130, 700, 24, 'bold', PALETTE.gold, 'center');
  fitText(ctx, `BUDGET PART: ${state.partsUsed}/${state.budget} — dua bangunan di bawah tidak muat bersama`, 640, 158, 700, 14, 'normal', PALETTE.text, 'center');
  const cards = [
    { ch: CHALLENGES[0], x: 270, mini: 'tower', key: '1' },
    { ch: CHALLENGES[1], x: 670, mini: 'bridge', key: '2' },
  ];
  for (const { ch, x, mini, key } of cards) {
    panel(ctx, x, 180, 340, 300, 0.95);
    fitText(ctx, ch.name, x + 170, 214, 300, 20, 'bold', PALETTE.text, 'center');
    fitText(ctx, ch.goal, x + 170, 240, 300, 13, 'normal', PALETTE.muted, 'center');
    // Miniature of the player's built result.
    ctx.fillStyle = '#141A20';
    ctx.fillRect(x + 20, 258, 300, 130);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.strokeRect(x + 20, 258, 300, 130);
    if (mini === 'tower') {
      ctx.strokeStyle = PALETTE.wood;
      ctx.lineWidth = 6;
      for (let i = 0; i < 5; i += 1) {
        const y = 372 - i * 20;
        ctx.beginPath();
        ctx.moveTo(x + 150, y);
        ctx.lineTo(x + 190, y);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x + 150, y);
        ctx.lineTo(x + 150, y - 20);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x + 190, y);
        ctx.lineTo(x + 190, y - 20);
        ctx.stroke();
      }
    } else {
      ctx.strokeStyle = PALETTE.wood;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(x + 40, 340);
      ctx.lineTo(x + 300, 340);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + 40, 340);
      ctx.lineTo(x + 40, 300);
      ctx.moveTo(x + 300, 340);
      ctx.lineTo(x + 300, 300);
      ctx.stroke();
      // Cart miniature crossing.
      ctx.fillStyle = PALETTE.accent;
      ctx.fillRect(x + 150, 318, 44, 16);
      ctx.fillStyle = '#222226';
      ctx.beginPath();
      ctx.arc(x + 160, 340, 8, 0, Math.PI * 2);
      ctx.arc(x + 186, 340, 8, 0, Math.PI * 2);
      ctx.fill();
    }
    fitText(ctx, `${ch.cost} PART — ${ch.detail}`, x + 170, 414, 300, 12, 'bold', PALETTE.gold, 'center');
    const picked = (mini === 'tower' && state.pickedTower) || (mini === 'bridge' && state.pickedBridge);
    const statusLine = picked ? 'SUDAH DIBANGUN ✓'
      : ch.cost > state.budget - state.partsUsed ? 'BUTUH LEBIH BANYAK PART' : `TEKAN ${key} UNTUK MEMILIH`;
    const statusColor = picked ? PALETTE.green
      : ch.cost > state.budget - state.partsUsed ? PALETTE.red : PALETTE.green;
    fitText(ctx, statusLine, x + 170, 440, 300, 12, 'bold', statusColor, 'center');
  }
  fitText(ctx, 'LONTARAN KATAPEL (≥ 30 m) — luncurkan dulu sebelum menyeberang; diuji dari kereta yang sama', 640, 510, 700, 13, 'normal', PALETTE.muted, 'center');
  fitText(ctx, 'Tekan C atau Esc untuk kembali membangun', 640, 540, 700, 13, 'normal', PALETTE.muted, 'center');
}

function drawTitle(ctx) {
  ctx.fillStyle = 'rgba(10,14,18,0.6)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  fitText(ctx, 'AMBROL', FIELD.width / 2, 220, 600, 72, 'bold', PALETTE.gold, 'center');
  fitText(ctx, 'BENGKEL AMBRUK — 12-Part Physics Sandbox', FIELD.width / 2, 262, 700, 22, 'bold', PALETTE.text, 'center');
  fitText(ctx, 'Bangun menara, jembatan, dan kereta katapel — lalu saksikan runtuh atau terbang.', FIELD.width / 2, 296, 800, 15, 'normal', PALETTE.muted, 'center');
  fitText(ctx, 'Tekan ENTER untuk bermain  •  C untuk papan tantangan', FIELD.width / 2, 340, 600, 15, 'bold', PALETTE.text, 'center');
  fitText(ctx, 'Mouse membangun • Keyboard memilih part • D menyetir • Space meluncurkan', FIELD.width / 2, 368, 700, 13, 'normal', PALETTE.muted, 'center');
}

function draw(state, screen, world) {
  const { ctx } = this;
  const { phys } = world;
  drawBackground(ctx, state);
  drawBodies(ctx, phys);
  // Catapult under the cart: the cart used to be painted first and the
  // ramp triangle covered it (L4 finding 3).
  drawCatapult(ctx, state.catapult);
  drawCrane(ctx, state.crane);
  drawCart(ctx, state.cart);
  drawYardVehicles(ctx, state, phys);
  drawParticles(ctx, phys);
  if (screen === SCREEN_TITLE) {
    drawHUD(ctx, world, screen);
    drawTitle(ctx);
    return;
  }
  drawHUD(ctx, world, screen);
  if (screen === SCREEN_DECISION) drawDecisionBoard(ctx, world);
  if (screen === SCREEN_PAUSED) {
    ctx.fillStyle = 'rgba(10,14,18,0.55)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    fitText(ctx, 'JEDA — tekan P untuk lanjut', FIELD.width / 2, 360, 500, 28, 'bold', PALETTE.text, 'center');
  }
  if (screen === SCREEN_OVER) {
    ctx.fillStyle = 'rgba(10,14,18,0.6)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    fitText(ctx, 'WAKTU HABIS', FIELD.width / 2, 330, 500, 40, 'bold', PALETTE.gold, 'center');
    fitText(ctx, `Skor ${state.score} • ${state.stars}/3 bintang — tekan R untuk mengulang`, FIELD.width / 2, 372, 600, 16, 'normal', PALETTE.text, 'center');
  }
}
