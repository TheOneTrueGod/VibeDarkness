/**
 * The `scriptedBoss` AI on a real engine: steps in order, conditions, steps that cannot be cast, phases, shuffled
 * groups, who a cast is aimed at, and a save in the middle of a script.
 */
import { afterEach, describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import { registerAbilityForTest } from '../../../../abilities/AbilityRegistry';
import { AbilityPhase } from '../../../../abilities/abilityTimings';
import { defineAbility, type AbilityDefInput } from '../../../../abilities/defineAbility';
import { SummoningSicknessBuff } from '../../../../buffs/SummoningSicknessBuff';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../../../testing/runner/SimulationRunner';
import { chainUnit } from '../../../chains/chainOps';
import { GameEngine } from '../../../GameEngine';
import { petStateOf } from '../../components/petComponent';
import type { UnitPhaseDef } from '../../components/phaseDef';
import { createUnitFromSpawnConfig } from '../../index';
import type { Unit } from '../../Unit';
import { getUnitDefEntry } from '../../unit_defs/unitDef';
import { UnitTag, addUnitTag, removeUnitTag } from '../../unitTag';
import { shuffleAttackGroup, type AttackScriptDef, type AttackScriptPhase, type AttackScriptStep } from './attackScript';
import type { ScriptedBossAITreeContext } from './context';

const A = 'test_script_a';
const B = 'test_script_b';
const C = 'test_script_c';
/** Its `canUse` always says no. */
const NEVER = 'test_script_never';
/** Takes a unit as its target. */
const AIMED = 'test_script_aimed';
const CAST_SEC = 0.3;
const STOP_PX = 130;

/** One use and no recovery, so a script that needed uses would stop after one round. */
function probe(id: string, extra: Partial<AbilityDefInput> = {}): void {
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
            ...extra,
        }),
    );
}
for (const id of [A, B, C]) probe(id);
probe(NEVER, { aiSettings: { minRange: 0, maxRange: 1000, canUse: () => false } });
// Out of the range its own AI settings allow: a script does not care.
probe(AIMED, { targets: [{ type: 'unit', label: 'Target' }], aiSettings: { minRange: 0, maxRange: 1 } });

/** Any enemy kind will do; it borrows the script (and phases) for a test. */
const DEF = getUnitDefEntry('dark_wolf')!;
const engines: GameEngine[] = [];
afterEach(() => {
    delete DEF.attackScript;
    delete DEF.phases;
    for (const engine of engines.splice(0)) engine.destroy();
});

interface Cast {
    abilityId: string;
    targetId: string | undefined;
    time: number;
}

function recordCasts(engine: GameEngine, bossId: string): Cast[] {
    const casts: Cast[] = [];
    engine.eventBus.on('ability_used', ({ unitId, abilityId }) => {
        if (unitId !== bossId) return;
        const active = engine.getUnit(bossId)?.activeAbilities.find((a) => a.abilityId === abilityId);
        casts.push({ abilityId, targetId: active?.targets[0]?.unitId, time: engine.gameTime });
    });
    return casts;
}

const BOSS_AT = { x: 200, y: 240 };
const NEAR = { x: 400, y: 240 };
const FAR = { x: 900, y: 240 };

function fight(
    phases: readonly AttackScriptPhase[],
    { heroes: spots = [{ x: 600, y: 240 }], unitPhases }: { heroes?: { x: number; y: number }[]; unitPhases?: UnitPhaseDef[] } = {},
) {
    const script: AttackScriptDef = { stalkStopPx: STOP_PX, phases };
    DEF.attackScript = script;
    if (unitPhases) DEF.phases = unitPhases;
    const engine = buildTinyBattleEngine({ gridW: 30, gridH: 12, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    const heroes = spots.map((at, i) => spawnTinyPlayerUnit(engine, { playerId: `tiny_p${i + 1}`, ...at, abilities: [] }));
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
    return { engine, heroes, boss, casts: recordCasts(engine, boss.id) };
}

/** Let world time pass; the heroes pass whenever the turn based pause asks them for an order. */
function run(engine: GameEngine, seconds: number, each?: () => void): void {
    const until = engine.gameTime + seconds - 1e-6;
    for (let i = 0; engine.gameTime < until; i++) {
        if (i > seconds * 60 * 4 + 60) throw new Error('the battle does not go on');
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
        each?.();
    }
}

/** Put `unit` on a long chain held by `boss`. */
function chainTo(engine: GameEngine, boss: Unit, unit: Unit): void {
    chainUnit(engine, unit, {
        anchorUnitId: boss.id,
        sourceUnitId: boss.id,
        abilityId: A,
        lengthPx: 5000,
        startedAt: engine.gameTime,
        expiresAt: null,
    });
}

const idsOf = (casts: readonly Cast[]) => casts.map((c) => c.abilityId);
const targetsOf = (casts: readonly Cast[]) => casts.map((c) => c.targetId);
const steps = (...ids: string[]): AttackScriptStep[] => ids.map((cast) => ({ cast }));

describe('scriptedBoss plays its script', () => {
    it('in order and over again, one step after the other, standing still while it casts', () => {
        const { engine, boss, heroes, casts } = fight([{ loop: [{ cast: A }, { stalk: 1 }, { cast: B }] }]);
        let castFrom: { x: number; y: number } | null = null;
        run(engine, 4, () => {
            if (boss.activeAbilities.length === 0) {
                castFrom = null;
                return;
            }
            castFrom ??= { x: boss.x, y: boss.y };
            expect({ x: boss.x, y: boss.y }).toEqual(castFrom);
        });
        expect(idsOf(casts).slice(0, 4)).toEqual([A, B, A, B]);
        const wait = casts[1]!.time - casts[0]!.time;
        expect(wait).toBeGreaterThan(CAST_SEC + 1 - 0.05);
        expect(wait).toBeLessThan(CAST_SEC + 1 + 0.15);
        // It walked while it stalked.
        expect(heroes[0]!.x - boss.x).toBeLessThan(heroes[0]!.x - BOSS_AT.x - 100);
    });

    it('stalks up to its stop distance and no closer', () => {
        const { engine, boss, heroes, casts } = fight([{ loop: [{ stalk: 20 }] }]);
        run(engine, 5);
        const gap = Math.hypot(heroes[0]!.x - boss.x, heroes[0]!.y - boss.y);
        expect(gap).toBeLessThanOrEqual(STOP_PX);
        expect(gap).toBeGreaterThan(STOP_PX - 6);
        expect(casts).toEqual([]);
    });

    it('skips a step whose condition does not hold when it comes up', () => {
        const { engine, boss, heroes, casts } = fight([
            { loop: [{ cast: A, onlyIf: 'someoneChained' }, { cast: B, onlyIf: 'nobodyChained' }] },
        ]);
        run(engine, 1);
        expect(casts.length).toBeGreaterThan(1);
        expect(new Set(idsOf(casts))).toEqual(new Set([B]));

        chainTo(engine, boss, heroes[0]!);
        casts.length = 0;
        run(engine, 1);
        expect(casts.length).toBeGreaterThan(1);
        expect(new Set(idsOf(casts))).toEqual(new Set([A]));
    });

    it('goes on with the battle when every step is skipped', () => {
        const { engine, casts } = fight([{ loop: [{ cast: A, onlyIf: 'someoneChained' }] }]);
        run(engine, 1);
        expect(casts).toEqual([]);
    });

    it.each([NEVER, 'test_script_no_such_ability'])('drops a cast that stays impossible (%s) after 2 seconds', (id) => {
        const { engine, casts } = fight([{ loop: steps(id, B) }]);
        run(engine, 2.3);
        expect(idsOf(casts)).toEqual([B]);
        expect(casts[0]!.time).toBeGreaterThan(1.95);
    });

    it('keeps its place while it may not cast at all', () => {
        const { engine, boss, casts } = fight([{ opener: steps(B), loop: steps(A) }]);
        boss.addBuff(new SummoningSicknessBuff(3), engine.gameTime, engine.roundNumber);
        run(engine, 4);
        expect(idsOf(casts).slice(0, 2)).toEqual([B, A]);
        expect(casts[0]!.time).toBeGreaterThan(2.9);
    });

    it('keeps its place while there is nobody to fight', () => {
        const { engine, heroes, casts } = fight([{ opener: steps(B), loop: steps(A) }]);
        addUnitTag(heroes[0]!, UnitTag.Intangible);
        run(engine, 3);
        expect(casts).toEqual([]);
        removeUnitTag(heroes[0]!, UnitTag.Intangible);
        run(engine, 0.5);
        expect(idsOf(casts)).toEqual([B, A]);
    });

    it('goes for a hero who stands on a crystal too', () => {
        const { engine, heroes, casts } = fight([{ loop: steps(A) }]);
        const { col, row } = engine.terrainManager!.grid.worldToGrid(heroes[0]!.x, heroes[0]!.y);
        engine.addSpecialTile({ defId: 'Crystal', id: 'crystal', col, row, hp: 1, maxHp: 1 });
        run(engine, 1);
        expect(heroes[0]!.tags).toContain(UnitTag.ProtectedByCrystal);
        expect(casts.length).toBeGreaterThan(1);
    });

    it('drops the rest of its script on a new phase and starts that one, its opener once', () => {
        const { engine, boss, casts } = fight(
            [{ loop: [{ cast: A }, { stalk: 0.5 }] }, { opener: steps(B), loop: steps(C) }],
            { unitPhases: [{ id: 'late', enterWhen: { kind: 'health_below_percent', threshold: 0.5 } }] },
        );
        run(engine, 2);
        expect(new Set(idsOf(casts))).toEqual(new Set([A]));

        boss.takeDamage(600, null, engine.eventBus);
        casts.length = 0;
        run(engine, 2);
        expect(casts.length).toBeGreaterThan(2);
        expect(idsOf(casts)).toEqual([B, ...casts.slice(1).map(() => C)]);
    });
});

describe('shuffled groups', () => {
    const chunk = (ids: readonly string[]): string[][] =>
        Array.from({ length: Math.floor(ids.length / 3) }, (_, i) => ids.slice(i * 3, i * 3 + 3));

    it('play every step once, never start with the last one, and come out the same for the same seed', () => {
        const play = (): string[] => {
            const { engine, casts } = fight([{ loop: [{ anyOrder: steps(A, B, C) }] }]);
            run(engine, 12);
            return idsOf(casts);
        };
        const first = play();
        const groups = chunk(first);
        expect(groups.length).toBeGreaterThan(8);
        for (const [i, group] of groups.entries()) {
            expect([...group].sort()).toEqual([A, B, C]);
            if (i > 0) expect(group[0]).not.toBe(groups[i - 1]![2]);
        }
        expect(new Set(groups.map(String)).size).toBeGreaterThan(2);
        expect(play()).toEqual(first);
    });

    it('may start with the last one when there is nothing else', () => {
        const zero = () => 0;
        expect(shuffleAttackGroup(steps(A), A, zero)).toEqual(steps(A));
        expect(shuffleAttackGroup([{ stalk: 1 }], A, zero)).toEqual([{ stalk: 1 }]);
        for (const draw of [0, 0x1fffffff, 0x3fffffff]) {
            expect(shuffleAttackGroup(steps(A, B), A, () => draw)).toEqual(steps(B, A));
        }
    });
});

describe('who a cast is aimed at', () => {
    const twoHeroes = (loop: AttackScriptStep[]) => {
        const f = fight([{ loop }], { heroes: [NEAR, FAR] });
        return { ...f, near: f.heroes[0]!, far: f.heroes[1]! };
    };

    it('each enemy in turn by default, whatever its range', () => {
        const { engine, near, far, casts } = twoHeroes(steps(AIMED));
        run(engine, 1.5);
        expect(targetsOf(casts).slice(0, 4)).toEqual([near.id, far.id, near.id, far.id]);
    });

    it('the nearest or the farthest', () => {
        const { engine, near, far, casts } = twoHeroes([{ cast: AIMED, at: 'nearest' }, { cast: AIMED, at: 'farthest' }]);
        run(engine, 1.5);
        expect(targetsOf(casts).slice(0, 4)).toEqual([near.id, far.id, near.id, far.id]);
    });

    it('the chained one or the farthest without a chain, and anybody when there is no such enemy', () => {
        const { engine, boss, near, far, casts } = twoHeroes([
            { cast: AIMED, at: 'chained' },
            { cast: AIMED, at: 'farthestUnchained' },
        ]);
        chainTo(engine, boss, far);
        run(engine, 1);
        expect(targetsOf(casts).slice(0, 2)).toEqual([far.id, near.id]);

        const nobody = twoHeroes([{ cast: AIMED, at: 'chained' }]);
        run(nobody.engine, 1);
        expect(new Set(targetsOf(nobody.casts))).toEqual(new Set([nobody.near.id, nobody.far.id]));
    });

    it('takes turns for each kind of pick on its own', () => {
        const { engine, boss, near, far, casts } = twoHeroes([{ cast: AIMED }, { cast: AIMED, at: 'chained' }]);
        chainTo(engine, boss, near);
        run(engine, 2);
        const inTurn = casts.filter((_, i) => i % 2 === 0);
        expect(targetsOf(inTurn).slice(0, 3)).toEqual([near.id, far.id, near.id]);
    });

    it.each<[string, (unit: Unit, hero: Unit) => void]>([
        ['a structure', (unit) => addUnitTag(unit, UnitTag.Structure)],
        ['an illusion', (unit) => addUnitTag(unit, UnitTag.Clone)],
        ['a pet', (unit, hero) => { petStateOf(unit).ownerUnitId = hero.id; }],
    ])('never %s', (_name, disguise) => {
        const { engine, heroes, casts } = fight([
            { loop: [{ cast: A, onlyIf: 'atLeastTwoEnemies' }, { cast: AIMED, at: 'nearest' }] },
        ]);
        const other = createUnitFromSpawnConfig(
            {
                characterId: 'target_dummy',
                name: 'Other',
                x: 320,
                y: 240,
                teamId: 'player',
                ownerId: 'ai',
                abilities: [],
                unitAITreeId: 'static_test_no_ai',
            },
            engine.eventBus,
            engine,
        );
        disguise(other, heroes[0]!);
        engine.addUnit(other, 'initialGameSpawn');
        run(engine, 1);
        expect(casts.length).toBeGreaterThan(1);
        expect(new Set(targetsOf(casts))).toEqual(new Set([heroes[0]!.id]));
        expect(idsOf(casts)).not.toContain(A);
    });
});

describe('a battle saved in the middle of a script', () => {
    it('plays on exactly as if it had not been', () => {
        const { engine, boss, casts } = fight(
            [{ loop: [{ anyOrder: steps(A, B, C) }, { stalk: 0.5 }, { cast: AIMED }] }],
            { heroes: [NEAR, FAR] },
        );
        run(engine, 2.15);
        expect((boss.aiContext as ScriptedBossAITreeContext).scriptQueue?.length).toBeGreaterThan(0);
        const json = JSON.parse(JSON.stringify(engine.toJSON()));

        casts.length = 0;
        run(engine, 6);
        const restored = GameEngine.fromJSON(json, TINY_BATTLE_PLAYER_ID, engine.terrainManager, {
            inferMissingOrderPause: false,
        });
        engines.push(restored);
        const restoredCasts = recordCasts(restored, boss.id);
        run(restored, 6);

        const played = casts.slice(0, 10).map((c) => [c.abilityId, c.targetId]);
        expect(played).toHaveLength(10);
        expect(restoredCasts.slice(0, 10).map((c) => [c.abilityId, c.targetId])).toEqual(played);
    });
});
