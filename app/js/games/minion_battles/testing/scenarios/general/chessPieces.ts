/**
 * Chess pieces without a director: each piece's own `boardPiece` AI tree activates it on its cadence and plays a
 * chess move on the open map. A rook in line with the hero captures it (Board Move strikes for 4 damage); the other
 * pieces reposition toward the hero. Every piece ends each move on a cell centre.
 *
 * Harness notes: the hero waits (a far-future `wait` keeps the runner from treating a quiet battle as idle) and is
 * made very sturdy so repeated captures never end the scenario. The rook's first activation is pinned early so the
 * capture does not depend on its random start delay.
 */
import type { ScenarioDefinition } from '../../types';
import type { GameEngine } from '../../../game/GameEngine';
import type { Unit } from '../../../game/units/Unit';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { createUnitFromSpawnConfig } from '../../../game/units/index';
import { initializeAbilityRuntimeForUnit } from '../../../abilities/abilityUses';
import { CHESS_PIECE_TEMPLATES } from '../../../constants/enemyConstants';
import { CHESS_STRIKE_DAMAGE } from '../../../card_defs/18_enemy_chess/chessConstants';
import type { BoardMovesetId } from '../../../game/boardPieces/boardTypes';
import { boardPieceStateOf } from '../../../game/units/components/boardPiece';
import { isBoardPieceBusy } from '../../../game/boardPieces/boardPieceActivation';
import { buildTinyBattleEngine, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../harness/buildTinyBattleEngine';
import '../../../abilities/AbilityRegistry';

const P1 = TINY_BATTLE_PLAYER_ID;
const TPS = 60;
const cell = (n: number): number => n * CELL_SIZE + CELL_SIZE / 2;

interface ChessRun {
    hero: Unit;
    rook: Unit;
    pieces: Unit[];
    rookStrike: number | null;
    movedIds: Set<string>;
    offCentre: string[];
}
const runs = new WeakMap<GameEngine, ChessRun>();

function spawnPiece(engine: GameEngine, moveset: BoardMovesetId, col: number, row: number): Unit {
    const t = CHESS_PIECE_TEMPLATES[moveset];
    const unit = createUnitFromSpawnConfig(
        {
            id: `chess_${moveset}_${col}_${row}`,
            characterId: t.characterId,
            name: t.name,
            x: cell(col),
            y: cell(row),
            teamId: 'enemy',
            ownerId: 'ai',
            abilities: t.abilities,
            unitAITreeId: t.unitAITreeId,
        },
        engine.eventBus,
    );
    initializeAbilityRuntimeForUnit(unit);
    engine.addUnit(unit, 'initialGameSpawn');
    return unit;
}

function isOnCellCentre(u: Unit): boolean {
    const half = CELL_SIZE / 2;
    const dx = ((u.x - half) % CELL_SIZE + CELL_SIZE) % CELL_SIZE;
    const dy = ((u.y - half) % CELL_SIZE + CELL_SIZE) % CELL_SIZE;
    const near = (d: number) => d < 0.5 || d > CELL_SIZE - 0.5;
    return near(dx) && near(dy);
}

export const chessPiecesFallbackScenario: ScenarioDefinition = {
    id: 'chess_pieces_fallback_ai',
    title: 'Chess pieces (no director): each piece moves on its own cadence; a rook in line captures the hero for 4',
    category: 'general',
    generalSection: 'Enemies',
    maxDurationMs: 12000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 20, gridH: 12, localPlayerId: P1, grass: true });
        engine.enemyScalingPlayerCount = 1;
        const hero = spawnTinyPlayerUnit(engine, { playerId: P1, x: cell(10), y: cell(7), abilities: [] });
        hero.maxHp = hero.hp = 9999;

        const rook = spawnPiece(engine, 'rook', 10, 1);
        const pieces = [
            rook,
            spawnPiece(engine, 'knight', 4, 3),
            spawnPiece(engine, 'bishop', 16, 2),
            spawnPiece(engine, 'pawn', 6, 10),
            spawnPiece(engine, 'king', 15, 10),
        ];
        // The rook plays first (0.5 s in, then its 1 s telegraph); the rest keep their jittered start.
        boardPieceStateOf(rook)!.nextSoloAt = 0.5;

        const run: ChessRun = { hero, rook, pieces, rookStrike: null, movedIds: new Set(), offCentre: [] };
        engine.eventBus.on('damage_taken', (e) => {
            if (e.unitId === hero.id && e.sourceUnitId === rook.id && run.rookStrike === null) {
                run.rookStrike = e.incomingDamage ?? e.amount;
            }
        });
        engine.eventBus.on('board_piece_moved', (e) => run.movedIds.add(e.unitId));
        runs.set(engine, run);
        engine.state.orderMgr.queueOrder(Math.round(11 * TPS), { unitId: hero.id, abilityId: 'wait', targets: [] });
        return engine;
    },
    getInitialOrders: (engine) => [{ unitId: engine.getLocalPlayerUnit()!.id, abilityId: 'wait', targets: [] }],
    assertPass(engine) {
        const run = runs.get(engine)!;
        for (const p of run.pieces) {
            if (p.isAlive() && !isBoardPieceBusy(p) && !isOnCellCentre(p) && !run.offCentre.includes(p.id)) {
                run.offCentre.push(p.id);
            }
        }
        const othersMoved = [...run.movedIds].filter((id) => id !== run.rook.id).length;
        return (
            run.rookStrike === CHESS_STRIKE_DAMAGE &&
            othersMoved >= 2 &&
            run.offCentre.length === 0
        );
    },
    failureMessage(engine) {
        const run = runs.get(engine);
        if (!run) return 'no run';
        return `rookStrike=${run.rookStrike} moved=[${[...run.movedIds].join(', ')}] offCentre=[${run.offCentre.join(', ')}]`;
    },
};
