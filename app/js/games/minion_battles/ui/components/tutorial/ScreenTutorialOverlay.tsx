/**
 * Tutorial step panel and pointer for screens outside battle (`screen` trigger tutorials). Points only at DOM
 * targets (`hudAnchor`, `abilityCard` anchors). The panel sits just above its target, or below it when there
 * is no room above, and follows it every frame without re-rendering React. The page stays usable underneath.
 */
import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { formatTutorialStepText, type ActiveTutorial } from '../../../tutorials/tutorialLogic';
import type { TutorialPointerTarget } from '../../../tutorials/tutorialTypes';
import { abilityCardHudAnchorId, getHudAnchorRect } from '../hudAnchors';
import {
    placeTutorialPointer,
    TUTORIAL_ARROW_CLEARANCE_PX,
    TUTORIAL_PANEL_CLASS,
    tutorialDomBox,
    TutorialPanelContent,
    TutorialPointer,
    type TutorialPointerBox,
} from './TutorialPanelParts';

interface ScreenTutorialOverlayProps {
    tutorial: ActiveTutorial;
    onNext: () => void;
    onSkip: () => void;
}

const PANEL_WIDTH_PX = 380;
const VIEWPORT_MARGIN_PX = 8;
const PANEL_TARGET_GAP_PX = 6;
const PANEL_TOP_NO_TARGET_PX = 72;

function resolveDomPointer(target: TutorialPointerTarget): TutorialPointerBox | null {
    switch (target.type) {
        case 'hudAnchor':
            return tutorialDomBox(getHudAnchorRect(target.anchorId));
        case 'abilityCard':
            for (const id of target.abilityIds) {
                const box = tutorialDomBox(getHudAnchorRect(abilityCardHudAnchorId(id)));
                if (box) return box;
            }
            return null;
        default:
            // World targets (units, tiles) only exist in battle.
            return null;
    }
}

/** Place the panel near `box`: centred on it, above it when it fits, otherwise below. */
function placePanel(panel: HTMLDivElement, box: TutorialPointerBox | null): void {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(PANEL_WIDTH_PX, vw - VIEWPORT_MARGIN_PX * 2);
    panel.style.width = `${width}px`;
    const height = panel.offsetHeight;
    if (!box) {
        panel.style.left = `${(vw - width) / 2}px`;
        panel.style.top = `${PANEL_TOP_NO_TARGET_PX}px`;
        return;
    }
    const centred = box.left + box.width / 2 - width / 2;
    panel.style.left = `${Math.max(VIEWPORT_MARGIN_PX, Math.min(centred, vw - width - VIEWPORT_MARGIN_PX))}px`;
    const above = box.top - TUTORIAL_ARROW_CLEARANCE_PX - PANEL_TARGET_GAP_PX - height;
    const below = box.top + box.height + PANEL_TARGET_GAP_PX;
    const top = above >= VIEWPORT_MARGIN_PX ? above : Math.min(below, vh - height - VIEWPORT_MARGIN_PX);
    panel.style.top = `${top}px`;
}

export default function ScreenTutorialOverlay({ tutorial, onNext, onSkip }: ScreenTutorialOverlayProps) {
    const stepDef = tutorial.def.steps[tutorial.step];
    const pointAt = stepDef?.pointAt;
    const panelRef = useRef<HTMLDivElement>(null);
    const ringRef = useRef<HTMLDivElement>(null);
    const arrowRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        let raf = 0;
        const update = () => {
            const box = pointAt ? resolveDomPointer(pointAt) : null;
            if (panelRef.current) placePanel(panelRef.current, box);
            placeTutorialPointer(ringRef.current, arrowRef.current, box);
            raf = requestAnimationFrame(update);
        };
        raf = requestAnimationFrame(update);
        return () => cancelAnimationFrame(raf);
    }, [pointAt]);

    if (!stepDef) return null;

    return createPortal(
        <div className="pointer-events-none fixed inset-0 z-40" data-testid="screen-tutorial">
            <TutorialPointer ringRef={ringRef} arrowRef={arrowRef} />
            <div
                ref={panelRef}
                role="dialog"
                aria-label={tutorial.def.title}
                className={TUTORIAL_PANEL_CLASS}
                style={{ width: PANEL_WIDTH_PX }}
            >
                <TutorialPanelContent
                    tutorial={tutorial}
                    text={formatTutorialStepText(stepDef.text, null)}
                    onNext={onNext}
                    onSkip={onSkip}
                />
            </div>
        </div>,
        document.body,
    );
}
