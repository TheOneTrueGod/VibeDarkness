/*
 * Husk Disease Cloud — a zone-control lob, not an attack on the target. The Husk spits three
 * globs in a line that runs beside its target (turned a fixed angle left or right of it), centred on
 * the target's distance. Each lands as a 2x2 patch of the same `miasma` the Husk trails as it walks.
 * The landing deals no damage. The gas that stays slows the local time of units hostile to the
 * Husk; the Husk's own side, including itself, is left alone. The Husk is heavily slowed only
 * while winding up the lob (`windupMovement`), which ends when the globs launch — not for the
 * life of the gas.
 *
 * The Husk takes the side that already holds less miasma, so repeated casts close in on the target
 * from both sides, narrowing where it can safely walk. Cloud rules (who it slows, for how long) are the
 * `miasma` terrain def; this file decides where the clouds land. Windup and in-flight previews show
 * the same arcs and tiles the globs will cover (Thornbinder Bramble's lob telegraph pattern).
 */

import type {
    AbilityRecoveryRule,
    AbilityStatic,
    ActivePreviewEngineContext,
    AttackBlockedInfo,
    IAbilityPreviewGraphics,
} from '../../../abilities/Ability';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import type { TargetDef } from '../../../abilities/targeting';
import { findMeleeAimPixelInTargets } from '../../../abilities/targeting';
import type { CastBehaviour, CastBehaviourSetupContext } from '../../../abilities/castBehaviourTypes';
import type { ProjectileLaunchBehaviour } from '../../../abilities/CastBehaviours/ProjectileLaunchBehaviour';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { defineAbility } from '../../../abilities/defineAbility';
import { getPixelTargetPosition } from '../../../abilities/targetHelpers';
import { placeTerrain } from '../../../abilities/passiveRunner';
import type { PassivePlaceTerrainEffect } from '../../../abilities/passiveDef';
import {
    pickLeastCoveredSide,
    resolveAngledLine,
    type LineSide,
    type Point,
} from '../../../abilities/projectileLine';
import { drawTileAreaTelegraph } from '../../../abilities/previewHelpers';
import { TELEGRAPH_STYLES } from '../../../abilities/telegraphStyles';
import type { TileCoord } from '../../../abilities/tileAreaHelpers';
import { cellsAroundPoint, rectFootprintAnchor, tileShapes } from '../../../hitboxes/TileAreaHitboxSpec';
import type { EngineContext } from '../../../game/EngineContext';
import type { Projectile } from '../../../game/projectiles/Projectile';
import type { ActiveAbility, ResolvedTarget } from '../../../game/types';
import type { Unit } from '../../../game/units/Unit';
import { getCastElapsedAt } from '../../../game/time/actorClock';
import { MIASMA_CLOUD_SLOW_SEC, MIASMA_DURATION_SEC, MIASMA_EFFECT_TYPE, MIASMA_SLOW_TEMPO } from '../../../game/terrainEffects/terrainEffectDefs';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { type CardDef } from '../../types';
import { AbilityGroupId, formatGroupId } from '../../AbilityGroupId';

export const DISEASE_CLOUD_ABILITY_ID = `${formatGroupId(AbilityGroupId.EnemyHusk)}03`;

/** Projectiles per cast, landing in a line. */
export const DISEASE_CLOUD_PROJECTILE_COUNT = 3;
/** Side of each square patch, in cells (2x2), centred on the grid corner nearest the landing. */
export const DISEASE_CLOUD_PATCH_CELLS = 2;
/** Neighbouring patches touch edge to edge, so the three form one continuous band. */
export const DISEASE_CLOUD_SPACING = CELL_SIZE * DISEASE_CLOUD_PATCH_CELLS;
const DISEASE_CLOUD_SHAPE = tileShapes.rect(DISEASE_CLOUD_PATCH_CELLS, DISEASE_CLOUD_PATCH_CELLS);
/** How far the line is turned away from the target, so the middle patch lands beside it, not on it. */
export const DISEASE_CLOUD_ANGLE_RAD = (35 * Math.PI) / 180;
/** Same lifetime as the Husk's walking trail: all miasma lasts `MIASMA_DURATION_SEC`. */
export const DISEASE_CLOUD_DURATION_SEC = MIASMA_DURATION_SEC;
export const DISEASE_CLOUD_TARGETING_RANGE = 280;
/** Inside this the Husk is better off grasping; the cloud is for keeping distance. */
export const DISEASE_CLOUD_MIN_AI_RANGE = 90;
/** Lock after the globs launch. Short, so a close target is not stuck behind a long recovery. */
export const DISEASE_CLOUD_COOLDOWN_SEC = 0.5;
/** Windup ends / globs launch at this cast elapsed time. */
export const DISEASE_CLOUD_WINDUP_SEC = 1.2;

const LAUNCH_WINDOW = 0.2;
const LAUNCH_END = DISEASE_CLOUD_WINDUP_SEC + LAUNCH_WINDOW;
const COOLDOWN_END = LAUNCH_END + DISEASE_CLOUD_COOLDOWN_SEC;
const PROJECTILE_SPEED = 180;
const PROJECTILE_RADIUS = 6;
const ARC_HEIGHT = 80;
const ARC_PREVIEW_SEGMENTS = 16;
/** Landings nearer than this to the Husk are dropped: a lob cannot land on its thrower. */
const MIN_LANDING_DISTANCE = CELL_SIZE * 1.5;
/** Farthest patch is half a line further than the targeting range. */
const MAX_PROJECTILE_RANGE = DISEASE_CLOUD_TARGETING_RANGE + DISEASE_CLOUD_SPACING;
/** Red lob telegraph — same language as Thornbinder Bramble. */
const CLOUD_TELEGRAPH = TELEGRAPH_STYLES.danger;
const CLOUD_ARC_COLOR = 0xef4444;

const MAX_USES = 2;
const RECOVERIES: AbilityRecoveryRule[] = [
    { chargeType: 'staminaCharge', chargesPerRecovery: 1, usesRecovered: 1 },
];

const DISEASE_CLOUD_PATCH: PassivePlaceTerrainEffect = {
    type: 'place_terrain',
    effectType: MIASMA_EFFECT_TYPE,
    layer: 'air',
    shape: DISEASE_CLOUD_SHAPE,
    durationSec: DISEASE_CLOUD_DURATION_SEC,
    // A fresh cast renews cloud that is already there instead of leaving it to run down.
    onExisting: 'refresh',
    skipImpassable: true,
};

const DISEASE_CLOUD_IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="22" cy="36" r="13" fill="#5f7a3a" opacity="0.8"/>
  <circle cx="38" cy="28" r="15" fill="#7a9a48" opacity="0.8"/>
  <circle cx="42" cy="42" r="12" fill="#4a5f2c" opacity="0.85"/>
  <circle cx="30" cy="30" r="5" fill="#c8d6a0" opacity="0.45"/>
</svg>`;

function resolveAim(ctx: CastBehaviourSetupContext): Point | null {
    const aim = findMeleeAimPixelInTargets(ctx.allTargets);
    if (aim) return aim;
    if (ctx.target?.type === 'pixel' && ctx.target.position) return ctx.target.position;
    return getPixelTargetPosition(ctx.allTargets, 0);
}

/** Where a glob landing at `point` anchors its patch: the grid corner nearest it. */
export function diseaseCloudPatchAnchor(point: Point): Point {
    return rectFootprintAnchor(point, DISEASE_CLOUD_PATCH_CELLS, DISEASE_CLOUD_PATCH_CELLS);
}

/** The 2x2 cells a glob landing at `point` covers (preview/placement/side choice share this). */
export function resolveDiseaseCloudImpactCells(point: Point): TileCoord[] {
    return cellsAroundPoint(diseaseCloudPatchAnchor(point), DISEASE_CLOUD_SHAPE);
}

function lineFor(origin: Point, aim: Point, side: LineSide): Point[] {
    return resolveAngledLine(origin, aim, {
        angleRad: DISEASE_CLOUD_ANGLE_RAD,
        side,
        count: DISEASE_CLOUD_PROJECTILE_COUNT,
        spacing: DISEASE_CLOUD_SPACING,
        minDistance: MIN_LANDING_DISTANCE,
    });
}

type AirLayerLookup = { getAirEffectAt(col: number, row: number): { effectType: string } | null | undefined };

/** Side with less miasma already on it; an even split uses `tieBreak`. */
export function pickDiseaseCloudSide(
    origin: Point,
    aim: Point,
    layers: AirLayerLookup | null | undefined,
    tieBreak: () => LineSide,
): LineSide {
    const gassedCells = (side: LineSide): number =>
        lineFor(origin, aim, side)
            .flatMap(resolveDiseaseCloudImpactCells)
            .filter(({ col, row }) => layers?.getAirEffectAt(col, row)?.effectType === MIASMA_EFFECT_TYPE).length;
    return pickLeastCoveredSide(gassedCells, tieBreak);
}

/** Landing points for one cast: least-covered side, then the angled line on that side. */
export function resolveDiseaseCloudLandings(
    origin: Point,
    aim: Point,
    layers: AirLayerLookup | null | undefined,
    tieBreak: () => LineSide,
): Point[] {
    return lineFor(origin, aim, pickDiseaseCloudSide(origin, aim, layers, tieBreak));
}

function uniqueCells(cells: readonly TileCoord[]): TileCoord[] {
    const seen = new Set<string>();
    const out: TileCoord[] = [];
    for (const cell of cells) {
        const key = `${cell.col},${cell.row}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(cell);
    }
    return out;
}

/** Quadratic-bezier arc from `from` to `to` (path only; the caller strokes it). */
function drawArc(gr: IAbilityPreviewGraphics, from: Point, to: Point, arcHeight: number): void {
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    const arcH = Math.min(dist * 0.4, arcHeight);
    const ctrlX = (from.x + to.x) / 2;
    const ctrlY = (from.y + to.y) / 2 - arcH;
    for (let i = 0; i <= ARC_PREVIEW_SEGMENTS; i++) {
        const t = i / ARC_PREVIEW_SEGMENTS;
        const mt = 1 - t;
        const x = mt * mt * from.x + 2 * mt * t * ctrlX + t * t * to.x;
        const y = mt * mt * from.y + 2 * mt * t * ctrlY + t * t * to.y;
        if (i === 0) gr.moveTo(x, y);
        else gr.lineTo(x, y);
    }
}

type PreviewEngine = ActivePreviewEngineContext & {
    terrainLayers?: AirLayerLookup | null;
};

/** Fires the projectile line: one lob per landing point, each aimed through the inner launch. */
class DiseaseCloudVolley implements CastBehaviour {
    readonly handlesOnProjectileHit = true as const;
    constructor(private readonly inner: ProjectileLaunchBehaviour) {}

    onSetup(ctx: CastBehaviourSetupContext): void {
        const aim = resolveAim(ctx);
        if (!aim) return;
        const origin = { x: ctx.caster.x, y: ctx.caster.y };
        // Take the side with less miasma already on it; an even split is decided by the engine RNG.
        const landings = resolveDiseaseCloudLandings(origin, aim, ctx.engine.terrainLayers, () =>
            (ctx.engine.generateRandomInteger(0, 1) === 0 ? -1 : 1),
        );

        for (const position of landings) {
            const target: ResolvedTarget = { type: 'pixel', position };
            this.inner.onSetup({ ...ctx, target, allTargets: [target] });
        }
    }
}

export const DiseaseCloudAbility: AbilityStatic = defineAbility({
    id: DISEASE_CLOUD_ABILITY_ID,
    name: 'Disease Cloud',
    image: DISEASE_CLOUD_IMAGE,
    resourceCost: null,
    rechargeTurns: 1,
    maxUses: MAX_USES,
    recoveries: RECOVERIES,
    prefireTime: LAUNCH_END,
    windupMovement: 'heavy',
    abilityTimings: [
        { id: 'windup', start: 0, end: DISEASE_CLOUD_WINDUP_SEC, abilityPhase: AbilityPhase.Windup },
        {
            id: 'launch',
            start: DISEASE_CLOUD_WINDUP_SEC,
            end: LAUNCH_END,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            behaviour: new DiseaseCloudVolley(
                CastBehaviours.ProjectileLaunch()
                    .withSpeed(PROJECTILE_SPEED)
                    .withMaxRange(MAX_PROJECTILE_RANGE)
                    .withRadius(PROJECTILE_RADIUS)
                    .withProjectileType('bramble_spike')
                    // Lobbed: the glob flies over units and does its work where it lands.
                    .withPassThroughEnemies()
                    .withArcHeight(ARC_HEIGHT),
            ),
        },
        { id: 'cooldown', start: LAUNCH_END, end: COOLDOWN_END, abilityPhase: AbilityPhase.Cooldown },
    ],
    targets: [{ type: 'pixel', label: 'Target location' }] as TargetDef[],
    aiSettings: {
        minRange: DISEASE_CLOUD_MIN_AI_RANGE,
        maxRange: DISEASE_CLOUD_TARGETING_RANGE,
        maxUsesPerRound: MAX_USES,
        // Above Husk Grasp (default 0): at range the Husk fences the target in; up close it grasps.
        priority: 1,
    },
    getRange: (_caster: Unit) => ({ minRange: 0, maxRange: DISEASE_CLOUD_TARGETING_RANGE }),

    getTooltipText(): string[] {
        return [
            `Lob {${DISEASE_CLOUD_PROJECTILE_COUNT}} globs in a line beside the target, leaving gas for {${DISEASE_CLOUD_DURATION_SEC}s}. Enemies in the gas run at {${MIASMA_SLOW_TEMPO * 100}%} time for {${MIASMA_CLOUD_SLOW_SEC}s}`,
            'Favours the side with less miasma, closing in on the target over repeated casts',
        ];
    },

    onProjectileExpired(engine: unknown, caster: Unit, projectile: unknown): void {
        const eng = engine as EngineContext;
        const proj = projectile as Projectile;
        // Snap the landing to the nearest grid corner so the 2x2 patch sits on whole cells.
        placeTerrain(caster, DISEASE_CLOUD_PATCH, eng, diseaseCloudPatchAnchor({ x: proj.x, y: proj.y }));
    },

    onAttackBlocked(_engine: unknown, _defender: Unit, _attackInfo: AttackBlockedInfo): void {},

    // Pre-launch: arcs to each landing and the exact gas tiles, fading in over the windup.
    // Caster-driven — there is no projectile yet, and an interrupted windup never fires.
    renderActivePreview(
        gr: IAbilityPreviewGraphics,
        caster: Unit,
        activeAbility: ActiveAbility,
        gameTime: number,
        engine?: ActivePreviewEngineContext,
    ): void {
        const elapsed = getCastElapsedAt(activeAbility, gameTime);
        if (elapsed >= DISEASE_CLOUD_WINDUP_SEC) return;

        const aim =
            findMeleeAimPixelInTargets(activeAbility.targets) ??
            getPixelTargetPosition(activeAbility.targets, 0);
        if (!aim) return;

        const origin = { x: caster.x, y: caster.y };
        const layers = (engine as PreviewEngine | undefined)?.terrainLayers;
        // Stable tie-break so the telegraph does not flicker while the cast charges.
        const landings = resolveDiseaseCloudLandings(origin, aim, layers, () => -1);
        if (landings.length === 0) return;

        const fadeT = DISEASE_CLOUD_WINDUP_SEC > 0 ? elapsed / DISEASE_CLOUD_WINDUP_SEC : 1;
        for (const landing of landings) {
            drawArc(gr, origin, landing, ARC_HEIGHT);
            gr.stroke({ color: CLOUD_ARC_COLOR, width: 2, alpha: 0.25 + 0.45 * fadeT });
        }

        const cells = uniqueCells(landings.flatMap(resolveDiseaseCloudImpactCells));
        drawTileAreaTelegraph(gr, cells, {
            ...CLOUD_TELEGRAPH,
            strokeAlpha: 0.25 + 0.55 * fadeT,
            fillAlpha: CLOUD_TELEGRAPH.fillAlpha * fadeT,
        });
    },

    // Post-launch: each glob telegraphs its own 2x2 at the projected landing, brightening as it nears.
    projectileRendersActivePreview: true,
    renderProjectilePreview(gr: IAbilityPreviewGraphics, projectile: unknown, _gameTime: number): void {
        const proj = projectile as Projectile;
        const speed = Math.hypot(proj.velocityX, proj.velocityY);
        if (speed <= 0 || proj.maxDistance <= 0) return;

        const remaining = proj.maxDistance - proj.distanceTraveled;
        const landing = {
            x: proj.x + (proj.velocityX / speed) * remaining,
            y: proj.y + (proj.velocityY / speed) * remaining,
        };
        const progress = Math.min(1, proj.distanceTraveled / proj.maxDistance);
        drawTileAreaTelegraph(gr, resolveDiseaseCloudImpactCells(landing), {
            ...CLOUD_TELEGRAPH,
            strokeAlpha: 0.25 + 0.65 * progress,
            fillAlpha: 0.08 + 0.22 * progress,
        });
    },
});

export const DiseaseCloudCard: CardDef = {
    abilityId: DISEASE_CLOUD_ABILITY_ID,
};
