import { describe, expect, it } from 'vitest';
import { AbilityPhase, type AbilityTimingInterval } from './abilityTimings';
import { formatSimplifiedTimelineSeconds, simplifyAbilityTimeline } from './simplifiedAbilityTimeline';

function interval(id: string, start: number, end: number, abilityPhase: AbilityPhase, tags?: AbilityTimingInterval['tags']): AbilityTimingInterval {
    return { id, start, end, abilityPhase, tags };
}

describe('simplifyAbilityTimeline', () => {
    it('splits around the active window', () => {
        expect(
            simplifyAbilityTimeline([
                interval('w', 0, 0.5, AbilityPhase.Windup),
                interval('a', 0.5, 0.7, AbilityPhase.Active),
                interval('c', 0.7, 2, AbilityPhase.Cooldown),
            ]),
        ).toEqual({ windup: 0.5, active: expect.closeTo(0.2), cooldown: expect.closeTo(1.3) });
    });

    it('spans every active interval, gaps included, and counts iframes as active', () => {
        const t = simplifyAbilityTimeline([
            interval('w', 0, 0.3, AbilityPhase.Windup),
            interval('dodge', 0.3, 0.6, AbilityPhase.Windup, ['iframe']),
            interval('gap', 0.6, 0.8, AbilityPhase.Windup),
            interval('hit', 0.8, 1, AbilityPhase.Active),
            interval('c', 1, 1.5, AbilityPhase.CoopCooldown),
        ]);
        expect(t.windup).toBeCloseTo(0.3);
        expect(t.active).toBeCloseTo(0.7);
        expect(t.cooldown).toBeCloseTo(0.5);
    });

    it('is all windup with no active interval', () => {
        expect(simplifyAbilityTimeline([interval('w', 0, 1, AbilityPhase.Waiting)])).toEqual({ windup: 1, active: 0, cooldown: 0 });
    });
});

describe('formatSimplifiedTimelineSeconds', () => {
    it('shows tenths under 2 seconds and whole seconds from 2', () => {
        expect(formatSimplifiedTimelineSeconds(0.44)).toBe('0.4s');
        expect(formatSimplifiedTimelineSeconds(1)).toBe('1.0s');
        expect(formatSimplifiedTimelineSeconds(1.96)).toBe('2s');
        expect(formatSimplifiedTimelineSeconds(2)).toBe('2s');
        expect(formatSimplifiedTimelineSeconds(3.6)).toBe('4s');
    });
});
