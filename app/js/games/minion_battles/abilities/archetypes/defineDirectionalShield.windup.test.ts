import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../../game/EventBus';
import { Unit } from '../../game/units/Unit';
import type { EngineContext } from '../../game/EngineContext';
import type { ActiveAbility, ResolvedTarget } from '../../game/types';
import { executeUnitAbility } from '../../game/units/unitAbilityLifecycle';
import { tickUnitActiveAbilities } from '../../game/units/unitAbilityTick';
import { updateUnit } from '../../game/units/unitMovementTick';
import { DEFAULT_UNIT_RADIUS } from '../../game/units/unit_defs/unitConstants';
import { isAbilityTimingInterval, type AbilityTimingInterval } from '../abilityTimings';
import { CastBehaviours } from '../CastBehaviours';
import { registerAbilityForTest } from '../AbilityRegistry';
import { defineDirectionalShield, type DirectionalShieldConfig } from './defineDirectionalShield';

const TICK_DT = 0.01;
const AIM: ResolvedTarget = { type: 'pixel', position: { x: 150, y: 100 } };

const WINDUP = 0.4;
const DURATION = 2;
const INTERRUPT_AT = 1;

function intervalsOf(ability: ReturnType<typeof defineDirectionalShield>): AbilityTimingInterval[] {
    return ability.abilityTimings.filter(isAbilityTimingInterval);
}

function shieldWith(extra: Partial<DirectionalShieldConfig>) {
    return defineDirectionalShield({
        id: 'test_windup_shield',
        name: 'Test Windup Shield',
        image: '<svg/>',
        duration: DURATION,
        getTooltipText: () => [],
        ...extra,
    });
}

function makeCaster(): Unit {
    return new Unit({
        id: 'caster',
        x: 100,
        y: 100,
        hp: 100,
        maxHp: 100,
        speed: 100,
        teamId: 'player',
        ownerId: 'p1',
        characterId: 'player',
        name: 'Caster',
        abilities: ['test_windup_shield'],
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

function advance(caster: Unit, engine: EngineContext, seconds: number): void {
    const steps = Math.ceil(seconds / TICK_DT);
    for (let i = 0; i < steps; i++) {
        engine.gameTime += TICK_DT;
        tickUnitActiveAbilities(caster, TICK_DT, engine, vi.fn());
        updateUnit(caster, TICK_DT, engine);
    }
}

describe('defineDirectionalShield without a windup', () => {
    it('keeps the plain block timings (aim on the first block window, prefire = duration)', () => {
        const plain = shieldWith({ conjureEndAt: 0.5, freeInterruptAt: INTERRUPT_AT });
        const [conjure, juggernaut, hold] = intervalsOf(plain);
        expect(conjure).toMatchObject({ id: 'conjure', start: 0, end: 0.5, doNotRefund: true });
        expect(conjure!.targetDef).toBeDefined();
        expect(juggernaut).toMatchObject({ id: 'juggernaut', start: 0.5, end: INTERRUPT_AT });
        expect(hold).toMatchObject({ id: 'hold', start: INTERRUPT_AT, end: DURATION });
        expect(plain.prefireTime).toBe(DURATION);
        expect(intervalsOf(plain).some((it) => it.id === 'windup')).toBe(false);

        const simple = intervalsOf(shieldWith({}));
        expect(simple).toHaveLength(1);
        expect(simple[0]).toMatchObject({ id: 'juggernaut', start: 0, end: DURATION });
        expect(simple[0]!.targetDef).toBeDefined();
        expect(simple[0]!.tags).toBeUndefined();
    });
});

describe('defineDirectionalShield with a windup', () => {
    const shield = shieldWith({ windup: { duration: WINDUP }, freeInterruptAt: INTERRUPT_AT, blockTags: ['juggernaut'] });

    it('puts the aim on the windup and shifts every block window by the windup', () => {
        const [windup, block, hold] = intervalsOf(shield);
        expect(windup).toMatchObject({ id: 'windup', start: 0, end: WINDUP });
        expect(windup!.targetDef).toBeDefined();
        expect(block!.targetDef).toBeUndefined();
        expect(block).toMatchObject({ id: 'juggernaut', start: WINDUP, end: WINDUP + INTERRUPT_AT, doNotRefund: true });
        expect(hold).toMatchObject({ id: 'hold', start: WINDUP + INTERRUPT_AT, end: WINDUP + DURATION });
        expect(block!.tags).toContain('juggernaut');
        expect(hold!.tags).toContain('juggernaut');
        expect(shield.prefireTime).toBe(WINDUP + DURATION);
    });

    it('has no blocking arc during the windup and one while the block is open', () => {
        const caster = makeCaster();
        const active = { targets: [AIM] } as unknown as ActiveAbility;
        expect(shield.getBlockingArc?.(caster, active, WINDUP - 0.01)).toBeNull();
        expect(shield.getBlockingArc?.(caster, active, WINDUP)).not.toBeNull();
        expect(shield.getBlockingArc?.(caster, active, WINDUP + DURATION - 0.01)).not.toBeNull();
        expect(shield.getBlockingArc?.(caster, active, WINDUP + DURATION)).toBeNull();
    });

    it('applies the movement penalty through the windup and the block', () => {
        const states = shield.getAbilityStates(WINDUP + DURATION - 0.01);
        expect(states?.length).toBeGreaterThan(0);
        expect(shield.getAbilityStates(WINDUP + DURATION + 0.01)).toEqual([]);
    });

    it('runs the block-start behaviour once, when the block opens and not during the windup', () => {
        const onStart = vi.fn();
        const withStart = shieldWith({
            windup: { duration: WINDUP },
            blockStartBehaviour: CastBehaviours.Instant(onStart),
        });
        const caster = makeCaster();
        const engine = makeEngine([caster]);
        registerAbilityForTest(withStart);
        executeUnitAbility(caster, withStart, [AIM], engine);

        advance(caster, engine, WINDUP - 0.05);
        expect(onStart).not.toHaveBeenCalled();
        advance(caster, engine, 0.15);
        expect(onStart).toHaveBeenCalledTimes(1);
        advance(caster, engine, DURATION);
        expect(onStart).toHaveBeenCalledTimes(1);
    });

    it('keeps an existing block behaviour alongside the block-start behaviour', () => {
        const withBoth = shieldWith({
            windup: { duration: WINDUP },
            blockBehaviour: CastBehaviours.Instant(vi.fn(), { at: 'end' }),
            blockStartBehaviour: CastBehaviours.Instant(vi.fn()),
        });
        const first = intervalsOf(withBoth).find((it) => it.id === 'juggernaut')!;
        expect(first.behaviour).toBeUndefined();
        expect(first.castBehaviours).toHaveLength(2);
    });
});
