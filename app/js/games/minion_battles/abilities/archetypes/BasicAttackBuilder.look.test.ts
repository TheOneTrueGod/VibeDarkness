/** Basic attacks: the optional look settings, and the standard look without them. */
import { describe, expect, it } from 'vitest';
import '../AbilityRegistry';
import type { AbilityStatic } from '../Ability';
import type { AbilityEngineContext } from '../AbilityEngineContext';
import type { AbilityTimingInterval } from '../abilityTimings';
import type { CastBehaviourTickContext } from '../castBehaviourTypes';
import type { Effect } from '../../game/effects/Effect';
import { EventBus } from '../../game/EventBus';
import { Unit } from '../../game/units/Unit';
import { BasicAttackBuilder, type BasicAttackLook } from './BasicAttackBuilder';

const DAMAGE = 3;

const buildAttack = (look?: BasicAttackLook): AbilityStatic =>
    BasicAttackBuilder({ id: 'test_look_bite', name: 'Bite', description: 'Bites.', damage: DAMAGE, ...(look ? { look } : {}) }).build().ability;

/** Radius the telegraph circle starts at. */
function circleRadius(ability: AbilityStatic): number {
    if (ability.telegraph?.kind !== 'shrinkingCircle') throw new Error('expected a shrinking circle');
    return ability.telegraph.startRadius;
}

/** Plays the attack's strike window on a victim straight below the caster. */
function strike(ability: AbilityStatic): { effects: Effect[]; victim: Unit } {
    const at = (id: string, teamId: 'enemy' | 'player', y: number) =>
        new Unit({ id, x: 0, y, hp: 50, maxHp: 50, speed: 100, teamId, ownerId: 'ai', characterId: 'target_dummy', name: id });
    const caster = at('caster', 'enemy', 0);
    const victim = at('victim', 'player', 40);
    const units = [caster, victim];
    const effects: Effect[] = [];
    const engine = {
        units,
        gameTime: 5,
        roundNumber: 1,
        eventBus: new EventBus(),
        terrainManager: null,
        getUnit: (id: string) => units.find((u) => u.id === id),
        addEffect: (effect: Effect) => { effects.push(effect); },
        generateRandomInteger: () => 0,
    } as unknown as AbilityEngineContext;
    const interval = (ability.abilityTimings as AbilityTimingInterval[]).find((i) => i.behaviour)!;
    const target = { type: 'unit' as const, unitId: victim.id };
    let payload: unknown;
    const ctx = (): CastBehaviourTickContext => ({
        caster,
        abilityId: ability.id,
        target,
        allTargets: [target],
        castPayload: undefined,
        behaviourPayload: payload,
        setBehaviourPayload: (data) => { payload = data; },
        engine,
        windowProgress: 1,
        prevWindowProgress: 0,
        isFirstTick: true,
        isLastTick: true,
    });
    interval.behaviour!.onSetup!(ctx());
    interval.behaviour!.onTick!(ctx());
    return { effects, victim };
}

describe('BasicAttackBuilder look', () => {
    it('without look settings keeps the standard circle and punch', () => {
        const ability = buildAttack();
        expect(circleRadius(ability)).toBe(18);
        const { effects, victim } = strike(ability);
        expect(victim.hp).toBe(50 - DAMAGE);
        expect(effects.map((e) => e.effectType)).toEqual(['punch']);
        expect(effects[0]!.effectRadius).toBeUndefined();
    });

    it('draws its own hit effect at its size where the hit lands, facing the way it bites', () => {
        const ability = buildAttack({ telegraphStartRadius: 10, hitEffect: { effectType: 'RatBite', radius: 9 } });
        expect(circleRadius(ability)).toBe(10);
        const { effects, victim } = strike(ability);
        expect(victim.hp).toBe(50 - DAMAGE);
        expect(effects).toHaveLength(1);
        expect(effects[0]).toMatchObject({ effectType: 'RatBite', effectRadius: 9, x: victim.x, y: victim.y });
        expect(effects[0]!.effectData.angle).toBeCloseTo(Math.PI / 2);
    });

    it('draws nothing wider than its size limit', () => {
        const ability = buildAttack({ hitEffect: { effectType: 'RatBite', radius: 40 }, maxDrawnWidthPx: 24 });
        expect(circleRadius(ability)).toBeLessThanOrEqual(12);
        expect(strike(ability).effects[0]!.effectRadius).toBe(12);
    });
});
