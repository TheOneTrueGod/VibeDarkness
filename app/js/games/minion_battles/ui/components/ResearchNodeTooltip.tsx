/**
 * A research node's tooltip (flavour, selection reason, before/after preview, and reminder cards for the
 * stats and keywords in its description), shared by {@link ResearchNodeCard} and anything else that
 * stands for a research node, such as a story choice button that grants one.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ResearchNodeDef, ResearchNodeLevels, ResearchTreeDef } from '../../../../researchTrees/types';
import { getResearchTreeContainingNode } from '../../../../researchTrees/list';
import { RESOURCE_PILL_SIZE_SMALL } from '../../../../components/ResourcePill';
import StatPill from '../../../../components/StatPill';
import { formatStatPillText, parseStatPillToken, statRemindersInText, type CharacterStatKey } from '../../../../characterStats';
import ResearchAbilityPreview from './ResearchAbilityPreview';
import { KeywordCard } from './AbilityTooltip';
import { splitTooltipColor } from '../../abilities/tooltipLineSegments';
import { keywordGlossaryEntries } from '../../abilities/keywords/keywordRegistry';
import { buildResearchNodePreview, researchPreviewIsEmpty } from '../../research/researchNodePreview';
import { AnchoredPortalTooltip, PORTAL_TOOLTIP_SURFACE_CLASS } from './AnchoredPortalTooltip';

/** How long the node tooltip stays up while the pointer crosses onto it. */
const RESEARCH_NODE_TOOLTIP_HANDOFF_MS = 120;

/** Width of a stat reminder card, matching the keyword cards beside ability tooltips. */
const STAT_REMINDER_CARD_WIDTH = 150;

/** Layout of the open tooltip: the main box with its reminder cards to the right. */
export const RESEARCH_NODE_TOOLTIP_CLASS = 'flex max-w-[min(92vw,780px)] items-start gap-2';

interface DescriptionSegment {
    /** Plain text of the segment (a stat pill's is e.g. "+20 Max Health"). */
    text: string;
    highlighted: boolean;
    /** Overrides the highlight's amber (`{24:#fca5a5}`). */
    color?: string;
    /** Set for `{stat:<key>:<amount>}` tokens, drawn as a `StatPill`. */
    statPill?: { key: CharacterStatKey; amount: string };
}

/** Splits a research description into plain text, `{highlights}` and `{stat:...}` pills. */
export function parseResearchDescriptionSegments(text: string): DescriptionSegment[] {
    const segments: DescriptionSegment[] = [];
    const re = /\{([^}]*)\}/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = re.exec(text)) !== null) {
        if (match.index > lastIndex) {
            segments.push({ text: text.slice(lastIndex, match.index), highlighted: false });
        }
        const statPill = parseStatPillToken(match[1]);
        segments.push(statPill
            ? { text: formatStatPillText(statPill.key, statPill.amount), highlighted: false, statPill }
            : { ...splitTooltipColor(match[1]), highlighted: true });
        lastIndex = match.index + match[0].length;
    }
    if (lastIndex < text.length) {
        segments.push({ text: text.slice(lastIndex), highlighted: false });
    }
    return segments;
}

/** A research description as plain text (highlights unwrapped, stat pills as words), e.g. for `title`. */
export function researchDescriptionPlainText(text: string): string {
    return parseResearchDescriptionSegments(text).map((segment) => segment.text).join('');
}

/** Description text with `{highlights}` in amber (or their own `{text:#hex}` colour) and `{stat:...}` tokens as stat pills. */
export function ResearchDescriptionText({ text, keyPrefix, textClass }: { text: string; keyPrefix: string; textClass: string }) {
    return (
        <>
            {parseResearchDescriptionSegments(text).map((segment, idx) => segment.statPill ? (
                <StatPill
                    key={`${keyPrefix}-${idx}`}
                    stat={segment.statPill.key}
                    amount={segment.statPill.amount}
                    size={RESOURCE_PILL_SIZE_SMALL}
                />
            ) : (
                <span
                    key={`${keyPrefix}-${idx}`}
                    className={segment.highlighted ? 'text-amber-300' : textClass}
                    style={segment.color ? { color: segment.color } : undefined}
                >
                    {segment.text}
                </span>
            ))}
        </>
    );
}

export interface ResearchNodeTooltipOptions {
    node: ResearchNodeDef;
    /** Owning tree; when omitted, looked up from the node id. */
    tree?: ResearchTreeDef;
    /** Shown under the flavour (e.g. why a node is blocked). */
    selectionReason?: string | null;
    /** Character research the before/after preview diffs against. Omit for a blank character. */
    researchTrees?: Record<string, string[]>;
    researchNodeLevels?: ResearchNodeLevels;
    /** Current purchased level (for multi-level passives). */
    currentLevel?: number;
    /** Equipped items, so tag-targeted upgrades resolve onto this character's abilities. */
    equipment?: readonly string[];
}

/** The tooltip's content for a node, and whether it has any (a node with none shows no tooltip). */
export function useResearchNodeTooltipContent({
    node,
    tree,
    selectionReason = null,
    researchTrees,
    researchNodeLevels,
    currentLevel = 0,
    equipment,
}: ResearchNodeTooltipOptions): { hasContent: boolean; content: React.ReactNode } {
    const owningTree = tree ?? getResearchTreeContainingNode(node.id);
    const hoverPreview = useMemo(
        () => (owningTree
            ? buildResearchNodePreview({
                treeId: owningTree.id,
                node,
                researchTrees,
                researchNodeLevels,
                currentLevel,
                equipment,
            })
            : null),
        [owningTree, node, researchTrees, researchNodeLevels, currentLevel, equipment],
    );
    const hasHoverPreview = hoverPreview != null && !researchPreviewIsEmpty(hoverPreview);
    // What each stat in the description means (e.g. Attack), shown beside the tooltip like ability keyword cards.
    const statReminders = useMemo(() => statRemindersInText(node.description), [node.description]);
    // Keywords and glossary terms highlighted in the description (e.g. {Lanternite Affinity}) get their reminder cards too.
    const keywordReminders = useMemo(
        () => keywordGlossaryEntries(
            parseResearchDescriptionSegments(node.description).filter((s) => s.highlighted).map((s) => s.text),
        ),
        [node.description],
    );
    const hasMainContent = Boolean(node.flavorText || selectionReason || hasHoverPreview);
    const hasContent = hasMainContent || statReminders.length > 0 || keywordReminders.length > 0;

    const content = (
        <>
            {hasMainContent && (
                <div className={`${PORTAL_TOOLTIP_SURFACE_CLASS} w-max min-w-0 px-3 py-2 text-xs text-gray-200`}>
                    {node.flavorText && <p className="mt-0.5 italic text-gray-200">{node.flavorText}</p>}
                    {selectionReason && (
                        <p className={`${node.flavorText ? 'mt-2' : 'mt-0.5'} text-rose-200`}>{selectionReason}</p>
                    )}
                    {owningTree && hasHoverPreview && (
                        <ResearchAbilityPreview
                            treeId={owningTree.id}
                            node={node}
                            researchTrees={researchTrees}
                            researchNodeLevels={researchNodeLevels}
                            currentLevel={currentLevel}
                            equipment={equipment}
                            divided={Boolean(node.flavorText || selectionReason)}
                        />
                    )}
                </div>
            )}
            {(statReminders.length > 0 || keywordReminders.length > 0) && (
                // Reminder cards for the stats and keywords in the description, like keyword cards beside ability tooltips.
                <div className="flex shrink-0 flex-col gap-2" style={{ width: STAT_REMINDER_CARD_WIDTH }}>
                    {statReminders.map((entry) => (
                        <div
                            key={entry.key}
                            data-testid={`research-stat-reminder-${entry.key}`}
                            className="rounded-lg border border-white bg-black p-2 text-xs shadow-lg"
                        >
                            <h4 className="mb-1 font-bold text-amber-300">{entry.title}</h4>
                            <div className="leading-snug">
                                <ResearchDescriptionText text={entry.reminder} keyPrefix={`${node.id}-${entry.key}-reminder`} textClass="text-gray-200" />
                            </div>
                        </div>
                    ))}
                    {keywordReminders.map((entry) => (
                        <KeywordCard key={`keyword:${entry.title}`} entry={entry} />
                    ))}
                </div>
            )}
        </>
    );

    return { hasContent, content };
}

/**
 * Hover state for an anchor and the interactive tooltip it opens: the tooltip stays open while the
 * pointer crosses from one to the other. `enabled: false` never opens it.
 */
export function useResearchNodeTooltipHover(enabled: boolean) {
    const [anchorHover, setAnchorHover] = useState(false);
    const [portalHover, setPortalHover] = useState(false);
    const anchorHoverRef = useRef(false);
    const portalHoverRef = useRef(false);
    const closeTimerRef = useRef<number | null>(null);

    const cancelClose = useCallback(() => {
        if (closeTimerRef.current != null) {
            window.clearTimeout(closeTimerRef.current);
            closeTimerRef.current = null;
        }
    }, []);

    const scheduleClose = useCallback(() => {
        cancelClose();
        closeTimerRef.current = window.setTimeout(() => {
            closeTimerRef.current = null;
            if (anchorHoverRef.current || portalHoverRef.current) return;
            setAnchorHover(false);
            setPortalHover(false);
        }, RESEARCH_NODE_TOOLTIP_HANDOFF_MS);
    }, [cancelClose]);

    useEffect(() => cancelClose, [cancelClose]);

    const onAnchorEnter = useCallback(() => {
        if (!enabled) return;
        anchorHoverRef.current = true;
        setAnchorHover(true);
        cancelClose();
    }, [enabled, cancelClose]);

    const onAnchorLeave = useCallback(() => {
        anchorHoverRef.current = false;
        scheduleClose();
    }, [scheduleClose]);

    const onPortalEnter = useCallback(() => {
        portalHoverRef.current = true;
        setPortalHover(true);
        cancelClose();
    }, [cancelClose]);

    const onPortalLeave = useCallback(() => {
        portalHoverRef.current = false;
        scheduleClose();
    }, [scheduleClose]);

    return {
        open: enabled && (anchorHover || portalHover),
        onAnchorEnter,
        onAnchorLeave,
        onPortalEnter,
        onPortalLeave,
    };
}

/** Fills its parent and opens the node's research tooltip (the same one as its research card) on hover. */
export default function ResearchNodeTooltipAnchor({
    children,
    ...options
}: ResearchNodeTooltipOptions & { children: React.ReactNode }) {
    const anchorRef = useRef<HTMLDivElement>(null);
    const { hasContent, content } = useResearchNodeTooltipContent(options);
    const hover = useResearchNodeTooltipHover(hasContent);

    return (
        <div
            data-classname="ResearchNodeTooltipAnchor"
            ref={anchorRef}
            className="flex h-full min-h-0 w-full min-w-0"
            onMouseEnter={hover.onAnchorEnter}
            onMouseLeave={hover.onAnchorLeave}
        >
            {children}
            <AnchoredPortalTooltip
                anchorRef={anchorRef}
                open={hover.open}
                placement="top"
                interactive
                bare
                onPointerEnter={hover.onPortalEnter}
                onPointerLeave={hover.onPortalLeave}
                className={RESEARCH_NODE_TOOLTIP_CLASS}
            >
                {content}
            </AnchoredPortalTooltip>
        </div>
    );
}

/**
 * A node's research tooltip held open top-centre in a stage element (e.g. the story scene above a
 * choice grid) rather than beside an anchor. The caller decides when it shows; since it is not tied to
 * pointer hover, the pointer can move onto it to reach its nested keyword tooltips.
 */
export function ResearchNodeStageTooltip({
    stageRef,
    ...options
}: ResearchNodeTooltipOptions & { stageRef: React.RefObject<HTMLElement | null> }) {
    const { hasContent, content } = useResearchNodeTooltipContent(options);
    return (
        <AnchoredPortalTooltip
            anchorRef={stageRef}
            centerInRef={stageRef}
            open={hasContent}
            interactive
            bare
            className={RESEARCH_NODE_TOOLTIP_CLASS}
        >
            {content}
        </AnchoredPortalTooltip>
    );
}
