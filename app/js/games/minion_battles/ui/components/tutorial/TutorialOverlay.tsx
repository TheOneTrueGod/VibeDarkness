/**
 * Tutorial step panel plus a pulsing pointer at the step's target (a unit, special tile or HUD element).
 * Portaled to `document.body` with fixed positioning so one overlay can point at the canvas and the card
 * hand; positions follow the camera every frame without re-rendering React.
 */
import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { GameEngine } from '../../../game/GameEngine';
import type { Camera } from '../../../game/Camera';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import type { TutorialPointerTarget } from '../../../tutorials/tutorialTypes';
import { formatTutorialStepText, type ActiveTutorial } from '../../../tutorials/tutorialLogic';
import { findTutorialUnit, tutorialUnitView } from '../../../tutorials/tutorialUnits';
import { handAbilityIdsCosting } from '../../../tutorials/tutorialHand';
import { abilityCardHudAnchorId, getHudAnchorRect } from '../hudAnchors';
import {
    placeTutorialPointer,
    TUTORIAL_PANEL_CLASS,
    TUTORIAL_RING_PADDING_PX,
    tutorialDomBox,
    TutorialPanelContent,
    TutorialPointer,
    type TutorialPointerBox,
} from './TutorialPanelParts';

interface TutorialOverlayProps {
    tutorial: ActiveTutorial;
    engine: GameEngine;
    camera: Camera;
    /** The element the battle canvas fills; world targets are offset by its page position. */
    canvasAreaRef: React.RefObject<HTMLElement | null>;
    onNext: () => void;
    onSkip: () => void;
}

const MIN_WORLD_RING_PX = 36;
const PANEL_WIDTH_PX = 380;
const PANEL_TOP_OFFSET_PX = 56;
const PANEL_TARGET_GAP_PX = 14;
/** Gap between a bottom-placed panel and the battle display's edges. */
const PANEL_EDGE_GAP_PX = 14;

function nearestTo<T extends { x: number; y: number }>(items: T[], from: { x: number; y: number } | undefined): T | undefined {
    if (!from) return items[0];
    let best: T | undefined;
    let bestDistSq = Infinity;
    for (const item of items) {
        const distSq = (item.x - from.x) ** 2 + (item.y - from.y) ** 2;
        if (distSq < bestDistSq) {
            bestDistSq = distSq;
            best = item;
        }
    }
    return best;
}

/** Resolve a pointer target to a page-space box this frame (null when missing or off screen). */
function resolvePointer(
    target: TutorialPointerTarget,
    engine: GameEngine,
    camera: Camera,
    canvasRect: DOMRect | null,
): TutorialPointerBox | null {
    const worldBox = (x: number, y: number, radius: number): TutorialPointerBox | null => {
        if (!canvasRect) return null;
        const s = camera.worldToScreen(x, y);
        if (s.x < 0 || s.y < 0 || s.x > canvasRect.width || s.y > canvasRect.height) return null;
        const size = Math.max(MIN_WORLD_RING_PX, (radius * 2 + TUTORIAL_RING_PADDING_PX * 2) * camera.zoom);
        return {
            left: canvasRect.left + s.x - size / 2,
            top: canvasRect.top + s.y - size / 2,
            width: size,
            height: size,
            round: true,
        };
    };
    const local = engine.getLocalPlayerUnit();
    switch (target.type) {
        case 'unit': {
            const unit = findTutorialUnit(engine, target, camera);
            return unit ? worldBox(unit.x, unit.y, unit.radius) : null;
        }
        case 'specialTile': {
            const tiles = engine.specialTiles
                .filter((t) => t.defId === target.defId)
                .filter((t) => !target.cell || (t.col === target.cell.col && t.row === target.cell.row))
                .map((t) => ({ x: (t.col + 0.5) * CELL_SIZE, y: (t.row + 0.5) * CELL_SIZE }));
            const tile = nearestTo(tiles, local);
            return tile ? worldBox(tile.x, tile.y, CELL_SIZE / 2) : null;
        }
        case 'abilityCard':
        case 'abilityCardCosting': {
            const ids = target.type === 'abilityCard' ? target.abilityIds : handAbilityIdsCosting(engine, target.resourceId);
            for (const id of ids) {
                const box = tutorialDomBox(getHudAnchorRect(abilityCardHudAnchorId(id)));
                if (box) return box;
            }
            return null;
        }
        case 'hudAnchor':
            return tutorialDomBox(getHudAnchorRect(target.anchorId));
    }
}

export default function TutorialOverlay({ tutorial, engine, camera, canvasAreaRef, onNext, onSkip }: TutorialOverlayProps) {
    const { def, step } = tutorial;
    const stepDef = def.steps[step];
    const pointAt = stepDef?.pointAt;
    const panelPosition = stepDef?.panelPosition ?? 'top';
    const panelRef = useRef<HTMLDivElement>(null);
    const ringRef = useRef<HTMLDivElement>(null);
    const arrowRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        let raf = 0;
        const update = () => {
            const canvasRect = canvasAreaRef.current?.getBoundingClientRect() ?? null;
            const panel = panelRef.current;
            if (panel && canvasRect) {
                const width = Math.min(PANEL_WIDTH_PX, canvasRect.width - 16);
                panel.style.width = `${width}px`;
                if (panelPosition === 'top') {
                    panel.style.left = `${canvasRect.left + (canvasRect.width - width) / 2}px`;
                    panel.style.top = `${canvasRect.top + PANEL_TOP_OFFSET_PX}px`;
                } else {
                    panel.style.left =
                        panelPosition === 'bottomLeft'
                            ? `${canvasRect.left + PANEL_EDGE_GAP_PX}px`
                            : `${canvasRect.left + (canvasRect.width - width) / 2}px`;
                    panel.style.top = `${canvasRect.bottom - panel.offsetHeight - PANEL_EDGE_GAP_PX}px`;
                }
            }
            const box = pointAt ? resolvePointer(pointAt, engine, camera, canvasRect) : null;
            if (panel && canvasRect && box && panelPosition === 'top') {
                // Keep the panel off the thing it points at: drop it below the target when they would overlap.
                const panelTop = canvasRect.top + PANEL_TOP_OFFSET_PX;
                const panelBottom = panelTop + panel.offsetHeight;
                const boxBottom = box.top + box.height;
                if (box.top < panelBottom && boxBottom > panelTop) {
                    panel.style.top = `${boxBottom + PANEL_TARGET_GAP_PX}px`;
                }
            }
            placeTutorialPointer(ringRef.current, arrowRef.current, box);
            raf = requestAnimationFrame(update);
        };
        raf = requestAnimationFrame(update);
        return () => cancelAnimationFrame(raf);
    }, [pointAt, panelPosition, engine, camera, canvasAreaRef]);

    if (!stepDef) return null;
    const pointedUnit = pointAt?.type === 'unit' ? findTutorialUnit(engine, pointAt, camera) : undefined;
    const stepText = formatTutorialStepText(
        stepDef.text,
        pointedUnit ? tutorialUnitView(pointedUnit, engine.getLocalPlayerUnit()?.teamId ?? 'player', engine.gameTime) : null,
    );

    return createPortal(
        <div className="pointer-events-none fixed inset-0 z-40" data-testid="battle-tutorial">
            <TutorialPointer ringRef={ringRef} arrowRef={arrowRef} />
            <div
                ref={panelRef}
                role="dialog"
                aria-label={def.title}
                className={TUTORIAL_PANEL_CLASS}
                style={{ width: PANEL_WIDTH_PX }}
            >
                <TutorialPanelContent tutorial={tutorial} text={stepText} onNext={onNext} onSkip={onSkip} />
            </div>
        </div>,
        document.body,
    );
}
