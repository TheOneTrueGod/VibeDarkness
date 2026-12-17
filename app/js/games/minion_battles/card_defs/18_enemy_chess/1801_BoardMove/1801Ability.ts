/**
 * Board Move - how every chess piece moves. Time stops for everyone but the piece: it rocks back, leaves its square
 * (its notation rising over it), travels like its kind (a pawn's heavy hops, a rook's grinding slide, a knight's
 * spinning leap, a bishop's or queen's glide), and lands dead on a square. Landing on a hero, or lunging at one just
 * off the board, strikes for 4 and knocks them back along the move; then time resumes.
 *
 * Never chosen by AI: the `boardPiece` component casts it with the move in `activeMove` (`game/boardPieces/`).
 */

import type { AbilityStatic } from '../../../abilities/Ability';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { defineAbility } from '../../../abilities/defineAbility';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import type { CastBehaviourBaseContext, CastBehaviourTickContext } from '../../../abilities/castBehaviourTypes';
import type { TravelPoint } from '../../../abilities/CastBehaviours/kinematicTravelMath';
import type { TargetDef } from '../../../abilities/targeting';
import { enemiesInTiles } from '../../../abilities/targetHelpers';
import { tryDamageOrBlock } from '../../../abilities/blockingHelpers';
import { applyDirectionalKnockback, knockbackCtxFromEngine } from '../../../crowdControl/knockbackKeywords';
import type { ActiveAbility, ResolvedTarget } from '../../../game/types';
import type { Unit } from '../../../game/units/Unit';
import { boardPieceOptionsOf, boardPieceStateOf } from '../../../game/units/components/boardPiece';
import { getBoardMoveset } from '../../../game/boardPieces/boardMovesets';
import { cellCentre, unitCell } from '../../../game/boardPieces/boardView';
import { sameCell, type BoardCell, type BoardMovePlan, type BoardTravelStyle } from '../../../game/boardPieces/boardTypes';
import {
    spawnBoardLandingVfx,
    spawnBoardLiftVfx,
    spawnBoardStrikeVfx,
    spawnBoardTravelStartVfx,
    spawnBoardTravelTickVfx,
    spawnBoardWaypointVfx,
} from '../../../game/boardPieces/boardPieceVfx';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import type { CardDef } from '../../types';
import {
    BOARD_MOVE_ABILITY_ID,
    BOARD_MOVE_LIFT_SEC,
    BOARD_MOVE_LUNGE_PX,
    BOARD_MOVE_TOTAL_SEC,
    BOARD_MOVE_TRAVEL_END,
    BOARD_MOVE_TRAVEL_SEC,
    BOARD_TRAVEL_LOOKS,
    CHESS_STRIKE_DAMAGE,
    CHESS_STRIKE_KNOCKBACK_TIER,
} from '../chessConstants';
import IMAGE from './boardMove.svg?raw';

/** Fixed when the cast begins (plain JSON): the move being played and how it travels. */
export interface BoardMovePayload {
    plan: BoardMovePlan;
    travel: BoardTravelStyle;
}

export function readBoardMovePayload(active: { castPayload?: unknown } | undefined): BoardMovePayload | null {
    const p = active?.castPayload as Partial<BoardMovePayload> | undefined;
    return p && p.plan && typeof p.travel === 'string' ? (p as BoardMovePayload) : null;
}

function payloadOf(ctx: CastBehaviourBaseContext): BoardMovePayload | null {
    return readBoardMovePayload({ castPayload: ctx.castPayload });
}

/** A plan from the order's targets alone (cast without a `boardPiece` component, e.g. a test or an admin cast). */
function planFromTargets(caster: Unit, targets: readonly ResolvedTarget[]): BoardMovePlan {
    const from = unitCell(caster);
    const cellOf = (t: ResolvedTarget | undefined): BoardCell | null =>
        t?.type === 'pixel' && t.position ? unitCell(t.position) : null;
    const to = cellOf(targets[0]) ?? from;
    const struck = cellOf(targets[1]);
    return {
        from,
        to,
        ...(struck && !sameCell(struck, to) ? { strike: struck } : {}),
        path: sameCell(to, from) ? [] : [to],
        notation: '',
    };
}

/** The square the piece comes into `to` from: the path square before it, else where it started. */
function approachCell(plan: BoardMovePlan): BoardCell {
    const i = plan.path.findIndex((c) => sameCell(c, plan.to));
    return i > 0 ? plan.path[i - 1]! : plan.from;
}

function unitVector(dx: number, dy: number): { x: number; y: number } | null {
    const len = Math.hypot(dx, dy);
    return len > 1e-6 ? { x: dx / len, y: dy / len } : null;
}

/** Direction of travel into the landing square (null for a move in place). */
function travelDirection(plan: BoardMovePlan): { x: number; y: number } | null {
    const a = cellCentre(approachCell(plan));
    const b = cellCentre(plan.to);
    return unitVector(b.x - a.x, b.y - a.y);
}

function waypoints(ctx: CastBehaviourBaseContext): TravelPoint[] | null {
    const payload = payloadOf(ctx);
    if (!payload) return null;
    const { plan } = payload;
    if (BOARD_TRAVEL_LOOKS[payload.travel].waypoints === 'destination' || plan.path.length === 0) {
        return [cellCentre(plan.to)];
    }
    return plan.path.map(cellCentre);
}

// ---- Beats ----

function lift(ctx: CastBehaviourTickContext): void {
    const payload = payloadOf(ctx);
    if (payload) spawnBoardLiftVfx(ctx.engine, ctx.caster, payload.plan);
}

function travelStart(ctx: CastBehaviourTickContext): void {
    const payload = payloadOf(ctx);
    if (!payload) return;
    const look = BOARD_TRAVEL_LOOKS[payload.travel];
    spawnBoardTravelStartVfx(
        ctx.engine,
        ctx.caster,
        payload.travel,
        cellCentre(payload.plan.to),
        BOARD_MOVE_TRAVEL_SEC,
        look.hop?.heightPx ?? 0,
    );
}

/**
 * Landing: every hostile standing on the landing square or the struck square takes the strike, blockable from the
 * square the piece came from, and is knocked back away along the move.
 */
function land(ctx: CastBehaviourTickContext, landing: TravelPoint): void {
    const payload = payloadOf(ctx);
    if (!payload) return;
    const { plan } = payload;
    spawnBoardLandingVfx(ctx.engine, ctx.caster, landing);
    const cells = plan.strike && !sameCell(plan.strike, plan.to) ? [plan.to, plan.strike] : [plan.to];
    for (const cell of cells) {
        // Into the landing square from the square before it; at a cell off the board from the landing square.
        const origin = cellCentre(sameCell(cell, plan.to) ? approachCell(plan) : plan.to);
        const centre = cellCentre(cell);
        const struck = strikeCell(ctx, cell, origin);
        if (struck || (plan.strike && sameCell(plan.strike, cell))) spawnBoardStrikeVfx(ctx.engine, ctx.caster, centre);
    }
}

/** Strike the hostiles on `cell` from `origin`. True when anyone was there. */
function strikeCell(ctx: CastBehaviourTickContext, cell: BoardCell, origin: { x: number; y: number }): boolean {
    const targets = enemiesInTiles(ctx.engine, ctx.caster, [cell]);
    const centre = cellCentre(cell);
    for (const target of targets) {
        const outcome = tryDamageOrBlock(target, {
            engine: ctx.engine,
            gameTime: ctx.engine.gameTime,
            eventBus: ctx.engine.eventBus,
            attackerX: origin.x,
            attackerY: origin.y,
            attackerId: ctx.caster.id,
            abilityId: ctx.abilityId,
            damage: CHESS_STRIKE_DAMAGE,
            attackType: 'melee',
        });
        if (!outcome.hit || !target.isAlive()) continue;
        const dir =
            unitVector(centre.x - origin.x, centre.y - origin.y) ??
            unitVector(target.x - ctx.caster.x, target.y - ctx.caster.y) ??
            { x: 0, y: 1 };
        applyDirectionalKnockback(
            target,
            CHESS_STRIKE_KNOCKBACK_TIER,
            dir,
            { unitId: ctx.caster.id, abilityId: ctx.abilityId },
            knockbackCtxFromEngine(ctx.engine),
        );
    }
    return targets.length > 0;
}

/** Lunge at a struck cell the piece does not land on (a hero just off the board). */
function lungeDirection(ctx: CastBehaviourBaseContext): { x: number; y: number } | null {
    const plan = payloadOf(ctx)?.plan;
    if (!plan?.strike || sameCell(plan.strike, plan.to)) return null;
    const a = cellCentre(plan.to);
    const b = cellCentre(plan.strike);
    return unitVector(b.x - a.x, b.y - a.y);
}

/** Settle overshoot along the move (any move that is not a lunge). */
function overshootDirection(ctx: CastBehaviourBaseContext): { x: number; y: number } | null {
    const plan = payloadOf(ctx)?.plan;
    if (!plan || (plan.strike && !sameCell(plan.strike, plan.to))) return null;
    return travelDirection(plan);
}

/** Anticipation: rock back against the coming move before leaving the square. */
function rockBackDirection(ctx: CastBehaviourBaseContext): { x: number; y: number } | null {
    const plan = payloadOf(ctx)?.plan;
    if (!plan) return null;
    const a = cellCentre(plan.from);
    const b = cellCentre(plan.strike ?? plan.to);
    return unitVector(a.x - b.x, a.y - b.y);
}

const _base: AbilityStatic = defineAbility({
    id: BOARD_MOVE_ABILITY_ID,
    name: 'Board Move',
    image: IMAGE,
    resourceCost: null,
    rechargeTurns: 0,
    prefireTime: BOARD_MOVE_TRAVEL_END,
    windupMovement: 'stopped',
    windupMovementUntil: BOARD_MOVE_TOTAL_SEC,
    abilityTimings: [
        {
            id: 'lift',
            start: 0,
            end: BOARD_MOVE_LIFT_SEC,
            abilityPhase: AbilityPhase.Windup,
            timelineLabel: 'Time Stop',
            castBehaviours: [
                { timingStart: 'start', behaviour: CastBehaviours.Instant(lift) },
                {
                    timingStart: 'start',
                    timingEnd: 'end',
                    behaviour: CastBehaviours.CasterSlide({
                        forwardDistance: 4,
                        backwardDistance: 0,
                        impactAt: 0.7,
                        direction: rockBackDirection,
                    }),
                },
            ],
        },
        {
            id: 'travel',
            start: BOARD_MOVE_LIFT_SEC,
            end: BOARD_MOVE_TRAVEL_END,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            castBehaviours: [
                { timingStart: 'start', behaviour: CastBehaviours.Instant(travelStart) },
                {
                    timingStart: 'start',
                    timingEnd: 'end',
                    behaviour: CastBehaviours.KinematicTravel({
                        waypoints,
                        ease: (ctx) => BOARD_TRAVEL_LOOKS[payloadOf(ctx)?.travel ?? 'slide'].ease,
                        hop: (ctx) => BOARD_TRAVEL_LOOKS[payloadOf(ctx)?.travel ?? 'slide'].hop,
                        onMove: (ctx, heading) => {
                            const travel = payloadOf(ctx)?.travel;
                            if (travel) spawnBoardTravelTickVfx(ctx.engine, ctx.caster, travel, heading);
                        },
                        onWaypoint: (ctx, index, point) => {
                            const payload = payloadOf(ctx);
                            // The last waypoint is the landing, which has its own impact.
                            if (!payload || index >= payload.plan.path.length - 1) return;
                            spawnBoardWaypointVfx(ctx.engine, ctx.caster, payload.travel, point);
                        },
                        onLand: land,
                    }),
                },
            ],
        },
        {
            id: 'settle',
            start: BOARD_MOVE_TRAVEL_END,
            end: BOARD_MOVE_TOTAL_SEC,
            abilityPhase: AbilityPhase.Cooldown,
            castBehaviours: [
                {
                    timingStart: 'start',
                    timingEnd: 'end',
                    behaviour: CastBehaviours.CasterSlide({
                        forwardDistance: BOARD_MOVE_LUNGE_PX,
                        backwardDistance: 0,
                        impactAt: 0.3,
                        direction: lungeDirection,
                    }),
                },
                {
                    timingStart: 'start',
                    timingEnd: 'end',
                    behaviour: CastBehaviours.CasterSlide({
                        forwardDistance: 3,
                        backwardDistance: 0,
                        impactAt: 0.3,
                        direction: overshootDirection,
                    }),
                },
            ],
        },
        // Overlay across the whole cast (listed last, so the phases shown are the ones above): time stands still
        // for everyone but the piece while it moves.
        {
            id: 'timeStop',
            start: 0,
            end: BOARD_MOVE_TOTAL_SEC,
            abilityPhase: AbilityPhase.Windup,
            castBehaviours: [{ timingStart: 'start', timingEnd: 'end', behaviour: CastBehaviours.TimeStopWindow() }],
        },
    ],
    targets: [
        { type: 'pixel', label: 'Landing' },
        { type: 'pixel', label: 'Strike' },
    ] as TargetDef[],
    // Played only by the `boardPiece` component; AI choice never picks it, even if a def lists it.
    aiSettings: { minRange: 0, maxRange: 0, canUse: () => false },
    getRange: () => ({ minRange: 0, maxRange: CELL_SIZE * 8 }),
    getDamage: () => CHESS_STRIKE_DAMAGE,
    getTooltipText(): string[] {
        return [
            'Move like its chess piece, from square to square. Time stops for everyone else while it moves',
            `Land on an enemy, or strike one just off the board, to deal {${CHESS_STRIKE_DAMAGE}} damage`,
            `{Knockback ${CHESS_STRIKE_KNOCKBACK_TIER}}`,
        ];
    },
});

export const BoardMoveAbility_1801: AbilityStatic = {
    ..._base,

    /** Fix the move (the piece's `activeMove`, else the order's targets) and its travel style once. */
    beginActiveCast(_engine: unknown, caster: Unit, targets: ResolvedTarget[], active: ActiveAbility): void {
        const live = boardPieceStateOf(caster)?.activeMove;
        const plan: BoardMovePlan = live ? (JSON.parse(JSON.stringify(live)) as BoardMovePlan) : planFromTargets(caster, targets);
        const travel = getBoardMoveset(boardPieceOptionsOf(caster)?.moveset)?.travel ?? 'slide';
        const payload: BoardMovePayload = { plan, travel };
        active.castPayload = payload;
    },
};

export const BoardMoveCard_1801: CardDef = { abilityId: BOARD_MOVE_ABILITY_ID };
