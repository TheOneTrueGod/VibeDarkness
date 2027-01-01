/**
 * The King's Court on its real map, with heroes who only ever walk: the lights carry the mission from the throne to the
 * gate, whoever is playing and however well, once somebody has turned the winches.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import '../../../abilities/AbilityRegistry';
import { ROCKS_KIT } from '../../../card_defs/19_enemy_jailor/jailorFightHarness';
import {
    KING_BOARD_DARK_VARIABLE,
    KING_CHARACTER_ID,
    KING_LIGHTS_OUT_VARIABLE,
    KING_ROOM_VARIABLE,
    KING_ROOMS_ONE,
    KING_THRONE_DARK_VARIABLE,
} from '../../../card_defs/21_enemy_king/kingConstants';
import { findNightfallState, listNightfallLights } from '../../../game/arenas/nightfallView';
import { getBattleVariable, setBattleVariable } from '../../../game/battleVariables';
import { cellCentre } from '../../../game/boardPieces/boardView';
import type { GameEngine } from '../../../game/GameEngine';
import { isBoardPiece } from '../../../game/units/components/boardPiece';
import { listTornShadows } from '../../../game/tornShadows/tornShadowOps';
import type { Unit } from '../../../game/units/Unit';
import { buildPlayerPixelMove, type GridCell } from '../../../terrain/playerMovePath';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { THE_KINGS_COURT } from './016_the_kings_court';
import {
    KING_BOARD,
    KING_BOARD_CRYSTALS,
    KING_BOARD_ENTERED_VARIABLE,
    KING_COURT_EXIT,
    KING_DOOR,
    KING_DOOR_ID,
    KING_DOOR_OPEN_VARIABLE,
    KING_GATE_ID,
    KING_THRONE_CRYSTALS,
    KING_WAITS_FOR_PARTY_SEC,
    KING_WINCHES,
} from './castle/kingLayout';
import { gateOpenness, startMission } from './castle/prisonMissionHarness';

const SEED = 7;
/** More than anything here can take from somebody who never dodges. */
const SPARE_HEALTH = 100_000;
/** A hero keeps this far ahead of the dark, as long as there is floor. */
const AHEAD_PX = 4 * CELL_SIZE;
const MOST_SECONDS = 240;
const PIECE_LASTS_SECONDS = 3;
const RUN_TIMEOUT_MS = 60_000;
/** Longer than a winch takes. */
const WINCH_SECONDS = 8;
/** From the last light to the gate standing open. */
const GATE_SECONDS = 2;

const isSet = (engine: GameEngine, variable: string): boolean => getBattleVariable(engine, variable) >= 1;
const heroesOf = (engine: GameEngine): Unit[] => engine.units.filter((u) => u.isPlayerControlled());
const kingOf = (engine: GameEngine): Unit => engine.units.find((u) => u.characterId === KING_CHARACTER_ID)!;
const livingPieces = (engine: GameEngine): Unit[] => engine.units.filter((u) => isBoardPiece(u) && u.isAlive());

function start(heroes = 1, realTime = false): GameEngine {
    const engine = startMission(THE_KINGS_COURT, Array.from({ length: heroes }, () => ROCKS_KIT), SEED, realTime);
    for (const hero of heroesOf(engine)) {
        hero.maxHp += SPARE_HEALTH;
        hero.hp += SPARE_HEALTH;
    }
    return engine;
}

/** One tick. Every hero the battle waits for walks to where `goal` says, or stands still without one. */
function tick(engine: GameEngine, goal?: (hero: Unit) => { x: number; y: number }): void {
    for (const { unitId } of engine.waitingForOrders?.waiters ?? []) {
        const hero = engine.getUnit(unitId)!;
        const move = goal && hero.canAct() ? buildPlayerPixelMove(engine.terrainManager!, hero.x, hero.y, goal(hero)) : null;
        engine.state.orderMgr.applyOrder({
            unitId,
            abilityId: 'wait',
            targets: [],
            endTurn: true,
            abilityMode: 'short',
            ...(move && move.path.length > 0
                ? { movePath: move.path, ...(move.targetPixel ? { moveTargetPixel: move.targetPixel } : {}) }
                : {}),
        });
    }
    if (engine.waitingForOrders) engine.tryResumeParallel();
    engine.stepSimulationFixedTicks(1);
}

function wait(engine: GameEngine, seconds: number): void {
    const until = engine.gameTime + seconds;
    while (engine.gameTime < until) tick(engine);
}

/** To the end of his first words: the battle waits for them. */
function hearHimOut(engine: GameEngine): void {
    while (!engine.isSceneActive && engine.gameTime < 1) tick(engine);
    expect(engine.isSceneActive).toBe(true);
    // The battle clock stands still meanwhile, and the scene has a longest length of its own.
    while (engine.isSceneActive) tick(engine);
}

/** Keeps a hero on this cell, whatever pushes them. */
function hold(engine: GameEngine, hero: Unit, cell: GridCell, seconds: number): void {
    const until = engine.gameTime + seconds;
    while (engine.gameTime < until) {
        Object.assign(hero, cellCentre(cell));
        tick(engine);
    }
}

const isTurned = (engine: GameEngine, { groupId }: { groupId: string }): boolean =>
    engine.specialTiles.some((t) => t.groupId === groupId && !t.dormant);

/** Their own shadow comes first: he does not go on while one is loose. Otherwise `southward`. */
function shadowThenSouth(engine: GameEngine, hero: Unit): { x: number; y: number } {
    const own = listTornShadows(engine).find(({ state }) => state.ownerId === hero.id);
    return own ? { x: own.unit.x, y: own.unit.y } : southward(engine);
}

/** Both winches, without lighting a crystal; then down the middle as the lights go, and out through the gate. */
function southward(engine: GameEngine): { x: number; y: number } {
    const winch = Object.values(KING_WINCHES).find((w) => !isTurned(engine, w));
    if (winch) return cellCentre(winch.cell);
    if (!isSet(engine, KING_THRONE_DARK_VARIABLE)) return cellCentre({ col: 10, row: KING_DOOR.row - 1 });
    const x = (KING_COURT_EXIT.col + KING_COURT_EXIT.cols / 2) * CELL_SIZE;
    if (isSet(engine, KING_BOARD_DARK_VARIABLE)) return { x, y: (KING_COURT_EXIT.row + 1.5) * CELL_SIZE };
    const lastRow = (KING_BOARD.row + KING_BOARD.ranks - 1.5) * CELL_SIZE;
    return { x, y: Math.min(lastRow, findNightfallState(engine)!.edgePx + AHEAD_PX) };
}

describe("The King's Court, for a hero who only walks", () => {
    /** When something happened, in world seconds. */
    const seen = {
        died: [] as GridCell[],
        gateMovedWithLightsOut: null as number | null,
        lightsOutAtTheBoard: null as number | null,
        pieces: new Map<string, number>(),
        boardDarkAt: NaN,
        kingHurt: false,
        mostPieces: 0,
    };
    let engine: GameEngine;

    beforeAll(() => {
        engine = start();
        while (engine.gameTime < MOST_SECONDS && !engine.state.levelEventManager.isTerminal) {
            tick(engine, (hero) => shadowThenSouth(engine, hero));
            const lightsOut = getBattleVariable(engine, KING_LIGHTS_OUT_VARIABLE);
            if (gateOpenness(engine, KING_GATE_ID) > 0) seen.gateMovedWithLightsOut ??= lightsOut;
            if (getBattleVariable(engine, KING_ROOM_VARIABLE) === KING_ROOMS_ONE.board) seen.lightsOutAtTheBoard ??= lightsOut;
            if (Number.isNaN(seen.boardDarkAt) && isSet(engine, KING_BOARD_DARK_VARIABLE)) seen.boardDarkAt = engine.gameTime;
            const king = kingOf(engine);
            seen.kingHurt ||= king.hp < king.maxHp;
            const pieces = livingPieces(engine);
            seen.mostPieces = Math.max(seen.mostPieces, pieces.length);
            for (const piece of pieces) {
                const cameAt = seen.pieces.get(piece.id) ?? engine.gameTime;
                seen.pieces.set(piece.id, cameAt);
                // Somebody is fighting them.
                if (engine.gameTime - cameAt > PIECE_LASTS_SECONDS) piece.hp = 0;
            }
        }
        seen.died = [...findNightfallState(engine)!.dead];
    }, RUN_TIMEOUT_MS);

    afterAll(() => engine.destroy());

    it('puts out every light in order, and the throne room only its own', () => {
        expect(seen.died).toEqual([...KING_THRONE_CRYSTALS, ...KING_BOARD_CRYSTALS]);
        expect(seen.lightsOutAtTheBoard).toBe(KING_THRONE_CRYSTALS.length);
    });

    it('keeps the gate shut until the last light is out', () => {
        expect(seen.gateMovedWithLightsOut).toBe(KING_THRONE_CRYSTALS.length + KING_BOARD_CRYSTALS.length);
        expect(gateOpenness(engine, KING_GATE_ID)).toBe(1);
    });

    it('sends piece after piece, until the board is dark', () => {
        expect(seen.pieces.size).toBeGreaterThan(seen.mostPieces);
        expect(Math.max(...seen.pieces.values())).toBeLessThan(seen.boardDarkAt);
        expect(livingPieces(engine)).toHaveLength(0);
    });

    it('is won by walking out, without a scratch on the king', () => {
        expect(engine.state.levelEventManager.getTerminalOutcome()?.kind).toBe('victory');
        expect(seen.kingHurt).toBe(false);
        expect(kingOf(engine).isAlive()).toBe(true);
    });
});

describe("The King's Court", () => {
    const engines: GameEngine[] = [];
    afterEach(() => {
        for (const engine of engines.splice(0)) engine.destroy();
    });
    const begin = (heroes?: number, realTime?: boolean): GameEngine => {
        const engine = start(heroes, realTime);
        engines.push(engine);
        return engine;
    };

    it.each([['turn based', false], ['real time', true]])('starts after his words, with a first light to put out (%s)', (_name, realTime) => {
        const engine = begin(1, realTime);
        hearHimOut(engine);
        expect(getBattleVariable(engine, KING_LIGHTS_OUT_VARIABLE)).toBe(0);
        wait(engine, 6);
        expect(getBattleVariable(engine, KING_ROOM_VARIABLE)).toBe(KING_ROOMS_ONE.throne);
        expect(findNightfallState(engine)!.dead).toEqual([KING_THRONE_CRYSTALS[0]]);
        expect(gateOpenness(engine, KING_GATE_ID)).toBe(0);
    }, RUN_TIMEOUT_MS);

    it('keeps them in until both winches are turned', () => {
        const engine = begin();
        hearHimOut(engine);
        const [hero] = heroesOf(engine);
        const door = cellCentre(KING_DOOR);
        const isOpen = () => engine.terrainManager!.isPassable(door.x, door.y);
        hold(engine, hero!, KING_WINCHES.west.cell, WINCH_SECONDS);
        expect(isTurned(engine, KING_WINCHES.west)).toBe(true);
        expect(isOpen()).toBe(false);
        hold(engine, hero!, KING_WINCHES.east.cell, WINCH_SECONDS + GATE_SECONDS);
        expect(gateOpenness(engine, KING_DOOR_ID)).toBe(1);
        expect(isOpen()).toBe(true);
    }, RUN_TIMEOUT_MS);

    it('goes on to the board with whoever gets out early, and the dark takes what they left burning', () => {
        const engine = begin();
        hearHimOut(engine);
        const [hero] = heroesOf(engine);
        setBattleVariable(engine, KING_DOOR_OPEN_VARIABLE, 1);
        wait(engine, 1);
        expect(isSet(engine, KING_BOARD_ENTERED_VARIABLE)).toBe(false);
        hold(engine, hero!, { col: 10, row: KING_BOARD.row + 4 }, 9);
        expect(getBattleVariable(engine, KING_ROOM_VARIABLE)).toBe(KING_ROOMS_ONE.board);
        expect(listNightfallLights(engine).slice(0, KING_THRONE_CRYSTALS.length)).not.toContain('lit');
        expect(listNightfallLights(engine).slice(KING_THRONE_CRYSTALS.length)).not.toContain('taken');
    }, RUN_TIMEOUT_MS);

    it('waits at the board for a hero who is far behind, but not for ever', () => {
        const engine = begin(2);
        hearHimOut(engine);
        setBattleVariable(engine, KING_DOOR_OPEN_VARIABLE, 1);
        const [first, second] = heroesOf(engine);
        Object.assign(first!, cellCentre({ col: 10, row: KING_BOARD.row + 4 }));
        Object.assign(second!, cellCentre({ col: 2, row: 9 }));
        setBattleVariable(engine, KING_THRONE_DARK_VARIABLE, 1);
        wait(engine, KING_WAITS_FOR_PARTY_SEC - 1);
        expect(isSet(engine, KING_BOARD_ENTERED_VARIABLE)).toBe(false);
        wait(engine, 2);
        expect(isSet(engine, KING_BOARD_ENTERED_VARIABLE)).toBe(true);
    }, RUN_TIMEOUT_MS);

    it('goes on at once when everybody is there', () => {
        const engine = begin(2);
        hearHimOut(engine);
        heroesOf(engine).forEach((hero, i) => Object.assign(hero, cellCentre({ col: 10 + i, row: KING_BOARD.row + 4 })));
        setBattleVariable(engine, KING_DOOR_OPEN_VARIABLE, 1);
        wait(engine, 0.5);
        expect(isSet(engine, KING_BOARD_ENTERED_VARIABLE)).toBe(true);
    }, RUN_TIMEOUT_MS);

    it('opens the gate to a party that is there, and lights the way', () => {
        const engine = begin();
        hearHimOut(engine);
        const exit = { col: KING_COURT_EXIT.col, row: KING_COURT_EXIT.row };
        engine.applyInstantLightingPass();
        expect(engine.getLightAt(exit.col, exit.row)).toBe(0);
        setBattleVariable(engine, KING_BOARD_DARK_VARIABLE, 1);
        // The gate is up before he speaks of it.
        wait(engine, GATE_SECONDS);
        expect(gateOpenness(engine, KING_GATE_ID)).toBe(1);
        engine.applyInstantLightingPass();
        expect(engine.getLightAt(exit.col, exit.row)).toBeGreaterThan(0);
    }, RUN_TIMEOUT_MS);
});
