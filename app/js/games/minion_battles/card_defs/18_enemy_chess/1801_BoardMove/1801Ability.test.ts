/**
 * Board Move (1801) on a tiny engine: a Structure-tagged rook piece plays its `activeMove`. A capture lands on the
 * struck square, deals 4 and knocks the hero back along the move; a strike from the board's edge hits a hero it does
 * not land on; a quiet move hits nothing. Time is stopped (the piece exempt) for the whole move and resumes after.
 * Also driven end to end through `activateBoardPiece` and the `boardPiece` component tick.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { getAbility } from '../../../abilities/AbilityRegistry';
import { grantAbilityUses } from '../../../abilities/abilityUses';
import { initializeAbilityRuntimeForUnit } from '../../../abilities/abilityUses';
import { executeUnitAbility } from '../../../game/units/unitAbilityLifecycle';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';
import { createTargetDummyAtWorld } from '../../../testing/fixtures/targetDummies';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import { addUnitTag, UnitTag } from '../../../game/units/unitTag';
import { attachComponent, componentSpec } from '../../../game/units/components/unitComponent';
import { BOARD_PIECE_COMPONENT, boardPieceStateOf } from '../../../game/units/components/boardPiece';
import { boardMoveTargets } from '../../../game/boardPieces/boardPieceHooks';
import { activateBoardPiece } from '../../../game/boardPieces/boardPieceActivation';
import { cellCentre } from '../../../game/boardPieces/boardView';
import type { BoardCell, BoardMovePlan } from '../../../game/boardPieces/boardTypes';
import type { GameEngine } from '../../../game/GameEngine';
import type { Unit } from '../../../game/units/Unit';
import type { TimeStop } from '../../../game/time/TimeManager';
import { CARD_DEF_MAP } from '../../index';
import { BOARD_MOVE_ABILITY_ID, BOARD_MOVE_TOTAL_SEC, CHESS_STRIKE_DAMAGE } from '../chessConstants';
import { readBoardMovePayload } from './1801Ability';

const ROW = 5;
const cell = (col: number, row = ROW): BoardCell => ({ col, row });

let engine: GameEngine | null = null;

function scene(heroCol: number): { engine: GameEngine; piece: Unit; hero: Unit } {
    const eng = buildTinyBattleEngine({ gridW: 14, gridH: 10, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
    engine = eng;
    const start = cellCentre(cell(2));
    const piece = createTargetDummyAtWorld(eng, start.x, start.y, { id: 'rook' });
    addUnitTag(piece, UnitTag.Structure);
    attachComponent(piece, componentSpec(BOARD_PIECE_COMPONENT, { moveset: 'rook', moveAbilityId: BOARD_MOVE_ABILITY_ID }));
    initializeAbilityRuntimeForUnit(piece);
    eng.addUnit(piece, 'initialGameSpawn');
    const at = cellCentre(cell(heroCol));
    const hero = spawnTinyPlayerUnit(eng, { playerId: TINY_BATTLE_PLAYER_ID, x: at.x, y: at.y, abilities: [] });
    return { engine: eng, piece, hero };
}

function tick(eng: GameEngine, n: number): void {
    for (let i = 0; i < n; i++) {
        resolveParallelOrderPause(eng);
        eng.stepSimulationFixedTicks(1);
    }
}

const stopsOf = (eng: GameEngine): TimeStop[] => (eng.state.timeManager as unknown as { timeStops: TimeStop[] }).timeStops;

/** Cast Board Move the way the `boardPiece` tick does: `activeMove` set, one use granted, the plan's targets. */
function play(eng: GameEngine, piece: Unit, plan: BoardMovePlan): void {
    boardPieceStateOf(piece)!.activeMove = plan;
    const ability = getAbility(BOARD_MOVE_ABILITY_ID)!;
    grantAbilityUses(piece, ability.id, 1);
    executeUnitAbility(piece, ability, boardMoveTargets(plan), eng);
}

/** Ticks covering the whole cast (plus hit pauses). */
const CAST_TICKS = Math.ceil(BOARD_MOVE_TOTAL_SEC * 60) + 8;

afterEach(() => {
    engine?.destroy();
    engine = null;
});

describe('Board Move (1801)', () => {
    it('is registered, and AI choice never picks it', () => {
        const ability = getAbility(BOARD_MOVE_ABILITY_ID);
        expect(ability).toBeDefined();
        expect(CARD_DEF_MAP.get(BOARD_MOVE_ABILITY_ID)).toBeDefined();
        expect(ability!.aiSettings?.canUse?.({} as Unit, {} as never)).toBe(false);
    });

    it('captures: lands on the struck square, deals 4, knocks the hero back along the move, with time stopped', () => {
        const { engine: eng, piece, hero } = scene(6);
        const hp = hero.hp;
        const heroStart = { x: hero.x, y: hero.y };
        const plan: BoardMovePlan = {
            from: cell(2),
            to: cell(6),
            strike: cell(6),
            path: [cell(3), cell(4), cell(5), cell(6)],
            notation: 'Rxg4',
        };
        play(eng, piece, plan);
        expect(readBoardMovePayload(piece.activeAbilities[0])).toEqual({ plan, travel: 'slide' });

        tick(eng, 15);
        // Lifted: its notation rose over it, in the capture style.
        expect(eng.effects.some((e) => e.effectType === 'BoardNotation' && (e.effectData as { capture: boolean }).capture)).toBe(true);
        const stops = stopsOf(eng);
        expect(stops).toHaveLength(1);
        expect(stops[0]!.exemptActorIds).toEqual([piece.id]);
        const worldAt = eng.gameTime;
        const heroClock = hero.localTime;
        tick(eng, 5);
        expect(eng.gameTime).toBe(worldAt);
        expect(hero.localTime).toBe(heroClock);

        tick(eng, CAST_TICKS - 20);
        const landing = cellCentre(cell(6));
        expect({ x: piece.x, y: piece.y }).toEqual(landing);
        expect(piece.activeAbilities).toHaveLength(0);
        expect(stopsOf(eng)).toHaveLength(0);
        expect(hero.hp).toBe(hp - CHESS_STRIKE_DAMAGE);

        // Time runs again: the stored knockback carries the hero on along the move (+x).
        const worldAfter = eng.gameTime;
        tick(eng, 60);
        expect(eng.gameTime).toBeGreaterThan(worldAfter);
        expect(hero.x).toBeGreaterThan(heroStart.x + 10);
        expect({ x: piece.x, y: piece.y }).toEqual(landing);
    });

    it('strikes a hero just off its landing square from the square before it', () => {
        const { engine: eng, piece, hero } = scene(6);
        const hp = hero.hp;
        play(eng, piece, { from: cell(2), to: cell(5), strike: cell(6), path: [cell(3), cell(4), cell(5)], notation: '' });
        tick(eng, CAST_TICKS);
        expect({ x: piece.x, y: piece.y }).toEqual(cellCentre(cell(5)));
        expect(hero.hp).toBe(hp - CHESS_STRIKE_DAMAGE);
        tick(eng, 60);
        expect(hero.x).toBeGreaterThan(cellCentre(cell(6)).x + 10);
    });

    it('a quiet move hits nothing', () => {
        const { engine: eng, piece, hero } = scene(9);
        const hp = hero.hp;
        const heroStart = { x: hero.x, y: hero.y };
        play(eng, piece, { from: cell(2), to: cell(4), path: [cell(3), cell(4)], notation: 'Re4' });
        tick(eng, CAST_TICKS + 30);
        expect({ x: piece.x, y: piece.y }).toEqual(cellCentre(cell(4)));
        expect(hero.hp).toBe(hp);
        expect({ x: hero.x, y: hero.y }).toEqual(heroStart);
        expect(stopsOf(eng)).toHaveLength(0);
    });

    it('plays an activated move through the boardPiece component', () => {
        const { engine: eng, piece, hero } = scene(6);
        const hp = hero.hp;
        const plan: BoardMovePlan = {
            from: cell(2),
            to: cell(6),
            strike: cell(6),
            path: [cell(3), cell(4), cell(5), cell(6)],
            notation: '',
        };
        expect(activateBoardPiece(eng, piece, plan, 0.25)).toBe(true);
        // The telegraph runs on world time (holds through another piece's Time Stop): path squares and a red strike.
        const glows = eng.effects.filter((e) => e.effectType === 'BoardSquareGlow');
        expect(glows.every((e) => e.timeDomain === 'world')).toBe(true);
        expect(glows.map((e) => (e.effectData as { style: string }).style).sort()).toEqual(['path', 'path', 'path', 'strike', 'wake']);
        tick(eng, Math.ceil(0.25 * 60) + CAST_TICKS + 5);
        expect({ x: piece.x, y: piece.y }).toEqual(cellCentre(cell(6)));
        expect(hero.hp).toBe(hp - CHESS_STRIKE_DAMAGE);
        expect(boardPieceStateOf(piece)!.activeMove).toBeNull();
        expect(boardPieceStateOf(piece)!.pending).toBeNull();
    });
});
