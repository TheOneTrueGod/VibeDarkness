/**
 * Renders tooltip content in a document portal, positioned relative to an anchor element.
 * Escapes overflow-hidden ancestors and auto-flips / clamps so the tip stays in the viewport.
 *
 * Always applies {@link PORTAL_TOOLTIP_SURFACE_CLASS} so tooltips keep a readable background
 * even when callers forget to pass one in `className`.
 */

import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
    computeStageTooltipPosition,
    computeTooltipPosition,
    type PortalTooltipPlacement,
    type TooltipPosition,
} from './portalTooltipPlacement';

/** Default gap between anchor and tooltip. */
export const PORTAL_TOOLTIP_GAP_PX = 8;

/** Inset from viewport edges when flipping / clamping. */
export const PORTAL_TOOLTIP_VIEWPORT_PADDING_PX = 8;

export const PORTAL_TOOLTIP_Z_INDEX = 200;

/**
 * Guaranteed tooltip chrome: opaque background + border + light text.
 * Use for inline (non-portal) tooltips too — do not invent `bg-*` classes ad hoc.
 */
export const PORTAL_TOOLTIP_SURFACE_CLASS =
    'rounded border border-border-custom bg-black text-gray-100 shadow-lg';

export type { PortalTooltipPlacement };

export interface AnchoredPortalTooltipProps {
    anchorRef: React.RefObject<HTMLElement | null>;
    open: boolean;
    children: React.ReactNode;
    className?: string;
    style?: React.CSSProperties;
    gapPx?: number;
    /**
     * Preferred side of the anchor. When {@link autoFlip} is true (default), the tip may
     * move to another side if the preferred one would leave the viewport.
     */
    placement?: PortalTooltipPlacement;
    /** When true (default), try alternate sides so the tooltip stays visible. */
    autoFlip?: boolean;
    viewportPaddingPx?: number;
    /**
     * When true, the tip receives pointer events so the pointer can move onto it
     * (research hover cards). Default tips stay click-through.
     */
    interactive?: boolean;
    onPointerEnter?: () => void;
    onPointerLeave?: () => void;
    /**
     * When true, the portal only positions its children and draws no surface of its own. Use for
     * a group of separate tooltip boxes (each child applies {@link PORTAL_TOOLTIP_SURFACE_CLASS} or
     * equivalent chrome itself), e.g. an ability tooltip with keyword cards beside it.
     */
    bare?: boolean;
    /**
     * When set and mounted, the tip sits top-centre in this element (e.g. the story scene above a choice
     * grid) instead of beside the anchor, so a large tip does not cover neighbouring buttons.
     */
    centerInRef?: React.RefObject<HTMLElement | null>;
}

export function AnchoredPortalTooltip({
    anchorRef,
    open,
    children,
    className = '',
    style,
    gapPx = PORTAL_TOOLTIP_GAP_PX,
    placement = 'top',
    autoFlip = true,
    viewportPaddingPx = PORTAL_TOOLTIP_VIEWPORT_PADDING_PX,
    bare = false,
    interactive = false,
    onPointerEnter,
    onPointerLeave,
    centerInRef,
}: AnchoredPortalTooltipProps) {
    const tipRef = useRef<HTMLDivElement | null>(null);
    const [position, setPosition] = useState<TooltipPosition | null>(null);

    useLayoutEffect(() => {
        if (!open) {
            setPosition(null);
            return;
        }

        const sync = () => {
            const anchorEl = anchorRef.current;
            const tipEl = tipRef.current;
            if (!anchorEl || !tipEl) return;

            const tipRect = tipEl.getBoundingClientRect();
            const size = { width: tipRect.width, height: tipRect.height };
            const viewport = { width: window.innerWidth, height: window.innerHeight };
            const stageEl = centerInRef?.current;
            const next = stageEl
                ? computeStageTooltipPosition({
                    stage: stageEl.getBoundingClientRect(),
                    size,
                    viewport,
                    paddingPx: viewportPaddingPx,
                })
                : computeTooltipPosition({
                    anchor: anchorEl.getBoundingClientRect(),
                    size,
                    viewport,
                    preferredPlacement: placement,
                    gapPx,
                    paddingPx: viewportPaddingPx,
                    autoFlip,
                });
            setPosition((prev) => {
                if (
                    prev
                    && prev.left === next.left
                    && prev.top === next.top
                    && prev.placement === next.placement
                ) {
                    return prev;
                }
                return next;
            });
        };

        sync();
        window.addEventListener('resize', sync);
        window.addEventListener('scroll', sync, true);
        // A stage can change size without the window doing so (e.g. a Next button appears below it).
        const stageEl = centerInRef?.current;
        const stageObserver = stageEl && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(sync) : null;
        if (stageEl) stageObserver?.observe(stageEl);
        return () => {
            window.removeEventListener('resize', sync);
            window.removeEventListener('scroll', sync, true);
            stageObserver?.disconnect();
        };
    }, [open, anchorRef, centerInRef, gapPx, placement, autoFlip, viewportPaddingPx]);

    if (!open) return null;

    return createPortal(
        <div
            ref={tipRef}
            role="tooltip"
            className={`${interactive ? 'pointer-events-auto' : 'pointer-events-none'} fixed ${bare ? '' : PORTAL_TOOLTIP_SURFACE_CLASS} ${className}`}
            onPointerEnter={onPointerEnter}
            onPointerLeave={onPointerLeave}
            style={{
                left: position?.left ?? -9999,
                top: position?.top ?? -9999,
                visibility: position ? 'visible' : 'hidden',
                zIndex: PORTAL_TOOLTIP_Z_INDEX,
                ...style,
            }}
            data-placement={position?.placement}
        >
            {children}
        </div>,
        document.body,
    );
}
