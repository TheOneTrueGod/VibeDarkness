import type { AbilityStatic } from '../../abilities/Ability';
import { getAbility } from '../../abilities/AbilityRegistry';
import {
    resolveClick,
    getInteractiveTargetDefsFromTimings,
    buildMeleeSelectOrderTargets,
    resolveSelectPickForAim,
} from '../../abilities/targeting';
import type { InteractiveTargetDef, SelectTargetDef } from '../../abilities/timingTargetDef';
import { isConfirmRadiusTargetDef, isSelectTargetDef } from '../../abilities/timingTargetDef';
import {
    PLAYER_MOVE_WAYPOINT_MAX,
    buildPlayerMovePathThroughWaypoints,
    buildPlayerPixelMove,
    type GridCell,
} from '../../terrain/playerMovePath';
import type { TerrainManager } from '../../terrain/TerrainManager';
import type { MovementReInput } from './itsOrderBuilders';
import type { Unit } from '../units/Unit';
import type { ResolvedTarget } from '../types';
import type { GameEngine } from '../GameEngine';
import type { BattleSession } from '../BattleSession';
import { isAtConditionalCancelDecision } from './isITSPreviewComplete';
import { isAtFinalMovePause } from './finalMovePause';

export interface ItsSelectTargetResolution {
    labelTarget: ResolvedTarget;
    resolved: ResolvedTarget;
    orderTargets: ResolvedTarget[];
}

/**
 * Pure select-target resolution for an ITS canvas click (no camera/session).
 * Returns null when the click cannot resolve (e.g. miss with allowMiss === false).
 */
export function resolveItsSelectTargetForClick(
    abilityDef: AbilityStatic,
    caster: Unit,
    selectDef: SelectTargetDef,
    mouseWorld: { x: number; y: number },
    clickWorldPos: { x: number; y: number },
    collectedTargets: Record<string, ResolvedTarget>,
    engine: GameEngine,
): ItsSelectTargetResolution | null {
    const pick = resolveSelectPickForAim(
        abilityDef,
        caster,
        selectDef,
        mouseWorld,
        clickWorldPos,
        collectedTargets,
        engine,
    );
    if (!pick) {
        return null;
    }
    const { resolved, lockOnCandidates: candidates, companionUnits } = pick;
    if (selectDef.validatePick && !selectDef.validatePick({ caster, engine, pick: resolved, collectedTargets })) {
        return null;
    }
    const numTargets = selectDef.numTargets ?? selectDef.hitbox.numTargets;
    const lockOnCandidates = candidates.map((u) => ({ unitId: u.id }));
    const companionCandidates = companionUnits.map((u) => ({ unitId: u.id }));
    const orderTargets = buildMeleeSelectOrderTargets(
        resolved,
        lockOnCandidates,
        pick.clickWorldPos,
        numTargets,
        companionCandidates,
    );
    // With lock-ons, the label target is the step's primary (it carries the step's aim and lock-ons).
    const labelTarget: ResolvedTarget = lockOnCandidates.length > 0 ? orderTargets[0]! : resolved;
    return { labelTarget, resolved, orderTargets };
}

/** Confirm-radius: any click (when allowMiss !== false) stores a dummy pixel; geometry unchanged. */
export function resolveItsConfirmRadiusForClick(
    def: InteractiveTargetDef & { kind: 'confirmRadius' },
    clickWorldPos: { x: number; y: number },
): ItsSelectTargetResolution | null {
    if (def.allowMiss === false) return null;
    const resolved: ResolvedTarget = { type: 'pixel', position: clickWorldPos };
    return { labelTarget: resolved, resolved, orderTargets: [resolved] };
}

/**
 * Combo/Entombed follow-up uses AbilityTargetingTool while ITS preview may still be active
 * (before in-place commit). Defer canvas input to the order UI instead of swallowing clicks.
 */
export function shouldDeferItsCanvasInputToOrderUi(
    engine: GameEngine | null | undefined,
    its: {
        isActive: boolean;
        unitId: string | null;
        previewOrderQueued: boolean;
        shouldForceItsCommitAtComboWindow?: () => boolean;
    },
): boolean {
    if (!its.isActive || !engine || engine.waitingForTargetInput != null) {
        return false;
    }
    if (!its.unitId) return false;
    if (its.shouldForceItsCommitAtComboWindow?.()) {
        return false;
    }
    return isAtConditionalCancelDecision(engine, its.unitId, its);
}

/**
 * Returns true iff ITS is active (swallows the click even when engine/camera/waitingSignal are missing).
 * When the preview is not waiting for an aim pick (playing, Done, or the movement-only final-move
 * pause), the left click selects the clicked terrain tile instead (`selectTileAtScreen`).
 */
export function handleItsCanvasClick(
    session: BattleSession,
    screenX: number,
    screenY: number,
): boolean {
    const its = session.interactiveTargeting;
    if (!its.isActive) {
        return false;
    }
    const engine = session.getEngine();
    if (shouldDeferItsCanvasInputToOrderUi(engine, its)) {
        return false;
    }
    const camera = session.getCamera();
    const waitingSignal = engine?.waitingForTargetInput;
    if (engine && (waitingSignal == null || isAtFinalMovePause(engine))) {
        session.getInteractionManager()?.selectTileAtScreen(screenX, screenY);
        return true;
    }
    if (engine && camera && waitingSignal) {
        const label = waitingSignal.label;
        const caster = engine.getUnit(waitingSignal.unitId);
        const abilityDef = its.abilityId ? getAbility(its.abilityId) : null;
        const clickResult = resolveClick(screenX, screenY, camera, engine.units);
        if (caster && abilityDef) {
            const interactiveDefs = getInteractiveTargetDefsFromTimings(abilityDef, caster, engine);
            const interactiveDef = interactiveDefs.find((d) => d.label === label);
            if (interactiveDef) {
                const mouseWorld = camera.screenToWorld(screenX, screenY);
                let resolution: ItsSelectTargetResolution | null = null;
                if (isConfirmRadiusTargetDef(interactiveDef)) {
                    resolution = resolveItsConfirmRadiusForClick(interactiveDef, clickResult.worldPosition);
                } else if (isSelectTargetDef(interactiveDef)) {
                    resolution = resolveItsSelectTargetForClick(
                        abilityDef,
                        caster,
                        interactiveDef,
                        mouseWorld,
                        clickResult.worldPosition,
                        its.collectedTargets,
                        engine,
                    );
                }
                if (resolution) {
                    its.resolveTarget(
                        label,
                        resolution.labelTarget,
                        session,
                        resolution.orderTargets,
                    );
                }
            }
        }
    }
    return true;
}

/** A right-click move at an ITS pause, and the waypoints it ran through (kept for a later shift-click). */
export interface ItsRightClickMove {
    payload: MovementReInput;
    waypoints: GridCell[];
}

/**
 * The move a right-click at an ITS pause queues, with the same rules as `DefaultTool` on a normal turn:
 * a plain click walks to the exact pixel, ctrl snaps to the clicked tile's centre, and shift appends a
 * waypoint to the move already queued at this pause (`priorWaypoints`, up to `PLAYER_MOVE_WAYPOINT_MAX`).
 * Null when the click queues nothing (no path, or the waypoint cap is reached).
 */
export function resolveItsRightClickMove(
    terrain: TerrainManager,
    caster: { x: number; y: number },
    click: { x: number; y: number },
    keys: { shiftKey: boolean; ctrlKey: boolean },
    priorWaypoints: readonly GridCell[],
): ItsRightClickMove | null {
    const grid = terrain.grid;
    const unitGrid = grid.worldToGrid(caster.x, caster.y);
    const destGrid = grid.worldToGrid(click.x, click.y);
    if (keys.ctrlKey || keys.shiftKey) {
        const waypoints = keys.shiftKey ? [...priorWaypoints, { ...destGrid }] : [{ ...destGrid }];
        if (waypoints.length > PLAYER_MOVE_WAYPOINT_MAX) return null;
        const path = buildPlayerMovePathThroughWaypoints(terrain, unitGrid.col, unitGrid.row, waypoints);
        return path !== null && path.length > 0 ? { payload: { movePath: path }, waypoints } : null;
    }
    const move = buildPlayerPixelMove(terrain, caster.x, caster.y, click);
    if (move === null || move.path.length === 0) return null;
    return {
        payload: { movePath: move.path, ...(move.targetPixel ? { moveTargetPixel: move.targetPixel } : {}) },
        waypoints: [{ ...destGrid }],
    };
}

/** Returns true iff ITS is active (swallows the right-click even when prerequisites are missing). */
export function handleItsCanvasRightClick(
    session: BattleSession,
    screenX: number,
    screenY: number,
    shiftKey: boolean,
    ctrlKey: boolean,
): boolean {
    const its = session.interactiveTargeting;
    if (!its.isActive) {
        return false;
    }
    const engine = session.getEngine();
    if (shouldDeferItsCanvasInputToOrderUi(engine, its)) {
        return false;
    }
    const camera = session.getCamera();
    const waitingSignal = engine?.waitingForTargetInput;
    if (engine && camera && waitingSignal && engine.terrainManager) {
        const label = waitingSignal.label;
        const caster = engine.getUnit(waitingSignal.unitId);
        if (caster) {
            const worldPos = camera.screenToWorld(screenX, screenY);
            const click = {
                x: Math.max(0, Math.min(worldPos.x, engine.getWorldWidth())),
                y: Math.max(0, Math.min(worldPos.y, engine.getWorldHeight())),
            };
            // Shift extends the move already queued at this pause (none queued: starts a new one).
            const prior = its.collectedMovementByLabel[label] ? (its.movementWaypointsByLabel[label] ?? []) : [];
            const move = resolveItsRightClickMove(engine.terrainManager, caster, click, { shiftKey, ctrlKey }, prior);
            if (move) {
                its.movementWaypointsByLabel[label] = move.waypoints;
                its.resolveMovement(label, move.payload, session);
            }
        }
    }
    return true;
}
