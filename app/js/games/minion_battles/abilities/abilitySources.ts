/**
 * Which equipped item put each ability on a hero's bar, so the battle dock can sort the hand into
 * weapons, powers and items without changing the hand itself.
 */
import type { Unit } from '../game/units/Unit';
import { getAbility } from './AbilityRegistry';

export type AbilityBarSection = 'weapon' | 'power' | 'utility';

/** Which equipped item put an ability on the bar. */
export interface AbilitySource {
    abilityId: string;
    slot: 'weapon' | 'utility';
    /** Null when it stands for no item: a weapon's secondary card (Punch), weapon research, or a weapon skill. */
    itemId: string | null;
}

type SourcedUnit = Pick<Unit, 'abilitySources' | 'abilityRuntime'>;

/** Follows swaps: a swap-network ability and a nested card's fallback count as the ability they stand in for. */
export function abilitySourceOf(unit: SourcedUnit, abilityId: string): AbilitySource | null {
    let id = abilityId;
    const seen = new Set<string>();
    while (!seen.has(id)) {
        seen.add(id);
        const direct = unit.abilitySources.find((source) => source.abilityId === id);
        if (direct) return direct;
        const replacedId = unit.abilityRuntime[id]?.replacedAbilityId;
        if (!replacedId) break;
        id = replacedId;
    }
    return (
        unit.abilitySources.find(
            (source) => getAbility(source.abilityId)?.keywords?.nestedCard?.fallbackAbilityId === id,
        ) ?? null
    );
}

export function abilityBarSectionOf(unit: SourcedUnit, abilityId: string): AbilityBarSection {
    return abilitySourceOf(unit, abilityId)?.slot ?? 'power';
}

/** The hand indexes of each section's cards, in the hand's order. `slotAbilityIds` is the hand, by each card's own ability. */
export function handBySection(unit: SourcedUnit, slotAbilityIds: readonly string[]): Record<AbilityBarSection, number[]> {
    const sections: Record<AbilityBarSection, number[]> = { weapon: [], power: [], utility: [] };
    slotAbilityIds.forEach((id, handIndex) => sections[abilityBarSectionOf(unit, id)].push(handIndex));
    return sections;
}
