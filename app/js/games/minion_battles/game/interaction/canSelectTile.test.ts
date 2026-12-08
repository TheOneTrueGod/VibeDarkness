import { describe, expect, it } from 'vitest';
import { canSelectTile } from './canSelectTile';
import { FINAL_MOVE_LABEL } from './finalMovePause';

const notPaused = { waitingForTargetInput: null };

describe('canSelectTile', () => {
    it('selects when nothing is selected and the engine is not paused', () => {
        expect(canSelectTile({ selectedAbility: null }, notPaused)).toBe(true);
        expect(canSelectTile(null, notPaused)).toBe(true);
    });

    it('does not select while an ability is selected', () => {
        expect(canSelectTile({ selectedAbility: {} }, notPaused)).toBe(false);
    });

    it('selects at the normal order pause (waitingForOrders, no target input)', () => {
        const engine = { waitingForTargetInput: null, waitingForOrders: { atTick: 3, waiters: [] } };
        expect(canSelectTile({ selectedAbility: null }, engine)).toBe(true);
    });

    it('selects at the final-move pause', () => {
        const engine = { waitingForTargetInput: { label: FINAL_MOVE_LABEL, unitId: 'u', abilityId: 'a' } };
        expect(canSelectTile({ selectedAbility: null }, engine)).toBe(true);
    });

    it('does not select at an aim pause', () => {
        const engine = { waitingForTargetInput: { label: 'target', unitId: 'u', abilityId: 'a' } };
        expect(canSelectTile({ selectedAbility: null }, engine)).toBe(false);
    });

    it('does not select at a conditional-cancel (Combo) decision', () => {
        expect(canSelectTile(null, notPaused, { atConditionalCancelDecision: true })).toBe(false);
    });

    it('does not select at a missing-pick decision', () => {
        expect(canSelectTile(null, notPaused, { atMissingPickDecision: true })).toBe(false);
    });
});
