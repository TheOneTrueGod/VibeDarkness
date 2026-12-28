import React from 'react';
import { formatRecoveryCountdown } from '../../recoveryTime';
import type { UseDiamondState } from '../abilityUseDiamondStates';
import {
    ABILITY_USE_DIAMOND_GAP_PX,
    ABILITY_USE_DIAMOND_SIZE_PX,
    ABILITY_USE_RECOVERING_SIZE_PX,
    abilityUseDiamondSizePx,
} from '../battleUiSlots/battleBottomBarLayout';
import { ABILITY_SLOT_WIDTH_PX } from './slotSizes';
import type { AbilitySlotModel } from './slotTypes';

/** `border-2` on the card. Use diamonds are centered on this stroke. */
const ABILITY_SLOT_BORDER_PX = 2;
/** Outline of a use that exists now but not at the rewind target a click would cause. */
const USE_DIAMOND_GONE_AT_REWIND_COLOR = '#f87171';
/** Sweep behind the countdown on the use being recovered. */
const USE_RECOVERING_COLOR = '#0284c7';
/** Recovery circle radius in its 16 x 16 view box. */
const USE_CIRCLE_RADIUS = 7.4;

/**
 * Use pips along the card's bottom edge, left to right (see `getUseDiamondStates`). Uses a rewind removes are
 * hollow with a red outline, and the first empty pip shows the use being recovered.
 */
export function CardUseDiamonds({ model: { uses, usesLabel, usesDimmed, recovery } }: { model: AbilitySlotModel }) {
    const size = abilityUseDiamondSizePx(uses.length, ABILITY_SLOT_WIDTH_PX);
    const recoveringIndex = recovery ? uses.indexOf('empty') : -1;
    return (
        <div
            data-classname="AbilityUseDiamonds"
            className="pointer-events-none absolute bottom-0 left-1/2 z-20 flex items-center"
            style={{
                gap: ABILITY_USE_DIAMOND_GAP_PX,
                transform: `translate(-50%, calc(50% + ${ABILITY_SLOT_BORDER_PX / 2}px))`,
            }}
            role="img"
            aria-label={usesLabel}
        >
            {uses.map((state, index) => (
                recovery && index === recoveringIndex
                    ? <RecoveringUseCircle key={index} {...recovery} />
                    : <UseDiamond key={index} state={state} size={size} dimmed={usesDimmed} />
            ))}
        </div>
    );
}

/** Sector of the recovery circle, clockwise from the top, in a 16 x 16 view box. */
function clockSweepPath(fraction: number): string {
    const radius = USE_CIRCLE_RADIUS;
    // A full turn has the same start and end point and would draw nothing.
    const angle = Math.min(0.9999, Math.max(0, fraction)) * Math.PI * 2;
    const x = 8 + radius * Math.sin(angle);
    const y = 8 - radius * Math.cos(angle);
    return `M8,8 L8,${8 - radius} A${radius},${radius} 0 ${angle > Math.PI ? 1 : 0} 1 ${x.toFixed(3)},${y.toFixed(3)} Z`;
}

/**
 * The use being recovered: a circle that fills like a clock hand, with the seconds left on top. It is a little
 * larger than the diamonds so the number is readable. Never dimmed: the wait matters most on a card with no uses.
 */
function RecoveringUseCircle({ fraction, secondsLeft }: { fraction: number; secondsLeft: number }) {
    const drawn = ABILITY_USE_RECOVERING_SIZE_PX;
    return (
        <div
            data-classname="RecoveringUseCircle"
            className="relative shrink-0"
            style={{
                width: drawn,
                height: drawn,
                // Its extra height stays out of the row, so the diamonds keep their place on the card edge.
                margin: `${(ABILITY_USE_DIAMOND_SIZE_PX - drawn) / 2}px 0`,
                // Keep its bottom level with a full-size pip, so the hand row does not clip it.
                top: (ABILITY_USE_DIAMOND_SIZE_PX - drawn) / 2,
            }}
        >
            <svg width={drawn} height={drawn} viewBox="0 0 16 16" aria-hidden>
                <circle cx={8} cy={8} r={USE_CIRCLE_RADIUS} fill="#000000" />
                <path d={clockSweepPath(fraction)} fill={USE_RECOVERING_COLOR} />
                <circle cx={8} cy={8} r={USE_CIRCLE_RADIUS} fill="none" stroke="#ffffff" strokeWidth={0.9} />
            </svg>
            <span
                className="absolute inset-0 flex items-center justify-center text-[11px] font-bold leading-none tabular-nums text-white"
                style={{ textShadow: '0 0 2px #000, 0 0 2px #000, 0 0 3px #000' }}
            >
                {formatRecoveryCountdown(secondsLeft)}
            </span>
        </div>
    );
}

function UseDiamond({ state, size, dimmed }: { state: UseDiamondState; size: number; dimmed: boolean }) {
    const goneAtRewind = state === 'goneAtRewind';
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 16 16"
            className={dimmed ? 'opacity-50' : undefined}
            aria-hidden
        >
            <polygon
                points="8,1.2 14.8,8 8,14.8 1.2,8"
                fill={state === 'filled' ? '#ffffff' : '#000000'}
                stroke={goneAtRewind ? USE_DIAMOND_GONE_AT_REWIND_COLOR : '#ffffff'}
                strokeWidth={goneAtRewind ? 2 : 1.2}
                strokeLinejoin="miter"
            />
        </svg>
    );
}
