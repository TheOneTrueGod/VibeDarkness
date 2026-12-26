/**
 * ChargeBehaviour: lunge movement plus a damage sweep along the path, for charge abilities.
 *
 * Attach it to the lunge interval (`timingStart: 'start'`, `timingEnd: 'end'`). Each tick it moves the
 * caster along the lunge (reusing {@link LungeMovement}) and damages every enemy the swept capsule
 * touched, once per unit (de-duplicated through the note's `hitTargetIds`). Special tiles that list the
 * ability in `wokenByAbilities` are woken along the same capsule.
 *
 * The lunge note (aim, fixed direction, origin, hit list) is owned by the ability: it builds the note in
 * `beginActiveCast` and tells the behaviour how to find it via `getNote`. The behaviour captures the
 * lunge origin on the first tick (the live caster position, so windup knockback keeps the lunge aligned
 * with the telegraph) and can clear the note and `castPayload` when the window ends.
 *
 * With `withGrab(def)` the charge grabs instead of sweeping: the first enemy it touches (nearest the lunge
 * origin) is grabbed through `tryApplyGrab` and the lunge stops there. Grabs beat blocks. Enemies that cannot be
 * grabbed right now (held, just released) are passed through; one whose CC gate absorbs the grab is hit (no grab)
 * and the lunge carries on.
 *
 * With `withStopCheck(check, onStop)` the ability can end the lunge on the spot (a chain across the way, a trap line):
 * each tick the check sees the stretch just covered and may name the point where the caster stops. `withOnFinish`
 * tells the ability once how the lunge went.
 *
 * Use `createCharge(config)` in `castBehaviours`; `CastBehaviours.Charge` should be the same call.
 */
import type { Unit } from '../../game/units/Unit';
import { byHitPriority } from '../../game/units/hitPriority';
import type { AbilityEngineContext } from '../AbilityEngineContext';
import type {
    CastBehaviour,
    CastBehaviourBaseContext,
    CastBehaviourTickContext,
} from '../castBehaviourTypes';
import { LungeMovement, type LungeSegment, type LungeTarget } from '../behaviors/LungeMovement';
import { ThickLineHitbox } from '../../hitboxes/ThickLineHitbox';
import { tryDamageOrBlock } from '../blockingHelpers';
import type { GrabDef } from '../../crowdControl/grab/grabTypes';
import { isGrabImmune, isUngrabbable, tryApplyGrab } from '../../crowdControl/grab/tryApplyGrab';
import type { EngineContext } from '../../game/EngineContext';
import { canHit, type HitRule } from '../../game/hitRule';
import { wakeTilesHitBy } from '../../game/specialTiles/specialTileImpacts';

/** The slice of a charge note the behaviour reads and writes. Abilities may keep extra fields. */
export interface ChargeNoteLike extends LungeTarget {
    /** Unit ids already hit by this lunge; the behaviour appends to it. */
    hitTargetIds: string[];
    /** Set by a grab charge when its grab lands; the lunge stops moving and hitting. */
    grabbedUnitId?: string;
    /** Set when the stop check (`withStopCheck`) ended the lunge; it stops moving and hitting. */
    lungeCutShort?: boolean;
    /** Set once the lunge reached somebody, blocked hits included. Only kept for `withOnFinish`. */
    touchedAnyone?: boolean;
    /** Set once `withOnFinish` has run. */
    lungeFinished?: boolean;
}

/** How a lunge went (`withOnFinish`). */
export interface ChargeFinish {
    /** Somebody took a hit. */
    hitAnyone: boolean;
    /** It reached somebody, blocked hits included. A clean dodge does not count. */
    touchedAnyone: boolean;
    /** The stop check ended it early. */
    stopped: boolean;
}

export interface ChargeConfig<TNote extends ChargeNoteLike> {
    /** Lunge distance in px (measured from the lunge origin, excluding caster radius). */
    maxRange: number;
    /** Length of the lunge window in seconds; must match the interval the behaviour is attached to. */
    lungeDuration: number;
    /** Path capsule radius as a multiple of the caster radius. */
    capsuleRadiusMultiplier: number;
    damage: number | ((ctx: CastBehaviourTickContext) => number);
    /** Resolves the lunge note for this window (null skips the tick). */
    getNote: (ctx: CastBehaviourBaseContext) => TNote | null;
    /** Terrain sampling step (px) for the lunge; defaults to LungeMovement's. */
    collisionStep?: number;
}

/**
 * World point used for directional block checks (angle from defender toward "incoming").
 * Prefers a point behind the charger along motion so the blocked arc stays stable through
 * overlap/passthrough.
 */
export function approachSideAttackSource(
    caster: Unit,
    note: LungeTarget,
    segment: LungeSegment,
): { x: number; y: number } {
    const lookbackPx = Math.max(caster.radius * 6, 120);
    let nx: number | undefined;
    let ny: number | undefined;
    if (note.chargeDirX !== undefined && note.chargeDirY !== undefined) {
        const mag = Math.hypot(note.chargeDirX, note.chargeDirY);
        if (mag > 1e-6) {
            nx = note.chargeDirX / mag;
            ny = note.chargeDirY / mag;
        }
    }
    if (nx === undefined || ny === undefined) {
        const dx = segment.toX - segment.fromX;
        const dy = segment.toY - segment.fromY;
        const mag = Math.hypot(dx, dy);
        if (mag > 1e-6) {
            nx = dx / mag;
            ny = dy / mag;
        }
    }
    if (nx !== undefined && ny !== undefined) {
        return { x: caster.x - nx * lookbackPx, y: caster.y - ny * lookbackPx };
    }
    return { x: caster.x, y: caster.y };
}

/**
 * Moves the caster back along the swept segment to the first point where its centre is exactly
 * `caster.radius + unit.radius` from the unit's centre. Leaves it where it is when no such point lies on
 * the segment (for example it already overlapped the unit at the segment start).
 */
function stopCasterAtContact(caster: Unit, unit: Unit, segment: LungeSegment): void {
    const dx = segment.toX - segment.fromX;
    const dy = segment.toY - segment.fromY;
    const a = dx * dx + dy * dy;
    if (a < 1e-9) return;
    const fx = segment.fromX - unit.x;
    const fy = segment.fromY - unit.y;
    const reach = caster.radius + unit.radius;
    const b = 2 * (fx * dx + fy * dy);
    const c = fx * fx + fy * fy - reach * reach;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return;
    const t = (-b - Math.sqrt(disc)) / (2 * a);
    if (t < 0 || t > 1) return;
    caster.x = segment.fromX + dx * t;
    caster.y = segment.fromY + dy * t;
    caster.invalidateMovementPath();
}

export class ChargeBehaviour<TNote extends ChargeNoteLike = ChargeNoteLike> implements CastBehaviour {
    private readonly config: ChargeConfig<TNote>;
    private readonly lunge: LungeMovement;
    private _blockSource: 'caster' | 'approach' = 'caster';
    private _stopOnBlocked = false;
    private _advanceOnLastTick = true;
    private _clearNoteOnEnd = false;
    private _onHit: ((hitUnit: Unit, ctx: CastBehaviourTickContext) => void) | null = null;
    private _onEnd: ((ctx: CastBehaviourTickContext, note: TNote) => void) | null = null;
    private _grab: GrabDef | null = null;
    private _hitRule: HitRule | undefined;
    private _stopOnFirstHit = false;
    private _stopCheck: ((segment: LungeSegment, ctx: CastBehaviourTickContext) => { x: number; y: number } | null) | null = null;
    private _onStop: ((point: { x: number; y: number }, ctx: CastBehaviourTickContext) => void) | null = null;
    private _onFinish: ((ctx: CastBehaviourTickContext, finish: ChargeFinish) => void) | null = null;

    constructor(config: ChargeConfig<TNote>) {
        this.config = config;
        // Progress is read from the timing window, so the lunge itself has no windup offset.
        this.lunge = new LungeMovement({
            maxRange: config.maxRange,
            lungeDuration: config.lungeDuration,
            windupTime: 0,
            ...(config.collisionStep !== undefined ? { collisionStep: config.collisionStep } : {}),
        });
    }

    /**
     * Where blocking checks measure the incoming attack from. `'caster'` (default) uses the caster's
     * position; `'approach'` uses a point behind the charger along its motion, which keeps the
     * blocked arc stable once the charger overlaps the defender.
     */
    withBlockSource(source: 'caster' | 'approach'): this {
        this._blockSource = source;
        return this;
    }

    /** A blocked hit ends the unit loop for this tick; remaining units are retried on the next tick. */
    withStopOnBlocked(enabled = true): this {
        this._stopOnBlocked = enabled;
        return this;
    }

    /**
     * Whether the window's last tick still moves and hits. Default true. Set false when the
     * ability historically stopped one tick short of the end.
     */
    withAdvanceOnLastTick(enabled: boolean): this {
        this._advanceOnLastTick = enabled;
        return this;
    }

    /** On the last tick, clears the ability note and the active cast's `castPayload`. */
    withClearNoteOnEnd(enabled = true): this {
        this._clearNoteOnEnd = enabled;
        return this;
    }

    /** Runs once per unit that took a hit (for hit visuals). Runs after the hit is recorded. */
    withOnHit(cb: (hitUnit: Unit, ctx: CastBehaviourTickContext) => void): this {
        this._onHit = cb;
        return this;
    }

    /**
     * Grab instead of sweeping: the first enemy touched is grabbed with `def` and the lunge stops. Contact
     * damage is still the config's `damage` (use 0 for a pure grab; the grab's release deals its own).
     */
    withGrab(def: GrabDef): this {
        this._grab = def;
        return this;
    }

    /**
     * Who the sweep may hit (default hostile). A Wild rule (`wildHitRule`) hits every unit except kin,
     * on any team.
     */
    withHitRule(rule: HitRule): this {
        this._hitRule = rule;
        return this;
    }

    /**
     * The lunge ends at the first unit it hits: the caster stops where it first touches that unit, and
     * the rest of the window neither moves nor hits.
     */
    withStopOnFirstHit(enabled = true): this {
        this._stopOnFirstHit = enabled;
        return this;
    }

    /**
     * Lets something in the way end the lunge. `check` gets the stretch covered this tick (already cut at walls) and
     * returns the point on it where the caster stops, or null to run on. The caster then stands exactly there, units
     * met before the point are still hit, the rest of the window neither moves nor hits, and `onStop` runs once.
     * A lunge that a hit ends first (`withStopOnFirstHit`, `withGrab`) never reaches the point.
     */
    withStopCheck(
        check: (segment: LungeSegment, ctx: CastBehaviourTickContext) => { x: number; y: number } | null,
        onStop: (point: { x: number; y: number }, ctx: CastBehaviourTickContext) => void,
    ): this {
        this._stopCheck = check;
        this._onStop = onStop;
        return this;
    }

    /**
     * Runs once when the lunge is over: on the tick a stop check, first hit or grab ends it (after `onStop`), else on
     * the window's last tick (before `withOnEnd`). An interrupted lunge never finishes.
     */
    withOnFinish(cb: (ctx: CastBehaviourTickContext, finish: ChargeFinish) => void): this {
        this._onFinish = cb;
        return this;
    }

    /** Runs on the last tick after any movement and hits, before the note is cleared. */
    withOnEnd(cb: (ctx: CastBehaviourTickContext, note: TNote) => void): this {
        this._onEnd = cb;
        return this;
    }

    /** Whether this charge could ever do anything to `target` (see `AbilityStatic.canStrike`). A grab has to take hold. */
    canStrike(caster: Unit, target: Unit): boolean {
        return canHit(this._hitRule, caster.teamId, target) && !(this._grab && isUngrabbable(target));
    }

    onTick(ctx: CastBehaviourTickContext): void {
        const note = this.config.getNote(ctx);
        if (!note) return;

        // A landed grab, a stop-on-first-hit stop or a stop check ends the lunge: no more movement or hits.
        const lungeOver = note.grabbedUnitId !== undefined
            || note.lungeCutShort === true
            || (this._stopOnFirstHit && note.lungeStopped === true);
        let endedNow = false;
        if (!lungeOver && (this._advanceOnLastTick || !ctx.isLastTick)) {
            if (note.lungeOriginX === undefined) {
                note.lungeOriginX = ctx.caster.x;
                note.lungeOriginY = ctx.caster.y;
            }
            const covered = this.lunge.advanceByProgress(
                ctx.caster,
                note,
                this.prevProgress(ctx),
                ctx.windowProgress,
                ctx.engine,
            );
            const stopAt = this.findStop(ctx, covered);
            const segment = stopAt ? { ...covered, toX: stopAt.x, toY: stopAt.y } : covered;
            const endedByHit = this.damageEnemiesInPath(ctx, note, segment);
            this.wakeTilesInPath(ctx, note, segment);
            if (stopAt && !endedByHit) {
                note.lungeCutShort = true;
                this._onStop?.(stopAt, ctx);
            }
            endedNow = endedByHit || stopAt !== null;
        }

        if (endedNow || ctx.isLastTick) this.finish(ctx, note);
        if (ctx.isLastTick) {
            this._onEnd?.(ctx, note);
            if (this._clearNoteOnEnd) this.clearNote(ctx);
        }
    }

    /** Asks the stop check about the stretch just covered, and puts the caster on the point it names. */
    private findStop(ctx: CastBehaviourTickContext, covered: LungeSegment): { x: number; y: number } | null {
        // Standing against a wall covers nothing.
        if (!this._stopCheck || (covered.fromX === covered.toX && covered.fromY === covered.toY)) return null;
        const point = this._stopCheck(covered, ctx);
        if (!point) return null;
        ctx.caster.x = point.x;
        ctx.caster.y = point.y;
        ctx.caster.invalidateMovementPath();
        return point;
    }

    private finish(ctx: CastBehaviourTickContext, note: TNote): void {
        if (!this._onFinish || note.lungeFinished) return;
        note.lungeFinished = true;
        const hitAnyone = note.hitTargetIds.length > 0;
        this._onFinish(ctx, {
            hitAnyone,
            touchedAnyone: hitAnyone || note.touchedAnyone === true,
            stopped: note.lungeCutShort === true,
        });
    }

    /**
     * Window progress at the start of this tick. The window clamps it at 0, but a tick that straddles
     * the windup end begins before the lunge, so the swept segment starts slightly behind the origin.
     */
    private prevProgress(ctx: CastBehaviourTickContext): number {
        if (ctx.prevWindowProgress > 0 || ctx.localDt === undefined) return ctx.prevWindowProgress;
        return Math.min(0, ctx.windowProgress - ctx.localDt / this.config.lungeDuration);
    }

    private clearNote(ctx: CastBehaviourTickContext): void {
        const active = ctx.caster.activeAbilities.find((a) => a.abilityId === ctx.abilityId);
        if (active) active.castPayload = undefined;
        ctx.caster.clearAbilityNote();
    }

    /** Tiles the lunge crossed this tick (`wokenByAbilities`). They never stop the charge. */
    private wakeTilesInPath(ctx: CastBehaviourTickContext, note: TNote, segment: LungeSegment): void {
        // A stop-on-first-hit lunge pulls the caster back to the contact point: the sweep ends there too.
        const stoppedAtHit = this._stopOnFirstHit && note.lungeStopped;
        wakeTilesHitBy(
            ctx.engine,
            ctx.abilityId,
            { x: segment.fromX, y: segment.fromY },
            stoppedAtHit ? ctx.caster : { x: segment.toX, y: segment.toY },
            ctx.caster.radius * this.config.capsuleRadiusMultiplier,
        );
    }

    /** Hits the units along the segment. Returns whether a hit ended the lunge (first hit or grab). */
    private damageEnemiesInPath(ctx: CastBehaviourTickContext, note: TNote, segment: LungeSegment): boolean {
        const eng: AbilityEngineContext = ctx.engine;
        const caster = ctx.caster;
        const capsuleRadius = caster.radius * this.config.capsuleRadiusMultiplier;
        const hitUnits = ThickLineHitbox.getUnitsInHitbox(
            eng, caster, segment.fromX, segment.fromY, segment.toX, segment.toY, capsuleRadius,
            this._hitRule,
        );
        const source = this._blockSource === 'approach'
            ? approachSideAttackSource(caster, note, segment)
            : { x: caster.x, y: caster.y };
        const damage = typeof this.config.damage === 'function' ? this.config.damage(ctx) : this.config.damage;
        const grab = this._grab;
        if (grab || this._stopOnFirstHit) {
            // "First unit hit" along the lunge: nearest the start of this tick's swept segment.
            hitUnits.sort(byHitPriority((a, b) =>
                Math.hypot(a.x - segment.fromX, a.y - segment.fromY) - Math.hypot(b.x - segment.fromX, b.y - segment.fromY)));
        }

        for (const unit of hitUnits) {
            if (note.hitTargetIds.includes(unit.id)) continue;
            if (unit.hasIFrames(eng.gameTime)) continue;
            if (grab && isGrabImmune(unit)) continue;

            const outcome = tryDamageOrBlock(unit, {
                engine: eng,
                gameTime: eng.gameTime,
                eventBus: eng.eventBus,
                attackerX: source.x,
                attackerY: source.y,
                attackerId: caster.id,
                abilityId: ctx.abilityId,
                damage,
                attackType: 'charging',
                beatsBlocks: grab !== null,
            });
            if (outcome.blocked && this._onFinish) note.touchedAnyone = true;
            if (!outcome.hit) {
                if (this._stopOnBlocked) return false;
                continue;
            }
            note.hitTargetIds.push(unit.id);
            this._onHit?.(unit, ctx);
            if (this._stopOnFirstHit) {
                note.lungeStopped = true;
                stopCasterAtContact(caster, unit, segment);
                return true;
            }
            if (grab && unit.isAlive()) {
                const result = tryApplyGrab(unit, caster, grab, ctx.abilityId, eng as unknown as EngineContext);
                if (result.outcome === 'grabbed') {
                    note.grabbedUnitId = unit.id;
                    return true;
                }
            }
        }
        return false;
    }
}

/** Builds a Charge behaviour. Intended to be exposed as `CastBehaviours.Charge(config)`. */
export function createCharge<TNote extends ChargeNoteLike>(config: ChargeConfig<TNote>): ChargeBehaviour<TNote> {
    return new ChargeBehaviour(config);
}
