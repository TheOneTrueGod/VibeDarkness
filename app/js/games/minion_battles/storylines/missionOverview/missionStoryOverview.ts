/**
 * Read-only view model of a mission's story for the Mission Overview "Story" view: the pre-mission
 * story, everything said during the battle (with the trigger that says it), the post-mission story,
 * the choices each step offers and what they grant, and where the mission's results lead.
 *
 * Plain data in, plain data out: the UI only lays it out. Box continuations come from
 * `storyDialogueBoxes.ts`, the same rules the story UI follows (one phrase per box).
 */
import { campaignResourceDef, type MissionBonusResourceDelta, type MissionBonusResourceKey } from '../../../../campaignResources';
import { getResearchNode, getResearchTree } from '../../../../researchTrees/list';
import { getItemDef } from '../../character_defs/items';
import { getNpc } from '../../constants/npcs';
import { dialogueBoxContinuations, type AnyStoryPhrase } from '../storyDialogueBoxes';
import type {
    ChoicePhrase,
    DialoguePhrase,
    GroupVoteEffect,
    InBattleStoryDef,
    ResearchRewardSlot,
    StoryChoiceAction,
} from '../storyTypes';
import type { SpokenLine } from '../../game/triggers/triggerTypes';
import type { LevelEvent, MissionBattleConfig, StorylineFlowEdge } from '../types';
import {
    describeGates,
    describeTriggerEvents,
    describeTriggerFlags,
    joinDetail,
    roundOfTrigger,
    describeRegion,
    formatRounds,
    speakerName,
} from './missionSpawnSummary';

/** One option row of a choice or vote, with what picking it does. */
export interface StoryOptionView {
    id: string;
    title: string;
    description?: string;
    /** What the option grants or does, in words (absent when it does nothing the data can say). */
    leadsTo?: string;
}

export type StoryStepView =
    | {
          kind: 'dialogue';
          /** Index in the phrase list it came from. */
          index: number;
          speakerId: string;
          speakerName: string;
          speakerColor?: string;
          text: string;
          textEffect?: string;
          /** This box carries on the line of the box before it (same speaker, consecutive boxes). */
          continuesPrevious: boolean;
          /** The next box carries on this line. */
          continuesNext: boolean;
      }
    | { kind: 'choice'; index: number; choiceId: string; options: StoryOptionView[]; notes: string[] }
    | { kind: 'groupVote'; index: number; voteId: string; text: string; options: StoryOptionView[]; notes: string[] }
    /** A phrase the story runs without a box (grants, Hunger recovery). */
    | { kind: 'silent'; index: number; summary: string };

/** Something said during the battle and the trigger that says it. */
export interface MidBattleStoryEntry {
    key: string;
    /** When it fires, in words. */
    trigger: string;
    /** Where it is defined (level event, objective, mission trigger, in-battle story). */
    source: string;
    /** In-battle story, echoes and lines over heads run as a story; the rest are chat lines. */
    channel: 'story' | 'chat';
    steps: StoryStepView[];
}

export interface StoryOutcomeView {
    result: string;
    toMissionId: string;
    toMissionName: string;
    isSideMission: boolean;
    requiresQuestBankId?: string;
}

export interface MissionStoryOverview {
    pre: StoryStepView[];
    mid: MidBattleStoryEntry[];
    post: StoryStepView[];
    outcomes: StoryOutcomeView[];
}

/** The parts of a mission the story view reads. */
export type MissionStorySource = Pick<
    MissionBattleConfig,
    | 'missionId'
    | 'preMissionStory'
    | 'postMissionStory'
    | 'inBattleStories'
    | 'levelEvents'
    | 'battleObjectives'
    | 'triggers'
    | 'getPostMissionChoiceOptions'
>;

const UNKNOWN_SPEAKER = 'Unknown speaker';

function itemName(itemId: string): string {
    return getItemDef(itemId)?.name ?? `item ${itemId}`;
}

function researchName(treeId: string, nodeId: string): string {
    const node = getResearchNode(treeId, nodeId);
    const tree = getResearchTree(treeId);
    return `${node?.title ?? nodeId} (${tree?.title ?? treeId})`;
}

function describeResources(delta: MissionBonusResourceDelta | undefined): string | undefined {
    if (!delta) return undefined;
    const parts = Object.entries(delta)
        .filter(([, n]) => typeof n === 'number' && n !== 0)
        .map(([key, n]) => `${(n as number) > 0 ? '+' : ''}${n} ${campaignResourceDef(key as MissionBonusResourceKey)?.label ?? key}`);
    return parts.length > 0 ? parts.join(', ') : undefined;
}

/** What a choice action does, in words; undefined when it grants nothing. */
export function describeStoryChoiceAction(action: StoryChoiceAction): string | undefined {
    switch (action.type) {
        case 'equip_item':
            return joinDetail(
                `Equips ${itemName(action.itemId)}`,
                action.alsoGrantResearch && `research ${researchName(action.alsoGrantResearch.treeId, action.alsoGrantResearch.nodeId)}`,
            );
        case 'grant_resources': {
            const { type: _type, alsoGrantToOthers, alsoGrantResearch, ...own } = action;
            const others = describeResources(alsoGrantToOthers);
            return joinDetail(
                describeResources(own),
                others && `everyone else ${others}`,
                alsoGrantResearch && `research ${researchName(alsoGrantResearch.treeId, alsoGrantResearch.nodeId)}`,
            );
        }
        case 'grant_research_to_player':
            return joinDetail(
                `Research ${researchName(action.treeId, action.nodeId)}`,
                action.setTreeLevel != null ? `tree level at least ${action.setTreeLevel}` : undefined,
            );
        case 'grant_research_conditional':
            return `Research by equipped item: ${action.candidates
                .map((c) => `${itemName(c.equippedItemId)} → ${researchName(c.treeId, c.nodeId)}`)
                .join('; ')}`;
        case 'heal_wounds':
            return `Heals ${action.amount} wounds`;
        case 'recover_hunger':
            return `Recovers ${action.amount} Hunger`;
    }
}

function describeVoteEffect(effect: GroupVoteEffect): string {
    return effect.type === 'grant_item_to_player'
        ? `The winner gets ${itemName(effect.itemId)}`
        : `The winner gets research ${researchName(effect.treeId, effect.nodeId)}`;
}

type SpecificResearchSlot = Extract<ResearchRewardSlot, { nodeId: string }>;

function isSpecificResearchSlot(slot: ResearchRewardSlot): slot is SpecificResearchSlot {
    return slot.kind !== 'equipmentUpgrade' && typeof slot.nodeId === 'string';
}

/** One config-driven research reward slot as an option row. */
function researchSlotOption(slot: ResearchRewardSlot, i: number): StoryOptionView {
    const id = `slot-${i + 1}`;
    if (slot.kind === 'equipmentUpgrade') {
        return { id, title: 'Equipment upgrade', leadsTo: `Next upgrade of an equipped item${slot.slot ? ` (${slot.slot} slot)` : ''}` };
    }
    if (isSpecificResearchSlot(slot)) {
        return {
            id,
            title: slot.loreTitle ?? getResearchNode(slot.treeId, slot.nodeId)?.title ?? slot.nodeId,
            description: slot.loreDescription,
            leadsTo: `Research ${researchName(slot.treeId, slot.nodeId)}`,
        };
    }
    const tiers =
        slot.minTier != null || slot.maxTier != null ? `rank ${slot.minTier ?? '…'}–${slot.maxTier ?? '…'}` : undefined;
    return {
        id,
        title: slot.loreTitle ?? 'Research reward',
        description: slot.loreDescription,
        leadsTo: joinDetail(
            `${slot.random ? 'Random' : 'First available'} research`,
            slot.treeId && `tree ${getResearchTree(slot.treeId)?.title ?? slot.treeId}`,
            slot.tag && `tag ${slot.tag}`,
            tiers,
            slot.preferHighestTier ? 'highest rank first' : undefined,
            slot.omitWhenUnavailable ? 'left out when none' : undefined,
        ),
    };
}

function choiceStep(phrase: ChoicePhrase, index: number, hasDynamicOptions: boolean): StoryStepView {
    const notes: string[] = [];
    let options: StoryOptionView[];
    if (phrase.researchRewardSlots?.length) {
        options = phrase.researchRewardSlots.map(researchSlotOption);
        notes.push('Options are research reward slots, resolved per player when the story runs.');
    } else {
        options = phrase.options.map((o) => ({
            id: o.id,
            title: o.loreTitle ?? o.label,
            description: o.loreDescription,
            leadsTo: describeStoryChoiceAction(o.action),
        }));
    }
    if (hasDynamicOptions && options.length === 0) {
        notes.push('Options are built when the story runs, from each player’s loadout and research (getPostMissionChoiceOptions).');
    } else if (hasDynamicOptions) {
        notes.push('The mission may replace these options when the story runs (getPostMissionChoiceOptions).');
    }
    return { kind: 'choice', index, choiceId: phrase.choiceId, options, notes };
}

function speakerOf(speakerId: string | undefined): { speakerId: string; speakerName: string; speakerColor?: string } {
    const npc = speakerId != null ? getNpc(speakerId) : undefined;
    return { speakerId: speakerId ?? '', speakerName: npc?.name ?? UNKNOWN_SPEAKER, speakerColor: npc?.color };
}

/**
 * The steps of one story, in order, with box continuations marked.
 * `hasDynamicOptions`: the mission builds choice rows at play time (post-mission only).
 */
export function buildStorySteps(phrases: readonly AnyStoryPhrase[], hasDynamicOptions = false): StoryStepView[] {
    const continues = dialogueBoxContinuations(phrases);
    const steps = phrases.map((phrase, index): StoryStepView => {
        switch (phrase.type) {
            case 'dialogue':
                return {
                    kind: 'dialogue',
                    index,
                    ...speakerOf(phrase.speakerId),
                    text: phrase.text,
                    textEffect: phrase.textEffect,
                    continuesPrevious: continues[index],
                    continuesNext: false,
                };
            case 'choice':
                return choiceStep(phrase, index, hasDynamicOptions);
            case 'groupVote': {
                const options = (phrase.options ?? []).map((o) => ({ id: o.id, title: o.label }));
                const notes = [
                    phrase.optionSource === 'players' ? 'One option per player in the lobby.' : undefined,
                    phrase.effect ? `${describeVoteEffect(phrase.effect)}.` : undefined,
                    'Everyone votes; majority wins, ties are settled by a seeded pick.',
                ].filter((n): n is string => Boolean(n));
                return { kind: 'groupVote', index, voteId: phrase.voteId, text: phrase.text, options, notes };
            }
            case 'grant_equipment_random':
                return { kind: 'silent', index, summary: `One random player gets ${itemName(phrase.itemId)}` };
            case 'grant_research_auto':
                return {
                    kind: 'silent',
                    index,
                    summary: joinDetail(
                        `Everyone gets research ${researchName(phrase.treeId, phrase.nodeId)}`,
                        phrase.skipIfResearched?.length ? 'skipped for players who already hold a listed node' : undefined,
                    )!,
                };
            case 'recover_hunger_auto':
                return { kind: 'silent', index, summary: `Everyone recovers ${phrase.amount} Hunger` };
        }
    });
    // A box continues into the next one exactly when the next box continues it.
    let lastDialogue: Extract<StoryStepView, { kind: 'dialogue' }> | undefined;
    for (const step of steps) {
        if (step.kind === 'silent') continue;
        if (step.kind === 'dialogue' && step.continuesPrevious && lastDialogue) lastDialogue.continuesNext = true;
        lastDialogue = step.kind === 'dialogue' ? step : undefined;
    }
    return steps;
}

function chatLine(text: string, npcId: string | undefined): StoryStepView[] {
    const phrase: DialoguePhrase = { type: 'dialogue', speakerId: npcId ?? '', text };
    return buildStorySteps([phrase]);
}

/** A `speak` action's lines, said by units on the field rather than by an NPC. */
function spokenLineSteps(lines: readonly SpokenLine[]): StoryStepView[] {
    return lines.map((line, index) => ({
        kind: 'dialogue',
        index,
        speakerId: line.characterId,
        speakerName: speakerName(line),
        text: line.text,
        continuesPrevious: false,
        continuesNext: false,
    }));
}

/** An echo's line. No one on the battlefield says it, so it has no NPC speaker. */
function echoLineStep(text: string): StoryStepView {
    return {
        kind: 'dialogue',
        index: 0,
        speakerId: '',
        speakerName: 'Echo',
        text,
        continuesPrevious: false,
        continuesNext: false,
    };
}

function describeInBattleTrigger(story: InBattleStoryDef): string {
    const d = story.triggerDetail;
    const detail = joinDetail(
        d?.atRound != null ? `round ${d.atRound}` : undefined,
        d?.onEvent ? `on event "${d.onEvent}"` : undefined,
    );
    const base = { start: 'Battle start', victory: 'On victory', defeat: 'On defeat', mid_battle: 'Mid-battle' }[story.trigger];
    return detail ? `${base} (${detail})` : base;
}

function describeLevelEventTrigger(evt: LevelEvent, objectiveLabels: Map<string, string>): string {
    const gates = describeGates(evt, objectiveLabels);
    let when: string;
    switch (evt.type) {
        case 'spawnWave':
        case 'setWorldModifiers':
            when =
                'afterSeconds' in evt.trigger
                    ? `after ${evt.trigger.afterSeconds}s (round ${roundOfTrigger(evt.trigger)})`
                    : `round ${roundOfTrigger(evt.trigger)}`;
            break;
        case 'convertSpecialTile':
            when = `round ${Math.max(1, evt.trigger.atRound)}`;
            break;
        case 'continuousSpawn':
            when = `each spawn, every ${formatRounds(evt.trigger.intervalRounds)} rounds`;
            break;
        case 'victoryCheck':
            when = `round ${Math.max(1, evt.trigger.afterRound)} (first victory check)`;
            break;
        case 'proximitySpawn':
            when = `a creature enters the ${describeRegion({
                type: 'circle',
                x: evt.trigger.centerWorldX,
                y: evt.trigger.centerWorldY,
                radiusPx: evt.trigger.radiusPx,
            })}${evt.fireOnce === false ? ' (repeats)' : ''}`;
            break;
    }
    return joinDetail(when, gates.opens, gates.closes)!;
}

/** Every line said during the battle, with the trigger that says it, in definition order by source. */
export function collectMidBattleStory(mission: MissionStorySource): MidBattleStoryEntry[] {
    const entries: MidBattleStoryEntry[] = [];
    const objectiveLabels = new Map((mission.battleObjectives ?? []).map((o) => [o.id, o.label]));

    (mission.inBattleStories ?? []).forEach((story, i) => {
        entries.push({
            key: `story-${i}`,
            trigger: describeInBattleTrigger(story),
            source: 'In-battle story',
            channel: 'story',
            steps: buildStorySteps(story.phrases),
        });
    });

    (mission.levelEvents ?? []).forEach((evt, i) => {
        if (!evt.emittedMessage) return;
        entries.push({
            key: `event-${i}`,
            trigger: describeLevelEventTrigger(evt, objectiveLabels),
            source: `Level event ${i + 1} (${evt.type})`,
            channel: 'chat',
            steps: chatLine(evt.emittedMessage, evt.emittedByNpcId),
        });
    });

    for (const objective of mission.battleObjectives ?? []) {
        (objective.onComplete ?? []).forEach((effect, i) => {
            if (effect.type !== 'npcChat') return;
            entries.push({
                key: `objective-${objective.id}-${i}`,
                trigger: `objective "${objective.label}" completes`,
                source: `Objective ${objective.id}`,
                channel: 'chat',
                steps: chatLine(effect.text, effect.npcId),
            });
        });
    }

    for (const trigger of mission.triggers ?? []) {
        trigger.actions.forEach((action, i) => {
            const when = joinDetail(`when ${describeTriggerEvents(trigger)}`, ...describeTriggerFlags(trigger))!;
            if (action.type === 'playEcho') {
                action.echoes.forEach((echo, n) => {
                    entries.push({
                        key: `trigger-${trigger.id}-${i}-${echo.id}`,
                        trigger: when,
                        // Each firing plays the next scene, so any one of these may be the one it plays.
                        source: `Trigger "${trigger.id}", echo ${n + 1} of ${action.echoes.length} (plays the next one)`,
                        channel: 'story',
                        steps: [echoLineStep(echo.line)],
                    });
                });
                return;
            }
            if (action.type === 'speak') {
                entries.push({
                    key: `trigger-${trigger.id}-${i}`,
                    trigger: when,
                    source: `Trigger "${trigger.id}", lines over heads${action.holdBattle ? ' (the battle waits)' : ''}`,
                    channel: 'story',
                    steps: spokenLineSteps(action.lines),
                });
                return;
            }
            if (action.type !== 'message') return;
            entries.push({
                key: `trigger-${trigger.id}-${i}`,
                trigger: when,
                source: `Trigger "${trigger.id}"`,
                channel: 'chat',
                steps: chatLine(action.text, action.npcId),
            });
        });
    }
    return entries;
}

export function buildMissionStoryOverview(
    mission: MissionStorySource,
    ctx: { edges: readonly StorylineFlowEdge[]; missionName: (missionId: string) => string },
): MissionStoryOverview {
    const outcomes = ctx.edges
        .filter((e) => e.fromMissionId === mission.missionId)
        .map((e) => ({
            result: e.result,
            toMissionId: e.toMissionId,
            toMissionName: ctx.missionName(e.toMissionId),
            isSideMission: Boolean(e.isSideMission),
            requiresQuestBankId: e.requiresQuestBankId,
        }));
    return {
        pre: buildStorySteps(mission.preMissionStory?.phrases ?? []),
        mid: collectMidBattleStory(mission),
        post: buildStorySteps(mission.postMissionStory?.phrases ?? [], Boolean(mission.getPostMissionChoiceOptions)),
        outcomes,
    };
}
