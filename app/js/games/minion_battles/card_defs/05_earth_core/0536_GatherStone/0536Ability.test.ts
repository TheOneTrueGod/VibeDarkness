import { describe, expect, it, vi } from 'vitest';
import '../../../abilities/AbilityRegistry';
import { GatherStoneAbility_0536 } from './0536Ability';
import { Unit } from '../../../game/units/Unit';
import type { AbilityEngineContext } from '../../../abilities/AbilityEngineContext';
import { enterInterval, timingsFor } from '../earthCoreTestHelpers';
import { EventBus } from '../../../game/EventBus';
import { Rock } from '../../../resources/Rock';
import { TerrainType } from '../../../terrain/TerrainType';
import type { ResolvedTarget } from '../../../game/types';
import {
    snapSquareTileAreaCenter,
    worldToTile,
} from '../../../abilities/tileAreaHelpers';
import { tileAreaHitbox, tileShapes } from '../../../hitboxes/TileAreaHitboxSpec';
import {
    EARTH_TREE_ID,
    EARTH_NODE_GATHER_STONE_RUBBLE_STRIKE,
} from '../../../../../researchTrees/trees/earth';
import {
    GATHER_STONE_ROCK_RESOURCE_PER_TILE,
    GATHER_STONE_BRICK_ROCK_RESOURCE,
    GATHER_STONE_GRAVEL_ROCK_RESOURCE,
    GATHER_STONE_RUBBLE_DAMAGE,
} from '../earthCoreConstants';
import { ensureAbilityRuntimeState } from '../../../abilities/abilityUses';
import type { Effect } from '../../../game/effects/Effect';
import { ABSORB_PARTICLE_EFFECT_TYPE } from '../../../game/effects/absorbBurst';

const CELL = 40;
const center = (col: number, row: number) => ({ x: col * CELL + CELL / 2, y: row * CELL + CELL / 2 });

function makeUnit(config: { id: string; teamId: 'player' | 'enemy'; col: number; row: number }): Unit {
    const { x, y } = center(config.col, config.row);
    return new Unit({
        x,
        y,
        hp: 100,
        speed: 100,
        teamId: config.teamId,
        ownerId: config.teamId === 'player' ? 'p1' : 'ai',
        characterId: config.teamId === 'player' ? 'player' : 'dark_wolf',
        name: config.teamId === 'player' ? 'player' : 'dark_wolf',
    });
}

const STONE_HEALTH = 100;

interface TerrainStub {
    types: Map<string, TerrainType>;
    width: number;
    height: number;
    destroyRock: ReturnType<typeof vi.fn>;
}

function makeEngine(opts: {
    terrain?: Record<string, TerrainType>;
    gridW?: number;
    gridH?: number;
    researchNodes?: string[];
    units?: Unit[];
}): { engine: unknown; terrain: TerrainStub; eventBus: EventBus } {
    const eventBus = new EventBus();
    const types = new Map<string, TerrainType>(Object.entries(opts.terrain ?? {}) as [string, TerrainType][]);
    const width = opts.gridW ?? 40;
    const height = opts.gridH ?? 40;
    const health = new Map<string, number>();
    const destroyRock = vi.fn((col: number, row: number) => {
        const key = `${col},${row}`;
        health.set(key, 0);
        types.set(key, TerrainType.Gravel);
    });
    const terrain: TerrainStub = { types, width, height, destroyRock };
    const engine = {
        units: opts.units ?? [],
        getUnit: (id: string) => (opts.units ?? []).find((u) => u.id === id),
        gameTime: 0,
        eventBus,
        addEffect: () => {},
        addEffectEmitter: () => {},
        localPlayerId: 'p1',
        getPlayerResearchNodes: (_playerId: string, treeId: string) =>
            treeId === EARTH_TREE_ID ? (opts.researchNodes ?? []) : [],
        terrainManager: {
            getEffectiveTerrainType: (col: number, row: number) =>
                types.get(`${col},${row}`) ?? TerrainType.Grass,
            getGridSize: () => ({ width, height, cellSize: CELL }),
            isInBounds: (col: number, row: number) => col >= 0 && row >= 0 && col < width && row < height,
            isIntactRockAt: (col: number, row: number) =>
                col >= 0 && row >= 0 && col < width && row < height && types.get(`${col},${row}`) === TerrainType.Rock,
            canSourceAffectRockAt: (col: number, row: number) =>
                col >= 0 && row >= 0 && col < width && row < height && types.get(`${col},${row}`) === TerrainType.Rock,
            destroyRock,
            convertFloorTile: (col: number, row: number, type: TerrainType) => {
                types.set(`${col},${row}`, type);
                return true;
            },
            getRockHealth: (col: number, row: number) =>
                types.get(`${col},${row}`) === TerrainType.Rock ? (health.get(`${col},${row}`) ?? STONE_HEALTH) : 0,
            getRockMaxHealth: () => STONE_HEALTH,
            grid: { gridToWorld: (col: number, row: number) => center(col, row) },
        },
    };
    return { engine, terrain, eventBus };
}

const pixelTarget = (col: number, row: number): ResolvedTarget[] => [
    { type: 'pixel', position: center(col, row) },
];

describe('tileAreaHelpers', () => {
    it('clamps each axis of the center to +/- maxTileOffset', () => {
        const c = center(5, 5);
        expect(snapSquareTileAreaCenter(c.x, c.y, ...axis(25, 5), 2)).toEqual({ col: 7, row: 5 });
        expect(snapSquareTileAreaCenter(c.x, c.y, ...axis(25, 25), 2)).toEqual({ col: 7, row: 7 });
        expect(snapSquareTileAreaCenter(c.x, c.y, ...axis(0, 0), 2)).toEqual({ col: 3, row: 3 });
        // in range: unchanged
        expect(snapSquareTileAreaCenter(c.x, c.y, ...axis(6, 4), 2)).toEqual({ col: 6, row: 4 });
        // maxTileOffset 0 => always centered on caster
        expect(snapSquareTileAreaCenter(c.x, c.y, ...axis(9, 9), 0)).toEqual({ col: 5, row: 5 });
    });

    it('returns 9 row-major cells for a half=1 area', () => {
        const square = tileAreaHitbox({
            anchor: { kind: 'chebyshev', maxTileOffset: 2 },
            shape: tileShapes.square(1),
            castRange: 180,
        });
        const cells = square.cellsAround({ col: 7, row: 5 });
        expect(cells).toHaveLength(9);
        expect(cells[0]).toEqual({ col: 6, row: 4 });
        expect(cells[4]).toEqual({ col: 7, row: 5 });
        expect(cells[8]).toEqual({ col: 8, row: 6 });
    });

    it('worldToTile matches floor(x / CELL_SIZE)', () => {
        expect(worldToTile(215, 41)).toEqual({ col: 5, row: 1 });
    });
});

function axis(col: number, row: number): [number, number] {
    const { x, y } = center(col, row);
    return [x, y];
}

describe('TileAreaHitboxSpec (square preset)', () => {
    it('is ground-only and never a lock-on', () => {
        const hb = tileAreaHitbox({
            anchor: { kind: 'chebyshev', maxTileOffset: 2 },
            shape: tileShapes.square(1),
            castRange: 180,
        });
        expect(hb.numTargets).toBe(0);
        expect(hb.maxRange).toBe(180);
        expect(hb.resolveTargets({} as Unit, { x: 0, y: 0 }, [])).toEqual([]);
        expect(hb.resolveHits({} as never, {} as Unit, 0, 0)).toEqual([]);
    });

    it('draws a closed square and returns no candidates', () => {
        const hb = tileAreaHitbox({
            anchor: { kind: 'chebyshev', maxTileOffset: 2 },
            shape: tileShapes.square(1),
            castRange: 180,
        });
        const calls: string[] = [];
        const gr = {
            clear: () => calls.push('clear'),
            moveTo: () => calls.push('moveTo'),
            lineTo: () => calls.push('lineTo'),
            circle: () => calls.push('circle'),
            fill: () => calls.push('fill'),
            stroke: () => calls.push('stroke'),
        };
        const out = hb.renderTargetingPreview(gr, { x: 220, y: 220, radius: 12 } as never, { x: 260, y: 220 }, []);
        expect(out).toEqual([]);
        expect(calls).toContain('moveTo');
        expect(calls).toContain('fill');
        expect(calls).toContain('stroke');
    });
});

const gather = (engine: unknown, caster: Unit, targets: ResolvedTarget[]): void =>
    enterInterval(GatherStoneAbility_0536, 'gather', engine as AbilityEngineContext, caster, targets);

describe('Gather Stone (0536) cast behaviours', () => {
    it('declarative, and nothing fires before the gather window', () => {
        const caster = makeUnit({ id: 'caster', teamId: 'player', col: 5, row: 5 });
        caster.attachResource(new Rock(), new EventBus());
        const { engine, terrain } = makeEngine({ terrain: { '5,5': TerrainType.Rock } });

        enterInterval(GatherStoneAbility_0536, 'windup', engine as AbilityEngineContext, caster, pixelTarget(5, 5));
        expect(terrain.destroyRock).not.toHaveBeenCalled();

        gather(engine, caster, pixelTarget(5, 5));
        expect(terrain.destroyRock).toHaveBeenCalledTimes(1);
    });

    it('breaks each intact rock tile in the 3x3 and banks 0.5 rock per full tile of durability removed', () => {
        const caster = makeUnit({ id: 'caster', teamId: 'player', col: 5, row: 5 });
        caster.attachResource(new Rock(), new EventBus());
        const { engine, terrain } = makeEngine({
            terrain: {
                '4,5': TerrainType.Rock,
                '5,5': TerrainType.Rock,
                '6,5': TerrainType.Rock,
                '5,4': TerrainType.Grass,
                '7,5': TerrainType.Rock, // outside the 3x3 centered on (5,5)
            },
        });

        gather(engine, caster, pixelTarget(5, 5));

        expect(terrain.destroyRock).toHaveBeenCalledTimes(3);
        for (const c of [[4, 5], [5, 5], [6, 5]]) {
            expect(terrain.destroyRock).toHaveBeenCalledWith(c[0], c[1], caster.id);
            expect(terrain.types.get(`${c[0]},${c[1]}`)).toBe(TerrainType.Gravel);
        }
        expect(terrain.types.get('7,5')).toBe(TerrainType.Rock);
        // Each tile loses all its durability: 3 tiles' worth, at 0.5 rock per tile.
        expect(caster.getResource('rock')!.current).toBeCloseTo(3 * GATHER_STONE_ROCK_RESOURCE_PER_TILE);
    });

    it('restores one use of each rock throw for every two rock tiles broken', () => {
        const caster = makeUnit({ id: 'caster', teamId: 'player', col: 5, row: 5 });
        caster.attachResource(new Rock(), new EventBus());
        caster.abilities = ['0536', 'throw_rock', 'throw_charged_rock'];
        for (const id of ['throw_rock', 'throw_charged_rock']) {
            ensureAbilityRuntimeState(caster, id);
            caster.abilityRuntime[id]!.maxUses = 5;
            caster.abilityRuntime[id]!.currentUses = 0;
        }
        // Five rock tiles: two full pairs, so two uses each (the odd tile restores nothing).
        const { engine } = makeEngine({
            terrain: {
                '4,4': TerrainType.Rock,
                '5,4': TerrainType.Rock,
                '6,4': TerrainType.Rock,
                '4,5': TerrainType.Rock,
                '5,5': TerrainType.Rock,
            },
        });

        gather(engine, caster, pixelTarget(5, 5));

        expect(caster.abilityRuntime['throw_rock']!.currentUses).toBe(2);
        expect(caster.abilityRuntime['throw_charged_rock']!.currentUses).toBe(2);
    });

    it('bursts rock chips out of every broken tile toward the caster', () => {
        const caster = makeUnit({ id: 'caster', teamId: 'player', col: 5, row: 5 });
        caster.attachResource(new Rock(), new EventBus());
        const { engine } = makeEngine({ terrain: { '4,5': TerrainType.Rock, '6,5': TerrainType.Rock } });
        const effects: Effect[] = [];
        (engine as { addEffect: (e: Effect) => void }).addEffect = (e) => effects.push(e);

        gather(engine, caster, pixelTarget(5, 5));

        const chips = effects.filter((e) => e.effectType === ABSORB_PARTICLE_EFFECT_TYPE);
        const byTile = (col: number) => chips.filter((e) => Math.floor(e.x / CELL) === col);
        for (const col of [4, 6]) {
            expect(byTile(col).length).toBeGreaterThanOrEqual(3);
            expect(byTile(col).length).toBeLessThanOrEqual(6);
        }
        expect(chips.every((e) => (e.effectData as { targetUnitId?: string }).targetUnitId === caster.id)).toBe(true);
    });

    it('leaves brick standing, even with brick access, and banks its own rock amount for each', () => {
        const caster = makeUnit({ id: 'caster', teamId: 'player', col: 5, row: 5 });
        caster.attachResource(new Rock(), new EventBus());
        const { engine, terrain } = makeEngine({
            terrain: { '4,5': TerrainType.Brick, '6,5': TerrainType.Brick, '5,4': TerrainType.Rock },
        });
        // A caster with brick access could otherwise break it.
        const tm = (engine as { terrainManager: Record<string, unknown> }).terrainManager;
        tm.canSourceAffectRockAt = (col: number, row: number) =>
            [TerrainType.Rock, TerrainType.Brick].includes(terrain.types.get(`${col},${row}`)!);

        gather(engine, caster, pixelTarget(5, 5));

        expect(terrain.destroyRock).toHaveBeenCalledTimes(1);
        expect(terrain.destroyRock).toHaveBeenCalledWith(5, 4, caster.id);
        expect(terrain.types.get('4,5')).toBe(TerrainType.Brick);
        expect(terrain.types.get('6,5')).toBe(TerrainType.Brick);
        // One rock tile plus two bricks.
        expect(caster.getResource('rock')!.current)
            .toBeCloseTo(GATHER_STONE_ROCK_RESOURCE_PER_TILE + 2 * GATHER_STONE_BRICK_ROCK_RESOURCE);
    });

    it('gathers gravel for its own rock amount and scrapes it down to dirt', () => {
        const caster = makeUnit({ id: 'caster', teamId: 'player', col: 5, row: 5 });
        caster.attachResource(new Rock(), new EventBus());
        const { engine, terrain } = makeEngine({
            terrain: { '4,5': TerrainType.Gravel, '6,5': TerrainType.Gravel, '5,4': TerrainType.Rock },
        });

        gather(engine, caster, pixelTarget(5, 5));

        expect(terrain.types.get('4,5')).toBe(TerrainType.Dirt);
        expect(terrain.types.get('6,5')).toBe(TerrainType.Dirt);
        // The rock it broke this cast is left as gravel, not gathered again.
        expect(terrain.types.get('5,4')).toBe(TerrainType.Gravel);
        expect(caster.getResource('rock')!.current)
            .toBeCloseTo(GATHER_STONE_ROCK_RESOURCE_PER_TILE + 2 * GATHER_STONE_GRAVEL_ROCK_RESOURCE);
    });

    it('banks rock from a patch of only brick', () => {
        const caster = makeUnit({ id: 'caster', teamId: 'player', col: 5, row: 5 });
        caster.attachResource(new Rock(), new EventBus());
        const { engine, terrain } = makeEngine({ terrain: { '5,5': TerrainType.Brick } });

        gather(engine, caster, pixelTarget(5, 5));

        expect(terrain.destroyRock).not.toHaveBeenCalled();
        expect(caster.getResource('rock')!.current)
            .toBeCloseTo(GATHER_STONE_BRICK_ROCK_RESOURCE);
    });

    it('skips out-of-bounds cells so edge-of-map voids do not grant rock', () => {
        const caster = makeUnit({ id: 'caster', teamId: 'player', col: 5, row: 5 });
        caster.attachResource(new Rock(), new EventBus());
        const { engine, terrain } = makeEngine({
            gridW: 6,
            terrain: { '4,5': TerrainType.Rock, '5,5': TerrainType.Rock, '6,5': TerrainType.Rock },
        });

        gather(engine, caster, pixelTarget(5, 5));

        expect(terrain.destroyRock).toHaveBeenCalledTimes(2);
        expect(terrain.destroyRock).not.toHaveBeenCalledWith(6, 5, expect.anything());
        expect(caster.getResource('rock')!.current).toBeCloseTo(2 * GATHER_STONE_ROCK_RESOURCE_PER_TILE);
    });

    it('does not strike rubble-standing enemies without the Grinding Debris node', () => {
        const caster = makeUnit({ id: 'caster', teamId: 'player', col: 5, row: 5 });
        caster.attachResource(new Rock(), new EventBus());
        const enemy = makeUnit({ id: 'enemy', teamId: 'enemy', col: 5, row: 5 });
        const { engine } = makeEngine({ terrain: { '5,5': TerrainType.Gravel }, units: [caster, enemy] });

        gather(engine, caster, pixelTarget(5, 5));

        expect(enemy.hp).toBe(enemy.maxHp);
        expect(timingsFor(GatherStoneAbility_0536, caster, engine).find((i) => i.id === 'gather')?.castBehaviours).toHaveLength(1);
    });

    it('with the node, attaches the rubble strike and hits each rubble-standing enemy once for 6', () => {
        const caster = makeUnit({ id: 'caster', teamId: 'player', col: 5, row: 5 });
        caster.attachResource(new Rock(), new EventBus());
        const onRubble = makeUnit({ id: 'on_rubble', teamId: 'enemy', col: 5, row: 5 });
        const onGrass = makeUnit({ id: 'on_grass', teamId: 'enemy', col: 6, row: 5 });
        const outsideRegion = makeUnit({ id: 'outside', teamId: 'enemy', col: 9, row: 9 });
        const { engine } = makeEngine({
            terrain: { '5,5': TerrainType.Gravel, '9,9': TerrainType.Gravel },
            researchNodes: [EARTH_NODE_GATHER_STONE_RUBBLE_STRIKE],
            units: [caster, onRubble, onGrass, outsideRegion],
        });

        expect(timingsFor(GatherStoneAbility_0536, caster, engine).find((i) => i.id === 'gather')?.castBehaviours).toHaveLength(2);
        gather(engine, caster, pixelTarget(5, 5));

        expect(onRubble.maxHp - onRubble.hp).toBe(GATHER_STONE_RUBBLE_DAMAGE);
        expect(onGrass.hp).toBe(onGrass.maxHp);
        expect(outsideRegion.hp).toBe(outsideRegion.maxHp);
    });

    it('bails cleanly when there is no terrain manager', () => {
        const caster = makeUnit({ id: 'caster', teamId: 'player', col: 5, row: 5 });
        const engine = { units: [], gameTime: 0, eventBus: new EventBus(), addEffect: () => {}, addEffectEmitter: () => {}, terrainManager: null };
        expect(() => gather(engine, caster, pixelTarget(5, 5))).not.toThrow();
    });
});

/** The `mark` select's preview forecast, drawn into a recorder: labels and the centres of rings. */
function forecast(engine: unknown, caster: Unit, col: number, row: number) {
    const mark = timingsFor(GatherStoneAbility_0536, caster, engine).find((i) => i.id === 'mark');
    const def = mark?.targetDef;
    if (!def || def.kind !== 'select' || !def.renderPreviewExtras) throw new Error('mark select has no forecast');
    const labels: string[] = [];
    const rings: { x: number; y: number }[] = [];
    const gr = {
        clear: () => {},
        moveTo: () => {},
        lineTo: () => {},
        circle: (x: number, y: number) => rings.push({ x, y }),
        fill: () => {},
        stroke: () => {},
        label: (text: string, _x: number, _y: number, _color: number, options?: { resourceIcon?: string }) =>
            labels.push(`${text} ${options?.resourceIcon ?? ''}`.trim()),
    };
    def.renderPreviewExtras(gr, { caster, aim: center(col, row), engine });
    return { labels, rings };
}

describe('Gather Stone (0536) aim forecast', () => {
    const MIXED_PATCH = {
        '4,4': TerrainType.Rock,
        '5,4': TerrainType.Rock,
        '6,4': TerrainType.Brick,
        '4,6': TerrainType.Gravel,
    };

    it('labels the rock the cast then banks with the rock icon, without touching the terrain', () => {
        const caster = makeUnit({ id: 'caster', teamId: 'player', col: 5, row: 5 });
        caster.attachResource(new Rock(), new EventBus());
        const { engine, terrain } = makeEngine({ terrain: MIXED_PATCH });

        const { labels } = forecast(engine, caster, 5, 5);
        expect(terrain.destroyRock).not.toHaveBeenCalled();
        expect(terrain.types.get('4,6')).toBe(TerrainType.Gravel);

        gather(engine, caster, pixelTarget(5, 5));
        const banked = caster.getResource('rock')!.current;
        expect(banked).toBe(2 * GATHER_STONE_ROCK_RESOURCE_PER_TILE + GATHER_STONE_BRICK_ROCK_RESOURCE + GATHER_STONE_GRAVEL_ROCK_RESOURCE);
        expect(labels).toEqual([`+${banked} rock`]);
    });

    it('caps the label at the rock the caster has room for', () => {
        const caster = makeUnit({ id: 'caster', teamId: 'player', col: 5, row: 5 });
        const rock = new Rock();
        rock.current = rock.max - 0.5;
        caster.attachResource(rock, new EventBus());
        const { engine } = makeEngine({ terrain: MIXED_PATCH });

        expect(forecast(engine, caster, 5, 5).labels).toEqual(['+0.5 rock']);
    });

    it('with Grinding Debris, rings only the enemies the rubble strike will hit', () => {
        const caster = makeUnit({ id: 'caster', teamId: 'player', col: 5, row: 5 });
        caster.attachResource(new Rock(), new EventBus());
        const onGravel = makeUnit({ id: 'on_gravel', teamId: 'enemy', col: 4, row: 6 });
        const onRock = makeUnit({ id: 'on_rock', teamId: 'enemy', col: 4, row: 4 });
        const onBrick = makeUnit({ id: 'on_brick', teamId: 'enemy', col: 6, row: 4 });
        const onGrass = makeUnit({ id: 'on_grass', teamId: 'enemy', col: 6, row: 6 });
        const allyOnGravel = makeUnit({ id: 'ally', teamId: 'player', col: 5, row: 6 });
        const units = [caster, onGravel, onRock, onBrick, onGrass, allyOnGravel];
        const terrain = { ...MIXED_PATCH, '5,6': TerrainType.Gravel };

        const without = makeEngine({ terrain, units });
        expect(forecast(without.engine, caster, 5, 5).rings).toEqual([]);

        const withNode = makeEngine({ terrain, units, researchNodes: [EARTH_NODE_GATHER_STONE_RUBBLE_STRIKE] });
        const { rings } = forecast(withNode.engine, caster, 5, 5);
        expect(rings).toHaveLength(2);
        expect(rings).toEqual(expect.arrayContaining([
            { x: onGravel.x, y: onGravel.y },
            { x: onRock.x, y: onRock.y },
        ]));
    });
});
