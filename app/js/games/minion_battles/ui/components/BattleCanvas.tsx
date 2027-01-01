/**
 * BattleCanvas - PixiJS canvas wrapper for the battle phase.
 *
 * Mounts a <canvas>, initializes the PixiJS Application and GameRenderer,
 * handles resize, and forwards mouse events for the targeting system.
 */

import React, { useRef, useEffect, useCallback } from 'react';
import { GameRenderer } from '../../game/GameRenderer';
import type { GameEngine } from '../../game/GameEngine';
import type { Camera } from '../../game/Camera';
import { SceneCamera, sceneViewOf } from '../../game/SceneCamera';
import { canStartDragPan } from './canStartDragPan';

/** A width change this big resizes even within one bucket (a side column hidden or shown). */
const RESIZE_WIDTH_JUMP_PX = 200;
/** The same for height, but finer: the bottom bar is laid out from the real bottom edge, and `bottomInsetPx` from the canvas's. */
const RESIZE_HEIGHT_JUMP_PX = 24;
/** Resize buckets — module scope so ResizeObserver effect deps stay stable. */
const WIDTH_THRESHOLDS = [400, 560, 720, 880, 1040, 1200, 1600];
const HEIGHT_THRESHOLDS = [300, 420, 540, 660, 780, 900, 1200];

interface BattleCanvasProps {
    engine: GameEngine;
    camera: Camera;
    renderer: GameRenderer;
    targetingStateRef?: React.RefObject<object | null>;
    /** Called when the user left-clicks on the canvas (screen-space coords). */
    onCanvasClick?: (screenX: number, screenY: number) => void;
    /** Called when the user right-clicks on the canvas (screen-space coords). */
    onCanvasRightClick?: (
        screenX: number,
        screenY: number,
        shiftKey: boolean,
        ctrlKey: boolean,
        /** True while the right button is held and dragged: update the movement preview, submit no order. */
        previewOnly?: boolean,
    ) => void;
    /** Called when the mouse moves on the canvas (screen-space coords). */
    onCanvasMouseMove?: (screenX: number, screenY: number) => void;
    /**
     * Default true: the camera follows the local player's unit and zoom pivots on it. False for free-look
     * views (Mission Overview): drag / keys pan freely and zoom pivots on the cursor or viewport centre.
     */
    followLocalPlayer?: boolean;
    /**
     * Default 'turnBased'. 'realTime' leaves WASD / arrows and R to the battle's own input handling, has no
     * key or drag panning, and keeps the camera locked on the local player's unit (zoom never pauses it).
     */
    controlScheme?: 'turnBased' | 'realTime';
    /** Default 0. Pixels at the bottom of the canvas that UI covers; the camera keeps its subject above them. */
    bottomInsetPx?: number;
}

export default function BattleCanvas({
    engine,
    camera,
    renderer,
    targetingStateRef,
    onCanvasClick,
    onCanvasRightClick,
    onCanvasMouseMove,
    followLocalPlayer = true,
    controlScheme = 'turnBased',
    bottomInsetPx = 0,
}: BattleCanvasProps) {
    const isRealTime = controlScheme === 'realTime';
    const containerRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const rafRef = useRef<number>(0);
    const lastRafTimestampRef = useRef<number>(0);
    const dragStateRef = useRef<{
        pointerId: number;
        startX: number;
        startY: number;
        lastX: number;
        lastY: number;
        dragging: boolean;
    } | null>(null);
    /**
     * Set while the right button is held. One order is submitted on press and one on release; the repeat
     * effect below only refreshes the (non-submitting) preview at the cursor in between.
     */
    const rightHoldRef = useRef<{
        downX: number;
        downY: number;
        x: number;
        y: number;
        shiftKey: boolean;
        ctrlKey: boolean;
    } | null>(null);
    /** Right press already ordered; the trailing contextmenu event must not submit a duplicate. */
    const rightDownHandledRef = useRef(false);
    const onCanvasRightClickRef = useRef(onCanvasRightClick);
    onCanvasRightClickRef.current = onCanvasRightClick;
    const suppressClickRef = useRef(false);
    const autoFollowPausedUntilRef = useRef(0);
    const resumeAutoFollowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const keysHeldRef = useRef<Set<string>>(new Set());
    const sceneCameraRef = useRef(new SceneCamera());

    const PAN_SPEED = 10;

    /** A scene has the camera: nobody pans or zooms until it is over. */
    const isSceneLocked = useCallback(() => followLocalPlayer && engine.isSceneActive, [engine, followLocalPlayer]);

    const clearResumeAutoFollowTimer = useCallback(() => {
        if (resumeAutoFollowTimerRef.current) {
            clearTimeout(resumeAutoFollowTimerRef.current);
            resumeAutoFollowTimerRef.current = null;
        }
    }, []);

    const scheduleAutoFollowResume = useCallback(() => {
        clearResumeAutoFollowTimer();
        autoFollowPausedUntilRef.current = Date.now() + 5000;
        resumeAutoFollowTimerRef.current = setTimeout(() => {
            resumeAutoFollowTimerRef.current = null;
        }, 5000);
    }, [clearResumeAutoFollowTimer]);

    useEffect(() => {
        camera.setViewportInsets({ bottom: bottomInsetPx });
    }, [camera, bottomInsetPx]);

    // Initialize PixiJS once per GameRenderer; resize + restart RAF when engine/camera/renderer change.
    useEffect(() => {
        const canvas = canvasRef.current;
        const container = containerRef.current;
        if (!canvas || !container) return;

        const width = Math.max(1, container.clientWidth || 1);
        const height = Math.max(1, container.clientHeight || 1);
        let cancelled = false;

        const startRenderLoop = () => {
            const renderLoop = (timestamp: number) => {
                if (cancelled) return;

                // Compute real elapsed time for this frame (capped at 100ms to handle tab-hide spikes).
                const prev = lastRafTimestampRef.current;
                const realDt = prev > 0 ? Math.min((timestamp - prev) / 1000, 0.1) : 0;
                lastRafTimestampRef.current = timestamp;

                // Drive visual effect animation (elapsed time, progress, expiry) when the engine is not
                // running its own RAF loop (e.g. scenario preview modal steps the engine manually).
                if (!engine.isRunningLoop) {
                    engine.doRenderTick(realDt);
                }

                // WASD / arrow key camera pan
                const keys = keysHeldRef.current;
                const scene = followLocalPlayer ? sceneViewOf(engine) : null;
                if (scene) {
                    // A pan from just before does not count against the way back.
                    autoFollowPausedUntilRef.current = 0;
                } else if (keys.size > 0) {
                    let dx = 0;
                    let dy = 0;
                    if (keys.has('KeyW') || keys.has('ArrowUp')) dy -= PAN_SPEED;
                    if (keys.has('KeyS') || keys.has('ArrowDown')) dy += PAN_SPEED;
                    if (keys.has('KeyA') || keys.has('ArrowLeft')) dx -= PAN_SPEED;
                    if (keys.has('KeyD') || keys.has('ArrowRight')) dx += PAN_SPEED;
                    if (dx !== 0 || dy !== 0) {
                        camera.panBy(dx, dy);
                        autoFollowPausedUntilRef.current = Date.now() + 5000;
                    }
                }

                // A scene shows whoever is speaking, then gives the view back.
                const sceneMovesCamera = sceneCameraRef.current.update(
                    camera,
                    scene,
                    dragStateRef.current?.dragging === true || Date.now() < autoFollowPausedUntilRef.current,
                    realDt,
                );

                // Follow local player's unit
                const playerUnit = followLocalPlayer && !sceneMovesCamera ? engine.getLocalPlayerUnit() : null;
                if (playerUnit) {
                    camera.setFocusTarget(playerUnit.x, playerUnit.y, playerUnit.radius);
                    const debugPauseUntil = (window as unknown as { __minionBattlesDebugAutoFollowPausedUntil?: number })
                        .__minionBattlesDebugAutoFollowPausedUntil;
                    const isDebugAutoFollowPaused = typeof debugPauseUntil === 'number' && Date.now() < debugPauseUntil;
                    const isAutoFollowPaused = isDebugAutoFollowPaused || Date.now() < autoFollowPausedUntilRef.current;
                    if (isRealTime) {
                        // Locked follow of where the unit is drawn (`setUnitDrawOffset`).
                        if (!isDebugAutoFollowPaused) {
                            const offset = renderer.getUnitDrawOffset(playerUnit.id);
                            camera.followLocked(playerUnit.x + (offset?.x ?? 0), playerUnit.y + (offset?.y ?? 0), realDt);
                        }
                    } else if (!dragStateRef.current?.dragging && !isAutoFollowPaused) {
                        camera.centerOn(playerUnit.x, playerUnit.y, playerUnit.radius);
                    }
                }
                const targetingState = targetingStateRef?.current ?? null;
                renderer.render(engine, camera, targetingState as Parameters<GameRenderer['render']>[2], realDt);
                rafRef.current = requestAnimationFrame(renderLoop);
            };
            rafRef.current = requestAnimationFrame(renderLoop);
        };

        if (!renderer.isInitialized()) {
            void renderer
                .init(canvas, width, height)
                .then(async () => {
                    if (cancelled) return;
                    await renderer.waitUntilBattleAssetGateForCanvas();
                    if (cancelled) return;
                    camera.setViewportSize(width, height);
                    startRenderLoop();
                })
                .catch((err) => {
                    console.error('[BattleCanvas] Pixi init failed', err);
                });
        } else {
            void (async () => {
                renderer.resize(width, height);
                await renderer.waitUntilBattleAssetGateForCanvas();
                if (cancelled) return;
                camera.setViewportSize(width, height);
                startRenderLoop();
            })();
        }

        return () => {
            cancelled = true;
            if (rafRef.current) {
                cancelAnimationFrame(rafRef.current);
            }
            clearResumeAutoFollowTimer();
        };
    }, [engine, camera, renderer, targetingStateRef, clearResumeAutoFollowTimer, followLocalPlayer, isRealTime]);

    // Handle resize — only when size crosses a threshold to avoid flicker from small layout changes
    const lastBucketRef = useRef({ wBucket: -1, hBucket: -1, width: 0, height: 0 });
    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;

        function getBucket(value: number, thresholds: number[]) {
            const i = thresholds.findIndex((t) => value <= t);
            return i >= 0 ? i : thresholds.length;
        }

        const observer = new ResizeObserver((entries) => {
            for (const entry of entries) {
                const { width, height } = entry.contentRect;
                const w = Math.round(width);
                const h = Math.round(height);
                if (w <= 0 || h <= 0) continue;
                const wBucket = getBucket(w, WIDTH_THRESHOLDS);
                const hBucket = getBucket(h, HEIGHT_THRESHOLDS);
                const last = lastBucketRef.current;
                if (
                    wBucket !== last.wBucket ||
                    hBucket !== last.hBucket ||
                    Math.abs(w - last.width) >= RESIZE_WIDTH_JUMP_PX ||
                    Math.abs(h - last.height) >= RESIZE_HEIGHT_JUMP_PX
                ) {
                    lastBucketRef.current = { wBucket, hBucket, width: w, height: h };
                    renderer.resize(w, h);
                    camera.setViewportSize(w, h);
                }
            }
        });

        observer.observe(container);
        return () => observer.disconnect();
    }, [renderer, camera]);

    // WASD and arrow key camera movement
    useEffect(() => {
        const movementKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
        const isTyping = () => {
            const el = document.activeElement;
            return (
                !!el &&
                (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || (el as HTMLElement).isContentEditable)
            );
        };
        const handleKeyDown = (e: KeyboardEvent) => {
            if (isTyping()) return;
            if (!isRealTime && movementKeys.has(e.code)) {
                e.preventDefault();
                keysHeldRef.current.add(e.code);
            }
            if (isSceneLocked()) return;
            // F / R are plain hotkeys: leave Ctrl/Cmd/Alt combos (e.g. Ctrl+R reload) to the browser.
            const plainKey = !e.ctrlKey && !e.metaKey && !e.altKey;
            if (e.code === 'KeyT' || (e.code === 'KeyF' && plainKey)) {
                e.preventDefault();
                const pu = followLocalPlayer ? engine.getLocalPlayerUnit() : null;
                const piv = pu ? camera.worldToScreen(pu.x, pu.y) : { x: camera.screenCenterX, y: camera.screenCenterY };
                camera.zoomIn(piv.x, piv.y);
                if (!isRealTime) autoFollowPausedUntilRef.current = Date.now() + 5000;
            }
            if (e.code === 'KeyG' || (!isRealTime && e.code === 'KeyR' && plainKey)) {
                e.preventDefault();
                const pu = followLocalPlayer ? engine.getLocalPlayerUnit() : null;
                const piv = pu ? camera.worldToScreen(pu.x, pu.y) : { x: camera.screenCenterX, y: camera.screenCenterY };
                camera.zoomOut(piv.x, piv.y);
                if (!isRealTime) autoFollowPausedUntilRef.current = Date.now() + 5000;
            }
            if (e.code === 'Home' || e.code === 'KeyH') {
                e.preventDefault();
                const pu = followLocalPlayer ? engine.getLocalPlayerUnit() : null;
                if (pu) camera.snapTo(pu.x, pu.y);
                camera.setZoomLevel(1.0);
                autoFollowPausedUntilRef.current = 0;
            }
        };
        const handleKeyUp = (e: KeyboardEvent) => {
            if (!isRealTime && movementKeys.has(e.code)) {
                e.preventDefault();
                keysHeldRef.current.delete(e.code);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        window.addEventListener('keyup', handleKeyUp);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('keyup', handleKeyUp);
        };
    }, [camera, engine, followLocalPlayer, isRealTime, isSceneLocked]);

    // Scroll-wheel zoom — must be a native listener with passive:false to call preventDefault
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const handleWheel = (e: WheelEvent) => {
            e.preventDefault();
            if (isSceneLocked()) return;
            const pu = followLocalPlayer ? engine.getLocalPlayerUnit() : null;
            const piv = pu ? camera.worldToScreen(pu.x, pu.y) : { x: camera.screenCenterX, y: camera.screenCenterY };
            if (e.deltaY < 0) camera.zoomIn(piv.x, piv.y);
            else camera.zoomOut(piv.x, piv.y);
            if (!isRealTime) autoFollowPausedUntilRef.current = Date.now() + 5000;
        };
        canvas.addEventListener('wheel', handleWheel, { passive: false });
        return () => canvas.removeEventListener('wheel', handleWheel);
    }, [camera, engine, followLocalPlayer, isRealTime, isSceneLocked]);

    // Holding the right button keeps the move PREVIEW at the cursor (no order submitted). The interval
    // (not just pointermove) also covers a stationary cursor while the camera scrolls under it. Shift is
    // excluded: it appends a waypoint per call, so repeating it would flood the path.
    useEffect(() => {
        const REPEAT_MS = 60;
        const refresh = (e: PointerEvent | MouseEvent): void => {
            const hold = rightHoldRef.current;
            const canvas = canvasRef.current;
            if (!hold || !canvas) return;
            const rect = canvas.getBoundingClientRect();
            hold.x = e.clientX - rect.left;
            hold.y = e.clientY - rect.top;
            hold.shiftKey = e.shiftKey;
            hold.ctrlKey = e.ctrlKey;
            if (hold.shiftKey) return;
            onCanvasRightClickRef.current?.(hold.x, hold.y, hold.shiftKey, hold.ctrlKey, true);
        };
        const release = (e: PointerEvent): void => {
            if (e.type === 'pointerup' && e.button !== 2) return;
            const hold = rightHoldRef.current;
            rightHoldRef.current = null;
            const canvas = canvasRef.current;
            // Shift appends a waypoint per call: the press already added it, so no release order.
            if (e.type !== 'pointerup' || !hold || !canvas || hold.shiftKey || e.shiftKey) return;
            // Second (final) order at the release position; skipped when the cursor never moved.
            const rect = canvas.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            if (x === hold.downX && y === hold.downY) return;
            onCanvasRightClickRef.current?.(x, y, e.shiftKey, e.ctrlKey);
        };
        const releaseOnBlur = (): void => {
            rightHoldRef.current = null;
        };
        const timer = setInterval(() => {
            const hold = rightHoldRef.current;
            if (!hold || hold.shiftKey) return;
            onCanvasRightClickRef.current?.(hold.x, hold.y, hold.shiftKey, hold.ctrlKey, true);
        }, REPEAT_MS);
        window.addEventListener('pointermove', refresh);
        window.addEventListener('pointerup', release);
        window.addEventListener('pointercancel', release);
        window.addEventListener('blur', releaseOnBlur);
        return () => {
            clearInterval(timer);
            window.removeEventListener('pointermove', refresh);
            window.removeEventListener('pointerup', release);
            window.removeEventListener('pointercancel', release);
            window.removeEventListener('blur', releaseOnBlur);
            rightHoldRef.current = null;
        };
    }, []);

    const handleContextMenu = useCallback(
        (e: React.MouseEvent<HTMLCanvasElement>) => {
            e.preventDefault();
            // The right press/release pair already ordered; only submit here for a contextmenu with no
            // preceding right pointerdown (e.g. keyboard menu key, ctrl-click).
            if (rightDownHandledRef.current) {
                rightDownHandledRef.current = false;
                return;
            }
            const rect = e.currentTarget.getBoundingClientRect();
            const screenX = e.clientX - rect.left;
            const screenY = e.clientY - rect.top;
            onCanvasRightClick?.(screenX, screenY, e.shiftKey, e.ctrlKey);
        },
        [onCanvasRightClick],
    );

    const getScreenPoint = (event: React.PointerEvent<HTMLCanvasElement>) => {
        const rect = event.currentTarget.getBoundingClientRect();
        return {
            x: event.clientX - rect.left,
            y: event.clientY - rect.top,
        };
    };

    const handlePointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
        // Right-button down sets the move target immediately so Space/Wait in the same
        // instant can include it (contextmenu often waits until mouseup).
        if (e.button === 2) {
            const { x, y } = getScreenPoint(e);
            rightHoldRef.current = { downX: x, downY: y, x, y, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey };
            rightDownHandledRef.current = true;
            onCanvasRightClick?.(x, y, e.shiftKey, e.ctrlKey);
            return;
        }
        if (e.button !== 0) return;
        if (isRealTime) return; // No drag panning: the camera stays on the unit.
        const targetingState = targetingStateRef?.current as { selectedAbility?: unknown } | null;
        // ITS select pause can land before React copies waitingForTargetInput into targetingState.
        // Treat that as targeting so aim-moves are not stolen as camera pan (no click fires).
        // The final-move pause is not an aim, so it still pans.
        if (!canStartDragPan(targetingState, engine)) return;

        const { x, y } = getScreenPoint(e);
        dragStateRef.current = {
            pointerId: e.pointerId,
            startX: x,
            startY: y,
            lastX: x,
            lastY: y,
            dragging: false,
        };
        suppressClickRef.current = false;
        e.currentTarget.setPointerCapture(e.pointerId);
    }, [engine, targetingStateRef, onCanvasRightClick, isRealTime]);

    const handlePointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
        const { x, y } = getScreenPoint(e);
        onCanvasMouseMove?.(x, y);

        const state = dragStateRef.current;
        if (!state || state.pointerId !== e.pointerId) return;

        const engineState = engine.getLocalPlayerUnit();
        const playerUnit = engineState ? { x: engineState.x, y: engineState.y, radius: engineState.radius } : null;
        const dx = x - state.lastX;
        const dy = y - state.lastY;
        const movedEnough = Math.hypot(x - state.startX, y - state.startY) >= 4;

        if (!state.dragging && movedEnough) {
            state.dragging = true;
            suppressClickRef.current = true;
            clearResumeAutoFollowTimer();
        }

        if (state.dragging && !isSceneLocked()) {
            camera.panBy(-dx / camera.zoom, -dy / camera.zoom);
            if (playerUnit) {
                camera.setFocusTarget(playerUnit.x, playerUnit.y, playerUnit.radius);
            }
            autoFollowPausedUntilRef.current = Date.now() + 5000;
        }

        state.lastX = x;
        state.lastY = y;
    }, [camera, clearResumeAutoFollowTimer, engine, isSceneLocked, onCanvasMouseMove]);

    const endPointerInteraction = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
        const state = dragStateRef.current;
        if (!state || state.pointerId !== e.pointerId) return;

        const wasDragging = state.dragging;
        dragStateRef.current = null;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
        }

        if (wasDragging) {
            scheduleAutoFollowResume();
        }
    }, [scheduleAutoFollowResume]);

    const handlePointerCancel = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
        const state = dragStateRef.current;
        if (!state || state.pointerId !== e.pointerId) return;
        dragStateRef.current = null;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
        }
        if (state.dragging) {
            scheduleAutoFollowResume();
        }
    }, [scheduleAutoFollowResume]);

    const handleClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
        if (suppressClickRef.current) {
            suppressClickRef.current = false;
            e.preventDefault();
            return;
        }
        const rect = e.currentTarget.getBoundingClientRect();
        const screenX = e.clientX - rect.left;
        const screenY = e.clientY - rect.top;
        onCanvasClick?.(screenX, screenY);
    }, [onCanvasClick]);

    return (
        <div
            ref={containerRef}
            className="min-h-0 w-full flex-1 overflow-hidden bg-dark-800 relative"
        >
            <canvas
                ref={canvasRef}
                className="w-full h-full block touch-none"
                style={{ touchAction: 'none' }}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={endPointerInteraction}
                onPointerCancel={handlePointerCancel}
                onClick={handleClick}
                onContextMenu={handleContextMenu}
            />
        </div>
    );
}
