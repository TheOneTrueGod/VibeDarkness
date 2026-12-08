import { describe, expect, it } from 'vitest';
import { canStartDragPan } from './canStartDragPan';
import { FINAL_MOVE_LABEL } from '../../game/interaction/finalMovePause';

describe('canStartDragPan', () => {
    it('pans when nothing is being aimed', () => {
        expect(canStartDragPan({ selectedAbility: null }, { waitingForTargetInput: null })).toBe(true);
    });

    it('does not pan while an ability is selected', () => {
        expect(canStartDragPan({ selectedAbility: {} }, { waitingForTargetInput: null })).toBe(false);
    });

    it('does not pan while the engine waits for a target pick', () => {
        const engine = { waitingForTargetInput: { label: 'target', unitId: 'u', abilityId: 'a' } };
        expect(canStartDragPan(null, engine)).toBe(false);
    });

    it('pans at the final-move pause', () => {
        const engine = { waitingForTargetInput: { label: FINAL_MOVE_LABEL, unitId: 'u', abilityId: 'a' } };
        expect(canStartDragPan({ selectedAbility: null }, engine)).toBe(true);
        expect(canStartDragPan({ selectedAbility: {} }, engine)).toBe(true);
    });
});
