import type { Unit } from './Unit';
import type { EventBus } from '../EventBus';

/** Where a heal reports itself. With it, the heal fires `unit_healed` (green number, fingerprint). */
export interface HealFeedback {
    eventBus: EventBus;
    sourceUnitId?: string | null;
}

/**
 * Apply a heal to a unit, capped at `getEffectiveMaxHp()` (injury comes from damage, see `injury.ts`).
 * The only place hp should increase from healing anywhere in the codebase.
 * Returns the actual amount healed.
 * Pass `feedback` so the heal shows a green number; continuous drips leave it out.
 */
export function applyHeal(unit: Unit, amount: number, feedback?: HealFeedback): number {
    if (amount <= 0 || !unit.isAlive()) return 0;
    const actualHeal = Math.max(0, Math.min(amount, unit.getEffectiveMaxHp() - unit.hp));
    if (actualHeal <= 0) return 0;

    unit.hp += actualHeal;
    feedback?.eventBus.emit('unit_healed', {
        unitId: unit.id,
        amount: actualHeal,
        sourceUnitId: feedback.sourceUnitId ?? null,
    });
    return actualHeal;
}
