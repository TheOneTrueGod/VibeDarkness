/**
 * Post-mission story phase - visual novel segment after victory.
 * Each player advances at their own pace. Choice results are sent to the server.
 * When the player completes (makes their choice), onComplete is called with rewards.
 */
import React, { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { flushSync } from 'react-dom';
import type { MissionResearchRewardEntry, PlayerState } from '../../../../types';
import type { MissionBonusResourceDelta } from '../../../../campaignResources';
import type { MinionBattlesApi } from '../../api/minionBattlesApi';
import { MessageType } from '../../../../MessageTypes';
import type {
    PostMissionStoryDef,
    DialoguePhrase,
    ChoicePhrase,
    GrantResearchAutoPhrase,
    RecoverHungerAutoPhrase,
    PortraitSide,
    PostMissionPhrase,
    StoryChoiceAction,
    StoryChoiceActionGrantResearchConditional,
    StoryChoiceActionGrantResearchToPlayer,
} from '../../storylines/storyTypes';
import type { LocationCardModification } from '../../storylines/locationCards';
import { applyLocationModificationsToOptions } from '../../storylines/locationCards';
import { MISSION_MAP } from '../../storylines';
import {
    overlayPendingResearchGrants,
    resolveResearchRewardSlots,
    type ResearchSnapshot,
} from '../../storylines/researchRewardSlots';
import { getItemDef } from '../../character_defs/items';
import { SPECTATOR_ID, isControlEnemy } from '../../state';
import { getResearchNode } from '../../../../researchTrees/list';
import type { ResearchNodeDef } from '../../../../researchTrees/types';
import PreMissionStoryLayout from './preMissionStory/PreMissionStoryLayout';
import PostMissionChoicePanel from './preMissionStory/PostMissionChoicePanel';
import StoryFloatingActions from './preMissionStory/StoryFloatingActions';
import { TestIds } from '../../../../testing/testIds';
import {
    INITIAL_STORY_NAV,
    advanceStoryNav,
    canRetreatStoryNav,
    retreatStoryNav,
    type StoryNav,
} from './preMissionStory/storyNavigation';
import { STORY_CHOICE_BOTTOM_ROW_CLASS } from './preMissionStory/storyChoiceGrid';
import { storyBackgroundSeed, storyPhraseBackground } from './preMissionStory/storyPhraseBackground';
import { useMissionMapBackdrop } from '../components/CharacterEditor/MissionMap/useMissionMapBackdrop';
import {
    autoResearchRewardId,
    sendAutoResearchGrant,
    shouldSkipAutoResearchGrant,
} from './preMissionStory/autoResearchGrant';
import { isGrantResources } from './preMissionStory/preMissionStoryTypeGuards';
import StorySegmentSpeakerPortrait from '../components/battleUiSlots/StorySegmentSpeakerPortrait';
import RowSlotDialogue from '../components/battleUiSlots/RowSlotDialogue';
import ColumnSlotPlayerStatuses from '../../../../components/battleUILayout/ColumnSlotPlayerStatuses';
import {
    addResourceDelta,
    allEligiblePlayersHaveChoice,
    choiceOptionsHaveAlsoGrantToOthers,
    eligibleStoryRewardPlayerIds,
    sumAlsoGrantToOthersFromParty,
} from '../../storylines/partyStoryGrants';
import { prepLoadoutPrimaryIdsForStoryChoice } from '../../storylines/questPrepLoadout';
import {
    choiceOptionsBuffOthers,
    temporaryBuffSourceId,
    temporaryBuffsFromParty,
    type TemporaryBuff,
    type TemporaryBuffGrant,
} from '../../storylines/temporaryBuffs';

function isDialogue(phrase: PostMissionPhrase | undefined): phrase is DialoguePhrase {
    return !!phrase && phrase.type === 'dialogue';
}

function isChoice(phrase: PostMissionPhrase | undefined): phrase is ChoicePhrase {
    return phrase?.type === 'choice';
}

function isGrantResearchAuto(phrase: PostMissionPhrase | undefined): phrase is GrantResearchAutoPhrase {
    return phrase?.type === 'grant_research_auto';
}

function isRecoverHungerAuto(
    phrase: PostMissionPhrase | undefined
): phrase is RecoverHungerAutoPhrase {
    return phrase?.type === 'recover_hunger_auto';
}

function isGrantResearchToPlayer(
    action: StoryChoiceAction | undefined
): action is StoryChoiceActionGrantResearchToPlayer {
    return !!action && action.type === 'grant_research_to_player';
}

function isGrantResearchConditional(
    action: StoryChoiceAction | undefined
): action is StoryChoiceActionGrantResearchConditional {
    return !!action && action.type === 'grant_research_conditional';
}

export interface MissionRewards {
    resourceDelta?: MissionBonusResourceDelta;
    itemFromFirstChoice?: string;
    researchRewardIds?: string[];
    researchRewards?: MissionResearchRewardEntry[];
    healWounds?: number;
    /** Ordered signed Hunger changes (recovery > 0), in story order. */
    hungerChanges?: number[];
    /** Stat buffs for the rest of the quest (dropped outside a quest). */
    temporaryBuffs?: TemporaryBuff[];
}

interface ResolvedChoiceResearchReward {
    treeId: string;
    nodeId: string;
    rewardId: string;
    node: ResearchNodeDef;
}

interface ResolvedChoiceOption {
    action?: StoryChoiceAction;
    disabledLabel?: string;
    researchReward?: ResolvedChoiceResearchReward;
    disabled: boolean;
}

type SelectableChoiceOption = { action?: StoryChoiceAction; itemId?: string; temporaryBuff?: TemporaryBuffGrant };

/** A choice option the player has clicked but not yet confirmed with Next. */
interface SelectedStoryChoice {
    choiceId: string;
    optionId: string;
    option?: SelectableChoiceOption;
    resolvedOption?: ResolvedChoiceOption;
}

function resolveResearchReward(treeId: string, nodeId: string): ResolvedChoiceResearchReward | null {
    const node = getResearchNode(treeId, nodeId);
    if (!node) return null;
    return {
        treeId,
        nodeId,
        rewardId: `${treeId}+${nodeId}`,
        node,
    };
}

interface PostMissionStoryPhaseProps {
    /** Set for quest missions: finds the quest's node on the mission map backdrop. */
    questDefId?: string | null;
    /** Lobby id; seeds per-lobby backdrop picks (`backgroundImageChoices`). */
    lobbyId?: string;
    api: MinionBattlesApi;
    playerId: string;
    missionId: string;
    players: Record<string, PlayerState>;
    /** Character selections; spectators do not get rewards. */
    characterSelections?: Record<string, string>;
    postMissionStory: PostMissionStoryDef;
    /** Current equipment per player (from server); used to show item from first choice. */
    playerEquipmentByPlayer?: Record<string, string[]>;
    /** Per-player research node ids by tree (lobby game state); used when a mission computes post-mission research options. */
    playerResearchTreesByPlayer?: Record<string, Record<string, string[]>>;
    /** Per-player levels of multi-level research nodes (lobby game state); random research rewards offer a node until it is maxed. */
    playerResearchNodeLevelsByPlayer?: Record<string, Record<string, Record<string, number>>>;
    /** This viewer's account knowledge keys; random research rewards check `accountKnowledge` requirements against it. */
    accountKnowledge?: Record<string, unknown>;
    /** playerId → choiceId → optionId (lobby game state); used for alsoGrantToOthers stacking. */
    playerStoryChoices?: Record<string, Record<string, string>>;
    /** Prepare Carefully primary picks by player id. */
    missionPrepLoadoutsByPlayer?: Record<string, string[]>;
    /** Quest Prep primary picks by player id. */
    questPrepLoadoutsByPlayer?: Record<string, string[]>;
    /** Frozen Quest Prep picks by character id. */
    questAbilityLoadoutsByCharacterId?: Record<string, string[]>;
    /** Location card modifications to apply to choice options (choice phrases only). */
    locationCardModifications?: LocationCardModification[];
    onComplete: (rewards: MissionRewards) => void;
    /** Header slot content, forwarded from GameScreen via Game.tsx. */
    headerSlot?: React.ReactNode;
    /** Right column slot content (lobby sidebar), forwarded from GameScreen via Game.tsx. */
    sidebarSlot?: React.ReactNode;
    /** Loading/resync overlay, forwarded from GameScreen via Game.tsx. */
    centerOverlay?: React.ReactNode;
}

export default function PostMissionStoryPhase({
    lobbyId,
    api,
    playerId,
    questDefId,
    missionId,
    players,
    characterSelections = {},
    postMissionStory,
    playerEquipmentByPlayer = {},
    playerResearchTreesByPlayer = {},
    playerResearchNodeLevelsByPlayer = {},
    accountKnowledge,
    playerStoryChoices = {},
    missionPrepLoadoutsByPlayer = {},
    questPrepLoadoutsByPlayer = {},
    questAbilityLoadoutsByCharacterId = {},
    locationCardModifications,
    onComplete,
    headerSlot,
    sidebarSlot,
    centerOverlay,
}: PostMissionStoryPhaseProps) {
    const [nav, setNav] = useState<StoryNav>(INITIAL_STORY_NAV);
    const phraseIndex = nav.index;
    const [bgOpacity, setBgOpacity] = useState(1);
    const prevPhraseBackgroundRef = useRef<string | undefined>(undefined);
    /** The story scene; research reward tooltips sit top-centre in it. */
    const sceneRef = useRef<HTMLDivElement>(null);
    /** After a reward choice, hide the VN UI so the victory modal does not sit over changing/disabled options. */
    const [phantomPostChoiceStep, setPhantomPostChoiceStep] = useState(false);
    /** Waiting for party choices when alsoGrantToOthers is in play. */
    const [waitingForPartyChoiceId, setWaitingForPartyChoiceId] = useState<string | null>(null);
    const [selectedChoice, setSelectedChoice] = useState<SelectedStoryChoice | null>(null);
    const hasCompletedRef = useRef(false);
    const pendingPartyChoiceOptionsRef = useRef<ChoicePhrase['options'] | null>(null);
    /** When post-mission story has multiple choice phrases, collect grants before final `onComplete`. */
    const accumulatedResearchIdsRef = useRef<string[]>([]);
    const accumulatedResearchEntriesRef = useRef<MissionResearchRewardEntry[]>([]);
    const firstEquipItemRef = useRef<string | undefined>(undefined);
    const accumulatedResourceDeltaRef = useRef<MissionBonusResourceDelta>({});
    const accumulatedHealWoundsRef = useRef<number>(0);
    const accumulatedTemporaryBuffsRef = useRef<TemporaryBuff[]>([]);
    /** Signed Hunger changes in the order their phrases were reached. */
    const accumulatedHungerChangesRef = useRef<number[]>([]);
    /** Phrase indices whose Hunger change was already recorded (guards effect re-runs). */
    const appliedHungerPhraseIndicesRef = useRef<Set<number>>(new Set());

    /**
     * Research when this story started. A later choice overlays the grants picked earlier in the story on it
     * (`overlayPendingResearchGrants`), so a second pick never re-offers the first before the server echoes it.
     */
    const storyStartResearchRef = useRef<ResearchSnapshot | null>(null);

    useEffect(() => {
        storyStartResearchRef.current = null;
        accumulatedResearchIdsRef.current = [];
        accumulatedResearchEntriesRef.current = [];
        firstEquipItemRef.current = undefined;
        accumulatedResourceDeltaRef.current = {};
        accumulatedHealWoundsRef.current = 0;
        accumulatedTemporaryBuffsRef.current = [];
        accumulatedHungerChangesRef.current = [];
        appliedHungerPhraseIndicesRef.current = new Set();
        setNav(INITIAL_STORY_NAV);
        setPhantomPostChoiceStep(false);
        hasCompletedRef.current = false;
    }, [missionId]);

    const phrases: PostMissionPhrase[] = postMissionStory.phrases;
    const currentPhrase = phrases[phraseIndex];
    // A selection belongs to the phrase it was made on (Back / advancing drops it).
    useEffect(() => setSelectedChoice(null), [currentPhrase]);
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
    const amNpcController = isControlEnemy(characterSelections[playerId]);

    const myEquipment = playerEquipmentByPlayer[playerId] ?? [];
    const myResearchTrees = playerResearchTreesByPlayer[playerId];
    const myResearchNodeLevels = playerResearchNodeLevelsByPlayer[playerId];
    // Content fingerprints — lobby polls often replace equal equipment/research with new object refs.
    const equipmentKey = myEquipment.join('\0');
    const researchKey = JSON.stringify(myResearchTrees ?? {});
    const researchLevelsKey = JSON.stringify(myResearchNodeLevels ?? {});
    const accountKnowledgeKey = Object.keys(accountKnowledge ?? {}).sort().join(' ');
    const locationModificationsKey = JSON.stringify(locationCardModifications ?? []);

    const postMissionChoiceOptions = useMemo((): ChoicePhrase['options'] => {
        if (!currentPhrase || currentPhrase.type !== 'choice') return [];

        if (currentPhrase.researchRewardSlots) {
            const stored: ResearchSnapshot = {
                researchTrees: myResearchTrees ?? {},
                researchNodeLevels: myResearchNodeLevels ?? {},
            };
            storyStartResearchRef.current ??= stored;
            const research = overlayPendingResearchGrants(
                stored,
                storyStartResearchRef.current,
                accumulatedResearchEntriesRef.current,
            );
            return resolveResearchRewardSlots(
                currentPhrase.researchRewardSlots,
                research.researchTrees,
                myEquipment,
                // Stable until the player researches something, so the offer does not reshuffle on re-render.
                `${missionId}:${playerId}:${Object.values(research.researchTrees).reduce((n, ids) => n + ids.length, 0)}`,
                { accountKnowledge, researchNodeLevels: research.researchNodeLevels },
            );
        }

        const missionDef = MISSION_MAP[missionId];
        const computed = missionDef?.getPostMissionChoiceOptions?.({
            choiceId: currentPhrase.choiceId,
            equippedItemIds: myEquipment,
            playerResearchTrees: myResearchTrees,
            playerId,
        });
        const baseOptions = computed ?? currentPhrase.options;

        // Apply location card modifications for choice phrases (non-research).
        if (locationCardModifications && locationCardModifications.length > 0) {
            return applyLocationModificationsToOptions(baseOptions, locationCardModifications);
        }

        return baseOptions;
        // equipmentKey / researchKey / researchLevelsKey / accountKnowledgeKey fingerprint content; omit object refs that churn every poll.
        // eslint-disable-next-line react-hooks/exhaustive-deps -- myEquipment/myResearchTrees/myResearchNodeLevels/accountKnowledge via keys
    }, [
        currentPhrase,
        missionId,
        playerId,
        equipmentKey,
        researchKey,
        researchLevelsKey,
        accountKnowledgeKey,
        locationModificationsKey,
    ]);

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

    useEffect(() => {
        if (!currentPhrase || !isGrantResearchAuto(currentPhrase) || amSpectator || amNpcController) {
            if (currentPhrase && isGrantResearchAuto(currentPhrase) && (amSpectator || amNpcController)) {
                advancePhrase();
            }
            return;
        }
        const phrase = currentPhrase;
        const grantCtx = {
            playerId,
            characterSelections,
            playerEquipmentByPlayer,
            playerResearchTreesByPlayer,
            missionPrepLoadoutsByPlayer,
            questPrepLoadoutsByPlayer,
            questAbilityLoadoutsByCharacterId,
        };
        if (shouldSkipAutoResearchGrant(phrase, grantCtx)) {
            advancePhrase();
            return;
        }
        const rewardId = autoResearchRewardId(phrase);
        void sendAutoResearchGrant(api, phrase, grantCtx);
        const node = getResearchNode(phrase.treeId, phrase.nodeId);
        if (node) {
            accumulatedResearchIdsRef.current.push(rewardId);
            accumulatedResearchEntriesRef.current.push({ treeId: phrase.treeId, nodeId: phrase.nodeId });
        }
        advancePhrase();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [phraseIndex]);

    const completeIfNeeded = useCallback(() => {
        if (hasCompletedRef.current) return;
        hasCompletedRef.current = true;
        onComplete({
            ...(accumulatedHungerChangesRef.current.length > 0
                && { hungerChanges: [...accumulatedHungerChangesRef.current] }),
            ...(accumulatedTemporaryBuffsRef.current.length > 0
                && { temporaryBuffs: [...accumulatedTemporaryBuffsRef.current] }),
        });
    }, [onComplete]);

    const advancePhrase = useCallback(() => {
        setNav((n) => {
            const next = advanceStoryNav(n, phrases);
            if (next.index >= phrases.length) {
                completeIfNeeded();
            }
            return next;
        });
    }, [phrases, completeIfNeeded]);

    const goBack = useCallback(() => {
        setNav(retreatStoryNav);
    }, []);

    useEffect(() => {
        if (!currentPhrase || !isRecoverHungerAuto(currentPhrase)) return;
        if (!amSpectator && !amNpcController && !appliedHungerPhraseIndicesRef.current.has(phraseIndex)) {
            appliedHungerPhraseIndicesRef.current.add(phraseIndex);
            const amount = Math.abs(currentPhrase.amount);
            if (Number.isFinite(amount) && amount > 0) {
                accumulatedHungerChangesRef.current.push(amount);
            }
        }
        advancePhrase();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [phraseIndex]);

    const resolveChoiceOption = useCallback(
        (option: ChoicePhrase['options'][number]): ResolvedChoiceOption => {
            const action = option.action;
            if (isGrantResearchToPlayer(action)) {
                const researchReward = resolveResearchReward(action.treeId, action.nodeId);
                return {
                    action,
                    disabledLabel: option.disabledLabel,
                    researchReward: researchReward ?? undefined,
                    disabled: !researchReward,
                };
            }

            if (isGrantResearchConditional(action)) {
                const equippedIds = playerEquipmentByPlayer?.[playerId] ?? [];
                const candidate = action.candidates.find((c) => equippedIds.includes(c.equippedItemId));
                if (!candidate) {
                    return {
                        action,
                        disabledLabel: option.disabledLabel,
                        disabled: true,
                    };
                }
                const researchReward = resolveResearchReward(candidate.treeId, candidate.nodeId);
                return {
                    action,
                    disabledLabel: option.disabledLabel,
                    researchReward: researchReward ?? undefined,
                    disabled: !researchReward,
                };
            }

            return {
                action,
                disabledLabel: option.disabledLabel,
                disabled: !!option.disabledLabel,
            };
        },
        [playerEquipmentByPlayer, playerId]
    );

    const finishAfterChoice = useCallback(
        (choiceId: string, optionsForParty: ChoicePhrase['options']) => {
            if (hasCompletedRef.current) return;

            const eligible = eligibleStoryRewardPlayerIds(characterSelections);
            if (!amSpectator && !amNpcController && choiceOptionsHaveAlsoGrantToOthers(optionsForParty)) {
                addResourceDelta(
                    accumulatedResourceDeltaRef.current,
                    sumAlsoGrantToOthersFromParty(
                        playerId,
                        choiceId,
                        optionsForParty,
                        eligible,
                        playerStoryChoices,
                    ),
                );
            }

            if (!amSpectator && !amNpcController) {
                accumulatedTemporaryBuffsRef.current.push(
                    ...temporaryBuffsFromParty(playerId, choiceId, optionsForParty, eligible, playerStoryChoices),
                );
            }

            const morePhrasesRemain = phraseIndex < phrases.length - 1;
            if (morePhrasesRemain) {
                setWaitingForPartyChoiceId(null);
                pendingPartyChoiceOptionsRef.current = null;
                // A choice was just committed: advancing from a non-dialogue phrase also clears the Back history.
                setNav((n) => advanceStoryNav(n, phrases));
                return;
            }

            flushSync(() => {
                setPhantomPostChoiceStep(true);
            });

            const resourceDeltaFlat = accumulatedResourceDeltaRef.current;
            const resourceDelta =
                Object.keys(resourceDeltaFlat).length > 0
                    ? {
                          ...(resourceDeltaFlat.vigor != null && { vigor: resourceDeltaFlat.vigor }),
                          ...(resourceDeltaFlat.metal != null && { metal: resourceDeltaFlat.metal }),
                          ...(resourceDeltaFlat.attunement != null && {
                              attunement: resourceDeltaFlat.attunement,
                          }),
                      }
                    : undefined;

            if (hasCompletedRef.current) return;
            hasCompletedRef.current = true;
            setWaitingForPartyChoiceId(null);
            pendingPartyChoiceOptionsRef.current = null;
            onComplete({
                resourceDelta,
                itemFromFirstChoice: firstEquipItemRef.current,
                researchRewardIds:
                    accumulatedResearchIdsRef.current.length > 0
                        ? accumulatedResearchIdsRef.current
                        : undefined,
                researchRewards:
                    accumulatedResearchEntriesRef.current.length > 0
                        ? accumulatedResearchEntriesRef.current
                        : undefined,
                ...(accumulatedHealWoundsRef.current > 0 && { healWounds: accumulatedHealWoundsRef.current }),
                ...(accumulatedHungerChangesRef.current.length > 0 && {
                    hungerChanges: [...accumulatedHungerChangesRef.current],
                }),
                ...(accumulatedTemporaryBuffsRef.current.length > 0 && {
                    temporaryBuffs: [...accumulatedTemporaryBuffsRef.current],
                }),
            });
        },
        [
            amSpectator,
            amNpcController,
            characterSelections,
            onComplete,
            phraseIndex,
            phrases,
            playerId,
            playerStoryChoices,
        ],
    );

    const handleChoice = useCallback(
        async (
            choiceId: string,
            optionId: string,
            option?: SelectableChoiceOption,
            resolvedOption?: ResolvedChoiceOption,
        ) => {
            if (resolvedOption?.disabled) return;
            if (waitingForPartyChoiceId) return;
            try {
                const currentEquipment = playerEquipmentByPlayer?.[playerId] ?? [];
                let itemId: string | undefined;
                const replaceItemIds: string[] = [];
                if (option?.action?.type === 'equip_item' && option.action.itemId) {
                    itemId = option.action.itemId;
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
                const researchReward = !amNpcController ? resolvedOption?.researchReward : undefined;
                const prepLoadoutPrimaryIds = !amNpcController
                    ? prepLoadoutPrimaryIdsForStoryChoice({
                        playerId,
                        characterId: characterSelections[playerId],
                        equipment: currentEquipment,
                        researchTrees: playerResearchTreesByPlayer[playerId],
                        equipItem: itemId !== undefined ? { itemId, replaceItemIds } : undefined,
                        researchGrant: researchReward,
                        missionPrepLoadoutsByPlayer,
                        questPrepLoadoutsByPlayer,
                        questAbilityLoadoutsByCharacterId,
                    })
                    : undefined;
                await api.sendMessage(MessageType.STORY_CHOICE, {
                    choiceId,
                    optionId,
                    ...(!amNpcController && itemId !== undefined && { itemId, replaceItemIds }),
                    ...(researchReward && {
                        actionType: 'grant_research_to_player' as const,
                        treeId: researchReward.treeId,
                        nodeId: researchReward.nodeId,
                        researchRewardId: researchReward.rewardId,
                        ...(option?.action?.type === 'grant_research_to_player' &&
                            option.action.setTreeLevel != null && { setTreeLevel: option.action.setTreeLevel }),
                    }),
                    ...(prepLoadoutPrimaryIds && { prepLoadoutPrimaryIds }),
                });
            } catch (error) {
                console.error('Failed to send story choice:', error);
            }

            const action = option?.action;

            if (!amNpcController && resolvedOption?.researchReward) {
                accumulatedResearchIdsRef.current.push(resolvedOption.researchReward.rewardId);
                accumulatedResearchEntriesRef.current.push({
                    treeId: resolvedOption.researchReward.treeId,
                    nodeId: resolvedOption.researchReward.nodeId,
                });
            }

            if (
                !amNpcController
                && action?.type === 'equip_item'
                && action.itemId
                && firstEquipItemRef.current === undefined
            ) {
                firstEquipItemRef.current = action.itemId;
            }

            if (!amNpcController && isGrantResources(action) && action) {
                addResourceDelta(accumulatedResourceDeltaRef.current, {
                    vigor: action.vigor,
                    metal: action.metal,
                    attunement: action.attunement,
                });
            }

            if (
                !amNpcController
                && action?.type === 'heal_wounds'
                && typeof (action as any).amount === 'number'
            ) {
                accumulatedHealWoundsRef.current += (action as any).amount;
            }

            if (!amNpcController && action?.type === 'recover_hunger') {
                const recovered = Math.abs(action.amount);
                if (Number.isFinite(recovered) && recovered > 0) {
                    accumulatedHungerChangesRef.current.push(recovered);
                }
            }

            if (!amNpcController && option?.temporaryBuff?.self) {
                accumulatedTemporaryBuffsRef.current.push({
                    sourceId: temporaryBuffSourceId(choiceId, optionId),
                    passiveBonus: option.temporaryBuff.self,
                });
            }

            const optionsForParty = postMissionChoiceOptions;
            const needsPartyWait =
                !amSpectator
                && !amNpcController
                && (choiceOptionsHaveAlsoGrantToOthers(optionsForParty) || choiceOptionsBuffOthers(optionsForParty));

            if (needsPartyWait) {
                pendingPartyChoiceOptionsRef.current = optionsForParty;
                setWaitingForPartyChoiceId(choiceId);
                const eligible = eligibleStoryRewardPlayerIds(characterSelections);
                // Include our just-sent choice locally for the wait check.
                const mergedChoices: Record<string, Record<string, string>> = {
                    ...playerStoryChoices,
                    [playerId]: {
                        ...(playerStoryChoices[playerId] ?? {}),
                        [choiceId]: optionId,
                    },
                };
                if (allEligiblePlayersHaveChoice(choiceId, eligible, mergedChoices)) {
                    finishAfterChoice(choiceId, optionsForParty);
                }
                return;
            }

            finishAfterChoice(choiceId, optionsForParty);
        },
        [
            amNpcController,
            amSpectator,
            api,
            characterSelections,
            finishAfterChoice,
            missionPrepLoadoutsByPlayer,
            playerEquipmentByPlayer,
            playerId,
            playerResearchTreesByPlayer,
            playerStoryChoices,
            postMissionChoiceOptions,
            questAbilityLoadoutsByCharacterId,
            questPrepLoadoutsByPlayer,
            waitingForPartyChoiceId,
        ],
    );

    const selectChoice = useCallback(
        (
            choiceId: string,
            optionId: string,
            option?: SelectableChoiceOption,
            resolvedOption?: ResolvedChoiceOption,
        ) => {
            if (resolvedOption?.disabled || waitingForPartyChoiceId) return;
            setSelectedChoice({ choiceId, optionId, option, resolvedOption });
        },
        [waitingForPartyChoiceId],
    );

    /** Next on a choice phrase: commit the selected option. */
    const confirmSelectedChoice = useCallback(() => {
        if (!selectedChoice) return;
        setSelectedChoice(null);
        void handleChoice(
            selectedChoice.choiceId,
            selectedChoice.optionId,
            selectedChoice.option,
            selectedChoice.resolvedOption,
        );
    }, [selectedChoice, handleChoice]);

    useEffect(() => {
        if (!waitingForPartyChoiceId) return;
        const eligible = eligibleStoryRewardPlayerIds(characterSelections);
        if (!allEligiblePlayersHaveChoice(waitingForPartyChoiceId, eligible, playerStoryChoices)) {
            return;
        }
        const options = pendingPartyChoiceOptionsRef.current ?? [];
        finishAfterChoice(waitingForPartyChoiceId, options);
    }, [
        waitingForPartyChoiceId,
        playerStoryChoices,
        characterSelections,
        finishAfterChoice,
    ]);

    if (phantomPostChoiceStep) {
        return <div className="w-full h-full min-h-full bg-black" aria-hidden />;
    }

    if (isEnd) {
        return null;
    }

    if (!currentPhrase) {
        return null;
    }

    if (isGrantResearchAuto(currentPhrase) || isRecoverHungerAuto(currentPhrase)) {
        return null;
    }

    const dialoguePhrase: DialoguePhrase | null = isDialogue(currentPhrase) ? currentPhrase : null;
    const choicePhrase: ChoicePhrase | null = isChoice(currentPhrase) ? currentPhrase : null;
    const showingDialogue = dialoguePhrase != null;
    const showingChoiceInBottomRow = choicePhrase != null;
    const portraitSide: PortraitSide = dialoguePhrase?.portraitSide ?? 'left';
    const speakerPortrait = dialoguePhrase ? (
        <StorySegmentSpeakerPortrait speakerId={dialoguePhrase.speakerId} />
    ) : null;

    const choicePanel = choicePhrase ? (
        <PostMissionChoicePanel
            phrase={choicePhrase}
            options={postMissionChoiceOptions}
            amSpectator={amSpectator}
            waitingForPartyChoiceId={waitingForPartyChoiceId}
            resolveChoiceOption={resolveChoiceOption}
            selectedOptionId={selectedChoice?.optionId ?? null}
            onSelect={selectChoice}
            onSpectatorComplete={() => onComplete({})}
            researchTrees={myResearchTrees}
            researchNodeLevels={myResearchNodeLevels}
            equipment={myEquipment}
            tooltipStageRef={sceneRef}
        />
    ) : null;

    return (
        <PreMissionStoryLayout
            backgroundImage={mapBackdrop.backgroundImage}
            backdrop={mapBackdrop.backdrop}
            backgroundFit={phraseBackground?.fit}
            bgOpacity={bgOpacity}
            headerSlot={headerSlot}
            sidebarSlot={sidebarSlot}
            centerOverlay={centerOverlay}
            tooltipStageRef={sceneRef}
            leftColumn={
                <ColumnSlotPlayerStatuses
                    players={players}
                    currentPlayerId={playerId}
                    characterSelections={characterSelections}
                />
            }
            bottomLeftCorner={portraitSide === 'left' ? speakerPortrait : undefined}
            bottomLeftCornerPadded={portraitSide === 'left' ? false : undefined}
            bottomRightCorner={portraitSide === 'right' ? speakerPortrait : undefined}
            bottomRightCornerPadded={portraitSide === 'right' ? false : undefined}
            bottomRow={
                dialoguePhrase ? (
                    <RowSlotDialogue phrase={dialoguePhrase} onAdvance={advancePhrase} speakerNameFallback="Narrator" />
                ) : showingChoiceInBottomRow ? (
                    choicePanel
                ) : undefined
            }
            bottomRowClassName={showingChoiceInBottomRow ? STORY_CHOICE_BOTTOM_ROW_CLASS : undefined}
            centerFloatingNext={
                <StoryFloatingActions
                    canGoBack={canRetreatStoryNav(nav) && waitingForPartyChoiceId == null}
                    onBack={goBack}
                    showNext={dialoguePhrase != null || (choicePhrase != null && selectedChoice != null)}
                    onNext={dialoguePhrase ? advancePhrase : confirmSelectedChoice}
                    nextTestId={TestIds.storyNext}
                />
            }
        >
            {showingDialogue || showingChoiceInBottomRow ? null : undefined}
        </PreMissionStoryLayout>
    );
}
