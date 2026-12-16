import type { BotPersonality, BotRank } from '../types/game.types';

/**
 * Smart Bot AI — Wave 1 core brain (zero Phaser/scene dependencies).
 *
 * Pure Utility-AI for the 2D arena: each call scores candidate intents
 * (escape lava, grab pickup, kite, backstab, edge-push, stomp, engage, climb
 * safe) from plain snapshot objects, weighted by the bot's rank meta and its
 * personality, then turns the winner into a platformer input
 * (`left/right/up/down/jump/attack`) via a ladder/platform navigator.
 *
 * Snapshot coordinate conventions (Wave 2 feeders — please match):
 * - Fighter `x/y` = entity centre (Phaser sprite position), `facing` 1|-1.
 * - Platform `x` = centre X, `y` = top surface Y, `width` = full width.
 * - Ladder `x` = centre X, `topY` < `bottomY` (top end is the smaller Y).
 * - Pickup `kind`: 'shield' | 'heal' | 'heart' | 'power' | 'magnet' | 'coin'
 *   (arena runtime kinds `heart`/`magnet` are aliased to heal/power here).
 * - `nowMs` should be a monotonic match clock (scene time / elapsed ms).
 *
 * The caller owns one `BotMemory` per bot (see `createBotMemory`). Decisions
 * are re-evaluated at most once per `BOT_RANK_META[rank].reactionMs`; between
 * ticks the cached action is replayed verbatim (callout stripped), except
 * when lava becomes immediately lethal — escape always bypasses the cache.
 */

export interface BotRankMeta {
  level: 1 | 2 | 3 | 4 | 5;
  nameRu: string;
  nameEn: string;
  shortRu: string;
  badge: string;
  colorHex: string;
  colorNum: number;
  /** Minimum ms between tactical re-decisions (lower = sharper bot). */
  reactionMs: number;
  /** 0..1 — how eagerly it closes in and swings. */
  aggression: number;
  /** 0..1 — dodge-leap/backstab reliability (cooldown still applies). */
  dodgeChance: number;
  /** 0..1 — pickup interception radius/enthusiasm (0 = never seeks). */
  pickupAwareness: number;
  /** 0..1 — edge-guard / lava-push positioning weight. */
  edgeGuardWeight: number;
  /** 0..1 — finish-low-HP + flank-opposite-ally target selection weight. */
  teamFocusWeight: number;
  /** 0..1 — hit-and-run kiting while the weapon recharges. */
  kiteWeight: number;
  /** Px above the lava where the bot starts treating it as urgent. */
  lavaCautionPx: number;
}

export const BOT_RANK_LEVEL: Record<BotRank, 1 | 2 | 3 | 4 | 5> = {
  NOOBS: 1,
  FIGHTERS: 2,
  PROS: 3,
  CHAMPIONS: 4,
  LEGENDS: 5,
};

export const BOT_RANK_META: Record<BotRank, BotRankMeta> = {
  NOOBS: {
    level: 1,
    nameRu: 'Нубы',
    nameEn: 'Noobs',
    shortRu: 'Нуб',
    badge: '🐣',
    colorHex: '#9ca3af',
    colorNum: 0x9ca3af,
    reactionMs: 300,
    aggression: 0.3,
    dodgeChance: 0,
    pickupAwareness: 0,
    edgeGuardWeight: 0,
    teamFocusWeight: 0,
    kiteWeight: 0,
    lavaCautionPx: 150,
  },
  FIGHTERS: {
    level: 2,
    nameRu: 'Бойцы',
    nameEn: 'Fighters',
    shortRu: 'Боец',
    badge: '🥊',
    colorHex: '#38bdf8',
    colorNum: 0x38bdf8,
    reactionMs: 220,
    aggression: 0.62,
    dodgeChance: 0.22,
    pickupAwareness: 0.4,
    edgeGuardWeight: 0.2,
    teamFocusWeight: 0.2,
    kiteWeight: 0.2,
    lavaCautionPx: 170,
  },
  PROS: {
    level: 3,
    nameRu: 'Про',
    nameEn: 'Pros',
    shortRu: 'Про',
    badge: '⚔',
    colorHex: '#4ade80',
    colorNum: 0x4ade80,
    reactionMs: 150,
    aggression: 0.78,
    dodgeChance: 0.5,
    pickupAwareness: 0.8,
    edgeGuardWeight: 0.45,
    teamFocusWeight: 0.5,
    kiteWeight: 0.5,
    lavaCautionPx: 185,
  },
  CHAMPIONS: {
    level: 4,
    nameRu: 'Чемпионы',
    nameEn: 'Champions',
    shortRu: 'Чемп',
    badge: '👑',
    colorHex: '#facc15',
    colorNum: 0xfacc15,
    reactionMs: 95,
    aggression: 0.9,
    dodgeChance: 0.85,
    pickupAwareness: 0.92,
    edgeGuardWeight: 0.9,
    teamFocusWeight: 0.75,
    kiteWeight: 0.9,
    lavaCautionPx: 200,
  },
  LEGENDS: {
    level: 5,
    nameRu: 'Легенды',
    nameEn: 'Legends',
    shortRu: 'Легенда',
    badge: '🔥',
    colorHex: '#ff6b1a',
    colorNum: 0xff6b1a,
    reactionMs: 55,
    aggression: 1,
    dodgeChance: 0.98,
    pickupAwareness: 1,
    edgeGuardWeight: 1,
    teamFocusWeight: 1,
    kiteWeight: 1,
    lavaCautionPx: 225,
  },
};

export interface BotPersonalityMeta {
  badge: string;
  nameRu: string;
  nameEn: string;
  tipRu: string;
}

/** LEGENDS flavour (also used as a style dial at every rank): how it fights. */
export const BOT_PERSONALITY_META: Record<BotPersonality, BotPersonalityMeta> = {
  ASSASSIN: {
    badge: '🗡',
    nameRu: 'Ассасин',
    nameEn: 'Assassin',
    tipRu: 'Backstab leap & стомпы сверху',
  },
  BRUISER: {
    badge: '🛡',
    nameRu: 'Громила',
    nameEn: 'Bruiser',
    tipRu: 'Вытесняет к краям и в лаву',
  },
  TRICKSTER: {
    badge: '⚡',
    nameRu: 'Трикстер',
    nameEn: 'Trickster',
    tipRu: 'Пикапы, кайтинг и подставы',
  },
};

export interface SlopeRankProfile {
  speedMult: number;
  /** 0..1 — jump timing / landing precision. */
  jumpPrecision: number;
  /** 0..1 — chance to burst ahead for a draft when close behind. */
  burstChance: number;
  /** Draft/slipstream bonus amount at this rank. */
  draftBonus: number;
  /** Rubber-band pressure scaling (NOOBS stay gentle). */
  rubberBandScale: number;
  labelRu: string;
}

/** Shared 5-tier definitions for SlopeScene (Wave 2C) — same AI, slope tuning. */
export const SLOPE_RANK_PROFILES: Record<BotRank, SlopeRankProfile> = {
  NOOBS: {
    speedMult: 0.92,
    jumpPrecision: 0.55,
    burstChance: 0.03,
    draftBonus: 0,
    rubberBandScale: 0.5,
    labelRu: 'Нубы',
  },
  FIGHTERS: {
    speedMult: 1.0,
    jumpPrecision: 0.74,
    burstChance: 0.08,
    draftBonus: 0.25,
    rubberBandScale: 0.8,
    labelRu: 'Бойцы',
  },
  PROS: {
    speedMult: 1.06,
    jumpPrecision: 0.88,
    burstChance: 0.14,
    draftBonus: 0.5,
    rubberBandScale: 1,
    labelRu: 'Про',
  },
  CHAMPIONS: {
    speedMult: 1.15,
    jumpPrecision: 0.95,
    burstChance: 0.22,
    draftBonus: 0.9,
    rubberBandScale: 1.15,
    labelRu: 'Чемпионы',
  },
  LEGENDS: {
    speedMult: 1.25,
    jumpPrecision: 1,
    burstChance: 0.32,
    draftBonus: 1.3,
    rubberBandScale: 1.35,
    labelRu: 'Легенды',
  },
};

// ---------------------------------------------------------------- snapshots

export interface ArenaFighterSnapshot {
  id: string;
  team: 'ALLY' | 'ENEMY';
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  armor: number;
  alive: boolean;
  isHuman: boolean;
  onGround: boolean;
  onLadder: boolean;
  /** False while the fighter is invulnerable (i-frames). */
  canTakeDamage: boolean;
  attackCooldownRemainingMs: number;
  weaponRange: number;
  knockback: number;
  isAttacking: boolean;
}

export interface ArenaPlatformSnapshot {
  /** Centre X. */
  x: number;
  /** Top surface Y. */
  y: number;
  width: number;
  tier: number;
  intact: boolean;
  crumbling: boolean;
}

export interface ArenaLadderSnapshot {
  x: number;
  topY: number;
  bottomY: number;
}

export interface ArenaPickupSnapshot {
  x: number;
  y: number;
  kind: 'shield' | 'heal' | 'power' | 'coin' | string;
}

export interface ArenaWorldSnapshot {
  nowMs: number;
  width: number;
  height: number;
  lavaY: number;
  suddenDeath: boolean;
  fighters: ArenaFighterSnapshot[];
  platforms: ArenaPlatformSnapshot[];
  ladders: ArenaLadderSnapshot[];
  pickups: ArenaPickupSnapshot[];
}

// ------------------------------------------------------------------- memory

export type BotIntent =
  | 'ESCAPE_LAVA'
  | 'GRAB_PICKUP'
  | 'EDGE_PUSH'
  | 'BACKSTAB'
  | 'KITE'
  | 'STOMP'
  | 'ENGAGE'
  | 'CLIMB_SAFE';

export interface BotDecision {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  jump: boolean;
  attack: boolean;
  intent: BotIntent;
  /** Telegraph emoji, throttled to >= 2.2s apart per bot (never spams). */
  callout?: string;
}

export interface BotMemory {
  personality: BotPersonality;
  /** Match-clock ms at which this bot may re-decide tactics. */
  nextDecisionAt: number;
  /** Last computed decision, replayed until `nextDecisionAt`. */
  cachedAction: BotDecision | null;
  targetId: string | null;
  wanderOffset: number;
  kiteUntilMs: number;
  dodgeCooldownUntilMs: number;
  lastCallout?: string;
  lastCalloutAt: number;
}

const PERSONALITIES: BotPersonality[] = ['ASSASSIN', 'BRUISER', 'TRICKSTER'];
const CALLOUT_COOLDOWN_MS = 2200;

export function createBotMemory(personality?: BotPersonality): BotMemory {
  const resolved =
    personality && PERSONALITIES.includes(personality)
      ? personality
      : PERSONALITIES[Math.floor(Math.random() * PERSONALITIES.length)];
  return {
    personality: resolved,
    nextDecisionAt: 0,
    cachedAction: null,
    targetId: null,
    wanderOffset: 0,
    kiteUntilMs: 0,
    dodgeCooldownUntilMs: 0,
    lastCallout: undefined,
    lastCalloutAt: Number.NEGATIVE_INFINITY,
  };
}

// ------------------------------------------------------------------ helpers

interface Move {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  jump: boolean;
}

const noMove = (): Move => ({ left: false, right: false, up: false, down: false, jump: false });

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const dist = (ax: number, ay: number, bx: number, by: number): number =>
  Math.hypot(bx - ax, by - ay);

const sign = (value: number): number => (value > 0 ? 1 : value < 0 ? -1 : 0);

function hashString(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(hash);
}

/** Platform the fighter is standing on (tolerant to centre/top Y feeding). */
function platformUnder(
  self: ArenaFighterSnapshot,
  world: ArenaWorldSnapshot,
): ArenaPlatformSnapshot | null {
  let best: ArenaPlatformSnapshot | null = null;
  let bestGap = Number.POSITIVE_INFINITY;
  for (const platform of world.platforms) {
    if (!platform.intact) continue;
    const left = platform.x - platform.width / 2;
    const right = platform.x + platform.width / 2;
    if (self.x < left - 6 || self.x > right + 6) continue;
    const gap = Math.min(
      Math.abs(self.y + 20 - platform.y),
      Math.abs(self.y - platform.y),
    );
    if (gap < bestGap) {
      bestGap = gap;
      best = platform;
    }
  }
  return bestGap <= 36 ? best : null;
}

/** A standable point on a platform: nearest X to the fighter, inset from edges. */
function platformPoint(
  platform: ArenaPlatformSnapshot,
  nearX: number,
): { x: number; y: number } {
  const inset = Math.min(26, platform.width / 4);
  return {
    x: clamp(nearX, platform.x - platform.width / 2 + inset, platform.x + platform.width / 2 - inset),
    // Fighter centre stands ~14-20px above the surface; nav tolerance absorbs the rest.
    y: platform.y - 14,
  };
}

function bestLadderUp(
  self: ArenaFighterSnapshot,
  world: ArenaWorldSnapshot,
  goalY: number,
): ArenaLadderSnapshot | null {
  let best: ArenaLadderSnapshot | null = null;
  let bestCost = Number.POSITIVE_INFINITY;
  for (const ladder of world.ladders) {
    // Ladder must reach up from around the fighter and be grabbable: its
    // bottom end cannot float far above the fighter's feet.
    if (ladder.topY > self.y + 30) continue;
    if (ladder.bottomY < self.y - 46) continue;
    const cost =
      Math.abs(ladder.x - self.x) * 1.4 +
      Math.max(0, ladder.topY - goalY) * 2.2 +
      Math.max(0, self.y - ladder.bottomY) * 1.2;
    if (cost < bestCost) {
      bestCost = cost;
      best = ladder;
    }
  }
  return best;
}

function bestLadderDown(
  self: ArenaFighterSnapshot,
  world: ArenaWorldSnapshot,
  goalY: number,
): ArenaLadderSnapshot | null {
  let best: ArenaLadderSnapshot | null = null;
  let bestCost = Number.POSITIVE_INFINITY;
  for (const ladder of world.ladders) {
    if (ladder.topY > self.y + 44) continue;
    if (ladder.bottomY < self.y + 8) continue;
    if (ladder.bottomY < goalY - 40) continue;
    // Never climb down a ladder whose foot is already at the lava surface.
    if (ladder.bottomY > world.lavaY - 60) continue;
    const cost =
      Math.abs(ladder.x - self.x) * 1.5 + Math.max(0, goalY - ladder.bottomY) * 2;
    if (cost < bestCost) {
      bestCost = cost;
      best = ladder;
    }
  }
  return best;
}

/** A goal whose centre is this close to the lava is not worth dropping for. */
const LAVA_DROP_MARGIN_PX = 80;

/** True when an intact platform above the lava spans `x` (with padding). */
function hasLandingAt(
  world: ArenaWorldSnapshot,
  x: number,
  padPx = 16,
): boolean {
  return world.platforms.some(
    (platform) =>
      platform.intact &&
      platform.y < world.lavaY - 24 &&
      x >= platform.x - platform.width / 2 - padPx &&
      x <= platform.x + platform.width / 2 + padPx,
  );
}

/**
 * Lava-drop guard: while grounded, never walk off the current platform's
 * edge unless another intact platform above the lava can actually catch the
 * fall — either just beyond that edge or under the goal itself. Walking off
 * an edge with no landing is how bots used to path straight into the lava.
 */
function guardAgainstLavaDrop(
  move: Move,
  self: ArenaFighterSnapshot,
  world: ArenaWorldSnapshot,
  goalX: number,
): Move {
  if (!self.onGround || self.onLadder) return move;
  const under = platformUnder(self, world);
  if (!under) return move;
  const left = under.x - under.width / 2;
  const right = under.x + under.width / 2;
  const directions: Array<{ pressed: boolean; edge: number; atEdge: boolean }> = [
    { pressed: move.left, edge: left, atEdge: self.x <= left + 16 },
    { pressed: move.right, edge: right, atEdge: self.x >= right - 16 },
  ];
  for (const { pressed, edge, atEdge } of directions) {
    if (!pressed || !atEdge) continue;
    const dir = edge === right ? 1 : -1;
    const beyondX = edge + dir * 30;
    const landingBeyond = world.platforms.some((platform) => {
      if (!platform.intact || platform === under) return false;
      if (platform.y >= world.lavaY - 24) return false;
      if (platform.y < self.y - 60 || platform.y > self.y + 220) return false;
      const pLeft = platform.x - platform.width / 2;
      const pRight = platform.x + platform.width / 2;
      const reachMin = Math.min(edge, edge + dir * 180) - 24;
      const reachMax = Math.max(edge, edge + dir * 180) + 24;
      return pRight >= reachMin && pLeft <= reachMax && beyondX >= pLeft - 40 && beyondX <= pRight + 40;
    });
    if (!landingBeyond && !hasLandingAt(world, goalX)) {
      if (dir < 0) move.left = false;
      else move.right = false;
    }
  }
  return move;
}

/** Predicted X of a foe: higher ranks lead their movement (timing only). */
function predictX(fighter: ArenaFighterSnapshot, level: number): number {
  const horizon =
    level <= 1 ? 0 : level === 2 ? 0.08 : level === 3 ? 0.18 : level === 4 ? 0.22 : 0.28;
  if (horizon === 0) return fighter.x;
  return fighter.x + clamp(fighter.vx * horizon, -90, 90);
}

/**
 * Platform & ladder navigator: emits movement inputs that walk/climb/drop
 * toward `(goalX, goalY)`. Climbs ladders when the goal is higher, descends
 * ladders or walks off the nearest safe ledge when it is lower, and hops
 * small same-tier gaps when the goal lies just past a platform edge.
 * `level` widens ladder alignment/step-off tolerances (L2+ climbs reliably;
 * NOOBS keep the clumsy tolerances that keep them beatable).
 */
function moveTowardGoal(
  self: ArenaFighterSnapshot,
  world: ArenaWorldSnapshot,
  goalX: number,
  goalY: number,
  stopWithinPx = 12,
  level = 1,
): Move {
  const move = noMove();
  const dx = goalX - self.x;
  const dy = goalY - self.y;
  const towardGoal = (): void => {
    if (Math.abs(dx) > stopWithinPx) {
      if (dx < 0) move.left = true;
      else move.right = true;
    }
  };

  const ladderAlignPx = level <= 1 ? 16 : level === 2 ? 24 : 28;
  const ladderStepPx = level >= 3 ? 24 : 30;

  if (self.onLadder) {
    if (dy < -ladderStepPx) move.up = true;
    else if (dy > ladderStepPx) move.down = true;
    else towardGoal(); // level with the goal: step off the ladder sideways
    return move;
  }

  if (dy < -34) {
    // Goal is higher: prefer a ladder that actually climbs toward it.
    const ladder = bestLadderUp(self, world, goalY);
    if (ladder) {
      const ladderDx = ladder.x - self.x;
      if (Math.abs(ladderDx) > ladderAlignPx) {
        if (ladderDx < 0) move.left = true;
        else move.right = true;
        if (!self.onGround && self.vy > 120) move.jump = true;
      } else {
        move.up = true;
        if (self.onGround && self.y > ladder.bottomY + 18) move.jump = true;
      }
    } else {
      towardGoal();
      // Jump for the higher goal only when still over the current platform
      // or when a landing above the lava actually spans the goal X.
      const underNow = self.onGround ? platformUnder(self, world) : null;
      const overPlatform =
        underNow !== null &&
        self.x >= underNow.x - underNow.width / 2 - 10 &&
        self.x <= underNow.x + underNow.width / 2 + 10;
      if (
        self.onGround &&
        Math.abs(dx) < 150 &&
        (overPlatform || hasLandingAt(world, goalX))
      ) {
        move.jump = true;
      }
    }
    return guardAgainstLavaDrop(move, self, world, goalX);
  }

  if (dy > 34) {
    // Goal is lower: descend a ladder if one reaches down, else walk off
    // the ledge of the platform underfoot (never jump — a drop is wanted).
    // But never drop toward a goal sitting at the lava surface, and never
    // walk off an edge with no landing platform above the lava below.
    if (goalY > world.lavaY - LAVA_DROP_MARGIN_PX) return move;
    const ladder = bestLadderDown(self, world, goalY);
    if (ladder && Math.abs(ladder.x - self.x) <= Math.abs(dx) + 90) {
      const ladderDx = ladder.x - self.x;
      if (Math.abs(ladderDx) > ladderAlignPx) {
        if (ladderDx < 0) move.left = true;
        else move.right = true;
      } else {
        move.down = true;
      }
      return guardAgainstLavaDrop(move, self, world, goalX);
    }
    const under = self.onGround ? platformUnder(self, world) : null;
    if (under) {
      const left = under.x - under.width / 2;
      const right = under.x + under.width / 2;
      const edgeX =
        dx < -10 ? left + 4 : dx > 10 ? right - 4 : self.x - left <= right - self.x ? left + 4 : right - 4;
      if (self.x > edgeX + 6) move.left = true;
      else if (self.x < edgeX - 6) move.right = true;
      return guardAgainstLavaDrop(move, self, world, goalX);
    }
    towardGoal();
    return move;
  }

  // Same level: walk at the goal, hopping a small gap just past an edge.
  towardGoal();
  if (self.onGround && (move.left || move.right)) {
    const under = platformUnder(self, world);
    if (under) {
      const left = under.x - under.width / 2;
      const right = under.x + under.width / 2;
      const edgeX = move.left ? left : right;
      const beyond = move.left ? goalX < left : goalX > right;
      if (
        beyond &&
        Math.abs(self.x - edgeX) < 20 &&
        Math.abs(goalX - edgeX) < 130 &&
        goalY < world.lavaY - 60 &&
        hasLandingAt(world, goalX)
      ) {
        move.jump = true;
      }
    }
  }
  return guardAgainstLavaDrop(move, self, world, goalX);
}

/** Nearest intact, non-crumbling platform point clear of the lava (escape goal). */
function safeEscapeGoal(
  self: ArenaFighterSnapshot,
  world: ArenaWorldSnapshot,
): { x: number; y: number } {
  let best: ArenaPlatformSnapshot | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const platform of world.platforms) {
    if (!platform.intact) continue;
    const left = platform.x - platform.width / 2;
    const right = platform.x + platform.width / 2;
    const horizontal = self.x < left ? left - self.x : self.x > right ? self.x - right : 0;
    const score =
      horizontal +
      (platform.crumbling ? 500 : 0) +
      (platform.y > world.lavaY - 60 ? 900 : 0) +
      Math.max(0, platform.y - (world.lavaY - 150)) * 2.2 +
      (platform.y >= self.y - 10 ? 260 : 0) -
      (self.y - platform.y) * 0.25;
    if (score < bestScore) {
      bestScore = score;
      best = platform;
    }
  }
  if (best) return platformPoint(best, self.x);
  return {
    x: clamp(self.x, 40, world.width - 40),
    y: Math.min(self.y - 160, world.lavaY - 220),
  };
}

/** Highest intact, non-crumbling platform (sudden-death perch). */
function highestSafeGoal(world: ArenaWorldSnapshot): { x: number; y: number } | null {
  let best: ArenaPlatformSnapshot | null = null;
  for (const platform of world.platforms) {
    if (!platform.intact || platform.crumbling) continue;
    if (!best || platform.y < best.y) best = platform;
  }
  return best ? platformPoint(best, world.width / 2) : null;
}

function isCriticalEscape(
  self: ArenaFighterSnapshot,
  world: ArenaWorldSnapshot,
  meta?: BotRankMeta,
): boolean {
  const lavaDist = world.lavaY - self.y;
  const criticalDist = meta ? Math.max(120, meta.lavaCautionPx * 0.8) : 120;
  if (lavaDist < criticalDist) return true;
  const under = platformUnder(self, world);
  if (under?.crumbling && !self.onLadder) return true;
  if (self.vy > 380 && lavaDist < 260) return true;
  return false;
}

function hpFraction(fighter: ArenaFighterSnapshot): number {
  return fighter.maxHp > 0 ? clamp(fighter.hp / fighter.maxHp, 0, 1) : 1;
}

/**
 * Smart target selection. Level 1-2: simply the nearest enemy (beatably
 * single-minded). Level 3+: weighted score — closer is better, low-HP /
 * unarmored targets get finish-off bonuses, LEGENDS add team focus fire
 * (flank the side opposite an ally already on that target), personalities
 * tweak the mix (ASSASSIN loves exposed backs, BRUISER loves edge targets).
 */
function selectTarget(
  self: ArenaFighterSnapshot,
  world: ArenaWorldSnapshot,
  meta: BotRankMeta,
  personality: BotPersonality,
  memory: BotMemory,
): ArenaFighterSnapshot | null {
  const foes = world.fighters.filter(
    (fighter) => fighter.alive && fighter.id !== self.id && fighter.team !== self.team,
  );
  if (!foes.length) return null;

  let best: ArenaFighterSnapshot | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const foe of foes) {
    const distance = dist(self.x, self.y, foe.x, foe.y);
    let score: number;
    if (meta.level <= 2) {
      score = distance;
    } else {
      score = distance;
      // Low-HP finishes matter more the higher the rank (L4+ hunts them).
      const lowHpScale = meta.level >= 4 ? 1.3 : 1;
      score -= (1 - hpFraction(foe)) * 170 * (0.4 + meta.teamFocusWeight * 0.6) * lowHpScale;
      score -= foe.armor === 0 ? 45 * meta.aggression : Math.max(0, 20 - foe.armor * 4);
      if (!foe.canTakeDamage) score += 35;
      // Team focus: an ally already pressuring this foe from the opposite
      // side makes flanking it from our side extra valuable.
      const flankingAlly = world.fighters.find(
        (fighter) =>
          fighter.alive &&
          fighter.id !== self.id &&
          fighter.team === self.team &&
          dist(fighter.x, fighter.y, foe.x, foe.y) < 210 &&
          sign(fighter.x - foe.x) === -sign(self.x - foe.x) &&
          sign(self.x - foe.x) !== 0,
      );
      if (flankingAlly) score -= 110 * meta.teamFocusWeight;
      // LEGENDS focus fire from the start: any ally already on this foe
      // pulls the bot onto the same target, flanked or not.
      if (meta.level >= 5) {
        const allyOnFoe = world.fighters.some(
          (fighter) =>
            fighter.alive &&
            fighter.id !== self.id &&
            fighter.team === self.team &&
            dist(fighter.x, fighter.y, foe.x, foe.y) < 280,
        );
        if (allyOnFoe) score -= 85 * meta.teamFocusWeight;
      }
      if (personality === 'ASSASSIN') {
        const backExposed = sign(foe.x - self.x) === foe.facing;
        if (backExposed) score -= 55;
        if (self.y < foe.y - 30) score -= 30;
      } else if (personality === 'BRUISER') {
        const edgeDist = Math.min(foe.x, world.width - foe.x);
        if (edgeDist < 170) score -= (170 - edgeDist) * 0.35 * meta.edgeGuardWeight;
      }
      // Stickiness: don't flicker targets between ticks.
      if (memory.targetId === foe.id) score -= 25;
    }
    if (score < bestScore) {
      bestScore = score;
      best = foe;
    }
  }
  return best;
}

function pickupValue(
  kind: string,
  self: ArenaFighterSnapshot,
): number {
  const normalized = kind.toLowerCase();
  const hp = hpFraction(self);
  if (normalized.includes('heart') || normalized.includes('heal')) {
    return 34 + (1 - hp) * 64;
  }
  if (normalized.includes('shield')) {
    return self.armor === 0 ? 72 : 26;
  }
  if (normalized.includes('magnet') || normalized.includes('power')) {
    return 52;
  }
  if (normalized.includes('coin')) {
    return 12;
  }
  return 30;
}

/**
 * Attack gating: range/vertical/cooldown aware. Level 3+ refuses to waste a
 * swing on i-frames (`!target.canTakeDamage`) and leads a moving foe
 * (predictive reach). NOOBS still whiff at the edge of their reach and on
 * the slow 300ms reaction — genuinely beatable — but point-blank swings
 * connect instead of missing in your face.
 */
function shouldAttack(
  self: ArenaFighterSnapshot,
  target: ArenaFighterSnapshot,
  meta: BotRankMeta,
  personality: BotPersonality,
): boolean {
  if (self.attackCooldownRemainingMs > 0) return false;
  if (meta.level >= 3 && !target.canTakeDamage) return false;
  const range = self.weaponRange > 0 ? self.weaponRange : 70;
  const rangeFactor =
    meta.level === 1 ? 0.74 : meta.level === 2 ? 0.8 : meta.level === 3 ? 0.85 : 0.88;
  const behindTarget =
    sign(self.x - target.x) === -target.facing;
  const reach = range * rangeFactor * (personality === 'ASSASSIN' && behindTarget ? 1.12 : 1);
  const dx = Math.abs(target.x - self.x);
  const dy = Math.abs(target.y - self.y);
  // Point-blank always connects (all ranks): a face-to-face whiff was the
  // cheapest "dumb bot" tell, especially at L1.
  if (dx <= 36 && dy <= 44) return true;
  const effectiveDx =
    meta.level >= 3 ? Math.abs(predictX(target, meta.level) - self.x) : dx;
  return effectiveDx <= reach && dy <= 56;
}

interface Candidate {
  intent: BotIntent;
  score: number;
  goalX: number;
  goalY: number;
  stopWithinPx: number;
}

// -------------------------------------------------------------------- brain

/**
 * Decide one bot move from a world snapshot. Cheap and allocation-light
 * enough to call every frame; tactical re-decisions happen at most once per
 * rank reaction window (see header), with lava-escape bypassing the cache.
 */
export function decideArenaBotMove(
  self: ArenaFighterSnapshot,
  world: ArenaWorldSnapshot,
  rank: BotRank,
  memory: BotMemory,
): BotDecision {
  const meta = BOT_RANK_META[rank];
  const level = meta.level;
  const personality = memory.personality;
  const now = world.nowMs;

  if (!self.alive) {
    return { ...noMove(), attack: false, intent: 'ENGAGE' };
  }

  // Reaction cache: replay the last decision until the rank's reaction time
  // elapses — unless lava is about to kill us, safety always wins instantly.
  if (
    memory.cachedAction &&
    now < memory.nextDecisionAt &&
    !isCriticalEscape(self, world, meta)
  ) {
    return { ...memory.cachedAction, callout: undefined };
  }

  memory.wanderOffset = 170 * Math.sin(now / 1100 + hashString(self.id) % 7);
  const target = selectTarget(self, world, meta, personality, memory);
  memory.targetId = target?.id ?? null;

  const weaponRange = self.weaponRange > 0 ? self.weaponRange : 70;
  const lavaDist = world.lavaY - self.y;
  const under = platformUnder(self, world);
  const onCrumbling = Boolean(under?.crumbling) && !self.onLadder;
  const candidates: Candidate[] = [];

  const personalityMul = (assassin: number, bruiser: number, trickster: number): number =>
    personality === 'ASSASSIN' ? assassin : personality === 'BRUISER' ? bruiser : trickster;

  // 1) ESCAPE_LAVA — near the lava, on a crumbling platform, or falling
  //    toward the lava / arena edges: always the top urgency.
  {
    let score = 0;
    const dangerDist = Math.max(meta.lavaCautionPx, 90);
    if (lavaDist < dangerDist) {
      // Graded urgency: merely entering the caution radius scores ~55 (below
      // ENGAGE/KITE, so bots keep fighting on low platforms while the lava is
      // still dormant), but the curve steepens fast as it closes in — a bot
      // ~100px above the surface abandons the fight instantly. Deep inside
      // the radius the escape outbids every combat intent outright: no bot,
      // NOOBS included, paths onward into the lava.
      const urgency = 1 - clamp(lavaDist / dangerDist, 0, 1);
      score = Math.max(score, 55 + 150 * Math.pow(urgency, 1.6));
      if (lavaDist < dangerDist * 0.65) score = Math.max(score, 175);
    }
    if (onCrumbling) score = Math.max(score, 150);
    if (self.vy > 320 && lavaDist < 340) score = Math.max(score, 160);
    if (!self.onGround && self.vy > 260 && (self.x < 70 || self.x > world.width - 70)) {
      score = Math.max(score, 120);
    }
    if (score > 0) {
      const goal = safeEscapeGoal(self, world);
      candidates.push({ intent: 'ESCAPE_LAVA', score, goalX: goal.x, goalY: goal.y, stopWithinPx: 12 });
    }
  }

  // 1b) CLIMB_SAFE — early sudden-death: Champions+ abandon crumbling /
  //     lower tiers and perch on the highest intact platform. Any idle bot
  //     without a target also seeks safety during sudden death.
  if (world.suddenDeath) {
    const lowerHalf = self.y > world.height * 0.5;
    let score = 0;
    if (level >= 4 && (lowerHalf || onCrumbling)) score = 96;
    else if (!target) score = 84;
    if (score > 0) {
      const goal = highestSafeGoal(world) ?? safeEscapeGoal(self, world);
      candidates.push({ intent: 'CLIMB_SAFE', score, goalX: goal.x, goalY: goal.y, stopWithinPx: 12 });
    }
  }

  if (target) {
    const dxToTarget = target.x - self.x;
    const dyToTarget = target.y - self.y;
    const targetDist = Math.hypot(dxToTarget, dyToTarget);
    const behindTarget =
      sign(self.x - target.x) === -target.facing;
    const facingMe = sign(dxToTarget) === target.facing;

    // 4) BACKSTAB / dodge-leap (Champions+): the foe is swinging or facing us
    //    up close — leap over its head and strike from behind.
    if (
      level >= 4 &&
      !behindTarget &&
      now >= memory.dodgeCooldownUntilMs &&
      targetDist < 210 &&
      ((target.isAttacking && Math.abs(dxToTarget) < 180) ||
        (facingMe && Math.abs(dxToTarget) < 125 && Math.abs(dyToTarget) < 80))
    ) {
      const score = (62 + 38 * meta.dodgeChance) * personalityMul(1.4, 0.7, 1.25);
      candidates.push({
        intent: 'BACKSTAB',
        score,
        goalX: clamp(predictX(target, level) - target.facing * 55, 30, world.width - 30),
        goalY: target.y,
        stopWithinPx: 14,
      });
    }

    // 3) KITE (Champions+): weapon on cooldown or the foe is flashing with
    //    i-frames — back off to safe spacing, re-engage as the swing returns.
    const coolingDown = self.attackCooldownRemainingMs > 180;
    const foeInvulnerable = !target.canTakeDamage;
    if (
      level >= 4 &&
      targetDist < 300 &&
      (coolingDown || foeInvulnerable || (now < memory.kiteUntilMs && self.attackCooldownRemainingMs > 0))
    ) {
      const away = sign(self.x - target.x) || -target.facing || 1;
      const spacing = weaponRange + 90;
      const score = (50 + 45 * meta.kiteWeight) * personalityMul(1.1, 0.6, 1.3);
      candidates.push({
        intent: 'KITE',
        score,
        goalX: clamp(self.x + away * spacing, 36, world.width - 36),
        goalY: self.y,
        stopWithinPx: 16,
      });
    }

    // 5) EDGE_PUSH (Champions+): the foe is near an arena edge or the lava is
    //    high — take the centre-facing side so knockback launches it out.
    if (level >= 4 && targetDist < 420) {
      const edgeDist = Math.min(target.x, world.width - target.x);
      const lavaTargetDist = world.lavaY - target.y;
      const context = clamp(1 - Math.min(edgeDist, lavaTargetDist) / 260, 0, 1);
      if (context > 0) {
        const pushDir = target.x >= world.width / 2 ? 1 : -1;
        const score =
          45 + context * 45 * meta.edgeGuardWeight * personalityMul(0.85, 1.45, 0.9);
        candidates.push({
          intent: 'EDGE_PUSH',
          score,
          goalX: clamp(predictX(target, level) - pushDir * Math.max(38, weaponRange * 0.55), 30, world.width - 30),
          goalY: target.y,
          stopWithinPx: 12,
        });
      }
    }

    // 6) STOMP (Pros+): hovering above the foe — align over its head and drop.
    if (
      level >= 3 &&
      self.y < target.y - 28 &&
      Math.abs(dxToTarget) < 150 &&
      targetDist < 260 &&
      self.vy > -260
    ) {
      const alignment = 1 - Math.abs(dxToTarget) / 150;
      const aboveBonus = self.y < target.y - 28 && self.y > target.y - 180 ? 8 : 0;
      // LEGENDS chain stomps: a low-HP or ally-pressured foe below gets the
      // extra follow-up weight that turns one stomp into a combo.
      const legendChainBonus =
        level >= 5 ? (hpFraction(target) <= 0.45 ? 16 : 0) + (targetDist < 180 ? 8 : 0) : 0;
      const score =
        (58 + alignment * 22 + aboveBonus) * personalityMul(1.35, 0.8, 1.1) + legendChainBonus;
      candidates.push({
        intent: 'STOMP',
        score,
        goalX: predictX(target, level),
        goalY: target.y,
        stopWithinPx: 10,
      });
    }

    // 7) ENGAGE — the baseline: close with the selected target, personality
    //    spacing on top (Assassin circles to the back, Bruiser brawls,
    //    Trickster keeps a little breathing room).
    {
      const focusBonus =
        level >= 5 && hpFraction(target) <= 0.45 ? 12 * meta.teamFocusWeight : 0;
      // Combo follow-up (PROS+): swing again the moment the weapon is back
      // in range, and chase a launched foe (high knockback vx) to its
      // landing instead of staring at where it was.
      let comboBonus = 0;
      if (level >= 3) {
        if (self.attackCooldownRemainingMs === 0 && targetDist < weaponRange * 1.35) {
          comboBonus += 10;
        }
        if (Math.abs(target.vx) > 170 && targetDist < 340) comboBonus += 12;
      }
      // Anti-camp pressure (LEGENDS): a foe planted on the spot gets closed
      // on immediately instead of being politely orbited.
      const antiCampBonus =
        level >= 5 && target.onGround && Math.abs(target.vx) < 10 && targetDist < 460 ? 12 : 0;
      const predictedTargetX = predictX(target, level);
      const goalX =
        personality === 'ASSASSIN'
          ? clamp(predictedTargetX - target.facing * 36, 30, world.width - 30)
          : predictedTargetX;
      const stopWithinPx =
        personality === 'TRICKSTER'
          ? weaponRange * 0.7
          : personality === 'ASSASSIN'
            ? 18
            : weaponRange * 0.55;
      candidates.push({
        intent: 'ENGAGE',
        // Distance-decayed so a nearby pickup outbids chasing a far-off foe.
        score:
          52 + meta.aggression * 18 + focusBonus + comboBonus + antiCampBonus - targetDist * 0.025,
        goalX,
        goalY: target.y,
        stopWithinPx,
      });
    }
  } else {
    // No living foe: wander the current level (or the sudden-death climb
    // candidate above already claimed the bot).
    candidates.push({
      intent: 'ENGAGE',
      score: 20,
      goalX: clamp(world.width / 2 + memory.wanderOffset, 40, world.width - 40),
      goalY: self.y,
      stopWithinPx: 12,
    });
  }

  // 2) GRAB_PICKUP — shield/heal/power interception scaled by awareness
  //    radius (0 for NOOBS, ~140px for FIGHTERS, ~560px for LEGENDS) and by
  //    need: hurt or unarmored bots value them far more; Tricksters cheat.
  {
    const radius = meta.pickupAwareness * 560;
    if (radius > 0) {
      let bestPickup: ArenaPickupSnapshot | null = null;
      let bestUtility = Number.NEGATIVE_INFINITY;
      for (const pickup of world.pickups) {
        const pickupDist = dist(self.x, self.y, pickup.x, pickup.y);
        if (pickupDist > radius) continue;
        const utility =
          pickupValue(pickup.kind, self) * personalityMul(1.05, 0.95, 1.3) - pickupDist * 0.12;
        if (utility > bestUtility) {
          bestUtility = utility;
          bestPickup = pickup;
        }
      }
      if (bestPickup && bestUtility > 58) {
        candidates.push({
          intent: 'GRAB_PICKUP',
          score: bestUtility,
          goalX: bestPickup.x,
          goalY: bestPickup.y,
          stopWithinPx: 10,
        });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const winner = candidates[0] ?? {
    intent: 'ENGAGE' as BotIntent,
    score: 0,
    goalX: self.x,
    goalY: self.y,
    stopWithinPx: 12,
  };

  const move = moveTowardGoal(self, world, winner.goalX, winner.goalY, winner.stopWithinPx, level);

  // Dodge-leap execution: jump the foe's head toward its back.
  if (winner.intent === 'BACKSTAB') {
    memory.dodgeCooldownUntilMs = now + (1100 - meta.dodgeChance * 400);
    if (self.onGround) move.jump = true;
  }
  // Kiting is a timed manoeuvre: stay back until the weapon is ready again.
  if (winner.intent === 'KITE' && target) {
    const readyIn = Math.max(self.attackCooldownRemainingMs, !target.canTakeDamage ? 350 : 0);
    memory.kiteUntilMs = Math.max(memory.kiteUntilMs, now + readyIn + 150);
  }

  // 9) Attack gating (see shouldAttack) — only swing for combat intents,
  //    and turn toward the foe first if we are facing the wrong way.
  let attack = false;
  if (target && (winner.intent === 'ENGAGE' || winner.intent === 'EDGE_PUSH' || winner.intent === 'BACKSTAB')) {
    attack = shouldAttack(self, target, meta, personality);
    if (attack) {
      // PROS+ turn toward where the foe will be, matching predictive aim.
      const dxToTarget =
        (level >= 3 ? predictX(target, level) : target.x) - self.x;
      const facingTarget =
        Math.abs(dxToTarget) <= 20 || sign(dxToTarget) === self.facing;
      if (!facingTarget && Math.abs(dxToTarget) > 12) {
        move.left = dxToTarget < 0;
        move.right = dxToTarget > 0;
      }
    }
  }

  const decision: BotDecision = { ...move, attack, intent: winner.intent };

  // 10) Callout telegraphs, throttled to >= 2.2s so they never spam.
  const callout =
    winner.intent === 'BACKSTAB'
      ? '⚡'
      : winner.intent === 'GRAB_PICKUP'
        ? '🎯'
        : winner.intent === 'KITE' || winner.intent === 'ESCAPE_LAVA'
          ? '🛡'
          : winner.intent === 'EDGE_PUSH'
            ? '💥'
            : winner.intent === 'ENGAGE' &&
                level >= 5 &&
                target &&
                hpFraction(target) <= 0.45
              ? '🔥'
              : undefined;
  if (callout && now - memory.lastCalloutAt >= CALLOUT_COOLDOWN_MS) {
    decision.callout = callout;
    memory.lastCallout = callout;
    memory.lastCalloutAt = now;
  }

  memory.nextDecisionAt = now + meta.reactionMs;
  memory.cachedAction = { ...decision, callout: undefined };
  return decision;
}
