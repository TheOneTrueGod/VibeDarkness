/** What the rune and the gear slot draw the same way: their colours, cost discs, and the badges on their corners. */
import React from 'react';
import { ALL_RESOURCE_DISPLAY_DEFS } from '../../../resources/resourceDisplayDefs';
import { formatRecoveryCountdown } from '../../recoveryTime';
import type { UseDiamondState } from '../abilityUseDiamondStates';
import { ComboLinkBadge } from '../ComboLinkBadge';
import { ResourceIcon } from '../resources/ResourceIcon';
import { RecoveryChargeRows } from './RecoveryChargeRows';
import { costDiscs, type SlotCost } from './costArc';
import type { AbilitySlotModel } from './slotTypes';

/** A use on a rune's edge or a gear slot's ring. */
export const USE_COLOR: Readonly<Record<UseDiamondState, string>> = {
    filled: '#f8fafc',
    empty: '#334155',
    goneAtRewind: '#f87171',
};
export const RECOVERING_COLOR = '#38bdf8';
const MISSING_COLOR = '#f87171';

/** Outline for the slot's state, or null for its plain edge. `glows` states also shine. */
export function toneOutline({ tone, isSpecial }: AbilitySlotModel): { color: string; glows: boolean } | null {
    switch (tone) {
        case 'selected':
            return { color: isSpecial ? '#22d3ee' : '#facc15', glows: true };
        case 'hovered':
            return { color: '#f8fafc', glows: false };
        case 'active':
            return { color: '#22c55e', glows: true };
        case 'disabled':
            return null;
        case 'idle':
            return isSpecial ? { color: '#0e7490', glows: false } : null;
    }
}

export function liftTransform({ tone, liftOnHover }: AbilitySlotModel, selectedPx: number, hoveredPx: number): string {
    const lift = !liftOnHover ? 0 : tone === 'selected' ? selectedPx : tone === 'hovered' ? hoveredPx : 0;
    return `translateY(${-lift}px)`;
}

const DISC_PX = 15;
/** Between the centres of two cost discs. */
const DISC_STEP_PX = 13;

const missingRing = (missing: boolean): React.CSSProperties | undefined =>
    missing ? { borderColor: MISSING_COLOR, boxShadow: `0 0 0 1px ${MISSING_COLOR}` } : undefined;

/** A whole cost as a number and its icon, e.g. "6x" and the Gravity icon. */
function CostPill({ cost: { resourceId, amount, missing } }: { cost: SlotCost }) {
    const def = ALL_RESOURCE_DISPLAY_DEFS.find((d) => d.id === resourceId);
    return (
        <span
            className="flex items-center gap-px rounded-full border bg-neutral-900 pl-1.5 text-[10px] font-bold leading-none tabular-nums"
            style={{ height: DISC_PX + 1, borderColor: def?.color, color: def?.color, ...missingRing(missing) }}
        >
            {amount}x
            <ResourceIcon resourceId={resourceId} size={DISC_PX - 1} bgClass="" style={{ borderColor: 'transparent' }} />
        </span>
    );
}

/**
 * The slot's cost: discs along its top edge from the right corner to the left, `arcRadiusPx` from its centre, or
 * pills in the top right corner once there are too many. A cost the hero cannot pay has a red ring.
 */
export function CompactCosts({ model, arcRadiusPx }: { model: AbilitySlotModel; arcRadiusPx: number }) {
    const discs = costDiscs(model.costs, arcRadiusPx, DISC_STEP_PX);
    if (!discs) {
        return (
            <div className="absolute -right-1 -top-0.5 z-10 flex flex-col items-end">
                {model.costs.map((cost) => <CostPill key={cost.resourceId} cost={cost} />)}
            </div>
        );
    }
    return (
        <div className="absolute left-1/2 top-1/2 z-10">
            {discs.map(({ resourceId, missing, x, y }, i) => (
                <ResourceIcon
                    key={i}
                    resourceId={resourceId}
                    size={DISC_PX}
                    className="absolute"
                    style={{ left: x - DISC_PX / 2, top: y - DISC_PX / 2, zIndex: discs.length - i, ...missingRing(missing) }}
                />
            ))}
        </div>
    );
}

const KEY_BADGE_ROOM_PX = 11;

/** The key badge on the top left corner, and the recovery charges there or, when something is in the way, just below. */
export function CompactCorner({ model }: { model: AbilitySlotModel }) {
    const { hotkeyLabel, chargeRows, comboLink, isOff } = model;
    return (
        <>
            {hotkeyLabel && (
                <kbd className="absolute -left-1.5 -top-1.5 z-20 min-w-[16px] rounded border border-gray-300 bg-black px-0.5 text-center font-sans text-[10px] font-bold leading-[14px] text-white">
                    {hotkeyLabel}
                </kbd>
            )}
            {chargeRows.length > 0 && (
                <div className={`absolute -left-0.5 z-10 ${isOff ? 'opacity-50' : ''}`} style={{ top: hotkeyLabel || comboLink ? KEY_BADGE_ROOM_PX : 0 }}>
                    <RecoveryChargeRows model={model} compact />
                </div>
            )}
        </>
    );
}

/** More cost than this reaches the middle of the top edge, where the combo badge goes. */
const COST_CLEAR_OF_MIDDLE = 2;

/** The combo badge, cut to its count, centred on the top edge, or left of the middle when the cost reaches it. */
export function CompactCombo({ model, topPx }: { model: AbilitySlotModel; topPx: number }) {
    if (!model.comboLink) return null;
    const costInTheWay = model.costs.reduce((sum, cost) => sum + cost.amount, 0) > COST_CLEAR_OF_MIDDLE;
    return (
        <div className={`absolute z-20 flex ${costInTheWay ? 'right-1/2' : 'left-1/2 -translate-x-1/2'}`} style={{ top: topPx }}>
            <ComboLinkBadge status={model.comboLink} short />
        </div>
    );
}

/** Seconds until the next use. Never dimmed: the wait matters most on a slot with no uses. */
export function RecoverySeconds({ model, bottomPx }: { model: AbilitySlotModel; bottomPx: number }) {
    if (!model.recovery) return null;
    return (
        <span
            className="absolute left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-black px-1 text-[10px] font-bold leading-[13px] tabular-nums text-sky-300"
            style={{ bottom: bottomPx }}
        >
            {formatRecoveryCountdown(model.recovery.secondsLeft)}s
        </span>
    );
}
