/**
 * ComboLinkBadge - small card badge shown at a combo pause plane on each usable follow-up: "COMBO 0/1" when
 * picking it keeps the chain going, "FINISHER" when it ends the combo (see `comboFollowUpStatus`).
 *
 * A compact cousin of the ComboMeter badge: the same black border layer under a coloured inner layer and
 * black monospace text, but as a notched banner sized to sit in the gap between the card's icon and name.
 * `short` cuts it to its count ("0/1", "FIN") for the runes and gear slots, which are too narrow for the words.
 */

import React from 'react';
import {
    formatComboFollowUpStatus,
    type ComboFollowUpStatus,
} from '../../abilities/comboCancel/comboFollowUpStatus';

/** Notched banner ends (points left and right), so it reads as a label rather than a button. */
const BANNER_CLIP = 'polygon(0 50%, 7px 0, calc(100% - 7px) 0, 100% 50%, calc(100% - 7px) 100%, 7px 100%)';
const BANNER_BORDER_PX = 1.5;
/** Inner layer inset: the border on the flat edges, a little more on the notches so they keep a visible edge. */
const INNER_INSET = `${BANNER_BORDER_PX}px ${BANNER_BORDER_PX * 1.6}px`;

export interface ComboLinkBadgeProps {
    status: ComboFollowUpStatus;
    short?: boolean;
}

function shortText(status: ComboFollowUpStatus): string {
    return status.kind === 'finisher' ? 'FIN' : `${status.used}/${status.allowed ?? '∞'}`;
}

export function ComboLinkBadge({ status, short = false }: ComboLinkBadgeProps) {
    const text = short ? shortText(status) : formatComboFollowUpStatus(status);
    const finisher = status.kind === 'finisher';
    const label = finisher
        ? 'Finisher: the combo ends after this ability'
        : status.allowed === null
          ? `Combo: used ${status.used} times in this combo (no limit); the combo continues after this ability`
          : `Combo: used ${status.used} of ${status.allowed} times in this combo; the combo continues after this ability`;
    return (
        <div
            data-testid="combo-link-badge"
            data-combo-link={status.kind}
            className="pointer-events-none relative inline-flex"
            role="note"
            aria-label={label}
        >
            <div className="absolute inset-0 bg-black" style={{ clipPath: BANNER_CLIP }} aria-hidden="true" />
            <div
                className={`absolute ${finisher ? 'bg-orange-400' : 'bg-yellow-400'}`}
                style={{ inset: INNER_INSET, clipPath: BANNER_CLIP }}
                aria-hidden="true"
            />
            <span
                className={`relative whitespace-nowrap ${short ? 'px-1.5' : 'px-2.5'} font-mono text-[9px] font-extrabold leading-[14px] tracking-wider text-black`}
                aria-hidden="true"
            >
                {text}
            </span>
        </div>
    );
}
