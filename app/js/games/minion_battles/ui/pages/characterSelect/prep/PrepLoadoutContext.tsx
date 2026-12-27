import React, { createContext, useContext, useEffect } from 'react';
import type { CampaignCharacter } from '../../../../character_defs/CampaignCharacter';
import type { MinionBattlesApi } from '../../../../api/minionBattlesApi';
import type { PrepLoadoutConfig } from './prepLoadoutConfig';
import { usePrepLoadout } from './usePrepLoadout';

type PrepLoadoutValue = ReturnType<typeof usePrepLoadout> & {
    character: CampaignCharacter;
};

const PrepLoadoutContext = createContext<PrepLoadoutValue | null>(null);

export function PrepLoadoutProvider({
    api,
    playerId,
    character,
    equipment,
    config,
    loadoutsByPlayer,
    onSelectedPrimaryIdsChange,
    onAbilityReadyChange,
    onSelectionRequiredChange,
    children,
}: {
    api: MinionBattlesApi;
    playerId: string;
    character: CampaignCharacter;
    /** Equipment that counts in this mission (normally the character's own). */
    equipment: readonly string[];
    config: PrepLoadoutConfig;
    loadoutsByPlayer: Record<string, string[]>;
    /** Mirror local primaries for Ready/freeze (avoids lobby sync race). */
    onSelectedPrimaryIdsChange?: (ids: string[]) => void;
    onAbilityReadyChange?: (ready: boolean) => void;
    /** More abilities are selectable than fit in the slots (the player must choose). */
    onSelectionRequiredChange?: (required: boolean) => void;
    children: React.ReactNode;
}) {
    const loadout = usePrepLoadout({
        api,
        playerId,
        character,
        equipment,
        config,
        loadoutsByPlayer,
    });
    useEffect(() => {
        onSelectedPrimaryIdsChange?.(loadout.selectedPrimaryIds);
    }, [loadout.selectedPrimaryIds, onSelectedPrimaryIdsChange]);
    useEffect(() => {
        onAbilityReadyChange?.(loadout.abilityReady);
    }, [loadout.abilityReady, onAbilityReadyChange]);
    useEffect(() => {
        onSelectionRequiredChange?.(loadout.selectionRequired);
    }, [loadout.selectionRequired, onSelectionRequiredChange]);
    return (
        <PrepLoadoutContext.Provider value={{ ...loadout, character }}>
            {children}
        </PrepLoadoutContext.Provider>
    );
}

export function usePrepLoadoutContext(): PrepLoadoutValue {
    const ctx = useContext(PrepLoadoutContext);
    if (!ctx) {
        throw new Error('usePrepLoadoutContext must be used within PrepLoadoutProvider');
    }
    return ctx;
}
