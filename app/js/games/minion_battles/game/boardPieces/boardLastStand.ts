/**
 * A board piece's last stand (`BoardPieceOptions.lastStand`, data in `BoardLastStandDef`):
 *
 * 1. **Guard.** The first hit that would kill the piece leaves it at 1 HP (`registerLethalDamageGuard`) and starts
 *    the stand (`stage: 'start'`). Until the stand is over, every lethal hit is refused the same way.
 * 2. **Start** (next tick): the piece turns `Invincible`, drops a telegraphed move that has not started, and
 *    `board_piece_last_stand` is emitted.
 * 3. **Flee:** it plays `fleeMoves` moves in a row, each the quiet move furthest from its enemies
 *    (`chooseFleeMove`), telegraphed for `fleeLeadSec`. It is busy throughout (`isBoardPieceBusy`), so a director
 *    holds the rest of its board until the run is over, and the fallback AI leaves it alone.
 * 4. **Reinforcements:** once the last flee move has played, `reinforcements` spawn round it, laid out by its facing
 *    (`placeBoardFormation`; blocked slots take the nearest free square). They join its director and face its way.
 *    `board_piece_reinforced` is emitted and the stand is over (`stage: 'done'`; it never runs again).
 * 5. Invulnerability ends at `invulnerableSec` of tick time, or when the reinforcements arrive if that is later.
 */

import type { Unit } from '../units/Unit';
import type { UnitComponentContext } from '../units/components/unitComponentHooks';
import { boardPieceOptionsOf, boardPieceStateOf, type BoardPieceState } from '../units/components/boardPiece';
import { registerLethalDamageGuard } from '../units/unitDamage';
import { addUnitTag, hasUnitTag, removeUnitTag, UnitTag } from '../units/unitTag';
import { areEnemies } from '../teams';
import { spawnUnit } from '../units/spawning/spawnUnit';
import { enemySpawnDefToSpawnDefinition } from '../units/spawning/adapters';
import { TERRAIN_PROPERTIES } from '../../terrain/TerrainType';
import { BOARD_LAST_STAND_FLEE_LEAD_SEC, type BoardBounds, type BoardCell, type BoardLastStandDef } from './boardTypes';
import { boundedBoardRules, buildBoardView, cellCentre, inBounds, unitCell } from './boardView';
import { chooseFleeMove } from './boardMoveChoice';
import { boardPieceSnapshot } from './boardPieceSnapshot';
import { activateBoardPiece, isBoardPieceMoving } from './boardPieceActivation';
import { placeBoardFormation } from './boardFormation';
import { spawnBoardLandingVfx, spawnBoardNotationVfx } from './boardPieceVfx';

/** Facing used for the formation when the piece has none yet: down the board. */
const DEFAULT_FORWARD = { dc: 0, dr: 1 } as const;

registerLethalDamageGuard((unit) => {
    const lastStand = boardPieceOptionsOf(unit)?.lastStand;
    const state = boardPieceStateOf(unit);
    if (!lastStand || !state) return false;
    if (state.lastStand?.stage === 'done') return false;
    if (!state.lastStand) {
        state.lastStand = { stage: 'start', movesLeft: 0, invulnerableUntilTickTime: null, addedInvincibleTag: false };
    }
    return true;
});

/** Walkable now (floor layer included); everywhere without terrain. */
function walkable(ctx: UnitComponentContext): (cell: BoardCell) => boolean {
    const terrain = ctx.engine.terrainManager;
    if (!terrain) return () => true;
    return (c) => {
        if (c.col < 0 || c.row < 0 || c.col >= terrain.grid.width || c.row >= terrain.grid.height) return false;
        return TERRAIN_PROPERTIES[terrain.getEffectiveTerrainType(c.col, c.row)].passable;
    };
}

/** Where pieces may stand: the board's squares when it has one, else any walkable cell. */
function squaresFor(bounds: BoardBounds | null, ctx: UnitComponentContext): (cell: BoardCell) => boolean {
    const isWalkable = walkable(ctx);
    return bounds ? (c) => inBounds(bounds, c) && isWalkable(c) : isWalkable;
}

/** Squares other board pieces are about to land on. */
function reservedSquares(mover: Unit, units: readonly Unit[]): BoardCell[] {
    const cells: BoardCell[] = [];
    for (const u of units) {
        if (u === mover || !u.isAlive()) continue;
        const s = boardPieceStateOf(u);
        if (s?.pending) cells.push(s.pending.plan.to);
        if (s?.activeMove) cells.push(s.activeMove.to);
    }
    return cells;
}

function flee(unit: Unit, state: BoardPieceState, def: BoardLastStandDef, ctx: UnitComponentContext): void {
    const snapshot = boardPieceSnapshot(unit);
    if (!snapshot) return;
    const threats = ctx.units.filter((u) => u.isAlive() && areEnemies(unit.teamId, u.teamId)).map(unitCell);
    const bounds = state.bounds;
    const view = buildBoardView({
        mover: unit,
        units: ctx.units,
        ...(bounds ? boundedBoardRules(bounds, 0, walkable(ctx)) : { isSquare: squaresFor(null, ctx) }),
        reserved: reservedSquares(unit, ctx.units),
    });
    const plan = chooseFleeMove(view, snapshot, threats);
    if (plan) activateBoardPiece(ctx.engine, unit, plan, def.fleeLeadSec ?? BOARD_LAST_STAND_FLEE_LEAD_SEC, bounds ?? undefined);
}

/** Spawn the formation round the piece. Returns the spawned units. */
export function spawnBoardReinforcements(unit: Unit, def: BoardLastStandDef, ctx: UnitComponentContext): Unit[] {
    const state = boardPieceStateOf(unit);
    if (!state) return [];
    const forward = state.forward ?? DEFAULT_FORWARD;
    const isSquare = squaresFor(state.bounds, ctx);
    const occupied = new Set<string>();
    for (const u of ctx.units) if (u.isAlive() && u !== unit) occupied.add(`${unitCell(u).col},${unitCell(u).row}`);
    for (const c of reservedSquares(unit, ctx.units)) occupied.add(`${c.col},${c.row}`);
    const cells = placeBoardFormation(unitCell(unit), forward, def.reinforcements, (c) => isSquare(c) && !occupied.has(`${c.col},${c.row}`));

    const spawned: Unit[] = [];
    def.reinforcements.forEach((slot, i) => {
        const cell = cells[i];
        if (!cell) return;
        const at = cellCentre(cell);
        const [piece] = spawnUnit(
            ctx.engine,
            { ...enemySpawnDefToSpawnDefinition(slot.spawn), teamId: unit.teamId, placement: { kind: 'fixedWorld', ...at } },
            'abilitySpawn',
        );
        if (!piece) return;
        const pieceState = boardPieceStateOf(piece);
        if (pieceState) {
            pieceState.directorId = state.directorId;
            pieceState.forward = { ...forward };
            pieceState.bounds = state.bounds ? { ...state.bounds } : null;
        }
        spawnBoardLandingVfx(ctx.engine, piece, at);
        spawned.push(piece);
    });
    return spawned;
}

function endInvulnerability(unit: Unit, state: BoardPieceState): void {
    const ls = state.lastStand;
    if (!ls) return;
    if (ls.addedInvincibleTag) removeUnitTag(unit, UnitTag.Invincible);
    ls.addedInvincibleTag = false;
    ls.invulnerableUntilTickTime = null;
}

/** Advance a piece's last stand by one tick. No-op for a piece without one under way. */
export function tickBoardLastStand(unit: Unit, ctx: UnitComponentContext): void {
    const state = boardPieceStateOf(unit);
    const def = boardPieceOptionsOf(unit)?.lastStand;
    const ls = state?.lastStand;
    if (!state || !def || !ls) return;
    if (!unit.isAlive()) return;
    const tickTime = ctx.engine.tickTime;

    if (ls.stage === 'start') {
        if (!hasUnitTag(unit, UnitTag.Invincible)) {
            addUnitTag(unit, UnitTag.Invincible);
            ls.addedInvincibleTag = true;
        }
        ls.invulnerableUntilTickTime = tickTime + Math.max(0, def.invulnerableSec);
        // A telegraphed move that has not started is dropped; one already playing finishes first.
        if (state.pending && !state.activeMove) state.pending = null;
        ls.movesLeft = Math.max(0, Math.floor(def.fleeMoves));
        ls.stage = 'flee';
        spawnBoardNotationVfx(ctx.engine, unit, 'Check!', true);
        ctx.eventBus.emit('board_piece_last_stand', { unitId: unit.id });
    }

    if (ls.stage === 'flee' && !isBoardPieceMoving(unit)) {
        if (ls.movesLeft > 0) {
            ls.movesLeft -= 1;
            flee(unit, state, def, ctx);
        } else {
            const spawned = spawnBoardReinforcements(unit, def, ctx);
            ls.stage = 'done';
            ctx.eventBus.emit('board_piece_reinforced', { unitId: unit.id, spawnedIds: spawned.map((u) => u.id) });
        }
    }

    if (ls.stage === 'done' && ls.invulnerableUntilTickTime != null && tickTime >= ls.invulnerableUntilTickTime) {
        endInvulnerability(unit, state);
    }
}
