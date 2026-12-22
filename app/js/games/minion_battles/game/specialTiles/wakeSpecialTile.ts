import type { EventBus } from '../EventBus';
import type { SpecialTile } from './SpecialTile';

/**
 * Wakes a dormant special tile for good: its `emitsLight` takes over, any activation progress clears, and
 * `special_tile_activated` is emitted. The one way a tile wakes, whether heroes stood by it (proximity
 * activation) or a mission woke it (the `wakeSpecialTiles` trigger action). Does nothing to an awake tile.
 */
export function wakeSpecialTile(eventBus: Pick<EventBus, 'emit'>, tile: SpecialTile): void {
    if (!tile.dormant && tile.activationProgress === undefined) return;
    const wasDormant = tile.dormant === true;
    tile.dormant = false;
    tile.activationProgress = undefined;
    if (!wasDormant) return;
    eventBus.emit('special_tile_activated', { tileId: tile.id, defId: tile.defId, col: tile.col, row: tile.row });
}

/**
 * Puts a special tile back to dormant: its light goes out and any activation progress clears. With `lock`,
 * proximity can never wake it again (`activationLocked`); a mission wake still can.
 */
export function extinguishTile(tile: SpecialTile, lock: boolean): void {
    tile.dormant = true;
    tile.activationProgress = undefined;
    if (lock) tile.activationLocked = true;
}
