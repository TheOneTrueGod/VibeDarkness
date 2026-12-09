import { describe, expect, it } from 'vitest';
import {
    getTimelineVisibility,
    resolveLocalTeamId,
    timelineVisibilityFromDetection,
} from './timelineVisibility';
import { DEFAULT_UNIT_SENSES, PLAYER_SENSES } from '../../game/visibility/senses';
import type { PerceivedUnit, PerceptionEngine } from '../../game/visibility/teamPerception';
import { TerrainManager } from '../../terrain/TerrainManager';
import { TerrainGrid, CELL_SIZE } from '../../terrain/TerrainGrid';
import { TerrainType } from '../../terrain/TerrainType';
import { TerrainLayerManager } from '../../game/TerrainLayerManager';
import type { TeamId } from '../../game/teams';

const W = 24;
const H = 11;
const ROW = 5;
const WALL_COL = 6;

function unitAt(id: string, teamId: TeamId, col: number, baseSenses = DEFAULT_UNIT_SENSES) {
    return {
        id,
        teamId,
        ownerId: teamId === 'player' ? 'p1' : 'ai',
        x: (col + 0.5) * CELL_SIZE,
        y: (ROW + 0.5) * CELL_SIZE,
        baseSenses,
        senseGrants: [],
        buffs: [],
        isAlive: () => true,
    };
}

function world(units: PerceivedUnit[], lightLevelEnabled = true): PerceptionEngine {
    const grid = TerrainGrid.createFilledTerrain(W, H, CELL_SIZE, TerrainType.Grass);
    for (let row = 0; row < H; row++) grid.set(WALL_COL, row, TerrainType.Rock);
    const terrainManager = new TerrainManager(grid);
    terrainManager.setTerrainLayers(new TerrainLayerManager());
    return { units, terrainManager, lightLevelEnabled, gameTick: 0, getLightAt: () => 10 };
}

describe('timelineVisibilityFromDetection', () => {
    it('maps each perception tier', () => {
        expect(timelineVisibilityFromDetection('seen')).toBe('visible');
        expect(timelineVisibilityFromDetection('glimpsed')).toBe('visible');
        expect(timelineVisibilityFromDetection('heard')).toBe('sensed');
        expect(timelineVisibilityFromDetection('felt')).toBe('sensed');
        expect(timelineVisibilityFromDetection('hidden')).toBe('hidden');
    });
});

describe('getTimelineVisibility', () => {
    const player = unitAt('p1', 'player', 2, PLAYER_SENSES);

    it('shows an enemy in the open, senses one heard through a wall, hides a far one behind it', () => {
        const open = unitAt('open', 'enemy', 4);
        const heard = unitAt('heard', 'enemy', 7);
        const far = unitAt('far', 'enemy', 15);
        const engine = world([player, open, heard, far]);
        expect(getTimelineVisibility(engine, 'player', open)).toBe('visible');
        expect(getTimelineVisibility(engine, 'player', heard)).toBe('sensed');
        expect(getTimelineVisibility(engine, 'player', far)).toBe('hidden');
    });

    it('shows everything when the light system is off', () => {
        const far = unitAt('far', 'enemy', 15);
        expect(getTimelineVisibility(world([player, far], false), 'player', far)).toBe('visible');
    });

    it('never hides allies', () => {
        const ally = unitAt('ally', 'player', 15);
        expect(getTimelineVisibility(world([player, ally]), 'player', ally)).toBe('visible');
    });
});

describe('resolveLocalTeamId', () => {
    it('uses the local player unit team, defaulting to player', () => {
        expect(resolveLocalTeamId({ units: [unitAt('e', 'enemy', 3), unitAt('p1', 'player', 2)] }, 'p1')).toBe('player');
        expect(resolveLocalTeamId({ units: [] }, 'p1')).toBe('player');
    });
});
