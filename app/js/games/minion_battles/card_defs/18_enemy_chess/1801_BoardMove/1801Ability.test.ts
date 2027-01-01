/**
 * Board Move (1801) on a tiny engine: a Structure-tagged rook piece plays its `activeMove`. A capture lands on the
 * struck square, deals 4 and knocks the hero back along the move; a strike from the board's edge hits a hero it does
 * not land on; a quiet move hits nothing. The battle runs on while a piece moves, so a
 * hero can step off the square in time, and two pieces under way never land on one square.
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

    it('captures: lands on the struck square, deals 4, knocks the hero back along the move, while the battle runs on', () => {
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
        expect(eng.effects.some((e) => e.effectType === 'Shout' && (e.effectData as { emphasis: boolean }).emphasis)).toBe(true);
        const worldAt = eng.gameTime;
        const heroClock = hero.localTime;
        tick(eng, 5);
        expect(eng.gameTime).toBeCloseTo(worldAt + 5 / 60);
        expect(hero.localTime).toBeCloseTo(heroClock + 5 / 60);

        tick(eng, CAST_TICKS - 20);
        const landing = cellCentre(cell(6));
        expect({ x: piece.x, y: piece.y }).toEqual(landing);
        expect(piece.activeAbilities).toHaveLength(0);
        expect(hero.hp).toBe(hp - CHESS_STRIKE_DAMAGE);

        // The knockback carries the hero on along the move (+x).
        tick(eng, 60);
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
    });

    it('misses a hero who leaves the square while it is on its way', () => {
        const { engine: eng, piece, hero } = scene(6);
        const hp = hero.hp;
        const path = [cell(3), cell(4), cell(5), cell(6)];
        play(eng, piece, { from: cell(2), to: cell(6), strike: cell(6), path, notation: '' });
        tick(eng, 15);
        hero.y = cellCentre(cell(6, ROW + 2)).y;
        tick(eng, CAST_TICKS);
        expect({ x: piece.x, y: piece.y }).toEqual(cellCentre(cell(6)));
        expect(hero.hp).toBe(hp);
    });

    it('stops short of the square another piece is on its way to', () => {
        const { engine: eng, piece } = scene(12);
        const start = cellCentre(cell(6, 1));
        const other = createTargetDummyAtWorld(eng, start.x, start.y, { id: 'other_rook' });
        addUnitTag(other, UnitTag.Structure);
        attachComponent(other, componentSpec(BOARD_PIECE_COMPONENT, { moveset: 'rook', moveAbilityId: BOARD_MOVE_ABILITY_ID }));
        initializeAbilityRuntimeForUnit(other);
        eng.addUnit(other, 'initialGameSpawn');
        const down = [cell(6, 2), cell(6, 3), cell(6, 4), cell(6)];
        activateBoardPiece(eng, other, { from: cell(6, 1), to: cell(6), path: down, notation: '' }, 0);
        // Due while the other is still in its lift, squares away.
        activateBoardPiece(eng, piece, { from: cell(2), to: cell(6), path: [cell(3), cell(4), cell(5), cell(6)], notation: '' }, 0.1);
        tick(eng, CAST_TICKS + 15);
        expect({ x: other.x, y: other.y }).toEqual(cellCentre(cell(6)));
        expect({ x: piece.x, y: piece.y }).toEqual(cellCentre(cell(5)));
    });

    it('keeps the struck square marked from the warning until the piece lands', () => {
        const { engine: eng, piece, hero } = scene(6);
        const hp = hero.hp;
        const path = [cell(3), cell(4), cell(5), cell(6)];
        activateBoardPiece(eng, piece, { from: cell(2), to: cell(6), strike: cell(6), path, notation: '' }, 0.25);
        const at = cellCentre(cell(6));
        const isMarked = (): boolean =>
            eng.effects.some((e) => e.active && e.x === at.x && e.y === at.y && (e.effectData as { style?: string }).style === 'strike');
        // Effects age in render frames, one per tick here.
        const frame = (): void => {
            tick(eng, 1);
            eng.doRenderTick(1 / 60);
        };
        let ticks = 0;
        while (hero.hp === hp && ticks < 120) {
            expect(isMarked(), `tick ${ticks}`).toBe(true);
            frame();
            ticks += 1;
        }
        expect(hero.hp).toBe(hp - CHESS_STRIKE_DAMAGE);
        for (let i = 0; i < 6; i++) frame();
        expect(isMarked()).toBe(false);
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
        // The telegraph runs on world time: path squares and a red strike.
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
