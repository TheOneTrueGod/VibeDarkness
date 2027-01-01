/**
 * What belongs to one room of the Fallen King fight, on full engine ticks with a target dummy standing in for him:
 * Sever, Decree, Eclipse, the arcs of shots and the call for more of them.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { getAbility, registerAbilityForTest } from '../../abilities/AbilityRegistry';
import type { IAbilityPreviewGraphics } from '../../abilities/Ability';
import { grantAbilityUses } from '../../abilities/abilityUses';
import { SHADOWLESS_BUFF_TYPE } from '../../buffs/ShadowlessBuff';
import { listBurningLights } from '../../game/arenas/nightfallView';
import { getBattleVariable, setBattleVariable } from '../../game/battleVariables';
import { cellCentre } from '../../game/boardPieces/boardView';
import type { GameEngine } from '../../game/GameEngine';
import { LightSource } from '../../game/lightSources/LightSource';
import { listTornShadows } from '../../game/tornShadows/tornShadowOps';
import type { ResolvedTarget } from '../../game/types';
import { executeUnitAbility } from '../../game/units/unitAbilityLifecycle';
import type { Unit } from '../../game/units/Unit';
import type { AIContext } from '../../game/units/unitAI/types';
import { WALL_CRYSTAL_TILE_DEFAULTS } from '../../storylines/specialTileDefs';
import type { GridCell } from '../../terrain/playerMovePath';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { TerrainType } from '../../terrain/TerrainType';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../testing/runner/SimulationRunner';
import { defineSever } from './2140_Sever/sever';
import { decreeEnd } from './2150_Decree/2150Ability';
import {
    ALTAR_PULSES_VARIABLE,
    KING_BIG_DAMAGE,
    KING_CALL,
    KING_CALL_ID,
    KING_CALL_VARIABLE,
    KING_CHANDELIER,
    KING_CROWN,
    KING_CROWN_ID,
    KING_DECREE,
    KING_DECREE_ID,
    KING_ECLIPSE,
    KING_ECLIPSE_ID,
    KING_SEVER,
    KING_SHADOWS_EATEN_VARIABLE,
    KING_SHADOWS_HOME_VARIABLE,
    KING_SHADOWS_OUT_VARIABLE,
    KING_SHORT_CROWN_ID,
    KING_TORN_SHADOW,
} from './kingConstants';
import { everyHeroCanReachLight } from './2160_Eclipse/shelter';

interface Spot {
    x: number;
    y: number;
}

const GRID = { gridW: 34, gridH: 24 };
const A_MOMENT = 0.1;

const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

function scene(kingAt: Spot, heroSpots: readonly Spot[]): { engine: GameEngine; king: Unit; heroes: Unit[] } {
    const engine = buildTinyBattleEngine({ ...GRID, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    const king = placeTargetDummy(engine, kingAt, 'king');
    const heroes = heroSpots.map((at, i) =>
        spawnTinyPlayerUnit(engine, { playerId: i === 0 ? TINY_BATTLE_PLAYER_ID : `p${i + 1}`, ...at, abilities: [] }),
    );
    return { engine, king, heroes };
}

function cast(engine: GameEngine, king: Unit, id: string, at?: Unit): void {
    const targets: ResolvedTarget[] = at ? [{ type: 'unit', unitId: at.id }] : [];
    grantAbilityUses(king, id, 1);
    executeUnitAbility(king, getAbility(id)!, targets, engine);
}

function step(engine: GameEngine, seconds: number, eachTick?: () => void): void {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
        eachTick?.();
    }
}

describe('Sever', () => {
    const TEST_SEVER = 'test_sever';

    it.each([1, 2])('cuts one shadow off each of %i heroes, unhurt, and starts the counts again', (count) => {
        registerAbilityForTest(defineSever({
            id: TEST_SEVER,
            name: 'Sever',
            image: '',
            // Any body will do for a shadow, and nobody comes for it.
            shadow: { ...KING_TORN_SHADOW, characterId: 'target_dummy', haunt: { ...KING_TORN_SHADOW.haunt, maxAlive: 0 } },
        }));
        const { engine, king, heroes } = scene({ x: 100, y: 480 }, [{ x: 400, y: 300 }, { x: 400, y: 640 }].slice(0, count));
        setBattleVariable(engine, KING_SHADOWS_HOME_VARIABLE, 1);
        setBattleVariable(engine, KING_SHADOWS_EATEN_VARIABLE, 2);
        cast(engine, king, TEST_SEVER);
        step(engine, KING_SEVER.windupSec - A_MOMENT);
        expect(listTornShadows(engine)).toHaveLength(0);
        step(engine, A_MOMENT * 2);

        expect(listTornShadows(engine).map(({ state }) => state.ownerId).sort()).toEqual(heroes.map((h) => h.id).sort());
        expect(getBattleVariable(engine, KING_SHADOWS_OUT_VARIABLE)).toBe(count);
        expect(getBattleVariable(engine, KING_SHADOWS_HOME_VARIABLE)).toBe(0);
        expect(getBattleVariable(engine, KING_SHADOWS_EATEN_VARIABLE)).toBe(0);
        for (const hero of heroes) {
            expect(hero.hp).toBe(hero.maxHp);
            expect(hero.hasBuff(SHADOWLESS_BUFF_TYPE)).toBe(true);
        }
    });
});

describe('Decree', () => {
    const START = 40;
    /** Two lights in the first row, one in each of the next two. */
    const ROOM: GridCell[] = [{ col: 2, row: 3 }, { col: 30, row: 3 }, { col: 2, row: 6 }, { col: 2, row: 9 }];
    const NEXT_ROOM: GridCell[] = [{ col: 2, row: 16 }];
    const PILLAR: GridCell = { col: 8, row: 6 };

    function throneRoom(heroSpots: readonly Spot[], room = ROOM) {
        const battle = scene({ x: 700, y: 80 }, heroSpots);
        const { engine } = battle;
        engine.terrainManager!.grid.set(PILLAR.col, PILLAR.row, TerrainType.Rock);
        engine.terrainManager!.clearPathCache();
        for (const cell of [...room, ...NEXT_ROOM]) {
            engine.addSpecialTile({ ...WALL_CRYSTAL_TILE_DEFAULTS, id: `light_${cell.col}_${cell.row}`, ...cell, hp: 1, maxHp: 1, dormant: false });
        }
        const stage = { pauseRounds: 0, everySec: 5, drainSec: 2, by: 'rush' } as const;
        engine.directorManager.add({
            type: 'nightfall',
            id: 'night',
            axis: 'y',
            startAtPx: START,
            holdBackPx: 0,
            // Only a Decree moves it.
            speedPxPerSec: 0,
            stages: [{ id: 'room', lights: room, ...stage }, { id: 'next', lights: NEXT_ROOM, startVariable: 'never', ...stage }],
            stageVariable: 'stage',
            deadLightsVariable: 'dead',
        });
        step(engine, A_MOMENT);
        return battle;
    }

    /** The middles and radii of every circle the running cast draws. */
    function circlesDrawn(engine: GameEngine, king: Unit): (Spot & { r: number })[] {
        const circles: (Spot & { r: number })[] = [];
        const gr: IAbilityPreviewGraphics = {
            clear: () => {},
            moveTo: () => {},
            lineTo: () => {},
            circle: (x, y, r) => void circles.push({ x, y, r }),
            fill: () => {},
            stroke: () => {},
        };
        const active = king.activeAbilities[0]!;
        getAbility(active.abilityId)!.renderActivePreview!(gr, king, active, engine.gameTime, engine);
        return circles;
    }

    it('puts out the lights it marks, sets heroes down where it says, and hurts only the one it drives into rock', () => {
        const { engine, king, heroes } = throneRoom([{ x: 500, y: 200 }, { x: 340, y: 140 }]);
        const [free, blocked] = heroes as [Unit, Unit];
        cast(engine, king, KING_DECREE_ID);
        step(engine, KING_DECREE.windupSec / 2);
        const circles = circlesDrawn(engine, king);
        const isDrawnAt = (at: Spot) => circles.some((c) => Math.hypot(c.x - at.x, c.y - at.y) < 1);
        const marked = ROOM.filter((cell) => isDrawnAt(cellCentre(cell)));
        // The first row of the three.
        expect(marked).toEqual(ROOM.slice(0, 2));
        expect(listBurningLights(engine)).toHaveLength(ROOM.length + NEXT_ROOM.length);

        step(engine, KING_DECREE.windupSec / 2 + KING_DECREE.rushSec + A_MOMENT);
        expect(listBurningLights(engine)).toEqual([...ROOM.slice(2), ...NEXT_ROOM]);
        expect(isDrawnAt(free)).toBe(true);
        expect(isDrawnAt(blocked)).toBe(true);
        expect(free.y).toBeGreaterThan(200);
        expect(free.hp).toBe(free.maxHp);
        expect(blocked.hp).toBe(blocked.maxHp - KING_DECREE.blockedDamage);
        expect(king.y).toBeGreaterThan(engine.getDarkEdge()!.atPx);
    });

    it('goes at least its shortest way, and never for the lights of the next room', () => {
        const { engine } = throneRoom([{ x: 500, y: 600 }], ROOM.slice(0, 2));
        expect(decreeEnd(engine)).toBeCloseTo(START + KING_DECREE.atLeastTiles * CELL_SIZE);
    });
});

describe('Eclipse', () => {
    const LIGHT_AT = { x: 300, y: 480 };

    function addLight(engine: GameEngine, at: Spot, { amount, radius }: { amount: number; radius: number }): LightSource {
        const light = new LightSource({
            ...at,
            lightAmount: amount,
            radius,
            decay: { roundCreated: 1, initialLightAmount: amount, initialRadius: radius, roundsTotal: 99, noDecay: true },
        });
        engine.addLightSource(light);
        return light;
    }

    function darkRoom(heroSpots: readonly Spot[], light = { amount: 6, radius: 3 }) {
        const battle = scene({ x: 1100, y: 100 }, heroSpots);
        const source = addLight(battle.engine, LIGHT_AT, light);
        battle.engine.setMissionLightConfig(true, 0);
        return { ...battle, light: source };
    }

    it('spares the hero who goes with a moving light, and hits the one who stays where it was', () => {
        const { amount, radius } = KING_CHANDELIER.light;
        const trailing = { x: LIGHT_AT.x - 90, y: LIGHT_AT.y };
        const { engine, king, heroes, light } = darkRoom([trailing, { x: LIGHT_AT.x, y: LIGHT_AT.y + 40 }], { amount, radius });
        const [follower, stayer] = heroes as [Unit, Unit];
        cast(engine, king, KING_ECLIPSE_ID);
        step(engine, KING_ECLIPSE.windupSec + KING_ECLIPSE.recoverSec, () => {
            if (!king.activeAbilities.length) return;
            light.x += 110 / 60;
            follower.x = light.x - 90;
        });
        expect(follower.hp).toBe(follower.maxHp);
        expect(stayer.hp).toBe(stayer.maxHp - KING_BIG_DAMAGE);
    });

    it('hits behind the dark edge too, however near the light is', () => {
        const { engine, king, heroes } = darkRoom([{ x: LIGHT_AT.x - 90, y: LIGHT_AT.y }, { x: LIGHT_AT.x + 90, y: LIGHT_AT.y }]);
        cast(engine, king, KING_ECLIPSE_ID);
        // Late, because standing in the dark for long hurts by itself.
        step(engine, KING_ECLIPSE.windupSec - 0.5);
        engine.setDarkEdge({ axis: 'x', atPx: LIGHT_AT.x - 40 });
        step(engine, 0.5 + A_MOMENT);
        expect(heroes.map((h) => h.maxHp - h.hp)).toEqual([KING_BIG_DAMAGE, 0]);
    });

    it('is only for when every hero can walk into some light in time', () => {
        const near = { x: LIGHT_AT.x + 260, y: LIGHT_AT.y };
        const far = { x: LIGHT_AT.x + 900, y: LIGHT_AT.y };
        const canUse = ({ engine, king }: { engine: GameEngine; king: Unit }): boolean => {
            const context: Partial<AIContext> = {
                getUnits: () => engine.units,
                getLightSources: () => engine.state.lightSourceManager.lightSources.map(({ id, x, y, lightAmount, radius }) => ({
                    id,
                    col: Math.floor(x / CELL_SIZE),
                    row: Math.floor(y / CELL_SIZE),
                    emission: lightAmount,
                    radius,
                })),
                terrainManager: engine.terrainManager,
                getDarkEdge: () => engine.getDarkEdge(),
            };
            return everyHeroCanReachLight(king, context as AIContext);
        };
        const room = darkRoom([near, LIGHT_AT]);
        expect(canUse(room)).toBe(true);
        expect(canUse(darkRoom([near, far]))).toBe(false);

        // The same floor with a wall across it.
        const walled = darkRoom([near]);
        const terrain = walled.engine.terrainManager!;
        for (let row = 0; row < GRID.gridH; row++) terrain.grid.set(Math.floor(near.x / CELL_SIZE) - 1, row, TerrainType.Rock);
        terrain.clearPathCache();
        expect(canUse(walled)).toBe(false);

        room.engine.setDarkEdge({ axis: 'x', atPx: LIGHT_AT.x + 60 });
        expect(canUse(room)).toBe(false);
    });
});

describe('Crown of Shots', () => {
    /** Every shot of one cast, from its first tick until he is free again. `midway` runs once, a second into it. */
    function shotsOfCast(id: string, pulses: number, midway?: (engine: GameEngine) => void): number {
        const { engine, king, heroes } = scene({ x: 680, y: 480 }, [{ x: 200, y: 480 }]);
        setBattleVariable(engine, ALTAR_PULSES_VARIABLE, pulses);
        cast(engine, king, id, heroes[0]);
        const seen = new Set<string>();
        const count = () => engine.projectiles.forEach((p) => seen.add(p.id));
        step(engine, 1, count);
        midway?.(engine);
        for (let i = 0; i < 600 && king.activeAbilities.length > 0; i++) step(engine, 1 / 60, count);
        expect(king.activeAbilities).toHaveLength(0);
        return seen.size;
    }

    it.each([
        [0, KING_CROWN.waves],
        [1, KING_CROWN.waves + 1],
        [9, KING_CROWN.maxWaves],
    ])('after %i pulses of the altar it has %i arcs', (pulses, waves) => {
        expect(shotsOfCast(KING_CROWN_ID, pulses)).toBe(waves * KING_CROWN.shots);
    });

    it('keeps its number of arcs when the altar pulses in the middle of it', () => {
        const pulse = (engine: GameEngine) => setBattleVariable(engine, ALTAR_PULSES_VARIABLE, 1);
        expect(shotsOfCast(KING_CROWN_ID, 0, pulse)).toBe(KING_CROWN.waves * KING_CROWN.shots);
    });

    it('is the same length every time in its short form', () => {
        expect(shotsOfCast(KING_SHORT_CROWN_ID, 2)).toBe(KING_CROWN.short.waves * KING_CROWN.short.shots);
    });
});

describe('Call the Dark', () => {
    it('gives the cue once with every cast', () => {
        const { engine, king } = scene({ x: 680, y: 480 }, [{ x: 200, y: 480 }]);
        for (const times of [1, 2]) {
            cast(engine, king, KING_CALL_ID);
            step(engine, KING_CALL.windupSec + KING_CALL.recoverSec + A_MOMENT);
            expect(getBattleVariable(engine, KING_CALL_VARIABLE)).toBe(times);
        }
    });
});
