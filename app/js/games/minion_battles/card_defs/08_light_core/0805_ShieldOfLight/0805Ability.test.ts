import { describe, expect, it, vi } from 'vitest';
import { isAbilityTimingInterval } from '../../../abilities/abilityTimings';
import { CORE_ITEM_IDS } from '../../../character_defs/items';
import type { GameEngine } from '../../../game/GameEngine';
import { FIXED_DT } from '../../../game/gameConstants';
import { Projectile } from '../../../game/projectiles/Projectile';
import type { ResolvedTarget } from '../../../game/types';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import {
    buildTinyBattleEngine,
    placePlayerFromLoadout,
    placeTargetDummy,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';
import { LIGHT_NODE_CORE, LIGHT_NODE_SHIELD_OF_LIGHT, LIGHT_TREE_ID } from '../../../../../researchTrees/trees/light';
import { LIGHT_BLAST_ABILITY_ID } from '../0801_LightBlast/0801Constants';
import { EventBus } from '../../../game/EventBus';
import { Unit } from '../../../game/units/Unit';
import type { EngineContext } from '../../../game/EngineContext';
import { executeUnitAbility } from '../../../game/units/unitAbilityLifecycle';
import { tickUnitActiveAbilities } from '../../../game/units/unitAbilityTick';
import { updateUnit } from '../../../game/units/unitMovementTick';
import { DEFAULT_UNIT_RADIUS } from '../../../game/units/unit_defs/unitConstants';
import { getAbilityDisabledReason } from '../../../ui/components/abilityDisabledReason';
import { getAbilityResourceCosts } from '../../../abilities/Ability';
import { SHIELD_BUFF_TYPE, shieldHoldThenDrain, type ShieldBuff } from '../../../buffs/ShieldBuff';
import { Light } from '../../../resources/Light';
import type { TeamId } from '../../../game/teams';
import { ROUND_DURATION } from '../../../game/gameConstants';
import {
    LIGHT_SHIELD_BLOCK_DURATION,
    LIGHT_SHIELD_BLOCK_INTERRUPT_AT,
    LIGHT_SHIELD_DRAIN_DELAY_SECONDS,
    LIGHT_SHIELD_DRAIN_PER_SECOND,
    LIGHT_SHIELD_DURATION_ROUNDS,
    LIGHT_SHIELD_DURATION_SECONDS,
    LIGHT_SHIELD_HOLD_FRACTION,
    LIGHT_SHIELD_FLARE_DAMAGE,
    LIGHT_SHIELD_FLARE_KNOCKBACK_TIER,
    LIGHT_SHIELD_FLARE_TAG,
    LIGHT_SHIELD_HP,
    LIGHT_SHIELD_LIGHT_COST,
    LIGHT_SHIELD_SPELL_CIRCLE_SECONDS,
    SHIELD_OF_LIGHT_ABILITY_ID,
} from './0805Constants';
import { ShieldOfLightAbility } from './0805Ability';
import { SpellCircleBehaviour } from '../../../abilities/CastBehaviours/SpellCircleBehaviour';

const CARD_ID = SHIELD_OF_LIGHT_ABILITY_ID;
const AIM: ResolvedTarget = { type: 'pixel', position: { x: 130, y: 100 } };
const TICK_DT = 0.01;
const ACTIVE_TICK_ADVANCE = 0.02;
const DARK_CREATURE_CHARACTER_ID = 'slime';
const BEAST_CHARACTER_ID = 'dog';

function makeCaster(initialLight: number, withFlare = false): Unit {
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
        radius: DEFAULT_UNIT_RADIUS,
    });
    unit.abilityRuntime[CARD_ID] = {
        currentUses: 1,
        maxUses: 1,
        recoveryChargesByType: {},
        active: true,
        replacedAbilityId: null,
    };
    if (withFlare) {
        unit.abilityModifiers[CARD_ID] = {
            explosionDamageFlat: LIGHT_SHIELD_FLARE_DAMAGE,
            knockbackTier: LIGHT_SHIELD_FLARE_KNOCKBACK_TIER,
            addTags: [LIGHT_SHIELD_FLARE_TAG],
        };
    }
    const light = new Light();
    light.add(initialLight);
    light.attach(unit, new EventBus());
    unit.resources.push(light);
    return unit;
}

function makeEnemy(id: string, characterId: string, x: number): Unit {
    return new Unit({
        id,
        x,
        y: 100,
        hp: 40,
        maxHp: 40,
        speed: 100,
        teamId: 'enemy' as TeamId,
        ownerId: 'ai',
        characterId,
        name: id,
        radius: DEFAULT_UNIT_RADIUS,
    });
}

function makeEngine(units: Unit[]): EngineContext {
    return {
        gameTime: 0,
        gameTick: 0,
        roundNumber: 1,
        eventBus: new EventBus(),
        units,
        terrainManager: null,
        getUnit: (id: string) => units.find((u) => u.id === id),
        trackAbilityUse: vi.fn(),
        addEffectEmitter: vi.fn(),
        addEffect: vi.fn(),
    } as unknown as EngineContext;
}

function advanceSimulation(units: Unit[], engine: EngineContext, totalSeconds: number): void {
    const steps = Math.ceil(totalSeconds / TICK_DT);
    for (let i = 0; i < steps; i++) {
        engine.gameTime += TICK_DT;
        for (const unit of units) {
            tickUnitActiveAbilities(unit, TICK_DT, engine, vi.fn());
            updateUnit(unit, TICK_DT, engine);
        }
    }
}

function casterShield(caster: Unit): ShieldBuff | undefined {
    return caster.buffs.find((b) => b._type === SHIELD_BUFF_TYPE) as ShieldBuff | undefined;
}

describe('ShieldOfLightAbility', () => {
    it('grants the caster a light-themed ShieldBuff at the starting armour pool', () => {
        const caster = makeCaster(LIGHT_SHIELD_LIGHT_COST + 1);
        const engine = makeEngine([caster]);

        executeUnitAbility(caster, ShieldOfLightAbility, [AIM], engine);
        advanceSimulation([caster], engine, ACTIVE_TICK_ADVANCE);

        const shield = casterShield(caster);
        expect(shield).toBeDefined();
        expect(shield?.remainingHp).toBeCloseTo(LIGHT_SHIELD_HP, 0);
        expect(shield?.theme).toBe('light');
        expect(shield?.drainPerSecond).toBe(LIGHT_SHIELD_DRAIN_PER_SECOND);
        expect(shield?.drainDelaySeconds).toBe(LIGHT_SHIELD_DRAIN_DELAY_SECONDS);
    });

    it('uses shieldHoldThenDrain for a half-round hold over a one-round life', () => {
        expect(shieldHoldThenDrain(
            LIGHT_SHIELD_HP,
            LIGHT_SHIELD_DURATION_SECONDS,
            LIGHT_SHIELD_HOLD_FRACTION,
        )).toEqual({
            drainDelaySeconds: LIGHT_SHIELD_DRAIN_DELAY_SECONDS,
            drainPerSecond: LIGHT_SHIELD_DRAIN_PER_SECOND,
        });
    });

    it('stays at full strength for half a round, then is gone by the end of the round', () => {
        const caster = makeCaster(LIGHT_SHIELD_LIGHT_COST + 1);
        const engine = makeEngine([caster]);

        executeUnitAbility(caster, ShieldOfLightAbility, [AIM], engine);
        advanceSimulation([caster], engine, ACTIVE_TICK_ADVANCE);
        expect(casterShield(caster)?.remainingHp).toBeCloseTo(LIGHT_SHIELD_HP, 1);

        advanceSimulation([caster], engine, LIGHT_SHIELD_DRAIN_DELAY_SECONDS - 0.05);
        expect(casterShield(caster)?.remainingHp).toBeCloseTo(LIGHT_SHIELD_HP, 1);

        advanceSimulation(
            [caster],
            engine,
            LIGHT_SHIELD_DURATION_SECONDS - LIGHT_SHIELD_DRAIN_DELAY_SECONDS + 0.15,
        );
        expect(casterShield(caster)).toBeUndefined();
    });

    it('drains an undamaged shield to expired over one round', () => {
        const caster = makeCaster(LIGHT_SHIELD_LIGHT_COST + 1);
        const engine = makeEngine([caster]);

        executeUnitAbility(caster, ShieldOfLightAbility, [AIM], engine);
        advanceSimulation(
            [caster],
            engine,
            ACTIVE_TICK_ADVANCE + LIGHT_SHIELD_DURATION_ROUNDS * ROUND_DURATION + 0.05,
        );

        expect(casterShield(caster)).toBeUndefined();
    });

    it('is disabled without enough Light and castable at the base cost', () => {
        const broke = makeCaster(LIGHT_SHIELD_LIGHT_COST - 1);
        const funded = makeCaster(LIGHT_SHIELD_LIGHT_COST);

        expect(getAbilityDisabledReason({
            playerUnit: broke,
            ability: ShieldOfLightAbility,
            abilityId: CARD_ID,
            currentUses: 1,
            isMyTurn: true,
            allUnits: [broke, funded],
            conditionalCancelContext: null,
        })).toEqual({ reason_id: 'cannot_afford', resourceId: 'light' });

        expect(getAbilityDisabledReason({
            playerUnit: funded,
            ability: ShieldOfLightAbility,
            abilityId: CARD_ID,
            currentUses: 1,
            isMyTurn: true,
            allUnits: [broke, funded],
            conditionalCancelContext: null,
        })).toBeNull();
    });

    it('Blinding Flare does not change the Light cost', () => {
        const caster = makeCaster(LIGHT_SHIELD_LIGHT_COST, true);
        expect(getAbilityResourceCosts(ShieldOfLightAbility, caster)).toEqual([
            { resourceId: 'light', amount: LIGHT_SHIELD_LIGHT_COST },
        ]);
    });

    it('Blinding Flare waits for the block to end, then damages and knocks back darkness creatures only', () => {
        const caster = makeCaster(LIGHT_SHIELD_LIGHT_COST, true);
        const dark = makeEnemy('dark', DARK_CREATURE_CHARACTER_ID, 80);
        const beast = makeEnemy('beast', BEAST_CHARACTER_ID, 90);
        const engine = makeEngine([caster, dark, beast]);
        const darkHpBefore = dark.hp;
        const beastHpBefore = beast.hp;

        executeUnitAbility(caster, ShieldOfLightAbility, [AIM], engine);
        advanceSimulation([caster, dark, beast], engine, LIGHT_SHIELD_BLOCK_INTERRUPT_AT - 0.05);
        expect(dark.hp).toBe(darkHpBefore);
        expect(dark.knockback).toBeNull();

        for (const active of caster.activeAbilities) active.conditionalCancelPaused = false;
        // Stop on the tick the block ends, while the knockback is still running.
        for (let t = 0; t < LIGHT_SHIELD_BLOCK_DURATION && caster.activeAbilities.length > 0; t += TICK_DT) {
            expect(dark.hp).toBe(darkHpBefore);
            advanceSimulation([caster, dark, beast], engine, TICK_DT);
        }
        expect(caster.activeAbilities).toHaveLength(0);
        expect(engine.gameTime).toBeCloseTo(LIGHT_SHIELD_BLOCK_DURATION, 1);

        expect(dark.hp).toBe(darkHpBefore - LIGHT_SHIELD_FLARE_DAMAGE);
        expect(dark.knockback).toBeDefined();
        expect(dark.knockback).not.toBeNull();
        expect(beast.hp).toBe(beastHpBefore);
        expect(beast.knockback).toBeNull();
        expect(casterShield(caster)?.theme).toBe('light');
    });

    it('Blinding Flare bursts once when the block is cut short', () => {
        const caster = makeCaster(LIGHT_SHIELD_LIGHT_COST, true);
        const dark = makeEnemy('dark', DARK_CREATURE_CHARACTER_ID, 80);
        const engine = makeEngine([caster, dark]);
        const darkHpBefore = dark.hp;

        executeUnitAbility(caster, ShieldOfLightAbility, [AIM], engine);
        advanceSimulation([caster, dark], engine, ACTIVE_TICK_ADVANCE);
        expect(dark.hp).toBe(darkHpBefore);

        caster.cancelActiveAbility(CARD_ID, engine);
        expect(dark.hp).toBe(darkHpBefore - LIGHT_SHIELD_FLARE_DAMAGE);
        advanceSimulation([caster, dark], engine, LIGHT_SHIELD_BLOCK_DURATION);
        expect(dark.hp).toBe(darkHpBefore - LIGHT_SHIELD_FLARE_DAMAGE);
    });
});

const PLAYER = { x: 200, y: 200 };
const AIM_RIGHT: ResolvedTarget = { type: 'pixel', position: { x: PLAYER.x + 80, y: PLAYER.y } };

function blockBattle(): { engine: GameEngine; player: Unit } {
    const engine = buildTinyBattleEngine({ gridW: 20, gridH: 20, localPlayerId: TINY_BATTLE_PLAYER_ID });
    const { player } = placePlayerFromLoadout(engine, {
        playerId: TINY_BATTLE_PLAYER_ID,
        world: PLAYER,
        equipment: [CORE_ITEM_IDS.LightCore],
        researchTrees: { [LIGHT_TREE_ID]: [LIGHT_NODE_CORE, LIGHT_NODE_SHIELD_OF_LIGHT] },
    });
    player.getResource('light')?.add(10);
    engine.waitingForOrders = null;
    engine.isPaused = false;
    return { engine, player };
}

function stepSeconds(engine: GameEngine, seconds: number): void {
    const ticks = Math.ceil(seconds / FIXED_DT) + 1;
    for (let i = 0; i < ticks; i++) {
        engine.waitingForOrders = null;
        (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
    }
}

function fireRock(engine: GameEngine, fromX: number, towardX: number): void {
    engine.addProjectile(new Projectile({
        x: fromX,
        y: PLAYER.y,
        velocityX: towardX < fromX ? -400 : 400,
        velocityY: 0,
        damage: 5,
        sourceTeamId: 'enemy' as TeamId,
        sourceUnitId: 'attacker',
        sourceAbilityId: 'throw_rock',
        maxDistance: CELL_SIZE * 4,
    }));
}

describe('Shield of Light directional block', () => {
    it('blocks from the first frame with the aim on the block, a break-off at half way, and a short spell circle', () => {
        const intervals = ShieldOfLightAbility.abilityTimings.filter(isAbilityTimingInterval);
        expect(intervals.find((it) => it.id === 'windup')).toBeUndefined();
        const block = intervals.find((it) => it.id === 'juggernaut')!;
        const hold = intervals.find((it) => it.id === 'hold')!;
        expect(block.start).toBe(0);
        expect(block.targetDef).toBeDefined();
        const circle = (block.castBehaviours ?? [])
            .map((entry) => entry.behaviour)
            .find((b): b is SpellCircleBehaviour => b instanceof SpellCircleBehaviour);
        expect(circle?.config.castSeconds).toBe(LIGHT_SHIELD_SPELL_CIRCLE_SECONDS);
        expect(block.end).toBeCloseTo(LIGHT_SHIELD_BLOCK_INTERRUPT_AT);
        expect(block.conditionalCancel).toBeDefined();
        expect(hold.end).toBeCloseTo(LIGHT_SHIELD_BLOCK_DURATION);
        expect(block.tags).toContain('juggernaut');
    });

    it('blocks a frontal attack outright but the HP shield still soaks a rear attack', () => {
        const { engine, player } = blockBattle();
        placeTargetDummy(engine, { x: PLAYER.x + CELL_SIZE * 3, y: PLAYER.y }, 'attacker');
        executeUnitAbility(player, ShieldOfLightAbility, [AIM_RIGHT], engine);
        stepSeconds(engine, 0.1);
        const shield = casterShield(player);
        expect(shield?.remainingHp).toBeCloseTo(LIGHT_SHIELD_HP, 0);

        const hp = player.hp;
        fireRock(engine, PLAYER.x + CELL_SIZE * 3, PLAYER.x);
        stepSeconds(engine, 0.6);
        expect(player.hp).toBe(hp);
        expect(casterShield(player)?.remainingHp).toBeCloseTo(LIGHT_SHIELD_HP, 0);

        fireRock(engine, PLAYER.x - CELL_SIZE * 3, PLAYER.x);
        stepSeconds(engine, 0.6);
        expect(player.hp).toBe(hp);
        expect(casterShield(player)!.remainingHp).toBeLessThan(LIGHT_SHIELD_HP);
    });

    it('lets the caster keep walking during the block, slower than usual', () => {
        const { engine, player } = blockBattle();
        executeUnitAbility(player, ShieldOfLightAbility, [AIM_RIGHT], engine);
        player.setMovement(
            [{ col: Math.floor(PLAYER.x / CELL_SIZE) + 8, row: Math.floor(PLAYER.y / CELL_SIZE) }],
            undefined,
            engine.gameTick,
        );
        const startX = player.x;
        stepSeconds(engine, 0.5);
        expect(player.activeAbilities.some((a) => a.abilityId === CARD_ID)).toBe(true);
        expect(player.x).toBeGreaterThan(startX);
        expect(player.getEffectiveSpeed(engine.gameTime)).toBeGreaterThan(0);
        expect(player.getEffectiveSpeed(engine.gameTime)).toBeLessThan(player.speed);
    });

    it('stops at the order pause when the block ends, keeping the move target for the next order', () => {
        const { engine, player } = blockBattle();
        const dest = { col: Math.floor(PLAYER.x / CELL_SIZE) + 8, row: Math.floor(PLAYER.y / CELL_SIZE) };
        const passOrder = { unitId: player.id, abilityId: 'wait', targets: [], endTurn: true };
        const stepUntilPause = () => {
            for (let i = 0; i < 600 && engine.waitingForOrders == null; i++) engine.stepSimulationFixedTicks(1);
            expect(engine.waitingForOrders).not.toBeNull();
        };
        executeUnitAbility(player, ShieldOfLightAbility, [AIM_RIGHT], engine);
        player.setMovement([dest], undefined, engine.gameTick);

        // The break-off pause comes first; pass it so the block runs to its end.
        stepUntilPause();
        expect(player.activeAbilities).toHaveLength(1);
        engine.state.orderMgr.applyOrder(passOrder);
        stepUntilPause();
        expect(player.activeAbilities).toHaveLength(0);
        expect(player.walkIntent?.dest).toEqual(dest);

        const stoppedAt = player.x;
        engine.stepSimulationFixedTicks(30);
        expect(player.x).toBe(stoppedAt);

        engine.state.orderMgr.applyOrder(passOrder);
        engine.stepSimulationFixedTicks(10);
        expect(player.x).toBeGreaterThan(stoppedAt);
    });

    it('using another ability at the break-off ends the block early and keeps the HP shield', () => {
        const { engine, player } = blockBattle();
        executeUnitAbility(player, ShieldOfLightAbility, [AIM_RIGHT], engine);
        const limit = Math.ceil((LIGHT_SHIELD_BLOCK_INTERRUPT_AT) / FIXED_DT) + 6;
        for (let i = 0; i < limit; i++) {
            if (player.activeAbilities.some((a) => a.conditionalCancelPaused)) break;
            engine.waitingForOrders = null;
            (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
        }
        expect(player.activeAbilities.some((a) => a.conditionalCancelPaused)).toBe(true);
        expect(casterShield(player)).toBeDefined();

        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: LIGHT_BLAST_ABILITY_ID,
            targets: [AIM_RIGHT],
            endTurn: true,
        });
        expect(player.activeAbilities.some((a) => a.abilityId === CARD_ID)).toBe(false);
        expect(casterShield(player)).toBeDefined();
    });
});
