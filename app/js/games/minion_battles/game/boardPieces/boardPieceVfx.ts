/**
 * Board piece visuals: the activation telegraph (here, called by `activateBoardPiece`) and the pieces of a move a
 * move ability plays (lift, travel by `BoardTravelStyle`, landing, strike, notation). Painters live in
 * `game/effect_defs/boardPieceEffects.ts`.
 *
 * Render-only (`Effect`s): no engine RNG, no game-state changes; scatter comes from a hash of the unit id and tick.
 * Clocks: the telegraph runs on WORLD time (`timeDomain: 'world'`), so it holds while a Time Stop freezes the world,
 * and ends when the move plays. What belongs to the piece's flight (its travel, and the marks of the squares it is on
 * its way to) runs on the piece's own clock (`'owner'`); short bursts (dust, chips, sparks, notation) run on wall time and hold at a pause plane.
 */

import type { EngineContext } from '../EngineContext';
import { Effect } from '../effects/Effect';
import { createLeapArc } from '../effects/leapArc';
import type { Unit } from '../units/Unit';
import { getBodyColorForUnit, getCharacterSpriteKey } from '../units/unit_defs/unitDef';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import {
    BOARD_DUST_EFFECT_TYPE,
    BOARD_IMPACT_EFFECT_TYPE,
    BOARD_MOVE_LINE_EFFECT_TYPE,
    BOARD_SPARK_EFFECT_TYPE,
    BOARD_SQUARE_GLOW_EFFECT_TYPE,
    type BoardDustData,
    type BoardImpactData,
    type BoardMoveLineData,
    type BoardSparkData,
    type BoardSquareGlowData,
    type BoardSquareGlowStyle,
} from '../effect_defs/boardPieceEffects';
import { GROUND_SLAM_EFFECT_TYPE, type GroundSlamEffectData } from '../effect_defs/groundSlamEffects';
import { spawnShoutVfx } from '../shouts/shoutVfx';
import { boardPieceOptionsOf } from '../units/components/boardPiece';
import { getBoardMoveset } from './boardMovesets';
import { cellCentre } from './boardView';
import type { BoardCell, BoardMovePlan, BoardTravelStyle } from './boardTypes';
import { sameCell } from './boardTypes';

/** The board pieces' palette: dark-crystal violet for moves, red for strikes, marble for chips. */
export const BOARD_PIECE_VFX_COLORS = {
    violet: 0x7c3aed,
    violetBright: 0xc4b5fd,
    red: 0xdc2626,
    redBright: 0xfca5a5,
    ivory: 0xf3eee3,
    ebony: 0x1c1917,
    dust: 0x8f877c,
    spark: 0xffd59a,
    notationQuiet: 0xf3eee3,
    notationCapture: 0xef4444,
} as const;

/** The least an engine needs to show these (test stubs may have no `addEffect`). */
type VfxEngine = Pick<EngineContext, 'gameTime'> & {
    addEffect?(effect: Effect): void;
    gameTick?: number;
};

function add(engine: VfxEngine, effect: Effect): void {
    engine.addEffect?.(effect);
}

/** Deterministic seed from a unit id and a number (tick, index). */
function seedOf(unitId: string, n: number): number {
    let h = 0;
    for (let i = 0; i < unitId.length; i++) h = (h * 31 + unitId.charCodeAt(i)) | 0;
    return Math.abs(h % 9973) + n * 7.13;
}

function hash01(n: number): number {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
}

interface SquareGlowOptions {
    delay?: number;
    red?: boolean;
    /** Runs on world time. */
    world?: boolean;
    /** Runs on this unit's own clock. */
    ownerId?: string;
    part?: BoardSquareGlowData['part'];
}

function squareGlow(
    at: BoardCell,
    style: BoardSquareGlowStyle,
    duration: number,
    opts: SquareGlowOptions = {},
): Effect {
    const c = cellCentre(at);
    const data: BoardSquareGlowData = {
        style,
        size: CELL_SIZE,
        color: opts.red ? BOARD_PIECE_VFX_COLORS.red : BOARD_PIECE_VFX_COLORS.violet,
        accent: opts.red ? BOARD_PIECE_VFX_COLORS.redBright : BOARD_PIECE_VFX_COLORS.violetBright,
        ...(opts.part ? { part: opts.part } : {}),
    };
    return new Effect({
        x: c.x,
        y: c.y,
        duration: Math.max(0.05, duration),
        ...(opts.delay ? { delay: opts.delay } : {}),
        effectType: BOARD_SQUARE_GLOW_EFFECT_TYPE,
        effectData: { ...data },
        ...(opts.ownerId
            ? { timeDomain: 'owner' as const, ownerActorId: opts.ownerId }
            : opts.world
              ? { timeDomain: 'world' as const }
              : { pauseBehaviour: 'hold' as const }),
    });
}

/** The marks of the squares a move ends on: violet where it lands, red where it strikes (one red mark when both). */
function targetGlows(plan: BoardMovePlan, duration: number, opts: Omit<SquareGlowOptions, 'red'>): Effect[] {
    const { from, to, strike } = plan;
    const landsElsewhere = !sameCell(to, from) && !(strike && sameCell(strike, to));
    return [
        ...(landsElsewhere ? [squareGlow(to, 'destination', duration, opts)] : []),
        ...(strike ? [squareGlow(strike, 'strike', duration, { ...opts, red: true })] : []),
    ];
}

// ---------------------------------------------------------------------------
// Activation telegraph
// ---------------------------------------------------------------------------

/** Share of the lead over which the path squares light one after another. */
const PATH_LIGHT_SHARE = 0.45;
/** The announced marks outlast the lead by this, so there is no dark frame before the move's own marks are up. */
const TARGET_HANDOVER_SEC = 0.05;

/**
 * Telegraph an activated move for `leadSec` (world seconds): the piece's square flares violet, the squares it will
 * pass light up one after another toward the destination, a dotted line (an arc for a leap) runs to it, and the
 * destination pulses; a capture's struck square is red with a closing crosshair. Those last two stay lit until the piece
 * lands (`spawnBoardTargetVfx` goes on with them once it sets off).
 */
export function spawnBoardPieceActivationVfx(engine: EngineContext, unit: Unit, plan: BoardMovePlan, leadSec: number): void {
    const isLeap = getBoardMoveset(boardPieceOptionsOf(unit)?.moveset)?.travel === 'leap';
    // Every mark carries the piece's id, so a move that is called off takes them along.
    const eng: VfxEngine = {
        ...(engine as VfxEngine),
        gameTime: engine.gameTime,
        addEffect: (effect) => {
            effect.effectData.announcedBy = unit.id;
            add(engine, effect);
        },
    };
    const lead = Math.max(0.2, leadSec);
    const world = { world: true };
    add(eng, squareGlow(plan.from, 'wake', lead, world));

    const strike = plan.strike;
    const passed = plan.path.filter((c) => !sameCell(c, plan.to) && !(strike && sameCell(c, strike)));
    passed.forEach((cell, i) => {
        const delay = (lead * PATH_LIGHT_SHARE * (i + 1)) / (passed.length + 1);
        add(eng, squareGlow(cell, 'path', lead - delay, { ...world, delay }));
    });
    const destDelay = lead * PATH_LIGHT_SHARE;
    const handover = lead - destDelay + TARGET_HANDOVER_SEC;
    for (const glow of targetGlows(plan, handover, { ...world, delay: destDelay, part: 'announced' })) add(eng, glow);

    const from = cellCentre(plan.from);
    const end = cellCentre(strike ?? plan.to);
    if (from.x !== end.x || from.y !== end.y) {
        const line: BoardMoveLineData = {
            dx: end.x - from.x,
            dy: end.y - from.y,
            arcPx: isLeap ? CELL_SIZE * 0.6 : 0,
            color: strike ? BOARD_PIECE_VFX_COLORS.redBright : BOARD_PIECE_VFX_COLORS.violetBright,
        };
        add(
            eng,
            new Effect({
                x: from.x,
                y: from.y,
                duration: lead,
                effectType: BOARD_MOVE_LINE_EFFECT_TYPE,
                effectData: { ...line },
                timeDomain: 'world',
            }),
        );
    }
}

/** Take down the marks of a move that was called off. */
export function clearBoardPieceActivationVfx(engine: Partial<Pick<EngineContext, 'effects'>>, unit: Unit): void {
    for (const effect of engine.effects ?? []) if (effect.effectData.announcedBy === unit.id) effect.active = false;
}

// ---------------------------------------------------------------------------
// Move visuals (played by a move ability)
// ---------------------------------------------------------------------------

/** The piece is on its way: the squares it lands on and strikes stay lit for the `landsInSec` (its own clock) that takes. */
export function spawnBoardTargetVfx(engine: VfxEngine, unit: Unit, plan: BoardMovePlan, landsInSec: number): void {
    for (const glow of targetGlows(plan, landsInSec, { ownerId: unit.id, part: 'landing' })) add(engine, glow);
}

/** The piece leaves its square: a flash of the square and the move's notation rising above it. */
export function spawnBoardLiftVfx(engine: VfxEngine, unit: Unit, plan: Pick<BoardMovePlan, 'from' | 'strike' | 'notation'>): void {
    add(engine, squareGlow(plan.from, 'lift', 0.35));
    spawnBoardNotationVfx(engine, unit, plan.notation, plan.strike != null);
}

/** The move's notation ("Nf6", "Bxc4") rising above the piece in a serif face; a capture is bigger and red. */
export function spawnBoardNotationVfx(engine: VfxEngine, unit: Unit, notation: string, capture: boolean): void {
    spawnShoutVfx(engine, unit, { kind: 'text', text: notation }, {
        color: capture ? BOARD_PIECE_VFX_COLORS.notationCapture : BOARD_PIECE_VFX_COLORS.notationQuiet,
        glow: capture ? BOARD_PIECE_VFX_COLORS.red : BOARD_PIECE_VFX_COLORS.violet,
        emphasis: capture,
    });
}

/** Travel begins: a leap gets its shadow, arc trail and spin; heavy movers kick dust off their square. */
export function spawnBoardTravelStartVfx(
    engine: VfxEngine,
    unit: Unit,
    style: BoardTravelStyle,
    to: { x: number; y: number },
    travelSec: number,
    hopPx: number,
): void {
    if (style === 'leap') {
        add(
            engine,
            createLeapArc(unit, {
                to,
                seconds: travelSec,
                heightPx: hopPx,
                color: BOARD_PIECE_VFX_COLORS.violet,
                accent: BOARD_PIECE_VFX_COLORS.violetBright,
            }),
        );
    }
    if (style === 'leap' || style === 'step') spawnBoardDustVfx(engine, unit, { x: unit.x, y: unit.y }, 0.8);
}

/**
 * One tick of travel. A slide grinds: sparks thrown back off its trailing edge. A glide floats: a fading afterimage
 * every other tick.
 */
export function spawnBoardTravelTickVfx(
    engine: VfxEngine,
    unit: Unit,
    style: BoardTravelStyle,
    heading: { x: number; y: number },
): void {
    const tick = engine.gameTick ?? 0;
    if (style === 'slide') {
        const seed = seedOf(unit.id, tick);
        const backX = unit.x - heading.x * unit.radius * 0.8;
        const backY = unit.y - heading.y * unit.radius * 0.8 + unit.radius * 0.5;
        for (let i = 0; i < 2; i++) {
            const side = (hash01(seed + i) - 0.5) * 2;
            const speed = 120 + hash01(seed + i * 3.3) * 120;
            const data: BoardSparkData = {
                vx: (-heading.x + -heading.y * side * 0.9) * speed,
                vy: (-heading.y + heading.x * side * 0.9) * speed - 40,
                color: BOARD_PIECE_VFX_COLORS.spark,
            };
            add(
                engine,
                new Effect({
                    x: backX,
                    y: backY,
                    duration: 0.28,
                    effectType: BOARD_SPARK_EFFECT_TYPE,
                    effectData: { ...data },
                    pauseBehaviour: 'hold',
                }),
            );
        }
        return;
    }
    if (style === 'glide' && tick % 2 === 0) {
        add(
            engine,
            new Effect({
                x: unit.x,
                y: unit.y,
                duration: 0.22,
                effectType: 'Afterimage',
                effectData: {
                    bodyColor: getBodyColorForUnit(unit),
                    radius: unit.radius,
                    characterSpriteKey: getCharacterSpriteKey(unit.characterId),
                    initialAlpha: 0.45,
                },
                pauseBehaviour: 'hold',
            }),
        );
    }
}

/** A square passed on the way: a step thumps down in dust; a slide scrapes a little dust off it. */
export function spawnBoardWaypointVfx(engine: VfxEngine, unit: Unit, style: BoardTravelStyle, at: { x: number; y: number }): void {
    if (style === 'step') spawnBoardDustVfx(engine, unit, at, 1);
    else if (style === 'slide') spawnBoardDustVfx(engine, unit, at, 0.55);
}

export function spawnBoardDustVfx(engine: VfxEngine, unit: Unit, at: { x: number; y: number }, scale: number): void {
    const data: BoardDustData = {
        radius: unit.radius * 1.1 * scale,
        seed: seedOf(unit.id, engine.gameTick ?? 0),
        color: BOARD_PIECE_VFX_COLORS.dust,
    };
    add(
        engine,
        new Effect({
            x: at.x,
            y: at.y + unit.radius * 0.4,
            duration: 0.45,
            effectType: BOARD_DUST_EFFECT_TYPE,
            effectData: { ...data },
            pauseBehaviour: 'hold',
        }),
    );
}

/** The piece lands: a square shockwave and black and white marble chips. */
export function spawnBoardLandingVfx(engine: VfxEngine, unit: Unit, at: { x: number; y: number }): void {
    add(engine, impact(at, false, seedOf(unit.id, engine.gameTick ?? 0)));
}

/** A strike lands on a square: cracks, a hot flash, a bigger burst of chips and a red slam. */
export function spawnBoardStrikeVfx(engine: VfxEngine, unit: Unit, at: { x: number; y: number }): void {
    const seed = seedOf(unit.id, (engine.gameTick ?? 0) + 1);
    add(engine, impact(at, true, seed));
    const slam: GroundSlamEffectData = {
        color: BOARD_PIECE_VFX_COLORS.red,
        flashColor: BOARD_PIECE_VFX_COLORS.redBright,
        dustColor: BOARD_PIECE_VFX_COLORS.dust,
        seed,
    };
    add(
        engine,
        new Effect({
            x: at.x,
            y: at.y,
            duration: 0.6,
            effectRadius: CELL_SIZE * 0.9,
            effectType: GROUND_SLAM_EFFECT_TYPE,
            effectData: { ...slam },
            pauseBehaviour: 'hold',
        }),
    );
}

function impact(at: { x: number; y: number }, heavy: boolean, seed: number): Effect {
    const data: BoardImpactData = {
        size: CELL_SIZE,
        heavy,
        seed,
        color: heavy ? BOARD_PIECE_VFX_COLORS.red : BOARD_PIECE_VFX_COLORS.violetBright,
        flash: heavy ? BOARD_PIECE_VFX_COLORS.redBright : BOARD_PIECE_VFX_COLORS.violetBright,
        lightChip: BOARD_PIECE_VFX_COLORS.ivory,
        darkChip: BOARD_PIECE_VFX_COLORS.ebony,
    };
    return new Effect({
        x: at.x,
        y: at.y,
        duration: heavy ? 0.7 : 0.5,
        effectType: BOARD_IMPACT_EFFECT_TYPE,
        effectData: { ...data },
        pauseBehaviour: 'hold',
    });
}
