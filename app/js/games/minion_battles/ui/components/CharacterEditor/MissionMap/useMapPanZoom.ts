/**
 * Pan (click and drag) and zoom (mouse wheel, toward the cursor) for the mission map SVG.
 * The map starts fully zoomed out on the layout's viewBox; zooming shrinks the displayed viewBox
 * inside it, and panning moves that window without ever leaving the base bounds.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';

export interface MapViewBox {
    vbX: number;
    vbY: number;
    vbW: number;
    vbH: number;
}

/** Deepest zoom, as a multiple of the fully zoomed-out map. */
export const MAP_MAX_ZOOM = 6;
/** Zoom change per wheel notch. */
export const MAP_WHEEL_ZOOM_STEP = 1.2;
/** Pointer travel (px) before a press becomes a drag (and its click is swallowed). */
const DRAG_THRESHOLD_PX = 4;

/** Keep `view` inside `base` (a view as large as `base` snaps to it). */
export function clampMapView(view: MapViewBox, base: MapViewBox): MapViewBox {
    const vbW = Math.min(view.vbW, base.vbW);
    const vbH = Math.min(view.vbH, base.vbH);
    const vbX = Math.min(Math.max(view.vbX, base.vbX), base.vbX + base.vbW - vbW);
    const vbY = Math.min(Math.max(view.vbY, base.vbY), base.vbY + base.vbH - vbH);
    return { vbX, vbY, vbW, vbH };
}

/**
 * Zoom `view` by `factor` (>1 zooms in) keeping the SVG point (`pivotX`, `pivotY`) fixed on screen,
 * between 1x and `maxZoom` of `base`.
 */
export function zoomMapView(
    view: MapViewBox,
    base: MapViewBox,
    factor: number,
    pivotX: number,
    pivotY: number,
    maxZoom = MAP_MAX_ZOOM,
): MapViewBox {
    const zoom = Math.min(Math.max((base.vbW / view.vbW) * factor, 1), maxZoom);
    const vbW = base.vbW / zoom;
    const vbH = base.vbH / zoom;
    const fx = (pivotX - view.vbX) / view.vbW;
    const fy = (pivotY - view.vbY) / view.vbH;
    return clampMapView({ vbX: pivotX - fx * vbW, vbY: pivotY - fy * vbH, vbW, vbH }, base);
}

/** Current zoom of `view` relative to `base` (1 = fully zoomed out). */
export function mapViewZoom(view: MapViewBox, base: MapViewBox): number {
    return base.vbW / view.vbW;
}

interface Options {
    /** Called whenever the view pans or zooms (e.g. to close tooltips anchored to the old view). */
    onViewChange?: () => void;
}

/** Wire wheel zoom and drag pan onto `svgRef`; returns the viewBox to draw and the drag state. */
export function useMapPanZoom(
    svgRef: React.RefObject<SVGSVGElement | null>,
    base: MapViewBox,
    { onViewChange }: Options = {},
): { view: MapViewBox; zoom: number; dragging: boolean } {
    const baseKey = `${base.vbX},${base.vbY},${base.vbW},${base.vbH}`;
    const [state, setState] = useState<{ baseKey: string; view: MapViewBox }>({ baseKey, view: base });
    const view = state.baseKey === baseKey ? state.view : base;
    const [dragging, setDragging] = useState(false);

    // Handlers read the latest values without re-binding listeners.
    const latest = useRef({ view, base, baseKey, onViewChange });
    latest.current = { view, base, baseKey, onViewChange };
    const suppressClickRef = useRef(false);

    const setView = useCallback((next: MapViewBox) => {
        const { view: prev, baseKey: key, onViewChange: notify } = latest.current;
        if (prev.vbX === next.vbX && prev.vbY === next.vbY && prev.vbW === next.vbW && prev.vbH === next.vbH) return;
        latest.current.view = next;
        setState({ baseKey: key, view: next });
        notify?.();
    }, []);

    /** Client (screen) point → SVG user space of the current view. */
    const clientToSvg = useCallback((svg: SVGSVGElement, clientX: number, clientY: number) => {
        const rect = svg.getBoundingClientRect();
        const { view: v } = latest.current;
        return {
            x: v.vbX + ((clientX - rect.left) / rect.width) * v.vbW,
            y: v.vbY + ((clientY - rect.top) / rect.height) * v.vbH,
        };
    }, []);

    // Wheel zoom: a native listener with passive:false so the page does not scroll.
    useEffect(() => {
        const svg = svgRef.current;
        if (!svg) return;
        const onWheel = (e: WheelEvent) => {
            if (e.deltaY === 0) return;
            e.preventDefault();
            const { view: v, base: b } = latest.current;
            const pivot = clientToSvg(svg, e.clientX, e.clientY);
            const factor = e.deltaY < 0 ? MAP_WHEEL_ZOOM_STEP : 1 / MAP_WHEEL_ZOOM_STEP;
            setView(zoomMapView(v, b, factor, pivot.x, pivot.y));
        };
        svg.addEventListener('wheel', onWheel, { passive: false });
        return () => svg.removeEventListener('wheel', onWheel);
    }, [svgRef, clientToSvg, setView]);

    // Drag pan with the left button. A press that travels past the threshold swallows its click,
    // so dragging from a node does not also open its tooltip.
    useEffect(() => {
        const svg = svgRef.current;
        if (!svg) return;
        let drag: { startX: number; startY: number; startView: MapViewBox; moved: boolean } | null = null;

        const onMove = (e: PointerEvent) => {
            if (!drag) return;
            const dx = e.clientX - drag.startX;
            const dy = e.clientY - drag.startY;
            if (!drag.moved) {
                if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
                drag.moved = true;
                setDragging(true);
            }
            const rect = svg.getBoundingClientRect();
            const { startView } = drag;
            setView(clampMapView({
                ...startView,
                vbX: startView.vbX - (dx / rect.width) * startView.vbW,
                vbY: startView.vbY - (dy / rect.height) * startView.vbH,
            }, latest.current.base));
        };
        const onUp = () => {
            if (drag?.moved) suppressClickRef.current = true;
            drag = null;
            setDragging(false);
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            window.removeEventListener('pointercancel', onUp);
        };
        const onDown = (e: PointerEvent) => {
            if (e.button !== 0) return;
            suppressClickRef.current = false;
            drag = { startX: e.clientX, startY: e.clientY, startView: latest.current.view, moved: false };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
            window.addEventListener('pointercancel', onUp);
        };
        const onClickCapture = (e: MouseEvent) => {
            if (!suppressClickRef.current) return;
            suppressClickRef.current = false;
            e.stopPropagation();
            e.preventDefault();
        };
        svg.addEventListener('pointerdown', onDown);
        svg.addEventListener('click', onClickCapture, true);
        return () => {
            svg.removeEventListener('pointerdown', onDown);
            svg.removeEventListener('click', onClickCapture, true);
            onUp();
        };
    }, [svgRef, setView]);

    return { view, zoom: mapViewZoom(view, base), dragging };
}
