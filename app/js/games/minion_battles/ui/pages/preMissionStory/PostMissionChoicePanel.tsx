import React, { useMemo, useState } from 'react';
import { Star } from 'lucide-react';
import type { ChoicePhrase, StoryChoiceAction, StoryChoiceOptionRow } from '../../../storylines/storyTypes';
import {
    ResearchDescriptionText,
    ResearchNodeStageTooltip,
} from '../../components/ResearchNodeTooltip';
import StoryChoiceGrid, {
    STORY_CHOICE_CELL_BUTTON_BASE,
    STORY_CHOICE_CELL_BUTTON_DISABLED,
    STORY_CHOICE_CELL_BUTTON_PADDING,
    STORY_CHOICE_CELL_BUTTON_PRIMARY,
    STORY_CHOICE_CELL_BUTTON_RESEARCH_PADDING,
    STORY_CHOICE_CELL_BUTTON_SELECTED,
    STORY_CHOICE_CELL_BUTTON_SKIP,
} from '../../components/battleUiSlots/StoryChoiceGrid';
import { storyChoiceTestId } from '../../../../../testing/testIds';
import DisabledStoryChoiceTooltip, {
    UNAVAILABLE_CHOICE_REASON,
} from './DisabledStoryChoiceTooltip';
import type { ResearchNodeDef, ResearchNodeLevels } from '../../../../../researchTrees/types';
import { getResearchTree } from '../../../../../researchTrees/list';
import { TestIds } from '../../../../../testing/testIds';
import { arrangeStoryChoiceGridSlots, isStoryChoiceSkipOption } from './storyChoiceGrid';
import { createStoryChoiceSkipOption } from '../../../storylines/storyChoiceOptions';
import { ITEM_ICON_URLS } from '../../../character_defs/items';
import StoryChoiceDescriptionRow from './StoryChoiceDescriptionRow';
import TemporaryRewardTooltip from './TemporaryRewardTooltip';
import ResearchTreeIcon from '../../../../../components/ResearchTreeIcon';

/** Badge on reward options flagged {@link StoryChoiceOptionRow.forYou}. */
export const FOR_YOU_BADGE_LABEL = 'For you';

export interface ResolvedPostMissionChoiceOption {
    action?: StoryChoiceAction;
    disabledLabel?: string;
    researchReward?: {
        treeId: string;
        nodeId: string;
        rewardId: string;
        node: ResearchNodeDef;
    };
    disabled: boolean;
}

interface PostMissionChoicePanelProps {
    phrase: ChoicePhrase;
    options: readonly StoryChoiceOptionRow[];
    amSpectator: boolean;
    waitingForPartyChoiceId: string | null;
    resolveChoiceOption: (option: StoryChoiceOptionRow) => ResolvedPostMissionChoiceOption;
    /** The option picked but not yet confirmed (the story's Next button confirms it). */
    selectedOptionId: string | null;
    /** Clicking an option selects it; it is not chosen until confirmed. */
    onSelect: (
        choiceId: string,
        optionId: string,
        option?: StoryChoiceOptionRow,
        resolvedOption?: ResolvedPostMissionChoiceOption,
    ) => void;
    onSpectatorComplete: () => void;
    /** The chooser's research and equipment, so a research reward's before/after preview diffs against them. */
    researchTrees?: Record<string, string[]>;
    researchNodeLevels?: ResearchNodeLevels;
    equipment?: readonly string[];
    /**
     * The story scene. The hovered research reward's tooltip (else the selected one's) is held open in
     * its top centre, clear of the choice buttons. Without it, research rewards show no tooltip.
     */
    tooltipStageRef?: React.RefObject<HTMLElement | null>;
}

/** Post-mission choices always offer a skip row (shared with the Skip Chapter wizard). */
function syntheticPostMissionSkipOption(): StoryChoiceOptionRow {
    return createStoryChoiceSkipOption();
}

export default function PostMissionChoicePanel({
    phrase,
    options,
    amSpectator,
    waitingForPartyChoiceId,
    resolveChoiceOption,
    selectedOptionId,
    onSelect,
    onSpectatorComplete,
    researchTrees,
    researchNodeLevels,
    equipment,
    tooltipStageRef,
}: PostMissionChoicePanelProps) {
    const gridSlots = useMemo(
        () => arrangeStoryChoiceGridSlots(options, syntheticPostMissionSkipOption()),
        [options],
    );
    const [hoveredOptionId, setHoveredOptionId] = useState<string | null>(null);

    if (amSpectator) {
        return (
            <div data-classname="PostMissionChoicePanel" className="flex h-full min-h-0 w-full flex-col items-center justify-center gap-3 text-center">
                <p className="text-muted text-sm">Spectators do not receive rewards.</p>
                <button
                    type="button"
                    onClick={onSpectatorComplete}
                    className="rounded-lg bg-primary px-6 py-2 font-semibold text-white hover:opacity-90"
                >
                    Next
                </button>
            </div>
        );
    }

    // The hovered research reward's tooltip wins; otherwise the selected one's stays up.
    const researchNodeFor = (optionId: string | null) => {
        const opt = optionId ? gridSlots.find((o) => o?.id === optionId) : undefined;
        if (!opt || isStoryChoiceSkipOption(opt)) return undefined;
        const resolved = resolveChoiceOption(opt);
        return resolved.disabled ? undefined : resolved.researchReward;
    };
    const tooltipReward = researchNodeFor(hoveredOptionId) ?? researchNodeFor(selectedOptionId);

    return (
        <div data-classname="PostMissionChoicePanel" className="flex h-full min-h-0 w-full flex-col gap-1">
            {tooltipReward && tooltipStageRef ? (
                <ResearchNodeStageTooltip
                    key={tooltipReward.rewardId}
                    stageRef={tooltipStageRef}
                    node={tooltipReward.node}
                    tree={getResearchTree(tooltipReward.treeId)}
                    researchTrees={researchTrees}
                    researchNodeLevels={researchNodeLevels}
                    equipment={equipment}
                />
            ) : null}
            {waitingForPartyChoiceId ? (
                <p className="shrink-0 text-center text-xs text-amber-200/90 sm:text-sm">
                    Waiting for other players to choose…
                </p>
            ) : null}
            <div className="min-h-0 flex-1">
                <StoryChoiceGrid
                    cells={gridSlots.map((opt) => {
                        if (!opt) return null;

                        const isSkip = isStoryChoiceSkipOption(opt);
                        const resolvedOption = isSkip
                            ? { disabled: false }
                            : resolveChoiceOption(opt);
                        const researchTree =
                            !isSkip && resolvedOption.researchReward
                                ? getResearchTree(resolvedOption.researchReward.treeId)
                                : undefined;
                        const researchNode = isSkip ? undefined : resolvedOption.researchReward?.node;
                        const isResearchReward = researchNode != null;
                        // A research reward reads as the research itself: its title and description.
                        const title = researchNode?.title ?? opt.loreTitle ?? opt.label;
                        const disabledReason = resolvedOption.disabled
                            ? (resolvedOption.disabledLabel ?? opt.disabledLabel ?? UNAVAILABLE_CHOICE_REASON)
                            : undefined;
                        const isSelected = opt.id === selectedOptionId && !resolvedOption.disabled;
                        const buttonClass = `${STORY_CHOICE_CELL_BUTTON_BASE} ${
                            isResearchReward
                                ? STORY_CHOICE_CELL_BUTTON_RESEARCH_PADDING
                                : STORY_CHOICE_CELL_BUTTON_PADDING
                        } ${
                            resolvedOption.disabled
                                ? `${STORY_CHOICE_CELL_BUTTON_DISABLED} pointer-events-none`
                                : isSelected
                                  ? STORY_CHOICE_CELL_BUTTON_SELECTED
                                  : isSkip
                                  ? STORY_CHOICE_CELL_BUTTON_SKIP
                                  : STORY_CHOICE_CELL_BUTTON_PRIMARY
                        }`;

                        const button = (
                            <button
                                type="button"
                                data-testid={storyChoiceTestId(opt.id)}
                                disabled={resolvedOption.disabled || !!waitingForPartyChoiceId}
                                aria-pressed={isSelected}
                                onClick={() =>
                                    onSelect(
                                        phrase.choiceId,
                                        opt.id,
                                        isSkip ? undefined : opt,
                                        resolvedOption,
                                    )
                                }
                                className={buttonClass}
                                title={isResearchReward || opt.temporaryBuff ? undefined : opt.loreDescription}
                            >
                                <div className="flex w-full min-w-0 shrink-0 items-center justify-center gap-1">
                                    {!isSkip && researchTree ? (
                                        <ResearchTreeIcon
                                            source={researchTree}
                                            data-testid={TestIds.storyChoiceResearchTreeIcon}
                                            className="h-5 w-5"
                                        />
                                    ) : null}
                                    {!isSkip && opt.action?.type === 'equip_item' && ITEM_ICON_URLS[opt.action.itemId] ? (
                                        <img
                                            src={ITEM_ICON_URLS[opt.action.itemId]}
                                            alt=""
                                            data-testid="story-choice-item-icon"
                                            className="h-5 w-5 shrink-0 object-contain"
                                        />
                                    ) : null}
                                    {!isSkip && opt.forYou ? (
                                        <Star
                                            className="h-3 w-3 shrink-0 fill-amber-400 text-amber-400 sm:h-3.5 sm:w-3.5"
                                            aria-hidden
                                        />
                                    ) : null}
                                    <span className="line-clamp-2 text-xs font-medium leading-tight sm:text-sm">
                                        {title}
                                    </span>
                                    {!isSkip && opt.forYou ? (
                                        <span className="hidden shrink-0 rounded-full border border-amber-400/50 bg-amber-400/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-amber-300 sm:inline">
                                            {FOR_YOU_BADGE_LABEL}
                                        </span>
                                    ) : null}
                                </div>
                                {resolvedOption.disabled ? (
                                    <span className="line-clamp-2 text-[10px] leading-snug text-zinc-500 sm:text-xs">
                                        {disabledReason}
                                    </span>
                                ) : researchNode ? (
                                    <span
                                        data-testid={TestIds.storyChoiceResearchDescription}
                                        className="line-clamp-2 w-full min-h-0 shrink-0 text-[10px] leading-snug text-zinc-300 sm:text-xs"
                                    >
                                        <ResearchDescriptionText
                                            text={researchNode.description}
                                            keyPrefix={`${opt.id}-desc`}
                                            textClass=""
                                        />
                                    </span>
                                ) : (
                                    <StoryChoiceDescriptionRow
                                        optionId={opt.id}
                                        description={opt.loreDescription}
                                        action={isSkip ? undefined : opt.action}
                                        temporaryBuff={opt.temporaryBuff}
                                    />
                                )}
                            </button>
                        );

                        if (resolvedOption.disabled) {
                            return (
                                <DisabledStoryChoiceTooltip key={opt.id} reason={disabledReason}>
                                    {button}
                                </DisabledStoryChoiceTooltip>
                            );
                        }

                        return (
                            <div
                                key={opt.id}
                                className="flex h-full min-h-0 w-full min-w-0"
                                onMouseEnter={() => setHoveredOptionId(opt.id)}
                                onMouseLeave={() => setHoveredOptionId((id) => (id === opt.id ? null : id))}
                            >
                                {opt.temporaryBuff ? (
                                    <TemporaryRewardTooltip grant={opt.temporaryBuff} description={opt.loreDescription}>
                                        {button}
                                    </TemporaryRewardTooltip>
                                ) : (
                                    button
                                )}
                            </div>
                        );
                    })}
                />
            </div>
        </div>
    );
}
