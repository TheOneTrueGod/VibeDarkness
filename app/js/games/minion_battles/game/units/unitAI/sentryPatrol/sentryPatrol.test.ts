/**
 * sentryPatrol tree: walks its waypoint loop until disturbed (hurt, or an enemy seen close by),
 * then turns hostile and wakes sleeping sentries on the same team and tree within the alert radius.
 */
import { describe, it, expect } from 'vitest';
import { Unit } from '../../Unit';
import type { AIContext } from '../types';
import type { SentryPatrolAITreeContext } from './context';
import { runUnitAI, SENTRY_PATROL_AI_TREE, createAINav } from '../index';
import { TerrainGrid, CELL_SIZE } from '../../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../../terrain/TerrainManager';
import { TerrainType } from '../../../../terrain/TerrainType';
import { GameEngine, WORLD_WIDTH, WORLD_HEIGHT } from '../../../GameEngine';
import { resetGameObjectIdCounter } from '../../../GameObject';
import { DEFAULT_SENTRY_ALERT_RADIUS_PX, DEFAULT_SENTRY_NOTICE_RANGE_PX } from './index';
import type { Effect } from '../../../effects/Effect';
import { SENTRY_ALERT_HOWL_EFFECT_TYPE, SENTRY_ALERT_MARK_EFFECT_TYPE } from './sentryAlertCue';

function makeTerrain(): TerrainManager {
    return new TerrainManager(new TerrainGrid(40, 30, CELL_SIZE, TerrainType.Grass));
}

function sentry(id: string, x: number, y: number, waypoints: { x: number; y: number }[] = [], treeId = 'sentryPatrol'): Unit {
    const unit = new Unit({
        id,
        x,
        y,
        hp: 90,
        maxHp: 90,
        speed: 40,
        teamId: 'enemy',
        ownerId: 'ai',
        // Generic unit (no `sentryWakeOn`) so these tests exercise the tree's default triggers.
        characterId: 'alpha_wolf',
        name: 'Sentry',
        abilities: [],
        radius: 16,
        unitAITreeId: treeId,
    });
    if (treeId === 'sentryPatrol') {
        const ctx = unit.aiContext as SentryPatrolAITreeContext;
        ctx.aiTree = 'sentryPatrol';
        ctx.waypoints = waypoints;
        ctx.waypointIndex = 0;
    }
    return unit;
}

function player(id: string, x: number, y: number): Unit {
    return new Unit({
        id,
        x,
        y,
        hp: 50,
        maxHp: 50,
        speed: 90,
        teamId: 'player',
        ownerId: 'p1',
        characterId: 'player',
        name: 'Hero',
        abilities: [],
        radius: 16,
    });
}

function makeContext(
    units: Unit[],
    opts: { gameTime?: number; los?: boolean; bumps?: Record<string, string[]>; addEffect?: (effect: Effect) => void; alerted?: string[] } = {},
): AIContext {
    const terrainManager = makeTerrain();
    return {
        gameTick: 100,
        gameTime: opts.gameTime ?? 0,
        getUnit: (id) => units.find((u) => u.id === id),
        getUnits: () => units,
        getSpecialTiles: () => [],
        getAliveDefendPoints: () => [],
        getLightSources: () => [],
        terrainManager,
        nav: createAINav(() => terrainManager),
        queueOrder: () => {},
        emitTurnEnd: () => {},
        generateRandomInteger: (min) => min,
        WORLD_WIDTH,
        WORLD_HEIGHT,
        hasLineOfSight: () => opts.los ?? true,
        cancelActiveAbility: () => {},
        getAbilityUsesThisRound: () => 0,
        getBumpedUnitIds: (id) => opts.bumps?.[id] ?? [],
        addEffect: opts.addEffect,
        emitUnitAlerted: (id) => opts.alerted?.push(id),
    };
}

const state = (u: Unit) => (u.aiContext as SentryPatrolAITreeContext).aiState;
const cellOf = (p: { x: number; y: number }) => ({ col: Math.floor(p.x / CELL_SIZE), row: Math.floor(p.y / CELL_SIZE) });

describe('sentryPatrol patrol', () => {
    it('walks to the next waypoint on arrival and back again', () => {
        const a = { x: 100, y: 100 };
        const b = { x: 500, y: 100 };
        const s = sentry('s1', a.x, a.y, [a, b]);
        const farHero = player('h', 1400, 1000);
        const units = [s, farHero];

        runUnitAI(s, SENTRY_PATROL_AI_TREE, makeContext(units));
        expect(state(s)).toBe('sentryPatrol_patrol');
        expect(s.walkIntent?.dest).toEqual(cellOf(b));
        expect(s.walkIntent?.targetPixel).toBeUndefined();

        s.x = b.x;
        s.y = b.y;
        runUnitAI(s, SENTRY_PATROL_AI_TREE, makeContext(units, { gameTime: 10 }));
        expect(s.walkIntent?.dest).toEqual(cellOf(a));
    });

    it('ignores a nearby enemy it cannot see', () => {
        const s = sentry('s1', 100, 100);
        const units = [s, player('h', 150, 100)];
        runUnitAI(s, SENTRY_PATROL_AI_TREE, makeContext(units, { los: false }));
        expect(state(s)).toBe('sentryPatrol_patrol');
    });

    it('with exactWaypoints, aims at the waypoint pixel rather than the tile centre', () => {
        const a = { x: 440, y: 200 };
        const b = { x: 440, y: 600 };
        const s = sentry('s1', a.x, a.y, [a, b]);
        (s.aiContext as SentryPatrolAITreeContext).exactWaypoints = true;
        runUnitAI(s, SENTRY_PATROL_AI_TREE, makeContext([s, player('h', 1400, 1000)]));
        expect(s.walkIntent?.targetPixel).toEqual(b);
    });
});

describe('sentryPatrol disturbance', () => {
    it('wakes when a visible enemy comes within notice range', () => {
        const s = sentry('s1', 100, 100);
        const hero = player('h', 100 + DEFAULT_SENTRY_NOTICE_RANGE_PX - 10, 100);
        runUnitAI(s, SENTRY_PATROL_AI_TREE, makeContext([s, hero]));
        expect(state(s)).toBe('sentryPatrol_hostile');
        expect(s.aiContext.targetUnitId).toBe('h');
    });

    it('stays asleep with the enemy just outside notice range', () => {
        const s = sentry('s1', 100, 100);
        const hero = player('h', 100 + DEFAULT_SENTRY_NOTICE_RANGE_PX + 10, 100);
        runUnitAI(s, SENTRY_PATROL_AI_TREE, makeContext([s, hero]));
        expect(state(s)).toBe('sentryPatrol_patrol');
    });

    it('wakes when it loses HP, even with no enemy in sight', () => {
        const s = sentry('s1', 100, 100);
        const hero = player('h', 1400, 1000);
        const units = [s, hero];
        runUnitAI(s, SENTRY_PATROL_AI_TREE, makeContext(units));
        expect(state(s)).toBe('sentryPatrol_patrol');

        s.hp -= 5;
        runUnitAI(s, SENTRY_PATROL_AI_TREE, makeContext(units, { gameTime: 0.5 }));
        expect(state(s)).toBe('sentryPatrol_hostile');
        expect(s.aiContext.targetUnitId).toBe('h');
    });

    it('wakes sentries on the same tree within the alert radius, and only those', () => {
        const s = sentry('s1', 100, 100);
        const near = sentry('near', 100 + DEFAULT_SENTRY_ALERT_RADIUS_PX - 20, 100);
        const far = sentry('far', 100 + DEFAULT_SENTRY_ALERT_RADIUS_PX + 20, 100);
        const otherTree = sentry('other', 120, 100, [], 'hunt');
        const hero = player('h', 150, 100);
        const units = [s, near, far, otherTree, hero];

        runUnitAI(s, SENTRY_PATROL_AI_TREE, makeContext(units));

        expect(state(s)).toBe('sentryPatrol_hostile');
        expect(state(near)).toBe('sentryPatrol_hostile');
        expect(near.aiContext.targetUnitId).toBe('h');
        expect(state(far)).toBeUndefined();
        expect(otherTree.aiContext.aiState).toBeUndefined();
    });

    it('howls out to the alert radius and raises an exclamation on each sentry it wakes', () => {
        const effects: Effect[] = [];
        const s = sentry('s1', 100, 100);
        const near = sentry('near', 100 + DEFAULT_SENTRY_ALERT_RADIUS_PX - 20, 100);
        const far = sentry('far', 100 + DEFAULT_SENTRY_ALERT_RADIUS_PX + 20, 100);
        const hero = player('h', 150, 100);
        runUnitAI(s, SENTRY_PATROL_AI_TREE, makeContext([s, near, far, hero], { addEffect: (e) => effects.push(e) }));

        const howls = effects.filter((e) => e.effectType === SENTRY_ALERT_HOWL_EFFECT_TYPE);
        const marks = effects.filter((e) => e.effectType === SENTRY_ALERT_MARK_EFFECT_TYPE);
        expect(howls.map((e) => e.effectData.radius)).toEqual([
            DEFAULT_SENTRY_ALERT_RADIUS_PX,
            DEFAULT_SENTRY_ALERT_RADIUS_PX,
        ]);
        expect(marks.map((e) => e.effectData.followUnitId).sort()).toEqual(['near', 's1']);
    });
});

describe('sentryPatrol alert event', () => {
    it('announces each woken sentry once, and nobody it did not wake', () => {
        const alerted: string[] = [];
        const s = sentry('s1', 100, 100);
        const near = sentry('near', 100 + DEFAULT_SENTRY_ALERT_RADIUS_PX - 20, 100);
        const far = sentry('far', 100 + DEFAULT_SENTRY_ALERT_RADIUS_PX + 20, 100);
        runUnitAI(s, SENTRY_PATROL_AI_TREE, makeContext([s, near, far, player('h', 150, 100)], { alerted }));
        expect(alerted.sort()).toEqual(['near', 's1']);
    });
});

describe('sentryPatrol wake triggers', () => {
    const husk = (id: string, x: number, y: number) => {
        const u = sentry(id, x, y);
        u.characterId = 'husk';
        return u;
    };

    it('a Husk ignores an enemy in plain sight right next to it', () => {
        const s = husk('s1', 100, 100);
        const hero = player('h', 140, 100);
        runUnitAI(s, SENTRY_PATROL_AI_TREE, makeContext([s, hero]));
        expect(state(s)).toBe('sentryPatrol_patrol');
    });

    it('a Husk wakes and targets the enemy that bumps into it', () => {
        const s = husk('s1', 100, 100);
        const near = husk('near', 200, 100);
        const hero = player('h', 130, 100);
        runUnitAI(s, SENTRY_PATROL_AI_TREE, makeContext([s, near, hero], { bumps: { s1: ['h'] } }));
        expect(state(s)).toBe('sentryPatrol_hostile');
        expect(s.aiContext.targetUnitId).toBe('h');
        expect(state(near)).toBe('sentryPatrol_hostile');
    });

    it('a Husk is not woken by bumping into a fellow Husk', () => {
        const s = husk('s1', 100, 100);
        const other = husk('s2', 120, 100);
        const hero = player('h', 1400, 1000);
        runUnitAI(s, SENTRY_PATROL_AI_TREE, makeContext([s, other, hero], { bumps: { s1: ['s2'] } }));
        expect(state(s)).toBe('sentryPatrol_patrol');
    });

    it('a Husk still wakes when hurt', () => {
        const s = husk('s1', 100, 100);
        const units = [s, player('h', 1400, 1000)];
        runUnitAI(s, SENTRY_PATROL_AI_TREE, makeContext(units));
        s.hp -= 5;
        runUnitAI(s, SENTRY_PATROL_AI_TREE, makeContext(units, { gameTime: 0.5 }));
        expect(state(s)).toBe('sentryPatrol_hostile');
    });

    it('a spawn-level wakeOn overrides the unit def', () => {
        const s = husk('s1', 100, 100);
        (s.aiContext as SentryPatrolAITreeContext).wakeOn = ['sight'];
        const hero = player('h', 140, 100);
        runUnitAI(s, SENTRY_PATROL_AI_TREE, makeContext([s, hero]));
        expect(state(s)).toBe('sentryPatrol_hostile');
    });

    it('units without sentryWakeOn keep the default (sight wakes, bump does not)', () => {
        const sees = sentry('s1', 100, 100);
        runUnitAI(sees, SENTRY_PATROL_AI_TREE, makeContext([sees, player('h', 140, 100)]));
        expect(state(sees)).toBe('sentryPatrol_hostile');

        const bumped = sentry('s2', 100, 100);
        const hero = player('h', 1400, 1000);
        runUnitAI(bumped, SENTRY_PATROL_AI_TREE, makeContext([bumped, hero], { los: false, bumps: { s2: ['h'] } }));
        expect(state(bumped)).toBe('sentryPatrol_patrol');
    });
});

/** Far enough ahead of one tick that a wait lockout is still holding. */
const WAIT_STILL_LOCKED_SEC = 100;
/** Fraction of the sleeper's radius between centers, so the circles overlap and crowd spacing separates them. */
const OVERLAP_CENTER_FRACTION = 0.5;

function lockWait(unit: Unit): void {
    unit.waitMinEndTime = WAIT_STILL_LOCKED_SEC;
    unit.waitMaxEndTime = WAIT_STILL_LOCKED_SEC;
}

function engineWith(units: Unit[]): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 1, terrainManager: makeTerrain() });
    for (const unit of units) engine.state.unitManager.addUnit(unit);
    engine.isPaused = false;
    return engine;
}

describe('sentryPatrol hostile touch', () => {
    it('wakes a waiting Husk when a hostile unit overlaps it and the crowd pushes them apart', () => {
        const s = sentry('s1', 300, 300);
        s.characterId = 'husk';
        const near = sentry('near', s.x + DEFAULT_SENTRY_ALERT_RADIUS_PX / 2, s.y);
        near.characterId = 'husk';
        const hero = player('h', s.x + s.radius * OVERLAP_CENTER_FRACTION, s.y);
        lockWait(s);
        lockWait(near);
        const engine = engineWith([s, near, hero]);
        try {
            engine.stepSimulationFixedTicks(1);
            expect(state(s)).toBe('sentryPatrol_hostile');
            expect(s.aiContext.targetUnitId).toBe(hero.id);
            expect(state(near)).toBe('sentryPatrol_hostile');
            expect(s.waitMinEndTime).toBeNull();
        } finally {
            engine.destroy();
        }
    });

    it('does not wake a waiting Husk touched by another Husk', () => {
        const s = sentry('s1', 300, 300);
        s.characterId = 'husk';
        const other = sentry('s2', s.x + s.radius * OVERLAP_CENTER_FRACTION, s.y);
        other.characterId = 'husk';
        lockWait(s);
        lockWait(other);
        const engine = engineWith([s, other]);
        try {
            engine.stepSimulationFixedTicks(1);
            expect(state(s)).not.toBe('sentryPatrol_hostile');
            expect(state(other)).not.toBe('sentryPatrol_hostile');
        } finally {
            engine.destroy();
        }
    });

    it('does not wake a waiting sentry whose triggers omit bump', () => {
        const s = sentry('s1', 300, 300);
        const hero = player('h', s.x + s.radius * OVERLAP_CENTER_FRACTION, s.y);
        lockWait(s);
        const engine = engineWith([s, hero]);
        try {
            engine.stepSimulationFixedTicks(1);
            expect(state(s)).not.toBe('sentryPatrol_hostile');
        } finally {
            engine.destroy();
        }
    });
});

describe('sentryPatrol contact triggers while waiting', () => {
    it('wakes a waiting Husk the tick it loses HP', () => {
        const s = sentry('s1', 300, 300);
        s.characterId = 'husk';
        const hero = player('h', 900, 300);
        const engine = engineWith([s, hero]);
        try {
            // As after a patrol tick that queued the wait it is now in.
            (s.aiContext as SentryPatrolAITreeContext).lastSeenHp = s.hp;
            lockWait(s);
            s.takeDamage(3, hero.id, engine.eventBus);
            engine.stepSimulationFixedTicks(1);
            expect(state(s)).toBe('sentryPatrol_hostile');
            expect(s.aiContext.targetUnitId).toBe(hero.id);
            expect(s.waitMinEndTime).toBeNull();
        } finally {
            engine.destroy();
        }
    });

    it('wakes a waiting Husk that is nudged, even by a one-tick nudge', () => {
        const s = sentry('s1', 300, 300);
        s.characterId = 'husk';
        const hero = player('h', 900, 300);
        const engine = engineWith([s, hero]);
        try {
            lockWait(s);
            s.applyNudge({ x: 4, y: 0 }, 0.001, 0);
            engine.stepSimulationFixedTicks(1);
            expect(state(s)).toBe('sentryPatrol_hostile');
            expect(s.waitMinEndTime).toBeNull();
            expect(s.pushedSinceAiPhase).toBe(false);
        } finally {
            engine.destroy();
        }
    });

    it('does not wake a nudged sentry whose triggers omit push', () => {
        const s = sentry('s1', 300, 300);
        const engine = engineWith([s, player('h', 900, 300)]);
        try {
            lockWait(s);
            s.applyNudge({ x: 4, y: 0 }, 0.001, 0);
            engine.stepSimulationFixedTicks(1);
            expect(state(s)).not.toBe('sentryPatrol_hostile');
        } finally {
            engine.destroy();
        }
    });
});
