import { getCastElapsedAt, localNow } from '../../time/actorClock';
import { Graphics } from 'pixi.js';
import type { Container } from 'pixi.js';
import { debugSettingsSnapshot, resolveEnemyMovementTrailLength } from '../../../../../debug/debugSettingsStore';
import { DarknessLevel } from '../../darknessLevels';
import type { GameEngine } from '../../GameEngine';
import type { Unit } from '../../units/Unit';
import { getAbility } from '../../../abilities/AbilityRegistry';
import {
    getSelectTargetDefsFromTimings,
    getInteractiveTargetDefsFromTimings,
    filterSelectTargetCandidates,
    renderMeleeTrackingHighlights,
    resolveCommittedSelectAim,
    computeLungeAimState,
    hasSelectAnchor,
    resolveSelectAnchorPoint,
    petAnchorOptionsOf,
    resolveSelectPickForAim,
    constrainSelectAim,
    resolveTurnLimitReference,
    getSelectStepLungeDistance,
    selectConfirmAim,
} from '../../../abilities/targeting';
import { drawClampedLine, drawFacingIndicator, drawTileAreaTelegraph } from '../../../abilities/previewHelpers';
import { cellsAroundPoint } from '../../../hitboxes/TileAreaHitboxSpec';
import { resolveMidCastSourceUnit } from '../../../abilities/abilitySourceUnits';
import { byDistanceToAim, getUnitAtPosition } from '../../../abilities/targeting';
import { selectTargetPool } from '../../../abilities/targetPool';
import { areEnemies } from '../../teams';
import { getUnitDetection, isDetectionVisible } from '../../visibility/teamPerception';
import type { TeamId } from '../../teams';
import { clampToChain, clampWalkToChain } from '../../chains/chainGeometry';
import { chainOn } from '../../units/components/chainBind';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { cutMoveToReach } from '../../../terrain/playerMovePath';
import type { AssetRegistry } from '../AssetRegistry';
import type { OverlayRenderer } from './OverlayRenderer';
import type { AbilityStatic, AbilityTelegraph, IAbilityPreviewGraphics } from '../../../abilities/Ability';
import { asTelegraphPayload, telegraphWindupProgress } from '../../../abilities/telegraphTracking';
import { aimLinesOffsets, drawAimLinesTelegraph, volleyWindupAt } from '../../../abilities/aimLinesTelegraph';
import { collectPlannedTiles, drawGroundTilesTelegraph } from '../../../abilities/groundTilesTelegraph';
import { normalizeAbilityTimingsToIntervals, resolveAbilityTimingEntries } from '../../../abilities/abilityTimings';
import { LitClippingPreviewGraphics } from './LitClippingPreviewGraphics';
import { LabelledPreviewGraphics } from './labelledPreviewGraphics';
import type { ResolvedTarget, GhostPlanData, ActiveAbility } from '../../types';
import type { ConfirmRadiusTargetDef, SelectTargetDef } from '../../../abilities/timingTargetDef';
import { isConfirmRadiusTargetDef, isSelectTargetDef } from '../../../abilities/timingTargetDef';
import type { HitboxPreviewCaster } from '../../../hitboxes/Hitbox';

// ---------------------------------------------------------------------------
// Windup lunge preview helpers
// ---------------------------------------------------------------------------

/**
 * Pure geometry for the lunge preview. Returns null when the aim point is already
 * within the hitbox range (no lunge needed) or the direction is degenerate.
 * The lunge of a chained caster ends inside its chain, and the strike starts from there.
 */
function computeLungePreviewState(
    caster: Unit,
    mouseWorld: { x: number; y: number },
    hitboxMax: number,
    lungeMax: number,
    engine: GameEngine,
): { virtualX: number; virtualY: number; adjustedMouse: { x: number; y: number }; dirX: number; dirY: number } | null {
    const free = computeLungeAimState(caster, mouseWorld, hitboxMax, lungeMax, engine);
    if (!free) return null;
    const end = clampToChain(engine, caster, free.virtualX, free.virtualY);
    const state = {
        virtualX: end.x,
        virtualY: end.y,
        adjustedMouse: {
            x: free.adjustedMouse.x + end.x - free.virtualX,
            y: free.adjustedMouse.y + end.y - free.virtualY,
        },
    };
    const dx = state.virtualX - caster.x;
    const dy = state.virtualY - caster.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    return {
        ...state,
        dirX: len > 1e-6 ? dx / len : 0,
        dirY: len > 1e-6 ? dy / len : 0,
    };
}

/** Draws the movement arrow line and ghost unit circle at the lunge destination. */
function renderLungeIndicator(
    gr: IAbilityPreviewGraphics,
    caster: Unit,
    virtualX: number,
    virtualY: number,
): void {
    gr.moveTo(caster.x, caster.y);
    gr.lineTo(virtualX, virtualY);
    gr.stroke({ color: 0xffffff, width: 2, alpha: 0.7 });

    gr.circle(virtualX, virtualY, caster.radius);
    gr.fill({ color: 0x888888, alpha: 0.35 });
    gr.stroke({ color: 0xaaaaaa, width: 1.5, alpha: 0.7 });
}

/**
 * Unified render for one `SelectTargetDef` at a given aim point.
 * Handles lunge offset when `ability.lunge` is set: hitbox is drawn from the virtual
 * caster position, then the movement line + ghost circle is drawn on top.
 * Candidates are sorted by distance to the effective aim point before highlight slicing.
 */
/** Draw confirm-radius preview at ability source (pet when abilitySource is pet). */
/** Green confirm telegraph (same colours as the confirm circle). */
const CONFIRM_TILE_STYLE = { color: 0x86efac, lineWidth: 2, fillAlpha: 0.14, strokeAlpha: 0.8 };

function renderConfirmRadiusTargetDef(
    gr: IAbilityPreviewGraphics,
    ability: AbilityStatic,
    caster: Unit,
    def: ConfirmRadiusTargetDef,
    engine: GameEngine,
): void {
    // Mid-cast: the pet this cast committed is busy with its order, so skip the free-pet filter.
    const origin = resolveMidCastSourceUnit(ability, caster, engine.units);
    if (def.tileShape) {
        drawTileAreaTelegraph(gr, cellsAroundPoint(origin, def.tileShape), CONFIRM_TILE_STYLE);
        return;
    }
    gr.circle(origin.x, origin.y, def.radius);
    gr.stroke({ color: 0x86efac, width: 2, alpha: 0.75 });
    gr.circle(origin.x, origin.y, def.radius);
    gr.fill({ color: 0x22c55e, alpha: 0.12 });
}

export function renderSelectTargetDef(
    gr: IAbilityPreviewGraphics,
    ability: AbilityStatic,
    caster: Unit,
    selectDef: SelectTargetDef,
    aimPoint: { x: number; y: number },
    engine: GameEngine,
): Unit[] {
    aimPoint = selectConfirmAim(caster, selectDef, aimPoint);
    const lungeDistance = getSelectStepLungeDistance(ability, caster, selectDef, engine);
    const state = lungeDistance != null
        ? computeLungePreviewState(
            caster,
            aimPoint,
            selectDef.hitbox.maxRange,
            caster.getLungeDistance(engine, lungeDistance),
            engine,
        )
        : null;

    const effectiveCaster: HitboxPreviewCaster = state
        ? { x: state.virtualX, y: state.virtualY, abilityModifiers: caster.abilityModifiers }
        : caster;
    const effectiveAim = state ? state.adjustedMouse : aimPoint;

    // Team/self-filter *before* the hitbox picks its nearest-candidate crosshair — hitboxes
    // don't know about SelectTargetDef.filter, so an unfiltered unit list would let the
    // crosshair snap to units (e.g. enemies for a filter:'ally' ability) that could never
    // actually be selected. Draw hitbox first — some implementations call gr.clear() internally.
    const pool = selectTargetPool(engine, selectDef);
    const teamFilteredUnits = filterSelectTargetCandidates(
        pool, caster, selectDef.filter, selectDef.includeSelf, selectDef,
    );
    const candidates = selectDef.hitbox.renderTargetingPreview(gr, effectiveCaster, effectiveAim, teamFilteredUnits);
    const highlightUnits: Unit[] = [];
    if (candidates.length > 0) {
        candidates.sort(byDistanceToAim(effectiveAim));
        const maxHighlights = selectDef.numTargets ?? selectDef.hitbox.numTargets;
        highlightUnits.push(...candidates.slice(0, maxHighlights));
    }

    // Companion hitboxes: dependent ones (e.g. Imbued Mace light cone) only when the primary would
    // connect, matching commit rules; `independent` ones (e.g. Bloody Claws' second claw) always.
    const primaryConnects = highlightUnits.length > 0;
    const takenIds = new Set(highlightUnits.map((u) => u.id));
    for (const companion of selectDef.companionHitboxes ?? []) {
        if (!primaryConnects && !companion.independent) continue;
        const companionFilter = companion.filter ?? selectDef.filter;
        const companionPool = filterSelectTargetCandidates(
            pool,
            caster,
            companionFilter,
            selectDef.includeSelf,
            selectDef,
        );
        const companionCandidates = companion.hitbox.renderTargetingPreview(
            gr,
            effectiveCaster,
            effectiveAim,
            companionPool,
        );
        companionCandidates.sort(byDistanceToAim(effectiveAim));
        const maxCompanion = companion.numTargets ?? companion.hitbox.numTargets;
        for (const u of companionCandidates.slice(0, maxCompanion)) {
            if (takenIds.has(u.id)) continue;
            takenIds.add(u.id);
            highlightUnits.push(u);
        }
    }

    if (highlightUnits.length > 0) {
        renderMeleeTrackingHighlights(gr, highlightUnits);
    }
    selectDef.renderPreviewExtras?.(gr, { caster, aim: effectiveAim, engine });

    // Lunge indicator on top (must come after hitbox draw).
    if (state) {
        renderLungeIndicator(gr, caster, state.virtualX, state.virtualY);
    }
    return highlightUnits;
}

/** Turn-limit facing indicator: base corners this far outside the caster's body, apex further out. */
const TURN_LIMIT_INDICATOR_INNER_GAP = 6;
const TURN_LIMIT_INDICATOR_LENGTH = 16;

/**
 * Select step with aim constraints (`turnLimit`): draws the clamped hitbox preview, then a small
 * facing indicator for the previous aim (its base spans the allowed turn) on top, after the hitbox,
 * since some hitboxes clear the layer.
 */
function renderConstrainedSelectTargetDef(
    gr: IAbilityPreviewGraphics,
    ability: AbilityStatic,
    caster: Unit,
    selectDef: SelectTargetDef,
    mouseWorld: { x: number; y: number },
    collectedTargets: Record<string, ResolvedTarget>,
    engine: GameEngine,
): Unit[] {
    const aim = constrainSelectAim(caster, selectDef, mouseWorld, collectedTargets, engine);
    const highlighted = renderSelectTargetDef(gr, ability, caster, selectDef, aim, engine);
    const ref = resolveTurnLimitReference(caster, selectDef, collectedTargets, engine);
    if (!ref) return highlighted;
    const innerR = caster.radius + TURN_LIMIT_INDICATOR_INNER_GAP;
    drawFacingIndicator(gr, caster.x, caster.y, ref.angle, ref.maxRad, innerR, innerR + TURN_LIMIT_INDICATOR_LENGTH, {
        fillColor: 0xef9f27,
        fillAlpha: 0.55,
        strokeColor: 0xba7517,
        strokeAlpha: 0.9,
    });
    return highlighted;
}

/**
 * Committed picks so far, keyed by the label of the select step each one answers. `defs` must be the
 * list the cursor counts through, so index i of `targets` belongs to `defs[i]`.
 */
function collectedTargetsByLabel(
    defs: ReadonlyArray<{ label: string }>,
    targets: ResolvedTarget[],
): Record<string, ResolvedTarget> {
    const byLabel: Record<string, ResolvedTarget> = {};
    for (let i = 0; i < targets.length; i++) {
        const def = defs[i];
        const target = targets[i];
        if (def && target) byLabel[def.label] = target;
    }
    return byLabel;
}

/**
 * True when `validatePick` rejects the pick a click at `aim` would commit. Uses the same resolution
 * as the click (`resolveSelectPickForAim`). A pick that cannot resolve at all is not rejected here;
 * it keeps the normal preview.
 */
function isSelectAimRejected(
    ability: AbilityStatic,
    caster: Unit,
    selectDef: SelectTargetDef,
    aim: { x: number; y: number },
    collectedTargets: Record<string, ResolvedTarget>,
    engine: GameEngine,
): boolean {
    if (!selectDef.validatePick) return false;
    const pick = resolveSelectPickForAim(ability, caster, selectDef, aim, aim, collectedTargets, engine);
    if (!pick) return false;
    return !selectDef.validatePick({ caster, engine, pick: pick.resolved, collectedTargets });
}

/** Preview for an aim the ability would reject: the hitbox's invalid drawing instead of its normal one. */
function renderInvalidSelectTargetDef(
    gr: IAbilityPreviewGraphics,
    ability: AbilityStatic,
    caster: Unit,
    selectDef: SelectTargetDef,
    aimPoint: { x: number; y: number },
    engine: GameEngine,
): void {
    const lungeDistance = getSelectStepLungeDistance(ability, caster, selectDef, engine);
    const state = lungeDistance != null
        ? computeLungePreviewState(
            caster,
            aimPoint,
            selectDef.hitbox.maxRange,
            caster.getLungeDistance(engine, lungeDistance),
            engine,
        )
        : null;
    const effectiveCaster: HitboxPreviewCaster = state
        ? { x: state.virtualX, y: state.virtualY, abilityModifiers: caster.abilityModifiers }
        : caster;
    const aim = state ? state.adjustedMouse : aimPoint;
    selectDef.hitbox.renderInvalidPreview(gr, effectiveCaster, aim);
    ability.renderInvalidSelectCaption?.(gr, caster, aim, engine, selectDef);
    if (state) {
        renderLungeIndicator(gr, caster, state.virtualX, state.virtualY);
    }
}

function renderAnchoredSelectTargetDef(
    gr: IAbilityPreviewGraphics,
    ability: AbilityStatic,
    selectDef: SelectTargetDef,
    caster: Unit,
    collectedTargets: ResolvedTarget[],
    selectTargetDefs: SelectTargetDef[],
    mouseWorld: { x: number; y: number },
    engine: GameEngine,
    stroke: { color: number; width: number; alpha?: number } = { color: 0xc0c0c0, width: 2, alpha: 0.6 },
): void {
    if (!hasSelectAnchor(selectDef) || selectDef.maxRangeFromAnchor == null) return;
    const anchorPoint = resolveSelectAnchorPoint(
        selectTargetDefs,
        selectDef,
        caster,
        collectedTargetsByLabel(selectTargetDefs, collectedTargets),
        collectedTargets,
        engine,
        petAnchorOptionsOf(ability),
    );
    if (!anchorPoint) return;
    drawClampedLine(gr, anchorPoint, mouseWorld, selectDef.maxRangeFromAnchor, stroke);
    selectDef.hitbox.renderTargetingPreview(
        gr,
        { x: anchorPoint.x, y: anchorPoint.y },
        mouseWorld,
        engine.units,
    );
}

const MOVE_TARGET_COLOR = 0x333333;
const MOVE_TARGET_PATH_BG_COLOR = 0xffffff;
const GHOST_PREVIEW_LAYER_ALPHA = 0.5;
const GHOST_PLAN_LAYER_ALPHA = 0.3;

const Z_MOVE_TARGETS = 7;
const Z_GHOST_PREVIEW = 8;
const Z_GHOST_PLAN_PREVIEW = 9;
const Z_ABILITY_PREVIEW = 100;
const Z_TARGETING_PREVIEW = 101;

export class PreviewRenderer {
    private moveTargetVisuals: Map<string, Graphics> = new Map();
    private raisedUnitIds = new Set<string>();
    private abilityPreviewGraphics: Graphics = new Graphics();
    private targetingPreviewGraphics: Graphics = new Graphics();
    private targetingPreview: LabelledPreviewGraphics = new LabelledPreviewGraphics(this.targetingPreviewGraphics);
    private ghostPreviewGraphics: Graphics = new Graphics();
    private ghostPlanPreviewGraphics: Graphics = new Graphics();
    private ghostPlanPreview: LabelledPreviewGraphics = new LabelledPreviewGraphics(this.ghostPlanPreviewGraphics);

    constructor(
        private readonly gameContainer: Container,
        private readonly _assets: AssetRegistry,
        private readonly overlayRenderer: OverlayRenderer,
    ) {
        this.abilityPreviewGraphics.zIndex = Z_ABILITY_PREVIEW;
        this.gameContainer.addChild(this.abilityPreviewGraphics);
        this.targetingPreviewGraphics.zIndex = Z_TARGETING_PREVIEW;
        this.gameContainer.addChild(this.targetingPreviewGraphics);
        this.ghostPreviewGraphics.zIndex = Z_GHOST_PREVIEW;
        this.gameContainer.addChild(this.ghostPreviewGraphics);
        this.ghostPlanPreviewGraphics.zIndex = Z_GHOST_PLAN_PREVIEW;
        this.gameContainer.addChild(this.ghostPlanPreviewGraphics);
    }

    setLayerVisible(visible: boolean): void {
        if (visible) return;
        this.abilityPreviewGraphics.visible = false;
        this.targetingPreviewGraphics.visible = false;
        this.ghostPreviewGraphics.visible = false;
        this.ghostPlanPreviewGraphics.visible = false;
        for (const visual of this.moveTargetVisuals.values()) {
            visual.visible = false;
        }
    }

    render(
        engine: GameEngine,
        localTeamId: TeamId,
        targetingState: {
            selectedAbility: AbilityStatic | null;
            currentTargets: ResolvedTarget[];
            mouseWorld: { x: number; y: number };
            waitingForOrders: { unitId?: string } | null;
            previewOrderUnitId?: string | null;
            ghostPlans?: Record<string, GhostPlanData>;
            abilityMode?: string;
        } | null,
    ): void {
        this.raisedUnitIds.clear();
        if (targetingState?.mouseWorld) {
            const hovered = getUnitAtPosition(targetingState.mouseWorld, engine.units);
            if (hovered) this.raisedUnitIds.add(hovered.id);
        }
        this.renderMoveTargets(engine, localTeamId);
        this.renderGhostPreviews(engine, localTeamId);
        this.renderActiveAbilityPreviews(engine, localTeamId);
        this.renderGhostPlanPreviews(engine, targetingState?.ghostPlans ?? {});
        this.renderTargetingPreview(engine, targetingState);
        for (const id of this.getHighlightedUnitIds()) this.raisedUnitIds.add(id);
    }

    private renderMoveTargets(engine: GameEngine, localTeamId: TeamId): void {
        const units = engine.units;
        const activeIds = new Set<string>();

        for (const unit of units) {
            if (!unit.active || !unit.movement || unit.movement.path.length === 0) continue;
            if (!unit.isPlayerControlled() || areEnemies(localTeamId, unit.teamId)) continue;

            const key = `mt_${unit.id}`;
            activeIds.add(key);

            let visual = this.moveTargetVisuals.get(key);
            if (!visual) {
                visual = new Graphics();
                visual.zIndex = Z_MOVE_TARGETS;
                this.moveTargetVisuals.set(key, visual);
                this.gameContainer.addChild(visual);
            }

            visual.clear();
            visual.visible = true;
            visual.x = 0;
            visual.y = 0;

            let pursuitTarget: { x: number; y: number; circleRadius: number } | undefined;
            if (unit.movement.targetUnitId) {
                const target = units.find((u) => u.id === unit.movement!.targetUnitId);
                if (target?.isAlive()) {
                    pursuitTarget = {
                        x: target.x,
                        y: target.y,
                        circleRadius: target.radius + 6,
                    };
                }
            }

            this.drawPlayerWalk(visual, engine, unit, unit.movement.path, pursuitTarget, unit.movement.targetPixel);
        }

        for (const [key, visual] of this.moveTargetVisuals) {
            if (!activeIds.has(key)) {
                visual.visible = false;
            }
        }
    }

    /** Draw where an ally's walk leads. A chained unit's ends where its chain does, as the walk itself will. */
    private drawPlayerWalk(
        g: Graphics,
        engine: GameEngine,
        unit: Unit,
        path: { col: number; row: number }[],
        pursuitTarget?: { x: number; y: number; circleRadius: number },
        pixelTarget?: { x: number; y: number },
    ): void {
        const terrain = engine.terrainManager;
        if (terrain && chainOn(unit)) {
            const walk = { path, targetPixel: pursuitTarget ?? pixelTarget };
            const cut = cutMoveToReach(terrain, unit.x, unit.y, walk, (x, y) => clampWalkToChain(engine, unit, x, y));
            if (!cut) return;
            if (cut !== walk) {
                this.drawPlayerMoveTargetPathWithCap(g, unit.x, unit.y, cut.path, undefined, cut.targetPixel);
                return;
            }
        }
        this.drawPlayerMoveTargetPathWithCap(g, unit.x, unit.y, path, pursuitTarget, pixelTarget);
    }

    private drawPlayerMoveTargetPathWithCap(
        g: Graphics,
        originX: number,
        originY: number,
        path: { col: number; row: number }[],
        pursuitTarget?: { x: number; y: number; circleRadius: number },
        pixelTarget?: { x: number; y: number },
    ): void {
        // For pursuit/pixel-target modes the line ends at the target's actual position; skip the
        // last grid-cell centre so we don't add a redundant waypoint very close to the target.
        const hasOverrideTarget = pursuitTarget != null || pixelTarget != null;
        const innerPath = hasOverrideTarget ? path.slice(0, -1) : path;
        const lastCell = path[path.length - 1]!;
        const destX = pursuitTarget ? pursuitTarget.x
            : pixelTarget ? pixelTarget.x
            : lastCell.col * CELL_SIZE + CELL_SIZE / 2;
        const destY = pursuitTarget ? pursuitTarget.y
            : pixelTarget ? pixelTarget.y
            : lastCell.row * CELL_SIZE + CELL_SIZE / 2;

        // For pursuit: end the line at the circle edge, not the target's centre.
        let lineEndX = destX;
        let lineEndY = destY;
        if (pursuitTarget) {
            const prevX = innerPath.length > 0
                ? innerPath[innerPath.length - 1]!.col * CELL_SIZE + CELL_SIZE / 2
                : originX;
            const prevY = innerPath.length > 0
                ? innerPath[innerPath.length - 1]!.row * CELL_SIZE + CELL_SIZE / 2
                : originY;
            const ldx = destX - prevX;
            const ldy = destY - prevY;
            const ldist = Math.sqrt(ldx * ldx + ldy * ldy);
            if (ldist > pursuitTarget.circleRadius) {
                lineEndX = destX - (ldx / ldist) * pursuitTarget.circleRadius;
                lineEndY = destY - (ldy / ldist) * pursuitTarget.circleRadius;
            } else {
                lineEndX = originX;
                lineEndY = originY;
            }
        }

        for (const [color, width, alpha] of [
            [MOVE_TARGET_PATH_BG_COLOR, 3, 0.7],
            [MOVE_TARGET_COLOR, 2, 1],
        ] as [number, number, number][]) {
            g.moveTo(originX, originY);
            for (const cell of innerPath) {
                g.lineTo(cell.col * CELL_SIZE + CELL_SIZE / 2, cell.row * CELL_SIZE + CELL_SIZE / 2);
            }
            g.lineTo(lineEndX, lineEndY);
            g.stroke({ color, width, alpha });
        }

        if (pursuitTarget) {
            g.circle(destX, destY, pursuitTarget.circleRadius);
            g.stroke({ color: MOVE_TARGET_PATH_BG_COLOR, width: 3, alpha: 0.7 });
            g.circle(destX, destY, pursuitTarget.circleRadius);
            g.stroke({ color: MOVE_TARGET_COLOR, width: 2 });
        } else {
            // Normal tile target and CTRL pixel target both use the dot cap.
            g.circle(destX, destY, 8);
            g.stroke({ color: MOVE_TARGET_PATH_BG_COLOR, width: 3, alpha: 0.7 });
            g.circle(destX, destY, 8);
            g.stroke({ color: MOVE_TARGET_COLOR, width: 2, alpha: 1 });
            g.circle(destX, destY, 2);
            g.fill({ color: MOVE_TARGET_PATH_BG_COLOR, alpha: 0.7 });
            g.circle(destX, destY, 2);
            g.fill({ color: MOVE_TARGET_COLOR, alpha: 1 });
        }
    }

    private renderGhostPreviews(engine: GameEngine, localTeamId: TeamId): void {
        this.ghostPreviewGraphics.clear();
        this.ghostPreviewGraphics.x = 0;
        this.ghostPreviewGraphics.y = 0;
        this.ghostPreviewGraphics.alpha = GHOST_PREVIEW_LAYER_ALPHA;

        for (const unit of engine.units) {
            if (!unit.active || !unit.isAlive()) continue;
            if (!unit.movement || unit.movement.path.length === 0) continue;
            if (!areEnemies(localTeamId, unit.teamId)) continue;
            if (!this.isUnitPerceived(engine, unit, localTeamId)) continue;
            this.drawEnemyGhostMovePath(this.ghostPreviewGraphics, unit.x, unit.y, unit.movement.path);
        }

        const batch = engine.waitingForOrders;
        if (!batch) return;

        const previewGr = this.ghostPreviewGraphics as unknown as import('../../../abilities/Ability').IAbilityPreviewGraphics;

        for (const entry of engine.pendingOrders) {
            if (entry.gameTick !== batch.atTick) continue;
            const unit = engine.getUnit(entry.order.unitId);
            if (!unit?.active || !unit.isAlive()) continue;

            const path = entry.order.movePath;
            if (path && path.length > 0) {
                if (areEnemies(localTeamId, unit.teamId)) {
                    // A move path would give away an unseen enemy's position, so only seen or glimpsed
                    // enemies show theirs.
                    if (this.isUnitPerceived(engine, unit, localTeamId)) {
                        this.drawEnemyGhostMovePath(this.ghostPreviewGraphics, unit.x, unit.y, path);
                    }
                } else {
                    const pursuit = entry.order.moveTargetUnitId ? engine.getUnit(entry.order.moveTargetUnitId) : undefined;
                    this.drawPlayerWalk(
                        this.ghostPreviewGraphics,
                        engine,
                        unit,
                        path,
                        pursuit?.isAlive() ? { x: pursuit.x, y: pursuit.y, circleRadius: pursuit.radius + 6 } : undefined,
                        entry.order.moveTargetPixel,
                    );
                }
            }

            const abilityId = entry.order.abilityId;
            if (abilityId === 'wait') continue;

            const ability = getAbility(abilityId);
            if (!ability) continue;
            // Targeting indicators always render, even for enemies the local team cannot perceive.

            const mouseWorld = this.mouseWorldForGhostAbilityPreview(entry.order.targets, engine, unit.x, unit.y);

            const selectTargetDefs = getSelectTargetDefsFromTimings(ability, unit, engine);
            if (selectTargetDefs.length > 0) {
                for (let i = 0; i < selectTargetDefs.length; i++) {
                    const selectDef = selectTargetDefs[i]!;
                    const target = entry.order.targets[i];
                    if (!target) continue;
                    const aimPoint = resolveCommittedSelectAim(selectDef, target, entry.order.targets, engine);
                    if (!aimPoint) continue;
                    renderSelectTargetDef(previewGr, ability, unit, selectDef, aimPoint, engine);
                }
                ability.renderSelectTargetPreviewExtras?.(previewGr, unit, engine);
                continue;
            }

            if (!ability.renderTargetingPreview) continue;
            ability.renderTargetingPreview(previewGr, unit, entry.order.targets, mouseWorld, engine.units, engine);
            if (ability.renderTargetingPreviewSelectedTargets) {
                ability.renderTargetingPreviewSelectedTargets(previewGr, unit, entry.order.targets, mouseWorld, engine.units, engine, entry.order.abilityMode);
            }
        }
    }

    private drawEnemyGhostMovePath(
        g: Graphics,
        originX: number,
        originY: number,
        path: { col: number; row: number }[],
    ): void {
        if (path.length === 0) return;
        const cs = CELL_SIZE;

        // Polyline in world px: origin followed by each path cell centre.
        let pts: { x: number; y: number }[] = [{ x: originX, y: originY }];
        for (const cell of path) pts.push({ x: cell.col * cs + cs / 2, y: cell.row * cs + cs / 2 });

        let fullLen = 0;
        for (let i = 0; i < pts.length - 1; i++) {
            fullLen += Math.hypot(pts[i + 1]!.x - pts[i]!.x, pts[i + 1]!.y - pts[i]!.y);
        }
        const maxLen = resolveEnemyMovementTrailLength(debugSettingsSnapshot.enemyMovementTrailLimit, fullLen);
        if (maxLen <= 0) return;
        if (maxLen < fullLen) {
            const clipped: { x: number; y: number }[] = [pts[0]!];
            let remaining = maxLen;
            for (let i = 0; i < pts.length - 1 && remaining > 0; i++) {
                const a = pts[i]!;
                const b = pts[i + 1]!;
                const len = Math.hypot(b.x - a.x, b.y - a.y);
                if (len <= remaining) {
                    clipped.push(b);
                    remaining -= len;
                } else {
                    const t = remaining / len;
                    clipped.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
                    remaining = 0;
                }
            }
            pts = clipped;
        }
        if (pts.length < 2) return;

        const limit = debugSettingsSnapshot.enemyMovementTrailLimit;
        if (limit !== 'full' && limit !== '100%') {
            // Limited trail: one continuous fade from full alpha at the unit down to 25% at the end.
            const shownLen = Math.min(maxLen, fullLen);
            if (shownLen <= 0) return;
            let traveled = 0;
            for (let i = 0; i < pts.length - 1; i++) {
                const a = pts[i]!;
                const b = pts[i + 1]!;
                const len = Math.hypot(b.x - a.x, b.y - a.y);
                const steps = Math.max(1, Math.ceil(len / 8));
                for (let s = 0; s < steps; s++) {
                    const t0 = s / steps;
                    const t1 = (s + 1) / steps;
                    const mid = traveled + len * ((t0 + t1) / 2);
                    const alpha = 1 - 0.75 * Math.min(1, mid / shownLen);
                    const x0 = a.x + (b.x - a.x) * t0;
                    const y0 = a.y + (b.y - a.y) * t0;
                    const x1 = a.x + (b.x - a.x) * t1;
                    const y1 = a.y + (b.y - a.y) * t1;
                    g.moveTo(x0, y0);
                    g.lineTo(x1, y1);
                    g.stroke({ color: MOVE_TARGET_PATH_BG_COLOR, width: 3, alpha: alpha * 0.7 });
                    g.moveTo(x0, y0);
                    g.lineTo(x1, y1);
                    g.stroke({ color: MOVE_TARGET_COLOR, width: 2, alpha });
                }
                traveled += len;
            }
            return;
        }

        const n = pts.length - 1; // path points remaining after clipping
        const solidCellCount = Math.min(2, n);
        for (const [color, width, alpha] of [
            [MOVE_TARGET_PATH_BG_COLOR, 3, 0.7],
            [MOVE_TARGET_COLOR, 2, 1],
        ] as const) {
            g.moveTo(originX, originY);
            for (let i = 1; i <= solidCellCount; i++) g.lineTo(pts[i]!.x, pts[i]!.y);
            g.stroke({ color, width, alpha });
        }

        if (n < 3) return;

        // Fading tail runs from the second path point (pts[2]) onwards.
        const tailPoints = pts.slice(2);
        let totalLen = 0;
        const segLens: number[] = [];
        for (let i = 0; i < tailPoints.length - 1; i++) {
            const a = tailPoints[i]!;
            const b = tailPoints[i + 1]!;
            const L = Math.hypot(b.x - a.x, b.y - a.y);
            segLens.push(L);
            totalLen += L;
        }
        if (totalLen <= 0) return;

        let traveled = 0;
        for (let i = 0; i < tailPoints.length - 1; i++) {
            const a = tailPoints[i]!;
            const b = tailPoints[i + 1]!;
            const len = segLens[i] ?? 0;
            const steps = Math.max(3, Math.ceil(len / 8));
            for (let s = 0; s < steps; s++) {
                const t0 = s / steps;
                const t1 = (s + 1) / steps;
                const mx0 = a.x + (b.x - a.x) * t0;
                const my0 = a.y + (b.y - a.y) * t0;
                const mx1 = a.x + (b.x - a.x) * t1;
                const my1 = a.y + (b.y - a.y) * t1;
                const midTravel = traveled + len * ((t0 + t1) / 2);
                const alphaTail = 0.88 * (1 - midTravel / totalLen) + 0.05;
                g.moveTo(mx0, my0);
                g.lineTo(mx1, my1);
                g.stroke({ color: MOVE_TARGET_PATH_BG_COLOR, width: 4, alpha: alphaTail * 0.65 });
                g.moveTo(mx0, my0);
                g.lineTo(mx1, my1);
                g.stroke({ color: MOVE_TARGET_COLOR, width: 2, alpha: alphaTail });
            }
            traveled += len;
        }
    }

    /** Units hovered or highlighted by the targeting preview this frame (drawn above other units). */
    getRaisedUnitIds(): ReadonlySet<string> {
        return this.raisedUnitIds;
    }

    /**
     * Units the local player's targeting preview highlighted this frame (not merely hovered, and not other
     * players' ghost plans). Live set, refilled every frame.
     */
    getHighlightedUnitIds(): ReadonlySet<string> {
        return this.targetingPreview.getHighlightedUnitIds();
    }

    private renderActiveAbilityPreviews(engine: GameEngine, localTeamId: TeamId): void {
        this.abilityPreviewGraphics.clear();
        for (const unit of engine.units) {
            if (!unit.isAlive()) continue;
            // Enemy telegraphs are clipped to their lit portions rather than hidden outright —
            // an enemy stomping in darkness but aiming at a lit patch of ground should still show
            // the parts of its arc/circle that fall in the light. An ability can ask to be seen anyway.
            const clipToLight =
                debugSettingsSnapshot.darkOverlayEnabled &&
                areEnemies(localTeamId, unit.teamId) &&
                this.overlayRenderer.isLightSystemActive();
            const rawGr = this.abilityPreviewGraphics as unknown as IAbilityPreviewGraphics;
            const clipped = clipToLight ? new LitClippingPreviewGraphics(rawGr, (x, y) => this.isWorldPointLit(x, y)) : rawGr;
            for (const active of unit.activeAbilities) {
                const ability = getAbility(active.abilityId);
                if (!ability) continue;
                const gr = ability.warningSeenInDark ? rawGr : clipped;
                if (ability.renderActivePreview) {
                    ability.renderActivePreview(gr, unit, active, localNow(unit, engine.gameTime), engine);
                } else if (ability.telegraph) {
                    this.renderTelegraphPreview(gr, ability, ability.telegraph, unit, active, localNow(unit, engine.gameTime), engine);
                }
            }
        }

        // Projectile-driven previews render independently of the caster's activeAbilities, so
        // they keep showing even if the caster is interrupted or killed while the projectile is
        // still in flight (e.g. Thornbinder Bramble's impact ring).
        for (const proj of engine.projectiles) {
            if (!proj.active) continue;
            const ability = getAbility(proj.sourceAbilityId);
            if (!ability?.projectileRendersActivePreview || !ability.renderProjectilePreview) continue;
            const rawGr = this.abilityPreviewGraphics as unknown as IAbilityPreviewGraphics;
            const clipToLight =
                debugSettingsSnapshot.darkOverlayEnabled &&
                areEnemies(localTeamId, proj.sourceTeamId) &&
                this.overlayRenderer.isLightSystemActive();
            const gr: IAbilityPreviewGraphics = clipToLight
                ? new LitClippingPreviewGraphics(rawGr, (x, y) => this.isWorldPointLit(x, y))
                : rawGr;
            ability.renderProjectilePreview(gr, proj, engine.gameTime);
        }
    }

    /** Light level at a world-space point, using the same lit/dark threshold as unit visibility. */
    private isWorldPointLit(x: number, y: number): boolean {
        const col = Math.floor(x / CELL_SIZE);
        const row = Math.floor(y / CELL_SIZE);
        const light = this.overlayRenderer.getLightAt(col, row);
        return light === null || light > DarknessLevel.FULL_DARKNESS;
    }

    private renderTelegraphPreview(
        gr: IAbilityPreviewGraphics,
        ability: AbilityStatic,
        telegraph: AbilityTelegraph,
        caster: Unit,
        active: ActiveAbility,
        gameTime: number,
        engine: GameEngine,
    ): void {
        const payload = asTelegraphPayload(active.castPayload);
        if (payload == null) return;
        const targetX = payload.telegraphTargetX;
        const targetY = payload.telegraphTargetY;
        const prefireTime = ability.prefireTime;

        if (telegraph.kind === 'aimLines') {
            // Every volley's windup, not just the prefire.
            const intervals = normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(ability, caster, engine));
            const windup = volleyWindupAt(intervals, getCastElapsedAt(active, gameTime));
            if (!windup || (targetX === caster.x && targetY === caster.y)) return;
            const aim = Math.atan2(targetY - caster.y, targetX - caster.x);
            const offsets = aimLinesOffsets(telegraph, windup.volley, engine);
            drawAimLinesTelegraph(gr, telegraph, caster, aim, offsets, windup.progress, gameTime);
            return;
        }

        if (telegraph.kind === 'groundTiles') {
            // The cast's planned tiles, each told over its own lead (not tied to the windup).
            const intervals = normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(ability, caster, engine));
            const tiles = collectPlannedTiles(intervals, active.castPayload, active.castBehaviourPayloads);
            drawGroundTilesTelegraph(gr, telegraph, tiles, getCastElapsedAt(active, gameTime), gameTime);
            return;
        }

        // Windup only: once the attack goes through, the telegraph is gone (not drawn through strike/cooldown).
        const progress = telegraphWindupProgress(prefireTime, getCastElapsedAt(active, gameTime));
        if (progress === null) return;
        const telegraphAlpha = telegraph.alpha ?? 1;

        if (telegraph.kind === 'shrinkingCircle') {
            const circleRadius = telegraph.startRadius * (1 - progress);
            gr.moveTo(caster.x, caster.y);
            gr.lineTo(targetX, targetY);
            gr.stroke({ color: telegraph.color, width: 2, alpha: 0.75 * telegraphAlpha });

            if (circleRadius > 0.5) {
                gr.circle(targetX, targetY, circleRadius);
                gr.stroke({ color: telegraph.color, width: 2, alpha: 0.8 * telegraphAlpha });
            }
        } else if (telegraph.kind === 'growingLine') {
            const dx = targetX - caster.x;
            const dy = targetY - caster.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < 0.5) return;
            const nx = dx / dist;
            const ny = dy / dist;
            const stubDist = caster.radius + (telegraph.startOffset ?? 4);
            const stubX = caster.x + nx * stubDist;
            const stubY = caster.y + ny * stubDist;
            const endX = stubX + (targetX - stubX) * progress;
            const endY = stubY + (targetY - stubY) * progress;
            gr.moveTo(caster.x, caster.y);
            gr.lineTo(endX, endY);
            gr.stroke({ color: telegraph.color, width: telegraph.lineWidth ?? 2, alpha: 0.85 * telegraphAlpha });
        }
    }

    private renderTargetingPreview(
        engine: GameEngine,
        targetingState: {
            selectedAbility: AbilityStatic | null;
            currentTargets: ResolvedTarget[];
            mouseWorld: { x: number; y: number };
            waitingForOrders: { unitId?: string } | null;
            previewOrderUnitId?: string | null;
            /** Mode the selected ability will cast in (see `BattleTargetingState.abilityMode`). */
            abilityMode?: string;
        } | null,
    ): void {
        const ts = targetingState;
        if (!ts) {
            this.targetingPreview.clear();
            return;
        }
        const ability = ts.selectedAbility;
        const previewUnitId = ts.previewOrderUnitId ?? ts.waitingForOrders?.unitId;
        if (!ability || !previewUnitId) {
            this.targetingPreview.clear();
            return;
        }

        const caster = engine.getUnit(previewUnitId);
        if (!caster) {
            this.targetingPreview.clear();
            return;
        }

        this.targetingPreview.clear();
        const gr = this.targetingPreview;

        const interactiveDefs = getInteractiveTargetDefsFromTimings(ability, caster, engine);
        if (interactiveDefs.length > 0) {
            const targetIndex = ts.currentTargets.length;
            const interactiveDef = interactiveDefs[targetIndex];
            if (interactiveDef) {
                if (isConfirmRadiusTargetDef(interactiveDef)) {
                    renderConfirmRadiusTargetDef(gr, ability, caster, interactiveDef, engine);
                } else if (isSelectTargetDef(interactiveDef)) {
                    const collected = collectedTargetsByLabel(interactiveDefs, ts.currentTargets);
                    if (isSelectAimRejected(ability, caster, interactiveDef, ts.mouseWorld, collected, engine)) {
                        renderInvalidSelectTargetDef(gr, ability, caster, interactiveDef, ts.mouseWorld, engine);
                    } else {
                        const selectTargetDefs = getSelectTargetDefsFromTimings(ability, caster, engine);
                        if (hasSelectAnchor(interactiveDef)) {
                            renderAnchoredSelectTargetDef(
                                gr,
                                ability,
                                interactiveDef,
                                caster,
                                ts.currentTargets,
                                selectTargetDefs,
                                ts.mouseWorld,
                                engine,
                            );
                        } else {
                            renderConstrainedSelectTargetDef(
                                gr, ability, caster, interactiveDef, ts.mouseWorld, collected, engine,
                            );
                        }
                        ability.renderSelectTargetPreviewExtras?.(gr, caster, engine);
                    }
                }
            }
            if (ability.renderTargetingPreviewSelectedTargets) {
                ability.renderTargetingPreviewSelectedTargets(gr, caster, ts.currentTargets, ts.mouseWorld, engine.units, engine, ts.abilityMode);
            }
            return;
        }

        if (!ability.renderTargetingPreview) return;
        ability.renderTargetingPreview(gr, caster, ts.currentTargets, ts.mouseWorld, engine.units, engine);
        if (ability.renderTargetingPreviewSelectedTargets) {
            ability.renderTargetingPreviewSelectedTargets(gr, caster, ts.currentTargets, ts.mouseWorld, engine.units, engine, ts.abilityMode);
        }
    }

    /** Whether the local team sees or glimpses the unit (its body is drawn), via team perception. */
    private isUnitPerceived(engine: GameEngine, unit: Unit, localTeamId: TeamId): boolean {
        return isDetectionVisible(getUnitDetection(engine, localTeamId, unit));
    }

    private mouseWorldForGhostAbilityPreview(
        targets: ResolvedTarget[],
        engine: GameEngine,
        fallbackX: number,
        fallbackY: number,
    ): { x: number; y: number } {
        for (const t of targets) {
            if (t.type === 'pixel' && t.position) return { x: t.position.x, y: t.position.y };
            if (t.type === 'unit' && t.unitId) {
                const u = engine.getUnit(t.unitId) ?? engine.getCorpse(t.unitId);
                if (u) return { x: u.x, y: u.y };
            }
        }
        return { x: fallbackX, y: fallbackY };
    }

    private renderGhostPlanPreviews(engine: GameEngine, ghostPlans: Record<string, GhostPlanData>): void {
        this.ghostPlanPreview.clear();
        this.ghostPlanPreviewGraphics.alpha = GHOST_PLAN_LAYER_ALPHA;

        const plans = Object.values(ghostPlans).filter((p) => !p.sequentialTargeting);
        const gr = this.ghostPlanPreview;

        for (const plan of plans) {
            const caster = engine.getUnit(plan.unitId);
            if (!caster?.active || !caster.isAlive()) continue;

            const ability = getAbility(plan.abilityId);
            if (!ability) continue;

            const selectTargetDefs = getSelectTargetDefsFromTimings(ability, caster, engine);
            if (selectTargetDefs.length > 0) {
                // Render hitboxes for already-committed targets
                for (let i = 0; i < plan.currentTargets.length; i++) {
                    const selectDef = selectTargetDefs[i];
                    if (!selectDef) break;
                    const aimPoint = resolveCommittedSelectAim(selectDef, plan.currentTargets[i]!, plan.currentTargets, engine);
                    if (!aimPoint) continue;
                    renderSelectTargetDef(gr, ability, caster, selectDef, aimPoint, engine);
                }
                // Render in-progress cursor for the next un-confirmed target (mirrors live targeting)
                const nextSelectDef = selectTargetDefs[plan.currentTargets.length];
                if (nextSelectDef) {
                    const collected = collectedTargetsByLabel(selectTargetDefs, plan.currentTargets);
                    if (isSelectAimRejected(ability, caster, nextSelectDef, plan.mouseWorld, collected, engine)) {
                        renderInvalidSelectTargetDef(gr, ability, caster, nextSelectDef, plan.mouseWorld, engine);
                    } else if (hasSelectAnchor(nextSelectDef)) {
                        renderAnchoredSelectTargetDef(
                            gr,
                            ability,
                            nextSelectDef,
                            caster,
                            plan.currentTargets,
                            selectTargetDefs,
                            plan.mouseWorld,
                            engine,
                        );
                    } else {
                        renderConstrainedSelectTargetDef(gr, ability, caster, nextSelectDef, plan.mouseWorld, collected, engine);
                    }
                }
                if (ability.renderTargetingPreviewSelectedTargets) {
                    ability.renderTargetingPreviewSelectedTargets(gr, caster, plan.currentTargets, plan.mouseWorld, engine.units, engine);
                }
                continue;
            }

            if (!ability.renderTargetingPreview) continue;
            ability.renderTargetingPreview(gr, caster, plan.currentTargets, plan.mouseWorld, engine.units, engine);
            if (ability.renderTargetingPreviewSelectedTargets) {
                ability.renderTargetingPreviewSelectedTargets(gr, caster, plan.currentTargets, plan.mouseWorld, engine.units, engine);
            }
        }
    }

    destroy(): void {
        this.abilityPreviewGraphics.destroy();
        this.targetingPreviewGraphics.destroy();
        this.ghostPreviewGraphics.destroy();
        this.ghostPlanPreviewGraphics.destroy();
        for (const visual of this.moveTargetVisuals.values()) visual.destroy();
        this.moveTargetVisuals.clear();
    }
}
