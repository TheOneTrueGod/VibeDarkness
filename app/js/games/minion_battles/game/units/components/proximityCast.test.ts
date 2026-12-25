/**
 * The `proximityCast` component on a real engine: lingering close brings the cast, once per `everySec`; leaving starts
 * the count again; a held unit does not count; the cast goes off beside another one without touching it; saves.
 */
import { afterEach, describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import { getAbility, registerAbilityForTest } from '../../../abilities/AbilityRegistry';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { defineAbility } from '../../../abilities/defineAbility';
import { StunnedBuff } from '../../../buffs/StunnedBuff';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import { GameEngine } from '../../GameEngine';
import { getUnitDefEntry } from '../unit_defs/unitDef';
import { executeUnitAbility } from '../unitAbilityLifecycle';
import { PROXIMITY_CAST_COMPONENT, type ProximityCastTrigger } from './proximityCast';
import { componentSpec } from './unitComponent';

const KEYS = 'test_proximity_keys';
const BIG = 'test_proximity_big';
const BIG_LANDS_SEC = 1.5;
const TRIGGER: ProximityCastTrigger = { id: 'keys', abilityId: KEYS, radiusPx: 104, lingerSec: 0.6, everySec: 2 };
const BOSS_AT = { x: 400, y: 240 };
const CLOSE_X = BOSS_AT.x + 80;
const AWAY_X = BOSS_AT.x + 300;

let landed: string[] = [];

/** One strike round the caster that lands after `windupSec`. Window ids differ per ability (see `proximityCastHooks.ts`). */
function strike(id: string, windowId: string, windupSec: number): void {
    registerAbilityForTest(
        defineAbility({
            id,
            name: id,
            image: '',
            resourceCost: null,
            rechargeTurns: 0,
            prefireTime: windupSec,
            maxUses: 1,
            recoverySeconds: null,
            targets: [],
            abilityTimings: [
                {
                    id: windowId,
                    start: 0,
                    end: windupSec,
                    abilityPhase: AbilityPhase.Windup,
                    behaviour: CastBehaviours.ShapeStrike({
                        damage: 1,
                        shapes: ({ caster }) => [{ kind: 'circle', x: caster.x, y: caster.y, r: 60 }],
                    }).withOnLand(() => { landed.push(id); }),
                },
                { id: `${windowId}_rest`, start: windupSec, end: windupSec + 0.1, abilityPhase: AbilityPhase.Cooldown },
            ],
            getTooltipText: () => [id],
            getRange: () => ({ minRange: 0, maxRange: 1000 }),
        }),
    );
}
strike(KEYS, 'swing', 0.2);
strike(BIG, 'heave', BIG_LANDS_SEC);

const DEF = getUnitDefEntry('target_dummy')!;
const ownComponents = DEF.components;
const engines: GameEngine[] = [];
afterEach(() => {
    DEF.components = ownComponents;
    for (const engine of engines.splice(0)) engine.destroy();
});

/** World times at which the unit started the keys. */
function recordCasts(engine: GameEngine, unitId: string): number[] {
    const times: number[] = [];
    engine.eventBus.on('ability_used', (e) => {
        if (e.unitId === unitId && e.abilityId === KEYS) times.push(engine.gameTime);
    });
    return times;
}

function scene(trigger: Partial<ProximityCastTrigger> = {}) {
    landed = [];
    DEF.components = [componentSpec(PROXIMITY_CAST_COMPONENT, { triggers: [{ ...TRIGGER, ...trigger }] })];
    const engine = buildTinyBattleEngine({ gridW: 24, gridH: 12, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    const boss = placeTargetDummy(engine, BOSS_AT, 'boss');
    const hero = spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, x: CLOSE_X, y: BOSS_AT.y, abilities: [] });
    return { engine, boss, hero, casts: recordCasts(engine, boss.id) };
}

function run(engine: GameEngine, seconds: number): void {
    const until = engine.gameTime + seconds - 1e-6;
    for (let i = 0; engine.gameTime < until; i++) {
        if (i > seconds * 60 * 4 + 60) throw new Error('the battle does not go on');
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
    }
}

describe('proximityCast', () => {
    it('casts once a hero has lingered close, and then once per everySec', () => {
        const { engine, casts } = scene();
        run(engine, 0.5);
        expect(casts).toEqual([]);
        run(engine, 4.6);
        expect(casts).toHaveLength(3);
        expect(casts[0]).toBeCloseTo(0.6, 1);
        expect(casts[1]! - casts[0]!).toBeCloseTo(2, 1);
        expect(casts[2]! - casts[1]!).toBeCloseTo(2, 1);
    });

    it('starts counting again when the hero has left', () => {
        const { engine, hero, casts } = scene();
        run(engine, 0.45);
        hero.x = AWAY_X;
        run(engine, 0.05);
        hero.x = CLOSE_X;
        run(engine, 0.45);
        expect(casts).toEqual([]);
        run(engine, 0.3);
        expect(casts).toHaveLength(1);
    });

    it('does not cast at a hero who keeps out of reach', () => {
        const { engine, hero, casts } = scene();
        hero.x = AWAY_X;
        run(engine, 2);
        expect(casts).toEqual([]);
    });

    it('stands idle while the unit is stunned', () => {
        const { engine, boss, casts } = scene();
        boss.addBuff(new StunnedBuff(1), engine.gameTime, engine.roundNumber);
        run(engine, 1.4);
        expect(casts).toEqual([]);
        run(engine, 0.5);
        expect(casts).toHaveLength(1);
    });

    it('goes off beside another cast, which neither ends nor starts over', () => {
        const { engine, boss, casts } = scene();
        executeUnitAbility(boss, getAbility(BIG)!, [], engine);
        const big = boss.activeAbilities[0]!;
        const { startTime } = big;
        run(engine, 0.7);
        expect(casts).toHaveLength(1);
        expect(boss.activeAbilities.map((a) => a.abilityId).sort()).toEqual([BIG, KEYS]);
        expect(boss.activeAbilities).toContain(big);
        expect(big.startTime).toBe(startTime);
        run(engine, BIG_LANDS_SEC - 0.7 + 0.1);
        expect(landed).toEqual([KEYS, BIG]);
    });

    it('waits for the casts named in notDuring', () => {
        const { engine, boss, casts } = scene({ notDuring: [BIG] });
        executeUnitAbility(boss, getAbility(BIG)!, [], engine);
        run(engine, BIG_LANDS_SEC);
        expect(casts).toEqual([]);
        run(engine, 1);
        expect(casts).toHaveLength(1);
        expect(landed).toEqual([BIG, KEYS]);
    });

    it('keeps its count and its wait through a save', () => {
        const { engine, boss, casts } = scene();
        run(engine, 1);
        expect(casts).toHaveLength(1);
        const json = JSON.parse(JSON.stringify(engine.toJSON()));
        casts.length = 0;
        run(engine, 4);
        const restored = GameEngine.fromJSON(json, TINY_BATTLE_PLAYER_ID, engine.terrainManager, {
            inferMissingOrderPause: false,
        });
        engines.push(restored);
        const restoredCasts = recordCasts(restored, boss.id);
        run(restored, 4);
        expect(casts).toHaveLength(2);
        expect(restoredCasts).toHaveLength(2);
        restoredCasts.forEach((time, i) => expect(time).toBeCloseTo(casts[i]!, 5));
    });
});
