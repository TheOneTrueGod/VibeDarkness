/**
 * Special tile definitions for missions.
 *
 * Special tiles have a grid coordinate and are rendered on a layer above terrain.
 * Each def describes the tile type (image, HP, etc.).
 */

import type { SpecialTilePlacement } from './types';
import { ROUND_DURATION } from '../game/gameConstants';
import { IRON_TILE_RING_COLOR, specialTileIconSvg } from '../game/specialTiles/specialTileLook';

/**
 * Proximity activation: the tile starts dormant and wakes once player-controlled units have stood
 * within `radiusTiles` (Chebyshev, grid cells) of it for `durationSeconds` of world time. While
 * dormant it emits no light (the placement's `emitsLight` waits, unless the def is `litWhileDormant`) and
 * shows a progress ring.
 * Progress drains at `drainPerSecond` (fraction of the full bar per world second) when nobody is in
 * range. Activation is one-way and emits `special_tile_activated`.
 */
export interface ProximityActivationSpec {
    radiusTiles: number;
    durationSeconds: number;
    /** Fraction of the bar lost per world second with nobody in range. Default: the fill rate. */
    drainPerSecond?: number;
}

/** Fields every special tile def may carry. */
interface SpecialTileDefBase {
    /** SVG image URL (data URL or file URL). */
    image: string;
    /**
     * Draw above the darkness and fog overlays, so the tile is seen even where it is unlit
     * (a landmark the players can find in the dark). Render-only; no effect on light or AI.
     */
    visibleInDarkness?: boolean;
    /**
     * Hide the tile while the local team cannot see its tile (sight only). Default: hidden, except
     * for `visibleInDarkness` landmarks, which stay drawn. Render-only.
     */
    hiddenInFog?: boolean;
    /** Starts dormant and activates when players stand near it (see `ProximityActivationSpec`). */
    proximityActivation?: ProximityActivationSpec;
    /**
     * A beacon: the placement's `emitsLight` shines while the tile is dormant too, so players can find it.
     * Default: a dormant tile gives no light.
     */
    litWhileDormant?: boolean;
    /**
     * Fill colour of the tile's progress ring (proximity activation, or a `convertSpecialTile`
     * wind-up). Default: warm amber.
     */
    progressRingColor?: number;
    /**
     * A pickup: once the tile activates (is collected) it draws nothing and shows no hint. It stays in
     * the engine, awake, so `allSpecialTilesActive` / `specialTilesActive` count it as collected.
     */
    hiddenWhenActive?: boolean;
    /** Ids of abilities whose hit wakes this tile. */
    wokenByAbilities?: readonly string[];
}

/** Campfire: a tile with hit points and optional light. Light and maxHp are set per placement. */
export interface CampfireDef extends SpecialTileDefBase {
    id: 'Campfire';
}

/** Crystal: indestructible tile; light and maxHp are set per placement in the mission. */
export interface CrystalDef extends SpecialTileDefBase {
    id: 'Crystal';
}

/** Dark Crystal: emits DarkLight; colorFilter creates arena effect. */
export interface DarkCrystalDef extends SpecialTileDefBase {
    id: 'DarkCrystal';
}

/**
 * Wall Crystal: a dim crystal set into a wall that lights up once a hero lingers near it
 * (proximity activation). Its light is FireLight, so it lights the way without hurting dark creatures.
 */
export interface WallCrystalDef extends SpecialTileDefBase {
    id: 'WallCrystal';
}

/** Court Crystal: the throne room's wall crystal, grander to look at. The same light, and heroes light it the same way. */
export interface CourtCrystalDef extends SpecialTileDefBase {
    id: 'CourtCrystal';
}

/**
 * Corrupted Crystal: a dark crystal the party purifies by standing near it (proximity activation).
 * It gives no light either way; purifying it is the point (pair it with the
 * `allSpecialTilesActive` objective).
 */
export interface CorruptedCrystalDef extends SpecialTileDefBase {
    id: 'CorruptedCrystal';
}

/**
 * Apple: fruit the party picks by standing next to it (proximity activation). Once picked it is gone
 * (`hiddenWhenActive`); pair it with the `allSpecialTilesActive` objective to "collect the apples".
 */
export interface AppleDef extends SpecialTileDefBase {
    id: 'Apple';
}

/**
 * Seal: a sealing mark the party breaks by standing by it (proximity activation). A woken seal is a
 * **broken** one. No light.
 */
export interface SealDef extends SpecialTileDefBase {
    id: 'Seal';
}

/** Rune Stone: a glyph-carrying stone (`symbol`) woken by standing next to it. No light. */
export interface RuneStoneDef extends SpecialTileDefBase {
    id: 'RuneStone';
}

/** Crucible Brace: woken only by abilities (`wokenByAbilities`). A woken brace is a **cracked** one. No light. */
export interface CrucibleBraceDef extends SpecialTileDefBase {
    id: 'CrucibleBrace';
}

/** Gaol Lamp: an iron lamp on a wall, lit from the start. Only the mission puts it out and on again (never proximity). */
export interface GaolLampDef extends SpecialTileDefBase {
    id: 'GaolLamp';
}

/** Winch: a capstan the party turns by standing at it (proximity activation). A woken winch **has been turned**. No light. */
export interface WinchDef extends SpecialTileDefBase {
    id: 'Winch';
}

export type SpecialTileDef =
    | CampfireDef
    | CrystalDef
    | DarkCrystalDef
    | WallCrystalDef
    | CourtCrystalDef
    | CorruptedCrystalDef
    | AppleDef
    | SealDef
    | RuneStoneDef
    | CrucibleBraceDef
    | GaolLampDef
    | WinchDef;

/** Inline campfire SVG: two logs and a small flame. */
const CAMPFIRE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">
  <!-- Two logs -->
  <ellipse cx="8" cy="22" rx="10" ry="4" fill="#5c4033" stroke="#3d2b1f" stroke-width="1"/>
  <ellipse cx="24" cy="24" rx="10" ry="4" fill="#5c4033" stroke="#3d2b1f" stroke-width="1"/>
  <!-- Small flame -->
  <path d="M16 4 C20 12 22 18 16 24 C10 18 12 12 16 4 Z" fill="#ff6b35" opacity="0.9"/>
  <path d="M16 8 C18 14 19 18 16 22 C13 18 14 14 16 8 Z" fill="#ffa500"/>
  <path d="M16 11 C17 15 17 18 16 20 C15 18 15 15 16 11 Z" fill="#ffd700"/>
</svg>`;

/** Data URL for the campfire SVG (PixiJS can load this). */
const CAMPFIRE_DATA_URL = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(CAMPFIRE_SVG)))}`;

/** Small blue crystal SVG for safe-zone tiles. */
const CRYSTAL_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">
  <defs>
    <linearGradient id="crystalGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#88ccff"/>
      <stop offset="50%" stop-color="#4488dd"/>
      <stop offset="100%" stop-color="#2266aa"/>
    </linearGradient>
  </defs>
  <polygon points="16,2 28,14 16,30 4,14" fill="url(#crystalGrad)" stroke="#66aaff" stroke-width="1"/>
  <polygon points="16,6 22,14 16,24 10,14" fill="#aaddff" opacity="0.6"/>
</svg>`;
const CRYSTAL_DATA_URL = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(CRYSTAL_SVG)))}`;

/** Dark crystal SVG (purple tint). */
const DARK_CRYSTAL_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">
  <defs>
    <linearGradient id="darkCrystalGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#aa88ff"/>
      <stop offset="50%" stop-color="#6633aa"/>
      <stop offset="100%" stop-color="#441188"/>
    </linearGradient>
  </defs>
  <polygon points="16,2 28,14 16,30 4,14" fill="url(#darkCrystalGrad)" stroke="#8866cc" stroke-width="1"/>
  <polygon points="16,6 22,14 16,24 10,14" fill="#cc99ff" opacity="0.5"/>
</svg>`;
const DARK_CRYSTAL_DATA_URL = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(DARK_CRYSTAL_SVG)))}`;

/** Wall crystal SVG (pale amber, matching its FireLight). */
const WALL_CRYSTAL_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">
  <polygon points="16,3 24,14 16,29 8,14" fill="#f5d08a" stroke="#c99a3c" stroke-width="1"/>
  <polygon points="16,7 20,14 16,23 12,14" fill="#fff1c9" opacity="0.7"/>
</svg>`;
const WALL_CRYSTAL_DATA_URL = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(WALL_CRYSTAL_SVG)))}`;

/** Proximity activation for wall crystals: 2 s within 2 tiles. */
export const WALL_CRYSTAL_ACTIVATION: ProximityActivationSpec = {
    radiusTiles: 2,
    durationSeconds: 2,
};

/** Light a wall crystal gives once awake (full strength within `radius`, then falls off 1 per tile). */
export const WALL_CRYSTAL_LIGHT_AMOUNT = 6;
export const WALL_CRYSTAL_LIGHT_RADIUS = 3;

/** Placement fields for a wall crystal (add `col` / `row`). */
export const WALL_CRYSTAL_TILE_DEFAULTS: Omit<SpecialTilePlacement, 'col' | 'row'> = {
    defId: 'WallCrystal',
    emitsLight: {
        lightAmount: WALL_CRYSTAL_LIGHT_AMOUNT,
        radius: WALL_CRYSTAL_LIGHT_RADIUS,
        lightType: 'FireLight',
    },
};

/** Placement fields for a court crystal (add `col` / `row`). */
export const COURT_CRYSTAL_TILE_DEFAULTS: Omit<SpecialTilePlacement, 'col' | 'row'> = {
    ...WALL_CRYSTAL_TILE_DEFAULTS,
    defId: 'CourtCrystal',
};

/** Purifying a corrupted crystal: one round within 2 tiles. Progress keeps when the party steps away. */
export const CORRUPTED_CRYSTAL_ACTIVATION: ProximityActivationSpec = {
    radiusTiles: 2,
    durationSeconds: ROUND_DURATION,
    drainPerSecond: 0,
};

/** Placement fields for a corrupted crystal (add `col` / `row`). No light, before or after. */
export const CORRUPTED_CRYSTAL_TILE_DEFAULTS: Omit<SpecialTilePlacement, 'col' | 'row'> = {
    defId: 'CorruptedCrystal',
};

/** Turning a winch: 3 s right beside it. It slips back when nobody is at it, slower than it is turned. */
export const WINCH_ACTIVATION: ProximityActivationSpec = {
    radiusTiles: 1,
    durationSeconds: 3,
    drainPerSecond: 0.2,
};

/** Placement fields for a winch (add `col` / `row`: the middle of the winch). */
export const WINCH_TILE_DEFAULTS: Omit<SpecialTilePlacement, 'col' | 'row'> = {
    defId: 'Winch',
};

/** Light a gaol lamp gives (full strength within `radius`, then it falls off 1 per tile). */
export const GAOL_LAMP_LIGHT_AMOUNT = 6;
export const GAOL_LAMP_LIGHT_RADIUS = 4;

/** Placement fields for a gaol lamp (add `col` / `row`: a wall cell). */
export const GAOL_LAMP_TILE_DEFAULTS: Omit<SpecialTilePlacement, 'col' | 'row'> = {
    defId: 'GaolLamp',
    emitsLight: {
        lightAmount: GAOL_LAMP_LIGHT_AMOUNT,
        radius: GAOL_LAMP_LIGHT_RADIUS,
        lightType: 'FireLight',
    },
};

/** Picking an apple: 2 s standing next to it. Progress keeps when the party steps away. */
export const APPLE_ACTIVATION: ProximityActivationSpec = {
    radiusTiles: 1,
    durationSeconds: 2,
    drainPerSecond: 0,
};

/** Placement fields for an apple (add `col` / `row`). No light. */
export const APPLE_TILE_DEFAULTS: Omit<SpecialTilePlacement, 'col' | 'row'> = {
    defId: 'Apple',
};

const APPLE_DATA_URL = `data:image/svg+xml;base64,${btoa(specialTileIconSvg('Apple', 'dormant')!)}`;
const GAOL_LAMP_DATA_URL = `data:image/svg+xml;base64,${btoa(specialTileIconSvg('GaolLamp', 'active')!)}`;
const COURT_CRYSTAL_DATA_URL = `data:image/svg+xml;base64,${btoa(specialTileIconSvg('CourtCrystal', 'active')!)}`;
const WINCH_DATA_URL = `data:image/svg+xml;base64,${btoa(specialTileIconSvg('Winch', 'dormant')!)}`;

/** Breaking a seal: one round within 2 tiles. Progress keeps when the party steps away. */
export const SEAL_ACTIVATION: ProximityActivationSpec = {
    radiusTiles: 2,
    durationSeconds: ROUND_DURATION,
    drainPerSecond: 0,
};

/** DarkLight a seal gives, broken or not, so the party can see where it is. */
export const SEAL_LIGHT_AMOUNT = 4;
export const SEAL_LIGHT_RADIUS = 2;

/** Placement fields for a seal (add `col` / `row`). Starts unbroken (dormant), already lit (`litWhileDormant`). */
export const SEAL_TILE_DEFAULTS: Omit<SpecialTilePlacement, 'col' | 'row'> = {
    defId: 'Seal',
    emitsLight: {
        lightAmount: SEAL_LIGHT_AMOUNT,
        radius: SEAL_LIGHT_RADIUS,
        lightType: 'DarkLight',
        // No FireLight at its edge: that would reveal runes.
        typedFalloff: true,
    },
};

/** Waking a rune stone: 2 s next to it, draining when left. */
export const RUNE_STONE_ACTIVATION: ProximityActivationSpec = {
    radiusTiles: 1,
    durationSeconds: 2,
};

/** Placement fields for a rune stone (add `col` / `row` / `symbol`). */
export const RUNE_STONE_TILE_DEFAULTS: Omit<SpecialTilePlacement, 'col' | 'row'> = {
    defId: 'RuneStone',
};

/**
 * Placement fields for a crucible brace (add `col` / `row`). `dormant` is set here because the def has no
 * proximity activation to start it dormant.
 */
export const CRUCIBLE_BRACE_TILE_DEFAULTS: Omit<SpecialTilePlacement, 'col' | 'row'> = {
    defId: 'CrucibleBrace',
    dormant: true,
};

const svgDataUrl = (body: string): string =>
    `data:image/svg+xml;base64,${btoa(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">${body}</svg>`)}`;

const SEAL_DATA_URL = svgDataUrl(
    '<circle cx="16" cy="16" r="13" fill="#3b2a55" stroke="#c9a6ff" stroke-width="2"/>' +
        '<polygon points="16,6 25,22 7,22" fill="none" stroke="#c9a6ff" stroke-width="1.5"/>',
);
const RUNE_STONE_DATA_URL = svgDataUrl(
    '<path d="M8 29 L7 10 L16 3 L25 10 L24 29 Z" fill="#6b7280" stroke="#374151" stroke-width="1.5"/>',
);
const CRUCIBLE_BRACE_DATA_URL = svgDataUrl(
    '<rect x="11" y="4" width="10" height="24" fill="#4b5563" stroke="#1f2937" stroke-width="1.5"/>' +
        '<rect x="7" y="8" width="18" height="4" fill="#b45309"/><rect x="7" y="21" width="18" height="4" fill="#b45309"/>',
);

/** Registry of special tile definitions by ID. Light and maxHp come from mission placement. */
export const SPECIAL_TILE_DEFS: Record<string, SpecialTileDef> = {
    Campfire: { id: 'Campfire', image: CAMPFIRE_DATA_URL, hiddenInFog: false },
    Crystal: { id: 'Crystal', image: CRYSTAL_DATA_URL, hiddenInFog: false },
    /** Ring in the Crystal's pale blue: a dark crystal's progress is its purification. */
    DarkCrystal: { id: 'DarkCrystal', image: DARK_CRYSTAL_DATA_URL, progressRingColor: 0x7dd3fc, hiddenInFog: false },
    WallCrystal: {
        id: 'WallCrystal',
        image: WALL_CRYSTAL_DATA_URL,
        proximityActivation: WALL_CRYSTAL_ACTIVATION,
        visibleInDarkness: true,
    },
    CourtCrystal: {
        id: 'CourtCrystal',
        image: COURT_CRYSTAL_DATA_URL,
        proximityActivation: WALL_CRYSTAL_ACTIVATION,
        visibleInDarkness: true,
    },
    CorruptedCrystal: {
        id: 'CorruptedCrystal',
        image: DARK_CRYSTAL_DATA_URL,
        proximityActivation: CORRUPTED_CRYSTAL_ACTIVATION,
        visibleInDarkness: true,
    },
    /** Ring in the apple's leaf green; seen in the dark so the party can find the trees. */
    Apple: {
        id: 'Apple',
        image: APPLE_DATA_URL,
        proximityActivation: APPLE_ACTIVATION,
        visibleInDarkness: true,
        hiddenWhenActive: true,
        progressRingColor: 0x8fd16a,
    },
    Seal: {
        id: 'Seal',
        image: SEAL_DATA_URL,
        proximityActivation: SEAL_ACTIVATION,
        litWhileDormant: true,
        visibleInDarkness: true,
        progressRingColor: 0xc9a6ff,
    },
    RuneStone: {
        id: 'RuneStone',
        image: RUNE_STONE_DATA_URL,
        proximityActivation: RUNE_STONE_ACTIVATION,
        visibleInDarkness: true,
    },
    CrucibleBrace: {
        id: 'CrucibleBrace',
        image: CRUCIBLE_BRACE_DATA_URL,
        visibleInDarkness: true,
        wokenByAbilities: ['1404'],
    },
    /** Seen lit or out, also in the dark. */
    GaolLamp: { id: 'GaolLamp', image: GAOL_LAMP_DATA_URL, visibleInDarkness: true },
    /**
     * Drawn under units (heroes walk over it), so not `visibleInDarkness`, which draws above them; `hiddenInFog`
     * keeps it drawn where the party cannot see.
     */
    Winch: {
        id: 'Winch',
        image: WINCH_DATA_URL,
        proximityActivation: WINCH_ACTIVATION,
        hiddenInFog: false,
        progressRingColor: IRON_TILE_RING_COLOR,
    },
};

/** Whether a tile of this def is drawn (and hinted) right now: not a picked-up `hiddenWhenActive` tile. */
export function isSpecialTileShown(def: SpecialTileDef | undefined, tile: { dormant?: boolean }): boolean {
    return !(def?.hiddenWhenActive && tile.dormant === false);
}

/** Whether a special tile of this def is hidden while its tile is unseen (`hiddenInFog`, default: not a `visibleInDarkness` landmark). */
export function isSpecialTileHiddenInFog(def: SpecialTileDef | undefined): boolean {
    if (!def) return false;
    return def.hiddenInFog ?? !def.visibleInDarkness;
}

export function getSpecialTileDef(id: string): SpecialTileDef | undefined {
    return SPECIAL_TILE_DEFS[id];
}
