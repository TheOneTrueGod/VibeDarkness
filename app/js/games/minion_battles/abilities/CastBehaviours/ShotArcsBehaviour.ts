/**
 * ShotArcs: the caster shoots broad arcs of projectiles, one after another, each in the gaps of the one before. Every
 * arc is told by its lines first.
 *
 *     const arcs = CastBehaviours.ShotArcs({ arcs: () => ({ shots: 9, spreadRad: 1.9, waves: 3, everySec: 0.8 }), ... });
 *     { id: 'shoot', start, end: start + shotArcsSeconds(plan, warnSec), abilityPhase: AbilityPhase.Active, behaviour: arcs }
 *     renderActivePreview: renderShotArcsTelegraph
 *
 * One interval holds both the lines and the shots: arc n shows at `n * everySec` and flies `warnSec` later. An arc that
 * would fly after the interval's end is neither shown nor shot, so with a varying number of waves the interval has to be
 * long enough for the most of them. Times are the caster's own.
 *
 * Each arc is aimed at the cast's target when its lines show and stays there: the caster may turn between two arcs, and
 * a shot always flies where its line was, also when the caster has been moved since. An interrupted cast shoots no more.
 */

import { Projectile } from '../../game/projectiles/Projectile';
import { getCastElapsedAt } from '../../game/time/actorClock';
import type { ActiveAbility } from '../../game/types';
import type { Unit } from '../../game/units/Unit';
import type { ActivePreviewEngineContext, IAbilityPreviewGraphics } from '../Ability';
import type { AbilityEngineContext } from '../AbilityEngineContext';
import { getAbility } from '../AbilityRegistry';
import {
    getEffectiveCastBehaviours,
    normalizeAbilityTimingsToIntervals,
    resolveAbilityTimingEntries,
} from '../abilityTimings';
import {
    resolveBehaviourTimingRef,
    type CastBehaviour,
    type CastBehaviourBaseContext,
    type CastBehaviourInterruptContext,
    type CastBehaviourSetupContext,
    type CastBehaviourTickContext,
} from '../castBehaviourTypes';
import { resolveTargetToPoint } from '../targeting';
import { TELEGRAPH_STYLES } from '../telegraphStyles';

const DEFAULT_RANGE_PX = 1600;
/** How closely a line looks for the wall it ends at. */
const PROBE_PX = 8;
const TIME_EPSILON = 1e-6;

export interface ShotArcsPlan {
    shots: number;
    /** From the first shot of an arc to its last (radians). */
    spreadRad: number;
    waves: number;
    everySec: number;
}

export interface ShotArcsConfig {
    /** Asked once, when the window opens. */
    arcs: (ctx: CastBehaviourBaseContext) => ShotArcsPlan;
    /**
     * `rangePx`: how far a shot flies when no wall stops it. Default far across any room.
     * `rockHitsToBreak`: stone they hit breaks after this many of them. Omit for shots that leave it alone.
     */
    projectile: { type: string; damage: number; speed: number; radius: number; rangePx?: number; rockHitsToBreak?: number };
    /** How long the lines of an arc show before it flies. */
    warnSec: number;
    /** Colour of the lines. Default big-attack red. */
    color?: number;
}

/** An arc whose lines have been shown: from where, and each shot's direction (radians) and the length of its line. */
interface ToldArc {
    x: number;
    y: number;
    aim: number;
    shots: { angle: number; length: number }[];
}

/** JSON-safe: a battle restored in the middle shoots the same arcs. */
interface ShotArcsPayload {
    plan: ShotArcsPlan;
    windowSec: number;
    /** The arcs shown so far, and how many of them have flown. */
    told: ToldArc[];
    flown: number;
    /** The cast was cut short. */
    done: boolean;
}

/** How long the interval has to be for every arc to fly. */
export function shotArcsSeconds({ waves, everySec }: Pick<ShotArcsPlan, 'waves' | 'everySec'>, warnSec: number): number {
    return Math.max(0, waves - 1) * everySec + warnSec;
}

/** The directions (radians) of arc number `wave` (0 is the first) aimed at `aim`: every other one half a step on. */
export function shotArcAngles({ shots, spreadRad }: Pick<ShotArcsPlan, 'shots' | 'spreadRad'>, wave: number, aim: number): number[] {
    if (shots <= 1) return shots === 1 ? [aim] : [];
    const step = spreadRad / (shots - 1);
    return Array.from({ length: shots }, (_, i) => aim - spreadRad / 2 + (i + (wave % 2) / 2) * step);
}

export class ShotArcsBehaviour implements CastBehaviour {
    constructor(readonly config: ShotArcsConfig) {}

    onSetup(ctx: CastBehaviourSetupContext): void {
        const { shots, spreadRad, waves, everySec } = this.config.arcs(ctx);
        const plan: ShotArcsPlan = { shots, spreadRad, waves, everySec };
        const windowSec = ctx.windowSeconds ?? shotArcsSeconds(plan, this.config.warnSec);
        ctx.setBehaviourPayload({ plan, windowSec, told: [], flown: 0, done: false } satisfies ShotArcsPayload);
    }

    onTick(ctx: CastBehaviourTickContext): void {
        const payload = ctx.behaviourPayload as ShotArcsPayload | undefined;
        if (!payload || payload.done) return;
        const { plan, windowSec, told } = payload;
        const { warnSec } = this.config;
        const elapsed = ctx.windowProgress * windowSec + TIME_EPSILON;
        const isTold = (wave: number): boolean =>
            wave < plan.waves && wave * plan.everySec <= elapsed && wave * plan.everySec + warnSec <= windowSec + TIME_EPSILON;
        while (isTold(told.length)) told.push(this.aimArc(ctx, plan, told.length, told[told.length - 1]?.aim ?? 0));
        while (payload.flown < told.length && payload.flown * plan.everySec + warnSec <= elapsed) {
            this.shoot(ctx, told[payload.flown]!);
            payload.flown++;
        }
    }

    onInterrupt(ctx: CastBehaviourInterruptContext): void {
        const payload = ctx.behaviourPayload as ShotArcsPayload | undefined;
        if (payload) ctx.setBehaviourPayload({ ...payload, done: true } satisfies ShotArcsPayload);
    }

    /** Draw the lines of every arc that has been told and not flown, `elapsed` seconds into the window. */
    drawLines(gr: IAbilityPreviewGraphics, behaviourPayload: unknown, elapsed: number): void {
        const payload = behaviourPayload as ShotArcsPayload | undefined;
        if (!payload || payload.done) return;
        const { warnSec, color = TELEGRAPH_STYLES.danger.color } = this.config;
        for (let wave = payload.flown; wave < payload.told.length; wave++) {
            const arc = payload.told[wave]!;
            const since = elapsed - wave * payload.plan.everySec;
            const progress = warnSec > 0 ? Math.max(0, Math.min(1, since / warnSec)) : 1;
            // The whole line faintly, and a brighter one that has run all the way along it when the shot leaves.
            traceLines(gr, arc, 1);
            gr.stroke({ color, width: 1.5, alpha: 0.15 + 0.2 * progress });
            if (progress <= 0) continue;
            traceLines(gr, arc, progress);
            gr.stroke({ color, width: 1.5, alpha: 0.25 + 0.45 * progress });
        }
    }

    private aimArc({ caster, target, engine }: CastBehaviourTickContext, plan: ShotArcsPlan, wave: number, lastAim: number): ToldArc {
        const { x, y } = caster;
        const at = resolveTargetToPoint(target, engine);
        const aim = at && Math.hypot(at.x - x, at.y - y) > 1 ? Math.atan2(at.y - y, at.x - x) : lastAim;
        const range = this.config.projectile.rangePx ?? DEFAULT_RANGE_PX;
        const shots = shotArcAngles(plan, wave, aim).map((angle) => ({ angle, length: openLength(engine, x, y, angle, range) }));
        return { x, y, aim, shots };
    }

    private shoot({ caster, engine, abilityId }: CastBehaviourTickContext, { x, y, shots }: ToldArc): void {
        const { type, damage, speed, radius, rangePx = DEFAULT_RANGE_PX, rockHitsToBreak } = this.config.projectile;
        for (const { angle } of shots) {
            const shot = new Projectile({
                x,
                y,
                velocityX: Math.cos(angle) * speed,
                velocityY: Math.sin(angle) * speed,
                damage,
                sourceTeamId: caster.teamId,
                sourceUnitId: caster.id,
                sourceAbilityId: abilityId,
                maxDistance: rangePx,
                projectileType: type,
                modifiers: ['stopsAtWalls'],
                rockHitsToBreak,
            });
            shot.radius = radius;
            engine.addProjectile(shot);
        }
    }
}

/** Factory for `CastBehaviours.ShotArcs(config)`. */
export const shotArcs = (config: ShotArcsConfig): ShotArcsBehaviour => new ShotArcsBehaviour(config);

/**
 * Draws the lines of every `ShotArcs` of a cast whose window is open. Its signature is that of
 * `AbilityStatic.renderActivePreview`, so an ability can use it as is.
 */
export function renderShotArcsTelegraph(
    gr: IAbilityPreviewGraphics,
    caster: Unit,
    active: ActiveAbility,
    /** The caster's local time (what `renderActivePreview` is given). */
    gameTime: number,
    engine?: ActivePreviewEngineContext,
): void {
    const ability = getAbility(active.abilityId);
    if (!ability) return;
    const elapsed = getCastElapsedAt(active, gameTime);
    for (const interval of normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(ability, caster, engine))) {
        const entries = getEffectiveCastBehaviours(interval) ?? [];
        entries.forEach(({ behaviour, timingStart, timingEnd }, i) => {
            if (!(behaviour instanceof ShotArcsBehaviour) || timingEnd === undefined) return;
            const start = resolveBehaviourTimingRef(timingStart, interval.start, interval.end);
            const end = resolveBehaviourTimingRef(timingEnd, interval.start, interval.end);
            if (elapsed < start || elapsed >= end) return;
            behaviour.drawLines(gr, active.castBehaviourPayloads?.[`${interval.id}_${i}`], elapsed - start);
        });
    }
}

function traceLines(gr: IAbilityPreviewGraphics, { x, y, shots }: ToldArc, share: number): void {
    for (const { angle, length } of shots) {
        gr.moveTo(x, y);
        gr.lineTo(x + Math.cos(angle) * length * share, y + Math.sin(angle) * length * share);
    }
}

/** How far a shot gets before a wall stops it, at most `range`. */
function openLength({ terrainManager }: AbilityEngineContext, x: number, y: number, angle: number, range: number): number {
    if (!terrainManager) return range;
    for (let at = PROBE_PX; at < range; at += PROBE_PX) {
        if (terrainManager.isProjectileObstructedAt(x + Math.cos(angle) * at, y + Math.sin(angle) * at)) return at - PROBE_PX;
    }
    return range;
}
