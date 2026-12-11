/**
 * Words Minimal and Very Low ability tooltips say instead of a damage figure or another strength
 * (`{*n}`, a heal, a shield's value). Counts, durations, and resources stay digits.
 *
 * Unit sizes (`UNIT_SIZE_MAP` in `game/units/unit_defs/unitConstants.ts`) name radii, not amounts dealt,
 * so these words are their own table. Each word stands for its value. A shown number uses the nearest
 * word; when it sits exactly halfway between two, it uses the greater one.
 * The steps widen as the amounts grow (1, 2, 4, 6, then 12, 20, 32, 50).
 */

import { parseTooltipLine, type TooltipLineSegment } from './tooltipLineSegments';

/** Word → the amount it stands for, lowest first. */
export const TOOLTIP_MAGNITUDE_WORDS = {
    Negligible: 1,
    Tiny: 2,
    Small: 4,
    Medium: 6,
    Large: 12,
    Huge: 20,
    Massive: 32,
    Colossal: 50,
} as const;

export type TooltipMagnitudeWord = keyof typeof TOOLTIP_MAGNITUDE_WORDS;

const MAGNITUDE_ENTRIES = (Object.entries(TOOLTIP_MAGNITUDE_WORDS) as [TooltipMagnitudeWord, number][])
    .sort((a, b) => a[1] - b[1]);

/** The table word nearest to `n` (sign is ignored; an exact tie takes the greater amount). */
export function describeTooltipMagnitude(n: number): TooltipMagnitudeWord {
    const amount = Math.abs(n);
    let best: TooltipMagnitudeWord = MAGNITUDE_ENTRIES[0][0];
    let bestDist = Infinity;
    let bestValue = -Infinity;
    for (const [word, value] of MAGNITUDE_ENTRIES) {
        const dist = Math.abs(amount - value);
        if (dist < bestDist || (dist === bestDist && value > bestValue)) {
            best = word;
            bestDist = dist;
            bestValue = value;
        }
    }
    return best;
}

const NUMBER_TEXT = /^-?\d+(?:\.\d+)?$/;
/** The figure is damage when the words before the next number include "damage" ("{6} damage", "{6} more damage"). */
const DAMAGE_WORD = /\bdamage\b/i;

function isStrengthSegment(seg: { text: string; dynamic?: boolean; magnitude?: boolean }, nextText: string | undefined): boolean {
    if (!NUMBER_TEXT.test(seg.text.trim())) return false;
    if (seg.magnitude) return true;
    if (!seg.dynamic) return false;
    return DAMAGE_WORD.test((nextText ?? '').trimStart());
}

/** Says a word for each damage figure and each `{*n}` strength. Other numbers stay. */
export function verbalizeTooltipSegments<T extends { text: string; dynamic?: boolean; magnitude?: boolean }>(
    lines: readonly (readonly T[])[],
): T[][] {
    return lines.map((row) => row.map((seg, i) => {
        if (!isStrengthSegment(seg, row[i + 1]?.text)) return seg;
        return { ...seg, text: describeTooltipMagnitude(Number(seg.text)), magnitude: false };
    }));
}

/** Same replacement for one legacy tooltip line (`{8} damage` → `{Medium} damage`, `{5} hits` stays). */
export function verbalizeTooltipNumbers(text: string): string {
    const [row] = verbalizeTooltipSegments([parseTooltipLine(text)]);
    return (row ?? []).map((seg: TooltipLineSegment) => {
        if (!seg.dynamic) return seg.text;
        if (seg.color) return `{${seg.text}:${seg.color}}`;
        return `{${seg.text}}`;
    }).join('');
}
