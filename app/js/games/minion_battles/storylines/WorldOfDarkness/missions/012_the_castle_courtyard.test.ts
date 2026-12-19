import { describe, it, expect } from 'vitest';
import { GameEngine } from '../../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../../game/GameObject';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { TERRAIN_PROPERTIES, TerrainType } from '../../../terrain/TerrainType';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import { registerWorldOfDarknessSegments } from '../registerSegments';
import { WorldOfDarknessStoryline } from '../WorldOfDarkness';
import { ENEMY_DARK_WOLF, ENEMY_HUSK, ENEMY_IRON_WARDEN, ENEMY_THORNBINDER } from '../../../constants/enemyConstants';
import { SWARM_NEST_CHARACTER_ID } from '../../../game/lanternite/swarmNestTick';
import { isTileInZone } from '../../../terrain/zones';
import { CASTLE_APPROACH_ZONE } from '../MapSegments/61_49_castle_gate';
import { SLIME } from '../../../game/units/dark_animals/slime';
import { EAST_OF_THE_CAVE_MISSION_ID, WOLF_STACK_SIZE } from './011_east_of_the_cave';
import {
    APPROACH_WAVE_OPENING_INTERVAL_ROUNDS,
    APPROACH_WAVE_OPENING_START_ROUND,
    APPROACH_WAVE_OPENING_STACK_SIZE,
    APPROACH_WAVE_OPENING_WOLVES,
    APPROACH_WAVE_START_ROUND,
    APPROACH_WAVE_WOLVES,
    APPROACH_WOLF_REDUCTIONS,
    BRIDGE_CAMPFIRE_CELL,
    BRIDGE_PLAYER_SPAWN_POINTS,
    CORRIDOR_WOLF_CELLS,
    COURTYARD_ALWAYS_LIT_CRYSTALS,
    COURTYARD_MOVED_WALL_CRYSTALS,
    COURTYARD_NEST_CELLS,
    COURTYARD_PINNED_WALL_CRYSTALS,
    COURTYARD_POOL_COLUMN_LIGHTS,
    COURTYARD_SPAWNER_TOTAL,
    NEST_SWARMLING_STACK_SIZE,
    NORTH_PATH_AREA,
    NORTHEAST_NEST_CELL,
    NORTHWEST_NEST_CELL,
    OBJECTIVE_ATTUNE_CRYSTALS,
    OBJECTIVE_DESTROY_SPAWNERS,
    OBJECTIVE_REACH_NORTH_PATH,
    THE_CASTLE_COURTYARD,
    THE_CASTLE_COURTYARD_MISSION_ID,
} from './012_the_castle_courtyard';

registerWorldOfDarknessSegments();

function initMission(seed = 7, players = 1): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: seed });
    const terrainManager = new TerrainManager(THE_CASTLE_COURTYARD.createTerrain());
    const composed = THE_CASTLE_COURTYARD.composeMap();
    const ids = Array.from({ length: players }, (_, i) => `p${i + 1}`);
    THE_CASTLE_COURTYARD.initializeGameState(engine, {
        playerUnits: ids.map((playerId) => ({ playerId, name: playerId, portraitId: 'warrior' })),
        localPlayerId: 'p1',
        eventBus: engine.eventBus,
        equippedItemsByPlayer: Object.fromEntries(ids.map((id) => [id, ['004']])),
        terrainManager,
        terrainSegmentPOIs: composed?.pois,
        terrainSegmentZones: composed?.zones,
    });
    // The live session registers objectives alongside init (sessionEngineBinding).
    engine.registerBattleObjectives(THE_CASTLE_COURTYARD.battleObjectives ?? []);
    return engine;
}

function step(engine: GameEngine, ticks: number): void {
    for (let i = 0; i < ticks; i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
    }
}

const cellOf = (u: { x: number; y: number }) => ({ col: Math.floor(u.x / CELL_SIZE), row: Math.floor(u.y / CELL_SIZE) });

describe('The Castle Courtyard (012)', () => {
    it('follows East of the Cave in Chapter 3', () => {
        const ch3 = WorldOfDarknessStoryline.chapters?.find((c) => c.id === 'wod_ch3');
        // Other missions may be listed between them; the edge is what opens the Courtyard.
        const order = [EAST_OF_THE_CAVE_MISSION_ID, THE_CASTLE_COURTYARD_MISSION_ID].map((id) => ch3!.missionIds.indexOf(id));
        expect(order[0]).toBeGreaterThanOrEqual(0);
        expect(order[1]).toBeGreaterThan(order[0]!);
        expect(WorldOfDarknessStoryline.edges).toContainEqual(
            expect.objectContaining({ fromMissionId: EAST_OF_THE_CAVE_MISSION_ID, toMissionId: THE_CASTLE_COURTYARD_MISSION_ID }),
        );
    });

    it('lays out courtyard over gate, with the spawns on the bridge and the nests on open ground', () => {
        const composed = THE_CASTLE_COURTYARD.composeMap()!;
        expect(composed.cols).toBe(22);
        expect(composed.rows).toBe(44);
        const terrain = THE_CASTLE_COURTYARD.createTerrain();
        expect(terrain.get(BRIDGE_CAMPFIRE_CELL.col, BRIDGE_CAMPFIRE_CELL.row)).toBe(TerrainType.Dirt);
        for (const sp of BRIDGE_PLAYER_SPAWN_POINTS) {
            expect(terrain.get(sp.col, sp.row), `spawn (${sp.col},${sp.row})`).toBe(TerrainType.Dirt);
        }
        for (const cell of COURTYARD_NEST_CELLS) {
            expect(TERRAIN_PROPERTIES[terrain.get(cell.col, cell.row)].passable, `(${cell.col},${cell.row})`).toBe(true);
        }
    });

    it('starts the party on the bridge, with no campfire and no Iron Warden', () => {
        const engine = initMission(7, 4);
        const players = engine.units.filter((u) => u.isPlayerControlled());
        expect(players).toHaveLength(4);
        for (const p of players) {
            expect(BRIDGE_PLAYER_SPAWN_POINTS).toContainEqual(cellOf(p));
        }
        expect(engine.specialTiles.filter((t) => t.defId === 'Campfire')).toHaveLength(0);
        expect(engine.units.some((u) => u.characterId === ENEMY_IRON_WARDEN.characterId)).toBe(false);
        engine.destroy();
    });

    it('spreads dormant wall crystals along the walls, with the pinned cells and without the moved-away ones', () => {
        const engine = initMission();
        const crystals = engine.specialTiles.filter((t) => t.defId === 'WallCrystal');
        expect(crystals.length).toBeGreaterThan(5);
        const keys = crystals.map((c) => `${c.col},${c.row}`);
        expect(new Set(keys).size).toBe(keys.length);
        const alwaysLit = new Set(COURTYARD_ALWAYS_LIT_CRYSTALS.map((c) => `${c.col},${c.row}`));
        for (const c of crystals) {
            const key = `${c.col},${c.row}`;
            if (alwaysLit.has(key)) {
                expect(c.dormant, key).toBe(false);
                expect(c.emitsLight?.decayRate ?? 0, key).toBe(0);
            } else {
                expect(c.dormant, key).toBe(true);
            }
            expect(engine.terrainManager!.grid.isPassable(c.col * CELL_SIZE + 1, c.row * CELL_SIZE + 1)).toBe(false);
        }
        for (const cell of [...COURTYARD_PINNED_WALL_CRYSTALS, ...COURTYARD_ALWAYS_LIT_CRYSTALS]) {
            expect(keys, `(${cell.col},${cell.row})`).toContain(`${cell.col},${cell.row}`);
        }
        for (const move of COURTYARD_MOVED_WALL_CRYSTALS) {
            expect(keys).not.toContain(`${move.from.col},${move.from.row}`);
        }
        expect(COURTYARD_POOL_COLUMN_LIGHTS).toHaveLength(6);
        expect(COURTYARD_ALWAYS_LIT_CRYSTALS).toHaveLength(2);
        engine.destroy();
    });

    it('places only the two northern courtyard spawners, each marked with a "!"', () => {
        expect(COURTYARD_NEST_CELLS).toEqual([NORTHWEST_NEST_CELL, NORTHEAST_NEST_CELL]);
        expect(COURTYARD_SPAWNER_TOTAL).toBe(2);
        const destroy = THE_CASTLE_COURTYARD.battleObjectives?.find((o) => o.id === OBJECTIVE_DESTROY_SPAWNERS);
        expect(destroy?.showObjectiveMarker).toMatchObject({
            enable: true,
            target: { type: 'unitCharacterId', characterId: SWARM_NEST_CHARACTER_ID },
        });
    });

    it('has two spawners from the start; the objective counts each kill, and destroying them reveals the path north', () => {
        const engine = initMission();
        step(engine, 2);
        const nests = engine.units.filter((u) => u.characterId === SWARM_NEST_CHARACTER_ID && u.isAlive());
        expect(nests.map(cellOf)).toEqual(expect.arrayContaining([...COURTYARD_NEST_CELLS]));
        expect(nests).toHaveLength(COURTYARD_SPAWNER_TOTAL);
        const label = () => engine.getBattleObjectiveRows().find((r) => r.id === OBJECTIVE_DESTROY_SPAWNERS)?.label;
        const base = THE_CASTLE_COURTYARD.battleObjectives?.find((o) => o.id === OBJECTIVE_DESTROY_SPAWNERS)?.label;
        expect(label()).toBe(`${base} (0/${COURTYARD_SPAWNER_TOTAL})`);
        expect(engine.isObjectiveCompleted(OBJECTIVE_DESTROY_SPAWNERS)).toBe(false);
        expect(engine.state.levelEventManager.isTerminal).toBe(false);

        nests[0]!.takeDamage(10_000, null, engine.eventBus);
        step(engine, 2);
        expect(label()).toBe(`${base} (1/${COURTYARD_SPAWNER_TOTAL})`);
        expect(engine.isObjectiveCompleted(OBJECTIVE_DESTROY_SPAWNERS)).toBe(false);

        expect(engine.getBattleObjectiveRows().some((r) => r.id === OBJECTIVE_REACH_NORTH_PATH)).toBe(false);
        for (const nest of nests) if (nest.isAlive()) nest.takeDamage(10_000, null, engine.eventBus);
        expect(nests.every((n) => !n.isAlive())).toBe(true);
        step(engine, 20);
        expect(label()).toBe(`${base} (${COURTYARD_SPAWNER_TOTAL}/${COURTYARD_SPAWNER_TOTAL})`);
        expect(engine.isObjectiveCompleted(OBJECTIVE_DESTROY_SPAWNERS)).toBe(true);
        expect(engine.getBattleObjectiveRows()).toContainEqual(
            expect.objectContaining({ id: OBJECTIVE_REACH_NORTH_PATH, completed: false }),
        );
        // Not won yet: the party still has to reach the path north.
        expect(engine.state.levelEventManager.isTerminal).toBe(false);
        engine.destroy();
    });

    it('wins once the whole party stands on the path north, after the spawners fall', () => {
        const engine = initMission(7, 2);
        step(engine, 2);
        const players = engine.units.filter((u) => u.isPlayerControlled());
        const moveTo = (cells: { col: number; row: number }[]) =>
            players.forEach((p, i) => {
                const cell = cells[i % cells.length]!;
                p.x = (cell.col + 0.5) * CELL_SIZE;
                p.y = (cell.row + 0.5) * CELL_SIZE;
            });
        const pathCells = [
            { col: NORTH_PATH_AREA.col, row: NORTH_PATH_AREA.row },
            { col: NORTH_PATH_AREA.col + NORTH_PATH_AREA.width - 1, row: NORTH_PATH_AREA.row + NORTH_PATH_AREA.height - 1 },
        ];
        const terrain = THE_CASTLE_COURTYARD.createTerrain();
        for (let c = NORTH_PATH_AREA.col; c < NORTH_PATH_AREA.col + NORTH_PATH_AREA.width; c++) {
            for (let r = NORTH_PATH_AREA.row; r < NORTH_PATH_AREA.row + NORTH_PATH_AREA.height; r++) {
                expect(TERRAIN_PROPERTIES[terrain.get(c, r)].passable, `(${c},${r})`).toBe(true);
            }
        }
        const stepHealthy = (n: number) => {
            for (let i = 0; i < n; i++) {
                for (const p of players) p.hp = p.maxHp;
                step(engine, 1);
            }
        };

        // Standing there first does nothing: the objective is not revealed yet.
        moveTo(pathCells);
        stepHealthy(20);
        expect(engine.isObjectiveCompleted(OBJECTIVE_REACH_NORTH_PATH)).toBe(false);

        for (const nest of engine.units.filter((u) => u.characterId === SWARM_NEST_CHARACTER_ID)) {
            nest.takeDamage(10_000, null, engine.eventBus);
        }
        // One hero outside the area keeps it open.
        moveTo([pathCells[0]!, BRIDGE_CAMPFIRE_CELL]);
        stepHealthy(20);
        expect(engine.isObjectiveCompleted(OBJECTIVE_DESTROY_SPAWNERS)).toBe(true);
        expect(engine.isObjectiveCompleted(OBJECTIVE_REACH_NORTH_PATH)).toBe(false);
        expect(engine.state.levelEventManager.isTerminal).toBe(false);

        moveTo(pathCells);
        let guard = 0;
        while (!engine.state.levelEventManager.isTerminal && guard++ < 60) stepHealthy(1);
        expect(engine.isObjectiveCompleted(OBJECTIVE_REACH_NORTH_PATH)).toBe(true);
        expect(engine.state.levelEventManager.getTerminalOutcome()).toEqual({ kind: 'victory', missionResult: 'victory' });
        // The optional objective was never done, and the win did not need it.
        expect(engine.isObjectiveCompleted(OBJECTIVE_ATTUNE_CRYSTALS)).toBe(false);
        engine.destroy();
    });

    it('draws the crystal objective as a bar with a wolf icon at each approach-wave threshold', () => {
        const engine = initMission();
        step(engine, 2);
        const bar = () => engine.getBattleObjectiveRows().find((r) => r.id === OBJECTIVE_ATTUNE_CRYSTALS)?.progressBar;
        const crystals = engine.specialTiles.filter((t) => t.defId === 'WallCrystal');
        expect(bar()).toMatchObject({ current: crystals.filter((c) => !c.dormant).length, total: crystals.length });
        expect(bar()?.milestones).toEqual(
            [...APPROACH_WOLF_REDUCTIONS]
                .sort((a, b) => a.fraction - b.fraction)
                .map((r) => ({ fraction: r.fraction, characterId: ENEMY_DARK_WOLF.characterId, creatures: r.creatures, reached: false })),
        );
        // Every approach wolf has a threshold.
        expect(APPROACH_WOLF_REDUCTIONS.reduce((n, r) => n + r.creatures, 0)).toBe(
            APPROACH_WAVE_OPENING_WOLVES * APPROACH_WAVE_OPENING_STACK_SIZE + APPROACH_WAVE_WOLVES * WOLF_STACK_SIZE,
        );

        for (const c of crystals) c.dormant = false;
        step(engine, 2);
        expect(bar()?.milestones.every((m) => m.reached)).toBe(true);
        engine.destroy();
    });

    it('lists "attune all of the crystals" as an optional objective from the start, and checks it off once every crystal is awake', () => {
        const engine = initMission();
        step(engine, 2);
        const row = () => engine.getBattleObjectiveRows().find((r) => r.id === OBJECTIVE_ATTUNE_CRYSTALS);
        const crystals = engine.specialTiles.filter((t) => t.defId === 'WallCrystal');
        const lit = crystals.filter((c) => !c.dormant).length;
        expect(row()).toMatchObject({ optional: true, completed: false });
        expect(row()?.label.endsWith(`(${lit}/${crystals.length})`)).toBe(true);

        for (const c of crystals) c.dormant = false;
        step(engine, 2);
        expect(row()?.completed).toBe(true);
        expect(row()?.label.endsWith(`(${crystals.length}/${crystals.length})`)).toBe(true);
        expect(engine.getOptionalObjectiveRows()).toEqual([
            expect.objectContaining({ id: OBJECTIVE_ATTUNE_CRYSTALS, completed: true }),
        ]);
        // Optional only: the spawners still stand, so the mission is not won.
        expect(engine.state.levelEventManager.isTerminal).toBe(false);
        engine.destroy();
    });

    it('a one-wolf stack rises every other round from round 2, and from round 3 a two-wolf stack every round, and no slimes', () => {
        const engine = initMission();
        const zone = THE_CASTLE_COURTYARD.composeMap()!.zones.find((z) => z.id === CASTLE_APPROACH_ZONE.id)!;
        expect(zone).toBeDefined();
        const player = engine.units.find((u) => u.isPlayerControlled())!;
        const wolves = () => engine.units.filter((u) => u.characterId === ENEMY_DARK_WOLF.characterId);
        const inZone = (u: { x: number; y: number; characterId: string }) => {
            const { col, row } = cellOf(u);
            expect(isTileInZone(zone, col, row), `${u.characterId} at (${col},${row})`).toBe(true);
        };
        const thornbinders = () => engine.units.filter((u) => u.characterId === ENEMY_THORNBINDER.characterId);
        const waveWolves = () => wolves().filter((u) => {
            const { col, row } = cellOf(u);
            return isTileInZone(zone, col, row);
        });
        // The lone hero would be overrun; keep them standing so the battle runs on.
        const stepAlive = () => {
            player.hp = player.maxHp;
            step(engine, 1);
        };

        step(engine, 2);
        expect(thornbinders()).toHaveLength(0);
        expect(engine.roundNumber).toBeLessThan(APPROACH_WAVE_OPENING_START_ROUND);
        expect(waveWolves()).toHaveLength(0);
        expect(engine.units.some((u) => u.characterId === SLIME.characterId)).toBe(false);
        const beforeOpening = new Set(wolves().map((u) => u.id));

        let guard = 0;
        while (engine.roundNumber < APPROACH_WAVE_OPENING_START_ROUND && guard++ < 3000) stepAlive();
        // The opening stack lands one tick after round 2 begins.
        stepAlive();
        expect(engine.roundNumber).toBe(APPROACH_WAVE_OPENING_START_ROUND);
        const opening = wolves().filter((u) => !beforeOpening.has(u.id));
        expect(opening).toHaveLength(APPROACH_WAVE_OPENING_WOLVES);
        for (const wolf of opening) {
            expect(wolf.stackSize).toBe(APPROACH_WAVE_OPENING_STACK_SIZE);
            inZone(wolf);
        }
        expect(engine.units.some((u) => u.characterId === SLIME.characterId)).toBe(false);
        const afterOpening = new Set(wolves().map((u) => u.id));

        guard = 0;
        while (engine.roundNumber < APPROACH_WAVE_START_ROUND && guard++ < 3000) stepAlive();
        // The follow-up wave lands one tick after round 3 begins; the opening wave skips round 3.
        stepAlive();
        expect(engine.roundNumber).toBe(APPROACH_WAVE_START_ROUND);
        expect(APPROACH_WAVE_START_ROUND).toBe(APPROACH_WAVE_OPENING_START_ROUND + 1);

        const arrived = wolves().filter((u) => !afterOpening.has(u.id));
        expect(arrived).toHaveLength(APPROACH_WAVE_WOLVES);
        expect(engine.units.some((u) => u.characterId === SLIME.characterId)).toBe(false);
        for (const wolf of arrived) expect(wolf.stackSize).toBe(WOLF_STACK_SIZE);
        for (const u of arrived) inZone(u);
        const afterRound3 = new Set(wolves().map((u) => u.id));

        // The opening wave's next round: both waves rise together.
        const bothRound = APPROACH_WAVE_OPENING_START_ROUND + APPROACH_WAVE_OPENING_INTERVAL_ROUNDS;
        guard = 0;
        while (engine.roundNumber < bothRound && guard++ < 3000) stepAlive();
        stepAlive();
        expect(engine.roundNumber).toBe(bothRound);
        const both = wolves().filter((u) => !afterRound3.has(u.id));
        expect(both).toHaveLength(APPROACH_WAVE_OPENING_WOLVES + APPROACH_WAVE_WOLVES);
        expect(both.map((u) => u.stackSize).sort()).toEqual([APPROACH_WAVE_OPENING_STACK_SIZE, WOLF_STACK_SIZE]);
        for (const u of both) inZone(u);
        expect(engine.units.some((u) => u.characterId === SLIME.characterId)).toBe(false);
        expect(thornbinders()).toHaveLength(0);
        engine.destroy();
    });

    it('starts two wolves in the entrance corridor, with its husk one cell north of them, heading south first', () => {
        const engine = initMission();
        const wolves = engine.units.filter((u) => u.characterId === ENEMY_DARK_WOLF.characterId);
        expect(wolves.map(cellOf)).toEqual(expect.arrayContaining([...CORRIDOR_WOLF_CELLS]));
        expect(wolves).toHaveLength(CORRIDOR_WOLF_CELLS.length);
        for (const wolf of wolves) expect(wolf.stackSize ?? 1).toBe(1);

        // The husk stands on the seam between the wolves' columns, one row north of them.
        const wolfRow = CORRIDOR_WOLF_CELLS[0].row;
        const seamX = (CORRIDOR_WOLF_CELLS[0].col + 1) * CELL_SIZE;
        const husk = engine.units.find(
            (u) => u.characterId === ENEMY_HUSK.characterId && u.x === seamX && cellOf(u).row === wolfRow - 1,
        );
        expect(husk).toBeDefined();
        // Its first patrol leg leads south, past the wolves towards the bridge.
        const ctx = husk!.aiContext as { waypoints?: { x: number; y: number }[]; waypointIndex?: number };
        const waypoints = ctx.waypoints ?? [];
        const first = waypoints[ctx.waypointIndex ?? 0];
        const next = first && first.y === husk!.y ? waypoints[((ctx.waypointIndex ?? 0) + 1) % waypoints.length] : first;
        expect(next!.x).toBe(seamX);
        expect(next!.y).toBeGreaterThan(husk!.y);
        expect(Math.floor(next!.y / CELL_SIZE)).toBeGreaterThan(wolfRow);
        engine.destroy();
    });

    it('the spawners raise swarmlings in stacks', () => {
        const engine = initMission();
        const player = engine.units.find((u) => u.isPlayerControlled())!;
        const swarmlingsNow = () => engine.units.filter((u) => u.characterId === 'swarmling' && u.isAlive());
        let guard = 0;
        // Stop at the first burst, before the corridor wolves can thin a stack.
        while (engine.gameTime < 8 && swarmlingsNow().length === 0 && guard++ < 3000) {
            player.hp = player.maxHp;
            step(engine, 1);
        }
        const swarmlings = swarmlingsNow();
        expect(swarmlings.length).toBeGreaterThan(0);
        for (const s of swarmlings) expect(s.stackSize).toBe(NEST_SWARMLING_STACK_SIZE);
        engine.destroy();
    });

    it('lighting the castle takes approach wolves away: one at 50%, the opening wave at 75%, the rest at 100%', () => {
        const engine = initMission();
        const zone = THE_CASTLE_COURTYARD.composeMap()!.zones.find((z) => z.id === CASTLE_APPROACH_ZONE.id)!;
        const player = engine.units.find((u) => u.isPlayerControlled())!;
        const crystals = engine.specialTiles.filter((t) => t.defId === 'WallCrystal');
        const lightTo = (fraction: number) => {
            const target = Math.ceil(crystals.length * fraction - 1e-9);
            for (const c of crystals) {
                if (crystals.filter((x) => !x.dormant).length >= target) break;
                c.dormant = false;
            }
        };
        const waveWolves = (known: Set<string>) =>
            engine.units.filter((u) => {
                if (u.characterId !== ENEMY_DARK_WOLF.characterId || known.has(u.id)) return false;
                const { col, row } = cellOf(u);
                return isTileInZone(zone, col, row);
            });
        const known = () => new Set(engine.units.map((u) => u.id));
        const runToRound = (round: number) => {
            let guard = 0;
            while (engine.roundNumber < round && guard++ < 3000) {
                player.hp = player.maxHp;
                step(engine, 1);
            }
            // Waves land one tick after the round begins.
            player.hp = player.maxHp;
            step(engine, 1);
        };

        // 50%: the every-round stack is one wolf short; the opening single still rises.
        lightTo(0.5);
        step(engine, 2);
        let before = known();
        runToRound(APPROACH_WAVE_OPENING_START_ROUND);
        expect(waveWolves(before).map((u) => u.stackSize ?? 1)).toEqual([APPROACH_WAVE_OPENING_STACK_SIZE]);
        before = known();
        runToRound(APPROACH_WAVE_START_ROUND);
        expect(waveWolves(before).map((u) => u.stackSize ?? 1)).toEqual([WOLF_STACK_SIZE - 1]);

        // 75%: the opening wave stops too, so its round brings only the single from the every-round wave.
        lightTo(0.75);
        before = known();
        runToRound(APPROACH_WAVE_OPENING_START_ROUND + APPROACH_WAVE_OPENING_INTERVAL_ROUNDS);
        expect(waveWolves(before).map((u) => u.stackSize ?? 1)).toEqual([1]);

        // 100%: no approach wolves at all.
        lightTo(1);
        before = known();
        runToRound(APPROACH_WAVE_OPENING_START_ROUND + APPROACH_WAVE_OPENING_INTERVAL_ROUNDS * 2);
        expect(waveWolves(before)).toEqual([]);
        engine.destroy();
    });
});
