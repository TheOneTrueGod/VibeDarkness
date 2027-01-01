/**
 * The Fallen King, his ghosts and a torn shadow as units, on full engine ticks: he can cast all his scripts name,
 * nothing hurts him, he comes up in front of the dark in every room, and a round at the altar can be won.
 */
import { afterEach, describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import { getAbility } from '../../abilities/AbilityRegistry';
import { ENEMY_FALLEN_KING, ENEMY_FALLEN_KING_LAST } from '../../constants/enemyConstants';
import { getBattleVariable, setBattleVariable } from '../../game/battleVariables';
import type { GameEngine } from '../../game/GameEngine';
import type { DarkEdge } from '../../game/lighting/pitchDark';
import { LightSource } from '../../game/lightSources/LightSource';
import { listTornShadows, tearShadow } from '../../game/tornShadows/tornShadowOps';
import { createUnitFromSpawnConfig } from '../../game/units';
import type { Unit } from '../../game/units/Unit';
import { attackScriptAbilityIds } from '../../game/units/unitAI/scriptedBoss/attackScript';
import { findEnemies } from '../../game/units/unitAI/utils';
import { getUnitDefEntry, type UnitDefId } from '../../game/units/unit_defs/unitDef';
import type { EnemySpawnDef } from '../../storylines/types';
import type { CastleSegment } from '../../storylines/WorldOfDarkness/MapSegments/castle/castleSegment';
import { SEGMENT_61_44_THRONE_ROOM } from '../../storylines/WorldOfDarkness/MapSegments/castle/61_44_throne_room';
import { SEGMENT_61_45_CHASM_BRIDGE } from '../../storylines/WorldOfDarkness/MapSegments/castle/61_45_chasm_bridge';
import { SEGMENT_61_46_GREAT_HALL } from '../../storylines/WorldOfDarkness/MapSegments/castle/61_46_great_hall';
import { SEGMENT_62_46_CHAPEL_NAVE } from '../../storylines/WorldOfDarkness/MapSegments/castle/62_46_chapel_nave';
import { SEGMENT_63_46_CHAPEL_ALTAR } from '../../storylines/WorldOfDarkness/MapSegments/castle/63_46_chapel_altar';
import { WALL_CRYSTAL_TILE_DEFAULTS } from '../../storylines/specialTileDefs';
import { buildTinyBattleEngine, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../testing/runner/SimulationRunner';
import { buildBossProgress } from '../../ui/pages/battlePhase/useBossHudPolling';
import {
    ALTAR_PULSES_VARIABLE,
    KING_ALTAR,
    KING_BANDS,
    KING_BOARD_DARK_VARIABLE,
    KING_CHARACTER_ID,
    KING_GHOST_CHARACTER_ID,
    KING_GHOST_HP,
    KING_LAST_CHARACTER_ID,
    KING_LONG_SEVER_ID,
    KING_ROOM_VARIABLE,
    KING_ROOMS_ONE,
    KING_ROOMS_TWO,
    KING_SHADOWS_EATEN_VARIABLE,
    KING_SHADOWS_HOME_VARIABLE,
    KING_SHADOWS_OUT_VARIABLE,
    KING_TORN_SHADOW,
    TORN_SHADOW_CHARACTER_ID,
} from './kingConstants';
import { KING_LAST_SCRIPT, KING_SCRIPT, KING_SPROUT_POINTS } from './kingScripts';

interface Spot {
    x: number;
    y: number;
}

const KINGS = [
    { spawn: ENEMY_FALLEN_KING, script: KING_SCRIPT },
    { spawn: ENEMY_FALLEN_KING_LAST, script: KING_LAST_SCRIPT },
];
const SEGMENT_TILES = 22;
const PART_ONE = { rooms: [SEGMENT_61_44_THRONE_ROOM, SEGMENT_61_45_CHASM_BRIDGE], down: true };
const PART_TWO = { rooms: [SEGMENT_61_46_GREAT_HALL, SEGMENT_62_46_CHAPEL_NAVE, SEGMENT_63_46_CHAPEL_ALTAR], down: false };

const engines: GameEngine[] = [];
afterEach(() => {
    getUnitDefEntry(KING_CHARACTER_ID)!.attackScript = KING_SCRIPT;
    getUnitDefEntry(KING_LAST_CHARACTER_ID)!.attackScript = KING_LAST_SCRIPT;
    for (const engine of engines.splice(0)) engine.destroy();
});

/** A battle on bare floor, or on the floor and walls of a mission's rooms. */
function battle(
    spawn: EnemySpawnDef,
    { kingAt, heroSpots, map, cols = 30, rows = 22 }: {
        kingAt: Spot;
        heroSpots: readonly Spot[];
        map?: { rooms: readonly CastleSegment[]; down: boolean };
        cols?: number;
        rows?: number;
    },
) {
    const [gridW, gridH] = map
        ? [SEGMENT_TILES * (map.down ? 1 : map.rooms.length), SEGMENT_TILES * (map.down ? map.rooms.length : 1)]
        : [cols, rows];
    const engine = buildTinyBattleEngine({ gridW, gridH, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    map?.rooms.forEach((room, i) => {
        const at = { col: map.down ? 0 : i * SEGMENT_TILES, row: map.down ? i * SEGMENT_TILES : 0 };
        room.terrain.forEach((line, row) =>
            line.forEach((type, col) => engine.terrainManager!.grid.set(at.col + col, at.row + row, type)),
        );
    });
    engine.terrainManager!.clearPathCache();
    const heroes = heroSpots.map((at, i) =>
        spawnTinyPlayerUnit(engine, { playerId: i === 0 ? TINY_BATTLE_PLAYER_ID : `p${i + 1}`, ...at, abilities: [] }),
    );
    const king = createUnitFromSpawnConfig({ ...spawn, ...kingAt, ownerId: 'ai' }, engine.eventBus, engine);
    engine.addUnit(king, 'initialGameSpawn');
    const casts: string[] = [];
    engine.eventBus.on('ability_used', ({ unitId, abilityId }) => {
        if (unitId === king.id) casts.push(abilityId);
    });
    return { engine, heroes, king, casts };
}

/** Let world time pass until `done`, for `seconds` at most. Heroes pass whenever they are asked for an order. */
function run(engine: GameEngine, seconds: number, each?: () => void, done?: () => boolean): void {
    const until = engine.gameTime + seconds - 1e-6;
    for (let i = 0; engine.gameTime < until && !done?.(); i++) {
        if (i > seconds * 60 * 4 + 60) throw new Error('the battle does not go on');
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
        each?.();
    }
}

function burnLightAt(engine: GameEngine, at: Spot): void {
    const [amount, radius] = [6, 3];
    engine.addLightSource(new LightSource({
        ...at,
        lightAmount: amount,
        radius,
        decay: { roundCreated: 1, initialLightAmount: amount, initialRadius: radius, roundsTotal: 99, noDecay: true },
    }));
    engine.setMissionLightConfig(true, 0);
}

describe('his scripts', () => {
    const cases = KINGS.flatMap(({ spawn, script }) => attackScriptAbilityIds(script).map((id) => ({ id, spawn })));

    it.each(cases)('$id is an ability, and $spawn.characterId can cast it', ({ id, spawn }) => {
        expect(getAbility(id)).toBeDefined();
        expect(spawn.abilities).toContain(id);
        getUnitDefEntry(spawn.characterId as UnitDefId)!.attackScript = { stalkStopPx: 130, phases: [{ loop: [{ cast: id }, { stalk: 60 }] }] };
        const hero = { x: 700, y: 420 };
        const { engine, casts } = battle(spawn, { kingAt: { x: 500, y: 420 }, heroSpots: [hero] });
        // Eclipse wants a light in reach.
        burnLightAt(engine, hero);
        run(engine, 1);
        expect(casts).toEqual([id]);
    });
});

describe('nobody can hurt him', () => {
    const stages: [string, EnemySpawnDef, Record<string, number>][] = [
        ['on his throne', ENEMY_FALLEN_KING, {}],
        ['on the board', ENEMY_FALLEN_KING, { [KING_ROOM_VARIABLE]: KING_ROOMS_ONE.board }],
        ['once the board is dark', ENEMY_FALLEN_KING, { [KING_ROOM_VARIABLE]: KING_ROOMS_ONE.board, [KING_BOARD_DARK_VARIABLE]: 1 }],
        ['in the great hall', ENEMY_FALLEN_KING_LAST, {}],
        ['in the churchyard', ENEMY_FALLEN_KING_LAST, { [KING_ROOM_VARIABLE]: KING_ROOMS_TWO.yard }],
        ['in the nave', ENEMY_FALLEN_KING_LAST, { [KING_ROOM_VARIABLE]: KING_ROOMS_TWO.nave }],
        ['at the altar', ENEMY_FALLEN_KING_LAST, { [KING_ROOM_VARIABLE]: KING_ROOMS_TWO.altar }],
        ['while he staggers', ENEMY_FALLEN_KING_LAST, { [KING_ROOM_VARIABLE]: KING_ROOMS_TWO.altar, [ALTAR_PULSES_VARIABLE]: 1 }],
    ];

    it.each(stages)('%s', (_name, spawn, variables) => {
        const { engine, king, heroes } = battle(spawn, { kingAt: { x: 500, y: 420 }, heroSpots: [{ x: 700, y: 420 }] });
        const hero = heroes[0]!;
        for (const [id, value] of Object.entries(variables)) setBattleVariable(engine, id, value);
        const strike = (): void => {
            hero.hp = hero.maxHp;
            expect(king.takeDamage(1000, hero.id, engine.eventBus)).toBe(0);
            expect(findEnemies(hero, engine.units).some((u) => u.id === king.id)).toBe(false);
        };
        run(engine, 4, strike);
        expect(king.hp).toBe(king.maxHp);
        expect(king.isAlive()).toBe(true);
    });
});

describe('from room to room', () => {
    it.each(Object.entries({ board: PART_ONE, yard: PART_TWO, nave: PART_TWO, altar: PART_TWO }))(
        'there is floor wherever he may come up: %s',
        (room, map) => {
            const spawn = map === PART_ONE ? ENEMY_FALLEN_KING : ENEMY_FALLEN_KING_LAST;
            const { engine } = battle(spawn, { kingAt: { x: 420, y: 420 }, heroSpots: [], map });
            for (const { x, y } of KING_SPROUT_POINTS[room as keyof typeof KING_SPROUT_POINTS]) {
                expect(engine.terrainManager!.isPassable(x, y), `${x}, ${y}`).toBe(true);
            }
        },
    );

    /** The edge where it waits before the room's first light dies. */
    it.each<[keyof typeof KING_SPROUT_POINTS, EnemySpawnDef, typeof PART_ONE, number, DarkEdge, Spot]>([
        ['board', ENEMY_FALLEN_KING, PART_ONE, KING_ROOMS_ONE.board, { axis: 'y', atPx: 1000 }, { x: 440, y: 1300 }],
        ['yard', ENEMY_FALLEN_KING_LAST, PART_TWO, KING_ROOMS_TWO.yard, { axis: 'x', atPx: 860 }, { x: 1100, y: 420 }],
        ['nave', ENEMY_FALLEN_KING_LAST, PART_TWO, KING_ROOMS_TWO.nave, { axis: 'x', atPx: 1200 }, { x: 1500, y: 420 }],
        ['altar', ENEMY_FALLEN_KING_LAST, PART_TWO, KING_ROOMS_TWO.altar, { axis: 'x', atPx: 1800 }, { x: 2100, y: 420 }],
    ])('he sinks, and comes up at his place in front of the dark: %s', (room, spawn, map, number, edge, heroAt) => {
        const { engine, king } = battle(spawn, { kingAt: { x: 420, y: 420 }, heroSpots: [heroAt], map });
        engine.setDarkEdge(edge);
        run(engine, 0.2);
        setBattleVariable(engine, KING_ROOM_VARIABLE, number);
        run(engine, 2);
        const ahead = king[edge.axis] - edge.atPx;
        expect(ahead).toBeGreaterThanOrEqual(KING_BANDS[room].minPx - 1);
        expect(ahead).toBeLessThanOrEqual(KING_BANDS[room].maxPx + 1);
    });
});

describe('at the altar', () => {
    /** A hero guarding a shadow takes a swing this often, at whatever ghost is this near. */
    const SWING = { everySec: 0.8, reachPx: 90 };

    function altar(heroSpots: readonly Spot[]) {
        const fight = battle(ENEMY_FALLEN_KING_LAST, { kingAt: { x: 1940, y: 420 }, heroSpots, cols: 66, rows: 22 });
        fight.engine.setDarkEdge({ axis: 'x', atPx: 1800 });
        setBattleVariable(fight.engine, KING_ROOM_VARIABLE, KING_ROOMS_TWO.altar);
        return fight;
    }

    /** Every hero stays beside the own shadow, on the dark side of it, and strikes at ghosts. How well heroes dodge is not the question here. */
    function guard(engine: GameEngine, heroes: readonly Unit[]): () => void {
        let nextSwingAt = 0;
        return () => {
            for (const hero of heroes) hero.hp = hero.maxHp;
            for (const { unit, state } of listTornShadows(engine)) {
                const owner = heroes.find((hero) => hero.id === state.ownerId)!;
                owner.x = unit.x - 30;
                owner.y = unit.y;
            }
            if (engine.gameTime < nextSwingAt) return;
            nextSwingAt = engine.gameTime + SWING.everySec;
            for (const hero of heroes) {
                const ghost = engine.units.find(
                    (u) =>
                        u.characterId === KING_GHOST_CHARACTER_ID &&
                        u.isAlive() &&
                        Math.hypot(u.x - hero.x, u.y - hero.y) <= SWING.reachPx,
                );
                ghost?.takeDamage(KING_GHOST_HP, hero.id, engine.eventBus);
            }
        };
    }

    it.each([1, 2])('a cut that is guarded brings every shadow home: %i heroes', (count) => {
        const { engine, heroes, casts } = altar([{ x: 2100, y: 260 }, { x: 2100, y: 620 }].slice(0, count));
        const loose = (): number => getBattleVariable(engine, KING_SHADOWS_OUT_VARIABLE);
        const tick = guard(engine, heroes);

        run(engine, 20, tick, () => loose() > 0);
        expect(casts).toContain(KING_LONG_SEVER_ID);
        expect(loose()).toBe(count);
        run(engine, 25, tick, () => loose() === 0);

        expect(loose()).toBe(0);
        expect(getBattleVariable(engine, KING_SHADOWS_HOME_VARIABLE)).toBe(count);
        expect(getBattleVariable(engine, KING_SHADOWS_EATEN_VARIABLE)).toBe(0);
    });

    it('a pulse breaks off what he is doing and holds him a while', () => {
        const { engine, king, heroes, casts } = altar([{ x: 2100, y: 420 }]);
        const tick = guard(engine, heroes);
        run(engine, 10, tick, () => king.activeAbilities.length > 0);
        expect(king.activeAbilities.length).toBeGreaterThan(0);

        setBattleVariable(engine, ALTAR_PULSES_VARIABLE, 1);
        run(engine, 0.1, tick);
        expect(king.activeAbilities).toHaveLength(0);
        const before = { casts: casts.length, x: king.x, y: king.y };
        run(engine, KING_ALTAR.staggerSec - 0.3, tick);
        expect({ casts: casts.length, x: king.x, y: king.y }).toEqual(before);
        // There is no light to run to, so he leaves out Eclipse, and goes on.
        run(engine, 6, tick);
        expect(casts.length).toBeGreaterThan(before.casts);
    });
});

describe('a torn shadow', () => {
    it('is nobody to fight, for either side', () => {
        const { engine, heroes, king } = battle(ENEMY_FALLEN_KING, { kingAt: { x: 200, y: 420 }, heroSpots: [{ x: 500, y: 420 }] });
        const hero = heroes[0]!;
        const shadow = tearShadow(engine, hero, king, KING_TORN_SHADOW, KING_LONG_SEVER_ID)!;
        expect(shadow.characterId).toBe(TORN_SHADOW_CHARACTER_ID);
        expect(shadow.abilities).toEqual([]);
        expect(shadow.isUntargetable()).toBe(true);
        for (const unit of [hero, king]) expect(findEnemies(unit, engine.units).some((u) => u.id === shadow.id)).toBe(false);
    });
});

describe('the boss bar', () => {
    it.each([KING_CHARACTER_ID, KING_LAST_CHARACTER_ID])('shows every crystal as it is: %s', (characterId) => {
        const { engine } = battle(ENEMY_FALLEN_KING, { kingAt: { x: 500, y: 420 }, heroSpots: [{ x: 700, y: 420 }] });
        const cells = [0, 1, 2].map((i) => ({ col: 4 * i + 1, row: 2 + 4 * i }));
        cells.forEach((cell, i) =>
            engine.addSpecialTile({ ...WALL_CRYSTAL_TILE_DEFAULTS, id: `light${i}`, ...cell, hp: 1, maxHp: 1, dormant: i === 2 }),
        );
        engine.directorManager.add({
            type: 'nightfall', id: 'night', axis: 'y', startAtPx: 0, holdBackPx: 0, speedPxPerSec: 0, stageVariable: 'stage', deadLightsVariable: 'dead',
            stages: [{ id: 'room', lights: cells, pauseRounds: 0, everySec: 99, drainSec: 0.1, by: 'rush', opening: { lights: 1, afterSec: 0 } }],
        });
        for (let i = 0; i < 20; i++) engine.directorManager.tick(0.1);
        expect(buildBossProgress(characterId, engine)?.lights).toEqual(['taken', 'lit', 'unlit']);
        expect(buildBossProgress('jailor', engine)).toBeNull();
    });
});
