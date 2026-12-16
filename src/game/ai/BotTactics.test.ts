import { describe, expect, it } from 'vitest';
import type { BotRank } from '../types/game.types';
import {
  BOT_RANK_META,
  SLOPE_RANK_PROFILES,
  createBotMemory,
  decideArenaBotMove,
  type ArenaFighterSnapshot,
  type ArenaPlatformSnapshot,
  type ArenaWorldSnapshot,
} from './BotTactics';

const RANKS: BotRank[] = ['NOOBS', 'FIGHTERS', 'PROS', 'CHAMPIONS', 'LEGENDS'];

function fighter(partial: Partial<ArenaFighterSnapshot> & { id: string }): ArenaFighterSnapshot {
  return {
    team: 'ENEMY',
    x: 480,
    y: 285,
    vx: 0,
    vy: 0,
    facing: 1,
    hp: 100,
    maxHp: 100,
    armor: 0,
    alive: true,
    isHuman: false,
    onGround: false,
    onLadder: false,
    canTakeDamage: true,
    attackCooldownRemainingMs: 0,
    weaponRange: 70,
    knockback: 12,
    isAttacking: false,
    ...partial,
  };
}

function platform(x: number, topY: number, width = 160): ArenaPlatformSnapshot {
  return { x, y: topY, width, tier: 0, intact: true, crumbling: false };
}

function world(partial: Partial<ArenaWorldSnapshot>): ArenaWorldSnapshot {
  return {
    nowMs: 1000,
    width: 960,
    height: 600,
    lavaY: 555,
    suddenDeath: false,
    fighters: [],
    platforms: [],
    ladders: [],
    pickups: [],
    ...partial,
  };
}

describe('Erik uplift — rank meta targets (ARCHITECTURE_4.0 addendum §2)', () => {
  it('reactionMs matches the addendum ladder and shrinks per rank', () => {
    expect(RANKS.map((r) => BOT_RANK_META[r].reactionMs)).toEqual([300, 220, 150, 95, 55]);
  });

  it('slope speedMult matches the addendum ladder, capped at 1.25', () => {
    expect(RANKS.map((r) => SLOPE_RANK_PROFILES[r].speedMult)).toEqual([
      0.92, 1.0, 1.06, 1.15, 1.25,
    ]);
    for (const rank of RANKS) {
      expect(SLOPE_RANK_PROFILES[rank].speedMult).toBeLessThanOrEqual(1.25);
    }
  });

  it('L1 stays a kid-beatable bot: no dodge/pickup/kite/edge/team tricks', () => {
    const l1 = BOT_RANK_META.NOOBS;
    expect(l1.dodgeChance).toBe(0);
    expect(l1.pickupAwareness).toBe(0);
    expect(l1.edgeGuardWeight).toBe(0);
    expect(l1.teamFocusWeight).toBe(0);
    expect(l1.kiteWeight).toBe(0);
    expect(l1.aggression).toBeLessThanOrEqual(0.35);
  });

  it('schedules the next decision one reaction window out', () => {
    const self = fighter({ id: 'self', team: 'ALLY', x: 480, y: 285 });
    const foe = fighter({ id: 'foe', x: 700, y: 285 });
    const w = world({ fighters: [self, foe] });
    const l1Memory = createBotMemory('BRUISER');
    decideArenaBotMove(self, w, 'NOOBS', l1Memory);
    expect(l1Memory.nextDecisionAt).toBe(1000 + 300);
    const l5Memory = createBotMemory('BRUISER');
    decideArenaBotMove(self, w, 'LEGENDS', l5Memory);
    expect(l5Memory.nextDecisionAt).toBe(1000 + 55);
  });
});

describe('L1 — never paths into the lava, rarely whiffs point-blank', () => {
  it('escapes instead of fighting on when 100px above the lava', () => {
    const self = fighter({ id: 'self', team: 'ALLY', x: 160, y: 455, onGround: true });
    const foe = fighter({ id: 'foe', x: 800, y: 455, onGround: true });
    const w = world({
      fighters: [self, foe],
      platforms: [platform(160, 470, 128), platform(800, 470, 128), platform(480, 420, 320)],
    });
    const decision = decideArenaBotMove(self, w, 'NOOBS', createBotMemory('BRUISER'));
    expect(decision.intent).toBe('ESCAPE_LAVA');
  });

  it('refuses to drop toward a goal sitting at the lava surface', () => {
    const self = fighter({ id: 'self', team: 'ALLY', x: 552, y: 405, onGround: true });
    const fallingFoe = fighter({ id: 'foe', x: 640, y: 500, vy: 300 });
    const w = world({
      fighters: [self, fallingFoe],
      platforms: [platform(480, 420, 160)],
    });
    const decision = decideArenaBotMove(self, w, 'NOOBS', createBotMemory('BRUISER'));
    expect(decision.intent).toBe('ENGAGE');
    expect(decision.right).toBe(false);
    expect(decision.down).toBe(false);
  });

  it('will not walk off a platform edge that has no landing above the lava', () => {
    const self = fighter({ id: 'self', team: 'ALLY', x: 552, y: 405, onGround: true });
    const foe = fighter({ id: 'foe', x: 600, y: 405 });
    const w = world({
      fighters: [self, foe],
      platforms: [platform(480, 420, 160)],
    });
    const decision = decideArenaBotMove(self, w, 'NOOBS', createBotMemory('BRUISER'));
    expect(decision.right).toBe(false);
    expect(decision.jump).toBe(false);
  });

  it('still crosses a gap when a landing platform above the lava spans the goal', () => {
    const self = fighter({ id: 'self', team: 'ALLY', x: 552, y: 405, onGround: true });
    const foe = fighter({ id: 'foe', x: 600, y: 405, onGround: true });
    const w = world({
      fighters: [self, foe],
      platforms: [platform(480, 420, 160), platform(640, 420, 128)],
    });
    const decision = decideArenaBotMove(self, w, 'NOOBS', createBotMemory('BRUISER'));
    expect(decision.right || decision.jump).toBe(true);
  });

  it('connects point-blank but still whiffs at the edge of L1 reach', () => {
    const deck = [platform(480, 300, 480)];
    const self = fighter({ id: 'self', team: 'ALLY', x: 480, y: 285, onGround: true });
    const close = fighter({ id: 'foe', x: 510, y: 285, onGround: true, canTakeDamage: false });
    const wClose = world({ fighters: [self, close], platforms: deck });
    expect(decideArenaBotMove(self, wClose, 'NOOBS', createBotMemory('BRUISER')).attack).toBe(true);

    const far = fighter({ id: 'foe', x: 540, y: 285, onGround: true });
    const wFar = world({ fighters: [self, far], platforms: deck });
    expect(decideArenaBotMove(self, wFar, 'NOOBS', createBotMemory('BRUISER')).attack).toBe(false);
  });
});

describe('L2+ — reliable ladders, L3+ predictive aim, L4/L5 target picks', () => {
  it('L2 aligns to a ladder sooner than L1 (wider grab tolerance)', () => {
    const self = fighter({ id: 'self', team: 'ALLY', x: 300, y: 455, onGround: true });
    const climber = fighter({ id: 'foe', x: 480, y: 200, onGround: true });
    const w = world({
      lavaY: 800,
      height: 900,
      fighters: [self, climber],
      platforms: [platform(160, 470, 128), platform(480, 215, 160)],
      ladders: [{ x: 320, topY: 310, bottomY: 470 }],
    });
    expect(decideArenaBotMove(self, w, 'FIGHTERS', createBotMemory('BRUISER')).up).toBe(true);
    const l1 = decideArenaBotMove(self, w, 'NOOBS', createBotMemory('BRUISER'));
    expect(l1.up).toBe(false);
    expect(l1.right).toBe(true);
  });

  it('L3 leads a moving foe; L1 chases where the foe currently is', () => {
    const self = fighter({ id: 'self', team: 'ALLY', x: 500, y: 285, onGround: true });
    const runner = fighter({ id: 'foe', x: 460, y: 285, vx: 500, facing: 1 });
    const w = world({
      fighters: [self, runner],
      platforms: [platform(480, 300, 480)],
    });
    expect(decideArenaBotMove(self, w, 'PROS', createBotMemory('BRUISER')).right).toBe(true);
    expect(decideArenaBotMove(self, w, 'NOOBS', createBotMemory('BRUISER')).left).toBe(true);
  });

  it('L4 picks the low-HP foe over a nearer healthy one; L1 picks nearest', () => {
    const self = fighter({ id: 'self', team: 'ALLY', x: 480, y: 285 });
    const healthy = fighter({ id: 'healthy', x: 530, y: 285, armor: 10 });
    const lowHp = fighter({ id: 'lowhp', x: 400, y: 285, hp: 20, armor: 10 });
    const w = world({ fighters: [self, healthy, lowHp] });

    const l4Memory = createBotMemory('BRUISER');
    decideArenaBotMove(self, w, 'CHAMPIONS', l4Memory);
    expect(l4Memory.targetId).toBe('lowhp');

    const l1Memory = createBotMemory('BRUISER');
    decideArenaBotMove(self, w, 'NOOBS', l1Memory);
    expect(l1Memory.targetId).toBe('healthy');
  });

  it('L5 focus-fires the ally-pressed foe over a nearer lone foe', () => {
    const self = fighter({ id: 'self', team: 'ALLY', x: 560, y: 285 });
    const lone = fighter({ id: 'lone', x: 640, y: 285, armor: 10 });
    const focused = fighter({ id: 'focused', x: 430, y: 285, armor: 10 });
    const ally = fighter({ id: 'ally', team: 'ALLY', x: 410, y: 285, armor: 10 });
    const w = world({ width: 1920, fighters: [self, lone, focused, ally] });

    const l5Memory = createBotMemory('BRUISER');
    decideArenaBotMove(self, w, 'LEGENDS', l5Memory);
    expect(l5Memory.targetId).toBe('focused');

    const l1Memory = createBotMemory('BRUISER');
    decideArenaBotMove(self, w, 'NOOBS', l1Memory);
    expect(l1Memory.targetId).toBe('lone');
  });
});
