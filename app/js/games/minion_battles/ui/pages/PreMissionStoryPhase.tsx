/**
 * Pre-mission story phase - visual novel style segment.
 * Each player advances at their own pace (local phrase index). Only choice results are sent to the server.
 */
import React, { useState, useCallback, useEffect, useRef } from 'react';
import type { PlayerState } from '../../../../types';
import type { MinionBattlesApi } from '../../api/minionBattlesApi';
import { MessageType } from '../../../../MessageTypes';
import type { PortraitSide, PreMissionStoryDef, StoryChoiceAction, StoryChoiceActionEquipItem } from '../../storylines/storyTypes';
import { STORY_BACKGROUNDS } from '../../assets/story';
import { SPECTATOR_ID, isControlEnemy } from '../../state';
import { getItemDef } from '../../character_defs/items';
import { getActiveResearchTrees } from '../../../../researchTrees/activeResearch';
import { prepLoadoutPrimaryIdsForStoryChoice } from '../../storylines/questPrepLoadout';
import { researchGrantFromStoryAction } from '../../storylines/storyResearchGrant';
import PreMissionStoryEndScreen from './preMissionStory/PreMissionStoryEndScreen';
import PreMissionStoryLayout from './preMissionStory/PreMissionStoryLayout';
import ColumnSlotPlayerStatuses from '../../../../components/battleUILayout/ColumnSlotPlayerStatuses';
import StorySegmentSpeakerPortrait from '../components/battleUiSlots/StorySegmentSpeakerPortrait';
import RowSlotDialogue from '../components/battleUiSlots/RowSlotDialogue';
import StoryPhraseBottomPanel from './preMissionStory/StoryPhraseBottomPanel';
import StoryFloatingActions from './preMissionStory/StoryFloatingActions';
import {
    INITIAL_STORY_NAV,
    advanceStoryNav,
    canRetreatStoryNav,
    retreatStoryNav,
    type StoryNav,
} from './preMissionStory/storyNavigation';
import {
    isChoice,
    isDialogue,
    isGrantEquipmentRandom,
    isGrantResearchAuto,
    isGroupVote,
} from './preMissionStory/preMissionStoryTypeGuards';
import { sendAutoResearchGrant, shouldSkipAutoResearchGrant } from './preMissionStory/autoResearchGrant';
import { STORY_CHOICE_BOTTOM_ROW_CLASS } from './preMissionStory/storyChoiceGrid';
import { storyBackgroundSeed, storyPhraseBackground } from './preMissionStory/storyPhraseBackground';
import { useMissionMapBackdrop } from '../components/CharacterEditor/MissionMap/useMissionMapBackdrop';
import { TestIds } from '../../../../testing/testIds';

interface PreMissionStoryPhaseProps {
    /** Set for quest missions: finds the quest's node on the mission map backdrop. */
    questDefId?: string | null;
    /** Lobby id; seeds per-lobby backdrop picks (`backgroundImageChoices`). */
    lobbyId?: string;
    api: MinionBattlesApi;
    playerId: string;
    isHost: boolean;
    /** Mission ID for this story; used for deterministic equipment grants. */
    missionId: string;
    players: Record<string, PlayerState>;
    /** Character selections; spectators (SPECTATOR_ID) don't vote or get choices. */
    characterSelections?: Record<string, string>;
    preMissionStory: PreMissionStoryDef;
    /** Player IDs that have reached the gather-party / end-of-story step (synced from server). */
    storyReadyPlayerIds: string[];
    /** Mission override for gather-party backdrop; defaults to bundled `STORY_BACKGROUNDS.gatherParty`. */
    gatherPartyBackgroundImage?: string;
    /** Current equipment per player (from server); used to compute replaceItemIds when equipping. */
    playerEquipmentByPlayer?: Record<string, string[]>;
    /** Per-player research (lobby game state); used to filter exclusivity-blocked story grants. */
    playerResearchTreesByPlayer?: Record<string, Record<string, string[]>>;
    /** Votes per group vote (voteId -> playerId -> optionId); synced from server. */
    groupVoteVotes?: Record<string, Record<string, string>>;
    /** Prepare Carefully primary picks by player id. */
    missionPrepLoadoutsByPlayer?: Record<string, string[]>;
    /** Quest Prep primary picks by player id. */
    questPrepLoadoutsByPlayer?: Record<string, string[]>;
    /** Frozen Quest Prep picks by character id. */
    questAbilityLoadoutsByCharacterId?: Record<string, string[]>;
    onPhaseChange?: (phase: string, gameState: Record<string, unknown>) => void;
    /** Lets the lobby UI hide battle-only chrome immediately when Start Game is clicked. */
    onBattleStartStatusChange?: (starting: boolean) => void;
    /** Header slot content, forwarded from GameScreen via Game.tsx. */
    headerSlot?: React.ReactNode;
    /** Right column slot content (lobby sidebar), forwarded from GameScreen via Game.tsx. */
    sidebarSlot?: React.ReactNode;
    /** Loading/resync overlay, forwarded from GameScreen via Game.tsx. */
    centerOverlay?: React.ReactNode;
}

export default function PreMissionStoryPhase({
    questDefId,
    lobbyId,
    api,
    playerId,
    isHost,
    missionId,
    players,
    characterSelections = {},
    preMissionStory,
    storyReadyPlayerIds,
    gatherPartyBackgroundImage: gatherPartyBackgroundImageProp,
    playerEquipmentByPlayer,
    playerResearchTreesByPlayer = {},
    groupVoteVotes = {},
    missionPrepLoadoutsByPlayer = {},
    questPrepLoadoutsByPlayer = {},
    questAbilityLoadoutsByCharacterId = {},
    onPhaseChange,
    onBattleStartStatusChange,
    headerSlot,
    sidebarSlot,
    centerOverlay,
}: PreMissionStoryPhaseProps) {
    const [nav, setNav] = useState<StoryNav>(INITIAL_STORY_NAV);
    const phraseIndex = nav.index;
    const [bgOpacity, setBgOpacity] = useState(1);
    const prevPhraseBackgroundRef = useRef<string | undefined>(undefined);
    const [isApplyingGroupVote, setIsApplyingGroupVote] = useState(false);

    const phrases = preMissionStory.phrases;
    const currentPhrase = phrases[phraseIndex];
    const phraseBackground = storyPhraseBackground(currentPhrase, storyBackgroundSeed(lobbyId, missionId));
    const phraseBackgroundUrl = phraseBackground?.url;
    const mapBackdrop = useMissionMapBackdrop({
        api,
        missionId,
        questDefId,
        characterId: characterSelections[playerId],
        backgroundImage: phraseBackgroundUrl,
    });
    const isEnd = phraseIndex >= phrases.length;
    const amSpectator = (characterSelections[playerId] ?? '') === SPECTATOR_ID;

    // When this player reaches the end, notify the server so the host can gate "Start Game".
    useEffect(() => {
        if (!isEnd) return;
        api.sendMessage(MessageType.STORY_READY, {}).catch(() => {});
    }, [isEnd, api]);

    useEffect(() => {
        if (!phraseBackgroundUrl) {
            prevPhraseBackgroundRef.current = undefined;
            return;
        }
        if (phraseBackgroundUrl === prevPhraseBackgroundRef.current) return;
        const isFirstBackground = prevPhraseBackgroundRef.current === undefined;
        prevPhraseBackgroundRef.current = phraseBackgroundUrl;
        if (isFirstBackground) {
            setBgOpacity(1);
            return;
        }
        setBgOpacity(0);
        requestAnimationFrame(() => setBgOpacity(1));
    }, [phraseBackgroundUrl]);

    const advancePhrase = useCallback(() => {
        setNav((n) => advanceStoryNav(n, phrases));
    }, [phrases]);

    const goBack = useCallback(() => {
        setNav(retreatStoryNav);
    }, []);

    // Ensure we only send a grant-equipment message once per phrase index.
    const lastGrantIndexRef = useRef<number | null>(null);

    // Host applies grant_equipment_random phrases by sending a one-off message to the server.
    useEffect(() => {
        if (!isHost) {
            // Non-host clients just advance past grant-equipment phrases locally; the server
            // will apply the effect using the host's message and everyone will see it via polling.
            if (isGrantEquipmentRandom(currentPhrase)) {
                advancePhrase();
            }
            return;
        }
        if (!isGrantEquipmentRandom(currentPhrase)) {
            return;
        }
        if (lastGrantIndexRef.current === phraseIndex) {
            return;
        }
        lastGrantIndexRef.current = phraseIndex;
        const { itemId, seedSuffix } = currentPhrase;
        void api
            .sendMessage(MessageType.STORY_GRANT_EQUIPMENT_RANDOM, {
                missionId,
                phraseIndex,
                itemId,
                ...(seedSuffix ? { seedSuffix } : {}),
            })
            .catch(() => {})
            .finally(() => {
                advancePhrase();
            });
    }, [advancePhrase, currentPhrase, isHost, api, missionId, phraseIndex]);

    // Each playing client grants its own character `grant_research_auto` nodes, and waits for the server
    // before moving on, so the research is on the character when the battle loads it.
    const lastAutoResearchIndexRef = useRef<number | null>(null);
    useEffect(() => {
        if (!isGrantResearchAuto(currentPhrase)) return;
        if (lastAutoResearchIndexRef.current === phraseIndex) return;
        lastAutoResearchIndexRef.current = phraseIndex;
        const selection = characterSelections[playerId] ?? '';
        const grantCtx = {
            playerId,
            characterSelections,
            playerEquipmentByPlayer: playerEquipmentByPlayer ?? {},
            playerResearchTreesByPlayer,
            missionPrepLoadoutsByPlayer,
            questPrepLoadoutsByPlayer,
            questAbilityLoadoutsByCharacterId,
        };
        if (selection === '' || selection === SPECTATOR_ID || isControlEnemy(selection)
            || shouldSkipAutoResearchGrant(currentPhrase, grantCtx)) {
            advancePhrase();
            return;
        }
        void sendAutoResearchGrant(api, currentPhrase, grantCtx).finally(advancePhrase);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [phraseIndex]);

    const handleStartGame = useCallback(async () => {
        onBattleStartStatusChange?.(true);
        try {
            const newGameState = await api.updateGameState({
                gamePhase: 'battle',
            });
            await api.sendMessage(MessageType.GAME_PHASE_CHANGED, {
                gamePhase: 'battle',
            });
            onPhaseChange?.('battle', newGameState as Record<string, unknown>);
        } catch (error) {
            onBattleStartStatusChange?.(false);
            console.error('Failed to start game:', error);
        }
    }, [api, onPhaseChange, onBattleStartStatusChange]);

    const allPlayerIds = Object.keys(players);
    /** Playing players (non-spectators); used for single-player shortcut. */
    const playingPlayerIds = allPlayerIds.filter((id) => (characterSelections[id] ?? '') !== SPECTATOR_ID);
    const singlePlayer = allPlayerIds.length <= 1;
    /** Every lobby player must report STORY_READY (end of pre-mission story) before the host auto-starts battle. */
    const allReady =
        allPlayerIds.length > 0 &&
        allPlayerIds.every((id) => storyReadyPlayerIds.includes(id));

    /**
     * Solo: the host is the whole party, so reaching the end is enough. Waiting for its own STORY_READY to
     * come back through a poll only left a black screen up for a round trip.
     */
    const soloHostAtEnd = isHost && singlePlayer && isEnd;
    const hostAutoBattleRef = useRef(false);
    useEffect(() => {
        if (!isHost || !(allReady || soloHostAtEnd)) return;
        if (hostAutoBattleRef.current) return;
        hostAutoBattleRef.current = true;
        void handleStartGame();
    }, [isHost, allReady, soloHostAtEnd, handleStartGame]);

    const gatherPartyBackdrop =
        gatherPartyBackgroundImageProp !== undefined && gatherPartyBackgroundImageProp !== ''
            ? gatherPartyBackgroundImageProp
            : STORY_BACKGROUNDS.gatherParty;

    const handleChoice = useCallback(
        async (choiceId: string, optionId: string, option?: { action?: StoryChoiceAction }) => {
            try {
                const currentEquipment = playerEquipmentByPlayer?.[playerId] ?? [];
                let itemId: string | undefined;
                const replaceItemIds: string[] = [];
                if (option?.action?.type === 'equip_item' && option.action.itemId) {
                    const equipAction = option.action as StoryChoiceActionEquipItem;
                    itemId = equipAction.itemId;
                    const newItemDef = getItemDef(itemId);
                    const newSlots = new Set(newItemDef?.slots ?? []);
                    if (newSlots.size > 0) {
                        for (const equippedId of currentEquipment) {
                            const equippedDef = getItemDef(equippedId);
                            if (equippedDef?.slots.some((s) => newSlots.has(s))) {
                                replaceItemIds.push(equippedId);
                            }
                        }
                    }
                }
                const researchGrant = researchGrantFromStoryAction(option?.action);
                const characterId = characterSelections[playerId];
                const prepLoadoutPrimaryIds = prepLoadoutPrimaryIdsForStoryChoice({
                    playerId,
                    characterId,
                    equipment: currentEquipment,
                    researchTrees: playerResearchTreesByPlayer[playerId],
                    equipItem: itemId !== undefined ? { itemId, replaceItemIds } : undefined,
                    researchGrant: researchGrant ?? undefined,
                    missionPrepLoadoutsByPlayer,
                    questPrepLoadoutsByPlayer,
                    questAbilityLoadoutsByCharacterId,
                });
                await api.sendMessage(MessageType.STORY_CHOICE, {
                    choiceId,
                    optionId,
                    ...(itemId !== undefined && { itemId, replaceItemIds }),
                    ...(researchGrant && option?.action?.type === 'grant_research_to_player' && {
                        actionType: 'grant_research_to_player' as const,
                    }),
                    ...(researchGrant && {
                        treeId: researchGrant.treeId,
                        nodeId: researchGrant.nodeId,
                    }),
                    ...(prepLoadoutPrimaryIds && { prepLoadoutPrimaryIds }),
                });
            } catch (error) {
                console.error('Failed to send story choice:', error);
            }
            advancePhrase();
        },
        [
            api,
            playerId,
            playerEquipmentByPlayer,
            playerResearchTreesByPlayer,
            characterSelections,
            missionPrepLoadoutsByPlayer,
            questPrepLoadoutsByPlayer,
            questAbilityLoadoutsByCharacterId,
            advancePhrase,
        ],
    );

    const handleGroupVote = useCallback(
        async (voteId: string, optionId: string) => {
            try {
                await api.sendMessage(MessageType.STORY_GROUP_VOTE, {
                    voteId,
                    phraseIndex,
                    optionId,
                });
            } catch (error) {
                console.error('Failed to send group vote:', error);
            }
        },
        [api, phraseIndex],
    );

    const handleGroupVoteNext = useCallback(async () => {
        if (!currentPhrase || !isGroupVote(currentPhrase)) return;
        setIsApplyingGroupVote(true);
        try {
            const amHostNow = (players[playerId]?.isHost ?? isHost) === true;
            if (amHostNow && currentPhrase.effect) {
                await api.sendMessage(MessageType.STORY_GROUP_VOTE_APPLY, {
                    voteId: currentPhrase.voteId,
                    phraseIndex,
                    effect: currentPhrase.effect,
                });
            }
            advancePhrase();
        } catch (error) {
            console.error('Failed to apply group vote:', error);
        } finally {
            setIsApplyingGroupVote(false);
        }
    }, [currentPhrase, players, playerId, isHost, api, phraseIndex, advancePhrase]);

    if (isEnd) {
        // Solo: no gather-party splash; host auto-starts once STORY_READY is recorded (existing effect below).
        if (singlePlayer) {
            return <div className="w-full h-full min-h-full bg-black" aria-hidden />;
        }
        return (
            <PreMissionStoryEndScreen
                backgroundImage={gatherPartyBackdrop}
                allReady={allReady}
                singlePlayer={singlePlayer}
            />
        );
    }

    if (!currentPhrase) {
        return null;
    }

    const dialoguePhrase = isDialogue(currentPhrase) ? currentPhrase : null;
    const choicePhrase = isChoice(currentPhrase) ? currentPhrase : null;
    const groupVotePhrase = isGroupVote(currentPhrase) ? currentPhrase : null;
    const showingDialogue = dialoguePhrase != null;
    const showingChoiceInBottomRow = choicePhrase != null;
    const portraitSide: PortraitSide = dialoguePhrase?.portraitSide ?? 'left';
    const speakerPortrait = dialoguePhrase ? <StorySegmentSpeakerPortrait speakerId={dialoguePhrase.speakerId} /> : null;

    const phrasePanel = (
        <StoryPhraseBottomPanel
            phrase={currentPhrase}
            players={players}
            playingPlayerIds={playingPlayerIds}
            allPlayerIds={allPlayerIds}
            playerId={playerId}
            amSpectator={amSpectator}
            playerResearchTrees={getActiveResearchTrees(
                playerResearchTreesByPlayer[playerId] ?? {},
                playerEquipmentByPlayer?.[playerId] ?? [],
            )}
            groupVoteVotes={groupVoteVotes}
            isApplyingGroupVote={isApplyingGroupVote}
            onAdvance={advancePhrase}
            onChoose={handleChoice}
            onGroupVote={handleGroupVote}
            onGroupVoteNext={handleGroupVoteNext}
        />
    );

    /** Extra top inset so centered choice/vote cards aren’t flush with the scroll viewport top */
    const phrasePanelWrapNonDialogue =
        'shrink-0 pt-8 sm:pt-10 pb-2 sm:pb-4 flex flex-col gap-3 sm:gap-4 w-full min-w-0 max-w-full justify-center items-stretch';

    return (
        <PreMissionStoryLayout
            backgroundImage={mapBackdrop.backgroundImage}
            backdrop={mapBackdrop.backdrop}
            backgroundFit={phraseBackground?.fit}
            bgOpacity={bgOpacity}
            headerSlot={headerSlot}
            sidebarSlot={sidebarSlot}
            centerOverlay={centerOverlay}
            leftColumn={
                <ColumnSlotPlayerStatuses
                    players={players}
                    currentPlayerId={playerId}
                    characterSelections={characterSelections}
                    readyPlayerIds={storyReadyPlayerIds}
                />
            }
            bottomLeftCorner={portraitSide === 'left' ? speakerPortrait : undefined}
            bottomLeftCornerPadded={portraitSide === 'left' ? false : undefined}
            bottomRightCorner={portraitSide === 'right' ? speakerPortrait : undefined}
            bottomRightCornerPadded={portraitSide === 'right' ? false : undefined}
            bottomRow={
                dialoguePhrase ? (
                    <RowSlotDialogue phrase={dialoguePhrase} onAdvance={advancePhrase} />
                ) : showingChoiceInBottomRow ? (
                    phrasePanel
                ) : undefined
            }
            bottomRowClassName={showingChoiceInBottomRow ? STORY_CHOICE_BOTTOM_ROW_CLASS : undefined}
            centerFloatingNext={
                <StoryFloatingActions
                    canGoBack={canRetreatStoryNav(nav) && groupVotePhrase == null}
                    onBack={goBack}
                    showNext={dialoguePhrase != null}
                    onNext={advancePhrase}
                    nextTestId={TestIds.storyNext}
                />
            }
        >
            {showingDialogue || showingChoiceInBottomRow ? null : (
                <div className={phrasePanelWrapNonDialogue}>{groupVotePhrase ? phrasePanel : null}</div>
            )}
        </PreMissionStoryLayout>
    );
}
