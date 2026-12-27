/**
 * AbilityTooltip - Tooltip for abilities with a title and one or more lines.
 * Static text and dynamic text (wrapped in {}) are rendered in different colours.
 * Prefer `segmentLines` (from formatTooltipLines) for research-aware tokens; legacy
 * `{value}` / `{text:#hex}` strings still work via `lines`.
 * Desktop tooltips portal via {@link AnchoredPortalTooltip} and auto-flip to stay visible.
 */

import React from 'react';
import type { TooltipSegment } from '../../abilities/tooltipTokens';
import { AnchoredPortalTooltip } from './AnchoredPortalTooltip';
import { parseTooltipLine, type TooltipLineSegment } from '../../abilities/tooltipLineSegments';
import { keywordGlossaryEntries, type KeywordGlossaryEntry } from '../../abilities/keywords/keywordRegistry';
import { getDisabledReasonDisplay, type DisabledReason } from './abilityDisabledReason';
import type { SimplifiedAbilityTimeline as SimplifiedTimelineModel } from '../../abilities/simplifiedAbilityTimeline';
import { SimplifiedAbilityTimeline } from './SimplifiedAbilityTimeline';
import type { AbilityReach } from '../../abilities/abilityReach';
import AbilityReachRow from './AbilityReachRow';
import { useAbilityTooltipParts, type AbilityTooltipParts } from '../abilityTooltipComplexity';
import { verbalizeTooltipNumbers, verbalizeTooltipSegments } from '../../abilities/tooltipMagnitude';

/** Unified render shape (legacy parse + TooltipSegment). */
type RenderSegment = TooltipLineSegment;

function tooltipSegmentToRender(seg: TooltipSegment): RenderSegment {
    return {
        text: seg.text,
        dynamic: seg.role === 'dynamic',
        color: seg.color,
    };
}

/** Prefer pre-resolved segmentLines; otherwise legacy-parse each string line. */
function resolveLinesForRender(
    lines: string[],
    segmentLines?: TooltipSegment[][],
): RenderSegment[][] {
    if (segmentLines && segmentLines.length > 0) {
        return segmentLines.map((row) => row.map(tooltipSegmentToRender));
    }
    return lines.map(parseTooltipLine);
}

/** Keyword cards for this complexity. Words replace figures when the level says so, including inside the descriptions. */
function keywordEntriesForParts(
    entries: readonly KeywordGlossaryEntry[],
    parts: Pick<AbilityTooltipParts, 'keywordCards' | 'verbalNumbers'>,
): readonly KeywordGlossaryEntry[] {
    if (!parts.keywordCards) return [];
    if (!parts.verbalNumbers) return entries;
    return entries.map((entry) => ({
        ...entry,
        title: verbalizeTooltipNumbers(entry.title),
        description: verbalizeTooltipNumbers(entry.description),
    }));
}

function renderSegmentSpans(
    segments: RenderSegment[],
    staticClassName: string,
): React.ReactNode {
    return segments.map((seg, j) => (
        <span
            key={j}
            className={seg.color ? undefined : (seg.dynamic ? 'text-amber-300' : staticClassName)}
            style={seg.color ? { color: seg.color } : undefined}
        >
            {seg.text}
        </span>
    ));
}

export interface AbilityTooltipProps {
    /** Tooltip title (e.g. ability name). */
    title: string;
    /**
     * Legacy string lines. Use `{value}` for dynamic parts (e.g. "Hit {1} enemy for {8} damage").
     * Ignored for content when `segmentLines` is set (still required for callers that always pass it).
     */
    lines: string[];
    /**
     * Pre-resolved token segments from `formatTooltipLines`. When set (non-empty),
     * these are rendered instead of parsing `lines`.
     */
    segmentLines?: TooltipSegment[][];
    /** When set, shows why the ability is disabled: a rose card left of the tooltip on desktop, a section under it on mobile. */
    disabledReason?: DisabledReason;
    /** Whether this is a mobile overlay (full-width with dismiss). */
    isMobileOverlay?: boolean;
    /** Called when the mobile overlay's X button is tapped. */
    onDismiss?: () => void;
    /** Required for desktop tooltips — portals above/beside the anchor and auto-flips. */
    anchorRef?: React.RefObject<HTMLElement | null>;
    /** Whether the portaled desktop tooltip is visible. Defaults to true when rendered. */
    open?: boolean;
    /** Extra reminder cards appended after keyword cards (e.g. how the ability recovers uses). */
    extraKeywordEntries?: readonly KeywordGlossaryEntry[];
    /** The card's flavour line (`AbilityStatic.flavorText`), shown in italics under the card text. */
    flavorText?: string;
    /** The cast's windup / active / cooldown, drawn as a segmented bar at the bottom of the card. */
    timeline?: SimplifiedTimelineModel;
    /** Range, area, targets and recovery time, drawn on one line under the timeline (`getAbilityReach`). */
    reach?: AbilityReach;
}

const TOOLTIP_WIDTH = 180;
const TOOLTIP_HEIGHT = 200;
const KEYWORD_CARD_WIDTH = 150;
const LINE_HEIGHT = 1.35;
/** Gives an empty line (`TOOLTIP_BLANK_LINE`) height; with the gaps either side it is about one line of text. */
const BLANK_LINE_CLASS = '[&>div:empty]:h-2';

export default function AbilityTooltip({
    title,
    lines,
    segmentLines,
    disabledReason,
    isMobileOverlay = false,
    onDismiss,
    anchorRef,
    open = true,
    extraKeywordEntries = [],
    flavorText,
    timeline,
    reach,
}: AbilityTooltipProps) {
    const reasonDisplay = disabledReason ? getDisabledReasonDisplay(disabledReason) : null;
    const renderedLines = resolveLinesForRender(lines, segmentLines);
    // Reminder cards match the real keyword text ("Pierce 1"), before a word level swaps the digits.
    const keywordEntries = tooltipKeywordEntries(renderedLines, extraKeywordEntries);
    // Ability Tooltip Complexity: which optional parts this player sees.
    const parts = useAbilityTooltipParts();
    const displayLines = parts.verbalNumbers ? verbalizeTooltipSegments(renderedLines) : renderedLines;
    const shownFlavor = flavorText && parts.verbalNumbers ? verbalizeTooltipNumbers(flavorText) : flavorText;
    const shownKeywords = keywordEntriesForParts(keywordEntries, parts);

    if (isMobileOverlay) {
        return (
            <div
                className="absolute inset-x-0 bottom-0 bg-black border-t border-dark-600 p-4 z-50"
                style={{ minHeight: TOOLTIP_HEIGHT }}
            >
                <div className="relative mb-2">
                    <h3 className="text-white font-bold text-sm text-center">{title}</h3>
                    <button
                        onClick={onDismiss}
                        className="absolute right-0 top-0 text-muted hover:text-white text-lg leading-none px-1"
                    >
                        &times;
                    </button>
                </div>
                <div className={`text-gray-200 text-xs leading-relaxed space-y-1 ${BLANK_LINE_CLASS}`}>
                    {displayLines.map((segs, i) => (
                        <div key={i} style={{ lineHeight: LINE_HEIGHT }}>
                            {renderSegmentSpans(segs, 'text-muted')}
                        </div>
                    ))}
                </div>
                {shownFlavor && <p className="mt-2 text-xs italic text-muted">{shownFlavor}</p>}
                {parts.timeline && timeline && <SimplifiedAbilityTimeline timeline={timeline} className="mt-3" />}
                {parts.reach && reach && <AbilityReachRow reach={reach} className="mt-2" />}
                {shownKeywords.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                        {shownKeywords.map((entry) => (
                            <KeywordCard key={entry.title} entry={entry} className="flex-1 min-w-[140px]" />
                        ))}
                    </div>
                )}
                {reasonDisplay && (
                    <div className="mt-3 pt-3 border-t border-rose-900">
                        <p className="text-rose-300 font-bold text-xs">{reasonDisplay.title}</p>
                        <p className="text-rose-200 text-xs mt-0.5">{reasonDisplay.description}</p>
                    </div>
                )}
            </div>
        );
    }

    if (!anchorRef) {
        return null;
    }

    return (
        <AnchoredPortalTooltip
            anchorRef={anchorRef}
            open={open}
            placement="top"
            autoFlip
            bare
            className="flex items-start gap-2"
        >
            <AbilityTooltipCards
                title={title}
                content={
                    displayLines.map((segs, i) => (
                        <div key={i}>
                            {renderSegmentSpans(segs, 'text-gray-200')}
                        </div>
                    ))
                }
                flavorText={flavorText}
                timeline={timeline}
                reach={reach}
                keywordEntries={keywordEntries}
                reasonDisplay={reasonDisplay}
            />
        </AnchoredPortalTooltip>
    );
}

export interface AbilityTooltipCardsProps {
    /** The card's heading: the ability name, or any node (e.g. a research diff of the name). */
    title: React.ReactNode;
    /** The card text, one element per line. */
    content: React.ReactNode;
    flavorText?: string;
    timeline?: SimplifiedTimelineModel;
    /** An older timeline drawn faded above `timeline` (a research upgrade that changes the cast's timing). */
    previousTimeline?: SimplifiedTimelineModel;
    /** Range, area and targets on one line under the timeline. */
    reach?: AbilityReach;
    /** The reach before a research upgrade: changed values read old → new. */
    previousReach?: AbilityReach;
    /** Reminder cards in a column to the right of the card. */
    keywordEntries?: readonly KeywordGlossaryEntry[];
    /** Why the ability can't be used, in a rose card to the left. */
    reasonDisplay?: { title: string; description: string } | null;
}

/**
 * The desktop ability tooltip's cards: the roughly square card (title, text, flavour, timeline and reach row at the bottom)
 * with an optional disabled-reason card on its left and keyword reminder cards on its right. Returns the cards
 * as siblings: put them in a `flex items-start gap-2` row. `AbilityTooltip` portals them beside an ability card;
 * the research preview draws them in place. Parts the player's Ability Tooltip Complexity turns off
 * (keyword cards, timeline, reach row) are dropped here, so every caller obeys the setting.
 */
export function AbilityTooltipCards({
    title,
    content,
    flavorText,
    timeline,
    previousTimeline,
    reach,
    previousReach,
    keywordEntries = [],
    reasonDisplay,
}: AbilityTooltipCardsProps) {
    const parts = useAbilityTooltipParts();
    const shownFlavor = flavorText && parts.verbalNumbers ? verbalizeTooltipNumbers(flavorText) : flavorText;
    if (!parts.timeline) {
        timeline = undefined;
        previousTimeline = undefined;
    }
    if (!parts.reach) {
        reach = undefined;
        previousReach = undefined;
    }
    keywordEntries = keywordEntriesForParts(keywordEntries, parts);
    return (
        <>
            {reasonDisplay && (
                // Why the ability can't be used, on the left; reminder cards sit on the right.
                <div className="rounded-lg border border-rose-400 bg-black p-2 shadow-lg" style={{ width: KEYWORD_CARD_WIDTH }}>
                    <h4 className="text-rose-300 font-bold text-xs mb-1">{reasonDisplay.title}</h4>
                    <p className="text-rose-200 text-xs" style={{ lineHeight: LINE_HEIGHT }}>
                        {reasonDisplay.description}
                    </p>
                </div>
            )}
            <div
                data-classname="AbilityTooltipCard"
                className="flex flex-col rounded-lg border border-white bg-black p-3 shadow-lg"
                style={{ width: TOOLTIP_WIDTH, minHeight: TOOLTIP_HEIGHT }}
            >
                <h3 className="text-white font-bold text-xs mb-4 text-center">{title}</h3>
                <div className={`text-xs space-y-1 ${BLANK_LINE_CLASS}`} style={{ lineHeight: LINE_HEIGHT }}>
                    {content}
                </div>
                {shownFlavor && <p className="mt-3 text-xs italic text-muted">{shownFlavor}</p>}
                {(timeline || previousTimeline || reach) && (
                    <div className="mt-auto flex flex-col gap-1 pt-3">
                        {previousTimeline && (
                            <SimplifiedAbilityTimeline
                                timeline={previousTimeline}
                                className="opacity-40 grayscale"
                            />
                        )}
                        {timeline && <SimplifiedAbilityTimeline timeline={timeline} />}
                        {reach && <AbilityReachRow reach={reach} previous={previousReach} className="mt-1" />}
                    </div>
                )}
            </div>
            {keywordEntries.length > 0 && (
                <div className="flex flex-col gap-2" style={{ width: KEYWORD_CARD_WIDTH }}>
                    {keywordEntries.map((entry) => (
                        <KeywordCard key={entry.title} entry={entry} />
                    ))}
                </div>
            )}
        </>
    );
}

/** Reminder cards for the described keywords among a tooltip's dynamic spans, then `extra`. */
export function tooltipKeywordEntries(
    lines: readonly (readonly { text: string; dynamic: boolean }[])[],
    extra: readonly KeywordGlossaryEntry[] = [],
): KeywordGlossaryEntry[] {
    return [
        ...keywordGlossaryEntries(lines.flatMap((segs) => segs.filter((seg) => seg.dynamic).map((seg) => seg.text))),
        ...extra,
    ];
}

/** A Slay-the-Spire-style reminder card for one keyword (title + description). Also used by the Ideas Glossary. */
export function KeywordCard({ entry, className = '' }: { entry: KeywordGlossaryEntry; className?: string }) {
    return (
        <div className={`rounded-lg border border-white bg-black p-2 shadow-lg ${className}`}>
            <h4 className="text-amber-300 font-bold text-xs mb-1">{entry.title}</h4>
            <div className="text-xs" style={{ lineHeight: LINE_HEIGHT }}>
                {renderSegmentSpans(parseTooltipLine(entry.description), 'text-gray-200')}
            </div>
        </div>
    );
}
