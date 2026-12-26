/**
 * A scripted boss that stands guard (`AttackScriptDef.guard`): what wakes him, that he stays awake, and a save while
 * asleep or awake.
 */
import { afterEach, describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import { registerAbilityForTest } from '../../../../abilities/AbilityRegistry';
import { AbilityPhase } from '../../../../abilities/abilityTimings';
import { defineAbility } from '../../../../abilities/defineAbility';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../../../testing/runner/SimulationRunner';
import { TerrainType } from '../../../../terrain/TerrainType';
import { chainUnit } from '../../../chains/chainOps';
import { GameEngine } from '../../../GameEngine';
import { createUnitFromSpawnConfig } from '../../index';
import type { Unit } from '../../Unit';
import { getUnitDefEntry } from '../../unit_defs/unitDef';
import type { AttackScriptDef } from './attackScript';
import type { ScriptedBossAITreeContext } from './context';

const PROBE = 'test_guard_probe';
const NOTICE_PX = 300;

registerAbilityForTest(
    defineAbility({
        id: PROBE,
        name: PROBE,
        image: '',
        resourceCost: null,
        rechargeTurns: 0,
        prefireTime: 0.2,
        maxUses: 1,
        recoverySeconds: null,
        targets: [],
        abilityTimings: [
            { id: 'windup', start: 0, end: 0.2, abilityPhase: AbilityPhase.Windup },
            { id: 'cooldown', start: 0.2, end: 0.3, abilityPhase: AbilityPhase.Cooldown },
        ],
        getTooltipText: () => [PROBE],
        getRange: () => ({ minRange: 0, maxRange: 1000 }),
    }),
);

/** Any enemy kind will do; it borrows the script for a test. */
const DEF = getUnitDefEntry('dark_wolf')!;
const engines: GameEngine[] = [];
afterEach(() => {
    delete DEF.attackScript;
    for (const engine of engines.splice(0)) engine.destroy();
});

const BOSS_AT = { x: 200, y: 240 };
const IN_SIGHT = { x: 400, y: 240 };
const OUT_OF_RANGE = { x: 900, y: 240 };
/** A grid column between `BOSS_AT` and `IN_SIGHT`. */
const WALL_COL = 7;

function recordCasts(engine: GameEngine, bossId: string): string[] {
    const casts: string[] = [];
    engine.eventBus.on('ability_used', ({ unitId, abilityId }) => {
        if (unitId === bossId) casts.push(abilityId);
    });
    return casts;
}

function fight(heroAt: { x: number; y: number }, { guard = true, wall = false } = {}) {
    const script: AttackScriptDef = {
        stalkStopPx: 130,
        phases: [{ loop: [{ cast: PROBE }, { stalk: 0.5 }] }],
        ...(guard ? { guard: { noticePx: NOTICE_PX } } : {}),
    };
    DEF.attackScript = script;
    const engine = buildTinyBattleEngine({ gridW: 30, gridH: 12, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    if (wall) {
        // Sight reads the map as it was built (`TerrainGrid`), so the wall has to be part of it.
        for (let row = 0; row < 12; row++) engine.terrainManager!.grid.set(WALL_COL, row, TerrainType.Rock);
    }
    const hero = spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, ...heroAt, abilities: [] });
    const boss = createUnitFromSpawnConfig(
        {
            characterId: 'dark_wolf',
            name: 'Boss',
            hp: 1000,
            ...BOSS_AT,
            teamId: 'enemy',
            ownerId: 'ai',
            abilities: [],
            unitAITreeId: 'scriptedBoss',
        },
        engine.eventBus,
        engine,
    );
    engine.addUnit(boss, 'initialGameSpawn');
    return { engine, hero, boss, casts: recordCasts(engine, boss.id) };
}

/** Let world time pass; the hero passes whenever the turn based pause asks for an order. */
function run(engine: GameEngine, seconds: number): void {
    const until = engine.gameTime + seconds - 1e-6;
    for (let i = 0; engine.gameTime < until; i++) {
        if (i > seconds * 60 * 4 + 60) throw new Error('the battle does not go on');
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
    }
}

const awake = (boss: Unit): boolean => (boss.aiContext as ScriptedBossAITreeContext).scriptAwake === true;

function expectAsleep(boss: Unit, casts: readonly string[]): void {
    expect(awake(boss)).toBe(false);
    expect(casts).toEqual([]);
    expect({ x: boss.x, y: boss.y }).toEqual(BOSS_AT);
}

function restore(engine: GameEngine, bossId: string) {
    const json = JSON.parse(JSON.stringify(engine.toJSON()));
    const restored = GameEngine.fromJSON(json, TINY_BATTLE_PLAYER_ID, engine.terrainManager!, {
        inferMissingOrderPause: false,
    });
    engines.push(restored);
    return { engine: restored, boss: restored.getUnit(bossId)!, casts: recordCasts(restored, bossId) };
}

describe('a scripted boss standing guard', () => {
    it('stands, casting nothing, while nobody is within notice range', () => {
        const { engine, boss, casts } = fight(OUT_OF_RANGE);
        run(engine, 3);
        expectAsleep(boss, casts);
    });

    it('does not notice an enemy behind a wall', () => {
        const { engine, boss, casts } = fight(IN_SIGHT, { wall: true });
        run(engine, 3);
        expectAsleep(boss, casts);
    });

    it('wakes for an enemy it can see within range', () => {
        const { engine, boss, casts } = fight(IN_SIGHT);
        run(engine, 1);
        expect(awake(boss)).toBe(true);
        expect(casts.length).toBeGreaterThan(0);
    });

    it('wakes when hurt from afar', () => {
        const { engine, boss, casts } = fight(OUT_OF_RANGE);
        run(engine, 1);
        boss.takeDamage(10, null, engine.eventBus);
        run(engine, 1);
        expect(awake(boss)).toBe(true);
        expect(casts.length).toBeGreaterThan(0);
    });

    it('wakes when an enemy gets a chain on it', () => {
        const { engine, hero, boss, casts } = fight(OUT_OF_RANGE);
        chainUnit(engine, boss, {
            anchorUnitId: hero.id,
            sourceUnitId: hero.id,
            abilityId: PROBE,
            lengthPx: 5000,
            startedAt: engine.gameTime,
            expiresAt: null,
        });
        run(engine, 1);
        expect(awake(boss)).toBe(true);
        expect(casts.length).toBeGreaterThan(0);
    });

    it('stays awake when the enemy leaves', () => {
        const { engine, hero, boss, casts } = fight(IN_SIGHT);
        run(engine, 0.5);
        hero.x = OUT_OF_RANGE.x + 200;
        casts.length = 0;
        run(engine, 2);
        expect(awake(boss)).toBe(true);
        expect(casts.length).toBeGreaterThan(1);
    });

    it('starts at once without a guard', () => {
        const { engine, boss, casts } = fight(OUT_OF_RANGE, { guard: false });
        run(engine, 0.5);
        expect(casts).toEqual([PROBE]);
        expect(awake(boss)).toBe(false);
    });
});

describe('a battle saved while a boss stands guard', () => {
    it('restores him asleep, and he can still be woken', () => {
        const f = fight(OUT_OF_RANGE);
        run(f.engine, 1);
        const restored = restore(f.engine, f.boss.id);
        run(restored.engine, 2);
        expectAsleep(restored.boss, restored.casts);

        restored.boss.takeDamage(10, null, restored.engine.eventBus);
        run(restored.engine, 1);
        expect(restored.casts.length).toBeGreaterThan(0);
    });

    it('restores him awake, though nobody is in range any more', () => {
        const f = fight(IN_SIGHT);
        run(f.engine, 0.5);
        f.hero.x = OUT_OF_RANGE.x + 200;
        const restored = restore(f.engine, f.boss.id);
        run(restored.engine, 2);
        expect(awake(restored.boss)).toBe(true);
        expect(restored.casts.length).toBeGreaterThan(1);
    });
});
