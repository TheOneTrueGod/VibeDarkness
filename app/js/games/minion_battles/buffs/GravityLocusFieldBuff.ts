/**
 * GravityLocusFieldBuff — a deployed Gravity Locus field, carried by the caster.
 *
 * The Gravity Locus cast itself is short (~1s); this buff keeps the field alive for its duration,
 * pulsing non-interrupting nudges on enemies inside it and re-emitting the field visual each frame.
 * Serialized with the unit so the field survives checkpoint restore.
 *
 * The field is data ({@link GravityLocusFieldGeometry}): a world-space `FieldShape` (`game/fieldShapes.ts`),
 * which way it nudges, how far and how often. Pull mode is a circle that draws enemies in; Push mode is a
 * square split down the aim line that shoves them sideways, away from it. {@link buildGravityLocusFieldGeometry}
 * builds both, with research length / width scales.
 *
 * Field damage: when `fieldDamage` is set, enemies inside the field take `perTick` damage on
 * every few pulses, spaced so `total` lands within the buff's duration (see
 * `getSpreadDamageForPulse`). The schedule is derived from elapsed time, so it survives
 * checkpoint restore without extra counters.
 *
 * Repulse upgrade: when `repulse` is set, the field ends with one stronger final pulse:
 * - `detonate` (Pull): the circle starts small and widens over the buff's life, then detonates on expiry,
 *   damaging and knocking back (by tier) enemies inside its full radius.
 * - `finalPulse` (Push): the last pulse deals the explosion damage and nudges `finalNudgeMult` times as far.
 */

import { getAbility } from '../abilities/AbilityRegistry';
import { Buff, type BuffExpireContext, type BuffSerialized } from './Buff';
import { applyUnitHitPause, resolveHitImpactSeconds } from './hitPause';
import type { BuffRenderEmitContext } from '../game/effects/buffParticleAura';
import type { Unit } from '../game/units/Unit';
import type { KnockbackSource } from '../game/units/unitTypes';
import type { EngineContext } from '../game/EngineContext';
import { Effect } from '../game/effects/Effect';
import { areEnemies } from '../game/teams';
import { applyNudgeToUnit, clampNudgeVectorToTerrain } from '../game/units/unitNudge';
import { knockbackCtxFromEngine, tryApplyKnockbackByTier } from '../crowdControl/knockbackKeywords';
import {
    fieldShapeCentre,
    fieldShapeContains,
    fieldShapeNudge,
    rectFieldFromBackEdge,
    type FieldNudgeDirection,
    type FieldShape,
} from '../game/fieldShapes';
import {
    GRAVITY_ABILITY_MODE_PULL,
    GRAVITY_LOCUS_ABILITY_ID,
    GRAVITY_LOCUS_FIELD_DURATION,
    GRAVITY_LOCUS_FIELD_RADIUS,
    GRAVITY_LOCUS_NUDGE_DURATION,
    GRAVITY_LOCUS_PULL_NUDGE_DISTANCE,
    GRAVITY_LOCUS_PULSE_INTERVAL,
    GRAVITY_LOCUS_PUSH_LENGTH,
    GRAVITY_LOCUS_PUSH_NUDGE_DISTANCE,
    GRAVITY_LOCUS_PUSH_PULSE_INTERVAL,
    GRAVITY_LOCUS_PUSH_WIDTH,
    GRAVITY_LOCUS_REPULSE_MIN_RADIUS_FRACTION,
} from '../card_defs/09_gravity_core/gravityConstants';
import { GRAVITY_VIOLET } from '../game/effect_defs/aoeEffects';
import {
    GRAVITY_LOCUS_FIELD_EFFECT_TYPE,
    GRAVITY_LOCUS_FIELD_KEEPALIVE_SEC,
    refreshGravityLocusFieldEffect,
    type GravityLocusFieldEffectData,
} from '../game/effect_defs/gravityLocusField';
import { NUDGE_ARROW_EFFECT_TYPE } from '../game/effect_defs/movementEffects';

export const GRAVITY_LOCUS_FIELD_BUFF_TYPE = 'gravity_locus_field';

/** Damage spread across the field's pulses: `total` damage in `perTick` increments. */
export interface FieldPulseDamageConfig {
    total: number;
    perTick: number;
}

/**
 * Damage to deal on 1-based pulse `pulseIndex` of `totalPulses` so that `config.total` lands in
 * `config.perTick` increments across the pulses. Ticks start on pulse 1 and are evenly spaced;
 * when they don't divide the pulses evenly, the final tick lands before the final pulse.
 */
export function getSpreadDamageForPulse(
    config: FieldPulseDamageConfig,
    pulseIndex: number,
    totalPulses: number,
): number {
    if (config.perTick <= 0 || totalPulses <= 0) return 0;
    if (pulseIndex < 1 || pulseIndex > totalPulses) return 0;
    const ticks = Math.round(config.total / config.perTick);
    const ticksBy = (n: number) => Math.min(ticks, Math.ceil((n * ticks) / totalPulses - 1e-9));
    return (ticksBy(pulseIndex) - ticksBy(pulseIndex - 1)) * config.perTick;
}

/** How the field ends under Repulse. */
export type GravityLocusRepulseFinish = 'detonate' | 'finalPulse';

/** Repulse upgrade parameters — set when Gravity Locus research grants the stronger final pulse. */
export interface GravityLocusRepulseConfig {
    explosionDamage: number;
    knockbackTier: number;
    /** Default `detonate` (the growing ring and knockback burst). */
    finish?: GravityLocusRepulseFinish;
    /** `finalPulse` only: the final nudge is this many times the field's nudge distance. Default 1. */
    finalNudgeMult?: number;
}

/** The field's area and how it moves what is inside. Plain JSON. */
export interface GravityLocusFieldGeometry {
    shape: FieldShape;
    nudgeDirection: FieldNudgeDirection;
    /** Seconds between pulses. */
    pulseInterval: number;
    /** Nudge per pulse (px). */
    nudgeDistance: number;
}

/**
 * The field for a Gravity Locus cast at `locus` in `mode`, aimed from `aimFrom` (the caster).
 * Pull: a circle that draws enemies in; its radius takes `widthScale`.
 * Push: a square centred on the locus, facing away from `aimFrom`, that shoves enemies away from the aim line;
 * `lengthScale` grows it forward only (its back edge stays put) and `widthScale` widens it.
 * With no usable aim the square faces +x.
 */
export function buildGravityLocusFieldGeometry(params: {
    locus: { x: number; y: number };
    mode: string;
    aimFrom?: { x: number; y: number };
    lengthScale?: number;
    widthScale?: number;
}): GravityLocusFieldGeometry {
    const { locus, mode } = params;
    const lengthScale = params.lengthScale ?? 1;
    const widthScale = params.widthScale ?? 1;
    if (mode === GRAVITY_ABILITY_MODE_PULL) {
        return {
            shape: { kind: 'circle', x: locus.x, y: locus.y, radius: GRAVITY_LOCUS_FIELD_RADIUS * widthScale },
            nudgeDirection: 'towardCentre',
            pulseInterval: GRAVITY_LOCUS_PULSE_INTERVAL,
            nudgeDistance: GRAVITY_LOCUS_PULL_NUDGE_DISTANCE,
        };
    }
    let dir = { x: 1, y: 0 };
    if (params.aimFrom) {
        const dx = locus.x - params.aimFrom.x;
        const dy = locus.y - params.aimFrom.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 1e-6) dir = { x: dx / dist, y: dy / dist };
    }
    return {
        shape: rectFieldFromBackEdge(
            locus,
            dir,
            GRAVITY_LOCUS_PUSH_LENGTH,
            GRAVITY_LOCUS_PUSH_LENGTH * lengthScale,
            GRAVITY_LOCUS_PUSH_WIDTH * widthScale,
        ),
        nudgeDirection: 'awayFromAxis',
        pulseInterval: GRAVITY_LOCUS_PUSH_PULSE_INTERVAL,
        nudgeDistance: GRAVITY_LOCUS_PUSH_NUDGE_DISTANCE,
    };
}

interface GravityLocusFieldBuffSerialized extends BuffSerialized {
    locusX: number;
    locusY: number;
    mode: string;
    repulseExplosionDamage?: number;
    repulseKnockbackTier?: number;
    repulseFinish?: GravityLocusRepulseFinish;
    repulseFinalNudgeMult?: number;
    fieldDamageTotal?: number;
    fieldDamagePerTick?: number;
    /** Absent on fields saved before field shapes: rebuilt from `mode` around the locus. */
    geometry?: GravityLocusFieldGeometry;
}

/** Life of the wave a Push pulse sends out to the field's sides. */
const PULSE_WAVE_SECONDS = 0.45;

export class GravityLocusFieldBuff extends Buff {
    readonly _type = GRAVITY_LOCUS_FIELD_BUFF_TYPE;

    readonly locusX: number;
    readonly locusY: number;
    /** Gravity Ability Mode ('push' | 'pull'). */
    readonly mode: string;
    /** Set when the Repulse research modifier is active on this cast. */
    readonly repulse?: GravityLocusRepulseConfig;
    /** Damage the field deals to enemies inside it, spread across its pulses. */
    readonly fieldDamage?: FieldPulseDamageConfig;
    /** The field's area, nudge direction, distance and pulse rate. */
    readonly geometry: GravityLocusFieldGeometry;

    constructor(
        locus: { x: number; y: number },
        mode: string,
        durationSeconds: number = GRAVITY_LOCUS_FIELD_DURATION,
        repulse?: GravityLocusRepulseConfig,
        fieldDamage?: FieldPulseDamageConfig,
        geometry?: GravityLocusFieldGeometry,
    ) {
        super({ value: durationSeconds, unit: 'seconds' });
        this.locusX = locus.x;
        this.locusY = locus.y;
        this.mode = mode;
        this.repulse = repulse;
        this.fieldDamage = fieldDamage;
        this.geometry = geometry ?? buildGravityLocusFieldGeometry({ locus, mode });
    }

    private get repulseFinish(): GravityLocusRepulseFinish | null {
        if (!this.repulse) return null;
        return this.repulse.finish ?? 'detonate';
    }

    /** Number of pulses the field fires over its full duration. */
    private getTotalPulses(): number {
        return Math.max(1, Math.floor(this.duration.value / this.geometry.pulseInterval + 1e-9));
    }

    /** The field's shape now: fixed, unless a detonating Repulse circle is still widening toward full size. */
    getShapeAt(gameTime: number): FieldShape {
        const shape = this.geometry.shape;
        if (this.repulseFinish !== 'detonate' || shape.kind !== 'circle') return shape;
        const progress = this.duration.value > 0
            ? Math.min(1, (gameTime - this.appliedAtTime) / this.duration.value)
            : 1;
        const minRadius = shape.radius * GRAVITY_LOCUS_REPULSE_MIN_RADIUS_FRACTION;
        return { ...shape, radius: minRadius + (shape.radius - minRadius) * progress };
    }

    /** The one field effect this buff keeps alive (transient, render-only). */
    private fieldVisual: Effect | null = null;
    /** Wall seconds the field has been drawn: its animation clock (transient). */
    private fieldVisualTime = 0;

    /**
     * Field visual: one effect for the whole field, emitted from the render loop and refreshed every frame, so
     * the field keeps animating at a pause plane and fades out on its own once the buff is gone.
     * Reconnect-safe: a rebuilt buff emits a fresh one from its serialized state.
     */
    override renderEmit(_unit: Unit, ctx: BuffRenderEmitContext): void {
        this.fieldVisualTime += ctx.realDt;
        const shape = this.getShapeAt(ctx.gameTime);
        const centre = fieldShapeCentre(shape);
        const seconds = this.duration.value;
        const life = seconds > 0 ? Math.min(1, Math.max(0, (ctx.gameTime - this.appliedAtTime) / seconds)) : 1;
        const data = this.fieldEffectData(shape, { time: this.fieldVisualTime, life, seconds });
        if (!this.fieldVisual || !this.fieldVisual.active) {
            this.fieldVisual = new Effect({
                x: centre.x,
                y: centre.y,
                duration: GRAVITY_LOCUS_FIELD_KEEPALIVE_SEC,
                effectType: GRAVITY_LOCUS_FIELD_EFFECT_TYPE,
                pauseBehaviour: 'continue',
            });
            ctx.emit(this.fieldVisual);
        }
        this.fieldVisual.x = centre.x;
        this.fieldVisual.y = centre.y;
        refreshGravityLocusFieldEffect(this.fieldVisual, data);
    }

    private fieldEffectData(
        shape: FieldShape,
        timing: { time: number; life: number; seconds: number },
        pulse = false,
    ): GravityLocusFieldEffectData {
        return {
            shape: shape.kind === 'circle'
                ? { kind: 'circle', radius: shape.radius }
                : { kind: 'rect', dirX: shape.dirX, dirY: shape.dirY, halfLength: shape.length / 2, halfWidth: shape.width / 2 },
            flow: this.geometry.nudgeDirection === 'towardCentre' ? 'in' : 'part',
            ...timing,
            ...(pulse ? { pulse: true } : {}),
        };
    }

    /** A Push pulse: a short wave rolling out from the aim line to the field's sides. */
    private makePulseWaveEffect(shape: FieldShape): Effect {
        const centre = fieldShapeCentre(shape);
        return new Effect({
            x: centre.x,
            y: centre.y,
            duration: PULSE_WAVE_SECONDS,
            effectType: GRAVITY_LOCUS_FIELD_EFFECT_TYPE,
            effectData: this.fieldEffectData(shape, { time: 0, life: 0, seconds: 0 }, true) as unknown as Record<string, unknown>,
        });
    }

    override onGameTick(unit: Unit, engine: EngineContext, dt: number): void {
        if (!unit.isAlive()) return;

        const shape = this.getShapeAt(engine.gameTime);
        const interval = this.geometry.pulseInterval;
        const elapsed = engine.gameTime - this.appliedAtTime;
        const prevElapsed = Math.max(0, elapsed - dt);
        const firstPulse = Math.floor(prevElapsed / interval) + 1;
        const totalPulses = this.getTotalPulses();
        // A Repulse final pulse replaces the field's last regular pulse (it fires on expiry instead).
        const lastRegularPulse = this.repulseFinish === 'finalPulse' ? totalPulses - 1 : totalPulses;
        const lastPulse = Math.min(Math.floor(elapsed / interval), lastRegularPulse);
        for (let pulseIndex = firstPulse; pulseIndex <= lastPulse; pulseIndex++) {
            const damage = this.fieldDamage
                ? getSpreadDamageForPulse(this.fieldDamage, pulseIndex, totalPulses)
                : 0;
            this.applyPulse(unit, engine, shape, damage, this.geometry.nudgeDistance);
        }
    }

    /** Damages and nudges every enemy inside `shape`. Returns the enemies it hit. */
    private applyPulse(
        caster: Unit,
        engine: EngineContext,
        shape: FieldShape,
        damage: number,
        nudgeDistance: number,
    ): Unit[] {
        const hit: Unit[] = [];
        for (const target of engine.units) {
            if (!target.isAlive() || target.isUntargetable()) continue;
            if (!areEnemies(caster.teamId, target.teamId)) continue;
            if (!fieldShapeContains(shape, target.x, target.y)) continue;
            hit.push(target);

            if (damage > 0) {
                target.takeDamage(damage, caster.id, engine.eventBus, {
                    source: { kind: 'ability', abilityId: GRAVITY_LOCUS_ABILITY_ID },
                });
                if (!target.isAlive()) continue;
            }

            const nudge = fieldShapeNudge(shape, this.geometry.nudgeDirection, target.x, target.y, nudgeDistance);
            if (!nudge) continue;

            const clamped = clampNudgeVectorToTerrain(
                target,
                nudge,
                engine.terrainManager,
                engine.terrainManager?.grid ?? null,
            );
            if (Math.hypot(clamped.x, clamped.y) < 0.5) continue;

            const nudged = applyNudgeToUnit(
                target,
                clamped,
                GRAVITY_LOCUS_NUDGE_DURATION,
                engine.gameTime,
            );
            if (!nudged) continue;

            const angle = Math.atan2(clamped.y, clamped.x);
            engine.addEffect(new Effect({
                x: target.x,
                y: target.y,
                duration: GRAVITY_LOCUS_NUDGE_DURATION,
                effectType: NUDGE_ARROW_EFFECT_TYPE,
                effectData: { direction: angle, color: GRAVITY_VIOLET },
            }));
        }
        if (shape.kind === 'rect') {
            engine.addEffect(this.makePulseWaveEffect(shape));
        }
        return hit;
    }

    /** Repulse: the stronger final pulse (detonation for Pull, a doubled sideways shove for Push). */
    override onBeforeExpire(unit: Unit, ctx: BuffExpireContext): void {
        const finish = this.repulseFinish;
        if (!this.repulse || !finish || !unit.isAlive()) return;

        const impact = resolveHitImpactSeconds(getAbility(GRAVITY_LOCUS_ABILITY_ID));
        const applyImpact = (target: Unit) => {
            applyUnitHitPause(target, { seconds: impact.hitstunSeconds, kind: 'hit_stun' }, ctx.gameTime, ctx.roundNumber);
            applyUnitHitPause(unit, { seconds: impact.hitstopSeconds, kind: 'hit_stop' }, ctx.gameTime, ctx.roundNumber);
        };

        if (finish === 'finalPulse') {
            if (!ctx.engine) return;
            const hit = this.applyPulse(
                unit,
                ctx.engine,
                this.geometry.shape,
                this.repulse.explosionDamage,
                this.geometry.nudgeDistance * (this.repulse.finalNudgeMult ?? 1),
            );
            for (const target of hit) if (target.isAlive()) applyImpact(target);
            return;
        }

        const shape = this.geometry.shape;
        const centre = fieldShapeCentre(shape);
        const source: KnockbackSource = { unitId: unit.id, abilityId: GRAVITY_LOCUS_ABILITY_ID };
        const knockbackEngine = knockbackCtxFromEngine({
            gameTime: ctx.gameTime,
            roundNumber: ctx.roundNumber,
            eventBus: ctx.eventBus,
            interruptUnitAndRefundAbilities: ctx.interruptUnitAndRefundAbilities,
        });

        for (const target of ctx.units ?? []) {
            if (!target.isAlive() || target.isUntargetable()) continue;
            if (!areEnemies(unit.teamId, target.teamId)) continue;
            if (!fieldShapeContains(shape, target.x, target.y)) continue;

            // Flat explosion damage; return value unused, so no need for the shield/armour breakdown.
            // `ctx.gameTime` is world time. The caster is the striking unit; each enemy is a victim.
            target.takeDamage(this.repulse.explosionDamage, unit.id, ctx.eventBus, {
                source: { kind: 'ability', abilityId: GRAVITY_LOCUS_ABILITY_ID },
            });
            applyImpact(target);
            tryApplyKnockbackByTier(
                target,
                this.repulse.knockbackTier,
                source,
                centre.x,
                centre.y,
                knockbackEngine,
            );
        }

        ctx.addEffect?.(new Effect({
            x: centre.x,
            y: centre.y,
            duration: 0.45,
            effectType: 'Explosion',
            effectProperties: {
                color: GRAVITY_VIOLET,
                direction: 'expand',
                shape: 'ring',
                radius: shape.kind === 'circle' ? shape.radius : Math.max(shape.length, shape.width) / 2,
            },
        }));
    }

    override toJSON(): GravityLocusFieldBuffSerialized {
        return {
            ...super.toJSON(),
            locusX: this.locusX,
            locusY: this.locusY,
            mode: this.mode,
            repulseExplosionDamage: this.repulse?.explosionDamage,
            repulseKnockbackTier: this.repulse?.knockbackTier,
            repulseFinish: this.repulse?.finish,
            repulseFinalNudgeMult: this.repulse?.finalNudgeMult,
            fieldDamageTotal: this.fieldDamage?.total,
            fieldDamagePerTick: this.fieldDamage?.perTick,
            geometry: { ...this.geometry, shape: { ...this.geometry.shape } },
        };
    }

    static fromSerialized(data: BuffSerialized): GravityLocusFieldBuff {
        const d = data as GravityLocusFieldBuffSerialized;
        const repulse: GravityLocusRepulseConfig | undefined =
            d.repulseExplosionDamage !== undefined && d.repulseKnockbackTier !== undefined
                ? {
                    explosionDamage: d.repulseExplosionDamage,
                    knockbackTier: d.repulseKnockbackTier,
                    ...(d.repulseFinish !== undefined ? { finish: d.repulseFinish } : {}),
                    ...(d.repulseFinalNudgeMult !== undefined ? { finalNudgeMult: d.repulseFinalNudgeMult } : {}),
                }
                : undefined;
        const fieldDamage: FieldPulseDamageConfig | undefined =
            d.fieldDamageTotal !== undefined && d.fieldDamagePerTick !== undefined
                ? { total: d.fieldDamageTotal, perTick: d.fieldDamagePerTick }
                : undefined;
        const buff = new GravityLocusFieldBuff(
            { x: d.locusX, y: d.locusY },
            d.mode,
            data.durationValue,
            repulse,
            fieldDamage,
            d.geometry,
        );
        buff.appliedAtTime = data.appliedAtTime ?? 0;
        buff.appliedAtRound = data.appliedAtRound ?? 1;
        return buff;
    }
}
