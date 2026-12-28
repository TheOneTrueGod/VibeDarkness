import React from 'react';
import { PrepAbilityPicker } from './PrepAbilityPicker';
import { usePrepEquipmentContext } from './PrepEquipmentContext';
import { PrepEquipmentList } from './PrepEquipmentList';
import { usePrepLoadoutContext } from './PrepLoadoutContext';

/** Known Abilities is up: there are more of them than slots, and the equipment list is not in its place. */
export function useKnownAbilitiesShown(): boolean {
    const { selectionRequired } = usePrepLoadoutContext();
    const { listOpen } = usePrepEquipmentContext();
    return selectionRequired && !listOpen;
}

/**
 * Center of the Prepare screen (side-quest Quest Prep and regular missions), above the bar: the equipment list while it
 * is open, else Known Abilities. With nothing to choose, the backdrop shows. `children` go between it and the bar.
 */
export function PrepCenter({ children }: { children?: React.ReactNode }) {
    const { listOpen } = usePrepEquipmentContext();
    const knownAbilitiesShown = useKnownAbilitiesShown();
    return (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-end gap-2 pt-3">
            {listOpen ? <PrepEquipmentList /> : knownAbilitiesShown && <PrepAbilityPicker />}
            {children}
        </div>
    );
}
