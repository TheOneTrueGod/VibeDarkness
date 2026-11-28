import { AbilityGroupId, formatGroupId } from '../../AbilityGroupId';

export const GATHER_LIGHT_ABILITY_ID = `${formatGroupId(AbilityGroupId.Light)}04`;

/** Light the caster gains per darkened tile (a full 3x3 patch is 4.5). */
export const GATHER_LIGHT_LIGHT_PER_TILE = 0.5;
/** Darkness added to each lit tile in the patch (stacks; see `engine.addTileDarkness`). */
export const GATHER_LIGHT_TILE_DARKNESS = 1;
/** How far the patch centre may be from the caster tile (Chebyshev tiles). */
export const GATHER_LIGHT_MAX_TILE_OFFSET = 3;
/** Half-width of the base patch (1 = 3x3). */
export const GATHER_LIGHT_AREA_HALF_TILES = 1;
/** Radius of the wide patch (`tileShapes.disc`): 2 gives the 13-tile diamond. */
export const GATHER_LIGHT_WIDE_DISC_RADIUS = 2;
/**
 * Nominal px tether for the select step. The authoritative limit is `GATHER_LIGHT_MAX_TILE_OFFSET`;
 * this is kept loose so the targeting tool's radial clamp never trims a legal far pick.
 */
export const GATHER_LIGHT_CAST_RANGE = 270;
/** Research modifier tag (Gather Light research node): the patch grows to a 13-tile diamond. */
export const GATHER_LIGHT_WIDE_TAG = 'GatherLightWide';
