/**
 * UnitPortraitIcon - a unit's face in a small square: the campaign portrait for player units, else the unit
 * def's sprite (tinted for dark creatures), else a coloured tile with a single letter.
 *
 * Takes a live `Unit` or any snapshot with `characterId` / `portraitId`, so callers like the combat log can draw
 * units that have since died. Says nothing about who the unit is unless the caller passes `alt` /
 * `fallbackLetter` (default: empty alt, '?').
 */

import React from 'react';
import { getPortrait } from '../../character_defs/portraits';
import { getUnitSpriteUrl, isDarkCreatureCharacterId, PLAYER_CHARACTER_ID } from '../../game/units/unit_defs/unitDef';

/** What the icon needs from a unit (a `Unit` satisfies it). */
export interface UnitPortraitSource {
    characterId: string;
    portraitId?: string | undefined;
}

export type UnitPortraitIconSize = 'sm' | 'md';

/** Literal Tailwind classes per size (Tailwind cannot see built-up strings). */
const SIZE_CLASSES: Record<UnitPortraitIconSize, string> = {
    sm: 'h-5 w-5 text-[10px]',
    md: 'h-7 w-7 text-xs',
};

export interface UnitPortraitIconProps {
    unit: UnitPortraitSource;
    /** Tile colour when the unit has neither portrait nor sprite. */
    fallbackColor: string;
    /** Letter on that tile. Default '?'. */
    fallbackLetter?: string;
    /** Alt text for the portrait image. Default '' (decorative). */
    alt?: string;
    /** Default 'md' (28px, the battle timeline rail). */
    size?: UnitPortraitIconSize;
    /** Border colour class. Default 'border-dark-600'. */
    borderClassName?: string;
}

export function UnitPortraitIcon({
    unit,
    fallbackColor,
    fallbackLetter = '?',
    alt = '',
    size = 'md',
    borderClassName = 'border-dark-600',
}: UnitPortraitIconProps) {
    const sizeClass = SIZE_CLASSES[size];
    if (unit.characterId === PLAYER_CHARACTER_ID && unit.portraitId) {
        const p = getPortrait(unit.portraitId);
        if (p?.picture) {
            return (
                <img
                    src={p.picture}
                    alt={alt}
                    className={`${sizeClass} shrink-0 rounded-sm border ${borderClassName} bg-dark-800 object-cover`}
                />
            );
        }
    }
    const iconUrl = getUnitSpriteUrl(unit.characterId);
    if (iconUrl) {
        const dark = isDarkCreatureCharacterId(unit.characterId);
        return (
            <div
                className={`relative flex ${sizeClass} shrink-0 items-center justify-center overflow-hidden rounded-sm border ${borderClassName} bg-dark-800`}
            >
                <img src={iconUrl} alt="" className="h-full w-full object-contain" />
                {dark ? (
                    <div
                        className="pointer-events-none absolute inset-0 mix-blend-multiply bg-[#9966cc]/20"
                        aria-hidden
                    />
                ) : null}
            </div>
        );
    }
    return (
        <div
            className={`flex ${sizeClass} shrink-0 items-center justify-center rounded-sm font-bold text-black`}
            style={{ backgroundColor: fallbackColor }}
        >
            {fallbackLetter}
        </div>
    );
}
