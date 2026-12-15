import React, { useRef, useState } from 'react';
import PostMissionChoicePanel, {
    type ResolvedPostMissionChoiceOption,
} from '../../../../../games/minion_battles/ui/pages/preMissionStory/PostMissionChoicePanel';
import type { ChoicePhrase, StoryChoiceOptionRow } from '../../../../../games/minion_battles/storylines/storyTypes';
import StoryFloatingActions from '../../../../../games/minion_battles/ui/pages/preMissionStory/StoryFloatingActions';
import { RESEARCH_TREES, getResearchNode } from '../../../../../researchTrees/list';
import { isDisabledResearchNode, isDraftResearchNode, isVirtualRootNode } from '../../../../../researchTrees/types';
import { TRAINING_TREE_ID } from '../../../../../researchTrees/trees/training';
import { EARTH_NODE_EARTH_CORE, EARTH_TREE_ID } from '../../../../../researchTrees/trees/earth';
import { FOUND_BERRIES } from '../../../../../games/minion_battles/storylines/WorldOfDarkness/questMissions/found_berries';
import {
    SURFACE_METAL_CHOICE_ID,
    SURFACE_METAL_DEPOSIT,
} from '../../../../../games/minion_battles/storylines/WorldOfDarkness/questMissions/surface_metal_deposit';
import { controlNumber, controlString, type StorybookEntry } from '../storybookTypes';

const CHOICE_ID = 'storybook_choice';

/** A non-research row, to compare with the research rewards beside it. */
const PLAIN_OPTION: StoryChoiceOptionRow = {
    id: 'plain',
    label: 'Gather supplies',
    loreDescription: 'Search the camp for anything useful.',
    action: { type: 'grant_resources', metal: 1 },
};

/** The first `count` offerable nodes of a tree, as campsite research rows. */
function researchRows(treeId: string, count: number): StoryChoiceOptionRow[] {
    const tree = RESEARCH_TREES.find((t) => t.id === treeId);
    if (!tree) return [];
    return tree.nodes
        .filter((node) => !isVirtualRootNode(node) && !isDisabledResearchNode(node) && !isDraftResearchNode(node))
        .slice(0, count)
        .map((node) => ({
            id: `${treeId}+${node.id}`,
            label: node.title,
            loreTitle: node.title,
            loreDescription: node.flavorText ?? node.description,
            action: { type: 'grant_research_to_player', treeId, nodeId: node.id },
        }));
}

/** The real location-card choices, which grant temporary buffs (Extract Metal as an Earth Core holder sees it). */
function locationRows(source: string): StoryChoiceOptionRow[] {
    if (source === 'metal') {
        return SURFACE_METAL_DEPOSIT.getPostMissionChoiceOptions({
            choiceId: SURFACE_METAL_CHOICE_ID,
            equippedItemIds: [],
            playerResearchTrees: { [EARTH_TREE_ID]: [EARTH_NODE_EARTH_CORE] },
            playerId: 'storybook',
        }) ?? [];
    }
    const choice = FOUND_BERRIES.postMissionStory?.phrases.find((phrase) => phrase.type === 'choice');
    return choice?.type === 'choice' ? choice.options : [];
}

function resolveOption(option: StoryChoiceOptionRow): ResolvedPostMissionChoiceOption {
    const action = option.action;
    if (action?.type !== 'grant_research_to_player') return { action, disabled: false };
    const node = getResearchNode(action.treeId, action.nodeId);
    return {
        action,
        disabled: !node,
        researchReward: node
            ? { treeId: action.treeId, nodeId: action.nodeId, rewardId: `${action.treeId}+${action.nodeId}`, node }
            : undefined,
    };
}

/**
 * A stand-in story scene above the choice grid, as in the live story: research tooltips sit top-centre in it,
 * a click selects an option, and Next (bottom of the scene) confirms it.
 */
function ChoiceScene({ phrase, options }: { phrase: ChoicePhrase; options: StoryChoiceOptionRow[] }) {
    const sceneRef = useRef<HTMLDivElement>(null);
    const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
    const [confirmedOptionId, setConfirmedOptionId] = useState<string | null>(null);
    return (
        <div className="flex w-full max-w-4xl flex-col gap-2">
            {/* Laid out like PreMissionStoryLayout's centre: the tooltip stage, then Back / Next below it. */}
            <div className="flex h-80 flex-col rounded-lg border border-border-custom bg-gradient-to-b from-stone-900 to-black text-xs text-muted">
                <div ref={sceneRef} className="flex min-h-0 flex-1 items-center justify-center">
                    {confirmedOptionId ? `Confirmed: ${confirmedOptionId}` : 'Story scene'}
                </div>
                <div className="flex justify-center pb-4">
                    <StoryFloatingActions
                        canGoBack={false}
                        onBack={() => {}}
                        showNext={selectedOptionId != null}
                        onNext={() => {
                            setConfirmedOptionId(selectedOptionId);
                            setSelectedOptionId(null);
                        }}
                    />
                </div>
            </div>
            <div className="h-48 w-full rounded-lg border border-border-custom bg-dark-900/60 p-3">
                <PostMissionChoicePanel
                    phrase={phrase}
                    options={options}
                    amSpectator={false}
                    waitingForPartyChoiceId={null}
                    resolveChoiceOption={resolveOption}
                    selectedOptionId={selectedOptionId}
                    onSelect={(_choiceId, optionId) => setSelectedOptionId(optionId)}
                    onSpectatorComplete={() => {}}
                    tooltipStageRef={sceneRef}
                />
            </div>
        </div>
    );
}

/** The post-mission reward choice (`PostMissionChoicePanel`), as a campsite or training station offers research. */
export const STORY_CHOICES_STORY: StorybookEntry = {
    id: 'story-choices',
    name: 'Story Choices',
    description:
        'Post-mission reward buttons. ?source=berries or ?source=metal shows the location-card choices and their temporary rewards. A research reward shows its research title and description, and hovering it opens that research\'s tooltip, top-centre in the story scene; clicking selects and Next confirms. E.g. ?tree=light&count=3.',
    controls: [
        {
            kind: 'select',
            id: 'source',
            label: 'Choices',
            options: [
                { value: 'research', label: 'Research rewards' },
                { value: 'berries', label: 'Found Berries' },
                { value: 'metal', label: 'Surface metal deposit' },
            ],
            defaultValue: 'research',
        },
        {
            kind: 'select',
            id: 'tree',
            label: 'Research tree',
            options: RESEARCH_TREES.map((tree) => ({ value: tree.id, label: tree.title })),
            defaultValue: TRAINING_TREE_ID,
        },
        { kind: 'range', id: 'count', label: 'Research rewards', min: 1, max: 5, defaultValue: 4 },
    ],
    render: (values) => {
        const source = controlString(values, 'source');
        const options = source === 'research'
            ? [...researchRows(controlString(values, 'tree'), controlNumber(values, 'count')), PLAIN_OPTION]
            : locationRows(source);
        const phrase: ChoicePhrase = { type: 'choice', choiceId: CHOICE_ID, options };
        return <ChoiceScene key={source} phrase={phrase} options={options} />;
    },
};
