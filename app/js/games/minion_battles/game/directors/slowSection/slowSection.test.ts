/** Slow section director on full engine ticks: when it starts, whom it slows, how it moves on. */
import { afterEach, describe, expect, it } from 'vitest';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import { CELL_SIZE, TerrainGrid } from '../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { TerrainType } from '../../../terrain/TerrainType';
import { sliceMiddle, type AreaSections } from '../../arenas/areaSections';
import { getBattleVariable, setBattleVariable } from '../../battleVariables';
import { GameEngine } from '../../GameEngine';
import { resetGameObjectIdCounter } from '../../GameObject';
import { getActorTempo } from '../../time/actorClock';
import type { Unit } from '../../units/Unit';
import { SLOW_SECTION_DIRECTOR, type SlowSectionState } from './slowSectionDirector';

const GRID = 24;
const TICKS_PER_SEC = 60;
const TICK = 1 / TICKS_PER_SEC;
const AREA = { col: 4, row: 4, cols: 12, rows: 12 };
const CENTRE = { x: (AREA.col + AREA.cols / 2) * CELL_SIZE, y: (AREA.row + AREA.rows / 2) * CELL_SIZE };
const SECTIONS: AreaSections = { slices: 3, turn: -Math.PI / 2 };
const ID = 'slow';
const CUE = 'test_bells';
const WARN = 1;
const TEMPO = 0.5;

const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

/** The point `distance` px from the middle, in the middle of a slice. */
function spotIn(slice: number, distance: number): { x: number; y: number } {
    const angle = sliceMiddle(SECTIONS, slice);
    return { x: CENTRE.x + Math.cos(angle) * distance, y: CENTRE.y + Math.sin(angle) * distance };
}

/** One hero and one enemy in every slice; the first enemy owns the yard. `heroes[i]` stands in slice i. */
function setup(): { engine: GameEngine; owner: Unit; heroes: Unit[]; enemies: Unit[] } {
    resetGameObjectIdCounter(1);
    const engine = buildTinyBattleEngine({ gridW: GRID, gridH: GRID, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    const slices = [0, 1, 2];
    const enemies = slices.map((i) => placeTargetDummy(engine, spotIn(i, 60), `enemy_${i}`));
    const heroes = slices.map((i) =>
        spawnTinyPlayerUnit(engine, {
            playerId: i === 0 ? TINY_BATTLE_PLAYER_ID : `p${i + 1}`,
            ...spotIn(i, 150),
            abilities: [],
        }),
    );
    const owner = enemies[0]!;
    engine.directorManager.add({
        type: 'closingArea',
        id: 'yard',
        area: AREA,
        ownerCharacterId: owner.characterId,
        steps: [],
        closeSeconds: 1,
        sealTerrain: TerrainType.SealedFloor,
    });
    engine.directorManager.add({
        type: 'slowSection',
        id: ID,
        areaId: 'yard',
        ownerCharacterId: owner.characterId,
        sections: SECTIONS,
        fromHealthBelow: 0.65,
        cueVariable: CUE,
        warnSec: WARN,
        tempo: TEMPO,
        slowSourceId: 'test_slow',
        color: 0x7aa8ff,
    });
    return { engine, owner, heroes, enemies };
}

const stateOf = (engine: GameEngine): SlowSectionState => engine.directorManager.getState(ID, SLOW_SECTION_DIRECTOR)!;

function step(engine: GameEngine, seconds: number): void {
    for (let i = 0; i < Math.round(seconds * TICKS_PER_SEC); i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
    }
}

const tempos = (units: readonly Unit[]): number[] => units.map((u) => getActorTempo(u));
/** What `tempos` reads when only the unit in `slice` is slowed. */
const slowedIn = (slice: number | null): number[] => [0, 1, 2].map((i) => (i === slice ? TEMPO : 1));

/** Take the owner to half health and wait until the first slice is slow. Returns it. */
function startSlow(engine: GameEngine, owner: Unit): number {
    owner.hp = owner.maxHp * 0.5;
    step(engine, WARN + 0.1);
    return stateOf(engine).slice!;
}

const ringBell = (engine: GameEngine): void => setBattleVariable(engine, CUE, getBattleVariable(engine, CUE) + 1);

describe('slow section director', () => {
    it('does nothing above its health, then announces a slice before it slows anybody', () => {
        const { engine, owner, heroes, enemies } = setup();
        step(engine, 0.5);
        expect(stateOf(engine)).toMatchObject({ slice: null, next: null });

        owner.hp = owner.maxHp * 0.5;
        step(engine, TICK);
        const { next } = stateOf(engine);
        expect(next!.at - next!.announcedAt).toBeCloseTo(WARN);
        step(engine, WARN - 0.1);
        expect(stateOf(engine).slice).toBeNull();
        expect(tempos(heroes)).toEqual(slowedIn(null));

        step(engine, 0.2);
        expect(stateOf(engine)).toMatchObject({ slice: next!.slice, next: null });
        expect(tempos(heroes)).toEqual(slowedIn(next!.slice));
        expect(tempos(enemies)).toEqual(slowedIn(null));
    });

    it('lets go of a hero who leaves the slice or the area', () => {
        const { engine, owner, heroes } = setup();
        const slice = startSlow(engine, owner);
        const hero = heroes[slice]!;
        Object.assign(hero, spotIn((slice + 1) % 3, 100));
        step(engine, 0.4);
        expect(getActorTempo(hero)).toBe(1);
        Object.assign(hero, spotIn(slice, 100));
        step(engine, 0.1);
        expect(getActorTempo(hero)).toBe(TEMPO);
        // Same direction from the middle, but behind the bars.
        Object.assign(hero, spotIn(slice, 380));
        step(engine, 0.4);
        expect(getActorTempo(hero)).toBe(1);
    });

    it('moves to another slice on every cue, holding the old one until the warning is over', () => {
        const { engine, owner, heroes } = setup();
        let slice = startSlow(engine, owner);
        for (let i = 0; i < 6; i++) {
            ringBell(engine);
            step(engine, TICK);
            const { next } = stateOf(engine);
            expect(next!.slice).not.toBe(slice);
            step(engine, WARN - 0.1);
            expect(stateOf(engine).slice).toBe(slice);
            expect(tempos(heroes)).toEqual(slowedIn(slice));
            step(engine, 0.6);
            slice = next!.slice;
            expect(stateOf(engine)).toMatchObject({ slice, next: null });
            expect(tempos(heroes)).toEqual(slowedIn(slice));
        }
    });

    it('stops with its owner', () => {
        const { engine, owner, heroes, enemies } = setup();
        startSlow(engine, owner);
        ringBell(engine);
        step(engine, TICK);
        // Every unit of the owner's character has to go: the first living one owns the yard.
        for (const enemy of enemies) enemy.takeDamage(enemy.maxHp * 2, null, engine.eventBus);
        step(engine, 0.4);
        expect(stateOf(engine)).toMatchObject({ slice: null, next: null });
        expect(tempos(heroes)).toEqual(slowedIn(null));
    });

    it('goes on the same after a restore in the middle of a warning', () => {
        const { engine, owner, heroes } = setup();
        startSlow(engine, owner);
        ringBell(engine);
        step(engine, WARN / 2);
        expect(stateOf(engine).next).not.toBeNull();

        const json = JSON.parse(JSON.stringify(engine.toJSON()));
        const terrain = new TerrainManager(new TerrainGrid(GRID, GRID, CELL_SIZE, TerrainType.Grass));
        const restored = GameEngine.fromJSON(json, TINY_BATTLE_PLAYER_ID, terrain, { inferMissingOrderPause: false });
        engines.push(restored);
        expect(restored.directorManager.toJSON()).toEqual(engine.directorManager.toJSON());

        for (const e of [engine, restored]) step(e, WARN);
        expect(stateOf(restored).next).toBeNull();
        expect(restored.directorManager.toJSON()).toEqual(engine.directorManager.toJSON());
        const restoredHeroes = heroes.map((h) => restored.getUnit(h.id)!);
        expect(tempos(restoredHeroes)).toEqual(tempos(heroes));
        expect(tempos(restoredHeroes)).toEqual(slowedIn(stateOf(restored).slice));
    });
});
