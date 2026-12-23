/**
 * Special tile groups (`groupId` on the `specialTilesActiveAtLeast` condition and the wake / extinguish
 * trigger actions), the per-tile `activation` override, and serialization of the new tile fields.
 */
import { describe, it, expect } from 'vitest';
import { SpecialTileManager } from '../managers/SpecialTileManager';
import { LevelEventManager } from '../managers/LevelEventManager';
import { EventBus } from '../EventBus';
import type { EngineContext } from '../EngineContext';
import type { SerializedSpecialTile } from '../types';
import type { Unit } from '../units/Unit';
import { specialTileFromJSON, specialTileToJSON, type SpecialTile } from './SpecialTile';
import { extinguishTile } from './wakeSpecialTile';
import { evaluateVictoryCondition, type MissionConditionContext } from '../triggers/missionConditions';
import type { TriggerAction, TriggerDef } from '../triggers/triggerTypes';
import { CELL_SIZE, TerrainGrid } from '../../terrain/TerrainGrid';
import { RUNE_STONE_TILE_DEFAULTS } from '../../storylines/specialTileDefs';

const DT = 0.05;

function runeStone(col: number, row: number, extra: Partial<SpecialTile> = {}): SpecialTile {
    return {
        id: `special_RuneStone_${col}_${row}`,
        defId: RUNE_STONE_TILE_DEFAULTS.defId,
        col,
        row,
        hp: 1,
        maxHp: 1,
        ...extra,
    };
}

function heroAt(col: number, row: number): Unit {
    return {
        x: col * CELL_SIZE + CELL_SIZE / 2,
        y: row * CELL_SIZE + CELL_SIZE / 2,
        isAlive: () => true,
        isPlayerControlled: () => true,
    } as unknown as Unit;
}

function makeWorld(triggers: TriggerDef[] = []) {
    const eventBus = new EventBus();
    const ctx = {
        gameTime: 0,
        roundNumber: 1,
        gameTick: 0,
        units: [],
        eventBus,
        battleVariables: {} as Record<string, number>,
        storyPauseActive: false,
        terrainManager: { grid: new TerrainGrid(20, 20), markNavDirty: () => {} },
    } as unknown as EngineContext & { specialTiles: SpecialTile[] };
    const tiles = new SpecialTileManager(ctx);
    Object.defineProperty(ctx, 'specialTiles', { get: () => tiles.specialTiles });
    const events = new LevelEventManager(ctx);
    events.setTriggers(triggers);
    return { ctx, tiles, events };
}

function onStart(actions: TriggerAction[]): TriggerDef {
    return { id: 'go', events: [{ type: 'everyTick' }], actions };
}

const conditionContext = (specialTiles: SpecialTile[]) => ({ specialTiles }) as unknown as MissionConditionContext;

describe('special tile groups', () => {
    it('counts only the group on specialTilesActiveAtLeast', () => {
        const ctx = conditionContext([
            runeStone(1, 1, { groupId: 'a', dormant: false }),
            runeStone(2, 1, { groupId: 'b', dormant: false }),
            runeStone(3, 1, { dormant: false }),
        ]);
        const atLeast = (count: number, groupId?: string) =>
            evaluateVictoryCondition(ctx, { type: 'specialTilesActiveAtLeast', defId: 'RuneStone', count, groupId });
        expect(atLeast(1, 'a')).toBe(true);
        expect(atLeast(2, 'a')).toBe(false);
        expect(atLeast(3)).toBe(true);
    });

    it('wakes and extinguishes only the group', () => {
        const wake = makeWorld([onStart([{ type: 'wakeSpecialTiles', defId: 'RuneStone', groupId: 'a' }])]);
        wake.tiles.addSpecialTile(runeStone(1, 1, { groupId: 'a' }));
        wake.tiles.addSpecialTile(runeStone(2, 1, { groupId: 'b' }));
        wake.events.processLevelEvents();
        expect(wake.tiles.specialTiles.map((t) => t.dormant)).toEqual([false, true]);

        const out = makeWorld([onStart([{ type: 'extinguishSpecialTiles', defId: 'RuneStone', groupId: 'b' }])]);
        out.tiles.addSpecialTile(runeStone(1, 1, { groupId: 'a', dormant: false }));
        out.tiles.addSpecialTile(runeStone(2, 1, { groupId: 'b', dormant: false }));
        out.events.processLevelEvents();
        expect(out.tiles.specialTiles.map((t) => t.dormant)).toEqual([false, true]);
    });

    it('extinguishTile puts a tile out and optionally locks it', () => {
        const tile = runeStone(1, 1, { dormant: false, activationProgress: 0.5 });
        extinguishTile(tile, false);
        expect(tile).toMatchObject({ dormant: true, activationProgress: undefined });
        expect(tile.activationLocked).toBeUndefined();
        extinguishTile(tile, true);
        expect(tile.activationLocked).toBe(true);
    });
});

describe('per-tile activation override', () => {
    it('replaces only the given fields of the def spec', () => {
        const { tiles } = makeWorld();
        const slow = runeStone(5, 5);
        const far = runeStone(5, 9, { activation: { radiusTiles: 4, durationSeconds: 1 } });
        tiles.addSpecialTile(slow);
        tiles.addSpecialTile(far);
        // Hero 1 tile from `slow`, 3 tiles from `far`.
        const units = [heroAt(5, 6)];
        for (let i = 0; i < Math.round(1 / DT); i++) tiles.tickProximityActivations(units, DT);
        expect(far.dormant).toBe(false);
        expect(slow.dormant).toBe(true);
        expect(slow.activationProgress).toBeCloseTo(0.5);
    });
});

describe('serialization', () => {
    it('round-trips groupId, symbol and activation', () => {
        const tile = runeStone(1, 1, { groupId: 'a', symbol: 3, activation: { radiusTiles: 2 } });
        const restored = specialTileFromJSON(JSON.parse(JSON.stringify(specialTileToJSON(tile))));
        expect(restored).toMatchObject({ groupId: 'a', symbol: 3, activation: { radiusTiles: 2 } });

        const { tiles } = makeWorld();
        tiles.restoreFromJSON([specialTileToJSON(tile) as unknown as SerializedSpecialTile]);
        expect(tiles.specialTiles[0]).toMatchObject({ groupId: 'a', symbol: 3 });
    });

    it('leaves unset fields out', () => {
        const json = specialTileToJSON(runeStone(1, 1));
        for (const key of ['groupId', 'symbol', 'activation']) expect(json).not.toHaveProperty(key);
    });
});

describe('drawOffset', () => {
    it('survives a checkpoint round trip', () => {
        const tile = { id: 't', defId: 'WallCrystal', col: 1, row: 2, hp: 1, maxHp: 1, drawOffset: { col: -0.5, row: 0.5 } };
        expect(specialTileFromJSON(JSON.parse(JSON.stringify(specialTileToJSON(tile)))).drawOffset).toEqual(tile.drawOffset);
    });
});
