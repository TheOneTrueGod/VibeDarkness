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
import InlineDiffText from './InlineDiffText';

const COLUMN_LABEL = 'text-[9px] uppercase tracking-wider text-zinc-500 px-0.5';
const PREVIEW_BOX = 'rounded-lg border border-white bg-black px-2 py-1.5';
const REMOVED_VALUE = 'text-rose-400 line-through decoration-rose-400/90';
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
}

/** The upgraded ability's name and card text, each diffed word by word. Null when either ability is unknown. */
function diffUpgrade({ pair, beforeView, afterView }: UpgradeProps): UpgradeDiff | null {
    const before = getAbility(pair.beforeAbilityId);
    const after = getAbility(pair.afterAbilityId);
    if (!before || !after) return null;
    return {
        title: diffInlineText(before.name, after.name),
        lines: diffInlineLines(
            getAbilityTooltipLines(before, beforeView).map(parseTooltipLine),
            getAbilityTooltipLines(after, afterView).map(parseTooltipLine),
        ),
    };
}

/**
 * Inline style: one description with removed words struck and added words in green. When the text does not
 * change (the upgrade only changes uses, costs or modes), it falls back to the before / after cards.
 */
function UpgradeInline(props: UpgradeProps) {
    const { pair, beforeView, afterView } = props;
    const diff = useMemo(() => diffUpgrade({ pair, beforeView, afterView }), [pair, beforeView, afterView]);
    if (!diff || (!inlineDiffHasChanges(diff.title) && !inlineDiffHasChanges(diff.lines))) {
        return <UpgradeColumns {...props} />;
    }
    return (
        <div data-classname="ResearchUpgradeInline" className={`${PREVIEW_BOX} max-w-[300px] text-xs`}>
            <InlineDiffText lines={diff.title} className="mb-1.5 font-bold" staticClassName="text-white" />
            <InlineDiffText lines={diff.lines} className="space-y-1 leading-[1.35]" />
        </div>
    );
}

/** The old value struck out, then the new one: "~~50~~ 70". Equal values show once, unmarked. */
function ValueDiff({ before, after }: { before: string; after: string }) {
    if (before === after) return <span className="text-white">{after}</span>;
    return (
        <span>
            {before !== '' && <del className={REMOVED_VALUE}>{before}</del>}
            <ins className={`${ADDED_VALUE} ${before !== '' ? 'ml-[0.25em]' : ''}`}>{after}</ins>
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
                        <span className={`${REMOVED_VALUE} text-[12px] tabular-nums`}>{row.before}</span>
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

/** Inline style: one box, each stat once, with its old value struck out before the new one. */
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
