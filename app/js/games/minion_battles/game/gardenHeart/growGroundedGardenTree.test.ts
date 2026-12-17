/**
 * Growing a grounded garden tree: any layout hangs from a fixed ground point, with no Garden Heart. Checks structure
 * (parent links, grounded top) and that the Heart's own grower still behaves as before.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { GameEngine } from '../GameEngine';
import { resetGameObjectIdCounter } from '../GameObject';
import { TerrainGrid, CELL_SIZE } from '../../terrain/TerrainGrid';
import { TerrainManager } from '../../terrain/TerrainManager';
import { TerrainType } from '../../terrain/TerrainType';
import { createUnitFromSpawnConfig } from '../units';
import type { Unit } from '../units/Unit';
import { ENEMY_GARDEN_HEART } from '../../constants/enemyConstants';
import {
    CREEPER_ID,
    GARDEN_GROWTH_PHASE_VARIABLE,
    POD_MORTAR_ID,
    THORNSPITTER_ID,
} from '../../card_defs/16_enemy_garden_heart/gardenHeartConstants';
import { getBattleVariable } from '../battleVariables';
import { getNodeGroundAnchor, peekNodeTreeState } from '../units/components/nodeTree';
import { gardenTreeLayout, type GardenNodeSpec } from './gardenTreeLayouts';
import { growGardenTree, growGroundedGardenTree, type GardenGrowContext } from './growGardenTree';

const GRID = 40;
const centre = (cell: number): number => (cell + 0.5) * CELL_SIZE;

let engine: GameEngine;

afterEach(() => {
    engine?.destroy();
});

function setupEngine(playerCount = 1): GameEngine {
    resetGameObjectIdCounter(1);
    engine = new GameEngine();
    engine.prepareForNewGame({
        localPlayerId: 'p1',
        randomSeed: 1,
        terrainManager: new TerrainManager(new TerrainGrid(GRID, GRID, CELL_SIZE, TerrainType.Grass)),
        aiControllerId: null,
    });
    engine.setMissionLightConfig(false, 0);
    engine.enemyScalingPlayerCount = playerCount;
    return engine;
}

const growCtx = (): GardenGrowContext => engine as unknown as GardenGrowContext;
const parentIdOf = (u: Unit): string | null => peekNodeTreeState(u)?.parentId ?? null;

/** Thornspitter -> Pod Mortar -> Creeper -> ground. */
const CHAIN: readonly GardenNodeSpec[] = [
    { key: 'top', kind: CREEPER_ID, parent: null, angleDeg: 0, distancePx: 0 },
    { key: 'mid', kind: POD_MORTAR_ID, parent: 'top', angleDeg: 0, distancePx: 3 * CELL_SIZE },
    { key: 'bud', kind: THORNSPITTER_ID, parent: 'mid', angleDeg: 0, distancePx: 3 * CELL_SIZE },
];

describe('growGroundedGardenTree', () => {
    it('grows a chain with the right parent links and a grounded top', () => {
        setupEngine();
        const anchor = { x: centre(20), y: centre(20) };
        const grown = growGroundedGardenTree(growCtx(), anchor, CHAIN);
        expect([...grown.keys()]).toEqual(['top', 'mid', 'bud']);
        const top = grown.get('top')!;
        const mid = grown.get('mid')!;
        const bud = grown.get('bud')!;
        expect(parentIdOf(top)).toBeNull();
        expect(getNodeGroundAnchor(top)).toMatchObject({ x: anchor.x, y: anchor.y, stemDeath: 'wither' });
        expect(parentIdOf(mid)).toBe(top.id);
        expect(parentIdOf(bud)).toBe(mid.id);
        expect(getNodeGroundAnchor(mid)).toBeNull();
        expect(getNodeGroundAnchor(bud)).toBeNull();
        // A zero-distance top stands on its anchor; the others hang further out.
        expect(top.x).toBeCloseTo(anchor.x);
        expect(mid.x).toBeGreaterThan(top.x);
        expect(bud.x).toBeGreaterThan(mid.x);
        for (const u of grown.values()) expect(u.teamId).toBe('enemy');
    });

    it('honours stemDeath, teamId and faceToward', () => {
        setupEngine();
        const anchor = { x: centre(20), y: centre(20) };
        const grown = growGroundedGardenTree(growCtx(), anchor, CHAIN, {
            stemDeath: 'briar',
            teamId: 'player',
            faceToward: { x: anchor.x, y: anchor.y + 500 },
        });
        expect(getNodeGroundAnchor(grown.get('top')!)?.stemDeath).toBe('briar');
        expect(grown.get('mid')!.teamId).toBe('player');
        // Turned 90 degrees: the chain runs down the map instead of along it.
        expect(grown.get('mid')!.y).toBeGreaterThan(anchor.y);
        expect(grown.get('mid')!.x).toBeCloseTo(anchor.x, 0);
    });

    it('throws when a node names a parent that is not earlier in the layout', () => {
        setupEngine();
        const bad: GardenNodeSpec[] = [{ key: 'a', kind: CREEPER_ID, parent: 'missing', angleDeg: 0, distancePx: 0 }];
        expect(() => growGroundedGardenTree(growCtx(), { x: centre(5), y: centre(5) }, bad)).toThrow();
    });

    it('scales node health by player count', () => {
        setupEngine(1);
        const layout: GardenNodeSpec[] = [CHAIN[0]!];
        const solo = growGroundedGardenTree(growCtx(), { x: centre(10), y: centre(10) }, layout).get('top')!;
        engine.enemyScalingPlayerCount = 3;
        const trio = growGroundedGardenTree(growCtx(), { x: centre(30), y: centre(30) }, layout).get('top')!;
        expect(trio.maxHp).toBeGreaterThan(solo.maxHp);
    });

    it('never sets the growth-phase battle variable', () => {
        setupEngine();
        growGroundedGardenTree(growCtx(), { x: centre(20), y: centre(20) }, CHAIN);
        expect(getBattleVariable(engine, GARDEN_GROWTH_PHASE_VARIABLE)).toBe(0);
    });
});

describe('growGardenTree (regression)', () => {
    it('still grows phase 1 around a Heart, linked to it and not grounded', () => {
        setupEngine();
        const heart = createUnitFromSpawnConfig(
            { ...ENEMY_GARDEN_HEART, x: centre(20), y: centre(20), ownerId: 'ai', unitAITreeId: 'none' },
            engine.eventBus,
            engine,
        );
        engine.addUnit(heart, 'initialGameSpawn');
        const grown = growGardenTree(growCtx(), heart, 1);
        expect([...grown.keys()].sort()).toEqual(gardenTreeLayout(1)!.map((n) => n.key).sort());
        for (const node of grown.values()) {
            expect(parentIdOf(node)).toBe(heart.id);
            expect(getNodeGroundAnchor(node)).toBeNull();
        }
        expect(getBattleVariable(engine, GARDEN_GROWTH_PHASE_VARIABLE)).toBe(1);
    });
});
