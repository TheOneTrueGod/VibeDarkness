import type { Unit } from '../../game/units/Unit';
import type { HitboxEngineContext } from '../../hitboxes/Hitbox';
import { Effect } from '../../game/effects/Effect';
import type { HitboxDef } from '../hitboxDef';
import { resolveHitbox } from '../hitboxDef';
import type { HitboxSpec } from '../../hitboxes/HitboxSpec';
import type {
    CastBehaviour,
    CastBehaviourSetupContext,
    CastBehaviourTickContext,
    CastBehaviourInterruptContext,
    CastBehaviourBaseContext,
    CastBehaviourRenderContext,
} from '../castBehaviourTypes';
import type { ResolvedTarget } from '../../game/types';
import { BaseAttackBehaviour } from './BaseAttackBehaviour';
import type { TryDamageOrBlockParams } from '../blockingHelpers';
import { getLockOnRange as getLockOnRangeFromMax } from '../targetLockTracking';
import { resolveMeleeSlideDirection } from '../meleeSlideDirection';
import { findMeleeAimPixelInTargets } from '../targeting';
import { assignHitSlots, priorityFillHits } from '../priorityFillHits';
import { casterSlideMagnitude } from './CasterSlideBehaviour';
import { findEchoTokens, runEchoBursts, type EchoBurstSpec, type EchoSpec } from '../echo/echo';

/**
 * Returns the effective max range for pixel-target clamping.
 * Returns null when the hitbox has no meaningful range (custom shape or absent).
 */
function getHitboxMaxRange(def: HitboxDef | HitboxSpec | null): number | null {
    if (def === null) return null;
    // HitboxSpec exposes .maxRange directly.
    if ('maxRange' in def) return def.maxRange;
    // HitboxDef plain-object: custom/cone shapes and circle 'caster' range have no fixed pixel range.
    if (def.shape === 'custom' || def.shape === 'cone') return null;
    if (def.range === 'caster') return null;
    return def.range;
}

function getLockOnRange(def: HitboxDef | HitboxSpec | null): number {
    if (def === null) return getLockOnRangeFromMax(null);
    if ('maxRange' in def) return getLockOnRangeFromMax(def.maxRange);
    if (def.shape === 'custom') return getLockOnRangeFromMax(null);
    if (def.range === 'caster') return getLockOnRangeFromMax(null);
    return getLockOnRangeFromMax(def.range);
}

// ---- Payload ----

interface LockedUnit {
    unitId: string;
}

interface MeleeAttackPayload {
    aimDirX: number;
    aimDirY: number;
    /**
     * Original click world position, appended by the UI for multi-target HitboxSpec abilities.
     * When set, `onTick` uses it as the aim point instead of the locked-on unit's live position,
     * so the perpendicular bar keeps the angle the player intended even if units shift slightly.
     */
    aimPixel: { x: number; y: number } | null;
    lockedUnits: LockedUnit[];
    /**
     * Unit IDs that have successfully evaded this attack. These units are excluded from
     * hitbox hits even if they overlap the impact area, because the aim-point is now at
     * the frozen pixel position (already stored in active.targets via unitAbilityTick).
     */
    evadedUnitIds: Set<string>;
    interrupted: boolean;
    impactFired: boolean;
}

// ---- Behaviour class ----

/** Progress through the active window when the hit resolves. 0 fires on the first tick of that window. */
export const MELEE_ATTACK_DEFAULT_IMPACT_AT = 0.4;

export class MeleeAttackBehaviour extends BaseAttackBehaviour implements CastBehaviour {
    /** Lock-ons are judged by the tether (lock-on range), not the ability's centre-distance range. */
    readonly keepsUnitTargetsBeyondRange = true;
    private hitboxDef: HitboxDef | HitboxSpec | null = null;
    private impactEffectType: string = 'punch';
    private impactVFXCallback: ((ctx: CastBehaviourTickContext, hitUnits: Unit[], aimX: number, aimY: number) => void) | null = null;
    private impactAt: number = MELEE_ATTACK_DEFAULT_IMPACT_AT;
    private slideConfig = { forwardDistance: 12, backwardDistance: 0 };
    private maxHits: number = 1;
    private echo: { spec: EchoSpec; burst: EchoBurstSpec } | null = null;
    /**
     * When set, overrides the hitbox-derived lock-on range for guaranteed hits.
     * Runtime range = caster.radius + target.radius + lockOnExtraOverride.
     * Use withLockOnExtra() for basic attacks where the default 100px tether is too generous.
     */
    private lockOnExtraOverride: number | null = null;
    /**
     * Resolve-time lock-on policy. Source of truth for MeleeAttack hit resolution
     * (SelectTargetDef.lockOnMode documents the same intent for Instant/AoE helpers).
     * Default `'tether'` preserves melee forgiveness; `'strictHitbox'` drops tether
     * and uses priority fill against in-shape units only.
     */
    private lockOnMode: 'tether' | 'strictHitbox' = 'tether';
    /**
     * When true, lock-on and aim come only from this window's own resolved target, never from the
     * shared positional `order.targets` (which describe only the last select step of a
     * multi-select ability). Use for each strike of a combo with several select steps.
     */
    private ownTargetOnly = false;
    /**
     * Which lock-ons this behaviour tethers: the select's primary hitbox lock-ons (default) or its
     * `companionHitboxes` lock-ons. Set `'companion'` on the behaviour that resolves a companion hitbox.
     */
    private lockOnRole: 'primary' | 'companion' = 'primary';

    withHitbox(def: HitboxDef | HitboxSpec): this {
        this.hitboxDef = def;
        return this;
    }

    withImpact(effectType: string): this {
        this.impactEffectType = effectType;
        return this;
    }

    withDamage(amount: number, opts?: { attackType?: TryDamageOrBlockParams['attackType'] }): this;
    withDamage(resolver: (ctx: CastBehaviourTickContext, unit: Unit) => number, opts?: { attackType?: TryDamageOrBlockParams['attackType'] }): this;
    withDamage(
        amountOrResolver: number | ((ctx: CastBehaviourTickContext, unit: Unit) => number),
        opts?: { attackType?: TryDamageOrBlockParams['attackType'] },
    ): this {
        if (typeof amountOrResolver === 'number') {
            this.setDeclarativeDamage(amountOrResolver, opts?.attackType ?? 'melee');
        } else {
            this.setDeclarativeDamageResolver(amountOrResolver, opts?.attackType ?? 'melee');
        }
        return this;
    }

    withImpactAt(progress: number): this {
        this.impactAt = progress;
        return this;
    }

    /**
     * Override the default point-impact VFX with a custom spawner.
     * Called at impact time regardless of whether any units were hit.
     * `aimX/aimY` is the resolved aim point (already clamped to hitbox range).
     */
    withImpactVFX(
        fn: (ctx: CastBehaviourTickContext, hitUnits: Unit[], aimX: number, aimY: number) => void,
    ): this {
        this.impactVFXCallback = fn;
        return this;
    }

    /**
     * Echo: after the hit, burst at the caster's closest dropped weapons (`spec.count`), then destroy
     * them. Tokens are read before the impact VFX, so a token this hit drops does not echo.
     */
    withEcho(spec: EchoSpec, burst: EchoBurstSpec): this {
        this.echo = { spec, burst };
        return this;
    }

    withSlide(cfg: { forwardDistance: number; backwardDistance: number }): this {
        this.slideConfig = cfg;
        return this;
    }

    // How many targets to lock on to (starting from the behaviour's targetIndex slot).
    withMaxHits(n: number): this {
        this.maxHits = n;
        return this;
    }

    withLockOnExtra(px: number): this {
        this.lockOnExtraOverride = px;
        return this;
    }

    /** See {@link MeleeAttackBehaviour.lockOnRole}. */
    withLockOnRole(role: 'primary' | 'companion'): this {
        this.lockOnRole = role;
        return this;
    }

    /** See {@link MeleeAttackBehaviour.ownTargetOnly}. */
    withOwnTargetOnly(): this {
        this.ownTargetOnly = true;
        return this;
    }

    /**
     * The targets this strike may read lock-ons and the aim pixel from. With `ownTargetOnly`, they are
     * rebuilt from the window's own target: its primary, the step's other lock-ons, then its aim
     * (`ResolvedTarget.stepLockOnUnitIds` / `stepAim`, recorded when the step was picked).
     */
    private stepTargets(ctx: { target: ResolvedTarget; allTargets: ResolvedTarget[] }): ResolvedTarget[] {
        if (!this.ownTargetOnly) return ctx.allTargets;
        const own = ctx.target;
        const extraLockOns: ResolvedTarget[] = (own.stepLockOnUnitIds ?? [])
            .map((unitId) => ({ type: 'unit', unitId, lockRole: 'primary' }));
        const companionLockOns: ResolvedTarget[] = (own.stepCompanionLockOnUnitIds ?? [])
            .map((unitId) => ({ type: 'unit', unitId, lockRole: 'companion' }));
        const aim: ResolvedTarget[] = own.stepAim ? [{ type: 'pixel', position: own.stepAim }] : [];
        return [own, ...extraLockOns, ...companionLockOns, ...aim];
    }

    /** See {@link MeleeAttackBehaviour.lockOnMode}. */
    withLockOnMode(mode: 'tether' | 'strictHitbox'): this {
        this.lockOnMode = mode;
        return this;
    }

    private getNumLockOns(): number {
        return (this.hitboxDef && 'numTargets' in this.hitboxDef)
            ? (this.hitboxDef as HitboxSpec).numTargets
            : this.maxHits;
    }

    /**
     * World-space unit direction for the caster lunge slide.
     * Single-target timings use `ctx.target` only; multi-lock swings may use the UI aim pixel.
     */
    private resolveSlideDirection(ctx: {
        caster: Unit;
        target: ResolvedTarget;
        allTargets: ResolvedTarget[];
        engine: CastBehaviourSetupContext['engine'];
    }): { dirX: number; dirY: number } {
        return resolveMeleeSlideDirection({
            caster: ctx.caster,
            target: ctx.target,
            allTargets: this.stepTargets(ctx),
            numLockOns: this.getNumLockOns(),
            getUnit: (id) => ctx.engine.getUnit(id),
        });
    }

    onSetup(ctx: CastBehaviourSetupContext): void {
        const numLockOns = this.getNumLockOns();
        const allTargets = this.stepTargets(ctx);

        // Collect locked units starting at the primary target's slot, up to numLockOns. Only lock-ons
        // of this behaviour's role count: primary hitbox lock-ons by default, companion lock-ons
        // (`lockRole: 'companion'`, from SelectTargetDef.companionHitboxes) with withLockOnRole('companion').
        const startIdx = Math.max(0, allTargets.indexOf(ctx.target));
        const lockedUnits: LockedUnit[] = [];
        for (let i = startIdx; i < allTargets.length && lockedUnits.length < numLockOns; i++) {
            const t = allTargets[i];
            const isCompanion = t?.lockRole === 'companion';
            if (t?.type === 'unit' && t.unitId != null && isCompanion === (this.lockOnRole === 'companion')) {
                lockedUnits.push({ unitId: t.unitId });
            }
        }

        // For multi-target HitboxSpec abilities, the UI appends the original click world
        // position as a pixel entry after all unit lock-ons. Find it here so onTick can
        // use it to preserve the player's intended swing direction rather than drifting
        // toward the locked-on unit's live position.
        // Uses findMeleeAimPixelInTargets (last pixel) so fewer-than-numLockOns cases
        // (e.g. 1 enemy in a 3-slot hitbox → [unit, pixel]) are handled correctly.
        let aimPixel: { x: number; y: number } | null = null;
        const hasCompanionLock = allTargets.some((t) => t.type === 'unit' && t.lockRole === 'companion');
        if (numLockOns > 1 || hasCompanionLock) {
            aimPixel = findMeleeAimPixelInTargets(allTargets);
        }

        const { dirX: aimDirX, dirY: aimDirY } = this.resolveSlideDirection(ctx);

        const payload: MeleeAttackPayload = {
            aimDirX,
            aimDirY,
            aimPixel,
            lockedUnits,
            evadedUnitIds: new Set<string>(),
            interrupted: false,
            impactFired: false,
        };
        ctx.setBehaviourPayload(payload);
    }

    onTick(ctx: CastBehaviourTickContext): void {
        const payload = ctx.behaviourPayload as MeleeAttackPayload | undefined;
        if (!payload || payload.interrupted || payload.impactFired) return;

        // impactAt = 0 fires on the very first tick (can't use < 0 comparison).
        const crossedImpact = this.impactAt <= 0
            ? ctx.isFirstTick
            : ctx.prevWindowProgress < this.impactAt && ctx.windowProgress >= this.impactAt;
        if (!crossedImpact) return;

        ctx.setBehaviourPayload({ ...payload, impactFired: true });

        // Resolve aim point (used for hitbox direction and fallback VFX).
        // Priority: explicit aim pixel stored at cast time → live unit position → pixel target → fallback.
        // The aim pixel is appended by the UI for multi-target HitboxSpec abilities so the swing
        // bar keeps the player's original click angle rather than drifting with the primary unit.
        let aimX: number;
        let aimY: number;
        if (payload.aimPixel) {
            // Clamp to hitbox range so the bar centre stays within the displayed area.
            const clampRange = getHitboxMaxRange(this.hitboxDef);
            if (clampRange !== null) {
                const dx = payload.aimPixel.x - ctx.caster.x;
                const dy = payload.aimPixel.y - ctx.caster.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                const factor = dist > 0 ? Math.min(1, clampRange / dist) : 1;
                aimX = ctx.caster.x + dx * factor;
                aimY = ctx.caster.y + dy * factor;
            } else {
                aimX = payload.aimPixel.x;
                aimY = payload.aimPixel.y;
            }
        } else if (ctx.target.type === 'unit' && ctx.target.unitId != null) {
            // active.targets is now the single source of truth: if the target evaded or died,
            // unitAbilityTick has already downgraded this entry to a pixel target before onTick fires.
            const liveUnit = ctx.engine.getUnit(ctx.target.unitId);
            if (liveUnit) {
                aimX = liveUnit.x;
                aimY = liveUnit.y;
            } else {
                const FALLBACK_DIST = 64;
                aimX = ctx.caster.x + payload.aimDirX * FALLBACK_DIST;
                aimY = ctx.caster.y + payload.aimDirY * FALLBACK_DIST;
            }
        } else if (ctx.target.type === 'pixel' && ctx.target.position != null) {
            // Clamp pixel targets to hitbox range so the miss VFX and hitbox check stay
            // within the displayed preview area rather than at the raw (potentially distant)
            // click position.
            const clampRange = getHitboxMaxRange(this.hitboxDef);
            if (clampRange !== null) {
                const dx = ctx.target.position.x - ctx.caster.x;
                const dy = ctx.target.position.y - ctx.caster.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                const factor = dist > 0 ? Math.min(1, clampRange / dist) : 1;
                aimX = ctx.caster.x + dx * factor;
                aimY = ctx.caster.y + dy * factor;
            } else {
                aimX = ctx.target.position.x;
                aimY = ctx.target.position.y;
            }
        } else {
            const FALLBACK_DIST = 64;
            aimX = ctx.caster.x + payload.aimDirX * FALLBACK_DIST;
            aimY = ctx.caster.y + payload.aimDirY * FALLBACK_DIST;
        }

        // --- Hitbox units at impact ---
        let hitboxUnits: Unit[] = [];
        if (this.hitboxDef != null) {
            if ('maxRange' in this.hitboxDef) {
                // HitboxSpec path — delegate to spec's resolveHits.
                hitboxUnits = this.hitboxDef.resolveHits(
                    ctx.engine as unknown as HitboxEngineContext,
                    ctx.caster,
                    aimX,
                    aimY,
                );
            } else {
                hitboxUnits = resolveHitbox(this.hitboxDef, {
                    engine: ctx.engine as unknown as HitboxEngineContext,
                    caster: ctx.caster,
                    originX: ctx.caster.x,
                    originY: ctx.caster.y,
                    aimX,
                    aimY,
                });
            }
        }

        // Evaded units are excluded from all hits — the attack targets the floor at the evade
        // snapshot position, not the unit itself, so even a hitbox overlap should not apply damage.
        const evadedIds = payload.evadedUnitIds;
        const lockedIds = payload.lockedUnits
            .map((l) => l.unitId)
            .filter((id) => !evadedIds.has(id));

        let hitUnits: Unit[];
        if (this.lockOnMode === 'strictHitbox') {
            // No tether: committed IDs only count if still in the hitbox; fill remaining slots.
            const inShape = hitboxUnits.filter((u) => !evadedIds.has(u.id));
            const cap = this.hitboxDef != null && 'maxRange' in this.hitboxDef
                ? (this.hitboxDef as HitboxSpec).numTargets
                : this.maxHits;
            hitUnits = priorityFillHits(lockedIds, inShape, cap);
        } else {
            // --- Guaranteed hits: locked units still within lock-on range ---
            // Evaded units are excluded — they dodged intentionally.
            // When lockOnExtraOverride is set, the range is caster.radius + target.radius + extra
            // (computed per-target so differently-sized units are handled correctly).
            const defaultLockOnRange = getLockOnRange(this.hitboxDef);
            const guaranteedHitIds = new Set<string>();
            const guaranteedHits: Unit[] = [];

            for (const locked of payload.lockedUnits) {
                if (payload.evadedUnitIds.has(locked.unitId)) continue; // evaded
                const liveUnit = ctx.engine.getUnit(locked.unitId);
                if (!liveUnit || !liveUnit.isAlive() || liveUnit.isUntargetable()) continue;
                const lockOnRange = this.lockOnExtraOverride !== null
                    ? ctx.caster.radius + liveUnit.radius + this.lockOnExtraOverride
                    : defaultLockOnRange;
                const dx = liveUnit.x - ctx.caster.x;
                const dy = liveUnit.y - ctx.caster.y;
                if (Math.sqrt(dx * dx + dy * dy) <= lockOnRange) {
                    guaranteedHits.push(liveUnit);
                    guaranteedHitIds.add(locked.unitId);
                }
            }

            // Final list: stack-aware slot assignment (stacks may appear multiple times).
            const allCandidates: Unit[] = [...guaranteedHits];
            for (const u of hitboxUnits) {
                if (!guaranteedHitIds.has(u.id) && !evadedIds.has(u.id)) {
                    allCandidates.push(u);
                }
            }

            hitUnits =
                this.hitboxDef != null && 'maxRange' in this.hitboxDef
                    ? assignHitSlots(allCandidates, (this.hitboxDef as HitboxSpec).numTargets)
                    : allCandidates;
        }

        const echoTokens = this.echo ? findEchoTokens(ctx.engine, ctx.caster, this.echo.spec) : [];

        // Spawn impact VFX — custom callback takes full control when set.
        // Only animate from caster when the attack actually lands; misses and evades appear in place.
        if (this.impactVFXCallback) {
            this.impactVFXCallback(ctx, hitUnits, aimX, aimY);
        } else {
            ctx.engine.addEffect(new Effect({
                x: aimX,
                y: aimY,
                duration: 0.2,
                effectType: this.impactEffectType,
                ...(hitUnits.length > 0 ? { startX: ctx.caster.x, startY: ctx.caster.y } : {}),
            }));
        }

        // Apply damage via the declarative path.
        if (hitUnits.length > 0) {
            this.runDeclarativeDamage(hitUnits, ctx);
        }

        // Apply tier-based knockback (if configured via withKnockback).
        // Strike pauses are applied inside tryDamageOrBlock, before this knockback,
        // so the freeze stores the launch on the following tick.
        this.applyKnockbackToHits(hitUnits, ctx);

        if (this.echo) {
            runEchoBursts(ctx.engine, ctx.caster, ctx.abilityId, this.echo.spec, this.echo.burst, echoTokens);
        }
    }

    onInterrupt(ctx: CastBehaviourInterruptContext): void {
        const payload = ctx.behaviourPayload as MeleeAttackPayload | undefined;
        if (!payload) return;
        ctx.setBehaviourPayload({ ...payload, interrupted: true });
    }

    onTargetEvade(
        unitId: string,
        snapshot: { x: number; y: number },
        ctx: CastBehaviourBaseContext,
    ): void {
        const payload = ctx.behaviourPayload as MeleeAttackPayload | undefined;
        if (!payload) return;
        const isLocked = payload.lockedUnits.some(lu => lu.unitId === unitId);
        if (!isLocked || payload.evadedUnitIds.has(unitId)) return;

        // Mark this unit as evaded — it will be excluded from guaranteed hits and hitbox hits.
        // active.targets has already been downgraded to a pixel target by unitAbilityTick.
        payload.evadedUnitIds.add(unitId);

        // Spawn "Dodged" floating text at the evade snapshot position.
        ctx.engine.addEffect(new Effect({
            x: snapshot.x,
            y: snapshot.y,
            duration: 0.92,
            effectType: 'FloatingText',
            effectData: {
                amount: 0,
                color: 0xfacc15,
                originX: snapshot.x,
                originY: snapshot.y,
                dirX: 0,
                dirY: -1,
                flightPx: 48,
                arcPx: 36,
            },
        }));
    }

    getCasterRenderOffset(ctx: CastBehaviourRenderContext): { x: number; y: number } | null {
        const payload = ctx.behaviourPayload as MeleeAttackPayload | undefined;
        if (!payload || payload.interrupted) return { x: 0, y: 0 };

        const { dirX, dirY } = this.resolveSlideDirection(ctx);
        // Same curve as CastBehaviours.CasterSlide (shared maths in CasterSlideBehaviour.ts).
        const offsetMagnitude = casterSlideMagnitude(
            ctx.windowProgress,
            this.impactAt,
            this.slideConfig.forwardDistance,
            this.slideConfig.backwardDistance,
        );
        return { x: dirX * offsetMagnitude, y: dirY * offsetMagnitude };
    }
}
