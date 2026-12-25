/**
 * Reusable helpers and presets for ability targeting previews.
 *
 * Use these to avoid duplicating canvas/graphics logic across abilities.
 *
 * Preview helper choice (must match runtime movement):
 * | Runtime movement | Preview helper |
 * |------------------|----------------|
 * | Caster `DashBehaviour` | `createMovementTargetPreview(max, step)` |
 * | Pet-sourced dash (Sic 'em → Pounce) | `createPetSourcedMovementPreview(...)` |
 * | Straight pixel clamp (projectiles, no terrain) | `createPixelTargetPreview(max)` |
 *
 * Rule: if runtime uses `computeForcedDisplacement` / `applyForcedDisplacementToward`,
 * preview must use `resolveTerrainAwareMovementDisplacement` (or a preset built on it).
 */

import type { ActivePreviewEngineContext, IAbilityPreviewGraphics, PetAbilitySource } from './Ability';
import type { AbilityEngineContext } from './AbilityEngineContext';
import type { Unit } from '../game/units/Unit';
import type { ResolvedTarget } from '../game/types';
import { getUnitAtPosition, petAnchorOptionsOf, resolveCasterPetAnchor } from './targeting';
import { findNearestEnemyInArea } from './nearestEnemyInArea';
import { areEnemies } from '../game/teams';
import { getDistanceBasedInaccuracy } from './gunInaccuracy';
import { computeForcedDisplacement, type ForcedDisplacement } from '../game/forceMove';
import { clampToChain } from '../game/chains/chainGeometry';
import { chainOn } from '../game/units/components/chainBind';
import type { TerrainManager } from '../terrain/TerrainManager';
import { asCastPriorityEngine, resolveAbilitySourceUnits } from './abilitySourceUnits';
import { CELL_SIZE } from '../terrain/TerrainGrid';
import { getTileAreaEdges, getTileAreaOutlineLoops, type TileCoord } from './tileAreaHelpers';
import { TELEGRAPH_STYLES, type TelegraphStyle } from './telegraphStyles';

/** Font size (world px) of a resource gain forecast; a little under the default preview label. */
const RESOURCE_FORECAST_FONT_PX = 10;

export interface ResourceGainForecast {
    /** Resource id (e.g. `'rock'`): caps the gain at the caster's room and picks the icon. */
    resourceId: string;
    /** What the cast would grant before the cap. */
    gain: number;
    /** The aimed patch; the label is centred on it. Empty draws nothing. */
    cells: readonly TileCoord[];
    /** Text colour. */
    color: number;
}

/**
 * Forecast of a tile-area cast's resource gain: "+1.5" (at most two decimals) and the resource's icon,
 * centred in the patch, capped at the room the caster has left. For `SelectTargetDef.renderPreviewExtras`;
 * compute `gain` with the same helper the cast pays out with.
 */
export function drawResourceGainForecast(
    gr: IAbilityPreviewGraphics,
    caster: Unit,
    { resourceId, gain, cells, color }: ResourceGainForecast,
): void {
    if (cells.length === 0) return;
    const resource = caster.getResource(resourceId);
    const banked = resource ? Math.max(0, Math.min(gain, resource.capacity - resource.current)) : gain;
    const cols = cells.map((c) => c.col);
    const rows = cells.map((c) => c.row);
    gr.label?.(
        `+${Math.round(banked * 100) / 100}`,
        ((Math.min(...cols) + Math.max(...cols) + 1) / 2) * CELL_SIZE,
        ((Math.min(...rows) + Math.max(...rows) + 1) / 2) * CELL_SIZE,
        color,
        { resourceIcon: resourceId, fontPx: RESOURCE_FORECAST_FONT_PX, anchor: 'center' },
    );
}

/**
 * Fills each cell and strokes only the outer outline of the union of cells (shared edges cancel),
 * so a plus reads as one perimeter. `gridLines` also strokes the internal boundaries between
 * neighbouring cells at half the outline alpha.
 */
export function drawTileAreaTelegraph(
    gr: IAbilityPreviewGraphics,
    cells: readonly TileCoord[],
    style: TelegraphStyle,
    opts?: { gridLines?: boolean },
): void {
    if (cells.length === 0) return;
    const { color, lineWidth, fillAlpha, strokeAlpha } = style;

    for (const cell of cells) {
        const x0 = cell.col * CELL_SIZE;
        const y0 = cell.row * CELL_SIZE;
        gr.moveTo(x0, y0);
        gr.lineTo(x0 + CELL_SIZE, y0);
        gr.lineTo(x0 + CELL_SIZE, y0 + CELL_SIZE);
        gr.lineTo(x0, y0 + CELL_SIZE);
        gr.lineTo(x0, y0);
        gr.fill({ color, alpha: fillAlpha });
    }

    for (const loop of getTileAreaOutlineLoops(cells)) {
        const first = loop[0];
        if (!first) continue;
        gr.moveTo(first.col * CELL_SIZE, first.row * CELL_SIZE);
        for (let i = 1; i < loop.length; i++) {
            const p = loop[i]!;
            gr.lineTo(p.col * CELL_SIZE, p.row * CELL_SIZE);
        }
        gr.lineTo(first.col * CELL_SIZE, first.row * CELL_SIZE);
    }
    gr.stroke({ color, width: lineWidth, alpha: strokeAlpha });

    if (opts?.gridLines) {
        for (const edge of getTileAreaEdges(cells).interior) {
            gr.moveTo(edge.from.col * CELL_SIZE, edge.from.row * CELL_SIZE);
            gr.lineTo(edge.to.col * CELL_SIZE, edge.to.row * CELL_SIZE);
        }
        gr.stroke({ color, width: 1, alpha: strokeAlpha * 0.5 });
    }
}

/** A group of cells drawn in one telegraph style (one zone of a multi-zone tile area). */
export interface TileAreaZoneCells {
    cells: readonly TileCoord[];
    style: TelegraphStyle;
}

/**
 * Draws each zone with {@link drawTileAreaTelegraph} in its own style. Zones draw last to first, so
 * the first zone (the core) sits on top and its outline wins on a shared border.
 */
export function drawTileAreaZones(
    gr: IAbilityPreviewGraphics,
    zones: readonly TileAreaZoneCells[],
    opts?: { gridLines?: boolean },
): void {
    for (let i = zones.length - 1; i >= 0; i--) drawTileAreaTelegraph(gr, zones[i]!.cells, zones[i]!.style, opts);
}

/**
 * Filled arrow centred on `center` (world px) pointing along the unit direction (dirCol, dirRow).
 * Used by direction picks to show where a slide or punch will go.
 */
export function drawArrow(
    gr: IAbilityPreviewGraphics,
    center: { x: number; y: number },
    dirCol: number,
    dirRow: number,
    color: number,
): void {
    const length = 24;
    const headLen = 11;
    const headHalf = 10;
    const shaftHalf = 3.5;
    const px = -dirRow;
    const py = dirCol;
    const tail = { x: center.x - dirCol * length / 2, y: center.y - dirRow * length / 2 };
    const tip = { x: center.x + dirCol * length / 2, y: center.y + dirRow * length / 2 };
    const base = { x: tip.x - dirCol * headLen, y: tip.y - dirRow * headLen };
    const pts = [
        { x: tail.x + px * shaftHalf, y: tail.y + py * shaftHalf },
        { x: base.x + px * shaftHalf, y: base.y + py * shaftHalf },
        { x: base.x + px * headHalf, y: base.y + py * headHalf },
        tip,
        { x: base.x - px * headHalf, y: base.y - py * headHalf },
        { x: base.x - px * shaftHalf, y: base.y - py * shaftHalf },
        { x: tail.x - px * shaftHalf, y: tail.y - py * shaftHalf },
    ];
    const path = (): void => {
        gr.moveTo(pts[0]!.x, pts[0]!.y);
        for (let i = 1; i < pts.length; i++) gr.lineTo(pts[i]!.x, pts[i]!.y);
        gr.lineTo(pts[0]!.x, pts[0]!.y);
    };
    path();
    gr.fill({ color, alpha: 0.85 });
    path();
    gr.stroke({ color: 0xffffff, width: 1.5, alpha: 0.9 });
}

/** Result of clamping a target position to max range from caster. */
export interface ClampedRangeResult {
    endX: number;
    endY: number;
    dist: number;
    dirX: number;
    dirY: number;
}

/**
 * Clamp a direction (from caster to target) to max distance.
 * Returns the end point and normalized direction.
 */
export function clampToMaxRange(
    caster: { x: number; y: number },
    target: { x: number; y: number },
    maxDistance: number,
): ClampedRangeResult {
    const dx = target.x - caster.x;
    const dy = target.y - caster.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const lineLength = Math.min(dist || maxDistance, maxDistance);
    const dirX = dist > 0 ? dx / dist : 1;
    const dirY = dist > 0 ? dy / dist : 0;
    return {
        endX: caster.x + dirX * lineLength,
        endY: caster.y + dirY * lineLength,
        dist,
        dirX,
        dirY,
    };
}

const DEFAULT_LINE_STROKE = { color: 0xc0c0c0, width: 2, alpha: 0.6 };

/**
 * Draw a line from caster to target, clamped to max distance.
 */
export function drawClampedLine(
    gr: IAbilityPreviewGraphics,
    caster: { x: number; y: number },
    target: { x: number; y: number },
    maxDistance: number,
    stroke: { color: number; width: number; alpha?: number } = DEFAULT_LINE_STROKE,
): void {
    const { endX, endY } = clampToMaxRange(caster, target, maxDistance);
    gr.moveTo(caster.x, caster.y);
    gr.lineTo(endX, endY);
    gr.stroke(stroke);
}

/**
 * Draw a line from caster the full `range` toward target, whatever the target's distance. Pairs with
 * `ProjectileLaunch().withTravelFullRange()`, whose projectile always flies its whole range.
 */
export function drawFullRangeLine(
    gr: IAbilityPreviewGraphics,
    caster: { x: number; y: number },
    target: { x: number; y: number },
    range: number,
    stroke: { color: number; width: number; alpha?: number } = DEFAULT_LINE_STROKE,
): void {
    const { dirX, dirY } = clampToMaxRange(caster, target, range);
    gr.moveTo(caster.x, caster.y);
    gr.lineTo(caster.x + dirX * range, caster.y + dirY * range);
    gr.stroke(stroke);
}

/**
 * Filled pill shape along a world segment — same cross-section as {@link ThickLineHitbox.renderTargetingPreview}
 * (`lineThickness` = full width perpendicular to the segment; matches thick-line hit checks).
 */
export function drawThickLineSegmentCapsule(
    gr: IAbilityPreviewGraphics,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    lineThickness: number,
    style: {
        fillColor: number;
        fillAlpha: number;
        strokeColor: number;
        strokeAlpha: number;
        strokeWidth: number;
    },
): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 1e-6) return;
    const half = lineThickness / 2;
    const perpX = (-dy / len) * half;
    const perpY = (dx / len) * half;
    gr.moveTo(x0 + perpX, y0 + perpY);
    gr.lineTo(x0 - perpX, y0 - perpY);
    gr.lineTo(x1 - perpX, y1 - perpY);
    gr.lineTo(x1 + perpX, y1 + perpY);
    gr.lineTo(x0 + perpX, y0 + perpY);
    gr.fill({ color: style.fillColor, alpha: style.fillAlpha });
    gr.stroke({ color: style.strokeColor, width: style.strokeWidth, alpha: style.strokeAlpha });
}

/** Multiply RGB channels for a darker preview stroke. */
function dimPreviewColor(color: number, factor: number): number {
    const r = Math.min(255, Math.round(((color >> 16) & 0xff) * factor));
    const g = Math.min(255, Math.round(((color >> 8) & 0xff) * factor));
    const b = Math.min(255, Math.round((color & 0xff) * factor));
    return (r << 16) | (g << 8) | b;
}

/** Inner timing stroke: between full tint and outer dim — readable but calmer than base colour. */
const CHARGE_TIMING_INNER_DIM = 0.78;

/**
 * Edge-to-edge width for a charge telegraph. Hit tests use `capsuleRadius` as the distance from the
 * path centerline; {@link drawChargeCapsuleTimingTelegraph} takes the full width.
 */
export function chargeCapsuleTelegraphWidth(capsuleRadius: number): number {
    return capsuleRadius * 2;
}

/**
 * How a charge telegraph's inner timing rectangle grows over the windup.
 * - `'length'` (default): full width from the start; only its length grows, from the caster to the far end.
 * - `'trackThenLength'`: two stages keyed off the cast's tracking window (`trackingWindowEnd`). While the cast
 *   is still tracking, the rectangle expands (it widens from nothing to full width as it lengthens); once the aim
 *   locks in, its width holds and it only gets longer until the lunge.
 */
export type ChargeTelegraphGrowth = 'length' | 'trackThenLength';

/**
 * Inner timing rectangle size as fractions (0-1) of the full capsule: `lengthT` along the segment, `widthT` across
 * it. Length grows linearly over `[0, prefireTime]`; width grows linearly over `[0, trackingEnd]` and is full after
 * (`trackingEnd` <= 0: always full, the plain `'length'` growth).
 */
export function chargeTimingRectProgress(
    elapsed: number,
    prefireTime: number,
    trackingEnd = 0,
): { lengthT: number; widthT: number } {
    const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
    return {
        lengthT: prefireTime > 0 ? clamp01(elapsed / prefireTime) : 1,
        widthT: trackingEnd > 0 ? clamp01(elapsed / trackingEnd) : 1,
    };
}

/**
 * Charge-style capsule telegraph: soft fill, outer border uses the dimmed hue with alpha ramp,
 * inner timing ring is **stroke only**, stretched along the segment from the caster toward the far end as `elapsed` approaches `prefireTime`.
 * With `style.trackingEnd` it also widens until then (two-stage `'trackThenLength'` growth; see {@link chargeTimingRectProgress}).
 */
export function drawChargeCapsuleTimingTelegraph(
    gr: IAbilityPreviewGraphics,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    lineThickness: number,
    elapsed: number,
    prefireTime: number,
    color: number,
    style?: {
        fillAlpha?: number;
        /** Outer stroke alpha at cast start (should be slightly above `fillAlpha`). */
        outerStrokeAlphaStart?: number;
        outerStrokeAlphaEnd?: number;
        innerStrokeWidth?: number;
        outerStrokeWidth?: number;
        /**
         * Cast seconds at which tracking ends (`trackingWindowEnd`): the inner timing ring widens from nothing to
         * full width until then, then only lengthens. Omitted or 0: full width throughout.
         */
        trackingEnd?: number;
    },
): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 1e-6) return;

    const half = lineThickness / 2;
    const perpX = (-dy / len) * half;
    const perpY = (dx / len) * half;

    const corners = [
        { x: x0 + perpX, y: y0 + perpY },
        { x: x0 - perpX, y: y0 - perpY },
        { x: x1 - perpX, y: y1 - perpY },
        { x: x1 + perpX, y: y1 + perpY },
    ];

    const fillAlpha = style?.fillAlpha ?? 0.28;
    const outerStart = style?.outerStrokeAlphaStart ?? fillAlpha + 0.1;
    const outerEnd = style?.outerStrokeAlphaEnd ?? 0.88;
    const innerW = style?.innerStrokeWidth ?? 2;
    const outerW = style?.outerStrokeWidth ?? 2;

    const { lengthT: expandT, widthT } = chargeTimingRectProgress(elapsed, prefireTime, style?.trackingEnd ?? 0);
    const outerStrokeAlpha = outerStart + (outerEnd - outerStart) * expandT;

    const fillC = corners[0]!;
    gr.moveTo(fillC.x, fillC.y);
    for (let i = 1; i < 4; i++) {
        const p = corners[i]!;
        gr.lineTo(p.x, p.y);
    }
    gr.lineTo(fillC.x, fillC.y);
    gr.fill({ color, alpha: fillAlpha });

    const o0 = corners[0]!;
    gr.moveTo(o0.x, o0.y);
    for (let i = 1; i < 4; i++) {
        const p = corners[i]!;
        gr.lineTo(p.x, p.y);
    }
    gr.lineTo(o0.x, o0.y);
    const borderDim = dimPreviewColor(color, 0.52);
    gr.stroke({ color: borderDim, width: outerW, alpha: outerStrokeAlpha });

    if (expandT > 1e-4) {
        const fx = x0 + expandT * (x1 - x0);
        const fy = y0 + expandT * (y1 - y0);
        const ipx = perpX * widthT;
        const ipy = perpY * widthT;
        const nearLx = x0 + ipx;
        const nearLy = y0 + ipy;
        const nearRx = x0 - ipx;
        const nearRy = y0 - ipy;
        const farLx = fx + ipx;
        const farLy = fy + ipy;
        const farRx = fx - ipx;
        const farRy = fy - ipy;

        gr.moveTo(nearLx, nearLy);
        gr.lineTo(farLx, farLy);
        gr.lineTo(farRx, farRy);
        gr.lineTo(nearRx, nearRy);
        gr.lineTo(nearLx, nearLy);
        const timingColor = dimPreviewColor(color, CHARGE_TIMING_INNER_DIM);
        gr.stroke({ color: timingColor, width: innerW, alpha: 0.92 });
    }
}

/**
 * Draw range rings (min optional, max required) around a center point.
 */
export function drawRangeRings(
    gr: IAbilityPreviewGraphics,
    centerX: number,
    centerY: number,
    minRadius: number,
    maxRadius: number,
    options?: { fillAlpha?: number; strokeColor?: number; strokeAlpha?: number },
): void {
    const fillAlpha = options?.fillAlpha ?? 0.15;
    const strokeColor = options?.strokeColor ?? 0xc86464;
    const strokeAlpha = options?.strokeAlpha ?? 0.7;

    gr.circle(centerX, centerY, maxRadius);
    if (fillAlpha > 0) {
        gr.fill({ color: 0xd3d3d3, alpha: fillAlpha });
    }
    if (minRadius > 0) {
        gr.circle(centerX, centerY, minRadius);
        gr.stroke({ color: strokeColor, width: 2, alpha: strokeAlpha * 0.85 });
    }
    gr.circle(centerX, centerY, maxRadius);
    gr.stroke({ color: strokeColor, width: 2, alpha: strokeAlpha });
}

const DEFAULT_CROSSHAIR_STROKE = { color: 0xff6464, width: 2, alpha: 0.95 };

/**
 * Draw a crosshair at (x, y).
 */
export function drawCrosshair(
    gr: IAbilityPreviewGraphics,
    x: number,
    y: number,
    size: number = 16,
    stroke: { color: number; width: number; alpha?: number } = DEFAULT_CROSSHAIR_STROKE,
): void {
    gr.moveTo(x - size, y);
    gr.lineTo(x + size, y);
    gr.moveTo(x, y - size);
    gr.lineTo(x, y + size);
    gr.stroke(stroke);
}

/** Signature for renderTargetingPreview used by presets. */
export type RenderTargetingPreviewFn = (
    gr: IAbilityPreviewGraphics,
    caster: Unit,
    currentTargets: ResolvedTarget[],
    mouseWorld: { x: number; y: number },
    units: Unit[],
    gameState?: unknown,
) => void;

/** Read terrain from the engine passed as `gameState` in preview callbacks. */
export function getTerrainManagerFromGameState(gameState?: unknown): TerrainManager | null {
    if (!gameState || typeof gameState !== 'object' || !('terrainManager' in gameState)) {
        return null;
    }
    return (gameState as { terrainManager?: TerrainManager | null }).terrainManager ?? null;
}

/**
 * Terrain-aware displacement toward a pixel target — same math as `DashBehaviour` /
 * `applyForcedDisplacementToward`. Use for previews and windup endpoint calculation.
 */
export function resolveTerrainAwareMovementDisplacement(
    originX: number,
    originY: number,
    towardX: number,
    towardY: number,
    maxDistance: number,
    gameState?: unknown,
    collisionStep: number = 4,
    travelFullDistance = false,
): ForcedDisplacement {
    return computeForcedDisplacement(
        originX,
        originY,
        towardX,
        towardY,
        maxDistance,
        {
            terrainManager: getTerrainManagerFromGameState(gameState),
            step: collisionStep,
            ...(travelFullDistance ? { travelFullDistance: true } : {}),
        },
    );
}

export interface TerrainAwareMovementLineStyle {
    lineStroke: { color: number; width: number; alpha?: number };
    endpointRingStroke?: { color: number; width: number; alpha?: number };
    endpointRadiusScale?: number;
}

const DEFAULT_MOVEMENT_LINE_STROKE = { color: 0xc0c0c0, width: 2, alpha: 0.6 };

/**
 * Draw a terrain-aware dash line from origin toward target. Returns endpoint and distance moved.
 */
export function drawTerrainAwareMovementLine(
    gr: IAbilityPreviewGraphics,
    originX: number,
    originY: number,
    towardX: number,
    towardY: number,
    maxDistance: number,
    options: {
        gameState?: unknown;
        collisionStep?: number;
        style?: Partial<TerrainAwareMovementLineStyle>;
        endpointRadius?: number;
        /** Draw the full `maxDistance` along the aim, even when the aim point is closer. */
        travelFullDistance?: boolean;
        /** Who dashes: on a chain the line stops where the chain does. */
        mover?: Unit;
    } = {},
): ForcedDisplacement & { endX: number; endY: number } {
    const free = resolveTerrainAwareMovementDisplacement(
        originX,
        originY,
        towardX,
        towardY,
        maxDistance,
        options.gameState,
        options.collisionStep ?? 4,
        options.travelFullDistance ?? false,
    );
    const dash = options.mover ? holdDashOnChain(options.mover, free, options.gameState, options.collisionStep ?? 4) : free;
    return drawMovementLine(gr, originX, originY, dash, options);
}

/**
 * Draw a dash line for a displacement already resolved by the caller (e.g. a `DashBehaviour` with its own
 * collision rules). Same look as {@link drawTerrainAwareMovementLine}. Returns endpoint and distance moved.
 */
export function drawMovementLine(
    gr: IAbilityPreviewGraphics,
    originX: number,
    originY: number,
    displacement: ForcedDisplacement,
    options: { style?: Partial<TerrainAwareMovementLineStyle>; endpointRadius?: number } = {},
): ForcedDisplacement & { endX: number; endY: number } {
    const { dx, dy, distance } = displacement;
    if (distance <= 0) {
        return { dx: 0, dy: 0, distance: 0, endX: originX, endY: originY };
    }
    const endX = originX + dx;
    const endY = originY + dy;
    const lineStroke = options.style?.lineStroke ?? DEFAULT_MOVEMENT_LINE_STROKE;
    gr.moveTo(originX, originY);
    gr.lineTo(endX, endY);
    gr.stroke(lineStroke);

    const ringRadius = options.endpointRadius ?? 0;
    if (ringRadius > 0) {
        const ringStroke = options.style?.endpointRingStroke ?? {
            color: lineStroke.color,
            width: 2,
            alpha: 0.8,
        };
        gr.circle(endX, endY, ringRadius);
        gr.stroke(ringStroke);
    }

    return { dx, dy, distance, endX, endY };
}

/** Draw a faint X at the caster when a pet-sourced command has no living pets. */
export function drawNoPetSourceFizzle(
    gr: IAbilityPreviewGraphics,
    caster: Unit,
): void {
    gr.moveTo(caster.x - 8, caster.y - 8);
    gr.lineTo(caster.x + 8, caster.y + 8);
    gr.moveTo(caster.x + 8, caster.y - 8);
    gr.lineTo(caster.x - 8, caster.y + 8);
    gr.stroke({ color: 0x888888, width: 2, alpha: 0.5 });
}

export interface PetSourcedMovementPreviewOptions {
    maxDistance: number;
    collisionStep?: number;
    style?: Partial<TerrainAwareMovementLineStyle>;
}

/**
 * Preset: command card that orders a pet dash (e.g. Sic 'em → Pounce).
 * Origin = `resolveAbilitySourceUnits` (nearest pet to aim point), not the caster.
 * Path = terrain-aware displacement matching the delegate ability's `DashBehaviour`.
 */
export function createPetSourcedMovementPreview(
    ability: { abilitySource: PetAbilitySource },
    options: PetSourcedMovementPreviewOptions,
): RenderTargetingPreviewFn {
    const collisionStep = options.collisionStep ?? 4;
    return (gr, caster, _currentTargets, mouseWorld, units, gameState) => {
        gr.clear();
        const sourcePets = resolveAbilitySourceUnits(ability, caster, units, mouseWorld, asCastPriorityEngine(gameState));
        const pet = sourcePets[0];
        if (!pet) {
            drawNoPetSourceFizzle(gr, caster);
            return;
        }
        drawTerrainAwareMovementLine(
            gr,
            pet.x,
            pet.y,
            mouseWorld.x,
            mouseWorld.y,
            options.maxDistance,
            {
                gameState,
                collisionStep,
                style: options.style,
                endpointRadius: pet.radius * (options.style?.endpointRadiusScale ?? 1.1),
            },
        );
    };
}

export interface PetAnchoredAreaPreviewOptions {
    /** The command's `abilitySource` (its `requiresAbilityId` narrows the pet, as the cast does). */
    abilitySource: PetAbilitySource;
    /** The select's `maxRangeFromAnchor`: the aim point is clamped this far from the pet. */
    maxRangeFromPet: number;
    /** Radius of the ring drawn round the landing point (e.g. where summoned units appear). */
    areaRadius: number;
    /** An enemy within this of the aim point (edge distance) is the one hit: the ring centres on it, with a crosshair. */
    snapRadius: number;
    color: number;
}

/**
 * Preset: command card with an `anchorUnit: 'casterPet'` select whose pet acts in an area round the aim
 * (Displacement Strike's clone ring). Origin = the free pet the command will use (`resolveCasterPetAnchor`),
 * never the caster; with none, the fizzle X. The renderer already draws the clamped line from the pet, so this
 * adds the ring round the landing point, snapped onto the enemy the pet would strike there.
 */
export function createPetAnchoredAreaPreview(options: PetAnchoredAreaPreviewOptions): RenderTargetingPreviewFn {
    const anchorOpts = petAnchorOptionsOf({ abilitySource: options.abilitySource });
    return (gr, caster, _currentTargets, mouseWorld, units, gameState) => {
        const pet = gameState ? resolveCasterPetAnchor(caster, gameState, { ...anchorOpts, requireFree: true }) : null;
        if (!pet) {
            drawNoPetSourceFizzle(gr, caster);
            return;
        }
        const { endX, endY } = clampToMaxRange(pet, mouseWorld, options.maxRangeFromPet);
        const enemy = findNearestEnemyInArea(units, pet, { x: endX, y: endY }, options.snapRadius);
        const center = enemy ? { x: enemy.x, y: enemy.y } : { x: endX, y: endY };
        gr.circle(center.x, center.y, options.areaRadius);
        gr.fill({ color: options.color, alpha: 0.12 });
        gr.circle(center.x, center.y, options.areaRadius);
        gr.stroke({ color: options.color, width: 2, alpha: 0.7 });
        if (enemy) {
            drawCrosshair(gr, enemy.x, enemy.y, 12, { color: options.color, width: 2, alpha: 0.95 });
            gr.markUnitHighlighted?.(enemy.id);
        }
    };
}

/**
 * Preset: Pixel-target ability with max range. Draws a clamped line from caster to mouse.
 * Use for abilities that target a point within maxDistance (e.g. Throw Knife, Dodge).
 */
export function createPixelTargetPreview(maxDistance: number): RenderTargetingPreviewFn {
    return (gr, caster, _currentTargets, mouseWorld, _units) => {
        gr.clear();
        drawClampedLine(gr, caster, mouseWorld, maxDistance);
    };
}

/** Options for {@link createChargeCapsuleTargetPreview}. */
export interface ChargeCapsuleTargetPreviewOptions {
    /** Full dash telegraph length (matches active windup capsule, e.g. radius + baseMaxRange). */
    getDashLength: (caster: Unit) => number;
    /** Edge-to-edge capsule width (matches the active telegraph; twice the hit radius). */
    getCapsuleThickness: (caster: Unit) => number;
    /** Fill/stroke hue; default gray so it reads as aim, not the live telegraph. */
    color?: number;
}

/**
 * Preset: Ground-aim charge. Draws the same capsule as the active charge telegraph at full
 * dash length in the mouse direction, in gray (no timing expand animation).
 */
export function createChargeCapsuleTargetPreview(
    options: ChargeCapsuleTargetPreviewOptions,
): RenderTargetingPreviewFn {
    const color = options.color ?? 0xa0a0a0;
    return (gr, caster, _currentTargets, mouseWorld, _units) => {
        gr.clear();
        const dx = mouseWorld.x - caster.x;
        const dy = mouseWorld.y - caster.y;
        const dist = Math.hypot(dx, dy);
        const dirX = dist > 1e-6 ? dx / dist : 1;
        const dirY = dist > 1e-6 ? dy / dist : 0;
        const lineLen = options.getDashLength(caster);
        if (lineLen <= 1e-6) return;
        const endX = caster.x + dirX * lineLen;
        const endY = caster.y + dirY * lineLen;
        const thickness = options.getCapsuleThickness(caster);
        // elapsed === prefireTime → fully expanded capsule, same shape as windup telegraph.
        drawChargeCapsuleTimingTelegraph(
            gr,
            caster.x,
            caster.y,
            endX,
            endY,
            thickness,
            1,
            1,
            color,
        );
    };
}

/**
 * A dash of a chained caster ends inside its chain (`chainBind`), and before a wall on the way there, as
 * `DashBehaviour.resolveDisplacement` plans it. Unchanged for a caster without a chain.
 */
function holdDashOnChain(caster: Unit, dash: ForcedDisplacement, gameState: unknown, collisionStep: number): ForcedDisplacement {
    if (!gameState || !chainOn(caster)) return dash;
    const end = clampToChain(gameState as AbilityEngineContext, caster, caster.x + dash.dx, caster.y + dash.dy);
    const dx = end.x - caster.x;
    const dy = end.y - caster.y;
    if (Math.hypot(dx - dash.dx, dy - dash.dy) < 1e-6) return dash;
    return resolveTerrainAwareMovementDisplacement(
        caster.x, caster.y, end.x, end.y, Math.hypot(dx, dy), gameState, collisionStep, false,
    );
}

/**
 * Preset: Terrain-aware pixel-target preview for dash/movement abilities.
 * Uses computeForcedDisplacement to show the actual reachable endpoint after terrain collision,
 * matching how DashBehaviour resolves movement at runtime. On a chain the line stops where the chain does.
 */
export function createMovementTargetPreview(
    maxDistance: number,
    collisionStep: number = 4,
): RenderTargetingPreviewFn {
    return (gr, caster, _currentTargets, mouseWorld, _units, gameState) => {
        gr.clear();
        drawTerrainAwareMovementLine(
            gr,
            caster.x,
            caster.y,
            mouseWorld.x,
            mouseWorld.y,
            maxDistance,
            { gameState, collisionStep, mover: caster },
        );
    };
}

/**
 * Preset: Cone target preview with distance-based inaccuracy as half-angle.
 * Use for gun abilities (Pistol, SMG, Shotgun) that use getDistanceBasedInaccuracy.
 */
export function createConeTargetPreviewWithDistanceInaccuracy(
    maxDistance: number,
    baseInaccuracy: number,
    options?: { strokeColor?: number },
): RenderTargetingPreviewFn {
    return createConeTargetPreview({
        maxDistance,
        strokeColor: options?.strokeColor,
        getHalfAngle(caster, mouseWorld) {
            const dx = mouseWorld.x - caster.x;
            const dy = mouseWorld.y - caster.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            return getDistanceBasedInaccuracy(dist, baseInaccuracy);
        },
    });
}

/** Options for cone pixel target preview (for guns, shotguns, etc.). */
export interface ConeTargetPreviewOptions {
    /** Maximum distance from caster to preview end. */
    maxDistance: number;
    /** Total cone angle in radians (centered on mouse direction). Used when getHalfAngle is not provided. */
    coneAngleRad?: number;
    /**
     * Optional dynamic half-angle provider. When set, this is used instead of coneAngleRad / 2,
     * so callers can plug in distance-based inaccuracy (e.g. getDistanceBasedInaccuracy).
     */
    getHalfAngle?: (caster: Unit, mouseWorld: { x: number; y: number }) => number;
    /** Optional stroke color for cone boundary lines. */
    strokeColor?: number;
}

/**
 * Preset: Pixel target with a cone preview showing potential spread (used for SMG/shotgun).
 * Draws only the two boundary lines at +/- half cone angle (no center line).
 */
export function createConeTargetPreview(options: ConeTargetPreviewOptions): RenderTargetingPreviewFn {
    const { maxDistance, coneAngleRad = 0, getHalfAngle, strokeColor = 0xb0b0b0 } = options;
    return (gr, caster, _currentTargets, mouseWorld, _units) => {
        gr.clear();
        const { dirX, dirY } = clampToMaxRange(caster, mouseWorld, maxDistance);
        const halfAngle = getHalfAngle ? getHalfAngle(caster, mouseWorld) : coneAngleRad / 2;

        const baseAngle = Math.atan2(dirY, dirX);
        const leftAngle = baseAngle - halfAngle;
        const rightAngle = baseAngle + halfAngle;
        const leftEndX = caster.x + Math.cos(leftAngle) * maxDistance;
        const leftEndY = caster.y + Math.sin(leftAngle) * maxDistance;
        const rightEndX = caster.x + Math.cos(rightAngle) * maxDistance;
        const rightEndY = caster.y + Math.sin(rightAngle) * maxDistance;

        // Boundary lines only
        gr.moveTo(caster.x, caster.y);
        gr.lineTo(leftEndX, leftEndY);
        gr.moveTo(caster.x, caster.y);
        gr.lineTo(rightEndX, rightEndY);
        gr.stroke({ color: strokeColor, width: 1.5, alpha: 0.7 });
    };
}

/** Options for createArcTargetPreview. Arc is drawn from caster toward mouse direction. */
export interface ArcTargetPreviewOptions {
    /** Arc angle in degrees (e.g. 120 for a 120° wedge). */
    arcDeg: number;
    /** Inner radius offset from caster.radius (default 0). */
    innerOffset?: number;
    /** Outer radius = caster.radius + outerThickness (default 5). */
    outerThickness?: number;
    /** Arc path segments (default 24). */
    segments?: number;
    fillColor?: number;
    fillAlpha?: number;
    strokeColor?: number;
    strokeWidth?: number;
    strokeAlpha?: number;
}

const DEFAULT_ARC_FILL = { color: 0x6b8e6b, alpha: 0.7 };
const DEFAULT_ARC_STROKE = { color: 0x4a6b4a, width: 2, alpha: 0.9 };

/**
 * Preset: Direction (pixel) target drawn as an arc wedge from caster toward mouse.
 * Arc looks like the "active" shield/block preview: inner/outer radii, filled and stroked.
 * Use for abilities that target a direction and show a blocking arc (e.g. Raise Shield).
 */
export function createArcTargetPreview(options: ArcTargetPreviewOptions): RenderTargetingPreviewFn {
    const arcDeg = options.arcDeg;
    const arcRad = (arcDeg * Math.PI) / 180;
    const halfArcRad = arcRad / 2;
    const innerOffset = options.innerOffset ?? 0;
    const outerThickness = options.outerThickness ?? 5;
    const segments = options.segments ?? 24;
    const fillColor = options.fillColor ?? DEFAULT_ARC_FILL.color;
    const fillAlpha = options.fillAlpha ?? DEFAULT_ARC_FILL.alpha;
    const strokeColor = options.strokeColor ?? DEFAULT_ARC_STROKE.color;
    const strokeWidth = options.strokeWidth ?? DEFAULT_ARC_STROKE.width;
    const strokeAlpha = options.strokeAlpha ?? DEFAULT_ARC_STROKE.alpha;

    return (gr, caster, _currentTargets, mouseWorld, _units) => {
        const dx = mouseWorld.x - caster.x;
        const dy = mouseWorld.y - caster.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist === 0) return;
        const centerAngle = Math.atan2(dy, dx);
        const startAngle = centerAngle - halfArcRad;
        const innerR = caster.radius + innerOffset;
        const outerR = caster.radius + outerThickness;

        gr.clear();
        gr.moveTo(
            caster.x + outerR * Math.cos(startAngle),
            caster.y + outerR * Math.sin(startAngle),
        );
        for (let i = 1; i <= segments; i++) {
            const t = i / segments;
            const a = startAngle + t * arcRad;
            gr.lineTo(caster.x + outerR * Math.cos(a), caster.y + outerR * Math.sin(a));
        }
        for (let i = segments - 1; i >= 0; i--) {
            const t = i / segments;
            const a = startAngle + t * arcRad;
            gr.lineTo(caster.x + innerR * Math.cos(a), caster.y + innerR * Math.sin(a));
        }
        gr.lineTo(
            caster.x + outerR * Math.cos(startAngle),
            caster.y + outerR * Math.sin(startAngle),
        );
        gr.fill({ color: fillColor, alpha: fillAlpha });
        gr.stroke({ color: strokeColor, width: strokeWidth, alpha: strokeAlpha });
    };
}

/**
 * Draw an arc wedge (inner/outer radius, half-angle) for active previews (e.g. Raise Shield).
 */
export function drawArcWedge(
    gr: IAbilityPreviewGraphics,
    centerX: number,
    centerY: number,
    centerAngleRad: number,
    halfArcRad: number,
    innerR: number,
    outerR: number,
    segments: number = 24,
    options: { fillColor?: number; fillAlpha?: number; strokeColor?: number; strokeWidth?: number; strokeAlpha?: number } = {},
): void {
    const fillColor = options.fillColor ?? 0x6b8e6b;
    const fillAlpha = options.fillAlpha ?? 0.7;
    const strokeColor = options.strokeColor ?? 0x4a6b4a;
    const strokeWidth = options.strokeWidth ?? 2;
    const strokeAlpha = options.strokeAlpha ?? 0.9;
    const startAngle = centerAngleRad - halfArcRad;
    const arcRad = halfArcRad * 2;
    gr.moveTo(centerX + outerR * Math.cos(startAngle), centerY + outerR * Math.sin(startAngle));
    for (let i = 1; i <= segments; i++) {
        const t = i / segments;
        const a = startAngle + t * arcRad;
        gr.lineTo(centerX + outerR * Math.cos(a), centerY + outerR * Math.sin(a));
    }
    for (let i = segments - 1; i >= 0; i--) {
        const t = i / segments;
        const a = startAngle + t * arcRad;
        gr.lineTo(centerX + innerR * Math.cos(a), centerY + innerR * Math.sin(a));
    }
    gr.lineTo(centerX + outerR * Math.cos(startAngle), centerY + outerR * Math.sin(startAngle));
    gr.fill({ color: fillColor, alpha: fillAlpha });
    gr.stroke({ color: strokeColor, width: strokeWidth, alpha: strokeAlpha });
}

/**
 * Draw a cone slice (wedge between min and max radius) for active previews (e.g. enemy melee telegraph).
 */
/**
 * Small outward-pointing triangle beside a unit showing which way it faces: base corners at
 * `innerR` and +/-`halfSpreadRad` around `angleRad`, apex at `outerR` along it.
 */
export function drawFacingIndicator(
    gr: IAbilityPreviewGraphics,
    centerX: number,
    centerY: number,
    angleRad: number,
    halfSpreadRad: number,
    innerR: number,
    outerR: number,
    style: { fillColor: number; fillAlpha: number; strokeColor: number; strokeAlpha: number },
): void {
    const at = (angle: number, r: number) => ({ x: centerX + Math.cos(angle) * r, y: centerY + Math.sin(angle) * r });
    const left = at(angleRad - halfSpreadRad, innerR);
    const right = at(angleRad + halfSpreadRad, innerR);
    const apex = at(angleRad, outerR);
    gr.moveTo(left.x, left.y);
    gr.lineTo(apex.x, apex.y);
    gr.lineTo(right.x, right.y);
    gr.lineTo(left.x, left.y);
    gr.fill({ color: style.fillColor, alpha: style.fillAlpha });
    gr.stroke({ color: style.strokeColor, width: 1.5, alpha: style.strokeAlpha });
}

export function drawConeSlice(
    gr: IAbilityPreviewGraphics,
    centerX: number,
    centerY: number,
    angleRad: number,
    halfAngleRad: number,
    minR: number,
    maxR: number,
    options: {
        fillColor?: number;
        fillAlpha?: number;
        strokeColor?: number;
        strokeAlpha?: number;
        strokeWidth?: number;
        /** When true, only fill is drawn (no outline). */
        omitStroke?: boolean;
    } = {},
): void {
    const fillColor = options.fillColor ?? 0xff0000;
    const fillAlpha = options.fillAlpha ?? 0.2;
    const strokeColor = options.strokeColor ?? 0xff0000;
    const strokeAlpha = options.strokeAlpha ?? 0.45;
    const strokeWidth = options.strokeWidth ?? 2;
    const omitStroke = options.omitStroke ?? false;
    const startAngle = angleRad - halfAngleRad;
    const endAngle = angleRad + halfAngleRad;
    gr.moveTo(centerX + Math.cos(startAngle) * maxR, centerY + Math.sin(startAngle) * maxR);
    gr.lineTo(centerX + Math.cos(endAngle) * maxR, centerY + Math.sin(endAngle) * maxR);
    gr.lineTo(centerX + Math.cos(endAngle) * minR, centerY + Math.sin(endAngle) * minR);
    gr.lineTo(centerX + Math.cos(startAngle) * minR, centerY + Math.sin(startAngle) * minR);
    gr.lineTo(centerX + Math.cos(startAngle) * maxR, centerY + Math.sin(startAngle) * maxR);
    gr.fill({ color: fillColor, alpha: fillAlpha });
    if (!omitStroke && strokeWidth > 0) {
        gr.stroke({ color: strokeColor, width: strokeWidth, alpha: strokeAlpha });
    }
}

/** Faint red for enemy projected-hitbox outline before the strike. */
const ENEMY_HITBOX_TELEGRAPH_BORDER_FAINT = 0.14;

/** Alpha for the expanding inner fill (cone / quad) before it reaches full footprint. */
const ENEMY_HITBOX_TELEGRAPH_EXPAND_FILL = 0.38;

/**
 * Progress 0→1 from cast start to `prefireTime` (expanding inner shape); stays at 1 after.
 */
export function enemyHitboxTelegraphExpandT(elapsed: number, prefireTime: number): number {
    if (prefireTime <= 0) return 1;
    return Math.min(1, elapsed / prefireTime);
}

/**
 * Outer border alpha: faint early, ramps to 1 at `prefireTime`, stays 1 until `holdFullRedUntil`,
 * then eases back to a readable faint outline for any remaining cast time.
 */
export function enemyHitboxTelegraphBorderAlpha(
    elapsed: number,
    prefireTime: number,
    holdFullRedUntil: number,
): number {
    if (prefireTime <= 0) return 1;
    if (elapsed < prefireTime) {
        const t = elapsed / prefireTime;
        return ENEMY_HITBOX_TELEGRAPH_BORDER_FAINT + (1 - ENEMY_HITBOX_TELEGRAPH_BORDER_FAINT) * t;
    }
    if (elapsed < holdFullRedUntil) return 1;
    return 0.22;
}

export interface EnemyConeTelegraphOptions {
    /** Color for fills and strokes (default red). */
    color?: number;
    /** Seconds after prefire where the border stays fully red (e.g. impact flash). */
    holdFullRedUntilOffset?: number;
    /** Extra fill alpha on the full-size slice during the hold window (melee “flash”). */
    flashFillBoost?: number;
}

/**
 * Enemy cone / annular-sector telegraph: faint full outline, vibrant fill expanding from the
 * middle radius to the final ring, border alpha hits 1 when damage fires, then stays red until
 * `holdFullRedUntilOffset` after prefire.
 */
export function drawEnemyConeHitboxTelegraph(
    gr: IAbilityPreviewGraphics,
    centerX: number,
    centerY: number,
    angleRad: number,
    halfAngleRad: number,
    minR: number,
    maxR: number,
    elapsed: number,
    prefireTime: number,
    options?: EnemyConeTelegraphOptions,
): void {
    const color = options?.color ?? 0xff0000;
    const holdEnd = prefireTime + (options?.holdFullRedUntilOffset ?? 0);
    const expandT = enemyHitboxTelegraphExpandT(elapsed, prefireTime);
    const borderA = enemyHitboxTelegraphBorderAlpha(elapsed, prefireTime, holdEnd);
    const midR = (minR + maxR) / 2;
    const innerE = midR + (minR - midR) * expandT;
    const outerE = midR + (maxR - midR) * expandT;

    drawConeSlice(gr, centerX, centerY, angleRad, halfAngleRad, innerE, outerE, {
        fillColor: color,
        fillAlpha: ENEMY_HITBOX_TELEGRAPH_EXPAND_FILL,
        strokeColor: color,
        strokeAlpha: 0,
        omitStroke: true,
    });

    const inHold = elapsed >= prefireTime && elapsed < holdEnd;
    const flashBoost = inHold ? (options?.flashFillBoost ?? 0) : 0;
    drawConeSlice(gr, centerX, centerY, angleRad, halfAngleRad, minR, maxR, {
        fillColor: color,
        fillAlpha: 0.08 + flashBoost,
        strokeColor: color,
        strokeAlpha: borderA,
        strokeWidth: 2,
    });
}

/**
 * Convex quad telegraph (e.g. hitbox in world space): expand from center to final corners,
 * same border rules as {@link drawEnemyConeHitboxTelegraph}.
 */
export function drawEnemyConvexQuadHitboxTelegraph(
    gr: IAbilityPreviewGraphics,
    corners: readonly { x: number; y: number }[],
    centerX: number,
    centerY: number,
    elapsed: number,
    prefireTime: number,
    options?: { color?: number; holdFullRedUntilOffset?: number },
): void {
    if (corners.length < 4) return;
    const color = options?.color ?? 0xff0000;
    const holdEnd = prefireTime + (options?.holdFullRedUntilOffset ?? 0);
    const expandT = enemyHitboxTelegraphExpandT(elapsed, prefireTime);
    const borderA = enemyHitboxTelegraphBorderAlpha(elapsed, prefireTime, holdEnd);

    const ex = corners.map((c) => ({
        x: centerX + (c.x - centerX) * expandT,
        y: centerY + (c.y - centerY) * expandT,
    }));

    gr.moveTo(ex[0]!.x, ex[0]!.y);
    for (let i = 1; i < ex.length; i++) {
        gr.lineTo(ex[i]!.x, ex[i]!.y);
    }
    gr.lineTo(ex[0]!.x, ex[0]!.y);
    gr.fill({ color: color, alpha: ENEMY_HITBOX_TELEGRAPH_EXPAND_FILL });

    gr.moveTo(corners[0]!.x, corners[0]!.y);
    for (let i = 1; i < corners.length; i++) {
        gr.lineTo(corners[i]!.x, corners[i]!.y);
    }
    gr.lineTo(corners[0]!.x, corners[0]!.y);
    gr.fill({ color: color, alpha: 0.1 });
    gr.stroke({ color: color, width: 2, alpha: borderA });
}

/**
 * Circular enemy telegraph (slams, stomps, ground bursts): a filled disc growing from the centre to
 * the full blast radius, over a faint full-size disc whose rim follows the same border rules as
 * {@link drawEnemyConeHitboxTelegraph}.
 */
export function drawEnemyCircleHitboxTelegraph(
    gr: IAbilityPreviewGraphics,
    centerX: number,
    centerY: number,
    radius: number,
    elapsed: number,
    prefireTime: number,
    options?: { color?: number; holdFullRedUntilOffset?: number },
): void {
    const color = options?.color ?? 0xff0000;
    const holdEnd = prefireTime + (options?.holdFullRedUntilOffset ?? 0);
    const expandT = enemyHitboxTelegraphExpandT(elapsed, prefireTime);
    const borderA = enemyHitboxTelegraphBorderAlpha(elapsed, prefireTime, holdEnd);
    if (expandT > 0) {
        gr.circle(centerX, centerY, radius * expandT);
        gr.fill({ color, alpha: ENEMY_HITBOX_TELEGRAPH_EXPAND_FILL });
    }
    gr.circle(centerX, centerY, radius);
    gr.fill({ color, alpha: 0.08 });
    gr.stroke({ color, width: 2, alpha: borderA });
}

/** Options for createUnitTargetPreview. */
export interface UnitTargetPreviewOptions {
    getMinRange: (caster: Unit) => number;
    getMaxRange: (caster: Unit) => number;
}

/**
 * Preset: Unit-target ability with min/max range. Draws range rings, line to mouse,
 * and a crosshair on the unit under the cursor when it's a valid enemy target in range.
 */
export function createUnitTargetPreview(options: UnitTargetPreviewOptions): RenderTargetingPreviewFn {
    const { getMinRange, getMaxRange } = options;
    return (gr, caster, _currentTargets, mouseWorld, units) => {
        const minR = getMinRange(caster);
        const maxR = getMaxRange(caster);

        gr.clear();
        drawRangeRings(gr, caster.x, caster.y, minR, maxR);

        gr.moveTo(caster.x, caster.y);
        gr.lineTo(mouseWorld.x, mouseWorld.y);
        gr.stroke({ color: 0xc8c8c8, width: 2, alpha: 0.6 });

        const unitUnderMouse = getUnitAtPosition(mouseWorld, units.filter((u) => !u.isUntargetable()));
        if (unitUnderMouse && areEnemies(caster.teamId, unitUnderMouse.teamId)) {
            const { dist } = clampToMaxRange(caster, unitUnderMouse, maxR);
            if (dist >= minR && dist <= maxR) {
                drawCrosshair(gr, unitUnderMouse.x, unitUnderMouse.y);
                gr.markUnitHighlighted?.(unitUnderMouse.id);
            }
        }
    };
}

/**
 * Telegraph colour for a multi-hit sweep (charges): grey (`TELEGRAPH_STYLES.invalid`) once the sweep
 * has already hit the viewer's unit and so can no longer hurt them, else `baseColor`.
 */
export function sweepTelegraphColorForViewer(
    baseColor: number,
    hitTargetIds: readonly string[],
    engine: ActivePreviewEngineContext | undefined,
): number {
    const viewerId = engine?.getLocalPlayerUnit?.()?.id;
    if (viewerId && hitTargetIds.includes(viewerId)) return TELEGRAPH_STYLES.invalid.color;
    return baseColor;
}
