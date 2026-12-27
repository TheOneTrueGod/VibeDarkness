import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CampaignCharacter } from '../../../../character_defs/CampaignCharacter';
import type { MinionBattlesApi } from '../../../../api/minionBattlesApi';
import {
    addQuestPrepAbility,
    buildPrepAbilityPool,
    fillEmptyPrepSlotsWithNewAbilities,
    isMissionPrepAbilityReady,
    isMissionPrepReadOnly,
    isQuestPrepSlotsFull,
    moveQuestPrepAbility,
    needsMissionAbilitySelection,
    placeQuestPrepAbilityAt,
    readOnlyPrepSelection,
    PREP_ABILITY_SLOT_COUNT,
    removeQuestPrepAbility,
    resolveInitialMissionSelection,
} from '../../../../storylines/questPrepLoadout';
import { createDefaultLoadoutSaver, type DefaultLoadoutSaver } from './defaultLoadoutSaver';
import type { PrepLoadoutConfig } from './prepLoadoutConfig';

interface UsePrepLoadoutParams {
    api: MinionBattlesApi;
    playerId: string;
    character: CampaignCharacter;
    /** Equipment that counts in this mission (normally the character's own). */
    equipment: readonly string[];
    config: PrepLoadoutConfig;
    /** Lobby-synced primary picks by player id (the map named by `config.lobbyField`). */
    loadoutsByPlayer: Record<string, string[]>;
}

/**
 * Local + lobby sync for prep ability slots (Quest Prep and Prepare Carefully).
 * Equipment abilities are always in the loadout and can only be reordered.
 * Under/at cap: read-only (every selectable primary brought; order is still the player's).
 * Over cap: the player picks up to PREP_ABILITY_SLOT_COUNT. Empty lobby → remembered picks, else
 * the first PREP_ABILITY_SLOT_COUNT selectable. Player picks and reorders are also saved as the
 * character's default loadout (`lastMissionAbilityIds`), which seeds the next mission's prep.
 */
export function usePrepLoadout({
    api,
    playerId,
    character,
    equipment,
    config,
    loadoutsByPlayer,
}: UsePrepLoadoutParams) {
    const { lobbyField, rememberedAbilityIds, requireCompleteLoadout } = config;

    const { accessibleIds, selectableIds, grantedIds, configurableIds } = useMemo(
        () => buildPrepAbilityPool(equipment, character.researchTrees),
        [equipment, character.researchTrees],
    );

    const readOnly = isMissionPrepReadOnly(configurableIds.length);
    const selectionRequired = needsMissionAbilitySelection(configurableIds.length);

    const defaultSelection = useMemo(
        () => resolveInitialMissionSelection(selectableIds, rememberedAbilityIds, grantedIds),
        [selectableIds, rememberedAbilityIds, grantedIds],
    );

    const serverPrimaries = loadoutsByPlayer[playerId];
    const [localPrimaries, setLocalPrimaries] = useState<string[]>(
        () => (serverPrimaries && serverPrimaries.length > 0 ? serverPrimaries : defaultSelection),
    );
    const syncingRef = useRef(false);
    const lastPushedRef = useRef<string>(
        JSON.stringify(serverPrimaries && serverPrimaries.length > 0 ? serverPrimaries : defaultSelection),
    );
    const seededRef = useRef(false);

    // One saver per character (the provider is not keyed by character, so a switch rebuilds it).
    const defaultSaverRef = useRef<{ characterId: string; saver: DefaultLoadoutSaver } | null>(null);
    if (defaultSaverRef.current?.characterId !== character.id) {
        const characterId = character.id;
        defaultSaverRef.current = {
            characterId,
            saver: createDefaultLoadoutSaver(
                (ids) => api.updateCharacter(characterId, { lastMissionAbilityIds: ids }),
                character.lastMissionAbilityIds,
            ),
        };
    }
    const saveDefaultLoadout = useCallback((picks: string[]) => {
        void defaultSaverRef.current?.saver.save(picks);
    }, []);

    const pushLoadout = useCallback(
        async (next: string[], { saveAsDefault = false }: { saveAsDefault?: boolean } = {}) => {
            const toPush = readOnly ? readOnlyPrepSelection(next, selectableIds) : next;
            if (saveAsDefault) saveDefaultLoadout(toPush);
            const key = JSON.stringify(toPush);
            if (key === lastPushedRef.current && key === JSON.stringify(localPrimaries)) {
                return;
            }
            lastPushedRef.current = key;
            syncingRef.current = true;
            setLocalPrimaries(toPush);
            try {
                await api.updateGameState({
                    [lobbyField]: {
                        ...loadoutsByPlayer,
                        [playerId]: toPush,
                    },
                });
            } catch (e) {
                console.warn(`Failed to sync prep loadout (${lobbyField}):`, e);
            } finally {
                syncingRef.current = false;
            }
        },
        [api, playerId, lobbyField, loadoutsByPlayer, readOnly, selectableIds, localPrimaries, saveDefaultLoadout],
    );

    // Seed lobby state once when empty (read-only auto-fill or remembered picks).
    useEffect(() => {
        if (seededRef.current) return;
        seededRef.current = true;
        if (serverPrimaries && serverPrimaries.length > 0) return;
        if (defaultSelection.length === 0) return;
        void pushLoadout(defaultSelection);
    }, [serverPrimaries, defaultSelection, pushLoadout]);

    // Equipment changes swap abilities: picks no longer selectable leave, and equipment abilities are
    // always in (a new one takes the slot of the one it replaced). Under/at cap, everything is in.
    useEffect(() => {
        const kept = fillEmptyPrepSlotsWithNewAbilities(localPrimaries, selectableIds, selectableIds, grantedIds);
        const next = readOnly ? readOnlyPrepSelection(kept, selectableIds) : kept;
        if (JSON.stringify(localPrimaries) === JSON.stringify(next)) return;
        void pushLoadout(next);
    }, [readOnly, selectableIds, grantedIds, localPrimaries, pushLoadout]);

    // Pull remote updates when not mid-push.
    useEffect(() => {
        if (syncingRef.current) return;
        if (!serverPrimaries) return;
        const key = JSON.stringify(serverPrimaries);
        if (key === lastPushedRef.current) {
            setLocalPrimaries(serverPrimaries);
        } else if (key !== JSON.stringify(localPrimaries)) {
            setLocalPrimaries(serverPrimaries);
            lastPushedRef.current = key;
        }
    }, [serverPrimaries, localPrimaries]);

    const slotsFull = isQuestPrepSlotsFull(localPrimaries, grantedIds);
    const abilityReady = !requireCompleteLoadout || isMissionPrepAbilityReady(localPrimaries, selectableIds, grantedIds);

    const addAbility = useCallback(
        (abilityId: string) => {
            if (readOnly) return;
            const next = addQuestPrepAbility(localPrimaries, abilityId, grantedIds);
            if (next.length === localPrimaries.length) return;
            void pushLoadout(next, { saveAsDefault: true });
        },
        [localPrimaries, pushLoadout, readOnly, grantedIds],
    );

    const removeAbility = useCallback(
        (abilityId: string) => {
            if (readOnly) return;
            const next = removeQuestPrepAbility(localPrimaries, abilityId, grantedIds);
            if (next.length === localPrimaries.length) return;
            void pushLoadout(next, { saveAsDefault: true });
        },
        [localPrimaries, pushLoadout, readOnly, grantedIds],
    );

    // Drag from the picker onto a slot: swap out that slot's primary (or fill an empty slot).
    const placeAbility = useCallback(
        (slotIndex: number, abilityId: string) => {
            if (readOnly) return;
            const next = placeQuestPrepAbilityAt(localPrimaries, slotIndex, abilityId, grantedIds);
            if (JSON.stringify(next) === JSON.stringify(localPrimaries)) return;
            void pushLoadout(next, { saveAsDefault: true });
        },
        [localPrimaries, pushLoadout, readOnly, grantedIds],
    );

    // Reordering is allowed even when read-only: the set is locked, the order is the player's.
    const moveAbility = useCallback(
        (fromIndex: number, insertIndex: number) => {
            const next = moveQuestPrepAbility(localPrimaries, fromIndex, insertIndex);
            if (JSON.stringify(next) === JSON.stringify(localPrimaries)) return;
            void pushLoadout(next, { saveAsDefault: true });
        },
        [localPrimaries, pushLoadout],
    );

    return {
        selectedPrimaryIds: localPrimaries,
        selectableIds,
        accessibleIds,
        slotsFull,
        grantedIds,
        configurableIds,
        slotCount: PREP_ABILITY_SLOT_COUNT + grantedIds.length,
        readOnly,
        selectionRequired,
        abilityReady,
        addAbility,
        removeAbility,
        placeAbility,
        moveAbility,
    };
}
