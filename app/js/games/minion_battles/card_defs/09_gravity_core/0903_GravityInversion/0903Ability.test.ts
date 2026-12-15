import { describe, expect, it, vi } from 'vitest';
import { getWindupMovementMultiplier } from '../../../abilities/windupMovement';
import { isAbilityTimingInterval } from '../../../abilities/abilityTimings';
import { EventBus } from '../../../game/EventBus';
import { Unit } from '../../../game/units/Unit';
import type { EngineContext } from '../../../game/EngineContext';
import { executeUnitAbility } from '../../../game/units/unitAbilityLifecycle';
import { tickUnitActiveAbilities } from '../../../game/units/unitAbilityTick';
import { updateUnit } from '../../../game/units/unitMovementTick';
import { LIFTED_BUFF_TYPE } from '../../../buffs/LiftedBuff';
import { STUNNED_BUFF_TYPE } from '../../../buffs/StunnedBuff';
import { UnitTag } from '../../../game/units/unitTag';
import { Gravity } from '../../../resources/Gravity';
import {
    GRAVITY_CAST_MOVE_MULT,
    GRAVITY_INVERSION_AOE_RADIUS,
    GRAVITY_INVERSION_GRAVITY_COST,
    GRAVITY_INVERSION_LANDING_STUN_SECONDS,
    GRAVITY_INVERSION_LIFT_DURATION,
    GRAVITY_INVERSION_MAX_TARGETS,
    GRAVITY_INVERSION_PREFIRE_TIME,
    GRAVITY_INVERSION_SLAM_DAMAGE,
} from '../gravityConstants';
import { GravityInversionAbility } from './0903Ability';
import { isSelectTargetDef } from '../../../abilities/timingTargetDef';
import { resetGameObjectIdCounter } from '../../../game/GameObject';
import { findPreviewDeferredSelectLabel } from '../../../game/interaction/selectTargetLookahead';
import { buildTinyBattleEngine, placePlayerAndDummy, TINY_BATTLE_PLAYER_ID } from '../../../testing/harness/buildTinyBattleEngine';

const CARD_ID = GravityInversionAbility.id;
const TARGET = { x: 100, y: 100 };
const TICK_DT = 0.01;

function makeCaster(initialGravity: number): Unit {
    const unit = new Unit({
        id: 'caster',
        x: 50,
        y: 100,
        hp: 100,
        maxHp: 100,
        speed: 100,
        teamId: 'player',
        ownerId: 'p1',
        characterId: 'player',
        name: 'Caster',
        abilities: [CARD_ID],
    });
    unit.abilityRuntime[CARD_ID] = {
        currentUses: 1,
        maxUses: 1,
        recoveryChargesByType: {},
        active: true,
        replacedAbilityId: null,
    };
    const gravity = new Gravity();
    gravity.add(initialGravity);
    gravity.attach(unit, new EventBus());
    unit.resources.push(gravity);
    return unit;
}

function makeEnemy(id: string, x: number, y: number, overrides: Partial<ConstructorParameters<typeof Unit>[0]> = {}): Unit {
    return new Unit({
        id,
        x,
        y,
        hp: 100,
        maxHp: 100,
        speed: 100,
        teamId: 'enemy',
        ownerId: 'ai',
        characterId: 'dark_wolf',
        name: id,
        ...overrides,
    });
}

function makeEngine(units: Unit[]): EngineContext {
    const eventBus = new EventBus();
    return {
        gameTime: 0,
        gameTick: 0,
        roundNumber: 1,
        eventBus,
        units,
        getUnit: (id: string) => units.find((u) => u.id === id),
        trackAbilityUse: vi.fn(),
        addEffectEmitter: vi.fn(),
        addEffect: vi.fn(),
        interruptUnitAndRefundAbilities: vi.fn(),
    } as unknown as EngineContext;
}

function advanceSimulation(
    units: Unit[],
    engine: EngineContext,
    totalSeconds: number,
    abilityTickUnits: Unit[] = units,
): void {
    const steps = Math.ceil(totalSeconds / TICK_DT);
    for (let i = 0; i < steps; i++) {
        engine.gameTime += TICK_DT;
        for (const unit of abilityTickUnits) {
            tickUnitActiveAbilities(unit, TICK_DT, engine, vi.fn());
        }
        for (const unit of units) {
            updateUnit(unit, TICK_DT, engine);
        }
    }
}

describe('GravityInversionAbility', () => {
    it('slows the caster until the cast ends', () => {
        const end = Math.max(...GravityInversionAbility.abilityTimings.filter(isAbilityTimingInterval).map((t) => t.end));
        expect(getWindupMovementMultiplier(GravityInversionAbility, 0)).toBe(GRAVITY_CAST_MOVE_MULT);
        expect(getWindupMovementMultiplier(GravityInversionAbility, end - 0.001)).toBe(GRAVITY_CAST_MOVE_MULT);
        expect(getWindupMovementMultiplier(GravityInversionAbility, end)).toBe(1);
    });

    it('is named Lift', () => {
        expect(GravityInversionAbility.name).toBe('Lift');
    });

    it('costs 4 gravity and reaches only as far as its circle around the caster', () => {
        expect(GravityInversionAbility.resourceCost).toEqual({ resourceId: 'gravity', amount: GRAVITY_INVERSION_GRAVITY_COST });
        expect(GRAVITY_INVERSION_GRAVITY_COST).toBe(4);
        expect(GRAVITY_INVERSION_AOE_RADIUS).toBeCloseTo(45 * 1.3 * 1.3 + 40, 10);
        expect(GravityInversionAbility.abilityModes).toBeUndefined();
        const caster = makeCaster(100);
        expect(GravityInversionAbility.getRange!(caster)).toEqual({ minRange: 0, maxRange: GRAVITY_INVERSION_AOE_RADIUS });
    });

    it('confirms its targets after the windup, centred on the caster', () => {
        const active = GravityInversionAbility.abilityTimings.find((t) => isAbilityTimingInterval(t) && t.id === 'active');
        if (!active || !isAbilityTimingInterval(active) || !active.targetDef || !isSelectTargetDef(active.targetDef)) {
            throw new Error('Lift active select is missing');
        }
        expect(active.start).toBe(GRAVITY_INVERSION_PREFIRE_TIME);
        expect(active.targetDef.confirmAtCaster).toBe(true);
        expect(active.targetDef.hitbox.maxRange).toBe(GRAVITY_INVERSION_AOE_RADIUS);
    });

    it('lifts the enemies around the caster wherever the pick points, and none outside the circle', () => {
        const caster = makeCaster(100);
        const beside = makeEnemy('beside', caster.x - 40, caster.y);
        const atPick = makeEnemy('at_pick', caster.x + 150, caster.y);
        const engine = makeEngine([caster, beside, atPick]);

        executeUnitAbility(
            caster,
            GravityInversionAbility,
            [{ type: 'pixel', position: { x: atPick.x, y: atPick.y } }],
            engine,
        );
        advanceSimulation([caster, beside, atPick], engine, GRAVITY_INVERSION_PREFIRE_TIME + 0.05, [caster]);

        expect(beside.hasBuff(LIFTED_BUFF_TYPE)).toBe(true);
        expect(atPick.hasBuff(LIFTED_BUFF_TYPE)).toBe(false);
    });

    it('playahead runs the windup, then pauses to confirm the targets', () => {
        resetGameObjectIdCounter(1);
        const engine = buildTinyBattleEngine({ gridW: 12, gridH: 12, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
        const y = 6 * 32 + 16;
        const { player, dummy } = placePlayerAndDummy(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            playerWorld: { x: 150, y },
            dummyWorld: { x: 190, y },
            abilities: [CARD_ID],
        });
        const gravity = new Gravity();
        player.attachResource(gravity, engine.eventBus);
        gravity.add(GRAVITY_INVERSION_GRAVITY_COST + 2);
        // No pick is collected before the cast starts.
        expect(findPreviewDeferredSelectLabel(GravityInversionAbility, player, engine)).toBeNull();

        // A preview order (`targetsByLabel: {}`) with nothing picked yet, as ITS sends it.
        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: CARD_ID,
            targets: [],
            targetsByLabel: {},
            endTurn: true,
        });
        let paused = false;
        for (let i = 0; i < 90 && !paused; i++) {
            engine.stepSimulationFixedTicks(1);
            paused = engine.waitingForTargetInput !== null;
        }
        expect(paused).toBe(true);
        expect(engine.waitingForTargetInput!.label).toBe('Target');
        const cast = player.activeAbilities.find((a) => a.abilityId === CARD_ID)!;
        // The whole windup has played out, and nothing is lifted yet.
        expect(engine.gameTime - cast.startTime).toBeGreaterThanOrEqual(GRAVITY_INVERSION_PREFIRE_TIME - 1e-9);
        expect(dummy.hasBuff(LIFTED_BUFF_TYPE)).toBe(false);
        engine.destroy();
    });

    it('lifted enemy cannot act for 1.5s then takes slam damage', () => {
        const caster = makeCaster(100);
        const enemy = makeEnemy('enemy', 100, 100);
        const engine = makeEngine([caster, enemy]);

        executeUnitAbility(
            caster,
            GravityInversionAbility,
            [{ type: 'pixel', position: { ...TARGET } }],
            engine,
        );

        advanceSimulation([caster, enemy], engine, GRAVITY_INVERSION_PREFIRE_TIME + 0.05, [caster]);
        expect(enemy.hasBuff(LIFTED_BUFF_TYPE)).toBe(true);
        expect(enemy.canAct()).toBe(false);

        advanceSimulation([caster, enemy], engine, GRAVITY_INVERSION_LIFT_DURATION, [caster, enemy]);

        expect(enemy.hasBuff(LIFTED_BUFF_TYPE)).toBe(false);
        expect(enemy.hp).toBe(100 - GRAVITY_INVERSION_SLAM_DAMAGE);
    });

    it('lands the enemy where it hangs, then stuns it for the landing stun', () => {
        const caster = makeCaster(100);
        const enemy = makeEnemy('enemy', 100, 100);
        const engine = makeEngine([caster, enemy]);

        executeUnitAbility(
            caster,
            GravityInversionAbility,
            [{ type: 'pixel', position: { ...TARGET } }],
            engine,
        );

        advanceSimulation(
            [caster, enemy],
            engine,
            GRAVITY_INVERSION_PREFIRE_TIME + GRAVITY_INVERSION_LIFT_DURATION + 0.1,
            [caster, enemy],
        );

        expect(enemy.hp).toBe(100 - GRAVITY_INVERSION_SLAM_DAMAGE);
        expect(enemy.x).toBeCloseTo(100, 1);
        expect(enemy.y).toBeCloseTo(100, 1);
        expect(enemy.hasBuff(STUNNED_BUFF_TYPE)).toBe(true);
        expect(enemy.canAct()).toBe(false);

        advanceSimulation([caster, enemy], engine, GRAVITY_INVERSION_LANDING_STUN_SECONDS + 0.1, [caster, enemy]);
        expect(enemy.hasBuff(STUNNED_BUFF_TYPE)).toBe(false);
        expect(enemy.canAct()).toBe(true);
    });

    it('a structure in the circle is not lifted or stunned', () => {
        const caster = makeCaster(100);
        const nest = makeEnemy('nest', 100, 100);
        nest.tags = [UnitTag.Structure];
        const engine = makeEngine([caster, nest]);
        executeUnitAbility(caster, GravityInversionAbility, [{ type: 'pixel', position: { ...TARGET } }], engine);
        advanceSimulation([caster, nest], engine, GRAVITY_INVERSION_PREFIRE_TIME + GRAVITY_INVERSION_LIFT_DURATION + 0.2, [caster, nest]);
        expect(nest.hasBuff(LIFTED_BUFF_TYPE)).toBe(false);
        expect(nest.hasBuff(STUNNED_BUFF_TYPE)).toBe(false);
    });

    it(`lifts at most ${GRAVITY_INVERSION_MAX_TARGETS} enemies in the AoE`, () => {
        const caster = makeCaster(100);
        const enemies = Array.from({ length: 7 }, (_, i) =>
            makeEnemy(`enemy_${i}`, 100 + i * 2, 100),
        );
        const engine = makeEngine([caster, ...enemies]);

        executeUnitAbility(
            caster,
            GravityInversionAbility,
            [{ type: 'pixel', position: { ...TARGET } }],
            engine,
        );

        advanceSimulation([caster, ...enemies], engine, GRAVITY_INVERSION_PREFIRE_TIME + 0.05, [caster]);

        const lifted = enemies.filter((e) => e.hasBuff(LIFTED_BUFF_TYPE));
        expect(lifted).toHaveLength(GRAVITY_INVERSION_MAX_TARGETS);
    });

    it('strict priority fill drops a committed enemy that left the AoE', () => {
        const caster = makeCaster(100);
        const leaver = makeEnemy('leaver', 200, 100);
        const stayer = makeEnemy('stayer', 100, 100);
        const newcomer = makeEnemy('newcomer', 110, 100);
        const engine = makeEngine([caster, leaver, stayer, newcomer]);

        executeUnitAbility(
            caster,
            GravityInversionAbility,
            [
                { type: 'unit', unitId: 'leaver', lockRole: 'primary' },
                { type: 'unit', unitId: 'stayer', lockRole: 'primary' },
                { type: 'pixel', position: { ...TARGET } },
            ],
            engine,
        );

        advanceSimulation(
            [caster, leaver, stayer, newcomer],
            engine,
            GRAVITY_INVERSION_PREFIRE_TIME + 0.05,
            [caster],
        );

        expect(leaver.hasBuff(LIFTED_BUFF_TYPE)).toBe(false);
        expect(stayer.hasBuff(LIFTED_BUFF_TYPE)).toBe(true);
        expect(newcomer.hasBuff(LIFTED_BUFF_TYPE)).toBe(true);
    });

    it('a CC-armoured boss absorbs the lift attempt', () => {
        const caster = makeCaster(100);
        const boss = makeEnemy('boss', 100, 100, { characterId: 'alpha_wolf' });
        boss.ccArmour.hardFloor = 2;
        boss.ccArmour.bonusHard = 0;
        const engine = makeEngine([caster, boss]);

        executeUnitAbility(
            caster,
            GravityInversionAbility,
            [{ type: 'pixel', position: { ...TARGET } }],
            engine,
        );

        advanceSimulation([caster, boss], engine, GRAVITY_INVERSION_PREFIRE_TIME + 0.05, [caster]);

        expect(boss.hasBuff(LIFTED_BUFF_TYPE)).toBe(false);
        expect(boss.ccArmour.hardConsumed).toBe(1);
        expect(boss.hp).toBe(100);
        expect(boss.hasBuff(STUNNED_BUFF_TYPE)).toBe(false);
    });
});
