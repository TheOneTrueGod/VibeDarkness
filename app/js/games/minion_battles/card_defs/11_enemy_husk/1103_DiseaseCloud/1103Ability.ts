/*
 * Husk Disease Cloud — a ranged volley of gas globs fired in a V (`resolveVSpread`): one lands on the
 * target, one each to its left and right ending behind it, so the cloud closes in around and behind the
 * target. Each lands as a 2x2 patch of the same `miasma` the Husk trails as it walks.
 * Each landing deals a little damage to the enemies on its patch. The gas that stays deals none: it slows
 * the local time of units hostile to the Husk; the Husk's own side, including itself, is left alone. The Husk is heavily slowed only
 * while winding up the lob (`windupMovement`), which ends when the globs launch — not for the
 * life of the gas.
 *
 * Cloud rules (who it slows, for how long) are the `miasma` terrain def; this file decides where the
 * clouds land. Windup and in-flight previews show
 * the same arcs and tiles the globs will cover (Thornbinder Bramble's lob telegraph pattern).
 */

import type {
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
import { PROJECTILE_PARTICLE_TRAIL_PRESETS } from '../../../game/effects/projectileParticleTrails';
import { defineAbility } from '../../../abilities/defineAbility';
import { damageEnemiesInTiles, getPixelTargetPosition } from '../../../abilities/targetHelpers';
import { placeTerrain } from '../../../abilities/passiveRunner';
import type { PassivePlaceTerrainEffect } from '../../../abilities/passiveDef';
import { resolveVSpread, type Point } from '../../../abilities/projectileLine';
import { drawTileAreaTelegraph } from '../../../abilities/previewHelpers';
import { TELEGRAPH_STYLES } from '../../../abilities/telegraphStyles';
import { HUSK_GLOB_PROJECTILE_TYPE } from '../../../game/projectiles/projectile_defs/brambleSpikeDef';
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

/** Projectiles per cast, fired in a V. */
export const DISEASE_CLOUD_PROJECTILE_COUNT = 3;
/** Damage a landing glob deals to each enemy on its patch. The gas it leaves deals none. */
export const DISEASE_CLOUD_DAMAGE = 2;
/** Side of each square patch, in cells (2x2), centred on the grid corner nearest the landing. */
export const DISEASE_CLOUD_PATCH_CELLS = 2;
/** Neighbouring patches touch edge to edge, so the three form one continuous band. */
export const DISEASE_CLOUD_SPACING = CELL_SIZE * DISEASE_CLOUD_PATCH_CELLS;
const DISEASE_CLOUD_SHAPE = tileShapes.rect(DISEASE_CLOUD_PATCH_CELLS, DISEASE_CLOUD_PATCH_CELLS);
/** Fan angle of the two outer shots either side of the aim. */
export const DISEASE_CLOUD_ANGLE_RAD = (20 * Math.PI) / 180;
/** The outer shots end this far past the target, so the V closes in behind it. */
export const DISEASE_CLOUD_BEHIND_DISTANCE = CELL_SIZE * 2;
/** Same lifetime as the Husk's walking trail: all miasma lasts `MIASMA_DURATION_SEC`. */
export const DISEASE_CLOUD_DURATION_SEC = MIASMA_DURATION_SEC;
export const DISEASE_CLOUD_TARGETING_RANGE = 280;
/** Inside this the Husk is better off grasping; the cloud is for keeping distance. */
export const DISEASE_CLOUD_MIN_AI_RANGE = 90;
/** Lock after the globs launch. */
export const DISEASE_CLOUD_COOLDOWN_SEC = 1;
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
/** Subtle gas-green telegraph, matching the miasma the globs leave behind. */
const CLOUD_TELEGRAPH = TELEGRAPH_STYLES.gas;

const MAX_USES = 2;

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

/** Landing points for one cast: a V (target, plus one either side landing behind it). */
export function resolveDiseaseCloudLandings(origin: Point, aim: Point): Point[] {
    return resolveVSpread(origin, aim, {
        angleRad: DISEASE_CLOUD_ANGLE_RAD,
        behindDistance: DISEASE_CLOUD_BEHIND_DISTANCE,
        minDistance: MIN_LANDING_DISTANCE,
    });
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

/** Fires the projectile line: one lob per landing point, each aimed through the inner launch. */
class DiseaseCloudVolley implements CastBehaviour {
    readonly handlesOnProjectileHit = true as const;
    constructor(private readonly inner: ProjectileLaunchBehaviour) {}

    onSetup(ctx: CastBehaviourSetupContext): void {
        const aim = resolveAim(ctx);
        if (!aim) return;
        const origin = { x: ctx.caster.x, y: ctx.caster.y };
        const landings = resolveDiseaseCloudLandings(origin, aim);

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
                    .withProjectileType(HUSK_GLOB_PROJECTILE_TYPE)
                    // Lobbed: the glob flies over units and does its work where it lands.
                    .withPassThroughEnemies()
                    .withArcHeight(ARC_HEIGHT)
                    .withParticleTrail(PROJECTILE_PARTICLE_TRAIL_PRESETS.gasPuffs()),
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
    // Its damage is a graze. Whom a Husk goes for is still up to its Grasp.
    canStrike: false,
    getRange: (_caster: Unit) => ({ minRange: 0, maxRange: DISEASE_CLOUD_TARGETING_RANGE }),

    /** Base damage per landing (before modifiers); read by damage-per-round estimates. */
    getDamage(): number {
        return DISEASE_CLOUD_DAMAGE;
    },

    getTooltipText(): string[] {
        return [
            `Lob {${DISEASE_CLOUD_PROJECTILE_COUNT}} globs in a V: one at the target, one either side landing behind it. Each deals {${DISEASE_CLOUD_DAMAGE}} damage and leaves gas for {${DISEASE_CLOUD_DURATION_SEC}s}. Enemies in the gas run at {${MIASMA_SLOW_TEMPO * 100}%} time for {${MIASMA_CLOUD_SLOW_SEC}s}`,
        ];
    },

    onProjectileExpired(engine: unknown, caster: Unit, projectile: unknown): void {
        const eng = engine as EngineContext;
        const proj = projectile as Projectile;
        // Snap the landing to the nearest grid corner so the 2x2 patch sits on whole cells.
        const landing = { x: proj.x, y: proj.y };
        const anchor = diseaseCloudPatchAnchor(landing);
        damageEnemiesInTiles({
            engine: eng,
            caster,
            tiles: resolveDiseaseCloudImpactCells(landing),
            origin: anchor,
            damage: DISEASE_CLOUD_DAMAGE,
            abilityId: DISEASE_CLOUD_ABILITY_ID,
        });
        placeTerrain(caster, DISEASE_CLOUD_PATCH, eng, anchor);
    },

    onAttackBlocked(_engine: unknown, _defender: Unit, _attackInfo: AttackBlockedInfo): void {},

    // Pre-launch: arcs to each landing and the exact gas tiles, fading in over the windup.
    // Caster-driven â€” there is no projectile yet, and an interrupted windup never fires.
    renderActivePreview(
        gr: IAbilityPreviewGraphics,
        caster: Unit,
        activeAbility: ActiveAbility,
        gameTime: number,
        _engine?: ActivePreviewEngineContext,
    ): void {
        const elapsed = getCastElapsedAt(activeAbility, gameTime);
        if (elapsed >= DISEASE_CLOUD_WINDUP_SEC) return;

        const aim =
            findMeleeAimPixelInTargets(activeAbility.targets) ??
            getPixelTargetPosition(activeAbility.targets, 0);
        if (!aim) return;

        const origin = { x: caster.x, y: caster.y };
        const landings = resolveDiseaseCloudLandings(origin, aim);
        if (landings.length === 0) return;

        const fadeT = DISEASE_CLOUD_WINDUP_SEC > 0 ? elapsed / DISEASE_CLOUD_WINDUP_SEC : 1;
        for (const landing of landings) {
            drawArc(gr, origin, landing, ARC_HEIGHT);
            gr.stroke({
                color: CLOUD_TELEGRAPH.color,
                width: CLOUD_TELEGRAPH.lineWidth,
                alpha: CLOUD_TELEGRAPH.strokeAlpha * (0.3 + 0.5 * fadeT),
            });
        }

        const cells = uniqueCells(landings.flatMap(resolveDiseaseCloudImpactCells));
        drawTileAreaTelegraph(gr, cells, {
            ...CLOUD_TELEGRAPH,
            strokeAlpha: CLOUD_TELEGRAPH.strokeAlpha * (0.3 + 0.7 * fadeT),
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
            strokeAlpha: CLOUD_TELEGRAPH.strokeAlpha * (0.3 + 0.7 * progress),
            fillAlpha: CLOUD_TELEGRAPH.fillAlpha * (0.3 + 0.7 * progress),
        });
    },
});

export const DiseaseCloudCard: CardDef = {
    abilityId: DISEASE_CLOUD_ABILITY_ID,
};
