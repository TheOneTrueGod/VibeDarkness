/**
 * Crystal Pattern director: raises its own dark crystals (`court_crystal`) at set cells and has them repeat one attack
 * on a steady beat, with no magician to command them.
 *
 * - **Ownership:** it commands only the crystals it raised, by id, so several can run in one battle. The crystals
 *   still need a living master on their team (or a stand-in, `UnitDefEntry.standsInFor`), or they fade.
 * - **Beat:** one every `intervalSec` of world time, from creation. It keeps time while nobody is in `activeRegion`
 *   (those beats do nothing), so stepping in and out never shifts the rhythm.
 * - **`ram`:** one crystal rams (1404) a hero on each beat. See {@link commandRam}.
 * - **`nova`:** the crystals take turns to burst (1408).
 * - **`swapSquares`:** every crystal glides (1409) to its partner square, and back on the next beat.
 * - **`cycle`:** every crystal glides (1409) to the next tile of its own route, round and round.
 * - **Stop:** once `stopWhenVariable` is 1 or more its crystals shatter, mid-cast or not, and it is finished.
 *
 * The helpers at the bottom (casting for a crystal, finding open ground in sight) are shared with the Crystal Ambush
 * director.
 */

import { getAbility } from '../../../abilities/AbilityRegistry';
import { grantAbilityUses } from '../../../abilities/abilityUses';
import { setCrystalGlideStrike } from '../../../card_defs/14_enemy_court_magician/1409_CrystalGlide/1409Ability';
import {
    CRYSTAL_BURST_ABILITY_ID,
    CRYSTAL_GLIDE_ABILITY_ID,
    CRYSTAL_RAM_ABILITY_ID,
} from '../../../card_defs/14_enemy_court_magician/courtMagicianConstants';
import { ENEMY_COURT_CRYSTAL } from '../../../constants/enemyConstants';
import { forEachTileOnLine } from '../../../terrain/tileLine';
import { computeForcedDisplacement, FORCED_DISPLACEMENT_EPSILON } from '../../forceMove';
import { getBattleVariable } from '../../battleVariables';
import { cellCentre, unitCell } from '../../boardPieces/boardView';
import type { EngineContext } from '../../EngineContext';
import type { ResolvedTarget } from '../../types';
import { enemySpawnDefToSpawnDefinition } from '../../units/spawning/adapters';
import { spawnUnit } from '../../units/spawning/spawnUnit';
import type { Unit } from '../../units/Unit';
import { executeUnitAbility } from '../../units/unitAbilityLifecycle';
import { defineDirectorType, type DirectorContext } from '../directorTypes';

export const CRYSTAL_PATTERN_DIRECTOR_TYPE = 'crystalPattern' as const;

interface Cell {
    col: number;
    row: number;
}
interface Point {
    x: number;
    y: number;
}

export type CrystalPattern =
    | {
          kind: 'ram';
          intervalSec: number;
          /** `SpecialTile.groupId`: ram whoever is nearest one of these tiles that is still dormant. */
          nearTileGroup?: string;
          /** A crystal rams from this close (px), or its ram's own reach if that is shorter; from further it glides closer first. */
          aimRangePx: number;
      }
    | { kind: 'nova'; intervalSec: number }
    | {
          kind: 'swapSquares';
          /** Keep it longer than one glide cast (1.6 s), or crystals miss beats. */
          intervalSec: number;
          /**
           * The checkerboard: every crystal's start cell and the squares they move to. The nth light square and the nth
           * dark square of this list are partners, so row by row over an even width gives neighbours.
           */
          squares: readonly Cell[];
          /** Reach of a landing in px from the crystal's CENTRE (its own radius included), as in `CrystalGlideStrike`. */
          strikeRadiusPx: number;
          damage: number;
      }
    | {
          kind: 'cycle';
          /** Keep it longer than one glide cast (1.6 s), or crystals miss beats. */
          intervalSec: number;
          /**
           * One loop of tiles per crystal. A crystal follows the route its start cell is on, from that cell, so `cells`
           * also sets who starts where in the loop. Routes of one length keep the crystals' formation.
           */
          routes: readonly (readonly Cell[])[];
          /** As in `swapSquares`. A hero is hit when their own circle touches it, so leave gaps between the landings. */
          strikeRadiusPx: number;
          damage: number;
      };

export interface CrystalPatternDirectorConfig {
    type: typeof CRYSTAL_PATTERN_DIRECTOR_TYPE;
    id: string;
    /** Mission-global cells its crystals rise at. For `swapSquares`, squares of one colour; for `cycle`, one cell of each route. */
    cells: readonly Cell[];
    pattern: CrystalPattern;
    /** Mission-global cells: it acts only while a living hero is inside, and only rams heroes inside. Default: always. */
    activeRegion?: { col: number; row: number; width: number; height: number };
    /** Battle variable: the crystals shatter once it is 1 or more. */
    stopWhenVariable?: string;
}

export interface CrystalPatternDirectorState {
    cells: Cell[];
    pattern: CrystalPattern;
    activeRegion?: { col: number; row: number; width: number; height: number };
    stopWhenVariable?: string;
    /** Its crystals; index i rose at `cells[i]`. */
    unitIds: string[];
    /** World time of the next beat. */
    nextBeatAt: number;
    /** Beats acted on: whose turn it is (`nova`), or how many moves the crystals have made (`swapSquares`, `cycle`). */
    step: number;
    /** `ram`: the crystal gliding closer, which rams as soon as it has landed. */
    approachingId?: string;
}

/** The patterns in which every crystal glides to a set tile on each beat. */
type GlidePattern = Extract<CrystalPattern, { kind: 'swapSquares' | 'cycle' }>;

/** A crystal that glides closer stops between these fractions of its ram distance, leaving the hero room to move. */
const APPROACH_MIN_FRACTION = 0.5;
const APPROACH_MAX_FRACTION = 0.8;
/** `Unit.moveJitter` with no aim error (the ram's aim jitter runs from -15 to +15 degrees over 0-1). */
const STRAIGHT_AIM_JITTER = 0.5;

/** The square a crystal starting on `cell` trades with, or undefined when it has none. */
function partnerSquare(squares: readonly Cell[], cell: Cell): Cell | undefined {
    const isDark = (c: Cell): boolean => (c.col + c.row) % 2 !== 0;
    const index = squares
        .filter((c) => isDark(c) === isDark(cell))
        .findIndex((c) => c.col === cell.col && c.row === cell.row);
    return index < 0 ? undefined : squares.filter((c) => isDark(c) !== isDark(cell))[index];
}

/** Where a crystal that started on `home` stands after `moves` moves, or undefined when the pattern has no place for it. */
function cellAfterMoves(pattern: GlidePattern, home: Cell, moves: number): Cell | undefined {
    if (pattern.kind === 'swapSquares') return moves % 2 === 1 ? partnerSquare(pattern.squares, home) : home;
    for (const route of pattern.routes) {
        const start = route.findIndex((c) => c.col === home.col && c.row === home.row);
        if (start >= 0) return route[(start + moves) % route.length];
    }
    return undefined;
}

function isIdle(unit: Unit | undefined): unit is Unit {
    return unit?.isAlive() === true && unit.activeAbilities.length === 0;
}

function distance(a: Point, b: Point): number {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

/** The item with the lowest score; ties keep the first. */
function lowest<T>(items: readonly T[], score: (item: T) => number): T | undefined {
    let best: T | undefined;
    let bestScore = Infinity;
    for (const item of items) {
        const s = score(item);
        if (s < bestScore) {
            best = item;
            bestScore = s;
        }
    }
    return best;
}

function heroesInRegion(state: CrystalPatternDirectorState, engine: EngineContext): Unit[] {
    const heroes = livingHeroes(engine);
    const region = state.activeRegion;
    if (!region) return heroes;
    return heroes.filter((hero) => {
        const { col, row } = unitCell(hero);
        return (
            col >= region.col && col < region.col + region.width && row >= region.row && row < region.row + region.height
        );
    });
}

/** Whom to ram: the hero nearest a dormant tile of `nearTileGroup`, or nearest a crystal when no such tile is left. */
function ramTarget(
    engine: EngineContext,
    heroes: readonly Unit[],
    crystals: readonly Unit[],
    nearTileGroup: string | undefined,
): Unit | undefined {
    const tiles =
        nearTileGroup === undefined
            ? []
            : engine.specialTiles.filter((t) => t.groupId === nearTileGroup && t.dormant === true && t.hp > 0);
    const points: readonly Point[] = tiles.length > 0 ? tiles.map(cellCentre) : crystals;
    return lowest(heroes, (hero) => Math.min(...points.map((p) => distance(hero, p))));
}

/** Ram `hero` if `crystal` is close enough with a clear run; false when it is not. */
function tryRam(engine: EngineContext, crystal: Unit, hero: Unit, reach: number): boolean {
    if (distance(crystal, hero) > reach || !isOpenLine(engine, crystal, hero)) return false;
    return castCrystalAbility(engine, crystal, CRYSTAL_RAM_ABILITY_ID, { x: hero.x, y: hero.y });
}

function ramReach(crystal: Unit, aimRangePx: number): number {
    return Math.min(aimRangePx, getAbility(CRYSTAL_RAM_ABILITY_ID)?.getRange?.(crystal)?.maxRange ?? aimRangePx);
}

/**
 * One `ram` step. On a beat the free crystal nearest the target goes: it rams at once when it can, otherwise it makes a
 * harmless glide to open ground in ram range and rams on landing, whoever is the target by then. If they have moved
 * out of reach meanwhile the ram is dropped until the next beat.
 */
function commandRam(
    state: CrystalPatternDirectorState,
    pattern: Extract<CrystalPattern, { kind: 'ram' }>,
    heroes: readonly Unit[],
    isBeat: boolean,
    engine: EngineContext,
): void {
    const crystals = state.unitIds.flatMap((id) => {
        const unit = engine.getUnit(id);
        return unit?.isAlive() ? [unit] : [];
    });
    if (crystals.length === 0) return;

    if (state.approachingId !== undefined) {
        const crystal = engine.getUnit(state.approachingId);
        if (crystal?.isAlive() && !isIdle(crystal)) return;
        delete state.approachingId;
        const hero = ramTarget(engine, heroes, crystals, pattern.nearTileGroup);
        if (crystal && isIdle(crystal) && hero) tryRam(engine, crystal, hero, ramReach(crystal, pattern.aimRangePx));
    }
    if (!isBeat) return;

    const hero = ramTarget(engine, heroes, crystals, pattern.nearTileGroup);
    const crystal = hero && lowest(crystals.filter(isIdle), (c) => distance(c, hero));
    if (!hero || !crystal) return;
    const reach = ramReach(crystal, pattern.aimRangePx);
    if (tryRam(engine, crystal, hero, reach)) return;
    const spots = openGroundInSight(engine, hero, reach * APPROACH_MIN_FRACTION, reach * APPROACH_MAX_FRACTION);
    const spot = lowest(spots, (p) => distance(p, crystal));
    if (!spot || !castCrystalAbility(engine, crystal, CRYSTAL_GLIDE_ABILITY_ID, spot)) return;
    setCrystalGlideStrike(crystal, { damage: 0 });
    state.approachingId = crystal.id;
}

function commandNova(state: CrystalPatternDirectorState, engine: EngineContext): void {
    const count = state.unitIds.length;
    for (let i = 0; i < count; i++) {
        const turn = (state.step + i) % count;
        const crystal = engine.getUnit(state.unitIds[turn]!);
        if (!isIdle(crystal)) continue;
        castCrystalAbility(engine, crystal, CRYSTAL_BURST_ABILITY_ID);
        state.step = turn + 1;
        return;
    }
}

function commandGlides(
    state: CrystalPatternDirectorState,
    pattern: GlidePattern,
    engine: EngineContext,
): void {
    state.step += 1;
    state.unitIds.forEach((id, i) => {
        const crystal = engine.getUnit(id);
        const to = cellAfterMoves(pattern, state.cells[i]!, state.step);
        if (!to || !isIdle(crystal)) return;
        if (!castCrystalAbility(engine, crystal, CRYSTAL_GLIDE_ABILITY_ID, cellCentre(to))) return;
        setCrystalGlideStrike(crystal, { strikeRadiusPx: pattern.strikeRadiusPx, damage: pattern.damage });
    });
}

/** Same path as any bound unit whose master is gone: they shatter on their next unit tick, also in a Time Stop. */
function shatter(state: CrystalPatternDirectorState, ctx: DirectorContext): void {
    for (const id of state.unitIds) {
        const crystal = ctx.engine.getUnit(id);
        if (crystal?.isAlive()) crystal.ephemeralDespawnAtGameTime = ctx.gameTime;
    }
}

export const CRYSTAL_PATTERN_DIRECTOR = defineDirectorType<CrystalPatternDirectorConfig, CrystalPatternDirectorState>({
    id: CRYSTAL_PATTERN_DIRECTOR_TYPE,
    create(config, ctx) {
        const { pattern, activeRegion, stopWhenVariable } = config;
        if (pattern.kind === 'swapSquares' || pattern.kind === 'cycle') {
            const stray = config.cells.find((cell) => !cellAfterMoves(pattern, cell, 1));
            if (stray) {
                throw new Error(`Director "${config.id}": cell (${stray.col}, ${stray.row}) has nowhere to glide to`);
            }
        }
        const crystals = config.cells.flatMap((cell) =>
            spawnUnit(
                ctx.engine,
                { ...enemySpawnDefToSpawnDefinition(ENEMY_COURT_CRYSTAL), placement: { kind: 'fixedGrid', ...cell } },
                'initialGameSpawn',
            ),
        );
        // A ram that can be learned and lured has to go where it points.
        for (const crystal of crystals) crystal.moveJitter = STRAIGHT_AIM_JITTER;
        return {
            cells: config.cells.map((c) => ({ col: c.col, row: c.row })),
            pattern: structuredClone(pattern),
            ...(activeRegion !== undefined ? { activeRegion: { ...activeRegion } } : {}),
            ...(stopWhenVariable !== undefined ? { stopWhenVariable } : {}),
            unitIds: crystals.map((c) => c.id),
            nextBeatAt: ctx.gameTime + pattern.intervalSec,
            step: 0,
        };
    },
    tick(state, ctx) {
        const { engine } = ctx;
        // Before the clock check, so a scene that stops time as the variable is set does not hold the shattering.
        if (state.stopWhenVariable !== undefined && getBattleVariable(engine, state.stopWhenVariable) >= 1) {
            shatter(state, ctx);
            return 'finished';
        }
        if (ctx.dt <= 0) return;

        const isBeat = ctx.gameTime >= state.nextBeatAt;
        // From the last beat, not from now, so the rhythm never drifts.
        if (isBeat) state.nextBeatAt += state.pattern.intervalSec;
        const heroes = heroesInRegion(state, engine);
        if (heroes.length === 0) {
            delete state.approachingId;
            return;
        }
        if (state.pattern.kind === 'ram') commandRam(state, state.pattern, heroes, isBeat, engine);
        else if (!isBeat) return;
        else if (state.pattern.kind === 'nova') commandNova(state, engine);
        else commandGlides(state, state.pattern, engine);
    },
    toJSON: (s) => ({
        cells: s.cells.map((c) => ({ ...c })),
        pattern: structuredClone(s.pattern),
        ...(s.activeRegion !== undefined ? { activeRegion: { ...s.activeRegion } } : {}),
        ...(s.stopWhenVariable !== undefined ? { stopWhenVariable: s.stopWhenVariable } : {}),
        unitIds: [...s.unitIds],
        nextBeatAt: s.nextBeatAt,
        step: s.step,
        ...(s.approachingId !== undefined ? { approachingId: s.approachingId } : {}),
    }),
    fromJSON: (d) => ({
        cells: (d.cells as Cell[]).map((c) => ({ ...c })),
        pattern: structuredClone(d.pattern as CrystalPattern),
        ...(d.activeRegion !== undefined
            ? { activeRegion: { ...(d.activeRegion as NonNullable<CrystalPatternDirectorState['activeRegion']>) } }
            : {}),
        ...(typeof d.stopWhenVariable === 'string' ? { stopWhenVariable: d.stopWhenVariable } : {}),
        unitIds: [...(d.unitIds as string[])],
        nextBeatAt: Number(d.nextBeatAt),
        step: Number(d.step ?? 0),
        ...(typeof d.approachingId === 'string' ? { approachingId: d.approachingId } : {}),
    }),
});

// ---------------------------------------------------------------------------
// Shared with the Crystal Ambush director
// ---------------------------------------------------------------------------

/** Living units a player controls, in engine order. */
export function livingHeroes(engine: EngineContext): Unit[] {
    return engine.units.filter((u) => u.isAlive() && u.isPlayerControlled());
}

/** Have one crystal cast `abilityId` now, at `at` when it takes a target. False when the cast did not start. */
export function castCrystalAbility(engine: EngineContext, crystal: Unit, abilityId: string, at?: Point): boolean {
    const ability = getAbility(abilityId);
    if (!ability) return false;
    const targets: ResolvedTarget[] = at ? [{ type: 'pixel', position: { x: at.x, y: at.y } }] : [];
    grantAbilityUses(crystal, abilityId, 1);
    executeUnitAbility(crystal, ability, targets, engine);
    return crystal.activeAbilities.some((a) => a.abilityId === abilityId);
}

/**
 * Whether a straight line between two points crosses only ground that can be both walked on and seen across. The walk is
 * swept as a ram travels it: the tile line alone misses a wall corner the path clips, which would stop the ram short.
 */
export function isOpenLine(engine: EngineContext, from: Point, to: Point): boolean {
    const terrain = engine.terrainManager;
    if (!terrain) return true;
    const length = distance(from, to);
    const swept = computeForcedDisplacement(from.x, from.y, to.x, to.y, length, { terrainManager: terrain, step: 1 });
    if (swept.distance < length - FORCED_DISPLACEMENT_EPSILON) return false;
    const a = unitCell(from);
    const b = unitCell(to);
    return forEachTileOnLine(a.col, a.row, b.col, b.row, (col, row) => {
        const { x, y } = cellCentre({ col, row });
        return !terrain.blocksVisionAt(col, row) && terrain.isPassable(x, y);
    });
}

/** Centres of the free cells `minPx` to `maxPx` from `around` with an open line to it, in row order. */
export function openGroundInSight(engine: EngineContext, around: Point, minPx: number, maxPx: number): Point[] {
    const taken = new Set(
        engine.units.filter((u) => u.isAlive()).map((u) => {
            const { col, row } = unitCell(u);
            return `${col},${row}`;
        }),
    );
    const from = unitCell({ x: around.x - maxPx, y: around.y - maxPx });
    const to = unitCell({ x: around.x + maxPx, y: around.y + maxPx });
    const spots: Point[] = [];
    for (let row = from.row; row <= to.row; row++) {
        for (let col = from.col; col <= to.col; col++) {
            const spot = cellCentre({ col, row });
            const d = distance(spot, around);
            if (d < minPx || d > maxPx || taken.has(`${col},${row}`)) continue;
            if (isOpenLine(engine, spot, around)) spots.push(spot);
        }
    }
    return spots;
}
