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
import { keywordGlossaryEntries, type KeywordGlossaryEntry } from '../../abilities/keywords/keywordRegistry';
import { getDisabledReasonDisplay, type DisabledReason } from './abilityDisabledReason';
import type { SimplifiedAbilityTimeline as SimplifiedTimelineModel } from '../../abilities/simplifiedAbilityTimeline';
import { SimplifiedAbilityTimeline } from './SimplifiedAbilityTimeline';

/** Unified render shape (legacy parse + TooltipSegment). */
type RenderSegment = { text: string; dynamic: boolean; color?: string };

/**
 * Splits a line into static and dynamic segments. Dynamic parts are inside {}.
 * Supports optional colour override: {text:#RRGGBB} renders that segment in the given hex colour
 * instead of the default amber. Any content with a colon where the part after is a hex colour
 * (#RRGGBB or #RGB) is treated as a coloured segment.
 */
function parseTooltipLine(line: string): RenderSegment[] {
    const segments: RenderSegment[] = [];
    const re = /\{([^}]*)\}/g;
    let lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line)) !== null) {
        if (m.index > lastIndex) {
            segments.push({ text: line.slice(lastIndex, m.index), dynamic: false });
        }
        const content = m[1];
        const colonIdx = content.indexOf(':');
        if (colonIdx !== -1 && content[colonIdx + 1] === '#') {
            segments.push({
                text: content.slice(0, colonIdx),
                dynamic: true,
                color: content.slice(colonIdx + 1),
            });
        } else {
            segments.push({ text: content, dynamic: true });
        }
        lastIndex = m.index + m[0].length;
    }
    if (lastIndex < line.length) {
        segments.push({ text: line.slice(lastIndex), dynamic: false });
    }
    return segments;
}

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
}

const TOOLTIP_WIDTH = 180;
const TOOLTIP_HEIGHT = 200;
const KEYWORD_CARD_WIDTH = 150;
const LINE_HEIGHT = 1.35;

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
}: AbilityTooltipProps) {
    const reasonDisplay = disabledReason ? getDisabledReasonDisplay(disabledReason) : null;
    const renderedLines = resolveLinesForRender(lines, segmentLines);
    // Reminder cards for described keywords used above (e.g. Rend), shown beside the tooltip.
    const keywordEntries = [
        ...keywordGlossaryEntries(
            renderedLines.flatMap((segs) => segs.filter((seg) => seg.dynamic).map((seg) => seg.text)),
        ),
        ...extraKeywordEntries,
    ];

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
                <div className="text-gray-200 text-xs leading-relaxed space-y-1">
                    {renderedLines.map((segs, i) => (
                        <div key={i} style={{ lineHeight: LINE_HEIGHT }}>
                            {renderSegmentSpans(segs, 'text-muted')}
                        </div>
                    ))}
                </div>
                {flavorText && <p className="mt-2 text-xs italic text-muted">{flavorText}</p>}
                {timeline && <SimplifiedAbilityTimeline timeline={timeline} className="mt-3" />}
                {keywordEntries.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                        {keywordEntries.map((entry) => (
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

    const body = (
        <>
            <h3 className="text-white font-bold text-xs mb-4 text-center">{title}</h3>
            <div className="text-xs space-y-1" style={{ lineHeight: LINE_HEIGHT }}>
                {renderedLines.map((segs, i) => (
                    <div key={i}>
                        {renderSegmentSpans(segs, 'text-gray-200')}
                    </div>
                ))}
            </div>
            {flavorText && <p className="mt-3 text-xs italic text-muted">{flavorText}</p>}
            {timeline && <SimplifiedAbilityTimeline timeline={timeline} className="mt-auto pt-3" />}
        </>
    );

    const desktopClassName =
        'flex flex-col rounded-lg border border-white bg-black p-3 shadow-lg';

    if (!anchorRef) {
        return null;
    }

    const mainCard = (
        <div className={desktopClassName} style={{ width: TOOLTIP_WIDTH, minHeight: TOOLTIP_HEIGHT }}>
            {body}
        </div>
    );

    return (
        <AnchoredPortalTooltip
            anchorRef={anchorRef}
            open={open}
            placement="top"
            autoFlip
            bare
            className="flex items-start gap-2"
        >
            {reasonDisplay && (
                // Why the ability can't be used, on the left; reminder cards sit on the right.
                <div className="rounded-lg border border-rose-400 bg-black p-2 shadow-lg" style={{ width: KEYWORD_CARD_WIDTH }}>
                    <h4 className="text-rose-300 font-bold text-xs mb-1">{reasonDisplay.title}</h4>
                    <p className="text-rose-200 text-xs" style={{ lineHeight: LINE_HEIGHT }}>
                        {reasonDisplay.description}
                    </p>
                </div>
            )}
            {mainCard}
            {keywordEntries.length > 0 && (
                <div className="flex flex-col gap-2" style={{ width: KEYWORD_CARD_WIDTH }}>
                    {keywordEntries.map((entry) => (
                        <KeywordCard key={entry.title} entry={entry} />
                    ))}
                </div>
            )}
        </AnchoredPortalTooltip>
    );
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
