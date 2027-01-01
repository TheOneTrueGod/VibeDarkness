import { describe, expect, it, vi } from 'vitest';
import { getWindupMovementMultiplier } from '../../../abilities/windupMovement';
import { isAbilityTimingInterval } from '../../../abilities/abilityTimings';
import { EventBus } from '../../../game/EventBus';
import { Unit } from '../../../game/units/Unit';
import type { EngineContext } from '../../../game/EngineContext';
import { executeUnitAbility } from '../../../game/units/unitAbilityLifecycle';
import { tickUnitActiveAbilities } from '../../../game/units/unitAbilityTick';
import { updateUnit } from '../../../game/units/unitMovementTick';
import { DEFAULT_UNIT_RADIUS } from '../../../game/units/unit_defs/unitConstants';
import { getAbilityDisabledReason } from '../../../ui/components/abilityDisabledReason';
import { getSelectTargetDefsFromTimings, resolveSelectTargetLockOnCandidates } from '../../../abilities/targeting';
import { SHIELD_BUFF_TYPE, ShieldBuff } from '../../../buffs/ShieldBuff';
import { tryDamageOrBlock } from '../../../abilities/blockingHelpers';
import { Gravity } from '../../../resources/Gravity';
import { Projectile } from '../../../game/projectiles/Projectile';
import type { TeamId } from '../../../game/teams';
import type { ResolvedTarget } from '../../../game/types';
import {
    GRAVITY_SHIELD_DURATION_SECONDS,
    GRAVITY_SHIELD_BLOCK_GRAVITY_REFUND,
    GRAVITY_SHIELD_FLOOR,
    GRAVITY_CAST_MOVE_MULT,
    GRAVITY_SHIELD_GRAVITY_COST,
    GRAVITY_SHIELD_MAX_HITS,
    GRAVITY_SHIELD_PREFIRE_TIME,
} from '../gravityConstants';
import { GravityShieldAbility } from './0904Ability';
import { GRAVITY_GAIN_SPELL_CIRCLE } from '../gravitySpellCircle';
import { GRAVITY_SPELL_CIRCLE_EFFECT_TYPE } from '../../../game/effect_defs/gravitySpellCircle';
import type { Effect } from '../../../game/effects/Effect';
import { castBoundAlpha } from '../../../game/effects/castBound';
import { buffBadgeModels } from '../../../game/GameRenderer/renderers/unitBuffBadges';
import { getAbilityTheme } from '../../../themes/abilityTheme';
import { GRAVITY_VIOLET } from '../../../game/effect_defs/aoeEffects';
import type { UnitRangeHitboxSpec } from '../../../hitboxes/UnitRangeHitboxSpec';
import { computeAbilityModifiersFromResearch } from '../../../../../researchTrees/evaluator';
import {
    GRAVITY_NODE_CORE,
    GRAVITY_NODE_LEADEN_SHIELD,
    GRAVITY_TREE_ID,
} from '../../../../../researchTrees/trees/gravity';

const CARD_ID = GravityShieldAbility.id;
const TICK_DT = 0.01;
const ACTIVE_TICK_ADVANCE = GRAVITY_SHIELD_PREFIRE_TIME + 0.02;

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
        radius: DEFAULT_UNIT_RADIUS,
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

function makeAlly(id: string): Unit {
    return new Unit({
        id,
        x: 100,
        y: 100,
        hp: 80,
        maxHp: 100,
        speed: 100,
        teamId: 'player',
        ownerId: 'p1',
        characterId: 'player',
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

function targetsFor(target: Unit): ResolvedTarget[] {
    return [{ type: 'unit', unitId: target.id }];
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

function allyShield(ally: Unit): ShieldBuff | undefined {
    return ally.buffs.find((b) => b._type === SHIELD_BUFF_TYPE) as ShieldBuff | undefined;
}

function gravityOf(unit: Unit): number {
    return unit.getResource('gravity')?.current ?? 0;
}

/** A melee strike on `defender` from below, routed through the normal hit/block path. */
function strike(defender: Unit, engine: EngineContext, damage: number): void {
    tryDamageOrBlock(defender, {
        engine,
        gameTime: engine.gameTime,
        eventBus: engine.eventBus,
        attackerX: defender.x,
        attackerY: defender.y + 40,
        attackerId: 'enemy',
        abilityId: 'test_enemy_strike',
        damage,
        attackType: 'melee',
    });
}

/** An enemy projectile landing on `defender`, through the normal projectile collision path. */
function shoot(defender: Unit, engine: EngineContext, damage: number): void {
    const projectile = new Projectile({
        x: defender.x,
        y: defender.y + 40,
        velocityX: 0,
        velocityY: -400,
        damage,
        sourceTeamId: 'enemy',
        sourceUnitId: 'enemy',
        sourceAbilityId: 'test_enemy_projectile',
        maxDistance: 500,
    });
    projectile.x = defender.x;
    projectile.y = defender.y;
    projectile.checkCollision([defender], engine.eventBus, engine.gameTime, engine);
}

describe('GravityShieldAbility', () => {
    it('slows the caster until the cast ends', () => {
        const end = Math.max(...GravityShieldAbility.abilityTimings.filter(isAbilityTimingInterval).map((t) => t.end));
        expect(getWindupMovementMultiplier(GravityShieldAbility, 0)).toBe(GRAVITY_CAST_MOVE_MULT);
        expect(getWindupMovementMultiplier(GravityShieldAbility, end - 0.001)).toBe(GRAVITY_CAST_MOVE_MULT);
        expect(getWindupMovementMultiplier(GravityShieldAbility, end)).toBe(1);
    });

    it('grants the target a gravity-themed Constant Shield', () => {
        const caster = makeCaster(GRAVITY_SHIELD_GRAVITY_COST + 5);
        const ally = makeAlly('ally');
        const engine = makeEngine([caster, ally]);

        executeUnitAbility(caster, GravityShieldAbility, targetsFor(ally), engine);
        advanceSimulation([caster, ally], engine, ACTIVE_TICK_ADVANCE);

        const shield = allyShield(ally);
        expect(shield).toBeDefined();
        expect(shield?.remainingHp).toBe(GRAVITY_SHIELD_FLOOR);
        expect(shield?.refillFloor).toBe(GRAVITY_SHIELD_FLOOR);
        expect(shield?.hitsRemaining).toBe(GRAVITY_SHIELD_MAX_HITS);
        expect(shield?.theme).toBe('gravity');
        expect(shield?.drainPerSecond).toBe(0);
    });

    it('refunds Gravity to the caster on each of the first two attacks the shield absorbs, per shield', () => {
        const caster = makeCaster(GRAVITY_SHIELD_GRAVITY_COST);
        const ally = makeAlly('ally');
        const engine = makeEngine([caster, ally]);

        executeUnitAbility(caster, GravityShieldAbility, targetsFor(ally), engine);
        advanceSimulation([caster, ally], engine, ACTIVE_TICK_ADVANCE);
        expect(gravityOf(caster)).toBe(0);

        const hpBefore = ally.hp;
        strike(ally, engine, 3);
        expect(gravityOf(caster)).toBe(GRAVITY_SHIELD_BLOCK_GRAVITY_REFUND);
        expect(ally.hp).toBe(hpBefore - (3 - GRAVITY_SHIELD_FLOOR));

        strike(ally, engine, 3);
        expect(gravityOf(caster)).toBe(GRAVITY_SHIELD_BLOCK_GRAVITY_REFUND * 2);

        strike(ally, engine, 3);
        expect(gravityOf(caster)).toBe(GRAVITY_SHIELD_BLOCK_GRAVITY_REFUND * 2);
    });

    it('refunds Gravity when the shield absorbs a projectile', () => {
        const caster = makeCaster(GRAVITY_SHIELD_GRAVITY_COST);
        const ally = makeAlly('ally');
        const engine = makeEngine([caster, ally]);

        executeUnitAbility(caster, GravityShieldAbility, targetsFor(ally), engine);
        advanceSimulation([caster, ally], engine, ACTIVE_TICK_ADVANCE);

        const hpBefore = ally.hp;
        shoot(ally, engine, 3);
        expect(ally.hp).toBe(hpBefore - (3 - GRAVITY_SHIELD_FLOOR));
        expect(gravityOf(caster)).toBe(GRAVITY_SHIELD_BLOCK_GRAVITY_REFUND);

        shoot(ally, engine, 3);
        expect(gravityOf(caster)).toBe(GRAVITY_SHIELD_BLOCK_GRAVITY_REFUND * 2);
    });

    it('flashes a faint Gravity spell circle on the caster when the refund lands, not tied to any cast', () => {
        const caster = makeCaster(GRAVITY_SHIELD_GRAVITY_COST);
        const ally = makeAlly('ally');
        const engine = makeEngine([caster, ally]);
        const gravityCircles = (): Effect[] => (engine.addEffect as ReturnType<typeof vi.fn>).mock.calls
            .map((c) => c[0] as Effect)
            .filter((e) => e.effectType === GRAVITY_SPELL_CIRCLE_EFFECT_TYPE);

        executeUnitAbility(caster, GravityShieldAbility, targetsFor(ally), engine);
        advanceSimulation([caster, ally], engine, ACTIVE_TICK_ADVANCE + 1);
        const before = gravityCircles().length;

        strike(ally, engine, 3);
        const flashes = gravityCircles().slice(before);
        expect(flashes).toHaveLength(1);
        const flash = flashes[0]!;
        expect(flash.ownerActorId).toBe(caster.id);
        expect(flash.effectData.castBound).toBeUndefined();
        expect(castBoundAlpha(flash)).toBeCloseTo(GRAVITY_GAIN_SPELL_CIRCLE.opacity!);
        expect(castBoundAlpha(flash)).toBeLessThan(0.5);
        expect(flash.duration).toBeLessThan(1);

        strike(ally, engine, 3);
        expect(gravityCircles().slice(before)).toHaveLength(2);
        // No refund, no flash.
        strike(ally, engine, 3);
        expect(gravityCircles().slice(before)).toHaveLength(2);
    });

    it("tints its pick rings with the Gravity theme's primary, the violet Force Push aims with", () => {
        const caster = makeCaster(GRAVITY_SHIELD_GRAVITY_COST);
        const engine = makeEngine([caster]);
        const hitbox = getSelectTargetDefsFromTimings(GravityShieldAbility, caster, engine)[0]!.hitbox as UnitRangeHitboxSpec;
        expect(hitbox.previewStyle.color).toBe(getAbilityTheme(CARD_ID).primaryNum);
        expect(hitbox.previewStyle.color).toBe(GRAVITY_VIOLET);
    });

    it('reduces every hit by the floor and refills instead of breaking', () => {
        const caster = makeCaster(GRAVITY_SHIELD_GRAVITY_COST);
        const ally = makeAlly('ally');
        const engine = makeEngine([caster, ally]);

        executeUnitAbility(caster, GravityShieldAbility, targetsFor(ally), engine);
        advanceSimulation([caster, ally], engine, ACTIVE_TICK_ADVANCE);

        const hpBefore = ally.hp;
        strike(ally, engine, 10);
        strike(ally, engine, 10);
        expect(ally.hp).toBe(hpBefore - 2 * (10 - GRAVITY_SHIELD_FLOOR));
        expect(allyShield(ally)?.remainingHp).toBe(GRAVITY_SHIELD_FLOOR);
        expect(gravityOf(caster)).toBe(GRAVITY_SHIELD_BLOCK_GRAVITY_REFUND * 2);
    });

    it('keeps the shield source and spent refund across serialization', () => {
        const caster = makeCaster(GRAVITY_SHIELD_GRAVITY_COST);
        const ally = makeAlly('ally');
        const engine = makeEngine([caster, ally]);

        executeUnitAbility(caster, GravityShieldAbility, targetsFor(ally), engine);
        advanceSimulation([caster, ally], engine, ACTIVE_TICK_ADVANCE);
        strike(ally, engine, 3);

        expect(allyShield(ally)!.hitsRemaining).toBe(GRAVITY_SHIELD_MAX_HITS - 1);
        const restored = ShieldBuff.fromJSON(allyShield(ally)!.toJSON());
        expect(restored.source).toEqual({ unitId: caster.id, abilityId: CARD_ID });
        expect(restored.hitsRemaining).toBe(GRAVITY_SHIELD_MAX_HITS - 1);
        ally.buffs = ally.buffs.map((b) => (b._type === SHIELD_BUFF_TYPE ? restored : b));

        strike(ally, engine, 3);
        expect(gravityOf(caster)).toBe(GRAVITY_SHIELD_BLOCK_GRAVITY_REFUND * 2);
        // Both refunds spent before and after the round trip: the third block pays nothing.
        strike(ally, engine, 3);
        expect(gravityOf(caster)).toBe(GRAVITY_SHIELD_BLOCK_GRAVITY_REFUND * 2);
    });

    it('breaks after its hit limit; the last hit is still reduced', () => {
        const caster = makeCaster(GRAVITY_SHIELD_GRAVITY_COST);
        const ally = makeAlly('ally');
        const engine = makeEngine([caster, ally]);

        executeUnitAbility(caster, GravityShieldAbility, targetsFor(ally), engine);
        advanceSimulation([caster, ally], engine, ACTIVE_TICK_ADVANCE);

        const hitDamage = 10;
        const hpBefore = ally.hp;
        for (let i = 0; i < GRAVITY_SHIELD_MAX_HITS; i++) strike(ally, engine, hitDamage);
        expect(ally.hp).toBe(hpBefore - GRAVITY_SHIELD_MAX_HITS * (hitDamage - GRAVITY_SHIELD_FLOOR));
        expect(allyShield(ally)?.isExpired(engine.gameTime, engine.roundNumber)).toBe(true);

        const hpAfterBreak = ally.hp;
        strike(ally, engine, hitDamage);
        expect(ally.hp).toBe(hpAfterBreak - hitDamage);
    });

    it('lasts its duration (4 seconds), then expires', () => {
        const caster = makeCaster(GRAVITY_SHIELD_GRAVITY_COST + 5);
        const ally = makeAlly('ally');
        const engine = makeEngine([caster, ally]);

        executeUnitAbility(caster, GravityShieldAbility, targetsFor(ally), engine);
        advanceSimulation([caster, ally], engine, ACTIVE_TICK_ADVANCE + GRAVITY_SHIELD_DURATION_SECONDS - 0.2);
        expect(allyShield(ally)).toBeDefined();

        advanceSimulation([caster, ally], engine, 0.3);
        expect(allyShield(ally)).toBeUndefined();
    });

    it('is free: no Gravity cost, castable with an empty bar', () => {
        expect(GRAVITY_SHIELD_GRAVITY_COST).toBe(0);
        expect(GravityShieldAbility.resourceCost).toBeNull();
        const broke = makeCaster(0);
        const ally = makeAlly('ally');
        expect(getAbilityDisabledReason({
            playerUnit: broke,
            ability: GravityShieldAbility,
            abilityId: CARD_ID,
            currentUses: 1,
            isMyTurn: true,
            allUnits: [broke, ally],
            conditionalCancelContext: null,
        })).toBeNull();
    });

    it('shows as a "Gravity Shield" buff with a draining timer, and as a badge above player units only', () => {
        const caster = makeCaster(0);
        const ally = makeAlly('ally');
        const engine = makeEngine([caster, ally]);
        executeUnitAbility(caster, GravityShieldAbility, targetsFor(ally), engine);
        advanceSimulation([caster, ally], engine, ACTIVE_TICK_ADVANCE);

        const shield = allyShield(ally)!;
        expect(shield.hudDef?.label).toBe('Gravity Shield');
        const atStart = shield.hudTimer(engine.gameTime)!;
        expect(atStart.total).toBeCloseTo(GRAVITY_SHIELD_DURATION_SECONDS, 5);

        advanceSimulation([caster, ally], engine, 1);
        const later = shield.hudTimer(engine.gameTime)!;
        expect(later.remaining).toBeCloseTo(atStart.remaining - 1, 1);

        const badges = buffBadgeModels(ally, engine.gameTime);
        expect(badges).toHaveLength(2);
        expect(badges[0]!.icon).toBe('shield');
        expect(badges[0]!.count).toBeUndefined();
        expect(badges[0]!.fraction).toBeCloseTo(later.remaining / later.total, 5);
        // The companion counter shows the absorbs left and drops with each hit.
        expect(badges[1]!.count).toBe(GRAVITY_SHIELD_MAX_HITS);
        expect(badges[1]!.backgroundColor).not.toBe(badges[0]!.backgroundColor);
        const counterDef = shield.hudDefs[1]!;
        expect(counterDef.label).not.toBe(shield.hudDef!.label);
        expect(counterDef.description).not.toBe(shield.hudDef!.description);
        strike(ally, engine, 3);
        expect(buffBadgeModels(ally, engine.gameTime)[1]!.count).toBe(GRAVITY_SHIELD_MAX_HITS - 1);

        // An AI-owned unit with the same shield gets no badge.
        const enemyLike = new Unit({
            id: 'npc', x: 0, y: 0, hp: 50, maxHp: 50, speed: 100, teamId: 'player', ownerId: 'ai',
            characterId: 'player', name: 'npc', radius: DEFAULT_UNIT_RADIUS,
        });
        enemyLike.addBuff(ShieldBuff.fromJSON(shield.toJSON()), engine.gameTime, engine.roundNumber, engine.eventBus);
        expect(buffBadgeModels(enemyLike, engine.gameTime)).toEqual([]);
    });

    it('click-based targeting lets the caster select themselves and other allies, never enemies', () => {
        const caster = makeCaster(GRAVITY_SHIELD_GRAVITY_COST);
        const ally = makeAlly('ally');
        const enemy = new Unit({
            id: 'enemy',
            x: 50,
            y: 250,
            hp: 100,
            maxHp: 100,
            speed: 100,
            teamId: 'enemy' as TeamId,
            ownerId: 'ai',
            characterId: 'enemy',
            name: 'enemy',
            radius: DEFAULT_UNIT_RADIUS,
        });
        const engine = makeEngine([caster, ally, enemy]);
        const selectDef = getSelectTargetDefsFromTimings(GravityShieldAbility, caster, engine)[0]!;

        const clickOnSelf = resolveSelectTargetLockOnCandidates(
            GravityShieldAbility, caster, selectDef, { x: caster.x, y: caster.y }, engine,
        );
        expect(clickOnSelf.map((u) => u.id)).toEqual([caster.id]);

        const clickOnAlly = resolveSelectTargetLockOnCandidates(
            GravityShieldAbility, caster, selectDef, { x: ally.x, y: ally.y }, engine,
        );
        expect(clickOnAlly.map((u) => u.id)).toEqual([ally.id]);

        const clickOnEnemy = resolveSelectTargetLockOnCandidates(
            GravityShieldAbility, caster, selectDef, { x: enemy.x, y: enemy.y }, engine,
        );
        expect(clickOnEnemy).toEqual([]);
    });

    describe('Leaden Shield research', () => {
        const research = { [GRAVITY_TREE_ID]: [GRAVITY_NODE_CORE, GRAVITY_NODE_LEADEN_SHIELD] };

        function upgradedCaster(): Unit {
            const caster = makeCaster(GRAVITY_SHIELD_GRAVITY_COST);
            caster.abilityModifiers = computeAbilityModifiersFromResearch(research, undefined, [CARD_ID]);
            return caster;
        }

        it('keeps the shield at 2, raises the hit limit to 7, and refunds 3 Gravity on each of the first 4 blocks', () => {
            const caster = upgradedCaster();
            // Room for all four refunds above the default pool max.
            caster.getResource('gravity')!.max = 100;
            const ally = makeAlly('ally');
            const engine = makeEngine([caster, ally]);

            executeUnitAbility(caster, GravityShieldAbility, targetsFor(ally), engine);
            advanceSimulation([caster, ally], engine, ACTIVE_TICK_ADVANCE);
            expect(allyShield(ally)?.refillFloor).toBe(GRAVITY_SHIELD_FLOOR);

            const hitDamage = 10;
            const hpBefore = ally.hp;
            for (let i = 1; i <= 4; i++) {
                strike(ally, engine, hitDamage);
                expect(gravityOf(caster)).toBe(GRAVITY_SHIELD_BLOCK_GRAVITY_REFUND * i);
            }
            for (let i = 5; i <= 7; i++) strike(ally, engine, hitDamage);
            expect(ally.hp).toBe(hpBefore - 7 * (hitDamage - GRAVITY_SHIELD_FLOOR));
            expect(gravityOf(caster)).toBe(GRAVITY_SHIELD_BLOCK_GRAVITY_REFUND * 4);
            expect(allyShield(ally)?.isExpired(engine.gameTime, engine.roundNumber)).toBe(true);
        });

        it('makes the shield last 6 seconds', () => {
            const caster = upgradedCaster();
            const ally = makeAlly('ally');
            const engine = makeEngine([caster, ally]);

            executeUnitAbility(caster, GravityShieldAbility, targetsFor(ally), engine);
            advanceSimulation([caster, ally], engine, ACTIVE_TICK_ADVANCE);
            const shield = allyShield(ally)!;
            const landedAt = engine.gameTime;
            expect(shield.isExpired(landedAt + 5.8, engine.roundNumber)).toBe(false);
            expect(shield.isExpired(landedAt + 6, engine.roundNumber)).toBe(true);
        });

        it('shows the upgraded numbers in the tooltip', () => {
            const caster = upgradedCaster();
            const text = GravityShieldAbility.getTooltipText({ getLocalPlayerUnit: () => caster }).join(' ');
            expect(text).toContain('{6} seconds');
            expect(text).toContain('{7} hits');
            expect(text).toContain('first {4} hits');
            expect(text).toContain(`{${GRAVITY_SHIELD_BLOCK_GRAVITY_REFUND}} Gravity each`);
        });
    });
});
