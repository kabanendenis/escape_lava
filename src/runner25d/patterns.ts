import {
  CoinBlueprint,
  LaneIndex,
  ObstacleBlueprint,
  PatternSection,
  PowerUpBlueprint,
  RAMP_LENGTH,
  RunnerPowerUpKind,
  TRAIN_DEFAULT_LENGTH,
  TRAIN_HEIGHT,
} from './types';

const LANES: LaneIndex[] = [-1, 0, 1];
const POWERUP_KINDS: RunnerPowerUpKind[] = [
  'magnet',
  'shield',
  'jetpack',
  'boots',
  'freeze',
  'skateboard',
];

function coinLine(
  lane: LaneIndex,
  startZ: number,
  count: number,
  spacing = 2.6,
  y = 1.05
): CoinBlueprint[] {
  const result: CoinBlueprint[] = [];
  for (let i = 0; i < count; i++) {
    result.push({ lane, zOffset: startZ + i * spacing, y });
  }
  return result;
}

function coinArc(lane: LaneIndex, centerZ: number, baseY = 1.05, peakAdd = 1.75): CoinBlueprint[] {
  return [
    { lane, zOffset: centerZ - 3.6, y: baseY + peakAdd * 0.28 },
    { lane, zOffset: centerZ - 1.8, y: baseY + peakAdd * 0.78 },
    { lane, zOffset: centerZ, y: baseY + peakAdd },
    { lane, zOffset: centerZ + 1.8, y: baseY + peakAdd * 0.78 },
    { lane, zOffset: centerZ + 3.6, y: baseY + peakAdd * 0.28 },
  ];
}

function mirrorLane(lane: LaneIndex, mirror: boolean): LaneIndex {
  if (!mirror) return lane;
  return (lane === 0 ? 0 : (-lane as LaneIndex));
}

function randomPowerUp(): RunnerPowerUpKind {
  const weights: Array<[RunnerPowerUpKind, number]> = [
    ['skateboard', 0.22],
    ['magnet', 0.2],
    ['shield', 0.18],
    ['jetpack', 0.16],
    ['boots', 0.13],
    ['freeze', 0.11],
  ];
  let roll = Math.random();
  for (const [kind, weight] of weights) {
    roll -= weight;
    if (roll <= 0) return kind;
  }
  return POWERUP_KINDS[0];
}

const RAW_PATTERNS: PatternSection[] = [
  // 1. Warmup barrier hops + coins
  {
    name: 'warmup_barriers',
    length: 34,
    minDistance: 0,
    obstacles: [
      { lane: 0, zOffset: 8, kind: 'barrier' },
      { lane: -1, zOffset: 22, kind: 'barrier' },
      { lane: 1, zOffset: 22, kind: 'barrier' },
    ],
    coins: [...coinArc(0, 8), ...coinLine(0, 17, 5, 2.4)],
  },

  // 2. Slide under arches
  {
    name: 'arch_slide',
    length: 34,
    minDistance: 0,
    obstacles: [
      { lane: 0, zOffset: 10, kind: 'arch' },
      { lane: -1, zOffset: 10, kind: 'barrier' },
      { lane: 1, zOffset: 24, kind: 'arch' },
      { lane: 0, zOffset: 24, kind: 'arch' },
    ],
    coins: [...coinLine(0, 6, 4, 2.4, 0.7), ...coinLine(1, 19, 5, 2.4, 0.7)],
  },

  // 3. Classic Subway Surfers: Ramp onto Train Roof!
  {
    name: 'train_roof_run',
    length: 44,
    minDistance: 0,
    obstacles: [
      { lane: 0, zOffset: 6, kind: 'ramp', length: RAMP_LENGTH },
      { lane: 0, zOffset: 6 + RAMP_LENGTH, kind: 'train', length: 18 },
      { lane: -1, zOffset: 14, kind: 'barrier' },
      { lane: 1, zOffset: 22, kind: 'train', length: 12 },
    ],
    coins: [
      { lane: 0, zOffset: 8, y: 1.55 },
      { lane: 0, zOffset: 11, y: 2.35 },
      ...coinLine(0, 15, 6, 2.5, TRAIN_HEIGHT + 1.0),
      ...coinLine(-1, 20, 4, 2.5),
    ],
    powerUps: [{ lane: 0, zOffset: 28, y: TRAIN_HEIGHT + 1.2, kind: 'magnet' }],
  },

  // 4. Double roof jump: jump from train 1 to train 2!
  {
    name: 'double_roof_hop',
    length: 52,
    minDistance: 70,
    obstacles: [
      { lane: -1, zOffset: 5, kind: 'ramp', length: RAMP_LENGTH },
      { lane: -1, zOffset: 5 + RAMP_LENGTH, kind: 'train', length: TRAIN_DEFAULT_LENGTH },
      { lane: 0, zOffset: 22, kind: 'train', length: 16 },
      { lane: 1, zOffset: 16, kind: 'barrier' },
      { lane: 1, zOffset: 34, kind: 'arch' },
    ],
    coins: [
      ...coinLine(-1, 14, 4, 2.6, TRAIN_HEIGHT + 1.0),
      ...coinLine(0, 24, 5, 2.6, TRAIN_HEIGHT + 1.0),
      ...coinLine(1, 20, 4, 2.5),
    ],
    powerUps: [{ lane: 0, zOffset: 37, y: TRAIN_HEIGHT + 1.2, kind: 'jetpack' }],
  },

  // 5. Zombie & Crate Slash Alley
  {
    name: 'zombie_alley',
    length: 36,
    minDistance: 30,
    obstacles: [
      { lane: 0, zOffset: 9, kind: 'crate' },
      { lane: -1, zOffset: 14, kind: 'zombie' },
      { lane: 1, zOffset: 21, kind: 'zombie' },
      { lane: 0, zOffset: 26, kind: 'crate' },
    ],
    coins: [...coinLine(0, 5, 3, 2.3), ...coinLine(-1, 18, 4, 2.5), ...coinLine(1, 11, 3, 2.5)],
  },

  // 6. Oncoming Moving Train!
  {
    name: 'oncoming_express',
    length: 44,
    minDistance: 90,
    obstacles: [
      { lane: 0, zOffset: 18, kind: 'moving_train', length: 14 },
      { lane: -1, zOffset: 12, kind: 'barrier' },
      { lane: 1, zOffset: 28, kind: 'arch' },
    ],
    coins: [...coinArc(-1, 12), ...coinLine(1, 8, 5, 2.5), ...coinLine(1, 24, 4, 2.4, 0.7)],
    powerUps: [{ lane: -1, zOffset: 28, y: 1.2, kind: 'shield' }],
  },

  // 7. Canyon Slalom (Two trains flanking a central challenge)
  {
    name: 'canyon_slalom',
    length: 44,
    minDistance: 120,
    obstacles: [
      { lane: -1, zOffset: 10, kind: 'train', length: 14 },
      { lane: 1, zOffset: 10, kind: 'train', length: 14 },
      { lane: 0, zOffset: 14, kind: 'barrier' },
      { lane: 0, zOffset: 27, kind: 'arch' },
      { lane: -1, zOffset: 32, kind: 'zombie' },
    ],
    coins: [...coinArc(0, 14), ...coinLine(0, 23, 4, 2.4, 0.7)],
  },

  // 8. Triple Ramp Choice (Pick your lane!)
  {
    name: 'triple_choice',
    length: 48,
    minDistance: 150,
    obstacles: [
      { lane: -1, zOffset: 6, kind: 'train', length: 15 },
      { lane: 0, zOffset: 6, kind: 'arch' },
      { lane: 1, zOffset: 6, kind: 'ramp', length: RAMP_LENGTH },
      { lane: 1, zOffset: 6 + RAMP_LENGTH, kind: 'train', length: 16 },
      { lane: 0, zOffset: 26, kind: 'zombie' },
      { lane: -1, zOffset: 30, kind: 'crate' },
    ],
    coins: [
      ...coinLine(0, 5, 4, 2.4, 0.7),
      ...coinLine(1, 15, 5, 2.5, TRAIN_HEIGHT + 1.0),
    ],
    powerUps: [{ lane: 1, zOffset: 28, y: TRAIN_HEIGHT + 1.2, kind: 'boots' }],
  },

  // 9. Express Twin Rush
  {
    name: 'twin_express',
    length: 46,
    minDistance: 220,
    obstacles: [
      { lane: -1, zOffset: 16, kind: 'moving_train', length: 13 },
      { lane: 1, zOffset: 28, kind: 'moving_train', length: 13 },
      { lane: 0, zOffset: 12, kind: 'crate' },
      { lane: 0, zOffset: 26, kind: 'barrier' },
    ],
    coins: [...coinLine(0, 7, 3, 2.4), ...coinArc(0, 26)],
    powerUps: [{ lane: 0, zOffset: 36, y: 1.2, kind: 'freeze' }],
  },

  // 10. High-Low Rhythm
  {
    name: 'high_low_rhythm',
    length: 40,
    minDistance: 60,
    obstacles: [
      { lane: -1, zOffset: 8, kind: 'barrier' },
      { lane: 0, zOffset: 8, kind: 'barrier' },
      { lane: 1, zOffset: 8, kind: 'barrier' },
      { lane: -1, zOffset: 22, kind: 'arch' },
      { lane: 0, zOffset: 22, kind: 'arch' },
      { lane: 1, zOffset: 22, kind: 'arch' },
      { lane: 0, zOffset: 33, kind: 'zombie' },
    ],
    coins: [...coinArc(0, 8), ...coinLine(0, 18, 4, 2.4, 0.7)],
  },
];

export function pickNextPattern(
  distance: number,
  lastPatternName: string
): {
  name: string;
  length: number;
  obstacles: ObstacleBlueprint[];
  coins: CoinBlueprint[];
  powerUps: PowerUpBlueprint[];
} {
  const eligible = RAW_PATTERNS.filter(
    (pattern) => distance >= pattern.minDistance && pattern.name !== lastPatternName
  );
  const pool = eligible.length > 0 ? eligible : RAW_PATTERNS;
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  const mirror = Math.random() < 0.5;
  const shift = Math.random() < 0.35 ? LANES[Math.floor(Math.random() * LANES.length)] : 0;

  const mapLane = (lane: LaneIndex): LaneIndex => {
    const m = mirrorLane(lane, mirror);
    if (shift === 0) return m;
    // Rotate lanes safely (-1 -> 0 -> 1 -> -1)
    const idx = (LANES.indexOf(m) + (shift === 1 ? 1 : 2)) % 3;
    return LANES[idx];
  };

  // Randomly swap or spawn a powerup so every ~3 sections has exciting loot
  const powerUps: PowerUpBlueprint[] = [];
  if (chosen.powerUps && chosen.powerUps.length > 0 && Math.random() < 0.65) {
    for (const p of chosen.powerUps) {
      powerUps.push({
        ...p,
        lane: mapLane(p.lane),
        kind: Math.random() < 0.5 ? p.kind : randomPowerUp(),
      });
    }
  } else if (Math.random() < 0.22) {
    const freeLane = LANES[Math.floor(Math.random() * LANES.length)];
    const blocked = chosen.obstacles.some(
      (o) => mapLane(o.lane) === freeLane && o.zOffset >= 4 && o.zOffset <= 14
    );
    if (!blocked) {
      powerUps.push({
        lane: freeLane,
        zOffset: 10,
        y: 1.2,
        kind: randomPowerUp(),
      });
    }
  }

  return {
    name: chosen.name,
    length: chosen.length,
    obstacles: chosen.obstacles.map((o) => ({ ...o, lane: mapLane(o.lane) })),
    coins: chosen.coins.map((c) => ({ ...c, lane: mapLane(c.lane) })),
    powerUps,
  };
}
