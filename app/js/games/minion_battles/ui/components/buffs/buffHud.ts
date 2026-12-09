/**
 * Which buffs appear on the battle HUD, and how their remaining time is written.
 * A buff shows up only when it has a presentation here. The slow (a time-dilation
 * debuff) is the first: a clock on the aura colour, red border from its polarity.
 */

import type { Buff } from '../../../buffs/Buff';
import type { BuffHudDef } from '../../../buffs/buffHudDef';
import { numberToCssHex } from '../../../themes/colorUtils';

/** Remaining time above this many seconds is shown as a whole number. At or below, to a tenth. */
export const BUFF_DURATION_WHOLE_SECONDS_ABOVE = 2;

/** Outer diameter of the small circular icon, including its border. */
export const BUFF_ICON_SIZE_PX = 28;

/** Gap between icons when the row has room for them. */
export const BUFF_ICON_GAP_PX = 2;

/**
 * How much of each icon stays visible when the row is narrower than the icons.
 * The rest of the icon tucks under its neighbour.
 */
export const BUFF_ICON_MIN_VISIBLE_PX = 10;

/**
 * A fill brighter than this (Rec. 601 luma) gets a dark icon. Darker fills get a light icon.
 */
export const BUFF_ICON_LIGHT_FILL_LUMINANCE = 0.55;

const LUMA_R = 0.299;
const LUMA_G = 0.587;
const LUMA_B = 0.114;

export type BuffHudPolarity = 'buff' | 'debuff';

export type BuffHudIconId = 'clock' | 'shield';

/** Light or dark foreground, chosen so the icon reads on {@link BuffHudIconModel.backgroundColor}. */
export type BuffHudForeground = 'light' | 'dark';

export interface BuffHudIconModel {
    /** Stable key: buff type plus whatever distinguishes stacked copies (a source id). */
    key: string;
    polarity: BuffHudPolarity;
    /** CSS hex fill. */
    backgroundColor: string;
    icon: BuffHudIconId;
    /** Seconds still left. The icon formats this; it is not the display string. */
    remainingSeconds: number;
    /** Short name for the accessible label, e.g. "Slowed". */
    label: string;
    /** Tooltip body, from the buff's HUD def. */
    description: string;
    foreground: BuffHudForeground;
    /** Shown in place of the time left when set (e.g. absorbs left). */
    count?: number;
}

export interface BuffHudNow {
    gameTime: number;
    roundNumber: number;
    /** The holder's local time, for buffs whose duration runs on the owner clock. */
    ownerLocalTime: number;
}

/** The text in an icon's bottom band: the count when the def has one, otherwise the time left. */
export function buffIconBandText(remainingSeconds: number, count?: number): string {
    return count !== undefined ? String(count) : formatBuffDuration(remainingSeconds);
}

/**
 * `1s`, `0.3s`, `2s` at or below {@link BUFF_DURATION_WHOLE_SECONDS_ABOVE}.
 * Above that, the nearest whole second (`3s`). A whole tenth drops the decimal (`1s`, not `1.0s`).
 */
export function formatBuffDuration(seconds: number): string {
    const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
    if (safe > BUFF_DURATION_WHOLE_SECONDS_ABOVE) {
        return `${Math.round(safe)}s`;
    }
    const tenths = Math.round(safe * 10) / 10;
    const text = Number.isInteger(tenths) ? String(tenths) : tenths.toFixed(1);
    return `${text}s`;
}

/** Dark icon on a light fill, light icon on a dark fill. `color` is `0xrrggbb`. */
export function buffIconForeground(color: number): BuffHudForeground {
    const r = (color >> 16) & 255;
    const g = (color >> 8) & 255;
    const b = color & 255;
    const luma = (LUMA_R * r + LUMA_G * g + LUMA_B * b) / 255;
    return luma > BUFF_ICON_LIGHT_FILL_LUMINANCE ? 'dark' : 'light';
}

/**
 * Seconds left on a timed buff, on the clock its duration runs on.
 * Round-based buffs have no seconds reading and return null.
 */
export function buffRemainingSeconds(buff: Buff, now: BuffHudNow): number | null {
    return buff.hudTimer(now.gameTime, now.ownerLocalTime)?.remaining ?? null;
}

function presentHudDef(def: BuffHudDef, remainingSeconds: number): BuffHudIconModel {
    return {
        key: def.key,
        polarity: def.polarity,
        backgroundColor: numberToCssHex(def.backgroundColor),
        icon: def.icon,
        remainingSeconds,
        label: def.label,
        description: def.description,
        foreground: buffIconForeground(def.backgroundColor),
        ...(def.count !== undefined ? { count: def.count } : {}),
    };
}

/**
 * HUD icons for the buffs on one unit, newest first.
 * Expired buffs, buffs with no presentation, and a tempo of 1 (no change) are omitted.
 */
export function buffHudIcons(buffs: readonly Buff[], now: BuffHudNow): BuffHudIconModel[] {
    const shown: { model: BuffHudIconModel; appliedAtTime: number }[] = [];
    for (const buff of buffs) {
        if (buff.isExpired(now.gameTime, now.roundNumber, now.ownerLocalTime)) continue;
        const remaining = buffRemainingSeconds(buff, now);
        if (remaining == null || remaining <= 0) continue;
        for (const def of buff.hudDefs) {
            shown.push({ model: presentHudDef(def, remaining), appliedAtTime: buff.appliedAtTime });
        }
    }
    shown.sort((a, b) => b.appliedAtTime - a.appliedAtTime || a.model.key.localeCompare(b.model.key));
    return shown.map((entry) => entry.model);
}

/**
 * CSS margin between icons in a row of `iconCount`.
 * A wide row keeps {@link BUFF_ICON_GAP_PX}. A narrow row overlaps, down to {@link BUFF_ICON_MIN_VISIBLE_PX}.
 * `100%` is the row's width. One icon needs no margin.
 */
export function buffIconStackMargin(iconCount: number): string | undefined {
    if (iconCount <= 1) return undefined;
    const gap = `${BUFF_ICON_GAP_PX}px`;
    const tightest = `${BUFF_ICON_MIN_VISIBLE_PX - BUFF_ICON_SIZE_PX}px`;
    const fit = `calc((100% - ${iconCount} * ${BUFF_ICON_SIZE_PX}px) / ${iconCount - 1})`;
    return `max(${tightest}, min(${gap}, ${fit}))`;
}
