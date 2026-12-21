import { describe, it, expect, vi } from 'vitest';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import type { Unit } from '../units/Unit';
import { TILE_FLICKER_PATTERN, TriggerManager, type TriggerActionHost } from './TriggerManager';
import { UnitTag } from '../units/unitTag';
import type { MissionConditionContext } from './missionConditions';
import type { TriggerDef } from './triggerTypes';

interface FakeUnit {
    id: string;
    x: number;
    y: number;
    teamId: string;
    characterId: string;
    ownerId: string;
    tags: string[];
    hp: number;
}

function fakeUnit(id: string, col: number, row: number, ownerId = 'p1'): FakeUnit {
    return {
        id,
        x: (col + 0.5) * CELL_SIZE,
        y: (row + 0.5) * CELL_SIZE,
        teamId: ownerId === 'ai' ? 'enemy' : 'player',
        characterId: ownerId === 'ai' ? 'dark_wolf' : 'player',
        ownerId,
        tags: [],
        hp: 10,
    };
}

function asUnit(u: FakeUnit): Unit {
    return Object.assign(u, {
        isAlive: () => u.hp > 0,
        isPlayerControlled: () => u.ownerId !== 'ai',
    }) as unknown as Unit;
}

function setup(triggers: TriggerDef[], units: FakeUnit[]) {
    const ctx = {
        units: units.map(asUnit),
        terrainManager: null,
        roundNumber: 1,
        gameTime: 0,
        specialTiles: [] as { defId: string; col: number; row: number; hp: number }[],
        isObjectiveCompleted: () => false,
    } as unknown as MissionConditionContext & { gameTime: number; specialTiles: { defId: string; col: number; row: number; hp: number }[] };
    const host: TriggerActionHost = {
        spawnWave: vi.fn(),
        emitMessage: vi.fn(),
        revealObjectives: vi.fn(),
        addEffect: vi.fn(),
        killUnit: vi.fn((unit: Unit) => { (unit as unknown as FakeUnit).hp = 0; }),
        declareVictory: vi.fn(),
        wakeSpecialTile: vi.fn(),
        setSpecialTileFlickerLit: vi.fn(),
        extinguishSpecialTile: vi.fn(),
        lockSpecialTileActivation: vi.fn(),
    };
    const manager = new TriggerManager(ctx);
    manager.registerTriggers(triggers);
    return { manager, host, ctx };
}

const ROAD = { type: 'rect', col: 10, row: 0, width: 5, height: 5 } as const;

function enterRoad(overrides: Partial<TriggerDef> = {}): TriggerDef {
    return {
        id: 'left_cave',
        events: [{ type: 'unitEntersRegion', region: ROAD, unit: { owner: 'anyPlayer' } }],
        actions: [{ type: 'message', text: 'out' }],
        ...overrides,
    };
}

describe('TriggerManager', () => {
    it('fires when a matching unit enters the region, once by default', () => {
        const hero = fakeUnit('hero', 2, 2);
        const { manager, host } = setup([enterRoad()], [hero]);

        manager.process(host);
        expect(host.emitMessage).not.toHaveBeenCalled();

        hero.x = 11.5 * CELL_SIZE;
        manager.process(host);
        expect(host.emitMessage).toHaveBeenCalledTimes(1);
        expect(manager.hasFired('left_cave')).toBe(true);

        hero.x = 2.5 * CELL_SIZE;
        manager.process(host);
        hero.x = 11.5 * CELL_SIZE;
        manager.process(host);
        expect(host.emitMessage).toHaveBeenCalledTimes(1);
    });

    it('ignores units the filter excludes, and repeats on each entry when fireOnce is false', () => {
        const wolf = fakeUnit('wolf', 11, 1, 'ai');
        const hero = fakeUnit('hero', 2, 2);
        const { manager, host } = setup([enterRoad({ fireOnce: false })], [wolf, hero]);
        manager.process(host);
        expect(host.emitMessage).not.toHaveBeenCalled();

        hero.x = 11.5 * CELL_SIZE;
        manager.process(host);
        manager.process(host); // still inside: no new entry
        hero.x = 2.5 * CELL_SIZE;
        manager.process(host);
        hero.x = 12.5 * CELL_SIZE;
        manager.process(host);
        expect(host.emitMessage).toHaveBeenCalledTimes(2);
    });

    it('checks conditions with and / or / not and triggerFired', () => {
        const hero = fakeUnit('hero', 11, 1);
        const gated = enterRoad({
            id: 'gated',
            conditions: [{ type: 'and', conditions: [{ type: 'triggerFired', triggerId: 'other' }, { type: 'not', condition: { type: 'atLeastRound', round: 5 } }] }],
        });
        const { manager, host } = setup([gated], [hero]);
        manager.process(host);
        expect(host.emitMessage).not.toHaveBeenCalled();
        expect(manager.hasFired('gated')).toBe(false);
    });

    it('a disabled trigger waits for setTriggerEnabled, and units already inside do not count as entering', () => {
        const hero = fakeUnit('hero', 11, 1);
        const sleeper = enterRoad({ id: 'sleeper', enabled: false });
        const waker: TriggerDef = {
            id: 'waker',
            events: [{ type: 'unitEntersRegion', region: { type: 'rect', col: 0, row: 0, width: 5, height: 5 } }],
            actions: [{ type: 'setTriggerEnabled', triggerId: 'sleeper', enabled: true }],
        };
        const { manager, host } = setup([sleeper, waker], [hero]);
        manager.process(host);
        expect(host.emitMessage).not.toHaveBeenCalled();

        hero.x = 2.5 * CELL_SIZE; // wakes the sleeper
        manager.process(host);
        expect(manager.isEnabled(sleeper)).toBe(true);
        hero.x = 11.5 * CELL_SIZE;
        manager.process(host);
        expect(host.emitMessage).toHaveBeenCalledTimes(1);
    });

    it('spawnWave nearTriggeringUnit centres every entry on the unit that entered', () => {
        const hero = fakeUnit('hero', 12, 3);
        const trigger = enterRoad({
            actions: [
                {
                    type: 'spawnWave',
                    spawns: [{ characterId: 'dark_wolf', spawnBehaviour: 'edgeOfMap', inDarkness: true, spawnCount: 2, unitAITreeId: 'hunt' }],
                    nearTriggeringUnit: { radiusTiles: 6 },
                },
            ],
        });
        const { manager, host } = setup([trigger], [hero]);
        manager.process(host);
        expect(host.spawnWave).toHaveBeenCalledWith(
            [expect.objectContaining({ spawnBehaviour: 'anywhere', inDarkness: true, spawnTarget: { x: hero.x, y: hero.y, radius: 6 } })],
            undefined,
        );
    });

    it('round-trips its state through JSON', () => {
        const hero = fakeUnit('hero', 11, 1);
        const { manager, host, ctx } = setup([enterRoad({ fireOnce: false })], [hero]);
        manager.process(host);
        const restored = new TriggerManager(ctx);
        restored.setTriggers([enterRoad({ fireOnce: false })]);
        restored.restoreFromJSON(JSON.parse(JSON.stringify(manager.toJSON())));
        expect(restored.hasFired('left_cave')).toBe(true);
        restored.process(host); // hero still inside: no re-fire after restore
        expect(host.emitMessage).toHaveBeenCalledTimes(1);
    });

    describe('battleVariableAtLeast', () => {
        function gated(): TriggerDef {
            return {
                id: 'growth_2',
                events: [{ type: 'everyTick' }],
                conditions: [{ type: 'battleVariableAtLeast', variable: 'gardenGrowthPhase', value: 2 }],
                actions: [{ type: 'message', text: 'grown' }],
            };
        }

        it('fires the first tick the variable reaches the value, and not before', () => {
            const { manager, host, ctx } = setup([gated()], []);
            const vars: Record<string, number> = {};
            (ctx as { battleVariables?: Record<string, number> }).battleVariables = vars;

            manager.process(host);
            expect(manager.hasFired('growth_2')).toBe(false);
            vars.gardenGrowthPhase = 1;
            manager.process(host);
            expect(manager.hasFired('growth_2')).toBe(false);
            vars.gardenGrowthPhase = 2;
            manager.process(host);
            expect(manager.hasFired('growth_2')).toBe(true);
            manager.process(host);
            expect(host.emitMessage).toHaveBeenCalledTimes(1);
        });

        it('treats a variable that was never set as 0', () => {
            const { manager, host } = setup([gated()], []);
            manager.process(host);
            expect(manager.hasFired('growth_2')).toBe(false);
        });
    });

    describe('finale actions', () => {
        const everyTick = { type: 'everyTick' } as const;

        it('addUnitTag tags only living matching units, once', () => {
            const hero = fakeUnit('hero', 1, 1);
            const wolf = fakeUnit('wolf', 2, 2, 'ai');
            const { manager, host } = setup(
                [{ id: 'cut', events: [everyTick], actions: [{ type: 'addUnitTag', units: { owner: 'anyPlayer' }, tag: UnitTag.Cutscene }] }],
                [hero, wolf],
            );
            manager.process(host);
            manager.process(host);
            expect(hero.tags).toEqual([UnitTag.Cutscene]);
            expect(wolf.tags).toEqual([]);
        });

        it('triggerFired.afterSeconds waits that long after the first firing, and survives a checkpoint', () => {
            const { manager, host, ctx } = setup(
                [
                    { id: 'start', events: [everyTick], actions: [] },
                    {
                        id: 'end',
                        events: [everyTick],
                        conditions: [{ type: 'triggerFired', triggerId: 'start', afterSeconds: 1 }],
                        actions: [{ type: 'victory', missionResult: 'done' }],
                    },
                ],
                [],
            );
            ctx.gameTime = 5;
            manager.process(host);
            ctx.gameTime = 5.9;
            manager.process(host);
            expect(host.declareVictory).not.toHaveBeenCalled();

            const restored = new TriggerManager(ctx);
            restored.setTriggers([
                { id: 'start', events: [everyTick], actions: [] },
                {
                    id: 'end',
                    events: [everyTick],
                    conditions: [{ type: 'triggerFired', triggerId: 'start', afterSeconds: 1 }],
                    actions: [{ type: 'victory', missionResult: 'done' }],
                },
            ]);
            restored.restoreFromJSON(JSON.parse(JSON.stringify(manager.toJSON())));
            ctx.gameTime = 6;
            restored.process(host);
            expect(host.declareVictory).toHaveBeenCalledWith('done');
        });

        it('lightWave shows an effect per tile and kills dark creatures as its front reaches them', () => {
            const near = fakeUnit('near', 3, 0, 'ai'); // 3 tiles from the crystal
            const far = fakeUnit('far', 9, 0, 'ai'); // 9 tiles
            const hero = fakeUnit('hero', 4, 0);
            const { manager, host, ctx } = setup(
                [{
                    id: 'wave',
                    events: [everyTick],
                    actions: [{ type: 'lightWave', fromSpecialTiles: 'Crystal', radiusPx: 6 * CELL_SIZE, durationSeconds: 1, destroysDarkCreatures: true }],
                }],
                [near, far, hero],
            );
            ctx.specialTiles.push({ defId: 'Crystal', col: 0, row: 0, hp: 1 }, { defId: 'DarkCrystal', col: 20, row: 0, hp: 1 });

            manager.process(host);
            expect(host.addEffect).toHaveBeenCalledTimes(1);
            expect(near.hp).toBe(10);

            ctx.gameTime = 0.5; // front at 3 tiles
            manager.process(host);
            expect(near.hp).toBe(0);
            expect(far.hp).toBe(10);
            expect(hero.hp).toBe(10);

            ctx.gameTime = 1; // front stops at 6 tiles: the far wolf is out of reach
            manager.process(host);
            expect(far.hp).toBe(10);
            expect(manager.toJSON().lightWaves).toBeUndefined();
        });
    });
});

describe('TriggerManager wakeSpecialTiles', () => {
    type Tile = { id: string; defId: string; col: number; row: number; hp: number; dormant?: boolean };
    const tile = (id: string, col: number, row: number, extra: Partial<Tile> = {}): Tile =>
        ({ id, defId: 'WallCrystal', col, row, hp: 1, dormant: true, ...extra });
    const wakeAll = (flickerSeconds?: number): TriggerDef => ({
        id: 'lights_on',
        events: [{ type: 'everyTick' }],
        actions: [{
            type: 'wakeSpecialTiles',
            defId: 'WallCrystal',
            region: { type: 'rect', col: 0, row: 0, width: 10, height: 10 },
            ...(flickerSeconds != null ? { flickerSeconds } : {}),
        }],
    });
    const tiles = () => [
        tile('a', 1, 1), tile('b', 5, 5), tile('c', 9, 2),
        tile('outside', 12, 2), tile('other', 2, 2, { defId: 'Crystal' }), tile('awake', 3, 3, { dormant: false }),
        tile('broken', 4, 4, { hp: 0 }),
    ];

    it('wakes every dormant standing tile of the def in the region at once without flickerSeconds', () => {
        const { manager, host, ctx } = setup([wakeAll()], []);
        ctx.specialTiles = tiles() as unknown as typeof ctx.specialTiles;
        manager.process(host);
        expect(vi.mocked(host.wakeSpecialTile).mock.calls.map(([id]) => id).sort()).toEqual(['a', 'b', 'c']);
        expect(host.setSpecialTileFlickerLit).not.toHaveBeenCalled();
    });

    it('flickers each tile on in turn over flickerSeconds, then wakes it, and keeps the schedule across a checkpoint', () => {
        const { manager, host, ctx } = setup([wakeAll(1)], []);
        ctx.specialTiles = tiles() as unknown as typeof ctx.specialTiles;
        manager.process(host);
        // The first tile starts flickering at once; nothing is awake for good yet.
        expect(host.setSpecialTileFlickerLit).toHaveBeenCalledTimes(1);
        expect(host.wakeSpecialTile).not.toHaveBeenCalled();

        // Restore into a fresh manager mid-flicker: it carries on.
        ctx.gameTime = 0.5;
        const restored = new TriggerManager(ctx);
        restored.setTriggers([wakeAll(1)]);
        restored.restoreFromJSON(JSON.parse(JSON.stringify(manager.toJSON())));
        const lastStep = TILE_FLICKER_PATTERN[TILE_FLICKER_PATTERN.length - 1]!.atSeconds;
        for (let t = 0.5; t <= 1 + lastStep + 0.05; t += 0.02) {
            ctx.gameTime = t;
            restored.process(host);
        }
        expect(vi.mocked(host.wakeSpecialTile).mock.calls.map(([id]) => id).sort()).toEqual(['a', 'b', 'c']);
        // Every tile flickered: each non-final step of the pattern, for each of the three.
        expect(host.setSpecialTileFlickerLit).toHaveBeenCalledTimes(3 * (TILE_FLICKER_PATTERN.length - 1));
        expect(restored.toJSON().tileFlickers).toBeUndefined();
    });
});
