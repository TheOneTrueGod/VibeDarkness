/**
 * The Last Light on full engine ticks: from room to room behind the chandelier, the barrage that breaks it, the
 * chapel's crystals catching fire, what makes the altar pulse and what does not, and the end. How well heroes dodge is
 * not the question here, so they have health to spare.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import '../../../abilities/AbilityRegistry';
import { ROCKS_KIT } from '../../../card_defs/19_enemy_jailor/jailorFightHarness';
import {
    ALTAR_PULSES_TO_WIN,
    ALTAR_PULSES_VARIABLE,
    KING_ALTAR,
    KING_ALTAR_AWAKE_VARIABLE,
    KING_BANDS,
    KING_CALL_ID,
    KING_CHANDELIER,
    KING_CHANDELIER_DOWN_VARIABLE,
    KING_CHANDELIER_STUCK_VARIABLE,
    KING_ECLIPSE_ID,
    KING_EDGE,
    KING_GHOST_CHARACTER_ID,
    KING_HALL_DARK_VARIABLE,
    KING_LAST_CHARACTER_ID,
    KING_NAVE_DARK_VARIABLE,
    KING_ROOM_VARIABLE,
    KING_ROOMS_TWO,
    KING_SHADOWS_HOME_VARIABLE,
    KING_SHADOWS_OUT_VARIABLE,
} from '../../../card_defs/21_enemy_king/kingConstants';
import { KING_LAST_PHASES } from '../../../card_defs/21_enemy_king/kingScripts';
import { getLightPaths } from '../../../game/arenas/lightPathView';
import { findNightfallState, listBurningLights } from '../../../game/arenas/nightfallView';
import { getBattleVariable, setBattleVariable } from '../../../game/battleVariables';
import { cellCentre } from '../../../game/boardPieces/boardView';
import type { GameEngine } from '../../../game/GameEngine';
import { isSpecialTileShining } from '../../../game/specialTiles/SpecialTile';
import { listTornShadows } from '../../../game/tornShadows/tornShadowOps';
import { peekPhaseState } from '../../../game/units/components/phaseComponent';
import type { Unit } from '../../../game/units/Unit';
import { buildPlayerPixelMove, type GridCell } from '../../../terrain/playerMovePath';
import { TerrainType } from '../../../terrain/TerrainType';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { THE_LAST_LIGHT } from './030_the_last_light';
import { KING_ALTAR_CELL, KING_CHAPEL_CRYSTALS, KING_HALL_CRYSTALS } from './castle/kingLayout';
import { startMission } from './castle/prisonMissionHarness';

interface Spot {
    x: number;
    y: number;
}
type Room = keyof typeof KING_ROOMS_TWO;
type Goal = (hero: Unit) => Spot | null;

const SEED = 7;
/** More than anything here can take from somebody who never dodges. */
const SPARE_HEALTH = 100_000;
const MOST_SECONDS = 240;
const RUN_TIMEOUT_MS = 120_000;
/** A hero guarding a shadow takes a swing this often, at whatever ghost is this near. */
const SWING = { everySec: 0.8, reachPx: 90 };
/** Near enough to where somebody was going. */
const THERE_PX = 24;
/** Longer than any of his speeches. */
const WORDS_SECONDS = 12;

const ALTAR = cellCentre(KING_ALTAR_CELL);
/** In its light, a little to one side. */
const byTheAltar = (side: number): Spot => ({ x: ALTAR.x - 2 * CELL_SIZE, y: ALTAR.y + side * CELL_SIZE });

const read = (engine: GameEngine, variable: string): number => getBattleVariable(engine, variable);
const isSet = (engine: GameEngine, variable: string): boolean => read(engine, variable) >= 1;
const heroesOf = (engine: GameEngine): Unit[] => engine.units.filter((u) => u.isPlayerControlled());
const kingOf = (engine: GameEngine): Unit | undefined =>
    engine.units.find((u) => u.characterId === KING_LAST_CHARACTER_ID && u.isAlive());
const edgeOf = (engine: GameEngine): number => findNightfallState(engine)!.edgePx;
const chandelierOf = (engine: GameEngine) => getLightPaths(engine)[0]!;
const altarOf = (engine: GameEngine) =>
    engine.specialTiles.find((t) => t.col === KING_ALTAR_CELL.col && t.row === KING_ALTAR_CELL.row && t.hp > 0)!;
const far = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.y - b.y);

function start(heroes = 1, realTime = false): GameEngine {
    const engine = startMission(THE_LAST_LIGHT, Array.from({ length: heroes }, () => ROCKS_KIT), SEED, realTime);
    for (const hero of heroesOf(engine)) {
        hero.maxHp += SPARE_HEALTH;
        hero.hp += SPARE_HEALTH;
    }
    return engine;
}

/** One tick. Every hero the battle waits for walks to where `goal` says, or stands still without one. */
function tick(engine: GameEngine, goal?: Goal): void {
    for (const { unitId } of engine.waitingForOrders?.waiters ?? []) {
        const hero = engine.getUnit(unitId)!;
        const to = hero.canAct() ? goal?.(hero) : null;
        const move = to && far(hero, to) > THERE_PX ? buildPlayerPixelMove(engine.terrainManager!, hero.x, hero.y, to) : null;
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

function run(engine: GameEngine, seconds: number, goal?: Goal, done?: () => boolean): void {
    const until = engine.gameTime + seconds;
    while (engine.gameTime < until && !done?.() && !engine.state.levelEventManager.isTerminal) tick(engine, goal);
}

/** Until the words that are about to come are over. */
function hearHimOut(engine: GameEngine): void {
    run(engine, 1, undefined, () => engine.isSceneActive);
    expect(engine.isSceneActive).toBe(true);
    run(engine, WORDS_SECONDS, undefined, () => !engine.isSceneActive);
}

describe('The Last Light, for a party that walks in the light', () => {
    const seen = {
        rooms: [] as number[],
        /** The furthest he stood ahead of the dark in each room. */
        kingAhead: {} as Record<number, number>,
        kingHurt: false,
        /** How near the dark ever came to the chandelier, and whether that, once down, ever went through something solid. */
        darkToChandelier: Infinity,
        throughWalls: false,
        edgeMax: 0,
        /** Where the chandelier was as it broke, and whether it gave any light after that. */
        brokeAt: null as null | Spot,
        litAfterwards: false,
        /** What came at the heroes between the pews. */
        outOfThePews: new Set<string>(),
        /** What he cast at the altar, in order. */
        castsAtTheAltar: [] as string[],
        burningBefore: [] as GridCell[],
        burningAsItBroke: [] as GridCell[],
        burningAfter: [] as GridCell[],
        died: [] as GridCell[],
        /** As the altar sent out its first light. */
        pulse: null as null | { home: number; edgeBefore: number },
    };
    let engine: GameEngine;

    beforeAll(() => {
        engine = start(2);
        let nextSwingAt = 0;
        let home = 0;
        let edgeBefore = 0;

        // Both keep to the chandelier, and then to the altar, and go after their own shadow while it is loose.
        const shadowOf = (hero: Unit) => listTornShadows(engine).find(({ state }) => state.ownerId === hero.id);
        const goal: Goal = (hero) => {
            const side = hero === heroesOf(engine)[0] ? -1 : 1;
            const shadow = shadowOf(hero);
            if (shadow) return { x: shadow.unit.x - 20, y: shadow.unit.y };
            if (isSet(engine, KING_ALTAR_AWAKE_VARIABLE)) return byTheAltar(side);
            const { x, y } = chandelierOf(engine);
            return { x, y: y + side * CELL_SIZE };
        };

        while (engine.gameTime < MOST_SECONDS && read(engine, ALTAR_PULSES_VARIABLE) < 1) {
            home = read(engine, KING_SHADOWS_HOME_VARIABLE);
            edgeBefore = edgeOf(engine);
            tick(engine, goal);
            if (engine.gameTime >= nextSwingAt) {
                nextSwingAt = engine.gameTime + SWING.everySec;
                for (const hero of heroesOf(engine).filter(shadowOf)) {
                    const ghost = engine.units.find(
                        (u) => u.characterId === KING_GHOST_CHARACTER_ID && u.isAlive() && far(u, hero) <= SWING.reachPx,
                    );
                    ghost?.takeDamage(ghost.hp, hero.id, engine.eventBus);
                }
            }

            const room = read(engine, KING_ROOM_VARIABLE);
            if (seen.rooms[seen.rooms.length - 1] !== room) seen.rooms.push(room);
            const king = kingOf(engine)!;
            seen.kingHurt ||= king.hp < king.maxHp;
            const edge = edgeOf(engine);
            const phase = peekPhaseState(king)!;
            // Not while he is on his way from one to the next.
            const roomOfPhase = KING_LAST_PHASES[phase.index - 1]?.id ?? 'hall';
            if (KING_ROOMS_TWO[roomOfPhase as Room] === room && !phase.burrow) {
                seen.kingAhead[room] = Math.max(seen.kingAhead[room] ?? -Infinity, king.x - edge);
            }
            seen.edgeMax = Math.max(seen.edgeMax, edge);
            const chandelier = chandelierOf(engine);
            const isBroken = chandelier.phase === 'shattered';
            if (isBroken) {
                seen.brokeAt ??= { x: chandelier.x, y: chandelier.y };
                seen.litAfterwards ||= engine.lightSources.some((ls) => ls.active && far(ls, chandelier) < 1 && ls.lightAmount > 0);
                for (const u of engine.units) if (u.characterId === 'dark_wolf') seen.outOfThePews.add(u.id);
            } else {
                seen.darkToChandelier = Math.min(seen.darkToChandelier, chandelier.x - edge);
            }
            if (room === KING_ROOMS_TWO.altar) {
                for (const { abilityId } of king.activeAbilities) {
                    if (seen.castsAtTheAltar[seen.castsAtTheAltar.length - 1] !== abilityId) seen.castsAtTheAltar.push(abilityId);
                }
            }
            // While it hangs it is over whatever stands there.
            seen.throughWalls ||= chandelier.phase !== 'swing' && !engine.terrainManager!.isPassable(chandelier.x, chandelier.y);

            const inChapel = listBurningLights(engine).filter((c) => c.col >= KING_CHAPEL_CRYSTALS[0]!.col);
            if (!isSet(engine, KING_CHANDELIER_STUCK_VARIABLE)) seen.burningBefore = inChapel;
            else if (!isBroken) seen.burningAsItBroke = inChapel;
            if (inChapel.length > seen.burningAfter.length) seen.burningAfter = inChapel;
        }
        seen.died = [...findNightfallState(engine)!.dead];
        if (read(engine, ALTAR_PULSES_VARIABLE) >= 1) {
            seen.pulse = { home, edgeBefore };
        }
    }, RUN_TIMEOUT_MS);

    afterAll(() => engine.destroy());

    it('goes from the hall through the yard and the nave to the altar', () => {
        const { hall, yard, nave, altar } = KING_ROOMS_TWO;
        expect(seen.rooms.filter((room) => room > 0)).toEqual([hall, yard, nave, altar]);
        expect(seen.died).toEqual([...KING_HALL_CRYSTALS, ...KING_CHAPEL_CRYSTALS]);
    });

    it('never lets the dark near the chandelier, nor the chandelier into a wall', () => {
        expect(seen.darkToChandelier).toBeGreaterThanOrEqual(KING_EDGE.holdBackPx - 1);
        expect(seen.throughWalls).toBe(false);
    });

    it('breaks the chandelier in front of the chapel, for good', () => {
        expect(seen.brokeAt).not.toBeNull();
        expect(seen.brokeAt!.x).toBeLessThan(KING_CHAPEL_CRYSTALS[0]!.col * CELL_SIZE);
        expect(seen.litAfterwards).toBe(false);
    });

    it('sends wolves out of the pews at whoever passes', () => {
        expect(seen.outOfThePews.size).toBeGreaterThan(0);
    });

    it('opens the altar fight with the Eclipse', () => {
        expect(seen.castsAtTheAltar.find((id) => id !== KING_CALL_ID)).toBe(KING_ECLIPSE_ID);
    });

    it('lights the chapel from the door on while the chandelier is under fire, and not before', () => {
        expect(seen.burningBefore).toEqual([]);
        const early = seen.burningAsItBroke;
        expect(early.length).toBeGreaterThan(KING_CHAPEL_CRYSTALS.length / 2);
        expect(early).toEqual(KING_CHAPEL_CRYSTALS.slice(0, early.length));
        expect(seen.burningAfter).toHaveLength(KING_CHAPEL_CRYSTALS.length);
        expect(isSpecialTileShining(altarOf(engine))).toBe(true);
    });

    it('brings the king up in front of the dark in every room, and nothing hurts him', () => {
        for (const room of Object.keys(KING_ROOMS_TWO) as Room[]) {
            expect(seen.kingAhead[KING_ROOMS_TWO[room]], room).toBeGreaterThanOrEqual(KING_BANDS[room].minPx - 1);
        }
        expect(seen.kingHurt).toBe(false);
    });

    it('keeps the dark off the altar', () => {
        expect(seen.edgeMax).toBeLessThanOrEqual(ALTAR.x - KING_ALTAR.keepsOffTiles * CELL_SIZE);
    });

    it('pulses once for the whole cut, when the last shadow comes home, and throws the dark back', () => {
        expect(seen.pulse).not.toBeNull();
        // Both of them, not one pulse each.
        expect(seen.pulse!.home).toBe(2);
        run(engine, KING_ALTAR.pushSec);
        expect(edgeOf(engine)).toBeLessThan(seen.pulse!.edgeBefore - (KING_ALTAR.pushBackTiles - 0.5) * CELL_SIZE);
    });
});

describe('The Last Light', () => {
    const engines: GameEngine[] = [];
    afterEach(() => {
        for (const engine of engines.splice(0)) engine.destroy();
    });
    const begin = (heroes?: number, realTime?: boolean): GameEngine => {
        const engine = start(heroes, realTime);
        engines.push(engine);
        return engine;
    };
    /** The altar burns, the nave is dark, and he has said what he had to say. */
    function beginAtTheAltar(realTime = false): GameEngine {
        const engine = begin(1, realTime);
        setBattleVariable(engine, KING_ALTAR_AWAKE_VARIABLE, 1);
        setBattleVariable(engine, KING_NAVE_DARK_VARIABLE, 1);
        hearHimOut(engine);
        return engine;
    }
    const pulses = (engine: GameEngine): number => read(engine, ALTAR_PULSES_VARIABLE);
    /** How the shadows of one cut ended up. */
    function settle(engine: GameEngine, { out = 0, home = 0 }): void {
        setBattleVariable(engine, KING_SHADOWS_OUT_VARIABLE, out);
        setBattleVariable(engine, KING_SHADOWS_HOME_VARIABLE, home);
        // The clock stands still while he speaks, so stop there or the words are over before this returns.
        run(engine, 0.1, undefined, () => engine.isSceneActive);
    }

    it('starts a whole party in the light of the chandelier', () => {
        const engine = start(8);
        const chandelier = chandelierOf(engine);
        const heroes = heroesOf(engine);
        expect(new Set(heroes.map(({ x, y }) => `${x},${y}`)).size).toBe(8);
        for (const hero of heroes) expect(far(hero, chandelier)).toBeLessThan(chandelier.radiusPx);
    });

    it('moves the chandelier east with the dark, and lands it where it can roll out from', () => {
        const engine = begin();
        const from = { hook: chandelierOf(engine).hook.x, edge: edgeOf(engine) };
        run(engine, 90, undefined, () => isSet(engine, KING_HALL_DARK_VARIABLE));
        const { hook } = chandelierOf(engine);
        expect(edgeOf(engine)).toBeGreaterThan(from.edge);
        expect(hook.x - from.hook).toBeGreaterThanOrEqual(edgeOf(engine) - from.edge);
        // It may come down anywhere in its swing, and rolls straight into the lane from there.
        const { reachPx } = KING_CHANDELIER.swing;
        const open = (x: number, y: number) => engine.terrainManager!.isPassable(x, y);
        const lane = 11 * CELL_SIZE;
        for (let x = hook.x - 0.85 * CELL_SIZE; x <= hook.x + 0.85 * CELL_SIZE; x += 4) {
            for (let y = hook.y - reachPx.y; y <= hook.y + reachPx.y; y += 10) {
                for (let share = 0; share <= 1; share += 0.05) {
                    const at = { x: x + (hook.x - x) * share, y: y + (lane - y) * share };
                    expect(open(at.x, at.y), `${at.x},${at.y}`).toBe(true);
                }
            }
        }
    }, RUN_TIMEOUT_MS);

    it('hangs the chapel lights in pairs, one on either side of the aisle, all of them out', () => {
        const engine = start();
        const middle = KING_ALTAR_CELL.row;
        const keys = new Set(KING_CHAPEL_CRYSTALS.map(({ col, row }) => `${col},${row}`));
        for (const { col, row } of KING_CHAPEL_CRYSTALS) {
            expect(keys.has(`${col},${2 * middle - row}`), `${col},${row}`).toBe(true);
            const tile = engine.specialTiles.find((t) => t.col === col && t.row === row)!;
            expect(isSpecialTileShining(tile)).toBe(false);
        }
        const others = engine.specialTiles.filter(({ defId, col }) => defId === 'WallCrystal' && col > 20 && !keys.has(`${col},`));
        expect(others).toHaveLength(KING_CHAPEL_CRYSTALS.length);
    });

    it('has a way out of the chapel through its doors only, even with all of its stone broken', () => {
        const terrain = start().terrainManager!;
        const typeAt = (col: number, row: number) => terrain.getEffectiveTerrainType(col, row);
        /** West, and the transept's two: they are the gaps in the walls. */
        const DOORS = ['28,9', '28,10', '28,11', '51,3', '52,3', '51,17', '52,17'];
        const inside = new Set([`${KING_ALTAR_CELL.col},${KING_ALTAR_CELL.row}`]);
        for (const at of inside) {
            const [col, row] = at.split(',').map(Number) as [number, number];
            for (let dc = -1; dc <= 1; dc++) {
                for (let dr = -1; dr <= 1; dr++) {
                    const key = `${col + dc},${row + dr}`;
                    if (!DOORS.includes(key) && typeAt(col + dc, row + dr) !== TerrainType.Brick) inside.add(key);
                }
            }
        }
        // The pews are in here, and can be broken. Nothing of the churchyard is.
        expect([...inside].some((at) => typeAt(...(at.split(',').map(Number) as [number, number])) === TerrainType.Rock)).toBe(true);
        expect([...inside].filter((at) => typeAt(...(at.split(',').map(Number) as [number, number])) === TerrainType.Grass)).toEqual([]);
        for (const door of DOORS) expect(terrain.grid.get(...(door.split(',').map(Number) as [number, number]))).toBe(TerrainType.Dirt);
    });

    it('has tables of stone in the hall, and every crystal on something that cannot break', () => {
        const engine = start();
        const terrain = engine.terrainManager!;
        const tables = engine.doodads.filter(({ defId }) => /^(Feast|High)Table/.test(defId));
        expect(tables.length).toBeGreaterThan(0);
        for (const { col, row } of tables) expect(terrain.getEffectiveTerrainType(col, row)).toBe(TerrainType.Rock);
        const crystals = engine.specialTiles.filter(({ defId }) => defId === 'WallCrystal');
        expect(crystals.length).toBeGreaterThan(KING_HALL_CRYSTALS.length);
        for (const { col, row } of crystals) expect(terrain.getEffectiveTerrainType(col, row), `${col},${row}`).toBe(TerrainType.Brick);
        // A broken one takes its piece of the table with it.
        const [table] = tables;
        terrain.damageRock(table!.col, table!.row, terrain.getRockHealth(table!.col, table!.row));
        engine.state.doodadManager.tick();
        expect(engine.doodads).not.toContain(table);
        expect(engine.doodads.length).toBeGreaterThan(0);
    });

    it('does not pulse while a shadow is loose, nor when none came home', () => {
        const engine = beginAtTheAltar();
        settle(engine, {});
        expect(pulses(engine)).toBe(0);
        settle(engine, { out: 1, home: 1 });
        expect(pulses(engine)).toBe(0);
        settle(engine, { home: 2 });
        expect(pulses(engine)).toBe(1);
        // Once for each cut.
        run(engine, 1);
        expect(pulses(engine)).toBe(1);
    }, RUN_TIMEOUT_MS);

    it('does not count what came home before the altar was all that is left', () => {
        const engine = begin();
        setBattleVariable(engine, KING_SHADOWS_HOME_VARIABLE, 1);
        run(engine, 0.5);
        expect(pulses(engine)).toBe(0);
        setBattleVariable(engine, KING_NAVE_DARK_VARIABLE, 1);
        hearHimOut(engine);
        run(engine, 0.5);
        expect(pulses(engine)).toBe(0);
    }, RUN_TIMEOUT_MS);

    it.each([['turn based', false], ['real time', true]])('ends with the third pulse, and only with that (%s)', (_name, realTime) => {
        const engine = beginAtTheAltar(realTime);
        const king = kingOf(engine)!;
        const hero = heroesOf(engine)[0]!;
        for (let i = 1; i < ALTAR_PULSES_TO_WIN; i++) {
            settle(engine, { home: 1 });
            expect(pulses(engine)).toBe(i);
            expect(king.takeDamage(king.maxHp * 2, hero.id, engine.eventBus)).toBe(0);
        }
        run(engine, 5);
        expect(king.isAlive()).toBe(true);
        expect(engine.state.levelEventManager.isTerminal).toBe(false);

        settle(engine, { home: 1 });
        hearHimOut(engine);
        expect(king.isAlive()).toBe(true);
        run(engine, 1);
        // The altar burns as bright as day before he falls.
        expect(altarOf(engine).emitsLight?.lightType).toBe('DayLight');
        run(engine, 20);
        expect(king.isAlive()).toBe(false);
        expect(engine.state.levelEventManager.getTerminalOutcome()?.kind).toBe('victory');
    }, RUN_TIMEOUT_MS);

    it('lets somebody the dark has gone over walk out of it again', () => {
        const engine = begin();
        const hero = heroesOf(engine)[0]!;
        setBattleVariable(engine, KING_HALL_DARK_VARIABLE, 1);
        hearHimOut(engine);
        run(engine, 5, undefined, () => isSet(engine, KING_CHANDELIER_DOWN_VARIABLE));
        Object.assign(hero, cellCentre({ col: 2, row: 2 }));
        run(engine, 30, undefined, () => edgeOf(engine) > cellCentre({ col: 20, row: 10 }).x);
        expect(hero.x).toBeLessThan(edgeOf(engine));
        run(engine, 60, () => ALTAR, () => far(hero, ALTAR) < CELL_SIZE);
        expect(far(hero, ALTAR)).toBeLessThan(CELL_SIZE);
    }, RUN_TIMEOUT_MS);
});
