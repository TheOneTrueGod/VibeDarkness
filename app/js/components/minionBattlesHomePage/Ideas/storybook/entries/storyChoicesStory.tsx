import React from 'react';
import PostMissionChoicePanel, {
    type ResolvedPostMissionChoiceOption,
} from '../../../../../games/minion_battles/ui/pages/preMissionStory/PostMissionChoicePanel';
import type { ChoicePhrase, StoryChoiceOptionRow } from '../../../../../games/minion_battles/storylines/storyTypes';
import { RESEARCH_TREES, getResearchNode } from '../../../../../researchTrees/list';
import { isDisabledResearchNode, isDraftResearchNode, isVirtualRootNode } from '../../../../../researchTrees/types';
import { TRAINING_TREE_ID } from '../../../../../researchTrees/trees/training';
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

/** The post-mission reward choice (`PostMissionChoicePanel`), as a campsite or training station offers research. */
export const STORY_CHOICES_STORY: StorybookEntry = {
    id: 'story-choices',
    name: 'Story Choices',
    description:
        'Post-mission reward buttons. A research reward shows its research title and description, and hovering it opens that research\'s tooltip. E.g. ?tree=light&count=3.',
    controls: [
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
        const options = [...researchRows(controlString(values, 'tree'), controlNumber(values, 'count')), PLAIN_OPTION];
        const phrase: ChoicePhrase = { type: 'choice', choiceId: CHOICE_ID, options };
        return (
            <div className="h-72 w-full max-w-4xl rounded-lg border border-border-custom bg-dark-900/60 p-3">
                <PostMissionChoicePanel
                    phrase={phrase}
                    options={options}
                    amSpectator={false}
                    waitingForPartyChoiceId={null}
                    resolveChoiceOption={resolveOption}
                    onChoose={() => {}}
                    onSpectatorComplete={() => {}}
                />
            </div>
        );
    },
};
