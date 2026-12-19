/**
 * TeammateStatusChips - one small chip per teammate at a pause, drawn beside the turn plaque:
 * "Planning Swing Bat…", "Previewing Swing Bat…", "Locked in ✓" or "Thinking · 12 s".
 * A hint only; models come from `computeTeammateStatusChips` (order rows stay the truth).
 */

import React from 'react';
import type { TeammateChipKind, TeammateStatusChip } from '../pages/battlePhase/turnIndicatorState';

const CHIP_TONE: Record<TeammateChipKind, { chip: string; dot: string; pulse: boolean }> = {
    planning: { chip: 'border-amber-400/60 text-amber-200', dot: 'bg-amber-300', pulse: true },
    previewing: { chip: 'border-sky-400/60 text-sky-200', dot: 'bg-sky-300', pulse: true },
    locked_in: { chip: 'border-emerald-500/70 text-emerald-200', dot: 'bg-emerald-400', pulse: false },
    thinking: { chip: 'border-dark-600 text-gray-300', dot: 'bg-gray-400', pulse: true },
};

const CHIP_TITLE: Record<TeammateChipKind, string> = {
    planning: 'Picking targets for this ability',
    previewing: 'Watching a preview of this ability before committing',
    locked_in: 'Order committed for this pause',
    thinking: 'Has not picked an ability yet (time since this pause started)',
};

export default function TeammateStatusChips({ chips }: { chips: readonly TeammateStatusChip[] }) {
    if (chips.length === 0) return null;
    return (
        <div className="flex max-w-full flex-wrap-reverse items-center justify-end gap-1" aria-label="Teammate status">
            {chips.map((chip) => {
                const tone = CHIP_TONE[chip.kind];
                return (
                    <div
                        key={chip.playerId}
                        role="status"
                        data-chip-kind={chip.kind}
                        title={`${chip.playerName}: ${chip.label} (${CHIP_TITLE[chip.kind]})`}
                        className={`flex h-6 max-w-full items-center gap-1 overflow-hidden rounded-full border bg-dark-900/90 px-1.5 text-[11px] leading-none shadow-sm ${tone.chip}`}
                    >
                        <span
                            className={`h-1.5 w-1.5 flex-none rounded-full ${tone.dot} ${tone.pulse ? 'animate-pulse' : ''}`}
                            aria-hidden="true"
                        />
                        <span className="flex-none font-semibold text-gray-100">{chip.playerName}</span>
                        <span className="min-w-0 truncate tracking-tight">{chip.label}</span>
                    </div>
                );
            })}
        </div>
    );
}
