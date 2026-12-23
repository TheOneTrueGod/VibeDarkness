/**
 * The mirror familiar on a full engine tick: the `reflection` and `shoutOnHit` components, plus the def rules that make
 * every hit worth exactly 1 HP.
 */
import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../GameEngine';
import { resetGameObjectIdCounter } from '../../GameObject';
import { FIXED_DT } from '../../gameConstants';
import { setBattleVariable } from '../../battleVariables';
import type { Effect } from '../../effects/Effect';
import { SHOUT_EFFECT_TYPE, type ShoutData } from '../../effect_defs/shoutEffects';
import { Projectile } from '../../projectiles/Projectile';
import type { SerializedGameState } from '../../types';
import { CELL_SIZE, TerrainGrid } from '../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { TerrainType } from '../../../terrain/TerrainType';
import { getAbility } from '../../../abilities/AbilityRegistry';
import { FORKED_BOLT_ABILITY_ID } from '../../../card_defs/14_enemy_court_magician/courtMagicianConstants';
import { ENEMY_FAMILIAR_RAVEN, FAMILIAR_SHOUT_SEQUENCE_VARIABLE } from '../../../constants/enemyConstants';
import { knockbackCtxFromEngine, tryApplyKnockbackByTier } from '../../../crowdControl/knockbackKeywords';
import { tryApplyHardCcStun } from '../../../crowdControl/tryApplyHardCcStun';
import { CircleHitbox } from '../../../hitboxes';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import { createUnitFromSpawnConfig } from '../index';
import type { Unit } from '../Unit';
import { executeUnitAbility } from '../unitAbilityLifecycle';
import { peekReflectionState, reflectionOptionsOf } from './reflection';
import { REFLECTION_SPEED_FACTOR, reflectionGoal } from './reflectionHooks';
import { peekShoutOnHitState } from './shoutOnHit';
import { SHOUT_SPACING_SEC } from './shoutOnHitHooks';

const GRID = 30;
const PLAYER_ID = 'p1';
const ANSWER = [5, 2, 8, 3];

const centre = (cell: number) => (cell + 0.5) * CELL_SIZE;

function setupEngine(rockCells: Array<[number, number]> = [], randomSeed = 1): GameEngine {
    resetGameObjectIdCounter(1);
    const grid = new TerrainGrid(GRID, GRID, CELL_SIZE, TerrainType.Grass);
    for (const [col, row] of rockCells) grid.set(col, row, TerrainType.Rock);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: PLAYER_ID, randomSeed, terrainManager: new TerrainManager(grid), aiControllerId: null });
    engine.setMissionLightConfig(false, 0);
    return engine;
}

/** A raven with no AI, so it only moves by trading places. */
function addRaven(engine: GameEngine, col: number, row: number): Unit {
    const u = createUnitFromSpawnConfig(
        { ...ENEMY_FAMILIAR_RAVEN, x: centre(col), y: centre(row), ownerId: 'ai', unitAITreeId: 'none' },
        engine.eventBus,
        engine,
    );
    engine.addUnit(u, 'initialGameSpawn');
    return u;
}

/** Also needed where no hero takes part: a battle with no living hero is lost and stops ticking. */
function addPlayer(engine: GameEngine, col: number, row: number): Unit {
    const p = createUnitFromSpawnConfig(
        { characterId: 'player', name: 'P', x: centre(col), y: centre(row), teamId: 'player', ownerId: PLAYER_ID, abilities: ['0104'] },
        engine.eventBus,
        engine,
    );
    engine.addUnit(p, 'initialGameSpawn');
    return p;
}

function step(engine: GameEngine, ticks: number, each?: () => void): void {
    for (let i = 0; i < ticks; i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
        each?.();
    }
}

function setAnswer(engine: GameEngine, symbols: readonly number[]): void {
    symbols.forEach((s, i) => setBattleVariable(engine, `${FAMILIAR_SHOUT_SEQUENCE_VARIABLE}_${i}`, s));
}

function reflectionOf(engine: GameEngine, raven: Unit): Unit {
    return engine.getUnit(peekReflectionState(raven)!.unitId!)!;
}

const hit = (engine: GameEngine, unit: Unit, damage = 10) => unit.takeDamage(damage, null, engine.eventBus);
const shoutsOf = (engine: GameEngine): Effect[] => engine.effects.filter((e) => e.effectType === SHOUT_EFFECT_TYPE);
const contentOf = (e: Effect) => (e.effectData as unknown as ShoutData).content;
const symbolOf = (e: Effect) => {
    const content = contentOf(e);
    return content.kind === 'rune' ? content.symbol : null;
};
const pos = (u: { x: number; y: number }) => ({ x: u.x, y: u.y });
const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('familiar raven', () => {
    it('loses exactly 1 HP to a heavy hit', () => {
        const engine = setupEngine();
        const raven = addRaven(engine, 10, 15);
        const before = raven.hp;
        hit(engine, raven, 50);
        expect(raven.hp).toBe(before - 1);
        engine.destroy();
    });

    it('ignores stuns and knockback', () => {
        const engine = setupEngine();
        const raven = addRaven(engine, 10, 15);
        expect(tryApplyHardCcStun(raven, 2, engine).outcome).toBe('absorbed');
        const source = { unitId: 'x', abilityId: 'test' };
        expect(
            tryApplyKnockbackByTier(raven, 3, source, raven.x - 10, raven.y, knockbackCtxFromEngine(engine)).outcome,
        ).toBe('fully_resisted');
        expect(raven.canAct()).toBe(true);
        expect(raven.isInKnockback()).toBe(false);
        engine.destroy();
    });
});

describe('reflection component', () => {
    it('lets attacks and projectiles pass through the reflection but not the owner', () => {
        const engine = setupEngine();
        const raven = addRaven(engine, 8, 15);
        const player = addPlayer(engine, 12, 10);
        step(engine, 1);
        const double = reflectionOf(engine, raven);
        expect(CircleHitbox.getUnitsInHitbox(engine, player, double.x, double.y, 5)).not.toContain(double);
        expect(CircleHitbox.getUnitsInHitbox(engine, player, raven.x, raven.y, 5)).toContain(raven);

        const shootThrough = (target: Unit): Projectile => {
            const shot = new Projectile({
                x: target.x,
                y: target.y - 60,
                velocityX: 0,
                velocityY: 600,
                damage: 50,
                sourceTeamId: 'player',
                sourceUnitId: player.id,
                sourceAbilityId: 'test',
                maxDistance: 1000,
            });
            engine.addProjectile(shot);
            return shot;
        };
        // One after the other: the raven would trade places into the first shot's path.
        const through = shootThrough(double);
        step(engine, 12);
        expect(through.active).toBe(true);
        expect(through.hitUnitIds.size).toBe(0);
        const into = shootThrough(raven);
        step(engine, 12);
        expect(into.hitUnitIds.has(raven.id)).toBe(true);
        expect(raven.hp).toBe(raven.maxHp - 1);
        engine.destroy();
    });

    it('glides to the spot mirrored through the nearest enemy, within its speed', () => {
        const engine = setupEngine();
        const raven = addRaven(engine, 10, 15);
        const player = addPlayer(engine, 13, 15);
        step(engine, 1);
        const double = reflectionOf(engine, raven);
        const maxStep = raven.speed * REFLECTION_SPEED_FACTOR * FIXED_DT + 1e-6;
        let last = pos(double);
        step(engine, 180, () => {
            expect(distance(double, last)).toBeLessThanOrEqual(maxStep);
            last = pos(double);
        });
        expect(distance(double, { x: 2 * player.x - raven.x, y: 2 * player.y - raven.y })).toBeLessThan(1);
        engine.destroy();
    });

    it('stays beside its owner while there is no enemy', () => {
        const engine = setupEngine();
        const raven = addRaven(engine, 10, 15);
        step(engine, 1);
        const double = reflectionOf(engine, raven);
        expect(double.y).toBeCloseTo(raven.y);
        expect(distance(double, raven)).toBeGreaterThan(CELL_SIZE);
        expect(distance(reflectionGoal(raven, reflectionOptionsOf(raven)!, engine), double)).toBeLessThan(1);
        engine.destroy();
    });

    it('never leaves walkable ground, walking round a wall to get there', () => {
        // The wall stands between the spot beside the raven and the mirrored spot.
        const wall: Array<[number, number]> = [12, 13, 14, 15].map((row) => [13, row]);
        const engine = setupEngine(wall);
        const raven = addRaven(engine, 10, 14);
        const player = addPlayer(engine, 15, 14);
        step(engine, 1);
        const double = reflectionOf(engine, raven);
        step(engine, 360, () => expect(engine.terrainManager!.isPassable(double.x, double.y)).toBe(true));
        expect(distance(double, { x: 2 * player.x - raven.x, y: 2 * player.y - raven.y })).toBeLessThan(1);
        engine.destroy();
    });

    it('trades places once and shouts twice when two hits land in one tick', () => {
        const engine = setupEngine();
        setAnswer(engine, ANSWER);
        const raven = addRaven(engine, 10, 15);
        addPlayer(engine, 13, 15);
        step(engine, 180);
        const double = reflectionOf(engine, raven);
        const from = { raven: pos(raven), double: pos(double) };
        hit(engine, raven);
        hit(engine, raven);
        step(engine, 1);
        expect(distance(raven, from.double)).toBeLessThan(1);
        expect(distance(double, from.raven)).toBeLessThan(1);
        expect(shoutsOf(engine)).toHaveLength(2);

        // Nothing more happens without another hit.
        step(engine, 5);
        expect(distance(raven, from.double)).toBeLessThan(1);

        hit(engine, raven);
        step(engine, 1);
        expect(distance(raven, from.raven)).toBeLessThan(1);
        engine.destroy();
    });

    it('starts the same cast at the same target as its owner, once', () => {
        const engine = setupEngine();
        const raven = addRaven(engine, 10, 15);
        const player = addPlayer(engine, 11, 15);
        step(engine, 60);
        const double = reflectionOf(engine, raven);
        expect(double.activeAbilities).toHaveLength(0);
        executeUnitAbility(raven, getAbility(FORKED_BOLT_ABILITY_ID)!, [{ type: 'unit', unitId: player.id }], engine);
        step(engine, 1);
        const joined = double.activeAbilities.find((a) => a.abilityId === FORKED_BOLT_ABILITY_ID)!;
        expect(joined.targets[0]?.unitId).toBe(player.id);
        const { castTick } = joined;
        step(engine, 10);
        expect(double.activeAbilities.map((a) => a.castTick)).toEqual([castTick]);
        engine.destroy();
    });

    it('hovers at its gap and fires two bolts in a V, as does its reflection', () => {
        const engine = setupEngine();
        const raven = createUnitFromSpawnConfig(
            { ...ENEMY_FAMILIAR_RAVEN, x: centre(8), y: centre(15), ownerId: 'ai' },
            engine.eventBus,
            engine,
        );
        engine.addUnit(raven, 'initialGameSpawn');
        const player = addPlayer(engine, 14, 15);
        player.maxHp = player.hp = 9999;
        const shots = new Map<string, Set<Projectile>>();
        step(engine, 480, () => {
            for (const p of engine.projectiles) {
                const from = p.sourceUnitId!;
                shots.set(from, (shots.get(from) ?? new Set()).add(p));
            }
        });
        const gap = distance(raven, player) - raven.radius - player.radius;
        expect(Math.abs(gap - ENEMY_FAMILIAR_RAVEN.aiSettings!.edgeDistance!)).toBeLessThan(8);
        for (const body of [raven, reflectionOf(engine, raven)]) {
            const [a, b] = [...shots.get(body.id)!];
            const turn = Math.atan2(a!.velocityY, a!.velocityX) - Math.atan2(b!.velocityY, b!.velocityX);
            expect(Math.abs(Math.sin(turn))).toBeCloseTo(0.5);
        }
        expect(player.hp).toBeLessThan(player.maxHp);
        engine.destroy();
    });

    it('goes with its own owner while another pair lives on', () => {
        const engine = setupEngine();
        const first = addRaven(engine, 6, 8);
        const second = addRaven(engine, 6, 20);
        addPlayer(engine, 20, 14);
        step(engine, 1);
        const firstDouble = reflectionOf(engine, first);
        const secondDouble = reflectionOf(engine, second);
        expect(firstDouble.id).not.toBe(secondDouble.id);
        while (first.isAlive()) hit(engine, first);
        step(engine, 3);
        expect(firstDouble.isAlive()).toBe(false);
        expect(second.isAlive()).toBe(true);
        expect(secondDouble.isAlive()).toBe(true);
        engine.destroy();
    });
});

describe('shoutOnHit component with the loopSequence provider', () => {
    it('shouts every symbol in loop order, spaced out, whatever the start', () => {
        const starts = new Set<number>();
        for (let seed = 1; seed <= 24; seed++) {
            const engine = setupEngine([], seed * 7919);
            setAnswer(engine, ANSWER);
            const raven = addRaven(engine, 10, 15);
            addPlayer(engine, 20, 15);
            step(engine, 1);
            // The last hit kills it: that shout must survive the raven.
            for (let i = 0; i < ANSWER.length; i++) hit(engine, raven);
            expect(raven.isAlive()).toBe(false);
            step(engine, 1);

            const shouts = shoutsOf(engine);
            const symbols = shouts.map(symbolOf);
            const start = ANSWER.indexOf(symbols[0]!);
            starts.add(start);
            expect(symbols).toEqual(ANSWER.map((_, i) => ANSWER[(start + i) % ANSWER.length]));
            shouts.forEach((e, i) => expect(e.delay ?? 0).toBeCloseTo(i * SHOUT_SPACING_SEC));
            engine.destroy();
        }
        expect(starts.size).toBeGreaterThan(1);
    });

    it('does not count the killing hit twice when the others landed on earlier ticks', () => {
        const engine = setupEngine();
        setAnswer(engine, ANSWER);
        const raven = addRaven(engine, 10, 15);
        addPlayer(engine, 20, 15);
        step(engine, 1);
        const seen = new Set<Effect>();
        for (let i = 0; i < ANSWER.length; i++) {
            hit(engine, raven);
            step(engine, 1, () => shoutsOf(engine).forEach((e) => seen.add(e)));
        }
        step(engine, 3, () => shoutsOf(engine).forEach((e) => seen.add(e)));
        expect([...seen].map(symbolOf).sort()).toEqual([...ANSWER].sort());
        engine.destroy();
    });

    it('screeches when there is no answer', () => {
        const engine = setupEngine();
        const raven = addRaven(engine, 10, 15);
        addPlayer(engine, 20, 15);
        step(engine, 1);
        hit(engine, raven);
        step(engine, 1);
        expect(shoutsOf(engine).map((e) => contentOf(e).kind)).toEqual(['text']);
        engine.destroy();
    });
});

describe('save and restore', () => {
    it('keeps the link, the place in the loop and the pending spacing', () => {
        const engine = setupEngine();
        setAnswer(engine, ANSWER);
        const raven = addRaven(engine, 10, 15);
        addPlayer(engine, 13, 15);
        step(engine, 120);
        hit(engine, raven);
        step(engine, 2);

        const json = JSON.parse(JSON.stringify(engine.toJSON())) as SerializedGameState;
        const restored = GameEngine.fromJSON(json, PLAYER_ID, engine.terrainManager);
        const copy = restored.getUnit(raven.id)!;
        expect(peekReflectionState(copy)).toEqual(peekReflectionState(raven));
        expect(peekShoutOnHitState(copy)).toEqual(peekShoutOnHitState(raven));

        const nextShout = (e: GameEngine, unit: Unit): Effect => {
            const before = new Set(shoutsOf(e));
            hit(e, unit);
            step(e, 1);
            const added = shoutsOf(e).filter((s) => !before.has(s));
            expect(added).toHaveLength(1);
            return added[0]!;
        };
        const original = nextShout(engine, raven);
        const replayed = nextShout(restored, copy);
        expect(symbolOf(replayed)).toBe(symbolOf(original));
        expect(replayed.delay).toBeCloseTo(original.delay!);
        // The restored pair traded places like the original one, and no second reflection appeared.
        expect(pos(copy)).toEqual(pos(raven));
        expect(pos(reflectionOf(restored, copy))).toEqual(pos(reflectionOf(engine, raven)));
        expect(restored.units).toHaveLength(engine.units.length);
        engine.destroy();
        restored.destroy();
    });

    it('writes nothing for components that have not been used', () => {
        const engine = setupEngine();
        const raven = addRaven(engine, 10, 15);
        const keys = Object.keys(raven.toJSON());
        expect(keys.filter((k) => k.startsWith('reflection') || k.startsWith('shout'))).toEqual([]);
        engine.destroy();
    });
});
