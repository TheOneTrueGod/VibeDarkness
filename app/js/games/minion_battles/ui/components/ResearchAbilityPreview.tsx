import React, { useMemo } from 'react';
import type { ResearchNodeDef, ResearchNodeLevels } from '../../../../researchTrees/types';
import {
    buildResearchNodePreview,
    researchPreviewIsEmpty,
    type ResearchPreviewStat,
    type ResearchPreviewUpgrade,
    type ResearchView,
} from '../../research/researchNodePreview';
import { getAbility } from '../../abilities/AbilityRegistry';
import ResourcePill, { RESOURCE_PILL_SIZE_SMALL } from '../../../../components/ResourcePill';
import StatPill from '../../../../components/StatPill';
import { AbilitySlotPreview } from './AbilitySlotPreview';
import { ResourceIcon } from './resources/ResourceIcon';
import { getAbilityTooltipLines } from '../../abilities/abilityTooltipLines';
import { parseTooltipLine } from '../../abilities/tooltipLineSegments';
import {
    diffInlineLines,
    diffInlineText,
    inlineDiffHasChanges,
    type InlineDiffLine,
} from '../../research/inlineTextDiff';
import { useResearchPreviewStyle } from '../../research/researchPreviewStyle';
import InlineDiffText, { DiffArrow, InlineDiffLineView } from './InlineDiffText';
import { AbilityTooltipCards, tooltipKeywordEntries } from './AbilityTooltip';
import { useAbilityTooltipParts } from '../abilityTooltipComplexity';
import { verbalizeTooltipSegments } from '../../abilities/tooltipMagnitude';
import { recoveryGlossaryEntries } from './recoveryChargeDefinitions';
import { getAbilityReach, type AbilityReach } from '../../abilities/abilityReach';
import { getAbilityUseConfig } from '../../abilities/abilityUses';
import type { KeywordGlossaryEntry } from '../../abilities/keywords/keywordRegistry';
import {
    SIMPLIFIED_TIMELINE_SECTION_ORDER,
    simplifiedAbilityTimelineFor,
    type SimplifiedAbilityTimeline as SimplifiedTimelineModel,
} from '../../abilities/simplifiedAbilityTimeline';

const COLUMN_LABEL = 'text-[9px] uppercase tracking-wider text-zinc-500 px-0.5';
const PREVIEW_BOX = 'rounded-lg border border-white bg-black px-2 py-1.5';
const REMOVED_VALUE = 'text-rose-400 no-underline';
const ADDED_VALUE = 'text-emerald-400 font-semibold no-underline';

export interface ResearchAbilityPreviewProps {
    treeId: string;
    node: ResearchNodeDef;
    researchTrees?: Record<string, string[]>;
    researchNodeLevels?: ResearchNodeLevels;
    currentLevel?: number;
    equipment?: readonly string[];
    /** Draw a divider when flavor or a selection reason sits above this block. */
    divided?: boolean;
}

function StatValue({ row, side }: { row: ResearchPreviewStat; side: 'before' | 'after' }) {
    const value = side === 'before' ? row.before : row.after;
    if (row.kind === 'text') {
        return <p className="text-[11px] leading-snug text-gray-200">{value}</p>;
    }
    if (row.kind === 'stat') {
        const detail = side === 'before' ? row.detailBefore : row.detailAfter;
        if (detail !== undefined) {
            return (
                <div className="flex flex-col items-start gap-1" title={row.label}>
                    <StatPill stat={row.stat} amount={value} />
                    <span className="text-[11px] leading-snug text-gray-200">{detail}</span>
                </div>
            );
        }
        return (
            <div className="flex items-center gap-1.5" title={row.label}>
                <StatPill stat={row.stat} amount={value} />
                <span className="text-[11px] text-gray-200">{row.label}</span>
            </div>
        );
    }
    if (row.kind === 'campaign') {
        return (
            <div className="flex flex-col gap-0.5" title={row.label}>
                <span className="text-[10px] text-gray-400">{row.label}</span>
                <ResourcePill
                    resource={row.resource}
                    count={Number(value)}
                    size={RESOURCE_PILL_SIZE_SMALL}
                    appearance={row.resource === 'hunger' ? 'hunger' : 'default'}
                />
            </div>
        );
    }
    return (
        <div className="flex items-center gap-1.5" title={row.label}>
            <ResourceIcon resourceId={row.resourceId} size={16} />
            <span className="text-[10px] text-gray-400">{row.label}</span>
            <span className="text-[12px] font-semibold tabular-nums text-white">{value}</span>
        </div>
    );
}

function ResearchAbilityCard({ abilityId, gameState }: { abilityId: string; gameState: ResearchView }) {
    const ability = getAbility(abilityId);
    if (!ability) return null;
    return <AbilitySlotPreview ability={ability} tooltipContext={gameState} />;
}

function StatColumns({ rows }: { rows: ResearchPreviewStat[] }) {
    return (
        <div className="flex items-start gap-2">
            <div className="flex min-w-[148px] flex-col gap-1">
                <div className={COLUMN_LABEL}>Before</div>
                <div className="flex flex-col gap-1.5 rounded-lg border border-white bg-black px-2 py-1.5">
                    {rows.map((row) => (
                        <StatValue key={row.id} row={row} side="before" />
                    ))}
                </div>
            </div>
            <div className="shrink-0 self-center text-base text-zinc-400">→</div>
            <div className="flex min-w-[148px] flex-col gap-1">
                <div className={COLUMN_LABEL}>After</div>
                <div className="flex flex-col gap-1.5 rounded-lg border border-white bg-black px-2 py-1.5">
                    {rows.map((row) => (
                        <StatValue key={row.id} row={row} side="after" />
                    ))}
                </div>
            </div>
        </div>
    );
}

interface UpgradeProps {
    pair: ResearchPreviewUpgrade;
    beforeView: ResearchView;
    afterView: ResearchView;
}

/** Columns style: the ability card before, an arrow, and the card after. */
function UpgradeColumns({ pair, beforeView, afterView }: UpgradeProps) {
    return (
        <div className="flex items-start gap-2">
            <div className="flex flex-col gap-1">
                <div className={COLUMN_LABEL}>Before</div>
                <ResearchAbilityCard abilityId={pair.beforeAbilityId} gameState={beforeView} />
            </div>
            <div className="shrink-0 self-center text-base text-zinc-400">→</div>
            <div className="flex flex-col gap-1">
                <div className={COLUMN_LABEL}>After</div>
                <ResearchAbilityCard abilityId={pair.afterAbilityId} gameState={afterView} />
            </div>
        </div>
    );
}

interface UpgradeDiff {
    title: InlineDiffLine[];
    lines: InlineDiffLine[];
    flavorText?: string;
    timeline: SimplifiedTimelineModel;
    /** The old timeline, set only when the upgrade changes it. */
    previousTimeline?: SimplifiedTimelineModel;
    reach: AbilityReach;
    previousReach: AbilityReach;
    keywordEntries: KeywordGlossaryEntry[];
}

function sameTimeline(a: SimplifiedTimelineModel, b: SimplifiedTimelineModel): boolean {
    return SIMPLIFIED_TIMELINE_SECTION_ORDER.every((id) => Math.abs(a[id] - b[id]) < 1e-6);
}

function sameReach(a: AbilityReach, b: AbilityReach): boolean {
    return a.range === b.range && a.targets === b.targets && a.area?.radius === b.area?.radius;
}

/**
 * The upgraded ability's tooltip as one card: its name and text diffed word by word, the after timeline
 * (with the old one when it changes) and the after card's keyword reminders. Null when either ability is unknown.
 */
function diffUpgrade({ pair, beforeView, afterView }: UpgradeProps, verbalNumbers: boolean): UpgradeDiff | null {
    const before = getAbility(pair.beforeAbilityId);
    const after = getAbility(pair.afterAbilityId);
    if (!before || !after) return null;
    const beforeLines = getAbilityTooltipLines(before, beforeView).map(parseTooltipLine);
    const afterLines = getAbilityTooltipLines(after, afterView).map(parseTooltipLine);
    // Keyword cards still match "Pierce 1"; the diff the player reads uses the words.
    const shown = (rows: typeof afterLines) => (verbalNumbers ? verbalizeTooltipSegments(rows) : rows);
    const timeline = simplifiedAbilityTimelineFor(after, undefined, afterView);
    const previousTimeline = simplifiedAbilityTimelineFor(before, undefined, beforeView);
    const useConfig = getAbilityUseConfig(after.id);
    return {
        title: diffInlineText(before.name, after.name),
        lines: diffInlineLines(shown(beforeLines), shown(afterLines)),
        flavorText: after.flavorText,
        timeline,
        previousTimeline: sameTimeline(timeline, previousTimeline) ? undefined : previousTimeline,
        reach: getAbilityReach(after, afterView),
        previousReach: getAbilityReach(before, beforeView),
        keywordEntries: tooltipKeywordEntries(
            afterLines,
            recoveryGlossaryEntries(useConfig.recoveries, useConfig.refillsEachRound),
        ),
    };
}

/**
 * Inline style: the ability's tooltip card (the same `AbilityTooltipCards` as a hovered ability) with removed
 * words in red, an arrow, and added words in green; the reach row diffs the same way. When neither text, timing
 * nor reach changes (the upgrade only changes uses, costs or modes), it falls back to the before / after cards.
 */
function UpgradeInline(props: UpgradeProps) {
    const { pair, beforeView, afterView } = props;
    // A timing or reach change the player's tooltip complexity hides doesn't count as a visible change.
    const parts = useAbilityTooltipParts();
    const diff = useMemo(
        () => diffUpgrade({ pair, beforeView, afterView }, parts.verbalNumbers),
        [pair, beforeView, afterView, parts.verbalNumbers],
    );
    if (
        !diff ||
        (
            !inlineDiffHasChanges(diff.title) &&
            !inlineDiffHasChanges(diff.lines) &&
            (!parts.timeline || !diff.previousTimeline) &&
            (!parts.reach || sameReach(diff.reach, diff.previousReach))
        )
    ) {
        return <UpgradeColumns {...props} />;
    }
    return (
        <div data-classname="ResearchUpgradeInline" className="flex items-start gap-2">
            <AbilityTooltipCards
                title={<InlineDiffText lines={diff.title} staticClassName="text-white" />}
                content={diff.lines.map((line, i) => <InlineDiffLineView key={i} line={line} />)}
                flavorText={diff.flavorText}
                timeline={diff.timeline}
                previousTimeline={diff.previousTimeline}
                reach={diff.reach}
                previousReach={diff.previousReach}
                keywordEntries={diff.keywordEntries}
            />
        </div>
    );
}

/** The old value in red, an arrow, then the new one in green: "50 → 70". Equal values show once, unmarked. */
function ValueDiff({ before, after }: { before: string; after: string }) {
    if (before === after) return <span className="text-white">{after}</span>;
    return (
        <span>
            {before !== '' && <del className={REMOVED_VALUE}>{before}</del>}
            {before !== '' && <DiffArrow />}
            <ins className={ADDED_VALUE}>{after}</ins>
        </span>
    );
}

function StatInlineRow({ row }: { row: ResearchPreviewStat }) {
    if (row.kind === 'text') {
        return <InlineDiffText lines={diffInlineText(row.before, row.after)} className="text-[11px] leading-snug" />;
    }
    if (row.kind === 'stat') {
        const changed = row.before !== row.after;
        const hasDetail = row.detailBefore !== undefined || row.detailAfter !== undefined;
        return (
            <div className="flex flex-col items-start gap-1" title={row.label}>
                <div className="flex items-center gap-1.5">
                    {changed && <span className={`${REMOVED_VALUE} text-[12px] tabular-nums`}>{row.before}</span>}
                    {changed && <DiffArrow />}
                    <StatPill stat={row.stat} amount={row.after} />
                    {!hasDetail && <span className="text-[11px] text-gray-200">{row.label}</span>}
                </div>
                {hasDetail && (
                    <InlineDiffText
                        lines={diffInlineText(row.detailBefore ?? '', row.detailAfter ?? '')}
                        className="text-[11px] leading-snug"
                    />
                )}
            </div>
        );
    }
    if (row.kind === 'campaign') {
        return (
            <div className="flex flex-col gap-0.5" title={row.label}>
                <span className="text-[10px] text-gray-400">{row.label}</span>
                <div className="flex items-center gap-1.5">
                    {row.before !== row.after && (
                        <>
                            <span className={`${REMOVED_VALUE} text-[12px] tabular-nums`}>{row.before}</span>
                            <DiffArrow />
                        </>
                    )}
                    <ResourcePill
                        resource={row.resource}
                        count={Number(row.after)}
                        size={RESOURCE_PILL_SIZE_SMALL}
                        appearance={row.resource === 'hunger' ? 'hunger' : 'default'}
                    />
                </div>
            </div>
        );
    }
    return (
        <div className="flex items-center gap-1.5" title={row.label}>
            <ResourceIcon resourceId={row.resourceId} size={16} />
            <span className="text-[10px] text-gray-400">{row.label}</span>
            <span className="text-[12px] tabular-nums">
                <ValueDiff before={row.before} after={row.after} />
            </span>
        </div>
    );
}

/** Inline style: one box, each stat once, with its old value in red, an arrow, then the new one. */
function StatInline({ rows }: { rows: ResearchPreviewStat[] }) {
    return (
        <div data-classname="ResearchStatInline" className={`flex min-w-[148px] max-w-[300px] flex-col gap-1.5 ${PREVIEW_BOX}`}>
            {rows.map((row) => (
                <StatInlineRow key={row.id} row={row} />
            ))}
        </div>
    );
}

export default function ResearchAbilityPreview({
    treeId,
    node,
    researchTrees,
    researchNodeLevels,
    currentLevel = 0,
    equipment,
    divided = false,
}: ResearchAbilityPreviewProps) {
    const preview = useMemo(
        () => buildResearchNodePreview({
            treeId,
            node,
            researchTrees,
            researchNodeLevels,
            currentLevel,
            equipment,
        }),
        [treeId, node, researchTrees, researchNodeLevels, currentLevel, equipment],
    );

    const style = useResearchPreviewStyle();

    if (researchPreviewIsEmpty(preview)) return null;

    return (
        <div
            data-classname="ResearchAbilityPreview"
            className={`flex flex-col gap-3 ${divided ? 'mt-2 border-t border-zinc-700 pt-2' : ''}`}
        >
            {preview.stats.length > 0 && (
                style === 'inline' ? <StatInline rows={preview.stats} /> : <StatColumns rows={preview.stats} />
            )}
            {preview.unlocks.length > 0 && (
                <div className="flex flex-col gap-1">
                    <div className={COLUMN_LABEL}>Unlocks</div>
                    <div className="flex flex-wrap items-start gap-2">
                        {preview.unlocks.map((abilityId) => (
                            <ResearchAbilityCard
                                key={abilityId}
                                abilityId={abilityId}
                                gameState={preview.afterView}
                            />
                        ))}
                    </div>
                </div>
            )}
            {preview.upgrades.map((pair) => (
                style === 'inline' ? (
                    <UpgradeInline
                        key={`${pair.beforeAbilityId}->${pair.afterAbilityId}`}
                        pair={pair}
                        beforeView={preview.beforeView}
                        afterView={preview.afterView}
                    />
                ) : (
                    <UpgradeColumns
                        key={`${pair.beforeAbilityId}->${pair.afterAbilityId}`}
                        pair={pair}
                        beforeView={preview.beforeView}
                        afterView={preview.afterView}
                    />
                )
            ))}
        </div>
    );
}
