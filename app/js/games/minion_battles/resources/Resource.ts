/**
 * Resource - Base class for unit resources (Rage, Mana, etc.).
 *
 * Resources are event-driven: they subscribe to game events via the
 * EventBus and modify their values accordingly. This keeps resource
 * logic decoupled from the Unit class.
 */

import type { EventBus } from '../game/EventBus';
import type { Unit } from '../game/units/Unit';
import type { EngineContext } from '../game/EngineContext';
import type { SiphonTile } from './terrainSiphon';

/** Minimal shape needed to render a resource bar. The full Resource class satisfies this. */
export interface ResourceDisplay {
    id: string;
    name: string;
    color: string;
    iconName: string;
    current: number;
    max: number;
    /** If present, tooltip shows "+N per round" in the resource colour. */
    perRoundGain?: number;
    /** If present, tooltip shows "+N/s" in the resource colour (continuous gain resources). */
    perSecondGain?: number;
    /** How the default bar draws it. `pips`: one orb per point of max (small, whole-number pools). Default `bar`. */
    barStyle?: ResourceBarStyle;
    /** `pips` bars only: CSS colour of a small lightning crackle animated over each filled orb (Static). */
    pipCrackleColor?: string;
    /** `pips` bars only: the shape of each pip. Default `orb`. */
    pipShape?: ResourcePipShape;
    /** `pips` bars only: CSS colour of an unfilled pip. Default: `color`, faded. */
    pipEmptyColor?: string;
    /** `swirl` pips only: CSS colour of the swirl's arms and the empty pip's motes. Default: white. */
    pipAccentColor?: string;
    /** `swirl` pips only: CSS colour of the gust arcs turning against the arms. Default: `pipAccentColor`. */
    pipGustColor?: string;
    /** `liquid` bars only: CSS colour of the deep end of the fill gradient (the tree theme's primary). Defaults to a darkened `color`. */
    barDeepColor?: string;
    /**
     * If present, the tooltip shows these lines under the name (a short "how it fills" summary) in place of
     * the live "+N/s" line. A leading "+N" on a line is drawn in the resource colour.
     */
    tooltipLines?: readonly string[];
    /**
     * Muted lines shown last, after the gain line (live "+N/s" or `tooltipLines`): a short note on how the
     * gain behaves, without replacing the live number.
     */
    tooltipNotes?: readonly string[];
}

/**
 * `bar`: plain fill. `pips`: one orb per point of max. `liquid`: a fill whose leading edge is a moving
 * liquid surface, with a caustic glint, bubbles and faint ticks every 4 (`LiquidResourceBar`).
 */
export type ResourceBarStyle = 'bar' | 'pips' | 'liquid';

/**
 * `orb`: a round pip. `paw`: a paw print (Kinship). `swirl`: an orb with wind trapped in it (Momentum): filled,
 * three arms turning one way and three gust arcs at different radii turning the other; empty, a hollow ring
 * with faint motes drifting round inside.
 */
export type ResourcePipShape = 'orb' | 'paw' | 'swirl';

export abstract class Resource {
    /** Unique resource type ID (e.g. 'rage', 'mana'). */
    abstract readonly id: string;
    /** Display name. */
    abstract readonly name: string;
    /** CSS color for UI rendering. */
    abstract readonly color: string;
    /** Lucide icon name for UI display. Swap-point for future SVG/PNG migration. */
    abstract readonly iconName: string;
    /** See `ResourceDisplay.barStyle`. */
    readonly barStyle?: ResourceBarStyle;
    /** See `ResourceDisplay.pipCrackleColor`. */
    readonly pipCrackleColor?: string;
    /** See `ResourceDisplay.pipShape`. */
    readonly pipShape?: ResourcePipShape;
    /** See `ResourceDisplay.pipEmptyColor`. */
    readonly pipEmptyColor?: string;
    /** See `ResourceDisplay.pipAccentColor`. */
    readonly pipAccentColor?: string;
    /** See `ResourceDisplay.pipGustColor`. */
    readonly pipGustColor?: string;
    /** See `ResourceDisplay.barDeepColor`. */
    readonly barDeepColor?: string;
    /** See `ResourceDisplay.tooltipLines`. */
    readonly tooltipLines?: readonly string[];
    /** See `ResourceDisplay.tooltipNotes`. */
    readonly tooltipNotes?: readonly string[];

    /**
     * Render-only: the terrain tiles a `terrainSiphon` drew on during the unit's last tick (empty when it
     * is not siphoning). Written by `tickTerrainSiphon` and read by `TerrainSiphonRenderer`. Never
     * serialized or fingerprinted; a restored unit refills it on its next tick.
     */
    siphonTiles: readonly SiphonTile[] = [];

    /** Current value. */
    current: number;
    /** Maximum value. */
    max: number;

    /** The unit this resource is attached to. Set by attach(). */
    protected unitId: string | null = null;

    constructor(initial: number, max: number) {
        this.current = initial;
        this.max = max;
    }

    /** Add an amount, clamped to [0, max]. */
    add(amount: number): void {
        this.current = Math.min(this.max, this.current + amount);
    }

    /** Spend an amount. Returns false if insufficient. */
    spend(amount: number): boolean {
        if (this.current < amount) return false;
        this.current -= amount;
        return true;
    }

    /** Whether the unit can afford the given cost. */
    canAfford(amount: number): boolean {
        return this.current >= amount;
    }

    /**
     * Attach this resource to a unit and subscribe to events.
     * Subclasses override to add their specific event listeners.
     */
    attach(unit: Unit, eventBus: EventBus): void {
        this.unitId = unit.id;
        this.subscribe(unit, eventBus);
    }

    /**
     * Detach from the event bus. Subclasses override to remove listeners.
     */
    detach(eventBus: EventBus): void {
        this.unsubscribe(eventBus);
        this.unitId = null;
    }

    /** Called each round; override for engine-context-dependent recovery (e.g. tile-based gain). */
    onRoundStart?(unit: Unit, engine: EngineContext): void;

    /** Called each simulation tick; override for continuous engine-context-dependent gain (e.g. proximity graze). */
    onTick?(unit: Unit, engine: EngineContext, dt: number): void;

    /**
     * Optional: set unit/engine context for live tooltip gain rates without applying gain.
     * Used by Light (per-round) and Gravity (per-second) tooltips after checkpoint restore.
     */
    primeDisplayContext?(unit: Unit, engine: EngineContext): void;

    /** Subclasses add their event subscriptions here. */
    protected abstract subscribe(unit: Unit, eventBus: EventBus): void;

    /** Subclasses remove their event subscriptions here. */
    protected abstract unsubscribe(eventBus: EventBus): void;

    toJSON(): Record<string, unknown> {
        return {
            id: this.id,
            current: this.current,
            max: this.max,
        };
    }

    /** Restore values from serialized data. */
    restoreFromJSON(data: Record<string, unknown>): void {
        this.current = data.current as number;
        this.max = data.max as number;
    }
}
