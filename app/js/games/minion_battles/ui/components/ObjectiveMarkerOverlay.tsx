import React, { useEffect, useRef, useMemo } from 'react';
import type { GameEngine } from '../../game/GameEngine';
import type { Camera } from '../../game/Camera';
import type { BattleObjectiveDef, ObjectiveMarkerTarget, ShowObjectiveMarker } from '../../storylines/types';
import { objectiveMarkerOf, REMAINING_ENEMIES_MARKER_MAX } from '../../storylines/objectiveTypes';
import { evaluateVictoryCondition, isEliminationTarget } from '../../game/triggers/missionConditions';
import { CELL_SIZE } from '../../terrain/TerrainGrid';

interface ObjectiveMarkerOverlayProps {
    engine: GameEngine;
    camera: Camera;
    battleObjectives: BattleObjectiveDef[];
}

const ICON_HALF_W = 6;  // approx half-width of "!" at 36px bold
const ICON_HALF_H = 18; // approx half-height
const FADE_START_PX = 200;
const FADE_END_PX = 150;
/** Leaves room between the clamped "!" and the screen edge for the direction arrow. */
const EDGE_PADDING = 44;
/** Distance from the "!" centre to the direction arrow's centre. */
const ARROW_RADIUS = 26;
const ARROW_SIZE = 12;
const MARKER_COLOR = '#facc15';
/** Most markers one objective can draw (`unitCharacterId`, `remainingEnemies` and `dormantSpecialTiles` targets mark every match). */
const MAX_MARKERS_PER_OBJECTIVE = 8;

interface MarkerPoint {
    /** World point used for the fade distance. */
    x: number;
    y: number;
    /** World y the "!" is drawn at (above a unit's head). */
    displayY: number;
}

function markerSlots(target: ObjectiveMarkerTarget): number {
    if (target.type === 'unitCharacterId' || target.type === 'dormantSpecialTiles') return MAX_MARKERS_PER_OBJECTIVE;
    if (target.type === 'when') return markerSlots(target.target);
    if (target.type === 'remainingEnemies') {
        return Math.min(target.maxCount ?? REMAINING_ENEMIES_MARKER_MAX, MAX_MARKERS_PER_OBJECTIVE);
    }
    if (target.type === 'firstOf') return Math.max(0, ...target.targets.map(markerSlots));
    return 1;
}

function unitPoint(u: { x: number; y: number; radius: number }): MarkerPoint {
    return { x: u.x, y: u.y, displayY: u.y - u.radius - 20 };
}

/** Where each "!" of an objective goes this frame. */
export function resolveObjectiveMarkerPoints(engine: GameEngine, target: ObjectiveMarkerTarget): MarkerPoint[] {
    if (target.type === 'position') return [{ x: target.x, y: target.y, displayY: target.y }];
    if (target.type === 'firstOf') {
        for (const t of target.targets) {
            const points = resolveObjectiveMarkerPoints(engine, t);
            if (points.length > 0) return points;
        }
        return [];
    }
    if (target.type === 'when') {
        return evaluateVictoryCondition(engine, target.condition) ? resolveObjectiveMarkerPoints(engine, target.target) : [];
    }
    if (target.type === 'dormantSpecialTiles') {
        return engine.specialTiles
            .filter((t) => t.defId === target.defId && t.dormant === true && t.hp > 0)
            .slice(0, MAX_MARKERS_PER_OBJECTIVE)
            .map(({ col, row }) => {
                const y = (row + 0.5) * CELL_SIZE;
                return { x: (col + 0.5) * CELL_SIZE, y, displayY: y };
            });
    }
    if (target.type === 'remainingEnemies') {
        const left = engine.units.filter(isEliminationTarget);
        return left.length <= markerSlots(target) ? left.map(unitPoint) : [];
    }
    if (target.type === 'nearestUnitTag') {
        const tagged = engine.units.filter((u) => u.isAlive() && u.tags.includes(target.tag));
        if (tagged.length === 0) return [];
        const from =
            engine.getLocalPlayerUnit() ?? engine.units.find((u) => u.isAlive() && u.isPlayerControlled());
        let nearest = tagged[0];
        if (from) {
            let best = Infinity;
            for (const u of tagged) {
                const d = (u.x - from.x) ** 2 + (u.y - from.y) ** 2;
                if (d < best) {
                    best = d;
                    nearest = u;
                }
            }
        }
        return [unitPoint(nearest)];
    }
    const matches = engine.units.filter((u) =>
        u.isAlive() &&
        (target.type === 'unitTag' ? u.tags.includes(target.tag) : u.characterId === target.characterId),
    );
    // A tag target keeps its old one-marker behaviour; a characterId target marks every match.
    const units = target.type === 'unitTag' ? matches.slice(0, 1) : matches.slice(0, MAX_MARKERS_PER_OBJECTIVE);
    return units.map(unitPoint);
}

function slotKey(objectiveId: string, index: number): string {
    return `${objectiveId}#${index}`;
}

export default function ObjectiveMarkerOverlay({
    engine,
    camera,
    battleObjectives,
}: ObjectiveMarkerOverlayProps) {
    const markersWithConfig = useMemo(
        () =>
            battleObjectives.flatMap((obj) => {
                const marker = objectiveMarkerOf(obj);
                return marker?.enable ? [{ id: obj.id, marker }] : [];
            }),
        [battleObjectives],
    );

    const markerRefs = useRef<Map<string, HTMLDivElement | null>>(new Map());
    const arrowRefs = useRef<Map<string, SVGSVGElement | null>>(new Map());

    useEffect(() => {
        if (markersWithConfig.length === 0) return;

        let rafId: number;

        const placeMarker = (
            el: HTMLDivElement,
            arrow: SVGSVGElement | null,
            point: MarkerPoint,
            showOffscreen: boolean,
        ) => {
            const localUnit = engine.getLocalPlayerUnit();
            const { x: targetX, y: targetY, displayY } = point;
            el.style.display = '';

            // Proximity opacity — distance from local player to the actual target world position
            let opacity = 1;
            if (localUnit) {
                const dx = localUnit.x - targetX;
                const dy = localUnit.y - targetY;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist <= FADE_END_PX) {
                    opacity = 0;
                } else if (dist < FADE_START_PX) {
                    opacity = (dist - FADE_END_PX) / (FADE_START_PX - FADE_END_PX);
                }
            }

            if (opacity === 0) {
                el.style.display = 'none';
                return;
            }

            const screen = camera.worldToScreen(targetX, displayY);
            const vw = camera.viewportWidth;
            const vh = camera.viewportHeight;

            const onScreen =
                screen.x >= 0 && screen.x <= vw && screen.y >= 0 && screen.y <= vh;

            let finalX: number;
            let finalY: number;

            if (onScreen) {
                finalX = screen.x - ICON_HALF_W;
                finalY = screen.y - ICON_HALF_H;
            } else if (showOffscreen) {
                // Clamp to the edge of the clear area, so no marker hides behind the bottom UI: project
                // the ray from its middle through the target screen pos.
                const cx = camera.screenCenterX;
                const cy = camera.screenCenterY;
                const dx = screen.x - cx;
                const dy = screen.y - cy;
                if (dx === 0 && dy === 0) {
                    finalX = cx - ICON_HALF_W;
                    finalY = EDGE_PADDING - ICON_HALF_H;
                } else {
                    const maxX = cx - EDGE_PADDING;
                    const maxY = cy - EDGE_PADDING;
                    const scaleX = maxX / Math.abs(dx);
                    const scaleY = maxY / Math.abs(dy);
                    const scale = Math.min(scaleX, scaleY);
                    finalX = cx + dx * scale - ICON_HALF_W;
                    finalY = cy + dy * scale - ICON_HALF_H;
                }
                if (arrow) {
                    // Point from the clamped icon centre towards the real target.
                    const angle = Math.atan2(
                        screen.y - (finalY + ICON_HALF_H),
                        screen.x - (finalX + ICON_HALF_W),
                    );
                    const ax = ICON_HALF_W + Math.cos(angle) * ARROW_RADIUS - ARROW_SIZE / 2;
                    const ay = ICON_HALF_H + Math.sin(angle) * ARROW_RADIUS - ARROW_SIZE / 2;
                    arrow.style.display = '';
                    arrow.style.left = `${ax}px`;
                    arrow.style.top = `${ay}px`;
                    arrow.style.transform = `rotate(${angle}rad)`;
                }
            } else {
                el.style.display = 'none';
                return;
            }

            el.style.left = `${finalX}px`;
            el.style.top = `${finalY}px`;
            el.style.opacity = String(opacity);
        };

        const update = () => {

            for (const obj of markersWithConfig) {
                const markerConfig: ShowObjectiveMarker = obj.marker;
                const slots = markerSlots(markerConfig.target);
                // Only objectives listed (and incomplete) in the objectives panel get a marker.
                const points = engine.isBattleObjectiveActive(obj.id)
                    ? resolveObjectiveMarkerPoints(engine, markerConfig.target)
                    : [];
                for (let i = 0; i < slots; i++) {
                    const key = slotKey(obj.id, i);
                    const el = markerRefs.current.get(key);
                    if (!el) continue;
                    const arrow = arrowRefs.current.get(key);
                    if (arrow) arrow.style.display = 'none';
                    const point = points[i];
                    if (!point) {
                        el.style.display = 'none';
                        continue;
                    }
                    placeMarker(el, arrow ?? null, point, markerConfig.showOffscreen);
                }
            }

            rafId = requestAnimationFrame(update);
        };

        rafId = requestAnimationFrame(update);
        return () => cancelAnimationFrame(rafId);
    }, [engine, camera, markersWithConfig]);

    if (markersWithConfig.length === 0) return null;

    return (
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
            {markersWithConfig.flatMap((obj) =>
                Array.from({ length: markerSlots(obj.marker.target) }, (_, i) => slotKey(obj.id, i)),
            ).map((key) => (
                <div
                    key={key}
                    ref={(el) => {
                        markerRefs.current.set(key, el);
                    }}
                    className="absolute select-none"
                    style={{
                        display: 'none',
                        willChange: 'left, top, opacity',
                        color: MARKER_COLOR,
                        fontSize: '36px',
                        fontWeight: 900,
                        lineHeight: 1,
                        textShadow: '0 0 8px rgba(250, 204, 21, 0.9), 0 0 16px rgba(250, 204, 21, 0.5)',
                        fontFamily: 'sans-serif',
                    }}
                >
                    {/* The pulse animates opacity, so it must not share an element with the proximity fade. */}
                    <div className="animate-pulse">
                        !
                        <svg
                            ref={(svg) => {
                                arrowRefs.current.set(key, svg);
                            }}
                            width={ARROW_SIZE}
                            height={ARROW_SIZE}
                            viewBox="0 0 12 12"
                            className="absolute"
                            style={{
                                display: 'none',
                                filter: 'drop-shadow(0 0 4px rgba(250, 204, 21, 0.9))',
                            }}
                        >
                            {/* Points right (+x); rotated towards the target. */}
                            <polygon points="12,6 1,0.5 1,11.5" fill={MARKER_COLOR} />
                        </svg>
                    </div>
                </div>
            ))}
        </div>
    );
}
