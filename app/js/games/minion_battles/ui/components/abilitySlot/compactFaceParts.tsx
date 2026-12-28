/** What the rune and the gear slot draw the same way: their colours, cost discs, and the badges on their corners. */
import React from 'react';
import { ALL_RESOURCE_DISPLAY_DEFS } from '../../../resources/resourceDisplayDefs';
import { formatRecoveryCountdown } from '../../recoveryTime';
import type { UseDiamondState } from '../abilityUseDiamondStates';
import { ComboLinkBadge } from '../ComboLinkBadge';
import { ResourceIcon } from '../resources/ResourceIcon';
import { RecoveryChargeRows } from './RecoveryChargeRows';
import { costRows, type CostChip } from './costRows';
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
const DISC_OVERLAP_PX = 5;
/** Rows after the first move in from the edge, so the uses on it stay in sight. */
const WRAPPED_ROW_INSET_PX = 8;

function CostChipView({ chip, overlaps, zIndex }: { chip: CostChip; overlaps: boolean; zIndex: number }) {
    const ring = chip.missing ? { borderColor: MISSING_COLOR, boxShadow: `0 0 0 1px ${MISSING_COLOR}` } : undefined;
    if (chip.amount === undefined) {
        return <ResourceIcon resourceId={chip.resourceId} size={DISC_PX} style={{ marginLeft: overlaps ? -DISC_OVERLAP_PX : 0, zIndex, ...ring }} />;
    }
    const def = ALL_RESOURCE_DISPLAY_DEFS.find((d) => d.id === chip.resourceId);
    return (
        <span
            className="flex items-center gap-px rounded-full border bg-neutral-900 pl-1 text-[10px] font-bold leading-none tabular-nums"
            style={{ height: DISC_PX, borderColor: def?.color, color: def?.color, ...ring }}
        >
            {chip.amount}
            <ResourceIcon resourceId={chip.resourceId} size={DISC_PX - 2} style={{ borderColor: 'transparent' }} />
        </span>
    );
}

/** Cost discs for the top right corner, wrapping down toward the middle. A cost the hero cannot pay has a red ring. */
export function CompactCosts({ model }: { model: AbilitySlotModel }) {
    return (
        <div className="flex flex-col items-end">
            {costRows(model.costs).map((row, r) => (
                <div key={r} className="flex" style={r === 0 ? undefined : { marginTop: -DISC_OVERLAP_PX, marginRight: WRAPPED_ROW_INSET_PX }}>
                    {row.map((chip, i) => (
                        <CostChipView key={i} chip={chip} overlaps={i > 0 && row[i - 1]!.resourceId === chip.resourceId} zIndex={row.length - i} />
                    ))}
                </div>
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

/** The combo badge, cut to its count, centred on the top edge. */
export function CompactCombo({ model, topPx }: { model: AbilitySlotModel; topPx: number }) {
    if (!model.comboLink) return null;
    return (
        <div className="absolute left-1/2 z-20 flex -translate-x-1/2" style={{ top: topPx }}>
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
