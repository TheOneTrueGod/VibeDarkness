/** Data for a corpse that comes back when a friend stands by it (`UnitDefEntry.proximityRevive`). See `proximityRevive.ts`. */
export interface ProximityReviveDef {
    /** A living ally player whose centre is within this many px of the corpse's centre fills the bar. */
    radiusPx: number;
    /** World seconds to fill from empty. More than one helper is no faster. */
    fillSeconds: number;
    /** World seconds to empty from full while nobody is near. */
    drainSeconds: number;
    /** Health the unit comes back with. Injury gives way when it would leave less than this (`ensureEffectiveMaxHp`). */
    hp: number;
}

export const PROXIMITY_REVIVE_PRESETS = {
    /** A fallen player: a tile and a half, 4s to fill, 8s to empty, back at 10 health. */
    player: (): ProximityReviveDef => ({ radiusPx: 60, fillSeconds: 4, drainSeconds: 8, hp: 10 }),
} as const;
