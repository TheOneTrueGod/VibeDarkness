/**
 * DockShell - the bar's panel, floating over the foot of its positioned parent: placement, scaling to the width there
 * is, and the frame. The battle's bar (`BattleDock`) and the Prepare screen's (`PrepDock`) are both one, so a hero's
 * bar looks and sits the same in both. Only the panel takes the pointer.
 */
import React, { useLayoutEffect, useRef, useState } from 'react';
import type { FrameGlow } from '../../../themes/frameGlow';
import { DOCK_EDGE_PX, DOCK_HEIGHT_PX, DOCK_PAD_PX, dockScale } from './battleDockLayout';
import { LanternPanel } from './LanternPanel';

/** Where the element the dock fills is on screen. */
export interface DockPlacement {
    left: number;
    width: number;
    bottom: number;
}

/** The dock's place on screen (or that of the element it is over), kept up to date. It moves with the window, and when a side column is hidden. */
export function useDockPlacement(): { wrapperRef: React.RefObject<HTMLDivElement | null>; placement: DockPlacement | null } {
    const wrapperRef = useRef<HTMLDivElement | null>(null);
    const [placement, setPlacement] = useState<DockPlacement | null>(null);
    useLayoutEffect(() => {
        const el = wrapperRef.current;
        if (!el) return;
        const measure = () => {
            const { left, width, bottom } = el.getBoundingClientRect();
            setPlacement((prev) =>
                prev && prev.left === left && prev.width === width && prev.bottom === bottom ? prev : { left, width, bottom },
            );
        };
        measure();
        window.addEventListener('resize', measure);
        const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
        observer?.observe(el);
        // The dock is as wide as its parent but not as tall: only the parent says when the bottom edge moves.
        if (el.offsetParent) observer?.observe(el.offsetParent);
        return () => {
            window.removeEventListener('resize', measure);
            observer?.disconnect();
        };
    }, []);
    return { wrapperRef, placement };
}

/** Between two sections. */
export function DockDivider() {
    return <span className="w-px shrink-0 self-stretch bg-white/15" style={{ marginInline: DOCK_PAD_PX }} />;
}

export function DockShell({ name, wrapperRef, placement, width, glow, panelRef, floating, above, children }: {
    /** For `data-classname`. */
    name: string;
    /** Both from {@link useDockPlacement}. */
    wrapperRef: React.RefObject<HTMLDivElement | null>;
    placement: DockPlacement | null;
    /** Outer width of the panel at full size (`dockWidth`). */
    width: number;
    glow: FrameGlow;
    /** The panel, at its scaled size on screen. */
    panelRef?: React.Ref<HTMLDivElement>;
    /** Drawn beside the panel and scaled with it: position it yourself. */
    floating?: React.ReactNode;
    /** Drawn on top of the panel, as wide as it is and never scaled. */
    above?: React.ReactNode;
    children: React.ReactNode;
}) {
    const scale = placement ? dockScale(width, placement.width) : 1;
    return (
        // `isolate`: what floats above the panel is stacked within the dock, whatever is drawn over the dock as a whole.
        <div
            ref={wrapperRef}
            data-classname={name}
            className="pointer-events-none absolute inset-x-0 bottom-0 isolate flex justify-center"
            style={{ paddingBottom: DOCK_EDGE_PX }}
        >
            <div
                ref={panelRef}
                className="relative shrink-0"
                style={{ width, height: DOCK_HEIGHT_PX, transform: scale < 1 ? `scale(${scale})` : undefined, transformOrigin: 'bottom center' }}
            >
                <LanternPanel glow={glow} style={{ width, height: DOCK_HEIGHT_PX }}>{children}</LanternPanel>
                {floating}
            </div>
            {above && (
                <div
                    className="pointer-events-auto absolute left-1/2 max-w-full -translate-x-1/2"
                    style={{ width: width * scale, bottom: DOCK_EDGE_PX + DOCK_HEIGHT_PX * scale }}
                >
                    {above}
                </div>
            )}
        </div>
    );
}
