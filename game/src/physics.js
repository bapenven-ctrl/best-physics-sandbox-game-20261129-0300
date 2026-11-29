// Verlet physics: points, distance constraints (beam / rope / spring),
// circles (ball / wheel / weight), ground + wall collision, breakable joints.
// No external engine: every line below was written in this session.
import { CANYON, FIELD, GRAVITY, STEP } from './config.js';

export const KIND_BEAM_WOOD = 'beamWood';
export const KIND_BEAM_STEEL = 'beamSteel';
export const KIND_ROPE = 'rope';
export const KIND_SPRING = 'spring';

let nextPointId = 1;
let nextConstraintId = 1;
let nextBodyId = 1;

export function createPhysics() {
  return {
    points: [],
    constraints: [],
    circles: [],
    particles: [],
    gravityScale: 1,
    wind: 0,
    broken: 0,
    time: 0,
  };
}

export function addPoint(phys, x, y, opts = {}) {
  const p = {
    id: nextPointId,
    x, y, px: x, py: y,
    invMass: opts.pinned ? 0 : (opts.invMass ?? 1),
    radius: opts.radius ?? 4,
    pinned: !!opts.pinned,
    group: opts.group ?? null,
    solid: !!opts.solid,
    part: opts.part ?? null,
    // A round collider (px radius): this point pushes other bodies out of
    // its circle, so the wrecking ball really smashes what it hits.
    collider: opts.collider ?? 0,
  };
  nextPointId += 1;
  phys.points.push(p);
  return p;
}

export function addConstraint(phys, a, b, opts = {}) {
  const rest = opts.rest ?? Math.hypot(b.x - a.x, b.y - a.y);
  const c = {
    id: nextConstraintId,
    a, b, rest,
    kind: opts.kind ?? KIND_BEAM_WOOD,
    stiffness: opts.stiffness ?? 1,
    breakStrain: opts.breakStrain ?? 0,
    stress: 0,
    maxStress: 0,
    broken: false,
    group: opts.group ?? null,
  };
  nextConstraintId += 1;
  phys.constraints.push(c);
  return c;
}

export function addCircle(phys, x, y, radius, opts = {}) {
  const c = {
    id: nextBodyId,
    x, y, px: x, py: y,
    radius,
    invMass: opts.pinned ? 0 : (opts.invMass ?? 1),
    angle: opts.angle ?? 0,
    angleVel: 0,
    kind: opts.kind ?? 'ball',
    color: opts.color ?? '#3A3A3A',
    group: opts.group ?? null,
  };
  nextBodyId += 1;
  phys.circles.push(c);
  return c;
}

export function addParticle(phys, x, y, vx, vy, life, color, size) {
  phys.particles.push({ x, y, vx, vy, life, maxLife: life, color, size: size ?? 3 });
}

/** Ground height at x: flat, except the canyon gap which drops to its floor. */
export function groundYAt(x) {
  if (x > CANYON.x0 && x < CANYON.x1) return CANYON.floorY;
  return FIELD.groundY;
}

function collidePoint(p) {
  // Pinned points never move: clamping one below the ground line used to
  // rewrite y without syncing py, which fabricated a 6 px/step "speed"
  // (L4 finding 1b) and broke the tower-still check.
  if (p.pinned) return;
  const gy = groundYAt(p.x);
  if (p.y > gy - p.radius) {
    p.y = gy - p.radius;
    // Friction on the ground: damp the horizontal motion.
    const vx = p.x - p.px;
    p.px = p.x - vx * 0.7;
  }
  if (p.x < 20 + p.radius) { p.x = 20 + p.radius; }
  if (p.x > FIELD.width - 20 - p.radius) { p.x = FIELD.width - 20 - p.radius; }
  if (p.y < p.radius) { p.y = p.radius; }
}

function collideCircle(c) {
  if (c.invMass === 0) return;
  const gy = groundYAt(c.x);
  if (c.y > gy - c.radius) {
    const vx = c.x - c.px;
    c.y = gy - c.radius;
    // Rolling: horizontal speed becomes spin.
    c.angleVel = (vx * 0.9) / c.radius;
    c.px = c.x - vx * 0.82;
  }
  if (c.x < 20 + c.radius) { c.x = 20 + c.radius; c.px = c.x; }
  if (c.x > FIELD.width - 20 - c.radius) { c.x = FIELD.width - 20 - c.radius; c.px = c.x; }
  if (c.y < c.radius) { c.y = c.radius; }
}

/**
 * Solid points (bridge deck) act as small round colliders for other points
 * and circles, so a cart can roll across a deck instead of falling through
 * it. Points with a collider radius (the wrecking ball) and circles (balls,
 * weights) push points out the same way, so a swinging ball really smashes
 * a tower instead of passing through it. Same-group pairs are skipped, and
 * pinned bodies are never moved.
 */
function collideSolids(phys) {
  const pushOut = (o, s, radius) => {
    if (o.invMass === 0 || o.group === s.group || o === s) return;
    const dx = o.x - s.x;
    const dy = o.y - s.y;
    const dist = Math.hypot(dx, dy) || 0.0001;
    const min = radius + o.radius;
    if (dist < min) {
      const push = (min - dist) / dist;
      o.x += dx * push;
      o.y += dy * push;
    }
  };
  for (const s of phys.points.filter((p) => p.solid)) {
    for (const p of phys.points) pushOut(p, s, 6);
    for (const c of phys.circles) pushOut(c, s, 6);
  }
  for (const s of phys.points.filter((p) => p.collider > 0)) {
    for (const p of phys.points) pushOut(p, s, s.collider);
    for (const c of phys.circles) pushOut(c, s, s.collider);
  }
  for (const s of phys.circles) {
    for (const p of phys.points) pushOut(p, s, s.radius);
  }
}

function solveConstraint(c) {
  if (c.broken) return;
  const dx = c.b.x - c.a.x;
  const dy = c.b.y - c.a.y;
  const dist = Math.hypot(dx, dy) || 0.0001;
  const strain = (dist - c.rest) / c.rest;
  c.stress = Math.abs(strain);
  if (c.stress > c.maxStress) c.maxStress = c.stress;
  // Ropes only pull when stretched; they never push.
  if (c.kind === KIND_ROPE && dist <= c.rest) return;
  const diff = (dist - c.rest) / dist;
  const w = c.a.invMass + c.b.invMass;
  if (w === 0) return;
  const k = c.stiffness;
  const offX = dx * diff * k;
  const offY = dy * diff * k;
  c.a.x += offX * (c.a.invMass / w);
  c.a.y += offY * (c.a.invMass / w);
  c.b.x -= offX * (c.b.invMass / w);
  c.b.y -= offY * (c.b.invMass / w);
}

function breakOverstressed(phys, onBreak) {
  for (const c of phys.constraints) {
    if (c.broken || c.breakStrain <= 0) continue;
    if (c.stress > c.breakStrain) {
      c.broken = true;
      phys.broken += 1;
      const mx = (c.a.x + c.b.x) / 2;
      const my = (c.a.y + c.b.y) / 2;
      // Debris uses the world's SEEDED random (phys.random, attached by
      // world.js) so the same seed retakes byte-identical screenshots; the
      // old Math.random() here made the collapse frame differ every run
      // (PUTARAN PERBAIKAN 2: 2.216 px differed between two collapse renders).
      const rnd = phys.random || Math.random;
      for (let i = 0; i < 10; i += 1) {
        addParticle(phys, mx, my, (rnd() - 0.5) * 260, -rnd() * 220,
          0.5 + rnd() * 0.4, c.kind === KIND_BEAM_STEEL ? '#8FA8BF' : '#E08A3C', 3);
      }
      if (onBreak) onBreak(c, mx, my);
    }
  }
}

export function stepPhysics(phys, onBreak) {
  const dt = STEP;
  const g = GRAVITY * phys.gravityScale;
  for (const p of phys.points) {
    if (p.invMass === 0) continue;
    const vx = (p.x - p.px) * 0.999;
    const vy = (p.y - p.py) * 0.999;
    p.px = p.x;
    p.py = p.y;
    p.x += vx + phys.wind * dt * dt * 60;
    p.y += vy + g * dt * dt;
  }
  for (const c of phys.circles) {
    if (c.invMass === 0) continue;
    const vx = (c.x - c.px) * 0.999;
    const vy = (c.y - c.py) * 0.999;
    c.px = c.x;
    c.py = c.y;
    c.x += vx + phys.wind * dt * dt * 60;
    c.y += vy + g * dt * dt;
    c.angle += c.angleVel * dt * 60;
    c.angleVel *= 0.99;
  }
  for (let iter = 0; iter < 3; iter += 1) {
    for (const c of phys.constraints) solveConstraint(c);
    for (const p of phys.points) collidePoint(p);
    for (const c of phys.circles) collideCircle(c);
  }
  collideSolids(phys);
  breakOverstressed(phys, onBreak);
  // Particles.
  for (const pt of phys.particles) {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += g * 0.6 * dt;
    pt.life -= dt;
  }
  phys.particles = phys.particles.filter((pt) => pt.life > 0);
  phys.time += dt;
}

/** Remove every point / constraint / circle of a group (erase tool). */
export function removeGroup(phys, group) {
  phys.points = phys.points.filter((p) => p.group !== group);
  phys.constraints = phys.constraints.filter((c) => c.group !== group);
  phys.circles = phys.circles.filter((c) => c.group !== group);
}

export function maxSpeedOf(phys) {
  return maxSpeedOfPoints([...phys.points, ...phys.circles]);
}

/** Fastest point in a given list (pinned bodies excluded: they cannot move). */
export function maxSpeedOfPoints(list) {
  let m = 0;
  for (const p of list) {
    if (p.pinned || p.invMass === 0) continue;
    const s = Math.hypot(p.x - p.px, p.y - p.py);
    if (s > m) m = s;
  }
  return m;
}
