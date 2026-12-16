/**
 * Short player-facing hints for special tiles (Terrain Details panel icons and tooltips).
 *
 * One registry entry per special tile def id: it picks the tile's visual state (dormant vs active)
 * and a one- or two-sentence hint built from live numbers (light, DayLight damage, activation spec).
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

/** A special tile, ready to show as an icon with a tooltip. */
export interface SpecialTileHint {
    tileId: string;
    defId: string;
    state: SpecialTileLookState;
    /** Object name for the tooltip heading, e.g. "Wall crystal". */
    name: string;
    /** The hint itself: what the object does, in a sentence or two. */
    text: string;
    /** Icon image URL (state-aware SVG data URI, else the def's image). */
    image: string;
}

/** One def's hint: its name and how to describe a tile of it. */
export interface SpecialTileHintDef {
    name: string;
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

/**
 * What a tile's light does, as a verb phrase ("emanates daylight that deals 6 damage ..."), or null
 * when it gives no light right now. Numbers come from the tile's current emission and the DayLight
 * damage constants.
 */
export function describeEmittedLight(tile: SpecialTile, ctx: SpecialTileHintContext = {}): string | null {
    const emission = specialTileLightEmission(tile);
    const light = tile.emitsLight;
    if (!light || emission <= 0) return null;
    const type = resolveLightType(light.lightType);
    const range = tiles(Math.round(light.radius));
    if (type === 'DayLight') {
        const damage = dayLightDamageForIntensity(emission, ctx.dayLightDamageMultiplier ?? 1);
        if (damage > 0) {
            return `emanates daylight that deals up to ${damage} damage to darkness creatures within ${range} every ${formatHintSeconds(DAYLIGHT_DAMAGE_INTERVAL_SECONDS)} seconds`;
        }
        return `emanates daylight within ${range}`;
    }
    return `gives off ${LIGHT_TYPE_DISPLAY[type].label} within ${range}`;
}

/** "Stand within 2 tiles of it for 10 seconds" from the def's proximity activation, or null without one. */
export function describeProximityActivation(tile: SpecialTile): string | null {
    const spec = getSpecialTileDef(tile.defId)?.proximityActivation;
    if (!spec) return null;
    const progress = tile.activationProgress ?? 0;
    const done = progress > 0 ? ` (${Math.floor(progress * 100)}% done)` : '';
    return `Stand within ${tiles(spec.radiusTiles)} of it for ${formatHintSeconds(spec.durationSeconds)} seconds${done}`;
}

function sentence(subject: string, phrase: string | null, fallback: string): string {
    return phrase ? `${subject} ${phrase}.` : fallback;
}

/** Hint defs by special tile def id. */
export const SPECIAL_TILE_HINTS: Partial<Record<string, SpecialTileHintDef>> = {
    Crystal: {
        name: 'Cave crystal',
        text: (tile, ctx) => sentence('This crystal', describeEmittedLight(tile, ctx), 'This crystal has gone dark.'),
    },
    DarkCrystal: {
        name: 'Dark crystal',
        text: (tile, ctx) => sentence('This dark crystal', describeEmittedLight(tile, ctx), 'This dark crystal is dormant.'),
    },
    WallCrystal: {
        name: 'Wall crystal',
        text: (tile, ctx, state) =>
            state === 'dormant'
                ? `This is an unattuned crystal. ${describeProximityActivation(tile) ?? 'Stand near it'} to attune to it and light it up.`
                : sentence('This attuned crystal', describeEmittedLight(tile, ctx), 'This crystal is attuned.'),
    },
    Apple: {
        name: 'Apple',
        text: (tile) => `A ripe apple. ${describeProximityActivation(tile) ?? 'Stand next to it'} to pick it.`,
    },
    CorruptedCrystal: {
        name: 'Corrupted crystal',
        text: (tile, _ctx, state) =>
            state === 'dormant'
                ? `This crystal is corrupted. ${describeProximityActivation(tile) ?? 'Stand near it'} to purify it.`
                : 'This crystal has been purified.',
    },
    Campfire: {
        name: 'Campfire',
        text: (tile, ctx) =>
            sentence('This campfire', describeEmittedLight(tile, ctx), 'This campfire has gone out.') +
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
        name: hintDef.name,
        text: hintDef.text(tile, ctx, state),
        image,
    };
}
