/** A weapon or item: a round slot, as on the Prepare screen, ringed by its uses, with its name or mode strip below. */
import React from 'react';
import { AbilityIconBox } from '../AbilityIconBox';
import { AbilityModeStrip } from '../AbilityModeStrip';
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
import { buildUseEdge, type OutlineSpan } from './runeEdge';
import { GEAR_LABEL_LINE_PX, GEAR_LABEL_MAX_LINES, GEAR_UNDER_GAP_PX } from './slotSizes';
import type { AbilitySlotModel, GearSlotLook, SlotFaceProps } from './slotTypes';

const RING_STROKE_PX = 4;
/** Share of the ring left open between two uses (16 degrees). */
const RING_GAP = 16 / 360;
const ART_SHARE = 0.6;

/** Arc of a circle with radius `r` around (`c`, `c`), clockwise from the top. */
function arcPath(r: number, c: number, { from, to }: OutlineSpan): string {
    const at = (share: number) => {
        const rad = share * 2 * Math.PI;
        return `${(c + r * Math.sin(rad)).toFixed(2)},${(c - r * Math.cos(rad)).toFixed(2)}`;
    };
    // A whole turn needs two halves: an arc with equal ends draws nothing.
    if (to - from >= 0.999) return `M${at(from)} A${r},${r} 0 1 1 ${at(from + 0.5)} A${r},${r} 0 1 1 ${at(from + 0.999)}`;
    return `M${at(from)} A${r},${r} 0 ${to - from > 0.5 ? 1 : 0} 1 ${at(to)}`;
}

function UseRing({ model, size }: { model: AbilitySlotModel; size: number }) {
    const { uses, usesDimmed, recovery } = model;
    const edge = buildUseEdge(uses, recovery?.fraction ?? null, RING_GAP);
    const arc = (span: OutlineSpan, color: string, key?: number) => (
        <path key={key} d={arcPath(size / 2 - 3, size / 2, span)} fill="none" stroke={color} strokeWidth={RING_STROKE_PX} strokeLinecap="round" />
    );
    return (
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute inset-0" role="img" aria-label={model.usesLabel}>
            <g className={usesDimmed ? 'opacity-50' : undefined}>{edge.stretches.map((s, i) => arc(s, USE_COLOR[s.state], i))}</g>
            {edge.recovering && arc(edge.recovering, RECOVERING_COLOR)}
        </svg>
    );
}

function outlineShadow(model: AbilitySlotModel): string | undefined {
    const outline = toneOutline(model);
    if (!outline) return undefined;
    // Softer than on a rune: the white use ring is right beside it.
    if (model.tone === 'hovered') return `0 0 0 2px ${outline.color}66`;
    return `0 0 0 2px ${outline.color}${outline.glows ? `, 0 0 14px ${outline.color}88` : ''}`;
}

export function GearFace({ model, faceRef, gear }: SlotFaceProps & { gear: GearSlotLook }) {
    const { ability, isOff, uses, modeStrip } = model;
    const { diameterPx: size, iconUrl, label, stripWidthPx = size } = gear;
    const artPx = size * ART_SHARE;
    return (
        <>
            <div
                ref={faceRef}
                data-classname="GearFace"
                className="pointer-events-none relative flex shrink-0 items-center justify-center rounded-full transition-transform duration-150"
                style={{
                    width: size,
                    height: size,
                    background: `radial-gradient(circle at 50% 40%, ${isOff ? '#1f2937, #0b1120' : '#33466b, #131c33'} 75%)`,
                    boxShadow: outlineShadow(model),
                    transform: liftTransform(model, 2, 2),
                }}
            >
                <UseRing model={model} size={size} />
                <div className={isOff || !uses.includes('filled') ? 'opacity-40 grayscale' : ''} style={{ width: artPx, height: artPx }}>
                    {iconUrl
                        ? <img src={iconUrl} alt="" className="h-full w-full object-contain" draggable={false} />
                        : <AbilityIconBox html={ability.image} className="h-full w-full" />}
                </div>
                <div className="absolute -right-1 -top-1 z-10"><CompactCosts model={model} /></div>
                <CompactCorner model={model} />
                <CompactCombo model={model} topPx={-5} />
                <RecoverySeconds model={model} bottomPx={-3} />
            </div>
            {modeStrip ? (
                <div style={{ width: stripWidthPx, marginLeft: (size - stripWidthPx) / 2, marginTop: GEAR_UNDER_GAP_PX }}>
                    <AbilityModeStrip {...modeStrip} compact />
                </div>
            ) : label && (
                <span
                    className={`overflow-hidden break-words text-center text-[11px] font-medium text-gray-200 ${isOff ? 'opacity-50' : ''}`}
                    style={{
                        width: size,
                        marginTop: GEAR_UNDER_GAP_PX,
                        lineHeight: `${GEAR_LABEL_LINE_PX}px`,
                        display: '-webkit-box',
                        WebkitBoxOrient: 'vertical',
                        WebkitLineClamp: GEAR_LABEL_MAX_LINES,
                    }}
                >
                    {label}
                </span>
            )}
        </>
    );
}
