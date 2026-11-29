// AMBROL — Bengkel Ambruk. Every tuning number and colour in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to
// the window, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720, groundY: 600 };

// Canyon gap in the ground (for the bridge challenge): no ground between
// these x coordinates; its floor is lower, at canyonFloorY.
export const CANYON = { x0: 780, x1: 1000, floorY: 648 };

/** The simulation's fixed step, in seconds: 60 updates a second. */
export const STEP = 1 / 60;

/** Pixels per metre, for the launch-distance readout (30 m = 600 px). */
export const PX_PER_M = 20;

/** Parts budget for the decision scene: 24 parts. */
export const BUDGET = 24;

/** Challenge timer, seconds. */
export const CHALLENGE_SECONDS = 90;

export const GRAVITY = 1500; // px/s^2 at gravity slider 1.0

export const PALETTE = {
  skyTop: '#6FB7E8',
  skyBottom: '#F2E3C0',
  sun: '#FFD76A',
  cloud: '#FFFFFF',
  hillFar: '#7FA8C9',
  hillNear: '#5E8F6A',
  grass: '#58A34A',
  dirt: '#8A6B45',
  dirtDark: '#6E5433',
  canyonRock: '#7A5C38',
  wood: '#E08A3C',
  woodDark: '#B96A24',
  steel: '#5B7A99',
  steelDark: '#3E5A75',
  rope: '#8A6B45',
  spring: '#D64545',
  wheel: '#2B2B2B',
  wheelHub: '#C9CFD6',
  ball: '#3A3A3A',
  weight: '#4A4A55',
  box: '#C98F4A',
  anchor: '#5B7A99',
  fan: '#4FC3F7',
  catapult: '#7A4A21',
  panel: '#20262E',
  panelEdge: '#3A4552',
  text: '#F2F5F7',
  muted: '#AAB4C0',
  accent: '#D64545',
  gold: '#F2C94C',
  green: '#58C472',
  red: '#E5534B',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Part definitions: cost in parts, colour, break strain (0 = unbreakable). */
export const PARTS = {
  beamWood: { cost: 1, label: 'Beam Kayu', key: '1' },
  beamSteel: { cost: 1, label: 'Beam Baja', key: '2' },
  wheel: { cost: 1, label: 'Roda', key: '3' },
  ball: { cost: 1, label: 'Bola', key: '4' },
  box: { cost: 1, label: 'Kotak', key: '5' },
  rope: { cost: 1, label: 'Tali', key: '6' },
  spring: { cost: 1, label: 'Pegas', key: '7' },
  anchor: { cost: 1, label: 'Jangkar', key: '8' },
  wrecker: { cost: 2, label: 'Penghancur', key: '9' },
  catapult: { cost: 2, label: 'Katapel', key: '0' },
  weight: { cost: 1, label: 'Pemberat', key: 'Q' },
  fan: { cost: 1, label: 'Kipas Angin', key: 'W' },
};

export const PART_ORDER = [
  'beamWood', 'beamSteel', 'wheel', 'ball', 'box', 'rope',
  'spring', 'anchor', 'wrecker', 'catapult', 'weight', 'fan',
];

/** Challenge definitions: name, target text, part cost of the reference build. */
export const CHALLENGES = [
  {
    id: 'tower',
    name: 'MENARA 10',
    goal: 'Menara 10 balok bertahan 5 detik',
    cost: 18,
    detail: '10 balok + 4 jangkar + 4 tali',
  },
  {
    id: 'bridge',
    name: 'JEMBATAN NGARAI',
    goal: 'Kereta sampai seberang ngarai',
    cost: 22,
    detail: '8 balok + 6 tali + 2 jangkar + kereta 6',
  },
  {
    id: 'launch',
    name: 'LONTARAN KATAPEL',
    goal: 'Luncurkan kereta ≥ 30 m — sebelum menyeberang',
    cost: 0,
    detail: 'Diuji dari kereta yang sama — tanpa anggaran tambahan',
  },
];
