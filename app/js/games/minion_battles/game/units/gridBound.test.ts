/**
 * Grid-bound units on a tiny engine: pushes in whole squares, bumps, claimed squares, falls onto free squares, and
 * what being pushed or stunned does to a board piece's own moves.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { applyDirectionalKnockback, knockbackCtxFromEngine, tryApplyPullByTier } from '../../crowdControl/knockbackKeywords';
import { tryApplyHardCcStun } from '../../crowdControl/tryApplyHardCcStun';
import { tryApplyLift } from '../../crowdControl/tryApplyLift';
import { initializeAbilityRuntimeForUnit } from '../../abilities/abilityUses';
import { buildTinyBattleEngine, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../testing/harness/buildTinyBattleEngine';
import { createTargetDummyAtWorld } from '../../testing/fixtures/targetDummies';
import { resolveParallelOrderPause } from '../../testing/runner/SimulationRunner';
import { BOARD_MOVE_ABILITY_ID } from '../../card_defs/18_enemy_chess/chessConstants';
import { activateBoardPiece, isBoardPieceBusy } from '../boardPieces/boardPieceActivation';
import type { BoardMovePlan } from '../boardPieces/boardTypes';
import type { GameEngine } from '../GameEngine';
import { BOARD_PIECE_COMPONENT, boardPieceStateOf } from './components/boardPiece';
import { attachComponent, componentSpec } from './components/unitComponent';
import { cellOf, centreOfCell, GRID_BUMP_DAMAGE } from './gridBound';
import { beginHoverLift, cancelHoverFlight, launchHoverFlight } from './hoverFlight';
import { Unit } from './Unit';
import { applyNudgeToUnit } from './unitNudge';
import { addUnitTag, UnitTag } from './unitTag';
import '../../card_defs';

const ROW = 5;
const EAST = { x: 1, y: 0 };
const at = (col: number, row = ROW) => centreOfCell({ col, row });
const cell = (col: number, row = ROW) => ({ col, row });

let engine: GameEngine;

/** A hero in the corner (out of the way unless placed), on open grass. */
function start(heroCol = 1, heroRow = 8): Unit {
    engine = buildTinyBattleEngine({ gridW: 16, gridH: 10, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
    return spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, ...at(heroCol, heroRow), abilities: [] });
}

function piece(id: string, col: number, row = ROW): Unit {
    const { x, y } = at(col, row);
    const unit = createTargetDummyAtWorld(engine, x, y, { id });
    addUnitTag(unit, UnitTag.GridBound);
    attachComponent(unit, componentSpec(BOARD_PIECE_COMPONENT, { moveset: 'rook', moveAbilityId: BOARD_MOVE_ABILITY_ID }));
    initializeAbilityRuntimeForUnit(unit);
    engine.addUnit(unit, 'initialGameSpawn');
    return unit;
}

function tick(n: number): void {
    for (let i = 0; i < n; i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
    }
}

const SETTLED = 90;
const source = (hero: Unit) => ({ unitId: hero.id, abilityId: 'test_push' });
function push(hero: Unit, unit: Unit, tier: number, dir = EAST) {
    return applyDirectionalKnockback(unit, tier, dir, source(hero), knockbackCtxFromEngine(engine));
}
const standsOn = (unit: Unit) => ({ x: unit.x, y: unit.y });

function fling(hero: Unit, unit: Unit, dir: { x: number; y: number }, distance = 200): void {
    beginHoverLift(unit, {
        hoverHeight: 14,
        liftDuration: 0.1,
        fallDuration: 0.12,
        collisionRadius: unit.radius,
        collisionGrace: 10,
        source: { unitId: hero.id, abilityId: '0902' },
        casterTeamId: hero.teamId,
    });
    launchHoverFlight(unit, dir, 270, distance);
}

const quietMove = (fromCol: number, toCol: number): BoardMovePlan => ({
    from: cell(fromCol),
    to: cell(toCol),
    path: Array.from({ length: toCol - fromCol }, (_, i) => cell(fromCol + 1 + i)),
    notation: '',
});

afterEach(() => engine.destroy());

describe('a push on a grid-bound unit', () => {
    it.each([
        [1, 0],
        [2, 1],
        [3, 2],
        [4, 2],
    ])('knockback %i moves it %i whole squares', (tier, squares) => {
        const hero = start();
        const pawn = piece('pawn', 5);
        push(hero, pawn, tier);
        tick(SETTLED);
        expect(standsOn(pawn)).toEqual(at(5 + squares));
        expect(pawn.knockback).toBeNull();
    });

    it('snaps to one of 8 directions', () => {
        const hero = start();
        const pawn = piece('pawn', 5);
        push(hero, pawn, 2, { x: 0.8, y: -0.6 });
        tick(SETTLED);
        expect(standsOn(pawn)).toEqual(at(6, ROW - 1));
    });

    it('stops before the piece in its way, and both take the bump', () => {
        const hero = start();
        const a = piece('a', 5);
        const b = piece('b', 7);
        const [hpA, hpB] = [a.hp, b.hp];
        push(hero, a, 3);
        tick(SETTLED);
        expect(standsOn(a)).toEqual(at(6));
        expect(standsOn(b)).toEqual(at(7));
        expect([hpA - a.hp, hpB - b.hp]).toEqual([GRID_BUMP_DAMAGE, GRID_BUMP_DAMAGE]);
    });

    it('stops before a hero, whom a push from their own side does not hurt', () => {
        const hero = start(6);
        hero.y = at(6).y;
        const pawn = piece('pawn', 5);
        const [hp, heroHp] = [pawn.hp, hero.hp];
        // Somebody else of the party pushed it.
        applyDirectionalKnockback(pawn, 2, EAST, { unitId: 'ally', abilityId: 'x' }, knockbackCtxFromEngine(engine));
        const ally = createTargetDummyAtWorld(engine, at(1, 1).x, at(1, 1).y, { id: 'ally' });
        ally.teamId = 'player';
        engine.addUnit(ally, 'initialGameSpawn');
        tick(SETTLED);
        expect(standsOn(pawn)).toEqual(at(5));
        expect(pawn.hp).toBe(hp - GRID_BUMP_DAMAGE);
        expect(hero.hp).toBe(heroHp);
    });

    it('stops at the edge of its board and takes the bump', () => {
        const hero = start();
        const pawn = piece('pawn', 5);
        boardPieceStateOf(pawn)!.bounds = { col: 2, row: 2, files: 5, ranks: 5 };
        const hp = pawn.hp;
        push(hero, pawn, 4);
        tick(SETTLED);
        expect(standsOn(pawn)).toEqual(at(6));
        expect(pawn.hp).toBe(hp - GRID_BUMP_DAMAGE);
    });

    it('never ends two pieces pushed at once on one square', () => {
        const hero = start();
        const a = piece('a', 5);
        const b = piece('b', 7);
        push(hero, a, 2);
        push(hero, b, 2, { x: -1, y: 0 });
        tick(SETTLED);
        expect(standsOn(a)).toEqual(at(6));
        expect(standsOn(b)).toEqual(at(7));
    });

    it('pulls it up against the puller without a bump', () => {
        const hero = start(6);
        hero.y = at(6).y;
        const pawn = piece('pawn', 8);
        const hp = pawn.hp;
        tryApplyPullByTier(pawn, 4, source(hero), at(6), knockbackCtxFromEngine(engine));
        tick(SETTLED);
        expect(standsOn(pawn)).toEqual(at(7));
        expect(pawn.hp).toBe(hp);
    });

    it('ignores nudges', () => {
        start();
        const pawn = piece('pawn', 5);
        expect(applyNudgeToUnit(pawn, { x: 20, y: 0 }, 0.2, engine.gameTime)).toBe(false);
    });

    it('goes on after a checkpoint in the middle of it', () => {
        const hero = start();
        const pawn = piece('pawn', 5);
        push(hero, pawn, 3);
        tick(10);
        expect(pawn.knockback?.gridPush).toBeDefined();
        const restored = Unit.fromJSON(JSON.parse(JSON.stringify(pawn.toJSON())), engine.eventBus);
        expect(restored.knockback).toEqual(pawn.knockback);
    });
});

describe('a grid-bound unit in the air', () => {
    it('comes down on the free square nearest to the end of its flight', () => {
        const hero = start();
        const pawn = piece('pawn', 3);
        const other = piece('other', 8);
        const hp = other.hp;
        fling(hero, pawn, EAST);
        tick(SETTLED);
        expect(pawn.hoverFlight).toBeNull();
        expect(standsOn(pawn)).toEqual(centreOfCell(cellOf(pawn)));
        expect(cellOf(pawn)).not.toEqual(cellOf(other));
        expect(Math.hypot(pawn.x - at(8).x, pawn.y - at(8).y)).toBeLessThanOrEqual(60);
        expect(other.hp).toBeLessThan(hp);
    });

    it('is stopped by the edge of its board, hurt and stunned', () => {
        const hero = start();
        const pawn = piece('pawn', 4);
        boardPieceStateOf(pawn)!.bounds = { col: 2, row: 2, files: 5, ranks: 5 };
        const hp = pawn.hp;
        fling(hero, pawn, EAST);
        let wasStunned = false;
        for (let i = 0; i < SETTLED; i++) {
            tick(1);
            expect(cellOf(pawn).col).toBeLessThanOrEqual(6);
            wasStunned ||= pawn.hasBuff('stunned');
        }
        expect(standsOn(pawn)).toEqual(at(6));
        expect(pawn.hp).toBeLessThan(hp);
        expect(wasStunned).toBe(true);
    });

    it('goes back onto its square when it is dropped', () => {
        const hero = start();
        const pawn = piece('pawn', 4);
        beginHoverLift(pawn, {
            hoverHeight: 14, liftDuration: 0.2, fallDuration: 0.12, collisionRadius: 10, collisionGrace: 0,
            source: source(hero), casterTeamId: hero.teamId,
        });
        tick(5);
        cancelHoverFlight(pawn);
        tick(20);
        expect(standsOn(pawn)).toEqual(at(4));
        expect(pawn.hoverFlight).toBeNull();
    });

    it('lands a lift that carries it on a free square', () => {
        const hero = start();
        const pawn = piece('pawn', 4);
        piece('other', 7);
        tryApplyLift(
            pawn, 0.5,
            { slamDamage: 1, sourceAbilityId: '0903', horizontalTarget: { x: at(7).x + 5, y: at(7).y } },
            source(hero), knockbackCtxFromEngine(engine),
        );
        tick(SETTLED);
        expect(standsOn(pawn)).toEqual(at(8));
    });
});

describe('a held board piece', () => {
    const marks = (unit: Unit) => engine.effects.filter((e) => e.active && e.effectData.announcedBy === unit.id);

    it.each([
        ['a stun', (hero: Unit, rook: Unit) => void (hero && tryApplyHardCcStun(rook, 1, knockbackCtxFromEngine(engine)))],
        ['a push', (hero: Unit, rook: Unit) => void push(hero, rook, 2, { x: 0, y: -1 })],
        ['a push into something solid', (hero: Unit, rook: Unit) => {
            piece('behind', 3, ROW - 1);
            push(hero, rook, 2, { x: 0, y: -1 });
        }],
    ])('loses the move it was showing to %s, marks and all', (_name, hold) => {
        const hero = start();
        const rook = piece('rook', 3);
        activateBoardPiece(engine, rook, quietMove(3, 7), 0.3);
        tick(2);
        expect(marks(rook).length).toBeGreaterThan(0);
        hold(hero, rook);
        tick(2);
        expect(boardPieceStateOf(rook)!.pending).toBeNull();
        expect(marks(rook)).toEqual([]);
        tick(SETTLED);
        expect(rook.x).toBe(at(3).x);
    });

    it('keeps its move through a shove that only shakes it', () => {
        const hero = start();
        const rook = piece('rook', 3);
        activateBoardPiece(engine, rook, quietMove(3, 7), 0.3);
        tick(2);
        push(hero, rook, 1);
        tick(SETTLED);
        expect(standsOn(rook)).toEqual(at(7));
    });

    it('is not picked while it is stunned, and can move again afterwards', () => {
        start();
        const rook = piece('rook', 3);
        tryApplyHardCcStun(rook, 0.5, knockbackCtxFromEngine(engine));
        expect(isBoardPieceBusy(rook)).toBe(true);
        expect(activateBoardPiece(engine, rook, quietMove(3, 7), 0.3)).toBe(false);
        tick(60);
        expect(isBoardPieceBusy(rook)).toBe(false);
        expect(activateBoardPiece(engine, rook, quietMove(3, 7), 0.3)).toBe(true);
    });

    it('stands on a square of its own when it is stunned in the middle of a move', () => {
        start();
        const rook = piece('rook', 3);
        activateBoardPiece(engine, rook, quietMove(3, 9), 0);
        tick(5);
        // Somebody took the square it left.
        const other = piece('other', 3);
        tryApplyHardCcStun(rook, 1, knockbackCtxFromEngine(engine));
        tick(3);
        expect(standsOn(rook)).toEqual(centreOfCell(cellOf(rook)));
        expect(cellOf(rook)).not.toEqual(cellOf(other));
        expect(boardPieceStateOf(rook)!.activeMove).toBeNull();
    });
});
