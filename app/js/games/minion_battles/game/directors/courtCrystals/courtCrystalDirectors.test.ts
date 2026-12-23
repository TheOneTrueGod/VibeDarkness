/**
 * Crystal Pattern and Crystal Ambush directors on full engine ticks. Casts are read off the event bus, so each test
 * sees who attacked, with what, when and at which point.
 */
import { afterEach, describe, expect, it } from 'vitest';
// First, so the ability registry is whole: loading the court magician constants before it is an import cycle
// (constants -> blockingHelpers -> AbilityRegistry -> his abilities) that registers them with no id.
import { GameEngine } from '../../GameEngine';
import {
    COURT_CRYSTAL_ID,
    CRYSTAL_BURST_ABILITY_ID,
    CRYSTAL_GLIDE_ABILITY_ID,
    CRYSTAL_RAM_ABILITY_ID,
} from '../../../card_defs/14_enemy_court_magician/courtMagicianConstants';
import { COURT_CRYSTAL_ATTACK_COLORS, ENEMY_COURT_MAGICIAN_SEALED } from '../../../constants/enemyConstants';
import { CRUCIBLE_BRACE_TILE_DEFAULTS } from '../../../storylines/specialTileDefs';
import { CELL_SIZE, TerrainGrid } from '../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { TerrainType } from '../../../terrain/TerrainType';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import { setBattleVariable } from '../../battleVariables';
import { cellCentre, unitCell } from '../../boardPieces/boardView';
import { ROUND_DURATION } from '../../gameConstants';
import { CONVERGING_COPIES_EFFECT_TYPE } from '../../effects/convergingCopies';
import { resetGameObjectIdCounter } from '../../GameObject';
import type { SpecialTile } from '../../specialTiles/SpecialTile';
import { createUnitFromSpawnConfig } from '../../units';
import { resolveCastTint } from '../../units/castTint';
import type { Unit } from '../../units/Unit';
import {
    CRYSTAL_AMBUSH_ARRIVAL_SECONDS,
    type CrystalAmbushAttackKind,
    type CrystalAmbushDirectorConfig,
} from './crystalAmbushDirector';
import {
    CRYSTAL_PATTERN_DIRECTOR,
    type CrystalPattern,
    type CrystalPatternDirectorConfig,
} from './crystalPatternDirector';

const GRID = 30;
const TICKS_PER_SEC = 60;
const BRACES = 'braces';

type Cell = { col: number; row: number };
const cell = (col: number, row: number): Cell => ({ col, row });
const key = (c: Cell): string => `${c.col},${c.row}`;

interface Cast {
    unitId: string;
    abilityId: string;
    time: number;
    from: { x: number; y: number };
    payload: Record<string, unknown>;
}

const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

function makeTerrain(rocks: readonly Cell[] = []): TerrainManager {
    const grid = new TerrainGrid(GRID, GRID, CELL_SIZE, TerrainType.Grass);
    for (const { col, row } of rocks) grid.set(col, row, TerrainType.Rock);
    return new TerrainManager(grid);
}

function makeEngine(rocks: readonly Cell[] = []): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({
        localPlayerId: 'p1',
        randomSeed: 5,
        terrainManager: makeTerrain(rocks),
        aiControllerId: null,
    });
    engine.setMissionLightConfig(false, 0);
    engines.push(engine);
    // The crystals' stand-in master, far from every fight.
    addUnit(engine, { ...ENEMY_COURT_MAGICIAN_SEALED, ...cellCentre(cell(28, 28)), ownerId: 'ai' });
    return engine;
}

function addUnit(engine: GameEngine, config: Parameters<typeof createUnitFromSpawnConfig>[0]): Unit {
    const unit = createUnitFromSpawnConfig(config, engine.eventBus, engine);
    engine.addUnit(unit, 'initialGameSpawn');
    return unit;
}

const addHero = (engine: GameEngine, at: Cell, playerId = 'p1'): Unit =>
    addUnit(engine, {
        characterId: 'player',
        name: 'P',
        ...cellCentre(at),
        teamId: 'player',
        ownerId: playerId,
        abilities: ['0104'],
    });

function addBrace(engine: GameEngine, at: Cell): SpecialTile {
    engine.addSpecialTile({ ...CRUCIBLE_BRACE_TILE_DEFAULTS, id: `brace_${key(at)}`, ...at, hp: 1, maxHp: 1, groupId: BRACES });
    return engine.specialTiles[engine.specialTiles.length - 1]!;
}

function addPattern(
    engine: GameEngine,
    cells: readonly Cell[],
    pattern: CrystalPattern,
    config: Partial<CrystalPatternDirectorConfig> = {},
): string[] {
    const id = config.id ?? 'pattern';
    engine.directorManager.add({ type: 'crystalPattern', id, cells, pattern, ...config });
    return [...engine.directorManager.getState(id, CRYSTAL_PATTERN_DIRECTOR)!.unitIds];
}

function recordCasts(engine: GameEngine): Cast[] {
    const casts: Cast[] = [];
    engine.eventBus.on('ability_used', ({ unitId, abilityId }) => {
        const unit = engine.getUnit(unitId);
        if (unit?.characterId !== COURT_CRYSTAL_ID) return;
        const active = unit.activeAbilities.find((a) => a.abilityId === abilityId);
        casts.push({
            unitId,
            abilityId,
            time: engine.gameTime,
            from: { x: unit.x, y: unit.y },
            payload: structuredClone(active?.castPayload ?? {}) as Record<string, unknown>,
        });
    });
    return casts;
}

function stepSeconds(engine: GameEngine, seconds: number, eachTick?: () => void): void {
    for (let i = 0; i < Math.round(seconds * TICKS_PER_SEC); i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
        eachTick?.();
    }
}

const livingCrystals = (engine: GameEngine): Unit[] =>
    engine.units.filter((u) => u.characterId === COURT_CRYSTAL_ID && u.isAlive());
const crystalCells = (engine: GameEngine): string[] => livingCrystals(engine).map((u) => key(unitCell(u))).sort();

function moveTo(unit: Unit, at: Cell): void {
    Object.assign(unit, cellCentre(at));
}

describe('Crystal Pattern: ram', () => {
    it('sends the crystal nearest whoever stands by an unbroken tile, and the ram cracks it', () => {
        const engine = makeEngine();
        const brace = addBrace(engine, cell(10, 15));
        const byBrace = addHero(engine, cell(10, 13));
        const nearerCrystals = addHero(engine, cell(20, 12), 'p2');
        const [first, second] = addPattern(engine, [cell(10, 10), cell(20, 10)], {
            kind: 'ram',
            intervalSec: 3.5,
            nearTileGroup: BRACES,
            aimRangePx: 240,
        });
        const casts = recordCasts(engine);

        stepSeconds(engine, 5.5);
        expect(casts).toHaveLength(1);
        expect(casts[0]).toMatchObject({ unitId: first, abilityId: CRYSTAL_RAM_ABILITY_ID });
        expect(casts[0]!.payload.targetY).toBeCloseTo(cellCentre(cell(10, 13)).y, 0);
        expect(brace.dormant).toBe(false);
        expect(byBrace.hp).toBeLessThan(byBrace.maxHp);
        expect(nearerCrystals.hp).toBe(nearerCrystals.maxHp);

        // No unbroken tile left: now whoever is nearest a crystal.
        stepSeconds(engine, 2);
        expect(casts).toHaveLength(2);
        expect(casts[1]).toMatchObject({ unitId: second, abilityId: CRYSTAL_RAM_ABILITY_ID });
    });

    it('glides harmlessly into range first, then rams before the next beat', () => {
        const engine = makeEngine();
        const hero = addHero(engine, cell(15, 5));
        const aimRangePx = 200;
        addPattern(engine, [cell(5, 5)], { kind: 'ram', intervalSec: 4, aimRangePx });
        const casts = recordCasts(engine);
        let hpAtRam: number | undefined;
        stepSeconds(engine, 7.8, () => {
            if (casts.length === 2) hpAtRam ??= hero.hp;
        });

        expect(casts.map((c) => c.abilityId)).toEqual([CRYSTAL_GLIDE_ABILITY_ID, CRYSTAL_RAM_ABILITY_ID]);
        expect(casts[0]!.time).toBeCloseTo(4, 1);
        expect(casts[1]!.time).toBeLessThan(6);
        const [, ram] = casts;
        expect(Math.hypot(ram!.from.x - hero.x, ram!.from.y - hero.y)).toBeLessThan(aimRangePx);
        expect(hpAtRam).toBe(hero.maxHp);
        expect(hero.hp).toBeLessThan(hero.maxHp);
    });

    it('goes round a wall rather than ramming into it', () => {
        const engine = makeEngine([cell(12, 9), cell(12, 10), cell(12, 11)]);
        addHero(engine, cell(14, 10));
        addPattern(engine, [cell(10, 10)], { kind: 'ram', intervalSec: 4, aimRangePx: 240 });
        const casts = recordCasts(engine);
        stepSeconds(engine, 7.5);
        expect(casts.map((c) => c.abilityId)).toEqual([CRYSTAL_GLIDE_ABILITY_ID, CRYSTAL_RAM_ABILITY_ID]);
    });
});

describe('Crystal Pattern: nova', () => {
    it('has the crystals take turns, one each beat', () => {
        const engine = makeEngine();
        addHero(engine, cell(3, 25));
        const [a, b] = addPattern(engine, [cell(20, 5), cell(25, 5)], { kind: 'nova', intervalSec: 3 });
        const casts = recordCasts(engine);
        stepSeconds(engine, 9.5);
        expect(casts.map((c) => c.unitId)).toEqual([a, b, a]);
        expect(casts.every((c) => c.abilityId === CRYSTAL_BURST_ABILITY_ID)).toBe(true);
        casts.forEach((c, i) => expect(c.time).toBeCloseTo(3 * (i + 1), 1));
    });
});

describe('Crystal Pattern: swapSquares', () => {
    const squares = [6, 7, 8].flatMap((row) => [10, 11, 12, 13].map((col) => cell(col, row)));
    const light = squares.filter((c) => (c.col + c.row) % 2 === 0);
    const dark = squares.filter((c) => (c.col + c.row) % 2 !== 0);
    const swap: CrystalPattern = { kind: 'swapSquares', intervalSec: 3, squares, strikeRadiusPx: 28, damage: 2 };

    it('moves every crystal to the other colour and back, hurting only who is under a landing', () => {
        const engine = makeEngine();
        const under = addHero(engine, dark[1]!);
        const outside = addHero(engine, cell(12, 12), 'p2');
        addPattern(engine, light, swap);
        expect(crystalCells(engine)).toEqual(light.map(key).sort());

        stepSeconds(engine, 5);
        expect(crystalCells(engine)).toEqual(dark.map(key).sort());
        expect(under.maxHp - under.hp).toBe(2);
        expect(outside.hp).toBe(outside.maxHp);

        moveTo(under, cell(14, 12));
        stepSeconds(engine, 3);
        expect(crystalCells(engine)).toEqual(light.map(key).sort());
        expect(under.maxHp - under.hp).toBe(2);
    });

    it('refuses a start cell with no partner square', () => {
        const engine = makeEngine();
        expect(() => addPattern(engine, [cell(2, 2)], swap)).toThrow();
    });
});

describe('Crystal Pattern: cycle', () => {
    const routes = [
        [cell(10, 6), cell(11, 6), cell(12, 6)],
        [cell(10, 9), cell(11, 9), cell(12, 9)],
    ];
    const cycle: CrystalPattern = { kind: 'cycle', intervalSec: 2, routes, strikeRadiusPx: 28, damage: 2 };

    it('moves each crystal round its own route from where it starts, hurting whoever is under a landing', () => {
        const engine = makeEngine();
        const under = addHero(engine, cell(12, 6));
        addPattern(engine, [cell(10, 6), cell(11, 9)], cycle);
        const seen: string[][] = [];
        for (let i = 0; i < 4; i++) {
            stepSeconds(engine, i === 0 ? 3.8 : 2);
            seen.push(crystalCells(engine));
            if (i === 0) under.hp = under.maxHp;
            if (i === 1) {
                expect(under.maxHp - under.hp).toBe(2);
                moveTo(under, cell(20, 20));
            }
        }
        expect(seen).toEqual([
            ['11,6', '12,9'],
            ['10,9', '12,6'],
            ['10,6', '11,9'],
            ['11,6', '12,9'],
        ]);
    });

    it('refuses a start cell that is on no route', () => {
        const engine = makeEngine();
        expect(() => addPattern(engine, [cell(2, 2)], cycle)).toThrow();
    });
});

describe('Crystal Pattern: region, ownership and stop', () => {
    it('acts only while a hero is in its region, without losing the beat', () => {
        const engine = makeEngine();
        const hero = addHero(engine, cell(3, 25));
        addPattern(
            engine,
            [cell(20, 5)],
            { kind: 'nova', intervalSec: 3 },
            { activeRegion: { col: 15, row: 0, width: 15, height: 10 } },
        );
        const casts = recordCasts(engine);
        stepSeconds(engine, 7);
        expect(casts).toHaveLength(0);
        moveTo(hero, cell(16, 9));
        stepSeconds(engine, 3);
        expect(casts).toHaveLength(1);
        expect(casts[0]!.time).toBeCloseTo(9, 1);
        moveTo(hero, cell(16, 10));
        stepSeconds(engine, 6);
        expect(casts).toHaveLength(1);
    });

    it('never commands or shatters the crystals of another director', () => {
        const engine = makeEngine();
        const hero = addHero(engine, cell(10, 20));
        const nova = addPattern(
            engine,
            [cell(20, 5), cell(25, 5)],
            { kind: 'nova', intervalSec: 3 },
            { id: 'nova', stopWhenVariable: 'over' },
        );
        const ram = addPattern(engine, [cell(10, 16)], { kind: 'ram', intervalSec: 4, aimRangePx: 240 }, { id: 'ram' });
        const casts = recordCasts(engine);
        const heal = () => {
            hero.hp = hero.maxHp;
        };
        stepSeconds(engine, 13, heal);
        const abilitiesOf = (ids: readonly string[]) =>
            new Set(casts.filter((c) => ids.includes(c.unitId)).map((c) => c.abilityId));
        expect(abilitiesOf(nova)).toEqual(new Set([CRYSTAL_BURST_ABILITY_ID]));
        expect(abilitiesOf(ram)).toContain(CRYSTAL_RAM_ABILITY_ID);
        expect(abilitiesOf(ram)).not.toContain(CRYSTAL_BURST_ABILITY_ID);

        setBattleVariable(engine, 'over', 1);
        stepSeconds(engine, 0.1, heal);
        expect(livingCrystals(engine).map((u) => u.id)).toEqual(ram);
        expect(engine.directorManager.get('nova')!.finished).toBe(true);
        expect(engine.directorManager.get('ram')!.finished).toBe(false);
    });
});

describe('Crystal Ambush', () => {
    const INTERVAL_SEC = 3;

    function addAmbush(engine: GameEngine, config: Partial<CrystalAmbushDirectorConfig> = {}): void {
        engine.directorManager.add({
            type: 'crystalAmbush',
            id: 'ambush',
            intervalRounds: INTERVAL_SEC / ROUND_DURATION,
            attacks: [
                { kind: 'ram', whenVariable: 'ram' },
                { kind: 'nova', whenVariable: 'nova' },
                { kind: 'glide', whenVariable: 'glide' },
            ],
            ...config,
        });
    }

    it.each<[CrystalAmbushAttackKind, string]>([
        ['ram', CRYSTAL_RAM_ABILITY_ID],
        ['nova', CRYSTAL_BURST_ABILITY_ID],
        ['glide', CRYSTAL_GLIDE_ABILITY_ID],
    ])('raises a crystal near a hero for one %s, then it shatters', (kind, abilityId) => {
        const engine = makeEngine();
        const hero = addHero(engine, cell(12, 12));
        addAmbush(engine);
        const casts = recordCasts(engine);
        setBattleVariable(engine, kind, 1);
        stepSeconds(engine, INTERVAL_SEC + 0.1);
        // Still arriving: seen coming, not there yet.
        expect(engine.effects.some((e) => e.effectType === CONVERGING_COPIES_EFFECT_TYPE)).toBe(true);
        expect(livingCrystals(engine)).toHaveLength(0);
        stepSeconds(engine, CRYSTAL_AMBUSH_ARRIVAL_SECONDS);
        expect(casts.map((c) => c.abilityId)).toEqual([abilityId]);
        const { from, payload } = casts[0]!;
        const tiles = Math.hypot(from.x - hero.x, from.y - hero.y) / CELL_SIZE;
        expect(tiles).toBeGreaterThan(2.9);
        expect(tiles).toBeLessThan(4.1);
        if (kind === 'glide') {
            expect(payload.toX).toBeCloseTo(hero.x, 0);
            expect(payload.toY).toBeCloseTo(hero.y, 0);
        }
        expect(livingCrystals(engine)).toHaveLength(1);

        expect(resolveCastTint(livingCrystals(engine)[0]!, engine)).toBe(COURT_CRYSTAL_ATTACK_COLORS[kind]);

        stepSeconds(engine, 2.5);
        expect(livingCrystals(engine)).toHaveLength(0);
        expect(casts).toHaveLength(1);
    });

    it('does nothing while locked, saves nothing up, and uses only what is unlocked', () => {
        const engine = makeEngine();
        const hero = addHero(engine, cell(12, 12));
        addAmbush(engine);
        const casts = recordCasts(engine);
        const heal = () => {
            hero.hp = hero.maxHp;
        };
        stepSeconds(engine, INTERVAL_SEC * 3.5, heal);
        expect(casts).toHaveLength(0);

        setBattleVariable(engine, 'nova', 1);
        stepSeconds(engine, INTERVAL_SEC - 0.2, heal);
        expect(casts).toHaveLength(0);
        stepSeconds(engine, INTERVAL_SEC * 3, heal);
        expect(casts).toHaveLength(3);
        expect(new Set(casts.map((c) => c.abilityId))).toEqual(new Set([CRYSTAL_BURST_ABILITY_ID]));
    });

    it('raises nothing where no open ground is in sight', () => {
        const walls = [11, 12, 13].flatMap((col) => [11, 12, 13].map((row) => cell(col, row)));
        const engine = makeEngine(walls.filter((c) => key(c) !== '12,12'));
        addHero(engine, cell(12, 12));
        addAmbush(engine);
        setBattleVariable(engine, 'nova', 1);
        const casts = recordCasts(engine);
        stepSeconds(engine, INTERVAL_SEC * 2);
        expect(casts).toHaveLength(0);
        expect(livingCrystals(engine)).toHaveLength(0);
    });

    it('stops for good, and waits while world time stands still', () => {
        const engine = makeEngine();
        addHero(engine, cell(12, 12));
        addAmbush(engine, { stopWhenVariable: 'over' });
        setBattleVariable(engine, 'nova', 1);
        const casts = recordCasts(engine);
        for (let i = 0; i < INTERVAL_SEC * TICKS_PER_SEC * 2; i++) engine.directorManager.tick(0);
        expect(casts).toHaveLength(0);
        setBattleVariable(engine, 'over', 1);
        stepSeconds(engine, INTERVAL_SEC * 2);
        expect(casts).toHaveLength(0);
        expect(engine.directorManager.get('ambush')!.finished).toBe(true);
    });
});

describe('save and restore', () => {
    it('brings a crystal that was still arriving', () => {
        const engine = makeEngine();
        addHero(engine, cell(12, 12));
        engine.directorManager.add({
            type: 'crystalAmbush',
            id: 'ambush',
            intervalRounds: 0.3,
            attacks: [{ kind: 'nova', whenVariable: 'nova' }],
        });
        setBattleVariable(engine, 'nova', 1);
        stepSeconds(engine, 3.1);
        expect(livingCrystals(engine)).toHaveLength(0);

        const json = JSON.parse(JSON.stringify(engine.toJSON()));
        const restored = GameEngine.fromJSON(json, 'p1', makeTerrain(), { inferMissingOrderPause: false });
        engines.push(restored);
        for (const e of [engine, restored]) stepSeconds(e, CRYSTAL_AMBUSH_ARRIVAL_SECONDS);
        expect(crystalCells(engine)).toHaveLength(1);
        expect(crystalCells(restored)).toEqual(crystalCells(engine));
    });

    it('carries on exactly the same from the middle of an approach', () => {
        const engine = makeEngine();
        addHero(engine, cell(12, 12));
        addPattern(
            engine,
            [cell(2, 12)],
            { kind: 'ram', intervalSec: 3.5, aimRangePx: 200 },
            { id: 'ram', activeRegion: { col: 0, row: 0, width: 20, height: 20 }, stopWhenVariable: 'over' },
        );
        addPattern(
            engine,
            [cell(20, 20)],
            {
                kind: 'swapSquares',
                intervalSec: 3,
                squares: [cell(20, 20), cell(21, 20)],
                strikeRadiusPx: 28,
                damage: 3,
            },
            { id: 'swap' },
        );
        engine.directorManager.add({
            type: 'crystalAmbush',
            id: 'ambush',
            intervalRounds: 0.4,
            attacks: [
                { kind: 'nova', whenVariable: 'unlocked' },
                { kind: 'glide', whenVariable: 'unlocked' },
            ],
        });
        setBattleVariable(engine, 'unlocked', 1);
        stepSeconds(engine, 4.2);
        expect(engine.directorManager.getState('ram', CRYSTAL_PATTERN_DIRECTOR)!.approachingId).toBeDefined();

        const json = JSON.parse(JSON.stringify(engine.toJSON()));
        const restored = GameEngine.fromJSON(json, 'p1', makeTerrain(), { inferMissingOrderPause: false });
        engines.push(restored);
        expect(restored.directorManager.toJSON()).toEqual(engine.directorManager.toJSON());

        const [original, copy] = [engine, restored].map((e) => {
            const casts = recordCasts(e);
            stepSeconds(e, 9, () => {
                for (const u of e.units) if (u.isPlayerControlled()) u.hp = u.maxHp;
            });
            return casts;
        });
        expect(new Set(original!.map((c) => c.abilityId)).size).toBeGreaterThan(1);
        expect(copy).toEqual(original);
        expect(restored.directorManager.toJSON()).toEqual(engine.directorManager.toJSON());
    });
});
