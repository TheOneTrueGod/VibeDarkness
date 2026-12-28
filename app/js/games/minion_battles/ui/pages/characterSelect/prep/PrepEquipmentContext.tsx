import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { CampaignState } from '../../../../../../types';
import { hasEquipmentSystem, type AccountKnowledgeMap } from '../../../../../../accountKnowledge';
import type { MinionBattlesApi } from '../../../../api/minionBattlesApi';
import type { CampaignCharacter } from '../../../../character_defs/CampaignCharacter';
import { setEquipmentInSlot } from '../../../../character_defs/items';
import {
    buildEquipmentUpdate,
    canItemFillSlot,
    filterEquipmentMenuItemIds,
    getEquipmentFilters,
    getInventoryItemIds,
    getVisibleSlotDescriptors,
    isEquipmentLockedByQuest,
    WEAPON_FIRST_SLOT_ORDER,
    type EQUIPMENT_FILTERS,
    type VisibleEquipmentSlot,
} from '../../../../character_defs/items/equipmentSlots';
import type { EquipmentSlotType } from '../../../../character_defs/items/types';
import { findRunById } from '../../../../storylines/activeQuestRuns';
import type { QuestLobbyFields } from '../../../../storylines/questLobby';

/** Prepare-screen equipment: the slots on the bar and the equipment list share this. */
export interface PrepEquipmentValue {
    equipment: string[];
    /** Slots the player can see (knowledge-locked ones flagged), weapons first (Prepare order). */
    slots: VisibleEquipmentSlot[];
    /**
     * Items the player owns that equipment menus list (equipped ones included; the list greys
     * those out). Items for slot types the player can't customize are left out.
     */
    inventoryItemIds: string[];
    /** Filter buttons to offer (slot-type filters drop while that type is locked). */
    filters: typeof EQUIPMENT_FILTERS;
    /** Equipment as last saved, which the ability picks are worked out from. */
    savedEquipment: readonly string[];
    /** False while the quest lock applies; slots and list become read-only. */
    canEdit: boolean;
    /** The player knows about equipment, so the list can be opened. */
    listAvailable: boolean;
    listOpen: boolean;
    setListOpen: (open: boolean) => void;
    saving: boolean;
    /** Whether some visible, unlocked slot accepts `itemId` (otherwise the list greys it out). */
    hasSlotFor: (itemId: string) => boolean;
    /** Item currently being dragged from the list (lights up slots that accept it). */
    draggingItemId: string | null;
    setDraggingItemId: (itemId: string | null) => void;
    /** Equip `itemId` into a visible, unlocked slot; ignored when it doesn't fit or editing is locked. */
    equip: (slot: EquipmentSlotType, itemId: string, slotIndex?: number) => void;
}

const PrepEquipmentContext = createContext<PrepEquipmentValue | null>(null);

export function PrepEquipmentProvider({
    api,
    character,
    campaign,
    knowledge,
    isAdmin,
    onSaved,
    listDisabled = false,
    questRunId,
    questSlotIndex,
    children,
}: {
    api: MinionBattlesApi;
    character: CampaignCharacter;
    /** Lobby quest run id — selects this lobby's run for prep equipment lock. */
    questRunId?: string | null;
    questSlotIndex?: QuestLobbyFields['questSlotIndex'] | null;
    campaign: CampaignState | null | undefined;
    /** The local player's account knowledge (unlocks knowledge-gated slots and menu items). */
    knowledge: AccountKnowledgeMap;
    isAdmin: boolean;
    /** Called after a successful save so the lobby refreshes the character (and its abilities). */
    onSaved?: () => void;
    /** Another view (Edit Character, Edit Modifiers) has the equipment list's place. */
    listDisabled?: boolean;
    children: React.ReactNode;
}) {
    const [equipment, setEquipment] = useState<string[]>(() => [...character.equipment]);
    const [saving, setSaving] = useState(false);
    const [draggingItemId, setDraggingItemId] = useState<string | null>(null);

    useEffect(() => {
        setEquipment([...character.equipment]);
    }, [character.equipment]);

    const questRun = useMemo(
        () => (questRunId ? findRunById(character.activeQuestRuns, questRunId) : undefined),
        [character.activeQuestRuns, questRunId],
    );
    const [listOpen, setListOpen] = useState(false);
    const knowsEquipment = hasEquipmentSystem(knowledge, isAdmin);
    const listAvailable = knowsEquipment && !listDisabled;
    const canEdit = knowsEquipment && !isEquipmentLockedByQuest(isAdmin, {
        questSlotIndex: questSlotIndex ?? null,
        questRun,
    });
    const slots = useMemo(
        () => getVisibleSlotDescriptors(equipment, knowledge, WEAPON_FIRST_SLOT_ORDER),
        [equipment, knowledge],
    );
    const hasSlotFor = useCallback(
        (itemId: string) => slots.some((slot) => !slot.locked && canItemFillSlot(itemId, slot.type)),
        [slots],
    );
    const inventoryItemIds = useMemo(
        () => filterEquipmentMenuItemIds(getInventoryItemIds(campaign, isAdmin), knowledge),
        [campaign, isAdmin, knowledge],
    );
    const filters = useMemo(() => getEquipmentFilters(knowledge), [knowledge]);

    const equip = useCallback(
        (slot: EquipmentSlotType, itemId: string, slotIndex?: number) => {
            if (!canEdit || !canItemFillSlot(itemId, slot)) return;
            if (!slots.some((s) => !s.locked && s.type === slot && (s.index ?? 0) === (slotIndex ?? 0))) return;
            const previous = equipment;
            const next = setEquipmentInSlot(equipment, slot, itemId, slotIndex);
            if (JSON.stringify(next) === JSON.stringify(previous)) return;
            setEquipment(next);
            setSaving(true);
            api.updateCharacter(character.id, buildEquipmentUpdate(next))
                .then((updated) => {
                    setEquipment(updated.equipment ?? next);
                    onSaved?.();
                })
                .catch((e) => {
                    console.error('Failed to save equipment:', e);
                    setEquipment(previous);
                })
                .finally(() => setSaving(false));
        },
        [api, canEdit, character.id, equipment, onSaved, slots],
    );

    const value = useMemo(
        () => ({
            equipment,
            slots,
            inventoryItemIds,
            filters,
            savedEquipment: character.equipment,
            canEdit,
            listAvailable,
            listOpen,
            setListOpen,
            saving,
            hasSlotFor,
            draggingItemId,
            setDraggingItemId,
            equip,
        }),
        [
            equipment, slots, inventoryItemIds, filters, character.equipment, canEdit, listAvailable, listOpen, saving,
            hasSlotFor, draggingItemId, equip,
        ],
    );

    return <PrepEquipmentContext.Provider value={value}>{children}</PrepEquipmentContext.Provider>;
}

export function usePrepEquipmentContext(): PrepEquipmentValue {
    const ctx = useContext(PrepEquipmentContext);
    if (!ctx) {
        throw new Error('usePrepEquipmentContext must be used within PrepEquipmentProvider');
    }
    return ctx;
}

/** Drag payload type so drops ignore unrelated drags (e.g. ability cards). */
export const PREP_EQUIPMENT_DRAG_TYPE = 'application/x-prep-equipment-item';

/** Makes an element take an item dragged from the equipment list into `slot`. Null: it takes nothing. */
export function useEquipmentDrop(slot: VisibleEquipmentSlot | null): {
    /** `ready` while an item that fits is being dragged, `over` once it is on this element. */
    state: 'idle' | 'ready' | 'over';
    dropProps: Pick<React.HTMLAttributes<HTMLElement>, 'onDragOver' | 'onDragLeave' | 'onDrop'>;
} {
    const { canEdit, draggingItemId, equip } = usePrepEquipmentContext();
    const [over, setOver] = useState(false);
    const accepts = slot != null && !slot.locked && canEdit && draggingItemId != null && canItemFillSlot(draggingItemId, slot.type);
    if (!accepts) return { state: 'idle', dropProps: {} };
    return {
        state: over ? 'over' : 'ready',
        dropProps: {
            onDragOver: (e) => {
                if (!e.dataTransfer.types.includes(PREP_EQUIPMENT_DRAG_TYPE)) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                setOver(true);
            },
            onDragLeave: () => setOver(false),
            onDrop: (e) => {
                e.preventDefault();
                setOver(false);
                const dropped = e.dataTransfer.getData(PREP_EQUIPMENT_DRAG_TYPE);
                if (dropped) equip(slot.type, dropped, slot.index);
            },
        },
    };
}
