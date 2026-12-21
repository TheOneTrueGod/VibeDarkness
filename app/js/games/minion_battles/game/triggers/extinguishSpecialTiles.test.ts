/**
 * The `extinguishSpecialTiles` trigger action and `activationLocked` special tiles, run through the real
 * `LevelEventManager` (trigger host) and `SpecialTileManager` (proximity activation, serialization).
 */
import { describe, it, expect } from 'vitest';
import { EventBus, type SpecialTileActivatedEvent } from '../EventBus';
import type { EngineContext } from '../EngineContext';
import type { SerializedSpecialTile } from '../types';
import type { Unit } from '../units/Unit';
import type { SpecialTile } from '../specialTiles/SpecialTile';
import { SpecialTileManager } from '../managers/SpecialTileManager';
import { LevelEventManager } from '../managers/LevelEventManager';
import { CELL_SIZE, TerrainGrid } from '../../terrain/TerrainGrid';
import { WALL_CRYSTAL_TILE_DEFAULTS } from '../../storylines/specialTileDefs';
import type { TriggerAction, TriggerDef } from './triggerTypes';
import { TILE_EXTINGUISH_PATTERN, TILE_FLICKER_PATTERN } from './TriggerManager';

const DT = 0.02;
const GO = 'go';

/** A trigger that runs `actions` the first tick battle variable `go` reaches `value`. */
function onGo(id: string, actions: TriggerAction[], value = 1): TriggerDef {
    return { id, events: [{ type: 'everyTick' }], conditions: [{ type: 'battleVariableAtLeast', variable: GO, value }], actions };
}

function wallCrystal(col: number, row: number, extra: Partial<SpecialTile> = {}): SpecialTile {
    return {
        id: `special_WallCrystal_${col}_${row}`,
        defId: 'WallCrystal',
        col,
        row,
        hp: 1,
        maxHp: 1,
        emitsLight: { ...WALL_CRYSTAL_TILE_DEFAULTS.emitsLight! },
        ...extra,
    };
}

/** A hero stand-in at grid cell (col, row). */
function heroAt(col: number, row: number): Unit {
    return {
        x: col * CELL_SIZE + CELL_SIZE / 2,
        y: row * CELL_SIZE + CELL_SIZE / 2,
        isAlive: () => true,
        isPlayerControlled: () => true,
    } as unknown as Unit;
}

function makeWorld(triggers: TriggerDef[]) {
    const eventBus = new EventBus();
    const activated: SpecialTileActivatedEvent[] = [];
    eventBus.on('special_tile_activated', (e) => activated.push(e));
    const ctx = {
        gameTime: 0,
        roundNumber: 1,
        gameTick: 0,
        units: [],
        eventBus,
        battleVariables: {} as Record<string, number>,
        storyPauseActive: false,
        terrainManager: { grid: new TerrainGrid(30, 30), notifyNavChanged: () => {}, markNavDirty: () => {} },
        isObjectiveCompleted: () => false,
    } as unknown as EngineContext & { gameTime: number; battleVariables: Record<string, number> };
    const tiles = new SpecialTileManager(ctx);
    Object.defineProperty(ctx, 'specialTiles', { get: () => tiles.specialTiles });
    const events = new LevelEventManager(ctx);
    events.registerLevelEvents([]);
    events.registerTriggers(triggers);
    let heroes: Unit[] = [];
    const tick = () => {
        ctx.gameTime += DT;
        events.processLevelEvents();
        tiles.tickProximityActivations(heroes, DT);
    };
    return {
        ctx,
        tiles,
        events,
        activated,
        tile: (col: number, row: number) => tiles.specialTiles.find((t) => t.col === col && t.row === row)!,
        setHeroes: (units: Unit[]) => { heroes = units; },
        go: (value = 1) => { ctx.battleVariables[GO] = value; },
        run: (seconds: number, each?: () => void) => {
            const steps = Math.round(seconds / DT);
            for (let i = 0; i < steps; i++) { tick(); each?.(); }
        },
    };
}

const EXTINGUISH_ALL: TriggerAction = { type: 'extinguishSpecialTiles', defId: 'WallCrystal', flickerSeconds: 1, lock: true };

describe('TILE_EXTINGUISH_PATTERN', () => {
    it('is the wake pattern backwards: starts dark, ends dark, same length', () => {
        expect(TILE_EXTINGUISH_PATTERN).toHaveLength(TILE_FLICKER_PATTERN.length);
        expect(TILE_EXTINGUISH_PATTERN[0]).toEqual({ atSeconds: 0, lit: false });
        expect(TILE_EXTINGUISH_PATTERN[TILE_EXTINGUISH_PATTERN.length - 1]!.lit).toBe(false);
        expect(TILE_EXTINGUISH_PATTERN[TILE_EXTINGUISH_PATTERN.length - 1]!.atSeconds)
            .toBeCloseTo(TILE_FLICKER_PATTERN[TILE_FLICKER_PATTERN.length - 1]!.atSeconds, 9);
    });
});

describe('extinguishSpecialTiles', () => {
    it('flickers awake tiles off one by one and leaves every matched tile dormant and locked', () => {
        const w = makeWorld([onGo('out', [EXTINGUISH_ALL])]);
        for (const [c, r] of [[2, 2], [8, 3], [14, 9]] as const) w.tiles.addSpecialTile(wallCrystal(c, r, { dormant: false }));
        w.tiles.addSpecialTile(wallCrystal(20, 20)); // dormant from the def
        expect(w.tiles.buildLightSourcesFromSpecialTiles()).toHaveLength(3);

        w.go();
        const watched = w.tile(2, 2);
        let changes = 0;
        let last = watched.dormant;
        w.run(2, () => {
            if (watched.dormant !== last) changes++;
            last = watched.dormant;
        });

        // lit -> dark, lit, dark, lit, dark: each step of the pattern is a visible change.
        expect(changes).toBe(TILE_EXTINGUISH_PATTERN.length);
        for (const t of w.tiles.specialTiles) {
            expect(t.dormant).toBe(true);
            expect(t.activationLocked).toBe(true);
            expect(t.activationProgress).toBeUndefined();
        }
        expect(w.tiles.buildLightSourcesFromSpecialTiles()).toEqual([]);
    });

    it('puts tiles out at once without flickerSeconds, and only inside its region', () => {
        const w = makeWorld([onGo('out', [{
            type: 'extinguishSpecialTiles',
            defId: 'WallCrystal',
            region: { type: 'rect', col: 0, row: 0, width: 5, height: 5 },
        }])]);
        w.tiles.addSpecialTile(wallCrystal(2, 2, { dormant: false }));
        w.tiles.addSpecialTile(wallCrystal(10, 10, { dormant: false }));
        w.go();
        w.run(DT);
        expect(w.tile(2, 2).dormant).toBe(true);
        expect(w.tile(2, 2).activationLocked).toBeUndefined();
        expect(w.tile(10, 10).dormant).toBe(false);
    });

    it('an unlocked extinguished tile can be relit by heroes', () => {
        const w = makeWorld([onGo('out', [{ type: 'extinguishSpecialTiles', defId: 'WallCrystal' }])]);
        w.tiles.addSpecialTile(wallCrystal(5, 5, { dormant: false }));
        w.go();
        w.run(DT);
        expect(w.tile(5, 5).dormant).toBe(true);
        w.setHeroes([heroAt(5, 6)]);
        w.run(5);
        expect(w.tile(5, 5).dormant).toBe(false);
    });
});

describe('activationLocked', () => {
    it('a locked tile never wakes by proximity, even with heroes beside it for many seconds', () => {
        const w = makeWorld([]);
        w.tiles.addSpecialTile(wallCrystal(5, 5, { activationLocked: true }));
        expect(w.tile(5, 5).dormant).toBe(true);
        w.setHeroes([heroAt(5, 6), heroAt(6, 5)]);
        w.run(30);
        expect(w.tile(5, 5).dormant).toBe(true);
        expect(w.tile(5, 5).activationProgress).toBeUndefined();
        expect(w.activated).toEqual([]);
    });

    it('tiles locked by an extinguish stay dark with heroes beside them through and after the flicker', () => {
        const w = makeWorld([onGo('out', [EXTINGUISH_ALL])]);
        w.tiles.addSpecialTile(wallCrystal(5, 5, { dormant: false }));
        w.tiles.addSpecialTile(wallCrystal(9, 5));
        w.setHeroes([heroAt(5, 6), heroAt(9, 6)]);
        w.go();
        w.run(30);
        expect(w.tile(5, 5).dormant).toBe(true);
        expect(w.tile(9, 5).dormant).toBe(true);
        expect(w.activated).toEqual([]);
    });

    it('wakeSpecialTiles still wakes a locked tile', () => {
        const w = makeWorld([onGo('wake', [{ type: 'wakeSpecialTiles', defId: 'WallCrystal' }])]);
        w.tiles.addSpecialTile(wallCrystal(5, 5, { activationLocked: true }));
        w.go();
        w.run(DT);
        expect(w.tile(5, 5).dormant).toBe(false);
        expect(w.activated).toEqual([{ tileId: w.tile(5, 5).id, defId: 'WallCrystal', col: 5, row: 5 }]);
    });

    it('ambush pattern: put out and lock everything, then flicker on a locked pair', () => {
        const w = makeWorld([onGo('ambush', [
            EXTINGUISH_ALL,
            { type: 'wakeSpecialTiles', defId: 'WallCrystal', region: { type: 'rect', col: 17, row: 8, width: 1, height: 5 }, flickerSeconds: 0.5 },
        ])]);
        w.tiles.addSpecialTile(wallCrystal(2, 2, { dormant: false }));
        w.tiles.addSpecialTile(wallCrystal(17, 8, { dormant: true, activationLocked: true }));
        w.tiles.addSpecialTile(wallCrystal(17, 12, { dormant: true, activationLocked: true }));
        w.go();
        w.run(3);
        expect(w.tile(2, 2).dormant).toBe(true);
        expect(w.tile(17, 8).dormant).toBe(false);
        expect(w.tile(17, 12).dormant).toBe(false);
        expect(w.tiles.specialTiles.every((t) => t.activationLocked)).toBe(true);
    });
});

describe('checkpoints', () => {
    it('round-trips activationLocked on a special tile', () => {
        const w = makeWorld([]);
        w.tiles.addSpecialTile(wallCrystal(5, 5, { activationLocked: true }));
        const json = JSON.parse(JSON.stringify(w.tiles.toJSON())) as SerializedSpecialTile[];
        const restored = makeWorld([]);
        restored.tiles.restoreFromJSON(json);
        expect(restored.tile(5, 5).activationLocked).toBe(true);
        expect(JSON.parse(JSON.stringify(restored.tiles.toJSON()))).toEqual(json);
    });

    it('a checkpoint taken mid-flicker finishes the same as the uninterrupted run', () => {
        const triggers = [onGo('out', [{ ...EXTINGUISH_ALL, flickerSeconds: 1.5 }])];
        const setupTiles = (w: ReturnType<typeof makeWorld>) => {
            for (const [c, r] of [[2, 2], [8, 3], [14, 9], [3, 17]] as const) w.tiles.addSpecialTile(wallCrystal(c, r, { dormant: false }));
            w.tiles.addSpecialTile(wallCrystal(20, 20));
        };
        const a = makeWorld(triggers);
        setupTiles(a);
        a.go();
        a.run(0.6);

        const tileJson = JSON.parse(JSON.stringify(a.tiles.toJSON())) as SerializedSpecialTile[];
        const eventJson = JSON.parse(JSON.stringify(a.events.toJSON())) as ReturnType<LevelEventManager['toJSON']>;
        expect(eventJson.triggerState.tileFlickers?.length).toBeGreaterThan(0);
        expect(eventJson.triggerState.tileFlickers!.every((f) => f.kind === 'extinguish' && f.lock === true)).toBe(true);

        const b = makeWorld(triggers);
        b.tiles.restoreFromJSON(tileJson);
        b.events.restoreFromJSON(eventJson);
        b.ctx.gameTime = a.ctx.gameTime;
        b.go();

        const snapshot = (w: ReturnType<typeof makeWorld>) => JSON.stringify(w.tiles.toJSON());
        for (let i = 0; i < Math.round(2 / DT); i++) {
            a.run(DT);
            b.run(DT);
            expect(snapshot(b)).toBe(snapshot(a));
        }
        expect(b.tiles.specialTiles.every((t) => t.dormant && t.activationLocked)).toBe(true);
    });

    it('a pending flicker step without `kind` (an older checkpoint) is a wake', () => {
        const w = makeWorld([]);
        w.tiles.addSpecialTile(wallCrystal(5, 5));
        const id = w.tile(5, 5).id;
        w.events.restoreFromJSON({
            triggerState: {
                fireCounts: {},
                enabledOverrides: {},
                insideUnitIds: {},
                tileFlickers: [{ tileId: id, at: 0.01, lit: true, final: true }],
            },
        });
        w.run(DT);
        expect(w.tile(5, 5).dormant).toBe(false);
        expect(w.activated).toHaveLength(1);
    });
});
