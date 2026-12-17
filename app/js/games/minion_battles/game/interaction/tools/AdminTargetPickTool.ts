import { getUnitAtPosition } from '../../../abilities/targeting';
import type { Unit } from '../../units/Unit';
import type { InteractionTool, PlayerInteractionContext, IPlayerInteractionManager } from '../InteractionTool';

/**
 * What an admin command is waiting for the player to click: a world point (spawn position) or a
 * living unit (take over, heal, kill, move). The tool only reports the pick; it never touches the engine.
 */
export type AdminTargetPickRequest =
    | { mode: 'point'; label: string; onPicked: (pick: { x: number; y: number }) => void; onCancel?: () => void }
    | {
          mode: 'unit';
          label: string;
          filter?: (unit: Unit) => boolean;
          onPicked: (pick: { unitId: string }) => void;
          onCancel?: () => void;
      };

/** Topmost living unit under the cursor that passes the optional filter. */
function pickUnitAt(
    world: { x: number; y: number },
    ctx: PlayerInteractionContext,
    filter: ((unit: Unit) => boolean) | undefined,
): Unit | null {
    const candidates = filter ? ctx.engine.units.filter(filter) : ctx.engine.units;
    return getUnitAtPosition(world, candidates);
}

/** Click-to-pick tool for admin commands. Left click picks, Escape / right click cancels. */
export class AdminTargetPickTool implements InteractionTool {
    constructor(private readonly request: AdminTargetPickRequest) {}

    onCanvasClick(
        screenX: number,
        screenY: number,
        ctx: PlayerInteractionContext,
        manager: IPlayerInteractionManager,
    ): boolean {
        const world = ctx.camera.screenToWorld(screenX, screenY);
        const request = this.request;
        if (request.mode === 'point') {
            // Clear first so an onPicked that starts the next pick is not wiped.
            manager.clearAdminTargetPick();
            request.onPicked({ x: world.x, y: world.y });
            return true;
        }
        const unit = pickUnitAt(world, ctx, request.filter);
        if (!unit) return true; // keep the pick active
        manager.clearAdminTargetPick();
        request.onPicked({ unitId: unit.id });
        return true;
    }

    onCanvasRightClick(
        _screenX: number,
        _screenY: number,
        _shiftKey: boolean,
        _ctrlKey: boolean,
        _ctx: PlayerInteractionContext,
        manager: IPlayerInteractionManager,
    ): boolean {
        this.cancel(manager);
        return true;
    }

    onCanvasMouseMove(
        screenX: number,
        screenY: number,
        ctx: PlayerInteractionContext,
        _manager: IPlayerInteractionManager,
    ): boolean {
        if (this.request.mode !== 'unit') return false;
        const world = ctx.camera.screenToWorld(screenX, screenY);
        const unit = pickUnitAt(world, ctx, this.request.filter);
        ctx.renderer.setDebugUnitOutline(unit?.id ?? null);
        return false;
    }

    /** Cancel the pick (Escape or right click): clears it, then calls `onCancel`. */
    cancel(manager: IPlayerInteractionManager): void {
        manager.clearAdminTargetPick();
        this.request.onCancel?.();
    }

    onDeactivate(ctx: PlayerInteractionContext, _manager: IPlayerInteractionManager): void {
        if (this.request.mode === 'unit') ctx.renderer.setDebugUnitOutline(null);
    }
}
