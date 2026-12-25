/** Closing area director on full engine ticks: the bars, whom they push, the ring they seal and the lamps on them. */
import { afterEach, describe, expect, it } from 'vitest';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import type { WorldRect } from '../../../abilities/strikeShapes';
import { CELL_SIZE, TerrainGrid } from '../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { TerrainType } from '../../../terrain/TerrainType';
import { closingAreaLampSpots, closingAreaRect, getClosingArea } from '../../arenas/closingAreaView';
import { GameEngine } from '../../GameEngine';
import { resetGameObjectIdCounter } from '../../GameObject';
import type { Unit } from '../../units/Unit';
import { CLOSING_AREA_DIRECTOR, type ClosingAreaDirectorConfig, type ClosingAreaState } from './closingAreaDirector';

const GRID = 24;
const TICKS_PER_SEC = 60;
const AREA = { col: 4, row: 4, cols: 12, rows: 12 };
const ID = 'yard';
/** A row through the yard, clear of its corners. */
const ROW = 10;
const OWNER_AT = { x: 400, y: 300 };

const at = (col: number, row = ROW): { x: number; y: number } => ({ x: (col + 0.5) * CELL_SIZE, y: (row + 0.5) * CELL_SIZE });

const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

/** A yard that closes by a tile at 80% and by another at 50% of the target dummy's health. */
function setup(config: Partial<ClosingAreaDirectorConfig> = {}, ownerAt = OWNER_AT): { engine: GameEngine; owner: Unit } {
    resetGameObjectIdCounter(1);
    const engine = buildTinyBattleEngine({ gridW: GRID, gridH: GRID, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    const owner = placeTargetDummy(engine, ownerAt);
    engine.directorManager.add({
        type: 'closingArea',
        id: ID,
        area: AREA,
        ownerCharacterId: owner.characterId,
        steps: [
            { healthBelow: 0.8, insetTiles: 1 },
            { healthBelow: 0.5, insetTiles: 2 },
        ],
        closeSeconds: 1,
        sealTerrain: TerrainType.SealedFloor,
        ...config,
    });
    return { engine, owner };
}

function addHero(engine: GameEngine, pos: { x: number; y: number }, playerId = TINY_BATTLE_PLAYER_ID): Unit {
    return spawnTinyPlayerUnit(engine, { playerId, ...pos, abilities: [] });
}

const stateOf = (engine: GameEngine): ClosingAreaState => engine.directorManager.getState(ID, CLOSING_AREA_DIRECTOR)!;
const liveRect = (engine: GameEngine): WorldRect => getClosingArea(engine)!.rect;

function step(engine: GameEngine, seconds: number, eachTick?: () => void): void {
    for (let i = 0; i < Math.round(seconds * TICKS_PER_SEC); i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
        eachTick?.();
    }
}

/** Is a circle of radius `r` at (x, y) wholly inside? */
function holds(rect: WorldRect, { x, y }: { x: number; y: number }, r = 0): boolean {
    return x - r >= rect.x && y - r >= rect.y && x + r <= rect.x + rect.w && y + r <= rect.y + rect.h;
}

describe('closing area: steps', () => {
    it('stays open until its owner has lost enough health', () => {
        const { engine, owner } = setup();
        addHero(engine, at(9));
        owner.hp = owner.maxHp * 0.85;
        step(engine, 1);
        expect(stateOf(engine)).toMatchObject({ insetTiles: 0, closing: null, stepsStarted: 0 });
    });

    it('a hit that crosses two steps closes them one after the other', () => {
        const { engine, owner } = setup();
        addHero(engine, at(9));
        owner.hp = owner.maxHp * 0.4;
        const goals: number[] = [];
        let widest = 0;
        let last = 0;
        step(engine, 2.5, () => {
            const { closing, insetTiles } = stateOf(engine);
            if (closing && goals[goals.length - 1] !== closing.toTiles) goals.push(closing.toTiles);
            widest = Math.max(widest, insetTiles - last);
            last = insetTiles;
        });
        expect(goals).toEqual([1, 2]);
        // Smoothly, at a tile a second.
        expect(widest).toBeLessThan(0.02);
        expect(stateOf(engine)).toMatchObject({ insetTiles: 2, closing: null });
        expect(liveRect(engine)).toEqual(closingAreaRect(AREA, 2));
    });

    it('finishes the step under way when its owner dies, and starts no more', () => {
        const { engine, owner } = setup();
        addHero(engine, at(9));
        owner.hp = owner.maxHp * 0.4;
        step(engine, 0.5);
        expect(getClosingArea(engine)!.closingTo).toEqual(closingAreaRect(AREA, 1));
        owner.takeDamage(owner.maxHp * 2, null, engine.eventBus);
        step(engine, 3);
        expect(owner.isAlive()).toBe(false);
        expect(stateOf(engine)).toMatchObject({ insetTiles: 1, closing: null, stepsStarted: 1 });
    });

    it('rejects steps that are not whole tiles or leave no floor', () => {
        expect(() => setup({ steps: [{ healthBelow: 0.5, insetTiles: 1.5 }] })).toThrow(/whole tiles/);
        expect(() => setup({ steps: [{ healthBelow: 0.5, insetTiles: 6 }] })).toThrow(/no floor/);
    });
});

describe('closing area: pushing', () => {
    it('pushes everyone inside with their whole body, its owner too, smoothly and unhurt', () => {
        const rightEdge = { x: (AREA.col + AREA.cols) * CELL_SIZE - 5, y: 300 };
        const { engine, owner } = setup({}, rightEdge);
        const hero = addHero(engine, { x: AREA.col * CELL_SIZE + 5, y: at(4).y });
        const outsider = placeTargetDummy(engine, at(1), 'outsider');
        const hp = hero.hp;
        owner.hp = owner.maxHp * 0.7;
        const ownerHp = owner.hp;
        let lastX = hero.x;
        let farthest = 0;
        step(engine, 1.5, () => {
            expect(holds(liveRect(engine), hero)).toBe(true);
            expect(holds(liveRect(engine), owner)).toBe(true);
            farthest = Math.max(farthest, Math.abs(hero.x - lastX));
            lastX = hero.x;
        });
        expect(stateOf(engine).insetTiles).toBe(1);
        expect(holds(liveRect(engine), hero, hero.radius)).toBe(true);
        expect(holds(liveRect(engine), owner, owner.radius)).toBe(true);
        expect(farthest).toBeLessThan(3);
        expect(hero.hp).toBe(hp);
        expect(owner.hp).toBe(ownerHp);
        expect(outsider).toMatchObject(at(1));
    });

    it('sends a unit it pushes at a solid tile round it', () => {
        const { engine, owner } = setup();
        engine.terrainManager!.grid.set(AREA.col + 1, ROW, TerrainType.Rock);
        engine.terrainManager!.clearPathCache();
        const hero = addHero(engine, at(AREA.col));
        owner.hp = owner.maxHp * 0.7;
        step(engine, 1.5, () => {
            expect(engine.terrainManager!.isPassable(hero.x, hero.y)).toBe(true);
        });
        expect(holds(liveRect(engine), hero, hero.radius)).toBe(true);
    });

    it('takes the body of a fallen hero along, so it can still be reached', () => {
        const { engine, owner } = setup();
        addHero(engine, at(9));
        const fallen = addHero(engine, at(AREA.col), 'p2');
        step(engine, 0.1);
        fallen.takeDamage(9999, null, engine.eventBus);
        step(engine, 0.1);
        expect(engine.getCorpse(fallen.id)).toBeDefined();
        owner.hp = owner.maxHp * 0.7;
        step(engine, 1.5);
        expect(holds(liveRect(engine), engine.getCorpse(fallen.id)!)).toBe(true);
    });

    it('ends a walk to a spot behind the bars once the hero stands at them', () => {
        const { engine, owner } = setup({ closeSeconds: 2 });
        const hero = addHero(engine, { x: at(6).x, y: at(6).y });
        owner.hp = owner.maxHp * 0.7;
        step(engine, 1 / TICKS_PER_SEC);
        const goal = at(AREA.col);
        hero.setMovement([{ col: AREA.col, row: ROW }], undefined, engine.gameTick, goal);
        for (let i = 0; i < 2 * TICKS_PER_SEC && hero.walkIntent; i++) step(engine, 1 / TICKS_PER_SEC);
        expect(hero.walkIntent).toBeNull();
        expect(stateOf(engine).closing).not.toBeNull();
        expect(hero.x).toBeGreaterThan(goal.x);
    });
});

describe('closing area: the closed ring', () => {
    it('cannot be walked on, but shots cross it', () => {
        const { engine, owner } = setup();
        addHero(engine, at(9));
        const terrain = engine.terrainManager!;
        const ring = at(AREA.col);
        owner.hp = owner.maxHp * 0.7;
        step(engine, 0.5);
        expect(terrain.isPassable(ring.x, ring.y)).toBe(true);
        step(engine, 1);
        for (const spot of [ring, at(AREA.col + AREA.cols - 1), at(9, AREA.row), at(9, AREA.row + AREA.rows - 1)]) {
            expect(terrain.isPassable(spot.x, spot.y)).toBe(false);
            expect(terrain.isProjectileObstructedAt(spot.x, spot.y)).toBe(false);
        }
        // Neither the floor inside nor the ground outside is touched.
        for (const spot of [at(AREA.col + 1), at(AREA.col - 1)]) {
            expect(terrain.getTerrainAt(spot.x, spot.y)).toBe(TerrainType.Grass);
        }
    });

    it('puts a unit that turns up in it back inside, unhurt', () => {
        const { engine, owner } = setup();
        const hero = addHero(engine, at(9));
        const hp = hero.hp;
        owner.hp = owner.maxHp * 0.7;
        step(engine, 1.5);
        Object.assign(hero, at(AREA.col));
        step(engine, 1 / TICKS_PER_SEC);
        expect(holds(liveRect(engine), hero, hero.radius)).toBe(true);
        step(engine, 1);
        expect(hero.hp).toBe(hp);
        expect(hero.controlled).toBe(false);
    });
});

describe('closing area: lamps', () => {
    const lamps = { lightAmount: 8, radiusTiles: 6 };
    const lampsAt = (engine: GameEngine): { x: number; y: number }[] =>
        stateOf(engine).lampIds.map((id) => {
            const { x, y } = engine.lightSources.find((ls) => ls.id === id)!;
            return { x, y };
        });

    it('hang on the bars from the start and move in with them', () => {
        const { engine, owner } = setup({ lamps });
        addHero(engine, at(9));
        expect(lampsAt(engine)).toEqual(closingAreaLampSpots(closingAreaRect(AREA, 0)));
        owner.hp = owner.maxHp * 0.7;
        step(engine, 0.5);
        expect(lampsAt(engine)).toEqual(closingAreaLampSpots(liveRect(engine)));
        step(engine, 1);
        expect(lampsAt(engine)).toEqual(closingAreaLampSpots(closingAreaRect(AREA, 1)));
        expect(engine.lightSources).toHaveLength(8);
    });

    it('cannot be put out or used by an ability', () => {
        const { engine } = setup({ lamps });
        addHero(engine, at(9));
        const [lamp] = engine.lightSources;
        lamp!.active = false;
        lamp!.lightAmount = 0;
        step(engine, 1 / TICKS_PER_SEC);
        expect(engine.lightSources.find((ls) => ls.id === lamp!.id)).toMatchObject({ active: true, lightAmount: 8 });
        expect(engine.findDeployables({ castingTeam: 'player', near: lamp!, tags: ['lightEmitter'] })).toEqual([]);
    });
});

describe('closing area: checkpoint', () => {
    it('goes on the same after a restore in the middle of a move', () => {
        const { engine, owner } = setup({ lamps: { lightAmount: 8, radiusTiles: 6 } });
        const hero = addHero(engine, at(AREA.col));
        owner.hp = owner.maxHp * 0.4;
        step(engine, 0.5);
        expect(stateOf(engine).closing).not.toBeNull();

        const json = JSON.parse(JSON.stringify(engine.toJSON()));
        const terrain = new TerrainManager(new TerrainGrid(GRID, GRID, CELL_SIZE, TerrainType.Grass));
        const restored = GameEngine.fromJSON(json, TINY_BATTLE_PLAYER_ID, terrain, { inferMissingOrderPause: false });
        engines.push(restored);
        expect(restored.directorManager.toJSON()).toEqual(engine.directorManager.toJSON());

        for (const e of [engine, restored]) step(e, 2.5);
        expect(stateOf(restored)).toMatchObject({ insetTiles: 2, closing: null });
        expect(restored.directorManager.toJSON()).toEqual(engine.directorManager.toJSON());
        expect(restored.lightSources.map((ls) => ls.toJSON())).toEqual(engine.lightSources.map((ls) => ls.toJSON()));
        const { x, y } = restored.getUnit(hero.id)!;
        expect({ x, y }).toEqual({ x: hero.x, y: hero.y });
        const ring = at(AREA.col + 1);
        expect(terrain.isPassable(ring.x, ring.y)).toBe(false);
    });
});
