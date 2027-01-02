/**
 * ShapeStrike: a warning drawn on the floor that lands when its window closes.
 *
 * Attach it to a windup interval (`behaviour:`, or an entry with a `timingEnd`). When the window opens it asks the
 * ability where it lands (`shapes`, any mix of circles, rings, lanes and sectors; see `strikeShapes.ts`) and keeps
 * the answer in the cast's payload. On the window's last tick everyone hostile inside any of the shapes is hit once.
 * An interrupted cast never lands.
 *
 * Drawing: set `renderActivePreview: renderShapeStrikeTelegraph` on the ability. It draws every strike whose window
 * is open, from the same payload that lands, so the drawing cannot drift from the hit. An ability with more to draw
 * calls it from its own `renderActivePreview`.
 *
 * Several strikes in one cast (one per interval, or overlapping ones) keep their own shapes.
 *
 * Do not put a strike on a Windup interval that comes after the cast's last Active interval: that stretch counts as
 * the cast's tail, and `applyCoopTailSplit` strips behaviours from it. Make the strike's own window Active, or tag
 * it 'juggernaut' (`withJuggernautBeforeCooldown`). A cast with no Active interval at all is not split.
 */

import { getClosingArea } from '../../game/arenas/closingAreaView';
import { canHit } from '../../game/hitRule';
import { getCastElapsedAt } from '../../game/time/actorClock';
import type { ActiveAbility } from '../../game/types';
import type { Unit } from '../../game/units/Unit';
import { nudgeUnitAwayFrom } from '../../game/units/unitNudge';
import type { ActivePreviewEngineContext, IAbilityPreviewGraphics } from '../Ability';
import { getAbility } from '../AbilityRegistry';
import {
    getEffectiveCastBehaviours,
    normalizeAbilityTimingsToIntervals,
    resolveAbilityTimingEntries,
} from '../abilityTimings';
import { tryDamageOrBlock } from '../blockingHelpers';
import {
    resolveBehaviourTimingRef,
    type CastBehaviour,
    type CastBehaviourBaseContext,
    type CastBehaviourInterruptContext,
    type CastBehaviourSetupContext,
    type CastBehaviourTickContext,
} from '../castBehaviourTypes';
import { filterCombatHitTargets } from '../combatTargetFilter';
import { drawStrikeShapes, strikeShapeCentre, strikeShapesTouch, type StrikeShape } from '../strikeShapes';
import { TELEGRAPH_STYLES } from '../telegraphStyles';

/** How long a shove (`shovePx`) takes. */
const SHOVE_SECONDS = 0.2;
/** A light strike's warning next to a big one's: opacity and line width. */
const LIGHT_ALPHA = 0.6;
const LIGHT_LINE_SCALE = 0.6;

export interface ShapeStrikeConfig {
    damage: number;
    /** Where it lands. Asked once when the window opens; every tick until the end with `tracking`. Empty = no strike. */
    shapes: (ctx: CastBehaviourBaseContext) => readonly StrikeShape[];
    tracking?: boolean;
    /**
     * An angle (radians) for every shape, for what flies out of it as it lands. Settled together with `shapes` and kept
     * with them, so what the warning shows is what `withOnLand` gets.
     */
    aims?: (ctx: CastBehaviourBaseContext, shapes: readonly StrikeShape[]) => readonly number[];
    /** Telegraph colour. Default big-attack red. */
    color?: number;
    /** Drawn thinner and fainter. */
    light?: boolean;
    /** How much of a unit's body has to be inside (1 = touching is enough). Default 1. */
    bodyShare?: number;
    /** Trim the telegraph to the battle's closing area. Default true when there is one. */
    clipToArea?: boolean;
    /** Push everyone it hits this far from the caster (stopping at walls). */
    shovePx?: number;
    /** Where a block has to face. Default the caster; `'shape'` = the middle of the shape that hit. */
    blockFrom?: 'caster' | 'shape';
    /** Beats blocks: only a dodge (i-frames, untargetable) avoids it. */
    beatsBlocks?: boolean;
}

export interface ShapeStrikeResult {
    shapes: readonly StrikeShape[];
    /** What `ShapeStrikeConfig.aims` said, one for every shape. Empty without it. */
    aims: readonly number[];
    /** Units that took it. */
    hit: Unit[];
    /** Units it touched, blocked hits included. */
    touched: Unit[];
}

/** JSON-safe: a battle restored mid-windup shows and lands the same area. */
interface ShapeStrikePayload {
    shapes: StrikeShape[];
    aims?: number[];
    /** The strike came down, or its cast was cut short: nothing more to land or draw. */
    done: boolean;
}

export class ShapeStrikeBehaviour implements CastBehaviour {
    private _onLand: ((ctx: CastBehaviourTickContext, result: ShapeStrikeResult) => void) | null = null;

    constructor(private readonly config: ShapeStrikeConfig) {}

    /** Runs once when the strike lands, after its hits, also when it touched nobody. Not without shapes. */
    withOnLand(fn: (ctx: CastBehaviourTickContext, result: ShapeStrikeResult) => void): this {
        this._onLand = fn;
        return this;
    }

    onSetup(ctx: CastBehaviourSetupContext): void {
        this.plan(ctx);
    }

    onTick(ctx: CastBehaviourTickContext): void {
        let payload = ctx.behaviourPayload as ShapeStrikePayload | undefined;
        if (!payload || payload.done) return;
        if (this.config.tracking) payload = this.plan(ctx);
        if (!ctx.isLastTick) return;
        // Before the hits: a block can end the cast from inside the loop.
        ctx.setBehaviourPayload({ shapes: payload.shapes, done: true } satisfies ShapeStrikePayload);
        if (payload.shapes.length > 0) this.land(ctx, payload.shapes, payload.aims ?? []);
    }

    onInterrupt(ctx: CastBehaviourInterruptContext): void {
        ctx.setBehaviourPayload({ shapes: [], done: true } satisfies ShapeStrikePayload);
    }

    /** Draw the warning at `progress` (0-1 through the window). See `renderShapeStrikeTelegraph`. */
    drawTelegraph(gr: IAbilityPreviewGraphics, behaviourPayload: unknown, progress: number, engine: unknown): void {
        const payload = behaviourPayload as ShapeStrikePayload | undefined;
        if (!payload || payload.done) return;
        const { color = TELEGRAPH_STYLES.danger.color, light, clipToArea = true } = this.config;
        const clip = clipToArea ? getClosingArea(engine)?.rect : undefined;
        drawStrikeShapes(light ? withThinLines(gr) : gr, payload.shapes, {
            progress,
            color,
            ...(clip ? { clip } : {}),
            ...(light ? { alpha: LIGHT_ALPHA } : {}),
        });
    }

    private plan(ctx: CastBehaviourBaseContext): ShapeStrikePayload {
        const shapes = this.config.shapes(ctx).map((s) => ({ ...s }));
        const aims = this.config.aims?.(ctx, shapes);
        const payload: ShapeStrikePayload = { shapes, ...(aims ? { aims: [...aims] } : {}), done: false };
        ctx.setBehaviourPayload(payload);
        return payload;
    }

    private land(ctx: CastBehaviourTickContext, shapes: readonly StrikeShape[], aims: readonly number[]): void {
        const { damage, bodyShare = 1, shovePx, blockFrom = 'caster', beatsBlocks = false } = this.config;
        const { caster, engine } = ctx;
        const targets = filterCombatHitTargets(
            engine.units.filter(
                (u) => u.id !== caster.id && canHit(undefined, caster.teamId, u) && strikeShapesTouch(shapes, u, bodyShare),
            ),
            engine.gameTime,
        );
        const hit: Unit[] = [];
        const touched: Unit[] = [];
        for (const unit of targets) {
            const shape = blockFrom === 'shape' ? shapes.find((s) => strikeShapesTouch([s], unit, bodyShare)) : undefined;
            const from = shape ? strikeShapeCentre(shape) : caster;
            const outcome = tryDamageOrBlock(unit, {
                engine,
                gameTime: engine.gameTime,
                eventBus: engine.eventBus,
                attackerX: from.x,
                attackerY: from.y,
                attackerId: caster.id,
                abilityId: ctx.abilityId,
                damage,
                attackType: 'melee',
                beatsBlocks,
            });
            if (outcome.hit || outcome.blocked) touched.push(unit);
            if (!outcome.hit) continue;
            hit.push(unit);
            if (shovePx !== undefined && unit.isAlive()) nudgeUnitAwayFrom(unit, caster, shovePx, SHOVE_SECONDS, engine);
        }
        this._onLand?.(ctx, { shapes, aims, hit, touched });
    }
}

/** Factory for `CastBehaviours.ShapeStrike(config)`. */
export const shapeStrike = (config: ShapeStrikeConfig): ShapeStrikeBehaviour => new ShapeStrikeBehaviour(config);

/**
 * Draws the warning of every `ShapeStrike` of a cast whose window is open. Its signature is that of
 * `AbilityStatic.renderActivePreview`, so an ability can use it as is.
 */
export function renderShapeStrikeTelegraph(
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
        entries.forEach((entry, i) => {
            if (!(entry.behaviour instanceof ShapeStrikeBehaviour) || entry.timingEnd === undefined) return;
            const start = resolveBehaviourTimingRef(entry.timingStart, interval.start, interval.end);
            const end = resolveBehaviourTimingRef(entry.timingEnd, interval.start, interval.end);
            if (elapsed < start || elapsed >= end) return;
            const payload = active.castBehaviourPayloads?.[`${interval.id}_${i}`];
            entry.behaviour.drawTelegraph(gr, payload, (elapsed - start) / (end - start), engine);
        });
    }
}

/** The same pen with thinner lines. */
function withThinLines(gr: IAbilityPreviewGraphics): IAbilityPreviewGraphics {
    return {
        clear: () => gr.clear(),
        moveTo: (x, y) => gr.moveTo(x, y),
        lineTo: (x, y) => gr.lineTo(x, y),
        circle: (x, y, r) => gr.circle(x, y, r),
        fill: (options) => gr.fill(options),
        stroke: (options) => gr.stroke({ ...options, width: options.width * LIGHT_LINE_SCALE }),
    };
}
