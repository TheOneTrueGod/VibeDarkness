/**
 * Shared uses: an ability that spends and shows another ability's uses instead of its own.
 *
 * A conjured weapon's secondary attack (Throw Sword, Whirl, Burst) shares its basic attack's uses, so
 * either one spends from the same pool and both cards show the same pips. Content registers the pairs
 * (`registerSharedUses`); `abilityUses.ts` reads them when checking, spending, adding and recovering uses.
 *
 * The sharing ability keeps its own runtime entry, mirrored from the pool owner by `syncSharedUses`,
 * so every reader of `abilityRuntime[id]` (the bar, tooltips, the timeline) sees the pool's numbers.
 * Nothing new is serialized: the mirror is rebuilt from the owner on the next sync.
 */
import type { Unit } from '../game/units/Unit';

const POOL_BY_ABILITY = new Map<string, string>();

/** `abilityId` spends and shows the uses of `poolAbilityId`. Re-registering replaces the pair. */
export function registerSharedUses(abilityId: string, poolAbilityId: string): void {
    if (abilityId === poolAbilityId) return;
    POOL_BY_ABILITY.set(abilityId, poolAbilityId);
}

/** The ability whose uses `abilityId` spends: its pool owner, or itself. */
export function getUsesPoolAbilityId(abilityId: string): string {
    return POOL_BY_ABILITY.get(abilityId) ?? abilityId;
}

/** True when `abilityId` spends another ability's uses. */
export function sharesUses(abilityId: string): boolean {
    return POOL_BY_ABILITY.has(abilityId);
}

/** Copy each pool owner's uses onto the abilities that share them. Owners without a runtime entry are skipped. */
export function syncSharedUses(unit: Unit): void {
    if (POOL_BY_ABILITY.size === 0) return;
    for (const [abilityId, poolAbilityId] of POOL_BY_ABILITY) {
        const runtime = unit.abilityRuntime[abilityId];
        const pool = unit.abilityRuntime[poolAbilityId];
        if (!runtime || !pool) continue;
        runtime.maxUses = pool.maxUses;
        runtime.currentUses = pool.currentUses;
        runtime.recoveryElapsed = pool.recoveryElapsed;
    }
}
