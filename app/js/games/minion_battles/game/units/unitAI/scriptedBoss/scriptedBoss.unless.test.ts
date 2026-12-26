/**
 * `unlessVariable` of an attack script on a real engine: a cast is passed over while a battle variable is set, comes
 * back afterwards, and nothing else about the script changes.
 */
import { afterEach, describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import { registerAbilityForTest } from '../../../../abilities/AbilityRegistry';
import { AbilityPhase } from '../../../../abilities/abilityTimings';
import { defineAbility } from '../../../../abilities/defineAbility';
import { SummoningSicknessBuff } from '../../../../buffs/SummoningSicknessBuff';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../../../testing/runner/SimulationRunner';
import { setBattleVariable } from '../../../battleVariables';
import { GameEngine } from '../../../GameEngine';
import { createUnitFromSpawnConfig } from '../../index';
import { getUnitDefEntry } from '../../unit_defs/unitDef';
import type { AttackScriptPhase, AttackScriptStep } from './attackScript';
import type { ScriptedBossAITreeContext } from './context';

const A = 'test_unless_a';
const B = 'test_unless_b';
const HOLD = 'test_unless_hold';
const CAST_SEC = 0.3;
const STOP_PX = 130;

for (const id of [A, B]) {
    registerAbilityForTest(
        defineAbility({
            id,
            name: id,
            image: '',
            resourceCost: null,
            rechargeTurns: 0,
            prefireTime: 0.2,
            maxUses: 1,
            recoverySeconds: null,
            targets: [],
            abilityTimings: [
                { id: 'windup', start: 0, end: 0.2, abilityPhase: AbilityPhase.Windup },
                { id: 'cooldown', start: 0.2, end: CAST_SEC, abilityPhase: AbilityPhase.Cooldown },
            ],
            getTooltipText: () => [id],
            getRange: () => ({ minRange: 0, maxRange: 1000 }),
        }),
    );
}

/** Any enemy kind will do; it borrows the script for a test. */
const DEF = getUnitDefEntry('dark_wolf')!;
const engines: GameEngine[] = [];
afterEach(() => {
    delete DEF.attackScript;
    for (const engine of engines.splice(0)) engine.destroy();
});

const a: AttackScriptStep = { cast: A, unlessVariable: HOLD };
const b: AttackScriptStep = { cast: B };

interface Cast {
    abilityId: string;
    time: number;
}

function recordCasts(engine: GameEngine, bossId: string): Cast[] {
    const casts: Cast[] = [];
    engine.eventBus.on('ability_used', ({ unitId, abilityId }) => {
        if (unitId === bossId) casts.push({ abilityId, time: engine.gameTime });
    });
    return casts;
}

function fight(phase: AttackScriptPhase) {
    DEF.attackScript = { stalkStopPx: STOP_PX, phases: [phase] };
    const engine = buildTinyBattleEngine({ gridW: 30, gridH: 12, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    const hero = spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, x: 600, y: 240, abilities: [] });
    const boss = createUnitFromSpawnConfig(
        {
            characterId: 'dark_wolf',
            name: 'Boss',
            hp: 1000,
            x: 200,
            y: 240,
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
function run(engine: GameEngine, seconds: number, each?: () => void): void {
    const until = engine.gameTime + seconds - 1e-6;
    for (let i = 0; engine.gameTime < until; i++) {
        if (i > seconds * 60 * 4 + 60) throw new Error('the battle does not go on');
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
        each?.();
    }
}

const idsOf = (casts: readonly Cast[]): string[] => casts.map((c) => c.abilityId);

describe('a cast with `unlessVariable`', () => {
    it('is passed over while the variable is set, and played again after', () => {
        const { engine, casts } = fight({ loop: [a, b] });
        setBattleVariable(engine, HOLD, 1);
        run(engine, 2);
        expect(casts.length).toBeGreaterThan(3);
        expect(new Set(idsOf(casts))).toEqual(new Set([B]));

        setBattleVariable(engine, HOLD, 0);
        casts.length = 0;
        run(engine, 2);
        expect(idsOf(casts)).toContain(A);
        expect(idsOf(casts)).toContain(B);
    });

    it('is given up when the variable is set while it waits to be cast', () => {
        const { engine, boss, casts } = fight({ loop: [a, b] });
        boss.addBuff(new SummoningSicknessBuff(1), engine.gameTime, engine.roundNumber);
        run(engine, 0.5);
        expect((boss.aiContext as ScriptedBossAITreeContext).scriptQueue?.[0]).toEqual(a);
        setBattleVariable(engine, HOLD, 1);
        run(engine, 1);
        expect(idsOf(casts)[0]).toBe(B);
        expect(idsOf(casts)).not.toContain(A);
    });

    it('does not stop a cast that has begun', () => {
        const { engine, boss, casts } = fight({ loop: [a, { stalk: 5 }] });
        run(engine, 0.1);
        expect(idsOf(casts)).toEqual([A]);
        setBattleVariable(engine, HOLD, 1);
        run(engine, 0.05);
        expect(boss.activeAbilities.map((active) => active.abilityId)).toEqual([A]);
    });

    it('is passed over inside a shuffled group too', () => {
        const { engine, casts } = fight({ loop: [{ anyOrder: [a, b] }] });
        setBattleVariable(engine, HOLD, 1);
        run(engine, 2);
        expect(casts.length).toBeGreaterThan(3);
        expect(new Set(idsOf(casts))).toEqual(new Set([B]));
    });

    it('leaves him walking after the enemy when there is nothing else in the loop', () => {
        const { engine, hero, boss, casts } = fight({ loop: [a] });
        setBattleVariable(engine, HOLD, 1);
        const from = boss.x;
        run(engine, 1, () => {
            // Nothing piles up from turn to turn.
            expect((boss.aiContext as ScriptedBossAITreeContext).scriptQueue ?? []).toHaveLength(0);
        });
        expect(casts).toEqual([]);
        expect(boss.x).toBeGreaterThan(from);
        run(engine, 5);
        expect(hero.x - boss.x).toBeLessThanOrEqual(STOP_PX);

        setBattleVariable(engine, HOLD, 0);
        run(engine, 0.5);
        expect(idsOf(casts)).toContain(A);
    });

    it('changes nothing while the variable is not set', () => {
        const play = (first: AttackScriptStep): Cast[] => {
            const { engine, casts } = fight({ loop: [first, { stalk: 0.5 }, b] });
            run(engine, 4);
            return casts;
        };
        const plain = play({ cast: A });
        expect(plain.length).toBeGreaterThan(4);
        expect(play(a)).toEqual(plain);
    });

    it('is still passed over after the battle is restored', () => {
        const { engine, boss } = fight({ loop: [a, b] });
        setBattleVariable(engine, HOLD, 1);
        run(engine, 1);
        const json = JSON.parse(JSON.stringify(engine.toJSON()));
        const restored = GameEngine.fromJSON(json, TINY_BATTLE_PLAYER_ID, engine.terrainManager, { inferMissingOrderPause: false });
        engines.push(restored);
        const casts = recordCasts(restored, boss.id);
        run(restored, 2);
        expect(new Set(idsOf(casts))).toEqual(new Set([B]));

        setBattleVariable(restored, HOLD, 0);
        run(restored, 1);
        expect(idsOf(casts)).toContain(A);
    });
});

describe('a walk with `untilSeenPx`', () => {
    it('ends when an enemy in sight is that close, or when its time is up', () => {
        const near = fight({ opener: [{ stalk: 20, untilSeenPx: 300 }], loop: [b, { stalk: 5 }] });
        let gap: number | undefined;
        run(near.engine, 3, () => {
            if (near.casts.length > 0) gap ??= near.hero.x - near.boss.x;
        });
        expect(gap).toBeLessThanOrEqual(301);
        expect(gap).toBeGreaterThan(280);

        const late = fight({ opener: [{ stalk: 0.5, untilSeenPx: 10 }], loop: [b, { stalk: 5 }] });
        run(late.engine, 1);
        expect(idsOf(late.casts)).toEqual([B]);
        expect(late.casts[0]!.time).toBeGreaterThan(0.45);
    });
});
