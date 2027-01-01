/** Hex Rune: a power as a small rune whose edge is its uses. Its name is only in the tooltip. */
import React from 'react';
import { getAbilityTheme } from '../../../themes/abilityTheme';
import { AbilityIconBox } from '../AbilityIconBox';
import { AbilityModeStrip } from '../AbilityModeStrip';
import { RUNE_H_PX, RUNE_W_PX } from '../battleDock/battleDockLayout';
import {
    CompactCombo,
    CompactCorner,
    CompactCosts,
    liftTransform,
    RECOVERING_COLOR,
    RecoverySeconds,
    toneOutline,
    USE_COLOR,
} from './compactFaceParts';
import { buildUseEdge, runeHexPath, spanDash, type OutlineSpan } from './runeEdge';
import { COMPACT_MODE_STRIP_HEIGHT_PX } from './slotSizes';
import type { SlotFaceProps } from './slotTypes';

const BASE_COLOR = '#0b1120';
const OFF_COLOR = '#1f2937';
const TINT_OPACITY = 0.28;
const ART_PX = 44;
/** The use edge runs this far inside the rune, clear of the state's outline. */
const EDGE_INSET_PX = 5;
const EDGE_STROKE_PX = 3.5;
/** Clear share of each use's stretch, between it and the next. */
const EDGE_GAP = 0.14;
const SECONDS_BOTTOM_PX = 9;
/** High enough that the lower point still shows under the strip: with three uses, that point is the second one. */
const STRIP_BOTTOM_PX = 15;
/** How far the art moves up to clear most of the strip. */
const STRIP_ART_SHIFT_PX = 5;

/** The cost discs' centres: along the rune's two upper sides. */
const COST_ARC_RADIUS_PX = 33;

const OUTLINE_PATH = runeHexPath(1);
const EDGE_PATH = runeHexPath(EDGE_INSET_PX);

function EdgeStretch({ span, color }: { span: OutlineSpan; color: string }) {
    return <path d={EDGE_PATH} pathLength={1} fill="none" stroke={color} strokeWidth={EDGE_STROKE_PX} {...spanDash(span)} />;
}

export function RuneFace({ model, faceRef }: SlotFaceProps) {
    const { ability, uses, isOff, recovery, modeStrip } = model;
    const edge = buildUseEdge(uses, recovery?.fraction ?? null, EDGE_GAP / uses.length);
    const outline = toneOutline(model);
    const artClass = isOff ? 'opacity-40 grayscale' : uses.includes('filled') ? '' : 'opacity-50 grayscale';
    return (
        <div
            ref={faceRef}
            data-classname="RuneFace"
            className="pointer-events-none relative shrink-0 transition-transform duration-150"
            style={{ width: RUNE_W_PX, height: RUNE_H_PX, transform: liftTransform(model, 5, 3) }}
        >
            <svg
                width={RUNE_W_PX}
                height={RUNE_H_PX}
                className="absolute inset-0"
                style={outline?.glows ? { filter: `drop-shadow(0 0 5px ${outline.color}aa)` } : undefined}
                role="img"
                aria-label={model.usesLabel}
            >
                <g className={isOff ? 'opacity-50' : undefined}>
                    <path d={OUTLINE_PATH} fill={BASE_COLOR} stroke={BASE_COLOR} strokeWidth={2} strokeLinejoin="round" />
                    <path d={EDGE_PATH} fill={isOff ? OFF_COLOR : getAbilityTheme(ability.id).primary} fillOpacity={isOff ? 1 : TINT_OPACITY} />
                </g>
                <g className={model.usesDimmed ? 'opacity-50' : undefined}>
                    {edge.stretches.map((stretch, i) => <EdgeStretch key={i} span={stretch} color={USE_COLOR[stretch.state]} />)}
                </g>
                {edge.recovering && <EdgeStretch span={edge.recovering} color={RECOVERING_COLOR} />}
                {outline && <path d={OUTLINE_PATH} fill="none" stroke={outline.color} strokeWidth={2} strokeLinejoin="round" />}
            </svg>
            <div className="absolute inset-0 flex items-center justify-center" style={modeStrip ? { top: -2 * STRIP_ART_SHIFT_PX } : undefined}>
                <div className={artClass} style={{ width: ART_PX, height: ART_PX }}>
                    <AbilityIconBox html={ability.image} className="h-full w-full" />
                </div>
            </div>
            <CompactCosts model={model} arcRadiusPx={COST_ARC_RADIUS_PX} />
            <CompactCorner model={model} />
            <CompactCombo model={model} topPx={0} />
            <RecoverySeconds model={model} bottomPx={modeStrip ? STRIP_BOTTOM_PX + COMPACT_MODE_STRIP_HEIGHT_PX + 1 : SECONDS_BOTTOM_PX} />
            {modeStrip && (
                <div className="absolute inset-x-0 z-10" style={{ bottom: STRIP_BOTTOM_PX }}>
                    <AbilityModeStrip {...modeStrip} compact />
                </div>
            )}
        </div>
    );
}
