import { describe, expect, it } from 'vitest';
import {
    ForcedMoveTrailSystem,
    forcedMoveSourceAbilityId,
    registerForcedMoveTrail,
    type ForcedMoveTrailSpec,
} from './forcedMoveTrails';
import { SPECK_EFFECT_TYPE } from './specks';
import type { Effect } from './Effect';
import type { Unit } from '../units/Unit';
import type { KnockbackState } from '../units/unitTypes';
import type { HoverFlightState } from '../units/hoverFlight';

const TRAIL: ForcedMoveTrailSpec = {
    perPx: 0.5,
    spreadFrac: 0.5,
    style: { primaryColor: 0x6d28d9, secondaryColor: 0xfde68a },
};
registerForcedMoveTrail('test_trail_ability', TRAIL);

function knockback(abilityId: string): KnockbackState {
    return {
        knockbackVector: { x: 100, y: 0 },
        knockbackAirTime: 0.2,
        knockbackSlideTime: 0,
        knockbackSource: { unitId: 'caster', abilityId },
        knockbackElapsed: 0,
    };
}

function fakeUnit(over: Partial<Unit> = {}): Unit {
    return {
        id: 'mover',
        x: 0,
        y: 0,
        radius: 20,
        active: true,
        hoverFlight: null,
        knockback: null,
        isAlive: () => true,
        ...over,
    } as unknown as Unit;
}

function runMoving(system: ForcedMoveTrailSystem, unit: Unit, frames: number, stepPx: number): Effect[] {
    const out: Effect[] = [];
    for (let i = 0; i < frames; i++) {
        system.update([unit], (fx) => out.push(fx));
        (unit as { x: number }).x += stepPx;
    }
    return out;
}

describe('forcedMoveSourceAbilityId', () => {
    it('reads a hover flight only while it is in flight, else the knockback', () => {
        const flight = { phase: 'flight', source: { unitId: 'c', abilityId: 'fling' } } as HoverFlightState;
        expect(forcedMoveSourceAbilityId({ hoverFlight: flight, knockback: null })).toBe('fling');
        const lift = { ...flight, phase: 'lift' } as HoverFlightState;
        expect(forcedMoveSourceAbilityId({ hoverFlight: lift, knockback: null })).toBeNull();
        expect(forcedMoveSourceAbilityId({ hoverFlight: null, knockback: knockback('pull') })).toBe('pull');
    });
});

describe('ForcedMoveTrailSystem', () => {
    it('lays specks along the path of a unit carried by a registered ability, by distance travelled', () => {
        const unit = fakeUnit({ knockback: knockback('test_trail_ability') });
        const fx = runMoving(new ForcedMoveTrailSystem(), unit, 11, 10);
        // 10 frames of 10 px after the first (which only records the start) at 0.5 per px.
        expect(fx).toHaveLength(50);
        expect(fx.every((e) => e.effectType === SPECK_EFFECT_TYPE)).toBe(true);
        for (const e of fx) {
            expect(e.x).toBeGreaterThanOrEqual(0);
            expect(e.x).toBeLessThanOrEqual(100);
            expect(Math.abs(e.y)).toBeLessThanOrEqual(unit.radius * TRAIL.spreadFrac);
        }
    });

    it('leaves nothing behind knockbacks from abilities without a trail, or standing units', () => {
        expect(runMoving(new ForcedMoveTrailSystem(), fakeUnit({ knockback: knockback('other') }), 10, 10)).toHaveLength(0);
        expect(runMoving(new ForcedMoveTrailSystem(), fakeUnit(), 10, 10)).toHaveLength(0);
    });

    it('does not lay a line across the jump from before the carry started', () => {
        const system = new ForcedMoveTrailSystem();
        const unit = fakeUnit();
        runMoving(system, unit, 5, 10);
        (unit as { knockback: KnockbackState | null }).knockback = knockback('test_trail_ability');
        (unit as { x: number }).x = 500;
        const out: Effect[] = [];
        system.update([unit], (fx) => out.push(fx));
        expect(out).toHaveLength(0);
    });
});
