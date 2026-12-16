/**
 * ChargeAttack options for tethered biters (the Snapjaw's Snap Bite): the latch and reel intervals, the leash
 * behaviours they carry, the hit rule / stop-on-first-hit wiring, and `trackTarget: 'nearestInRange'`.
 * Movement and the leash end to end are covered by the Snapjaw AbilityTest scenarios.
 */
import { describe, it, expect } from 'vitest';
import { Unit } from '../../game/units/Unit';
import type { TeamId } from '../../game/teams';
import { UnitTag } from '../../game/units/unitTag';
import { wildHitRule } from '../../game/hitRule';
import type { AbilityEngineContext } from '../AbilityEngineContext';
import type { ActiveAbility } from '../../game/types';
import { AbilityPhase } from '../abilityTimings';
import { ChargeBehaviour } from '../CastBehaviours/ChargeBehaviour';
import { ReelToLeashBehaviour, StretchLeashBehaviour } from '../CastBehaviours/LeashBehaviours';
import {
    CHARGE_LATCH_INTERVAL_ID,
    CHARGE_LUNGE_INTERVAL_ID,
    CHARGE_REEL_INTERVAL_ID,
    CHARGE_TRACKING_INTERVAL_ID,
    ChargeAttack,
    type ChargeAttackConfig,
    type ChargeNote,
} from './ChargeAttack';

const BASE: ChargeAttackConfig = {
    id: 'test_charge',
    name: 'Test Charge',
    image: '',
    damage: 8,
    windupTime: 2,
    lungeDuration: 0.3,
    cooldownDuration: 1,
    baseMaxRange: 200,
    aiMaxRange: 200,
    capsuleRadiusMultiplier: 1,
    preview: { color: 0xdc2626, width: 0 },
    effectType: 'bite',
    effectDuration: 0.2,
    tooltipText: 'Bites for {8} damage.',
};

const KIN = UnitTag.GardenKin;

function makeUnit(id: string, teamId: string, x: number, y = 0, tags: UnitTag[] = []): Unit {
    const unit = new Unit({
        id, x, y, hp: 100, maxHp: 100, speed: 100,
        teamId: teamId as TeamId, ownerId: teamId === 'enemy' ? 'ai' : 'p1',
        characterId: teamId === 'enemy' ? 'creeper' : 'player', name: id,
    });
    unit.radius = 20;
    unit.tags = [...tags];
    return unit;
}

function makeEngine(units: Unit[]): AbilityEngineContext {
    return {
        units,
        gameTime: 5,
        roundNumber: 1,
        eventBus: { emit: () => {} },
        terrainManager: null,
        getUnit: (id: string) => units.find((u) => u.id === id),
        addEffect: () => {},
        generateRandomInteger: () => 0,
    } as unknown as AbilityEngineContext;
}

/** Starts a cast aimed at `target` (a pixel aim that tracks it, as AI orders do) and returns the active cast. */
function beginCast(ability: ChargeAttack, caster: Unit, target: Unit, engine: AbilityEngineContext): ActiveAbility {
    const active = { abilityId: ability.id, castPayload: undefined } as unknown as ActiveAbility;
    ability.beginActiveCast(engine, caster, [
        { type: 'pixel', position: { x: target.x, y: target.y }, trackUnitId: target.id },
    ], active);
    return active;
}

function noteOf(active: ActiveAbility): ChargeNote {
    return active.castPayload as ChargeNote;
}

function intervalSummary(ability: ChargeAttack): Array<{ id: string; start: number; end: number; phase: AbilityPhase }> {
    return ability.abilityTimings.map((t) => ({ id: t.id ?? '', start: t.start, end: t.end, phase: t.abilityPhase }));
}

function behavioursOf(ability: ChargeAttack, id: string): unknown[] {
    const interval = ability.abilityTimings.find((t) => t.id === id);
    if (!interval) throw new Error(`no interval ${id}`);
    return (interval.castBehaviours ?? []).map((e) => e.behaviour);
}

describe('ChargeAttack latch and reel timings', () => {
    it('lays out windup, lunge, latch, reel, cooldown in order', () => {
        const ability = new ChargeAttack({ ...BASE, trackingFraction: 1, latchSeconds: 1, reelToLeashSeconds: 0.5 });
        expect(intervalSummary(ability)).toEqual([
            { id: CHARGE_TRACKING_INTERVAL_ID, start: 0, end: 2, phase: AbilityPhase.Windup },
            { id: CHARGE_LUNGE_INTERVAL_ID, start: 2, end: 2.3, phase: AbilityPhase.Active },
            { id: CHARGE_LATCH_INTERVAL_ID, start: 2.3, end: 3.3, phase: AbilityPhase.Active },
            { id: CHARGE_REEL_INTERVAL_ID, start: 3.3, end: 3.8, phase: AbilityPhase.Active },
            { id: 'cooldown', start: 3.8, end: 4.8, phase: AbilityPhase.Cooldown },
        ]);
        expect(ability.prefireTime).toBeCloseTo(2.3);
    });

    it('stretches the leash through the lunge (before the charge moves) and the latch, and reels on the reel', () => {
        const ability = new ChargeAttack({ ...BASE, latchSeconds: 1, reelToLeashSeconds: 0.5 });
        const lunge = behavioursOf(ability, CHARGE_LUNGE_INTERVAL_ID);
        expect(lunge).toHaveLength(2);
        expect(lunge[0]).toBeInstanceOf(StretchLeashBehaviour);
        expect(lunge[1]).toBeInstanceOf(ChargeBehaviour);
        const latch = behavioursOf(ability, CHARGE_LATCH_INTERVAL_ID);
        expect(latch).toHaveLength(1);
        expect(latch[0]).toBeInstanceOf(StretchLeashBehaviour);
        const reel = behavioursOf(ability, CHARGE_REEL_INTERVAL_ID);
        expect(reel).toHaveLength(1);
        expect(reel[0]).toBeInstanceOf(ReelToLeashBehaviour);
    });

    it('a latch without a reel holds without stretching the leash', () => {
        const ability = new ChargeAttack({ ...BASE, latchSeconds: 1 });
        expect(intervalSummary(ability).map((t) => t.id)).toEqual(['windup', 'lunge', 'latch', 'cooldown']);
        expect(behavioursOf(ability, CHARGE_LUNGE_INTERVAL_ID).map((b) => b instanceof ChargeBehaviour)).toEqual([true]);
        expect(behavioursOf(ability, CHARGE_LATCH_INTERVAL_ID)).toEqual([]);
        expect(ability.abilityTimings.find((t) => t.id === 'cooldown')).toMatchObject({ start: 3.3, end: 4.3 });
    });

    it('a reel without a latch follows the lunge directly', () => {
        const ability = new ChargeAttack({ ...BASE, reelToLeashSeconds: 0.5 });
        expect(intervalSummary(ability)).toEqual([
            { id: 'windup', start: 0, end: 2, phase: AbilityPhase.Windup },
            { id: 'lunge', start: 2, end: 2.3, phase: AbilityPhase.Active },
            { id: 'reel', start: 2.3, end: 2.8, phase: AbilityPhase.Active },
            { id: 'cooldown', start: 2.8, end: 3.8, phase: AbilityPhase.Cooldown },
        ]);
    });

    it('configs without the new options keep their old timings', () => {
        const plain = new ChargeAttack({ ...BASE, windupTime: 1, lungeDuration: 0.5, cooldownDuration: 2 });
        expect(plain.abilityTimings.map(({ castBehaviours: _cb, ...rest }) => rest)).toEqual([
            { id: 'windup', start: 0, end: 1, abilityPhase: AbilityPhase.Windup, doNotRefund: true },
            { id: 'lunge', start: 1, end: 1.5, abilityPhase: AbilityPhase.Active },
            { id: 'cooldown', start: 1.5, end: 3.5, abilityPhase: AbilityPhase.Cooldown },
        ]);
        expect(behavioursOf(plain, 'lunge').map((b) => b instanceof ChargeBehaviour)).toEqual([true]);
        expect(plain.prefireTime).toBe(1.5);

        const tracked = new ChargeAttack({ ...BASE, windupTime: 1, lungeDuration: 0.5, cooldownDuration: 2, trackingFraction: 0.5 });
        expect(tracked.abilityTimings.map(({ castBehaviours: _cb, ...rest }) => rest)).toEqual([
            { id: CHARGE_TRACKING_INTERVAL_ID, start: 0, end: 0.5, abilityPhase: AbilityPhase.Windup, tags: ['tracking'], doNotRefund: true },
            { id: 'windup', start: 0.5, end: 1, abilityPhase: AbilityPhase.Windup },
            { id: 'lunge', start: 1, end: 1.5, abilityPhase: AbilityPhase.Active },
            { id: 'cooldown', start: 1.5, end: 3.5, abilityPhase: AbilityPhase.Cooldown },
        ]);
    });

    it('passes the hit rule and stop-on-first-hit to the charge only when set', () => {
        const rule = wildHitRule(KIN);
        const wild = behavioursOf(new ChargeAttack({ ...BASE, hitRule: rule, stopOnFirstHit: true }), 'lunge')[0] as unknown as Record<string, unknown>;
        expect(wild._hitRule).toEqual(rule);
        expect(wild._stopOnFirstHit).toBe(true);
        const plain = behavioursOf(new ChargeAttack(BASE), 'lunge')[0] as unknown as Record<string, unknown>;
        expect(plain._hitRule).toBeUndefined();
        expect(plain._stopOnFirstHit).toBe(false);
    });
});

describe("ChargeAttack trackTarget: 'nearestInRange'", () => {
    const nearest = (extra: Partial<ChargeAttackConfig> = {}): ChargeAttack => new ChargeAttack({
        ...BASE, trackingFraction: 1, trackTarget: 'nearestInRange', hitRule: wildHitRule(KIN), ...extra,
    });

    it('switches to a closer unit that walks into range, skipping kin and itself', () => {
        const ability = nearest();
        // Range is baseMaxRange + caster radius = 220.
        const jaw = makeUnit('jaw', 'enemy', 0, 0, [KIN]);
        jaw.moveJitter = 0.5; // no AI aim jitter
        const far = makeUnit('far', 'player', 400, 0);
        const kin = makeUnit('kin', 'enemy', 60, 0, [KIN]);
        const walker = makeUnit('walker', 'player', 500, 0);
        const engine = makeEngine([jaw, far, kin, walker]);
        const active = beginCast(ability, jaw, far, engine);

        // Nothing it may hit is in range (the kin node is, but plants spare plants): the aim holds.
        ability.onTrackingTick(engine, jaw, active);
        expect(noteOf(active)).toMatchObject({ targetId: 'far', targetX: 400, targetY: 0 });

        walker.x = 0;
        walker.y = 150;
        ability.onTrackingTick(engine, jaw, active);
        expect(noteOf(active)).toMatchObject({ targetId: 'walker', targetX: 0, targetY: 150 });
        expect(noteOf(active).chargeDirX).toBeCloseTo(0);
        expect(noteOf(active).chargeDirY).toBeCloseTo(1);

        // Wild: a same-team unit without the kin tag is fair game, and nearer wins.
        const wolf = makeUnit('wolf', 'enemy', -100, 0);
        engine.units.push(wolf);
        ability.onTrackingTick(engine, jaw, active);
        expect(noteOf(active)).toMatchObject({ targetId: 'wolf', targetX: -100, targetY: 0 });
    });

    it('keeps the last aim when everything leaves range', () => {
        const ability = nearest();
        const jaw = makeUnit('jaw', 'enemy', 0, 0, [KIN]);
        const hero = makeUnit('hero', 'player', 100, 0);
        const engine = makeEngine([jaw, hero]);
        const active = beginCast(ability, jaw, hero, engine);

        hero.x = 150;
        hero.y = 50;
        ability.onTrackingTick(engine, jaw, active);
        expect(noteOf(active)).toMatchObject({ targetId: 'hero', targetX: 150, targetY: 50 });

        hero.x = 600;
        ability.onTrackingTick(engine, jaw, active);
        expect(noteOf(active)).toMatchObject({ targetId: 'hero', targetX: 150, targetY: 50 });

        hero.x = 100;
        hero.y = 0;
        hero.hp = 0;
        ability.onTrackingTick(engine, jaw, active);
        expect(noteOf(active)).toMatchObject({ targetId: 'hero', targetX: 150, targetY: 50 });
    });

    it('with no hit rule only hostile units count', () => {
        const ability = nearest({ hitRule: undefined });
        const jaw = makeUnit('jaw', 'enemy', 0, 0);
        const ally = makeUnit('ally', 'enemy', 50, 0);
        const hero = makeUnit('hero', 'player', 180, 0);
        const engine = makeEngine([jaw, ally, hero]);
        const active = beginCast(ability, jaw, ally, engine);
        ability.onTrackingTick(engine, jaw, active);
        expect(noteOf(active)).toMatchObject({ targetId: 'hero', targetX: 180 });
    });

    it("the default ('castTarget') keeps following the unit picked at cast start", () => {
        const ability = new ChargeAttack({ ...BASE, trackingFraction: 1 });
        const boar = makeUnit('boar', 'enemy', 0, 0);
        const hero = makeUnit('hero', 'player', 200, 0);
        const near = makeUnit('near', 'player', 50, 0);
        const engine = makeEngine([boar, hero, near]);
        const active = beginCast(ability, boar, hero, engine);
        hero.y = 40;
        ability.onTrackingTick(engine, boar, active);
        expect(noteOf(active)).toMatchObject({ targetId: 'hero', targetX: 200, targetY: 40 });
    });
});
