import React, { useCallback, useMemo, useRef, useState } from 'react';
import { isDisabledResearchNode, type ResearchNodeDef, type ResearchNodeLevels, type ResearchTreeDef } from '../../../../researchTrees/types';
import { getResearchNodePurchaseCost } from '../../../../researchTrees/evaluator';
import { getNodeMaxLevels } from '../../../../researchTrees/passiveBonuses';
import { resolveResearchNodeDescription } from '../../../../researchTrees/researchNodeDescription';
import { getResearchNodeChromeTree, getResearchTreeContainingNode } from '../../../../researchTrees/list';
import { researchChromeSurfaceStyle, resolveResearchTreeChrome } from '../../../../researchTrees/researchTreeChrome';
import ResourcePill, {
    campaignResourceGains,
    RESOURCE_PILL_SIZE_MEDIUM,
    RESOURCE_PILL_SIZE_SMALL,
} from '../../../../components/ResourcePill';
import ResearchTreeIcon from '../../../../components/ResearchTreeIcon';
import { TestIds } from '../../../../testing/testIds';
import { AnchoredPortalTooltip } from './AnchoredPortalTooltip';
import {
    RESEARCH_NODE_TOOLTIP_CLASS,
    ResearchDescriptionText,
    researchDescriptionPlainText,
    useResearchNodeTooltipContent,
    useResearchNodeTooltipHover,
} from './ResearchNodeTooltip';
import { useCurrentUser } from '../../../../user/useCurrentUser';
import {
    formatMissingRequirementsLine,
    formatRequirementClauseLabel,
    RESEARCH_REQUIREMENTS_NONE,
    formatResearchLevelPill,
    hasUnmetResearchRequirements,
    type ResearchRequirementEntry,
} from './researchNodeGrid';
import {
    RESEARCH_NODE_ADMIN_FOOTER_HEIGHT_CLASS,
    RESEARCH_NODE_COMFORTABLE_DESC_HEIGHT_EM,
    RESEARCH_NODE_COMFORTABLE_DESC_LINES,
    RESEARCH_NODE_COMFORTABLE_WIDTH_CLASS,
    RESEARCH_NODE_COMPACT_HEIGHT_CLASS,
    RESEARCH_NODE_COMPACT_WIDTH_CLASS,
    RESEARCH_NODE_COST_ROW_MIN_HEIGHT_CLASS,
    RESEARCH_NODE_LEADING_TIGHT,
    RESEARCH_NODE_REQUIREMENTS_LINES,
    RESEARCH_NODE_REQUIREMENTS_SLOT_HEIGHT_PX,
} from './researchNodeCardLayout';

export interface ResearchRequirementBadge {
    id: string;
    label: string;
    type: 'knowledge' | 'item' | 'missionReward';
    satisfied: boolean;
    title?: string;
}

export interface ResearchNodeCardProps {
    node: ResearchNodeDef;
    /** Owning tree; when omitted, looked up from the node id. */
    tree?: ResearchTreeDef;
    /** `display` renders a non-interactive card (no button). Overrides legacy `interactive` when set. */
    variant?: 'interactive' | 'display';
    /** Prefer `variant="display"`. When omitted, treated as interactive unless explicitly `false`. */
    interactive?: boolean;
    state?: 'researched' | 'enabled' | 'blocked' | 'default';
    /**
     * Keep the button enabled when blocked so an admin Shift+click can still grant.
     * Pointer cursor stays on `enabled` only.
     */
    allowAdminShiftGrant?: boolean;
    /** Current purchased level (for multi-level passives). */
    currentLevel?: number;
    /** Max purchasable levels; when omitted, taken from the node def. Shown as (current/max) when &gt; 1. */
    maxLevels?: number;
    /** Muted zinc styling (e.g. post-mission / reward reveal). Default keeps existing greens/surface. */
    tone?: 'default' | 'muted';
    /** Compact = tight grid card; comfortable = wider card with more description lines. */
    layout?: 'compact' | 'comfortable';
    showCost?: boolean;
    showRequirements?: boolean;
    /**
     * In-card dark strip listing missing research prereqs (comfortable Upgrades grid).
     * Description always reserves 3 lines. Possessed/unowned keep the strip slot reserved
     * when prereqs are met; Eligible cards omit the slot.
     */
    showPrereqRow?: boolean;
    researchRequirementEntries?: ResearchRequirementEntry[];
    /** Show the node's tier in the bottom-right corner (intended for the research tree graph view only). */
    showTier?: boolean;
    onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
    selectionReason?: string | null;
    requirementBadges?: ResearchRequirementBadge[];
    /** Distinct owned sources for the admin footer (id · source · tier). Empty when unowned. */
    researchSourceLabel?: string;
    /**
     * Character research the hover preview diffs against. Omit for a blank character:
     * the preview still shows this node's own delta.
     */
    researchTrees?: Record<string, string[]>;
    researchNodeLevels?: ResearchNodeLevels;
    /** Equipped items, so tag-targeted upgrades resolve onto this character's abilities. */
    equipment?: readonly string[];
    /**
     * Admin-only: when set (and the viewer is an admin), a small Remove button un-researches this node.
     * Pass it only for nodes the character owns.
     */
    onAdminRemove?: () => void;
    className?: string;
    /**
     * `hover` (default): the tooltip (flavour, before/after preview, stat reminder cards) opens on hover.
     * `pinned`: it is drawn open beside the card, not in a portal (Storybook: see every tooltip at once).
     */
    tooltipMode?: 'hover' | 'pinned';
}

function resolveVariant(
    variant: ResearchNodeCardProps['variant'],
    interactive: boolean | undefined,
): 'interactive' | 'display' {
    if (variant != null) return variant;
    if (interactive === false) return 'display';
    return 'interactive';
}

function ResearchRequirementsRow({
    entries,
    onHoverChange,
}: {
    entries: ResearchRequirementEntry[];
    onHoverChange: (hovered: boolean) => void;
}) {
    const reqAnchorRef = useRef<HTMLDivElement>(null);
    const [open, setOpen] = useState(false);
    const line = formatMissingRequirementsLine(entries);

    return (
        <>
            <div
                ref={reqAnchorRef}
                data-testid={TestIds.researchNodeRequirements}
                className="box-border flex h-full w-full items-start overflow-hidden rounded bg-black px-1.5 py-1 text-[10px] leading-tight text-gray-300"
                onMouseEnter={() => {
                    setOpen(true);
                    onHoverChange(true);
                }}
                onMouseLeave={() => {
                    setOpen(false);
                    onHoverChange(false);
                }}
            >
                <span
                    className="w-full"
                    style={{
                        display: '-webkit-box',
                        WebkitLineClamp: RESEARCH_NODE_REQUIREMENTS_LINES,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                        minHeight: `${RESEARCH_NODE_REQUIREMENTS_LINES * RESEARCH_NODE_LEADING_TIGHT}em`,
                    }}
                >
                    {line}
                </span>
            </div>
            <AnchoredPortalTooltip
                anchorRef={reqAnchorRef}
                open={open}
                placement="top"
                className="max-w-[260px] px-2.5 py-2 text-[11px] leading-snug"
            >
                {entries.length === 0 ? (
                    <span className="text-gray-300">{RESEARCH_REQUIREMENTS_NONE}</span>
                ) : (
                    entries.map((entry, index) => (
                        <span key={entry.options.map((option) => `${option.treeId}:${option.nodeId}`).join('|')}>
                            {index > 0 && <span className="text-gray-100">, </span>}
                            <span className={entry.satisfied ? 'text-green-400' : 'text-red-400'}>
                                {formatRequirementClauseLabel(entry)}
                            </span>
                        </span>
                    ))
                )}
            </AnchoredPortalTooltip>
        </>
    );
}

export default function ResearchNodeCard({
    node,
    tree: treeProp,
    state = 'default',
    allowAdminShiftGrant = false,
    variant,
    interactive,
    currentLevel = 0,
    maxLevels: maxLevelsProp,
    tone = 'default',
    layout = 'compact',
    showCost = true,
    showRequirements = true,
    showPrereqRow = false,
    researchRequirementEntries = [],
    showTier = false,
    onClick,
    selectionReason = null,
    requirementBadges = [],
    researchSourceLabel = '',
    researchTrees,
    researchNodeLevels,
    equipment,
    onAdminRemove,
    className = '',
    tooltipMode = 'hover',
}: ResearchNodeCardProps) {
    const { isAdmin } = useCurrentUser();

    const mode = resolveVariant(variant, interactive);
    const isInteractive = mode === 'interactive';
    const maxLevels = maxLevelsProp ?? getNodeMaxLevels(node);
    const showLevelPill = maxLevels > 1;
    const costGains = campaignResourceGains(getResearchNodePurchaseCost(node, currentLevel));
    const hasReqBadges = showRequirements && requirementBadges.length > 0;
    const showRequirementsStrip = showPrereqRow && hasUnmetResearchRequirements(researchRequirementEntries);
    const [reqHover, setReqHover] = useState(false);
    const owningTree = treeProp ?? getResearchTreeContainingNode(node.id);
    // Stat pills read as worth to this character (Light Core's +40% Max Health shows Healthy as +28).
    const description = useMemo(
        () => resolveResearchNodeDescription(node, researchTrees, researchNodeLevels),
        [node, researchTrees, researchNodeLevels],
    );
    const { hasContent: hasTooltipContent, content: tooltipGroup } = useResearchNodeTooltipContent({
        node,
        tree: owningTree,
        selectionReason,
        researchTrees,
        researchNodeLevels,
        currentLevel,
        equipment,
    });

    const anchorRef = useRef<HTMLDivElement>(null);
    const tooltipHover = useResearchNodeTooltipHover(hasTooltipContent);
    const { onAnchorLeave } = tooltipHover;
    const handleCardLeave = useCallback(() => {
        setReqHover(false);
        onAnchorLeave();
    }, [onAnchorLeave]);

    const chromeTree = getResearchNodeChromeTree(node, owningTree);
    const treeChrome = resolveResearchTreeChrome(chromeTree);
    const usesThemeFill = Boolean(treeChrome.secondaryColour);
    const usesThemeText = Boolean(treeChrome.fontColour || treeChrome.secondaryColour);
    // Light fills (e.g. Armory's stone) put the description on a black backdrop, like the requirements strip.
    const descOnBackdrop = Boolean(treeChrome.lightSurface);
    const bodyTextClass = usesThemeText && !descOnBackdrop ? '' : 'text-gray-300';

    const stateClasses =
        tone === 'muted'
            ? state === 'researched'
                ? 'bg-zinc-700 text-zinc-50'
                : state === 'enabled'
                  ? 'bg-zinc-800 text-zinc-50 hover:bg-zinc-700'
                  : state === 'blocked'
                    ? 'bg-zinc-900 text-zinc-300'
                    : 'bg-zinc-800/90 text-zinc-300'
            : state === 'researched'
              ? 'bg-green-900 text-white'
              : state === 'enabled'
                ? 'bg-surface-light text-white hover:bg-surface'
                : state === 'blocked'
                  ? 'bg-zinc-800 text-zinc-100'
                  : 'bg-surface-light text-muted';

    /** Fixed footprint so cards never grow with longer titles/descriptions (content clamps inside). */
    const layoutClasses =
        layout === 'comfortable'
            ? `${RESEARCH_NODE_COMFORTABLE_WIDTH_CLASS} shrink-0 px-3 py-2 gap-1 overflow-hidden`
            : `${RESEARCH_NODE_COMPACT_WIDTH_CLASS} ${RESEARCH_NODE_COMPACT_HEIGHT_CLASS} shrink-0 px-3 py-2 gap-1 overflow-hidden`;

    const isPointerClickable = isInteractive && state === 'enabled';
    const acceptsClick = isPointerClickable || (isInteractive && allowAdminShiftGrant && Boolean(onClick));
    const cardClasses = `relative rounded-lg border-2 text-left flex flex-col min-h-0 ${layoutClasses} ${stateClasses} ${usesThemeFill ? 'hover:brightness-95' : ''} ${isPointerClickable ? 'cursor-pointer' : 'cursor-default'} ${className}`;

    const titleClass =
        layout === 'comfortable'
            ? 'text-base font-semibold leading-snug text-left'
            : 'text-sm font-semibold';

    const descSizeClass = layout === 'comfortable' ? 'text-xs leading-snug' : 'text-[11px] leading-tight';

    const descClampLines = layout === 'comfortable' ? RESEARCH_NODE_COMFORTABLE_DESC_LINES : 3;

    // Footer text (tier, id, source) inherits the card's primary text colour so it reads on every tree fill.
    const adminFooterBadgeClass =
        'absolute bottom-1.5 text-[9px] font-mono leading-none pointer-events-none';

    const tierBadge = !isAdmin && showTier && node.tier != null && (
        <span className="absolute bottom-1.5 right-2 text-[10px] font-semibold leading-none pointer-events-none">
            Tier {node.tier}
        </span>
    );

    const adminIdBadge = isAdmin && layout !== 'comfortable' && (
        <span className={`${adminFooterBadgeClass} left-2 select-all`}>
            {node.id}
        </span>
    );

    // The admin Remove button sits at the right end of the admin details row; the tier shifts left of it.
    const showAdminRemove = isAdmin && onAdminRemove != null;

    const adminTierBadge = isAdmin && layout !== 'comfortable' && node.tier != null && (
        <span className={`${adminFooterBadgeClass} ${showAdminRemove ? 'right-14' : 'right-2'}`}>
            Tier {node.tier}
        </span>
    );

    const adminSourceBadge = isAdmin && layout !== 'comfortable' && researchSourceLabel !== '' && (
        <span
            data-testid={TestIds.researchNodeSource}
            className={`${adminFooterBadgeClass} left-1/2 max-w-[40%] -translate-x-1/2 truncate text-center`}
        >
            {researchSourceLabel}
        </span>
    );

    const levelPill = showLevelPill && (
        <span className="ml-auto shrink-0 rounded bg-zinc-600 px-2 py-1 text-xs font-semibold tabular-nums leading-none text-zinc-100">
            {formatResearchLevelPill(currentLevel, maxLevels)}
        </span>
    );

    const content = (
        <div className="flex h-full min-h-0 w-full flex-col gap-1 overflow-hidden">
            <div className="flex min-w-0 shrink-0 items-center gap-1.5">
                <ResearchTreeIcon
                    source={treeChrome}
                    data-testid={TestIds.researchNodeTreeIcon}
                    title={chromeTree?.title}
                    className={layout === 'comfortable' ? 'h-4 w-4' : 'h-3.5 w-3.5'}
                />
                <span className={`${titleClass} min-w-0 truncate`}>{node.title}</span>
                {levelPill}
                {isDisabledResearchNode(node) && (
                    <span className="ml-auto shrink-0 rounded border border-zinc-500/60 px-1 text-[9px] font-semibold uppercase tracking-wide text-zinc-400">
                        disabled
                    </span>
                )}
            </div>
            <div
                data-testid={TestIds.researchNodeDescription}
                className={descOnBackdrop ? 'min-w-0 shrink-0 rounded bg-black px-2 py-1.5' : 'contents'}
            >
            <div
                className={`${descSizeClass} shrink-0 ${bodyTextClass} line-clamp-3`}
                // Full text on hover when the clamp cuts the description short.
                title={researchDescriptionPlainText(description)}
                style={{
                    display: '-webkit-box',
                    WebkitLineClamp: descClampLines,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                    ...(layout === 'comfortable'
                        ? {
                            height: `${RESEARCH_NODE_COMFORTABLE_DESC_HEIGHT_EM}em`,
                            minHeight: `${RESEARCH_NODE_COMFORTABLE_DESC_HEIGHT_EM}em`,
                        }
                        : { minHeight: 0 }),
                }}
            >
                <ResearchDescriptionText text={description} keyPrefix={`${node.id}-desc`} textClass={bodyTextClass} />
            </div>
            </div>
            {showCost && (
                <div className={`${RESEARCH_NODE_COST_ROW_MIN_HEIGHT_CLASS} shrink-0 text-[10px] text-muted flex flex-wrap items-center gap-1`}>
                    {costGains.length > 0 ? (
                        costGains.map(({ resource, count }) => (
                            <ResourcePill
                                key={`${node.id}-${resource}`}
                                resource={resource}
                                count={count}
                                size={layout === 'comfortable' ? RESOURCE_PILL_SIZE_MEDIUM : RESOURCE_PILL_SIZE_SMALL}
                            />
                        ))
                    ) : (
                        <span>Free</span>
                    )}
                </div>
            )}
            {showPrereqRow && (
                <div
                    className="box-border w-full shrink-0"
                    style={{ height: RESEARCH_NODE_REQUIREMENTS_SLOT_HEIGHT_PX }}
                >
                    {showRequirementsStrip && (
                        <ResearchRequirementsRow
                            entries={researchRequirementEntries}
                            onHoverChange={setReqHover}
                        />
                    )}
                </div>
            )}
            {isAdmin && layout === 'comfortable' && (
                <div
                    className={`grid ${RESEARCH_NODE_ADMIN_FOOTER_HEIGHT_CLASS} shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1 text-[9px] font-mono leading-none ${showAdminRemove ? 'pr-14' : ''}`}
                >
                    <span className="min-w-0 truncate text-left select-all">{node.id}</span>
                    <span
                        data-testid={TestIds.researchNodeSource}
                        className="max-w-[7rem] truncate px-1 text-center"
                    >
                        {researchSourceLabel}
                    </span>
                    <span className="min-w-0 truncate text-right">
                        {node.tier != null ? `Tier ${node.tier}` : ''}
                    </span>
                </div>
            )}
        </div>
    );

    const pinned = tooltipMode === 'pinned';
    const flavorPortal = pinned ? null : (
        <AnchoredPortalTooltip
            anchorRef={anchorRef}
            open={tooltipHover.open && !reqHover}
            placement="top"
            interactive
            bare
            onPointerEnter={tooltipHover.onPortalEnter}
            onPointerLeave={tooltipHover.onPortalLeave}
            className={RESEARCH_NODE_TOOLTIP_CLASS}
        >
            {tooltipGroup}
        </AnchoredPortalTooltip>
    );

    const cardElement = (
        <div
            data-classname="ResearchNodeCard"
            ref={anchorRef}
            className="relative"
            onMouseEnter={tooltipHover.onAnchorEnter}
            onMouseLeave={handleCardLeave}
        >
            {hasReqBadges && (
                <div className="absolute right-full top-0 z-10 flex max-w-[150px] flex-col gap-1 items-end pr-2">
                    {requirementBadges.map((badge) => (
                        <span
                            key={badge.id}
                            className={
                                badge.type === 'knowledge'
                                    ? `rounded border border-amber-500/35 bg-amber-950/50 px-1.5 py-px text-[10px] font-medium text-amber-100/95 leading-tight shadow-sm whitespace-nowrap ${badge.satisfied ? 'opacity-45' : 'opacity-100'}`
                                    : `max-w-[150px] truncate rounded border border-zinc-500/45 bg-zinc-800/65 px-1.5 py-px text-right text-[10px] font-medium text-zinc-200/95 leading-tight shadow-sm ${badge.satisfied ? 'opacity-45' : 'opacity-100'}`
                            }
                            title={badge.title}
                        >
                            {badge.label}
                        </span>
                    ))}
                </div>
            )}
            {isInteractive ? (
                <button
                    type="button"
                    data-testid={`${TestIds.researchNodeCardPrefix}${node.id}`}
                    onClick={acceptsClick ? onClick : undefined}
                    className={cardClasses}
                    style={researchChromeSurfaceStyle(treeChrome)}
                    disabled={!acceptsClick}
                    aria-label={node.title}
                >
                    {content}
                    {tierBadge}
                    {adminIdBadge}
                    {adminSourceBadge}
                    {adminTierBadge}
                </button>
            ) : (
                <div className={cardClasses} style={researchChromeSurfaceStyle(treeChrome)} aria-label={node.title}>
                    {content}
                    {tierBadge}
                    {adminIdBadge}
                    {adminSourceBadge}
                    {adminTierBadge}
                </div>
            )}
            {showAdminRemove && (
                <button
                    type="button"
                    data-testid={`${TestIds.researchNodeRemovePrefix}${node.id}`}
                    onClick={(event) => {
                        event.stopPropagation();
                        onAdminRemove?.();
                    }}
                    title={`Admin: un-research “${node.title}”`}
                    // Same row as the admin details: the comfortable footer is h-3 at the card's py-2 inset.
                    className={`absolute z-10 flex h-3 items-center rounded-sm border border-red-400/70 bg-red-950/80 px-1 text-[9px] font-semibold leading-none text-red-100 hover:bg-red-800 ${layout === 'comfortable' ? 'bottom-2 right-3' : 'bottom-1 right-2'}`}
                >
                    Remove
                </button>
            )}
            {flavorPortal}
        </div>
    );

    if (!pinned || !hasTooltipContent) return cardElement;
    return (
        <div className="flex items-center gap-2" data-testid={`research-node-pinned-${node.id}`}>
            {cardElement}
            {tooltipGroup}
        </div>
    );
}
