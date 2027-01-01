/**
 * Special tile - runtime object for defend points and other special tiles.
 *
 * Tracks position (grid), HP, and references the definition for image and maxHp.
 */

import type { OverlapMethod } from '../LightGrid';
import type { LightType } from '../lighting/lightTypes';
import { resolveLightType } from '../lighting/lightTypes';
import { getSpecialTileDef, type ProximityActivationSpec } from '../../storylines/specialTileDefs';

/** Runtime special tile (position, hp, etc.). */
export interface SpecialTile {
    id: string;
    defId: string;
    col: number;
    row: number;
    hp: number;
    maxHp: number;
    /** If true, AI treats this tile as a defend point (seek and siege). Set from mission placement. */
    defendPoint?: boolean;
    /** If true, AI can "corrupt" this tile (deal damage over time when at the tile). */
    destructible?: boolean;
    /**
     * When true, light-eating abilities (the Displacer Spirit's Light Eater, Drink Light, ...) never target or
     * drain this tile's light. Set per placement.
     */
    lightDrainImmune?: boolean;
    /** Light at full HP (amount and radius); scaled by hp/maxHp for actual emission. */
    emitsLight?: {
        lightAmount: number;
        radius: number;
        /**
         * Optional decay config.
         * `decayRate` is how much light amount is lost each `decayInterval` (expressed in rounds).
         */
        decayRate?: number;
        /**
         * How often to decay, expressed in rounds.
         * Example: decayInterval=0.25 means 4 decays per round.
         */
        decayInterval?: number;
        /** How this source combines with other light sources on the same tile. Defaults to 'max'. */
        overlapMethod?: OverlapMethod;
        /** Typed light channel. Defaults to FireLight. */
        lightType?: LightType;
        /** The falloff beyond `radius` keeps `lightType` (default: it falls off as FireLight). */
        typedFalloff?: boolean;
    };
    /** Internal: next time (in rounds since start) we apply one decay step. */
    lightDecayNextAtRound?: number;
    /**
     * Legacy: tile distance (Chebyshev) for crystal protection aura / path blocking.
     * Optional for old checkpoints; new missions omit this.
     */
    protectRadius?: number;
    /** For DarkCrystal: purple color filter. Set from mission placement. */
    colorFilter?: { color: number; alpha: number; filterRadius: number };
    /**
     * Waiting for proximity activation (the def's `proximityActivation`): emits no light (its
     * `emitsLight` waits, unless the def is `litWhileDormant`). Set on add for defs with the spec; cleared when it activates.
     */
    dormant?: boolean;
    /**
     * Progress, 0..1, toward this tile's next change: proximity activation while `dormant`, or a timed
     * `convertSpecialTile` wind-up (`windUpRounds`). The renderer draws a progress ring while it is > 0.
     */
    activationProgress?: number;
    /**
     * Proximity activation never runs for this tile: no progress, no ring. Only a trigger (`wakeSpecialTiles`) wakes
     * it. Set per placement, or by the `extinguishSpecialTiles` trigger action with `lock`.
     */
    activationLocked?: boolean;
    /** Names a set of tiles, so conditions and trigger actions can match just that set. */
    groupId?: string;
    /** Which glyph this tile carries (rune stones: 1-8). */
    symbol?: number;
    /** Overrides fields of the def's `proximityActivation` for this tile. */
    activation?: Partial<ProximityActivationSpec>;
    /**
     * Draws the tile this far (in tiles) from its cell's centre, e.g. to line it up with floor art centred between
     * cells. Looks only: its light, activation and every rule still use `col` / `row`.
     */
    drawOffset?: { col: number; row: number };
}

/**
 * Fill defaults that `specialTileFromJSON` would fill, so a freshly built tile and the same tile after a
 * checkpoint round-trip serialize identically (otherwise peers that restored diverge in `user_state`).
 * Copies `emitsLight` rather than mutating it, since callers often pass shared mission-def objects.
 */
export function normalizeSpecialTile(tile: SpecialTile): SpecialTile {
    const light = tile.emitsLight;
    // Always copy: decay and light-eating change the tile's light in place, which must never reach the mission def.
    if (light) tile.emitsLight = { ...light, lightType: resolveLightType(light.lightType) };
    return tile;
}

export function specialTileToJSON(t: SpecialTile): Record<string, unknown> {
    const out: Record<string, unknown> = { id: t.id, defId: t.defId, col: t.col, row: t.row, hp: t.hp, maxHp: t.maxHp };
    if (t.defendPoint !== undefined) out.defendPoint = t.defendPoint;
    if (t.destructible !== undefined) out.destructible = t.destructible;
    if (t.lightDrainImmune !== undefined) out.lightDrainImmune = t.lightDrainImmune;
    if (t.emitsLight !== undefined) out.emitsLight = t.emitsLight;
    if (t.lightDecayNextAtRound !== undefined) out.lightDecayNextAtRound = t.lightDecayNextAtRound;
    if (t.protectRadius !== undefined) out.protectRadius = t.protectRadius;
    if (t.colorFilter !== undefined) out.colorFilter = t.colorFilter;
    if (t.dormant !== undefined) out.dormant = t.dormant;
    if (t.activationProgress !== undefined) out.activationProgress = t.activationProgress;
    if (t.activationLocked !== undefined) out.activationLocked = t.activationLocked;
    if (t.groupId !== undefined) out.groupId = t.groupId;
    if (t.symbol !== undefined) out.symbol = t.symbol;
    if (t.activation !== undefined) out.activation = t.activation;
    if (t.drawOffset !== undefined) out.drawOffset = t.drawOffset;
    return out;
}

/** Minimal def shape for fromJSON (def only supplies image/id; maxHp/light/protect come from data). */
export interface SpecialTileDefForJSON {
    id?: string;
    image?: string;
}

export function specialTileFromJSON(
    data: Record<string, unknown>,
    _def?: SpecialTileDefForJSON,
): SpecialTile {
    const rawEmits = data.emitsLight;
    const emitsLight =
        rawEmits && typeof rawEmits === 'object' && 'lightAmount' in rawEmits && 'radius' in rawEmits
            ? {
                  lightAmount: (rawEmits as { lightAmount: number }).lightAmount,
                  radius: (rawEmits as { radius: number }).radius,
                  decayRate: (rawEmits as { decayRate?: number }).decayRate,
                  decayInterval: (rawEmits as { decayInterval?: number }).decayInterval,
                  overlapMethod: (rawEmits as { overlapMethod?: OverlapMethod }).overlapMethod,
                  lightType: resolveLightType((rawEmits as { lightType?: unknown }).lightType),
                  ...((rawEmits as { typedFalloff?: boolean }).typedFalloff ? { typedFalloff: true } : {}),
              }
            : undefined;
    const maxHp = (data.maxHp as number) ?? 1;
    const legacyDecayLightPerRound = data.decayLightPerRound as boolean | undefined;

    // Backward compat: migrate legacy `decayLightPerRound` -> emitsLight.decayRate/decayInterval.
    const migratedEmitsLight =
        legacyDecayLightPerRound && emitsLight
            ? {
                  ...emitsLight,
                  decayRate: emitsLight.decayRate ?? 1,
                  decayInterval: emitsLight.decayInterval ?? 1,
              }
            : emitsLight;
    return {
        id: data.id as string,
        defId: data.defId as string,
        col: data.col as number,
        row: data.row as number,
        hp: data.hp as number,
        maxHp,
        defendPoint: data.defendPoint as boolean | undefined,
        destructible: data.destructible as boolean | undefined,
        lightDrainImmune: data.lightDrainImmune as boolean | undefined,
        emitsLight: migratedEmitsLight,
        lightDecayNextAtRound: data.lightDecayNextAtRound as number | undefined,
        protectRadius: data.protectRadius as number | undefined,
        colorFilter: data.colorFilter as { color: number; alpha: number; filterRadius: number } | undefined,
        dormant: data.dormant as boolean | undefined,
        activationProgress: data.activationProgress as number | undefined,
        activationLocked: data.activationLocked as boolean | undefined,
        groupId: data.groupId as string | undefined,
        symbol: data.symbol as number | undefined,
        activation: data.activation as Partial<ProximityActivationSpec> | undefined,
        drawOffset: data.drawOffset as { col: number; row: number } | undefined,
    };
}

/** Whether the tile's `emitsLight` shines right now: it stands, and is awake or its def is `litWhileDormant`. */
export function isSpecialTileShining(tile: SpecialTile): boolean {
    if (!tile.emitsLight || tile.hp <= 0 || tile.maxHp <= 0) return false;
    return !tile.dormant || getSpecialTileDef(tile.defId)?.litWhileDormant === true;
}

/** Could heroes still light this one by standing at it? */
export function canStillBeLit(tile: SpecialTile): boolean {
    return tile.dormant === true && !tile.activationLocked && tile.hp > 0 && tile.emitsLight !== undefined
        && getSpecialTileDef(tile.defId)?.proximityActivation !== undefined;
}

/**
 * Light a tile emits right now (its light source's `emission`): `emitsLight.lightAmount` scaled from
 * half at 1 HP to full at max HP. 0 when it is not shining (`isSpecialTileShining`).
 */
export function specialTileLightEmission(tile: SpecialTile): number {
    const light = tile.emitsLight;
    if (!light || !isSpecialTileShining(tile)) return 0;
    return light.lightAmount * (0.5 + 0.5 * (tile.hp / tile.maxHp));
}

/**
 * Decide whether a special tile should be treated as a "defend point" by AI.
 * - `defendPoint` flag must be enabled
 * - `hp` must be > 0
 * - if the tile emits light, it must currently still emit > 0 light
 */
export function isTileDefendPoint(tile: SpecialTile): boolean {
    if (tile.defendPoint !== true) return false;
    if (tile.hp <= 0) return false;
    if (tile.dormant === true) return false;
    if (!tile.emitsLight) return true;

    const maxHp = tile.maxHp > 0 ? tile.maxHp : 1;
    const effectiveLight = tile.emitsLight.lightAmount * (tile.hp / maxHp);
    return effectiveLight > 0;
}
