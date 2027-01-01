import type { InteractionTool, PlayerInteractionContext, IPlayerInteractionManager } from '../InteractionTool';
import {
    PLAYER_MOVE_WAYPOINT_MAX,
    buildPlayerMovePathThroughWaypoints,
    buildPlayerWaypointMove,
} from '../../../terrain/playerMovePath';
import { pathCellAt, type PathCell } from '../../../terrain/pathCell';
import { clampWalkToChain } from '../../chains/chainGeometry';
import type { Unit } from '../../units/Unit';

const UNIT_HIT_RADIUS = 20;

/** Handles right-click movement (exact clicked pixel), shift waypoints (exact too), ctrl tile-centre snap, and unit pursuit. */
export class DefaultTool implements InteractionTool {
    pendingMovePath: PathCell[] | null = null;
    pendingMoveWaypoints: PathCell[] = [];
    pendingMoveTargetUnitId: string | null = null;
    pendingMoveTargetPixel: { x: number; y: number } | null = null;

    reset(): void {
        this.pendingMovePath = null;
        this.pendingMoveWaypoints = [];
        this.pendingMoveTargetUnitId = null;
        this.pendingMoveTargetPixel = null;
    }

    seedFromUnit(unit: Unit): void {
        if (unit.movement && unit.movement.path.length > 0) {
            const existingPath = unit.movement.path;
            this.pendingMovePath = existingPath.map((p) => ({ ...p }));
            this.pendingMoveTargetUnitId = unit.movement.targetUnitId ?? null;
            this.pendingMoveTargetPixel = unit.movement.targetPixel
                ? { ...unit.movement.targetPixel }
                : null;
            this.pendingMoveWaypoints = [{ ...existingPath[existingPath.length - 1]!, ...unit.movement.targetPixel }];
            return;
        }
        if (unit.walkIntent) {
            const dest = unit.walkIntent.dest;
            this.pendingMovePath = [{ ...dest }];
            this.pendingMoveTargetUnitId = unit.walkIntent.targetUnitId ?? null;
            this.pendingMoveTargetPixel = unit.walkIntent.targetPixel
                ? { ...unit.walkIntent.targetPixel }
                : null;
            this.pendingMoveWaypoints = [{ ...dest, ...unit.walkIntent.targetPixel }];
            return;
        }
        this.reset();
    }

    onCanvasRightClick(
        screenX: number,
        screenY: number,
        shiftKey: boolean,
        ctrlKey: boolean,
        ctx: PlayerInteractionContext,
        manager: IPlayerInteractionManager,
        previewOnly = false,
    ): boolean {
        if (!manager.canUseOrderUi || !manager.waitingForOrders) return false;

        const { engine, camera } = ctx;
        if (!engine.terrainManager) return false;

        const active = engine.state.orderMgr.getActiveOrderWaiterForPlayer(ctx.playerId);
        if (!active) return false;

        const unit = engine.getUnit(active.unitId);
        if (!unit) return false;

        // At a Combo / Entombed decision any submitted order resolves the pause (a `wait` = Pass), so the
        // move stays local here; Pass or the combo card's order picks up `pendingMovePath` (submitOrder).
        const atConditionalCancelDecision = unit.activeAbilities.some((a) => a.conditionalCancelPaused);
        const publishMovement = (
            path: PathCell[],
            targetUnitId: string | undefined,
            targetPixel: { x: number; y: number } | undefined,
        ): void => {
            if (!atConditionalCancelDecision && !previewOnly) manager.updateNonconfirmedMovement(path, targetUnitId, targetPixel);
        };

        const grid = engine.terrainManager.grid;
        const worldPos = camera.screenToWorld(screenX, screenY);
        const worldWidth = engine.getWorldWidth();
        const worldHeight = engine.getWorldHeight();
        const clampedX = Math.max(0, Math.min(worldPos.x, worldWidth));
        const clampedY = Math.max(0, Math.min(worldPos.y, worldHeight));

        const unitGrid = grid.worldToGrid(unit.x, unit.y);
        // Stamp the walk with the batch tick, as the order carrying it will be: a lunge cast ordered in this
        // same pause must see the walk as its own, not as one queued before it (endWalkQueuedBeforeCast).
        const issuedTick = engine.state.orderMgr.getOrderEffectTick();

        // A chained unit is sent to the nearest spot its chain lets it reach (the click itself for any other unit).
        const reachable = clampWalkToChain(engine, unit, clampedX, clampedY);
        const destGrid = grid.worldToGrid(reachable.x, reachable.y);

        // CTRL path: snap to the centre of the clicked tile (no exact pixel target)
        if (ctrlKey) {
            const waypoints = [{ ...destGrid }];
            const fullPath = buildPlayerMovePathThroughWaypoints(
                engine.terrainManager,
                unitGrid.col,
                unitGrid.row,
                waypoints,
            );
            if (fullPath === null) return true;
            this.pendingMoveWaypoints = waypoints;
            this.pendingMovePath = fullPath;
            this.pendingMoveTargetUnitId = null;
            this.pendingMoveTargetPixel = null;
            unit.setMovement(fullPath, undefined, issuedTick);
            publishMovement(fullPath, undefined, undefined);
            return true;
        }

        // Clicked-on-unit path: unit pursuit
        const clickedUnit = engine.getUnits().find((u) => {
            if (u.id === unit.id || !u.isAlive()) return false;
            const dx = u.x - clampedX;
            const dy = u.y - clampedY;
            return dx * dx + dy * dy <= UNIT_HIT_RADIUS * UNIT_HIT_RADIUS;
        });

        if (clickedUnit) {
            const targetGrid = grid.worldToGrid(clickedUnit.x, clickedUnit.y);
            const fullPath = buildPlayerMovePathThroughWaypoints(
                engine.terrainManager,
                unitGrid.col,
                unitGrid.row,
                [targetGrid],
            );
            if (fullPath === null) return true;
            this.pendingMoveWaypoints = [];
            this.pendingMovePath = fullPath;
            this.pendingMoveTargetUnitId = clickedUnit.id;
            this.pendingMoveTargetPixel = null;
            unit.setMovement(fullPath, clickedUnit.id, issuedTick);
            publishMovement(fullPath, clickedUnit.id, undefined);
            return true;
        }

        // To the exact clicked pixel (own cell included). Shift adds it to the waypoints already queued.
        const queued = shiftKey ? this.pendingMoveWaypoints : [];
        if (queued.length >= PLAYER_MOVE_WAYPOINT_MAX) return true;
        const waypoints = [...queued, pathCellAt(reachable)];
        const move = buildPlayerWaypointMove(engine.terrainManager, unit.x, unit.y, waypoints);
        if (move === null || move.path.length === 0) return true;
        const { path: fullPath, targetPixel } = move;
        this.pendingMoveWaypoints = waypoints;
        this.pendingMovePath = fullPath;
        this.pendingMoveTargetUnitId = null;
        this.pendingMoveTargetPixel = targetPixel ?? null;
        unit.setMovement(fullPath, undefined, issuedTick, targetPixel);
        publishMovement(fullPath, undefined, targetPixel);
        return true;
    }
}
