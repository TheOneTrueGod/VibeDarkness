/**
 * Pan (click and drag) and zoom (mouse wheel, toward the cursor) for the mission map SVG.
 *
 * The camera is a zoom and a centre in map units. Fully zoomed out (zoom 1) the view fits the whole
 * map (`base`) inside the SVG's own shape, centred; zooming in shrinks the view, and panning moves
 * it without leaving the map on any axis the view no longer covers. A drag may carry the view up to
 * `MAP_PAN_OVERSCROLL_PX` screen px past those limits on every side (and that far off centre on an axis it
 * covers), so the map's edges can be pulled into view.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';

export interface MapViewBox {
    vbX: number;
    vbY: number;
    vbW: number;
    vbH: number;
}

/** Zoom (1 = whole map) and the map point at the centre of the view. */
export interface MapCamera {
    zoom: number;
    cx: number;
    cy: number;
}

/** Deepest zoom, as a multiple of the fully zoomed-out map. */
export const MAP_MAX_ZOOM = 6;
/** Zoom change per wheel notch. */
export const MAP_WHEEL_ZOOM_STEP = 1.2;
/** Pointer travel (px) before a press becomes a drag (and its click is swallowed). */
const DRAG_THRESHOLD_PX = 4;
/** Screen px the view may be panned past the map's edge (or off centre) on each side. */
export const MAP_PAN_OVERSCROLL_PX = 50;

/** Pan slack past the map's edges, in screen px, and the SVG's on-screen width that converts it to map units. */
export interface MapPanOverscroll {
    px: number;
    viewPxWidth: number;
}

/** The camera showing the whole map. */
export function fullMapCamera(base: MapViewBox): MapCamera {
    return { zoom: 1, cx: base.vbX + base.vbW / 2, cy: base.vbY + base.vbH / 2 };
}

/**
 * Clamp the camera to `[1, maxZoom]` and keep its view on the map (centred on an axis it covers), give or take
 * `overscroll` (none by default).
 */
export function clampMapCamera(
    cam: MapCamera,
    base: MapViewBox,
    aspect: number,
    maxZoom = MAP_MAX_ZOOM,
    overscroll?: MapPanOverscroll,
): MapCamera {
    const zoom = Math.min(Math.max(cam.zoom, 1), maxZoom);
    const { vbW, vbH } = mapViewFromCamera({ ...cam, zoom }, base, aspect);
    // One screen px is the same number of map units on both axes (the view keeps the SVG's shape).
    const slack = overscroll && overscroll.viewPxWidth > 0 ? (overscroll.px * vbW) / overscroll.viewPxWidth : 0;
    const clampAxis = (c: number, start: number, size: number, view: number) => {
        const [lo, hi] = view >= size
            ? [start + size / 2, start + size / 2]
            : [start + view / 2, start + size - view / 2];
        return Math.min(Math.max(c, lo - slack), hi + slack);
    };
    return {
        zoom,
        cx: clampAxis(cam.cx, base.vbX, base.vbW, vbW),
        cy: clampAxis(cam.cy, base.vbY, base.vbH, vbH),
    };
}

/** The viewBox the camera shows in an SVG of `aspect` (width / height). */
export function mapViewFromCamera(cam: MapCamera, base: MapViewBox, aspect: number): MapViewBox {
    const fitW = Math.max(base.vbW, base.vbH * aspect);
    const vbW = fitW / cam.zoom;
    const vbH = fitW / aspect / cam.zoom;
    return { vbX: cam.cx - vbW / 2, vbY: cam.cy - vbH / 2, vbW, vbH };
}

/** Zoom by `factor` (>1 zooms in), keeping the map point (`pivotX`, `pivotY`) fixed on screen. */
export function zoomMapCamera(
    cam: MapCamera,
    base: MapViewBox,
    aspect: number,
    factor: number,
    pivotX: number,
    pivotY: number,
    maxZoom = MAP_MAX_ZOOM,
    overscroll?: MapPanOverscroll,
): MapCamera {
    const before = mapViewFromCamera(cam, base, aspect);
    const zoom = Math.min(Math.max(cam.zoom * factor, 1), maxZoom);
    const after = mapViewFromCamera({ ...cam, zoom }, base, aspect);
    const fx = (pivotX - before.vbX) / before.vbW;
    const fy = (pivotY - before.vbY) / before.vbH;
    return clampMapCamera(
        { zoom, cx: pivotX - fx * after.vbW + after.vbW / 2, cy: pivotY - fy * after.vbH + after.vbH / 2 },
        base,
        aspect,
        maxZoom,
        overscroll,
    );
}

interface Options {
    /** Called whenever the view pans or zooms (e.g. to close tooltips anchored to the old view). */
    onViewChange?: () => void;
    /**
     * Fit the view to the SVG's measured shape (for an SVG sized by its container). Off: the SVG keeps
     * the map's own aspect ratio.
     */
    fitContainer?: boolean;
}

/** Wire wheel zoom and drag pan onto `svgRef`; returns the viewBox to draw and the drag state. */
export function useMapPanZoom(
    svgRef: React.RefObject<SVGSVGElement | null>,
    base: MapViewBox,
    { onViewChange, fitContainer = false }: Options = {},
): { view: MapViewBox; zoom: number; dragging: boolean } {
    const baseKey = `${base.vbX},${base.vbY},${base.vbW},${base.vbH}`;
    const [state, setState] = useState<{ baseKey: string; cam: MapCamera }>({ baseKey, cam: fullMapCamera(base) });
    const [size, setSize] = useState<{ w: number; h: number } | null>(null);
    const [dragging, setDragging] = useState(false);

    // Track the SVG's rendered shape: it sets the view's shape when sized by its container, and always the
    // screen-px scale of the pan overscroll.
    useEffect(() => {
        const svg = svgRef.current;
        if (!svg) return;
        const measure = () => {
            const { width, height } = svg.getBoundingClientRect();
            if (width > 0 && height > 0) setSize((s) => (s && s.w === width && s.h === height ? s : { w: width, h: height }));
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(svg);
        return () => observer.disconnect();
    }, [svgRef]);

    const aspect = fitContainer && size ? size.w / size.h : base.vbW / base.vbH;
    const overscroll: MapPanOverscroll | undefined = size ? { px: MAP_PAN_OVERSCROLL_PX, viewPxWidth: size.w } : undefined;
    const rawCam = state.baseKey === baseKey ? state.cam : fullMapCamera(base);
    const cam = clampMapCamera(rawCam, base, aspect, MAP_MAX_ZOOM, overscroll);
    const view = mapViewFromCamera(cam, base, aspect);

    // Handlers read the latest values without re-binding listeners.
    const latest = useRef({ cam, view, base, baseKey, aspect, overscroll, onViewChange });
    latest.current = { cam, view, base, baseKey, aspect, overscroll, onViewChange };
    const suppressClickRef = useRef(false);

    const setCam = useCallback((next: MapCamera) => {
        const { cam: prev, baseKey: key, onViewChange: notify } = latest.current;
        if (prev.zoom === next.zoom && prev.cx === next.cx && prev.cy === next.cy) return;
        latest.current.cam = next;
        setState({ baseKey: key, cam: next });
        notify?.();
    }, []);

    // Wheel zoom: a native listener with passive:false so the page does not scroll.
    useEffect(() => {
        const svg = svgRef.current;
        if (!svg) return;
        const onWheel = (e: WheelEvent) => {
            if (e.deltaY === 0) return;
            e.preventDefault();
            const { cam: c, view: v, base: b, aspect: a, overscroll: o } = latest.current;
            const rect = svg.getBoundingClientRect();
            const px = v.vbX + ((e.clientX - rect.left) / rect.width) * v.vbW;
            const py = v.vbY + ((e.clientY - rect.top) / rect.height) * v.vbH;
            const factor = e.deltaY < 0 ? MAP_WHEEL_ZOOM_STEP : 1 / MAP_WHEEL_ZOOM_STEP;
            setCam(zoomMapCamera(c, b, a, factor, px, py, MAP_MAX_ZOOM, o));
        };
        svg.addEventListener('wheel', onWheel, { passive: false });
        return () => svg.removeEventListener('wheel', onWheel);
    }, [svgRef, setCam]);

    // Drag pan with the left button. A press that travels past the threshold swallows its click,
    // so dragging from a node does not also open its tooltip.
    useEffect(() => {
        const svg = svgRef.current;
        if (!svg) return;
        let drag: { startX: number; startY: number; startCam: MapCamera; startView: MapViewBox; moved: boolean } | null = null;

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
            const { startCam, startView } = drag;
            const { base: b, aspect: a } = latest.current;
            setCam(clampMapCamera({
                ...startCam,
                cx: startCam.cx - (dx / rect.width) * startView.vbW,
                cy: startCam.cy - (dy / rect.height) * startView.vbH,
            }, b, a, MAP_MAX_ZOOM, { px: MAP_PAN_OVERSCROLL_PX, viewPxWidth: rect.width }));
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
            const { cam: c, view: v } = latest.current;
            drag = { startX: e.clientX, startY: e.clientY, startCam: c, startView: v, moved: false };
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
    }, [svgRef, setCam]);

    return { view, zoom: cam.zoom, dragging };
}
