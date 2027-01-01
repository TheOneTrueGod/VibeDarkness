/**
 * CombatLogStore - a client-side record of the hits in a battle, for the combat log panel.
 *
 * Observer only (like GameRenderer's `damage_taken` listener): it never touches engine state and is never
 * serialized. It listens to `damage_taken` on whichever engine it is attached to and snapshots what a log row
 * needs at the moment of the hit (who, allegiance, portrait, amount, source), because units may die or despawn
 * before the row is drawn.
 *
 * Engine swaps: the session replaces its engine on rewind / ITS rollback / resync, so the owner calls
 * {@link CombatLogStore.attach} with the current engine (e.g. on a poll). Attaching a different engine drops
 * entries newer than that engine's `gameTick`: those hits were undone. Hits recorded while the same engine's
 * tick has gone backwards are trimmed the same way.
 *
 * Loss of life (`life_lost`) is logged as its own kind of row.
 *
 * Which hits are logged: every `damage_taken` with `amount > 0`, plus hits fully soaked by armour or shields
 * (`amount === 0` but `incomingDamage > 0`), which read as "did 0 damage" with the absorbed numbers in the
 * tooltip. Events with no damage at all are ignored.
 *
 * The API fits React's `useSyncExternalStore`: {@link subscribe} + {@link getSnapshot} (a stable array that is
 * replaced on every change).
 */

import type { DamageSource, DamageTakenEvent, EventBus, LifeLostEvent, UnitAlertedEvent } from '../EventBus';
import { areAllies, areEnemies, type TeamId } from '../teams';

/** Default most entries kept; the oldest are dropped first. */
export const COMBAT_LOG_DEFAULT_MAX_ENTRIES = 200;

/**
 * Rounds an entry stays in the log. An entry from round R is dropped once the engine's `roundNumber` reaches
 * `R + COMBAT_LOG_DEFAULT_LIFETIME_ROUNDS`. Overridable per store via `CombatLogStoreOptions.lifetimeRounds`.
 */
export const COMBAT_LOG_DEFAULT_LIFETIME_ROUNDS = 2;

/** What a log entry records. Absent `kind` means 'damage'. */
export type CombatLogEntryKind = 'damage' | 'lifeLoss' | 'alert';

/** How a unit relates to the local player, for colouring and wording (never names). */
export type CombatLogAllegiance = 'self' | 'ally' | 'enemy' | 'neutral';

/** What a log row needs to draw a unit after it may be gone. */
export interface CombatLogUnitSnapshot {
    unitId: string;
    characterId: string;
    /** Campaign portrait for player units. */
    portraitId?: string;
    teamId: TeamId;
    allegiance: CombatLogAllegiance;
}

export interface CombatLogEntry {
    /** Unique within a store (monotonic). */
    id: number;
    /**
     * 'damage' (default) is a hit. 'lifeLoss' is life taken without one (`life_lost`). 'alert' is `target` becoming alerted: `attacker` and `source` are null,
     * the damage numbers 0.
     */
    kind?: CombatLogEntryKind;
    /** Engine `roundNumber` when it happened; drives the lifetime pruning. */
    roundNumber: number;
    /** Engine tick the hit landed on. */
    gameTick: number;
    /**
     * Engine world time (seconds, `engine.gameTime`) when the hit landed. Rounds are `ROUND_DURATION` of this
     * clock (round N starts at `(N - 1) * ROUND_DURATION`), so it places the hit on the round timeline.
     */
    gameTime: number;
    sourceUnitId: string | null;
    targetUnitId: string;
    /** Null when there was no source unit, or it could not be found. */
    attacker: CombatLogUnitSnapshot | null;
    /** Null when the target could not be found (should not happen). */
    target: CombatLogUnitSnapshot | null;
    /** HP lost. */
    amount: number;
    /** Damage before shields / armour (falls back to `amount`). */
    incomingDamage: number;
    armourRemoved: number;
    shieldAbsorbed: number;
    /** What dealt the hit; null when the engine did not say. */
    source: DamageSource | null;
}

/** The slice of a unit the store reads. */
export interface CombatLogUnitLike {
    id: string;
    characterId: string;
    portraitId?: string | undefined;
    teamId: TeamId;
    ownerId: string;
}

/** The slice of `GameEngine` the store reads (a real engine satisfies it; tests can fake it). */
export interface CombatLogEngine {
    readonly eventBus: Pick<EventBus, 'on' | 'off'>;
    readonly gameTick: number;
    /** World time in seconds (the clock rounds are counted on). */
    readonly gameTime: number;
    /** The engine's round counter (1-based); entries expire by it. */
    readonly roundNumber: number;
    readonly localPlayerId: string;
    getUnit(id: string): CombatLogUnitLike | undefined;
    getLocalPlayerTeamId(): TeamId;
}

export interface CombatLogStoreOptions {
    maxEntries?: number;
    /** Rounds an entry lives (default {@link COMBAT_LOG_DEFAULT_LIFETIME_ROUNDS}). */
    lifetimeRounds?: number;
}

/** Allegiance of a unit to the local player: their own unit, same side, hostile, or neither. */
export function combatLogAllegiance(
    unit: Pick<CombatLogUnitLike, 'ownerId' | 'teamId'>,
    localPlayerId: string,
    localTeamId: TeamId,
): CombatLogAllegiance {
    if (unit.ownerId === localPlayerId) return 'self';
    if (areAllies(unit.teamId, localTeamId)) return 'ally';
    if (areEnemies(unit.teamId, localTeamId)) return 'enemy';
    return 'neutral';
}

const EMPTY: readonly CombatLogEntry[] = Object.freeze([]);

export class CombatLogStore {
    private readonly maxEntries: number;
    private readonly lifetimeRounds: number;
    private engine: CombatLogEngine | null = null;
    private entries: readonly CombatLogEntry[] = EMPTY;
    private nextId = 1;
    private readonly listeners = new Set<() => void>();
    private disposed = false;

    private readonly onDamageTaken = (event: DamageTakenEvent): void => this.record(event);

    private readonly onLifeLost = (event: LifeLostEvent): void => this.record(event, 'lifeLoss');

    private readonly onUnitAlerted = (event: UnitAlertedEvent): void => this.recordAlert(event);

    constructor(options: CombatLogStoreOptions = {}) {
        this.lifetimeRounds = Math.max(1, options.lifetimeRounds ?? COMBAT_LOG_DEFAULT_LIFETIME_ROUNDS);
        this.maxEntries = Math.max(1, options.maxEntries ?? COMBAT_LOG_DEFAULT_MAX_ENTRIES);
    }

    /**
     * Listen to `engine` (idempotent for the same engine). A different engine detaches the old one and drops
     * entries newer than the new engine's tick. `null` detaches and keeps the entries.
     */
    attach(engine: CombatLogEngine | null): void {
        if (this.disposed) return;
        if (engine === this.engine) {
            if (engine) this.prune(engine);
            return;
        }
        if (this.engine) {
            this.engine.eventBus.off('damage_taken', this.onDamageTaken);
            this.engine.eventBus.off('life_lost', this.onLifeLost);
            this.engine.eventBus.off('unit_alerted', this.onUnitAlerted);
        }
        this.engine = engine;
        if (!engine) return;
        engine.eventBus.on('damage_taken', this.onDamageTaken);
        engine.eventBus.on('life_lost', this.onLifeLost);
        engine.eventBus.on('unit_alerted', this.onUnitAlerted);
        this.trimAfter(engine.gameTick);
        this.prune(engine);
    }

    /** The engine currently listened to. */
    getAttachedEngine(): CombatLogEngine | null {
        return this.engine;
    }

    subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    };

    getSnapshot = (): readonly CombatLogEntry[] => this.entries;

    clear(): void {
        if (this.entries.length === 0) return;
        this.setEntries(EMPTY);
    }

    /** Detach from the engine and drop listeners. The store does nothing afterwards. */
    dispose(): void {
        this.attach(null);
        this.disposed = true;
        this.listeners.clear();
    }

    private record(event: DamageTakenEvent, kind?: 'lifeLoss'): void {
        const engine = this.engine;
        if (!engine) return;
        const amount = Math.max(0, event.amount);
        const incomingDamage = Math.max(amount, event.incomingDamage ?? amount);
        if (amount <= 0 && incomingDamage <= 0) return;

        const tick = engine.gameTick;
        this.trimAfter(tick, false);

        const snapshot = (id: string | null) => this.snapshotUnit(engine, id);

        const entry: CombatLogEntry = {
            id: this.nextId++,
            ...(kind ? { kind } : {}),
            roundNumber: engine.roundNumber,
            gameTick: tick,
            gameTime: engine.gameTime,
            sourceUnitId: event.sourceUnitId ?? null,
            targetUnitId: event.unitId,
            attacker: snapshot(event.sourceUnitId ?? null),
            target: snapshot(event.unitId),
            amount,
            incomingDamage,
            armourRemoved: event.armourRemoved ?? 0,
            shieldAbsorbed: event.shieldAbsorbed ?? 0,
            source: event.source ? { ...event.source } : null,
        };
        this.append(engine, entry);
    }

    private recordAlert(event: UnitAlertedEvent): void {
        const engine = this.engine;
        if (!engine) return;
        const tick = engine.gameTick;
        this.trimAfter(tick, false);
        this.append(engine, {
            id: this.nextId++,
            kind: 'alert',
            roundNumber: engine.roundNumber,
            gameTick: tick,
            gameTime: engine.gameTime,
            sourceUnitId: null,
            targetUnitId: event.unitId,
            attacker: null,
            target: this.snapshotUnit(engine, event.unitId),
            amount: 0,
            incomingDamage: 0,
            armourRemoved: 0,
            shieldAbsorbed: 0,
            source: null,
        });
    }

    private snapshotUnit(engine: CombatLogEngine, id: string | null): CombatLogUnitSnapshot | null {
        if (id == null) return null;
        const unit = engine.getUnit(id);
        if (!unit) return null;
        return {
            unitId: unit.id,
            characterId: unit.characterId,
            ...(unit.portraitId ? { portraitId: unit.portraitId } : {}),
            teamId: unit.teamId,
            allegiance: combatLogAllegiance(unit, engine.localPlayerId, engine.getLocalPlayerTeamId()),
        };
    }

    private append(engine: CombatLogEngine, entry: CombatLogEntry): void {
        const next = [...this.entries, entry];
        if (next.length > this.maxEntries) next.splice(0, next.length - this.maxEntries);
        this.entries = next;
        this.prune(engine);
        for (const listener of this.listeners) listener();
    }

    /**
     * Drop entries whose round is `lifetimeRounds` or more behind the engine's round counter. Pure function of
     * (entries, roundNumber), so live play, recovery and replays agree. Call whenever the round may have moved
     * (the owner polls via {@link attach}).
     */
    private prune(engine: CombatLogEngine): void {
        const oldestKept = engine.roundNumber - this.lifetimeRounds + 1;
        if (this.entries.length === 0 || this.entries[0]!.roundNumber >= oldestKept) return;
        this.setEntries(this.entries.filter((e) => e.roundNumber >= oldestKept));
    }

    /** Drop entries after `tick` (they were rolled back). */
    private trimAfter(tick: number, notify = true): void {
        const last = this.entries[this.entries.length - 1];
        if (!last || last.gameTick <= tick) return;
        const kept = this.entries.filter((e) => e.gameTick <= tick);
        if (notify) this.setEntries(kept);
        else this.entries = kept;
    }

    private setEntries(next: readonly CombatLogEntry[]): void {
        this.entries = next;
        for (const listener of this.listeners) listener();
    }
}
