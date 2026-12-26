/** Uses this round by `unitId:abilityId`; only pairs with at least one use. */
export type SerializedAbilityUses = Record<string, number>;

/** How often each unit has used each ability this round (`aiSettings.maxUsesPerRound`). Saved in checkpoints. */
export class AbilityUseTracker {
    private abilityUsesThisRound: Map<string, number> = new Map();

    trackAbilityUse(unitId: string, abilityId: string): void {
        const key = `${unitId}:${abilityId}`;
        this.abilityUsesThisRound.set(key, (this.abilityUsesThisRound.get(key) ?? 0) + 1);
    }

    getAbilityUsesThisRound(unitId: string, abilityId: string): number {
        return this.abilityUsesThisRound.get(`${unitId}:${abilityId}`) ?? 0;
    }

    clearAbilityUses(): void {
        this.abilityUsesThisRound.clear();
    }

    /** Null when nothing was used yet this round, so the save has no key for it. */
    toJSON(): SerializedAbilityUses | null {
        return this.abilityUsesThisRound.size === 0 ? null : Object.fromEntries(this.abilityUsesThisRound);
    }

    restoreFromJSON(data: SerializedAbilityUses | null | undefined): void {
        this.abilityUsesThisRound = new Map(Object.entries(data ?? {}));
    }
}
