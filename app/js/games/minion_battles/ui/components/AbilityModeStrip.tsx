/**
 * AbilityModeStrip - always-visible row of per-cast mode buttons: directly under a hand card, or `compact` on a
 * rune's lower edge and under a gear slot.
 *
 * Equal-width segments fill the parent width (works for 2-3 modes in a 108px card). Compact segments share it by
 * the length of their labels instead, and have no borders, so "Charged / Basic" fits a 54px slot. Clicks never
 * bubble to the card so choosing a mode does not select the ability. Renders nothing for fewer than
 * two modes. Every mode stays selectable; a mode that can't be cast now only says why in its tooltip
 * (the card itself shows disabled when that mode is picked).
 */

import React from 'react';
import { TestIds } from '../../../../testing/testIds';
import { COMPACT_MODE_STRIP_HEIGHT_PX } from './abilitySlot/slotSizes';
import { ABILITY_MODE_STRIP_HEIGHT_PX } from './battleUiSlots/battleBottomBarLayout';

export interface AbilityModeStripProps {
    modes: readonly string[];
    currentMode: string | undefined;
    /** Mode id → short label (falls back to the raw mode id). */
    labels?: Readonly<Record<string, string>>;
    /** Mode id → one-sentence description used as the segment tooltip. */
    descriptions?: Readonly<Record<string, string>>;
    /** Mode id → why that mode can't be cast right now, added to its tooltip. The segment looks and works as normal. */
    unavailableReasons?: Readonly<Record<string, string>>;
    onSelectMode: (mode: string) => void;
    /** False when it is not the player's turn: still shown, but dimmed and inert. */
    interactive: boolean;
    /** Distinguishes strips of different cards in tests (e.g. the slot ability id). */
    testIdSuffix?: string;
    /** The small form: 14px tall with 9px text, on a solid ground because it can lie over art. */
    compact?: boolean;
}

function segmentClass(selected: boolean, interactive: boolean): string {
    return `pointer-events-auto min-w-0 flex-1 truncate rounded border px-0.5 text-[10px] font-semibold leading-none transition-colors ${
        selected
            ? 'border-violet-400 bg-violet-700/80 text-white'
            : 'border-violet-400/30 bg-violet-950/70 text-violet-300/70'
    } ${
        interactive
            ? `cursor-pointer ${selected ? '' : 'hover:border-violet-300 hover:bg-violet-900/80 hover:text-violet-100'}`
            : 'cursor-not-allowed'
    }`;
}

function compactSegmentClass(selected: boolean, interactive: boolean): string {
    return `pointer-events-auto min-w-0 flex-auto overflow-hidden whitespace-nowrap text-[9px] font-semibold leading-none tracking-tight transition-colors ${
        selected ? 'bg-violet-700 text-white' : 'bg-violet-950 text-violet-300'
    } ${
        interactive
            ? `cursor-pointer ${selected ? '' : 'hover:bg-violet-900 hover:text-violet-100'}`
            : 'cursor-not-allowed opacity-50'
    }`;
}

export function AbilityModeStrip({
    modes,
    currentMode,
    labels,
    descriptions,
    unavailableReasons,
    onSelectMode,
    interactive,
    testIdSuffix,
    compact = false,
}: AbilityModeStripProps) {
    const swallow = (e: React.SyntheticEvent) => {
        e.stopPropagation();
        e.preventDefault();
    };
    const baseTestId = testIdSuffix
        ? `${TestIds.battleAbilityModeStrip}-${testIdSuffix}`
        : TestIds.battleAbilityModeStrip;

    // Fewer than 2 available modes: nothing to toggle.
    if (modes.length < 2) return null;

    return (
        <div
            role="group"
            aria-label="Ability mode"
            data-testid={baseTestId}
            className={compact
                ? 'pointer-events-auto flex w-full items-stretch gap-px overflow-hidden rounded-[4px] bg-[#0b1120] outline outline-1 outline-violet-400/60'
                : `flex w-full items-stretch gap-0.5 ${interactive ? '' : 'opacity-50'}`}
            style={{ height: compact ? COMPACT_MODE_STRIP_HEIGHT_PX : ABILITY_MODE_STRIP_HEIGHT_PX }}
            onClick={(e) => e.stopPropagation()}
        >
            {modes.map((mode) => {
                const label = labels?.[mode] ?? mode;
                const description = descriptions?.[mode];
                const reason = unavailableReasons?.[mode];
                const baseTitle = description ? `${label}: ${description}` : label;
                const title = reason ? `${baseTitle} (${reason})` : baseTitle;
                const selected = currentMode === mode;
                return (
                    <button
                        key={mode}
                        type="button"
                        data-testid={`${baseTestId}-${mode}`}
                        data-unavailable-reason={reason}
                        title={title}
                        aria-label={title}
                        aria-pressed={selected}
                        disabled={!interactive}
                        onClick={(e) => {
                            swallow(e);
                            if (interactive) onSelectMode(mode);
                        }}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                                swallow(e);
                                if (interactive) onSelectMode(mode);
                            }
                        }}
                        className={compact ? compactSegmentClass(selected, interactive) : segmentClass(selected, interactive)}
                    >
                        {label}
                    </button>
                );
            })}
        </div>
    );
}

export default AbilityModeStrip;
