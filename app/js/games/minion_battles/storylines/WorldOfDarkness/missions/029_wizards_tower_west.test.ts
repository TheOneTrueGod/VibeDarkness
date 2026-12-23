/**
 * The Wizard's Tower, west end, on the real mission: the state part 1 leaves behind, both rooms solved in either
 * order by heroes standing where they should, a wrong rune order, and the finale that moves everyone into the circle.
 */
import { describe, expect, it } from 'vitest';
import { ENEMY_COURT_CRYSTAL, ENEMY_COURT_MAGICIAN_SEALED } from '../../../constants/enemyConstants';
import { getBattleVariable } from '../../../game/battleVariables';
import { GameEngine } from '../../../game/GameEngine';
import { RUNE_READABLE_LIGHT, runeRevealingLight } from '../../../game/GameRenderer/renderers/runeReadability';
import { resetGameObjectIdCounter } from '../../../game/GameObject';
import type { Unit } from '../../../game/units/Unit';
import { isInCutscene } from '../../../game/units/unitTag';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import { getNextVictoryMissionId } from '../../unlock';
import { registerWorldOfDarknessSegments } from '../registerSegments';
import { WorldOfDarknessStoryline } from '../WorldOfDarkness';
import { COURT_MAGICIAN_TOWER, COURT_MAGICIAN_TOWER_MISSION_ID } from './024_court_magician_tower';
import { WIZARDS_TOWER_WEST, WIZARDS_TOWER_WEST_MISSION_ID } from './029_wizards_tower_west';
import { cellCentre } from './castle/castleSpawnPresets';
import {
    sealedHeartCells,
    WIZARDS_TOWER_CENTRE_PX,
    WT_ECHOES_PLAYED,
    WT_ENDING_DONE,
    WT_GROUP_RUNES,
    WT_GROUP_SEAL_LIBRARY,
    WT_GROUP_SEAL_STUDY,
    WT_LIBRARY_GAP,
    WT_LIBRARY_SEAL_CELL,
    WT_RUNE_ANSWER,
    WT_RUNE_CELLS,
    WT_RUNES_SOLVED,
    WT_RUNES_WRONG,
    WT_SEALS_BROKEN,
    WT_UNLOCK_NOVA,
    WT_UNLOCK_RAM,
    WT_UNLOCK_REARRANGE,
} from './castle/wizardsTowerLayout';

registerWorldOfDarknessSegments();

type Cell = { col: number; row: number };

const TPS = 60;
const cellOf = (u: { x: number; y: number }): Cell => ({ col: Math.floor(u.x / CELL_SIZE), row: Math.floor(u.y / CELL_SIZE) });
const heroesOf = (engine: GameEngine): Unit[] => engine.units.filter((u) => u.isPlayerControlled());
const sealBroken = (engine: GameEngine, groupId: string): boolean =>
    engine.specialTiles.some((t) => t.groupId === groupId && !t.dormant);

/** The mission with `players` heroes who can take any amount of damage. */
function startBattle(players = 1): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    // Given here too, as the live game does: this is what lets the mission repaint terrain.
    const terrainManager = new TerrainManager(WIZARDS_TOWER_WEST.createTerrain());
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 7, terrainManager });
    const ids = Array.from({ length: players }, (_, i) => `p${i + 1}`);
    const composed = WIZARDS_TOWER_WEST.composeMap();
    WIZARDS_TOWER_WEST.initializeGameState(engine, {
        playerUnits: ids.map((id) => ({ playerId: id, name: id, portraitId: 'warrior' })),
        localPlayerId: 'p1',
        eventBus: engine.eventBus,
        equippedItemsByPlayer: Object.fromEntries(ids.map((id) => [id, ['004']])),
        terrainManager,
        terrainSegmentPOIs: composed?.pois,
        terrainSegmentZones: composed?.zones,
    });
    engine.registerBattleObjectives(WIZARDS_TOWER_WEST.battleObjectives ?? []);
    for (const hero of heroesOf(engine)) hero.maxHp = hero.hp = 99999;
    return engine;
}

/** Steps until `done`, answering every order pause; `each` runs before every tick. False if `seconds` pass first. */
function stepUntil(engine: GameEngine, done: () => boolean, seconds: number, each?: () => void): boolean {
    for (let i = 0; i < seconds * TPS; i++) {
        if (done()) return true;
        each?.();
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
    }
    return done();
}

/** Holds the first hero on `cell` until `done`. */
function standOn(engine: GameEngine, cell: Cell, done: () => boolean, seconds = 15): void {
    const hero = heroesOf(engine)[0]!;
    const reached = stepUntil(engine, done, seconds, () => {
        hero.clearMovement();
        Object.assign(hero, cellCentre(cell));
    });
    expect(reached, `standing on ${cell.col},${cell.row}`).toBe(true);
}

const answerOf = (engine: GameEngine): number[] =>
    [0, 1, 2, 3].map((i) => getBattleVariable(engine, `${WT_RUNE_ANSWER}_${i}`));

/** Wakes these runes in this order by standing on them. The last one decides, so it may be out again at once. */
function wakeRunes(engine: GameEngine, symbols: readonly number[]): void {
    const wrongBefore = getBattleVariable(engine, WT_RUNES_WRONG);
    for (const symbol of symbols) {
        const rune = engine.specialTiles.find((t) => t.groupId === WT_GROUP_RUNES && t.symbol === symbol)!;
        standOn(
            engine,
            rune,
            () =>
                !rune.dormant ||
                getBattleVariable(engine, WT_RUNES_SOLVED) > 0 ||
                getBattleVariable(engine, WT_RUNES_WRONG) > wrongBefore,
        );
    }
}

const SOLVE = {
    library: (engine: GameEngine) =>
        standOn(engine, WT_LIBRARY_SEAL_CELL, () => sealBroken(engine, WT_GROUP_SEAL_LIBRARY)),
    study: (engine: GameEngine) => {
        const answer = answerOf(engine);
        // From the second symbol: the answer is a loop.
        wakeRunes(engine, [...answer.slice(1), answer[0]!]);
        expect(stepUntil(engine, () => sealBroken(engine, WT_GROUP_SEAL_STUDY), 1)).toBe(true);
    },
} as const;

/** The party's side of the finale: true from the tick the heroes are taken out of play. */
const finaleStarted = (engine: GameEngine): boolean => heroesOf(engine).every(isInCutscene);

describe("wizard's tower west", () => {
    it('starts with two seals broken and the two attacks part 1 gave back', () => {
        const engine = startBattle();
        expect(getBattleVariable(engine, WT_SEALS_BROKEN)).toBe(2);
        expect(getBattleVariable(engine, WT_UNLOCK_RAM)).toBe(1);
        expect(getBattleVariable(engine, WT_UNLOCK_NOVA)).toBe(1);
        expect(getBattleVariable(engine, WT_UNLOCK_REARRANGE)).toBe(0);
        engine.destroy();
    });

    it('has no wall crystal within reach of a hero who is waking a rune', () => {
        const engine = startBattle();
        const wallCrystals = engine.specialTiles.filter((t) => t.defId === 'WallCrystal');
        expect(wallCrystals.length).toBeGreaterThan(0);
        for (const rune of WT_RUNE_CELLS) {
            for (const c of wallCrystals) {
                const tiles = Math.max(Math.abs(c.col - rune.col), Math.abs(c.row - rune.row));
                expect(tiles, `rune ${rune.col},${rune.row}`).toBeGreaterThan(3);
            }
        }
        engine.destroy();
    });

    it('every rune can be lit, so its symbol can be read, by waking wall crystals, and not by the seal', () => {
        const engine = startBattle();
        const revealed = (rune: Cell) => runeRevealingLight(engine, rune.col, rune.row);
        expect(WT_RUNE_CELLS.map(revealed)).toEqual(WT_RUNE_CELLS.map(() => 0));
        for (const t of engine.specialTiles) if (t.defId === 'WallCrystal') t.dormant = false;
        engine.applyInstantLightingPass();
        for (const rune of WT_RUNE_CELLS) {
            expect(revealed(rune), `rune ${rune.col},${rune.row}`).toBeGreaterThanOrEqual(RUNE_READABLE_LIGHT);
        }
        engine.destroy();
    });

    it('the library crystals shatter when its seal breaks', () => {
        const engine = startBattle();
        const { col, row, width, height } = WT_LIBRARY_GAP;
        const inGap = () =>
            engine.units.filter((u) => {
                const c = cellOf(u);
                return (
                    u.isAlive() && u.characterId === ENEMY_COURT_CRYSTAL.characterId &&
                    c.col >= col && c.col < col + width && c.row >= row && c.row < row + height
                );
            });
        expect(inGap()).toHaveLength(6);
        SOLVE.library(engine);
        expect(stepUntil(engine, () => inGap().length === 0, 1)).toBe(true);
        expect(getBattleVariable(engine, WT_UNLOCK_REARRANGE)).toBe(1);
        engine.destroy();
    });

    it('the crystals round the library seal reach every open tile near it in three beats, and always leave safe ground', () => {
        const engine = startBattle();
        const hero = heroesOf(engine)[0]!;
        const { col, row } = WT_LIBRARY_SEAL_CELL;
        const landings: { t: number; x: number; y: number }[] = [];
        const gliding = new Set<string>();
        // Far enough into the corner to wake the march, out of the seal's own reach.
        stepUntil(engine, () => false, 10, () => {
            hero.clearMovement();
            Object.assign(hero, cellCentre({ col: 2, row: 2 }));
            for (const u of engine.units) {
                if (u.characterId !== ENEMY_COURT_CRYSTAL.characterId) continue;
                const flying = u.activeAbilities.some((a) => a.abilityId === '1409');
                if (gliding.has(u.id) && !flying) landings.push({ t: Math.round(engine.gameTime * 10), x: u.x, y: u.y });
                if (flying) gliding.add(u.id);
                else gliding.delete(u.id);
            }
        });
        const landed = new Set(landings.map((l) => `${cellOf(l).col},${cellOf(l).row}`));
        const missed: string[] = [];
        for (let c = col - 2; c <= col + 2; c++) {
            for (let r = row - 2; r <= row + 2; r++) {
                const { x, y } = cellCentre({ col: c, row: r });
                if (engine.terrainManager!.isPassable(x, y) && !landed.has(`${c},${r}`)) missed.push(`${c},${r}`);
            }
        }
        expect(missed).toEqual([]);

        const strike = 28 + hero.radius;
        for (const t of new Set(landings.map((l) => l.t))) {
            const now = landings.filter((l) => l.t === t);
            let safe = 0;
            for (let x = (col - 1) * CELL_SIZE; x < (col + 2) * CELL_SIZE; x += 4) {
                for (let y = (row - 1) * CELL_SIZE; y < (row + 2) * CELL_SIZE; y += 4) {
                    if (!engine.terrainManager!.isPassable(x, y)) continue;
                    if (now.every((l) => Math.hypot(l.x - x, l.y - y) > strike)) safe++;
                }
            }
            expect(safe, `safe spots by the seal at ${t / 10} s`).toBeGreaterThan(0);
        }
        engine.destroy();
    });

    it('a wrong rune order puts every rune out and leaves the seal whole', () => {
        const engine = startBattle();
        // Backwards is never a rotation of the answer.
        wakeRunes(engine, answerOf(engine).reverse());
        expect(getBattleVariable(engine, WT_RUNES_WRONG)).toBe(1);
        expect(getBattleVariable(engine, WT_RUNES_SOLVED)).toBe(0);
        expect(sealBroken(engine, WT_GROUP_RUNES)).toBe(false);
        expect(sealBroken(engine, WT_GROUP_SEAL_STUDY)).toBe(false);
        // The same answer still works.
        SOLVE.study(engine);
        engine.destroy();
    });

    it.each([
        { order: ['library', 'study'], players: 1 },
        { order: ['study', 'library'], players: 6 },
    ] as const)('$order.0 first, $players heroes: the finale puts everyone in the circle, unhurt, and wins', ({ order, players }) => {
        const engine = startBattle(players);
        for (const room of order) SOLVE[room](engine);
        const { levelEventManager } = engine.state;

        // Both objectives are done, but victory waits for the finale.
        expect(stepUntil(engine, () => finaleStarted(engine), 10)).toBe(true);
        expect(getBattleVariable(engine, WT_SEALS_BROKEN)).toBe(4);
        expect(getBattleVariable(engine, WT_ECHOES_PLAYED)).toBe(2);
        expect(getBattleVariable(engine, WT_ENDING_DONE)).toBe(0);
        expect(levelEventManager.isTerminal).toBe(false);

        const heroes = heroesOf(engine);
        const hpBefore = heroes.map((h) => h.hp);
        expect(stepUntil(engine, () => levelEventManager.isTerminal, 10)).toBe(true);
        expect(levelEventManager.getTerminalOutcome()).toEqual({ kind: 'victory', missionResult: 'victory' });

        expect(heroes.map((h) => h.hp)).toEqual(hpBefore);
        const heart = new Set([...sealedHeartCells('west'), ...sealedHeartCells('east')].map((c) => `${c.col},${c.row}`));
        const places = heroes.map((h) => cellOf(h));
        for (const [i, hero] of heroes.entries()) {
            const { col, row } = places[i]!;
            expect(heart.has(`${col},${row}`), `hero ${i} at ${col},${row}`).toBe(true);
            expect(engine.terrainManager!.isPassable(hero.x, hero.y), `hero ${i} on open ground`).toBe(true);
            expect(Math.hypot(hero.x - WIZARDS_TOWER_CENTRE_PX.x, hero.y - WIZARDS_TOWER_CENTRE_PX.y)).toBeGreaterThan(CELL_SIZE);
        }
        expect(new Set(places.map((c) => `${c.col},${c.row}`)).size).toBe(players);

        // He stays at the centre, and the ground is now the boss mission's: open in the circle, closed outside.
        const wizard = engine.units.find((u) => u.characterId === ENEMY_COURT_MAGICIAN_SEALED.characterId)!;
        expect({ x: wizard.x, y: wizard.y }).toEqual(WIZARDS_TOWER_CENTRE_PX);
        const arena = COURT_MAGICIAN_TOWER.createTerrain();
        const differs: string[] = [];
        for (let row = 0; row < arena.height; row++) {
            for (let col = 0; col < arena.width; col++) {
                const { x, y } = cellCentre({ col, row });
                if (engine.terrainManager!.isPassable(x, y) !== arena.isPassable(x, y)) differs.push(`${col},${row}`);
            }
        }
        expect(differs).toEqual([]);
        engine.destroy();
    });

    it('leads into the boss mission', () => {
        expect(getNextVictoryMissionId(WIZARDS_TOWER_WEST_MISSION_ID, [WorldOfDarknessStoryline])).toBe(COURT_MAGICIAN_TOWER_MISSION_ID);
    });
});
