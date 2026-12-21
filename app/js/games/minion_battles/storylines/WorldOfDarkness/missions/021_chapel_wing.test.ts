/**
 * The Chapel Wing: purify the altar, the ambush (lights out, altar lights on, a DayLight crystal), survive the
 * onslaught from three spawn boxes, then leave through the north gap.
 */
import { describe, it, expect } from 'vitest';
import { GameEngine } from '../../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../../game/GameObject';
import { FIXED_DT, ROUND_DURATION } from '../../../game/gameConstants';
import { UnitTag } from '../../../game/units/unitTag';
import type { Unit } from '../../../game/units/Unit';
import { isSleepingSentry } from '../../../game/units/unitAI/sentryPatrol';
import { getDoodadDef } from '../../../game/doodads/doodadDefs';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { CELL_SIZE, type TerrainGrid } from '../../../terrain/TerrainGrid';
import { TERRAIN_PROPERTIES, TerrainType } from '../../../terrain/TerrainType';
import { ENEMY_DARK_WOLF, ENEMY_HUSK } from '../../../constants/enemyConstants';
import { MISSION_MAP } from '../../index';
import type { SpawnRect } from '../../types';
import { registerWorldOfDarknessSegments } from '../registerSegments';
import '../../../abilities/AbilityRegistry';
import { CASTLE_EXIT_OBJECTIVE_ID } from './castle/castleMission';
import {
    CHAPEL_ALTAR_CRYSTAL_CELL,
    CHAPEL_ALTAR_DAYLIGHT_RADIUS,
    CHAPEL_ALTAR_FLANK_CELLS,
    CHAPEL_AXIS_ROW,
    CHAPEL_ENTRY_CRYSTAL_CELLS,
    CHAPEL_PEW_WOLF_CELLS,
    CHAPEL_PURIFY_MARKER_CELL,
    CHAPEL_WOLF_STREAM_COUNT,
    CHAPEL_WOLF_STREAM_INTERVAL_ROUNDS,
    CHAPEL_LIGHTS_OUT_FLICKER_SECONDS,
    CHAPEL_ONSLAUGHT,
    CHAPEL_ONSLAUGHT_BOXES,
    CHAPEL_ONSLAUGHT_OBJECTIVE_ID,
    CHAPEL_ONSLAUGHT_TOTAL,
    CHAPEL_PEW_CELLS,
    CHAPEL_PURIFY_OBJECTIVE_ID,
    CHAPEL_PEW_CRYSTAL_CELLS,
    CHAPEL_WING,
    CHAPEL_WING_MISSION_ID,
} from './021_chapel_wing';

registerWorldOfDarknessSegments();

type Cell = { col: number; row: number };

function startBattle(): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 7 });
    const terrainManager = new TerrainManager(CHAPEL_WING.createTerrain());
    const composed = CHAPEL_WING.composeMap();
    CHAPEL_WING.initializeGameState(engine, {
        playerUnits: [{ playerId: 'p1', name: 'P1', portraitId: 'warrior' }],
        localPlayerId: 'p1',
        eventBus: engine.eventBus,
        equippedItemsByPlayer: { p1: ['004'] },
        terrainManager,
        terrainSegmentPOIs: composed?.pois,
        terrainSegmentZones: composed?.zones,
    });
    engine.registerBattleObjectives(CHAPEL_WING.battleObjectives);
    engine.applyInstantLightingPass(); // as sessionLoad does, so the light grid exists
    return engine;
}

function step(engine: GameEngine): void {
    (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
    const waiting = engine.waitingForOrders;
    if (!waiting) return;
    for (const waiter of waiting.waiters) {
        if (engine.state.orderMgr.hasAnyPendingOrderForUnit(waiter.unitId, waiting.atTick)) continue;
        engine.state.orderMgr.queueOrder(waiting.atTick, { unitId: waiter.unitId, abilityId: 'wait', targets: [], endTurn: true });
    }
    engine.tryResumeParallel();
}

function runSeconds(engine: GameEngine, seconds: number, onTick?: () => void): void {
    for (let i = 0; i < Math.round(seconds / FIXED_DT); i++) {
        step(engine);
        onTick?.();
    }
}

const cellOf = (u: Unit): Cell => ({ col: Math.floor(u.x / CELL_SIZE), row: Math.floor(u.y / CELL_SIZE) });
const key = (c: Cell) => `${c.col},${c.row}`;
const chebyshev = (a: Cell, b: Cell) => Math.max(Math.abs(a.col - b.col), Math.abs(a.row - b.row));
const inRect = (c: Cell, r: SpawnRect) => c.col >= r.minCol && c.col <= r.maxCol && c.row >= r.minRow && c.row <= r.maxRow;
const passable = (grid: TerrainGrid, c: Cell) => TERRAIN_PROPERTIES[grid.get(c.col, c.row)].passable;
const heroes = (engine: GameEngine) => engine.units.filter((u) => u.teamId === 'player');
const wallCrystals = (engine: GameEngine) => engine.specialTiles.filter((t) => t.defId === 'WallCrystal' && t.hp > 0);
const tagged = (engine: GameEngine) => engine.units.filter((u) => u.tags.includes(UnitTag.ObjectiveTarget));

function walkable(grid: TerrainGrid, from: Cell, to: Cell): boolean {
    const seen = new Set<string>([key(from)]);
    const queue: Cell[] = [from];
    for (let i = 0; i < queue.length; i++) {
        const c = queue[i]!;
        if (c.col === to.col && c.row === to.row) return true;
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            const next = { col: c.col + dc, row: c.row + dr };
            if (next.col < 0 || next.row < 0 || next.col >= grid.width || next.row >= grid.height) continue;
            if (seen.has(key(next)) || !passable(grid, next)) continue;
            seen.add(key(next));
            queue.push(next);
        }
    }
    return false;
}

function placeHeroesAt(engine: GameEngine, cell: Cell): void {
    for (const h of heroes(engine)) {
        h.x = (cell.col + 0.5) * CELL_SIZE;
        h.y = (cell.row + 0.5) * CELL_SIZE;
        h.clearMovement();
    }
}

/** Heroes can't die, and stand by the altar crystal until it is purified. */
function purify(engine: GameEngine): void {
    for (const h of heroes(engine)) h.tags = [...h.tags, UnitTag.Invincible];
    placeHeroesAt(engine, { col: CHAPEL_ALTAR_CRYSTAL_CELL.col - 2, row: CHAPEL_ALTAR_CRYSTAL_CELL.row });
    let guard = 0;
    while (!engine.isObjectiveCompleted(CHAPEL_PURIFY_OBJECTIVE_ID) && guard++ < Math.round((2 * ROUND_DURATION) / FIXED_DT)) step(engine);
}

describe('The Chapel Wing', () => {
    it('is enabled, builds its terrain and can be walked from the entry to the altar, every spawn box and the north gap', () => {
        expect(MISSION_MAP[CHAPEL_WING_MISSION_ID]).toBe(CHAPEL_WING);
        expect(CHAPEL_WING.disabled).toBeFalsy();
        const grid = CHAPEL_WING.createTerrain();
        expect([grid.width, grid.height]).toEqual([44, 22]);
        expect(walkable(grid, CHAPEL_WING.entryCell, CHAPEL_WING.exitCell!)).toBe(true);
        expect(CHAPEL_WING.exitCell!.row).toBeLessThanOrEqual(1);
        expect(walkable(grid, CHAPEL_WING.entryCell, { col: CHAPEL_ALTAR_CRYSTAL_CELL.col - 1, row: CHAPEL_ALTAR_CRYSTAL_CELL.row })).toBe(true);
        for (const [name, rect] of Object.entries(CHAPEL_ONSLAUGHT_BOXES)) {
            const open: Cell[] = [];
            for (let col = rect.minCol; col <= rect.maxCol; col++) {
                for (let row = rect.minRow; row <= rect.maxRow; row++) if (passable(grid, { col, row })) open.push({ col, row });
            }
            expect(open.length, name).toBeGreaterThanOrEqual(6);
            expect(walkable(grid, CHAPEL_WING.entryCell, open[0]!), name).toBe(true);
        }
    });

    it('furnishes the chapel: a pew on every stone pew cell, the altar on its Brick block, and every doodad known', () => {
        const engine = startBattle();
        const grid = CHAPEL_WING.createTerrain();
        for (const d of engine.doodads) expect(getDoodadDef(d.defId), d.defId).toBeDefined();
        const pews = engine.doodads.filter((d) => d.defId.startsWith('Pew'));
        expect(pews.map((d) => key(d)).sort()).toEqual(CHAPEL_PEW_CELLS.map(key).sort());
        for (const c of CHAPEL_PEW_CELLS) expect(grid.get(c.col, c.row), key(c)).toBe(TerrainType.Rock);
        const altar = engine.doodads.filter((d) => d.defId === 'Altar');
        expect(altar).toHaveLength(1);
        expect(new Set(altar[0]!.anchors)).toEqual(new Set([TerrainType.Brick]));
        // Nothing is dropped on its first tick: every doodad sits on the ground it was placed on.
        const before = engine.doodads.length;
        engine.state.doodadManager.tick();
        expect(engine.doodads).toHaveLength(before);
        engine.destroy();
    });

    it('starts with only the two entry crystals lit; the chapel wall crystals are dormant and the altar flanks locked', () => {
        const engine = startBattle();
        const lit = wallCrystals(engine).filter((t) => !t.dormant);
        expect(lit.map(key).sort()).toEqual(CHAPEL_ENTRY_CRYSTAL_CELLS.map(key).sort());
        for (const c of CHAPEL_PEW_CRYSTAL_CELLS) {
            const tile = wallCrystals(engine).find((t) => t.col === c.col && t.row === c.row);
            expect(tile, key(c)).toBeDefined();
            expect(tile!.dormant).toBe(true);
            expect(tile!.activationLocked).toBeFalsy();
        }
        for (const c of CHAPEL_ALTAR_FLANK_CELLS) {
            const tile = wallCrystals(engine).find((t) => t.col === c.col && t.row === c.row)!;
            expect(tile.dormant).toBe(true);
            expect(tile.activationLocked).toBe(true);
        }
        expect(engine.specialTiles.filter((t) => t.defId === 'CorruptedCrystal').map(key)).toEqual([key(CHAPEL_ALTAR_CRYSTAL_CELL)]);
        // The exit and the onslaught stay hidden until their turn.
        const rows = engine.getBattleObjectiveRows().map((r) => r.id);
        expect(rows).toContain(CHAPEL_PURIFY_OBJECTIVE_ID);
        expect(rows).not.toContain(CHAPEL_ONSLAUGHT_OBJECTIVE_ID);
        expect(rows).not.toContain(CASTLE_EXIT_OBJECTIVE_ID);
        engine.destroy();
    });

    it('lights the party spawn from the start, marks the crystal, and keeps wolf stacks asleep in the pews', () => {
        const engine = startBattle();
        // Every hero starts in FireLight from the door-jamb crystals.
        for (const h of heroes(engine)) {
            const c = cellOf(h);
            expect(engine.getLightIntensity(c.col, c.row, 'FireLight') ?? 0, key(c)).toBeGreaterThan(0);
        }
        // The purify objective's exclamation mark stands one tile east of the corrupted crystal.
        const purifyDef = CHAPEL_WING.battleObjectives.find((o) => o.id === CHAPEL_PURIFY_OBJECTIVE_ID)!;
        expect(purifyDef.showObjectiveMarker?.target).toEqual({
            type: 'position',
            x: (CHAPEL_PURIFY_MARKER_CELL.col + 0.5) * CELL_SIZE,
            y: (CHAPEL_PURIFY_MARKER_CELL.row + 0.5) * CELL_SIZE,
        });
        expect(CHAPEL_PURIFY_MARKER_CELL).toEqual({ col: CHAPEL_ALTAR_CRYSTAL_CELL.col + 1, row: CHAPEL_ALTAR_CRYSTAL_CELL.row });
        // The pew crystals sit on pew stone, mirrored across the aisle.
        const pews = new Set(CHAPEL_PEW_CELLS.map(key));
        for (const c of CHAPEL_PEW_CRYSTAL_CELLS) {
            expect(pews.has(key(c)), key(c)).toBe(true);
            expect(CHAPEL_PEW_CRYSTAL_CELLS.some((m) => m.col === c.col && m.row === 20 - c.row), key(c)).toBe(true);
        }
        // Sleeping wolf stacks in the pews; with nobody near they stay asleep.
        const sleepers = () => engine.units.filter((u) => u.isAlive() && u.unitAITreeId === 'sentryPatrol');
        expect(sleepers()).toHaveLength(CHAPEL_PEW_WOLF_CELLS.length);
        runSeconds(engine, 2);
        for (const w of sleepers()) expect(isSleepingSentry(w), key(cellOf(w))).toBe(true);
        // A hero walking up the gap between the pews to one wakes it (sight is checked on the sentry's own turn).
        const target = sleepers()[0]!;
        const at = cellOf(target);
        // (Not invincible: sentries, like every AI, ignore invincible units.)
        placeHeroesAt(engine, { col: at.col, row: at.row < CHAPEL_AXIS_ROW ? at.row + 2 : at.row - 2 });
        runSeconds(engine, ROUND_DURATION);
        expect(isSleepingSentry(target)).toBe(false);
        engine.destroy();
    });

    it('raises two lone wolves every half round until the chapel is purified, then none', () => {
        const engine = startBattle();
        for (const h of heroes(engine)) h.tags = [...h.tags, UnitTag.Invincible];
        const streamWolves = () =>
            engine.units.filter((u) => u.characterId === ENEMY_DARK_WOLF.characterId && u.unitAITreeId !== 'sentryPatrol' && !u.tags.includes(UnitTag.ObjectiveTarget));
        runSeconds(engine, CHAPEL_WOLF_STREAM_INTERVAL_ROUNDS * ROUND_DURATION + 0.5);
        const first = streamWolves();
        expect(first.length).toBeGreaterThanOrEqual(CHAPEL_WOLF_STREAM_COUNT);
        for (const w of first) expect(w.stackSize ?? 1).toBe(1);
        purify(engine);
        const atPurify = new Set(streamWolves().map((u) => u.id));
        runSeconds(engine, 2 * ROUND_DURATION);
        expect(streamWolves().filter((u) => !atPurify.has(u.id))).toHaveLength(0);
        engine.destroy();
    });

    it('holding the altar crystal for a round purifies it and springs the ambush; killing the onslaught opens the north gap', () => {
        const engine = startBattle();
        purify(engine);
        expect(engine.isObjectiveCompleted(CHAPEL_PURIFY_OBJECTIVE_ID)).toBe(true);

        // Note every tagged token as it rises, with the cell it rose in.
        const risen = new Map<string, { unit: Unit; cell: Cell }>();
        const noteNew = () => {
            for (const u of tagged(engine)) if (!risen.has(u.id)) risen.set(u.id, { unit: u, cell: cellOf(u) });
        };
        runSeconds(engine, Math.max(CHAPEL_ONSLAUGHT.durationSeconds, CHAPEL_LIGHTS_OUT_FLICKER_SECONDS) + 2, noteNew);

        // Lights out for good, except the altar flanks.
        const flanks = new Set(CHAPEL_ALTAR_FLANK_CELLS.map(key));
        for (const t of wallCrystals(engine)) {
            expect(t.activationLocked, key(t)).toBe(true);
            expect(t.dormant, key(t)).toBe(!flanks.has(key(t)));
        }
        // A hero beside a dark crystal cannot relight it.
        const entryCrystal = CHAPEL_ENTRY_CRYSTAL_CELLS[0]!;
        placeHeroesAt(engine, { col: entryCrystal.col + 1, row: entryCrystal.row });
        runSeconds(engine, 3, noteNew);
        expect(wallCrystals(engine).find((t) => key(t) === key(entryCrystal))!.dormant).toBe(true);

        // The purified crystal is a cave Crystal whose DayLight reaches only about a 5x5 round the altar.
        const crystal = engine.specialTiles.find((t) => key(t) === key(CHAPEL_ALTAR_CRYSTAL_CELL) && t.hp > 0)!;
        expect(crystal.defId).toBe('Crystal');
        expect(engine.getLightIntensity(crystal.col, crystal.row, 'DayLight')!).toBeGreaterThan(0);
        expect(engine.getLightIntensity(crystal.col - 1, crystal.row, 'DayLight')!).toBeGreaterThan(0);
        const grid = engine.terrainManager!.grid;
        for (let row = 0; row < grid.height; row++) {
            for (let col = 0; col < grid.width; col++) {
                if ((engine.getLightIntensity(col, row, 'DayLight') ?? 0) <= 0) continue;
                expect(chebyshev({ col, row }, crystal), `${col},${row}`).toBeLessThanOrEqual(CHAPEL_ALTAR_DAYLIGHT_RADIUS);
            }
        }

        // The onslaught: every token rose inside one of the three boxes; every box sent a husk mid-wave, and the north
        // and south boxes one more at the end.
        const tokens = [...risen.values()];
        expect(CHAPEL_ONSLAUGHT_TOTAL).toBe(23);
        expect(tokens).toHaveLength(CHAPEL_ONSLAUGHT_TOTAL);
        const boxes = Object.values(CHAPEL_ONSLAUGHT_BOXES);
        for (const { unit, cell } of tokens) expect(boxes.some((b) => inRect(cell, b)), `${unit.characterId} ${key(cell)}`).toBe(true);
        const husksIn = (rect: SpawnRect) =>
            tokens.filter(({ unit, cell }) => unit.characterId === ENEMY_HUSK.characterId && inRect(cell, rect)).length;
        expect(husksIn(CHAPEL_ONSLAUGHT_BOXES.north)).toBe(2);
        expect(husksIn(CHAPEL_ONSLAUGHT_BOXES.south)).toBe(2);
        expect(husksIn(CHAPEL_ONSLAUGHT_BOXES.west)).toBe(1);

        // Killing them completes the onslaught and reveals the exit; nothing before that.
        expect(engine.getObjectiveProgress(CHAPEL_ONSLAUGHT_OBJECTIVE_ID)?.total).toBe(CHAPEL_ONSLAUGHT_TOTAL);
        expect(engine.isObjectiveCompleted(CHAPEL_ONSLAUGHT_OBJECTIVE_ID)).toBe(false);
        expect(engine.getBattleObjectiveRows().map((r) => r.id)).not.toContain(CASTLE_EXIT_OBJECTIVE_ID);
        for (const { unit } of tokens) if (unit.isAlive()) unit.takeDamage(unit.hp + 9999, null, engine.eventBus);
        runSeconds(engine, 0.5);
        expect(engine.isObjectiveCompleted(CHAPEL_ONSLAUGHT_OBJECTIVE_ID)).toBe(true);
        expect(engine.getBattleObjectiveRows().map((r) => r.id)).toContain(CASTLE_EXIT_OBJECTIVE_ID);

        // Reaching the north gap wins.
        placeHeroesAt(engine, CHAPEL_WING.exitCell!);
        let guard = 0;
        while (!engine.state.levelEventManager.isTerminal && guard++ < 300) step(engine);
        expect(engine.state.levelEventManager.getTerminalOutcome()).toEqual({ kind: 'victory', missionResult: 'victory' });
        engine.destroy();
    });
});
