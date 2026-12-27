/**
 * Character Select Phase - React component
 * Shows "Create Character" card (top left) and list of player's campaign characters.
 * Characters sorted by server `lastUsed` (most recent mission first), then mission eligibility.
 * Disallow reason shown diagonally on cards when they cannot be used.
 * Quest Prep (quest lobby, status prep / first slot) and Prepare Carefully share one prep stack
 * (`characterSelect/prep/`); only `PrepLoadoutConfig` differs.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clearAutoReadyLobby, isLobbyMarkedForAutoReady } from '../../../../app/autoReadyLobby';
import { useMissionMapBackdrop } from '../components/CharacterEditor/MissionMap/useMissionMapBackdrop';
import { AutoAdvanceCover } from './characterSelect/AutoAdvanceCover';
import { handoffAllowsSkippingPrepare, isSoloHandoff, loadoutAllowsAutoReady } from './characterSelect/handoffAutoReady';
import { isAwaitingAutoPick, shouldCoverAutoAdvance } from './characterSelect/characterSelectTransition';
import { useDelayedFlag } from '../../../../hooks/useDelayedFlag';
import type { PlayerState } from '../../../../types';
import type { MinionBattlesApi } from '../../api/minionBattlesApi';
import type { PreMissionStoryDef } from '../../storylines/storyTypes';
import type { IBaseMissionDef } from '../../storylines/BaseMissionDef';
import type { QuestLobbyFields } from '../../storylines/questLobby';
import { getUnlockedItemIds } from '../../character_defs/items/unlockedItems';
import { isControlEnemy, SPECTATOR_ID } from '../../state';
import CharacterCreator from '../components/CharacterEditor/CharacterCreator';
import CharacterEditor from '../components/CharacterEditor/CharacterEditor';
import CharactersPanel from '../components/characters/CharactersPanel';
import ReplayUi from '../../replay/ReplayUi';
import { useCurrentUser } from '../../../../user/useCurrentUser';
import { useUserData } from '../../../../user/UserDataProvider';
import { useCharacterSelectState } from './characterSelect/useCharacterSelectState';
import { useCharacterSelectCharacters } from './characterSelect/useCharacterSelectCharacters';
import { useCharacterSelectPhase } from './characterSelect/useCharacterSelectPhase';
import { CharacterSelectHeader, getCharacterSelectPhaseTitle } from './characterSelect/CharacterSelectHeader';
import { CharacterGrid } from './characterSelect/CharacterGrid';
import { CharacterSelectFooter } from './characterSelect/CharacterSelectFooter';
import { LobbySettingsButton } from '../components/lobbySettings/LobbySettingsButton';
import CharacterSelectLayout from './characterSelect/CharacterSelectLayout';
import { CharacterSelectCornerPortrait } from './characterSelect/CharacterSelectCornerPortrait';
import { CharacterSelectAdminTabsCorner } from './characterSelect/CharacterSelectAdminTabsCorner';
import ColumnSlotPlayerStatuses from '../../../../components/battleUILayout/ColumnSlotPlayerStatuses';
import HeaderSlotLobbyInfo from '../../../../components/battleUILayout/HeaderSlotLobbyInfo';
import { useDebugConsole } from '../../../../contexts/DebugConsoleContext';
import { useToast } from '../../../../contexts/ToastContext';
import { PrepOverview } from './characterSelect/prep/PrepOverview';
import { PrepAbilitySlotBar } from './characterSelect/prep/PrepAbilitySlotBar';
import { PrepKnownAbilitiesTutorial } from './characterSelect/prep/PrepKnownAbilitiesTutorial';
import { PrepLoadoutProvider, usePrepLoadoutContext } from './characterSelect/prep/PrepLoadoutContext';
import { PrepEquipmentProvider } from './characterSelect/prep/PrepEquipmentContext';
import { PrepEquipmentSlots } from './characterSelect/prep/PrepEquipmentSlots';
import { PrepEquipmentDrawer } from './characterSelect/prep/PrepEquipmentDrawer';
import { PrepAbilityDragProvider } from './characterSelect/prep/PrepAbilityDrag';
import { missionPrepConfig, questPrepConfig } from './characterSelect/prep/prepLoadoutConfig';
import { getQuestDef } from '../../storylines/questRegistry';
import { findRunById } from '../../storylines/index';
import { hasEquipmentSystem, hasUpgradesSystem } from '../../../../accountKnowledge';
import type { CampaignCharacter } from '../../character_defs/CampaignCharacter';
import {
    buildPartyRosterFromLobby,
    freezeQuestPrepForCharacter,
} from '../../storylines/questPrepFinalize';
import { DARK_AWAKENING, darkAwakeningEquipment } from '../../storylines/WorldOfDarkness/missions/001_dark_awakening';
import { resolveCampaignInstanceId } from '../../../../resolveCampaignInstanceId';
import { useDarknessModifiers } from './characterSelect/useDarknessModifiers';
import { DarknessModifiersPanel } from './characterSelect/DarknessModifiersPanel';

interface CharacterSelectPhaseProps {
    api: MinionBattlesApi;
    playerId: string;
    isHost: boolean;
    players: Record<string, PlayerState>;
    characterSelections: Record<string, string>;
    /** Player IDs that have clicked Ready. */
    characterSelectReadyPlayerIds?: string[];
    /** Current mission (from votes). */
    missionId?: string;
    /** Current campaign ID (from mission def or fallback to missionId). */
    campaignId?: string;
    /** Mission def for trait allow/deny and preMissionStory. */
    missionDef?: IBaseMissionDef | null;
    /** Pre-mission story for current mission; when set and all selected, show Continue instead of Start Game. */
    preMissionStory?: PreMissionStoryDef | null;
    /** Required players whose presence is needed before the battle can start (from Mission Map flow). */
    requiredPlayers?: Array<{ playerName: string; characterId: string }>;
    /** Active quest lobby stamp (when this lobby is part of a quest run). */
    questLobbyFields?: QuestLobbyFields | null;
    /** In-progress Quest Prep primary ability picks by player id. */
    questPrepLoadoutsByPlayer?: Record<string, string[]>;
    /** Frozen Quest Prep picks by character id. */
    questAbilityLoadoutsByCharacterId?: Record<string, string[]>;
    /** In-progress Prepare Carefully primary ability picks by player id (regular missions). */
    missionPrepLoadoutsByPlayer?: Record<string, string[]>;
    setLocalOverride?: (path: string, value: unknown) => void;
    removeLocalOverride?: (path: string) => void;
    onPhaseChange?: (phase: string, gameState: Record<string, unknown>) => void;
    /** Lobby id for the unified-shell header badge. */
    lobbyId?: string;
    /** Header slot content, forwarded from GameScreen via Game.tsx. */
    headerSlot?: React.ReactNode;
    /** Right column slot content (lobby sidebar), forwarded from GameScreen via Game.tsx. */
    sidebarSlot?: React.ReactNode;
    /** Loading/resync overlay, forwarded from GameScreen via Game.tsx. */
    centerOverlay?: React.ReactNode;
}

function isQuestPrepMode(
    questLobbyFields: QuestLobbyFields | null | undefined,
    character: CampaignCharacter | null,
): boolean {
    if (!questLobbyFields) return false;
    const run =
        questLobbyFields.questRunId && character
            ? findRunById(character.activeQuestRuns, questLobbyFields.questRunId)
            : undefined;
    if (run?.status === 'prep' && run.questDefId === questLobbyFields.questDefId) return true;
    // Joiner on first mission before they have a local prep run.
    if (
        questLobbyFields.questSlotIndex === 0
        && (!run || run.questDefId !== questLobbyFields.questDefId || run.status === 'prep')
    ) {
        return true;
    }
    return false;
}

function PrepCenter({
    api,
    useLayoutSlots,
    onChangeCharacter,
}: {
    api: MinionBattlesApi;
    useLayoutSlots: boolean;
    onChangeCharacter: () => void;
}) {
    const loadout = usePrepLoadoutContext();
    return (
        <>
        <PrepKnownAbilitiesTutorial api={api} pickerShown={loadout.selectionRequired && !loadout.readOnly} />
        <PrepOverview
            character={loadout.character}
            onChangeCharacter={onChangeCharacter}
            useLayoutSlots={useLayoutSlots}
            selectionRequired={loadout.selectionRequired}
            selectableIds={loadout.configurableIds}
            selectedPrimaryIds={loadout.selectedPrimaryIds}
            slotsFull={loadout.slotsFull}
            onAdd={loadout.addAbility}
            onPlace={loadout.placeAbility}
        />
        </>
    );
}

function PrepBottomRow() {
    const loadout = usePrepLoadoutContext();
    const slotCount = loadout.readOnly
        ? Math.max(loadout.selectableIds.length, loadout.selectedPrimaryIds.length)
        : loadout.slotCount;
    return (
        <PrepAbilitySlotBar
            character={loadout.character}
            selectedPrimaryIds={loadout.selectedPrimaryIds}
            grantedIds={loadout.grantedIds}
            slotCount={slotCount > 0 ? slotCount : loadout.slotCount}
            onRemove={loadout.removeAbility}
            onReorder={loadout.moveAbility}
            readOnly={loadout.readOnly}
        />
    );
}

/** Longest the solo auto-advance may keep Character Select covered before showing it anyway. */
const AUTO_ADVANCE_COVER_MAX_MS = 6000;

export default function CharacterSelectPhase({
    api,
    playerId,
    isHost,
    players,
    characterSelections,
    characterSelectReadyPlayerIds = [],
    missionId = '',
    campaignId: campaignIdProp = '',
    missionDef,
    preMissionStory,
    requiredPlayers = [],
    questLobbyFields = null,
    questPrepLoadoutsByPlayer = {},
    questAbilityLoadoutsByCharacterId = {},
    missionPrepLoadoutsByPlayer = {},
    setLocalOverride,
    removeLocalOverride,
    onPhaseChange,
    lobbyId = '',
    headerSlot,
    sidebarSlot,
    centerOverlay,
}: CharacterSelectPhaseProps) {
    const { isAdmin, role } = useCurrentUser();
    const { showToast } = useToast();
    const { user } = useUserData();
    const { debugConsoleEnabled } = useDebugConsole();
    const campaignId = campaignIdProp || (missionDef?.campaignId ?? missionId);

    const state = useCharacterSelectState({
        api, playerId, players, characterSelections, characterSelectReadyPlayerIds,
        missionId, campaignId, missionDef, requiredPlayers, isAdmin,
    });

    const chars = useCharacterSelectCharacters({
        api, playerId, state, characterSelections, campaignId, missionId,
        setLocalOverride, removeLocalOverride,
    });

    const {
        mySelection, characterToEdit, editorOpen, setEditorOpen, editorForceEditable, setEditorForceEditable,
        creatorOpen, setCreatorOpen, createCardRef, setCreateCardRef,
        activeTab, setActiveTab, view, setView, campaign,
        charactersLoading, myLockedCharacterId, sortedCharacters, missionTraitFilter,
        resolvedRequiredPlayers, controlSelectionsByGroup,
        effectivelyReady, setReadyLoading, allRequiredPlayersPresent, allSelected, allReady, atLeastOneCharacter,
    } = state;

    const inQuestPrep = useMemo(
        () => isQuestPrepMode(questLobbyFields, characterToEdit),
        [questLobbyFields, characterToEdit],
    );
    const inMissionPrep = !inQuestPrep;

    const rememberedQuestAbilityIds = characterToEdit
        ? questAbilityLoadoutsByCharacterId[characterToEdit.id]
        : undefined;
    const questDefId = questLobbyFields?.questDefId;
    const lastMissionAbilityIds = characterToEdit?.lastMissionAbilityIds;
    /** The only things that differ between Quest Prep and Prepare Carefully. */
    const prepConfig = useMemo(
        () => (inQuestPrep
            ? questPrepConfig(
                questDefId ? getQuestDef(questDefId) : undefined,
                rememberedQuestAbilityIds,
                lastMissionAbilityIds,
            )
            : missionPrepConfig(lastMissionAbilityIds)),
        [inQuestPrep, questDefId, rememberedQuestAbilityIds, lastMissionAbilityIds],
    );
    const prepBackdrop = useMissionMapBackdrop({
        api,
        missionId,
        questDefId,
        character: characterToEdit ?? null,
        backgroundImage: prepConfig.backgroundImage,
    });
    /** Dark Awakening disables the Torch, so prep doesn't offer it there. */
    const prepEquipment = useMemo(() => {
        const equipment = characterToEdit?.equipment ?? [];
        return missionId === DARK_AWAKENING.missionId ? darkAwakeningEquipment(equipment) : equipment;
    }, [missionId, characterToEdit?.equipment]);
    const prepLoadoutsByPlayer = inQuestPrep ? questPrepLoadoutsByPlayer : missionPrepLoadoutsByPlayer;

    const localPrimariesRef = useRef<string[]>(prepLoadoutsByPlayer[playerId] ?? []);
    const onSelectedPrimaryIdsChange = useCallback((ids: string[]) => {
        localPrimariesRef.current = ids;
    }, []);

    /** Null until the ability picker reports; see {@link loadoutAllowsAutoReady}. */
    const [prepAbilityReady, setPrepAbilityReady] = useState<boolean | null>(null);
    const onPrepAbilityReadyChange = useCallback((ready: boolean) => {
        setPrepAbilityReady(ready);
    }, []);
    /** Null until the ability picker reports; see {@link handoffAllowsSkippingPrepare}. */
    const [prepSelectionRequired, setPrepSelectionRequired] = useState<boolean | null>(null);
    const onPrepSelectionRequiredChange = useCallback((required: boolean) => {
        setPrepSelectionRequired(required);
    }, []);

    const phase = useCharacterSelectPhase({
        api,
        state,
        characterSelections,
        onPhaseChange,
        isHost,
        preMissionStory,
        missionDef,
        onActionError: (message) => showToast(message, 'error'),
        onBeforeReady: inQuestPrep && questLobbyFields && characterToEdit
            ? async () => {
                const primaries = localPrimariesRef.current;
                const partyRoster = buildPartyRosterFromLobby(players, characterSelections);
                // Ensure local selection is in the roster even if name race.
                if (
                    mySelection
                    && mySelection !== SPECTATOR_ID
                    && !isControlEnemy(mySelection)
                    && user?.name
                    && !partyRoster.some((e) => e.characterId === mySelection)
                ) {
                    partyRoster.push({ playerName: user.name, characterId: mySelection });
                }
                const existingRun = questLobbyFields.questRunId
                    ? findRunById(characterToEdit.activeQuestRuns, questLobbyFields.questRunId)
                    : undefined;
                const frozen = freezeQuestPrepForCharacter({
                    existingRun,
                    lobby: questLobbyFields,
                    character: {
                        id: characterToEdit.id,
                        equipment: characterToEdit.equipment,
                    },
                    selectedAbilityIds: primaries,
                    partyRoster,
                    assignedBankId: existingRun?.assignedBankId ?? null,
                });
                await api.updateCharacter(characterToEdit.id, { upsertActiveQuestRun: frozen });
                // Keep lobby loadout maps in sync for battle filter (+ continue lobbies).
                await api.updateGameState({
                    questPrepLoadoutsByPlayer: {
                        ...questPrepLoadoutsByPlayer,
                        [playerId]: [...primaries],
                    },
                    questAbilityLoadoutsByCharacterId: {
                        ...questAbilityLoadoutsByCharacterId,
                        [characterToEdit.id]: [...primaries],
                    },
                });
            }
            : inMissionPrep && characterToEdit
              ? async () => {
                    const primaries = localPrimariesRef.current;
                    await api.updateGameState({
                        missionPrepLoadoutsByPlayer: {
                            ...missionPrepLoadoutsByPlayer,
                            [playerId]: [...primaries],
                        },
                    });
                    await api.updateCharacter(characterToEdit.id, {
                        lastMissionAbilityIds: [...primaries],
                    });
                }
              : undefined,
    });

    // `campaignId` is the storyline id; darkness upgrades live on the account's campaign instance.
    const campaignInstanceId = resolveCampaignInstanceId(campaignId, user?.campaignIds) ?? '';
    const modifiers = useDarknessModifiers({
        api, campaignId: campaignInstanceId, isHost, missionDef, character: characterToEdit,
    });
    const [modifiersOpen, setModifiersOpen] = useState(false);

    const readyPlayerIdsForStatuses = effectivelyReady && !characterSelectReadyPlayerIds.includes(playerId)
        ? [...characterSelectReadyPlayerIds, playerId]
        : characterSelectReadyPlayerIds;

    /** Desktop GameScreen unified branch passes slots; mobile/classic keep bottom PlayerList instead. */
    const useUnifiedSlotShell = headerSlot != null || sidebarSlot != null;

    const hasSelectedCharacterLoadout =
        view === 'overview'
        && !!characterToEdit
        && !!mySelection
        && mySelection !== SPECTATOR_ID
        && !isControlEnemy(mySelection)
        && !(activeTab === 'players' && isAdmin)
        && !(activeTab === 'replay' && isAdmin);

    /**
     * Prepare sub-views: Edit Character (`editorOpen`) and Edit Modifiers replace the center pane;
     * Back returns to Prepare (the ability picker when there is a choice to make).
     */
    const modifiersViewOpen = hasSelectedCharacterLoadout && modifiersOpen && modifiers.available;
    const isLoadoutOverview = hasSelectedCharacterLoadout && !(editorOpen && characterToEdit) && !modifiersViewOpen;
    const closeEditor = () => { setEditorOpen(false); setEditorForceEditable(false); };
    const backToPrepare = editorOpen && characterToEdit
        ? closeEditor
        : modifiersViewOpen
          ? () => setModifiersOpen(false)
          : undefined;
    /** Footer + ability strip in the bottom band (Prepare and its sub-views). */
    const footerInBottomBand = useUnifiedSlotShell && hasSelectedCharacterLoadout;

    const phaseTitle = getCharacterSelectPhaseTitle({
        activeTab,
        isAdmin,
        editorOpen,
        modifiersOpen: modifiersViewOpen,
        characterToEdit,
        view,
    });
    const missionName = missionDef?.name ?? missionId;
    const lobbyHeaderTitle = missionName ? `${phaseTitle}: ${missionName}` : phaseTitle;

    const showAdminTabs = isAdmin && !backToPrepare;

    const adminTabsCorner = showAdminTabs ? (
        <CharacterSelectAdminTabsCorner
            activeTab={activeTab}
            setActiveTab={setActiveTab}
        />
    ) : undefined;

    // Send Ready automatically once the ability picker reports a complete loadout: on a single-player
    // Continue into the next mission (solo judged by the carried party, see isSoloHandoff), or for
    // every player on a mission that skips the Prepare screen (e.g. campsites). A Continue still shows
    // Prepare when more abilities are available than fit in the slots: choosing them is what it is for.
    const footerAbilityReady = !hasSelectedCharacterLoadout || prepAbilityReady !== false;
    const autoReadyLoadoutReady = loadoutAllowsAutoReady(hasSelectedCharacterLoadout, prepAbilityReady);
    const footerModifiersBlockReason = hasSelectedCharacterLoadout ? modifiers.blockReason : null;
    const skipPrepareScreen = missionDef?.skipPrepareScreen === true;
    const handoffSkipAllowed = handoffAllowsSkippingPrepare(hasSelectedCharacterLoadout, prepSelectionRequired);
    /** The player has abilities to choose between, so a Continue stops on Prepare. */
    const abilityChoiceNeeded = !skipPrepareScreen && hasSelectedCharacterLoadout && prepSelectionRequired === true;
    /** Guards against re-sending Ready if the player un-readies on a skip-Prepare mission. */
    const skipPrepareReadySentRef = useRef(false);
    useEffect(() => {
        const handoffAutoReady = isLobbyMarkedForAutoReady(lobbyId);
        if (handoffAutoReady && !isSoloHandoff(players, characterSelections)) {
            clearAutoReadyLobby();
            if (!skipPrepareScreen) return;
        }
        const wantsAutoReady = skipPrepareScreen ? !skipPrepareReadySentRef.current : handoffAutoReady;
        if (!wantsAutoReady) return;
        if (!mySelection) return;
        if (!skipPrepareScreen && !handoffSkipAllowed) {
            // Settled that the player has a choice to make: drop the mark so it cannot fire later.
            if (abilityChoiceNeeded) clearAutoReadyLobby();
            return;
        }
        if (effectivelyReady || setReadyLoading || charactersLoading) return;
        if (!autoReadyLoadoutReady || footerModifiersBlockReason != null) return;
        if (handoffAutoReady) clearAutoReadyLobby();
        skipPrepareReadySentRef.current = true;
        void phase.handleSetReady();
    }, [
        lobbyId, players, characterSelections, mySelection, effectivelyReady, setReadyLoading, charactersLoading,
        autoReadyLoadoutReady, footerModifiersBlockReason, phase, skipPrepareScreen,
        handoffSkipAllowed, abilityChoiceNeeded,
    ]);

    /** Read once: the hand-off mark is cleared as soon as the automatic Ready goes out. */
    const [enteredForAutoReady] = useState(() => isLobbyMarkedForAutoReady(lobbyId));
    const autoAdvanceCoverWanted = shouldCoverAutoAdvance({
        autoReadyWanted: enteredForAutoReady || skipPrepareScreen,
        soloParty: isSoloHandoff(players, characterSelections),
        readyBlocked: footerModifiersBlockReason != null,
        loadoutIncomplete: hasSelectedCharacterLoadout && prepAbilityReady === false,
        abilityChoiceNeeded,
        unreadiedAfterAutoReady: skipPrepareReadySentRef.current && !effectivelyReady && !setReadyLoading,
    });
    /** Safety net: never hide the screen for long if the automatic advance stalls. */
    const autoAdvanceStalled = useDelayedFlag(autoAdvanceCoverWanted, AUTO_ADVANCE_COVER_MAX_MS);
    const coverForAutoAdvance = autoAdvanceCoverWanted && !autoAdvanceStalled;

    const awaitingAutoPick = isAwaitingAutoPick({
        view,
        onCharactersTab: activeTab === 'characters',
        editorOpen,
        creatorOpen,
        charactersLoading,
        hasSelection: mySelection != null,
        myCharacterCount: state.myCharacters.length,
    });

    const footerProps = {
        activeTab,
        view,
        mySelection,
        effectivelyReady,
        setReadyLoading,
        allRequiredPlayersPresent,
        allSelected,
        allReady,
        atLeastOneCharacter,
        resolvedRequiredPlayers,
        characterToEdit,
        abilityLoadoutReady: footerAbilityReady,
        onEditModifiers: isAdmin && hasSelectedCharacterLoadout && modifiers.available
            ? () => { closeEditor(); setModifiersOpen(true); }
            : undefined,
        modifiersBlockReason: footerModifiersBlockReason,
        onSetReady: phase.handleSetReady,
        onOpenEditor: () => { setModifiersOpen(false); setEditorOpen(true); },
        canEditCharacter: hasUpgradesSystem(user?.knowledge, isAdmin),
        onBack: backToPrepare,
    } as const;

    const abilityBottomRow =
        hasSelectedCharacterLoadout && characterToEdit ? <PrepBottomRow /> : null;

    /** The equipment drawer sits on the Prepare view only, not in its Edit Character / Modifiers sub-views. */
    const withEquipmentDrawer = (content: React.ReactNode) =>
        hasSelectedCharacterLoadout && !backToPrepare && hasEquipmentSystem(user?.knowledge, isAdmin)
            ? <PrepEquipmentDrawer>{content}</PrepEquipmentDrawer>
            : content;

    /** Lobby Settings button, pinned to the top right of the bottom band (renders nothing without a provider). */
    const lobbySettingsCorner = (
        <div className="absolute right-0 top-1 z-20">
            <LobbySettingsButton />
        </div>
    );

    const bottomRowWithActions = footerInBottomBand ? (
        <div className="relative h-full w-full min-h-0">
            {withEquipmentDrawer(
        <div className="flex h-full w-full min-h-0 flex-col">
            {/* Equal flex spacers: padding above buttons, between buttons/cards, and below cards */}
            <div className="min-h-0 flex-1" aria-hidden />
            <CharacterSelectFooter {...footerProps} compact />
            <div className="min-h-0 flex-1" aria-hidden />
            <div className="flex shrink-0 justify-center">
                {abilityBottomRow}
            </div>
            <div className="min-h-0 flex-1" aria-hidden />
        </div>,
            )}
            {lobbySettingsCorner}
        </div>
    ) : abilityBottomRow;

    /** Prep loadout + equipment state shared by the center, corner and bottom row. */
    const withPrepProviders = (character: CampaignCharacter, content: React.ReactNode) => (
        <PrepLoadoutProvider
            key={prepConfig.lobbyField}
            api={api}
            playerId={playerId}
            character={character}
            equipment={prepEquipment}
            config={prepConfig}
            loadoutsByPlayer={prepLoadoutsByPlayer}
            onSelectedPrimaryIdsChange={onSelectedPrimaryIdsChange}
            onAbilityReadyChange={onPrepAbilityReadyChange}
            onSelectionRequiredChange={onPrepSelectionRequiredChange}
        >
            <PrepEquipmentProvider
                api={api}
                character={character}
                questRunId={questLobbyFields?.questRunId ?? null}
                questSlotIndex={questLobbyFields?.questSlotIndex ?? null}
                campaign={campaign}
                knowledge={user?.knowledge}
                isAdmin={isAdmin}
                onSaved={chars.handleEditorSaved}
            >
                <PrepAbilityDragProvider>{content}</PrepAbilityDragProvider>
            </PrepEquipmentProvider>
        </PrepLoadoutProvider>
    );

    const resolvedHeaderSlot = useUnifiedSlotShell ? (
        <HeaderSlotLobbyInfo
            playerName={players[playerId]?.name ?? ''}
            isHost={isHost}
            isAdmin={isAdmin}
            lobbyName={lobbyHeaderTitle}
            lobbyId={lobbyId}
            missionId={missionId}
        />
    ) : headerSlot;

    const body = (
        <>
            <CharacterSelectHeader
                activeTab={activeTab}
                isAdmin={isAdmin}
                editorOpen={editorOpen}
                modifiersOpen={modifiersViewOpen}
                characterToEdit={characterToEdit}
                view={view}
                titleInLobbyHeader={useUnifiedSlotShell}
            />

            {activeTab === 'players' && isAdmin ? (
                <div className="flex-1 min-h-0 overflow-hidden px-5 pb-4">
                    <CharactersPanel api={api} players={players} />
                </div>
            ) : activeTab === 'replay' && isAdmin ? (
                <div className="flex-1 min-h-0 overflow-hidden px-5 pb-4">
                    <ReplayUi />
                </div>
            ) : editorOpen && characterToEdit ? (
                <div className="flex-1 min-h-0 overflow-hidden px-5 pb-4">
                    <CharacterEditor
                        character={characterToEdit}
                        api={api}
                        onSaved={chars.handleEditorSaved}
                        onClose={closeEditor}
                        editMode={isAdmin || editorForceEditable || debugConsoleEnabled}
                        showInventoryPanel={isAdmin || getUnlockedItemIds(campaign).length > 0}
                        account={user}
                        campaign={campaign}
                        equippedItemsDisplay="list"
                        localPlayerId={user?.id}
                        hideMissionMap
                    />
                </div>
            ) : modifiersViewOpen ? (
                <DarknessModifiersPanel modifiers={modifiers} />
            ) : isLoadoutOverview && characterToEdit ? (
                <PrepCenter
                    api={api}
                    useLayoutSlots={useUnifiedSlotShell}
                    onChangeCharacter={() => setView('grid')}
                />
            ) : awaitingAutoPick ? (
                // The last-used character is about to be picked; show nothing rather than flash the grid.
                <div className="flex-1 min-h-0" aria-busy="true" />
            ) : (
                <CharacterGrid
                    charactersLoading={charactersLoading}
                    myLockedCharacterId={myLockedCharacterId}
                    sortedCharacters={sortedCharacters}
                    campaignId={campaignId}
                    missionId={missionId}
                    missionTraitFilter={missionTraitFilter}
                    mySelection={mySelection}
                    characterSelections={characterSelections}
                    players={players}
                    resolvedRequiredPlayers={resolvedRequiredPlayers}
                    playerControl={missionDef?.playerControl}
                    role={role}
                    controlSelectionsByGroup={controlSelectionsByGroup}
                    playerId={playerId}
                    onSelect={chars.handleSelectCharacterAndShowOverview}
                    onDelete={chars.handleDeleteCharacter}
                    onOpenCreator={() => setCreatorOpen(true)}
                    setCreateCardRef={setCreateCardRef}
                />
            )}

            {creatorOpen && (
                <CharacterCreator
                    campaignId={campaignId}
                    missionId={missionId}
                    onCreate={chars.handleCreateCharacter}
                    onClose={() => setCreatorOpen(false)}
                    createCharacter={chars.createCharacterApi}
                    anchorRef={{ current: createCardRef }}
                    localPlayerId={user?.id}
                />
            )}

            {!footerInBottomBand && !awaitingAutoPick && (
                <div className="relative shrink-0">
                    <CharacterSelectFooter {...footerProps} />
                    <div className="absolute right-3 top-1 z-20">
                        <LobbySettingsButton />
                    </div>
                </div>
            )}
        </>
    );

    /** Solo auto-Ready: the next screen (story or battle) follows at once, so Prepare is not shown. */
    const withAutoAdvanceCover = (shell: React.ReactNode) => (
        <AutoAdvanceCover active={coverForAutoAdvance}>{shell}</AutoAdvanceCover>
    );

    if (useUnifiedSlotShell) {
        const layoutProps = {
            headerSlot: resolvedHeaderSlot,
            sidebarSlot,
            centerOverlay,
            leftColumn: (
                <ColumnSlotPlayerStatuses
                    players={players}
                    currentPlayerId={playerId}
                    characterSelections={characterSelections}
                    readyPlayerIds={readyPlayerIdsForStatuses}
                />
            ),
            bottomLeftCorner:
                hasSelectedCharacterLoadout && characterToEdit ? (
                    <CharacterSelectCornerPortrait
                        character={characterToEdit}
                        onChangeCharacter={() => setView('grid')}
                        equipmentSlots={<PrepEquipmentSlots />}
                    />
                ) : undefined,
            bottomRow: bottomRowWithActions ?? undefined,
            bottomRightCorner: adminTabsCorner,
            compactBottomRow: footerInBottomBand,
        };

        if (hasSelectedCharacterLoadout && characterToEdit) {
            return withAutoAdvanceCover(withPrepProviders(
                characterToEdit,
                <CharacterSelectLayout
                    {...layoutProps}
                    backgroundImage={prepBackdrop.backgroundImage}
                    backdrop={prepBackdrop.backdrop}
                >
                    {body}
                </CharacterSelectLayout>,
            ));
        }
        return withAutoAdvanceCover(<CharacterSelectLayout {...layoutProps}>{body}</CharacterSelectLayout>);
    }

    const classic = (
        <div className="w-full h-full flex flex-col max-w-[1200px] mx-auto">
            {body}
            {hasSelectedCharacterLoadout && characterToEdit && (
                <div className="shrink-0 px-5 pb-4" style={{ minHeight: 120 }}>
                    {withEquipmentDrawer(<PrepBottomRow />)}
                </div>
            )}
            {adminTabsCorner && (
                <div className="shrink-0 px-5 pb-4 flex justify-end">
                    <div className="w-full max-w-[200px]">
                        {adminTabsCorner}
                    </div>
                </div>
            )}
        </div>
    );

    if (hasSelectedCharacterLoadout && characterToEdit) {
        return withAutoAdvanceCover(withPrepProviders(characterToEdit, classic));
    }
    return withAutoAdvanceCover(classic);
}
