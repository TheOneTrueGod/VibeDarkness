import { describe, expect, it } from 'vitest';
import { AbilityEventType, type AbilityStatic } from '../Ability';
import { AbilityPhase } from '../abilityTimings';
import { EventBus } from '../../game/EventBus';
import { Unit } from '../../game/units/Unit';
import { updateUnitNudge } from '../../game/units/unitNudge';
import { UnitTag } from '../../game/units/unitTag';
import type { AbilityEffect } from './AbilityEffect';
import { triggerAbilityEvent, type AbilityEventRuntimeContext } from './AbilityEventRuntime';

function makeUnit(id: string, x: number, y: number, teamId: 'player' | 'enemy'): Unit {
    return new Unit({
        id,
        x,
        y,
        hp: 100,
        maxHp: 100,
        speed: 100,
        teamId,
        ownerId: teamId === 'player' ? 'p1' : 'ai',
        characterId: teamId === 'player' ? 'player' : 'slime',
        name: id,
    });
}

function nudgeAbility(effect: AbilityEffect): AbilityStatic {
    return {
        id: 'nudge_test',
        name: 'Nudge Test',
        image: '',
        resourceCost: null,
        rechargeTurns: 0,
        prefireTime: 0,
        targets: [],
        abilityTimings: [{ id: 'x', start: 0, end: 1, abilityPhase: AbilityPhase.Active }],
        getTooltipText: () => [''],
        getAbilityStates: () => [],
        onAttackBlocked: () => {},
        abilityEvents: {
            [AbilityEventType.ON_ATTACK_HIT]: [{ id: 'nudge_rule', conditions: [], effects: [effect] }],
        },
    } as AbilityStatic;
}

function fire(caster: Unit, target: Unit, effect: AbilityEffect, extra?: Partial<AbilityEventRuntimeContext>): void {
    triggerAbilityEvent({
        engine: {
            gameTime: 1,
            roundNumber: 1,
            getUnit: () => caster,
            eventBus: new EventBus(),
            generateRandomInteger: (min) => min,
        },
        caster,
        ability: nudgeAbility(effect),
        targets: [],
        eventType: AbilityEventType.ON_ATTACK_HIT,
        currentTime: 0,
        prevTime: 0,
        hitResult: 'hit',
        primaryTarget: target,
        ...extra,
    });
}

function finishNudge(unit: Unit, dt = 0.02): void {
    let guard = 100;
    while (unit.nudge && guard-- > 0) updateUnitNudge(unit, dt, null, null);
}

describe('nudgePrimaryTarget effect', () => {
    it('moves the target the given distance away from the caster over the duration', () => {
        const caster = makeUnit('caster', 0, 0, 'player');
        const enemy = makeUnit('enemy', 50, 0, 'enemy');
        fire(caster, enemy, { type: 'nudgePrimaryTarget', distance: 6, duration: 0.2, direction: 'awayFromCaster' });

        expect(enemy.nudge).not.toBeNull();
        expect(enemy.nudge!.nudgeDuration).toBeCloseTo(0.2);
        updateUnitNudge(enemy, 0.1, null, null);
        expect(enemy.x).toBeCloseTo(53, 3);
        finishNudge(enemy);
        expect(enemy.x).toBeCloseTo(56, 3);
        expect(enemy.y).toBeCloseTo(0, 3);
    });

    it('pulls toward the caster, and follows a projectile velocity when asked', () => {
        const caster = makeUnit('caster', 0, 0, 'player');
        const pulled = makeUnit('pulled', 50, 0, 'enemy');
        fire(caster, pulled, { type: 'nudgePrimaryTarget', distance: 8, direction: 'towardCaster' });
        finishNudge(pulled);
        expect(pulled.x).toBeCloseTo(42, 3);

        const struck = makeUnit('struck', 50, 0, 'enemy');
        const projectile = { velocityX: 0, velocityY: -300 } as unknown as NonNullable<AbilityEventRuntimeContext['projectile']>;
        fire(caster, struck, { type: 'nudgePrimaryTarget', distance: 6, direction: 'alongProjectile' }, { projectile });
        finishNudge(struck);
        expect(struck.x).toBeCloseTo(50, 3);
        expect(struck.y).toBeCloseTo(-6, 3);

        const noProjectile = makeUnit('plain', 50, 0, 'enemy');
        fire(caster, noProjectile, { type: 'nudgePrimaryTarget', distance: 6, direction: 'alongProjectile' });
        finishNudge(noProjectile);
        expect(noProjectile.x).toBeCloseTo(56, 3);
    });

    it('does not interrupt the target active ability', () => {
        const caster = makeUnit('caster', 0, 0, 'player');
        const enemy = makeUnit('enemy', 50, 0, 'enemy');
        enemy.activeAbilities = [{ abilityId: 'windup_test', startTime: 0, targets: [], fired: false }];
        fire(caster, enemy, { type: 'nudgePrimaryTarget', distance: 6, direction: 'awayFromCaster' });
        finishNudge(enemy);

        expect(enemy.activeAbilities).toHaveLength(1);
        expect(enemy.activeAbilities[0].abilityId).toBe('windup_test');
    });

    it('does not move a unit immune to forced movement', () => {
        const caster = makeUnit('caster', 0, 0, 'player');
        const enemy = makeUnit('enemy', 50, 0, 'enemy');
        enemy.tags.push(UnitTag.Structure);
        fire(caster, enemy, { type: 'nudgePrimaryTarget', distance: 6, direction: 'awayFromCaster' });

        expect(enemy.nudge).toBeNull();
        expect(enemy.x).toBe(50);
    });
});
