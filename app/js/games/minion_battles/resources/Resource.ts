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
    /** `pips` bars only: CSS colour of a pip's rim. Default: `color`. */
    pipBorderColor?: string;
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
    /**
     * Set on a resource drawn inside another resource's bar rather than on its own row (Heat in Charge's
     * bar): the id of the host resource. See {@link Resource.reservesSlotsOf}.
     */
    reservesSlotsOf?: string;
    /**
     * Host bars only: the points another resource currently takes from this one's max, drawn from the
     * right end of the bar, and the lines that resource adds to this one's tooltip.
     */
    reservedSlots?: ReservedSlotsDisplay;
}

/** What a host bar needs to draw the resource reserving its slots (Heat in Charge's bar). */
export interface ReservedSlotsDisplay {
    /** The reserving resource's id (e.g. `heat`). */
    id: string;
    name: string;
    /** Slots taken, from the right end of the bar. */
    count: number;
    /** Fill colour of a reserved pip. */
    color: string;
    /** Rim colour of a reserved pip. Default: `color`. */
    borderColor?: string;
    /** Shape of a reserved pip. Default `orb`. */
    pipShape?: ResourcePipShape;
    /** If present, the host tooltip shows "-N per round" for the reserving resource. */
    perRoundLoss?: number;
}

/**
 * `bar`: plain fill. `pips`: one orb per point of max. `liquid`: a fill whose leading edge is a moving
 * liquid surface, with a caustic glint, bubbles and faint ticks every 4 (`LiquidResourceBar`).
 */
export type ResourceBarStyle = 'bar' | 'pips' | 'liquid';

/**
 * `orb`: a round pip. `paw`: a paw print (Kinship). `swirl`: an orb with wind trapped in it (Momentum): filled,
 * three arms turning one way and three gust arcs at different radii turning the other; empty, a hollow ring
 * with faint motes drifting round inside. `flame`: an orb with a flame flickering inside (Heat).
 */
export type ResourcePipShape = 'orb' | 'paw' | 'swirl' | 'flame';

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
    /** See `ResourceDisplay.pipBorderColor`. */
    readonly pipBorderColor?: string;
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
     * Inverted ("negative") resource, such as Heat: paying a cost of N raises it by N (`spend`), and
     * gaining or recovering N lowers it by N (`add`, so refunds and grants lower it too). It can be paid
     * while it has room under its {@link capacity}.
     */
    readonly inverted?: boolean;
    /**
     * Id of another resource on the same unit whose slots this one takes: each point of this resource
     * lowers that one's {@link capacity} by 1, and the host's bar draws these points from its right end
     * (Heat takes Charge's slots). This resource then has no row of its own, and its capacity is the
     * host's max. The link is made by {@link linkReservedSlots} when resources attach.
     */
    readonly reservesSlotsOf?: string;
    /** Order among the unit's resources at round start: lower runs first. Default 0. Heat dissipates before Charge recovers. */
    readonly roundStartOrder?: number;

    /** Runtime link (never serialized): the resource taking this one's slots. Set by {@link linkReservedSlots}. */
    reservedBy: Resource | null = null;
    /** Runtime link (never serialized): the resource whose slots this one takes. Set by {@link linkReservedSlots}. */
    reservesFrom: Resource | null = null;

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

    /** Points of this resource's max currently taken by the resource reserving its slots. */
    get reservedCount(): number {
        if (!this.reservedBy) return 0;
        return Math.max(0, Math.min(this.max, Math.floor(this.reservedBy.current)));
    }

    /**
     * The most this resource can hold right now. Normally `max` less any reserved slots; for a resource
     * that reserves another's slots, the host's max.
     */
    get capacity(): number {
        if (this.reservesFrom) return this.reservesFrom.max;
        return this.max - this.reservedCount;
    }

    /** See `ResourceDisplay.reservedSlots`: what the host bar draws for the resource taking its slots. */
    get reservedSlots(): ReservedSlotsDisplay | undefined {
        const by = this.reservedBy;
        if (!by) return undefined;
        return {
            id: by.id,
            name: by.name,
            count: this.reservedCount,
            color: by.color,
            ...(by.pipBorderColor !== undefined ? { borderColor: by.pipBorderColor } : {}),
            ...(by.pipShape !== undefined ? { pipShape: by.pipShape } : {}),
            ...(by.perRoundLoss !== undefined ? { perRoundLoss: by.perRoundLoss } : {}),
        };
    }

    /** Inverted resources: how much they fall each round, shown in the host tooltip. */
    get perRoundLoss(): number | undefined {
        return undefined;
    }

    /**
     * Gain or recover an amount. Normal resources rise, clamped to {@link capacity}. Inverted resources
     * fall, clamped to 0.
     */
    add(amount: number): void {
        if (this.inverted) {
            this.current = Math.max(0, this.current - amount);
            return;
        }
        this.current = Math.min(this.capacity, this.current + amount);
    }

    /**
     * Pay an amount. Returns false if it cannot be paid. Normal resources fall; inverted resources rise,
     * and a host whose slots they take loses any points past its new capacity.
     */
    spend(amount: number): boolean {
        if (!this.canAfford(amount)) return false;
        if (this.inverted) {
            this.current += amount;
            this.reservesFrom?.clampToCapacity();
            return true;
        }
        this.current -= amount;
        return true;
    }

    /** Whether the unit can pay the given cost: enough left, or (inverted) enough room under capacity. */
    canAfford(amount: number): boolean {
        if (this.inverted) return this.current + amount <= this.capacity;
        return this.current >= amount;
    }

    /** Drop any points above {@link capacity} (a reserving resource just took slots). */
    clampToCapacity(): void {
        this.current = Math.min(this.current, Math.max(0, this.capacity));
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

/**
 * Links every resource with `reservesSlotsOf` to its host among `resources` (both directions), and
 * clears links whose partner is gone. Call after a unit's resource list changes.
 */
export function linkReservedSlots(resources: readonly Resource[]): void {
    for (const r of resources) {
        r.reservedBy = null;
        r.reservesFrom = null;
    }
    for (const r of resources) {
        if (!r.reservesSlotsOf) continue;
        const host = resources.find((h) => h.id === r.reservesSlotsOf);
        if (!host) continue;
        r.reservesFrom = host;
        host.reservedBy = r;
    }
}
