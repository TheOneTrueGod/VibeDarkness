import { describe, it, expect } from 'vitest';
import {
    AbilityPhase,
    firstFiringConditionalCancel,
    type AbilityTimingEntry,
    type AbilityTimingInterval,
    type ConditionalCancelConditionContext,
    type ConditionalCancelDef,
} from '../abilityTimings';
import { applyComboGrantToTimings } from './applyComboGrant';

const ABILITY_ID = 'test_combo_ability';

function plainTimings(): AbilityTimingInterval[] {
    return [
        { id: 'windup', start: 0, end: 0.3, abilityPhase: AbilityPhase.Windup },
        { id: 'active', start: 0.3, end: 0.4, abilityPhase: AbilityPhase.Active },
        { id: 'cooldown', start: 0.4, end: 1.6, abilityPhase: AbilityPhase.Cooldown },
    ];
}

function casterWith(mod: Record<string, unknown> | undefined): unknown {
    return { abilityModifiers: mod ? { [ABILITY_ID]: mod } : {} };
}

describe('applyComboGrantToTimings', () => {
    it('returns the same reference when there is no grant', () => {
        const entries = plainTimings();
        expect(applyComboGrantToTimings(entries, casterWith(undefined), ABILITY_ID)).toBe(entries);
        expect(applyComboGrantToTimings(entries, undefined, ABILITY_ID)).toBe(entries);
        expect(applyComboGrantToTimings(entries, {}, ABILITY_ID)).toBe(entries);
    });

    it('opens a combo window before the last cooldown for an unlimited grant', () => {
        const entries = plainTimings();
        const out = applyComboGrantToTimings(entries, casterWith({ comboUnlimited: true }), ABILITY_ID) as AbilityTimingInterval[];
        const lingerIdx = out.findIndex((t) => t.id.includes('_combo_cancel_linger'));
        expect(lingerIdx).toBeGreaterThan(-1);
        expect(out[lingerIdx]!.conditionalCancel).toBeDefined();
        expect(out[lingerIdx + 1]!.id).toBe('cooldown');
        expect(out[lingerIdx + 1]!.start).toBeCloseTo(out[lingerIdx]!.end);
    });

    it('is idempotent on a second application', () => {
        const caster = casterWith({ comboUnlimited: true });
        const once = applyComboGrantToTimings(plainTimings(), caster, ABILITY_ID);
        expect(applyComboGrantToTimings(once, caster, ABILITY_ID)).toBe(once);
    });

    it('leaves an ability with no Cooldown interval unchanged', () => {
        const entries: AbilityTimingEntry[] = [
            { id: 'windup', start: 0, end: 0.3, abilityPhase: AbilityPhase.Windup },
            { id: 'active', start: 0.3, end: 0.4, abilityPhase: AbilityPhase.Active },
        ];
        expect(applyComboGrantToTimings(entries, casterWith({ comboMax: 2 }), ABILITY_ID)).toBe(entries);
    });

    describe('when the card already decides something where its last Cooldown starts (Collapse)', () => {
        const meleeCancel: ConditionalCancelDef = { condition: () => true, abilityTagFilter: ['melee'] };

        function timingsWithDecision(): AbilityTimingInterval[] {
            return [
                { id: 'windup', start: 0, end: 0.3, abilityPhase: AbilityPhase.Windup },
                { id: 'release', start: 0.3, end: 0.32, abilityPhase: AbilityPhase.Active },
                { id: 'combo_window', start: 0.32, end: 0.6, abilityPhase: AbilityPhase.Active, conditionalCancel: meleeCancel },
                { id: 'cooldown', start: 0.6, end: 1.0, abilityPhase: AbilityPhase.Cooldown },
            ];
        }

        function contextFor(mod: Record<string, unknown>, chain: string[] = []): ConditionalCancelConditionContext {
            return {
                caster: {
                    abilityModifiers: { [ABILITY_ID]: mod },
                    activeAbilities: [{ abilityId: ABILITY_ID, comboChainIds: chain }],
                },
                abilityId: ABILITY_ID,
            } as unknown as ConditionalCancelConditionContext;
        }

        it('shares that decision: Combo first, the card cancel as its fallback, no linger, timings unshifted', () => {
            const out = applyComboGrantToTimings(timingsWithDecision(), casterWith({ comboMax: 3 }), ABILITY_ID) as AbilityTimingInterval[];
            expect(out.map((t) => [t.id, t.start, t.end])).toEqual(timingsWithDecision().map((t) => [t.id, t.start, t.end]));
            const cc = out.find((t) => t.id === 'combo_window')!.conditionalCancel!;
            expect(cc.abilityTagFilter).toBeUndefined();
            expect(cc.followUpDefault).toBe('same_ability');
            expect(cc.orElse).toBe(meleeCancel);
        });

        it('is idempotent, and gives a cast the same def every tick', () => {
            const caster = casterWith({ comboMax: 3 });
            const once = applyComboGrantToTimings(timingsWithDecision(), caster, ABILITY_ID);
            expect(applyComboGrantToTimings(once, caster, ABILITY_ID)).toBe(once);
            const again = applyComboGrantToTimings(timingsWithDecision(), caster, ABILITY_ID) as AbilityTimingInterval[];
            const find = (ts: AbilityTimingEntry[]) => (ts as AbilityTimingInterval[]).find((t) => t.id === 'combo_window')!.conditionalCancel;
            expect(find(again)).toBe(find(once));
        });

        it('fires the Combo while the chain is open, then falls back to the card cancel once it is spent', () => {
            const out = applyComboGrantToTimings(timingsWithDecision(), casterWith({ comboMax: 2 }), ABILITY_ID) as AbilityTimingInterval[];
            const cc = out.find((t) => t.id === 'combo_window')!.conditionalCancel!;
            const open = firstFiringConditionalCancel(cc, contextFor({ comboMax: 2 }));
            expect(open.def).toBe(cc);
            // comboMax 2: the second appearance in the chain ends it.
            const spent = firstFiringConditionalCancel(cc, contextFor({ comboMax: 2 }, [ABILITY_ID]));
            expect(spent.def).toBe(meleeCancel);
        });

        it('skips a def the caller does not accept (no eligible follow-up) and reports the condition held', () => {
            const out = applyComboGrantToTimings(timingsWithDecision(), casterWith({ comboMax: 3 }), ABILITY_ID) as AbilityTimingInterval[];
            const cc = out.find((t) => t.id === 'combo_window')!.conditionalCancel!;
            const none = firstFiringConditionalCancel(cc, contextFor({ comboMax: 3 }), () => false);
            expect(none).toEqual({ def: null, conditionMet: true });
            const meleeOnly = firstFiringConditionalCancel(cc, contextFor({ comboMax: 3 }), (d) => d === meleeCancel);
            expect(meleeOnly.def).toBe(meleeCancel);
        });
    });
});
