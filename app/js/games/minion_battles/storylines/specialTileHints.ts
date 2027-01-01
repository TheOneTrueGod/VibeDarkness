/**
 * Short player-facing hints for special tiles (shown inline in the Terrain Details panel).
 *
 * One registry entry per special tile def id: it picks the tile's visual state (dormant vs active),
 * a title for that state and a one- or two-sentence hint built from live numbers (light, DayLight damage).
 * A new special tile gets a hint by adding an entry here; defs without one show nothing.
 */

import type { SpecialTile } from '../game/specialTiles/SpecialTile';
import { specialTileLightEmission } from '../game/specialTiles/SpecialTile';
import {
    specialTileIconSvg,
    svgDataUri,
    type SpecialTileLookState,
} from '../game/specialTiles/specialTileLook';
import { dayLightDamageForIntensity, DAYLIGHT_DAMAGE_INTERVAL_SECONDS } from '../game/lighting/dayLightDamage';
import { LIGHT_TYPE_DISPLAY, resolveLightType } from '../game/lighting/lightTypes';
import { getSpecialTileDef, isSpecialTileShown } from './specialTileDefs';

/** World state a hint may read beyond the tile itself. */
export interface SpecialTileHintContext {
    /** World multiplier on DayLight damage (`WorldModifierManager.getDayLightDamageMultiplier`). Default 1. */
    dayLightDamageMultiplier?: number;
}

/** A special tile, ready to show as an icon with its title and hint. */
export interface SpecialTileHint {
    tileId: string;
    defId: string;
    state: SpecialTileLookState;
    /** Title for the tile in its current state, e.g. "Dim Crystal". */
    name: string;
    /** The hint itself: what the object does, in one or two short sentences. */
    text: string;
    /** Icon image URL (state-aware SVG data URI, else the def's image). */
    image: string;
}

/** One def's hint: its title and how to describe a tile of it. */
export interface SpecialTileHintDef {
    /** Title; a function when it changes with the tile's state ("Dim Crystal" / "Attuned Crystal"). */
    name: string | ((state: SpecialTileLookState) => string);
    /** Visual state; default: `dormant` while `tile.dormant`, else `active`. */
    state?: (tile: SpecialTile) => SpecialTileLookState;
    text: (tile: SpecialTile, ctx: SpecialTileHintContext, state: SpecialTileLookState) => string;
}

/** Seconds as short text: whole numbers bare, otherwise one decimal. */
export function formatHintSeconds(sec: number): string {
    return String(Math.round(sec * 10) / 10);
}

function tiles(n: number): string {
    return n === 1 ? '1 tile' : `${n} tiles`;
}

function capitalize(s: string): string {
    return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/**
 * What a tile's light does, as short sentences ("Daylight within 4 tiles. Burns darkness creatures
 * for up to 6 damage every 2.5 seconds."), or null when it gives no light right now. Numbers come from
 * the tile's current emission and the DayLight damage constants.
 */
export function describeEmittedLight(tile: SpecialTile, ctx: SpecialTileHintContext = {}): string | null {
    const emission = specialTileLightEmission(tile);
    const light = tile.emitsLight;
    if (!light || emission <= 0) return null;
    const type = resolveLightType(light.lightType);
    const reach = `${capitalize(LIGHT_TYPE_DISPLAY[type].label)} within ${tiles(Math.round(light.radius))}.`;
    if (type === 'DayLight') {
        const damage = dayLightDamageForIntensity(emission, ctx.dayLightDamageMultiplier ?? 1);
        if (damage > 0) {
            return `${reach} Burns darkness creatures for up to ${damage} damage every ${formatHintSeconds(DAYLIGHT_DAMAGE_INTERVAL_SECONDS)} seconds.`;
        }
    }
    return reach;
}

/** Hint defs by special tile def id. Keep each hint to one or two short sentences. */
export const SPECIAL_TILE_HINTS: Partial<Record<string, SpecialTileHintDef>> = {
    Crystal: {
        name: 'Cave Crystal',
        text: (tile, ctx) => describeEmittedLight(tile, ctx) ?? 'It has gone dark.',
    },
    DarkCrystal: {
        name: 'Dark Crystal',
        text: (tile, ctx) => describeEmittedLight(tile, ctx) ?? 'It is dormant.',
    },
    WallCrystal: {
        name: (state) => (state === 'dormant' ? 'Dim Crystal' : 'Attuned Crystal'),
        text: (tile, ctx, state) =>
            state === 'dormant'
                ? 'You have not attuned to this crystal yet. Stay near it to attune to it.'
                : (describeEmittedLight(tile, ctx) ?? 'It gives no light right now.'),
    },
    CourtCrystal: {
        name: (state) => (state === 'dormant' ? 'Cold Crystal' : 'Court Crystal'),
        text: (tile, ctx, state) => {
            if (state !== 'dormant') return describeEmittedLight(tile, ctx) ?? 'It gives no light right now.';
            return tile.activationLocked ? 'The dark has got into it. Nobody can light it now.' : 'Stay near it to light it.';
        },
    },
    Apple: {
        name: 'Apple',
        text: () => 'Stay near it to pick it.',
    },
    CorruptedCrystal: {
        name: (state) => (state === 'dormant' ? 'Corrupted Crystal' : 'Purified Crystal'),
        text: (_tile, _ctx, state) => (state === 'dormant' ? 'Stay near it to purify it.' : 'The corruption is gone.'),
    },
    Seal: {
        name: (state) => (state === 'dormant' ? 'Seal' : 'Broken Seal'),
        text: (tile, _ctx, state) => {
            if (state !== 'dormant') return 'The seal is broken.';
            return tile.activationLocked ? 'Standing near it does nothing yet.' : 'Stay near it to break it.';
        },
    },
    CrucibleBrace: {
        name: (state) => (state === 'dormant' ? 'Iron Brace' : 'Cracked Brace'),
        text: (_tile, _ctx, state) =>
            state === 'dormant'
                ? "Too solid to break by hand. A crystal's charge can crack it."
                : 'It has cracked.',
    },
    RuneStone: {
        name: (state) => (state === 'dormant' ? 'Sleeping Rune' : 'Awake Rune'),
        text: (_tile, _ctx, state) =>
            `${state === 'dormant' ? 'Stay near it to wake it.' : 'It is awake.'} Its mark only shows in firelight.`,
    },
    GaolLamp: {
        name: 'Gaol Lamp',
        text: (tile, ctx) => describeEmittedLight(tile, ctx) ?? 'It has gone out.',
    },
    Winch: {
        name: (state) => (state === 'dormant' ? 'Winch' : 'Turned Winch'),
        text: (_tile, _ctx, state) => (state === 'dormant' ? 'Stand beside it to turn it.' : 'It has been turned.'),
    },
    Campfire: {
        name: 'Campfire',
        text: (tile, ctx) =>
            (describeEmittedLight(tile, ctx) ?? 'It has gone out.') +
            (tile.destructible ? ' Darkness creatures try to put it out.' : ''),
    },
};

function defaultState(tile: SpecialTile): SpecialTileLookState {
    return tile.dormant ? 'dormant' : 'active';
}

/** The hint for one special tile, or null when its def has none or it is destroyed. */
export function describeSpecialTile(tile: SpecialTile, ctx: SpecialTileHintContext = {}): SpecialTileHint | null {
    if (tile.hp <= 0 || !isSpecialTileShown(getSpecialTileDef(tile.defId), tile)) return null;
    const hintDef = SPECIAL_TILE_HINTS[tile.defId];
    if (!hintDef) return null;
    const state = (hintDef.state ?? defaultState)(tile);
    const svg = specialTileIconSvg(tile.defId, state);
    const image = svg ? svgDataUri(svg) : getSpecialTileDef(tile.defId)?.image;
    if (!image) return null;
    return {
        tileId: tile.id,
        defId: tile.defId,
        state,
        name: typeof hintDef.name === 'function' ? hintDef.name(state) : hintDef.name,
        text: hintDef.text(tile, ctx, state),
        image,
    };
}
