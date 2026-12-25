/**
 * Run Down - he lowers his head, the lane he is going to run is marked from him through his target to the bars, and
 * then he runs all of it. Hitting a hero does not stop him, and neither does a shield.
 *
 * A chain does. A chained hero who pulls their chain tight across the lane brings him down on the spot: he is hurt,
 * the chain breaks, and he lies there taking double damage. While he winds up, the place where a chain would catch
 * him right now pulses in the colour of iron.
 *
 * The lane, the run and the trip all come from the same few functions here, asked live, so what is drawn is what he
 * runs even when the bars move in while he does.
 */

import type {
    AbilityStatic,
    ActivePreviewEngineContext,
    AttackBlockedInfo,
    IAbilityPreviewGraphics,
} from '../../../abilities/Ability';
import type { AbilityEngineContext } from '../../../abilities/AbilityEngineContext';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import type { LungeSegment } from '../../../abilities/behaviors/LungeMovement';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import type { ChargeFinish, ChargeNoteLike } from '../../../abilities/CastBehaviours/ChargeBehaviour';
import type { CastBehaviourTickContext } from '../../../abilities/castBehaviourTypes';
import { defineAbility } from '../../../abilities/defineAbility';
import { drawStrikeShapes, type Point, type StrikeShape } from '../../../abilities/strikeShapes';
import { ExposedBuff } from '../../../buffs/ExposedBuff';
import { getClosingArea } from '../../../game/arenas/closingAreaView';
import { findChainAcross } from '../../../game/chains/chainGeometry';
import { releaseChain } from '../../../game/chains/chainOps';
import { TRIP_EFFECT_TYPE } from '../../../game/effect_defs/jailorEffects';
import { Effect } from '../../../game/effects/Effect';
import type { EngineContext } from '../../../game/EngineContext';
import { getCastElapsedAt } from '../../../game/time/actorClock';
import type { ActiveAbility, ResolvedTarget } from '../../../game/types';
import type { Unit } from '../../../game/units/Unit';
import { UNIT_SIZE_MAP } from '../../../game/units/unit_defs/unitConstants';
import { JAILOR_BIG_DAMAGE, JAILOR_CHARGE, JAILOR_CHARGE_ID, JAILOR_IRON, JAILOR_RED } from '../jailorConstants';
import {
    castTargetSpot,
    floatText,
    JAILOR_BODY_SHARE,
    raiseTally,
    ringOut,
    SCRIPTED_CAST,
    YARD_REACH_PX,
    yardWallPoint,
} from '../jailorStrikes';

const RUN_END = JAILOR_CHARGE.windupSec + JAILOR_CHARGE.runSec;
const COOLDOWN_END = RUN_END + JAILOR_CHARGE.recoverSec;
/** The longest run; the bars usually end it sooner. */
const MAX_RUN_PX = JAILOR_CHARGE.speed * JAILOR_CHARGE.runSec;
/**
 * How far to either side of his path he hits, as a share of his own radius: the marked lane, less the part of a
 * hero's body that may be in it (`JAILOR_BODY_SHARE`, as in his other big attacks).
 */
const SWEEP_SHARE =
    (JAILOR_CHARGE.width / 2 - UNIT_SIZE_MAP.Medium * (1 - JAILOR_BODY_SHARE)) / UNIT_SIZE_MAP.Giant;
const TRIP_RULE = {
    minStretch: JAILOR_CHARGE.tripStretch,
    anchorGapPx: JAILOR_CHARGE.tripAnchorGapPx,
    unitGapPx: JAILOR_CHARGE.tripUnitGapPx,
};

const TRIP_EFFECT_SEC = 0.8;
const BARS_RING_PX = 70;
/** The stretch of lane that pulses where a chain is in the way: how far either way, and pulses a second. */
const TRIP_MARK_PX = 12;
const TRIP_PULSES_PER_SEC = 2.5;

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <path d="M4 22 L46 22 L46 12 L60 32 L46 52 L46 42 L4 42 Z" fill="#ff4d3d" fill-opacity="0.25" stroke="#ff4d3d" stroke-width="2.5" stroke-linejoin="round"/>
  <circle cx="25" cy="32" r="10" fill="#4a505c" stroke="#9aa1ab" stroke-width="2.5"/>
  <path d="M42 8 L42 56" stroke="#ffb44d" stroke-width="3.5" stroke-dasharray="6 4" stroke-linecap="round"/>
</svg>`;

/** `castPayload` of a cast: the lunge as `ChargeBehaviour` keeps it, and who tripped him. */
interface RunNote extends ChargeNoteLike {
    chargeDirX: number;
    chargeDirY: number;
    /** The hero whose chain he met. */
    trippedByUnitId?: string;
}

function runNote(castPayload: unknown): RunNote | null {
    return (castPayload as RunNote | undefined) ?? null;
}

/** Which way he runs is settled as he lowers his head. */
function lowerHead(engine: unknown, caster: Unit, targets: ResolvedTarget[], active: ActiveAbility): void {
    const to = castTargetSpot({ allTargets: targets, engine: engine as AbilityEngineContext, caster });
    const distance = Math.hypot(to.x - caster.x, to.y - caster.y);
    active.castPayload = {
        lungeStartX: caster.x,
        lungeStartY: caster.y,
        targetX: to.x,
        targetY: to.y,
        chargeDirX: distance > 1e-6 ? (to.x - caster.x) / distance : 1,
        chargeDirY: distance > 1e-6 ? (to.y - caster.y) / distance : 0,
        hitTargetIds: [],
    } satisfies RunNote;
}

// --- The lane -----------------------------------------------------------------------

/** The spot `px` along his way from `from`. */
function along(note: RunNote, from: Point, px: number): Point {
    return { x: from.x + note.chargeDirX * px, y: from.y + note.chargeDirY * px };
}

/** How far he can run from `from` before he is at the bars, the front of him touching them. */
function roomAhead(engine: unknown, caster: Unit, note: RunNote, from: Point): number {
    const wall = yardWallPoint(engine, from, along(note, from, 1));
    return Math.max(0, Math.hypot(wall.x - from.x, wall.y - from.y) - caster.radius);
}

/** Where this tick of the run ends: at a tight chain, at the bars, or (null) nowhere yet. */
function stopRun({ fromX, fromY, toX, toY }: LungeSegment, { caster, castPayload, engine }: CastBehaviourTickContext): Point | null {
    const note = runNote(castPayload);
    if (!note) return null;
    const from = { x: fromX, y: fromY };
    const room = roomAhead(engine, caster, note, from);
    const atBars = room <= Math.hypot(toX - fromX, toY - fromY);
    const to = atBars ? along(note, from, room) : { x: toX, y: toY };
    const crossing = findChainAcross(engine, from, to, TRIP_RULE);
    if (crossing) {
        note.trippedByUnitId = crossing.chain.unitId;
        return { x: crossing.x, y: crossing.y };
    }
    return atBars ? to : null;
}

// --- How it ends --------------------------------------------------------------------

function endRun(ctx: CastBehaviourTickContext, { touchedAnyone }: ChargeFinish): void {
    const { caster, engine, abilityId } = ctx;
    const note = runNote(ctx.castPayload);
    if (note?.trippedByUnitId !== undefined) {
        goDown(ctx, note, note.trippedByUnitId);
    } else {
        ringOut(engine, caster, JAILOR_RED, BARS_RING_PX);
        if (!touchedAnyone) raiseTally(engine, caster);
    }
    // The run is over, however much of its time is left: his recovery starts here.
    (engine as unknown as EngineContext).endBlockedCast?.(caster.id, abilityId);
}

function goDown({ caster, engine, abilityId }: CastBehaviourTickContext, note: RunNote, heroId: string): void {
    engine.addEffect(new Effect({
        x: caster.x,
        y: caster.y,
        duration: TRIP_EFFECT_SEC,
        effectType: TRIP_EFFECT_TYPE,
        effectData: { angle: Math.atan2(note.chargeDirY, note.chargeDirX) },
    }));
    floatText(engine, caster, 'Tripped!', JAILOR_IRON);
    const hero = engine.getUnit(heroId);
    if (hero) releaseChain(engine, hero);
    // The fall itself is not doubled: he is only Exposed once he is down.
    caster.takeDamage(JAILOR_CHARGE.tripDamage, heroId, engine.eventBus, { source: { kind: 'ability', abilityId } });
    if (!caster.isAlive()) return;
    caster.addBuff(
        new ExposedBuff(JAILOR_CHARGE.downSec, { damageMultiplier: JAILOR_CHARGE.downDamageMultiplier }),
        engine.gameTime,
        engine.roundNumber ?? 1,
    );
}

/** A shield takes the run once: he goes on over it, and does not hammer on it every tick he is passing. */
function passBlocker(engine: unknown, defender: Unit, { sourceUnitId }: AttackBlockedInfo): void {
    const caster = sourceUnitId === undefined ? undefined : (engine as AbilityEngineContext).getUnit(sourceUnitId);
    const note = runNote(caster?.activeAbilities.find((a) => a.abilityId === JAILOR_CHARGE_ID)?.castPayload);
    if (note && !note.hitTargetIds.includes(defender.id)) note.hitTargetIds.push(defender.id);
}

// --- Drawing ------------------------------------------------------------------------

function renderRun(
    gr: IAbilityPreviewGraphics,
    caster: Unit,
    active: ActiveAbility,
    gameTime: number,
    engine?: ActivePreviewEngineContext,
): void {
    const note = runNote(active.castPayload);
    const elapsed = getCastElapsedAt(active, gameTime);
    if (!note || elapsed >= RUN_END) return;
    // Once he runs the lane stays where it is; he leaves it behind him.
    const from: Point = note.lungeOriginX !== undefined && note.lungeOriginY !== undefined
        ? { x: note.lungeOriginX, y: note.lungeOriginY }
        : caster;
    const run = Math.min(MAX_RUN_PX, roomAhead(engine, caster, note, from));
    const clip = getClosingArea(engine)?.rect;
    const lane = (start: Point, end: Point): StrikeShape =>
        ({ kind: 'lane', x0: start.x, y0: start.y, x1: end.x, y1: end.y, width: JAILOR_CHARGE.width });
    drawStrikeShapes(gr, [lane(from, along(note, from, run + caster.radius))], {
        progress: Math.min(1, elapsed / JAILOR_CHARGE.windupSec),
        color: JAILOR_RED,
        ...(clip ? { clip } : {}),
    });
    if (elapsed >= JAILOR_CHARGE.windupSec || !hasUnits(engine)) return;
    const crossing = findChainAcross(engine, from, along(note, from, run), TRIP_RULE);
    if (!crossing) return;
    drawStrikeShapes(gr, [lane(along(note, crossing, -TRIP_MARK_PX), along(note, crossing, TRIP_MARK_PX))], {
        progress: 0.5 + 0.5 * Math.sin(gameTime * TRIP_PULSES_PER_SEC * Math.PI * 2),
        color: JAILOR_IRON,
        ...(clip ? { clip } : {}),
    });
}

/** The renderer hands over the whole engine; a bare preview context has no units to look for chains on. */
function hasUnits(engine: unknown): engine is AbilityEngineContext {
    return Array.isArray((engine as { units?: unknown } | undefined)?.units);
}

export const RunDownAbility_1907: AbilityStatic = defineAbility({
    id: JAILOR_CHARGE_ID,
    name: 'Run Down',
    image: IMAGE,
    resourceCost: null,
    rechargeTurns: 0,
    maxUses: 1,
    prefireTime: JAILOR_CHARGE.windupSec,
    abilityTimings: [
        {
            id: 'windup',
            start: 0,
            end: JAILOR_CHARGE.windupSec,
            abilityPhase: AbilityPhase.Windup,
            timelineLabel: 'Head down',
            behaviour: CastBehaviours.CasterShake({ from: 0.3, to: 3 }),
        },
        {
            id: 'run',
            start: JAILOR_CHARGE.windupSec,
            end: RUN_END,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            timelineLabel: 'Runs',
            behaviour: CastBehaviours.Charge<RunNote>({
                maxRange: MAX_RUN_PX,
                lungeDuration: JAILOR_CHARGE.runSec,
                capsuleRadiusMultiplier: SWEEP_SHARE,
                damage: JAILOR_BIG_DAMAGE,
                getNote: ({ castPayload }) => runNote(castPayload),
            })
                .withBlockSource('approach')
                .withStopCheck(stopRun, () => {})
                .withOnFinish(endRun),
        },
        { id: 'cooldown', start: RUN_END, end: COOLDOWN_END, abilityPhase: AbilityPhase.Cooldown },
    ],
    targets: [{ type: 'unit', label: 'Target' }],
    windupMovement: 'stopped',
    windupMovementUntil: COOLDOWN_END,
    aiSettings: SCRIPTED_CAST,
    getRange: () => ({ minRange: 0, maxRange: YARD_REACH_PX }),
    getDamage: () => JAILOR_BIG_DAMAGE,
    beginActiveCast: lowerHead,
    onAttackBlocked: passBlocker,
    renderActivePreview: renderRun,
    getTooltipText: () => [
        `Runs down a lane to the bars for {${JAILOR_BIG_DAMAGE}} damage`,
        `Pull a chain tight across the lane to trip him: he goes down for {${JAILOR_CHARGE.downSec}} seconds and takes double damage`,
    ],
});
